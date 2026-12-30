/* The terrace houses and towers use the shell's own openings. Everything here
   is measured in face coordinates. The same plans work on all four frontages,
   including the house lot's narrow side yard alongside a garage. */
(function(C){
  "use strict";
  if(!C)return;

  function plan(kind,x,z,side){
    const tower=kind==="tower",front=tower?26:23,depth=tower?23:17;
    const opts={facade:"office",dress:{style:tower?"terracetower":"terracevilla"},
      house:!tower,stairs:tower,glassKind:tower?"reflective":"clear"};
    const w=side<2?front:depth,d=side<2?depth:front;
    if(!tower)opts.backDoor=C.cityHouse?.backDoor?.(w,d,2,side,x,z,null,{cx:x,cz:z,wealth:1});
    return {w,d,color:tower?0x648394:0xeee9df,opts};
  }

  // Two planters either side of a tower's door, clear of the walk and the swing of its leaves. A terrace villa's grounds are its design's own.
  function dress(b,kind){
    if(kind!=="tower"||!b?.lbox||!b.localDoor)return;
    const D=b.localDoor,t=5;
    for(const s of [-1,1]){
      const plant=(t,y,o,w,h,d,c,solid)=>b.lbox(D.x+s*t*D.nz-o*D.nx,y,D.z-s*t*D.nx-o*D.nz,
        D.nx?d:w,h,D.nx?w:d,c,{solid,cast:!!solid});
      plant(t,.34,1.55,2.5,.78,.83,0x434c52,true);
      plant(t,.75,1.55,2.35,.06,.7,0x42352d);
      for(let k=-1;k<=1;k++){
        const h=k===0?.85:.55;
        plant(t+.75*k,.78+h/2,1.55,.72,h,.66,k===0?0x3b5844:0x526d49);
      }
    }
  }

  // A double garage still fits beside the house. The rear garden is kept
  // for the pool and the yard's furniture. Ordinary parcels use town defaults.
  function lot(l){
    if(!l.grand||!l.door)return null;
    const w=l.door.nx?l.d:l.w,d=l.door.nx?l.w:l.d;
    if(w<24||d<22)return null;
    return {w:Math.min(23,w-7.5),d:Math.min(17,d*.53)};
  }
  C.cityEstate={plan,dress,lot};
  if(!C.registerFacade||!C.greatHouse||!C.greatHouse.house)return;
  const EK=C.greatHouse,P=EK.prof,sh=EK.shade,METAL=0x24292c;

  /* THE GROUNDS of a private estate, over what city/house_yard.js laid (its walls, gates, drive, garage room and doors, pool): the
     garage gets the house's own walls and roof, the front garden is planted by q.garden: "formal" | "yew" | "south" | "modern" | "cottage".
     p: CBZ.houseLot.plan's result with y; b: the house. One mesh. */
  C.cityEstate.grounds=function(root,p,b,q){
    q=q||{};const S=EK.sheet({ground:0}),y0=p.y||0,T0=(C.HOUSE_PARTS&&C.HOUSE_PARTS.palAt(p.x,p.z))||{body:0xd8d2c4,trim:0xe6e0d2,roof:0x55595e},O=T0.own||{lay:"stucco",trim:T0.trim,rl:"slate"},kind=q.garden||"formal",lite=EK.lite;
    const A=t=>-t,aD=A(p.doorT!=null?p.doorT:p.t),hF=p.a+p.hd/2,fa=p.lotA/2-.35,half=p.lotT/2,dA=A(p.driveAt),dH=p.driveHalf,G=p.garage,seed=Math.round(p.cx*3+p.cz*7),rnd=i=>C.hash01?C.hash01(p.cx+i*1.7,p.cz-i*.9,0x9e1):.5;
    const solid=(a0,a1,b0,b1,c0,c1)=>{const u=S.world(a0,0,c0),v=S.world(a1,0,c1),r={minX:p.cx+Math.min(u[0],v[0]),maxX:p.cx+Math.max(u[0],v[0]),minZ:p.cz+Math.min(u[2],v[2]),maxZ:p.cz+Math.max(u[2],v[2]),y0:y0+b0,y1:y0+b1,ref:null,dressing:"garden"};(C.colliders||[]).push(r);cols.push(r);},cols=[],trees=[];
    S.low=lite;
    S.at(0,0,0,-p.tx,-p.tz,p.nx,p.nz,()=>{
      // ---- the garage: its room and its doors stand; this is what they wear
      const R=b&&b._yard&&b._yard.rec;
      if(G&&R&&R.doors&&R.doors.length){
        const g0=A(G.t+G.w/2),g1=A(G.t-G.w/2),c1=hF-.3,c0=c1-G.d,h=3.15,e=.07,col=O.col!=null?O.col:T0.body,tr=O.trim,hs=R.doors.map(d=>{const a=(d.x-p.cx)*-p.tx+(d.z-p.cz)*-p.tz;return{t0:a-d.w/2,t1:a+d.w/2,y0:-1,y1:2.22,rev:.1,door:true};}),inn=p.t>G.t?0:1,hx=inn?g1:g0;   // (which end is against the house)
        S.wall(g0-(inn?e:0),g1+(inn?0:e),-.2,h,hs,c1+e,O.lay,col,{revCol:tr});S.turn(g1+(inn?0:e),(c0+c1)/2,-Math.PI/2,()=>{if(!inn)S.wall(-(c1-c0)/2-e,(c1-c0)/2+e,-.2,h,[],0,O.lay,col);});S.turn(g0-(inn?e:0),(c0+c1)/2,Math.PI/2,()=>{if(inn)S.wall(-(c1-c0)/2-e,(c1-c0)/2+e,-.2,h,[],0,O.lay,col);});S.turn((g0+g1)/2,c0-e,Math.PI,()=>S.wall(-(g1-g0)/2,(g1-g0)/2,-.2,h,[],0,O.lay,col));
        for(const d of hs)S.surround({t0:d.t0,t1:d.t1,y0:0,y1:2.22},c1+e,.2,.08,tr,{foot:0,key:!O.flat&&kind!=="modern"});
        for(const x of [g0+.35,(g0+g1)/2,g1-.35])if(!hs.some(d=>x>d.t0-.25&&x<d.t1+.25)){S.box(x-.05,x+.05,1.75,2.05,c1+e,c1+e+.12,"plain",0x1d1f21,"k");}
        const over=.38,r0=g0+(inn?0:over+.16),r1=g1-(inn?over+.16:0),lid=[[g0,h],[g1,h]];
        S.poly([[g0-e,h,c1+e],[g1+e,h,c1+e],[g1+e,h,c0-e],[g0-e,h,c0-e]],"seam",sh(T0.roof,.8));
        if(O.flat){S.box(g0-(inn?.3:0),g1+(inn?0:.3),h,h+.3,c0-.2,c1+.55,"plain",kind==="modern"?T0.body:col);S.box(g0-(inn?.3:0),g1+(inn?0:.3),h+.3,h+.36,c0-.2,c1+.55,"plain",tr);}
        else if(O.kind==="gable"){const rs=(r1-r0)/2*.8;S.gable(r0,r1,c0-e,c1+e,h,rs,O.rl,T0.roof,{over:over,verge:.32,vergeB:.2,trim:tr,soffit:tr,wallLay:O.gable?O.gable[0]:O.lay,wallCol:O.gable?O.gable[1]:col,wallC:.001,caps:sh(T0.roof,1.15),capLay:O.rl==="tile"?"tile":undefined,capR:O.rl==="tile"?.12:undefined,board:.22});const m=(r0+r1)/2,oy=h+rs*.42;S.sash(m-.38,m+.38,oy-.42,oy+.42,c1+e+.07,{deep:.05,arch:.38,frame:tr,nx:2,ny:2,sill:true,room:false});S.surround({t0:m-.38,t1:m+.38,y0:oy-.42,y1:oy+.42,arch:.38},c1+e,.12,.09,tr,{});}
        else{S.sweep([[g0-e,c0-e],[g0-e,c1+e],[g1+e,c1+e],[g1+e,c0-e]],h-.3,P.cornice(.3,.18),"plain",tr,{open:true});S.hip(r0,r1,c0-e,c1+e,h,[[-over,.02],[(r1-r0)/2,((r1-r0)/2+over)*(O.rl==="tile"?.42:.6)]],O.rl,T0.roof,{hips:O.rl==="tile"?T0.roof:sh(T0.roof,1.2),capLay:O.rl==="tile"?"tile":undefined,capR:O.rl==="tile"?.12:undefined,soffit:tr,fascia:tr});}
      }
      // ---- the garden's two halves, either side of the walk
      const reach=q.reach||3.6,c0=hF+reach+.55,c1=fa-1.0,GREEN=0x3f5a2e,BOX=0x34502a,walk=1.35,L0=-half+.75,L1=half-.75,halves=[];
      for(const s of [-1,1]){let lo=s<0?L0:aD+walk,hi=s<0?aD-walk:L1;if(dA>lo-dH&&dA<hi+dH){if(Math.abs(dA-aD)<dH+walk)continue;if(dA>aD)hi=Math.min(hi,dA-dH-.5);else lo=Math.max(lo,dA+dH+.5);}if(hi-lo>1.8){const free=q.porch&&(s<0)===(dA>0),z=free?hF+1.3:c0;if(free){if(s<0)hi=Math.min(hi,aD-q.porch);else lo=Math.max(lo,aD+q.porch);}if(hi-lo>1.8)halves.push([lo,hi,s,z]);}}
      const FL={formal:[0xe8e4dc,0xc86a86],yew:[0xb03a48,0xd9c24a],south:[0x7a5fa0,0xd8773a],cottage:[0xd884a0,0x7088c8],modern:[0xc9b887,0xa8a06a]}[kind];
      const flowers=(a0,a1,z0,z1,k,cl)=>{const n=Math.max(1,Math.round((a1-a0)/.5)),m=Math.max(1,Math.round((z1-z0)/.5));for(let i=0;i<n;i++)for(let j=0;j<m;j++)S.bloom(a0+(a1-a0)*(i+.5)/n+(rnd(i*9+j+k)-.5)*.14,.13,z0+(z1-z0)*(j+.5)/m+(rnd(j*7+i+k)-.5)*.14,.23,.2,GREEN,(i+j)%5?cl:0xe8e4da,i*5+j+k,7,.065);};
      const soil=(a0,a1,z0,z1)=>S.box(a0,a1,-.05,.035,z0,z1,"plain",0x40332a,"b");
      const tree=(a,c,h)=>{const w=S.world(a,0,c);trees.push({x:p.cx+w[0],z:p.cz+w[2],s:h/5});};
      const fountain=(a,c,cl,tile)=>{const w=1.45;S.lathe(a,c,-.05,[[w,0],[w,.42],[w+.1,.44],[w+.1,.56],[w-.18,.56],[w-.18,.3]],24,"plain",cl);S.floor(EK.arc(a,c,w-.16,6.2832,0,24).slice(0,-1).reverse(),.36,"plain",tile||0x2f5a62);S.lathe(a,c,.3,[[.2,0],[.16,.1],[.12,.5],[.2,.62],[.7,.78],[.76,.86],[.66,.86],[.2,.74]],18,"plain",cl);S.lathe(a,c,1.02,[[.1,0],[.08,.3],[.12,.38],[.36,.48],[.38,.53],[.3,.53],[.06,.48],[.05,.7],[.09,.8],[0,.95]],14,"plain",cl);solid(a-w*.75,a+w*.75,0,.5,c-w,c+w);solid(a-w,a+w,0,.5,c-w*.75,c+w*.75);};
      const frame=(a0,a1,z0,z1,h,w)=>{S.hedge(a0,a1,z0,z0+w,0,h,BOX);S.hedge(a0,a1,z1-w,z1,0,h,BOX);S.hedge(a0,a0+w,z0+w,z1-w,0,h,BOX);S.hedge(a1-w,a1,z0+w,z1-w,0,h,BOX);solid(a0,a1,0,h,z0,z0+w);solid(a0,a1,0,h,z1-w,z1);solid(a0,a0+w,0,h,z0,z1);solid(a1-w,a1,0,h,z0,z1);};
      const Z0=c0;halves.forEach(([lo,hi,s,c0],n)=>{
        if(c1-c0<=2){                                                            // no depth for a bed: a border along the wall
          const z=c1-.75,k=Math.max(2,Math.round((hi-lo)/2.1));if(z<c0-.4)return;soil(lo+.1,hi-.1,z,c1+.35);if(kind==="modern"||kind==="cottage")flowers(lo+.3,hi-.3,z+.1,c1+.2,n*31,FL[n%2]);else{S.hedge(lo+.1,hi-.1,z,z+.34,0,.42,BOX);solid(lo+.1,hi-.1,0,.42,z,z+.34);flowers(lo+.4,hi-.4,z+.45,c1+.25,n*31,FL[n%2]);}for(let i=0;i<k;i++){const a=lo+.6+(hi-lo-1.2)*i/(k-1);if(kind==="south"){S.lathe(a,z+.6,0,[[.2,0],[.34,.2],[.4,.5],[.3,.72],[.22,.8],[.26,.86],[.18,.86]],12,"plain",0xa86844);S.blob(a,1.05,z+.6,.34,.3,0x6b7f55,i+n,{rough:.4});}else if(kind==="formal"||kind==="yew")S.topiary(a,z+.6,0,1.5,"ball",BOX,i+n);}return;
        }
        const w=hi-lo,m=(lo+hi)/2,cm=(c0+c1)/2,big=w===Math.max(...halves.map(v=>v[1]-v[0]));
        if(kind==="modern"){
          if(big&&w>5){const a0=s<0?hi-Math.min(w-1.6,8.5):lo+.2,a1=s<0?hi-.2:lo+Math.min(w-1.6,8.5),z0=cm-.95,z1=cm+.95;S.box(a0-.3,a1+.3,-.05,.14,z0-.3,z0,"plain",0x2c2f31,"b");S.box(a0-.3,a1+.3,-.05,.14,z1,z1+.3,"plain",0x2c2f31,"b");S.box(a0-.3,a0,-.05,.14,z0,z1,"plain",0x2c2f31,"b");S.box(a1,a1+.3,-.05,.14,z0,z1,"plain",0x2c2f31,"b");S.poly([[a0,.09,z1],[a1,.09,z1],[a1,.09,z0],[a0,.09,z0]],"plain",0x35545c);for(let i=0;i<3;i++)S.box(a0+1+i*1.1,a0+1.8+i*1.1,.05,.17,z0-.1,z1+.1,"slab",0xbdb5a5,"b");}
          for(let i=0;i<(lite?2:4);i++){const a=lo+w*(.12+.76*rnd(i+n*5)),c=c1-.5-rnd(i*3+n)*.7,r=.28+.4*rnd(i*7+n);S.blob(a,r*.4,c,r,r*.62,0x8d897f,i+n*4,{rough:.3,lay:"gravel"});}
          const g=Math.round(w/(lite?1.1:.55));for(let i=0;i<g;i++){const a=lo+w*(i+.5)/g,c=c1+.25+(rnd(i+n)-.5)*.3,h=.6+.4*rnd(i*3+n);for(let k=0;k<5;k++){const t=k*1.26+i,p=Math.cos(t),q=Math.sin(t),u=[a+q*.05,0,c-p*.05],v=[a-q*.05,0,c+p*.05],e=[a+p*.3,h,c+q*.25];S.poly([u,v,e],"leaf",sh(FL[k%2],.9+.2*rnd(k+i)));S.poly([v,u,e],"leaf",sh(FL[k%2],.8));}}      // (each blade broad to its own side: with one foot for all, two of them lay in one plane)
          tree(big?(s<0?lo+1.6:hi-1.6):m,c0+.9,6.4);return;
        }
        if(kind==="cottage"){
          soil(lo+.1,hi-.1,c1-.9,c1+.35);flowers(lo+.3,hi-.3,c1-.75,c1+.2,n*31,FL[n%2]);for(let i=0,k=Math.round(w/1.5);i<k;i++)S.bloom(lo+w*(i+.5)/k,.42,c0-.1,.6,.5,0x4f6b38,i%2?0x7d95cf:0xd9a5bd,i+n*9,14,.13);if(w>4)tree(m,cm,6.6,2.0,n?0x4f6f38:0x6a7f3d,n+5);return;
        }
        // a box parterre: a frame, a cross of beds, something in the middle, a figure at each corner
        const a0=big&&w>10?(s<0?hi-10:lo):lo+.1,a1=big&&w>10?(s<0?hi:lo+10):hi-.1,W=a1-a0,am=(a0+a1)/2,tight=W<4.2;soil(a0+.1,a1-.1,c0+.1,c1-.1);frame(a0,a1,c0,c1,.42,.34);
        if(!tight){const r=1.75;for(const x of [-1,1])for(const z of [-1,1]){const u0=x<0?a0+.6:am+r*.55,u1=x<0?am-r*.55:a1-.6,v0=z<0?c0+.55:cm+.35,v1=z<0?cm-.35:c1-.55;if(u1-u0>.6&&v1-v0>.5)flowers(u0,u1,v0,v1,(x+3)*13+(z+3)*5+n,FL[(x*z>0)?0:1]);}
          if(big){S.floor(EK.arc(am,cm,1.95,6.2832,0,20).slice(0,-1).reverse(),.045,"gravel",0xc2b391);fountain(am,cm,q.stone||0xd6ccb4,kind==="south"?0x2f6f7a:null);}else S.topiary(am,cm,0,2.6,kind==="yew"?"tiers":"cone",BOX,n);}
        else flowers(a0+.55,a1-.55,c0+.55,c1-.55,n*17,FL[n%2]);
        for(const x of [a0+.5,a1-.5])for(const z of tight?[c1-.5]:[c0+.5,c1-.5]){if(kind==="south"){S.lathe(x,z,.0,[[.2,0],[.34,.2],[.4,.5],[.3,.72],[.22,.8],[.26,.86],[.18,.86]],12,"plain",0xa86844);S.blob(x,1.05,z,.34,.3,0x6b7f55,x*3+z,{rough:.4});}else S.topiary(x,z,0,kind==="yew"?2.3:1.7,kind==="yew"?"column":"ball",BOX,x+z);}
      });
      // the gate end of the walk: a pair of plinths with urns; along the far side a rank of trees
      if(kind!=="modern"&&kind!=="cottage")for(const s of [-1,1]){const a=aD+s*1.25,c=fa-.75;S.box(a-.26,a+.26,-.1,.72,c-.26,c+.26,"plain",q.stone||0xd6ccb4,"b");S.sweep([[a-.26,c-.26],[a-.26,c+.26],[a+.26,c+.26],[a+.26,c-.26]],.66,P.cap(.1,.05),"plain",q.stone||0xd6ccb4,{closed:true});S.urn(a,c,.76,.62,q.stone||0xd6ccb4,kind==="south"?0x6b7f55:FL[1]);solid(a-.26,a+.26,0,1.2,c-.26,c+.26);}
      {const far=dA>0?-half+.7:half-.7,z0=hF-p.hd*.55,z1=Z0-1.2,n=Math.max(2,Math.round((z1-z0)/2.3));if(Math.abs(far-A(p.t))>p.hw/2+1.35)for(let i=0;i<=n;i++){const c=z0+(z1-z0)*i/n;if(kind==="south")S.cypress(far,c,0,5.6+rnd(i)*1.2,0x3a5330,i+3);else if(kind==="modern"||kind==="cottage"){if(i%2===0||!lite)tree(far,c,kind==="modern"?4.6+rnd(i):5.4+rnd(i)*1.4);}else if(kind==="yew")S.topiary(far,c,0,3.1,"cone",0x2f4a2b,i);else{S.rod([far,0,c],[far,1.9,c],.07,7,"wood",0x5c4a3a);S.box(far-.5,far+.5,1.7,3.9,c-.95,c+.95,"leaf",sh(GREEN,1.0+.1*rnd(i)));}}}
    });
    const m=S.mesh("estate-grounds");if(!m)return null;m.position.set(p.cx,y0,p.cz);m.updateMatrix();root.add(m);for(const c of cols)c.ref=m;
    // its trees are the towns' own (city/townkit.js), culled with the garden they stand in
    if(trees.length&&C.townKit&&C.townKit.trees){const g=new window.THREE.Group();g.name="estate-trees";root.add(g);C.townKit.trees({root:g,y:y0,list:trees});for(const t of g.children.slice()){if(!t.count){g.remove(t);continue;}t.computeBoundingSphere();t.frustumCulled=true;}}
    return m;
  };

  // a stainless cable rail along a plan path, and nobody walks through it
  function cables(H,S,path,y,h,col){
    H.fence(path,y,y+h,.08);
    S.sweep(path,y+h-.04,[[-.03,0],[.03,0],[.03,.035],[-.03,.035]],"plain",col,{loop:true});
    if(!S.low)for(let i=1;i<7;i++)S.sweep(path,y+h*i/7.6,[[-.004,0],[.004,0],[.004,.008],[-.004,.008]],"plain",0x8d9396,{loop:true});
    for(let i=0;i+1<path.length;i++){
      const p=path[i],q=path[i+1],l=Math.hypot(q[0]-p[0],q[1]-p[1]),n=Math.max(1,Math.round(l/1.5));
      S.turn(p[0],p[1],Math.atan2(q[1]-p[1],q[0]-p[0]),()=>{for(let k=0;k<=n;k++)S.box(l*k/n-.018,l*k/n+.018,y,y+h-.03,-.018,.018,"plain",col,"bt");});
    }
  }
  /* A terrace or a flat roof: a slab r=[a0,a1,c0,c1] with its top at y, t thick; o.lip its edge's colour, o.under a timber soffit,
     o.rail the plan path of its rail, o.floor paving */
  function slab(H,S,r,y,t,col,o){
    o=o||{};
    S.box(r[0],r[1],y-t,y-.02,r[2],r[3],"plain",col,"btk");
    if(o.under!==false)S.poly([[r[0],y-t,r[2]],[r[1],y-t,r[2]],[r[1],y-t,r[3]],[r[0],y-t,r[3]]],"boards",o.under||0x9a6a44);
    S.poly([[r[0],y-.02,r[3]],[r[1],y-.02,r[3]],[r[1],y-.02,r[2]],[r[0],y-.02,r[2]]],o.roof?"seam":"flags",o.floor||(o.roof?0x7d8184:0xbdb5a5));
    if(o.lip!=null)S.sweep([[r[0],r[2]],[r[0],r[3]],[r[1],r[3]],[r[1],r[2]]],y-.05,[[0,0],[.03,0],[.03,.09],[-.08,.09],[-.08,.03]],"plain",o.lip,{open:true});
    if(!o.roof)H.plat(r[0],r[1],r[2],r[3],y);
    if(o.rail)cables(H,S,o.rail,y,1.0,METAL);
  }
  // glass from slab to slab: dark spandrels under and over the shell's own light, a slim post at each end
  function glazed(H,S,p){
    const y0=p.k*H.FH+(p.k?0:.02),y1=(p.k+1)*H.FH-.02,c=H.SK;
    S.box(p.t0-.05,p.t1+.05,y0,p.y0,c-.05,c+.012,"plain",0x30383c,"kbt");S.box(p.t0-.05,p.t1+.05,p.y1,y1,c-.05,c+.012,"plain",0x30383c,"kbt");
    for(const t of [p.t0-.05,p.t1+.05])S.box(t-.03,t+.03,y0,y1,c-.05,c+.045,"plain",METAL,"kbt");
    S.box(p.t0-.05,p.t1+.05,p.y0-.03,p.y0+.02,c-.05,c+.03,"plain",METAL,"k");
  }
  // round a deck; where it runs out past the corner of the house (L either way) the rail comes back along it to the wall
  const RAIL=(r,L)=>{const b=r[2]+.08,P=[[r[0]+.08,r[2]],[r[0]+.08,r[3]-.08],[r[1]-.08,r[3]-.08],[r[1]-.08,r[2]]];if(r[0]<-L-.4){P[0][1]=b;P.unshift([-L,b]);}if(r[1]>L+.4){P[P.length-1][1]=b;P.push([L,b]);}return P;};
  // what a flat roof carries: a skylight, the cooling plant behind a louvred screen, vents. y the roof
  function plant(H,S,y,s){
    const {W,D}=H,k=W>=15?1:.7,x=-s*W*.2,z=-D*.66,g=0x9aa1a4,w=1.5*k,e=.95*k;
    S.box(x-w,x+w,y,y+.05,z-e,z+e,"plain",sh(g,.7),"b");for(const c of [z-e,z+e])for(let i=0;i<5;i++)S.box(x-w,x+w,y+.12+i*.17,y+.24+i*.17,c-.02,c+.02,"plain",g);for(const a of [x-w,x+w])for(let i=0;i<5;i++)S.box(a-.02,a+.02,y+.12+i*.17,y+.24+i*.17,z-e,z+e,"plain",sh(g,.94));
    for(const a of [x-w,x+w])for(const c of [z-e,z+e])S.box(a-.05,a+.05,y,y+1.0,c-.05,c+.05,"plain",sh(g,.6),"b");
    for(const a of [-.5,.5]){S.box(x+a*w-.42*k,x+a*w+.42*k,y+.05,y+.8,z-.4*k,z+.4*k,"plain",0xc9cbc8,"b");S.lathe(x+a*w,z,y+.8,[[.3*k,0],[.3*k,.05],[.24*k,.05],[.05,.02]],12,"plain",0x3a3f42);}
    H.mass(x-w,x+w,y-.1,y+1,z-e,z+e);
    const u=s*W*.1,v=-D*.34;S.box(u-1.1*k,u+1.1*k,y,y+.28,v-.75*k,v+.75*k,"plain",0xc6c8c4,"b");S.box(u-1.0*k,u+1.0*k,y+.28,y+.33,v-.65*k,v+.65*k,"plain",0x8fa6b0,"b");S.box(u-.02,u+.02,y+.33,y+.36,v-.65*k,v+.65*k,"plain",g,"b");
    for(const p of [[s*W*.3,-D*.6,.5],[s*W*.33,-D*.62,.34],[-s*W*.33,-D*.3,.42]])S.lathe(p[0],p[1],y,[[.09,0],[.07,.04],[.07,p[2]],[.12,p[2]+.02],[.12,p[2]+.08],[0,p[2]+.13]],10,"plain",0x8a9093);
  }
  // the terrace the back rooms open on: paving, a step of stone, a low planted wall at each end
  function terrace(H,S,w,d,col){
    S.box(-w,w,-.25,.06,-H.D-d,-H.D,"flags",col,"b");H.plat(-w,w,-H.D-d,-H.D,.06);
    for(const e of [-1,1]){const a=e*(w-.3);S.box(a-.3,a+.3,.05,.5,-H.D-d+.05,-H.D-.12,"plain",sh(col,1.08),"b");S.box(a-.24,a+.24,.48,.52,-H.D-d+.11,-H.D-.18,"plain",0x3c3026,"b");const n=Math.max(2,Math.round(d/.45));for(let i=0;i<n;i++)S.blob(a,.62,-H.D-d+.25+(d-.5)*i/(n-1),.26,.24,i%2?0x5b7a46:0x6b8650,i*7+e,{rough:.35});H.solid(a-.3,a+.3,0,.5,-H.D-d+.05,-H.D-.12);}
  }
  // the way in: a timber wall the door is one panel of, a thin steel canopy
  function entry(H,S,wood,w,q){
    q=q||{};const y=q.y||2.62;
    S.wall(-w,w,-.05,y,[{t0:-H.doorW/2,t1:H.doorW/2,y0:-1,y1:H.doorH,rev:.1}],H.SK+.06,"boards",wood,{rot:true,revCol:METAL});
    for(const s of [-1,1])S.box(s*w-.04,s*w+.04,0,y,H.SK,H.SK+.1,"plain",METAL,"kb");
    if(q.canopy!==false){S.box(-w-.35,w+.35,y,y+.14,0,1.9,"plain",METAL,"bk");S.poly([[-w-.35,y,0],[w+.35,y,0],[w+.35,y,1.9],[-w-.35,y,1.9]],"boards",wood);H.lamp(-w*.5,y-.01,1,.05);H.lamp(w*.5,y-.01,1,.05);}
    for(let i=0;i<2;i++)S.box(-w-.6+i*.3,w+.6-i*.3,-.25,.05+i*.07,0,2.9-i*.9,"slab",0xc2baa8,"bk");
    H.plat(-w-.6,w+.6,0,2.9,.05);H.plat(-w-.3,w+.3,0,2.0,.12);
    S.box(H.doorW/2+.14,H.doorW/2+.19,.7,1.9,H.SK+.1,H.SK+.14,"plain",0xb9bdbf);
  }
  const chimneyWall=(H,S,a0,a1,c0,c1,y1,lay,col)=>{S.box(a0,a1,-.25,y1,c0,c1,lay,col,"b");S.box(a0-.06,a1+.06,y1,y1+.12,c0-.06,c1+.06,"plain",sh(col,1.08));if(c1>0)H.solid(a0,a1,-.2,y1,0,c1);H.mass(a0,a1,H.top,y1,c0,Math.min(0,c1));};
  // hanging green over a terrace edge
  const spill=(S,a0,a1,c,y,salt)=>{const n=Math.round((a1-a0)/.42);for(let i=0;i<n;i++)S.blob(a0+(a1-a0)*(i+.5)/n,y-.02-(i*7%3)*.07,c,.27,.24,i%3?0x4c6b3a:0x5d7a44,salt+i,{rough:.35});};

  const DESIGN={
    /* THE GLASS PAVILION: an upper storey as one white frame, thrown out over the garden front on thin columns, all glass below;
       a blade of stone runs through the house and out over the water */
    pavilion(ctx,q){
      const white=q.body||0xe2e0da,stone=q.stone||0xb8a68a,wood=q.wood||0x9a6a42,H=EK.house(ctx,{wall:white,roof:0x6e7376,win:"curtain",frame:METAL,own:{lay:"stucco",trim:wood,flat:true}}),{W,D,FH,st,top,SK}=H,L=W/2,big=W>=15,d=big?3.1:1.9;
      H.set({low:!big,reach:{f:Math.max(2.92,d+(big?1.18:.7)),r:1.2,l:.7,b:big?2.6:1.6},rise:1});
      const s=q.towerSide||(ctx.hash(0xaf21)<.5?-1:1),sa=s*(L-(big?3.6:2.2));
      for(let k=0;k<st;k++){
        const g={w:big?3.6:2.4,sill:.3,head:FH-.3,margin:.9,per:big?4.1:2.9,m:{style:"curtain"}};
        H.row("f",k,Object.assign({},g,{odd:true,skip:a=>Math.abs(a-sa)<g.w/2+.5}));H.row("b",k,g);H.row("l",k,Object.assign({},g,{w:k?2.4:3}));H.row("r",k,Object.assign({},g,{w:k?2.4:3}));
      }
      H.tint(q.door||0x4a3222,0x2a2f32);
      H.paint(S=>{
        H.wall(-.25,top+.5,"stucco",white,{rev:METAL});H.each(p=>glazed(H,S,p));
        H.ring(-.25,[[.02,0],[.02,.36]],"plain",0x4a4f52,{});
        for(let k=1;k<st;k++){
          const y=k*FH+.02,y1=k===st-1?top+.42:(k+1)*FH-.16,r=[-L-.5,L+.5,0,d];
          slab(H,S,r,y,.4,white,{under:wood,lip:sh(white,1.03),rail:k===st-1?[[r[0]+.5,d-.1],[r[1]-.5,d-.1]]:RAIL(r,L)});
          if(k===st-1){S.box(r[0],r[0]+.42,y,y1,0,d,"stucco",white,"bt");S.box(r[1]-.42,r[1],y,y1,0,d,"stucco",white,"bt");H.solid(r[0],r[0]+.42,y,y1,0,d);H.solid(r[1]-.42,r[1],y,y1,0,d);}
        }
        slab(H,S,[-L-.5,L+.5,0,d+.35],top+.6,.36,white,{under:wood,lip:0x3a4043,roof:true});
        S.box(-L-.1,L+.1,top+.2,top+.58,-D-.1,0,"plain",white,"b",null);S.box(-L+.4,L-.4,top+.5,top+.6,-D+.4,-.4,"seam",0x7d8184);plant(H,S,top+.6,s);terrace(H,S,L*.72,big?2.3:1.4,0xbdb5a5);
        for(const a of [-L+.2,-L*.36,L*.36,L-.2])if(Math.abs(a-sa)>1.4){S.rod([a,.05,d-.45],[a,FH-.36,d-.45],.075,12,"plain",0xd8d8d4);H.solid(a-.08,a+.08,0,FH-.3,d-.53,d-.37);}
        // the garden side
        if(big&&st>1)slab(H,S,[-L*.75,L*.75,-D-2.2,-D],FH+.04,.3,white,{under:wood,lip:sh(white,1.03)}),cables(H,S,[[L*.75-.08,-D],[L*.75-.08,-D-2.12],[-L*.75+.08,-D-2.12],[-L*.75+.08,-D]],FH+.04,1,METAL);
        // the blade of stone, and the flue in it
        chimneyWall(H,S,sa-.95,sa+.95,-1.4,d+(big?1.1:.4),top+1.7,"slab",stone);
        
        // the bedroom side's cedar screen
        for(const f of ["l","r"])H.on(f,()=>{if(st<2)return;const e=D/2-.3,n=Math.round(e*2/.24);for(let i=0;i<n;i++){const a=-e+2*e*(i+.5)/n;if(H.holes(f).some(p=>p.k&&a>p.t0-.1&&a<p.t1+.1))continue;S.box(a-.045,a+.045,FH+.1,top+.1,SK,SK+.1,"wood",wood,"k",{rot:true});}});
        entry(H,S,wood,big?2.1:1.5,{canopy:st<2||d<1.5});
      });
    },
    /* THE OVERLOOK: three decks slid over one another to the view, a stair tower of travertine, a thin roof on slender posts */
    terraces(ctx,q){
      const white=q.body||0xe6e3dc,trav=q.stone||0xcdbb9b,wood=q.wood||0x8c5d3a,H=EK.house(ctx,{wall:white,roof:0x767a7c,win:"curtain",frame:METAL,own:{lay:"stucco",trim:wood,flat:true}}),{W,D,FH,st,top,SK}=H,L=W/2,big=W>=15,s=q.towerSide||(ctx.hash(0xaf22)<.5?-1:1),d0=big?4.2:2.3;
      H.set({low:!big,reach:{f:d0+.6,r:big?2.2:1.2,l:big?2.2:1.2,b:1.6},rise:1});
      const tw=big?3.4:2.2,ta=s*(L-tw/2+.4);
      for(let k=0;k<st;k++){
        const g={w:big?3.7:2.3,sill:.3,head:FH-.3,margin:.8,per:big?4.2:2.9,m:{style:"curtain"}};
        H.row("f",k,Object.assign({},g,{a0:s<0?-L+tw+.3:-L+.6,a1:s<0?L-.6:L-tw-.3,m:{style:"curtain",clear:.45}}));H.row("b",k,g);H.row("l",k,Object.assign({},g,{w:2.6,per:3.8}));H.row("r",k,Object.assign({},g,{w:2.6,per:3.8}));
      }
      H.tint(q.door||0x5a3c26,0x2a2f32);
      H.paint(S=>{
        H.wall(-.25,top+.45,"stucco",white,{rev:METAL});H.each(p=>glazed(H,S,p));H.ring(-.25,[[.02,0],[.02,.36]],"plain",0x4a4f52,{});
        for(let k=1;k<=st;k++){
          const roof=k===st,y=roof?top+.55:k*FH+.02,slide=(k%2?1:-1)*s*(big?1.5:.7)*(roof?.4:1),d=roof?d0*.86:k%2?d0:d0*.7,r=[-L-.4+Math.min(0,slide),L+.4+Math.max(0,slide),0,d];if(s>0)r[1]=Math.min(r[1],ta-tw/2);else r[0]=Math.max(r[0],ta+tw/2);
          slab(H,S,r,y,roof?.3:.42,white,{under:wood,lip:roof?METAL:sh(white,1.03),roof:roof,rail:roof?null:RAIL(r,L)});
          if(!roof){ // a planter built into the edge, its plants over it
            const p0=s>0?r[0]+.3:r[1]-(big?5:2.8),p1=p0+(big?4.7:2.5);S.box(p0,p1,y,y+.42,d-.78,d-.2,"plain",sh(white,.95),"b");S.box(p0+.05,p1-.05,y+.4,y+.43,d-.73,d-.25,"plain",0x3c3026);if(!EK.lite)spill(S,p0+.1,p1-.1,d-.4,y+.52,k*31);}
          else for(const a of [r[0]+.7,(r[0]+r[1])/2,r[1]-.7]){S.rod([a,(st-1)*FH+.04,d-.55],[a,y-.3,d-.55],.05,10,"plain",0xd0d2d0);}
          if(k===1)for(const a of [r[0]+.9,r[1]-.9])if(Math.abs(a)>2.2){S.box(a-.32,a+.32,-.25,y-.42,d-1.2,d-.5,"slab",trav,"bt");H.solid(a-.32,a+.32,0,y-.4,d-1.2,d-.5);}
        }
        S.box(-L-.1,L+.1,top+.15,top+.5,-D-.1,0,"plain",white,"b");S.box(-L+.4,L-.4,top+.4,top+.52,-D+.4,-.4,"seam",0x7d8184);plant(H,S,top+.52,s);terrace(H,S,L*.7,1.4,0xc6bda9);
        // back and sides: a balcony the width of the rooms
        for(let k=1;k<st;k++)slab(H,S,[-L*.7,L*.7,-D-1.3,-D],k*FH+.04,.26,white,{under:wood,lip:sh(white,1.03)}),cables(H,S,[[L*.7-.08,-D],[L*.7-.08,-D-1.22],[-L*.7+.08,-D-1.22],[-L*.7+.08,-D]],k*FH+.04,1,METAL);
        // the stair tower: travertine, one tall slot of glass
        const y1=top+2.3,c1=big?1.7:.9;S.wall(ta-tw/2,ta+tw/2,-.25,y1,[{t0:ta-.35,t1:ta+.35,y0:.8,y1:y1-.7}],c1,"slab",trav,{rev:.25});S.sash(ta-.35,ta+.35,.8,y1-.7,c1,{deep:.22,frame:METAL,nx:1,ny:st*2+1,sill:false,fw:.05,room:false});
        S.box(ta-tw/2,ta-tw/2+.02,-.25,y1,-2.2,c1-.001,"slab",trav,"tbkfr");S.box(ta+tw/2-.02,ta+tw/2,-.25,y1,-2.2,c1-.001,"slab",trav,"tbkfl");S.box(ta-tw/2,ta+tw/2,top,y1,-2.22,-2.2,"slab",trav,"tbf");S.box(ta-tw/2-.05,ta+tw/2+.05,y1,y1+.12,-2.25,c1+.05,"plain",sh(trav,1.08));H.solid(ta-tw/2,ta+tw/2,-.2,y1,0,c1);H.mass(ta-tw/2,ta+tw/2,top,y1,-2.2,0);
        for(const f of [s<0?"r":"l"])H.on(f,()=>{const e=D/2-.3,n=Math.round(e*2/.26);for(let i=0;i<n;i++){const a=-e+2*e*(i+.5)/n;for(let k=1;k<st;k++)if(!H.holes(f).some(p=>p.k===k&&a>p.t0-.1&&a<p.t1+.1))S.box(a-.05,a+.05,k*FH+.1,(k+1)*FH-.1,SK,SK+.09,"wood",wood,"k",{rot:true});}});
        entry(H,S,wood,big?1.9:1.4,{canopy:false});
      });
    },
    /* COPPER FALLS: fieldstone piers, ribbons of casement between them, balconies held out over nothing, low copper hips over all */
    prairie(ctx,q){
      const rock=q.stone||0xa8977c,plaster=q.body||0xd8caa8,cop=q.roof||0x6f8f80,wood=q.wood||0x6e4a30,H=EK.house(ctx,{wall:plaster,roof:cop,win:"curtain",frame:0x4a3526,own:{lay:"rubble",col:rock,trim:wood,rl:"seam"}}),{W,D,FH,st,top,SK}=H,L=W/2,big=W>=15,s=q.towerSide||(ctx.hash(0xaf23)<.5?-1:1),d=big?3.4:1.9,ov=big?1.9:1.1;
      H.set({low:!big,reach:{f:Math.max(2.92,d+.6),r:ov+.2,l:ov+.2,b:ov+.2},rise:2.6});
      const pierX=big?[-L+.7,-L*.34,L*.34,L-.7]:[-L+.6,L-.6],hit=(a,w)=>pierX.some(x=>Math.abs(x-a)<w/2+.55);
      for(let k=0;k<st;k++){
        const hi=k?.95:.6,g={sill:hi,head:FH-.42,m:{style:"curtain"}};
        if(big)for(const x of [-L*.68+.02,L*.68-.02])H.win("f",k,x,L*.66-1.5,g.sill,g.head,{style:"curtain"});
        if(k)H.win("f",k,0,L*.68-1.3,.3,g.head,{style:"curtain",tall:true});else for(const x of [-1,1])H.win("f",0,x*(L*.17+.75),1.0,.6,g.head,{style:"curtain",clear:.1});
        if(!big)H.row("f",k,Object.assign({w:1.6,n:2,margin:1.3},g));
        H.row("b",k,Object.assign({w:2.6,per:3.6,margin:1.2},g));for(const f of ["l","r"])H.row(f,k,Object.assign({w:2.3,per:3.8,margin:1.5},g));
      }
      H.tint(q.door||0x5c3a22,0x7a5030);
      H.paint(S=>{
        const band=(y,h)=>H.ring(y,[[0,0],[.09,0],[.09,h],[0,h]],"plain",sh(plaster,1.04));
        H.wall(-.25,FH-.1,"rubble",rock,{rev:wood});H.wall(FH-.1,top+.2,"stucco",plaster,{rev:wood});for(let k=1;k<st;k++)band(k*FH-.14,.3);H.ring(.5,P.string(.1,.08),"plain",sh(rock,1.18));
        H.each(p=>{const w=.1;for(const b of [[p.t0-w,p.t0,p.y0-w,p.y1+w],[p.t1,p.t1+w,p.y0-w,p.y1+w],[p.t0,p.t1,p.y1,p.y1+w],[p.t0,p.t1,p.y0-w,p.y0]])S.box(b[0],b[1],b[2],b[3],SK-.04,SK+.04,"wood",wood,"k",{rot:b[3]-b[2]>b[1]-b[0]});});
        for(const x of pierX){S.box(x-.55,x+.55,-.25,top+.1,0,.62,"rubble",rock,"bk");S.box(x-.62,x+.62,FH*st-.55,FH*st-.4,0,.68,"plain",sh(rock,1.2),"k");H.solid(x-.55,x+.55,-.2,top,0,.62);}
        // the balconies: plastered parapets, one above the other and not in line
        for(let k=1;k<st;k++){
          const e=k%2?1:.62,x0=s*(k%2?0:L*.12)-(L-.2)*e,x1=s*(k%2?0:L*.12)+(L-.2)*e,dd=k%2?d:d*.72,y=k*FH+.01;
          S.box(x0,x1,y-.36,y,0,dd,"plain",plaster,"bk");S.poly([[x0,y-.36,0],[x1,y-.36,0],[x1,y-.36,dd],[x0,y-.36,dd]],"boards",wood);S.poly([[x0,y+.01,dd],[x1,y+.01,dd],[x1,y+.01,0],[x0,y+.01,0]],"flags",0xb0a48e);H.plat(x0,x1,0,dd,y+.01);
          const R=[[x0,0],[x0,dd],[x1,dd],[x1,0]];S.sweep(R,y-.36,[[0,0],[0,1.16],[.05,1.17],[.05,1.27],[-.29,1.27],[-.29,1.17],[-.24,1.16],[-.24,.36]],"stucco",plaster,{open:false});S.sweep(R,y+.8,[[.012,0],[.055,0],[.055,.11],[.012,.11]],"plain",sh(plaster,1.08),{open:true});
          for(const c of [[x0,x1,dd-.24,dd],[x0,x0+.24,0,dd],[x1-.24,x1,0,dd]])H.solid(c[0],c[1],y,y+.9,c[2],c[3]);
          if(!EK.lite)spill(S,s>0?x0+.4:x1-3.4,s>0?x0+3.4:x1-.4,dd-.1,y+.98,k*17);
        }
        // the roofs: a broad low hip, a second one crossing it and standing higher
        const hw=Math.min(W,D)/2+SK,rp=.34,cap={hips:sh(cop,1.12),capR:.05,soffit:0xa07a52,fascia:sh(cop,.8),fasciaH:.24};
        const ry=H.hip(top+.22,[[-ov,0],[hw,(hw+ov)*rp]],"seam",cop,Object.assign({},cap));
        if(big){const cw=L*.62,xo=s*L*.24,y2=top+1.35;S.box(xo-cw,xo+cw,top,y2,-D*.72,-D*.18+1.2,"stucco",plaster,"b");H.hip(y2,[[-1.3,0],[Math.min(cw,(D*.54+1.2)/2),(Math.min(cw,(D*.54+1.2)/2)+1.3)*rp]],"seam",cop,Object.assign({rect:[xo-cw,xo+cw,-D*.72,-D*.18+1.2]},cap));
          for(let i=0;i<5;i++){const a0=xo-cw+.35+i*(2*cw-.7)/5,a1=a0+(2*cw-.7)/5-.2;S.box(a0-.06,a1+.06,y2-.78,y2-.1,-D*.18+1.2,-D*.18+1.24,"wood",wood,"k");S.sash(a0,a1,y2-.72,y2-.16,-D*.18+1.3,{deep:.05,frame:wood,nx:2,ny:1,sill:false,fw:.04});}}
        // the hearth the house is built round
        const cx=-s*L*.42;chimneyWall(H,S,cx-1.25,cx+1.25,-D*.5-.7,-D*.5+.7,ry+1.5,"rubble",rock);S.box(cx-.8,cx+.8,ry+1.6,ry+1.85,-D*.5-.4,-D*.5+.4,"plain",0x3a3a38);
        entry(H,S,wood,big?1.35:1.15,{canopy:st<2});for(const x of [-1,1])H.lamp(x*1.8,2.1,.75,.06);
      });
    },
    /* SLATE HOUSE: two sharp gabled barns side by side, slate from the ground to the ridge, their street ends all glass; cedar between */
    barns(ctx,q){
      const slate=q.body||0x575e66,wood=q.wood||0xa5764a,H=EK.house(ctx,{wall:slate,roof:slate,win:"curtain",frame:METAL,own:{lay:"slate",trim:wood,rl:"slate",kind:"gable"}}),{W,D,FH,st,top,SK}=H,L=W/2,big=W>=15,d=big?1.5:.7,bw=big?W*.36:W*.5-1.35;
      H.set({low:!big,reach:{f:Math.max(2.92,d+1.6),r:.4,l:.4,b:.4},rise:4});
      const xa=[-(L-bw/2),L-bw/2],rise=bw/2*1.3;
      for(let k=0;k<st;k++){
        for(const x of xa)H.win("f",k,x,bw-1.3,.3,FH-.3,{style:"curtain",barn:true});
        if(k)H.win("f",k,0,Math.min(3.6,W-2*bw-1),.3,FH-.3,{style:"curtain"});
        const g={w:1.5,sill:k?.9:.3,head:FH-.42,margin:1.3,m:{style:"curtain"}};H.row("b",k,Object.assign({per:3.4},g,{w:2.2}));for(const f of ["l","r"])H.row(f,k,Object.assign({per:3.7},g,{w:k?1.1:1.9}));
      }
      H.tint(q.door||0x8a5a34,0x2a2f32);
      H.paint(S=>{
        const plate=top+.15,E={over:.02,verge:.02,trim:METAL,soffit:METAL,wallLay:"slate",wallCol:slate,wallC:.001,board:.1,thick:.1,caps:sh(slate,1.15),capR:.06};
        H.wall(-.25,plate,"slate",slate,{rev:METAL});H.ring(-.25,[[.03,0],[.03,.4],[0,.42]],"plain",0x3a3f42,{});
        H.each(p=>{if(p.barn)return;for(const b of [[p.t0-.07,p.t0,p.y0-.07,p.y1+.07],[p.t1,p.t1+.07,p.y0-.07,p.y1+.07],[p.t0,p.t1,p.y1,p.y1+.07],[p.t0-.0,p.t1,p.y0-.07,p.y0]])S.box(b[0],b[1],b[2],b[3],SK-.08,SK+.12,"plain",METAL,"k");});
        for(const x of xa){
          const x0=x-bw/2,x1=x+bw/2,g0=x0+.42,g1=x1-.42,hs=[{t0:g0,t1:g1,y0:.12,y1:plate-.2}];
          S.wall(x0,x1,-.25,plate,hs,d,"slate",slate,{rev:.45,revCol:sh(wood,1.0),revLay:"boards"});for(const e of [0,1])S.box(e?x1-.02:x0,e?x1:x0+.02,-.25,plate,0,d-.001,"slate",slate,"tbk"+(e?"l":"r"));
          // the glass end, floor to ridge, a steel frame with a cedar floor line
          for(let k=0;k<st;k++)S.sash(g0,g1,k*FH+(k?.16:.12),k===st-1?plate-.2:(k+1)*FH-.16,d,{deep:.42,frame:METAL,nx:big?4:3,ny:2,sill:false,fw:.05});for(let k=1;k<st;k++)S.box(g0,g1,k*FH-.16,k*FH+.16,d-.45,d-.32,"boards",wood,"k");
          const k=(bw/2-.42)/(bw/2),ty=plate+.02,tr=rise*k-.05;S.panel([[x0,plate],[x1,plate],[x,plate+rise]],d,"slate",slate,[[[g0+.03,ty+.1],[g1-.03,ty+.1],[x,ty+tr]]]);S.panel([[g0,ty],[g1,ty],[x,ty+tr+.1]],d-.42,"glassw",0xa6b1b4,null,{fit:[g0,ty,g1-g0,tr+.1]});
          for(const y of [ty+.1])S.box(g0,g1,y-.06,y+.04,d-.42,d-.34,"plain",METAL,"k");for(let i=1;i<4;i++){const a=g0+(g1-g0)*i/4,h=tr*(1-Math.abs(a-x)/((g1-g0)/2));if(h>.3)S.box(a-.025,a+.025,ty,ty+h,d-.42,d-.36,"plain",METAL,"kbt");}
          for(const e of [0,1]){const a=e?[g1,ty]:[g0,ty],b=[x,ty+tr+.1],v=[[a[0],a[1],d],[a[0],a[1],d-.42],[b[0],b[1],d-.42],[b[0],b[1],d]];S.poly(e?v.reverse():v,"boards",wood);}const w=S.world(x,ty+tr*.34,d-.41);if(S.pane)S.pane(w[0],w[1],w[2],(g1-g0)*.5,tr*.5,S.f.nx,S.f.nz);
          S.gable(x0,x1,-D-SK,d,plate,rise,"slate",slate,Object.assign({},E,{wallCol:null,vergeB:.02}));S.at2(-1,()=>S.panel([[x0,plate],[x1,plate],[x,plate+rise]],D+SK,"slate",slate));
          for(let i=0;i<4;i++)H.mass(x0+bw/2*(i+.5)/4,x1-bw/2*(i+.5)/4,plate-.1,plate+rise*(i+.5)/4,-D,0);H.solid(x0,x1,-.2,plate,0,d);
          S.box(x-.5,x+.5,plate+rise*.4,plate+rise+1.0,-D*.62-.4,-D*.62+.4,"plain",METAL,"b");
        }
        // between them: cedar, a flat steel roof, the way in under it
        const m0=xa[0]+bw/2,m1=xa[1]-bw/2;S.wall(m0,m1,FH-.1,plate+.35,H.holes("f"),SK+.05,"boards",wood,{rot:true,revCol:METAL});S.box(m0,m1,plate+.3,plate+.5,-D-SK,d+.1,"plain",METAL,"b");S.poly([[m0,plate+.3,-.1],[m1,plate+.3,-.1],[m1,plate+.3,d+.1],[m0,plate+.3,d+.1]],"boards",wood);
        if(st>1){const r=[m0+.02,m1-.02,0,d+.05];slab(H,S,r,FH+.02,.26,0x5a5f61,{under:wood,lip:METAL,rail:[[r[0],d-.05],[r[1],d-.05]]});H.solid(r[0],r[1],FH,FH+1,d-.1,d+.02);}
        entry(H,S,wood,Math.min(1.9,(m1-m0)/2-.1),{y:Math.min(2.6,FH-.3),canopy:st<2});
      });
    }
  };
  // which one: the call's own (dress.design), or by where it stands
  C.registerFacade("terracevilla",{
    label:"Terrace Villa",maxStoreys:3,structure:"glassbox",window:"curtain",crownsRoof:true,ownDoor:true,
    build(ctx,F,spec){
      const q=spec||{},ids=["pavilion","terraces","prairie","barns"],id=DESIGN[q.design]?q.design:ids[Math.min(3,ctx.hash(0xaf20)*4|0)];
      DESIGN[id](ctx,q);
    }
  });

  /* THE TERRACE TOWER: balconies all round with soft corners, each storey's drawn in or let out from the last in a slow wave, so the
     edge ripples up the front; planted ledges, bronze fins, a stone hall at the foot, a colonnade round the roof */
  C.registerFacade("terracetower",{
    label:"Terrace Tower",minStoreys:8,structure:"glassbox",window:"ribbon",crownsRoof:true,ownDoor:true,
    build(ctx,F,spec){
      const stone=0xddd9cf,bronze=[0x9a7450,0x7f8b8a,0x8a6c4c][Math.min(2,ctx.hash(0xaf31)*3|0)],H=EK.house(ctx,{wall:0x5a6a72,roof:stone,win:"ribbon",frame:0x243743,roofed:false}),{W,D,FH,st,top,SK}=H,L=W/2;
      H.set({low:true,reach:{f:4.2,r:1.9,l:1.9,b:1.9},rise:1});
      for(let k=0;k<st;k++)for(const f of ["f","r","b","l"]){const e=H.faces[f].span;if(!k){H.row(f,0,{w:2.6,per:3.4,sill:.3,head:FH-.35,margin:1.2,m:{style:"lobby",clear:1.6}});continue;}const n=Math.max(1,Math.round(e/6)),w=(e-1.8-.5*(n-1))/n;H.row(f,k,{n:n,w:w,sill:.55,head:FH-.4,margin:.9});}
      H.tint(0x4a3a2c,bronze);
      H.paint(S=>{
        H.wall(-.25,FH,"slab",0xc9b998,{rev:bronze});H.wall(FH,top+.02,"plain",0x3c484e,{rev:0x243743,c:.05});
        const ph=ctx.hash(0xaf32)*6.28,round=(o,r)=>{const x=L+o,b=D+o,P0=[];for(const c of [[x,o,0],[x,-b,1],[-x,-b,2],[-x,o,3]]){const cx=c[0]-Math.sign(c[0])*r,cc=c[1]===o?o-r:-b+r;for(let i=0;i<=(EK.lite?2:4);i++){const t=Math.PI/2-(c[2]*Math.PI/2)-i/(EK.lite?2:4)*Math.PI/2;P0.push([cx+Math.cos(t)*r,cc+Math.sin(t)*r]);}}return P0;};
        for(let k=1;k<=st;k++){
          const y=k*FH,o=k===st?1.25:1.05+.62*Math.sin(k*.62+ph)+(k===1?.5:0),R=round(o,1.7),CL={closed:true};
          S.sweep(R,y-.24,[[-o-.02,.02],[0,0],[.06,.05],[.06,.24],[0,.28]],"plain",stone,CL);S.sweep(R,y+.03,[[0,0],[-o-.02,.0]],"flags",0xb9b1a2,CL);
          if(k<st){S.sweep(R,y+.98,[[-.09,0],[-.03,0],[-.03,.05],[-.09,.05]],"plain",bronze,{closed:true,loop:true});for(const h of [.34,.66])S.sweep(R,y+h,[[-.07,0],[-.05,0],[-.05,.016],[-.07,.016]],"plain",0x8d9396,{closed:true,loop:true});S.each(R,(l)=>{const n=Math.max(1,Math.round(l/2));for(let i=0;i<n;i++)S.box(l*i/n-.018,l*i/n+.018,y+.04,y+1.0,-.08,-.04,"plain",bronze,"bt");},true);
            if(o>.8){H.plat(-L-o,L+o,0,o,y+.03);H.plat(-L-o,L+o,-D-o,-D,y+.03);H.plat(-L-o,-L,-D,0,y+.03);H.plat(L,L+o,-D,0,y+.03);const v=o-.12;for(const c of [[-L-o,L+o,v,o],[-L-o,L+o,-D-o,-D-v],[-L-o,-L-v,-D-o,o],[L+v,L+o,-D-o,o]])H.solid(c[0],c[1],y,y+1,c[2],c[3]);}
            if(o>1.25&&!EK.lite)for(const s of [-1,1]){const a=s*(L-2.4);S.box(a-1.3,a+1.3,y+.03,y+.5,o-.66,o-.14,"plain",stone,"b");for(let i=0;i<4;i++)S.blob(a-1+i*.66,y+.62,o-.4,.32,.3,i%2?0x4c6b3a:0x5d7a44,k*9+i+s,{rough:.3});}}
        }
        for(const f of ["f","r","b","l"])H.on(f,()=>{const e=H.faces[f].span/2,n=Math.max(1,Math.round(e*2/6));for(let i=0;i<=n;i++){const a=-e+.6+(2*e-1.2)*i/n;S.box(a-.09,a+.09,FH+.05,top+.05,.05,.34,"plain",bronze,"kbt");}});
        // the roof garden's colonnade
        const R=round(.2,1.4),y=top+(ctx.pp||.8)+.1,h=2.7;S.sweep(R,y+h,[[-1.5,0],[.25,0],[.25,.3],[-1.5,.3]],"plain",stone,{closed:true,loop:true});for(const c of [0,-D])for(let i=0;i<=6;i++){const a=(-L+.6)+(2*L-1.2)*i/6;S.rod([a,top,c?-D+.55:-.55],[a,y+h,c?-D+.55:-.55],.11,10,"plain",stone);}for(const a of [-L+.55,L-.55])for(let i=1;i<5;i++)S.rod([a,top,-D*i/5],[a,y+h,-D*i/5],.11,10,"plain",stone);
        // the hall: a wide canopy on the door, a stone apron
        S.box(-4,4,FH-.55,FH-.2,1.2,3.9,"plain",bronze,"b");S.poly([[-4,FH-.55,1],[4,FH-.55,1],[4,FH-.55,3.9],[-4,FH-.55,3.9]],"boards",0x8c6a48);for(const s of [-1,1]){S.rod([s*3.5,0,3.3],[s*3.5,FH-.5,3.3],.12,14,"plain",bronze);H.solid(s*3.5-.12,s*3.5+.12,0,FH-.5,3.18,3.42);H.lamp(s*1.6,FH-.57,2.4,.07);}S.box(-4.4,4.4,-.25,.13,0,4.1,"slab",0xc2b89f,"bk");H.plat(-4.4,4.4,0,4.1,.13);
      });
      H.doorcase({kind:"plain",col:bronze,side:true,sideW:.7,w:.14,transom:.3});
    }
  });
})(window.CBZ);

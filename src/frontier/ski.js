/* Pinecrest: the lift, and the run down.

   You ride it. A chair comes round the wheel every few seconds; you sit down in
   the next one and it takes you up over the trees, eighty seconds with the town
   getting small under your boots. At the top you strap in (city/snowboard.js, which
   rides whatever ground there is) and go. The run is cut into the mountain by
   towns.js (`ski`, F.skiRun); this file grooms it, gates it and lights it.

     F.skiHill(A, town, i)     builds it (dress.js), posts its people
     F.lift                    the state of the ride (checks read it)              */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const V=5.6,GAP=31,HANG=2.55,FARE=12;                                                // metres a second, metres between chairs, seat under the cable, dollars
  /* the cable: from wheel to wheel over towers that stand on the mountain */
  F.liftLine=i=>{
    const D=F.layoutOf(i).def.ski,[,cx,cz]=F.places[i],a=[cx+D.base[0],cz+D.base[1]],b=[cx+D.head[0],cz+D.head[1]],L=Math.hypot(b[0]-a[0],b[1]-a[1]),u=[(b[0]-a[0])/L,(b[1]-a[1])/L],n=Math.round(L/52),T=[];
    for(let k=0;k<=n;k++){const t=k/n,x=a[0]+u[0]*L*t,z=a[1]+u[1]*L*t,g=F.height(x,z);T.push({s:L*t,x,z,g,y:g+(k===0||k===n?HANG+.62:10.5)});}
    // (nowhere may a chair drag its passenger through the snow)
    for(let q=0;q<6;q++)for(let k=0;k<n;k++)for(let t=.1;t<1;t+=.1){const p=T[k],r=T[k+1],y=p.y+(r.y-p.y)*t,X=p.x+(r.x-p.x)*t,Z=p.z+(r.z-p.z)*t,g=Math.max(F.height(X-u[1]*1.75,Z+u[0]*1.75),F.height(X+u[1]*1.75,Z-u[0]*1.75)),want=g+HANG+(k===0&&t<.35||k===n-1&&t>.65?.6:3.4);if(y<want){const d=want-y;if(k>0)p.y+=d;if(k<n-1)r.y+=d;}}
    const at=s=>{s=Math.max(0,Math.min(L,s));let k=0;while(k<n-1&&T[k+1].s<s)k++;const p=T[k],r=T[k+1],t=(s-p.s)/(r.s-p.s);return{x:p.x+(r.x-p.x)*t,z:p.z+(r.z-p.z)*t,y:p.y+(r.y-p.y)*t-.35*Math.sin(Math.PI*t)};};
    return{a,b,L,u,towers:T,at};
  };
  if(!window.THREE)return;
  const THREE=window.THREE,g=C.game,HILLS=F.skiHills=[],m=new THREE.Matrix4(),q=new THREE.Quaternion(),AY=new THREE.Vector3(0,1,0),v=new THREE.Vector3(),one=new THREE.Vector3(1,1,1);
  const lift=F.lift={state:"none",hill:null,chair:-1,s:0};
  // chair k at time t: which side of the cable it is on, how far along, and where
  function chair(H,k,t){const W=H.W,loop=2*W.L;let s=(k*loop/H.n+t*V)%loop;const up=s<W.L,d=up?s:loop-s,p=W.at(d),o=up?1.75:-1.75;return{up,d,x:p.x-W.u[1]*o,y:p.y-HANG,z:p.z+W.u[0]*o,ry:Math.atan2(W.u[0],W.u[1])+(up?0:Math.PI)};}
  F.skiHill=(A,town,i)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const W=F.liftLine(i),R=F.skiRun(i),L=O.mats(),K=new O.Frame(A.root,0,0,0,0),D=F.layoutOf(i).def.ski,ry=Math.atan2(W.u[0],W.u[1]);
    const M={steel:L.paint(0x6f767b),green:L.paint(0x2f5a4a),dark:L.paint(0x24272a),wood:L.paint(0x6a4a32),woodB:L.paint(0x543a28),snow:L.paint(0xe6ebf0),red:L.paint(0xb23428),blue:L.paint(0x2f5f9a),orange:L.paint(0xd8691c),yellow:L.paint(0xd2a22e),lamp:L.glow(0xffe6b8,1.1)};
    const side=[-W.u[1],W.u[0]],P=(s,o)=>[W.a[0]+W.u[0]*s+side[0]*o,W.a[1]+W.u[1]*s+side[1]*o];
    // ---- towers with their cross arms and sheaves, two cables
    W.towers.forEach((t,k)=>{
      const end=k===0||k===W.towers.length-1;
      if(!end){K.rod("steel",t.x,t.g-1,t.z,t.x,t.y+.4,t.z,.3,10);K.solid(t.x-.35,t.x+.35,t.z-.35,t.z+.35,t.g-1,t.y);const e=[P(t.s,-2.3),P(t.s,2.3)];K.bar("steel",e[0][0],t.y+.15,e[0][1],e[1][0],t.y+.15,e[1][1],.26,.26);for(const o of [-1.75,1.75])for(let j=-2;j<=2;j++){const c=P(t.s+j*.42,o);K.box("dark",c[0],t.y-.05,c[1],.16,.3,.3,ry);}for(let y=t.g+1;y<t.y-1;y+=.5)K.box("dark",t.x+side[0]*.36,y,t.z+side[1]*.36,.05,.05,.4,ry);
        if(k%2){const c=P(t.s,2.6);K.box("lamp",c[0],t.y+.5,c[1],.5,.16,.3,ry);F.lightAt?.(A,c[0],t.y,c[1],0);}}
    });
    for(const o of [-1.75,1.75])for(let s=0;s<W.L;s+=W.L/64){const a=W.at(s),b=W.at(s+W.L/64);K.rod("dark",a.x+side[0]*o,a.y,a.z+side[1]*o,b.x+side[0]*o,b.y,b.z+side[1]*o,.035,4);}
    // ---- the two stations: a big wheel lying under a roof on four posts, a hut, a rail to queue by
    for(const [s,dir] of [[0,-1],[W.L,1]]){
      const y=F.height(...P(s,0)),c=P(s+dir*1.2,0),top=W.at(s).y;
      K.cyl("yellow",c[0],top+.05,c[1],1.75,1.75,.16,24);K.cyl("dark",c[0],top-.02,c[1],.35,.35,.5,12);K.rod("steel",c[0],y-.5,c[1],c[0],top,c[1],.4,12);K.solid(c[0]-.6,c[0]+.6,c[1]-.6,c[1]+.6,y-1,top);
      for(const a of [-1,1])for(const b of [0,1]){const e=P(s+dir*(1.2+(b?3.4:-3.0)),a*3.6);K.rod("wood",e[0],y-1,e[1],e[0],top+2.0,e[1],.2,6);K.solid(e[0]-.2,e[0]+.2,e[1]-.2,e[1]+.2,y-1,top+2);}
      const r=P(s+dir*1.4,0);K.box("green",r[0],top+2.15,r[1],8.8,.24,8.2,ry);K.box("snow",r[0],top+2.42,r[1],8.6,.32,8.0,ry);K.box("woodB",...[P(s+dir*-2.9,0)].flatMap(e=>[e[0],top+1.6,e[1]]),8.6,.7,.12,ry);
      F.lightAt?.(A,...[P(s,-3)].flatMap(e=>[e[0],y+4.4,e[1]]),0);
      if(s===0)for(const o of [2.9,4.6,6.3]){const a=P(-9,o),b=P(-1.6,o);K.bar("steel",a[0],y+1,a[1],b[0],y+1,b[1],.06,.06);for(let j=0;j<4;j++){const e=P(-9+j*2.4,o);K.rod("steel",e[0],y,e[1],e[0],y+1,e[1],.035,6);}}
    }
    // ---- the run: marker poles down both edges, gates, nets on the outside of its bends, guns, the finish
    const n=R.pts.length,off=(k,o)=>{const a=R.pts[Math.max(0,k-1)],b=R.pts[Math.min(n-1,k+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return[R.pts[k][0]-(b[1]-a[1])/l*o,R.pts[k][1]+(b[0]-a[0])/l*o];};
    let last=-99;for(let k=2;k<n-2;k++)if(R.cum[k]-last>=17){last=R.cum[k];for(const s of [-1,1]){const p=off(k,s*(R.half-1)),y=F.height(p[0],p[1]);K.rod("orange",p[0],y-.3,p[1],p[0],y+1.7,p[1],.035,6);K.cyl("orange",p[0],y+1.6,p[1],.17,.17,.05,10,Math.PI/2);}}
    last=20;let gate=0;for(let k=6;k<n-10;k++)if(R.cum[k]-last>=27){last=R.cum[k];gate++;const o=gate%2?4.4:-4.4,c=gate%2?"red":"blue";for(const w of [0,gate%2?2.2:-2.2]){const p=off(k,o+w),y=F.height(p[0],p[1]);K.rod(c,p[0],y-.3,p[1],p[0],y+1.8,p[1],.03,6);}const a=off(k,o),b=off(k,o+(gate%2?2.2:-2.2)),y=F.height(...off(k,o+1.1));K.box(c,(a[0]+b[0])/2,y+1.25,(a[1]+b[1])/2,2.1,.75,.025,Math.atan2(-(b[1]-a[1]),b[0]-a[0]));}
    for(let k=4;k<n-6;k++){const a=R.pts[k-3],b=R.pts[k],c=R.pts[Math.min(n-1,k+3)],turn=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(Math.abs(turn)<16)continue;const s=turn>0?-1:1,p=off(k,s*(R.half+1.4)),e=off(k+1,s*(R.half+1.4)),y=F.height(p[0],p[1]),z=F.height(e[0],e[1]);K.bar("red",p[0],y+1.55,p[1],e[0],z+1.55,e[1],.05,.09);K.bar("orange",p[0],y+.85,p[1],e[0],z+.85,e[1],.02,.9);if(k%2)K.rod("steel",p[0],y-.4,p[1],p[0],y+1.8,p[1],.04,6);}
    for(const t of [.22,.5,.78]){const k=Math.floor(n*t),p=off(k,R.half+4),y=F.height(p[0],p[1]);K.rod("yellow",p[0],y-.5,p[1],p[0],y+3.4,p[1],.1,8);const f=off(k,2),a=Math.atan2(f[0]-p[0],f[1]-p[1]);K.cyl("yellow",p[0]+Math.sin(a)*.5,y+3.7,p[1]+Math.cos(a)*.5,.42,.36,1.3,14);K.box("dark",p[0],y+1.1,p[1],.7,.9,.5);F.lightAt?.(A,...[off(k,3)].flatMap(e=>[e[0],y+4.4,e[1]]),0);}
    {const k=n-5,a=off(k,-8),b=off(k,8),y=F.height(...R.pts[k]);for(const p of [a,b]){K.rod("wood",p[0],y-.5,p[1],p[0],y+4.6,p[1],.16,8);K.solid(p[0]-.2,p[0]+.2,p[1]-.2,p[1]+.2,y-.5,y+4.6);}const r=Math.atan2(-(b[1]-a[1]),b[0]-a[0]);K.box("red",(a[0]+b[0])/2,y+4.2,(a[1]+b[1])/2,16.4,1.0,.1,r);for(let j=0;j<16;j++)K.box(j%2?"snow":"dark",a[0]+(b[0]-a[0])*(j+.5)/16,y+3.55,a[1]+(b[1]-a[1])*(j+.5)/16,1.0,.28,.12,r);F.lightAt?.(A,R.pts[k][0],y+4.6,R.pts[k][1],0);}
    // Use the riding board itself on the sloped rack beside the
    // first orange markers. Ground each post independently on the mountain.
    if(C.createSnowboard) {
      const u=R.pts[2], b=R.pts[6], yaw=Math.atan2(b[0]-u[0],b[1]-u[1]);
      const spot=d=>{const x=u[0]+Math.cos(yaw)*d, z=u[1]-Math.sin(yaw)*d;return [x,F.height(x,z),z];};
      const l=spot(9), r=spot(10.6);
      for(const [x,y,z] of [l,r]) K.rod("wood",x,y-.48,z,x,y+1.48,z,.067,8);
      for(const h of [.18,1.26]) K.bar("woodB",l[0],l[1]+h,l[2],r[0],r[1]+h,r[2],.09,.1);
      for(const d of [9,9.4,9.8,10.2,10.6]){
        const [x,y,z]=spot(d);
        K.solid(x-.17,x+.17,z-.17,z+.17,y-.5,y+1.48);
        if(d===9||d===10.6)continue;
        const board=C.createSnowboard();
        board.rotation.set(Math.PI/2,yaw,0,"YXZ");
        board.position.set(x+.09*Math.sin(yaw),y+.84,z+.09*Math.cos(yaw));
        board.updateMatrix();board.matrixAutoUpdate=false;A.root.add(board);
      }
    }
    F.finishPaint(K,M,{lamp:false});
    // ---- the snow of the run: groomed, ribbed the way the machine leaves it
    // (it is lifted clear of the land's own triangles, so one stands on it, not on the land under it)
    {let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const p of R.pts){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);z0=Math.min(z0,p[1]);z1=Math.max(z1,p[1]);}
      C.registerCityGroundHeight?.((x,z)=>{const p=F.pisteAt(x,z);return p&&p.d<R.half?F.height(x,z)-.05+.18*Math.min(1,(R.half-p.d)*4/R.half):0;},{name:"ski run "+i,minX:x0-R.half,maxX:x1+R.half,minZ:z0-R.half,maxZ:z1+R.half});}
    {const N=8,pos=[],uv=[],idx=[];for(let k=0;k<n;k++)for(let j=0;j<=N;j++){const o=(j/N*2-1)*R.half,p=off(k,o);pos.push(p[0],F.height(p[0],p[1])+(j===0||j===N?-.05:.13),p[1]);uv.push(o/2.4,R.cum[k]/9);if(k<n-1&&j<N){const a=k*(N+1)+j;idx.push(a,a+1,a+N+1,a+1,a+N+2,a+N+1);}}
      const w=64,h=32,d=new Uint8Array(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const r=(x%6<3?0:-11)+((x*7+y*13)%17)*.5-(y<2?7:0),e=(y*w+x)*4;d[e]=Math.min(255,234+r);d[e+1]=Math.min(255,239+r);d[e+2]=Math.min(255,247+r*.8);d[e+3]=255;}
      const tex=new THREE.DataTexture(d,w,h,THREE.RGBAFormat,THREE.UnsignedByteType);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.generateMipmaps=true;if(THREE.SRGBColorSpace)tex.colorSpace=THREE.SRGBColorSpace;tex.needsUpdate=true;
      const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));for(let i=0;i<idx.length;i+=3){const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;if((pos[b+2]-pos[a+2])*(pos[c]-pos[a])-(pos[b]-pos[a])*(pos[c+2]-pos[a+2])<0){const t=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=t;}}geo.setIndex(idx);geo.computeVertexNormals();
      const s=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({map:tex,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}));s.name="ski run";s.receiveShadow=true;s.matrixAutoUpdate=false;A.root.add(s);}
    // ---- the chairs, one draw
    const c=new O.Frame(new THREE.Group(),0,0,0,0);c.box("steel",0,1.62,-.18,.09,1.9,.09);c.box("steel",0,.66,-.2,1.9,.08,.08);for(const s of [-1,1]){c.box("steel",s*.92,.34,-.16,.07,.7,.07);c.box("steel",s*.92,.24,.1,.06,.06,.6);}c.box("woodB",0,0,.06,1.9,.09,.52);c.box("woodB",0,.38,-.22,1.9,.52,.07);c.box("steel",0,.42,.46,1.9,.05,.05);c.box("steel",0,-.52,.5,1.5,.05,.05);for(const s of [-1,1])c.box("steel",s*.5,-.05,.48,.04,.95,.04);c.box("dark",0,2.55,-.18,.3,.16,.4);
    const cn=Math.max(8,Math.round(2*W.L/GAP)),im=new THREE.InstancedMesh(F.finishPaint(c,M,{}).children[0].geometry,F.vcMat?F.vcMat(false):(F._vcMat||(F._vcMat=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true}))),cn);im.name="lift chairs";im.castShadow=false;im.frustumCulled=false;im.userData.dynamic=true;A.root.add(im);
    const H={A,town,i,W,R,n:cn,im,t:0,base:P(1.0,1.75),head:P(W.L-2.2,1.75),off:P(W.L+7,4.5),foot:P(-6,-4.5),down:P(W.L-1.0,-1.75)};HILLS.push(H);move(H);im.computeBoundingSphere();im.frustumCulled=true;
    if(C.cityStaffPost){
      if(C.cityStaffVenue)C.cityStaffVenue("skihill"+i,{stations:7,note:"the lift and the run at "+town.name});
      const post=(id,s,o,face,job,as)=>{const p=P(s,o);C.cityStaffPost({venue:"skihill"+i,id:"skihill"+i+":"+id,x:p[0],z:p[1],face:ry+face,near:120,far:220,job,archetype:as||"resident",opts:{wealth:.5,aggr:.15}});};
      post("hand",-1.4,4.0,-1.4,"lift operator","laborer");post("hand2",W.L+2.2,3.6,-1.4,"lift operator","laborer");post("q1",-5,2.1,0,"skier");post("q2",-6.6,2.2,.1,"skier");post("q3",-8.4,1.9,-.1,"snowboarder");post("t1",W.L+9,1.0,2.7,"snowboarder");post("t2",W.L+10.4,2.4,3.3,"skier");
    }
    if(C.markCollidersDirty)C.markCollidersDirty();
  };
  function move(H){for(let k=0;k<H.n;k++){const c=chair(H,k,H.t);q.setFromAxisAngle(AY,c.ry);H.im.setMatrixAt(k,m.compose(v.set(c.x,c.y,c.z),q,one));}H.im.instanceMatrix.needsUpdate=true;}
  const you=()=>C.player,sit=on=>{const ch=C.playerChar;if(ch)ch.sitting=!!on;};
  // ---- the ride
  F.liftBoard=(H,down)=>{
    const P=you();if(lift.state!=="none"||!P||P.dead||P.driving||P._snowboard)return false;
    if(!down){if((g.cash||0)<FARE){C.city?.note?.("A ride up is $"+FARE+".",2);return false;}g.cash-=FARE;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();}
    Object.assign(lift,{state:"wait",hill:H,down:!!down,chair:-1});C.city?.note?.("Next chair.",1.6);return true;
  };
  F.liftOff=how=>{const P=you(),H=lift.hill;if(lift.state==="none")return;const was=lift.state;Object.assign(lift,{state:"none",hill:null,chair:-1});sit(false);if(P)P._onLift=null;if(!P||!H||was!=="ride")return;
    if(how==="end"){const e=lift.down?H.foot:H.off;P.pos.set(e[0],F.height(e[0],e[1]),e[1]);P.vy=0;P.grounded=true;C.city?.note?.(lift.down?"Mind the step.":"The run starts at the orange poles.",2.6);}};
  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;
    I.registerFixtures({id:"skilift",kind:"skilift",prio:8,thumb:true,
      list:(ctx,px,pz)=>{const o=[],P=you();if(lift.state!=="none"||P&&P._snowboard)return null;for(const H of HILLS){if(H.A!==C.city?.arena)continue;for(const [w,p] of [["base",H.base],["down",H.down],["run",H.R.pts[2]]])if(Math.hypot(px-p[0],pz-p[1])<(w==="run"?13:6))o.push({H,w,x:p[0],y:F.height(p[0],p[1]),z:p[1]});}return o.length?o:null;},
      reach:r=>r.w==="run"?12:5.5,dot:()=>-1,name:r=>r.w==="run"?"Ski run":"Chairlift",
      verbs:[{id:"lift-up",slot:"e",prio:9,label:()=>"Ride up $"+FARE,canShow:r=>r.w==="base",onSelect:r=>F.liftBoard(r.H)},{id:"lift-down",prio:6,label:()=>"Ride down",canShow:r=>r.w==="down",onSelect:r=>F.liftBoard(r.H,true)},
        {id:"run-go",slot:"e",prio:9,label:()=>"Snowboard",canShow:r=>r.w==="run"&&!!C.mountSnowboard,onSelect:r=>{const a=r.H.R.pts[2],b=r.H.R.pts[8];C.mountSnowboard({dirX:b[0]-a[0],dirZ:b[1]-a[1],speed:4});}}]});
  }
  let acc=0;
  C.onUpdate&&C.onUpdate(10.6,dt=>{                                                    // (after the body's own physics, order 10)
    if(g.mode!=="city"||!HILLS.length)return;const P=you(),p=P&&P.pos;if(!p)return;if((acc-=dt)<0){acc=1;wire();}
    for(const H of HILLS){
      if(H.A!==C.city?.arena)continue;H.t+=dt;const d=Math.abs(p.x-H.W.a[0])+Math.abs(p.z-H.W.a[1]);if(d<1500)move(H);
      if(lift.hill!==H)continue;
      if(P.dead){F.liftOff("dead");continue;}
      if(lift.state==="wait"){
        const w=lift.down?H.down:H.base;if(Math.hypot(p.x-w[0],p.z-w[1])>7.5){F.liftOff("left");continue;}
        for(let k=0;k<H.n;k++){const c=chair(H,k,H.t);if(c.up!==!lift.down)continue;const at=lift.down?H.W.L-c.d:c.d;if(at>.6&&at<1.9){lift.state="ride";lift.chair=k;P._onLift=lift;sit(true);break;}}
      }
      if(lift.state==="ride"){
        const c=chair(H,lift.chair,H.t);lift.s=c.d;
        if(c.up===lift.down||(!lift.down&&c.d>H.W.L-1.4)||(lift.down&&c.d<1.4)){F.liftOff("end");continue;}
        const keys=C.keys||{};if(keys[" "]&&!lift.held&&lift.s>6){F.liftOff("jump");P.vy=1.5;P.grounded=false;continue;}lift.held=!!keys[" "];
        p.x=c.x;p.z=c.z;p.y=c.y-.42;P.vy=0;P.grounded=true;if(P._phys){P._phys.fl=0;P._phys.air=false;}
        const ch=C.playerChar;if(ch&&ch.group){ch.group.position.copy(p);ch.group.rotation.y=c.ry;}sit(true);
      }
    }
  });
})(window.CBZ);

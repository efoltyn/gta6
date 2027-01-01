/* Red Bluff: the prison under the bluff, as one sees it from outside.

   It is the jail of the jail game (src/world/*, config.js CBZ.WORLD.wings), 248 by
   244 metres, in the same wall, with the same towers and roofs in the same places,
   as one light form. The jail itself is built only for somebody who is in it, and
   then this stands aside: jail.js. PLAN.o is where its origin lies from the middle.

   THE WALL COMES DOWN. It is made of lengths, and a blast close to one takes it
   out. Whoever is in the yard sees the hole and runs for it.

     F.prison(A, town, at)     at {x, z}: the middle of it; the three ports south, the steel gate north
     F.prisonBreach(P, i, by)  length i goes (what a blast calls)
     F.prisons                 the prisons (checks read them)                       */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const PLAN=F.prisonPlan={w:124,d:122,o:-6,seg:4,h:11,gate:[92,112],ports:[-50,0,50],leaf:6,towers:[[-124,-122],[124,-122],[-124,122],[124,122],[-44,122],[44,122]],
    // (the roofs under the wall's top, in the jail's own numbers: x0 x1 z0 z1 h)
    roofs:[[-16,16,-44,-8,9],[-20,20,-64,-44,7],[-29,-19,6,22,6],[19,29,30,44,6],[-116,-66,-4,44,7.5],[-112,-84,62,94,8],[58,112,-4,44,7],[58,110,60,96,7],[62,110,104,126,6],[-26,26,-108,-78,6.5],[-44,-27,-108,-76.5,5.2],[-42,-24,58,80,6],[24,42,58,80,6.5],[26,42,88,104,6],[-42,-26,88,104,6],[-42,-24,106,124,6]],
    court:[-92,-84,14,24],tables:[[-66,-72],[-57,-72],[-66,-62],[-57,-62]],weights:[-68,-88],phones:[-106,-34]};
  // the lengths of the wall: middle, along x or z, and which is the gate
  F.prisonWall=()=>{const S=[],n=PLAN.seg;for(const s of [-1,1])for(let x=-PLAN.w+n/2;x<PLAN.w;x+=n)S.push({x,z:s*PLAN.d,ax:true,gate:s<0&&x>PLAN.gate[0]&&x<PLAN.gate[1]});for(const s of [-1,1])for(let z=-PLAN.d+n/2;z<PLAN.d;z+=n)S.push({x:s*PLAN.w,z,ax:false,});return S;};
  if(!window.THREE)return;
  const THREE=window.THREE,JAILS=F.prisons=[],g=C.game,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,ZERO=new THREE.Matrix4().makeScale(0,0,0),m4=new THREE.Matrix4();
  // (a coil of wire is a ribbon seen from both sides: a third of the triangles of a bar)
  const strip=(k,a,b,c,d)=>{const q=new THREE.BufferGeometry();q.setAttribute("position",new THREE.Float32BufferAttribute([...a,...b,...c,...a,...c,...d,...a,...c,...b,...a,...d,...c],3));q.setAttribute("uv",new THREE.Float32BufferAttribute(new Float32Array(24),2));q.computeVertexNormals();k.put("steel",q);};
  const vcMat=()=>F.vcMat?F.vcMat(false):(F._vcMat||(F._vcMat=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true})));
  const inst=(A,geo,n,name,mat)=>{const m=new THREE.InstancedMesh(geo,mat||vcMat(),n);m.name=name;m.castShadow=C.deviceClass!=="phone";m.receiveShadow=true;m.frustumCulled=false;m.userData.dynamic=true;A.add(m);return m;};
  F.prison=(A,town,at)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),shell=new THREE.Group(),K=new O.Frame(shell,X,0,Z,0),out=new O.Frame(A.root,X,0,Z,0),P=PLAN,geoOf=(M,draw)=>{const k=new O.Frame(new THREE.Group(),0,0,0,0);draw(k);return F.finishPaint(k,M,{}).children[0].geometry;};
    const M={conc:L.paint(0x868e97),concB:L.paint(0x747b83),dark:L.paint(0x24272a),steel:L.paint(0x6c7276),rust:L.paint(0x6e4a34),glass:L.paint(0x24343c),white:L.paint(0xc9c6ba),orange:L.paint(0xc8621c),yellow:L.paint(0xc29a2c),snow:L.paint(0xdfe5ea),wood:L.paint(0x6b5a44),blue:L.paint(0x3a5a7a),lamp:L.glow(0xffeccb,1.2),night:L.paint(0x050607)};
    // (all that stands aside for the jail itself hangs in one group: jail.js)
    shell.name="prison from outside";shell.userData.dynamic=true;A.root.add(shell);
    /* The concrete is the jail's own (world/prisonkit.js: precast panels, four metres to a joint): one box a length for
       the wall, (a material of its own: the jail's is given the lamps of the inside, world/prisonlook.js) and everything else of concrete in one mesh, its joints by the metre. */
    const PK=C.prisonKit,skin=PK&&PK.skin?PK.skin("panel",(C.COL&&C.COL.WALL)||0x9aa3ad).clone():M.conc,metre=(g,x=0,y=0,z=0)=>{g.translate(x,y,z);const p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,(Math.abs(n.getX(i))>.5?p.getZ(i):p.getX(i))/4,(Math.abs(n.getY(i))>.5?p.getZ(i):p.getY(i))/4);return g;},solidC=[],panel=(x,y,z,w,h,d)=>solidC.push(metre(new THREE.BoxGeometry(w,h,d).toNonIndexed(),x,y,z));
    // ---- the wall in lengths, wire coiled along the top; the gate's own lengths are steel
    const S=F.prisonWall(),W=P.h,len=P.seg,wall=geoOf(M,k=>{k.box("concB",0,W+.18,0,len+.02,.36,1.5);for(let i=0;i<5;i++){const x=-len/2+.4+i*.8;for(let q=0;q<6;q++){const a=q/6*Math.PI*2,b=(q+1)/6*Math.PI*2,w3=(u,r,o)=>[x+u*.13+o,W+.55+Math.sin(r)*.36,Math.cos(r)*.36];strip(k,w3(q,a,0),w3(q+1,b,0),w3(q+1,b,.03),w3(q,a,.03));}}}),
      gate=geoOf(M,k=>{k.box("steel",0,2.7,0,len+.02,5.2,.18);for(let i=0;i<4;i++)k.box("rust",-len/2+.5+i,2.7,.12,.1,5.2,.08);for(const y of [.3,2.7,5.1])k.box("dark",0,y,.12,len,.22,.1);k.box("conc",0,(W+5.4)/2,0,len+.02,W-5.4,.9);k.box("snow",0,W+.03,0,len,.06,.9);}),
      rubble=geoOf(M,k=>{for(let i=0;i<20;i++){const x=(H(i,1,7)-.5)*4.4,z=(H(i,2,7)-.5)*4.2,r=.35+.85*H(i,3,7)*(1-Math.abs(z)/3.4);k.box(i%3?"conc":"concB",x,r*.36,z,r*1.5,r*.8,r,H(i,4,7)*3,H(i,5,7)-.5,H(i,6,7)-.5);}for(let i=0;i<5;i++)k.bar("rust",(H(i,7,7)-.5)*3.6,.2,(H(i,8,7)-.5)*2.6,(H(i,9,7)-.5)*4.6,1.3*H(i,10,7),(H(i,11,7)-.5)*3,.03,.03);});
    const J={A,town,x:X,z:Z,S,shell,dz:P.o,o:{x:X,z:Z+P.o},wall:inst(shell,wall,S.filter(s=>!s.gate).length,"prison wall"),body:inst(shell,metre(new THREE.BoxGeometry(len,W,1),len/2,W/2).translate(-len/2,0,0),S.filter(s=>!s.gate).length,"prison wall body",skin),gate:inst(shell,gate,S.filter(s=>s.gate).length,"prison gate"),doors:inst(shell,geoOf(M,k=>{k.box("dark",0,1.17,0,1.44,2.32,.07);k.box("steel",.55,1.1,.06,.08,.3,.08);}),P.ports.length,"port doors"),rubble:inst(shell,rubble,16,"prison rubble"),down:0,men:[],guards:[],beams:[],hole:null,t:0};JAILS.push(J);hook();
    J.rubble.count=0;P.ports.forEach((x,i)=>F.portDoor(J,i,false));let nw=0,ng=0;
    S.forEach(s=>{
      m4.makeRotationY(s.ax?0:Math.PI/2).setPosition(X+s.x,0,Z+s.z);s.k=s.gate?ng++:nw++;(s.gate?J.gate:J.wall).setMatrixAt(s.k,m4);if(!s.gate)J.body.setMatrixAt(s.k,m4);s.up=true;
      s.col={minX:X+s.x-(s.ax?len/2:.42),maxX:X+s.x+(s.ax?len/2:.42),minZ:Z+s.z-(s.ax?.42:len/2),maxZ:Z+s.z+(s.ax?.42:len/2),y0:0,y1:s.gate?W:W+.36,ref:null,veh:s.gate?J.gate:J.wall};if(C.colliderAdd)C.colliderAdd(s.col);else C.colliders.push(s.col);
    });
    for(const q of [J.wall,J.body,J.gate,J.doors]){q.computeBoundingSphere();q.frustumCulled=true;}
    // ---- the towers: a shaft set back off the wall, a deck over it, a cabin of glass, a light on its roof
    const tower=(x,z)=>{const ox=x-(Math.abs(x)>=P.w?Math.sign(x)*1.9:0),oz=z-(Math.abs(z)>=P.d?Math.sign(z)*1.9:0),H=W+1.5;panel(ox,H/2,oz,2.6,H,2.6);K.cyl("dark",ox,H+.11,oz,3.3,3.3,.22,8);K.cyl("steel",ox,H+.7,oz,1.95,1.95,1,8);K.cyl("dark",ox,H+2.75,oz,2.3,2.3,.3,8);K.cyl("concB",ox,H+3.2,oz,.3,2.3,.7,8);for(let i=0;i<8;i++){const a=(i+.5)*Math.PI/4,b=a+Math.PI/4;K.box("steel",ox+Math.cos(a)*1.84,H+1.9,oz+Math.sin(a)*1.84,.105,1.4,.105);K.bar("steel",ox+Math.cos(a)*3.1,H+1.28,oz+Math.sin(a)*3.1,ox+Math.cos(b)*3.1,H+1.28,oz+Math.sin(b)*3.1,.03,.03);}K.solid(ox-1.3,ox+1.3,oz-1.3,oz+1.3,0,H+1.2);K.solid(ox-1.3,ox+1.3,oz-1.3,oz+1.3,H+2.6,H+3.55);return[ox,oz];};
    for(const [x,z] of [[-30,-14],[30,-14],[-30,46],[30,46],[-44,92],[44,92]])tower(x,z);
    for(const [x,z] of P.towers){const [ox,oz]=tower(x,z);
      const lm=()=>new THREE.MeshBasicMaterial({vertexColors:true,color:0,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-6}),b=new THREE.Group(),arm=new THREE.Mesh(F.shaft(96,.3,.045),lm()),pool=new THREE.Mesh(F.glowDisc(),lm());b.position.set(X+ox,W+5.2,Z+oz);b.rotation.order="YXZ";b.name="tower light";b.add(arm);pool.name="tower light on the ground";for(const q of [b,arm,pool]){q.userData.dynamic=true;q.matrixAutoUpdate=true;q.frustumCulled=false;}arm.renderOrder=6;pool.renderOrder=5;b.visible=pool.visible=false;shell.add(b,pool);
      // where it looks, in turn: two places in the yard, two before the wall
      J.beams.push({b,arm,pool,x:X+ox,z:Z+oz,k:H(x,z,4)*20,way:[[x*.7,z*.6],[x*1.02+Math.sign(x)*15,z*.8],[x*.4,z*.72],[x*.8,z+Math.sign(z)*21]].map(q=>[X+q[0],Z+q[1]])});F.lightAt?.(A,X+x+(Math.abs(x)>=P.w?Math.sign(x)*4:0),9,Z+z+Math.sign(z)*4,0);}
    // ---- the roofs behind the wall, and the three ports that stand through its south side
    for(const [a,b,c,e,h] of P.roofs){const x=(a+b)/2,z=(c+e)/2+P.o,w=b-a,q=e-c;panel(x,h/2,z,w,h,q);K.box("concB",x,h+.15,z,w+.5,.3,q+.5);K.box("snow",x,h+.33,z,w,.06,q);K.box("steel",x+w*.2,h+.8,z-q*.15,2.2,1.1,1.6);K.solid(x-w/2,x+w/2,z-q/2,z+q/2,0,h+.36);}
    // Each is ten by seven metres of concrete with a porch cut a metre into its face; the leaf hangs at the back of that (P.leaf
    // from the wall's line), and behind the leaf is a lock two metres deep, its own steel door at the end of it.
    P.ports.forEach((x,i)=>{
      const f=P.leaf,rm=f-2,a=1.8,b=.75,mass=(x0,x1,y0,y1,z0,z1)=>{panel(x+(x0+x1)/2,(y0+y1)/2,P.d+(z0+z1)/2,x1-x0,y1-y0,z1-z0);K.solid(x+x0,x+x1,P.d+z0,P.d+z1,y0,y1>6.9?7.22:y1);},at=(k,u,y,z,w,h,d)=>K.box(k,x+u,y,P.d+z,w,h,d);
      for(const s of [-1,1]){mass(Math.min(s*a,s*5.2),Math.max(s*a,s*5.2),0,7,-7,7);mass(Math.min(s*b,s*a),Math.max(s*b,s*a),0,3.4,rm,f);}mass(-a,a,3.4,7,-7,7);mass(-a,a,0,3.4,-7,rm);mass(-b,b,2.4,3.4,rm,f);
      K.box("concB",x,7.1,P.d,10.8,.24,14.4);
      // the porch: iron on its corners, a kerb painted for whoever backs a van up to it, the lamp in its ceiling, a camera, the bell
      for(const s of [-1,1]){at("steel",s*(a-.02),1.7,6.98,.1,3.4,.1);for(let k=0;k<4;k++)at(k%2?"dark":"yellow",s*(a-.03),.2+k*.4,7.02,.14,.38,.1);at("steel",s*.795,1.2,f+.05,.13,2.4,.1);}
      at("steel",0,3.37,6.98,a*2,.1,.1);at("steel",0,2.46,f+.05,1.74,.12,.1);at("dark",0,.02,f+.5,a*2,.04,1);at("steel",0,.045,f+.02,1.5,.03,.2);
      at("steel",0,3.33,f+.55,1.5,.08,.24);at("lamp",0,3.28,f+.55,1.36,.05,.16);
      at("steel",1.25,1.3,f+.03,.2,.34,.07);at("dark",1.25,1.36,f+.075,.12,.12,.03);at("yellow",1.25,1.22,f+.075,.05,.05,.03);
      at("dark",-1.3,2.95,f+.16,.12,.12,.34);at("steel",-1.3,3.12,f+.06,.05,.3,.08);at("white",-1.25,1.55,f+.02,.6,.8,.03);at("dark",-1.25,1.8,f+.04,.44,.1,.02);for(let k=0;k<3;k++)at("dark",-1.25,1.62-k*.12,f+.04,.4,.03,.02);
      // the lock
      at("night",0,.015,rm+1,b*2,.03,2);at("steel",0,1.1,rm+.05,1.1,2.2,.08);at("dark",0,1.65,rm+.1,.34,.2,.03);at("yellow",.4,1.05,rm+.12,.05,.26,.06);at("lamp",0,2.36,rm+.8,.5,.05,.12);
      F.lightAt?.(A,X+x,3.2,Z+P.d+7.6,0);
    });
    // ---- before it: the officers' hut, two bollards, the name on the wall, the ground between it and the road
    F.hut(out,{x:24,z:P.d+10,w:6.4,d:5,h:3.4,face:"z+",at:0,dw:1,dh:2.2,wall:"conc",leaf:"dark",iron:"dark",floor:"conc",windows:[["front",-1.7,1.6,1.16,2.36],["front",1.7,1.6,1.16,2.36]]});out.box("dark",24,3.5,P.d+10,7,.24,5.6);out.box("snow",24,3.7,P.d+10,6.8,.18,5.4);out.box("lamp",24,2.9,P.d+12.62,1.4,.12,.12);F.lightAt?.(A,X+24,3.4,Z+P.d+14,0);
    for(const s of [-1,1]){out.box("yellow",s*3.2,.5,P.d+9,.4,1,.4);out.solid(s*3.2-.3,s*3.2+.3,P.d+8.7,P.d+9.3,0,1);}
    out.box("white",-24,6.4,P.d+.62,16.4,2.4,.3);F.board?.(A,"RED BLUFF STATE PRISON",15.8,2,X-24,6.4,Z+P.d+.79,0,"#d8d3c4","#1f2326");
    F.patch&&F.patch(A.root,[{x:X+10,z:Z+P.d+18,w:170,d:26}],"slabs");F.patch&&F.patch(A.root,[{path:[[X+P.w+74,Z+12],[X+P.w+16,Z+14],[X+P.w+8,Z+30],[X+P.w+8,Z+P.d+4],[X+P.w-6,Z+P.d+17],[X+84,Z+P.d+18]],half:3.6}],"slabs");
    // ---- the yard: a court, tables, iron to lift, telephones, a painted line nobody crosses
    K.box("conc",-79,0,-64,62,.06,84);
    {const [cx,cz,cw,cd]=P.court;for(const s of [-1,1]){K.box("white",cx+s*cw/2,.04,cz,.09,.012,cd);K.box("white",cx,.04,cz+s*cd/2,cw,.012,.09);K.cyl("steel",cx,1.8,cz+s*(cd/2+.7),.09,.11,3.6,8);K.box("white",cx,3.6,cz+s*(cd/2+.05),1.8,1.1,.06);K.cyl("orange",cx,3.05,cz+s*(cd/2-.35),.24,.24,.04,14);K.solid(cx-.15,cx+.15,cz+s*(cd/2+.7)-.15,cz+s*(cd/2+.7)+.15,0,3.6);}K.box("white",cx,.04,cz,cw,.012,.09);}
    P.tables.forEach(([x,z])=>{K.box("steel",x,.76,z,1.7,.08,.9);K.box("steel",x,.38,z,.2,.76,.2);for(const s of [-1,1])K.box("steel",x,.46,z+s*.85,1.7,.07,.32);K.solid(x-.9,x+.9,z-1.05,z+1.05,0,.8);});
    {const [x,z]=P.weights;for(let i=0;i<3;i++){const a=x+i*2.6;K.box("dark",a,.45,z,.42,.12,1.5);for(const s of [-1,1])K.box("steel",a+s*.6,.6,z-.7,.07,1.2,.07);K.cyl("steel",a,1.16,z-.7,.028,.028,1.9,8,0,Math.PI/2);for(const s of [-1,1])K.cyl("dark",a+s*.8,1.16,z-.7,.24,.24,.12,14,0,Math.PI/2);K.solid(a-.9,a+.9,z-1,z+.8,0,1.2);}}
    {const [x,z]=P.phones;for(let i=0;i<4;i++){K.box("steel",x,1.35,z+i*1.3,.5,1.1,.7);K.box("blue",x-.26,1.4,z+i*1.3,.03,.6,.4);}K.box("steel",x+.1,.45,z+1.95,.2,.9,5);K.solid(x-.2,x+.4,z-.5,z+4.5,0,2);}
    for(const s of [-1,1]){K.box("yellow",0,.05,s*(P.d-8.5),P.w*2-17,.012,.16);K.box("yellow",s*(P.w-8.5),.05,0,.16,.012,P.d*2-17);}
    {let n=0;for(const q of solidC)n+=q.attributes.position.count;const G=new THREE.BufferGeometry();for(const [k,c] of [["position",3],["normal",3],["uv",2]]){const a=new Float32Array(n*c);let o=0;for(const q of solidC){a.set(q.attributes[k].array,o);o+=q.attributes[k].array.length;}G.setAttribute(k,new THREE.BufferAttribute(a,c));}for(const q of solidC)q.dispose();const m=new THREE.Mesh(G,skin);m.name="prison concrete";m.position.set(X,0,Z);m.castShadow=C.deviceClass!=="phone";m.receiveShadow=true;shell.add(m);}
    F.finishPaint(K,M,{lamp:false});F.finishPaint(out,M,{lamp:false});
    if(C.markCollidersDirty)C.markCollidersDirty();F.farOff?.(X,Z,1700,[J.wall,J.body,J.gate,J.rubble]);
    // ---- the men in the yard, and who watches them
    if(C.cityStaffPost){
      const day=()=>{const h=C.cityHour?C.cityHour():12;return h>8&&h<18.5&&!J.hole;};if(C.cityStaffVenue)C.cityStaffVenue("prison"+town.id,{stations:15,note:"the yard at "+town.name});
      const post=(id,x,z,face,job,outfit,o)=>C.cityStaffPost({venue:"prison"+town.id,id:"prison"+town.id+":"+id,x:X+x,z:Z+z,face,near:130,far:230,job,archetype:"laborer",alive:o&&o.always?null:o&&o.on?()=>day()&&o.on():day,after:o&&o.after||null,release:(b,why)=>!!J.hole&&why==="gone",opts:Object.assign({wealth:.05,aggr:.5,outfit},o&&o.opts)});
      // (the guards first: a yard is not let out before somebody is on the wall)
      [[-50,-90,-1.57],[-50,-60,-1.8],[-112,-60,1.3],[4.6,P.d+9,0]].forEach(([x,z,f],i)=>J.guards.push(post("g"+i,x,z,f,"prison officer","corrections",{always:true,opts:{armed:true,weapon:i===3?"Pistol":"Shotgun",wealth:.35,aggr:.3}})));
      [[-96,-78,.6],[-90,-76,-.4],[-88,-86,1.4],[-94,-90,2.4],[-66.4,-70.3,3.1],[-65,-73.6,0],[-56.6,-70.2,3.1],[-57,-63.7,.1],[-67.4,-86,3.1],[-63,-85.8,3.0],[-107.4,-32.6,1.57]].forEach(([x,z,f],i)=>{const w=F.yardMan&&F.yardMan(i);J.men.push(post("m"+i,x,z,f,"prisoner","inmate",w?{opts:w.opts,on:w.on,after:w.after}:null));});     // (one of them has a name: north_road.js)
    }
  };
  /* One searchlight: it stands on a place for two seconds and wanders to the next in five; when there is a hole in
     the wall all four go to it. What one sees is the bright round on the ground; the shaft only when it comes one's way. */
  F.prisonAim=(q,t,hole)=>{if(hole)return[hole.x+Math.sin(t*1.3+q.k)*7,hole.z+Math.cos(t*1.1+q.k)*7];const u=(t+q.k)/7,i=Math.floor(u),f=Math.max(0,Math.min(1,(u-i)*1.4-.4)),k=f*f*(3-2*f),a=q.way[i%4],b=q.way[(i+1)%4];return[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k];};
  F.prisonLight=(J,q,e,st)=>{const UP=PLAN.h+5.2;
    const [tx,tz]=F.prisonAim(q,J.t,J.hole),dx=tx-q.x,dz=tz-q.z,l=Math.hypot(dx,dz)||1,yaw=Math.atan2(dx,dz),pitch=Math.atan2(UP,l);q.b.rotation.set(pitch,yaw,0);const D=Math.hypot(l,UP),ex=e.x-q.x,ey=(e.y||0)-UP,ez=e.z-q.z,L=Math.hypot(ex,ey,ez)||1,c=(dx*ex-UP*ey+dz*ez)/(D*L);
    F.shaftTurn(q.arm,yaw,pitch,ex,ey,ez);q.arm.material.color.setScalar(st*(.10+.6*Math.pow(Math.max(0,c),6)));const r=.5+D*.075;q.pool.position.set(tx,.09,tz);q.pool.rotation.y=yaw;q.pool.scale.set(r,1,r*D/UP*.62);q.pool.material.color.setScalar(st*.85*Math.min(1,34/D));
  };
  // ---- a length of it goes
  // a port's outer door: in its frame, or blown off it and flat on the ground before the dark
  // (k: how far it stands open, 0 to 1, about its hinge. Whoever comes out of the middle one comes from the lock behind it,
  // jail_visit.js; shut, a leaf stops a body and a look)
  F.portDoor=(J,i,off,k)=>{
    const x=J.x+PLAN.ports[i],z=J.z+PLAN.d+PLAN.leaf+.06;if(off)m4.makeRotationX(-Math.PI/2+.05).multiply(new THREE.Matrix4().makeRotationZ(.22)).setPosition(x+.5,.09,z+4.3);else if(k>0){const a=-k*1.8;m4.makeRotationY(a).setPosition(x-.72+Math.cos(a)*.72,0,z-Math.sin(a)*.72);}else m4.makeTranslation(x,0,z);J.doors.setMatrixAt(i,m4);J.doors.instanceMatrix.needsUpdate=true;
    const LF=J.leaf||(J.leaf=[]),L=LF[i]||(LF[i]={minX:x-.75,maxX:x+.75,minZ:z-.16,maxZ:z+.04,y0:0,y1:2.4,ref:null}),IN=J.leafIn||(J.leafIn=[]),shut=!off&&!(k>0);if(shut===!!IN[i])return;IN[i]=shut;if(shut){if(C.colliderAdd)C.colliderAdd(L);else C.colliders.push(L);}else if(C.colliderRemove)C.colliderRemove(L);else C.colliders.splice(C.colliders.indexOf(L),1);
  };
  F.prisonBreach=(J,i,by)=>{
    const s=J.S[i];if(!s||!s.up)return false;s.up=false;(s.gate?J.gate:J.wall).setMatrixAt(s.k,ZERO);(s.gate?J.gate:J.wall).instanceMatrix.needsUpdate=true;if(!s.gate){J.body.setMatrixAt(s.k,ZERO);J.body.instanceMatrix.needsUpdate=true;}J.rubble.setMatrixAt(J.down%16,m4.makeRotationY(s.ax?0:Math.PI/2).setPosition(J.x+s.x,0,J.z+s.z));J.rubble.count=Math.min(16,++J.down);J.rubble.instanceMatrix.needsUpdate=true;
    if(C.colliderRemove)C.colliderRemove(s.col);else{const k=C.colliders.indexOf(s.col);if(k>=0)C.colliders.splice(k,1);if(C.markCollidersDirty)C.markCollidersDirty();}
    if(!J.hole){
      const nx=s.ax?0:Math.sign(s.x),nz=s.ax?Math.sign(s.z):0;J.hole={x:J.x+s.x,z:J.z+s.z,nx,nz,t:0};J.run=J.men.filter(p=>p&&p.ped&&!p.ped.dead&&!(p.ped.ko>0)).map((p,k)=>({b:p.ped,leg:0,wait:.4+k*.45}));
      if(by&&C.cityCrime){try{C.cityCrime(900,{x:J.x+s.x,z:J.z+s.z,type:"bombing",instant:true});}catch(e){}}if(C.cityAlarm){try{C.cityAlarm(J.x,J.z,140,1);}catch(e){}}
      if(J.run.length&&C.city&&C.city.note)C.city.note("The wall is down at Red Bluff. The yard is running.",4);
    }
    return true;
  };
  function mend(J){
    for(const s of J.S){if(s.up)continue;s.up=true;(s.gate?J.gate:J.wall).setMatrixAt(s.k,m4.makeRotationY(s.ax?0:Math.PI/2).setPosition(J.x+s.x,0,J.z+s.z));if(!s.gate)J.body.setMatrixAt(s.k,m4);if(C.colliderAdd)C.colliderAdd(s.col);else C.colliders.push(s.col);}
    J.wall.instanceMatrix.needsUpdate=J.body.instanceMatrix.needsUpdate=J.gate.instanceMatrix.needsUpdate=true;J.rubble.count=0;J.down=0;J.away=0;J.hole=null;J.run=null;if(C.markCollidersDirty)C.markCollidersDirty();
  }
  const E=()=>C.cityErrand;let hooked=false;
  function hook(){
    if(hooked||typeof C.cityExplosion!=="function")return;
    hooked=true;
    const was=C.cityExplosion;
    function now(x,z,o){
      const r=was.apply(this,arguments),q=o||{};
      if(g.mode!=="city"||q.noDamage||q.airburst||q.y>PLAN.h||q.y<-1)return r;
      const reach=Math.min(9,(q.radius||6)*(q.power||1)*.42+1.2);
      for(const J of JAILS){
        if(J.A!==C.city?.arena||Math.abs(x-J.x)>PLAN.w+14||Math.abs(z-J.z)>PLAN.d+14)continue;
        // Route the yard to the point of impact, not the first panel in array
        // order (up to ten metres away and sometimes behind a tower).
        const hits=[];
        let gate=false;
        J.S.forEach((s,i)=>{
          if(!s.up)return;
          const dx=Math.abs(x-J.x-s.x),dz=Math.abs(z-J.z-s.z);
          if(Math.hypot(Math.max(0,dx-(s.ax?2:.4)),Math.max(0,dz-(s.ax?.4:2)))>=reach)return;
          if(s.gate)gate=true;
          hits.push({i,d:dx*dx+dz*dz});
        });
        hits.sort((a,b)=>a.d-b.d);
        for(const h of hits)F.prisonBreach(J,h.i,!!q.byPlayer);
        // The five exterior panels stand for the same double gate as the
        // two leaves in the live prison. Their common track gives way.
        if(gate)J.S.forEach((s,i)=>{if(s.gate&&s.up)F.prisonBreach(J,i,!!q.byPlayer);});
      }
      return r;
    }
    C.cityExplosion=Object.assign(now,was);
  }
  C.onUpdate&&C.onUpdate(41.93,dt=>{
    if(g.mode!=="city"||!JAILS.length)return;hook();const p=C.player&&C.player.pos;if(!p)return;const n=C.nightAmount||0;
    for(const J of JAILS){
      if(J.A!==C.city?.arena)continue;const d=Math.abs(p.x-J.x)+Math.abs(p.z-J.z);
      // (ten minutes with nobody looking and the wall is made good)
      if(J.down&&d>700){if((J.away=(J.away||0)+dt)>600)mend(J);}else J.away=0;
      // (no haze on the beams: they are out before the haze has their towers. They hung there as they were left, from 1400 m on)
      const glow=C.standsGlow?C.standsGlow(J.x,J.z):1,on=n>.15&&glow>.01;if(d>1400&&!on){for(const q of J.beams)q.b.visible=q.pool.visible=false;continue;}J.t+=dt;
      const e=C.camera&&C.camera.position||p,st=Math.min(1,(n-.15)/.35)*glow;for(const q of J.beams){if(q.b.visible!==on)q.b.visible=q.pool.visible=on;if(on)F.prisonLight(J,q,e,st);}
      if(J.run&&E())for(let i=J.run.length-1;i>=0;i--){
        const r=J.run[i],b=r.b;if(!b||b.dead||b.ko>0||!b.pos){J.run.splice(i,1);continue;}if((r.wait-=dt)>0)continue;const h=J.hole,to=r.leg===0?{x:h.x-h.nx*4,z:h.z-h.nz*4}:r.leg===1?{x:h.x+h.nx*7+(i%3-1)*1.5,z:h.z+h.nz*7+(i%3-1)*1.5}:{x:h.x+h.nx*120+(i%5-2)*34,z:h.z+h.nz*120+(i%4-1.5)*34};
        b.staffPost=null;b.surrender=false;if(r.leg===1)E().through(b,to,4.6);else E().go(b,to.x,to.z,true);r.t=(r.t||0)+dt;
        if(Math.hypot(b.pos.x-to.x,b.pos.z-to.z)<(r.leg===2?9:2.2)||r.t>(r.leg===2?40:14)){r.t=0;if(++r.leg>2){b.npcWanted=2;E().free(b);b.state="flee";J.run.splice(i,1);}}
      }
    }
  });
})(window.CBZ);

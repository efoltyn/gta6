/* Southport: the container port.

   A straight quay with a ship alongside, two cranes working her, and a field of
   steel boxes. What is in a box, nobody on the quay says. You can break the seal
   and look: most of it is tile and paper, some of it is worth a night's risk, and
   the tally clerk by the gate knows which, for money.

     F.port(A, town, at)      at {x, z}: the middle of the yard, water to the south
     F.portPlan               where the parts stand (checks read it)
     F.portBoxes(id)          the boxes of a town's port, ground row first
     F.portOpen(P, b)         break a box open                                      */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,BOX=[12.2,2.6,2.44];
  // the yard: 340 m along the water, 110 deep; the water starts at +48, the quay is built out to +60
  const PLAN=F.portPlan={w:170,n:-50,edge:48,quay:60,gate:7,bays:[-141,-125.6,-110.2,-84,-68.6,-53.2,53.2,68.6,84,110.2,125.6,141],rows:[-35,-32.2,-22,-19.2,-9,-6.2],rails:[30,54],cranes:[-46,38],ship:{x:-6,z:71.4,len:124,beam:19.4},hut:[15,-43],masts:[[-97,-14],[-31,-40],[31,8],[97,-14]],loader:[-26,-12],trucks:[[-20,14,Math.PI/2],[64,22,Math.PI/2],[14,-20,0]]};
  // what stands where: {x, z, y, door: the end its doors are at, i}
  F.portBoxes=id=>{const L=[];PLAN.bays.forEach((x,a)=>PLAN.rows.forEach((z,b)=>{if(H(a*3+1,b*5+2,id+31)<.16)return;const n=1+Math.floor(H(a,b,id+7)*2.99);for(let k=0;k<n;k++)L.push({x,z,y:k*BOX[1],level:k,high:n,door:H(a,b,id+9)<.5?1:-1,c:Math.floor(H(a*7+k,b*3+k,id+3)*8)});}));L.sort((p,q)=>p.level-q.level);L.forEach((b,i)=>b.i=i);return L;};
  // what is in it: nothing worth a walk, more often than not
  const CARGO=[["tile",.26],["paper",.24],["nothing",.12],["shoes",.12],["phones",.1],["laptops",.07],["watches",.04],["powder",.05]],GOODS={shoes:["Sneakers",4,9],phones:["Phone",4,9],laptops:["Laptop",3,6],watches:["Rolex",2,4],powder:["Coke",4,8]};
  F.portCargo=(id,b,day)=>{let r=H(b.x+(day||0)*13.7,b.z,id+77);for(const [k,p] of CARGO){if((r-=p)<0)return k;}return"tile";};
  F.portGoods=GOODS;
  if(!window.THREE)return;
  const THREE=window.THREE,g=C.game,PORTS=F.ports=[],m4=new THREE.Matrix4(),ZERO=new THREE.Matrix4().makeScale(0,0,0),COL=[0x8d3b2c,0x2f5a78,0x3f6b4a,0xb9822c,0x7c8488,0x5a3a3a,0xc4c1b4,0x274052],money=n=>"$"+Math.round(n).toLocaleString("en-US");
  // one box, 12 m: ribbed sides, a frame, doors with bars at +x. Painted white: each takes its colour from its instance
  function boxGeo(plain,shell){                                    // (plain: the same box for the ship's deck, where nobody comes close)
    const P=[],K=[],N=[],[l,h,w]=BOX,X=l/2,Z=w/2,quad=(a,b,c,d,k,n)=>{for(const q of [a,b,c,a,c,d]){P.push(...q);K.push(k,k,k);N.push(...n);}};
    // (the ribs are a hand deep and two hands wide: light and shade on a flat side, no gaps to look through)
    const n=plain?22:26;for(const s of [-1,1])for(let i=0;i<n;i++){const w0=(l-.2)/n,o=plain?0:w0*.2,a=-X+.1+i*w0+(i?(i%2?o:-o):0),b=-X+.1+(i+1)*w0+(i<n-1?(i%2?-o:o):0),z=s*(Z-.02),k=i%2?(plain?.84:.72):1.02,A=[a,.16,z],B=[b,.0,z],D=[a,h,z],E=[b,h,z];A[1]=0;s>0?quad(A,B,E,D,k,[0,0,1]):quad(B,A,D,E,k,[0,0,-1]);}
    const bar=(x0,x1,y0,y1,z0,z1,k)=>{const v=(x,y,z)=>[x,y,z];quad(v(x0,y0,z1),v(x1,y0,z1),v(x1,y1,z1),v(x0,y1,z1),k,[0,0,1]);quad(v(x1,y0,z0),v(x0,y0,z0),v(x0,y1,z0),v(x1,y1,z0),k,[0,0,-1]);quad(v(x1,y0,z1),v(x1,y0,z0),v(x1,y1,z0),v(x1,y1,z1),k,[1,0,0]);quad(v(x0,y0,z0),v(x0,y0,z1),v(x0,y1,z1),v(x0,y1,z0),k,[-1,0,0]);quad(v(x0,y1,z1),v(x1,y1,z1),v(x1,y1,z0),v(x0,y1,z0),k,[0,1,0]);};
    // (the ship's: a dark line below and a light one above, so that a stack is boxes and not a wall)
    if(plain)for(const s of [-1,1])for(const [y0,y1,k] of [[0,.16,.5],[h-.12,h,.8]]){const z=s*(Z-.005),a=[-X,y0,z],b=[X,y0,z],c=[X,y1,z],d=[-X,y1,z];s>0?quad(a,b,c,d,k,[0,0,1]):quad(b,a,d,c,k,[0,0,-1]);}
    if(!plain)for(const s of [-1,1]){bar(-X,X,0,.17,s>0?Z-.06:-Z,s>0?Z:-Z+.06,.6);bar(-X,X,h-.13,h,s>0?Z-.06:-Z,s>0?Z:-Z+.06,.86);for(const q of [-1,1])bar(q>0?X-.15:-X,q>0?X:-X+.15,0,h,s>0?Z-.15:-Z,s>0?Z:-Z+.15,.8);}
    quad([-X,h-.03,Z],[X,h-.03,Z],[X,h-.03,-Z],[-X,h-.03,-Z],.9,[0,1,0]);quad([-X+.03,0,-Z],[-X+.03,0,Z],[-X+.03,h,Z],[-X+.03,h,-Z],.84,[-1,0,0]);if(!shell)quad([X-.04,0,Z],[X-.04,0,-Z],[X-.04,h,-Z],[X-.04,h,Z],.92,[1,0,0]);if(plain||shell){const o=new THREE.BufferGeometry();o.setAttribute("position",new THREE.Float32BufferAttribute(P,3));o.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));o.setAttribute("color",new THREE.Float32BufferAttribute(K,3));return o;}
    for(const z of [-.86,-.32,.32,.86])bar(X-.04,X+.01,.2,h-.16,z-.025,z+.025,1.3);bar(X-.04,X+.0,.12,h-.1,-.02,.02,.3);
    const o=new THREE.BufferGeometry();o.setAttribute("position",new THREE.Float32BufferAttribute(P,3));o.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));o.setAttribute("color",new THREE.Float32BufferAttribute(K,3));return o;
  }
  // the same box with its doors thrown back and a dark inside you can walk into
  function openGeo(){
    const src=boxGeo(false,true),[l,h,w]=BOX,X=l/2,Z=w/2,P=[...src.attributes.position.array],N=[...src.attributes.normal.array],K=[...src.attributes.color.array];
    const quad=(a,b,c,d,s,q)=>{for(const v of [a,b,c,a,c,d]){P.push(...v);K.push(s,s,s);N.push(...q);}};
    quad([-X,.17,Z-.1],[X,.17,Z-.1],[X,.17,-Z+.1],[-X,.17,-Z+.1],.42,[0,1,0]);quad([-X,h-.1,-Z+.05],[X-.02,h-.1,-Z+.05],[X-.02,h-.1,Z-.05],[-X,h-.1,Z-.05],.22,[0,-1,0]);for(const s of [-1,1]){const z=s*(Z-.08),a=[-X,.17,z],b=[X-.1,.17,z],c=[X-.1,h-.1,z],d=[-X,h-.1,z];s>0?quad(b,a,d,c,.34,[0,0,-1]):quad(a,b,c,d,.34,[0,0,1]);}quad([-X+.06,.17,Z-.1],[-X+.06,.17,-Z+.1],[-X+.06,h-.1,-Z+.1],[-X+.06,h-.1,Z-.1],.26,[1,0,0]);
    // the lintel over the doors, the sill under them
    for(const [y0,y1,q] of [[h-.14,h,.8],[0,.17,.6]]){quad([X-.02,y0,Z],[X-.02,y0,-Z],[X-.02,y1,-Z],[X-.02,y1,Z],q,[1,0,0]);quad([X-.14,y0,-Z],[X-.14,y0,Z],[X-.14,y1,Z],[X-.14,y1,-Z],q*.5,[-1,0,0]);quad([X-.14,y0,-Z],[X-.02,y0,-Z],[X-.02,y0,Z],[X-.14,y0,Z],q*.5,[0,-1,0]);}
    // the two leaves folded back along the sides
    for(const s of [-1,1]){const z0=s*(Z+.03),z1=s*(Z+.1);const leaf=(a,b,c,d,k,n)=>n>0?quad(a,b,c,d,k,[0,0,1]):quad(b,a,d,c,k,[0,0,-1]);leaf([X-1.2,.14,z1],[X,.14,z1],[X,h-.1,z1],[X-1.2,h-.1,z1],.62,s);for(const u of [.3,.84])leaf([X-u-.03,.2,z1+s*.03],[X-u+.03,.2,z1+s*.03],[X-u+.03,h-.16,z1+s*.03],[X-u-.03,h-.16,z1+s*.03],1.3,s);s>0?quad([X,.14,z1],[X,.14,z0],[X,h-.1,z0],[X,h-.1,z1],.5,[1,0,0]):quad([X,.14,z0],[X,.14,z1],[X,h-.1,z1],[X,h-.1,z0],.5,[1,0,0]);}
    const o=new THREE.BufferGeometry();o.setAttribute("position",new THREE.Float32BufferAttribute(P,3));o.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));o.setAttribute("color",new THREE.Float32BufferAttribute(K,3));return o;
  }
  const vcMat=()=>F.vcMat?F.vcMat(false):(F._vcMat||(F._vcMat=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true})));
  const inst=(A,geo,n,name)=>{const m=new THREE.InstancedMesh(geo,vcMat(),n);m.name=name;m.castShadow=C.deviceClass!=="phone";m.receiveShadow=true;m.frustumCulled=false;m.userData.dynamic=true;for(let i=0;i<n;i++)m.setMatrixAt(i,ZERO);A.root.add(m);return m;};
  const at=(P,b)=>m4.makeRotationY(b.door>0?0:Math.PI).setPosition(P.x+b.x,b.y,P.z+b.z),solid=c=>{c.ref=null;if(C.colliderAdd)C.colliderAdd(c);else C.colliders.push(c);return c;},gone=c=>{if(C.colliderRemove)C.colliderRemove(c);else{const k=C.colliders.indexOf(c);if(k>=0)C.colliders.splice(k,1);}};
  const wall=(P,b,veh)=>solid({minX:P.x+b.x-BOX[0]/2,maxX:P.x+b.x+BOX[0]/2,minZ:P.z+b.z-BOX[2]/2,maxZ:P.z+b.z+BOX[2]/2,y0:0,y1:b.high*BOX[1],veh});
  // a hull lofted along x from stations [x, half beam at the rail, half beam at the water, rail height]
  function hull(st,draft,y){const P=[],I=[],n=st.length;st.forEach(([x,a,b,h])=>P.push(x,h,-a, x,y,-b, x,y-draft,-b*.8, x,y-draft,b*.8, x,y,b, x,h,a));for(let i=0;i<n-1;i++)for(let k=0;k<5;k++){const a=i*6+k;I.push(a,a+1,a+6,a+1,a+7,a+6);}for(let k=1;k<5;k++)I.push(0,k+1,k);const q=new THREE.BufferGeometry();q.setAttribute("position",new THREE.Float32BufferAttribute(P,3));q.setAttribute("uv",new THREE.Float32BufferAttribute(new Float32Array(P.length/3*2),2));const m=I.slice();for(let i=0;i<m.length;i+=3)I.push(m[i],m[i+2],m[i+1]);q.setIndex(I);const o=q.toNonIndexed();o.computeVertexNormals();return o;}

  F.port=(A,town,o)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+o.x,Z=town.z+o.z,L=O.mats(),K=new O.Frame(A.root,X,0,Z,0),Q=PLAN,S=Q.ship;
    const mats=()=>({conc:L.conc(0x9a978d),concB:L.conc(0x77746b),yellow:L.paint(0xc99a24),crane:L.paint(0x2f5f86),craneB:L.paint(0x234a69),red:L.paint(0x9a3226),dark:L.paint(0x22262a),steel:L.paint(0x6c7378),white:L.paint(0xd2cfc4),glass:L.paint(0x24343c),hullA:L.paint(0x1f3346),hullB:L.paint(0x7a2a22),deck:L.paint(0x5d3f36),fence:L.paint(0x747b7e),lamp:L.glow(0xffe9c0,1.25),pane:L.glow(0xffdca0,.5),carton:L.paint(0xa8845a),cartonB:L.paint(0x97744c),tape:L.paint(0xcdb48a),pallet:L.paint(0x8a7350)});
    const geoOf=draw=>{const k=new O.Frame(new THREE.Group(),0,0,0,0);draw(k);return F.finishPaint(k,mats(),{}).children[0].geometry;};
    // ---- the ground: tarmac to the water, the quay built out over it, its wall, bollards, fenders, painted lanes
    F.patch&&F.patch(A.root,[{x:X,z:Z+(Q.n+Q.edge)/2,w:Q.w*2,d:Q.edge-Q.n+3}],"tarmac");
    K.box("conc",0,-2.2,(Q.edge+Q.quay)/2-1,Q.w*2,4.5,Q.quay-Q.edge+2);K.plat(-Q.w,Q.w,Q.edge-2,Q.quay,.05);K.box("concB",0,.12,Q.quay-.3,Q.w*2,.24,.6);
    for(let i=0;i<17;i++){const x=-Q.w+10+i*20;K.cyl("yellow",x,.5,Q.quay-1.2,.26,.34,.9,12);K.cyl("yellow",x,.98,Q.quay-1.2,.42,.42,.14,12);K.box("dark",x+9,-.9,Q.quay+.22,2.2,1.8,.5);}
    for(const r of Q.rails)K.box("steel",0,.07,r,Q.w*2-12,.05,.22);for(const z of [18,24])for(let i=0;i<26;i++)K.box("white",-Q.w+9+i*13.2,.055,z,5,.012,.16);for(const s of [-1,1])K.box("yellow",s*30,.055,-12,.18,.012,60);
    // ---- the fence and the gate, a hut, a barrier that stands up all day
    const run=(x0,z0,x1,z1)=>{const l=Math.hypot(x1-x0,z1-z0),n=Math.round(l/3.4),ax=x0!==x1;for(let i=0;i<=n;i++)K.cyl("fence",x0+(x1-x0)*i/n,1.4,z0+(z1-z0)*i/n,.05,.05,2.8,6);for(const y of [.15,.95,1.75,2.55,2.8])K.box("fence",(x0+x1)/2,y,(z0+z1)/2,ax?l:.03,.035,ax?.03:l);K.solid(Math.min(x0,x1)-.06,Math.max(x0,x1)+.06,Math.min(z0,z1)-.06,Math.max(z0,z1)+.06,0,2.8);};
    run(-Q.w,Q.n,-Q.gate,Q.n);run(Q.gate,Q.n,Q.w,Q.n);run(-Q.w,Q.n,-Q.w,Q.quay-1);run(Q.w,Q.n,Q.w,Q.quay-1);
    {const [x,z]=Q.hut;F.hut(K,{x,z,w:6.4,d:4,h:3.2,face:"z-",at:2.1,dw:1,dh:2.2,wall:"white",leaf:"steel",iron:"dark",floor:"dark"});K.box("dark",x,3.3,z,7,.2,4.8);K.box("glass",x-3.22,1.9,z,.05,1.2,2.6);K.box("glass",x-.6,1.9,z-2.02,3,1.2,.05);K.box("red",x,2.95,z-2.05,6.4,.34,.05);K.box("lamp",x-.6,2.7,z-2.1,1.6,.1,.12);F.lightAt?.(A,X+x-4,3,Z+z-3,0);K.box("yellow",Q.gate+.5,.55,Q.n+1.4,.5,1.1,.5);K.solid(Q.gate+.2,Q.gate+.8,Q.n+1.1,Q.n+1.7,0,1.1);K.rod("red",Q.gate+.5,1.05,Q.n+1.4,Q.gate+.9,7,Q.n+1.4,.07,8);/* (on the fence, by the gate: on the hut it was read through the wire) */F.board?.(A,"CUSTOMS",2.6,.34,X+Q.gate+2.4,1.9,Z+Q.n-.09,Math.PI,"#8f2f24","#efe9da");}
    for(const s of [-1,1]){K.box("steel",s*(Q.gate+.2),3.6,Q.n,.3,7.2,.3);K.solid(s*(Q.gate+.2)-.16,s*(Q.gate+.2)+.16,Q.n-.16,Q.n+.16,0,7);}K.box("dark",0,6.6,Q.n,Q.gate*2+.9,1.3,.24);F.board?.(A,"PORT OF SOUTHPORT",13.4,1.1,X,6.6,Z+Q.n-.14,Math.PI,"#1f4560","#efe9da");F.board?.(A,"PORT OF SOUTHPORT",13.4,1.1,X,6.6,Z+Q.n+.14,0,"#1f4560","#efe9da");
    for(const [x,z] of Q.masts){K.cyl("steel",x,11,z,.16,.3,22,10);K.box("dark",x,22.1,z,3.2,.3,.6);for(const s of [-1.2,-.4,.4,1.2])K.box("lamp",x+s,21.9,z,.6,.3,.5);K.solid(x-.35,x+.35,z-.35,z+.35,0,22);for(const s of [-9,9])F.lightAt?.(A,X+x+s,6,Z+z,0);}
    // ---- the ship
    {const y=(C.SEA_Y!=null?C.SEA_Y:-.48),x0=S.x,z0=S.z,h=S.len/2,b=S.beam/2,put=(k,q)=>{q.translate(x0,0,z0);K.put(k,q);},st=[[-h,b*.86,b*.6,6.6],[-h+8,b,b*.9,6.2],[-h+30,b,b,5.6],[h-34,b,b,5.6],[h-16,b*.86,b*.7,6.4],[h-5,b*.44,b*.22,7.8],[h,.35,.1,8.6]];
      F.board?.(A,"MERIDIAN STAR",8,.95,X+x0-h-.05,5.1,Z+z0,-Math.PI/2,"#1f3346","#ded9ca");put("hullA",hull(st,1.4,y+1.3));put("hullB",hull(st.map(([x,a,c,q],i)=>[x,c*1.004,c*.98,y+1.32]),3,y+.2));
      for(let i=0;i<st.length-1;i++){const [xa,wa,,ha]=st[i],[xb,wb,,hb]=st[i+1];for(const s of [-1,1])K.bar("white",x0+xa,ha+.05,z0+s*wa,x0+xb,hb+.05,z0+s*wb,.18,.22);}
      K.box("deck",x0-6,5.3,z0,S.len-34,.2,S.beam-.7);K.box("deck",x0+h-20,6.0,z0,22,.2,S.beam*.62);
      // the house aft: five decks of it, a wheelhouse with wings, the funnel, a mast
      const hx=x0-h+15;for(let d=0;d<5;d++){K.box("white",hx,6.9+d*2.8,z0,11-d*.5,2.7,S.beam-3.2-d*.6);for(let i=0;i<6;i++){const zz=z0-6+i*2.4;K.box(H(i,d,5)<.5?"pane":"glass",hx+5.52-d*.25,7.2+d*2.8,zz,.05,.8,.9);K.box("glass",hx-5.52+d*.25,7.2+d*2.8,zz,.05,.8,.9);}}
      K.box("white",hx+.6,21.2,z0,8.4,2.7,S.beam+1.6);K.box("glass",hx+4.82,21.6,z0,.05,1.1,S.beam-1);K.box("white",hx,22.7,z0,9,.2,S.beam+1.8);K.box("hullB",hx-7.4,11.5,z0,4.2,12,5);K.box("dark",hx-7.4,17.7,z0,4.3,.6,5.1);K.rod("white",hx+1,22.7,z0,hx+1,29,z0,.14,8);K.box("white",hx+1,26.6,z0,.3,.2,4);K.box("dark",hx+1,28,z0,.3,.25,2.6);F.lightAt?.(A,X+hx+8,9,Z+z0-6,0);
      for(const q of [x0-26,x0+4,x0+33]){K.box("dark",q,7.6,z0,.5,4.8,S.beam-1);}                       // the frames the deck boxes lash to
      K.rod("dark",x0-h+4,5.9,z0-b+.6,x0-h-9,.9,Q.quay-1.2,.05,5);K.rod("dark",x0+h-9,6.9,z0-b*.6,x0+h+8,.9,Q.quay-1.2,.05,5);
      K.bar("steel",hx+7,5.7,z0-b-.2,hx+17,.5,Q.quay-1.6,1.0,.12);for(const s of [-.5,.5])K.bar("white",hx+7,6.7,z0-b-.2+s*.2,hx+17,1.5,Q.quay-1.6+s*.2,.05,.05);
      K.solid(x0-h+1,x0+h-14,z0-b,z0+b,-3,6.2);K.solid(x0+h-14,x0+h-3,z0-b*.5,z0+b*.5,-3,7.5);K.solid(hx-6,hx+6,z0-b+1.5,z0+b-1.5,5,22);}
    // ---- the cranes: portal, boom out over the ship, the mast and its stays, a house
    for(const x of Q.cranes){const [a,b]=Q.rails;for(const s of [-1,1]){for(const z of [a,b]){K.bar("crane",x+s*8,1.6,z,x+s*6.6,31,z,1.1,1.1);K.box("dark",x+s*8,.8,z,3.6,1.3,1.0);K.solid(x+s*8-1.8,x+s*8+1.8,z-.6,z+.6,0,31);}K.bar("crane",x+s*7.7,8,a,x+s*7.7,8,b,.9,.9);K.bar("craneB",x+s*7.6,9,a,x+s*6.8,29,b,.5,.5);K.bar("crane",x+s*2.2,32,a-16,x+s*2.2,32,b+31,.9,1.5);K.bar("crane",x+s*6.4,31,a,x+s*6.4,31,b,.9,.9);K.bar("crane",x+s*6.2,31.5,b,x+s*1.6,46,b,.8,.8);K.bar("dark",x+s*1.6,45.6,b,x+s*2.1,33,b+29,.16,.16);K.bar("dark",x+s*1.6,45.6,b,x+s*2.1,33,b+14,.16,.16);K.bar("dark",x+s*1.6,45.6,b,x+s*2.1,33,a-14,.16,.16);}
      for(const z of [a,b])K.bar("crane",x-7,30.4,z,x+7,30.4,z,.9,1.2);for(let i=0;i<8;i++)K.box("craneB",x,31.6,a-15+i*9.8,4.4,.3,.35);K.box("craneB",x,45.8,b,4,.9,.9);K.box("white",x,34.6,a-6,6,4,9);K.box("red",x,36.8,a-6,6.3,.4,9.3);for(const q of [b+10,a+8]){K.box("craneB",x,31.5,q,4.4,.3,.35);K.box("lamp",x,31.26,q,1.4,.2,.4);}F.lightAt?.(A,X+x,7,Z+a+8,0);}
    // ---- a reach stacker and three tractors with their trailers
    {const [x,z]=Q.loader;for(const s of [-1,1])for(const q of [-2.6,2.4])K.cyl("dark",x+s*1.5,.85,z+q,.85,.85,.8,16,0,Math.PI/2);K.box("yellow",x,1.7,z,2.6,1.3,7.4);K.box("glass",x-.4,3.2,z+.6,1.5,1.7,1.7);K.box("yellow",x-.4,4.15,z+.6,1.7,.16,1.9);K.bar("yellow",x+.5,3,z+3,x+.5,6.8,z-5.4,.7,.8);K.box("dark",x+.5,6.0,z-5.8,.5,1.6,.9);K.box("yellow",x+.5,5.2,z-6.2,11.6,.35,.7);K.solid(x-1.9,x+1.9,z-3.8,z+3.8,0,4);}
    for(const [x,z,r] of Q.trucks){const c=Math.cos(r),s=Math.sin(r),p=(u,v)=>[x+u*c+v*s,z-u*s+v*c],bx=(k,u,y,v,w,h,d)=>{const [a,b]=p(u,v);K.box(k,a,y,b,w,h,d,r);};bx("dark",0,1.05,1.6,1,.25,12.4);for(const v of [-3.2,-1.9,6.6])for(const u of [-1,1]){const [a,b]=p(u*1.0,v);K.cyl("dark",a,.5,b,.5,.5,.36,14,0,Math.PI/2);}bx("white",0,1.95,8.3,2.3,1.9,1.9);bx("glass",0,2.25,9.27,2,.8,.05);bx("dark",0,.8,7.8,2.1,.5,3.2);{const [a,b]=p(0,9.0);K.cyl("dark",a+c*1.0,.5,b-s*1.0,.5,.5,.36,14,0,Math.PI/2);K.cyl("dark",a-c*1.0,.5,b+s*1.0,.5,.5,.36,14,0,Math.PI/2);}const [a,b]=p(0,3),hw=Math.abs(1.2*c)+Math.abs(7*s),hd=Math.abs(1.2*s)+Math.abs(7*c);K.solid(a-hw,a+hw,b-hd,b+hd,0,2.8);}
    F.finishPaint(K,mats(),{lamp:false,pane:false});
    // ---- the boxes: the field, the deck, the trailers and the two that hang from the cranes
    const id=town.id,B=F.portBoxes(id),deck=[],P={A,town,id,x:X,z:Z,B,open:[],men:[],t:0,day:0,tip:null};
    for(let a=0;a<6;a++)for(let r=0;r<7;r++){const n=2+Math.floor(H(a,r,id+51)*2.5);for(let k=0;k<n;k++)deck.push({x:S.x-34+a*12.9+(a>1?.9:0)+(a>3?.9:0),z:S.z-7.4+r*2.47,y:5.42+k*BOX[1],door:1,c:Math.floor(H(a*5+k,r,id+53)*8)});}
    const truck=Q.trucks.slice(0,2).map(([x,z])=>({x:x+3.0,z,y:1.2,door:-1,c:Math.floor(H(x,z,5)*8)})),all=B.concat(truck),col=new THREE.Color();
    P.im=inst(A,boxGeo(),all.length,"port boxes");all.forEach((b,i)=>{P.im.setMatrixAt(i,at(P,b));P.im.setColorAt(i,col.setHex(COL[b.c]).multiplyScalar(.86+.24*H(b.x+b.y,b.z,8)));});P.im.computeBoundingSphere();P.im.frustumCulled=true;
    P.dm=inst(A,boxGeo(true),deck.length,"ship boxes");deck.forEach((b,i)=>{P.dm.setMatrixAt(i,at(P,b));P.dm.setColorAt(i,col.setHex(COL[b.c]).multiplyScalar(.86+.24*H(b.x+b.y,b.z,8)));});P.dm.computeBoundingSphere();P.dm.frustumCulled=true;
    P.om=inst(A,openGeo(),14,"port open boxes");P.gm=inst(A,geoOf(k=>{                                            // cartons on pallets, taped shut, one pushed back where somebody has looked
      for(let q=0;q<4;q++){const x=-4.9+q*1.55;for(const z of [-.62,.62]){for(const o of [-.42,0,.42])k.box("pallet",x+o,.22,z,.12,.1,1.06);for(const o of [-.46,-.23,0,.23,.46])k.box("pallet",x,.29,z+o,1.16,.03,.15);
        const tall=q===3?2:3+(H(q,z*9,3)<.4?1:0);for(let l=0;l<tall;l++)for(const a of [-.29,.29])for(const b of [-.26,.26]){const t=(H(q*4+a*9,l*3+b*7,5)-.5)*.05,cx=x+a+t,cz=z+b,cy=.52+l*.43;if(q===3&&l===tall-1&&a>0&&z<0)continue;k.box(H(q+a,l+b,9)<.5?"carton":"cartonB",cx,cy,cz,.56,.42,.5,t);k.box("tape",cx,cy+.212,cz,.562,.004,.06,t);k.box("tape",cx+.283,cy+.1,cz,.004,.22,.06,t);}}}
      k.box("carton",1.7,.38,-.2,.56,.42,.5,.5);k.box("tape",1.7,.592,-.2,.562,.004,.06,.5);
    }),14,"port cargo");for(let i=0;i<14;i++)P.om.setColorAt(i,col.setHex(0xffffff));P.om.count=P.gm.count=0;            // (only as many as stand open)
    for(const b of B)if(!b.level)b.col=wall(P,b,P.im);
    // the crane that is working: a trolley with its ropes and a box, back and forth
    P.lift=Q.cranes.map((x,i)=>{const G=new THREE.Group();G.name="crane trolley";G.userData.dynamic=true;const q=new THREE.Mesh(geoOf(k=>{k.box("yellow",0,0,0,5.2,.7,3.2);k.box("glass",2.4,-1.5,.6,1.5,2,1.8);k.box("white",2.4,-.4,.6,1.7,.2,2);}),vcMat()),r=new THREE.Mesh(geoOf(k=>{for(const a of [-1,1])for(const b of [-1,1])k.box("dark",a*2,-.5,b*.7,.05,1,.05);}),q.material),h=new THREE.Mesh(geoOf(k=>{k.box("yellow",0,.3,0,12.2,.35,.7);for(const s of [-1,1])k.box("yellow",s*6,.2,0,.4,.5,2.4);}),q.material),c=new THREE.Mesh(P.im.geometry,new THREE.MeshLambertMaterial({color:COL[i?3:1],vertexColors:true}));c.position.y=-BOX[1];h.add(c);G.add(q,r,h);G.position.set(X+x,30.6,Z+Q.rails[1]+10);A.root.add(G);return{G,r,h,c,t:i*17,k:i};});
    F.farOff?.(X,Z,1400,[P.im,P.dm,P.om,P.gm,...P.lift.map(q=>q.G)]);PORTS.push(P);if(C.markCollidersDirty)C.markCollidersDirty();
    if(C.cityStaffPost){if(C.cityStaffVenue)C.cityStaffVenue("port"+id,{stations:8,note:"the quay at "+town.name});const post=(k,x,z,face,job,o)=>C.cityStaffPost({venue:"port"+id,id:"port"+id+":"+k,x:X+x,z:Z+z,face,near:120,far:210,job,archetype:"laborer",opts:Object.assign({wealth:.25,aggr:.3},o)});
      P.clerk=post("clerk",Q.hut[0]-1.2,Q.hut[1]-3.4,Math.PI,"tally clerk",{wealth:.35});P.men.push(post("g0",-Q.gate-1.6,Q.n+2.2,Math.PI,"port guard",{outfit:"security",armed:true,weapon:"Pistol",aggr:.45}),post("g1",-31,-14,1.57,"port guard",{outfit:"security",armed:true,weapon:"Pistol",aggr:.45}),post("g2",97,-2,-1.57,"port guard",{outfit:"security",armed:true,weapon:"Shotgun",aggr:.45}));post("d0",-38,24,0,"docker");post("d1",30,26,.4,"docker");post("d2",31.6,27.4,-2.6,"docker");post("d3",-24,-5,1.2,"docker");}
  };
  // ---- a seal is broken
  const end=(P,b)=>({x:P.x+b.x+b.door*(BOX[0]/2+.7),z:P.z+b.z});
  F.portOpen=(P,b,quiet)=>{
    if(!b||b.open||b.level)return null;const slot=P.open.length<14?P.open.length:-1;if(slot<0)return null;b.open=true;P.open.push(b);
    P.om.count=P.gm.count=slot+1;P.gm.setMatrixAt(slot,ZERO);P.gm.instanceMatrix.needsUpdate=true;P.im.setMatrixAt(b.i,ZERO);P.im.instanceMatrix.needsUpdate=true;const c=new THREE.Color();P.im.getColorAt(b.i,c);P.om.setMatrixAt(slot,at(P,b));P.om.setColorAt(slot,c);P.om.instanceMatrix.needsUpdate=true;P.om.instanceColor.needsUpdate=true;
    const what=F.portCargo(P.id,b,P.day);if(what!=="nothing"){P.gm.setMatrixAt(slot,at(P,b));P.gm.instanceMatrix.needsUpdate=true;}
    if(b.col){gone(b.col);const x0=P.x+b.x-BOX[0]/2,x1=x0+BOX[0],z0=P.z+b.z-BOX[2]/2,z1=z0+BOX[2],veh=P.im,far=b.door>0?[x0,x0+.12]:[x1-.12,x1];b.cols=[{minX:x0,maxX:x1,minZ:z0,maxZ:z0+.1,y0:0,y1:BOX[1],veh},{minX:x0,maxX:x1,minZ:z1-.1,maxZ:z1,y0:0,y1:BOX[1],veh},{minX:far[0],maxX:far[1],minZ:z0,maxZ:z1,y0:0,y1:BOX[1],veh}];if(b.high>1)b.cols.push({minX:x0,maxX:x1,minZ:z0,maxZ:z1,y0:BOX[1],y1:b.high*BOX[1],veh});if(what!=="nothing")b.cols.push({minX:b.door>0?x0:x1-6.6,maxX:b.door>0?x0+6.6:x1,minZ:z0,maxZ:z1,y0:0,y1:1.2,veh});b.cols.forEach(solid);b.col=null;if(C.markCollidersDirty)C.markCollidersDirty();}
    if(quiet)return what;
    const q=GOODS[what],E=C.cityEcon,e=end(P,b);let say="Tile. Twelve metres of bathroom tile.";
    if(what==="paper")say="Copier paper, floor to roof.";else if(what==="nothing")say="Empty. Swept out clean.";
    else if(q&&E&&E.add){const n=q[1]+Math.floor(H(b.x,b.z+P.day,P.id+91)*(q[2]-q[1]+1));{                                       // (in boxes of three, out of the doors: it is carried from here, or driven)
      let k=0;const L=C.loads;if(L)for(let m=n;m>0;m-=3,k++){const w=L.put(e.x+(k%2?.34:-.34)*1,.02+(k/2|0)*L.H,e.z+.5*(k%2?1:-1)*0,{w:q[0],q:Math.min(3,m),how:"carton"},{rot:.1*k});if(!w)break;}if(!k)E.add(q[0],n);say=n+" × "+q[0]+(k?", in "+(k>1?k+" boxes.":"one box."):".");}if(what==="powder")say+=" Somebody will miss that.";if(C.sfx)C.sfx("coin");}
    if(C.city?.note)C.city.note(say,3);if(C.cityCrime){try{C.cityCrime(q?70:35,{x:e.x,z:e.z,type:"burglary"});}catch(err){}}if(C.cityHudDirty)C.cityHudDirty();if(P.tip===b)P.tip=null;return what;
  };
  F.portTip=P=>{let best=null,bv=0;const V={powder:5,watches:4,laptops:3,phones:2,shoes:1};for(const b of P.B){if(b.level||b.open)continue;const v=V[F.portCargo(P.id,b,P.day)]||0;if(v>bv){bv=v;best=b;}}return best;};
  const where=(P,b)=>{const e=end(P,b),p=C.player.pos,dx=e.x-p.x,dz=e.z-p.z,n=Math.round(Math.hypot(dx,dz)/5)*5,dir=(Math.abs(dz)>Math.abs(dx)*.4?(dz<0?"north":"south"):"")+(Math.abs(dx)>Math.abs(dz)*.4?(dx<0?"west":"east"):""),name=["red","blue","green","yellow","grey","brown","white","navy"][b.c];return"The "+name+" one, "+n+" metres "+dir+", doors to the "+(b.door>0?"east":"west")+".";};
  const FEE=250;let wired=false,job=null;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;const near=(P,px,pz)=>P.A===C.city?.arena&&Math.abs(px-P.x)<PLAN.w+20&&Math.abs(pz-P.z)<80;
    F.fixtures({id:"portbox",kind:"portbox",prio:8,
      list:(ctx,px,pz)=>{const o=[];for(const P of PORTS){if(!near(P,px,pz))continue;for(const b of P.B){if(b.level)break;if(b.open)continue;const e=end(P,b);if(Math.abs(e.x-px)<3&&Math.abs(e.z-pz)<3)o.push({P,b,x:e.x,y:1,z:e.z});}const c=P.clerk&&P.clerk.ped;if(c&&!c.dead&&!(c.ko>0)&&Math.hypot(c.pos.x-px,c.pos.z-pz)<4)o.push({P,clerk:c,ped:c,x:c.pos.x,y:1,z:c.pos.z});}return o.length?o:null;},
      reach:()=>2.4,dot:()=>-1,name:r=>r.clerk?"Tally clerk":"Sealed container",
      verbs:[{id:"port-break",slot:"e",prio:9,label:()=>"Break the seal",canShow:r=>!!r.b&&!job,onSelect:r=>{job={P:r.P,b:r.b,t:0};if(C.city?.note)C.city.note("Working the seal. Stay by the doors.",2);}},
        {id:"port-tip",slot:"e",prio:9,label:()=>"Buy tip "+money(FEE),canShow:r=>!!r.clerk&&!r.P.tip&&(g.cash||0)>=FEE,onSelect:r=>{const b=F.portTip(r.P);if(!b){C.city.note("Nothing worth your time on the quay today.",2.6);return;}if(C.city.spend?!C.city.spend(FEE):!(g.cash>=FEE&&((g.cash-=FEE),true)))return;r.P.tip=b;C.city.note(where(r.P,b)+" You didn't hear it from me.",7);}},
        {id:"port-again",slot:"e",prio:8,label:()=>"Ask again",canShow:r=>!!r.clerk&&!!r.P.tip,onSelect:r=>C.city.note(where(r.P,r.P.tip),6)}]});
  }
  const ease=t=>t*t*(3-2*t),leg=(t,a,b)=>ease(Math.max(0,Math.min(1,(t-a)/(b-a))));
  C.onUpdate&&C.onUpdate(41.91,dt=>{
    if(g.mode!=="city"||!PORTS.length)return;wire();const p=C.player&&C.player.pos;if(!p)return;
    if(job){const e=end(job.P,job.b);if(C.player.dead||Math.hypot(p.x-e.x,p.z-e.z)>3.2||Math.abs(p.y||0)>2)job=null;else if((job.t+=dt)>=4.5){const j=job;job=null;F.portOpen(j.P,j.b);}}
    for(const P of PORTS){
      if(P.A!==C.city?.arena)continue;const d=Math.hypot(p.x-P.x,p.z-P.z);
      // (nobody looking: the opened ones go out on a truck, and tomorrow's are as good as strangers)
      if(d>420){if(P.open.length&&(P.t+=dt)>420){for(const b of P.open){b.open=false;P.im.setMatrixAt(b.i,at(P,b));if(b.cols)b.cols.forEach(gone);b.cols=null;b.col=wall(P,b,P.im);}for(let i=0;i<14;i++){P.om.setMatrixAt(i,ZERO);P.gm.setMatrixAt(i,ZERO);}P.im.instanceMatrix.needsUpdate=P.om.instanceMatrix.needsUpdate=P.gm.instanceMatrix.needsUpdate=true;P.open.length=0;P.om.count=P.gm.count=0;P.day++;P.tip=null;P.t=0;if(C.markCollidersDirty)C.markCollidersDirty();}if(d>700)continue;}else P.t=0;
      // a box off the ship, in over the quay, down; and the hook back out empty
      for(const q of P.lift){q.t=(q.t+dt)%64;const t=q.t,ship=PLAN.ship.z,quay=(PLAN.rails[0]+PLAN.rails[1])/2,z=t<32?ship+(quay-ship)*leg(t,10,20):quay+(ship-quay)*leg(t,42,52),low=t<32?Math.max(1-leg(t,2,10),leg(t,20,30)):Math.max(1-leg(t,34,42),leg(t,52,62)),deep=(t<10||t>52)?13:27.6,l=3+(deep-3)*low;q.G.position.z=P.z+z;q.r.scale.y=l;q.h.position.y=-l;q.c.visible=t>2&&t<32;}
    }
  });
})(window.CBZ);

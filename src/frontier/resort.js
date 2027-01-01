/* Lantern Key: the wheel at the end of the pier, turning, and what the town looks
   like after dark. A resort lives at night: from the beach the wheel was a grey
   ring with dots on it, and nothing else in the town was lit at all.

     F.bigWheel(A, town, at, piers)     at {x, z}: over the water, on its own staging, at the end of `piers` (towns.js)
     F.resortNight(K, A, town, lay)     the casino's lantern and marquee, the hotels'
                                        names in tube, bulbs along the front and the pier
   Tubes and bulbs are shapes that shine (one draw for every string in town), and
   the ground under them is lit by the town's own lamp list (F.lightAt). */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,R=16,CY=19.6,N=16,WHEELS=[],RIM=[0xff4a3c,0xffc440,0x3fc8ff,0xfff0d0];let BULB=null;
  /* IT STANDS ON ITS LEGS AT ANY DISTANCE. The wheel turns, so nothing ever put it away (core/slice.js, core/farcull.js). Its legs and its
     axle were scenery, put away at 480 m from the air, and the pier is the town's street, built when one comes: from a boat or a helicopter
     a ring with cars on it turned over the sea (owner: "find the floating fucking Ferris wheel"). And all of it stood in the street's haze,
     white at 450 m before a town that is clear to thirteen hundred. So what holds it up is always there with it, one small mesh, the pier's
     own shape is there from afar (PIER), and the lot has the air of the town's far houses (land.js valleyHaze): it goes into the haze with
     them, whole. */
  const town_air=m=>{if(C.terrainFogScale)C.terrainFogScale(m,.10);if(F.valleyHaze)F.valleyHaze(m);return m;};
  let IRON=null,GLOW=null;const iron=()=>IRON||(IRON=town_air(new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,name:"wheel iron"}))),
    inAir=g=>{g.traverse(o=>{if(o.isMesh&&/^painted/.test(o.name))o.material=iron();});return g;};
  /* the pier as it is seen from afar: a deck on piles. Near, it lies in the real one's joists, out of sight; from LIFT metres on, where the real
     one begins to whiten, it is ten centimetres higher and closes over it */
  const LIFT=300,DROP=-.16;
  function pierFar(A,town,piers,L){
    const k=new C.outskirts.Frame(new THREE.Group(),0,0,0,0),box={x0:1e9,x1:-1e9,z0:1e9,z1:-1e9};let n=0;
    for(const [px,pz,dx,dz,len,wide] of piers||[]){if(!(wide>=8))continue;n++;
      const X=town.x+px,Z=town.z+pz,cx=X+dx*len/2,cz=Z+dz*len/2;k.box("plank",cx,.27,cz,dx?len:wide-.34,.3,dz?len:wide-.34);
      for(let t=1.2+4.4;t<len;t+=8.8)for(const s of [-1,1])k.box("pile",X+dx*t+(dz?s*(wide/2-.12):0),-1.6,Z+dz*t+(dx?s*(wide/2-.12):0),.2,3.6,.2);
      box.x0=Math.min(box.x0,X,X+dx*len);box.x1=Math.max(box.x1,X,X+dx*len);box.z0=Math.min(box.z0,Z,Z+dz*len);box.z1=Math.max(box.z1,Z,Z+dz*len);}
    if(!n)return null;const g=inAir(F.finishPaint(k,{plank:L.paint(0x655947),pile:L.paint(0x4c4034)},{plank:false,pile:false}));g.name="wheel pier, from afar";g.userData.dynamic=true;g.position.y=DROP;A.root.add(g);return{g,box};
  }
  F.bigWheel=(A,town,at,piers)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),K=new O.Frame(A.root,X,.4,Z,0);
    // the legs, the axle, the ticket hut, the ramp up to the cars, a rail round the staging
    for(const s of [-1,1]){for(const a of [-1,1])K.bar("white",a*7.5,0,s*3.4,0,CY,s*2.1,.55,.55);K.bar("white",-3.9,CY*.5,s*2.75,3.9,CY*.5,s*2.75,.3,.3);K.cyl("dark",0,CY,s*2.2,.9,.9,.5,16,Math.PI/2);}
    K.cyl("dark",0,CY,0,.5,.5,5,14,Math.PI/2);F.hut(K,{x:10,z:-9,w:3,d:2.6,h:2.6,face:"z+",at:0,dw:.9,dh:2.1,wall:"teal",leaf:"plank",iron:"dark",floor:"plank",windows:[["back",0,1.7,1.05,1.95]]});K.box("cream",10,2.75,-9,3.6,.24,3.2);K.box("lamp",10,2.5,-10.4,2.4,.12,.1);
    K.box("plank",0,.35,-1.5,7,.7,5);K.box("plank",-4.6,.17,-1.5,2.4,.34,3.4);K.plat(-3.5,3.5,-4,1,.7);K.plat(-5.8,-3.5,-3.2,.2,.35);for(const s of [-1,1])K.solid(s*7.5-.5,s*7.5+.5,-4,4,0,4);
    for(const s of [-1,1])for(let t=-15;t<=15;t+=2.5){K.box("white",s*16.4,.6,t,.08,1.2,.08);}for(const s of [-1,1]){K.box("white",s*16.4,1.18,0,.07,.07,31);K.box("white",s*16.4,.65,0,.05,.05,31);K.solid(s*16.4-.1,s*16.4+.1,-15.5,15.5,0,1.2);}for(let t=-16;t<=16;t+=2.5)K.box("white",t,.6,17.4,.08,1.2,.08);K.box("white",0,1.18,17.4,33,.07,.07);K.box("white",0,.65,17.4,33,.05,.05);K.solid(-16.4,16.4,17.3,17.5,0,1.2);
    const legs=inAir(F.finishPaint(K,{white:L.paint(0xd2cec2),dark:L.paint(0x2a2d31),teal:L.paint(0x2f7f82),cream:L.paint(0xd9cda8),lamp:L.glow(0xffe0a8,1),plank:L.paint(0x7f6c52)},{lamp:false}));legs.name="wheel legs";legs.userData.dynamic=true;
    // ---- the wheel itself, one painted mesh, its bulbs another: they turn together
    const g=new THREE.Group();g.position.set(X,CY+.4,Z);g.name="big wheel";g.userData.dynamic=true;
    const W=new O.Frame(g,0,0,0,0);
    for(const s of [-1.35,1.35])for(let i=0;i<N*2;i++){const a=i/(N*2)*Math.PI*2,b=(i+1)/(N*2)*Math.PI*2;W.bar("steel",Math.cos(a)*R,Math.sin(a)*R,s,Math.cos(b)*R,Math.sin(b)*R,s,.24,.24);W.bar("steel",Math.cos(a)*R*.62,Math.sin(a)*R*.62,s,Math.cos(b)*R*.62,Math.sin(b)*R*.62,s,.12,.12);if(i%2===0)W.bar("steel",0,0,s*.8,Math.cos(a)*R,Math.sin(a)*R,s,.14,.14);else W.bar("steel",Math.cos(a)*R*.62,Math.sin(a)*R*.62,s,Math.cos(b)*R,Math.sin(b)*R,s,.08,.08);}
    for(let i=0;i<N;i++){const a=i/N*Math.PI*2;W.bar("steel",Math.cos(a)*R,Math.sin(a)*R,-1.5,Math.cos(a)*R,Math.sin(a)*R,1.5,.16,.16);}
    inAir(F.finishPaint(W,{steel:L.paint(0xd8d3c6)},{}));
    if(!GLOW)GLOW=town_air(new THREE.MeshBasicMaterial({color:0xffffff,name:"wheel lights"}));
    // tubes, not dots: the rim in four colours that run round it, a lit star of spokes, a ring half way in
    const S=32,b=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),GLOW,S*2+N*2+N*2+N),m=new THREE.Matrix4(),c=new THREE.Color();let k=0;
    const q=new THREE.Quaternion(),Zx=new THREE.Vector3(0,0,1),v=new THREE.Vector3(),sc=new THREE.Vector3(),tube=(x0,y0,x1,y1,z,w,col)=>{q.setFromAxisAngle(Zx,Math.atan2(y1-y0,x1-x0));m.compose(v.set((x0+x1)/2,(y0+y1)/2,z),q,sc.set(Math.hypot(x1-x0,y1-y0),w,.12));b.setMatrixAt(k,m);b.setColorAt(k++,c.setHex(col));},ring=(rr,n,z,w,f)=>{for(let i=0;i<n;i++){const a=i/n*Math.PI*2,e=(i+1)/n*Math.PI*2;tube(Math.cos(a)*rr,Math.sin(a)*rr,Math.cos(e)*rr,Math.sin(e)*rr,z+(i>>1&1?Math.sign(z)*.01:0),w,f(i));}};      // (where one colour ends the next begins a centimetre further out: they lap)
    for(const s of [-1.56,1.56])ring(R+.1,S,s,.34,i=>RIM[(i>>1)%4]);
    for(const s of [-1.46,1.46])for(let i=0;i<N;i++){const a=i/N*Math.PI*2;tube(Math.cos(a)*R*.14,Math.sin(a)*R*.14,Math.cos(a)*R*.95,Math.sin(a)*R*.95,s,.17,i%2?0xffb84a:0xff5f9e);}
    for(const s of [-1.5,1.5])ring(R*.62,N,s,.2,()=>0x58d6ff);
    for(let i=0;i<N;i++){const a=i/N*Math.PI*2;tube(0,0,Math.cos(a)*R*.13,Math.sin(a)*R*.13,-1.7,.3,0xfff0c8);}
    b.name="wheel lights";b.computeBoundingSphere();g.add(b);A.root.add(g);
    // ---- the cars hang from the rim and stay level
    const car=new O.Frame(new THREE.Group(),0,0,0,0);car.box("body",0,-1.55,0,1.5,.75,1.9);car.box("dark",0,-1.17,0,1.34,.06,1.74);for(const s of [-1,1]){car.box("body",s*.7,-.62,0,.06,1.15,.08);car.box("dark",s*.42,-1.45,0,.34,.1,1.7);}car.cyl("body",0,-.02,0,.1,1.05,.42,8);
    const cg=F.finishPaint(car,{body:L.paint(0xffffff),dark:L.paint(0x33363a)},{}).children[0].geometry,cars=new THREE.InstancedMesh(cg,town_air(new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,emissive:0xffb060,emissiveIntensity:0,name:"wheel cars"})),N);
    for(let i=0;i<N;i++)cars.setColorAt(i,c.setHex([0xb03a30,0xd8a23a,0x2f7f82,0xcfc7b0][i%4]));cars.name="wheel cars";cars.castShadow=false;cars.frustumCulled=false;cars.userData.dynamic=true;A.root.add(cars);
    F.lightAt?.(A,X,5,Z-6,0);F.lightAt?.(A,X+9,4,Z-11,0);F.lightAt?.(A,X-10,5,Z,0);F.lightAt?.(A,X+10,5,Z+4,0);
    const w={A,X,Z,g,cars,pier:pierFar(A,town,piers,L),rim:b,S,a:0,m,q:-1,c,step:0,t:0};WHEELS.push(w);place(w);
  };
  function place(w){for(let i=0;i<N;i++){const a=w.a+i/N*Math.PI*2;w.m.makeTranslation(w.X+Math.cos(a)*R,CY+.4+Math.sin(a)*R,w.Z);w.cars.setMatrixAt(i,w.m);}w.cars.instanceMatrix.needsUpdate=true;}
  // letters in tube, a metre and a half high in a box one wide: [x0, y0, x1, y1]
  const L5=-.7,H5=.7,GLYPH={C:[[.5,H5,-.5,H5],[-.5,H5,-.5,L5],[-.5,L5,.5,L5]],A:[[-.5,L5,-.5,H5],[-.5,H5,.5,H5],[.5,H5,.5,L5],[-.5,0,.5,0]],S:[[.5,H5,-.5,H5],[-.5,H5,-.5,0],[-.5,0,.5,0],[.5,0,.5,L5],[.5,L5,-.5,L5]],I:[[0,L5,0,H5]],N:[[-.5,L5,-.5,H5],[-.5,H5,.5,L5],[.5,L5,.5,H5]],O:[[-.5,L5,-.5,H5],[-.5,H5,.5,H5],[.5,H5,.5,L5],[.5,L5,-.5,L5]],H:[[-.5,L5,-.5,H5],[.5,L5,.5,H5],[-.5,0,.5,0]],T:[[-.5,H5,.5,H5],[0,H5,0,L5]],E:[[.5,H5,-.5,H5],[-.5,H5,-.5,L5],[-.5,L5,.5,L5],[-.5,0,.3,0]],L:[[-.5,H5,-.5,L5],[-.5,L5,.5,L5]]};
  F.resortNight=(K,A,town,lay)=>{
    const O=C.outskirts,x0=town.x,z0=town.z,L=O.mats(),N2=new O.Frame(A.root,x0,0,z0,0),named=s=>lay.lots.find(l=>l.pick&&l.pick.name.toLowerCase().includes(s)),M={gold:L.glow(0xffb52e,1.5),pink:L.glow(0xff4f8e,1.5),cyan:L.glow(0x3ec9ff,1.5),warm:L.glow(0xffdf9c,1.2),core:L.glow(0xffa53a,1.35)};
    // a sign down a mast, read both ways along the street: x, z its foot, y its top letter
    const blade=(x,z,y,word,key,k)=>{const h=word.length*1.75*k;K.box("dark",x,y+.95*k-h/2-.1,z,.34,h+.5,1.9*k);for(const s of [-1,1])[...word].forEach((ch,i)=>{for(const [a,b,c,d] of GLYPH[ch]){const cy=y-i*1.75*k,p=[-s*a*1.1*k,cy+b*k],q=[-s*c*1.1*k,cy+d*k];N2.bar(key,x+s*.21,p[1],z+p[0],x+s*.21,q[1],z+q[0],.14*k,.07);}});for(const s of [-1,1])N2.box(key,x,y+.95*k-h/2-.1,z+s*(.95*k+.06),.36,h+.5,.09);};
    const casino=named("golden lantern");
    if(casino){
      const dx=casino.door.x-x0,dz=casino.door.z-z0,f=dz+.35,x=dx-casino.w/2-1.6,z=f+1.4;
      // the lantern itself on its mast: six panes that glow in a brass cage, a cap and a ring
      K.cyl("steel",x,7.22,z,.26,.34,14.44,12);K.solid(x-.35,x+.35,z-.35,z+.35,0,14);const y=16.6;
      N2.put("core",new THREE.CylinderGeometry(1.35,1.05,3.6,6).translate(x,y,z));for(let i=0;i<6;i++){const a=i/6*Math.PI*2+Math.PI/6,c=Math.cos(a),s=Math.sin(a);K.bar("brassN",x+s*1.1,y-1.9,z+c*1.1,x+s*1.42,y+1.9,z+c*1.42,.15,.15);}
      K.cyl("brassN",x,y-2.05,z,.5,1.25,.35,6);K.cyl("brassN",x,y+2.0,z,1.65,1.65,.22,6);K.put("brassN",new THREE.ConeGeometry(1.6,1.5,6).translate(x,y+2.8,z));K.ring?K.ring("brassN",x,y+3.9,z,.4,.09):K.cyl("brassN",x,y+3.8,z,.12,.12,.6,8);
      blade(x,z+1.35,12.0,"CASINO","gold",.92);for(const h of [4.2,8,11.8])K.box("steel",x,h,z+.4,.14,.14,.9);        // (on the street side of its mast, which ran through the letters)
      // the marquee over the door: a lit soffit, two lines of tube round its edge, gold uprights on the front
      K.box("dark",dx,4.5,f+2.1,15,.75,4.4);N2.box("warm",dx,4.09,f+2.1,14.4,.05,3.9);for(const h of [4.22,4.78]){N2.box("gold",dx,h,f+4.35,15.1,.13,.09);for(const s of [-1,1])N2.box("gold",dx+s*7.55,h,f+2.1,.09,.13,4.4);}for(let i=0;i<13;i++)N2.box(i%2?"pink":"warm",dx-6.9+i*1.15,4.5,f+4.36,.5,.2,.08);
      for(const s of [-1,1]){K.cyl("brassN",dx+s*7,2.1,f+3.3,.11,.13,4.2,10);K.solid(dx+s*7-.14,dx+s*7+.14,f+3.16,f+3.44,0,4.2);}for(let i=0;i<8;i++){const u=dx-casino.w/2+2.2+i*(casino.w-4.4)/7;if(Math.abs(u-dx)<7.8)continue;N2.box("gold",u,5,casino.cz-z0+(F.shellOf?F.shellOf(A,casino).d:casino.d-1.5)/2+.145,.12,5.6,.29);}
      K.box("clC",dx,.03,f+3.2,3.2,.03,5.6);
      for(const [a,b] of [[-5,3],[5,3],[-13,2.4],[13,2.4]])F.lightAt?.(A,casino.door.x+a,4.6,casino.door.z+b,0);F.lightAt?.(A,x0+x,8,z0+z+2,0);
    }
    for(const [name,key,s] of [["miramar","pink",1],["coral court","cyan",1]]){const h=named(name);if(!h)continue;const sh=F.shellOf?F.shellOf(A,h):{w:h.w-1.5,d:h.d-1.5},w0=h.cz-z0+sh.d/2,x=h.cx-x0+s*(sh.w/2-1.4),z=w0+1.4;        /* (w0: its front wall; the sign hung on the lot's line, metres from any wall) */K.box("steel",x,14.0,w0+.3,.12,.12,1.4);K.box("steel",x,8.4,w0+.3,.12,.12,1.4);blade(x,z,14.2,"HOTEL",key,.86);N2.box(key,h.cx-x0,3.6,w0+.3,sh.w*.5,.12,.08);for(const q of [-.22,0,.22])K.box("steel",h.cx-x0+q*sh.w,3.6,w0+.1,.07,.07,.5);F.lightAt?.(A,h.door.x,4.4,h.door.z+2.6,0);F.lightAt?.(A,x0+x,6,z0+z+1.6,0);}
    F.finishPaint(N2,M,Object.fromEntries(Object.keys(M).map(k=>[k,false])));
    // ---- strings of bulbs: palm to palm along the front, lamp to lamp down the pier and round its end
    const P=[],bulb=[],hang=(a,b,y,sag)=>{const D=Math.hypot(b[0]-a[0],b[1]-a[1]);if(D>24||D<2)return;const n=Math.max(3,Math.round(D/.92));for(let i=0;i<=n;i++){const t=i/n;bulb.push([a[0]+(b[0]-a[0])*t,y-4*sag*t*(1-t),a[1]+(b[1]-a[1])*t]);}for(let i=0;i<6;i++){const f=t=>[a[0]+(b[0]-a[0])*t,y+.09-4*sag*t*(1-t),a[1]+(b[1]-a[1])*t],p=f(i/6),q=f((i+1)/6);K.rod("wireN",p[0],p[1],p[2],q[0],q[1],q[2],.012,3);}};
    const W=lay.def.woods,front=lay.lanes.find(l=>W.avenue&&l.name===W.avenue[0]),keep=lay.lots.concat(lay.dead);
    if(front)for(const sg of [-1,1]){let last=null,i=0;F.along(front.pts,W.avenue[1],6).forEach(p=>{const o=front.half+3.7,X=p.x-p.uz*sg*o,Z=p.z+p.ux*sg*o;
      if(keep.some(l=>Math.abs(l.cx-X)<l.w/2+.4&&Math.abs(l.cz-Z)<l.d/2+.4||Math.hypot(l.door.x-X,l.door.z-Z)<3.4)||lay.lanes.some(q=>q!==front&&q.pts.some(v=>Math.hypot(v[0]-X,v[1]-Z)<q.half+3))){last=null;return;}
      const at=[X-x0,Z-z0];if(last)hang(last,at,4.7,.8);if(i++%3===1)F.lightAt?.(A,X-p.uz*-sg*1.4,4.4,Z+p.ux*-sg*1.4,0);last=at;});}
    for(const [px,pz,dx,dz,len,wide] of lay.def.piers||[]){const o=(wide||4)/2-.12;if((wide||4)<20)for(const s of [-1,1])for(let t=12;t+12<len;t+=12)hang([px+dx*t+(dz?s*o:0),pz+dz*t+(dx?s*o:0)],[px+dx*(t+12)+(dz?s*o:0),pz+dz*(t+12)+(dx?s*o:0)],3.62,.55);
      else{const c=[[px-wide/2+.6,pz],[px+wide/2-.6,pz],[px+wide/2-.6,pz+len],[px-wide/2+.6,pz+len]].map(q=>[q[0],q[1]]);for(const q of c)K.cyl("steel",q[0],2.4,q[1],.06,.08,4.0,8);for(const [a,b] of [[1,2],[2,3],[3,0]]){const m1=[(c[a][0]+c[b][0])/2,(c[a][1]+c[b][1])/2];K.cyl("steel",m1[0],2.4,m1[1],.06,.08,4.0,8);hang(c[a],m1,4.3,.7);hang(m1,c[b],4.3,.7);}}}
    if(!bulb.length)return;if(!BULB)BULB=new THREE.MeshBasicMaterial({color:0xffffff});
    const im=new THREE.InstancedMesh(new THREE.OctahedronGeometry(.115,0),BULB,bulb.length),m=new THREE.Matrix4(),c=new THREE.Color();bulb.forEach((q,i)=>{im.setMatrixAt(i,m.makeTranslation(x0+q[0],q[1],z0+q[2]));im.setColorAt(i,c.setHex(i%6===2?0xff7a5a:i%6===5?0x7ad8ff:0xffe2a8));});
    im.name="bulb strings";im.castShadow=false;im.computeBoundingSphere();A.root.add(im);K._bulbs=im;
  };
  C.onUpdate&&C.onUpdate(41.98,dt=>{
    if(C.game.mode!=="city")return;const p=C.player&&C.player.pos;if(!p)return;
    for(const w of WHEELS){
      const d=Math.abs(p.x-w.X)+Math.abs(p.z-w.Z);if(C.city?.arena!==w.A)continue;
      if(w.pier){const e=C.camera&&C.camera.position||p,b=w.pier.box,l=Math.hypot(Math.max(0,b.x0-e.x,e.x-b.x1),e.y||0,Math.max(0,b.z0-e.z,e.z-b.z1)),y=l>LIFT?0:DROP;if(w.pier.g.position.y!==y)w.pier.g.position.y=y;}
      const n=Math.max(0,Math.min(1,(C.litAmount||0)*1.6));if(Math.abs(n-w.q)>.02){w.q=n;GLOW.color.setScalar(.42+.9*n);if(BULB)BULB.color.setScalar(.42+.9*n);w.cars.material.emissiveIntensity=.55*n;}
      if(d>6000)continue;                                                  // (the whole of it is three pixels there)
      // the colours run round the rim
      if(n>.1&&d<900&&(w.t-=dt)<=0){w.t=.28;w.step=(w.step+1)%8;for(let s=0;s<2;s++)for(let i=0;i<w.S;i++)w.rim.setColorAt(s*w.S+i,w.c.setHex(RIM[((i+w.step)>>1)%4]));w.rim.instanceColor.needsUpdate=true;}
      w.a=(w.a+dt*.085)%(Math.PI*2);w.g.rotation.z=w.a;if(d<700||(w.skip=(w.skip|0)+1)%4===0)place(w);
    }
  });
})(window.CBZ);

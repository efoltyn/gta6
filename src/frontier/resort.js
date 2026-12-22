/* Lantern Key: the wheel at the end of the pier, turning, lit up at night.

     F.bigWheel(A, town, at)   at {x, z}: over the water, on its own staging */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,R=16,CY=19.6,N=16,WHEELS=[];let BULB=null;
  F.bigWheel=(A,town,at)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),K=new O.Frame(A.root,X,.4,Z,0);
    // the legs, the axle, the ticket hut, the ramp up to the cars, a rail round the staging
    for(const s of [-1,1]){for(const a of [-1,1])K.bar("white",a*7.5,0,s*3.4,0,CY,s*2.1,.55,.55);K.bar("white",-3.9,CY*.5,s*2.75,3.9,CY*.5,s*2.75,.3,.3);K.cyl("dark",0,CY,s*2.2,.9,.9,.5,16,Math.PI/2);}
    K.cyl("dark",0,CY,0,.5,.5,5,14,Math.PI/2);K.box("teal",10,1.3,-9,3,2.6,2.6);K.box("cream",10,2.75,-9,3.6,.24,3.2);K.box("dark",10,1.5,-10.33,1.7,.9,.04);K.box("lamp",10,2.5,-10.4,2.4,.12,.1);K.solid(8.5,11.5,-10.3,-7.7,0,2.8);
    K.box("plank",0,.35,-1.5,7,.7,5);K.box("plank",-4.6,.17,-1.5,2.4,.34,3.4);K.plat(-3.5,3.5,-4,1,.7);K.plat(-5.8,-3.5,-3.2,.2,.35);for(const s of [-1,1])K.solid(s*7.5-.5,s*7.5+.5,-4,4,0,4);
    for(const s of [-1,1])for(let t=-15;t<=15;t+=2.5){K.box("white",s*16.4,.6,t,.08,1.2,.08);}for(const s of [-1,1]){K.box("white",s*16.4,1.18,0,.07,.07,31);K.box("white",s*16.4,.65,0,.05,.05,31);K.solid(s*16.4-.1,s*16.4+.1,-15.5,15.5,0,1.2);}for(let t=-16;t<=16;t+=2.5)K.box("white",t,.6,17.4,.08,1.2,.08);K.box("white",0,1.18,17.4,33,.07,.07);K.box("white",0,.65,17.4,33,.05,.05);K.solid(-16.4,16.4,17.3,17.5,0,1.2);
    F.finishPaint(K,{white:L.paint(0xd2cec2),dark:L.paint(0x2a2d31),teal:L.paint(0x2f7f82),cream:L.paint(0xd9cda8),lamp:L.glow(0xffe0a8,1),plank:L.paint(0x7f6c52)},{lamp:false});
    // ---- the wheel itself, one painted mesh, its bulbs another: they turn together
    const g=new THREE.Group();g.position.set(X,CY+.4,Z);g.name="big wheel";g.userData.dynamic=true;
    const W=new O.Frame(g,0,0,0,0);
    for(const s of [-1.35,1.35])for(let i=0;i<N*2;i++){const a=i/(N*2)*Math.PI*2,b=(i+1)/(N*2)*Math.PI*2;W.bar("steel",Math.cos(a)*R,Math.sin(a)*R,s,Math.cos(b)*R,Math.sin(b)*R,s,.24,.24);W.bar("steel",Math.cos(a)*R*.62,Math.sin(a)*R*.62,s,Math.cos(b)*R*.62,Math.sin(b)*R*.62,s,.12,.12);if(i%2===0)W.bar("steel",0,0,s*.8,Math.cos(a)*R,Math.sin(a)*R,s,.14,.14);else W.bar("steel",Math.cos(a)*R*.62,Math.sin(a)*R*.62,s,Math.cos(b)*R,Math.sin(b)*R,s,.08,.08);}
    for(let i=0;i<N;i++){const a=i/N*Math.PI*2;W.bar("steel",Math.cos(a)*R,Math.sin(a)*R,-1.5,Math.cos(a)*R,Math.sin(a)*R,1.5,.16,.16);}
    F.finishPaint(W,{steel:L.paint(0xd8d3c6)},{});
    if(!BULB)BULB=new THREE.MeshBasicMaterial({color:0xffffff});
    const n=N*4*2+N*5,b=new THREE.InstancedMesh(new THREE.SphereGeometry(.16,6,4),BULB,n),m=new THREE.Matrix4(),c=new THREE.Color();let k=0;
    const put=(x,y,z,col)=>{m.makeTranslation(x,y,z);b.setMatrixAt(k,m);b.setColorAt(k++,c.setHex(col));};
    for(const s of [-1.5,1.5])for(let i=0;i<N*4;i++){const a=i/(N*4)*Math.PI*2;put(Math.cos(a)*R,Math.sin(a)*R,s,[0xff5a4a,0xffd25a,0x5ad2ff,0xfff2d8][i%4]);}
    for(let i=0;i<N;i++){const a=i/N*Math.PI*2;for(let q=1;q<=5;q++)put(Math.cos(a)*R*q/6,Math.sin(a)*R*q/6,-1.2,i%2?0xffc060:0xff7ab0);}
    b.name="wheel lights";b.computeBoundingSphere();g.add(b);A.root.add(g);
    // ---- the cars hang from the rim and stay level
    const car=new O.Frame(new THREE.Group(),0,0,0,0);car.box("body",0,-1.55,0,1.5,.75,1.9);car.box("dark",0,-1.17,0,1.34,.06,1.74);for(const s of [-1,1]){car.box("body",s*.7,-.62,0,.06,1.15,.08);car.box("dark",s*.42,-1.45,0,.34,.1,1.7);}car.cyl("body",0,-.02,0,.1,1.05,.42,8);
    const cg=F.finishPaint(car,{body:L.paint(0xffffff),dark:L.paint(0x33363a)},{}).children[0].geometry,cars=new THREE.InstancedMesh(cg,new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true}),N);
    for(let i=0;i<N;i++)cars.setColorAt(i,c.setHex([0xb03a30,0xd8a23a,0x2f7f82,0xcfc7b0][i%4]));cars.name="wheel cars";cars.castShadow=true;cars.frustumCulled=false;cars.userData.dynamic=true;A.root.add(cars);
    F.lightAt?.(A,X,5,Z-6,0);F.lightAt?.(A,X+9,4,Z-11,0);
    const w={A,X,Z,g,cars,a:0,m,q:-1};WHEELS.push(w);place(w);
  };
  function place(w){for(let i=0;i<N;i++){const a=w.a+i/N*Math.PI*2;w.m.makeTranslation(w.X+Math.cos(a)*R,CY+.4+Math.sin(a)*R,w.Z);w.cars.setMatrixAt(i,w.m);}w.cars.instanceMatrix.needsUpdate=true;}
  C.onUpdate&&C.onUpdate(41.98,dt=>{
    if(C.game.mode!=="city")return;const p=C.player&&C.player.pos;if(!p)return;
    for(const w of WHEELS){
      const d=Math.abs(p.x-w.X)+Math.abs(p.z-w.Z);if(C.city?.arena!==w.A||d>1500)continue;
      const n=Math.max(0,Math.min(1,(C.nightAmount||0)*1.6));if(Math.abs(n-w.q)>.02){w.q=n;BULB.color.setScalar(.35+.65*n);}
      w.a=(w.a+dt*.085)%(Math.PI*2);w.g.rotation.z=w.a;if(d<700||(w.skip=(w.skip|0)+1)%4===0)place(w);
    }
  });
})(window.CBZ);

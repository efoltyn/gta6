/* Marigold: a desert airstrip, planes for sale on the apron, and beyond the
   runway the field where airliners are left to stand in the dry air.

   A plane on the apron is the real machine (city/airframes.js, registered with
   city/militaryvehicles.js): board it and fly. There is a price on it. Pay the
   broker and it is yours; climb in without paying and you have stolen it, and
   the sheriff hears about it.

     F.airstrip(A, town, D)   D.strip {x, z0, z1, half}, D.apron, D.boneyard {x, z}
     F.airPlan                where the parts stand (checks read it)               */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const PLAN=F.airPlan={
    hangars:[[176,-104,24,20],[176,-70,24,20],[176,-36,24,20]],                       // middle, front (along the runway), depth
    apron:[186,238,-124,34],
    planes:[["single",206,-108,1.571,"Cessna 172 Skyhawk",140000],["single",206,-88,1.571,"Cessna 172 Skyhawk",118000],["single",206,-20,1.571,"Cessna 172 Skyhawk",96000],["bizjet",212,8,1.571,"Gulfstream G650 Jet",2400000],["single",206,-64,1.571,"Crop Duster",74000]],
    pumps:[230,-58],hut:[196,30],sock:[284,-40],
    yard:{cols:[318,366,414],rows:[-176,-128,-80,-32],half:23}};
  if(!window.THREE)return;
  const THREE=window.THREE,FIELDS=F.airfields=[],g=C.game,money=n=>"$"+String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,",");
  // an airliner nobody will fly again: a tube with a nose and a tail, wings, a fin, no engines, the glass covered over
  function hulk(k,o){
    const L=o.L,R=o.R,Y=R+1.5,seg=18;
    const prof=[[0,.02],[.02,.36],[.05,.68],[.09,.9],[.14,1],[.68,1],[.8,.86],[.9,.55],[.97,.24],[1,.1]].map(([t,r])=>new THREE.Vector2(R*r,t*L)),tube=new THREE.LatheGeometry(prof,seg);
    tube.rotateX(-Math.PI/2);tube.translate(0,Y,L/2);const p=tube.attributes.position;for(let i=0;i<p.count;i++){const t=(L/2-p.getZ(i))/L;if(t>.7)p.setY(i,p.getY(i)+(t-.7)*R*1.9);}tube.computeVertexNormals();k.put("skin",tube);
    k.box("band",0,Y+R*.18,-L*.06,R*2.03,R*.16,L*.62);for(let i=0;i<Math.round(L*.6/1.15);i++)for(const s of [-1,1])k.box("dark",s*R*1.012,Y+R*.34,L*.3-i*1.15,.03,.34,.24);
    k.box("cover",0,Y+R*.42,L*.445,R*1.15,R*.34,R*.7,0,.5);
    const slab=(pts,t,key)=>{const s=new THREE.Shape(pts.map(q=>new THREE.Vector2(q[0],q[1]))),e=new THREE.ExtrudeGeometry(s,{depth:t,bevelEnabled:false});return [e,key];};
    for(const s of [-1,1]){if(o.wing===0||(o.wing===1&&s>0))continue;const [w]=slab([[0,L*.12],[L*.44,-L*.13],[L*.44,-L*.18],[0,-L*.09]],.42,"skin");w.rotateX(Math.PI/2);if(s<0)w.scale(-1,1,1);w.rotateZ(s*.07);w.translate(s*R*.7,Y-R*.45,0);if(s<0){const ix=w.index,a=w.attributes.position;if(!ix)for(let i=0;i<a.count;i+=3){for(const at of ["position","normal","uv"]){const b=w.attributes[at],n=b.itemSize;for(let q=0;q<n;q++){const j=(i+1)*n+q,l=(i+2)*n+q,h=b.array[j];b.array[j]=b.array[l];b.array[l]=h;}}}w.computeVertexNormals();}k.put("skin",w);
      k.box("rust",s*(R+L*.11),Y-R*.95+.12,L*.03,.5,1.04,2.6);k.box("wood",s*(R+1.7),.7,-L*.02,1.1,1.4,1.1);k.box("steel",s*(R+1.7),Y*.5+.4,-L*.02,.3,Y-.6,.3);}
    if(o.fin!==0){const [f]=slab([[0,0],[L*.17,0],[L*.225,L*.16],[L*.15,L*.16]],.34,"band");f.rotateY(Math.PI/2);f.translate(-.17,Y+R*.95,-L*.27);k.put("band",f);for(const s of [-1,1])k.box("skin",s*L*.085,Y+R*.75,-L*.44,L*.17,.22,L*.075,s*.32);}
    k.box("wood",0,.7,L*.34,1.1,1.4,1.1);k.box("steel",0,Y*.5+.2,L*.34,.26,Y-.8,.26);
    if(o.cut){k.box("dark",0,Y,L*.5-.2,R*1.5,R*1.5,.1);}
    for(let i=0;i<3;i++)k.box("rust",(i-1)*3.4+1,.16,-L*.5+i*2.2-2,2.2,.3,.9,i*.8);
  }
  F.airstrip=(A,town,D)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const x0=town.x,z0=town.z,L=O.mats(),K=new O.Frame(A.root,x0,0,z0,0),S=D.strip,P=PLAN,len=S.z1-S.z0,mid=(S.z0+S.z1)/2;
    const M={paint:L.paint(0xc9c6b8),yellow:L.paint(0xc2962e),steel:L.paint(0x7b7f81),tin:L.paint(0x9a9c96),tinB:L.paint(0x7f827c),dark:L.paint(0x25272a),rust:L.paint(0x6e4028),wood:L.paint(0x6b5a44),white:L.paint(0xc8c4b6),red:L.paint(0xa33a2a),green:L.paint(0x3f5a48),conc:L.paint(0x8c867a),lamp:L.glow(0xffe6b8,1),edge:L.glow(0xfff0c8,1),blue:L.glow(0x4a7cff,1)};
    // ---- the runway: old asphalt, its numbers and its broken line, lamps down both edges
    F.ribbon(A.root,[{pts:Array.from({length:Math.round(len/6)+1},(_,i)=>[x0+S.x,z0+S.z0+i*len/Math.round(len/6)]),half:S.half},{pts:[[x0+S.x,z0-58],[x0+P.apron[1]-2,z0-58]],half:5}],"tarmac",2);
    for(let z=S.z0+44;z<S.z1-40;z+=18)K.box("paint",S.x,.078,z,.34,.012,9);
    for(const s of [-1,1]){const e=s<0?S.z0:S.z1;for(let i=-4;i<=4;i++)if(i)K.box("paint",S.x+i*1.75,.078,e-s*12,.9,.012,14);const c=(a,b,w,d)=>K.box("paint",S.x+a,.078,e-s*29+b,w,.012,d);if(s<0){c(-1.7,0,.6,6);c(.9,0,.6,6);c(2.3,-2.7,2.8,.6);c(2.3,0,2.8,.6);c(3.4,1.4,.6,2.8);c(2.3,2.7,2.8,.6);}else{c(-1.6,2.7,2.8,.6);c(-1.6,-2.7,2.8,.6);c(-2.8,0,.6,6);c(-.5,0,.6,6);c(-1.6,0,2.4,.6);c(1.8,0,.6,6);}}
    const bulbs=[];for(let z=S.z0;z<=S.z1;z+=26)for(const s of [-1,1])bulbs.push([S.x+s*(S.half+1.4),z]);for(const [x,z] of bulbs){K.cyl("yellow",x,.16,z,.05,.07,.32,6);K.box("edge",x,.36,z,.13,.12,.13);}
    for(let i=0;i<bulbs.length;i+=6)F.lightAt?.(A,x0+bulbs[i][0],4.2,z0+bulbs[i][1],0);
    // ---- the apron: lines where a plane stands, tie-downs
    F.patch(A.root,[{x:x0+(P.apron[0]+P.apron[1])/2,z:z0+(P.apron[2]+P.apron[3])/2,w:P.apron[1]-P.apron[0]+4,d:P.apron[3]-P.apron[2]+4}],"tarmac");
    for(const [t,x,z] of P.planes){K.box("yellow",x+4,.05,z,16,.012,.16);K.box("yellow",x-4,.05,z,.16,.012,5);if(t==="single")for(const s of [-1,1]){K.cyl("steel",x,.06,z+s*4.2,.12,.12,.08,8);K.rod("dark",x,.1,z+s*4.2,x,1.9,z+s*3.4,.018,4);}}
    // ---- three barrel hangars of corrugated iron, one with its doors shut
    P.hangars.forEach(([x,z,w,d],i)=>{
      const R=w/2,H=8.2,n=14,arc=[];for(let k=0;k<=n;k++){const a=Math.PI*k/n;arc.push([Math.cos(a)*R,Math.sin(a)*H]);}
      for(let k=0;k<n;k++){const a=arc[k],b=arc[k+1],l=Math.hypot(b[0]-a[0],b[1]-a[1]),r=Math.atan2(b[1]-a[1],b[0]-a[0]);
        for(let q=0;q<Math.round(l/.5);q++){const t=(q+.5)/Math.round(l/.5);K.put(q%2?"tin":"tinB",new THREE.BoxGeometry(d,.09,l/Math.round(l/.5)+(q%2?0:.02)).translate(0,q%2?.012:0,0).rotateX(r).translate(x,a[1]+(b[1]-a[1])*t,z-(a[0]+(b[0]-a[0])*t)));}}
      for(let k=0;k<5;k++)for(let q=0;q<n;q++){const a=arc[q],b=arc[q+1];K.bar("rust",x-d/2+.6+k*(d-1.2)/4,a[1]*.98,z-a[0]*.98,x-d/2+.6+k*(d-1.2)/4,b[1]*.98,z-b[0]*.98,.12,.12);}
      // the back wall, and the front: leaves run out to the sides, or shut
      const wall=(X,gap)=>{for(let q=0;q<w/.3;q++){const zz=-R+.15+q*.3,e=Math.min(R,Math.abs(zz)+.15),h=H*Math.sqrt(Math.max(.002,1-(e/R)*(e/R)))+.04;if(Math.abs(zz)<gap){if(h>6)K.box("tinB",x+X,(h+5.9)/2,z+zz,.07,h-5.9,.3);continue;}K.box((q>>1)%2?"tin":"tinB",x+X,h/2,z+zz,.07,h,.3);}};
      wall(-d/2+.1,0);wall(d/2-.1,8.2);for(const s of [-1,1])K.solid(x+d/2-.2,x+d/2+.1,z+(s<0?-R:8.2),z+(s<0?-8.2:R),0,7);      // (all three stand open to the apron: the middle one was shut, a barrel one could not enter)
      K.solid(x-d/2,x-d/2+.3,z-R,z+R,0,7);for(const s of [-1,1])K.solid(x-d/2,x+d/2,z+s*R-.5,z+s*R+.5,0,4);
      K.box("conc",x,.03,z,d,.05,w-1);K.box("white",x+d/2+.12,7.1,z,.06,.9,7.5);K.box(["red","green","yellow"][i],x+d/2+.16,7.1,z,.03,.5,6.2);
      {K.box("lamp",x,7.2,z,3,.08,.4);for(const s of [-1,1])K.box("rust",x+s*1.1,7.71,z,.03,.95,.03);F.lightAt?.(A,x0+x+2,6,z0+z,0);K.box("wood",x-d/2+1.2,.9,z-5,.9,.1,4);for(const s of [-1,1])K.box("wood",x-d/2+1.2,.45,z-5+s*1.8,.7,.9,.1);K.box("red",x-d/2+1.1,.6,z+4,.8,1.2,1.6);for(let k=0;k<3;k++)K.cyl("rust",x-d/2+1.4+k*.7,.45,z+7,.29,.29,.88,12);K.cyl("dark",x-4,.35,z+6.4,.55,.55,.3,14);}
    });
    // ---- the hut with a glass top, the fuel, the sock, a cable drum table
    { const [x,z]=P.hut;F.hut(K,{x,z,w:6,d:5,h:3,face:"x+",at:-1,dw:1,dh:2.1,wall:"white",leaf:"wood",iron:"dark",floor:"dark",windows:[["front",1.2,1.6,1.2,2.2]]});K.box("wood",x,3.1,z,6.6,.2,5.6);K.box("white",x,3.48,z,3.4,.56,3.4);
      for(const dx of [-1.62,0,1.62])for(const dz of [-1.62,0,1.62])if(dx||dz)K.box("dark",x+dx,4.39,z+dz,.12,1.26,.12);
      K.box("dark",x+.76,3.95,z,.4,.38,1.4);K.box("wood",x,5.1,z,4.2,.18,4.2);K.cyl("steel",x-1.2,6.8,z,.04,.05,3.4,6);K.box("lamp",x+3.1,2.7,z-1,.1,.14,.7);F.lightAt?.(A,x0+x+4,3,z0+z-1,0);}
    { const [x,z]=P.pumps;K.cyl("white",x,1.5,z,1.05,1.05,4.4,18,Math.PI/2);for(const s of [-1,1])K.box("conc",x,.3,z+s*1.4,1.8,.6,.4);K.box("red",x-1.5,.8,z+2.8,.6,1.6,.5);K.box("red",x,1.6,z+2.22,1.2,.4,.02);K.solid(x-1.1,x+1.1,z-2.3,z+2.3,0,2.7);
      const list=C.fuelTanks||(C.fuelTanks=[]);if(!list.some(t=>t.A===A&&t.kind==="avgas"))list.push({A,x:x0+x,y:0,z:z0+z,r:1.3,h:2.8,hp:60,scale:.9,leak:true,kind:"avgas",blow(){}}); }
    F.finishPaint(K,M,{lamp:false,edge:false});
    if(C.airfieldParts&&C.airfieldParts.windsock)try{C.airfieldParts.windsock(A.root,x0+P.sock[0],z0+P.sock[1],.7,A.root);}catch(e){}
    // ---- the boneyard: three kinds of wreck, one draw each
    const pal=[[0xb9b6aa,0x7a3b2c],[0xa9aca8,0x35506a],[0xb5ad98,0x6a7a4a]],kinds=[{L:38,R:1.95},{L:33,R:1.85,wing:1},{L:27,R:1.95,wing:0,fin:0,cut:1}],m=new THREE.Matrix4(),spots=[];
    P.yard.cols.forEach((x,i)=>P.yard.rows.forEach((z,j)=>spots.push([x,z,(i*2+j*3+(j>1?1:0))%3,i,j])));
    kinds.forEach((o,k)=>{
      const at=spots.filter(s=>s[2]===k);if(!at.length)return;const q=new O.Frame(new THREE.Group(),0,0,0,0);hulk(q,o);
      const geo=F.finishPaint(q,{skin:L.paint(pal[k][0]),band:L.paint(pal[k][1]),dark:M.dark,cover:M.white,rust:M.rust,wood:M.wood,steel:M.steel},{}).children[0].geometry,mesh=new THREE.InstancedMesh(geo,F.vcMat?F.vcMat(true):(F._vcMatDS||(F._vcMatDS=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide}))),at.length);
      at.forEach(([x,z,,i,j],n)=>{const r=(i%2?Math.PI:0)+((C.hash01?C.hash01(x,z,0x91):.5)-.5)*.34+Math.PI/2*.18;mesh.setMatrixAt(n,m.makeRotationY(r).setPosition(x0+x,0,z0+z));const c=Math.abs(Math.sin(r)),w=o.L*.5*c+2.2,d=o.L*.5*Math.abs(Math.cos(r))+1;for(let t=-3;t<=3;t++){const px=x+Math.sin(r)*o.L*.14*t,pz=z+Math.cos(r)*o.L*.14*t;C.colliders&&C.colliders.push({minX:x0+px-2.1,maxX:x0+px+2.1,minZ:z0+pz-2.1,maxZ:z0+pz+2.1,y0:1.2,y1:5.4});}});
      mesh.name="boneyard "+k;mesh.castShadow=C.deviceClass!=="phone";mesh.receiveShadow=true;mesh.computeBoundingSphere();A.root.add(mesh);
    });
    if(C.markCollidersDirty)C.markCollidersDirty();
    FIELDS.push({A,town,planes:P.planes.map(([type,x,z,face,name,price])=>({type,x:x0+x,z:z0+z,face,name,price,rec:null,sold:false})),broker:[x0+P.hut[0]+4.4,z0+P.hut[1]-1]});
  };
  // the planes: made when you come near, once a world
  const funds=()=>(g.cash||0)+(g.cityBank||0);
  F.buyPlane=q=>{
    if(!q||!q.rec||q.sold||q.rec.taken||funds()<q.price)return false;
    const c=Math.min(g.cash||0,q.price);g.cash=(g.cash||0)-c;if(q.price>c)g.cityBank=(g.cityBank||0)-(q.price-c);
    q.sold=true;q.rec.hot=false;q.rec.owned=true;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();if(C.city&&C.city.note)C.city.note("The "+q.name+" is yours for "+money(q.price)+". The keys are in the door.",4.5);if(C.cityWorldCommit)C.cityWorldCommit();return true;
  };
  let wired=false,t=0;
  C.onUpdate&&C.onUpdate(41.96,dt=>{
    if(!FIELDS.length||g.mode!=="city"||(t-=dt)>0)return;t=1;
    const p=C.player&&C.player.pos,A=C.city&&C.city.arena,I=C.interactions;if(!p||!A)return;
    for(const f of FIELDS)if(f.A===A)for(const q of f.planes)if(!q.rec&&!q.failed&&C.citySpawnMilitaryUnit&&C.airframes&&(d=>d<(C.sight?C.sight().far:340)+70&&(q.tried||(q.tried=1,d<250)||!C.sightMayStand||C.sightMayStand(q.x,q.z,6)))(Math.hypot(p.x-q.x,p.z-q.z))){
      try{q.rec=C.citySpawnMilitaryUnit(null,q.x,q.z,q.face,{civilAirframe:q.type,name:q.name,hot:true,y:0});}catch(e){console.error("[marigold]",e);}
      if(!q.rec){q.failed=true;continue;}
      const d=q.rec.aircraftDims||{length:8.3,fuselage:1.2,height:2.7},s=Math.abs(Math.sin(q.face))>.7,a=(d.length||8)*.42,b=(d.fuselage||1.2)*.6,col={minX:q.x-(s?a:b),maxX:q.x+(s?a:b),minZ:q.z-(s?b:a),maxZ:q.z+(s?b:a),y0:.2,y1:Math.min(3.2,(d.height||2.7)*.8),ref:null,veh:q.rec.group};
      q.rec.collider=col;q.rec.colliderW=b*2;q.rec.colliderL=a*2;if(C.colliderAdd)C.colliderAdd(col);else if(C.colliders){C.colliders.push(col);if(C.markCollidersDirty)C.markCollidersDirty();}
    }
    if(!wired&&I&&I.registerFixtures){wired=true;I.registerFixtures({id:"planesale",kind:"planesale",prio:7,thumb:true,near:6,
      list:(ctx,px,pz)=>{const o=[];for(const f of FIELDS)for(const q of f.planes)if(q.rec&&!q.sold&&!q.rec.taken&&!q.rec.destroyed&&Math.hypot(px-q.x,pz-q.z)<9&&Math.hypot(q.rec.pos.x-q.x,q.rec.pos.z-q.z)<3)o.push({q,x:q.x,y:0,z:q.z});return o.length?o:null;},
      reach:()=>7.5,dot:()=>-1,name:r=>r.q.name+", "+money(r.q.price),verbs:[{id:"plane-buy",prio:6,label:r=>"Buy "+money(r.q.price),canShow:r=>funds()>=r.q.price,onSelect:r=>F.buyPlane(r.q)}]});}
  });
})(window.CBZ);

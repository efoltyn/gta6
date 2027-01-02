/* THE TWO FORTS FROM AFAR, Fort Brandt and Fort Adar, AND THE AIRPORTS (airports.js F.farPlans: the same few words).

   Eli, in a plane: "I never want to see shit spawn in view." A fort is built when one comes near (core/citystream.js) and drawn
   inside the ring of core/farcull.js: on a phone its ground, half a kilometre square, came at 2040 m and its houses at 1770 to
   1500, in front of whoever flew at it. (The sixteen towns' own bases have no such ring: town_bases.js.)

   So each has a second form, one mesh, there from the start and seen for as far as the land is. It is drawn from the same plan
   the real one is raised from (world/basekit.js basePlan): the painted ground, hangars, shelters, sheds, houses, tanks, bunkers,
   the tower, the berm. What stands is a hand smaller than the real thing, so the real one closes over it when it comes, and the
   ground is pushed back in depth between the land and the real ground. There is no moment at which one is changed for the other.
   It goes when one is near enough to look in at a hangar door, and only if the real one stands.
   LOAD: after places.js and fort_adar.js.                                                                                       */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F)return;
  const NEAR=320,forts=()=>{const L=[],a=F.adar,b=C.fortPlanBase;
    if(b&&b.plan&&F.reserved)L.push({id:"brandt",X:-3160,Z:-2350,P:b.plan,light:true,at:b.center});
    if(a&&a.plan)L.push({id:"adar",X:a.center.x,Z:a.center.z,P:a.plan,dirt:0xb39768,berm:7});
    for(const f of L)if(f.at){f.X=f.at.x;f.Z=f.at.z;}return L.concat(F.farPlans||[]);};
  // the paint of the real ones, as the lights get it (basekit.js SURF, and what its walls and roofs come to over their whole face)
  const G={grass:0x5e6b3a,runway:0x383b3e,taxi:0x37393b,road:0x3f4245,apron:0x8d8a82,hardstand:0x868377,lot:0x404346,gravel:0x857c69,track:0x7b705a,concrete:0x9a978e,mark:0xc9cac4},ORDER=["track","gravel","grass","concrete","lot","hardstand","road","apron","taxi","runway","mark"];
  const DARK=0x33373a,MOUTH=0x565a5b;                                       // (in the shade of an open front; a hangar's is lit from within)

  function shape(f){
    const pos=[],nor=[],col=[],P=f.P,c=new THREE.Color();
    const lit=v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);      // (a ground whose paint is read as light: city/island_military.js srgb)
    const face=(p,hex,light)=>{c.setHex(hex);if(light)c.setRGB(lit(c.r),lit(c.g),lit(c.b));const [a,b,d]=p,ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2],nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,l=Math.hypot(nx,ny,nz)||1;
      for(let i=1;i+1<p.length;i++)for(const q of [p[0],p[i],p[i+1]]){pos.push(q[0],q[1],q[2]);nor.push(nx/l,ny/l,nz/l);col.push(c.r,c.g,c.b);}};
    /* a body of one section from end to end: `line` goes over it from its left foot to its right one, [across, up], and it is `long`
       deep about (x, z), turned by yaw. Colours: what lies, what stands, the end that looks to its front, and the left and right side */
    const body=(x,z,yaw,line,long,roof,wall,front,right)=>{
      const s=Math.sin(yaw||0),k=Math.cos(yaw||0),at=(u,y,v)=>[x+u*k+v*s,y,z-u*s+v*k],h=long/2,A=line.map(q=>at(q[0],q[1],h)),B=line.map(q=>at(q[0],q[1],-h));
      for(let i=0;i+1<line.length;i++){const flat=Math.abs(line[i+1][0]-line[i][0])>Math.abs(line[i+1][1]-line[i][1])*.7;face([A[i],A[i+1],B[i+1],B[i]],flat?roof:i&&right!=null&&line[i][0]>0?right:wall);}
      face(A.slice().reverse(),front==null?wall:front);face(B,wall);};
    const box=(x,z,yaw,w,d,y0,y1,roof,wall,front)=>body(x,z,yaw,[[-w/2,y0],[-w/2,y1],[w/2,y1],[w/2,y0]],d,roof,wall,front);
    // eight sides about a middle, [how wide from it to a side, how high] from one to the next; and four sides that lean out
    const turned=(x,z,yaw,L,hex)=>{for(let i=0;i+1<L.length;i++)for(let k=0;k<8;k++){const at=(q,j)=>{const a=(k+j)*Math.PI/4+Math.PI/8-(yaw||0),r=q[0]/Math.cos(Math.PI/8);return[x+Math.cos(a)*r,q[1],z+Math.sin(a)*r];};face([at(L[i],1),at(L[i],0),at(L[i+1],0),at(L[i+1],1)],hex);}};
    const cup=(x,z,yaw,w0,y0,w1,y1,hex)=>{const s=Math.sin(yaw||0),c=Math.cos(yaw||0),at=(u,v,y)=>[x+u*c+v*s,y,z-u*s+v*c],E=[[-1,1],[1,1],[1,-1],[-1,-1]];for(let k=0;k<4;k++){const a=E[k],b=E[(k+1)%4];face([at(a[0]*w0/2,a[1]*w0/2,y0),at(b[0]*w0/2,b[1]*w0/2,y0),at(b[0]*w1/2,b[1]*w1/2,y1),at(a[0]*w1/2,a[1]*w1/2,y1)],hex);}};
    const vault=(w,h,foot,n)=>{const L=[];if(foot)L.push([-w/2,0]);for(let i=0;i<=n;i++){const a=Math.PI*(1-i/n);L.push([Math.cos(a)*w/2,(foot||0)+Math.sin(a)*h]);}if(foot)L.push([w/2,0]);return L;};
    const mound=(w,top,h)=>[[-w/2,0],[-top/2,h],[top/2,h],[w/2,0]];

    /* THE GROUND IS ONE LAYER: cut along every edge there is, each field the colour of what was painted last. An airport
       (no `dirt`) lies on the land as it is: only its paving is drawn. */
    const rects=f.dirt==null?[]:[{x0:-P.hx+6,z0:P.taxiway.z+9,x1:P.hx-6,z1:P.hz-6,kind:"grass"},{x0:-P.hx+52,z0:-P.hz+6,x1:P.hx-6,z1:-7,kind:"grass"}];
    for(const k of ORDER)for(const p of P.pave)if(p.kind===k)rects.push(p);
    const clip=(v,m)=>Math.max(-m,Math.min(m,v)),cut=(m,a,b)=>[...new Set([-m,m,...rects.flatMap(r=>[clip(r[a],m),clip(r[b],m)])])].sort((p,q)=>p-q),xs=cut(P.hx,"x0","x1"),zs=cut(P.hz,"z0","z1");
    let runs=[];
    for(let j=0;j+1<zs.length;j++){
      const z=(zs[j]+zs[j+1])/2,row=[];
      for(let i=0;i+1<xs.length;i++){const x=(xs[i]+xs[i+1])/2;let k=f.dirt;for(const r of rects)if(x>r.x0&&x<r.x1&&z>r.z0&&z<r.z1)k=f.dirt==null&&r.kind==="grass"?null:r.tone?parseInt(r.tone.slice(1),16):G[r.kind]==null?G.concrete:G[r.kind];if(k==null)continue;const e=row[row.length-1];if(e&&e.k===k&&e.x1===xs[i])e.x1=xs[i+1];else row.push({x0:xs[i],x1:xs[i+1],z0:zs[j],z1:zs[j+1],k});}
      // (a field that goes on below in the same width is one)
      for(const r of row){const e=runs.find(q=>q.z1===r.z0&&q.k===r.k&&q.x0===r.x0&&q.x1===r.x1);if(e)e.z1=r.z1;else runs.push(r);}
    }
    for(const r of runs)face([[r.x0,-.004,r.z0],[r.x0,-.004,r.z1],[r.x1,-.004,r.z1],[r.x1,-.004,r.z0]],r.k,f.light);
    const flat=pos.length/9;

    const K={
      terminal:b=>{const L=[[-b.d/2,0]];for(let i=0;i<=8;i++){const t=i/8;L.push([-b.d/2+b.d*t,9.3+2.9*Math.sin(Math.PI*t)]);}L.push([b.d/2,0]);body(b.x,b.z,-Math.PI/2,L,b.w,0x5c6268,0x6b7780,0x848078);},
      hangarside:b=>body(b.x,b.z,Math.PI,vault(b.w-1.4,b.h*.45,b.h*.55,8),b.d-1.6,0x777d84,0x7b8178,MOUTH),
      flat:b=>box(b.x,b.z,0,b.w-1,b.d-1,0,b.h,0x6c6d6c,0x7d858c),
      hangar:b=>body(b.x,b.z,b.yaw,vault(b.w-1.4,6.6,7.9,8),b.d-1.6,0x777d84,0x7b8178,MOUTH),
      has:b=>body(b.x,b.z,b.yaw,vault((b.inner||b.w-6)+1,9.3,0,8),b.d-1,0x7d7a72,0x807d74,MOUTH),
      // (city/airport_kit.js P.tower as the field and the fort raise it: the house at its foot, the eight-sided shaft, the drum that widens under the cab, glass that leans out, the roof over it)
      tower:b=>{const h=b.h||24,y=b.yaw,C=0x8b8b83,D=0x4b4f52;box(b.x,b.z,y,11.7,9.7,0,7,D,C);box(b.x,b.z,y,12,10,7,7.3,D,D);
        turned(b.x,b.z,y,[[4.5,7.3],[4.4,7.8],[3.2,8.8],[3,h-3.4]],C);turned(b.x,b.z,y,[[3,h-3.4],[3.7,h-.45]],C);box(b.x,b.z,y,8.9,8.9,h-.4,h+.9,C,C);
        cup(b.x,b.z,y,8.6,h+.9,9.8,h+3.4,0x4d5557);box(b.x,b.z,y,11.6,11.6,h+3.4,h+3.95,0x6d706e,D);box(b.x,b.z,y,2.6,2.6,h+3.95,h+5,0x9a9d9c,0x9a9d9c);},
      fuelfarm:b=>{const r=(b.r||6)-.3,h=(b.h||9)-.2;for(const t of b.tanks||[]){box(b.x+t[0],b.z+t[1],0,r*1.94,r*.8,0,h,0xc0c2bb,0xafb2aa);box(b.x+t[0],b.z+t[1],Math.PI/4,r*1.94,r*.8,0,h,0xc0c2bb,0xafb2aa);box(b.x+t[0],b.z+t[1],Math.PI/2,r*1.94,r*.8,0,h,0xc0c2bb,0xafb2aa);box(b.x+t[0],b.z+t[1],-Math.PI/4,r*1.94,r*.8,0,h,0xc0c2bb,0xafb2aa);}},
      building:b=>box(b.x,b.z,b.yaw,b.w-.9,b.d-.9,0,3.1*(b.storeys||1)+.2,0x464746,b.id==="hq"?0x474940:0x4d5046),
      firestation:b=>box(b.x,b.z,b.yaw,b.w-1.2,b.d-1.2,0,5,0x6c6d6c,0x8d8780),
      guardhouse:b=>box(b.x,b.z,b.yaw,b.w-.8,b.d-.8,0,3.2,0x272822,0x343b32),
      gatecanopy:b=>box(b.x,b.z,b.yaw,b.w-.8,b.d-.8,(b.h||5.6)-.2,(b.h||5.6)+.2,0x3d4437,0x5d5942),
      watchtower:b=>box(b.x,b.z,b.yaw,2.4,2.4,5.6,7.6,0x434a33,0x444b33),
      shed:b=>{const H=(b.h||7)-.3,h=b.d/2-.6,t=Math.tan(.22);body(b.x,b.z,(b.yaw||0)-Math.PI/2,[[-h,0],[-h,H],[0,H+h*t],[h,H],[h,0]],b.w-1,0x7b838b,0x6d7467,null,DARK);},
      igloo:b=>body(b.x,b.z,b.yaw,vault(b.w-.9,4.8,0,6),b.d-2.4,0x565f3b,0x6a6b5b),
      earthwall:b=>{const l=b.d>=b.w;body(b.x,b.z,l?0:Math.PI/2,mound((l?b.w:b.d)-.7,.8,(b.h||3.6)-.3),Math.max(b.w,b.d)-4,0x5b6438,0x5b6438);},
      range:b=>body(b.x,b.z-b.d/2+6,Math.PI/2,mound(11.2,2.4,5.6),b.w-.6,0x6a5a3e,0x6a5a3e),
    };
    for(const b of P.build)if(K[b.kind])K[b.kind](b);
    for(const q of P.boxes||[])box(q.x,q.z,0,5.6,2,0,2.59*q.up-.3,0x5a5c4c,0x5a5c4c);
    if(f.berm){const o=f.berm,x=P.hx+o,z=P.hz+o,B=(x0,z0,x1,z1)=>body((x0+x1)/2,(z0+z1)/2,x0===x1?0:Math.PI/2,mound(6.4,.7,1.9),Math.hypot(x1-x0,z1-z0),0xb79a6c,0xb79a6c);B(-x,-z,x,-z);B(-x,z,x,z);B(-x,-z,-x,z);B(x,-z,x,-17);B(x,17,x,z);}
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(nor,3));g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));g.userData.flat=flat;g.computeBoundingSphere();return g;
  }

  let MAT=null,L=[];
  F.farBases=A=>{
    if(!window.THREE)return[];
    if(!MAT){MAT=new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:.5,polygonOffsetUnits:4});MAT.name="far-bases";if(C.terrainFogScale)C.terrainFogScale(MAT,.10);if(F.valleyHaze)F.valleyHaze(MAT);}      // (the land is pushed back by 1 and 8: land.js landSkin)
    L=forts().map(f=>{const m=new THREE.Mesh(shape(f),MAT);m.name="far base, "+f.id;m.position.set(f.X,0,f.Z);m.rotation.y=f.yaw||0;m.receiveShadow=false;m.castShadow=false;m.userData.terrain=true;m.raycast=CBZ.noRay;m.matrixAutoUpdate=false;m.updateMatrix();A.root.add(m);return{m,f,A};});
    return L;
  };
  // the real one says itself when it is whole (C.fortsWhole: fort_adar.js, city/island_military.js), and stands if it hangs in this world
  const whole=q=>{let o=C.fortsWhole&&C.fortsWhole[q.f.id];while(o&&o!==q.A.root)o=o.parent;return!!o;};
  let n=0;
  C.onAlways?.(91.9,()=>{
    if(!L.length||n++%6||!C.camera)return;const e=C.camera.position,V=C.sight?C.sight():null,most=!V||V.airborne?1e9:Math.max(1400,V.horizon+180);
    for(const q of L){
      const f=q.f,dx=Math.max(0,Math.abs(e.x-f.X)-(f.ex||f.P.hx)),dz=Math.max(0,Math.abs(e.z-f.Z)-(f.ez||f.P.hz)),flat=Math.hypot(dx,dz),d=Math.hypot(flat,e.y);
      const on=flat<most&&(d>(q.on===false?NEAR+25:NEAR)||!whole(q));q.on=on;q.m.visible=on;
    }
  });
  F.farBaseState=()=>L.map(q=>({id:q.f.id,shown:q.m.visible,whole:whole(q),triangles:q.m.geometry.attributes.position.count/3}));
})(window.CBZ);

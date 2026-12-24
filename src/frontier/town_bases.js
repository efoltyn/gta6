/* EVERY TOWN ITS OWN ARMY, EVERY ARMY ITS OWN GROUND.

   Eli: "each city should be a mini country with its own small mil base ... which can get expanded". Beside each of the
   sixteen towns, on its road and across none, lies a plot: a post, a camp or a base with a runway (base_shapes.js). How
   big it is follows from the money that is in it (realm.js size), what stands on it from what the town's army has
   (city/polwar.js militaryOf), and what lies in ruins from what fell on it.

   ONE BUFFER FOR ALL. No base is built and none is thrown away: three meshes with a corner list each, 1.7 MB of graphics
   memory for the sixteen, drawn where they stand for as far as one can see (core/sight.js). Nothing comes into view and
   nothing is there twice. A structure one can lose is a bit in two numbers.
     near the eye  the whole mesh; past 380 m without what is thinner than a hand, past 1,100 without wheels, posts and boxes
     flat things   ground, tar and paint are drawn a little nearer to the eye than what they lie on, by as much as the depth
                   buffer can tell apart at that distance: no two surfaces fight for a point, not from the road and not from
                   five thousand feet
   THE GROUND is kept free and level from the first (F.reserved, before world.js makes it), as large as the base can get.
   CLOSE BY the machines are real ones, for whoever gets that far (city/militaryvehicles.js): the drawn one goes in the step
   the real one stands. The men are the battle core's (city/army.js), as many as the town has.

     F.bases[i]   { i, x, z, gate: { x, z }, size, here, hurt, plot, state() }
     F.baseAt(x, z) -> i or -1        F.baseStart[i] the size it begins with
     F.baseShapes stats: CBZ.baseStats()
   LOAD: after places.js and base_shapes.js, before the ground is made                                                        */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.reserved||!F.places||!C.baseShapes)return;
  const THREE=window.THREE,S=C.baseShapes,abs=Math.abs,max=Math.max,min=Math.min,hyp=Math.hypot,MOD=["post","camp","field"],FINE=380,AIR=1100;
  // middle, half size, the way along the road from the houses' end (u), the way in from the road (v): found once on the whole plan, clear of
  // every lot, motel, plot, wood row, ski run, well and road (128 x 104 where there is no room for more)
  const PLOT=[[104,-214,0,1,1,0],[2504,-1154,0,-1,1,0],[104,-2422,0,1,1,0],[-2504,-202,0,1,-1,0],[-366,2004,-1,0,0,1],[4621,1822,-1,0,0,-1,1],[-2504,-3314,0,-1,-1,0],[2022,2004,-1,0,0,1],[2504,-2450,0,1,1,0],[625,-2978,-1,0,0,-1,1],[2022,496,-1,0,0,-1],[786,1796,-1,0,0,-1],[-2296,1538,0,-1,1,0],[-1974,704,1,0,0,1],[-510,496,-1,0,0,-1],[-822,-3004,1,0,0,-1],[6390,-1172,1,0,0,-1,1]];
  F.baseStart=[2,2,1,1,2,2,1,3,1,2,2,1,3,1,2,1,2];
  const small=i=>!!PLOT[i][6],B=F.bases=F.places.map((p,i)=>{const q=PLOT[i];if(!q)return null;const [x,z,ux,uz,vx,vz,s]=q,L=s?64:225,D=s?52:78,cx=x-ux*L-vx*D,cz=z-uz*L-vz*D;
    // local (a, b) -> the world; mirrored when the plot is left-handed
    const at=(a,b)=>({x:cx+ux*a+vx*b,z:cz+uz*a+vz*b}),g=at(28,-20);
    return{i,x,z,cx,cz,ux,uz,vx,vz,at,mirror:ux*vz-uz*vx<0,plot:{hx:abs(ux)*L+abs(vx)*D,hz:abs(uz)*L+abs(vz)*D},gate:g,most:s?2:3,size:0,here:[0,0,0],hurt:[0,0,0],hp:[{},{},{}],gone:[0,0,0],goneDay:0,cols:null,recs:[],day:-1};});
  for(const b of B)if(b)F.reserved.push({id:"base-"+b.i,kind:"base",name:F.places[b.i][0]+", the army's ground",x:b.x,z:b.z,r:hyp(b.plot.hx,b.plot.hz),hx:b.plot.hx,hz:b.plot.hz,flat:1});
  F.baseAt=(x,z)=>{for(const b of B)if(b&&abs(x-b.x)<b.plot.hx+3&&abs(z-b.z)<b.plot.hz+3)return b.i;return-1;};
  const idOf=i=>F.realm&&F.realm.id?F.realm.id(i):i?F.townId?F.townId(i):"frontier"+i:"republic",mil=i=>C.polwar&&C.polwar.militaryOf?C.polwar.militaryOf(idOf(i)):null,over=i=>{const r=F.realm&&F.realm.of?F.realm.of(i):null;return r&&r.over!=null?r.over:i;};
  const you=()=>C.player&&C.player.pos&&!C.player.dead?C.player.pos:null,today=()=>C.worldDay?C.worldDay():0,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}};

  // ---- what stands there -----------------------------------------------------------------------------------------------------
  const bit=(...n)=>n.reduce((s,k)=>s+Math.pow(2,k),0);
  function sizeOf(i){if(!i)return F.baseStart[0];      // (Juniper's army is Fort Brandt; by the town it has a camp for the President's guard)
    const n=F.realm&&F.realm.size?safe(()=>F.realm.size(i,"base"),null):null;return min(B[i].most,n==null?F.baseStart[i]:n);}
  // the drawn machines answer to the book: no soldiers no lorry, no aeroplanes nothing on the apron
  function book(b){
    const m=mil(b.i)||{soldiers:60,planes:0,missiles:0},n=b.size,s=m.soldiers||0,p=m.planes||0,q=m.missiles||0;
    const post=n<1?0:bit(0,1,2,3,6,7,8,9,10,11,12)+(n<2?bit(4,5):0)+(s>12?bit(16):0)+(s>25?bit(17):0);
    const camp=n<2?0:bit(0,1,5,6,7,8,9,10,11,12)+(n<3?bit(2,3,4):0)+(s>45?bit(20):0)+(s>60?bit(19):0)+(s>80?bit(17):0)+(s>110?bit(18):0)+(p>0?bit(16):0);
    const field=n<3?0:bit(0,1,2,3,4,5,6,7,8,9,10,11,12,13,14)+(p>1?bit(16):0)+(p>2?bit(17):0)+(p>4?bit(18):0)+(q>0?bit(19,22):0)+(q>3?bit(20,23):0)+(q>7?bit(21,24):0);
    return[post,camp,field];
  }
  const has=(mask,k)=>Math.floor(mask/Math.pow(2,k))%2===1,off=(mask,k)=>has(mask,k)?mask-Math.pow(2,k):mask,on=(mask,k)=>has(mask,k)?mask:mask+Math.pow(2,k);
  function lay(b){
    const n=sizeOf(b.i),was=b.size;b.size=n;const k=book(b);let same=was===n;for(let m=0;m<3;m++){let v=k[m];for(let j=16;j<25;j++)if(has(b.gone[m],j)||b.recs.some(r=>r.r&&r.m===m&&r.j===j))v=off(v,j);if(v!==b.here[m]){b.here[m]=v;same=false;}}
    if(!same){dirty=true;if(b.cols){solidOff(b);solidOn(b);}}return !same;
  }

  // ---- the three meshes -------------------------------------------------------------------------------------------------------
  let dirty=true,MAT=null,DEP=null,ROOT=null;const POOL=[],LIT={value:0};
  const VERT="attribute float aBit;attribute float aLay;attribute vec2 aSt;attribute vec4 aCol;varying vec4 vCol;varying vec3 vAt;\n",
    BODY="#include <begin_vertex>\nfloat hr=mod(floor(aSt.x/aBit),2.),hu=mod(floor(aSt.y/aBit),2.);float rk=fract(sin(dot(floor(position.xz*.8),vec2(12.9898,78.233)))*43758.5453);\n"
      // in ruins: a heap of what it was, black from the fire
      +"if(hu>.5&&aLay<.5)transformed.y=transformed.y*.11+rk*.42*step(.15,position.y);if(hr<.5)transformed=vec3(0.,-60.,0.);\n";
  function material(){
    if(MAT)return MAT;MAT=new THREE.MeshLambertMaterial({name:"town-bases"});MAT.userData.cbzInstanceBounded=true;
    MAT.onBeforeCompile=s=>{s.uniforms.uLit=LIT;
      s.vertexShader=VERT+s.vertexShader.replace("#include <begin_vertex>",BODY+"float kd=hu>.5&&aLay<.5?.34+.2*rk:1.;vCol=vec4(aCol.rgb*kd,hu>.5?0.:aCol.a);vAt=(instanceMatrix*vec4(transformed,1.)).xyz;\n")
        .replace("#include <project_vertex>","#include <project_vertex>\ngl_Position=projectionMatrix*vec4(mvPosition.xyz*(1.-aLay*(.0002-2.5e-7*mvPosition.z)),1.);\n");      // (a buffer of 24 bits tells z*z*8e-8 m apart from the air: the step is three of those, and no more, or the ground would cover the foot of what stands on it)
      // grain: gravel, boards and tin are not one colour close by, and are from down the road
      s.fragmentShader="uniform float uLit;varying vec4 vCol;varying vec3 vAt;\nfloat bh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float bn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bh(i),bh(i+vec2(1.,0.)),f.x),mix(bh(i+vec2(0.,1.)),bh(i+vec2(1.,1.)),f.x),f.y);}\n"
        +s.fragmentShader.replace("#include <color_fragment>","float bd=length(vViewPosition);vec2 bq=vec2(vAt.x+vAt.y*.7,vAt.z-vAt.y*.6);float bg=mix(bn(bq*9.)*.6+bn(bq*1.3)*.4,.5,smoothstep(25.,90.,bd));diffuseColor.rgb=vCol.rgb*(.84+.32*bg);")
        .replace("#include <emissivemap_fragment>","#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.82,.5)*vCol.a*(.03+.95*uLit);");};       // (vViewPosition is lambert's own)
    MAT.customProgramCacheKey=()=>"town-bases-1";
    DEP=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});DEP.onBeforeCompile=s=>{s.vertexShader="attribute float aBit;attribute float aLay;attribute vec2 aSt;\n"+s.vertexShader.replace("#include <begin_vertex>",BODY);};DEP.customProgramCacheKey=()=>"town-bases-d1";return MAT;
  }
  const GEO=[];
  function geometry(m){
    if(GEO[m])return GEO[m];const o=S[MOD[m]],n=o.P.length/3,K=new Uint8Array(n*4),c=new THREE.Color();
    // display paint to light, the way the ground beside it goes (textures_surface.js groundLinear); what stands up a little lighter than what lies
    for(let i=0;i<n;i++){c.setRGB(o.K[i*4]/255,o.K[i*4+1]/255,o.K[i*4+2]/255);const q=C.groundLinear?C.groundLinear(c,c):c,k=o.L[i]?1:1.22;K[i*4]=min(255,q.r*255*k);K[i*4+1]=min(255,q.g*255*k);K[i*4+2]=min(255,q.b*255*k);K[i*4+3]=o.K[i*4+3];}
    const A={position:new THREE.BufferAttribute(new Float32Array(o.P),3),normal:new THREE.BufferAttribute(new Int8Array(o.N),4,true),aCol:new THREE.BufferAttribute(K,4,true),aBit:new THREE.BufferAttribute(new Float32Array(o.B),1),aLay:new THREE.BufferAttribute(new Uint8Array(o.L),1)},ix=L=>new THREE.BufferAttribute(new Uint16Array(L),1);
    const N=new Int8Array(n*3);for(let i=0;i<n;i++)for(let j=0;j<3;j++)N[i*3+j]=o.N[i*4+j];A.normal=new THREE.BufferAttribute(N,3,true);
    const [w,d]=S.size[MOD[m]];return GEO[m]={A,near:ix(o.near),far:ix(o.far),air:ix(o.air),r:hyp(w,d)/2,mid:[w/2,d/2],parts:o.parts,solids:o.solids,tris:[o.near.length/3,o.far.length/3,o.air.length/3]};
  }
  // one pool for each module, near, far and from the air, right-handed and mirrored: eighteen at most, two or three of them drawn
  function pool(m,far,mir){
    const k=m*6+far*2+mir;if(POOL[k]&&POOL[k].parent===ROOT)return POOL[k];const G=geometry(m),g=new THREE.BufferGeometry();for(const a in G.A)g.setAttribute(a,G.A[a]);g.setIndex([G.near,G.far,G.air][far]);const st=new THREE.InstancedBufferAttribute(new Float32Array(32),2);st.setUsage(THREE.DynamicDrawUsage);g.setAttribute("aSt",st);
    g.boundingSphere=new THREE.Sphere(new THREE.Vector3(G.mid[0],4,G.mid[1]),G.r+20);g.boundingBox=new THREE.Box3(new THREE.Vector3(-12,0,-17),new THREE.Vector3(G.mid[0]*2,24,G.mid[1]*2));
    const M=new THREE.InstancedMesh(g,material(),16);M.name="town bases, "+MOD[m]+["",", far",", from the air"][far]+(mir?", mirrored":"");M.instanceMatrix.setUsage(THREE.DynamicDrawUsage);M.frustumCulled=false;M.matrixAutoUpdate=false;M.userData.dynamic=true;M.userData.keepFar=true;M.count=0;M.visible=false;M.raycast=()=>{};M.receiveShadow=!far;M.castShadow=!far&&C.deviceClass!=="phone";M.customDepthMaterial=DEP;
    if(mir){M.matrix.makeScale(-1,1,1);}M.matrixWorld.copy(M.matrix);ROOT.add(M);POOL[k]=M;return M;
  }
  const pv=THREE&&THREE.Matrix4?new THREE.Matrix4():null;let shown=0,was="";const LIST=Array.from({length:18},()=>[]);
  function draw(){
    const A=C.city&&C.city.arena;if(!A||!A.root||!C.camera||!C.game||C.game.mode!=="city")return;if(ROOT!==A.root){ROOT=A.root;POOL.length=0;dirty=true;}
    const V=C.sight?C.sight():{x:C.camera.position.x,y:C.camera.position.y,z:C.camera.position.z,far:900},cam=C.camera;pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);const e=pv.elements,sx=abs(cam.projectionMatrix.elements[0]),sy=abs(cam.projectionMatrix.elements[5]);LIT.value=max(0,min(1,C.litAmount||0));
    for(const l of LIST)l.length=0;let now="";
    for(const b of B){if(!b||!b.size)continue;
      for(let m=0;m<b.size;m++){const G=S.size[MOD[m]],q=b.at(G[0]/2,G[1]/2),r=hyp(G[0],G[1])/2+22,d=hyp(q.x-V.x,q.z-V.z),up=abs(V.y||0);if(d-r>V.far)continue;const w=e[3]*q.x+e[7]*6+e[11]*q.z+e[15];if(w<-r)continue;const X=abs(e[0]*q.x+e[4]*6+e[8]*q.z+e[12]),Y=abs(e[1]*q.x+e[5]*6+e[9]*q.z+e[13]);if(X>max(w,0)+r*max(sx,1)*1.5||Y>max(w,0)+r*max(sy,1)*1.5)continue;
        // to the nearest corner of it, not to its middle: an airfield is half a kilometre long
        const lx=(V.x-b.cx)*b.ux+(V.z-b.cz)*b.uz,lz=(V.x-b.cx)*b.vx+(V.z-b.cz)*b.vz,nd=hyp(max(0,-lx,lx-G[0]),max(0,-lz,lz-G[1]),up),far=nd>AIR?2:nd>FINE?1:0,k=m*6+far*2+(b.mirror?1:0);LIST[k].push(b);now+=k+":"+b.i+",";}}
    if(now===was&&!dirty)return;was=now;dirty=false;shown=0;
    for(let k=0;k<18;k++){const L=LIST[k];if(!L.length){if(POOL[k]){POOL[k].count=0;POOL[k].visible=false;}continue;}const m=Math.floor(k/6),mir=k&1,M=pool(m,(k%6)>>1,mir),I=M.instanceMatrix.array,Q=M.geometry.attributes.aSt.array,s=mir?-1:1;
      L.forEach((b,j)=>{const o=j*16;I[o]=s*b.ux;I[o+1]=0;I[o+2]=b.uz;I[o+3]=0;I[o+4]=0;I[o+5]=1;I[o+6]=0;I[o+7]=0;I[o+8]=s*b.vx;I[o+9]=0;I[o+10]=b.vz;I[o+11]=0;I[o+12]=s*b.cx;I[o+13]=0;I[o+14]=b.cz;I[o+15]=1;Q[j*2]=b.here[m];Q[j*2+1]=b.hurt[m];});
      M.instanceMatrix.needsUpdate=true;M.geometry.attributes.aSt.needsUpdate=true;M.count=L.length;M.visible=true;shown+=L.length;}
  }

  // ---- what one runs into ------------------------------------------------------------------------------------------------------
  function solidOn(b){
    b.cols=[];for(let m=0;m<b.size;m++)for(const [x0,z0,x1,z1,y0,y1,p] of S[MOD[m]].solids){if(!has(b.here[m],p)&&p||has(b.hurt[m],p))continue;const a=b.at(x0,z0),c=b.at(x1,z1);b.cols.push({minX:min(a.x,c.x),maxX:max(a.x,c.x),minZ:min(a.z,c.z),maxZ:max(a.z,c.z),y0,y1,ref:null,tag:"base:"+b.i});}
    if(C.colliderAddMany)C.colliderAddMany(b.cols);else{for(const c of b.cols)C.colliders.push(c);if(C.markCollidersDirty)C.markCollidersDirty();}
  }
  function solidOff(b){if(!b.cols)return;if(C.colliderRemoveMany)C.colliderRemoveMany(b.cols);else{const s=new Set(b.cols);C.colliders=C.colliders.filter(c=>!s.has(c));}b.cols=null;}

  // ---- shot to pieces ------------------------------------------------------------------------------------------------------------
  /* A blast takes from everything near it, by how strong it is and how far off. A wall of earth takes more than a hut. Fuel and
     ammunition go up themselves. What it was worth is out of the base (realm.js worn): under a step it shrinks. */
  function blast(x,z,o){
    if(!isFinite(x)||!isFinite(z))return;const pw=o&&o.power||1,R=(o&&o.radius||6)*pw;
    for(const b of B){if(!b||!b.size||abs(x-b.x)>b.plot.hx+R*1.6||abs(z-b.z)>b.plot.hz+R*1.6)continue;const lx=(x-b.cx)*b.ux+(z-b.cz)*b.uz,lz=(x-b.cx)*b.vx+(z-b.cz)*b.vz;let lost=0;
      for(let m=0;m<b.size;m++)for(const p of S[MOD[m]].parts){if(!has(b.here[m],p.id)||has(b.hurt[m],p.id))continue;const d=max(0,hyp(p.x-lx,p.z-lz)-p.r*.75);if(d>R*1.6)continue;const n=b.hp[m][p.id]=(b.hp[m][p.id]==null?p.hp:b.hp[m][p.id])-46*pw*(1-d/(R*1.6));if(n>0)continue;
        b.hurt[m]=on(b.hurt[m],p.id);b.fell=today();dirty=true;lost+=p.hp;if(/fuel|ammunition/.test(p.name)&&C.cityExplosion){const q=b.at(p.x,p.z),big=p.name==="the ammunition";LATER.push({t:.35+(b.i*7%5)*.12,f:()=>C.cityExplosion(q.x,q.z,{power:big?2.6:1.8,radius:9,kind:big?"heavy":"car",byPlayer:!!(o&&o.byPlayer)})});}}
      if(lost){keep();if(b.cols){solidOff(b);solidOn(b);}if(F.realm&&F.realm.worn)safe(()=>F.realm.worn(b.i,"base",min(.5,lost/2600)));if(o&&o.byPlayer)G.angry(b);}}
  }
  const LATER=[];
  // kept with the city: what lies in ruins stays in ruins
  let BOOK=null;const world=()=>C.cityWorldEnsure?safe(C.cityWorldEnsure,null):null;
  function keep(){const w=world();if(!w)return;const o={};for(const b of B)if(b&&(b.hurt[0]||b.hurt[1]||b.hurt[2]))o[b.i]=b.hurt;w.townBases=o;}
  function open_(){const w=world();if(w===BOOK)return;BOOK=w;const o=w&&w.townBases||{};for(const b of B)if(b){b.hurt=Array.isArray(o[b.i])?o[b.i].slice(0,3).map(v=>+v||0):[0,0,0];b.hp=[{},{},{}];b.gone=[0,0,0];b.size=0;if(b.cols)solidOff(b);}dirty=true;}
  // rebuilt one a day, by whoever can pay for it, and not in front of his eyes
  function mend(b){if(b.fell===today())return;for(let m=0;m<b.size;m++)for(const p of S[MOD[m]].parts)if(has(b.hurt[m],p.id)){if(F.realm&&F.realm.pay&&!safe(()=>F.realm.pay(b.i,p.hp*40,"repairs"),false))return;b.hurt[m]=off(b.hurt[m],p.id);delete b.hp[m][p.id];dirty=true;keep();return;}}

  // ---- the machines, close by ---------------------------------------------------------------------------------------------------
  const REAL=[{16:["m35_truck",37.5,14,0],17:["hmmwv",42.5,14,0]},{16:["uh60_black_hawk",110,42,0],17:["stryker_apc",64,34,Math.PI],18:["stryker_apc",70,34,Math.PI],19:["technical",76,34,Math.PI],20:["fmtv",82,34,Math.PI]},{16:["f35",178,92,0],17:["f35",206,92,0],18:["f35",290,90,0]}];
  const heading=(b,yaw)=>{const s=Math.sin(yaw),c=Math.cos(yaw);return Math.atan2(b.ux*s+b.vx*c,b.uz*s+b.vz*c);};
  let parkT=0;
  function park(b,p,dt){
    if((parkT-=dt)>0||!C.citySpawnMilitaryUnit)return;parkT=.7;
    for(let m=0;m<b.size;m++)for(const k in REAL[m]){const j=+k,[id,x,z,yaw]=REAL[m][k];if(!has(b.here[m],j)||has(b.hurt[m],j)||b.recs.some(r=>r.m===m&&r.j===j))continue;const q=b.at(x,z);if(hyp(q.x-p.x,q.z-p.z)>190)continue;
      const rec={m,j,r:null,x:q.x,z:q.z};b.recs.push(rec);const got=v=>{if(!v||rec.r)return;rec.r=v;if(b.dead)return;b.here[m]=off(b.here[m],j);dirty=true;},go=()=>{const r=safe(()=>C.citySpawnMilitaryUnit(id,q.x,q.z,heading(b,yaw),{hot:true,onReady:got}),null);if(r&&r.pos)got(r);};
      const L=C.milModels&&C.milModels.load?C.milModels.load([id]):null;if(L&&L.then)L.then(go,()=>{});else go();return;}
  }
  function clear(b){
    for(const {m,j,r,x,z} of b.recs){if(!r)continue;const mine=r.destroyed||r.taken||r.pos&&hyp(r.pos.x-x,r.pos.z-z)>6;if(mine){b.gone[m]=on(b.gone[m],j);b.goneDay=today();if(C.polwar&&m===2&&mil(b.i))mil(b.i).planes=max(0,(mil(b.i).planes||0)-1);continue;}
      r.destroyed=true;if(r.collider&&C.colliderRemove)safe(()=>C.colliderRemove(r.collider));if(r.group){r.group.visible=false;if(r.group.parent)r.group.parent.remove(r.group);}const L=C.cityMilitaryVehicles||[],k=L.indexOf(r);if(k>=0)L.splice(k,1);}
    b.recs=[];lay(b);dirty=true;
  }

  // ---- the men -----------------------------------------------------------------------------------------------------------------
  const G=(()=>{
    let A=null;
    const POST=[[["gate",30,5,30,-20,3],["yard",20,28,28,-10,3]],[["gate",30,5,30,-20,2],["barracks",18,76,60,60,4],["pad",92,44,110,20,3]],[["line",190,84,220,130,5],["launch",392,54,392,0,3]]];
    function stand(b){
      if(A&&A.b===b)return;if(A)leave();if(b.day===today()||!C.army||!C.army.spawnForce)return;const s=(mil(b.i)||{soldiers:60}).soldiers,own=over(b.i)===b.i,most=own?max(3,min(26,Math.round(s*.11))):max(4,min(18,Math.round(s*.3)));let n=0;A={b,F:[],in:0,hot:0,say:0,sayT:0,lost:3};const id=idOf(over(b.i));
      for(let m=0;m<b.size;m++)for(const [k,x,z,fx,fz,w] of POST[m]){const c=min(w,most-n);if(c<=0)continue;n+=c;const a=b.at(x,z),f=b.at(fx,fz),q=safe(()=>C.army.spawnForce({id:"town:"+b.i+":"+m+k,side:id,nation:id,name:F.places[b.i][0]+", the garrison",hostile:"never",units:["men*"+c],training:b.size>2?"pro":"thug",gun:b.size>1?"carbine,ak47,ak47,lmg":"ak47",at:a,face:f,order:{type:"hold",at:a,heading:Math.atan2(f.x-a.x,f.z-a.z)}}),null);if(q)A.F.push(q);}
    }
    function leave(){if(!A)return;for(const f of A.F)safe(()=>C.army.disband(f));A=null;}
    const temper=h=>{for(const f of A.F)if(C.army.temper)C.army.temper(f,h?"always":"never");};
    function angry(b){if(A&&A.b===b&&!A.hot){A.hot=60;temper(true);}}
    // whose man he is: the country he holds or lives in. His own army asks him what he wants before it shoots; it shoots all the same if he does not go
    function watch(b,p,dt){
      if(!A||A.b!==b)return;const lx=(p.x-b.cx)*b.ux+(p.z-b.cz)*b.uz,lz=(p.x-b.cx)*b.vx+(p.z-b.cz)*b.vz,[w,d]=S.size[MOD[b.size-1]],inside=lx>.4&&lx<w-.4&&lz>.6&&lz<d-.4&&(p.y||0)<30,gd=hyp(p.x-b.gate.x,p.z-b.gate.z);
      A.in=inside?A.in+dt:max(0,A.in-dt*2);A.sayT-=dt;const S0=C.speech,g=b.at(21,3),say=s=>{if(S0&&S0.say)safe(()=>S0.say({x:g.x,y:3,z:g.z},s,{force:true,secs:max(2.8,s.length*.07),ear:120,wall:true,headY:0}));};
      if(!A.hot&&A.sayT<=0){if(A.say===0&&gd<26){A.say=1;A.sayT=7;say("Army ground. Not a step further.");}else if(A.say<2&&inside){A.say=2;A.sayT=8;say("Get out of there, or we shoot.");}}if(gd>160&&!inside)A.say=0;
      const was=A.hot;if(A.in>5)A.hot=60;else if(A.hot>0&&!inside&&hyp(p.x-b.x,p.z-b.z)>max(b.plot.hx,b.plot.hz)+120)A.hot=max(0,A.hot-dt);if((A.hot>0)!==(was>0))temper(A.hot>0);
      if((A.lost-=dt)<=0){A.lost=3;let n=0,r=0;for(const f of A.F){const s=safe(()=>C.army.status(f),null);if(s&&s.ready){r++;n+=s.alive;}}if(r&&r===A.F.length){if(A.had==null||n>A.had)A.had=n;const fell=A.had-n-(A.told||0);if(fell>0){A.told=(A.told||0)+fell;if(C.polwar&&C.polwar.casualties)safe(()=>C.polwar.casualties(idOf(b.i),fell));}if(!n){b.day=today();if(over(b.i)!==b.i&&C.smallWar&&C.smallWar.free)C.smallWar.free(b.i,true);}}}
    }
    return{stand,leave,watch,angry,get a(){return A;}};
  })();

  // ---- the flag in the middle of the post ------------------------------------------------------------------------------------------
  function flag(b){const id=idOf(over(b.i));if(b.flagId===id&&b.flag&&b.flag.parent===ROOT||!C.flags||!C.flags.pole||!ROOT)return;if(b.flag&&b.flag.parent)b.flag.parent.remove(b.flag);const q=b.at(29,40),h=safe(()=>C.flags.pole(ROOT,{x:q.x,y:.55,z:q.z,height:11,finial:"ball",id}),null);b.flagId=id;b.flag=h&&(h.group||h)||null;}

  // ---- the turn of the clock ----------------------------------------------------------------------------------------------------
  let acc=0,slow=0,last=-1,hooked=false,near=null;
  function hook(){if(hooked||!C.cityExplosion)return;hooked=true;
    // where a town's army comes out onto the road (city/frontline.js gateOf); the fort and Kesh answer for themselves
    const g=F.armyGate;F.armyGate=id=>{const i=F.places.findIndex((p,k)=>k&&idOf(k)===id);return i>0&&B[i]?B[i].gate:g?g(id):null;};
    const f=C.cityExplosion,w=function(x,z,o){const r=f.apply(this,arguments);try{blast(+x,+z,o);}catch(e){}return r;};Object.assign(w,f);C.cityExplosion=w;}
  function step(dt){
    for(let k=LATER.length-1;k>=0;k--)if((LATER[k].t-=dt)<=0){const q=LATER.splice(k,1)[0];safe(q.f);}
    acc+=dt;if(acc<.25)return;const s=acc;acc=0;if(!C.game||C.game.mode!=="city")return;hook();open_();const p=you();if(!p)return;let b=null,bd=1e9;
    for(const q of B){if(!q)continue;const d=hyp(max(0,abs(p.x-q.x)-q.plot.hx),max(0,abs(p.z-q.z)-q.plot.hz));q.d=d;if(d<bd){bd=d;b=q;}if(q.cols&&d>520)solidOff(q);else if(!q.cols&&d<420&&q.size)solidOn(q);if(q.recs.length&&d>330)clear(q);}
    if((slow-=s)<=0){slow=2;for(const q of B)if(q&&(q.size===0||q.d>q.most*160||!F.realm)){lay(q);if(q.size)flag(q);}}
    if(b&&b.size&&bd<480&&(p.y||0)<260)G.stand(b);else if(G.a&&G.a.b.d>560)G.leave();if(b&&b.size&&bd<200){park(b,p,s);}if(b)G.watch(b,p,s);
    const d=today();if(d!==last){last=d;for(const q of B)if(q){if(q.goneDay&&d-q.goneDay>2){q.gone=[0,0,0];q.goneDay=0;}if(q.d>420)mend(q);}}
  }
  if(C.onUpdate)C.onUpdate(38.88,step);if(C.onAlways)C.onAlways(57.2,draw);
  // a town that has grown or shrunk (realm.js tells it only when nobody looks)
  const bind=()=>{const R=F.realm;if(!R||R._bases)return;R._bases=true;if(Array.isArray(R.onSize))R.onSize.push((i,what)=>{if(what==="base"&&B[i])lay(B[i]);});};if(C.onUpdate)C.onUpdate(38.87,bind);
  F.baseBlast=blast;for(const b of B)if(b)b.state=()=>({size:b.size,here:b.here.slice(),hurt:b.hurt.slice(),real:b.recs.filter(r=>r.r).length,men:G.a&&G.a.b===b?G.a.F.length:0,hot:G.a&&G.a.b===b?G.a.hot:0,solids:b.cols?b.cols.length:0});
  C.baseStats=()=>({drawn:shown,pools:POOL.filter(Boolean).length,triangles:POOL.reduce((n,M,k)=>n+(M&&M.visible?M.count*GEO[Math.floor(k/6)].tris[(k%6)>>1]:0),0),kB:Math.round(GEO.reduce((n,g)=>n+(g?g.A.position.count*24+(g.near.count+g.far.count+g.air.count)*2:0),0)/1024),near:G.a?G.a.b.i:-1});
  F._bases={lay,draw,step,blast,mend,G,geometry,book,has};
})(window.CBZ);

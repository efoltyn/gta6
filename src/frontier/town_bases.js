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

   ITS OWN FLAG, ITS OWN CLOTH: the board at the gate says whose ground it is; the men wear their country's camouflage and
   its machines their country's paint (C.armyKits: entities/combatkit.js and units/kit/hull.js ask it), or the conqueror's.
   TWIN GUNS in rings of sandbags (city/flak.js: the red ring on the map), two men at each. BY NIGHT the gate and the guns are
   watched and the others are in their huts, until somebody wakes them; by day they work, eat and stand in line.

     F.bases[i]   { i, x, z, gate: { x, z }, size, here, hurt, plot, state() }
     F.baseAt(x, z) -> i or -1        F.baseStart[i] the size it begins with
     F.baseShapes stats: CBZ.baseStats()
   LOAD: after places.js and base_shapes.js, before the ground is made                                                        */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.reserved||!F.places||!C.baseShapes)return;
  const THREE=window.THREE,S=C.baseShapes,abs=Math.abs,max=Math.max,min=Math.min,hyp=Math.hypot,MOD=["post","camp","field"],FINE=380,AIR=1100;
  F.vcMat=ds=>{const k=ds?"_vcMatDS":"_vcMat";return F[k]||(F[k]=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:ds?THREE.DoubleSide:THREE.FrontSide}));};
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

  // ---- what each of them wears: a real pattern each (warlord/camo.js), a helmet, the colour of what he carries; the paint of its machines
  const kit=(camo,k,helmet,hh,paint,boots)=>({camo,kit:k,helmet,helmetHex:hh,plates:helmet==="pasgt"?"lvl3":"esapi",soft:"iiia",boots:boots||0x1c1c1a,gloves:0x2e2e28,paint});
  const KITS=[null,kit("saltcrust",0xa39a80,"pasgt",0xb0a78c,"tan",0x7d6a4c),kit("vegetato",0x4f5438,"ballistic",0x4c5135,"splinter"),kit("mtp",0x6f6a4c,"ballistic",0x6a6648,"solara",0x5a4630),kit("type07",0x4a5648,"pasgt",0x46523f,"olive"),kit("turkdigi",0x7b7a62,"ballistic",0x76755c,"sand",0x6a5a42),kit("rokgranite",0x55574e,"ballistic",0x50534a,"nato3"),kit("irandes",0x94825c,"pasgt",0x97855f,"sand",0x7e6a4c),kit("tigerdesert",0x8a7650,"b6b47",0x86724e,"tan",0x6c573c),kit("drab",0x4a4a38,"pasgt",0x47473a,"olive"),
    kit("khaki",0x8d7d58,"pasgt",0x86774f,"tan",0x6a553a),kit("ragpatch",0x5a5440,"pasgt",0x57523f,"solara",0x3a2f22),kit("cadpat",0x4b5a3c,"ballistic",0x47563a,"splinter"),kit("woodland",0x4f5136,"pasgt",0x4c5236,"olive"),kit("mm14",0x59603f,"b6b47",0x555c3c,"nato3"),kit("pantera",0x53523a,"pasgt",0x4e4e37,"splinter"),kit("inddigi",0x7a7450,"ballistic",0x746e4b,"sand",0x5f4d34)];
  const AK=C.armyKits||(C.armyKits={});KITS.forEach((k,i)=>{if(k)AK[idOf(i)]=k;});

  // ---- what stands there -----------------------------------------------------------------------------------------------------
  const bit=(...n)=>n.reduce((s,k)=>s+Math.pow(2,k),0);
  function sizeOf(i){if(!i)return F.baseStart[0];      // (Juniper's army is Fort Brandt; by the town it has a camp for the President's guard)
    const n=F.realm&&F.realm.size?safe(()=>F.realm.size(i,"base"),null):null;return min(B[i].most,n==null?F.baseStart[i]:n);}
  // the drawn machines answer to the book: no soldiers no lorry, no aeroplanes nothing on the apron
  function book(b){
    const m=mil(b.i)||{soldiers:60,planes:0,missiles:0},n=b.size,s=m.soldiers||0,p=m.planes||0,q=m.missiles||0;
    const post=n<1?0:bit(0,1,2,3,6,7,8,9,10,11,12,15)+(n<2?bit(4,5):0)+(s>14?bit(13):0)+(s>45?bit(14):0)+(s>12?bit(16):0)+(s>25?bit(17):0);
    const camp=n<2?0:bit(0,1,5,6,7,8,9,10,11,12,13,14,15)+(n<3?bit(2,3,4):0)+(s>70?bit(21):0)+(s>100?bit(22):0)+(s>45?bit(20):0)+(s>60?bit(19):0)+(s>80?bit(17):0)+(s>110?bit(18):0)+(p>0?bit(16):0);
    const field=n<3?0:bit(0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15)+(p>1?bit(16):0)+(p>2?bit(17):0)+(p>4?bit(18):0)+(q>0?bit(19,22):0)+(q>3?bit(20,23):0)+(q>7?bit(21,24):0);
    return[post,camp,field];
  }
  const has=(mask,k)=>Math.floor(mask/Math.pow(2,k))%2===1,off=(mask,k)=>has(mask,k)?mask-Math.pow(2,k):mask,on=(mask,k)=>has(mask,k)?mask:mask+Math.pow(2,k);
  function lay(b){
    const n=sizeOf(b.i),was=b.size;b.size=n;const k=book(b);let same=was===n;for(let m=0;m<3;m++){let v=k[m];for(let j=13;j<25;j++)if(has(b.gone[m],j)||b.recs.some(r=>r.r&&r.m===m&&r.j===j)||b.fl&&b.fl.some(q=>q.m===m&&q.j===j))v=off(v,j);if(v!==b.here[m]){b.here[m]=v;same=false;}}
    if(!same){dirty=true;if(b.cols){solidOff(b);solidOn(b);}}return !same;
  }

  // ---- the three meshes -------------------------------------------------------------------------------------------------------
  let dirty=true,MAT=null,DEP=null,ROOT=null;const POOL=[],LIT={value:0};
  const VERT="attribute float aBit;attribute float aLay;attribute vec2 aSt;attribute vec4 aCol;attribute float aOn;varying vec4 vCol;varying vec3 vAt;varying vec3 vOn;\n",
    BODY="#include <begin_vertex>\nfloat hr=aBit<1.5?1.:mod(floor(aSt.x/aBit),2.),hu=aBit<1.5?0.:mod(floor(aSt.y/aBit),2.);float rk=fract(sin(dot(floor(position.xz*.8),vec2(12.9898,78.233)))*43758.5453);\n"
      // in ruins: a heap of what it was, black from the fire
      +"if(hu>.5&&aLay<.5)transformed.y=transformed.y*.11+rk*.42*step(.15,position.y);if(hr<.5)transformed=vec3(0.,-60.,0.);\n";
  /* What a face is made of (base_shapes.js ON), drawn where it is painted: u along the face and level, v up it (over a flat one x and
     z), in metres. Each pattern gives way to its mean before it is finer than a pixel. */
  const FACE=`float fd(float w,float p){return 1.-smoothstep(.3,.8,w/p);}
float made(vec3 f){int k=int(f.z+.5);if(k==0)return 1.;vec2 w=fwidth(f.xy);float u=f.x,v=f.y,g;
if(k==1){float r=v/.17,t=fract(r);g=.93+.14*bh(vec2(floor(r),floor(u/3.3+bh(vec2(floor(r),3.))*7.)));g*=1.-.42*smoothstep(.8,.97,t)+.10*smoothstep(.14,.02,t);g*=.95+.1*bn(vec2(u*2.2,v*46.));return mix(.96,g,fd(w.y,.17));}
if(k==2){float s=u/.9,t=fract(s);g=1.+.17*sin(u*36.96);g=mix(1.,g,fd(w.x,.17));g*=mix(1.,.97+.08*bh(vec2(floor(s),5.)),1.)*(1.-.30*smoothstep(.97,.995,t)*fd(w.x,.06));return g*(.9+.2*bn(vec2(u*5.,v*.35)));}
if(k==3){float s=.7+.6*bn(vec2(u,v)*13.);vec2 q=abs(fract(vec2(u,v)/.1)-.5);float n=smoothstep(.43,.47,max(q.x,q.y));g=mix(s,.55,n*.8);g=mix(.93,g,fd(max(w.x,w.y),.1));return g*(.86+.28*bn(vec2(u*1.3,v*2.1)));}
if(k==4){vec2 q=abs(fract(vec2(u/2.4,v/1.2))-.5)*vec2(2.4,1.2);g=1.-.34*smoothstep(.022,.008,min(1.2-q.x,.6-q.y))*fd(max(w.x,w.y),.12);return g*(.88+.24*bn(vec2(u*2.6,v*.3)))*(.96+.08*bn(vec2(u,v)*21.));}
if(k==5){g=.94+.12*sin(u*300.)*sin(v*300.);g=mix(.95,g,fd(max(w.x,w.y),.021));return g*(.84+.32*bn(vec2(u*4.,v*9.)));}
return mix(1.,.84+.32*bn(vec2(u*34.,v*2.2))*.7+.32*bn(vec2(u*2.2,v*34.))*.3,fd(max(w.x,w.y),.05));}
`;
  function material(){
    if(MAT)return MAT;MAT=new THREE.MeshLambertMaterial({name:"town-bases"});MAT.userData.cbzInstanceBounded=true;
    MAT.onBeforeCompile=s=>{s.uniforms.uLit=LIT;
      s.vertexShader=VERT+s.vertexShader.replace("#include <begin_vertex>",BODY+"float kd=hu>.5&&aLay<.5?.34+.2*rk:1.;vCol=vec4(aCol.rgb*kd,hu>.5?0.:aCol.a);vAt=(instanceMatrix*vec4(transformed,1.)).xyz;vec2 lv=normal.xz;float ll=length(lv);vOn=ll<.12?vec3(position.xz,aOn):vec3(dot(position.xz,vec2(-lv.y,lv.x)/ll),position.y,aOn);\n")
        .replace("#include <project_vertex>","#include <project_vertex>\ngl_Position=projectionMatrix*vec4(mvPosition.xyz*(1.-aLay*(.0002-2.5e-7*mvPosition.z)),1.);\n");      // (a buffer of 24 bits tells z*z*8e-8 m apart from the air: the step is three of those, and no more, or the ground would cover the foot of what stands on it)
      // grain: gravel, boards and tin are not one colour close by, and are from down the road
      s.fragmentShader="uniform float uLit;varying vec4 vCol;varying vec3 vAt;varying vec3 vOn;\nfloat bh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float bn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bh(i),bh(i+vec2(1.,0.)),f.x),mix(bh(i+vec2(0.,1.)),bh(i+vec2(1.,1.)),f.x),f.y);}\n"+FACE
        +s.fragmentShader.replace("#include <color_fragment>","float bd=length(vViewPosition);vec2 bq=vec2(vAt.x+vAt.y*.7,vAt.z-vAt.y*.6);float bg=mix(bn(bq*9.)*.6+bn(bq*1.3)*.4,.5,smoothstep(25.,90.,bd));diffuseColor.rgb=vCol.rgb*(.84+.32*bg)*made(vOn);")
        .replace("#include <emissivemap_fragment>","#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.82,.5)*vCol.a*(.03+.95*uLit);");};       // (vViewPosition is lambert's own)
    MAT.customProgramCacheKey=()=>"town-bases-3";
    DEP=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});DEP.onBeforeCompile=s=>{s.vertexShader="attribute float aBit;attribute float aLay;attribute vec2 aSt;\n"+s.vertexShader.replace("#include <begin_vertex>",BODY);};DEP.customProgramCacheKey=()=>"town-bases-d2";return MAT;
  }
  const GEO=[];
  function geometry(m){
    if(GEO[m])return GEO[m];
    const model=S[MOD[m]],o=model.buffers,n=o.P.length/3,K=new Uint8Array(n*4),c=new THREE.Color();
    // display paint to light, the way the ground beside it goes (textures_surface.js groundLinear); what stands up a little lighter than what lies
    for(let i=0;i<n;i++){c.setRGB(o.K[i*4]/255,o.K[i*4+1]/255,o.K[i*4+2]/255);const q=C.groundLinear?C.groundLinear(c,c):c,k=o.L[i]?1:1.22;K[i*4]=min(255,q.r*255*k);K[i*4+1]=min(255,q.g*255*k);K[i*4+2]=min(255,q.b*255*k);K[i*4+3]=o.K[i*4+3];}
    const N=new Int8Array(n*3),on=new Uint8Array(n);
    for(let i=0;i<n;i++){for(let j=0;j<3;j++)N[i*3+j]=o.N[i*4+j];on[i]=o.N[i*4+3];}
    const A={
      position:new THREE.BufferAttribute(o.P,3),
      normal:new THREE.BufferAttribute(N,3,true),
      aCol:new THREE.BufferAttribute(K,4,true),
      aBit:new THREE.BufferAttribute(o.B,1),
      aLay:new THREE.BufferAttribute(o.L,1),
      aOn:new THREE.BufferAttribute(on,1)
    },ix=L=>new THREE.BufferAttribute(L,1);
    const [w,d]=S.size[MOD[m]];GEO[m]={A,near:ix(o.near),far:ix(o.far),air:ix(o.air),r:hyp(w,d)/2,mid:[w/2,d/2],parts:model.parts,solids:model.solids,tris:[o.near.length/3,o.far.length/3,o.air.length/3]};
    model.buffers=null; // GEO now owns the attributes for every tier and mirror.
    return GEO[m];
  }
  // one pool for each module, near, far and from the air, right-handed and mirrored: eighteen at most, two or three of them drawn
  function pool(m,far,mir){
    const k=m*6+far*2+mir;if(POOL[k]&&POOL[k].parent===ROOT)return POOL[k];const G=geometry(m),g=new THREE.BufferGeometry();for(const a in G.A)g.setAttribute(a,G.A[a]);g.setIndex([G.near,G.far,G.air][far]);const st=new THREE.InstancedBufferAttribute(new Float32Array(32),2);st.setUsage(THREE.DynamicDrawUsage);g.setAttribute("aSt",st);
    g.boundingSphere=new THREE.Sphere(new THREE.Vector3(G.mid[0],4,G.mid[1]),G.r+20);g.boundingBox=new THREE.Box3(new THREE.Vector3(-12,0,-17),new THREE.Vector3(G.mid[0]*2,24,G.mid[1]*2));
    const M=new THREE.InstancedMesh(g,material(),16);M.name="town bases, "+MOD[m]+["",", far",", from the air"][far]+(mir?", mirrored":"");M.instanceMatrix.setUsage(THREE.DynamicDrawUsage);M.frustumCulled=false;M.matrixAutoUpdate=false;M.userData.dynamic=true;M.userData.keepFar=true;M.count=0;M.visible=false;M.raycast=CBZ.noRay;M.receiveShadow=!far;M.castShadow=!far&&C.deviceClass!=="phone";M.customDepthMaterial=DEP;
    if(mir){M.matrix.makeScale(-1,1,1);}M.matrixWorld.multiplyMatrices(ROOT.matrixWorld,M.matrix);ROOT.add(M);POOL[k]=M;return M;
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
      L.forEach((b,j)=>{const o=j*16;I[o]=s*b.ux;I[o+1]=0;I[o+2]=b.uz;I[o+3]=0;I[o+4]=0;I[o+5]=1;I[o+6]=0;I[o+7]=0;I[o+8]=s*b.vx;I[o+9]=0;I[o+10]=b.vz;I[o+11]=0;I[o+12]=s*b.cx;I[o+13]=0;I[o+14]=b.cz;I[o+15]=1;Q[j*2]=b.here[m]-b.here[m]%2;Q[j*2+1]=b.hurt[m];});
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
        b.hurt[m]=on(b.hurt[m],p.id);b.fell=today();dirty=true;lost+=p.hp;burnt(b,p);if(/fuel|ammunition/.test(p.name)&&C.cityExplosion){const q=b.at(p.x,p.z),big=p.name==="the ammunition";LATER.push({t:.35+(b.i*7%5)*.12,f:()=>C.cityExplosion(q.x,q.z,{power:big?2.6:1.8,radius:9,kind:big?"heavy":"car",byPlayer:!!(o&&o.byPlayer)})});}}
      if(lost){keep();if(b.cols){solidOff(b);solidOn(b);}if(F.realm&&F.realm.worn)safe(()=>F.realm.worn(b.i,"base",min(.5,lost/2600)));if(o&&o.byPlayer)G.angry(b);}}
  }
  const LATER=[];
  // what stood on it is gone too, unless it is kept under the ground (under.js)
  function burnt(b,p){const m=C.polwar&&C.polwar.militaryOf&&F.realm?C.polwar.militaryOf(F.realm.id(b.i)):null;if(!m||F.under&&F.under.ready(b.i))return;if(/pad|missile|launch/.test(p.name)&&m.missiles>0)m.missiles-=Math.ceil(m.missiles/3);else if(/hangar|shelter/.test(p.name)&&m.planes>0)m.planes--;}
  // kept with the city: what lies in ruins stays in ruins
  let BOOK=null;const world=()=>C.cityWorldEnsure?safe(C.cityWorldEnsure,null):null;
  function keep(){const w=world();if(!w)return;const o={};for(const b of B)if(b&&(b.hurt[0]||b.hurt[1]||b.hurt[2]))o[b.i]=b.hurt;w.townBases=o;}
  function open_(){const w=world();if(w===BOOK)return;BOOK=w;const o=w&&w.townBases||{};for(const b of B)if(b){b.hurt=Array.isArray(o[b.i])?o[b.i].slice(0,3).map(v=>+v||0):[0,0,0];b.hp=[{},{},{}];b.gone=[0,0,0];b.size=0;if(b.cols)solidOff(b);}dirty=true;}
  // rebuilt one a day, by whoever can pay for it, and not in front of his eyes
  function mend(b){if(b.fell===today())return;for(let m=0;m<b.size;m++)for(const p of S[MOD[m]].parts)if(has(b.hurt[m],p.id)){if(F.realm&&F.realm.pay&&!safe(()=>F.realm.pay(b.i,p.hp*40,"repairs"),false))return;b.hurt[m]=off(b.hurt[m],p.id);delete b.hp[m][p.id];dirty=true;keep();return;}}

  // ---- the machines, close by ---------------------------------------------------------------------------------------------------
  const REAL=[{16:["m35_truck",37.5,14,0],17:["hmmwv",42.5,14,0]},{16:["uh60_black_hawk",110,42,0],17:["stryker_apc",64,34,Math.PI],18:["stryker_apc",70,34,Math.PI],19:["technical",76,34,Math.PI],20:["fmtv",82,34,Math.PI]},{16:["f16",178,92,0],17:["rafale",206,92,0],18:["f15",290,90,0]}];
  const heading=(b,yaw)=>{const s=Math.sin(yaw),c=Math.cos(yaw);return Math.atan2(b.ux*s+b.vx*c,b.uz*s+b.vz*c);};
  let parkT=0;
  /* WORK FOR LATER, a few milliseconds a step (core/loop.js). A lorry with its paint was 71 ms in the step it was wanted in, the first
     man in his country's cloth 35: so the shapes, the paint and the cloth are made from six hundred metres off, and who parks a machine
     or stands a man there finds them. */
  const seedAt=q=>Math.abs(Math.round(q.x*7+q.z*13))||1,slow_=(name,f)=>{if(C.inPieces)return C.inPieces(f(),{name});for(const it=f();!it.next().done;);return{done:true};};
  function ready(b){
    const id=idOf(over(b.i));if(b.readyId!==id){b.readyId=id;b.readyFor={};b.cloth=C.combatKit&&C.combatKit.prepare?slow_("a country's cloth",function*(){yield*C.combatKit.prepare(id);}):{done:true};}
    const M=C.milModels;if(b.d>600||!M||!M.load||!M.prepare)return;
    for(let m=0;m<b.size;m++)for(const k in REAL[m]){const [u,x,z]=REAL[m][k],key=u+":"+m;if(b.readyFor[key])continue;b.readyFor[key]=true;const L=M.load([u]),go=()=>{if(b.readyId===id)slow_(u,function*(){yield*M.prepare(u,{seed:seedAt(b.at(x,z)),nation:id});});};if(L&&L.then)L.then(go,()=>{});return;}
  }
  function park(b,p,dt){
    if((parkT-=dt)>0||!C.citySpawnMilitaryUnit)return;parkT=.7;
    for(let m=0;m<b.size;m++)for(const k in REAL[m]){const j=+k,[id,x,z,yaw]=REAL[m][k];if(!has(b.here[m],j)||has(b.hurt[m],j)||b.recs.some(r=>r.m===m&&r.j===j))continue;const q=b.at(x,z);if(hyp(q.x-p.x,q.z-p.z)>190)continue;
      const rec={m,j,r:null,x:q.x,z:q.z};b.recs.push(rec);const nation=idOf(over(b.i)),M=C.milModels,got=v=>{if(!v||rec.r)return;rec.r=v;if(b.dead)return;b.here[m]=off(b.here[m],j);dirty=true;};
      // (put together out of the scene, its buffers sent up a few at a time; then it stands there, and the drawn one goes, in one step)
      const build=function*(){let made=null;if(M&&M.has&&M.has(id)){if(M.prepare)yield*M.prepare(id,{seed:seedAt(q),nation});yield 0;made=safe(()=>M.build(id,{seed:seedAt(q),nation}),null);yield 0;
          if(made&&made.group){if(C.shaderQueue)safe(()=>C.shaderQueue(made.group,{}));yield 0;if(C.uploadSteps)yield*C.uploadSteps(made.group,{bytes:5e5,shared:true});}}
        if(!b.recs.includes(rec))return;if(has(b.hurt[m],j)||!has(b.here[m],j)){b.recs.splice(b.recs.indexOf(rec),1);return;}
        const r=safe(()=>C.citySpawnMilitaryUnit(id,q.x,q.z,heading(b,yaw),{hot:true,nation,made,onReady:got}),null);if(r&&r.pos)got(r);},go=()=>slow_(id,build);
      const L=M&&M.load?M.load([id]):null;if(L&&L.then)L.then(go,()=>{});else go();return;}
  }
  function clear(b){
    for(const {m,j,r,x,z} of b.recs){if(!r)continue;const mine=r.destroyed||r.taken||r.pos&&hyp(r.pos.x-x,r.pos.z-z)>6;if(mine){b.gone[m]=on(b.gone[m],j);b.goneDay=today();if(C.polwar&&m===2&&mil(b.i))mil(b.i).planes=max(0,(mil(b.i).planes||0)-1);continue;}
      r.destroyed=true;if(r.collider&&C.colliderRemove)safe(()=>C.colliderRemove(r.collider));if(r.group){r.group.visible=false;if(r.group.parent)r.group.parent.remove(r.group);}const L=C.cityMilitaryVehicles||[],k=L.indexOf(r);if(k>=0)L.splice(k,1);}
    b.recs=[];lay(b);dirty=true;
  }

  // ---- the men -----------------------------------------------------------------------------------------------------------------
  const G=(()=>{
    let A=null;
    const WATCH=/^$/,POST=[[["yard",20,28,28,-10,3]],[["barracks",18,76,60,60,4],["pad",92,44,110,20,3]],[["line",190,84,220,130,5],["launch",392,54,392,0,3]]];
    // a handful of them at a place: k its name, w how many
    function troop(b,m,k,x,z,fx,fz,c){if(!C.army||!C.army.spawnForce)return null;const id=idOf(over(b.i)),a=b.at(x,z),f=b.at(fx,fz);return safe(()=>C.army.spawnForce({id:"town:"+b.i+":"+m+k,side:id,nation:id,name:F.places[b.i][0]+", the garrison",hostile:A&&A.hot>0?"always":"never",units:["men*"+c],training:b.size>2?"pro":"thug",gun:b.size>1?"carbine,ak47,ak47,lmg":"ak47",at:a,face:f,order:{type:"hold",at:a,heading:Math.atan2(f.x-a.x,f.z-a.z)}}),null);}
    const late=()=>{const h=C.cityHour?C.cityHour():12;return h>=22||h<6;};
    function stand(b){
      if(A&&A.b===b)return;if(A)leave();if(b.day===today())return;const s=(mil(b.i)||{soldiers:60}).soldiers,own=over(b.i)===b.i,most=own?max(3,min(26,Math.round(s*.11))):max(4,min(18,Math.round(s*.3)));let n=0;A={b,F:[],M:[],in:0,hot:0,say:0,sayT:0,lost:3,dayT:1};
      const L=[];for(let m=0;m<b.size;m++){for(const q of POST[m])L.push([m,...q]);}
      // (who watches is somebody: below. These have the day. Near him nobody is put into the open: they come out of their hut)
      n=min(6,Math.ceil(most/2));const p0=you();for(const [m,k,x,z,fx,fz,w] of L){const c=min(w,most-n);if(c<=0)continue;n+=c;const q={m,k,x,z,fx,fz,c,f:null,at:"post",bed:late()||!!p0&&hyp(b.at(x,z).x-p0.x,b.at(x,z).z-p0.z)<430&&!!C.npcMintSafe&&!C.npcMintSafe(b.at(x,z).x,b.at(x,z).z,30)};A.M.push(q);if(!q.bed){q.f=troop(b,m,k,x,z,fx,fz,c);if(q.f)A.F.push(q.f);}}
    }
    /* THEIR DAY. At the post from eight, the midday meal, in line before the flag at five, supper, and at ten to bed: they go to
       their hut, and once nobody can see it they are in it. Whoever watches stays where he is. */
    const HUT=[[13,32.4,13,36.6],[16,55.4,16,60],[143,53.6,143,58]],MEAL=[[29,31,29,40],[37.2,54.5,37.2,60],[37.2,54.5,37.2,60]];
    function hours(b){
      const h=C.cityHour?C.cityHour():12,top=b.size-1,want=A.hot>0?"post":late()?"bed":h<7||h>=12&&h<13||h>=18&&h<19?"meal":h>=17&&h<18||h>=7&&h<8?"line":"post";let k=0;
      for(const q of A.M){const n=k++;
        // (the war engine had no room for a third army just then: asked again, and not every second)
        if(q.f&&q.f.gone){const i=A.F.indexOf(q.f);if(i>=0)A.F.splice(i,1);q.f=null;q.bed=true;q.wait=5;}if(q.wait>0){q.wait--;continue;}if(q.gun!=null){if(C.flak&&C.flak.hot("town:"+b.i))continue;q.gun=null;}if(q.bed){if(want==="bed")continue;const o=HUT[min(q.m,top)],a=b.at(o[2],o[3]);if(C.npcMintSafe&&!C.npcMintSafe(a.x,a.z,14))continue;q.f=troop(b,q.m,q.k,o[0],o[1],o[0],o[1]-6,q.c);if(!q.f)continue;A.F.push(q.f);q.bed=false;q.at="bed";}
        if(!q.f)continue;if(q.at!==want){q.at=want;const o=want==="bed"?HUT[min(q.m,top)]:want==="meal"?MEAL[top]:want==="line"?[20+n*7,30,29,40]:[q.x,q.z,q.fx,q.fz],a=b.at(o[0]+(want==="meal"?(n%3-1)*3:0),o[1]),f=b.at(o[2],o[3]);safe(()=>C.army.orderForce(q.f,{type:"move",at:a,heading:Math.atan2(f.x-a.x,f.z-a.z)}));}
        else if(want==="bed"){const t=safe(()=>C.army.status(q.f),null),o=HUT[min(q.m,top)],a=b.at(o[0],o[1]);if(!t||!t.ready||!t.alive||hyp(t.x-a.x,t.z-a.z)>9||C.npcMintSafe&&!C.npcMintSafe(t.x,t.z,30))continue;q.c=t.alive;A.had=max(0,(A.had||0)-t.alive);const i=A.F.indexOf(q.f);if(i>=0)A.F.splice(i,1);safe(()=>C.army.disband(q.f));q.f=null;q.bed=true;}}
    }
    function leave(){if(!A)return;for(const f of A.F)safe(()=>C.army.disband(f));A=null;}
    // is somebody at that gun? Nobody has been made yet: then it is in the book whether there are soldiers
    function crewed(b,j){if(b.day===today())return false;if(!A||A.b!==b)return((mil(b.i)||{}).soldiers||0)>0;
      const up=q=>{const t=q&&q.f&&!q.f.gone?safe(()=>C.army.status(q.f),null):null;return t&&(!t.ready||t.alive>0)?t:null;},own=A.M.find(q=>q.k==="gun"+j);if(up(own))return true;
      // (nobody of its own, or they are dead: whoever has the day runs there)
      let q=A.M.find(q=>q.gun===j);if(q&&!up(q)){q.gun=null;q=null;}let g=null;for(const L of GUNS)for(const e of L)if(e[0]===j)g=e;if(!g)return false;const a=b.at(g[1],g[2]-1.1);if(!q){q=A.M.find(q=>!WATCH.test(q.k)&&q.gun==null&&up(q));if(!q)return false;q.gun=j;q.at="gun";safe(()=>C.army.orderForce(q.f,{type:"move",at:a}));}
      const t=up(q);return!!t&&t.ready&&hyp(t.x-a.x,t.z-a.z)<7;}
    const temper=h=>{for(const f of A.F)if(C.army.temper)C.army.temper(f,h?"always":"never");rouse(A.b,h);};
    function angry(b){if(A&&A.b===b&&!A.hot){A.hot=60;temper(true);}}
    // Occupied garrisons follow their current flag. Service passes the wire but never cancels a live alarm.
    function watch(b,p,dt){
      if(!A||A.b!==b)return;const lx=(p.x-b.cx)*b.ux+(p.z-b.cz)*b.uz,lz=(p.x-b.cx)*b.vx+(p.z-b.cz)*b.vz,[w,d]=S.size[MOD[b.size-1]],inside=lx>.4&&lx<w-.4&&lz>.6&&lz<d-.4&&(p.y||0)<30,gd=hyp(p.x-b.gate.x,p.z-b.gate.z);
      const serving=C.factions?.militaryCountry?.()===idOf(over(b.i));
      A.in=serving?0:inside?A.in+dt:max(0,A.in-dt*2);A.sayT-=dt;const S0=C.speech,g=b.at(21,3),say=s=>{if(S0&&S0.say)safe(()=>S0.say({x:g.x,y:3,z:g.z},s,{force:true,secs:max(2.8,s.length*.07),ear:120,wall:true,headY:0}));};
      if(!serving&&!A.hot&&A.sayT<=0){if(A.say===0&&gd<26){A.say=1;A.sayT=7;say("This is a military base. Stop right there.");}else if(A.say<2&&inside){A.say=2;A.sayT=8;say("Get out of the vehicle or we'll shoot!");}}if(gd>160&&!inside)A.say=0;
      const was=A.hot;if(A.in>5)A.hot=60;else if(A.hot>0&&!inside&&hyp(p.x-b.x,p.z-b.z)>max(b.plot.hx,b.plot.hz)+120)A.hot=max(0,A.hot-dt);if((A.hot>0)!==(was>0))temper(A.hot>0);
      if(A.hot>0)rouse(b,true);
      if((A.dayT-=dt)<=0){A.dayT=1.1;hours(b);}
      if((A.lost-=dt)<=0){A.lost=3;let n=0,r=0;for(const f of A.F){const s=safe(()=>C.army.status(f),null);if(s&&s.ready){r++;n+=s.alive;}}const w=b.men||[];if(r===A.F.length&&(r||w.length)&&!b.due){for(const q of w)if(q.p&&!q.p.dead&&!(q.p.ko>0))n++;if(A.had==null||n+(A.told||0)>A.had)A.had=n+(A.told||0);const fell=A.had-n-(A.told||0);if(fell>0){A.told=(A.told||0)+fell;if(C.polwar&&C.polwar.casualties)safe(()=>C.polwar.casualties(idOf(b.i),fell));}if(!n&&!A.M.some(q=>q.bed)){b.day=today();if(over(b.i)!==b.i&&C.smallWar&&C.smallWar.free)C.smallWar.free(b.i,true);}}}
    }
    return{stand,leave,watch,angry,crewed,get a(){return A;}};
  })();

  // ---- who watches ------------------------------------------------------------------------------------------------------------------
  /* TWO AT THE GATE, TWO AT EACH OF TWO GUNS, day and night, for as long as the country has soldiers. They are people like any other
     (taken.js F.soldier, in its cloth; city/garrison.js holds them to their place), and not the war engine's: that one has room for two
     armies in the whole world, takes its time to load, and knows nobody by name. Whoever drove up while it was busy or not there yet
     found an airfield with nobody on it. They are made six hundred metres off, where a man is three points high; if he is nearer by
     then, they come out of a hut (city/comeout.js). */
  const SLOT=[[24.4,4.6,28,-20],[31.9,4.4,28,-20]];
  function watchList(b){const L=SLOT.map(q=>({x:q[0],z:q[1],fx:q[2],fz:q[3],j:null}));let g=0;for(let m=0;m<b.size&&g<2;m++)for(const [j,x,z] of GUNS[m])if(g<2&&has(book(b)[m],j)&&!has(b.hurt[m],j)){g++;L.push({x:x-.2,z:z-1.1,fx:x,fz:z-20,j},{x:x-1.3,z:z-.6,fx:x+9,fz:z-.6,j});}return L.slice(0,max(2,min(6,Math.round(((mil(b.i)||{soldiers:60}).soldiers||0)*.11))));}
  function cover(b){const L=[[13,37.5],[44.5,38.2],[3,45],[55,45],[2.5,3],[8,16.5]];if(b.size>1)L.push([16,61],[16,91],[103,64],[111.6,64],[70,98],[112,95],[60,100],[126,60]);if(b.size>2)L.push([166,50],[196,50],[143,59],[232,78],[262,78],[330,3],[445,80],[300,152],[60,152]);return L.map(([x,z])=>b.at(x,z));}
  function man(b){
    if(b.cloth&&!b.cloth.done)return;
    if(!b.men){if(b.day===today()||!((mil(b.i)||{}).soldiers>0))return;b.men=[];b.due=watchList(b);if(C.comeOut)C.comeOut.base("town:"+b.i,{minX:b.x-b.plot.hx,maxX:b.x+b.plot.hx,minZ:b.z-b.plot.hz,maxZ:b.z+b.plot.hz,covers:cover(b),who:p=>p._townBase===b.i});}
    if(b.due&&F.soldier){const q=b.due[0],past=()=>{b.due.shift();if(!b.due.length)b.due=null;};if(!q)return past();const a=b.at(q.x,q.z),f=b.at(q.fx,q.fz),face=Math.atan2(f.x-a.x,f.z-a.z),p=F.soldier(over(b.i),{x:a.x,z:a.z,face},{src:"town-base",pieces:true},q.H||(q.H={}));if(!p&&q.H.J)return;past();if(p){p._townBase=b.i;p._stands=true;q.p=p;if(C.cityPostStand)safe(()=>C.cityPostStand(p,{x:a.x,z:a.z,face,kind:"sentry",relaxed:true,job:"soldier",tag:"townbase:"+b.i,radius:.7,leash:70,minStars:9}));b.men.push(q);}}
    // (whose gun it is: city/flak.js)
    if(b.fl&&C.flak&&C.flak.crew)b.fl.forEach((g,i)=>C.flak.crew("town:"+b.i,i,b.men.filter(q=>q.j===g.j&&q.p).map(q=>q.p)));
  }
  function unman(b){for(const q of b.men||[]){const p=q.p;if(!p||p.dead)continue;if(p._mount&&C.gunMount)safe(()=>C.gunMount.leave(p._mount));if(p._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(p,"off"));if(C.cityUnpostNpc)safe(()=>C.cityUnpostNpc(p));}b.men=b.due=null;if(C.comeOut)C.comeOut.drop("town:"+b.i);}
  // he is an enemy now, or no more
  function rouse(b,h){const you_=C.city&&C.city.playerActor,p0=you();for(const q of b&&b.men||[]){const p=q.p;if(!p||p.dead||p.ko>0||p._npcAttached)continue;if(!h){if(p.rage===you_){p.rage=null;p.state="walk";}}else if(!p.rage&&you_&&p0&&hyp(p.pos.x-p0.x,p.pos.z-p0.z)<150&&!(C.flak&&C.flak.duty(p))){p.rage=you_;p.state="fight";}}}
  /* NOBODY ELSE WALKS HERE. The ground is closed to whoever is scattered over the land (city/worldmap.js keep-outs), and who has strayed on
     to it all the same goes out by the gate, or is not there any more once nobody sees him. */
  let shut=null,outT=0;
  function closed(dt){
    const A=C.city&&C.city.arena;if(!A)return;if(shut!==A&&C.registerNoSpawnZone){shut=A;for(const b of B)if(b)C.registerNoSpawnZone(A,{minX:b.x-b.plot.hx-2,maxX:b.x+b.plot.hx+2,minZ:b.z-b.plot.hz-2,maxZ:b.z+b.plot.hz+2,label:"army-ground"});}
    if((outT-=dt)>0||!C.cityPeds)return;outT=2;for(const p of C.cityPeds.slice()){if(!p||p.dead||p.isPlayer||!p.pos||p._townBase!=null||p.job==="soldier"||/^(army|military)/.test(p.organization||"")||p.companion||p.recruited||p.controlled||p.rage||p.inCar||p._npcAttached||p.kind==="cop"||p.ko>0)continue;const i=F.baseAt(p.pos.x,p.pos.z);if(i<0||!B[i].size)continue;const b=B[i];if(!(p._regionLife||!p.staffPost&&!p._post&&!p._occupySrc))continue;
      if(C.cityDespawnPed&&(!C.npcMintSafe||C.npcMintSafe(p.pos.x,p.pos.z,22))&&(!C.bodyMayLeave||C.bodyMayLeave(p))){safe(()=>C.cityDespawnPed(p));continue;}const a=b.at(28,-24);p.path=null;p.finalGoal={x:a.x,z:a.z};if(p.target&&p.target.set)p.target.set(a.x,0,a.z);p.state="walk";p.pause=0;p._strollT=30;}
  }

  // ---- the guns against whoever flies here (city/flak.js) ----------------------------------------------------------------------------
  /* The drawn gun is there for ever; the one that turns and can be taken hold of stands in its place from six hundred metres on,
     where neither is more than three points high. A piece of the work each step. */
  const GUNS=[[[13,14.4,6.6,2.3],[14,36.4,31,-2.2]],[[21,45,88,-1.57],[22,96,88,-1.57]],[[15,334,41,-2.3]]];
  let ARM=null;
  function arm(b){
    if(b.fl||ARM||!C.flak||!C.flak.raise||!C.fortBattery||!C.gunMount||!ROOT||!b.size)return;const L=[],k=book(b);for(let m=0;m<b.size;m++)for(const [j,x,z,a] of GUNS[m])if(has(k[m],j)){const q=b.at(x,z),c=Math.cos(a),s=Math.sin(a);L.push({m,j,at:[q.x,q.z,Math.atan2(b.uz*c+b.vz*s,b.ux*c+b.vx*s)]});}if(!L.length)return;
    const root=new THREE.Group();root.name="town guns "+b.i;root.userData.dynamic=true;ROOT.add(root);b.gunRoot=root;b.gunCols=[];
    const id="town:"+b.i,it=C.flak.raise({id,nation:idOf(over(b.i)),root,x:b.x,z:b.z,y:0,r:[0,560,640,760][b.size],top:[0,700,800,950][b.size],at:L.map(q=>q.at),
      host:{toWorld:(x,z)=>({x,z}),solid:(x,z,w,d,y0,y1)=>{const c={minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,y0,y1,ref:null,tag:"gun:"+b.i};b.gunCols.push(c);if(C.colliderAdd)C.colliderAdd(c);else C.colliders.push(c);return c;}},
      saved:i=>has(b.hurt[L[i].m],L[i].j),save:(i,o)=>{const q=L[i];b.hurt[q.m]=o?on(b.hurt[q.m],q.j):off(b.hurt[q.m],q.j);b.fell=today();dirty=true;keep();if(o){G.angry(b);if(F.realm&&F.realm.worn)safe(()=>F.realm.worn(b.i,"base",.04));}},
      crewed:i=>G.crewed(b,L[i].j),angry:()=>!!(G.a&&G.a.b===b&&G.a.hot>0)});
    ARM={b,it,L,root};
  }
  if(C.flak&&C.flak.elsewhere)C.flak.elsewhere.push(()=>{const L=[];for(const b of B){if(!b||!b.size)continue;const k=book(b);let n=0,m=0;for(let q=0;q<b.size;q++)for(const [j] of GUNS[q])if(has(k[q],j)){n++;if(!has(b.hurt[q],j))m++;}if(m)L.push({id:"town:"+b.i,x:b.x,z:b.z,r:[0,560,640,760][b.size],share:m/n});}return L;});
  // (one piece a frame; when all of it stands the drawn ones go, in the same frame)
  function arming(){const q=ARM;if(!q)return;if(q.root.parent!==ROOT||q.b.gunRoot!==q.root){ARM=null;return;}const r=safe(()=>q.it.next(),{done:true});if(r.done){q.b.fl=q.L;ARM=null;lay(q.b);dirty=true;}}
  function disarm(b){if(!b.gunRoot)return;if(ARM&&ARM.b===b)ARM=null;if(C.flak&&C.flak.drop)C.flak.drop("town:"+b.i);if(C.colliderRemoveMany)C.colliderRemoveMany(b.gunCols);else for(const c of b.gunCols)if(C.colliderRemove)C.colliderRemove(c);if(b.gunRoot.parent)b.gunRoot.parent.remove(b.gunRoot);b.gunRoot=null;b.fl=null;b.gunCols=[];lay(b);dirty=true;}

  // ---- the board at the gate: whose ground this is ------------------------------------------------------------------------------------
  function board(b){
    const id=idOf(over(b.i));if(b.board&&b.board.parent===ROOT&&b.boardId===id||!ROOT||typeof document==="undefined")return;unboard(b);const c=document.createElement("canvas");c.width=256;c.height=128;const q=c.getContext("2d");if(!q)return;
    q.fillStyle="#e9e6da";q.fillRect(0,0,256,128);q.strokeStyle="#1f2220";q.lineWidth=4;q.strokeRect(5,5,246,118);const f=safe(()=>C.flags.texture(id).image,null);if(f&&f.width)safe(()=>q.drawImage(f,16,16,72,48));q.strokeRect(16,16,72,48);
    const name=(F.realm&&F.realm.name?F.realm.name(over(b.i)):F.places[b.i][0]).replace(/^The /,"");q.fillStyle="#1f2220";q.textAlign="left";q.textBaseline="middle";q.font="bold 34px sans-serif";q.fillText("ARMY",100,40,140);q.textAlign="center";q.font="bold 19px sans-serif";q.fillText(name,128,82,232);q.fillStyle="#a3261e";q.font="bold 17px sans-serif";q.fillText("Stop. You can't come in here without a pass.",128,106,232);
    const t=new THREE.CanvasTexture(c),g=new THREE.Group(),steel=C.cmat?C.cmat(0x4d5150):new THREE.MeshLambertMaterial({color:0x4d5150}),P=new THREE.Mesh(new THREE.PlaneGeometry(2.6,1.3),new THREE.MeshLambertMaterial({map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.06})),w=b.at(19.3,-1.1);P.position.set(0,1.75,.04);g.add(P);const B=new THREE.Mesh(new THREE.BoxGeometry(2.68,1.38,.05),steel);B.position.set(0,1.75,0);g.add(B);for(const s of [-1,1]){const m=new THREE.Mesh(new THREE.BoxGeometry(.08,2.4,.08),steel);m.position.set(s*1.05,1.2,-.05);g.add(m);}
    g.position.set(w.x,0,w.z);g.rotation.y=Math.atan2(-b.vx,-b.vz);g.name="army ground "+b.i;ROOT.add(g);b.board=g;b.boardId=id;b.boardT=t;}
  function unboard(b){const g=b.board;if(!g)return;if(g.parent)g.parent.remove(g);g.traverse(o=>{if(o.geometry)o.geometry.dispose();});g.children[0].material.dispose();b.boardT.dispose();b.board=null;}

  // ---- the flag in the middle of the post ------------------------------------------------------------------------------------------
  const flown=b=>b.flagId===idOf(over(b.i))&&(!b.flag||b.flag.parent===ROOT);
  function flag(b){const id=idOf(over(b.i));if(!C.flags||!C.flags.pole||!ROOT)return;if(b.flag&&b.flag.parent)b.flag.parent.remove(b.flag);const q=b.at(29,40),h=safe(()=>C.flags.pole(ROOT,{x:q.x,y:.55,z:q.z,height:11,finial:"ball",id}),null);b.flagId=id;b.flag=h&&(h.group||h)||null;}

  // ---- the turn of the clock ----------------------------------------------------------------------------------------------------
  let acc=0,slow=0,last=-1,hooked=false,near=null,HUM=null;
  function hook(){if(hooked||!C.cityExplosion)return;hooked=true;
    // where a town's army comes out onto the road (city/frontline.js gateOf); the fort and Kesh answer for themselves
    const g=F.armyGate;F.armyGate=id=>{const i=F.places.findIndex((p,k)=>k&&idOf(k)===id);return i>0&&B[i]?B[i].gate:g?g(id):null;};
    const f=C.cityExplosion,w=function(x,z,o){const r=f.apply(this,arguments);try{blast(+x,+z,o);}catch(e){}return r;};Object.assign(w,f);C.cityExplosion=w;}
  function step(dt){
    for(let k=LATER.length-1;k>=0;k--)if((LATER[k].t-=dt)<=0){const q=LATER.splice(k,1)[0];safe(q.f);}
    arming();if(HUM&&C.heavyVoice){const p=you();if(p)C.heavyVoice.bed("generator",.8,hyp(p.x-HUM.x,p.z-HUM.z,p.y||0),1.02);}
    acc+=dt;if(acc<.25)return;const s=acc;acc=0;if(!C.game||C.game.mode!=="city")return;hook();open_();const p0=you(),eye=C.quad&&C.quad.eye?C.quad.eye():null,p=p0&&eye||p0;if(!p)return;let b=null,bd=1e9;      // (what he looks at through a drone is there as well: systems/quadcopter.js)
    for(const q of B){if(!q)continue;const d=hyp(max(0,abs(p.x-q.x)-q.plot.hx),max(0,abs(p.z-q.z)-q.plot.hz));q.d=d;if(d<bd){bd=d;b=q;}if(q.cols&&d>520)solidOff(q);else if(!q.cols&&d<420&&q.size)solidOn(q);if(q.recs.length&&d>330&&(d>1100||!q.recs.some(r=>r.r&&!C.unseen({x:r.x,z:r.z,r:6,h:4}))))clear(q);if(q.gunRoot&&(d>900||!q.size||q.gunRoot.parent!==ROOT))disarm(q);else if(!q.fl&&d<620&&q.size)arm(q);if(q.board&&d>900)unboard(q);else if(d<700&&q.size)board(q);}
    HUM=null;if(b&&b.size&&bd<160){const m=b.size>1?1:0,j=m?14:10;if(!has(b.hurt[m],j))HUM=m?b.at(121,63):b.at(48.9,22.2);}
    if((slow-=s)<=0){slow=2;for(const q of B)if(q&&(q.size===0||!F.realm||q.d>q.most*160&&C.unseen({x:q.x,z:q.z,y:0,r:hyp(q.plot.hx,q.plot.hz),h:12})))lay(q);}      // (its tents and lorries were fewer all at once, five hundred metres down the road)
    // (one flag a step, the nearest first: sixteen countries' cloth painted at once stood a tenth of a second)
    {let w=null;for(const q of B)if(q&&q.size&&!flown(q)&&(!w||q.d<w.d)&&(!q.flag||q.flag.parent!==ROOT||C.unseen(Object.assign(q.at(29,40),{y:0,r:2,h:12}))))w=q;if(w)flag(w);}
    closed(s);for(const q of B)if(q&&q.men&&(q.d>780||!q.size))unman(q);if(b&&b.size&&bd<900)ready(b);if(b&&b.size&&bd<650)man(b);if(b&&bd<900&&C.army&&C.army.load&&!C.army.ready&&!step.asked){step.asked=true;safe(()=>C.army.load());}
    if(b&&b.size&&bd<480&&(p.y||0)<260)G.stand(b);else if(G.a&&G.a.b.d>560)G.leave();if(b&&b.size&&bd<200){park(b,p,s);}if(b&&p===p0)G.watch(b,p,s);
    const d=today();if(d!==last){last=d;for(const q of B)if(q){if(q.goneDay&&d-q.goneDay>2){q.gone=[0,0,0];q.goneDay=0;}if(q.d>420)mend(q);}}
  }
  if(C.onUpdate)C.onUpdate(38.88,step);if(C.onAlways)C.onAlways(57.2,draw);
  // a town that has grown or shrunk (realm.js tells it only when nobody looks)
  const bind=()=>{const R=F.realm;if(!R||R._bases)return;R._bases=true;if(Array.isArray(R.onSize))R.onSize.push((i,what)=>{if(what==="base"&&B[i])lay(B[i]);});};if(C.onUpdate)C.onUpdate(38.87,bind);
  F.baseBlast=blast;for(const b of B)if(b)b.state=()=>({size:b.size,here:b.here.slice(),hurt:b.hurt.slice(),real:b.recs.filter(r=>r.r).length,men:G.a&&G.a.b===b?G.a.F.length:0,hot:G.a&&G.a.b===b?G.a.hot:0,solids:b.cols?b.cols.length:0,guns:b.fl?b.fl.length:0,watch:(b.men||[]).filter(q=>q.p&&!q.p.dead).length,asleep:G.a&&G.a.b===b?G.a.M.filter(q=>q.bed).length:0});
  C.baseStats=()=>({drawn:shown,pools:POOL.filter(Boolean).length,triangles:POOL.reduce((n,M,k)=>n+(M&&M.visible?M.count*GEO[Math.floor(k/6)].tris[(k%6)>>1]:0),0),kB:Math.round(GEO.reduce((n,g)=>n+(g?g.A.position.count*24+(g.near.count+g.far.count+g.air.count)*2:0),0)/1024),near:G.a?G.a.b.i:-1});
  F._bases={lay,draw,step,blast,mend,G,geometry,book,has};
})(window.CBZ);

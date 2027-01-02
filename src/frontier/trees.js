/* What grows in Frontier.

   Woods round the towns and on the range, groves, orchards, sage and the odd dead cottonwood in dry country. One geometry a
   kind, instanced in cells so the ones behind you are not drawn; each tall kind is whole near by (flora.js) and its own picture from afar.

     F.grow(root, kind, points)   kind: flora.js's painted ones, "palm" | "sage" | "dead"
                                  points [{x, y, z, h, tint}]
     F.highWood(root)             the wood on the Frostback Range, near and far
     F.treesFor(root, i)          the woods round drawn town i (towns.js `woods`):
                                  up the slope as far as a tree can stand, thick
                                  in the hollows, none on a road, a lot or a cliff */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const GEO={},CELL=340;let MAT=null;      // (a cell is a draw; 340 m cuts desktop near-tree draw calls ~3-4x with identical trees)
  const mix=(a,b,t)=>a+(b-a)*t;
  function build(tris){                                   // [[x,y,z,r,g,b] x3 ...]
    const g=new THREE.BufferGeometry(),n=tris.length,p=new Float32Array(n*3),c=new Float32Array(n*3);
    tris.forEach((v,i)=>{p.set(v.slice(0,3),i*3);c.set(v.slice(3),i*3);});
    g.setAttribute("position",new THREE.BufferAttribute(p,3));g.setAttribute("color",new THREE.BufferAttribute(c,3));g.computeVertexNormals();
    // a whorl is lit like foliage: its faces lean up
    const q=g.attributes.normal;for(let i=0;i<n;i++){const y=q.getY(i)*.6+.4,x=q.getX(i),z=q.getZ(i),L=Math.hypot(x,y,z)||1;q.setXYZ(i,x/L,y/L,z/L);}
    return g;
  }
  const seeded=s=>()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};
  /* THE SIGHT TO A SIGN. A board by the highway (places.js F.roadSigns) is read from the road a long way off, at a slant, and the
     wood stands off the highway by 13 to 17 m: just past the board's edge, a fir hid its outer third. None stands in front of one,
     the width of the board and three metres more, for as far as one reads it. */
  const sightOfSign=(x,z)=>{for(const s of F.roadSigns?F.roadSigns():[]){const u=x-s.x,v=z-s.z;if(u*u+v*v>25600)continue;const a=u*s.nx+v*s.nz;if(a>-3&&a<150&&Math.abs(-u*s.nz+v*s.nx)<s.w/2+3.5)return true;}return false;};
  function trunk(T,r0,r1,h,col,lean){for(let i=0;i<5;i++){const a=i/5*6.2832,b=(i+1)/5*6.2832,l=lean||0,A=[Math.cos(a)*r0,0,Math.sin(a)*r0],B=[Math.cos(b)*r0,0,Math.sin(b)*r0],D=[Math.cos(a)*r1+l,h,Math.sin(a)*r1],E=[Math.cos(b)*r1+l,h,Math.sin(b)*r1];T.push([...A,...col],[...D,...col],[...B,...col],[...B,...col],[...D,...col],[...E,...col]);}}
  // Rosettes and sprays share their joints across faces. Index them once
  // when growing the species, not for each instance.
  function indexed(T){
    const ids=new Map(),v=[],index=[];
    for(const p of T){if(!ids.has(p)){ids.set(p,v.length);v.push(p);}index.push(ids.get(p));}
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(v.flatMap(p=>p.slice(0,3)),3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(v.flatMap(p=>p.slice(3)),3));
    g.setIndex(index);g.computeVertexNormals();g._shared=true;return g;
  }
  // Sage grows as a low woody mound. Fine silver leaves along each branch
  // fade first, leaving the same stems and crowns against the landscape.
  function sage(){
    const core=[],fine=[],r=seeded(12),tau=Math.PI*2;
    const root=[0,0,0,.061,.04,.024];
    function spray(T,p,a,len,rise,w,k){
      const x=Math.cos(a),z=Math.sin(a);
      const at=(d,l,y,c)=>[p[0]+x*d-z*l,p[1]+y,p[2]+x*l+z*d,...c];
      const l=at(len*.57,w,rise*.66,[.162*k,.201*k,.106*k]);
      const u=at(len*.63,-w,rise*.59,[.123*k,.159*k,.097*k]);
      const tip=at(len,w*.22,rise,[.305*k,.34*k,.214*k]);
      if(T===core)T.push(p,l,tip,p,tip,u);
      else{
        const lip=at(len*.95,-w*.5,rise*.956,[.275*k,.298*k,.19*k]);
        T.push(p,l,tip,p,tip,lip,p,lip,u);
      }
    }
    for(let i=0;i<7;i++){
      const a=i*2.4+r()*.42,x=Math.cos(a),z=Math.sin(a);
      const reach=i===0?.018:.083+.135*r(),h=.39-reach*.78+r()*.065;
      const joint=[x*reach,h,z*reach,.11,.132,.063];
      const l=[x*.024-z*.014,0,z*.024+x*.014,.121,.086,.052];
      const u=[x*.024+z*.014,0,z*.024-x*.014,.098,.074,.044];
      core.push(root,l,joint,l,u,joint,u,root,joint);
      for(const side of [-1,1])spray(core,joint,a+side*(.68+r()*.71),.07+r()*.051,.095+r()*.055,.032+r()*.013,.82+r()*.41);
      for(let j=0;j<4;j++){
        const t=.46+.18*j;
        const p=j===3?joint:l.map((v,k)=>mix(v,joint[k],t));
        for(let k=0;k<3;k++){
          const b=a+j*1.63+k*tau/3+r()*.38;
          const len=.076+r()*.07,up=.033+r()*.075;
          spray(fine,p,b,len,up,.014+r()*.013,.73+r()*.65);
        }
      }
    }
    GEO.sageTips=indexed(fine);
    return indexed(core);
  }
  const LOW={sage:1};                       // (ground cover: no shadow, nothing to walk into)
  // a dead cottonwood: what is left of a tree that was grown (world/vegetation.js grow), stem, limbs and a few forks, each tapering out of the last
  function dead(){
    const V=C.vegetationKit,S=V.grow({seed:0x6005,h:1,rBase:.044,rMid:.031,rTop:.007,flare:.03,rings:[-.02,.05,.46,1],sway:.05,kick:.30,limbs:4,lo:.36,hi:.78,wide:1.05,steep:.62,len:.56,share:.70,gnarl:.36,lift:.10}),L=[];let n=4;
    for(const b of S.b)if(!b.level)L.push({S,b,sides:4,around:1,metres:1});else if(b.level===1)L.push({S,b,pick:[0,2,3],sides:3,around:1,metres:1});else if(n-->0)L.push({S,b,pick:[0,2],sides:3,around:1,metres:1});
    const g=V.timber(L,y=>.128*(.80+.34*Math.min(1,Math.max(0,y))));g.deleteAttribute("uv");
    const c=g.attributes.color;for(let i=0;i<c.count;i++)c.setXYZ(i,c.getX(i),c.getX(i)*.855,c.getX(i)*.70);      // (bark long gone: grey, paler where the sun has been at it)
    return g;
  }
  // a coconut palm: a trunk with a lean to it, a crown of fronds that droop
  function palm(){
    const T=[],r=seeded(19),c=[.180,.142,.098];let p=[0,0,0],w=.030;
    for(let i=0;i<6;i++){const q=[p[0]+.014+i*.006,p[1]+.155,p[2]+.004*i],v=w*.90;for(let k=0;k<6;k++){const a=k/6*6.2832,b=(k+1)/6*6.2832,A=[p[0]+Math.cos(a)*w,p[1],p[2]+Math.sin(a)*w],B=[p[0]+Math.cos(b)*w,p[1],p[2]+Math.sin(b)*w],D=[q[0]+Math.cos(a)*v,q[1],q[2]+Math.sin(a)*v],E=[q[0]+Math.cos(b)*v,q[1],q[2]+Math.sin(b)*v],d=i%2?c:c.map(x=>x*.82);T.push([...A,...d],[...D,...d],[...B,...d],[...B,...d],[...D,...d],[...E,...d]);}p=q;w=v;}
    /* a frond is a rib that arches over, and a comb of blades off both its sides: each blade leaves the rib by a broad foot that meets
       the next one's, points on toward the tip and hangs, the longest a third of the way out */
    const N=C.deviceClass==="phone"?9:12,M=8;
    for(let f=0;f<N;f++){
      const a=f/N*6.2832+r()*.3,L=.41+.10*r(),ca=Math.cos(a),sa=Math.sin(a),low=f%3===0?.34:0,h=.26+.34*r()-low,hang=2.05+.45*r()-low*.5,st=L/M;let q=[p[0],p[1],p[2]];
      for(let k=0;k<M;k++){
        const u=(k+.5)/M,e=h-hang*Math.pow(u,1.25),n=[q[0]+ca*Math.cos(e)*st,q[1]+Math.sin(e)*st,q[2]+sa*Math.cos(e)*st],w=.128*Math.sin(Math.PI*Math.min(1,.17+u*.80))+.014,g=.74+.34*u,A=[...q,.074*g,.140*g,.046*g],D=[...n,.086*g,.160*g,.050*g];
        for(const s of [-1,1])T.push(A,D,[n[0]-sa*w*.86*s+ca*w*.50*Math.cos(e),n[1]-w*(.42+.20*r()),n[2]+ca*w*.86*s+sa*w*.50*Math.cos(e),.118*g,.205*g,.062*g]);
        q=n;
      }
    }
    for(let i=0;i<4;i++){const a=i*1.57,x=p[0]+Math.cos(a)*.03,z=p[2]+Math.sin(a)*.03,y=p[1]-.03,s=.022,k=[.16,.105,.05];T.push([x,y+s,z,...k],[x+s,y-s,z,...k],[x-s*.5,y-s,z+s,...k],[x,y+s,z,...k],[x-s*.5,y-s,z+s,...k],[x-s*.5,y-s,z-s,...k]);}
    return build(T);
  }
  const TALL={fir:1,firSnow:1,apple:1,palm:1,cypress:1,lime:1,oak:1,oakGold:1,juniper:1};      // (these stand to the end of the air)
  const shape=k=>{const g=GEO[k]||(GEO[k]=KIND[k]());g._shared=true;return g;};
  // (what a leaf or a needle tree looks like near by is painted: flora.js. The palm, the dead one, the cactus and the ground cover are solids)
  const FL=F.flora||{},KIND={palm,sage,dead};for(const k in FL)KIND[k]=()=>FL[k].geo();
  const own={};
  // what stands in the mountain's shadow, by its foot (world/range_land.js)
  const shaded=F.inHillShade=sh=>F.rangeShade?.foot(sh,"uShift");
  /* a crown is round for the light: what one sees of any card is turned to the eye as well, so no card's edge shows where two cross.
     Its roofs are for whoever looks down on it, or up into it: from the side one would see the facets of a tent */
  const TURN=.55,round=sh=>{sh.vertexShader=sh.vertexShader.replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
#if defined(USE_INSTANCING) && defined(USE_MAP)
vec3 toEye=cameraPosition-(modelMatrix*vec4(instanceMatrix[3].xyz,1.0)).xyz; toEye.y-=0.6*instanceMatrix[1].y; float lookDown=abs(toEye.y)/(length(toEye)+0.001);
if(uv.y<=0.667)objectNormal+=${TURN}*normalize(vec3(toEye.x,0.001,toEye.z)*mat3(instanceMatrix));
#endif`).replace("#include <normal_vertex>",`#include <normal_vertex>
#if defined(USE_INSTANCING) && defined(USE_MAP)
vNormal=transformedNormal;                          // (made one long in the picture, not here: at the stem two cards would differ, a line down the crown)
#endif`).replace("#include <begin_vertex>",`#include <begin_vertex>
#if defined(USE_INSTANCING) && defined(USE_MAP)
if(uv.y>0.667)transformed.xz*=smoothstep(0.10,0.42,lookDown);
#endif`);};
  /* (the cards' back is lit as their front, and their cut edge is hard: no sorting. One that is looked at along its edge is a smear
     of leaves with a line down the crown beside it: it goes, leaf by leaf, and those across it are the tree) */
  const whole=sh=>{sh.fragmentShader=sh.fragmentShader.replace("#include <normal_fragment_begin>",THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing\s*\?\s*1\.0\s*:\s*-\s*1\.0/,"1.0"))
    .replace("#include <alphatest_fragment>",`#ifdef USE_MAP
if(vMapUv.y<=0.667){ vec3 cn=cross(dFdx(vViewPosition),dFdy(vViewPosition)); float side=abs(dot(cn,vViewPosition))/(length(cn)*length(vViewPosition)+1e-9);
if(smoothstep(0.16,0.44,side)<fract(sin(dot(floor(vMapUv*vec2(46.0,110.0)),vec2(12.9898,78.233)))*43758.5453))discard; }
#endif
#include <alphatest_fragment>`);};
  /* EVERY TREE STANDS FROM THE START, AND FROM AFAR IT IS ITS OWN PICTURE. Past SWAP a tree was sixteen triangles, a paper cone or a
     faceted ball: from a plane the whole country was cones, and one saw each turn into a tree as one came down on it. Now the
     far one is the near one, painted from sixty-four sides when the world is made (world/treelod.js bake) and drawn on one
     quad turned to the eye: same leaves, same light, two triangles. They pass into each other over BAND metres.
     A grove's near trees are never parked (farLod, core/slice.js isHorizon): from an aircraft the streamer brings nothing back, the
     pictures gave way within REACH to trees that were not there, and a bare patch flew along under the plane.
     A town's near trees are laid by the streamer (core/citystream.js: from an aircraft never) and the picture stands in for
     them till then. far: false, the pictures are there already (F.farWoodsSteps).
     THE WHOLE TREES ARE A BALL round the eye, REACH every way: high up, what lies below is as far as what lies ahead. */
  const phone=C.deviceClass==="phone",REACH=phone?300:430,BAND={value:phone?110:150},NEAR=REACH+BAND.value/2+20,SWAP={value:REACH},END={value:680};let ending=false;
  // a kind's picture, and the stuff it is drawn with. `ready`: a town's, or for all
  const PIC={},ALL={value:1};
  function picture(kind){
    if(PIC[kind]!==undefined)return PIC[kind];
    const TL=C.treeLod,m=nearOf(kind),rec=TL&&TL.bake("frontier "+kind,[{geometry:shape(kind),material:m,matrix:new THREE.Matrix4(),slot:0,twoSided:!FL[kind],turn:FL[kind]?TURN:0}],{size:512});
    if(rec)TL.ready(rec);const g=rec&&TL.quad(rec);if(g)g._shared=true;return PIC[kind]=g?{rec,g}:null;
  }
  const FARMAT=new Map();
  function farStuff(kind,ready,wood){
    const id=kind+(wood?"|wood":""),P=picture(kind);let L=FARMAT.get(ready);if(!L)FARMAT.set(ready,L={});if(L[id])return L[id];
    if(!ending){ending=true;C.onAlways?.(94.06,()=>{const V=C.sight&&C.sight();if(V)END.value=Math.max(V.horizon,Math.min(1340,V.camFar-60));});}      // (as far as the hill they stand on, land.js LIM: they went out at the fog's end, three hundred metres before it, and a ridge grew its wood in dots)
    const m=new THREE.MeshPhongMaterial({color:0xffffff,specular:0,shininess:1,name:"frontier-trees-far-"+kind});
    F.highAir?.(m,sh=>{C.treeLod.dress(sh,P.rec);shaded(sh);},"frontier-trees-picture-2",true);m.userData.cbzInstanceBounded=true;
    // (they dissolve before the end of the air, not of the ground's haze: highAir's own number, read from here)
    const was=m.onBeforeCompile,air=m.userData.air;m.onBeforeCompile=function(sh,r){was.call(this,sh,r);if(sh.uniforms.uSeen)sh.uniforms.uSeen=END;};
    if(air)m.userData.air=(y,d,x,z)=>{const q=air(y,d,x,z),t=Math.max(0,Math.min(1,(d/END.value-.82)/.16));q.out=t*t*(3-2*t);return q;};
    if(wood)m.userData._cbzFogScaled=true;                                      // (no fog takes the wood on the range, so no one leaves it out for the fog's sake)
    C.sightFade(m,"far",{anchor:"instance",ball:true,swap:SWAP,band:BAND,ready});return L[id]=m;
  }
  // (no graphics to paint a picture with, as in a check: only the near ones are laid)
  const pictured=kind=>TALL[kind]&&C.sightFade&&!!picture(kind);
  function growFar(root,kind,points,ready,wood){const L=lay(root,kind,picture(kind).g,farStuff(kind,ready||ALL,wood),points,1700,"Frontier "+(wood?"wood":kind)+", far");for(const m of L){m.castShadow=false;m.userData.dynamic=true;m.raycast=CBZ.noRay;}return L;}
  F.grow=(root,kind,points,opt)=>{
    if(!points.length)return 0;
    if(pictured(kind)){
      for(const m of lay(root,kind,shape(kind),nearOf(kind),points,CELL,"Frontier "+kind)){m.userData.drawDist=NEAR;if(opt&&opt.near)opt.near.push(m);else m.userData.farLod="near";}
      if(!opt||opt.far!==false)growFar(root,kind,points);
      return points.length;
    }
    const geo=GEO[kind]||(GEO[kind]=KIND[kind]());geo._shared=true;MAT||(MAT=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,name:"frontier-trees"}));if(!MAT.userData.air){leaf(MAT,true);C.softEdge?.(MAT);}
    /* (these have no far form: each cell thins out where its tallest is a pixel high, core/sight.js, and at nine hundred metres at the
       latest, before the land it stands on can come: core/sight.js `build`) */
    const ph=(self.innerHeight||800)/(2*Math.tan(((C.camera&&C.camera.fov)||60)*Math.PI/360));
    for(const m of lay(root,kind,geo,MAT,points,CELL,"Frontier "+kind)){let h=0;const e=m.instanceMatrix.array;for(let i=0;i<m.count;i++)h=Math.max(h,Math.hypot(e[i*16+4],e[i*16+5],e[i*16+6]));m.userData.softEnd=Math.min(900,Math.round(h*(LOW[kind]?1.3:1)*ph));}
    if(kind==="sage"){
      // Keep the same placement at both distances. Small leaves
      // dissolve into their own crowns before the detail cells drop.
      const reach=phone?32:48;
      for(const m of lay(root,kind,GEO.sageTips,MAT,points,96,"Frontier sage detail"))m.userData.drawDist=m.userData.softEnd=reach;
    }
    return points.length;
  };
  // (what stands high stands in the mountain's air: land.js. It moves no corner, so what is out of view is still left out)
  // (a kind that is painted has a material of its own; the solids share one)
  const nearOf=k=>{const t=FL[k]?k:"";if(own[t])return own[t];const m=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,name:"frontier-trees-near"+t});if(t){m.map=FL[k].map();m.alphaTest=.45;}leaf(m,false,t);C.sightFade&&C.sightFade(m,"near",{anchor:"instance",ball:true,swap:SWAP,band:BAND});return own[t]=m;};
  const leaf=(m,seen,card)=>{F.highAir?.(m,sh=>{if(card){whole(sh);round(sh);}shaded(sh);},(seen?"frontier-trees-7":"frontier-wood-7")+(card?"c":""),seen);m.userData.cbzInstanceBounded=true;return m;};
  function lay(root,kind,geo,MAT,points,CELL,name){
    const cells=new Map(),out=[];for(const p of points){const k=Math.floor(p.x/CELL)+","+Math.floor(p.z/CELL);let a=cells.get(k);if(!a)cells.set(k,a=[]);a.push(p);}
    const q=new THREE.Object3D(),c=new THREE.Color(),wide=LOW[kind]?1:1.08;
    for(const a of cells.values()){
      const m=new THREE.InstancedMesh(geo,MAT,a.length);
      a.forEach((p,i)=>{const s=C.hash01?C.hash01(p.x,p.z,0x51):.5;q.position.set(p.x,p.y-(LOW[kind]?.04:.02*p.h+.15),p.z);q.rotation.set((s-.5)*(kind==="palm"?.16:.05),s*6.28,(s*7%1-.5)*.05);q.scale.set(p.h*wide*(.86+.3*(s*3%1)),p.h,p.h*wide*(.86+.3*(s*3%1)));q.updateMatrix();m.setMatrixAt(i,q.matrix);const t=p.tint==null?1:p.tint;m.setColorAt(i,c.setRGB(t,t,t));});
      m.name=name;m.userData.tree=kind;if(!LOW[kind]){STAND.push(hold(m));if(DOWN.size)a.forEach((p,i)=>{const D=DOWN.get(spot(p.x,p.z));if(D){m.getMatrixAt(i,TM);m.setMatrixAt(i,lie(TM,D));}});}
      out.push(m);m.computeBoundingSphere();m.castShadow=!LOW[kind]&&C.deviceClass!=="phone"&&name!=="Frontier wood"&&!/far$/.test(name);root.add(m);if(C.putAway)C.putAway(m);
    }
    return out;
  }
  /* ONE IS STRUCK, AND GOES OVER (a wing, a piece of a wreck, a machine that flies too low: CBZ.treesStruck, asked by
     city/airbreak.js and city/playeraircraft.js). It is the very instance that stands there, near form and far, turned about
     its foot: no other tree is made, no draw is added, and it lies there from then on, also when its cell is laid again. The
     near one falls in view; the far one, a few pixels of it, lies when the near one does. */
  const STAND=[],DOWN=new Map(),FALLS=[],TM=new THREE.Matrix4(),TR=new THREE.Matrix4(),AX=new THREE.Vector3(),hold=m=>typeof WeakRef==="undefined"?{deref:()=>m}:new WeakRef(m),spot=(x,z)=>Math.round(x*4)+","+Math.round(z*4);
  // D {ax, az: the axis it turns about, a: how far it is over}
  const lie=(m,D)=>{const e=m.elements,x=e[12],y=e[13],z=e[14];m.premultiply(TR.makeRotationAxis(AX.set(D.ax,0,D.az),D.a));m.setPosition(x,y+.12*Math.sin(D.a),z);return m;};
  const put=(m,i)=>{const q=m.instanceMatrix;if(q.addUpdateRange)q.addUpdateRange(i*16,16);q.needsUpdate=true;};
  function strike(o){
    let n=0;const r=o.r||1,most=o.most||6;
    for(let k=STAND.length-1;k>=0&&n<most;k--){
      const m=STAND[k].deref();if(!m||!m.count||!m.instanceMatrix.array||m.instanceMatrix.array.length<m.count*16){if(!m||!m.count)STAND.splice(k,1);continue;}
      const s=m.boundingSphere;if(!s||Math.hypot(s.center.x-o.x,s.center.z-o.z)>s.radius+r)continue;let up=false;for(let p=m;p;p=p.parent)if(p===C.scene){up=true;break;}if(!up)continue;
      const e=m.instanceMatrix.array,far=/far$/.test(m.name);
      for(let i=0;i<m.count&&n<most;i++){
        const j=i*16,x=e[j+12],z=e[j+14],dx=x-o.x,dz=z-o.z;if(dx*dx+dz*dz>r*r)continue;const y=e[j+13],h=Math.hypot(e[j+4],e[j+5],e[j+6]);if(o.low>y+h*.9||o.top!=null&&o.top<y)continue;
        const key=spot(x,z);let D=DOWN.get(key);if(D)continue;if(DOWN.size>600)DOWN.delete(DOWN.keys().next().value);
        const oX=o.radial?dx||.01:o.dx,oZ=o.radial?dz:o.dz,l=Math.hypot(oX,oZ)||1,g=F.height?(F.height(x+oX/l*h*.7,z+oZ/l*h*.7)-F.height(x,z))/(h*.7):0;      // (radial: a blast, away from it)
        // (over the way the thing went, down to the slope that is there; its limbs keep it a hand off the ground)
        DOWN.set(key,D={ax:oZ/l,az:-oX/l,a:0,end:Math.max(.9,Math.min(1.95,Math.PI/2-.09-Math.atan(g)))});FALLS.push({x,z,h,D,w:.35+Math.min(1.6,(o.v||10)*.02),near:far?null:[m,i,m.matrixWorld&&new THREE.Matrix4().fromArray(e,j)],far:null,looked:false});n++;
        for(const L of TILES.values())for(const t of L)if(Math.abs((t.minX+t.maxX)/2-x)<.05&&Math.abs((t.minZ+t.maxZ)/2-z)<.05)t.gone=true;
        if(C.colliders&&C.queryCollidersNear)for(const c of C.queryCollidersNear(x,z,.5,[]))if(c.noCam&&Math.abs((c.minX+c.maxX)/2-x)<.05&&Math.abs((c.minZ+c.maxZ)/2-z)<.05&&C.colliderRemove)C.colliderRemove(c);
        if(C.debris&&C.debris.chips)try{C.debris.chips(x,y+Math.min(3,h*.2),z,{kind:"wood",color:0x6b5136,count:7,power:1,dir:{x:oX/l,y:.5,z:oZ/l},spread:.9,dust:false});}catch(e){}
        if(C.sfxAt)try{C.sfxAt("crash",x,z,{volume:.5,pitch:.6});}catch(e){}
      }
    }
    return n;
  }
  // its other forms (the far one, and the near one if the far was found first), once
  function others(f){for(const w of STAND){const m=w.deref();if(!m||!m.count||!m.instanceMatrix.array||f.near&&m===f.near[0])continue;const s=m.boundingSphere;if(!s||Math.hypot(s.center.x-f.x,s.center.z-f.z)>s.radius)continue;const e=m.instanceMatrix.array;if(e.length<m.count*16)continue;for(let i=0;i<m.count;i++)if(Math.abs(e[i*16+12]-f.x)<.13&&Math.abs(e[i*16+14]-f.z)<.13){const q=[m,i,new THREE.Matrix4().fromArray(e,i*16)];if(/far$/.test(m.name))f.far=q;else f.near=q;break;}}}
  (C.treeBreakers||(C.treeBreakers=[])).push(strike);
  C.onUpdate?.(33.75,dt=>{
    dt=Math.min(dt||0,.05);for(let k=FALLS.length-1;k>=0;k--){const f=FALLS[k],D=f.D;if(!f.looked){f.looked=true;others(f);}
      f.w+=14.7/Math.max(4,f.h)*Math.sin(Math.max(.06,D.a))*dt;D.a+=f.w*dt;let done=false;if(D.a>=D.end){D.a=D.end;if(f.n||f.w<.5){done=true;}else{f.n=1;f.w*=-.16;if(C.cityDustKick)try{C.cityDustKick(f.x-D.az*f.h*.6,F.height?F.height(f.x,f.z):0,f.z+D.ax*f.h*.6,.9);}catch(e){}}}
      for(const q of [f.near,done?f.far:null])if(q&&q[0].count>q[1]&&q[0].instanceMatrix.array.length>=q[0].count*16){q[0].setMatrixAt(q[1],lie(TM.copy(q[2]),D));put(q[0],q[1]);}
      if(done)FALLS.splice(k,1);}
  });
  /* A CAR IN THE WOODS. Nobody walks into the trees out there, so they have no boxes in the world's list: ten thousand of them,
     for nobody. What drives asks for those it is about to reach (city/vehicles.js, CBZ.trunksNear), forty metres of country at a time,
     made of the very instances that stand there and kept till the woods are laid anew. */
  const BOLE={fir:.0165,firSnow:.0165,apple:.028,palm:.022,cypress:.014,lime:.018,oak:.026,oakGold:.026,juniper:.026,dead:.03},TILE=40,TILES=new Map();let laid=-1;
  const felled=(x,z)=>({fall:(dx,dz,v)=>strike({x,z,r:.4,low:-1e4,top:1e4,dx,dz,v,most:1})});
  // (which of a drawing's trees stand on which tile, read once: each new tile went through every tree of the wood round it)
  const CELLS=new WeakMap(),cellsOf=m=>{
    let M=CELLS.get(m);if(M&&M.length===m.count)return M;M=new Float64Array(m.count);const e=m.instanceMatrix.array;
    // (tile and tree in one number, in order: a Map with a list a tile stood at over 1 MB)
    for(let k=0;k<m.count;k++)M[k]=(Math.floor(e[k*16+12]/TILE)*100003+Math.floor(e[k*16+14]/TILE))*1048576+k;
    M.sort();CELLS.set(m,M);return M;
  };
  const treesOn=(m,id)=>{const M=cellsOf(m),from=id*1048576,to=from+1048576,out=[];let a=0,b=M.length;while(a<b){const h=(a+b)>>1;if(M[h]<from)a=h+1;else b=h;}for(;a<M.length&&M[a]<to;a++)out.push(M[a]-from);return out;};
  function tile(i,j){
    const L=[],x0=i*TILE,z0=j*TILE,seen=new Set(),cx=x0+TILE/2,cz=z0+TILE/2;
    for(const w of STAND){
      const m=w.deref();if(!m||!m.count||!m.instanceMatrix.array||m.instanceMatrix.array.length<m.count*16)continue;const s=m.boundingSphere;if(!s||Math.abs(s.center.x-cx)>s.radius+TILE||Math.abs(s.center.z-cz)>s.radius+TILE)continue;
      const at=treesOn(m,i*100003+j);if(!at.length)continue;const e=m.instanceMatrix.array,b=BOLE[m.userData.tree]||.02;
      for(const k of at){
        const q=k*16,x=e[q+12],z=e[q+14];if(x<x0||x>=x0+TILE||z<z0||z>=z0+TILE)continue;const id=spot(x,z);if(seen.has(id)||DOWN.has(id))continue;seen.add(id);
        const h=Math.hypot(e[q+4],e[q+5],e[q+6]),r=b*h,y=e[q+13];if(!(h>1.5))continue;
        const c={minX:x-r,maxX:x+r,minZ:z-r,maxZ:z+r,y0:y-1,y1:y+h*.7,noCam:true,give:C.standing.trunk(r,h),how:null};c.how={fall:(dx,dz,v)=>{c.gone=true;strike({x,z,r:.4,low:-1e4,top:1e4,dx,dz,v,most:1});}};L.push(c);
      }
    }
    return L;
  }
  // (one that has a box in the list is met there)
  const boxed=c=>{const x=(c.minX+c.maxX)/2,z=(c.minZ+c.maxZ)/2;for(const k of C.queryCollidersNear(x,z,.4,NEARBY))if(k.how&&Math.abs((k.minX+k.maxX)/2-x)<.06&&Math.abs((k.minZ+k.maxZ)/2-z)<.06)return true;return false;},NEARBY=[];
  function trunksNear(x,z,r,out){
    if(!C.standing)return;if(laid!==STAND.length||TILES.size>48){TILES.clear();laid=STAND.length;}
    const a=Math.floor((x-r)/TILE),b=Math.floor((x+r)/TILE),c=Math.floor((z-r)/TILE),d=Math.floor((z+r)/TILE);
    for(let i=a;i<=b;i++)for(let j=c;j<=d;j++){
      const k=i*100003+j;let L=TILES.get(k);if(!L)TILES.set(k,L=tile(i,j));
      for(let n=0;n<L.length;n++){const t=L[n];if(t.gone||t.maxX<x-r||t.minX>x+r||t.maxZ<z-r||t.minZ>z+r)continue;if(t.boxed==null)t.boxed=boxed(t);if(!t.boxed)out.push(t);}
    }
  }
  (C.trunksNear||(C.trunksNear=[])).push(trunksNear);
  F.treesDown=()=>({down:DOWN.size,falling:FALLS.length,cells:STAND.length});
  /* THE WOOD ON THE RANGE. The mountain was grass, then rock, with a fir here and there. Where the land is painted as wood from
     afar (land.js woodOf, the one formula) firs stand: near ones whole, and from SWAP on their pictures, a
     few hundred to a draw, seen from any town. They pass into each other by the game's own crossfade (core/sight.js). */
  const HIGH=[-2700,2300,-3060,-1180];
  /* (no trunk within 1.8 m of another: what a jittered row now and then puts there is one tree twice, bough in bough, and its boughs
     flickered through each other. Of any kind and out of any wood: the groves of the open land, life.js, stood first, and a town's
     wood and the range's grow between them) */
  let GROVES=new Map();
  const cell=v=>Math.floor(v/1.8),at=(a,b)=>(a+8192)*16384+b+8192,trunkBy=(G,p)=>{const a=cell(p.x),b=cell(p.z);for(let i=-1;i<2;i++)for(let j=-1;j<2;j++){const q=G.get(at(a+i,b+j));if(q&&(q.x-p.x)**2+(q.z-p.z)**2<3.24)return true;}return false;};
  const spaced=(L,own)=>L.filter(p=>{if(sightOfSign(p.x,p.z)||trunkBy(GROVES,p)||own!==GROVES&&trunkBy(own,p))return false;own.set(at(cell(p.x),cell(p.z)),p);return true;});
  // is there a tree of the open land's or a town's within r of (x, z)? A billboard stands where there is none (city/highwayboards.js)
  F.trunkNear=(x,z,r)=>{const a=cell(x),b=cell(z),n=Math.ceil(r/1.8);for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++)for(const G of [GROVES,TRUNKS]){const q=G.get(at(a+i,b+j));if(q&&Math.hypot(q.x-x,q.z-z)<r)return true;}return false;};
  F.spaceGroves=woods=>{GROVES=new Map();for(const k in woods)woods[k]=spaced(woods[k],GROVES);if(C.packMap)GROVES=C.packMap(GROVES);};
  F.highWoodSteps=function*(root){
    if(!F.woodAt)return 0;
    const phone=C.deviceClass==="phone",step=phone?13:11,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,pts={fir:[],firSnow:[]},lifts=[];
    for(let i=0;i<F.places.length;i++)if(F.layoutOf?.(i)?.def.ski&&F.liftLine)lifts.push(F.liftLine(i));
    for(let gx=HIGH[0];gx<HIGH[1];gx+=step){yield;for(let gz=HIGH[2];gz<HIGH[3];gz+=step){
      const x=gx+(H(gx,gz,0x71)-.5)*step*1.3,z=gz+(H(gz,gx,0x72)-.5)*step*1.3,y=F.height(x,z);if(y<34||y>285)continue;
      // (its lower edge is what one stands before: a wall of trees there, and over it, where only the tips show, two in three)
      if(H(x,z,0x77)>.64+.36*Math.max(0,Math.min(1,(128-y)/50)))continue;
      if(F.woodAt(x,z)<.35+.4*H(x,z,0x73))continue;                 // (land this high is clear of every road, lot and shore: world.js levels it there)
      if(F.reservedAt?.(x,z,6)||(F.cuts||[]).some(c=>c(x,z)))continue;const q=F.pisteAt&&F.pisteAt(x,z);if(q&&q.k>.3)continue;
      if(lifts.some(l=>{const a=(x-l.a[0])*l.u[0]+(z-l.a[1])*l.u[1],b=Math.abs(-(x-l.a[0])*l.u[1]+(z-l.a[1])*l.u[0]);return a>-20&&a<l.L+20&&b<8;}))continue;
      // (they grow smaller toward the tree line)
      pts[F.climate(x,z).s<-1900+120*H(x,z,0x74)?"firSnow":"fir"].push({x,y,z,h:(10+10*H(x,z,0x75))*(1-.45*Math.max(0,Math.min(1,(y-120)/150))),tint:.74+.42*H(x,z,0x76)});
    }}
    const own=new Map();for(const k in pts){
      if(!pts[k].length)continue;yield;pts[k]=spaced(pts[k],own);const pic=pictured(k);
      for(const m of lay(root,k,shape(k),nearOf(k),pts[k],240,"Frontier wood"))if(pic){m.userData.drawDist=NEAR;m.userData.farLod="near";}
      if(pic){yield;growFar(root,k,pts[k],null,true);}
    }
    return pts.fir.length+pts.firSnow.length;
  };
  F.highWood=root=>{const it=F.highWoodSteps(root);let r=it.next();while(!r.done)r=it.next();return r.value;};
  F.treesFor=(root,i)=>{const it=F.treesForSteps(root,i);let r=it.next();while(!r.done)r=it.next();return r.value;};
  /* THE WOODS OF THE TOWNS, FROM AFAR: where their trees stand is asked while the world is built, and all of them stand in their
     far form. When a town's own are laid (treesForSteps, as one comes near) and in the scene, theirs give way within SWAP. */
  const TOWNS=[],PLANS=[],TRUNKS=new Map();
  // (planned before the billboards choose their ground, and let go of once the far form stands)
  F.planWoodsSteps=function*(){
    PLANS.length=0;TRUNKS.clear();if(!C.sightFade)return;
    for(let i=0;i<F.places.length;i++){const P=PLANS[i]=yield*points(i);if(P)for(const L of [P.pts,P.rare])for(const p of L)TRUNKS.set(at(cell(p.x),cell(p.z)),p);yield;}
  };
  F.farWoodsSteps=function*(A){
    TOWNS.length=0;if(!C.sightFade)return;
    for(let i=0;i<F.places.length;i++){
      const P=i in PLANS?PLANS[i]:yield*points(i);delete PLANS[i];if(!P)continue;yield;const T={i,ready:{value:0},near:[],root:A.root};let any=false;
      for(const [k,L] of [[P.W.kind,P.pts],[P.W.rare&&P.W.rare.kind,P.rare]])if(k&&L.length&&pictured(k)){any=true;growFar(A.root,k,L,T.ready);}
      if(any)TOWNS.push(T);yield;
    }
    TRUNKS.clear();
    if(!F._woodsTick){F._woodsTick=true;C.onAlways?.(94.07,dt=>{
      for(const T of TOWNS){let on=false;const m=T.near[0];if(m)for(let o=m.parent;o;o=o.parent)if(o===T.root){on=true;break;}
        T.ready.value=on?(C.openingShot?1:Math.min(1,T.ready.value+(dt||.016)*.4)):0;}});}      // (gone with their parcel: the far ones are whole in the same frame)
  };
  F.treesForSteps=function*(root,i){
    const P=yield*points(i);if(!P)return 0;const {W,pts,rare}=P,T=TOWNS.find(t=>t.i===i&&TALL[W.kind]),opt=T?{far:false,near:T.near=[]}:null;
    // (a trunk you walk into, where people walk)
    if(C.colliders&&!LOW[W.kind])for(const p of pts)if(!DOWN.has(spot(p.x,p.z))&&(W.rows||F.townReach(i,p.x,p.z)<70)){const r=W.rows?.2:.22;C.colliders.push({minX:p.x-r,maxX:p.x+r,minZ:p.z-r,maxZ:p.z+r,y0:W.rows?0:p.y,y1:W.rows?p.h*.5:p.y+p.h*.7,noCam:true,give:C.standing?C.standing.trunk((BOLE[W.kind]||.02)*p.h,p.h):null,how:felled(p.x,p.z)});}
    if(rare.length)F.grow(root,W.rare.kind,rare,opt);
    return F.grow(root,W.kind,pts,opt)+rare.length;
  };
  // where they stand
  function*points(i){
    const L=F.layoutOf?.(i),W=L&&L.def.woods;if(!W)return null;
    const [,cx,cz]=F.places[i],H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,phone=C.deviceClass==="phone",step=W.step*(phone?1.7:1),T=F._landTest,
      // (two looks into the tile, turned against each other: one alone comes again every f metres, and groves stood in a chequer)
      noise=(x,z,f)=>T?.5+(T.S(0,(x*.8+z*.6)/(f*2.3)+.37,(z*.8-x*.6)/(f*2.3)+.11)+T.S(0,(x*.39-z*.92)/(f*1.7)+.2,(z*.39+x*.92)/(f*1.7)+.7)-1)*.72:.5,pts=[],rare=[];
    const keep=L.lots.concat(L.dead),wide=W.kind==="oak"?2.6:0,off=LOW[W.kind]?13:17;                     // (flowers come up to the shoulder; a tree stands off it)
    // an orchard stands in lines
    if(W.rows){
      for(const [x0,z0,x1,z1] of W.rows)for(let x=x0;x<=x1;x+=W.step*(phone?1.35:1))for(let z=z0;z<=z1;z+=W.step*.82){
        const X=cx+x+(H(x,z,0x59)-.5)*.5,Z=cz+z+(H(z,x,0x5a)-.5)*.5;
        if(H(X,Z,0x5b)<.05||F.townReach(i,X,Z)+L.def.level<W.from||keep.some(l=>Math.abs(l.cx-X)<l.w/2+3.5&&Math.abs(l.cz-Z)<l.d/2+3.5)||(F.motels||[]).concat(F.crewLots||[],F.plots).some(m=>Math.abs(m.x-X)<25&&Math.abs(m.z-Z)<25)||F.roadGap(X,Z)<18)continue;
        if(Object.keys(F.MARKS).some(k=>L.def[k]&&Math.hypot(x-L.def[k].x,z-L.def[k].z)<F.MARKS[k]+3))continue;
        const h=W.h[0]+(W.h[1]-W.h[0])*H(X,Z,0x5c);pts.push({x:X,y:F.height(X,Z),z:Z,h,tint:.82+.36*H(X,Z,0x5d)});
      }
      return{W,pts,rare};
    }
    // The back gardens and courts in the city have a canopy of their
    // own. Reuse the town pool with a fixed cap, including its flight LOD.
    if(L.def.biome==="city"&&!LOW[W.kind]){
      const cap=phone?48:84;
      for(const l of L.lots) {
        if(pts.length>=cap)break;
        if(l.pick.lotKind!=="home"||l.grand||l.yard||H(l.cx,l.cz,0x340)<.22)continue;
        const nx=l.door.nx,nz=l.door.nz,depth=(nx?l.w:l.d)*.5+5;
        const x=l.cx-nx*depth,z=l.cz-nz*depth;
        if(F.roadGap(x,z)<18||F.coast(x,z)<9||F.townReach(i,x,z)+L.def.level<12||
          F.reservedAt?.(x,z,4)||sightOfSign(x,z)||keep.some(k=>Math.abs(k.cx-x)<k.w/2+3.6&&Math.abs(k.cz-z)<k.d/2+3.6)||
          (F.motels||[]).concat(F.crewLots||[],F.plots).some(m=>Math.abs(m.x-x)<26&&Math.abs(m.z-z)<26)||
          pts.some(p=>(p.x-x)**2+(p.z-z)**2<42))continue;
        pts.push({x,z,y:F.height(x,z),h:6+5*H(x,z,0x342),tint:.82+.28*H(x,z,0x343)});
      }
    }
    // an avenue of them, both sides of a street
    if(W.avenue){
      for(const [street,gap] of Array.isArray(W.avenue[0])?W.avenue:[W.avenue]){const s=L.lanes.find(l=>l.name===street);
      if(s&&F.along)for(const sg of [-1,1])F.along(s.pts,gap,6).forEach(p=>{
        const o=s.half+3.7,X=p.x-p.uz*sg*o,Z=p.z+p.ux*sg*o;
        if(keep.some(l=>Math.abs(l.cx-X)<l.w/2+.4&&Math.abs(l.cz-Z)<l.d/2+.4||Math.hypot(l.door.x-X,l.door.z-Z)<3.4)||L.lanes.some(q=>q!==s&&q.pts.some(v=>Math.hypot(v[0]-X,v[1]-Z)<q.half+3)))return;
        pts.push({x:X,y:F.height(X,Z),z:Z,h:W.h[0]+(W.h[1]-W.h[0])*H(X,Z,0x5e),tint:.85+.3*H(X,Z,0x5f)});
      });}
    }
    const end=Math.ceil(W.reach*1.14/step)*step;
    for(let gx=-end;gx<=end;gx+=step){yield;for(let gz=-end;gz<=end;gz+=step){
      const r=Math.hypot(gx,gz)/W.reach;if(r>1.14)continue;
      const a=H(cx+gx,cz+gz,0x52),b=H(cz+gz,cx+gx,0x53),x=cx+gx+(a-.5)*step*1.5,z=cz+gz+(b-.5)*step*1.5;
      // (it ends in bays and tongues and single trees: from the air one saw the circle it was drawn with)
      if(r>.6&&r+.7*(noise(z,x,130)-.5)+.3*(H(z,x,0x59)-.5)>.97)continue;
      if(F.reservedAt?.(x,z,6)||sightOfSign(x,z))continue;
      const town=F.townReach(i,x,z)+L.def.level;                       // metres from the nearest street
      if(town<W.from||F.coast(x,z)<(W.shore||40)||F.clearance(x,z)<-W.inside)continue;
      if(keep.some(l=>Math.abs(l.cx-x)<l.w/2+3+wide&&Math.abs(l.cz-z)<l.d/2+3+wide)||F.roadGap(x,z)<off)continue;
      if((F.motels||[]).concat(F.crewLots||[],F.plots).some(m=>Math.abs(m.x-x)<27&&Math.abs(m.z-z)<27))continue;
      if(L.def.trail&&L.def.trail.some((p,k,T)=>{if(!k)return false;const a=T[k-1],dx=p[0]-a[0],dz=p[1]-a[1],t=Math.max(0,Math.min(1,((x-cx-a[0])*dx+(z-cz-a[1])*dz)/(dx*dx+dz*dz)));return Math.hypot(x-cx-a[0]-dx*t,z-cz-a[1]-dz*t)<2.6;}))continue;
      if(L.def.ski){const q=F.pisteAt(x,z);if(q&&q.k>.55)continue;const a=L.def.ski.base,b=L.def.ski.head,dx=b[0]-a[0],dz=b[1]-a[1],t=((x-cx-a[0])*dx+(z-cz-a[1])*dz)/(dx*dx+dz*dz),u=Math.max(-.05,Math.min(1.05,t));if(Math.hypot(x-cx-a[0]-dx*u,z-cz-a[1]-dz*u)<7)continue;}      // (a run and a lift line are cut through the wood)
      // (nor among the cars a dealer has standing before his front)
      if(keep.some(l=>{if(!(l.pick&&l.pick.sale))return false;const u=x-l.door.x,v=z-l.door.z,o=u*l.door.nx+v*l.door.nz,s=Math.abs(-u*l.door.nz+v*l.door.nx);return o>-2&&o<25&&s<(l.door.nx?l.d:l.w)/2+10;}))continue;
      if((L.def.pads||[]).some(q=>x-cx>q[0]-2&&x-cx<q[1]+2&&z-cz>q[2]-2&&z-cz<q[3]+2))continue;
      if(Object.keys(F.MARKS).some(k=>L.def[k]&&Math.hypot(x-cx-L.def[k].x,z-cz-L.def[k].z)<(k==="stack"?62:F.MARKS[k]+11)))continue;
      const y=F.height(x,z),grade=Math.max(Math.abs(F.height(x+7,z)-F.height(x-7,z)),Math.abs(F.height(x,z+7)-F.height(x,z-7)))/14;
      if(y>W.top+70*(noise(x,z,90)-.5)||grade>W.grade)continue;
      if(L.def.bay&&F.coast(x,z)<(W.shore||14))continue;
      const thick=(W.drift?noise(x,z,44)*.7+noise(x,z,15)*.3:noise(x,z,150)*.75+noise(x,z,47)*.25)+(W.up?Math.min(.22,y/160):0);            // Drift breaks up the patches of sage.
      if(thick<W.bare+.22*(H(x,z,0x54)-.5))continue;
      const h=W.h[0]+(W.h[1]-W.h[0])*Math.pow(H(x,z,0x55),1.4);
      (W.rare&&H(x,z,0x56)<W.rare.share?rare:pts).push({x,y,z,h,tint:LOW[W.kind]?.6+.8*H(x,z,0x57):.78+.44*H(x,z,0x57)});
    }}
    yield;for(const p of rare)p.h=W.rare.h[0]+(W.rare.h[1]-W.rare.h[0])*H(p.x,p.z,0x58);
    if(LOW[W.kind])return{W,pts,rare};const own=new Map();return{W,pts:spaced(pts,own),rare:spaced(rare,own)};
  }
})(window.CBZ);

/* What grows in Frontier.

   The groves were two bare cones on a stick, each tree in two draws, and a town
   had five of them on a side. A fir is five ragged whorls round a trunk, dark
   inside and lighter at the tips, with snow lying on them in the north; dry
   country has sage and the odd dead cottonwood. One geometry a kind, instanced
   in cells so the ones behind you are not drawn.

     F.grow(root, kind, points)   kind: flora.js's painted ones, "palm" | "saguaro" | "sage" | "dead" | "bloom"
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
    g.setAttribute("aFlat",new THREE.BufferAttribute(new Float32Array(n),1));const q=g.attributes.normal;for(let i=0;i<n;i++){const y=q.getY(i)*.6+.4,x=q.getX(i),z=q.getZ(i),L=Math.hypot(x,y,z)||1;q.setXYZ(i,x/L,y/L,z/L);}
    return g;
  }
  const seeded=s=>()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};
  /* THE SIGHT TO A SIGN. A board at a town's limit (places.js F.limitSigns) is read from the road a long way off, at a slant, and the
     wood stands off the highway by 13 to 17 m: just past the board's edge, a fir hid its outer third. None stands in front of one,
     the width of the board and three metres more, for as far as one reads it. */
  const sightOfSign=(x,z)=>{const L=F.limitSigns&&F.limitSigns();if(!L)return false;for(const s of L){const u=x-s.x,v=z-s.z;if(u*u+v*v>25600)continue;const a=u*s.nx+v*s.nz;if(a>-3&&a<150&&Math.abs(-u*s.nz+v*s.nx)<s.w/2+3.5)return true;}return false;};
  function trunk(T,r0,r1,h,col,lean){for(let i=0;i<5;i++){const a=i/5*6.2832,b=(i+1)/5*6.2832,l=lean||0,A=[Math.cos(a)*r0,0,Math.sin(a)*r0],B=[Math.cos(b)*r0,0,Math.sin(b)*r0],D=[Math.cos(a)*r1+l,h,Math.sin(a)*r1],E=[Math.cos(b)*r1+l,h,Math.sin(b)*r1];T.push([...A,...col],[...D,...col],[...B,...col],[...B,...col],[...D,...col],[...E,...col]);}}
  function sage(){
    const T=[],r=seeded(12);
    for(let k=0;k<26;k++){const a=r()*6.2832,e=.25+r()*1.1,L=.55+r()*.5,w=.10+r()*.08,x=Math.cos(a)*Math.cos(e)*L,z=Math.sin(a)*Math.cos(e)*L,y=Math.sin(e)*L*.95,px=-Math.sin(a)*w,pz=Math.cos(a)*w,c=.8+r()*.5,A=[x*.12,.02,z*.12,.085*c,.084*c,.058*c];
      T.push(A,[x+px,y*.86,z+pz,.215*c,.218*c,.150*c],[x-px,y,z-pz,.255*c,.252*c,.180*c],A,[x-px,y,z-pz,.225*c,.225*c,.160*c],[x+px,y*.86,z+pz,.195*c,.196*c,.135*c]);}
    return build(T);
  }
  // a clump of desert marigold: grey leaves at the foot, a dozen orange heads over them
  function bloom(){
    const T=[],r=seeded(23);
    // the leaves: a low grey-green cushion
    for(let k=0;k<14;k++){const a=k/14*6.2832+r()*.4,L=.30+r()*.22,e=.12+r()*.16,x=Math.cos(a)*L,z=Math.sin(a)*L,w=.085+r()*.04,px=-Math.sin(a)*w,pz=Math.cos(a)*w,c=.8+r()*.45,A=[x*.05,.03+r()*.05,z*.05,.13*c,.15*c,.085*c];T.push(A,[x+px,e*.8,z+pz,.24*c,.27*c,.16*c],[x-px,e,z-pz,.27*c,.30*c,.18*c]);}
    // the heads: flat orange stars just over them, thick in the middle
    for(let k=0;k<20;k++){const a=r()*6.2832,L=.48*Math.sqrt(r()),x=Math.cos(a)*L,z=Math.sin(a)*L,y=.30+.13*r()-.16*L,w=.055+.022*r(),q=.9+.35*r(),c=[.95*q,(.33+.15*r())*q,.02],d=[.72*q,.20*q,.012],u=r()*6;
      for(const t of [0,3.1416]){const p=u+t;T.push([x+Math.cos(p)*w,y,z+Math.sin(p)*w,...c],[x+Math.cos(p+2.0944)*w,y+.012,z+Math.sin(p+2.0944)*w,...d],[x+Math.cos(p+4.1888)*w,y+.012,z+Math.sin(p+4.1888)*w,...c]);}}
    return build(T);
  }
  const LOW={sage:1,bloom:1};                       // (ground cover: no shadow, nothing to walk into)
  function dead(){
    const T=[],r=seeded(5),limb=(a,b,w,c)=>{const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],L=Math.hypot(...d),u=Math.abs(d[1])/L>.9?[1,0,0]:[-d[2]/Math.hypot(d[0],d[2]),0,d[0]/Math.hypot(d[0],d[2])],v=[(d[1]*u[2]-d[2]*u[1])/L,(d[2]*u[0]-d[0]*u[2])/L,(d[0]*u[1]-d[1]*u[0])/L],at=(p,k,s)=>[0,1,2].map(q=>p[q]+(u[q]*Math.cos(k*2.0944)+v[q]*Math.sin(k*2.0944))*s);
      for(let k=0;k<3;k++)T.push([...at(a,k,w),...c],[...at(b,k,w*.45),...c],[...at(a,k+1,w),...c],[...at(a,k+1,w),...c],[...at(b,k,w*.45),...c],[...at(b,k+1,w*.45),...c]);};
    const c=[.150,.128,.105];let p=[0,0,0];for(let i=0;i<4;i++){const q=[p[0]+(r()-.5)*.08,p[1]+.2,p[2]+(r()-.5)*.08];limb(p,q,.034-.006*i,c);if(i)for(let k=0;k<2;k++){const a=r()*6.28,L=.20+r()*.16,e=[q[0]+Math.cos(a)*L,q[1]+.10+r()*.12,q[2]+Math.sin(a)*L];limb(q,e,.014,c);const f=a+(r()-.5)*1.6;limb(e,[e[0]+Math.cos(f)*.12,e[1]+.09,e[2]+Math.sin(f)*.12],.008,c);}p=q;}
    return build(T);
  }
  // a coconut palm: a trunk with a lean to it, a crown of fronds that droop
  function palm(){
    const T=[],r=seeded(19),c=[.180,.142,.098];let p=[0,0,0],w=.030;
    for(let i=0;i<6;i++){const q=[p[0]+.014+i*.006,p[1]+.155,p[2]+.004*i],v=w*.90;for(let k=0;k<6;k++){const a=k/6*6.2832,b=(k+1)/6*6.2832,A=[p[0]+Math.cos(a)*w,p[1],p[2]+Math.sin(a)*w],B=[p[0]+Math.cos(b)*w,p[1],p[2]+Math.sin(b)*w],D=[q[0]+Math.cos(a)*v,q[1],q[2]+Math.sin(a)*v],E=[q[0]+Math.cos(b)*v,q[1],q[2]+Math.sin(b)*v],d=i%2?c:c.map(x=>x*.82);T.push([...A,...d],[...D,...d],[...B,...d],[...B,...d],[...D,...d],[...E,...d]);}p=q;w=v;}
    const N=C.deviceClass==="phone"?9:12;
    for(let f=0;f<N;f++){
      const a=f/N*6.2832+r()*.3,L=.36+.09*r(),ca=Math.cos(a),sa=Math.sin(a);let q=[p[0],p[1],p[2]],h=.10+.12*r()-(f%3===0?.12:0);
      for(let k=0;k<4;k++){const st=L/4,n=[q[0]+ca*st,q[1]+h*st*2.2,q[2]+sa*st],w0=.062*(1-Math.abs(k-1.2)/3.6),w1=k===3?0:.062*(1-Math.abs(k-.2)/3.6),g=k%2?1:.86,d=[.070*g,.150*g,.046*g],e=[.098*g,.185*g,.058*g];
        for(const s of [-1,1]){const A=[...q],B=[q[0]-sa*w0*s,q[1]-.030,q[2]+ca*w0*s],D=[...n],E=[n[0]-sa*w1*s,n[1]-.030,n[2]+ca*w1*s];T.push([...A,...e],[...B,...d],[...D,...e],[...D,...e],[...B,...d],[...E,...d]);}
        q=n;h-=.30;}
    }
    for(let i=0;i<4;i++){const a=i*1.57,x=p[0]+Math.cos(a)*.03,z=p[2]+Math.sin(a)*.03,y=p[1]-.03,s=.022,k=[.16,.105,.05];T.push([x,y+s,z,...k],[x+s,y-s,z,...k],[x-s*.5,y-s,z+s,...k],[x,y+s,z,...k],[x-s*.5,y-s,z+s,...k],[x-s*.5,y-s,z-s,...k]);}
    return build(T);
  }
  /* A fir a quarter of a mile off: five skirts of boughs, one over the other, cut out flat and turned to whoever looks (aFlat, below).
     x: across, y: up, z: toward the eye; its normals are those of a round tree, so it has a side to the sun and one in the shade. */
  function firFar(snow){
    const r=seeded(snow?41:40),P=[],K=[],N=[],c=(k,m)=>[mix(.044*k,.60,m),mix(.069*k,.65,m),mix(.036*k,.71,m)],m=snow?.12:0;
    [[.035,.215,.40],[.20,.186,.57],[.37,.146,.73],[.54,.104,.88],[.70,.062,1]].forEach(([y0,w,y1],i)=>{
      const v=[[0,y1,.42,m*.4,0,.62,.78],[-w*(.86+.28*r()),y0+(r()-.5)*.045,1.06,m*1.3,-.86,.40,.32],[w*(.86+.28*r()),y0+(r()-.5)*.045,1.06,m*1.3,.86,.40,.32]];
      for(const [x,y,k,q,a,b,d] of v){P.push(x,y,i*.0066);K.push(...c(k,q));N.push(a,b,d);}
    });
    const g=new THREE.BufferGeometry(),n=P.length/3;for(const [k,A,q] of [["position",P,3],["color",K,3],["normal",N,3],["aFlat",new Float32Array(n).fill(1),1]])g.setAttribute(k,new THREE.Float32BufferAttribute(A,q));return g;
  }
  // the other tall ones from there: a crown on a stem, a star of fronds, a dark spindle
  const tri=(T,a,b,c,A,B)=>T.push([...a,...A],[...b,...(B||A)],[...c,...(B||A)]);
  // (a leaf tree the same way as the fir: the outline of its crown, lumpy, on a stem)
  function crownFar(y0,y1,R,stem,A,B,n){
    const r=seeded(n*7+Math.round(R*100)),P=[],K=[],N=[],m=(y0+y1)/2,h=(y1-y0)/2,ring=[],put=(x,y,z,c,k,a,b,d)=>{P.push(x,y,z);K.push(c[0]*k,c[1]*k,c[2]*k);N.push(a,b,d);};
    for(let i=0;i<n;i++){const a=(i+.5*(r()-.5))/n*6.2832,q=.86+.26*r(),c=Math.cos(a),s=Math.sin(a);ring.push([c*R*q,m+s*h*Math.min(1,q),s>0?A:B,.86+.24*r(),c*.86,s*.55+.30,.40]);}
    for(let i=0;i<n;i++){const a=ring[i],b=ring[(i+1)%n];put(R*.10,m+h*.25,R*.18,A,1.04,0,.52,.85);put(a[0],a[1],0,a[2],a[3],a[4],a[5],a[6]);put(b[0],b[1],0,b[2],b[3],b[4],b[5],b[6]);}
    if(stem)for(const v of [[-stem,0],[stem,0],[stem*.7,m],[-stem,0],[stem*.7,m],[-stem*.7,m]])put(v[0],v[1],-.01,[.12,.092,.066],1,0,.3,.95);
    const g=new THREE.BufferGeometry();for(const [k,L,q] of [["position",P,3],["color",K,3],["normal",N,3],["aFlat",new Float32Array(P.length/3).fill(1),1]])g.setAttribute(k,new THREE.Float32BufferAttribute(L,q));return g;
  }
  const appleFar=()=>crownFar(.34,.98,.33,.03,[.10,.16,.055],[.060,.105,.036],8),cypressFar=()=>crownFar(.02,1,.080,0,[.052,.108,.052],[.036,.082,.038],7);
  function palmFar(){const T=[],y=.93,N=7;for(let i=0;i<N;i++){const a=i/N*6.2832,c=Math.cos(a),s=Math.sin(a),L=.37,w=.055;tri(T,[.09,y,.06],[.09+c*L*.6-s*w,y+.03,.06+s*L*.6+c*w],[.09+c*L,y-.13,.06+s*L],[.07,.15,.046],[.098,.185,.058]);tri(T,[.09,y,.06],[.09+c*L,y-.13,.06+s*L],[.09+c*L*.6+s*w,y+.03,.06+s*L*.6-c*w],[.07,.15,.046],[.098,.185,.058]);}
    tri(T,[.09,y,.06],[-.028,0,0],[.028,0,0],[.18,.142,.098]);tri(T,[.09,y,.06],[0,0,-.028],[0,0,.028],[.18,.142,.098]);return build(T);}
  const FAR={fir:()=>firFar(false),firSnow:()=>firFar(true),apple:appleFar,palm:palmFar,cypress:cypressFar,lime:()=>crownFar(.36,1,.27,.026,[.10,.165,.062],[.062,.110,.042],8)},FGEO={};
  const shape=k=>{const g=GEO[k]||(GEO[k]=KIND[k]());g._shared=true;return g;},farShape=k=>{const g=FGEO[k]||(FGEO[k]=FAR[k]());g._shared=true;return g;};
  // (what a leaf or a needle tree looks like near by is painted: flora.js. The palm, the dead one, the cactus and the ground cover are solids)
  const FL=F.flora||{},KIND={palm,sage,dead,bloom,saguaro:()=>F.saguaro()};for(const k in FL)KIND[k]=()=>FL[k].geo();
  const own={},ownFar=(A,B,y0,R)=>()=>crownFar(y0,1,R,.03,A,B,9);Object.assign(FAR,{oak:ownFar([.082,.112,.044],[.044,.062,.026],.30,.46),oakGold:ownFar([.165,.128,.046],[.088,.070,.028],.30,.46),juniper:ownFar([.060,.078,.046],[.034,.046,.028],.03,.38),saguaro:()=>{const T=[];for(const s of [[.055,0],[0,.055]])tri(T,[0,1,0],[-s[0],0,-s[1]],[s[0],0,s[1]],[.085,.105,.058]);tri(T,[.18,.76,0],[-.02,.38,0],[.04,.36,0],[.085,.105,.058]);tri(T,[-.15,.88,0],[-.05,.48,0],[.02,.5,0],[.085,.105,.058]);return build(T);}});
  // (the cards' back is lit as their front, and their cut edge is hard: no sorting)
  // what stands in the mountain's shadow, by its foot (range_land.js)
  const shaded=sh=>{
    const S=F.rangeShade;if(!S||sh.vertexShader.indexOf("#include <project_vertex>")<0||sh.fragmentShader.indexOf("#include <aomap_fragment>")<0)return;Object.assign(sh.uniforms,S.uniforms);
    sh.vertexShader="varying float vHillSun;\n"+S.glsl+sh.vertexShader.replace("#include <project_vertex>",`#include <project_vertex>
vHillSun=1.0;
#ifdef USE_INSTANCING
{ vec3 ft=(modelMatrix*vec4(instanceMatrix[3].xyz,1.0)).xyz; vHillSun=rangeShade(ft-uShift,distance(ft,cameraPosition)); }
#endif`);
    sh.fragmentShader="varying float vHillSun;\n"+sh.fragmentShader.replace("#include <aomap_fragment>","#include <aomap_fragment>\nreflectedLight.directDiffuse*=vHillSun;");
  };
  // the flat trees turn about their stem to the eye, and lean back a little under one who looks down on them
  const turned=sh=>{
    sh.vertexShader="attribute float aFlat;\n"+sh.vertexShader.replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
vec3 flatAt=position;
#ifdef USE_INSTANCING
if(aFlat>0.5){
  vec3 to=(cameraPosition-(modelMatrix*vec4(instanceMatrix[3].xyz,1.0)).xyz)*mat3(instanceMatrix); vec2 h=normalize(to.xz+vec2(1e-4,0.0)); float down=clamp(to.y/(length(to)+1e-4),0.0,1.0);
  vec3 side=vec3(h.y,0.0,-h.x), front=vec3(h.x,0.0,h.y); flatAt=side*position.x+vec3(0.0,position.y,0.0)+front*(position.z-0.55*down*down*(position.y-0.3)); objectNormal=side*normal.x+vec3(0.0,normal.y,0.0)+front*normal.z;
}
#endif`).replace("#include <begin_vertex>","#include <begin_vertex>\ntransformed=flatAt;");
  };
  /* a crown is round for the light: what one sees of any card is turned to the eye as well, so no card's edge shows where two cross.
     Its roofs are for whoever looks down on it, or up into it: from the side one would see the facets of a tent */
  const round=sh=>{sh.vertexShader=sh.vertexShader.replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
#if defined(USE_INSTANCING) && defined(USE_MAP)
vec3 toEye=cameraPosition-(modelMatrix*vec4(instanceMatrix[3].xyz,1.0)).xyz; toEye.y-=0.6*instanceMatrix[1].y; float lookDown=abs(toEye.y)/(length(toEye)+0.001);
if(uv.y<=0.667)objectNormal=normalize(objectNormal+0.55*normalize(vec3(toEye.x,0.001,toEye.z)*mat3(instanceMatrix)));
#endif`).replace("#include <begin_vertex>",`#include <begin_vertex>
#if defined(USE_INSTANCING) && defined(USE_MAP)
if(uv.y>0.667)transformed.xz*=smoothstep(0.10,0.42,lookDown);
#endif`);};
  const whole=sh=>{sh.fragmentShader=sh.fragmentShader.replace("#include <normal_fragment_begin>",THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing\s*\?\s*1\.0\s*:\s*-\s*1\.0/,"1.0"));};
  /* EVERY TREE STANDS FROM THE START. A tree over three metres is drawn twice: whole within SWAP of the eye, and from there on,
     to the end of the air, in sixteen triangles, the same trees in the same places, many hundreds to a draw; they pass into
     each other as the wood on the range does. Before, a wood was drawn whole or not at all: a town's stood once one was near and
     slow enough for the streamer (core/citystream.js: from an aircraft never), and the groves came out of clear air at fifteen
     hundred metres. far: false, the far ones are there already (F.farWoodsSteps). */
  /* FROM THE AIR EVERY TREE IS THE FAR ONE. The two pass into each other by the distance over the ground, and right under a
     plane that is nothing: there the far ones had given way to near ones nobody draws from up there, and a bare patch flew
     along below ("when flying b2 trees disappear"). So the circle of whole trees draws in as the eye rises: all of it to forty
     metres over the ground, none from a hundred on. */
  const REACH=C.deviceClass==="phone"?300:430,SWAP={value:REACH},END={value:680};let ending=false,_ex=1e9,_ey=1e9,_ez=1e9;
  C.onAlways?.(94.05,()=>{const e=C.camera&&C.camera.position;if(!e||!C.FRONTIER)return;if(Math.abs(e.x-_ex)<.5&&Math.abs(e.y-_ey)<.5&&Math.abs(e.z-_ez)<.5)return;_ex=e.x;_ey=e.y;_ez=e.z;const up=e.y-Math.max(0,F.height(e.x,e.z)),k=Math.max(0,Math.min(1,(up-40)/60));SWAP.value=REACH-(REACH+20)*k;});
  const stuff=(which,name)=>new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,name:"frontier-trees-"+which});
  function farStuff(ready){
    if(!ending){ending=true;C.onAlways?.(94.06,()=>{const V=C.sight&&C.sight();if(V)END.value=V.horizon;});}
    const m=stuff("far");F.highAir?.(m,sh=>{shaded(sh);turned(sh);},"frontier-trees-far-2",true);m.userData.cbzInstanceBounded=true;
    // (they dissolve before the end of the air, not of the ground's haze: highAir's own number, read from here)
    const was=m.onBeforeCompile,air=m.userData.air;m.onBeforeCompile=function(sh,r){was.call(this,sh,r);if(sh.uniforms.uSeen)sh.uniforms.uSeen=END;};
    if(air)m.userData.air=(y,d,x,z)=>{const q=air(y,d,x,z),t=Math.max(0,Math.min(1,(d/END.value-.82)/.16));q.out=t*t*(3-2*t);return q;};
    C.sightFade(m,"far",{anchor:"instance",swap:SWAP,ready});return m;
  }
  let FARMAT=null;
  function growFar(root,kind,points,mat){const L=lay(root,kind,farShape(kind),mat||(FARMAT||(FARMAT=farStuff({value:1}))),points,1700,"Frontier "+kind+", far");for(const m of L){m.castShadow=false;m.userData.dynamic=true;}return L;}
  F.grow=(root,kind,points,opt)=>{
    if(!points.length)return 0;
    if(FAR[kind]&&C.sightFade){
      for(const m of lay(root,kind,shape(kind),nearOf(kind),points,CELL,"Frontier "+kind)){m.userData.drawDist=Math.hypot(REACH+20,300);if(opt&&opt.near)opt.near.push(m);}
      if(!opt||opt.far!==false)growFar(root,kind,points);
      return points.length;
    }
    const geo=GEO[kind]||(GEO[kind]=KIND[kind]());geo._shared=true;MAT||(MAT=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,name:"frontier-trees"}));if(!MAT.userData.air){leaf(MAT,true);C.softEdge?.(MAT);}
    /* (these have no far form: each cell thins out where its tallest is a pixel high, core/sight.js, and at nine hundred metres at the
       latest, before the land it stands on can come: core/sight.js `build`) */
    const ph=(self.innerHeight||800)/(2*Math.tan(((C.camera&&C.camera.fov)||60)*Math.PI/360));
    for(const m of lay(root,kind,geo,MAT,points,CELL,"Frontier "+kind)){let h=0;const e=m.instanceMatrix.array;for(let i=0;i<m.count;i++)h=Math.max(h,Math.hypot(e[i*16+4],e[i*16+5],e[i*16+6]));m.userData.softEnd=Math.min(900,Math.round(h*(LOW[kind]?1.3:1)*ph));}
    return points.length;
  };
  // (what stands high stands in the mountain's air: land.js. It moves no corner, so what is out of view is still left out)
  // (a kind that is painted has a material of its own; the solids share one)
  const nearOf=k=>{const t=FL[k]?k:"";if(own[t])return own[t];const m=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,name:"frontier-trees-near"+t});if(t){m.map=FL[k].map();m.alphaTest=.45;}leaf(m,false,t);C.sightFade&&C.sightFade(m,"near",{anchor:"instance",swap:SWAP});return own[t]=m;};
  const leaf=(m,seen,card,flat)=>{F.highAir?.(m,sh=>{if(card){whole(sh);round(sh);}shaded(sh);flat&&turned(sh);},(seen?"frontier-trees-5":"frontier-wood-5")+(card?"c":"")+(flat?"f":""),seen);m.userData.cbzInstanceBounded=true;return m;};
  function lay(root,kind,geo,MAT,points,CELL,name){
    const cells=new Map(),out=[];for(const p of points){const k=Math.floor(p.x/CELL)+","+Math.floor(p.z/CELL);let a=cells.get(k);if(!a)cells.set(k,a=[]);a.push(p);}
    const q=new THREE.Object3D(),c=new THREE.Color(),wide=LOW[kind]?1:1.08;
    for(const a of cells.values()){
      const m=new THREE.InstancedMesh(geo,MAT,a.length);
      a.forEach((p,i)=>{const s=C.hash01?C.hash01(p.x,p.z,0x51):.5;q.position.set(p.x,p.y-(LOW[kind]?.04:.02*p.h+.15),p.z);q.rotation.set((s-.5)*(kind==="palm"?.16:.05),s*6.28,(s*7%1-.5)*.05);q.scale.set(p.h*wide*(.86+.3*(s*3%1)),p.h,p.h*wide*(.86+.3*(s*3%1)));q.updateMatrix();m.setMatrixAt(i,q.matrix);const t=p.tint==null?1:p.tint;m.setColorAt(i,c.setRGB(t,t,t));});
      m.name=name;if(!LOW[kind]){STAND.push(hold(m));if(DOWN.size)a.forEach((p,i)=>{const D=DOWN.get(spot(p.x,p.z));if(D){m.getMatrixAt(i,TM);m.setMatrixAt(i,lie(TM,D));}});}
      out.push(m);m.computeBoundingSphere();m.castShadow=!LOW[kind]&&C.deviceClass!=="phone"&&name!=="Frontier wood"&&!/far$/.test(name);root.add(m);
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
  F.treesDown=()=>({down:DOWN.size,falling:FALLS.length,cells:STAND.length});
  /* THE WOOD ON THE RANGE. The mountain was grass, then rock, with a fir here and there. Where the land is painted as wood from
     afar (land.js woodOf, the one formula) firs stand: near ones whole, and from SWAP on the same trees as eight faces each, a
     few hundred to a draw, seen from any town. They pass into each other by the game's own crossfade (core/sight.js). */
  const HIGH=[-2700,2300,-3060,-1180];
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
    const make=which=>{const m=leaf(new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,name:"frontier-wood-"+which}),false,"",which==="far");C.sightFade?.(m,which,{anchor:"instance",swap:SWAP});return m;},far=make("far");
    far.userData._cbzFogScaled=true;                                              // (no fog takes it, so no one leaves it out for the fog's sake)
    for(const k in pts){
      if(!pts[k].length)continue;yield;
      const g=GEO[k]||(GEO[k]=KIND[k]()),f=firFar(k==="firSnow");g._shared=f._shared=true;
      for(const m of lay(root,k,g,nearOf(k),pts[k],240,"Frontier wood"))m.userData.drawDist=Math.hypot(REACH+20,300);      // (the fade goes by the ground, this by the air: a fir three hundred metres up the slope is still near)
      yield;for(const m of lay(root,k,f,far,pts[k],1700,"Frontier wood, far")){m.castShadow=false;m.userData.dynamic=true;}
    }
    return pts.fir.length+pts.firSnow.length;
  };
  F.highWood=root=>{const it=F.highWoodSteps(root);let r=it.next();while(!r.done)r=it.next();return r.value;};
  F.treesFor=(root,i)=>{const it=F.treesForSteps(root,i);let r=it.next();while(!r.done)r=it.next();return r.value;};
  /* THE WOODS OF THE TOWNS, FROM AFAR: where their trees stand is asked while the world is built, and all of them stand in their
     far form. When a town's own are laid (treesForSteps, as one comes near) and in the scene, theirs give way within SWAP. */
  const TOWNS=[];
  F.farWoodsSteps=function*(A){
    TOWNS.length=0;if(!C.sightFade)return;
    for(let i=0;i<F.places.length;i++){
      const P=yield*points(i);if(!P)continue;yield;const T={i,ready:{value:0},near:[],root:A.root};let any=false;
      for(const [k,L] of [[P.W.kind,P.pts],[P.W.rare&&P.W.rare.kind,P.rare]])if(k&&FAR[k]&&L.length){any=true;growFar(A.root,k,L,T.mat||(T.mat=farStuff(T.ready)));}
      if(any)TOWNS.push(T);yield;
    }
    if(!F._woodsTick){F._woodsTick=true;C.onAlways?.(94.07,dt=>{
      for(const T of TOWNS){let on=false;const m=T.near[0];if(m)for(let o=m.parent;o;o=o.parent)if(o===T.root){on=true;break;}
        T.ready.value=on?Math.min(1,T.ready.value+(dt||.016)*2):0;}});}      // (gone with their parcel: the far ones are whole in the same frame)
  };
  F.treesForSteps=function*(root,i){
    const P=yield*points(i);if(!P)return 0;const {W,pts,rare}=P,T=TOWNS.find(t=>t.i===i&&FAR[W.kind]),opt=T?{far:false,near:T.near=[]}:null;
    // (a trunk you walk into, where people walk)
    if(C.colliders&&!LOW[W.kind])for(const p of pts)if(W.rows||F.townReach(i,p.x,p.z)<70){const r=W.rows?.2:.22;C.colliders.push({minX:p.x-r,maxX:p.x+r,minZ:p.z-r,maxZ:p.z+r,y0:W.rows?0:p.y,y1:W.rows?p.h*.5:p.y+p.h*.7,noCam:true});}
    if(rare.length)F.grow(root,W.rare.kind,rare,opt);
    return F.grow(root,W.kind,pts,opt)+rare.length;
  };
  // where they stand
  function*points(i){
    const L=F.layoutOf?.(i),W=L&&L.def.woods;if(!W)return null;
    const [,cx,cz]=F.places[i],H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,phone=C.deviceClass==="phone",step=W.step*(phone?1.7:1),noise=(x,z,f)=>F._landTest?F._landTest.S(0,x/f+.37,z/f+.11):.5,pts=[],rare=[];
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
    for(let gx=-W.reach;gx<=W.reach;gx+=step){yield;for(let gz=-W.reach;gz<=W.reach;gz+=step){
      if(Math.hypot(gx,gz)>W.reach)continue;
      const a=H(cx+gx,cz+gz,0x52),b=H(cz+gz,cx+gx,0x53),x=cx+gx+(a-.5)*step*1.5,z=cz+gz+(b-.5)*step*1.5;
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
      const thick=(W.drift?noise(x,z,44)*.7+noise(x,z,15)*.3:noise(x,z,150)*.75+noise(x,z,47)*.25)+(W.up?Math.min(.22,y/160):0);            // (drift: flowers come up in swathes, not evenly)
      if(thick<W.bare+.22*(H(x,z,0x54)-.5))continue;
      const h=W.h[0]+(W.h[1]-W.h[0])*Math.pow(H(x,z,0x55),1.4);
      (W.rare&&H(x,z,0x56)<W.rare.share?rare:pts).push({x,y,z,h,tint:LOW[W.kind]?.6+.8*H(x,z,0x57):.78+.44*H(x,z,0x57)});
    }}
    yield;for(const p of rare)p.h=W.rare.h[0]+(W.rare.h[1]-W.rare.h[0])*H(p.x,p.z,0x58);
    return{W,pts,rare};
  }
})(window.CBZ);

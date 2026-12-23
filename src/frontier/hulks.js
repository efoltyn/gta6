/* The buildings in a drawn town that you do not get into: a slum's emptied
   tenements, a dock's shut warehouses, and the walk-up blocks between the places
   with names, locked, lived in, a third of their windows lit after dark
   (towns.js [DEAD, front, depth, kind]).

   Each was a full shell with its floors and its rooms behind the boards, and a
   phone was carrying two dozen of them. A hulk is boxes: brick piers and spandrels
   with a dark hollow behind, ply over most of the windows, a cornice, a fire
   escape. A whole district's hulks are two instanced draws, always there, so
   nothing pops up at the end of the street. And of each box only the faces that
   can be seen: a pane is its front, a pier its front and its two reveals. Twelve
   triangles apiece, most of them in the wall, was the third dearest thing in
   Rivergate. The brick is drawn by the shader
   from where it stands (courses, joints, soot), so no picture is stretched.

     F.hulks(A, lots)   lots: [{cx, cz, w, d, door, hulk: "tenement" | "warehouse" | "block"}] */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,CELL=190;
  let BRICK=null,PLAIN=null,GLOW=null,BOX=null;
  const GLSL=`
{
  vec3 bn=abs(normalize(vHulkN)); vec2 bp=bn.y>0.6?vHulkW.xz:(bn.x>bn.z?vHulkW.zy:vHulkW.xy);
  float eye=distance(cameraPosition,vHulkW), near=1.0-smoothstep(14.0,55.0,eye);
  float row=floor(bp.y/0.075); vec2 bf=vec2(fract(bp.x/0.225+mod(row,2.0)*0.5),fract(bp.y/0.075));
  float id=texture2D(uLandN,vec2(floor(bp.x/0.225+mod(row,2.0)*0.5)*0.0371,row*0.0713)).b;
  float joint=max(smoothstep(0.93,0.98,abs(bf.x-0.5)*2.0),smoothstep(0.78,0.92,abs(bf.y-0.5)*2.0))*(1.0-step(0.6,bn.y));
  float soot=texture2D(uLandN,vec2(bp.x/9.0,bp.y/21.0)).r, fine=texture2D(uLandN,bp/2.3).r;
  diffuseColor.rgb*=(0.80+0.40*mix(0.5,id,near))*(0.72+0.50*soot)*(0.90+0.20*fine);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.150,0.140,0.125),joint*0.55*near);
}`;
  function mats(){
    if(BRICK)return;
    BRICK=new THREE.MeshLambertMaterial({color:0xffffff,name:"frontier-hulk-brick"});PLAIN=new THREE.MeshLambertMaterial({color:0xffffff,name:"frontier-hulk"});GLOW=new THREE.MeshBasicMaterial({color:0x000000,name:"frontier-hulk-lit",fog:true});BOX=new THREE.PlaneGeometry(1,1);
    if(!F.landNoise)return;
    BRICK.onBeforeCompile=sh=>{
      if(sh.vertexShader.indexOf("#include <project_vertex>")<0||sh.fragmentShader.indexOf("#include <color_fragment>")<0)return;
      sh.uniforms.uLandN={value:F.landNoise()};
      sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 vHulkW;\nvarying vec3 vHulkN;").replace("#include <project_vertex>",`#include <project_vertex>
#ifdef USE_INSTANCING
vHulkW=(modelMatrix*instanceMatrix*vec4(position,1.0)).xyz;
vHulkN=mat3(modelMatrix)*(mat3(instanceMatrix)*(normal/max(vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)),vec3(1e-6))));
#else
vHulkW=(modelMatrix*vec4(position,1.0)).xyz;
vHulkN=mat3(modelMatrix)*normal;
#endif`);
      sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>\nuniform sampler2D uLandN;\nvarying vec3 vHulkW;\nvarying vec3 vHulkN;").replace("#include <color_fragment>","#include <color_fragment>"+GLSL);
    };
    BRICK.customProgramCacheKey=()=>"frontier-hulk-1";
  }
  const BRICKS=[0x6a3f31,0x5a3a30,0x74503c,0x54423a,0x5e4a40],WARE=[0x5b3c31,0x6b5a4c,0x4f4642],BLOCK=[0x8a5c4a,0x9a7a62,0x7f6a5c,0x8d8577,0x754a3c,0xa08a70];
  // one hulk's boxes: put(brick?, x, y, z, w, h, d, colour, rz, faces) in its own frame, front on +z. faces: of x X y Y z Z (small: the low side)
  function parts(kind,W,D,seed,put){
    const h=k=>H(seed.x+k*1.7,seed.z-k*2.3,0xc1),ware=kind==="warehouse",live=kind==="block",st=ware?2:live?4+Math.floor(h(1)*4):4+(h(1)<.45?1:0),FH=ware?4.3:3.15,base=ware?.5:.7,top=base+st*FH,brick=(ware?WARE:live?BLOCK:BRICKS)[Math.floor(h(2)*(ware?3:live?6:5))],trim=ware?0x77706a:0x8a8072,hx=W/2,hz=D/2,IN=.32;
    put(0,0,top/2,0,W-IN*2,top-.1,D-IN*2,0x0c0c0d,0,"xXzZ");                                    // the dark inside
    put(0,0,base/2,0,W+.12,base,D+.12,0x5c5750,0,"xXzZY");
    for(const [ax,run,out] of [["z",W,hz],["-z",W,-hz],["x",D,hx],["-x",D,-hx]]){
      const along=ax.length>1?ax[1]:ax,bay=ware?4.2:2.5,n=Math.max(2,Math.round(run/bay)),b=run/n,pier=ware?1.15:.95,s=Math.sign(out),face=along==="z"?(s>0?"Z":"z"):s>0?"X":"x",ends=along==="z"?"xX":"zZ",at=(u,y,w,hh,t,o,c,br,rz,k)=>{const f=k===1?face+ends:k===2?face+"yY":k===3?face+"yY"+ends:face;along==="z"?put(br,u,y,out+s*(o-t/2),w,hh,t,c,rz,f):put(br,out+s*(o-t/2),y,u,t,hh,w,c,0,f);};      // (k: 1 its front and its two ends, 2 its front, top and underside, 3 all but the back, else the front)
      for(let i=0;i<=n;i++){const e=i===0||i===n;at(-run/2+i*b+(i===0?pier/4:i===n?-pier/4:0),base+(top-base)/2,e?pier/2:pier,top-base,IN+.02,.02,brick,1,0,1);}
      for(let j=0;j<=st;j++){const y=base+j*FH,sp=ware?1.5:1.25,lo=j===0?0:-.35,hi=j===st?0:sp-.35;if(hi>lo)at(0,y+(lo+hi)/2,run-.02,hi-lo,IN-.02,0,brick,1,0,2);}
      for(let j=0;j<st;j++)for(let i=0;i<n;i++){
        const u=-run/2+(i+.5)*b,y0=base+j*FH+(ware?1.15:.9),ow=b-pier,oh=FH-(ware?1.5:1.25),q=H(seed.x+i*3.1+j*7,seed.z+out+j,0xc2),front=ax==="z";
        if(front&&j===0&&(ware?i%2===0:i===Math.floor(n/2))){at(u,base+(ware?1.6:1.05),ow+.1,ware?3.2:2.2,.1,-.06,ware?0x4e4f4c:live?[0x3a4a3c,0x5a2c26,0x2c3a4e][Math.floor(h(4)*3)]:0x3c2f26,0);if(live){at(u,base+2.45,ow+.9,.14,.95,.9,trim,0,0,3);at(u,.35,ow+.5,.7,.9,.75,0x77726a,0,0,3);at(u,base+1.75,ow*.5,.42,.04,-.02,0xffd9a0,2);}if(ware)for(let k=0;k<4;k++)at(u,base+.5+k*.8,ow+.1,.07,.14,-.04,0x3a3b39,0);continue;}
        at(u,y0-.045,ow+.3,.15,.2,.08,trim,0,0,3);                                               // (3 cm above the course it lies on)
        if(live){                                                                          // glass, a sash across it, a blind or a curtain, somebody home
          const lit=q<.36;at(u,y0+oh/2,ow,oh,.05,-.14,lit?0x3a3326:[0x2b353c,0x232c33,0x33404a][Math.floor(q*9)%3],0);at(u,y0+oh/2,ow,.07,.06,-.10,trim,0);
          const cv=q*13%1;if(cv<.55)at(u,y0+oh*(1-.22-.2*cv),ow-.08,oh*(.4+.36*cv),.03,-.09,[0xb8ad96,0x8f8a7c,0xa0785c,0x7c8a8e][Math.floor(cv*7)%4],0);
          if(lit)at(u,y0+oh*.45,ow-.1,oh*.8,.02,-.08,[0xffc87a,0xffdca6,0xffb25a,0xdfe8ff][Math.floor(q*40)%4],2);
          if(j===1&&q>.86){at(u,y0+.1,ow*.8,.42,.5,.42,0xa8a69e,0,0,3);}                          // an air conditioner hung out
          continue;
        }
        if(q<.62)at(u,y0+oh/2,ow+.04,oh,.05,-.06,[0x6e6149,0x5f5340,0x786a52,0x584b3b][Math.floor(q*6.4)%4],0,(q*7%1-.5)*.02);
        else if(q<.80)for(let k=0;k<2;k++)at(u,y0+oh*(.3+k*.4),ow+.2,.2,.05,-.02,0x62543f,0,(q*11%1-.5)*.16);
        else if(q<.9)at(u,y0+oh*.72,ow-.02,oh*.5,.04,-.14,0x39434a,0);                    // half a pane left in it
      }
    }
    put(0,0,top+.16,0,W+.5,.32,D+.5,trim);for(const s of [-1,1]){put(1,0,top+.62,s*(hz-.1),W,.62,.26,brick,0,"xXzZY");put(1,s*(hx-.1),top+.62,0,.26,.62,D,brick,0,"xXzZY");}
    put(1,W*.28,top+1.3,-D*.25,.9,1.9,.9,brick);if(ware)put(0,0,top-FH*.52,hz+.05,W*.72,1.15,.05,0x8c8472);
    if(!ware){                                                                           // the fire escape, half of it hanging
      const x=-W*.24;for(let j=1;j<st;j++){const y=base+j*FH+.35;if(h(20+j)<.18)continue;put(0,x,y,hz+.62,2.7,.06,1.2,0x26211e);for(const q of [.5,1])put(0,x,y+q,hz+1.18,2.7,.04,.04,0x26211e);for(const s of [-1,1])put(0,x+s*1.33,y+.5,hz+1.18,.05,1,.05,0x26211e);if(j<st-1)put(0,x+(j%2?.55:-.55),y+FH/2,hz+.62,.5,FH*1.06,.06,0x2c2622,(j%2?1:-1)*.42);}
      if(h(21)>=.18)put(0,x+1.05,base+FH*.62,hz+1.05,.42,FH*.95,.05,0x2c2622,.05);        // (its drop ladder: not where the landing it hangs from is gone)
    }
    return top;
  }
  F.hulkParts=parts;
  // which way a face looks: x, y, its turn round the upright, z
  const FACE={X:[1,0,Math.PI/2,0],x:[-1,0,-Math.PI/2,0],Y:[0,1,0,0],y:[0,-1,0,0],Z:[0,0,0,1],z:[0,0,Math.PI,-1]};
  F.hulks=(A,lots)=>{
    if(!lots.length)return 0;mats();const cells=new Map(),M=new THREE.Matrix4(),Q=new THREE.Quaternion(),E=new THREE.Euler(),P=new THREE.Vector3(),S=new THREE.Vector3(),R=new THREE.Matrix4(),c=new THREE.Color();
    for(const l of lots){
      const k=Math.floor(l.cx/CELL)+","+Math.floor(l.cz/CELL);let e=cells.get(k);if(!e)cells.set(k,e={b:[],p:[],g:[]});
      const n=l.door,W=(n.nx?l.d:l.w)-1.1,D=(n.nx?l.w:l.d)-1.1;R.makeRotationY(Math.atan2(n.nx,n.nz)).setPosition(l.cx,0,l.cz);
      const top=parts(l.hulk,W,D,{x:l.cx,z:l.cz},(br,x,y,z,w,h,d,col,rz,faces)=>{const L=br===2?e.g:br?e.b:e.p,B=rz?new THREE.Matrix4().makeRotationZ(rz):null;for(const f of faces||"xXyYzZ"){const q=FACE[f],a=q[0]?d:w,b=q[1]?d:h;M.makeRotationFromEuler(E.set(q[1]?-q[1]*Math.PI/2:0,q[2],0)).scale(S.set(a,b,1)).setPosition(q[0]*w/2,q[1]*h/2,q[3]*d/2);if(B)M.premultiply(B);M.elements[12]+=x;M.elements[13]+=y;M.elements[14]+=z;M.premultiply(R);L.push([M.clone(),col]);}});
      C.colliders&&C.colliders.push({minX:l.cx-(n.nx?D:W)/2,maxX:l.cx+(n.nx?D:W)/2,minZ:l.cz-(n.nx?W:D)/2,maxZ:l.cz+(n.nx?W:D)/2,y0:0,y1:top+.9});
    }
    let k=0;
    for(const e of cells.values())for(const [list,mat] of [[e.b,BRICK],[e.p,PLAIN],[e.g,GLOW]]){
      if(!list.length)continue;const m=new THREE.InstancedMesh(BOX,mat,list.length);list.forEach(([q,col],i)=>{m.setMatrixAt(i,q);c.setHex(col);if(C.groundLinear)C.groundLinear(c,c);m.setColorAt(i,c);});
      m.name="Frontier hulks";m.castShadow=mat!==GLOW;m.receiveShadow=mat!==GLOW;m.computeBoundingSphere();m.computeBoundingBox?.();A.root.add(m);k+=list.length;if(mat===BRICK&&C.losBlockers)C.losBlockers.push(m);
    }
    C.markCollidersDirty?.();return k;
  };
  // the lit windows come up with the dark (one material: the lamps' own hour)
  let last=-1;
  C.onUpdate&&C.onUpdate(41.96,()=>{const n=Math.max(0,Math.min(1,((C.litAmount||0)-.12)/.5));if(GLOW&&Math.abs(n-last)>.01){last=n;GLOW.color.setScalar(n*.95);GLOW.visible=n>.02;}});
})(window.CBZ);

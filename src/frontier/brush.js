/* THE BRUSH OF THE OPEN COUNTRY, ROUND WHOEVER STANDS IN IT.

   From a plane or a rise the country is dotted with brush, and that is paint: the land's own material (world/land_skin.js GROUND) puts a
   dark dot wherever two grains of its noise are high at once. Paint is flat, and at a man's feet a dot was a stain. So near the
   eye a real bush stands on every one of them: the same two grains are asked here, in the same places. The paint thins out as
   the bushes come and stays under each as its shade.

     NONE OF THEM COMES UP IN FRONT OF YOU. They stood within 112 m and grew there out of the ground, in jumps, each time the eye had
     gone six metres: from a car the verge kept sprouting. They reach to where a bush is three points high now, and the shader
     lets each rise over the outer half of that, by its own distance, every frame.
     Bushes are worked out once in pieces of country CHUNK metres square, nearest first and only a slice of a millisecond a frame, and
     keep their place in the pool (one instanced mesh a kind) till their piece is left behind: nothing is copied again as one
     drives, only the row that came is written. No shadow, nothing to walk into.
     F.brushAt(x, z)   0, or how sure the paint is of a bush there: change it with GROUND                                     */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.landSample||!C.onAlways||typeof THREE==="undefined")return;
  const phone=C.deviceClass==="phone",REACH=phone?170:300,CHUNK=24,STEP=2.4,MOST=phone?2600:7000,{hypot,floor,max,min,abs}=Math;
  const S=F.landSample,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,sm=(a,b,v)=>{v=max(0,min(1,(v-a)/(b-a)));return v*v*(3-2*v);};
  F.brushReach=REACH;
  F.brushAt=(x,z)=>{
    const dry=F.climate(x,z).e;if(dry>1820)return 0;                                            // (nothing on the sand. GROUND lets its dots go from 1650 to 1950)
    const thick=1-sm(.30,.62,S(0,(x+z*.4)/211,(z-x*.4)/211)*.6+S(0,x/57+.13,z/57+.13)*.4),sand=sm(1500,1900,dry),th=.66-.13*thick*(1-.55*sand);
    const b=S(2,(x*.6-z*.8)/143,(z*.6+x*.8)/143)*.5+S(2,(x*.92+z*.39)/107+.3,(z*.92-x*.39)/107+.3)*.5;return b>th?b-th+.01:0;
  };
  /* a bush: five cards through one another, and on each the side of a shrub: stems fanning from the root, some three hundred small
     leaves along them, dark low down and inside, the sun on the outer ones. Worked out as bytes, once. (Bushes built of bare
     triangles were tried: big blades made an agave, small ones a cloud of confetti.)  dry: thin grey-green leaves, more stem */
  const W=phone?96:160;
  function paint(seed,leaves,size,dry){
    let s=seed;const r=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;},D=new Uint8Array(W*W*4);
    for(let i=0;i<W*W;i++){D[i*4]=D[i*4+1]=D[i*4+2]=120;D[i*4+3]=0;}                     // (the colour under what is cut away is a leaf's: the mips take it in)
    const dot=(x,y,v,a)=>{x|=0;y|=0;if(x<0||y<0||x>=W||y>=W)return;const o=(y*W+x)*4;D[o]=D[o+1]=D[o+2]=max(0,min(255,v));D[o+3]=a;};
    const stems=[];
    for(let k=0;k<17;k++){const a=(k/16-.5)*2.5+(r()-.5)*.25,L=(.60+.34*r())*(1-.16*abs(a)),bend=(r()-.5)*.5,P=[];
      for(let t=0;t<=1;t+=.012){const q=a+bend*t,x=.5+Math.sin(q)*L*t*.60,y=.01+Math.cos(q)*L*t*1.02;P.push([x,y]);if(t<.93||dry){dot(x*W,y*W,62+50*t,255);if(t<.4)dot(x*W+1,y*W,48+40*t,255);}}stems.push(P);}
    for(let k=0;k<leaves;k++){
      const P=stems[floor(r()*17)],t=dry?.35+.65*r():.18+.82*Math.sqrt(r()),q=P[min(P.length-1,floor(t*P.length))],x=(q[0]+(r()-.5)*.11)*W,y=max(2,(q[1]+(r()-.5)*.10)*W),l=(size*(.6+.8*r()))*W/160,w=l*(dry?.26:.46),a=r()*6.2832,c=Math.cos(a),n=Math.sin(a);
      const deep=k/leaves,v=(58+128*min(1,y/W*1.15))*(.55+.55*deep)*(.80+.42*r());                      // (the first ones lie behind, in the dark)
      for(let v2=-l;v2<=l;v2+=.6)for(let u=-w;u<=w;u+=.6){if((v2*v2)/(l*l)+(u*u)/(w*w)>1)continue;dot(x+c*v2-n*u,y+n*v2+c*u,v*(u>0?1.08:.90),255);}
    }
    const t=new THREE.DataTexture(D,W,W,THREE.RGBAFormat,THREE.UnsignedByteType);t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;
  }
  function bush(n){
    const P=[],U=[],N=[],I=[];
    for(let k=0;k<n;k++){const a=k/n*Math.PI+.2,c=Math.cos(a),q=Math.sin(a),off=(k%2?.10:-.08),lean=(k%3-1)*.16,b=P.length/3;
      for(const [u,v] of [[-1,0],[1,0],[1,1],[-1,1]]){const x=c*u*.62-q*(off+lean*v),z=q*u*.62+c*(off+lean*v),y=v*1.02;P.push(x,y,z);U.push(u*.5+.5,v);const l=hypot(x,y*.8+.45,z);N.push(x/l,(y*.8+.45)/l,z/l);}   // (lit as one round thing)
      I.push(b,b+1,b+2,b,b+2,b+3);}
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));g.setIndex(I);g._shared=true;return g;
  }
  let M=null;const kept=new Map(),q=new THREE.Object3D(),col=new THREE.Color();
  function make(root){
    const geo=bush(phone?3:5);
    M=[[41,330,5.2,0,0x3c4722],[77,300,4.6,1,0x4a4c36],[19,230,5.6,1,0x5a4a2c]].map(([seed,n,size,dry,hex],i)=>{
      const g=geo,mat=new THREE.MeshLambertMaterial({color:hex,map:paint(seed,n,size,dry),alphaTest:.42,side:THREE.DoubleSide,name:"frontier-brush-"+i});F.highAir&&F.highAir(mat,sh=>{
        sh.uniforms.uEye=C.sightU?C.sightU.cbzSightEye:{value:C.camera.position};sh.vertexShader="uniform vec3 uEye;\n"+sh.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
#ifdef USE_INSTANCING
transformed*=1.0-smoothstep(${(REACH*.5).toFixed(1)},${REACH.toFixed(1)},distance((modelMatrix*instanceMatrix*vec4(0.0,0.0,0.0,1.0)).xyz,uEye));
#endif`);
        sh.fragmentShader=sh.fragmentShader.replace("#include <normal_fragment_begin>",THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing\s*\?\s*1\.0\s*:\s*-\s*1\.0/,"1.0"));F.inHillShade?.(sh);},"frontier-brush-5",true);   // (a card's back is lit as its front: it is one round bush)
     mat.userData.cbzInstanceBounded=true;
      const m=new THREE.InstancedMesh(g,mat,MOST);m.count=0;m.frustumCulled=false;m.castShadow=false;m.receiveShadow=true;m.name="Frontier brush";m.userData.dynamic=m.userData.noBatch=true;m.raycast=CBZ.noRay;m.setColorAt(0,col.setRGB(1,1,1));m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.instanceColor.setUsage(THREE.DynamicDrawUsage);root.add(m);return m;});
  }
  // on something a town was given to stand there (street.js F.putDown): a bush grew through the basin of Rivergate's fountain
  const put=(x,z,pad)=>{for(const k in F.putDown||{})for(const q of F.putDown[k]){const a=q.x-x,b=q.z-z,r=q.r+pad;if(a<r&&a>-r&&a*a+b*b<r*r)return true;}return false;};
  // and a town is given its things after the country round it has its brush: the pieces they stand on are worked out again
  F.brushAgain=L=>{for(const q of L)for(const a of [-1,1])for(const b of [-1,1]){const key=floor((q.x+a*q.r)/CHUNK)*4096+floor((q.z+b*q.r)/CHUNK),at=kept.get(key);if(!at)continue;clear(at);kept.delete(key);next=0;}};
  function chunk(i,j){
    const L=[],x0=i*CHUNK,z0=j*CHUNK,h=CHUNK/2;
    // (nor in anybody's garden: F.clearance knows the house, not what is fenced in round it. Two stood in a villa's swimming pool)
    const G=(C.city.arena.lots||[]).filter(l=>l.parcel&&l.parcel.w&&abs(l.cx-x0-h)<h+l.parcel.w/2+2&&abs(l.cz-z0-h)<h+l.parcel.d/2+2);
    for(let a=0;a<CHUNK;a+=STEP)for(let b=0;b<CHUNK;b+=STEP){
      const x=x0+a+STEP*.5,z=z0+b+STEP*.5,k=F.brushAt(x,z);if(!k)continue;
      const u=H(x,z,0x7b1),v=H(z,x,0x7b2),X=x+(u-.5)*1.5,Z=z+(v-.5)*1.5;
      if(F.coast(X,Z)<30||F.roadGap(X,Z)<19||F.clearance(X,Z)<8)continue;const y=F.height(X,Z);if(y>90||abs(F.height(X+3,Z)-y)>1.9||abs(F.height(X,Z+3)-y)>1.9)continue;
      if(F.reservedAt&&F.reservedAt(X,Z,3)||(F.cuts||[]).some(c=>c(X,Z))||put(X,Z,.9)||G.some(l=>abs(X-l.cx)<l.parcel.w/2+1&&abs(Z-l.cz)<l.parcel.d/2+1))continue;const run=F.pisteAt&&F.pisteAt(X,Z);if(run&&run.k>.4)continue;
      const cl=F.climate(X,Z),sand=sm(1350,1750,cl.e+(u-.5)*300),cold=1-sm(-2150,-1750,cl.s),kind=u*7%1<sand*.86?1:v*5%1<.26+.4*cold?2:cold>.4?1:0;if(u*11%1<cold*.6)continue;
      L.push([X,y,Z,(.55+min(1,k*9)*.55+.4*v)*(kind===2?.8:1)*(1-.3*cold),kind,(.78+.42*(u*13%1))*(1-.35*cold),u*6.28]);
    }
    return L;
  }
  // the pool: a piece's bushes take the places left free, and give them back
  const free=[[],[],[]],top=[0,0,0],NONE=new THREE.Matrix4().makeScale(0,0,0),R=Math.ceil(REACH/CHUNK),ring=[];
  for(let i=-R;i<=R;i++)for(let j=-R;j<=R;j++){const d=hypot(i,j);if(d<=R+.5)ring.push([i,j,d]);}ring.sort((a,b)=>a[2]-b[2]);
  // (a pool nobody has looked at for long gathers no list of what was written, ten thousand of them in two rounds: past sixty it is sent whole, once)
  const sent=(A,at,n)=>{if(A.updateRanges.length>60){A.clearUpdateRanges();A.addUpdateRange(0,A.count*A.itemSize);}else A.addUpdateRange(at,n);A.needsUpdate=true;};
  const wrote=(m,o)=>sent(m.instanceMatrix,o*16,16);
  function plant(L){
    const at=[];
    for(const p of L){const k=p[4],o=free[k].length?free[k].pop():top[k]<MOST?top[k]++:-1;if(o<0)continue;const m=M[k],s=p[3];
      q.position.set(p[0],p[1]-.05,p[2]);q.rotation.set(0,p[6],0);q.scale.set(s*1.5,s,s*1.5);q.updateMatrix();m.setMatrixAt(o,q.matrix);wrote(m,o);
      m.setColorAt(o,col.setRGB(p[5],p[5],p[5]));sent(m.instanceColor,o*3,3);at.push(k,o);}
    return at;
  }
  function clear(at){for(let i=0;i<at.length;i+=2){const m=M[at[i]];m.setMatrixAt(at[i+1],NONE);wrote(m,at[i+1]);free[at[i]].push(at[i+1]);}}
  let ci=1e9,cj=1e9,next=0,seen=0;
  C.onAlways(94.2,()=>{
    if(!C.FRONTIER||!C.game||C.game.state!=="playing")return;const e=C.camera&&C.camera.position,A=C.city&&C.city.arena;if(!e||!A||!A.root)return;
    const sh=C.worldShift&&C.worldShift.value,x=e.x-(sh?sh.x:0),z=e.z-(sh?sh.z:0);
    if(!M)make(A.root);
    const high=e.y-max(0,F.height(x,z))>REACH+20;if(M[0].visible===high)for(const m of M)m.visible=!high;if(high)return;
    const a=floor(x/CHUNK),b=floor(z/CHUNK);
    if(a!==ci||b!==cj){
      const far=max(abs(a-ci),abs(b-cj))>R;ci=a;cj=b;next=0;if(far)seen=0;
      for(const [key,at] of kept){const i=Math.round(key/4096),j=key-i*4096;if(hypot(i-ci,j-cj)>R+2.5){clear(at);kept.delete(key);}}
    }
    // (the first ones after one has come from somewhere else are worked out faster: there is nothing yet to see them come into)
    const t0=performance.now(),give=seen<90?8:.7;seen++;
    while(next<ring.length){const r=ring[next++],i=ci+r[0],j=cj+r[1],key=i*4096+j;if(kept.has(key))continue;kept.set(key,plant(chunk(i,j)));if(performance.now()-t0>give)break;}
    M.forEach((m,k)=>{m.count=top[k];});
  });
  F.brushAudit=()=>M?{near:M.map((m,k)=>top[k]-free[k].length),pool:top.slice(),chunks:kept.size,left:ring.length-next}:null;
})(window.CBZ);

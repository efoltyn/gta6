/* THE MESAS BEHIND MESA VERDE.

   Eli, from a plane: "the mini mountain two rocks in the desert look dumb and fake whenever the fog." They were two
   smooth lumps on the survey's 20 m grid: grey as the snow range, a green lawn on the flat top, as steep below as above, cut
   off at the sand like a cake on a plate; and the haze, which thins with height for the range's sake (land.js highAir),
   took the ground round them and left them standing in it as two dark blocks.

   What a mesa is: beds of rock, lying level, hard ones and soft ones. The hard cap breaks off in a cliff, a soft bed under
   it weathers back to a ledge, the next hard one stands in a second cliff, and all that has ever come down lies at its foot
   in a slope that begins steep and runs out into the sand. Water cuts gullies into the rim, and under every gully the
   slope is a fan. The beds are the same in all three, at the same height: once it was one plateau.

   THE SHAPE is a table: rays round the middle, rings on the lines where the profile breaks (rim, foot of the cliff, ledge,
   second cliff, slope). A curved cliff on a square grid is a row of saw teeth (city/biome_desert.js found that out), so
   each has a mesh of its own, and whoever walks, drives, lands or asks F.height stands on that very table.
     F.mesaHeight(x, z)      its surface there, or -Infinity
     F.mesaGround(x, z, h)   the land under and round it: it goes under quietly at the foot (world.js country)
     F.mesas(A, mat, paint)  the meshes, in the land's own material with the rock laid over it (world.js, after the land)
     F.redRock(rgb, ...)     the JS twin of the GLSL here: change them together
   LOAD: after src/frontier/towns.js and places.js, before a world is built.                                            */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F)return;
  const T2=Math.PI*2,mix=(a,b,t)=>a+(b-a)*t,sm=(a,b,v)=>{v=(v-a)/(b-a);v=v<0?0:v>1?1:v;return v*v*(3-2*v);};
  // where, how long and broad the top is, which way it lies, how high over the sand, how far up the slope of debris reaches, rays
  const FLOOR=9,LIST=[
    {id:"long",x:2148,z:1566,a:122,b:62,turn:.16,h:57,slope:.42,rays:176,cuts:13,seed:3,ledge:7},
    {id:"butte",x:2562,z:1500,a:37,b:25,turn:-.5,h:73,slope:.50,rays:104,cuts:6,seed:11,ledge:4.5},
    {id:"low",x:2806,z:1548,a:88,b:50,turn:-.22,h:36,slope:.40,rays:136,cuts:9,seed:23,ledge:9}];F.mesaPlan=LIST;
  const H=(i,s)=>C.hash01?C.hash01(i*3.7+s*17.3,s*5.1-i*1.9,4021):.5;
  // a noise round the clock: n bumps, 0..1
  const round=(t,n,s)=>{const u=((t/T2)%1+1)%1*n,i=Math.floor(u),f=u-i,k=f*f*(3-2*f);return mix(H(i%n,s),H((i+1)%n,s),k);};
  function table(q){
    if(q.t)return q.t;const N=q.rays,cuts=[];let at=H(1,q.seed)*T2;
    for(let i=0;i<q.cuts;i++){at+=T2/q.cuts*(.55+.9*H(i+2,q.seed));cuts.push({t:at%T2,w:.085+.12*H(i+31,q.seed),d:(q.a+q.b)/2*(.08+.34*H(i+61,q.seed)*H(i+91,q.seed))});}
    const rows=[],top=FLOOR+q.h,brk=FLOOR+q.h*q.slope,ledgeY=mix(brk,top,.47),K=[.34,.70,.90,.975,1];
    for(let n=0;n<N;n++){
      const t=n/N*T2,ce=Math.cos(t),se=Math.sin(t),el=1/Math.hypot(ce/q.a,se/q.b);
      // the rim: an ellipse bitten into bays and spurs; then the gullies
      let r=el*(1+.13*Math.sin(3*t+q.seed)+.09*Math.sin(5*t+q.seed*2.3)+.05*Math.sin(9*t+q.seed*.7)+.05*(round(t,41,q.seed)-.5)),fan=0;
      for(const c of cuts){let d=Math.abs(t-c.t);d=Math.min(d,T2-d);const k=Math.max(0,1-d/c.w),wide=Math.max(0,1-d/(c.w*2.2));r-=c.d*k*k*(3-2*k);fan=Math.max(fan,wide*wide*(3-2*wide)*Math.min(1,c.d/18));}
      r=Math.max(r,el*.42);
      // the rim is broken in blocks, the ledge is gone here and there, and the cliffs lean a little
      const blk=round(t,Math.round(N/3.2),q.seed+1),step=blk<.30?-3.4:blk<.52?-1.3:blk>.86?1.1:0,led=q.ledge*sm(.18,.55,round(t,17,q.seed+2)),w1=2.2+2.4*round(t,29,q.seed+3),w2=2.6+3.2*round(t,31,q.seed+4),sag=(round(t,23,q.seed+5)-.5)*q.h*.10-fan*q.h*.05,low=brk+(round(t,19,q.seed+6)-.5)*q.h*.10+fan*q.h*.11;
      const e=[];                                                                                    // [radius, height, how much of it is rock and not sand (over .9: grown, not fallen)]
      e.push([0,top+1.4,1]);for(const k of K)e.push([r*k,top+(k<1?1.6*(1-k)+(round(t,7,q.seed+7)-.5)*1.8*k:step),1]);
      const yl=ledgeY+sag,yb=Math.min(yl-2.5,low);let x=r+w1;e.push([x,yl+1.2,1]);x+=led;e.push([x,yl,1]);x+=w2;e.push([x,yb,1]);
      // the slope: as steep as rubble lies at the top, and long: under a gully it is a fan, between two it is ribs
      const L=(yb-FLOOR)*(1.85+.55*round(t,13,q.seed+8)+.95*fan);
      for(const u of [.07,.17,.30,.46,.65,.84,1]){const rill=(round(t,Math.round(N/2.6),q.seed+9)-.5)*Math.sin(Math.PI*Math.min(1,u*1.15))*(2.6+2.2*fan);e.push([x+L*u,FLOOR+(yb-FLOOR)*Math.pow(1-u,1.75)+(u<1?rill:0),.9*(1-sm(.42,.97,u+.16*(round(t,37,q.seed+10)-.5)))]);}
      rows.push(e);
    }
    // a gully does not fall in one step from ray to ray, and no ring lies inside the one before it
    for(const e of rows)for(let k=1;k<e.length;k++)if(e[k][0]<e[k-1][0]+.4)e[k][0]=e[k-1][0]+.4;
    let far=0;for(const e of rows)far=Math.max(far,e[e.length-1][0]);const c=Math.cos(q.turn),s=Math.sin(q.turn);
    return(q.t={rows,N,far,c,s,last:rows[0].length-1,top});
  }
  // the ray a point lies by, and how far out it is; null: beyond its foot
  const at={n:0,f:0,r:0,x:0,z:0};
  function find(q,x,z){
    const dx=x-q.x,dz=z-q.z,t=q.t||table(q);if(Math.abs(dx)>t.far||Math.abs(dz)>t.far)return null;const r=Math.hypot(dx,dz);if(r>t.far)return null;
    at.x=dx*t.c+dz*t.s;at.z=-dx*t.s+dz*t.c;let a=Math.atan2(at.z,at.x);if(a<0)a+=T2;const u=a/T2*t.N;at.n=Math.floor(u)%t.N;at.f=u-Math.floor(u);at.r=r;return t;
  }
  /* HOW MUCH OF THE DUNES IS LEFT THERE, 1..0. For the first thirty metres in from the foot the land is whole, and the slope lies
     on it: every point of the survey's 20 m grid that has a say in what is seen at the foot. Further in it sinks away under the
     rock, and at the rim there is none of it: the top is level. */
  function sand(x,z){
    let k=1;for(const q of LIST){const t=find(q,x,z);if(!t)continue;const A=t.rows[at.n],B=t.rows[(at.n+1)%t.N],foot=mix(A[t.last][0],B[t.last][0],at.f),rim=mix(A[5][0],B[5][0],at.f);if(at.r<foot)k=Math.min(k,1-sm(31,Math.max(foot-rim,46),foot-at.r));}
    return k;
  }
  let box=null;const bounds=()=>{if(!box){box=[1e9,-1e9,1e9,-1e9];for(const q of LIST){const t=table(q);box=[Math.min(box[0],q.x-t.far),Math.max(box[1],q.x+t.far),Math.min(box[2],q.z-t.far),Math.max(box[3],q.z+t.far)];}}return box;};
  const inBox=(x,z)=>{const b=box||bounds();return x>b[0]&&x<b[1]&&z>b[2]&&z<b[3];};
  // the land as drawn if they were not there: world.js F.bare on the survey's own 20 m points, the same two triangles a cell
  const PTS=new Map(),pt=(i,j)=>{const k=i*4096+j;let v=PTS.get(k);if(v===undefined)PTS.set(k,v=F.bare?F.bare(i*20,j*20):FLOOR);return v;};
  const dune=(x,z)=>{x/=20;z/=20;const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,a=pt(i,j),b=pt(i+1,j),c=pt(i,j+1),d=pt(i+1,j+1);return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);};
  // every point of its mesh, once: [x, z from its middle along its own axes, y in the world, rock]. The last ring goes under the sand
  function net(q){
    if(q.net)return q.net;const t=table(q),w=t.last+1,V=new Float64Array(t.N*w*4);
    for(let n=0;n<t.N;n++)for(let k=0;k<w;k++){const e=t.rows[n][k],a=n/t.N*T2,X=Math.cos(a)*e[0],Z=Math.sin(a)*e[0],x=q.x+X*t.c-Z*t.s,z=q.z+X*t.s+Z*t.c,i=(n*w+k)*4,g=sand(x,z);V[i]=X;V[i+1]=Z;V[i+2]=e[1]+(g>0?dune(x,z)-FLOOR:0)*g-(k===t.last?1.1:0);V[i+3]=e[2];}
    return(q.net=V);
  }
  /* WHAT ONE STANDS ON IS THE TRIANGLE THAT IS DRAWN. A height blended from two rays put a man ten metres into a cliff where the rim
     steps back between them. `hit`: the height there and how much rock, of whichever stands higher. */
  const hit={y:0,rock:0};
  function on(x,z){
    let any=false;
    for(const q of LIST){
      const t=find(q,x,z);if(!t)continue;const V=q.net||net(q),w=t.last+1,X=at.x,Z=at.z,A=at.n*w,B=(at.n+1)%t.N*w;let k=1;
      while(k<=t.last){const a=(A+k)*4,b=(B+k)*4;if((V[b]-V[a])*(Z-V[a+1])-(V[b+1]-V[a+1])*(X-V[a])>=0)break;k++;}
      if(k>t.last)continue;
      // (a, b: the inner ring on this ray and the next; d, e: the outer. The quad is cut from a to e; the middle is a fan)
      const a=(A+k-1)*4,b=(B+k-1)*4,d=(A+k)*4,e=(B+k)*4,px=X-V[a],pz=Z-V[a+1],vx=V[e]-V[a],vz=V[e+1]-V[a+1],m=k===1||vx*pz-vz*px<=0?d:b,ux=V[m]-V[a],uz=V[m+1]-V[a+1],D=ux*vz-uz*vx;if(!D)continue;
      const u=(px*vz-pz*vx)/D,v=(ux*pz-uz*px)/D,y=V[a+2]+(V[m+2]-V[a+2])*u+(V[e+2]-V[a+2])*v;
      if(!any||y>hit.y){any=true;hit.y=y;hit.rock=V[a+3]+(V[m+3]-V[a+3])*u+(V[e+3]-V[a+3])*v;}
    }
    return any?hit:null;
  }
  F.mesaHeight=(x,z)=>{if(!inBox(x,z))return-Infinity;const h=on(x,z);return h?h.y:-Infinity;};
  F.mesaGround=(x,z,h)=>{if(!inBox(x,z))return h;const k=sand(x,z);return k>=1?h:mix(FLOOR-5,h,k);};
  F.mesaList=()=>LIST.map(q=>({id:q.id,x:q.x,z:q.z,far:table(q).far,top:table(q).top}));

  /* ---- THE ROCK. The beds by height, unequal: a massive red one, thin pale ones that stand out, a dark soft one that
     weathers back. aMesa: how much rock there is here (0: sand), and which bed it is (a fallen block keeps its own). */
  const RED=[.335,.112,.052],OCHRE=[.470,.235,.095],PALE=[.520,.345,.190],DARK=[.150,.052,.032],RUBBLE=[.350,.165,.080];
  const BEDS=[[16,18.5,OCHRE],[24,25.2,DARK],[31.5,33.2,PALE],[33.2,41,OCHRE],[47.2,48.1,DARK],[48.1,50.4,PALE],[57.5,58.6,DARK],[61,66.5,OCHRE],[66.5,67.4,PALE],[73.5,76,DARK],[76,90,PALE]];
  const v3=c=>"vec3("+c.map(v=>v.toFixed(3)).join(",")+")";
  const GLSL=`
if(vMesa.x>0.01){
  vec3 qn=normalize(vLandN), qp=vLandW; float ql=1.0-clamp(qn.y,0.0,1.0), qe=distance(cameraPosition-uShift,qp);
  vec2 qa=abs(qn.xz); float qx=smoothstep(0.35,0.65,qa.x/(qa.x+qa.y+1e-4));
  vec4 q1=mix(texture2D(uLandN,vec2(qp.x,qp.y)/29.0),texture2D(uLandN,vec2(qp.z,qp.y)/29.0),qx);
  vec4 q2=mix(texture2D(uLandN,vec2(qp.x,qp.y*0.05)/21.0),texture2D(uLandN,vec2(qp.z,qp.y*0.05)/21.0),qx);
  vec4 q3=texture2D(uLandN,qp.xz/9.0), q4=texture2D(uLandN,qp.xz/61.0+0.31);
  float qb=vMesa.y+(q1.r-0.5)*2.6, qv=0.40+0.60*smoothstep(0.25,0.60,q4.r); vec3 qc=${v3(RED)};
  ${BEDS.map(([a,b,c])=>`qc=mix(qc,${v3(c)},qv*smoothstep(${(a-.35).toFixed(2)},${(a+.35).toFixed(2)},qb)*(1.0-smoothstep(${(b-.35).toFixed(2)},${(b+.35).toFixed(2)},qb)));`).join("\n  ")}
  // the finer bedding, the water's dark streaks down the face, the joints it breaks along
  qc*=(0.84+0.32*texture2D(uLandN,vec2(0.37,qb/13.0)).r)*mix(1.0,0.62+0.62*q2.r,0.85)*(1.0-0.22*smoothstep(0.88,0.98,q2.g));
  // rubble on the slope: what fell, mixed, with the sand between it
  vec3 qr=mix(${v3(RUBBLE)},${v3(OCHRE)},q4.r*0.55)*(0.66+0.62*q3.b)*(0.86+0.28*q4.b);
  // the top: bare, bleached, sand in the hollows, a little dry scrub
  vec3 qt=mix(mix(${v3(OCHRE)},${v3(PALE)},0.35+0.4*q4.r),diffuseColor.rgb,0.55*smoothstep(0.45,0.7,q4.b))*(0.80+0.34*q3.r); qt=mix(qt,vec3(0.115,0.100,0.052),0.75*smoothstep(0.70,0.80,q3.b*0.5+q4.g*0.5));
  float qk=smoothstep(0.24,0.40,ql+(q1.b-0.5)*0.10), qu=(1.0-smoothstep(0.05,0.13,ql))*smoothstep(0.90,0.99,vMesa.x)*smoothstep(26.0,31.0,qp.y);
  vec3 qo=mix(mix(qr,qt,qu),qc,qk);
  diffuseColor.rgb=mix(diffuseColor.rgb,qo,smoothstep(0.0,0.85,vMesa.x+(q3.r-0.5)*0.5*(1.0-vMesa.x)));
}`;
  F.redRock=(c,x,y,z,nx,ny,nz,dist,rock,bed)=>{
    if(!(rock>.01))return;const S=F.landSample,l=1-Math.max(0,Math.min(1,ny)),ax=Math.abs(nx),az=Math.abs(nz),wx=sm(.35,.65,ax/(ax+az+1e-4)),two=(q,k,s)=>mix(S(q,x/s,y*k/s),S(q,z/s,y*k/s),wx),f=dist==null?0:sm(120,900,dist),av=(v,m)=>mix(v,m,f);
    const q1r=two(0,1,29),q1b=av(two(2,1,29),.5),q2r=two(0,.05,21),q2g=av(two(1,.05,21),.6),q3r=av(S(0,x/9,z/9),.5),q3b=av(S(2,x/9,z/9),.5),q4=[S(0,x/61+.31,z/61+.31),av(S(1,x/61+.31,z/61+.31),.55),S(2,x/61+.31,z/61+.31)];
    const b=bed+(q1r-.5)*2.6,qv=.40+.60*sm(.25,.60,q4[0]),o=RED.slice();for(const [a,e,k] of BEDS){const w=qv*sm(a-.35,a+.35,b)*(1-sm(e-.35,e+.35,b));for(let i=0;i<3;i++)o[i]=mix(o[i],k[i],w);}
    const m=(.84+.32*S(0,.37,b/13))*mix(1,.62+.62*q2r,.85)*(1-.22*sm(.88,.98,q2g)),kk=sm(.24,.40,l+(q1b-.5)*.10),u=(1-sm(.05,.13,l))*sm(.90,.99,rock)*sm(26,31,y),w=sm(0,.85,rock+(q3r-.5)*.5*(1-rock)),scrub=.75*sm(.70,.80,q3b*.5+q4[1]*.5),hol=.55*sm(.45,.7,q4[2]);
    for(let i=0;i<3;i++){const r=mix(RUBBLE[i],OCHRE[i],q4[0]*.55)*(.66+.62*q3b)*(.86+.28*q4[2]),t=mix(mix(mix(OCHRE[i],PALE[i],.35+.4*q4[0]),c[i],hol)*(.80+.34*q3r),[.115,.100,.052][i],scrub);c[i]=mix(c[i],mix(mix(r,t,u),o[i]*m,kk),w);}
  };

  // ---- the meshes ------------------------------------------------------------------------------------------------------
  // (a strip between two breaks of the profile has points of its own: a rim is an edge, not a bend)
  const STRIPS=[[0,5],[5,6],[6,7],[7,8],[8,15]];
  function shape(q,paint){
    const t=table(q),V=net(q),row=t.last+1,pos=[],nor=[],col=[],uv=[],me=[],ix=[],c=new THREE.Color(),P=(n,k)=>{const i=((n%t.N)*row+k)*4;return[q.x+V[i]*t.c-V[i+1]*t.s,V[i+2],q.z+V[i]*t.s+V[i+1]*t.c,V[i+3]];};
    const vert=(p,bed)=>{paint(c,p[0],p[2],Math.min(p[1],16));pos.push(p[0],p[1],p[2]);nor.push(0,1,0);col.push(c.r,c.g,c.b);uv.push(p[0]/12,p[2]/12);me.push(p[3],bed==null?p[1]:bed);return pos.length/3-1;};
    for(const [k0,k1] of STRIPS){
      const w=t.N+1,b0=pos.length/3;for(let k=k0;k<=k1;k++)for(let n=0;n<=t.N;n++)vert(P(n,k));
      for(let k=0;k<k1-k0;k++)for(let n=0;n<t.N;n++){const a=b0+k*w+n,b=a+1,d=a+w,e=d+1;if(k0===0&&k===0)ix.push(a,e,d);else ix.push(a,e,d,a,b,e);}
    }
    // what broke off lately: blocks on the slope and out on the sand, each still the colour of its bed
    const blocks=[],n0=Math.round(q.rays/5.5);
    for(let i=0;i<n0;i++){
      const n=Math.floor(H(i+300,q.seed)*t.N),e=t.rows[n],u=.12+1.02*Math.pow(H(i+500,q.seed),.8),r=mix(e[8][0],e[t.last][0],u),a=(n+H(i+700,q.seed))/t.N*T2,X=Math.cos(a)*r,Z=Math.sin(a)*r,x=q.x+X*t.c-Z*t.s,z=q.z+X*t.s+Z*t.c,s=(.7+2.9*Math.pow(H(i+900,q.seed),3))*(q.h>50?1.15:.9),y=Math.max(F.height(x,z),0)+s*.18,bed=30+(q.h+FLOOR-34)*H(i+1100,q.seed);if(F.clearance&&F.clearance(x,z)<36)continue;blocks.push({x,y,z,s});                      // (none rolls onto the road)
      const g=new THREE.IcosahedronGeometry(1,0),p=g.attributes.position,seen=new Map(),ry=H(i+1300,q.seed)*T2,cy=Math.cos(ry),sy=Math.sin(ry),fx=.8+.5*H(i+1500,q.seed),fz=.75+.4*H(i+1700,q.seed);
      for(let j=0;j<p.count;j+=3){const b=pos.length/3;for(let m=0;m<3;m++){const k=[0,1,2].map(v=>[p.getX,p.getY,p.getZ][v].call(p,j+m).toFixed(2)).join();if(!seen.has(k))seen.set(k,.78+.44*H(i*20+seen.size+2000,q.seed));const l=seen.get(k)*s,vx=p.getX(j+m)*l*fx,vy=p.getY(j+m)*l*.72,vz=p.getZ(j+m)*l*fz;vert([x+vx*cy+vz*sy,y+vy,z-vx*sy+vz*cy,1],bed+vy*.4);}ix.push(b,b+1,b+2);}
    }
    const g=new THREE.BufferGeometry(),A=(n,v,k)=>g.setAttribute(n,new THREE.Float32BufferAttribute(v,k));A("position",pos,3);A("color",col,3);A("uv",uv,2);A("aMesa",me,2);g.setIndex(ix);g.computeVertexNormals();
    // (the seam of the first and last ray: one normal)
    const N=g.attributes.normal;let b0=0;for(const [k0,k1] of STRIPS){for(let k=k0;k<=k1;k++){const a=b0+(k-k0)*(t.N+1),b=a+t.N,x=N.getX(a)+N.getX(b),y=N.getY(a)+N.getY(b),z=N.getZ(a)+N.getZ(b),l=Math.hypot(x,y,z)||1;N.setXYZ(a,x/l,y/l,z/l);N.setXYZ(b,x/l,y/l,z/l);}b0+=(k1-k0+1)*(t.N+1);}
    return{g,blocks};
  }
  let MAT=null;
  function material(opts){
    const m=F.landSkin(opts,true),was=m.onBeforeCompile,key=m.customProgramCacheKey,soft=m.userData.soft;m.name="frontier-mesa";m.side=THREE.FrontSide;
    // (it lies on the land: not pushed back like it, or the sand at its foot would win)
    m.polygonOffsetFactor=0;m.polygonOffsetUnits=0;
    m.onBeforeCompile=function(sh,r){
      was.call(this,sh,r);if(sh.fragmentShader.indexOf("varying vec3 vLandN;")<0||sh.fragmentShader.indexOf("#include <alphamap_fragment>")<0)return;
      sh.vertexShader="attribute vec2 aMesa;\nvarying vec2 vMesa;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvMesa=aMesa;");
      sh.fragmentShader="varying vec2 vMesa;\n"+sh.fragmentShader.replace("#include <alphamap_fragment>",GLSL+"\n#include <alphamap_fragment>");
    };
    m.customProgramCacheKey=function(){return key.call(this)+"|mesa1";};
    // (the twin, for a picture from Node; what stands over the ground there is a fallen block)
    m.userData.soft=(c,x,y,z,nx,ny,nz,d)=>{soft(c,x,y,z,nx,ny,nz,d);const h=inBox(x,z)?on(x,z):null;F.redRock(c,x,y,z,nx,ny,nz,d,h&&y<h.y+.12?h.rock:1,y);};
    return m;
  }
  F.mesas=(A,opts,paint)=>{
    if(!F.landSkin)return[];MAT=MAT||material(opts);const out=[];
    for(const q of LIST){
      const s=shape(q,paint),m=new THREE.Mesh(s.g,MAT);m.name="Frontier mesa";m.userData.terrain=true;m.receiveShadow=true;m.castShadow=false;A.root.add(m);out.push(m);
      for(const b of s.blocks)if(b.s>1.5&&C.colliders)C.colliders.push({minX:b.x-b.s*.8,maxX:b.x+b.s*.8,minZ:b.z-b.s*.8,maxZ:b.z+b.s*.8,y0:b.y-b.s,y1:b.y+b.s*.62});
    }
    if(C.markCollidersDirty)C.markCollidersDirty();return out;
  };
})(window.CBZ);

/* src/world/range_land.js
   A MOUNTAIN RANGE, DRAWN. Its shape is a field somebody has made (world/mountain_carve.js carves them), a point every five
   metres: the ground one stands on. This is what it looks like. Frontier's Frostback Range (frontier/land.js) and Gang City's
   Mercy Range (city/snow_range.js) are drawn with it.

     THE PICTURES   what the range is made of, whatever mesh lies under it, so that a mountain keeps its form to the horizon
                      A  5 m    which way the ground faces (r, g), snow lying (b), hollow or crest (a)
                      B  10 m   loose stone (r), wood (g), where water runs (b), how much snow the place is given (a)
                      C  20 m   the colour of the ground; how much sky it sees, or how much it is still the country round it (a)
                      D, E 20 m how high the land stands in the way, to eight sides: the sun goes down behind it
                      R         broken rock, one tile laid in three sizes: the slope of its faces (r, g), its height, its tone
     THE MESH       squares of forty by forty steps, of five metres near the eye, ten, then twenty. Each goes over into the next
                    coarser before that takes its place (`aDrop`: how far off that one lies), so nothing jumps and no gap opens

     range = CBZ.rangeLand(host)
       range.lay(root, opts, tone)   a generator: lays it. opts for its material; tone(col, x, z, y): the ground's display colour
                                     into col, and how much snow lies on it
       range.woodAt(x, z)            how much wood a place carries, 0..1: planted there, and painted from afar (null: not its ground)
       range.shade                   { uniforms, glsl }: the mountain's shadow, for whatever lies or stands round it
       range.look                    what it draws just now
     host    name
             field    { x0, z0, w, d, nx, nz, fine, parcel, px, pz, hx     the ground it covers and its points
                        h, snow, scree, flow                               heights; the rest 0..255, scree and flow every second point
                        rugged(p, r) }                                     is parcel p, r a part of the range?
             height(x, z), coldAt(x, z), snowGiven(x, z, h, gx, gz, flow, cold), grows(x, z, cold)    of the place
             level(x, z, h)   how high that is for what grows there (h itself, if it says nothing)
             wood             { from: [a, b, c, d], line }: the wood begins between a and b, here and there not before c..d, and
                              ends about line
             ask(sh)          what its shader asks the card for (landSkin.ask), air(mat, patch) its haze; both know the place
             hem(x, z)        how much the ground there is still the country's round it, 0..1: lit as that is
             same             the country round it wears the skin of all land (landSkin.GROUND) and has snow of its own, which tone
                              returns: at the hem snow and light are the country's, to the letter, and nobody sees where it begins
             cold, dry, tint, turf, over    GLSL: how cold it is at lp.xz, 0..1; how far into the desert (the sand comes to its foot
                              there); the colour of its rock, a factor; what grows on its soil, over diffuseColor (landSkin.GROUND,
                              if it says nothing); what lies on top of it all
             made(mat)        told of the material                                                                              */
(function(C){
  "use strict";
  if(!C||typeof THREE==="undefined"||!C.landSkin)return;
  const {abs,max,min,floor,hypot,sqrt,atan2,cos,sin,PI}=Math,L=C.landSkin,S=L.sample;
  const sm=(a,b,v)=>{v=(v-a)/(b-a);v=v<0?0:v>1?1:v;return v*v*(3-2*v);},mix=(a,b,t)=>a+(b-a)*t;

  /* broken rock, looked at from in front, v its height: beds of uneven thickness, each in blocks that stand out or back a little
     and end in a step one could stand on; and all of it chipped, scoop against scoop with a sharp edge between, in three sizes */
  let ROCK=null,STONE=null;
  const hash=(i,j,s)=>{let v=Math.imul(i+s*131,1376312589)^Math.imul(j-s*57,1013904223);v=Math.imul(v^v>>>16,2246822519);return((v^v>>>13)>>>0)/4294967296;},mod=(a,n)=>(a%n+n)%n,fade=t=>(t=t<0?0:t>1?1:t,t*t*(3-2*t));
  const waves=(u,v,p,s)=>{u*=p;v*=p;const i=floor(u),j=floor(v),a=fade(u-i),b=fade(v-j),i0=i,i1=i+1===p?0:i+1,j0=j,j1=j+1===p?0:j+1;return mix(mix(hash(i0,j0,s),hash(i1,j0,s),a),mix(hash(i0,j1,s),hash(i1,j1,s),a),b)-.5;};
  // a picture of heights H and tones T that repeats: its slopes (r, g), its height (b), its tone (a)
  function tile(N,H,T,steep){
    const B=new Uint8Array(N*N*4),byte=v=>v<0?0:v>255?255:v;let lo=9,hi=-9;for(const z of H){lo=min(lo,z);hi=max(hi,z);}
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){const k=y*N+x,l=y*N;B[k*4]=byte(127.5+(H[l+(x+1)%N]-H[l+(x+N-1)%N])*steep);B[k*4+1]=byte(127.5+(H[(y+1)%N*N+x]-H[(y+N-1)%N*N+x])*steep);B[k*4+2]=255*(H[k]-lo)/(hi-lo);B[k*4+3]=byte(127.5+T[k]*150);}
    return B;
  }
  // A cell's shape and colour are fixed across thousands of texels. The
  // warp moves a sample by less than one cell. Repeat two rows/columns at
  // each edge for the 3x3 neighbourhood, without rehashing or wrapping it.
  function cells(w,h,build){
    const table=[];
    for(let y=-2;y<h+2;y++)for(let x=-2;x<w+2;x++)table.push(build(mod(x,w),mod(y,h)));
    return table;
  }
  function rockTile(){
    if(ROCK)return ROCK;
    const N=256,H=new Float32Array(N*N),T=new Float32Array(N*N),h=hash,vn=waves;
    const BED=[0,.13,.21,.38,.47,.60,.76,.84,1],CUT=[[5,6,.42,1.5],[11,14,.20,1.6],[25,30,.09,1.7]];
    const chips=CUT.map(([p,q,amp,bend],c)=>{
      const s=20+c*9;
      return {p,q,amp,bend,grid:cells(p,q,(i,j)=>({x:h(i,j,s),y:h(i,j,s+1),base:(h(i,j,s+2)-.5)*.7,
        dx:(h(i,j,s+3)-.5)*1.9,dy:(h(i,j,s+4)-.55)*1.9,tone:(h(i,j,s+6)-.5)*(c?.30:.45)}))};
    });
    // the joints of every bed: where its blocks end
    const J=BED.slice(1).map((_,j)=>{const n=3+floor(h(j,0,70)*3),L=[];for(let i=0;i<n;i++)L.push((i+.2+.6*h(j,i,71))/n);return L;});
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      const u=x/N,v=y/N,U=u+vn(u,v,5,1)*.05+vn(u,v,13,3)*.022,V=mod(v+vn(u,v,3,2)*.05+vn(u,v,9,4)*.022,1);let z=0,t=0;
      let j=0;while(BED[j+1]<=V)j++;const L=J[j],n=L.length,w=mod(U,1);let i=0;while(i<n&&L[i]<=w)i++;const a=L[mod(i-1,n)]-(i===0?1:0),b=L[mod(i,n)]+(i===n?1:0),k=mod(i,n),f=(V-BED[j])/(BED[j+1]-BED[j]),e=min(w-a,b-w)*N;
      const lip=.10+.12*h(j,k,72);z+=.55*(h(j,k,73)-.5)+(f<1-lip?.34*f*(BED[j+1]-BED[j])/.13:.34*(1-(f-1+lip)/lip*1.5)*(BED[j+1]-BED[j])/.13)-(h(j,k,74)<.7?.30*(1-fade(e/2.2)):0);t+=(h(j,k,75)-.5)*.8;
      for(let c=0;c<chips.length;c++){
        const {p,q,amp,bend,grid}=chips[c],A=U*p,D=V*q,i=floor(A),j=floor(D);let d=9,tone=grid[2*(p+4)+2].tone;
        for(let l=-1;l<2;l++)for(let k=-1;k<2;k++){
          const cell=grid[(j+l+2)*(p+4)+i+k+2],ex=A-i-k-cell.x,ey=D-j-l-cell.y;
          const r=cell.base+cell.dx*ex+cell.dy*ey+bend*(ex*ex+ey*ey);
          if(r<d){d=r;tone=cell.tone;}
        }
        z+=amp*d*2.1;t+=tone;
      }
      H[y*N+x]=z+.26*(vn(u,v,18,50)*1.1+vn(u,v,37,51)*.8+vn(u,v,79,52)*.55);T[y*N+x]=t+vn(u,v,6,55)*.6;
    }
    return ROCK=tile(N,H,T,560);
  }
  /* WHAT LIES LOOSE, AND ANY ROCK ONE COULD WALK UP, FROM ABOVE: stones of three sizes, one on the other, each with a flat side of its
     own and a lean, and gravel between. (The beds of the cliff, laid flat, were a scribble.) */
  function stoneTile(){
    if(STONE)return STONE;
    const N=256,H=new Float32Array(N*N),T=new Float32Array(N*N),SIZE=[[5,.34,1,.45],[11,.80,.56,.7],[25,1,.29,.9]];
    const stones=SIZE.map(([p,much,a,tone],c)=>{
      const s=90+c*9;
      return {p,a,grid:cells(p,p,(i,j)=>{
        if(hash(i,j,s)>much)return null;
        const w=hash(i,j,s+3)*3.14,fade=hash(i,j,s+7)-.5;
        return {x:hash(i,j,s+1),y:hash(i,j,s+2),co:cos(w),si:sin(w),ratio:1.1+.7*hash(i,j,s+4),
          r:.38+.32*hash(i,j,s+5),base:.34+.42*hash(i,j,s+6),dx:fade*.75,dy:(hash(i,j,s+8)-.5)*.75,tone:fade*tone};
      })};
    });
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      const u=x/N,v=y/N,U=u+waves(u,v,9,81)*.02,V=v+waves(u,v,9,82)*.02;let z=.10*waves(u,v,12,83)+.10*waves(u,v,53,84)-.05,t=-.10+.3*waves(u,v,30,85);
      for(let c=0;c<stones.length;c++){
        const {p,a,grid}=stones[c],A=U*p,D=V*p,i=floor(A),j=floor(D);
        for(let l=-1;l<2;l++)for(let k=-1;k<2;k++){
          const cell=grid[(j+l+2)*(p+4)+i+k+2];if(!cell)continue;
          const ex=A-i-k-cell.x,ey=D-j-l-cell.y;if(ex*ex+ey*ey>.66)continue;
          const p1=ex*cell.co+ey*cell.si,p2=(ey*cell.co-ex*cell.si)*cell.ratio;
          const q=max(abs(p1),abs(p2),(abs(p1)+abs(p2))*.76)/cell.r;if(q>=1)continue;
          const top=a*(cell.base*min(1,(1-q)*3.4)+cell.dx*p1+cell.dy*p2)+.05*waves(u,v,41,86);if(top>z){z=top;t=cell.tone;}
        }
      }
      H[y*N+x]=z;T[y*N+x]=t+.3*waves(u,v,6,87);
    }
    return STONE=tile(N,H,T,420);
  }

  C.rangeLand=function(host){
  const G=host.field,PHONE=C.deviceClass==="phone"||!!C.isMobileDevice;

  // ---- the pictures -----------------------------------------------------------
  const W5=G.nx-1,D5=G.nz-1,W10=W5/2,D10=D5/2,W20=W5/4,D20=D5/4,PIC={};
  const isRange=(p,r)=>p>=0&&r>=0&&p<G.px&&r<G.pz&&G.rugged(p,r);
  function* pictures(tone){
    const {h:H,nx:NX,nz:NZ}=G,FN=G.parcel/G.fine;
    // (what borders on the range, two points deep, so that it faces the right way at its hem)
    for(let r=0;r<G.pz;r++)for(let p=0;p<G.px;p++)if(!isRange(p,r)){
      let by=false;for(let j=-1;j<2;j++)for(let i=-1;i<2;i++)by=by||isRange(p+i,r+j);if(!by)continue;
      for(let j=0;j<=FN;j++)for(let i=0;i<=FN;i++){const e=min(i,j,FN-i,FN-j);if(e<1||e>4)continue;const a=p*FN+i,b=r*FN+j;H[b*NX+a]=host.height(G.x0+a*G.fine,G.z0+b*G.fine);}
    }
    yield;
    const A=PIC.A=new Uint8Array(W5*D5*4),at=(i,j)=>H[(j<0?0:j>=NZ?NZ-1:j)*NX+(i<0?0:i>=NX?NX-1:i)];
    for(let j=0;j<D5;j++){
      for(let i=0;i<W5;i++){
        const k=j*NX+i,o=(j*W5+i)*4,y=H[k],e=at(i+1,j),w=at(i-1,j),s=at(i,j+1),n=at(i,j-1),gx=(e-w)/10,gz=(s-n)/10,q=1/sqrt(1+gx*gx+gz*gz);
        const c=((at(i+4,j)+at(i-4,j)+at(i,j+4)+at(i,j-4))/4-y)*.10+((e+w+s+n)/4-y)*.45;
        A[o]=127.5-127*gx*q;A[o+1]=127.5-127*gz*q;A[o+2]=G.snow[k];A[o+3]=127.5+127*c/(1+abs(c));
      }
      if(!(j&31))yield;
    }
    // The 5 m normals above are cheaper to rebuild than to store. The
    // climate, horizon and rock textures below are expensive and compact.
    // Only Frontier currently supplies a versioned source key.
    const key=G.lightKey, saved=key&&C.bakeGet("frontier-range-light",key);
    const wood=PIC.wood=new Uint8Array(W10*D10);
    if(saved&&["B","C","D","E","R","S"].every(k=>saved[k] instanceof Uint8Array&&
        saved[k].length===4*(k==="B"?wood.length:k==="R"||k==="S"?256*256:W20*D20))){
      for(const k of ["B","C","D","E","R","S"])PIC[k]=saved[k];
      for(let i=0;i<wood.length;i++)wood[i]=PIC.B[i*4+1];
      return;
    }
    const B=PIC.B=new Uint8Array(W10*D10*4),K=PIC.C=new Uint8Array(W20*D20*4),D=PIC.D=new Uint8Array(W20*D20*4),E=PIC.E=new Uint8Array(W20*D20*4);
    // the colour of the ground, and the weather, a point every twenty metres
    const cold=new Float32Array((W20+1)*(D20+1)),lies=new Float32Array((W20+1)*(D20+1)),hems=new Float32Array((W20+1)*(D20+1)),col=new THREE.Color();
    for(let j=0;j<=D20;j++){
      for(let i=0;i<=W20;i++){
        const x=G.x0+i*20,z=G.z0+j*20;cold[j*(W20+1)+i]=host.coldAt(x,z);hems[j*(W20+1)+i]=host.hem?host.hem(x,z):0;if(i===W20||j===D20)continue;
        const o=(j*W20+i)*4;lies[j*(W20+1)+i]=tone(col,x,z,H[j*4*NX+i*4]);K[o]=255*min(1,col.r);K[o+1]=255*min(1,col.g);K[o+2]=255*min(1,col.b);
      }
      if(!(j&15))yield;
    }
    for(let j=0;j<D10;j++){
      for(let i=0;i<W10;i++){
        const a=i*2,b=j*2,k=b*NX+a,o=(j*W10+i)*4,y=H[k],x=G.x0+i*10,z=G.z0+j*10,gx=(at(a+2,b)-at(a-2,b))/20,gz=(at(a,b+2)-at(a,b-2))/20,e=j*G.hx+i,fl=G.flow[e]/255,sc=G.scree[e]/255;
        const c=mix(cold[(j>>1)*(W20+1)+(i>>1)],cold[(j+1>>1)*(W20+1)+(i+1>>1)],.5),lv=host.level?host.level(x,z,y):y,w=lv<WOOD.from[0]?0:woodOf(x,z,lv,hypot(gx,gz),c,fl,sc);
        B[o]=255*sc;B[o+1]=255*w;B[o+2]=255*fl;const mid=A=>mix(A[(j>>1)*(W20+1)+(i>>1)],A[(j+1>>1)*(W20+1)+(i+1>>1)],.5),its=mid(lies);
        B[o+3]=255*mix(max(host.snowGiven(x,z,y,gx,gz,fl,c),its),its,host.same?mid(hems):0);wood[j*W10+i]=255*w;
      }
      if(!(j&31))yield;
    }
    // how high the land stands in the way, to eight sides
    // (the survey holds the range alone and is 0 beside it: there the country's own height stands, or every hill at the hem is a cliff and throws a shadow)
    const L=new Float32Array((W20+1)*(D20+1));
    for(let j=0;j<=D20;j++){for(let i=0;i<=W20;i++)L[j*(W20+1)+i]=H[j*4*NX+i*4]||host.height(G.x0+i*20,G.z0+j*20);if(!(j&7))yield;}
    const far=[1,2,3,5,8,12,18,26,38,56,80],low=(i,j)=>i<0||j<0||i>W20||j>D20?0:L[j*(W20+1)+i];
    // Every origin is an integer grid point. These 88 offsets round the
    // same way at every origin, in all eight compass directions.
    const rays=Array.from({length:8},(_,q)=>{
      const dx=cos(q*PI/4),dz=sin(q*PI/4);
      return far.map(d=>({dx:Math.round(dx*d),dz:Math.round(dz*d),distance:d*20}));
    });
    for(let j=0;j<D20;j++){
      for(let i=0;i<W20;i++){
        const y=low(i,j)+1,o=(j*W20+i)*4;let sky=0;
        for(let q=0;q<8;q++){
          const ray=rays[q];let t=0;for(let k=0;k<ray.length;k++){const r=ray[k],v=(low(i+r.dx,j+r.dz)-y)/r.distance;if(v>t)t=v;}
          const a=atan2(t,1);(q<4?D:E)[o+q%4]=a/(PI/2)*255;sky+=cos(a)*cos(a)/8;
        }
        const hem=hems[j*(W20+1)+i];K[o+3]=hem>0?127.5+127.5*hem:127.5*sky;
      }
      if(!(j&7))yield;
    }
    PIC.R=rockTile();yield;PIC.S=stoneTile();
    if(key)C.bakePut("frontier-range-light",key,{B,C:K,D,E,R:PIC.R,S:PIC.S});
  }
  /* THE WOOD: to a line that the cold and the ground move, thinner and thinner below it, out of the chutes where the snow comes
     down, off loose stone and off what is too steep, in stands with clearings between. */
  const WOOD=host.wood||{from:[12,26,30,60],line:236};
  function woodOf(x,z,y,sl,cold,flow,scree){
    const line=WOOD.line-52*cold+90*(S(0,x/470+.3,z/470)-.5)-30*sm(.4,.8,flow),stand=sm(.30,.46,S(0,x/57+.13,z/57+.13)*.42+S(0,(x+z*.4)/211,(z-x*.4)/211)*.58);
    const w=sm(WOOD.from[0],WOOD.from[1],y)*sm(WOOD.from[2],WOOD.from[3],y+(S(0,x/57+.13,z/57+.13)-.5)*(WOOD.from[3]-14))*(1-sm(line-60,line+50,y))*(1-sm(.72,1.15,sl))*(1-.9*sm(.42,.72,flow)*sm(.35,.6,sl))*(1-scree)*mix(stand,1,.35*sm(.2,.5,sl));return w>.02&&host.grows?w*host.grows(x,z,cold):w;
  }
  const woodAt=(x,z)=>{
    const u=(x-G.x0)/10,v=(z-G.z0)/10,w=PIC.wood;if(!w||u<0||v<0||u>=W10-1||v>=D10-1)return null;
    const i=floor(u),j=floor(v),f=u-i,g=v-j,k=j*W10+i;return mix(mix(w[k],w[k+1],f),mix(w[k+W10],w[k+W10+1],f),g)/255;
  };
  function texture(k,w,h,srgb,wrap){
    const t=new THREE.DataTexture(PIC[k],w,h,THREE.RGBAFormat,THREE.UnsignedByteType);t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=PHONE?2:4;t.name=host.name+" "+k;
    if(wrap)t.wrapS=t.wrapT=THREE.RepeatWrapping;if(srgb&&THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;
    if(!C.keepTextures)t.onUpdate=()=>{C.packImage?.(t);PIC[k]=null;};         // (the card has it)
    return t;
  }

  // ---- the skin ---------------------------------------------------------------
  const SUN={value:new THREE.Vector4(0,1,0,.5)},WA={value:new THREE.Vector4()},WB={value:new THREE.Vector4()},LOD={value:new THREE.Vector2(PHONE?160:290,PHONE?900:1350)};
  const at=n=>`q+vec2(${(.5/(W5/n)).toFixed(7)},${(.5/(D5/n)).toFixed(7)})`,V3=(a,b,c)=>`vec3(${a.toFixed(3)},${b.toFixed(3)},${c.toFixed(3)})`;
  /* THE MOUNTAIN'S SHADOW, for whatever lies or stands round it: 1 in the sun, 0 where the land stands in the way of it. (Low
     ground has it from afar only: a street, a car and a man in the same place are lit by the sun of the hour.) */
  const SHADE={uRgD:{value:null},uRgE:{value:null},uRgSun:SUN,uRgWA:WA,uRgWB:WB};
  const shade={uniforms:SHADE,glsl:`uniform sampler2D uRgD,uRgE; uniform vec4 uRgSun,uRgWA,uRgWB;
float rangeShade(vec3 p,float eye){
  vec2 q=(p.xz-vec2(${G.x0}.0,${G.z0}.0))/vec2(${G.w}.0,${G.d}.0); float k=max(smoothstep(120.0,420.0,eye),smoothstep(8.0,30.0,p.y)); if(k<=0.0||min(q.x,q.y)<0.0||max(q.x,q.y)>1.0)return 1.0;
  q+=${`vec2(${(.5/W20).toFixed(7)},${(.5/D20).toFixed(7)})`}; float h=dot(textureLod(uRgD,q,0.0),uRgWA)+dot(textureLod(uRgE,q,0.0),uRgWB); return mix(1.0,smoothstep(h-0.03,h+0.045,uRgSun.w),k);
}
`};
  // for what stands on it in many copies, a wood or a heath: each is in the sun or in the shade by its foot. shift: what that shader calls the country's own
  shade.foot=(sh,shift)=>{
    if(sh.vertexShader.indexOf("#include <project_vertex>")<0||sh.fragmentShader.indexOf("#include <aomap_fragment>")<0)return;Object.assign(sh.uniforms,SHADE);
    sh.vertexShader="varying float vHillSun;\n"+shade.glsl+sh.vertexShader.replace("#include <project_vertex>",`#include <project_vertex>
vHillSun=1.0;
#ifdef USE_INSTANCING
{ vec3 ft=(modelMatrix*vec4(instanceMatrix[3].xyz,1.0)).xyz; vHillSun=rangeShade(ft${shift?"-"+shift:""},distance(ft,cameraPosition)); }
#endif`);
    sh.fragmentShader="varying float vHillSun;\n"+sh.fragmentShader.replace("#include <aomap_fragment>","#include <aomap_fragment>\nreflectedLight.directDiffuse*=vHillSun;");
  };
  const DECL=`
uniform sampler2D uRgA,uRgB,uRgC,uRgR,uRgS;
vec3 rgN=vec3(0.0,1.0,0.0); vec3 rgLit=vec3(1.0,1.0,0.0); float rgHem=0.0;               // which way it faces; the sun it gets, the sky, snow on it; still the country's own ground
// one size of the broken rock: seen from the side it faces to, never drawn down a face from above. o: how its beds lie (cos, sin) to
// the great ones, which are level with bed. g: its slopes, r: its height and tone
void rockAt(vec3 p,float bed,float s,vec2 o,float wx,float up,float k,inout vec3 g,inout vec2 r){
  if(up<0.98){
    float a=k*wx*(1.0-up),b=k*(1.0-wx)*(1.0-up);
    if(wx>0.02){vec4 t=texture2D(uRgR,vec2(o.x*p.z+o.y*bed,o.x*bed-o.y*p.z)/s)-0.5;g+=a*vec3(0.0,o.y*t.r+o.x*t.g,o.x*t.r-o.y*t.g);r+=a*t.ba;}
    if(wx<0.98){vec4 t=texture2D(uRgR,vec2(o.x*p.x+o.y*bed,o.x*bed-o.y*p.x)/s+0.37)-0.5;g+=b*vec3(o.x*t.r-o.y*t.g,o.y*t.r+o.x*t.g,0.0);r+=b*t.ba;}
  }
  // (what one could walk up lies in stones, no bed runs through them. Every size is turned another way)
  if(up>0.02){float a=cos(s),b=sin(s),c=k*up*(s>20.0?0.6:1.0);vec4 t=texture2D(uRgS,vec2(a*p.x-b*p.z,b*p.x+a*p.z)/s)-0.5;g+=c*vec3(a*t.r+b*t.g,0.0,a*t.g-b*t.r);r+=c*t.ba;}
}
`;
  const SKIN=`
{
  vec3 lp=vLandW; float ly=lp.y, eye=distance(cameraPosition-uShift,lp); vec2 q=(lp.xz-vec2(${G.x0}.0,${G.z0}.0))/vec2(${G.w}.0,${G.d}.0); cbzDry=`+(host.dry||"0.0")+`;
  vec4 ra=texture2D(uRgA,${at(1)}), rb=texture2D(uRgB,${at(2)}), k1=texture2D(uLandN,lp.xz/57.0+0.13), k2=texture2D(uLandN,vec2(lp.x+lp.z*0.4,lp.z-lp.x*0.4)/211.0), k3=texture2D(uLandN,lp.xz/19.0+0.4);
  vec3 N=vec3(ra.r*2.0-1.0,0.0,ra.g*2.0-1.0); N.y=sqrt(max(0.02,1.0-dot(N,N))); N=normalize(N);
  float st=length(N.xz)/N.y, hollow=ra.a*2.0-1.0, give=rb.a, run=rb.b; vec4 rc=texture2D(uRgC,${at(4)}); float hem=max(0.0,rc.a*2.0-1.0);
  // the rock, in four sizes: the small ones where they can be seen, the great one from afar
  vec2 an=abs(N.xz), rel=vec2(0.0); float wx=smoothstep(0.35,0.65,an.x/(an.x+an.y+1e-4)), up=smoothstep(0.64,0.84,N.y), far=smoothstep(260.0,900.0,eye), bed=ly+lp.x*0.21-lp.z*0.12+(texture2D(uLandN,lp.xz/760.0).r-0.5)*30.0; vec3 g=vec3(0.0);
  if(far>0.01)rockAt(lp,bed+9.0,167.0,vec2(1.0,0.0),wx,up,far*0.8,g,rel);
  // (drawn out of line by the wide noise: from afar one counts its rows else)
  rockAt(lp+38.0*vec3(k2.r-0.5,0.0,k2.g-0.5),bed,43.0,vec2(1.0,0.0),wx,up,1.0-0.2*far-0.35*smoothstep(900.0,2200.0,eye),g,rel);
  if(eye<900.0)rockAt(lp,bed+2.7,9.7,vec2(0.996,0.087),wx,up,0.85*(1.0-smoothstep(350.0,900.0,eye)),g,rel);
  if(eye<150.0)rockAt(lp,bed+1.3,2.3,vec2(0.985,-0.174),wx,up,0.7*(1.0-smoothstep(45.0,150.0,eye)),g,rel);
  vec3 Nr=normalize(N-1.5*(g-N*dot(g,N)));
  float rk=smoothstep(0.58,0.80,st+(k1.r-0.5)*0.34+rel.x*0.30-0.10*smoothstep(-0.2,0.5,hollow));
  float sc=smoothstep(0.30,0.60,rb.r+rel.x*0.30+(k3.b-0.5)*0.2)*(1.0-rk);
  // the wood from afar: stands of it, with clearings, where its trees are too small to be seen one by one. (Those that count are planted)
  float fir=eye>500.0?smoothstep(0.50,0.70,rb.g*(1.0-rk)*0.80+(k3.r-0.5)*0.50+(k1.r-0.5)*0.55)*smoothstep(500.0,1300.0,eye):0.0;
  // how deep the snow is: what the place is given, less what the slope lets go. A step in a cliff holds a little, a chute more, a crack a trace
  float deep=ra.b*1.45+give*(1.15*smoothstep(0.50,0.78,N.y)+0.95*rk*smoothstep(0.58,0.84,Nr.y)*smoothstep(0.38,0.66,k1.r*0.55+k3.r*0.30+k2.r*0.15)+0.55*smoothstep(0.42,0.75,run)*smoothstep(0.42,0.60,N.y))-0.55*max(0.0,-hollow)*(1.0-0.5*give);
  float fray=rel.x*0.62+(k3.r-0.5)*0.34, sn=smoothstep(0.50,0.80,deep-fray); sn=max(sn,rk*0.55*smoothstep(0.24,0.60,deep)*smoothstep(-0.05,0.30,(k3.b-0.5)*0.7-rel.x));
  float soil=(1.0-rk)*(1.0-sn)*(1.0-sc);
  if(soil>0.02`+(host.same?"||hem>0.0":"")+`){ float landSnow=`+(host.same?"hem>0.0?give:0.0":"0.0")+`;`+(host.turf||L.GROUND)+`
#ifdef LAND_SAND
    if(cbzSandA>0.005)cbzSand(diffuseColor.rgb,cbzDN,lp,N,eye,cbzSandA,0.0);
#endif
`+L.WET+`
  }
`+(host.same?"  sn=mix(sn,cbzSnowA,hem*(1.0-rk)); soil=(1.0-rk)*(1.0-sn)*(1.0-sc);\n":"")+`#ifdef CBZ_GR
  grLean*=soil; grAO=mix(1.0,grAO,soil); grShine*=soil;
#endif
  float duff=soil*smoothstep(0.10,0.55,rb.g);                                    // (under trees: needles and shade)
  vec3 base=mix(diffuseColor.rgb,${V3(.034,.036,.021)}*(0.7+0.7*k3.r),duff*0.72);
  float band=texture2D(uLandN,vec2(0.37+(lp.x+lp.z)*0.0004,bed/118.0)).r;
  vec3 rock=mix(${V3(.062,.062,.066)},${V3(.236,.220,.196)},smoothstep(0.24,0.64,band*0.42+k2.r*0.32+k1.r*0.14+rel.y*0.40));
  rock=mix(rock,${V3(.190,.148,.110)},smoothstep(0.55,0.80,k2.b*0.4+k1.b*0.2+band*0.4)*0.40);
  rock*=(0.58+0.84*clamp(rel.x*0.8+0.5,0.0,1.0))*(1.0-0.40*smoothstep(-0.08,-0.42,rel.x))`+(host.tint?"*"+host.tint:"")+`;
  vec3 loose=mix(${V3(.150,.142,.130)},${V3(.262,.246,.222)},clamp(rel.x*0.9+0.5,0.0,1.0))*(0.84+0.32*k1.b);
  float cold=`+host.cold+`;
  vec3 trees=mix(${V3(.017,.032,.019)},${V3(.050,.064,.062)},cold*0.6)*(0.62+0.76*k3.b);
  base=mix(mix(base,loose,sc),rock,rk); base=mix(base,trees,fir); sn*=1.0-0.90*fir;
  /* THE SNOW is world/snow_look.js's, like the lowland's: drifts, the crust the wind cut, ice where it scoured a steep place */
  vec3 Ns=N, snow=${V3(.43,.455,.485)}, lean=cbzDN*soil;
#ifdef CBZ_SNOW
  if(sn>0.02){
    // (the wind works it where it can stand; on a steep face it has slid, and is smooth. Where the sun only skims it, light
    // goes through the crests: they are no white lines on black)
    float slid=smoothstep(0.30,0.70,st)*smoothstep(8.0,45.0,eye); vec3 sd=vec3(0.0); cbzSnow(snow,sd,lp,N,eye,1.0,0.0); snow=mix(snow,${V3(.43,.455,.485)}*(0.94+0.12*k1.r),0.6*slid*(1.0-cbzSnI)); cbzSnA=mix(cbzSnA,1.0,0.6*slid); Ns=normalize(N+(1.0-rk*0.5)*(1.0-0.70*slid)*mix(0.35,1.0,smoothstep(0.02,0.34,dot(N,uRgSun.xyz)))*sd); Ns=normalize(Ns+g*(4.0*sn*(1.0-sn)*0.7*(1.0-smoothstep(25.0,110.0,eye))/(length(g)+0.15)));
  }
#endif
  base=mix(base,snow,sn)`+(host.same?"*(1.0+hem*landRim*vec3(0.62,0.56,0.46))":"")+`;
  { vec3 dn=Ns-N; cbzSnowA=sn; landRun(base,dn,lp,N,eye); Ns=normalize(N+dn); sn=max(sn,cbzSnowA); }
  rgN=normalize(mix(mix(N+lean,Nr,max(rk,sc*0.75)),Ns,sn)); cbzSnD=vec3(0.0);
  rgHem=hem*(1.0-rk)`+(host.same?"":"*(1.0-sn)")+`;
  rgLit=vec3(rangeShade(lp,eye),min(1.0,rc.a*2.0)*(1.0-0.42*max(hollow,0.0))*(1.0-0.45*rk*(1.0-sn)*clamp(0.3-rel.x,0.0,1.0)),sn);
  // (in the shade as well one side of a rock is lighter than the other: the sky is not as bright all round)
  rgLit.y*=(1.0+0.38*(1.0-rgLit.x))*(1.0+0.9*(1.0-rgLit.x)*dot(rgN-N,normalize(vec3(-uRgSun.z,0.5,uRgSun.x)))); rgLit.y=mix(rgLit.y,1.0,rgHem);`+(host.same?"":" rgLit.x=mix(rgLit.x,1.0,rgHem);")+`
  diffuseColor.rgb=base;
}`+(host.over||"");
  function skin(opts){
    const m=new THREE.MeshLambertMaterial(Object.assign({polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:8},opts)),T={uRgA:texture("A",W5,D5),uRgB:texture("B",W10,D10),uRgC:texture("C",W20,D20,true),uRgR:texture("R",256,256,false,true),uRgS:texture("S",256,256,false,true)};
    m.name="range-land";if(host.made)host.made(m);SHADE.uRgD.value=texture("D",W20,D20);SHADE.uRgE.value=texture("E",W20,D20);m.userData.pictures=T;
    return host.air(m,sh=>{
      if(sh.vertexShader.indexOf("#include <begin_vertex>")<0||sh.fragmentShader.indexOf("#include <normal_fragment_maps>")<0)return;
      sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>\n"+DECL);host.ask(sh);for(const k in T)sh.uniforms[k]={value:T[k]};sh.uniforms.uRgLod=LOD;
      sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>\nattribute vec2 aDrop;\nuniform vec2 uRgLod;")
        .replace("#include <beginnormal_vertex>","vec3 objectNormal=vec3(0.0,1.0,0.0);")
        .replace("#include <begin_vertex>",`#include <begin_vertex>
{ float rd=distance((modelMatrix*vec4(transformed,1.0)).xyz,cameraPosition); vec2 rg=smoothstep(uRgLod*0.60,uRgLod*0.94,vec2(rd)); transformed.y+=mix(aDrop.x*rg.x,aDrop.y,rg.y); }`);
      sh.fragmentShader=sh.fragmentShader.replace("#include <map_fragment>",`{ vec2 q=(vLandW.xz-vec2(${G.x0}.0,${G.z0}.0))/vec2(${G.w}.0,${G.d}.0); diffuseColor.rgb*=texture2D(uRgC,${at(4)}).rgb${opts.map?"*texture2D(map,vLandW.xz/12.0).rgb":""}; }`)
        .replace("#include <color_fragment>","#include <color_fragment>"+SKIN)
        .replace("#include <normal_fragment_maps>","#include <normal_fragment_maps>\nnormal=normalize((viewMatrix*vec4(rgN,0.0)).xyz);")
        /* THE LIGHT ON IT. The sun it gets is the sun of the hour, but never from straight above: at noon a mountain has no form,
           and it is only its form one looks at. Where other land stands in the way there is none of it: the sky alone lights it. */
        .replace("#include <lights_fragment_begin>","vec3 rgNow=(viewMatrix*vec4(uCbzHazeSun,0.0)).xyz, rgTo=(viewMatrix*vec4(uRgSun.xyz,0.0)).xyz;\n"+THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );","getDirectionalLightInfo( directionalLight, directLight );\n\t\tif(dot(directLight.direction,rgNow)>0.998){directLight.direction=normalize(mix(rgTo,rgNow,rgHem));directLight.color*=rgLit.x;}"))
        .replace("#include <lights_fragment_end>","#include <lights_fragment_end>\n#ifdef CBZ_SNOW\n{ vec3 sp=vec3(0.0); cbzSnowLight(reflectedLight.directDiffuse,reflectedLight.indirectDiffuse,sp,vLandW,rgN,distance(cameraPosition-uShift,vLandW),rgLit.z); }\n#endif\nreflectedLight.indirectDiffuse*=rgLit.y;");
    });
  }
  // the sun the range is shown by, and which of the eight horizons it stands over
  function sunNow(){
    const U=C.aerialHazeUniforms,v=U&&U.uCbzHazeSun.value;if(!v)return;
    const l=hypot(v.x,v.z),e=atan2(v.y,l),el=e<.6?e:.6+(e-.6)*.35,w=sm(.6,1.15,e),x=mix(v.x/(l||1),-.93,w),z=mix(v.z/(l||1),-.37,w),q=hypot(x,z)||1,c=cos(el),a=(atan2(z/q,x/q)/(PI/4)+8)%8,i=floor(a),f=a-i;
    SUN.value.set(x/q*c,sin(el),z/q*c,max(0,el)/(PI/2));const W=[0,0,0,0,0,0,0,0];W[i%8]=1-f;W[(i+1)%8]+=f;WA.value.set(W[0],W[1],W[2],W[3]);WB.value.set(W[4],W[5],W[6],W[7]);
  }

  // ---- the mesh ---------------------------------------------------------------
  const Q=40,V=Q+1,NEAR=new Map();let INDEX=null,MAT=null,GROUP=null,NODES=null,stamp=0;
  // forty by forty squares, one quarter of them after the other
  function index(){
    const I=new Uint16Array(Q*Q*6);let n=0;
    for(const [a,b] of [[0,0],[20,0],[0,20],[20,20]])for(let j=b;j<b+20;j++)for(let i=a;i<a+20;i++){const k=j*V+i;for(const e of [k,k+V,k+1,k+1,k+V,k+V+1])I[n++]=e;}
    return INDEX=new THREE.BufferAttribute(I,1);
  }
  // the ground at a point of the survey as the mesh of every s-th point has it
  function coarse(i,j,s){
    const H=G.h,NX=G.nx,c=i-i%s,d=j-j%s,u=(i-c)/s,v=(j-d)/s,k=d*NX+c,r=u?s:0,t=v?s*NX:0,a=H[k];if(!r&&!t)return a;
    const b=H[k+r],e=H[k+t];if(u+v<=1)return a+(b-a)*u+(e-a)*v;const f=H[k+r+t];return f+(e-f)*(1-u)+(b-f)*(1-v);
  }
  // a square whose corner is point (i0, j0), a point of it every s of the survey's
  function square(i0,j0,s){
    const P=new Float32Array(V*V*3),D=s<4?new Float32Array(V*V*2):null,NX=G.nx,lo=[1e9,1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9,-1e9];
    for(let j=0,n=0;j<V;j++)for(let i=0;i<V;i++,n++){
      const a=min(NX-1,i0+i*s),b=min(G.nz-1,j0+j*s),y=G.h[b*NX+a];P[n*3]=G.x0+a*G.fine;P[n*3+1]=y-.01;P[n*3+2]=G.z0+b*G.fine;
      if(D){D[n*2]=s<2?coarse(a,b,2)-y:0;D[n*2+1]=coarse(a,b,4)-y;}
      for(let q=0;q<4;q++)if((q&1?i>=20:i<=20)&&(q&2?j>=20:j<=20)){lo[q]=min(lo[q],y);hi[q]=max(hi[q],y);}
    }
    const o={i0,j0,s,pos:new THREE.BufferAttribute(P,3),drop:D&&new THREE.BufferAttribute(D,2),lo,hi,part:[],used:0};
    if(PHONE&&!C.keepTextures)for(const a of [o.pos,o.drop])if(a)a.onUpload(function(){C.held?.after(this);});
    return o;
  }
  // its mesh: all of it (q = 4, or those of its quarters that are there), or one quarter
  function mesh(o,q,have){
    if(o.part[q])return o.part[q];
    const g=new THREE.BufferGeometry(),w=o.s*G.fine*20,x=G.x0+o.i0*G.fine,z=G.z0+o.j0*G.fine,all=q===4;g.setAttribute("position",o.pos);if(o.drop)g.setAttribute("aDrop",o.drop);
    if(all&&have&&have.length<4){const I=new Uint16Array(have.length*2400);have.forEach((e,n)=>I.set(INDEX.array.subarray(e*2400,e*2400+2400),n*2400));g.setIndex(new THREE.BufferAttribute(I,1));}
    else{g.setIndex(INDEX);if(!all)g.setDrawRange(q*2400,2400);}
    const u=all?have||[0,1,2,3]:[q],b=new THREE.Box3();for(const e of u){b.expandByPoint(TMP.set(x+(e&1?w:0),o.lo[e]-3,z+(e&2?w:0)));b.expandByPoint(TMP.set(x+(e&1?2*w:w),o.hi[e]+3,z+(e&2?2*w:w)));}
    g.boundingBox=b;g.boundingSphere=b.getBoundingSphere(new THREE.Sphere());
    const m=new THREE.Mesh(g,MAT);m.name=host.name;m.receiveShadow=true;m.visible=false;m.matrixAutoUpdate=false;m.userData.terrain=m.userData.block=true;GROUP.add(m);m.matrixWorld.copy(GROUP.matrixWorld);return o.part[q]=m;      // (made while one looks: the country may stand shifted, frontier/jail.js)
  }
  const TMP=new THREE.Vector3(),SHOWN=[],EYE={x:1e9,y:0,z:0};
  function show(m){if(m.userData.at!==stamp){m.userData.at=stamp;m.visible=true;SHOWN.push(m);}}
  const reach=(o,q,e)=>{const w=o.s*G.fine*20,x=G.x0+o.i0*G.fine+(q&1?w:0),z=G.z0+o.j0*G.fine+(q&2?w:0),dx=max(x-e.x,0,e.x-x-w),dz=max(z-e.z,0,e.z-z-w),dy=max(o.lo[q]-e.y,0,e.y-o.hi[q]);return hypot(dx,dy,dz);};
  // which squares stand for the ground, from where the eye is
  function choose(e){
    stamp++;const was=SHOWN.splice(0),[near,mid]=[LOD.value.x,LOD.value.y];
    for(const n of NODES){
      const d=n.have.map(q=>reach(n.far,q,e));if(d.every(v=>v>=mid)){show(mesh(n.far,4,n.have));continue;}
      n.have.forEach((q,k)=>{
        if(d[k]>=mid){show(mesh(n.far,q));return;}
        const o=n.mid[q]||(n.mid[q]=square(n.i0+(q&1?80:0),n.j0+(q&2?80:0),2)),c=[0,1,2,3].map(v=>reach(o,v,e));if(c.every(v=>v>=near)){show(mesh(o,4));return;}
        for(let v=0;v<4;v++)if(c[v]>=near)show(mesh(o,v));else{
          const i0=o.i0+(v&1?40:0),j0=o.j0+(v&2?40:0),key=j0*4096+i0;let s=NEAR.get(key);if(!s)NEAR.set(key,s=square(i0,j0,1));s.used=stamp;show(mesh(s,4));
        }
      });
    }
    for(const m of was)if(m.userData.at!==stamp)m.visible=false;
    if(NEAR.size>(PHONE?20:44))for(const [k,s] of NEAR)if(s.used<stamp-3){for(const m of s.part)if(m){GROUP.remove(m);m.geometry.dispose();}NEAR.delete(k);if(NEAR.size<=(PHONE?14:32))break;}
  }
  function tick(){
    const c=C.camera&&C.camera.position;if(!c||!NODES||!GROUP.parent)return;sunNow();
    const s=GROUP.parent.position,x=c.x-s.x,y=c.y-s.y,z=c.z-s.z;if(abs(x-EYE.x)+abs(y-EYE.y)+abs(z-EYE.z)<4)return;EYE.x=x;EYE.y=y;EYE.z=z;choose(EYE);
  }
  const look={get squares(){return SHOWN.length;},get near(){return NEAR.size;},lod:LOD.value,tick:()=>{EYE.x=1e9;tick();},sun:SUN.value,pictures:PIC};

  function* lay(root,opts,tone){
    for(let r=0;r<G.pz;r++){for(let p=0;p<G.px;p++)isRange(p,r);yield;}
    if(!G.h)return;yield* pictures(tone);yield;
    index();MAT=skin(opts);GROUP=new THREE.Group();GROUP.name=host.name+" land";GROUP.userData.terrain=true;root.add(GROUP);NODES=[];
    for(let r=0;r<G.pz;r+=2)for(let p=0;p<G.px;p+=2){
      const have=[0,1,2,3].filter(q=>isRange(p+(q&1),r+(q>>1)));if(!have.length)continue;
      const n={i0:p*80,j0:r*80,have,far:square(p*80,r*80,4),mid:[]};NODES.push(n);mesh(n.far,4,have);yield;
      for(const q of have){n.mid[q]=square(n.i0+(q&1?80:0),n.j0+(q&2?80:0),2);yield;}
    }
    C.cityDistantLandmarkFar=max(C.cityDistantLandmarkFar||0,8400);tick();C.onAlways?.(91.9,tick);
  }
  return {lay,woodAt,shade,look};
  };
})(window.CBZ);

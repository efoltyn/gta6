/* src/world/land_skin.js
   WHAT OPEN GROUND IS MADE OF, whichever mesh it is drawn with (frontier/land.js, world/range_land.js): one tile of noise, one
   of wind-worked snow, and the GLSL that makes soil, grass, brush, snow and a groomed ski run of them. Bytes, not a canvas, so
   that tools/lib/soft-shot.mjs can show it without a browser.

     CBZ.landSkin
       .sample(c, u, v)     channel c of the noise at (u, v), 1 = one tile
       .noise(), .snow()    the two tiles as textures;  .tex(bytes, w, h, srgb)  any other
       .run(R)              the uniforms of a groomed run
       .GROUND              a block of a fragment shader: the ground at vLandW over diffuseColor. It asks for landSnow (how much
                            snow the place is given, 0..1) and leaves landDip (how the snow leans) and landGlint
       .ask(sh, o)          what such a shader asks the card for: where the pixel lies, the sun, the tiles.
                            o.run a run's uniforms; o.uniforms, o.decl the caller's own; o.still the world does not shift under it;
                            o.sun the shader has the sun already (uCbzHazeSun)                                                  */
(function(C){
  "use strict";
  if(!C||typeof THREE==="undefined")return;
  const N=256,PHONE=()=>C.deviceClass==="phone"||!!C.isMobileDevice;
  const sm=(a,b,v)=>{v=(v-a)/(b-a);v=v<0?0:v>1?1:v;return v*v*(3-2*v);},mix=(a,b,t)=>a+(b-a)*t;
  let BYTES=null,TEX=null,SNOW=null;
  // R: large to small; G: ridged, the crack lines near 1; B: fine grain
  function bytes(){
    if(BYTES)return BYTES;
    const hash=(i,j,s)=>{let h=Math.imul(i+s*131,374761393)+Math.imul(j-s*57,668265263)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296;};
    const layer=(p,s)=>{const g=new Float32Array(p*p);for(let j=0;j<p;j++)for(let i=0;i<p;i++)g[j*p+i]=hash(i,j,s);
      return(x,y)=>{const u=x/N*p,v=y/N*p,i=u|0,j=v|0;let a=u-i,b=v-j;a=a*a*(3-2*a);b=b*b*(3-2*b);const i1=(i+1)%p,j1=(j+1)%p;return mix(mix(g[j*p+i],g[j*p+i1],a),mix(g[j1*p+i],g[j1*p+i1],a),b);};};
    const A=[layer(4,1),layer(8,2),layer(16,3),layer(32,4)],G=[layer(6,5),layer(12,6),layer(24,7),layer(48,8)],D=[layer(64,9),layer(128,10)];
    BYTES=new Uint8Array(N*N*4);
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      const k=(y*N+x)*4,r=.44*A[0](x,y)+.28*A[1](x,y)+.17*A[2](x,y)+.11*A[3](x,y);
      let g=0;for(let i=0;i<4;i++)g=Math.max(g,(1-Math.abs(2*G[i](x,y)-1))*[1,.97,.9,.8][i]);
      BYTES[k]=255*sm(.18,.82,r);BYTES[k+1]=255*g;BYTES[k+2]=255*(.55*D[0](x,y)+.45*D[1](x,y));BYTES[k+3]=255;
    }
    return BYTES;
  }
  // one channel at (u, v), 1 = one tile
  function S(c,u,v){
    const B=BYTES||bytes();u=(u-Math.floor(u))*N-.5;v=(v-Math.floor(v))*N-.5;
    // (u and v are never under -1, N is 256; asked eight times a pixel)
    const i=(u+1|0)-1,j=(v+1|0)-1,a=u-i,b=v-j,i0=((i&255)<<2)+c,i1=((i+1&255)<<2)+c,j0=(j&255)<<10,j1=(j+1&255)<<10,p=B[j0+i0],q=B[j1+i0],r=p+(B[j0+i1]-p)*a;
    return(r+(q+(B[j1+i1]-q)*a-r)*b)/255;
  }
  function dataTex(data,w,h,srgb){
    const t=new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.UnsignedByteType);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=PHONE()?4:8;
    if(srgb&&THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;
    // the card has it: a phone does not keep a second copy (a tool that draws in Node does)
    t.onUpdate=()=>{if(!C.keepTextures&&PHONE()&&t.image){t.image={data:null,width:w,height:h};t.onUpdate=null;C.freedStaticArrays=true;}};return t;
  }
  /* snow the wind has worked: soft drifts, long with it (along u); sastrugi where it cut into them; the edges of slabs it laid over one
     another; short wavelets across it where the snow is loose. Slopes (r, g), height, grain */
  function snowBytes(){
    const {abs,min,max,floor}=Math,H=new Float32Array(N*N),T=new Float32Array(N*N),B=new Uint8Array(N*N*4),mod=(a,n)=>(a%n+n)%n,byte=v=>v<0?0:v>255?255:v,fade=t=>t*t*(3-2*t);
    const h=(i,j,s)=>{let v=Math.imul(i+s*131,1376312589)^Math.imul(j-s*57,1013904223);v=Math.imul(v^v>>>16,2246822519);return((v^v>>>13)>>>0)/4294967296;};
    const vn=(u,v,p,q,s)=>{u*=p;v*=q;const i=floor(u),j=floor(v),a=fade(u-i),b=fade(v-j),i0=mod(i,p),i1=mod(i+1,p),j0=mod(j,q),j1=mod(j+1,q);return mix(mix(h(i0,j0,s),h(i1,j0,s),a),mix(h(i0,j1,s),h(i1,j1,s),a),b)-.5;};
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){
      const u=x/N,v=y/N,w=v+vn(u,v,3,4,1)*.10+vn(u,v,7,9,2)*.035+vn(u,v,17,19,16)*.008,l=u+vn(u,v,3,5,3)*.08+vn(u,v,9,8,17)*.03;
      const drift=vn(l,w,2,5,4)*1.45+vn(l,w,4,9,5)*.80+vn(l,w,9,16,18)*.26,cut=sm(-.06,.26,vn(u,v,3,4,9)+vn(u,v,7,9,19)*.4);let ridge=0;
      for(const [p,q,a,s] of [[4,17,.50,6],[8,34,.27,7],[15,61,.13,8]]){const r=1-2.6*abs(vn(l,w,p,q,s));if(r>0)ridge+=a*r*r;}
      const e=vn(l,w,5,8,15)+vn(u,v,14,22,20)*.34,slab=.17*sm(-.03,.035,e)+.07*sm(-.03,.03,vn(l,w,7,13,21)+vn(u,v,23,31,22)*.30);
      H[y*N+x]=drift+ridge*cut+slab*(1-.6*cut)+vn(l,w,46,15,10)*.13*sm(.02,.26,vn(u,v,4,5,11))*(1-cut)+vn(u,v,64,64,12)*.045;T[y*N+x]=vn(u,v,128,128,13)+vn(u,v,64,64,14)*.6;
    }
    let lo=9,hi=-9;for(const z of H){lo=min(lo,z);hi=max(hi,z);}
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){const k=y*N+x,l=y*N;B[k*4]=byte(127.5+(H[l+(x+1)%N]-H[l+(x+N-1)%N])*620);B[k*4+1]=byte(127.5+(H[(y+1)%N*N+x]-H[(y+N-1)%N*N+x])*620);B[k*4+2]=255*(H[k]-lo)/(hi-lo);B[k*4+3]=byte(127.5+T[k]*150);}
    return B;
  }

  // ---- the ground
  const GROUND=`
  vec3 lp=vLandW; float ly=lp.y;
  // the ground at your feet: clods, tufts, trodden snow (the mips take it away with distance)
  // (snow, clean or trodden to slush, is what has no colour of its own)
  float eye=distance(cameraPosition-uShift,lp);
  vec4 m1=texture2D(uLandN,lp.xz/57.0+0.13), m2=texture2D(uLandN,vec2(lp.x+lp.z*0.4,lp.z-lp.x*0.4)/211.0);
  // where snow lies: all of it far north, then with holes, then in patches, to an edge one can step over
  if(landSnow>0.002){
    float wide_=m1.r*0.52+m2.r*0.24, near_=landSnow*1.12-0.06, h1=holeAt(lp.xz,eye)+wide_, cv=smoothstep(h1-0.045,h1+0.075,near_);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.60,0.640,0.695)*(0.95+0.10*m2.r),cv);
    // the edge of a sheet of snow: lit where it looks at the sun, its shadow on the ground behind it
    if(eye<70.0&&near_-wide_<0.62){float h2=holeAt(lp.xz+normalize(uCbzHazeSun.xz+1e-4)*max(0.09,eye*0.005),eye)+wide_, rim=(cv-smoothstep(h2-0.045,h2+0.075,near_))*(1.0-smoothstep(30.0,70.0,eye)); diffuseColor.rgb*=1.0+rim*vec3(0.62,0.56,0.46)*(rim>0.0?0.45:1.15);}
  }
  float cmax=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)), white=smoothstep(0.74,0.88,min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b))/max(cmax,0.001))*smoothstep(0.07,0.18,cmax);
  // (a 7 m tile seen from a hill is wallpaper: it goes before its repeats can be counted)
  /* (A LOOK INTO THE NOISE COSTS THE SAME WHETHER IT IS SEEN OR NOT, and there were thirty-five of them in every pixel of ground: more than
     half of a frame in open country. Each is asked only where its answer shows: by the distance, by the slope, on snow alone.) */
  if(eye<130.0){
  float n1=1.0-smoothstep(25.0,130.0,eye), n2=1.0-smoothstep(12.0,60.0,eye);
  vec4 g1=texture2D(uLandN,lp.xz/7.3), g2=eye<60.0?texture2D(uLandN,lp.xz/1.9+0.37):vec4(0.5);
  diffuseColor.rgb*=1.0+mix((g1.r-0.5)*0.42*n1+((g2.b-0.5)*0.55+(g2.r-0.5)*0.25)*n2,(g1.r-0.5)*0.05*n1+(g2.b-0.5)*0.05*n2,white);
  }
  // bare patches, dry washes, one hue into another: what is left to see from a hill or a plane
  float bare=smoothstep(0.52,0.74,m1.r*0.62+m2.r*0.38), wash=smoothstep(0.70,0.98,m2.g)*smoothstep(0.42,0.66,m1.r);
  vec3 wide=mix(vec3(0.86,0.94,0.90),vec3(1.14,1.05,0.92),m2.r)*(1.0+(m1.b-0.5)*0.12+bare*0.24-wash*0.13);
  diffuseColor.rgb*=mix(wide,vec3(1.0)+(vec3(m1.r)-0.5)*0.07,white);
  /* WHAT GROWS ON IT. (In Frontier brush.js stands a bush on every near dot.) Open country is not one colour with clouds in it: it is
     tufts with earth between them, a man's step apart, and brush, dark dots by the thousand that stand thick in a hollow and
     thin on a rise, and from a plane are all one sees. Snow is packed by the wind in long low ridges, and the brush comes through. */
  {
    float sand=smoothstep(1.12,1.42,diffuseColor.r/max(diffuseColor.g,0.001))*(1.0-white), grass=(1.0-sand)*(1.0-white);
    vec4 t1=vec4(0.5), t2=vec4(0.5);
    float close=1.0-smoothstep(18.0,75.0,eye), mid=1.0-smoothstep(60.0,240.0,eye);
    if(eye<240.0){
    t2=texture2D(uLandN,vec2(lp.x*0.8+lp.z*0.6,lp.z*0.8-lp.x*0.6)/11.0); if(eye<75.0)t1=texture2D(uLandN,lp.xz/3.1+0.61);
    if(eye<26.0){vec4 t0=texture2D(uLandN,lp.xz/0.83+0.17); diffuseColor.rgb*=1.0+((t0.b-0.5)*0.95+(t0.r-0.5)*0.64)*(1.0-smoothstep(6.0,26.0,eye))*(1.0-0.75*white);}
    float tuft=smoothstep(0.46,0.66,t1.r*0.55+t1.b*0.45+(t2.r-0.5)*0.5), gap=smoothstep(0.60,0.42,t2.r*0.7+t1.r*0.3);
    vec3 soil=vec3(0.215,0.165,0.105)*(0.8+0.4*t1.b);
    diffuseColor.rgb=mix(diffuseColor.rgb,soil,grass*gap*(0.42*close+0.16*mid)*(0.5+bare));
    diffuseColor.rgb*=mix(vec3(1.0),mix(vec3(1.20,1.12,0.86),vec3(0.66,0.76,0.62),tuft),grass*(0.75*close+0.12*mid));
    }
    // brush: metre-wide near, then the stands of it. Thick where the big patches are dark
    float thick=smoothstep(0.62,0.30,m2.r*0.6+m1.r*0.4)*(1.0-0.55*sand);
    // (two grains laid over each other at an angle: where both are high there is a bush, by itself, and not a net of them)
    vec2 q1=vec2(lp.x*0.6-lp.z*0.8,lp.z*0.6+lp.x*0.8), q2=vec2(lp.x*0.92+lp.z*0.39,lp.z*0.92-lp.x*0.39); float th=0.66-0.13*thick;
    // (a third, fine one frays them: a bush has no outline. Without it they lay there like pieces of a jigsaw)
    float b1=0.0,b2=0.0,b3=0.0,fray=0.5; if(eye<900.0)fray=mix(texture2D(uLandN,q2/17.0+0.4).b,0.5,smoothstep(320.0,900.0,eye)); if(eye<460.0)b1=texture2D(uLandN,q1/143.0).b*0.5+texture2D(uLandN,q2/107.0+0.3).b*0.5; if(eye>110.0&&eye<1700.0)b2=texture2D(uLandN,q1/520.0+0.27).b*0.5+texture2D(uLandN,q2/390.0+0.6).b*0.5; if(eye>600.0)b3=texture2D(uLandN,q2/1410.0+0.4).b*0.5+texture2D(uLandN,q1/1090.0+0.1).b*0.5;
    float k1=smoothstep(th-0.045,th+0.085,b1+(fray-0.5)*0.26)*(1.0-smoothstep(170.0,460.0,eye))*mix(0.42,1.0,smoothstep(${PHONE()?"45.0,78.0":"70.0,118.0"},eye)), k2=smoothstep(th-0.05,th+0.09,b2+(fray-0.5)*0.16)*smoothstep(110.0,380.0,eye)*(1.0-smoothstep(700.0,1700.0,eye)), k3=smoothstep(th-0.03,th+0.07,b3)*smoothstep(600.0,1500.0,eye);
    float brush=clamp(k1+k2*0.8+k3*0.55,0.0,0.92);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(0.36,0.52,0.12)))*vec3(1.16,1.02,0.58),grass*0.45);     // (rough pasture, not a lawn)
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(0.050,0.062,0.028),vec3(0.105,0.100,0.056),sand)*(0.45+0.6*t1.b+0.6*fray),brush*(1.0-0.60*white));
    // snow: as the wind has laid it
    if(white>0.01){vec4 sw=snowAt(lp.xz,eye); landDip+=white*vec3(sw.r,0.0,sw.g); landGlint=white*sw.a; diffuseColor.rgb*=mix(vec3(1.0),mix(vec3(0.80,0.87,0.95),vec3(1.05),smoothstep(0.26,0.70,sw.b)),white);
    }
  }
`;
  /* SNOW THE WIND HAS WORKED (landSkin.snow): drifts and sastrugi in three sizes, each gone before its repeats can be counted. xz of
     the answer: how it leans (metres a metre, off the ground's own slope); b its height, 0..1; a the glitter of single crystals,
     each of which looks its own way and flashes when the eye and the sun stand right for it. */
  const SNOW_AT=`// how much snow it takes to cover a place: nothing in a hollow, much on a tuft
float holeAt(vec2 p,float eye){
  float h=0.24*(eye<420.0?mix(texture2D(uLandN,p/9.1+0.2).r,0.5,smoothstep(160.0,420.0,eye)):0.5); if(eye<60.0)h+=(texture2D(uLandN,p/1.7).b-0.5)*0.10*(1.0-smoothstep(20.0,60.0,eye)); return h;
}
vec3 landDip=vec3(0.0); float landGlint=0.0;
vec4 snowAt(vec2 p,float eye){
  vec2 w=vec2(p.x*0.94+p.y*0.34,p.y*0.94-p.x*0.34); vec4 a=texture2D(uSnowT,w/61.0+0.17)-0.5, b=eye<330.0?texture2D(uSnowT,w/14.3)-0.5:vec4(0.0), c=eye<40.0?texture2D(uSnowT,w/3.7+0.31)-0.5:vec4(0.0);
  vec2 d=a.rg*0.40*(1.0-smoothstep(500.0,1400.0,eye))+b.rg*0.52*(1.0-smoothstep(70.0,330.0,eye))+c.rg*0.30*(1.0-smoothstep(9.0,40.0,eye)); float gl=0.0;
  if(eye<46.0){                                                       // (a grain is as big as a pixel, however near)
    float cell=exp2(floor(log2(max(eye,0.7)*0.0026))); vec2 i=floor(p/cell); vec3 h=fract(vec3(i.xyx)*vec3(0.1031,0.1030,0.0973)); h+=dot(h,h.yxz+33.33); h=fract((h.xxy+h.yzz)*h.zyx);
    vec3 v=normalize(cameraPosition-uShift-vLandW); gl=smoothstep(0.9965,0.9995,dot(normalize(v+uCbzHazeSun+vec3(0.0,0.02,0.0)),normalize(vec3(h.x-0.5,0.32,h.y-0.5))))*step(0.45,h.z)*(1.0-smoothstep(16.0,46.0,eye))*1.6;
  }
  return vec4(d.x*0.94-d.y*0.34,d.x*0.34+d.y*0.94,0.5+a.b*0.6+b.b*0.5+c.b*0.42*(1.0-smoothstep(9.0,40.0,eye))+(b.a+c.a)*0.14,gl);
}
`;
  /* A GROOMED RUN is the land's own snow, whatever mesh lies there: a picture four metres a point of how far across it a place
     lies (r), how far down it (g: under nought before its beginning, more than its length behind its end) and which way across is
     (b, a). A machine combs it in passes, up and down in turn, and they ski on it. R: { pts its middle line, cum how far down it
     each of them lies, half half its breadth }.
     runSnow: xy how it leans (metres a metre), z its tone, w how much of it lies here. */
  function run(R){
    const RUN={uRunT:{value:null},uRunB:{value:new THREE.Vector4(0,0,1,1)},uRunH:{value:new THREE.Vector2(0,1)}};if(!R)return RUN;
    const P=R.pts,far=48,st=4,x0=Math.min(...P.map(p=>p[0]))-far,z0=Math.min(...P.map(p=>p[1]))-far,w=Math.ceil((Math.max(...P.map(p=>p[0]))+far-x0)/st)+1,h=Math.ceil((Math.max(...P.map(p=>p[1]))+far-z0)/st)+1,D=new Uint16Array(w*h*4),half=THREE.DataUtils.toHalfFloat;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const x=x0+i*st,z=z0+j*st;let best=1e9,o=0,s=0,ax=1,az=0;
      for(let k=0;k+1<P.length;k++){const a=P[k],dx=P[k+1][0]-a[0],dz=P[k+1][1]-a[1],l=Math.hypot(dx,dz)||1,t=((x-a[0])*dx+(z-a[1])*dz)/(l*l),c=Math.max(0,Math.min(1,t)),d=Math.hypot(x-a[0]-dx*c,z-a[1]-dz*c);if(d<best){const e=k?c:Math.min(1,t),f=k+2<P.length?e:Math.max(e,t);best=d;ax=-dz/l;az=dx/l;o=(x-a[0]-dx*f)*ax+(z-a[1]-dz*f)*az;if(f===c)o=o<0?-d:d;s=R.cum[k]+l*f;}}
      const k=(j*w+i)*4;D[k]=half(o);D[k+1]=half(s);D[k+2]=half(ax);D[k+3]=half(az);
    }
    const t=new THREE.DataTexture(D,w,h,THREE.RGBAFormat,THREE.HalfFloatType);t.magFilter=t.minFilter=THREE.LinearFilter;t.needsUpdate=true;t.name="groomed run";
    RUN.uRunT.value=t;RUN.uRunH.value.set(R.half,R.cum[R.cum.length-1]);RUN.uRunB.value.set(x0-st/2,z0-st/2,1/(w*st),1/(h*st));return RUN;
  }
  const RUN_SNOW=`uniform sampler2D uRunT; uniform vec4 uRunB; uniform vec2 uRunH;
vec4 runSnow(vec2 p,float eye){
  vec2 q=(p-uRunB.xy)*uRunB.zw; if(uRunH.x<0.5||min(q.x,q.y)<0.0||max(q.x,q.y)>1.0)return vec4(0.0);
  vec4 r=textureLod(uRunT,q,0.0), nn=textureLod(uLandN,p/23.0,0.0); float o=r.x, s=r.y, rim=length(vec2(o,max(0.0,uRunH.x*0.7+max(-s,s-uRunH.y)))), k=1.0-smoothstep(uRunH.x-1.1,uRunH.x+1.1,rim+(nn.r-0.5)*4.0+(nn.b-0.5)*0.8); if(k<0.003)return vec4(0.0);
  float d=0.0, tone=1.0, n=o/5.1, m=abs(fract(n)-0.5), px=eye*0.0012;
  tone+=(mod(floor(n),2.0)*2.0-1.0)*0.018*(1.0-smoothstep(300.0,900.0,eye)); d+=sign(fract(n)-0.5)*0.12*smoothstep(0.44,0.485,m)*(1.0-smoothstep(40.0,140.0,eye));      // (a seam where two passes meet)
  if(eye<14.0)d+=0.085*cos(o*78.0)*smoothstep(0.38,0.62,texture2D(uLandN,p/31.0+0.3).r)*(1.0-smoothstep(4.0,14.0,eye));      // (combed, where nobody has skied yet)
  d+=sign(o)*0.24*smoothstep(uRunH.x-1.3,uRunH.x-0.3,abs(o));
  if(eye<170.0){
    float w=max(0.055,px*1.6), f=(1.0-smoothstep(60.0,170.0,eye))*min(1.0,0.16/w), f2=f*(1.0-smoothstep(25.0,70.0,eye));
    for(int i=0;i<6;i++){
      float e=float(i), a=1.1+2.8*fract(e*0.371+0.13), c=(fract(e*0.618+0.21)-0.5)*2.0*(uRunH.x-2.0-a), l=17.0+19.0*fract(e*0.755+0.4), v=s*6.2832/l+e*2.3, u=(o-c-a*sin(v))/sqrt(1.0+pow(a*6.2832/l*cos(v),2.0)), g=abs(abs(u)-0.17);
      float t=1.0-smoothstep(w*0.6,w*1.7,g); tone-=0.11*t*f; d+=sign(abs(u)-0.17)*sign(u)*0.34*t*f2;
    }
  }
  return vec4(normalize(r.zw)*d,tone,k);
}
`;
  function ask(sh,o){
    o=o||{};const U=C.aerialHazeUniforms;Object.assign(sh.uniforms,{uLandN:{value:noise()},uSnowT:{value:snow()}},o.run||run(),o.uniforms);
    if(!o.sun&&!sh.uniforms.uCbzHazeSun)sh.uniforms.uCbzHazeSun=U?U.uCbzHazeSun:{value:new THREE.Vector3(0,.96,-.28)};
    const shift=o.still?"const vec3 uShift=vec3(0.0);\n":"uniform vec3 uShift;\n";
    sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>\n"+(o.still?shift:"")+"varying vec3 vLandW;\nvarying vec3 vLandN;")
      .replace("#include <project_vertex>","#include <project_vertex>\nvLandW=(modelMatrix*vec4(transformed,1.0)).xyz-uShift;\nvLandN=mat3(modelMatrix)*objectNormal;");
    sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>\nfloat landShade=1.0;\n"+(o.decl||"")+shift+"uniform sampler2D uLandN;\nuniform sampler2D uSnowT;\n"+(o.sun?"":"uniform vec3 uCbzHazeSun;\n")+"varying vec3 vLandW;\nvarying vec3 vLandN;\n// (a side is looked at from the way it faces: both ways only in between)\nvec4 landTwo(vec2 a,vec2 b,float w){return w<0.02?texture2D(uLandN,a):w>0.98?texture2D(uLandN,b):mix(texture2D(uLandN,a),texture2D(uLandN,b),w);}\n"+SNOW_AT+RUN_SNOW);
  }
  const noise=()=>TEX||(TEX=dataTex(bytes(),N,N,false)),snow=()=>SNOW||(SNOW=dataTex(snowBytes(),N,N,false));
  C.landSkin={sample:S,noise,snow,tex:dataTex,run,GROUND,ask};
})(window.CBZ);

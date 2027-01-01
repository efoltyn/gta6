/* src/world/land_skin.js
   WHAT OPEN GROUND IS MADE OF, whichever mesh it is drawn with (frontier/land.js, world/range_land.js): one tile of noise, and
   the GLSL that makes soil, grass and brush of it, says how far the snow covers them, and lays the snow and the sand over that.
   What snow and sand ARE is said once, for every material: world/snow_look.js, world/sand_look.js. Bytes, not a canvas, so
   that tools/lib/soft-shot.mjs can show it without a browser.

     CBZ.landSkin
       .sample(c, u, v)     channel c of the noise at (u, v), 1 = one tile
       .noise()             the tile as a texture;  .tex(bytes, w, h, srgb)  any other
       .run(R)              the uniforms of a groomed run
       .ask(sh, o)          what such a shader asks the card for: where the pixel lies, the sun, the tiles, snow and sand.
                            o.run a run's uniforms; o.uniforms, o.decl the caller's own; o.still the world does not shift under it;
                            o.blades how small its grass is, 1 a lawn's;
                            o.sun the shader has the sun already (uCbzHazeSun); o.sand there is desert in it
       .key                 what of all this is in a program's key

     The blocks of a fragment shader, in this order. The first two work on diffuseColor, at vLandW:
       .GROUND              soil and what grows on it. It asks for landSnow (how much snow the place is given, 0..1) and cbzDry (how
                            far into the desert it is) and leaves cbzSnowA, cbzSandA: how much snow, how much sand lies there
       .LAY                 the snow, the groomed run and the sand, over all of it. It asks for ln, which way the ground faces,
                            and leaves cbzDN: how they lean. Add it to the world normal
       .WET                 (the end of LAY) what the rain does between the clods near by
       .LIGHT               after the lights: snow's own (blue shade, glitter, ice)                                              */
(function(C){
  "use strict";
  if(!C||typeof THREE==="undefined")return;
  const N=256,PHONE=()=>C.deviceClass==="phone"||!!C.isMobileDevice;
  const sm=(a,b,v)=>{v=(v-a)/(b-a);v=v<0?0:v>1?1:v;return v*v*(3-2*v);},mix=(a,b,t)=>a+(b-a)*t;
  let BYTES=null,TEX=null;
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
    t.onUpdate=()=>{if(!C.keepTextures&&PHONE()&&t.image){C.packImage?.(t);}};return t;
  }

  // ---- the ground
  // (written when a material first asks: config.js, which knows what device this is, comes after this file)
  let TEXT="";
  const ground=()=>TEXT||(TEXT=`
  vec3 lp=vLandW; float ly=lp.y, eye=distance(cameraPosition-uShift,lp);
  // the ground at your feet: clods, tufts, trodden snow (the mips take it away with distance)
  // (snow, clean or trodden to slush, is what has no colour of its own)
  float cmax=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)), white=smoothstep(0.74,0.88,min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b))/max(cmax,0.001))*smoothstep(0.07,0.18,cmax);
  vec4 m1=vec4(0.5), m2=vec4(0.5);
  /* THE DESERT IS SAND AND NOTHING ELSE (cbzSandA: how much of a pixel is): none of what follows is asked there, no tufts, no brush,
     no rock on a slope, and that is most of its cost. */
#ifdef LAND_SAND
  cbzSandA=cbzDry*(1.0-white)*smoothstep(1.28,1.52,diffuseColor.r/max(diffuseColor.g,0.001));
#endif
  cbzSnowA=white;
#ifdef CBZ_GR
  GR_BEGIN
#endif
  if(cbzSandA<0.995){
  m1=texture2D(uLandN,lp.xz/57.0+0.13); m2=texture2D(uLandN,vec2(lp.x+lp.z*0.4,lp.z-lp.x*0.4)/211.0);
  // where snow lies: all of it far north, then with holes, then in patches, to an edge one can step over
  if(landSnow>0.002){
    float wide_=m1.r*0.52+m2.r*0.24, near_=landSnow*1.12-0.06, h1=holeAt(lp.xz,eye)+wide_, cv=smoothstep(h1-0.045,h1+0.075,near_); white=max(white,cv);
    // the edge of a sheet of snow: lit where it looks at the sun, its shadow on the ground behind it
    if(eye<70.0&&near_-wide_<0.62){float h2=holeAt(lp.xz+normalize(uCbzHazeSun.xz+1e-4)*max(0.09,eye*0.005),eye)+wide_; landRim=(cv-smoothstep(h2-0.045,h2+0.075,near_))*(1.0-smoothstep(30.0,70.0,eye)); landRim*=landRim>0.0?0.45:1.15;}
  }
  // (a 7 m tile seen from a hill is wallpaper: it goes before its repeats can be counted)
  /* (A LOOK INTO THE NOISE COSTS THE SAME WHETHER IT IS SEEN OR NOT, and there were thirty-five of them in every pixel of ground: more than
     half of a frame in open country. Each is asked only where its answer shows: by the distance, by the slope, on snow alone.) */
  // bare patches, dry washes, one hue into another: what is left to see from a hill or a plane
  float bare=smoothstep(0.52,0.74,m1.r*0.62+m2.r*0.38), wash=smoothstep(0.70,0.98,m2.g)*smoothstep(0.42,0.66,m1.r);
  vec3 wide=mix(vec3(0.86,0.94,0.90),vec3(1.14,1.05,0.92),m2.r)*(1.0+(m1.b-0.5)*0.12+bare*0.24-wash*0.13);
  diffuseColor.rgb*=mix(wide,vec3(1.0)+(vec3(m1.r)-0.5)*0.07,white);
  /* WHAT GROWS ON IT. (In Frontier brush.js stands a bush on every near dot.) Open country is not one colour with clouds in it: it is
     tufts with earth between them, a man's step apart, and brush, dark dots by the thousand that stand thick in a hollow and
     thin on a rise, and from a plane are all one sees. The brush comes through the snow. */
  {
    float sand=smoothstep(1.12,1.42,diffuseColor.r/max(diffuseColor.g,0.001))*(1.0-white), grass=(1.0-sand)*(1.0-white);
    // (grain of the earth, a step and a hand wide: where a sward stands it has its blades instead)
    if(eye<130.0){
      float n1=1.0-smoothstep(25.0,130.0,eye), n2=(1.0-smoothstep(12.0,60.0,eye))*(1.0-0.75*grass);
      float g1=texture2D(uLandN,lp.xz/7.3).r-0.5; vec4 g2=eye<60.0?texture2D(uLandN,lp.xz/1.9+0.37)-0.5:vec4(0.0);
      diffuseColor.rgb*=1.0+mix(g1*0.42*n1+(g2.b*0.55+g2.r*0.25)*n2,g1*0.10*n1+g2.b*0.10*n2,white);
    }
    vec4 t1=vec4(0.5), t2=vec4(0.5);
    float close=1.0-smoothstep(18.0,75.0,eye), mid=1.0-smoothstep(60.0,240.0,eye);
    if(eye<240.0){
    t2=texture2D(uLandN,vec2(lp.x*0.8+lp.z*0.6,lp.z*0.8-lp.x*0.6)/11.0); if(eye<75.0)t1=texture2D(uLandN,lp.xz/3.1+0.61);
    if(eye<26.0){vec4 t0=texture2D(uLandN,lp.xz/0.83+0.17); diffuseColor.rgb*=1.0+((t0.b-0.5)*0.60+(t0.r-0.5)*0.40)*(1.0-smoothstep(6.0,26.0,eye))*(1.0-0.75*max(white,grass));}
    float tuft=smoothstep(0.30,0.80,t1.r*0.55+t1.b*0.45+(t2.r-0.5)*0.5), gap=smoothstep(0.68,0.36,t2.r*0.7+t1.r*0.3)*(1.0-0.75*tuft);
    // (dark ground has dark earth, and where it freezes it is grey: pale and ochre patches in it were camouflage)
    vec3 soil=mix(vec3(0.200,0.160,0.102),vec3(0.158,0.140,0.108),min(1.0,landSnow*1.6))*(0.8+0.4*t1.b)*clamp(0.20+5.5*dot(diffuseColor.rgb,vec3(0.3,0.6,0.1)),0.0,1.0);
    diffuseColor.rgb=mix(diffuseColor.rgb,soil,grass*gap*(0.42*close+0.16*mid)*(0.5+bare));
    diffuseColor.rgb*=mix(vec3(1.0),mix(vec3(1.12,1.06,0.82),vec3(0.74,0.82,0.66),tuft),grass*(0.75*close+0.12*mid));
#ifdef LAND_BLADES
    // its blades: the one painted sward every lawn has (textures_surface.js), grown long out here, and thin straw where the earth is dry
    // (at your feet they stand, below, and the picture makes way for them)
    float flat_=(1.0-white)*(0.35+0.65*grass*(1.0-0.5*gap))*(1.0-smoothstep(70.0,150.0,eye));
#ifdef CBZ_GR
    flat_*=1.0-grFar*grass;
#endif
    if(flat_>0.004)diffuseColor.rgb*=mix(vec3(1.0),grassGrainTint(grassGrain(lp.xz*LAND_BLADES,eye*LAND_BLADES)),flat_);
#endif
#ifdef CBZ_GR
    /* AT YOUR FEET IT HAS A DEPTH (world/ground_relief.js): clods and crumbs where the earth is open, the tussocks a sward stands in, and stones
       where water or wind took the earth from between them. Snow lies over it, sand has its own. */
    if(grFar>0.003){
      float open_=(1.0-white)*(1.0-cbzSandA), turf=grass*(1.0-0.75*gap), who=0.5;
      if(grNear>0.003)diffuseColor.rgb*=grSoil(0.125,mix(0.020,0.030,turf),open_*(1.0-smoothstep(0.5,0.9,turf)),grLow);
      float gb=0.5; diffuseColor.rgb*=grBlades(open_*smoothstep(0.0,0.35,turf),0.080,clamp(0.50+0.65*tuft-0.45*gap,0.0,1.0),4.0,gb);
      if(grNear>0.003){
      float stony=open_*(1.0-smoothstep(0.0,0.5,cbzSandA))*0.8*smoothstep(0.35,1.20,bare*0.55+wash*0.5+sand*0.25+(t2.b-0.5)*0.6+(t1.r-0.5)*0.9)*(1.0-0.9*turf), st=0.0;
      if(stony>0.004){ st=grPebbles(0.0625,0.028,stony,who); diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(0.34))),0.45)*mix(1.02,1.78,who),st); grLow*=1.0-st; }
      grRg=mix(0.95,0.72,st); grShine=grNear*open_*mix(0.20,0.14,turf);
      }
    }
#endif
    }
#ifdef GR_FAR
    grThru=0.34*grass;                                                       // (against a low sun a pasture glows, as far as one sees)
#endif
    // brush: metre-wide near, then the stands of it. Thick where the big patches are dark
    float thick=smoothstep(0.62,0.30,m2.r*0.6+m1.r*0.4)*(1.0-0.55*sand);
    // (two grains laid over each other at an angle: where both are high there is a bush, by itself, and not a net of them)
    vec2 q1=vec2(lp.x*0.6-lp.z*0.8,lp.z*0.6+lp.x*0.8), q2=vec2(lp.x*0.92+lp.z*0.39,lp.z*0.92-lp.x*0.39); float th=0.66-0.13*thick;
    // (a third, fine one frays them: a bush has no outline. Without it they lay there like pieces of a jigsaw)
    float b1=0.0,b2=0.0,b3=0.0,fray=0.5; if(eye<900.0)fray=mix(texture2D(uLandN,q2/17.0+0.4).b,0.5,smoothstep(320.0,900.0,eye)); if(eye<460.0)b1=texture2D(uLandN,q1/143.0).b*0.5+texture2D(uLandN,q2/107.0+0.3).b*0.5; if(eye>110.0&&eye<1700.0)b2=texture2D(uLandN,q1/520.0+0.27).b*0.5+texture2D(uLandN,q2/390.0+0.6).b*0.5; if(eye>600.0)b3=texture2D(uLandN,q2/1410.0+0.4).b*0.5+texture2D(uLandN,q1/1090.0+0.1).b*0.5;
    float k1=smoothstep(th-0.045,th+0.085,b1+(fray-0.5)*0.26)*(1.0-smoothstep(170.0,460.0,eye))*mix(0.14+0.28*smoothstep(18.0,80.0,eye),1.0,smoothstep(${PHONE()?"80.0,170.0":"140.0,300.0"},eye)), k2=smoothstep(th-0.05,th+0.09,b2+(fray-0.5)*0.16)*smoothstep(110.0,380.0,eye)*(1.0-smoothstep(700.0,1700.0,eye)), k3=smoothstep(th-0.03,th+0.07,b3)*smoothstep(600.0,1500.0,eye);
    float brush=clamp(k1+k2*0.8+k3*0.55,0.0,0.92)*(1.0-cbzDry);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(0.36,0.52,0.12)))*vec3(1.16,1.02,0.58),grass*0.45);     // (rough pasture, not a lawn)
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(0.050,0.062,0.028),vec3(0.105,0.100,0.056),sand)*(0.45+0.6*t1.b+0.6*fray),brush*(1.0-0.40*white));
    cbzSnowA=white*(1.0-0.6*brush);
  }
  }
`);
  // (the rain stands between the clods, the stones, the ripples: world/ground_relief.js grRain)
  const WET=`
#ifdef CBZ_GR
  if(uGrWet>0.002){ diffuseColor.rgb*=mix(1.0,grRain(grLow,grSee(0.0625)*grNear,-0.14*grSward(diffuseColor.rgb),0.30,grSoak(diffuseColor.rgb)),1.0-cbzSnowA); grPud*=1.0-cbzSnowA; }
#endif
`;
  // (cbzForm: what is left of a mountain's sides from afar, its caller's)
  const LAY=`
#ifdef CBZ_SNOW
  if(cbzSnowA>0.01){ vec3 sc=diffuseColor.rgb; cbzSnow(sc,cbzDN,lp,ln,eye,1.0,0.0); cbzDN*=cbzSnowA; cbzSnD*=cbzSnowA; diffuseColor.rgb=mix(diffuseColor.rgb,sc*cbzForm,cbzSnowA); }
#endif
  diffuseColor.rgb*=1.0+landRim*vec3(0.62,0.56,0.46);
  landRun(diffuseColor.rgb,cbzDN,lp,ln,eye);
#ifdef LAND_SAND
  if(cbzSandA>0.005)cbzSand(diffuseColor.rgb,cbzDN,lp,ln,eye,cbzSandA,(1.0-smoothstep(0.03,0.13,length(ln.xz)/max(ln.y,0.2)))*(1.0-smoothstep(3.0,11.0,ly)));
#endif
`+WET;
  const LIGHT=`
#ifdef CBZ_SNOW
{ vec3 sp=vec3(0.0); cbzSnowLight(reflectedLight.directDiffuse,reflectedLight.indirectDiffuse,sp,vLandW,normalize(vLandN),distance(cameraPosition-uShift,vLandW),cbzSnowA); }
#endif
`;
  // how much snow it takes to cover a place: nothing in a hollow, much on a tuft
  const HOLE_AT=`float holeAt(vec2 p,float eye){
  float h=0.24*(eye<420.0?mix(texture2D(uLandN,p/9.1+0.2).r,0.5,smoothstep(160.0,420.0,eye)):0.5); if(eye<60.0)h+=(texture2D(uLandN,p/1.7).b-0.5)*0.10*(1.0-smoothstep(20.0,60.0,eye)); return h;
}
`;
  /* A GROOMED RUN is the land's own snow, whatever mesh lies there: a picture, four metres a point, of how far across it a place
     lies (r), how far down it (g: under nought before its beginning, more than its length behind its end) and which way across is (b, a). What the machine leaves is snow_look.js cbzCord; who stands on
     one asks CBZ.snowLook.onRun. R: { pts its middle line, cum how far down it each of them lies, half half its breadth }. */
  function run(R){
    const RUN={uRunT:{value:null},uRunB:{value:new THREE.Vector3(0,0,1)},uRunH:{value:new THREE.Vector2(0,1)}};if(!R)return RUN;
    const P=R.pts,far=48,st=4,x0=Math.min(...P.map(p=>p[0]))-far,z0=Math.min(...P.map(p=>p[1]))-far,w=Math.ceil((Math.max(...P.map(p=>p[0]))+far-x0)/st)+1,h=Math.ceil((Math.max(...P.map(p=>p[1]))+far-z0)/st)+1,D=new Float32Array(w*h*4);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const x=x0+i*st,z=z0+j*st;let best=1e9,o=0,s=0,ax=1,az=0;
      for(let k=0;k+1<P.length;k++){const a=P[k],dx=P[k+1][0]-a[0],dz=P[k+1][1]-a[1],l=Math.hypot(dx,dz)||1,t=((x-a[0])*dx+(z-a[1])*dz)/(l*l),c=Math.max(0,Math.min(1,t)),d=Math.hypot(x-a[0]-dx*c,z-a[1]-dz*c);if(d<best){const e=k?c:Math.min(1,t),f=k+2<P.length?e:Math.max(e,t);best=d;ax=-dz/l;az=dx/l;o=(x-a[0]-dx*f)*ax+(z-a[1]-dz*f)*az;if(f===c)o=o<0?-d:d;s=R.cum[k]+l*f;}}
      const k=(j*w+i)*4;D[k]=o;D[k+1]=s;D[k+2]=ax;D[k+3]=az;
    }
    // (read by the point and mixed in the shader: a card filters in steps of a two hundred and fiftieth, 16 mm here, and the ribs stand 36 mm apart)
    const t=new THREE.DataTexture(D,w,h,THREE.RGBAFormat,THREE.FloatType);t.magFilter=t.minFilter=THREE.NearestFilter;t.needsUpdate=true;t.name="groomed run";
    RUN.uRunT.value=t;RUN.uRunH.value.set(R.half,R.cum[R.cum.length-1]);RUN.uRunB.value.set(x0,z0,1/st);return RUN;
  }
  const RUN_SNOW=`uniform highp sampler2D uRunT; uniform vec3 uRunB; uniform vec2 uRunH;
void landRun(inout vec3 alb,inout vec3 dN,vec3 p,vec3 n,float eye){
#ifdef CBZ_SNOW
  if(uRunH.x<0.5)return; vec2 q=(p.xz-uRunB.xy)*uRunB.z; ivec2 sz=textureSize(uRunT,0); if(min(q.x,q.y)<0.0||q.x>=float(sz.x-1)||q.y>=float(sz.y-1))return;
  ivec2 i=ivec2(q); vec2 f=q-vec2(i); vec4 r=mix(mix(texelFetch(uRunT,i,0),texelFetch(uRunT,i+ivec2(1,0),0),f.x),mix(texelFetch(uRunT,i+ivec2(0,1),0),texelFetch(uRunT,i+ivec2(1,1),0),f.x),f.y);
  vec4 nn=textureLod(uLandN,p.xz/23.0,0.0); float rim=length(vec2(r.x,max(0.0,uRunH.x*0.7+max(-r.y,r.y-uRunH.y)))), k=1.0-smoothstep(uRunH.x-1.1,uRunH.x+1.1,rim+(nn.r-0.5)*4.0+(nn.b-0.5)*0.8); if(k<0.003)return;
  vec3 a=alb, d=vec3(0.0); cbzSnow(a,d,p,n,eye,1.0,1.0); cbzCord(a,d,r.xy,normalize(r.zw),eye);
  alb=mix(alb,a,k); dN=mix(dN,d,k); cbzSnD=dN; cbzSnowA=max(cbzSnowA,k);
#endif
}
`;
  function ask(sh,o){
    o=o||{};const U=C.aerialHazeUniforms,snow=C.snowLook,sand=o.sand&&C.sandLook&&C.sandLook.ready?C.sandLook:null,blades=C.grassGrain&&C.GRASS_GRAIN_GLSL;
    Object.assign(sh.uniforms,{uLandN:{value:noise()}},blades&&{uGrassGrain:{value:C.grassGrain()}},snow&&snow.uniforms,sand&&sand.uniforms,o.run||run(),o.uniforms);
    if(!o.sun&&!sh.uniforms.uCbzHazeSun)sh.uniforms.uCbzHazeSun=U?U.uCbzHazeSun:{value:new THREE.Vector3(0,.96,-.28)};
    const shift=o.still?"const vec3 uShift=vec3(0.0);\n":"uniform vec3 uShift;\n",put=(text,at,more)=>text.replace(at,()=>at+more);
    sh.vertexShader=put(put(sh.vertexShader,"#include <common>","\n"+(o.still?shift:"")+"varying vec3 vLandW;\nvarying vec3 vLandN;"),
      "#include <project_vertex>","\nvLandW=(modelMatrix*vec4(transformed,1.0)).xyz-uShift;\nvLandN=mat3(modelMatrix)*objectNormal;");
    sh.fragmentShader=put(sh.fragmentShader,"#include <common>","\n"+(sand?"#define LAND_SAND\n":"")+"float landShade=1.0, landRim=0.0, cbzSandA=0.0, cbzDry=0.0, cbzSnowA=0.0, cbzForm=1.0; vec3 cbzDN=vec3(0.0);\n"+(o.decl||"")+shift+"uniform sampler2D uLandN;\n"+(o.sun?"":"uniform vec3 uCbzHazeSun;\n")+"varying vec3 vLandW;\nvarying vec3 vLandN;\n"+(snow?snow.decl:"")+(sand?sand.decl:"")
      +(blades?"#define LAND_BLADES "+(o.blades||.6).toFixed(2)+"\n"+blades+"\n":"")+"// (a side is looked at from the way it faces: both ways only in between)\nvec4 landTwo(vec2 a,vec2 b,float w){return w<0.02?texture2D(uLandN,a):w>0.98?texture2D(uLandN,b):mix(texture2D(uLandN,a),texture2D(uLandN,b),w);}\n"+HOLE_AT+RUN_SNOW);
    if(C.groundRelief)C.groundRelief.dress(sh,["blades","stones","pebbles","soil"]);
  }
  const noise=()=>TEX||(TEX=dataTex(bytes(),N,N,false));
  C.landSkin={sample:S,noise,tex:dataTex,run,ask,LAY,LIGHT,WET,get GROUND(){return ground();},get key(){return"|land5"+(C.groundRelief?C.groundRelief.key:"")+(C.snowLook?"|"+C.snowLook.key:"")+(C.sandLook?"|"+C.sandLook.key:"");}};
})(window.CBZ);

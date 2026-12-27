/* What Frontier's ground is made of, up close.

   THE MOUNTAINS (F.landSkin). The land is a survey with a point every 20 m, and
   its colour was a colour per point. On a face that drops 60 m between two
   points that is one smear of black into white, and a snow line drawn from
   point to point is a row of teeth. Rock and snow are worked out per pixel now:
   beds of rock seen from the SIDE on a steep face (never projected down from
   above), cracks in them, snow by height and by what the slope can hold, a line
   of it on every ledge. The point colours keep the soil, the grass, the forest
   floor and the winter ground.

   THE STREETS (F.ribbon, F.patch, F.streetSkin). A drawn town's street was one
   flat colour. "snow": packed snow, brown slush where the wheels run, ice, snow
   thrown to the sides. "dirt": oiled earth with islands of the old asphalt left
   in it, cracks, holes. "trodden" and "gravel": yards, paths, forecourts. Every
   one thins out into the ground at its edge.

   Everything is painted from one tiling noise texture, F.landNoise: bytes, not a
   canvas, so tools/lib/soft-shot.mjs can show it without a browser. The land's
   formula is written twice, GLSL and JS (`soft`): change them together.        */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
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
  let SNOW=null;
  F.snowTile=()=>SNOW||(SNOW=dataTex(snowBytes(),N,N,false));
  F.landSample=S;
  F.landNoise=()=>TEX||(TEX=dataTex(bytes(),N,N,false));

  // ---- the mountains ----------------------------------------------------------
  const GROUND_GLSL=`
  vec3 lp=vLandW; float ly=lp.y; vec2 clim=climate(lp.xz);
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
  /* WHAT GROWS ON IT. (The card's own: soft() below, for the tools' pictures, has the ground without it. brush.js stands a bush on every near dot.) Open country is not one colour with clouds in it: it is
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
`, LAND_GLSL="\n{\n#ifdef USE_COLOR_ALPHA\nfloat landSnow=1.0-vColor.a;\n#else\nfloat landSnow=0.0;\n#endif\n"+GROUND_GLSL+`  { vec4 rn=runSnow(lp.xz,eye); if(rn.w>0.0){diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.63,0.668,0.72)*rn.z,rn.w); landDip=mix(landDip,vec3(rn.x,0.0,rn.y),rn.w); landGlint*=1.0-0.5*rn.w;} }
  landShade=rangeShade(lp,eye);
  vec3 ln=normalize(vLandN); float sl=1.0-clamp(ln.y,0.0,1.0);
  if(ly>2.0&&(sl>0.03||ly>14.0)){
    vec2 an=abs(ln.xz); float wx=smoothstep(0.35,0.65,an.x/(an.x+an.y+1e-4));   // (blend what is SEEN from each side, never the two coordinates: they are kilometres apart)
    float fr=smoothstep(150.0,650.0,eye);
    vec4 a2=vec4(0.5,0.7,0.5,1.0);
    if(eye<1300.0) a2=mix(landTwo(vec2(lp.x,ly)/23.0,vec2(lp.z,ly)/23.0,wx),a2,smoothstep(350.0,1300.0,eye));
    float jt=landTwo(vec2(lp.x,ly*0.31)/47.0,vec2(lp.z,ly*0.31)/47.0,wx).g;
    vec4 a1=landTwo(vec2(lp.x,ly*1.5)/104.0,vec2(lp.z,ly*1.5)/104.0,wx);
    // (and over a mile the eye counts the tiles: what repeats every 23 m goes, every 104 m gives way to 330)
    vec4 ms=landTwo(vec2(lp.x,ly*0.55)/330.0,vec2(lp.z,ly*0.55)/330.0,wx); a1=mix(a1,ms,fr*0.8);
    float top=texture2D(uLandN,lp.xz/87.0).r, mass=ms.r;
    // FROM AFAR (fr, 0 here, 1 there): what is a line at your feet is noise at a mile. The ledges and seams go, and what a mountain
    // is made of from there comes: gullies down the fall line (gu) that hold the snow and turn from the sun, a wood up to the tree line
    float gu=landTwo(vec2(lp.x,ly*0.20)/173.0,vec2(lp.z,ly*0.20)/173.0,wx).r;
    float rk=smoothstep(0.03,0.07,sl)*smoothstep(0.13,0.31,sl+(top-0.5)*0.15+(a2.r-0.5)*0.12)*smoothstep(4.0,20.0,ly+(top-0.5)*16.0);
    float bed=ly+lp.x*0.21-lp.z*0.12+(a1.r-0.5)*11.0+(a2.r-0.5)*1.4;
    float band=texture2D(uLandN,vec2(0.37+(lp.x+lp.z)*0.0004,bed/71.0)).r, seam=texture2D(uLandN,vec2(0.71+(lp.x-lp.z)*0.0009,bed/19.0)).r;
    vec3 rock=mix(vec3(0.070,0.069,0.069),vec3(0.176,0.167,0.153),smoothstep(0.20,0.80,band*0.34+a1.r*0.24+mass*0.42));
    rock=mix(rock,vec3(0.150,0.121,0.093),smoothstep(0.62,0.86,a1.b*0.4+band*0.6)*0.40);
    rock*=(0.70+0.55*a2.b)*(1.0-0.13*smoothstep(0.80,0.99,jt)*smoothstep(0.35,0.62,a1.r))*(1.0-0.12*smoothstep(0.90,0.99,a2.g)*smoothstep(0.62,0.40,a1.b+a1.r*0.4-0.2))*mix(0.88+0.20*smoothstep(0.30,0.55,seam),1.20,fr*0.75);
    rock*=mix(uCliffC,vec3(1.0),smoothstep(0.55,1.0,distance(lp.xz,uCliff.xy)/uCliff.z));
    float north=smoothstep(0.0,1.0,(-clim.y-1730.0+230.0*top)/590.0);
    float wood=smoothstep(14.0,24.0,ly)*smoothstep(30.0,68.0,ly+(m1.r-0.5)*46.0)*(1.0-smoothstep(1250.0,1800.0,clim.x)*(1.0-north))*(1.0-smoothstep(-34.0,22.0,ly-228.0+34.0*north-(a1.r-0.5)*120.0-(gu-0.5)*90.0))*(1.0-smoothstep(0.25,0.38,sl+(a2.r-0.5)*0.12))*smoothstep(0.30,0.44,m1.r*0.42+m2.r*0.58)*(1.0-0.7*white*(1.0-0.5*north));
    vec3 base=mix(mix(diffuseColor.rgb,rock,rk),mix(vec3(0.021,0.040,0.024),vec3(0.052,0.068,0.064),north*0.7)*(0.72+0.56*a2.b),wood*mix(0.40,0.94,fr));
    float line=mix(360.0,150.0,north)+(a1.r-0.5)*130.0-ln.z*-40.0;
    float lift=0.21*smoothstep(230.0,470.0,ly), hold=1.0-smoothstep(0.20+lift,0.40+lift,sl+(a2.r-0.5)*0.20+(a1.g-0.6)*0.10-(gu-0.5)*0.42*fr);
    float ledge=0.0;
    if(fr<0.999&&rk>0.001) ledge=smoothstep(0.42,0.60,mass+(a1.g-0.6)*0.2)*smoothstep(0.62,0.78,landTwo(vec2(lp.x/61.0,bed/16.0),vec2(lp.z/61.0,bed/16.0),wx).r+(a2.b-0.5)*0.18)*(1.0-smoothstep(0.34,0.50,sl))*(1.0-fr);
    float high=smoothstep(-50.0,70.0,ly-line), sn=max(high*hold,ledge*rk*max(north*0.92,high));
    base=mix(base,vec3(0.62,0.66,0.71)*(0.88+0.18*a2.b),sn);
    // (the sun of noon stands over the crest and shows no form: from afar the side turned to it, and from the west at noon, is lighter)
    diffuseColor.rgb=base*(1.0+fr*0.62*dot(ln.xz,normalize(uCbzHazeSun.xz+vec2(-0.55,-0.10)))*smoothstep(20.0,90.0,ly));
  }
}`+(F.farRoadsGLSL||"");                                                    // (and the roads over all of it, far_roads.js)
  F.groundGLSL=GROUND_GLSL;                                                  // (the range has a skin of its own over the same ground: range_land.js)
  // where the mountain carries wood, 0..1: painted dark from afar, and planted there (trees.js F.highWood)
  const woodOf=(x,z,y,sl,north,m1r,m2r,a1r,a2r,gu)=>sm(14,24,y)*sm(30,68,y+(m1r-.5)*46)*(1-sm(1250,1800,F.climate(x,z).e)*(1-north))*(1-sm(-34,22,y-228+34*north-(a1r-.5)*120-(gu-.5)*90))*(1-sm(.25,.38,sl+(a2r-.5)*.12))*sm(.30,.44,m1r*.42+m2r*.58);
  F.woodAt=(x,z)=>{
    const y=F.height(x,z);if(y<24||y>330)return 0;
    const gx=(F.height(x+14,z)-F.height(x-14,z))/28,gz=(F.height(x,z+14)-F.height(x,z-14))/28,nl=Math.hypot(gx,1,gz),wx=sm(.35,.65,Math.abs(gx)/(Math.abs(gx)+Math.abs(gz)+1e-4)),two=(q,u,v)=>mix(S(q,x/u,v),S(q,z/u,v),wx);
    return woodOf(x,z,y,1-1/nl,sm(0,1,(-F.climate(x,z).s-1730+230*S(0,x/87,z/87))/590),S(0,x/57+.13,z/57+.13),S(0,(x+z*.4)/211,(z-x*.4)/211),mix(two(0,104,y*1.5/104),two(0,330,y*.55/330),.8),.5,two(0,173,y*.20/173));
  };
  const SUNWARD=()=>{const v=C.aerialHazeUniforms?C.aerialHazeUniforms.uCbzHazeSun.value:{x:0,z:-.28},a=v.x-.55,b=v.z-.10,l=Math.hypot(a,b)||1;return[a/l,b/l];};
  function soft(c,x,y,z,nx,ny,nz,dist,across){softLand(c,x,y,z,nx,ny,nz,dist);F.farRoadTint?.(c,x,z,dist||0,across);}
  function softLand(c,x,y,z,nx,ny,nz,dist){
    const near=dist==null?1:1-sm(12,60,dist),g1=(S(0,x/7.3,z/7.3)-.5)*(dist==null?1:1-sm(25,130,dist)),cx=Math.max(c[0],c[1],c[2]),wt=sm(.74,.88,Math.min(c[0],c[1],c[2])/Math.max(cx,.001))*sm(.07,.18,cx),mic=mix(1+g1*.42+((S(2,x/1.9+.37,z/1.9+.37)-.5)*.55+(S(0,x/1.9+.37,z/1.9+.37)-.5)*.25)*near,1+g1*.10+(S(2,x/1.9+.37,z/1.9+.37)-.5)*.10*near,wt);
    c[0]*=mic;c[1]*=mic;c[2]*=mic;
    const m1r=S(0,x/57+.13,z/57+.13),m1b=S(2,x/57+.13,z/57+.13),mu=(x+z*.4)/211,mv=(z-x*.4)/211,m2r=S(0,mu,mv),bare=sm(.52,.74,m1r*.62+m2r*.38),wash=sm(.70,.98,S(1,mu,mv))*sm(.42,.66,m1r),wk=1+(m1b-.5)*.12+bare*.24-wash*.13,sn0=1+(m1r-.5)*.07;
    c[0]*=mix(mix(.86,1.14,m2r)*wk,sn0,wt);c[1]*=mix(mix(.94,1.05,m2r)*wk,sn0,wt);c[2]*=mix(mix(.90,.92,m2r)*wk,sn0,wt);
    if(y<=2)return;
    const sl=1-Math.max(0,Math.min(1,ny)),ax=Math.abs(nx),az=Math.abs(nz),wx=sm(.35,.65,ax/(ax+az+1e-4)),t2=(q,f)=>wx<=0?S(q,x/f,y/f):wx>=1?S(q,z/f,y/f):mix(S(q,x/f,y/f),S(q,z/f,y/f),wx),t1=q=>mix(S(q,x/104,y*1.5/104),S(q,z/104,y*1.5/104),wx);
    const fz=dist>30?sm(30,150,dist):0,fr=dist==null?0:sm(150,650,dist),f2=dist==null?0:sm(350,1300,dist),a2r=mix(t2(0,23),.5,f2),a2g=mix(t2(1,23),.7,Math.max(fz,f2)),a2b=mix(t2(2,23),.5,Math.max(fz*.6,f2)),t3=q=>mix(S(q,x/330,y*.55/330),S(q,z/330,y*.55/330),wx),mass=t3(0),jt=mix(mix(S(1,x/47,y*.31/47),S(1,z/47,y*.31/47),wx),.75,fz*.6),a1r=mix(t1(0),mass,fr*.8),a1g=mix(t1(1),t3(1),fr*.8),a1b=mix(t1(2),t3(2),fr*.8),top=S(0,x/87,z/87),gu=mix(S(0,x/173,y*.20/173),S(0,z/173,y*.20/173),wx);
    const rk=sm(.03,.07,sl)*sm(.13,.31,sl+(top-.5)*.15+(a2r-.5)*.12)*sm(4,20,y+(top-.5)*16),bed=y+x*.21-z*.12+(a1r-.5)*11+(a2r-.5)*1.4;
    const band=S(0,.37+(x+z)*.0004,bed/71),seam=S(0,.71+(x-z)*.0009,bed/19),t=sm(.20,.80,band*.34+a1r*.24+mass*.42),br=sm(.62,.86,a1b*.4+band*.6)*.40,k=(.70+.55*a2b)*(1-.13*sm(.80,.99,jt)*sm(.35,.62,a1r))*(1-.12*sm(.90,.99,a2g)*(1-sm(.40,.62,a1b+a1r*.4-.2)))*mix(.88+.20*sm(.30,.55,seam),1.20,fr*.75);
    const north=sm(0,1,(-F.climate(x,z).s-1730+230*top)/590),line=mix(360,150,north)+(a1r-.5)*130+nz*40,lift=.21*sm(230,470,y),hold=1-sm(.20+lift,.40+lift,sl+(a2r-.5)*.20+(a1g-.6)*.10-(gu-.5)*.42*fr);
    const wood=woodOf(x,z,y,sl,north,m1r,m2r,a1r,a2r,gu)*(1-.7*wt*(1-.5*north))*mix(.40,.94,fr),wg=.72+.56*a2b,wn=north*.7;
    const ledge=sm(.42,.60,mass+(a1g-.6)*.2)*sm(.62,.78,mix(S(0,x/61,bed/16),S(0,z/61,bed/16),wx)+(a2b-.5)*.18)*(1-sm(.34,.50,sl))*(1-fr),high=sm(-50,70,y-line),sn=Math.max(high*hold,ledge*rk*Math.max(north*.92,high)),w=.88+.18*a2b;
    const lo=[.070,.069,.069],hi=[.176,.167,.153],bn=[.150,.121,.093],sw=[.62,.66,.71],wa=[.021,.040,.024],wb=[.052,.068,.064],sv=SUNWARD(),face=1+fr*.62*(nx*sv[0]+nz*sv[1])*sm(20,90,y),cq=F.cliff,ck=cq?1-sm(.55,1,Math.hypot(x-cq.x,z-cq.z)/cq.reach):0;
    for(let i=0;i<3;i++)c[i]=face*mix(mix(mix(c[i],mix(mix(lo[i],hi[i],t),bn[i],br)*k*(ck?mix(1,cq.tint[i],ck):1),rk),mix(wa[i],wb[i],wn)*wg,wood),sw[i]*w,sn);
  }
  /* THE AIR ON HIGH GROUND. The fog of the ground closes at 480 to 680 m on a phone: that is a town's haze, and it lies low. It
     took the range with it, grey on a grey sky. Gang City keeps its ranges out of it (terrain_overhaul.js terrainFogScale 0.12) and
     lays air over them instead, blue and darker than the sky (aerialHaze). The same here, for the land and what grows on it: from
     8 m up the haze thins, at 90 it is gone. The foot stands in it, the wood over it is dark, the rock blue, the snow bright.

     WHAT IS LEFT OUT MUST BE OUT OF SIGHT, FROM WHEREVER ONE LOOKS. A hill of thirty metres has cleared a third of the haze, but its
     parcel is not drawn past LIM (farLand below), and a fir on a slope has cleared nearly all of it, but past the fog's end the
     pools leave firs out by how far AHEAD they are (core/drawpack.js): facing a slope one saw it bare, and turning, wooded. So the
     low land outside the range (BELT: how far from its middle line, world.js country, and past its ends) is wholly haze a little before LIM, and a tree (`seen`)
     dissolves a little before the fog's end, by its distance.

     AND ONLY THE RANGE STANDS OUT OF IT. The rule was by height alone: the two mesas behind Mesa Verde (sixty metres, in the middle of
     the desert) kept their caps when the ground round them, and their own feet, had gone white: two dark blocks hung in the fog. What
     stands outside the belt has the haze of the ground at the same distance, however high it is. */
  const AIR=4300,CLEAR=.92,BELT=1150,axis=(x,z)=>Math.max(Math.abs(z+2380+310*Math.sin(x/770)+180*Math.cos(x/350)),Math.abs(x+195)-1825),LIM={value:1400},SEEN={value:680};let clock=false;
  const axisGL=v=>`max(abs(${v}.z+2380.0+310.0*sin(${v}.x/770.0)+180.0*cos(${v}.x/350.0)),abs(${v}.x+195.0)-1825.0)`;                  // (axis, for the card)
  function range(){const V=C.sight&&C.sight();if(V){LIM.value=Math.max(1400,V.horizon+180);SEEN.value=V.far;}}
  F.highAir=(m,own,key,seen,land)=>{
    if(!clock){clock=true;C.aerialHaze?.(new THREE.MeshBasicMaterial());C.onAlways?.(94.05,range);}          // (the first starts the tick that keeps the air's colour by the hour)
    m.userData.air=(y,d,x,z)=>{const off=sm(BELT-300,BELT,axis(x,z)),h=sm(8,90,off>0?mix(y,Math.min(y,8),off):y);return{clear:h*CLEAR,air:1-Math.exp(-d/AIR),gone:land?sm(LIM.value-450,LIM.value-50,d)*(1-sm(45,62,y)*(1-off))*off:0,out:seen?sm(.82,.98,d/SEEN.value):0};};m.userData._cbzHaze=true;
    m.onBeforeCompile=sh=>{
      const U=C.aerialHazeUniforms||{};sh.uniforms.uCbzHazeCol=U.uCbzHazeCol||{value:new THREE.Color(.22,.26,.33)};sh.uniforms.uCbzHazeSun=U.uCbzHazeSun||{value:new THREE.Vector3(0,.96,-.28)};
      if(sh.vertexShader.indexOf("#include <fog_vertex>")>=0&&sh.fragmentShader.indexOf("#include <tonemapping_fragment>")>=0&&sh.fragmentShader.indexOf("#include <fog_fragment>")>=0){
        sh.uniforms.uShift=C.worldShift||{value:new THREE.Vector3()};sh.vertexShader="varying vec2 vHighAir;\nuniform vec3 uShift;\n"+sh.vertexShader.replace("#include <fog_vertex>",`#include <fog_vertex>
{ float eyeY=-dot(viewMatrix[1].xyz,viewMatrix[3].xyz); vec3 aw=cameraPosition-uShift+mvPosition.xyz*mat3(viewMatrix);
  float ah=eyeY<-0.4?0.0:dot(mvPosition.xyz,viewMatrix[1].xyz)+eyeY; vHighAir=vec2(mix(ah,min(ah,8.0),smoothstep(${BELT-300}.0,${BELT}.0,${axisGL("aw")})),length(mvPosition.xyz)); }`);
        if(land)sh.uniforms.uLim=LIM;sh.uniforms.uSeen=SEEN;const dith=seen&&C.SIGHT_DITHER_GLSL;
        sh.fragmentShader="varying vec2 vHighAir;\nuniform vec3 uCbzHazeCol;\n"+(land?"uniform float uLim;\n":"")+(dith?"uniform float uSeen;\n"+dith+"\n":"")+sh.fragmentShader.replace("#include <clipping_planes_fragment>",dith?"#include <clipping_planes_fragment>\nif(cbzDither(gl_FragCoord.xy)<smoothstep(0.82,0.98,vHighAir.y/uSeen))discard;":"#include <clipping_planes_fragment>").replace("#include <tonemapping_fragment>",`float highAir=smoothstep(8.0,90.0,vHighAir.x);
gl_FragColor.rgb=mix(gl_FragColor.rgb,uCbzHazeCol,1.0-exp(-vHighAir.y/${AIR}.0));
#include <tonemapping_fragment>`).replace("#include <fog_fragment>",`vec3 highOwn=gl_FragColor.rgb;
#include <fog_fragment>
gl_FragColor.rgb=mix(gl_FragColor.rgb,highOwn,highAir*${CLEAR});`+(land?`
#ifdef USE_FOG
float offBelt=smoothstep(${BELT-300}.0,${BELT}.0,${axisGL("vLandW")});
gl_FragColor.rgb=mix(gl_FragColor.rgb,${(THREE.ShaderChunk.fog_fragment||"").indexOf("vec3 cbzFogCol")>=0?"cbzFogCol":"fogColor"},smoothstep(uLim-450.0,uLim-50.0,vHighAir.y)*mix(1.0-smoothstep(45.0,62.0,vLandW.y),1.0,offBelt)*offBelt);
#endif`:""));
      }
      own&&own(sh);
    };
    m.customProgramCacheKey=()=>key;return m;
  };
  /* THE FAR HOUSES (city/metro.js BUILT). A whole town's came at once at 1400 m, eight pixels high and as clear as a mile away in a
     big city, on land that is haze there. They go into it now with the land, by distance: wholly before their tile is left out. */
  F.valleyHaze=m=>{
    const was=m.onBeforeCompile,key=m.customProgramCacheKey;
    m.onBeforeCompile=function(sh,r){
      was&&was.call(this,sh,r);if(sh.vertexShader.indexOf("#include <project_vertex>")<0||sh.fragmentShader.indexOf("#include <fog_fragment>")<0)return;
      sh.uniforms.uLim=LIM;sh.vertexShader="varying float vValley;\n"+sh.vertexShader.replace("#include <project_vertex>","#include <project_vertex>\nvValley=length(mvPosition.xyz);");
      sh.fragmentShader="varying float vValley;\nuniform float uLim;\n"+sh.fragmentShader.replace("#include <fog_fragment>",`#include <fog_fragment>
#ifdef USE_FOG
gl_FragColor.rgb=mix(gl_FragColor.rgb,${(THREE.ShaderChunk.fog_fragment||"").indexOf("vec3 cbzFogCol")>=0?"cbzFogCol":"fogColor"},smoothstep(uLim-450.0,uLim-50.0,vValley));
#endif`);
    };
    m.customProgramCacheKey=function(){return(key?key.call(this):"")+"|valley";};m.needsUpdate=true;return m;
  };
  /* SNOW THE WIND HAS WORKED (F.snowTile): drifts and sastrugi in three sizes, each gone before its repeats can be counted. xz of
     the answer: how it leans (metres a metre, off the ground's own slope); b its height, 0..1; a the glitter of single crystals,
     each of which looks its own way and flashes when the eye and the sun stand right for it. */
  const SNOW_GLSL=`// how much snow it takes to cover a place: nothing in a hollow, much on a tuft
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
  /* THE GROOMED RUN (towns.js F.skiRun) is the land's own snow, whatever mesh lies there: a picture four metres a point of how far
     across it a place lies (r), how far down it (g) and which way across is (b, a). A machine combs it in passes, up and down in
     turn, and they ski on it. runSnow: xy how it leans (metres a metre), z its tone, w how much of it lies here. */
  let RUN=null;
  function groomed(){
    if(RUN)return RUN;RUN={uRunT:{value:null},uRunB:{value:new THREE.Vector4(0,0,1,1)},uRunH:{value:0}};const i=F.skiTowns&&F.skiTowns[0];if(i==null)return RUN;
    const R=F.skiRun(i),P=R.pts,far=48,st=4,x0=Math.min(...P.map(p=>p[0]))-far,z0=Math.min(...P.map(p=>p[1]))-far,w=Math.ceil((Math.max(...P.map(p=>p[0]))+far-x0)/st)+1,h=Math.ceil((Math.max(...P.map(p=>p[1]))+far-z0)/st)+1,D=new Uint16Array(w*h*4),half=THREE.DataUtils.toHalfFloat;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const x=x0+i*st,z=z0+j*st;let best=1e9,o=0,s=0,ax=1,az=0;
      for(let k=0;k+1<P.length;k++){const a=P[k],dx=P[k+1][0]-a[0],dz=P[k+1][1]-a[1],l=Math.hypot(dx,dz)||1,t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(l*l))),u=x-a[0]-dx*t,v=z-a[1]-dz*t,d=Math.hypot(u,v);if(d<best){best=d;ax=-dz/l;az=dx/l;o=d*(u*ax+v*az<0?-1:1);s=R.cum[k]+l*t;}}
      const k=(j*w+i)*4;D[k]=half(o);D[k+1]=half(s);D[k+2]=half(ax);D[k+3]=half(az);
    }
    const t=new THREE.DataTexture(D,w,h,THREE.RGBAFormat,THREE.HalfFloatType);t.magFilter=t.minFilter=THREE.LinearFilter;t.needsUpdate=true;t.name="frontier run";
    RUN.uRunT.value=t;RUN.uRunH.value=R.half;RUN.uRunB.value.set(x0-st/2,z0-st/2,1/(w*st),1/(h*st));return RUN;
  }
  const RUN_GLSL=`uniform sampler2D uRunT; uniform vec4 uRunB; uniform float uRunH;
vec4 runSnow(vec2 p,float eye){
  vec2 q=(p-uRunB.xy)*uRunB.zw; if(uRunH<0.5||min(q.x,q.y)<0.0||max(q.x,q.y)>1.0)return vec4(0.0);
  vec4 r=textureLod(uRunT,q,0.0); float o=r.x, s=r.y, k=1.0-smoothstep(uRunH-0.4,uRunH+0.8,abs(o)+(textureLod(uLandN,p/23.0,0.0).r-0.5)*1.4); if(k<0.003)return vec4(0.0);
  float d=0.0, tone=1.0, n=o/5.1, m=abs(fract(n)-0.5), px=eye*0.0012;
  tone+=(mod(floor(n),2.0)*2.0-1.0)*0.030*(1.0-smoothstep(500.0,1400.0,eye)); d+=sign(fract(n)-0.5)*0.16*smoothstep(0.44,0.485,m)*(1.0-smoothstep(60.0,200.0,eye));      // (a seam where two passes meet)
  if(eye<26.0)d+=0.26*cos(o*57.0)*(1.0-smoothstep(8.0,26.0,eye));
  d+=sign(o)*0.24*smoothstep(uRunH-1.3,uRunH-0.3,abs(o));
  if(eye<170.0){
    float w=max(0.055,px*1.6), f=(1.0-smoothstep(60.0,170.0,eye))*min(1.0,0.16/w), f2=f*(1.0-smoothstep(25.0,70.0,eye));
    for(int i=0;i<6;i++){
      float e=float(i), a=1.1+2.8*fract(e*0.371+0.13), c=(fract(e*0.618+0.21)-0.5)*2.0*(uRunH-2.0-a), l=17.0+19.0*fract(e*0.755+0.4), v=s*6.2832/l+e*2.3, u=(o-c-a*sin(v))/sqrt(1.0+pow(a*6.2832/l*cos(v),2.0)), g=abs(abs(u)-0.17);
      float t=1.0-smoothstep(w*0.6,w*1.7,g); tone-=0.20*t*f; d+=sign(abs(u)-0.17)*sign(u)*0.5*t*f2;
    }
  }
  return vec4(normalize(r.zw)*d,tone,k);
}
`;
  // what every skin of this land asks the card for: where the pixel lies, the weather there, the noise, the roads
  F.landAsk=sh=>{
    sh.uniforms.uLandN={value:F.landNoise()};sh.uniforms.uSnowT={value:F.snowTile()};Object.assign(sh.uniforms,groomed());F.climU(sh);if(F.farRoadsU)Object.assign(sh.uniforms,F.farRoadsU());{const q=F.cliff;sh.uniforms.uCliff={value:new THREE.Vector3(q?q.x:0,q?q.z:0,q?q.reach:1)};sh.uniforms.uCliffC={value:q?new THREE.Vector3(...q.tint):new THREE.Vector3(1,1,1)};}
    sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 vLandW;\nvarying vec3 vLandN;")
      .replace("#include <project_vertex>","#include <project_vertex>\nvLandW=(modelMatrix*vec4(transformed,1.0)).xyz-uShift;\nvLandN=mat3(modelMatrix)*objectNormal;");
    if(F.rangeShade)Object.assign(sh.uniforms,F.rangeShade.uniforms);
    sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>\nfloat landShade=1.0;\n"+(F.rangeShade?F.rangeShade.glsl:"float rangeShade(vec3 p,float e){return 1.0;}\n")+F.climGLSL+(F.farRoadsDecl||"")+"uniform vec3 uShift;\nuniform sampler2D uLandN;\nuniform sampler2D uSnowT;\nuniform vec3 uCliff;\nuniform vec3 uCliffC;\nuniform vec3 uCbzHazeSun;\nvarying vec3 vLandW;\nvarying vec3 vLandN;\n// (a side is looked at from the way it faces: both ways only in between)\nvec4 landTwo(vec2 a,vec2 b,float w){return w<0.02?texture2D(uLandN,a):w>0.98?texture2D(uLandN,b):mix(texture2D(uLandN,a),texture2D(uLandN,b),w);}\n"+SNOW_GLSL+RUN_GLSL);
  };
  /* Frontier's land material: the survey's point colours (linear), rock and snow
     over them per pixel. world.js paints its points without either (paint raw). */
  F.landSkin=(opts,seen)=>{                                                          // (seen: it stands out of the land, and dissolves before the fog's end as a tree does)
    // (THE LAND IS WHAT EVERYTHING LIES ON: streets six centimetres over it, yards, the painted ground of a base four and a half.
    //  It is pushed back in depth as Gang City's is, city/continent.js, and whatever lies on it wins at any distance)
    const m=new THREE.MeshLambertMaterial(Object.assign({vertexColors:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:8},opts));
    m.name="frontier-land";m.userData.soft=soft;(F.landMats||(F.landMats=[])).push(m);
    m.userData._cbzFogScaled=true;return F.highAir(m,sh=>{
      if(sh.vertexShader.indexOf("#include <project_vertex>")<0||sh.fragmentShader.indexOf("#include <color_fragment>")<0)return;
      F.landAsk(sh);sh.fragmentShader=sh.fragmentShader.replace("#include <color_fragment>","#include <color_fragment>"+LAND_GLSL).replace("#include <normal_fragment_maps>","#include <normal_fragment_maps>\nnormal=normalize(normal-(viewMatrix*vec4(landDip,0.0)).xyz);").replace("#include <aomap_fragment>","#include <aomap_fragment>\nreflectedLight.directDiffuse*=(1.0+landGlint)*landShade;");
    },"frontier-land-13"+(seen?"s":""),seen,true);
  };

  /* THE MOUNTAIN STANDS TO ITS TOP. On the ground the camera drew 1400 m and no further, so from a town one saw where that
     plane cut through the flank, a low round lump, and never a summit. Gang City asks for its range by name (biome_snow.js); so
     does this one, from any corner of the map. What does not rise is drawn as far as it was, 1400 m from the eye whichever way
     that looks and however high the lens hangs behind him: it is haze there (LIM, above). */
  // (the parcels that rise are drawn a dozen to a call, the same points: the whole range costs a phone ten draws more, not eighty)
  let LOW=null;
  function mergeLand(L,root,isLow){
    if(L.length<2)return null;
    const one=L[0].m.geometry,keys=Object.keys(one.attributes);if(!one.index)return null;
    let totalV=0,totalI=0;
    for(const o of L){const g=o.m.geometry;if(!g.index)return null;const gk=Object.keys(g.attributes);if(gk.length!==keys.length||!keys.every(k=>g.attributes[k]&&g.attributes[k].itemSize===one.attributes[k].itemSize))return null;totalV+=g.attributes.position.count;totalI+=g.index.array.length;}
    const g=new THREE.BufferGeometry(),I=new (totalV>65535?Uint32Array:Uint16Array)(totalI);
    for(const k of keys){const a=one.attributes[k],A=new a.array.constructor(totalV*a.itemSize);let off=0;for(const o of L){const arr=o.m.geometry.attributes[k].array;A.set(arr,off);off+=arr.length;}g.setAttribute(k,new THREE.BufferAttribute(A,a.itemSize,a.normalized));}
    let vOff=0,iOff=0;for(const o of L){const ix=o.m.geometry.index.array,vc=o.m.geometry.attributes.position.count;for(let i=0;i<ix.length;i++)I[iOff+i]=ix[i]+vOff;vOff+=vc;iOff+=ix.length;}
    g.setIndex(new THREE.BufferAttribute(I,1));g.computeBoundingSphere();
    const m=new THREE.Mesh(g,L[0].m.material);m.receiveShadow=true;m.userData.terrain=m.userData.block=true;m.name="Frontier land";root.add(m);
    for(const o of L){root.remove(o.m);o.m.geometry.dispose();}
    const s=g.boundingSphere;return isLow?{m,x:s.center.x,z:s.center.z,r:s.radius}:m;
  }
  F.farLand=root=>{
    const low=[],B=new Map(),LB=new Map();let high=0,blocks=0;
    for(const m of root.children)if((m.name==="Frontier land"||m.name==="Frontier mesa")&&!m.userData.block){
      const g=m.geometry,a=g.attributes.position.array;if(!a)continue;if(!g.boundingSphere)g.computeBoundingSphere();const s=g.boundingSphere,o={m,x:s.center.x,z:s.center.z,r:s.radius};
      // (outside the belt whatever stands there, a dune or a mesa, is haze at that distance)
      let mid=1e9;for(let i=1;i<a.length;i+=3)mid=Math.min(mid,axis(a[i-1],a[i+1]));
      if(mid>=BELT){
        if(m.name==="Frontier land"){const k=Math.floor((s.center.x+8000)/1200)+","+Math.floor((s.center.z+8000)/1200)+","+m.material.uuid;LB.has(k)?LB.get(k).push(o):LB.set(k,[o]);}
        else low.push(o);
        continue;
      }
      high++;const k=Math.floor((s.center.x+8000)/1600)+","+Math.floor((s.center.z+8000)/1200)+m.material.uuid;B.has(k)?B.get(k).push(o):B.set(k,[o]);
    }
    if(!high&&!LB.size)return{low,high,blocks:0};
    for(const L of B.values()){if(mergeLand(L,root,false))blocks++;}
    for(const L of LB.values()){const merged=mergeLand(L,root,true);if(merged){low.push(merged);blocks++;}else for(const o of L)low.push(o);}
    C.cityDistantLandmarkFar=Math.max(C.cityDistantLandmarkFar||0,8400);
    const first=!LOW;LOW=low;let n=0;if(first)C.onAlways?.(91.8,()=>{
      if(n++%15||!C.sight)return;const V=C.sight(),most=V.airborne?1e9:Math.max(1400,V.horizon+180);
      for(const t of LOW)t.m.layers.mask=Math.hypot(t.x-V.x,t.z-V.z)-t.r<most?1:0;                                  // (core/farcull.js puts its pools away the same way)
    });
    return{low,high,blocks};
  };

  // ---- streets, yards, paths --------------------------------------------------
  const LEN=24,EDGES={avenue:3.1,slum:3.1},edge=k=>EDGES[k]||1.7,SKINS={},lerp3=(o,c,t)=>{o[0]+=(c[0]-o[0])*t;o[1]+=(c[1]-o[1])*t;o[2]+=(c[2]-o[2])*t;},mul=(o,k)=>{o[0]*=k;o[1]*=k;o[2]*=k;};
  const o=new Float64Array(3);
  function ruts(m,l,half){
    const wob=(S(0,.31,l/LEN)-.5)*.55,cs=half>4?[-half/2,half/2]:[0];let r=0;
    for(const c of cs)for(const q of [-.78,.78]){const d=Math.abs(m-c-q-wob*(c<0?1:-.7));r=Math.max(r,sm(.44,.13,d));}
    return r;
  }
  // the colour of a street at m metres from its middle, l metres along it; returns how solid it is there
  const PAINT={
    snow(m,l,half){
      const a=S(0,m/24+.1,l/LEN),b=S(0,m/8+.6,l*3/LEN),g=S(2,m/6,l*4/LEN),r=ruts(m,l,half),e=Math.abs(m)-half;
      o[0]=mix(194,166,a);o[1]=mix(198,165,a);o[2]=mix(203,163,a);mul(o,.90+.20*g);lerp3(o,[150,142,132],sm(.34,.82,b)*.55);
      const w=S(0,m/3,l*8/LEN);lerp3(o,[mix(128,86,w),mix(115,79,w),mix(100,72,w)],r*(.42+.58*sm(.25,.7,S(0,m/30+.7,l*2/LEN)))*(.8+.2*b));mul(o,1+(g-.5)*.22*r);
      if(half>4)lerp3(o,[188,189,190],sm(.55,.12,Math.abs(m+(b-.5)*.4))*.55);
      lerp3(o,[176,182,188],sm(.68,.82,S(0,m/5+.4,l*5/LEN))*(1-r)*.5);
      mul(o,1-.20*sm(.66,.86,S(2,m/1.5+S(0,m/4,l*6/LEN)*.3,l*16/LEN)));
      lerp3(o,[206,211,216],sm(-.9,.1,e+(b-.5)*.6)*.85);
      return 1-sm(-.1,1.5,e+(b-.5)*1.2+(g-.5)*.4);
    },
    dirt(m,l,half){
      const a=S(0,m/24+.3,l/LEN),b=S(0,m/8+.2,l*3/LEN),g=S(2,m/6,l*4/LEN),r=ruts(m,l,half),e=Math.abs(m)-half,p=S(0,m/13+.2,l*2/LEN),isl=sm(.60,.64,p+(g-.5)*.14+(b-.5)*.10)*(1-sm(-.7,.0,e+(g-.5)*1.4));
      o[0]=mix(124,92,a);o[1]=mix(102,75,a);o[2]=mix(76,56,a);mul(o,.88+.24*g);
      lerp3(o,[60,50,41],sm(.48,.82,b)*.62);lerp3(o,[146,123,95],r*.5);
      if(isl>0){const c=S(1,m/2.6+S(2,m/2,l*12/LEN)*.05,l*9/LEN),k=(.86+.28*g)*(1-.45*sm(.955,.995,c));lerp3(o,[84*k,82*k,79*k],isl);mul(o,1-.25*isl*(1-sm(.63,.68,p)));}
      const h=S(0,m/7+.6,l*3/LEN);mul(o,1+.16*sm(.66,.71,h)*(1-sm(.71,.75,h)));lerp3(o,[63,53,43],sm(.74,.80,h)*.85);
      if(S(2,m/1.3,l*18/LEN)>.72)mul(o,1.22);
      lerp3(o,[128,107,81],sm(-.6,.4,e+(b-.5)*.8)*.7);
      return 1-sm(-.2,1.5,e+(b-.5)*1.6+(g-.5)*.5);
    },
    // granite setts laid in courses across the street, tarred, worn round, wet in the hollows
    setts(m,l,half){
      const a=S(0,m/24+.7,l/LEN),b=S(0,m/8+.1,l*3/LEN),g=S(2,m/6,l*4/LEN),e=Math.abs(m)-half,row=Math.floor(l/.1875),u=m/.29+(row%2?.5:0),i=Math.floor(u),fu=Math.abs(u-i-.5)*2,fv=Math.abs(l/.1875-row-.5)*2,h=S(2,i*.0713+.2,row*.1319),gap=Math.max(sm(.80,.97,fu),sm(.72,.95,fv));
      const v=mix(104,140,h)*(.86+.2*a)*(.9+.2*g);o[0]=v*1.0;o[1]=v*.985;o[2]=v*.95;lerp3(o,[52,50,47],gap*.8);lerp3(o,[70,74,78],sm(.56,.82,b)*.5);const r=ruts(m,l,half);lerp3(o,[92,90,86],r*.3);
      lerp3(o,[96,92,80],sm(-.5,.3,e)*.55);return 1-sm(.05,.55,e+(g-.5)*.35+(b-.5)*.3);
    },
    // a city street: patched asphalt, a worn centre line, a granite kerb, a pavement of slabs
    avenue(m,l,half,hurt){
      const a=S(0,m/24+.2,l/LEN),b=S(0,m/8+.5,l*3/LEN),g=S(2,m/6,l*4/LEN),e=Math.abs(m)-half,dirt=hurt?.34:0;
      if(e<0){
        const p=S(0,m/11+.6,l*2/LEN),v=mix(74,58,a)*(.86+.28*g);o[0]=v;o[1]=v*.99;o[2]=v*.985;
        lerp3(o,[46,46,48],sm(.57,.60,p)*(1-sm(.70,.73,p))*.7);const c=S(1,m/3.1+S(2,m/2,l*12/LEN)*.05,l*8/LEN);mul(o,1-(hurt?.55:.34)*sm(hurt?.93:.965,.996,c));
        lerp3(o,[38,37,36],sm(.6,.85,b)*.5);if(half>4&&!hurt){const y=Math.max(sm(.10,.05,Math.abs(m-.16)),sm(.10,.05,Math.abs(m+.16)));lerp3(o,[176,146,62],y*(.45+.5*b)*sm(.25,.45,g+b*.3));}
        lerp3(o,[96,93,88],sm(-1.1,-.05,e)*(.25+.35*g));if(hurt){lerp3(o,[104,88,66],sm(.50,.74,S(0,m/9+.9,l*3/LEN))*.75);lerp3(o,[44,38,32],sm(.76,.80,S(0,m/7+.1,l*3/LEN))*.85);}
        const mx=Math.hypot(m-half*.45,(l%12)-6);if(mx<.42)mul(o,mx>.34?.55:.8);return 1;
      }
      if(e<.24){const v=mix(150,128,g)*(1-dirt*.6*b)*((l%1.2)<.035?.6:1);o[0]=v;o[1]=v*.985;o[2]=v*.95;if(hurt&&S(0,.7,l*5/LEN)>.62){o[0]=88;o[1]=76;o[2]=60;}return 1;}
      const sx=Math.abs(((e/1.35)%1)-.5)*2,sl=Math.abs(((l/1.5)%1)-.5)*2,j=Math.max(sm(.955,.99,sx),sm(.96,.99,sl)),h=S(2,Math.floor(e/1.35)*.31+(m>0?.5:0),Math.floor(l/1.5)*.173),v=mix(146,122,h)*(.88+.2*g);
      o[0]=v;o[1]=v*.982;o[2]=v*.945;lerp3(o,[84,80,73],sm(.5,.85,b)*(.5+dirt));lerp3(o,[66,64,60],j*.75);if(S(2,m/.9,l*27/LEN)>.80)mul(o,.72);if(hurt){lerp3(o,[96,86,62],sm(.52,.72,S(0,m/5+.3,l*5/LEN))*.8);mul(o,1-.4*sm(.93,.99,S(1,m/3,l*8/LEN)));}
      return 1-sm(2.35,3.0,e+(g-.5)*(hurt?1.2:.3));
    },
    slum(m,l,half){return PAINT.avenue(m,l,half,true);},
    // old asphalt with no kerb, bleached by the sun: a runway, an apron, a car lot. Patches, sealed cracks, oil, sand at its edges
    tarmac(m,l,half){
      const strip=half!=null,U=strip?24:6,V=strip?LEN:6,a=S(0,m/U+.3,l/V),b=S(0,m*3/U+.7,l*3/V),g=S(2,m*4/U,l*4/V),f=S(2,m*8/U,l*8/V),v=mix(112,92,a)*(.80+.24*g+.16*f);o[0]=v*1.01;o[1]=v;o[2]=v*.965;
      const p=S(0,m*2/U+.15,l*2/V+.4);lerp3(o,[66,65,66],sm(.60,.62,p)*(1-sm(.70,.72,p))*.75);                                  // patches
      const c=Math.max(sm(.955,.985,S(1,m*2/U+S(2,m*3/U,l*3/V)*.05,l*2/V)),sm(.965,.99,S(1,m*3/U+.4,l*3/V+.2)));lerp3(o,[38,37,38],c*(strip?.85:.42));   // cracks, run with tar (fainter on a yard: its picture repeats every six metres)
      lerp3(o,[52,49,46],sm(.70,.90,b)*.55);
      if(!strip)return 1;const e=Math.abs(m)-half;lerp3(o,[150,126,88],sm(-2.6,-.1,e)*(.35+.6*b));return 1-sm(-.25,.9,e+(g-.5)*1.1);
    },
    // a lawn somebody is paid to mow
    lawn(m,l){const a=S(0,m/6,l/6),t=S(2,m/.75,l/.75),g=S(2,m/1.5,l/1.5),w=Math.floor(m/1)%2?1.09:.93;o[0]=mix(86,74,a)*w;o[1]=mix(112,98,a)*w;o[2]=mix(50,42,a)*w;mul(o,.72+.34*t+.24*g);return 1;},
    // two wheel tracks through grass
    lane(m,l,half){
      const a=S(0,m/24+.4,l/LEN),b=S(0,m/8+.8,l*3/LEN),g=S(2,m/6,l*4/LEN),t=S(2,m/1.4,l*17/LEN),e=Math.abs(m)-half,w=(S(0,.31,l/LEN)-.5)*.5,d=Math.min(Math.abs(m-.85-w),Math.abs(m+.85-w)),k=sm(.75,.3,d+(b-.5)*.3);
      o[0]=mix(104,84,a);o[1]=mix(112,96,a);o[2]=mix(62,50,a);mul(o,.75+.5*t);lerp3(o,[mix(146,118,g),mix(124,98,g),mix(92,70,g)],k*.92);lerp3(o,[92,76,56],sm(.6,.85,b)*k*.5);
      return 1-sm(-.7,1.2,e+(b-.5)*1.4+(g-.5)*.6);
    },
    // a quay's hard standing: poured slabs, patched, scale and oil on them
    slabs(m,l){
      const a=S(0,m/6,l/6),b=S(0,m/2+.6,l/2),g=S(2,m/1.5,l/1.5),fx=Math.abs(((m/2)%1+1)%1-.5)*2,fz=Math.abs(((l/3)%1+1)%1-.5)*2,j=Math.max(sm(.965,.995,fx),sm(.975,.997,fz)),h=S(2,Math.floor(m/2)*.171,Math.floor(l/3)*.237),v=mix(150,128,h)*(.9+.16*a)*(.9+.2*g);
      o[0]=v;o[1]=v*.985;o[2]=v*.94;lerp3(o,[96,92,85],sm(.55,.95,b)*.32);lerp3(o,[60,58,54],j*.7);
      // hair cracks: they run crooked and stop (even noise drew smooth loops, like worms)
      lerp3(o,[88,83,76],sm(.955,.99,S(1,m/6+.3+(g-.5)*.10,l/6+(b-.5)*.10))*sm(.42,.62,a)*.55);return 1;
    },
    trodden(m,l){
      const a=S(0,m/6,l/6),b=S(0,m/2,l/2),g=S(2,m/3,l/3);o[0]=mix(200,158,a);o[1]=mix(203,154,a);o[2]=mix(207,148,a);mul(o,.9+.2*g);lerp3(o,[132,120,106],sm(.45,.85,b)*.5);return 1;
    },
    // pale limestone chips, raked: where good cars stand
    marl(m,l){
      const a=S(0,m/6,l/6),b=S(0,m/2+.3,l/2),g=S(2,m/.75,l/.75),f=S(2,m/.375+.2,l/.375);o[0]=mix(196,176,a);o[1]=mix(186,166,a);o[2]=mix(166,144,a);mul(o,.74+.2*g+.24*f);lerp3(o,[150,136,112],sm(.62,.9,b)*.35);return 1;
    },
    // travertine in long flags, swept every morning
    terrace(m,l){
      const r=Math.floor(l/.75),q=m/1.5+(r%2?.5:0),h=S(2,(Math.floor(q)%4)*.171+.05,(r%8)*.137),a=S(0,m/6,l/6),v=S(2,m/1.5,l/.375),fx=Math.abs(((q%1)+1)%1-.5)*2,fz=Math.abs((((l/.75)%1)+1)%1-.5)*2,j=Math.max(sm(.975,.996,fx),sm(.95,.99,fz));
      o[0]=mix(206,186,h);o[1]=mix(196,175,h);o[2]=mix(176,153,h);mul(o,.9+.08*a+.1*v);lerp3(o,[128,116,98],j*.7);return 1;
    },
    gravel(m,l){
      const a=S(0,m/6,l/6),b=S(0,m/2+.3,l/2),g=S(2,m/1.5,l/1.5),f=S(2,m/.75,l/.75);o[0]=mix(140,112,a);o[1]=mix(124,97,a);o[2]=mix(101,78,a);mul(o,.62+.42*g+.36*f);lerp3(o,[72,60,48],sm(.6,.9,b)*.5);return 1;
    },
  };
  /* A SKIN IS PAINTED PIXEL BY PIXEL (30 to 60 ms each, four times that on a
     phone), so everything here that lays one is a generator too: a town's ground
     is laid when one comes near it, a few rows of its streets a frame (places.js,
     core/citystream.js). The plain names run to the end, as they always did. */
  const all=it=>{let r=it.next();while(!r.done)r=it.next();return r.value;};
  F.streetSkinSteps=(kind,half)=>skinSteps(kind,half);
  F.streetSkin=(kind,half)=>SKINS[kind+"|"+(half||0)]||all(skinSteps(kind,half));
  function* skinSteps(kind,half){
    const key=kind+"|"+(half||0);if(SKINS[key])return SKINS[key];
    const flat=kind==="trodden"||kind==="gravel"||kind==="marl"||kind==="terrace"||kind==="slabs"||kind==="lawn"||(kind==="tarmac"&&half==null),q=PHONE()?2:1,w=(flat?256:512)/q,h=(flat?256:1024)/q,TW=flat?6:2*(half+edge(kind)),L=flat?6:LEN,d=new Uint8Array(w*h*4);
    for(let y=0;y<h;y++){if(y&&!(y&7)){yield;if(SKINS[key])return SKINS[key];}for(let x=0;x<w;x++){const k=(y*w+x)*4,al=PAINT[kind]((x+.5)/w*TW-(flat?0:TW/2),(y+.5)/h*L,half);d[k]=Math.max(0,Math.min(255,o[0]));d[k+1]=Math.max(0,Math.min(255,o[1]));d[k+2]=Math.max(0,Math.min(255,o[2]));d[k+3]=255*al;}}
    const m=new THREE.MeshLambertMaterial({map:dataTex(d,w,h,true),vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:flat?-1:-2,polygonOffsetUnits:flat?-2:-4});
    m.name="frontier-"+key;m._shared=true;return SKINS[key]=m;             // (shared: a town that is let go does not take the paint of the others with it)
  }
  function geo(pos,uv,al,idx){
    const g=new THREE.BufferGeometry(),n=pos.length/3,c=new Float32Array(n*4).fill(1),nr=new Float32Array(n*3);
    for(let i=0;i<n;i++){c[i*4+3]=al[i];nr[i*3+1]=1;}
    for(let i=0;i<idx.length;i+=3){const a=idx[i]*3,b=idx[i+1]*3,d=idx[i+2]*3;if((pos[b+2]-pos[a+2])*(pos[d]-pos[a])-(pos[b]-pos[a])*(pos[d+2]-pos[a+2])<0){const t=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=t;}}
    g.setAttribute("position",new THREE.BufferAttribute(new Float32Array(pos),3));g.setAttribute("normal",new THREE.BufferAttribute(nr,3));g.setAttribute("uv",new THREE.BufferAttribute(new Float32Array(uv),2));g.setAttribute("color",new THREE.BufferAttribute(c,4));g.setIndex(idx);return g;
  }
  function add(root,g,mat,name,order){const m=new THREE.Mesh(g,mat);m.name=name;m.receiveShadow=true;m.renderOrder=order||0;m.matrixAutoUpdate=false;m.updateMatrix();root.add(m);return m;}
  /* Streets of one width and kind as one mesh. lines: [{pts, half, fade0, fade1}] */
  // (what an airstrip, a car lot, an estate or a trail asks for by itself is laid like a
  // town's: when one comes near it. C.sliceAt lays it at once where nothing streams)
  const later=(name,pts,pad,steps)=>{
    if(!pts.length)return;let a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;for(const [x,z] of pts){a=Math.min(a,x);b=Math.max(b,x);c=Math.min(c,z);d=Math.max(d,z);}
    if(C.sliceAt)C.sliceAt({minX:a-pad,maxX:b+pad,minZ:c-pad,maxZ:d+pad},()=>all(steps()),{name,pure:true,defer:true,gen:steps});else all(steps());
  };
  /* A STREET ANSWERS FOR ITS HEIGHT. It is drawn six centimetres high in the middle and one at its rim, and nobody said so: every
     car on a town's street, and everybody walking there, stood that much in it. The plan says where they are (the ground is laid
     only when one comes near), a grid of sixteen metres says which stretch is asked for: it is asked seven times a car and frame. */
  const RISE=[.012,.034,.055,.062,.055,.034,.012],LIFT=[[0,.062],[.36,.055],[.72,.034],[1,.012]],STREET=new Map(),SQ=16,sq=(i,j)=>(i+2048)*4096+j+2048;
  let _saX=NaN,_saZ=NaN,_saH=0;
  F.streetPlan=(lines,kind)=>{_saX=NaN;F.laid?.(lines,kind);for(const l of lines){const W=l.half+edge(kind);for(let i=1;i<l.pts.length;i++){const [ax,az]=l.pts[i-1],[bx,bz]=l.pts[i],r=[ax,az,bx-ax,bz-az,(bx-ax)**2+(bz-az)**2||1,W,l.land?1:0];
    for(let gx=Math.floor((Math.min(ax,bx)-W)/SQ);gx<=Math.floor((Math.max(ax,bx)+W)/SQ);gx++)for(let gz=Math.floor((Math.min(az,bz)-W)/SQ);gz<=Math.floor((Math.max(az,bz)+W)/SQ);gz++){
      const mx=(gx+.5)*SQ-ax,mz=(gz+.5)*SQ-az,t=Math.max(0,Math.min(1,(mx*r[2]+mz*r[3])/r[4]));if(Math.hypot(mx-r[2]*t,mz-r[3]*t)>W+SQ*.71)continue;const k=sq(gx,gz),a=STREET.get(k);a?a.push(r):STREET.set(k,[r]);}}}};
  F.streetClear=()=>{STREET.clear();_saX=NaN;_saZ=NaN;_saH=0;F.laidClear?.();};
  F.streetAt=(x,z)=>{
    const cx=x-_saX,cz=z-_saZ;if(cx*cx+cz*cz<0.04)return _saH;
    const a=STREET.get(sq(Math.floor(x/SQ),Math.floor(z/SQ)));
    if(!a){_saX=x;_saZ=z;_saH=0;return 0;}
    let h=0;
    for(let i=0;i<a.length;i++){const r=a[i],px=x-r[0],pz=z-r[1];let t=(px*r[2]+pz*r[3])/r[4];t=t<0?0:t>1?1:t;const dx=px-r[2]*t,dz=pz-r[3]*t,d=dx*dx+dz*dz;if(d>=r[5]*r[5])continue;
      const u=Math.sqrt(d)/r[5],k=u<.36?0:u<.72?1:2,p=LIFT[k],q=LIFT[k+1],y=p[1]+(q[1]-p[1])*(u-p[0])/(q[0]-p[0])+(r[6]?F.height(x,z)+.05:0);if(y>h)h=y;}
    _saX=x;_saZ=z;_saH=h;
    return h;
  };
  F.ribbon=(root,lines,kind,order)=>(F.streetPlan(lines,kind),0)||later("street "+kind,lines.flatMap(l=>l.pts),Math.max(0,...lines.map(l=>+l.half||0))+4,()=>ribbonSteps(root,lines,kind,order));
  function* ribbonSteps(root,lines,kind,order){
    const by={};for(const l of lines)(by[l.half]||(by[l.half]=[])).push(l);
    for(const k in by){
      const half=+k,pos=[],uv=[],al=[],idx=[],W=half+edge(kind);
      for(const l of by[k]){
        let s=0;const n=l.pts.length,at0=pos.length/3,tot=l.pts.reduce((q,p,i)=>q+(i?Math.hypot(p[0]-l.pts[i-1][0],p[1]-l.pts[i-1][1]):0),0);
        l.pts.forEach((p,i)=>{
          const a=l.pts[Math.max(0,i-1)],b=l.pts[Math.min(n-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz)||1,nx=-dz/L,nz=dx/L;if(i)s+=Math.hypot(p[0]-l.pts[i-1][0],p[1]-l.pts[i-1][1]);
          // (0: it ends where it ends. The points lie three metres apart, and an edge that was "a hand wide" was three metres of grass)
          const f=Math.min(1,l.fade0===0?1:(s+.01)/(l.fade0==null?2.5:l.fade0),l.fade1===0?1:(tot-s)/(l.fade1==null?4:l.fade1));
          [-1,-.72,-.36,0,.36,.72,1].forEach((u,j)=>{const x=p[0]+nx*u*W,z=p[1]+nz*u*W;pos.push(x,RISE[j]+(l.land?F.height(x,z)+.05:0),z);uv.push((u+1)/2,s/LEN);al.push(f);if(i<n-1&&j<6){const q=at0+i*7+j;idx.push(q,q+1,q+7,q+1,q+8,q+7);}});
        });
      }
      const skin=yield* skinSteps(kind,half);add(root,geo(pos,uv,al,idx),skin,"street "+kind,order||1);yield;
    }
  }
  /* Worn ground: patches [{x, z, w, d}] and paths [{path: [[x, z]...], half}] as one mesh, ragged at the rim
     (a path that is `crisp` keeps its width and its edge: a pavement). */
  F.patch=(root,list,kind)=>(F.laidGround?.(list,kind),0)||later("ground "+kind,list.flatMap(p=>p.path||[[p.x-p.w/2,p.z-p.d/2],[p.x+p.w/2,p.z+p.d/2]]),Math.max(0,...list.map(p=>p.path?(p.halves?Math.max(...p.halves):p.half):0))+4,()=>patchSteps(root,list,kind));
  const courtOffset=(i,size)=>i===2?0:(i<2?-1:1)*(size/2-(i%2?1.45:0));
  function* patchSteps(root,list,kind){
    const pos=[],uv=[],al=[],idx=[];
    for(const p of list){
      const at0=pos.length/3;
      if(p.path){
        const n=p.path.length;let s=0;p.path.forEach((q,i)=>{const a=p.path[Math.max(0,i-1)],b=p.path[Math.min(n-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz)||1,nx=-dz/L,nz=dx/L;if(i)s+=Math.hypot(q[0]-p.path[i-1][0],q[1]-p.path[i-1][1]);
          [-1,-.55,0,.55,1].forEach((u,j)=>{const w=p.crisp?(p.halves?p.halves[i]:p.half):p.half*(1+(S(0,q[0]/11+j*.2,q[1]/11)-.5)*.5),x=q[0]+nx*u*w,z=q[1]+nz*u*w;pos.push(x,.03+(1-Math.abs(u))*.012,z);uv.push(x/6,z/6);al.push(p.crisp?1:Math.abs(u)===1?0:u===0?.95:.6);if(i<n-1&&j<4){const k=at0+i*5+j;idx.push(k,k+1,k+5,k+1,k+6,k+5);}});});
        continue;
      }
      // Only the outer strips change colour. Avoid tessellating the
      // unbroken flat centre under a whole building.
      const nx=p.court?4:Math.max(4,Math.round(p.w/2.4)),nz=p.court?4:Math.max(4,Math.round(p.d/2.4));
      for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
        const rim=Math.min(i,j,nx-i,nz-j),
          x0=p.x+(p.court?courtOffset(i,p.w):p.w*(i/nx-.5)),z0=p.z+(p.court?courtOffset(j,p.d):p.d*(j/nz-.5)),k=rim===0?(p.court?.28:1):0,x=x0+(S(0,x0/17,z0/17)-.5)*2.2*k,z=z0+(S(0,z0/17+.5,x0/17)-.5)*2.2*k;
        pos.push(x,.022,z);uv.push(x/6,z/6);al.push(rim===0?0:rim===1?.55+.45*S(0,x/9,z/9):1);if(i<nx&&j<nz){const q=at0+j*(nx+1)+i;idx.push(q,q+1,q+nx+1,q+1,q+nx+2,q+nx+1);}
      }
    }
    if(!idx.length)return;yield;const skin=yield* skinSteps(kind);add(root,geo(pos,uv,al,idx),skin,"ground "+kind,0);yield;
  }
  F.layGround={all,ribbon:ribbonSteps,patch:patchSteps};
  F._landTest={S,soft,PAINT,o,LAND_GLSL};
})(window.CBZ);
/* A drawn town's ground: its streets, the yard every building stands in, the
   path from each door (towns.js layout; called by places.js with the town). */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  F.townGround=(root,lay)=>F.layGround.all(F.townGroundSteps(root,lay));
  // the yards, by what they are made of, and the paths
  function yardsOf(lay){
    const D=lay.def,yards={},list=[];
    for(const l of lay.lots.concat(lay.dead)){
      const home=l.pick&&l.pick.lotKind==="home",urban=!l.grand&&!l.yard&&(D.biome==="city"||D.biome==="port");
      // Carry the hardstanding to the pavement and behind the shop. A
      // narrow service court breaks up the grass between two parallel rows.
      // These same parcels feed the flight texture, even on a cold flyover.
      const rear=urban?(home?4.5:7):0, g=urban?6:home?3.2:2.2;
      const nx=l.door.nx,nz=l.door.nz;
      (l.yard?(yards[l.yard]||(yards[l.yard]=[])):list).push({x:l.cx-nx*rear/2,z:l.cz-nz*rear/2,
        w:l.w+g+Math.abs(nx)*rear,d:l.d+g+Math.abs(nz)*rear,court:urban});
      const a=[l.door.x-l.door.nx*1.2,l.door.z-l.door.nz*1.2],b=[l.laneTarget.x,l.laneTarget.z],n=Math.max(2,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2));
      list.push({path:Array.from({length:n+1},(_,i)=>[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]),half:home?1.5:2.4});
    }
    // ... and both sides of the street are paved: to the shops' doors, and out to the quay (their street edge is the kerb: harbour.js)
    if(D.kerbs)for(const q of F.footways(lay))list.unshift({path:q.pts,half:q.half,halves:q.halves,crisp:true});
    // a quay is paved from the street to the water
    if(D.bay&&F.rim&&!D.beach&&!D.port){const [,x0,z0]=F.places[lay.id],[bx,bz]=D.bay[0];list.unshift({path:F.rim(lay).map(p=>{const dx=p[0]-x0-bx,dz=p[1]-z0-bz,n=Math.hypot(dx,dz);return[p[0]+dx/n*11,p[1]+dz/n*11];}),half:12.5});}
    return{yards,list};
  }
  // (for whoever flies over it before it is laid: far_roads.js)
  F.laidTown=lay=>{if(!F.laidGround)return;const {yards,list}=yardsOf(lay);for(const k in yards)F.laidGround(yards[k],k);F.laidGround(list.filter(q=>!q.path||q.half>3),(lay.def.surface||{yard:"gravel"}).yard);};
  /* WHERE A PAVED STREET ENDS. At a highway it runs on under the edge of the deck; at another street or the old middle of Juniper it
     stops in it; in the open it has a turning place: a piece of the same street across its end, kerb and pavement round it, as far
     out as there is room between the houses, and a strip of slabs at either end of that. No room: a strip across the end itself.
     -> { lanes: [{ l, pts }] the street as it is drawn, heads: [{ pts, half, l }], strips: [{ path, half }] }                    */
  const PAVED=/^(avenue|slum|setts|tarmac)$/;
  F.streetHeads=lay=>{
    if(lay.heads)return lay.heads;const out=lay.heads={lanes:[],heads:[],strips:[]},st=(lay.def.surface||{}).street||"dirt",all=lay.lots.concat(lay.dead||[]),hyp=Math.hypot;
    const seg=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return hyp(x-a[0]-dx*t,z-a[1]-dz*t);};
    const bare=(x,z,r,own)=>all.every(l=>Math.abs(l.cx-x)>l.w/2+r||Math.abs(l.cz-z)>l.d/2+r)&&lay.lanes.every(q=>q===own||q.pts.every((p,k)=>!k||seg(x,z,q.pts[k-1],p)>q.half+2.6+r))&&F.routes.every(([a,b,u,v])=>seg(x,z,[a,b],[u,v])>14+r)&&F.coast(x,z)>4+r&&!(F.reservedAt&&F.reservedAt(x,z,r))&&Object.values(F.government||{}).every(q=>Math.abs(q[0]-x)>172+r||Math.abs(q[1]-z)>187+r)&&F.height(x,z)<.2
      &&(F.motels||[]).concat(F.crewLots||[]).every(m=>Math.abs(m.x-x)>16+r||Math.abs(m.z-z)>16+r)&&Object.keys(F.MARKS||{}).every(k=>!lay.def[k]||hyp(F.places[lay.id][1]+lay.def[k].x-x,F.places[lay.id][2]+lay.def[k].z-z)>F.MARKS[k]+r);
    for(const l of lay.lanes){
      let pts=l.pts;if(!PAVED.test(l.main?st:l.surf||st)){out.lanes.push({l,pts});continue;}
      for(const e of [0,1]){
        const n=pts.length,E=e?pts[n-1]:pts[0],B=e?pts[Math.max(0,n-3)]:pts[Math.min(n-1,2)],L=hyp(E[0]-B[0],E[1]-B[1])||1,dx=(E[0]-B[0])/L,dz=(E[1]-B[1])/L,add=q=>{pts=e?pts.concat([q]):[q].concat(pts);};
        const road=F.routes.map(([a,b,u,v])=>seg(E[0],E[1],[a,b],[u,v])).reduce((a,b)=>Math.min(a,b),1e9);if(road<16.5){if(road>9.4)add([E[0]+dx*(road-9.2),E[1]+dz*(road-9.2)]);continue;}
        // (two that end in one point are a corner: each runs on over the other's half, and a flag closes the pavement round it)
        const turn=lay.lanes.map(q=>q===l?null:[0,q.pts.length-1].map(k=>hyp(q.pts[k][0]-E[0],q.pts[k][1]-E[1])<1.5?{q,k}:null).find(Boolean)).filter(Boolean);
        if(turn.length>1)continue;                                                 // (three that meet: it is a street the third runs into)
        if(turn.length){const {q,k}=turn[0],o=q.pts[k?k-2:2]||q.pts[k?k-1:1],m=hyp(E[0]-o[0],E[1]-o[1])||1,ux=(E[0]-o[0])/m,uz=(E[1]-o[1])/m;if(Math.abs(ux*dx+uz*dz)<.8){add([E[0]+dx*q.half,E[1]+dz*q.half]);const at=(a,b)=>[E[0]+dx*a+ux*b,E[1]+dz*a+uz*b],f=l.half+1.25;out.strips.push({path:[at(q.half,f),at(q.half+1.25,f),at(q.half+2.5,f)],half:1.25,crisp:true});}continue;}
        if(lay.id===0&&Math.abs(E[0])<168&&Math.abs(E[1]+700)<114||lay.lanes.some(q=>q!==l&&q.pts.some((p,k)=>k&&seg(E[0],E[1],q.pts[k-1],p)<q.half+2)))continue;
        const h=l.half,nx=-dz,nz=dx,arm=h+6.5,at=(u,v)=>[E[0]+dx*u+nx*v,E[1]+dz*u+nz*v];let s=-1;
        for(let k=0;k<=24&&s<0;k+=1.5){let ok=true;for(let u=k-.5;u<=k+2*h+3.2&&ok;u+=1.8)for(let v=-arm-1.8;v<=arm+1.8&&ok;v+=1.8){const q=at(u,v);ok=bare(q[0],q[1],.6,l);}if(ok)s=k;}
        if(s<0){out.strips.push({path:[at(.7,-h-2.4),at(.7,0),at(.7,h+2.4)],half:.75,crisp:true});continue;}
        for(let u=3;u<s+h;u+=3)add(at(u,0));add(at(s+h,0));const P=[];for(let k=0;k<=6;k++)P.push(at(s+h,-arm+2*arm*k/6));out.heads.push({pts:P,half:h,l});
        for(const v of [-1,1])out.strips.push({path:[at(s-2.4,v*(arm+.7)),at(s+h,v*(arm+.7)),at(s+2*h+2.4,v*(arm+.7))],half:.75,crisp:true});
      }
      out.lanes.push({l,pts});
    }
    for(const q of out.heads)F.streetPlan([q],q.l.main?st:q.l.surf||st);return out;
  };
  F.townGroundSteps=function*(root,lay){const {ribbon,patch}=F.layGround;
    const D=lay.def,surf=D.surface||{street:"dirt",yard:"gravel"};
    // side streets first, the main one over their mouths
    // (a lane runs out into the grass over some metres; asphalt between kerbs has an end: streetHeads)
    const kind=l=>l.main?surf.street:l.surf||surf.street,X=F.streetHeads(lay),line=({l,pts},a,b)=>PAVED.test(kind(l))?{pts,half:l.half,fade0:0,fade1:0}:{pts,half:l.half,fade0:a,fade1:b},put=(o,k,q)=>(o[k]||(o[k]=[])).push(q),by={};
    for(const q of X.heads)put(by,kind(q.l),{pts:q.pts,half:q.half,fade0:0,fade1:0});for(const q of X.lanes)if(!q.l.main)put(by,kind(q.l),line(q,.5,7));
    for(const k in by)yield* ribbon(root,by[k],k,1);
    yield* ribbon(root,X.lanes.filter(q=>q.l.main).map(q=>line(q,2,9)),surf.street,2);
    if(X.strips.length)yield* patch(root,X.strips,"slabs");
    const {yards,list}=yardsOf(lay);
    for(const k in yards)yield* patch(root,yards[k],k);
    yield* patch(root,list,surf.yard);
  };
})(window.CBZ);

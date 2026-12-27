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
   one thins out into the ground at its edge. "country": the two-lane road over
   open land, bleached, patched, crumbling into its gravel. Where two of them
   meet, the kerbs open and turn the corner, a track fans out and leaves its
   gravel on the asphalt (joints, below); the lines are geometry, one mesh a town.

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
  F.landSample=S;
  F.landNoise=()=>TEX||(TEX=dataTex(bytes(),N,N,false));

  // ---- the mountains ----------------------------------------------------------
  /* THE DESERT IS SAND AND NOTHING ELSE (cbzSandA: how much of a pixel is): none of what follows is asked there, no tufts, no brush, no rock on a
     slope, and that is most of its cost. What sand looks like is world/sand_look.js. cbzDry: how far into the desert's air (highAir, below).
     cbzDN: what is laid on the light's normal, sand and snow alike. */
  const LAND_GLSL=`
#ifdef CBZ_DUNE
diffuseColor.rgb*=0.878;
#endif
vec3 cbzDN=vec3(0.0); float cbzSandA=0.0, cbzDry=0.0, cbzSnowA=0.0;
{
  vec3 lp=vLandW; float ly=lp.y; vec2 clim=climate(lp.xz);
  // the ground at your feet: clods, tufts, trodden snow (the mips take it away with distance)
  // (snow, clean or trodden to slush, is what has no colour of its own)
  float cmax=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)), white=smoothstep(0.74,0.88,min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b))/max(cmax,0.001))*smoothstep(0.07,0.18,cmax), eye=distance(cameraPosition-uShift,lp);
  cbzDry=smoothstep(1650.0,1950.0,clim.x); cbzSnowA=white;
  cbzSandA=LAND_SAND*cbzDry*(1.0-white)*smoothstep(1.28,1.52,diffuseColor.r/max(diffuseColor.g,0.001));
  vec4 m1=vec4(0.5), m2=vec4(0.5);
  if(cbzSandA<0.995){
  // (a 7 m tile seen from a hill is wallpaper: it goes before its repeats can be counted)
  /* (A LOOK INTO THE NOISE COSTS THE SAME WHETHER IT IS SEEN OR NOT, and there were thirty-five of them in every pixel of ground: more than
     half of a frame in open country. Each is asked only where its answer shows: by the distance, by the slope, on snow alone.) */
  if(eye<130.0){
  float n1=1.0-smoothstep(25.0,130.0,eye), n2=1.0-smoothstep(12.0,60.0,eye);
  vec4 g1=texture2D(uLandN,lp.xz/7.3), g2=eye<60.0?texture2D(uLandN,lp.xz/1.9+0.37):vec4(0.5);
  diffuseColor.rgb*=1.0+mix((g1.r-0.5)*0.42*n1+((g2.b-0.5)*0.55+(g2.r-0.5)*0.25)*n2,(g1.r-0.5)*0.10*n1+(g2.b-0.5)*0.10*n2,white);
  }
  // bare patches, dry washes, one hue into another: what is left to see from a hill or a plane
  m1=texture2D(uLandN,lp.xz/57.0+0.13); m2=texture2D(uLandN,vec2(lp.x+lp.z*0.4,lp.z-lp.x*0.4)/211.0);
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
    float k1=smoothstep(th-0.045,th+0.085,b1+(fray-0.5)*0.26)*(1.0-smoothstep(170.0,460.0,eye))*mix(0.42,1.0,smoothstep(${PHONE()?"80.0,170.0":"140.0,300.0"},eye)), k2=smoothstep(th-0.05,th+0.09,b2+(fray-0.5)*0.16)*smoothstep(110.0,380.0,eye)*(1.0-smoothstep(700.0,1700.0,eye)), k3=smoothstep(th-0.03,th+0.07,b3)*smoothstep(600.0,1500.0,eye);
    float brush=clamp(k1+k2*0.8+k3*0.55,0.0,0.92)*(1.0-cbzDry);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(0.36,0.52,0.12)))*vec3(1.16,1.02,0.58),grass*0.45);     // (rough pasture, not a lawn)
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(0.050,0.062,0.028),vec3(0.105,0.100,0.056),sand)*(0.45+0.6*t1.b+0.6*fray),brush*(1.0-0.40*white));
    // snow: ridges along the wind, a blue hollow behind each
${C.snowLook?"    if(white>0.01)cbzSnow(diffuseColor.rgb,cbzDN,lp,normalize(vLandN),eye,white,0.0);\n":`    if(white>0.01){
    vec2 wd=vec2(lp.x*0.94+lp.z*0.34,lp.z*0.94-lp.x*0.34); float r1=texture2D(uLandN,wd/vec2(26.0,5.2)).r, r2=texture2D(uLandN,(wd+vec2(0.0,0.42))/vec2(26.0,5.2)).r, r3=texture2D(uLandN,wd/vec2(210.0,58.0)).r;
    float ridge=clamp((r2-r1)*5.0,-1.0,1.0)*(1.0-smoothstep(50.0,190.0,eye));
    diffuseColor.rgb*=mix(vec3(1.0),(1.0+vec3(0.085,0.075,0.055)*ridge)*mix(vec3(0.86,0.90,0.96),vec3(1.03),smoothstep(0.30,0.62,r3)),white);
    }
`}  }
  }
  vec3 ln=normalize(vLandN); float sl=1.0-clamp(ln.y,0.0,1.0);
  if(cbzSandA<0.995&&ly>2.0&&(sl>0.03||ly>14.0)){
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
    float rk=smoothstep(0.03,0.07,sl)*smoothstep(0.13,0.31,sl+(top-0.5)*0.15+(a2.r-0.5)*0.12)*smoothstep(4.0,20.0,ly+(top-0.5)*16.0)*(1.0-cbzSandA);
    float bed=ly+lp.x*0.21-lp.z*0.12+(a1.r-0.5)*11.0+(a2.r-0.5)*1.4;
    float band=texture2D(uLandN,vec2(0.37+(lp.x+lp.z)*0.0004,bed/71.0)).r, seam=texture2D(uLandN,vec2(0.71+(lp.x-lp.z)*0.0009,bed/19.0)).r;
    vec3 rock=mix(vec3(0.070,0.069,0.069),vec3(0.176,0.167,0.153),smoothstep(0.20,0.80,band*0.34+a1.r*0.24+mass*0.42));
    rock=mix(rock,vec3(0.150,0.121,0.093),smoothstep(0.62,0.86,a1.b*0.4+band*0.6)*0.40);
    rock*=(0.70+0.55*a2.b)*(1.0-0.13*smoothstep(0.80,0.99,jt)*smoothstep(0.35,0.62,a1.r))*(1.0-0.12*smoothstep(0.90,0.99,a2.g)*smoothstep(0.62,0.40,a1.b+a1.r*0.4-0.2))*mix(0.88+0.20*smoothstep(0.30,0.55,seam),1.20,fr*0.75);
    rock*=mix(uCliffC,vec3(1.0),smoothstep(0.55,1.0,distance(lp.xz,uCliff.xy)/uCliff.z));
    float north=smoothstep(0.0,1.0,(-clim.y-1730.0+230.0*top)/590.0);
    float wood=smoothstep(14.0,24.0,ly)*smoothstep(30.0,68.0,ly+(m1.r-0.5)*46.0)*(1.0-smoothstep(1250.0,1800.0,clim.x)*(1.0-north))*(1.0-smoothstep(-34.0,22.0,ly-228.0+34.0*north-(a1.r-0.5)*120.0-(gu-0.5)*90.0))*(1.0-smoothstep(0.25,0.38,sl+(a2.r-0.5)*0.12))*smoothstep(0.30,0.44,m1.r*0.42+m2.r*0.58)*(1.0-0.7*white*(1.0-0.5*north))*(1.0-cbzSandA);
    vec3 base=mix(mix(diffuseColor.rgb,rock,rk),mix(vec3(0.021,0.040,0.024),vec3(0.052,0.068,0.064),north*0.7)*(0.72+0.56*a2.b),wood*mix(0.40,0.94,fr));
    float line=mix(360.0,150.0,north)+(a1.r-0.5)*130.0-ln.z*-40.0;
    float lift=0.21*smoothstep(230.0,470.0,ly), hold=1.0-smoothstep(0.20+lift,0.40+lift,sl+(a2.r-0.5)*0.20+(a1.g-0.6)*0.10-(gu-0.5)*0.42*fr);
    float ledge=0.0;
    if(fr<0.999&&rk>0.001) ledge=smoothstep(0.42,0.60,mass+(a1.g-0.6)*0.2)*smoothstep(0.62,0.78,landTwo(vec2(lp.x/61.0,bed/16.0),vec2(lp.z/61.0,bed/16.0),wx).r+(a2.b-0.5)*0.18)*(1.0-smoothstep(0.34,0.50,sl))*(1.0-fr);
    float high=smoothstep(-50.0,70.0,ly-line), sn=max(high*hold,ledge*rk*max(north*0.92,high))*(1.0-cbzSandA); cbzSnowA=max(cbzSnowA,sn);
    base=mix(base,vec3(0.62,0.66,0.71)*(0.88+0.18*a2.b),sn);
    // (the sun of noon stands over the crest and shows no form: from afar the side turned to it, and from the west at noon, is lighter)
    diffuseColor.rgb=base*(1.0+fr*0.62*dot(ln.xz,normalize(uCbzHazeSun.xz+vec2(-0.55,-0.10)))*smoothstep(20.0,90.0,ly));
  }
  if(cbzSandA>0.005){
    float level=1.0-smoothstep(0.02,0.07,length(ln.xz)/max(ln.y,0.2)); vec4 dune=vec4(0.0,0.0,1.0,0.0);
#ifdef CBZ_DUNE
    dune=vDune;
#endif
    dune.w=level*(1.0-smoothstep(3.0,11.0,ly));
    cbzSand(diffuseColor.rgb,cbzDN,lp,ln,eye,cbzSandA,dune);
  }
}`.replace("LAND_SAND",C.sandLook?"1.0":"0.0").replace(/ {2}if\(cbzSandA>0\.005\)\{[^]*?\n {2}\}\n/,t=>C.sandLook?t:"")+(F.farRoadsGLSL||"");                                                    // (and the roads over all of it, far_roads.js)
  // where the mountain carries wood, 0..1: painted dark from afar, and planted there (trees.js F.highWood)
  const drySand=(c,x,z,wt)=>C.sandLook?sm(1650,1950,F.climate(x,z).e)*(1-wt)*sm(1.28,1.52,c[0]/Math.max(c[1],.001)):0;
  const woodOf=(x,z,y,sl,north,m1r,m2r,a1r,a2r,gu)=>sm(14,24,y)*sm(30,68,y+(m1r-.5)*46)*(1-sm(1250,1800,F.climate(x,z).e)*(1-north))*(1-sm(-34,22,y-228+34*north-(a1r-.5)*120-(gu-.5)*90))*(1-sm(.25,.38,sl+(a2r-.5)*.12))*sm(.30,.44,m1r*.42+m2r*.58);
  F.woodAt=(x,z)=>{
    const y=F.height(x,z);if(y<24||y>330)return 0;
    const gx=(F.height(x+14,z)-F.height(x-14,z))/28,gz=(F.height(x,z+14)-F.height(x,z-14))/28,nl=Math.hypot(gx,1,gz),wx=sm(.35,.65,Math.abs(gx)/(Math.abs(gx)+Math.abs(gz)+1e-4)),two=(q,u,v)=>mix(S(q,x/u,v),S(q,z/u,v),wx);
    return woodOf(x,z,y,1-1/nl,sm(0,1,(-F.climate(x,z).s-1730+230*S(0,x/87,z/87))/590),S(0,x/57+.13,z/57+.13),S(0,(x+z*.4)/211,(z-x*.4)/211),mix(two(0,104,y*1.5/104),two(0,330,y*.55/330),.8),.5,two(0,173,y*.20/173));
  };
  const SUNWARD=()=>{const v=C.aerialHazeUniforms?C.aerialHazeUniforms.uCbzHazeSun.value:{x:0,z:-.28},a=v.x-.55,b=v.z-.10,l=Math.hypot(a,b)||1;return[a/l,b/l];};
  function soft(c,x,y,z,nx,ny,nz,dist,across,extra){softLand(c,x,y,z,nx,ny,nz,dist,extra);F.farRoadTint?.(c,x,z,dist||0,across);}
  // (extra: { dune, dN } of the pixel, for whoever draws the sand's own light: world/sand_look.js soft)
  function softLand(c,x,y,z,nx,ny,nz,dist,extra){
    const cx0=Math.max(c[0],c[1],c[2]),A=drySand(c,x,z,sm(.74,.88,Math.min(c[0],c[1],c[2])/Math.max(cx0,.001))*sm(.07,.18,cx0));
    if(A<.995)softSoil(c,x,y,z,nx,ny,nz,dist,A);if(!(A>.005))return;
    const X=extra||{},q=X.dune||[0,0,1,0];X.dune=[q[0],q[1],q[2],(1-sm(.02,.07,Math.hypot(nx,nz)/Math.max(ny,.2)))*(1-sm(3,11,y))];C.sandLook.soft(c,x,y,z,nx,ny,nz,dist,A,X);
  }
  function softSoil(c,x,y,z,nx,ny,nz,dist,A){
    const near=dist==null?1:1-sm(12,60,dist),g1=(S(0,x/7.3,z/7.3)-.5)*(dist==null?1:1-sm(25,130,dist)),cx=Math.max(c[0],c[1],c[2]),wt=sm(.74,.88,Math.min(c[0],c[1],c[2])/Math.max(cx,.001))*sm(.07,.18,cx),mic=mix(1+g1*.42+((S(2,x/1.9+.37,z/1.9+.37)-.5)*.55+(S(0,x/1.9+.37,z/1.9+.37)-.5)*.25)*near,1+g1*.10+(S(2,x/1.9+.37,z/1.9+.37)-.5)*.10*near,wt);
    c[0]*=mic;c[1]*=mic;c[2]*=mic;
    const m1r=S(0,x/57+.13,z/57+.13),m1b=S(2,x/57+.13,z/57+.13),mu=(x+z*.4)/211,mv=(z-x*.4)/211,m2r=S(0,mu,mv),bare=sm(.52,.74,m1r*.62+m2r*.38),wash=sm(.70,.98,S(1,mu,mv))*sm(.42,.66,m1r),wk=1+(m1b-.5)*.12+bare*.24-wash*.13,sn0=1+(m1r-.5)*.07;
    c[0]*=mix(mix(.86,1.14,m2r)*wk,sn0,wt);c[1]*=mix(mix(.94,1.05,m2r)*wk,sn0,wt);c[2]*=mix(mix(.90,.92,m2r)*wk,sn0,wt);if(C.snowLook&&wt>.01)C.snowLook.soft(c,x,y,z,nx,ny,nz,dist,wt);
    if(y<=2)return;
    const sl=1-Math.max(0,Math.min(1,ny)),ax=Math.abs(nx),az=Math.abs(nz),wx=sm(.35,.65,ax/(ax+az+1e-4)),t2=(q,f)=>wx<=0?S(q,x/f,y/f):wx>=1?S(q,z/f,y/f):mix(S(q,x/f,y/f),S(q,z/f,y/f),wx),t1=q=>mix(S(q,x/104,y*1.5/104),S(q,z/104,y*1.5/104),wx);
    const fz=dist>30?sm(30,150,dist):0,fr=dist==null?0:sm(150,650,dist),f2=dist==null?0:sm(350,1300,dist),a2r=mix(t2(0,23),.5,f2),a2g=mix(t2(1,23),.7,Math.max(fz,f2)),a2b=mix(t2(2,23),.5,Math.max(fz*.6,f2)),t3=q=>mix(S(q,x/330,y*.55/330),S(q,z/330,y*.55/330),wx),mass=t3(0),jt=mix(mix(S(1,x/47,y*.31/47),S(1,z/47,y*.31/47),wx),.75,fz*.6),a1r=mix(t1(0),mass,fr*.8),a1g=mix(t1(1),t3(1),fr*.8),a1b=mix(t1(2),t3(2),fr*.8),top=S(0,x/87,z/87),gu=mix(S(0,x/173,y*.20/173),S(0,z/173,y*.20/173),wx);
    const rk=sm(.03,.07,sl)*sm(.13,.31,sl+(top-.5)*.15+(a2r-.5)*.12)*sm(4,20,y+(top-.5)*16)*(1-A),bed=y+x*.21-z*.12+(a1r-.5)*11+(a2r-.5)*1.4;
    const band=S(0,.37+(x+z)*.0004,bed/71),seam=S(0,.71+(x-z)*.0009,bed/19),t=sm(.20,.80,band*.34+a1r*.24+mass*.42),br=sm(.62,.86,a1b*.4+band*.6)*.40,k=(.70+.55*a2b)*(1-.13*sm(.80,.99,jt)*sm(.35,.62,a1r))*(1-.12*sm(.90,.99,a2g)*(1-sm(.40,.62,a1b+a1r*.4-.2)))*mix(.88+.20*sm(.30,.55,seam),1.20,fr*.75);
    const north=sm(0,1,(-F.climate(x,z).s-1730+230*top)/590),line=mix(360,150,north)+(a1r-.5)*130+nz*40,lift=.21*sm(230,470,y),hold=1-sm(.20+lift,.40+lift,sl+(a2r-.5)*.20+(a1g-.6)*.10-(gu-.5)*.42*fr);
    const wood=woodOf(x,z,y,sl,north,m1r,m2r,a1r,a2r,gu)*(1-.7*wt*(1-.5*north))*(1-A)*mix(.40,.94,fr),wg=.72+.56*a2b,wn=north*.7;
    const ledge=sm(.42,.60,mass+(a1g-.6)*.2)*sm(.62,.78,mix(S(0,x/61,bed/16),S(0,z/61,bed/16),wx)+(a2b-.5)*.18)*(1-sm(.34,.50,sl))*(1-fr),high=sm(-50,70,y-line),sn=Math.max(high*hold,ledge*rk*Math.max(north*.92,high))*(1-A),w=.88+.18*a2b;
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
  const FOGC=()=>(THREE.ShaderChunk.fog_fragment||"").indexOf("vec3 cbzFogCol")>=0?"cbzFogCol":"fogColor";
  const AIR=4300,CLEAR=.92,BELT=1150,axis=(x,z)=>Math.max(Math.abs(z+2380+310*Math.sin(x/770)+180*Math.cos(x/350)),Math.abs(x+195)-1825),LIM={value:1400},SEEN={value:680};let clock=false;
  const axisGL=v=>`max(abs(${v}.z+2380.0+310.0*sin(${v}.x/770.0)+180.0*cos(${v}.x/350.0)),abs(${v}.x+195.0)-1825.0)`;                  // (axis, for the card)
  function range(){C.sandLook?.wind(C.scene&&C.scene.fog&&C.scene.fog.far);const V=C.sight&&C.sight();if(V){LIM.value=Math.max(1400,V.horizon+180);SEEN.value=V.far;}}
  /* AND THE DESERT'S IS DRY. One never saw two ridges behind each other there: the haze closes at 480 to 680 m on a phone, and they stand 520 apart.
     Its ground, dunes, flats and mesas alike, so that none of them stands alone in the white, has an air of its own (sand_look.js cbzAirMix):
     the third ridge pale, the fifth a breath. It ends where the land does, like the rest (LIM). The far houses and the asphalt have been out of the
     street's haze all along (terrain_overhaul.js terrainFogScale), they stand in this the better for it. */
  F.highAir=(m,own,key,seen,land)=>{
    if(!clock){clock=true;C.aerialHaze?.(new THREE.MeshBasicMaterial());C.onAlways?.(94.05,range);}          // (the first starts the tick that keeps the air's colour by the hour)
    m.userData.air=(y,d,x,z)=>{const off=sm(BELT-300,BELT,axis(x,z)),h=sm(8,90,off>0?mix(y,Math.min(y,8),off):y);return{clear:h*CLEAR,air:h*(1-Math.exp(-d/AIR)),gone:land?sm(LIM.value-450,LIM.value-50,d)*(1-sm(45,62,y)*(1-off))*off:0,out:seen?sm(.82,.98,d/SEEN.value):0};};m.userData._cbzHaze=true;
    m.onBeforeCompile=sh=>{
      const U=C.aerialHazeUniforms||{};sh.uniforms.uCbzHazeCol=U.uCbzHazeCol||{value:new THREE.Color(.22,.26,.33)};sh.uniforms.uCbzHazeSun=U.uCbzHazeSun||{value:new THREE.Vector3(0,.96,-.28)};
      if(sh.vertexShader.indexOf("#include <fog_vertex>")>=0&&sh.fragmentShader.indexOf("#include <tonemapping_fragment>")>=0&&sh.fragmentShader.indexOf("#include <fog_fragment>")>=0){
        sh.uniforms.uShift=C.worldShift||{value:new THREE.Vector3()};sh.vertexShader="varying vec2 vHighAir;\nuniform vec3 uShift;\n"+sh.vertexShader.replace("#include <fog_vertex>",`#include <fog_vertex>
{ float eyeY=-dot(viewMatrix[1].xyz,viewMatrix[3].xyz); vec3 aw=cameraPosition-uShift+mvPosition.xyz*mat3(viewMatrix);
  float ah=eyeY<-0.4?0.0:dot(mvPosition.xyz,viewMatrix[1].xyz)+eyeY; vHighAir=vec2(mix(ah,min(ah,8.0),smoothstep(${BELT-300}.0,${BELT}.0,${axisGL("aw")})),length(mvPosition.xyz)); }`);
        if(land)sh.uniforms.uLim=LIM;sh.uniforms.uSeen=SEEN;const dith=seen&&C.SIGHT_DITHER_GLSL;
        sh.fragmentShader="varying vec2 vHighAir;\nuniform vec3 uCbzHazeCol;\n"+(land?"uniform float uLim;\n":"")+(dith?"uniform float uSeen;\n"+dith+"\n":"")+sh.fragmentShader.replace("#include <clipping_planes_fragment>",dith?"#include <clipping_planes_fragment>\nif(cbzDither(gl_FragCoord.xy)<smoothstep(0.82,0.98,vHighAir.y/uSeen))discard;":"#include <clipping_planes_fragment>").replace("#include <tonemapping_fragment>",`float highAir=smoothstep(8.0,90.0,vHighAir.x);
gl_FragColor.rgb=mix(gl_FragColor.rgb,uCbzHazeCol,highAir*(1.0-exp(-vHighAir.y/${AIR}.0)));
#include <tonemapping_fragment>`).replace("#include <fog_fragment>",`vec3 highOwn=gl_FragColor.rgb;
#include <fog_fragment>
gl_FragColor.rgb=mix(gl_FragColor.rgb,highOwn,highAir*${CLEAR});`+(land?`
#ifdef USE_FOG
${C.sandLook?`if(cbzDry>0.002){ vec4 dryAir=cbzAirMix(vHighAir.y,cbzDry); gl_FragColor.rgb=mix(mix(highOwn,${FOGC()},dryAir.y),gl_FragColor.rgb,dryAir.x); }`:""}
float offBelt=smoothstep(${BELT-300}.0,${BELT}.0,${axisGL("vLandW")});
gl_FragColor.rgb=mix(gl_FragColor.rgb,${FOGC()},smoothstep(uLim-450.0,uLim-50.0,vHighAir.y)*mix(1.0-smoothstep(45.0,62.0,vLandW.y),1.0,offBelt)*offBelt);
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
gl_FragColor.rgb=mix(gl_FragColor.rgb,${FOGC()},smoothstep(uLim-450.0,uLim-50.0,vValley));
#endif`);
    };
    m.customProgramCacheKey=function(){return(key?key.call(this):"")+"|valley";};m.needsUpdate=true;return m;
  };
  /* Frontier's land material: the survey's point colours (linear), rock and snow
     over them per pixel. world.js paints its points without either (paint raw). */
  F.landSkin=(opts,seen,dune)=>{                                                          // (seen: it stands out of the land, and dissolves before the fog's end as a tree does)
    // (THE LAND IS WHAT EVERYTHING LIES ON: streets six centimetres over it, yards, the painted ground of a base four and a half.
    //  It is pushed back in depth as Gang City's is, city/continent.js, and whatever lies on it wins at any distance)
    const m=new THREE.MeshLambertMaterial(Object.assign({vertexColors:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:8},opts));
    // (dune: the mesh of the sand, world.js sandTile, tells of its brinks and of the land round it)
    if(dune)m.defines=Object.assign({},m.defines,{CBZ_DUNE:""});const look=C.sandLook&&C.sandLook.ready?C.sandLook:null,snow=C.snowLook;
    m.name="frontier-land";m.userData.soft=soft;(F.landMats||(F.landMats=[])).push(m);
    m.userData._cbzFogScaled=true;return F.highAir(m,sh=>{
      if(sh.vertexShader.indexOf("#include <project_vertex>")<0||sh.fragmentShader.indexOf("#include <color_fragment>")<0)return;
      if(look)Object.assign(sh.uniforms,look.uniforms);if(snow)Object.assign(sh.uniforms,snow.uniforms);
      sh.uniforms.uLandN={value:F.landNoise()};F.climU(sh);if(F.farRoadsU)Object.assign(sh.uniforms,F.farRoadsU());{const q=F.cliff;sh.uniforms.uCliff={value:new THREE.Vector3(q?q.x:0,q?q.z:0,q?q.reach:1)};sh.uniforms.uCliffC={value:q?new THREE.Vector3(...q.tint):new THREE.Vector3(1,1,1)};}
      sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 vLandW;\nvarying vec3 vLandN;\n#ifdef CBZ_DUNE\nattribute vec4 aDune;\nattribute vec4 aHor;\nvarying vec4 vDune;\nvarying vec4 vHor;\n#endif")
        .replace("#include <project_vertex>","#include <project_vertex>\n#ifdef CBZ_DUNE\nvDune=aDune;\nvHor=aHor;\n#endif\nvLandW=(modelMatrix*vec4(transformed,1.0)).xyz-uShift;\nvLandN=mat3(modelMatrix)*objectNormal;");
      sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>\n"+F.climGLSL+(F.farRoadsDecl||"")+"uniform vec3 uShift;\nuniform sampler2D uLandN;\nuniform vec3 uCliff;\nuniform vec3 uCliffC;\nuniform vec3 uCbzHazeSun;\nvarying vec3 vLandW;\nvarying vec3 vLandN;\n#ifdef CBZ_DUNE\nvarying vec4 vDune;\nvarying vec4 vHor;\n#endif\n"+(look?look.decl:"")+(snow?snow.decl:"")+"// (a side is looked at from the way it faces: both ways only in between)\nvec4 landTwo(vec2 a,vec2 b,float w){return w<0.02?texture2D(uLandN,a):w>0.98?texture2D(uLandN,b):mix(texture2D(uLandN,a),texture2D(uLandN,b),w);}")
        .replace("#include <color_fragment>",()=>"#include <color_fragment>"+LAND_GLSL)
        .replace("#include <normal_fragment_maps>","#include <normal_fragment_maps>\nnormal=normalize(normal+mat3(viewMatrix)*cbzDN);")
        // (the dune's own shadow is the sun's alone, the first of the lights: a lamp shines on it all the same)
        .replace("#include <lights_fragment_begin>",()=>dune&&look?THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );","getDirectionalLightInfo( directionalLight, directLight );\n#if UNROLLED_LOOP_INDEX == 0\ndirectLight.color*=cbzDuneShade(vHor.xy,vDune,inverseTransformDirection(directLight.direction,viewMatrix));\n#endif"):"#include <lights_fragment_begin>")
        .replace("#include <lights_fragment_end>",snow?"#include <lights_fragment_end>\n{ vec3 snowSp=vec3(0.0); cbzSnowLight(reflectedLight.directDiffuse,reflectedLight.indirectDiffuse,snowSp,vLandW,normalize(vLandN),distance(cameraPosition-uShift,vLandW),cbzSnowA); reflectedLight.directDiffuse+=snowSp; }":"#include <lights_fragment_end>");
    },"frontier-land-13"+(seen?"s":"")+(dune?"d":"")+(look?"|"+look.key:"")+(snow?"|"+snow.key:""),seen,true);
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
    for(const o of L){const g=o.m.geometry;if(!g.index)return null;const gk=Object.keys(g.attributes);if(gk.length!==keys.length||!keys.every(k=>g.attributes[k]&&g.attributes[k].itemSize===one.attributes[k].itemSize&&g.attributes[k].array.constructor===one.attributes[k].array.constructor))return null;totalV+=g.attributes.position.count;totalI+=g.index.array.length;}
    const g=new THREE.BufferGeometry(),I=new (totalV>65535?Uint32Array:Uint16Array)(totalI);
    for(const k of keys){const w=one.attributes[k].itemSize,A=new one.attributes[k].array.constructor(totalV*w);let off=0;for(const o of L){const arr=o.m.geometry.attributes[k].array;A.set(arr,off);off+=arr.length;}g.setAttribute(k,new THREE.BufferAttribute(A,w,one.attributes[k].normalized));}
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
  /* one family of asphalt: city/road_look.js says how light each is (a grey over the shared asphalt's own .067). Out here every one has
     had more sun: a town's street a little, the open road more, so that a highway and the street off it are near one tone. */
  const AGED={highway:1,street:1.12,country:1.1},tones={};
  const tone=kind=>{
    if(tones[kind])return tones[kind];let t=null;try{t=C.roadLook&&C.roadLook.asphalt(kind).tint;}catch(e){}
    const v=(typeof t==="number"?.067*(t>>8&255)/255:kind==="country"?.076:.066)*AGED[kind];return tones[kind]=[v*1.02,v,v*.96];
  };
  F.asphaltTone=tone;
  // (k: lighter or darker than that, as the eye sees it)
  const asphalt=(kind,k)=>{const h=tone(kind);for(let i=0;i<3;i++)o[i]=255*(1.055*Math.pow(h[i],1/2.4)-.055)*k;};
  /* asphalt cracks straight across the road, at its joints, never in curls; a repair is cut with a saw, so it has corners.
     across: [l, which half (-1, 1; 0 both), half its width]; boxes: [m, half its width, l, half its length] */
  const across=(m,l,L)=>{let t=0;for(const [y,h,w] of L){if(h&&m*h<-.4)continue;const d=Math.abs(l-y+(S(0,m/9+y,.21)-.5)*1.5+(S(2,m/3,y/7)-.5)*.16);if(d<w*2)t=Math.max(t,sm(w*2,w*.8,d));}return t;};
  const boxes=(m,l,L,g)=>{let t=0;for(const [x,w,y,d] of L)t=Math.max(t,sm(.05,-.05,Math.max(Math.abs(m-x)-w,Math.abs(l-y)-d)+(g-.5)*.10));return t;};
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
      const a=S(0,m/24+.3,l/LEN),b=S(0,m/8+.2,l*3/LEN),g=S(2,m/6,l*4/LEN),r=ruts(m,l,half),e=Math.abs(m)-half,p=S(0,m/13+.2,l*2/LEN),isl=half<4?0:.8*sm(.67,.71,p+(g-.5)*.14+(b-.5)*.10)*(1-sm(-.7,.0,e+(g-.5)*1.4));
      o[0]=mix(124,92,a);o[1]=mix(102,75,a);o[2]=mix(76,56,a);mul(o,.88+.24*g);
      lerp3(o,[60,50,41],sm(.48,.82,b)*.62);lerp3(o,[146,123,95],r*.5);
      if(isl>0){const c=S(1,m/2.6+S(2,m/2,l*12/LEN)*.05,l*9/LEN),k=(.86+.28*g)*(1-.45*sm(.955,.995,c));lerp3(o,[84*k,82*k,79*k],isl);mul(o,1-.25*isl*(1-sm(.70,.75,p)));}
      // (a track one car wide: what stands between the wheels is grass, grey with dust, in tufts)
      if(half<4)lerp3(o,[mix(112,86,g),mix(106,84,g),mix(70,52,g)],sm(.46,.16,Math.abs(m)+(b-.5)*.34)*sm(.34,.62,S(2,m/1.6,l*15/LEN)*.6+a*.4)*(1-isl)*.85);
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
        asphalt("street",mix(1.09,.91,a)*(.87+.26*g));
        lerp3(o,[46,46,47],boxes(m,l,hurt?[[half*.5,half*.34,4.1,1.6],[-half*.55,half*.3,9.6,2.4],[half*.2,.7,15.2,2.2],[-half*.3,half*.5,21,.8]]:[[half*.55,half*.33,7.3,2.1],[-half*.62,.45,17.2,3.6]],g)*.62);
        const c=Math.max(across(m,l,hurt?[[1.3,0,.02],[3.9,1,.014],[6.4,-1,.02],[7.7,0,.014],[12.1,1,.02],[13.4,-1,.014],[18.2,0,.024],[20.1,1,.014],[23,-1,.014]]:[[2.6,0,.018],[11.4,-1,.014],[14.1,1,.016],[21.7,0,.014]]),
          sm(.05,.02,Math.abs(m-half*.5+(S(0,.4,l*2/LEN)-.5)*.5))*sm(hurt?.3:.5,hurt?.4:.6,S(0,.21,l/LEN)));mul(o,1-(hurt?.6:.45)*c);
        lerp3(o,[40,39,38],sm(.6,.85,b)*(hurt?.5:.3));                                                 // (its lines: marksSteps)
        lerp3(o,[96,93,88],sm(-1.1,-.05,e)*(.25+.35*g));if(hurt){lerp3(o,[104,88,66],sm(.50,.74,S(0,m/9+.9,l*3/LEN))*.75);lerp3(o,[44,38,32],sm(.76,.80,S(0,m/7+.1,l*3/LEN))*.85);}
        const mx=Math.hypot(m-half*.45,(l%12)-6);if(mx<.42)mul(o,mx>.34?.55:.8);return 1;
      }
      if(e<.24){const v=mix(150,128,g)*(1-dirt*.6*b)*((l%1.2)<.035?.6:1);o[0]=v;o[1]=v*.985;o[2]=v*.95;if(hurt&&S(0,.7,l*5/LEN)>.62){o[0]=88;o[1]=76;o[2]=60;}return 1;}
      const sx=Math.abs(((e/1.35)%1)-.5)*2,sl=Math.abs(((l/1.5)%1)-.5)*2,j=Math.max(sm(.955,.99,sx),sm(.96,.99,sl)),h=S(2,Math.floor(e/1.35)*.31+(m>0?.5:0),Math.floor(l/1.5)*.173),v=mix(146,122,h)*(.88+.2*g);
      o[0]=v;o[1]=v*.982;o[2]=v*.945;lerp3(o,[84,80,73],sm(.5,.85,b)*(.5+dirt));lerp3(o,[66,64,60],j*.75);if(S(2,m/.9,l*27/LEN)>.80)mul(o,.72);if(hurt){lerp3(o,[96,86,62],sm(.52,.72,S(0,m/5+.3,l*5/LEN))*.8);mul(o,1-.4*sm(.93,.99,S(1,m/3,l*8/LEN)));}
      return 1-sm(2.35,3.0,e+(g-.5)*(hurt?1.2:.3));
    },
    slum(m,l,half){return PAINT.avenue(m,l,half,true);},
    // two lanes across open country: years of sun, squares cut out and filled darker, tar run into the cracks, the lanes worn smooth
    // where the wheels go, and an edge nobody built: it breaks off into the gravel beside it
    country(m,l,half){
      const a=S(0,m/24+.55,l/LEN),b=S(0,m/8+.35,l*3/LEN),g=S(2,m/6,l*4/LEN),f=S(2,m/2.2,l*11/LEN),e=Math.abs(m)-half;
      asphalt("country",mix(1.07,.94,a)*(.85+.17*g+.13*f));
      lerp3(o,[52,51,51],boxes(m,l,[[half*.5,half*.42,5.2,1.9],[-half*.46,half*.36,16.4,2.7]],g)*.72);
      const q=Math.abs(Math.abs(m)-half/2),w=sm(.44,.10,Math.abs(q-.82));mul(o,1-.11*w*(.6+.8*b));lerp3(o,[48,46,44],sm(.30,.0,q)*.22);
      const t=Math.max(across(m,l,[[2.1,0,.035],[10.3,1,.03],[13.2,0,.035],[21.6,-1,.03]]),sm(.06,.025,Math.abs(m-.34+(S(0,.13,l*2/LEN)-.5)*.7))*sm(.42,.55,S(0,.77,l/LEN)));lerp3(o,[30,29,29],t*.85);
      const k=e+(b-.5)*.40+(f-.5)*.5,r=sm(-.42,-.14,k);if(r>0){const v=.62+.42*g+.36*f;lerp3(o,[116*v,110*v,101*v],r);}
      return 1-sm(.55,1.5,e+(b-.5)*.6+(g-.5)*.7+(f-.5)*.4);
    },
    /* what lies ON a street, a picture six metres square in three strips: paint with its worn places, gravel the wheels have
       dragged, and plain asphalt for where one paving is laid out over the next. The colours are the points' own. */
    marks(m,l){
      const f=S(2,m/3,l/3),g=S(2,m/1.5+.3,l/1.5),b=S(0,m/3+.2,l/3);
      if(m<2){const v=244-26*f;o[0]=o[1]=o[2]=v;return .94-.62*sm(.60,.86,g*.55+b*.45)-.25*sm(.62,.8,f);}
      if(m<4){const v=.60+.44*g+.40*f;o[0]=122*v;o[1]=115*v;o[2]=105*v;return Math.min(1,sm(.36,.62,g*.55+f*.25+b*.20)*1.1);}
      o[0]=o[1]=o[2]=222+40*(g-.5)+34*(f-.5);return 1;
    },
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
    const flat=kind==="trodden"||kind==="gravel"||kind==="marl"||kind==="terrace"||kind==="slabs"||kind==="lawn"||kind==="marks"||(kind==="tarmac"&&half==null),q=PHONE()?2:1,w=(flat?256:512)/q,h=(flat?256:1024)/q,TW=flat?6:2*(half+edge(kind)),L=flat?6:LEN,d=new Uint8Array(w*h*4);
    for(let y=0;y<h;y++){if(y&&!(y&7)){yield;if(SKINS[key])return SKINS[key];}for(let x=0;x<w;x++){const k=(y*w+x)*4,al=PAINT[kind]((x+.5)/w*TW-(flat?0:TW/2),(y+.5)/h*L,half);d[k]=Math.max(0,Math.min(255,o[0]));d[k+1]=Math.max(0,Math.min(255,o[1]));d[k+2]=Math.max(0,Math.min(255,o[2]));d[k+3]=255*al;}}
    const m=new THREE.MeshLambertMaterial({map:dataTex(d,w,h,true),vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:kind==="marks"?-7:flat?-1:-2,polygonOffsetUnits:kind==="marks"?-14:flat?-2:-4});      // (marks: over a highway's deck and its paint, city/highways.js deckLayer)
    m.name="frontier-"+key;m._shared=true;return SKINS[key]=m;             // (shared: a town that is let go does not take the paint of the others with it)
  }
  function geo(pos,uv,al,idx,rgb){
    const g=new THREE.BufferGeometry(),n=pos.length/3,c=new Float32Array(n*4).fill(1),nr=new Float32Array(n*3);
    for(let i=0;i<n;i++){if(rgb){c[i*4]=rgb[i*3];c[i*4+1]=rgb[i*3+1];c[i*4+2]=rgb[i*3+2];}c[i*4+3]=al[i];nr[i*3+1]=1;}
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
  const LIFT=[[0,.062],[.36,.055],[.72,.034],[1,.012]],STREET=new Map(),SQ=16,sq=(i,j)=>(i+2048)*4096+j+2048;
  const rise=u=>{u=Math.min(1,Math.abs(u));const k=u<.36?0:u<.72?1:2,p=LIFT[k],q=LIFT[k+1];return p[1]+(q[1]-p[1])*(u-p[0])/(q[0]-p[0]);};
  // (an "avenue" laid over open land was a city street with granite kerbs and a pavement up the side of a mountain)
  const real=(lines,kind)=>kind==="avenue"&&lines.length&&lines.every(l=>l.land)?"country":kind;
  let _saX=NaN,_saZ=NaN,_saH=0;
  F.streetPlan=(lines,kind)=>{kind=real(lines,kind);_saX=NaN;F.laid?.(lines,kind);for(const l of lines){const W=l.half+edge(kind);for(let i=1;i<l.pts.length;i++){const [ax,az]=l.pts[i-1],[bx,bz]=l.pts[i],r=[ax,az,bx-ax,bz-az,(bx-ax)**2+(bz-az)**2||1,W,l.land?1:0];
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
  F.ribbon=(root,lines,kind,order)=>{
    kind=real(lines,kind);F.streetPlan(lines,kind);
    later("street "+kind,lines.flatMap(l=>l.pts),Math.max(0,...lines.map(l=>+l.half||0))+9,function*(){
      const E=lines.map(l=>Object.assign({},l,{kind})),J=yield* joints(E);yield* ribbonSteps(root,E,kind,order);yield* cornerSteps(root,E,J);yield* marksSteps(root,E,J);});
  };
  // a line with its lengths and the way it faces at every point
  const KERBED=/^(avenue|slum)$/,ASPH=/^(avenue|slum|setts|tarmac|country)$/,DECK=10.2;                 // (DECK: a highway's own half, two lanes each way and three metres beside them: city/highways.js)
  function frame(E){
    if(E.S)return E;let P=E.pts;
    // (over open land a point every metre and a half: the land bends where its survey does)
    if(E.land){const Q=[P[0]];for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/1.5));for(let k=1;k<=n;k++)Q.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n]);}P=Q;}
    const n=P.length,S=[0],M=[],B=[Infinity,-Infinity,Infinity,-Infinity];
    P.forEach((p,i)=>{const a=P[Math.max(0,i-1)],b=P[Math.min(n-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz)||1;M.push([-dz/L,dx/L]);if(i)S.push(S[i-1]+Math.hypot(p[0]-a[0],p[1]-a[1]));B[0]=Math.min(B[0],p[0]);B[1]=Math.max(B[1],p[0]);B[2]=Math.min(B[2],p[1]);B[3]=Math.max(B[3],p[1]);});
    E.P=P;E.S=S;E.M=M;E.B=B;E.tot=S[n-1];E.W=E.half+edge(E.kind);E.open=[];E.bare=[];E.flare=[];return E;
  }
  function at(E,s){
    const S=E.S;let a=0,b=S.length-1;s=Math.max(0,Math.min(E.tot,s));while(b-a>1){const m=a+b>>1;S[m]<=s?a=m:b=m;}
    const t=(s-S[a])/(S[b]-S[a]||1),x=mix(E.M[a][0],E.M[b][0],t),z=mix(E.M[a][1],E.M[b][1],t),l=Math.hypot(x,z)||1;return{x:mix(E.P[a][0],E.P[b][0],t),z:mix(E.P[a][1],E.P[b][1],t),nx:x/l,nz:z/l};
  }
  // where (x, z) lies by a line: s along it, d to its side (+ is the side its points' normals look to), past: how far beyond an end
  function by(E,x,z){
    let bd=Infinity,r=null;const P=E.P;for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i],dx=b[0]-a[0],dz=b[1]-a[1],L2=dx*dx+dz*dz||1,raw=((x-a[0])*dx+(z-a[1])*dz)/L2,t=raw<0?0:raw>1?1:raw,u=x-a[0]-dx*t,v=z-a[1]-dz*t,d=u*u+v*v;if(d<bd){bd=d;r=[i,t,dx,dz,u,v,raw];}}
    const L=Math.hypot(r[2],r[3])||1,nx=-r[3]/L,nz=r[2]/L,past=r[0]===1&&r[6]<0?-r[6]*L:r[0]===P.length-1&&r[6]>1?(r[6]-1)*L:0;
    return{s:E.S[r[0]-1]+r[1]*L,d:r[4]*nx+r[5]*nz,past,nx,nz};
  }
  /* WHERE THEY MEET. Each street was laid from end to end, kerb, pavement and line, straight over the mouth of whatever came
     into it. So: every place where one's middle runs over another's kerb is a mouth.
       { A, B, s, side, x, z, na, ta, tb, hb, sB, end }   B leaves A at (x, z) on A's edge, s along A; na, ta: out of A and along
                                                         it, tb: the way B goes; hb: half the opening; end: B begins there
     A highway is an A as well ({hw}): it is not laid here, and nothing of it is cut. It is told to E (frame): open (no pavement), bare (no
     line), flare (a track that fans out). */
  function* joints(E){
    const J=[];for(const q of E)frame(q);
    for(const A of E){yield;for(const B of E){
      if(A===B||A.B[0]-A.half>B.B[1]||A.B[1]+A.half<B.B[0]||A.B[2]-A.half>B.B[3]||A.B[3]+A.half<B.B[2])continue;
      const R=A.half+8;let was=null;
      for(let i=0;i<B.P.length;i++){
        const [x,z]=B.P[i],w=x<A.B[0]-R||x>A.B[1]+R||z<A.B[2]-R||z>A.B[3]+R?null:by(A,x,z),in1=w&&Math.abs(w.d)<A.half&&w.past<.6,q=was;was=w&&{w,in1};
        if(!q||!was||q.in1===in1)continue;
        const out=in1?q.w:w,inn=in1?w:q.w,d1=Math.abs(out.d);if(d1<A.half||out.past>3||d1<A.half+1&&(in1?i===1:i===B.P.length-1))continue;      // (one that ends at the far kerb does not go through it)
        const f=(A.half-Math.abs(inn.d))/(d1-Math.abs(inn.d)||1),k=in1?1-f:f,p=B.P[i-1],c=B.P[i],len=Math.hypot(c[0]-p[0],c[1]-p[1])||1,g=in1?-1:1,side=out.d<0?-1:1,X=mix(p[0],c[0],k),Z=mix(p[1],c[1],k),o=by(A,X,Z);
        const tb=[(c[0]-p[0])/len*g,(c[1]-p[1])/len*g],na=[o.nx*side,o.nz*side],sin=tb[0]*na[0]+tb[1]*na[1];if(sin<.35)continue;
        const sB=B.S[i-1]+len*k,near=A.half/sin+4,e=sB<near&&g>0?0:sB>B.tot-near&&g<0?1:-1,fan=!ASPH.test(B.kind)&&ASPH.test(A.kind)&&e>=0?2.2:0;
        J.push({A,B,s:o.s,side,x:X,z:Z,na,ta:[o.nz,-o.nx],tb,sin,hb:B.half+fan,sB,end:e,fan});
      }
    }}
    // ... and a highway: what begins under the edge of its deck
    const legs=F.roadLegs?F.roadLegs():[];
    for(const B of E)if(!B.head)for(const e of [0,1]){
      const p=B.P[e?B.P.length-1:0];let bd=DECK+1.4,L=null;
      for(const q of legs){const dx=q[2]-q[0],dz=q[3]-q[1],l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((p[0]-q[0])*dx+(p[1]-q[1])*dz)/l2)),d=Math.hypot(p[0]-q[0]-dx*t,p[1]-q[1]-dz*t);if(d<bd){bd=d;L=[q[0],q[1],dx/Math.sqrt(l2),dz/Math.sqrt(l2)];}}
      if(!L||F.places&&Math.abs(p[0]-F.places[0][1])<163&&Math.abs(p[1]-F.places[0][2])<111)continue;
      let s=0,g=0,c=null;const off=q=>(q.x-L[0])*-L[3]+(q.z-L[1])*L[2];for(;s<Math.min(30,B.tot);s+=.25){c=at(B,e?B.tot-s:s);g=off(c);if(Math.abs(g)>=DECK)break;}
      if(Math.abs(g)<DECK)continue;const u=at(B,e?B.tot-s-1.5:s+1.5),l=Math.hypot(u.x-c.x,u.z-c.z)||1,k=g<0?-1:1,na=[-L[3]*k,L[2]*k],tb=[(u.x-c.x)/l,(u.z-c.z)/l],sin=tb[0]*na[0]+tb[1]*na[1];if(sin<.35)continue;
      const fan=KERBED.test(B.kind)?0:3.4;J.push({A:null,hw:true,B,x:c.x,z:c.z,na,ta:[L[2],L[3]],tb,sin,hb:B.half+fan,sB:e?B.tot-s:s,end:e,fan});
    }
    for(const j of J){
      const {A,B}=j;if(j.fan)B.flare.push([j.sB,j.end?-1:1,j.fan]);
      if(j.hw){const r=j.sB+(j.end?-1:1)*(KERBED.test(B.kind)?6.2:4);B.bare.push(j.end?[r,B.tot]:[0,r]);continue;}
      const w=j.hb/j.sin,last=j.s<w+4||j.s>A.tot-w-4;j.w=w;A.open.push([j.side,j.s-w,j.s+w]);
      // who gives way: whoever ends there, or else the smaller street (at a corner nobody, and a turning place has no lines)
      j.stop=!A.head&&!B.head&&!(j.end>=0&&last)&&(j.end>=0||!last&&(A.main&&!B.main||!!A.main===!!B.main&&(A.half>B.half+.1||Math.abs(A.half-B.half)<=.1&&E.indexOf(A)>E.indexOf(B))));
      if(!ASPH.test(B.kind)||!ASPH.test(A.kind))continue;A.bare.push([j.s-w-.8,j.s+w+.8]);
      const r=j.stop?3.9:.6,d=j.sB,g=j.end>=0?(j.end?-1:1):0;
      if(g>0)B.bare.push([0,d+r]);else if(g<0)B.bare.push([d-r,B.tot]);else{const p=at(B,d+1),sg=(p.x-j.x)*j.tb[0]+(p.z-j.z)*j.tb[1]>0?1:-1;B.bare.push(sg>0?[d-1,d+r]:[d-r,d+1]);}
    }
    return J;
  }
  const inside=(L,s)=>L.some(q=>s>q[0]&&s<q[1]);
  function* ribbonSteps(root,lines,kind,order){
    const sizes=new Map();for(const l of lines){if(!l.kind)l.kind=kind;frame(l);const L=sizes.get(l.half);L?L.push(l):sizes.set(l.half,[l]);}
    for(const [half,L] of sizes){
      const pos=[],uv=[],al=[],idx=[],W=half+edge(kind),kb=half/W,cut=KERBED.test(kind),U=cut?[-1,-kb,-.36,0,.36,kb,1]:[-1,-.72,-.36,0,.36,.72,1],n=U.length;
      if(cut&&kb<.7){U.splice(1,0,-.72);U.push(.72);U.sort((a,b)=>a-b);}const N=U.length;
      for(const l of L){
        // (0: it ends where it ends. The points lie three metres apart, and an edge that was "a hand wide" was three metres of grass)
        const f0=l.fade0==null?2.5:l.fade0,f1=l.fade1==null?4:l.fade1,T=l.S.slice(),put=s=>{if(s>.05&&s<l.tot-.05)T.push(s);};if(f0)put(f0);if(f1)put(l.tot-f1);
        if(cut)for(const q of l.open){put(q[1]);put(q[2]);}T.sort((a,b)=>a-b);
        const R=T.filter((s,i)=>!i||i===T.length-1||s-T[i-1]>.04),at0=pos.length/3;
        for(let i=0;i<R.length;i++){
          const s=R[i],p=at(l,s),f=Math.max(0,Math.min(1,f0?s/f0:1,f1?(l.tot-s)/f1:1));let w=1;
          for(const [from,g,add] of l.flare){const t=1-Math.max(0,(s-from)*g)/9;if(t>0)w+=add/half*t*t;}
          // (where a track fans out it is wider than the street that answers underfoot: there it lies on what is walked)
          for(let j=0;j<N;j++){const u=U[j],x=p.x+p.nx*u*W*w,z=p.z+p.nz*u*W*w;pos.push(x,w>1?Math.max(F.height(x,z)+.01,F.streetAt(x,z)):rise(u)+(l.land?F.height(x,z)+.05:0),z);uv.push((u+1)/2,s/LEN);al.push(f);}
          if(i<R.length-1){const m=(s+R[i+1])/2;for(let j=0;j<N-1;j++){
            const u=(U[j]+U[j+1])/2;if(cut&&Math.abs(u)>kb&&l.open.some(q=>q[0]*u>0&&m>q[1]&&m<q[2]))continue;const q=at0+i*N+j;idx.push(q,q+1,q+N,q+1,q+N+1,q+N);}}
          if(!(i&127))yield;
        }
        // (a crest of the land between two points stood through the road)
        if(l.land)for(let i=at0;i+N<pos.length/3;i++)for(const k of (i-at0)%N<N-1?[i+N,i+1,i+N+1]:[i+N]){
          const m=F.height((pos[i*3]+pos[k*3])/2,(pos[i*3+2]+pos[k*3+2])/2)+.03-(pos[i*3+1]+pos[k*3+1])/2;if(m>0){pos[i*3+1]+=m;pos[k*3+1]+=m;}if(!(i&255))yield;}
      }
      const skin=yield* skinSteps(kind,half);add(root,geo(pos,uv,al,idx),skin,"street "+kind,order||1);yield;
    }
  }
  /* ROUND THE CORNER. In the angle between two kerbs lies asphalt, and kerb and pavement go round it on an arc. All of a town's of
     one kind in one mesh, out of the street's own picture: past its kerb the asphalt is that street's, mirrored. */
  function* cornerSteps(root,E,J){
    const by=new Map(),done=[];
    for(const j of J){
      const {A,B}=j,kind=j.hw?B.kind:A.kind;if(!KERBED.test(kind))continue;yield;
      for(const q of [-1,1]){
        const nb=[-j.tb[1]*q,j.tb[0]*q],dot=j.ta[0]*nb[0]+j.ta[1]*nb[1];if(Math.abs(dot)<.3)continue;
        const a=j.hb/dot,C0=[j.x+j.ta[0]*a,j.z+j.ta[1]*a],g=a<0?-1:1,ea=[j.ta[0]*g,j.ta[1]*g],cos=ea[0]*j.tb[0]+ea[1]*j.tb[1],th=Math.acos(Math.max(-.9,Math.min(.9,cos))),r=j.hw?5:KERBED.test(B.kind)?4:2.6,d=r/Math.tan(th/2);
        if(!j.hw&&!within(A,C0,ea,d))continue;
        if(done.some(p=>Math.hypot(p[0]-C0[0],p[1]-C0[1])<1.6))continue;done.push(C0);
        const bx=ea[0]+j.tb[0],bz=ea[1]+j.tb[1],bl=Math.hypot(bx,bz)||1,h=r/Math.sin(th/2),O=[C0[0]+bx/bl*h,C0[1]+bz/bl*h],P0=[C0[0]+ea[0]*d,C0[1]+ea[1]*d],P1=[C0[0]+j.tb[0]*d,C0[1]+j.tb[1]*d];
        const a0=Math.atan2(P0[1]-O[1],P0[0]-O[0]);let sw=Math.atan2(P1[1]-O[1],P1[0]-O[0])-a0;while(sw>Math.PI)sw-=6.28319;while(sw<-Math.PI)sw+=6.28319;
        const half=(E.find(e=>e.kind===kind)||B).half,W=half+edge(kind),n=8;let G=by.get(kind);if(!G)by.set(kind,G={half,pos:[],uv:[],al:[],idx:[]});const V=(x,z,m,s,f)=>{G.pos.push(x,Math.max(.008,F.streetAt(x,z)),z);G.uv.push((m+W)/(2*W),s/LEN);G.al.push(f);return G.pos.length/3-1;};
        const flat=(x,z)=>{const u=x-C0[0],v=z-C0[1];return V(x,z,half-.05-Math.min(half*.4,Math.max(0,u*j.na[0]+v*j.na[1])),(j.s||0)+a+u*j.ta[0]+v*j.ta[1],1);};
        // (a hand inside both kerbs: none of either is left standing in the mouth)
        const mid=flat(C0[0]-bx/bl*.3,C0[1]-bz/bl*.3);let was=null;const ES=[0,.24,Math.min(1.7,r*.6),Math.min(3.1,r-.08)];
        // (it goes on a step past either end, and is gone there, where nothing of its kind goes on)
        for(let i=-1;i<=n+1;i++){
          const t=Math.max(0,Math.min(n,i))/n,w=a0+sw*t,cx=Math.cos(w),cz=Math.sin(w),over=i<0?-1:i>n?1:0,k=over<0?j.hw?.9:0:over>0?KERBED.test(B.kind)?0:.9:0;if(over&&!k)continue;
          const px=over<0?ea[0]*k:over>0?j.tb[0]*k:0,pz=over<0?ea[1]*k:over>0?j.tb[1]*k:0,rim=over?null:flat(O[0]+cx*r,O[1]+cz*r),row=ES.map(e=>V(O[0]+cx*(r-e)+px,O[1]+cz*(r-e)+pz,half+e+.01,r*Math.abs(sw)*t+over*k,over?0:1));
          if(was){if(rim!=null&&was.rim!=null)G.idx.push(mid,was.rim,rim);for(let e=0;e<ES.length-1;e++){const p=was.row[e],c=row[e];G.idx.push(p,p+1,c,p+1,c+1,c);}}was={rim,row};
        }
      }
    }
    for(const [kind,G] of by){const skin=yield* skinSteps(kind,G.half);add(root,geo(G.pos,G.uv,G.al,G.idx),skin,"street corners",3);yield;}
  }
  // (a corner past the end of its street is nobody's)
  const within=(A,p,ea,d)=>by(A,p[0]+ea[0]*d,p[1]+ea[1]*d).past<.3&&by(A,p[0],p[1]).past<.3;
  /* WHAT LIES ON THE STREETS: the lines, in the one yellow and the one white of every road (city/road_look.js), a crossing where people cross, a
     bar where one gives way, the gravel a track leaves on the asphalt, and at a highway one paving running out over the other. */
  const lin=c=>c.map(v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);});
  function* marksSteps(root,E,J,walks,busy){
    const L=C.roadLook,Q=L&&L.paint||{},hex=(h,own)=>typeof h==="number"?[(h>>16&255)/255,(h>>8&255)/255,(h&255)/255]:own,YEL=hex(Q.yellow,lin([176,146,62])),WHI=hex(Q.white,lin([196,194,186])),LW=L&&L.line||.10,GAP=L&&L.gapDouble||.10,DASH=L&&L.dash||3,CYC=L&&L.cycle||12;
    const pos=[],uv=[],al=[],rgb=[],idx=[],V=(x,y,z,u,v,c,a)=>{pos.push(x,y,z);uv.push(u,v);rgb.push(c[0],c[1],c[2]);al.push(a);return pos.length/3-1;};let turn=0;
    const Y=(q,x,z,m)=>rise(m/q.W)+.004+(q.land?F.height(x,z)+.08:0);
    // a line w wide at m from the middle, from s0 to s1; on a straight only its ends and a point now and then
    const line=(q,m,w,s0,s1,c)=>{
      if(s1-s0<.2)return;const T=[s0];let last=s0,n0=at(q,s0);for(const s of q.S)if(s>s0+.1&&s<s1-.1){const p=at(q,s);if(q.land||s-last>18||p.nx*n0.nx+p.nz*n0.nz<.9994){T.push(s);last=s;n0=p;}}T.push(s1);const u=(.15+(turn++%5)*.32)/6;let was=-1;
      for(const s of T){const p=at(q,s),a=m-w/2,b=m+w/2,i=V(p.x+p.nx*a,Y(q,p.x+p.nx*a,p.z+p.nz*a,a),p.z+p.nz*a,u,s/6,c,1);V(p.x+p.nx*b,Y(q,p.x+p.nx*b,p.z+p.nz*b,b),p.z+p.nz*b,u+w/6,s/6,c,1);if(was>=0)idx.push(was,was+1,i,was+1,i+1,i);was=i;}
    };
    // a street from s0 to s1 without what is bare of it
    const parts=(q,s0,s1)=>{const out=[];let a=s0;for(const [x,y] of q.bare.slice().sort((a,b)=>a[0]-b[0])){if(x>a)out.push([a,Math.min(x,s1)]);a=Math.max(a,y);}if(a<s1)out.push([a,s1]);return out.filter(p=>p[1]-p[0]>1.5);};
    // a piece laid out in rows: [out along na, half its width, how solid], `strip` 1 gravel, 2 asphalt; its sides thin out
    // (it lies on what is walked there; at a highway it stays over the deck's edge, and runs down to the ground past it)
    const sheet=(j,rows,strip,c)=>{
      const most=Math.max(...rows.map(r=>r[1])),n=Math.max(2,Math.ceil(most)),K=n+3;
      rows.forEach(([t,h,a],i)=>{const g=t>0?j.tb:j.na,k=t>0?t/j.sin:t,x=j.x+g[0]*k,z=j.z+g[1]*k,o=pos.length/3;
        for(let e=0;e<K;e++){const u=e?Math.min(n,e-1)/n*2-1:-1,m=u*h+(e?e===K-1?.7:0:-.7),X=x+j.ta[0]*m,Z=z+j.ta[1]*m,f=e%2;V(X,Math.max(j.hw&&t<.6?.088:0,C.floorAt?C.floorAt(X,Z):F.streetAt(X,Z))+.012,Z,(strip*2+.08+f*1.84)/6,t/6+j.x*.13,c,e&&e<K-1?a:0);if(i&&e<K-1){const q=o+e,p=q-K;idx.push(p,p+1,q,p+1,q+1,q);}}});
    };
    // ---- crossings, first: the lines stop at them
    if(walks)for(const [a,b,kind] of walks.edges){
      if(kind!==1)continue;const [x0,z0]=walks.nodes[a],[x1,z1]=walks.nodes[b];
      for(const q of E){
        if(q.head||q.kind!=="avenue"||Math.max(x0,x1)<q.B[0]-9||Math.min(x0,x1)>q.B[1]+9||Math.max(z0,z1)<q.B[2]-9||Math.min(z0,z1)>q.B[3]+9)continue;
        const u=by(q,x0,z0),v=by(q,x1,z1);if(u.d*v.d>=0||Math.max(Math.abs(u.d),Math.abs(v.d))>q.half+9||Math.abs(u.s-v.s)>7||u.past||v.past)continue;
        const s=m=>u.s+(v.s-u.s)*(m-u.d)/(v.d-u.d),mid=s(0);if(q.open.some(o=>mid>o[1]-1&&mid<o[2]+1)||(q.cross||(q.cross=[])).some(c=>Math.abs(c-mid)<9))continue;
        if(!q.main&&!busy&&!q.bare.some(o=>mid>o[0]-2&&mid<o[1]+2))continue;
        q.cross.push(mid);const n=Math.floor((q.half-.3)/.9);for(let k=-n;k<=n;k++)line(q,k*.9,.42,s(k*.9)-1.2,s(k*.9)+1.2,WHI);
      }
      if(!(a&15))yield;
    }
    for(const q of E)for(const c of q.cross||[])q.bare.push([c-2.2,c+2.2]);
    // ---- the lines
    for(const q of E){
      yield;if(q.head)continue;
      if(q.kind==="avenue"&&q.half>4)for(const [a,b] of parts(q,.6,q.tot-.6))for(const e of [-1,1])line(q,e*(GAP+LW)/2,LW,a,b,YEL);
      if(q.kind!=="country"||q.half<3.5)continue;
      /* TWO LANES IN OPEN COUNTRY. One may pass where one sees far enough: not in a bend, not over a crest, not in sight of either.
         There the line is broken; for the rest it is double. White along both edges. */
      const shut=[],n=q.P.length,D=10;
      for(let i=0;i<n;i+=4){
        const a=Math.max(0,i-D),b=Math.min(n-1,i+D),c=q.M[a][0]*q.M[b][0]+q.M[a][1]*q.M[b][1],l=q.S[b]-q.S[a]||1,h=k=>F.height(q.P[k][0],q.P[k][1]),bend=Math.acos(Math.max(-1,Math.min(1,c)))/l,crest=q.land?(2*h(i)-h(a)-h(b))/(l*l/4):0;
        if(bend>1/330||crest>.0022)shut.push([q.S[i]-45,q.S[i]+45]);}
      shut.push([-1,45],[q.tot-45,q.tot+1]);shut.sort((a,b)=>a[0]-b[0]);const Z=[];for(const z of shut){const p=Z[Z.length-1];p&&z[0]-p[1]<70?p[1]=Math.max(p[1],z[1]):Z.push(z.slice());}
      const edgeAt=q.half-.38;
      for(const [a,b] of parts(q,.6,q.tot-.6)){
        for(const e of [-1,1])line(q,e*edgeAt,LW,a,b,WHI);
        for(const [u,v] of Z){const s0=Math.max(a,u),s1=Math.min(b,v);if(s1>s0)for(const e of [-1,1])line(q,e*(GAP+LW)/2,LW,s0,s1,YEL);}
        for(let s=Math.ceil(a/CYC)*CYC;s+DASH<b;s+=CYC)if(!inside(Z,s)&&!inside(Z,s+DASH))line(q,0,LW,s,s+DASH,YEL);
      }
    }
    // ---- where one gives way, and what lies in a mouth
    for(const j of J){
      yield;const {A,B}=j,paved=ASPH.test(B.kind);
      if((j.hw||j.stop)&&(B.kind==="avenue"||B.kind==="country"&&B.half>=3.5)&&!B.head){
        const d=j.hw?B.kind==="avenue"?6:3.8:3.6,p=at(B,j.sB+1),k=(p.x-j.x)*j.tb[0]+(p.z-j.z)*j.tb[1]>0?1:-1,s=j.sB+k*d,c=at(B,s),ex=j.tb[1],ez=-j.tb[0],e=c.nx*ex+c.nz*ez>0?1:-1;            // (ex, ez: on the right hand of whoever comes)
        if(s>1&&s<B.tot-1&&!(B.cross||[]).some(q=>Math.abs(q-s)<1.5)){const m0=.18,m1=B.half-(B.kind==="country"?.5:.3),u=(.2+turn++%4*.4)/6,I=[];for(const m of [m0,m1])for(const t of [-.2,.2]){const q=at(B,s+t),x=q.x+q.nx*m*e,z=q.z+q.nz*m*e;I.push(V(x,Y(B,x,z,m),z,u+(t+.2)/6,m/6,WHI,1));}idx.push(I[0],I[1],I[2],I[1],I[3],I[2]);}
      }
      if(j.end<0)continue;
      if(j.hw&&paved){const h=j.hb,w=KERBED.test(B.kind)?t=>h+5-Math.sqrt(Math.max(0,25-(5-t)*(5-t))):t=>h*(1-t*.05),c=tone(B.kind==="country"?"country":"street").map(v=>v/.73*1.08/*(the strip's own grey)*/);sheet(j,[[-1.8,w(0),0],[-.8,w(0),1],[.05,w(.05),1],[1,w(1),.95],[3,w(3),0]],2,c);}
      if(j.fan&&(j.hw||ASPH.test(A.kind))&&!paved){const deep=j.hw?1:Math.min(1,A.half/6),c=B.kind==="snow"?[1.5,1.56,1.62]:[1,1,1];sheet(j,[[3.4,B.half+j.fan*.4,0],[1.4,B.half+j.fan*.72,.75],[0,j.hb,.95],[-.7*deep,j.hb*.93,.88],[-1.5*deep,B.half+j.fan*.45,.68],[-2.8*deep,B.half+j.fan*.15,.42],[-5.6*deep,B.half*.9,0]],1,c);}
    }
    if(!idx.length)return;const skin=yield* skinSteps("marks");add(root,geo(pos,uv,al,idx,rgb),skin,"street marks",4);yield;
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
          [-1,-.55,0,.55,1].forEach((u,j)=>{const w=p.crisp?(p.halves?p.halves[i]:p.half):p.half*(1+(S(0,q[0]/11+j*.2,q[1]/11)-.5)*.5),x=q[0]+nx*u*w,z=q[1]+nz*u*w;pos.push(x,Math.max(0,F.height(x,z))+.008+(1-Math.abs(u))*.004,z);uv.push(x/6,z/6);al.push(p.crisp?1:Math.abs(u)===1?0:u===0?.95:.6);if(i<n-1&&j<4){const k=at0+i*5+j;idx.push(k,k+1,k+5,k+1,k+6,k+5);}});});
        continue;
      }
      // Only the outer strips change colour. Avoid tessellating the
      // unbroken flat centre under a whole building.
      const nx=p.court?4:Math.max(4,Math.round(p.w/2.4)),nz=p.court?4:Math.max(4,Math.round(p.d/2.4));
      for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
        const rim=Math.min(i,j,nx-i,nz-j),
          x0=p.x+(p.court?courtOffset(i,p.w):p.w*(i/nx-.5)),z0=p.z+(p.court?courtOffset(j,p.d):p.d*(j/nz-.5)),k=rim===0?(p.court?.28:1):0,x=x0+(S(0,x0/17,z0/17)-.5)*2.2*k,z=z0+(S(0,z0/17+.5,x0/17)-.5)*2.2*k;
        pos.push(x,Math.max(0,F.height(x,z))+.006,z);uv.push(x/6,z/6);al.push(rim===0?0:rim===1?.55+.45*S(0,x/9,z/9):1);if(i<nx&&j<nz){const q=at0+j*(nx+1)+i;idx.push(q,q+1,q+nx+1,q+1,q+nx+2,q+nx+1);}
      }
    }
    if(!idx.length)return;yield;const skin=yield* skinSteps(kind);add(root,geo(pos,uv,al,idx),skin,"ground "+kind,0);yield;
  }
  F.layGround={all,ribbon:ribbonSteps,patch:patchSteps,joints,corners:cornerSteps,marks:marksSteps};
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
  /* WHERE A STREET ENDS. At a highway it runs on under the edge of the deck, at another street to its middle (a track too: it thinned
     out into grass a car's length before the road it belonged to); at the old middle of Juniper it stops; in the open it has a turning place: a piece of the same street across its end, kerb and pavement round it, as far
     out as there is room between the houses, and a strip of slabs at either end of that. No room: a strip across the end itself.
     -> { lanes: [{ l, pts, f }] the street (f: how it thins out at either end, if that is not as usual) as it is drawn, heads: [{ pts, half, l }], strips: [{ path, half }] }                    */
  const PAVED=/^(avenue|slum|setts|tarmac)$/;
  F.streetHeads=lay=>{
    if(lay.heads)return lay.heads;const out=lay.heads={lanes:[],heads:[],strips:[]},st=(lay.def.surface||{}).street||"dirt",all=lay.lots.concat(lay.dead||[]),hyp=Math.hypot;
    const seg=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return hyp(x-a[0]-dx*t,z-a[1]-dz*t);};
    const bare=(x,z,r,own)=>all.every(l=>Math.abs(l.cx-x)>l.w/2+r||Math.abs(l.cz-z)>l.d/2+r)&&lay.lanes.every(q=>q===own||q.pts.every((p,k)=>!k||seg(x,z,q.pts[k-1],p)>q.half+2.6+r))&&F.routes.every(([a,b,u,v])=>seg(x,z,[a,b],[u,v])>14+r)&&F.coast(x,z)>4+r&&!(F.reservedAt&&F.reservedAt(x,z,r))&&Object.values(F.government||{}).every(q=>Math.abs(q[0]-x)>172+r||Math.abs(q[1]-z)>187+r)&&F.height(x,z)<.2
      &&(F.motels||[]).concat(F.crewLots||[]).every(m=>Math.abs(m.x-x)>16+r||Math.abs(m.z-z)>16+r)&&Object.keys(F.MARKS||{}).every(k=>!lay.def[k]||hyp(F.places[lay.id][1]+lay.def[k].x-x,F.places[lay.id][2]+lay.def[k].z-z)>F.MARKS[k]+r);
    for(const l of lay.lanes){
      let pts=l.pts;const f=[null,null],kind=l.main?st:l.surf||st,paved=PAVED.test(kind);
      for(const e of [0,1]){
        const n=pts.length,E=e?pts[n-1]:pts[0],B=e?pts[Math.max(0,n-3)]:pts[Math.min(n-1,2)],L=hyp(E[0]-B[0],E[1]-B[1])||1,dx=(E[0]-B[0])/L,dz=(E[1]-B[1])/L,add=q=>{pts=e?pts.concat([q]):[q].concat(pts);};
        const road=F.routes.map(([a,b,u,v])=>seg(E[0],E[1],[a,b],[u,v])).reduce((a,b)=>Math.min(a,b),1e9);if(road<16.5){if(road>10.1)add([E[0]+dx*(road-10),E[1]+dz*(road-10)]);f[e]=0;continue;}
        // (two that end in one point are a corner: each runs on over the other's half, and a flag closes the pavement round it)
        const turn=lay.lanes.map(q=>q===l?null:[0,q.pts.length-1].map(k=>hyp(q.pts[k][0]-E[0],q.pts[k][1]-E[1])<1.5?{q,k}:null).find(Boolean)).filter(Boolean);
        if(turn.length>1){f[e]=0;continue;}                                                 // (three that meet: it is a street the third runs into)
        if(turn.length){const {q,k}=turn[0],o=q.pts[k?k-2:2]||q.pts[k?k-1:1],m=hyp(E[0]-o[0],E[1]-o[1])||1,ux=(E[0]-o[0])/m,uz=(E[1]-o[1])/m;if(Math.abs(ux*dx+uz*dz)>=.8){const k2=q.main?st:q.surf||st;if(k2!==kind&&PAVED.test(k2)!==paved){if(paved)f[e]=7;else{for(const d of [3.5,7])add([E[0]+dx*d,E[1]+dz*d]);f[e]=0;}}else f[e]=0;}      // (the asphalt gives out over the track that goes on from it)
          else if(!paved)f[e]=0;else{add([E[0]+dx*q.half,E[1]+dz*q.half]);const at=(a,b)=>[E[0]+dx*a+ux*b,E[1]+dz*a+uz*b],f=l.half+1.25;out.strips.push({path:[at(q.half,f),at(q.half+1.25,f),at(q.half+2.5,f)],half:1.25,crisp:true});}continue;}
        if(lay.id===0&&Math.abs(E[0])<168&&Math.abs(E[1]+700)<114){f[e]=0;continue;}
        let into=null;for(const q of lay.lanes)if(q!==l)q.pts.forEach((p,k)=>{if(!k)return;const d=seg(E[0],E[1],q.pts[k-1],p);if(d<q.half+2&&(!into||d<into.d))into={d,a:q.pts[k-1],b:p};});
        if(into){f[e]=0;if(into.d>.6){const {a,b}=into,u=b[0]-a[0],v=b[1]-a[1],t=Math.max(0,Math.min(1,((E[0]-a[0])*u+(E[1]-a[1])*v)/(u*u+v*v||1)));add([a[0]+u*t,a[1]+v*t]);}continue;}
        if(!paved)continue;
        const h=l.half,nx=-dz,nz=dx,arm=h+6.5,at=(u,v)=>[E[0]+dx*u+nx*v,E[1]+dz*u+nz*v];let s=-1;
        for(let k=0;k<=24&&s<0;k+=1.5){let ok=true;for(let u=k-.5;u<=k+2*h+3.2&&ok;u+=1.8)for(let v=-arm-1.8;v<=arm+1.8&&ok;v+=1.8){const q=at(u,v);ok=bare(q[0],q[1],.6,l);}if(ok)s=k;}
        if(s<0){out.strips.push({path:[at(.7,-h-2.4),at(.7,0),at(.7,h+2.4)],half:.75,crisp:true});continue;}
        for(let u=3;u<s+h;u+=3)add(at(u,0));add(at(s+h,0));const P=[];for(let k=0;k<=6;k++)P.push(at(s+h,-arm+2*arm*k/6));out.heads.push({pts:P,half:h,l});
        for(const v of [-1,1])out.strips.push({path:[at(s-2.4,v*(arm+.7)),at(s+h,v*(arm+.7)),at(s+2*h+2.4,v*(arm+.7))],half:.75,crisp:true});
      }
      out.lanes.push({l,pts,f});
    }
    for(const q of out.heads)F.streetPlan([q],q.l.main?st:q.l.surf||st);
    // (what a street was drawn on by, past its own ends, is street underfoot as well)
    for(const {l,pts} of out.lanes){const a=pts.indexOf(l.pts[0]),b=pts.indexOf(l.pts[l.pts.length-1]);for(const p of [pts.slice(0,a+1),pts.slice(b)])if(p.length>1)F.streetPlan([{pts:p,half:l.half}],l.main?st:l.surf||st);}
    return out;
  };
  F.townGroundSteps=function*(root,lay){const {ribbon,patch,joints,corners,marks}=F.layGround;
    const D=lay.def,surf=D.surface||{street:"dirt",yard:"gravel"};
    // side streets first, the main one over their mouths
    // (a lane runs out into the grass over some metres; asphalt between kerbs has an end: streetHeads)
    const kind=l=>l.main?surf.street:l.surf||surf.street,X=F.streetHeads(lay),by=new Map(),first=[],last=[];
    for(const q of X.heads)first.push({pts:q.pts,half:q.half,kind:kind(q.l),head:true,fade0:0,fade1:0});
    for(const q of X.lanes){const k=kind(q.l),was=PAVED.test(k)?[0,0]:q.l.main?[2,9]:[.5,7],f=q.f||[];(q.l.main?last:first).push({pts:q.pts,half:q.half||q.l.half,kind:k,main:!!q.l.main,fade0:f[0]==null?was[0]:f[0],fade1:f[1]==null?was[1]:f[1]});}
    const E=first.concat(last),J=yield* joints(E);
    for(const q of first){const L=by.get(q.kind);L?L.push(q):by.set(q.kind,[q]);}
    for(const [k,L] of by)yield* ribbon(root,L,k,1);
    if(last.length)yield* ribbon(root,last,surf.street,2);
    yield* corners(root,E,J);
    // (a crossing is painted where people cross, town_walks.js, and nowhere else)
    let W=null;if(F.walks&&E.some(q=>q.kind==="avenue")){yield;W=F.walks(lay.id);yield;}
    yield* marks(root,E,J,W,/city|port|beach/.test(D.biome));
    if(X.strips.length)yield* patch(root,X.strips,"slabs");
    const {yards,list}=yardsOf(lay);
    for(const k in yards)yield* patch(root,yards[k],k);
    yield* patch(root,list,surf.yard);
  };
})(window.CBZ);

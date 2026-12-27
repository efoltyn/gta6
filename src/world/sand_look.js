(function(C){"use strict";const WIND=C.dunes&&C.dunes.WIND||{x:.9397,z:.342},PALE=[.48,.319,.18],RED=[.42,.243,.118],GRAVEL=[.345,.268,.186],{floor,sqrt,imul,min,max,abs,exp,cos,PI}=Math,sm=(a,b,v)=>(v=(v-a)/(b-a),v=v<0?0:v>1?1:v,v*v*(3-2*v)),mix=(a,b,t)=>a+(b-a)*t;let BYTES=null,TEX=null;function bytes(){if(BYTES)return BYTES;const h1=(i,s)=>{let h=imul(i|0,374761393)^imul(s|0,668265263);return h=imul(h^h>>>13,1274126177),((h^h>>>16)>>>0)/4294967296};let a=new Float32Array(256*256),b=new Float32Array(256*256);for(let i=0;i<256*256;i++)a[i]=h1(i,71)-.5;const kern=(r,f)=>{const K=new Float32Array(2*r+1);for(let i=-r;i<=r;i++)K[i+r]=f(i);return K},U=kern(14,i=>cos(2*PI*i/6.4)*exp(-i*i/72)),V=kern(13,i=>exp(-i*i/72)),line=new Float32Array(320),pass=(src,dst,K,sx,sy)=>{const r=K.length>>1;for(let j=0;j<256;j++){for(let i=-r;i<256+r;i++)line[i+r]=src[j*sy+(i+256&255)*sx];for(let i=0;i<256;i++){let t=0;for(let k=0;k<=2*r;k++)t+=line[i+k]*K[k];dst[j*sy+i*sx]=t}}};for(let q=0;q<3;q++){pass(a,b,U,1,256),pass(b,a,V,256,1);let e=0;for(let i=0;i<256*256;i++)e+=a[i]*a[i];e=1/sqrt(e/(256*256));for(let i=0;i<256*256;i++)a[i]=Math.tanh(a[i]*e*1.1)}const at=(x,y)=>a[(y&255)*256+(x&255)],vn=(x,y,p,s)=>{x=x/256*p,y=y/256*p;const i=floor(x),j=floor(y),f=x-i,g=y-j,u=f*f*(3-2*f),v=g*g*(3-2*g),h=(m,n)=>h1(n%p*911+m%p,s);return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v)};BYTES=new Uint8Array(256*256*4);for(let y=0;y<256;y++)for(let x=0;x<256;x++){const k=(y*256+x)*4,h=at(x,y),dx=(at(x+1,y)-at(x-1,y))*.5,dy=(at(x,y+1)-at(x,y-1))*.5,gx=dx*(dx<0?1.25:.85);BYTES[k]=max(0,min(255,127.5+127.5*gx)),BYTES[k+1]=max(0,min(255,127.5+127.5*dy)),BYTES[k+2]=255*sm(.16,.84,.5*vn(x,y,5,3)+.27*vn(x,y,11,4)+.15*vn(x,y,23,5)+.08*vn(x,y,47,6)),BYTES[k+3]=255*(.7*h1(k,9)+.3*(.5+.5*h))}return BYTES}function tex(){if(TEX)return TEX;const t=new THREE.DataTexture(bytes(),256,256,THREE.RGBAFormat,THREE.UnsignedByteType);return t.wrapS=t.wrapT=THREE.RepeatWrapping,t.magFilter=THREE.LinearFilter,t.minFilter=THREE.LinearMipmapLinearFilter,t.generateMipmaps=!0,t.anisotropy=C.deviceClass==="phone"?4:8,t.name="sand",t.needsUpdate=!0,!C.keepTextures&&C.deviceClass==="phone"&&C.freeDataAfterUpload&&C.freeDataAfterUpload(t),TEX=t}const v3=c=>"vec3("+c.map(v=>v.toFixed(3)).join(",")+")",W2="vec2("+WIND.x.toFixed(4)+","+WIND.z.toFixed(4)+")",X2="vec2("+(-WIND.z).toFixed(4)+","+WIND.x.toFixed(4)+")",decl=`
uniform sampler2D uSandT;
uniform vec2 uSandAir;
/* alb: linear albedo; dN: added to the world normal; wn: that normal, one long; eye: metres to the lens; amount: how much of it is sand
   level: how flat and low it lies, 0..1: there the wind leaves gravel */
void cbzSand( inout vec3 alb, inout vec3 dN, vec3 wp, vec3 wn, float eye, float amount, float level ) {
  vec3 n = wn;
  float slip = smoothstep( 0.100, 0.140, 1.0 - n.y ), broad = texture2D( uSandT, wp.xz / 710.0 ).b, mid = texture2D( uSandT, wp.zx / 83.0 + 0.2 ).b - 0.5;
  float stony = level * smoothstep( 0.52, 0.58, broad + mid * 0.16 );                       // (the sand lies over its rim in tongues)
  float pale = clamp( smoothstep( 0.30, 0.78, broad + ( wp.y - 13.0 ) * 0.010 ) + slip * 0.20, 0.0, 1.0 );
  vec3 c = mix( mix( ${v3(RED)}, ${v3(PALE)}, pale ), ${v3(GRAVEL)}, stony * 0.85 ) * ( 1.0 + mid * mix( 0.07, 0.22, stony ) );
  vec2 g = vec2( 0.0 );
  if ( eye < 95.0 ) {
    if ( slip > 0.5 ) {
      // where it slid: tongues down the slope, a step wide
      vec2 dn = n.xz / max( length( n.xz ), 0.01 ), ac = vec2( -dn.y, dn.x );
      vec4 t = texture2D( uSandT, vec2( dot( wp.xz, ${X2} ) / 31.0, wp.y / 44.0 ) );     // (across the wind, and not across this pixel's own slope: three kilometres out a hair's turn of that is a step)
      float k = ( slip - 0.5 ) * 2.0 * ( 1.0 - smoothstep( 40.0, 95.0, eye ) );
      g = ac * ( t.r - 0.5 ) * 0.30 * t.b * k; c *= 1.0 + ( t.r - 0.5 ) * 0.10 * t.b * k;
    } else {
      float k = ( 1.0 - 2.0 * slip ) * ( 1.0 - 0.9 * stony ); vec2 q = vec2( dot( wp.xz, ${W2} ) + broad * 26.0, dot( wp.xz, ${X2} ) );
      vec4 a = texture2D( uSandT, vec2( q.x + q.y * 0.07, q.y ) / 15.7 + 0.37 ); c *= 1.0 + ( a.b - 0.5 ) * 0.30 * stony * ( 1.0 - smoothstep( 45.0, 95.0, eye ) ); vec2 r = ( a.rg - 0.5 ) * 0.20 * ( 1.0 - smoothstep( 45.0, 95.0, eye ) );
      if ( eye < 40.0 ) { vec4 b = texture2D( uSandT, q / ${4.8.toFixed(1)} ); float rk = ( 0.55 + 0.45 * a.b ) * ( 1.0 - smoothstep( 14.0, 40.0, eye ) ); r += ( b.rg - 0.5 ) * 0.38 * rk;
        c *= 1.0 + ( b.r - 0.5 ) * 0.17 * rk * k;      // (coarse pale grain on the ripple's back, fine dark dust in its lee: seen without a sun too)
        c *= 1.0 + ( b.a - 0.5 ) * mix( 0.16, 0.7, stony ) * ( 1.0 - smoothstep( 3.0, 12.0, eye ) ); }
      g = ( ${W2} * r.x + ${X2} * r.y ) * k;
    }
  }
  alb = mix( alb, c, amount ); dN -= vec3( g.x, 0.0, g.y ) * amount;
}
// the sun over the edge of the land: hor, its height to the east and to the west (tangent); L, where the light comes from
float cbzDuneShade( vec2 hor, vec3 L ) {
  float t = L.y / max( length( L.xz ), 0.001 ); return smoothstep( -0.035, 0.03, t - ( L.x > 0.0 ? hor.x : hor.y ) );
}
/* THE AIR OVER THE DESERT is dry. The street's haze closes at some five hundred metres, and the ridges stand further apart than that:
   one never saw two behind each other. x: how much of that haze is left there; y: the desert's own, pale by the kilometre. */
vec4 cbzAirMix( float eye, float amount ) { return vec4( 1.0 - amount * uSandAir.y, 1.0 - exp( -pow( eye / uSandAir.x, 1.6 ) ), 0.0, 0.0 ); }
`;function S(c,u,v){const B=BYTES||bytes();u=(u-floor(u))*256-.5,v=(v-floor(v))*256-.5;const i=floor(u),j=floor(v),a=u-i,b=v-j,p=(x,y)=>B[((y&255)*256+(x&255))*4+c];return mix(mix(p(i,j),p(i+1,j),a),mix(p(i,j+1),p(i+1,j+1),a),b)/255}function soft(c,x,y,z,nx,ny,nz,dist,amount,extra){const E=extra||{},eye=dist??5,n=[nx,ny,nz],slip=sm(.1,.14,1-n[1]),broad=S(2,x/710,z/710),mid=S(2,z/83+.2,x/83+.2)-.5,stony=(E.level||0)*sm(.52,.58,broad+mid*.16),pale=max(0,min(1,sm(.3,.78,broad+(y-13)*.01)+slip*.2));let g=[0,0],m=1+mid*mix(.07,.22,stony);const mip=w=>1-sm(.25,.9,(E.foot||eye/500)/w);if(eye<95)if(slip>.5){const l=max(Math.hypot(n[0],n[2]),.01),ax=-n[2]/l,az=n[0]/l,t=S(0,(z*WIND.x-x*WIND.z)/31,y/44)-.5,k=(slip-.5)*2*(1-sm(40,95,eye))*mip(.8)*S(2,(z*WIND.x-x*WIND.z)/31,y/44);g=[ax*t*.3*k,az*t*.3*k],m+=t*.1*k}else{const k=(1-2*slip)*(1-.9*stony),p=x*WIND.x+z*WIND.z+broad*26,q=-x*WIND.z+z*WIND.x,u=(p+q*.07)/15.7+.37,v=q/15.7+.37,f=.2*(1-sm(45,95,eye))*mip(.39);m+=(S(2,u,v)-.5)*.3*stony*(1-sm(45,95,eye));let r0=(S(0,u,v)-.5)*f,r1=(S(1,u,v)-.5)*f;if(eye<40){const f2=.38*(.55+.45*S(2,u,v))*(1-sm(14,40,eye))*mip(.12),w0=S(0,p/4.8,q/4.8)-.5;r0+=w0*f2,m+=w0*f2*.45*k,r1+=(S(1,p/4.8,q/4.8)-.5)*f2,m+=(S(3,p/4.8,q/4.8)-.5)*mix(.16,.7,stony)*(1-sm(3,12,eye))*mip(.03)}g=[(WIND.x*r0-WIND.z*r1)*k,(WIND.z*r0+WIND.x*r1)*k]}for(let i=0;i<3;i++)c[i]=mix(c[i],mix(mix(RED[i],PALE[i],pale),GRAVEL[i],stony*.85)*m,amount);return E.dN&&(E.dN[0]-=g[0]*amount,E.dN[2]-=g[1]*amount),c}const uniforms={uSandT:{value:null},uSandAir:{value:{x:1100,y:1}}};function dress(m,o){C.sandLook.ready,m.onBeforeCompile=sh=>{if(sh.vertexShader.indexOf("#include <project_vertex>")<0||sh.fragmentShader.indexOf("#include <color_fragment>")<0)return;Object.assign(sh.uniforms,uniforms);const vary=`varying vec3 vSandP;
varying vec3 vSandN;
varying float vSandD;
`+(o.hor?`varying vec2 vHor;
`:"")+(o.weight?`varying float vSandW;
`:"");sh.vertexShader=vary+(o.hor?`attribute vec4 aHor;
`:"")+(o.weight?`attribute vec4 aSand;
`:"")+sh.vertexShader.replace("#include <project_vertex>",`#include <project_vertex>
vSandP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vSandN = mat3( modelMatrix ) * objectNormal; vSandD = length( mvPosition.xyz );`+(o.hor?" vHor = aHor.xy;":"")+(o.weight?" vSandW = aSand.x;":"")),sh.fragmentShader=sh.fragmentShader.replace("#include <common>",`#include <common>
`+vary+decl).replace("#include <color_fragment>",`#include <color_fragment>
vec3 cbzDN = vec3( 0.0 );
{ vec3 sn = normalize( vSandN ); cbzSand( diffuseColor.rgb, cbzDN, vSandP, sn, vSandD, `+(o.weight?"vSandW":"1.0")+", ( 1.0 - smoothstep( 0.03, 0.13, length( sn.xz ) / max( sn.y, 0.2 ) ) ) * ( 1.0 - smoothstep( 3.0, 11.0, vSandP.y ) ) ); }").replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
normal = normalize( normal + mat3( viewMatrix ) * cbzDN );`),o.come&&(sh.uniforms.uCome=o.come,sh.fragmentShader=`uniform float uCome;
`+C.SIGHT_DITHER_GLSL+sh.fragmentShader.replace("#include <clipping_planes_fragment>",`#include <clipping_planes_fragment>
if ( cbzDither( gl_FragCoord.xy ) >= uCome ) discard;`)),o.hor&&(sh.fragmentShader=shaded(sh.fragmentShader,"vHor"))};const key="cbzSandSkin|"+C.sandLook.key+(o.hor?"h":"")+(o.weight?"w":"")+(o.come?"c":"");return m.customProgramCacheKey=()=>key,m}const shaded=(fs,hor)=>fs.replace("#include <lights_fragment_begin>",()=>THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );",`getDirectionalLightInfo( directionalLight, directLight );
#if UNROLLED_LOOP_INDEX == 0
directLight.color *= cbzDuneShade( `+hor+`.xy, inverseTransformDirection( directLight.direction, viewMatrix ) );
#endif`));C.sandLook={key:"sand2",decl,soft,bytes,dress,shaded,WIND,colours:{PALE,RED,GRAVEL},uniforms,get ready(){return uniforms.uSandT.value=tex(),!0},wind(fogFar){const u=uniforms.uSandAir.value;u.x=max(1100,1.6*(fogFar||0)),u.y=sm(230,420,fogFar||680)},shade:(hor,L)=>sm(-.035,.03,L[1]/max(Math.hypot(L[0],L[2]),.001)-(L[0]>0?hor[0]:hor[1])),air:eye=>1-exp(-Math.pow(eye/uniforms.uSandAir.value.x,1.6))}})(window.CBZ||(window.CBZ={}));

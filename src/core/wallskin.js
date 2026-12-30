(function(){"use strict";const CBZ=window.CBZ=window.CBZ||{},THREE=window.THREE;if(!THREE||!THREE.MeshLambertMaterial||(CBZ.CONFIG&&CBZ.CONFIG.WALL_SKIN==null&&(CBZ.CONFIG.WALL_SKIN=!0),CBZ.CONFIG&&CBZ.CONFIG.WALL_SKIN===!1))return;const LIT=8,NIGHT={value:0},WET={value:0};CBZ.onAlways?.(92.1,()=>{WET.value=CBZ.weather?.wetness||0});const KIND={none:0,brick:1,ashlar:2,concrete:3,pier:4,band:5,metal:6,render:7},LOW=CBZ.deviceClass==="phone",OWN=Object.prototype.hasOwnProperty,N=256;let sheet=null;function noise(){if(sheet)return sheet;const rnd=CBZ.seedStream?CBZ.seedStream("wallskin"):(function(){let s=7;return function(){return s=s*16807%2147483647,s/2147483647}})(),layer=function(cells,out,amp){const g=new Float32Array(cells*cells);for(let i=0;i<g.length;i++)g[i]=rnd();for(let y=0;y<N;y++){const fy=y/N*cells,y0=Math.floor(fy),v=fy-y0,sv=v*v*(3-2*v),a=y0%cells*cells,b=(y0+1)%cells*cells;for(let x=0;x<N;x++){const fx=x/N*cells,x0=Math.floor(fx),u=fx-x0,su=u*u*(3-2*u),x1=(x0+1)%cells,x2=x0%cells;out[y*N+x]+=amp*((g[a+x2]*(1-su)+g[a+x1]*su)*(1-sv)+(g[b+x2]*(1-su)+g[b+x1]*su)*sv)}}},even=function(a){let m=0,s=0;for(const v of a)m+=v;m/=a.length;for(const v of a)s+=(v-m)*(v-m);s=Math.sqrt(s/a.length)||1;for(let i=0;i<a.length;i++)a[i]=Math.max(0,Math.min(1,.5+(a[i]-m)/s*.22));return a},G=new Float32Array(N*N),B=new Float32Array(N*N);layer(128,G,.6),layer(64,G,.5),layer(32,G,.3),even(G),layer(4,B,1),layer(8,B,.6),layer(16,B,.35),layer(40,B,.2),even(B);const D=new Uint8Array(N*N*4);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,dx=G[y*N+(x+1)%N]-G[y*N+(x+N-1)%N],dy=G[(y+1)%N*N+x]-G[(y+N-1)%N*N+x];D[i*4]=G[i]*255,D[i*4+1]=B[i]*255,D[i*4+2]=Math.max(0,Math.min(255,127.5+dx*200)),D[i*4+3]=Math.max(0,Math.min(255,127.5+dy*200))}const t=new THREE.DataTexture(D,N,N,THREE.RGBAFormat);return t.wrapS=t.wrapT=THREE.RepeatWrapping,t.magFilter=THREE.LinearFilter,t.minFilter=THREE.LinearMipmapLinearFilter,t.generateMipmaps=!0,t.anisotropy=LOW?1:4,t.name="wall-noise",t._shared=!0,t.needsUpdate=!0,sheet=t}const TEX={value:null},V_HEAD=`varying vec3 vWkP;
varying vec3 vWkN;
flat varying float vWkK;
uniform float wkFix;
`,V_BODY=`
{
#ifdef USE_INSTANCING
  mat4 wkM = modelMatrix * instanceMatrix;
#else
  mat4 wkM = modelMatrix;
#endif
  vWkP = ( wkM * vec4( transformed, 1.0 ) ).xyz;
  vWkN = normal;
  vWkN.x /= max( dot( wkM[0].xyz, wkM[0].xyz ), 1e-9 ); vWkN.y /= max( dot( wkM[1].xyz, wkM[1].xyz ), 1e-9 ); vWkN.z /= max( dot( wkM[2].xyz, wkM[2].xyz ), 1e-9 );
  vWkN = normalize( mat3( wkM ) * vWkN );
  vWkK = wkFix;
#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
  if ( wkFix < 0.0 ) { vec3 wkB = mod( floor( color.rgb * 255.0 + 0.5 ), vec3( 2.0, 2.0, 4.0 ) ); vWkK = wkB.r + 2.0 * wkB.g + 4.0 * wkB.b; }
#endif
}
`,F_HEAD=`varying vec3 vWkP;
varying vec3 vWkN;
flat varying float vWkK;
uniform sampler2D wkTex;
`+(LOW?`#define WK_LOW
`:"")+`uniform float wkNight;
uniform float wkWet;
vec3 wkGlow = vec3( 0.0 );
vec3 wkBump = vec3( 0.0 );
float wkRough = 0.86;
float wkMetal = 0.0;
float wkJoint( float x, float w, float f ) { f = max( f, 1e-4 ); float a = x - 0.5 * f; a -= floor( a ); float b = a + f; return clamp( ( floor( b ) * w + min( fract( b ), w ) - min( a, w ) ) / f, 0.0, 1.0 ); }
float wkHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1130 ) ); float q = dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y + q ) * ( p.x * 17.0 + q ) ); }
float wkEdge( float y, float len, float j, float e ) { float d = min( y, len - y ); return smoothstep( 0.0, e, d ) - smoothstep( 0.0, e, abs( y - j ) ); }
vec3 wkWall( vec3 base ) {
  int k = int( vWkK + 0.5 ); float dist = length( vViewPosition );
  if ( k > 7 ) { k -= 8; if ( wkNight > 0.0 ) { vec3 fn = normalize( vWkN ); float s = dot( vWkP.xz, vec2( fn.z, - fn.x ) ), pool = 0.5 + 0.5 * cos( s * 2.1 );
    wkGlow = ( base * 0.72 + 0.03 ) * vec3( 1.0, 0.80, 0.54 ) * wkNight * ( 0.55 + 0.45 * pool ) * ( fn.y > 0.5 ? 0.12 : fn.y < -0.5 ? 1.2 : 1.0 ) * ( 1.0 - 0.8 * smoothstep( 250.0, 420.0, dist ) ); } }
  if ( k == 0 ) return base;
  vec3 n = normalize( vWkN );
  bool flatOne = abs( n.y ) > 0.6;
  vec3 T = flatOne ? vec3( 1.0, 0.0, 0.0 ) : normalize( vec3( n.z, 0.0, - n.x ) ), B = flatOne ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );
  vec2 p = vec2( dot( vWkP, T ), dot( vWkP, B ) );
  vec3 dx = dFdx( vViewPosition ), dy = dFdy( vViewPosition ), vT = mat3( viewMatrix ) * T, vB = mat3( viewMatrix ) * B;
  vec2 fw = vec2( abs( dot( dx, vT ) ) + abs( dot( dy, vT ) ), abs( dot( dx, vB ) ) + abs( dot( dy, vB ) ) );
  float shut = 1.0 - smoothstep( 180.0, 320.0, dist );
  wkRough = k == 6 ? 0.42 : k == 1 ? 0.93 : k == 3 ? 0.9 : 0.84; wkMetal = k == 6 ? 0.55 : 0.0;
  if ( shut <= 0.0 ) return base;
  float lum = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 c = base; vec2 slope = vec2( 0.0 );
  float nearJ = 1.0 - smoothstep( 0.002, 0.007, max( fw.x, fw.y ) );
  float wet = 0.0, rough = 0.0;
  vec4 blot = texture2D( wkTex, p * 0.037 );
  vec4 streak = texture2D( wkTex, vec2( p.x * 0.19, p.y * 0.017 ) + 0.37 ); float rain = streak.g;
#ifndef WK_LOW
  vec4 grain = texture2D( wkTex, p * 1.7 );
#else
  vec4 grain = 0.5 + (vec4(streak.r, blot.r, streak.b, blot.a) - 0.5) * 0.34;
#endif
  if ( k == 1 && ! flatOne ) {
    float row = floor( p.y / 0.075 ), u = p.x / 0.225 + 0.5 * mod( row, 2.0 );
    vec2 f = fw / vec2( 0.225, 0.075 ), id = vec2( floor( u ), row );
    float see = 1.0 - smoothstep( 0.35, 0.8, max( f.x, f.y ) );
    float jh = mix( 0.1333, wkJoint( p.y / 0.075, 0.1333, f.y * 1.3 ), see ), jv = mix( 0.0444, wkJoint( u, 0.0444, f.x * 1.3 ), see ), j = jh + jv - jh * jv;
    float h = wkHash( id ), h2 = wkHash( id.yx + 7.3 );
    vec3 mortar = mix( vec3( 1.0, 0.92, 0.80 ) * clamp( 0.07 + lum * 1.15, 0.05, 0.36 ), base, 0.35 );
    vec3 br = max( ( base - 0.171 * mortar ) / 0.829, base * 0.45 );
    br *= 1.0 + see * ( ( h - 0.5 ) * 0.42 - step( 0.93, h2 ) * 0.34 + 0.02 ) * ( 1.0 - 0.55 * smoothstep( 0.15, 0.55, lum ) );
    br.r *= 1.0 + see * ( h2 - 0.5 ) * 0.16;
    br *= 0.90 + 0.20 * grain.r;
    float y = fract( p.y / 0.075 ) * 0.075, x = fract( u ) * 0.225;
    mortar *= 1.0 - nearJ * 0.45 * smoothstep( 0.002, 0.010, y ) * step( y, 0.0102 );
    c = mix( br, mortar, j );
    slope = nearJ * 0.9 * vec2( wkEdge( x, 0.225, 0.010, 0.0035 ) * ( 1.0 - jh ), wkEdge( y, 0.075, 0.010, 0.0035 ) );
    wkRough = mix(0.82 + 0.12*h, 0.98, j);
    wet = 0.16; rough = 0.55;
  } else if ( k == 2 && ! flatOne ) {
    float row = floor( p.y / 0.42 ), u = p.x / 0.95 + 0.5 * mod( row, 2.0 );
    vec2 f = fw / vec2( 0.95, 0.42 ), id = vec2( floor( u ), row );
    float see = 1.0 - smoothstep( 0.4, 1.0, max( f.x, f.y ) ), h = wkHash( id ), h2 = wkHash( id.yx + 3.1 );
    float jh = wkJoint( p.y / 0.42, 0.0167, f.y ), jv = wkJoint( u, 0.0074, f.x ), j = max( jh, jv );
    c = base * ( 1.0 + see * ( h - 0.5 ) * 0.15 ) * mix( vec3( 1.0 ), vec3( 1.04, 1.0, 0.93 ), see * ( h2 - 0.3 ) );
    c *= ( 0.95 + 0.10 * grain.r ) * ( 1.0 - 0.52 * j );
    float y = fract( p.y / 0.42 ) * 0.42, x = fract( u ) * 0.95;
    slope = nearJ * 0.8 * vec2( wkEdge( x, 0.95, 0.007, 0.005 ), wkEdge( y, 0.42, 0.007, 0.005 ) );
    wkRough = mix(0.72 + 0.11*h, 0.95, j);
    wet = 0.24; rough = 0.35;
  } else if ( k == 3 && ! flatOne ) {
    vec2 f = fw / vec2( 0.15, 1.2 ); float lift = floor( p.y / 1.2 ), bd = floor( p.x / 0.15 + wkHash( vec2( lift, 5.0 ) ) );
    float see = 1.0 - smoothstep( 0.5, 1.2, f.x );
    float jh = wkJoint( p.y / 1.2, 0.010, f.y ), jv = wkJoint( p.x / 0.15 + wkHash( vec2( lift, 5.0 ) ), 0.027, f.x ) * see;
    c = base * ( 1.0 + see * ( wkHash( vec2( bd, lift ) ) - 0.5 ) * 0.13 + ( wkHash( vec2( lift, floor( p.x / 2.4 ) ) ) - 0.5 ) * 0.09 );
    c *= ( 0.94 + 0.12 * grain.r ) * ( 1.0 - 0.42 * jh ) * ( 1.0 - 0.18 * jv );
    vec2 q = vec2( fract( p.x / 1.2 + 0.25 ) - 0.5, fract( p.y / 1.2 + 0.25 ) - 0.5 ) * 1.2; q = abs( abs( q ) - 0.3 );
    float r = length( q ), e = max( fw.x, fw.y ); c *= 1.0 - 0.6 * (1.0 - smoothstep( 0.012 - 0.2 * e, 0.016 + e, r )) * ( 1.0 - smoothstep( 0.012, 0.05, e ) );
    c *= 1.0 - nearJ * 0.35 * smoothstep( 0.80, 0.9, grain.r );
    slope = nearJ * vec2( 0.35 * wkEdge( fract( p.x / 0.15 + wkHash( vec2( lift, 5.0 ) ) ) * 0.15, 0.15, 0.004, 0.003 ), 0.8 * wkEdge( fract( p.y / 1.2 ) * 1.2, 1.2, 0.012, 0.006 ) );
    wet = 0.34; rough = 0.6;
  } else if ( k == 4 || k == 5 ) {
    float a = k == 4 ? p.y / 0.62 : p.x / 1.24, f = k == 4 ? fw.y / 0.62 : fw.x / 1.24, j = flatOne ? 0.0 : wkJoint( a, k == 4 ? 0.0095 : 0.0055, f );
    float see = 1.0 - smoothstep( 0.4, 1.0, f );
    c = base * ( 1.0 + see * ( wkHash( vec2( floor( a ), k == 4 ? 1.0 : 2.0 ) ) - 0.5 ) * 0.09 ) * ( 0.95 + 0.10 * grain.r ) * ( 1.0 - 0.5 * j );
    slope = nearJ * 0.7 * ( k == 4 ? vec2( 0.0, wkEdge( fract( a ) * 0.62, 0.62, 0.006, 0.005 ) ) : vec2( wkEdge( fract( a ) * 1.24, 1.24, 0.007, 0.005 ), 0.0 ) );
    if ( flatOne ) slope = vec2( 0.0 );
    wet = 0.24; rough = 0.3;
  } else if ( k == 6 ) {
    float joint = flatOne ? 0.0 : wkJoint( p.y / 3.2 + 0.18, 0.0035, fw.y / 3.2 );
    float oxide = smoothstep(0.61, 0.92, 0.54*blot.g + 0.46*rain);
    float film = max(joint, oxide);
    wkRough = mix(wkRough, mix(0.32 + 0.12*blot.r, 0.79, film), shut);
    wkMetal = mix(wkMetal, 0.65 * (1.0 - film), shut);
    c = base * (0.97 + 0.06*grain.r) * (1.0 - 0.55*joint - 0.06*oxide); wet = 0.10; rough = 0.05;
    slope = (blot.ba - 0.5) * 0.055;
#ifndef STANDARD
    { vec3 ev = normalize( vWkP - cameraPosition ), rr = reflect( ev, n ); float cs = 1.0 - abs( dot( ev, n ) );
      float up = rr.y + 0.09 * sin( p.x * 4.1 + 2.0 * sin( p.y * 1.3 ) ) * ( 1.0 - smoothstep( 0.1, 0.4, max( fw.x, fw.y ) ) );
      c *= 0.80 + 0.40 * smoothstep( -0.25, 0.70, up ); c += ( 0.10 + 0.25 * base ) * cs * cs * cs * cs; }
#endif
  } else {
    c = base * ( 0.95 + 0.10 * grain.r ); wet = 0.26; rough = 0.4;
  }
  float run = smoothstep( 0.52, 0.86, rain ) - 0.24;
  if ( flatOne ) run = 0.0; run *= mix( 0.45, 1.0, smoothstep( 4.0, 30.0, dist ) );
  float damp = wkWet * smoothstep(-0.45, 0.25, n.y) * (0.32 + 0.68*rain);
  wkRough = clamp(wkRough + shut * (0.17*(grain.g - 0.5) - 0.30*damp), 0.20, 1.0);
  c *= 1.0 - wet * (run * (0.7 + 0.6 * blot.r) + 0.63 * damp);
  c *= 1.0 + ( blot.g - 0.5 ) * ( k == 6 ? 0.05 : 0.20 );
  if ( ! flatOne && vWkP.y > - 0.06 && vWkP.y < 1.4 ) {
    float y = max( vWkP.y, 0.0 ), sp = 1.0 - smoothstep( 0.0, 0.30 + 0.95 * rain, y );
    c *= mix( vec3( 1.0 ), vec3( 0.66, 0.61, 0.54 ), sp * ( k == 6 ? 0.45 : 0.80 ) ) * ( 1.0 - 0.40 * exp( - y / 0.05 ) );
  }
  if ( n.y < - 0.6 ) c *= 0.66; else if ( n.y > 0.6 ) c *= vec3( 0.86, 0.85, 0.80 );
  vec2 relief = (grain.ba - 0.5) * rough - slope;
  wkBump = (T * relief.x + B * relief.y) * (1.0 - 0.40*damp) * (1.0 - smoothstep(14.0, 40.0, dist));
  return mix( base, max( c, vec3( 0.0 ) ), shut );
}
`;function patch(sh,fix){const v=sh.vertexShader,f=sh.fragmentShader;if(v.indexOf("#include <project_vertex>")<0||f.indexOf("#include <color_fragment>")<0||f.indexOf("#include <normal_fragment_maps>")<0&&f.indexOf("#include <normal_fragment_begin>")<0)return;TEX.value||(TEX.value=noise()),sh.uniforms.wkTex=TEX,sh.uniforms.wkFix={value:fix},sh.uniforms.wkNight=NIGHT,sh.uniforms.wkWet=WET,sh.vertexShader=v.replace("#include <common>",`#include <common>
`+V_HEAD).replace("#include <project_vertex>","#include <project_vertex>"+V_BODY);const at=f.indexOf("#include <normal_fragment_maps>")>=0?"#include <normal_fragment_maps>":"#include <normal_fragment_begin>";sh.fragmentShader=f.replace("void main() {",F_HEAD+"void main() {").replace("#include <color_fragment>",`#include <color_fragment>
diffuseColor.rgb = wkWall( diffuseColor.rgb );`).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
totalEmissiveRadiance += wkGlow;`).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
if ( vWkK > 0.5 ) roughnessFactor = wkRough;`).replace("#include <metalnessmap_fragment>",`#include <metalnessmap_fragment>
if ( vWkK > 0.5 ) metalnessFactor = wkMetal;`).replace(at,at+`
if ( vWkK > 0.5 ) normal = normalize( normal + mat3( viewMatrix ) * wkBump );`)}function wear(m,kind){const prev=OWN.call(m,"onBeforeCompile")?m.onBeforeCompile:null,key=OWN.call(m,"customProgramCacheKey")?m.customProgramCacheKey():"",fix=kind??-1;return m._cbzWallSkin=!0,m.onBeforeCompile=function(sh,r){prev&&prev.call(this,sh,r),patch(sh,fix)},m.customProgramCacheKey=function(){return key+"|wall4"+(LOW?"l":"")},m}const STAND={key:"wall",attrs:[],put:null,mat:function(){return this.made||(this.made=wear(new THREE.MeshLambertMaterial({color:16777215,vertexColors:!0})),this.made.name="walls that stand still",this.made._shared=!0),this.made}},mats=new Map;CBZ.wallSkin={KIND,LIT,night:function(n){NIGHT.value=n},stand:STAND,wear,kindOf:function(m){return m&&m._cbzWK||0},mat:function(hex,kind,vc){const k=hex*32+(kind|0)*2+(vc?1:0);let m=mats.get(k);return m||(m=new THREE.MeshLambertMaterial({color:hex,vertexColors:!!vc}),m._shared=!0,m._cbzWK=kind|0,wear(m,kind|0),mats.set(k,m),m)}}})();

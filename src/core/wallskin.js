(function(){"use strict";const CBZ=window.CBZ=window.CBZ||{},THREE=window.THREE;if(!THREE||!THREE.MeshLambertMaterial||(CBZ.CONFIG&&CBZ.CONFIG.WALL_SKIN==null&&(CBZ.CONFIG.WALL_SKIN=!0),CBZ.CONFIG&&CBZ.CONFIG.WALL_SKIN===!1))return;const LIT=8,NIGHT={value:0},WET={value:0},POST={value:new THREE.Vector3};CBZ.onAlways?.(92.1,()=>{WET.value=CBZ.weather?.wetness||0;const c=CBZ.camera&&CBZ.camera.position,a=POST.value;c&&(Math.abs(c.x-a.x)>48||Math.abs(c.z-a.z)>48)&&a.set(Math.round(c.x/64)*64,0,Math.round(c.z/64)*64)});const KIND={none:0,brick:1,ashlar:2,concrete:3,pier:4,band:5,metal:6,render:7},LOW=CBZ.deviceClass==="phone",OWN=Object.prototype.hasOwnProperty,N=256;let sheet=null;function noise(){if(sheet)return sheet;const rnd=CBZ.seedStream?CBZ.seedStream("wallskin"):(function(){let s=7;return function(){return s=s*16807%2147483647,s/2147483647}})(),layer=function(cells,out,amp){const g=new Float32Array(cells*cells);for(let i=0;i<g.length;i++)g[i]=rnd();for(let y=0;y<N;y++){const fy=y/N*cells,y0=Math.floor(fy),v=fy-y0,sv=v*v*(3-2*v),a=y0%cells*cells,b=(y0+1)%cells*cells;for(let x=0;x<N;x++){const fx=x/N*cells,x0=Math.floor(fx),u=fx-x0,su=u*u*(3-2*u),x1=(x0+1)%cells,x2=x0%cells;out[y*N+x]+=amp*((g[a+x2]*(1-su)+g[a+x1]*su)*(1-sv)+(g[b+x2]*(1-su)+g[b+x1]*su)*sv)}}},even=function(a){let m=0,s=0;for(const v of a)m+=v;m/=a.length;for(const v of a)s+=(v-m)*(v-m);s=Math.sqrt(s/a.length)||1;for(let i=0;i<a.length;i++)a[i]=Math.max(0,Math.min(1,.5+(a[i]-m)/s*.22));return a},G=new Float32Array(N*N),B=new Float32Array(N*N);layer(128,G,.6),layer(64,G,.5),layer(32,G,.3),even(G),layer(4,B,1),layer(8,B,.6),layer(16,B,.35),layer(40,B,.2),even(B);const D=new Uint8Array(N*N*4);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,dx=G[y*N+(x+1)%N]-G[y*N+(x+N-1)%N],dy=G[(y+1)%N*N+x]-G[(y+N-1)%N*N+x];D[i*4]=G[i]*255,D[i*4+1]=B[i]*255,D[i*4+2]=Math.max(0,Math.min(255,127.5+dx*200)),D[i*4+3]=Math.max(0,Math.min(255,127.5+dy*200))}const t=new THREE.DataTexture(D,N,N,THREE.RGBAFormat);return t.wrapS=t.wrapT=THREE.RepeatWrapping,t.magFilter=THREE.LinearFilter,t.minFilter=THREE.LinearMipmapLinearFilter,t.generateMipmaps=!0,t.anisotropy=LOW?1:4,t.name="wall-noise",t._shared=!0,t.needsUpdate=!0,sheet=t}const TEX={value:null},V_HEAD=`varying vec3 vWkP;
varying vec3 vWkN;
flat varying vec4 vWkA;
uniform float wkFix;
uniform vec3 wkAt;
`,V_BODY=`
{
#ifdef USE_INSTANCING
  mat4 wkM = modelMatrix * instanceMatrix;
#else
  mat4 wkM = modelMatrix;
#endif
  vWkP = mat3( wkM ) * transformed + ( wkM[3].xyz - wkAt );
  vWkN = normal;
  vWkN.x /= max( dot( wkM[0].xyz, wkM[0].xyz ), 1e-9 ); vWkN.y /= max( dot( wkM[1].xyz, wkM[1].xyz ), 1e-9 ); vWkN.z /= max( dot( wkM[2].xyz, wkM[2].xyz ), 1e-9 );
  vWkN = normalize( mat3( wkM ) * vWkN );
  float wkK = wkFix;
#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
  if ( wkFix < 0.0 ) { vec3 wkB = mod( floor( color.rgb * 255.0 + 0.5 ), vec3( 2.0, 2.0, 4.0 ) ); wkK = wkB.r + 2.0 * wkB.g + 4.0 * wkB.b; }
#endif
  bool wkUp = abs( vWkN.y ) > 0.6;
  vec2 wkT = wkUp ? vec2( 1.0, 0.0 ) : floor( vec2( vWkN.z, - vWkN.x ) / max( length( vWkN.xz ), 1e-6 ) * 4096.0 + 0.5 ) / 4096.0;
  vWkA = wkUp ? vec4( 1.0, wkAt.z, wkAt.x, wkK + 16.0 ) : vec4( wkT, dot( wkAt.xz, wkT ), wkK );
}
`,F_HEAD=`varying vec3 vWkP;
varying vec3 vWkN;
flat varying vec4 vWkA;
#ifdef WK_HOUSE
flat varying vec3 vWkC;
#endif
uniform sampler2D wkTex;
`+(LOW?`#define WK_LOW
`:"")+`uniform float wkNight;
uniform float wkWet;
bool wkIs = false;
vec3 wkGlow = vec3( 0.0 );
vec3 wkBump = vec3( 0.0 );
vec3 wkF0 = vec3( 0.04 );
float wkRough = 0.86;
float wkMetal = 0.0;
float wkShine = 0.0;
float wkDeep = 0.0;
float wkAo = 1.0;
vec2 wkJx = vec2( 0.0 ), wkJw = vec2( 0.0 ), wkJs = vec2( 0.0 ), wkJf = vec2( 1.0 ), wkJd = vec2( 0.0 ), wkJm = vec2( 0.0 );
float wkSee = 1.0;
vec2 wkFloor = vec2( 0.0 ), wkSide = vec2( 0.0 );
vec3 wkT, wkB, wkN;
#ifdef WK_HOUSE
float wkFill = 0.0;
vec2 wkSoft = vec2( 0.0 );
#else
#define wkFill 0.0
#define wkSoft 0.0
#endif
vec2 wkSpan( const in vec2 x, const in vec2 w, const in vec2 f ) { vec2 a = x - 0.5 * f; a -= floor( a ); vec2 b = a + f; return clamp( ( floor( b ) * w + min( fract( b ), w ) - min( a, w ) ) / f, 0.0, 1.0 ); }
float wkHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1130 ) ); float q = dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y + q ) * ( p.x * 17.0 + q ) ); }
vec2 wkWorn( const in vec2 x, const in vec2 e ) { vec2 z = x - 0.5 * wkJw; z = 1.0 - clamp( ( abs( z - floor( z + 0.5 ) ) - 0.5 * wkJw ) / e, 0.0, 1.0 ); return z * z; }
float wkRelief( const in vec3 L, const in float nl ) {
  vec3 l = vec3( dot( L, wkT ), dot( L, wkB ), dot( L, wkN ) );
  float take = nl * ( 1.0 - wkFloor.x - wkFloor.y - abs( wkSide.x ) - abs( wkSide.y ) );
  if ( l.z > 0.0 ) {
    vec2 t = clamp( l.xy / max( l.z, 0.04 ), - 8.0, 8.0 ) * wkJd, a = max( - min( t, 0.0 ) - wkJs, 0.0 ), w = max( min( wkJw, wkJw - max( t, 0.0 ) - wkJs ) - a, 0.0 );
    take += l.z * dot( wkFloor, wkFill + ( 1.0 - wkFill ) * clamp( mix( w, wkSpan( wkJx - a, w, wkJf + wkSoft ), wkSee ) / max( wkJm, 1e-4 ), 0.0, 1.0 ) );
    take += dot( max( wkSide * l.xy, 0.0 ), min( wkJw / max( abs( t ), 1e-5 ), 1.0 ) ) + wkFill * l.z * ( abs( wkSide.x ) + abs( wkSide.y ) );
  }
  return mix( nl, take, min( 1.0, wkDeep * 4.0 ) );
}
#ifdef LAMBERT
void wkDirect( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  if ( ! directLight.visible ) return;
  vec3 L = directLight.direction; float nl = saturate( dot( geometryNormal, L ) );
  if ( wkDeep > 0.0 ) nl = wkRelief( L, nl );
  vec3 back = material.diffuseColor;
  if ( wkShine > 0.0 && nl > 0.0 && directLight.color.g > 0.0 ) {
    vec3 h = normalize( L + geometryViewDir ); float nh = saturate( dot( geometryNormal, h ) ), lh = saturate( dot( L, h ) ), a = wkRough * wkRough, a2 = a * a, d = nh * nh * ( a2 - 1.0 ) + 1.0001, s = a2 / ( d * d * max( 0.1, lh * lh ) * ( 4.0 * a + 2.0 ) );
    back += wkF0 * ( wkShine * s / ( 1.0 + 0.2 * s ) );
  }
  reflectedLight.directDiffuse += directLight.color * nl * RECIPROCAL_PI * back;
}
#undef RE_Direct
#define RE_Direct wkDirect
void wkSky( const in vec3 n, const in vec3 v, inout ReflectedLight r ) {
  r.indirectDiffuse *= wkAo;
#if NUM_HEMI_LIGHTS > 0
  if ( wkShine > 0.0 ) {
    float nv = saturate( dot( n, v ) ), up = dot( reflect( - v, n ), viewMatrix[ 1 ].xyz );
    vec4 k = wkRough * vec4( - 1.0, - 0.0275, - 0.572, 0.022 ) + vec4( 1.0, 0.0425, 1.04, - 0.04 );
    vec2 ab = vec2( - 1.04, 1.04 ) * ( min( k.x * k.x, exp2( - 9.28 * nv ) ) * k.x + k.y ) + k.zw;
    vec3 e = clamp( wkF0 * ab.x + ab.y, 0.0, 1.0 ) * wkShine;
    r.directDiffuse *= 1.0 - e; r.indirectDiffuse *= 1.0 - e;
    r.indirectDiffuse += e * wkAo * RECIPROCAL_PI * mix( 0.62 * hemisphereLights[ 0 ].groundColor, hemisphereLights[ 0 ].skyColor, smoothstep( - 0.05 - 0.4 * wkRough, 0.50 + 0.4 * wkRough, up ) );
  }
#endif
}
#endif
#ifdef STANDARD
void wkDirect( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  IncidentLight l = directLight;
  if ( wkDeep > 0.0 ) { float nl = saturate( dot( geometryNormal, l.direction ) ); l.color *= min( wkRelief( l.direction, nl ) / max( nl, 0.02 ), 3.0 ); }
  RE_Direct_Physical( l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#undef RE_Direct
#define RE_Direct wkDirect
void wkSky( const in vec3 n, const in vec3 v, inout ReflectedLight r ) { r.indirectDiffuse *= wkAo; r.indirectSpecular *= wkAo; }
#endif
vec3 wkWall( vec3 base ) {
  int k = int( vWkA.w + 0.5 ); float dist = length( vViewPosition );
  bool flatOne = k > 15; if ( flatOne ) k -= 16;
#ifndef WK_HOUSE
  if ( k > 7 ) { k -= 8; if ( wkNight > 0.0 ) { vec3 fn = normalize( vWkN ); float s = ( flatOne ? vWkP.x : dot( vWkP.xz, vWkA.xy ) ) + vWkA.z, pool = 0.5 + 0.5 * cos( s * 2.1 );
    wkGlow = ( base * 0.72 + 0.03 ) * vec3( 1.0, 0.80, 0.54 ) * wkNight * ( 0.55 + 0.45 * pool ) * ( fn.y > 0.5 ? 0.12 : fn.y < -0.5 ? 1.2 : 1.0 ) * ( 1.0 - 0.8 * smoothstep( 250.0, 420.0, dist ) ); } }
#endif
  if ( k == 0 ) return base;
#ifdef WK_HOUSE
  if ( k == 1 ) base = mix( base, vec3( 0.63, 0.60, 0.54 ), 0.088 ); else if ( k == 8 ) base = 0.90 * mix( base, base.bgr, 0.12 ) + vec3( 0.014, 0.013, 0.012 ) + 0.015 * base;
#endif
  wkIs = true;
  vec3 n = normalize( vWkN ), T = flatOne ? vec3( 1.0, 0.0, 0.0 ) : vec3( vWkA.x, 0.0, vWkA.y ), B = flatOne ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );
#ifdef WK_HOUSE
  if ( ! flatOne ) B = cross( n, T );
  vec2 p = vec2( dot( vWkP, T ), dot( vWkP, B ) + vWkC.x );
#else
  vec2 p = vec2( dot( vWkP, T ), dot( vWkP, B ) );
#endif
  vec2 from = vec2( vWkA.z, flatOne ? vWkA.y : 0.0 ); bool slab = k == 3 && flatOne, over = slab && n.y > 0.0;
  vec3 dx = dFdx( vViewPosition ), dy = dFdy( vViewPosition ); wkT = mat3( viewMatrix ) * T; wkB = mat3( viewMatrix ) * B;
  vec2 gx = vec2( dot( dx, wkT ), dot( dx, wkB ) ), gy = vec2( dot( dy, wkT ), dot( dy, wkB ) ), fw = abs( gx ) + abs( gy );
#ifndef WK_HOUSE
  float tip = vWkN.y / max( length( vWkN.xz ), 1e-5 ), tg = abs( dFdx( tip ) ) + abs( dFdy( tip ) ); vec2 rim = vec2( 9.0 ); vec3 lean = vec3( 0.0 );
  bool cut = ( k == 4 || k == 5 ) && ! flatOne && tg > 2e-5;
  if ( cut ) { vec3 m = normalize( vec3( vWkN.x, 0.0, vWkN.z ) ); lean = mat3( viewMatrix ) * ( m - n ); n = m; rim = max( vec2( 0.25 - tip, 0.25 + tip ) * fw.y / tg, 0.0 ); }
#endif
  float wide = max( fw.x, fw.y ), shut = 1.0 - smoothstep( 180.0, 320.0, dist );
  wkRough = k == 6 ? 0.42 : k == 1 ? 0.93 : k == 3 ? 0.9 : 0.84; wkMetal = k == 6 ? 0.55 : 0.0;
  if ( shut <= 0.0 ) return base;
  float lum = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) ), near = 1.0 - smoothstep( 14.0, 40.0, dist );
  vec4 blot = texture2D( wkTex, p * 0.037 + fract( from * 0.037 ) ); float cg = length( vec2( dFdx( blot.g ), dFdy( blot.g ) ) );
  vec4 streak = texture2D( wkTex, vec2( p.x * 0.19 + fract( vWkA.z * 0.19 ) + 0.5 * sin( ( p.x + vWkA.z ) * 0.083 ), p.y * 0.043 + fract( from.y * 0.043 ) ) + 0.37 + vec2( 0.14 * ( blot.g - 0.5 ), 0.045 * ( blot.r - 0.5 ) ) ); float rain = streak.g;
#ifdef WK_LOW
  vec4 grain = 0.5 + ( vec4( streak.r, blot.r, streak.b, blot.a ) - 0.5 ) * 0.34;
#else
  vec4 grain = vec4( 0.5 );
#endif
  if ( near > 0.0 ) {
    vec2 g = slab ? vec2( 0.47 ) : flatOne ? vec2( 1.7 ) : k == 8 ? vec2( 0.34, 0.58 ) : k == 2 ? vec2( 1.1, 2.3 ) : k == 3 ? vec2( 2.9, 0.43 ) : vec2( 1.7 ), at = p * g + fract( from * g ); if ( slab ) { mat2 turn = mat2( 0.84, 0.54, - 0.54, 0.84 ) * 0.47; at = turn * p + fract( turn * from ) + 0.14 * blot.g; }
#ifdef WK_LOW
    vec2 q = fw * g * 256.0; float l = log2( max( 0.35 * ( q.x + q.y ), 1e-3 ) ), fine = 1.0 - smoothstep( 1.0, 3.0, dist ); vec4 s = textureLod( wkTex, at, l ), m = vec4( 0.0 );
    if ( fine > 0.0 ) m = textureLod( wkTex, at.yx * 5.0 + 0.21, l + 2.3 ) - 0.5;
#else
    float fine = 1.0 - smoothstep( 2.5, 7.0, dist ); vec4 s = textureGrad( wkTex, at, gx * g, gy * g ), m = vec4( 0.0 );
    if ( fine > 0.0 ) m = textureGrad( wkTex, at.yx * 5.0 + 0.21, gx.yx * g.yx * 5.0, gy.yx * g.yx * 5.0 ) - 0.5;
#endif
    s += vec4( m.r, 0.0, m.a, m.b ) * vec4( 0.6, 0.0, 0.8, 0.8 ) * fine;
    s.ba = 0.5 + ( s.ba - 0.5 ) * g / max( g.x, g.y ); s.g = 0.5 + ( s.g - 0.5 ) * ( 1.0 - smoothstep( 5.0, 16.0, dist ) ); grain = mix( grain, s, near );
  }
  vec2 per = vec2( 64.0 ), w = vec2( 0.0 ), deep = vec2( 0.0 ); float bond = 0.0, lift = 0.0, edge = 0.005, lip = 0.0024;
  if ( ! flatOne ) {
    if ( k == 1 ) { per = vec2( 0.225, 0.075 ); w = vec2( 0.010 ); deep = vec2( 0.0075 ); bond = 0.5; edge = 0.0065; lip = 0.0040; }
#ifdef WK_HOUSE
    else if ( k == 8 ) { per = vec2( 0.45, 0.22 ); w = vec2( 0.012 ); deep = vec2( 0.010 ); edge = 0.028; lip = 0.013; }
    else if ( k == 9 ) { per = vec2( 0.4, 0.2 ); w = vec2( 0.010 ); deep = vec2( 0.004 ); bond = 0.5; edge = 0.006; }
#else
    else if ( k == 2 ) { per = vec2( 0.95, 0.42 ); w = vec2( 0.007 ); deep = vec2( 0.005 ); bond = 0.5; }
    else if ( k == 3 ) { per = vec2( 0.15, 1.2 ); w = vec2( 0.004, 0.012 ); deep = vec2( 0.0015, 0.006 ); edge = 0.004; }
    else if ( k == 4 ) { if ( ! cut ) { per.y = 0.62; w.y = 0.0059; deep.y = 0.007; } }
    else if ( k == 5 ) { per.x = 1.24; w.x = 0.0068; deep.x = 0.007; }
    else if ( k == 6 ) { per.y = 3.2; w.y = 0.0112; deep.y = 0.014; lift = 0.18; edge = 0.003; }
#endif
  }
#ifndef WK_HOUSE
  else if ( over ) { per = vec2( 4.2 ); w = vec2( 0.005 ); deep = vec2( 0.012 ); edge = 0.003; lip = 0.001; }
  else if ( slab ) { per = vec2( 2.4, 1.2 ); w = vec2( 0.005 ); deep = vec2( 0.002 ); edge = 0.004; }
#endif
  float bay = from.y / per.y, y = p.y / per.y + fract( bay ) + lift, row = floor( y ) + floor( bay );
#ifdef WK_HOUSE
  if ( k == 1 && mod( row, 6.0 ) > 4.5 ) per.x = 0.1125; if ( k == 8 ) per.x = 0.34 + 0.22 * wkHash( vec2( row, 5.0 ) );
#endif
  float post = vWkA.z / per.x, x = p.x / per.x + fract( post ) + ( over ? 0.0 : k == 3 || k == 8 ? wkHash( vec2( row, 8.0 ) ) : bond * mod( row, 2.0 ) );
  vec2 id = vec2( w.x > 0.0 ? floor( x ) + floor( post ) : 0.0, w.y > 0.0 ? row : 0.0 );
  wkJf = max( fw * 1.3 / per, 1e-4 ); wkSee = 1.0 - smoothstep( 0.35, 0.85, max( wkJf.x, wkJf.y ) * 0.77 );
  float h = 0.5, h2 = 0.5; if ( wkSee > 0.0 ) { h = wkHash( id ); h2 = wkHash( id.yx + 7.3 ); }
  vec2 open = vec2( 0.0 ), slope = vec2( 0.0 ); float j = 0.0, bed = 0.0, flank = 0.0, worn = 0.0;
  if ( w.x + w.y > 0.0 ) {
    float chip = k == 6 ? 0.0 : near * smoothstep( 0.66, 0.88, 0.4 * grain.r + 0.6 * grain.g ), rag = near * ( k == 1 ? 0.6 * grain.r + 0.9 * grain.g - 0.75 : grain.r - 0.5 ) * ( k == 6 ? 0.0 : k == 1 ? 0.0062 : 0.0012 );
    vec2 on = step( 1e-5, w ), r = clamp( on * rag, - 0.35 * w, 0.45 * w ), r0 = r;
#ifdef WK_HOUSE
    if ( k == 8 ) { vec2 t = vec2( p.y, p.x + vWkA.z ), s = 6.2832 * vec2( wkHash( vec2( floor( x + 0.5 ) + floor( post ), row + 0.3 ) ), wkHash( vec2( floor( y + 0.5 ), 2.0 ) ) );
      r0 = near * 0.0038 * ( 0.6 * sin( t * 37.0 + s ) + 0.4 * sin( t * 89.0 + 2.3 * s ) ); r = near * 0.0038 * ( 0.6 * sin( t * 31.0 + 1.7 * s + 2.0 ) + 0.4 * sin( t * 79.0 + 3.1 * s ) );
      wkFill = 0.24; wkSoft = 0.006 / per; }
#endif
    wkJw = ( w + r0 + r ) / per; wkJx = vec2( x, y ) + r0 / per;
    wkDeep = 1.0 - smoothstep( 9.0, 15.0, dist );
    open = wkJw; if ( wkSee > 0.0 ) open = mix( wkJw, wkSpan( wkJx, wkJw, wkJf ), wkSee ); wkJm = open;
    if ( wkDeep > 0.0 ) {
      wkN = mat3( viewMatrix ) * n; vec3 v = vViewPosition / dist;
      wkJd = deep * wkDeep / per; wkJs = clamp( - vec2( dot( v, wkT ), dot( v, wkB ) ) / max( dot( v, wkN ), 0.12 ) * wkJd, - wkJw, wkJw );
      vec2 seen = wkJw - abs( wkJs ); wkJm = min( open, mix( seen, wkSpan( wkJx - max( - wkJs, 0.0 ), seen, wkJf ), wkSee ) );
    }
    float past = 1.0 - open.y; wkFloor = vec2( past * wkJm.x, wkJm.y ); wkSide = vec2( past * ( open.x - wkJm.x ), open.y - wkJm.y );
    bed = wkFloor.x + wkFloor.y; flank = wkSide.x + wkSide.y; j = bed + flank; wkSide *= - sign( wkJs );
    if ( near * wkSee > 0.0 ) { vec2 e = edge * ( 1.0 + 1.6 * chip ) / per, a = on * wkWorn( wkJx - 0.5 * wkJf, e ), b = on * wkWorn( wkJx + 0.5 * wkJf, e ); worn = near * wkSee * 0.5 * max( a.x + b.x, a.y + b.y ) * ( 0.10 + 0.24 * chip );
      slope = near * wkSee * lip * ( 1.0 + 1.2 * chip ) * ( a - b ) / ( wkJf * per ) * ( 1.0 - smoothstep( 0.2, 0.6, wkJf ) ); }
  }
  vec3 c = base, floorC = base; float wet = 0.26, rough = 0.4, coat = 0.0;
  if ( k == 1 && ! flatOne ) {
    vec3 mortar = mix( vec3( 1.0, 0.92, 0.80 ) * clamp( 0.05 + lum * 0.85, 0.05, 0.40 ), base, 0.25 ), pale = mortar * 0.47, br = max( ( base - 0.171 * pale ) / 0.829, base * 0.5 );
    float burnt = 0.0; if ( wkSee > 0.0 ) {
    vec2 mid = fract( vec2( x, y ) ) - 0.5 - 0.5 * wkJw;
    br *= 1.0 + wkSee * ( ( h - 0.5 ) * 0.50 + 0.012 ) * ( 1.0 - 0.45 * smoothstep( 0.15, 0.55, lum ) ); br.r *= 1.0 + wkSee * ( h2 - 0.5 ) * 0.18;
    burnt = wkSee * smoothstep( 0.82, 0.90, h2 ) * smoothstep( - 0.35, 0.45, ( h > 0.5 ? mid.x : - mid.x ) + 1.3 * ( h - 0.35 ) + 1.2 * ( grain.g - 0.5 ) );
    br = mix( br, dot( br, vec3( 0.34, 0.33, 0.33 ) ) * vec3( 0.50, 0.43, 0.39 ), 0.75 * burnt );
    slope += near * wkSee * ( 0.085 * vec2( h - 0.5, h2 - 0.5 ) + 0.17 * ( h2 - 0.3 ) * mid ); }
    float pit = near * smoothstep( 0.70, 0.95, grain.r );
    br *= ( 0.90 + 0.20 * grain.r ) * ( 1.0 + 0.115 * ( 1.0 - smoothstep( 6.0, 15.0, dist ) ) + near * 0.30 * ( grain.g - 0.5 ) ) * ( 1.0 - 0.42 * near * smoothstep( 0.56, 0.88, grain.g ) ) * ( 1.0 + worn ) * ( 1.0 - 0.34 * pit );
    mortar *= 1.0 + near * 0.6 * ( grain.r - 0.5 );
    floorC = mix( pale, mortar, wkDeep ); c = mix( br, floorC, bed + flank * ( 1.0 - wkDeep ) );
    wkRough = mix( 0.88 + 0.12 * wkSee * ( h - 0.5 ) - 0.22 * burnt, 0.98, j );
    wet = 0.24; rough = 0.42;
#ifdef WK_HOUSE
  } else if ( k == 8 && ! flatOne ) {
    c = base * ( 1.055 + wkSee * ( h - 0.5 ) * 0.36 ) * mix( vec3( 1.0 ), vec3( 1.12, 1.0, 0.84 ), wkSee * ( h2 - 0.5 ) ) * ( 1.0 + 0.50 * ( grain.r - 0.5 ) + near * 0.22 * ( grain.g - 0.5 ) ) * ( 1.0 + worn );
    floorC = mix( vec3( 1.0, 0.95, 0.86 ) * lum, base, 0.6 ) * mix( 0.45, 0.72, wkDeep ); c = mix( c, floorC, bed + flank * ( 1.0 - wkDeep ) );
    slope += near * wkSee * 0.20 * vec2( h - 0.5, h2 - 0.5 ); wkRough = 0.92; wet = 0.24; rough = 0.95;
  } else if ( k == 9 && ! flatOne ) {
    c = base * ( 1.01 + wkSee * ( h - 0.5 ) * 0.14 ) * ( 0.88 + 0.24 * grain.r ); floorC = c * mix( 0.60, 0.84, wkDeep ); c = mix( c, floorC, bed + flank * ( 1.0 - wkDeep ) );
    wkRough = 0.95; wet = 0.30; rough = 0.7;
#else
  } else if ( k == 2 && ! flatOne ) {
    c = base * ( 1.0 + wkSee * ( h - 0.5 ) * 0.15 ) * mix( vec3( 1.0 ), vec3( 1.04, 1.0, 0.93 ), wkSee * ( h2 - 0.3 ) ) * ( 0.95 + 0.10 * grain.r ) * ( 1.0 + near * 0.16 * ( grain.g - 0.5 ) ) * ( 1.0 + worn );
    floorC = c * mix( 0.48, 0.74, wkDeep ); c = mix( c, floorC, bed + flank * ( 1.0 - wkDeep ) );
    slope += near * wkSee * 0.025 * vec2( h - 0.5, h2 - 0.5 );
    wkRough = mix( 0.775 + 0.11 * wkSee * ( h - 0.5 ), 0.95, j );
    wet = 0.24; rough = 0.24;
  } else if ( k == 3 && ! flatOne ) {
    c = base * ( 1.0 + wkSee * ( h - 0.5 ) * 0.13 + ( wkHash( vec2( row, floor( ( p.x + vWkA.z ) / 2.4 ) ) ) - 0.5 ) * 0.09 ) * ( 0.94 + 0.12 * grain.r );
    c *= ( 1.0 - mix( 0.42, 0.20, wkDeep ) * open.y ) * ( 1.0 - 0.18 * open.x ); floorC = c;
    slope.x += near * wkSee * 0.035 * ( h2 - 0.5 );
    vec2 q = vec2( fract( ( p.x + vWkA.z ) / 1.2 + 0.25 ) - 0.5, fract( y + 0.25 ) - 0.5 ) * 1.2, s = sign( q ); q = ( abs( q ) - 0.3 ) * s;
    float r = length( q ), hole = ( 1.0 - smoothstep( 0.012 - 0.2 * wide, 0.016 + wide, r ) ) * ( 1.0 - smoothstep( 0.012, 0.05, wide ) );
    if ( hole > 0.0 ) {
      float low = 1.0 - wkDeep; if ( wkDeep > 0.0 ) { vec3 v = vViewPosition / dist; vec2 o = q - vec2( dot( v, wkT ), dot( v, wkB ) ) / max( dot( v, wkN ), 0.2 ) * 0.020 * wkDeep; low = mix( low, 1.0, 1.0 - smoothstep( 0.0105 - 0.4 * wide, 0.0115 + 0.8 * wide, length( o ) ) ); }
      c *= 1.0 - hole * mix( 0.30, 0.66, low ); slope += hole * ( 1.0 - low ) * 1.5 * q / max( r, 1e-3 );
    }
    if ( dist < 9.0 ) { float s = vWkA.z / 0.11; vec2 u = p / 0.11 + vec2( fract( s ), 0.0 ), i = floor( u ) + vec2( floor( s ), 0.0 ); float a = wkHash( i + 3.7 ), b = wkHash( i.yx + 11.3 ), o = length( ( fract( u ) - 0.2 - 0.6 * vec2( a, b ) ) * 0.11 ), m = 0.0006 + 0.0032 * a * a;
      c *= 1.0 - 0.55 * ( 1.0 - smoothstep( m - wide, m + wide + 0.0004, o ) ) * min( 1.0, m / max( wide, 1e-4 ) ) * ( 1.0 - smoothstep( 4.0, 9.0, dist ) ); }
    wet = 0.34; rough = 0.6;
  } else if ( slab ) {
    c = base * ( 1.0 + wkSee * ( h - 0.5 ) * ( over ? 0.12 : 0.24 ) ) * ( 0.90 + 0.20 * grain.r ) * ( 1.0 + near * 0.28 * ( grain.g - 0.5 ) ) * ( 1.0 + 0.40 * ( blot.g - 0.5 ) ) * ( 1.0 - ( over ? 0.55 : 0.38 ) * max( open.x, open.y ) ); floorC = c; wet = 0.0; rough = over ? 0.20 : 0.34;
    if ( over && dist < 60.0 ) { vec2 u = p / 1.7 + fract( from / 1.7 ), i = floor( u ) + floor( from / 1.7 ); float a = wkHash( i + 21.0 ), r = 0.06 + 2.4 * a;
      if ( a < 0.15 ) c *= 1.0 - 0.34 * ( 1.0 - smoothstep( 20.0, 60.0, dist ) ) * ( 1.0 - smoothstep( 0.1 * r, r + wide, length( ( u - floor( u ) - 0.3 - 0.4 * vec2( wkHash( i.yx + 2.0 ), a * 6.0 ) ) * 1.7 ) + 2.0 * r * ( grain.g - 0.5 ) ) ); }
  } else if ( k == 4 || k == 5 ) {
    c = base * ( 1.0 + ( w.x + w.y > 0.0 ? wkSee : 0.0 ) * ( h - 0.5 ) * 0.09 ) * ( 0.95 + 0.10 * grain.r ); floorC = c * mix( 0.5, 0.76, wkDeep ); c = mix( c, floorC, bed + flank * ( 1.0 - wkDeep ) );
    wet = 0.24; rough = 0.3;
    if ( cut && near > 0.0 ) {
      float r = 0.008 * ( 1.0 + 1.5 * smoothstep( 0.52, 0.80, 0.5 * grain.r + 0.5 * grain.g ) ), f = max( 1.3 * fw.y, r ), to = min( rim.x, rim.y ); vec2 a = near * r / f * max( 1.0 - rim / f, 0.0 );
      slope.y += 1.2 * ( a.y - a.x ); c *= 1.0 + 0.24 * a.x - 0.20 * a.y; rough = 0.62;
      float tool = near * smoothstep( 0.014, 0.020 + wide, to ) * ( 1.0 - smoothstep( 0.30, 0.75, wide / 0.016 ) ), ph = 6.2832 * ( ( p.x + 0.16 * p.y ) / 0.016 + fract( vWkA.z / 0.016 ) + 1.3 * ( grain.g - 0.5 ) + 2.2 * ( grain.r - 0.5 ) + wkHash( vec2( floor( p.y / 0.052 + 0.35 * sin( p.x * 23.0 ) ), 4.0 ) ) ); tool *= 0.25 + 1.2 * grain.r;
      slope.x += 0.20 * tool * cos( ph ); c *= ( 1.0 + 0.07 * tool * sin( ph ) ) * ( 1.0 + near * 0.26 * ( grain.g - 0.5 ) + 0.16 * ( blot.r + grain.r - 1.0 ) - 0.05 * near * smoothstep( 0.014, 0.020 + wide, to ) );
    }
  } else if ( k == 6 ) {
    float oxide = smoothstep(0.61, 0.92, 0.54*blot.g + 0.46*rain);
    float film = max(j, oxide);
    wkRough = mix(wkRough, mix(0.40 + 0.10*blot.r, 0.72, film), shut);
    wkMetal = mix(wkMetal, 0.65 * (1.0 - 0.7 * film), shut);
    c = base * (0.97 + 0.06*grain.r) * (1.0 - mix( 0.55, 0.35, wkDeep )*j - 0.06*oxide); floorC = c; wet = 0.10; rough = 0.025;
    float X = p.x + vWkA.z, bow = X * 1.7 + 0.8 * sin( X * 0.73 ) + 6.2832 * wkHash( vec2( row, 9.0 ) );
    slope += ( blot.ba - 0.5 ) * 0.022 + ( 1.0 - smoothstep( 0.1, 0.5, wide ) ) * ( flatOne ? vec2( 0.006 ) : vec2( 0.012 * cos( bow ), 0.016 * sin( bow ) + 0.030 * ( y - row - 0.5 ) ) );
    if ( near > 0.0 && ! flatOne ) { float s = ( y - floor( y + 0.5 ) ) * 3.2 - 0.0056, show = near * ( 1.0 - smoothstep( 0.003, 0.009, wide ) );
      if ( abs( s ) < 0.045 && show > 0.0 ) { vec2 q = vec2( ( fract( ( p.x + vWkA.z ) / 0.18 ) - 0.5 ) * 0.18, abs( s ) - 0.027 ); float r = length( q ) / 0.0055, head = 1.0 - smoothstep( 0.85, 1.05, r );
        slope -= show * head * 1.1 * vec2( q.x, q.y * ( s < 0.0 ? - 1.0 : 1.0 ) ) / 0.0055; c *= 1.0 - show * 0.35 * ( smoothstep( 0.85, 1.05, r ) - smoothstep( 1.05, 1.8, r ) ); } }
#endif
  } else {
    float thrown = k == 10 ? 0.55 : 0.5 + 0.5 * sin( dot( base, vec3( 41.0, 67.0, 97.0 ) ) );
    c = base * ( 1.0 + mix( 0.12, 0.40, thrown ) * ( grain.r - 0.5 ) ) * ( 1.0 + near * 0.06 * ( grain.g - 0.5 ) ) * ( 1.0 - near * mix( 0.20, 0.50, thrown ) * smoothstep( 0.64, 0.90, grain.r ) ); slope += near * ( blot.ba - 0.5 ) * ( k == 10 ? 0.50 : mix( 0.24, 0.13, thrown ) ) * ( 1.0 - 0.6 * smoothstep( 5.0, 14.0, dist ) );
    wkRough = mix( 0.72, 0.94, thrown ); rough = mix( 0.34, 1.10, thrown ); wet = 0.32;
  }
  if ( ( k == 7 || k == 3 || k == 10 ) && ( slab || ! flatOne ) && dist < 80.0 ) {
    float crack = near * smoothstep( 0.60, 0.76, rain ) * ( 1.0 - smoothstep( 0.3, 1.3, abs( blot.g - 0.47 + 0.005 * ( grain.g - 0.5 ) ) / max( cg, 1e-5 ) ) ) * min( 1.0, 0.0045 / max( wide, 1e-4 ) );
    c *= 1.0 - 0.50 * crack;
    if ( ! slab ) { vec2 q = vec2( p.x + vWkA.z, p.y ) * vec2( 0.2326, 0.3226 ), i = floor( q ); float a = wkHash( i + 1.7 );
    if ( a < ( i.y < 0.5 ? 0.36 : 0.15 ) ) { float b = wkHash( i.yx + 5.1 ); vec2 d = ( abs( q - i - 0.5 - 0.14 * vec2( b - 0.5, 0.5 - b ) ) - vec2( 0.16 + 0.62 * a, 0.12 + 0.20 * b ) ) * vec2( 4.3, 3.1 );
      coat = ( 1.0 - smoothstep( 40.0, 80.0, dist ) ) * ( 1.0 - smoothstep( - 0.03 - wide, 0.03 + wide, max( d.x, d.y ) + 0.04 * ( grain.g - 0.5 ) ) ); c *= 1.0 + coat * ( b < 0.55 ? - 0.10 : 0.09 ); wkRough -= 0.20 * coat; rough *= 1.0 - 0.45 * coat; } }
  }
  if ( j > 0.0 && wkDeep > 0.0 ) {
    float of = bed * clamp( dot( floorC, vec3( 0.2126, 0.7152, 0.0722 ) ) / max( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 ), 0.0, 1.0 / max( bed, 1e-4 ) );
    wkFloor *= of / max( bed, 1e-4 ); wkSide *= ( 1.0 - of ) / max( 1.0 - bed, 1e-4 ); wkAo = 1.0 - wkDeep * ( k == 8 ? 0.42 * of + 0.30 * flank : 0.62 * of + 0.45 * flank );
  } else wkDeep = 0.0;
  float run = ( smoothstep( 0.40, 0.95, rain ) - 0.24 ) * ( 0.70 + 0.60 * smoothstep( 0.25, 0.80, blot.g ) ) * ( k == 7 || k == 3 || k == 10 ? 0.55 : 1.0 );
  if ( flatOne ) run = 0.0; run *= ( 1.0 - 0.8 * coat ) * mix( 0.55, 0.95, smoothstep( 4.0, 22.0, dist ) );
  float damp = slab ? 0.0 : wkWet * smoothstep(-0.45, 0.25, n.y) * (0.32 + 0.68*rain), pool = damp * min( 1.0, j * 1.6 );
  wkRough = mix( clamp( wkRough + shut * ( k == 6 ? 0.06 : 0.17 ) * ( grain.g - 0.5 ), 0.20, 1.0 ), 0.30, 0.8 * shut * damp );
  wkRough = mix( wkRough, 0.24, pool * 0.85 );
  c *= 1.0 - wet * ( run * ( 0.7 + 0.6 * blot.r ) * vec3( 1.06, 1.0, 0.92 ) + 0.63 * damp ) - 0.22 * pool;
  c *= 1.0 - ( k == 6 ? 0.0 : k == 1 || k == 3 ? 0.40 : 0.30 ) * damp * ( 1.0 - smoothstep( 40.0, 160.0, dist ) );
  if ( k == 6 ) c *= 0.975 + 0.05 * blot.g; else c *= mix( vec3( 1.11, 1.10, 1.08 ), vec3( 0.865, 0.885, 0.905 ), smoothstep( 0.22, 0.78, mix( 0.70 * blot.g + 0.30 * rain, 0.5, 0.7 * coat ) ) );
#ifdef WK_HOUSE
  if ( vWkC.z > 0.5 ) { float t = clamp( vHk.w, 0.0, 1.0 ), drip = smoothstep( 0.34, 0.80, rain );
    if ( vWkC.z < 1.5 ) c *= 1.0 - 0.44 * t * t * ( 0.65 + 0.7 * blot.g );
    else if ( vWkC.z < 3.5 ) c *= mix( vec3( 1.0 ), vec3( 0.50, 0.48, 0.42 ), ( 0.62 + 0.10 * vWkC.y ) * smoothstep( 0.10, 1.0, 1.0 - t + 0.7 * ( rain - 0.5 ) ) ) * ( 1.0 - 0.35 * exp( - t * 10.0 ) );
    else c *= 1.0 - ( 0.26 + 0.08 * vWkC.y ) * t * ( 0.08 + 1.05 * drip ); }
#else
  if ( ! flatOne && ! cut && vWkP.y > - 0.06 && vWkP.y < 1.4 ) {
    float y = max( vWkP.y, 0.0 ), sp = 1.0 - smoothstep( 0.0, 0.30 + 0.95 * rain, y );
    c *= mix( vec3( 1.0 ), vec3( 0.66, 0.61, 0.54 ), sp * ( k == 6 ? 0.45 : 0.80 ) ) * ( 1.0 - 0.40 * exp( - y / 0.05 ) );
  }
#endif
  if ( slab ) ; else if ( n.y < - 0.6 ) c *= 0.66; else if ( n.y > 0.6 ) c *= vec3( 0.86, 0.85, 0.80 );
  c = max( c, vec3( 0.0 ) );
  vec2 relief = ( ( grain.ba - 0.5 ) * rough * ( 1.0 - 0.6 * pool ) - slope ) * ( 1.0 - 0.55 * damp );
  wkBump = ( wkT * relief.x + wkB * relief.y ) * ( k == 6 ? 1.0 - smoothstep( 60.0, 140.0, dist ) : near );
#ifndef WK_HOUSE
  wkBump += lean;
#endif
  wkRough = sqrt( sqrt( wkRough * wkRough * wkRough * wkRough + ( k == 6 ? 0.006 : w.x + w.y > 0.0 ? 0.045 : 0.01 ) * smoothstep( 0.001, 0.012, wide ) ) );
  wkShine = k == 6 ? 1.0 - smoothstep( 80.0, 260.0, dist ) : mix( slab ? 0.2 : 0.55, 1.0, damp ) * ( 1.0 - smoothstep( 25.0, 85.0, dist ) );
  c = mix( base, c, shut ); wkF0 = mix( vec3( k == 1 ? 0.020 : 0.034 ), c, wkMetal );
#ifdef LAMBERT
  if ( k == 6 ) c *= 1.0 - 0.55 * wkMetal * wkShine;
#endif
  return c;
}
`,OURS=function(f){return f.replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
totalEmissiveRadiance += wkGlow;`).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
if ( wkIs ) roughnessFactor = wkRough;`).replace("#include <metalnessmap_fragment>",`#include <metalnessmap_fragment>
if ( wkIs ) metalnessFactor = wkMetal;`).replace("#include <aomap_fragment>",`#include <aomap_fragment>
if ( wkIs ) wkSky( normal, normalize( vViewPosition ), reflectedLight );`)};function feed(sh){TEX.value||(TEX.value=noise()),sh.uniforms.wkTex=TEX,sh.uniforms.wkNight=NIGHT,sh.uniforms.wkWet=WET,sh.uniforms.wkAt=POST}function patch(sh,fix){const v=sh.vertexShader,f=sh.fragmentShader;if(v.indexOf("#include <project_vertex>")<0||f.indexOf("#include <color_fragment>")<0||f.indexOf("#include <normal_fragment_maps>")<0&&f.indexOf("#include <normal_fragment_begin>")<0)return;feed(sh),sh.uniforms.wkFix={value:fix},sh.vertexShader=v.replace("#include <common>",`#include <common>
`+V_HEAD).replace("#include <project_vertex>","#include <project_vertex>"+V_BODY);const at=f.indexOf("#include <normal_fragment_maps>")>=0?"#include <normal_fragment_maps>":"#include <normal_fragment_begin>";sh.fragmentShader=OURS(f.replace("void main() {",F_HEAD+"void main() {")).replace("#include <color_fragment>",`#include <color_fragment>
diffuseColor.rgb = wkWall( diffuseColor.rgb );`).replace(at,at+`
if ( wkIs ) normal = normalize( normal + wkBump );`)}const COVER={vars:`varying vec3 vWkP;
varying vec3 vWkN;
flat varying vec4 vWkA;
flat varying vec3 vWkC;
uniform vec3 wkAt;
`,vert:`  { bool up = abs( hN.y ) > 0.6; vec2 t = up ? vec2( 1.0, 0.0 ) : floor( normalize( hT.xz ) * 4096.0 + 0.5 ) / 4096.0;
    vWkP = hA * transformed + ( hO - wkAt ); vWkN = hN; vWkA = vec4( t, dot( wkAt.xz, t ), hK ); if ( up ) { vWkA.y = wkAt.z; if ( hK > 0.5 ) vWkA.w += 16.0; } vWkC = vec3( dot( wkAt.xz, hB.xz ) + hY, hW, hZ ); }
`,none:`vWkP = vec3( 0.0 ); vWkN = vec3( 0.0, 1.0, 0.0 ); vWkA = vec4( 0.0 ); vWkC = vec3( 0.0 );
`,frag:function(sh,head,other){feed(sh),sh.fragmentShader=OURS(sh.fragmentShader.replace("void main() {",`#define WK_HOUSE
`+head+`
`+F_HEAD+"void main() {")).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
if ( vWkA.w > 0.5 ) { diffuseColor.rgb = wkWall( diffuseColor.rgb ); normal = normalize( normal + wkBump ); } else `+other)}};function wear(m,kind){const prev=OWN.call(m,"onBeforeCompile")?m.onBeforeCompile:null,key=OWN.call(m,"customProgramCacheKey")?m.customProgramCacheKey():"",fix=kind??-1;return m._cbzWallSkin=!0,m.onBeforeCompile=function(sh,r){prev&&prev.call(this,sh,r),patch(sh,fix)},m.customProgramCacheKey=function(){return key+"|wall9"+(LOW?"l":"")},m}const STAND={key:"wall",attrs:[],put:null,mat:function(){return this.made||(this.made=wear(new THREE.MeshLambertMaterial({color:16777215,vertexColors:!0})),this.made.name="walls that stand still",this.made._shared=!0),this.made}},mats=new Map;CBZ.wallSkin={KIND,LIT,night:function(n){NIGHT.value=n},noise,stand:STAND,cover:COVER,wear,kindOf:function(m){return m&&m._cbzWK||0},mat:function(hex,kind,vc){const k=hex*32+(kind|0)*2+(vc?1:0);let m=mats.get(k);return m||(m=new THREE.MeshLambertMaterial({color:hex,vertexColors:!!vc}),m._shared=!0,m._cbzWK=kind|0,wear(m,kind|0),mats.set(k,m),m)}}})();

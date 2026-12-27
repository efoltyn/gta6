(function(){"use strict";const CBZ=window.CBZ=window.CBZ||{},OWN=Object.prototype.hasOwnProperty,LOW=CBZ.deviceClass==="phone",U={glNight:{value:0},glIn:{value:0}},V_HEAD=`varying vec3 vGlP;
varying vec3 vGlN;
varying vec2 vGlU;
flat varying vec4 vGlH;
`,V_BODY=`
{
#ifdef USE_INSTANCING
  mat4 glM = modelMatrix * instanceMatrix;
#else
  mat4 glM = modelMatrix;
#endif
  vGlP = ( glM * vec4( transformed, 1.0 ) ).xyz;
  float glX = length( glM[0].xyz ), glZ = length( glM[2].xyz ); bool glT = glX > glZ;
  vec3 glC = glM[3].xyz, glN = normalize( glT ? glM[2].xyz : glM[0].xyz );
  vGlN = dot( glN, cameraPosition - glC ) < 0.0 ? - glN : glN;
  vec3 glD = vGlP - glC; vGlU = vec2( dot( glD, vec3( vGlN.z, 0.0, - vGlN.x ) ), glD.y );
  vec3 glQ = floor( glC * 8.0 + 0.5 );
  vGlH = fract( sin( vec4( dot( glQ, vec3( 0.1271, 0.3117, 0.0747 ) ), dot( glQ, vec3( 0.2695, 0.1833, 0.2461 ) ), dot( glQ, vec3( 0.1133, 0.2719, 0.1241 ) ), dot( glQ, vec3( 0.0373, 0.4591, 0.3013 ) ) ) ) * 4375.5453 );
}
`,F_HEAD=`varying vec3 vGlP;
varying vec3 vGlN;
varying vec2 vGlU;
flat varying vec4 vGlH;
uniform float glNight;
uniform float glIn;
`+(LOW?`#define GLASS_LOW
`:"")+`float glHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1130 ) ); float q = dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y + q ) * ( p.x * 17.0 + q ) ); }
vec4 glPane() {
  vec3 n = normalize( vGlN ), T = vec3( n.z, 0.0, - n.x ), v = normalize( vGlP - cameraPosition );
  vec2 sag = vGlU * ( vGlH.xy - 0.5 ) * 0.010;
  vec3 m = normalize( n + T * ( ( vGlH.z - 0.5 ) * 0.012 + sag.x ) + vec3( 0.0, ( vGlH.w - 0.5 ) * 0.010 + sag.y, 0.0 ) );
  float c = clamp( - dot( v, m ), 0.0, 1.0 ), F = 0.05 + 0.95 * pow( 1.0 - c, 4.0 );
  vec3 r = reflect( v, m ); float out1 = max( dot( r, n ), 0.02 );
  vec3 sky = vec3( 0.5 ), gnd = vec3( 0.25 ), sun = vec3( 0.0 ); float glint = 0.0;
#if NUM_HEMI_LIGHTS > 0
  sky = hemisphereLights[ 0 ].skyColor; gnd = hemisphereLights[ 0 ].groundColor;
#endif
#if NUM_DIR_LIGHTS > 0
  sun = directionalLights[ 0 ].color; glint = pow( max( dot( ( viewMatrix * vec4( r, 0.0 ) ).xyz, directionalLights[ 0 ].direction ), 0.0 ), 900.0 );
#endif
  vec3 zen = sky * vec3( 0.95, 1.18, 1.45 ), hor = zen;
#ifdef USE_FOG
  hor = mix( fogColor, zen, 0.25 );
#endif
  float up = max( r.y, 0.0 );
  vec3 col = mix( hor, zen, smoothstep( 0.0, 0.55, up ) );
#ifndef GLASS_LOW
  { vec2 q = r.xz / ( up + 0.18 ) * 1.4; float w = sin( q.x * 2.1 + sin( q.y * 1.7 ) ) * sin( q.y * 2.6 + sin( q.x * 1.3 + 1.0 ) ); col += ( hor + sun * 0.12 ) * 0.22 * smoothstep( 0.05, 0.7, w ) * smoothstep( 0.02, 0.3, up ); }
#endif
  float t = 23.0 / out1; vec2 h = vec2( dot( vGlP + r * t, T ), vGlP.y + r.y * t );
  float blur = clamp( ( t - 60.0 ) / 240.0, 0.0, 1.0 );
  vec2 lot = vec2( floor( h.x / 19.0 + 0.31 * sign( n.x + n.z ) ), n.x * 3.0 + n.z * 7.0 );
  float k = glHash( lot + 11.0 ), top = 9.0 + 26.0 * k * k + 6.0 * glHash( lot + 3.0 );
  float house = smoothstep( 0.15 + 2.0 * blur, 0.0, h.y - top );
  vec3 lit = sky * 0.75 + sun * 0.22;
  float k2 = glHash( lot + 5.0 ); vec3 wall = ( k2 < 0.4 ? vec3( 0.25, 0.12, 0.08 ) : k2 < 0.75 ? vec3( 0.42, 0.38, 0.31 ) : vec3( 0.22, 0.23, 0.25 ) ) * lit;
  vec2 g = vec2( h.x / ( 2.3 + k ), h.y / 3.4 ), gf = fract( g );
  float win = smoothstep( 0.20, 0.26, gf.x ) * smoothstep( 0.80, 0.74, gf.x ) * smoothstep( 0.24, 0.29, gf.y ) * smoothstep( 0.86, 0.81, gf.y );
  vec3 pane = mix( lit * 0.10 + hor * 0.12, vec3( 1.0, 0.72, 0.42 ) * 0.55, glNight * step( 0.62, glHash( floor( g ) + lot ) ) );
  blur = max( blur, smoothstep( 0.45, 0.80, c ) );
  wall = mix( mix( wall, pane, win ), mix( wall, pane, 0.33 ), blur );
  col = mix( col, wall, house );
  float road = smoothstep( 0.4, - 0.4, h.y ); col = mix( col, gnd * 0.75 + sun * 0.10 + vec3( 0.05, 0.035, 0.018 ) * glNight, road );
  col += sun * glint * 6.0 * ( 1.0 - house );
  F *= 1.0 - 0.72 * glIn;
  float thru = ( 1.0 - F ) * 0.90; vec3 film = ( sky * 0.5 + sun * 0.06 ) * 0.045 * ( 1.0 - 0.8 * glIn );
  float a = 1.0 - thru; return vec4( ( col * F + film ) / a, a );
}
`;function patch(sh){const v=sh.vertexShader,f=sh.fragmentShader;v.indexOf("#include <project_vertex>")<0||f.indexOf("#include <opaque_fragment>")<0||(sh.uniforms.glNight=U.glNight,sh.uniforms.glIn=U.glIn,sh.vertexShader=v.replace("#include <common>",`#include <common>
`+V_HEAD).replace("#include <project_vertex>","#include <project_vertex>"+V_BODY),sh.fragmentShader=f.replace("void main() {",F_HEAD+"void main() {").replace("#include <opaque_fragment>",`#include <opaque_fragment>
gl_FragColor = glPane();`))}function wear(m){if(!m||m._cbzGlassWorn)return m;const prev=OWN.call(m,"onBeforeCompile")?m.onBeforeCompile:null,key=OWN.call(m,"customProgramCacheKey")?m.customProgramCacheKey():"";return m._cbzGlassWorn=!0,m.onBeforeCompile=function(sh,r){prev&&prev.call(this,sh,r),patch(sh)},m.customProgramCacheKey=function(){return key+"|glass2"+(LOW?"l":"")},m.userData=Object.assign({},m.userData,{cbzInstanceBounded:"in its box"}),m}CBZ.windowGlass={wear,night:function(n){U.glNight.value=n}},CBZ.onUpdate&&CBZ.onUpdate(.35,function(){const p=CBZ.lightRig&&CBZ.lightRig.place;U.glIn.value=p?Math.max(p.inside||0,p.room||0):0})})();

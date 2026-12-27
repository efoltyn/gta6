(function(){"use strict";const CBZ=window.CBZ,THREE=window.THREE;if(!CBZ||!THREE||!THREE.MeshStandardMaterial)return;const CFG=CBZ.CONFIG=CBZ.CONFIG||{};CFG.ALPINE_SKIN_DETAIL==null&&(CFG.ALPINE_SKIN_DETAIL=1);const _detailU={value:1};function tick(){const v=+CFG.ALPINE_SKIN_DETAIL;_detailU.value=Number.isFinite(v)?Math.max(0,Math.min(2,v)):1}let hooked=!1;const GLSL_NOISE=["float alpHash( vec2 p ) {","  p = fract( p * vec2( 443.897, 441.423 ) );","  p += dot( p, p.yx + 19.19 );","  return fract( ( p.x + p.y ) * p.x );","}","float alpVn( vec2 p ) {","  vec2 i = floor( p ), f = fract( p );","  f = f * f * ( 3.0 - 2.0 * f );","  return mix( mix( alpHash( i ), alpHash( i + vec2( 1.0, 0.0 ) ), f.x ),","              mix( alpHash( i + vec2( 0.0, 1.0 ) ), alpHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );","}","float alpRidge( vec2 p ) { return 1.0 - abs( 2.0 * alpVn( p ) - 1.0 ); }","float alpFbm( vec2 p ) {","  float s = 0.0, a = 0.5;","  for ( int i = 0; i < 4; i ++ ) { s += a * alpVn( p ); p = p * 2.03 + vec2( 17.1, 9.7 ); a *= 0.5; }","  return s * 1.0667;","}","float alpRelief( vec2 xz, float snowW, float vegW, float fine, float mid, float far ) {","  float rock = alpRidge( xz * 0.09 ) * 0.55 * mid","             + alpRidge( xz * 0.31 ) * 0.30 * fine","             + alpVn( xz * 1.10 ) * 0.15 * fine;","  float snow = alpVn( xz * 0.16 ) * 0.50 * mid * far;","  float veg = alpVn( xz * 0.17 ) * 0.55 * mid + alpVn( xz * 0.45 ) * 0.45 * fine;","  rock = mix( rock, veg * 0.9, vegW );","  return mix( rock, snow * 0.55, snowW );","}","float alpRunnel( vec2 uy, float fine ) {","  float a = alpRidge( vec2( uy.x * 0.11, uy.y * 0.012 ) );","  float b = alpRidge( vec2( uy.x * 0.33 + 5.1, uy.y * 0.035 ) );","  return a * 0.68 + mix( 0.5, b, fine ) * 0.32;","}"].join(`
`);CBZ.alpineSkin=function(opts){opts=opts||{};const step=opts.step==null?16:+opts.step,scale=opts.scale==null?1:+opts.scale,snow=new THREE.Color(opts.snow==null?15002094:opts.snow),fineFar=opts.fineFar==null?700:+opts.fineFar,midFar=opts.midFar==null?3600:+opts.midFar,mat=new THREE.MeshStandardMaterial({color:16777215,vertexColors:!0,flatShading:!1,fog:!0,roughness:.92,metalness:0,envMapIntensity:.35,polygonOffset:!0,polygonOffsetFactor:1,polygonOffsetUnits:2});return mat.userData=mat.userData||{},mat.userData.alpineSkin=!0,mat.onBeforeCompile=function(sh){const LIN_GLSL=CBZ.GROUND_LIN_GLSL||"",LIN_CALL=LIN_GLSL?`  diffuseColor.rgb = gndLin( diffuseColor.rgb );
`:"",SNOW=CBZ.snowLook;SNOW&&Object.assign(sh.uniforms,SNOW.uniforms),sh.uniforms.uAlpDetail=_detailU,sh.uniforms.uAlpStep={value:step},sh.uniforms.uAlpScale={value:scale},sh.uniforms.uAlpSnow={value:snow},sh.uniforms.uAlpFar={value:new THREE.Vector2(fineFar,midFar)};const vSrc=sh.vertexShader,fSrc=sh.fragmentShader;if(vSrc.indexOf("#include <common>")<0||vSrc.indexOf("#include <project_vertex>")<0||fSrc.indexOf("#include <color_fragment>")<0||fSrc.indexOf("#include <normal_fragment_maps>")<0||fSrc.indexOf("#include <roughnessmap_fragment>")<0)return;sh.vertexShader=vSrc.replace("#include <common>",`#include <common>
attribute vec4 aMat;
varying vec4 vAlpMat;
varying vec3 vAlpWPos;
varying vec3 vAlpWNrm;`).replace("#include <project_vertex>",`#include <project_vertex>
  vAlpMat = aMat;
  vAlpWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  vAlpWNrm = normalize( mat3( modelMatrix ) * normal );`);let fs=fSrc.replace("#include <common>",`#include <common>
varying vec4 vAlpMat;
varying vec3 vAlpWPos;
varying vec3 vAlpWNrm;
uniform float uAlpDetail;
uniform float uAlpStep;
uniform float uAlpScale;
uniform vec3 uAlpSnow;
uniform vec2 uAlpFar;
`+GLSL_NOISE+`
`+LIN_GLSL+(SNOW?SNOW.decl+`vec3 alpSnDn = vec3( 0.0 );
`:"")+"float alpSnowMask = 0.0; float alpFine = 1.0; float alpMid = 1.0; vec2 alpG = vec2( 0.0 ); vec3 alpRn = vec3( 0.0 );");fs=fs.replace("#include <color_fragment>",`#include <color_fragment>
{
`+LIN_CALL+`  float alpD = length( vViewPosition );
  alpFine = ( 1.0 - smoothstep( uAlpFar.x * 0.25, uAlpFar.x, alpD ) ) * min( uAlpDetail, 1.0 );
  alpMid = ( 1.0 - smoothstep( uAlpFar.y * 0.20, uAlpFar.y, alpD ) ) * min( uAlpDetail, 1.0 );
  vec2 xz = vAlpWPos.xz / uAlpScale;
  float cov = clamp( vAlpMat.x, 0.0, 1.0 );
  float rockW = clamp( vAlpMat.y, 0.0, 1.0 );
  float vegW = clamp( vAlpMat.z, 0.0, 1.0 ) * ( 1.0 - rockW );
  float snowGuess = smoothstep( 0.35, 0.65, cov );
  float e = max( 0.35, alpD * 0.0016 ) / uAlpScale;
  float alpFar = smoothstep( 60.0, 220.0, alpD );
  float h0 = alpRelief( xz, snowGuess, vegW, alpFine, alpMid, alpFar );
  float hx = alpRelief( xz + vec2( e, 0.0 ), snowGuess, vegW, alpFine, alpMid, alpFar );
  float hz = alpRelief( xz + vec2( 0.0, e ), snowGuess, vegW, alpFine, alpMid, alpFar );
  alpG = vec2( hx - h0, hz - h0 ) / e;
  float drift = alpFbm( xz * 0.055 ) - 0.5;
  float frayed = alpVn( xz * 0.42 ) - 0.5;
  float cov2 = cov + ( drift * 0.62 + frayed * 0.22 ) * mix( 0.6, 1.0, alpMid );
  float snowM = smoothstep( 0.40, 0.60, cov2 );
  float rib = smoothstep( 0.35, 1.15, length( alpG ) * ( 0.55 + 0.45 * rockW ) );
  snowM *= 1.0 - 0.85 * rib * ( 1.0 - cov * cov ) * uAlpDetail;
  vec3 nW = normalize( vAlpWNrm );
  float steep = smoothstep( 0.24, 0.52, 1.0 - nW.y ) * alpMid * uAlpDetail;
  float runnel = 0.5;
  if ( steep > 0.001 ) {
    vec2 wxz = vec2( nW.x * nW.x, nW.z * nW.z ); wxz /= max( 1e-4, wxz.x + wxz.y );
    float yy = vAlpWPos.y / uAlpScale;
    float er = max( 0.5, alpD * 0.002 ) / uAlpScale;
    float rX = alpRunnel( vec2( xz.y, yy ), alpFine ), rZ = alpRunnel( vec2( xz.x, yy ), alpFine );
    float gX = ( alpRunnel( vec2( xz.y + er, yy ), alpFine ) - rX ) / er;
    float gZ = ( alpRunnel( vec2( xz.x + er, yy ), alpFine ) - rZ ) / er;
    runnel = rX * wxz.x + rZ * wxz.y;
    alpRn = vec3( - gZ * wxz.y, 0.0, - gX * wxz.x ) * 0.30 * steep;
    float hold = smoothstep( 0.18, 0.50, 1.0 - runnel );
    snowM *= mix( 1.0, hold, 0.75 * steep * ( 1.0 - cov * cov ) );
  }
  alpSnowMask = snowM;
  float bed = fract( ( vAlpWPos.y + ( alpVn( xz * 0.012 ) - 0.5 ) * uAlpStep * 3.0 + ( alpVn( xz * 0.06 ) - 0.5 ) * uAlpStep * 0.8 ) / uAlpStep );
  float bedMask = smoothstep( 0.30, 0.70, alpVn( xz * 0.025 + 7.0 ) );
  float contact = max( smoothstep( 0.86, 0.98, bed ), 1.0 - smoothstep( 0.02, 0.10, bed ) );
  float grain = mix( 0.5, alpVn( xz * 0.35 ), alpMid ) * 0.6 + mix( 0.5, alpVn( xz * 1.5 ), alpFine ) * 0.4;
  float crack = pow( alpRidge( xz * 0.20 ), 6.0 ) * 0.7 + pow( alpRidge( xz * 0.75 ), 8.0 ) * 0.3;
  float rockMod = ( 0.74 + 0.52 * grain ) * ( 1.0 - 0.20 * contact * bedMask * alpMid ) * ( 1.0 - 0.42 * crack * alpFine );
  rockMod *= mix( 1.0, 0.70 + 0.55 * runnel, steep );
  rockMod *= 1.0 - 0.22 * contact * steep * ( 1.0 - bedMask * 0.5 );
  float scree = rockW * ( 1.0 - steep ) * smoothstep( 0.08, 0.22, 1.0 - nW.y ) * alpMid;
  rockMod *= mix( 1.0, 1.10 + 0.14 * ( alpVn( xz * 2.3 ) - 0.5 ) * alpFine, scree );
  rockMod = mix( 1.0, rockMod, uAlpDetail );
  float mottle = alpFbm( xz * 0.030 );
  float clump = mix( 0.5, alpVn( xz * 0.13 ) * 0.6 + alpVn( xz * 0.28 ) * 0.4, alpMid );
  float crowns = alpVn( xz * 0.55 ) * 0.5 + alpVn( xz * 1.3 ) * 0.5;
  float vegMod = ( 0.34 + 0.95 * mottle ) * ( 0.55 + 0.90 * clump ) * ( 0.78 + 0.44 * crowns * alpFine + 0.22 * ( 1.0 - alpFine ) );
  vegMod = mix( 1.0, vegMod, uAlpDetail );
  vec3 vegTint = mix( vec3( 1.0 ), vec3( 0.80, 0.98, 0.72 ), vegW * uAlpDetail );
  vec3 base = diffuseColor.rgb * mix( 1.0, rockMod, rockW ) * mix( 1.0, vegMod, vegW ) * vegTint;
`+(SNOW?`  diffuseColor.rgb = base; alpSnDn = vec3( 0.0 );
  if ( snowM > 0.004 ) cbzSnow( diffuseColor.rgb, alpSnDn, vAlpWPos, nW, alpD, snowM, 0.0 );
`:`  diffuseColor.rgb = mix( base, uAlpSnow, snowM );
`)+"}"),fs=fs.replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
roughnessFactor = mix( 0.93, `+(SNOW?"mix( 0.78, 0.34, smoothstep( 0.90, 0.995, cbzSnF ) )":"0.66")+", alpSnowMask );"),fs=fs.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
{
  float amp = mix( 1.35, 0.75, alpSnowMask ) * uAlpDetail;
  vec3 nP = normalize( vAlpWNrm + vec3( - alpG.x, 0.0, - alpG.y ) * amp + alpRn * ( 1.0 - 0.6 * alpSnowMask ) );
  normal = normalize( normal + mat3( viewMatrix ) * ( nP - vAlpWNrm`+(SNOW?" + alpSnDn":"")+` ) );
}`),SNOW&&(fs=fs.replace("#include <lights_fragment_end>",`#include <lights_fragment_end>
if ( alpSnowMask > 0.004 ) cbzSnowLight( reflectedLight.directDiffuse, reflectedLight.indirectDiffuse, reflectedLight.directSpecular, vAlpWPos, normalize( vAlpWNrm ), length( vViewPosition ), alpSnowMask );`)),fs.indexOf("#include <aomap_fragment>")>=0&&(fs=fs.replace("#include <aomap_fragment>",`#include <aomap_fragment>
{
  float alpAo = 1.0 - 0.38 * clamp( vAlpMat.w, 0.0, 1.0 );
  reflectedLight.indirectDiffuse *= alpAo;
  reflectedLight.indirectSpecular *= alpAo;
}`)),sh.fragmentShader=fs},mat.customProgramCacheKey=function(){return"alpine2|"+(CBZ.snowLook?CBZ.snowLook.key:"")},CBZ.gfxRegisterPbr&&CBZ.gfxRegisterPbr(mat),!hooked&&CBZ.onAlways&&(hooked=!0,CBZ.onAlways(91.7,tick)),mat}})();

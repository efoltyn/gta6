"use strict";(function(){const CBZ=window.CBZ,THREE=window.THREE;if(!CBZ||!THREE)return;const N=10,NEAR2=60*60,BODIES=40,KIND={bite:0,claw:1,hole:2,blunt:3,stain:4,slash:5},T={value:0},BODY=[],AUD={strikes:0,marks:0,merged:0,far:0,missed:0,ms:0,msMax:0,warmed:0},clamp=(v,a,b)=>v<a?a:v>b?b:v,DECL=`
#define BG_N ${N}
uniform int uBgN; uniform float uBgT; uniform float uBgS;
uniform vec4 uBgA[BG_N]; uniform vec4 uBgB[BG_N]; uniform vec4 uBgC[BG_N]; uniform vec4 uBgD[BG_N]; uniform vec4 uBgE[BG_N];
varying vec3 vBgP; varying vec3 vBgV;
float bgWet, bgCav, bgSoak;
float bgHash(vec3 p){ p = fract(p * .3183099 + vec3(.11, .17, .13)); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bgNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(bgHash(i), bgHash(i + vec3(1,0,0)), f.x), mix(bgHash(i + vec3(0,1,0)), bgHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bgHash(i + vec3(0,0,1)), bgHash(i + vec3(1,0,1)), f.x), mix(bgHash(i + vec3(0,1,1)), bgHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
// the opening, 0 whole .. 1 open, on the wound's own plane in units of its half size
float bgShape(vec2 p, float k, float sev, float sd){
  float n = bgNoise(vec3(p * 3.1, sd)) - .5, n2 = bgNoise(vec3(p * 9.0, sd + 7.)) - .5;
  if (k < .5) {
    float a = length(p * vec2(.86, 1.16)) + n * .62 + n2 * .26;
    float cav = smoothstep(.10, -.12, a - .78 * sev);
    vec2 q = abs(p) - vec2(.52, .80); q.y += .16 * n2;
    float pu = smoothstep(.17, .07, length(q * vec2(1.0, .5)));
    vec2 q2 = abs(p) - vec2(.17, .92);
    pu = max(pu, .75 * smoothstep(.10, .04, length(q2 * vec2(1., .7))));
    return max(cav, pu);
  }
  if (k < 1.5) {
    float yy = p.y / .27 + (bgNoise(vec3(p.x * 2.2, sd, 1.)) - .5) * .7, id = floor(yy + 2.);
    if (id < 0. || id > 3.) return 0.;
    float l = 1. - .42 * bgHash(vec3(id, sd, 3.)), x = (p.x + .2 * (bgHash(vec3(id, sd, 9.)) - .5)) / l;
    float w = .30 * sev * sqrt(max(0., 1. - x * x)) * (.62 + .9 * bgNoise(vec3(p.x * 7., id, sd)));
    return smoothstep(w, w * .45 - .02, abs(fract(yy) - .5) + n2 * .10) * step(.01, w);
  }
  if (k < 2.5) return smoothstep(.09, -.10, length(p * vec2(1., .86)) + n * .30 + n2 * .10 - .52);
  if (k < 3.5) {
    float w = .15 * sev * smoothstep(.62, .2, abs(p.x));
    return smoothstep(w, w * .3 - .01, abs(p.y + (bgNoise(vec3(p.x * 3., sd, 2.)) - .5) * .8) + n2 * .08) * step(.02, w);
  }
  if (k < 4.5) return 0.;
  float w5 = .20 * sqrt(max(0., 1. - p.x * p.x)) * (.6 + .8 * bgNoise(vec3(p.x * 5., 2., sd)));
  return smoothstep(w5, w5 * .4 - .02, abs(p.y + n * .22)) * step(.01, w5);
}
void bgBody(inout vec3 col, inout vec3 nrm, vec3 vp){
  bgWet = 0.; bgCav = 0.; bgSoak = 0.;
  if (uBgN < 1) return;
  vec3 P = vBgP * uBgS, V = normalize(vBgV);
  float H = 0., bruise = 0., dry = 1., deep = 0., rim = 0., thick = 0.;
  float px = length(fwidth(P)), fine = clamp(1.35 - px * 46., 0., 1.), fine2 = clamp(1.5 - px * 40., 0., 1.), fine3 = clamp(1.5 - px * 20., 0., 1.);     // (detail smaller than a pixel is not drawn)
  float fi = mix(.5, bgNoise(P * 46.), fine), md = bgNoise(P * 13.), str = 0.;
  for (int i = 0; i < BG_N; i++) {
    if (i >= uBgN) break;
    vec4 A = uBgA[i], B = uBgB[i], C = uBgC[i], D = uBgD[i], E = uBgE[i];
    vec3 d = P - A.xyz; float r = A.w, reach = r * 1.7 + D.x * 1.6 + D.y;
    if (dot(d, d) > reach * reach) continue;
    float age = max(0., uBgT - C.w), g = 1. - exp(-age * .32), al = dot(d, C.xyz);
    vec3 h = d - C.xyz * al;
    float hl = length(h), dn = exp(-age / 55.);
    // soaked in: long down the coat, short up it, its edge drawn out in clumps
    float sr = (r * .55 + D.x * (.25 + .75 * g)) * (.72 + .56 * md);
    float q = length(vec2(hl, al * (al > 0. ? .55 : 1.15)));
    float comb = mix(.5, bgNoise(vec3(h * 60. + C.xyz * al * 9.) + D.w), fine2);
    float s = smoothstep(sr * 1.05, sr * .55, q + (comb - .5) * sr * .75);
    // and it runs: a few lanes, each its own length
    float ln = mix(.5, bgNoise(h * 34. + D.w), fine3), rl = D.y * g * (.25 + 1.1 * bgNoise(h * 15. + D.w * 3.));
    float rn = smoothstep(.54, .66, ln) * step(0., al) * smoothstep(rl, rl * .88 - .002, al) * smoothstep(sr + r * .5, sr * .5, hl);
    s = max(s, rn);
    float tk = max(rn, smoothstep(sr * .75, sr * .2, q)) * D.z;
    // (what rubbed off on the one that did it: a wet film, thickest where it went in)
    if (B.w > 3.5 && B.w < 4.5) { s *= smoothstep(.95, .25, q / (sr * 1.1)) * smoothstep(.30, .72, bgNoise(P * 26. + D.w) * .8 + fi * .35) * .62; tk *= .3; }
    bgSoak = max(bgSoak, s); thick = max(thick, tk);
    if (s > .05) dry = min(dry, 1. - dn);
    // the opening itself
    vec3 nn = E.xyz, tt = B.xyz, bb = cross(nn, tt);
    float z = dot(d, nn), gate = smoothstep(-r * 1.5, -r * .7, z);
    if (B.w > 2.5 && B.w < 3.5) bruise = max(bruise, gate * smoothstep(r * 1.5, r * .4, length(d) + (md - .5) * r * .8) * (.35 + .65 * g));
    if (gate < .01 || E.w <= 0.) continue;
    vec2 uv = vec2(dot(d, tt), dot(d, bb)) / r;
    if (dot(uv, uv) > 2.6) continue;
    float c = bgShape(uv, B.w, D.z, D.w) * gate;
    if (c > .003) {
      vec2 vv = vec2(dot(V, tt), dot(V, bb)) / max(.35, dot(V, nn));
      float fl = bgShape(uv - vv * E.w / r * .9, B.w, D.z, D.w);
      if (c > bgCav) { str = bgNoise(vec3(uv.x * 3., uv.y * 26., D.w)); deep = fl; rim = c; }
      bgCav = max(bgCav, c); H -= c * E.w * (.55 + .25 * str * fine);
    }
    // the lip stands up round it
    float lip = bgShape(uv * .86, B.w, D.z, D.w) * gate; H += max(0., lip - c) * E.w * .28;
    thick = max(thick, lip * .8);
  }
  if (bgSoak < .004 && bgCav < .004 && bruise < .004) return;
  float wet = (1. - dry);
  col = mix(col, col * vec3(.52, .30, .34), bruise * .75 * (1. - bgSoak));
  vec3 blood = mix(vec3(.205, .006, .008), vec3(.085, .017, .013), dry * .85);
  blood *= mix(1.12, .62, thick) * (.78 + .44 * fi);
  // thin at its edge it only dyes what it lies on; thick it hides it
  vec3 dyed = col * mix(vec3(.40, .055, .05), vec3(.32, .13, .10), dry) + blood * .25;
  col = mix(col, mix(dyed, blood, smoothstep(.35, .95, bgSoak * (.55 + .6 * thick) + (fi - .5) * .35)), smoothstep(.02, .5, bgSoak));
  if (bgCav > .003) {
    vec3 muscle = mix(vec3(.17, .013, .013), vec3(.075, .004, .006), str * .8 + .2 * fi);
    vec3 fat = mix(vec3(.17, .016, .015), mix(vec3(.30, .12, .085), vec3(.17, .02, .018), smoothstep(.2, .6, md)), fine3);
    vec3 fl = mix(vec3(.018, .001, .002), muscle, smoothstep(.1, .85, deep));
    fl = mix(fat, fl, smoothstep(.25, .62, rim + (fi - .5) * .25));
    col = mix(col, fl, smoothstep(.04, .3, bgCav));
  }
  H += bgSoak * (comb_(P) - .5) * .003 * fine;
  H *= fine3;
  vec3 sx = dFdx(vp), sy = dFdy(vp), R1 = cross(sy, nrm), R2 = cross(nrm, sx);
  float det = dot(sx, R1); vec3 gr = sign(det) * (dFdx(H) * R1 + dFdy(H) * R2);
  vec3 nb = abs(det) * nrm - gr; float nl = length(nb);
  if (nl > 1e-12) nrm = normalize(mix(nrm, nb / nl, .7));
  bgWet = max(bgCav * .6, smoothstep(.25, .9, bgSoak) * (.30 + .7 * thick) * wet) * (.35 + .65 * fine3);
}
`.replace("void bgBody",`float comb_(vec3 p){ return bgNoise(p * vec3(70., 26., 70.)); }
void bgBody`),V_DECL=`varying vec3 vBgP; varying vec3 vBgV;
`,V_MAIN=`
vBgP = position;
{ mat3 bgM = mat3(modelViewMatrix);
#ifdef USE_SKINNING
  bgM = bgM * mat3(bindMatrixInverse * skinMatrix * bindMatrix);
#endif
  vBgV = -mvPosition.xyz * bgM; }
`,F_SHINE=`
if (bgWet > .003) {
  vec3 bgE = normalize(vViewPosition);
  float bgF = pow(1. - clamp(dot(normal, bgE), 0., 1.), 4.);
  outgoingLight += bgWet * bgF * vec3(.13, .15, .17);
#if NUM_DIR_LIGHTS > 0
  vec3 bgHv = normalize(directionalLights[0].direction + bgE);
  float bgLit = clamp(dot(reflectedLight.directDiffuse, vec3(1.)) / (dot(diffuseColor.rgb, vec3(1.)) + .04) * 2.2, 0., 1.);
  float bgNh = max(0., dot(normal, bgHv));
  outgoingLight += bgWet * bgLit * (pow(bgNh, 70.) * .24 + pow(bgNh, 14.) * .10) * vec3(1., .93, .88);
#endif
}
`;function dress(mat){const ud=mat.userData;mat.userData={};let c;try{c=mat.clone()}finally{mat.userData=ud}c.userData=ud;const U=blank(),own=mat.onBeforeCompile,key=mat.customProgramCacheKey?mat.customProgramCacheKey():"";return c.onBeforeCompile=function(s,r){own&&own.call(mat,s,r),Object.assign(s.uniforms,U),s.vertexShader=s.vertexShader.replace("#include <common>",`#include <common>
`+V_DECL).replace("#include <project_vertex>",`#include <project_vertex>
`+V_MAIN),s.fragmentShader=s.fragmentShader.replace("#include <common>",`#include <common>
`+DECL).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
bgBody(diffuseColor.rgb, normal, -vViewPosition);`).replace("#include <opaque_fragment>",F_SHINE+"#include <opaque_fragment>")},c.customProgramCacheKey=function(){return"bg|"+key},c._bg={U,from:mat},c}const FUR=`
void bgFur(){
  if (uBgN < 1) return;
  vec3 P = vBgP * uBgS;
  for (int i = 0; i < BG_N; i++) {
    if (i >= uBgN) break;
    vec4 A = uBgA[i], B = uBgB[i], D = uBgD[i], E = uBgE[i];
    if (E.w <= 0.) continue;
    vec3 d = P - A.xyz; vec2 uv = vec2(dot(d, B.xyz), dot(d, cross(E.xyz, B.xyz))) / A.w;
    if (dot(uv, uv) > 3.4 || dot(d, E.xyz) < -A.w * 1.2) continue;
    if (bgShape(uv * .9, B.w, D.z, D.w) > .10) discard;
    if (vCoH > .4 && bgShape(uv * .72, B.w, D.z, D.w) > .10) discard;
  }
}
`;function blank(){const U={uBgN:{value:0},uBgT:T,uBgS:{value:1}};for(const k of"ABCDE")U["uBg"+k]={value:Array.from({length:N},()=>new THREE.Vector4(0,0,0,0))};return U}const WHOLE=blank();function shear(mat,U){if(!mat||mat._bgFur===U)return;const had=mat._bgFur;if(mat._bgFur=U,!had){const own=mat.onBeforeCompile,key=mat.customProgramCacheKey();mat.onBeforeCompile=function(s,r){own.call(mat,s,r),Object.assign(s.uniforms,mat._bgFur),s.vertexShader=s.vertexShader.replace("#include <common>",`#include <common>
`+V_DECL).replace("#include <skinning_vertex>",`vBgP = transformed; vBgV = vec3(0.);
#include <skinning_vertex>`),s.fragmentShader=s.fragmentShader.replace("#include <common>",`#include <common>
`+DECL+FUR).replace("#include <clipping_planes_fragment>",`#include <clipping_planes_fragment>
bgFur();`)},mat.customProgramCacheKey=function(){return"bgf|"+key}}mat.needsUpdate=!0}const coatOf=a=>CBZ.coat&&a&&a.beast!==void 0&&a.group?CBZ.coat.rec(a):null;function shearBody(a){const c=a._coat;if(!(!c||!c.own||!c.own.shell||!a._bg))for(const W of a._bg.list)W.o===c.mesh&&shear(c.own.shell,W.mat._bg.U)}const LIT={MeshLambertMaterial:1,MeshPhongMaterial:1,MeshStandardMaterial:1,MeshPhysicalMaterial:1};function takes(mat){return mat&&!Array.isArray(mat)&&LIT[mat.type]&&!mat.transparent&&mat.normalMap==null}const SKIP=/^(eye|lid|lash|far|teeth|mouth|lip|hat-strap)/;function meshesOf(a){const out=[];return a.group.traverseVisible(function(o){if(!o.isMesh||o.isInstancedMesh||SKIP.test(o.name))return;const g=o.geometry;g&&g.attributes.position&&g.attributes.position.count>30&&takes(o.material)&&out.push(o)}),out}const _m=new THREE.Matrix4,_pre=new THREE.Matrix4,_v=new THREE.Vector3,_s=new THREE.Sphere,_a=new THREE.Vector3,_b=new THREE.Vector3,_c=new THREE.Vector3,_q=new THREE.Vector3,_tri=new THREE.Triangle,_w=new THREE.Vector3;let WP=new Float32Array(0);const BONES=new WeakMap;function boneOf(g){let B=BONES.get(g);if(B)return B;const W=g.attributes.skinWeight,I=g.attributes.skinIndex,n=W.count;B=new Uint16Array(n);for(let i=0;i<n;i++){let w=-1;for(let j=0;j<4;j++){const x=W.getComponent(i,j);x>w&&(w=x,B[i]=I.getComponent(i,j))}}return BONES.set(g,B),B}function restMatrix(o,vi,out){return o.isSkinnedMesh?boneMatrix(o,boneOf(o.geometry)[vi],out):out.copy(o.matrixWorld)}function boneMatrix(o,k,out){const S=o.skeleton;return o.bindMode==="attached"?out.copy(S.bones[k].matrixWorld):out.multiplyMatrices(o.matrixWorld,o.bindMatrixInverse).multiply(S.bones[k].matrixWorld),out.multiply(S.boneInverses[k]).multiply(o.bindMatrix)}function worldVerts(o){const g=o.geometry,P=g.attributes.position,n=P.count;WP.length<n*3&&(WP=new Float32Array(n*3+3e3));const M=[];if(o.isSkinnedMesh){const BO=boneOf(g);for(let i=0;i<n;i++){const k=BO[i],e=(M[k]||(M[k]=boneMatrix(o,k,new THREE.Matrix4))).elements,x=P.getX(i),y=P.getY(i),z=P.getZ(i);WP[i*3]=e[0]*x+e[4]*y+e[8]*z+e[12],WP[i*3+1]=e[1]*x+e[5]*y+e[9]*z+e[13],WP[i*3+2]=e[2]*x+e[6]*y+e[10]*z+e[14]}}else{const e=o.matrixWorld.elements;for(let i=0;i<n;i++){const x=P.getX(i),y=P.getY(i),z=P.getZ(i);WP[i*3]=e[0]*x+e[4]*y+e[8]*z+e[12],WP[i*3+1]=e[1]*x+e[5]*y+e[9]*z+e[13],WP[i*3+2]=e[2]*x+e[6]*y+e[10]*z+e[14]}}return n}function nearest(o,wp,from,max,best){if(!o.isSkinnedMesh){const g2=o.geometry;if(g2.boundingSphere||g2.computeBoundingSphere(),_s.copy(g2.boundingSphere).applyMatrix4(o.matrixWorld),_s.center.distanceTo(wp)-_s.radius>Math.min(max,best?best.cost:1e9))return best}const n=worldVerts(o),g=o.geometry,X=g.index,nt=(X?X.count:n)/3;let lim=best?best.cost:max;for(let t=0;t<nt;t++){const i=X?X.getX(t*3):t*3,j=X?X.getX(t*3+1):t*3+1,k=X?X.getX(t*3+2):t*3+2,ax=WP[i*3],ay=WP[i*3+1],az=WP[i*3+2],e1=Math.abs(WP[j*3]-ax)+Math.abs(WP[j*3+1]-ay)+Math.abs(WP[j*3+2]-az)+Math.abs(WP[k*3]-ax)+Math.abs(WP[k*3+1]-ay)+Math.abs(WP[k*3+2]-az),dx=ax-wp.x,dy=ay-wp.y,dz=az-wp.z,rr=lim+e1;if(dx*dx+dy*dy+dz*dz>rr*rr||(_tri.a.set(ax,ay,az),_tri.b.set(WP[j*3],WP[j*3+1],WP[j*3+2]),_tri.c.set(WP[k*3],WP[k*3+1],WP[k*3+2]),_tri.getArea()<1e-9))continue;_tri.closestPointToPoint(wp,_q),_tri.getNormal(_w);let cost=_q.distanceTo(wp);if(from){const f=_w.x*from.x+_w.y*from.y+_w.z*from.z;f>0&&(cost+=f*.6*max)}if(cost>=lim)continue;lim=cost,best||(best={p:new THREE.Vector3,n:new THREE.Vector3,rest:new THREE.Vector3,M:new THREE.Matrix4}),_tri.getBarycoord(_q,_c);const P=g.attributes.position;best.rest.set(0,0,0),best.rest.addScaledVector(_a.fromBufferAttribute(P,i),_c.x).addScaledVector(_a.fromBufferAttribute(P,j),_c.y).addScaledVector(_a.fromBufferAttribute(P,k),_c.z),best.cost=cost,best.p.copy(_q),best.n.copy(_w),best.o=o,best.vi=_c.x>_c.y&&_c.x>_c.z?i:_c.y>_c.z?j:k}return best&&best.o===o&&best.done!==o&&(restMatrix(o,best.vi,best.M),best.done=o),best}function toRest(M,v,out){const e=M.elements;return out.set(e[0]*v.x+e[1]*v.y+e[2]*v.z,e[4]*v.x+e[5]*v.y+e[6]*v.z,e[8]*v.x+e[9]*v.y+e[10]*v.z),out.lengthSq()>1e-12?out.normalize():out.set(0,-1,0)}const DOWN=new THREE.Vector3(0,-1,0),_t=new THREE.Vector3,_n=new THREE.Vector3,_d=new THREE.Vector3,_r=new THREE.Vector3;function wear(a,o){let R=a._bg;R||(R=a._bg={list:[],row:a.row,group:a.group},BODY.push(a),BODY.length>BODIES&&clear(BODY[0]));let W=null;for(let i=0;i<R.list.length;i++)if(R.list[i].o===o){W=R.list[i];break}if(!W)W={o,n:0,mat:dress(o.material),was:o.material},R.list.push(W),o.material=W.mat;else if(o.material!==W.mat&&takes(o.material)){const U=W.mat._bg.U,m2=dress(o.material),U2=m2._bg.U;for(const k in U)k!=="uBgT"&&(U2[k].value=U[k].value);W.mat.dispose(),W.mat=m2,W.was=o.material,o.material=m2}return W}function put(a,o,M,rest,nrm,along,K,sev){const W=wear(a,o),U=W.mat._bg.U,e=M.elements,s=Math.hypot(e[0],e[1],e[2])||1;U.uBgS.value=s,_r.copy(rest).multiplyScalar(s);const A=U.uBgA.value,B=U.uBgB.value,C=U.uBgC.value,D=U.uBgD.value,E=U.uBgE.value;let k=-1,bd=1e9;for(let i=0;i<W.n;i++){const d=Math.hypot(A[i].x-_r.x,A[i].y-_r.y,A[i].z-_r.z);B[i].w===K.k&&d<(A[i].w+K.r)*.42&&d<bd&&(bd=d,k=i)}if(k>=0){A[k].w=Math.min(A[k].w*1.08,K.r*(K.k===4?1.1:1.45));const cap=K.k===4?1.25:1.8;return D[k].x=Math.min(D[k].x+K.soak*.2,K.soak*cap),D[k].y=Math.min(D[k].y+K.run*.2,K.run*cap),D[k].z=Math.min(1,D[k].z+.15*sev),E[k].w=Math.min(E[k].w*1.12,K.depth*1.8),C[k].w=Math.max(C[k].w,T.value-12),AUD.merged++,W}if(W.n<N)k=W.n++;else{let least=1e9;for(let i=0;i<N;i++){const v=A[i].w*(B[i].w===4?.3:1)+E[i].w;v<least&&(least=v,k=i)}}return A[k].set(_r.x,_r.y,_r.z,K.r),toRest(M,nrm,_n),toRest(M,along,_t),_t.addScaledVector(_n,-_t.dot(_n)),_t.lengthSq()<1e-4&&_t.set(_n.y,_n.z,_n.x).cross(_n),_t.normalize(),B[k].set(_t.x,_t.y,_t.z,K.k),toRest(M,DOWN,_d),C[k].set(_d.x,_d.y,_d.z,T.value),D[k].set(K.soak,K.run,sev,Math.random()*40),E[k].set(_n.x,_n.y,_n.z,K.depth),U.uBgN.value=W.n,W}function near(p){const c=CBZ.camera&&CBZ.camera.position;return!c||(p.x-c.x)*(p.x-c.x)+(p.z-c.z)*(p.z-c.z)<NEAR2}const _K={k:0,r:.1,soak:.1,run:.2,depth:.03},_wp=new THREE.Vector3,_al=new THREE.Vector3,_from=new THREE.Vector3;function mark(a,wp,o){if(!a||!a.group||!a.group.parent||a.vehicle||a.child||a._childSafe)return null;if(!near(wp))return AUD.far++,null;const t0=performance.now();a._bg&&(a._bg.group!==a.group||a._bg.row!==a.row&&!a.dead)&&clear(a),a.group.updateWorldMatrix(!0,!0),_wp.set(wp.x,wp.y,wp.z);const from=o.dir?_from.set(o.dir.x,o.dir.y||0,o.dir.z).normalize():null,L=meshesOf(a),max=o.max||1.2;let h=null;for(let i=0;i<L.length;i++)h=nearest(L[i],_wp,from,max,h);if(!h)return AUD.missed++,null;_K.k=KIND[o.kind]||0,_K.r=o.r||.08,_K.depth=o.depth!=null?o.depth:_K.r*.35,_K.soak=o.soak!=null?o.soak:_K.r*1.6,_K.run=o.run!=null?o.run:_K.r*3;const sev=clamp(o.sev!=null?o.sev:.8,.15,1),al=o.along?_al.set(o.along.x,o.along.y,o.along.z):from?_al.copy(from):_al.set(0,-1,0),fur=coatOf(a),wet=fur&&fur.mesh===h.o&&_K.k!==KIND.stain;if(wet&&(h.o.updateMatrixWorld(!0),CBZ.coat.stain(a,h.p,{r:_K.r*.7+_K.soak*.5,amt:_K.k===KIND.blunt?.4*sev:.45+.35*sev,run:clamp(_K.run/(_K.r+_K.soak),.3,4)}),_K.soak=Math.min(_K.soak,_K.r*.4),_K.run=0),put(a,h.o,h.M,h.rest,h.n,al,_K,sev),wet&&shearBody(a),L.length>1){const reach=_K.r+_K.soak+_K.run*.6,hit=h.o;for(let i=0;i<L.length;i++){const q=L[i],g=q.geometry;q===hit||q.isSkinnedMesh||(g.boundingSphere||g.computeBoundingSphere(),_s.copy(g.boundingSphere).applyMatrix4(q.matrixWorld),!(_s.center.distanceTo(h.p)-_s.radius*.8>reach)&&(_m.copy(q.matrixWorld).invert(),_v.copy(h.p).applyMatrix4(_m),put(a,q,q.matrixWorld,_v,h.n,al,_K,sev)))}}AUD.marks++;const ms=performance.now()-t0;AUD.ms+=ms,AUD.msMax=Math.max(AUD.msMax,ms);const inv=_m.copy(h.o.matrixWorld).invert();return{x:h.p.x,y:h.p.y,z:h.p.z,nx:h.n.x,ny:h.n.y,nz:h.n.z,o:h.o,bone:h.o.isSkinnedMesh?boneOf(h.o.geometry)[h.vi]:-1,rest:h.rest.clone(),loc:h.p.clone().applyMatrix4(inv)}}function follow(h){return function(out){return h.o.parent?(h.bone<0?_pre.copy(h.o.matrixWorld):boneMatrix(h.o,h.bone,_pre),_v.copy(h.rest).applyMatrix4(_pre),out.x=_v.x,out.y=_v.y,out.z=_v.z,!0):!1}}function clear(a){const i=BODY.indexOf(a);i>=0&&BODY.splice(i,1);const R=a&&a._bg;if(R){a._bg=null,a._bgLast=null,a._bgDied=!1;for(const W of R.list)W.o.material===W.mat&&(W.o.material=W.was),W.mat.dispose()}}const WEAPON=[[/elephant/,"tusk"],[/rhino/,"horn"],[/bison|cow|buffalo/,"horn"],[/boar|pig/,"tuskcut"],[/horse|zebra|giraffe|deer|elk|moose|caribou|stag|sheep|goat/,"hoof"],[/gorilla/,"fist"],[/chicken/,"peck"]];function weaponOf(a){const id=String(a.species&&a.species.id||"");let act="";if(a._tg?act=a._tg.mv:a._lion?act=a._lion.act&&a._lion.act.kind:a._bear?act=a._bear.act&&a._bear.act.kind:a._el?act=a._elAct:a._fel?act=a._fel.F&&a._fel.F.move||a._fel.move:a._horse&&(act=a._horse.act&&a._horse.act.kind),act=String(act||a._apeStyle||a._atkStyle||""),/trample|stomp|knee|kick|crush|press/.test(act))return"hoof";if(/swipe|swat|rear|slam|rake|cuff|pounce|leapon|trip/.test(act)&&!/gorilla|elephant|horse/.test(id))return"paw";if(/bite|hold|ride|mount|hug|maul|pin|grip/.test(act))return"jaw";for(const w of WEAPON)if(w[0].test(id))return w[1];return"jaw"}const _j=new THREE.Vector3,_dir={x:0,y:0,z:0},_alo={x:0,y:0,z:0},_gi={dir:_dir,amount:1,mist:!1,pool:!1,player:!1,sfx:!1},_trunk=new THREE.Vector3;function trunk(a){const S=a.char&&a.char.skinSlots,o=S&&S.torso&&S.torso[0]||meshesOf(a)[0];return!o||!o.geometry?null:(o.geometry.boundingSphere||o.geometry.computeBoundingSphere(),o.updateWorldMatrix(!0,!1),_trunk.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld))}function strike(att,t,dmg,force){if(!att||!t||!t.group||t.vehicle||!(dmg>0))return null;if(!near(t.pos))return AUD.far++,null;const now=T.value;if(now-(t._bgHitT||-9)<.25&&t._bgHitBy===att&&!force)return null;force!=="slam"&&(t._bgHitT=now,t._bgHitBy=att),AUD.strikes++;const w=force||weaponOf(att),man=!t.beast,L=att.bodyL||(att.rad||.6)*2.4,hx=Math.cos(att.heading||0),hz=Math.sin(att.heading||0),tp=t.group.position,ap=att.group?att.group.position:att.pos;let dx=tp.x-ap.x,dz=tp.z-ap.z;const dl=Math.hypot(dx,dz)||1;dx/=dl,dz/=dl;const lying=man&&(t.downed||t.dead||t.char&&(t.char.koT>0||t.char.koPose||t.char.fall&&t.char.fall.on)),tall=t.beast?t.eyeH||1:lying?.35:1.75,frac=clamp(dmg/Math.max(20,t.maxHp>1e7?100:t.maxHp),.03,1),sev=clamp(.45+frac*1.6,.45,1);let y=tp.y+tall*.6;const J=CBZ.creatureJawWorld&&!att._tg&&!att._lion?CBZ.creatureJawWorld(att):null;J&&isFinite(J.y)&&w==="jaw"&&(y=clamp(J.y,tp.y+.12,tp.y+tall*.95));const r=Math.random,sd=r()-.5,S=clamp(Math.cbrt((att._mass>0?att._mass:60)/190),.35,2.6),o={sev,dir:_dir};let yy=y,side=sd*(t.beast?(t.bodyL||1)*.35:.16);if(_dir.x=dx,_dir.y=-.15,_dir.z=dz,_alo.x=-dz,_alo.y=0,_alo.z=dx,w==="jaw")man&&!lying&&(yy=tp.y+(r()<.6?1.32+r()*.2:.75+r()*.5)),Object.assign(o,{kind:"bite",r:clamp(.085*S,.035,.2)*(.85+sev*.35),depth:.035*S,soak:.16*S*(.6+sev),run:.55*S,along:_alo});else if(w==="paw"){man&&!lying?yy=tp.y+.95+r()*.55:yy=tp.y+tall*(.45+r()*.4);const sg=r()<.5?-1:1;_alo.x=-dz*sg,_alo.y=-.75,_alo.z=dx*sg,Object.assign(o,{kind:"claw",r:clamp(.19*S,.07,.36)*(.8+sev*.4),depth:.022*S,soak:.085*S*(.6+sev),run:.5*S,along:_alo})}else w==="horn"||w==="tusk"?(yy=tp.y+tall*(.4+r()*.3),Object.assign(o,{kind:"hole",r:w==="tusk"?.13:.1,depth:.12,soak:.13*(.6+sev),run:.8})):w==="tuskcut"?(yy=tp.y+Math.min(.75,tall*.6),_alo.x=0,_alo.y=1,_alo.z=0,Object.assign(o,{kind:"slash",r:.1+.05*r(),depth:.035,soak:.12,run:.5,along:_alo})):(yy=tp.y+tall*(w==="fist"?.62+r()*.3:.4+r()*.35),Object.assign(o,{kind:"blunt",r:clamp(.13*S,.08,.3),depth:.018,soak:.1*sev*S,run:.35*sev}));if(t.beast){const g=t.bodyW||.5;o.r=Math.min(o.r,g*.32),o.soak=Math.min(o.soak,g*.26),o.run=Math.min(o.run,g*1.3),o.depth=Math.min(o.depth,g*.12)}o.max=Math.max(1,(t.rad||.5)*2),_j.set(tp.x-dx*(t.rad||.35)*.8-dz*side,yy,tp.z-dz*(t.rad||.35)*.8+dx*side),lying&&(_j.x=tp.x-dz*side*3,_j.z=tp.z+dx*side*3,_dir.x*=.3,_dir.z*=.3,_dir.y=-1);let h=mark(t,_j,o);if(!h){const c=trunk(t);c&&(_j.set(c.x-dx*.2,c.y+.1,c.z-dz*.2),o.max=1.6,h=mark(t,_j,o))}if(!h)return null;const soft=o.kind==="blunt";if((!soft||frac>.5)&&(t._bgLast=h),w!=="slam"&&(!soft||frac>.3)&&bloody(att,w,S,sev),CBZ.goreImpact){const f=r()<.5?-1:1;w==="paw"||w==="tuskcut"?(_dir.x=dx*.3-dz*f,_dir.z=dz*.3+dx*f,_dir.y=.35):(_dir.x=h.nx,_dir.z=h.nz,_dir.y=.3),_gi.amount=clamp((soft?.35:.7)+frac*1.4,.35,2),_gi.mist=!soft&&frac>.45,_gi.pool=!soft,_gi.actor=t,_gi.sfx=!1;try{CBZ.goreImpact(h.x,h.y,h.z,_gi)}catch{}}if(CBZ.goreBleed&&!(soft&&frac<.35)){const big=clamp(o.r*(o.kind==="claw"?.4:1)*10,.2,2),art=!soft&&r()<.34&&(w==="jaw"||w==="horn"||w==="tusk");try{CBZ.goreBleed(t,{at:follow(h),lps:clamp(.006*big*(.5+sev)*(art?3:1),.003,.05),tau:art?40:55,dir:{x:h.nx,y:.3,z:h.nz},vessel:art?"neck":null})}catch{}}return h}const FRONT=new WeakMap;function frontOf(o){const g=o.geometry;let F=FRONT.get(g);if(F)return F;const P=g.attributes.position;g.computeBoundingBox();const b=g.boundingBox,h=b.max.y-b.min.y,low=b.min.y+h*.2,up=b.min.y+h*.35;F={tip:0,L:0,R:0};let t=-1e9,l=-1e9,r=-1e9;for(let i=0;i<P.count;i++){const x=P.getX(i),y=P.getY(i),z=P.getZ(i);y>up&&x>t&&(t=x,F.tip=i),y<low&&(z>=0?x>r&&(r=x,F.R=i):x>l&&(l=x,F.L=i))}const T2=o.userData.boneTable,H=T2&&T2.BN&&T2.BN.hdL!=null?[T2.BN.hdL,T2.BN.hdR]:null;if(H){const B=boneOf(g);l=r=1e9;for(let i=0;i<P.count;i++){const y=P.getY(i);B[i]===H[0]&&y<l?(l=y,F.L=i):B[i]===H[1]&&y<r&&(r=y,F.R=i)}}return FRONT.set(g,F),F}function bloody(att,w,S,sev){if(!att.group||T.value-(att._bgWetT||-9)<.6||w==="hoof"||w==="peck")return;att._bgWetT=T.value;let o=null;const L=meshesOf(att);for(let i=0;i<L.length;i++)L[i].isSkinnedMesh&&(!o||L[i].geometry.attributes.position.count>o.geometry.attributes.position.count)&&(o=L[i]);if(!o)return;const F=frontOf(o),paw=w==="paw"||w==="fist",vi=paw?Math.random()<.5?F.L:F.R:F.tip;restMatrix(o,vi,_pre),_v.fromBufferAttribute(o.geometry.attributes.position,vi);const e=_pre.elements,s=Math.hypot(e[0],e[1],e[2])||1;if(coatOf(att)&&(paw||w==="jaw")){o.updateMatrixWorld(!0),paw?CBZ.coat.stain(att,_v.applyMatrix4(_pre),{r:.09*S*(.7+.5*sev),amt:.5+.4*sev,run:0}):T.value-(att._bgMouthT||-99)>25&&(att._bgMouthT=T.value,CBZ.coat.stainMouth(att,.4+.3*sev));return}paw||(_v.x-=.05*S/s,w==="jaw"&&(_v.y-=.02*S/s)),_K.k=KIND.stain,_K.depth=0,_K.r=(paw?.06:.05)*S,_K.soak=(paw?.075:.12)*S*(.6+.5*sev),_K.run=paw?0:.05*S,_al.set(0,-1,0),_c.set(0,1,0),put(att,o,_pre,_v,_c,_al,_K,.4+.4*sev)}const DOWNED=[];function died(a){a&&a._bgLast&&!a._bgDied&&CBZ.goreBleed&&(a._bgDied=!0,DOWNED.push({a,t:T.value+1.1}))}function drain(a){const h=a._bgLast;if(!h||!a.group||!a.group.parent||!near(a.group.position))return;const kg=a._mass>0?a._mass:80;try{CBZ.goreBleed(a,{at:follow(h),lps:clamp(.055*Math.cbrt(kg/80),.012,.06),tau:26*clamp(Math.cbrt(kg/80),.6,2.2),dir:{x:h.nx,y:.2,z:h.nz},vessel:"neck"})}catch{}}function shot(a,by,head){const g=a&&a.group,now=T.value;if(!g||now-(a._bgShotT||-9)<.12||!near(g.position))return;a._bgShotT=now;const p=g.position,q=by&&by.group?by.group.position:by&&by.pos;let dx=q?p.x-q.x:1,dz=q?p.z-q.z:0;const l=Math.hypot(dx,dz)||1;dx/=l,dz/=l;const hx=Math.cos(a.heading||0),hz=Math.sin(a.heading||0),L=a.bodyL||1.5,along=head?L*.48:(Math.random()*.6-.22)*L,R=Math.max(.3,a.bodyW||.6);_dir.x=dx,_dir.y=0,_dir.z=dz;const h=mark(a,{x:p.x+hx*along-dx*R,y:p.y+(a.eyeH||1)*(head?.95:.55+Math.random()*.25),z:p.z+hz*along-dz*R},{kind:"hole",r:.028,depth:.03,soak:.07,run:.35,sev:.8,dir:_dir,max:Math.max(1.2,R*2)});h&&!(a._bgLast&&a.dead)&&(a._bgLast=h)}function bite(a,wp,o){o=o||{};const now=T.value;if(now-(a._bgBiteT||-9)<.12)return!1;a._bgBiteT=now,a._bgHitT=now,a._bgHitBy=o.byActor||null;const jaw=clamp(o.jaw||.08,.03,.22),sev=clamp(o.sev||.6,.3,1),h=mark(a,wp,{kind:"bite",r:jaw*(1+sev*.5),depth:jaw*.42,soak:jaw*(1.6+1.6*sev),run:jaw*6,sev,dir:o.dir||null,max:1.2});if(!h)return!1;if(a._bgLast=h,CBZ.goreImpact){_dir.x=h.nx,_dir.y=.3,_dir.z=h.nz,_gi.amount=.4+sev*.8,_gi.mist=!1,_gi.pool=sev>.4,_gi.actor=a;try{CBZ.goreImpact(h.x,h.y,h.z,_gi)}catch{}}if(CBZ.goreBleed)try{CBZ.goreBleed(a,{at:follow(h),lps:clamp(jaw*sev*.09,.002,.03),tau:45,dir:{x:h.nx,y:.3,z:h.nz},vessel:/throat|neck/.test(o.part||"")&&sev>.6?"neck":null})}catch{}return o.byActor&&bloody(o.byActor,"jaw",clamp(jaw/.09,.5,2),sev),!0}const WARM=new Map;let warmT=0,undo=null;function warm(){if(undo){undo.o.material===undo.c&&(undo.o.material=undo.m),undo.o.frustumCulled=undo.f,undo=null;return}const A=CBZ.bodyGore.actors?CBZ.bodyGore.actors():null;if(A)for(let i=0;i<A.length;i++){const a=A[i];if(!a||a._bg||a.vehicle||a.dead||!a.group||!a.group.visible||a._bgWarm===a.group)continue;const c0=coatOf(a);if(c0&&!c0._bgFur&&(c0._bgFur=!0,CBZ.coat.ready&&CBZ.coat.ready(c0)))return;const L=meshesOf(a);for(let j=0;j<L.length;j++){const m=L[j].material,k=m.uuid+(L[j].isSkinnedMesh?"s":"");if(WARM.has(k))continue;const c=dress(m);WARM.set(k,c),AUD.warmed++,undo={o:L[j],m,c,f:L[j].frustumCulled},L[j].material=c,L[j].frustumCulled=!1;return}for(let j=0;j<L.length;j++)L[j].isSkinnedMesh&&(boneOf(L[j].geometry),frontOf(L[j]));a._bgWarm=a.group}}let UNDO=null,warmMs=0;function warmAll(also){if(undo&&warm(),UNDO){for(let i=UNDO.length-1;i>=0;i--){const u=UNDO[i];u.o.material===u.c&&(u.o.material=u.m),u.o.frustumCulled=u.f}UNDO=null}let A=CBZ.bodyGore.actors?CBZ.bodyGore.actors():null;const t0=performance.now();if(also&&also.length&&(A=(A||[]).concat(also)),!A)return!1;const U=[];for(let i=0;i<A.length;i++){const a=A[i];if(!a||a._bg||a.vehicle||a.dead||!a.group||!a.group.visible||a._bgWarm===a.group)continue;const c0=coatOf(a);if(c0&&!c0._bgFur&&(c0._bgFur=!0,CBZ.coat.ready&&CBZ.coat.ready(c0),performance.now()-t0>120))return U.length&&(UNDO=U),!0;const L=meshesOf(a);let had=!1;for(let j=0;j<L.length;j++){const m=L[j].material,k=m.uuid+(L[j].isSkinnedMesh?"s":"");if(!WARM.has(k)){const c=dress(m);WARM.set(k,c),AUD.warmed++,U.push({o:L[j],m,c,f:L[j].frustumCulled}),L[j].material=c,L[j].frustumCulled=!1,had=!0}L[j].isSkinnedMesh&&(boneOf(L[j].geometry),frontOf(L[j]))}had||(a._bgWarm=a.group)}return U.length?(UNDO=U,!0):!1}CBZ.onAlways&&CBZ.onAlways(9.5,function(dt){if(dt>0){T.value+=dt,warmT-=dt;for(let i=0;i<BODY.length;i++)BODY[i].dead&&!BODY[i]._bgDied&&died(BODY[i]);for(let i=DOWNED.length-1;i>=0;i--)T.value>DOWNED[i].t&&drain(DOWNED.splice(i,1)[0].a);for(let i=0;i<BODY.length;i++)BODY[i]._coat&&shearBody(BODY[i]);UNDO?warmAll():(undo||warmT<=0)&&(warm(),undo||(warmT=.05))}}),CBZ.bodyGore={shear:mat=>shear(mat,WHOLE),strike,mark,bite,shot,clear,actors:null,bodies:BODY,warm:warmAll,reset:function(){for(;BODY.length;)clear(BODY[0])},audit:function(){return Object.assign({bodies:BODY.length,wounds:BODY.reduce((n,a)=>n+(a._bg?a._bg.list.reduce((k,w)=>k+w.n,0):0),0)},AUD)}}})();

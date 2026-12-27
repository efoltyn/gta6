(function(){"use strict";const CBZ=window.CBZ;if(!CBZ||!window.THREE)return;const THREE=window.THREE,WING={x0:-16,x1:16,z0:-44,z1:-8},MASK_RES=.25,MW=Math.round((WING.x1-WING.x0)/MASK_RES),MH=Math.round((WING.z1-WING.z0)/MASK_RES),FY=3.9,CH=3.6,MAX_LAMPS=18,U={prOn:{value:0},prLamp:{value:[]},prLampCol:{value:[]},prLampN:{value:0},prCellLamp:{value:1},prIndoorAmb:{value:.42},prIndoorSun:{value:.16},prMask:{value:null},prFall:{value:.1},prCone:{value:1.5},prMaskS:{value:null},prWear:{value:null},prWearR:{value:new THREE.Vector4(0,0,1,1)},prSunDir:{value:new THREE.Vector3(0,-1,0)},prSunCol:{value:new THREE.Color(0,0,0)},prSkyCol:{value:new THREE.Color(0,0,0)},prStrip:{value:0}};for(let i=0;i<MAX_LAMPS;i++)U.prLamp.value.push(new THREE.Vector4(0,-100,0,0)),U.prLampCol.value.push(new THREE.Color(0,0,0));function buildMask(){const cb=CBZ.cellblock,cells=cb&&cb.cells||[],data=new Uint8Array(MW*MH*4);for(let i=0;i<MW*MH;i++)data[i*4]=255,data[i*4+1]=0,data[i*4+2]=128,data[i*4+3]=128;const stamp=(x0,z0,x1,z1,fn)=>{const i0=Math.max(0,Math.floor((x0-WING.x0)/MASK_RES)),i1=Math.min(MW-1,Math.ceil((x1-WING.x0)/MASK_RES)-1),j0=Math.max(0,Math.floor((z0-WING.z0)/MASK_RES)),j1=Math.min(MH-1,Math.ceil((z1-WING.z0)/MASK_RES)-1);for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)fn((j*MW+i)*4,WING.x0+(i+.5)*MASK_RES,WING.z0+(j+.5)*MASK_RES)};for(const c of cells){if(!c.tier)continue;const gx0=c.dx===1?c.x+c.hx:c.dx===-1?c.x-c.hx-1.35:c.x-c.hx,gx1=c.dx===1?c.x+c.hx+1.35:c.dx===-1?c.x-c.hx:c.x+c.hx,gz0=c.dz===1?c.z+c.hz:c.z-c.hz,gz1=c.dz===1?c.z+c.hz+1.35:c.z+c.hz;stamp(gx0,gz0,gx1,gz1,p=>{data[p]=Math.min(data[p],110)})}for(const c of cells)stamp(c.x-c.hx,c.z-c.hz,c.x+c.hx,c.z+c.hz,(p,x,z)=>{data[p]=0,data[p+1]=255,data[p+2]=Math.max(0,Math.min(255,Math.round(((c.x-x)/6+.5)*255))),data[p+3]=Math.max(0,Math.min(255,Math.round(((c.z-z)/6+.5)*255)))});const tex=new THREE.DataTexture(data,MW,MH,THREE.RGBAFormat);tex.magFilter=THREE.NearestFilter,tex.minFilter=THREE.NearestFilter,tex.generateMipmaps=!1,tex.needsUpdate=!0,U.prMask.value=tex;const soft=new THREE.DataTexture(data,MW,MH,THREE.RGBAFormat);return soft.magFilter=THREE.LinearFilter,soft.minFilter=THREE.LinearFilter,soft.generateMipmaps=!1,soft.needsUpdate=!0,U.prMaskS.value=soft,cells.length}const WR={x0:-112,z0:-102,x1:44,z1:54,res:.5},WW=Math.round((WR.x1-WR.x0)/WR.res),WD=Math.round((WR.z1-WR.z0)/WR.res),TROD=[[-9.4,-36.2,-9.4,-9.6,1.5,.85],[9.4,-36.2,9.4,-9.6,1.5,.85],[-9.4,-36.2,9.4,-36.2,1.5,.8],[0,-39.5,0,-8,1.9,1],[-9.4,-11,9.4,-11,1.2,.6],[-14.3,-4.5,13.9,-4.5,1.3,1],[13.9,-4.5,16.9,-1.5,1.3,1],[16.9,-1.5,16.9,45.5,1.3,1],[16.9,45.5,13.9,48.5,1.3,1],[13.9,48.5,-14.3,48.5,1.3,1],[-14.3,48.5,-17.3,45.5,1.3,1],[-17.3,45.5,-17.3,-1.5,1.3,1],[-17.3,-1.5,-14.3,-4.5,1.3,1],[-1.4,-7,-17.4,13.2,1.1,.95],[-1.4,14,-18.8,14,1.8,1],[1.4,-7,18.6,1,1,.75],[1.4,37,18.8,37,1.6,.95],[1.4,16,9.5,18.6,1.2,.9],[9.6,19,12.6,19,1.6,1],[11,19.5,11,23,1,.8],[1.4,27,5.6,28.2,1.2,.9],[5.2,25.4,5.2,31,1,.85],[5.2,31,11,31,1,.8],[-9,29.2,-9,31.6,5.5,.9],[-1.4,27,-5,29.4,1.1,.85],[-9,31.5,-12,33,1.4,.7],[-16,39.6,-8,39.6,1.1,.8],[-1.4,40,-8,38.4,1.1,.8],[-1.4,8.4,-6.5,8.4,1,.7],[-1.4,13.7,-6.5,13.7,1,.7],[-1.7,-8,-1.7,52,.7,.75],[1.7,-8,1.7,52,.7,.75],[-3,50.8,3,50.8,1.6,.9],[-48,-12,-48,-30,1.6,1],[-48,-15,-68,-13.8,1.3,.9],[-68,-13.8,-80,-20.4,1.3,.85],[-80,-20.4,-70,-25,1,.7],[-48,-30,-48.4,-98,1,.75],[-68.4,-18,-68.4,-98,1.2,.9],[-68,-65,-49,-65,1.4,.95],[-68,-31.2,-49,-31.2,1,.8],[-105.2,-78,-105.2,-38,1,.95],[-105.2,-38,-80,-24,1,.8],[-101,-88.8,-79,-88.8,1.4,.95],[-79,-88.8,-68,-78,1,.8],[-110,-98.4,-48.4,-98.4,.8,.55],[-110,-98.4,-110,-14,.8,.6],[-110,-14,-80,-14,.8,.5],[-77,-34,-98,-82,.9,.55],[-98,-36,-78,-80,.9,.5],[-88,-61,-88,-55,4.5,.5]];let wearData=null;function buildWear(){const R=new Float32Array(WW*WD),G=new Float32Array(WW*WD),line=function(x0,z0,x1,z1,w,k){const pad=w/2+1,dx=x1-x0,dz=z1-z0,L2=dx*dx+dz*dz||1e-6,i0=Math.max(0,Math.floor((Math.min(x0,x1)-pad-WR.x0)/WR.res)),i1=Math.min(WW-1,Math.ceil((Math.max(x0,x1)+pad-WR.x0)/WR.res)),j0=Math.max(0,Math.floor((Math.min(z0,z1)-pad-WR.z0)/WR.res)),j1=Math.min(WD-1,Math.ceil((Math.max(z0,z1)+pad-WR.z0)/WR.res));for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const x=WR.x0+(i+.5)*WR.res,z=WR.z0+(j+.5)*WR.res;let t=((x-x0)*dx+(z-z0)*dz)/L2;t=t<0?0:t>1?1:t;let v=1-(Math.hypot(x-x0-dx*t,z-z0-dz*t)-w*.5)/.9;v=v<0?0:v>1?1:v,v=v*v*(3-2*v)*k;const p=j*WW+i;R[p]=R[p]+v-R[p]*v}};for(let i=0;i<TROD.length;i++){const t=TROD[i];line(t[0],t[1],t[2],t[3],t[4],t[5])}const cells=CBZ.cellblock&&CBZ.cellblock.cells||[];for(const c of cells){if(c.tier)continue;const fx=c.x+(c.dx||0)*c.hx,fz=c.z+(c.dz||0)*c.hz;line(fx,fz,fx+(c.dx||0)*1.5,fz+(c.dz||0)*1.5,1.1,.8),line(c.x,c.z,fx,fz,.7,.75)}const foot=function(x0,z0,x1,z1){for(const e of[[x0,z0,x1,z0],[x0,z1,x1,z1],[x0,z0,x0,z1],[x1,z0,x1,z1]]){const i0=Math.max(0,Math.floor((e[0]-.9-WR.x0)/WR.res)),i1=Math.min(WW-1,Math.ceil((e[2]+.9-WR.x0)/WR.res)),j0=Math.max(0,Math.floor((e[1]-.9-WR.z0)/WR.res)),j1=Math.min(WD-1,Math.ceil((e[3]+.9-WR.z0)/WR.res));for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const x=WR.x0+(i+.5)*WR.res,z=WR.z0+(j+.5)*WR.res,d=Math.hypot(Math.max(e[0]-x,0,x-e[2]),Math.max(e[1]-z,0,z-e[3]));G[j*WW+i]=Math.max(G[j*WW+i],1-Math.min(1,d/.9))}}};for(const r of CBZ.prisonRoofs||[])r.x1>WR.x0&&r.x0<WR.x1&&r.z1>WR.z0&&r.z0<WR.z1&&foot(r.x0,r.z0,r.x1,r.z1);foot(-29.6,-7.6,29.6,51.6),foot(-111.6,-99.6,-46.4,-12.4);const data=new Uint8Array(WW*WD*4);for(let i=0;i<WW*WD;i++)data[i*4]=Math.round(Math.min(1,R[i])*255),data[i*4+1]=Math.round(G[i]*255),data[i*4+3]=255;const tex=new THREE.DataTexture(data,WW,WD,THREE.RGBAFormat);tex.magFilter=THREE.LinearFilter,tex.minFilter=THREE.LinearFilter,tex.generateMipmaps=!1,tex.needsUpdate=!0,U.prWear.value=tex,U.prWearR.value.set(WR.x0,WR.z0,1/(WR.x1-WR.x0),1/(WR.z1-WR.z0)),wearData=data}function wearAt(x,z,ch){if(!wearData)return 0;const i=Math.floor((x-WR.x0)/WR.res),j=Math.floor((z-WR.z0)/WR.res);return i<0||j<0||i>=WW||j>=WD?0:wearData[(j*WW+i)*4+(ch||0)]/255}let grassMesh=null;function hash3(x,z,s){const v=Math.sin(x*127.1+z*311.7+s*74.7)*43758.5453;return v-Math.floor(v)}function buildGrass(){const root=CBZ.prisonRoot;if(!root||grassMesh)return;const mob=!!CBZ.isMobileDevice,BLADES=7,pos=[],col=[],nrm=[];for(let b=0;b<BLADES;b++){const a=b*2.399+.3,r=.015+.035*hash3(b,1,5),h=.6+.4*hash3(b,2,5),lean=.18+.32*hash3(b,3,5),cx=Math.cos(a)*r,cz=Math.sin(a)*r,tx=-Math.sin(a)*.011,tz=Math.cos(a)*.011,mx=cx+Math.cos(a)*lean*.35,mz=cz+Math.sin(a)*lean*.35,ex=cx+Math.cos(a)*lean,ez=cz+Math.sin(a)*lean,P=[[cx-tx,0,cz-tz],[cx+tx,0,cz+tz],[mx-tx*.8,h*.6,mz-tz*.8],[mx+tx*.8,h*.6,mz+tz*.8],[ex,h,ez]];for(const k of[0,1,2,2,1,3,2,3,4]){pos.push(P[k][0],P[k][1],P[k][2]),nrm.push(0,1,0);const t=P[k][1];col.push(.42+.5*t,.42+.58*t,.4+.42*t)}}const geo=new THREE.BufferGeometry;geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)),geo.setAttribute("normal",new THREE.Float32BufferAttribute(nrm,3)),geo.setAttribute("color",new THREE.Float32BufferAttribute(col,3));const spots=[],roofs=CBZ.prisonRoofs||[],slabs=[[-2.2,-8,2.2,52],[-15.8,33,-8.2,39.1],[-7,8.6,-1.2,13.4],[5.6,26,10.4,30],[8.6,16.4,13.4,19.2],[-14.6,21.6,-3.4,28.8],[-67.2,-97.8,-49.8,-32.2],[-66.4,-30.4,-50.6,-15.6],[-100.4,-97.8,-79.6,-89.4]],inside=function(x,z){for(const r of roofs)if(x>r.x0-.12&&x<r.x1+.12&&z>r.z0-.12&&z<r.z1+.12)return!0;for(const r of slabs)if(x>r[0]&&x<r[2]&&z>r[1]&&z<r[3])return!0;const dz=Math.max(Math.abs(z+58)-18,0),d=Math.hypot(x+88,dz);return d>12.4&&d<17.8},STEP=mob?.95:.62;for(const A of[[-29.4,-7.4,29.4,51.4],[-111.4,-99.4,-46.6,-12.6]])for(let z=A[1];z<A[3];z+=STEP)for(let x=A[0];x<A[2];x+=STEP){const px=x+(hash3(x,z,1)-.5)*STEP*1.6,pz=z+(hash3(x,z,2)-.5)*STEP*1.6,wear=wearAt(px,pz,0),edge=wearAt(px,pz,1);if(wear>.28||inside(px,pz))continue;const clump=hash3(Math.floor(px/2.7),Math.floor(pz/2.7),7);if(!(hash3(x,z,3)>(edge>.25?.85:clump>.62?.3:.045)))for(let n=edge>.25?mob?2:4:1,k=0;k<n;k++){const qx=k?px+(hash3(px,pz,10+k)-.5)*.7:px,qz=k?pz+(hash3(px,pz,20+k)-.5)*.7:pz;k&&inside(qx,qz)||spots.push([qx,qz,edge>.25?.1+.22*hash3(qx,qz,4):.05+.08*hash3(qx,qz,4),hash3(qx,qz,5)*6.283,hash3(qx,qz,6)])}}if(!spots.length)return;const mat=new THREE.MeshLambertMaterial({color:16777215,vertexColors:!0,side:THREE.DoubleSide});mat.userData.groundSkin=!0;const im=new THREE.InstancedMesh(geo,mat,spots.length);im.name="yard-grass-tufts",im.userData.dynamic=!0,im.castShadow=!1,im.receiveShadow=!0;const M=new THREE.Matrix4,Q=new THREE.Quaternion,Y=new THREE.Vector3(0,1,0),S=new THREE.Vector3,V=new THREE.Vector3,C=new THREE.Color;for(let i=0;i<spots.length;i++){const s=spots[i];Q.setFromAxisAngle(Y,s[3]),S.set(.8+s[2]*2.2,s[2],.8+s[2]*2.2),V.set(s[0],0,s[1]),M.compose(V,Q,S),im.setMatrixAt(i,M),C.setRGB(.44+.22*s[4],.49+.08*s[4],.25+.06*s[4]),im.setColorAt(i,C)}im.instanceMatrix.needsUpdate=!0,im.instanceColor&&(im.instanceColor.needsUpdate=!0),im.computeBoundingSphere&&im.computeBoundingSphere(),root.add(im),grassMesh=im}const VERT_PARS=`varying vec3 prWPos;
varying vec3 prWNrm;
`,VERT_MAIN=`{
  vec4 prW = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
  prW = instanceMatrix * prW;
  #endif
  prWPos = ( modelMatrix * prW ).xyz;
  prWNrm = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz );
}
`,FRAG_PARS=`varying vec3 prWPos;
varying vec3 prWNrm;
uniform float prOn;
uniform vec4 prLamp[`+MAX_LAMPS+`];
uniform vec3 prLampCol[`+MAX_LAMPS+`];
uniform int prLampN;
uniform float prCellLamp;
uniform float prIndoorAmb;
uniform float prIndoorSun;
uniform sampler2D prMask;
uniform sampler2D prMaskS;
uniform float prFall;
uniform float prCone;
uniform sampler2D prWear;
uniform vec4 prWearR;
uniform vec3 prSunDir;
uniform vec3 prSunCol;
uniform vec3 prSkyCol;
uniform float prStrip;
float prHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float prNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( prHash( i ), prHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( prHash( i + vec2( 0.0, 1.0 ) ), prHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float prInWing( vec3 p ) { return step( -15.6, p.x ) * step( p.x, 15.6 ) * step( -43.6, p.z ) * step( p.z, -8.4 ) * step( p.y, 9.6 ); }
vec2 prMaskUv( vec2 p ) { return vec2( ( p.x + 16.0 ) / 32.0, ( p.y + 44.0 ) / 36.0 ); }
float prRoofLight( vec2 q, float s ) {
  float u = abs( q.x ) - 3.0; float i = clamp( floor( ( q.y + 37.5 ) / 7.5 ), 0.0, 3.0 ); float v = q.y + 33.75 - 7.5 * i;
  float a = ( 1.0 - smoothstep( 1.7 - s, 1.7 + s, abs( u ) ) ) * ( 1.0 - smoothstep( 2.3 - s, 2.3 + s, abs( v ) ) );
  if ( a <= 0.0 ) return 0.0;
  float bu = abs( fract( u / 0.85 + 0.5 ) - 0.5 ) * 0.85; float bv = abs( fract( v / 1.15 + 0.5 ) - 0.5 ) * 1.15;
  return a * smoothstep( 0.022, 0.03 + s, bu ) * smoothstep( 0.022, 0.03 + s, bv );
}
`,FRAG_SURFACE=`#if PR_KIND != 3
if ( prOn > 0.5 ) {
  vec3 prN = normalize( prWNrm ); vec3 prA = abs( prN );
  float prUp = step( prA.x, prA.y ) * step( prA.z, prA.y );
  vec2 prUV = prUp > 0.5 ? prWPos.xz : ( prA.x > prA.z ? prWPos.zy : prWPos.xy );
  float prDist = length( prWPos - cameraPosition );
  float prM = prNoise( prUV * 0.55 ) * 0.6 + prNoise( prUV * 2.3 + 7.0 ) * 0.4;
  float prShade = 1.0 + ( prM - 0.5 ) * 0.16;
  float prYy = prInWing( prWPos ) > 0.5 && prWPos.y >= `+(FY-.05).toFixed(2)+" && prWPos.y < 8.0 ? prWPos.y - "+FY.toFixed(2)+` : prWPos.y;
  float prFoot = ( 1.0 - prUp ) * ( 1.0 - smoothstep( 0.0, 0.42, prYy ) );
  prShade *= 1.0 - prFoot * ( 0.16 + 0.10 * prNoise( prUV * vec2( 6.0, 1.5 ) ) );
  #if PR_KIND == 1
  float prMas = smoothstep( 0.35, 0.43, dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ) );
  if ( prUp < 0.5 && prMas > 0.0 ) {
    float prRow = floor( prUV.y / 0.2 );
    float prX = prUV.x / 0.4 + 0.5 * mod( prRow, 2.0 );
    vec2 prF = vec2( fract( prX ) * 0.4, fract( prUV.y / 0.2 ) * 0.2 );
    float prE = min( min( prF.x, 0.4 - prF.x ), min( prF.y, 0.2 - prF.y ) );
    float prJoint = ( 1.0 - smoothstep( 0.005, 0.013, prE ) ) * ( 1.0 - smoothstep( 7.0, 20.0, prDist ) );
    float prFace = smoothstep( 0.012, 0.05, prE );
    prShade *= mix( 1.0, ( 1.0 + ( prHash( vec2( floor( prX ), prRow ) ) - 0.5 ) * 0.07 ) * ( 1.0 - prJoint * 0.22 ) * ( 0.97 + 0.03 * prFace ), prMas );
    if ( prInWing( prWPos ) > 0.5 ) {
      float prDado = 1.0 - step( 1.15, prYy );
      float prStripe = step( 1.15, prYy ) * ( 1.0 - step( 1.21, prYy ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.62, 0.70, 0.74 ), prDado * prMas );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.20, 0.27, 0.34 ), prStripe * 0.85 * prMas );
      float prCh = prNoise( prUV * vec2( 5.0, 7.0 ) ) * 0.62 + prNoise( prUV * 19.0 ) * 0.38 - 0.10 * smoothstep( 0.5, 1.5, prYy ) - 0.2 * smoothstep( 1.4, 2.2, prYy );
      float prC1 = smoothstep( 0.735, 0.76, prCh ), prC0 = smoothstep( 0.70, 0.735, prCh );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.60, 0.585, 0.54 ), prC1 * 0.6 * prMas * ( 1.0 - smoothstep( 9.0, 18.0, prDist ) ) );
      prShade *= 1.0 - ( prC0 - prC1 ) * 0.22 * prMas;
      float prHd = ( prYy - 1.15 ) / 0.42; prShade *= 1.0 - exp( - prHd * prHd ) * 0.13 * smoothstep( 0.35, 0.8, prNoise( prUV * vec2( 0.8, 1.6 ) + 5.0 ) ) * prMas;
      float prRn = smoothstep( 0.60, 0.92, prNoise( vec2( prUV.x * 4.3, prYy * 0.16 + floor( prUV.x * 0.7 ) ) ) ) * smoothstep( 0.8, 3.4, prYy );
      diffuseColor.rgb *= 1.0 - prRn * vec3( 0.13, 0.15, 0.18 ) * prMas;
      float prCove = 1.0 - smoothstep( 0.095, 0.105, prYy );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.16, 0.18, 0.20 ), prCove * 0.9 * prMas );
    }
  }
  #endif
  #if PR_KIND == 1 || PR_KIND == 4
  if ( prUp < 0.5 && prInWing( prWPos ) < 0.5 ) {
    float prRo = prNoise( vec2( prUV.x * 3.3, prWPos.y * 0.13 + 3.0 ) ) * 0.65 + prNoise( vec2( prUV.x * 11.0, prWPos.y * 0.3 ) ) * 0.35;
    diffuseColor.rgb *= 1.0 - smoothstep( 0.52, 0.86, prRo ) * smoothstep( 0.6, 5.0, prWPos.y ) * vec3( 0.20, 0.21, 0.23 );
    float prMd = 1.0 - smoothstep( 0.08, 0.62, prWPos.y + ( prNoise( prUV * vec2( 1.4, 0.6 ) ) - 0.5 ) * 0.5 );
    diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.68, 0.62, 0.52 ), prMd * 0.6 );
  }
  #endif
  if ( prUp > 0.5 && prWPos.y < 0.03 && prInWing( prWPos ) > 0.5 ) {
    float prTr = texture2D( prWear, ( prWPos.xz - prWearR.xy ) * prWearR.zw ).r + ( prNoise( prUV * 0.8 + 3.0 ) - 0.5 ) * 0.42;
    prShade *= mix( 0.72, 1.02, smoothstep( 0.05, 0.75, prTr ) );
    float prNear = 1.0 - smoothstep( 5.0, 16.0, prDist );
    vec2 prHl = prUV * vec2( 1.7, 8.0 ) + prNoise( prUV * 0.5 ) * 7.0;
    prShade *= 1.0 - smoothstep( 0.80, 0.93, prNoise( prHl ) ) * smoothstep( 0.2, 0.7, prTr ) * 0.16 * prNear;
    float prSp = prNoise( prUV * 0.62 + 11.0 ) + ( prNoise( prUV * 4.0 ) - 0.5 ) * 0.10;
    prShade *= 1.0 - ( smoothstep( 0.76, 0.79, prSp ) * 0.07 + ( smoothstep( 0.745, 0.765, prSp ) - smoothstep( 0.775, 0.80, prSp ) ) * 0.08 );
  }
  #if PR_KIND == 5
  {
    vec2 prP = prWPos.xz;
    vec2 prWp = ( vec2( prNoise( prP * 0.8 ), prNoise( prP * 0.8 + 31.7 ) ) - 0.5 ) * 0.7 + ( vec2( prNoise( prP * 3.7 + 3.0 ), prNoise( prP * 3.7 + 9.0 ) ) - 0.5 ) * 0.30;
    vec4 prW = texture2D( prWear, ( prP + prWp - prWearR.xy ) * prWearR.zw );
    float prBig = prNoise( prP * 0.09 + 4.0 ) * 0.6 + prNoise( prP * 0.31 ) * 0.4;
    float prT = prW.r + ( prNoise( prP * 1.6 + 2.0 ) - 0.5 ) * 0.30 + ( prNoise( prP * 7.0 ) - 0.5 ) * 0.22 + smoothstep( 0.55, 0.85, prBig ) * 0.30 - prW.g * 0.25;
    float prN8 = 1.0 - smoothstep( 6.0, 22.0, prDist );
    float prBl = prNoise( prP * vec2( 34.0, 11.0 ) ) * 0.5 + prNoise( prP * vec2( 13.0, 41.0 ) + 5.0 ) * 0.5;
    float prTb = prT + ( prBl - 0.5 ) * 0.9 * prN8 + ( prNoise( prP * 17.0 ) - 0.5 ) * 0.35 * prN8;
    float prBare = smoothstep( 0.30, 0.86, prTb ), prThin = smoothstep( 0.02, 0.55, prT );
    vec3 prGr = diffuseColor.rgb * mix( vec3( 0.74, 0.72, 0.70 ), vec3( 0.98, 0.84, 0.78 ), prBig );
    prGr *= mix( vec3( 1.0 ), vec3( 0.76, 0.88, 0.70 ), clamp( prW.g * 1.2, 0.0, 1.0 ) );
    prGr = mix( prGr, vec3( 0.43, 0.375, 0.235 ), prThin * 0.72 );
    prGr *= 1.0 + ( prBl - 0.5 ) * 0.55 * prN8;
    float prDn = prNoise( prP * 0.7 + 17.0 ) * 0.5 + prNoise( prP * 5.3 ) * 0.3 + prNoise( prP * 23.0 ) * 0.2 * prN8;
    vec3 prDi = mix( vec3( 0.27, 0.20, 0.135 ), vec3( 0.43, 0.345, 0.245 ), prDn );
    vec2 prSc = floor( prP * 9.0 ), prSf = fract( prP * 9.0 ) - 0.5; float prSh = prHash( prSc );
    float prSt = step( 0.955, prSh ) * ( 1.0 - smoothstep( 0.16, 0.30, length( prSf + ( prSh - 0.977 ) * 8.0 ) ) ) * prN8;
    prDi = mix( prDi, vec3( 0.42, 0.38, 0.32 ), prSt * 0.6 );
    prDi *= 1.0 - ( 1.0 - smoothstep( 0.60, 0.80, prT ) ) * 0.16;
    diffuseColor.rgb = mix( prGr, prDi, prBare );
  }
  #endif
  #if PR_KIND == 2
  prShade *= 0.94 + 0.12 * prNoise( prUV * 0.18 ) ;
  #endif
  float prCy = min( abs( prWPos.y - 3.60 ), abs( prWPos.y - 7.50 ) );
  if ( prN.y < -0.5 && prCy < 0.004 && prInWing( prWPos ) > 0.5 ) {
    float prAx = prWPos.z < -38.0 ? prWPos.x : prWPos.z;
    float prPj = abs( fract( prAx / 1.2 + 0.5 ) - 0.5 ) * 1.2;
    prShade *= 1.0 - ( 1.0 - smoothstep( 0.006, 0.016, prPj ) ) * 0.30 * ( 1.0 - smoothstep( 6.0, 14.0, prDist ) );
    prShade *= 0.9 + 0.1 * prNoise( prUV * vec2( 0.6, 4.0 ) );
  }
  diffuseColor.rgb *= prShade;
}
#endif
`,FRAG_LIGHT=`if ( prOn > 0.5 && prInWing( prWPos ) > 0.5 ) {
  vec3 prN2 = normalize( prWNrm );
  #ifdef DOUBLE_SIDED
  prN2 *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  vec2 prMuv = prMaskUv( prWPos.xz + prN2.xz * 0.07 );
  vec4 prMk = texture2D( prMask, prMuv );
  bool prUpper = prWPos.y > `+(FY-.1).toFixed(2)+`;
  float prVis = prMk.g > 0.5 ? 0.0 : ( prUpper ? 1.0 : texture2D( prMaskS, prMuv ).r );
  reflectedLight.indirectDiffuse *= prIndoorAmb * ( prMk.g > 0.5 ? 0.8 : 1.0 );
  #ifndef PR_DIRCUT
  reflectedLight.directDiffuse *= prIndoorSun;
  reflectedLight.directSpecular *= prIndoorSun;
  #endif
  vec3 prSum = vec3( 0.0 );
  bool prFlr = prWPos.y < 0.03 && prN2.y > 0.9 && prMk.g < 0.5; vec3 prRef = vec3( 0.0 ), prR = vec3( 0.0, 1.0, 0.0 );
  if ( prFlr ) {
    prR = reflect( normalize( prWPos - cameraPosition ), vec3( 0.0, 1.0, 0.0 ) );
    prR.xz += ( vec2( prNoise( prWPos.xz * 5.0 ), prNoise( prWPos.xz * 5.0 + 19.0 ) ) - 0.5 ) * 0.035;
    prR = normalize( vec3( prR.x, max( prR.y, 0.02 ), prR.z ) );
  }
  for ( int i = 0; i < `+MAX_LAMPS+`; i ++ ) {
    if ( i >= prLampN ) break;
    vec3 prD = prLamp[ i ].xyz - prWPos; float prD2 = dot( prD, prD );
    vec3 prDir = prD * inversesqrt( prD2 );
    float prNl = max( dot( prN2, prDir ), 0.0 ) * 0.8 + 0.2;
    float prThrow = 0.18 + 0.82 * pow( max( prDir.y, 0.0 ), prCone );
    prSum += prLampCol[ i ] * ( prLamp[ i ].w * prNl * prThrow / ( 1.0 + prD2 * prFall ) );
    if ( prFlr ) prRef += prLampCol[ i ] * ( prLamp[ i ].w * 1.3 * pow( max( dot( prR, prDir ), 0.0 ), 170.0 ) );
  }
  prSum += prSkyCol * ( ( 0.22 + 0.78 * max( prN2.y, 0.0 ) ) * exp( - max( abs( prWPos.x ) - 4.4, 0.0 ) * 0.17 ) * ( 0.62 + 0.05 * prWPos.y ) );
  prSum *= prVis;
  if ( prSunDir.y > 0.06 && prMk.g < 0.5 ) {
    float prSn = dot( prN2, prSunDir );
    float prT = ( 8.93 - prWPos.y ) / prSunDir.y;
    float prS = prSn > 0.0 && prT > 0.0 ? prRoofLight( prWPos.xz + prSunDir.xz * prT, 0.015 + prT * 0.005 ) : 0.0;
    if ( prS > 0.0 ) {
      float prT2 = ( ( prWPos.y < 3.6 ? 3.75 : 6.0 ) - prWPos.y ) / prSunDir.y;
      if ( prT2 > 0.0 ) { vec2 prU2 = prMaskUv( prWPos.xz + prSunDir.xz * prT2 );
        prS *= step( texture2D( prMask, prU2 ).g, 0.5 ) * ( prWPos.y < 3.6 ? smoothstep( 0.55, 0.9, texture2D( prMaskS, prU2 ).r ) : 1.0 ); }
      prSum += prSunCol * ( prS * prSn );
    }
  }
  if ( prFlr ) {
    float prTs = 7.88 / prR.y; vec2 prQs = prWPos.xz + prR.xz * prTs;
    float prWd = 0.10 + prTs * 0.028; float prZi = clamp( floor( ( prQs.y + 40.5 ) / 6.5 + 0.5 ), 0.0, 4.0 );
    vec2 prDs = vec2( prQs.x, max( abs( prQs.y + 40.5 - 6.5 * prZi ) - 2.0, 0.0 ) );
    prRef += vec3( 1.0, 0.95, 0.82 ) * ( prStrip * 2.6 * exp( - dot( prDs, prDs ) / ( prWd * prWd ) ) * ( 0.10 / prWd + 0.12 ) );
    float prTg = 8.93 / prR.y; prRef += prSkyCol * ( 1.5 * prRoofLight( prWPos.xz + prR.xz * prTg, 0.10 + prTg * 0.03 ) );
    float prOp = smoothstep( 0.5, 0.9, texture2D( prMaskS, prMaskUv( prWPos.xz + prR.xz * ( 3.75 / prR.y ) ) ).r );
    float prSl = smoothstep( 0.0, 0.8, texture2D( prWear, ( prWPos.xz - prWearR.xy ) * prWearR.zw ).r + ( prNoise( prWPos.xz * 0.8 + 3.0 ) - 0.5 ) * 0.5 );
    prSl = ( 0.35 + 0.65 * prSl ) * ( 0.75 + 0.5 * prNoise( prWPos.xz * vec2( 2.1, 2.7 ) ) );
    reflectedLight.directDiffuse += prRef * ( prOp * prSl * ( 0.045 + 0.55 * pow( 1.0 - prR.y, 4.0 ) ) );
  }
  if ( prMk.g > 0.5 ) {
    vec2 prTc = ( floor( ( prWPos.xz + prN2.xz * 0.07 + vec2( 16.0, 44.0 ) ) / `+MASK_RES.toFixed(2)+" ) + 0.5 ) * "+MASK_RES.toFixed(2)+` - vec2( 16.0, 44.0 );
    vec3 prC = vec3( prTc.x + ( prMk.b - 0.5 ) * 6.0, ( prUpper ? `+FY.toFixed(2)+" : 0.0 ) + "+(CH-.2).toFixed(2)+`, prTc.y + ( prMk.a - 0.5 ) * 6.0 );
    vec3 prD = prC - prWPos; float prD2 = dot( prD, prD );
    float prNl = max( dot( prN2, prD * inversesqrt( prD2 + 1e-4 ) ), 0.0 ) * 0.75 + 0.25;
    prSum += vec3( 1.0, 0.86, 0.66 ) * ( prCellLamp * 1.25 * prNl / ( 1.0 + prD2 * 0.16 ) );
  }
  reflectedLight.directDiffuse += diffuseColor.rgb * prSum;
}
`,DIR_TOKEN="getDirectionalLightInfo( directionalLight, directLight );";function dirCutChunk(){const src=THREE.ShaderChunk&&THREE.ShaderChunk.lights_fragment_begin;return typeof src!="string"||src.indexOf(DIR_TOKEN)<0?null:`float prDirK = ( prOn > 0.5 && prInWing( prWPos ) > 0.5 ) ? prIndoorSun : 1.0;
`+src.split(DIR_TOKEN).join(DIR_TOKEN+`
		directLight.color *= prDirK;`)}const KEY="prisonlook-v3";function patch(mat,kind){if(!mat||mat._prKind===kind&&mat.onBeforeCompile===mat._prWrap||!(mat.isMeshLambertMaterial||mat.isMeshStandardMaterial||mat.isMeshPhongMaterial))return!1;const prev=mat.onBeforeCompile&&mat.onBeforeCompile!==mat._prWrap?mat.onBeforeCompile:mat._prPrev||null,prevKey=mat._prPrevKey!=null&&prev===mat._prPrev?mat._prPrevKey:prev?mat.customProgramCacheKey&&mat.customProgramCacheKey!==mat._prKeyFn?mat.customProgramCacheKey():prev.toString():"",wrap=function(sh,renderer){prev&&prev.call(this,sh,renderer);const v=sh.vertexShader,f=sh.fragmentShader;if(v.indexOf("#include <common>")<0||v.indexOf("#include <project_vertex>")<0||f.indexOf("#include <common>")<0||f.indexOf("#include <aomap_fragment>")<0||f.indexOf("#include <color_fragment>")<0||v.indexOf("#include <defaultnormal_vertex>")<0)return;for(const k in U)sh.uniforms[k]=U[k];sh.vertexShader=v.replace("#include <common>",`#include <common>
`+VERT_PARS).replace("#include <project_vertex>",`#include <project_vertex>
`+VERT_MAIN);const dc=f.indexOf("#include <lights_fragment_begin>")>=0?dirCutChunk():null;sh.fragmentShader=f.replace("#include <common>",`#include <common>
#define PR_KIND `+kind+`
`+(dc?`#define PR_DIRCUT 1
`:"")+FRAG_PARS).replace("#include <color_fragment>",`#include <color_fragment>
`+FRAG_SURFACE).replace("#include <lights_fragment_begin>",function(){return dc||"#include <lights_fragment_begin>"}).replace("#include <aomap_fragment>",`#include <aomap_fragment>
`+FRAG_LIGHT)},keyFn=function(){return prevKey+"|"+KEY+"|"+kind};return mat._prPrev=prev,mat._prPrevKey=prevKey,mat._prWrap=wrap,mat._prKeyFn=keyFn,mat._prKind=kind,mat.onBeforeCompile=wrap,mat.customProgramCacheKey=keyFn,mat.needsUpdate=!0,!0}const _hsl={h:0,s:0,l:0},WEATHERED={panel:1,block:1,concrete:1,brick:1};function kindOf(o,m){if(m.userData&&m.userData.prKind!=null)return m.userData.prKind;if(o.userData&&o.userData.prKind!=null)return o.userData.prKind;if(o.name==="batch-wall")return 1;if(m.userData&&WEATHERED[m.userData.prisonKit])return 4;const g=o.geometry,p=g&&g.parameters;if(p&&p.width!=null&&p.height!=null&&p.depth!=null&&m.color&&!m.vertexColors){const sx=Math.abs(o.scale.x),sy=Math.abs(o.scale.y),sz=Math.abs(o.scale.z),d=[p.width*sx,p.height*sy,p.depth*sz].sort((a,b)=>a-b);if(m.color.getHSL(_hsl),d[0]<=1.05&&d[1]>=1.6&&d[2]>=1.6&&_hsl.s<.22&&_hsl.l>.3)return p.height*sy===d[0]?2:m.map?0:1}return 0}function actorGroups(){const s=new Set;for(const list of[CBZ.npcs,CBZ.guards])for(const a of list||[])a&&a.group&&s.add(a.group);return CBZ.playerChar&&CBZ.playerChar.group&&s.add(CBZ.playerChar.group),s}let swept=0;function sweep(){const root=CBZ.prisonRoot;if(!root)return 0;const skipPeds=!(CBZ.CONFIG&&CBZ.CONFIG.PED_INSTANCED===!1)?new Set:null;if(skipPeds)for(const list of[CBZ.npcs,CBZ.guards])for(const a of list||[])a&&a.group&&skipPeds.add(a.group);const actors=actorGroups();let n=0;const visit=(o,actor)=>{if(skipPeds&&skipPeds.has(o))return;if(actors.has(o)&&(actor=!0),o.isMesh&&o.material&&!o.isSkinnedMesh){const mats=Array.isArray(o.material)?o.material:[o.material];for(const m of mats){if(!m||m.transparent||m.isShaderMaterial||m.isMeshBasicMaterial||m._prSkip)continue;const k=actor?3:kindOf(o,m),want=m._prKind!=null&&m._prKind!==0&&k===0?m._prKind:k;patch(m,want)&&n++}}const ch=o.children;for(let i=0;i<ch.length;i++)visit(ch[i],actor)};return visit(root,!1),CBZ.playerChar&&CBZ.playerChar.group&&CBZ.playerChar.group.parent!==root&&visit(CBZ.playerChar.group,!0),swept+=n,n}let lampsBuilt=!1;const hall=[],night=[];function collectLamps(){const cages=CBZ.cellblockCages||[];for(const c of cages)hall.push({x:c.x,y:7.3,z:c.z,c});for(const s of[[0,-12],[0,-20],[0,-28],[0,-36],[-9.5,-30],[9.5,-30]])night.push({x:s[0],y:8.2,z:s[1]});lampsBuilt=hall.length>0}const HALL_COL=new THREE.Color(1,.9,.74),NIGHT_COL=new THREE.Color(.55,.68,.95),TUNE={hall:2.2,night:.55,amb:.27,ambDay:.13,sun:.14,sky:.32,shaft:.7};let level=1,nightLevel=0;function drive(dt){const g=CBZ.game,on=!!(g&&g.mode==="escape"&&CBZ.prisonRoot&&CBZ.prisonRoot.visible);if(U.prOn.value=on?1:0,!on)return;lampsBuilt||collectLamps();const lamp=CBZ.ceilingLamp,lit=!lamp||lamp.material.emissive.getHex()!==0,PL=CBZ.prisonLights,cut=!!(CBZ.breaker&&CBZ.breaker.sabotaged)||!!(PL&&PL.blackout&&PL.blackout());level=lit?1:0,nightLevel=!lit&&!cut?1:0;let n=0;if(level>0)for(const h of hall){if(n>=MAX_LAMPS)break;U.prLamp.value[n].set(h.x,h.y,h.z,TUNE.hall*level*(h.c.k==null?1:h.c.k)),U.prLampCol.value[n].copy(HALL_COL),n++}if(nightLevel>0)for(const h of night){if(n>=MAX_LAMPS)break;U.prLamp.value[n].set(h.x,h.y,h.z,TUNE.night*nightLevel),U.prLampCol.value[n].copy(NIGHT_COL),n++}U.prLampN.value=n,U.prCellLamp.value=level;const day=CBZ.dayness==null?1:Math.max(0,Math.min(1,CBZ.dayness*2));U.prIndoorAmb.value=TUNE.amb+TUNE.ambDay*day,U.prIndoorSun.value=TUNE.sun,roofLights(day),U.prStrip.value=level>0?1:nightLevel*.1}const _sky=new THREE.Color,_sv=new THREE.Vector3,_st=new THREE.Vector3;function roofLights(day){const sc=CBZ.scene,fog=sc&&sc.fog,sun=CBZ.sun,W=CBZ.weather;fog&&fog.color?_sky.copy(fog.color):_sky.setRGB(.62,.7,.78);const over=W?Math.min(1,W.overcast||0):0,flash=W?Math.min(1,W.flash||0):0,k=.03+.97*day;_sky.lerp(_st2.setRGB(.8,.87,.95),.45*day).multiplyScalar(k),U.prSkyCol.value.copy(_sky).multiplyScalar(TUNE.sky*(1-over*.3)+flash);const M=CBZ.wingRoofLights&&CBZ.wingRoofLights.material;M&&M.color&&M.color.copy(_sky).multiplyScalar(1.05+flash),sun&&(_sv.copy(sun.position),sun.target&&_sv.sub(_st.copy(sun.target.position)),_sv.normalize(),U.prSunDir.value.copy(_sv),U.prSunCol.value.copy(sun.color).multiplyScalar(sun.intensity*TUNE.shaft*(1-over*.85)))}const _st2=new THREE.Color;let wasOn=!1,maskDone=!1,lastQual=null;CBZ.onPrisonDown&&CBZ.onPrisonDown(function(){hall.length=night.length=0,lampsBuilt=maskDone=wasOn=!1,grassMesh=null}),CBZ.onAlways(95.5,function(dt){if(drive(dt||.016),!!!U.prOn.value){wasOn=!1;return}!maskDone&&CBZ.cellblock&&CBZ.cellblock.cells&&CBZ.cellblock.cells.length&&(buildMask(),buildWear(),buildGrass(),maskDone=!0);const q=CBZ.qualityLevel!=null?CBZ.qualityLevel:null;(!wasOn||q!==lastQual)&&(wasOn=!0,lastQual=q,sweep())}),CBZ.prisonLook={uniforms:U,tune:TUNE,sweep,patch,wearAt,audit:function(){return{on:U.prOn.value,lamps:U.prLampN.value,hall:hall.length,patched:swept,mask:!!U.prMask.value,tufts:grassMesh?grassMesh.count:0,level:+level.toFixed(2),night:+nightLevel.toFixed(2)}}}})();

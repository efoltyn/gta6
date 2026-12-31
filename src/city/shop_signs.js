(function(){"use strict";const CBZ=window.CBZ=window.CBZ||{},THREE=window.THREE;if(!THREE||!THREE.MeshLambertMaterial)return;const STYLE={letters:0,box:1,board:2,pin:3,neon:4,ghost:5},LOW=CBZ.deviceClass==="phone",AW=2048,AH=1024,ROW=64,CAP=38,REACH=13,ROWS=1024,COLS=6,night={value:0},FONT={grotesk:"800 $px 'Helvetica Neue', Helvetica, Arial, 'Liberation Sans', sans-serif",round:"700 $px 'Avenir Next', Futura, 'Century Gothic', 'Trebuchet MS', 'Helvetica Neue', Arial, sans-serif",serif:"700 $px Baskerville, Georgia, 'Times New Roman', 'Liberation Serif', serif",slab:"900 $px Rockwell, 'Courier New', Georgia, serif",plain:"700 $px 'Helvetica Neue', Helvetica, Arial, 'Liberation Sans', sans-serif",thin:"300 $px 'Helvetica Neue', Helvetica, Arial, 'Liberation Sans', sans-serif",script:"italic 700 $px Georgia, 'Times New Roman', 'Liberation Serif', serif",narrow:"700 $px 'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', Arial, sans-serif"},FACE_OF={letters:"grotesk",box:"grotesk",board:"serif",pin:"serif",neon:"round",ghost:"narrow"},INF=1e10;function edt(g,w,h,f,v,z){const line=function(o,step,n){for(let q=0;q<n;q++)f[q]=g[o+q*step];let k=0;v[0]=0,z[0]=-INF,z[1]=INF;for(let q=1;q<n;q++){let s=0;do{const r=v[k];s=(f[q]-f[r]+q*q-r*r)/(q-r)/2}while(s<=z[k]&&--k>-1);k++,v[k]=q,z[k]=s,z[k+1]=INF}for(let q=0,i=0;q<n;q++){for(;z[i+1]<q;)i++;const r=v[i];g[o+q*step]=f[r]+(q-r)*(q-r)}};for(let x=0;x<w;x++)line(x,w,h);for(let y=0;y<h;y++)line(y*w,1,w)}let pen=null,penC=null;function brush(w){return penC||(penC=document.createElement("canvas"),penC.height=ROW,pen=penC.getContext&&penC.getContext("2d",{willReadFrequently:!0})),!pen||!pen.getImageData||!pen.measureText?null:(penC.width<w&&(penC.width=w),pen)}function split(text,lines){const W=text.split(/\s+/);if(W.length<2)return[text];if(lines>2&&W.length===3)return W;let best=null,len=1e9;for(let i=1;i<W.length;i++){const a=W.slice(0,i).join(" "),b=W.slice(i).join(" "),m=Math.max(a.length,b.length);m<len&&(len=m,best=[a,b])}return best}const pages=[],strips=new Map;function page(){const data=new Uint8Array(AW*AH),row=new Float32Array(ROWS*COLS*4),map=new THREE.DataTexture(data,AW,AH,THREE.RedFormat,THREE.UnsignedByteType);map.minFilter=map.magFilter=THREE.LinearFilter,map.generateMipmaps=!1,map.unpackAlignment=1,map.name="sign-letters";const tab=new THREE.DataTexture(row,COLS,ROWS,THREE.RGBAFormat,THREE.FloatType);tab.minFilter=tab.magFilter=THREE.NearestFilter,tab.generateMipmaps=!1,tab.name="sign-table",CBZ.freeDataAfterUpload&&CBZ.freeDataAfterUpload(map);const P={row,map,tab,x:0,y:0,n:1,rows:new Map,mat:null,full:!1};return P.mat=material(P),pages.push(P),P}let desk=null;function tables(n,m){let T=desk&&desk.deref();return(!T||T.out.length<n||T.f.length<m)&&(T={out:new Float64Array(n),inn:new Float64Array(n),f:new Float64Array(m),v:new Uint16Array(m),z:new Float64Array(m+1)},desk=new WeakRef(T)),T}function strip(text,font,lines){const key=font+"|"+lines+"|"+text;let S=strips.get(key);if(S)return S;const L=lines>1?split(text,lines):[text],cap=[CAP,CAP,18,13][L.length],gap=L.length>2?5:8,c=brush(16),px=cap/.716,css=FONT[font].replace("$px",px.toFixed(1)+"px");let wide=0;if(c){c.font=css;for(const l of L)wide=Math.max(wide,c.measureText(l).width)}const squeeze=Math.min(1,(AW-2*REACH-2)/Math.max(1,wide)),w=Math.max(4*REACH,Math.ceil(wide*squeeze)+2*REACH);let P=pages[pages.length-1];if((!P||P.full)&&(P=page()),P.x+w>AW&&(P.x=0,P.y+=ROW),P.y+ROW>AH&&(P.full=!0,P=page()),S={P,x:P.x,y:P.y,w,cap,tall:L.length*(cap+gap)-gap,wide:wide*squeeze},P.x+=w,strips.set(key,S),!c)return S;const d=brush(w);d.setTransform(1,0,0,1,0,0),d.fillStyle="#000",d.fillRect(0,0,w,ROW),d.font=css,d.fillStyle="#fff",d.textAlign="center",d.textBaseline="alphabetic",d.setTransform(squeeze,0,0,1,w/2,0);for(let i=0;i<L.length;i++)d.fillText(L[i],0,(ROW-S.tall)/2+cap+i*(cap+gap));const img=d.getImageData(0,0,w,ROW).data,n=w*ROW,m=Math.max(w,ROW),T=tables(n,m),out=T.out,inn=T.inn,f=T.f,v=T.v,z=T.z;for(let i=0;i<n;i++){const a=img[i*4]/255;if(a>=1)out[i]=0,inn[i]=INF;else if(a<=0)out[i]=INF,inn[i]=0;else{const q=.5-a;out[i]=q>0?q*q:0,inn[i]=q<0?q*q:0}}edt(out,w,ROW,f,v,z),edt(inn,w,ROW,f,v,z);const D=P.map.image.data;for(let y=0;y<ROW;y++)for(let x=0;x<w;x++){const i=y*w+x,s=Math.sqrt(out[i])-Math.sqrt(inn[i]);D[(S.y+y)*AW+S.x+x]=Math.max(0,Math.min(255,Math.round(255*(.5-s/(2*REACH)))))}return P.map.image.data=D,P.map.needsUpdate=!0,CBZ.packImage&&(clearTimeout(P.rest),P.rest=setTimeout(function(){CBZ.packImage(P.map)},1e4)),S}const V_HEAD=`varying vec3 vSgP;
varying vec2 vSgQ;
flat varying vec3 vSgN;
flat varying float vSgI;
`,V_BODY=`
  { float sgI = floor( uv.x / 64.0 + 0.5 ); vSgI = sgI; vSgQ = vec2( uv.x - sgI * 64.0, uv.y ); vSgP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vSgN = normalize( mat3( modelMatrix ) * normal ); }
`,F_HEAD=V_HEAD+`uniform sampler2D sgMap;
uniform highp sampler2D sgTab;
uniform float sgNight;
vec4 sgA, sgB, sgC, sgD, sgE, sgF; vec3 sgGlow, sgOut; vec2 sgPx;
vec4 sgRow( int k ) { return texelFetch( sgTab, ivec2( k, int( vSgI + 0.5 ) ), 0 ); }
float sgDist( vec2 p ) { vec2 q = p * sgA.zw, e = clamp( q, - sgF.xy, sgF.xy ); return ( 0.5 - textureLod( sgMap, sgA.xy + e, 0.0 ).r ) * sgD.w + length( ( q - e ) / sgA.zw ); }
vec2 sgSlope( vec2 p ) { float e = sgD.w * 0.03; return vec2( sgDist( p + vec2( e, 0.0 ) ) - sgDist( p - vec2( e, 0.0 ) ), sgDist( p + vec2( 0.0, e ) ) - sgDist( p - vec2( 0.0, e ) ) ) + 1e-6; }
float sgHash2( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1130 ) ); float q = dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y + q ) * ( p.x * 17.0 + q ) ); }
float sgNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( sgHash2( i ), sgHash2( i + vec2( 1.0, 0.0 ) ), f.x ), mix( sgHash2( i + vec2( 0.0, 1.0 ) ), sgHash2( i + 1.0 ), f.x ), f.y ); }
float sgHash( float x ) { return fract( sin( x * 12.9898 ) * 43758.5453 ); }
vec3 sgSign( out vec3 n ) {
  vec3 N = normalize( vSgN ), T = normalize( vec3( N.z, 0.0, - N.x ) ); n = N; sgGlow = vec3( 0.0 );
  sgA = sgRow( 0 ); sgB = sgRow( 1 ); sgC = sgRow( 2 ); sgD = sgRow( 3 ); sgE = sgRow( 4 ); sgF = sgRow( 5 );
  vec2 p = vSgQ, hs = sgB.xy * 0.5;
  if ( p.y > 32.0 ) return sgE.rgb;
  float px = 0.5 * ( length( sgPx ) + 1e-5 ), in1 = min( hs.x - abs( p.x ), hs.y - abs( p.y ) ), deep = sgB.z; int st = int( sgB.w + 0.5 );
  float d = sgDist( p ), aa = max( px, 0.0006 );
  vec3 paint = sgD.rgb;
  if ( st == 1 ) {
    float rim = 0.032, onRim = smoothstep( rim + aa, rim - aa, in1 );
    float ink = smoothstep( aa, - aa, d ), bar = smoothstep( aa, - aa, abs( p.y + hs.y - 0.085 ) - 0.016 ) * step( 0.5, sgF.w );
    vec3 c = mix( paint, sgE.rgb, bar ); c = mix( c, sgC.rgb, ink );
    float tube = 0.80 + 0.20 * cos( p.y / hs.y * 6.283 ), edge = smoothstep( 0.0, 0.09, in1 );
    float gain = min( 1.9, 0.86 / max( max( c.r, c.g ), max( c.b, 0.05 ) ) ) * ( 1.0 - 0.6 * ink * step( dot( sgC.rgb, vec3( 0.3, 0.6, 0.1 ) ), dot( paint, vec3( 0.3, 0.6, 0.1 ) ) ) );
    sgGlow = c * ( 0.12 + gain * sgNight * tube * ( 0.72 + 0.28 * edge ) ) * ( 1.0 - onRim );
    c *= 1.0 - 0.35 * exp( - max( in1 - rim, 0.0 ) / 0.012 );
    float s = in1 / rim; vec3 alu = vec3( 0.60, 0.61, 0.62 ) * ( s < 0.25 ? 1.12 : 0.92 );
    if ( s < 0.25 && px < 0.012 ) n = normalize( N + ( hs.x - abs( p.x ) < hs.y - abs( p.y ) ? T * sign( p.x ) : vec3( 0.0, sign( p.y ), 0.0 ) ) );
    return mix( c, alu, onRim );
  }
  if ( st == 2 ) {
    float rim = 0.045, onRim = smoothstep( rim + aa, rim - aa, in1 );
    float wear1 = 0.90 + 0.14 * sgHash( floor( p.y / 0.19 + 40.0 ) + sgC.w * 17.0 ) - 0.10 * smoothstep( 0.0015 + aa, 0.0, abs( fract( p.y / 0.19 + 0.5 ) - 0.5 ) * 0.19 );
    vec3 c = paint * wear1;
    c = mix( c, sgC.rgb * 0.92, 0.9 * smoothstep( aa, - aa, abs( in1 - 0.085 ) - 0.0045 ) );
    float drop = min( sgDist( p + vec2( -0.011, 0.012 ) ), sgDist( p + vec2( -0.022, 0.024 ) ) );
    c = mix( c, sgE.rgb * 0.55, smoothstep( aa, - aa, drop ) );
    c = mix( c, sgE.rgb, smoothstep( aa, - aa, d - 0.009 ) );
    c = mix( c, sgC.rgb * ( 0.93 + 0.14 * clamp( p.y / hs.y, -1.0, 1.0 ) ), smoothstep( aa, - aa, d ) );
    c = mix( c, sgE.rgb * 1.15, onRim );
    c *= 1.0 - 0.45 * exp( - abs( in1 - rim ) / 0.010 );
    if ( onRim > 0.5 && px < 0.012 ) { float s = ( in1 / rim - 0.45 ) * 1.6; n = normalize( N - s * ( hs.x - abs( p.x ) < hs.y - abs( p.y ) ? T * sign( p.x ) : vec3( 0.0, sign( p.y ), 0.0 ) ) ); }
    sgGlow = c * vec3( 1.0, 0.84, 0.62 ) * sgNight * 0.55;
    if ( sgF.w > 0.5 ) { float u = ( p.x / sgB.x + 0.5 ) * sgF.w, k = ( fract( u ) - 0.5 ) * sgB.x / sgF.w; sgGlow += c * vec3( 1.0, 0.84, 0.62 ) * sgNight * ( 2.9 - 1.9 * smoothstep( 0.10, 0.45, max( paint.r, paint.g ) ) ) * exp( - k * k / 0.30 ) * ( 0.70 + 0.30 * p.y / hs.y ); }
    return c;
  }
  if ( st == 5 ) {
    vec2 w = vSgP.xz + vec2( vSgP.y * 0.37, 91.0 ); float s = w.x + w.y; vec2 g = vec2( s, vSgP.y );
    float n1 = sgNoise( g * 0.9 ) * 0.50 + sgNoise( g * 4.3 ) * 0.30 + sgNoise( g * 19.0 ) * 0.20, jy = abs( fract( vSgP.y / 0.075 ) - 0.07 ) * 0.075;
    n1 -= 0.10 * smoothstep( 0.012, 0.0, jy ) * ( 1.0 - smoothstep( 0.004, 0.03, px ) ) + 0.22 * smoothstep( 0.5, 0.0, in1 );
    float ink = smoothstep( aa, - aa, d ), rule = smoothstep( aa, - aa, abs( in1 - 0.22 ) - 0.045 );
    if ( n1 < mix( 0.40, 0.33, max( ink, rule ) ) ) discard;
    return mix( paint, sgC.rgb, max( ink, rule ) ) * ( 0.80 + 0.45 * n1 );
  }
  vec3 v = normalize( vSgP - cameraPosition ); vec2 dir = vec2( dot( v, T ), v.y ) / max( - dot( v, N ), 0.10 );
  float run = length( dir ), z = deep, dq = d; vec2 q = p + dir * deep; bool side = false;
  float face = st == 4 ? 0.0 : smoothstep( aa, - aa, d );
`+(LOW?"":`  if ( st != 4 && face < 1.0 && px < deep * 1.2 && run > 0.02 ) {
    z = 0.0; q = p;
    for ( int i = 0; i < 9; i ++ ) { float s = max( dq, 0.0012 ) / run; if ( z + s >= deep ) { z = deep; q = p + dir * deep; break; } z += s; q = p + dir * z; dq = sgDist( q ); if ( dq < 0.0010 ) { side = true; break; } }
  }
`)+`  vec3 c; vec3 glow = vec3( 0.0 );
  if ( side ) {
    c = ( st == 3 ? sgC.rgb * 0.62 : sgE.rgb ) * mix( 1.0, 0.5, z / deep ); vec2 g = normalize( sgSlope( q ) ); n = normalize( T * g.x + vec3( 0.0, g.y, 0.0 ) + N * 0.05 );
    if ( st == 3 ) glow = vec3( 1.0, 0.80, 0.55 ) * 0.30 * sgNight * z / deep;
  } else {
    float dp = sgDist( q );
    c = paint * ( 0.96 + 0.05 * sgHash( floor( ( q.x + hs.x ) / 1.22 ) + sgC.w * 31.0 ) );
    float j = abs( fract( ( q.x + hs.x ) / 1.22 + 0.5 ) - 0.5 ) * 1.22; if ( hs.x > 1.0 ) c *= 1.0 - 0.45 * clamp( 0.003 / max( px, 0.003 ), 0.0, 1.0 ) * smoothstep( 0.002 + aa, 0.0, j );
    if ( st != 4 ) { float sh = sgDist( q + vec2( 0.35, 1.0 ) * deep * 0.75 ); c *= 1.0 - 0.38 * smoothstep( 0.022, -0.022, sh ); c *= 1.0 - 0.35 * exp( - max( dp, 0.0 ) / 0.018 ); }
    if ( st == 0 ) glow = sgC.rgb * ( 0.15 + c ) * 1.7 * exp( - max( dp, 0.0 ) / 0.045 ) * sgNight;
    if ( st == 3 ) glow = vec3( 1.0, 0.80, 0.55 ) * ( 0.30 + 1.3 * c ) * 1.1 * exp( - max( dp, 0.0 ) / 0.040 ) * sgNight;
  }
  if ( st == 4 ) {
    c = mix( c, sgC.rgb * 0.16, smoothstep( aa, - aa, d ) );
    float r = 0.0070, off = abs( d + 0.016 ), tube = clamp( ( r - off ) / max( px, 0.0008 ) + 0.5, 0.0, 1.0 ) * min( 1.0, 2.2 * r / max( px, r ) );
    float on = 0.42 + 0.58 * sgNight, core = exp( - off * off / ( r * r * 0.35 ) );
    c = mix( c, mix( sgC.rgb, vec3( 1.0 ), 0.45 ) * 0.8, tube );
    glow = ( mix( sgC.rgb, vec3( 1.0 ), 0.62 * core ) * tube * 1.05 + sgC.rgb * ( 0.42 * exp( - max( off - r, 0.0 ) / 0.018 ) + 0.16 * exp( - abs( d ) / 0.075 ) ) * ( 0.25 + 0.75 * sgNight ) ) * on;
  } else if ( face > 0.0 ) {
    vec3 f = sgC.rgb, e = vec3( 0.0 );
    if ( st == 0 ) { float cap = smoothstep( aa, - aa, abs( d + 0.006 ) - 0.006 ) * clamp( 0.012 / max( px, 0.006 ) , 0.0, 1.0 ); e = f * ( 0.08 + 1.85 * sgNight * ( 0.70 + 0.30 * smoothstep( 0.0, 0.05, - d ) ) ) * ( 1.0 - cap ); f = mix( f * 0.94, sgE.rgb, cap ); }
    else { f *= 0.90 + 0.16 * p.y / hs.y; if ( d > - 0.004 && px < 0.004 ) n = normalize( N * 1.2 + T * sgSlope( p ).x / length( sgSlope( p ) ) + vec3( 0.0, sgSlope( p ).y / length( sgSlope( p ) ), 0.0 ) ); }
    c = mix( c, f, face ); glow = mix( glow, e, face ); if ( face > 0.5 && st == 0 ) n = N;
  }
  if ( hs.x > 1.0 ) c *= 1.0 - 0.42 * exp( - max( hs.y - p.y, 0.0 ) / 0.045 );
  sgGlow = glow; return c;
}
`;function material(P){const make=function(sheet2){const m2=new THREE.MeshLambertMaterial({color:16777215});return m2.name=sheet2?"signs that stand still":"shop sign",m2._shared=!0,m2.defines={SHOP_SIGN:""},m2.onBeforeCompile=function(sh){sh.uniforms.sgMap={value:P.map},sh.uniforms.sgTab={value:P.tab},sh.uniforms.sgNight=night,sh.vertexShader=V_HEAD+sh.vertexShader.replace("#include <project_vertex>",V_BODY+"#include <project_vertex>"),sh.fragmentShader=F_HEAD+sh.fragmentShader.replace("#include <color_fragment>","sgPx = fwidth( vSgQ ); diffuseColor = vec4( sgSign( sgOut ), 1.0 );").replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
  normal = normalize( ( viewMatrix * vec4( sgOut, 0.0 ) ).xyz );`).replace("#include <emissivemap_fragment>","totalEmissiveRadiance += sgGlow;")},m2.customProgramCacheKey=function(){return"shop-sign-4"},m2},m=make(!1);let sheet=null;return m.userData.stand={key:"sign"+pages.length,own:!0,attrs:[["uv",2]],mat:function(){return sheet||(sheet=make(!0))},put:function(w,o,x,y,z){code(w,x,y,z,o.geometry.userData.sign)}},m}function code(w,x,y,z,S){if(!S){w[0]=w[1]=0;return}const front=S.two?Math.abs(Math.abs(z)-S.two/2)<1e-4:z>-1e-4;w[0]=(S.two&&z<0?-x:x)+64*S.id,w[1]=front?y:y+64}function box(w,h,S,deep){const g=new THREE.BufferGeometry,X=w/2,Y=h/2,p=[],n=[],u=[],q=[0,0],quad=function(a2,nx,ny,nz){for(const i of[0,1,2,0,2,3]){const c=a2[i];p.push(c[0],c[1],c[2]),n.push(nx,ny,nz),code(q,c[0],c[1],c[2],S),u.push(q[0],q[1])}},f=S.two?S.two/2:0,b=S.two?-f+5e-4:-deep,a=f-5e-4;return quad([[-X,-Y,f],[X,-Y,f],[X,Y,f],[-X,Y,f]],0,0,1),S.two&&quad([[X,-Y,-f],[-X,-Y,-f],[-X,Y,-f],[X,Y,-f]],0,0,-1),(deep>0||S.two)&&(quad([[X,-Y,a],[X,-Y,b],[X,Y,b],[X,Y,a]],1,0,0),quad([[-X,-Y,b],[-X,-Y,a],[-X,Y,a],[-X,Y,b]],-1,0,0),quad([[-X,Y,a],[X,Y,a],[X,Y,b],[-X,Y,b]],0,1,0),quad([[-X,-Y,b],[X,-Y,b],[X,-Y,a],[-X,-Y,a]],0,-1,0)),g.setAttribute("position",new THREE.Float32BufferAttribute(p,3)),g.setAttribute("normal",new THREE.Float32BufferAttribute(n,3)),g.setAttribute("uv",new THREE.Float32BufferAttribute(u,2)),g.userData.sign=S,g.computeBoundingSphere(),g}function mesh(o){const style=STYLE[o.style]!=null?o.style:"box",text=String(o.text||"").toUpperCase(),font=FONT[o.font]?o.font:FACE_OF[style],lines=o.lines||1,deep=style==="letters"?.07:style==="pin"?.032:0,end=style==="board"?o.lamps||0:style==="box"&&o.bar?1:0,room=o.maxText||o.w-.3,same=[text,font,lines,style,o.w,o.h,o.letter||.3,room,o.face,o.panel,o.trim,end].join("|");let S=strip(text,font,lines),P=S.P,id=P.rows.get(same);id==null&&P.n>=ROWS&&(P.full=!0,strips.delete(font+"|"+lines+"|"+text),S=strip(text,font,lines),P=S.P,id=P.rows.get(same));const k=Math.min((o.letter||.3)/S.cap,room/S.wide,(o.h-.08)/S.tall);if(id==null){P.rows.set(same,id=P.n++);const R=P.row,i=id*COLS*4,rgb=function(at,hex){R[at]=(hex>>16&255)/255,R[at+1]=(hex>>8&255)/255,R[at+2]=(hex&255)/255};R[i]=(S.x+S.w/2)/AW,R[i+1]=(S.y+ROW/2)/AH,R[i+2]=1/(k*AW),R[i+3]=-1/(k*AH),R[i+4]=o.w,R[i+5]=o.h,R[i+6]=deep,R[i+7]=STYLE[style],rgb(i+8,o.face),R[i+11]=CBZ.hash01?CBZ.hash01(text.length*7.3,text.charCodeAt(0)||1,1302):.5,rgb(i+12,o.panel),R[i+15]=2*REACH*k,rgb(i+16,o.trim),R[i+19]=0,R[i+20]=(S.w/2-.5)/AW,R[i+21]=(ROW/2-.5)/AH,R[i+22]=0,R[i+23]=end,P.tab.needsUpdate=!0}const Q={id,two:o.two||0},m=new THREE.Mesh(box(o.w,o.h,Q,o.back||0),P.mat);return m.castShadow=!1,m.receiveShadow=!0,m.userData.textWidth=S.wide*k,m}const TRADE={bar:"neon",casino:"neon",food:"letters",gas:"box",pharmacy:"letters",electronics:"letters",gym:"letters",pawn:"box",hardware:"board",guns:"board",barber:"board",jewelry:"pin",clothing:"pin",eyewear:"pin",shoes:"pin",realtor:"pin",bank:"pin",hospital:"letters",security:"letters",cityhall:"pin",courthouse:"pin",federal:"pin",dmv:"pin",postoffice:"pin",transit:"letters",carlot:"letters",chop:"board",barbershop:"board",motel:"neon"};CBZ.shopSign={mesh,kindFor:function(kind,name){return TRADE[kind]||["letters","box","board"][String(name||"").length%3]},night:function(n){night.value=n},pages}})();

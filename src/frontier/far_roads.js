/* Frontier's roads, streets and yards, as one sees them from a plane.

   Owner, 2026-12-23, from a B-2: "fix how I can't see roads and shit when flying in frontier".

   A phone lays the asphalt of a highway and the ground of a town when one comes near (city/highways.js, places.js: jobs of
   core/citystream.js), and over 140 metres of height it lays none at all (citystream.js workFrame). Whatever was not laid
   was bare ground: from the air the country had no roads. So they are in the ground itself now, all of them, always:
   one picture of the whole country says, for every spot, how far it is to the nearest edge of something laid by hand,
   what that is, and which way it runs. The land's own material (land.js landSkin) reads it once a pixel and paints
   the road where it is, and where a road has become thinner than a pixel it keeps a pixel and a half, as an eye would
   pick it out: by its line, not by its share of a pixel. No mesh, no draw, nothing to appear; the real asphalt lies over it.

     F.laid(lines, kind)      streets and drives as they are planned (land.js F.streetPlan: [{pts, half}])
     F.laidGround(list, kind) yards, aprons, paths (land.js F.patch: [{x, z, w, d}] or [{path, half}])
     F.farRoadsSteps(A)       makes the picture, once everything is planned (places.js F.finish)
     F.farRoadsU              the uniforms; F.farRoadsGLSL what the land's shader does with them
     F.farRoadTint(c,x,z,..)  the same in JS (land.js `soft`): change them together */
(function(C){
  "use strict";
  const F=C&&C.frontier,THREE=window.THREE;
  if(!F)return;
  const {min,max,abs,hypot,round,floor}=Math;
  // a cell is ten metres on a phone (4 MB on the card, nothing in the page), and says what lies from 32 m inside an edge to 159 outside
  const CELL=C.deviceClass==="phone"?10:8,X0=-5600,Z0=-4500,W=round(12400/CELL),H=round(8100/CELL),LOW=32,STEP=.75,REACH=150;
  // ("walk" is no street: the pavement at both sides of an avenue, which the picture draws by itself)
  const KINDS=["asphalt","avenue","dirt","gravel","trodden","snow","lawn","slabs","slum","setts","tarmac","walk"],AS={terrace:"slabs",marl:"slabs",lane:"dirt",country:"asphalt"},WALK=11,PAVE=2.6;
  const EDGE={snow:.5,dirt:.5,gravel:.5};                      // (how far what is laid goes past a street's half: the edge it thins out over)
  let LINES=[],YARDS=[];
  const kindOf=k=>max(0,KINDS.indexOf(AS[k]||k));
  F.laid=(lines,kind)=>{for(const l of lines)if(l.pts&&l.pts.length>1)LINES.push([l.pts,l.half+(EDGE[kind]||0),kindOf(kind)]);};
  F.laidGround=(list,kind)=>{for(const p of list)YARDS.push([p,kindOf(kind)]);};
  F.laidClear=()=>{LINES=[];YARDS=[];};

  // what each of them looks like from up there: the middle of its own paint (land.js PAINT, sRGB), the highway's from world/materials.js
  const COL=new Float32Array(KINDS.length*3);
  function colours(){
    const T=F._landTest,lin=v=>{v=max(0,v)/255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);};
    KINDS.forEach((k,i)=>{const walk=i===WALK,P=T&&T.PAINT[walk?"avenue":k];if(!i||!P){COL.set(F.asphaltTone?F.asphaltTone("highway"):[.067,.066,.065],i*3);return;}let r=0,g=0,b=0,n=0;const flat=/gravel|trodden|lawn|slabs/.test(k),h=5;
      for(let l=.4;l<24;l+=.9)for(let m=walk?h+.3:flat?.3:.7-h;m<=(walk?h+PAVE:flat?6:h-.7);m+=.31){P(m,l,flat?undefined:h);r+=lin(T.o[0]);g+=lin(T.o[1]);b+=lin(T.o[2]);n++;}COL.set([r/n,g/n,b/n],i*3);});
  }

  const none=()=>{const t=new THREE.DataTexture(new Uint8Array([255,255,0,0]),1,1,THREE.RGBAFormat);t.needsUpdate=true;return t;};
  let U=null;
  F.farRoadsU=()=>U||(U={uRoadM:{value:none()},uRoadB:{value:new THREE.Vector4(X0,Z0,W*CELL,H*CELL)},uRoadC:{value:KINDS.map(()=>new THREE.Vector3())}});
  let D=null;
  F.farRoadsData=()=>D&&{d:D,W,H,CELL,X0,Z0,COL,KINDS};

  function*paint(A){
    /* Streets and yards apart, each with its own distance: [to a street's edge, to a yard's, what they are (four bits each), which way the
       street runs (half a turn)]. In one distance they fought for the cell, and where a street ran along a yard the line between them went
       in steps of a cell. */
    const N=W*H,bestS=new Float32Array(N).fill(1e9),bestY=new Float32Array(N).fill(1e9),d=new Uint8Array(N*4);
    for(let i=0;i<N;i++)d[i*4]=d[i*4+1]=255;
    let best=bestY;
    const put=(k,v,kind,nx,nz)=>{if(v>=best[k])return;best[k]=v;const o=k*4,e=round(max(0,min(255,(v+LOW)/STEP)));if(best===bestY){d[o+1]=e;d[o+2]=d[o+2]&240|kind;return;}
      d[o]=e;d[o+2]=d[o+2]&15|kind<<4;let a=Math.atan2(nz,nx)/Math.PI;a-=floor(a);d[o+3]=round(a*256)&255;};
    const area=(x0,x1,z0,z1,f)=>{const i0=max(0,floor((x0-X0)/CELL)),i1=min(W-1,floor((x1-X0)/CELL)),j0=max(0,floor((z0-Z0)/CELL)),j1=min(H-1,floor((z1-Z0)/CELL));for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)f(j*W+i,X0+(i+.5)*CELL,Z0+(j+.5)*CELL);};
    const seg=(ax,az,bx,bz,half,kind)=>{const dx=bx-ax,dz=bz-az,L2=dx*dx+dz*dz,L=Math.sqrt(L2);if(!(L>.01))return;const nx=-dz/L,nz=dx/L,R=half+REACH;
      area(min(ax,bx)-R,max(ax,bx)+R,min(az,bz)-R,max(az,bz)+R,(k,x,z)=>{let t=((x-ax)*dx+(z-az)*dz)/L2;t=t<0?0:t>1?1:t;const u=x-ax-dx*t,v=z-az-dz*t,q=min(best[k],REACH)+half,e=u*u+v*v;if(q>0&&e<q*q)put(k,Math.sqrt(e)-half,kind,nx,nz);});};
    const thick=h=>max(h,CELL*.65);                                            // (thinner than that the grid would drop it here and there: too wide by a step under the real one)
    const own=new Set((F.places||[]).map((p,i)=>F.hasLayout?.(i)?"frontier"+i:"-"));      // (their streets are LINES, drawn as they bend)
    let n=0;
    // (the lots of the old downtown, the motels' courts, the crew houses)
    for(const l of A.lots||[])if(l&&l.w>0&&l.d>0&&!own.has(l.district)&&!own.has(l.town))YARDS.push([{x:l.cx,z:l.cz,w:l.w+2,d:l.d+2},kindOf(/^home/.test(l.plan&&l.plan.use||l.lotKind||"")?"lawn":"slabs")]);
    // (the ground of the Capitol, the White House and the rest of the government: half a street wide, and streamed: city/govcomplex.js)
    for(const b of A._authoredSurfaceBounds||[])if(b&&b.govOwner)YARDS.push([{x:(b.minX+b.maxX)/2,z:(b.minZ+b.maxZ)/2,w:b.maxX-b.minX,d:b.maxZ-b.minZ},kindOf(/capitol|agency|cityhall/.test(b.govOwner)?"lawn":/compound|freeport/.test(b.govOwner)?"gravel":b.govOwner==="finca"?"dirt":"slabs")]);
    for(const [p,kind] of YARDS){
      if(p.path){for(let i=1;i<p.path.length;i++)seg(p.path[i-1][0],p.path[i-1][1],p.path[i][0],p.path[i][1],thick(p.halves?p.halves[i]:p.half||2),kind);}
      else area(p.x-p.w/2-40,p.x+p.w/2+40,p.z-p.d/2-40,p.z+p.d/2+40,(k,x,z)=>{const u=abs(x-p.x)-p.w/2,v=abs(z-p.z)-p.d/2,o=u>0&&v>0?hypot(u,v):max(u,v);put(k,o+.6,kind,u>v?1:0,u>v?0:1);});
      if(!(++n&15))yield;
    }
    best=bestS;
    for(const [pts,half,kind] of LINES){for(let i=1;i<pts.length;i++)seg(pts[i-1][0],pts[i-1][1],pts[i][0],pts[i][1],thick(half),kind);yield;}
    // the highways as their builder has them: on their own line, as wide as their deck (their records say 22 metres, the deck is 20.4)
    const decked=new Set();for(const h of C.cityHighways?C.cityHighways():[]){const q=h&&h.spec;if(!q||!q.path||q.isDirt)continue;for(const r of h.roads||[])decked.add(r);for(const [a,b,u,v,w] of C.roadJoins?C.roadJoins.picture(h):[])seg(a,b,u,v,w<h.half?w:thick(w),0);yield;}
    for(const r of A.roads||[]){if(!r||!(r.len>0)||decked.has(r)||own.has(r.district))continue;const h=r.len/2,w=thick((r.w||12)/2);r.chord?seg(r.ax,r.az,r.bx,r.bz,w-1.5,0):r.vertical?seg(r.x,r.z-h,r.x,r.z+h,w,0):seg(r.x-h,r.z,r.x+h,r.z,w,0);yield;}
    return d;
  }
  /* A HIGHWAY OVER WATER HAS NO GROUND TO BE PAINTED ON: the crossing to Lantern Key. Its bank of armour stone (highways.js
     draws the real one when one comes near) as a strip of land, a row every twenty metres, wearing the land's own material. */
  const ACROSS=[[-25,-7],[-14.2,-.7],[-11.4,-.015],[11.4,-.015],[14.2,-.7],[25,-7]];
  F.causeways=()=>{
    const out=[];for(const [x,z,u,v] of F.routes||[]){const up=x===u,a=up?min(z,v):min(x,u),b=up?max(z,v):max(x,u);let from=null;
      for(let t=a;t<=b+20;t+=20){const wet=t<=b&&F.coast(up?x:t,up?t:z)<16;if(wet&&from==null)from=max(a,t-20);if(!wet&&from!=null){if(t-from>50)out.push({up,at:up?x:z,a:from,b:min(b,t)});from=null;}}}
    return out;
  };
  function banks(A){
    const skin=A.root&&A.root.children.find(m=>m.name==="Frontier land"),L=F.causeways();if(!skin||!L.length)return;
    const P=[],K=[],T=[],I=[],stone=new THREE.Color(.17,.155,.135);
    for(const c of L)for(let n=max(1,round((c.b-c.a)/20)),k=0;k<=n;k++){const t=c.a+(c.b-c.a)*k/n,o=P.length/3;for(const [s,y] of ACROSS){const x=c.up?c.at+s:t,z=c.up?t:c.at+s;P.push(x,y,z);K.push(stone.r,stone.g,stone.b);T.push(x/12,z/12);}
      if(k<n)for(let q=0;q<ACROSS.length-1;q++){const a=o+q,b=a+1,d=a+ACROSS.length,e=d+1;c.up?I.push(a,d,b,b,d,e):I.push(a,b,d,b,e,d);}}
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("color",new THREE.Float32BufferAttribute(K,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(T,2));g.setIndex(I);g.computeVertexNormals();g.computeBoundingSphere();
    const m=new THREE.Mesh(g,skin.material);m.receiveShadow=true;m.name="Frontier causeway";m.userData.terrain=true;m.raycast=()=>{};A.root.add(m);
    // (the land is pushed back in depth for the bases' sake, world.js; this strip lies a hand over the sea and went under it, road and all)
    let off=false;m.onBeforeRender=(r,s,c,q,w)=>{off=w.polygonOffset;w.polygonOffset=false;};m.onAfterRender=(r,s,c,q,w)=>{w.polygonOffset=off;};
  }
  /* A COUNTRY'S HIGHWAY, on the deck Gang City's builder lays (city/highways.js and road_look.js make its materials and wear them; they are
     dressed here before anything is drawn). Years of sun have taken the black out of it, except round Juniper, where it runs into the
     capital's streets and has their tone. And it goes pale with the distance as its picture in the land's own paint does (below): where
     the asphalt ends that has been laid, the picture goes on. */
  const AGE="diffuseColor.rgb*=roadSun(vHw.xz);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.29,0.28,0.255),roadPale(vHw.xz,distance(cameraPosition-uShift,vHw)));\n";
  function decks(){
    const k=C._hwyKit;if(!k||!k.deckLayer)return;
    for(let i=0;i<8;i++){
      const m=k.deckLayer("asphalt",.5+i*.4);if(!m||m.userData.pale)continue;m.userData.pale=true;const was=m.onBeforeCompile,key=m.customProgramCacheKey;
      m.onBeforeCompile=function(sh,r){
        was.call(this,sh,r);F.climU(sh);const f=sh.fragmentShader;if(f.indexOf("varying vec3 vHw;")<0||f.indexOf("#include <lights_lambert_fragment>")<0)return;
        sh.fragmentShader=f.replace("varying vec3 vHw;","varying vec3 vHw;\n"+F.climGLSL+F.roadPaleGLSL).replace("#include <lights_lambert_fragment>",AGE+"#include <lights_lambert_fragment>");
      };
      m.customProgramCacheKey=function(){return key.call(this)+"|country2";};
    }
  }
  F.farRoadsSteps=function*(A){
    const u=F.farRoadsU();colours();KINDS.forEach((k,i)=>u.uRoadC.value[i].set(COL[i*3],COL[i*3+1],COL[i*3+2]));
    D=yield*paint(A);
    const t=new THREE.DataTexture(D,W,H,THREE.RGBAFormat,THREE.UnsignedByteType);t.magFilter=t.minFilter=THREE.LinearFilter;t.generateMipmaps=false;t.needsUpdate=true;t.name="frontier roads";
    if(!C.keepTextures)t.onUpdate=()=>{t.image={data:null,width:W,height:H};t.onUpdate=null;D=null;C.freedStaticArrays=true;};      // (the card has it)
    const was=u.uRoadM.value;u.uRoadM.value=t;was.dispose();yield;
    banks(A);decks();
  };

  /* px: how much ground a pixel covers ACROSS the road (it lies aslant: from a plane a pixel is one metre wide and thirty deep). */
  // from afar one reads a highway by how it stands off the country: pale through wood and meadow, dark on the sand and in the snow
  // (the real deck, city/highways.js, says the same: where it ends the picture goes on, and nobody sees where. By a little, and over
  // two kilometres: it went from asphalt to chalk between 150 and 700 m, and from a plane every road turned black as one came)
  // (roadSun: what the years have done to its black, roadRural: 0 at the old middle of Juniper, 1 in the country)
  const JUN=(F.places&&F.places[0]||[0,0,-700]).slice(1,3),SUNK=[1.26,1.24,1.19],rural=(x,z)=>sm(190,430,hypot(x-JUN[0],z-JUN[1]));
  F.roadPaleGLSL=`float roadRural(vec2 p){return smoothstep(190.0,430.0,distance(p,vec2(${JUN.map(v=>v.toFixed(1)).join(",")})));}\nvec3 roadSun(vec2 p){return mix(vec3(1.0),vec3(${SUNK.map(v=>v.toFixed(2)).join(",")}),roadRural(p));}\nfloat roadPale(vec2 p,float d){return 0.4*smoothstep(600.0,2800.0,d)*(1.0-smoothstep(1050.0,1750.0,climate(p).x))*(1.0-smoothstep(1900.0,2350.0,-climate(p).y));}\n`;
  const pale=(x,z,d)=>.4*sm(600,2800,d)*(1-sm(1050,1750,F.climate(x,z).e))*(1-sm(1900,2350,-F.climate(x,z).s));
  const sm=(p,q,t)=>{t=max(0,min(1,(t-p)/(q-p)));return t*t*(3-2*t);};
  F.farRoadsDecl=`uniform sampler2D uRoadM;\nuniform vec4 uRoadB;\nuniform vec3 uRoadC[${KINDS.length}];\n`+F.roadPaleGLSL;
  F.farRoadsGLSL=`
{
  vec2 rX=dFdx(vLandW.xz), rY=dFdy(vLandW.xz), rUv=(vLandW.xz-uRoadB.xy)/uRoadB.zw;
  vec4 rT=texture2D(uRoadM,rUv); float rD=rT.r*${(255*STEP).toFixed(2)}-${LOW}.0, yD=rT.g*${(255*STEP).toFixed(2)}-${LOW}.0, yP=max(0.05,fwidth(yD));
  if(min(rD,yD)<${REACH-8}.0){
    vec4 rQ=texelFetch(uRoadM,ivec2(rUv*vec2(textureSize(uRoadM,0))),0); int rB=int(rQ.b*255.0+0.5), rK=rB>>4, yK=rB&15; vec2 rN=vec2(cos(rQ.a*3.129),sin(rQ.a*3.129));
    float rE=distance(cameraPosition-uShift,vLandW), rF=smoothstep(45.0,110.0,rE);
    /* BESIDE THE ASPHALT. The deck ended and the country began, along one line. A road has thrown its gravel there, a grader has
       been down the ditch, and in winter the plough has left a dirty bank. (Six metres: under a pixel by half a mile.) */
    if(rK==0&&rD>-2.0&&rD<11.0){
      vec4 vn=texture2D(uLandN,vLandW.xz/2.3+0.2), vm=texture2D(uLandN,vLandW.xz/17.0);
      float vw=smoothstep(0.70,0.86,min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b))/max(diffuseColor.r,0.001))*smoothstep(0.10,0.22,diffuseColor.r), vd=rD+(vm.r-0.5)*2.6+(vn.r-0.5)*0.9;
      vec3 grit=vec3(0.172,0.156,0.130)*(0.62+0.76*vn.b), dirt=mix(diffuseColor.rgb,vec3(0.205,0.165,0.115)*(0.8+0.4*vn.r),0.62);
      vec3 dry=mix(grit,dirt,smoothstep(1.3,2.7,vd)); dry*=1.0-0.30*smoothstep(3.0,4.6,vd)*(1.0-smoothstep(4.8,7.0,vd));
      vec3 wet=mix(vec3(0.27,0.255,0.235)*(0.7+0.6*vn.b),vec3(0.74,0.77,0.80)*(0.80+0.34*vn.r),smoothstep(0.7,2.3,vd)); wet*=1.0-0.16*smoothstep(3.0,4.4,vd)*(1.0-smoothstep(4.4,6.5,vd));
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(dry,wet,vw),1.0-smoothstep(4.6,8.6,vd));
    }
    diffuseColor.rgb=mix(diffuseColor.rgb,uRoadC[yK],clamp(0.5-yD/yP,0.0,1.0)*rF*0.95);
    float rP=max(0.05,abs(dot(rX,rN))+abs(dot(rY,rN)));
    // (an avenue has a pavement at both sides, pale beside the asphalt: together they were one brown band)
    if(rK==1||rK==8)diffuseColor.rgb=mix(diffuseColor.rgb,uRoadC[${WALK}]*(rK==8?0.8:1.0),clamp((${PAVE}-rD)/rP+0.5,0.0,1.0)*rF*0.95);
    float rLine=rK==3||rK==4||rK==6||rK==7?0.0:1.0;
    float rA=clamp((max(0.0,0.8*rP-5.0)*rLine-rD)/rP+0.5,0.0,1.0)*(rK==0?1.0:rF);
    vec3 rC=uRoadC[rK];
    if(rK==0)rC=mix(rC*roadSun(vLandW.xz),vec3(0.29,0.28,0.255),roadPale(vLandW.xz,rE));
    diffuseColor.rgb=mix(diffuseColor.rgb,rC,rA*0.95);
  }
}`;
  F.farRoadTint=function(c,x,z,eye,across){                                    // across(nx,nz): metres a pixel covers in that direction
    if(!D)return;const u=(x-X0)/CELL-.5,v=(z-Z0)/CELL-.5,i=floor(u),j=floor(v),a=u-i,b=v-j;if(i<0||j<0||i>=W-1||j>=H-1)return;
    const at=(q)=>{const o=(j*W+i)*4+q,p=D[o]+(D[o+4]-D[o])*a,s=D[o+W*4]+(D[o+W*4+4]-D[o+W*4])*a;return(p+(s-p)*b)*STEP-LOW;},rD=at(0),yD=at(1);if(min(rD,yD)>=REACH-8)return;
    const near=(floor((z-Z0)/CELL)*W+floor((x-X0)/CELL))*4,k=D[near+2]>>4,y=D[near+2]&15,an=D[near+3]/256*Math.PI,nx=Math.cos(an),nz=Math.sin(an),px=max(.05,across?across(nx,nz):eye/800),fade=sm(45,110,eye),one=v=>max(0,min(1,v)),sun=k?0:rural(x,z);
    const lay=(i,A,m=1,to,t=0)=>{for(let q=0;q<3;q++){let r=COL[i*3+q]*m*(to?1+(SUNK[q]-1)*sun:1);if(to)r+=(to[q]-r)*t;c[q]+=(r-c[q])*A*.95;}};
    lay(y,one(.5-yD/px)*fade);if(k===1||k===8)lay(WALK,one((PAVE-rD)/px+.5)*fade,k===8?.8:1);
    const line=k===3||k===4||k===6||k===7?0:1;lay(k,one((max(0,.8*px-5)*line-rD)/px+.5)*(k?fade:1),1,k?null:[.29,.28,.255],k?0:pale(x,z,eye));
  };
})(window.CBZ);

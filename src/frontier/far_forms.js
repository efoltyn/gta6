/* What stands at the kerbs and in the fields, seen from down the road.

   THE CARS (in Gang City as in Frontier). A phone builds the body of a parked car when one is sixty metres from it, ten of them
   at a time, and before that there was nothing: a car fifty pixels long came out of the air. A body for every car out to the
   haze is no answer (forty of them cost five milliseconds a step and sixty draws). So a car without a body is drawn in two
   hundred triangles: its own roof line, belt line, widths and wheels, measured off the real one (far_car_shapes.js), in its own
   paint, where it stands. All of them are ONE draw: the shapes are a small texture, a row a shape, and each car is an instance
   that says which row. A frame draws those in its picture, the nearest first if there are more than there are places. Nobody
   steps them. From the air they thin out as they come down to two points long.
   HE CHANGES FORM SOFTLY: the car of twenty-four points was one thing in one frame and another in the next. Now the body comes
   and goes under its far form, which lies a third of a metre nearer to the eye than it is: walking up, the body is built below
   it and it dissolves off him within half a second; going away, it has come in over him before he is let go (vehicles.js
   bodyD2 waits for `full`). c._farK is how much of it there is.

   THE MOTELS. One is ninety meshes, and stands once one is within three hundred metres. From there to the haze it is its own
   court in a thousand triangles (far_motel.js), one pool for all twenty-one; its sign is lit at night as the real one is.

   WHAT ELSE STANDS. The White House, the Capitol, the camps in the desert, the filling stations, the shut shops, the chimney of
   Copper Bend: the streamer builds each when one is near and slow, and from an aircraft never. All of them stand to the end of
   the air in one draw (far_things.js, written by tools/frontier-far-things.mjs), and where the real one is in the scene its far
   form dissolves off it in half a second, as a house's does (core/sight.js sightFade).

   THE ANIMALS. A deer appeared at ninety or a hundred and thirty metres. Past that ring it is its own far skin (a buck a
   buck, a doe a doe), a pool for each, and walks: the legs swing with the way it covers, each in its turn (city/wildlife.js
   moves it as it always did).

     CBZ.farForms.has(car)     is this car seen in its far form now (it holds a place: drawn if it is in the picture)
     CBZ.farForms.stats()      how many of each */
(function(C){
  "use strict";
  const F=C&&C.frontier,THREE=window.THREE;if(!C||!THREE||!C.onAlways||!C.farCarShapes)return;      // (F: only Frontier has its motels and its herds)
  const PLACES={phone:320,tablet:400,desktop:600}[C.deviceClass]||600,PAINT={2:[.082,.128,.165],3:[.45,.47,.47],4:[.34,.04,.055],5:[.013,.014,.016],6:[.2,.205,.21],7:[.03,.033,.038]},g=C.game||{};
  // ---- a car's far form: [x,y,z ×3, nx,ny,nz, kind] a triangle, in metres, its nose at +z
  const FORMS=new Map();
  function form(name){
    const S=C.farCarShapes||{};let r=S[name];if(typeof r==="string")r=S[r];if(!r)return null;      // (a boat: city/far_boats.js)
    let f=FORMS.get(r);if(f)return f;f=[];
    const [low,wh,st,face]=r,y0=low/100,P=[];for(let i=0;i<st.length;i+=5)P.push(st.slice(i,i+5).map(v=>v/100));
    const quad=(a,b,c,d,k)=>{for(const t of [[a,b,c],[a,c,d]]){const u=[t[1][0]-t[0][0],t[1][1]-t[0][1],t[1][2]-t[0][2]],v=[t[2][0]-t[0][0],t[2][1]-t[0][1],t[2][2]-t[0][2]],n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n);if(l<1e-6)continue;f.push(...t[0],...t[1],...t[2],n[0]/l,n[1]/l,n[2]/l,k);}};
    // A BIKE: under each point of its back the road shows, so a station carries its lower edge where a car's carries its belt; the
    // rider is a second row of them; its wheels stand on the middle line
    if(r[4]){
      for(const [st,fc] of [[P,face],[r[4],""]]){const S=st===P?P:Array.from({length:st.length/5},(_,i)=>st.slice(i*5,i*5+5).map(v=>v/100));
        for(let i=1;i<S.length;i++){const [z,b,t,w,q]=S[i-1],[Z,B,T,W,Q]=S[i],k=fc?+fc[2*i-2]:2;
          for(const s of [1,-1]){const h=[[s*w,b,z],[s*W,B,Z],[s*Q,T,Z],[s*q,t,z]];if(s>0)h.reverse();quad(...h,k);}quad([q,t,z],[-q,t,z],[-Q,T,Z],[Q,T,Z],k);}
        for(const [e,s] of [[S[0],-1],[S[S.length-1],1]]){const [z,b,t,w,q]=e,a=[[-w,b,z],[w,b,z],[q,t,z],[-q,t,z]];if(s<0)a.reverse();quad(...a,fc?1:2);}}
      for(const [z,y,s,k] of [[.83,.84,1,3],[-.94,1,-1,4]]){const m=[[-.09,y-.05,z],[.09,y-.05,z],[.09,y+.03,z],[-.09,y+.03,z]];if(s<0)m.reverse();quad(...m,k);}
      for(let i=0;i<4;i+=2)for(const s of [1,-1])for(const [k,R,x] of [[5,wh[i+1]/100,.075],[6,wh[i+1]/190,.085]]){const zc=wh[i]/100,yc=wh[i+1]/100,pt=a=>[s*x,yc+R*Math.sin(a),zc+R*Math.cos(a)];for(let j=1;j<7;j++){const A=pt(0),B=pt(j*.7854),D=pt((j+1)*.7854);f.push(...A,...(s>0?D:B),...(s>0?B:D),s,0,0,k);}}
      f=Float32Array.from(f);FORMS.set(r,f);return f;
    }
    for(let i=1;i<P.length;i++){
      const [z,b,t,w,q]=P[i-1],[Z,B,T,W,Q]=P[i],up=+face[2*i-2],top=+face[2*i-1];
      for(const s of [1,-1]){
        const lo=[[s*w,y0,z],[s*W,y0,Z],[s*W,B,Z],[s*w,b,z]],hi=[[s*w,b,z],[s*W,B,Z],[s*Q,T,Z],[s*q,t,z]];if(s>0){lo.reverse();hi.reverse();}
        quad(...lo,1);quad(...hi,t-b>.05||T-B>.05?up:1);
      }
      quad([q,t,z],[-q,t,z],[-Q,T,Z],[Q,T,Z],top);
    }
    // The last station can be a badge, a hitch or the tip of a splitter.
    // Seat the lenses on the broad fascia just behind it, following the taper.
    const mid=P[P.length>>1][3];
    for(const s of [-1,1]){
      const stations=s>0?P.slice().reverse():P;
      const [z,,t,w]=stations[0],cap=[[-w,y0,z],[w,y0,z],[w,t,z],[-w,t,z]];
      if(s<0)cap.reverse();
      quad(...cap,1);
      const shoulder=stations.find(p=>p[3]>=mid*.86&&p[2]>=y0+.4)||stations[1];
      const width=Math.min(mid,shoulder[3]),high=Math.min(shoulder[2]-.035,y0+.72);
      // Project each panel centre onto the actual shell from its own end.
      // Keep the slopes of that triangle, bounded at steeply swept corners.
      const end=f.length;
      const panel=(l,r,lo,hi,k)=>{
        const x=(l+r)/2,y=(lo+hi)/2;
        let depth=-Infinity,dx=0,dy=0;
        for(let i=0;i<end;i+=13){
          if(f[i+11]*s<=0)continue;
          const ax=f[i+3]-f[i],ay=f[i+4]-f[i+1],bx=f[i+6]-f[i],by=f[i+7]-f[i+1];
          const X=x-f[i],Y=y-f[i+1],inv=1/(ax*by-ay*bx);
          const a=(X*by-Y*bx)*inv,b=(Y*ax-X*ay)*inv;
          if(a<0||b<0||a+b>1)continue;
          const at=s*(f[i+2]+a*(f[i+5]-f[i+2])+b*(f[i+8]-f[i+2]));
          if(at>depth){depth=at;dx=-f[i+9]/f[i+11];dy=-f[i+10]/f[i+11];}
        }
        if(!Number.isFinite(depth))return;
        if(k===7)dy=0; // keep the lower intake upright, even under a sloping bonnet
        const corner=(X,Y)=>[X,Y,s*(depth+.018)+Math.max(-.10,Math.min(.10,dx*(X-x)+dy*(Y-y)))];
        const a=[corner(l,lo),corner(r,lo),corner(r,hi),corner(l,hi)];
        if(s<0)a.reverse();
        quad(...a,k);
      };
      for(const u of [-1,1])panel(width*(u*.72-.17),width*(u*.72+.17),high-.13,high,s>0?3:4);
      panel(-width*.42,width*.42,y0+.055,Math.min(y0+.235,high-.105),7);
    }
    // Edge-on wheels need a real contact patch from both directions. Trade
    // four subpixel rim triangles per sidewall for the two tread surfaces.
    for(let i=0;i<4;i+=2)for(const s of [1,-1]){
      const z=wh[i]/100,r=wh[i+1]/100,x=s*(mid+.012),a=x-s*Math.min(.29,r*.63);
      const pt=j=>[x,r+r*Math.sin(j*Math.PI/4),z+r*Math.cos(j*Math.PI/4)];
      for(let j=1;j<7;j++){
        const A=pt(0),B=pt(j),D=pt(j+1);
        f.push(...A,...(s>0?D:B),...(s>0?B:D),s,0,0,5);
      }
      const u=x+s*.012,h=r*.41;
      const rim=[[u,r-h,z-h],[u,r+h,z-h],[u,r+h,z+h],[u,r-h,z+h]];
      if(s<0)rim.reverse();
      quad(...rim,6);
      for(const d of [-1,1]){
        const tread=[[a,0,z],[x,0,z],[x,r,z+d*r],[a,r,z+d*r]];
        if(s!==d)tread.reverse();
        quad(...tread,5);
      }
    }
    f=Float32Array.from(f);FORMS.set(r,f);return f;
  }
  // ---- the one draw: every shape a row of this texture, every corner a texel (where it is; which way it faces and what it is made of)
  let M=null,TRI=0,SH=null,ROW=null,LONG=null,STYLE=null;const OF=new WeakMap();
  /* WHICH ROW IS HIS. By his model's name; one ordered with no model is the street's default body ("" in the table); a name the
     table does not know (a shop's, a later catalogue's) takes the shape of the first car built in the same style. What was put
     on the street with a body of its own (cityRegisterVehicle) goes by its name alone, and has none if the table has none: it
     keeps its own body to the haze (city/vehicles.js sleepAt2). A car on a yacht's car deck stands in the yacht, not here. */
  const own=c=>!c._deferred&&!!c.group&&!!c.group.userData&&c.group.userData.carVisual===c.group;
  function rowOf(c){
    if(!ROW||c._indoorCar)return-1;const m=c.model,mine=own(c);if(!m)return mine||!ROW.has("")?-1:ROW.get("");
    let r=ROW.get(m.name);if(r!==undefined)return r;if(mine)return-1;r=OF.get(m);if(r!==undefined)return r;
    const inf=C.cityInferCarStyle,E=C.cityEcon;r=-1;
    if(inf&&E&&E.CARS){if(!STYLE){STYLE=new Map();for(const q of E.CARS.concat(E.SPECIAL_VEHICLES||[]))if(ROW.has(q.name)){const s=inf(q);if(!STYLE.has(s))STYLE.set(s,ROW.get(q.name));}}
      const s=inf(m);if(STYLE.has(s))r=STYLE.get(s);}
    OF.set(m,r);return r;
  }
  function shapes(){
    ROW=new Map();LONG=[];const L=[];for(const k in C.farCarShapes){const f=form(k);if(!f)continue;let i=L.indexOf(f);if(i<0){i=L.length;L.push(f);let l=2.8;for(let t=0;t<f.length;t+=13)for(let v=2;v<9;v+=3)l=Math.max(l,Math.abs(f[t+v])+.4);LONG.push(l);TRI=Math.max(TRI,f.length/13);}ROW.set(k,i);}
    const W=TRI*3,D=new Float32Array(W*L.length*4),q=v=>Math.round((v+1)*63.5);
    L.forEach((f,r)=>{for(let t=0,o=r*W*4;t<f.length;t+=13)for(let v=0;v<3;v++,o+=4){D[o]=f[t+v*3];D[o+1]=f[t+v*3+1];D[o+2]=f[t+v*3+2];D[o+3]=f[t+12]*2097152+q(f[t+9])*16384+q(f[t+10])*128+q(f[t+11]);}});
    SH=new THREE.DataTexture(D,W,L.length,THREE.RGBAFormat,THREE.FloatType);SH.needsUpdate=true;
  }
  const GLOW={value:0};                                                                          // (his lamps by night, if somebody drives him: 128 on his row says so)
  function mesh(root){
    if(M&&M.parent===root)return M;
    if(!SH)shapes();if(M){M.geometry.dispose();M.dispose&&M.dispose();}
    const n=TRI*3,G=new THREE.BufferGeometry(),K=new Float32Array(n);for(let i=0;i<n;i++)K[i]=i;
    G.setAttribute("position",new THREE.BufferAttribute(new Int8Array(n*3),3));G.setAttribute("normal",new THREE.BufferAttribute(new Int8Array(n*3),3,true));G.setAttribute("aCorner",new THREE.BufferAttribute(K,1));
    G.setAttribute("aCar",new THREE.InstancedBufferAttribute(new Uint8Array(PLACES*4),4));G.attributes.aCar.setUsage(THREE.DynamicDrawUsage);G.setAttribute("aSoft",new THREE.InstancedBufferAttribute(new Float32Array(PLACES),1));G.attributes.aSoft.setUsage(THREE.DynamicDrawUsage);      // (its paint, its row)
    G.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1.2,0),7.9);G.boundingBox=new THREE.Box3(new THREE.Vector3(-1.6,0,-7.6),new THREE.Vector3(1.6,3.6,7.6));
    const m=MAT||(MAT=new THREE.MeshLambertMaterial({name:"far-cars"})),pal=[1,2,3,4,5,6,7].map(k=>PAINT[k]?"vec3("+PAINT[k].map(v=>v.toFixed(3)).join()+")":"p");
    m.userData.cbzInstanceBounded=true;
    m.onBeforeCompile=s=>{s.uniforms.uShape={value:SH};s.uniforms.uGlow=GLOW;
      s.vertexShader="attribute float aCorner,aSoft;attribute vec4 aCar;uniform highp sampler2D uShape;uniform float uGlow;varying vec3 vCar,vLamp;varying float vSoft;\n"+s.vertexShader
        .replace("#include <beginnormal_vertex>","float cl=step(127.5,aCar.w);vec4 cs=texelFetch(uShape,ivec2(int(aCorner+.5),int(aCar.w-cl*128.+.5)),0);float ck=floor(cs.w/2097152.),cn=cs.w-ck*2097152.;vec3 objectNormal=vec3(floor(cn/16384.),floor(mod(cn,16384.)/128.),mod(cn,128.))/63.5-1.;\n"
          +"vec3 p=aCar.rgb/255.;p*=p;int ci=int(ck+.5);vCar="+[1,2,3,4,5,6].map((k,i)=>"ci<="+k+"?"+pal[i]+":").join("")+pal[6]+";vCar*=.62+.38*clamp(cs.y,0.,1.);vLamp=ci==3?vec3(2.4,2.2,1.8)*uGlow*cl:ci==4?vec3(1.5,.12,.08)*uGlow*cl:vec3(0.);")
        .replace("#include <begin_vertex>","vec3 transformed=cs.xyz;vSoft=aSoft;")
        .replace("#include <project_vertex>","#include <project_vertex>\n{vec4 cq=projectionMatrix*vec4(mvPosition.xy,min(mvPosition.z+.35,-.2),1.);gl_Position.z=cq.z/cq.w*gl_Position.w;}");
      s.fragmentShader="varying vec3 vCar,vLamp;varying float vSoft;\n"+C.SIGHT_DITHER_GLSL+s.fragmentShader.replace("#include <clipping_planes_fragment>","#include <clipping_planes_fragment>\nif(vSoft<.999&&cbzDither(gl_FragCoord.xy)>=vSoft)discard;").replace("#include <color_fragment>","diffuseColor.rgb=vCar;").replace("#include <emissivemap_fragment>","totalEmissiveRadiance+=vLamp;");};
    m.customProgramCacheKey=()=>"far-cars-5";
    M=new THREE.InstancedMesh(G,m,PLACES);M.instanceMatrix.setUsage(THREE.DynamicDrawUsage);M.name="cars down the road";M.frustumCulled=false;M.matrixAutoUpdate=false;M.userData.dynamic=true;M.count=0;M.visible=false;M.raycast=CBZ.noRay;root.add(M);M.matrixWorld.copy(root.matrixWorld);   // (the country may stand shifted: jail.js)
    return M;
  }
  let MAT=null,pass=0,shown=0,held=0,_ffFrame=0,_carsAllFar=false,_herdAllFar=false;const NONE=[],IN=[],OUT=[],pv=new THREE.Matrix4(),near=(a,b)=>a._farD-b._farD;
  /* BETWEEN THE BODY AND THIS stands the form of city/carinstances.js (C.carForms): the body itself to a few centimetres, in its own
     materials. Whoever has no body, or is past the distance his is drawn at, is drawn in it down to `least` points long: five, and
     more when there are more cars in the picture than MID. Only from there on is he two hundred triangles, which dissolve in over
     him as they did over a body. Where that form is not at hand (not fetched yet, no such car in it) all goes as it did. */
  const MID={phone:44,tablet:80}[C.deviceClass]||160;let least=5;
  function cars(root,V,dt){
    const L=C.cityCars,X=C.netCarNotes||NONE,cam=C.camera,FM=C.carForms;if(!L)return;mesh(root);      // (and the host's cars: net/networld.js)
    if((_ffFrame&1)&&_carsAllFar&&M.parent===root)return;
    pass++;shown=held=0;IN.length=OUT.length=0;let allFar=true,mids=0,forms=0;const top=TWO(4.6),far=Math.min(V.far+14,V.airborne?top:900),far2=far*far-(V.airborne?V.y*V.y:0),up=V.airborne?V.y*V.y:0,cy=cam.position.y;      // (by the air, not over the ground)
    if(FM)FM.begin();const PX=2*TWO(1)*(cam.zoom||1);
    pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);const e=pv.elements,px=cam.projectionMatrix.elements[0],py=cam.projectionMatrix.elements[5];
    for(let i=0,nL=L.length,n=nL+X.length;i<n;i++){
      const c=i<nL?L[i]:X[i-nL],G=c&&c.group;if(!G)continue;if(c.dead||c.player||!G.parent){c._farK=0;continue;}
      const p=G.position,dx=p.x-V.x,dz=p.z-V.z,d2=dx*dx+dz*dz,d3=d2+(p.y-cy)*(p.y-cy),body=!!c._proxy||G.visible&&!c._deferred;let to=1,under=body;
      if(d2>far2||!c._deferred&&!body&&d2<1600){c._farK=0;continue;}      // (one that has its body and is hidden close by, is hidden)
      const row=rowOf(c),l=row<0?2.8:LONG[row],pts=2*(l-.4)*PX/Math.sqrt(Math.max(d3,1)),past=body&&d3>1600&&can(c)&&d3>(C.carBodyReach?C.carBodyReach(c):1e12);
      if(pts>14)allFar=false;c._farRow=row;c._farD=d2;
      const w=e[3]*p.x+e[7]*p.y+e[11]*p.z+e[15],m=Math.max(w,0)*1.12,seen=w>-l&&Math.abs(e[0]*p.x+e[4]*p.y+e[8]*p.z+e[12])<m+l*px&&Math.abs(e[1]*p.x+e[5]*p.y+e[9]*p.z+e[13])<m+l*py;
      if(!past)c._midWait=0;if(FM&&body&&!past&&d3>900&&!((pass+i)&15))FM.fetch(c,0);      // (soon wanted)
      if(FM&&(!body||past)){
        const was=FM.has(c),small=pts<(was&&!(c._farK>0)?least*.9:least),form=pts>(c._midForm===0?12.6:14)?0:1;
        if(body){if(!small&&FM.knows(c)){c._farK=0;if(FM.ready(c,form)){c._midForm=form;c._farPass=c._midPass=pass;continue;}if((c._midWait=(c._midWait||0)+dt)<3)continue;}}      // (his body goes in the next picture, and this one is there in it: full(). Till it is here he keeps it)
        else if((!small||was&&(c._farK||0)<1)&&FM.show(c,form)){c._midForm=form;under=true;to=small?1:0;if(seen)mids++;c._farPass=c._midPass=pass;forms++;}
      }
      if(body){                                                     // (he is drawn himself: is it coming in over him, or going?)
        // Start the dissolve at the body's release distance. Starting inside it left
        // two opaque cars drawn indefinitely at the same kerb. A small eye movement
        // then traded patches of the bonnet between the two different surfaces.
        // vehicles.js keeps the body through the fade and owns the wake hysteresis.
        to=past?1:0;
        // Never overlay the distant shell onto a close, complete body,
        // even after a camera cut or a delayed stream job.
        if(!to&&d3<24*24){c._farK=0;continue;}
      }
      if(under&&!to&&!(c._farK>0))continue;
      if(d2<=14400||body)allFar=false;
      if(row<0){c._farK=0;continue;}
      (seen?(c._farK=under?Math.max(0,Math.min(1,(c._farK||0)+(to?dt:-dt)*2.5)):1,IN):(c._farK=to,OUT)).push(c);
      if(under&&!(c._farK>0))(IN[IN.length-1]===c?IN:OUT).pop();
    }
    if(FM)FM.end();least=mids>MID?Math.min(14,least+dt*2):mids<MID*.8?Math.max(5,least-dt):least;
    _carsAllFar=allFar;
    if(IN.length>PLACES){IN.sort(near);IN.length=PLACES;}
    const room=PLACES-IN.length;if(OUT.length>room){OUT.sort(near);OUT.length=room;}
    // what is written is what has changed: a kerb one stands before costs nothing
    const I=M.instanceMatrix.array,Q=M.geometry.attributes.aCar.array,S=M.geometry.attributes.aSoft.array;let soft=false,moved=IN.length!==M.count,painted=moved;const night=(GLOW.value=Math.max(0,Math.min(1,((C.nightAmount||0)-.12)/.35)))>0;
    for(let i=0,o=0,k=0;i<IN.length;i++,o+=16,k+=4){
      const c=IN[i],G=c.group,h=G.userData.paintHex!=null?G.userData.paintHex:c.color!=null?c.color:0x808890,t=T;c._farPass=pass;t.compose(G.position,G.quaternion,ONE);const a=t.elements;
      for(let j=0;j<16;j++){const v=Math.fround(a[j]);if(I[o+j]!==v){I[o+j]=v;moved=true;}}
      // Ease the same opaque dither in both directions. The two end
      // frames change by less than one 4x4 dither cell at 30 Hz.
      const fade=c._farK;
      const s=Math.fround(fade*fade*(3-2*fade)*(V.airborne?Math.max(0,Math.min(1,4*(1-Math.sqrt(c._farD+up)/top))):1));if(S[i]!==s){S[i]=s;soft=true;}
      let P=tint.get(h);
      if(!P){hex.setHex(h);tint.set(h,P=[hex.r,hex.g,hex.b].map(v=>Math.round(Math.sqrt(Math.min(1,v))*255)));}
      const r=c._farRow+(night&&c.ai&&!c.lightsOff&&!c._propParked&&!c.abandoned?128:0);if(Q[k]!==P[0]||Q[k+1]!==P[1]||Q[k+2]!==P[2]||Q[k+3]!==r){Q[k]=P[0];Q[k+1]=P[1];Q[k+2]=P[2];Q[k+3]=r;painted=true;}
    }
    for(const c of OUT)c._farPass=pass;
    shown=IN.length;held=shown+OUT.length+forms;M.count=shown;M.visible=shown>0;
    if(moved&&shown){const A=M.instanceMatrix;A.clearUpdateRanges&&A.clearUpdateRanges();A.addUpdateRange(0,shown*16);A.needsUpdate=true;}
    if(painted&&shown){const A=M.geometry.attributes.aCar;A.clearUpdateRanges&&A.clearUpdateRanges();A.addUpdateRange(0,shown*4);A.needsUpdate=true;}
    if(soft&&shown){const A=M.geometry.attributes.aSoft;A.clearUpdateRanges&&A.clearUpdateRanges();A.addUpdateRange(0,shown);A.needsUpdate=true;}
    IN.length=OUT.length=0;
  }
  const T=new THREE.Matrix4(),ONE=new THREE.Vector3(1,1,1),hex=new THREE.Color(),tint=new Map();
  let live=false;                                                    // (the pool was drawn in the frame before: not from the air, not in another world)
  const has=c=>live&&!!c&&c._farPass===pass,full=c=>has(c)&&(c._farK>=1||c._midPass===pass);
  // does his far form do for him, a way off (city/vehicles.js bodyD2)? Not who carries a light bar, is wrecked, or is somebody's
  // (one with a body of its own that is being driven about, a lorry on its round, is seen with what is on it: only while it stands)
  const can=c=>live&&!!c&&rowOf(c)>=0&&!(own(c)&&(c._parkX!==c.pos.x||c._parkZ!==c.pos.z))&&!c.player&&!c.dead&&!c._emergency&&!c._patrolCar&&!c._raceCar&&!c._heldBy&&!c._disaster&&!c._husk&&!(c.wreckT>0)&&!(c._crash&&c._crash.on);

  // ---- the motels
  let L=null,NT=null;
  function motelMesh(root){
    if(L&&L.parent===root)return L;
    const D=C.farMotel;if(!D||!F||!F.motels)return null;const P=[],N=[],K=[],Gw=[],a=hex.clone(),b=hex.clone();
    for(const [c,glow,t] of D){a.setHex(c);b.setHex(glow);for(let i=0;i<t.length;i+=9){const q=t.slice(i,i+9).map(v=>v/100),u=[q[3]-q[0],q[4]-q[1],q[5]-q[2]],w=[q[6]-q[0],q[7]-q[1],q[8]-q[2]],n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n)||1;P.push(...q);for(let k=0;k<3;k++){N.push(n[0]/l*127,n[1]/l*127,n[2]/l*127);K.push(a.r*255,a.g*255,a.b*255);Gw.push(b.r*255,b.g*255,b.b*255);}}}
    const G=new THREE.BufferGeometry();G.setAttribute("position",new THREE.BufferAttribute(new Float32Array(P),3));G.setAttribute("normal",new THREE.BufferAttribute(new Int8Array(N),3,true));G.setAttribute("color",new THREE.BufferAttribute(new Uint8Array(K),3,true));G.setAttribute("aGlow",new THREE.BufferAttribute(new Uint8Array(Gw),3,true));
    const m=new THREE.MeshLambertMaterial({vertexColors:true,name:"frontier-far-motels"});NT={value:0};
    m.onBeforeCompile=s=>{s.uniforms.uLit=NT;s.vertexShader="attribute vec3 aGlow;varying vec3 vGlow;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvGlow=aGlow;");s.fragmentShader="uniform float uLit;varying vec3 vGlow;\n"+s.fragmentShader.replace("#include <emissivemap_fragment>","#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vGlow*(.06+.7*uLit);");};m.customProgramCacheKey=()=>"frontier-far-motels";
    L=new THREE.InstancedMesh(G,m,F.motels.length);L.name="motels down the road";L.frustumCulled=false;L.matrixAutoUpdate=false;L.userData.dynamic=true;L.count=0;L.visible=false;L.raycast=CBZ.noRay;root.add(L);L.matrixWorld.copy(root.matrixWorld);return L;
  }
  const stands=(o,root)=>{for(;o;o=o.parent){if(!o.visible)return false;if(o===root)return true;}return false;};
  let wasHash = 0, wasN = -1;
  function motels(root,V){
    if(!motelMesh(root))return;let n=0,h=2166136261;const far=(V.airborne?V.horizon:V.far)+34;
    for(let i=0;i<F.motels.length;i++){const m=F.motels[i],o=m.lot;if(!o||o.demolished||Math.hypot(m.x-V.x,m.z-V.z)>far)continue;const M=o.building&&o.building.motelOf;if(M&&M.group&&stands(M.group,root))continue;
      h=Math.imul(h^(i+1),16777619);const a=L.instanceMatrix.array,k=n++*16;a.fill(0,k,k+16);a[k]=m.nz;a[k+2]=-m.nx;a[k+5]=1;a[k+8]=m.nx;a[k+10]=m.nz;a[k+12]=m.x;a[k+13]=0;a[k+14]=m.z;a[k+15]=1;}
    if(h!==wasHash||n!==wasN){wasHash=h;wasN=n;if(n>0){L.instanceMatrix.clearUpdateRanges();L.instanceMatrix.addUpdateRange(0,n*16);L.instanceMatrix.needsUpdate=true;}}L.count=n;L.visible=n>0;NT.value=Math.max(0,Math.min(1,C.litAmount||0));
  }

  // ---- what else stands: [name of its job, x, z, triangles]
  let W=null;const CH=.05;
  /* GANG CITY'S SEATS OF GOVERNMENT (city/far_things.js): the Capitol's dome, City Hall's green one, the free port's cranes. Which form is
     whose the site says, and where it stands; the free port looks to the city from any of its four sides. Each site had only the plain boxes
     of its houses out there, and its dome came out of the air at two hundred metres. */
  function seats(){
    const T=C.farThings,G=C.govComplexes;if(!T||!G||!G.length)return null;const out=[];
    for(const s of G)if(s&&s.rect){const n="gov site "+s.id,q=T.find(t=>t[0]===n)||T.find(t=>t[0]===n+"#"+s.side);if(q)out.push([n,s.cx,s.cz,q[3]]);}
    // (a town's church and water tower, an airport's hangars and its tower: their builder is a job of the streamer by its own name. Built with the world, they need nobody)
    for(const t of T)if(t[0].startsWith("lm:")&&(C.streamJobs||[]).some(j=>j.name===t[0]))out.push(t);
    return out;
  }
  function thingMesh(root){
    if(W&&W.m.parent===root)return W;const L=F?C.farThings:seats();if(!L||!L.length||!C.sightFade)return null;
    let n=0;const D=L.map(q=>{const s=atob(q[3]),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);const a=new Int16Array(b.buffer);n+=a.length/10;return a;});
    const at=[];const P=new Float32Array(n*9),N=new Int8Array(n*9),K=new Uint16Array(n*9),I=new Uint8Array(n*3);let o=0;
    D.forEach((a,k)=>{at.push(o/3);const X=L[k][1],Z=L[k][2];for(let i=0;i<a.length;i+=10,o+=9){
      for(let j=0;j<9;j+=3){P[o+j]=X+a[i+j]*CH;P[o+j+1]=a[i+j+1]*CH;P[o+j+2]=Z+a[i+j+2]*CH;}
      const ux=P[o+3]-P[o],uy=P[o+4]-P[o+1],uz=P[o+5]-P[o+2],wx=P[o+6]-P[o],wy=P[o+7]-P[o+1],wz=P[o+8]-P[o+2],x=uy*wz-uz*wy,y=uz*wx-ux*wz,z=ux*wy-uy*wx,l=127/(Math.hypot(x,y,z)||1),c=a[i+9];
      for(let j=0;j<9;j+=3){N[o+j]=x*l;N[o+j+1]=y*l;N[o+j+2]=z*l;K[o+j]=((c>>10&31)/31)**2*65535;K[o+j+1]=((c>>5&31)/31)**2*65535;K[o+j+2]=((c&31)/31)**2*65535;I[(o+j)/3]=k;}}});
    const G=new THREE.BufferGeometry();G.setAttribute("position",new THREE.BufferAttribute(P,3));G.setAttribute("normal",new THREE.BufferAttribute(N,3,true));G.setAttribute("color",new THREE.BufferAttribute(K,3,true));G.setAttribute("aFarId",new THREE.BufferAttribute(I,1));G.computeBoundingSphere();
    const R=new Uint8Array(L.length*4),tex=new THREE.DataTexture(R,L.length,1,THREE.RGBAFormat,THREE.UnsignedByteType);tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.generateMipmaps=false;tex.needsUpdate=true;
    const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,name:"frontier-far-things"});F?.highAir?.(m,null,"frontier-far-things-2",false,false,true);C.sightFade(m,"far",{cover:true,readyMap:{map:{value:tex},size:{value:new THREE.Vector2(L.length,1)},attr:"aFarId"}});
    if(W){W.m.geometry.dispose();}FELL.clear();
    at.push(n*3);W={m:new THREE.Mesh(G,F?m:[m]),at,R,tex,t:0,S:L.map(q=>({name:q[0],x:q[1],z:q[2],kind:/^(street|dead shop|town lot|gov site|place|the Kites|lm:.*)/.exec(q[0])[0],job:null,probe:null,main:q[0].startsWith("gov site"),ready:0,gone:false}))};
    W.m.name="what stands in the country";W.m.matrixAutoUpdate=false;W.m.userData.dynamic=true;W.m.raycast=CBZ.noRay;root.add(W.m);W.m.matrixWorld.copy(root.matrixWorld);return W;
  }
  // (a seat of government goes by its main house, the highest: its lawn is seen farther than the house is, and with the lawn there and the
  //  house put away neither drew the Capitol's dome from two hundred metres to six hundred)
  const high=g=>{const b=g.userData.bld;return b&&b.h||0;};
  /* ... AND EVERYTHING ELSE BY WHAT STANDS UP IN IT: a church, a canopy, a silo. The biggest thing of a town is its ground, seen from kilometres,
     and the cull puts the church away long before it: neither drew it. So the tallest eight are asked, and the first of them the cull puts away
     brings the far form. (Only what the cull says: a sign that is dark by day is not gone.) A house has its own copy (city/metro.js BUILT). */
  const away=(o,root)=>{let hid=0;for(;o;o=o.parent){if(o===root)return hid;if(o._cbzFarcullHid)hid=1;}return 2;};      // 0 it stands, 1 the cull has it, 2 it hangs in no world
  const tallOf=(job,root)=>{
    const L=[],c=new THREE.Vector3();
    for(const o of job.objs)if(o.o)for(const g of o.o.name==="stream-job"?o.o.children:[o.o]){
      if(g.userData&&(g.userData.bld||g.userData.terrain||g.userData.worldSurface)||away(g,root)>1)continue;let y=0,n=0;
      g.traverse(m=>{const s=n<60&&m.isMesh&&!m.isInstancedMesh&&m.geometry&&m.geometry.boundingSphere;if(!s||!(s.radius<160))return;n++;y=Math.max(y,c.copy(s.center).applyMatrix4(m.matrixWorld).y);});
      if(y>.8)L.push([y,g]);}
    return L.sort((a,b)=>b[0]-a[0]).slice(0,8).map(q=>q[1]);
  };
  const put=(q,root)=>q.tall.some(o=>away(o,root)===1)||q.tall.every(o=>away(o,root)>1);
  // the real one: its job is built, and what stands in it is neither parked nor put away by the cull
  function here(q,root){
    const J=C.streamJobs||[];
    if(!q.job||J.indexOf(q.job)<0){q.job=null;q.probe=q.tall=null;for(let i=0;i<J.length;i++){const j=J[i],r=j.rect;if(j.name&&r&&(q.kind[2]===":"?j.name===q.kind:j.name.startsWith(q.kind))&&q.x>=r.minX-1&&q.x<=r.maxX+1&&q.z>=r.minZ-1&&q.z<=r.maxZ+1){q.job=j;break;}}}
    if(!q.job){      // (built with the world, not by the streamer: a seat of government one began beside, or everything, on a desktop)
      const s=q.kind==="gov site"&&(C.govComplexes||[]).find(s=>"gov site "+s.id===q.name),g=s&&s.lot&&s.lot._rawMain&&s.lot._rawMain.group;if(s)return g?stands(g,root):!C.slice||!C.slice.stream;
      // (nothing of the kind is built there any more: a far form of nothing would be a house one drives through)
      if(C.slice&&C.slice.stream&&!q.said){q.said=true;console.warn("[far things] nothing is built any more where "+q.name+" stands from afar: node tools/frontier-far-things.mjs");}return true;}
    if(q.job.state!=="built"||!q.job.objs)return false;
    if(!q.main){      // (what its far form is a form OF, and nothing that is seen farther than that)
      if(!q.tall||q.tall.every(o=>away(o,root)>1))q.tall=tallOf(q.job,root);if(q.tall.length)return!put(q,root);}
    if(!q.probe||(q.main?away(q.probe,root)>1:!stands(q.probe,root))){let best=-1,p=null;for(const o of q.job.objs)if(o.o)for(const c of o.o.name==="stream-job"?o.o.children:[o.o]){if(!c.isMesh&&!c.isGroup)continue;const s=c.geometry&&c.geometry.boundingSphere,w=q.main&&c.userData&&c.userData.bld?1e5+high(c):(stands(c,root)?1e4:0)+(c.userData&&c.userData.bld?1e3:0)+(s?Math.min(900,s.radius):1);if(w>best){best=w;p=c;}}q.probe=p;}
    return!!q.probe&&stands(q.probe,root);
  }
  /* A HOUSE THAT FELL IS NOT THERE FROM AFAR EITHER, the rest of its street is. (One hole in one house took the far form of the
     whole street away.) What of the picture stands over its lot goes; its heap (city/demolition.js) is seen from anywhere. */
  const FELL=new Map(),NEW=[];      // place -> [its middle, the triangles that went: where, what]; those that fell since it last looked
  function fall(){
    const S=C.structure,L=S&&S.allLots?S.allLots():[],D=C.cityDemolition;if(!W)return;
    const at=W.m.geometry.attributes.position,P=at.array;if(!P)return;
    // (built again: what went of the picture is put back, also while its town is away)
    FELL.forEach((q,id)=>{if(!D||!D.ruined||D.ruined(q[0]))return;const w=q[1],k=q[2];for(let i=0;i<w.length;i++)for(let j=0;j<9;j++)P[w[i]+j]=k[i*9+j];if(w.length)at.needsUpdate=true;FELL.delete(id);});
    // (a house that fell before it was raised has its plan's box: city/structural.js boxOf. A whole town at once: forty-eight a look, all of them in one walk over the picture)
    NEW.length=0;let x0=1/0,x1=-1/0,z0=1/0,z1=-1/0;
    for(let i=0;i<L.length&&NEW.length<48;i++){const l=L[i];if(!l||!l.demolished||FELL.has(Math.round(l.cx)*1048576+Math.round(l.cz)))continue;const b=S.boxOf?S.boxOf(l):l.building;if(!b||!(b.w>0)||D&&D.ruined&&!D.ruined(l))continue;
      const q={x:b.ox,z:b.oz,hw:b.w/2+1.2,hd:b.d/2+1.2,went:[]};NEW.push(q);x0=Math.min(x0,q.x-q.hw);x1=Math.max(x1,q.x+q.hw);z0=Math.min(z0,q.z-q.hd);z1=Math.max(z1,q.z+q.hd);FELL.set(Math.round(l.cx)*1048576+Math.round(l.cz),[{cx:l.cx,cz:l.cz},q,null]);}
    if(!NEW.length)return;
    for(let i=0;i<P.length;i+=9){const x=(P[i]+P[i+3]+P[i+6])/3,z=(P[i+2]+P[i+5]+P[i+8])/3;if(!(x>x0&&x<x1&&z>z0&&z<z1))continue;for(let k=0;k<NEW.length;k++){const q=NEW[k];if(Math.abs(x-q.x)<q.hw&&Math.abs(z-q.z)<q.hd){q.went.push(i);break;}}}
    FELL.forEach(r=>{const q=r[1];if(r[2])return;const w=r[1]=Int32Array.from(q.went),k=r[2]=new Float32Array(w.length*9);for(let i=0;i<w.length;i++){for(let j=0;j<9;j++)k[i*9+j]=P[w[i]+j];for(let j=3;j<9;j++)P[w[i]+j]=P[w[i]+j%3];}if(w.length)at.needsUpdate=true;});
    NEW.length=0;
  }
  function things(root,dt){
    const w=thingMesh(root);if(!w)return;let dirty=false;const look=(w.t-=dt)<=0;if(look){w.t=.25;fall();}
    // (of Gang City's ten only those are drawn that the air lets one see)
    if(look&&!F){const V=C.sight(),far=(V.airborne?V.horizon:V.far)+230,G=w.m.geometry;G.clearGroups();for(let k=0;k<w.S.length;k++){const q=w.S[k];if(Math.hypot(q.x-V.x,q.z-V.z)>far)continue;const g=G.groups[G.groups.length-1];if(g&&g.start+g.count===w.at[k])g.count=w.at[k+1]-g.start;else G.addGroup(w.at[k],w.at[k+1]-w.at[k],0);}}
    for(let k=0;k<w.S.length;k++){const q=w.S[k];const on=look?here(q,root):q.on&&(!q.job||(q.tall&&q.tall.length?!put(q,root):!q.probe||stands(q.probe,root)));q.on=on;
      // (gone from the scene, its far form is whole in the same frame; come, it dissolves off it)
      const r=q.on?(C.openingShot?1:Math.min(1,q.ready+dt*2)):0;if(q.on&&r<1||r!==q.ready||q.gone!==q.told){q.ready=r;q.told=q.gone;w.R[k*4]=Math.round(r*255);w.R[k*4+1]=q.gone?255:0;dirty=true;}}
    if(dirty)w.tex.needsUpdate=true;
  }

  // ---- the animals
  const KIND=new Map(),v=new THREE.Vector3(),nm=new THREE.Matrix3(),POOL=24;
  function still(body){
    // everything it is made of, one geometry, its colours in the corners; what is thinner than nine centimetres is left out
    const P=[],N=[],K=[];body.updateMatrixWorld(true);const inv=body.matrixWorld.clone().invert(),w=new THREE.Matrix4();
    body.traverse(o=>{
      if(!o.isMesh||!o.geometry||!o.geometry.attributes.position)return;const G=o.geometry,p=G.attributes.position,q=G.attributes.normal,ix=G.index,m=Array.isArray(o.material)?o.material[0]:o.material,vc=m&&m.vertexColors&&G.attributes.color;if(!m||m.visible===false||!q)return;
      if(!G.boundingBox)G.computeBoundingBox();const b=G.boundingBox;w.multiplyMatrices(inv,o.matrixWorld);const sc=v.setFromMatrixScale(w),sx=(b.max.x-b.min.x)*sc.x,sy=(b.max.y-b.min.y)*sc.y,sz=(b.max.z-b.min.z)*sc.z,t=sx<sy?(sy<sz?sy:sx<sz?sz:sx):(sx<sz?sx:sy<sz?sz:sy);if(t<.09)return;
      nm.getNormalMatrix(w);const n=ix?ix.count:p.count,c=m.color||{r:.5,g:.5,b:.5},cr0=c.r,cg0=c.g,cb0=c.b;
      for(let i=0;i<n;i++){const j=ix?ix.getX(i):i;v.fromBufferAttribute(p,j);if(o.isSkinnedMesh)o.applyBoneTransform(j,v);v.applyMatrix4(w);P.push(v.x,v.y,v.z);v.fromBufferAttribute(q,j).applyMatrix3(nm).normalize();N.push(v.x*127,v.y*127,v.z*127);const cr=vc?cr0*vc.getX(j):cr0,cg=vc?cg0*vc.getY(j):cg0,cb=vc?cb0*vc.getZ(j):cb0;K.push(cr>=1?255:cr*255,cg>=1?255:cg*255,cb>=1?255:cb*255);}
    });
    // (three thousand triangles close by. Out here a pixel is fourteen centimetres: corners within nine of each other are one)
    const invCell=1/.09,at=new Map(),of=[];
    for(let i=0;i<P.length;i+=3){const px=P[i],py=P[i+1],pz=P[i+2],q=(Math.round(px*invCell)+512)*1048576+(Math.round(py*invCell)+512)*1024+Math.round(pz*invCell)+512;let c=at.get(q);if(!c)at.set(q,c=[0,0,0,0,0]);c[0]+=px;c[1]+=py;c[2]+=pz;c[3]++;of.push(c);}
    // Deduplicate the same triangle in any winding. Three cell IDs in
    // base at.size fit exactly in a JS integer for up to 200,000 cells.
    let w3=0;const seen=new Set(),base=at.size;let next=0;
    for(const c of at.values())c[4]=next++;
    for(let t=0;t<of.length;t+=3){
      const a=of[t],b=of[t+1],d=of[t+2];if(a===b||b===d||a===d)continue;
      const x=a[4],y=b[4],z=d[4],lo=Math.min(x,y,z),hi=Math.max(x,y,z),mid=x+y+z-lo-hi;
      const k=base<=200000?(lo*base+mid)*base+hi:lo+","+mid+","+hi;
      if(seen.has(k))continue;seen.add(k);
      for(let j=0;j<3;j++){const c=of[t+j],o=w3*3,q=(t+j)*3,ic=1/c[3];P[o]=c[0]*ic;P[o+1]=c[1]*ic;P[o+2]=c[2]*ic;N[o]=N[q];N[o+1]=N[q+1];N[o+2]=N[q+2];K[o]=K[q];K[o+1]=K[q+1];K[o+2]=K[q+2];w3++;}}
    P.length=N.length=K.length=w3*3;
    const G=new THREE.BufferGeometry();G.setAttribute("position",new THREE.BufferAttribute(new Float32Array(P),3));G.setAttribute("normal",new THREE.BufferAttribute(new Int8Array(N),3,true));G.setAttribute("color",new THREE.BufferAttribute(new Uint8Array(K),3,true));return G;
  }
  // a beast's far skin with what each corner needs to walk: how far down which leg it sits, and that leg's turn
  const HERD_LEGS=["FL","FR","HL","HR"];
  function walker(T){
    C.beastMove.prepare(T.D);const G=C.beastKit.far(T),I=G.attributes.skinIndex.array,W=G.attributes.skinWeight.array,Y=G.attributes.position.array,n=G.attributes.position.count,D=T.D,B=C.beastKit.BONE,A=new Float32Array(n*2),off=(C.beastMove.GAITS[D.gait]||C.beastMove.GAITS.cow)[0].off;
    let maxB=0;for(let l=0;l<4;l++){const bn=B[HERD_LEGS[l]];for(let s=l<2?1:0;s<bn.length;s++)if(bn[s]>maxB)maxB=bn[s];}
    const tops=new Float32Array(4),mask=new Uint8Array(maxB+1);
    for(let l=0;l<4;l++){const bn=B[HERD_LEGS[l]];tops[l]=D.j[bn[l<2?1:0]][1];for(let s=l<2?1:0;s<bn.length;s++)mask[bn[s]]|=1<<l;}
    const legK=D.legLen*.42;
    for(let i=0;i<n;i++){let w0=0,w1=0,w2=0,w3=0;const i4=i*4;for(let j=0;j<4;j++){const bi=I[i4+j],wt=W[i4+j],m=bi<=maxB?mask[bi]:0;if(m){if(m&1)w0+=wt;if(m&2)w1+=wt;if(m&4)w2+=wt;if(m&8)w3+=wt;}}const l=w3>.5?3:w2>.5?2:w1>.5?1:w0>.5?0:-1;if(l>=0){A[i*2]=Math.max(0,1-Y[i*3+1]/tops[l])*legK;A[i*2+1]=off[l];}}
    const g2=new THREE.BufferGeometry(),k=1/((C.WILDLIFE_SPECIES[T.id]||{}).scale||1),P=new Float32Array(Y);for(let i=0;i<P.length;i++)P[i]*=k;for(let i=0;i<A.length;i+=2)A[i]*=k;
    g2.setAttribute("position",new THREE.BufferAttribute(P,3));for(const a of["normal","color","uv"])if(G.attributes[a])g2.setAttribute(a,G.attributes[a]);g2.setAttribute("aLeg",new THREE.BufferAttribute(A,2));g2.setIndex(G.index);
    g2.setAttribute("aGo",new THREE.InstancedBufferAttribute(new Float32Array(POOL*2),2));g2.attributes.aGo.setUsage(THREE.DynamicDrawUsage);g2.userData.stride=D.legLen*k*1.35;return g2;
  }
  const WM=new Map();
  function walkMat(map){let m=WM.get(map);if(m)return m;m=new THREE.MeshLambertMaterial({vertexColors:true,map:map||null,name:"frontier-far-herd"});
    m.onBeforeCompile=s=>{s.vertexShader="attribute vec2 aLeg;attribute vec2 aGo;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nfloat hp=6.2831853*(aGo.x+aLeg.y);transformed.x+=aLeg.x*cos(hp)*aGo.y;transformed.y+=aLeg.x*max(0.,-sin(hp))*.35*aGo.y;");};m.customProgramCacheKey=()=>"far-herd-2";WM.set(map,m);return m;}
  let HM=null,_herdBakeCd=0,_pendingHerdBake=null;
  function makeHerdKind(key,root,body){
    const T=body.userData.farOf;
    const im=T?new THREE.InstancedMesh(walker(T),walkMat(T.mat&&T.mat.map),POOL):new THREE.InstancedMesh(still(body),HM||(HM=new THREE.MeshLambertMaterial({vertexColors:true,name:"frontier-far-herd"})),POOL);
    im.name="a herd down the road";im.frustumCulled=false;im.userData.dynamic=true;im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);im.count=0;im.raycast=CBZ.noRay;root.add(im);
    const k={im,n:0,chg:true,go:im.geometry.attributes.aGo||null,st:im.geometry.userData.stride};
    KIND.set(key,k);return k;
  }
  function herd(root,V,dt){
    const W=C.cityWildlife;if(!W||!W.length||!C.wildlifeStill)return;
    if(_herdBakeCd>0)_herdBakeCd--;
    if((_ffFrame&1)&&_herdAllFar&&!_pendingHerdBake)return;
    for(const k of KIND.values())if(k){k.n=0;k.chg=false;}let made=false,allFar=true;const far=V.far+10,far2=far*far,e=C.camera.matrixWorld.elements,fx=-e[8],fz=-e[10];
    const netActive=!!(C.net&&C.net.active);
    const busyHerd=!C.cardUp&&((C.stepLoad&&C.stepLoad()>=1)||C.frameWorkMs>14||(netActive&&C.frameWorkMs>9)||_herdBakeCd>0);
    if(_pendingHerdBake&&_pendingHerdBake.root!==root)_pendingHerdBake=null;
    if(_pendingHerdBake&&!busyHerd){
      const pb=_pendingHerdBake;_pendingHerdBake=null;made=true;allFar=false;if(!C.cardUp)_herdBakeCd=45;
      const ex=KIND.get(pb.key);if(!ex||ex.im.parent!==root)makeHerdKind(pb.key,root,pb.body);
    }
    for(let i=0;i<W.length;i++){
      const a=W[i],G=a.group;if(!G||a.external||a.dead||a.ridden||a.tamed||G.visible!==false||a.species.aquatic)continue;
      let k=KIND.get(a._farK||(a._farK=a.species.id));
      if(k===undefined||k&&k.im.parent!==root){
        // Defer first-time herd mesh bake during busy frames, split wildlifeStill vs mesh build across 2 frames, and pace species bakes by 45 frames
        if(made||busyHerd||_pendingHerdBake)continue;made=true;allFar=false;let body=null;try{body=C.wildlifeStill(a);}catch(x){}
        if(!body){KIND.set(a._farK,null);continue;}
        const T=body.userData.farOf;if(T&&a._farK!==T.key){a._farK=T.key;k=KIND.get(T.key);if(k&&k.im.parent===root)continue;}
        if(!C.cardUp){_pendingHerdBake={key:a._farK,root,body};_herdBakeCd=2;continue;}
        k=makeHerdKind(a._farK,root,body);}
      const p=G.position,dx=p.x-V.x,dz=p.z-V.z,d2=dx*dx+dz*dz;if(!k||k.n>=POOL||d2>far2||dx*fx+dz*fz<-20)continue;
      if(d2<=14400)allFar=false;
      // (thought about every fourth frame out there: between two thoughts it walks on evenly)
      const f=a._farAt||(a._farAt={x:p.x,y:p.y,z:p.z,h:G.rotation.y}),r=Math.hypot(f.x-p.x,f.z-p.z)>6?1:Math.min(1,dt*7);let dh=G.rotation.y-f.h;dh=Math.atan2(Math.sin(dh),Math.cos(dh));if(k.go){const w=Math.hypot(p.x-f.x,p.z-f.z)*r,v=w/Math.max(dt,.004);f.go=((f.go||a.home.x*.37)+w/(k.st*G.scale.x))%64;f.up=(f.up||0)+((v>.12?1:0)-(f.up||0))*Math.min(1,dt*4);const g0=k.go.array[k.n*2],g1=k.go.array[k.n*2+1];if(Math.fround(f.go)!==g0||Math.fround(f.up)!==g1)k.chg=true;k.go.array[k.n*2]=f.go;k.go.array[k.n*2+1]=f.up;}f.x+=(p.x-f.x)*r;f.y+=(p.y-f.y)*r;f.z+=(p.z-f.z)*r;f.h+=dh*r;
      const s=G.scale.x,c=Math.cos(f.h)*s,u=Math.sin(f.h)*s,m=k.im.instanceMatrix.array,o=k.n++*16;
      if(!k.chg&&(Math.fround(c)!==m[o]||Math.fround(f.x)!==m[o+12]||Math.fround(f.y)!==m[o+13]||Math.fround(f.z)!==m[o+14]))k.chg=true;
      m[o]=c;m[o+1]=0;m[o+2]=-u;m[o+3]=0;m[o+4]=0;m[o+5]=s;m[o+6]=0;m[o+7]=0;m[o+8]=u;m[o+9]=0;m[o+10]=c;m[o+11]=0;m[o+12]=f.x;m[o+13]=f.y;m[o+14]=f.z;m[o+15]=1;
    }
    _herdAllFar=allFar&&!_pendingHerdBake;
    for(const k of KIND.values())if(k){
      const im=k.im;
      if(k.n&&(k.chg||im.count!==k.n)){
        dirtyHerd(im.instanceMatrix,k.n);
        if(k.go)dirtyHerd(k.go,k.n);
      }
      im.count=k.n;im.visible=k.n>0;
    }
  }
  function dirtyHerd(attr,n){
    attr.clearUpdateRanges();
    attr.addUpdateRange(0,n*attr.itemSize);
    attr.needsUpdate=true;
  }
  // after every pool has said what it draws itself this frame (city/carinstances.js, 999.5)
  // (herds until a beast is two points long, as a car is: at 240 m they all went out in sight)
  // (from the air too. None of it was drawn there: the motels came at three hundred metres and every car on a street at a
  // hundred and fifteen, eleven points long, out of nothing. A car goes when it is two points long, and over that height there
  // are none; the motels stand to the end of the air)
  const TWO=l=>l*(window.innerHeight||800)/(2*Math.tan((C.camera&&C.camera.fov||60)*Math.PI/360))/2;
  C.onAlways(999.55,dt=>{
    _ffFrame++;
    const A=C.city&&C.city.arena,V=C.sight&&C.sight(),on=!!(A&&A.root&&V&&g.mode==="city"),low=on&&(!V.airborne||V.y<TWO(4.6));live=low;
    if(!on){if(M)M.visible=false;if(L)L.visible=false;for(const k of KIND.values())if(k)k.im.visible=false;if(W)W.m.visible=false;return;}
    if(W)W.m.visible=true;if(low)cars(A.root,V,Math.min(.1,dt||.016));else{if(M)M.visible=false;if(C.carForms){C.carForms.begin();C.carForms.end();}}
    if(!F&&C.farThings)things(A.root,Math.min(.1,dt||.016));if(F){motels(A.root,V);things(A.root,Math.min(.1,dt||.016));if(low&&(!V.airborne||V.y<Math.max(240,TWO(2))))herd(A.root,V,Math.min(.1,dt||.016));else for(const k of KIND.values())if(k)k.im.visible=false;}
  });
  C.farForms={has,can,full,airR:()=>Math.min(C.sight().far+14,TWO(4.6)),knows:c=>rowOf(c)>=0,own,things:()=>W&&W.S.map(q=>[q.name,q.ready,q.gone]),stats:()=>({motels:L&&L.visible?L.count:0,cars:live?shown:0,held:live?held:0,places:PLACES,tris:live?shown*TRI:0,herds:[...KIND].map(([k,q])=>k+" "+(q?q.n+" of "+(q.im.geometry.index||q.im.geometry.attributes.position).count/3+" tris":"-"))}),form,cars,motels,still};
})(window.CBZ);

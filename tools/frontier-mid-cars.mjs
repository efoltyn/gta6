// tools/frontier-mid-cars.mjs: writes assets/cars/forms.bin, the cars as they are drawn a street away (src/city/carinstances.js CBZ.carForms).
//
// A car's body is up to 25,000 triangles and takes its time to be built; the form of src/frontier/far_forms.js is two hundred and a
// thing of its own. Between them stands this: the finished body itself (vehicles.js buildCar, run here in Node, no page), without what
// nobody can see from outside, its edges joined as long as no surface moves by more than 5 cm (form 0, about 3,600 triangles)
// or 12 cm (form 1, about 1,200). It keeps its materials: paint, gloss and metal, plain, cabin, glass, lenses, front and tail
// lamps, the police's and the ambulance's pictures, each a piece of its own, so that the game draws them with the car's own.
// Beside them the people who sit in cars (vehicles.js occGeo), small, and where the seats are.
// Run it again after changing a car's body:      node tools/frontier-mid-cars.mjs [part of a name: only prints]
import fs from "node:fs";import zlib from "node:zlib";import vm from "node:vm";import{createHash}from"node:crypto";import{fileURLToPath}from"node:url";
const R=fileURLToPath(new URL("../",import.meta.url));const page=fs.readFileSync(R+"index.html","utf8");
globalThis.window=globalThis;globalThis.self=globalThis;globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};globalThis.requestAnimationFrame=()=>0;
const canvas=()=>({width:64,height:64,style:{},addEventListener(){},appendChild(){},setAttribute(){},classList:{add(){},remove(){}},toDataURL:()=>"",getContext:()=>new Proxy({},{set:()=>true,get:(t,k)=>k==="createImageData"||k==="getImageData"?(a,b,c,d)=>{const w=c||a,h=d||b;return{data:new Uint8ClampedArray(4*w*h),width:w,height:h};}:k==="measureText"?()=>({width:10}):/^create/.test(String(k))?()=>({addColorStop(){}}):()=>{}})});
globalThis.document={createElement:canvas,createElementNS:canvas,addEventListener(){},documentElement:canvas(),body:canvas(),head:canvas(),getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[]};
globalThis.location={search:"?mode=city",href:"http://x/"};globalThis.localStorage={getItem:()=>null,setItem(){}};
const load=f=>{try{vm.runInThisContext(fs.readFileSync(R+f,"utf8"),{filename:f});return 1;}catch(e){console.log("("+f+": "+String(e.stack).split("\n").slice(0,4).join(" ").slice(0,300)+")");}};
load("src/vendor/three.r187.js");
const C=globalThis.CBZ={stepped:function*(f,t,a){const S=f.steps;if(S){return yield* S.apply(t,a);}return f.apply(t,a);},game:{mode:"city",state:"playing"},CITY:{},CONFIG:{CAR_VC_MERGE:true},flags:{},on(){},colliders:[],deviceClass:"phone",isMobileDevice:true,keepTextures:true,scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),player:{pos:new THREE.Vector3()},onUpdate(){},onAlways(){},onUpdateSorted(){},onThirdDriving(){},afterBoot(){},clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),rng:()=>.5,rand:()=>.5};
const listed=[...new Set([...page.matchAll(/<script src="(src\/[^"?]+)/g)].map(m=>m[1]))],want=/src\/(core\/seed|entities\/(facedata|faces|character|headwear|eyewear|hats)|world\/(materials|carfx)|city\/(economy|carlamps|carparts|carbody|carbench|carkanzler|carvista|carfuria|carsaetta|carlido|carobelisk|carmassiv|carspinnaker|carschwinge|carmenhir|caratelier|carcouronne|carartiglio|carhalcyon|carmaratona|carmeridian|carwheels|carfittings|carplates|carseats|cardash|fueltanker|armored|playercars|machinekit|motorbikes|emergencykit|carlod|crashphys|standing|vehicles))\.js$/;
for(const f of listed)if(want.test(f))load(f);
C.frontier={};load("src/frontier/coach_body.js");

// ---------------------------------------------------------------- the car, as corners, a list for every material
const lin=c=>[c.r,c.g,c.b],r2=v=>Math.round(v*1000)/1000,PAINT=m=>{const P=m._paintResponse||m;return[P.metalness,P.roughness,P.envMapIntensity,P.clearcoatRoughness].map(r2);};
function soup(g){
  g.updateMatrixWorld(true);const B=new Map(),nm=new THREE.Matrix3(),v=new THREE.Vector3(),LF=C.vehicleMat("lightFront"),LT=C.vehicleMat("lightTail"),up=(o,f)=>{for(;o;o=o.parent)if(f(o))return true;return false;};
  const shown=o=>{for(;o;o=o.parent)if(!o.visible&&o.name!=="moto_rider")return false;return true;};
  g.traverse(o=>{if(!o.isMesh||!shown(o))return;const G=o.geometry,m=o.material,A=G.attributes;if(G._cbzFar&&!G._cbzFar.lite||o.userData.occupant||m.visible===false)return;
    const wheel=up(o,q=>q.userData&&q.userData.playerWheel),rider=up(o,q=>q.name==="moto_rider");let k,more=null,flat=null;
    if(m._bodyPaint){k="paint";more={p:PAINT(m)};}else if(m===LF)k="front";else if(m===LT)k="tail";
    else if(m.name.startsWith("decal|")){more={d:m.name.slice(6).replace(/^unit\|\d+/,"unit|#")};k="decal "+more.d;}else if(o.name==="cab_lamp")k="cab";
    else if(m.isMeshPhysicalMaterial&&m.transparent)k=m.color.r>.5?"lens":"glass";else if(m.name==="cabin")k="cabin";
    else if(m.isMeshPhysicalMaterial&&m.clearcoat>0){k="coat"+m.color.getHex(THREE.SRGBColorSpace);more={p:PAINT(m),h:m.color.getHex(THREE.SRGBColorSpace)};}
    else if(m.isMeshStandardMaterial){const e=r2(m.envMapIntensity==null?1:m.envMapIntensity);k="gloss"+e;more={e};if(m.map)flat=[.42,.42,.42];}
    else{k="plain";if(m.map)flat=[.42,.42,.42];}
    if(m.transparent&&k!=="glass"&&k!=="lens")return;
    if(rider)k+=" rider";
    let q=B.get(k);if(!q)B.set(k,q=Object.assign({k,P:[],N:[],C:[],E:[],S:[],U:[],G:[],rider},more));
    const ix=G.index,n=ix?ix.count:A.position.count,flip=o.matrixWorld.determinant()<0;nm.getNormalMatrix(o.matrixWorld);
    const c0=flat||lin(m.color),em=m.emissive&&!m._cbzVcMerge?lin(m.emissive).map(x=>x*(m.emissiveIntensity??1)):m.isMeshBasicMaterial?c0:[0,0,0],vc=m.vertexColors&&A.color,wr=m.roughnessMap&&A.uv;
    for(let i=0;i<n;i+=3){q.G.push(wheel?1:0);for(const t of flip?[0,2,1]:[0,1,2]){const j=ix?ix.getX(i+t):i+t;
      v.fromBufferAttribute(A.position,j);if(o.isSkinnedMesh)o.applyBoneTransform(j,v);v.applyMatrix4(o.matrixWorld);q.P.push(v.x,v.y,v.z);
      if(A.normal)v.fromBufferAttribute(A.normal,j).applyMatrix3(nm).normalize();else v.set(0,1,0);q.N.push(v.x,v.y,v.z);
      const w=vc?[A.color.getX(j),A.color.getY(j),A.color.getZ(j)]:[1,1,1];
      if(k==="cabin")q.C.push(...w);else q.C.push(c0[0]*w[0],c0[1]*w[1],c0[2]*w[2]);
      q.E.push(...(m._cbzVcMerge&&A.cbzEmis?[A.cbzEmis.getX(j),A.cbzEmis.getY(j),A.cbzEmis.getZ(j)]:em));
      let ro=m.roughness??1,me=m.metalness??0;if(wr){const I=m.roughnessMap.image,z=Math.max(0,Math.min(I.width-1,Math.floor(A.uv.getX(j)*I.width)))*4;ro=I.data[z+1]/255;me=I.data[z+2]/255;}
      q.S.push(ro,me);q.U.push(A.uv?A.uv.getX(j):0,A.uv?A.uv.getY(j):0);}}
  });
  // (a handful of triangles that mirror the sky a little more or less than the rest go with the rest)
  const L=[...B.values()],gl=L.filter(q=>q.k.startsWith("gloss")&&!q.rider).sort((a,b)=>b.G.length-a.G.length);
  for(const q of gl.slice(1)){const to=gl.filter(w=>w!==q&&!w.gone).sort((a,b)=>Math.abs(a.e-q.e)-Math.abs(b.e-q.e))[0];if(q.G.length<900&&to&&Math.abs(to.e-q.e)<.16){for(const k of ["P","N","C","E","S","U","G"])for(const v of q[k])to[k].push(v);q.gone=true;}}
  return L.filter(q=>!q.gone);
}
const HEAVY={front:8,tail:8,cabin:.4,lens:.5,coat:8};
const dress=L=>{for(const q of L){q.glass=q.k==="glass"||q.k==="lens"||q.rider;q.w=HEAVY[q.k.replace(/[ \d.].*$/,"")]||1;}return L;};

// ---------------------------------------------------------------- what can be seen, and how few triangles say it
function views(){const L=[];for(const [e,n] of [[-6,16],[1,32],[10,24],[24,20],[45,14],[70,8]])for(let i=0;i<n;i++){const a=(i+.5*(e>5))/n*Math.PI*2,r=e*Math.PI/180;L.push([Math.cos(r)*Math.sin(a),Math.sin(r),Math.cos(r)*Math.cos(a)]);}L.push([0,1,.001]);return L;}
function basis(d){const l=Math.hypot(d[0],d[2]),r=[d[2]/l,0,-d[0]/l],u=[d[1]*r[2]-d[2]*r[1],d[2]*r[0]-d[0]*r[2],d[0]*r[1]-d[1]*r[0]];return[r,u,d];}
// tris {P, glass}: how often each is seen
function seen(parts,px){let N=0;for(const q of parts){q.base=N;N+=q.P.length/9;}const cnt=new Uint32Array(N);
  let R=0;for(const q of parts)for(let i=0;i<q.P.length;i++)R=Math.max(R,Math.abs(q.P[i]));R*=1.5;const W=Math.ceil(2*R/px),z=new Float32Array(W*W),id=new Int32Array(W*W);
  for(const d of views()){const [r,u]=basis(d);
    const ras=(q,two,test,write)=>{const P=q.P;for(let t=0;t<P.length/9;t++){const X=[],Y=[],Z=[];for(let k=0;k<3;k++){const o=t*9+k*3;X[k]=(P[o]*r[0]+P[o+1]*r[1]+P[o+2]*r[2]+R)/px;Y[k]=(P[o]*u[0]+P[o+1]*u[1]+P[o+2]*u[2]+R)/px;Z[k]=P[o]*d[0]+P[o+1]*d[1]+P[o+2]*d[2];}
      const ar=(X[1]-X[0])*(Y[2]-Y[0])-(X[2]-X[0])*(Y[1]-Y[0]);if(!two&&ar<=1e-7||Math.abs(ar)<1e-7)continue;
      const x0=Math.max(0,Math.ceil(Math.min(...X)-.5)),x1=Math.min(W-1,Math.floor(Math.max(...X)-.5+1)),y0=Math.max(0,Math.ceil(Math.min(...Y)-.5)),y1=Math.min(W-1,Math.floor(Math.max(...Y)-.5+1));
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const cx=x+.5,cy=y+.5,a=((X[1]-cx)*(Y[2]-cy)-(X[2]-cx)*(Y[1]-cy))/ar,b=((X[2]-cx)*(Y[0]-cy)-(X[0]-cx)*(Y[2]-cy))/ar,c=1-a-b;if(a<0||b<0||c<0)continue;const D=a*Z[0]+b*Z[1]+c*Z[2],i=y*W+x;if(D>z[i]){if(write){z[i]=D;id[i]=q.base+t;}else cnt[q.base+t]++;}}}};
    z.fill(-1e9);id.fill(-1);for(const q of parts)if(!q.glass)ras(q,false,true,true);for(let i=0;i<id.length;i++)if(id[i]>=0)cnt[id[i]]++;for(const q of parts)if(q.glass)ras(q,true,true,false);}
  for(const q of parts)q.cnt=cnt.subarray(q.base,q.base+q.P.length/9);}
/* QEM over all buckets in one queue. part: {P,N,C,E,S,U}. A corner's look is kept: where v has none like it, it takes u's along. */
function collapse(parts,eps,target,o={}){
  const W=[];// wedge: [part,N3,C3,E3,S2,U2]
  const X=[],Q=[],tri=[];const comp=[];
  parts.forEach((q,pi)=>{const at=new Map(),wa=new Map();const n=q.P.length/3;const pid=new Int32Array(n),wid=new Int32Array(n);
    for(let i=0;i<n;i++){const k=Math.round(q.P[i*3]*4000)+","+Math.round(q.P[i*3+1]*4000)+","+Math.round(q.P[i*3+2]*4000);let p=at.get(k);if(p===undefined){p=X.length/3;at.set(k,p);X.push(q.P[i*3],q.P[i*3+1],q.P[i*3+2]);}pid[i]=p;
      const w=[q.N[i*3],q.N[i*3+1],q.N[i*3+2],q.C[i*3],q.C[i*3+1],q.C[i*3+2],q.E[i*3],q.E[i*3+1],q.E[i*3+2],q.S[i*2],q.S[i*2+1],q.U[i*2],q.U[i*2+1]];let L=wa.get(p),x=-1;if(!L)wa.set(p,L=[]);for(const y of L){const v=W[y];if(v[0]*w[0]+v[1]*w[1]+v[2]*w[2]<.97)continue;let d=0;for(let k=3;k<13;k++)d=Math.max(d,Math.abs(v[k]-w[k]));if(d<.012){x=y;break;}}if(x<0){x=W.length;L.push(x);W.push(w);}wid[i]=x;}
    for(let t=0;t<n/3;t++){const a=pid[t*3],b=pid[t*3+1],c=pid[t*3+2];if(a===b||b===c||a===c)continue;tri.push({p:[a,b,c],w:[wid[t*3],wid[t*3+1],wid[t*3+2]],part:pi,on:true,n:null,seen:q.cnt?q.cnt[t]:1});}});
  const nP=X.length/3,VT=Array.from({length:nP},()=>[]);const q=new Float64Array(nP*10);
  const nor=(a,b,c)=>{const ux=X[b*3]-X[a*3],uy=X[b*3+1]-X[a*3+1],uz=X[b*3+2]-X[a*3+2],vx=X[c*3]-X[a*3],vy=X[c*3+1]-X[a*3+1],vz=X[c*3+2]-X[a*3+2];const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,l=Math.hypot(x,y,z);return l<1e-13?null:[x/l,y/l,z/l,l/2];};
  const add=(i,a,b,c,d,w)=>{const o=i*10;q[o]+=w*a*a;q[o+1]+=w*a*b;q[o+2]+=w*a*c;q[o+3]+=w*a*d;q[o+4]+=w*b*b;q[o+5]+=w*b*c;q[o+6]+=w*b*d;q[o+7]+=w*c*c;q[o+8]+=w*c*d;q[o+9]+=w*d*d;};
  const E=new Map(),ek=(a,b)=>a<b?a*nP+b:b*nP+a;
  // pieces: whole ones smaller than eps go
  const uf=Int32Array.from({length:nP},(_,i)=>i),find=i=>{while(uf[i]!==i)i=uf[i]=uf[uf[i]];return i;};for(const t of tri){uf[find(t.p[0])]=find(t.p[1]);uf[find(t.p[2])]=find(t.p[1]);}
  const bb=new Map();for(let i=0;i<nP;i++){const r=find(i);let b=bb.get(r);if(!b)bb.set(r,b=[1e9,1e9,1e9,-1e9,-1e9,-1e9]);for(let k=0;k<3;k++){b[k]=Math.min(b[k],X[i*3+k]);b[k+3]=Math.max(b[k+3],X[i*3+k]);}}
  let alive=0;for(const t of tri){const b=bb.get(find(t.p[0])),d=[b[3]-b[0],b[4]-b[1],b[5]-b[2]].sort((x,y)=>y-x);const eq=eps/Math.sqrt(parts[t.part].w||1);if(d[0]<eq||(d[0]*d[1]<eq*eq*(o.small||1.6))){t.on=false;continue;}t.n=nor(...t.p);if(!t.n){t.on=false;continue;}t.n0=t.n;alive++;
    for(let k=0;k<3;k++){VT[t.p[k]].push(t);add(t.p[k],t.n[0],t.n[1],t.n[2],-(t.n[0]*X[t.p[k]*3]+t.n[1]*X[t.p[k]*3+1]+t.n[2]*X[t.p[k]*3+2]),parts[t.part].w||1);const e=ek(t.p[k],t.p[(k+1)%3]);let L=E.get(e);if(!L)E.set(e,L=[]);L.push([t,k]);}}
  const far=(a,b)=>{const x=W[a],y=W[b];let d=0;for(let k=3;k<9;k++)d+=Math.abs(Math.sqrt(x[k])-Math.sqrt(y[k]));for(let k=9;k<13;k++)d+=.5*Math.abs(x[k]-y[k]);return d;};
  for(const [e,L] of E){const one=L.length===1;if(!one&&L.length===2){const [t,k]=L[0],[s]=L[1];const at=(t,p)=>t.w[t.p.indexOf(p)],a=t.p[k],b=t.p[(k+1)%3];if(far(at(t,a),at(s,a))<.08&&far(at(t,b),at(s,b))<.08)continue;}
    for(const [t,k] of L){const a=t.p[k],b=t.p[(k+1)%3],ex=X[b*3]-X[a*3],ey=X[b*3+1]-X[a*3+1],ez=X[b*3+2]-X[a*3+2],n=t.n;let cx=ey*n[2]-ez*n[1],cy=ez*n[0]-ex*n[2],cz=ex*n[1]-ey*n[0];const l=Math.hypot(cx,cy,cz);if(l<1e-9)continue;cx/=l;cy/=l;cz/=l;const d=-(cx*X[a*3]+cy*X[a*3+1]+cz*X[a*3+2]);const w=(one?(o.edge||1.5):(o.seam||1))*(parts[t.part].w||1);add(a,cx,cy,cz,d,w);add(b,cx,cy,cz,d,w);}}
  const ev=(a,b,x,y,z)=>{const i=a*10,j=b*10,g=k=>q[i+k]+q[j+k];return Math.max(0,g(0)*x*x+2*g(1)*x*y+2*g(2)*x*z+2*g(3)*x+g(4)*y*y+2*g(5)*y*z+2*g(6)*y+g(7)*z*z+2*g(8)*z+g(9));};
  const st=new Int32Array(nP),dead=new Uint8Array(nP);let H=[];const push=e=>{let i=H.length;H.push(e);while(i){const p=(i-1)>>1;if(H[p][0]<=e[0])break;H[i]=H[p];i=p;}H[i]=e;},pop=()=>{const r=H[0],e=H.pop();if(H.length){let i=0;for(;;){let k=2*i+1;if(k>=H.length)break;if(k+1<H.length&&H[k+1][0]<H[k][0])k++;if(H[k][0]>=e[0])break;H[i]=H[k];i=k;}H[i]=e;}return r;};
  const cost=(u,v)=>ev(u,v,X[v*3],X[v*3+1],X[v*3+2])+1e-7*((X[u*3]-X[v*3])**2+(X[u*3+1]-X[v*3+1])**2+(X[u*3+2]-X[v*3+2])**2);
  const pe=(a,b)=>{push([cost(a,b),a,b,st[a],st[b]]);push([cost(b,a),b,a,st[b],st[a]]);};
  for(const [e] of E)pe(Math.floor(e/nP),e%nP);
  let worst=0;while(H.length&&alive>target){const [c,u,v,su,sv]=pop();if(dead[u]||dead[v]||st[u]!==su||st[v]!==sv)continue;if(c>eps*eps)break;
    let ok=true;const mv=[];for(const t of VT[u]){if(!t.on||t.p.includes(v))continue;const p=t.p.map(x=>x===u?v:x),n=nor(...p);if(!n||n[0]*t.n[0]+n[1]*t.n[1]+n[2]*t.n[2]<.25||n[0]*t.n0[0]+n[1]*t.n0[1]+n[2]*t.n0[2]<.45){ok=false;break;}mv.push([t,p,n]);}
    if(!ok)continue;worst=c;
    const wv=new Set();for(const t of VT[v])if(t.on)wv.add(t.w[t.p.indexOf(v)]);const map=new Map();
    for(const [t,p,n] of mv){const k=t.p.indexOf(u),wu=t.w[k];let w=map.get(wu);if(w===undefined){let bd=.12;w=wu;for(const x of wv){const A=W[x],B=W[wu],dn=A[0]*B[0]+A[1]*B[1]+A[2]*B[2];if(dn<.75)continue;const d=far(x,wu)+(1-dn)*.3;if(d<bd){bd=d;w=x;}}map.set(wu,w);wv.add(w);}t.w[k]=w;t.p=p;t.n=n;VT[v].push(t);}
    for(const t of VT[u])if(t.on&&t.p.includes(u)){t.on=false;alive--;}
    VT[u]=[];VT[v]=VT[v].filter(t=>t.on);for(let k=0;k<10;k++)q[v*10+k]+=q[u*10+k];dead[u]=1;st[v]++;const nb=new Set();for(const t of VT[v])for(const p of t.p)if(p!==v)nb.add(p);for(const p of nb)pe(v,p);}
  const out=parts.map(p=>({...p,P:[],N:[],C:[],E:[],S:[],U:[],cnt:null}));
  for(const t of tri)if(t.on){const r=out[t.part];for(let k=0;k<3;k++){const w=W[t.w[k]],x=t.p[k]*3,n=w[0]*t.n[0]+w[1]*t.n[1]+w[2]*t.n[2]<.6?t.n:w;r.P.push(X[x],X[x+1],X[x+2]);r.N.push(n[0],n[1],n[2]);r.C.push(w[3],w[4],w[5]);r.E.push(w[6],w[7],w[8]);r.S.push(w[9],w[10]);r.U.push(w[11],w[12]);}}
  out.worst=Math.sqrt(worst);return out;}
const prune=(parts,min)=>parts.map(q=>{const r={...q,P:[],N:[],C:[],E:[],S:[],U:[]},n=q.P.length/9;for(let t=0;t<n;t++)if(q.cnt[t]>=min){for(let i=t*9;i<t*9+9;i++){r.P.push(q.P[i]);r.N.push(q.N[i]);r.C.push(q.C[i]);r.E.push(q.E[i]);}for(let i=t*6;i<t*6+6;i++){r.S.push(q.S[i]);r.U.push(q.U[i]);}}r.cnt=null;return r;});
const tris=parts=>parts.reduce((a,q)=>a+q.P.length/9,0);

// (a picture keeps its corners, and stands as far off the door as the door may have moved)
const off=(L,d)=>L.map(q=>({...q,P:q.P.map((v,i)=>v+q.N[i]*d)}));
const kept=q=>q.k.startsWith("decal")||q.k==="cab";
function forms(L){
  // (the second is asked for by how long he is on the screen, so a motorcycle's is finer and a fire engine's coarser)
  let z=0;for(const q of L)for(let i=2;i<q.P.length;i+=3)z=Math.max(z,Math.abs(q.P[i]));const size=Math.max(.45,Math.min(1.5,2*z/4.7));
  dress(L);const pics=L.filter(kept),rest=L.filter(q=>!kept(q));seen(rest,.012);const all=prune(rest,3),out=[];
  let A=collapse(all,Math.min(.05,.06*size),0);seen(A,.012);A=prune(A,3);out.push(A.concat(off(pics,.025)));
  seen(A,.02);let B=collapse(prune(A,2),.12*size,0);seen(B,.02);B=prune(B,2);out.push(B.concat(off(pics,.06)));return out.map(F=>F.filter(q=>q.P.length));
}
// ---------------------------------------------------------------- the file: corners as city/carinstances.js keeps them (16 bytes), then the triangles
let words=[],tri16=[],nW=0,nI=0,end=0;const PACK=[],SAME=new Map();
// (what has been laid out since the last: packed by itself, so that the game opens only what it draws. The same twice is there once)
function chunk(){const W=new Uint32Array(words.flat()),I=new Uint16Array(tri16.flat()),raw=Buffer.concat([Buffer.from(W.buffer),Buffer.from(I.buffer)]),id=createHash("sha1").update(raw).digest("hex"),n=nW;corners+=nW;words=[];tri16=[];nW=nI=0;if(SAME.has(id))return SAME.get(id);const z=zlib.gzipSync(raw,{level:9}),r=[end,z.length,n];PACK.push(z);end+=z.length;SAME.set(id,r);return r;}
let corners=0;
const half=THREE.DataUtils.toHalfFloat,byte=v=>v<=0?0:v>=1?255:(v*255+.5)|0,glow=v=>byte(Math.sqrt(Math.max(0,v)/4));
function piece(q,pic,own){
  let R=1e-6,hue=1;for(const v of q.P)R=Math.max(R,Math.abs(v));for(const v of q.C)hue=Math.max(hue,v);const scale=R/8191,at=new Map(),W=[],I=[];
  for(let i=0,n=q.P.length/3;i<n;i++){const p=[0,1,2].map(c=>Math.round(q.P[i*3+c]/scale)+8191);let [a,b,c]=q.N.slice(i*3,i*3+3);const l=Math.abs(a)+Math.abs(b)+Math.abs(c)||1;a/=l;b/=l;if(c<0){const o=a;a=(1-Math.abs(b))*(o>=0?1:-1);b=(1-Math.abs(o))*(b>=0?1:-1);}
    const ro=own?Math.max(1,byte(q.S[i*2])):0,me=own?byte(q.S[i*2+1]):0,w=[(p[0]|p[1]<<14|(p[2]&15)<<28)>>>0,(p[2]>>4|Math.round((a+1)*1023.5)<<10|Math.round((b+1)*1023.5)<<21)>>>0,
      (byte(q.C[i*3]/hue)|byte(q.C[i*3+1]/hue)<<8|byte(q.C[i*3+2]/hue)<<16|(pic?0:ro<<24))>>>0,(pic?half(q.U[i*2])|half(q.U[i*2+1])<<16:glow(q.E[i*3])|glow(q.E[i*3+1])<<8|glow(q.E[i*3+2])<<16|me<<24)>>>0],k=w.join();
    let j=at.get(k);if(j===undefined){j=W.length/4;at.set(k,j);W.push(...w);}I.push(j);}
  const r=[nW,W.length/4,nI,I.length,+scale.toPrecision(8),r2(hue)];words.push(W);tri16.push(I);nW+=W.length/4;nI+=I.length;return r;
}
const only=process.argv[2],H={cars:{},people:{}},E=C.cityEcon,EK=C.emergencyKit,NAMES=[...new Map(E.CARS.concat(E.SPECIAL_VEHICLES,Object.values(EK.models).flat(),[C.frontier.COACH,{name:"Armored Cash Truck",s:1.22,color:0x3a3f45,body:"van",detailStyle:"armored"}]).filter(m=>m&&m.name&&m.body!=="boat").map(m=>[m.name,m])).entries(),["",null]];
let tot=[0,0];const by=new Map();
for(const [name,m] of NAMES){if(only&&!name.includes(only))continue;const t0=performance.now(),g=C.cityBuildAmbientCarVisual(m,0x808080),L=soup(g),n0=tris(L);if(n0<3000){console.log("("+name+": "+n0+" triangles, no body here)");continue;}
  const F=forms(L),S=C.carSeats.of({group:g,model:m});
  const car={r:+Math.sqrt(L.reduce((a,q)=>{for(let i=0;i<q.P.length;i+=3)a=Math.max(a,q.P[i]**2+q.P[i+1]**2+q.P[i+2]**2);return a;},0)).toFixed(2),f:F.map(P=>{const p=P.map(q=>Object.assign({k:q.k.replace(/[ \d.].*$/,"")},q.p&&{p:q.p},q.h!=null&&{h:q.h},q.d&&{d:q.d},q.e!=null&&{e:q.e},q.rider&&{r:1},{a:piece(q,/^(cabin|decal|cab)/.test(q.k),/^gloss/.test(q.k))}));return[...chunk(),p];}),
    s:S?S.seats.map(q=>[q.id,q.isDriver?1:0,q.side,q.row,r2(q.x),r2(q.cushionY),r2(q.z),r2(q.eye?q.eye.y:q.cushionY+.8),r2(q.roofY||q.cushionY+1)]):[]};
  H.cars[name]=car;F.forEach((P,i)=>tot[i]+=tris(P));
  console.log((name||"(none)").padEnd(24),String(n0).padStart(6),F.map(P=>String(tris(P)).padStart(5)+" in "+P.length).join(" | "),(performance.now()-t0|0)+"ms",only?F.map(P=>P.map(q=>q.k+":"+q.P.length/9).join(" ")).join("\n   "):"");
}
// ---------------------------------------------------------------- who sits in them: every one the seats can ask for
if(C.cityOccGeo&&!only){
  const roles=[[null,24],["police",8],["swat",8],["fire",8],["ambulance",8],["armored",8],["crew",8],["taxi",8,1],["trucker",8,1]];let n=0,t=0;
  for(const [role,most,hint] of roles)for(let v=0;v<most;v++)for(const [drv,side] of [[true,1],[false,1],[false,-1]]){
    const key=C.cityOccGeo(v,hint?null:role,drv,side,hint?role:null,true);if(typeof key==="string"&&H.people[key])continue;
    const G=C.cityOccGeo(v,hint?null:role,drv,side,hint?role:null);if(!G||typeof key!=="string")continue;
    const A=G.attributes,ix=G.index,q={k:"man",P:[],N:[],C:[],E:[],S:[],U:[]};for(let i=0,c=ix?ix.count:A.position.count;i<c;i++){const j=ix?ix.getX(i):i;q.P.push(A.position.getX(j),A.position.getY(j),A.position.getZ(j));q.N.push(A.normal.getX(j),A.normal.getY(j),A.normal.getZ(j));q.C.push(A.color.getX(j),A.color.getY(j),A.color.getZ(j));q.E.push(0,0,0);q.S.push(1,0);q.U.push(0,0);}
    seen([q],.012);let R=collapse(prune([q],3),.05,0);seen(R,.012);R=prune(R,3);{const a=piece(R[0],false,false);H.people[key]=[...chunk(),a,r2(G._occEyeY||.83),r2(G._occCrownY||.96)];}n++;t+=tris(R);}
  console.log(n+" people, "+Math.round(t/n)+" triangles each");
}
if(!only){
  const j=Buffer.from(JSON.stringify(H)),h=Buffer.alloc(4);h.writeUInt32LE(j.length);fs.mkdirSync(R+"assets/cars",{recursive:true});fs.writeFileSync(R+"assets/cars/forms.bin",Buffer.concat([h,j,...PACK]));
  console.log(Object.keys(H.cars).length+" cars, "+tot.map(v=>Math.round(v/Object.keys(H.cars).length)).join(" and ")+" triangles, "+corners+" corners, "+(fs.statSync(R+"assets/cars/forms.bin").size/1e6).toFixed(2)+" MB");
}

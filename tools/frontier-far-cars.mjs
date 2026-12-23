// tools/frontier-far-cars.mjs: writes src/frontier/far_car_shapes.js, the far forms of parked cars (src/frontier/far_forms.js).
//
// Past the ring where a phone builds a car's body (sixty metres) a parked car was not there at all. Its far form is the same car
// in two hundred triangles: the roof line, the belt line under its glass, its widths and its wheels measured off the real body
// (city/playercars.js, built here in Node, no page), in centimetres. Run it again after changing a car's body:
//     node tools/frontier-far-cars.mjs
import fs from "node:fs";import vm from "node:vm";import{fileURLToPath}from"node:url";const R=fileURLToPath(new URL("../",import.meta.url));const page=fs.readFileSync(R+"index.html","utf8");
globalThis.window=globalThis;globalThis.self=globalThis;globalThis.addEventListener=()=>{};
const canvas=()=>({width:64,height:64,style:{},addEventListener(){},toDataURL:()=>"",getContext:()=>new Proxy({},{set:()=>true,get:(t,k)=>k==="createImageData"||k==="getImageData"?(a,b,c,d)=>{const w=c||a,h=d||b;return{data:new Uint8ClampedArray(4*w*h),width:w,height:h};}:k==="measureText"?()=>({width:10}):/^create/.test(String(k))?()=>({addColorStop(){}}):()=>{}})});
globalThis.document={createElement:canvas,createElementNS:canvas,addEventListener(){},body:{appendChild(){}},head:{appendChild(){}},getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[]};
globalThis.location={search:"?mode=city",href:"http://x/"};globalThis.localStorage={getItem:()=>null,setItem(){}};
const load=f=>{try{vm.runInThisContext(fs.readFileSync(R+f,"utf8"),{filename:f});return 1;}catch(e){console.log("("+f+": "+String(e.stack).split("\n").slice(0,3).join(" ").slice(0,200)+")");}};load("src/vendor/three.r187.js");
const C=globalThis.CBZ={game:{mode:"city",state:"playing"},CITY:{},CONFIG:{},colliders:[],deviceClass:"desktop",keepTextures:true,scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),player:{pos:new THREE.Vector3()},onUpdate(){},onAlways(){},onUpdateSorted(){},onThirdDriving(){},afterBoot(){},clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),rng:()=>.5,rand:()=>.5};
C.cmat=C.mat=C.lambert=c=>new THREE.MeshLambertMaterial({color:typeof c==="number"?c:0xffffff});
const listed=[...new Set([...page.matchAll(/<script src="(src\/[^"?]+)/g)].map(m=>m[1]))],want=/src\/(core\/seed|city\/(economy|carparts|carbody|carkanzler|carvista|carfuria|carsaetta|carlido|carobelisk|carmassiv|carwheels|carfittings|carplates|carseats|playercars|emergencykit))\.js$/;for(const f of listed)if(want.test(f))load(f);

C.frontier={};load("src/frontier/coach_body.js");                                      // (the coach is Frontier's own body)
const E=C.cityEcon,EK=C.emergencyKit,OUT={};const models=E.CARS.concat(EK&&EK.models?Object.values(EK.models).flat().filter(m=>m&&m.name):[],[C.frontier.COACH].filter(Boolean));
const cls=(m,g)=>{if(m._bodyPaint)return 1;let c=m.color||{r:0,g:0,b:0};if(m.vertexColors&&g.attributes.color){const q=g.attributes.color;let r=0,s=0,b=0;for(let i=0;i<q.count;i+=7){r+=q.getX(i);s+=q.getY(i);b+=q.getZ(i);}const n=Math.ceil(q.count/7);c={r:c.r*r/n,g:c.g*s/n,b:c.b*b/n};}const hi=Math.max(c.r,c.g,c.b),lo=Math.min(c.r,c.g,c.b);if(m.type==="MeshPhysicalMaterial"&&m.transparent||m.transparent||m.color&&m.color.getHexString()==="1c3346")return 2;if(c.r>.35&&c.g<.3&&c.b<.35)return 4;if(lo>.6)return 3;return hi<.35?2:5;};
const CELL=.04;
function shape(model){
  const st=C.cityInferCarStyle(model),v=C.cityBuildPlayerCarVisual(st,0x808080,null,model);v.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(v),A=new THREE.Vector3(),B=new THREE.Vector3(),D=new THREE.Vector3(),z0=box.min.z,z1=box.max.z,nz=Math.ceil((z1-z0)/CELL)+1,ny=Math.ceil(box.max.y/CELL)+1,W=Math.max(-box.min.x,box.max.x),nx=Math.ceil(2*W/CELL)+1;
  const side={d:new Float32Array(nz*ny).fill(-9),c:new Uint8Array(nz*ny)},top={d:new Float32Array(nz*nx).fill(-9),c:new Uint8Array(nz*nx)},front={d:new Float32Array(nx*ny).fill(-9),c:new Uint8Array(nx*ny)},rear={d:new Float32Array(nx*ny).fill(-9),c:new Uint8Array(nx*ny)};
  const ras=(R,w,h,a,b,c,dep,k)=>{const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0]))),y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1]))),ar=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);if(Math.abs(ar)<1e-9)return;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const u=((b[0]-x)*(c[1]-y)-(c[0]-x)*(b[1]-y))/ar,q=((c[0]-x)*(a[1]-y)-(a[0]-x)*(c[1]-y))/ar,t=1-u-q;if(u<-.001||q<-.001||t<-.001)continue;const d=u*dep[0]+q*dep[1]+t*dep[2],i=y*w+x;if(d>R.d[i]){R.d[i]=d;R.c[i]=k;}}};
  const wheel=[];
  v.traverse(o=>{if(!o.isMesh||o.visible===false)return;const g=o.geometry,p=g.attributes.position,ix=g.index,n=ix?ix.count:p.count,k=cls(o.material,g);
    for(let i=0;i<n;i+=3){const f=(j,q)=>q.fromBufferAttribute(p,ix?ix.getX(j):j).applyMatrix4(o.matrixWorld);f(i,A);f(i+1,B);f(i+2,D);const Z=q=>(q.z-z0)/CELL,Y=q=>q.y/CELL,X=q=>(q.x+W)/CELL;
      ras(side,nz,ny,[Z(A),Y(A)],[Z(B),Y(B)],[Z(D),Y(D)],[A.x,B.x,D.x],k);ras(top,nz,nx,[Z(A),X(A)],[Z(B),X(B)],[Z(D),X(D)],[A.y,B.y,D.y],k);ras(front,nx,ny,[X(A),Y(A)],[X(B),Y(B)],[X(D),Y(D)],[A.z,B.z,D.z],k);ras(rear,nx,ny,[X(A),Y(A)],[X(B),Y(B)],[X(D),Y(D)],[-A.z,-B.z,-D.z],k);}});
  return{v,box,z0,z1,nz,ny,nx,W,side,top,front,rear,CELL};
}

const cm=v=>Math.round(v*100),out={},seen=new Map();
for(const m of models){
  if(out[m.name])continue;let s;try{s=shape(m);}catch(e){console.warn("("+m.name+": "+String(e).slice(0,90)+")");continue;}
  const {side,top,nz,ny,nx,W,z0}=s,mid=Math.round(W/CELL),S=(z,y)=>side.c[y*nz+z],T=(z,x)=>top.c[x*nz+z],col=[];
  for(let z=0;z<nz;z++){
    let yt=-1;for(let x=mid-5;x<=mid+5;x++)yt=Math.max(yt,top.d[x*nz+z]);let lo=-1,hi=-1;for(let y=0;y<ny;y++)if(S(z,y)){if(lo<0)lo=y;hi=y;}
    if(yt<0){col.push(null);continue;}
    // the glass over the belt: the longest dark run in the upper half, seen from the side
    let b0=-1,b1=-1;for(let y=Math.round(.44*box(s)/CELL),r=-1;y<=hi+1;y++){if(y<=hi&&S(z,y)===2){if(r<0)r=y;}else if(r>=0){if(y-r>b1-b0){b0=r;b1=y;}r=-1;}}
    let wl=0,wr=0;for(let x=0;x<nx;x++)if(T(z,x)){const q=Math.abs(x*CELL-W);if(top.d[x*nz+z]>.35)wl=Math.max(wl,q);if(top.d[x*nz+z]>yt-.10)wr=Math.max(wr,q);}
    col.push({z:z0+z*CELL,yt,yb:b1-b0>2?b0*CELL:yt,wl,wr,lo:lo*CELL});
  }
  const C1=col.filter(Boolean);
  // (mirrors stand out: a width is the middle of its neighbours')
  const med=(k,n)=>C1.map((c,i)=>C1.slice(Math.max(0,i-n),i+n+1).map(q=>q[k]).sort((a,b)=>a-b)[Math.min(i,n)]);const wl=med("wl",9),wr=med("wr",3);C1.forEach((c,i)=>{c.wl=wl[i]||c.wl;c.wr=Math.min(wr[i]||c.wr,c.wl);});
  // few stations: where the roof line or the belt line bends
  const keep=new Set([0,C1.length-1]);(function cut(a,b){let w=0,k=-1;for(let i=a+1;i<b;i++){const t=(C1[i].z-C1[a].z)/(C1[b].z-C1[a].z);for(const q of ["yt","yb","wr"]){const e=Math.abs(C1[i][q]-C1[a][q]-(C1[b][q]-C1[a][q])*t)*(q==="wr"?.6:1);if(e>w){w=e;k=i;}}}if(w>.055&&keep.size<16){keep.add(k);cut(a,k);cut(k,b);}})(0,C1.length-1);
  const st=[...keep].sort((a,b)=>a-b).map(i=>C1[i]),face=[];
  for(let i=1;i<st.length;i++){
    const a=Math.round((st[i-1].z-z0)/CELL),b=Math.round((st[i].z-z0)/CELL),vote=(f)=>{const n=[0,0,0,0,0,0];for(let z=a;z<=b;z++)f(z,n);let k=1;for(let q=1;q<6;q++)if(n[q]>n[k])k=q;return k;};
    const up=vote((z,n)=>{const t=(z-a)/Math.max(1,b-a),yb=st[i-1].yb+(st[i].yb-st[i-1].yb)*t,yt=st[i-1].yt+(st[i].yt-st[i-1].yt)*t;for(let y=Math.round(yb/CELL)+1;y<yt/CELL-1;y++)n[S(z,y)||0]++;}),tp=vote((z,n)=>{for(let x=mid-9;x<=mid+9;x++)n[T(z,x)]++;});
    face.push(up===2?2:1,tp===2?2:1);
  }
  // the wheels: where it touches the ground
  const run=[];for(let z=0,r=-1;z<=nz;z++){const on=z<nz&&S(z,1);if(on){if(r<0)r=z;}else if(r>=0){run.push([(r+z-1)/2]);r=-1;}}
  const mids=run.map(q=>q[0]),wheels=mids.length>=2?[mids[0],mids[mids.length-1]]:[nz*.2,nz*.8],wh=wheels.map(z=>{const k=Math.round(z);let t=0;for(let y=1;y<ny;y++){const c=S(k,y);if(c===1)break;t=y;}return[cm(z0+z*CELL),cm(Math.max(.28,Math.min(.52,t*CELL/2)))];});
  const low=st.map(c=>c.lo).sort((a,b)=>a-b)[st.length>>1],lowY=C1.filter(c=>Math.abs(c.z)<.6).map(c=>c.lo).sort((a,b)=>a-b)[0]||.28;
  const row=[cm(lowY),wh.flat(),st.map(c=>[cm(c.z),cm(c.yb),cm(c.yt),cm(c.wl),cm(c.wr)]).flat(),face.join("")],key=JSON.stringify(row);
  out[m.name]=seen.has(key)?seen.get(key):row;if(!seen.has(key))seen.set(key,m.name);
}
function box(s){return s.box.max.y;}
fs.writeFileSync(R+"src/frontier/far_car_shapes.js","/* Written by tools/frontier-far-cars.mjs, which says what it is. */\n(function(C){if(C)C.farCarShapes="+JSON.stringify(out)+";})(window.CBZ);\n");
console.log(Object.keys(out).length+" cars, "+seen.size+" shapes, "+fs.statSync(R+"src/frontier/far_car_shapes.js").size+" bytes");

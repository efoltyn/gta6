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
const C=globalThis.CBZ={game:{mode:"city",state:"playing"},CITY:{},CONFIG:{},colliders:[],deviceClass:"phone",isMobileDevice:true,keepTextures:true,scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),player:{pos:new THREE.Vector3()},onUpdate(){},onAlways(){},onUpdateSorted(){},onThirdDriving(){},afterBoot(){},clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),rng:()=>.5,rand:()=>.5};
C.cmat=C.mat=C.lambert=c=>new THREE.MeshLambertMaterial({color:typeof c==="number"?c:0xffffff});
const listed=[...new Set([...page.matchAll(/<script src="(src\/[^"?]+)/g)].map(m=>m[1]))],want=/src\/(core\/seed|city\/(economy|carparts|carbody|carbench|carkanzler|carvista|carfuria|carsaetta|carlido|carobelisk|carmassiv|carspinnaker|carschwinge|carmenhir|caratelier|carcouronne|carartiglio|carhalcyon|carmaratona|carmeridian|carwheels|carfittings|carplates|carseats|fueltanker|armored|playercars|machinekit|motorbikes|emergencykit))\.js$/;for(const f of listed)if(want.test(f))load(f);

C.frontier={};load("src/frontier/coach_body.js");                                      // (the coach is Frontier's own body)
const E=C.cityEcon,EK=C.emergencyKit,OUT={};const models=E.CARS.concat(EK&&EK.models?Object.values(EK.models).flat().filter(m=>m&&m.name):[],[C.frontier.COACH].filter(Boolean),
  // what is no street car: the two bikes, the cash truck, what stands in the yards; and, under no name, what one ordered without a model is
  E.SPECIAL_VEHICLES.filter(m=>m.body==="motorcycle"),[{name:"Armored Cash Truck",s:1.22,color:0x3a3f45,body:"van",detailStyle:"armored",long:13},{name:"Bison Longhauler",body:"semi",detailStyle:"semi",s:1,long:13},{name:"Fuel Tanker",body:"truck",detailStyle:"tanker",long:16},{name:""}]);
// (the army's lorry is a unit's body: city/baselorry.js, city/presjunta.js)
for(const f of [...fs.readdirSync(R+"src/units/kit").filter(f=>f.endsWith(".js")).map(f=>"src/units/kit/"+f)])load(f);load("src/units/unitkit.js");load("src/units/vehicles/fmtv.js");
const unit=id=>()=>{const d=C.unitKit&&C.unitKit.get(id);return d.build({THREE,mat:C.cmat,rng:()=>.5,seed:1,id,ground:"city",side:"blue",team:"blue",nation:"usa",flagId:"usa",flag:null,color:0x4a5238}).group;};
models.push({name:"Army Lorry",make:unit("fmtv"),olive:true,cab:[143,[143,206,290,118,112,326,206,290,118,112,336,200,202,118,112,346,198,198,118,112],"11211211"]});
let OLIVE=false;const cls=(m,g)=>{if(m._bodyPaint)return 1;if(OLIVE&&m.color){const c=m.color;if(c.g>c.r*1.02&&c.g>c.b*1.15||m.vertexColors)return 1;}let c=m.color||{r:0,g:0,b:0};if(m.vertexColors&&g.attributes.color){const q=g.attributes.color;let r=0,s=0,b=0;for(let i=0;i<q.count;i+=7){r+=q.getX(i);s+=q.getY(i);b+=q.getZ(i);}const n=Math.ceil(q.count/7);c={r:c.r*r/n,g:c.g*s/n,b:c.b*b/n};}const hi=Math.max(c.r,c.g,c.b),lo=Math.min(c.r,c.g,c.b);if(m.type==="MeshPhysicalMaterial"&&m.transparent||m.transparent||m.color&&m.color.getHexString()==="1c3346")return 2;if(c.r>.35&&c.g<.3&&c.b<.35)return 4;if(lo>.6)return 3;return hi<.35?2:5;};
const CELL=.04;
function shape(model,only){OLIVE=!!model.olive;
  const v=model.make?model.make():C.cityBuildPlayerCarVisual(C.cityInferCarStyle(model),0x808080,null,model);v.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(v),A=new THREE.Vector3(),B=new THREE.Vector3(),D=new THREE.Vector3(),z0=box.min.z,z1=box.max.z,nz=Math.ceil((z1-z0)/CELL)+1,ny=Math.ceil(box.max.y/CELL)+1,W=Math.max(-box.min.x,box.max.x),nx=Math.ceil(2*W/CELL)+1;
  const side={d:new Float32Array(nz*ny).fill(-9),c:new Uint8Array(nz*ny)},top={d:new Float32Array(nz*nx).fill(-9),c:new Uint8Array(nz*nx)},front={d:new Float32Array(nx*ny).fill(-9),c:new Uint8Array(nx*ny)},rear={d:new Float32Array(nx*ny).fill(-9),c:new Uint8Array(nx*ny)};
  const ras=(R,w,h,a,b,c,dep,k)=>{const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0]))),y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1]))),ar=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);if(Math.abs(ar)<1e-9)return;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const u=((b[0]-x)*(c[1]-y)-(c[0]-x)*(b[1]-y))/ar,q=((c[0]-x)*(a[1]-y)-(a[0]-x)*(c[1]-y))/ar,t=1-u-q;if(u<-.001||q<-.001||t<-.001)continue;const d=u*dep[0]+q*dep[1]+t*dep[2],i=y*w+x;if(d>R.d[i]){R.d[i]=d;R.c[i]=k;}}};
  const wheel=[];
  v.traverse(o=>{if(!o.isMesh||o.visible===false||only&&!only(o))return;const g=o.geometry,p=g.attributes.position,ix=g.index,n=ix?ix.count:p.count,k=cls(o.material,g);
    for(let i=0;i<n;i+=3){const f=(j,q)=>q.fromBufferAttribute(p,ix?ix.getX(j):j).applyMatrix4(o.matrixWorld);f(i,A);f(i+1,B);f(i+2,D);const Z=q=>(q.z-z0)/CELL,Y=q=>q.y/CELL,X=q=>(q.x+W)/CELL;
      ras(side,nz,ny,[Z(A),Y(A)],[Z(B),Y(B)],[Z(D),Y(D)],[A.x,B.x,D.x],k);ras(top,nz,nx,[Z(A),X(A)],[Z(B),X(B)],[Z(D),X(D)],[A.y,B.y,D.y],k);ras(front,nx,ny,[X(A),Y(A)],[X(B),Y(B)],[X(D),Y(D)],[A.z,B.z,D.z],k);ras(rear,nx,ny,[X(A),Y(A)],[X(B),Y(B)],[X(D),Y(D)],[-A.z,-B.z,-D.z],k);}});
  return{v,box,z0,z1,nz,ny,nx,W,side,top,front,rear,CELL};
}

const cm=v=>Math.round(v*100),out={},seen=new Map();
// A BIKE is no box on wheels: what is under each point of its back is open to the road. So its stations carry the lower edge of
// what is there (without the wheels) where a car's carry its belt, the rider on it is a second row of them, and the last
// number says so (far_forms.js: no sill, no box front, its two wheels on the middle line)
const up=(o,f)=>{for(;o;o=o.parent)if(f(o))return true;return false;},rider=o=>up(o,q=>q.name==="moto_rider"),tyre=o=>up(o,q=>q.userData&&(q.userData.playerWheel||q.userData.isWheel)||/wheel/i.test(q.name||""));
function thin(m,only,sm){
  const {side,top,nz,ny,nx,W,z0}=shape(m,only),L=[];
  for(let z=0;z<nz;z++){let lo=-1,hi=-1,w=0,t=0,n1=0,n2=0;for(let y=0;y<ny;y++)if(side.c[y*nz+z]){if(lo<0)lo=y;hi=y;side.c[y*nz+z]===1?n1++:n2++;}if(lo<0)continue;
    for(let x=0;x<nx;x++)if(top.c[x*nz+z]){const q=Math.abs(x*CELL-W);w=Math.max(w,q);if(top.d[x*nz+z]>hi*CELL-.12)t=Math.max(t,q);}L.push({z:z0+z*CELL,lo:lo*CELL,hi:(hi+1)*CELL,w,t:Math.min(t,w),p:n1>=n2*.6?1:2});}
  const keep=new Set([0,L.length-1]);(function cut(a,b){let w=0,k=-1;for(let i=a+1;i<b;i++){const t=(i-a)/(b-a);for(const q of ["lo","hi"]){const e=Math.abs(L[i][q]-L[a][q]-(L[b][q]-L[a][q])*t);if(e>w){w=e;k=i;}}}if(w>.05&&keep.size<sm){keep.add(k);cut(a,k);cut(k,b);}})(0,L.length-1);
  const at=[...keep].sort((a,b)=>a-b),st=at.map(i=>L[i]),wide=i=>L.slice(Math.max(0,i-2),i+3).map(q=>q.w).sort((a,b)=>a-b)[1]||L[i].w;
  return[st.map((c,i)=>[cm(c.z),cm(c.lo),cm(c.hi),Math.max(3,Math.min(26,cm(wide(at[i])))),Math.max(3,cm(c.t))]).flat(),st.slice(1).map((c,i)=>{let n=0,k=0;for(let j=at[i];j<=at[i+1];j++){k++;if(L[j].p===1)n++;}return n*2>=k?"11":"22";}).join("")];
}
for(const m of models){
  if(m.body==="motorcycle"&&!out[m.name]){
    const a=thin(m,o=>!rider(o)&&!tyre(o),11),b=thin(m,rider,8),row=[0,[-71,33,71,33],a[0],a[1],b[0]],key=JSON.stringify(row);out[m.name]=seen.has(key)?seen.get(key):row;if(!seen.has(key))seen.set(key,m.name);continue;}
  if(out[m.name])continue;let s;try{s=shape(m);}catch(e){console.warn("("+m.name+": "+String(e).slice(0,90)+")");continue;}
  const {side,top,nz,ny,nx,W,z0}=s,mid=Math.round(W/CELL),S=(z,y)=>side.c[y*nz+z],T=(z,x)=>top.c[x*nz+z],col=[];
  for(let z=0;z<nz;z++){
    let yt=-1;for(let x=mid-5;x<=mid+5;x++)yt=Math.max(yt,top.d[x*nz+z]);
    // (a lamp or a hatch on a lorry's roof is not its roof line)
    if(m.long){const q=[];for(let x=mid-14;x<=mid+14;x++)q.push(top.d[x*nz+z]);yt=q.sort((a,b)=>a-b)[14];}
    let lo=-1,hi=-1;for(let y=0;y<ny;y++)if(S(z,y)){if(lo<0)lo=y;hi=y;}
    if(yt<0){col.push(null);continue;}
    // the glass over the belt: the longest dark run in the upper half, seen from the side
    let b0=-1,b1=-1;for(let y=Math.round(.44*box(s)/CELL),r=-1;y<=hi+1;y++){if(y<=hi&&S(z,y)===2){if(r<0)r=y;}else if(r>=0){if(y-r>b1-b0){b0=r;b1=y;}r=-1;}}
    let wl=0,wr=0;for(let x=0;x<nx;x++)if(T(z,x)){const q=Math.abs(x*CELL-W);if(top.d[x*nz+z]>.35)wl=Math.max(wl,q);if(top.d[x*nz+z]>yt-.10)wr=Math.max(wr,q);}
    col.push({z:z0+z*CELL,yt,yb:b1-b0>2?b0*CELL:yt,wl,wr,lo:lo*CELL});
  }
  const C1=col.filter(Boolean);
  // (mirrors stand out: a width is the middle of its neighbours')
  const med=(k,n)=>C1.map((c,i)=>C1.slice(Math.max(0,i-n),i+n+1).map(q=>q[k]).sort((a,b)=>a-b)[Math.min(i,n)]);const wl=med("wl",9),wr=med("wr",3);C1.forEach((c,i)=>{c.wl=wl[i]||c.wl;c.wr=Math.min(wr[i]||c.wr,c.wl);});
  // Anchor the bonnet before simplifying. The dark cowl, a scoop or a grille can win
  // the material vote for the entire hood if they share a span with it. The side's
  // dark run there is a wheel or a vent, never a window.
  const hood=!m.make&&C.carBody.hoods.get(C.cityInferCarStyle(m))?.cut.front;
  const keep=new Set([0,C1.length-1]);
  if(hood){
    const a=C1.findIndex(c=>c.z>=hood.z0)-1,b=C1.findIndex(c=>c.z>=hood.z1);
    if(a>=0)keep.add(a);
    if(b>0)keep.add(b);
    for(const c of C1)if(c.z>=hood.z0-CELL&&c.z<=hood.z1+CELL)c.yb=c.yt;
    // Preserve a curved bonnet. The wing, scoops and ducts of a very low car
    // can otherwise consume all the remaining stations before this bend.
    if(a>=0&&b>a){
      let bend=.045,key=-1;
      for(let i=a+1;i<b;i++){
        const t=(C1[i].z-C1[a].z)/(C1[b].z-C1[a].z);
        const e=Math.abs(C1[i].yt-C1[a].yt-(C1[b].yt-C1[a].yt)*t);
        if(e>bend){bend=e;key=i;}
      }
      if(key>0)keep.add(key);
    }
  }
  // Spend the same station budget on the worst remaining bend anywhere along the car.
  // Recursing tail first could use all sixteen before it reached the windscreen.
  const keys=m.long?["yt","yb"]:["yt","yb","wr"];
  for(const ix=[...keep].sort((a,b)=>a-b);ix.length<(m.long||16);){
    let w=m.long?.05:.055,k=-1;
    for(let j=1;j<ix.length;j++){
      const a=ix[j-1],b=ix[j];
      for(let i=a+1;i<b;i++){
        const t=(C1[i].z-C1[a].z)/(C1[b].z-C1[a].z);
        for(const q of keys){
          const e=Math.abs(C1[i][q]-C1[a][q]-(C1[b][q]-C1[a][q])*t)*(q==="wr"?.6:1);
          if(e>w){w=e;k=i;}
        }
      }
    }
    if(k<0)break;keep.add(k);ix.push(k);ix.sort((a,b)=>a-b);
  }
  const st=[...keep].sort((a,b)=>a-b).map(i=>C1[i]),face=[];
  for(let i=1;i<st.length;i++){
    const a=Math.round((st[i-1].z-z0)/CELL),b=Math.round((st[i].z-z0)/CELL),vote=(f)=>{const n=[0,0,0,0,0,0];for(let z=a;z<=b;z++)f(z,n);let k=1;for(let q=1;q<6;q++)if(n[q]>n[k])k=q;return k;};
    const up=vote((z,n)=>{const t=(z-a)/Math.max(1,b-a),yb=st[i-1].yb+(st[i].yb-st[i-1].yb)*t,yt=st[i-1].yt+(st[i].yt-st[i-1].yt)*t;for(let y=Math.round(yb/CELL)+1;y<yt/CELL-1;y++)n[S(z,y)||0]++;}),tp=vote((z,n)=>{for(let x=mid-9;x<=mid+9;x++)n[T(z,x)]++;});
    const paint=hood&&st[i].z>hood.z0&&st[i-1].z<hood.z1;
    face.push(up===2?2:1,tp===2&&!paint?2:1);
  }
  // the wheels: where it touches the ground
  const run=[];for(let z=0,r=-1;z<=nz;z++){const on=z<nz&&S(z,1);if(on){if(r<0)r=z;}else if(r>=0){run.push([(r+z-1)/2]);r=-1;}}
  const mids=run.map(q=>q[0]),wheels=mids.length>=2?[mids[0],mids[mids.length-1]]:[nz*.2,nz*.8],wh=wheels.map(z=>{const k=Math.round(z);let t=0;for(let y=1;y<ny;y++){const c=S(k,y);if(c===1)break;t=y;}return[cm(z0+z*CELL),cm(Math.max(.28,Math.min(.52,t*CELL/2)))];});
  const low=st.map(c=>c.lo).sort((a,b)=>a-b)[st.length>>1],lowY=C1.filter(c=>Math.abs(c.z)<.6).map(c=>c.lo).sort((a,b)=>a-b)[0]||.28;
  const row=[cm(lowY),wh.flat(),st.map(c=>[cm(c.z),cm(c.yb),cm(c.yt),cm(c.wl),cm(c.wr)]).flat(),face.join("")];
  // (a gun stands on the roof of its cab and hides the roof line: the cab is written down)
  if(m.cab){const n=st.findIndex(c=>cm(c.z)>=m.cab[0]);row[2]=row[2].slice(0,n*5).concat(m.cab[1]);row[3]=row[3].slice(0,(n-1)*2)+m.cab[2];}
  const key=JSON.stringify(row);
  out[m.name]=seen.has(key)?seen.get(key):row;if(!seen.has(key))seen.set(key,m.name);
}
function box(s){return s.box.max.y;}
// where the windscreen is, for the price card behind it (src/city/dealership.js): rays dropped onto the centre line of each street body
// find the fall from the roof's front edge. style: [y, z, how far it leans back]
const GLASS={},RC=new THREE.Raycaster(),_o=new THREE.Vector3(),_d=new THREE.Vector3(0,-1,0);
for(const m of E.CARS){
    const style=C.cityInferCarStyle(m);if(GLASS[style])continue;const v=C.cityBuildPlayerCarVisual(style,m.color);let out=null;
      v.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(v);
      const len = bb.max.z - bb.min.z, top = bb.max.y;
      // the skin height along the centreline, nose to tail
      const N = 40, prof = [];
      for (let i = 0; i <= N; i++) {
        const z = bb.min.z + len * i / N;
        _o.set(0, top + 1, z); RC.set(_o, _d); RC.far = top + 2 - bb.min.y;
        const hit = RC.intersectObject(v, true);
        prof.push({ z: z, y: hit.length ? hit[0].point.y : bb.min.y });
      }
      // the roof is everything within a hand of the top; the windscreen is the
      // fall from its front edge (a windscreen's height of it, no further)
      let a = 0;
      for (let i = 0; i <= N; i++) if (prof[i].y >= top - 0.07) a = i;
      const slope = function (i) { return (prof[i].y - prof[i + 1].y) / (prof[i + 1].z - prof[i].z); };
      if (a < N - 2) {
        let b2 = a + 1;
        while (b2 < N && prof[a].y - prof[b2].y < 0.44 && slope(b2) > 0.15) b2++;
        if (prof[a].y - prof[b2].y > 0.18) {
          const t = 0.55;
          out = { y: prof[a].y + (prof[b2].y - prof[a].y) * t - bb.min.y, z: prof[a].z + (prof[b2].z - prof[a].z) * t,
                  pitch: Math.atan2(prof[b2].z - prof[a].z, prof[a].y - prof[b2].y) };   // lean back from upright
        }
      }
    if(out)GLASS[style]=[out.y,out.z,out.pitch].map(q=>+q.toFixed(3));
}
fs.writeFileSync(R+"src/frontier/far_car_shapes.js","/* Written by tools/frontier-far-cars.mjs, which says what it is. */\n(function(C){if(C)C.farCarShapes="+JSON.stringify(out)+";if(C)C.carScreens="+JSON.stringify(GLASS)+";})(window.CBZ);\n");
console.log(Object.keys(out).length+" cars, "+seen.size+" shapes, "+fs.statSync(R+"src/frontier/far_car_shapes.js").size+" bytes");

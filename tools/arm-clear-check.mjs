// Does a running hand go through the body it hangs on? Every drawn point of both hands and forearms, a stride at a
// time, against the front and back of the trunk as it is drawn. node tools/arm-clear-check.mjs [man|woman|child]
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
const vm=loadVerbsVM({mode:"survival"}),{CBZ:C,THREE:T}=vm,dt=1/60,B=.02;
const only=process.argv[2];
const bodies=[["man",{build:"m"}],["woman",{build:"f"}],["child",{build:"m",age:9}]];
const limb=(ch,o)=>{for(let q=o;q;q=q.parent)if(q===ch.parts.la||q===ch.parts.ra||q===ch.parts.ll||q===ch.parts.rl||q===ch.parts.head)return true;return false;};
let bad=0;
for(const [name,body] of bodies)if(!only||only===name)for(const sp of [1.4,3,4.5,6,7.5]){
 vm.clearActors();const a=vm.actor({x:0,z:0,yaw:0,...body}),ch=a.char;ch.group.updateMatrixWorld(true);
 const tor=[];ch.group.traverse(m=>{if(m.isMesh&&!limb(ch,m)&&m.geometry&&m.geometry.attributes.position)tor.push(m);});
 const big=tor.filter(m=>m.visible).sort((p,q)=>q.geometry.attributes.position.count-p.geometry.attributes.position.count)[0],fr=(ch.parts.torso&&ch.parts.torso.isObject3D?ch.parts.torso:big);
 const inv=new T.Matrix4().copy(fr.matrixWorld).invert(),tab=new Map(),v=new T.Vector3();
 for(const m of tor){if(!m.visible)continue;const mm=new T.Matrix4().multiplyMatrices(inv,m.matrixWorld),p=m.geometry.attributes.position,ix=m.geometry.index,n=ix?ix.count:p.count;const P=[];for(let i=0;i<p.count;i++)P.push(v.fromBufferAttribute(p,i).applyMatrix4(mm).clone());
  for(let t=0;t<n;t+=3){const q=[0,1,2].map(k=>P[ix?ix.getX(t+k):t+k]);for(let i=0;i<=6;i++)for(let j=0;j<=6-i;j++){const s=i/6,u=j/6,w=1-s-u,x=q[0].x*s+q[1].x*u+q[2].x*w,y=q[0].y*s+q[1].y*u+q[2].y*w,z=q[0].z*s+q[1].z*u+q[2].z*w,k=Math.round(x/B)+","+Math.round(y/B),e=tab.get(k);if(!e)tab.set(k,[z,z]);else{if(z<e[0])e[0]=z;if(z>e[1])e[1]=z;}}}}
 const parts=[["hand L",1],["hand R",-1]];let z=0;const R={};
 for(let i=0;i<220;i++){z+=sp*dt;ch.group.position.z=z;if(a.pos)a.pos.z=z;vm.setSpeed(a,sp);vm.frame(dt);if(i<110)continue;ch.group.updateMatrixWorld(true);inv.copy(fr.matrixWorld).invert();
  for(const s of [1,-1]){const root=s>0?ch.parts.la:ch.parts.ra,cap=root.userData.cap;root.traverse(m=>{if(!m.isMesh||!m.visible||!m.geometry)return;const hand=m===cap,low=hand||(()=>{for(let q=m;q&&q!==root;q=q.parent)if(q===cap.parent)return true;return false;})();if(!low)return;const mm=new T.Matrix4().multiplyMatrices(inv,m.matrixWorld),p=m.geometry.attributes.position,st=Math.max(1,p.count/90|0),key=(hand?"hand":"fore");const r=R[key]||(R[key]={d:0,n:0,k:0,at:null,front:99});
    for(let j=0;j<p.count;j+=st){v.fromBufferAttribute(p,j).applyMatrix4(mm);r.k++;const e=tab.get(Math.round(v.x/B)+","+Math.round(v.y/B));if(!e)continue;if(v.z<e[1]&&v.z>e[0]){r.n++;let w=1;const bx=Math.round(v.x/B),by=Math.round(v.y/B);while(w<9&&tab.has((bx+w)+","+by)&&tab.has((bx-w)+","+by))w++;const d=Math.min(e[1]-v.z,v.z-e[0],w*B);if(d>r.d){r.d=d;r.at=[s,+v.x.toFixed(2),+v.y.toFixed(2),+v.z.toFixed(2),i];}}else if(v.z>=e[1])r.front=Math.min(r.front,v.z-e[1]);}});}}
 // (at a walk a sleeve may brush the hip: only the hand is judged)
 const ok=Object.entries(R).every(([k,r])=>sp<2&&k!=="hand"||r.n/r.k<.01&&r.d<.05);if(!ok)bad++;console.log(ok?"ok  ":"FAIL",name.padEnd(6),sp,Object.entries(R).map(([k,r])=>k+" in "+(100*r.n/r.k).toFixed(1)+"% deep "+(r.d*100).toFixed(1)+"cm at "+JSON.stringify(r.at)+" clear "+(r.front*100).toFixed(1)).join("  "));
}
console.log(bad?bad+" failed":"arm-clear: ok");process.exit(bad?1:0);

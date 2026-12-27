// Open (unglazed) service windows in Frontier. Use the hut dimensions and
// opening lists actually supplied by the nine site builders.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadGame } from "./lib/city-node.mjs";
import { windowShot } from "./lib/window-shot.mjs";
const device=process.argv.includes("--phone")?"phone":"desktop";
const G = loadGame({frontier:true,device});
const {CBZ:C, THREE:T} = G;
const root=new T.Group(), P=C.player, rig=C.playerChar, tr=C.characterTraversal;
Object.assign(C.game,{mode:"city",state:"playing"}); C.scene.add(root);
C.city.arena={root,lots:[],roads:[],shopLots:[],groundHeightAt:()=>0};
C.cityWorldEnsure();
const lanes=[];
let huts=0;
for (const site of ["port","resort","border","airstrip","carlots","prison","oil","marina","estate_south"]) {
  const code = readFileSync(new URL("../src/frontier/"+site+".js",import.meta.url),"utf8");
  const spec=code.match(/F\.hut\(\w+,\s*(\{[^}]+\})\)/)[1];
  const faces=site==="marina"?["x+","x-","z+","z-"]:site==="border"?["z+","z-"]:["z+"];
  for (const face of faces) {
    const o=vm.runInNewContext("("+spec+")",{x:7,z:9,X:face[0]==="x",Z:1,s:face[1]==="+"?1:-1,P:{d:100},q:{w:5,d:6},face});
    const x=15+(huts%4)*18, z=15+Math.floor(huts/4)*18;
    const K=new C.outskirts.Frame(root,x-o.x,0,z-o.z,0);
    C.frontier.hut(K,o); K.finish({}); huts++;
    const sign=o.face[1]==="+"?1:-1, X=o.face[0]==="x";
    const L=X?o.d:o.w, D=X?o.w:o.d, halfWall=(o.t||.22)/2;
    const vector=(a,b)=>new T.Vector3(X?b:a,0,X?a:b);
    for (const [side,mid,width,low,high] of o.windows) {
      const flank=side==="left"||side==="right";
      const n=flank?vector(side==="left"?-1:1,0):vector(0,side==="front"?sign:-sign);
      const tangent=flank?vector(0,-sign):vector(1,0);
      const center=new T.Vector3(x,(low+high)/2,z).addScaledVector(tangent,mid).addScaledVector(n,(flank?L:D)/2-halfWall);
      lanes.push({site,face:o.face,side,mid,width,low,high,n,tangent,center});
    }
  }
}
assert.equal(huts,13);assert.equal(lanes.length,15);
C.cityFlushPools();root.updateMatrixWorld(true);C.markCollidersDirty();C.surfaceIndexBuildNow?.();
const options={speed:7,running:true,sprinting:true,allowTop:true,cars:false};
let shots=0,jumps=0,solidControls=0;
const failures=[];
for (const {site,face,side,mid,width,low,high,n,tangent,center} of lanes) {
  for (const dir of [1,-1]) {
    const d=n.clone().multiplyScalar(dir);
    // Both edges and the centre must be clear. The wall above and below stays solid.
    for (const sign of [-1,0,1]) {
      const point=center.clone().addScaledVector(tangent,width*.25*sign);
      const ray=(height)=>{
        const o=point.clone();o.y=height;
        return windowShot(C,o.clone().addScaledVector(d,-.45),o.clone().addScaledVector(d,.45));
      };
      const shot=ray(point.y);
      if(!shot.clear)failures.push({site,face,side,dir,sign,shot});
      else shots++;
      for(const y of [low-.14,high+.10]){assert(!ray(y).clear,site+" missing wall "+y);solidControls++;}
    }
    P.pos.copy(center).addScaledVector(d,-1.12); P.pos.y=C.groundAt(P.pos.x,P.pos.z,.94)||0;
    P.grounded=true;P.vy=0;rig.group.position.copy(P.pos);tr.clearWhy();
    const obstruction=()=>C.sweepCircle(P.pos,P.pos.clone().addScaledVector(d,.005),P.radius,P.pos.y+.1,P.pos.y+1.7,{});
    if(obstruction())failures.push({site,face,side,mid,dir,blocked:"start"});
    const start=tr.start(P,rig,d.x,d.z,options);
    if(start){
      for(let t=0;t<120&&P._traversal;t++)tr.step(P,rig,1/60,false);
      assert(!P._traversal);
      if(obstruction())failures.push({site,face,side,mid,dir,blocked:"landing"});
    }
    if(start&&P.pos.clone().sub(center).dot(d)>P.radius)jumps++;
    else failures.push({site,face,side,mid,dir,low,high,start:!!start,why:tr.stats().why,feet:P.pos.y});
  }
}
G.print(JSON.stringify({device,huts,radius:P.radius,windows:lanes.length,shots,solidControls,jumps,failures}));
assert.equal(failures.length,0);

// Actual carbine fire and the local character controller, including buildings
// whose walls are made by the town and roadside kits, outside cityMakeBuilding.
import {loadGame} from "./lib/city-node.mjs";
import {windowShot} from "./lib/window-shot.mjs";
import assert from "node:assert/strict";
const frontier=process.argv.includes("--frontier"), phone=process.argv.includes("--phone");
const G=loadGame({frontier,device:phone?"phone":"desktop"}), C=G.CBZ, T=G.THREE;
const P=C.player, rig=C.playerChar, root=new T.Group(), tr=C.characterTraversal;
Object.assign(C.game,{mode:"city",state:"playing"}); C.scene.add(root);
C.city.arena={root,lots:[],roads:[],shopLots:[],groundHeightAt:()=>0};
C.cityWorldEnsure();
const cases=["motel","diner","logCabin","barn","church","chapel","brick","harbour","mission","mosque","school","sheds","outfitter"];
let fails=0;
for (const [i,id] of cases.entries()){
  const x=35+(i%4)*74, z=20+(i/4|0)*80;
  const q=i%4, ry=q*Math.PI/2;
  const o={root,x,z,y:0,ry,q,nx:-Math.sin(ry),nz:-Math.cos(ry),style:id,rooms:4,name:"South Quay",id,list:[{x,z,nx:0,nz:1}]};
  const at=C.cityGlassRecs.length;
  const build=C.outskirts[id]||C.townKit[id]||(id==="outfitter"?C.outfitter.store:C.townKit.church);
  assert(build(o),id);
  const panes=C.cityGlassRecs.slice(at).filter(p=>p.frontageRole==="town");
  C.cityFlushPools(); root.updateMatrixWorld(true); P.pos.set(x,0,z);
  C.camera.position.copy(P.pos); C.markCollidersDirty(); C.surfaceIndexBuildNow?.();
  const shots=[],jumps=[],walk=[],blocks=[];
  for(const dir of [1,-1]){
    C.cityGlassReset();
    for(const [i,p] of panes.entries()){
      const n=new T.Vector3(p.hw<p.hd?dir:0,0,p.hw<p.hd?0:dir).applyAxisAngle(new T.Vector3(0,1,0),p.yaw||0);
      const pos=new T.Vector3(p.x,p.y,p.z);
      const place=()=>{P.pos.copy(pos).addScaledVector(n,-1.14); P.pos.y=C.groundAt(P.pos.x,P.pos.z,.94)||0;rig.group.position.copy(P.pos);P.grounded=true;P.vy=0;};
      place();
      const opts={speed:7,sprinting:true,running:true,cars:false};
      const intact=tr.probe(P,rig,n.x,n.z,opts);
      if(intact&&P.pos.clone().set(intact.endX,intact.endY,intact.endZ).sub(pos).dot(n)>P.radius) blocks.push([i,dir]);
      let r;
      for(const [a,b] of [[.28,-.32],[-.52,.35],[.48,-.54],[-.21,-.21]]){
        const o=pos.clone().addScaledVector(new T.Vector3(-n.z,0,n.x),a*Math.max(p.hw,p.hd));o.y+=p.hh*b;
        r=windowShot(C,o.clone().addScaledVector(n,-.70),o.clone().addScaledVector(n,.7),{pane:p});
        if(r.clear&&p.shattered)break;
      }
      if(process.env.V && (!r.clear||!p.shattered)) {
        const origin=pos.clone().addScaledVector(n,-.7);
        origin.y-=p.hh*.21;origin.addScaledVector(new T.Vector3(-n.z,0,n.x),-.21*Math.max(p.hw,p.hd));
        const a=C.surfaceHit(origin.x,origin.y,origin.z,n.x,n.y,n.z,1.4);
        G.print([id,i,p.x-x,p.y,p.z-z,n.x,n.z,a?.object?.name,a?.object?.userData?.outskirts,a?.distance]);
      }
      if(!r.clear||!p.shattered)shots.push([i,dir,r.reason,+r.blockedAt?.toFixed(2)]);
      place();
      tr.clearWhy();const move=tr.start(P,rig,n.x,n.z,opts);
      if(!move){
        const feet=P.pos.y;
        if(p.y-p.hh-feet<=.42 && !C.sweepCircle(P.pos,pos.clone().addScaledVector(n,.86),P.radius,feet+.44,feet+1.76)){
          walk.push([i,dir]);
          continue;
        }
        if(process.env.V && i<2)G.print({id,dir,ground:P.pos.y,psill:p.y-p.hh,reason:tr.stats().why});
        continue;
      }
      for(let f=0;P._traversal&&f<100;f++)tr.step(P,rig,1/60,false);
      assert(!P._traversal);
      if(P.pos.clone().sub(pos).dot(n)>P.radius)jumps.push([i,dir]);
    }
  }
  G.print(JSON.stringify({id,panes:panes.length,shots:panes.length*2-shots.length,jumps:jumps.length,walk:walk.length,blocks,missed:shots}));
  const both=[1,-1].every(d=>jumps.concat(walk).some(j=>j[1]===d));
  if(!both||!panes.length||shots.length||blocks.length)fails++;
}
assert.equal(fails,0);

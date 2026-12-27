// Stream complete metro buildings, including actual partitions and stairs.
import {loadGame} from "./lib/city-node.mjs";
import {checkWindowCrossings} from "./lib/window-crossing.mjs";
import assert from "node:assert/strict";
const frontier=process.argv.includes("--frontier"), phone=process.argv.includes("--phone");
const G=loadGame({search:"slice=256,45,650",frontier,device:phone?"phone":"desktop"}), C=G.CBZ, T=G.THREE;
const root=new T.Group();
Object.assign(C.game,{mode:"city",state:"playing"}); C.scene.add(root);
C.city.arena={root,lots:[],roads:[],shopLots:[],minX:-500,minZ:-500,maxX:900,maxZ:900,groundHeightAt:()=>0};
C.cityWorldEnsure();
const bldgs=[['house',0],['house',.48],['row',0],['row',-.47],['apt',0],['apt',.61]].map(([type,rot],i)=>({type,rot,x:60+66*i,z:45,w:type==='row'?8:14,d:12,st:2,fh:3.2,h:6.4,y:0,face:rot?'rot':'n',wall:0xaa6677,roof:type==='house'?'gable':'flat',style:type==='house'?'house':type==='row'?'row':'brick',dist:0}));
const M={id:'test',plan:{id:'test',bldgs,streets:[],roads:[],segs:[],nodes:[],districts:[{kind:'residential',look:{grammar:"victorian"}}]}};
const MF=C.metroFabric;
const j=MF.prepare(M.plan); for (const tile of j.tiles) MF.buildTile(M.plan,tile);
// Legitimate room contents remain solid. Audit an actual collider in the
// approach/landing footprint before reporting a physical obstruction. No
// shell wall, full-height partition, glass or door can satisfy this check.
function obstruction(b,w,n) {
  const f=w.win.fy0;
  for(const c of C.colliders) {
    if(c.isGlass || c.door || c.houseWall || c.y1<=f+.1 || c.y0>=f+1.87) continue;
    const cx=(c.minX+c.maxX)/2,cz=(c.minZ+c.maxZ)/2;
    const hw=c.yaw ? c.hw : (c.maxX-c.minX)/2,hd=c.yaw ? c.hd : (c.maxZ-c.minZ)/2;
    const depth=w.win.horiz?hd:hw, half=w.win.horiz?hw:hd;
    const along=(cx-w.x)*n.x+(cz-w.z)*n.z,across=(cx-w.x)*n.z-(cz-w.z)*n.x;
    if(Math.abs(along)>2.3+depth || Math.abs(across)>half+C.player.radius || Math.abs(along)-depth<.18) continue;
    if (c.stairSoffit || c.houseGuard) return "stairs";
    if (c.dressing==="patio") return "patio";
    if (b.stairPlan && c.y0<f-.2 && c.y1<f+1.5) return "stairs";
    if (c.ref && c.y0>=f-.01 && c.y1<=f+.95) return "furniture";
  }
}
// Use the game's own four-Hz proximity decision on the back wall. Walking
// past it leaves the tile alone. Turning in activates a real walk-in shell.
C.metroCities=[M];
const approach=C.updaters.find(u=>u.order===41.8 && String(u.fn).includes("metro walk-in")).fn;
const failures=[];
for (const [i,rec] of bldgs.entries()) {
  let e;
  if (rec.type==="house") e=C.metroHomes.buildNow(M,i);
  else {
    const distance=rec.d/2+1.2;
    C.player.pos.set(rec.x-Math.sin(rec.rot)*distance,0,rec.z-Math.cos(rec.rot)*distance);
    C.cam.yaw=rec.rot+Math.PI/2;
    for(let j=0;j<4;j++)approach(.3);
    assert(!C.metroWalkin.of(rec),"passing the block built an interior");
    C.cam.yaw=rec.rot+Math.PI;
    approach(.3);
    e=C.metroWalkin.of(rec);
  }
  assert(e?.built && e.job, "metro did not replace the tile");
  const stats=checkWindowCrossings(G,root,e.built,rec.type+"-"+i,rec.x,rec.z,{obstruction});
  assert.equal(stats.shots,2*stats.panes);
  assert(stats.crossed>=stats.attempts*.85,"too few actual crossings");
  if(!stats.panes || Object.keys(stats.misses).length)failures.push(stats.id);
}
assert.deepEqual(failures,[]);

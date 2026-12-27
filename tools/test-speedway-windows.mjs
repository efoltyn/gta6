// The same race builder and city installation paths as the live streaming job.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadGame } from './lib/city-node.mjs';
import { windowShot } from './lib/window-shot.mjs';
const G = loadGame({frontier:process.argv.includes('--frontier'),device:process.argv.includes('--desktop')?'desktop':'phone'});
const {CBZ:C,THREE:T,print}=G, root=new T.Group(), noop=()=>{};
C.scene.add(root);Object.assign(C.game,{mode:'city',state:'playing'});
C.city.arena={root,lots:[],roads:[],shopLots:[],minX:-5000,minZ:-5000,maxX:5000,maxZ:5000,groundHeightAt:()=>0};
C.cityWorldEnsure();
const before=[C.colliders.length,C.platforms.length,C.cityGlassRecs.length,C.stairs.walkAudit().links];
const host=Object.create(C);
Object.assign(host,{addLandmass:noop,onUpdate:noop,registerCityGroundHeight:noop});
const text=readFileSync(new URL('../src/city/island_speedway.js',import.meta.url),'utf8');
vm.runInNewContext(text.replace(/\}\)\(\);\s*$/,'CBZ.probe={buildStadium,disposeStadium,STAD};})();'),
 {window:{CBZ:host,THREE:T},navigator,document,console,performance},{filename:'speedway'});
const {STAD,buildStadium,disposeStadium}=host.probe;
STAD.root=root;buildStadium();
root.updateMatrixWorld(true);C.markCollidersDirty();C.markPlatformsDirty();
const stats={};
const player=C.player,rig=C.playerChar,tr=C.characterTraversal;
const cross={speed:7,sprinting:true,running:true,allowTop:true,cars:false};
const misses=[];
const rooms=STAD.venue.stats.rooms.filter(q=>q.kind==='glass');
assert.equal(STAD.panes.length,rooms.length);
for (const sign of [1,-1]){
  if(sign<0)C.cityGlassReset();
  for(const [i,pane] of STAD.panes.entries()){
    const {x,y,z,yaw,hh,hw}=pane, {site}=rooms[i];
    const result=stats[site]??={shots:0,traces:0,dives:0,attempts:0};
    const center=new T.Vector3(x,y,z),n=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw)).multiplyScalar(sign);
    const from=center.clone().addScaledVector(n,-.6), to=center.clone().addScaledVector(n,.6);
    const problem=(...args)=>misses.push([site,sign,i,...args]);
    if (sign===1) {
      const cast=new T.Raycaster(from,n,0,1.2);
      assert(cast.intersectObject(pane.pool).some(hit=>hit.instanceId===pane.inst),"misaligned " + site + " pane");
    }
    player.pos.copy(from);
    const bullet=windowShot(C,from,to,{pane});result.traces++;
    if(!bullet.clear||!bullet.broke)problem('shot',bullet.reason);
    else result.shots++;
    const upper = site==='suites' || y>4;
    if (upper && (site==='suites'?sign>0:sign<0)) continue;
    if (site==='suites' && hw<.38) continue;
    const feet = site==='suites'?rooms[i].bottom-.68:upper?3.9:.25;
    result.attempts++;
    player.pos.copy(center).addScaledVector(n,-1.18);player.pos.y=feet;rig.group.position.copy(player.pos);player.grounded=true;player.vy=0;
    tr.clearWhy();
    const state=tr.start(player,rig,n.x,n.z,cross);
    if(!state){if(process.env.DETAIL)print(JSON.stringify(rooms[i]));problem('jump',tr.stats().why);continue;}
    for(let i=0;i<120&&player._traversal;i++)tr.step(player,rig,1/60,false);
    if(player._traversal||player.pos.clone().sub(center).dot(n)<player.radius)problem('stuck',state.kind);
    else result.dives++;
    if(player._traversal)tr.cancel(player);
  }
}
const stairs=C.stairs.walkAudit();
disposeStadium();
const after=[C.colliders.length,C.platforms.length,C.cityGlassRecs.length,C.stairs.walkAudit().links];
print(JSON.stringify({stats,errors:misses.length,misses:misses.slice(0,6),before,after,stairs}));
assert(stats.clinic.shots&&stats.media.shots&&stats.suites.shots);
assert.equal(stairs.links-before[3],6);
assert.equal(stairs.bad,0);
assert.deepEqual(after,before);
assert.equal(misses.length,0);

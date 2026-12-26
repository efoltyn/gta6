// Real mob, city perimeter, store, and wardrobe. The draw layer only records
// submissions. No canvas, network, player weapon or real GPU is needed.
import { strict as assert } from "node:assert";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const THREE = createRequire(import.meta.url)("../src/vendor/three.r187.js");
const pos = new THREE.Vector3(0,0,90);
const large = process.argv.includes("--mansion");
const CBZ = {
  CONFIG:large ? { MOB_RIGS:0 } : { MOB_AGENTS:1200, MOB_RIGS:0, CROWD_CAP:2200 },
  camera:{ position:pos }, player:{ pos }, game:{ mode:"city" },
  deviceClass:"desktop", floorAt: () => 0, govComplexes:[],
};
const context = vm.createContext({ window:{ CBZ,THREE }, THREE, console, Math, performance });
function load(file) {
  const code = readFileSync(new URL("../src/" + file + ".js",import.meta.url),"utf8");
  vm.runInContext(code,context,{ filename:file+".js" });
}
load("entities/crowdgpu");
const drawn = [];
Object.assign(CBZ.crowdGPU, {
  ok:()=>true,
  layer: () => ({
    shown:[], drawn:[0,0,0,0], begin(){ drawn.length=0; },
    add(x,y,z,yaw,look,clip,phase,rate,scale,vx,vz,gear,turn,key,how,girth) {
      drawn[key]={ x,y,z,yaw,look,scale,gear,girth }; return key;
    },
    commit(){}, clear(){}, dispose(){},
  }),
});
load("entities/crowdstore");
load("city/perimeter");
load("city/crowd_rest");
load("city/mob");
const id=CBZ.mob.form({kind:"protest", at:{x:0,z:0}, size:large ? 60000 : 3400, full:large ? 120000 : 3400, place:"the Mansion", width:34, bow:large ? {half:20,d:6.7} : null, rest:true, hold:true, aspect:1.35, anger:.1, quiet:true});
assert(id);
const step=()=>CBZ.mob._step(.2);
for(let k=0;k<(large ? 210 : 25);k++) {
  CBZ.mob._step(1/60);
  const layer=CBZ.crowdRest._list[0];
  if (layer) assert(layer.live + layer.m.agents.length <= layer.m.size);
}
step();
const e=CBZ.crowdRest._list[0], m=e.m;
const store=CBZ.crowds, S=store.S;
const front=m.agents.length;
assert.equal(e.k,e.N);
assert.equal(e.moving,0,"the reserved front ranks should start offstage");
assert.equal(e.live,drawn.filter(Boolean).length);
assert(front+e.live<=m.size);
if (large) {
  assert.equal(m.full,120000);
  assert.equal(m.size,60000);
  assert(front+e.live>24000);
}
console.log({size:m.size, full:m.full, front, rear:e.live, total:front+e.live});
// Pick someone with a hat among the first three eligible neighbors.
const first=drawn.findIndex((a,i)=>a && a.gear && e.s[i]===0 && a.z < -15 &&
  drawn.filter((q,j)=>j < i && !e.s[j] && Math.hypot(q.x-a.x-.4,q.z-a.z)<2.5).length<3);
assert(first>=0);
const origin=drawn[first];
pos.set(origin.x,0,origin.z);
const site={
  id:"test", def:{keepOut:true}, gate:{x:pos.x,z:pos.z+3},
  rect:{minX:pos.x-3,maxX:pos.x+3,minZ:pos.z-3,maxZ:pos.z+3},
};
CBZ.govComplexes.push(site);
assert(CBZ.perimeter.inside(pos.x,pos.z));
step();
assert.equal(m.agents.length,front);
CBZ.govComplexes.length=0;
assert(!CBZ.perimeter.inside(pos.x,pos.z));
// Record admission before the real 15 Hz contact solver nudges people apart.
const tick=CBZ.crowdRest.tick;
let admission;
CBZ.crowdRest.tick=(...args)=>{
  tick(...args);
  const r=m.agents.slice(front).find(i=>S.look[i]===origin.look);
  if (r!=null) admission={x:S.x[r],z:S.z[r],yaw:S.yaw[r]};
};
pos.x+=.4;
step();
const row=m.agents.slice(front).find(r=>S.look[r]===origin.look);
CBZ.crowdRest.tick=tick;
assert(Number.isInteger(row));
for (const k of ["x","z","yaw"]) assert(Math.abs(admission[k]-origin[k])<1e-5,k);

assert(e.out[first] && !drawn[first]);
assert.equal(CBZ.mob._mobOf(row),id);
assert.equal(store.life(row),store.ALIVE);
assert.equal(S.look[row],origin.look);
assert.equal(S.gear[row],origin.gear);
assert.equal(CBZ.mob._dress(row),CBZ.crowdGPU.lookOf(origin.look).shirt);
for(const k of ["scale","girth"]) assert(Math.abs(S[k][row]-origin[k])<1e-6);
assert.equal(m.agents.length,front+e.promoted);
const hit=store.ray(S.x[row],3,S.z[row],0,-1,0,4);
assert.equal(hit?.row,row,"the promoted walker is selectable by the live store");
assert(CBZ.mob.ahead(S.x[row],S.z[row]-.25,0,1,.5,.2)?.n>0);
assert(store.flee(row,S.x[row],S.z[row]-3,3));
assert(S.panicT[row]>=3);
step();
assert.equal(m.agents.filter(i=>i===row).length,1);
assert(e.out[first] && !drawn[first]);
assert(store.hurt(row,"impact",{}));
assert.equal(store.life(row),store.HURT);
assert.equal(store.toll().hurt,1);
step();
assert(e.out[first] && !drawn[first]);
assert.equal(m.agents.includes(row),false);
console.log("PASS", {front, promoted:e.promoted, hit:hit.row, look:origin.look, gear:origin.gear, hurt:store.toll().hurt});
CBZ.mob._reset(); CBZ.crowdRest.clear();
assert.equal(CBZ.crowdRest.audit().length,0);

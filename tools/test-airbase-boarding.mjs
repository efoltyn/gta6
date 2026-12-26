import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
import fs from "node:fs";
import vm from "node:vm";
const frontier=process.argv.includes("--frontier"),device=process.argv.includes("--phone")?"phone":"desktop";
const G=loadGame({frontier,device}), C=G.CBZ,T=G.THREE, P=C.player;
C.game.mode="city"; C.game.state="playing";
const A=C.city.arena={root:new T.Group(),minX:-5000,maxX:5000,minZ:-5000,maxZ:5000,roads:[],lots:[],shopLots:[],groundHeightAt:()=>0};
C.scene.add(A.root);
const unit=process.env.UNIT||(process.argv.includes("--apache")?"ah64_apache":"f35");
for(const file of ["unitkit","manifest","kit/vehicle","kit/hull","kit/loft","vehicles/"+unit]){
  const path=file==="vehicles/"+unit ? "src/"+C.unitKit.fileOf(unit) : "src/units/"+file+".js";
  if(fs.existsSync(path))vm.runInThisContext(fs.readFileSync(path,"utf8"),{filename:path});
}
if(process.argv.includes("--profile"))for(const [owner,key] of [[C.unitKit.get(unit),"build"],[C,"floorAt"],[C,"cityDustKick"],[C,"colliderAdd"],[C.flags,"designFor"]])if(owner?.[key]){ const f=owner[key];owner[key]=function(...args){const now=performance.now();try{return f.apply(this,args);}finally{G.print(key,performance.now()-now);}};}const t0=performance.now();
let cold=0,frames=0;
if(process.argv.includes("--defer"))for(const it=C.milModels.prepare(unit,{seed:3300});;){
  const t=performance.now(), r=it.next();cold=Math.max(cold,performance.now()-t);frames++;
  if(r.done)break;
}
const t1=performance.now();
const rec=C.citySpawnMilitaryUnit(unit,100,200,0,{hot:true,y:0});
G.print({unit,device,frames,cold,totalMs:performance.now()-t0,spawnMs:performance.now()-t1});
assert.ok(rec);
let parts=0, vertices=0, hash=0;
rec.group.traverse(o=>{
  if(!o.geometry)return;
  parts++;
  const pos=o.geometry.getAttribute("position");vertices+=pos.count;
  for(const x of pos.array)hash=(Math.imul(hash,31)+Math.round(x*1e5))|0;
});
G.print("geometry",JSON.stringify({parts,vertices,hash,dims:rec.aircraftDims,hull:[rec.colliderW,rec.colliderL],hp:rec.unit?.veh?.hp}));
if(process.env.UNIT && !C.isFighterUnit(unit))process.exit(0);
const watch=C.cityStaffPosts().find(p=>p.venue==="airfield-watch");
assert.ok(watch);
P.pos.set(103,0,202);
const p=watch.ped=C.cityPostNpc(watch.x,watch.z,watch.opts);
assert.ok(p);
watch.after(p);
assert.equal(C.cityHeadLabel(p),p.name);assert.ok(!p.armed);
const doors=C.updaters.find(t=>t.order===55.4 && String(t.fn).includes("cancelIfInvalid")).fn;
assert.ok(C.cityBoardMilitaryVehicle(rec));
assert.ok(p.armed);
for (let i=0;i<600 && !P._aircraft;i++) doors(.016);
assert.ok(P._aircraft);
assert.ok(rec.taken && P._aircraft.group===rec.group);
G.print({device,frontier,unit:rec.unitId,marshal:C.cityHeadLabel(p),weapon:p.weapon,stars:C.game.wanted});

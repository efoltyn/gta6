import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {steps,stepped} from "./lib/steps-stub.mjs";
function survey(phone){
  const C={FRONTIER:true,CITY:{},CONFIG:{},game:{mode:"city"},deviceClass:phone?"phone":"desktop",steps,stepped,
    onUpdate(){},onAlways(){},onUpdateSorted(){},registerCityRegion(){},addLandmass(){},buildHighway(){}};
  const ctx=vm.createContext({console,performance,CBZ:C,location:{search:"?frontier=1&seed=90210"},URLSearchParams});
  ctx.window=ctx.self=ctx;
  for(const n of ["vendor/three.r187","core/seed","frontier/world","frontier/towns","frontier/life"])vm.runInContext(readFileSync(new URL("../src/"+n+".js",import.meta.url),"utf8"),ctx);
  const F=C.frontier;
  const byTown={},placed=[];
  let floors=0;
  for(let i=0;i<F.places.length;i++){
    const L=F.layoutOf(i); if (!L) continue;
    const adds=L.lots.filter(l=>l.infill);
    if(!adds.length) continue;
    byTown[F.places[i][0]]=adds.length;
    for(const p of adds){
      assert.ok(p.pick.opts.stairs && p.pick.storeys>=2 && p.pick.lotKind==="home" && !p.hulk);
      for(const a of L.lots.concat(L.dead))if(a!==p)assert.ok(Math.abs(a.cx-p.cx)>(a.w+p.w)/2+1.19||Math.abs(a.cz-p.cz)>(a.d+p.d)/2+1.19);
      for(const a of F.plots) assert.ok(Math.abs(a.x-p.cx)>=p.w/2+26||Math.abs(a.z-p.cz)>=p.d/2+26);
      assert.ok(p.laneGap<5 && Math.hypot(p.door.x-p.laneTarget.x,p.door.z-p.laneTarget.z)<5);
      floors+=p.pick.storeys;
      placed.push([p.cx,p.cz,p.pick.name,p.pick.storeys]);
    }
  }
  console.log({phone,byTown,count:placed.length,floors});
  assert.ok(placed.length>=30 && Object.keys(byTown).length>=3);
  return placed;
}
assert.deepEqual(survey(false),survey(true));

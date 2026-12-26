// Real traffic, moorings and shoreline. Test each approach as one swept rectangle.
// node tools/test-naval-courses.mjs [--frontier] [--desktop]
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--desktop") ? "desktop" : "phone";
const {CBZ:C,print}=loadGame({frontier,device,search:"seed=90210"});
Object.assign(C.game,{mode:"city",cityOrigin:"exec",cityOriginPicked:true});
C.city.build();
Object.assign(C.game,{state:"playing",cash:1e12});
C.spawnCityTraffic(0);

const {sin,cos,abs,PI}=Math;
const half=(h,l,w)=>.5*(abs(cos(h))*l+abs(sin(h))*w);
function verify(boat,where){
  const start=performance.now(), r=C.navalLanding.course(boat), ms=performance.now()-start;
  assert.ok(r,where+" has no course");
  const x=(u,v)=>r.x+u*cos(r.h)+v*sin(r.h);
  const z=(u,v)=>r.z-u*sin(r.h)+v*cos(r.h);
  for(const [key,u,v,end] of [["landing",0,-142,-14],["patrol",22,-134,-38],["patrol",-22,-42,-91]]){
    const s=C.marineHulls.spec(key), mid=(v+end)/2;
    assert.ok(C.cityWaterAt(x(u,v),z(u,v)),where+" launch on land");
    assert.ok(!(C.builtTopAt(x(u,v),z(u,v),2)>-.3),where+" launch on dock");
    for(const car of C.cityCars){
      if(!car?.pos || !C.isMarineHull(car)) continue;
      const h=C.marineHulls.specFor(car), a=car.heading||0;
      const dx=x(u,mid)-car.pos.x, dz=z(u,mid)-car.pos.z;
      const clear=[r.h,r.h+PI/2,a,a+PI/2].some(axis=>
        abs(dx*sin(axis)+dz*cos(axis)) >= half(axis-r.h,s.loa+abs(end-v),s.beam)+half(axis-a,h.loa,h.beam));
      assert.ok(clear,where+" "+key+" crosses "+(car._berthId||h.key));
    }
  }
  print(JSON.stringify({frontier,device,where,ms:+ms.toFixed(2),beach:[Math.round(r.x),Math.round(r.z)]}));
}
for(const key of ["patrol","landing","cutter"]){
  assert.ok(C.cityBoatyard.buy(key),key);
  verify(C.cityBerth.byId("naval-"+key).occupant,key+" resident");
  verify(C.cityBoatyard.deliver(C.boatOwned(key)),key+" dealer");
}

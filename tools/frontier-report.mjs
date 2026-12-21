// Validate the travel and saved game checks separately from startup measurements.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root=process.argv[2];
function read(k){
  const a=JSON.parse(fs.readFileSync(path.join(root,k+".json"),"utf8")).detail.city[0];
  assert.equal(a.errors.n,0,JSON.stringify(a.errors.first));
  return a;
}
const labels=["Land and shared engine","Roads","Towns, commerce and police","Land, houses and groves","Wildlife and dogs","Military base","Government","Town landmarks"];
const rows=labels.map((name,i)=>{
  const a=read(i),f=a.frontier,m=a.mem.steady;
  assert.equal(f.level,i);assert.equal(f.built,0);
  if(i>=2){
    assert.equal(f.towns.length,16);assert.ok(f.towns.slice(1).every(t=>t[1]?.length));
    assert.ok(f.maxStoreys<=2,"Unexpected skyline");
  }
  return {layer:i,name,liveMiB:m.livePhone,peakMiB:a.mem.boot.phone,heapMiB:m.liveHeap,gpuMiB:m.gpu,
    canvasesMiB:m.liveCv2d,shops:f.shops,homes:f.houses,peds:f.peds,cars:f.cars,animals:f.wildlife};
});
const small=read("eight"),large=read("6");
const travel=read("travel").frontier;
assert.equal(travel.err,undefined,travel.err);
for(const k of ["atlasGone","rename","notOwned","bought","noCredit","tower","lift","noDouble","registry","strategic"])assert.ok(travel[k],k);
assert.equal(travel.stories,24);
assert.equal(travel.tour.length,19);
assert.ok(travel.tour.every(t=>!t[2]&&!t[4]));
assert.equal(travel.legacy,null);
assert.ok(travel.vehicles.some(v=>v==="M1 Abrams"));
assert.ok(travel.vehicles.includes("B-2 SPIRIT"));
assert.deepEqual(travel.firstErrors,[]);
assert.deepEqual(travel.reloaded,{owned:true,height:24,lift:true,name:"North Test",cash:48000,errors:[]});
const csv=[Object.keys(rows[0]).concat("changeMiB"),...rows.map((r,i)=>[...Object.values(r),i?(r.liveMiB-rows[i-1].liveMiB).toFixed(1):""])];
fs.writeFileSync(path.join(root,"layers.csv"),csv.map(r=>r.map(v=>JSON.stringify(v)).join(",")).join("\n")+"\n");
console.table(rows);
console.log("Additional eight towns at layer 6, MiB", (large.mem.steady.livePhone-small.mem.steady.livePhone).toFixed(1));
console.log("Before reload, MiB",travel.phone);

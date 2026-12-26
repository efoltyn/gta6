// Seeded throws against furniture.js's own solid bands with the game solver and physics.
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const v = loadVerbsVM({mode:"city"}), {CBZ, THREE} = v;
CBZ.CONFIG.RAGDOLL_ANY_MODE = true;
for (const name of ["furniture","ragdoll"]) {
  const src = name === "ragdoll" && process.env.RAGDOLL_SRC || new URL("../src/city/"+name+".js", import.meta.url);
  vm.runInContext(readFileSync(src,"utf8"),v.ctx,{filename:name});
}
v.updaters.sort((a,b)=>a.order-b.order);
const live = process.argv.includes("--live");
const scene = new THREE.Scene(), results = [];
for (const kind of ["desk","table"]) for (const from of [-1,1]) for (const fps of [30,60,120]) for (const speed of [1.8,2.4,3.0,3.6]) {
  const colliders = [];
  CBZ.furnish[kind](0,0,0,0,{seats:0,box(x,y,z,w,h,d,color,o){
    if(o.solid) colliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,y0:o.y0,y1:o.y1,noStep:o.noStep});
  }});
  const t = colliders.find(c=>c.y1===0.74 && c.noStep);
  assert(t);
  v.clearActors(); v.world({colliders});
  const a = v.actor({build:"m",x:0,y:1.05,z:from*1.02,yaw:from>0?Math.PI:0});
  scene.add(a.group); CBZ.cityPeds = [a]; a.group.updateMatrixWorld(true);
  a.dead = !live;
  assert(CBZ.ragdollThrow(a,{vx:0,vy:-0.6,vz:-from*speed,wx:-from*3.6,wz:0}));
  let depth=0, buried=0, drape=0, peakRise=0, prev=Infinity;
  for(let j=0;j<fps*5;j++) {
    v.frame(1/fps);
    const p=CBZ.ragdollPoints(a);
    if (!p && live) break; // live characters return to the get-up controller
    const chest=(p[4]+p[7])/2;
    peakRise=Math.max(peakRise,(chest-prev)*fps); prev=chest;
    let deep=0, low=false, supported=false;
    for(let i=0;i<p.length;i+=3) {
      const x=p[i], y=p[i+1], z=p[i+2];
      const margin=Math.min(t.maxX-x,x-t.minX,t.maxZ-z,z-t.minZ);
      assert(Number.isFinite(y));
      deep=Math.max(deep,Math.min(margin,t.y1-y));
      if(margin<0 && y<t.y1-0.12) low=true;
      if(i<=12 && margin>0 && y>=t.y1 && y<t.y1+0.24) supported=true;
    }
    if(supported && low) drape++;
    if(deep>0.025) buried++;
    depth=Math.max(depth,deep);
    if(CBZ.ragdollStill(a)) break;
  }
  results.push({kind,from,fps,speed,depth,buried:buried/fps,drape:drape/fps,peakRise});
  CBZ.ragdollDrop(a); scene.remove(a.group);
}
const avg = key=>+(results.reduce((s,r)=>s+r[key],0)/results.length).toFixed(4);
const summary={live,n:results.length,meanDepth:avg("depth"),worstDepth:Math.max(...results.map(r=>r.depth)),buriedSeconds:avg("buried"),drapedSeconds:avg("drape"),peakRise:avg("peakRise")};
console.log(JSON.stringify({summary,results},null,2));

if (!process.env.RAGDOLL_SRC) {
  assert(summary.worstDepth < 0.025, "a skeletal point crossed the worktop");
  assert(summary.peakRise < 1.5, "large upward recoil after impact");
  assert(summary.drapedSeconds > (live ? 0.08 : 0.45), "too little torso support over the rim");
}

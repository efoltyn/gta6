// Compare the first height query's immediate path with the budgeted city
// loader and an interleaved query midway through the first town.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {loadGame} from "./lib/city-node.mjs";
const [mode,device] = process.argv.slice(2);
if (!mode) {
  for (const device of ["desktop","phone"]) {
    const run = mode => JSON.parse(execFileSync(process.execPath,[fileURLToPath(import.meta.url),mode,device],{encoding:"utf8"}));
    const sync = run("sync"), loader = run("city"), mixed = run("mixed");
    for(const r of [loader,mixed]) {
      assert.equal(r.hash,sync.hash);
      assert.ok(r.slices>1);
    }
    console.log({device,sync,loader,mixed});
  }
} else {
  const G = loadGame({frontier:true,device}), C = G.CBZ, F = C.frontier;
  C.game.mode = "city"; C.game.state = "playing";
  F.airportRecords();
  const steps = F.layoutSteps;
  let ready = false;
  F.layoutSteps = function* () { yield* steps(); ready=true; yield; };
  const times = [], start = performance.now();
  if(mode!=="sync"){
    const loader = C.buildCity.steps();
    while (!ready) {
      const t = performance.now();
      assert.ok(!loader.next().done);
      times.push(performance.now()-t);
      if (times.length===1 && mode==="mixed") {
        const first = F.layoutOf(0);
        assert.ok(first?.lots.length>0 && first===F.layoutOf(0));
      }
      assert.ok(times.length<1000);
    }
  }
  const t = performance.now();
  F.height(-1529,1950);
  const first = performance.now()-t, total = performance.now()-start;
  const towns = F.places.map((_,i)=>F.layoutOf(i)), ground=[];
  for(let x=-6000;x<6900;x+=81.25)for(let z=-4400;z<3600;z+=72.632)ground.push(F.height(x,z));
  const hash = createHash("sha256").update(JSON.stringify([towns,ground,F.roadLegs()])).digest("hex");
  G.print(JSON.stringify({first,total,peak:Math.max(0,...times),slices:times.length,hash}));
}

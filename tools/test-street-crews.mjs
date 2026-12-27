import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
{
  const frontier=process.argv.includes("--frontier");
  const {CBZ:C,print}=loadGame({frontier,device:"phone"});
  const plan=C.downtownPlan(0,0);
  const cityNames=new Set([...plan.xStreets,...plan.zStreets,...C.CITY.districts].map(r=>r.name));
  const defs=C.CITY.gangs;
  assert.equal(new Set(defs.map(d=>d.name)).size,defs.length);
  for(const [id,suffix] of Object.entries({saints:"Bloods",reapers:"Crips",stones:"Stones",lords:"Lords",disciples:"Disciples"})){
    const name=defs.find(d=>d.id===id).name;
    assert(name.endsWith(" "+suffix)&&cityNames.has(name.slice(0,-suffix.length-1)), name);
  }
  print(JSON.stringify({frontier,names:defs.map(d=>d.name)}));
}

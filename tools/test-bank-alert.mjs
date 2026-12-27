import { loadGame } from "./lib/city-node.mjs";
import assert from "node:assert/strict";
{
  const frontier=process.argv[2]==="Frontier";
  const G=loadGame({device:"phone",frontier}),C=G.CBZ,g=C.game;
  g.mode="city";g.state="playing";g.heat=g.wanted=0;C.now=10000;
  const x=100,z=200;
  C.player.pos.set(x,0,z);
  const calls=[];
  C.cityTill={take:()=>({taken:400}),holds:()=>({amount:400})};
  C.cityPoliceDispatch=(x,z,o)=>calls.push({x,z,o});
  let alarms=0;
  C.cityAlarm=()=>alarms++;
  assert.ok(C.cityBankDrawerTake({_drawX:x,_drawZ:z}));
  const advance=()=>{for(let i=0;i<240;i++){C.now+=50;for(const u of C.updaters)if(u.order===32.7)u.fn(.05);}};
  advance();
  assert.equal(alarms,0); assert.equal(g.wanted,0);assert.equal(calls.length,0);
  assert.ok(C.cityWitnessReport({perp:C.player,x,z,type:"armed-robbery",heat:190}));
  assert.equal(calls.length,0);
  advance();
  G.print(frontier?"Frontier":"GangCity","unseen 0, reported",g.wanted,"stars",calls);
  assert.ok(g.wanted>0);assert.equal(calls.length,1);
}

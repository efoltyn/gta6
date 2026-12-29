// Every house in the catalogue, ordered on a real lot, built to the end, walled in, spoken for and pulled down.
// Pure Node: the game's own shell, stair, street door and wall code from index.html.   node tools/test-homes.mjs [frontier]
import assert from "node:assert/strict";
import {loadGame,bootCity} from "./lib/city-node.mjs";
const frontier=process.argv[2]!=="city",G=loadGame({device:"phone",frontier}),C=G.CBZ,A=bootCity(G,{passes:false});
C.game.state="playing";C.game.cash=5e8;
const Z=C.cityZillow,P=C.cityPlots,H=C.homes,K=C.compoundKit,run=(lo,hi,dt)=>{for(const u of C.updaters)if(u.order>=lo&&u.order<=hi)u.fn(dt);};
const lot=Z.landLots().sort((a,b)=>Math.min(b.w,b.d)-Math.min(a.w,a.d))[0];
C.player.pos.set(lot.cx,A.groundHeightAt(lot.cx,lot.cz),lot.cz+30);
assert.ok(Z.buyByLot(lot));run(46.2,46.2,1.1);const plot=P.ofLot(lot);assert.ok(plot,"deed");
const pump=n=>{for(let i=0;i<n;i++){H.skip(40);C.streamOwnTick?.();run(46.4,46.4,.25);}};
const until=(f,m)=>{for(let i=0;i<4000;i++){if(f())return;pump(1);}assert.fail(m);};
let n=0;const kinds=Object.keys(H.catalog);assert.ok(kinds.length>=42);
for(const k of process.env.K?process.env.K.split(","):kinds){
  const S=H.catalog[k],q=H.spec({k,s:H.streetSide(plot)});assert.ok(q);
  // more floors and more ground cost more
  for(let s=S.st[0]+1;s<=S.st[1];s++)assert.ok(H.price(H.spec({k,st:s}))>H.price(H.spec({k,st:s-1})),k+" price by floors");
  assert.ok(H.price(H.spec({k,sz:2}))>H.price(H.spec({k,sz:0})),k+" price by size");
  H.settle(plot,q,lot.cx,lot.cz);const c=H.check(plot,q);if(!c.ok){G.print("skip",k,c.why);continue;}
  const cash=C.game.cash,o=H.order(plot,q);assert.ok(o.ok,k+": "+o.msg);assert.equal(C.game.cash,cash-H.price(q),k+" price paid");
  until(()=>H.standing().some(e=>e.b&&e.q.p>=1&&!e.rise),k+" never got finished");
  const e=H.standing()[0],b=e.b;
  assert.equal(b.storeys,q.st,k+" floors");assert.ok(b.doors.length>0,k+" door");assert.ok(b.windows.length>=q.st*2,k+" windows");
  assert.ok(q.st===1||b.hasHouseStair||b.stairPlan,k+" stairs");assert.ok(S.flats?!b.home:b.home.owned,k+" is a home, and yours (a block of flats is a block)");
  assert.ok(H.worth(lot)>0,k+" is worth something: "+JSON.stringify([H.worth(lot),H.of(lot)]));
  e.lot.demolished=true;pump(1);assert.ok(e.ruin>0&&!H.check(plot,q).ok,k+" builds on its own rubble");      // (the crew and the charges are the live game's)
  until(()=>!H.standing().length,k+" is still there");assert.equal(H.of(lot).length,0);n++;
}
G.print("PASS",n,"of",kinds.length,"houses built and pulled down on",Math.round(lot.w)+" x "+Math.round(lot.d)+" m");assert.ok(process.env.K||n>=kinds.length*.8);
// a sentence is an order
C.player.pos.set(lot.cx+20,A.groundHeightAt(lot.cx,lot.cz),lot.cz+20);
const say=s=>H.hear(s,null),cash=C.game.cash;assert.ok(say("build me a brick ranch with a 3 m steel wall all round and barbed wire"));
assert.ok(C.game.cash<cash);const L=()=>K.piecesOn(plot);assert.ok(L().length>20&&L().some(p=>/^w\.steel\..*\.30\.barb$/.test(p.kind)),"walls: "+[...new Set(L().map(p=>p.kind))]);
assert.ok(say("make the wall 4 metres"));assert.ok(L().some(p=>/^w\.steel\..*\.40\.barb$/.test(p.kind)),"4 m: "+[...new Set(L().map(p=>p.kind))]+" cash "+C.game.cash);
const w5=C.building.defFor("w.steel.plate.40.none"),w2=C.building.defFor("w.steel.plate.20.none");assert.ok(w5.price>w2.price*2.2,"height costs");
assert.ok(say("take the wall down"));assert.equal(L().length,0);G.print("PASS spoken orders");
// a save from before: one plan number a lot becomes the house it was
plot.data.project=1;pump(8);const old=H.of(lot).find(q=>q.k==="walkup");assert.ok(old&&old.k==="walkup"&&old.st===6&&old.p===1&&plot.data.project==null,"an old save keeps its house");until(()=>H.standing().some(e=>e.b&&e.b.storeys===6),"and it stands");G.print("PASS old saves");process.exit(0);

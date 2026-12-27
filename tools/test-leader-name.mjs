// The atlas, phone and visiting head of state must agree about the same person.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier"), phone=process.argv.includes("--phone");
const {CBZ:C,THREE:T,print}=loadGame({frontier,device:phone ? "phone" : "desktop"});
Object.assign(C.game,{mode:"city",state:"playing"});
C.city.arena={root:new T.Group(),lots:[],roads:[],shopLots:[],groundHeightAt:()=>0};
const world=C.cityWorldEnsure();
const Q=frontier && C.frontier.realm, O=C.officials, L=C.cityNpcLedger, P=C.polity;
for(const t of [46.03,46.06,46.08]) C.updaters.filter(u=>u.order===t).forEach(u=>u.fn(.1));
const seat=P.get("republic").office, sid=seat.holder;
const named=n=>assert.match(n,/^\S+\s+\S+/);
const leader=()=>Q ? Q.ruler(0).name : O.identityOf(seat.holder).name;
const before=leader();
named(before);
const original=new Map([...P.officeSids()].map(id=>[id, O.identityOf(id)]));
const walker=name=>{
  const w={name,_parked:true,nameKnown:true,kind:"civilian"};
  C.cityPedStash(w);
  return w._sid;
};
for(let i=0;i<1000;i++)walker("Walker "+i);
const after=leader();
assert.equal(after,before);
assert.equal(L.serialize().ids.length,900);
const copy=o=>JSON.parse(JSON.stringify(o));
const pol=copy(P.serialize()), off=copy(O.serialize());
const empty=()=>L.apply({v:1,ids:[]});
empty();
P.apply(pol);
O.apply(off);
const restored=leader();
assert.equal(restored,before);
for(const [id,who] of original) {
  named(who.name);
  assert.deepEqual(O.identityOf(id),who,id);
}
if(Q) {
  for(let i=0;i<C.frontier.places.length;i++) named(Q.ruler(i).name);
  Q.row(1).over=0;
  assert.equal(Q.ruler(1).name,before);
  Q.row(1).over=null;
}
if(C.headsOfState) assert.equal(C.headsOfState.of("republic").name,before);
seat.holder="player";
if(Q)assert.equal(Q.ruler(0).you,true);
assert(!Object.hasOwn(P.serialize().officers,"player"));
seat.holder=null;
assert.equal(C.headsOfState?.of("republic")??null,null);
assert(!Object.hasOwn(P.serialize().officers,sid));
seat.holder=walker("Morgan Carr");
assert.equal(leader(),"Morgan Carr");
const next=copy(P.serialize());
empty();
P.apply(next);
assert.equal(leader(),"Morgan Carr");
// Version 1 also covers saves predating name storage. Preserve recorded
// contacts, or supply one reproducible name for a completely lost resident.
delete pol.officers;
world.heads={republic:{sid,name:before}};
P.apply(pol);
assert.equal(leader(),before);
delete world.heads.republic;
const old=leader();
named(old);
P.apply(pol);
assert.equal(leader(),old);
assert.equal(O.identityOf("missing").name,"Someone");
pol.rec.republic.office.holder="p100000";
P.apply(pol);
assert(+walker("Ledger Check").slice(1)>100000);
print(JSON.stringify({frontier,phone,before,after,restored,officials:original.size,lands:Q?C.frontier.places.length:0,legacy:old}));

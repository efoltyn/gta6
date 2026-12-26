// node tools/test-boxing-ladder.mjs [Frontier]
import {loadGame} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
let seed=Number(process.env.BOX_SEED)||232;
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const frontier = process.argv.includes("Frontier"), G = loadGame({device:"phone",frontier});
const C=G.CBZ, g=C.game, P=C.player, R=C.arenaRing, K=R.career;
g.mode="city"; g.state="playing"; g.cash=500; C.now=10000;
g.cityWorld={version:2};
C.cityWorldCommit=()=>{}; C.cityWorldMarkDirty=()=>{};
const me = () => K.ladder().find(x=>x.id===-1);
const book = (tough=false) => K.contract(K.booked(tough));

assert.equal(me().rank,12);
assert.equal(new Set(K.ladder().map(f=>f.name)).size,13);
assert.equal(new Set(K.ladder().map(f=>f.style).filter(Boolean)).size,4);
assert.ok(book(true).purse>book().purse);
K.state().streak=15;
assert.equal(K.title(),false);
const warm=book(), pair=K.undercard();
K.scoreCard(pair,"blue","TKO");
assert.equal(K.ladder().find(f=>f.id===pair[1].id).wins,pair[1].wins+1);
assert.deepEqual(warm,book());
assert.equal(K.settle(warm,"loss","UD",3).paid,warm.guarantee);
assert.equal(K.settle(warm,"loss","UD",3),null);
assert.equal(g.cash,500+warm.guarantee);
const split=book(), tied=K.settle(split,"draw","DRAW",3);
assert.ok(tied.paid>split.guarantee && tied.paid<split.purse);
assert.equal(me().draws,1);
const purses=[];
for(let i=0;i<12 && me().rank>0;i++){
  const offer=book(), rank=me().rank;
  assert.equal(offer.title,rank===1);
  if(purses.length) assert.ok(offer.purse>purses.at(-1));
  purses.push(offer.purse);
  assert.equal(K.settle(offer,"win","KO",2).paid,offer.purse);
  assert.ok(me().rank<rank);
  const expected=book();
  g.cityWorld=JSON.parse(JSON.stringify(g.cityWorld));
  assert.deepEqual(expected,book());
}
assert.equal(me().rank,0);assert.ok(K.state().beltBox);
const first=book();
assert.equal(first.rounds,5);
K.settle(first,"win","SD",5);
assert.equal(K.state().boxing.defenses,1);
assert.notEqual(book().opp.id,first.opp.id);
const next=book();
K.settle(next,"loss","TKO",1);
assert.equal(me().rank,1);assert.equal(K.ladder()[0].id,next.opp.id);
assert.equal(K.state().beltBox,false);
assert.equal(K.settle(book(),"loss","DQ",1).paid,0);
assert.equal(K.settle(book(),"loss","RTD",1).paid,0);
assert.equal(me().earnings,g.cash-500);
const history=me();
// Mount the real package, then use the promoter's actual interaction verbs.
g.cityWorld={version:2};
C.city.arena={root:new G.THREE.Group(),regions:[],lots:[],shopLots:[],roads:[]};
C.scene.add(C.city.arena.root);
const pkg = C.games._defs().find(p=>p.id==="boxing"), ctx=C.games.hubCtx("boxing");
ctx.venue.origin={x:0,z:0};
C.scene.add(ctx.venue.group);
const api=pkg.api;
pkg.build(ctx,ctx.venue);
function tick(n=1) {
  for(let i=0;i<n;i++){C.now+=50;pkg.update(ctx,.05);}
}
P.pos.set(2.5,R.deck,6.9);
tick(2);
const cast=api.cast();
for(const p of [cast.fA,cast.fB,cast.ref]) assert(!p._spawnHidden && p.group.visible);
for(const p of [cast.fA,cast.fB]) for(const socket of ["leftHand","rightHand"]) {
  assert(p.char.sockets[socket].getObjectByName("ring-glove"));
}
const act=id=>cast.promoter._iopts.find(o=>o.id==="boxing-promoter-"+id && o.canShow()).onSelect();
act("ask"); const easy=api.offer(); act("step");
assert.ok(api.offer().purse>easy.purse);
act("take");
assert.equal(api.live().phase,"wait");
assert.equal(R.event,"box");

let cheers=0;C.arenaReact=()=>cheers++;
P.pos.set(0,R.y,0);P.hp=P.maxHp=200;
tick(70);
assert.equal(api.live().phase,"round");
assert.equal(api.live().style,book(true).opp.style);
assert.ok(cheers);
cast.fB.meleeHit({weapon:true});
assert.equal(api.live().method,"DQ");
assert.equal(me().losses,1);
tick(300);
assert.equal(R.event,null);
P.pos.set(2.5,R.deck,6.9);
C.nightAmount=0;
tick(150);
assert.equal(api.live().kind,"card");
assert.ok(R.undercard);
const strike=C.updaters.find(u=>u.order===86 && String(u.fn).includes("clock"));
assert.ok(strike);
for(let i=0;i<5200&&!api.live().over;i++){
  tick();
  for(const a of [cast.fA,cast.fB]){
    C.animChar(a.char,false,.05);
    a.group.updateMatrixWorld(true);
  }
  strike.fn(.05);
}
assert.ok(api.live().landed[0]+api.live().landed[1]>0);
assert.ok(api.live().over);
assert.equal(K.state().boxing.cards,1);
P.pos.set(170,R.deck,0);tick();
assert.ok(!R.undercard);
G.print({frontier,purses,history,cheers,matinee:api.live().method,landed:api.live().landed});

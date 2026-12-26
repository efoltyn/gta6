import {loadGame,bootCity} from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const frontier=process.argv.includes("Frontier") || process.argv.includes("--frontier");
const G=loadGame({device:"phone",frontier}),C=G.CBZ,g=C.game;
const A=bootCity(G,{passes:false});
g.state="playing";C.cityPoliceForceReset();
const S=C.cityPrecinctSite?.(),pc=C.cityPoliceStation?.();
G.print("station",S?.x,S?.z,pc?.x,pc?.z,!!C.cityPoliceFleet,C.landAt?.(S?.x,S?.z));
const tick=(order,dt)=>C.updaters.filter(u=>u.order===order).forEach(u=>u.fn(dt));
const p=C.player.pos;
p.set(S.x,.12,S.z+18);C.camera.position.copy(p);
if(C.slice?.stream&&C.streamTick)for(let i=0;i<900&&!C.streamTick(true,40);i++);
tick(32.94,.1);
for(let i=0;i<6;i++)tick(34.94,.3);
const fleet=C.cityPoliceFleet();
G.print("reserve",fleet.available,fleet.slots.map(s=>[s.id,s.ready,s.car?.pos.x,s.car?.pos.z]));
assert.equal(fleet.available,4);
const x=S.x+90,z=S.z+32;
const actor={pos:{x,y:0,z}};
C.netFugitives=()=>[{id:"guest",x,z,actor,wanted:2}];
C.netWanted=()=>2;
const B=C.carBomb;
C.cityWorldEnsure();g.cash=5000;
const lot=A.gunShopLot||A.lots.find(l=>l?.building?.gunstore);
// bootCity does not advance the vendor shift. Use the game's vendor
// and gun wall for all four purchases, then walk the parked car records.
assert.ok(lot?.building?.gunstore);
if(!lot.building.vendor)C.cityPostVendor(lot);
const price=C.cityEcon.buyPrice("Car Bomb");
for(let i=0;i<4;i++)assert.ok(C.cityGunstoreBuy("Car Bomb"));
assert.equal(g.cash,5000-price*4);
assert.equal(C.cityEcon.count("Car Bomb"),4);
G.print("gun shop",C.gunStores()[0].name,"cash",g.cash);
const armed=fleet.slots.filter(s=>!s.van);
for(const {car} of armed){
  p.set(car.pos.x+1.8,car.pos.y||0,car.pos.z);
  assert.ok(B.plant(car));
}
assert.equal(C.cityEcon.count("Car Bomb"),0);
p.set(S.x,.1,S.z+100);
const first=C.cityPoliceDispatch(x,z,{suspectId:"guest",actor,stars:2,alarm:true});
G.print("result",C.cityPoliceFleet().available,C.cityPoliceFleet().lost,armed.map(({car})=>[car._exploded,car._onFire]),g.wanted,first?.unit?._fleetId);
assert.equal(C.cityPoliceFleet().available,0);
assert.equal(C.cityPoliceFleet().lost,4);
assert.ok(armed.every(q=>q.car._exploded && q.car.dead && !B.armed(q.car)));
assert.equal(g.wanted,5);
assert.ok(!first?.unit || !armed.some(q=>q.car===first.unit));

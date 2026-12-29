// Land between players (src/net/netland.js): who gets a lot, what is told of it, what is taken in, and that nobody's place is lost.
// Pure Node, the real plots, houses, walls and market; the room is a list of what was sent.   node tools/test-net-land.mjs
import assert from "node:assert/strict";
import {loadGame,bootCity} from "./lib/city-node.mjs";
const G=loadGame({device:"phone",frontier:true}),C=G.CBZ,A=bootCity(G,{passes:false});C.game.state="playing";C.game.cash=5e8;
const net=C.net,Z=C.cityZillow,P=C.cityPlots,H=C.homes,K=C.compoundKit,L=C.netLand,wait=ms=>{return G.play(Math.ceil(ms/16.7)+5);};assert.ok(L,"netland is loaded");
let sent=[];net.send=o=>sent.push(JSON.parse(JSON.stringify(o)));net.sendEv=o=>{o.t="ev";net.send(o);};
const run=(list,lo,hi,dt)=>{for(const u of list)if(u.order>=lo&&u.order<=hi)u.fn(dt);},beat=(n=1)=>{for(let i=0;i<n;i++){run(C.updaters,46.2,46.4,1.1);run(C.always,48.92,48.92,.3);}};
const hear=(id,o)=>{for(const f of net._evHandlers.land)f(Object.assign({t:"ev",e:"land",id},JSON.parse(JSON.stringify(o))));};
const lots=Z.landLots().sort((a,b)=>Math.min(b.w,b.d)-Math.min(a.w,a.d)),key=l=>"plot:"+Math.round(l.cx)+","+Math.round(l.cz);
const go=l=>C.player.pos.set(l.cx+15,A.groundHeightAt(l.cx,l.cz),l.cz+15),kinds=k=>[...new Set(L.pieces(k).map(p=>p.kind))].join();
const built=()=>{for(let i=0;i<500&&H.standing().some(e=>e.q.p<1||e.rise);i++){H.skip(60);run(C.updaters,46.4,46.4,.25);}};
const [a,b,c]=lots,room=(me,host)=>{net.active=true;net.id=me;net.hostId=host;net.players.clear();net.players.set(me===1?2:1,{id:me===1?2:1,name:"Sam"});};
// ---- alone: a house and a wall on lot a
go(a);assert.ok(Z.buyByLot(a));beat(2);const paid=Z.listingForLot(a).boughtAt;assert.ok(H.hear("build me a log cabin with a 2 m stone wall all round",null));built();
const n=L.pieces(key(a)).length,mineKinds=kinds(key(a));assert.ok(n>20);assert.equal(sent.length,0,"alone, nothing is said");
// ---- a visitor: the host has lot a too, with a house of his own
room(2,1);beat();await wait(2700);const all=sent.find(m=>m.op==="all"&&m.k===key(a));assert.ok(all&&all.h.length===1&&Object.values(all.w).flat().length===n,"he says what stands on his lot");assert.ok(sent.some(m=>m.op==="ask"));
const cash=C.game.cash;hear(1,{op:"no",k:key(a),n:"Sam"});assert.ok(!P.ofLot(a),"the host's stands here");assert.equal(C.game.cash,cash,"no refund: his is put by");assert.equal(L.pieces(key(a)).length,0);
hear(1,{op:"all",k:key(a),h:[{id:"x1",k:"hacienda",x:0,z:0,s:0,p:1,c:9000}],g:all.g,w:{"w.brick.red.30.razor":Object.values(all.w)[0].slice(0,9)}});
assert.equal(L.of(a).n,"Sam");assert.ok(!Z.canBuyLot(a)&&Z.buyByLot(a)!==true,"it is Sam's");assert.equal(kinds(key(a)),"w.brick.red.30.razor");beat(2);built();assert.ok(H.standing().some(e=>e.q.k==="hacienda"&&!e.mine));
// what I do to his wall he hears, what he says of it I see
sent=[];const w=L.pieces(key(a))[0],at=[w.gridPos.gx,w.gridPos.gy,w.gridPos.gz,w.rot,w.kind];C.structDamage.hit(w.id,30,"vehicle",{x:w.pos.x,y:1,z:w.pos.z,dx:1,dz:0,v:9});beat(2);
const d=sent.find(m=>m.op==="dmg");assert.ok(d&&d.a===30&&d.p.join()===at.join(),"a car in his wall is told");hear(1,{op:"st",k:key(a),r:[at.concat(.4)]});assert.ok(Math.abs(w.hp/w.maxHp-.4)<.01);
hear(1,{op:"off",k:key(a),r:[at.concat(0)]});assert.equal(L.pieces(key(a)).length,8);
// nobody speaks for land that is not his
hear(3,{op:"off",k:key(a),r:[at]});hear(3,{op:"gone",k:key(a)});assert.ok(L.of(a),"a third player cannot give it away");
hear(1,{op:"all",k:key(b),h:[{id:"../x",k:"hacienda"},{id:"y",k:"no such house"}],g:[0,0,0],w:{"no.such.wall":[[0,0,0,0,0,1]],"w.brick.red.30.razor":[["a",0,0,0]]}});assert.equal(L.pieces(key(b)).length,0,"nonsense is not built");hear(1,{op:"gone",k:key(b)});
// ---- a lot bought here and lost to a faster hand: the money comes back
go(c);const before=C.game.cash;assert.ok(Z.buyByLot(c));beat(2);assert.ok(sent.some(m=>m.op==="all"&&m.k===key(c)));hear(1,{op:"no",k:key(c),n:"Sam"});assert.ok(!P.ofLot(c));assert.equal(C.game.cash,before,"every dollar back");
// ---- home again: what he had is as he left it
net.active=false;beat(12);assert.ok(P.ofLot(a),"the deed");assert.equal(Z.listingForLot(a).boughtAt,paid);assert.equal(kinds(key(a)),mineKinds);assert.equal(L.pieces(key(a)).length,n);beat(3);built();assert.deepEqual(H.standing().map(e=>[e.q.k,e.mine]),[["cabin",true]]);
// ---- the host: he keeps the list
sent=[];room(1,1);beat();await wait(2700);sent=[];hear(2,{op:"all",k:key(a),h:[],g:0,w:{}});assert.ok(sent.some(m=>m.op==="no"&&m.to===2&&m.k===key(a))&&P.ofLot(a),"second comes second");
hear(2,{op:"all",k:key(b),h:[],g:0,w:{}});assert.equal(L.of(b).id,2);net.players.set(5,{id:5,name:"Kim"});sent=[];hear(5,{op:"all",k:key(b),h:[],g:0,w:{}});assert.ok(sent.some(m=>m.op==="no"&&m.to===5&&m.n==="Sam")&&L.of(b).id===2);
sent=[];go(a);Z.sell(Z.listingForLot(a).id);beat(2);assert.ok(sent.some(m=>m.op==="gone"&&m.k===key(a)));assert.ok(L.pieces(key(a)).length===n,"what stands there stays");
G.print("PASS land between players");process.exit(0);

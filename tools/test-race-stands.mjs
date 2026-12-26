// node tools/test-race-stands.mjs [--desktop] [--frontier]
// Real 3D venue + shared crowd store with a controlled clock, no renderer.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const device=process.argv.includes("--desktop")?"desktop":"phone",frontier=process.argv.includes("--frontier");
const G=loadGame({device,frontier}),C=G.CBZ,T=G.THREE,R=C.race;
C.game.mode="city";
const v=R.venue.build(T,R.core,{quality:device==="phone"?"low":"high",surroundings:false});
const {seats}=v,cap=C.crowds.cap(),S=R.session.create({field:10,auto:true});
S.begin(); S.phase="race"; const board=S.board();
const screen=v.group.getObjectByName("jumbo")?.material?.map;
const state={excite:0,board,trigger:0,focusS:0,flag:"green"};
v.update(.05,state);
const baseVersion=screen?.version;
const sectors=Array(16).fill(0);
let live=0,activeLook=new Set();
for(let i=0;i<seats.n;i++)if(seats.row(i)>=0) {
  const p=R.core.nearest(seats.x[i],seats.z[i]);
  sectors[Math.floor(p.s/R.core.DIMS.L*16)]++;
  assert.equal(C.crowds.life(seats.row(i)),C.crowds.ALIVE);
  activeLook.add(seats.look[i]);live++;
}
assert(live===seats.group().count()&&live<=cap);
assert(Math.min(...sectors)>live/32);
assert(activeLook.size>=150);
function share(test){
  let n=0,c=0;
  for(let i=0;i<seats.n;i++)if(seats.row(i)>=0 && test(seats.sector[i])){
    n++;if(seats.cheering[i])c++;
  }
  return +(c/n).toFixed(3);
}
const quiet=share(()=>true);
state.excite=.95;state.trigger++;
v.update(.16,state);
const near=share(s=>s===0||s===31),far=share(s=>s===16||s===15);
assert(near>far+.32);
for(let i=0;i<18;i++)v.update(1/30,state);
const cheer=share(()=>true);
assert(cheer>quiet+.35);
assert.equal(screen?.version,baseVersion);
state.excite=0;
for(let i=0;i<100;i++)v.update(1/30,state);
const settled=share(()=>true);
assert(settled<quiet+.04);
if(screen)assert(screen.version>baseVersion);
const before=C.crowds.room();
v.dispose();assert.equal(C.crowds.room(),before+live);
G.print(JSON.stringify({device,frontier,cap,live,sectors,looks:activeLook.size,quiet,near,far,cheer,settled,screen:!!screen}));

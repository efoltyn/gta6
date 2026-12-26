import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const {CBZ:C, THREE:T,print}=loadGame({device:process.argv.includes('--desktop')?'desktop':'phone'});
const root=new T.Group();
C.scene.add(root);
C.game.mode="city"; C.game.state="playing";
C.city.arena={root,minX:-1000,maxX:1000,minZ:-1000,maxZ:1000,lots:[],roads:[],shopLots:[]};
C.qualityLevel=process.argv.includes('--low') ? 0 : 2;
const V = C.arenaVenue.build({root,cx:0,cz:0,py:0,focus:{x:0,z:0},liveSeats:42,
  floorSeatRings:[{x:0,z:-21,r0:9.1,rings:1},{x:0,z:21,r0:9.4,rings:1}]});
assert.equal(V.seatSlots.length,42);
assert.equal(V.floorSlots.filter(s=>s._live).length,12);
let aisle=100, sep=100;
for(const s of V.floorSlots){
  const dx=Math.abs(s.x),dz=Math.abs(Math.abs(s.z)-21);
  aisle=Math.min(aisle,dx,dz);
  assert(Math.hypot(dx,dz)>9);
  for(const q of V.floorSlots) if(q!==s) sep=Math.min(sep,Math.hypot(q.x-s.x,q.z-s.z));
}
assert(aisle>1.3 && sep>.85);
V.crowdFill(.95,true);
const state=V.crowdState();
assert(state.shown>=200);
V.tick(8,.02);
V.react(.98,0);
V.tick(8,.05);
assert.equal(V.crowdState().reactions.filter(x=>x>0).length,1);
V.tick(8,.43);
assert(V.crowdState().reactions.every(x=>x>0));
V.tick(8,2.2);
assert(V.crowdState().reactions.every(x=>!x));
V.board("TITLE   RD 3 / 5   1:04","YOU  vs  Deano Paxton","LANDED    18    /    19");
V.tick(8,1);
print("PASS walk lanes",aisle,"seat separation",sep,"seats",V.metrics.seats,"floor seats",V.floorSlots.length,"crowd",state.shown,"waves",V.crowdState().reactions);

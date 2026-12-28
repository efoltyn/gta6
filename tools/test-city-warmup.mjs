// Exercise cold preparation without launching a browser or building a whole map.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier");
const {CBZ:C,print,errors}=loadGame({device:frontier?"phone":"desktop",frontier});
C.game.mode="city";
C.game.state="playing";
C.cardUp=2;
C.player.pos.set(0,0,0);
const floor=C.floorAt;
const sceneCount=C.scene.children.length;
C.beforePlayDrop();
C.beforePlay(C.collapse.dryRun);
assert(C.beforePlayStep());
assert(C.beforePlayStep());
assert.notEqual(C.floorAt,floor);
C.beforePlayDrop();
assert.equal(C.floorAt,floor);
assert.equal(C.scene.children.length,sceneCount);
assert.equal(C.beforePlayStep(),0);

const mug=C.always.find(h=>h.order===97.3 && h.fn.name==="step");
let waiting=false, finish;
const renderer={setPixelRatio(){},setClearColor(){},setViewport(){},setSize(){},
  render(){},domElement:document.createElement("canvas"),
  compileAsync(){waiting=true;return new Promise(r=>{finish=r});}};
C.cityPortraitRenderer=()=>renderer;
globalThis.createImageBitmap=async canvas=>canvas;
const photo=C.cityMugshotOrder({},{w:120,h:136,frame:"bust",clear:true}).ask();
assert.equal(photo.canvas,null);
for(let i=0;i<50&&!waiting;i++)mug.fn();
assert(waiting);
const clock=performance.now;
let polls=0;
performance.now=()=>{polls++;return clock()};
mug.fn();
performance.now=clock;
assert(polls<15,"portrait queue busy-polls pending shader promise");
finish();
await Promise.resolve();
for(let i=0;i<50&&!photo.canvas;i++){mug.fn();await Promise.resolve();}
assert(photo.canvas);

const orig=C.animChar;
let poses=0;
C.animChar=(...args)=>{poses++;return orig(...args);};
const crowd=C.crowdGPU,B=crowd.bake();
C.animChar=orig;
assert(poses>0 && poses<10000);
assert.equal(B.height,2*crowd.clips().reduce((sum,id)=>sum+crowd.clip(id).n,0));
assert(B.data.every(Number.isFinite));
for(const body of B.bodies){
  assert.equal(body.lod.length,5);
  for(const m of body.lod){
    assert.equal(m.verts*3,m.position.length);
    assert.equal(m.tris*3,m.index.length);
    assert(m.index.every(i=>i<m.verts));
    assert(m.position.every(Number.isFinite));
  }
}
for(const id of ["walk","run","walk7","phoneWalk","limp","rifleRun"])assert(crowd.clip(id).radPerM>0);
const before=performance.now(),ids=["sidearm","smg","carbine","ak47","shotgun"];
for (const id of ids) assert(C.gunHold.prepare(id));
C.gunHold.prepared();
const weaponMs=performance.now()-before;
let built=0;
const MC=C.makeCharacter;
C.makeCharacter=(...args)=>{built++;return MC(...args);};
for(const id of ids) assert(C.gunHold.prepare(id));
C.makeCharacter=MC;
C.gunHold.prepared();
assert.equal(built,0,"duplicate warmups should not build another body");
assert.deepEqual(errors,[]);
print({frontier,polls,crowdMs:B.ms,poses,rows:B.height,verts:crowd.audit().verts,weaponMs:Math.round(weaponMs)});

// Exercise the mobile buffer ledger with the actual scene walk and synthetic draw stamps.
// node tools/test-buffer-age.mjs
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {fakeGL,fakeCanvas} from "./lib/fake-gl.mjs";

const src = readFileSync("src/core/heldpack.js", "utf8");
const stream = readFileSync("src/core/citystream.js", "utf8");
const reuploadable = Function(stream.slice(stream.indexOf("function hasArray("),
  stream.indexOf("CBZ.geoReuploadable =")) + "return reuploadable")();
const node = geometry => ({geometry, visible:true, layers:{mask:1}, children:[]});
const attr = () => {const array=new Float32Array([5,4,3]);return {usage:35044, array, _cbzArr:array, itemSize:3, version:1, _cbzUploaded:true}};
const batch = readFileSync("src/core/batch.js","utf8"), rawArray = Function(batch.slice(batch.indexOf("CBZ.rawArray ="),batch.indexOf("function goDrop(a)")).replace("CBZ.rawArray =","return"))();

function world(fps, tight=2) {
  let ms=0, forgotten=0;
  const card={}, doc={hidden:false};
  const C={isMobileDevice:true, arrayDoor:{}, rawArray, game:{state:"playing"}, scene:node(),
    gpuOnlyStats:{tick:0}, geoReuploadable:reuploadable, streamJobs:[],
    net:{active:true}, batchQueueEvict(){assert.fail("requested a GPU readback")}};
  const w={CBZ:C,__cbzCard:card};
  Function("window","self","document","performance","setInterval","Worker",src)(
    w,w,doc,{now:()=>ms},()=>{},undefined);
  C.memory.tight=tight;
  const k={forget(g){
    forgotten++;
    for (const a of Object.values(g.attributes).concat(g.index)) {
      if(a?._cbzOn)card.take(a._cbzOn,a);
    }
  }};
  function put(g,o=null) {
    card.g=g;card.o=o;
    for (const a of Object.values(g.attributes).concat(g.index)) {
      if(a&&!a._cbzOn)card.put({size:1<<20,at:card.t,k},a);
    }
  }
  function mesh(a=attr(),o) {
    const g={attributes:{position:a},index:attr(),dispose(){assert.fail("disposed gameplay geometry")}};
    put(g,o);
    return g;
  }
  function tick(dt=1000/fps) { ms+=dt;C.gpuOnlyStats.tick++;C.held.frame(dt/1000); }
  function seconds(n){for(let i=0;i<Math.round(n*fps);i++)tick();}
  tick();
  return {C,mesh,card,put,tick,seconds,doc,get count(){return forgotten;}};
}

for(const fps of [10,15,60]){
  const w=world(fps),d=w.mesh(),p=w.mesh();
  w.C.streamJobs.push({state:"parked",objs:[{o:node(p)}]});
  w.seconds(4.8);assert.equal(w.count,0);
  w.seconds(.4);assert.equal(w.count,1);
  assert.equal(d.index._cbzOn,null);assert.ok(p.index._cbzOn);
  w.seconds(2);assert.equal(w.count,2);
  assert.equal(w.C.held.card().mb,0);
  assert.equal(d.attributes.position._cbzUploaded,false);
  assert.deepEqual(Array.from(d.attributes.position.array),[5,4,3]);
  w.put(d);w.C.scene.children.push(node(d));
  w.seconds(6);assert.equal(w.count,2);
  assert.equal(w.C.held.card().mb,2);
  console.log(fps+" fps: cold mesh and parked mesh retired, return preserved");
}

{
  const w=world(15),g=w.mesh();
  w.seconds(3);w.tick(90000);w.doc.hidden=true;w.seconds(2);w.doc.hidden=false;
  w.C.game.state="paused";w.seconds(4);w.C.game.state="playing";
  w.C.cardUp=true;w.seconds(2);w.C.cardUp=false;
  w.seconds(1);assert.equal(w.count,0);
  g.index._cbzOn.at=w.card.t;
  w.seconds(4);assert.equal(w.count,0,"a recently used index protects the whole geometry");
  w.seconds(1.2);assert.equal(w.count,1);
}

{
  const w=world(15);
  w.C.scene.children.push(node(w.mesh()),{...node(w.mesh()),visible:false});
  w.mesh({...attr(),_cbzGO:true,_cbzArr:null});
  w.mesh({...attr(),usage:35048});
  w.mesh({...attr(),_cbzSheet:true});
  w.mesh({...attr(),_cbzPack:true});
  w.mesh({...attr(),_cbzPkIndex:true});
  w.mesh({...attr(),isInstancedBufferAttribute:true});
  w.mesh(attr(),{dispose(){assert.fail("disposed a pool")}});
  const sibling=w.mesh();sibling.index._cbzOn.g={};
  const alias=w.mesh();
  w.C.streamJobs.push({state:"parked",objs:[{o:node(alias)}]});
  w.C.scene.children.push(node({attributes:{position:alias.attributes.position}}));
  const lazy=attr();lazy._cbzArr=null;lazy._cbzMake=()=>{};Object.defineProperty(lazy,"array",{get(){assert.fail("forced a lazy read")}});
  w.mesh(lazy);
  const sleeping=w.mesh({...attr(),_cbzHeld:true,_cbzZ:{n:3},array:null});
  w.seconds(8);
  assert.equal(w.count,1);
  assert.equal(sleeping.index._cbzOn,null);
  assert.equal(w.C.held.stats.cold,1);
  w.C.resetCardBuffers();assert.equal(w.C.held.card().mb,0);
}

{
  const w=world(15,0);
  w.mesh();w.seconds(9);assert.equal(w.count,0);
  w.seconds(2);assert.equal(w.count,1);
}
// Drive the real renderer's allocation, VAO removal and reupload code.
// Only the graphics driver is simulated. The original JS object must survive.
{
  globalThis.self=globalThis;
  const T=createRequire(import.meta.url)("../src/vendor/three.r187.js");
  const gl=fakeGL({parallel:false}),renderer=new T.WebGLRenderer({canvas:fakeCanvas(gl),context:gl});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.1,100);
  const C={isMobileDevice:true,arrayDoor:{},rawArray,scene,camera,renderer,game:{state:"playing"},
    gpuOnlyStats:{tick:0},geoReuploadable:reuploadable};
  let now=0,calls=0;
  Function("window","self","document","performance","setInterval","Worker","THREE",src)(
    {CBZ:C,THREE:T},globalThis,{},{now:()=>now},()=>{},undefined,T);
  C.memory.tight=2;
  const frame=()=>{now+=100;C.gpuOnlyStats.tick++;C.held.frame(.1);renderer.render(scene,camera);};
  const g=new T.BoxGeometry(),o=new T.Mesh(g,new T.MeshBasicMaterial());
  const indices=g.index.array.slice();
  g.addEventListener("dispose",()=>assert.fail("live geometry disposed"));
  gl.drawElements=()=>calls++;
  gl.getBufferSubData=()=>assert.fail("unexpected readback");
  o.position.z=-4;scene.add(o);frame();
  const initial=C.held.card();
  assert.ok(initial.mb>0&&initial.buffers===4&&calls===1);
  scene.remove(o);
  for(let i=0;i<55;i++)frame();
  assert.equal(C.held.card().mb,0);assert.equal(C.held.stats.cold,1);
  assert.equal(C.held.stats.coldBytes,initial.mb*1048576);
  scene.add(o);frame();
  assert.equal(C.held.card().mb,initial.mb);
  assert.equal(C.held.card().buffers,initial.buffers);
  assert.equal(calls,2);assert.deepEqual(g.index.array,indices);
}
console.log("PASS active time, shared attributes, no readbacks, original mesh drawn again");

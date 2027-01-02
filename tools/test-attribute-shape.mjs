import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {fakeGL,fakeCanvas} from "./lib/fake-gl.mjs";
const file = f => readFileSync("src/core/"+f+".js", "utf8").replace("CBZ.held = { stats:", "CBZ.cold = (h) => { zR[h._cbzZ] = null; }; CBZ.held = { stats:");
const T = createRequire(import.meta.url)("../src/vendor/three.r187.js");
globalThis.self=globalThis;
const gl=fakeGL({parallel:false}),renderer=new T.WebGLRenderer({canvas:fakeCanvas(gl),context:gl});
globalThis.WebGL2RenderingContext=class { static [Symbol.hasInstance](g){return g===gl} };
const C=globalThis.CBZ={isMobileDevice:true, scene:new T.Scene(),camera:new T.PerspectiveCamera(50,1,.1,100),CONFIG:{},renderer,net:{active:true},steps:fn=>(...args)=>{for(const _ of fn(...args)){}},pacer:()=>()=>false};
const stream=file("citystream");
const reuploadable=Function(stream.slice(stream.indexOf("function hasArray("),stream.indexOf("CBZ.geoReuploadable ="))+"return reuploadable")();

const pre=new T.BufferAttribute(new Float32Array(720),3);
for (const f of ["heldpack","batch"]) Function("window","self","document","THREE","setInterval","Worker","addEventListener",file(f))({CBZ:C,THREE:T},globalThis,{},T,()=>{},undefined,()=>{});
const own=(a)=>Object.prototype.hasOwnProperty.call(a,"array");
assert.equal(Object.getOwnPropertyDescriptor(T.BufferAttribute.prototype,"array").get, C.arrayDoor.get);
const a=new T.BufferAttribute(new Float32Array(720),3);
const g=new T.BufferGeometry();g.setAttribute("position",a);
const v=a.array;
assert(!a._cbzHeld&&a._cbzSeen===undefined);
assert.equal(C.rawArray(a),v);
assert(!own(a)&&!own(pre));
a.array=undefined;assert(!reuploadable(g));
a.array=null;assert(!reuploadable(g));
a.array=v;assert(reuploadable(g));
a.setXYZ(3,4,5,6);assert.equal(a.getY(3),5);
const b=a.clone();b.setY(3,77);assert.equal(a.getY(3),5);
const small=new T.BufferAttribute(new Uint16Array(30),1);
assert(C.gpuOnlyAttrs({attributes:{small,pre}},["small","pre"])===2);
assert(small._cbzGO&&pre._cbzGO);
small.array[4]=931;assert.equal(small.getX(4),931);
assert.equal(C.gpuOnlyStats.reads,0);
C.held.rest(a,3);assert(a._cbzHeld&&a.array===v);
const obj=new T.Mesh(g,new T.MeshBasicMaterial());C.scene.add(obj);
C.held.all(C.scene,true);assert(a._cbzZ&&!a._cbzArr);assert(reuploadable(g));
assert(!C.rawArray(a));assert(a._cbzZ);
C.cold(a);assert.equal(a.getY(3),5);assert(!a._cbzZ);
for (const value of [new Float32Array(0),undefined]) {
 const lazy=new T.BufferAttribute(value,3);let made=0;
 lazy.array=null;lazy._cbzMake=()=>{made++;return new Float32Array([1,2,3])};
 assert(!C.rawArray(lazy)&&reuploadable({attributes:{position:lazy}})&&!C.gpuOnlyAttrs({attributes:{lazy}},["lazy"]));
 assert.equal(made,0);
 assert.equal(lazy.array[2],3);assert.equal(lazy.array,C.rawArray(lazy));assert.equal(made,1);
 const set=new T.BufferAttribute(value,3);set._cbzMake=()=>{throw Error("made after it was set")};set._cbzDelta={};
 set.array=v;assert(set.array===v&&!set._cbzDelta&&!own(set)&&!own(lazy));
}
console.log("PASS raw, small, pre-hook, GPU-only, lazy, cold pack, reupload, detached source and clone independence")

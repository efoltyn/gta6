import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {fakeGL,fakeCanvas} from "./lib/fake-gl.mjs";
const file = f => readFileSync("src/core/"+f+".js", "utf8");
const T = createRequire(import.meta.url)("../src/vendor/three.r187.js");
globalThis.self=globalThis;
const gl=fakeGL({parallel:false}),renderer=new T.WebGLRenderer({canvas:fakeCanvas(gl),context:gl});
globalThis.WebGL2RenderingContext=class { static [Symbol.hasInstance](g){return g===gl} };
const C=globalThis.CBZ={isMobileDevice:true, scene:new T.Scene(),camera:new T.PerspectiveCamera(50,1,.1,100),CONFIG:{},renderer,net:{active:true},steps:fn=>(...args)=>{for(const _ of fn(...args)){}},pacer:()=>()=>false};
const stream=file("citystream");
const reuploadable=Function(stream.slice(stream.indexOf("function hasArray("),stream.indexOf("CBZ.geoReuploadable ="))+"return reuploadable")();

const pre=new T.BufferAttribute(new Float32Array(720),3);
for (const f of ["heldpack","batch"]) Function("window","self","document","THREE","setInterval","Worker","addEventListener",file(f))({CBZ:C,THREE:T},globalThis,{},T,()=>{},undefined,()=>{});
assert.equal(T.BufferAttribute.cbzDoor, C.arrayDoor);
const a=new T.BufferAttribute(new Float32Array(720),3);
const g=new T.BufferGeometry();g.setAttribute("position",a);
const v=a.array;
assert(!a._cbzHeld&&a._cbzSeen===undefined);
assert.equal(C.arrayDescriptor(a,"array").value,v);
assert.equal(Object.getOwnPropertyDescriptor(a,"array").get, C.arrayDoor.get);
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
assert(!C.arrayDescriptor(a,"array").value);assert(a._cbzZ);
a._cbzZ.r={deref:()=>undefined};assert.equal(a.getY(3),5);assert(!a._cbzZ);
for (const value of [new Float32Array(0),undefined]) {
 const lazy=new T.BufferAttribute(value,3);
 assert(!Object.getOwnPropertyDescriptor(lazy,"array").get);
 Object.defineProperty(lazy,"array",{get(){throw Error("opened on inspection")}});
 assert(!C.arrayDescriptor(lazy,"array").value);
 assert(reuploadable({attributes:{position:lazy}}));
}
console.log("PASS raw, small, pre-hook, GPU-only, lazy, cold pack, reupload, detached source and clone independence")

// Use the renderer's real WebGLAttributes and an in-memory WebGL buffer
// store. Confirm both old and new vertex data survive a page doubling.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {fakeGL, fakeCanvas} from "./lib/fake-gl.mjs";
globalThis.self = globalThis;
const T = createRequire(import.meta.url)("../src/vendor/three.r187.js");
function exercise(src, phone, check) {
  const gl = fakeGL(), renderer = new T.WebGLRenderer({canvas: fakeCanvas(gl), context: gl});
  const store = new Map(), bound = new Map(), card = self.__cbzCard;
  let payload = 0, reserved = 0, ledger = 0;
  const view = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  gl.bindBuffer = (target, b) => bound.set(target, b);
  gl.bufferData = (target, x) => {
    if (typeof x === "number") { reserved += x; store.set(bound.get(target), new Uint8Array(x)); }
    else { payload += x.byteLength; store.set(bound.get(target), view(x).slice()); }
  };
  gl.bufferSubData = (target, i, x) => store.get(bound.get(target)).set(view(x), i);
  gl.copyBufferSubData = (a,b,i,j,n) => store.get(bound.get(b)).set(store.get(bound.get(a)).subarray(i,i+n),j);
  gl.deleteBuffer = b => store.delete(b);
  if (phone) {
    card.put = d => { ledger += d.size; };
    card.take = d => { ledger -= d.size; };
    card.resize = (d, n) => { ledger += n - d.size; d.size = n; };
  }
  const CBZ = {CONFIG: {}, renderer, deviceClass: phone ? "phone" : "desktop", isMobileDevice: phone};
  const source = src.replace("wrap(CBZ.renderer);", "SH.gl = CBZ.renderer.getContext(); CBZ.test = {growPage,writePage,pageThere};");
  new Function("window", source)({CBZ, THREE:T});
  const {growPage, writePage, pageThere} = CBZ.test, list = self.__cbzGLAttr.get(gl);
  const page = {kind: {attrs: [["glow", 3]]}, cap: 0, g: new T.BufferGeometry()};
  const start = phone ? 32768 : 131072, end = phone ? 40960 : 262144;
  growPage(page, start);
  const samples = {position: new Float32Array([1,2,3]), normal: new Int8Array([-41,5,0,0]),
    color: new Uint16Array([100,23456,65535,88]), glow: new Float32Array([0.25,0.5,1])};
  for (const [key, x] of Object.entries(samples)) writePage(page.g.attributes[key], start-1, x, x.length);
  growPage(page, start+1);
  assert.equal(page.cap, end);
  assert(pageThere(page));
  assert.equal(store.size, 4);
  for (const [key, x] of Object.entries(samples)) {
    const a = page.g.attributes[key], data = list.get(a), bytes = store.get(data.buffer);
    assert.equal(a.count, end);
    assert.equal(data.size, end * x.byteLength);
    assert.equal(bytes.length, data.size);
    assert.deepEqual(bytes.subarray((start-1)*x.byteLength,start*x.byteLength),view(x));
    writePage(a, end-1, x, x.length);
    assert.deepEqual(bytes.subarray((end-1)*x.byteLength),view(x));
  }
  if (phone) assert.equal(ledger, end*36);
  if (check) { assert.equal(reserved, (start+end)*36); assert(payload<64); }
  card.put = card.take = card.resize = null;
  return {payload, reserved, ledger};
}
const before = process.argv.find(s=>s.startsWith("--before="))?.slice(9);
if (before) console.log(before, exercise(execFileSync("git",["show",before+":src/core/drawpack.js"],{encoding:"utf8"}), false, false));
const src = readFileSync(new URL("../src/core/drawpack.js", import.meta.url), "utf8");
console.log("desktop", exercise(src, false, true), "phone", exercise(src, true, true));

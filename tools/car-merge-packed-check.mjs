#!/usr/bin/env node
/* tools/car-merge-packed-check.mjs — A PARKED CAR MERGES WHATEVER BECAME OF ITS PARTS.

   A phone run threw "Cannot read properties of null (reading '0')" out of
   city/carinstances.js buildMergedCarGeo: the streamer had packed the parts'
   vertex arrays away. Cuts that function (mergedCarGeo, in steps now) and its guard out of the file, and the
   streamer's own pack and expand out of core/citystream.js, and merges:
   plain parts, packed parts (they must come back, to the packing's precision)
   and a part whose arrays only the graphics card has (no merge, no throw). */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { createRequire } from "node:module"; import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
let fails = 0; const ok = (c, n, i) => { if (!c) fails++; console.log((c ? "  ok   " : "  FAIL ") + n + (i ? "  (" + i + ")" : "")); };
const cut = (s, from, to) => { const a = s.indexOf(from), b = s.indexOf(to, a); if (a < 0 || b < 0) throw new Error("cannot find " + from); return s.slice(a, b); };
const sb = { console, Math, Float32Array, Int16Array, Int8Array, Uint8Array, Uint16Array, Uint32Array, Map, WeakMap, WeakSet, Set, Object, Array, performance }; sb.window = sb; sb.self = sb; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(read("src/vendor/three.r187.js"), sb); const THREE = sb.THREE; sb.CBZ = {}; vm.runInContext("(function(){ const CBZ=window.CBZ; " + cut(read("src/core/batch.js"), "CBZ.rawArray =", "function goDrop(a)") + "})()", sb);
const cs = read("src/core/citystream.js"), ci = read("src/city/carinstances.js");
const PACK = "function rawFloatArray", END = "CBZ.geoExpand = ";
vm.runInContext("(function(){ const CBZ=window.CBZ, THREE=window.THREE; let inUse=null; " + cut(cs, "function roomy(", "\n") + "\n" + cut(cs, PACK, END) + "; CBZ.pack=function(g){ return compactGeo(g, true); }; CBZ.geoExpandAll=expandGeo; })()", sb);
vm.runInContext("(function(){ const CBZ=window.CBZ, THREE=window.THREE; " + cut(read("src/city/vehicles.js"), "const PACKED = {", "function mergePart(") + cut(ci, "const _mn = new THREE.Matrix3()", "function q4(x)") + "; CBZ.merge=(...a)=>{ const j=mergedCarGeo(...a); let r; do r=j.next(); while(!r.done); return r.value; }; })()", sb);
const part = (x) => { const g = new THREE.BoxGeometry(1, 0.6, 2); g.translate(x, 0, 0); return { geo: g, relM: new THREE.Matrix4().makeTranslation(0, 0.5, 0), mat: { color: new THREE.Color(0.5, 0.2, 0.1) } }; };
const plain = sb.CBZ.merge([part(0), part(3)], true); ok(plain && plain.index.count === 72 && plain.attributes.position.count === 48, "plain parts merge, their corners shared", plain && plain.index.count + " corners on " + plain.attributes.position.count + " points");
const items = [part(0), part(3)]; for (const it of items) sb.CBZ.pack(it.geo); ok(!items[0].geo.attributes.position.array, "the streamer packed them (the array is gone)");
let got = null, err = null; try { got = sb.CBZ.merge(items, true); } catch (e) { err = e.message; }
let off = 0; if (got) for (let i = 0; i < 144; i++) off = Math.max(off, Math.abs(got.attributes.position.array[i] - plain.attributes.position.array[i]));
ok(got && off < 0.001, "packed parts come back and merge to the same car", err || "worst " + (off * 1000).toFixed(3) + " mm");
const bare = [part(0), part(3)]; bare[1].geo.attributes.position.array = null; got = 1; err = null; try { got = sb.CBZ.merge(bare, true); } catch (e) { err = e.message; } ok(got === null && !err, "a part only the graphics card has: no merge, and nothing thrown", err);
console.log("\n  " + (fails ? fails + " FAILED" : "all hold")); process.exit(fails ? 1 : 0);

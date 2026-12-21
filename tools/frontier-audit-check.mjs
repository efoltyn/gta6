#!/usr/bin/env node
/* tools/frontier-audit-check.mjs — the Frontier audit's fixes stay fixed.

   Plain Node, one vm with the vendored three r187, no browser. Each part takes
   the REAL function out of its source file and runs it.

   1. DENTS KEEP THEIR LIGHT (city/crashdeform.js ensureFloatNormal). A car
      whose normals are packed (normalized Int8), held only on the GPU, or
      compacted is given float normals with the SAME values; a copy that is
      gone is recomputed from the shape. The ab6b9d75 version allocated zeros,
      which lit every dented panel black.
   2. A KIT MERGES WITH A PACKED PART IN IT (city/gunstore.js floatAttrs). One
      packed part among float ones made mergeGeometries refuse, and the
      realtor's office drew 1,185 meshes on a phone instead of 4.
   3. NO PROPERTY STANDS AT THE ARENA'S CENTRE (city/storage.js anchorOf): a
      place the world has not got is null, never the centre.
   4. A STRIPPED BODY WITH A WALLET IS STILL A BODY (city/interact.js
      bodyHasMore).
   5. THE PHONE'S ICON PHOTOGRAPHS ARE ON DISK (assets/icons/items/index.json,
      tools/bake-item-icons.mjs).

   node tools/frontier-audit-check.mjs   (V=1 prints every pass) */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let passes = 0, fails = 0;
function ok(c, m) { if (c) { passes++; if (process.env.V) console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const src = (rel) => readFileSync(path.join(ROOT, rel), "utf8");
// a top-level `function name(` inside the file's IIFE, through its closing brace at the same indent
function fnOf(text, name) {
  const at = text.indexOf("function " + name + "(");
  if (at < 0) throw new Error(name + " not found");
  const lineStart = text.lastIndexOf("\n", at) + 1;
  const indent = text.slice(lineStart, at);
  const end = text.indexOf("\n" + indent + "}\n", at);
  if (end < 0) throw new Error(name + ": no closing brace");
  return text.slice(at, end + indent.length + 2);
}

const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, WeakSet, Symbol, Error, TypeError, RangeError, Promise, Proxy, Reflect,
  Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray, ArrayBuffer, DataView,
  parseFloat, parseInt, isFinite, isNaN, TextDecoder, TextEncoder, setTimeout, clearTimeout };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(src("src/vendor/three.r187.js"), ctx, { filename: "three.r187.js" });
const THREE = ctx.THREE;
const make = (code, name, extra) => vm.runInContext("(function (CBZ) {" + code + "\nreturn " + name + ";})", ctx)(extra || {});
const box = () => new THREE.BoxGeometry(1, 1, 1).toNonIndexed();

// ---- 1. dents keep their light --------------------------------------------
{
  const ensure = make(fnOf(src("src/city/crashdeform.js"), "ensureFloatNormal"), "ensureFloatNormal");
  const packed = (g) => {
    const f = g.attributes.normal.array, q = new Int8Array(f.length);
    for (let i = 0; i < f.length; i++) q[i] = Math.round(f[i] * 127);
    g.setAttribute("normal", new THREE.BufferAttribute(q, 3, true));
    return f;
  };
  let g = box(); const want = packed(g);
  ensure(g);
  const n = g.attributes.normal.array;
  ok(n instanceof Float32Array, "packed Int8: the normals become floats");
  let worst = 0; for (let i = 0; i < n.length; i++) worst = Math.max(worst, Math.abs(n[i] - want[i]));
  ok(worst < 0.01, "packed Int8: the values are kept, not zeroed (worst " + worst.toFixed(4) + ")");

  g = box(); const f0 = g.attributes.normal.array.slice();
  const go = new THREE.BufferAttribute(new Float32Array(f0.length), 3);
  Object.defineProperty(go, "array", { get() { throw new Error("forced read-back"); }, configurable: true });
  go._cbzGO = true; go._cbzArr = f0;
  g.attributes.normal = go;
  let threw = null; try { ensure(g); } catch (e) { threw = e; }
  ok(!threw && g.attributes.normal.array.every((v, i) => v === f0[i]), "GPU-only with its copy held: the copy's values, no read-back");

  g = box(); const f1 = g.attributes.normal.array.slice();
  const gone = new THREE.BufferAttribute(new Float32Array(f1.length), 3);
  Object.defineProperty(gone, "array", { get() { throw new Error("forced read-back"); }, configurable: true });
  gone._cbzGO = true; gone._cbzGone = true; gone._cbzArr = null;
  g.attributes.normal = gone;
  threw = null; try { ensure(g); } catch (e) { threw = e; }
  let zero = 0; const r = g.attributes.normal.array; for (let i = 0; i < r.length; i += 3) if (!r[i] && !r[i + 1] && !r[i + 2]) zero++;
  ok(!threw && zero === 0, "GPU-only with its copy gone: recomputed from the shape, no zero normal");

  g = box(); const plain = g.attributes.normal;
  ensure(g);
  ok(g.attributes.normal === plain, "plain float normals are left alone");
}

// ---- 2. a kit merges with a packed part in it ------------------------------
{
  const floatAttrs = make(fnOf(src("src/city/gunstore.js"), "floatAttrs"), "floatAttrs");
  const parts = [];
  for (let i = 0; i < 20; i++) parts.push(box());
  const p = parts[7], f = p.attributes.normal.array, q = new Int8Array(f.length);
  for (let i = 0; i < f.length; i++) q[i] = Math.round(f[i] * 127);
  p.setAttribute("normal", new THREE.BufferAttribute(q, 3, true));
  const BGU = THREE.BufferGeometryUtils, merge = BGU.mergeGeometries || BGU.mergeBufferGeometries;
  const quiet = console.error; console.error = () => {};
  const refused = merge(parts.map((x) => x.clone()), false);
  console.error = quiet;
  ok(!refused, "(the case: three refuses a merge with one packed part)");
  for (const x of parts) floatAttrs(x);
  const merged = merge(parts, false);
  ok(!!merged, "after floatAttrs the twenty parts merge into one");
  const mn = merged && merged.attributes.normal.array, at = 7 * f.length;
  let worst = 0; if (mn) for (let i = 0; i < f.length; i++) worst = Math.max(worst, Math.abs(mn[at + i] - f[i]));
  ok(!!mn && worst < 0.01, "the packed part's normals come through with their values (worst " + worst.toFixed(4) + ")");
  ok(src("src/city/gunstore.js").indexOf("floatAttrs(gg);") > 0, "Kit.put runs every part through floatAttrs");
}

// ---- 3. no property stands at the arena's centre --------------------------
{
  const S = src("src/city/storage.js");
  const body = fnOf(S, "anchorOf");
  const A = { center: { x: 0, z: -700 } };
  const run = (stubs) => vm.runInContext("(function (S) { const arena = () => S.A; const carlotAnchor = S.carlot, beachAnchor = S.beach, airportAnchor = S.airport, freeportGate = S.freeport;\n" + body + "\nreturn anchorOf; })", ctx)(stubs);
  const none = run({ A, carlot: () => null, beach: () => null, airport: () => null, freeport: () => null });
  for (const a of ["carlot", "beach", "airport", "airport_cape", "freeport", "elsewhere"]) ok(none({ anchor: a }) === null, "no " + a + " in the world: " + a + " is null, not the centre");
  const some = run({ A, carlot: () => ({ x: 10, z: 20 }), beach: () => ({ x: 30, z: 40 }), airport: (cape) => (cape ? { x: 70, z: 80 } : { x: 50, z: 60 }), freeport: () => null });
  const hp = some({ anchor: "airport" }), cp = some({ anchor: "airport_cape" }), bp = some({ anchor: "beach" });
  ok(hp && hp.x === 50 && hp.z === 60, "an airport in the world: the hangar stands at it");
  ok(cp && cp.x === 70 && cp.z === 80, "the cape airport: the cape's hangar");
  ok(bp && bp.x === 30 && bp.z === 40, "a beach in the world: the warehouse stands at it");
  ok(/if \(!A0\) \{[^}]*continue; \}/.test(S), "resolveTick skips a property with no anchor");
}

// ---- 4. a stripped body with a wallet is still a body ---------------------
{
  const bodyHasMore = make(fnOf(src("src/city/interact.js"), "bodyHasMore"), "bodyHasMore",
    { cityOutfitSwapWithCorpse() {}, cityLootCorpse() {}, cityLootArmorFromCorpse() {} });
  const dressed = { char: { skinSlots: {} } };
  ok(bodyHasMore({ ...dressed }), "a dressed body: something to take");
  ok(bodyHasMore({ ...dressed, _clothesTaken: true, deadLoot: { looted: false } }), "stripped, wallet still on him: still a body");
  ok(bodyHasMore({ ...dressed, _clothesTaken: true, _armorLoot: {} }), "stripped, armour still on him: still a body");
  ok(!bodyHasMore({ ...dressed, _clothesTaken: true, deadLoot: { looted: true } }), "stripped and emptied: nothing left");
}

// ---- 5. the phone's photographs are on disk ------------------------------
{
  const idx = path.join(ROOT, "assets/icons/items/index.json");
  ok(existsSync(idx), "assets/icons/items/index.json exists (node tools/bake-item-icons.mjs)");
  if (existsSync(idx)) {
    const m = JSON.parse(readFileSync(idx, "utf8"));
    const files = Object.values(m.icons || {});
    ok(files.length > 150, files.length + " icons baked");
    ok(files.every((f) => existsSync(path.join(ROOT, "assets/icons/items", f))), "every file the index names is on disk");
    const keys = Object.keys(m.icons || {});
    ok(keys.some((k) => k.startsWith("gun|")), "the guns are baked");
    ok(keys.some((k) => k.startsWith("pelt|")), "the hunt's pelts are baked (the bake starts the city)");
    ok(keys.includes("$guard-torch"), "the guard's torch is baked");
  }
}

console.log((fails ? "FAIL" : "ok") + " frontier-audit-check: " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);

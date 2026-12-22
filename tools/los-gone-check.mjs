#!/usr/bin/env node
/* tools/los-gone-check.mjs: a line of sight past a mesh whose vertices are gone
   (packed by the streamer, or only on the card) must not throw, and a thin one
   must still block. Runs the real src/core/losgrid.js with the real three.js.
     node tools/los-gone-check.mjs [--from <ref>]   (exit 1 on any failure) */
import { readFileSync } from "node:fs"; import { execSync } from "node:child_process"; import path from "node:path"; import { fileURLToPath } from "node:url"; import vm from "node:vm";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), ref = process.argv.includes("--from") ? process.argv[process.argv.indexOf("--from") + 1] : null;
const src = (f) => ref && f.startsWith("src/core/los") ? execSync(`git show ${ref}:${f}`, { cwd: root, maxBuffer: 1 << 27 }).toString() : readFileSync(path.join(root, f), "utf8");
const ctx = { console, Math, performance: { now: () => 0 }, setTimeout, clearTimeout, document: { createElement: () => ({ getContext: () => null, style: {} }), createElementNS: () => ({ style: {} }) }, navigator: { userAgent: "" } }; ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
ctx.CBZ = { CONFIG: { LOS_GRID: true }, losBlockers: [], onUpdate() {}, onAlways() {} }; vm.createContext(ctx);
vm.runInContext(src("src/vendor/three.r187.js"), ctx); vm.runInContext(src("src/core/losgrid.js"), ctx);
const { THREE, CBZ } = ctx; let fails = 0; const ok = (n, c, d) => { if (!c) fails++; console.log((c ? "ok    " : "FAIL  ") + n + (d ? "  " + d : "")); };
const wall = (z, thick, rot) => { const m = new THREE.Mesh(new THREE.BoxGeometry(4, 3, thick), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.position.set(0, 1.5, z); m.rotation.y = rot || 0.3; m.geometry.computeBoundingBox(); m.updateMatrixWorld(true); return m; };
const cast = (list) => { CBZ.losBlockers = list; CBZ.losGridDirty(); const r = new THREE.Raycaster(new THREE.Vector3(0, 1.5, 10), new THREE.Vector3(0, 0, -1), 0, 40); try { return CBZ.losRaycast(r, list).slice().map((h) => ({ d: h.distance, o: h.object })); } catch (e) { return String(e.message); } };
const drop = (m) => { for (const k in m.geometry.attributes) m.geometry.attributes[k].array = null; if (m.geometry.index) m.geometry.index.array = null; return m; };
const a = wall(0, 0.05), whole = cast([a]); ok("a turned wall with its vertices blocks", Array.isArray(whole) && whole.length > 0, String(whole && whole[0] && whole[0].d.toFixed(2)));
const b = drop(wall(0, 0.05, 0)), thin = cast([b]); ok("without them: nothing throws", Array.isArray(thin), typeof thin === "string" ? thin : "");
ok("... and a thin wall still blocks, where it stands", Array.isArray(thin) && thin.length > 0 && Math.abs(thin[0].d - 10) < 0.2, Array.isArray(thin) && thin[0] ? thin[0].d.toFixed(2) : "no hit");
const big = cast([drop(wall(0, 3, 0))]); ok("a big hollow thing is let through, not a solid block", Array.isArray(big) && big.length === 0, JSON.stringify(big && big.length));
const behind = wall(-5, 0.05), two = cast([drop(wall(0, 3, 0)), behind]); ok("... and what stands behind it is still seen", Array.isArray(two) && two.some((h) => h.o === behind));
const packed = drop(wall(0, 0.05)); packed._keep = new THREE.BoxGeometry(4, 3, 0.05); CBZ.geoExpandAll = (g) => { if (g === packed.geometry) { for (const k in g.attributes) g.attributes[k].array = packed._keep.attributes[k].array; g.index.array = packed._keep.index.array; } };
const back = cast([packed]); ok("a packed one comes back and is asked exactly", Array.isArray(back) && back.length > 0 && Math.abs(back[0].d - whole[0].d) < 1e-6);
console.log(fails ? `\n${fails} FAILED` : "\nall of it holds"); process.exit(fails ? 1 : 0);

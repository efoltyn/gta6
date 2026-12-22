#!/usr/bin/env node
/* ============================================================
   tools/bedcover-check.mjs — a sleeper under his blanket (systems/bedcover.js), in Node.
   The cover keeps a list of his parts for half a second. A part that is given
   another shape in that time (a man changes clothes, a far body becomes a near
   one) had no measured box yet, and every frame until the list was made anew
   ended in "Cannot read properties of null (reading 'min')".
============================================================ */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), win = { console, Math, performance, Float32Array, Map, Set }; win.window = win; win.self = win; win.globalThis = win;
const ctx = vm.createContext(win), load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f }); load("src/vendor/three.r187.js");
const T = win.THREE; let tick = null, fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "  ok    " : "  FAIL  ") + m); };
const C = win.CBZ = { onAlways: (o, f) => { tick = f; }, camera: new T.PerspectiveCamera(), scene: new T.Scene(), game: { mode: "city" }, propBeds: [] }; load("src/systems/bedcover.js");
const g = new T.Group(), part = (w, h, d, y) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial()); m.position.set(0, 0, y); g.add(m); return m; }, torso = part(0.4, 0.22, 0.6, 0.2), legs = part(0.3, 0.16, 0.8, -0.5), head = new T.Object3D(); head.position.z = 0.7; g.add(head);
g.position.set(0, 0.66, 0); C.scene.add(g); const man = { char: { group: g, head, parts: {}, low: {} } }, bed = { x: 0, z: 0, hx: 0, hz: 1, top: 0.55, y: 0, occupant: man, cover: { clothW: 1.6, foot: -1, topMax: 0.9, boxes: [[-0.5, 0.5, -0.5, 0, -1, 1], [-0.45, 0.45, -0.3, 0, -1, 1]], color: 0x445566 } };
man._pz = { state: "lie", spot: bed }; C.propBeds.push(bed);
const run = (n) => { let e = 0; for (let i = 0; i < n; i++) try { tick(1 / 60); } catch (q) { e++; if (e === 1) console.log("        " + q.message); } return e; };
ok(run(40) === 0 && C.bedCoverAudit().length === 1, "the blanket falls over him"); const c0 = C.bedCoverAudit()[0].caps;
torso.geometry = new T.BoxGeometry(0.44, 0.24, 0.62); ok(torso.geometry.boundingBox === null, "(his shirt is another one, not measured yet)"); const e = run(60); ok(e === 0, "...and the blanket goes on: " + e + " errors in a second"); ok(C.bedCoverAudit()[0].caps === c0, "...over all of him");
const bare = new T.BufferGeometry(); legs.geometry = bare; ok(run(60) === 0, "a part with nothing in it is passed over");
console.log(fails ? "FAIL " + fails : "ALL PASS"); process.exit(fails ? 1 : 0);

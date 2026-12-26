// tools/frontier-far-motel.mjs: writes src/frontier/far_motel.js, the far form of Frontier's motels (src/frontier/far_forms.js).
//
// A motel by the road (city/motel.js cityMotelStand) is ninety meshes and fifty thousand triangles, and stands only once one is
// within three hundred metres. From there to the haze its place was empty. Its far form is the same court: the motel is raised
// here once, in Node, without a page; what is smaller than half a metre goes, and so does every face that no eye outside, from
// the road's height to forty degrees up, can see. What is left is written down in centimetres, a colour for each piece.
// Run it again after changing the court of city/motel.js:
//     node tools/frontier-far-motel.mjs
import { steps, stepped } from "./lib/steps-stub.mjs";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { canvas, triangles, seen } from "./lib/far-shape.mjs";
const R = fileURLToPath(new URL("../", import.meta.url));
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.addEventListener = () => {};
globalThis.document = { createElement: canvas, createElementNS: canvas, addEventListener() {}, body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
globalThis.location = { search: "", href: "http://x/" }; globalThis.localStorage = { getItem: () => null, setItem() {} };
const load = (f) => vm.runInThisContext(fs.readFileSync(R + f, "utf8"), { filename: f });
load("src/vendor/three.r187.js");
const C = globalThis.CBZ = { steps, stepped, pacer: () => () => false, game: { mode: "city" }, CITY: {}, CONFIG: {}, colliders: [], platforms: [], losBlockers: [], deviceClass: "phone", scene: new THREE.Scene(), player: { pos: new THREE.Vector3() }, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), addBox: () => null, cityHour: () => 12, rng: () => .5, rand: () => .5 };
for (const k of ["onUpdate", "onUpdateSorted", "onAlways", "onThirdDriving", "addLandmass", "addCollider", "markCollidersDirty", "registerCityGroundHeight"]) C[k] = () => {};
C.cmat = C.mat = C.lambert = (c) => new THREE.MeshLambertMaterial({ color: typeof c === "number" ? c : 0xffffff });
for (const f of ["src/core/seed.js", "src/city/airport_kit.js", "src/city/motel.js"]) load(f);
const root = new THREE.Group(), city = { root, lots: [], shopLots: [] }; C.city = { arena: city };
C.cityMotelStand(city, { name: "Motel", x: 0, z: 0, nx: 0, nz: 1, reach: 11.5 }); root.updateMatrixWorld(true);

// every triangle of the court, by the piece it belongs to, and of them what an eye outside sees
const T = triangles(THREE, root, { skip: (p) => p.name === "cityMotelRooms" }), keep = seen(T, { least: +(process.argv[2] || 24) }), cols = [...new Set(keep.map((t) => t.c + " " + t.g))].sort().map((q) => q.split(" ").map(Number));
console.log(T.length + " triangles over half a metre, " + keep.length + " of them seen, " + cols.length + " colours");
const by = {}; for (const t of keep) { const k = "#" + t.c.toString(16).padStart(6, "0") + " " + t.s.map((v) => v.toFixed(1)).join("x"); by[k] = (by[k] || 0) + 1; }
if (process.argv[3]) console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 40).map((q) => q.join(": ")).join("\n"));
const rows = cols.map(([c, g]) => [c, g, keep.filter((t) => t.c === c && t.g === g).flatMap((t) => t.p.map((v) => Math.round(v * 100)))]);
fs.writeFileSync(R + "src/frontier/far_motel.js", "/* Written by tools/frontier-far-motel.mjs, which says what it is. */\n(function(C){if(C&&C.FRONTIER)C.farMotel=" + JSON.stringify(rows) + ";})(window.CBZ);\n");
console.log(fs.statSync(R + "src/frontier/far_motel.js").size + " bytes");

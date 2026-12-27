#!/usr/bin/env node
/* tools/frontier-land-look.mjs — FRONTIER'S GROUND AND STREETS, DRAWN IN SECONDS.

   The survey's own ground mesh (src/frontier/world.js), its rock and snow
   (land.js, by the shader's JS twin), a drawn town's streets and yards with a
   plain box for every building, seen with tools/lib/soft-shot.mjs. No world, no
   browser: for getting a surface right before anybody boots a page. The mountains
   have their true shape in it, but not their skin (src/world/range_land.js) nor
   the relief of the snow: those are on the card alone.

     node tools/frontier-land-look.mjs OUTDIR [town index, default 9] [w] [h]
       writes <town>-street.png, -up.png (at the hills), -air.png, -down.png     */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url"; import { shoot } from "./lib/soft-shot.mjs";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))), [dir, ti, w, h] = process.argv.slice(2); if (!dir) { console.log("usage: frontier-land-look.mjs OUTDIR [town]"); process.exit(2); }
fs.mkdirSync(dir, { recursive: true }); const g = globalThis, cv = () => ({ width: 1, height: 1, getContext: () => new Proxy({}, { get: (t, k) => k === "createImageData" ? (a, b) => ({ data: new Uint8ClampedArray(a * b * 4) }) : () => {}, set: () => true }) });
g.window = g; g.self = g; Object.defineProperty(g, "location", { value: { search: "?mode=city&frontier=1&seed=90210" }, configurable: true }); Object.defineProperty(g, "localStorage", { value: { getItem: () => null, setItem() {} }, configurable: true }); g.document = { querySelector: () => null, getElementById: () => null, createElement: cv, createElementNS: cv };
const load = (f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }); load("src/vendor/three.r187.js");
const C = g.CBZ = { FRONTIER: true, CONFIG: {}, CITY: {}, onUpdateSorted() {}, onUpdate() {}, game: {}, player: { pos: { x: 0, z: 0 } }, colliders: [], _landmassBuilders: [], _cityGroundHeightProviders: [], registerCityGroundHeight() {}, registerCityRegion() {} };
C.steps = gen => Object.assign(function (...a) {
  const it = gen.apply(this, a); let r = it.next(); while (!r.done) r = it.next(); return r.value;
}, {steps: gen});
C.stepped = function* (fn, self, a) { return fn.steps ? yield* fn.steps.apply(self, a) : fn.apply(self, a); };
C.pacer = () => () => false;
C.groundLinear = (x, out) => { const c = out ? out.copy(x) : x.clone(), f = (v) => v * (v * (v * 0.305306011 + 0.682171111) + 0.012522878); c.r = f(c.r); c.g = f(c.g); c.b = f(c.b); return c; };
load("src/core/seed.js"); load("src/world/mountain_detail.js"); load("src/world/mountain_carve.js"); load("src/world/land_skin.js"); C._landmassBuilders.length = 0; for (const f of ["world", "land", "flora", "trees", "towns", "places", "hulks", "life"]) if (fs.existsSync(path.join(ROOT, "src/frontier/" + f + ".js"))) load("src/frontier/" + f + ".js");
const F = C.frontier, THREE = g.THREE, scene = new THREE.Scene(), cpu = () => process.cpuUsage().user / 1000, t0 = cpu(), A = { root: scene, regions: [], roads: [] };
F.prepare(A); C._landmassBuilders.find((b) => b.bootKey === "lm:frontier-ground.js").fn(A); console.log("ground", Math.round(cpu() - t0), "ms of CPU");
const i = +(ti || 9), L = F.layoutOf(i), [name, cx, cz] = F.places[i]; const box = (x, y, z, a, b, c, col) => { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), new THREE.MeshLambertMaterial({ color: col })); m.position.set(x, y, z); scene.add(m); };
for (const [a, b, u, v] of F.routes) if (Math.max(Math.min(a, u) - cx, cx - Math.max(a, u), Math.min(b, v) - cz, cz - Math.max(b, v)) < 300) box((a + u) / 2, 0.02, (b + v) / 2, Math.abs(u - a) + 22, 0.04, Math.abs(v - b) + 22, 0x0b0b0c);
if (L) { const t1 = cpu(); F.townGround(scene, L); console.log("streets", Math.round(cpu() - t1), "ms of CPU"); if (F.hulks) F.hulks(A, L.dead.filter((l) => l.hulk)); for (const l of L.lots.concat(L.dead.filter((l) => !l.hulk))) box(l.cx, l.pick && l.pick.lotKind === "home" ? 2 : 2.6, l.cz, l.w - 3, l.pick && l.pick.lotKind === "home" ? 4 : 5.2, l.d - 3, l.pick && l.pick.lotKind === "home" ? 0x4a4038 : 0x5a241a); }
if (L && L.def.bay) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), new THREE.MeshLambertMaterial({ color: 0x0c2733 })); m.rotation.x = -Math.PI / 2; m.position.set(cx + 200, -0.48, cz + 700); scene.add(m); }
if (F.treesFor) { const t2 = cpu(), k = F.treesFor(scene, i); console.log("trees", k, Math.round(cpu() - t2), "ms of CPU"); }
const S = (n, o) => { const t = Date.now(), r = shoot({ THREE, CBZ: C }, Object.assign({ scene, file: path.join(dir, name.toLowerCase().replace(/ /g, "-") + "-" + n + ".png"), w: +(w || 960), h: +(h || 540), far: 2600, fov: 65 }, o)); console.log(n, r.tris, "tris", Date.now() - t, "ms"); };
const m = L ? L.lanes[0].pts : [[cx, cz], [cx, cz + 60]], n = m.length, only = process.env.ONLY, P = (k) => m[Math.min(n - 1, Math.floor(n * k))];
const views = { street: { eye: [P(0.12)[0], 2.1, P(0.12)[1]], at: [P(0.3)[0], 1.6, P(0.3)[1]] }, down: { eye: [P(0.4)[0], 1.8, P(0.4)[1]], at: [P(0.46)[0], 0, P(0.46)[1]] }, up: { eye: [cx + 40, 2.2, cz + 90], at: [cx + 230, 70, cz + 200] }, air: { eye: [cx - 210, 230, cz - 130], at: [cx + 10, 0, cz + 130] } };
// VIEW="ex,ey,ez,ax,ay,az,fov" adds one of your own
if (process.env.VIEW) { const v = process.env.VIEW.split(",").map(Number); S("view", { eye: v.slice(0, 3), at: v.slice(3, 6), fov: v[6] || 65 }); }
for (const k in views) if (!only || only.split(",").includes(k)) S(k, views[k]);

// tools/frontier-far-things.mjs: writes src/frontier/far_things.js, the far forms of what Frontier's streamer builds and no other
// far form stands for (src/frontier/far_shapes.js draws them).
//
// A house has a copy of itself to the end of the air (city/metro.js BUILT), a motel its court (far_motel.js). The White House, the
// Capitol, the camps in the desert, the filling stations, the shut shops and what stands tallest on a town's street are jobs of
// core/citystream.js: built when one is near and slow, and from an aircraft never. Each is raised here once, in Node, without a page;
// what is smaller than a pixel at five hundred metres goes, and every face no eye outside can see. What is left is written down
// in whole five centimetres about its middle, with a colour a triangle.
// Run it again after changing one of their builders, or a town (the page says so on its console when one has moved):
//     node tools/frontier-far-things.mjs
//     node tools/frontier-far-things.mjs pieces "place Ke"    writes nothing: only what has that in its name, and what it is made of
//     node tools/frontier-far-things.mjs city      Gang City's ten seats of government: src/city/far_things.js
import { farGround } from "./lib/far-ground.mjs";
import fs from "node:fs";
import vm from "node:vm";
import { isKit } from "./lib/far-needs.mjs";
import { fileURLToPath } from "node:url";
import { canvas, triangles, seen } from "./lib/far-shape.mjs";
import { rest } from "./lib/far-over.mjs";
const R = fileURLToPath(new URL("../", import.meta.url)), page = fs.readFileSync(R + "index.html", "utf8"), GC = process.argv[2] === "city";
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.addEventListener = () => {};
globalThis.document = { createElement: canvas, createElementNS: canvas, addEventListener() {}, body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
globalThis.location = { search: GC ? "?mode=city" : "?mode=city&frontier=1", href: "http://x/" + (GC ? "?mode=city" : "?mode=city&frontier=1") }; globalThis.localStorage = { getItem: () => null, setItem() {} };
const steps = (g) => function (...a) { const it = g.apply(this, a); let r = it.next(); while (!r.done) r = it.next(); return r.value; };
let file = ""; const LAND = [], bad = [];
const load = (f) => { file = f; try { vm.runInThisContext(fs.readFileSync(R + f, "utf8"), { filename: f }); } catch (e) { bad.push(f + ": " + String(e).slice(0, 90)); } };
load("src/vendor/three.r187.js");
const C = globalThis.CBZ = { FRONTIER: !GC, steps, stepped: function* (f, t, a) { return f.apply(t, a); }, game: { mode: "city", cash: 0 }, CITY: {}, CONFIG: { MILITANTS: true }, colliders: [], platforms: [], losBlockers: [], _landmassBuilders: [], _cityGroundHeightProviders: [],
  deviceClass: "desktop", keepTextures: true, scene: new THREE.Scene(), player: { pos: { x: 0, y: 0, z: 0 } }, cityHour: () => 12, addBox: () => null, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), registerCityRegion: (c, o) => o, registerNoSpawnZone: () => null };
for (const k of ["onUpdate", "onUpdateSorted", "onAlways", "onThird", "onThirdDriving", "onHz", "addCollider", "markCollidersDirty", "registerCityGroundHeight"]) C[k] = () => {};
C.addLandmass = (fn, at) => LAND.push([file, at, fn]);
C.pacer = () => () => false; C.lazyCanvasTexture = () => Object.assign(new THREE.CanvasTexture(canvas()), { _cbzRelease() {}, _cbzUse() {} });
C.waterPoolMaterial = () => new THREE.MeshLambertMaterial({ color: 0x1d5f74 });
C.cmat = C.mat = C.lambert = (c) => new THREE.MeshLambertMaterial({ color: typeof c === "number" ? c : 0xffffff }); C.rng = C.rand = () => 0.5;
const listed = [...page.matchAll(/<script src="(src\/[^"?]+)/g)].map((m) => m[1]), want = new Set(["src/core/seed.js", "src/world/mountain_detail.js", "src/world/fuel_station.js", "src/world/propkit.js", ...page.match(/src\/world\/propmodels\w*\.js/g), "src/systems/meshcollider.js", "src/systems/stairs.js", ...(GC ? ["src/core/rng.js", "src/core/rectgrid.js", "src/world/worldplan.js", "src/systems/airports.js"] : []),
  ...("airport_kit outskirts_kit citytemplates townplan furniture interior_programs facade_openings buildings facade_kit house_plan house_yard fitout fitout_plans fitout_house towngen townkit pools compoundkit roof_house buildings_civic govcomplex militantcamp militants props railstock machinekit motorbikes boatparts apronkit" + (GC ? " rng assets placement cityground houselot shopplans lodging settlements streetkit villagekit highways minicities countries biome_desert biome_farmland biome_forest farm_town_works island_airport airport_capeharbor airframes airside lowport_harbour kingsport_docks" : "")).split(" ").map((f) => "src/city/" + f + ".js"),
  ..."world land trees towns first_hour capital estate_south estate_west vane renner places street harbour hulks border resort carlots oil airstrip ski sawmill prison port dress yards thrift sites sites_farm sites_civic sites_road sites_high sites_shore".split(" ").map((f) => "src/frontier/" + f + ".js")]);
for (const f of [...new Set(listed)]) if (want.has(f) && !(GC && /^src\/frontier/.test(f)) || isKit(f)) load(f);
const F = C.frontier || {}; C.floorAt = GC ? () => 0 : (x, z) => F.height(x, z);
const root = new THREE.Group(), A = { root, lots: [], shopLots: [], homeLots: [], abandonedLots: [], elevatorLots: [], fireEscapeLots: [], roads: [], regions: [], waterBodies: [], _authoredSurfaceBounds: [], center: { x: 0, z: -700 }, minX: -156, maxX: 156, minZ: -804, maxZ: -596 }, jobs = [];
C.city = { arena: A }; if (!GC) { F.motels = F.motelSites(); F.crewLots = F.crewSites(); } F.townGround = null; C.slice = null;
C.sliceAt = (rect, fn, o) => { jobs.push({ name: o && o.name || "", rect, fn }); return null; };
const error = console.error; console.error = (...a) => bad.push(a.map((x) => x && x.stack ? x.stack.split("\n").slice(0, 2).join(" ") : String(x)).join(" ").slice(0, 200));

/* A WALL FULL OF WINDOWS is forty strips and piers, each smaller than what is kept: of the Capitol the floors and the roof were left.
   Every shell gets a plain body a hand's breadth inside its walls, in what wall and glass are together from there. */
const SHELLS = [], raise = C.cityMakeBuilding;
const kept = (b) => { if (b && b.w > 0 && b.d > 0 && b.h > 0) SHELLS.push(b); return b; };
C.cityMakeBuilding = function () { return kept(raise.apply(this, arguments)); };
C.cityMakeBuilding.steps = function* () { return kept(yield* raise.steps.apply(raise, arguments)); };      // (a seat of government raises its shells piece by piece)
const body = (b) => { const w = new THREE.Color().setHex((b.skin && b.skin.hex != null ? b.skin.hex : b.wallColor) || 0xb0aca2).lerp(new THREE.Color(0x39434b), .38), m = new THREE.Mesh(new THREE.BoxGeometry(b.w - .5, b.h - .3, b.d - .5), new THREE.MeshLambertMaterial({ color: w })); m.position.set(b.ox, b.h / 2 - .1, b.oz); return m; };
const OUT = [], WALL = (s) => s[1] >= 1.8 && s[2] >= 2.6, TALL = (s, b) => b[4] - b[1] >= 1.5 && !(s[2] > 30 && s[0] < 1) && (s[0] >= .5 && s[1] >= 1.6 && s[2] >= 2.6 || s[1] >= 3 || s[2] > 7 && s[0] > .5);      // (of a street: no bank of snow, no boardwalk, no wire)
// what `run` adds to the world, as one thing: its name (the streamer's own), its middle, its triangles
function take(name, x, z, run, o = {}) {
  if (process.argv[2] === "pieces" && process.argv[3] && !name.includes(process.argv[3])) return 0;
  const was = new Set(root.children), at = SHELLS.length; try { run(); } catch (e) { bad.push(name + ": " + String(e.stack || e).split("\n").slice(0, 2).join(" ").slice(0, 160)); }
  const G = new THREE.Group(), mine = root.children.filter((c) => !was.has(c)); for (const c of mine) { root.remove(c); G.add(c); }
  for (const b of SHELLS.slice(at)) G.add(body(b));
  G.position.set(-x, 0, -z); G.updateMatrixWorld(true);
  const T = triangles(THREE, G, { big: o.big || ((s) => s[1] >= 1.1 && s[2] >= 1.9 || s[2] >= 5 && s[1] >= .6), fine: o.fine || .5, small: 14, tint, skip: (p) => p.isLine || p.visible === false || o.film && p.isMesh && p.material && p.material.transparent }).filter((t) => Math.hypot(t.p[0], t.p[2]) < (o.reach || 1e9));      // (the other seat of government is raised with this one)
  let r = 0; for (const t of T) for (let i = 0; i < 9; i += 3) r = Math.max(r, Math.hypot(t.p[i], t.p[i + 2]), t.p[i + 1]);
  const keep = seen(T, { span: r * 2.1, up: [.05, .3, .7, 1.25], least: o.least || 10, most: o.most || 2600 });
  if (keep.length) OUT.push({ name, x, z, T: keep, all: T.length, miss: o.outline ? outline(G, keep, SHELLS.slice(at).filter((b) => Math.hypot(b.ox - x, b.oz - z) < o.reach), x, z) : o.each ? each(o.each, keep, x, z) : "" }); return keep.length;
}
// the outline of its houses, real and far, both ways (tools/lib/far-over.mjs): what is missing of it is put in
function outline(G, keep, L, x, z) {
  const near = (X, Z) => L.some((b) => Math.abs(X - b.ox + x) < b.w / 2 + 14 && Math.abs(Z - b.oz + z) < b.d / 2 + 14), q = new THREE.Color();
  const o = rest(THREE, G, keep.flatMap((t) => t.p), near, { skip: (p) => p.material && p.material.transparent });
  for (const t of o.T) { q.setHex(t.c); keep.push({ p: t.p, s: [1, 1, 1], c: five(q.r) << 10 | five(q.g) << 5 | five(q.b) }); }
  return "  outline of its houses: lacked " + o.first.toFixed(1) + " m2, lacks " + o.lack.toFixed(1) + ", " + o.more.toFixed(1) + " too much (" + o.T.length + " triangles put in)";
}
// ... and of things that stand apart, each by itself: [it, its middle x, z]
function each(L, keep, x, z) {
  let was = 0, lack = 0, more = 0, n = 0; const q = new THREE.Color();
  for (const [c, X, Z] of L) {
    const b = new THREE.Box3().setFromObject(c), ox = X - x, oz = Z - z, r = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 + 1, near = (u, v) => Math.abs(u) < r && Math.abs(v) < r;
    const o = rest(THREE, c, keep.flatMap((t) => near((t.p[0] + t.p[3] + t.p[6]) / 3 - ox, (t.p[2] + t.p[5] + t.p[8]) / 3 - oz) ? t.p.map((v, i) => i % 3 === 0 ? v - ox : i % 3 === 2 ? v - oz : v) : []), near, { ox, oz, skip: (p) => p.material && p.material.transparent && !(p.material.opacity > .5) });
    for (const t of o.T) { q.setHex(t.c); keep.push({ p: t.p.map((v, i) => i % 3 === 0 ? v + ox : i % 3 === 2 ? v + oz : v), s: [1, 1, 1], c: five(q.r) << 10 | five(q.g) << 5 | five(q.b) }); }
    was = Math.max(was, o.first); lack = Math.max(lack, o.lack); more = Math.max(more, o.more); n += o.T.length;
  }
  return "  the worst outline: lacked " + was.toFixed(1) + " m2, lacks " + lack.toFixed(1) + ", " + more.toFixed(1) + " too much (" + n + " triangles put in)";
}
// a colour in five bits each: its material's (a picture's average is in it), its corners', what glows does not
const five = (v) => Math.max(0, Math.min(31, Math.round(Math.sqrt(Math.max(0, v)) * 31))), q = new THREE.Color();
function tint(o, m, col, ix, i, no) {
  q.copy(col); const a = m.vertexColors && o.geometry.attributes.color; if (a) { let r = 0, g = 0, b = 0; for (let k = 0; k < 3; k++) { const j = ix ? ix.getX(i + k) : i + k; r += a.getX(j) / 3; g += a.getY(j) / 3; b += a.getZ(j) / 3; } q.r *= r; q.g *= g; q.b *= b; }
  if (o.isInstancedMesh && o.instanceColor) { q.r *= o.instanceColor.getX(no); q.g *= o.instanceColor.getY(no); q.b *= o.instanceColor.getZ(no); }
  return five(q.r) << 10 | five(q.g) << 5 | five(q.b);
}
if (!GC) { F.settlements(A); if (F.crewHouses) F.crewHouses(A); }
for (const j of jobs.slice()) {
  const x = Math.round((j.rect.minX + j.rect.maxX) / 2), z = Math.round((j.rect.minZ + j.rect.maxZ) / 2), run = () => { for (const f of [].concat(j.fn)) f(); };
  if (/^street [A-Z]/.test(j.name)) take(j.name, x, z, run, { big: TALL });
  else if (/^dead shop/.test(j.name)) take(j.name, x, z, run, { big: WALL });
  else if (/^town lot/.test(j.name)) { const L = A.lots.find((l) => l.building && l.building.fuelStation && Math.abs(l.cx - x) < 20 && Math.abs(l.cz - z) < 20); if (L) take(j.name, x, z, run, { big: WALL }); }
}
// the places in and between the towns (src/frontier/sites.js): their outside, without what stands in their rooms
if (F.sitesStand) { const n = jobs.length; F.sitesStand(A); for (const j of jobs.slice(n)) if (/^place /.test(j.name)) take(j.name, Math.round((j.rect.minX + j.rect.maxX) / 2), Math.round((j.rect.minZ + j.rect.maxZ) / 2), () => { for (const f of [].concat(j.fn)) f(); }); }
const land = (f) => LAND.filter((l) => l[0].endsWith("/" + f + ".js"));
for (const id of Object.keys(F.government || {})) { const keep = F.government; F.government = { [id]: keep[id] }; const [x, z] = keep[id]; take("gov site " + id, x, z, () => land("govcomplex")[0][2](A), { least: 12, reach: 190, outline: true, most: 5200 }); F.government = keep; }
if (GC) {
  // every site a job of its own, wherever it finds ground here; the free port turns its yard to the city, so it is raised all four ways round
  C.slice = { stream: true, x: 1e9, z: 1e9 }; C.sliceKeepsRect = () => false;
  const all = C.govComplexDefs.slice(), port = all.find((d) => typeof d.gateOn === "function"), side = port && port.gateOn;
  for (let k = 0; k < (port ? 4 : 1); k++) {
    const n = jobs.length; if (port) port.gateOn = () => k; C.govComplexDefs.length = 0; C.govComplexDefs.push(...(k ? [port] : all)); A.regions.length = A._authoredSurfaceBounds.length = 0;
    land("govcomplex")[0][2](A); const S = C.govComplexes.slice();
    for (const j of jobs.slice(n)) { const s = S.find((s) => "gov site " + s.id === j.name); if (s) take(j.name + (s.def === port ? "#" + k : ""), s.cx, s.cz, j.fn, { least: 12, reach: 230, outline: true, most: 5200 }); }
  }
  if (port) port.gateOn = side;
  for (const o of OUT) o.x = o.z = 0;                              // (where it stands is that world's own affair)
  /* WHAT STANDS TALL IN A TOWN AND IS NO HOUSE: its church, its water tower, a silo, an airport's hangars and its tower. Its builder is a job of
     the streamer by itself (city/worldmap.js names it) and came whole at three hundred metres; the houses have copies, these had none. */
  const nth = {}; C.slice = null; A.center = { x: 0, z: -700 }; Object.assign(A, { minX: -165, maxX: 165, minZ: -865, maxZ: -535, intersections: [], frontierRoads: [], landmasses: [], streetProps: [], xLines: [], zLines: [], noSpawn: [], groundHeightAt: () => 0 });
  const list = LAND.map(([f, at, fn]) => { const k = f.split("/").pop(); nth[k] = (nth[k] || 0) + 1; return { key: "lm:" + k + (nth[k] > 1 ? "#" + nth[k] : ""), at: +at || 0, fn }; }).sort((a, b) => a.at - b.at);
  for (const b of list) { if (!/minicities|countries|biome_(desert|farmland|forest)|airport|harbour|docks/.test(b.key)) continue;
    const n0 = A.regions.length, was = new Set(root.children); let e = null; const at = SHELLS.length;
    try { const r = b.fn(A); if (r && r.next) while (!r.next().done); } catch (x) { e = x; }
    const mine = root.children.filter((c) => !was.has(c)), houses = new Set(SHELLS.slice(at).map((q) => q.group)), box = new THREE.Box3(), tall = []; SHELLS.length = at;
    const most = /airport/.test(b.key) ? 300 : 130, look = (c, deep) => { if (houses.has(c) || c.name === "town-trees") return; box.setFromObject(c); const w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
      if (!(box.max.y > 6.5) || !(w > 1.5)) return; if (w >= most) { if (deep < 3) for (const q of c.children.slice()) look(q, deep + 1); return; }      // (a whole airfield is one group: what stands on it)
      tall.push([c, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, box.max.y]); };
    for (const c of mine) { c.updateMatrixWorld(true); look(c, 0); } for (const q of tall) root.attach(q[0]); for (const q of tall) root.remove(q[0]); for (const c of mine) root.remove(c);
    const mid = (k) => { const v = tall.map((q) => q[k]).sort((a, b) => a - b); return Math.round(v[v.length >> 1] || 0); }, X = mid(1), Z = mid(2), here = tall.filter((q) => Math.hypot(q[1] - X, q[2] - Z) < 1400);
    if (process.env.LOUD || e) console.log(b.key, houses.size + " houses,", here.length + " of " + tall.length + " tall things about " + X + "," + Z, here.map((q) => (q[0].name || q[0].type) + " " + q[3].toFixed(0)).slice(0, 9).join(", "), e ? String(e.stack).split("\n").slice(0, 2).join(" ").slice(0, 160) : "");
    if (here.length) take(b.key, X, Z, () => { for (const q of here) root.add(q[0]); }, { big: (s, B) => TALL(s, B) && s[1] < 200, fine: .6, reach: 1500, each: here });
  }
}
else { const n = jobs.length; for (const l of land("militants")) l[2](A); for (const j of jobs.slice(n)) take(j.name, Math.round((j.rect.minX + j.rect.maxX) / 2), Math.round((j.rect.minZ + j.rect.maxZ) / 2), () => { for (const f of [].concat(j.fn)) f(); }, { film: true, fine: .9, least: 8, reach: 40 }); }      // (film: the trodden ground, a stain one sees at your feet)
console.error = error;
for (const o of OUT) if (o.miss) console.log(o.name + o.miss);
let n = 0; for (const o of OUT) { n += o.T.length; const h = Math.max(...o.T.flatMap((t) => [t.p[1], t.p[4], t.p[7]])); console.log(String(o.T.length).padStart(6) + " of " + String(o.all).padStart(6) + "  " + h.toFixed(0).padStart(3) + " m high  " + o.name + "  " + o.x + "," + o.z); }
console.log(OUT.length + " things, " + n + " triangles"); if (bad.length) console.log("NOT WELL:\n  " + [...new Set(bad)].join("\n  "));
if (process.argv[2] === "pieces") globalThis.__OUT = OUT;
else {
  // nine int16 (five centimetres) and a colour of fifteen bits a triangle
  const rows = OUT.map((o) => { const a = new Int16Array(o.T.length * 10); o.T.forEach((t, i) => { for (let k = 0; k < 9; k++) a[i * 10 + k] = Math.round(t.p[k] * 20); a[i * 10 + 9] = t.c; }); if (o.name.startsWith("gov site")) farGround(a); return [o.name, o.x, o.z, Buffer.from(a.buffer).toString("base64")]; });
  const to = GC ? "src/city/far_things.js" : "src/frontier/far_things.js";
  fs.writeFileSync(R + to, "/* Written by tools/frontier-far-things.mjs, which says what it is. */\n(function(C){if(C&&" + (GC ? "!" : "") + "C.FRONTIER)C.farThings=" + JSON.stringify(rows) + ";})(window.CBZ);\n");
  console.log(to + ": " + Math.round(fs.statSync(R + to).size / 1024) + " KB");
}
if (process.argv[2] === "pieces") for (const o of OUT) if (o.name.includes(process.argv[3])) { const by = {}; for (const t of o.T) { const k = "#" + (t.c).toString(16).padStart(4, "0") + " " + t.s.map((v) => v.toFixed(1)).join("x"); by[k] = (by[k] || 0) + 1; } console.log(o.name, Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 14).map((e) => e.join(": ")).join("; ")); }

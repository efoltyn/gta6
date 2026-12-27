// tools/frontier-far-walls.mjs: writes src/frontier/far_walls.js.
//
// A town of Frontier is data until one comes near it, and its far copies (city/metro.js BUILT) are painted from what the lot
// says (city/towngen.js farOf). What a house's own grammar paints over its wall is known only once it is built: a cream
// chalet stood dark brown until one came within three hundred metres. So every shell is raised here once, in Node, without a
// page, and what differs is written down: "x,z": [what farOf says, the wall as built, the roof as built]. A lot that has
// changed since says something else first, and its line is not used. Run it again after changing towns.js or a house style:
//     node tools/frontier-far-walls.mjs
import fs from "node:fs";
import vm from "node:vm";
import { isKit } from "./lib/far-needs.mjs";
import { fileURLToPath } from "node:url";
const R = fileURLToPath(new URL("../", import.meta.url)), page = fs.readFileSync(R + "index.html", "utf8");
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.addEventListener = () => {};
const canvas = () => ({ width: 64, height: 64, style: {}, addEventListener() {}, toDataURL: () => "", getContext: () => new Proxy({}, { set: () => true, get: (t, k) => k === "createImageData" || k === "getImageData" ? (a, b, c, d) => { const w = c || a, h = d || b; return { data: new Uint8ClampedArray(4 * w * h), width: w, height: h }; } : k === "measureText" ? () => ({ width: 10 }) : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {} }) });
globalThis.document = { createElement: canvas, createElementNS: canvas, addEventListener() {}, body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
globalThis.location = { search: "?mode=city&frontier=1", href: "http://x/?mode=city&frontier=1" }; globalThis.localStorage = { getItem: () => null, setItem() {} };
const steps = (g) => function (...a) { const it = g.apply(this, a); let r = it.next(); while (!r.done) r = it.next(); return r.value; };
const load = (f) => { try { vm.runInThisContext(fs.readFileSync(R + f, "utf8"), { filename: f }); } catch (e) { console.warn("(" + f + ": " + String(e).slice(0, 90) + ")"); } };
load("src/vendor/three.r187.js");
const C = globalThis.CBZ = { FRONTIER: true, steps, stepped: function* (f, t, a) { return f.apply(t, a); }, game: { mode: "city", cash: 0 }, CITY: {}, CONFIG: {}, colliders: [], platforms: [], losBlockers: [], _landmassBuilders: [], _cityGroundHeightProviders: [],
  deviceClass: "desktop", keepTextures: true, scene: new THREE.Scene(), player: { pos: { x: 0, y: 0, z: 0 } }, cityHour: () => 12, addBox: () => null, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), registerCityRegion: () => ({}) };
for (const k of ["onUpdate", "onUpdateSorted", "onAlways", "onThirdDriving", "addLandmass", "addCollider", "markCollidersDirty", "registerCityGroundHeight"]) C[k] = () => {};
C.cmat = C.mat = C.lambert = (c) => new THREE.MeshLambertMaterial({ color: typeof c === "number" ? c : 0xffffff }); C.rng = C.rand = () => 0.5;
C.lazyCanvasTexture = () => Object.assign(new THREE.Texture(), { _cbzRelease() {}, _cbzUse() {} });
const listed = [...page.matchAll(/<script src="(src\/[^"?]+)/g)].map((m) => m[1]), want = new Set(["src/core/seed.js", "src/world/mountain_detail.js", ..."airport_kit outskirts_kit citytemplates townplan furniture estates interior_programs facade_openings buildings facade_kit house_plan house_yard fitout fitout_plans fitout_house towngen".split(" ").map((f) => "src/city/" + f + ".js"),
  ..."world land trees towns first_hour capital estate_south estate_west vane renner places street border dress prison life".split(" ").map((f) => "src/frontier/" + f + ".js")]);
for (const f of [...new Set(listed)]) if (want.has(f) || isKit(f)) load(f);
delete C.farWalls;
const F = C.frontier, A = { root: new THREE.Group(), lots: [], shopLots: [], homeLots: [], abandonedLots: [], elevatorLots: [], fireEscapeLots: [], roads: [] }, jobs = [];
C.city = { arena: A }; F.motels = F.motelSites(); F.crewLots = F.crewSites(); F.townExtras = F.townGround = null;
C.sliceAt = (rect, fn, o) => { jobs.push([o && o.name, fn]); return null; };
F.settlements(A); let threw = 0; for (const [n, fn] of jobs) if (/^town lot/.test(n)) for (const f of [].concat(fn)) try { f(); } catch (e) { if (threw++ < 3) console.error(n, e.stack); }
// life.js reserves player plots before the street layout is dealt.
if (threw || !C.cityEstate || !F.plots.length || !A.lots.length) throw new Error("Incomplete town build. Keeping existing wall data.");
const out = {}; let n = 0, m = 0;
for (const l of A.lots) {
  const b = l.building; if (!b || !b.group || !b.far || b.fuelStation) continue; n++;
  const wall = b.skin && b.skin.hex != null ? b.skin.hex : b.wallColor, roof = b.roofKind || "flat"; if (wall === b.far.color && roof === b.far.roof) continue;
  m++; out[Math.round(b.ox) + "," + Math.round(b.oz)] = [b.far.color, wall, roof];
}
if (!n) throw new Error("No buildings measured. Keeping existing wall data.");
fs.writeFileSync(R + "src/frontier/far_walls.js", "/* Written by tools/frontier-far-walls.mjs, which says what it is. */\n(function(C){if(C&&C.FRONTIER)C.farWalls=" + JSON.stringify(out) + ";})(window.CBZ);\n");
console.log(n + " shells raised" + (threw ? " (" + threw + " parts threw)" : "") + ", " + m + " differ from what their lot says; src/frontier/far_walls.js written");

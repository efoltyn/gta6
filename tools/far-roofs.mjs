// tools/far-roofs.mjs: writes src/frontier/far_roofs.js and src/city/far_roofs.js, what stands out of the plain body of every town house.
//
// The far copy of a house (city/metro.js BUILT) was its body and a roof by rule: a gable for every house, a stair house on every flat
// roof, whatever stood there. So a tower room, a false front, a porch came out of the air when the house itself was built, and a stair house
// went. Every shell of the towns is raised here once, in Node, without a page, and measured from sixteen sides
// (tools/lib/far-over.mjs): what its body lacks is written down in a few solids. Its line says how wide, deep and high the house was;
// one that has changed since is not used. Run it again after changing a town, a house style or city/facades/house_parts.js:
//     node tools/far-roofs.mjs frontier ; node tools/far-roofs.mjs city
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { isKit } from "./lib/far-needs.mjs";
import { stacksOf, row } from "./lib/far-over.mjs";
const R = fileURLToPath(new URL("../", import.meta.url)), page = fs.readFileSync(R + "index.html", "utf8"), FR = process.argv[2] !== "city";
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.addEventListener = () => {};
const canvas = () => { const cv = { width: 64, height: 64, style: {}, texts: [], addEventListener() {}, toDataURL: () => "" }; const cx = new Proxy({}, { set: () => true, get: (t, k) => k === "canvas" ? cv : k === "fillText" || k === "strokeText" ? (q) => { cv.texts.push(String(q)); } : k === "createImageData" || k === "getImageData" ? (a, b, c, d) => { const w = c || a, h = d || b; return { data: new Uint8ClampedArray(4 * w * h), width: w, height: h }; } : k === "measureText" ? (q) => ({ width: 10 * String(q).length }) : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {} }); cv.getContext = () => cx; return cv; };
globalThis.document = { createElement: canvas, createElementNS: canvas, addEventListener() {}, body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
globalThis.location = { search: "?mode=city" + (FR ? "&frontier=1" : ""), href: "http://x/?mode=city" + (FR ? "&frontier=1" : "") }; globalThis.localStorage = { getItem: () => null, setItem() {} };
const steps = (g) => function (...a) { const it = g.apply(this, a); let r = it.next(); while (!r.done) r = it.next(); return r.value; };
const load = (f) => { try { vm.runInThisContext(fs.readFileSync(R + f, "utf8"), { filename: f }); } catch (e) { console.warn("(" + f + ": " + String(e).slice(0, 90) + ")"); } };
load("src/vendor/three.r187.js");
const C = globalThis.CBZ = { FRONTIER: FR || undefined, steps, stepped: function* (f, t, a) { return f.apply(t, a); }, game: { mode: "city", cash: 0 }, CITY: {}, CONFIG: {}, colliders: [], platforms: [], losBlockers: [], _landmassBuilders: [], _cityGroundHeightProviders: [],
  deviceClass: "desktop", keepTextures: true, scene: new THREE.Scene(), player: { pos: { x: 0, y: 0, z: 0 } }, cityHour: () => 12, addBox: () => null, clamp: (v, a, b) => Math.max(a, Math.min(b, v)), registerCityRegion: () => ({}) };
for (const k of ["onUpdate", "onUpdateSorted", "onAlways", "onThirdDriving", "addLandmass", "addCollider", "markCollidersDirty", "registerCityGroundHeight"]) C[k] = () => {};
// (src/systems/physics.js keeps a grid beside the list; here the list will do)
C.colliderRemove = (c, at) => { const i = at != null && C.colliders[at] === c ? at : C.colliders.indexOf(c); if (i >= 0) C.colliders.splice(i, 1); return i >= 0; };
C.clock = { hang() {} };      // (the lodge's mantel clock: core/daynight.js)
C.cmat = C.mat = C.lambert = (c) => new THREE.MeshLambertMaterial({ color: typeof c === "number" ? c : 0xffffff }); C.rng = C.rand = () => 0.5;
const LM = []; Object.defineProperty(C, "addLandmass", { configurable: true, get: () => (f, o) => LM.push([o, f]), set() {} });
// the town's own figures (its districts, its middle, its block) are src/config.js's, and nothing else of that file is wanted here
{ const q = globalThis.CBZ; globalThis.CBZ = {}; load("src/config.js"); const town = globalThis.CBZ.CITY, set = globalThis.CBZ.CONFIG; globalThis.CBZ = q; if (!town || !set) throw new Error("src/config.js has no CBZ.CITY or no CBZ.CONFIG"); C.CITY = town; C.CONFIG = Object.assign({}, set, C.CONFIG); }
C.onUpdate = () => {}; C.definePrison = () => {}; C.pacer = () => () => false; C.lazyCanvasTexture = () => Object.assign(new THREE.CanvasTexture(canvas()), { _cbzRelease() {}, _cbzUse() {} }); C.camera = new THREE.PerspectiveCamera();
const listed = [...page.matchAll(/<script src="(src\/[^"?]+)/g)].map((m) => m[1]), want = new Set(FR ? ["src/systems/stairs.js", "src/systems/platforms_moving.js", "src/systems/liftcore.js", "src/world/detail_kit.js", "src/world/building_dress.js", "src/world/textures_masonry.js", "src/core/rng.js", "src/core/seed.js", "src/world/mountain_detail.js", "src/world/land_skin.js", ..."buildings_civic downtown_plan motel casino lift_cab elevators roofloot airport_kit outskirts_kit citytemplates townplan furniture estates interior_programs res_plan facade_openings buildings facade_kit house_plan house_yard fitout fitout_plans fitout_house towngen".split(" ").map((f) => "src/city/" + f + ".js"),
  ..."world land flora trees hulks towns first_hour capital estate_rooms estate_south estate_west vane renner places yards realm lands seats street border dress prison life".split(" ").map((f) => "src/frontier/" + f + ".js")] : ["src/systems/stairs.js", "src/systems/platforms_moving.js", "src/systems/liftcore.js", "src/world/detail_kit.js", "src/world/building_dress.js", "src/world/treeaudit.js", "src/world/forestlook.js", "src/world/sand_look.js", "src/world/dunes.js", "src/world/rockscliffs.js", "src/world/mountain_carve.js", "src/world/land_skin.js", "src/world/range_land.js", "src/world/textures_masonry.js", "src/core/rng.js", "src/core/rectgrid.js", "src/world/worldplan.js", "src/core/seed.js", "src/world/mountain_detail.js", ..."buildings_civic downtown_plan motel casino lift_cab elevators roofloot airport_kit assets placement cityground houselot shopplans lodging expansion biome_farmland biome_forest snow_range biome_snow biome_desert island_military settlements streetkit townkit villagekit minicities countries worldmap outskirts_kit citytemplates townplan furniture interior_programs res_plan facade_openings buildings facade_kit house_plan house_yard fitout fitout_plans fitout_house towngen".split(" ").map((f) => "src/city/" + f + ".js"),]);
for (const f of [...new Set(listed)]) if (f === "src/city/facades/house_parts.js") vm.runInThisContext(stacksOf(fs.readFileSync(R + f, "utf8")), { filename: f }); else if (want.has(f) || isKit(f)) load(f);
for (const k of ["bldCivicCrown", "cityMakeBuilding", "cityBuildings", "cityLiftsBuild"].concat(FR ? [] : ["downtownPlan", "cityExpansion"])) if (typeof C[k] !== "function") throw new Error("CBZ." + k + " is missing: a house raised without it has no roof of its own");
globalThis.__shells = () => (A.root.userData.shells || []).length; globalThis.__stacks = [];
C.buildHighway = C.buildHighway || (() => ({})); C.boxGeom = C.boxGeom || ((w, h, d) => new THREE.BoxGeometry(w, h, d));
const jobs = [], A = { root: new THREE.Group(), lots: [], shopLots: [], homeLots: [], abandonedLots: [], elevatorLots: [], fireEscapeLots: [], roads: [], regions: [], waterBodies: [], noSpawn: [], center: { x: 0, z: -700 }, minX: -165, maxX: 165, minZ: -865, maxZ: -535, groundHeightAt: () => 0, intersections: [], frontierRoads: [], landmasses: [], streetProps: [], xLines: [], zLines: [] };
C.city = { arena: A }; C.registerCityRegion = (a, r) => (A.regions.push(r), r); C.sliceAt = (r, f, o) => { jobs.push([o && o.name, f]); return null; };
/* THE MIDDLE OF THE CITY, from the plan as it is now (city/downtown_plan.js, or Frontier's F.plan), as city/world.js hands it to city/buildings.js:
   its lots, its draws of chance from the same stream (one is gone for every crossing), then the lifts. */
function downtown(P) {
  const rng = C.seedStream("world"); for (let i = P.xLines.length * P.zLines.length; i-- > 0;) rng();
  const D = Object.assign({}, A, { lots: P.lots, plan: P, rng, blocks: P.blocks, xLines: P.xLines, zLines: P.zLines, NX: P.NX, NZ: P.NZ, N: P.NZ, center: { x: P.cx, z: P.cz }, districts: C.CITY.districts || [],
    districtAt: () => null, lotAt: (x, z) => P.lots.find((l) => Math.abs(l.cx - x) < l.w / 2 + 2 && Math.abs(l.cz - z) < l.d / 2 + 2) || null, blockOf: (i, j) => P.blocks[i * P.NZ + j] || null, lotsOnBlock: (i, j) => P.lots.filter((l) => l.bi === i && l.bj === j) });
  const was = C.city.arena, loud = (w, e) => console.log("(" + w + ": " + String(e.stack || e).split("\n").slice(0, 3).join(" ").slice(0, 300) + ")"); C.city.arena = D;
  try { C.cityBuildings(D); } catch (e) { loud("downtown", e); }
  for (const [n, f] of jobs.splice(0)) if (/^homes /.test(n)) for (const g of [].concat(f)) try { g(); } catch (e) { loud(n, e); }
  try { const r = C.cityLiftsBuild(D); if (r && r.next) while (!r.next().done); } catch (e) { loud("lifts", e); }
  C.city.arena = was; return D;
}
{ const P = FR ? C.frontier.plan(0, -700) : C.downtownPlan(0, -700); if (P && P.lots && P.lots.length) { const D = downtown(P); console.log("the middle: " + P.lots.length + " lots, " + D.lots.filter((l) => l.building && l.building.group).length + " houses"); } }
if (FR) {
  const F = C.frontier;
  // life.js reserves player plots before the street layout is dealt.
  // Leaving it out moves the lots and changes which house lies on each.
  if (!F.plots.length || !F.derelicts || !C.cityEstate || !F.southEstate || !F.westEstate)
    throw new Error("Incomplete Frontier builders. Keeping existing roof data.");
  F.motels = F.motelSites(); F.crewLots = F.crewSites();
  // Keep the walk-ups, warehouses and shops without drawing street props.
  F.townExtras = F.derelicts;
  F.townGround = null;
  for (const k of ["settlements", "crewHouses", "seatsStand", "estates"]) {
    const r = F[k](A);
    if (r && r.next) while (!r.next().done);
  }
}
else {
  // (the island over the bridge is no landmass: city/world.js asks for it)
  const said = console.error; console.error = (...q) => { const e = q[1]; if (!/annex/.test(q[0])) said(...q); else if (process.env.LOUD) said(q[0], String(e && e.stack).split("\n").slice(0, 3).join(" ").slice(0, 300)); };
  try { C.cityExpansion(A); } catch (e) { console.log("(annex: " + String(e.stack).split("\n").slice(0, 3).join(" ").slice(0, 260) + ")"); }
}
if (!FR) for (const [, f] of LM.sort((a, b) => a[0] - b[0])) try { const r = f(A); if (r && r.next) while (!r.next().done); } catch (e) { console.log("(" + String(e.stack).split("\n").slice(0, 3).join(" ").slice(0, 220) + ")"); }
const shells = () => A.root.userData.shells || []; 
let threw = 0; for (const [n, f] of jobs) if (/^(town lot|seat|crew house|annex-3d|snow resort|casino|biome_desert details)/.test(n)) for (const g of [].concat(f)) try { g(); } catch (e) { if (threw++ < 3) console.error(n, e.stack); }
if (FR && (threw || !shells().length)) throw new Error("Incomplete building jobs. Keeping existing roof data.");
// (LIST=1: what was raised, and stop: to hold it against a running game's own shells)
if (process.env.LIST) { console.log("LIST" + JSON.stringify(shells().map((s) => [Math.round(s.ox), Math.round(s.oz), +s.w.toFixed(1), +s.h.toFixed(1), s.localDoor ? [s.localDoor.nx, s.localDoor.nz] : 0, s.stairPlan ? s.stairPlan.side : 0, s.facade || 0, s.dressStyle || 0]))); process.exit(0); }
// (a lift's car and doors stand inside its penthouse, and that is a pool's: city/elevators.js roofHouses)
A.root.traverse((o) => { if (/^lift-/.test(o.name) || o.userData.liftRoof) o.visible = false; });
A.root.updateMatrixWorld(true);
const by = new Map(); for (const s of globalThis.__stacks) { let q = by.get(s.n); if (!q) by.set(s.n, q = []); q.push(s); }
const out = {}, odd = []; let glazed = 0, n = 0, solids = 0, lack = 0, more = 0;
// (its tank and its units are no part of it: they are pools of their own, drawn as far as they are seen, world/building_dress.js. Set down here
// as well, a tank stood on some roofs twice)
// (ONLY=x,z looks at the houses round one spot, and writes nothing)
const ONLY = process.env.ONLY && process.env.ONLY.split(",").map(Number);
shells().forEach((b, i) => { if (!b || !b.group || b.park || ONLY && Math.hypot(b.ox - ONLY[0], b.oz - ONLY[1]) > 20) return; const q = C.facadeOpenings && C.facadeOpenings.panes ? C.facadeOpenings.panes(b) : null, r = row(THREE, b, by.get(i), q); if (q) glazed++; n++; solids += r.o.list.length; lack = Math.max(lack, r.o.lack); more = Math.max(more, r.o.more); if (r.o.lack > 3 || r.o.more > 3) odd.push((b.dressStyle || "-") + " at " + Math.round(b.ox) + "," + Math.round(b.oz) + ": lacks " + r.o.lack.toFixed(1) + ", too much " + r.o.more.toFixed(1)); out[Math.round(b.ox) + "," + Math.round(b.oz)] = r.row; });
const to = FR ? "src/frontier/far_roofs.js" : "src/city/far_roofs.js";
if (ONLY) { for (const k in out) console.log(k, JSON.stringify(out[k]).slice(0, 1500)); process.exit(0); }
fs.writeFileSync(R + to, "/* Written by tools/far-roofs.mjs, which says what it is. */\n(function(C){if(C&&" + (FR ? "" : "!") + "C.FRONTIER)C.farRoofs=" + JSON.stringify(out) + ";})(window.CBZ);\n");
console.log(n + " houses, " + glazed + " with their windows" + (threw ? " (" + threw + " threw)" : "") + ", " + solids + " solids, the worst lacks " + lack.toFixed(1) + " m2 of its outline and has " + more.toFixed(1) + " too much; " + to + ": " + Math.round(fs.statSync(R + to).size / 1024) + " KB" + (odd.length ? "\n  " + odd.join("\n  ") : ""));

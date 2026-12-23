#!/usr/bin/env node
/* tools/parked-cars.mjs — no listed car stands in a wall.

   A Frontier town's own standing cars are numbers in src/frontier/towns.js
   (`park`: [x, z, face, model] from the town's middle). They are set down long
   before the place around them is built, so nothing asks for a wall then: the
   numbers have to be true. (Seventeen were not: the streets had been laid out
   anew under them, and a cab stood in the lobby of Rivergate's bank.)

     node tools/parked-cars.mjs [town ...]            exit 1 when a listed car meets a house or
                                                      anything solid, or stands on a footpath
     node tools/parked-cars.mjs [town ...] --write    put such a car at the nearest free kerb,
                                                      along the street, and write it into the list

   Run it when a town's streets, lots or things change. It builds the towns it is asked
   for (1 to 15, all without a number) from the sixty files that make one: 1 to 3 s each. */
import fs from "node:fs";
import vm from "node:vm";
process.chdir(new URL("..", import.meta.url).pathname);
const args = process.argv.slice(2), WRITE = args.includes("--write"), LIST = "src/frontier/towns.js";

// ---- a page small enough for a town -------------------------------------------------
globalThis.window = globalThis.self = globalThis;
const pen = new Proxy({}, { get: (o, k) => k === "measureText" ? () => ({ width: 50 }) : k in o ? o[k] : () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }), set: (o, k, v) => (o[k] = v, true) });
const element = () => ({ width: 1, height: 1, style: {}, getContext: () => pen, appendChild() {}, setAttribute() {}, addEventListener() {}, toDataURL: () => "" });
globalThis.document = { createElement: element, createElementNS: element, addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], getElementsByTagName: () => [], body: element(), head: element(), documentElement: element() };
Object.assign(globalThis, { addEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, location: { search: "?mode=city&frontier=1" }, innerWidth: 390, innerHeight: 844, devicePixelRatio: 2, requestAnimationFrame: () => 0 });
const failed = [], load = (f) => { try { vm.runInThisContext(fs.readFileSync("src/" + f, "utf8"), { filename: f }); } catch (e) { failed.push(f + ": " + e.message); } };
const quiet = (fn) => { const keep = [console.log, console.warn, console.error]; console.log = console.warn = console.error = () => {}; try { return fn(); } finally { [console.log, console.warn, console.error] = keep; } };
const lambert = new Map(), cmat = (c) => { let m = lambert.get(c); if (!m) lambert.set(c, m = new THREE.MeshLambertMaterial({ color: c })); return m; };
const steps = (f) => { const r = typeof f === "function" ? f() : f; if (r && typeof r.next === "function") while (!r.next().done); };
globalThis.CBZ = { CONFIG: {}, WORLD_SEED: 90210, cmat, mat: cmat, game: { mode: "city", state: "boot" }, colliders: [], platforms: [], facadeDef: () => null, qScale: () => 1,
  sliceAt: (rect, f) => { for (const g of Array.isArray(f) ? f : [f]) try { steps(g); } catch (e) { failed.push(e.message); } return {}; } };
const land = [];
for (const k of ["onUpdate", "onAlways", "onThird"]) Object.defineProperty(CBZ, k, { get: () => () => {}, set() {} });
Object.defineProperty(CBZ, "addLandmass", { get: () => (f, o) => land.push([o, f]), set() {} });
quiet(() => {
  load("vendor/three.r187.js"); THREE.ColorManagement.enabled = false;
  CBZ.scene = new THREE.Scene(); CBZ.camera = new THREE.PerspectiveCamera();
  const F = (d, names) => names.split(" ").map((n) => d + n + ".js");
  for (const f of ["config.js", ...F("core/", "rng seed rectgrid materials lazytex"), "world/worldplan.js",
    ...F("city/", "worldmap economy settlements citytemplates villagekit townplan cityground streetkit facade_kit facade_openings"),
    ...fs.readdirSync("src/city/facades").map((n) => "city/facades/" + n),
    ...F("city/", "houselot house_plan house_yard shopplans assets placement townkit buildings street_hardware towngen motel downtown_plan highways airport_kit outskirts_kit railstock kingsport_docks"),
    ...F("frontier/", "world land trees towns places yards dress street town_walks harbour hulks border resort carlots oil ski sawmill prison port thrift")]) if (fs.existsSync("src/" + f)) load(f);
});
CBZ.CITY = CBZ.CITY || {};
if (!CBZ.frontier) { console.log("the Frontier did not load:", failed.slice(0, 5).join("; ")); process.exit(2); }
const F = CBZ.frontier, buildTown = CBZ.buildTown, ground = F.townGround, extras = F.townExtras;
let only = 0;
CBZ.buildTown = function (root, cfg) { return cfg.district === "frontier" + only ? buildTown.call(this, root, cfg) : { rect: {}, lots: [], roads: [] }; };
if (ground) F.townGround = (r, lay) => lay === F.layoutOf(only) ? ground(r, lay) : null;
if (extras) F.townExtras = (a, t, lay) => t.id === only ? extras(a, t, lay) : null;
CBZ.registerCityRegion = (a, r) => (a.regions.push(r), r); CBZ.registerCityGroundHeight = () => {};
function build(i) {
  only = i; CBZ.colliders.length = CBZ.platforms.length = 0; if (F.parked) F.parked.length = 0;
  const A = { root: new THREE.Group(), regions: [], roads: [], waterBodies: [], noSpawn: [], lots: [], shopLots: [], homeLots: [], abandonedLots: [], center: { x: 0, z: -700 }, plan: F.plan(0, -700), biomeBlends: [], groundHeightAt: (x, z) => F.height(x, z), minX: -200, maxX: 200, minZ: -900, maxZ: -500 };
  CBZ.city = Object.assign(CBZ.city || {}, { arena: A }); F.arena = A;
  quiet(() => F.settlements(A));
}

// ---- where a car may stand ----------------------------------------------------------
const L = 2.5, W = 1.05;                                    // half a car, with a hand's breadth
const away = (pts, x, z) => { let d = 1e9; for (let k = 0; k + 1 < pts.length; k++) { const [ax, az] = pts[k], [bx, bz] = pts[k + 1], ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); d = Math.min(d, Math.hypot(ax + ux * t - x, az + uz * t - z)); } return d; };
// what it meets there, in words, or "": the houses by the plan, everything solid, another car
function meets(i, x, z, face, others) {
  const lay = F.layoutOf(i), s = Math.sin(face), c = Math.cos(face), ex = L * Math.abs(s) + W * Math.abs(c), ez = L * Math.abs(c) + W * Math.abs(s);
  const box = (x0, x1, z0, z1) => { const dx = (x0 + x1) / 2 - x, dz = (z0 + z1) / 2 - z, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2; return Math.abs(dx) < hx + ex && Math.abs(dz) < hz + ez && Math.abs(dx * s + dz * c) < L + hx * Math.abs(s) + hz * Math.abs(c) && Math.abs(dx * c - dz * s) < W + hx * Math.abs(c) + hz * Math.abs(s); };
  for (const l of lay.lots.concat(lay.dead)) if (box(l.cx - l.w / 2, l.cx + l.w / 2, l.cz - l.d / 2, l.cz + l.d / 2)) return "a house, " + ((l.pick && l.pick.name) || "empty");
  for (const k of CBZ.colliders) if (k && (k.y0 || 0) < 1.3 && (k.y1 == null || k.y1 > .45) && box(k.minX, k.maxX, k.minZ, k.maxZ)) return "something solid at " + ((k.minX + k.maxX) / 2).toFixed(1) + ", " + ((k.minZ + k.maxZ) / 2).toFixed(1);
  for (const q of others) if (Math.hypot(q.x - x, q.z - z) < 6) return "another car";
  return "";
}
// off the footpaths (frontier/town_walks.js): over to the street's edge, along the street
function offPath(i, x, z, face) {
  const w = F.walks(i); if (!w) return { x, z, face };
  for (let n = 0; n < 4; n++) {
    let b = null;
    for (const [a, c, kind, r] of w.edges) {
      const A = w.nodes[a], B = w.nodes[c], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / l, uz = (B[1] - A[1]) / l, u = (x - A[0]) * ux + (z - A[1]) * uz, v = -(x - A[0]) * uz + (z - A[1]) * ux;
      const s = Math.abs(Math.sin(face - Math.atan2(ux, uz))), q = Math.abs(Math.cos(face - Math.atan2(ux, uz))), hw = kind ? 1.2 : w.rings[r].hw;
      if (u < -(2.7 * q + 1.1 * s) || u > l + 2.7 * q + 1.1 * s) continue;
      const over = hw + 2.7 * s + 1.1 * q + .15 - Math.abs(v); if (over > .02 && (!b || over > b.over)) b = { over, kind, ux, uz, v, hw, s };
    }
    if (!b) break;
    if (b.kind) { const t = (b.v < 0 ? -1 : 1) * b.over; x -= b.uz * t; z += b.ux * t; continue; }          // a crossing: on along the street
    if (b.s > .3) { const f = Math.atan2(b.ux, b.uz); face = Math.cos(face - f) < 0 ? f + Math.PI : f; }
    const to = -(b.hw + 1.3) - b.v; x -= b.uz * to; z += b.ux * to;                                          // (the street is on the path's left)
  }
  return { x, z, face };
}
const still = (i, p) => { const k = offPath(i, p.x, p.z, p.face); return Math.hypot(k.x - p.x, k.z - p.z) < .1; };
// the nearest free kerb: along a footpath's street side, off the crossings, clear of the next street's mouth
function kerb(i, x, z, others) {
  const w = F.walks(i), lanes = F.layoutOf(i).lanes, spots = []; if (!w) return null;
  for (const [a, b, kind, r] of w.edges) {
    const A = w.nodes[a], B = w.nodes[b], l = Math.hypot(B[0] - A[0], B[1] - A[1]), R = w.rings[r]; if (kind || l < 6 || !R || !lanes.some((q) => q.name === R.name)) continue;
    const ux = (B[0] - A[0]) / l, uz = (B[1] - A[1]) / l, v = -(R.hw + 1.3);
    for (let u = 3; u <= l - 3; u += 1.5) { const px = A[0] + ux * u - uz * v, pz = A[1] + uz * u + ux * v; spots.push({ d: Math.hypot(px - x, pz - z), x: px, z: pz, face: Math.atan2(ux, uz), name: R.name }); }
  }
  spots.sort((p, q) => p.d - q.d);
  return spots.find((p) => p.d < 140 && !lanes.some((q) => q.name !== p.name && away(q.pts, p.x, p.z) < q.half + 4) && still(i, p) && !meets(i, p.x, p.z, p.face, others)) || null;
}

const round = (v, n) => Math.round(v * n) / n, turn = (f) => Math.atan2(Math.sin(f), Math.cos(f));
let wrong = 0, text = WRITE ? fs.readFileSync(LIST, "utf8") : "";
for (const i of args.filter((a) => /^\d+$/.test(a)).map(Number).concat(args.some((a) => /^\d+$/.test(a)) ? [] : F.places.map((_, k) => k).filter((k) => F.hasLayout(k)))) {
  build(i);
  const [name, X, Z] = F.places[i], list = F.layoutOf(i).def.park || [], others = (F.parked || []).filter((q) => !q.wet && !q.kerb), done = [];
  for (const q of list) {
    const at = { x: X + q[0], z: Z + q[1], face: q[2] }, near = others.concat(done), why = meets(i, at.x, at.z, at.face, near) || (still(i, at) ? "" : "a footpath");
    if (!why) { done.push(at); continue; }
    wrong++; const k = kerb(i, at.x, at.z, near), n = k && [round(k.x - X, 10), round(k.z - Z, 10), round(turn(k.face), 100)];
    console.log(name + ": the " + q[3] + " at " + q[0] + ", " + q[1] + " stands in " + why + (n ? ". Free kerb: " + n.join(", ") : ". No free kerb within 140 m"));
    if (n) done.push({ x: X + n[0], z: Z + n[1] });
    if (WRITE && n) { const old = new RegExp("\\[\\s*" + [q[0], q[1], q[2]].map((v) => String(v).replace(/[.]/g, "\\.")).join(",\\s*") + ",\\s*\"" + q[3] + "\"\\]", "g"); if ((text.match(old) || []).length === 1) text = text.replace(old, "[" + n.join(", ") + ", \"" + q[3] + "\"]"); else console.log("  (not written: found " + (text.match(old) || []).length + " times)"); }
  }
  console.log(name + ": " + list.length + " cars, " + CBZ.colliders.length + " solids");
}
if (failed.length) console.log("did not load:", failed.slice(0, 4).join("; "));
if (WRITE && wrong) fs.writeFileSync(LIST, text);
console.log(wrong ? wrong + " wrong" + (WRITE ? ", written" : "") : "every listed car stands free");
process.exit(wrong && !WRITE ? 1 : 0);

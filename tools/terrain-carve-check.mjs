// tools/terrain-carve-check.mjs — plain node, no browser: THE GROUND HAS NO HOLES.
//
// The country plate (city/continent.js) is cut away under big authored floors. A cut
// triangle is a hole with only that floor in it, so the law is: cut only under a floor
// that is in the scene and STAYS, and only where it covers the whole triangle
// (CBZ.plateCarve). This runs the game's own three pieces of that law
//   src/city/continent.js   CBZ.plateCarve.footprints / inset / cut
//   src/core/citystream.js  CBZ.streamHeld, and the real sliceAt / park / free / re-run
//   src/core/slice.js       the keep circle
// on real three.js and on the phone world's own numbers (the plate grid and the 18
// footprints read out of the live iPhone-profile world, 2026-12-20), and asserts counts:
//   1. the rule this replaced, re-stated here, cuts 1354 triangles: the number the live
//      world reported (plate.userData.carvedTriangles), so this file models the game;
//      and it leaves hundreds of them with nothing over them (the white chunks);
//   2. the law cuts fewer, and in EVERY stream state (boot; every compound streamed in;
//      everything parked and freed; streamed back) each cut triangle has all three
//      corners under ONE floor that is attached to the scene: zero holes;
//   3. a floor a stream job built at boot (in range, so it is in the scene when the
//      plate is cut) is not cut under: when the job parks nothing opens;
//   4. for any cell size and any footprint, a cut triangle never reaches past its
//      footprint (the inset covers the reach from centre to corner).
//   nice -n 10 node tools/terrain-carve-check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { steps, stepped } from "./lib/steps-stub.mjs";
const ROOT = new URL("../", import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, "utf8");

/* ---- the phone world, as read (ask.mjs, world commit 2f90b726) ---------------- */
const PLATE = { minX: -7400, maxX: 10950, minZ: -8800, maxZ: 8850, seg: 480 };   // CBZ.CONTINENT_PLATE
const LIVE_CARVED = 1354;                                                         // plate.userData.carvedTriangles
const ANNEX = { cx: 380, cz: -700, radius: 120 };                                 // city.annex
// floors the boot's own builders stand under the city root: there for good
const BOOT_FLOORS = [
  ["mainland-city-surface", -194, 194, -894, -506],
  ["annex-bridge-deck", 165, 272, -709, -691],
  ["annex-bridge-road", 165, 272, -703.5, -696.5],
  ["annex-street-shoulder", 272, 484.3999938964844, -785.9000244140625, -614.0999755859375],
  ["annex-street-kerb", 272.5, 483.8999938964844, -783.739990234375, -616.260009765625],
  ["annex-street-surface", 272, 484.3999938964844, -783.5, -616.5],
  ["airfield-surface:halloran", -1120, 70, -280, 40],
  ["", -345, 70, 40, 58.5],
  ["gov-cityhall-surface", -453, -305, -751, -615],                               // in range at boot: built there
];
// the nine compounds that stream (city/govcomplex.js: declared at boot, built by a job)
const GOV = [
  ["capitol", 2174, 2438, -4573, -4349], ["execmansion", -2299, -2051, -4538, -4294],
  ["governor", -2254, -2066, -3388, -3212], ["agency", -2874, -2566, -1462, -1198],
  ["defence", -76, 316, 4526, 4914], ["compound", 8052, 8208, 2526, 2674],
  ["finca", 8906, 9134, 3552, 3748], ["cliffhouse", -1764, -1596, -7408, -7252],
  ["freeport", -1946, -1754, 4618, 4782],
];

/* ---- a world: the three game files over real three, as a phone ----------------- */
function world(withJobFloor) {
  const ctx = vm.createContext({ console, Math, performance, queueMicrotask, URLSearchParams, JSON, Map, Set, WeakMap, WeakSet,
    Float32Array, Float64Array, Uint32Array, Uint16Array, Uint8Array, Int8Array, Int16Array, Int32Array,
    location: { search: "?stream=1" } });
  ctx.window = ctx; ctx.self = ctx;
  const P = { pos: { x: 0, y: 0, z: -700 } };
  const CBZ = ctx.CBZ = {
    CONFIG: {}, colliders: [], platforms: [], isMobileDevice: true, deviceClass: "phone",
    onUpdate() {}, onAlways() {}, addLandmass() {}, player: P, game: { mode: "city" }, steps, stepped,
    // core/sight.js on the phone tier, on foot (fog end 480, detail ring 296)
    sight: () => ({ far: 480, near: 259, detail: 296, build: 611, airborne: false, x: P.pos.x, y: 0, z: P.pos.z, eyeOff: 0, speed: 0 }),
  };
  vm.runInContext(read("src/vendor/three.r187.js"), ctx);
  for (const f of ["src/core/slice.js", "src/core/citystream.js", "src/city/continent.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const THREE = ctx.THREE;
  const scene = CBZ.scene = new THREE.Scene(), root = new THREE.Group();
  scene.add(root);
  const city = { root, annex: ANNEX, _authoredSurfaceBounds: [] };
  CBZ.city = { arena: city };
  // a floor: two triangles at exact world coordinates, tagged as every builder tags its ground
  function floor(parent, name, x0, x1, z0, z1) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([x0, 0.02, z0, x1, 0.02, z0, x0, 0.02, z1, x1, 0.02, z1]), 3));
    g.setIndex([0, 2, 1, 2, 3, 1]);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    m.name = name; m.userData.terrain = true; m.userData.worldSurface = true;
    parent.add(m);
    return m;
  }
  if (!CBZ.streamBegin(0, -700)) throw new Error("the streamer did not start");
  for (const [n, x0, x1, z0, z1] of BOOT_FLOORS) floor(root, n, x0, x1, z0, z1);
  { // the Commerce Annex's island: round, so never a footprint; the cut takes its disc from city.annex
    const g = new THREE.CircleGeometry(ANNEX.radius + 2, 48); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    m.position.set(ANNEX.cx, 0, ANNEX.cz); m.name = "annex-island-surface"; m.userData.worldSurface = true; root.add(m);
  }
  const regs = [{ name: "City Hall", kind: "rect", minX: -453, maxX: -305, minZ: -751, maxZ: -615, _govOwner: "cityhall" },
    { name: "City Hall Approach", kind: "rect", minX: -392, maxX: -366, minZ: -628, maxZ: -407, _govOwner: "cityhall", road: true }];
  for (const [id, x0, x1, z0, z1] of GOV) {
    const rect = { minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
    regs.push(Object.assign({ name: id, kind: "rect", _govOwner: id }, rect));
    city._authoredSurfaceBounds.push(Object.assign({ name: "gov-" + id + "-surface", geometry: "PlaneGeometry", govOwner: id }, rect));
    const job = CBZ.sliceAt(rect, function () { floor(root, "gov-" + id + "-surface", x0, x1, z0, z1); }, { name: "gov site " + id });
    if (!job || job.state !== "queued") throw new Error("gov site " + id + " should be out of range at boot");
  }
  // a floor a stream job builds AT BOOT (288 m from the spawn, inside the phone's
  // 306 m keep circle; core/citystream.js keepR, tightened for phones in d6c3c15b):
  // nothing in today's world does this with a rectangular floor; the law must hold if one does
  let jobFloor = null;
  if (withJobFloor) {
    const rect = { minX: 100, maxX: 400, minZ: -1270, maxZ: -970 };
    jobFloor = CBZ.sliceAt(rect, function () { floor(root, "forecourt-surface", rect.minX, rect.maxX, rect.minZ, rect.maxZ); }, { name: "airport-forecourt" });
    if (!jobFloor || jobFloor.state !== "built") throw new Error("the in-range job should have run at boot");
  }
  // the plate's grid, exactly as continent.js lays it
  const W = PLATE.maxX - PLATE.minX, D = PLATE.maxZ - PLATE.minZ, SEG = PLATE.seg;
  const geo = new THREE.PlaneGeometry(W, D, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const ox = (PLATE.minX + PLATE.maxX) / 2, oz = (PLATE.minZ + PLATE.maxZ) / 2;
  return { ctx, CBZ, THREE, scene, root, city, regs, P, jobFloor, geo, ox, oz, cellX: W / SEG, cellZ: D / SEG };
}

/* ---- is every cut triangle under one floor that is in the scene now? ----------- */
function fillsNow(w) {
  const rects = [], box = new w.THREE.Box3(); let island = false;
  w.scene.updateMatrixWorld(true);
  w.scene.traverse(function (o) {                       // a parked or freed floor is not under the scene
    if (!o.isMesh || !o.userData.worldSurface) return;
    if (o.geometry.type === "CircleGeometry") { island = island || o.name === "annex-island-surface"; return; }
    box.setFromObject(o); rects.push([box.min.x, box.max.x, box.min.z, box.max.z]);
  });
  return { rects, island };
}
function holes(w, mask) {
  const F = fillsNow(w), pos = w.geo.attributes.position, ix = w.geo.index.array, E = 1e-6;
  const R = ANNEX.radius + 2 + E;
  let cut = 0, open = 0; const where = new Map();
  for (let t = 0; t < ix.length / 3; t++) {
    if (mask[t >> 3] & (1 << (t & 7))) continue;
    cut++;
    const X = [], Z = [];
    for (let k = 0; k < 3; k++) { X.push(pos.getX(ix[t * 3 + k]) + w.ox); Z.push(pos.getZ(ix[t * 3 + k]) + w.oz); }
    let ok = F.island && [0, 1, 2].every((k) => Math.hypot(X[k] - ANNEX.cx, Z[k] - ANNEX.cz) <= R);
    for (let i = 0; !ok && i < F.rects.length; i++) {
      const r = F.rects[i];
      ok = [0, 1, 2].every((k) => X[k] >= r[0] - E && X[k] <= r[1] + E && Z[k] >= r[2] - E && Z[k] <= r[3] + E);
    }
    if (!ok) { open++; const key = Math.round((X[0] + X[1] + X[2]) / 3 / 400) + "," + Math.round((Z[0] + Z[1] + Z[2]) / 3 / 400); where.set(key, (where.get(key) || 0) + 1); }
  }
  return { cut, open, floors: F.rects.length, cells: where.size };
}

/* ---- the rule this replaced (continent.js before 2026-12-20), for the numbers --- */
// every footprint cut, declared or not; pads named gov-* (and mini-city / settlement
// pads) to 1.5 m from their edge, everything else to min(32, diagonal + 2)
function oldCut(w, bounds) {
  const inset = Math.min(32, Math.hypot(w.cellX, w.cellZ) + 2);
  const pad = /^(gov-.*-surface|mini-city-surface|country-settlement-surface)$/;
  const marked = bounds.map((b) => Object.assign({}, b, { carve: true }));
  const big = marked.filter((b) => !pad.test(b.name)), small = marked.filter((b) => pad.test(b.name));
  const a = w.CBZ.plateCarve.cut(w.geo.attributes.position, w.geo.index.array, w.ox, w.oz, big, ANNEX, inset);
  const b = w.CBZ.plateCarve.cut(w.geo.attributes.position, w.geo.index.array, w.ox, w.oz, small, null, 1.5);
  const mask = new Uint8Array(a.mask.length); let carved = 0;
  for (let i = 0; i < mask.length; i++) mask[i] = a.mask[i] & b.mask[i];
  for (let t = 0; t < w.geo.index.count / 3; t++) if (!(mask[t >> 3] & (1 << (t & 7)))) carved++;
  return { mask, carved };
}

let bad = 0;
const fail = (m) => { bad++; console.log("FAIL " + m); };
const eq = (what, got, want) => { if (got !== want) fail(what + ": " + got + ", expected " + want); };
const far = (w) => { w.P.pos.x = 30000; w.P.pos.z = 30000; w.CBZ.streamTick(true); w.CBZ.streamTick(true); };
const count = (w, st) => w.CBZ.streamJobs.filter((j) => j.state === st).length;

/* ---- 1 + 2: the phone world -------------------------------------------------- */
{
  const w = world(false), PC = w.CBZ.plateCarve;
  const fp = PC.footprints(w.city, w.regs);
  const inset = PC.inset(w.cellX, w.cellZ);
  eq("footprints", fp.length, 18);
  eq("footprints that may cut", fp.filter((b) => b.carve).length, 9);
  eq("declared compounds that may cut", fp.filter((b) => b.carve && /^gov-/.test(b.name) && b.name !== "gov-cityhall-surface").length, 0);
  eq("seam inset (m)", inset, 32);

  const old = oldCut(w, fp);
  eq("the old rule's cut (the live world reported " + LIVE_CARVED + ")", old.carved, LIVE_CARVED);
  const oldBoot = holes(w, old.mask);
  if (!(oldBoot.open > 700)) fail("the old rule should leave the unbuilt compounds open (got " + oldBoot.open + ")");
  console.log("old rule   boot             cut " + old.carved + "  holes " + oldBoot.open + " in " + oldBoot.cells + " places  (floors in scene " + oldBoot.floors + ")");

  const cut = PC.cut(w.geo.attributes.position, w.geo.index.array, w.ox, w.oz, fp, ANNEX, inset);
  eq("the law's cut", cut.carved, 622);
  eq("index length", cut.index.length, (w.geo.index.count / 3 - cut.carved) * 3);
  const row = (label, h) => { console.log("the law    " + label.padEnd(17) + "cut " + h.cut + "  holes " + h.open + "  (floors in scene " + h.floors + "; jobs built " + count(w, "built") + " parked " + count(w, "parked") + " queued " + count(w, "queued") + ")"); eq("holes, " + label, h.open, 0); };
  let h = holes(w, cut.mask); row("boot", h); eq("floors at boot", h.floors, 9);
  for (const g of GOV) w.CBZ.streamEnsurePoint((g[1] + g[2]) / 2, (g[3] + g[4]) / 2, 100);
  h = holes(w, cut.mask); row("all streamed in", h); eq("floors with every compound in", h.floors, 18);
  // with the pads in, the old rule's whole-site holes close and its teeth past the pads' edges remain
  const oldIn = holes(w, old.mask);
  console.log("old rule   all streamed in  cut " + old.carved + "  holes " + oldIn.open + " in " + oldIn.cells + " places (teeth past the pads' edges)");
  if (!(oldIn.open > 0 && oldIn.open < oldBoot.open)) fail("the old rule's teeth: " + oldIn.open);
  far(w);
  h = holes(w, cut.mask); row("parked and freed", h); eq("floors with every compound gone", h.floors, 9);
  eq("compound jobs freed back to queued", count(w, "queued"), 9);
  for (const g of GOV) w.CBZ.streamEnsurePoint((g[1] + g[2]) / 2, (g[3] + g[4]) / 2, 100);
  h = holes(w, cut.mask); row("streamed back", h); eq("floors streamed back", h.floors, 18);
}

/* ---- 3: a floor a stream job built at boot ----------------------------------- */
{
  const w = world(true), PC = w.CBZ.plateCarve;
  const fp = PC.footprints(w.city, w.regs), inset = PC.inset(w.cellX, w.cellZ);
  const jf = fp.find((b) => b.name === "forecourt-surface");
  if (!jf) fail("the job's floor is not a footprint (the land would not flatten under it)");
  else eq("the job's floor may cut", jf.carve, false);
  if (w.CBZ.streamHeld()(w.root.children[0])) fail("a boot floor reads as held by a job");
  const cut = PC.cut(w.geo.attributes.position, w.geo.index.array, w.ox, w.oz, fp, ANNEX, inset);
  eq("the law's cut with a job-built floor in the scene", cut.carved, 622);
  const old = oldCut(w, fp);
  const before = holes(w, cut.mask), oldBefore = holes(w, old.mask);
  far(w);
  if (w.jobFloor.state === "built") fail("the job did not park");
  const after = holes(w, cut.mask), oldAfter = holes(w, old.mask);
  eq("holes with the job's floor in", before.open, 0);
  eq("holes with the job's floor parked", after.open, 0);
  if (!(oldAfter.open > oldBefore.open)) fail("the old rule should open under the parked floor");
  console.log("job floor  in / parked      the law: holes " + before.open + " / " + after.open + "   old rule: holes " + oldBefore.open + " / " + oldAfter.open + " (cut " + old.carved + ")");
}

/* ---- 4: no cut triangle reaches past its footprint, whatever the cell --------- */
{
  const w = world(false), PC = w.CBZ.plateCarve, THREE = w.THREE;
  let seed = 90210; const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let tris = 0, out = 0, cases = 0;
  for (const cell of [17, 38.23, 47, 52, 80, 120]) for (let n = 0; n < 12; n++) {
    const cz = cell * (0.7 + rnd() * 0.6), SEG = 40, W = cell * SEG, D = cz * SEG;
    const geo = new THREE.PlaneGeometry(W, D, SEG, SEG); geo.rotateX(-Math.PI / 2);
    const inset = PC.inset(cell, cz);
    const x0 = (rnd() - 0.5) * W * 0.5, z0 = (rnd() - 0.5) * D * 0.5;
    const b = { name: "f", minX: x0, maxX: x0 + 70 + rnd() * W * 0.4, minZ: z0, maxZ: z0 + 70 + rnd() * D * 0.4, carve: true };
    const ann = { cx: (rnd() - 0.5) * W * 0.6, cz: (rnd() - 0.5) * D * 0.6, radius: 60 + rnd() * 5 * cell };
    const c = PC.cut(geo.attributes.position, geo.index.array, 0, 0, [b], ann, inset);
    const pos = geo.attributes.position, ix = geo.index.array; cases++;
    for (let t = 0; t < ix.length / 3; t++) {
      if (c.mask[t >> 3] & (1 << (t & 7))) continue;
      tris++;
      let inR = true, inC = true;
      for (let k = 0; k < 3; k++) {
        const x = pos.getX(ix[t * 3 + k]), z = pos.getZ(ix[t * 3 + k]);
        if (x < b.minX - 1e-6 || x > b.maxX + 1e-6 || z < b.minZ - 1e-6 || z > b.maxZ + 1e-6) inR = false;
        if (Math.hypot(x - ann.cx, z - ann.cz) > ann.radius + 2 + 1e-6) inC = false;
      }
      if (!inR && !inC) out++;
    }
  }
  eq("cut triangles reaching past their footprint (" + tris + " cut over " + cases + " grids, cells 17..120 m)", out, 0);
  if (!(tris > 3000)) fail("the property test cut too little to mean anything (" + tris + ")");
  console.log("any cell   " + cases + " grids, cells 17..120 m: " + tris + " triangles cut, " + out + " reach past their footprint");
}

console.log(bad ? "FAIL " + bad : "OK the plate is cut only under floors that stay: 0 holes in every stream state");
process.exit(bad ? 1 : 0);

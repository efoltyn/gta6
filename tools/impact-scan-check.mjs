#!/usr/bin/env node
/* tools/impact-scan-check.mjs — THE IMPACT PATHS' WALL SEARCHES, IN NODE.

   Loads the REAL src/systems/physics.js into a vm (bare CBZ stub, no THREE, no
   world) and proves two replacements give the answers the old code gave.

   A. FIVE WHOLE-ARRAY WALKS BECAME A GRID QUERY. city/buildings.js
      cityDamageBuilding + cityWoundWall, city/aircraftimpact.js facadeAt +
      wallNear and systems/impactbus.js facadeAt each walked every collider in
      the city to find the wall at an impact, and each keeps the FIRST box that
      qualifies (or the first of the nearest), so the array's order is part of
      the answer. They now walk CBZ.collidersNearOrdered(x, z, r): the same
      loop body over the boxes the grid holds round the point, sorted into
      array order. Here the five loop bodies (copied from those files) run
      over the whole array and over the query, at 180 impact points in
      a synthetic city of 48,000 boxes, before and after the array is edited
      every way the game edits it; the chosen box (and the face / normal
      derived from it) must be the same object every time.

   B. A BROKEN PROP'S BOXES LEAVE IN PLACE. city/props.js dropCols spliced
      each box out and marked the grid dirty, so the next query rebuilt it.
      Two identical worlds take the same blast (6 props broken, a collider
      query after each, as the debris does): the old edit in one, the new
      (CBZ.colliderRemoveMany) in the other. Arrays and every query answer
      must match box for box, in order; the rebuild counts are printed.

   Deterministic (seeded), no wall-clock assertions.
     nice -n 10 node tools/impact-scan-check.mjs        exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url);
const SRC = readFileSync(new URL("src/systems/physics.js", ROOT), "utf8");
const noop = () => {};
function makeWorld() {
  const CBZ = {
    colliders: [], platforms: [], TUNE: {}, CONFIG: {}, keys: {},
    player: { pos: { x: 0, y: 0, z: 0 }, radius: 0.38 }, playerChar: {},
    lerpAngle: (a) => a, animChar: noop, onUpdate: noop,
    game: { mode: "city" },
  };
  const ctx = vm.createContext({ window: { CBZ }, console, Math, performance: { now: () => 0 } });
  ctx.window.window = ctx.window;
  vm.runInContext(SRC, ctx, { filename: "src/systems/physics.js" });
  return CBZ;
}

let fails = 0, passes = 0;
function check(ok, name, detail) {
  if (ok) passes++; else fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`);
}
function rng32(seed) {
  let a = seed >>> 0;
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---- a synthetic city: blocks of towers (a thin wall box per face per
   storey, glass panes, floor slabs), kerbs, posts, a few parked aircraft and
   a few boxes of the hidden prison, in the order a city builder pushes them */
function buildCity(CBZ, seed, want) {
  const r = rng32(seed), cols = [];
  const opaque = { transparent: false }, glass = { transparent: true };
  let id = 0;
  const add = (c) => { c.id = id++; cols.push(c); return c; };
  const BLOCK = 60, GRID = 40;                     // 40 x 40 lots, 2.4 km square
  let lot = 0;
  while (cols.length < want) {
    const lx = (lot % GRID) * BLOCK - GRID * BLOCK / 2, lz = Math.floor(lot / GRID) * BLOCK - GRID * BLOCK / 2;
    lot++;
    const w = 14 + Math.floor(r() * 26), d = 14 + Math.floor(r() * 26), storeys = 1 + Math.floor(r() * r() * 30);
    const cx = lx + BLOCK / 2, cz = lz + BLOCK / 2, FH = 3.4;
    const bld = { down: r() < 0.03 };
    const group = { userData: {}, parent: null };
    for (let s = 0; s < storeys && cols.length < want; s++) {
      const y0 = s * FH, y1 = y0 + FH;
      const wallRef = () => ({ isMesh: true, material: opaque, parent: group, userData: {} });
      add({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2 - 0.15, maxZ: cz - d / 2 + 0.15, y0, y1, ref: wallRef(), bld });
      add({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz + d / 2 - 0.15, maxZ: cz + d / 2 + 0.15, y0, y1, ref: wallRef(), bld });
      add({ minX: cx - w / 2 - 0.15, maxX: cx - w / 2 + 0.15, minZ: cz - d / 2, maxZ: cz + d / 2, y0, y1, ref: wallRef(), bld });
      add({ minX: cx + w / 2 - 0.15, maxX: cx + w / 2 + 0.15, minZ: cz - d / 2, maxZ: cz + d / 2, y0, y1, ref: wallRef(), bld });
      if (r() < 0.5) add({ minX: cx - 2, maxX: cx + 2, minZ: cz + d / 2 - 0.05, maxZ: cz + d / 2 + 0.05, y0: y0 + 0.9, y1: y1 - 0.4, ref: { isMesh: true, material: glass, parent: group, userData: {} }, isGlass: true, bld });
      if (r() < 0.25) add({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, y0: y1 - 0.3, y1, bld });        // a floor slab, no mesh
    }
    add({ minX: lx + 1, maxX: lx + BLOCK - 1, minZ: lz + 0.5, maxZ: lz + 0.9 });                                                  // a kerb: no y-band at all
    add({ minX: lx + 3, maxX: lx + 3.3, minZ: lz + 3, maxZ: lz + 3.3, y0: 0, y1: 6, ref: { isMesh: true, material: opaque, parent: { userData: {} }, userData: {} } });   // a lamp post
    if (r() < 0.04) add({ minX: cx - 9, maxX: cx + 9, minZ: cz - d / 2 - 24, maxZ: cz - d / 2 - 6, y0: 0.2, y1: 5, ref: { isMesh: false, userData: { aircraftDims: true }, parent: null } });   // a parked aircraft
    if (r() < 0.02) add({ minX: cx - 5, maxX: cx + 5, minZ: cz - 5, maxZ: cz + 5, y0: 0, y1: 9, _prison: true, ref: { isMesh: true, material: opaque, parent: null, userData: {} } });      // a box of the (hidden) prison
  }
  for (const c of cols) CBZ.colliders.push(c);
  return cols;
}

/* ---- the five searches: each loop body as it stands in the game, taking the
   list it walks. OLD = CBZ.colliders; NEW = CBZ.collidersNearOrdered(...) ---- */
function isAircraftCollider(c) {
  let o = c && c.ref;
  while (o) { if (o.userData && (o.userData.aircraftDims || o.userData.hijackable || o.userData.craft)) return true; o = o.parent; }
  return false;
}
// city/buildings.js cityDamageBuilding (r = 6)
function damageBuilding(list, x, y, z) {
  let best = null, bestD = 1e9, bnx = 0, bnz = 1, bsx = x, bsz = z, bsy = y;
  const searchR2 = 36;
  for (let i = 0; i < list.length; i++) {
    const c = list[i]; if (c.y1 == null || c.y1 < y - 1.2) continue;
    const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
    const sx = Math.max(c.minX, Math.min(c.maxX, x)), sz = Math.max(c.minZ, Math.min(c.maxZ, z));
    const dx = x - sx, dz = z - sz, dd = dx * dx + dz * dz;
    if (dd > searchR2 || dd >= bestD) continue;
    bestD = dd; best = c;
    const wx = c.maxX - c.minX, wz = c.maxZ - c.minZ;
    if (wx >= wz) { bnz = (z - cz) < 0 ? -1 : 1; bnx = 0; bsz = bnz < 0 ? c.minZ - 0.04 : c.maxZ + 0.04; bsx = sx; }
    else { bnx = (x - cx) < 0 ? -1 : 1; bnz = 0; bsx = bnx < 0 ? c.minX - 0.04 : c.maxX + 0.04; bsz = sz; }
    bsy = Math.max(c.y0 + 0.4, Math.min(c.y1 - 0.4, y));
  }
  return { c: best, k: [bnx, bnz, bsx, bsy, bsz].join(",") };
}
// city/buildings.js cityWoundWall (r = 2.5)
function woundWall(list, x, y, z) {
  let best = null, bestD = 1e9; const sr2 = 6.25;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.y1 == null || !c.ref || !c.ref.isMesh) continue;
    if (y < c.y0 - 0.3 || y > c.y1 + 0.3) continue;
    if (c.y1 - c.y0 < 1.6) continue;
    if (Math.min(c.maxX - c.minX, c.maxZ - c.minZ) > 0.9) continue;
    const mt = c.ref.material; if (mt && mt.transparent) continue;
    if (c.bld && c.bld.down) continue;                          // shellOf + isBuildingDown
    const px = Math.max(c.minX, Math.min(c.maxX, x)), pz = Math.max(c.minZ, Math.min(c.maxZ, z));
    const dx = x - px, dz = z - pz, dd = dx * dx + dz * dz;
    if (dd > sr2 || dd >= bestD) continue;
    bestD = dd; best = c;
  }
  return { c: best, k: "" };
}
// city/aircraftimpact.js facadeAt (r = 0.01)
function planeFacadeAt(list, x, y, z) {
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
    const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1 != null ? c.y1 : 18;
    if (y1 - y0 <= 2.5) continue;
    if (y < y0 - 1.2 || y > y1) continue;
    if (isAircraftCollider(c)) continue;
    return { c: c, k: "" };
  }
  return { c: null, k: "" };
}
// city/aircraftimpact.js wallNear's second search (r = 3)
function planeWallNear(list, x, y, z) {
  let best = null, bd = 9;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c.ref || !c.ref.material || c.ref.material.transparent) continue;
    const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1 != null ? c.y1 : 18;
    if (y1 - y0 <= 1.6 || y < y0 - 1.2 || y > y1 + 1.2) continue;
    if (isAircraftCollider(c)) continue;
    const sx = Math.max(c.minX, Math.min(c.maxX, x)), sz = Math.max(c.minZ, Math.min(c.maxZ, z));
    const d = (x - sx) * (x - sx) + (z - sz) * (z - sz);
    if (d < bd) { bd = d; best = c; }
  }
  return { c: best, k: "" };
}
// systems/impactbus.js facadeAt (r = pad = 1.6)
function busFacadeAt(list, x, y, z) {
  const pad = 1.6, F = { x: 0, y: 0, z: 0, nx: 0, nz: 0 };
  let best = null, bestPen = Infinity;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.minX == null) continue;
    const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1 != null ? c.y1 : 18;
    if (y1 - y0 < 3) continue;
    if (y < y0 - pad || y > y1 + pad) continue;
    if (x < c.minX - pad || x > c.maxX + pad || z < c.minZ - pad || z > c.maxZ + pad) continue;
    const dxn = Math.abs(x - c.minX), dxp = Math.abs(c.maxX - x);
    const dzn = Math.abs(z - c.minZ), dzp = Math.abs(c.maxZ - z);
    const m = Math.min(dxn, dxp, dzn, dzp);
    if (m >= bestPen) continue;
    bestPen = m; best = c;
    F.y = Math.max(0.8, Math.min(y1 - 0.4, y));
    if (m === dxn) { F.x = c.minX; F.z = z; F.nx = -1; F.nz = 0; }
    else if (m === dxp) { F.x = c.maxX; F.z = z; F.nx = 1; F.nz = 0; }
    else if (m === dzn) { F.x = x; F.z = c.minZ; F.nx = 0; F.nz = -1; }
    else { F.x = x; F.z = c.maxZ; F.nx = 0; F.nz = 1; }
  }
  return { c: best, k: best ? [F.x, F.y, F.z, F.nx, F.nz].join(",") : "" };
}
const SEARCHES = [
  { name: "buildings.js cityDamageBuilding", fn: damageBuilding, r: 6 },
  { name: "buildings.js cityWoundWall", fn: woundWall, r: 2.5 },
  { name: "aircraftimpact.js facadeAt", fn: planeFacadeAt, r: 0.01 },
  { name: "aircraftimpact.js wallNear", fn: planeWallNear, r: 3 },
  { name: "impactbus.js facadeAt", fn: busFacadeAt, r: 1.6 },
];

/* impact points: on walls, inside towers, in the street, high up a face, on
   exact cell and box edges (ties and boundaries are where an order bug hides) */
function impactPoints(cols, seed, n) {
  const r = rng32(seed), pts = [];
  while (pts.length < n) {
    const c = cols[Math.floor(r() * cols.length)];
    const k = pts.length % 6;
    const mx = (c.minX + c.maxX) / 2, mz = (c.minZ + c.maxZ) / 2;
    const y = k === 4 ? 1.4 : (c.y0 != null ? c.y0 : 0) + r() * 4;
    if (k === 0) pts.push([mx + (r() - 0.5) * 2, y, mz + (r() - 0.5) * 2]);                 // on / in the box
    else if (k === 1) pts.push([c.minX - r() * 7, y, mz + (r() - 0.5) * 10]);               // off its west face, up to 7 m
    else if (k === 2) pts.push([c.maxX, y, c.maxZ]);                                        // exactly its corner (ties)
    else if (k === 3) pts.push([Math.round(mx / 8) * 8, y, Math.round(mz / 8) * 8]);        // exactly a grid line
    else if (k === 4) pts.push([mx + (r() - 0.5) * 40, y, mz + (r() - 0.5) * 40]);          // the street near it
    else pts.push([c.minX - 6, y, c.minZ - 6]);                                             // exactly 6 m out (the search rim)
  }
  return pts;
}

function compareAll(CBZ, pts, label) {
  const scratch = [];
  let diffs = 0, found = 0, oldVisited = 0, newVisited = 0, first = "";
  for (const S of SEARCHES) {
    for (const p of pts) {
      const a = S.fn(CBZ.colliders, p[0], p[1], p[2]);
      const near = CBZ.collidersNearOrdered(p[0], p[2], S.r, scratch);
      const b = S.fn(near, p[0], p[1], p[2]);
      oldVisited += CBZ.colliders.length; newVisited += near.length;
      if (a.c) found++;
      if (a.c !== b.c || a.k !== b.k) { diffs++; if (!first) first = `${S.name} at ${p.map((v) => v.toFixed(2))}: old #${a.c && a.c.id} new #${b.c && b.c.id}`; }
    }
  }
  check(diffs === 0, `${label}: 5 searches x ${pts.length} points pick the same box`,
    `found ${found} of ${SEARCHES.length * pts.length}; boxes visited old ${oldVisited.toLocaleString("en-US")} new ${newVisited.toLocaleString("en-US")} (${(oldVisited / Math.max(1, newVisited)).toFixed(0)}x fewer)${first ? "  FIRST DIFF " + first : ""}`);
}
function orderIsArrayOrder(CBZ, label) {
  CBZ.collidersNearOrdered(0, 0, 1, []);           // (a query files anything pending)
  const cols = CBZ.colliders; let bad = 0;
  for (let i = 1; i < cols.length; i++) if (!(cols[i]._ord > cols[i - 1]._ord)) bad++;
  check(bad === 0, `${label}: _ord rises along the whole array`, `${cols.length} boxes, ${bad} out of order`);
}

/* =============================== A =============================== */
{
  const CBZ = makeWorld();
  const cols = buildCity(CBZ, 90210, 48000);
  const pts = impactPoints(cols, 7, 180);
  check(typeof CBZ.collidersNearOrdered === "function", "physics.js exports CBZ.collidersNearOrdered");
  compareAll(CBZ, pts, "A1 fresh city");
  orderIsArrayOrder(CBZ, "A1");
  check(CBZ.colliderGridWork.rebuilds === 1, "A1 one grid build for the whole pass", `rebuilds ${CBZ.colliderGridWork.rebuilds}`);

  // every way the game edits the array, then the same comparison
  const r = rng32(11);
  const gone = [];
  for (let i = 0; i < 600; i++) { const c = CBZ.colliders[Math.floor(r() * CBZ.colliders.length)]; if (CBZ.colliderRemove(c)) gone.push(c); }      // panes bursting
  const drop = new Set(); for (let i = 0; i < 900; i++) drop.add(CBZ.colliders[Math.floor(r() * CBZ.colliders.length)]);
  CBZ.colliderRemoveMany(drop);                                                                                                               // a job parked
  for (let i = 0; i < 300; i++) CBZ.colliderAdd(gone[i]);                                                                                     // debris settling
  CBZ.colliderAddMany(Array.from(drop).slice(0, 500));                                                                                        // a job back
  for (let i = 300; i < 400; i++) CBZ.colliders.push(gone[i]);                                                                                // 225 call sites still push
  const before = CBZ.colliderGridWork.rebuilds;
  compareAll(CBZ, pts, "A2 after in-place removes, adds and raw pushes");
  orderIsArrayOrder(CBZ, "A2");
  check(CBZ.colliderGridWork.rebuilds === before, "A2 none of those edits cost a rebuild", `rebuilds ${CBZ.colliderGridWork.rebuilds}`);
  check(CBZ.colliderGridAudit().ok, "A2 the edited grid is the grid a rebuild makes");

  CBZ.colliders.splice(1234, 1); CBZ.markCollidersDirty();                                                                                    // an edit nobody told the grid about
  compareAll(CBZ, pts, "A3 after a raw splice + markCollidersDirty");
  orderIsArrayOrder(CBZ, "A3");
}

/* =============================== B =============================== */
{
  const OLD = makeWorld(), NEW = makeWorld();
  const colsO = buildCity(OLD, 4242, 12000), colsN = buildCity(NEW, 4242, 12000);
  // six street props at one blast, 1-3 boxes each, standing where builders put them (mid-array)
  const props = [];
  const r = rng32(3);
  for (let k = 0; k < 6; k++) {
    const at = 2000 + Math.floor(r() * 8000), n = 1 + Math.floor(r() * 3), ids = [];
    for (let j = 0; j < n; j++) ids.push(at + j * 7);
    props.push(ids);
  }
  const blast = { x: colsO[props[0][0]].minX, z: colsO[props[0][0]].minZ };
  const same = (a, b) => a.length === b.length && a.every((c, i) => c.id === b[i].id);
  const q0 = OLD.queryCollidersNear(blast.x, blast.z, 30, []), q1 = NEW.queryCollidersNear(blast.x, blast.z, 30, []);
  check(same(q0, q1), "B the two worlds start the same", `${q0.length} boxes within 30 m of the blast`);
  const r0 = OLD.colliderGridWork.rebuilds, r1 = NEW.colliderGridWork.rebuilds;
  const b0 = OLD.colliderGridWork.rebuiltBoxes, b1 = NEW.colliderGridWork.rebuiltBoxes;
  let diff = 0, scanned = 0;
  for (const ids of props) {
    // OLD dropCols: an indexOf + splice per box, then the grid is dirty
    const listO = ids.map((i) => colsO[i]);
    let hit = false;
    for (const c of listO) { const i = OLD.colliders.indexOf(c); scanned += i < 0 ? OLD.colliders.length : i + 1; if (i >= 0) { OLD.colliders.splice(i, 1); hit = true; } }
    if (hit) OLD.markCollidersDirty();
    // NEW dropCols
    NEW.colliderRemoveMany(ids.map((i) => colsN[i]));
    // the next thing a blast does: the broken prop's debris asks what is round it
    const a = OLD.queryCollidersNear(blast.x, blast.z, 12, []), b = NEW.queryCollidersNear(blast.x, blast.z, 12, []);
    if (!same(a, b)) diff++;
  }
  check(diff === 0, "B every query after each broken prop answers the same boxes in the same order");
  check(same(OLD.colliders, NEW.colliders), "B the arrays end the same", `${NEW.colliders.length} boxes`);
  const oldRe = OLD.colliderGridWork.rebuilds - r0, newRe = NEW.colliderGridWork.rebuilds - r1;
  check(newRe === 0 && oldRe === props.length, "B full grid rebuilds for the 6 props",
    `old ${oldRe} (${(OLD.colliderGridWork.rebuiltBoxes - b0).toLocaleString("en-US")} boxes re-filed, ${scanned.toLocaleString("en-US")} array slots searched) new ${newRe} (${NEW.colliderGridWork.rebuiltBoxes - b1} boxes re-filed)`);
  check(NEW.colliderGridAudit().ok, "B the in-place grid is the grid a rebuild makes");
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);

// tools/lazy-interior-check.mjs — plain node, no browser, no world: a phone's
// late-furnished interiors (core/batch.js THE FAR INTERIOR).
//
// Loads the REAL three r187, core/staticfreeze.js, core/batch.js and
// city/localinst.js in one vm context, stands three small shells under a city
// root (walls with colliders and LOS, a slab, trim), runs the boot passes
// (batch, pools, freeze), queues each shell's furnishing the way
// city/buildings.js does, and drives the real 38.1 / 98.7 / 99.9 updaters.
// It asserts COUNTS only (meshes that would draw, vertices, ledger entries),
// never time:
//   1. a viewer high over the roofs, or flying, furnishes nothing (the old
//      plan-distance rule would have);
//   2. a viewer at the door furnishes that building, one building a tick, the
//      nearest first, and what the build made is merged in that same tick:
//      nothing is left loose but what no merge may take (glass);
//   3. every merged vertex is accounted for (rooms + shell = the sources);
//   4. from the low-pass pose the furnished building costs its shell, a pool
//      and its glass, not one draw a box; the flag-off world costs them all;
//   5. inside the building, its rooms near the viewer's floor draw and no
//      other building's do;
//   6. the building's ledger holds the late pieces: batchHideGroup takes its
//      late shell, rooms and pooled lamps away, batchShowGroup brings them back;
//   7. only what the build made is touched (a mesh that was already there,
//      and one that joined later, keep their identity and their live matrix);
//   8. flag off then on in ONE world ends at exactly the flag-on numbers.
//
//   nice -n 10 node tools/lazy-interior-check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, "utf8");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL  " + m); } else console.log("ok    " + m); };
const eq = (a, b, m) => ok(a === b, m + " (" + a + (a === b ? "" : ", wanted " + b) + ")");

const FH = 3.2;
const SHELLS = [                         // name, centre, storeys
  { name: "block", ox: 0, oz: 0, st: 10 },
  { name: "shop", ox: 60, oz: 0, st: 4 },
  { name: "spire", ox: 0, oz: 90, st: 52 },
];
const W = 24, D = 24;

function world(flag) {
  const ctx = vm.createContext({ console, performance, queueMicrotask });
  ctx.window = ctx; ctx.self = ctx;
  ctx.document = { readyState: "loading" };
  ctx.addEventListener = () => {};
  const ups = [], always = [];
  ctx.CBZ = {
    CONFIG: { LAZY_INTERIOR_MERGE: flag }, isMobileDevice: true, deviceClass: "phone",
    colliders: [], platforms: [], losBlockers: [], game: { mode: "city" },
    onUpdate(o, f) { ups.push([o, f]); }, onAlways(o, f) { always.push([o, f]); },
    player: { pos: { x: 1e4, y: 0, z: 1e4 }, _aircraft: null, driving: false, speed: 0 },
    isBuildingDown: () => false,
  };
  vm.runInContext(read("src/vendor/three.r187.js"), ctx, { filename: "three.r187.js" });
  vm.runInContext("CBZ.scene = new THREE.Scene(); CBZ.camera = new THREE.PerspectiveCamera(60, 390 / 844, 0.2, 5600);", ctx);
  for (const f of ["src/core/staticfreeze.js", "src/core/batch.js", "src/city/localinst.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const T = ctx.THREE, C = ctx.CBZ;
  ups.sort((a, b) => a[0] - b[0]); always.sort((a, b) => a[0] - b[0]);

  const root = new T.Group(); root.userData.shells = [];
  C.scene.add(root); C.city = { arena: { root } };
  const unit = new T.BoxGeometry(1, 1, 1), cyl = new T.CylinderGeometry(0.2, 0.2, 1, 8);
  const mats = new Map();
  const cmat = (hex) => { let m = mats.get(hex); if (!m) mats.set(hex, m = new T.MeshLambertMaterial({ color: hex })); return m; };
  const screen = new T.MeshLambertMaterial({ color: 0x39d98a, emissive: 0x39d98a });
  const glass = new T.MeshLambertMaterial({ color: 0x99ccff, transparent: true, opacity: 0.4 });

  // city/buildings.js lbox, the parts that matter here
  function lbox(b, lx, ly, lz, bw, bh, bd, mat, o) {
    o = o || {};
    const m = new T.Mesh(o.geo || unit, mat);
    m.position.set(lx, ly, lz); m.scale.set(bw, bh, bd);
    m.castShadow = o.cast !== false; m.receiveShadow = true;
    b.group.add(m);
    if (o.solid) C.colliders.push({ minX: b.ox + lx - bw / 2, maxX: b.ox + lx + bw / 2, minZ: b.oz + lz - bd / 2, maxZ: b.oz + lz + bd / 2, ref: m, y0: ly - bh / 2, y1: ly + bh / 2 });
    if (o.los) C.losBlockers.push(m);
    return m;
  }
  const blds = SHELLS.map((s) => {
    const g = new T.Group(); g.position.set(s.ox, 0, s.oz);
    const h = s.st * FH;
    // a pane on the +x face: the room can be seen into from that side (glazing)
    const b = { name: s.name, group: g, ox: s.ox, oz: s.oz, w: W, d: D, h, wt: 0.3, storeys: s.st, windows: [{ x: s.ox + W / 2, z: s.oz }] };
    g.userData.bld = b; root.add(g); root.userData.shells.push(b);
    for (const sx of [-1, 1]) lbox(b, sx * (W / 2 - 0.15), h / 2, 0, 0.3, h, D, cmat(0x8a8f96), { solid: true, los: true });
    for (const sz of [-1, 1]) lbox(b, 0, h / 2, sz * (D / 2 - 0.15), W, h, 0.3, cmat(0x8a8f96), { solid: true, los: true });
    lbox(b, 0, h + 0.1, 0, W, 0.2, D, cmat(0x555a60), { solid: true, los: true });          // the roof slab
    for (let i = 0; i < 5; i++) lbox(b, -W / 2 - 0.2, 1 + i, 0, 0.1, 0.1, 2, cmat(0x333333));  // trim outside the wall
    return b;
  });
  // the boot passes (city/mode.js)
  C.batchStaticUnder(root); C.instanceStaticUnder(root); C.freezeStaticUnder(root);

  // what the furnishing mints, a floor: 8 chairs + a column (inert), 2 desks
  // (solid), a lit screen; and one glass partition on the ground floor
  const PER_FLOOR = 12;
  const mintedOf = (b) => b.storeys * PER_FLOOR + 1;
  function furnish(b) {
    for (let k = 0; k < b.storeys; k++) {
      const y = k * FH + 0.14;
      for (let i = 0; i < 8; i++) lbox(b, -8 + i * 2, y + 0.45, -6 + (i & 1) * 3, 0.5, 0.9, 0.5, cmat(0x4a4036 + i * 0x010203 + k), { cast: false });
      lbox(b, 9, y + 1.2, 9, 0.4, 2.4, 0.4, cmat(0xb9bcc4), { cast: false, geo: cyl });
      for (let i = 0; i < 2; i++) lbox(b, -4 + i * 8, y + 0.4, 6, 1.6, 0.8, 0.8, cmat(0x4a3524), { solid: true, cast: false });
      lbox(b, -4, y + 1.1, 6, 0.5, 0.35, 0.04, screen, { cast: false });
    }
    lbox(b, 0, 1.4, -2, 4, 2.6, 0.04, glass, { cast: false });
  }
  C.cityLazyInteriorReset(root);
  const recs = blds.map((b) => C.cityQueueLazyInterior(b, b.ox, b.oz, () => furnish(b), { r: 45 }));

  const tick = (n) => { for (let i = 0; i < n; i++) { for (const u of ups) u[1](0.2); for (const u of always) u[1](0.2); } };
  const pose = (x, y, z, lx, ly, lz, craft) => {
    C.player.pos.x = x; C.player.pos.y = y; C.player.pos.z = z; C.player._aircraft = craft ? {} : null;
    C.camera.position.set(x, y + 1.6, z); C.camera.lookAt(lx, ly, lz); C.camera.updateMatrixWorld(true); C.camera.updateProjectionMatrix();
  };
  // every mesh the renderer would be handed with everything in front of the lens
  // (visible, under visible ancestors, with something to draw): draw calls
  const draws = (under) => { let n = 0; (under || C.scene).traverseVisible((o) => { if (o.isMesh && !(o.geometry && o.geometry._cbzNoDraw) && (!o.isInstancedMesh || o.count > 0)) n++; }); return n; };
  // the loose single meshes standing in a building group (what the measurement counted)
  const loose = (b) => { let n = 0; b.group.traverseVisible((o) => { if (o.isMesh) n++; }); return n; };
  const rooms = () => { const G = root.userData._cbzInteriors; return G ? G.children : []; };
  return { ctx, T, C, root, blds, recs, tick, pose, draws, loose, rooms, mintedOf, PER_FLOOR, lbox, cmat };
}

/* ---- the flag ON ---------------------------------------------------- */
const on = world(true);
{
  const { C, blds, recs, tick, pose, draws, loose, rooms, mintedOf, root, T, lbox, cmat } = on;
  const [block, shop, spire] = blds;
  const base = draws(), looseBase = blds.map(loose);
  console.log("-- boot: " + base + " meshes would draw; loose in the three shells: " + looseBase.join(", "));

  // 1. high over the roofs, and flying
  const top = (b) => b.h;
  ok(C.lazyInteriorDue(recs[0], top(block), 0, 150, 0, 0, 151.6, 0, false, false) === true, "old rule: 150 m straight over a 32 m block IS due (plan distance only)");
  ok(C.lazyInteriorDue(recs[0], top(block), 0, 150, 0, 0, 151.6, 0, false, true) === false, "new rule: 150 m over a 32 m block is not due");
  ok(C.lazyInteriorDue(recs[0], top(block), 0, 150, 0, 0, 20, 0, true, true) === false, "new rule: flying is never due, whatever the plan distance");
  ok(C.lazyInteriorDue(recs[0], top(block), 0, block.h + 10, 0, 0, block.h + 11.6, 0, false, true) === true, "new rule: 10 m over the roof (a parachute coming in) is due");
  ok(C.lazyInteriorDue(recs[0], top(block), 100, 0, 0, 100, 1.6, 0, false, true) === false, "new rule: 100 m away at street level is not due");
  pose(30, 150, 0, 30, 0, 1, false); tick(30);      // 30 m in plan from the block and from the shop
  eq(C.lazyInteriorAudit().furnished, 0, "low pass on foot (pinned 150 m up, 30 m in plan from the block and the shop): buildings furnished");
  pose(0, 60, 80, 0, 60, 90, true); tick(30);
  eq(C.lazyInteriorAudit().furnished, 0, "in an aircraft, eye at 61.6 m, 10 m from the 166 m spire: buildings furnished");
  eq(draws(), base, "meshes that would draw after both passes");

  // 2. at the door: the nearest, one a tick, merged in the tick that built it
  pose(22, 0.1, 0, 0, 1.5, 0, false);            // 10 m outside the block's glazed +x wall; the shop is 38 m off
  tick(1);
  let A = C.lazyInteriorAudit();
  eq(A.furnished, 1, "first tick at the door: buildings furnished");
  eq(A.batched, 1, "…and batched in that same tick");
  eq(A.minted, mintedOf(block), "objects the block's furnishing made");
  eq(A.loose, 0, "furnished buildings still waiting for the passes");
  eq(loose(block) - looseBase[0], 1, "block: loose meshes added (its one glass partition)");
  eq(A.removed, block.storeys * 9, "inert pieces merged away (8 chairs + a column a floor)");
  eq(A.walls, block.storeys * 2, "solid pieces hidden behind the merged shell (2 desks a floor)");
  eq(A.pooled, block.storeys, "lit screens pooled into one instanced draw");
  eq(A.merged, 4, "merged meshes made (3 room bands of 12 m + 1 shell piece)");
  tick(1);
  A = C.lazyInteriorAudit();
  eq(A.furnished, 2, "second tick: the shop, 38 m away, follows (one building a tick)");
  eq(A.queued, 1, "still queued (the spire, 90 m off)");

  // 3. every merged vertex accounted for
  const lateRooms = rooms().filter((m) => m._cbzInteriorBld === block);
  eq(lateRooms.length, 3, "block: rooms in the near-only group");
  const roomVerts = lateRooms.reduce((n, m) => n + m._cbzRoom.nPos, 0);
  eq(roomVerts, block.storeys * (8 * 24 + 52), "block: room recipe vertices (8 boxes x 24 + an 8-sided column x 52 a floor)");
  const lateWalls = block.group.userData._batchWalls.slice(1);
  eq(lateWalls.length, 1, "block: late shell meshes on the building's _batchWalls");
  eq(lateWalls[0].geometry.attributes.position.count, block.storeys * 2 * 24, "block: late shell vertices (2 desks a floor)");
  eq(lateWalls[0].geometry.index.count, block.storeys * 2 * 36, "block: late shell indices");

  // 5a. at the door, through the glass: the ground band is wanted and built
  tick(2);
  const shown = () => rooms().filter((m) => m.visible);
  eq(shown().length, 1, "10 m outside the glazed wall at street level: rooms drawn (the ground band only)");
  ok(shown().every((m) => m._cbzInteriorBld === block), "…and it is the block's");
  eq(shown()[0].geometry.index.count, 4 * (8 * 36 + 96), "that room's triangles x3, built from its recipe (floors 0-3)");

  // 4. the low-pass pose
  pose(-200, 150, -300, 0, 20, 0, false); tick(4);
  eq(shown().length, 0, "150 m up and 360 m away: rooms drawn");
  const far = draws();
  eq(far - base, 2 * (1 + 1 + 1), "extra meshes that would draw for two furnished buildings (shell piece + screen pool + glass, each)");
  console.log("-- low pass, flag on: " + far + " meshes would draw (boot " + base + ")");

  // 5b. inside, on the fifth floor
  pose(2, 5 * FH + 0.14, 0, 8, 5 * FH + 1, 0, false); tick(3);
  ok(shown().length >= 2 && shown().length <= 3, "inside the block on floor 5: rooms drawn within a floor either way (" + shown().length + " bands)");
  ok(shown().every((m) => m._cbzInteriorBld === block), "…all of them the block's, none of the shop's");

  // 6. the ledger: a demolition takes the late pieces with the rest
  const ranges = C.batchRangesOf(block.group);
  ok(lateRooms.every((m) => ranges.some((e) => e.mesh === m)) && ranges.some((e) => e.mesh === lateWalls[0] && e.whole), "block: its ledger holds the late rooms and the late shell piece");
  eq(C.localInstGroupLive(block.group).live, block.storeys, "block: pooled screens live");
  C.batchHideGroup(block.group);
  ok(!lateWalls[0].visible, "batchHideGroup: the late shell piece is hidden");
  ok(ranges.filter((e) => lateRooms.includes(e.mesh)).every((e) => !!e._stash), "batchHideGroup: every late room slice is taken out");
  eq(C.localInstGroupLive(block.group).live, 0, "batchHideGroup: pooled screens live");
  C.batchShowGroup(block.group);
  ok(lateWalls[0].visible && ranges.filter((e) => lateRooms.includes(e.mesh)).every((e) => !e._stash), "batchShowGroup: shell piece and room slices are back");
  eq(C.localInstGroupLive(block.group).live, block.storeys, "batchShowGroup: pooled screens live");

  // 7. only what the build made is touched
  const old = lbox(spire, 3, 1, 3, 1, 1, 1, cmat(0x777777), { cast: false });       // there before the furnishing (a fit-out's piece)
  const old2 = lbox(spire, 5, 1, 3, 1, 1, 1, cmat(0x777777), { cast: false });
  pose(0, 20, 90 + 20, 0, 20, 90, false); tick(2);
  A = C.lazyInteriorAudit();
  eq(A.furnished, 3, "the spire, entered: buildings furnished");
  eq(A.minted, mintedOf(block) + mintedOf(shop) + mintedOf(spire), "objects made, all three");
  ok(old.parent === spire.group && old2.parent === spire.group && old.visible && old.matrixAutoUpdate, "two plain boxes that stood in the spire before its furnishing: still there, still their own, matrix live");
  eq(loose(spire) - looseBase[2], 3, "spire: loose meshes added (those two + its glass)");
  eq(rooms().filter((m) => m._cbzInteriorBld === spire).length, 14, "spire: rooms (166 m in 12 m bands)");
  let live = 0; spire.group.traverse((o) => { if (o.isMesh && o.matrixAutoUpdate) live++; });
  eq(live, 2, "spire: meshes left with a live matrix (those two; everything the build made is frozen)");
  pose(-200, 150, -300, 0, 20, 0, false); tick(4);
  eq(draws() - base, 3 * 3 + 2, "low pass, all three furnished: extra meshes that would draw (3 a building + the two boxes)");
}

/* ---- the flag OFF, then ON in the same world ---------------------------- */
const off = world(false);
{
  const { C, blds, tick, pose, draws, loose, mintedOf } = off;
  const [block, shop, spire] = blds;
  const base = draws();
  pose(30, 150, 0, 30, 0, 1, false); tick(1);
  eq(C.lazyInteriorAudit().furnished, 2, "flag off, the same pinned pose, ONE tick: buildings furnished (the old rule, two a tick)");
  pose(0, 20, 90 + 20, 0, 20, 90, false); tick(2);
  pose(-200, 150, -300, 0, 20, 0, false); tick(4);
  const A = C.lazyInteriorAudit();
  eq(A.batched, 0, "flag off: buildings batched");
  const lit = blds.reduce((n, b) => n + b.storeys, 0);           // a lit screen a floor
  eq(draws() - base, mintedOf(block) + mintedOf(shop) + mintedOf(spire), "flag off, low pass: extra meshes that would draw (every box its own)");
  eq(A.looseMeshes, mintedOf(block) + mintedOf(shop) + mintedOf(spire), "flag off: loose meshes the audit counts");
  console.log("-- low pass, flag off: " + draws() + " meshes would draw (boot " + base + ")");
  C.CONFIG.LAZY_INTERIOR_MERGE = true; tick(1);
  eq(C.lazyInteriorAudit().batched, 1, "flag on again: one building batched a tick");
  tick(3);
  const B = C.lazyInteriorAudit();
  eq(B.batched, 3, "…all three after three ticks");
  eq(B.looseMeshes, 0, "loose meshes the audit counts");
  eq(draws() - base, 3 * 3, "low pass after the flip: extra meshes that would draw (the flag-on number)");
  eq(B.pooled, lit, "lit screens pooled");
}

console.log(fails ? "\nFAILED: " + fails : "\nlazy-interior-check: all passed");
process.exit(fails ? 1 : 0);

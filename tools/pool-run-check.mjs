// tools/pool-run-check.mjs — plain node, no browser, no world: a run of ONE
// geometry is drawn from that geometry, not copied once per mesh
// (core/batch.js A RUN OF ONE GEOMETRY, city/localinst.js CBZ.localInstRule).
//
// Loads the REAL three r187, core/staticfreeze.js, core/batch.js and
// city/localinst.js in one vm context, stands a bank under a city root (walls
// with colliders and LOS, flat-colour trim, and a vault's shelves: 101 meshes
// over one 1,944-vertex textured geometry and one material, the way
// city/bank.js cashBrick makes them) and two more banks' shelves beside it,
// runs the boot passes in city/mode.js's
// order (batch, pools, freeze) and counts. Three worlds:
//   on   : the flag as shipped
//   off  : CBZ.CONFIG.MERGE_LEAVES_POOL_RUNS = false (the old merge)
//   bare : the pools switched off (CBZ.CONFIG.LOCAL_INSTANCING = false)
// It asserts:
//   1. off: the shelves are one merged mesh of 101 copies of the geometry;
//   2. on: they are ONE pool over the SAME geometry object (no copy), one
//      instance a brick, each instance's matrix its brick's world matrix;
//   3. the same triangles are drawn in the same places in both (every corner
//      of every brick, world space, within 0.2 mm: an instance matrix is
//      float32), with the same material, uv and colour;
//   4. on holds a small fraction of off's vertex bytes, and draws no more
//      than one mesh more;
//   5. what must not be pooled is not: a light run, a brick a platform
//      stands on, a brick with userData; all of those still merge;
//   6. taking the building down (CBZ.batchHideGroup) takes the pool's
//      instances with it, bringing it back restores them;
//   7. with the pools off nothing is left loose: the merge takes it all, as
//      before;
//   8. a direct caller of CBZ.mergeStaticSubtree (no opts.pools) is unchanged;
//   9. a heavy run is pooled a building at a time: a second bank 276 m off,
//      inside the same 672 m pool tile, is a pool of its own with a box of
//      its own, not one district-wide pool; and bricks too few to pool on
//      their side of a tile line merge as before rather than stand loose.
//
//   nice -n 10 node tools/pool-run-check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, "utf8");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL  " + m); } else console.log("ok    " + m); };
const eq = (a, b, m) => ok(a === b, m + " (" + a + (a === b ? "" : ", wanted " + b) + ")");

const BRICKS = 101, BRICK_BOXES = 54;          // 54 boxes x 36 corners = 1,944 vertices, as measured
const LIGHT = 12;                              // a run too light to be worth a pool: 12 x 24 vertices
const FAR = 91;                                // the second bank's bricks
const EDGE = 18, OVER = 2;                     // the third's: 18 on one side of a 112 m tile line, 2 over it

function world(cfg, direct) {
  const ctx = vm.createContext({ console, performance, queueMicrotask });
  ctx.window = ctx; ctx.self = ctx;
  ctx.document = { readyState: "loading" };
  ctx.addEventListener = () => {};
  ctx.CBZ = {
    CONFIG: Object.assign({}, cfg), isMobileDevice: true, deviceClass: "phone",
    colliders: [], platforms: [], losBlockers: [], game: { mode: "city" },
    onUpdate() {}, onAlways() {},
    player: { pos: { x: 1e4, y: 0, z: 1e4 }, _aircraft: null, driving: false, speed: 0 },
    isBuildingDown: () => false,
  };
  vm.runInContext(read("src/vendor/three.r187.js"), ctx, { filename: "three.r187.js" });
  vm.runInContext("CBZ.scene = new THREE.Scene(); CBZ.camera = new THREE.PerspectiveCamera(60, 390 / 844, 0.2, 5600);", ctx);
  for (const f of ["src/core/staticfreeze.js", "src/core/batch.js", "src/city/localinst.js"]) vm.runInContext(read(f), ctx, { filename: f });
  const T = ctx.THREE, C = ctx.CBZ;
  if (cfg.LOCAL_INSTANCING === false) C.CONFIG.LOCAL_INSTANCING = false;   // (the module defaults it on when unset)

  const root = new T.Group(); C.scene.add(root); C.city = { arena: { root } };
  const g = new T.Group(); g.position.set(303.8, 0, -724); g.rotation.y = 0.3;
  const b = { name: "Crown Bank", group: g, ox: 303.8, oz: -724, w: 14, d: 16, h: 6.4 };
  g.userData.bld = b; root.add(g);
  const unit = new T.BoxGeometry(1, 1, 1);
  const wall = new T.MeshLambertMaterial({ color: 0x8a8f96 });
  // the shell: referenced walls (they stay themselves) and flat-colour trim
  for (const sx of [-1, 1]) {
    const m = new T.Mesh(unit, wall); m.position.set(sx * 6.8, 3.2, 0); m.scale.set(0.4, 6.4, 16); g.add(m);
    C.colliders.push({ minX: 0, maxX: 1, minZ: 0, maxZ: 1, ref: m }); C.losBlockers.push(m);
  }
  for (let i = 0; i < 6; i++) { const m = new T.Mesh(unit, new T.MeshLambertMaterial({ color: 0x333333 + i })); m.position.set(-7.2, 1 + i, 0); m.scale.set(0.1, 0.1, 2); g.add(m); }

  // city/itemassets.js bakeGroup's layout: corner by corner, float position,
  // normal, colour and uv, one geometry for every brick there is
  const one = new T.BoxGeometry(0.05, 0.03, 0.07).toNonIndexed();
  const P = [], N = [], U = [], Cc = [];
  for (let k = 0; k < BRICK_BOXES; k++) {
    const ox = (k % 9) * 0.021 - 0.09, oy = ((k / 9) | 0) * 0.018, oz = (k % 3) * 0.04 - 0.04;
    const p = one.attributes.position.array, n = one.attributes.normal.array, u = one.attributes.uv.array;
    for (let i = 0; i < 36; i++) {
      P.push(p[i * 3] + ox, p[i * 3 + 1] + oy, p[i * 3 + 2] + oz); N.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      U.push(u[i * 2] * 0.25 + (k % 4) * 0.25, u[i * 2 + 1]); Cc.push(1, 1 - (k % 5) * 0.02, 1);
    }
  }
  const brick = new T.BufferGeometry();
  brick.setAttribute("position", new T.Float32BufferAttribute(P, 3)); brick.setAttribute("normal", new T.Float32BufferAttribute(N, 3));
  brick.setAttribute("color", new T.Float32BufferAttribute(Cc, 3)); brick.setAttribute("uv", new T.Float32BufferAttribute(U, 2));
  brick.computeBoundingBox(); brick.computeBoundingSphere(); brick._shared = true;
  const atlas = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const paper = new T.MeshLambertMaterial({ vertexColors: true, map: atlas }); paper._shared = true;
  const bricks = [];
  for (let i = 0; i < BRICKS; i++) {
    const m = new T.Mesh(brick, paper);
    m.position.set(4.5 + (i % 7) * 0.24, 0.47 + ((i / 21) | 0) * 0.62, -0.5 + ((i / 7) % 3 | 0) * 0.3 + (i % 5) * 0.9);
    m.rotation.y = (i % 9) * 0.013 - 0.05;
    m.castShadow = false; m.receiveShadow = true; m.userData = {};
    g.add(m); bricks.push(m);
  }
  // the same material on other things: a light run (the note band on each
  // shelf), single pieces, and two bricks that must keep their identity
  const band = new T.BoxGeometry(0.4, 0.01, 0.05);
  band.setAttribute("color", new T.Float32BufferAttribute(new Array(24 * 3).fill(1), 3));
  const light = [];
  for (let i = 0; i < LIGHT; i++) { const m = new T.Mesh(band, paper); m.position.set(5, 0.44 + (i % 4) * 0.62, i * 0.4); m.castShadow = false; m.receiveShadow = true; g.add(m); light.push(m); }
  const stood = new T.Mesh(brick, paper); stood.position.set(5.5, 0.1, 2); stood.castShadow = false; stood.receiveShadow = true; g.add(stood);
  C.platforms.push({ ref: stood, y: 0.2 });
  const tagged = new T.Mesh(brick, paper); tagged.position.set(5.5, 0.1, 3); tagged.castShadow = false; tagged.receiveShadow = true; tagged.userData._cbzStatic = true; g.add(tagged);
  // a second bank 276 m away, in the same 672 m tile: only bricks
  const g2 = new T.Group(); g2.position.set(28.3, 0, -725); g2.userData.bld = { name: "Reserve", group: g2 }; root.add(g2);
  for (let i = 0; i < FAR; i++) { const m = new T.Mesh(brick, paper); m.position.set(12 + (i % 7) * 0.24, 0.47 + ((i / 21) | 0) * 0.62, (i % 5) * 0.9); m.castShadow = false; m.receiveShadow = true; m.userData = {}; g2.add(m); }
  // a third whose shelf crosses the tile line at x = 448: 18 bricks short of it, 2 over
  const g3 = new T.Group(); g3.position.set(442, 0, -500); g3.userData.bld = { name: "Branch", group: g3 }; root.add(g3);
  for (let i = 0; i < EDGE + OVER; i++) { const m = new T.Mesh(brick, paper); m.position.set(i < EDGE ? 5 : 6.5, 0.47 + (i % 6) * 0.3, (i % 3) * 0.4); m.castShadow = false; m.receiveShadow = true; m.userData = {}; g3.add(m); }
  root.updateMatrixWorld(true);
  const worldOf = bricks.map((m) => m.matrixWorld.clone());

  if (direct) { const n = C.mergeStaticSubtree(g, "direct"); return { T, C, root, g, g2, g3, brick, paper, bricks, worldOf, n }; }
  // the boot passes (city/mode.js)
  C.batchStaticUnder(root); if (C.instanceStaticUnder) C.instanceStaticUnder(root); C.freezeStaticUnder(root);
  root.updateMatrixWorld(true);
  return { T, C, root, g, g2, g3, brick, paper, bricks, worldOf, light, stood, tagged };
}

// every mesh the renderer would be handed with everything in front of the lens
const drawn = (W) => { const a = []; W.C.scene.traverseVisible((o) => { if (o.isMesh && (!o.isInstancedMesh || o.count > 0)) a.push(o); }); return a; };
// bytes of vertex data those meshes hold between them (a shared array once)
function bytes(W) {
  const seen = new Set(); let n = 0;
  for (const o of drawn(W)) {
    const G = o.geometry, arrs = Object.values(G.attributes).map((a) => a.array); if (G.index) arrs.push(G.index.array);
    if (o.isInstancedMesh) arrs.push(o.instanceMatrix.array);
    for (const a of arrs) if (a && !seen.has(a)) { seen.add(a); n += a.byteLength; }
  }
  return n;
}
// the merge writes its sources in the order it met them and the pool takes
// its instances in that order too (both walk the group's children), so
// brick i is vertices [i * VB, (i + 1) * VB) of the old merged mesh and
// instance i of the pool: compared corner for corner, no sorting
function samePicture(off, on) {
  const T = on.T, v = new T.Vector3(), w = new T.Vector3(), M = new T.Matrix4();
  const paperOf = (W) => drawn(W).filter((o) => o.material === W.paper);
  const mo = paperOf(off).find((o) => o.parent === off.g), pool = paperOf(on).find((o) => o.isInstancedMesh && o.count === BRICKS), rest = paperOf(on).find((o) => !o.isInstancedMesh && o.parent === on.g);
  const out = { place: Infinity, attr: Infinity, tail: false };
  if (!mo || !pool || !rest) return out;
  const A = mo.geometry.attributes, B = on.brick.attributes;
  out.place = 0; out.attr = 0;
  for (let i = 0; i < BRICKS; i++) {
    pool.getMatrixAt(i, M); M.premultiply(pool.matrixWorld);
    for (let k = 0; k < VB; k++) {
      v.fromBufferAttribute(A.position, i * VB + k).applyMatrix4(mo.matrixWorld);
      w.fromBufferAttribute(B.position, k).applyMatrix4(M);
      out.place = Math.max(out.place, Math.abs(v.x - w.x), Math.abs(v.y - w.y), Math.abs(v.z - w.z));
      out.attr = Math.max(out.attr, Math.abs(A.uv.getX(i * VB + k) - B.uv.getX(k)), Math.abs(A.uv.getY(i * VB + k) - B.uv.getY(k)),
        Math.abs(A.color.getX(i * VB + k) - B.color.getX(k)), Math.abs(A.color.getY(i * VB + k) - B.color.getY(k)), Math.abs(A.color.getZ(i * VB + k) - B.color.getZ(k)));
    }
  }
  // what is left of the bucket is written by the same code from the same sources: bit for bit the old mesh's tail
  const R = rest.geometry.attributes, o0 = BRICKS * VB, n = R.position.count;
  out.tail = n === A.position.count - o0;
  for (const k of ["position", "normal", "uv", "color"]) {
    const x = R[k].array, y = A[k].array, sz = R[k].itemSize;
    for (let i = 0; out.tail && i < n * sz; i++) if (!Object.is(x[i], y[o0 * sz + i])) out.tail = false;
  }
  return out;
}

const VB = 1944, t0 = performance.now();
const off = world({ MERGE_LEAVES_POOL_RUNS: false });
const on = world({});
const bare = world({ LOCAL_INSTANCING: false });

console.log("-- off (the old merge)");
{
  const paperDraws = drawn(off).filter((o) => o.material === off.paper);
  eq(paperDraws.length, 3, "meshes drawn with the note material: one a bank");
  const m1 = paperDraws.find((o) => o.parent === off.g);
  eq(m1 && m1.geometry.attributes.position.count, (BRICKS + 2) * VB + LIGHT * 36, "the first bank's vertices: every brick written out in full, and the light run");
  eq(paperDraws.reduce((n, o) => n + o.geometry.attributes.position.count, 0), (BRICKS + 2 + FAR + EDGE + OVER) * VB + LIGHT * 36, "vertices in all three");
  eq(off.C.mergePoolRuns.runs, 0, "runs left to the pools");
}
console.log("-- on");
{
  const paperDraws = drawn(on).filter((o) => o.material === on.paper);
  const pools = paperDraws.filter((o) => o.isInstancedMesh), mergedAll = paperDraws.filter((o) => !o.isInstancedMesh);
  eq(pools.length, 3, "pools drawn with the note material: one a bank");
  const pool = pools.filter((o) => o.count === BRICKS), merged = mergedAll.filter((o) => o.parent === on.g);
  eq(pool[0] && pool[0].count, BRICKS, "the first bank's pool: one instance a brick");
  ok(pool[0] && pool[0].geometry === on.brick, "the pool draws the bricks' OWN geometry object: not a vertex was copied");
  eq(pool[0] && pool[0].castShadow, false, "the pool casts as the bricks did (not)");
  eq(pool[0] && pool[0].receiveShadow, true, "the pool receives as the bricks did");
  let worst = 0; const M = new on.T.Matrix4();
  for (let i = 0; i < BRICKS; i++) { pool[0].getMatrixAt(i, M); M.premultiply(pool[0].matrixWorld); for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(M.elements[k] - on.worldOf[i].elements[k])); }
  ok(worst < 1e-4, "each instance's matrix is its brick's world matrix, as float32 (worst element difference " + worst.toExponential(1) + ")");
  eq(merged.length, 1, "merged meshes with the note material in the first bank (the rest of the bucket)");
  eq(merged[0] && merged[0].geometry.attributes.position.count, 2 * VB + LIGHT * 36, "its vertices: the light run and the two bricks that keep their identity");
  eq(on.C.mergePoolRuns.runs, 3, "runs left to the pools");
  eq(on.C.mergePoolRuns.meshes, BRICKS + FAR + EDGE, "their meshes");
  eq(on.C.mergePoolRuns.vertices, (BRICKS - 1 + FAR - 1 + EDGE - 1) * VB, "vertices the merge did not write");
  ok(on.bricks.every((m) => m.visible === false && m.parent && m.parent.name === "cbz-hidden-bin"), "the bricks themselves are the pool's hidden originals");
  ok(!on.stood.parent && !on.tagged.parent, "the platform's brick and the tagged brick went into the merge");
}
console.log("-- the same picture");
{
  const r = samePicture(off, on);
  // (an instance matrix is float32 in WORLD space: 724 m off the origin its
  // last bit is 0.06 mm, which is where the difference comes from)
  ok(r.place < 2e-4, "every corner of every brick in the same place, world space (worst " + (r.place * 1000).toFixed(4) + " mm)");
  ok(r.attr === 0, "with exactly the same uv and colour");
  ok(r.tail, "the rest of the bucket: bit for bit the old merged mesh's tail (position, normal, uv, colour)");
  const da = drawn(off).length, db = drawn(on).length;
  ok(db <= da + 2, "meshes drawn: " + da + " -> " + db + " (a pool, and where a bucket has more in it, what is left of it)");
  const ba = bytes(off), bb = bytes(on);
  ok(bb < ba * 0.1, "vertex data held: " + (ba / 1048576).toFixed(2) + " MB -> " + (bb / 1048576).toFixed(2) + " MB");
}
console.log("-- a building at a time");
{
  const P = (on.C.__localInstPools || []).filter((p) => p.im.material === on.paper);
  eq(P.length, 3, "pools of bricks");
  const far = P.find((p) => p.im.count === FAR), near = P.find((p) => p.im.count === BRICKS), edge = P.find((p) => p.im.count === EDGE);
  ok(!!far && !!near, "the bank 276 m away, inside the same 672 m pool tile, is a pool of its own (" + FAR + " and " + BRICKS + " instances)");
  const wide = Math.max(...P.map((p) => Math.max(p.maxX - p.minX, p.maxZ - p.minZ)));
  ok(wide < 20, "the widest pool's box: " + wide.toFixed(1) + " m (one building's shelves, not the 280 m between the banks)");
  ok(!!edge, "the shelf across a tile line: its " + EDGE + " bricks on the near side are a pool");
  const over = drawn(on).filter((o) => o.material === on.paper && !o.isInstancedMesh && o.parent === on.g3);
  eq(over.length, 1, "its " + OVER + " bricks over the line: too few to pool, one merged mesh, as before");
  eq(over[0] && over[0].geometry.attributes.position.count, OVER * VB, "that mesh's vertices");
  let loose = 0; on.C.scene.traverseVisible((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry === on.brick) loose++; });
  eq(loose, 0, "bricks left standing loose (one draw each)");
}
console.log("-- the building comes down, and back");
{
  const live = () => on.C.localInstGroupLive(on.g);
  eq(live().mapped, BRICKS, "pool instances mapped to the bank's group");
  on.C.batchHideGroup(on.g);
  eq(live().live, 0, "live after CBZ.batchHideGroup");
  on.C.batchShowGroup(on.g);
  eq(live().live, BRICKS, "live after CBZ.batchShowGroup");
}
console.log("-- the pools off (CBZ.CONFIG.LOCAL_INSTANCING = false)");
{
  const paperDraws = drawn(bare).filter((o) => o.material === bare.paper);
  eq(paperDraws.length, 3, "meshes drawn with the note material: one a bank, nothing left loose");
  eq(paperDraws.reduce((n, o) => n + o.geometry.attributes.position.count, 0), (BRICKS + 2 + FAR + EDGE + OVER) * VB + LIGHT * 36, "their vertices: the old merge");
  eq(bare.C.mergePoolRuns.runs, 0, "runs left to pools that will not come");
}
console.log("-- a direct caller (no opts.pools)");
{
  const d = world({}, true);
  const paperDraws = drawn(d).filter((o) => o.material === d.paper);
  const mine = paperDraws.filter((o) => o.parent === d.g);
  eq(mine.length, 1, "merged meshes with the note material in the bank it was called on");
  eq(mine[0] && mine[0].geometry.attributes.position.count, (BRICKS + 2) * VB + LIGHT * 36, "its vertices: merged whole, as before");
}
console.log((fails ? "pool-run-check: " + fails + " FAILED" : "pool-run-check: all passed") + " (" + Math.round(performance.now() - t0) + " ms)");
process.exit(fails ? 1 : 0);

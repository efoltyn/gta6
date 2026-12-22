/* tools/island-doors-check.mjs — THE SHUT DOORS OF AN ISLAND, DRAWN AS ONE, in plain Node.
   The door code itself (world/disaster_arena.js doorSet ... the hands and the
   stepper), the real three.js, a street of sixty buildings of every kind, turned
   every way. For every picture it adds up what is drawn, triangle by triangle, and
   holds it against every door where it really stands: none missing, none twice,
   none a millimetre off, the same colours, the same normals.
     shut          all of it in a handful of draws
     opened        E at a door, somebody walking through one, one shut again
     the house     moved, tilted, hidden, taken away, its door given another paint
     asked for     every door is visible, in its place, and a ray finds it
     node tools/island-doors-check.mjs     exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const src = read("src/world/disaster_arena.js"), i0 = src.indexOf("    let _doorMat = null, _doorGlassMat = null;"), endMark = "CBZ.onUpdate(41.7, function (dt) { CBZ._islandDoorTick(dt); }); }";
const i1 = src.indexOf(endMark, i0) + endMark.length;
if (i0 < 0 || i1 < i0) { console.log("FAIL the door code is not where this check looks for it"); process.exit(1); }
const ctx = vm.createContext({ console, Math, performance }); ctx.window = ctx; ctx.self = ctx; ctx.addEventListener = () => {};
ctx.document = { createElementNS: () => ({ style: {} }), createElement: () => ({ style: {}, getContext: () => null }) };
vm.runInContext(read("src/vendor/three.r187.js"), ctx, { filename: "three" });
const T = ctx.THREE, ups = [];
const CBZ = ctx.CBZ = { CONFIG: {}, scene: new T.Scene(), camera: new T.PerspectiveCamera(60, 1, 0.1, 500), player: { pos: new T.Vector3(0, 0, -40), dead: false }, bots: [], now: 0, game: { mode: "survival", state: "playing" }, onUpdate(o, f) { ups.push(f); } };
const doorSet = vm.runInContext("(function (THREE, CBZ) {\n" + src.slice(i0, i1) + "\nreturn doorSet; })", ctx, { filename: "disaster_arena.js" })(T, CBZ);
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + t); };

const root = new T.Group(); root.position.set(30, 1.5, -12); CBZ.scene.add(root);
const kinds = ["home", "shop", "civic"], houses = [], doors = [];
for (let i = 0; i < 60; i++) {
  const g = new T.Group(); g.position.set((i % 10) * 11 - 50, (i % 4) * 0.4, ((i / 10) | 0) * 13 - 30); g.rotation.y = i * 0.7; root.add(g); houses.push(g);
  doors.push(doorSet(g, { w: 1.6 + (i % 3) * 0.3, h: 2.6 + (i % 2) * 0.5, z0: -4, wt: 0.3, kind: kinds[i % 3], seed: i * 0.37 + 0.11, floorY: i % 5 ? undefined : 0.18 }));
}
const every = () => { const L = []; for (const D of doors) for (const m of [D.frame, ...D.leaves.map((l) => l.m)]) if (m) L.push(m); return L; };
if (!doors[0].frame) doors.forEach((D) => { D.frame = D.g.children.find((m) => m.isMesh && !D.leaves.some((l) => l.m === m)); });      // (the tree before this change: every door on its own)
const v = new T.Vector3(), n3 = new T.Matrix3();
// every corner a mesh puts on the screen, as text: place to 2 mm, normal, colour
function corners(m, into, add) {
  const A = m.geometry.attributes, ix = m.geometry.index; n3.getNormalMatrix(m.matrixWorld);
  const N = ix ? ix.count : A.position.count, tri = [];
  for (let k = 0; k < N; k++) {
    const i = ix ? ix.getX(k) : k; v.fromBufferAttribute(A.position, i).applyMatrix4(m.matrixWorld); const p = [v.x, v.y, v.z];
    v.fromBufferAttribute(A.normal, i).applyMatrix3(n3).normalize();
    tri.push([p, [v.x, v.y, v.z], A.color ? [A.color.array[i * 3], A.color.array[i * 3 + 1], A.color.array[i * 3 + 2], m.material.name].join() : m.material.name]);
    if (tri.length === 3) {
      const [a, b, c] = tri.map((t) => t[0]), ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      if (Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) > 1e-9) for (const t of tri) { const s = t[2] + "#" + [0, 1, 2].map((q) => t[0][q].toFixed(3)).join(); into.set(s, (into.get(s) || 0) + add); into.pos.push([t, add]); }
      tri.length = 0;
    }
  }
}
function picture(name, wantDraws) {
  CBZ.scene.updateMatrixWorld(); if (CBZ.scene.onBeforeRender) CBZ.scene.onBeforeRender({}, CBZ.scene, CBZ.camera, null);
  let draws = 0; const drawn = [];
  CBZ.scene.traverseVisible((o) => { if (o.isMesh) { draws++; drawn.push(o); } });
  const got = grid(drawn);
  if (CBZ.scene.onAfterRender) CBZ.scene.onAfterRender({}, CBZ.scene, CBZ.camera);
  const real = []; CBZ.scene.traverseVisible((o) => { if (o.isMesh && !/^island-doors-shut/.test(o.name)) real.push(o); });
  CBZ.scene.updateMatrixWorld(true);
  const want = grid(real);
  // the same corners, one for one, within a millimetre
  let missing = 0, off = 0;
  for (const c of want.list) { let best = -1, bd = 0.0012; for (const k of near(c)) for (const q of got.cell.get(k) || []) if (!q.used && q.say === c.say) { const d = Math.hypot(q.p[0] - c.p[0], q.p[1] - c.p[1], q.p[2] - c.p[2]); if (d < bd && q.n[0] * c.n[0] + q.n[1] * c.n[1] + q.n[2] * c.n[2] > 0.999) { bd = d; best = q; } } if (best === -1) missing++; else { best.used = true; off = Math.max(off, bd); } }
  const extra = got.list.filter((q) => !q.used).length;
  ok(!missing && !extra && (wantDraws == null || draws <= wantDraws), `${name}: ${draws} draws${wantDraws != null ? " (at most " + wantDraws + ")" : ""}, ${want.list.length} corners, ${missing} missing, ${extra} too many, ${(off * 1000).toFixed(2)} mm off at most`);
}
const R = 0.005, key = (x, y, z) => x + "," + y + "," + z;
const near = (c) => { const L = [], [x, y, z] = c.p.map((q) => Math.floor(q / R)); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) L.push(key(x + a, y + b, z + d)); return L; };
function grid(L) {
  const list = [], cell = new Map();
  for (const m of L) { const q = new Map(); q.pos = []; corners(m, q, 1); for (const [t] of q.pos) { const c = { p: t[0], n: t[1], say: String(t[2]), used: false }; list.push(c); const k = key(...c.p.map((x) => Math.floor(x / R))); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(c); } }
  return { list, cell };
}
const step = (n) => { for (let i = 0; i < n; i++) { CBZ.now += 16.7; for (const f of ups) f(1 / 60); } };

for (let i = 0; i < 3; i++) { CBZ.scene.updateMatrixWorld(); if (CBZ.scene.onBeforeRender) { CBZ.scene.onBeforeRender({}, CBZ.scene, CBZ.camera, null); CBZ.scene.onAfterRender({}, CBZ.scene, CBZ.camera); } }      // (made a lot a picture)
const SETS = 6;                // sixty doors, two dozen a set, glass apart
const alone = every().length + every().filter((m) => m.children.length).length;
picture("a street of shut doors (" + alone + " draws one by one)", SETS);
picture("the next picture", SETS);
ok(every().every((m) => m.visible && m.parent && (!m.children[0] || m.children[0].visible)), "between pictures every door is there to be asked");
{ // E at a door: stand before it, on its street side
  const D = doors[7]; D.g.updateWorldMatrix(true, false);
  CBZ.player.pos.set(0, 0, D.zc - 1.2).applyMatrix4(D.g.matrixWorld);
  // (the doors are asked in their house's own numbers: the island stands at the middle of the world in the game)
  CBZ.player.pos.sub(root.position);
  const used = CBZ._islandDoorUse(); CBZ.player.pos.set(500, 0, 500); step(10);
  ok(used && Math.abs(D.leaves[0].m.rotation.y) > 0.05, "E opens it");
  picture("swinging", SETS + 4); step(120); picture("standing open", SETS + 4);
  ok(Math.abs(D.leaves[0].m.rotation.y) > 1, "and it stays open");
  D.t = 0; step(200); ok(D.leaves[0].m.rotation.y === 0, "shut again"); picture("shut again", SETS);
}
{ const D = doors[22]; D.g.updateWorldMatrix(true, false); const b = { pos: new T.Vector3(0, 0, D.zc - 0.3).applyMatrix4(D.g.matrixWorld).sub(root.position), dead: false }; CBZ.bots.push(b); step(60);
  ok(Math.abs(D.leaves[1].m.rotation.y) > 0.5, "somebody walks into one and it gives"); picture("walked through", SETS + 4); CBZ.bots.length = 0; }
houses[3].position.y -= 0.6; picture("a house that has sunk", SETS + 4 + 6);
houses[4].rotation.z = 0.2; picture("a house that leans", SETS + 4 + 12);
houses[5].visible = false; picture("a house hidden", SETS + 4 + 12);
root.remove(houses[6]); picture("a house taken down", SETS + 4 + 12);
{ const m = doors[9].leaves[0].m, was = m.material; m.material = was.clone(); m.material.name = "other"; picture("a leaf in another paint", SETS + 4 + 14); m.material = was; }
houses[5].visible = true; houses[3].position.y += 0.6; houses[4].rotation.z = 0; picture("and all of it put back", SETS + 4);
{ const D = doors[13], ray = new T.Raycaster(), c = new T.Vector3(); CBZ.scene.updateMatrixWorld(true); new T.Box3().setFromObject(D.leaves[0].m).getCenter(c);
  const from = new T.Vector3(0, 0, -5).applyQuaternion(D.g.getWorldQuaternion(new T.Quaternion())).add(c); ray.set(from, c.clone().sub(from).normalize());
  const hit = ray.intersectObjects(CBZ.scene.children, true)[0]; ok(hit && D.leaves.some((l) => hit.object === l.m || hit.object.parent === l.m), "a ray at a shut door finds the door itself (or its pane)"); }
{ const n = CBZ.scene.children.length; root.parent.remove(root); if (CBZ.scene.onBeforeRender) CBZ.scene.onBeforeRender({}, CBZ.scene, CBZ.camera, null); ok(!CBZ._islandShut || !CBZ._islandShut.sets.length, "an island taken down is let go of"); }
console.log(bad ? "\n" + bad + " FAILED" : "\nall ok"); process.exit(bad ? 1 : 0);

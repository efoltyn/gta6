// tools/stream-capture-check.mjs — plain node, no browser, no world: a parcel
// owns everything its builder made (core/citystream.js capture()).
//
// Measured in Frontier's Rivergate, 2026-12-22: three shops stood under the city
// root in no parcel at all. The streamer counted the root's children before the
// builder ran and took what came after that number; the builder had also taken
// something old off the root, so the count was one short and the first thing it
// made, the shop itself, was missed. It was never merged (414, 277 and 69 draws)
// and would never have been freed with its parcel.
//
// Loads the REAL three r187, core/seed.js, core/slice.js, core/citystream.js and
// core/batch.js on a stub city and asserts, for a builder that takes an old child
// off the root before, between and after what it makes, and for one in steps:
//   1. every object it made is its parcel's, and nothing that stood before is;
//   2. the parcel is one batched group: the shop's boxes are merged;
//   3. far away it is freed: nothing it made is left under the root, no collider;
//   4. back again it stands once, not twice.
//
//   nice -n 10 node tools/stream-capture-check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ROOT = new URL("../", import.meta.url).pathname;
let fails = 0; const ok = (c, m, i) => { if (!c) fails++; console.log((c ? "ok    " : "FAIL  ") + m + (i != null ? "  (" + i + ")" : "")); };
const BOXES = 12;

function world() {
  const clock = { t: 1000 }, ctx = vm.createContext({ console, queueMicrotask, setTimeout, clearTimeout, Uint8ClampedArray });
  ctx.window = ctx; ctx.self = ctx;
  for (const [k, v] of [["performance", { now: () => clock.t }], ["navigator", { userAgent: "node", maxTouchPoints: 0 }]]) Object.defineProperty(ctx, k, { value: v, configurable: true });
  ctx.addEventListener = ctx.removeEventListener = ctx.requestAnimationFrame = () => {}; ctx.location = { search: "" }; ctx.innerWidth = 390; ctx.innerHeight = 844; ctx.devicePixelRatio = 1;
  ctx.document = { readyState: "complete", addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], body: { appendChild() {} }, head: { appendChild() {} }, createElement: () => ({ style: {}, getContext: () => null, addEventListener() {} }) };
  const run = (f) => vm.runInContext(readFileSync(ROOT + f, "utf8"), ctx, { filename: f });
  run("src/vendor/three.r187.js"); const T = ctx.THREE, ups = [], P = { pos: new T.Vector3(0, 0, 0), _aircraft: null, driving: false };
  const C = ctx.CBZ = { CONFIG: { CITY_STREAM: true, STREAM_COMPACT: false }, WORLD_SEED: 90210, deviceClass: "phone", isMobileDevice: true, colliders: [], platforms: [], losBlockers: [], game: { mode: "city", state: "playing" }, player: P,
    onUpdate(o, f) { ups.push([o, f]); }, onAlways() {}, markCollidersDirty() {}, markPlatformsDirty() {}, isBuildingDown: () => false, hash01: () => 0.5,
    sight: () => ({ far: 460, near: 160, detail: 520, reach: 700, build: 0, camFar: 700, airborne: !!P._aircraft, x: P.pos.x, y: P.pos.y + 1.6, z: P.pos.z, px: P.pos.x, pz: P.pos.z, eyeOff: 0, speed: P.speed }), sightAhead: () => ({ hx: 1, hz: 0, speed: 0, lead: 0 }) };
  C.scene = new T.Scene(); C.camera = new T.PerspectiveCamera(60, 390 / 844, 0.2, 5600);
  for (const f of ["src/core/seed.js", "src/core/slice.js", "src/core/citystream.js", "src/core/batch.js"]) run(f);
  const root = new T.Group(); C.scene.add(root); C.city = { arena: { root, roads: [], lots: [], shopLots: [], regions: [] } }; root.userData.shells = [];
  const old = [0, 1, 2].map((i) => { const m = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial({ color: 0x808080 })); m.name = "old " + i; m.userData.dynamic = true; root.add(m); return m; });
  C.streamBegin(0, 0);
  const box = new T.BoxGeometry(1, 1, 1), made = [];
  const shop = (x, z) => { const g = new T.Group(); g.position.set(x, 0, z); g.userData.bld = { group: g, ox: x, oz: z, w: 12, d: 12, h: 4 }; for (let i = 0; i < BOXES; i++) { const m = new T.Mesh(box, new T.MeshLambertMaterial({ color: 0x505050 + i })); m.position.set(-7 + i, 1 + i * 0.2, 7); g.add(m); } root.add(g); made.push(g); C.colliders.push({ minX: x - 6, maxX: x + 6, minZ: z - 6, maxZ: z + 6, y0: 0, y1: 4, ref: null }); return g; };
  const trim = (x, z) => { const m = new T.Mesh(box, new T.MeshLambertMaterial({ color: 0xffffff })); m.name = "trim"; m.position.set(x, 3, z); m.userData.keep = 1; root.add(m); made.push(m); return m; };
  const frame = (n) => { for (let i = 0; i < (n || 1); i++) { clock.t += 16; for (const u of ups.sort((a, b) => a[0] - b[0])) u[1](1 / 60); C.streamTick && C.streamTick(); } };
  const inRoot = (o) => { let p = o; while (p) { if (p === root) return true; p = p.parent; } return false; };
  return { C, T, P, root, old, made, shop, trim, frame, inRoot, clock };
}

for (const [name, build] of [
  ["takes one old thing away first", (W) => { W.root.remove(W.old[0]); W.shop(3000, 0); W.trim(3000, 0); }],
  ["between what it makes", (W) => { W.shop(3000, 0); W.root.remove(W.old[1]); W.trim(3000, 0); }],
  ["and two of them last", (W) => { W.shop(3000, 0); W.trim(3000, 0); W.root.remove(W.old[0]); W.root.remove(W.old[2]); }],
  ["takes nothing away", (W) => { W.shop(3000, 0); W.trim(3000, 0); }],
  ["in steps", [(W) => { W.root.remove(W.old[0]); W.shop(3000, 0); }, (W) => { W.root.remove(W.old[1]); W.shop(3016, 0); W.trim(3000, 0); }]],
]) {
  const W = world(), { C, root } = W, rect = { minX: 2988, maxX: 3026, minZ: -12, maxZ: 12 }, each = Array.isArray(build) ? build : [build];
  root.userData._batched = true;                                                  // (the world's own merge is over; the shop is far off, so it is a parcel that comes late)
  const fns = each.map((f) => () => f(W)); C.sliceAt(rect, fns.length > 1 ? fns : fns[0], { name: "shop" });
  const job = () => C.streamJobs.find((j) => j.name === "shop");
  W.P.pos.set(3000, 0, 20); C.streamTick(true); W.frame(40);
  const j = job(), tops = (j.objs || []).filter((o) => o.parent === root), mine = (o) => { let p = o; while (p) { if (tops.some((t) => t.o === p)) return true; p = p.parent; } return false; };
  const shops = W.made.filter((o) => o.isGroup), n = shops.length, strays = root.children.filter((o) => !W.old.includes(o) && !tops.some((t) => t.o === o) && !(o.userData && o.userData.worldSpacePool));
  ok(j.state === "built" && n === fns.length && shops.every(mine), name + ": the shop is its parcel's", j.state + ", " + shops.filter(mine).length + " of " + n);
  ok(n > 0 && !strays.length && !W.old.some(mine), name + ": nothing it made lies outside, nothing old was taken in", strays.map((o) => o.name || o.type).join(", ") || "clean");
  let loose = 0; for (const s of shops) s.traverseVisible((o) => { if (o.isMesh) loose++; }); ok(n > 0 && loose === 0, name + ": and merged", loose + " loose of " + n * BOXES);
  const cols = C.colliders.length; W.P.pos.set(0, 0, 0); C.streamTick(true); W.frame(120); W.P.pos.set(-100, 0, 0); W.frame(120);
  ok(cols > 0 && !shops.some(W.inRoot) && C.colliders.length === 0, name + ": gone with it when you are far away", j.state + ", colliders " + cols + " -> " + C.colliders.length);
  const before = W.made.length; W.P.pos.set(3000, 0, 20); C.streamTick(true); W.frame(60); const now = W.made.filter((o) => o.isGroup && W.inRoot(o)); ok(n > 0 && now.length === n, name + ": and there once when you are back", now.length + " standing, " + (W.made.length > before ? "built again" : "kept"));
}
console.log(fails ? "\n" + fails + " FAILED" : "\nall of it holds"); process.exit(fails ? 1 : 0);

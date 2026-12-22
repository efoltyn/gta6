#!/usr/bin/env node
/* tools/shared-texture-check.mjs: A FREED TOWN TAKES NOBODY ELSE'S PICTURE.
   The streamer (core/citystream.js freeJob) and the texture rule
   (core/texfree.js texDispose) on a fake GL, no city: seconds.
     1. a picture kept in a variable and first used by job A, then A is freed
        and job B uses it: it must still have its picture, drawn before or not
     2. the same through a shared material
     3. a job's own big ground goes at once; its own small sign leaves the GPU
        once nothing can reach it
     nice -n 10 node --expose-gc tools/shared-texture-check.mjs [--root tree] */
import { loadGame, ROOT } from "./lib/city-node.mjs";
const r = process.argv.indexOf("--root");
const G = loadGame({ device: "phone", root: r > 0 ? process.argv[r + 1] : ROOT }), C = G.CBZ, T = G.THREE;
let bad = 0; const ok = (c, m) => { if (!c) bad++; G.print((c ? "ok    " : "FAIL  ") + m); };
C.game.mode = "city"; C.game.state = "playing";
const root = new T.Group(); C.scene.add(root); C.city.arena = { root, lots: [], groundHeightAt: () => 0 };
C.player.pos.set(0, 0, 0); C.streamBegin(0, 0);
const cam = C.camera, scene = new T.Scene();
const paint = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").fillRect(0, 0, w, h); return c; };
const geo = new T.PlaneGeometry(1, 1); geo._shared = true;
const tex = (w, h) => { const t = new T.CanvasTexture(paint(w, h)); return C.freeCanvasAfterUpload ? C.freeCanvasAfterUpload(t) : t; };
// a job at x that hangs one picture under the root; draw(o) = one real render of it
const job = (x, mat) => { C.sliceAt({ minX: x, maxX: x + 5, minZ: 0, maxZ: 5 }, () => { const o = new T.Mesh(geo, mat()); o.name = "sign" + x; o.frustumCulled = false; root.add(o); }, { name: "job" + x }); return C.streamJobs.find((j) => j.name === "job" + x); };
const draw = (m) => { const o = new T.Mesh(geo, m); o.frustumCulled = false; o.position.z = -3; scene.add(o); const before = G.blank.length; C.renderer.render(scene, new T.PerspectiveCamera()); scene.remove(o); return G.blank.length - before; };
const go = (x) => { C.player.pos.set(x, 0, 0); if (cam) cam.position.set(x, 2, 0); C.streamTick(true); };
const there = (j) => j && j.state === "built";
let n = 0;
for (const shared of [false, true]) for (const drawn of [false, true]) {
  const X = 4000 * ++n; let kept = null; const mat = () => { kept = kept || tex(200, 100); const m = new T.MeshLambertMaterial({ map: kept }); if (shared) m._shared = true; return m; };
  const a = job(X, mat); go(X); ok(there(a) && kept, "job A builds with it (" + (shared ? "shared material" : "its own material") + ", " + (drawn ? "drawn first" : "never drawn") + ")");
  if (drawn) draw(new T.MeshLambertMaterial({ map: kept }));
  go(X + 2000); ok(a.state === "queued" && a.freed === 1, "  A is freed when he leaves");
  ok(draw(new T.MeshLambertMaterial({ map: kept })) === 0, "  B draws it: the picture is there");
}
{
  const X = 40000; let big = null, small = null; const j = job(X, () => { big = tex(2048, 1024); big._cbzOwner = C._texOwner; return new T.MeshLambertMaterial({ map: big }); }); go(X);
  const im = big.image; go(X + 2000); ok(j.freed === 1 && (im.width <= 1 || im.width * im.height <= 65536), "a job's own ground is not kept (canvas " + im.width + "x" + im.height + ")");
  const Y = 50000, k = job(Y, () => { small = tex(200, 100); return new T.MeshLambertMaterial({ map: small }); }); go(Y); draw(new T.MeshLambertMaterial({ map: small }));
  const del0 = G.gl.fake.calls.deleteTexture || 0; go(Y + 2000); small = null; big = null;
  draw(new T.MeshBasicMaterial());                       // (the renderer lets go of its last frame's list)
  for (let i = 0; i < 12; i++) { global.gc(); await G.play(1); }
  ok(k.freed === 1 && (G.gl.fake.calls.deleteTexture || 0) > del0, "a job's own small sign leaves the GPU once nothing can reach it (" + ((G.gl.fake.calls.deleteTexture || 0) - del0) + " deleted)");
}
process.exit(bad ? 1 : 0);

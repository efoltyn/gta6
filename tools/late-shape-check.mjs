#!/usr/bin/env node
/* tools/late-shape-check.mjs: WHO READS A SHAPE THAT IS GONE?

   On a phone the vertex arrays of what has been drawn or put away are packed or
   dropped (core/citystream.js, core/batch.js). Whoever reads one later gets
   null and throws half way: a lift left in 950 loose boxes, a shot that hits
   nothing. This starts the game on the phone profile and asks two things:

     1. does anything that runs read an array that is gone? (every read is
        watched while the game boots, plays, and the player goes downtown)
     2. could a ray? Every mesh that has lost an array and can still be hit is
        hit once, and the colour of the struck face is read as a bullet reads it
        (systems/fpsmode.js surfaceAt: not when it is gone)

     nice -n 10 node tools/late-shape-check.mjs [--origin president|pilot|exec]
       [--seed n] [--to x,z] [--frames 40] [--root tree]
   Exit 1 when anything reads null, or a lift is not whole. */
import { loadGame, startRun, ROOT } from "./lib/city-node.mjs";
const argv = process.argv.slice(2), arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d), ORIGIN = arg("--origin", "president");
Error.stackTraceLimit = 14;
const G = loadGame({ device: arg("--device", "phone"), root: arg("--root", ROOT), search: "seed=" + arg("--seed", "260811") }), C = G.CBZ, T = G.THREE, say = G.print;
const gone = new Map(); let when = "boot", quiet = false;
for (const k of ["getX", "getY", "getZ"]) { const f = T.BufferAttribute.prototype[k]; T.BufferAttribute.prototype[k] = function (i) {
  if (!quiet && !this.array) { const s = [...new Set((new Error().stack.match(/\/src\/(?!vendor)[\w./-]+:\d+/g) || []).map((x) => x.slice(5)))].slice(0, 4).join(" < ") || "three's own"; const e = gone.get(s) || { n: 0, when, c: this.count, packed: !!(this._cbzQ || this._cbzQn) }; e.n++; gone.set(s, e); }
  return f.call(this, i); }; }
const A = await startRun(G, { origin: ORIGIN, plane: ORIGIN === "pilot" ? "Learjet" : undefined, playAs: ORIGIN === "pilot" ? "exec" : undefined });
await G.play(20);
{ when = "downtown"; const [x, z] = arg("--to", "0,-700").split(",").map(Number), P = C.player; P._aircraft = null; P.pos.set(x, (C.floorAt ? C.floorAt(x, z, 3) : 0) || 0, z); P.vy = 0; const ch = C.playerChar && C.playerChar.group; if (ch) ch.position.copy(P.pos); if (C.camera) C.camera.position.set(x + 4, 2.4, z - 4); await G.play(+arg("--frames", 40)); }

// 2. a ray at everything that has lost something and can still be hit
quiet = true; const lost = (a) => a && !a.isInterleavedBufferAttribute && !a._cbzGO && !a.array, ray = new T.Raycaster(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3(), bad = new Map(); let tried = 0, hit = 0;
C.scene.updateMatrixWorld(true);
C.scene.traverseVisible((o) => {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry) return; const g = o.geometry, L = Object.keys(g.attributes).filter((k) => lost(g.attributes[k])); if (g.index && lost(g.index)) L.push("index"); if (!L.length) return;
  if (!g.attributes.position || lost(g.attributes.position)) { if (String(o.raycast).replace(/\s/g, "").length < 22) return; }
  tried++; let why = "";
  try {
    const P = g.attributes.position, I = g.index, at = (t) => (I && I.array ? I.getX(t) : t);
    a.fromBufferAttribute(P, at(0)).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, at(1)).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, at(2)).applyMatrix4(o.matrixWorld);
    n.copy(b).sub(a).cross(c.clone().sub(a)).normalize(); const m = a.add(b).add(c).multiplyScalar(1 / 3); ray.set(m.clone().addScaledVector(n, 1), n.clone().negate()); ray.far = 3;
    const H = ray.intersectObject(o, false); if (H.length) { hit++; const ca = g.attributes.color, mt = Array.isArray(o.material) ? o.material[0] : o.material; if (mt && mt.vertexColors && ca && (ca._cbzGO || ca.array) && H[0].face) ca.getX(H[0].face.a); }
  } catch (e) { why = String(e && e.message); const k = (o.name || (o.parent && o.parent.name) || "mesh") + ": lost " + L.join(", "); const q = bad.get(k) || { n: 0, why }; q.n++; bad.set(k, q); }
});
let whole = 0, loose = 0; for (const lot of A.elevatorLots || []) { const q = lot.building; if (!q || !q.group) continue; let s = 0; q.group.traverse((o) => { if (o.name === "lift-still") s++; }); if (s) whole++; else loose++; }
const fails = gone.size + bad.size + loose;
say((gone.size ? "FAIL  " : "ok    ") + gone.size + " places read an array that was gone (" + ORIGIN + ")"); for (const [k, e] of gone) say("        x" + e.n + ", " + e.when + ", " + (e.packed ? "packed" : "dropped") + ", " + e.c + " vertices: " + k);
say((bad.size ? "FAIL  " : "ok    ") + tried + " meshes have lost an array and can be hit, " + hit + " struck, " + bad.size + " kinds throw"); for (const [k, e] of bad) say("        x" + e.n + " " + k + ": " + e.why);
say((loose ? "FAIL  " : "ok    ") + "lifts whole " + whole + ", not " + loose); const E = [...new Set(G.errors.map((x) => x.split("\n")[0].slice(0, 150)))]; if (E.length) say("      errors: " + E.slice(0, 6).join("; "));
process.exit(fails ? 1 : 0);

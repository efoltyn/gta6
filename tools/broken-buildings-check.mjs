#!/usr/bin/env node
/* tools/broken-buildings-check.mjs: NOTHING STANDS WITHOUT THE BUILDING THAT
   HOLDS IT, CHECKED ON THE REAL CITY IN PLAIN NODE.

   Owner, 2026-12-21, his iPhone: "find weird shit in code like this type of
   fucking broken building". A four-storey civic building with no walls: three
   floor slabs, a lift shaft and the rooms behind its windows hung in the air;
   beside it a street tree with no crown and a jet-black trunk.

   This loads the game's own scripts (tools/lib/city-node.mjs: a stub page, a
   fake GL, no browser), boots each start the way the page does, plays real
   frames, walks the player to the downtown and asks:
     1. after the boot, is every building either in the scene or held by the
        streamer (it can come back), and is no building in pieces?
     2. walked up to, does every building near the player stand WHOLE: as many
        wall and floor meshes as its builder laid, its colliders in the
        broadphase, a merged wall three will really draw?
     3. was a blank canvas ever sent to the GPU (black, or invisible where it
        is cut out)?
   Each start is its own process (the scripts share node's globals).

     nice -n 10 node tools/broken-buildings-check.mjs                 every start
     nice -n 10 node tools/broken-buildings-check.mjs --only pilot    one of them
     ... --root <tree>   another checkout's src/ and index.html (a "before") */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadGame, startRun, ROOT } from "./lib/city-node.mjs";

const argv = process.argv.slice(2);
const arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d);
const STARTS = {
  president: { device: "phone", origin: "president", go: [-78, -812], why: "boots at the Mansion, 4 km from downtown" },
  captain: { device: "phone", origin: "captain", go: [-78, -812], why: "boots at the harbour, 250 m east of the centre" },
  // name: device, frontier, origin, plane, the place to walk to
  pilot: { device: "phone", origin: "pilot", plane: "Learjet", go: [-78, -812], why: "the owner's picture: boots at the airport, 400 m short of downtown" },
  jet: { device: "phone", origin: "pilot", plane: "F-35", go: [-78, -812], why: "boots at Fort Brandt, 3.4 km from downtown" },
  downtown: { device: "phone", origin: "exec", go: [120, -590], why: "boots in the middle of it" },
  desktop: { device: "desktop", origin: "pilot", plane: "Learjet", go: [-78, -812], why: "the same on a desktop" },
  frontier: { device: "phone", frontier: true, origin: "pilot", go: [0, -700], why: "Frontier's Pilot boots at Rivergate, 1.9 km from Juniper" },
};
const ONE = arg("--run", null);

if (!ONE) {
  const only = arg("--only", null), root = arg("--root", ROOT);
  let bad = 0;
  for (const k of Object.keys(STARTS)) {
    if (only && only !== k) continue;
    const r = spawnSync(process.execPath, ["--max-old-space-size=6000", "--expose-gc", fileURLToPath(import.meta.url), "--run", k, "--root", path.resolve(root)], { stdio: "inherit" });
    if (r.status) bad++;
  }
  console.log(bad ? "\n" + bad + " START(S) FAILED" : "\nall ok");
  process.exit(bad ? 1 : 0);
}

const S = STARTS[ONE];
const G = loadGame({ device: S.device, frontier: !!S.frontier, root: arg("--root", ROOT) });
const C = G.CBZ, T = G.THREE, say = G.print;
let fails = 0;
const ok = (c, m) => { if (!c) fails++; say((c ? "ok    " : "FAIL  ") + m); };
say("== " + ONE + " (" + S.device + (S.frontier ? ", Frontier" : "") + "): " + S.why);

const inScene = (o) => { for (let p = o; p; p = p.parent) if (p === C.scene) return true; return false; };
// what each builder laid, before anything is merged or pruned: its solid pieces
const laid = new Map();
const prune = C.slicePrune;
C.slicePrune = function (root) {
  for (const b of (root.userData && root.userData.shells) || []) if (b.group && inScene(b.group)) laid.set(b, { cols: new Set(b.colliders || []) });
  return prune.apply(this, arguments);
};

const t0 = Date.now();
await startRun(G, { origin: S.origin, plane: S.plane, playAs: "exec" });
const P = C.slicePruneResult || {}, root = C.city.arena.root;
say("      boot " + ((Date.now() - t0) / 1000).toFixed(0) + " s, keep circle at " + Math.round(C.slice.x) + "," + Math.round(C.slice.z) + "; the prune took " + P.removed + " pieces, " + laid.size + " buildings were built");
if (global.gc) { global.gc(); const m = process.memoryUsage(); say("      heap " + Math.round(m.heapUsed / 1e6) + " MB, buffers " + Math.round(m.arrayBuffers / 1e6) + " MB"); }

// the same read-only question the live page is asked (one test, not two)
const PROBE = fs.readFileSync(path.join(ROOT, "tools/probes/hollow-shells.js"), "utf8");
const ask = () => JSON.parse(vm.runInThisContext(PROBE));
const list = (L) => L.length + (L.length ? ": " + L.slice(0, 6).map((x) => (Array.isArray(x) ? x[0] + " " + x[1] + "," + x[2] + " st " + x[3] + (x[4] ? " (" + x[4] + ")" : "") : x)).join("; ") : "");
{
  const q = ask();
  ok(!q.lost.length, "after the boot every building stands or is held by the streamer (gone for good " + list(q.lost) + ")");
  ok(!q.hollow.length, "none stands without its walls (hollow " + list(q.hollow) + ")");
}
function name(b) { const l = (C.city.arena.lots || []).find((q) => q.building && q.building.group === b.group); return ((l && l.plan && l.plan.use) || b.facade || "shell") + " " + Math.round(b.ox) + "," + Math.round(b.oz) + " st " + b.storeys; }

// 2. walk there
const put = async (x, z, n) => {
  C.player._aircraft = null; C.player.pos.set(x, 0, z); C.player.vy = 0;
  const ch = C.playerChar && C.playerChar.group; if (ch) ch.position.copy(C.player.pos);
  if (C.camera) C.camera.position.set(x + 4, 2.2, z - 4);
  await G.play(n);
};
for (let i = 1; i <= 5; i++) await put(C.slice.x + (S.go[0] - C.slice.x) * (i / 5), C.slice.z + (S.go[1] - C.slice.z) * (i / 5), 24);
await put(S.go[0], S.go[1], 160);
{
  const px = S.go[0], pz = S.go[1], live = new Set(C.colliders), near = [];
  for (const b of root.userData.shells || []) if (b.group && Math.hypot(b.ox - px, b.oz - pz) < 150) near.push(b);
  const ghost = [], missing = near.filter((b) => !inScene(b.group)).map(name), q = ask();
  // an invisible wall: a building's boxes solid where its building is not in the scene
  for (const [b, was] of laid) { if (inScene(b.group)) continue; let n = 0; for (const c of was.cols) if (live.has(c)) n++; if (n) ghost.push(name(b) + " " + n); }
  ok(near.length > 3, near.length + " buildings are recorded within 150 m of " + S.go.join(","));
  ok(!missing.length, "all of them are in the scene (" + missing.length + " missing" + (missing.length ? ": " + missing.slice(0, 5).join("; ") : "") + ")");
  ok(!q.hollow.length, "every building that stands has its walls (" + q.whole + " whole; hollow " + list(q.hollow) + ")");
  ok(!ghost.length, "no solid boxes without their building (" + ghost.length + (ghost.length ? ": " + ghost.slice(0, 5).join("; ") : "") + ")");
  const sheets = []; C.scene.traverse((o) => { if (/^detail-sheet-sign-face/.test(o.name || "")) sheets.push(o); });
  ok(sheets.length > 0, "the street signs' faces are in the world (" + sheets.length + " sheet)");
}

// 3. blank pictures
{
  const use = new Map();
  C.scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) for (const k in m) { const t = m[k]; if (!t || !t.isTexture) continue; const d = Object.getOwnPropertyDescriptor(t, "image"); if (d && d.get) continue;
      if (G.blank.some((q) => q.canvas === t.image)) { const key = (o.name || (o.parent && o.parent.name) || "?") + " ." + k; use.set(key, (use.get(key) || 0) + 1); } } });
  ok(!use.size, "nothing is drawn from a blank canvas (" + use.size + (use.size ? ": " + [...use.keys()].slice(0, 8).join("; ") : "") + ")");
}
if (global.gc) { global.gc(); const m = process.memoryUsage(); say("      downtown: heap " + Math.round(m.heapUsed / 1e6) + " MB, buffers " + Math.round(m.arrayBuffers / 1e6) + " MB; scripts' errors " + G.errors.length); }
for (const e of [...new Set(G.errors.map((x) => x.split("\n")[0].slice(0, 160)))].slice(0, 5)) say("      error: " + e);
process.exit(fails ? 1 : 0);

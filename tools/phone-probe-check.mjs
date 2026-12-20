#!/usr/bin/env node
/* tools/phone-probe-check.mjs — pure-Node check of the phone probe. No browser, no world.

     nice -n 10 node tools/phone-probe-check.mjs

   Loads tools/probes/phone-stress.js in a vm with a fake page and asserts DETERMINISTIC numbers:
   the recorder's statistics and top-three attribution, pool growth, the near-white count and its
   horizon split, the shot encoding, every guard that must answer "not staged" instead of
   throwing, and the Node wrapper's compose / extract / PNG steps.                              */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { LIB, compose, extractJson, saveShots, parseKv, pretty, SCENARIOS } from "./phone-probe.mjs";

const libText = fs.readFileSync(LIB, "utf8");
let heap = 100, stepN = 0;
function page(extra) {
  heap = 100; stepN = 0;
  const CBZ = Object.assign({
    game: { mode: "city", state: "playing", wanted: 0 },
    player: { pos: { x: 0, y: 0, z: 0 }, hp: 100, maxHp: 200, dead: false },
    renderer: { info: { memory: { geometries: 5, textures: 2 }, programs: [1, 2], render: { calls: 10, triangles: 100 } }, getPixelRatio: () => 1, domElement: { width: 390, height: 844 } },
    scene: { children: [], fog: null }, colliders: [], cityCars: [], keys: {}, qualityLocked: false,
  }, extra || {});
  const speed = {
    errs: [], wrapUpdaters() {}, wrapRender() {},
    memRead: () => ({ heap: (heap += 0.5), gpu: 200, buf: 80, tex: 100, phone: 700, nBuf: 6000, nTex: 220 }),
    /* frame k costs k ms; three updaters with known order */
    step: (n, o) => { const out = []; for (let i = 0; i < n; i++) { stepN++; out.push({ cpu: stepN, sim: stepN * 0.5, render: stepN * 0.25, calls: 100 + stepN, tris: 1000 * stepN, u: o && o.perUpdater ? { "u@12.45 src/city/strategic.js:1805": 3, "u@11 src/city/vehicles.js:7550": 7, "a@-99 src/core/viewscope.js:621": 5, "u@1 src/tiny.js:1": 0.01 } : undefined }); } return out; },
  };
  const ctx = { CBZ, __speed: speed, performance, setTimeout, btoa: (s) => Buffer.from(s, "binary").toString("base64"), console };
  ctx.window = ctx;
  vm.createContext(ctx);
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));      // values made in the vm have another realm's prototypes
const load = (ctx, args) => { ctx.__phoneProbeArgs = args || null; return vm.runInContext(libText, ctx, { filename: "phone-stress.js" }); };

/* 1. loading with no request only reports what is installed */
let ctx = page();
const man = load(ctx);
assert.equal(man.installed, true);
assert.deepEqual([...man.scenarios].sort(), [...SCENARIOS].sort());
const T = ctx.__phoneProbe._t;

/* 2. statistics: 100 frames of 1..100 ms */
const s = T.summarize(Array.from({ length: 100 }, (_, i) => ({ ms: i + 1, sim: (i + 1) / 2, render: 1, calls: i, tris: 2e6 })));
assert.deepEqual([s.n, s.med, s.p95, s.max, s.over33, s.over100, s.sim, s.callsMax, s.trisMaxM], [100, 50, 95, 100, 67, 0, 25, 99, 2]);

/* 3. recorder: 20 harness frames of 1..20 ms, top three updaters in order, heap pool grows */
const R = new T.Recorder({ poolEvery: 5 });
R.phase("a"); const st = R.step(20);
assert.equal(st.n, 20);
const stop = R.step(50, null, (row) => row.ms >= 25);
assert.equal(stop.stopped, 5);                                     // frames 21..25
const rep = R.report({ extra: 1 });
assert.equal(rep.frames, 25); assert.equal(rep.extra, 1); assert.equal(rep.harness, true);
assert.deepEqual([rep.phases[0].name, rep.phases[0].n, rep.phases[0].med, rep.phases[0].max], ["a", 25, 13, 25]);
assert.equal(rep.worst.length, 10); assert.equal(rep.worst[0].ms, 25); assert.equal(rep.worst[9].ms, 16);
assert.deepEqual(plain(rep.worst[0].top), [["u11 city/vehicles.js:7550", 7], ["a-99 core/viewscope.js:621", 5], ["u12.45 city/strategic.js:1805", 3]]);
assert.ok(rep.grew.some((g) => g.k === "heapMB"), "a pool that only rises is reported as grown");
assert.ok(!rep.grew.some((g) => g.k === "geo"), "a flat pool is not");
assert.deepEqual(plain(rep.pools.geo), [5, 5, 5]);
assert.ok(rep.poolsMissing.includes("waves"), "a counter the page lacks is listed, not thrown");

/* 4. near-white below the horizon: 20x10 frame, horizon at row 5, ten white pixels under it */
const w = 20, h = 10, px = new Uint8Array(w * h * 4).fill(90);
for (let x = 0; x < 10; x++) { const i = (2 * w + x) * 4; px[i] = 240; px[i + 1] = 238; px[i + 2] = 236; }      // white, below
for (let x = 0; x < 4; x++) { const i = (8 * w + x) * 4; px[i] = 250; px[i + 1] = 250; px[i + 2] = 250; }       // white, above (sky)
{ const i = (1 * w + 15) * 4; px[i] = 250; px[i + 1] = 228; px[i + 2] = 200; }                                   // bright but tinted: not white
const cw = T.countWhite({ w, h, px }, { yL: 5, yR: 5 }, true);
assert.deepEqual([cw.below, cw.white, cw.share, cw.aboveShare], [100, 10, 0.1, 0.04]);
assert.deepEqual([plain(cw.flat.rgb), cw.flat.share], [[88, 88, 88], 0.89]);                                    // the grey ground is the one flat colour
assert.equal(cw.map.length, 10); assert.equal(cw.map[7][0], "9");                                                // GL row 2 = picture row 7, left cells all white
const th = T.thumb({ w, h, px });
assert.deepEqual([th.w, th.h, Buffer.from(th.rgb, "base64").length], [10, 5, 150]);
assert.equal(T.norm("metro-fabric-far:built:0,-3"), "metro-fabric-far:built:#");
assert.ok(Math.abs(T.wrap(3 * Math.PI) - Math.PI) < 1e-9);

/* 5. guards: nothing throws, every scenario says why it could not be staged */
const P = ctx.__phoneProbe;
assert.equal((await P.run("nope")).ok, false);
const pools = await P.run("pools");
assert.equal(pools.ok, true); assert.equal(pools.pools.geo, 5); assert.equal(pools.look.buffer, "390x844");
for (const name of ["white", "b2", "nuke", "car", "tank", "plane"]) {
  const r = await P.run(name, {});
  assert.equal(r.ok, false, name); assert.equal(typeof r.notStaged, "string", name + " names its reason"); assert.equal(r.threw, undefined, name);
  assert.equal(ctx.CBZ.qualityLocked, false, name + " restores the governor lock");
}
ctx = page({ game: { mode: "survival", state: "playing" } }); load(ctx);
assert.match((await ctx.__phoneProbe.run("car")).notStaged, /not city/);
/* the wrapper's request is consumed by the load */
ctx = page(); const viaArgs = await load(ctx, { scenario: "pools" });
assert.equal(viaArgs.ok, true); assert.equal(ctx.__phoneProbeArgs, null);

/* 6. the Node side */
assert.deepEqual(parseKv(["salvos=1", "nuke=false", "spot=downtown", 'views=[{"name":"a"}]', "junk"]), { salvos: 1, nuke: false, spot: "downtown", views: [{ name: "a" }] });
assert.ok(compose("b2", { salvos: 1 }, "LIB").startsWith('window.__phoneProbeArgs = {"scenario":"b2","opts":{"salvos":1}};\nLIB'));
assert.deepEqual(extractJson(JSON.stringify({ value: { ok: true, n: [1, 2] } }, null, 1) + "\nreloaded (x): load 1 ms\n"), { value: { ok: true, n: [1, 2] } });
assert.equal(extractJson("no json here"), null);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "phone-probe-check-"));
const val = { views: [{ name: "alt 250/x", shot: th }, { name: "bad", shot: { w: 3, h: 3, rgb: "AAAA" } }, { name: "none" }] };
const made = saveShots(val, dir, "t");
assert.equal(made.length, 1);
const png = fs.readFileSync(made[0]);
assert.equal(png.subarray(1, 4).toString("ascii"), "PNG"); assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [10, 5]);
assert.equal(val.views[0].shot.png, made[0]); assert.ok(val.views[1].shot.error);
assert.equal(JSON.parse(pretty({ ok: true, phases: [{ name: "a" }, { name: "b" }], notes: [] })).phases.length, 2);
fs.rmSync(dir, { recursive: true, force: true });

console.log("phone-probe-check: ok (" + SCENARIOS.length + " scenarios, recorder, white count, guards, wrapper)");

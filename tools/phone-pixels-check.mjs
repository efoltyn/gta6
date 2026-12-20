#!/usr/bin/env node
/* tools/phone-pixels-check.mjs — the pixels a machine draws, and the governor that moves them.

     nice -n 10 node tools/phone-pixels-check.mjs            # table, traces, assertions (under a second)
     nice -n 10 node tools/phone-pixels-check.mjs --steps    # also every governor step of every trace

   Pure Node, no browser, no world. Loads the REAL src/config.js (pixelPlan, the ?cfg_ and ?device=
   parsing) and the REAL src/core/quality.js (tiers, the pixel governor) in a vm with a fake page
   and a scripted clock, and asserts deterministic numbers:

   1. THE TABLE: kind of machine, device pixel ratio, tier -> pixel ratio, drawing buffer, samples,
      megabytes; at the ceiling and at the governor's floor. A desktop, a tablet, a phone with the
      flags off and a safe boot must come to exactly what the old code gave them (re-derived here
      from the old formulas), and the boot switches (?cfg_PHONE_MSAA=0, ?cfg_PHONE_HD=0,
      ?cfg_PHONE_MAX_PX=) must do what they say.
   2. THE GOVERNOR under scripted frame-rate traces. The machine is a model: a frame takes
      max(main thread, GPU), the GPU's time is in proportion to the pixels drawn, and the display
      shows it on the next 60 Hz refresh. Phone: the GPU falls and recovers; a short burst; the
      main thread is the limit (downtown); a GPU load and then the main thread; streaming stalls;
      a GPU slow on geometry; a GPU that cannot carry the ceiling; a GPU that holds a steady 30
      with the thread idle; a display capped at 30; no thread timing at all.
      Desktop, tablet and a phone with PHONE_HD off: the same traces must produce the
      step sequence the governor produced BEFORE this change (GOLD, recorded from commit 723b8248:
        PIXELS_OLD_QUALITY=<old quality.js> node tools/phone-pixels-check.mjs --record).
   Milliseconds here are the model's, not a machine's: the check proves the governor's LOGIC and
   its step sequence. What a real iPhone's GPU costs per pixel is not in it.                     */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
const argv = process.argv.slice(2);
const OLD = process.env.PIXELS_OLD_QUALITY || "";
const SRC = { config: read("src/config.js"), quality: OLD ? readFileSync(OLD, "utf8") : read("src/core/quality.js") };
const MB = (bytes) => Math.round(bytes / 104857.6) / 10;

/* ---- a fake page: config.js alone, or config.js + quality.js with a renderer that records ---- */
function page({ device, dpr, w, h, search = "", safe = false, governor = false }) {
  const clock = { t: 1000 };
  const store = {};
  const R = { pr: 1, sets: [] };
  const doc = fakeDocument();
  doc.visibilityState = "visible";
  const storage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const ctx = vm.createContext({
    console: { log() {}, warn() {}, error: console.error }, Math, Date, performance: { now: () => clock.t },
    setTimeout: () => 0, clearTimeout() {}, navigator: { userAgent: "node", maxTouchPoints: 0 },
    location: { search: "?device=" + device + search, href: "" }, document: doc, localStorage: storage, sessionStorage: storage,
    devicePixelRatio: dpr, innerWidth: w, innerHeight: h, screen: { width: w, height: h },
    addEventListener() {}, dispatchEvent() {}, CustomEvent: function () {}, URLSearchParams,
  });
  ctx.window = ctx; ctx.self = ctx;
  vm.runInContext(SRC.config, ctx, { filename: "src/config.js" });
  const CBZ = ctx.CBZ;
  assert.equal(CBZ.deviceClass, device, "the fake page is the machine it was asked to be");
  CBZ.safeBoot = safe;
  if (governor) {
    CBZ.renderer = {
      getContext: () => ({ getExtension: () => null, getParameter: () => 0, getContextAttributes: () => ({ antialias: false }) }),
      getPixelRatio: () => R.pr, setPixelRatio: (v) => { R.pr = v; R.sets.push([clock.t, v]); },
      shadowMap: { needsUpdate: false }, domElement: { get width() { return Math.floor(w * R.pr); }, get height() { return Math.floor(h * R.pr); } },
    };
    CBZ.sun = { castShadow: false, shadow: { mapSize: { x: 512, set(a) { this.x = a; } }, map: null, radius: 1, camera: null } };
    vm.runInContext(SRC.quality, ctx, { filename: "src/core/quality.js" });
    CBZ.game.state = "playing"; CBZ.game.mode = "city";
  }
  return { ctx, CBZ, clock, R, w, h };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

/* ---- 1. THE TABLE ----------------------------------------------------------------------------- */
const OLD_PR = { desktop: [0.90, 0.95, 1.0, 1.5, 2.0], mobile: [1.25, 1.4, 1.55, 1.75, 2.0] };
/* what the code before this change computed (quality.js at 723b8248: the QUALITY rows, MOBILE_PR,
   MAX_MOBILE_PX / MAX_DESKTOP_PX, setRenderScale) and asked the context for (renderer.js:527) */
function oldRatio(device, dpr, w, h, tier, dyn, safe) {
  let pr = device === "desktop" ? (tier >= 3 ? Math.min(dpr, OLD_PR.desktop[tier]) : OLD_PR.desktop[tier]) : Math.min(dpr || 1, safe ? 1 : OLD_PR.mobile[tier]);
  pr *= dyn;
  pr = Math.min(pr, Math.sqrt((device === "desktop" ? 4500000 : device === "phone" ? 1150000 : 2000000) / Math.max(1, w * h)));
  return Math.max(0.45, Math.round(pr * 100) / 100);
}
const oldAntialias = (device, dpr, safe) => !safe && !(device !== "desktop" && dpr >= 1.75);
const oldFloor = (device) => (device === "phone" ? 0.8 : 0.9);

const MACHINES = [
  { name: "iPhone 390x844", device: "phone", dpr: 3, w: 390, h: 844 },
  { name: "iPhone landscape 844x390", device: "phone", dpr: 3, w: 844, h: 390 },
  { name: "iPhone Pro Max 430x932", device: "phone", dpr: 3, w: 430, h: 932 },
  { name: "iPhone SE 375x667", device: "phone", dpr: 2, w: 375, h: 667 },
  { name: "iPad 820x1180", device: "tablet", dpr: 2, w: 820, h: 1180 },
  { name: "tablet 800x1280 dpr 1.5", device: "tablet", dpr: 1.5, w: 800, h: 1280 },
  { name: "desktop 1440x900 dpr 2", device: "desktop", dpr: 2, w: 1440, h: 900 },
  { name: "desktop 1920x1080 dpr 1", device: "desktop", dpr: 1, w: 1920, h: 1080 },
  // (the owner's screenshots are 1206x2622: this screen)
  { name: "iPhone 402x874", device: "phone", dpr: 3, w: 402, h: 874 },
];
let asserts = 0;
const ok = (c, msg) => { assert.ok(c, msg); asserts++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); asserts++; };

const record = argv.includes("--record");
if (!record) {
  console.log("THE TABLE (ceiling -> governor's floor; MB = colour + depth of the drawing buffer, 36 B a pixel at 4 samples, 8 plain)");
  console.log("machine                       dpr  aa  tier  ratio  buffer      Mpx    MB  |  floor  buffer      MB");
  for (const mc of MACHINES) {
    const P = page(mc), plan = P.CBZ.pixelPlan, m = plan.machine();
    const aa = plan.antialias(m), rows = plain(plan.table(m));
    for (const r of rows) {
      if (r.tier === 0 || r.tier === 1 || r.tier === 4) {
        console.log(
          (r.tier === 0 ? mc.name : "").padEnd(29), String(r.tier === 0 ? mc.dpr : "").padEnd(4), (r.tier === 0 ? (aa.on ? "4x" : "no") : "").padEnd(3), " " + r.tier + "   ",
          r.pr.toFixed(2).padStart(5), (" " + r.w + "x" + r.h).padEnd(11), (r.px / 1e6).toFixed(2).padStart(5), r.mb.toFixed(1).padStart(5), " | ",
          r.floorPr.toFixed(2).padStart(5), (" " + r.floorW + "x" + r.floorH).padEnd(11), r.floorMb.toFixed(1).padStart(5));
      }
      // everything but a phone under PHONE_HD is exactly what the old code computed
      if (mc.device !== "phone") {
        for (const dyn of [1, 0.9, 0.8]) eq(plan.ratio(m, r.tier, dyn), oldRatio(mc.device, mc.dpr, mc.w, mc.h, r.tier, dyn, false), mc.name + " tier " + r.tier + " x" + dyn);
        eq(plan.scaleFloor(m, r.tier), oldFloor(mc.device), mc.name + " floor");
      }
    }
    if (mc.device !== "phone") eq(aa.on, oldAntialias(mc.device, mc.dpr, false), mc.name + " antialias");
    // a safe boot (the tab lost its context once): no multisampling, mobile at pixel ratio 1, as before
    const S = page({ ...mc, safe: true }), sp = S.CBZ.pixelPlan, sm = sp.machine();
    eq(sp.antialias(sm).on, false, mc.name + " safe boot antialias");
    for (let t = 0; t < 5; t++) eq(sp.ratio(sm, t, 1), oldRatio(mc.device, mc.dpr, mc.w, mc.h, t, 1, true), mc.name + " safe boot tier " + t);
  }

  // the phone's own rows, to the pixel
  {
    const P = page(MACHINES[0]), plan = P.CBZ.pixelPlan, m = plan.machine(), rows = plain(plan.table(m)), aa = plan.antialias(m);
    eq([rows[0].pr, rows[0].w, rows[0].h, rows[0].samples], [1.4, 546, 1181, 4], "iPhone tier 0 ceiling");
    eq([rows[1].pr, rows[1].w, rows[1].h], [1.4, 546, 1181], "tier 1 has the same pixels as tier 0: headroom buys pixels before a tier");
    eq([rows[0].floorPr, rows[0].floorW, rows[0].floorH], [1, 390, 844], "the governor's floor is the old floor (pixel ratio 1.0)");
    eq([rows[2].pr, rows[3].pr, rows[4].pr], [1.55, 1.75, 1.87], "the tiers a player picks by hand are never below the old table");
    eq(rows[0].mb, MB(546 * 1181 * 36), "MB at the ceiling"); eq(rows[0].mb, 22.1); eq(rows[0].floorMb, 11.3);
    eq(MB(plan.bytes(487 * 1055, 0)), 3.9, "what the old boot buffer cost: 487x1055 plain");
    eq(MB(plan.bytes(487 * 1055, 4)), 17.6, "the old boot buffer multisampled");
    eq(MB(plan.bytes(1170 * 2532, 4)), 101.7, "the screen's own pixels multisampled: what the old comment's 37-140 MB was about");
    eq([aa.on, aa.px, aa.mb, aa.budget], [true, 729 * 1578, 39.5, 48], "multisampling is decided on the largest buffer any tier comes to");
    ok(plan.hd(m), "PHONE_HD on by default");
    ok(Math.abs(plan.scaleFloor(m, 0) - Math.sqrt(330000 / 645000)) < 1e-9, "the scale floor is PHONE_MIN_PX over PHONE_MAX_PX, as a ratio of lengths");
  }
  // boot switches, through the real ?cfg_ parser
  {
    const off = page({ ...MACHINES[0], search: "&cfg_PHONE_MSAA=0" }), po = off.CBZ.pixelPlan;
    eq(po.antialias(po.machine()).on, false, "?cfg_PHONE_MSAA=0");
    eq(po.table(po.machine())[0].samples, 0); eq(po.table(po.machine())[0].mb, MB(546 * 1181 * 8));
    const old = page({ ...MACHINES[0], search: "&cfg_PHONE_HD=0" }), pl = old.CBZ.pixelPlan, m = pl.machine();
    for (let t = 0; t < 5; t++) for (const dyn of [1, 0.9, 0.8]) eq(pl.ratio(m, t, dyn), oldRatio("phone", 3, 390, 844, t, dyn, false), "?cfg_PHONE_HD=0 tier " + t);
    eq(pl.scaleFloor(m, 0), 0.8, "?cfg_PHONE_HD=0 floor");
    const big = page({ ...MACHINES[0], search: "&cfg_PHONE_MAX_PX=1000000" }), pb = big.CBZ.pixelPlan;
    eq(pb.ratio(pb.machine(), 0, 1), 1.74, "?cfg_PHONE_MAX_PX=1000000");
    eq(plain(pb.table(pb.machine())[0]).mb, 34.2, "a megapixel multisampled");
    const mid = page({ ...MACHINES[0], search: "&cfg_PHONE_MAX_PX=750000" }), pm = mid.CBZ.pixelPlan;
    eq([pm.ratio(pm.machine(), 0, 1), plain(pm.table(pm.machine())[0]).mb], [1.51, 25.7], "?cfg_PHONE_MAX_PX=750000");
    const least = page({ ...MACHINES[0], search: "&cfg_PHONE_MAX_PX=513000" }), pc = least.CBZ.pixelPlan;
    eq([pc.ratio(pc.machine(), 0, 1), pc.ratio(pc.machine(), 1, 1), plain(pc.table(pc.machine())[0]).mb], [1.25, 1.4, 17.6], "?cfg_PHONE_MAX_PX=513000 is the old table, multisampled");
    const huge = page({ ...MACHINES[0], search: "&cfg_PHONE_MAX_PX=4000000&cfg_PHONE_MSAA_MB=30" }), ph = huge.CBZ.pixelPlan;
    eq(ph.ratio(ph.machine(), 0, 1), 1.87, "no setting passes a phone's 1.15 megapixel cap");
    eq(ph.antialias(ph.machine()).on, false, "over the megabyte budget: no multisampling");
    const lowDpr = page({ name: "", device: "phone", dpr: 1.5, w: 412, h: 915 }), pd = lowDpr.CBZ.pixelPlan;
    eq(pd.ratio(pd.machine(), 0, 1), 1.31, "a low-DPR phone: the ceiling is within its screen"); ok(pd.ratio(pd.machine(), 4, 1) <= 1.5, "and never past its own pixels");
  }
}

/* ---- 2. THE GOVERNOR ------------------------------------------------------------------------- */
const VSYNC = 1000 / 60;
/* script(t seconds) -> { cpu: main-thread ms, gpu: GPU ms if the buffer were `at` pixels, geo: GPU ms
   that no pixel count changes (geometry), cap30 }. Deterministic jitter (an LCG), a 40 ms hitch on
   the frame after a buffer is reallocated. */
function run(mc, script, seconds, opts = {}) {
  const P = page({ ...mc, governor: true, search: opts.search || "" }), C = P.CBZ;
  let seed = 12345;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const t0 = P.clock.t, steps = [], fpsAt = [];
  let lastPr = P.R.pr, lastTier = C.getQualityLevel(), nSets = P.R.sets.length, ceilMs = 0, frames = 0, sec = 0, secFrames = 0;
  const top = () => C.pixelPlan.ratio(C.pixelPlan.machine(), C.getQualityLevel(), 1);
  steps.push([0, lastPr, lastTier]);
  while (P.clock.t - t0 < seconds * 1000) {
    const t = (P.clock.t - t0) / 1000, s = script(t);
    const px = Math.floor(mc.w * P.R.pr) * Math.floor(mc.h * P.R.pr);
    const cpu = s.cpu * (0.92 + 0.16 * rnd());
    const gpu = (s.gpu * (px / s.at) + (s.geo || 0)) * (0.92 + 0.16 * rnd());
    let ms = Math.max(cpu, gpu);
    if (P.R.sets.length !== nSets) { ms += 40; nSets = P.R.sets.length; }
    // on the next refresh; `free` is a display that shows a late frame when it is ready (never faster than 60)
    ms = opts.free ? Math.max(ms, VSYNC) : Math.max(1, Math.ceil(ms / VSYNC - 1e-6)) * VSYNC;
    if (s.cap30) ms = Math.max(ms, 2 * VSYNC);
    P.clock.t += ms;
    frames++; secFrames++;
    if (Math.abs(P.R.pr - top()) < 0.04) ceilMs += ms;
    if (!opts.noWork) C.frameWorkMs = cpu;
    C.sampleFPS(Math.min(ms / 1000, 0.25));
    const tier = C.getQualityLevel();
    if (P.R.pr !== lastPr || tier !== lastTier) { lastPr = P.R.pr; lastTier = tier; steps.push([Math.round((P.clock.t - t0) / 100) / 10, lastPr, tier]); }
    if ((P.clock.t - t0) / 1000 >= sec + 1) { fpsAt[sec] = secFrames; sec++; secFrames = 0; }
  }
  const at = (tt) => { let v = steps[0]; for (const st of steps) if (st[0] <= tt) v = st; return v; };
  return { steps, at, fpsAt, ceilShare: ceilMs / (P.clock.t - t0), reallocs: P.R.sets.length - 1, state: C.pixelState ? plain(C.pixelState()) : null, CBZ: C };
}
const PHONE = MACHINES[0], PHONE_PX = 546 * 1181, CEIL = 1.4;
const show = (name, r) => {
  console.log("  " + name.padEnd(46) + " steps " + String(r.steps.length - 1).padStart(2) + "  buffer reallocations " + String(r.reallocs).padStart(2) + "  at the ceiling " + (r.ceilShare * 100).toFixed(0).padStart(3) + "% of the time");
  if (argv.includes("--steps")) {
    console.log("    [s, pixel ratio, tier] " + r.steps.map((s) => "[" + s.join(", ") + "]").join(" "));
    if (r.state) for (const g of r.state.governor.steps) console.log("      " + String(g.t).padStart(6) + " s  " + g.from + " -> " + g.to + "  (ratio " + g.pr + ", " + g.fps + " fps)  " + g.why);
  }
};

/* the traces every kind of machine is put through */
const TRACES = {
  // the GPU is fine, then something fills the screen for 20 s (a cloud, smoke), then it is fine again
  gpuFallsRecovers: (at) => (t) => ({ cpu: 9, gpu: t < 10 || t >= 30 ? 11 : 30, at }),
  gpuBurst: (at) => (t) => ({ cpu: 9, gpu: t < 10 || t >= 14 ? 11 : 30, at }),
  // downtown: the main thread takes 26 ms a frame, the GPU is idle
  threadBound: (at) => (t) => ({ cpu: t < 6 ? 9 : 26, gpu: 9, at }),
  // a load on the GPU (5 s to 12 s), and after it the main thread is the limit: the pixels shed must come back
  gpuThenThread: (at) => (t) => ({ cpu: t < 12 ? 9 : 26, gpu: t >= 5 && t < 12 ? 40 : 9, at }),
  // streaming: the GPU and the thread are fine, but every 0.6 s one frame stalls for 220 ms
  stalls: (at) => { let next = 6; return (t) => { const hit = t >= next; if (hit) next = t + 0.6; return { cpu: hit ? 220 : 9, gpu: 11, at }; }; },
  // the GPU is slow on geometry (2.4 million triangles), not on pixels
  geometry: (at) => (t) => ({ cpu: 9, gpu: 3, geo: t < 6 ? 6 : 21, at }),
  // a GPU that cannot hold the ceiling at all
  weakGpu: (at) => () => ({ cpu: 9, gpu: 22, at }),
  // the display itself runs at 30 (iOS Low Power Mode)
  cap30: (at) => () => ({ cpu: 9, gpu: 8, at, cap30: true }),
};

if (record) {
  /* the old governor on the same traces: what GOLD below was recorded from */
  const out = {};
  const cases = { desktop: MACHINES[6], tablet: MACHINES[4], phoneOld: MACHINES[0] };
  for (const k in cases) for (const tr in TRACES) for (const free of [false, true]) {
    const mc = cases[k], r = run(mc, TRACES[tr](Math.floor(mc.w * 1.2) * Math.floor(mc.h * 1.2)), 90, { free, noWork: true });
    out[k + "." + tr + (free ? ".free" : "")] = r.steps;
  }
  console.log(JSON.stringify(out));
  process.exit(0);
}

console.log("\nTHE GOVERNOR, phone under PHONE_HD (model: frame = max(main thread, GPU), GPU in proportion to pixels, shown on the next 60 Hz refresh)");
{
  // A. the GPU falls and recovers
  for (const free of [false, true]) {
    const r = run(PHONE, TRACES.gpuFallsRecovers(PHONE_PX), 70, { free });
    show("GPU falls at 10 s, recovers at 30 s" + (free ? " (late frames shown when ready)" : ""), r);
    eq(r.at(9.9)[1], CEIL, "at the ceiling before the fall");
    ok(r.at(12.5)[1] <= 1.25, "within 2.5 s of the fall the new pixels are gone (ratio " + r.at(12.5)[1] + ")");
    const held = r.fpsAt.slice(13, 30).filter((f) => f >= 45).length;
    ok(held >= 14, "and the frame rate is back while the load lasts (" + held + " of 17 seconds at 45 or more; the rest are trial steps)");
    ok(r.at(60)[1] === CEIL, "back at the ceiling within 30 s of the recovery, a trial having failed just before it (ratio " + r.at(60)[1] + ")");
    ok(r.reallocs <= 14, "without thrashing the buffer");
  }
  // A2. a short load (4 s: a blast's smoke across the screen) costs a few seconds of pixels, not a wait
  for (const free of [false, true]) {
    const r = run(PHONE, TRACES.gpuBurst(PHONE_PX), 40, { free });
    show("GPU busy from 10 s to 14 s" + (free ? " (late frames shown when ready)" : ""), r);
    ok(r.at(12.5)[1] <= 1.25, "shed inside the burst (ratio " + r.at(12.5)[1] + ")");
    ok(r.at(24)[1] === CEIL, "back at the ceiling within 10 s of its end (ratio " + r.at(24)[1] + ")");
  }
  // B. the main thread is the limit: pixels must not be thrown away for nothing
  for (const free of [false, true]) {
    const r = run(PHONE, TRACES.threadBound(PHONE_PX), 300, { free });
    show("main thread 26 ms a frame from 6 s" + (free ? " (late frames shown when ready)" : ""), r);
    ok(r.ceilShare >= 0.94, "the picture stays at the ceiling (" + (r.ceilShare * 100).toFixed(1) + "% of 300 s)");
    ok(r.reallocs <= 12, "a handful of trial steps, backing off (" + r.reallocs + ")");
    eq(r.at(299)[1], CEIL, "and ends there");
    if (free) { ok(r.state.governor.shedFails >= 2, "the governor learned that pixels are not what is slow"); ok(r.state.governor.noShedForS > 0); }
  }
  // B1. after a load on the GPU the main thread is the limit: what was shed comes back anyway
  for (const free of [false, true]) {
    const r = run(PHONE, TRACES.gpuThenThread(PHONE_PX), 60, { free });
    show("GPU busy 5 to 12 s, then the main thread 26 ms" + (free ? " (late frames shown when ready)" : ""), r);
    ok(r.at(8.5)[1] <= 1.05, "at the floor within 3.5 s of the load (ratio " + r.at(8.5)[1] + ")");
    const back = r.steps.find((st) => st[0] > 12 && st[1] === CEIL);   // (a later trial step may be under way at any one moment)
    ok(back && back[0] <= 37, "back at the ceiling within 25 s although the rate never passes " + Math.max(...r.fpsAt.slice(14, 37)) + " fps (at " + (back && back[0]) + " s)");
    const o = run(PHONE, TRACES.gpuThenThread(487 * 1055), 60, { free, search: "&cfg_PHONE_HD=0" });
    ok(o.at(59)[1] <= 1.13, "the old governor is still under its ceiling at 60 s (ratio " + o.at(59)[1] + ")");
  }
  // B3. stalls are not fill rate: a frame that waits 220 ms on streaming must not cost the picture its pixels
  {
    const r = run(PHONE, TRACES.stalls(PHONE_PX), 60, {});
    show("one 220 ms stall every 0.6 s, nothing else slow", r);
    eq(r.steps.filter((st) => st[1] !== CEIL).length, 0, "no pixel is shed for a stall");
    const o = run(PHONE, TRACES.stalls(487 * 1055), 60, { search: "&cfg_PHONE_HD=0" });
    show("  the old governor on those stalls (PHONE_HD off)", o);
    ok(o.at(59)[1] <= 1.0, "the old governor sheds to its floor for them (ratio " + o.at(59)[1] + ")");
  }
  // B4. a GPU slow on geometry: two sheds that buy nothing, and the pixels come back
  {
    const r = run(PHONE, TRACES.geometry(PHONE_PX), 300, { free: true });
    show("GPU slow on geometry from 6 s (late frames shown when ready)", r);
    ok(r.ceilShare >= 0.9, "the picture is at the ceiling " + (r.ceilShare * 100).toFixed(1) + "% of 300 s"); eq(r.at(299)[1], CEIL);
    ok(r.state.governor.steps.some((g) => /not in its pixels/.test(g.why)), "and the governor says why");
    const o = run(PHONE, TRACES.geometry(487 * 1055), 300, { free: true, search: "&cfg_PHONE_HD=0" });
    show("  the old governor on that GPU (PHONE_HD off)", o);
    ok(o.ceilShare < 0.1, "the old governor sits at its floor for nothing");
  }
  // B2. the old governor on the same trace, for the record: it sheds to its floor and stays
  {
    const r = run(PHONE, TRACES.threadBound(487 * 1055), 300, { free: true, search: "&cfg_PHONE_HD=0" });
    show("  the old governor on that main thread (PHONE_HD off)", r);
    ok(r.at(299)[1] <= 1.12, "old: ends at or under its floor ratio (" + r.at(299)[1] + ")"); ok(r.ceilShare < 0.1, "old: almost never at its ceiling");
  }
  // C. a GPU that cannot carry the ceiling
  {
    const r = run(PHONE, TRACES.weakGpu(PHONE_PX), 200, { free: true });
    show("GPU 22 ms a frame at the ceiling (late frames shown when ready)", r);
    ok(r.at(3.5 + 2.5)[1] <= 1.4, "shed in the first windows of play");
    ok(Math.min(...r.fpsAt.slice(12, 199)) >= 40, "holds its rate afterwards (" + Math.min(...r.fpsAt.slice(12, 199)) + " fps at worst, trial steps included)");
    ok(r.reallocs <= 20, "trial steps back off (" + r.reallocs + " reallocations in 200 s)");
  }
  {
    // with vsync the same GPU is a steady 30 with the main thread idle: only the floor can tell it from a 30 Hz display
    const r = run(PHONE, TRACES.weakGpu(PHONE_PX), 200, {});
    show("GPU 22 ms a frame at the ceiling (vsync: a steady 30)", r);
    ok(r.at(8)[1] <= 1.05, "one step to the floor to find out (ratio " + r.at(8)[1] + ")");
    ok(r.fpsAt.slice(30, 199).filter((f) => f >= 55).length >= 150, "then 60 for nearly all of the rest");
    ok(r.at(199)[1] > 1.0 && r.at(199)[1] < CEIL, "at the most pixels that hold it (ratio " + r.at(199)[1] + ")");
  }
  // D. the display is capped at 30: nothing to gain, so nothing may be lost for long
  {
    const r = run(PHONE, TRACES.cap30(PHONE_PX), 300, {});
    show("display capped at 30 (Low Power Mode)", r);
    ok(r.ceilShare >= 0.96, "at the ceiling " + (r.ceilShare * 100).toFixed(1) + "% of 300 s"); eq(r.at(299)[1], CEIL);
    ok(r.reallocs <= 8, "the trial is rare (" + r.reallocs + " reallocations)");
  }
  // E. no main-thread timing at all (a loop that does not report it): the fps verdict alone still works
  {
    const r = run(PHONE, TRACES.gpuFallsRecovers(PHONE_PX), 70, { free: true, noWork: true });
    show("GPU falls and recovers, no thread timing", r);
    ok(r.at(12.5)[1] <= 1.25 && r.at(60)[1] === CEIL, "falls and recovers on the frame rate alone (ratio " + r.at(12.5)[1] + " at 12.5 s, " + r.at(60)[1] + " at 60 s)");
    const b = run(PHONE, TRACES.threadBound(PHONE_PX), 300, { free: true, noWork: true });
    show("main thread 26 ms, no thread timing", b);
    ok(b.ceilShare >= 0.94, "and still gives back what bought nothing (" + (b.ceilShare * 100).toFixed(1) + "%)");
  }
  // F. the live read
  {
    const r = run(PHONE, TRACES.gpuFallsRecovers(PHONE_PX), 20, {}), s = r.state;
    eq([s.device, s.hd, s.ceiling, s.floor, s.buffer.length], ["phone", true, CEIL, 1, 2], "CBZ.pixelState()");
    ok(s.governor.steps.length >= 1 && typeof s.governor.steps[0].why === "string", "it says why it stepped");
  }
}

/* GOLD: [seconds, pixel ratio, tier] at every change, from the governor as it was at 723b8248 */
const GOLD = JSON.parse(readFileSync(new URL("./phone-pixels-gold.json", import.meta.url), "utf8"));
console.log("\nDESKTOP, TABLET AND A PHONE WITH PHONE_HD OFF: the step sequence of the governor before this change");
{
  const cases = { desktop: [MACHINES[6], ""], tablet: [MACHINES[4], ""], phoneOld: [MACHINES[0], "&cfg_PHONE_HD=0"] };
  let n = 0, steps = 0;
  for (const k in cases) for (const tr in TRACES) for (const free of [false, true]) {
    const [mc, search] = cases[k], key = k + "." + tr + (free ? ".free" : "");
    // (thread timing is fed here and must change nothing: off a phone under PHONE_HD it is not read)
    const r = run(mc, TRACES[tr](Math.floor(mc.w * 1.2) * Math.floor(mc.h * 1.2)), 90, { free, search });
    eq(r.steps, GOLD[key], key + " differs from the old governor");
    n++; steps += r.steps.length - 1;
  }
  console.log("  " + n + " traces, " + steps + " steps, all identical");
}
console.log("\nall " + asserts + " checks pass");

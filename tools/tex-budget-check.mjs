// tools/tex-budget-check.mjs — plain node, no browser: verifies Phase 2A canvas &
// texture memory budgets (texfree.js liveCanvas/texDispose/reuploadable,
// airport_fitout.js Signs() tight row packing + phone scaling, basekit.js phone
// paintGround <= 512, cityground.js phone SPLAT=512 / TEX=256).
//
//   nice -n 10 node tools/tex-budget-check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url).pathname;
const src = new Map();
const script = (f) => { let s = src.get(f); if (!s) src.set(f, s = new vm.Script(readFileSync(ROOT + f, "utf8"), { filename: f })); return s; };

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL  " + m); } else console.log("ok    " + m); };
const eq = (a, b, m) => ok(a === b, m + " (" + a + (a === b ? "" : ", wanted " + b) + ")");

function makeCtx(deviceClass) {
  const canvases = [];
  function ctx2d(c) {
    const base = {
      canvas: c,
      getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; },
      createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; },
      measureText(t) { return { width: String(t).length * 8 }; },
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      createPattern() { return {}; },
    };
    return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return function () {}; }, set(t, k, v) { t[k] = v; return true; } });
  }
  const ctx = vm.createContext({
    console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, WeakRef,
    Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, Int16Array, Int8Array, Uint8ClampedArray,
    ArrayBuffer, Symbol, Error, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect, Promise,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, queueMicrotask,
    performance: { now: () => 1000 },
    navigator: { userAgent: "node", maxTouchPoints: deviceClass === "phone" ? 5 : 0 },
  });
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.requestAnimationFrame = () => {};
  ctx.location = { search: "" };
  ctx.document = {
    hidden: false, readyState: "complete", addEventListener() {},
    getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    body: { appendChild() {} }, head: { appendChild() {} },
    createElement(tag) {
      const c = { tagName: String(tag || "canvas").toUpperCase(), width: 300, height: 150, style: {}, isConnected: false,
        getContext() { return this._c || (this._c = ctx2d(this)); }, addEventListener() {}, toDataURL() { return ""; } };
      if (tag === "canvas") canvases.push(c);
      return c;
    },
  };
  const run = (f) => script(f).runInContext(ctx);
  run("src/vendor/three.r187.js");
  const T = ctx.THREE;
  const cmat = (c) => new T.MeshLambertMaterial({ color: c });
  ctx.CBZ = {
    CONFIG: {}, WORLD_SEED: 90210,
    deviceClass, isMobileDevice: deviceClass !== "desktop",
    colliders: [], platforms: [], losBlockers: [],
    game: { mode: "city", state: "playing" },
    mat: cmat, cmat, hash01: (x, z, s) => ((Math.sin(x * 12.9 + z * 78.2 + (s || 0)) * 43758.5) % 1 + 1) % 1,
    onUpdate() {}, onAlways() {}, addLandmass() {}, atStart() {},
    steps: (gen) => { const all = function () { const it = gen.apply(this, arguments); let q; do q = it.next(); while (!q.done); return q.value; }; all.steps = gen; return all; },
    renderer: { capabilities: { getMaxAnisotropy: () => 4 }, properties: new WeakMap() },
    terrainFogScale() {},
  };
  return { ctx, C: ctx.CBZ, T, run, canvases };
}

/* ---- 1. texfree.js: liveCanvas & texDispose -------------------------- */
console.log("-- 1. texfree.js liveCanvas, reuploadable, texDispose");
{
  const e = makeCtx("phone");
  e.run("src/core/texfree.js");
  const job = { name: "test-job" };
  let painted = 0;
  const live = e.C.liveCanvas(512, 256);
  live.paintWith(() => { painted++; });
  ok(e.C.texDisposable(live.tex, { shared: true, owner: job }), "liveCanvas is disposable without painting");
  eq(painted, 0, "texDisposable did NOT trigger liveCanvas paint()");
  e.C.texDispose(live.tex);
  eq(painted, 0, "texDispose released liveCanvas without painting");

  // Reusable small pictures lose the GPU copy but keep the source for the next upload.
  const cv = e.ctx.document.createElement("canvas");
  cv.width = 256; cv.height = 256;
  e.C._texOwner = job;
  const ownTex = new e.T.CanvasTexture(cv);
  e.C._texOwner = null;
  let disposals = 0;
  ownTex.addEventListener("dispose", () => disposals++);
  e.C.texDispose(ownTex);
  eq(disposals, 1, "texDispose signals the renderer to release the texture");
  eq(cv.width, 256, "cached canvas retains full width");
  eq(cv.height, 256, "cached canvas retains full height");
  ok(e.C.texDisposable(ownTex, { shared: true }), "cached picture can be uploaded again");

  // MAX_AREA=256*256 & MAX_DIM=512 on phone: caps 1024x1024 -> 256x256 while preserving 512x128 banners and _cbzKeepSize
  const big = e.ctx.document.createElement("canvas"); big.width = 1024; big.height = 1024;
  new e.T.CanvasTexture(big);
  eq(big.width, 256, "phone MAX_AREA caps 1024x1024 to 256");
  const banner = e.ctx.document.createElement("canvas"); banner.width = 512; banner.height = 128;
  new e.T.CanvasTexture(banner);
  eq(banner.width, 512, "phone preserves 512x128 banner width");
  eq(banner.height, 128, "phone preserves 512x128 banner height");
  const hero = e.ctx.document.createElement("canvas"); hero.width = 2048; hero.height = 1024; hero._cbzKeepSize = true;
  const ground = new e.T.CanvasTexture(hero);
  eq(hero.width, 2048, "_cbzKeepSize preserves hero texture width on phone");
  e.C.texDispose(ground, { own: true });
  eq(hero.width, 1, "explicitly owned large source releases its width");
  eq(hero.height, 1, "explicitly owned large source releases its height");
}

/* ---- 2. airport_fitout.js Signs() tight row packing + phone scaling --- */
console.log("-- 2. airport_fitout.js Signs() tight row packing");
for (const dev of ["phone", "desktop"]) {
  const e = makeCtx(dev);
  e.run("src/core/texfree.js");
  e.run("src/city/airport_kit.js");
  e.run("src/city/airport_fitout.js");
  const F = e.C.airfieldParts.fit;
  const signs = F.Signs();
  const buckets = {};
  const pen = F.Pen(buckets);
  signs.put(pen, "GATE A1", 0, 2, 0, 4, 0);
  signs.put(pen, "HQ OPS", 4, 2, 0, 4, 0);
  signs.put(pen, "ARMORY", 8, 2, 0, 4, 0);
  signs.put(pen, "BARRACKS", 12, 2, 0, 4, 0); // 4 items -> 2 rows x 2 cols
  const tex = signs.texture();
  eq(tex.image.width, dev === "phone" ? 512 : 1024, `${dev} Signs 4-cell width (${tex.image.width})`);
  eq(tex.image.height, dev === "phone" ? 64 : 128, `${dev} Signs 4-cell height uses 2 tight rows (${tex.image.height})`);
  let badUv = 0;
  for (const g of buckets.sign || []) {
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) {
      const u = uv.getX(k), v = uv.getY(k);
      if (!(u >= -1e-6 && u <= 1 + 1e-6 && v >= -1e-6 && v <= 1 + 1e-6)) badUv++;
    }
  }
  eq(badUv, 0, `${dev} Signs UVs stay within [0, 1] after tight-row repack`);
}

/* ---- 3. basekit.js phone paintGround <= 512 --------------------------- */
console.log("-- 3. basekit.js phone paintGround <= 512");
{
  const e = makeCtx("phone");
  e.run("src/core/texfree.js");
  e.run("src/world/basekit.js");
  const plan = e.C.basePlan({ seed: 1, hx: 220, hz: 190 });
  const cv = e.C.baseKit.paintGround(plan, 2048, {});
  ok(cv.width <= 512 && cv.height <= 512, `phone paintGround capped <= 512 (${cv.width}x${cv.height})`);
}

/* ---- 4. cityground.js phone SPLAT=512, TEX=256 ------------------------ */
console.log("-- 4. cityground.js phone SPLAT=512 & TEX=256");
{
  const e = makeCtx("phone");
  e.run("src/core/texfree.js");
  e.run("src/city/cityground.js");
  const st = e.C.cityGround.stats();
  eq(st.splat, 512, "phone cityGround SPLAT is 512");
  eq(st.detail, 256, "phone cityGround TEX is 256");
}

// Exercise the actual frame hook. A phone used to reset its age history at
// 15 fps because reaching 120 frames took longer than the sleep threshold.
for (const fps of [15, 60]) {
  const { ctx, C, T, run } = makeCtx("phone");
  let tick, ms = 0;
  C.onAlways = (order, fn) => { if (order === 999.97) tick = fn; };
  C.renderer.getContext = () => ({ isContextLost: () => false });
  C.renderer.info = { render: { frame: 0 } };
  C.camera = { position: { x: 0, z: 0 } };
  ctx.performance.now = () => ms;
  run("src/core/texfree.js");
  const props = C.renderer.properties;
  const pixels = new Uint8Array(1024 * 1024 * 4);
  const maps = Array.from({ length: 13 }, (_, i) => {
    const t = new T.DataTexture(i === 12 ? null : pixels, 1024, 1024);
    if (i === 11) t._cbzStay = true;
    props.set(t, { __webglInit: true, __cbzUsed: 0, __version: t.version });
    ctx.__cbzTexIn(t);
    t.addEventListener("dispose", () => props.delete(t));
    return t;
  });
  function play(seconds) {
    for (let i = 0; i < fps * seconds; i++) {
      ms += 1000 / fps;
      props.get(maps[10]).__cbzUsed = ++C.renderer.info.render.frame;
      tick(1 / fps);
    }
  }
  play(5);
  ms += 90000;
  play(5);
  eq(C.cardShelf.stats().out, 0, fps + " fps ignores a 90 second suspension");
  play(24);
  eq(C.cardShelf.stats().outMB, 8, fps + " fps reduces 40 MiB of idle textures to 32 MiB");
  ok(maps.slice(10).every(t => props.has(t)), "active, pinned and GPU-only maps survive");
  const returned = maps.find(t => !props.has(t));
  if (returned) {
    ctx.__cbzTexIn(returned);
    ctx.__cbzTexIn(returned);
    eq(C.cardShelf.stats().returnedMB, 4, "multiple uses count one return upload");
  }
}

console.log(fails ? `\n${fails} FAIL` : "\ntex-budget-check: all pass");
process.exit(fails ? 1 : 0);

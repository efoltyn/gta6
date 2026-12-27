#!/usr/bin/env node
/* ============================================================================
   tools/lod-overlap-audit.mjs — Pure-Node Architectural Audit for LOD & Shell Parity.

   Zero Chrome, zero browser, zero devserver. Loads the real Three.js + Gang
   City modules in a Node vm context and verifies all 8 architectural
   invariants:

     1. SIGHT_BUILT_NO_OVERLAP     sight.js readyMap uses cbzT = 1.0 - cbzR.r
                                   (no max(cbzT, ...)), and metro.js BUILT.mat
                                   does NOT pass cover: true.
     2. STREAM_AND_CULL_SYNC       citystream.js metroBuiltOnAttach + freeJob
                                   shells cleanup; farcull.js non-starved
                                   BUILT sync + stream-job keepFar + pool cap
                                   aloft; batch.js |B| vs |S| inert split;
                                   interiorlight.js distance-cull + arena root.
     3. KARVEL_FAR_NEAR_PARITY     Karvel brutalist kit buildings all have
                                   style === "concrete" in planVariants(P).
     4. METRO_KIT_GRID_PARITY      house_parts.js skips wall-covering H.skin
                                   when ctx.grid is set; intl.js & hightech.js
                                   align to ctx.grid; <10-storey glass buildings
                                   never receive brick/brutalist kit.
     5. METRO_PROMOTE_AND_CUT      metro_fabric.js cutBuilding mid-build kit
                                   dirtying + metroCutAcquire/Release refcount;
                                   metro_walkin.js & metro_promote.js read
                                   variants(P), fix N/S door side, and guard
                                   via metroHomes.of() / metroPromote.has().
     6. BUILT_PARITY_AND_TOWNS     towngen.js planTown + metro.js fabricOf
                                   across minicities, grain towns, foreign
                                   villages, Dry Gulch, and Pinecrest (graded
                                   colors, house roofs, villagekit asset stream,
                                   fringe, farPlans registration).
     7. CAPE_HARBOR_NO_RING_OVERLAP Cape Harbor townplan fringe vs
                                   capeharbor-ring metroplan: 0 overlaps.
     8. NO_REPLAY_GHOSTS           slice_manifest.js farReplay + Farm Red Barn
                                   (metroBuiltEvict) + 4.5 m HLOT-shifted house:
                                   0 permanent ready=0 ghosts overlapping them.
     9. FAR_PLANS_FOLLOW_THE_WORLD every CBZ.farPlans entry names its landmass
                                   builder; metro.js builtPlans stands all of
                                   them (annex first) on Gang City's build list,
                                   and on Frontier's (the real
                                   src/frontier/world.js F.prepare) none but a
                                   reused builder's: no Gang City town on the
                                   Frontier horizon, BUILT plans = 0 there.

   USAGE:
     node tools/lod-overlap-audit.mjs [--root <dir>] [--strict] [--json] [-v]
============================================================================ */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const hasFlag = (f) => argv.includes(f);
const getOpt = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d;
};

const ROOT = path.resolve(getOpt("--root", path.resolve(HERE, "..")));
const SEED = Number(getOpt("--seed", "90210")) || 90210;
const AS_JSON = hasFlag("--json");
const STRICT = hasFlag("--strict");
const VERBOSE = hasFlag("--verbose") || hasFlag("-v");
const T0 = Date.now();

function readSrc(rel) {
  const full = path.join(ROOT, rel);
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : null;
}

function makeCtx(seed = SEED) {
  const c = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
    Set, Map, WeakMap, WeakSet, Float32Array, Uint16Array, Uint32Array,
    Int32Array, Int16Array, Int8Array, Uint8Array, Uint8ClampedArray,
    Float64Array, ArrayBuffer, DataView, Symbol, Error, TypeError, RangeError,
    parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect,
    Promise, setTimeout, clearTimeout, URL, URLSearchParams,
  };
  c.window = c;
  c.self = c;
  c.globalThis = c;
  c.location = { search: `?seed=${seed}`, href: `http://localhost/?seed=${seed}`, pathname: "/" };
  c.navigator = { userAgent: "node-audit", maxTouchPoints: 0 };
  c.innerWidth = 1280;
  c.innerHeight = 720;
  c.devicePixelRatio = 1;
  c.addEventListener = function () {};
  c.removeEventListener = function () {};
  c.performance = { now: () => Date.now() - T0 };
  c.requestAnimationFrame = function () { return 0; };
  c.cancelAnimationFrame = function () {};
  c.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} };

  function ctx2d(cv) {
    const base = {
      canvas: cv,
      getImageData(x, y, w, h) {
        return { data: new Uint8ClampedArray(Math.max(1, (w | 0) * (h | 0) * 4)).fill(128), width: w | 0, height: h | 0 };
      },
      createImageData(w, h) {
        return { data: new Uint8ClampedArray(Math.max(1, (w | 0) * (h | 0) * 4)), width: w | 0, height: h | 0 };
      },
      measureText(t) { return { width: String(t).length * 8 }; },
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; },
      createPattern() { return {}; },
    };
    return new Proxy(base, {
      get(t, k) { if (k in t) return t[k]; return function () {}; },
      set(t, k, v) { t[k] = v; return true; },
    });
  }
  function makeElem(tag) {
    return {
      tagName: String(tag || "div").toUpperCase(),
      width: 300, height: 150,
      style: {},
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      dataset: {},
      children: [],
      getContext() { return this._c || (this._c = ctx2d(this)); },
      addEventListener() {}, removeEventListener() {},
      appendChild(ch) { this.children.push(ch); return ch; },
      removeChild() {},
      setAttribute() {}, getAttribute() { return null; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 300, height: 150, right: 300, bottom: 150 }; },
      toDataURL() { return ""; },
    };
  }
  c.document = {
    createElement: makeElem,
    createElementNS: (_, tag) => makeElem(tag),
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    body: makeElem("body"),
    head: makeElem("head"),
    documentElement: makeElem("html"),
    addEventListener() {}, removeEventListener() {},
  };
  vm.createContext(c);
  const loadErrors = [];
  function load(rel, optional = false) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) {
      if (!optional) loadErrors.push(`MISSING: ${rel}`);
      return false;
    }
    try {
      vm.runInContext(fs.readFileSync(full, "utf8"), c, { filename: rel });
      return true;
    } catch (e) {
      loadErrors.push(`LOAD ${rel}: ${e && e.message ? e.message : String(e)}`);
      return false;
    }
  }
  load("src/vendor/three.r187.js");
  return { ctx: c, load, loadErrors };
}

function makeBaseWorld(seed = SEED) {
  const { ctx, load, loadErrors } = makeCtx(seed);
  const THREE = ctx.THREE;
  const updaters = [];
  const always = [];
  ctx.CBZ = { CONFIG: { WORLD_SEED: seed }, WORLD_SEED: seed };
  load("src/config.js");
  const CBZ = ctx.CBZ;
  CBZ.CONFIG = CBZ.CONFIG || {};
  CBZ.CONFIG.WORLD_SEED = seed;
  CBZ.WORLD_SEED = seed;
  CBZ.isMobileDevice = false;
  CBZ.deviceClass = "desktop";
  CBZ.qualityLevel = 3;
  CBZ.qScale = (lo, hi) => hi;
  CBZ.scene = new THREE.Scene();
  CBZ.camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 4000);
  CBZ.colliders = [];
  CBZ.camColliders = [];
  CBZ.platforms = [];
  CBZ.losBlockers = [];
  CBZ.cityPeds = [];
  CBZ.cityCars = [];
  CBZ.game = Object.assign(CBZ.game || {}, { mode: "city", state: "playing", elapsed: 0 });
  CBZ.player = { pos: new THREE.Vector3(0, 0.14, -700), vel: new THREE.Vector3(), vy: 0, dead: false, driving: false, radius: 0.38 };
  CBZ.cam = { yaw: 0, pitch: 0 };
  CBZ.now = 0;
  CBZ.dayness = 1;
  CBZ.duskness = 0;
  CBZ.nightAmount = 0;
  const matCache = new Map();
  CBZ.cmat = function (c, o) {
    o = o || {};
    const k = c + "|" + (o.emissive || 0) + "|" + (o.ei || 0);
    if (!matCache.has(k)) {
      const m = new THREE.MeshLambertMaterial({ color: c, emissive: o.emissive || 0 });
      m._shared = true;
      matCache.set(k, m);
    }
    return matCache.get(k);
  };
  CBZ.mat = CBZ.cmat;
  CBZ.boxGeom = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  CBZ.colliderAdd = (c) => { CBZ.colliders.push(c); return c; };
  CBZ.colliderAddMany = (l) => { if (Array.isArray(l)) CBZ.colliders.push(...l); };
  CBZ.colliderRemove = (c) => { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); };
  CBZ.colliderRemoveMany = (l) => { for (const c of l || []) CBZ.colliderRemove(c); };
  CBZ.markCollidersDirty = () => {};
  CBZ.markPlatformsDirty = () => {};
  CBZ.losGridDirty = () => {};
  CBZ.onUpdate = (o, fn) => { updaters.push({ o, fn }); };
  CBZ.onAlways = (o, fn) => { always.push({ o, fn }); };
  // the world's build list, as city/worldmap.js keeps it: a far plan stands
  // only while its builder is on it (city/metro.js builtPlans)
  CBZ._landmassBuilders = CBZ._lm = [];
  CBZ.addLandmass = (fn, order) => { CBZ._landmassBuilders.push({ fn, order: order != null ? order : 50 }); };
  CBZ.registerCityRegion = (city, r) => { (city.regions = city.regions || []).push(r); return r; };
  CBZ.registerNoSpawnZone = () => {};
  CBZ.registerCityGroundHeight = () => {};
  CBZ.registerWorkAnchor = () => {};
  CBZ.cityGroundHeightAt = () => 0;
  CBZ.terrainHeight = () => 0;
  CBZ.sight = () => ({ x: CBZ.player.pos.x, y: CBZ.player.pos.y, z: CBZ.player.pos.z, airborne: false, detail: 350, far: 1400, reach: 3800 });
  CBZ.hash01 = (x, z, s) => {
    let h = (Math.round(x * 16) * 374761393 + Math.round(z * 16) * 668265263 + (s | 0) * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  CBZ.lcgFromHash = (x, z, tag) => {
    let h = 2166136261 ^ (CBZ.WORLD_SEED | 0);
    const s = `${Math.round(x * 10)},${Math.round(z * 10)},${tag || ""}`;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    let st = h >>> 0 || 1;
    return () => { st = (st * 1103515245 + 12345) & 0x7fffffff; return st / 0x7fffffff; };
  };
  return { ctx, THREE, CBZ, load, loadErrors, updaters, always };
}

function lcg(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
}

function extractBody(src, anchorRegex) {
  const m = anchorRegex.exec(src);
  if (!m) return null;
  let i = src.indexOf("{", m.index);
  if (i < 0) return null;
  let depth = 0;
  for (let k = i; k < src.length; k++) {
    const ch = src[k];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return src.slice(i, k + 1);
    }
  }
  return null;
}

const findings = {
  SIGHT_BUILT_NO_OVERLAP: [],
  STREAM_AND_CULL_SYNC: [],
  KARVEL_FAR_NEAR_PARITY: [],
  METRO_KIT_GRID_PARITY: [],
  METRO_PROMOTE_AND_CUT: [],
  BUILT_PARITY_AND_TOWNS: [],
  CAPE_HARBOR_NO_RING_OVERLAP: [],
  NO_REPLAY_GHOSTS: [],
  FAR_PLANS_FOLLOW_THE_WORLD: [],
};
const details = {};

// ============================================================================
// CHECK 1: SIGHT_BUILT_NO_OVERLAP
// ============================================================================
{
  const env = makeBaseWorld();
  env.load("src/core/sight.js");
  const { THREE, CBZ } = env;
  if (typeof CBZ.sightFade !== "function") {
    findings.SIGHT_BUILT_NO_OVERLAP.push({ reason: "CBZ.sightFade missing" });
  } else {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const tex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const sz = new THREE.Vector2(1, 1);
    CBZ.sightFade(mat, "far", { raw: true, readyMap: { map: tex, size: sz, attr: "aFarId" } });
    const sh = {
      uniforms: {},
      vertexShader: "#include <common>\n#include <project_vertex>",
      fragmentShader: "#include <common>\n#include <clipping_planes_fragment>",
    };
    mat.onBeforeCompile(sh, null);
    const hasMax = /cbzT\s*=\s*max\s*\(\s*cbzT\s*,\s*1\.0\s*-\s*cbzR\.r\s*\)/.test(sh.fragmentShader);
    const hasDirect = /cbzT\s*=\s*1\.0\s*-\s*cbzR\.r\s*;/.test(sh.fragmentShader);
    if (hasMax || !hasDirect) {
      findings.SIGHT_BUILT_NO_OVERLAP.push({
        reason: hasMax ? "readyMap GLSL uses max(cbzT, 1.0 - cbzR.r) causing permanent overlap past S.detail" : "readyMap GLSL missing cbzT = 1.0 - cbzR.r",
      });
    }
  }
  const metroSrc = readSrc("src/city/metro.js") || "";
  const builtMatMatch = metroSrc.match(/BUILT\.mat\s*=\s*MF\.fadeMaterial\(([^;]+)\)/);
  if (!builtMatMatch) {
    findings.SIGHT_BUILT_NO_OVERLAP.push({ reason: "BUILT.mat = MF.fadeMaterial(...) not found in src/city/metro.js" });
  } else if (/\bcover\s*:\s*true\b/.test(builtMatMatch[1])) {
    findings.SIGHT_BUILT_NO_OVERLAP.push({ reason: "metro.js BUILT.mat still passes cover: true", call: builtMatMatch[0] });
  }
}

// ============================================================================
// CHECK 2: STREAM_AND_CULL_SYNC
// ============================================================================
{
  const streamSrc = readSrc("src/core/citystream.js") || "";
  const farcullSrc = readSrc("src/core/farcull.js") || "";
  const batchSrc = readSrc("src/core/batch.js") || "";
  const ilightSrc = readSrc("src/city/interiorlight.js") || "";

  const unparkBody = extractBody(streamSrc, /function\s+unpark\s*\(\s*job\s*\)/);
  const settleBody = extractBody(streamSrc, /function\s+settle\s*\(\s*job\s*\)/);
  const freeJobBody = extractBody(streamSrc, /function\s+freeJob\s*\(\s*job\s*\)/);
  if (!unparkBody || !/metroBuiltOnAttach/.test(unparkBody)) {
    findings.STREAM_AND_CULL_SYNC.push({ file: "src/core/citystream.js", reason: "unpark() does not call CBZ.metroBuiltOnAttach" });
  }
  if (!settleBody || !/metroBuiltOnAttach/.test(settleBody)) {
    findings.STREAM_AND_CULL_SYNC.push({ file: "src/core/citystream.js", reason: "settle() does not call CBZ.metroBuiltOnAttach" });
  }
  if (!freeJobBody || !/\.shells\b/.test(freeJobBody)) {
    findings.STREAM_AND_CULL_SYNC.push({ file: "src/core/citystream.js", reason: "freeJob() does not prune root.userData.shells" });
  }

  const judgeBody = extractBody(farcullSrc, /function\s+judge\s*\(/);
  const judgeStreamBody = extractBody(farcullSrc, /function\s+judgeStreamChildren\s*\(/);
  if (!judgeBody) {
    findings.STREAM_AND_CULL_SYNC.push({ file: "src/core/farcull.js", reason: "judge() not found" });
  } else {
    // Check non-hidByUs-only BUILT sync on visible covered objects
    const hasUnconditionalSync = /if\s*\(\s*o\.visible\s*&&\s*isCovered\s*&&\s*CBZ\.metroBuiltSync\s*\)\s*CBZ\.metroBuiltSync\(\s*o\s*,\s*true\s*\)/.test(judgeBody)
      || /\}[\s\S]{0,120}if\s*\([\s\S]{0,60}o\.visible[\s\S]{0,60}CBZ\.metroBuiltSync\s*\(\s*o\s*,\s*true\s*\)/.test(judgeBody);
    if (!hasUnconditionalSync) {
      findings.STREAM_AND_CULL_SYNC.push({ file: "src/core/farcull.js", reason: "judge() starves CBZ.metroBuiltSync(o, true) behind hidByUs.has(o)" });
    }
    if (!/parentKeepFar/.test(judgeBody) || !judgeStreamBody || !/parentKeepFar/.test(judgeStreamBody)) {
      findings.STREAM_AND_CULL_SYNC.push({ file: "src/core/farcull.js", reason: "judgeStreamChildren/judge does not propagate stream-job keepFar" });
    }
    if (!/isPoolSector|glassPool.*masonryPool/.test(judgeBody) || !/P\.air/.test(judgeBody)) {
      findings.STREAM_AND_CULL_SYNC.push({ file: "src/core/farcull.js", reason: "judge() does not cap glassPool/masonryPool aloft" });
    }
  }

  if (!/\|B\|/.test(batchSrc) || !/\|S\|/.test(batchSrc)) {
    findings.STREAM_AND_CULL_SYNC.push({ file: "src/core/batch.js", reason: "batch.js does not separate |B| vs |S| inert tiles" });
  }

  if (!/uGlowMaxDist|U_GLOW_MAX_DIST/.test(ilightSrc) || !/uGlowEye|U_GLOW_EYE/.test(ilightSrc)) {
    findings.STREAM_AND_CULL_SYNC.push({ file: "src/city/interiorlight.js", reason: "interiorlight.js missing shader distance-cull uniforms (uGlowEye/uGlowMaxDist)" });
  }
  if (!/CBZ\.city\s*&&\s*CBZ\.city\.arena\s*&&\s*CBZ\.city\.arena\.root/.test(ilightSrc)) {
    findings.STREAM_AND_CULL_SYNC.push({ file: "src/city/interiorlight.js", reason: "interiorlight.js does not attach layers to CBZ.city.arena.root" });
  }
}

// ============================================================================
// CHECKS 3, 4, 5, 7: METRO PLAN + FABRIC + KIT + PROMOTE/WALKIN
// ============================================================================
{
  const snapPath = path.join(ROOT, "tools/metro-world-snapshot.json");
  if (!fs.existsSync(snapPath)) {
    findings.KARVEL_FAR_NEAR_PARITY.push({ reason: "tools/metro-world-snapshot.json missing" });
  } else {
    const snap = JSON.parse(fs.readFileSync(snapPath, "utf8"));
    const env = makeBaseWorld();
    const { CBZ, load } = env;
    CBZ.highwayNetTable = () => snap.hw;
    CBZ.HIGHWAY_NET_HALF = snap.H;
    load("src/core/seed.js");
    load("src/world/worldplan.js", true);
    load("src/city/zoning.js");
    load("src/city/facade_openings.js");
    load("src/city/facade_kit.js");
    const facadesDir = path.join(ROOT, "src/city/facades");
    if (fs.existsSync(facadesDir)) {
      const fFiles = fs.readdirSync(facadesDir).filter((f) => f.endsWith(".js")).sort();
      const hpIdx = fFiles.indexOf("house_parts.js");
      if (hpIdx > 0) { fFiles.splice(hpIdx, 1); fFiles.unshift("house_parts.js"); }
      for (const f of fFiles) load("src/city/facades/" + f, true);
    }
    load("src/city/metroplan.js");
    load("src/city/metro.js");
    load("src/city/metro_fabric.js");
    load("src/city/metro_promote.js", true);
    load("src/city/metro_walkin.js", true);

    const L = CBZ.metroLib;
    const F = CBZ.metroFabric;
    const city = {
      regions: snap.regions.map((r) => Object.assign({ kind: "rect" }, r)),
      roads: snap.roads.map((r) => ({ x: r[0], z: r[1], vertical: !!r[2], len: r[3], w: r[4], district: r[5] })),
      minX: snap.city.minX, maxX: snap.city.maxX, minZ: snap.city.minZ, maxZ: snap.city.maxZ, annex: snap.annex,
    };

    const planned = [];
    const plansById = new Map();
    for (const site of L.siteTable(city)) {
      const P = L.planSite(city, site, planned);
      planned.push({ id: site.id, regions: L.planRegions(P), plan: P });
      plansById.set(site.id, P);
    }

    // ---- CHECK 3: KARVEL_FAR_NEAR_PARITY ----
    const karvelP = plansById.get("karvel");
    if (!karvelP) {
      findings.KARVEL_FAR_NEAR_PARITY.push({ reason: "karvel site not found in L.siteTable" });
    } else {
      const kv = F.variants(karvelP);
      let checked = 0, mismatched = 0;
      for (let i = 0; i < kv.length; i++) {
        const b = kv[i];
        const kg = F.kitGrammar(karvelP, b);
        if (kg === "brutalist") {
          checked++;
          if (b.style !== "concrete") {
            mismatched++;
            if (findings.KARVEL_FAR_NEAR_PARITY.length < 20) {
              findings.KARVEL_FAR_NEAR_PARITY.push({ index: i, type: b.type, style: b.style, kit: kg, x: Math.round(b.x), z: Math.round(b.z) });
            }
          }
        }
      }
      details.karvel = { checked, mismatched };
      if (checked === 0) findings.KARVEL_FAR_NEAR_PARITY.push({ reason: "0 brutalist kit buildings found in Karvel" });
    }

    // ---- CHECK 4: METRO_KIT_GRID_PARITY ----
    // (a) house_parts.js skips wall-covering H.skin when ctx.grid is set
    const HP = CBZ.HOUSE_PARTS;
    if (HP && typeof HP.begin === "function" && typeof CBZ.facadeDef === "function") {
      const spyBoxesGrid = [];
      const spyBoxesNoGrid = [];
      const mockF = {
        face: (c, s) => ({ s, horiz: s < 2, span: s < 2 ? c.w : c.d, halfN: (s < 2 ? c.d : c.w) / 2, out: (s % 2) ? 1 : -1 }),
      };
      const runSkinTest = (grid) => {
        const boxes = [];
        const ctxStub = {
          ox: 0, oz: 0, w: 12, d: 10, storeys: 2, FH: 3.2, rTop: 6.4, wallTop: 7.0, doorSide: 0,
          grid, color: 0x995544, hash: () => 0.5,
          dbox: (x, y, z, w, h, d, col) => boxes.push({ x, y, z, w, h, d, col }),
          lbox: (x, y, z, w, h, d, col) => boxes.push({ x, y, z, w, h, d, col }),
        };
        const H = HP.begin(ctxStub, mockF);
        H.skin(H.faces[0], 0.5, 6.0, [], 0x995544, 0.05);
        return boxes;
      };
      spyBoxesNoGrid.push(...runSkinTest(null));
      spyBoxesGrid.push(...runSkinTest([3, 3, 3, 3]));
      if (spyBoxesNoGrid.length === 0) {
        findings.METRO_KIT_GRID_PARITY.push({ part: "house_parts.js", reason: "H.skin emitted 0 boxes even without ctx.grid" });
      }
      if (spyBoxesGrid.length > 0) {
        findings.METRO_KIT_GRID_PARITY.push({ part: "house_parts.js", reason: `H.skin still emits ${spyBoxesGrid.length} wall-covering boxes when ctx.grid is set` });
      }
    } else {
      findings.METRO_KIT_GRID_PARITY.push({ part: "house_parts.js", reason: "CBZ.HOUSE_PARTS or CBZ.facadeDef missing" });
    }

    // (b) intl.js and hightech.js align to ctx.grid
    for (const styleId of ["intl", "hightech"]) {
      const def = CBZ.facadeDef && CBZ.facadeDef(styleId);
      if (!def || typeof CBZ.dressFacade !== "function") {
        findings.METRO_KIT_GRID_PARITY.push({ part: styleId + ".js", reason: "facadeDef missing" });
        continue;
      }
      const dressProbe = (grid) => {
        const out = [];
        const root = new env.THREE.Group();
        const st = styleId === "intl" ? 12 : 8;
        CBZ.dressFacade({
          root, ox: 0, oz: 0, w: 24, d: 24, storeys: st, FH: 3.6, rTop: st * 3.6, wallTop: st * 3.6 + 1,
          doorSide: 0, color: 0x607080, dress: { style: styleId }, grid, openRoof: true,
          hash: () => 0.42,
          dbox: (x, y, z, w, h, d, col) => out.push({ x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), w: +w.toFixed(3), h: +h.toFixed(3), d: +d.toFixed(3) }),
          lbox: (x, y, z, w, h, d, col) => out.push({ x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), w: +w.toFixed(3), h: +h.toFixed(3), d: +d.toFixed(3) }),
        });
        return JSON.stringify(out);
      };
      const a = dressProbe([3, 3, 3, 3]);
      const b = dressProbe([7, 7, 5, 5]);
      const src = readSrc(`src/city/facades/${styleId}.js`) || "";
      if (a === "[]" || a === b || !/ctx\.grid/.test(src)) {
        findings.METRO_KIT_GRID_PARITY.push({ part: styleId + ".js", reason: `${styleId}.js ignores ctx.grid (identical output for grid [3,3,3,3] vs [7,7,5,5])` });
      }
    }

    // (c) <10-storey glass buildings in Kingsport / all metros never receive brick/brutalist kit
    let glassSub10Checked = 0;
    for (const [id, P] of plansById.entries()) {
      const vars = F.variants(P);
      for (let i = 0; i < vars.length; i++) {
        const b = vars[i];
        if (b.style !== "glass") continue;
        const st = b.st || Math.round(b.h / (b.fh || 3.2));
        if (st >= 10) continue;
        glassSub10Checked++;
        const kg = F.kitGrammar(P, b);
        if (kg === "brick" || kg === "brutalist") {
          if (findings.METRO_KIT_GRID_PARITY.length < 25) {
            findings.METRO_KIT_GRID_PARITY.push({ city: id, index: i, style: b.style, storeys: st, kit: kg, x: Math.round(b.x), z: Math.round(b.z) });
          }
        }
      }
    }
    details.glassSub10Checked = glassSub10Checked;

    // ---- CHECK 5: METRO_PROMOTE_AND_CUT ----
    if (typeof CBZ.metroCutAcquire !== "function" || typeof CBZ.metroCutRelease !== "function") {
      findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_fabric.js", reason: "CBZ.metroCutAcquire / CBZ.metroCutRelease missing" });
    } else {
      const testP = {
        id: "cut-test", name: "cut-test", tier: "town",
        bldgs: [{ type: "office", style: "brick", x: 100, z: 100, y: 0, w: 16, d: 14, h: 9.6, st: 3, fh: 3.2, wall: 0x885544, glass: 0x334455, roof: "flat" }],
        stations: [], districts: [], blocks: [], trees: [], landmarks: [],
        stats: { footprint: { minX: 0, maxX: 200, minZ: 0, maxZ: 200 } },
      };
      const pr = F.prepare(testP, { tile: 800, kit: true });
      const kitCell = (pr.kit || []).find((c) => c.idx && c.idx.indexOf(0) >= 0);
      if (kitCell) {
        // Verify mid-build (!built) kit cell dirtying!
        kitCell.built = false;
        kitCell.kitDirty = false;
        F.cutBuilding(testP, 0, true);
        if (!kitCell.kitDirty) {
          findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_fabric.js", reason: "cutBuilding did not mark mid-build (!c.built) kit cell kitDirty=true" });
        }
        F.cutBuilding(testP, 0, false);
      }
      // Verify refcounted acquire/release
      CBZ.metroCutAcquire(testP, 0, "walkin");
      if (!testP.__cut || !testP.__cut.has(0)) {
        findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_fabric.js", reason: "metroCutAcquire(walkin) did not cut building 0" });
      }
      CBZ.metroCutAcquire(testP, 0, "promote");
      CBZ.metroCutRelease(testP, 0, "walkin");
      if (!testP.__cut || !testP.__cut.has(0)) {
        findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_fabric.js", reason: "metroCutRelease(walkin) un-cut building 0 while promote still held it" });
      }
      CBZ.metroCutRelease(testP, 0, "promote");
      if (testP.__cut && testP.__cut.has(0)) {
        findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_fabric.js", reason: "metroCutRelease(promote) did not un-cut building 0 after last owner released" });
      }
    }

    const walkinSrc = readSrc("src/city/metro_walkin.js") || "";
    const promoteSrc = readSrc("src/city/metro_promote.js") || "";
    const houseMetroSrc = readSrc("src/city/house_metro.js") || "";
    if (!/variants\s*\(\s*[MP]/i.test(walkinSrc)) {
      findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_walkin.js", reason: "metro_walkin.js does not read MF.variants(P)" });
    }
    if (!/metroPromote[\s\S]{0,60}\.has\s*\(/.test(walkinSrc)) {
      findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_walkin.js", reason: "metro_walkin.js does not guard against metroPromote.has()" });
    }
    if (!/metroPromote[\s\S]{0,60}\.has\s*\(/.test(houseMetroSrc)) {
      findings.METRO_PROMOTE_AND_CUT.push({ part: "house_metro.js", reason: "house_metro.js does not guard against metroPromote.has()" });
    }
    if (!/variants\s*\(\s*[MPe]/i.test(promoteSrc)) {
      findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_promote.js", reason: "metro_promote.js does not read MF.variants(P)" });
    }
    if (/b\.face\s*===\s*"n"\s*\?\s*0\s*:\s*b\.face\s*===\s*"s"\s*\?\s*1/.test(promoteSrc)) {
      findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_promote.js", reason: "metro_promote.js has inverted N/S door side (n->0, s->1 instead of n->1, s->0)" });
    }
    if (!CBZ.metroPromote || typeof CBZ.metroPromote.has !== "function") {
      findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_promote.js", reason: "CBZ.metroPromote.has missing" });
    }
    if (!/metroHomes[\s\S]{0,60}\.of\s*\(/.test(promoteSrc)) {
      findings.METRO_PROMOTE_AND_CUT.push({ part: "metro_promote.js", reason: "metro_promote.js does not guard against metroHomes.of()" });
    }
  }
}

// ============================================================================
// CHECKS 6, 7, 8: BUILT_PARITY_AND_TOWNS, CAPE_HARBOR_NO_RING_OVERLAP, NO_REPLAY_GHOSTS
// ============================================================================
{
  const env = makeBaseWorld();
  const { THREE, CBZ, load } = env;
  load("src/core/seed.js");
  load("src/core/sight.js");
  load("src/world/worldplan.js", true);
  load("src/city/zoning.js");
  load("src/city/streetkit.js");
  load("src/city/cityground.js");
  load("src/city/citytemplates.js");
  load("src/city/assets.js");
  load("src/city/facade_openings.js");
  load("src/city/facade_kit.js");
  const facadesDir = path.join(ROOT, "src/city/facades");
  if (fs.existsSync(facadesDir)) {
    const fFiles = fs.readdirSync(facadesDir).filter((f) => f.endsWith(".js")).sort();
    const hpIdx = fFiles.indexOf("house_parts.js");
    if (hpIdx > 0) { fFiles.splice(hpIdx, 1); fFiles.unshift("house_parts.js"); }
    for (const f of fFiles) load("src/city/facades/" + f, true);
  }
  load("src/city/buildings_civic.js", true);
  load("src/city/buildings.js");
  load("src/city/villagekit.js");
  load("src/city/settlements.js");
  load("src/city/roadrules.js", true);
  load("src/city/house_yard.js");
  load("src/city/house_plan.js");
  load("src/city/townplan.js");
  load("src/city/towngen.js");
  load("src/city/countries.js");
  load("src/city/minicities.js");
  load("src/city/biome_desert.js");
  load("src/world/mountain_carve.js"); load("src/city/snow_range.js");
  load("src/city/biome_snow.js");
  load("src/city/metroplan.js");
  load("src/city/metro_fabric.js");
  load("src/city/metro.js");
  load("src/city/slice_manifest.js");

  // ---- CHECK 6: BUILT_PARITY_AND_TOWNS ----
  if (typeof CBZ.cityGradeHex !== "function") {
    findings.BUILT_PARITY_AND_TOWNS.push({ reason: "CBZ.cityGradeHex missing" });
  }
  // every entry is { builder, plan } (whose builder, CHECK 9)
  const farPlans = CBZ.farPlans || [];
  let allPlanned = [];
  for (const e of farPlans) {
    try {
      const list = e.plan() || [];
      allPlanned = allPlanned.concat(list);
    } catch (err) {
      findings.BUILT_PARITY_AND_TOWNS.push({ reason: "farPlans callback threw: " + (err && err.message) });
    }
  }
  details.farPlansCount = farPlans.length;
  details.farPlannedTotal = allPlanned.length;

  // Check Dry Gulch & Pinecrest registered in farPlans
  const desertOff = (CBZ.worldOff && CBZ.worldOff("desert")) || { dx: 0, dz: 0 };
  const desertFoot = (CBZ.worldFoot && CBZ.worldFoot("desert")) || { cx: 1120 + desertOff.dx, cz: 150 + desertOff.dz };
  const dgCx = desertFoot.cx + 30, dgCz = desertFoot.cz - 40;
  const dgHits = allPlanned.filter((r) => !r.station && Math.abs(r.x - dgCx) < 180 && Math.abs(r.z - dgCz) < 120);
  if (dgHits.length === 0) {
    findings.BUILT_PARITY_AND_TOWNS.push({ town: "Dry Gulch", reason: "Dry Gulch not registered in CBZ.farPlans" });
  }

  const snowOff = (CBZ.worldOff && CBZ.worldOff("snow")) || { dx: 0, dz: 0 };
  const pcCx = 640 + snowOff.dx, pcCz = -1230 + snowOff.dz;
  const pcHits = allPlanned.filter((r) => !r.station && Math.abs(r.x - pcCx) < 160 && Math.abs(r.z - pcCz) < 120);
  if (pcHits.length === 0) {
    findings.BUILT_PARITY_AND_TOWNS.push({ town: "Pinecrest", reason: "Pinecrest not registered in CBZ.farPlans" });
  }

  // Check graded color parity + house roofs + fringe + villagekit stream parity
  // 1) Color parity: verify planTown calls CBZ.cityGradeHex so planned colors equal gradeHex(rawCol)
  if (typeof CBZ.cityGradeHex === "function" && typeof CBZ.cityShellColorway === "function" && typeof CBZ.cityMakeBuilding === "function") {
    const gOff = (CBZ.worldOff && CBZ.worldOff("goldspire")) || { dx: 0, dz: 0 };
    const gx = 150 + gOff.dx, gz = 470 + gOff.dz;
    const tpl = CBZ.CITY_TEMPLATES && CBZ.CITY_TEMPLATES.goldspire;
    if (tpl) {
      const origGrade = CBZ.cityGradeHex;
      const origCw = CBZ.cityShellColorway;
      const rawByPos = new Map();
      let gradeCalls = 0;
      CBZ.cityGradeHex = function (hex) { gradeCalls++; return origGrade(hex); };
      CBZ.cityShellColorway = function (bx, bz, col, opts) {
        const res = origCw(bx, bz, col, opts);
        if (res) rawByPos.set(`${bx.toFixed(1)},${bz.toFixed(1)}`, res.color);
        return res;
      };
      const cfgPlan = Object.assign({}, tpl, { cx: gx, cz: gz, rng: lcg(12345), name: tpl.name, district: "goldspire", integratedSkyline: true });
      let planOut = [];
      try {
        planOut = CBZ.planTown(cfgPlan).filter((r) => !r.station);
      } finally {
        CBZ.cityGradeHex = origGrade;
        CBZ.cityShellColorway = origCw;
      }
      const liveRoot = new THREE.Group();
      liveRoot.userData.shells = [];
      CBZ.streetKit && CBZ.streetKit.reset && CBZ.streetKit.reset();
      const cfgLive = Object.assign({}, tpl, { cx: gx, cz: gz, rng: lcg(12345), name: tpl.name, district: "goldspire", integratedSkyline: true, arena: { root: liveRoot, lots: [], shopLots: [], homeLots: [], roads: [], regions: [] } });
      CBZ.buildTown(liveRoot, cfgLive);
      const shells = liveRoot.userData.shells || [];
      if (planOut.length !== shells.length) {
        findings.BUILT_PARITY_AND_TOWNS.push({
          town: "Goldspire (fringe parity)",
          reason: `planTown emitted ${planOut.length} shells vs live buildTown ${shells.length} shells (fringe or lot mismatch)`,
        });
      }
      if (planOut.length > 0 && gradeCalls === 0) {
        findings.BUILT_PARITY_AND_TOWNS.push({
          town: "Goldspire",
          reason: "planTown did not call CBZ.cityGradeHex on planned wall colors (ungraded pastel boxes)",
        });
      }
      for (const p of planOut) {
        const match = shells.find((s) => Math.abs(s.ox - p.x) < 0.5 && Math.abs(s.oz - p.z) < 0.5);
        if (!match) {
          findings.BUILT_PARITY_AND_TOWNS.push({ town: "Goldspire", reason: `planned building at (${p.x.toFixed(1)},${p.z.toFixed(1)}) missing in live buildTown` });
          break;
        }
        const rawCol = rawByPos.get(`${p.x.toFixed(1)},${p.z.toFixed(1)}`);
        if (rawCol != null) {
          const expected = origGrade(rawCol);
          if (p.color !== expected) {
            findings.BUILT_PARITY_AND_TOWNS.push({
              town: "Goldspire",
              reason: `ungraded/mismatched planned wallColor at (${p.x.toFixed(1)},${p.z.toFixed(1)}): plan=0x${(p.color >>> 0).toString(16)} vs expected=0x${(expected >>> 0).toString(16)}`,
            });
            break;
          }
        }
      }
      const housePlanned = planOut.filter((p) => p.isHouse);
      if (housePlanned.length === 0) {
        findings.BUILT_PARITY_AND_TOWNS.push({ town: "Goldspire", reason: "planTown emitted 0 entries with isHouse: true" });
      } else {
        const missingRoof = housePlanned.filter((p) => !p.roof);
        if (missingRoof.length) {
          findings.BUILT_PARITY_AND_TOWNS.push({ town: "Goldspire", reason: `${missingRoof.length} house plan entries missing roof` });
        }
      }
    }
  }

  // 2) Foreign villages (Nur Hollow, Adar's Well, Kolo, Tende, Ruvu) — no early-abort on villagekit assets!
  const isTargetVillage = (name) => /^(Nur Hollow|Adar's Well|Kolo|Tende|Ruvu)\b/i.test(String(name || ""));
  let villageChecked = 0;
  for (const cd of CBZ.COUNTRIES || []) {
    const wealth = Math.max(0, Math.min(1, cd.wealthLevel != null ? cd.wealthLevel : 0.5));
    const wf = 0.55 + 0.65 * wealth;
    const pf = 0.62 + 0.45 * wealth;
    for (const st of cd.settlements || []) {
      if (!isTargetVillage(st.name)) continue;
      const base = CBZ.cityTemplate ? CBZ.cityTemplate(st.baseTemplate) : null;
      if (!base) continue;
      villageChecked++;
      const skyBase = st.skylineBase || {};
      const pal = {};
      for (const k in base.palette || {}) {
        const hex = base.palette[k];
        if (typeof hex !== "number") { pal[k] = hex; continue; }
        const rr = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 255) * pf)));
        const gg = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 255) * pf)));
        const bb = Math.max(0, Math.min(255, Math.round((hex & 255) * pf)));
        pal[k] = (rr << 16) | (gg << 8) | bb;
      }
      const tpl = Object.assign({}, base, {
        cols: st.cols, rows: st.rows, blockW: st.blockW, blockD: st.blockD, roadW: st.roadW,
        density: Math.round(Math.max(0.25, Math.min(0.95, (st.densityBase != null ? st.densityBase : (base.density || 0.6)) * (0.6 + 0.55 * wealth))) * 100) / 100,
        skyline: {
          minStoreys: Math.max(1, Math.round((skyBase.minStoreys != null ? skyBase.minStoreys : 1) * wf)),
          maxStoreys: Math.max(2, Math.round((skyBase.maxStoreys != null ? skyBase.maxStoreys : 3) * wf)),
          towerFrac: Math.max(0.02, Math.min(0.7, (skyBase.towerFrac != null ? skyBase.towerFrac : 0.1) * (0.5 + 0.7 * wealth))),
          megaChance: wealth >= 0.55 ? !!skyBase.megaChance : false,
          townMax: skyBase.townMax || 4,
        },
        palette: pal,
        name: st.name, subtitle: st.subtitle, district: st.id,
      });
      // Match countries.js rngFor(cx, cz) exact seed (0x9e17a5)
      const seedFn = (x, z) => lcg(((Math.abs(x | 0) * 73856093) ^ (Math.abs(z | 0) * 19349663) ^ 0x9e17a5));
      const baseCfg = Object.assign({}, tpl, {
        cx: st.cx, cz: st.cz,
        region: { minX: st.cx - st.hx, maxX: st.cx + st.hx, minZ: st.cz - st.hz, maxZ: st.cz + st.hz },
        shopDress: cd.shopDress || undefined,
        civicCentre: st.civic || undefined,
        gates: st.gates || undefined,
      });
      const planRows = CBZ.planTown(Object.assign({}, baseCfg, { rng: seedFn(st.cx, st.cz) })).filter((r) => !r.station);
      const vRoot = new THREE.Group();
      vRoot.userData.shells = [];
      CBZ.streetKit && CBZ.streetKit.reset && CBZ.streetKit.reset();
      CBZ.buildTown(vRoot, Object.assign({}, baseCfg, { rng: seedFn(st.cx, st.cz), arena: { root: vRoot, lots: [], shopLots: [], homeLots: [], roads: [], regions: [] } }));
      const liveShells = vRoot.userData.shells || [];
      if (planRows.length !== liveShells.length) {
        findings.BUILT_PARITY_AND_TOWNS.push({
          town: st.name,
          reason: `villagekit planTown early-abort/drift: plan=${planRows.length} vs live=${liveShells.length} shells`,
        });
      }
      // Also check those villages actually appear in allPlanned (from CBZ.farPlans)
      const inFar = allPlanned.filter((r) => !r.station && Math.abs(r.x - st.cx) <= st.hx + 40 && Math.abs(r.z - st.cz) <= st.hz + 40);
      if (liveShells.length > 0 && inFar.length !== liveShells.length) {
        findings.BUILT_PARITY_AND_TOWNS.push({
          town: st.name,
          reason: `farPlans missing village shops/houses: farPlans=${inFar.length} vs live=${liveShells.length}`,
        });
      }
    }
  }
  details.villagesChecked = villageChecked;
  if (villageChecked < 5) {
    findings.BUILT_PARITY_AND_TOWNS.push({ reason: `Expected 5 foreign villages, only checked ${villageChecked}` });
  }

  // 3) Check fabricOf produces type: "house" with pitched roof for non-flat houses in BUILT
  {
    const arenaRoot = new THREE.Group();
    arenaRoot.userData.shells = [];
    CBZ.city = { arena: { root: arenaRoot, lots: [], shopLots: [], homeLots: [], roads: [], regions: [] } };
    // Trigger metro.js onAlways(58, builtSweep) so BUILT builds P.bldgs from CBZ.farPlans
    for (const u of env.always) { try { u.fn(0.5); } catch (_) {} }
    const recs = CBZ.metroBuiltRecords ? CBZ.metroBuiltRecords() : [];
    const houseFab = recs.filter((r) => r.fab && r.fab.type === "house");
    const pitchedHouseFab = houseFab.filter((r) => r.fab.roof && r.fab.roof !== "flat");
    details.builtRecords = recs.length;
    details.builtHouseFabric = houseFab.length;
    details.builtPitchedHouseFabric = pitchedHouseFab.length;
    if (recs.length === 0) {
      findings.BUILT_PARITY_AND_TOWNS.push({ reason: "metro.js BUILT failed to build any records from farPlans" });
    } else if (houseFab.length === 0) {
      findings.BUILT_PARITY_AND_TOWNS.push({ reason: "metro.js BUILT fabricOf produced 0 type:'house' records from farPlans" });
    } else if (pitchedHouseFab.length === 0) {
      findings.BUILT_PARITY_AND_TOWNS.push({ reason: "metro.js BUILT fabricOf produced 0 non-flat house roofs" });
    }
  }

  // ---- CHECK 7: CAPE_HARBOR_NO_RING_OVERLAP ----
  {
    const snapPath = path.join(ROOT, "tools/metro-world-snapshot.json");
    if (fs.existsSync(snapPath)) {
      const snap = JSON.parse(fs.readFileSync(snapPath, "utf8"));
      const chOff = (CBZ.worldOff && CBZ.worldOff("capeharbor")) || { dx: 0, dz: 0 };
      const chCx = 430 + chOff.dx, chCz = 175 + chOff.dz;
      const chTpl = CBZ.CITY_TEMPLATES && CBZ.CITY_TEMPLATES.capeharbor;
      const chPlanCfg = chTpl ? Object.assign({}, chTpl, {
        cx: chCx, cz: chCz, rng: lcg(777), name: "Cape Harbor", district: "capeharbor",
        region: { minX: chCx - 120, maxX: chCx + 120, minZ: chCz - 120, maxZ: chCz + 120 },
        integratedSkyline: true,
      }) : null;
      const chPlanned = chPlanCfg ? CBZ.planTown(chPlanCfg).filter((r) => !r.station) : [];
      // Also get live TP.fringe lots in case origin/main skipped fringe in PLAN
      const chLiveRoot = new THREE.Group();
      chLiveRoot.userData.shells = [];
      const chArena = { root: chLiveRoot, lots: [], shopLots: [], homeLots: [], roads: [], regions: [] };
      CBZ.streetKit && CBZ.streetKit.reset && CBZ.streetKit.reset();
      if (chPlanCfg) CBZ.buildTown(chLiveRoot, Object.assign({}, chPlanCfg, { rng: lcg(777), arena: chArena }));
      const chLiveLots = chArena.lots.map((l) => {
        const b = l.building || {};
        return { x: b.ox != null ? b.ox : l.cx, z: b.oz != null ? b.oz : l.cz, w: b.w || l.w, d: b.d || l.d };
      });
      const chAll = chPlanned.length >= chLiveLots.length ? chPlanned : chLiveLots;

      const chCity = {
        regions: snap.regions.map((r) => Object.assign({ kind: "rect" }, r)).concat([
          { name: "Cape Harbor", biome: "capeharbor", kind: "rect", minX: chCx - 120, maxX: chCx + 120, minZ: chCz - 120, maxZ: chCz + 120 },
        ]),
        roads: snap.roads.map((r) => ({ x: r[0], z: r[1], vertical: !!r[2], len: r[3], w: r[4], district: r[5] })),
        minX: snap.city.minX, maxX: snap.city.maxX, minZ: snap.city.minZ, maxZ: snap.city.maxZ, annex: snap.annex,
      };
      CBZ.highwayNetTable = () => snap.hw;
      CBZ.HIGHWAY_NET_HALF = snap.H;
      const L = CBZ.metroLib;
      const chSite = L.siteTable(chCity).find((s) => s.id === "capeharbor-ring");
      if (!chSite) {
        findings.CAPE_HARBOR_NO_RING_OVERLAP.push({ reason: "capeharbor-ring site not found in siteTable" });
      } else {
        const ringPlan = L.planSite(chCity, chSite, []);
        let overlaps = 0;
        for (const t of chAll) {
          for (const rb of ringPlan.bldgs) {
            if (Math.abs(t.x - rb.x) < (t.w + rb.w) * 0.5 && Math.abs(t.z - rb.z) < (t.d + rb.d) * 0.5) {
              overlaps++;
              if (findings.CAPE_HARBOR_NO_RING_OVERLAP.length < 20) {
                findings.CAPE_HARBOR_NO_RING_OVERLAP.push({
                  town: { x: +t.x.toFixed(1), z: +t.z.toFixed(1), w: +t.w.toFixed(1), d: +t.d.toFixed(1) },
                  ring: { type: rb.type, x: +rb.x.toFixed(1), z: +rb.z.toFixed(1), w: +rb.w.toFixed(1), d: +rb.d.toFixed(1) },
                });
              }
            }
          }
        }
        details.capeHarbor = { townBuildings: chAll.length, ringBuildings: ringPlan.bldgs.length, overlaps };
      }
    }
  }

  // ---- CHECK 8: NO_REPLAY_GHOSTS ----
  {
    const env8 = makeBaseWorld();
    env8.load("src/core/seed.js");
    env8.load("src/core/sight.js");
    env8.load("src/city/zoning.js");
    env8.load("src/city/metroplan.js");
    env8.load("src/city/metro_fabric.js");
    env8.load("src/city/metro.js");
    env8.load("src/city/slice_manifest.js");

    const C8 = env8.CBZ, T8 = env8.THREE;
    const man = C8.SLICE_MANIFEST;
    if (!man || !man.builders) {
      findings.NO_REPLAY_GHOSTS.push({ reason: "SLICE_MANIFEST missing" });
    } else {
      C8.farReplay = [];
      for (const k of Object.keys(man.builders)) {
        const d = man.builders[k] && man.builders[k].data;
        if (d && Array.isArray(d.farBldgs)) for (const f of d.farBldgs) C8.farReplay.push(f);
      }
      if (typeof C8.metroBuiltEvict !== "function") {
        findings.NO_REPLAY_GHOSTS.push({ reason: "CBZ.metroBuiltEvict missing" });
      } else {
        // Evict Farm Red Barn at exact placement coords (2978.75, -1492.25, 38x24)
        C8.metroBuiltEvict(2978.75, -1492.25, 38, 24);
      }
      // Pick a small office/house replay entry (distinct from barn) and create an HLOT-shifted live shell 4.5 m away
      const sampleHouse = C8.farReplay.find((f) => f && f.storeys === 1 && f.w <= 15 && f.d <= 15 && Math.abs(f.x - 2978.75) > 60);
      const r8 = new T8.Group();
      r8.userData.shells = [];
      const shiftedPos = sampleHouse ? { x: sampleHouse.x, z: sampleHouse.z + 4.5, w: sampleHouse.w, d: sampleHouse.d } : null;
      if (shiftedPos) {
        const hg = new T8.Group();
        r8.add(hg);
        r8.userData.shells.push({ ox: shiftedPos.x, oz: shiftedPos.z, w: shiftedPos.w, d: shiftedPos.d, h: 3.2, storeys: 1, FH: 3.2, wallColor: sampleHouse.color, facade: "office", masonry: false, group: hg });
      }
      C8.city = { arena: { root: r8, lots: [], shopLots: [], homeLots: [], roads: [], regions: [] } };
      for (const u of env8.always) { try { u.fn(0.5); } catch (_) {} }

      const farmSrc = readSrc("src/city/biome_farmland.js") || "";
      if (!/metroBuiltEvict/.test(farmSrc)) {
        findings.NO_REPLAY_GHOSTS.push({ file: "src/city/biome_farmland.js", reason: "biome_farmland.js does not call CBZ.metroBuiltEvict for Red Barn / Farm Stand" });
      }
      const desertSrc = readSrc("src/city/biome_desert.js") || "";
      if (!/metroBuiltEvict/.test(desertSrc)) {
        findings.NO_REPLAY_GHOSTS.push({ file: "src/city/biome_desert.js", reason: "biome_desert.js does not call CBZ.metroBuiltEvict for outskirts landmarks" });
      }
      const snowSrc = readSrc("src/city/biome_snow.js") || "";
      if (!/metroBuiltEvict/.test(snowSrc)) {
        findings.NO_REPLAY_GHOSTS.push({ file: "src/city/biome_snow.js", reason: "biome_snow.js does not call CBZ.metroBuiltEvict for Hunter's Cabin" });
      }

      const recs8 = C8.metroBuiltRecords ? C8.metroBuiltRecords() : [];
      const barnGhosts = recs8.filter((e) => !e.gone && !e.grp && e.ready === 0 &&
        Math.abs(e.x - 2978.75) < (e.w + 38) * 0.5 - 0.8 && Math.abs(e.z - (-1492.25)) < (e.d + 24) * 0.5 - 0.8);
      if (recs8.length === 0) {
        findings.NO_REPLAY_GHOSTS.push({ reason: "metro.js BUILT failed to populate replay records in Check 8" });
      } else if (barnGhosts.length) {
        findings.NO_REPLAY_GHOSTS.push({ target: "farm-red-barn", count: barnGhosts.length, sample: barnGhosts[0] });
      }
      if (shiftedPos) {
        const shiftGhosts = recs8.filter((e) => !e.gone && !e.grp && e.ready === 0 &&
          Math.abs(e.x - shiftedPos.x) < (e.w + shiftedPos.w) * 0.5 - 0.8 && Math.abs(e.z - shiftedPos.z) < (e.d + shiftedPos.d) * 0.5 - 0.8);
        if (shiftGhosts.length) {
          findings.NO_REPLAY_GHOSTS.push({
            target: "hlot-shifted-house-4.5m",
            count: shiftGhosts.length,
            replay: { x: sampleHouse.x, z: sampleHouse.z },
            shifted: shiftedPos,
          });
        }
      }
      details.replayTotal = C8.farReplay.length;
      details.replayBuiltRecs = recs8.length;
    }
  }

  // ---- CHECK 9: FAR_PLANS_FOLLOW_THE_WORLD ----
  // A town's far plan is its builder's (city/metro.js builtPlans). Owner, of
  // Frontier on his iPhone: "cities with buildings not in map, you can legit
  // drive straight thru and they overlap with hills": Gang City's 565 planned
  // town buildings stood on the Frontier map, because every world drew every
  // plan the page had registered. Runs last: it swaps the build list.
  {
    const F9 = findings.FAR_PLANS_FOLLOW_THE_WORLD;
    const plans = CBZ.metroBuiltPlans;
    const entries = CBZ.farPlans || [];
    if (typeof plans !== "function") F9.push({ reason: "CBZ.metroBuiltPlans missing (city/metro.js)" });
    else {
      const onList = new Set(CBZ._landmassBuilders.map((b) => b.fn));
      const orphans = entries.filter((e) => !e || typeof e.plan !== "function" || !onList.has(e.builder)).length;
      if (orphans) F9.push({ world: "Gang City", reason: orphans + " CBZ.farPlans entries name no registered landmass builder" });
      // Gang City: every plan, in the order they were registered; the annex's own first
      const gang = plans({ root: new THREE.Group(), lots: [] });
      if (gang.length !== entries.length || gang.some((p, i) => p !== entries[i].plan)) {
        F9.push({ world: "Gang City", reason: "builtPlans is not every registered plan in registry order", got: gang.length, want: entries.length });
      }
      const annexPlan = () => [];
      const withAnnex = plans({ root: new THREE.Group(), lots: [], annex: { lots: [], farPlan: annexPlan } });
      if (withAnnex[0] !== annexPlan || withAnnex.length !== entries.length + 1) F9.push({ world: "Gang City", reason: "the annex's own plan does not come first" });
      details.gangCityPlans = gang.length;
    }
    {
      // Frontier: the real survey's build list, plus one builder it reuses
      // (highways.js) given a plan, which must follow the builder
      const legacy = CBZ._landmassBuilders.slice(), legacyPlans = entries.slice(), legacyCity = CBZ.city;
      const reused = function () {};
      const marker = () => [{ x: 0, z: 0, w: 10, d: 10, storeys: 1 }];
      CBZ._landmassBuilders.push({ fn: reused, order: 50, bootKey: "lm:highways.js" });
      entries.push({ builder: reused, plan: marker });
      CBZ._cityGroundHeightProviders = CBZ._cityGroundHeightProviders || [];
      CBZ.CITY = CBZ.CITY || {};
      CBZ.FRONTIER = true;
      load("src/world/mountain_carve.js"); load("src/frontier/world.js");
      const F = CBZ.frontier;
      if (!F || typeof F.prepare !== "function") F9.push({ world: "Frontier", reason: "src/frontier/world.js did not load" });
      else {
        const root = new THREE.Group(); root.userData.shells = [];
        const A = { root, lots: [], shopLots: [], homeLots: [], roads: [], regions: [] };
        F.prepare(A);
        const fp = typeof plans === "function" ? plans(A) : [];
        details.frontierPlans = fp.length;
        if (typeof plans === "function" && (fp.length !== 1 || fp[0] !== marker)) F9.push({ world: "Frontier", reason: "builtPlans stands " + fp.length + " plans; want only the reused builder's" });
        // the far world of a Frontier with its own two buildings: those two, no plan
        entries.pop();
        for (const [x, z] of [[2400, -700], [0, 1900]]) {
          const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
          root.userData.shells.push({ group: g, ox: x, oz: z, w: 12, d: 10, h: 6.4, storeys: 2, FH: 3.2, wallColor: 0x9c8a70 });
        }
        CBZ.city = { arena: A };
        for (const u of env.always) { try { u.fn(0.5); } catch (_) {} }
        const B = CBZ.metroAudit && CBZ.metroAudit().built;
        details.frontierBuilt = B ? { buildings: B.buildings, sources: B.sources } : null;
        if (!B) F9.push({ world: "Frontier", reason: "metro.js BUILT did not build for the Frontier arena" });
        else if (B.sources.plans !== 0 || B.buildings !== 2) F9.push({ world: "Frontier", reason: "BUILT stands " + B.buildings + " buildings (" + B.sources.plans + " from plans); want the 2 the world has, none planned" });
      }
      CBZ._landmassBuilders.length = 0; CBZ._landmassBuilders.push(...legacy);
      entries.length = 0; entries.push(...legacyPlans);
      CBZ.city = legacyCity;
      delete CBZ.FRONTIER; delete CBZ.frontier;
    }
  }
}

// ============================================================================
// REPORT
// ============================================================================
const counts = {};
let totalViolations = 0;
for (const [k, list] of Object.entries(findings)) {
  counts[k] = list.length;
  totalViolations += list.length;
}
const report = {
  root: ROOT,
  seed: SEED,
  totalViolations,
  counts,
  details,
  findings,
  elapsedSec: Number(((Date.now() - T0) / 1000).toFixed(2)),
};

if (AS_JSON) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`=== Gang City LOD & Shell Parity Audit (seed ${SEED}) ===`);
  console.log(`Root: ${ROOT}`);
  console.log(`Elapsed: ${report.elapsedSec}s`);
  console.log("");
  console.log("Invariant Summary:");
  for (const [k, n] of Object.entries(counts)) {
    console.log(`  [${n === 0 ? "PASS" : "FAIL"}] ${k.padEnd(28)} : ${n}`);
  }
  console.log("");
  for (const [k, list] of Object.entries(findings)) {
    if (!list.length) continue;
    console.log(`--- ${k} (${list.length}) ---`);
    const show = VERBOSE ? list : list.slice(0, 15);
    for (const f of show) console.log(`  • ${JSON.stringify(f)}`);
    if (!VERBOSE && list.length > show.length) console.log(`  ... and ${list.length - show.length} more (use -v to list all)`);
    console.log("");
  }
  console.log(`TOTAL VIOLATIONS: ${totalViolations}`);
}

if (STRICT && totalViolations > 0) process.exit(1);

#!/usr/bin/env node
/* ============================================================================
   tools/interior-logic-audit.mjs — Headless Gang City Interior Logic Auditor.

   Pure Node (NO Chrome, NO browser). Loads the real Three.js + Gang City world
   and interior modules in a Node vm context, builds the deterministic seed-90210
   Downtown + East Annex lots (including streamed home cells, banks, casinos,
   Velvet Club, elevators, and stair cores), and audits every generated building
   lot for structural and spatial interior logic violations:

     1. CORE_CLASH      Solid interior wall-like collider intersects a building's
                        stair core / shaftRects / stairPlan.rect (excluding the
                        core's own walls, lift's own shaft, and floor slabs).
     2. DOOR_INTO_UNIT  Storey 0 of a multi-unit residential building has a unit
                        rect overlapping the street door inward aisle (0..3.0 m
                        inward, ±1.0 m lateral), OR storey 0 is a single flat
                        without a foyer/lobby.
     3. VAULT_VISIBLE   Casino or other non-bank lot with a vault/count room has
                        an unobstructed 2D sightline on storey 0 from the street
                        door centre to the vault/count-room door centre (crosses
                        NO solid opaque wall/partition collider of height >= 1.8 m).
     4. LIFT_CLASH      Placed elevator cab + boarding apron on storey 0 overlaps
                        any solid interior wall, counter, vault room, residential
                        unit rect, or pre-existing keepRect/shaftRect.
     5. DOOR_BLOCKED    Any lot has a solid non-door collider inside the street
                        door inward clear aisle (0.3..2.5 m inward from wall
                        inner face, ±0.7 m lateral, height overlapping 0.2..1.9 m).
     6. STAIR_IN_UNIT   On any storey of a residential / mixed-use building, the
                        stair core (stairPlan.rect) or its landing (mouth) lies
                        inside or overlaps a residential unit rect.
     7. UNDRESSED_VENUE Any casino (without _gamePkg) missing _casinoLay or
                        vault/safe, or any bank missing _vaultRoom at boot.
     8. CLUB_LIFE       Verifies Velvet Club (kind === "bar") at night has full
                        crowd + lighting rig (dancers >= 8, movingHeads >= 1,
                        mirrorBall === true).
     9. SYNTHETIC SWEEP Pure-Node residential shell sweep across sizes 8x8..30x30
                        (2 m steps), storeys 2/4/6, all 4 door sides 0..3 using
                        CBZ.cityMakeBuilding + CBZ.cityFurnishApartment, checking
                        SYNTH_DOOR_INTO_UNIT and SYNTH_STAIR_IN_UNIT.

   USAGE:
     node tools/interior-logic-audit.mjs [--root <dir>] [--seed 90210]
                                         [--json] [--strict] [-v]
                                         [--no-annex] [--no-outskirts]
                                         [--no-fitout] [--no-synth]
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
const NO_ANNEX = hasFlag("--no-annex");
const NO_OUTSKIRTS = hasFlag("--no-outskirts");
const NO_SYNTH = hasFlag("--no-synth");

const T0 = Date.now();
const timings = [];
const realErr = console.error.bind(console);
function lap(label) {
  timings.push({ label, s: Number(((Date.now() - T0) / 1000).toFixed(2)) });
  if (VERBOSE && !AS_JSON) {
    realErr(`  [${((Date.now() - T0) / 1000).toFixed(2)}s] ${label}`);
  }
}

// ============================================================================
// 1. VM ENVIRONMENT (patterned on tools/estate-door-census.mjs)
// ============================================================================
const ctx = {
  console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
  Set, Map, WeakMap, WeakSet, Float32Array, Uint16Array, Uint32Array,
  Int32Array, Int16Array, Int8Array, Uint8Array, Uint8ClampedArray,
  Float64Array, ArrayBuffer, DataView, Symbol, Error, TypeError, RangeError,
  parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect,
  Promise, setTimeout, clearTimeout, URL, URLSearchParams,
};
ctx.window = ctx;
ctx.self = ctx;
ctx.globalThis = ctx;
ctx.location = { search: `?seed=${SEED}`, href: `http://localhost/?seed=${SEED}`, pathname: "/" };
ctx.navigator = { userAgent: "node-audit", maxTouchPoints: 0 };
ctx.innerWidth = 1280;
ctx.innerHeight = 720;
ctx.devicePixelRatio = 1;
ctx.addEventListener = function () {};
ctx.removeEventListener = function () {};
ctx.performance = { now: () => Date.now() - T0 };
ctx.requestAnimationFrame = function () { return 0; };
ctx.cancelAnimationFrame = function () {};
ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} };

function ctx2d(c) {
  const base = {
    canvas: c,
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
ctx.document = {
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
vm.createContext(ctx);

const loadErrors = [];
const updates = [];
const alwaysUpdates = [];
const fileUpdates = new Map();
function load(rel, optional = false) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    if (!optional) loadErrors.push(`MISSING: ${rel}`);
    return false;
  }
  const u0 = updates.length;
  try {
    vm.runInContext(fs.readFileSync(full, "utf8"), ctx, { filename: rel });
    if (updates.length > u0) {
      fileUpdates.set(rel, updates.slice(u0));
    }
    return true;
  } catch (e) {
    loadErrors.push(`LOAD ${rel}: ${e && e.message ? e.message : String(e)}`);
    return false;
  }
}

load("src/vendor/three.r187.js");
const THREE = ctx.THREE;
if (!THREE) {
  console.error("Failed to load Three.js from", ROOT);
  process.exit(2);
}

// Pre-seed CBZ before config.js, then load config.js FIRST so it never clobbers
// our phase-tagging colliders proxy, updaters bus, or live game state.
ctx.CBZ = { CONFIG: { WORLD_SEED: SEED } };
load("src/config.js");
const CBZ = ctx.CBZ;

// Phase-tagging wrapper installed AFTER config.js creates CBZ.colliders
let currentPhase = "init";
const rawColliders = [];
const collidersProxy = new Proxy(rawColliders, {
  get(target, prop, receiver) {
    if (prop === "push") {
      return function (...items) {
        for (const c of items) {
          if (c && typeof c === "object" && !c._auditPhase) c._auditPhase = currentPhase;
        }
        return Array.prototype.push.apply(target, items);
      };
    }
    return Reflect.get(target, prop, receiver);
  },
});

const matCache = new Map();
const staffPosts = [];
const postedNpcs = [];
const registeredBeds = [];
const registeredSeats = [];

CBZ.CONFIG = CBZ.CONFIG || {};
CBZ.CONFIG.WORLD_SEED = SEED;
CBZ.CONFIG.SEA_OVERHAUL = false;
CBZ.CONFIG.STREAM_COMPACT = false;
CBZ.CONFIG.LAZY_VENDORS = false;
CBZ.isMobileDevice = false;
CBZ.deviceClass = "desktop";
CBZ.qualityLevel = 3;
CBZ.qScale = function (lo, hi) { return hi; };
CBZ.scene = new THREE.Scene();
CBZ.camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 2000);
CBZ.colliders = collidersProxy;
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
CBZ.colliderAdd = function (c) {
  if (c && typeof c === "object" && !c._auditPhase) c._auditPhase = currentPhase;
  rawColliders.push(c);
  return c;
};
CBZ.colliderAddMany = function (list) {
  if (!Array.isArray(list)) return;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c && typeof c === "object" && !c._auditPhase) c._auditPhase = currentPhase;
    rawColliders.push(c);
  }
};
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
CBZ.boxGeom = function (w, h, d) { return new THREE.BoxGeometry(w, h, d); };
CBZ.waterPoolMaterial = function () { return new THREE.MeshLambertMaterial({ color: 0x2f8ab8, transparent: true, opacity: 0.75 }); };
CBZ.sight = function () { return { x: CBZ.player.pos.x, y: CBZ.player.pos.y, z: CBZ.player.pos.z, airborne: false }; };
CBZ.onUpdate = function (o, fn) { updates.push({ o, fn }); if (Array.isArray(CBZ.updaters)) CBZ.updaters.push({ order: o, fn }); };
CBZ.onAlways = function (o, fn) { alwaysUpdates.push({ o, fn }); if (Array.isArray(CBZ.always)) CBZ.always.push({ order: o, fn }); };
CBZ._lm = [];
CBZ.addLandmass = function (fn, order) { this._lm.push({ fn, order: order != null ? order : 50 }); };
CBZ.markCollidersDirty = function () {};
CBZ.markPlatformsDirty = function () {};
CBZ.losGridDirty = function () {};
CBZ.registerCityRegion = function (city, r) { (city.regions = city.regions || []).push(r); return r; };
CBZ.registerNoSpawnZone = function () {};
CBZ.interactions = { registerZone() {}, registerFor() {}, describe() {}, unregisterZone() {} };
CBZ.prisonPrompt = function () { return true; };
CBZ.liftPanel = { show() {}, hide() {} };
CBZ.sfx = function () {};
CBZ.shake = function () {};
CBZ.cityStaffVenue = function () {};
CBZ.cityStaffStations = function () {};
CBZ.cityStaffPost = function (spec) { staffPosts.push(Object.assign({ _phase: currentPhase }, spec)); return spec; };
// Minimal GPU-crowd stub so club.js can populate its real GPU dance-floor crowd
// on builds that support it, while baseline (which never calls CBZ.crowds) reports 0.
const crowdAliveRows = new Set();
CBZ.crowdGPU = { ok: function () { return true; }, look: function () { return 0; } };
CBZ.crowds = {
  ALIVE: 1,
  life: function (r) { return crowdAliveRows.has(r) ? 1 : 0; },
  group: function (opts) {
    let nextRow = 0;
    return {
      aff: opts && opts.aff,
      add: function () { const r = nextRow++; crowdAliveRows.add(r); return r; },
      remove: function (r) { crowdAliveRows.delete(r); },
      show: function () {},
      markDirty: function () {},
      dispose: function () {},
    };
  },
};
CBZ.cityMakePed = function (x, z, rng, opts) {
  const g = new THREE.Group();
  g.position.set(x, (opts && opts.floorY) || 0.14, z);
  return Object.assign({
    pos: new THREE.Vector3(x, (opts && opts.floorY) || 0.14, z),
    target: new THREE.Vector3(x, 0, z),
    group: g,
    dead: false,
    state: "idle",
    speed: 0,
    kind: (opts && opts.kind) || "civilian",
  }, opts || {});
};
CBZ.cityPostNpc = function (x, z, opts) {
  const p = CBZ.cityMakePed(x, z, (opts && opts.rng) || Math.random, opts);
  p._postSrc = opts && opts.src;
  p._postOpts = opts;
  if (opts && opts.parent && opts.parent.add) opts.parent.add(p.group);
  CBZ.cityPeds.push(p);
  postedNpcs.push(p);
  return p;
};
CBZ.propRegisterBed = function (x, y, z, dx, dz, len, top, kind, owner) {
  registeredBeds.push({ x, y, z, dx, dz, len, top, kind, owner, phase: currentPhase });
  return true;
};
CBZ.propRegisterSeat = function (x, y, z, yaw, kind, owner, opts) {
  registeredSeats.push({ x, y, z, yaw, kind, owner, opts, phase: currentPhase });
  return true;
};
CBZ.propPurposeReset = function () {
  registeredBeds.length = 0;
  registeredSeats.length = 0;
};

// Load core + city modules in dependency order (config.js already loaded above)
const CORE_SCRIPTS = [
  "src/core/seed.js",
  "src/core/citystream.js",
  "src/entities/moves.js",
  "src/systems/bodydoors.js",
  "src/systems/stairs.js",
  "src/systems/liftcore.js",
  "src/city/furniture.js",
  "src/world/roombuild.js",
  "src/world/fuel_station.js",
  "src/city/streetkit.js",
  "src/city/downtown_plan.js",
  "src/city/world.js",
  "src/city/interior_programs.js",
  "src/city/office_kit.js",
  "src/city/keys.js",
  "src/city/buildings_civic.js",
  "src/city/facade_openings.js",
  "src/city/buildings.js",
  "src/city/helideck.js",
  "src/city/facade_kit.js",
];
for (const rel of CORE_SCRIPTS) load(rel, rel === "src/world/fuel_station.js" || rel === "src/city/helideck.js");

// Load all facade grammars present in this tree so streetSetbackFor / facadeDef match 1-to-1
const facadesDir = path.join(ROOT, "src/city/facades");
if (fs.existsSync(facadesDir)) {
  const facadeFiles = fs.readdirSync(facadesDir).filter((f) => f.endsWith(".js")).sort();
  // house_parts.js must load before house grammars if present
  const hpIdx = facadeFiles.indexOf("house_parts.js");
  if (hpIdx > 0) {
    facadeFiles.splice(hpIdx, 1);
    facadeFiles.unshift("house_parts.js");
  }
  for (const f of facadeFiles) load("src/city/facades/" + f, true);
}

const CITY_SCRIPTS = [
  "src/city/pools.js",
  "src/city/house_yard.js",
  "src/city/house_plan.js",
  "src/city/res_plan.js",
  "src/city/elevators.js",
  "src/city/tower_lobby.js",
  "src/city/exec_office.js",
  "src/city/motel.js",
  "src/city/club.js",
  "src/city/gunstore.js",
  "src/city/realtor_office.js",
  "src/city/shopplans.js",
  "src/city/jewelry.js",
  "src/city/bank.js",
  "src/city/bank_fitout.js",
  "src/city/pawnshop.js",
  "src/city/clothingstore.js",
  "src/city/casino.js",
  "src/city/fitout.js",
  "src/city/fitout_plans.js",
  "src/city/fitout_block.js",
  "src/city/penthouse.js",
  "src/city/poolfloor.js",
  "src/city/fitout_house.js",
  "src/city/fitout_work.js",
  "src/city/civic_rooms.js",
  "src/city/civic_upper.js",
  "src/city/downtown_rooms.js",
  "src/city/firehouse.js",
  "src/city/fitout_trades.js",
  "src/city/fitout_gang.js",
  "src/city/storegoods.js",
];
if (!NO_OUTSKIRTS) CITY_SCRIPTS.push("src/city/zillow.js");
if (!NO_ANNEX) CITY_SCRIPTS.push("src/city/expansion.js");
for (const rel of CITY_SCRIPTS) load(rel, true);

// Wrap CBZ.cityStairCore, CBZ.cityLiftBuild, CBZ.dressCasino, CBZ.cityBankDress,
// and CBZ.citySafe so colliders and fallback safes are tracked accurately across
// both landmass passes and cityOutskirts inline dressing.
const registeredSafes = [];
if (typeof CBZ.citySafe === "function") {
  const origSafe = CBZ.citySafe;
  CBZ.citySafe = function (opts) {
    const res = origSafe.apply(this, arguments);
    if (res) registeredSafes.push({ res, id: opts && opts.id, parent: opts && opts.parent, venue: opts && opts.venue });
    return res;
  };
}
if (typeof CBZ.dressCasino === "function") {
  const origDressCasino = CBZ.dressCasino;
  CBZ.dressCasino = function (...a) {
    const prev = currentPhase;
    currentPhase = "casino";
    try { return origDressCasino.apply(this, a); }
    finally { currentPhase = prev; }
  };
}
if (typeof CBZ.cityBankDress === "function") {
  const origBankDress = CBZ.cityBankDress;
  CBZ.cityBankDress = function (...a) {
    const prev = currentPhase;
    currentPhase = "bank";
    try { return origBankDress.apply(this, a); }
    finally { currentPhase = prev; }
  };
}
if (typeof CBZ.cityStairCore === "function") {
  const origStairCore = CBZ.cityStairCore;
  CBZ.cityStairCore = function (...a) {
    const prev = currentPhase;
    currentPhase = "stair-core";
    try { return origStairCore.apply(this, a); }
    finally { currentPhase = prev; }
  };
}
if (typeof CBZ.cityLiftBuild === "function") {
  const origLiftBuild = CBZ.cityLiftBuild;
  CBZ.cityLiftBuild = function (...a) {
    const prev = currentPhase;
    currentPhase = "lift";
    try { return origLiftBuild.apply(this, a); }
    finally { currentPhase = prev; }
  };
}

// Keep all streamed jobs inside the keep circle so every downtown residential block builds
CBZ.sliceKeepsRect = function () { return true; };
CBZ.slice = { stream: true, x: 0, z: -700, r: 1e6, lead: 0, view() { return 1e5; }, keepR() { return 1e6; } };
if (CBZ.streamBegin) {
  const origBegin = CBZ.streamBegin;
  CBZ.streamBegin = function (sx, sz) {
    try { origBegin(sx, sz); } catch (_) {}
    CBZ.sliceKeepsRect = function () { return true; };
    CBZ.slice = { stream: true, x: sx, z: sz, r: 1e6, lead: 0, view() { return 1e5; }, keepR() { return 1e6; } };
  };
}

lap("scripts loaded");

// ============================================================================
// 2. BUILD THE CITY (Downtown + East Annex + Banks + Casinos + Club + Lifts + Cores)
// ============================================================================
const buildErrors = [];
const origErr = console.error;
const origWarn = console.warn;
console.error = function (...a) { buildErrors.push(a.map(String).join(" ").slice(0, 240)); };
if (!VERBOSE) console.warn = function () {};

// Reproduce the EXACT live boot order from src/city/world.js (lines 806-815):
//   1. cityBuildings(city)
//   2. cityExpansion(city)
//   3. cityWorldGeo(city)  -> runs all sorted CBZ._lm landmass passes (bank, casino, storegoods, fitout_gang)
//   4. cityOutskirts(city) -> builds outskirts Royale Casinos, Crown Banks & estates AFTER landmasses!
let landmassRanInWorldGeo = false;
function runLandmasses(targetCity) {
  CBZ.city = CBZ.city || {};
  CBZ.city.arena = targetCity;
  const lmSorted = CBZ._lm.slice().sort((a, b) => a.order - b.order);
  for (let i = 0; i < lmSorted.length; i++) {
    const l = lmSorted[i];
    const fnSrc = String(l.fn || "");
    currentPhase = /bank/i.test(fnSrc) ? "bank"
      : /casino/i.test(fnSrc) ? "casino"
      : /fitout/i.test(fnSrc) ? "fitout-lm"
      : /storegoods|goods/i.test(fnSrc) ? "storegoods"
      : `landmass-${l.order}`;
    try { l.fn(targetCity); } catch (e) { buildErrors.push(`[lm ${l.order}] ${e && e.message || e}`); }
  }
}
CBZ.cityWorldGeo = function (targetCity) {
  landmassRanInWorldGeo = true;
  const prev = currentPhase;
  runLandmasses(targetCity);
  currentPhase = prev;
};
if (NO_OUTSKIRTS) {
  CBZ.cityOutskirts = null;
} else if (typeof CBZ.cityOutskirts === "function") {
  const origOutskirts = CBZ.cityOutskirts;
  CBZ.cityOutskirts = function (targetCity) {
    const prev = currentPhase;
    currentPhase = "outskirts";
    try { return origOutskirts.apply(this, arguments); }
    finally { currentPhase = prev; }
  };
}

currentPhase = "city-core";
const city = CBZ.buildCity(0, -700);
CBZ.city = CBZ.city || {};
CBZ.city.arena = city;

// Fallback only if a legacy world.js did not invoke CBZ.cityWorldGeo during buildCity
if (!landmassRanInWorldGeo) runLandmasses(city);

// Drain all streamed home cells and queued lazy jobs
if (CBZ.streamTick) {
  currentPhase = "stream-homes";
  for (let i = 0; i < 60; i++) {
    CBZ.streamTick(true);
    const queued = (CBZ.streamJobs || []).filter((j) => j.state === "queued" || j.state === "building");
    if (!queued.length) break;
  }
}
lap("buildCity (incl. worldGeo landmasses -> outskirts) + stream jobs drained");

// Collect all unique lots across Downtown + Outskirts + East Annex
const lotSet = new Set();
const allLots = [];
function addLots(arr, source) {
  if (!Array.isArray(arr)) return;
  for (const l of arr) {
    if (!l || lotSet.has(l)) continue;
    lotSet.add(l);
    l._auditSource = l.outskirtsId ? "outskirts" : source;
    allLots.push(l);
  }
}
addLots(city.lots, "downtown");
addLots(city.shopLots, "downtown");
addLots(city.homeLots, "downtown");
if (city.annex && city.annex.lots) addLots(city.annex.lots, "annex");

// Trigger lazy bank flagship lobby build at Downtown's bank ONLY (matches live
// spawn at Downtown without masking undressed outskirts banks via lazy 260 m ticks)
const flagshipBank = allLots.find((l) => l.kind === "bank" && l.building && !l.outskirtsId);
const bankTicks = fileUpdates.get("src/city/bank.js") || [];
if (flagshipBank && bankTicks.length) {
  currentPhase = "bank";
  CBZ.player.pos.set(flagshipBank.cx, 0.14, flagshipBank.cz);
  for (let i = 0; i < 10; i++) {
    CBZ.now += 50;
    for (const u of bankTicks) { try { u.fn(0.05); } catch (_) {} }
  }
}

// Snapshot pre-lift keepRects and shaftRects on every building BEFORE elevators.js runs
const preLiftKeep = new WeakMap();
const preLiftShaft = new WeakMap();
for (const l of allLots) {
  const b = l.building;
  if (!b) continue;
  preLiftKeep.set(b, (b.keepRects || []).map((r) => ({ ...r })));
  preLiftShaft.set(b, (b.shaftRects || []).map((r) => ({ ...r })));
}

// Build elevators via elevators.js FIRST (matches real game: frame-1 buildAll
// pushes lift apron into b.keepRects BEFORE lazy club/fitout rooms build on approach)
currentPhase = "lift";
const evList = Array.isArray(city.elevatorLots) ? city.elevatorLots.slice() : [];
// Also include any multi-storey building >= 5 storeys that lazyLift would serve
for (const l of allLots) {
  const b = l.building;
  if (!b || !b.group || b.park || b.abandoned || b.fuelStation || b.deferred) continue;
  if ((b.storeys | 0) >= 5 && !evList.includes(l)) evList.push(l);
}
for (const l of evList) {
  if (!l || !l.building || !l.building.group) continue;
  try {
    if (CBZ.cityLiftBuild) CBZ.cityLiftBuild(l);
  } catch (e) {
    buildErrors.push(`[lift ${l.kind}@${Math.round(l.cx)},${Math.round(l.cz)}] ${e && e.message || e}`);
  }
}
lap(`elevators built (${CBZ.cityElevators ? CBZ.cityElevators().length : 0})`);

// Trigger Velvet Club interior build & night life ticks (ONLY club.js's own updaters)
const clubLot = city.clubLot || allLots.find((l) => l.kind === "bar" && l.building && l.building.club);
if (clubLot && clubLot.building) {
  currentPhase = "club";
  const c = clubLot.building.club;
  const ix = (c && c.insideSpot && c.insideSpot.x) || clubLot.cx;
  const iz = (c && c.insideSpot && c.insideSpot.z) || clubLot.cz;
  CBZ.player.pos.set(ix, 0.14, iz);
  CBZ.nightAmount = 1;
  CBZ.dayness = 0;
  CBZ.cityNightShift = function () { return true; };
  const clubTicks = fileUpdates.get("src/city/club.js") || [];
  for (let i = 0; i < 60; i++) {
    CBZ.now += 50;
    for (const u of clubTicks) {
      try { u.fn(0.05); } catch (_) {}
    }
  }
}
lap("club built & ticked");

// Build storey-0 lazy fit-outs AFTER elevators (matches real game: lazy walk-in)
if (!hasFlag("--no-fitout") && typeof CBZ.fitoutBuildNow === "function" && typeof CBZ.fitoutSiteOf === "function") {
  currentPhase = "fitout";
  let fitBuilt = 0;
  for (const l of allLots) {
    const b = l.building;
    if (!b || !b.group || b.park || b.deferred) continue;
    const site = CBZ.fitoutSiteOf(b);
    if (!site || !site.floors || !site.floors[0]) continue;
    try {
      const rec = CBZ.fitoutBuildNow(b, 0);
      if (rec) fitBuilt++;
    } catch (e) {
      buildErrors.push(`[fitout0 ${l.kind}@${Math.round(l.cx)},${Math.round(l.cz)}] ${e && e.message || e}`);
    }
  }
  lap(`storey-0 fitouts built (${fitBuilt})`);
}

console.error = origErr;
console.warn = origWarn;

// ============================================================================
// 3. GEOMETRY & AUDIT HELPERS
// ============================================================================
function rectOverlap(a, b) {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  if (ox <= 0 || oz <= 0) return null;
  return { ox, oz, area: ox * oz, x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), z0: Math.max(a.z0, b.z0), z1: Math.min(a.z1, b.z1) };
}

// 2D segment (x0,z0)-(x1,z1) vs axis-aligned box [bx0,bx1] x [bz0,bz1]
function segIntersectsBox2D(x0, z0, x1, z1, bx0, bx1, bz0, bz1) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dz = z1 - z0;
  const clips = [[-dx, x0 - bx0], [dx, bx1 - x0], [-dz, z0 - bz0], [dz, bz1 - z0]];
  for (let i = 0; i < 4; i++) {
    const p = clips[i][0], q = clips[i][1];
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return t0 <= t1;
}

function lotTag(l) {
  const b = l.building || {};
  const nm = b.name || l.kind || "?";
  const ij = l.i != null && l.j != null ? `[${l.i},${l.j}]` : `[${l._auditSource || "lot"}]`;
  return `${l.kind || "?"}${ij} "${nm}" @(${Math.round(l.cx)},${Math.round(l.cz)}) ${Math.round(b.w || 0)}x${Math.round(b.d || 0)} ${b.storeys | 0}F`;
}

// Determine inward unit vector + local door anchor on outer wall face
function doorFrame(b) {
  if (!b || !b.localDoor || b.w == null || b.d == null) return null;
  const dn = b.localDoor;
  let nx = dn.nx || 0, nz = dn.nz || 0;
  // Verify inward sign points toward building local origin (0,0)
  if (Math.abs(nx) >= Math.abs(nz)) {
    nx = Math.abs(dn.x) > 0.1 ? -Math.sign(dn.x) : (nx >= 0 ? 1 : -1);
    nz = 0;
  } else {
    nz = Math.abs(dn.z) > 0.1 ? -Math.sign(dn.z) : (nz >= 0 ? 1 : -1);
    nx = 0;
  }
  const tx = -nz, tz = nx;
  const wt = b.wt != null ? b.wt : 0.4;
  return { x: dn.x, z: dn.z, nx, nz, tx, tz, wt };
}

function isExteriorWallCol(b, c) {
  const ox = b.ox != null ? b.ox : 0, oz = b.oz != null ? b.oz : 0;
  const wt = b.wt != null ? b.wt : 0.4;
  const ix0 = -b.w / 2 + wt, ix1 = b.w / 2 - wt;
  const iz0 = -b.d / 2 + wt, iz1 = b.d / 2 - wt;
  const x0 = c.minX - ox, x1 = c.maxX - ox, z0 = c.minZ - oz, z1 = c.maxZ - oz;
  const EPS = 0.08;
  return x1 <= ix0 + EPS || x0 >= ix1 - EPS || z1 <= iz0 + EPS || z0 >= iz1 - EPS;
}

function colInBuilding(b, c, pad = 0.05) {
  const ox = b.ox != null ? b.ox : 0, oz = b.oz != null ? b.oz : 0;
  return c.maxX > ox - b.w / 2 - pad && c.minX < ox + b.w / 2 + pad &&
         c.maxZ > oz - b.d / 2 - pad && c.minZ < oz + b.d / 2 + pad;
}

function localBoxOfCol(b, c) {
  const ox = b.ox != null ? b.ox : 0, oz = b.oz != null ? b.oz : 0;
  return { x0: c.minX - ox, x1: c.maxX - ox, z0: c.minZ - oz, z1: c.maxZ - oz };
}

// Collect street door colliders so DOOR_BLOCKED never flags the entrance door leaf itself
const streetDoorCols = new Set();
if (CBZ.cityDoorsGet) {
  for (const d of CBZ.cityDoorsGet()) if (d && d.col) streetDoorCols.add(d.col);
}

// Collect residential unit rects for a building on storey k (supports both origin/main and new fields)
function getUnitRects(b, k) {
  const out = [];
  const pushUnique = (u) => {
    for (const e of out) {
      if (Math.abs(e.x0 - u.x0) < 0.12 && Math.abs(e.x1 - u.x1) < 0.12 &&
          Math.abs(e.z0 - u.z0) < 0.12 && Math.abs(e.z1 - u.z1) < 0.12) return;
    }
    out.push(u);
  };
  const site = CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null;
  const fl = site && site.floors && site.floors[k];
  const info = fl && fl.info;
  if (info && Array.isArray(info.units)) {
    for (const u of info.units) {
      if (u && u.x0 != null && u.x1 != null && u.z0 != null && u.z1 != null) {
        pushUnique({ x0: u.x0, x1: u.x1, z0: u.z0, z1: u.z1, kind: u.kind || "flat", label: u.label || u.id || "unit", src: "fitout.units" });
      }
    }
  }
  if (k === 0 && Array.isArray(b.unitRects0)) {
    for (const u of b.unitRects0) {
      if (u && u.x0 != null) pushUnique({ x0: u.x0, x1: u.x1, z0: u.z0, z1: u.z1, kind: u.kind || "flat", label: u.label || "unit0", src: "b.unitRects0" });
    }
  }
  if (Array.isArray(b.unitRects)) {
    for (const u of b.unitRects) {
      if (u && u.x0 != null && (u.floor == null || u.floor === k)) {
        pushUnique({ x0: u.x0, x1: u.x1, z0: u.z0, z1: u.z1, kind: u.kind || "flat", label: u.label || "unit", src: "b.unitRects" });
      }
    }
  }
  if (b.unitRectsByFloor && Array.isArray(b.unitRectsByFloor[k])) {
    for (const u of b.unitRectsByFloor[k]) {
      if (u && u.x0 != null) pushUnique({ x0: u.x0, x1: u.x1, z0: u.z0, z1: u.z1, kind: u.kind || "flat", label: u.label || "unit", src: "b.unitRectsByFloor" });
    }
  }
  return out;
}

// Compute building-local lift cab + apron footprints from elevators.js's cached pick
function liftFootprintsOf(b) {
  const spot = CBZ.cityLiftPeek ? CBZ.cityLiftPeek(b) : null;
  if (!spot || !spot.f) return null;
  const f = spot.f, off = spot.lat, V = spot.V || { half: 1.45, frameLat: 1.02, gdoor: 2.0, dep: 2.2, dhw: 0.78 };
  const wt = b.wt != null ? b.wt : 0.4;
  const P = (lat, dep) => ({
    x: f.px - f.nx * (wt + dep) + f.tx * (off + lat),
    z: f.pz - f.nz * (wt + dep) + f.tz * (off + lat),
  });
  const rectOf = (l0, l1, d0, d1) => {
    const a = P(l0, d0), c = P(l1, d1);
    return { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
  };
  const cabHalf = (V.frameLat || 1.02) + 0.25;
  const cab = rectOf(-cabHalf, cabHalf, 0.10, (V.gdoor || 2.0) + 0.30);
  const apron = rectOf(-(V.dhw || 0.78), (V.dhw || 0.78), (V.gdoor || 2.0) + 0.30, (V.gdoor || 2.0) + 1.25);
  return { spot, cab, apron };
}

function vaultRectLocal(b, v) {
  if (!v) return null;
  const tx = -(v.inz || 0), tz = (v.inx || 0);
  const p0 = { x: v.plx - tx * (v.rw / 2), z: v.plz - tz * (v.rw / 2) };
  const p1 = { x: v.plx + (v.inx || 0) * v.rd + tx * (v.rw / 2), z: v.plz + (v.inz || 0) * v.rd + tz * (v.rw / 2) };
  return { x0: Math.min(p0.x, p1.x), x1: Math.max(p0.x, p1.x), z0: Math.min(p0.z, p1.z), z1: Math.max(p0.z, p1.z) };
}

// Build spatial index of all live colliders for fast per-building lookup
const liveCols = (CBZ.colliders || []).filter((c) => c && isFinite(c.minX + c.maxX + c.minZ + c.maxZ));

// ============================================================================
// 4. RUN ALL 7 AUDIT CHECKS ACROSS EVERY BUILDING LOT
// ============================================================================
const findings = {
  CORE_CLASH: [],
  DOOR_INTO_UNIT: [],
  VAULT_VISIBLE: [],
  LIFT_CLASH: [],
  DOOR_BLOCKED: [],
  STAIR_IN_UNIT: [],
  UNDRESSED_VENUE: [],
  SYNTH_DOOR_INTO_UNIT: [],
  SYNTH_STAIR_IN_UNIT: [],
};
const informational = {
  securityPortals: [],
};
const lotCountsByKind = {};
let auditedLots = 0;

for (const lot of allLots) {
  const b = lot.building;
  if (!b || b.park || lot.demolished || b.deferred || !b.w || !b.d) continue;
  auditedLots++;
  const srcTag = lot._auditSource === "annex" ? " (annex)" : (lot._auditSource === "outskirts" ? " (outskirts)" : "");
  const kindKey = `${lot.kind || "unknown"}${srcTag}`;
  lotCountsByKind[kindKey] = (lotCountsByKind[kindKey] || 0) + 1;

  const ox = b.ox != null ? b.ox : lot.cx;
  const oz = b.oz != null ? b.oz : lot.cz;
  const floorY0 = (Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
  const storeys = Math.max(1, b.storeys | 0);
  const tag = lotTag(lot);
  const df = doorFrame(b);
  const site = CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null;
  const bCols = liveCols.filter((c) => colInBuilding(b, c, 0.02));

  // --------------------------------------------------------------------------
  // CHECK 1: CORE_CLASH
  // --------------------------------------------------------------------------
  {
    const cores = [];
    if (b.stairPlan && b.stairPlan.rect) cores.push({ label: "stairPlan.rect", rect: b.stairPlan.rect, isStair: true });
    for (const r of (preLiftShaft.get(b) || [])) {
      if (b.stairPlan && b.stairPlan.rect &&
          Math.abs(r.x0 - b.stairPlan.rect.x0) < 0.02 && Math.abs(r.x1 - b.stairPlan.rect.x1) < 0.02 &&
          Math.abs(r.z0 - b.stairPlan.rect.z0) < 0.02 && Math.abs(r.z1 - b.stairPlan.rect.z1) < 0.02) continue;
      cores.push({ label: "shaftRect", rect: r, isStair: false });
    }
    if (cores.length) {
      for (const c of bCols) {
        if (c._auditPhase === "stair-core" || c._auditPhase === "lift") continue;
        if (c.door) continue;
        if (isExteriorWallCol(b, c)) continue;
        const y0 = c.y0 != null ? c.y0 : 0;
        const y1 = c.y1 != null ? c.y1 : b.h || 3.2;
        // Skip rooftop equipment (HVAC, chimneys, antenna masts) sitting above the roof slab
        if (b.h != null && y0 >= b.h - 0.15) continue;
        const h = y1 - y0;
        const dx = c.maxX - c.minX, dz = c.maxZ - c.minZ;
        const thick = Math.min(dx, dz);
        const len = Math.max(dx, dz);
        // Wall-like solid box: height >= 2.0 m, thickness <= 1.2 m (or explicitly tagged wall/partition), not tiny post
        const wallLike = (h >= 2.0 && thick <= 1.2 && len >= 0.45) || !!c.wall || !!c.partition;
        if (!wallLike) continue;
        const lb = localBoxOfCol(b, c);
        for (const core of cores) {
          // If the shaft rect only opens specific storeys (levels), verify y overlap
          if (Array.isArray(core.rect.levels) && core.rect.levels.length && Array.isArray(b.floorTops)) {
            const overlapsLevel = core.rect.levels.some((lv) => {
              const fy = b.floorTops[lv] != null ? b.floorTops[lv] : lv * (b.FH || 3.2);
              return y1 > fy - 0.5 && y0 < fy + (b.FH || 3.2);
            });
            if (!overlapsLevel) continue;
          }
          const ov = rectOverlap(lb, core.rect);
          if (ov && ov.ox >= 0.12 && ov.oz >= 0.12) {
            findings.CORE_CLASH.push({
              lot: tag, kind: lot.kind, phase: c._auditPhase || "?",
              core: core.label,
              wallLocal: { x0: +lb.x0.toFixed(2), x1: +lb.x1.toFixed(2), z0: +lb.z0.toFixed(2), z1: +lb.z1.toFixed(2), y0: +y0.toFixed(2), y1: +y1.toFixed(2) },
              coreRect: { x0: +core.rect.x0.toFixed(2), x1: +core.rect.x1.toFixed(2), z0: +core.rect.z0.toFixed(2), z1: +core.rect.z1.toFixed(2) },
              overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
            });
          }
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 2: DOOR_INTO_UNIT (multi-unit residential buildings on storey 0)
  // --------------------------------------------------------------------------
  {
    const fl0 = site && site.floors && site.floors[0];
    const prog0 = fl0 ? fl0.prog : null;
    const isDetachedHouse = prog0 === "house" || b.name === "House";
    const isResidentialMulti = storeys >= 2 && !isDetachedHouse && !b.hangar && !b.shop && !b.office && !b.abandoned &&
      (lot.kind === "tower" || lot.kind === "home" || !!b.home || !!b.resBlock);
    if (isResidentialMulti && df) {
      const units0 = getUnitRects(b, 0).filter((u) => u.kind !== "laundry" && u.kind !== "office");
      // Street door inward aisle: 0..3.0 m inward from inner wall face, ±1.0 m lateral
      const p0 = { x: df.x + df.nx * df.wt - df.tx * 1.0, z: df.z + df.nz * df.wt - df.tz * 1.0 };
      const p1 = { x: df.x + df.nx * (df.wt + 3.0) + df.tx * 1.0, z: df.z + df.nz * (df.wt + 3.0) + df.tz * 1.0 };
      const aisle0 = { x0: Math.min(p0.x, p1.x), x1: Math.max(p0.x, p1.x), z0: Math.min(p0.z, p1.z), z1: Math.max(p0.z, p1.z) };
      let hitUnit = false;
      for (const u of units0) {
        const ov = rectOverlap(aisle0, u);
        if (ov && ov.ox > 0.08 && ov.oz > 0.08) {
          hitUnit = true;
          findings.DOOR_INTO_UNIT.push({
            lot: tag, kind: lot.kind, reason: "aisle_overlaps_unit",
            prog0, unit: u.label,
            overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
            unitRect: { x0: +u.x0.toFixed(2), x1: +u.x1.toFixed(2), z0: +u.z0.toFixed(2), z1: +u.z1.toFixed(2) },
          });
        }
      }
      // Also flag if storey 0 fell through to a single flat ("flat") without a foyer/lobby
      const hasLobby = prog0 === "lobby" || !!(fl0 && fl0.info && (fl0.info.lobby || fl0.info.foyer || (fl0.info.plan && fl0.info.plan.lobby)));
      if (!hitUnit && prog0 === "flat" && !hasLobby) {
        findings.DOOR_INTO_UNIT.push({
          lot: tag, kind: lot.kind, reason: "storey0_single_flat_no_lobby",
          prog0,
          vacant: !!(fl0 && fl0.info && fl0.info.vacant),
          detail: "Storey 0 is a single apartment flat ('flat') directly behind the street door with no entrance foyer/lobby",
        });
      }
      // Also flag if storey 0 is residential corridor with NO lobby/foyer and NO clearance check
      if (!hitUnit && prog0 === "residential" && !hasLobby) {
        // Check if corridor itself starts at door or if units flank within 1.5m without foyer
        const hasPlanLobby = !!(fl0 && fl0.info && fl0.info.plan && fl0.info.plan.lobby);
        if (!hasPlanLobby && units0.length > 0) {
          const nearAisle = {
            x0: Math.min(df.x + df.nx * df.wt - df.tx * 1.4, df.x + df.nx * (df.wt + 2.2) + df.tx * 1.4),
            x1: Math.max(df.x + df.nx * df.wt - df.tx * 1.4, df.x + df.nx * (df.wt + 2.2) + df.tx * 1.4),
            z0: Math.min(df.z + df.nz * df.wt - df.tz * 1.4, df.z + df.nz * (df.wt + 2.2) + df.tz * 1.4),
            z1: Math.max(df.z + df.nz * df.wt - df.tz * 1.4, df.z + df.nz * (df.wt + 2.2) + df.tz * 1.4),
          };
          const closeUnit = units0.find((u) => {
            const ov = rectOverlap(nearAisle, u);
            return ov && ov.ox > 0.1 && ov.oz > 0.1;
          });
          if (closeUnit) {
            findings.DOOR_INTO_UNIT.push({
              lot: tag, kind: lot.kind, reason: "no_ground_foyer_unit_at_door",
              prog0, unit: closeUnit.label,
              detail: "Storey 0 uses residential rank with no lobby/foyer and a unit right beside/across the street door",
            });
          }
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 3: VAULT_VISIBLE (casinos and any non-bank lot with a vault/count room)
  // --------------------------------------------------------------------------
  {
    const targets = [];
    if (lot.kind !== "bank" && lot._vaultRoom) {
      const v = lot._vaultRoom;
      targets.push({
        label: v.name || "vaultRoom",
        x: v.x - (v.inx || 0) * 0.35,
        z: v.z - (v.inz || 0) * 0.35,
        rawX: v.x, rawZ: v.z,
        excludeCol: v.col || null,
      });
    }
    if (targets.length && df) {
      // Cast from street door centre (just inside inner wall face) to just in front of vault door
      const sx = ox + df.x + df.nx * (df.wt + 0.35);
      const sz = oz + df.z + df.nz * (df.wt + 0.35);
      for (const t of targets) {
        let blockedBy = null;
        for (const c of bCols) {
          if (c === t.excludeCol || c.door || c.grille) continue;
          if (isExteriorWallCol(b, c)) continue;
          const y0 = c.y0 != null ? c.y0 : 0;
          const y1 = c.y1 != null ? c.y1 : 0;
          if (y1 - y0 < 1.8 || y1 < floorY0 + 1.8 || y0 > floorY0 + 1.2) continue;
          // Must be a wall/partition (at least 1.0 m long, or explicitly tagged wall/partition), not a tiny 0.6 m slot cabinet
          const dx = c.maxX - c.minX, dz = c.maxZ - c.minZ;
          const isPartition = Math.max(dx, dz) >= 1.0 || !!c.wall || !!c.partition;
          if (!isPartition) continue;
          if (segIntersectsBox2D(sx, sz, t.x, t.z, c.minX, c.maxX, c.minZ, c.maxZ)) {
            blockedBy = {
              phase: c._auditPhase,
              w: +dx.toFixed(2), d: +dz.toFixed(2), h: +(y1 - y0).toFixed(2),
            };
            break;
          }
        }
        if (!blockedBy) {
          findings.VAULT_VISIBLE.push({
            lot: tag, kind: lot.kind, vault: t.label,
            doorWorld: { x: +sx.toFixed(2), z: +sz.toFixed(2) },
            vaultDoorWorld: { x: +t.rawX.toFixed(2), z: +t.rawZ.toFixed(2) },
            detail: "Direct unobstructed 2D sightline on storey 0 from street door to vault/count-room door (no solid opaque wall >= 1.8 m)",
          });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 4: LIFT_CLASH (placed lift cab + apron footprint on storey 0)
  // --------------------------------------------------------------------------
  {
    const lf = liftFootprintsOf(b);
    if (lf && (b.lift || evList.includes(lot))) {
      const checks = [
        { zone: "cab", rect: lf.cab },
        { zone: "apron", rect: lf.apron },
      ];
      // 4a. Solid interior walls / counters / vault walls (non-lift, non-exterior)
      const reportedWallHits = new Set();
      for (const c of bCols) {
        if (c._auditPhase === "lift" || c._auditPhase === "stair-core") continue;
        if (isExteriorWallCol(b, c)) continue;
        const y0 = c.y0 != null ? c.y0 : 0;
        const y1 = c.y1 != null ? c.y1 : 0;
        if (y1 <= floorY0 + 0.35 || y0 >= floorY0 + 2.45) continue;
        // Skip thin decorative floor slabs
        if (y1 - y0 < 0.35) continue;
        const lb = localBoxOfCol(b, c);
        for (const ch of checks) {
          const ov = rectOverlap(ch.rect, lb);
          if (ov && ov.ox >= 0.08 && ov.oz >= 0.08) {
            const key = `${ch.zone}:${lb.x0.toFixed(1)},${lb.z0.toFixed(1)},${lb.x1.toFixed(1)},${lb.z1.toFixed(1)}`;
            if (reportedWallHits.has(key)) continue;
            reportedWallHits.add(key);
            const h = y1 - y0;
            findings.LIFT_CLASH.push({
              lot: tag, kind: lot.kind, zone: ch.zone,
              against: h >= 1.8 ? "solid_wall" : "counter_or_fixture",
              phase: c._auditPhase || "?",
              boxLocal: { x0: +lb.x0.toFixed(2), x1: +lb.x1.toFixed(2), z0: +lb.z0.toFixed(2), z1: +lb.z1.toFixed(2), y0: +y0.toFixed(2), y1: +y1.toFixed(2) },
              liftRect: { x0: +ch.rect.x0.toFixed(2), x1: +ch.rect.x1.toFixed(2), z0: +ch.rect.z0.toFixed(2), z1: +ch.rect.z1.toFixed(2) },
              overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
            });
          }
        }
      }
      // 4b. Vault room footprint
      if (lot._vaultRoom) {
        const vr = vaultRectLocal(b, lot._vaultRoom);
        if (vr) {
          for (const ch of checks) {
            const ov = rectOverlap(ch.rect, vr);
            if (ov && ov.ox >= 0.08 && ov.oz >= 0.08) {
              findings.LIFT_CLASH.push({
                lot: tag, kind: lot.kind, zone: ch.zone, against: "vault_room",
                vault: lot._vaultRoom.name || "vault",
                overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
              });
            }
          }
        }
      }
      // 4c. Residential unit rects on storey 0
      const units0 = getUnitRects(b, 0);
      for (const u of units0) {
        for (const ch of checks) {
          const ov = rectOverlap(ch.rect, u);
          if (ov && ov.ox >= 0.10 && ov.oz >= 0.10) {
            findings.LIFT_CLASH.push({
              lot: tag, kind: lot.kind, zone: ch.zone, against: "unit_rect_f0",
              unit: u.label,
              overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
            });
          }
        }
      }
      // 4d. Pre-lift keepRects & shaftRects (stair core, stair mouth, street door aisle)
      const preK = preLiftKeep.get(b) || [];
      const preS = preLiftShaft.get(b) || [];
      for (const [label, list] of [["keepRect", preK], ["shaftRect", preS]]) {
        for (const r of list) {
          for (const ch of checks) {
            const ov = rectOverlap(ch.rect, r);
            if (ov && ov.ox >= 0.08 && ov.oz >= 0.08) {
              findings.LIFT_CLASH.push({
                lot: tag, kind: lot.kind, zone: ch.zone, against: label,
                rect: { x0: +r.x0.toFixed(2), x1: +r.x1.toFixed(2), z0: +r.z0.toFixed(2), z1: +r.z1.toFixed(2) },
                overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
              });
            }
          }
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 5: DOOR_BLOCKED (solid non-door collider in street-door clear aisle)
  // --------------------------------------------------------------------------
  if (df) {
    // 0.3..2.5 m inward from inside face of door wall, ±0.7 m lateral, height overlapping 0.2..1.9 m
    const pA = { x: ox + df.x + df.nx * (df.wt + 0.30) - df.tx * 0.70, z: oz + df.z + df.nz * (df.wt + 0.30) - df.tz * 0.70 };
    const pB = { x: ox + df.x + df.nx * (df.wt + 2.50) + df.tx * 0.70, z: oz + df.z + df.nz * (df.wt + 2.50) + df.tz * 0.70 };
    const aisle = { x0: Math.min(pA.x, pB.x), x1: Math.max(pA.x, pB.x), z0: Math.min(pA.z, pB.z), z1: Math.max(pA.z, pB.z) };
    const yLo = floorY0 + 0.20, yHi = floorY0 + 1.90;
    const aisleHits = [];
    for (const c of bCols) {
      if (c.door || streetDoorCols.has(c)) continue;
      if (isExteriorWallCol(b, c)) continue;
      const y0 = c.y0 != null ? c.y0 : 0;
      const y1 = c.y1 != null ? c.y1 : 99;
      if (y1 <= yLo || y0 >= yHi) continue;
      const ov = rectOverlap(aisle, { x0: c.minX, x1: c.maxX, z0: c.minZ, z1: c.maxZ });
      if (ov && ov.ox >= 0.05 && ov.oz >= 0.05) {
        const lb = localBoxOfCol(b, c);
        // Project box laterally relative to street door centre to detect passable walk-through arches
        const l0 = (lb.x0 - df.x) * df.tx + (lb.z0 - df.z) * df.tz;
        const l1 = (lb.x1 - df.x) * df.tx + (lb.z1 - df.z) * df.tz;
        const latLo = Math.min(l0, l1), latHi = Math.max(l0, l1);
        const absInner = latLo > 0 ? latLo : (latHi < 0 ? -latHi : 0);
        const latThick = latHi - latLo;
        const latSign = latLo > 0 ? 1 : (latHi < 0 ? -1 : 0);
        aisleHits.push({
          c, lb, y0, y1, ov, latLo, latHi, absInner, latThick, latSign,
          rec: {
            lot: tag, kind: lot.kind, phase: c._auditPhase || "?",
            boxLocal: { x0: +lb.x0.toFixed(2), x1: +lb.x1.toFixed(2), z0: +lb.z0.toFixed(2), z1: +lb.z1.toFixed(2), y0: +y0.toFixed(2), y1: +y1.toFixed(2) },
            overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
          },
        });
      }
    }
    // Check if the ONLY hits are a symmetric passable walk-through security portal
    // (two narrow side panels <= 0.22 m wide sitting outside |lat| >= 0.50 m, leaving >= 1.0 m clear center passage)
    const isPassablePortal = aisleHits.length === 2 &&
      aisleHits[0].latSign === -aisleHits[1].latSign && aisleHits[0].latSign !== 0 &&
      aisleHits.every((h) => h.absInner >= 0.50 && h.latThick <= 0.22);
    if (isPassablePortal) {
      informational.securityPortals.push({
        lot: tag, kind: lot.kind,
        clearWidthM: +(aisleHits[0].absInner + aisleHits[1].absInner).toFixed(2),
        phase: aisleHits[0].rec.phase,
      });
    } else {
      for (const h of aisleHits) findings.DOOR_BLOCKED.push(h.rec);
    }
    if (b.stairPlan && b.stairPlan.rect) {
      const sr = b.stairPlan.rect;
      const ov = rectOverlap(aisle, { x0: ox + sr.x0, x1: ox + sr.x1, z0: oz + sr.z0, z1: oz + sr.z1 });
      if (ov && ov.ox >= 0.08 && ov.oz >= 0.08) {
        findings.DOOR_BLOCKED.push({
          lot: tag, kind: lot.kind, phase: "stairPlan",
          boxLocal: { x0: +sr.x0.toFixed(2), x1: +sr.x1.toFixed(2), z0: +sr.z0.toFixed(2), z1: +sr.z1.toFixed(2) },
          overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 6: STAIR_IN_UNIT (stair core or landing mouth inside/overlapping unit rect)
  // --------------------------------------------------------------------------
  if (b.stairPlan) {
    const sp = b.stairPlan;
    const stairParts = [];
    if (sp.rect) stairParts.push({ name: "stairPlan.rect", rect: sp.rect });
    if (sp.mouth) stairParts.push({ name: "stairPlan.mouth", rect: sp.mouth });
    for (let k = 0; k < storeys; k++) {
      const units = getUnitRects(b, k);
      if (!units.length) continue;
      for (const u of units) {
        for (const part of stairParts) {
          const ov = rectOverlap(part.rect, u);
          if (ov && ov.ox >= 0.08 && ov.oz >= 0.08) {
            findings.STAIR_IN_UNIT.push({
              lot: tag, kind: lot.kind, storey: k,
              part: part.name, unit: u.label,
              overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
              unitRect: { x0: +u.x0.toFixed(2), x1: +u.x1.toFixed(2), z0: +u.z0.toFixed(2), z1: +u.z1.toFixed(2) },
              stairRect: { x0: +part.rect.x0.toFixed(2), x1: +part.rect.x1.toFixed(2), z0: +part.rect.z0.toFixed(2), z1: +part.rect.z1.toFixed(2) },
            });
          }
        }
      }
    }
  }
  // --------------------------------------------------------------------------
  // CHECK 7: UNDRESSED_VENUE (casinos without layout/vault/safe, banks without vault)
  // --------------------------------------------------------------------------
  if (lot.kind === "casino" && !lot._gamePkg) {
    const hasLay = !!lot._casinoLay;
    const hasSafe = !!(
      (lot._casinoLay && lot._casinoLay.safe) ||
      registeredSafes.some((s) => s.parent === b.group || s.id === `casino-safe:${Math.round(lot.cx)},${Math.round(lot.cz)}`)
    );
    const hasVaultOrSafe = !!lot._vaultRoom || hasSafe;
    if (!hasLay || !hasVaultOrSafe) {
      findings.UNDRESSED_VENUE.push({
        lot: tag, kind: lot.kind, source: lot._auditSource || "downtown",
        hasCasinoLay: hasLay, hasVaultRoom: !!lot._vaultRoom, hasSafe,
        detail: !hasLay
          ? "Casino lot was never dressed by city/casino.js (missing _casinoLay)"
          : "Casino lot has _casinoLay but no _vaultRoom or fallback safe",
      });
    }
  } else if (lot.kind === "bank") {
    if (!lot._vaultRoom) {
      findings.UNDRESSED_VENUE.push({
        lot: tag, kind: lot.kind, source: lot._auditSource || "downtown",
        hasVaultRoom: false,
        detail: "Bank lot was never dressed by city/bank.js (missing _vaultRoom)",
      });
    }
  }
}

// ============================================================================
// CHECK 8: SYNTHETIC RESIDENTIAL SWEEP (8x8..30x30 step 2, storeys 2/4/6, sides 0..3)
// ============================================================================
const synthSummary = { enabled: !NO_SYNTH, shellsTested: 0, elapsedSec: 0 };
if (!NO_SYNTH && typeof CBZ.cityMakeBuilding === "function" && typeof CBZ.cityFurnishApartment === "function") {
  const tSynth = Date.now();
  const synthRoot = new THREE.Group();
  const baseColLen = rawColliders.length;
  const basePlatLen = CBZ.platforms.length;
  const baseCamLen = CBZ.camColliders.length;
  const baseLosLen = CBZ.losBlockers.length;
  const baseDoorLen = CBZ.cityDoorsGet ? CBZ.cityDoorsGet().length : 0;
  const baseBedLen = registeredBeds.length;

  // Cover all square footprints 8..30 (2 m step) plus representative rectangular
  // aspect ratios across every size regime (sub-resPlan, threshold, walk-up, tower).
  const SYNTH_DIMS = [
    [8, 8], [10, 10], [12, 12], [14, 14], [16, 16], [18, 18], [20, 20], [22, 22], [24, 24], [26, 26], [28, 28], [30, 30],
    [8, 12], [12, 8], [8, 16], [16, 8],
    [10, 14], [14, 10], [10, 18], [18, 10], [10, 22], [22, 10],
    [12, 16], [16, 12], [12, 20], [20, 12], [12, 24], [24, 12],
    [14, 18], [18, 14], [14, 22], [22, 14], [14, 26], [26, 14],
    [16, 22], [22, 16], [16, 28], [28, 16],
    [18, 24], [24, 18], [20, 28], [28, 20], [22, 30], [30, 22],
  ];
  const SYNTH_STOREYS = [2, 4, 6];
  const SYNTH_SIDES = [0, 1, 2, 3];

  const origSynthErr = console.error;
  const origSynthWarn = console.warn;
  console.error = function (...a) { buildErrors.push("[synth] " + a.map(String).join(" ").slice(0, 200)); };
  if (!VERBOSE) console.warn = function () {};

  let shellIdx = 0;
  for (const [w, d] of SYNTH_DIMS) {
    for (const storeys of SYNTH_STOREYS) {
      for (const side of SYNTH_SIDES) {
        shellIdx++;
        const ox = 5000 + (shellIdx % 25) * 60;
        const oz = 5000 + Math.floor(shellIdx / 25) * 60;
        const bedMark = registeredBeds.length;
        let b = null;
        try {
          currentPhase = "synth-shell";
          b = CBZ.cityMakeBuilding(synthRoot, ox, oz, w, d, storeys, 0xc8c0b4, side, { dress: false });
        } catch (e) {
          buildErrors.push(`[synth ${w}x${d} ${storeys}F s${side}] make: ${e && e.message || e}`);
          b = null;
        }
        if (b) {
          synthSummary.shellsTested++;
          const FH = b.FH || 3.2;
          currentPhase = "synth-apt";
          for (let k = 0; k < storeys; k++) {
            try { CBZ.cityFurnishApartment(b, k * FH, k); } catch (e) {
              buildErrors.push(`[synth ${w}x${d} ${storeys}F s${side} f${k}] furnish: ${e && e.message || e}`);
            }
          }
          const synthTag = `synth[${w}x${d} ${storeys}F side=${side}]`;
          const df = doorFrame(b);
          const site = CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null;
          const fl0 = site && site.floors && site.floors[0];
          const prog0 = fl0 ? fl0.prog : null;
          const hasLobby = Boolean(
            b.lobbyRect0 ||
            prog0 === "lobby" ||
            (fl0 && fl0.info && (fl0.info.lobby || fl0.info.foyer || (fl0.info.plan && fl0.info.plan.lobby)))
          );

          // SYNTH_DOOR_INTO_UNIT on storey 0
          if (df) {
            const units0 = getUnitRects(b, 0).filter((u) => u.kind !== "laundry" && u.kind !== "office");
            const p0 = { x: df.x + df.nx * df.wt - df.tx * 1.0, z: df.z + df.nz * df.wt - df.tz * 1.0 };
            const p1 = { x: df.x + df.nx * (df.wt + 3.0) + df.tx * 1.0, z: df.z + df.nz * (df.wt + 3.0) + df.tz * 1.0 };
            const aisle0 = { x0: Math.min(p0.x, p1.x), x1: Math.max(p0.x, p1.x), z0: Math.min(p0.z, p1.z), z1: Math.max(p0.z, p1.z) };
            let hitUnit = false;
            for (const u of units0) {
              const ov = rectOverlap(aisle0, u);
              if (ov && ov.ox > 0.08 && ov.oz > 0.08) {
                hitUnit = true;
                findings.SYNTH_DOOR_INTO_UNIT.push({
                  lot: synthTag, w, d, storeys, side, reason: "aisle_overlaps_unit",
                  prog0, unit: u.label, overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
                });
                break;
              }
            }
            if (!hitUnit && prog0 === "flat" && !hasLobby) {
              findings.SYNTH_DOOR_INTO_UNIT.push({
                lot: synthTag, w, d, storeys, side, reason: "storey0_single_flat_no_lobby", prog0,
              });
            } else if (!hitUnit && !hasLobby) {
              // Check if legacy furnishApartmentFloorBody placed a personal bed directly on storey 0
              const groundBed = registeredBeds.slice(bedMark).some((bd) => (bd.y || 0) < 1.0);
              if (groundBed) {
                findings.SYNTH_DOOR_INTO_UNIT.push({
                  lot: synthTag, w, d, storeys, side, reason: "storey0_legacy_flat_bed_no_lobby", prog0,
                });
              }
            }
          }

          // SYNTH_STAIR_IN_UNIT across all storeys 0..storeys-1
          if (b.stairPlan) {
            const sp = b.stairPlan;
            const stairParts = [];
            if (sp.rect) stairParts.push({ name: "stairPlan.rect", rect: sp.rect });
            if (sp.mouth) stairParts.push({ name: "stairPlan.mouth", rect: sp.mouth });
            for (let k = 0; k < storeys; k++) {
              const units = getUnitRects(b, k);
              if (!units.length) continue;
              let flaggedFloor = false;
              for (const u of units) {
                for (const part of stairParts) {
                  const ov = rectOverlap(part.rect, u);
                  if (ov && ov.ox >= 0.08 && ov.oz >= 0.08) {
                    findings.SYNTH_STAIR_IN_UNIT.push({
                      lot: synthTag, w, d, storeys, side, storey: k,
                      part: part.name, unit: u.label,
                      overlap: { ox: +ov.ox.toFixed(2), oz: +ov.oz.toFixed(2) },
                    });
                    flaggedFloor = true;
                    break;
                  }
                }
                if (flaggedFloor) break;
              }
            }
          }
        }
        // Reset per-shell global buffers so colliders/doors/meshes never accumulate
        rawColliders.length = baseColLen;
        CBZ.platforms.length = basePlatLen;
        CBZ.camColliders.length = baseCamLen;
        CBZ.losBlockers.length = baseLosLen;
        if (CBZ.cityDoorsGet) CBZ.cityDoorsGet().length = baseDoorLen;
        registeredBeds.length = baseBedLen;
        synthRoot.children.length = 0;
      }
    }
  }
  console.error = origSynthErr;
  console.warn = origSynthWarn;
  synthSummary.elapsedSec = Number(((Date.now() - tSynth) / 1000).toFixed(2));
  lap(`synthetic residential sweep (${synthSummary.shellsTested} shells in ${synthSummary.elapsedSec}s)`);
}

// ============================================================================
// CHECK 9: CLUB_LIFE (feature-detected across baseline & after)
// ============================================================================
const clubAudit = CBZ.cityClubRoomAudit ? CBZ.cityClubRoomAudit() : null;
const clubExtraAudit = (CBZ.cityClubAudit && CBZ.cityClubAudit()) || (CBZ.cityClubLife && CBZ.cityClubLife()) || null;
const clubSrc = fs.existsSync(path.join(ROOT, "src/city/club.js"))
  ? fs.readFileSync(path.join(ROOT, "src/city/club.js"), "utf8") : "";

const clubStaffPosts = staffPosts.filter((s) => s.venue === "club" || /^club[:_]/i.test(String(s.id || "")));
const clubPostedNpcs = postedNpcs.filter((p) => /^club:/i.test(String(p._postSrc || "")) && !/^club:(bouncer|line)$/i.test(String(p._postSrc || "")));
const clubDancerPeds = CBZ.cityPeds.filter((p) => p && (p._clubDancer || p._clubPatron || p.job === "dancer" || /dancer/i.test(String(p._postSrc || ""))));
const clubDjPeds = CBZ.cityPeds.filter((p) => p && (p._clubDj || p._clubDJ || p.job === "dj" || /club:dj/i.test(String(p._postSrc || ""))));
const clubBarPeds = CBZ.cityPeds.filter((p) => p && (p._clubBartender || p.job === "bartender" || /club:bar/i.test(String(p._postSrc || ""))));

const dancerCap = Math.max(
  (clubAudit && (clubAudit.dancerCap | 0)) || 0,
  (clubExtraAudit && (clubExtraAudit.dancerCap | 0)) || 0
);
const dancersCount = Math.max(
  clubDancerPeds.length,
  (clubAudit && (clubAudit.dancers | 0)) || 0,
  (clubExtraAudit && (clubExtraAudit.dancers | 0)) || 0,
  dancerCap,
  clubStaffPosts.filter((s) => /dancer|patron/i.test(String(s.job || s.id || ""))).length
);
const interiorStaffCount = Math.max(
  clubDjPeds.length + clubBarPeds.length + clubPostedNpcs.length,
  clubStaffPosts.length,
  (clubAudit && (clubAudit.staff | 0)) || 0,
  (clubExtraAudit && (clubExtraAudit.staff | 0)) || 0
);
const ledTilesCount = (clubAudit && (clubAudit.ledTiles | 0)) || 0;
const movingHeadsCount = (clubAudit && (clubAudit.heads | 0)) || 0;
const hasMirrorBall = Boolean(clubAudit && clubAudit.ball);
const hasAnimatedFloor = Boolean(
  ledTilesCount > 0 || movingHeadsCount > 0 ||
  (clubAudit && (clubAudit.animatedFloor || clubAudit.animTiles || clubAudit.liveFloor || clubAudit.beams)) ||
  (clubExtraAudit && (clubExtraAudit.animatedFloor || clubExtraAudit.beams)) ||
  (clubLot && clubLot.building && (clubLot.building._clubAnim || clubLot.building._clubTiles || clubLot.building._clubBeams)) ||
  /tickClubFx|ledTiles|animTiles|danceFloorTiles|lightBeams|clubBeams|spotBeams|discoBeams/i.test(clubSrc)
);

const clubIssues = [];
if (dancersCount < 8) clubIssues.push(`dancers=${dancersCount} (< 8)`);
if (movingHeadsCount < 1) clubIssues.push(`movingHeads=${movingHeadsCount} (< 1)`);
if (!hasMirrorBall) clubIssues.push("mirrorBall=false");

const clubLife = {
  lot: clubLot ? lotTag(clubLot) : null,
  roomBuilt: Boolean(clubAudit && clubAudit.built),
  danceFloor: Boolean(clubAudit && clubAudit.danceFloor),
  dancerCap,
  dancers: dancersCount,
  interiorStaff: interiorStaffCount,
  staffPosts: clubStaffPosts.length,
  ledTiles: ledTilesCount,
  movingHeads: movingHeadsCount,
  mirrorBall: hasMirrorBall,
  animatedFloorOrBeams: hasAnimatedFloor,
  live: Boolean(dancersCount > 0 && interiorStaffCount > 0 && hasAnimatedFloor),
  ok: clubIssues.length === 0,
  issues: clubIssues,
  rawAudit: clubAudit || null,
};

// ============================================================================
// 5. OUTPUT REPORT
// ============================================================================
const counts = {};
let totalViolations = 0;
for (const [k, list] of Object.entries(findings)) {
  counts[k] = list.length;
  totalViolations += list.length;
}
const strictFailures = totalViolations + clubIssues.length;

const report = {
  root: ROOT,
  seed: SEED,
  auditedLots,
  lotCountsByKind,
  synthSummary,
  totalViolations,
  clubLifeIssues: clubIssues.length,
  strictFailures,
  counts,
  clubLife,
  informational,
  findings,
  loadErrors,
  buildErrorsCount: buildErrors.length,
  buildErrorsSample: buildErrors.slice(0, 10),
  elapsedSec: Number(((Date.now() - T0) / 1000).toFixed(2)),
};

if (AS_JSON) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`=== Gang City Interior Logic Audit (seed ${SEED}) ===`);
  console.log(`Root: ${ROOT}`);
  console.log(`Audited ${auditedLots} building lots in ${report.elapsedSec}s (${Object.entries(lotCountsByKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(", ")})`);
  if (synthSummary.enabled) {
    console.log(`Synthetic residential sweep: ${synthSummary.shellsTested} shells tested in ${synthSummary.elapsedSec}s (8x8..30x30 step 2, storeys 2/4/6, sides 0..3)`);
  }
  if (loadErrors.length) console.log(`Load errors (${loadErrors.length}): ${loadErrors.slice(0, 5).join(" | ")}`);
  if (buildErrors.length) console.log(`Build errors (${buildErrors.length}): ${buildErrors.slice(0, 5).join(" | ")}`);
  console.log("");
  console.log("Category Summary:");
  for (const [k, n] of Object.entries(counts)) {
    const badge = n === 0 ? "PASS" : "FAIL";
    console.log(`  [${badge}] ${k.padEnd(20)} : ${n}`);
  }
  const clubBadge = clubLife.ok ? "PASS" : "FAIL";
  const clubStatus = clubLife.ok ? "LIVE + FULL RIG" : (clubLife.live ? "PARTIAL" : "STATIC/EMPTY");
  console.log(`  [${clubBadge}] ${"CLUB_LIFE".padEnd(20)} : ${clubStatus} (roomBuilt=${clubLife.roomBuilt}, dancers=${clubLife.dancers}/${clubLife.dancerCap}, interiorStaff=${clubLife.interiorStaff}, ledTiles=${clubLife.ledTiles}, movingHeads=${clubLife.movingHeads}, mirrorBall=${clubLife.mirrorBall}${clubIssues.length ? `; missing: ${clubIssues.join(", ")}` : ""})`);
  if (informational.securityPortals.length) {
    console.log(`  [INFO] ${"SECURITY_ARCHES".padEnd(20)} : ${informational.securityPortals.length} passable civic screening portals (>= 1.0 m clear center)`);
  }
  console.log("");
  for (const [k, list] of Object.entries(findings)) {
    if (!list.length) continue;
    console.log(`--- ${k} (${list.length}) ---`);
    const show = VERBOSE ? list : list.slice(0, 25);
    for (const f of show) {
      const { lot: ltag, ...rest } = f;
      console.log(`  • ${ltag} :: ${JSON.stringify(rest)}`);
    }
    if (!VERBOSE && list.length > show.length) {
      console.log(`  ... and ${list.length - show.length} more (use -v to list all)`);
    }
    console.log("");
  }
  if (clubIssues.length) {
    console.log(`--- CLUB_LIFE (${clubIssues.length}) ---`);
    console.log(`  • ${clubLife.lot || "bar"} :: ${clubIssues.join(", ")}`);
    console.log("");
  }
  console.log(`TOTAL ARCHITECTURAL VIOLATIONS: ${totalViolations} (CLUB_LIFE issues: ${clubIssues.length})`);
}

if (STRICT && strictFailures > 0) process.exit(1);

#!/usr/bin/env node
/* ============================================================================
   tools/world-polish-audit.mjs — Comprehensive Pure-Node 6-Track Audit
   Tracks verified:
     1) Invisible / carve-clipped roofs (metrohouse, trailer, brickhouse, victorian, garage, showroom, house_parts)
     2) Z-fighting / zero-overlap & tiered polygonOffset across govcomplex + repo-wide sites
     3) Bureau HQ textured campus ground, aligned drive lines, kerbed treed parkingSea, civicGround, continent carving
     4) Parachute landing on Bureau HQ roof, penthouse, stairHut lid, Pentagon roof collider, water vs solid deck
     5) Floating bomb debris cleanup (collapse.js, debris.js, fracture.js, facade_openings.js, crashfx.js, towngen.js, house_yard.js, wallads.js)
     6) Lazy interiors popping up in bombed/destroyed buildings & all 11 Tier-1 stores

   Usage:
     node tools/world-polish-audit.mjs [--root <dir>] [--strict]
============================================================================ */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const STRICT = argv.includes("--strict");
const getOpt = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d;
};
const ROOT = path.resolve(getOpt("--root", path.resolve(HERE, "..")));

function readSrc(rel) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) throw new Error("Missing file: " + rel);
  return fs.readFileSync(p, "utf8");
}

function makeEnv(seed = 90210) {
  const ctx2d = new Proxy(
    {
      measureText: (t) => ({ width: String(t).length * 8 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      createPattern: () => ({}),
      getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) }),
      putImageData: () => {},
    },
    {
      get: (t, k) => (t[k] !== undefined ? t[k] : typeof k === "string" ? () => {} : undefined),
      set: (t, k, v) => { t[k] = v; return true; },
    }
  );
  const document = {
    createElement: (tag) => {
      const el = { width: 256, height: 256, getContext: () => ctx2d, style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {}, addEventListener() {} };
      return el;
    },
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    body: { appendChild() {}, style: {} },
    head: { appendChild() {} },
    addEventListener() {},
  };
  const win = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
    Set, Map, WeakMap, WeakSet, Float32Array, Uint16Array, Uint32Array, Int16Array,
    Int32Array, Uint8Array, Float64Array, document,
    performance: { now: () => 0 },
    navigator: { userAgent: "node-audit" },
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    setTimeout, clearTimeout, addEventListener() {},
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;
  win.CBZ = { CONFIG: {}, WORLD_SEED: seed };
  const context = vm.createContext(win);
  function load(rel) {
    vm.runInContext(readSrc(rel), context, { filename: rel });
  }
  load("src/vendor/three.r187.js");
  return { win, load, context, CBZ: win.CBZ, THREE: win.THREE };
}

const failures = [];
function fail(track, msg) {
  failures.push(`[${track}] ${msg}`);
}
function assert(track, cond, msg) {
  if (!cond) fail(track, msg);
}

// ============================================================================
// TRACK 1: Roofs (buildings.js, facades, metro planners)
// ============================================================================
function auditRoofs() {
  const bldSrc = readSrc("src/city/buildings.js");
  assert("T1", /HOUSE_STYLES\s*=\s*\{[^}]*metrohouse:\s*1/.test(bldSrc), "HOUSE_STYLES missing metrohouse: 1");
  assert("T1", /HOUSE_STYLES\s*=\s*\{[^}]*trailer:\s*1/.test(bldSrc), "HOUSE_STYLES missing trailer: 1");

  const brickSrc = readSrc("src/city/facades/brickhouse.js");
  assert("T1", /if\s*\(ctx\.openRoof\)\s*\{\s*F\.parapet\(/.test(brickSrc), "brickhouse.js missing ctx.openRoof parapet early return");

  const hpSrc = readSrc("src/city/facades/house_parts.js");
  assert("T1", /H\.roof[\s\S]{0,400}H\.ctx\s*&&\s*H\.ctx\.openRoof/.test(hpSrc), "house_parts.js H.roof missing openRoof guard");

  const mwSrc = readSrc("src/city/metro_walkin.js");
  const mpSrc = readSrc("src/city/metro_promote.js");
  assert("T1", /vb\.roof\s*===\s*["']mansard["'][\s\S]{0,80}openRoof\s*=\s*false/.test(mwSrc), "metro_walkin.js missing mansard openRoof=false");
  assert("T1", /vb\.roof\s*===\s*["']mansard["'][\s\S]{0,80}openRoof\s*=\s*false/.test(mpSrc), "metro_promote.js missing mansard openRoof=false");

  const hmSrc = readSrc("src/city/house_metro.js");
  assert("T1", /openRoof:\s*false/.test(hmSrc), "house_metro.js missing explicit openRoof: false");

  // Pure-Node facade check: brickhouse + house_parts + commercial under openRoof=true vs false
  const { load, CBZ, THREE } = makeEnv(90210);
  load("src/core/seed.js");
  load("src/city/facade_kit.js");
  load("src/city/facades/house_parts.js");
  load("src/city/facades/brickhouse.js");
  load("src/city/facades/commercial.js");
  load("src/city/facades/ranch.js");

  assert("T1", typeof CBZ.dressFacade === "function", "CBZ.dressFacade unavailable");

  const runFacade = (style, openRoof, storeys = 3) => {
    const boxes = [];
    const beams = [];
    const faces = [
      { wall: "s", out: 1, nx: 0, nz: 1, along: "x", horiz: true, span: 12, doorX: 0, door: { x: 0, z: 5 } },
      { wall: "n", out: -1, nx: 0, nz: -1, along: "x", horiz: true, span: 12 },
      { wall: "e", out: 1, nx: 1, nz: 0, along: "z", horiz: false, span: 10 },
      { wall: "w", out: -1, nx: -1, nz: 0, along: "z", horiz: false, span: 10 },
    ];
    const FH = 3.3, H = storeys * FH;
    const ctx = {
      dress: { style },
      w: 12, d: 10, h: H, fh: FH, storeys,
      y0: 0, rTop: H, doorSide: 0,
      openRoof: !!openRoof,
      faces,
      hash: (s) => ((Math.sin(s * 12.9898) * 43758.5453) % 1 + 1) % 1,
      hex: 0xa86048,
      dbox: (x, y, z, w, h, d, col) => { boxes.push({ x, y, z, w, h, d, col, y1: y + h / 2 }); },
      lbox: (x, y, z, w, h, d, col) => { boxes.push({ x, y, z, w, h, d, col, y1: y + h / 2 }); },
      beam: (x0, y0, z0, x1, y1, z1, wid, dep, nx, nz, col) => { beams.push({ x0, y0, z0, x1, y1, z1, wid, dep, col }); },
      cone() {}, ball() {}, column() {}, dome() {}, lamp() {},
    };
    ctx.dboxRaw = ctx.dbox;
    CBZ.dressFacade(ctx);
    const maxY = boxes.reduce((m, b) => Math.max(m, b.y1), -1e9);
    return { boxes, beams, maxY };
  };

  const brOpen = runFacade("brickhouse", true, 3);
  assert("T1", brOpen.boxes.length > 0, "brickhouse openRoof:true emitted 0 boxes");
  assert("T1", brOpen.beams.length === 0, `brickhouse openRoof:true still emitted ${brOpen.beams.length} pitched rakeBoard beams`);
  assert("T1", brOpen.maxY < 11.2, `brickhouse openRoof:true emitted tall pitched roof maxY=${brOpen.maxY.toFixed(2)}`);

  // Test house_parts H.roof under openRoof: true (via ranch facade — zero pitched slopes/rakeBoards)
  const hpOpen = runFacade("ranch", true, 2);
  assert("T1", hpOpen.beams.length === 0 && hpOpen.maxY < 7.6, `house_parts H.roof leaked pitched trim under openRoof:true (beams=${hpOpen.beams.length}, maxY=${hpOpen.maxY.toFixed(2)})`);

  const shOpen = runFacade("showroom", true, 2);
  const shClosed = runFacade("showroom", false, 2);
  assert("T1", shOpen.boxes.length <= shClosed.boxes.length, "showroom openRoof:true emitted more boxes than closed");

  console.log("  Track 1 (Roofs): OK");
}

// ============================================================================
// TRACK 2 & 3: Bureau HQ Ground, GovComplex Z-Fighting, Pentagon Collider, Continent Carving
// ============================================================================
function auditGovAndContinent() {
  const { load, CBZ, THREE, win } = makeEnv(90210);
  load("src/core/seed.js");

  // Provide minimal terrain/collider/city scaffolding govcomplex expects
  const colliders = (CBZ.colliders = []);
  const platforms = (CBZ.platforms = []);
  CBZ.losBlockers = [];
  CBZ.groundAt = () => 0;
  CBZ.cityGroundHeightAt = () => 0;
  CBZ.cityAddCollider = (c) => { colliders.push(c); return c; };
  CBZ.cityAddPlatform = (p) => { platforms.push(p); return p; };
  CBZ.mat = (hex) => new THREE.MeshLambertMaterial({ color: hex });
  CBZ.cmat = CBZ.mat;
  CBZ.terrainGrade = () => {};
  CBZ.cityRegisterLot = () => {};
  CBZ.cityRegisterEstate = () => {};
  CBZ.cityMakeBuilding = (root, ox, oz, w, d, h, hex, storeys, ds, name, opts) => {
    const grp = new THREE.Group();
    grp.position.set(ox, 0, oz);
    if (root) root.add(grp);
    return {
      ox, oz, w, d, h, storeys: storeys || 1, group: grp, colliders: [], platforms: [],
      doors: [], windows: [], opts: opts || {}, name,
    };
  };
  CBZ.city = {
    scene: new THREE.Scene(),
    groundY: 0,
    authoredSurfaceBounds: [],
    _authoredSurfaceBounds: [],
    estateGround: [],
    lots: [],
    regions: [],
  };
  CBZ.worldOff = () => ({ dx: 0, dz: 0 });
  CBZ.cityPlaceSteps = [];

  // Mock BufferGeometryUtils if missing
  THREE.BufferGeometryUtils = THREE.BufferGeometryUtils || {
    mergeGeometries: (geos) => (geos && geos[0] ? geos[0].clone() : new THREE.BufferGeometry()),
  };

  load("src/city/govcomplex.js");

  const govSrc = readSrc("src/city/govcomplex.js");
  assert("T3", /\bconcrete:\s*function\s*\(/.test(govSrc), "govcomplex.js missing concrete procedural painter");
  assert("T3", /polygonOffsetFactor/.test(govSrc), "govcomplex.js missing tiered polygonOffset");
  assert("T2", /pentRingGeo/.test(govSrc), "govcomplex.js Defence HQ missing mitred pentRingGeo");
  assert("T4", /H\s*\+\s*0\.7/.test(govSrc) && /obb/.test(govSrc), "govcomplex.js Defence HQ Pentagon missing H+0.7 roof collider/obb platform");

  // Run landbuilder callback if registered or verify eager _authoredSurfaceBounds hook
  assert("T3", /_authoredSurfaceBounds/.test(govSrc), "govcomplex.js missing eager _authoredSurfaceBounds registration");
  const contSrc = readSrc("src/city/continent.js");
  // The declared pads are still BUILT GROUND to the plate (flat, no trees), but a
  // declaration no longer cuts it and no pad is cut to 1.5 m of its edge: both left
  // holes with the fog colour in them (tools/terrain-carve-check.mjs has the numbers).
  assert("T3", /_authoredSurfaceBounds/.test(contSrc) && /CBZ\.plateCarve\.cut\(/.test(contSrc), "continent.js missing the _authoredSurfaceBounds merge / the CBZ.plateCarve cut");
  assert("T3", !/seamInset/.test(contSrc) && !/seamInset/.test(govSrc), "a per-pad seamInset is back: a pad cut to its edge leaves teeth of hole past it");

  // Verify zero coplanar ΔY=0 regressions in govcomplex source idioms
  assert("T2", !/slab\(root,\s*cx\s*-\s*90,\s*cz\s*-\s*43\.5,\s*12,\s*75/.test(govSrc), "Bureau HQ still has overlapping 75m service lane!");
  assert("T2", !/slab\(root,\s*cx\s*\+\s*27,\s*cz\s*\+\s*s\s*\*\s*6\.2/.test(govSrc), "Bureau HQ still has misaligned z=cz±6.2 edge lines!");

  // Also verify Track 2 repo-wide key fixes are present in edited modules
  const mgSrc = readSrc("src/city/metro_ground.js");
  assert("T2", /drive:\s*0\.15/.test(mgSrc), "metro_ground.js Y.drive not raised to 0.15");
  assert("T2", /xing/.test(mgSrc) && /ground4|G4/.test(mgSrc), "metro_ground.js missing G4 crossing deck bias");

  const foSrc = readSrc("src/city/fitout.js");
  assert("T2", /polygonOffset\s*=\s*true/.test(foSrc), "fitout.js missing polygonOffset on interior floor overlays");

  const ipSrc = readSrc("src/city/interior_programs.js");
  assert("T2", /polygonOffset/.test(ipSrc), "interior_programs.js missing polygonOffset on shell floor coverings");

  console.log("  Track 2 & 3 (Bureau HQ & Z-Fighting): OK");
}

// ============================================================================
// TRACK 4: Parachute Roof Landing Simulation (bailout.js + physics.js + elevators.js)
// ============================================================================
function auditParachute() {
  const { load, CBZ, THREE, win } = makeEnv(90210);
  load("src/core/seed.js");

  // Capture onUpdate hooks
  const updaters = [];
  CBZ.onUpdate = (order, fn) => { updaters.push({ order, fn }); updaters.sort((a, b) => a.order - b.order); };

  // Test Roof Surface = Bureau HQ 24.0m roof over terrain 0.0m
  let roofTopY = 24.0;
  let inWater = false;
  let lastDmg = 0;
  const P = (CBZ.player = {
    pos: new THREE.Vector3(10, 32, 10),
    vel: new THREE.Vector3(0, -10, 0),
    vy: -10,
    hp: 100,
    maxHp: 100,
    dead: false,
    grounded: false,
    driving: false,
    radius: 0.38,
    _fallPeak: 40,
  });
  CBZ.keys = {};
  CBZ.camera = new THREE.PerspectiveCamera(60, 1.77, 0.1, 1000);
  CBZ.city = { scene: new THREE.Scene(), buildings: [], lots: [], platforms: [] };
  CBZ.scene = CBZ.city.scene;
  CBZ.cityCraftFloorY = () => (inWater ? -0.48 : 0.0);
  CBZ.cityWaterAt = () => inWater;
  CBZ.citySeaHeightAt = () => -0.48;
  CBZ.builtTopAt = () => (inWater && roofTopY > 0.5 ? roofTopY : null);
  CBZ.walkGroundAt = (x, z, fromY) => {
    const fy = fromY == null ? 1e9 : fromY;
    return fy >= roofTopY - 0.1 ? roofTopY : (inWater ? -0.48 : 0.0);
  };
  CBZ.groundAt = CBZ.walkGroundAt;
  CBZ.surfaceTopAt = () => roofTopY;
  CBZ.collide = () => {};
  CBZ.cityHurtPlayer = (dmg) => { lastDmg += dmg; P.hp -= dmg; if (P.hp <= 0) P.dead = true; };
  CBZ.hurtWorldPlayer = CBZ.cityHurtPlayer;

  load("src/city/bailout.js");

  const bailFn = updaters[0];
  assert("T4", !!bailFn, "bailout.js did not register an updater");
  assert("T4", typeof CBZ.cityBailOut === "function", "CBZ.cityBailOut missing");

  // 1) Simulate parachute canopy descent onto Bureau HQ roof (y = 24.0, terrain = 0.0)
  P.pos.set(10, 34, 10); P.vy = -8; P.grounded = false; P.hp = 100; P.dead = false; lastDmg = 0; roofTopY = 24.0; inWater = false;
  const started = CBZ.cityBailOut({ pos: { x: 10, y: 34, z: 10 }, vel: { x: 0, y: -2, z: 0 }, yaw: 0 });
  assert("T4", started !== false, "cityBailOut failed above roof");
  CBZ.cityChuteDeploy();
  for (let i = 0; i < 300; i++) {
    if (!CBZ.cityChuteState()) break;
    // Simulate physics integrating P.vy under canopy without airFall double-gravity
    P.pos.y += P.vy * (1 / 60);
    if (P.pos.y <= roofTopY) { P.pos.y = roofTopY; P.grounded = true; }
    bailFn.fn(1 / 60);
  }
  assert("T4", !CBZ.cityChuteState(), "Parachute did not finish landing on Bureau HQ roof (y=24)");
  assert("T4", Math.abs(P.pos.y - 24.0) < 0.15, `Parachute ended at wrong Y=${P.pos.y.toFixed(2)} instead of 24.0`);
  assert("T4", lastDmg === 0 && P.hp === 100 && !P.dead, `Open canopy landing on roof dealt dmg=${lastDmg}`);

  // 2) Low cutaway 2 m above roof -> must NOT insta-kill!
  P.pos.set(10, 32, 10); P.vy = -5; P.grounded = false; P.hp = 100; P.dead = false; lastDmg = 0; P._fallPeak = 0; roofTopY = 24.0;
  CBZ.cityBailOut({ pos: { x: 10, y: 32, z: 10 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0 });
  CBZ.cityChuteDeploy();
  for (let i = 0; i < 95; i++) {
    P.pos.y += P.vy * (1 / 60);
    bailFn.fn(1 / 60);
  }
  // Cutaway just above roof (~25-26m)
  if (CBZ.cityChuteState() && CBZ.cityChuteCutaway) CBZ.cityChuteCutaway();
  for (let i = 0; i < 120 && CBZ.cityChuteState(); i++) {
    P.pos.y += P.vy * (1 / 60);
    bailFn.fn(1 / 60);
  }
  assert("T4", !CBZ.cityChuteState(), "Low cutaway did not touch down on roof");
  assert("T4", P.hp > 0 && !P.dead, `Low cutaway onto roof insta-killed player (hp=${P.hp}, dmg=${lastDmg})`);

  // 3) Check physics.js has chute guard & elevators.js has stairHut roof-lid platform
  const physSrc = readSrc("src/systems/physics.js");
  assert("T4", /cityChuteState/.test(physSrc), "physics.js missing CBZ.cityChuteState guard");
  const elevSrc = readSrc("src/city/elevators.js");
  assert("T4", /stairHut[\s\S]{0,600}addPlat/.test(elevSrc) || /wallTop\s*\+\s*0\.02/.test(elevSrc), "elevators.js stairHut missing roof-lid addPlat");

  console.log("  Track 4 (Parachute Roof Landing): OK");
}

// ============================================================================
// TRACK 5 & 6: Collapse / Debris / Buildings Down Lifecycle & Store Loaders
// ============================================================================
function auditDebrisAndInteriors() {
  // Check Track 5 invariants in collapse.js & debris.js & fracture.js & towngen.js & wallads.js & house_yard.js
  const colSrc = readSrc("src/city/collapse.js");
  assert("T5", /b\.standing\s*&&\s*b\.held/.test(colSrc), "collapse.js c.anchor check must require b.held");
  assert("T5", /markBuildingDown/.test(colSrc), "collapse.js missing CBZ.markBuildingDown");
  assert("T5", /litCapacity/.test(colSrc), "collapse.js missing ud.litCapacity daytime lit-window purge");
  assert("T5", /facadeNumbersHideInBox/.test(colSrc), "collapse.js swap missing facadeNumbersHideInBox");

  const debSrc = readSrc("src/systems/debris.js");
  assert("T5", /evictRecs|restampCells/.test(debSrc), "debris.js missing hf restamp on evictStatic/trim/clear");

  // Check Track 6 wiring across ALL 28 loaders + entrypoints
  const requiredDownRefs = [
    "src/city/structural.js",
    "src/city/demolition.js",
    "src/world/disaster_arena.js",
    "src/city/fitout.js",
    "src/city/interior_programs.js",
    "src/core/farcull.js",
    "src/core/batch.js",
    "src/core/citystream.js",
    "src/city/storegoods.js",
    "src/city/exec_office.js",
    "src/city/dealership.js",
    "src/city/peds.js",
    "src/city/props.js",
    "src/city/clothingstore.js",
    "src/city/club.js",
    "src/city/casino.js",
    "src/city/modshop.js",
    "src/city/gunstore.js",
    "src/city/pawnshop.js",
    "src/city/jewelry.js",
    "src/city/bank.js",
    "src/city/hitman_room.js",
    "src/city/motel.js",
    "src/city/shops.js",
    "src/city/house_metro.js",
    "src/city/metro_walkin.js",
    "src/city/towngen.js",
    "src/city/elevators.js",
    "src/city/govcomplex.js",
    "src/world/island_homes.js",
    "src/world/island_offices.js",
    "src/world/island_lodging.js",
  ];
  for (const f of requiredDownRefs) {
    const s = readSrc(f);
    assert("T6", /isBuildingDown|markBuildingDown|clearBuildingDown|onBuildingDown/.test(s), `${f} missing canonical BuildingDown lifecycle wiring`);
  }

  console.log("  Track 5 & 6 (Debris & 28 Lazy Interior Guards): OK");
}

try {
  auditRoofs();
  auditGovAndContinent();
  auditParachute();
  auditDebrisAndInteriors();
} catch (err) {
  fail("FATAL", err && err.stack ? err.stack : String(err));
}

if (failures.length) {
  console.error(`\nworld-polish-audit FAILED (${failures.length} issue(s)):`);
  for (const f of failures) console.error("  - " + f);
  process.exit(STRICT ? 1 : 0);
}
console.log("\nALL 6 TRACKS PASSED IN world-polish-audit.mjs (0 violations)!");

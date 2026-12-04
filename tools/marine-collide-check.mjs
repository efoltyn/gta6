#!/usr/bin/env node
/* tools/marine-collide-check.mjs — UNIFIED MARINE HULL COLLIDER & BOAT PHYSICS.
   Verifies Wave 4:
     1. sharkRamHull pushes the boat AWAY from the shark (never pulls toward!)
        and writes into the additive impulse channel (_impVx/_impVz/_impYaw)
        that survives moveAnchored / autopilot writes.
     2. Unified boatPairs collides sea_craft[] AND cityCars marine boats with
        real massT weighting (90t yacht barely budges vs 0.4t jetski), imparts
        recoil velocity, yaw torque, and CBZ.hullHeelImpulse roll moment.
     3. marineHullContact stops skinned marineBody sharks against BOTH
        sea_craft[] AND cityCars boats, and capsuleOf scales dynamically when
        the shark grows.
     4. marineSwimmerCollide keeps swimmers outside solid boat hulls while
        letting them swim underneath the keel.
     5. platforms_moving.js computes exact YXZ quaternion Row-1 deck height
        (zero yaw cross-term) and honors pos._ignoreRig in mpCollide. */
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (p) => readFileSync(path.join(ROOT, p), "utf8");

let fails = 0, passes = 0;
const ok = (c, msg, detail) => {
  if (c) passes++; else fails++;
  console.log((c ? "ok   " : "FAIL ") + msg + (detail ? `  (${detail})` : ""));
};

const threeCode = read("src/vendor/three.r187.js");
const seaCraftCode = read("src/world/sea_craft.js");
const mpCode = read("src/systems/platforms_moving.js");

const updates = [];
const heelCalls = [];
const sandbox = {
  console, Math, Date, performance: { now: () => 5000 },
  Float32Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, Map, Set, Array, Object, Number, String, Boolean,
  WeakMap,
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(threeCode, sandbox, { filename: "three.min.js" });

const THREE = sandbox.THREE;
const scene = new THREE.Scene();

const SPECS = {
  jetski: { key: "jetski", loa: 3.3, beam: 1.25, draft: 0.35, freeboard: 0.55, massT: 0.4, cruiseMs: 12, topMs: 22, stab: { gm: 0.45, phiV: 1.1, swampT: 8 } },
  yacht:  { key: "yacht",  loa: 26.0, beam: 6.4, draft: 1.8,  freeboard: 2.6,  massT: 90.0, cruiseMs: 7, topMs: 11, stab: { gm: 1.4, phiV: 1.2, swampT: 60 } },
  boat:   { key: "boat",   loa: 7.2,  beam: 2.4, draft: 0.65, freeboard: 0.9,  massT: 2.2, cruiseMs: 10, topMs: 18, stab: { gm: 0.7, phiV: 1.15, swampT: 18 } },
};

const CBZ = {
  CONFIG: {},
  game: { mode: "city", state: "playing", elapsed: 5 },
  now: 5000,
  scene,
  player: { pos: new THREE.Vector3(0, 0, 0), grounded: false, dead: false },
  cityCars: [],
  cityWildlife: [],
  cityWaterAt: () => true,
  citySeaHeightAt: () => 0,
  vehicleInWorld: () => true,
  isMarineHull: (c) => !!(c && (c._seaCraft || (c.model && c.model.body === "boat"))),
  marineHulls: {
    get: (k) => SPECS[k] ? { spec: SPECS[k], build: () => new THREE.Group() } : null,
    spec: (k) => SPECS[k] || SPECS.boat,
    specFor: (c) => (c && c._hullSpec) || (c && c.detailStyle && SPECS[c.detailStyle]) || SPECS.boat,
    build: () => new THREE.Group(),
  },
  marineBodyLen: (a) => 5.0 * (a && a.group && a.group.scale ? a.group.scale.x : 1),
  hullHeelImpulse(rec, moment, o) { heelCalls.push({ rec, moment, o }); return 0.15; },
  hullCapsized: () => false,
  onUpdate(order, fn) { updates.push({ order, fn }); },
  onAlways() {},
  sfx() {}, shake() {},
};
sandbox.CBZ = CBZ;
vm.runInContext(seaCraftCode, sandbox, { filename: "sea_craft.js" });
vm.runInContext(mpCode, sandbox, { filename: "platforms_moving.js" });

const runOrder = (ord, dt = 1 / 60) => {
  for (const u of updates) if (Math.abs(u.order - ord) < 1e-4) u.fn(dt);
};

function makeCityBoat(style, x, z, heading, vx, vz) {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.set(0, heading, 0);
  scene.add(grp);
  const spec = SPECS[style];
  const car = {
    pos: new THREE.Vector3(x, 0, z),
    group: grp,
    heading,
    v: Math.hypot(vx, vz),
    vx, vz,
    detailStyle: style,
    model: { body: "boat", name: style },
    _hullSpec: spec,
    dead: false,
  };
  CBZ.cityCars.push(car);
  return car;
}

// 1. sharkRamHull pushes boat AWAY from shark & survives impulse step
{
  const skiff = CBZ.seaCraft.spawn("boat", 10, 0, 0, { crew: 0 });
  skiff.anchored = true; skiff.anchor = { x: 10, z: 0 };
  const shark = { pos: new THREE.Vector3(6, 0, 0), group: new THREE.Group(), species: { id: "great_white_shark", scale: 1.1 }, speed: 12 };
  shark.group.position.set(6, 0, 0);
  CBZ.sharkRamHull(shark, skiff, { from: "ram", x: 9, z: 1.5, speed: 12 });
  ok((skiff._impVx || 0) > 0.5, "sharkRamHull pushes boat AWAY from shark (+X, not toward!)", `_impVx=${(skiff._impVx || 0).toFixed(2)}`);
  const x0 = skiff.pos.x;
  CBZ.marineStepImpulse(skiff, 0.1);
  ok(skiff.pos.x > x0 + 0.05, "additive marine impulse physically moves boat across water", `dx=${(skiff.pos.x - x0).toFixed(3)}`);
  CBZ.seaCraft.reset();
}

// 2. Unified boatPairs: heavy 90t cityCars yacht vs light 0.4t sea_craft jetski
{
  heelCalls.length = 0;
  CBZ.cityCars.length = 0;
  const yacht = makeCityBoat("yacht", 0, 0, 0, 0, 0);
  // Jetski glances yacht's starboard bow quarter at an oblique angle
  const pwc = CBZ.seaCraft.spawn("jetski", 3.5, 6.0, -Math.PI * 0.25, { crew: 0 });
  pwc.vx = -14; pwc.vz = 0; pwc._cvx = -14; pwc._cvz = 0; pwc.v = 14;
  const yx0 = yacht.pos.x, px0 = pwc.pos.x;
  runOrder(38.2, 1 / 60);
  const dy = Math.abs(yacht.pos.x - yx0);
  const dp = pwc.pos.x - px0;
  ok(dp > 0.2 && dy < dp * 0.05, "mass-weighted separation: 0.4t jetski bounces off 90t yacht",
    `jetski dx=${dp.toFixed(3)}m, yacht dx=${dy.toFixed(4)}m`);
  ok((pwc._impVx || 0) > 5, "jetski receives real hydrodynamic recoil impulse", `_impVx=${(pwc._impVx || 0).toFixed(2)}`);
  ok(Math.abs(pwc._impYaw || 0) > 0.05 && Math.abs(yacht._impYaw || 0) > 0.001,
    "off-center bow hit imparts real yaw spin torque to both hulls",
    `pwcYaw=${(pwc._impYaw || 0).toFixed(2)}, yachtYaw=${(yacht._impYaw || 0).toFixed(4)}`);
  ok(heelCalls.length >= 2, "both boats receive CBZ.hullHeelImpulse roll moment", `calls=${heelCalls.length}`);
  CBZ.seaCraft.reset();
  CBZ.cityCars.length = 0;
}

// 3. marineHullContact stops skinned marineBody shark against cityCars boat & grows live
{
  const boat = makeCityBoat("boat", 0, 0, 0, 0, 0);
  const sg = new THREE.Group();
  sg.userData.marineBody = { trunk: new THREE.Box3(new THREE.Vector3(-2, -0.4, -0.4), new THREE.Vector3(2, 0.4, 0.4)) };
  const shark = { group: sg, species: { id: "great_white_shark", aquatic: true, scale: 1.0 } };
  // Shark swims from +X (center x=2.6, snout x=0.6 inside boat beam 1.2)
  const body = { x: 2.6, y: 0.1, z: 0, ax: -1, ay: 0, az: 0, vx: -8, vy: 0, vz: 0, ramOK: false };
  const hits1 = CBZ.marineHullContact(shark, body);
  ok(hits1 === 1 && body.x > 3.0, "marineHullContact solidly pushes skinned shark outside cityCars boat hull",
    `hits=${hits1}, x=${body.x.toFixed(2)}`);

  // At scale 1.0, x=4.5 is well clear of the hull (hits=0); once grown 2x,
  // the collider scales live and blocks the shark solidly (hits=1, x > 4.85)!
  const bodyFar = { x: 4.5, y: 0.1, z: 0, ax: -1, ay: 0, az: 0, vx: -5, vy: 0, vz: 0, ramOK: false };
  const hitsBefore = CBZ.marineHullContact(shark, bodyFar);
  sg.scale.setScalar(2.0);
  const body2 = { x: 4.5, y: 0.1, z: 0, ax: -1, ay: 0, az: 0, vx: -5, vy: 0, vz: 0, ramOK: false };
  const hits2 = CBZ.marineHullContact(shark, body2);
  ok(hitsBefore === 0 && hits2 === 1 && body2.x > 4.85, "grown shark collider scales dynamically with group.scale",
    `before=${hitsBefore}, after=${hits2}, x=${body2.x.toFixed(2)}`);

  // 4. Swimmer hull collision: blocked at waterline topsides, free deep under keel
  const bx = boat.pos.x;
  const sw1 = new THREE.Vector3(bx + 0.7, 0.0, 0);
  const movedSurf = CBZ.marineSwimmerCollide(sw1, 0.45, -0.3, 0.8);
  ok(movedSurf && sw1.x > bx + 1.5, "swimmer at waterline pushed outside boat hull", `relX=${(sw1.x - bx).toFixed(2)}`);
  const sw2 = new THREE.Vector3(bx, -3.5, 0);
  const movedDeep = CBZ.marineSwimmerCollide(sw2, 0.45, -4.0, -2.5);
  ok(!movedDeep, "swimmer deep underneath keel passes freely");
  CBZ.cityCars.length = 0;
}

// 5. platforms_moving.js: exact YXZ quaternion Row-1 deck tilt + _ignoreRig self-collision fix
{
  const boatGrp = new THREE.Group();
  boatGrp.position.set(0, 1.0, 0);
  // Rotate 90 deg yaw AND pitch bow up by 0.25 rad (YXZ, like water_buoyancy.js!)
  const eul = new THREE.Euler(-0.25, Math.PI / 2, 0, "YXZ");
  boatGrp.quaternion.setFromEuler(eul);
  scene.add(boatGrp);
  const rig = CBZ.movingPlatform(boatGrp, {
    decks: [{ x: 0, z: 0, w: 6, d: 14, top: 1.0 }],
    walls: [{ x: 0, z: 0, w: 4, d: 6, y0: 0, y1: 3 }],
    marine: true,
  });
  const p = rig.pose();
  // Local +Z = bow (+5 m forward along boat). Under YXZ pitch=-0.25, worldY at (lx=0, ly=1, lz=5)
  // MUST be 1.0 + cos(-0.25)*1 - sin(-0.25)*5 = 1 + 0.9689 + 1.2370 = 3.206 m!
  // Under the old broken XYZ formula at yaw=90deg, mz = -b*cos(90) = 0, giving 1.969 m (1.24m error!).
  const wPt = rig.worldOf(0, 1.0, 5.0);
  const expectedY = 1.0 + Math.cos(-0.25) * 1.0 - Math.sin(-0.25) * 5.0;
  ok(Math.abs(wPt.y - expectedY) < 0.01, "platforms_moving YXZ quaternion Row-1 deck height exact at yaw=90deg",
    `got=${wPt.y.toFixed(3)}, want=${expectedY.toFixed(3)}`);

  // Self-collision check: probe WITH _ignoreRig passes through its own cabin; probe WITHOUT is pushed out
  const probeSelf = { x: 0.2, y: 1.5, z: 0.2, _ignoreRig: rig };
  CBZ.mpCollide(probeSelf, 0.5, 0.5, 2.5);
  ok(Math.abs(probeSelf.x - 0.2) < 1e-6 && Math.abs(probeSelf.z - 0.2) < 1e-6,
    "mpCollide honors _ignoreRig (boat never self-collides with its own cabin)");

  const probeOther = { x: 0.2, y: 1.5, z: 0.2 };
  CBZ.mpCollide(probeOther, 0.5, 0.5, 2.5);
  ok(Math.hypot(probeOther.x - 0.2, probeOther.z - 0.2) > 1.0,
    "mpCollide still blocks external bodies against cabin walls");
  rig.release();
}

console.log(fails ? `MARINE-COLLIDE-CHECK: FAIL (${fails} failed, ${passes} passed)` : `MARINE-COLLIDE-CHECK: OK (${passes} passed)`);
process.exit(fails ? 1 : 0);

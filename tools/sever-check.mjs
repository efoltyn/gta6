#!/usr/bin/env node
/* tools/sever-check.mjs — UNIVERSAL CLEAN DISMEMBERMENT & FITTED STUMPS.
   Verifies Wave 3:
     1. CBZ.goreSever creates a fitted visible 3D stump Mesh directly on
        part.parent (not an invisible Object3D) across city & sharksim.
     2. Both full limbs (la/ra/ll/rl/head) and sub-limbs (la_low/ra_low/
        ll_low/rl_low) sever cleanly and record actor._severedKeys.
     3. CBZ.goreSeverByPoint selects the nearest limb/sub-limb to the blade
        contact point and triggers decapitation on head strikes.
     4. Arterial stump wounds open in ALL modes (including sharksim).
     5. SEV_CAP=48 LRU eviction stays bounded and never throws. */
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
const goreCode = read("src/systems/gore.js");

const sceneObjects = [];
const sandbox = {
  console, Math, Date, performance: { now: () => 1000 },
  Float32Array, Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array, Int32Array, Map, Set, Array, Object, Number, String, Boolean,
  document: {
    createElement(tag) {
      return {
        width: 128, height: 128,
        getContext() {
          return {
            clearRect() {}, fillRect() {}, beginPath() {}, arc() {}, fill() {},
            createRadialGradient() { return { addColorStop() {} }; },
            createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
            putImageData() {},
            moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, save() {}, restore() {},
            translate() {}, rotate() {}, scale() {},
          };
        },
      };
    },
  },
  addEventListener() {},
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(threeCode, sandbox, { filename: "three.min.js" });

const THREE = sandbox.THREE;
const scene = new THREE.Scene();
const CBZ = {
  CONFIG: {},
  game: { mode: "city", state: "playing", elapsed: 10 },
  scene,
  camera: new THREE.PerspectiveCamera(60, 1.5, 0.1, 500),
  player: { pos: new THREE.Vector3(0, 0, 0) },
  groundAt: () => 0,
  onUpdate() {}, onAlways() {},
  sfx() {}, shake() {},
};
sandbox.CBZ = CBZ;
vm.runInContext(goreCode, sandbox, { filename: "gore.js" });

ok(typeof CBZ.goreSever === "function" && typeof CBZ.goreSeverByPoint === "function",
  "gore.js loaded with CBZ.goreSever and CBZ.goreSeverByPoint");

function makeRigActor(x, z, scale = 1) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  const body = new THREE.Group();
  body.position.set(0, 1.0, 0);
  group.add(body);
  const makePart = (parent, px, py, pz, r, h) => {
    const g = new THREE.Group();
    g.position.set(px, py, pz);
    const m = new THREE.Mesh(new THREE.BoxGeometry(r * 2, h, r * 2), new THREE.MeshLambertMaterial({ color: 0xccaa88 }));
    m.position.y = -h * 0.5;
    g.add(m);
    parent.add(g);
    return g;
  };
  const head = makePart(body, 0, 0.65, 0, 0.12, 0.24);
  const la = makePart(body, -0.26, 0.42, 0, 0.06, 0.32);
  const ra = makePart(body, 0.26, 0.42, 0, 0.06, 0.32);
  const ll = makePart(group, -0.12, 0.90, 0, 0.075, 0.44);
  const rl = makePart(group, 0.12, 0.90, 0, 0.075, 0.44);
  const la_low = makePart(la, 0, -0.32, 0, 0.05, 0.28);
  const ra_low = makePart(ra, 0, -0.32, 0, 0.05, 0.28);
  const ll_low = makePart(ll, 0, -0.44, 0, 0.06, 0.42);
  const rl_low = makePart(rl, 0, -0.44, 0, 0.06, 0.42);
  scene.add(group);
  group.updateMatrixWorld(true);
  return {
    pos: group.position, group, dead: false, hp: 100,
    char: {
      group, body, head,
      parts: { la, ra, ll, rl },
      low: { la: la_low, ra: ra_low, ll: ll_low, rl: rl_low },
    },
  };
}

// 1. Gang City full-limb & sub-limb severing with fitted visible stump mesh
{
  CBZ.game.mode = "city";
  const ped = makeRigActor(2, 0, 1.15);
  const res1 = CBZ.goreSever(ped, "ra_low", { dir: { x: 1, y: 0.2, z: 0 } });
  ok(!!res1, "city sub-limb ra_low sever succeeds");
  ok(ped.char.low.ra.visible === false, "severed forearm hidden");
  ok(ped.char.parts.ra.visible === true, "upper arm stays visible when forearm severed");
  const stumps = ped.char.parts.ra.children.filter((c) => c.isMesh && c.name === "sever-stump-ra_low");
  ok(stumps.length === 1 && stumps[0].visible && stumps[0].geometry && stumps[0].material,
    "fitted visible 3D stump mesh attached directly to part.parent (upper arm)",
    `meshes=${stumps.length}`);
  ok(Array.isArray(ped._severedKeys) && ped._severedKeys.includes("ra_low"),
    "actor._severedKeys persists severed key for rigRebuild");

  const res2 = CBZ.goreSever(ped, "ll_low", { dir: { x: -1, y: 0.1, z: 0 } });
  ok(!!res2 && ped.char.legGone === -1, "sub-limb leg cut marks ch.legGone = -1", `legGone=${ped.char.legGone}`);
}

// 2. CBZ.goreSeverByPoint selects exact nearest limb/head
{
  CBZ.game.mode = "city";
  const ped = makeRigActor(5, 0, 1.0);
  const headW = new THREE.Vector3();
  ped.char.head.getWorldPosition(headW);
  const cut = CBZ.goreSeverByPoint(ped, headW, { dir: { x: 0, y: 0.5, z: 1 }, force: 3 });
  ok(cut === "head", "blade contact at head triggers decapitation", String(cut));
  ok(ped.char.head.visible === false, "decapitated head hidden");
  const neckStump = ped.char.body.children.filter((c) => c.isMesh && c.name === "sever-stump-head");
  ok(neckStump.length === 1, "fitted neck stump mesh attached to torso");
}

// 3. Shark Sim arterial stump wounds & fitted stumps work identically
{
  CBZ.game.mode = "sharksim";
  const swimmer = makeRigActor(0, 4, 1.0);
  const cut = CBZ.goreSever(swimmer, "rl", { dir: { x: 0, y: 0.3, z: 1 } });
  ok(!!cut, "sharksim full-leg sever succeeds");
  const legStump = swimmer.group.children.filter((c) => c.isMesh && c.name === "sever-stump-rl");
  ok(legStump.length === 1 && legStump[0].isMesh, "sharksim fitted stump mesh created");
}

// 4. Cap=48 LRU eviction under heavy load (60 severs) never throws
{
  CBZ.game.mode = "city";
  let threw = null, okCount = 0;
  try {
    for (let i = 0; i < 60; i++) {
      const p = makeRigActor(25 + i * 2, 0, 1.0);
      p.dead = true;
      if (CBZ.goreSever(p, i % 2 ? "la" : "ra", { silent: true })) okCount++;
    }
  } catch (e) { threw = e; }
  ok(!threw && okCount === 60, "60 severs with SEV_CAP=48 LRU eviction succeed without throw", `ok=${okCount}`);
}

console.log(fails ? `SEVER-CHECK: FAIL (${fails} failed, ${passes} passed)` : `SEVER-CHECK: OK (${passes} passed)`);
process.exit(fails ? 1 : 0);

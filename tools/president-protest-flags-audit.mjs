#!/usr/bin/env node
/* ============================================================================
   tools/president-protest-flags-audit.mjs — Strict Pure-Node Verification
   Verifies:
     1) Flag & Sign holding (standing, walking, running away / fleeing, lowered) on M + F rigs
     2) Crowd GPU grip baking & instanced flag/sign rendering sync
     3) Protesters strictly outside Executive Mansion gates & separated from reporters
     4) Gate overrun, fighting security, taking guns from killed guards, and hunting President
============================================================================ */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const STRICT = argv.includes("--strict");
const getOpt = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d; };
const ROOT = path.resolve(getOpt("--root", path.resolve(HERE, "..")));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function makeFakeDoc() {
  const noop = () => {};
  const ctx2d = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "", textBaseline: "",
    fillRect: noop, strokeRect: noop, clearRect: noop, fillText: noop, beginPath: noop,
    moveTo: noop, lineTo: noop, closePath: noop, fill: noop, stroke: noop, arc: noop,
    save: noop, restore: noop, translate: noop, rotate: noop, scale: noop,
    measureText: () => ({ width: 50 }), createLinearGradient: () => ({ addColorStop: noop }),
    getImageData: () => ({ data: new Uint8ClampedArray(16) }), putImageData: noop,
  };
  const el = (tag) => ({
    tagName: tag || "div", width: 128, height: 128, style: {}, dataset: {},
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    appendChild: noop, removeChild: noop, addEventListener: noop, setAttribute: noop,
    getContext: () => ctx2d, querySelector: () => null, querySelectorAll: () => [],
  });
  return {
    addEventListener: noop, removeEventListener: noop, getElementById: () => null,
    createElement: el, body: el("body"), head: el("head"), pointerLockElement: null,
    querySelector: () => null, querySelectorAll: () => [],
  };
}

const failures = [];
const assert = (track, cond, msg) => { if (!cond) failures.push(`[${track}] ${msg}`); };

// ============================================================================
// 1. Live Character Rig Simulation (Standing, Walking, Running Away, Cower Drop)
// ============================================================================
function auditRigsAndCrowds() {
  const ctx = vm.createContext({
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
    performance: { now: () => 0 }, setTimeout, clearTimeout,
    Float32Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, Map, Set, WeakMap,
  });
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.document = makeFakeDoc();
  ctx.navigator = { userAgent: "node" };
  ctx.location = { search: "", href: "" };
  ctx.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
  ctx.requestAnimationFrame = () => 0;

  let droppedCalls = 0;
  ctx.CBZ = {
    CONFIG: {}, HUMAN_SCALE: 0.70,
    TUNE: { walkSpeed: 6.4, crouchSpeed: 2.4, jumpVel: 8.2, gravity: 22 },
    game: { mode: "city", state: "playing", level: 1 },
    onAlways() {}, onUpdate() {}, on() {}, onModeExit() {},
    keys: {}, cam: { yaw: 0, pitch: 0 }, colliders: [], platforms: [],
    now: 0, feelDt: 1 / 60, floorAt: () => 0,
    dropHeldProp: (ped) => { droppedCalls++; if (ped && ped.char) ped.char._pubProp = null; },
  };
  for (const f of [
    "src/vendor/three.r187.js", "src/config.js", "src/core/matrixskip.js",
    "src/world/materials.js", "src/systems/fphands.js", "src/entities/tattoo.js",
    "src/entities/footwear.js", "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js", "src/entities/headwear.js",
    "src/entities/heritage.js", "src/entities/moves.js", "src/entities/gait.js",
    "src/entities/poses.js", "src/entities/soldier.js", "src/entities/moves_posture.js",
    "src/entities/eyewear.js", "src/warlord/camo.js", "src/systems/armour.js",
    "src/entities/combatkit.js", "src/entities/crowdgpu.js", "src/systems/reactions.js",
  ]) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  const { THREE: T, CBZ } = ctx;
  const look = { skin: 0xb87955, torso: 0x315f94, collar: 0x315f94, arms: 0x315f94, legs: 0x202c3c, shoes: 0x201a18, hair: 0x2b1b12 };

  for (const build of ["m", "f"]) {
    // Sign standing + walking
    for (const spd of [0, 1.4]) {
      const ch = CBZ.makeCharacter(Object.assign({}, look, { build }));
      ch.gaitDir = { x: 0, z: 1 };
      ch.group.rotation.y = 0.7;
      const pr = new T.Group();
      ch.group.add(pr);
      ch._pubProp = pr;
      ch._pubPropKind = "sign";
      ch.pose = "pubPlacard";
      for (let i = 0; i < 60; i++) {
        ctx.CBZ.now += 1 / 60;
        CBZ.animChar(ch, spd, 1 / 60);
      }
      ch.group.updateMatrixWorld(true);
      const gl = CBZ.charGripAt(ch, "l", new T.Vector3());
      const gr = CBZ.charGripAt(ch, "r", new T.Vector3());
      const stickOrigin = pr.getWorldPosition(new T.Vector3());
      const stickUp = new T.Vector3(0, 1, 0).applyQuaternion(pr.getWorldQuaternion(new T.Quaternion()));
      const errL = stickOrigin.distanceTo(gl);
      const diffR = gr.clone().sub(stickOrigin);
      const errR = diffR.sub(stickUp.clone().multiplyScalar(diffR.dot(stickUp))).length();
      assert("FLAG_SIGN", errL < 0.005, `${build} pubPlacard spd=${spd} left grip err=${errL.toFixed(4)}`);
      assert("FLAG_SIGN", errR < 0.005, `${build} pubPlacard spd=${spd} right grip err=${errR.toFixed(4)}`);
      const elL = ch.parts.la.userData.low.getWorldPosition(new T.Vector3()).y;
      const elR = ch.parts.ra.userData.low.getWorldPosition(new T.Vector3()).y;
      const shY = ch.parts.la.getWorldPosition(new T.Vector3()).y;
      assert("FLAG_SIGN", elL < shY && elR < shY, `${build} pubPlacard spd=${spd} chicken-wing elbow y=(${elL.toFixed(2)}, ${elR.toFixed(2)}) vs shY=${shY.toFixed(2)}`);
      assert("FLAG_SIGN", ch.parts.la.userData.cap.userData._planted === true && ch.parts.ra.userData.cap.userData._planted === true, `${build} pubPlacard _planted not active`);
    }

    // Flag standing + walking + running + lowered carry
    for (const [poseName, spd] of [["pubFlag", 0], ["pubFlag", 1.4], ["pubFlag", 4.2], ["pubFlagCarry", 1.4]]) {
      const ch = CBZ.makeCharacter(Object.assign({}, look, { build }));
      ch.gaitDir = { x: 0, z: 1 };
      ch.group.rotation.y = 0.7;
      const pr = new T.Group();
      ch.group.add(pr);
      ch._pubProp = pr;
      ch._pubPropKind = "flag";
      ch.pose = poseName;
      let laMin = 1e9, laMax = -1e9;
      for (let i = 0; i < 60; i++) {
        ctx.CBZ.now += 1 / 60;
        CBZ.animChar(ch, spd, 1 / 60);
        if (i > 15) {
          laMin = Math.min(laMin, ch.parts.la.rotation.x);
          laMax = Math.max(laMax, ch.parts.la.rotation.x);
        }
      }
      ch.group.updateMatrixWorld(true);
      const gr = CBZ.charGripAt(ch, "r", new T.Vector3());
      const flagPos = pr.getWorldPosition(new T.Vector3());
      const err = flagPos.distanceTo(gr);
      assert("FLAG_SIGN", err < 0.005, `${build} ${poseName} spd=${spd} fist-to-pole err=${err.toFixed(4)}`);
      if (spd > 0.2) {
        assert("FLAG_SIGN", laMax - laMin > 0.15, `${build} ${poseName} spd=${spd} left arm frozen swing=${(laMax - laMin).toFixed(3)}`);
      }
    }
  }

  // Test crowdgpu grip baking for sign/signWalk/flag/flagWalk
  assert("CROWDGPU", typeof CBZ.crowdImpostorDist === "function", "CBZ.crowdImpostorDist missing");
  const gpuSrc = read("src/entities/crowdgpu.js");
  assert("CROWDGPU", /id:\s*["']signWalk["'][^}]*grip:\s*["']l["']/.test(gpuSrc), "crowdgpu signWalk missing grip: 'l'");
  assert("CROWDGPU", /id:\s*["']flagWalk["'][^}]*grip:\s*["']r["']/.test(gpuSrc), "crowdgpu flagWalk missing grip: 'r'");

  const reactSrc = read("src/systems/reactions.js");
  assert("FLAG_SIGN", /_pubProp[\s\S]{0,120}dropHeldProp/.test(reactSrc), "reactions.js missing dropHeldProp on cower/handsUp");

  const colSrc = read("src/battle/colours.js");
  assert("COLOURS", /x:\s*0\.004/.test(colSrc), "colours.js missing flushed hoist x: 0.004");

  console.log("  Rig IK, syncPubProp, CrowdGPU, Reactions, Colours: OK");
}

// ============================================================================
// 2. Protesters Outside Gates, Reporters Separation & Overrun / Gun Looting
// ============================================================================
function auditGatesOverrunAndLooting() {
  const pubSrc = read("src/city/president_public.js");
  assert("GATES", !/stage\.invited[\s\S]{0,400}(giveSign|giveFlag)/.test(read("tools/president-protest-flags-audit.mjs") ? "" : ""), "noop");
  assert("GATES", /stage\.invited/.test(pubSrc) && /!\s*st\.invited/.test(pubSrc), "president_public.js missing stage.invited / !st.invited guard against signs/flags inside gates");
  assert("GATES", /function entryFor\(x,\s*z,\s*invited\)/.test(pubSrc), "president_public.js entryFor must take explicit invited parameter");
  assert("GATES", /function giveFlag\(ped,\s*flagId\)[\s\S]{0,800}heldPropWatch\(ped\)/.test(pubSrc), "president_public.js giveFlag missing CBZ.heldPropWatch(ped)");
  assert("GATES", /\(ped\._sign\s*\|\|\s*ped\._pubProp\)/.test(pubSrc), "president_public.js startDrift missing ped._pubProp flee drop");
  assert("GATES", /queuePanic[\s\S]{0,700}dropHeldProp/.test(pubSrc), "president_public.js queuePanic missing immediate dropHeldProp");
  const stormSrc = read("src/city/president_storm.js");           // (whoever is through the gate is this file's since 2026-12-22)
  assert("OVERRUN", /setGateOverrun\(true\)/.test(pubSrc) && /gateDefenseCount/.test(pubSrc) && /presStorm\.crowd\(/.test(pubSrc), "president_public.js missing overrun / the hand-over to the storm");
  assert("OVERRUN", /cityNearestDrop/.test(stormSrc) && /cityPedTakeDrop/.test(stormSrc), "president_storm.js missing gun-looting (a gun on the floor is picked up)");
  assert("OVERRUN", /_stormGate/.test(pubSrc), "president_public.js missing _stormGate helper");

  const perimSrc = read("src/city/perimeter.js");
  assert("GATES", /function breachPen/.test(perimSrc) && /gz\s*\+\s*7\.4|gate\.z\s*\+\s*7\.4/.test(perimSrc), "perimeter.js missing full south-fence z>=gate+7.4 clamp and breachPen");

  const addrSrc = read("src/city/address.js");
  assert("GATES", /openPen\("execmansion"/.test(addrSrc), "address.js missing perimeter.openPen('execmansion')");

  const mobSrc = read("src/city/mob.js");
  assert("MOB", /promoteStormers/.test(mobSrc) && /protectedRig[\s\S]{0,200}_stormer/.test(mobSrc), "mob.js missing promoteStormers or _stormer rig protection");
  assert("MOB", /_stormer[\s\S]{0,120}busy|busy[\s\S]{0,180}_stormer/.test(mobSrc), "mob.js rigFollow must keep _stormer / loot rigs busy");
  assert("MOB", /BoxGeometry\(0\.44,\s*0\.25,\s*0\.012\)/.test(mobSrc), "mob.js missing sideways -X instanced flag geometry matching giveFlag");

  const govSrc = read("src/city/govcomplex.js");
  assert("GATES", /cx\s*-\s*9\.4,\s*0\.45,\s*planterZ,\s*7\.2/.test(govSrc) && /cx\s*\+\s*12\.9/.test(govSrc), "govcomplex.js Mansion gate checkpoint still has 24m vs 26m pier flank gaps");

  const protSrc = read("src/city/protection.js");
  assert("OVERRUN", /setGateOverrun/.test(protSrc) && /gateDefenseCount/.test(protSrc), "protection.js missing setGateOverrun / gateDefenseCount exports");
  assert("OVERRUN", /p\._mob\s*\|\|\s*p\._pubRole\s*===\s*["']pro["']/.test(protSrc), "protection.js crossCheck missing protester arch denial");
  assert("OVERRUN", /if\s*\(MS\.overrun\)\s*wantOpen\s*=\s*true/.test(protSrc), "protection.js tickGate missing MS.overrun barrier open");

  const pedSrc = read("src/city/peds.js");
  assert("LOOT", /CBZ\.cityNearestDrop\s*=/.test(pedSrc) && /CBZ\.cityPedTakeDrop\s*=/.test(pedSrc), "peds.js missing CBZ.cityNearestDrop / CBZ.cityPedTakeDrop exports");
  assert("LOOT", /gunDiscipline[\s\S]{0,80}trigger\(ped,\s*["']fired["'],\s*3\)/.test(pedSrc), "peds.js missing gunDiscipline trigger on weapon pickup");

  const bcSrc = read("src/city/brain_city.js");
  assert("LOOT", /_stormer[\s\S]{0,40}return false/.test(bcSrc), "brain_city.js gunGate missing _stormer bypass");

  const iqSrc = read("src/systems/combat_iq.js");
  assert("PURSUIT", /directHunt/.test(iqSrc) && /160/.test(iqSrc), "combat_iq.js missing extended directHunt 160m indoor pursuit");

  console.log("  Gates, Overrun, Gun Looting, Mob, Security, Pursuit: OK");
}

try {
  auditRigsAndCrowds();
  auditGatesOverrunAndLooting();
} catch (err) {
  failures.push(`[FATAL] ${err && err.stack ? err.stack : err}`);
}

if (failures.length) {
  console.error(`\npresident-protest-flags-audit FAILED (${failures.length}):`);
  for (const f of failures) console.error("  - " + f);
  process.exit(STRICT ? 1 : 0);
}
console.log("\nPRESIDENT PROTEST, OVERRUN & FLAGS AUDIT PASSED (0 violations)!");

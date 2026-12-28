#!/usr/bin/env node
// node tools/aimlock-check.mjs [--frontier] [--phone]
// Only tick weapon handling and the touch aim stage. Breathing, recoil,
// character movement and the chase camera are unrelated sources of movement.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const {CBZ:C, THREE:T, print, listeners, errors} = loadGame({frontier, device});
assert.equal(!!C.FRONTIER, frontier);
assert.equal(!!C.touchMode, device === "phone");
Object.assign(C.game, {mode:"city", state:"playing", cityHolstered:false, cityMeleeWeapon:null});
const root = new T.Group();
C.scene.add(root);
C.city.arena = {root, roads:[], lots:[], shopLots:[], groundHeightAt:()=>0};
C.player.pos.set(0,0,0);
C.unlockWeapon("sidearm", {select:true});
C.fpsResetWeapons();
assert.equal(C.currentGun().id, "sidearm");

// Old configurations and a candidate in the launcher's field of view must
// be harmless, even on a phone. A shot may still use a guided munition.
Object.assign(C.CONFIG, {AIM_LOCK_ASSIST:true, TOUCH_AIM_ASSIST:true});
const candidate = {n:1, arr:[{nx:0.03,ny:0.02,x:0.4,y:2,z:-12}]};
let vehicle = false, reads = 0;
C.lockonCandidateScreen = () => { reads++; return vehicle ? candidate : null; };
const ticks = C.always.filter(u => u.order === 52 || u.order === 54.6);
const ped = {group:new T.Group(), kind:"ped", hp:100};
ped.pos = ped.group.position;
root.add(ped.group);
const reset = () => {
  C.cam.yaw = C.cam.pitch = C.fps.fp = 0;
  C.camera.position.set(0,1.5,0);
  C.camera.rotation.set(0,0,0);
  C.camera.updateMatrixWorld();
};
let drift = 0, screen = 0, nearHits = 0;
const frame = () => {
  C.now += 1000/60;
  for (const u of ticks) u.fn(1/60);
  drift = Math.max(drift, Math.abs(C.cam.yaw), Math.abs(C.cam.pitch), Math.abs(C.fps.fp));
  const r = C.fpsReticleState();
  screen = Math.max(screen, Math.abs(r.x-50), Math.abs(r.y-50));
};
for (const fp of [false,true]) {
  C.fpsApplyView(fp);
  C.fpsSetAim(true);
  assert.equal(C.fps.active,fp);
  assert.ok(C.fpsArmed() && C.isADS());
  reset();
  C.cityPeds.push(ped);
  // A pedestrian walks through the old 26-degree cone and across the sight.
  for (let i=0; i<=60; i++) {
    ped.pos.set(3-i*0.1,0,-12);
    frame();
  }
  reset();
  ped.pos.set(0,0,-12);
  assert.equal(C.aimedActor(50)?.actor,ped);
  ped.pos.x = 0.70;
  if (C.aimedActor(50)?.actor === ped) nearHits++;
  // A ray outside the actual weapon radius should also miss at fire time.
  const shot = C.fpsTraceShot("sidearm",0,1,0,0,0,-1,{reach:16});
  if (shot.actor) nearHits++;
  C.cityPeds.pop();
  reset();
  vehicle = true;
  for (let i=0; i<15; i++) frame();
  vehicle = false;
}

let swipeRatio = 1;
if (device === "phone") {
  // Same finger motion before/after a vehicle crosses the sight.
  const swipe = (type, x) => {
    const t = {target:document.body,identifier:41,clientX:x,clientY:26};
    const e = {type,touches:[t],changedTouches:[t],target:t.target,preventDefault(){}};
    for (const [k,fn] of listeners) if (type === k) fn(e);
  };
  reset();
  swipe("touchstart",280);
  swipe("touchmove",300);
  const normal = C.cam.yaw;
  assert.ok(normal < 0, "a manual swipe must still turn the camera");
  vehicle = true;
  swipe("touchmove",320);
  swipeRatio = (C.cam.yaw-normal)/normal;
}
print(JSON.stringify({frontier,device,drift,screen,nearHits,reads,swipeRatio}));
assert.deepEqual(errors,[]);
assert.equal(drift,0,"actors and vehicles cannot steer the camera");
assert.equal(screen,0,"the reticle stays on the player's aim");
assert.equal(nearHits,0,"no camera-dependent padding for near misses");
assert.equal(reads,0,"the camera never consults missile candidates");
assert.ok(Math.abs(swipeRatio-1) < 1e-9,"the target cannot slow manual input");

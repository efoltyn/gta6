#!/usr/bin/env node
/* tools/crowd-car-check.mjs — A CAR AND A CROWD, in plain node.

   Page, 2026-12-22: a calm crowd at the Mansion's gate, and 97 of its people
   dead in the first minutes, 330 hurt, "car crash", nobody named. One car in
   eight of the ordinary traffic is dealt "reckless" and drove straight through;
   so did everything without the traffic's own flag: a police car on a call, an
   escort, a car somebody is being driven in.

   Loads the real entities/crowdstore.js + city/mob.js + city/carstrike.js. The
   car is a record like the game's, driven the way city/vehicles.js drives one:
   it wants its own speed back at 5 m/s^2 and asks the store every frame.
     A. every kind of driver who means no harm: nobody is hurt, he stands in
        front of them;
     (each of them close by, where people step out of a car's way, and `far`:
     past a hundred metres from the lens nobody does, and there they died)
     B. a car that does go in (you at the wheel, an attacker, one nobody steers):
        a handful dead, and it is stuck in them after a few metres.
     node tools/crowd-car-check.mjs [src root]     exit 0 = PASS, 1 = FAIL */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fakeDocument } from "./lib/fake-canvas.mjs";
const ROOT = new URL("../", import.meta.url), OLD = process.env.OLD_STORE;
const read = (f) => readFileSync(OLD && f.endsWith("crowdstore.js") ? OLD : new URL(f, ROOT), "utf8");
const fails = [];

function world(far) {
  let seed = 777; const M2 = Object.create(Object.getPrototypeOf(Math), Object.getOwnPropertyDescriptors(Math)); M2.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ctx = vm.createContext({ console, Math: M2, setTimeout, clearTimeout, performance, Date });
  ctx.window = ctx; ctx.self = ctx; ctx.document = fakeDocument(); ctx.navigator = { userAgent: "node" }; ctx.location = { search: "", href: "" };
  ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; ctx.addEventListener = () => {}; ctx.requestAnimationFrame = () => 0;
  vm.runInContext(read("src/vendor/three.r187.js"), ctx, { filename: "three" });
  const THREE = ctx.THREE, C = ctx.CBZ = { CONFIG: {}, game: { mode: "city" }, onUpdate() {}, onAlways() {}, onReset() {}, onModeEnter() {}, deviceClass: "phone", now: 0 };
  C.scene = new THREE.Scene(); C.floorAt = () => 0; C.cityPeds = []; C.cityCops = []; C.cityCars = [];
  C.player = { pos: new THREE.Vector3(0, 0, -40) };
  C.camera = new THREE.PerspectiveCamera(60, 0.6, 0.1, 2000); C.camera.position.set(0, 6, far ? -150 : -40); C.camera.lookAt(0, 1, 0); C.camera.updateMatrixWorld(true);
  C.cityKillPed = (p) => { if (p) { p.dead = true; p.hp = 0; } };
  // no rigs: every one of them is a row of the store, so every one is counted
  C.cityPostNpc = () => null; C.citySpawnCop = () => null; C.cityUnpostNpc = () => true; C.cityPaxAboard = (c) => !!c._pax;
  for (const f of ["src/systems/debris.js", "src/entities/crowdstore.js", "src/city/carstrike.js", "src/city/mob.js"]) vm.runInContext(read(f), ctx, { filename: f });
  return C;
}
/* a car comes down the avenue at `v` into the side of a protest of 1500 (it wants `v` back all the time) */
function drive(o, v, far, secs = 25) {
  const C = world(far), DT = 1 / 30;
  const id = C.mob.form({ at: { x: 0, z: 0 }, face: Math.PI, size: 1500, side: "opposition", kind: "protest", quiet: true, slogans: ["RESIGN"], violent: 0.05 });
  for (let i = 0; i < 60; i++) { C.crowds._step(DT); C.mob._step(DT); }
  const G = C.mob.group(id), n0 = G.rows.length; let minX = 1e9, z = 0;
  const S = C.crowds.S; for (const r of G.rows) minX = Math.min(minX, S.wx[r]);
  const mean = G.rows.reduce((a, r) => a + S.wz[r], 0) / n0; z = mean;
  const car = Object.assign({ pos: { x: minX - 45, y: 0, z }, heading: Math.PI / 2, v, vx: 0, vz: 0, dims: { width: 2, length: 4.6 }, baseV: v, group: { visible: true }, model: { name: "Sedan" }, stopT: 0 }, o);
  C.cityCars.push(car); if (o.player) C.player._vehicle = car;
  const dead0 = C.crowds.toll().dead; let into = null, first = null, least = 1e9, deepest = -1e9, engine = o._runaway || o.abandoned ? -1.2 : 5;
  for (let t = 0; t < secs; t += DT) {
    C.now += DT * 1000;
    if (car.stopT > 0 && !o.player) car.stopT -= DT; else car.v = Math.max(0, Math.min(v, car.v + engine * DT));
    car.vx = car.v; car.pos.x += car.v * DT;
    // city/vehicles.js runOver, the part about the crowds, word for word: the loss was its line until the store took it over
    if (car.v > 4) { const n = C.crowds.runOver(car.pos.x, car.pos.z, 1.8, car.v, { byPlayer: !!car.player && !car._pax, car }); if (n > 0 && !C.crowds.pays) car.v *= Math.max(0.7, Math.pow(0.94, n)); }
    C.crowds._step(DT); C.mob._step(DT);
    if (car.pos.x > minX - 2) { if (into == null) into = t; const T1 = C.crowds.toll(); if (first == null && T1.dead - dead0 + T1.hurt > 0) first = t; if (first != null && t - first < 5) least = Math.min(least, car.v); deepest = Math.max(deepest, car.pos.x - minX); }
  }
  const T = C.crowds.toll(), ev = C.crowds.events()[0] || {};
  return { dead: T.dead - dead0, hurt: T.hurt, trampled: ev.trampled | 0, deep: Math.round(deepest), least, v: car.v, n: n0, who: ev.car || null, by: ev.by || null };
}
const line = (name, r) => console.log(`${name.padEnd(46)} dead ${String(r.dead).padStart(3)}  hurt ${String(r.hurt).padStart(3)}  trampled ${String(r.trampled).padStart(3)}  ${r.dead + r.hurt ? "slowest in the five seconds after the first " + r.least.toFixed(1) + " m/s" : "at the end " + r.v.toFixed(1) + " m/s"}${r.who ? "  (" + r.who + ")" : ""}`);

console.log("A. a driver who means no harm");
const calm = {
  "the traffic": { ai: true }, "the traffic, dealt reckless": { ai: true, reckless: true, driver: { aggr: 0.95 } }, "a driver running from the police": { ai: true, pullover: 4, reckless: true },
  "a police car on a call": { ai: false, reckless: true, _pursuit: true, npcDriver: { name: "Officer" } }, "an escort's car": { ai: false, _motorcade: true, npcDriver: { name: "Agent" } },
  "a car with no flag at all": { ai: false }, "a car you are driven in": { ai: false, player: true, _pax: true },
};
for (const far of [false, true]) for (const k in calm) { const o = calm[k], r = drive(o, 12.5, far); line((far ? "  far: " : "  ") + k, r); if (r.dead || r.hurt) fails.push(k + ": " + r.dead + " dead, " + r.hurt + " hurt"); if (r.v > 3) fails.push(k + ": still doing " + r.v.toFixed(1) + " m/s"); }
console.log("B. one that goes in");
const bad = { "you, at 13 m/s, foot down": [{ player: true }, 13], "you, at 28 m/s, foot down": [{ player: true }, 28], "an attacker's car": [{ ai: true, _attackCar: true, npcDriver: { name: "a man" } }, 18], "nobody at the wheel": [{ abandoned: true, _runaway: true, wreckT: 9 }, 14] };
for (const far of [false, true]) for (const k in bad) { const r = drive(bad[k][0], bad[k][1], far); line((far ? "  far: " : "  ") + k, r); if (r.dead > 15) fails.push(k + ": " + r.dead + " dead"); if (r.dead + r.hurt < 2) fails.push(k + ": nobody was even hurt"); if (r.least > 2) fails.push(k + ": never below " + r.least.toFixed(1) + " m/s"); if (r.dead + r.hurt - r.trampled > 34) fails.push(k + ": it took down " + (r.dead + r.hurt - r.trampled)); }
console.log(fails.length ? "FAIL\n  " + fails.join("\n  ") : "PASS");
process.exit(fails.length ? 1 : 0);

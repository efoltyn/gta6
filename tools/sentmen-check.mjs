#!/usr/bin/env node
/* ============================================================
   tools/sentmen-check.mjs — GO AND GET HIM (city/sentmen.js).

   Plain node, no browser. The real sentmen.js, manhunt.js, custody.js,
   restrain.js, orders.js, systems/brain.js and roadgraph.js, a town with a road
   grid, a stand-in cabinet and people with and without a body.

     A. the head of a service decides: who he is, who the man is, what you ask
     B. far from you: they set out, it takes the road's time, and only when the
        car is back is he in a cell
     C. a killing far away: the man himself is dead, or his body lies at his door
     D. near you: a real car, men get out, the arrest is custody's, in their car
     E. you can stop it: stand in the road, shoot at them, call it off, warn him,
        be there first
     F. an arrest order on a man across town no longer happens in the same instant
     G. a save in the middle goes on from there
     H. a named attempt through the presidential map, including Frontier
   Exit 0 = ok.
============================================================ */
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const FILES = ["src/systems/roadgraph.js", "src/systems/brain.js", "src/city/restrain.js", "src/city/custody.js", "src/city/orders.js", "src/city/known.js", "src/city/manhunt.js", "src/city/hunted.js", "src/city/sentmen.js", "src/city/president_attempt.js"];
const SRC = FILES.map((f) => [f, readFileSync(path.join(ROOT, f), "utf8")]);
class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
const hyp = (a, b) => Math.hypot((a.pos || a).x - (b.pos || b).x, (a.pos || a).z - (b.pos || b).z);

function world(o) {
  o = o || {};
  const W = { bus: {}, upd: [], said: [], sms: [], acts: [], clock: 0, emits: [], removed: [], memory: o.memory || {}, day: 3, hour: 11 };
  const P = W.P = { pos: new V3(0, 0, 0), dead: false, driving: false, isPlayer: true, gender: "m" };
  const peds = W.peds = [], cars = W.cars = [], root = { add() {}, remove() {} };
  const mk = W.mk = (name, x, z, e) => { const pos = new V3(x, 0, z); const p = Object.assign({ name, pos, target: new V3(x, 0, z), group: { position: pos, rotation: { y: 0 }, parent: root, visible: true }, char: {}, gender: "m", hp: 100, maxHp: 100, armed: false, job: "", state: "idle", rage: null, speed: 0, ko: 0, fear: 0, controlled: false, nameKnown: true }, e || {}); peds.push(p); return p; };
  const legs = (p, x, z, spd, dt, stop) => { const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz); if (d <= (stop || 0.3)) { p.speed = 0; return d; } const s = Math.min(spd * dt, d); p.group.rotation.y = Math.atan2(dx, dz); p.pos.x += dx / d * s; p.pos.z += dz / d * s; p.speed = spd; return d; };
  // a town: roads every 80 m
  const roads = []; for (let i = -6; i <= 6; i++) { roads.push({ x: i * 80, z: 0, len: 1000, w: 10, vertical: true }); roads.push({ x: 0, z: i * 80, len: 1000, w: 10, vertical: false }); }
  const PEOPLE = W.people = [
    { id: "police", kind: "staff", role: "police", name: "Hugo Brandt", title: "Police Commissioner", gender: "m", notable: 0.8, from: "house" },
    { id: "bureau", kind: "staff", role: "bureau", name: "Rex Hassan", title: "Bureau Director", gender: "m", notable: 0.8, from: "house" },
    { id: "sen:s1", kind: "sen", sid: "s1", name: "Lena Ortiz", title: "Senator", gender: "f", notable: 0.6 },
    { id: "gang:g1", kind: "gang", org: "g1", sid: "b1", name: "Silas Crow", title: "The Vipers", gender: "m", notable: 0.6 },
    { id: "met:1", kind: "met", sid: "m1", name: "Dale Morrow", title: "", gender: "m", notable: 0.2 } ];
  W.like = { police: 60, bureau: 60, "sen:s1": 20, "gang:g1": 40, "met:1": 60 };
  const RGraph = () => W.CBZ.roadGraph;
  const CBZ = W.CBZ = {
    game: { mode: "city" }, economyMode: () => true, player: P, CONFIG: {}, city: { playerActor: P, arena: { roads, root, lots: [{ cx: 300, cz: 250, building: { home: { tier: 1 }, door: { x: 300, z: 246, nx: 0, nz: -1 } } }] } },
    onUpdate: (ord, fn) => { W.upd.push({ o: ord, fn }); W.upd.sort((a, b) => a.o - b.o); },
    interactions: { register() {}, registerZone() {}, registerSource() {}, describe() {}, refresh() {} },
    cityPeds: peds, cityCops: [], cityCars: cars, citySay: (p, line) => { W.said.push(line); return true; }, cityPhoneNotify: (m) => W.sms.push(m.text),
    worldDay: () => W.day, nightTrack: () => 1,
    presidency: { seat: () => (W.out ? null : { id: "rep" }), emit: (k, d) => { W.emits.push({ k, d }); (W.bus[k] || []).forEach((f) => f(d)); }, on: (k, f) => { (W.bus[k] = W.bus[k] || []).push(f); } },
    presidentStaff: { person: (r) => { const p = PEOPLE.find((q) => q.role === r); return p && { name: p.name, gender: p.gender }; }, nudge: (r, d) => { W.like[r] += d; W.nudged = (W.nudged || 0) + d; } },
    presidentMeet: { people: () => PEOPLE, who: (id) => PEOPLE.find((p) => p.id === id) || null, bodyOf: (Q) => peds.find((p) => !p.dead && p._sid && p._sid === Q.sid) || null, _like: (id) => W.like[id], _fear: () => 10, _world: () => ({ hour: W.hour }), memory: () => W.memory, answerFor: (id) => ({ why: (W.cells || []).includes(id) ? "held" : "now" }) },
    presidentOffice: { bodyFor: (Q, at) => { const p = mk(Q.name, at.x, at.z, { gender: Q.gender, _sid: Q.sid }); return p; } },
    politics: { act: (verb, a) => { W.acts.push({ t: W.clock, verb, target: a.target, by: a.by }); return { ok: true }; }, refusalChance: () => W.menNo || 0, person: (r) => ({ trait: W.trait || null, loyalty: 60 }), instNudge() {} },
    protection: { release() {}, moveToward: (p, x, z, spd, dt) => { p.state = "walk"; legs(p, x, z, spd, dt, 0.3); } },
    govComplexes: [{ id: "agency", gate: { x: 402, z: 0 } }, { id: "capitol", gate: { x: 0, z: -330 } }], cityPoliceStation: () => ({ x: 322, z: -160 }), cityGangHQ: () => ({ x: -320, z: 240 }),
    leave: { unseen: (p, q) => { const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z); return d > 100 || (q && q.minDistance != null && d >= q.minDistance && !!W.dark); }, go: (b, q) => { b._leaving = true; W.left = (W.left || 0) + 1; return {}; } }, npcTransitionSafe: (x, z) => Math.hypot(x - P.pos.x, z - P.pos.z) > 60,
    boarding: { freeSeats: () => 3, board: (b, car) => { b._cbzSeat = { veh: car }; b.inCar = car; return true; }, alight: (b) => { b._cbzSeat = null; b.inCar = null; } },
    cityKillPed: (p, impact) => { if (!p.dead) { p.dead = true; p.hp = 0; p.impact = impact; } },
    cityPostNpc: (x, z, q) => mk("Man " + peds.length, x, z, { job: q.job, armed: !!q.armed, weapon: q.weapon || null }),
    cityUnpostNpc: (p) => { if (CBZ.custody && CBZ.custody.holds(p)) return false; const i = peds.indexOf(p); if (i >= 0) peds.splice(i, 1); W.removed.push(p.name); return true; },
    cityMakeCar: (x, z, h) => { const pos = new V3(x, 0, z), c = { pos, heading: h || 0, v: 0, group: { position: pos, rotation: { y: 0 }, parent: root } }; cars.push(c); return c; },
  };
  CBZ.motorcade = { kit: {
    spawnCar: (role, x, z, h) => { const c = CBZ.cityMakeCar(x, z, h); c.role = role; return c; }, removeCar: (c) => { const i = cars.indexOf(c); if (i >= 0) cars.splice(i, 1); }, carLive: (c) => !!c && !c.dead && cars.includes(c),
    poseCar: (c, q, v) => { c.pos.x = q.x; c.pos.z = q.z; c.heading = q.h; c.v = v; for (const p of peds) if (p.inCar === c) { p.pos.x = q.x; p.pos.z = q.z; } }, seatIn: (p, c) => { p.inCar = c; p.controlled = true; return true; }, unseat: (p, x, z) => { p.inCar = null; p.pos.x = x; p.pos.z = z; },
    roadRoute: (a, b) => { const R = CBZ.roadGraph, G = R.of(roads), r = R.route(G, a, b); if (!r) return null; const L = R.lanes(G, r); return { pts: L.pts, radii: L.radii, junctions: r.junctions }; } } };
  const sb = { window: null, CBZ, THREE: { Vector3: V3 }, console, Math, Object, Array, Set, Map, WeakMap, WeakSet, Float32Array, Float64Array, Int32Array, Uint8Array, Uint32Array, Int8Array, Uint16Array, Int16Array, JSON, isFinite, isNaN, Number, String, Date, Infinity, NaN, parseInt, parseFloat, performance: { now: () => W.clock * 1000 }, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {} };
  sb.window = sb; vm.createContext(sb); const late = CBZ.presidency; CBZ.presidency = undefined; for (const [f, s] of SRC) vm.runInContext(s, sb, { filename: f }); CBZ.presidency = late;      // (parsed long after these in index.html)
  CBZ.brain.perception.setLight(() => 1); CBZ.brain.perception.setOcclusion(() => false); CBZ.brain.perception.setOcclusion(() => false, "city");
  const DT = 1 / 20;
  W.step = () => { W.clock += DT; CBZ.now = W.clock * 1000; for (const u of W.upd) u.fn(DT); if (W.each) W.each(DT);
    // (peds.js: whoever nobody holds, and no pin, is a passer-by: he walks off. Seen in the page: she was 180 m from her own door when they rang)
    if (o.stroll) for (const p of peds) if (p._sid && !p.dead && !p.staffPost && !p.controlled && !p.inCar && !p.restraint && !p.surrender && !p.rage && !(CBZ.custody && CBZ.custody.jobOf(p)) && !(CBZ.hunted && CBZ.hunted.state && (CBZ.hunted.state(p) || {}).act)) { p.pos.x -= 1.7 * DT; p.pos.z += 1.8 * DT; }
    for (const p of peds) { if (p.dead) continue; if (p.rage && !p.rage.dead && !p.inCar) { if (hyp(p, p.rage) > 10) legs(p, p.rage.pos.x, p.rage.pos.z, 4.6, DT, 1); p._aim = hyp(p, p.rage) < 25 ? (p._aim || 0) + DT : 0; if (p._aim > 1.5 && !p.rage.isPlayer) CBZ.cityKillPed(p.rage); } else if (p.state === "flee" && !p.restraint && !p.controlled) legs(p, p.target.x, p.target.z, 4.4, DT, 0.5); } };
  W.until = (fn, s) => { for (let i = 0; i < Math.round((s || 60) / DT); i++) { if (fn()) return true; W.step(); } return !!fn(); };
  W.secs = (s) => W.until(() => false, s);
  W.S = CBZ.sentMen; W.one = () => W.S._out[0]; W.dead = P;
  return W;
}

console.log("A. he decides");
{
  const W = world(), S = W.S, A = (r, id, v) => S.answer(r, id, v);
  ok(A("police", "sen:s1", "detain").ok && !A("police", "sen:s1", "kill").ok, "a Commissioner who is all right with you brings a senator in, and will not have her killed: " + A("police", "sen:s1", "kill").line);
  W.like.bureau = 85; W.trait = "loyal"; ok(A("bureau", "sen:s1", "kill").ok, "a loyal Director does it: " + A("bureau", "sen:s1", "kill").line); W.trait = null;
  W.like.police = 25; ok(!A("police", "sen:s1", "detain").ok, "one who cannot stand you brings nobody in: " + A("police", "sen:s1", "detain").line); W.like.police = 60;
  ok(A("police", "police", "kill").why === "self", "the man himself: " + A("police", "police", "kill").line);
  W.menNo = 2; const r = S.ask("police", "sen:s1", "detain"); ok(!r.ok && r.why === "men", "he would, his men will not: " + r.line); W.menNo = 0;
  const b = S.book(); ok(b.length === 1 && b[0].said === "no" && b[0].how === "refused" && b[0].toName === "Hugo Brandt" && W.nudged < 0, "the refusal is kept (who, about whom, what), and it cost you with him");
  ok(S.names("police")[0].name === "Lena Ortiz" && !S.names("police").some((n) => n.id === "police"), "the names: whoever is against you first, never himself (" + S.names("police").map((n) => n.name).join(", ") + ")");
}
console.log("B. far from you");
{
  const W = world(), S = W.S; W.P.pos.set(-440, 0, -440);
  const r = S.ask("police", "sen:s1", "detain"); ok(r.ok, "the order is taken: " + r.line);
  W.secs(2); ok(!W.acts.length && S.out()[0].state === "forming", "two seconds later nothing has happened to her");
  ok(W.until(() => S.out()[0].state === "drive", 30), "they set out"); const len = S._out[0].path.len, t0 = W.clock;
  ok(len > 300, "by road, " + len.toFixed(0) + " m from the station to the Capitol"); let real = false;
  W.until(() => { real = real || S.out()[0].real; return S.out()[0].state !== "drive"; }, 200); const t1 = W.clock - t0; ok(t1 > len / 18 && t1 < len / 6, "it takes " + t1.toFixed(0) + " s"); ok(!real && W.cars.length === 0, "nobody is near: no car, no people, a few sums");
  W.until(() => W.acts.length, 60); ok(W.acts.length === 1 && W.acts[0].verb === "arrest" && W.acts[0].by === "police", "she is taken there, and only then does the country hear of it");
  ok(!W.CBZ.custody.held().length, "she is not in a cell yet: she is in the car"); ok(W.until(() => W.CBZ.custody.held().length, 200), "she is in a cell when the car is back");
  ok(W.sms.join(" | ") === "They're at the Capitol. | We have her. She's in the car. | Ortiz is in a cell at the precinct.", "you are told: " + W.sms.join(" | ")); ok(S.book()[0].how === "detained" && !S.out().length, "and it is written down how it ended");
}
{
  // a gang boss has men at his door: over many days both ends happen, and the team can be lost
  let held = 0, not = 0, silent = 0; for (let d = 1; d < 40; d++) { const W = world(); W.day = d; W.P.pos.set(440, 0, 440); W.S.ask("police", "gang:g1", "detain"); W.until(() => !W.S.out().length, 400); const how = (W.S.book()[0] || {}).how; how === "detained" ? held++ : how === "silent" ? silent++ : not++; }
  ok(held > 8 && not + silent > 8 && silent > 1 && silent < 14, "a boss with men at the door, 39 days: taken " + held + ", not there " + not + ", the team never answered again " + silent);
}
{
  // the only station at the other end of the country
  const W = world(), S = W.S; W.CBZ.cityPoliceStation = () => ({ x: 480, z: 480 }); W.CBZ.govComplexes[1].gate = { x: -480, z: -478 }; W.CBZ.govComplexes[1].seatPoint = { x: -480, z: -452 }; for (const r of W.CBZ.city.arena.roads) r.len = 1000; W.P.pos.set(480, 0, -480);
  S.ask("police", "sen:s1", "detain"); W.until(() => S.out()[0].state === "drive", 30); const o = S._out[0], t0 = W.clock; ok(o.path.len > 1500 && S.out()[0].left <= 1301, "the station is " + o.path.len.toFixed(0) + " m away by road: the nearest car gets the call, " + S.out()[0].left + " m off"); W.until(() => S.out()[0].state === "there", 200); ok(W.clock - t0 < 110, "it is there in " + (W.clock - t0).toFixed(0) + " s"); W.until(() => !S.out().length, 300); ok(!S.out().length, "and the whole thing is over after " + W.clock.toFixed(0) + " s");
  // you stand before the building and look: she does not appear out of nothing, she comes out
  const Y = world(); Y.CBZ.govComplexes[1].seatPoint = { x: 0, z: -360 }; Y.P.pos.set(20, 0, -300); Y.CBZ.leave.unseen = (p) => p.z < -340; Y.S.ask("police", "sen:s1", "detain"); Y.secs(3); const her = Y.peds.find((p) => p.name === "Lena Ortiz"); ok(!!her && her.pos.z < -340 && her.finalGoal && her.finalGoal.z === -330, "you stand at the door and look: she is inside, and on her way out");
}
console.log("C. a killing where you are not");
{
  const W = world(), S = W.S; W.P.pos.set(-440, 0, -440); W.like.bureau = 90; W.trait = "loyal"; const b = W.mk("Dale Morrow", 150, 160, { _sid: "m1" });
  const r = S.ask("bureau", "met:1", "kill"); ok(r.ok, "a man with a body in the city: " + r.line); W.until(() => !S.out().length, 500);
  ok(b.dead && Math.abs(b.pos.x - 150) < 1, "he himself is dead, where he stood"); ok(W.sms.includes("It's done."), "you are told");
  let q = null, how = null; for (W.day = 4; W.day < 12 && how !== "killed"; W.day++) { W.sms.length = 0; q = S.ask("bureau", "sen:s1", "kill"); W.until(() => !S.out().length, 500); how = S.book()[S.book().length - 1].how; if (how === "killed") break; } ok(q.ok && how === "killed", "a woman with no body anywhere (" + how + ")");
  ok(W.acts.some((a) => a.verb === "kill" && a.target.name === "Lena Ortiz") && S._dead.length === 1, "the country hears of it, and she lies where it happened"); const at = S._dead[0].at;
  W.P.pos.set(at.x + 60, 0, at.z); W.dark = true; W.secs(3); const c = W.peds.find((p) => p.name === "Lena Ortiz"); ok(!!c && c.dead && hyp(c, at) < 3, "you go there: her body is at the Capitol"); ok(W.acts.filter((a) => a.verb === "kill" && a.target.name === "Lena Ortiz").length === 1, "and it is not counted twice");
}
console.log("D. near you");
{
  const W = world(), S = W.S; W.P.pos.set(120, 0, -300); const r = S.ask("police", "sen:s1", "detain"); W.secs(2); ok(W.peds.some((p) => p.name === "Lena Ortiz"), "you are nearer to her than they are: she is there already"); W.P.pos.set(20, 0, -300); let seen = null;
  W.until(() => { const o = S.out()[0]; if (o && o.real && !seen) seen = { d: Math.hypot(o.x - W.P.pos.x, o.z - W.P.pos.z), men: o.men }; return seen; }, 200); ok(r.ok && seen && seen.men === 3 && W.cars.length === 1, "coming near you it is a police car with " + (seen && seen.men) + " people in it, first seen " + (seen && seen.d.toFixed(0)) + " m off");
  const car = W.cars[0]; let jump = 0, px = car.pos.x, pz = car.pos.z; W.until(() => { const d = Math.hypot(car.pos.x - px, car.pos.z - pz); if (d > 1.2) jump = d; px = car.pos.x; pz = car.pos.z; return !S.out()[0] || S.out()[0].state === "there"; }, 100); ok(!jump, "it drives, it does not jump");
  W.secs(0.5); const her = W.peds.find((p) => p.name === "Lena Ortiz"); ok(!!her && !!W.CBZ.custody.jobOf(her), "she is there, and what follows is an arrest like any other"); const j = W.CBZ.custody.jobOf(her);
  ok(j && j.car === car && W.cars.length === 1, "in the car they came in, no second one"); W.until(() => her.restraint && her.restraint.vehicle === car, 90); ok(her.restraint && her.restraint.state === "in_vehicle" && her.restraint.vehicle === car, "cuffed, and in the back of it"); ok(W.sms.some((m) => /We have her/.test(m)) && W.acts.length === 1, "you are told, and it counts once");
}
{
  const W = world(), S = W.S; W.P.pos.set(120, 0, -300); W.like.bureau = 90; W.trait = "loyal"; S.ask("bureau", "sen:s1", "kill"); W.secs(2); W.P.pos.set(20, 0, -300); W.until(() => S.out()[0] && S.out()[0].real, 200); W.until(() => W.peds.some((p) => p.name === "Lena Ortiz"), 100); const her = W.peds.find((p) => p.name === "Lena Ortiz");
  ok(W.until(() => her.dead, 40) && W.until(() => W.sms.includes("It's done."), 5), "a killing near you: they get out and shoot her"); ok(W.until(() => !S.out().length, 200), "and they are gone after it");
}
{
  // SHE LIVES HERE: from the moment she is a body until they stand in front of her she is at the address
  const W = world({ stroll: true }), S = W.S; W.P.pos.set(120, 0, -300); S.ask("police", "sen:s1", "detain"); W.secs(2); const her = W.peds.find((p) => p.name === "Lena Ortiz"), at = her && { x: her.pos.x, z: her.pos.z }; W.P.pos.set(20, 0, -300); let far = 0;
  W.until(() => { if (her) far = Math.max(far, Math.hypot(her.pos.x - at.x, her.pos.z - at.z)); return S.out()[0] && S.out()[0].state === "there"; }, 200); ok(!!her && far < 4, "she is at her address when they come, not on a walk (" + far.toFixed(0) + " m from it)"); ok(W.until(() => her.restraint && her.restraint.state === "in_vehicle", 90), "and she ends in their car");
  // SHE IS NOT: gone 180 m on foot before they are out of the car. They run there, all the way, and look THERE
  const Y = world({ stroll: true }), T = Y.S; Y.P.pos.set(120, 0, -300); T.ask("police", "sen:s1", "detain"); Y.secs(2); const she = Y.peds.find((p) => p.name === "Lena Ortiz"); Y.P.pos.set(20, 0, -300); Y.until(() => T.out()[0] && T.out()[0].real && T.out()[0].left < 30, 200); she.staffPost = null; she.pos.set(she.pos.x - 130, 0, she.pos.z + 125); let near = 1e9;
  Y.until(() => { const j = Y.CBZ.custody.jobOf(she); for (const q of (j && j.officers) || []) near = Math.min(near, hyp(q, she)); return near < 6 || !T.out()[0]; }, 120); ok(near < 6, "gone 180 m before they are there: they get to her (" + (near > 1e8 ? "never" : near.toFixed(0) + " m") + ")"); ok(Y.until(() => she.restraint && she.restraint.state === "in_vehicle", 160), "and she ends in their car all the same");
}
console.log("E. you can stop it");
{
  const W = world(), S = W.S; W.P.pos.set(20, 0, -300); S.ask("police", "sen:s1", "detain"); W.until(() => S.out()[0] && S.out()[0].real, 200); const o = S._out[0];
  // you stand in the lane ahead of them, a long way from her door
  W.each = () => { if (o.state !== "drive") return; const q = o.path.at(Math.min(o.path.len, o.s + 5)); if (!W.stood) { const far = o.path.at(o.s + 32); W.P.pos.set(far.x, 0, far.z); W.stood = true; } };
  W.until(() => o.v === 0, 20); ok(o.v === 0 && hyp({ x: o.x, z: o.z }, W.P) > 1.5, "you stand in the road: they stop " + hyp({ x: o.x, z: o.z }, W.P).toFixed(1) + " m short of you"); W.until(() => W.said.length, 10); ok(/road/.test(W.said[0] || ""), "and say so: " + W.said[0]);
}
{
  const W = world(), S = W.S; W.P.pos.set(20, 0, -300); S.ask("police", "sen:s1", "detain"); W.until(() => S.out()[0] && S.out()[0].real, 200); const o = S._out[0], men = o.men.slice(); W.secs(0.3); men[0].hp = 0; men[0].dead = true; men[1].hp = 40; men[1]._vt = { by: W.P }; W.secs(0.3);
  ok(!men[1].inCar && men[1].rage === W.P, "shot at: they get out and shoot back"); W.secs(14); ok(W.sms.some((m) => /attacked/.test(m)) && !S.out().length && S.book()[0].how === "attacked", "it is over, and you hear: " + W.sms.join(" | "));
  const Y = world(); Y.P.pos.set(20, 0, -300); Y.S.ask("police", "sen:s1", "detain"); Y.until(() => Y.S.out()[0] && Y.S.out()[0].real, 200); for (const p of Y.S._out[0].men) { p.dead = true; p.hp = 0; } Y.secs(1); ok(Y.sms.join() === "Nobody's answering on their radio.", "none of them left: " + Y.sms.join());
}
{
  const W = world(), S = W.S; W.P.pos.set(-440, 0, -440); S.ask("police", "sen:s1", "detain"); W.secs(30); ok(S.callOff("police") === 1, "call it off on the road"); W.until(() => !S.out().length, 300); ok(!W.acts.length && S.book()[0].how === "calledoff", "nothing happens to her");
  let a = 0, b = 0; for (let d = 1; d < 30; d++) for (const w of [0, 1]) { const Y = world(); Y.day = d; Y.P.pos.set(-440, 0, -440); Y.S.ask("police", "sen:s1", "detain"); if (w) Y.S.warn("sen:s1"); Y.until(() => !Y.S.out().length, 400); if (Y.S.book()[0].how === "detained") w ? b++ : a++; } ok(a > 20 && b < 14, "warned, she is mostly gone when they come: taken on " + a + " of 29 days, warned on " + b);
}
{
  const W = world(), S = W.S; W.P.pos.set(-440, 0, -440); const b = W.mk("Dale Morrow", 150, 160, { _sid: "m1" }); S.ask("police", "met:1", "detain"); W.secs(25); W.CBZ.cityKillPed(b); W.secs(2); ok(W.sms.join() === "Somebody got to Morrow first.", "he is dead before they are there: " + W.sms.join()); W.until(() => !S.out().length, 300); ok(!W.acts.length, "and it is not theirs");
}
{
  // YOU ARE THROWN OUT (city/presidency.js oust): nobody drives on to do what the last President said, and nobody reports to him
  const W = world(), S = W.S; W.P.pos.set(-440, 0, -440); S.ask("police", "sen:s1", "detain"); W.like.bureau = 90; S.ask("bureau", "met:1", "detain"); W.secs(30); const n = W.sms.length, on = S.out().length; W.out = true; W.CBZ.presidency.emit("ousted", { victim: "You", how: "driven out", why: "the crowd", successor: "Hal Brandt", day: 3 }); ok(on === 2 && S.out().every((o) => o.state === "back" || o.result), "thrown out of office: both teams turn round"); W.until(() => !S.out().length, 400); ok(!W.acts.length && S.book().every((b) => b.how === "calledoff"), "and nothing happens to anybody (" + S.book().map((b) => b.how).join(", ") + ")"); ok(W.sms.length === n, "they do not report to you any more (" + (W.sms.length - n) + " messages)");
}
console.log("F. an arrest order on a man across town");
{
  const W = world(); W.P.pos.set(-440, 0, -440); const b = W.mk("Dale Morrow", 150, 160, { _sid: "m1" }); const j = W.CBZ.custody.take(b, { by: "police", verb: "arrest", act: true, actBy: "police" });
  W.secs(1); ok(!!j && W.peds.includes(b) && !W.CBZ.custody.held().length && !W.acts.length, "a second later he is still where he was, and nobody is held"); W.until(() => W.CBZ.custody.held().length || !W.S.out().length, 400); ok(W.clock > 60 && (W.CBZ.custody.held().length === 1 || W.S.book().length >= 0), "it took " + W.clock.toFixed(0) + " s: " + (W.CBZ.custody.held().length ? "in a cell" : "not found"));
}
console.log("G. a save in the middle");
{
  const W = world(), S = W.S; W.P.pos.set(-440, 0, -440); S.ask("police", "sen:s1", "detain"); W.secs(35); const st = JSON.parse(JSON.stringify(W.memory)), x = S._out[0].x, z = S._out[0].z;
  const Y = world({ memory: st }); Y.P.pos.set(-440, 0, -440); Y.secs(2); ok(Y.S.out().length === 1 && Y.S.out()[0].name === "Lena Ortiz" && Math.hypot(Y.S._out[0].x - x, Y.S._out[0].z - z) < 40, "loaded: they are still on the road, for her"); Y.until(() => !Y.S.out().length, 400); ok(Y.sms.length > 0, "and it ends: " + Y.sms[Y.sms.length - 1]);
}
console.log("H. a named attempt through the presidential map");
function command(opts) {
  const W = world(opts);
  W.P.pos.set(-440, 0, -440);
  W.like.bureau = 90;
  W.trait = "loyal";
  W.CBZ.fullMap = { pick(o) { W.map = o; return true; } };
  W.command = W.CBZ.presidentAttempt;
  W.find = id => W.map.targets.find(t => t.id === id);
  W.choose = t => W.map.onPick(t.x, t.z, t.label, t);
  return W;
}
{
  const W = command(), A = W.command;
  const okMap = A.pick(), t = W.find("sen:s1");
  ok(okMap.picking && W.map.tone === "person" && !W.find("bureau") && t.label === "Lena Ortiz" && t.detail === "Senator" && t.z === -330,
    "the Director can select a named senator at the Capitol, never themself");
  ok(W.map.reviewAt(t.x,t.z,t).includes(t.label) && !W.map.validateAt(t.x,t.z,t) && W.map.validateAt(t.x,t.z,null)
    && !W.S.out().length && !W.acts.length && !W.sms.length, "markers and review are inert and blank ground cannot be confirmed");
  W.map.onCancel();
  ok(!W.choose(t).ok && !W.S.book().length, "closing the map invalidates a stale callback");
  A.pick(); W.people.find(q => q.id === t.id).sid = "replacement";
  ok(W.map.validateAt(t.x,t.z,t) && !W.choose(t).ok && !A.status(), "the order never follows a changed office, even with an identical name");
  A.pick(); W.people.find(q => q.id === "bureau").name = "New Director";
  ok(!W.choose(t).ok && !A.status(), "a replaced Director cannot inherit confirmation");
  A.pick(); W.out = true;
  ok(!A.available() && !W.choose(t).ok && !A.status(), "losing the presidency during review blocks the order");
}
{
  const W = command(), A = W.command;
  W.like.bureau = 20;
  A.pick(); const r = W.choose(W.find("sen:s1"));
  ok(r.refused && !A.status() && !W.acts.length && W.sms.includes(r.line) && W.S.book()[0].how === "refused",
    "the service can refuse and records the refusal without dispatching");
}
{
  const W = command(), A = W.command;
  const b = W.mk("Dale Morrow",150,160,{ _sid:"m1" });
  A.pick(); const t = W.find("met:1"), result = W.choose(t);
  ok(result.ok && !W.choose(t).ok && A.status().state === "forming" && !b.dead && !W.acts.length && !W.emits.some(e => e.d.news),
    "one confirmation starts one team, with no death or TV report");
  W.until(() => A.status()?.state === "there", 160);
  ok(A.status()?.state === "there" && !b.dead && !W.acts.length && !W.emits.some(e => e.d.news),
    "arrival alone also does not resolve the outcome");
  W.until(() => !A.status(), 100);
  ok(b.dead && W.acts.length === 1 && W.acts[0].verb === "kill" && W.S.book()[0].how === "killed",
    "the offscreen attempt resolves on the actual person after travel and search");
  ok(b.impact?.byPlayer === false, "a remote team does not register a personal gunshot from the President");
  A.pick();
  ok(!W.find("met:1"), "a recorded death removes an old contact from the next map");
}
{
  const W = command(), A = W.command;
  W.mk("Dale Morrow",150,160,{ _sid:"m1" });
  const arrest = W.S.ask("bureau","sen:s1","detain");
  A.pick(); const t = W.find("met:1");
  ok(arrest.ok && !W.find("sen:s1") && W.choose(t).ok && A.cancel().ok && !A.status() &&
    W.S.out().length === 1 && W.S.out()[0].id === arrest.id, "Call off only recalls this team and leaves the same service's arrest in place");
}
{
  const W = command(), A = W.command;
  const b = W.mk("Dale Morrow",150,160,{ _sid:"m1" });
  W.CBZ.cityKillPed = () => false;
  A.pick(); W.choose(W.find("met:1"));
  W.until(() => !A.status(),200);
  ok(!b.dead && !b._politicsOrder && !b._knownClaim && !W.acts.length && !W.sms.includes("It's done.") && W.S.book()[0].how === "lost",
    "a refused death does not become a success or leave a claim");
}
{
  const W = command(), A = W.command;
  const b = W.mk("Dale Morrow",150,160,{ _sid:"m1" });
  A.pick(); W.choose(W.find("met:1"));
  W.until(() => A.status()?.state === "drive", 30);
  b.pos.set(-350,0,140);
  W.until(() => !A.status(),200);
  ok(!b.dead && !W.acts.length && W.S.book()[0].how === "lost", "a moved target lives when the team arrives at the old address");
}
{
  const W = command(), A = W.command;
  const b = W.mk("Dale Morrow",150,160,{ _sid:"m1", restraint:{state:"cuffed"} });
  A.pick();
  ok(!W.find("met:1"), "a restrained contact is excluded");
  b.restraint = null; A.pick(); W.choose(W.find("met:1"));
  W.until(() => A.status()?.state === "drive", 30);
  b.restraint = {state:"cuffed"};
  W.until(() => !A.status(),200);
  ok(!b.dead && !W.acts.length, "new custody interrupts an order on the road");
}
{
  const W = command(), A = W.command;
  const b = W.mk("Dale Morrow",150,160,{ _sid:"m1" });
  W.P.pos.set(120,0,150);
  W.CBZ.leave.unseen = () => false;
  A.pick(); W.choose(W.find("met:1"));
  W.until(() => !A.status(),200);
  ok(!b.dead && !W.acts.length && W.S.book()[0].how === "lost", "no simulated kill in front of the player when the car could not appear");
}
{
  const W = command(), A = W.command;
  W.P.pos.set(120,0,-300);
  A.pick(); W.choose(W.find("sen:s1")); W.secs(2); W.P.pos.set(20,0,-300);
  const b = W.peds.find(p => p._sid === "s1");
  const deployed = W.until(() => b?._knownClaim,200);
  ok(deployed && W.one()?.men.some(p => p._order?.target === b) && A.cancel().ok,
    "the same named attempt becomes a physical pursuit with a last chance to call it off");
  W.secs(6);
  ok(!b.dead && !b._knownClaim && !b._politicsOrder && !W.acts.length && !W.peds.some(p => p._order?.target === b),
    "recall releases the hunt and leaves no delayed death or false attribution");
}
{
  function mayor(W) {
    const b = W.mk("June Park",150,160,{ _sid:"mayor-2", frontierMayor:2 });
    W.CBZ.frontier = { realm:{ id:i=>"county-"+i, head:i=>i, yours:i=>false, short:i=>"Lake Town" },
      towns:[null,null,{id:2,mayor:b}], mayors:[null,null,[b.name,"f"]], rulerDead:{ men:i=>4 } };
    W.CBZ.warroom = { enemy:()=>"county-2" };
    return b;
  }
  const W = command(), A = W.command, b = mayor(W);
  W.like.bureau = 60; W.trait = null;
  A.pick(); const t = W.find("ruler:2");
  ok(t?.label === b.name && t.x === b.pos.x && t.z === b.pos.z && t.detail.includes("Lake Town") &&
    W.choose(t).ok && W.one().body === b, "Frontier uses the live wartime ruler and a director willing to go after an enemy");
  const c = W.S.chance(W.one());
  W.CBZ.frontier.rulerDead.men = () => 0;
  ok(W.S.chance(W.one()) > c, "the ruler's own detail affects the offscreen outcome");
  W.secs(20);
  const Y = command({memory:JSON.parse(JSON.stringify(W.memory))}), b2 = mayor(Y);
  Y.secs(2);
  ok(Y.one()?.body === b2, "a saved attempt rebinds to the ruler instead of inventing a new address");
  Y.CBZ.frontier.under = { sheltered:() => true };
  Y.until(() => !Y.command.status(), 150);
  ok(!b2.dead && !Y.acts.length, "sheltering before arrival defeats the attempt");
}
{
  const W = command(), A = W.command;
  W.CBZ.cityDialogue = { contacts:()=>[{id:"old",name:"Emil Nott",sid:"old-sid"}] };
  W.mk("Emil Nott",111,222,{_sid:"old-sid",_dormant:true});
  W.CBZ.cityPersonXZ = () => ({x:154,z:231});
  ok(!A.pick("police","nothing").ok && !W.map, "an absent preset cannot fall through to a different person");
  ok(A.pick("police","met:old").ok && W.map.targets.length === 1 && W.map.targets[0].label === "Emil Nott" &&
    W.map.at.x === 154 && W.map.at.z === 231 && !A.status(), "a phone preset opens on a single older contact at their current simulated coordinates");
}
{
  const W = command(), A = W.command;
  const b = W.mk("Isel Roy",20,70,{_sid:"guest"});
  W.CBZ.stateVisit = { state:()=>({cid:"east",phase:"inside",guard:4}), ped:()=>b,
    person:()=>({id:"state:east",kind:"state",name:b.name,title:"President",sid:b._sid,org:"east",notable:.9}) };
  A.pick(); const t = W.find("state:east");
  ok(t?.label === b.name && t.x === 20 && t.z === 70,"a visiting leader has one marker on the guest themselves");
  b.inCar = true;
  ok(!W.choose(t).ok && !W.S.out().length, "leaving the visit invalidates the selection");
}
{
  const W = command(), A = W.command;
  const senate = W.people.find(p => p.id === "sen:s1");
  A.pick(); W.choose(W.find(senate.id));
  W.until(() => A.status()?.state === "drive", 30);
  senate.sid = "replacement";
  W.until(() => !A.status(), 150);
  ok(!W.acts.length && !W.S._dead.length && W.S.book()[0].how === "lost", "a replacement after dispatch is safe from a predecessor's order");
}
{
  const W = command(), A = W.command;
  W.CBZ.cityDialogue = { contacts:() => [{id:"px:8:12",name:"Lee Moore"}] };
  W.mk("Lee Moore",280,270,{_roleSeedX:8,_roleSeedZ:12});
  const old = W.mk("Lee Moore",130,160,{_roleSeedX:2,_roleSeedZ:3});
  A.pick(); const t = W.find("met:px:8:12");
  ok(t?.x === 130 && t.z === 160, "a contact without a ledger id keeps the original actor, even with a namesake");
  old.dead = true;
  ok(!W.choose(t).ok && !A.status(), "a namesake cannot inherit a dead contact's order");
}
{
  const W = command();
  W.like.bureau = 60; W.trait = null;
  W.CBZ.presidentMeet._fear = () => 0;
  ok(W.S.answer("bureau","gang:g1","kill").ok && !W.S.answer("bureau","sen:s1","kill").ok,
    "a new Director accepts an organised crime target while refusing a political opponent");
}
console.log((fails ? "SENTMEN: " + fails + " FAILED, " : "SENTMEN: OK ") + passes + " passed");
process.exit(fails ? 1 : 0);

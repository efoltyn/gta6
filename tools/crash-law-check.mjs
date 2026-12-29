#!/usr/bin/env node
/* tools/crash-law-check.mjs — WHAT GIVES WAY TO WHAT.

   Drives the game's own cars (vehicles.js, crashphys.js, standing.js, crashdeform.js) in plain Node into everything that
   stands in a street, and prints what is left of their pace, how deep they are folded and whether the thing is down.
   Then it asks for the order of things: a sedan goes through a sign and not through an oak, a lorry through brick and not
   through every concrete, a semi pushes a parked car aside, and steel on a car is worth having on both ends of a crash.
     node tools/crash-law-check.mjs [-q] [--kmh 80]     (CAR_ROOT=<tree>: the same drives in another tree, to compare) */
import { carWorld } from "./lib/car-node.mjs";
const quiet = process.argv.includes("-q"), KMH = +(process.argv[process.argv.indexOf("--kmh") + 1] || 0) || 80, dt = 1 / 60; let n = 0, fails = 0;
const W = carWorld({ files: ["src/systems/spatialgrid.js"] }), { CBZ, THREE } = W, CP = CBZ.crashPhys, ST = CBZ.standing, cols = CBZ.colliders = [];
const ok = (name, good, got) => { n++; if (!good) fails++; if (!good || !quiet) console.log((good ? "  ok   " : "  FAIL ") + name + (got != null ? "   [" + got + "]" : "")); }, head = (s) => console.log("\n" + s), f = (x, d = 2) => (+x).toFixed(d);
Object.assign(CBZ, { vehicleModeOn: () => true, vehicleInWorld: () => true, city: { arena: { root: CBZ.scene, roads: [], ROAD: 9 }, note() {}, big() {}, addCash() {} }, floorAt: () => 0, groundAt: () => 0, cityPeds: [], cityCops: [],
  queryCollidersNear: (x, z, r, out) => { out.length = 0; for (const c of cols) out.push(c); return out; }, cityBiomeAt: () => "asphalt", keys: {}, cam: { yaw: 0, pitch: 0 }, lerpAngle: (a, b, t) => a + (b - a) * t });
CBZ.CITY = CBZ.CITY || { road: 9 }; CBZ.playerChar = { group: new THREE.Group() };
for (const s of ["errand", "carworth", "chopshop", "modshop", "carplates"]) W.load("src/city/" + s + ".js"); W.update(37.96, dt); W.update(12.2, dt);

const put = (name, z = 0) => { const c = W.make(W.models.find((m) => m.name === name), 0, z); c.heading = 0; c._propParked = true; c.owned = true; return c; };
const clear = () => { while (CBZ.cityCars.length) W.scrap(CBZ.cityCars[0]); cols.length = 0; };
const run = (t, fn) => { for (let i = 0; i < Math.round(t * 60); i++) { CBZ.now = (CBZ.now || 0) + dt * 1000; W.update(0.01, dt); W.update(10.9, dt); W.update(37, dt); W.update(37.6, dt); W.tick(dt); if (fn && fn(i * dt) === false) break; } };
// (how deep the metal is really pressed in: what crashdeform.js is asked for)
const DEEP = new Map(); { const was = CBZ.cityCarImpact; CBZ.cityCarImpact = function (c, p, n, e, o) { if (o && o.depth > 0) DEEP.set(c, Math.max(DEEP.get(c) || 0, o.depth)); return was.apply(this, arguments); }; }
const deep = (c) => DEEP.get(c) || 0;
// what drives, and what it drives into (z: where its face is)
const CARS = { sedan: ["Bison Vista"], "plated sedan": ["Bison Vista", true], pickup: ["Bison Rampart"], "cash truck": ["armored"], "fire engine": ["firetruck"], semi: ["semi"] };
const box = (z, w, t, y1) => ({ minX: -w / 2, maxX: w / 2, minZ: z, maxZ: z + t, y0: 0, y1: y1, noCam: true });
const post = (kind, r, h) => (z) => { const c = box(z, 2 * r, 2 * r, h); if (ST) ST.mark(c, kind); else if (typeof kind === "string" && CP.POST && CP.POST[kind]) c.post = { type: kind, fall() { cols.splice(cols.indexOf(c), 1); } }; return c; };
const wall = (mat, t, h) => (z) => { const c = box(z, 40, t, h); if (ST) ST.mark(c, { mat, t, h }); return c; };
const tree = (r, h) => (z) => { const c = box(z, 2 * r, 2 * r, h * 0.6); if (ST) ST.mark(c, ST.trunk(r, h)); else if (CP.POST && r < 0.2) c.post = { type: "tree", fall() { cols.splice(cols.indexOf(c), 1); } }; return c; };
const THINGS = { sign: post("sign", 0.12, 3), lamp: post("lamp", 0.18, 6), hydrant: post("hydrant", 0.2, 0.9), "small tree": tree(0.11, 6), "street tree": tree(0.2, 9), "old tree": tree(0.36, 16), guardrail: wall("rail", 0.16, 0.82), "timber wall": wall("timber", 0.15, 2.6), "brick wall": wall("brick", 0.22, 2.6), "concrete wall": wall("concrete", 0.2, 2.6), "metal wall": wall("steel", 0.1, 2.6), "parked sedan": null };
function drive(who, what, kmh = KMH) {
  const free = what === "nothing" ? 1 : roll(who, kmh);
  const [name, plated] = CARS[who], c = put(name), v = kmh / 3.6, L = c.dims.length / 2; if (plated) { CBZ.carPlates.fitAll(c, "heavy"); CBZ.cityApplyCarMod(c, "ram", "steel"); W.update(37.96, dt); c.group.updateMatrixWorld(true); }
  let col = null, other = null; if (what === "nothing") { } else if (THINGS[what]) cols.push(col = THINGS[what](L + 1)); else { other = put("Bison Vista", 0); other.pos.z = L + 1 + other.dims.length / 2; other.group.updateMatrixWorld(true); }
  c.vx = 0; c.vz = v; c.v = v; c.wreckT = 9; let left = null, t0 = -1; run(1.4, (t) => { if (t0 < 0 && c.pos.z > 1) t0 = t; if (t0 >= 0 && t - t0 > 0.3 && left == null) left = c.vz; });
  if (left == null) left = c.vz; const r = { keep: Math.max(0, left / v / free), dent: deep(c), hp: c.engineHp, down: !other ? !cols.includes(col) : other.vz > 1 || other.pos.z - L - 1 - other.dims.length / 2 > 1.5, other: other && { dent: deep(other), v: other.vz } }; clear(); return r;
}
// (nobody is at the wheel: what it loses in that time with nothing in its way is not the thing's doing)
const ROLL = {}; function roll(who, kmh) { const k = who + kmh; if (ROLL[k] == null) { ROLL[k] = 1; ROLL[k] = drive(who, "nothing", kmh).keep; } return ROLL[k]; }
const T = {}; head("At " + KMH + " km/h: pace kept, own dent (cm), and is it down");
const pad = (s, k) => String(s).padEnd(k); console.log("  " + pad("", 15) + Object.keys(CARS).map((c) => pad(c, 19)).join(""));
for (const what in THINGS) { const row = T[what] = {}; for (const who in CARS) row[who] = drive(who, what); console.log("  " + pad(what, 15) + Object.keys(CARS).map((c) => pad(Math.round(row[c].keep * 100) + "%  " + Math.round(row[c].dent * 100) + " cm  " + (row[c].down ? "down" : "STANDS"), 19)).join("")); }
// a tank, a hull that folds nowhere: the law alone (city/militaryvehicles.js asks the same function)
if (ST) { head("A tank, 60 t"); for (const kmh of [15, 40]) console.log("  " + kmh + " km/h:  " + Object.keys(THINGS).filter((k) => THINGS[k]).map((k) => { const c = THINGS[k](0), r = ST.meet(c, { x: 0, y: 0, z: 0, nx: 0, nz: 1, kg: 60000, v: kmh / 3.6, w: 3.6, h: 2.6, push: 4, F: null, house: false }), o = r ? Math.round(r.keep * 100) + "%" : "STANDS"; cols.length = 0; return k + " " + o; }).join(", ")); }
if (!ST) process.exit(0);

head("The order of things");
const at = (what, who) => T[what][who], down = (what, ...who) => who.every((w) => at(what, w).down), up = (what, ...who) => who.every((w) => !at(what, w).down), kept = (what, who) => at(what, who).keep, all = Object.keys(CARS);
ok("nobody stops for a road sign", down("sign", ...all) && all.every((c) => kept("sign", c) > 0.95));
ok("a lamp post goes over, and a sedan is dented by it", down("lamp", ...all) && at("lamp", "sedan").dent > 0.08 && kept("lamp", "sedan") > 0.8, f(at("lamp", "sedan").dent) + " m, " + f(kept("lamp", "sedan")));
ok("a sapling goes over", down("small tree", ...all)); ok("a street tree stops a sedan dead, not a cash truck", up("street tree", "sedan") && kept("street tree", "sedan") < 0.05 && down("street tree", "cash truck", "fire engine", "semi"));
ok("an old tree stops everything but the heaviest", up("old tree", "sedan", "plated sedan", "pickup", "cash truck") && down("old tree", "semi"));
ok("a wooden wall lets a sedan in, badly hurt", down("timber wall", "sedan") && at("timber wall", "sedan").dent > 0.2 && kept("timber wall", "sedan") < 0.95, f(kept("timber wall", "sedan")) + ", " + f(at("timber wall", "sedan").dent) + " m");
ok("brick stops a sedan and a pickup, and does not stop a lorry", up("brick wall", "sedan", "pickup") && down("brick wall", "cash truck", "fire engine", "semi"));
ok("concrete stops all but the heaviest", up("concrete wall", "sedan", "plated sedan", "pickup") && down("concrete wall", "semi"));
ok("the heavier, the more is left of its pace", [["brick wall", "cash truck", "semi"], ["parked sedan", "sedan", "semi"], ["guardrail", "sedan", "semi"], ["timber wall", "sedan", "cash truck"]].every(([w, a, b]) => kept(w, a) < kept(w, b)));
ok("a semi pushes a parked car aside", kept("parked sedan", "semi") > 0.9 && at("parked sedan", "semi").other.v > 10, f(kept("parked sedan", "semi")) + ", it leaves at " + f(at("parked sedan", "semi").other.v) + " m/s");
{ const a = at("parked sedan", "sedan"), b = at("parked sedan", "plated sedan"); ok("plates and a ram bar: it folds a third less, and what it hits folds more", b.dent < a.dent * 0.67 && b.other.dent > a.other.dent * 1.1, f(a.dent) + " -> " + f(b.dent) + " m; the other " + f(a.other.dent) + " -> " + f(b.other.dent)); ok("and its motor keeps more", at("street tree", "plated sedan").hp > at("street tree", "sedan").hp + 5, f(at("street tree", "sedan").hp, 0) + " -> " + f(at("street tree", "plated sedan").hp, 0)); }
head("How a sedan folds, square into concrete");
{ const L = [10, 25, 50, 100].map((v) => [v, drive("sedan", "concrete wall", v)]); console.log("  " + L.map(([v, r]) => v + " km/h: " + Math.round(r.dent * 100) + " cm, motor " + Math.round(r.hp)).join("   "));
  ok("10 km/h scratches, 25 dents, 50 bends it, 100 is the end of it", L[0][1].dent < 0.03 && L[1][1].dent > 0.03 && L[1][1].dent < 0.2 && L[2][1].dent > 0.25 && L[3][1].dent > 0.7 && L[3][1].hp < 20); }
{ const a = put("semi", -0.5), b = put("Bison Vista", a.dims.length / 2 + 1.4); b.heading = Math.PI; b.group.rotation.y = Math.PI; b.vz = b.v = 0; a.vz = a.v = 6; a.wreckT = 9; a.vx = 0; b.group.updateMatrixWorld(true); W.update(37.6, dt); const d = Math.abs(b.pos.z - a.pos.z) - (a.dims.length + b.dims.length) / 2; ok("the nose of a semi is as solid as its middle", b._crash && d > -0.6, f(d) + " m between them"); clear(); }
// what falls on a car goes into its roof by its weight and its fall
{ const roof = (kg, v, half) => { const c = put("Bison Vista", 0), p = c.pos, flat = CBZ.overrun.fall(c, [p.x - half, p.x + half, 1.2, p.z - half, p.z + half], kg, v), y = c._parts.press[10], s = c.group.scale.y; clear(); return { y, flat, s }; }, a = roof(60, 6, 0.5), b = roof(900, 7, 1), c = roof(30000, 8, 4);
  ok("a hand of bricks marks a roof, a slab dents it, a storey flattens it", a.y > b.y && b.y > c.y + 0.3 && !a.flat && !b.flat && c.flat && c.s === 1, [a, b, c].map((q) => f(q.y)).join(" / ") + " m left"); }
// a house is cut while the lorry stands at it, and then it goes on with the pace it came with
{ const was = CBZ.structure; let asked = 0; const wall = box(0, 30, 0.4, 6); wall.noCam = false; cols.push(wall); CBZ.structure = { ram: (x, y, z, dx, dz, o) => { if (++asked < 5) return -1; const i = cols.indexOf(wall); if (i >= 0) cols.splice(i, 1); return 0.8; }, aimAt() {} };
  const a = put("semi", -20); a.vz = a.v = 22; a.wreckT = 9; let stood = 0, at = 0; run(2.5, () => { if (a._held) stood++; if (!at && a.pos.z > 2) at = Math.hypot(a.vx, a.vz); });
  ok("it stands at a house until the hole is cut, and goes on through", asked >= 5 && stood > 2 && !a._held && at > 10, asked + " asked, " + stood + " frames, " + f(at) + " m/s behind it"); CBZ.structure = was; clear(); }
// over it (city/overrun.js): v m/s, the car turned by `ang`, its middle `off` to the side of the hull's
function over(name, v, ang, off, O) {
  const c = put(name); c.heading = ang; c.pos.x = off; c.pos.z = 12; c.group.position.set(off, 0, 12); c.group.rotation.y = ang; c.group.updateMatrixWorld(true); const H0 = c.dims.height || 1.5; let up = 0, tip = 0, fell = 0;
  const H = Object.assign({ pos: { x: 0, y: 0, z: 0 }, heading: 0, v, w: 0, kg: 60000, W: 3.6, L: 7.9, tracked: true, self: null, own: false, ride: null }, O);
  run(28 / v, () => { H.pos.z += H.v * dt; CBZ.overrun.step(H, dt); W.update(37.9, dt); up = Math.max(up, H.ride.y); tip = Math.max(tip, Math.abs(H.ride.p), Math.abs(H.ride.r)); }); fell = H.ride.y; run(1, () => W.update(37.9, dt));
  const G = c._parts && c._parts.press, b = new THREE.Box3(); (c.group.userData.carVisual || c.group).traverse((o) => { for (let q = o; q; q = q.parent) if (!q.visible) return; if (o.isMesh && o.geometry && !o.userData.goreDecal) b.union(new THREE.Box3().setFromObject(o, true)); });
  const r = { keep: H.v / v, up, tip: tip * 57.3, low: G ? Math.min(...G) : H0, mid: G ? G[10] : H0, top: b.max.y, moved: Math.hypot(c.pos.x - off, c.pos.z - 12), hp: c.engineHp == null ? 100 : c.engineHp, down: fell < 0.02 }; clear(); return r;
}
if (CBZ.overrun) {
  head("A tank over a car: pace kept, how far it rises and tips, what is left of the roof, how far the car went");
  const say = (n, r) => { console.log("  " + pad(n, 34) + Math.round(r.keep * 100) + "%  up " + f(r.up) + " m, " + f(r.tip, 1) + " deg   roof " + f(r.mid) + " m   moved " + f(r.moved) + " m   motor " + Math.round(r.hp)); return r; };
  const a = say("sedan, square across, 18 km/h", over("Bison Vista", 5, 1.57, 0)), b = say("sedan, lengthwise, one track", over("Bison Vista", 5, 0, 1.2)), c = say("sedan, lengthwise, between them", over("Bison Vista", 5, 0, 0)), d = say("sedan, square across, 43 km/h", over("Bison Vista", 12, 1.57, 0)), e = say("ambulance, square across", over("ambulance", 5, 1.57, 0)), g = say("semi, square across", over("semi", 5, 1.57, 0)), h = say("sedan, by a 9 t lorry", over("Bison Vista", 5, 1.57, 0, { kg: 9000, W: 2.5, L: 7, tracked: false }));
  ok("it goes up over a car, and down again", [a, b, c, d, e].every((q) => q.up > 0.1 && q.up < 0.9 && q.tip > 1 && q.tip < 16 && q.down)); ok("the roof is on the seats, and the metal with it", [a, b, c, d].every((q) => q.mid < 0.9) && b.top < 0.95 && c.top < 0.95, f(c.top) + " m");
  ok("the car stays where it is, the tank hardly slows", [a, b, c, d].every((q) => q.moved < 1 && q.keep > 0.85), [a, b, c, d].map((q) => f(q.keep)).join(" ")); ok("over its engine, that is the end of it", b.hp <= 0 && c.hp <= 0); ok("a semi is pushed, not climbed", g.up < 0.01 && g.moved > 1); ok("a lorry on wheels pushes a car along", h.up < 0.01 && h.moved > 1, f(h.moved) + " m");
}
console.log("\n" + (fails ? fails + " of " + n + " FAILED" : n + " ok")); process.exit(fails ? 1 : 0);

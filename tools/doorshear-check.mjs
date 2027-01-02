// AN OPEN DOOR AND WHAT DRIVES INTO IT (city/doorshear.js), AND THE SAFES IN HOUSES AND FLATS (city/housesafe.js).
//   node tools/doorshear-check.mjs [city|frontier]
import { presWorld } from "./lib/pres-world.mjs";
const fr = process.argv[2] !== "city", { W, C, sim, ok, end } = await presWorld("street", "desktop", fr);
const P = C.player, x0 = P.pos.x, z0 = P.pos.z, road = C.cityCars.find((c) => c && c.group && !c.dead && Math.abs(c.pos.y) < 3) || { pos: { x: x0, z: z0 } };
const park = (c, x, z, h, v) => { c.ai = null; c.parked = !v; c.heading = h; c.group.rotation.y = h; c.pos.set(x, C.groundAt(x, z, 3), z); c.v = v || 0; c.vx = Math.sin(h) * c.v; c.vz = Math.cos(h) * c.v; };
const near = C.cityCars.filter((c) => c && c.group && !c.dead && C.carDoors && C.carDoors(c) && C.carDoors(c).length >= 2).sort((a, b) => Math.hypot(a.pos.x - road.pos.x, a.pos.z - road.pos.z) - Math.hypot(b.pos.x - road.pos.x, b.pos.z - road.pos.z));
const A = near[0], X = A.pos.x, Z = A.pos.z; P.pos.set(X + 9, C.groundAt(X + 9, Z, 3), Z); await sim(0.3);
const D = (v) => { const c = near.find((q) => q !== A && !q._used); c._used = 1; park(A, X, Z, 0, 0); park(c, X, Z + 60, Math.PI, 0); return c; };
const id = C.carDoors(A).find((d) => d.side > 0).id, parts = () => (A._parts && A._parts.doors || {})[id] || 0;
const swing = () => C.carDoorPose(A, id, 1);
swing(); ok(C.doorShear.open(A).includes(id), "a car stands with its door open", C.doorShear.open(A));
{ const c = D(); park(c, X + 1.95 + 0.2, Z + 0.4, Math.PI, 1.2); C.doorShear.tick(0.1); ok(parts() !== 3, "one that creeps against it pushes it to, it does not come off", parts()); park(c, X, Z + 60, 0, 0); }
swing(); { const c = D(); park(c, X + 1.95 + 0.2, Z + 0.4, Math.PI, 14); const before = C.debris && C.debris.count; C.doorShear.tick(0.1); ok(parts() === 3, "one that goes through it at 50 km/h takes it off", parts()); ok(c.v < 14 && c.v > 12, "and is a little slower for it", c.v); await sim(0.6); ok(!C.doorShear.open(A).includes(id), "the door no longer hangs there", C.doorShear.open(A)); void before; park(c, X, Z + 60, 0, 0); }
// safes
const A2 = C.city.arena, houses = A2.lots.filter((l) => l.building && l.building.home && (l.building._house || l.building.isHouse) && !l.demolished); let has = 0; const sums = [];
for (const l of houses) { const n = C.houseSafeOf(l); if (n > 0) { has++; sums.push(n); } }
sums.sort((a, b) => a - b); ok(houses.length === 0 || has === houses.length, "every house keeps a safe", has + " of " + houses.length + ", " + [sums[0], sums[sums.length >> 1], sums[sums.length - 1]]);
if (houses.length) { const l = houses[houses.length >> 1]; P.pos.set(l.cx, C.groundAt(l.cx, l.cz, 3), l.cz + 1); await sim(4); const q = C.houseSafes(); ok(q.some((s) => Math.hypot(s.x - l.cx, s.z - l.cz) < 20), "and it stands in the house you walk into", q.map((s) => s.of)); }
const flats = A2.lots.filter((l) => l.building && l.building.storeys > 2 && !l.demolished && (l.building.home || /apart|flat|resid|tenement/i.test([l.building.use, l.building.kind, l.building.program].join(" ")))); let site = 0, tried = 0;
for (const l of flats) { if (tried++ > 5) break; const b = l.building, y = (b.storyY && b.storyY(1)) || 3.6; P.pos.set(l.cx, y + 0.1, l.cz); await sim(3.5); site = (C.houseSafeSites || []).filter((s) => s.flat).length; if (site > 3) break; }
ok(site > 0, "flats have them too", { flats: flats.length, tried, site, all: (C.houseSafeSites || []).filter((s) => s.flat).map((s) => s.of) });
{ const s = (C.houseSafeSites || []).find((q) => q.flat); if (s) { P.pos.set(s.x - s.fx * 0.9, s.y, s.z - s.fz * 0.9); await sim(1.5); const L = C.houseSafes().find((q) => Math.hypot(q.x - s.x, q.z - s.z) < 0.5); ok(!!L && L.sf, "and it is a real one you can work on", C.houseSafes().length); } }
end("doorshear-check " + (fr ? "frontier" : "city"));

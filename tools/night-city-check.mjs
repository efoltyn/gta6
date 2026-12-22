#!/usr/bin/env node
/* tools/night-city-check.mjs — THE NIGHT IN THE REAL CITY, in plain node
   (tools/lib/city-node.mjs, from feat/frontier-crime: every script of the
   page, the real world, no pixels). ~3 minutes to boot; one at a time on a 16 GB Mac.

     nice -n 10 node --max-old-space-size=4096 tools/night-city-check.mjs            Gang City
     nice -n 10 node --max-old-space-size=4096 tools/night-city-check.mjs frontier

   Midnight, no moon. Finds a lamp-lit street, the darkest yard in town, the
   road between towns and open country on the map itself, stands there, and
   asks CBZ.lightAt, the picture (lightRig.place), the people with torches and
   the light pin. Prints the coordinates, so a camera can be sent there. */
import { bootCity } from "./lib/city-node.mjs";
const frontier = process.argv.includes("frontier"), phone = process.argv.includes("phone");
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "  ok    " : "  FAIL  ") + m); };
const r2 = (v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v);
const W = await bootCity({ search: "?mode=city&seed=90210" + (frontier ? "&frontier=1" : ""), hz: 20, device: phone ? "phone" : "desktop" });
const C = W.CBZ, g = C.game;
C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
if (g.state !== "playing") C.startRun();
for (let i = 0; i < 400 && g.state !== "playing"; i++) await W.settle(0.5);
await W.settle(5);
const mine = /nightsight|nighttorches|playerflashlight|carlamps|core\/(lights|gfx|sky|daynight|lodlights|renderer)|weather\.js/;
const errs = () => W.errors.map((e) => e.where + ": " + String((e.e && e.e.stack) || e.e)).filter((s) => mine.test(s));
console.log((frontier ? "FRONTIER" : "GANG CITY") + (phone ? " (phone)" : "") + ", ready in " + Math.round(W.wall() / 1000) + " s, state " + g.state);
const A = C.city.arena, clock = () => { C.dayCount(6); C.dayPhase(0.75); };
const at = async (x, z, sec) => {
  const y = A.groundHeightAt ? A.groundHeightAt(x, z) : 0, P = C.player;
  for (let i = 0; i < (sec || 3) * 20; i++) { P.pos.set(x, y + 0.05, z); P.hp = 100; P.dead = false; g.wanted = 0; clock(); W.frame(1 / 20); if (i % 5 === 0) await new Promise((r) => setImmediate(r)); }
  const w = C.lightAt.why(x, z, y), p = C.lightRig.place;
  return { x: r2(x), z: r2(z), lit: r2(w.level), lamp: r2(w.lamp), nearestLamp: r2(w.nearestLamp), glow: r2(w.town), indoors: w.indoors, beam: w.beam, town: r2(p.town), room: r2(p.room), dark: r2(C.gfxStats().eye.dark), torches: C.nightTorches.state() };
};
clock(); await W.settle(2);
const by = {}; const lamps = [];
C.lodLights.each((k, x, y, z) => { const n = k.split(":")[0]; by[n] = (by[n] || 0) + 1; if (n === "city-lamps" || n === "town-lamps") lamps.push([x, z]); });
console.log("  lights on file: " + JSON.stringify(by));
const lampD = (x, z) => { let d = 1e9; for (const p of lamps) { const q = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (q < d) d = q; } return Math.sqrt(d); };
const roads = A.roads.filter((r) => r.len > 60 && Number.isFinite(r.x) && Number.isFinite(r.z) && !r.elevated), c = { x: C.player.pos.x, z: C.player.pos.z };
const nearTo = (a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z);
const street = roads.filter((r) => lampD(r.x, r.z) < 16).sort(nearTo)[0], far = roads.filter((r) => r.len > 300 && lampD(r.x, r.z) > 100).sort(nearTo)[0];
let yard = null, yd = 0;
for (const l of (A.lots || []).slice().sort((a, b) => nearTo({ x: a.cx, z: a.cz }, { x: b.cx, z: b.cz })).slice(0, 40)) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
  const x = l.cx + i * (l.w || 30) / 6, z = l.cz + j * (l.d || 30) / 6;
  if (C.cityNav.indoorLotAt(x, z)) continue;
  const d = lampD(x, z); if (d > yd && d < 80) { yd = d; yard = { x, z }; }
}
const R = {};
if (street) R.street = await at(street.x, street.z);
if (yard) R.yard = await at(yard.x, yard.z);
if (far) { R.highway = await at(far.x, far.z, 9); R.open = await at(far.x + (far.vertical ? 90 : 0), far.z + (far.vertical ? 0 : 90), 9); }
const lot = (A.lots || []).filter((l) => l.building && !l.building.park).sort((a, b) => nearTo({ x: a.cx, z: a.cz }, { x: b.cx, z: b.cz }))[0];
if (lot) R.room = await at(Number.isFinite(lot.building.ox) ? lot.building.ox : lot.cx, Number.isFinite(lot.building.oz) ? lot.building.oz : lot.cz);
for (const k in R) console.log("  " + k.padEnd(9) + JSON.stringify(R[k]));
ok(lamps.length > 40, lamps.length + " street lamps burn in this world");
ok(!!street && R.street.lit > 0.7, "a lit street is lit");
ok(!!yard && R.yard.lit < R.street.lit && R.yard.town < R.street.town, "the darkest yard in town is darker, " + (yard ? Math.round(yd) + " m from a lamp" : ""));
ok(!!far && R.highway.lit < 0.1 && R.open.lit < 0.1 && R.open.dark > 0.9, "the road between towns and the country beside it are black, and the eye opens there");
ok(!!lot && R.room.lit > 0.8 && R.room.room > 0.8, "a room is lit");
if (street) {
  let most = 0; const k = {}; await at(yard ? yard.x : street.x, yard ? yard.z : street.z, 2);
  for (let i = 0; i < 12; i++) { const a = await at(street.x + Math.cos(i) * 30, street.z + Math.sin(i) * 30, 1); most = Math.max(most, a.torches.on); for (const q in a.torches.by) k[q] = Math.max(k[q] || 0, a.torches.by[q]); }
  console.log("  torches carried round town, at most " + most + " " + JSON.stringify(k));
  ok(most <= C.nightTorches.slots, "never more than " + C.nightTorches.slots);
}
C.lightPinNow(); const pin = C.lightPinAudit();
ok(pin.spot.shaderOn + pin.spot.dummies === +C.CONFIG.LIGHT_BUDGET_SPOT && pin.point.shaderOn + pin.point.dummies === +C.CONFIG.LIGHT_BUDGET_POINT, "the shader sees " + JSON.stringify(pin) + ", budget " + C.CONFIG.LIGHT_BUDGET_POINT + " points and " + C.CONFIG.LIGHT_BUDGET_SPOT + " spots");
const E = errs(); ok(!E.length, "nothing of the night threw" + (E.length ? ": " + [...new Set(E.map((s) => s.split("\n").slice(0, 2).join(" ")))].slice(0, 5).join("\n        ") : ""));
console.log(fails ? "FAIL " + fails : "ALL PASS");
process.exit(fails ? 1 : 0);

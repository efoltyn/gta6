// A CROWD THAT HAS THE HOUSE ARMS ITSELF (city/president_storm.js armUp, whitehouse_armoury.js).
//   node tools/armory-raid-check.mjs [city|frontier]
import { presWorld } from "./lib/pres-world.mjs";
const fr = process.argv[2] !== "city", { W, C, sim, until, ok, end } = await presWorld("president", "desktop", fr), P = C.player, A = C.whArmoury, H = C.presStorm._H, g = C.game;
if (C.propStand) C.propStand(P, { instant: true }); const d0 = C.presidentOffice.deskPoint(); P.pos.set(d0.x, d0.y, d0.z); await sim(1);
C.presidentPublic.because("curfew", "the curfew", 0.5); C.presidentPublic._protestNow(40000); const id = C.presidentPublic.protests()[0].mob; C.mob.setAnger(id, 0.95); C.mob.temper(id, { top: 0.95 }); await sim(6);
for (let k = 0; k < 60 && !C.presStorm.ready(true); k++) await sim(0.1);
ok(C.presStorm._rooms().some((r) => r.key === "armory" && r.way), "the armory is a room of the house, and there is a way to it", C.presStorm._rooms().map((r) => [r.key, !!r.way]));
// his guards are beaten: nobody stands at the doors
const beaten = () => { for (const q of C.cityPeds) if ((q._protUnit || q._protRole || q.kind === "cop") && !q.dead && Math.hypot(q.pos.x - P.pos.x, q.pos.z - P.pos.z) < 120) { q.dead = true; q.hp = 0; } P.hp = Math.max(P.hp, 200); };
beaten(); C.presidentPublic._stormGate(); ok(H.on, "the gate is lost and they come"); for (const d of H.doors) if (d.name === "mansion") d.need = 4;
const seen = new Set(); let far = 0, last = ""; const armed = () => C.cityPeds.filter((p) => p._stormer && !p.dead && p.armed);
await until(150, () => { beaten(); H.will = Math.max(H.will, 0.6); const s = JSON.stringify(H.bands.map((b) => [b.id, b.st, b.room && b.room.key])); if (process.env.V && s !== last) W.print(H.t.toFixed(0) + " " + (last = s) + " built " + A.state().built + " guns " + A.left(false) + " armed " + armed().length);
  for (const p of armed()) if (!seen.has(p)) { seen.add(p); const a = A.state().at; if (Math.hypot(p.pos.x - a.x, p.pos.z - a.z) > 17) far++; } return H.bands.filter((b) => b.fitted).length >= 2 || !H.on || H.phase === "over"; });
const gone = A.state().slots.filter((s) => s.gone); ok(H.told.armory === 1, "a band gets to the armory", H.doors.map((d) => [d.name, d.broken, d.did | 0]));
ok(gone.filter((s) => !s.kit).length >= 5, "guns are gone from the wall", gone.length); ok(seen.size - far >= 5, "and are in the hands of those who were there (the rest had a fallen guard's)", [seen.size, far]); ok(gone.some((s) => s.kit), "vests or helmets too", gone.filter((s) => s.kit).length);
ok([...seen].some((p) => p._armor > 0), "worn by them"); ok([...seen].every((p) => C.cityPeds.includes(p) ? !!p.weapon : true), "each has a weapon", [...seen].map((p) => p.weapon)); const f = H.bands.filter((b) => b.fitted); ok(f.length > 0, "and they go on to look for him", H.bands.map((b) => [b.st, b.room && b.room.key])); W.print("taken " + gone.map((s) => s.name).join(", "));
end("armory-raid-check " + (fr ? "frontier" : "city"));

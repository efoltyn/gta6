// THE RIFLES OF THE FORT BRANDT SHELTER (src/city/bunkers.js): they stand in their racks, and one can be taken.   node tools/shelter-rack-check.mjs [city|frontier]
import { presWorld } from "./lib/pres-world.mjs";
const fr = process.argv[2] !== "city", { W, C, sim, until, ok, end } = await presWorld("street", "desktop", fr), P = C.player, s = C.protectedSite("brandt-shelter");
P.pos.set(s.cx, 0.2, s.cz); ok(await until(8, () => C.bunkerRacks.all().length > 0), "its racks are made when he comes near", C.bunkerRacks.all().length);
const R = C.bunkerRacks.all()[0]; if (R) { if (!R.ready) R.job.finish(); ok(R.ready && R.slots.length >= 8, "with rifles in them", R.slots.length); const q = R.slots[0], inv = () => JSON.stringify(C.weaponInventory || []), i0 = inv();
  ok(R.slots.every((q) => Math.hypot(q.x - s.cx, q.z - s.cz) < 24), "inside the shelter", [q.x, q.y, q.z]); ok(C.bunkerRacks.take(q) && inv() !== i0, "one is his now", inv()); ok(!C.bunkerRacks.take(q), "and not there twice"); await sim(1); }
end("shelter-rack-check " + (fr ? "frontier" : "city"));

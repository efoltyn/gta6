// WHERE THE PRESIDENT AND CONGRESS ARE WHEN YOU ARE NOBODY (city/president_home.js, city/politics.js).
//   node tools/president-home-check.mjs [city|frontier]
import { presWorld } from "./lib/pres-world.mjs";
const fr = process.argv[2] !== "city", { W, C, sim, until, ok, end } = await presWorld("street", "desktop", fr), P = C.player;
const site = (id) => C.govComplexes.find((s) => s.id === id), wh = site("execmansion"), cap = site("capitol"), cur = () => C.presidency.current(), H = C.presidentHome;
const go = (x, z) => { P.pos.set(x, C.groundAt(x, z, 2), z); P.hp = 100; }, clock = (h) => C.advanceClock((((h - C.citySunHour()) % 24 + 24) % 24) / 24);
go(wh.cx, wh.cz + 78); ok(await until(40, () => cur().ped), "the President has a body near the White House", cur().kind); let p = cur().ped;
const near = (w, r) => p && Math.abs(p.pos.y - w.y) < 1.3 && Math.hypot(p.pos.x - w.x, p.pos.z - w.z) < r, now = () => [C.citySunHour().toFixed(1), H.at(), p && [p.pos.x, p.pos.y, p.pos.z].map((v) => +v.toFixed(1)), p && !!p._propSeat, p && !!p._propBed];
for (const [h, key, r] of [[10, "desk", 3], [12.5, "table", 7.5], [19, "salon", 4.5], [23.5, "bed", 4]]) {
  clock(h); await until(14, () => H.at() === key); p = cur().ped; const w = H.where(); ok(w && w.key === key, "at " + h + " o'clock: " + (w && w.name), w); ok(p && near(w, r), "  and he is there", now());
}
clock(10); await sim(1); go(cap.seatPoint.x + 20, cap.seatPoint.z + 18); const S = () => C.cityPeds.filter((q) => q._congress && !q.dead);
ok(await until(25, () => S().length >= 6), "senators before the Capitol by day", S().length); ok(S().every((q) => Math.hypot(q.pos.x - cap.seatPoint.x, q.pos.z - cap.seatPoint.z) < 70), "all of them at it", S().map((q) => [q.name, q.pos.x | 0, q.pos.z | 0]));
end("president-home-check " + (fr ? "frontier" : "city"));

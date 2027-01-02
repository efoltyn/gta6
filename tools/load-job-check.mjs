// THE LOAD (src/frontier/first_hour.js): Dana Marsh's truck, driven where she asks, or stolen with what is in it.
//   node tools/load-job-check.mjs drive|steal
import { presWorld } from "./lib/pres-world.mjs";
const how = process.argv[2] || "drive", { W, C, sim, until, ok, end } = await presWorld("street", "desktop", true), F = C.frontier, N = F.load, P = C.player, g = C.game;
F.arrive(g); await sim(1); ok(await until(20, () => N.phase === "come" && N.car), "she and her truck are there", N.phase); const c = N.car, crates = () => C.loads.inCar(c).length, at0 = { x: c.pos.x, z: c.pos.z };
ok(crates() === 4, "four crates in it", crates());
const put = (x, z) => { c.pos.x = x; c.pos.z = z; c.pos.y = C.groundAt(x, z, 400) || 0; c.v = 0; if (c.group) c.group.position.copy(c.pos); P.pos.set(x, c.pos.y, z); };
if (how === "drive") {
  if (N.phase === "come") { await until(25, () => N.phase === "ask" || N.phase !== "come"); } ok(N.phase === "ask", "she asks him", N.phase); const m0 = g.cash | 0; F.loadYes(); ok(N.phase === "go" && (g.cash | 0) > m0, "he says yes, and has the first hundred", [N.phase, m0, g.cash]);
  const w = C.fullMap.waypoint(); ok(!!w, "Rivergate is on his map", w); ok(await until(30, () => N.in), "she gets in", N.phase);
  await sim(20); ok(N.phase === "go", "he may take his time getting in", N.phase);
  P.pos.set(c.pos.x + 1.6, c.pos.y, c.pos.z); C.cityEnterVehicle(c); await until(6, () => P.driving); ok(P.driving && N.phase === "go", "he drives", [P.driving, N.phase]);
  const d0 = Math.hypot(w.x - c.pos.x, w.z - c.pos.z); let n = 0; for (const f of [0.3, 0.6, 0.9]) { put(at0.x + (w.x - at0.x) * f, at0.z + (w.z - at0.z) * f); c.v = 12; await sim(1); if (N.phase === "go") n++; } ok(n === 3, "and she stays with him all the way", [n, N.phase, d0 | 0]); ok(crates() === 4, "the crates are still in it", crates());
  C.cityExitVehicle(); await sim(2.5); C.cityEnterVehicle(c); await until(5, () => P.driving); ok(N.phase === "go", "he gets out and in again, and it is still his job", N.phase);
  const m1 = g.cash | 0; put(w.x, w.z); await sim(1.5); ok(F.data.first.load === "done" && (g.cash | 0) - m1 === 200, "there: two hundred more", [F.data.first.load, (g.cash | 0) - m1]);
  ok(!C.fullMap.waypoint(), "and the mark is off the map");
} else {
  const h = c.heading || 0; P.pos.set(c.pos.x + Math.cos(h) * 1.75 + Math.sin(h) * 0.5, c.pos.y, c.pos.z - Math.sin(h) * 1.75 + Math.cos(h) * 0.5); await sim(0.1); C.cityEnterVehicle(c); await until(6, () => P.driving); await sim(1); ok(F.data.first.load === "robbed" && c.stolen, "it is a stolen truck", F.data.first.load); ok(crates() === 4, "with four crates in it", crates());
  const mine = () => C.loads.inCar(c).filter((b) => b.goods && b.goods.mine).length; ok(mine() === 4, "and they are his", mine());
  put(at0.x - 600, at0.z); await sim(1); C.cityExitVehicle(); await sim(2); P.pos.set(at0.x - 900, 0, at0.z); await sim(20); P.pos.set(at0.x - 604, c.pos.y, at0.z); await sim(1); ok(!c._scrapped && crates() === 4, "he goes off and comes back: all there", [c._scrapped, crates()]);
  F.crates.save(); const T = F.data.trade.truck; ok(!!T && T.n.length === 4, "it is saved, truck and load", T); if (!T) end("load-job-check " + how);
  for (const b of C.loads.inCar(c).slice()) C.loads.gone(b); C.cityScrapCar(c); await sim(0.3); F.data.trade.truck = T; F.data.trade.mine = T.n.slice(); F.crates.back(); const all = C.loads.all().filter((b) => b.goods && b.goods.mine && b.car && !b.dead); ok(all.length === 4 && all[0].car !== c, "and it is there after a reload, loaded", all.length);
}
end("load-job-check " + how);

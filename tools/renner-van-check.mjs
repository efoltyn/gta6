// MAREK'S VAN (src/frontier/renner_work.js): there is something in it, he is paid for bringing it whole, and it is his own loss if he keeps it.   node tools/renner-van-check.mjs bring|keep
import { presWorld } from "./lib/pres-world.mjs";
const how = process.argv[2] || "bring", { W, C, sim, until, ok, end } = await presWorld("street", "desktop", true), F = C.frontier, N = F.renner, P = C.player, g = C.game;
C.advanceClock((((11 - C.citySunHour()) % 24 + 24) % 24) / 24); const a = N.vanAt(), put = (x, z) => P.pos.set(x, C.groundAt(x, z, 400) || 0, z); put(a.x + 60, a.z + 40); await sim(1); N.start({ kind: "van", x: a.x, z: a.z });
ok(await until(40, () => N.work.van), "the van stands there"); const c = N.work.van; if (c) {
  const n = () => C.loads.inCar(c).length; ok(n() === 6, "six crates in it", n());
  put(c.pos.x + 2.5, c.pos.z); await sim(0.3); C.cityEnterVehicle(c, { instant: true }); ok(P.driving, "he drives it"); await sim(1);
  if (how === "bring") { const m = g.cash | 0, x = N.x + N.court.x, z = N.z + N.court.z; c.pos.x = x; c.pos.z = z; c.pos.y = C.groundAt(x, z, 400) || 0; c.v = 0; put(x, z); await until(12, () => (g.cash | 0) > m); ok((g.cash | 0) - m >= 900, "he is paid", (g.cash | 0) - m); ok(!(N.D.owed > 0), "and nobody is wronged", N.D.owed); }
  else { for (const b of C.loads.inCar(c).slice(0, 2)) C.loads.gone(b); const m = g.cash | 0, x = N.x + N.court.x, z = N.z + N.court.z; c.pos.x = x; c.pos.z = z; c.pos.y = C.groundAt(x, z, 400) || 0; c.v = 0; put(x, z); await until(12, () => N.D.owed > 0); ok(N.D.owed > 0 && (g.cash | 0) <= m, "two crates short: no pay, and he is wronged", [N.D.owed, (g.cash | 0) - m]); }
}
end("renner-van-check " + how);

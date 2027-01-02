// THE ARMORY OF THE WHITE HOUSE (city/whitehouse_armoury.js): it stands, one can walk in it, and what is in it can be had.
//   node tools/wh-armory-check.mjs [city|frontier]
import { presWorld } from "./lib/pres-world.mjs";
const fr = process.argv[2] !== "city", { W, C, sim, until, ok, end } = await presWorld("president", "desktop", fr), A = C.whArmoury, P = C.player;
const s0 = A.state(); ok(!!s0.at, "the house says where the room is", s0); const a = s0.at;
P.pos.set(a.x - 2, a.y, a.z - 2); ok(await until(25, () => A.state().built), "it is built when somebody comes near", A.state());
const S = A.state().slots, guns = S.filter((s) => !s.kit && !s.ammo), kit = S.filter((s) => s.kit);
ok(guns.length >= 30, "guns on the wall", guns.length); ok(kit.length >= 6, "body armour and helmets", kit.length); ok(S.some((s) => s.ammo), "ammunition");
const lim = { x0: a.x - 8.3, x1: a.x + 0.2, z0: a.z - 15, z1: a.z + 5 }; ok(S.every((s) => s.x > lim.x0 && s.x < lim.x1 && s.z > lim.z0 && s.z < lim.z1), "all of it inside the room", S.filter((s) => !(s.x > lim.x0 && s.x < lim.x1 && s.z > lim.z0 && s.z < lim.z1)));
const free = (x, z) => !(C.queryCollidersNear(x, z, 0.35) || []).some((c) => !c.disabled && c.minX < x + 0.35 && c.maxX > x - 0.35 && c.minZ < z + 0.35 && c.maxZ > z - 0.35 && (c.y0 == null || c.y0 < a.y + 1.6) && (c.y1 == null || c.y1 > a.y + 0.4));
const way = [[a.x - 3, a.z + 5], [a.x - 3, a.z + 3], [a.x - 5.5, a.z - 5], [a.x - 5.6, a.z - 5.9]]; for (let v = 0; v < 13.6; v += 0.4) way.push([a.x - 1.5, a.z - v]); ok(way.every((q) => free(q[0], q[1])), "a man walks the length of it", way.filter((q) => !free(q[0], q[1])));
const inv = () => JSON.stringify(C.weaponInventory || []), i0 = inv(), m = guns.find((g) => g.name === "LMG"); P.pos.set(m.x - 0.9, a.y, m.z); await sim(0.4);
ok(A.take(m.id) && inv() !== i0, "a machine gun comes off the wall into his hands", [i0, inv()]); ok(A.state().slots.find((s) => s.id === m.id).gone, "and its place is empty"); ok(!A.take(m.id), "it is not there twice");
const v = kit.find((k) => k.kit === "plateCarrier"), h = kit.find((k) => k.kit === "helmet"); P._armor = 0; ok(A.take(v.id) && A.take(h.id) && P._armor >= 125, "a vest and a helmet are worn", P._armor);
ok(!(C.game.wanted > 0), "the President is not a thief in his own house", C.game.wanted); await sim(1);
end("wh-armory-check " + (fr ? "frontier" : "city"));

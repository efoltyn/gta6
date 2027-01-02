#!/usr/bin/env node
/* WHOEVER IS SHOT AND HAS A GUN SHOOTS BACK (src/city/peds.js cityShotBack), nobody asks a man
   who is firing to put it away, and no guard takes hold of you. Real rounds from your own gun.
     node tools/shot-back-check.mjs [president|frontier|city]     (all: three at once) */
import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";
import { presWorld } from "./lib/pres-world.mjs";
const part = process.argv[2];
if (!part) {
  const run = (p) => new Promise((r) => { const c = spawn(process.execPath, ["--max-old-space-size=4000", fileURLToPath(import.meta.url), p], { stdio: ["ignore", "pipe", "inherit"] }); let o = ""; c.stdout.on("data", (d) => (o += d)); c.on("exit", (e) => { process.stdout.write("== " + p + "\n" + o); r(e); }); });
  process.exit((await Promise.all(["president", "frontier", "city"].map(run))).some((e) => e !== 0) ? 1 : 0);
}
const { W, C, sim, until, ok, end, street, person } = await presWorld(part === "president" ? "president" : "street", "desktop", part !== "city");
const P = C.player, me = C.city.playerActor, said = [], back = new Map(), sp = C.speech.say, tr = C.tracer; let held = 0;
C.speech.say = function (p, l) { said.push(String(l)); return sp.apply(this, arguments); };
C.tracer = function (a, b, o) { const q = o && o.shooter; if (q && q !== me && q !== P) back.set(q, (back.get(q) || 0) + 1); return tr.apply(this, arguments); };
const watch = () => { if (C.verbs.playerHeld && C.verbs.playerHeld()) held++; if (C.playerChar && C.playerChar.ward && C.playerChar.ward.on) held++; P.hp = P.maxHp || 100; };
const gun = async () => { C.unlockWeapon("sidearm", { select: true }); C.game.cityHolstered = false; C.game.cityMeleeWeapon = null; C.fpsAddAmmo && C.fpsAddAmmo(200, "sidearm"); await sim(1.2, watch); ok(C.cityHasGun(), "a gun in your hand"); };
// one round from your gun into q, in the chest
const hit = async (q) => {
  const hp = q.hp;
  for (let n = 0; n < 24 && q.hp === hp && !q.dead; n++) {
    await sim(0.1, () => { watch(); const d = Math.hypot(q.pos.x - P.pos.x, q.pos.z - P.pos.z); C.cam.yaw = Math.atan2(-(q.pos.x - P.pos.x), -(q.pos.z - P.pos.z)); C.cam.pitch = Math.atan2(0.75 + n % 4 * 0.1, d); });
    C.fpsFire(true); await sim(0.04, watch); C.fpsFire(false);
  }
  return q.hp < hp;
};
const polite = () => said.filter((l) => /please|(put|gun|drop).*(sir|ma'am)|(sir|ma'am).*(put|gun|drop)|put (it|that|the gun) away/i.test(l));
const tough = (q) => { q.hp = q.maxHp = 4000; return q; };

if (part === "president") {
  const men = (await street()).slice(); men.forEach(tough); await gun(); said.length = 0;
  men[0].pos.set(P.pos.x, men[0].pos.y, P.pos.z + 8); ok(await hit(men[0]), "you hit one of your own agents");
  ok(men[0].rage === me && men[0].armed, "his gun is out and he is after you", { rage: !!men[0].rage, armed: men[0].armed, st: men[0].state });
  ok(await until(6, () => { watch(); return back.get(men[0]); }), "he shoots back", back.size);
  await sim(6, watch); const n = men.filter((q) => back.get(q)).length;
  ok(n >= 4, "so do the others (one has the briefcase, and runs with it)", n); ok(!men.some((q) => q.rage && men.includes(q.rage) && !q._turned), "nobody stays yours and shoots at them"); ok(!polite().length, "nobody says please", polite()); ok(!held, "nobody has hold of you", held);
  W.print(JSON.stringify([...new Set(said)].slice(0, 8)));
} else {
  // (the start is on a roof in one of the worlds: down to the street, where there is room)
  const free = C.cityPeds.find((q) => !q.dead && q.pos && !q.inCar && q.pos.y < 2 && Math.abs(q.pos.y - C.groundAt(q.pos.x, q.pos.z, 2)) < 0.3 && [-3, -2, 0, 3, 6].every((dx) => C.clearLineOfFire(q.pos.x, q.pos.y + 1.4, q.pos.z, q.pos.x + dx, q.pos.y + 1.2, q.pos.z + 9)));
  if (P.pos.y > 5) { P.pos.copy(free.pos); await sim(1, watch); }
  const at = P.pos.clone(), put = (dx, dz, o) => tough(person(at.x + dx, at.z + dz, o));
  await gun();
  // a man with a pistol on his belt who was going about his day, and a badly hurt one
  const a = put(0, 8, { job: "citizen", weapon: "Pistol" }); a.armed = true; a.weapon = "Pistol"; a.ammo = 30; a.aggr = 0.1; await sim(0.5, watch);
  ok(await hit(a), "you hit a man who has a gun"); ok(a.rage === me && a.armed, "he draws", { rage: !!a.rage, armed: a.armed, st: a.state });
  ok(await until(8, () => { watch(); return back.get(a); }), "he shoots back"); a.hp = a.maxHp * 0.15; await sim(3, watch); ok(a.rage === me || a.dead, "badly hurt he still does", a.state); a.dead || C.cityKillPed(a, {}, "shot");
  // one with nothing: as before, he runs
  const b = put(3, 8, { job: "citizen" }); b.aggr = 0.1; b.armed = false; b.weapon = null; await sim(0.3, watch); await hit(b); ok(!b.rage && !b.armed, "a man without one does not grow one", { st: b.state }); C.cityKillPed(b, {}, "shot");
  // a shop's guard: you fire beside him, and then at him
  await sim(6, watch); said.length = 0; C.game.wanted = 0;
  const g = put(-2, 7, { job: "security guard", weapon: "Pistol" }); Object.assign(g, { kind: "security", guard: { x: g.pos.x, z: g.pos.z }, protectLot: { id: "x" }, armed: true, weapon: "Pistol", ammo: 30 });
  C.cam.yaw += 2; C.fpsFire(true); await sim(0.1, watch); C.fpsFire(false);
  ok(await until(4, () => { watch(); return g.rage === me; }), "a guard you shoot beside is in a fight", { st: g.state, lad: !!g._ladder });
  await hit(g); ok(await until(8, () => { watch(); return back.get(g); }), "and shoots"); ok(!polite().length, "without a please", polite()); ok(!held, "nobody has hold of you", held);
  // the same from a guest's machine
  const R = { name: "Guest", isPlayer: true, netKind: "player", netId: 4, pos: P.pos.clone(), dead: false, hp: 100, group: new W.THREE.Group(), netHurt() {} }, real = C.netRemoteActor; R.pos.x += 6;
  C.netRemoteActor = (id) => id === 4 ? R : real(id); const c = put(6, 8, { job: "citizen", weapon: "Pistol" }); c.armed = true; c.weapon = "Pistol"; c.ammo = 30; c.aggr = 0.1;
  C.net.struck(c, { id: 4, k: "ped", dmg: 20 }); ok(c.rage === R && c.armed, "a guest's round is answered too", { rage: c.rage && c.rage.name });
}
end("shot-back-check " + part);

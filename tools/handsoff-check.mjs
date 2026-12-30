#!/usr/bin/env node
/* HANDS ON THE PRESIDENT (src/city/handsoff.js, src/city/brain_protection.js).
   Part "crowd": a hundred furious people on the road and nothing but fists. He is
   not held down in a crouch, his men take whoever is at him off him, he keeps nearly
   all his health, and nobody is shot who did not have to be.
   Part "worse": three of his men are down and nobody in the crowd stays down: a warning
   is shouted, then the others shoot, and the crowd breaks.
   Part "one": one man with his fists: he is taken, not shot.
     node tools/handsoff-check.mjs [crowd|worse|one]     (all: three processes, two at a time) */
import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";
import { presWorld } from "./lib/pres-world.mjs";
const part = process.argv[2];
if (!part) {
  const run = (p) => new Promise((r) => { const c = spawn(process.execPath, ["--max-old-space-size=5000", fileURLToPath(import.meta.url), p], { stdio: ["ignore", "pipe", "inherit"] }); let o = ""; c.stdout.on("data", (d) => (o += d)); c.on("exit", (e) => { process.stdout.write("== " + p + "\n" + o); r(e || 0); }); });
  const r = await Promise.all([run("crowd").then(async (a) => a + await run("one")), run("worse")]); process.exit(r.some(Boolean) ? 1 : 0);
}
const { C, sim, until, ok, end, street, person } = await presWorld("president");
const P = C.player, men = await street(), at = P.pos.clone(), full = P.hp;
let shots = 0, said = [], low = 0, seen = 0, least = full, hands = 0; const tr = C.tracer, sp = C.speech.say;
C.tracer = function (a, b, o) { if (o && o.shooter && o.shooter._protUnit) shots++; return tr.apply(this, arguments); };
C.speech.say = function (p, l) { if (p && p._protUnit) said.push(String(l)); return sp.apply(this, arguments); };
const H = () => C.handsOff.audit()["player:pres"] || {}, watch = () => {
  least = Math.min(least, P.hp); const w = men.map((q) => C.verbs.wardOf(q)).find(Boolean); if (w && w.low) low++; if (H().on) { seen++; hands = Math.max(hands, men.filter((q) => q._ho).length); } return P.dead ? false : undefined;
};
const crowd = (n, o) => C.mob.form(Object.assign({ at: { x: at.x, z: at.z + 7 }, face: Math.PI, size: n, side: "opposition", kind: "protest", hold: true, violent: 0.6, anger: 0.95, slogans: ["RESIGN"] }, o));
const dead = () => C.cityPeds.filter((p) => p.dead).length;

if (part === "crowd") {
  const d0 = dead(); crowd(90); await sim(17, watch);
  ok(seen > 0, "they lay hands on him and his men know it", H()); ok(hands >= 2, "more than one of his men goes at them", hands);
  ok(!low, "he is never held down in a crouch", low); ok(!P.dead && least > full * 0.6, "he keeps most of his health", [full, Math.round(least)]);
  ok(said.length > 0, "his men say something", said.slice(0, 5)); ok(dead() - d0 <= 3, "no massacre", dead() - d0);
} else if (part === "worse") {
  men.filter((q) => q._protRole !== "shift-leader").slice(0, 3).forEach((q) => { q.ko = 90; }); crowd(110); await sim(26, () => { for (const p of C.cityPeds) if (p._mob && p.rage) { p.ko = 0; p.hp = p.maxHp; const f = p.char && p.char.fall; if (f && f.on) f.on = false; } return watch() === false || (shots > 1 && H().foes === 0) ? false : undefined; });
  ok(shots > 0, "when hands are not enough they shoot", { shots, H: H(), said: said.slice(-6) }); ok(said.some((l) => /back|shoot|fire|down/i.test(l)), "and shout a warning first", said.slice(0, 8));
  ok(!P.dead, "he lives", P.hp); ok(!low, "he is never held down in a crouch", low); await sim(4, watch); ok(!(H().foes > 2), "the crowd breaks", H());
  await sim(7, watch); const by = C.cityPeds.filter((p) => p._mob && !p.dead && !(p.ko > 0) && !p.rage && p.state === "flee" && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 4); ok(by.length < 3, "and who flees gets away from him", by.length);
} else {
  const p = person(at.x + 1.2, at.z + 1.2, { job: "citizen" }); p.aggr = 1; p.hp = p.maxHp = 160; p.rage = C.city.playerActor; p.state = "fight";
  const got = await until(14, () => { watch(); if (!p.restraint && !p.dead && !(p.ko > 0) && !p.rage && !(C.custody.jobOf && C.custody.jobOf(p))) { p.rage = C.city.playerActor; p.state = "fight"; } return p.restraint || p.dead || p.ko > 0 || (C.custody.jobOf && C.custody.jobOf(p)); });
  ok(got, "one man with his fists is stopped", { hp: p.hp, st: p.state }); await sim(3, watch); ok(!p.dead && !shots, "not shot", { shots, dead: p.dead }); ok(!low, "the President is not held down", low); ok(least > full * 0.7, "and hardly hurt", [full, Math.round(least)]);
}
end("handsoff-check " + part);

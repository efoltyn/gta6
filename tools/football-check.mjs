#!/usr/bin/env node
/* THE NUCLEAR BRIEFCASE (src/city/football.js), in the running game without a screen.
   Part "president": the man who carries it is knocked out, it lies there; his own men
   fetch it; a man in the street takes it and is stopped; the President picks it up and
   orders with it; the codes are changed and the old case is only a case.
   Part "thief": somebody who is not the President takes it from the President's men
   in the house and sends a bomber with it.
     node tools/football-check.mjs [president|thief]     (both: two processes, ~2 min) */
import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";
import { presWorld } from "./lib/pres-world.mjs";
const part = process.argv[2];
if (!part) {
  const run = (p) => new Promise((r) => { const c = spawn(process.execPath, ["--max-old-space-size=5000", fileURLToPath(import.meta.url), p], { stdio: ["ignore", "pipe", "inherit"] }); let o = ""; c.stdout.on("data", (d) => (o += d)); c.on("exit", (e) => { process.stdout.write("== " + p + "\n" + o); r(e || 0); }); });
  const r = await Promise.all([run("president"), run("thief")]); process.exit(r.some(Boolean) ? 1 : 0);
}
const { C, sim, until, ok, end, street, person } = await presWorld(part === "thief" ? "street" : "president");
const F = C.football, P = C.player, US = "republic", of = () => F.of(US), aud = () => F.audit()[US];
// the map is asked for a spot: what it is given
let asked = null; C.fullMap.pick = (o) => { asked = o; return true; };

if (part === "president") {
  const men = await street(); let a = F.holder(US);
  ok(a && men.includes(a) && C.carry.has(a.char, of().bag.mesh), "one of his men has it in his hand", aud());
  ok(a && a._protRole !== "shift-leader", "and he is not the shift leader");
  // his men get it back
  a.ko = 25; ok(await until(3, () => aud().lies), "he is knocked out: it lies there", aud());
  ok(await until(14, () => F.holder(US) && F.holder(US) !== a), "another of them has it", aud()); ok(!of().lostAt, "and the codes stay as they are");
  // a man in the street takes it
  const at = P.pos.clone(); await street(at.x, at.z); a = F.holder(US); const T = [0, 1, 2].map((i) => { const p = person(at.x + i * 1.6 + 1, at.z + 6, {}); p.aggr = 0.95; p.hp = p.maxHp = 400; return p; });
  men.forEach((q) => { q.ko = q === a ? 25 : 5; });
  const got = await until(12, () => of().thief); const th = of().thief; ok(got && T.includes(th), "somebody in the street takes it", aud());
  ok(await until(9, () => of().thief !== th || of().hunt.some((q) => q.rage === th)), "the guards go after him", aud());
  if (of().thief === th) th.hp = 1; ok(await until(25, () => th.dead || lying(th)), "and stop him", { hp: th.hp, d: Math.hypot(th.pos.x - P.pos.x, th.pos.z - P.pos.z) });
  ok(await until(1.5, () => !of().thief), "and he has not got it any more", aud());
  // the President himself
  await until(20, () => F.holder(US)); await street(); a = F.holder(US); men.forEach((q) => { q.ko = 6; }); await until(3, () => aud().lies); let b = of().bag; P.pos.set(b.x, b.y, b.z + 0.5); await sim(0.2);
  ok(C.cashBags.pickup(b) && await until(2, () => of().by === "you"), "the President picks it up", aud()); ok(C.cashBags.makeOf(b).name === "Nuclear briefcase" && !(b.amount > 0), "there is no money in it");
  ok(F.order() && await until(3, () => asked), "Nuke: it opens and the map comes up", aud()); ok(asked && !asked.validateAt(P.pos.x + 3000, P.pos.z + 1500), "a spot can be picked");
  let sent = null; const pr = C.presidency.press; C.presidency.press = (k, o) => { sent = k; return { ok: true, line: "Yes, sir." }; }; asked.onPick(P.pos.x + 3000, P.pos.z + 1500, ""); C.presidency.press = pr; ok(sent === "nuke", "his order goes the way his orders go", sent);
  await sim(1); C.cashBags.throw(); ok(await until(4, () => of().by !== "you" && (aud().lies || F.holder(US))), "he throws it down", aud());
  ok(await until(16, () => F.holder(US)), "and one of his men takes it", aud());
  // the codes
  await street(); a = F.holder(US); b = of().bag; men.forEach((q) => { q.ko = 80; }); await until(3, () => aud().lies); P.pos.set(b.x + 60, b.y, b.z);
  ok(!F.hear("Change the nuclear codes now"), "nobody on his feet hears him say it"); men[0].ko = 0; ok(F.hear("Change the nuclear codes now") && aud().codes <= 45, "one of them hears it: under a minute", aud()); men[0].ko = 80; const c = of(); c.codesAt = 0.01; await sim(0.4); ok(b.void === true, "the codes are changed: the old case is only a case"); ok(of().bag !== b, "and it is not his case any more"); men.forEach((q) => { q.ko = 0; }); ok(await until(14, () => F.holder(US) && of().bag !== b), "his men have a new one", aud());
} else {
  const body = C.presidency.current().ped; P.pos.set(body.pos.x + 3, body.pos.y, body.pos.z + 2); await sim(3); P.hp = P.maxHp || 100;
  const h = F.holder(US); if (ok(h && h.job === "secret service", "one of the President's men in the house has it", F.audit())) {
    h.ko = 40; ok(await until(3, () => aud().lies), "he is knocked out: it lies there", aud()); const b = of().bag; P.pos.set(b.x, b.y, b.z + 0.5); await sim(0.1);
    ok(C.cashBags.pickup(b), "a stranger picks it up"); ok(await until(4, () => of().by === "you" && of().hunt.length), "and the President's men come for him", aud()); ok(C.game.wanted >= 4, "wanted for it", C.game.wanted);
    const n0 = C.warroom.warheads(US); ok(F.order(), "Nuke, in his hands"); ok(await until(4, () => { P.hp = P.maxHp || 100; return asked; }), "the map comes up", aud()); ok(asked && !asked.validateAt(770, 300), "a spot can be picked", asked && asked.validateAt(770, 300));
    if (asked) asked.onPick(770, 300, ""); ok(C.warroom.warheads(US) === n0 - 1, "a bomber leaves with one of the country's warheads", [n0, C.warroom.warheads(US)]);
    // (nine metres up: the line of fire used to be drawn to the ground floor, and nobody upstairs could be hit)
    let hurt = false; await until(14, () => { if (P.hp < (P.maxHp || 100) - 5 || P.dead) hurt = true; return hurt || !C.cashBags.carried(); }); ok(hurt || !C.cashBags.carried(), "they shoot at him", { hp: P.hp, hunt: of().hunt.map((q) => q.state) });
  }
}
function lying(p) { const f = p.char && p.char.fall; return p.ko > 0 || !!(f && f.on); }
end("football-check " + part);

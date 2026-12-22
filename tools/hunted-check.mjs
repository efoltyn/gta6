#!/usr/bin/env node
/* ============================================================
   tools/hunted-check.mjs — THE MAN THEY COME FOR (city/hunted.js).
   Plain node, no browser (the world: tools/lib/hunt-world.mjs).

     A. who he is decides what he does, the same man the same way
     B. he notices with his own eyes and ears, after a moment
     C. he runs to where they do not see him, and hides; sometimes it works
     D. he gives up, and is taken
     E. hands up under a Kill order: the state's men ask you again
     F. a governor is not a thief: he talks first, and people look
     G. his guards: aside, in the way, or shooting
     H. a boss has his men; somebody who was warned is gone
   Exit 0 = ok.
============================================================ */
import { world, hyp } from "./lib/hunt-world.mjs";
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const pct = (n, d) => Math.round(n / d * 100) + "%";
// a block of four houses with lanes between them
const box = (x0, z0, x1, z1) => [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]];
const SOLID = [[22, -26, 38, -6], [22, 4, 38, 24], [46, -26, 62, -6], [46, 4, 62, 24]];
const TOWN = [].concat(box(22, -26, 38, -6), box(22, 4, 38, 24), box(46, -26, 62, -6), box(46, 4, 62, 24));

console.log("A. who he is");
{
  const W = world({ hunted: true }), H = W.CBZ.hunted, N = 400, share = (extra, verb, act, mates) => { let n = 0; for (let i = 0; i < N; i++) if (H.decide(Object.assign({ name: "P" + i, _sid: "s" + i * 7 }, extra), verb, { mates: mates || 0 }) === act) n++; return n / N; };
  const gov = { job: "governor" }, poor = { job: "", wealth: 0.1 }, man = { job: "plumber", wealth: 0.4 }, gang = { gangId: "vipers", armed: true, weapon: "Pistol" }, boss = { gangId: "vipers", isBoss: true, armed: true, weapon: "Pistol" }, cop = { kind: "cop", armed: true, weapon: "Pistol" };
  ok(share(gov, "detain", "stay") > 0.8, "a governor stands there: " + pct(share(gov, "detain", "stay"), 1)); ok(share(poor, "detain", "run") > 0.6, "a poor man runs: " + pct(share(poor, "detain", "run"), 1)); ok(share(man, "detain", "run") > 0.15 && share(man, "detain", "run") < 0.35, "one plumber in four runs: " + pct(share(man, "detain", "run"), 1));
  ok(share(boss, "detain", "fight", 3) > 0.45 && share(boss, "detain", "fight", 0) === 0, "a boss lets it come to shooting when his men are there (" + pct(share(boss, "detain", "fight", 3), 1) + "), not alone"); ok(share(cop, "detain", "stay") > 0.8 && share(cop, "kill", "fight") > 0.6, "a policeman lets himself be arrested, not killed");
  ok(share(gov, "kill", "stay") === 0 && share(man, "kill", "stay") === 0, "from a killing nobody stands there"); ok(share(gang, "kill", "fight") > 0.45, "a gang man shoots back: " + pct(share(gang, "kill", "fight"), 1));
  const p = { name: "Dale", _sid: "d1", job: "plumber" }; ok(H.decide(p, "detain") === H.decide(p, "detain"), "the same man does the same thing twice");
}
console.log("B. he notices");
{
  // he looks north (away from them); they walk up calmly, then they run
  const see = (yaw, spd, extra) => { const W = world({ hunted: true, guns: false }); const t = W.mkPed("Marco Bell", 24, 0, Object.assign({ job: "plumber" }, extra)); t.group.rotation.y = yaw; const h = W.CBZ.manhunt.open(t, { verb: "detain" }); let at = null; const a = W.detail[0]; W.detail.length = 1; W.peds.splice(1, 1);
    for (let i = 0; i < 30 * 12 && at == null; i++) { if (W.CBZ.manhunt.drive(h, a, 1 / 30, spd) === "sees") W.CBZ.custody.walk(a, t.pos.x, t.pos.z, spd, 1 / 30, 0.5); W.step(1); const s = W.CBZ.hunted.state(t); if (s && s.knows) at = hyp(a, t); } return at; };
  const front = see(-Math.PI / 2, 4.8), back = see(Math.PI / 2, 4.8), calm = see(-Math.PI / 2, 1.4); ok(front > 12, "somebody running at him from the front: at " + (front || 0).toFixed(0) + " m"); ok(back != null && back < 6, "from behind: when they are on him, " + (back || 0).toFixed(1) + " m"); ok(calm == null || calm < 6, "a man walking towards him is nobody");
  const W = world({ hunted: true, guns: false }), t = W.mkPed("Marco Bell", 24, 0, { job: "plumber" }); t.group.rotation.y = Math.PI / 2; W.order("kill", t); W.step(3); t.hp -= 30; W.step(2); ok(W.CBZ.hunted.state(t).knows && W.CBZ.hunted.state(t).how === "hit", "a shot that hits him"); ok(W.said.some((s) => /Help/.test(s.line)), "and he shouts: " + (W.said.filter((s) => s.by === "Marco Bell")[0] || {}).line);
}
console.log("C. he runs, and hides");
{
  const n = 24, chase = (light) => {
    const R = { away: 0, caught: 0, hid: 0, blind: 0, still: 0, other: [] };
    for (let i = 0; i < n; i++) {
      const W = world({ hunted: true, walls: TOWN, solid: SOLID, guns: false }); W.light = light; W.CBZ.lightAt = () => light; const t = W.mkPed("Runner " + i, 18, (i % 5) * 6 - 12, { job: "", wealth: 0.1, _sid: "r" + i * 13, npcWanted: 1 }); t.group.rotation.y = -Math.PI / 2;
      const j = W.CBZ.custody.take(t, { by: "ss", verb: "detain", officers: W.detail, owner: "president" }); let was = false;
      W.until(() => { const s = W.CBZ.hunted.state(t); if (s && s.hiding) { was = true; if (t.poseCower > 0 && t.speed === 0) R.still++; } if (s && s.act === "run" && !W.detail.some((a) => !W.hit(a.pos.x, a.pos.z, t.pos.x, t.pos.z))) R.blind += 1 / 30; return j.done || t.restraint; }, 170);
      if (was) R.hid++; if (t.restraint) R.caught++; else if (j.why === "escaped") R.away++; else R.other.push(j.why || "still going");
    }
    return R;
  };
  const d = chase(1), k = chase(0.04);
  ok(!d.other.length && !k.other.length, "every hunt ends: taken, or lost" + d.other.concat(k.other).map((x) => " NOT " + x).join(","));
  ok(d.hid >= n * 0.4 && d.still > 0, "of " + n + " who are wanted and poor, " + d.hid + " got out of sight and hid: bent down, and still"); ok(d.away >= 2 && d.caught > n / 2, "by day " + d.away + " got away, " + d.caught + " were caught"); ok(k.away > d.away + 2, "by night " + k.away + " got away"); ok(d.blind / n > 4, "by day they are out of sight for " + (d.blind / n).toFixed(0) + " s on average, by night " + (k.blind / n).toFixed(0) + " s");
}
{
  // into the dark: the same open field, lit on one side
  let dark = 0; for (let i = 0; i < 12; i++) { const W = world({ hunted: true, guns: false }); W.CBZ.lightAt = (x, z) => (z > 0 ? 0.05 : 0.9); const t = W.mkPed("Runner " + i, 20, 0, { job: "", wealth: 0.1, _sid: "k" + i }); t.group.rotation.y = -Math.PI / 2; const h = W.CBZ.manhunt.open(t, { verb: "kill" }); W.order("kill", t); W.until(() => { const s = W.CBZ.hunted.state(t); return s && s.plan; }, 6); const s = W.CBZ.hunted.state(t); if (s && s.plan && s.plan.z > 0) dark++; }
  ok(dark >= 9, "when one side is dark he runs there: " + dark + " of 12");
}
console.log("D. he gives up");
{
  let quit = 0, cuffed = 0, words = null; for (let i = 0; i < 10; i++) { const W = world({ hunted: true, guns: false, walls: box(-10, -20, 30, 20) }); const t = W.mkPed("Runner " + i, 20, 0, { job: "", wealth: 0.1, npcWanted: 1, _sid: "q" + i * 3 }); t.group.rotation.y = -Math.PI / 2; const j = W.CBZ.custody.take(t, { by: "ss", verb: "detain", officers: W.detail, owner: "president" }); let q = false; W.until(() => { if (W.CBZ.hunted.quit(t)) q = true; return t.restraint || j.done; }, 90); if (q) { quit++; words = (W.said.filter((s) => s.by === t.name).pop() || {}).line; } if (t.restraint) cuffed++; }
  ok(cuffed >= 9, "in a yard with nowhere to go they are taken: " + cuffed + " of 10"); ok(quit >= 1, quit + " of them put their hands up before anybody touched them: " + words);
}
console.log("E. hands up under a Kill order");
{
  const run = (after) => { const W = world({ hunted: true }); const t = W.mkPed("Marco Bell", 14, 0, { job: "plumber" }); W.order("kill", t); W.step(2); const p = W.CBZ.manhunt.of(t).prey; p.knows = true; p.act = "run"; p.wait = 0; p.tries = 3; p.runT = 30; for (const a of W.detail) a.pos.set(t.pos.x - 3, 0, t.pos.z + (a === W.detail[0] ? 0 : 1)); W.guns = false; W.until(() => W.CBZ.hunted.quit(t), 5); W.guns = true; const q = W.CBZ.hunted.quit(t); W.secs(4); const alive = !t.dead; const asked = W.said.filter((s) => /Still want it done/.test(s.line)).length; const r = after ? after(W, t) : null; W.secs(after ? 6 : 9); return { W, t, q, alive, asked, r }; };
  const a = run((W, t) => W.order("kill", t)); ok(a.q && a.alive, "he has his hands up: four seconds, and nobody shoots"); ok(a.asked === 1, "one of them asks you, once: " + (a.W.said.filter((s) => /Still want/.test(s.line))[0] || {}).line); ok(a.t.dead, "you say it again: they do it");
  const b = run((W, t) => W.order("detain", t)); ok(!b.t.dead && (b.t.restraint || W_job(b)), "you say Detain: he is taken, alive"); const c = run(null); ok(!c.t.dead && (c.t.restraint || W_job(c)), "you say nothing for ten seconds: they take him"); ok(!c.W.acts.some((x) => x.verb === "kill"), "and nobody was killed on your word");
  function W_job(r) { return !!r.W.CBZ.custody.jobOf(r.t); }
  const W = world({ hunted: true }); W.CBZ.presidency.seat = () => null; W.detail.length = 0; W.peds.splice(0, 2); const x = W.mkPed("Dre", 11, 0, { kind: "crew", recruited: true, armed: true, weapon: "Pistol", ammo: 30 }), t = W.mkPed("Marco Bell", 14, 0, { job: "plumber" }); W.CBZ.cityOrders2.order({ by: "player", verb: "kill", target: t }); W.step(2); const p = W.CBZ.manhunt.of(t).prey; p.knows = true; p.act = "run"; p.wait = 0; p.tries = 3; p.runT = 30; W.secs(6); ok(t.dead, "your own crew asks nobody");
}
console.log("F. a governor");
{
  const W = world({ hunted: true, guns: false }), t = W.mkPed("Rosa Quill", 14, 0, { job: "governor", gender: "f", _sid: "g3" }), by = [W.mkPed("Ann", 18, 5, { job: "clerk" }), W.mkPed("Ben", 20, -4, { job: "clerk" })]; const j = W.CBZ.custody.take(t, { by: "ss", verb: "detain", officers: W.detail, owner: "president" });
  W.until(() => j.ordered, 20); const t0 = W.clock; ok(/lawyer/.test((W.said.filter((s) => s.by === "Rosa Quill")[0] || {}).line || ""), "she says: " + (W.said.filter((s) => s.by === "Rosa Quill")[0] || {}).line); let near = 99; W.until(() => { near = Math.min(near, hyp(W.detail[0], t), hyp(W.detail[1], t)); return W.clock - t0 > 4; }, 6); ok(near > 2.4, "while she talks nobody touches her (" + near.toFixed(1) + " m)"); ok(by.every((q) => q._faceT > 0) && W.said.some((s) => /arresting Quill/.test(s.line)), "people stop and look, and one says it: " + (W.said.filter((s) => /arresting/.test(s.line))[0] || {}).line);
  ok(W.until(() => !!t.restraint, 30), "then she is taken, " + (W.clock - t0).toFixed(0) + " s after the shout"); ok(!W.said.some((s) => /Okay! Okay!/.test(s.line)), "and she never says \"Okay! Okay!\"");
}
console.log("G. his guards");
{
  const run = (answers) => { const W = world({ hunted: true, guns: false }), t = W.mkPed("Paul Hale", 14, 0, { job: "senator", _sid: "h9" }), g = W.mkPed("Guard", 15, 1.5, { job: "bodyguard", armed: true, weapon: "Pistol" }); const asked = []; W.CBZ.protection.challenged = (p, o) => { asked.push(o); return answers[Math.min(asked.length, answers.length) - 1]; }; const j = W.CBZ.custody.take(t, { by: "ss", verb: "detain", officers: W.detail, owner: "president" }); W.until(() => j.ordered, 20); return { W, t, g, j, asked, t0: W.clock }; };
  let r = run(["aside"]); r.W.until(() => !!r.t.restraint, 30); ok(r.asked.length === 1 && r.asked[0].verb === "arrest" && r.asked[0].by.length === 2 && r.t.restraint, "they step aside: asked once, and he is taken");
  r = run(["stand", "aside"]); let near = 99; r.W.until(() => { near = Math.min(near, hyp(r.W.detail[0], r.t), hyp(r.W.detail[1], r.t)); return r.W.clock - r.t0 > 9; }, 12); ok(near > 2.4 && !r.t.restraint, "they stand in the way: nine seconds later nobody has touched him (" + near.toFixed(1) + " m)"); r.W.until(() => !!r.t.restraint, 30); ok(r.asked.length === 2 && r.asked[1].again && r.t.restraint, "asked once more, they give way, and he is taken after " + (r.W.clock - r.t0).toFixed(0) + " s");
  r = run(["fight"]); r.g.rage = r.W.detail[0]; r.g.state = "fight"; Object.defineProperty(r.g, "_aim", { get: () => 0, set() {} }); r.W.secs(1); ok(r.W.detail.every((a) => a.rage === r.g) && !r.t.restraint, "they shoot: the officers deal with that first"); r.W.guns = true; r.W.until(() => r.g.dead, 10); r.W.guns = false; r.W.until(() => !!r.t.restraint, 40); ok(r.g.dead && r.t.restraint, "and take him when it is over");
}
console.log("H. a boss, and a warning");
{
  const W = world({ hunted: true, guns: false }), t = W.mkPed("Silas Crow", 20, 0, { gangId: "vipers", isBoss: true, armed: true, weapon: "Pistol", _sid: "b1" }), m = [W.mkPed("M1", 24, 4, { gangId: "vipers", armed: true, weapon: "Pistol" }), W.mkPed("M2", 24, -4, { gangId: "vipers", armed: true, weapon: "Pistol" })]; t.group.rotation.y = -Math.PI / 2; W.order("kill", t); W.until(() => m.every((q) => q.rage), 8); ok(m.every((q) => W.detail.includes(q.rage)), "his men come between: " + (W.said.filter((s) => s.by === "Silas Crow")[0] || {}).line);
  for (const [boss, want] of [[true, false], [false, true]]) { const X = world({ hunted: true, guns: false }), who = { gangId: "vipers", isBoss: boss, armed: true, weapon: "Pistol" }; X.CBZ.protection.challenged = () => null; let sid = 0; while (X.CBZ.hunted.decide(Object.assign({ _sid: "v" + sid }, who), "detain", { mates: 2 }) !== "fight") sid++; const g = X.mkPed("Vito", 14, 0, Object.assign({ _sid: "v" + sid }, who)), q = [3, -3].map((z) => X.mkPed("M" + z, 17, z, { gangId: "vipers", armed: true, weapon: "Pistol" })); X.CBZ.custody.take(g, { by: "ss", verb: "detain", officers: X.detail, owner: "president" }); X.until(() => q.every((m) => m.rage), 6); ok(q.every((m) => !!m.rage === want), boss ? "an arrest: a boss's crew is his guards' business (protection.js)" : "an ordinary gang man who fights: his friends still come"); }
  const Y = world({ hunted: true, guns: false }), u = Y.mkPed("Lena Ortiz", 20, 0, { job: "senator" }); Y.CBZ.hunted.warn(u); Y.secs(12); ok(hyp(u, { x: 20, z: 0 }) > 10, "warned, she is " + hyp(u, { x: 20, z: 0 }).toFixed(0) + " m from her door 12 s later");
  const Z = world({ hunted: true }), v = Z.mkPed("Nobody", 5, 0, { job: "plumber" }); let calls = 0; const f = Z.CBZ.hunted.step; Z.CBZ.hunted.step = (...a) => { calls++; return f(...a); }; Z.secs(5); ok(calls === 0, "nobody is hunted: nothing runs");
}
console.log((fails ? "HUNTED: " + fails + " FAILED, " : "HUNTED: OK ") + passes + " passed");
process.exit(fails ? 1 : 0);

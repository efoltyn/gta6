#!/usr/bin/env node
/* ============================================================
   tools/manhunt-check.mjs — THE MEN YOU SEND KNOW WHAT THEY SEE.

   Plain node, no browser. The real systems/brain.js (eyes), aitactics.js (the
   throttled look), city/restrain.js, custody.js, orders.js and manhunt.js in a
   vm, with walls that block sight and legs, and a light that can be turned
   down. A man in this world who is in a rage walks at the man he rages at and
   shoots him when the line is clear, as in city/peds.js.

     A. in plain view: they go for him at once, and it ends as it always did
     B. round a corner and gone: they run to where they last saw him, look
        around there, and lose him. They never turn to where he really is.
     C. one of them sees him again: all of them hear it
     D. in the dark he is lost in the open at a distance he is seen at by day
     E. Detain: a runner in plain view is chased for as long as he is seen;
        round the corner he gets away, and he is a free man
     F. told where he is (a tip): they go there
   Exit 0 = ok.
============================================================ */
import { world, hyp } from "./lib/hunt-world.mjs";
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
// how nearly a man walks at a point, over what he walked: 1 = straight at it
const team = (W) => W.detail;

console.log("A. in plain view");
{
  const W = world();
  const t = W.mkPed("Marco Bell", 22, 0);
  const r = W.order("kill", t);
  ok(r.ok && r.n === 2, "two agents take the order");
  W.step(3);
  ok(team(W).every((a) => a.rage === t), "they see him: they go for him at once");
  ok(W.until(() => t.dead, 15), "he is shot");
  W.secs(1);
  ok(team(W).every((a) => !a._order && !a.rage), "the order is over, and they are free");
}

console.log("B. round the corner and gone");
// a long wall north to south at x = 20; he steps round its north end (z = 12) and walks away south behind it, 60 m
const CORNER = [[20, -90, 20, 12]];
{
  const W = world({ walls: CORNER, guns: false });
  const t = W.mkPed("Marco Bell", 16, 10);
  W.walks(t, [[18, 14], [23, 14], [24, -70]], 7.5);
  W.order("kill", t);
  ok(W.until(() => team(W).some((a) => a.rage === t), 2), "they went for him while he was in view");
  W.until(() => W.hit(team(W)[0].pos.x, team(W)[0].pos.z, t.pos.x, t.pos.z) && W.hit(team(W)[1].pos.x, team(W)[1].pos.z, t.pos.x, t.pos.z), 8);
  const at = { x: t.pos.x, z: t.pos.z }, t0 = W.clock;
  let know = 0, n = 0, near = 99; const eyes = [];
  // 25 s in which nobody can see him (the open side of the wall: they may come round it and see him 60 m down)
  W.until(() => { n++; if (W.clock - t0 > 3 && team(W).some((a) => a.rage === t && W.hit(a.pos.x, a.pos.z, t.pos.x, t.pos.z))) know++; near = Math.min(near, ...team(W).map((a) => hyp(a, { x: 21, z: 14 }))); if (!eyes.length && team(W).some((a) => a.rage === t) && W.clock - t0 > 3) eyes.push(Math.min(...team(W).map((a) => hyp(a, t)))); return W.clock - t0 > 25; }, 40);
  ok(know === 0, "three seconds after he is out of sight nobody aims at him through the wall (" + (know / 30).toFixed(1) + " s of it)");
  ok(near < 3, "they went to the corner he was last seen at (" + near.toFixed(1) + " m from it)");
  ok(eyes.length === 1 && eyes[0] > 25, "from there they look down the wall and see him, " + (eyes[0] || 0).toFixed(0) + " m off");
}
{
  // the same corner, but behind it a yard with another wall: once round, he is gone for good
  const W = world({ walls: CORNER.concat([[20, 12, 34, 12], [26, 18, 60, 18], [34, 12, 34, -20]]), guns: false });
  const t = W.mkPed("Marco Bell", 16, 10);
  W.walks(t, [[18, 14], [24, 15], [40, 15], [40, -60]], 7.5);
  W.order("kill", t);
  const over = W.until(() => team(W).every((a) => !a._order), 150);
  const A = team(W)[0];
  ok(over, "they do not hunt for ever: the order ended at " + W.clock.toFixed(0) + " s");
  ok(!t.dead && team(W).every((a) => !a.rage), "nobody is after him any more, and he is alive");
  ok(W.said.some((s) => /lost him/i.test(s.line)), "and you are told: " + JSON.stringify((W.said.filter((s) => /lost/i.test(s.line))[0] || {}).line || "nothing said"));
  ok(W.emits.some((e) => e.k === "guards-lost" && e.d.name === "Marco Bell"), "the country can hear of it (guards-lost)");
  ok(hyp(A, t) > 25, "they were nowhere near him (" + hyp(A, t).toFixed(0) + " m)");
}

console.log("C. one of them sees him again");
{
  const W = world({ walls: [[20, -60, 20, 12]], guns: false });
  const t = W.mkPed("Marco Bell", 16, 10);
  const c = W.mkPed("Agent Vance", 40, -30, { job: "secret service", _protUnit: "off_republic", armed: true, weapon: "Pistol", ammo: 30, _order: null });
  W.detail.push(c);
  W.walks(t, [[18, 14], [23, 14], [28, -26]], 7.5);
  W.order("kill", t);
  // the third man stands on the far side of the wall: he sees him coming down
  ok(W.until(() => c.rage === t, 12), "the man on the far side sees him");
  W.secs(1.5);
  const M = W.CBZ.manhunt, k = M && M.where(t, W.detail[0]);
  ok(!!k && k.how === "seen" && hyp(k, t) < 6, "all of them know where he was seen now: they have radios");
}
{
  // your own crew has none: two of them, far apart, the wall between them
  const W = world({ walls: [[20, -60, 20, 12]], guns: false });
  W.CBZ.presidency.seat = () => null; W.detail.length = 0; W.peds.splice(0, 2);
  const x = W.mkPed("Dre", 2, 1, { kind: "crew", recruited: true, armed: true, weapon: "Pistol", ammo: 30 }), y = W.mkPed("Tio", 34, -28, { kind: "crew", recruited: true, armed: true, weapon: "Pistol", ammo: 30 });
  const t = W.mkPed("Marco Bell", 16, 10);
  W.walks(t, [[18, 14], [23, 14], [28, -20]], 7.5);
  const r = W.CBZ.cityOrders2.order({ by: "player", verb: "kill", target: t });
  ok(r.ok && r.n === 2, "two of your crew take it");
  ok(W.until(() => y.rage === t && W.clock > 1.5 && !(x.rage === t), 12), "the one on the far side sees him, the other does not");
  const d = hyp(x, y), M = W.CBZ.manhunt, kx = M && M.where(t, x);
  ok(!!kx && (d < 28 || kx.since > 0.6), "the other, " + d.toFixed(0) + " m off, does not know it (" + (kx ? kx.since.toFixed(1) + " s old" : "no belief") + ")");
}
{
  // a running man close by, round a corner: heard
  const run = (spd) => { const W = world({ walls: [[14, -40, 14, 9]], guns: false }); W.detail.length = 1; W.peds.splice(1, 1);
    const t = W.mkPed("Marco Bell", 12, 8); W.walks(t, [[13, 11], [16, 11], [17, 4], [17, -6], [17, 4], [17, -6], [17, 4], [17, -6], [17, 4]], spd); W.order("kill", t); W.secs(1);
    let heard = false; W.until(() => { const k = W.CBZ.manhunt && W.CBZ.manhunt.where(t, W.detail[0]); if (k && k.how === "heard") heard = true; return heard; }, 6); return heard; };
  ok(run(5), "a man running just round the corner is heard");
}

console.log("D. in the dark");
{
  const run = (light) => { const W = world({ guns: false }); W.light = light; const t = W.mkPed("Marco Bell", 12, 0); W.walks(t, [[400, 0]], 6.2); W.order("kill", t); W.secs(14); const r = team(W).some((a) => a.rage === t); return { r, d: Math.min(...team(W).map((a) => hyp(a, t))) }; };
  const day = run(1), night = run(0.05);
  ok(day.r, "by day they still have him at " + day.d.toFixed(0) + " m");
  ok(!night.r, "in the dark they have lost him at " + night.d.toFixed(0) + " m");
}

console.log("E. Detain");
{
  const W = world({ guns: false });
  const t = W.mkPed("Nico Reyes", 12, 0, { gang: "vipers", npcWanted: 2 });
  t.flee = 5.4;                                    // as fast as they are: he is not caught
  const j = W.CBZ.custody.take(t, { by: "ss", verb: "detain", officers: W.detail, resist: "run", owner: "president" });
  ok(!!j, "the agents take the job");
  W.secs(40);
  ok(!j.done, "in plain view after 40 s: they are still behind him");
}
{
  const W = world({ walls: CORNER.concat([[20, 12, 34, 12], [26, 18, 60, 18], [34, 12, 34, -20]]), guns: false });
  const t = W.mkPed("Nico Reyes", 16, 10, { gang: "vipers", npcWanted: 2 });
  const j = W.CBZ.custody.take(t, { by: "ss", verb: "detain", officers: W.detail, resist: "run", owner: "president" });
  let sent = false;
  W.each = null;
  W.until(() => t.state === "flee", 10);
  W.walks(t, [[18, 14], [24, 15], [40, 15], [40, -80]], 7.5); sent = true;
  let through = 0, n = 0; const t0 = W.clock;
  W.until(() => { n++; if (W.clock - t0 > 6) for (const a of W.detail) if (W.hit(a.pos.x, a.pos.z, t.pos.x, t.pos.z) && a.speed > 3) { const d = hyp(a, t); if (a._pd != null && a._pd - d > 0.12) through++; a._pd = d; } return j.done; }, 150);
  ok(sent && j.done && j.why === "escaped", "round the corner he gets away (" + j.why + " after " + (W.clock - t0).toFixed(0) + " s)");
  ok(!t.restraint && !t._custody && !t.surrender, "he is a free man, hands down");
  ok(W.said.some((s) => /lost him/i.test(s.line)), "and they say so");
}

console.log("F. somebody tells them where he is");
{
  const W = world({ walls: CORNER.concat([[20, 12, 34, 12], [26, 18, 60, 18], [34, 12, 34, -20]]), guns: false });
  const t = W.mkPed("Marco Bell", 16, 10);
  W.walks(t, [[18, 14], [24, 15], [40, 15]], 7.5);
  W.order("kill", t);
  W.secs(14);
  const M = W.CBZ.manhunt;
  ok(!!M && M.tell(t, t.pos.x, t.pos.z, "tip"), "a tip is taken");
  ok(W.until(() => team(W).some((a) => a.rage === t), 25), "they go there and find him");
}

console.log("G. nobody shoots through his own people, or at a man with his hands up");
{
  // (seen in the page: four of them run after him in a line down a lane, three of them put down by each other)
  const run = (extra) => { const W = world({ crossfire: true, count: true }); for (const [n, x] of [["Agent Vance", -2], ["Agent Moss", -6]]) W.detail.push(W.mkPed(n, x, 0.4, { job: "secret service", _protUnit: "off_republic", armed: true, weapon: "Pistol", ammo: 30 })); W.detail[0].pos.set(2, 0, 0.3); W.detail[1].pos.set(6, 0, -0.3); const t = W.mkPed("Marco Bell", 16, 0, { hp: 9999 }); let x = 16; W.each = (dt) => { x += 3 * dt; t.pos.set(x, 0, 0); }; if (extra) extra(W, t); W.CBZ.cityOrders2.order({ by: "president", verb: "kill", target: t }); W.step(16 * 30); const r = W.rounds || []; return { stray: r.filter((q) => q.stray), n: r.length }; };
  const a = run(); ok(a.stray.length === 0 && a.n > 3, "four agents in a line behind him: " + a.n + " rounds, " + a.stray.length + " into each other");
  const b = run((W) => { for (let i = 0; i < 6; i++) W.mkPed("Somebody " + i, 14 + i * 9, i % 2 ? 1 : -1, { job: "clerk" }); }); ok(b.stray.length === 0 && b.n > 0, "with people in the street: " + b.n + " rounds, " + b.stray.length + " into them");
  // one of the detail who has no order from you, but has him in his sights already
  const W = world({ hunted: true, count: true }), t = W.mkPed("Dale Morrow", 9, 0, { job: "clerk", hp: 9999 }), other = W.mkPed("Agent Pratt", 4, 6, { job: "secret service", _protUnit: "off_republic", armed: true, weapon: "Pistol", ammo: 30 });
  t.group.rotation.y = -Math.PI / 2; W.CBZ.cityOrders2.order({ by: "president", verb: "kill", target: t }); const h = W.CBZ.manhunt.of(t) || W.CBZ.manhunt.open(t, { verb: "kill" });
  for (let i = 0; i < 90 && !W.CBZ.hunted.quit(t); i++) { W.step(1); if (h.prey && h.prey.knows) h.prey.act = "freeze"; if (h.prey) h.prey.wait = 0; other.rage = t; }
  const at = W.clock; other.rage = t; other._aim = 2; let asked = null; for (let i = 0; i < 9 * 30; i++) { if (i % 20 === 0) other.rage = t; W.step(1); if (asked == null && W.said.some((q) => /Still want it done/.test(q.line))) asked = W.clock; }
  const after = (W.rounds || []).filter((q) => q.t > at + 0.001); ok(W.CBZ.hunted.quit(t) || asked != null, "he gives up"); ok(asked != null && asked - at < 1, "they ask you " + (asked == null ? "never" : (asked - at).toFixed(2) + " s later")); ok(after.length === 0, "from the moment his hands are up nobody fires: " + after.length + " rounds (" + [...new Set(after.map((q) => q.by))].join(", ") + ")");
}

{
  // you stand 18 m from them: far enough that an ordinary voice does not reach you, near enough that they do not ring (seen in the page: nobody ever asked, and ten seconds later they took him)
  for (const [d, what] of [[18, "18 m away"], [60, "60 m away"]]) { const W = world({ hunted: true, count: true }); W.ears = true; const t = W.mkPed("Dale Morrow", 9, 0, { job: "clerk", hp: 9999 }); t.group.rotation.y = -Math.PI / 2; W.CBZ.cityOrders2.order({ by: "president", verb: "kill", target: t }); const h = W.CBZ.manhunt.of(t) || W.CBZ.manhunt.open(t, { verb: "kill" }); W.P.pos.set(2.5 + d, 0, 0); let at = null, took = null; for (let i = 0; i < 20 * 30 && took == null; i++) { if (h.prey && !h.prey.quit) { h.prey.act = "freeze"; h.prey.wait = 0; } W.step(1); if (W.CBZ.hunted.quit(t) && at == null) at = W.clock; const O = W.CBZ.cityOrders2.forceOrder(); if (at != null && (!O || O.mode !== "kill")) took = W.clock; } const q = W.said.find((s) => /Still want it done/.test(s.line)); ok(!!q, what + " you hear the question" + (q ? ", from " + q.by : "")); ok(!!q && took - q.t > 9, "and have ten seconds from when you heard it (" + (q ? (took - q.t).toFixed(1) : "none") + ")"); }
}
console.log("G2. the two answers");
{
  // he has given up and you have not answered yet
  const go = (o) => { const W = world({ hunted: true, count: true }); W.ears = true; if (o && o.busy) W.dlg = { who: "The General", choices: [{ id: "yes" }], fns: [] }; const t = W.mkPed("Dale Morrow", 9, 0, { job: "clerk", hp: 9999, gender: (o && o.g) || "m" }); t.group.rotation.y = -Math.PI / 2; W.CBZ.cityOrders2.order({ by: "president", verb: "kill", target: t }); const h = W.CBZ.manhunt.of(t) || W.CBZ.manhunt.open(t, { verb: "kill" }); if (o && o.at != null) W.P.pos.set(o.at, 0, 0); W.up = (s) => { for (let i = 0; i < s * 30; i++) { if (h.prey && !h.prey.quit) { h.prey.act = "freeze"; h.prey.wait = 0; } W.step(1); } }; W.up(2); W.t = t; W.mode = () => (W.CBZ.cityOrders2.forceOrder() || {}).mode || (W.CBZ.custody.jobOf(t) ? "detain" : null); return W; };
  const a = go(), q = (a.asked || [])[0]; ok(!!q && q.choices.length === 2, "two answers stand on the screen: " + (q ? q.choices.map((c) => c.label).join(" / ") : "none")); ok(!!q && q.meta.cinematic === true && q.meta.timeout === 10, "as buttons, with the ten seconds running"); ok((a.asked || []).length === 1, "asked once"); a.answer("yes"); a.rounds = []; a.up(3); ok(a.mode() === "kill" && a.rounds.length > 0, "Do it: they do (" + a.rounds.length + " rounds)");
  const b = go(); b.answer("no"); b.up(3); ok(b.mode() === "detain" && !(b.rounds || []).filter((r) => r.t > 2).length, "Take him alive: they take him, nobody fires"); const c = go({ g: "f", at: 90 }); const cq = (c.asked || [])[0]; ok(!!cq && /her/.test(cq.choices[1].label) && c.said.some((s) => s.by === "phone" && /She's given up/.test(s.line)), "a woman, and you 90 m away: it comes down the line, with the same two (" + (cq ? cq.choices[1].label : "none") + ")");
  const d = go(); d.up(12); ok(d.mode() === "detain" && !d.dlg, "no answer in ten seconds: they take him, and the buttons are gone"); const e = go(); e.CBZ.cityOrders2.standDown(); e.up(0.5); ok(!e.dlg, "you call it off another way: the buttons go too");
  const f = go({ busy: true }); f.up(6); ok(!f.cut && !(f.asked || []).length && f.mode() === "kill", "the General is asking you something: they wait and do not talk over him"); f.answer("yes"); f.up(1.5); ok((f.asked || []).length === 1 && f.mode() === "kill", "then they ask"); f.up(5); ok(f.mode() === "kill", "and your ten seconds are whole"); ok(!f.rounds || !f.rounds.filter((r) => r.hands).length, "with his hands up nobody fired all that time");
}
console.log("H. you are thrown out of office");
{
  const W = world({ count: true }), t = W.mkPed("Marco Bell", 16, 0, { hp: 9999 }); W.order("kill", t); W.secs(3); const n0 = (W.rounds || []).length, on = !!W.CBZ.cityOrders2.forceOrder(); W.CBZ.presidency.emit("ousted", { victim: "You", how: "driven out" }); W.secs(4); ok(on && !W.CBZ.cityOrders2.forceOrder() && W.detail.every((a) => a.rage !== t), "the order you gave is over, and they let him be"); ok((W.rounds || []).length - n0 <= 1, "nobody fires for the last President (" + ((W.rounds || []).length - n0) + ")");
}

console.log((fails ? "MANHUNT: " + fails + " FAILED, " : "MANHUNT: OK ") + passes + " passed");
process.exit(fails ? 1 : 0);

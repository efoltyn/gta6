#!/usr/bin/env node
/* ============================================================
   tools/fivestar-army-check.mjs — THE COLUMN WITH THE REAL ARMY.
   Plain node, no browser. city/armyhunt.js on top of the real city/army.js,
   the battle sim, systems/convoy.js and roadgraph.js (tools/lib/army-world.mjs):
   what a stand-in cannot tell (tools/fivestar-check.mjs has the rules).
   Exit 0 = ok.
============================================================ */
import { boot, settle, src } from "./lib/army-world.mjs";
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const quiet = console.log; const LOG = []; console.log = (...a) => { const s = a.join(" "); if (/^  \((load|script|needs|unit)/.test(s)) LOG.push(s); else quiet(...a); };
function town(o) {
  const upd = [], roads = []; for (let i = -3; i <= 3; i++) { roads.push({ x: i * 160, z: 0, len: 1100, w: 12, vertical: true }); roads.push({ x: -450, z: i * 160, len: 2100, w: 12, vertical: false }); }
  const stands = ["hmmwv", "hmmwv", "jltv", "fmtv", "stryker_apc", "m1_abrams"];
  const W = boot({ blocks: o && o.blocks || [], before: (sb) => {
    const C = sb.CBZ; C.onUpdate = (ord, fn) => { upd.push({ o: ord, fn }); upd.sort((a, b) => a.o - b.o); };
    C._militaryBase = { gate: { x: -1450, z: 0 } }; C.fortBrandtFleet = { list: () => stands.map((id) => ({ id })), records: () => [] };
    C.city = { arena: { roads } }; C.motorcade = { kit: { roadRoute: (a, b) => { const R = C.roadGraph, G = R.of(roads), q = R.route(G, a, b); if (!q) return null; const L = R.lanes(G, q); return { pts: L.pts, radii: L.radii }; } } };
    C.leave = { unseen: (p) => Math.hypot(p.x - C.player.pos.x, p.z - C.player.pos.z) > 60 }; C.game.wanted = 0; } });
  const vmrun = (rel) => { new Function("window", src(rel)).call(W.sb, W.sb); };
  // (the sight rule the city has: open ground is open)
  vmrun("city/armyhunt.js"); W.H = W.CBZ.armyHunt; for (const f of (o && o.files) || []) vmrun(f);
  W.go = async (secs, each) => { for (let t = 0; t < secs; t += 1) { W.step(1, () => { for (const u of upd) u.fn(1 / 20); if (W.alive) { W.P.dead = false; W.P.hp = 1e6; } }); if (each && each(t) === false) break; if (t % 5 === 0) await settle(); } };
  W.five = (on) => { W.CBZ.game.wanted = on ? 5 : 0; W.setStars(on ? 5 : 0); if (on) W.CBZ.game.cityLastKnown = { x: W.P.pos.x, z: W.P.pos.z }; };
  return W;
}
console.log("the column, with the real army");
{
  const W = town(); W.P.pos.set(300, 0, 188); W.alive = true;      // (in a yard beside the road: in the middle of it the column drives over him, and nobody looks for a dead man)
  await W.go(1); W.five(true); let real = null; await W.go(200, (t) => { const c = W.H.columns()[0]; if (c && c.real) { real = { t, d: Math.hypot(c.x - 300, c.z - 188), men: c.men, units: c.units }; return false; } });
  ok(!!real && real.d > 200, "after " + (real && real.t) + " s it is real, " + (real && real.d.toFixed(0)) + " m from you: " + JSON.stringify(real && real.units) + ", " + (real && real.men) + " men"); const F = W.H._cols[0].F; await F.promise; await settle(); await W.go(4);
  const cv = F.driver && F.driver.convoy; ok(!!cv, "the convoy driver has it"); let least = 99, nearest = 999, foot = 0, arrivedAt = null; await W.go(70, (t) => { const c = W.H.columns()[0]; if (c) { if (arrivedAt == null || t < arrivedAt + 2) least = Math.min(least, c.men); nearest = Math.min(nearest, Math.hypot(c.x - 300, c.z - 188)); } const men = (W.CBZ.cityArmy || []).filter((m) => !m.dead && !m.vehicle && !m.inVeh); foot = Math.max(foot, men.length); if (foot > 4 && arrivedAt == null) arrivedAt = t; });
  ok(least === real.men, "nobody is written off on the way (" + least + " of " + real.men + ")"); ok(arrivedAt != null, foot + " soldiers got out, " + arrivedAt + " s after it was real"); ok(nearest < 70, "they are where you were last seen (" + nearest.toFixed(0) + " m)"); ok(W.hurt.n > 0, "and they shoot at you (" + W.hurt.n + " hits)");
  { const L = W.H.ledger(), own = L.menLost, c = W.H.columns()[0]; ok(own <= 3, "a minute of it, and they have lost " + own + " to their own rounds (the sim's bullets hit whoever is in the way; six when they stood in a ring)"); ok(Math.hypot(c.x - 300, c.z - 188) > 12, "they stand on their own side of you, " + Math.hypot(c.x - 300, c.z - 188).toFixed(0) + " m off, not in a ring"); }
  ok(W.CBZ.armyEyes.sees("ground") && Math.hypot(W.CBZ.game.cityLastKnown.x - 300, W.CBZ.game.cityLastKnown.z - 188) < 1, "real soldiers see you, and where they see you is where everybody looks");
  // half of them fall
  const men = (W.CBZ.cityArmy || []).filter((m) => !m.dead && !m.vehicle && !m.inVeh), k = Math.floor(men.length / 2), before = W.H.columns()[0].men; for (let i = 0; i < k; i++) W.CBZ.army.shot(men[i], 999, { head: true }, { key: "rifle" }); await W.go(3); const now = W.H.columns()[0].men, L = W.H.ledger(); ok(before - now >= k - 1 && before - now <= k + 2 && L.menLost === real.men - now, k + " of them fall: the column has " + now + " men, the fort has lost " + L.menLost);
  W.five(false); W.P.pos.set(300, 0, 188); await W.go(14); const c = W.H.columns()[0]; ok(!c || c.state === "home", "your stars are gone: they go home"); W.P.pos.set(300, 0, 900); await W.go(150); ok(!W.H.columns().length && Object.values(W.H.ledger().out).every((v) => !v) && W.CBZ.army.forces().length === 0, "and are off the road, and off the map (" + W.CBZ.army.forces().length + " forces left)");
}
console.log("how long you live in front of them");
{
  const W = town(); W.P.pos.set(300, 0, 188); W.alive = true; await W.go(1); W.five(true); await W.go(200, () => { const c = W.H.columns()[0]; return !(c && c.real); }); await W.H._cols[0].F.promise; await settle();
  // health is counted here: it is given back each step, so they always have a man to shoot at
  let lost = 0, dead = null, first = null, t = 0; const was = W.CBZ.cityHurtPlayer, E = W.CBZ.armyEyes, hit = E.hit; W.CBZ.cityHurtPlayer = (d) => { if (d < 1e4) lost += d; }; E.hit = (d, i, b) => { if (first == null) first = t; return hit(d, i, b); }; await W.go(60, () => { t++; if (lost >= 200 && dead == null) { dead = t; return false; } });
  ok(first != null && dead != null && dead - first >= 4 && dead - first < 25, "from the first round at you, standing in the open in front of the whole column, you live " + (dead - first) + " s");
  for (const b of [[290, 178, 310, 181], [288, 178, 291, 198], [309, 178, 312, 198], [290, 195, 310, 198]]) W.CBZ.colliders.push({ minX: b[0], minZ: b[1], maxX: b[2], maxZ: b[3], y0: -5, y1: 20 }); lost = 0; await W.go(10); const b4 = lost; await W.go(6); ok(lost - b4 < 60, "in a house: " + (lost - b4).toFixed(0) + " in six seconds"); W.CBZ.cityHurtPlayer = was;
}
console.log("your hands go up in front of them");
{
  const W = town({ files: ["city/wayout.js"] }); W.P.pos.set(300, 0, 188); W.alive = true; await W.go(1); W.five(true); await W.go(3); W.H.drop(W.H.bases()[0].id, { x: 300, z: 90 }, 8); const c = W.H._cols.find((q) => q.lift); await c.F.promise; await settle();
  let rounds = 0, head = 0; const E = W.CBZ.armyEyes, hit = E.hit, was = W.CBZ.cityHurtPlayer; E.hit = (d, i, b) => { rounds++; return hit(d, i, b); }; W.CBZ.cityHurtPlayer = function (d, x, z, why, h) { if (h) head++; return was.apply(this, arguments); }; await W.go(40); const r0 = rounds; ok(r0 > 20, "they are shooting at you (" + r0 + " rounds)"); ok(head === 0, "a round in the head is not a second death on top of the limit (" + head + " passed on as one)");
  W.CBZ.wayOut.handsUp(); await W.go(1); rounds = 0; await W.go(12); ok(rounds === 0, "hands up: they stop shooting, not only stop hitting (" + rounds + " rounds in twelve seconds)"); ok(!!W.CBZ.cityHandsUp && W.CBZ.cityHandsUp(), "and that holds until somebody has taken you"); W.P.pos.x += 9; await W.go(8); ok(rounds > 0 && !W.CBZ.cityHandsUp(), "you run for it: they shoot again (" + rounds + ")");
}
console.log("eight men out of a helicopter (city/armylift.js), with the real army");
{
  const W = town(); W.P.pos.set(300, 0, 188); W.alive = true; await W.go(1); W.five(true); await W.go(3);
  const n = W.H.drop(W.H.bases()[0].id, { x: 300, z: 60 }, 8), c = W.H._cols.find((q) => q.lift); ok(n === 8 && !!c, "they are put down 128 m from you"); await c.F.promise; await settle(); await W.go(6); const a = W.H.columns().find((q) => q.id === c.id); ok(!!a && a.men === 8, "eight of them, on foot, counted (" + (a && a.men) + ")"); let near = 1e9; const h0 = W.hurt.n; await W.go(60, () => { const q = W.H.columns().find((k) => k.id === c.id); if (q) near = Math.min(near, Math.hypot(q.x - 300, q.z - 188)); }); ok(near < 70, "they come to where you were seen (" + near.toFixed(0) + " m)"); ok(W.hurt.n > h0, "and they shoot at you (" + (W.hurt.n - h0) + ")"); const e = W.H.columns().find((k) => k.id === c.id); ok(!!e && e.men >= 5, "a minute later " + (e && e.men) + " of them are left");
}
console.log((fails ? "FIVESTAR-ARMY: " + fails + " FAILED, " : "FIVESTAR-ARMY: OK ") + passes + " passed"); process.exit(fails ? 1 : 0);

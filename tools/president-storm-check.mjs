#!/usr/bin/env node
/* ============================================================
   tools/president-storm-check.mjs — THE MEN ON THE LAWN ARE THE MEN IN THE HALL.

   OWNER (2026-12-22): "the crowds outside the White House they can when really
   riled up storm in and search and kill the president or capture etc ... no
   fake shit".

   The gate is lost, and from there on: the real crowd (city/mob.js), the real
   storm (city/president_storm.js), the real house with every wall, stair and
   door, the real guards and what they are told to do (city/protection.js), in
   plain node (tools/lib/security-world.mjs, o.storm: fists, shots and hands on
   an arm are stand-ins; who meets whom, where and when is not).

     node tools/president-storm-check.mjs [--only a,b] [-v] [--desktop]

   What every scene asks of everybody who went in: he came from the lawn, by a
   door, on his own feet (no step longer than legs take, no wall crossed).
   ============================================================ */
import { makeWorld } from "./lib/security-world.mjs";
const argv = process.argv.slice(2), has = (k) => argv.includes(k), V = has("-v"), only = has("--only") ? argv[argv.indexOf("--only") + 1].split(",") : null;
let bad = 0; const fault = (c, m) => { if (c) { bad++; console.log("    FAULT  " + m); } };

// the gate goes, forty thousand people before it. him: where he is; guards: how many of his six are with him; blood: did people die of it
function world(o) {
  const W = makeWorld({ crowd: true, storm: true, device: has("--desktop") ? "desktop" : "phone", approval: 25 }), C = W.CBZ, gz = W.site.rect.maxZ, cx = W.site.cx;
  W.logging = false; W.seat.on = true; C.game.state = "title"; W.run(0.6); C.game.state = "playing";
  const R = Object.fromEntries(C.presidentInteriorRooms().map((r) => [r.key, r])), h = o.at || R[o.room]; W.R = R;
  if (o.other) { // somebody else is President, at his desk; you stand on the grass sixty metres from the house
    W.seat.on = false; const p = C.cityPostNpc(h.x, h.z, { job: "President", name: "Dana Moreau", allowVisibleSpawn: true, floorY: h.floorY }); p.pos.y = h.floorY; p._sid = "x1"; p.controlled = true; p.state = "idle"; W.seat.npc = W.him = p; W.P.pos.set(cx + 24, 0, -760); W.lookAt(cx, -815); W.run(20); }
  else { W.P.pos.set(h.x, h.y != null ? h.y : h.floorY, h.z); W.lookAt(h.x + 1, h.z + 1); W.run(20); }
  const ousted = []; C.presidency.oust = (q) => { ousted.push([+W.T.toFixed(1), q]); W.seat.on = false; W.seat.npc = null; return { successor: { name: "the Vice President" } }; }; C.presidency.charge = (w) => { ousted.push([+W.T.toFixed(1), "charged: " + w]); return true; }; W.ousted = ousted;
  if (o.blood) C.presidentPublic.because("dead", "the dead at the gate", o.blood); else C.presidentPublic.because("curfew", "the curfew", 0.5);
  C.presidentPublic._protestNow(40000); const id = C.presidentPublic.protests()[0].mob; W.mob = id; C.mob.setAnger(id, o.anger || 0.92); C.mob.temper(id, { top: o.anger || 0.95 });
  for (let k = 0; k < 40; k++) { C.presStorm.ready(); W.run(1); C.mob.setAnger(id, o.anger || 0.92); }
  const D = W.det(); for (let i = o.guards != null ? o.guards : 6; i < D.length; i++) { D[i].dead = true; D[i].hp = 0; } if (o.guards === 0) C.protection.get("off_republic").standing = 0;
  if (o.gateDown) for (const q of C.protection._presidential().posts) if (q.ped && /gate/.test(q.id)) { q.ped.dead = true; q.ped.hp = 0; }
  if (o.unarmed) for (const q of C.cityPeds) if (q._protUnit || q._protRole || q.kind === "cop") { q.armed = false; q.ammo = 0; q.hp = q.maxHp = 5000; }
  // the scripted lens: which step of a scene is running, and whether it is in front of him with nobody's head before it
  W.lens = { n: 0, bad: 0, near: 1e9, far: 0, back: 0, at: null }; C.cinePlay = (steps) => { W.lens.n++; W.lens.st = steps[0]; return true; };
  C.onUpdate(39.4, () => { const L = W.lens, st = L.st; if (!st) return; if (st.until()) { L.st = null; L.over = +(W.T - W.t0).toFixed(1); return; } const c = st.cam(), q = W.P.pos, S = C.presStorm._shot(), D = Math.hypot(c.pos.x - q.x, c.pos.z - q.z); L.near = Math.min(L.near, D); L.far = Math.max(L.far, D); L.frames = (L.frames || 0) + 1; if (S && S.way) L.bad++; const dr = Object.values(W.S.doors).sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0]; if ((c.pos.x - q.x) * -dr.nx + (c.pos.z - q.z) * -dr.nz < 0) L.back++; });
  if (o.leave) W.gone = o.leave; W.logging = true; W.t0 = W.T; C.presidentPublic._stormGate(); if (o.hold) for (const d of C.presStorm._H.doors) d.need = 1e9; return W;
}
const T = (W) => +(W.T - W.t0).toFixed(1);
// everybody who goes in, every step of his; when each thing happened
function follow(W, secs, each) {
  const C = W.CBZ, H = C.presStorm._H, FP = W.S.footprints, D = W.S.doors, in_ = (q) => FP.find((f) => q.x > f.minX + 0.4 && q.x < f.maxX - 0.4 && q.z > f.minZ + 0.4 && q.z < f.maxZ - 0.4);
  const L = { door: null, inside: null, found: null, held: null, step: null, over: null, how: null, longest: 0, wall: 0, from: [], n: 0, up: 0, most: 0, idle: 0, stuck: [] }, M = new Map(); let him = null;
  W.run(secs, () => {
    const t = T(W), h = C.presStorm.house(); if (!h) return false;
    if (L.door == null && h.doors.some((d) => d.broken)) L.door = t; if (L.inside == null && h.inside) L.inside = t; if (L.found == null && h.seen) L.found = t; if (L.held == null && h.held) L.held = t; if (L.step == null && h.phase === "out") L.step = t; if (L.over == null && h.how) { L.over = t; L.how = h.how; }
    L.most = Math.max(L.most, h.inside);
    for (const p of C.cityPeds) if (p._stormer && !p.dead) {
      let m = M.get(p); if (!m) { M.set(p, m = { x: p.pos.x, y: p.pos.y, z: p.pos.z, h: !!in_(p.pos), t0: t }); L.n++; if (in_(p.pos)) { fault(true, "somebody began to exist inside the house"); } continue; }
      const s = Math.hypot(p.pos.x - m.x, p.pos.z - m.z); if (s > L.longest) L.longest = s;
      const now = !!in_(p.pos); if (now !== m.h) { const d = Math.min(...Object.values(D).map((q) => Math.hypot(q.x - p.pos.x, q.z - p.pos.z))); if (d > 3.4) { L.wall++; if (V && L.wall < 6) console.log("      through a wall at " + (p.pos.x - W.site.cx).toFixed(1) + "," + (p.pos.z - W.site.cz).toFixed(1) + " (" + d.toFixed(1) + " m from a door)"); } }
      if (p.pos.y > 2.5) L.up++; m.x = p.pos.x; m.y = p.pos.y; m.z = p.pos.z; m.h = now;
    }
    const q = W.P.pos; if (him) { const s = Math.hypot(q.x - him.x, q.z - him.z); if (h.held) L.dragged = (L.dragged || 0) + s; if (s > 1) L.jump = Math.max(L.jump || 0, s); } him = { x: q.x, z: q.z };
    if (each && each(t, h, L)) return true;
    return L.over != null && t > L.over + 25;
  });
  return L;
}
function say(W, L, more) {
  const C = W.CBZ, h = C.presStorm.house() || {}, F = W.fights, k = F.killed.reduce((a, q) => { a[q.who + " by " + q.by] = (a[q.who + " by " + q.by] || 0) + 1; return a; }, {});
  const line = (o) => Object.entries(o).filter(([, v]) => v != null && v !== "").map(([a, v]) => a + ": " + v).join("  /  ");
  console.log("    " + line({ "a door gives": L.door + " s", "inside": L.inside + " s", "found": L.found, "held": L.held, "on the step": L.step, "over": L.over + " s, " + L.how }));
  console.log("    " + line({ "went in, all told": L.n, "at once": L.most, "rooms looked through": h.searched + " of " + h.rooms, "longest step": L.longest.toFixed(2) + " m", "through walls": L.wall, "shots": F.shots, "blows": F.blows, "dead": JSON.stringify(k), "nerve": h.will }));
  if (more) console.log("    " + line(more));
  if (V) { console.log("      " + (h.log || []).join(" | ")); for (const q of W.said.filter((q) => q.t > W.t0)) console.log("      " + (q.t - W.t0).toFixed(1) + " s  " + q.who + ": " + q.line); for (const n of W.crowd.news.filter((n) => n.t > W.t0)) console.log("      " + (n.t - W.t0).toFixed(1) + " s  NEWS " + n.h); }
  if (W.errors.length) { fault(true, "errors"); console.log("    errors " + W.errors.length + ": " + [...new Set(W.errors)].slice(0, 5).join("\n      ")); }
}
const honest = (L) => { fault(L.inside != null && L.door != null && L.inside < L.door, "somebody counted as inside " + (L.door - L.inside).toFixed(1) + " s before a door gave"); fault(L.wall > 0, L.wall + " times somebody went through a wall"); fault(L.longest > 0.6, "a step of " + L.longest.toFixed(2) + " m in a twentieth of a second"); fault(L.n === 0, "nobody went in"); fault(L.inside != null && L.inside < 18, "in the house after " + L.inside + " s: it is a hundred and thirty metres of lawn"); };
const SCENES = {
  /* he sits in his office, nobody between them and him; it is about a curfew. They look for him, find him, bring him out, and he is out */
  taken() { const W = world({ room: "ovaloffice", guards: 0, gateDown: true }), L = follow(W, 420); say(W, L, { "he was moved": (L.dragged || 0).toFixed(0) + " m, longest step " + (L.jump || 0).toFixed(1), "put out": JSON.stringify(W.ousted), "ends": [Math.round(W.P.pos.x - W.site.cx), Math.round(W.P.pos.z - W.site.cz)].join(",") + (W.P.dead ? ", dead" : ", alive") });
    honest(L); fault(L.how !== "ousted", "it ended: " + L.how); fault(!W.ousted.length || L.step == null, "nobody put him out on the step");
    const Z = W.lens; console.log("    the lens on the step: " + Z.n + " time, " + (Z.frames / 20).toFixed(1) + " s, " + Z.near.toFixed(1) + " to " + Z.far.toFixed(1) + " m from him, somebody before it " + (Z.bad / 20).toFixed(1) + " s, behind him " + Z.back + " frames, given back at " + Z.over);
    fault(Z.n !== 1 || !Z.over, "the lens was not put in front of him, or never given back"); fault(Z.back > 0, "the lens stood behind him"); fault(Z.bad > Z.frames * 0.25, "somebody stood before the lens a quarter of the time"); fault(Z.far > 6 || Z.near < 1.5, "too near or too far"); fault(W.P.dead, "they killed a man over a curfew"); },
  /* the same, and people died at his gate */
  blood() { const W = world({ room: "privatesuite", guards: 0, gateDown: true, blood: 0.9 }), L = follow(W, 420); say(W, L, { "he": W.P.dead ? "dead: " + W.P._deathCause : "alive" }); honest(L); fault(L.how !== "killed" || !W.P.dead, "it ended: " + L.how); },
  /* he is on the top floor, every man of his is there and has his rounds, and the crowd is only just furious: they shoot at whoever is inside, and the nerve goes out of the rest */
  held() { const W = world({ room: "stateprivate", anger: 0.73 }), L = follow(W, 420); say(W, L); honest(L); fault(L.how !== "driven", "it ended: " + L.how); fault(!W.fights.shots, "nobody fired a shot"); fault(W.P.dead, "he died of it"); },
  /* the same men against a crowd at the end of its patience: it can go either way, but it costs both of them */
  fight() { const W = world({ room: "ovaloffice" }), L = follow(W, 420); say(W, L); honest(L); fault(!L.how, "it never ended"); const k = W.fights.killed.filter((q) => q.who === "crowd").length; fault(k < 5, "six men with rifles killed " + k); },
  /* he stands on his own lawn when they come over it: nobody has to look for him */
  lawn() { const W = world({ at: { x: -258 + 26, y: 0, z: -770 }, guards: 0, gateDown: true }), L = follow(W, 240); say(W, L, { "put out": W.ousted.length ? "yes" : "no" }); fault(L.how !== "ousted", "it ended: " + L.how); fault(L.found == null || L.found > 45, "seen after " + L.found + " s, on an open lawn"); fault(L.wall > 0, "through a wall"); },
  /* he stays in his office; all his men are there, none of them has a gun and none of them goes down (page, storm3: ten of the crowd fought the same
     four officers in front of the West Wing for five minutes, and the storm was still going on when the film ended) */
  fists() { const W = world({ room: "ovaloffice", unarmed: true }), L = follow(W, 420); say(W, L); honest(L); fault(!L.how, "it never ended"); fault(L.how && L.how !== "ousted" && L.how !== "killed", "it ended: " + L.how); fault(L.found == null || L.found > 200, "past men with empty hands in " + L.found + " s"); },
  /* on the step somebody shoots the man who has him: they are after him again, or he is out; it does not stop there */
  loose() { let shot = 0; const W = world({ room: "ovaloffice", guards: 0, gateDown: true }), H = W.CBZ.presStorm._H, L = follow(W, 420, (t, h) => { if (!shot && h.phase === "out" && H.outT > 1 && H.hold) { shot = t; H.hold.a.dead = true; H.hold.a.hp = 0; } }); say(W, L, { "the man who had him was shot at": shot + " s" }); honest(L); fault(!shot, "nobody had him on the step"); fault(!L.how, "it never ended"); },
  /* and when they get nowhere at all (every door holds), it ends: they lose heart and go home */
  nowhere() { const W = world({ room: "ovaloffice", guards: 0, gateDown: true, hold: true }), L = follow(W, 420); say(W, L); fault(!L.how, "it never ended"); fault(L.over > 260, "it took them " + L.over + " s to see it"); fault(L.wall > 0, "through a wall"); },
  /* the same for a President who is not you: you stand on the grass and see it */
  other() { const W = world({ room: "ovaloffice", guards: 0, gateDown: true, other: true }), q0 = { x: W.him.pos.x, z: W.him.pos.z }; let far = 0, prev = null, step = 0; const L = follow(W, 420, () => { const q = W.him.pos; far = Math.max(far, Math.hypot(q.x - q0.x, q.z - q0.z)); if (prev) step = Math.max(step, Math.hypot(q.x - prev.x, q.z - prev.z)); prev = { x: q.x, z: q.z }; return false; }); say(W, L, { "he was brought": far.toFixed(0) + " m, longest step " + step.toFixed(2), "put out": JSON.stringify(W.ousted), "he is": W.him.dead ? "dead" : "alive, " + W.him.state }); honest(L); fault(L.how !== "ousted", "it ended: " + L.how); fault(W.P.hp < 100, "they beat you for it"); },
  /* he is gone before they are in: they look through the whole house and go home */
  empty() { const W = world({ room: "ovaloffice", guards: 0, gateDown: true }); W.P.pos.set(W.site.rect.minX - 45, 0, W.S.doors.wing.z); const L = follow(W, 700); say(W, L); honest(L); fault(L.how !== "empty", "it ended: " + L.how); },
};
const t0 = Date.now();
for (const k of Object.keys(SCENES)) { if (only && !only.includes(k)) continue; const b0 = bad, t1 = Date.now(); console.log("\n" + k); try { SCENES[k](); } catch (e) { bad++; console.log("    FAULT  " + e.stack.split("\n").slice(0, 6).join(" < ")); } console.log("    " + (bad > b0 ? "FAIL" : "ok") + "  " + ((Date.now() - t1) / 1000).toFixed(0) + " s"); }
console.log("\n" + (bad ? "PRES-STORM: FAIL, " + bad + " fault(s)" : "PRES-STORM: OK") + "  (" + ((Date.now() - t0) / 1000).toFixed(0) + " s)"); process.exit(bad ? 1 : 0);

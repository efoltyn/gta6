#!/usr/bin/env node
/* ============================================================
   tools/police-line-check.mjs — THE POLICE HOLD THE LINE, AND ENOUGH PEOPLE GO THROUGH IT.

   OWNER (2026-12-31): "The police are supposed to keep the rioters apart and
   from overwhelming and storming [the] White House but make it so they
   actually can overwhelm if they have enough manpower and they can loot
   weapons too if they take down cops."

   The real crowd (city/mob.js), the real line, guards, captain and house, in
   plain node (tools/lib/security-world.mjs): a few hundred angry people get
   nowhere at a gate; tens of thousands take it, officer by officer; what the
   officers had is in the crowd's hands afterwards and goes into the house;
   two crowds are kept apart by enough officers, and not by too few.

     node tools/police-line-check.mjs            every scene, side by side; exit 1 on a fault
     node tools/police-line-check.mjs --only many -v
   ============================================================ */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const argv = process.argv.slice(2), only = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : null, V = argv.includes("-v");
let bad = 0; const fault = (c, m) => { if (c) { bad++; console.log("    FAULT  " + m); } };

async function world(o) {
  const { makeWorld } = await import("./lib/security-world.mjs");
  const W = makeWorld(Object.assign({ crowd: true, causes: true, storm: true, device: "phone", approval: 20 }, o)), C = W.CBZ, gz = W.site.rect.maxZ, cx = W.site.cx;
  // he watches from the lawn (o.far: from the other side of the town, where nobody has a body)
  W.P.pos.set(cx + 2, 0, gz - 16); W.lookAt(cx, gz + 10); W.seat.on = true; C.game.state = "title"; W.run(0.6); C.game.state = "playing"; W.logging = true;
  C.paceTime = () => C.dayTime() * 2880 / 150; W.offers = []; C.presidentOffice.offer = (m) => { W.offers.push(m); return m; };
  // what lies and gets up again, and what a fist does (systems/verbs.js, city/police.js are not here)
  W.beaten = 0; W.fell = []; const Vb = C.verbs = C.verbs || {}; Vb.knockdown = (a, q) => { a.ko = Math.max(a.ko || 0, (q && q.dur) || 1.5); W.fell.push(a); return true; }; Vb.groundStrike = Vb.groundKick = (a, t, q) => { if (q && q.onLand) q.onLand(); return true; }; Vb.dismount = () => {};
  Vb.strike = (a, t, q) => { if (q && q.onLand) q.onLand(); return true; };
  C.cityHurtCop = (c, d, q) => { if (q && q.byPlayer !== false) fault(true, "an officer hurt in the player's name"); W.beaten++; c.hp -= d; if (c.hp <= 0) C.cityKillPed(c, q); }; C.cityHurtPed = (c, d, q) => { W.beaten++; c.hp = Math.max(1, c.hp - d); };
  // somebody who goes for a gun on the ground (city/peds.js "loot")
  const drop0 = C.cityDropWeapon; C.cityDropWeapon = (x, z, w, n, q) => { drop0(x, z, w, n, q); const d = C.cityDrops[C.cityDrops.length - 1]; if (q && q.body) q.body._gunDrop = d; return d; };
  C.onUpdate(34.6, (dt) => { for (const p of C.cityPeds) { if (p.state !== "loot" || p.dead || p.ko > 0) continue; const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z, d = Math.hypot(dx, dz); if (d > 0.8) { p.pos.x += dx / d * 4 * dt; p.pos.z += dz / d * 4 * dt; continue; } const i = C.cityNearestDrop(p.pos.x, p.pos.z, 1.85, { y: p.pos.y }); if (i >= 0) C.cityPedTakeDrop(p, i); p.state = "walk"; } });
  W.off = []; C.cityNpcOffense = (p, h, w) => W.off.push([p, h, w]);
  W.heads = () => W.crowd.news.map((n) => n.h).concat(W.acts.filter((a) => a.headline).map((a) => a.headline)); W.acts = []; C.presidency.on("mob", (d) => W.acts.push(d)); C.presidency.on("act", (d) => W.acts.push(d));
  W.K = C.presidentPublic._gate; W.S = C.standoff; W.gz = gz; W.cx = cx;
  if (W.K.prot.active) { const id = W.K.prot.mob; W.K.end("end"); if (id) C.mob.disperse(id, false); W.run(1); } C.mob._reset(); W.run(0.5);
  if (o && o.far) { W.P.pos.set(cx, 0, gz + 420); W.lookAt(cx, gz + 500); W.run(1); }
  return W;
}
const officers = (W, id) => { const A = W.CBZ.mob._agents(), s = W.CBZ.mob._slot(id); let n = 0; for (let i = 0; i < A.hi; i++) if (A.amob[i] === s && A.aside[i] === 1) n++; return n; };
function gate(W, n, anger) {
  const C = W.CBZ, K = W.K, pen = K.pen(), T = K.gateTurn(); C.presidentPublic.because("dead", "the dead at the gate", 1);
  K.start({ here: true, why: { key: "dead", what: "the dead at the gate", w: 1, t: K.now() }, form: Object.assign(W.S.spec("com", { at: { x: pen.at.x, z: pen.at.z, face: pen.face }, side: "opposition", size: n, aspect: 1.35, here: true, bar: T.bar, bow: T.bow }), { full: n }) }); const id = C.presidentPublic.protests()[0].mob; C.mob.setAnger(id, 0.6); W.run(50); C.mob.setAnger(id, anger); C.mob.temper(id, { top: anger }); return id; }      // (they have been angry for a minute: the shields are up)
function track(W, id, secs, stop) {
  const C = W.CBZ, t0 = W.T; let last = null; const L = [];
  W.run(secs, () => { const m = C.mob.get(id); if (!m) return true; last = m; if (V && Math.floor((W.T - t0) / 10) !== L.length - 1) { L.push(1); const w = C.mob.wall(id), l = C.mob.lineOf(id); console.log("   t" + (W.T - t0).toFixed(0), m.stage, m.mood, m.size, "anger", m.anger.toFixed(2), "push", (m.push || 0).toFixed(0), "hold", (m.hold || 0).toFixed(0), "odds", m.odds, "give", (m.give || 0).toFixed(1), "down", m.copsDown, "dead", m.copsDead, "arms", m.arms, "sheets", m.shields, "clubbed", m.clubbed, l ? "line " + l.there + "/" + l.officers + (l.broken ? " broken" : "") : "", w ? "wall " + w.officers + "/" + w.peak + " few " + w.few.toFixed(2) + (m.siege ? " siege" : "") : ""); } return stop(m, W.T - t0); });
  return { m: last, t: W.T - t0 };
}

const SCENES = {
  /* a few hundred furious people, and the officers who are there anyway */
  async few() {
    const W = await world(), id = gate(W, 400, 0.95); const r = track(W, id, 240, (m) => m.stage === "breach");
    fault(r.m.stage === "breach", "four hundred people took the gate after " + r.t.toFixed(0) + " s"); fault(r.m.copsDown > 1, "four hundred people pulled down " + r.m.copsDown + " officers");
    console.log("  400 furious people: " + r.m.copsDown + " officers down, " + r.m.clubbed + " of them knocked over, the gate holds");
  },
  /* tens of thousands of them */
  async many() {
    const W = await world(), C = W.CBZ, id = gate(W, 40000, 0.95); W.run(3); const T = []; let seen = 0, line = null, armed = null;
    const r = track(W, id, 420, (m, t) => { while (seen < m.copsDown) { seen++; T.push(t); } const l = C.mob.lineOf(id); if (l && l.broken && line == null) line = t; if (m.arms && armed == null) armed = t; return m.stage === "breach"; });
    fault(r.m.stage !== "breach", "forty thousand people did not get through in seven minutes"); fault(r.m.copsDown < 4, "they went through and took down only " + r.m.copsDown + " officers"); fault(!r.m.taken, "they took no guns");
    fault(T.length > 4 && T[T.length - 1] - T[0] < 15, "all of them at once");
    const h = W.heads(); fault(!h.some((x) => /attack police officers/.test(x)), "no news of it"); fault(!h.some((x) => /take guns/.test(x)), "no news of the guns");
    const armed0 = r.m.arms, inn = new Set(); if (V) for (const k of [0, 4, 12]) { W.run(k); console.log("   +" + k, C.cityPeds.filter((p) => p._mob && p.armed && p.kind !== "cop").map((p) => (p.dead ? "dead " : "") + (p._stormer ? "stormer " : "") + p.state + " " + p.weapon + (p.ko > 0 ? " ko" : "") + " d" + (p.pos.z - W.gz).toFixed(0)).join(" | ")); } W.run(8, () => { for (const p of C.cityPeds) if (p._stormer && p.armed) inn.add(p); }); 
    console.log("  40,000 of them: first officer down after " + (T[0] || 0).toFixed(0) + " s, " + r.m.copsDown + " down (" + r.m.copsDead + " dead), line gone after " + (line == null ? "-" : line.toFixed(0) + " s") + ", gate after " + r.t.toFixed(0) + " s; " + r.m.taken + " guns and " + r.m.shields + " shields taken, first after " + (armed == null ? "-" : armed.toFixed(0) + " s") + ", " + armed0 + " in their hands at the gate, " + inn.size + " with the first into the house");
    fault(armed0 > 1 && !inn.size, "none of the guns went into the house"); if (V) console.log(h.join("\n"), "\n" + W.said.filter((s) => s.who === "phone" || /sir|gun|officer|line/i.test(s.line)).map((s) => s.who + ": " + s.line).join("\n"));
    fault(W.errors && W.errors.length, "errors: " + (W.errors || []).slice(0, 3).join(" | "));
  },
  /* a street full of people stays full while there are any left to come; and another player's machine has the same ones */
  async deep() {
    const count = (W, id) => { const A = W.CBZ.mob._agents(), s = W.CBZ.mob._slot(id), o = []; for (let i = 0; i < A.hi; i++) if (A.amob[i] === s && A.aside[i] === 0) o.push(A.aord[i]); return o.sort((a, b) => a - b); };
    const thin = (W, id, n) => { const C = W.CBZ, A = C.mob._agents(), s = C.mob._slot(id); for (let i = 0; i < A.hi && n > 0; i++) if (A.amob[i] === s && A.aside[i] === 0 && !C.mob.rigOf(i)) { C.crowds.hurt(i, "a fall", {}); n--; } };
    for (const [size, much] of [[30000, true], [90, false]]) {
      const W = await world({ far: true }), C = W.CBZ, W2 = await world({ far: true }), C2 = W2.CBZ, id = gate(W, size, 0.3); C.mob.temper(id, { top: 0.3 }); W.run(70); const n0 = count(W, id).length;
      const say = [], put = () => { for (const w of say.splice(0)) C2.mobNet.hear(w); };
      C2.mobNet.build(JSON.parse(JSON.stringify(C.mobNet.whole(id)))); C.mobNet.say = (w) => { if (/^(join|fell|out)$/.test(w[0])) say.push(JSON.parse(JSON.stringify(w))); };
      let low = n0; for (let k = 0; k < 5; k++) { thin(W, id, 30); W.run(1); low = Math.min(low, count(W, id).length); W.run(24); put(); W2.run(1); }
      const a = count(W, id), b = count(W2, id), far = C.mob.get(id); console.log("  " + size.toLocaleString("en-US") + " of them, " + n0 + " drawn, 150 of those hurt: " + low + " at the least, " + a.length + " at the end" + (a.length === b.length ? ", and as many on the other machine" : ", but " + b.length + " on the other machine"));
      fault(much && a.length < n0 * 0.85, "nobody came up from behind"); fault(!much && a.length > 90, "more came than there were"); fault(a.join() !== b.join(), "not the same people on the other machine: " + a.filter((x) => !b.includes(x)).slice(0, 5) + " / " + b.filter((x) => !a.includes(x)).slice(0, 5)); fault(!far, "the crowd is gone");
    }
  },
  /* the same, where nobody sees it */
  async away() {
    const W = await world({ far: true }), id = gate(W, 40000, 0.95); const r = track(W, id, 420, (m) => m.stage === "breach");
    fault(r.m.stage !== "breach", "they did not get through"); fault(r.m.copsDown < 4, "only " + r.m.copsDown + " officers down"); fault(!r.m.taken, "no guns taken"); fault(r.m.dead > 0, r.m.dead + " officers counted as dead protesters"); console.log("  the same with nobody there: gate after " + r.t.toFixed(0) + " s, " + r.m.copsDown + " officers down, " + r.m.taken + " guns taken, " + r.m.arms + " in the crowd");
  },
  /* two crowds, and enough officers between them */
  async apart() {
    const W = await world(), C = W.CBZ; W.S.start("com", "fas", { here: true, size: 260 }); W.run(4); const s = W.S.state(), id = s.left.id; const o = W.K.order("between"); fault(!o.ok, "nobody went between them: " + o.why);
    for (const q of [s.left.id, s.right.id]) C.mob.setAnger(q, 0.75);
    let fought = 0; const r = track(W, id, 110, (_m) => { const q = W.S.state(); if (q && _m.fighting) fought++; return !q; });
    console.log("  a few hundred on each side, 14 officers: " + r.m.copsDown + " down, few " + r.m.few + ", " + (fought ? "they fought" : "they are kept apart")); fault(r.m.copsDown > 3, r.m.copsDown + " officers down"); const w = C.mob.wall(id); fault(W.S.state() && !w, "the line is gone");
  },
  /* two big ones, and the same fourteen */
  async broken() {
    const W = await world(), C = W.CBZ; W.S.start("com", "fas", { here: true, size: 9000 }); W.run(4); const s = W.S.state(), id = s.left.id; W.K.order("between");
    for (const q of [s.left.id, s.right.id]) C.mob.setAnger(q, 0.6);
    let gone = null, fight = null, siege = null, had = false, down = 0; const r = track(W, id, 300, (m, t) => { const q = W.S.state(), w = C.mob.wall(id); if (!q || !q.right) return true; const n = C.mob.get(q.right.id); if (w && w.formed) had = true; if ((m.siege || n && n.siege) && siege == null) siege = t; down = Math.max(down, (m.copsDown | 0) + ((n && n.copsDown) | 0)); if (had && !w && gone == null) gone = t; if (gone != null && m.fighting) { fight = t; return true; } });
    fault(!had, "the line never stood"); fault(gone == null, "fourteen officers held nine thousand people apart"); fault(gone != null && fight == null, "nobody fought when the line was gone"); fault(down < 5, "only " + down + " officers down"); fault(C.mob.get(id) && C.mob.get(id).stage === "breach", "a line between two crowds counted as the gate");
    console.log("  9,000 on each side, 14 officers: they push after " + (siege || 0).toFixed(0) + " s, the line is gone after " + (gone || 0).toFixed(0) + " s with " + down + " down, and they are at each other after " + (fight || 0).toFixed(0) + " s"); if (V) console.log(W.heads().join("\n"), "\n" + W.said.filter((x) => x.who === "phone").map((x) => x.who + ": " + x.line).join("\n")); void r;
  },
};
if (only) { console.log(only); await SCENES[only](); process.exit(bad ? 1 : 0); }
const run = (k) => new Promise((ok) => { const p = spawn(process.execPath, [fileURLToPath(import.meta.url), "--only", k].concat(V ? ["-v"] : [])); let o = ""; p.stdout.on("data", (d) => { o += d; }); p.stderr.on("data", (d) => { o += d; }); p.on("close", (c) => { process.stdout.write(o); ok(c); }); });
const Q = Object.keys(SCENES), codes = []; await Promise.all([0, 1, 2].map(async () => { while (Q.length) codes.push(await run(Q.shift())); }));
const f = codes.filter(Boolean).length; console.log(f ? "\nPOLICE LINE: " + f + " scene(s) with a fault" : "\nPOLICE LINE: PASS"); process.exit(f ? 1 : 0);

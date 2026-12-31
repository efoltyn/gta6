#!/usr/bin/env node
/* ============================================================
   tools/standoff-check.mjs — TWO CROWDS FACE OFF, AND THEY ARE SOMEBODY.

   OWNER (2026-12-31): "Two crowds face [off]: your supporters or opposition
   supporters ... fascist supporters and communist supporters ... monarchists
   wanting them to declare themselves king and to build a wall are facing off
   with communists wanting high taxes on rich and businesses nationalized ...
   and [the] President can choose to support either or neither. Uniformed
   crowds and non-uniformed crowds."

   The real movements (city/causes.js), the real standoff (city/standoff.js),
   the real crowd, politics, gate and President's public life, in plain node.

     node tools/standoff-check.mjs            every scene, side by side; exit 1 on a fault
     node tools/standoff-check.mjs --only silent -v
   ============================================================ */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const argv = process.argv.slice(2), only = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : null, V = argv.includes("-v");
let bad = 0; const fault = (c, m) => { if (c) { bad++; console.log("    FAULT  " + m); } };

async function world(o) {
  const { makeWorld } = await import("./lib/security-world.mjs");
  const W = makeWorld(Object.assign({ crowd: true, causes: true, device: "phone", approval: 55 }, o)), C = W.CBZ, gz = W.site.rect.maxZ, cx = W.site.cx;
  // (what the desk can order is not in this world: every order he may give goes through, and is written down)
  W.pressed = []; C.presidency.buttons = () => ["wall", "taxup", "taxdown", "amnesty", "martial", "fascism", "surge"].map((key) => ({ key, ok: true })); C.presidency.press = (key) => { W.pressed.push(key); return { ok: true }; };
  W.P.pos.set(cx + 2, 0, gz - 14); W.lookAt(cx, gz + 10); W.seat.on = true; C.game.state = "title"; W.run(0.6); C.game.state = "playing"; W.logging = true;
  C.paceTime = () => C.dayTime() * 2880 / 150; W.acts = []; W.offers = []; C.presidency.on("act", (d) => W.acts.push(d)); C.presidentOffice.offer = (m) => { W.offers.push(m); return m; };
  W.heads = () => W.crowd.news.map((n) => n.h).concat(W.acts.filter((a) => a.headline).map((a) => a.headline)); C.presidency.on("mob", (d) => { if (d.headline) W.acts.push(d); });
  W.K = C.presidentPublic._gate; W.S = C.standoff; W.gz = gz; W.cx = cx;
  if (o && o.raw) return W;
  if (W.K.prot.active) { const id = W.K.prot.mob; W.K.end("end"); if (id) C.mob.disperse(id, false); W.run(1); } C.mob._reset();
  return W;
}
const bodies = (W, id) => { const A = W.CBZ.mob._agents(), L = []; const slot = W.CBZ.mob._slot(id); for (let i = 0; i < A.hi; i++) if (A.amob[i] === slot && !A.aside[i]) L.push({ x: A.ax[i], z: A.az[i], file: W.CBZ.mob._file(i) }); return L; };
const loyal = (W, id) => W.CBZ.politics.groups().find((g) => g.id === id).loyalty;

const SCENES = {
  /* who they are, how they are dressed, where they stand */
  async stand() {
    const W = await world(), C = W.CBZ;
    for (const [a, b] of [["com", "mon"], ["com", "fas"], ["dem", "rep"], ["ana", "nat"]]) {
      fault(!W.S.start(a, b, { here: true }), a + " and " + b + " did not form"); W.run(2); const s = W.S.state(), L = bodies(W, s.left.id), R = bodies(W, s.right.id), A = C.causes.get(a), B = C.causes.get(b);
      const near = Math.min(...L.map((p) => p.x)) - Math.max(...R.map((p) => p.x)), inside = L.concat(R).filter((p) => p.z < W.gz).length, uni = (q) => q.filter((p) => p.file & 2).length / q.length;
      fault(s.left.name !== A.name || s.right.name !== B.name, "they have no names: " + s.left.name + ", " + s.right.name);
      fault(L.length < 60 || R.length < 60, "only " + L.length + " and " + R.length + " people are there"); fault(near < 8, "they stand " + near.toFixed(1) + " m apart at the start"); fault(inside > 0, inside + " of them inside the wall");
      for (const [id, q] of [[a, L], [b, R]]) { const want = C.causes.get(id).uniform, u = uni(q); fault(want ? Math.abs(u - want) > 0.2 : u > 0, id + ": " + Math.round(u * 100) + "% in uniform, not " + Math.round(want * 100) + "%"); }
      const h = W.heads().filter((x) => x.includes(" face off")).pop() || ""; fault(!(h.includes(A.name) || h.includes(B.name)) || /Two crowds/.test(h), "the news does not say who they are: " + h);
      console.log("  " + a + " and " + b + ": " + L.length + " and " + R.length + " people, " + near.toFixed(1) + " m of road between them, " + Math.round(uni(L) * 100) + "% and " + Math.round(uni(R) * 100) + "% in uniform; \"" + h + "\"");
      W.K.end("end"); C.mob._reset(); W.run(1);
    }
  },
  /* he says nothing at all */
  async silent() {
    const W = await world(), C = W.CBZ; W.S.start("com", "mon", { here: true }); const t0 = W.T; let fight = null, turned = null, bored = null;
    let wall = null; W.run(640, () => { const s = W.S.state(); if (wall == null && s && s.left && C.mob.wall(s.left.id)) wall = W.T - t0; if (!s) { bored = W.T - t0; return true; } if (fight == null && s.fought) fight = W.T - t0; if (s.turned) { turned = W.T - t0; return true; } });
    fault(fight == null, "nobody chose and they never fought"); fault(wall == null || wall > 30, "no officers went in between them"); fault(fight != null && (fight < 150 || fight > 460), "the fight began after " + fight + " s"); fault(turned == null, "nobody was left standing at his gate (" + bored + ")");
    if (turned != null) { W.run(25); const P = W.K.prot, m = C.mob.get(P.mob); fault(!m || m.support || !/^cause:/.test(P.why && P.why.key), "the winners did not turn to him"); fault(m && Math.abs(m.centroid.x - W.cx) > 6, "the winners stand " + (m && (m.centroid.x - W.cx).toFixed(1)) + " m beside the gate"); }
    fault(!W.offers.length, "nobody asked him what he wants to do"); console.log("  officers go between them after " + (wall || 0).toFixed(0) + " s; they fight after " + (fight || 0).toFixed(0) + " s, the winners turn to the gate after " + (turned || 0).toFixed(0) + " s"); if (V) console.log(W.heads().join("\n"), "\n" + W.said.map((s) => s.who + ": " + s.line).join("\n"));
    const o = W.offers[0]; if (o) { console.log("  asked: " + o.line); fault(!o.also || o.also.length !== 1 || !/^Back /.test(o.yes.label) || !/^Back /.test(o.also[0].label), "three answers: " + JSON.stringify([o.yes.label, o.also, o.no.label])); }
  },
  /* he backs one, pays them at once, and the others hear it */
  async back() {
    const W = await world(), C = W.CBZ; W.S.start("com", "mon", { here: true }); W.run(3); const c0 = loyal(W, "com"), m0 = loyal(W, "mon"), sc = W.CBZ.politics.act ? 1 : 0;
    const B = W.S.beats(); fault(B[0].a.label !== "Back communists" || B[0].b.label !== "Back monarchists" || B[0].c.label !== "Stay out", "the microphone: " + [B[0].a.label, B[0].c.label, B[0].b.label]);
    B[0].b.run(); const c1 = loyal(W, "com"), m1 = loyal(W, "mon"); fault(!(m1 > m0 + 3), "the monarchists did not care: " + m0.toFixed(0) + " to " + m1.toFixed(0)); fault(!(c1 < c0 - 1), "the communists did not care: " + c0.toFixed(0) + " to " + c1.toFixed(0));
    const N = B[0].b.next(); fault(!N || N.a.label !== "Become king" || !N.c || N.c.label !== "Build wall", "what they get: " + (N && [N.a.label, N.c && N.c.label, N.b.label])); const s = W.S.state(); fault(s.right.warm !== true && !C.mob.get(s.right.id).warm, "they do not know he is with them");
    if (N && N.c) N.c.run(); const st = C.causes.state(); let ok = st.given.wall != null || st.owed.some((q) => q.w === "wall"); fault(!ok, "the wall was neither ordered nor promised");
    N.a.run(); let fight = null; const t0 = W.T; W.run(200, () => { const q = W.S.state(); if (!q) return true; if (q.fought && fight == null) fight = W.T - t0; });
    console.log("  communists " + c0.toFixed(0) + " to " + c1.toFixed(0) + ", monarchists " + m0.toFixed(0) + " to " + m1.toFixed(0) + (fight != null ? "; the communists go for them after " + fight.toFixed(0) + " s" : "; the communists only shout")); fault(fight != null && fight < 12, "a fight the second he opened his mouth");
    if (V) console.log(W.heads().join("\n"), "\n" + W.said.map((s) => s.who + ": " + s.line).join("\n"));
  },
  /* he takes no side */
  async neither() {
    const W = await world(), C = W.CBZ; W.S.start("soc", "rep", { here: true }); W.run(3); W.S.beats()[0].c.run(); let fought = false, gone = null; const t0 = W.T;
    W.run(160, () => { const s = W.S.state(); if (s && s.fought) fought = true; if (!s) { gone = W.T - t0; return true; } }); fault(fought, "they fought although he told them to go home"); fault(gone == null, "they never went home"); W.run(6);
    fault(C.mob.list().some((m) => m.stage !== "disperse"), "one of them is still in the street"); console.log("  both go home after " + (gone || 0).toFixed(0) + " s");
  },
  /* what he promised and did not do */
  async owed() {
    const W = await world(), C = W.CBZ; W.S.start("mon", "com", { here: true }); W.run(3); W.S.pick("across"); W.S.give(null); fault(C.causes.state().owed.length !== 1, "nobody wrote the promise down"); const l0 = loyal(W, "com");
    W.K.end("end"); C.mob._reset(); let news = null; W.run(3.4 * 150, () => { C.causes._tick(1 / 20); if (W.heads().some((h) => /say the President broke a promise/.test(h))) { news = W.T; return true; } });
    fault(news == null, "a promise nobody remembered"); fault(!(loyal(W, "com") < l0 - 8), "they do not mind: " + l0.toFixed(0) + " to " + loyal(W, "com").toFixed(0)); let back = null; W.S._next(1e9); if (W.K.prot.active) { W.K.end("end"); C.mob._reset(); }      // (whoever else was at the gate goes home first)
    W.run(170, () => { const P = W.K.prot, m = P.mob && C.mob.get(P.mob); if (m && m.name === "Communists") { back = m; return true; } }); fault(!back, "they did not come back"); fault(back && !/^owed:com/.test(W.K.prot.why.key), "they are here about something else");
    console.log("  a promise is broken news after three days, and " + (back ? back.name.toLowerCase() + " are back at the gate" : "nobody comes") + ": \"" + (W.heads().filter((h) => /back outside|promise/.test(h)).pop() || "") + "\"");
  },
  /* the police clear one of them */
  async clear() {
    const W = await world(), C = W.CBZ; W.S.start("com", "fas", { here: true }); W.run(3); const l0 = loyal(W, "com"), id = W.S.state().left.id, r = W.S.clear("gate"); fault(!r.ok, "the captain would not: " + r.why); W.run(20); const m = C.mob.get(id);
    fault(m && m.stage !== "disperse", "they are still there"); fault(!(loyal(W, "com") < l0), "they do not mind being gassed"); const P = W.K.prot, q = P.mob && C.mob.get(P.mob); fault(!q || q.name !== "Fascists", "the others left too"); console.log("  the communists are cleared, the fascists stay: \"" + W.heads().filter((h) => /tear-gas/.test(h)).pop() + "\"");
  },
  /* it comes by itself, early in a term */
  async comes() {
    const W = await world(), C = W.CBZ; W.S._next(W.K.now() + W.K.sec(20)); let at = null; const t0 = W.T; W.run(120, () => { if (W.S.on()) { at = W.T - t0; return true; } }); fault(at == null, "no crowds came"); if (at == null) return; const s = W.S.state(); let there = null;
    W.run(110, () => { const q = W.S.state(); if (q && q.both) { there = W.T - t0; return true; } }); fault(there == null, "they never got there"); console.log("  " + W.S.names().map((n) => n.low).join(" and ") + " set out after " + at.toFixed(0) + " s and are there after " + (there || 0).toFixed(0) + " s");
  },
  /* the first morning: the two of them, then the people who are here about what he inherited, and he is told about whoever is really there */
  async opening() {
    const W = await world({ raw: true }), C = W.CBZ, P = W.K.prot, brief = () => C.presidentPublic.firstBrief(); fault(P.active, "somebody was at the gate before the two of them"); const b0 = brief();
    fault(!/two crowds/.test(b0) || /ten thousand/.test(b0), "nobody is at the gate, and his chief says: " + b0);
    let set = null; const t0 = W.T; W.run(120, () => { if (P.duel) { set = W.T - t0; return true; } }); fault(set == null, "the two of them never came"); W.run(4); const b1 = brief(); fault(/ten thousand/.test(b1), "two crowds are at the gate, and his chief says: " + b1);
    W.K.end("end"); C.mob._reset(); let after = null; const t1 = W.T; W.run(170, () => { if (P.active && !P.duel) { after = W.T - t1; return true; } }); const b2 = brief();
    fault(after == null, "nobody came about what he inherited"); if (after != null) fault(!(P.why && P.why.key === "crisis") || !/ten thousand/.test(b2), "who came: " + JSON.stringify(P.why) + " / " + b2);
    console.log("  two crowds set out after " + (set || 0).toFixed(0) + " s, the people from the news " + (after || 0).toFixed(0) + " s after they left\n  " + b0 + "\n  " + b2);
  },
};
if (only) { console.log(only); await SCENES[only](); process.exit(bad ? 1 : 0); }
const run = (k) => new Promise((ok) => { const p = spawn(process.execPath, [fileURLToPath(import.meta.url), "--only", k].concat(V ? ["-v"] : [])); let o = ""; p.stdout.on("data", (d) => (o += d)); p.stderr.on("data", (d) => (o += d)); p.on("close", (c) => { console.log(o.trimEnd()); ok(c); }); });
const Q = Object.keys(SCENES), codes = []; await Promise.all([0, 1, 2].map(async () => { while (Q.length) codes.push(await run(Q.shift())); }));
const f = codes.filter(Boolean).length; console.log(f ? "\nSTANDOFF: " + f + " scene(s) with a fault" : "\nSTANDOFF: PASS"); process.exit(f ? 1 : 0);

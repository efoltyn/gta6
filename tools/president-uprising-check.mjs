#!/usr/bin/env node
/* ============================================================
   tools/president-uprising-check.mjs — NOBODY IS BORN FURIOUS.

   OWNER (2026-12-22): "the crowds outside the White House they can when
   really riled up storm in ... no fake shit". Measured in the page before
   this: a crowd of 58,650 came into being in one frame at anger 0.95 and
   was through the gate 0.2 s later.

   The real crowd (entities/crowdstore.js, city/mob.js), the real political
   model (city/politics.js), the real public life of the President
   (city/president_public.js), the real fence and gate detail, on the real
   estate, in plain node (tools/lib/security-world.mjs). The people are the
   crowd's own rows; the ones near you are bodies with no fighting brain.

     node tools/president-uprising-check.mjs            every scene; exit 1 on a fault
     --from <ref>   the crowd's files as they were there (numbers only)
     --only a,b     -v (the timeline)     --desktop (default is the phone's crowd)
   ============================================================ */
import { makeWorld } from "./lib/security-world.mjs";
const argv = process.argv.slice(2), has = (k) => argv.includes(k), val = (k) => (has(k) ? argv[argv.indexOf(k) + 1] : null), V = has("-v");
const only = val("--only") ? val("--only").split(",") : null, from = val("--from");
let bad = 0;
const fault = (c, m) => { if (c) { bad++; console.log("    FAULT  " + m); } };

function world(approval, more) {
  const W = makeWorld(Object.assign({ crowd: true, device: has("--desktop") ? "desktop" : "phone", approval, from, oldFiles: ["src/city/mob.js", "src/city/president_public.js", "src/city/protection.js", "src/city/perimeter.js"] }, more));
  const gz = W.site.rect.maxZ, cx = W.site.cx;
  W.at = { gz, cx, lawn: { x: cx + 2, z: gz - 40 }, road: { x: cx, z: gz + 55 } };
  W.P.pos.set(W.at.lawn.x, 0, W.at.lawn.z); W.lookAt(cx, gz);
  W.seat.on = true; W.CBZ.game.state = "title"; W.run(0.6); W.CBZ.game.state = "playing"; W.logging = true;
  return W;
}
// one line a change: what stands at the gate, how it feels, what the page says about it
function watch(W, secs, each) {
  const C = W.CBZ, M = C.mob, S = C.crowds.S, A = M._agents(), born = new Map(), log = { t0: null, first: null, max: 0, breach: null, inView: 0, inViewGone: 0, stages: [], anger: [], souls: [], bodies: 0, hot: null, marks: [] };
  const t00 = W.T; let last = "", prev = new Set();
  W.run(secs, () => {
    const t = +(W.T - t00).toFixed(1), pr = C.presidentPublic.protests()[0], m = pr && pr.mob ? M.get(pr.mob) : null;
    // somebody who was not there a frame ago, or is not there now, on the lens
    const now = new Set(); for (let i = 0; i < A.hi; i++) if (A.amob[i] >= 0) now.add(i);
    const L = W.lens(); let k = 0;
    if (W.logging) for (const i of now) if (!prev.has(i) && k++ < 400 && W.sees(S.x[i], S.y[i], S.z[i], L)) log.inView++;
    prev = now;
    if (m) {
      if (log.first == null) { log.first = t; log.bornAt = m.anger; log.bornSouls = m.size; log.bornBodies = m.agents; }
      log.max = Math.max(log.max, m.anger); log.bodies = Math.max(log.bodies, m.agents); log.souls.push([t, m.size]); log.anger.push([t, m.anger]);
      if (log.hot == null && m.anger >= 0.72) log.hot = t;
      if (m.stage !== last) { log.stages.push(t + " s " + m.stage); last = m.stage; }
      if (log.breach == null && (m.stage === "breach" || m.stage === "inside")) { log.breach = t; }
    } else if (last && last !== "none") { log.stages.push(t + " s gone"); last = "none"; }
    if (each) return each(t, m, log);
  });
  return log;
}
const at = (L, t) => { let v = null; for (const q of L) { if (q[0] > t) break; v = q[1]; } return v; };
const line = (o) => Object.entries(o).map(([k, v]) => k + ": " + v).join("  /  ");

const SCENES = {
  /* a new term at 55%: the controversy he inherited, nothing else. Five minutes at his gate */
  calm() {
    const W = world(55), L = watch(W, 300); fault(L.breach != null, "a calm crowd broke the gate at " + L.breach + " s"); fault(L.max > 0.62, "nobody did anything and the crowd reached anger " + L.max);
    return [W, L];
  },
  /* the country turns on him in one day (approval 25). How a furious crowd comes to be */
  fury() {
    const W = world(55); W.run(1); const C = W.CBZ; C.presidentPublic._reset(); C.politics.setApproval(25);
    const L = watch(W, 600);
    fault(L.first == null, "nobody came"); fault(L.bornAt > 0.5, "the crowd was furious the moment it existed: anger " + L.bornAt); fault(L.bornSouls > 3000, L.bornSouls + " people in one frame");
    fault(L.inView > 0, L.inView + " people came into being on the lens"); fault(L.breach != null && L.breach - L.first < 150, "from nobody to through the gate in " + (L.breach - L.first).toFixed(1) + " s");
    fault(L.breach == null, "a country this angry, left alone for ten minutes, never went for the gate");
    return [W, L];
  },
};

const t0 = Date.now();
for (const k of Object.keys(SCENES)) {
  if (only && !only.includes(k)) continue;
  const b0 = bad, t1 = Date.now(); let r;
  console.log("\n" + k);
  try { r = SCENES[k](); } catch (e) { console.log("    FAULT  " + e.stack.split("\n").slice(0, 5).join(" < ")); bad++; continue; }
  const [W, L, more] = r;
  console.log("    " + line({ "first people at": L.first + " s", "then": L.bornSouls + " people (" + L.bornBodies + " bodies), anger " + L.bornAt, "after 60 s": at(L.souls, L.first + 60) + ", anger " + at(L.anger, L.first + 60), "120 s": at(L.souls, L.first + 120) + ", anger " + at(L.anger, L.first + 120), "240 s": at(L.souls, L.first + 240) + ", anger " + at(L.anger, L.first + 240) }));
  console.log("    " + line({ "angriest": L.max, "furious from": L.hot == null ? "never" : L.hot + " s", "through the gate": L.breach == null ? "never" : L.breach + " s", "stages": L.stages.join(", "), "came into being on the lens": L.inView }));
  if (more) console.log("    " + line(more));
  if (V) for (const n of W.crowd.news) console.log("      " + n.t + " s  " + n.h);
  if (W.errors.length) { const u = [...new Set(W.errors)]; console.log("    errors " + W.errors.length + ": " + u.slice(0, 6).join("\n      ")); }
  console.log("    " + (bad > b0 ? "FAIL" : "ok") + "  " + ((Date.now() - t1) / 1000).toFixed(0) + " s");
}
console.log("\n" + (bad ? "FAIL: " + bad + " fault(s)" : "PASS") + "  (" + ((Date.now() - t0) / 1000).toFixed(0) + " s)");
process.exit(bad ? 1 : 0);

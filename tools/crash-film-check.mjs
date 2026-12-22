#!/usr/bin/env node
/* tools/crash-film-check.mjs — THE FILM SCENES, REHEARSED WITHOUT A CAMERA.

   Runs tools/crash-page.js's film-* scenes in the real city in plain Node
   (tools/lib/city-node.mjs), stepped the way tools/crash-film.mjs steps them,
   and says what will be in the pictures. Slow and heavy: ONE at a time.
   Usage: node --max-old-space-size=4096 tools/crash-film-check.mjs [film-truck,film-pole,..] */
import { readFileSync } from "node:fs"; import { loadGame, startRun } from "./lib/city-node.mjs";
const ONLY = (process.argv[2] || "film-truck,film-pole,film-roll,film-lamp,film-petrol,film-nobelt").split(","), t0 = Date.now(); let fails = 0;
const W = loadGame({ search: "seed=90210", device: process.env.DEVICE || "desktop" }), C = W.CBZ; console.log = W.print;
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + "s ", ...a), ok = (c, n, i) => { if (!c) fails++; say((c ? "ok   " : "FAIL ") + n + (i != null ? "  (" + i + ")" : "")); };
await startRun(W); await W.play(12); C.renderer.render = () => {}; await W.play(60); say("the city is up,", C.cityCars.length, "cars");
const w = globalThis.window || globalThis; w.__film = 1; w.__speed = { step: (n) => { for (let i = 0; i < n; i++) { C.hitstop = 0; C.slowmo = 0; C.stepSim(1 / 60); } } }; w.__crwarm = 1; w.__crfilm = 1; C.bootComplete = true;
const src = readFileSync(new URL("./crash-page.js", import.meta.url), "utf8"), step = (n) => w.__speed.step(n);
const SPENT = {}; { const wrap = (o, k, name) => { const f = o && o[k]; if (typeof f !== "function") return; SPENT[name] = 0; o[k] = function () { const t = process.cpuUsage(); try { return f.apply(this, arguments); } finally { const u = process.cpuUsage(t); SPENT[name] += (u.user + u.system) / 1000; } }; };
  for (const [o, k, n] of [[C, "cityCarImpact", "dent"], [C.npcLife, "spawnCity", "make a person"], [C.npcLife, "claimCity", "find a person"], [C, "cityKillPed", "kill"], [C, "ragdollThrow", "throw"], [C.carGlass, "fold", "glass"], [C.engineBay, "open", "cut the hood"], [C.engineBay, "tick", "bays"], [C.carDents.parts, "show", "parts"], [C, "cityCrashFX", "crash fx"], [C, "cityDamageBuilding", "wall"], [C, "cityBreach", "breach"], [C, "cityShatterBox", "shop glass"], [C, "cityRankEvent", "rank"], [C, "cityCrime", "crime"], [C.debris, "shatter", "shards"], [C.debris, "adopt", "loose parts"], [C.debris, "glassSpray", "crumbs"], [C, "cityHurtPlayer", "hurt you"], [C, "cityUnseat", "unseat"], [C, "boardingAlight", "step out"]]) wrap(o, k, n); }
// PROF=1: which functions those forty frames went to
import inspector from "node:inspector"; const ses = process.env.PROF ? new inspector.Session() : null; if (ses) ses.connect(); const post = (m, p) => new Promise((r, j) => ses.post(m, p, (e, v) => (e ? j(e) : r(v))));
async function prof(on, name) {
  if (!ses) return; if (on) { await post("Profiler.enable"); await post("Profiler.setSamplingInterval", { interval: 500 }); await post("Profiler.start"); return; }
  const { profile: P } = await post("Profiler.stop"), N = new Map(P.nodes.map((q) => [q.id, q])), par = new Map(); for (const q of P.nodes) for (const c of q.children || []) par.set(c, q.id); const inc = new Map(), self = new Map(), dt = P.timeDeltas;
  P.samples.forEach((id, i) => { const seen = new Set(), key = (q) => q.callFrame.functionName + " " + q.callFrame.url.split("/").pop() + ":" + (q.callFrame.lineNumber + 1), k0 = key(N.get(id)); self.set(k0, (self.get(k0) || 0) + dt[i]); for (let q = id; q != null; q = par.get(q)) { const k = key(N.get(q)); if (!seen.has(k)) { seen.add(k); inc.set(k, (inc.get(k) || 0) + dt[i]); } } });
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map((q) => "        " + (q[1] / 1000).toFixed(0).padStart(6) + " ms  " + q[0]).join("\n"); say(name + ": inclusive\n" + top(inc, 60)); say(name + ": self\n" + top(self, 16));
}
let thrown = []; { const T = C.ragdollThrow; C.ragdollThrow = function (p, v, at) { const r = T.call(C, p, v, at); thrown.push({ p, took: r, from: [p.pos.x, p.pos.y, p.pos.z], v: Math.hypot(v.vx, v.vz) }); return r; }; }
for (const s of ONLY) {
  thrown = [];
  w.__cr = s; w.__crrun = null; let r; try { r = JSON.parse(await (0, eval)(src)); } catch (e) { ok(false, s + ": sets up", String(e.stack).split("\n").slice(0, 3).join(" | ").slice(0, 400)); continue; }
  const R = w.__crrun; if (!R || !R.a) { ok(false, s + ": sets up", r.err); continue; }
  const { a, b, X, Z } = R, met = () => a._crash && (a._crash.T > 0 || (a._crash.n || 0) > 0 || a._crash.hard > 0), sp = (c) => (c ? Math.hypot(c.vx || 0, c.vz || 0) : 0), v0 = [sp(a), sp(b)]; let n = 0;
  // what the frames round the contact cost, and on what (CPU time: another busy program does not count)
  const slow = [], ms = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; }, one = () => { for (const k in SPENT) SPENT[k] = 0; const q = ms(); step(1); slow.push([ms() - q, Object.entries(SPENT).filter((e) => e[1] > 1.5).sort((x, y) => y[1] - x[1]).slice(0, 6).map((e) => e[0] + " " + e[1].toFixed(0)).join(", ")]); };
  while (n < 12) { one(); n++; } await prof(true); while (n < 300 && !met()) { one(); n++; } const at = slow.length - 1; for (let i = 0; i < 40; i++) one(); await prof(false, s);
  say(`     ${s}: usual step ${slow.map((x) => x[0]).sort((x, y) => x - y)[slow.length >> 1].toFixed(0)} ms cpu; ` + slow.map((x, i) => [i - at, x]).filter((q) => q[0] >= -1).sort((x, y) => y[1][0] - x[1][0]).slice(0, 6).map((q) => `[contact ${q[0] < 0 ? "" : "+"}${q[0]}: ${q[1][0].toFixed(0)} ms: ${q[1][1]}]`).join(" ")); const mid = [sp(a), sp(b)]; step(20);
  let k = 0; const rest = () => [a, b].filter(Boolean).every((c) => sp(c) < 0.05 && !(c._crash && c._crash.on && !c._crash.still)); while (k < 720 && !rest()) { step(1); k++; } step(/petrol|nobelt|roll/.test(s) ? 100 : 20);
  const F = R.J(), A = F.a; ok(n < 300, `${s}: they meet`, `${n} frames, ${v0.map((x) => x.toFixed(1)).join(" and ")} m/s, 0.7 s later ${mid.map((x) => x.toFixed(1)).join(" and ")}`); ok(k < 720, `${s}: it comes to rest`, ((k + 60) / 60).toFixed(1) + " s, " + Math.hypot(...A.at).toFixed(0) + " m from the spot");
  say("     " + JSON.stringify(F.a).slice(0, 900)); if (F.b) say("     " + JSON.stringify(F.b).slice(0, 300));
  if (s === "film-roll") ok(Math.abs(A.crash.rolled) > 60, s + ": it goes over", A.crash.rolled + " deg"); if (s === "film-lamp") ok(A.parts.lamps === 1 && A.lamps === true, s + ": the left one is out and the right one burns", "broken " + A.parts.lamps + ", lit " + A.lamps);
  if (s === "film-petrol") ok(F.burning || F.fire === "lit", s + ": it burns, by the sparks", F.fire + ", " + F.petrol + " puddles"); if (s === "film-nobelt") { ok(thrown.length > 0 && thrown.every((t) => t.took), s + ": thrown through the screen, by the bodies' solver", thrown.length + ", at " + thrown.map((t) => t.v.toFixed(1)).join(" and ") + " m/s"); ok(thrown.every((t) => Math.abs(t.p.group.position.y - R.y0) < 0.6 && Math.hypot(t.p.pos.x - t.from[0], t.p.pos.z - t.from[2]) > 0.8), s + ": he lies on the road", thrown.map((t) => Math.hypot(t.p.pos.x - t.from[0], t.p.pos.z - t.from[2]).toFixed(1) + " m on, " + (t.p.dead ? "dead" : "alive, " + Math.round(t.p.hp)) + ", " + (t.p.group.position.y - R.y0).toFixed(2) + " m up").join("; ")); }
  if (s === "film-truck") ok(A.crash.left + A.crash.right > 0.15 && Object.values(A.parts.doors).some((d) => d >= 2), s + ": its side is stove in and the doors with it"); if (s === "film-pole") ok(A.crash.pole > 0.6, s + ": wrapped round it", A.crash.pole + " m");
}
const m = {}; for (const x of W.errors.concat(W.loadErrors.map(String))) if (!/no network|Failed to parse URL/.test(x)) { const k = String(x).split("\n").slice(0, 3).join(" | ").slice(0, 260); m[k] = (m[k] || 0) + 1; } ok(!Object.keys(m).length, "nothing threw", JSON.stringify(m).slice(0, 1500));
console.log("\n  " + (fails ? fails + " FAILED" : "all of it holds") + "   (" + ((Date.now() - t0) / 60000).toFixed(1) + " min)"); process.exit(fails ? 1 : 0);

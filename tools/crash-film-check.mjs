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
let thrown = []; { const T = C.ragdollThrow; C.ragdollThrow = function (p, v, at) { const r = T.call(C, p, v, at); thrown.push({ p, took: r, from: [p.pos.x, p.pos.y, p.pos.z], v: Math.hypot(v.vx, v.vz) }); return r; }; }
for (const s of ONLY) {
  thrown = [];
  w.__cr = s; w.__crrun = null; let r; try { r = JSON.parse(await (0, eval)(src)); } catch (e) { ok(false, s + ": sets up", String(e.stack).split("\n").slice(0, 3).join(" | ").slice(0, 400)); continue; }
  const R = w.__crrun; if (!R || !R.a) { ok(false, s + ": sets up", r.err); continue; }
  const { a, b, X, Z } = R, met = () => a._crash && (a._crash.T > 0 || (a._crash.n || 0) > 0 || a._crash.hard > 0), sp = (c) => (c ? Math.hypot(c.vx || 0, c.vz || 0) : 0), v0 = [sp(a), sp(b)]; let n = 0;
  const slow = []; while (n < 300 && !met()) { step(1); n++; } for (let i = 0; i < 40; i++) { const q = performance.now(); step(1); slow.push(performance.now() - q); } const mid = [sp(a), sp(b)]; step(20);
  let k = 0; const rest = () => [a, b].filter(Boolean).every((c) => sp(c) < 0.05 && !(c._crash && c._crash.on && !c._crash.still)); while (k < 720 && !rest()) { step(1); k++; } step(/petrol|nobelt|roll/.test(s) ? 100 : 20);
  const F = R.J(), A = F.a; ok(n < 300, `${s}: they meet`, `${n} frames, ${v0.map((x) => x.toFixed(1)).join(" and ")} m/s, 0.7 s later ${mid.map((x) => x.toFixed(1)).join(" and ")}`); ok(k < 720, `${s}: it comes to rest`, ((k + 60) / 60).toFixed(1) + " s, " + Math.hypot(...A.at).toFixed(0) + " m from the spot");
  say("     " + JSON.stringify(F.a).slice(0, 900)); if (F.b) say("     " + JSON.stringify(F.b).slice(0, 300));
  if (s === "film-roll") ok(Math.abs(A.crash.rolled) > 60, s + ": it goes over", A.crash.rolled + " deg"); if (s === "film-lamp") ok(A.parts.lamps === 1 && A.lamps === true, s + ": the left one is out and the right one burns", "broken " + A.parts.lamps + ", lit " + A.lamps);
  if (s === "film-petrol") ok(F.burning || F.fire === "lit", s + ": it burns, by the sparks", F.fire + ", " + F.petrol + " puddles"); if (s === "film-nobelt") { ok(thrown.length > 0 && thrown.every((t) => t.took), s + ": thrown through the screen, by the bodies' solver", thrown.length + ", at " + thrown.map((t) => t.v.toFixed(1)).join(" and ") + " m/s"); ok(thrown.every((t) => Math.abs(t.p.group.position.y - R.y0) < 0.6 && Math.hypot(t.p.pos.x - t.from[0], t.p.pos.z - t.from[2]) > 0.8), s + ": he lies on the road", thrown.map((t) => Math.hypot(t.p.pos.x - t.from[0], t.p.pos.z - t.from[2]).toFixed(1) + " m on, " + (t.p.dead ? "dead" : "alive, " + Math.round(t.p.hp)) + ", " + (t.p.group.position.y - R.y0).toFixed(2) + " m up").join("; ")); }
  if (s === "film-truck") ok(A.crash.left + A.crash.right > 0.15 && Object.values(A.parts.doors).some((d) => d >= 2), s + ": its side is stove in and the doors with it"); if (s === "film-pole") ok(A.crash.pole > 0.6, s + ": wrapped round it", A.crash.pole + " m");
}
const m = {}; for (const x of W.errors.concat(W.loadErrors.map(String))) if (!/no network|Failed to parse URL/.test(x)) { const k = String(x).split("\n").slice(0, 3).join(" | ").slice(0, 260); m[k] = (m[k] || 0) + 1; } ok(!Object.keys(m).length, "nothing threw", JSON.stringify(m).slice(0, 1500));
console.log("\n  " + (fails ? fails + " FAILED" : "all of it holds") + "   (" + ((Date.now() - t0) / 60000).toFixed(1) + " min)"); process.exit(fails ? 1 : 0);

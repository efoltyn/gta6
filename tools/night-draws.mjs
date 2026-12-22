#!/usr/bin/env node
/* tools/night-draws.mjs — WHAT THE NIGHT DRAWS, BY NAME, in plain node.
   (tools/lib/city-node.mjs with a WebGL that draws nothing: the renderer really
   walks the scene, culls it and asks for every draw, and the draws are counted.
   One town of Gang City, the phone profile. ONE city at a time on this Mac.)

     nice -n 10 node --max-old-space-size=4096 tools/night-draws.mjs [slice] [desktop]

   The passage between buildings of the night-cost photographs: nobody's light on;
   your torch; two officers' torches; all three. For each: the draw calls, and what
   each step added, by the name of what is drawn. Then the game step, every system
   timed by itself. */
import { bootCity } from "./lib/city-node.mjs";
import { checkSlice } from "./lib/city-slice.mjs";
const args = process.argv.slice(2), desktop = args.includes("desktop"), town = checkSlice(args.find((a) => a !== "desktop") || "gangcity-downtown");
const W = await bootCity({ search: "?mode=city&seed=90210&slice=" + town + (desktop ? "" : "&device=phone"), hz: 30, device: desktop ? "desktop" : "phone", render: true });
const C = W.CBZ, g = C.game, P = C.player; C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
if (g.state !== "playing") C.startRun();
for (let i = 0; i < 400 && g.state !== "playing"; i++) await W.settle(0.5);
await W.settle(3);
const A = C.city.arena, gy = (x, z) => A.groundHeightAt(x, z), rd = C.renderer.renderBufferDirect;
console.log(town + (desktop ? " (desktop)" : " (phone)") + ", ready in " + Math.round(W.wall() / 1000) + " s, " + C.cityPeds.length + " people");
const S = C.SLICES[town] || { x: 0, z: -700 }; let at = null, best = -1;
for (const l of A.lots || []) for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const x = l.cx + i * (l.w || 30) / 12, z = l.cz + j * (l.d || 30) / 12, q = C.alleyGapAt(x, z); if (q.inside || q.w < 3.2 || q.w > 9 || Math.hypot(x - S.x, z - S.z) > 240) continue; let n = 0; for (const k of [-16, -8, 8, 16]) { const o = C.alleyGapAt(x + (q.ax <= q.az ? 0 : k), z + (q.ax <= q.az ? k : 0)); if (!o.inside && o.w < 11) n++; } if (n > best) { best = n; at = { x, z, yaw: q.ax <= q.az ? 0 : Math.PI / 2 }; } }
const fx = Math.sin(at.yaw), fz = Math.cos(at.yaw), cast = [];
const place = () => { P.pos.set(at.x, gy(at.x, at.z) + 0.05, at.z); P.hp = 100; P.dead = false; g.wanted = 0; C.dayCount(6); C.dayPhase(0.75); if (C.cam) { C.cam.yaw = at.yaw + Math.PI; C.cam.pitch = 0.05; } cast.forEach((c, i) => { const s = (i - 0.5) * 2.4, x = at.x + fx * 10 + fz * s, z = at.z + fz * 10 - fx * s; c.pos.set(x, gy(x, z), z); c.group.rotation.y = at.yaw + Math.PI; c.group.visible = true; c.searchT = 5; }); };
const go = async (sec) => { for (let i = 0; i < sec * 30; i++) { place(); W.frame(1 / 30); if (i % 6 === 0) await new Promise((r) => setImmediate(r)); } };
const count = () => { const n = {}; C.renderer.renderBufferDirect = function (cam, sc, geo, mat, o) { let q = o, name = ""; for (let i = 0; q && i < 4 && !name; i++, q = q.parent) name = q.name || ""; const k = (name || (mat && mat.name) || (geo && geo.type) || "?").replace(/[\d.:_-]+/g, "#").slice(0, 44) + (cam && cam.isOrthographicCamera ? " (shadow)" : ""); n[k] = (n[k] || 0) + 1; return rd.apply(this, arguments); }; C.camera.updateMatrixWorld(true); C.renderFrame(); C.renderer.renderBufferDirect = rd; return n; };
const sum = (n) => Object.values(n).reduce((a, b) => a + b, 0);
const show = (what, n, was) => { const d = Object.keys(Object.assign({}, n, was)).map((k) => [k, (n[k] || 0) - (was[k] || 0)]).filter((q) => q[1]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 14); console.log("  " + what.padEnd(26) + String(sum(n)).padStart(5) + " draws  " + d.map((q) => (q[1] > 0 ? "+" : "") + q[1] + " " + q[0]).join(", ")); };
g.cityInv = g.cityInv || {}; g.cityInv.Flashlight = 1; if (C.cityHolster) try { C.cityHolster(true); } catch (e) {}
C.playerFlashlight.set(false); await go(6); const dark = count(); show("nobody's light on", dark, {});
C.playerFlashlight.set(true); await go(2); const torch = count(); show("your torch", torch, dark);
C.playerFlashlight.set(false); while (C.cityCops.filter((c) => !c.dead && !c.swat).length < 2 && C.citySpawnCop) C.citySpawnCop(at.x + fx * 11, at.z + fz * 11, false); cast.push(...C.cityCops.filter((c) => !c.dead && !c.swat).slice(0, 2)); await go(4); const cops = count(); show("two officers' torches", cops, dark);
C.playerFlashlight.set(true); await go(2); const all = count(); show("all three", all, cops);
const rec = [], back = []; for (const L of [C.updaters, C.always]) for (const u of L) { const f = u.fn, r = { ms: 0, max: 0, k: u.order + " " + String(f).replace(/\s+/g, " ").slice(0, 90) }; rec.push(r); back.push([u, f]); u.fn = function () { const a = performance.now(); try { return f.apply(this, arguments); } finally { const d = performance.now() - a; r.ms += d; if (d > r.max) r.max = d; } }; }
await go(4); for (const [u, f] of back) u.fn = f;
console.log("  the step, by system (ms a step, worst):"); for (const r of rec.sort((a, b) => b.ms - a.ms).slice(0, 16)) console.log("    " + (r.ms / 120).toFixed(2).padStart(6) + " " + r.max.toFixed(1).padStart(6) + "  " + r.k);
const mine = rec.filter((r) => /^(1\.9|7\.4|34\.4|54\.7|54\.8|54\.9|90\.5) /.test(r.k)); console.log("  the night's own systems:"); for (const r of mine) console.log("    " + (r.ms / 120).toFixed(3).padStart(7) + " " + r.max.toFixed(1).padStart(6) + "  " + r.k.slice(0, 70));
const E = W.errors.filter((e) => /nightsight|nighttorches|beamshadows|playerflashlight|wetmirror|shopglow|nightstreet/.test(String((e.e && e.e.stack) || e.e))); console.log("  the night threw " + E.length + (E[0] ? ": " + String(E[0].e.stack).split("\n").slice(0, 2).join(" ") : ""));
process.exit(0);

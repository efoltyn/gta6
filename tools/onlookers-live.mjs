#!/usr/bin/env node
/* tools/onlookers-live.mjs: A FIGHT DRAWS A RING, A SHOT EMPTIES THE STREET.

   The whole real city in plain node (tools/lib/city-node.mjs). You walk into a
   crowd and beat a man up with your fists; later, among other people, you fire.
   Everybody who stood or walked outdoors within 15 m when it began (not the man himself, not the
   posted, not your own) is followed for twelve seconds and counted once, as the
   strongest thing he did:
     runs       his state was "flee" for half a second or more
     films      held a phone at it
     backs off  got 1.5 m or more further away with his face to it
     watches    stood and faced it for two seconds or more
     walks off  6 m or more away on his feet
     goes on    none of it
   Slow (minutes to boot) and heavy: ONE at a time.
     node --max-old-space-size=4096 tools/onlookers-live.mjs      ROOT=/path/to/tree asks another tree */
import path from "node:path"; import { pathToFileURL } from "node:url";
const root = path.resolve(process.env.ROOT || new URL("..", import.meta.url).pathname), { loadGame, startRun } = await import(pathToFileURL(path.join(root, "tools/lib/city-node.mjs")).href);
const t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + "s ", ...a);
const W = loadGame({ frontier: !!process.env.FRONTIER, search: "seed=90210", device: "desktop", root }), C = W.CBZ, g = C.game; console.log = W.print; let played = 0; C.onUpdate(0.001, (dt) => { played += dt; });
const sim = async (sec, each) => { const from = played; while (played - from < sec) { await W.play(1); if (each) each(played - from); } };
say("scripts ran"); await startRun(W); await W.play(12); C.renderer.render = () => {}; await sim(3); say("playing");
const P = C.player, free = (p) => p && !p.dead && !p.inCar && p.pos && !p._parked && !p.controlled && !p.staffPost && !p.vendor && p.kind !== "cop" && !(p.ko > 0) && p.group && p.group.parent && !p._attending && !p._npcAttached && p.state !== "sit" && !(p.char && p.char.sitting) && !(p.enterT > 0) && Math.abs(p.pos.y || 0) < 1.2 && !(C.cityNav && C.cityNav.indoorLotAt && C.cityNav.indoorLotAt(p.pos.x, p.pos.z)), d2 = (p, q) => Math.hypot(p.pos.x - q.x, p.pos.z - q.z);
function crowd(not) { let b = null, bn = -1; const L = C.cityPeds.filter((p) => free(p) && !(not && d2(p, not) < 60)); for (const a of L) { let n = 0; for (const c of L) if (d2(c, a.pos) < 15) n++; if (n > bn) { bn = n; b = a; } } return b; }
const goTo = (p, off) => { P.pos.x = p.pos.x + off; P.pos.z = p.pos.z + 0.4; P.pos.y = p.pos.y; };
async function scene(name, secs, start, each, not) {
  g.wanted = 0; const a = crowd(not); goTo(a, 5); await sim(4); const v = C.cityPeds.filter((p) => free(p)).sort((x, y) => d2(x, P.pos) - d2(y, P.pos))[0]; if (!v) { say(name + ": nobody there"); return null; }
  goTo(v, 1.2); if (C.cam) C.cam.yaw = Math.atan2(-(v.pos.x - P.pos.x), -(v.pos.z - P.pos.z)); const at = { x: v.pos.x, z: v.pos.z }, M = C.cityPeds.filter((p) => p !== v && free(p) && d2(p, at) < 15).map((p) => ({ p, d0: d2(p, at), flee: 0, film: 0, face: 0, back: 0, stand: 0 }));
  start(v); await sim(secs, (t) => { each(v, t); g.wanted = Math.min(g.wanted || 0, 1); P.hp = P.maxHp || 100; for (const m of M) { const p = m.p; if (p.dead || !p.group) continue; const dt = 1 / 30, d = d2(p, at), yaw = p.group.rotation.y, to = Math.atan2(at.x - p.pos.x, at.z - p.pos.z), nk = p.char && p.char.neck ? p.char.neck.rotation.y : 0; let e = Math.abs(((to - yaw - nk + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI); m.n = (m.n || 0) + 1; if (p.state === "flee") m.flee++; if (p.state === "film" || p._gawkT > 0) m.film++; if (e < 0.7) { m.face++; if ((p.speed || 0) < 0.4) m.stand++; m.dFace = Math.max(m.dFace || 0, d - m.d0); } m.d = d; m.nan = m.nan || (p.panic !== undefined && !(p.panic >= 0)); } });
  const n = M.length ? Math.max(...M.map((m) => m.n || 0)) : 0, half = n / secs / 2, T = { runs: 0, films: 0, "backs off": 0, watches: 0, "walks off": 0, "goes on": 0 };
  for (const m of M) { const k = m.flee > half ? "runs" : m.film > half ? "films" : (m.dFace || 0) > 1.5 && m.stand > half ? "backs off" : m.stand > 4 * half ? "watches" : (m.d || 0) - m.d0 > 6 ? "walks off" : "goes on"; T[k]++; }
  if (process.env.WHO) { const st = {}; for (const m of M) { const k = [m.p.kind, m.p.archetype, m.p.state, m.p.alarmed > 0 ? "alarmed" : "", (m.p.panic || 0) > 0 ? "afraid" : ""].join(" "); st[k] = (st[k] || 0) + 1; } say("      they are: " + JSON.stringify(st).slice(0, 400)); }
  say(name + ": of " + M.length + " within 15 m " + Object.entries(T).map(([k, q]) => q + " " + k).join(", ") + "; fear that is no number: " + M.filter((m) => m.nan).length); return at;
}
const rounds = +(process.env.ROUNDS || 3); let last = null; let hits = 0;
for (let r = 0; r < rounds; r++) { hits = 0; last = await scene("fists " + (r + 1), 12, () => {}, (v, t) => { if (t > hits * 0.75 && hits < 10 && C.punch && !v.dead) { hits++; if (d2(v, P.pos) < 2.2 || hits < 3) { goTo(v, 1.1); } C.punch(v); } }, last) || last; await sim(6); }
for (let r = 0; r < rounds; r++) { let shot = 0; last = await scene("a shot " + (r + 1), 12, () => { try { C.unlockWeapon && C.unlockWeapon("pistol", { select: true }); } catch (e) {} g.cityHolstered = false; }, (v, t) => { if (t > 1 && shot < 2 && t > 1 + shot * 1.2) { shot++; if (C.cityPostEvent) C.cityPostEvent({ type: "gunshot", pos: P.pos, radius: 40, intensity: 0.9 }); if (C.cityPanic) C.cityPanic(P.pos.x, P.pos.z, 1, P); } }, last) || last; g.cityHolstered = true; await sim(8); }
const E = {}; for (const x of W.errors) if (!/no network|parse URL/.test(x)) { const k = String(x).split("\n")[0].slice(0, 160); E[k] = (E[k] || 0) + 1; } say("errors " + JSON.stringify(E)); process.exit(0);

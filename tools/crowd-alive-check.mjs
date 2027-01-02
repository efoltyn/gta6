/* IS ANYBODY IN A CROWD A STATUE? The whole game without a screen, as a phone plays it: the crowd before the White House with a
   line of officers before it, calm, then shot at. In every picture each body near enough to be looked at is read joint by joint:
     statue    how long nothing of him moved at all
     jerky     he goes somewhere, and his legs hold still between two pictures
     arm up    how long an empty hand stayed over his head without coming down
     node --max-old-space-size=6000 tools/crowd-alive-check.mjs [--gang] [--root another/checkout] */
import path from "node:path"; import { pathToFileURL } from "node:url";
const A = process.argv, opt = (k, d) => A.includes(k) ? A[A.indexOf(k) + 1] : d, ROOT = path.resolve(opt("--root", "."));
const { loadGame, startRun } = await import(pathToFileURL(ROOT + "/tools/lib/city-node.mjs")); let bad = 0;
globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} bezierCurveTo() {} quadraticCurveTo() {} ellipse() {} addPath() {} };
// (this computer's own time counts a quarter: about thirty pictures a second)
{ const now = performance.now.bind(performance); performance.now = () => now() * 0.25; }
const G = loadGame({ device: "phone", frontier: !A.includes("--gang"), search: "seed=90210" }), C = G.CBZ, P = C.player; await startRun(G, { origin: "hustler" }); C.cityHour(10.5);
const ok = (n, v, x) => { if (!v) bad++; G.print(v ? "  ok " : "  BAD", n, x === undefined ? "" : typeof x === "string" ? x : JSON.stringify(x)); }, step = (n) => G.play(n), real = () => Number(process.hrtime.bigint()) / 1e6;
const list = () => C.mob.list().filter((m) => m.agents > 20).sort((a, b) => b.agents - a.agents); { const t = C.presidency.site().gate; P.pos.set(t.x + 20, C.floorAt(t.x + 20, t.z + 20), t.z + 20); } await step(60);
let M = list()[0]; if (!M) { G.print("no crowd"); process.exit(1); }
const f = M.face, at = (d, s) => ({ x: M.centroid.x + Math.sin(f) * d + Math.cos(f) * (s || 0), z: M.centroid.z + Math.cos(f) * d - Math.sin(f) * (s || 0) }), you = at(M.rad + 12);
C.mob.line(M.id, { at: at(M.rad + 4), spawnAt: at(M.rad + 7), face: f + Math.PI, width: 14, n: 10, kind: "police", gas: 0 });
let turn = 0, seen = 0; const F0 = new THREE.Vector3(); const look = () => { P.hp = 100; P.dead = false; P.pos.set(you.x, C.floorAt(you.x, you.z), you.z); C.cam.yaw = Math.atan2(you.x - M.centroid.x, you.z - M.centroid.z) + turn; C.camera.getWorldDirection(F0); if (seen++ > 20 && F0.x * (M.centroid.x - you.x) + F0.z * (M.centroid.z - you.z) < 0) { seen = 0; turn = Math.PI - turn; } };
for (const t = performance.now(); performance.now() - t < 8000;) { look(); await step(1); }
const J = (p) => { const c = p.char, L = c.low || {}, a = []; for (const o of [c.parts.la, c.parts.ra, L.la, L.ra, c.neck, c.body, c.parts.ll, c.parts.rl, L.ll, L.rl]) if (o) a.push(o.quaternion.x, o.quaternion.y, o.quaternion.z); return a; };
async function watch(tag, secs, each) {
  const R = new Map(), v = new THREE.Vector3(); let ms = 0, n = 0;
  for (let k = 0, t0 = performance.now(), was = t0; was - t0 < secs * 1000; k++) {
    if (each) each(k); look(); const t = real(); await step(1); ms += real() - t; n++; const now = performance.now(), dt = (now - was) / 1000; was = now; const cam = C.camera.position, F = new THREE.Vector3(); C.camera.getWorldDirection(F);
    for (const p of new Set([...C.cityPeds, ...C.cityCops])) {
      if (!p || p.dead || p.ko > 0 || p.inCar || !p.char || !p.char.parts || !p.char.parts.ra || !p.group.visible || p._ragActive || p._outN > 0) { R.delete(p); continue; }
      v.copy(p.group.position).sub(cam); const d = v.length(); if (d > 45 || v.dot(F) < 0.9 * d) { R.delete(p); continue; }
      const q = J(p), r = R.get(p), x = p.group.position.x, z = p.group.position.z; if (!r) { R.set(p, { q, x, z, still: 0, most: 0, t: 0, go: 0, held: 0, up: 0, upMost: 0, d, way: 0 }); continue; }
      let m = 0, legs = 0; for (let i = 0; i < q.length; i++) { const e = Math.abs(q[i] - r.q[i]); m += e; if (i >= 18) legs += e; } const went = Math.hypot(x - r.x, z - r.z); r.t += dt; r.d = d; r.way += went;
      r.still = m < 1e-5 && went < 1e-4 ? r.still + dt : 0; r.most = Math.max(r.most, r.still); if (went / dt > 0.6) { r.go++; if (legs < 1e-4) r.held++; }
      const c = p.char, hand = (a) => a && a.rotation.x < -1.9 && a.rotation.x > -4; r.up = c.pose !== "coverHead" && !c._pubProp && !p._pubProp && !p._mobShield && !p.armed && (hand(c.parts.la) || hand(c.parts.ra)) ? r.up + dt : 0; if (r.up > r.upMost) { r.upMost = r.up; r.how = (c.pose || "-") + "/" + (p._mobPose || "") + " " + c._ab + "/" + c._aa + [c.parts.la.rotation.x, c.parts.ra.rotation.x].map((v) => v.toFixed(1)) + (c._walk && c._walk.on ? " lent" : "") + (c._carry && c._carry.length ? " carries" : "") + " " + (p.state || "") + (c.handsUp ? " hands up" : ""); }
      r.q = q; r.x = x; r.z = z; r.cop = C.cityCops.includes(p); r.st = p.state; r.sp = p._mob;
    }
  }
  const L = [...R.values()].filter((r) => r.t > 1), g = L.filter((r) => r.go > 8), pct = (a, k) => a.length ? +a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))].toFixed(2) : 0;
  const o = { bodies: L.length, officers: L.filter((r) => r.cop).length, statue: [pct(L.map((r) => r.most), 0.5), pct(L.map((r) => r.most), 1)], officer: pct(L.filter((r) => r.cop).map((r) => r.most), 1), going: g.length, pace: pct(g.map((r) => r.way / r.t), 0.5), jerky: pct(g.map((r) => r.held / r.go), 0.5), jerkiest: pct(g.map((r) => r.held / r.go), 1), armUp: [pct(L.map((r) => r.upMost), 0.9), pct(L.map((r) => r.upMost), 1)], how: L.sort((a, b) => b.upMost - a.upMost).slice(0, 3).map((r) => r.how + " " + r.upMost.toFixed(1)), ms: +(ms / n).toFixed(1), frames: n };
  G.print(tag, JSON.stringify(o)); return o;
}
M = C.mob.get(M.id) || M; G.print("line", JSON.stringify(M.line), "officers in the world", C.cityCops.filter((c) => !c.dead).length, "crowd", M.agents, "at", Math.hypot(M.centroid.x - you.x, M.centroid.z - you.z).toFixed(0), "m");
const calm = await watch("calm ", 8);
const shoot = () => { const S = C.crowds, near = []; for (let r = 0; r < S.hi(); r++) if (S.S.life[r] === S.ALIVE) near.push([Math.hypot(S.S.wx[r] - P.pos.x, S.S.wz[r] - P.pos.z), r]); near.sort((a, b) => a[0] - b[0]); if (near[0]) S.shoot(near[0][1], { cal: 1.2, byPlayer: true, cause: "gunfire", fromX: P.pos.x, fromZ: P.pos.z }); if (C.cityAlarm) C.cityAlarm(P.pos.x, P.pos.z, 45, 3); C.mob.alarm(P.pos.x, P.pos.z, 45); };
const shot = await watch("shot ", 5, (k) => { if (k === 0 || k === 8) shoot(); });
ok("nobody near is a statue", calm.statue[1] < 0.15 && shot.statue[1] < 0.15, [calm.statue[1], shot.statue[1]]); ok("whoever runs, his legs run", shot.jerkiest < 0.1, [shot.jerky, shot.jerkiest]); ok("no empty hand stays in the air", calm.armUp[1] < 1.5 && shot.armUp[1] < 2.5, [calm.how, shot.how]);
G.print(G.errors.length, "errors", G.errors.slice(0, 3).join("\n").slice(0, 500)); process.exit(bad ? 1 : 0);

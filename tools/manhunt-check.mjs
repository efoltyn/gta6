#!/usr/bin/env node
/* ============================================================
   tools/manhunt-check.mjs — THE MEN YOU SEND KNOW WHAT THEY SEE.

   Plain node, no browser. The real systems/brain.js (eyes), aitactics.js (the
   throttled look), city/restrain.js, custody.js, orders.js and manhunt.js in a
   vm, with walls that block sight and legs, and a light that can be turned
   down. A man in this world who is in a rage walks at the man he rages at and
   shoots him when the line is clear, as in city/peds.js.

     A. in plain view: they go for him at once, and it ends as it always did
     B. round a corner and gone: they run to where they last saw him, look
        around there, and lose him. They never turn to where he really is.
     C. one of them sees him again: all of them hear it
     D. in the dark he is lost in the open at a distance he is seen at by day
     E. Detain: a runner in plain view is chased for as long as he is seen;
        round the corner he gets away, and he is a free man
     F. told where he is (a tip): they go there
   Exit 0 = ok.
============================================================ */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const FILES = ["src/systems/brain.js", "src/systems/aitactics.js", "src/city/restrain.js", "src/city/custody.js", "src/city/orders.js", "src/city/manhunt.js"];
const SRC = {};
for (const f of FILES) { const p = path.join(ROOT, f); if (existsSync(p)) SRC[f] = readFileSync(p, "utf8"); }

class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
const hyp = (a, b) => Math.hypot((a.pos || a).x - (b.pos || b).x, (a.pos || a).z - (b.pos || b).z);

// walls are segments [x0, z0, x1, z1]
function cross(ax, az, bx, bz, w) {
  const d = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const a = d(ax, az, bx, bz, w[0], w[1]), b = d(ax, az, bx, bz, w[2], w[3]), c = d(w[0], w[1], w[2], w[3], ax, az), e = d(w[0], w[1], w[2], w[3], bx, bz);
  return a * b < 0 && c * e < 0;
}
function world(o) {
  o = o || {};
  const walls = o.walls || [];
  const W = { upd: [], said: [], acts: [], kills: [], left: [], clock: 0, light: 1, emits: [] };
  const hit = (ax, az, bx, bz) => walls.some((w) => cross(ax, az, bx, bz, w));
  W.hit = hit;
  const P = W.P = { pos: new V3(0, 0, 0), dead: false, driving: false, _vehicle: null, isPlayer: true };
  const peds = W.peds = [];
  const root = { add() {}, remove() {} };
  const mkPed = W.mkPed = (name, x, z, extra) => {
    const pos = new V3(x, 0, z);
    const p = Object.assign({ name, pos, target: new V3(x, 0, z), group: { position: pos, rotation: { y: 0 }, parent: root, visible: true }, char: {}, dead: false, gender: "m",
      hp: 100, maxHp: 100, armed: false, weapon: null, job: "", state: "idle", rage: null, speed: 0, ko: 0, fear: 0, controlled: false, cash: 0 }, extra || {});
    peds.push(p);
    return p;
  };
  const legs = (p, x, z, spd, dt, stop) => {
    const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
    if (d <= (stop || 0.3)) { p.speed = 0; return d; }
    const s = Math.min(spd * dt, d), nx = p.pos.x + dx / d * s, nz = p.pos.z + dz / d * s;
    p.group.rotation.y = Math.atan2(dx, dz);
    if (!hit(p.pos.x, p.pos.z, nx, nz)) { p.pos.x = nx; p.pos.z = nz; p.speed = spd; } else p.speed = 0;
    return d;
  };
  const CBZ = W.CBZ = {
    game: { mode: "city" }, economyMode: () => true, player: P, CONFIG: {}, city: { playerActor: P },
    onUpdate: (ord, fn) => { W.upd.push({ o: ord, fn }); W.upd.sort((a, b) => a.o - b.o); },
    interactions: { register() {}, registerZone() {}, registerSource() {}, describe() {}, refresh() {} },
    cityPeds: peds, cityCops: [], cityCars: [],
    citySay: (p, line) => { W.said.push({ t: W.clock, by: p && p.name, line }); return true; },
    worldDay: () => 3, nightTrack: () => 0.5 + 0.5 * W.light,
    presidency: { seat: () => ({ id: "republic", kind: "country" }), emit: (k, d) => W.emits.push({ k, d, t: W.clock }) },
    protection: { get: (id) => (id === "off_republic" ? { id, memberPedRefs: W.detail } : null), release(p) { p._mo = null; }, moveToward: (p, x, z, spd, dt) => { p.state = "walk"; legs(p, x, z, spd, dt, 0.3); } },
    politics: { act: (verb, a) => { W.acts.push({ t: W.clock, verb, target: a.target, by: a.by }); return { ok: true }; } },
    npcTransitionSafe: () => false,
    leave: { go: (b, q) => { W.left.push({ b, tag: q && q.tag }); return {}; }, unseen: () => false },
    cityKillPed: (p) => { if (!p.dead) { p.dead = true; p.hp = 0; W.kills.push({ p, t: W.clock }); } },
    cityUnpostNpc: () => false,
    clearLineOfFire: (ax, ay, az, bx, by, bz) => !hit(ax, az, bx, bz),
  };
  // systems/navgrid.js in effect: round the ends of the walls
  const nodes = []; for (const w of walls) for (const [x, z] of [[w[0], w[1]], [w[2], w[3]]]) for (const [a, b] of [[1.5, 1.5], [1.5, -1.5], [-1.5, 1.5], [-1.5, -1.5]]) nodes.push({ x: x + a, z: z + b });
  CBZ.navGrid = { ready: () => true, inWindow: () => true, standable: () => true, lineBlocked: (ax, az, bx, bz) => hit(ax, az, bx, bz),
    plan: (s, g) => { const N = nodes.concat([g]), best = new Map([[s, { d: 0, p: null }]]), done = new Set(); for (;;) { let u = null, bd = 1e9; for (const [k, v] of best) if (!done.has(k) && v.d < bd) { bd = v.d; u = k; } if (!u) return null; if (u === g) break; done.add(u); for (const n of N) if (!done.has(n) && !hit(u.x, u.z, n.x, n.z)) { const d = bd + Math.hypot(n.x - u.x, n.z - u.z), o = best.get(n); if (!o || d < o.d) best.set(n, { d, p: u }); } } const out = []; for (let k = g; k; k = best.get(k).p) out.unshift({ x: k.x, z: k.z }); return out; } };
  W.detail = [
    mkPed("Agent Cole", 2, 1, { job: "secret service", _protUnit: "off_republic", armed: true, weapon: "Pistol", ammo: 30 }),
    mkPed("Agent Ruiz", 3, -1, { job: "secret service", _protUnit: "off_republic", armed: true, weapon: "Pistol", ammo: 30 }),
  ];
  const sb = { window: null, CBZ, THREE: { Raycaster: class { set() {} intersectObjects() { return []; } }, Vector3: V3 }, console, Math, Object, Array, Set, Map, WeakMap, WeakSet, Float32Array, Int32Array, Uint8Array, JSON, isFinite, Number, String, Date, Infinity, NaN, parseInt, parseFloat, performance: { now: () => W.clock * 1000 }, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {} };
  sb.window = sb;
  vm.createContext(sb);
  for (const f of FILES) if (SRC[f]) vm.runInContext(SRC[f], sb, { filename: f });
  if (CBZ.brain && CBZ.brain.perception) CBZ.brain.perception.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz), "city"), CBZ.brain.perception.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz));
  if (CBZ.brain && CBZ.brain.perception) CBZ.brain.perception.setLight(() => W.light);
  const DT = 1 / 30;
  W.guns = o.guns !== false;                     // (false: they never fire, so a chase can be watched)
  W.step = (n) => { for (let i = 0; i < (n || 1); i++) {
    W.clock += DT;
    CBZ.now = W.clock * 1000;
    for (const u of W.upd) u.fn(DT);
    if (W.each) W.each(DT);
    // peds.js in effect: a rage walks at its man, and shoots down a clear line
    for (const p of peds) {
      if (p.dead) continue;
      if (p.rage && !p.rage.dead) {
        const t = p.rage; p.state = "fight";
        const clear = !hit(p.pos.x, p.pos.z, t.pos.x, t.pos.z);
        if (!clear || hyp(p, t) > 14) legs(p, t.pos.x, t.pos.z, 4.6, DT, 1);
        p._aim = clear && hyp(p, t) < 25 ? (p._aim || 0) + DT : 0;
        if (W.guns && p._aim > 1.2) CBZ.cityKillPed(t);
      } else if (p.state === "flee" && !p.restraint) legs(p, p.target.x, p.target.z, p.flee || 4.6, DT, 0.5);
    }
  } };
  W.secs = (s) => W.step(Math.round(s * 30));
  W.until = (fn, maxS) => { for (let i = 0; i < Math.round((maxS || 60) * 30); i++) { if (fn()) return true; W.step(1); } return !!fn(); };
  // he walks a path, whatever is said to him
  W.walks = (p, pts, spd) => { let i = 0; const was = W.each; W.each = (dt) => { if (was) was(dt); if (p.dead || i >= pts.length) return; if (legs(p, pts[i][0], pts[i][1], spd, dt, 0.4) <= 0.5) i++; }; };
  W.order = (verb, t) => CBZ.cityOrders2.order({ by: "president", verb, target: t });
  return W;
}
// how nearly a man walks at a point, over what he walked: 1 = straight at it
const team = (W) => W.detail;

console.log("A. in plain view");
{
  const W = world();
  const t = W.mkPed("Marco Bell", 22, 0);
  const r = W.order("kill", t);
  ok(r.ok && r.n === 2, "two agents take the order");
  W.step(3);
  ok(team(W).every((a) => a.rage === t), "they see him: they go for him at once");
  ok(W.until(() => t.dead, 15), "he is shot");
  W.secs(1);
  ok(team(W).every((a) => !a._order && !a.rage), "the order is over, and they are free");
}

console.log("B. round the corner and gone");
// a long wall north to south at x = 20; he steps round its north end (z = 12) and walks away south behind it, 60 m
const CORNER = [[20, -90, 20, 12]];
{
  const W = world({ walls: CORNER, guns: false });
  const t = W.mkPed("Marco Bell", 16, 10);
  W.walks(t, [[18, 14], [23, 14], [24, -70]], 7.5);
  W.order("kill", t);
  ok(W.until(() => team(W).some((a) => a.rage === t), 2), "they went for him while he was in view");
  W.until(() => W.hit(team(W)[0].pos.x, team(W)[0].pos.z, t.pos.x, t.pos.z) && W.hit(team(W)[1].pos.x, team(W)[1].pos.z, t.pos.x, t.pos.z), 8);
  const at = { x: t.pos.x, z: t.pos.z }, t0 = W.clock;
  let know = 0, n = 0, near = 99; const eyes = [];
  // 25 s in which nobody can see him (the open side of the wall: they may come round it and see him 60 m down)
  W.until(() => { n++; if (W.clock - t0 > 3 && team(W).some((a) => a.rage === t && W.hit(a.pos.x, a.pos.z, t.pos.x, t.pos.z))) know++; near = Math.min(near, ...team(W).map((a) => hyp(a, { x: 21, z: 14 }))); if (!eyes.length && team(W).some((a) => a.rage === t) && W.clock - t0 > 3) eyes.push(Math.min(...team(W).map((a) => hyp(a, t)))); return W.clock - t0 > 25; }, 40);
  ok(know === 0, "three seconds after he is out of sight nobody aims at him through the wall (" + (know / 30).toFixed(1) + " s of it)");
  ok(near < 3, "they went to the corner he was last seen at (" + near.toFixed(1) + " m from it)");
  ok(eyes.length === 1 && eyes[0] > 25, "from there they look down the wall and see him, " + (eyes[0] || 0).toFixed(0) + " m off");
}
{
  // the same corner, but behind it a yard with another wall: once round, he is gone for good
  const W = world({ walls: CORNER.concat([[20, 12, 34, 12], [26, 18, 60, 18], [34, 12, 34, -20]]), guns: false });
  const t = W.mkPed("Marco Bell", 16, 10);
  W.walks(t, [[18, 14], [24, 15], [40, 15], [40, -60]], 7.5);
  W.order("kill", t);
  const over = W.until(() => team(W).every((a) => !a._order), 150);
  const A = team(W)[0];
  ok(over, "they do not hunt for ever: the order ended at " + W.clock.toFixed(0) + " s");
  ok(!t.dead && team(W).every((a) => !a.rage), "nobody is after him any more, and he is alive");
  ok(W.said.some((s) => /lost him/i.test(s.line)), "and you are told: " + JSON.stringify((W.said.filter((s) => /lost/i.test(s.line))[0] || {}).line || "nothing said"));
  ok(W.emits.some((e) => e.k === "guards-lost" && e.d.name === "Marco Bell"), "the country can hear of it (guards-lost)");
  ok(hyp(A, t) > 25, "they were nowhere near him (" + hyp(A, t).toFixed(0) + " m)");
}

console.log("C. one of them sees him again");
{
  const W = world({ walls: [[20, -60, 20, 12]], guns: false });
  const t = W.mkPed("Marco Bell", 16, 10);
  const c = W.mkPed("Agent Vance", 40, -30, { job: "secret service", _protUnit: "off_republic", armed: true, weapon: "Pistol", ammo: 30, _order: null });
  W.detail.push(c);
  W.walks(t, [[18, 14], [23, 14], [28, -26]], 7.5);
  W.order("kill", t);
  // the third man stands on the far side of the wall: he sees him coming down
  ok(W.until(() => c.rage === t, 12), "the man on the far side sees him");
  W.secs(1.5);
  const M = W.CBZ.manhunt, k = M && M.where(t, W.detail[0]);
  ok(!!k && k.how === "seen" && hyp(k, t) < 6, "all of them know where he was seen now: they have radios");
}
{
  // your own crew has none: two of them, far apart, the wall between them
  const W = world({ walls: [[20, -60, 20, 12]], guns: false });
  W.CBZ.presidency.seat = () => null; W.detail.length = 0; W.peds.splice(0, 2);
  const x = W.mkPed("Dre", 2, 1, { kind: "crew", recruited: true, armed: true, weapon: "Pistol", ammo: 30 }), y = W.mkPed("Tio", 34, -28, { kind: "crew", recruited: true, armed: true, weapon: "Pistol", ammo: 30 });
  const t = W.mkPed("Marco Bell", 16, 10);
  W.walks(t, [[18, 14], [23, 14], [28, -20]], 7.5);
  const r = W.CBZ.cityOrders2.order({ by: "player", verb: "kill", target: t });
  ok(r.ok && r.n === 2, "two of your crew take it");
  ok(W.until(() => y.rage === t && W.clock > 1.5 && !(x.rage === t), 12), "the one on the far side sees him, the other does not");
  const d = hyp(x, y), M = W.CBZ.manhunt, kx = M && M.where(t, x);
  ok(!!kx && (d < 28 || kx.since > 0.6), "the other, " + d.toFixed(0) + " m off, does not know it (" + (kx ? kx.since.toFixed(1) + " s old" : "no belief") + ")");
}
{
  // a running man close by, round a corner: heard
  const run = (spd) => { const W = world({ walls: [[14, -40, 14, 9]], guns: false }); W.detail.length = 1; W.peds.splice(1, 1);
    const t = W.mkPed("Marco Bell", 12, 8); W.walks(t, [[13, 11], [16, 11], [17, 4], [17, -6], [17, 4], [17, -6], [17, 4], [17, -6], [17, 4]], spd); W.order("kill", t); W.secs(1);
    let heard = false; W.until(() => { const k = W.CBZ.manhunt && W.CBZ.manhunt.where(t, W.detail[0]); if (k && k.how === "heard") heard = true; return heard; }, 6); return heard; };
  ok(run(5), "a man running just round the corner is heard");
}

console.log("D. in the dark");
{
  const run = (light) => { const W = world({ guns: false }); W.light = light; const t = W.mkPed("Marco Bell", 12, 0); W.walks(t, [[400, 0]], 6.2); W.order("kill", t); W.secs(14); const r = team(W).some((a) => a.rage === t); return { r, d: Math.min(...team(W).map((a) => hyp(a, t))) }; };
  const day = run(1), night = run(0.05);
  ok(day.r, "by day they still have him at " + day.d.toFixed(0) + " m");
  ok(!night.r, "in the dark they have lost him at " + night.d.toFixed(0) + " m");
}

console.log("E. Detain");
{
  const W = world({ guns: false });
  const t = W.mkPed("Nico Reyes", 12, 0, { gang: "vipers", npcWanted: 2 });
  t.flee = 5.4;                                    // as fast as they are: he is not caught
  const j = W.CBZ.custody.take(t, { by: "ss", verb: "detain", officers: W.detail, resist: "run", owner: "president" });
  ok(!!j, "the agents take the job");
  W.secs(40);
  ok(!j.done, "in plain view after 40 s: they are still behind him");
}
{
  const W = world({ walls: CORNER.concat([[20, 12, 34, 12], [26, 18, 60, 18], [34, 12, 34, -20]]), guns: false });
  const t = W.mkPed("Nico Reyes", 16, 10, { gang: "vipers", npcWanted: 2 });
  const j = W.CBZ.custody.take(t, { by: "ss", verb: "detain", officers: W.detail, resist: "run", owner: "president" });
  let sent = false;
  W.each = null;
  W.until(() => t.state === "flee", 10);
  W.walks(t, [[18, 14], [24, 15], [40, 15], [40, -80]], 7.5); sent = true;
  let through = 0, n = 0; const t0 = W.clock;
  W.until(() => { n++; if (W.clock - t0 > 6) for (const a of W.detail) if (W.hit(a.pos.x, a.pos.z, t.pos.x, t.pos.z) && a.speed > 3) { const d = hyp(a, t); if (a._pd != null && a._pd - d > 0.12) through++; a._pd = d; } return j.done; }, 150);
  ok(sent && j.done && j.why === "escaped", "round the corner he gets away (" + j.why + " after " + (W.clock - t0).toFixed(0) + " s)");
  ok(!t.restraint && !t._custody && !t.surrender, "he is a free man, hands down");
  ok(W.said.some((s) => /lost him/i.test(s.line)), "and they say so");
}

console.log("F. somebody tells them where he is");
{
  const W = world({ walls: CORNER.concat([[20, 12, 34, 12], [26, 18, 60, 18], [34, 12, 34, -20]]), guns: false });
  const t = W.mkPed("Marco Bell", 16, 10);
  W.walks(t, [[18, 14], [24, 15], [40, 15]], 7.5);
  W.order("kill", t);
  W.secs(14);
  const M = W.CBZ.manhunt;
  ok(!!M && M.tell(t, t.pos.x, t.pos.z, "tip"), "a tip is taken");
  ok(W.until(() => team(W).some((a) => a.rage === t), 25), "they go there and find him");
}

console.log((fails ? "MANHUNT: " + fails + " FAILED, " : "MANHUNT: OK ") + passes + " passed");
process.exit(fails ? 1 : 0);

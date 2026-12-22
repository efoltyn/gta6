#!/usr/bin/env node
/* ============================================================
   tools/fivestar-check.mjs — FIVE STARS: THE ARMY COMES FOR YOU.
   Plain node, no browser. The real city/wanted.js, city/armyhunt.js and
   systems/brain.js in a small world with walls and a light.

     A. eyes: a soldier who looks at you and a gunship over you SEE you, by the
        rules everybody sees by; what they see is the one "last seen"
     B. the column: it leaves the fort, is missing there, drives the road for as
        long as the road is, is real soldiers near you, and what is lost is lost
     C. the hunt: who goes where you were, who holds the crossings, how they
        search, and how long you live in front of them
     D. the roadblock comes from somewhere (the real city/police.js)
   Exit 0 = ok.
============================================================ */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(o) { return this.set(o.x, o.y, o.z); } }
const cross = (ax, az, bx, bz, w) => { const d = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px); return d(ax, az, bx, bz, w[0], w[1]) * d(ax, az, bx, bz, w[2], w[3]) < 0 && d(w[0], w[1], w[2], w[3], ax, az) * d(w[0], w[1], w[2], w[3], bx, bz) < 0; };
export function world(o) {
  o = o || {};
  const W = { upd: [], clock: 0, light: 1, walls: o.walls || [], roof: null, notes: [], said: [] };
  const hit = (ax, az, bx, bz) => W.walls.some((w) => cross(ax, az, bx, bz, w));
  const under = (x, z) => W.roof && x > W.roof[0] && x < W.roof[2] && z > W.roof[1] && z < W.roof[3];
  const P = W.P = { pos: new V3(0, 0, 0), dead: false, driving: false, isPlayer: true, vx: 0, vz: 0 };
  const CBZ = W.CBZ = { game: { mode: "city", state: "playing", wanted: 0, heat: 0 }, now: 0, CONFIG: {}, player: P, playerChar: { group: { rotation: { y: 0 }, position: P.pos } }, economyMode: () => true,
    CITY: { starHeat: [0, 300, 650, 1100, 3200, 12000], heatDecay: 9, traf: {} }, cityPeds: [], cityCops: [], cityCars: [], cityArmy: [], city: { playerActor: P, note: (t) => W.notes.push(t), big() {}, arena: { roads: [], root: { add() {}, remove() {} } } },
    onUpdate: (ord, fn) => { W.upd.push({ o: ord, fn }); W.upd.sort((a, b) => a.o - b.o); }, onAlways() {}, citySay: (p, l) => W.said.push(l), clearLineOfFire: (ax, ay, az, bx, by, bz) => !hit(ax, az, bx, bz) && !(ay > 8 && under(bx, bz)), lightAt: () => W.light, nightTrack: () => 0.5 + 0.5 * W.light,
    cityMilitaryAirResponse: () => ({ helicopter: W.heli || null, jets: [] }), interactions: { register() {}, registerZone() {}, registerSource() {}, describe() {}, refresh() {} } };
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, setAttribute() {}, querySelector: () => null, getContext: () => null });
  const sb = { window: null, CBZ, THREE: new Proxy({ Vector3: V3 }, { get: (t, k) => t[k] || class { set() { return this; } copy() { return this; } } }), console: { log() {}, warn() {}, error() {} }, document: { body: el(), createElement: el, getElementById: () => null, addEventListener() {}, querySelector: () => null }, Math, Object, Array, Set, Map, WeakMap, WeakSet, JSON, isFinite, isNaN, Number, String, Date, Infinity, NaN, parseInt, parseFloat, Float32Array, Int32Array, Uint8Array, performance: { now: () => W.clock * 1000 }, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {}, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
  sb.window = sb; vm.createContext(sb);
  if (o.before) o.before(W, CBZ);
  for (const f of ["src/systems/brain.js", "src/city/law.js", "src/city/wanted.js", "src/city/armyhunt.js"].concat(o.files || [])) if (existsSync(path.join(ROOT, f))) vm.runInContext(o.patch ? o.patch(f, readFileSync(path.join(ROOT, f), "utf8")) : readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
  const B = CBZ.brain.perception; B.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz)); B.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz), "city"); B.setLight(() => W.light);
  // ---- a road grid, a fort at its west end, and an army that drives and can be shot
  if (o.army) {
    const roads = CBZ.city.arena.roads; for (let i = -4; i <= 4; i++) { roads.push({ x: i * 160, z: 0, len: 1300, w: 12, vertical: true }); } for (let i = -4; i <= 4; i++) roads.push({ x: -500, z: i * 160, len: 2300, w: 12, vertical: false });
    vm.runInContext(readFileSync(path.join(ROOT, "src/systems/roadgraph.js"), "utf8"), sb);
    CBZ._militaryBase = { gate: { x: -1600, z: 0 }, center: { x: -1700, z: 0 }, minX: -1800, maxX: -1600, minZ: -90, maxZ: 90 };
    W.stands = ["hmmwv", "hmmwv", "hmmwv", "jltv", "jltv", "maxxpro_mrap", "fmtv", "fmtv", "m35_truck", "stryker_apc", "stryker_apc", "bradley_ifv", "bradley_ifv", "m1_abrams", "m1_abrams", "mq9_reaper", "f35", "ah64_apache"]; W.parked = W.stands.map((id) => ({ id, taken: false, destroyed: false, group: { visible: true }, unitDef: { id } }));
    CBZ.fortBrandtFleet = { list: () => W.stands.map((id) => ({ id })), records: () => W.parked, state: () => "ready" };
    CBZ.motorcade = { kit: { roadRoute: (a, b) => { const R = CBZ.roadGraph, G = R.of(roads), q = R.route(G, a, b); if (!q) return null; const L = R.lanes(G, q); return { pts: L.pts, radii: L.radii }; } } };
    CBZ.leave = { unseen: (p, q) => Math.hypot(p.x - P.pos.x, p.z - P.pos.z) > (q && q.minDistance || 60) };
    const fns = []; W.forces = []; CBZ.army = { load() { W.loaded = true; return Promise.resolve(); }, on: (fn) => { fns.push(fn); return () => {}; },
      spawnForce: (spec) => { const F = { id: "f" + (W.forces.length + 1), spec, x: spec.at.x, z: spec.at.z, n: spec.units.filter((u) => /^men/.test(u)).reduce((a, u) => a + +u.split("*")[1], 0), v: spec.units.filter((u) => !/^men/.test(u)).reduce((a, u) => a + (+u.split("*")[1] || 1), 0), gone: false, order: spec.order, k: 0, orders: [] }; F.alive = F.n; F.men = []; for (let i = 0; i < F.n; i++) F.men.push(W.soldier(F.x, F.z, 0)); W.forces.push(F); return F; },
      orderForce: (F, od) => { if (od.type !== "route") F.out = true; F.order = od; F.k = 0; F.orders.push(od); return true; }, disband: (F) => { F.gone = true; for (const m of F.men) { const i = CBZ.cityArmy.indexOf(m); if (i >= 0) CBZ.cityArmy.splice(i, 1); } }, /* (as the real one counts, tools/lib/army-world.mjs: a hull is one, a man on foot is one, whoever rides is nobody) */ status: (F) => ({ ready: true, gone: F.gone, alive: F.v + (F.out ? Math.max(0, F.alive - 2 * F.v) : 0), dead: F.n - F.alive, fled: 0, routed: 0, vehicles: F.v, x: F.x, z: F.z, order: F.order && F.order.type, arrived: F.arrived }) };
    CBZ.onUpdate(39, (dt) => { for (const F of W.forces) { if (F.gone || !F.alive) continue; const od = F.order, to = od && (od.type === "route" ? od.route[F.k] : od.at); if (!to) continue; const d = Math.hypot(to.x - F.x, to.z - F.z); if (d < 3) { if (od.type === "route" && ++F.k >= od.route.length) { F.order = null; F.out = true; for (const fn of fns) fn({ type: "route-done", force: F.id }); } else if (od.type !== "route" && !F.arrived) { F.arrived = true; for (const fn of fns) fn({ type: "arrived", force: F.id }); } } else { const s = Math.min(d, (od.type === "route" ? 14 : 3) * dt); F.x += (to.x - F.x) / d * s; F.z += (to.z - F.z) / d * s; for (const m of F.men) { m.pos.x = F.x; m.pos.z = F.z; m.group.rotation.y = Math.atan2(to.x - F.x, to.z - F.z); } } } });
    W.kill = (F, men, cars) => { for (let i = 0; i < men && F.alive > 0; i++) { F.alive--; const m = F.men.find((q) => !q.dead); if (m) { m.dead = true; } } F.v = Math.max(0, F.v - (cars || 0)); };
  }
  W.upd_ = W.upd;
  W.soldier = (x, z, yaw) => { const pos = new V3(x, 0, z), s = { name: "Private", pos, group: { position: pos, rotation: { y: yaw } }, armyUnit: true, tier: "elite", hp: 100, dead: false }; CBZ.cityArmy.push(s); return s; };
  W.five = () => { CBZ.game.heat = 13000; CBZ.game.wanted = 5; CBZ.game.cityLastKnown = { x: P.pos.x, z: P.pos.z, t: 0 }; };
  W.secs = (s) => { for (let i = 0; i < Math.round(s * 20); i++) { W.clock += 0.05; CBZ.now = W.clock * 1000; for (const u of W.upd) { try { u.fn(0.05); } catch (e) { W.err = W.err || e; } } } };
  return W;
}
if (process.argv[1] && process.argv[1].endsWith("fivestar-check.mjs")) main();
function main() {
console.log("A. eyes");
{
  const fell = (setup) => { const W = world(); CBZ_quiet(W); setup(W); W.five(); W.secs(3); const h0 = W.CBZ.game.heat; W.P.pos.set(3, 0, 0); W.secs(40); return { W, down: h0 - W.CBZ.game.heat, lk: W.CBZ.game.cityLastKnown }; };
  const CBZ_quiet = (W) => { W.secs(2); };
  let r = fell(() => {}); ok(r.down > 50, "nobody anywhere: the heat falls (" + r.down.toFixed(0) + ")"); if (r.W.err) console.log("   (threw: " + r.W.err.message + ")");
  r = fell((W) => W.soldier(0, 20, Math.PI)); ok(r.down < 1, "a soldier 20 m off looks at you for 40 s: it does not (" + r.down.toFixed(0) + ")"); ok(Math.abs(r.lk.x - 3) < 0.5, "and where he sees you is where everybody looks (" + r.lk.x.toFixed(1) + ")");
  r = fell((W) => W.soldier(0, 20, 0)); ok(r.down > 50, "one who looks the other way: it falls"); r = fell((W) => { W.walls = [[-9, 10, 9, 10]]; W.soldier(0, 20, Math.PI); }); ok(r.down > 50, "one behind a wall: it falls"); r = fell((W) => { W.light = 0.04; W.soldier(0, 32, Math.PI); }); ok(r.down > 50, "one 32 m off in the dark: it falls");
  const heli = (W) => { W.heli = { phase: "orbit", pilot: "A", x: 25, y: 45, z: 20 }; }; r = fell(heli); ok(r.down < 1, "a gunship over you: it does not fall"); r = fell((W) => { heli(W); W.roof = [-6, -6, 9, 6]; }); ok(r.down > 50, "under a roof it does not see you"); r = fell((W) => { heli(W); W.heli.phase = "spool"; }); ok(r.down > 50, "one that stands on its pad sees nobody");
}
{
  // THE LIGHT, at night: you are 25 m from where they last had you, behind nothing
  const W = world(), E = () => W.CBZ.armyEyes; W.light = 0.03; W.heli = { phase: "orbit", pilot: "A", x: 30, y: 60, z: 30 }; W.secs(1); W.five(); W.each = () => E().beam({ x: 30, y: 60, z: 30 }, 0.05); const up = W.upd; up.push({ o: 40, fn: (dt) => E().beam({ x: 30, y: 60, z: 30 }, dt) });
  W.P.pos.set(0, 0, 90); W.CBZ.game.cityLastKnown = { x: 0, z: 0 }; W.secs(6); const b = E().light(); ok(!!b && Math.hypot(b.x, b.z) < 20 && Math.hypot(b.x, b.z - 90) > 60, "the light looks where you were last seen, not where you are (" + Math.hypot(b.x, b.z).toFixed(0) + " m from the one, " + Math.hypot(b.x, b.z - 90).toFixed(0) + " m from the other)"); let wide = 0; for (let i = 0; i < 40; i++) { W.secs(1); const q = E().light(); wide = Math.max(wide, Math.hypot(q.x, q.z)); } ok(wide > 28 && wide < 50, "its circles grow: " + wide.toFixed(0) + " m after 40 s"); ok(!E().sees(), "it has not found you 90 m away");
  const Y = world(); Y.light = 0.03; Y.heli = { phase: "orbit", pilot: "A", x: 30, y: 60, z: 30 }; Y.secs(1); Y.five(); Y.upd.push({ o: 40, fn: (dt) => Y.CBZ.armyEyes.beam({ x: 30, y: 60, z: 30 }, dt) }); Y.P.pos.set(0, 0, 18); Y.CBZ.game.cityLastKnown = { x: 0, z: 0 }; let t = null; for (let i = 0; i < 90 && t == null; i++) { Y.secs(0.5); if (Y.CBZ.armyEyes.sees("air")) t = (i + 1) / 2; } ok(t != null && t > 1.5, "18 m from it, in the open, the light passes over you after " + t + " s: you are seen"); const l = Y.CBZ.armyEyes.light(); ok(l && Math.hypot(l.x, l.z - 18) < 10, "and then it stays on you");
}
console.log("B. the column");
{
  const W = world({ army: true }), H = () => W.CBZ.armyHunt; W.P.pos.set(300, 0, 160); W.secs(1); W.CBZ.game.heat = 4000; W.CBZ.game.wanted = 4; W.secs(30); ok(!H().columns().length, "four stars: the fort stays where it is"); const have0 = H().ledger().have;
  ok(have0.hmmwv === 3 && have0.m1_abrams === 2 && !have0.f35, "what the fort has is what stands there: " + JSON.stringify(have0)); W.five(); W.CBZ.game.heat = 90000; W.secs(5); ok(!W.forces.length && H().columns().every((c) => c.state === "muster"), "five stars: they get in first"); let t0 = W.clock; for (let i = 0; i < 60 && !H().columns().some((c) => c.state === "road"); i++) W.secs(1); const c0 = H().columns()[0]; ok(c0 && c0.state === "road" && W.clock - t0 > 5, "the first column leaves " + (W.clock - t0 + 5).toFixed(0) + " s after the call: " + JSON.stringify(c0.units) + ", " + c0.men + " men");
  const out = H().ledger().out, total = Object.values(out).reduce((a, b) => a + b, 0); ok(total >= 2 && W.parked.filter((p) => !p.group.visible).length === total, "and those " + total + " are gone from the fort"); t0 = W.clock; const len = c0.toGo; let near = null, jump = 0, px = c0.x; for (let i = 0; i < 300 && !W.forces.length; i++) { W.secs(1); const c = H().columns()[0]; if (c) { if (Math.abs(c.x - px) > 40) jump++; px = c.x; near = Math.hypot(c.x - W.P.pos.x, c.z - W.P.pos.z); } } const t1 = W.clock - t0; ok(len > 1500 && t1 > (len - 400) / 24 && t1 < len / 12 && !jump, "the road is " + len + " m: after " + t1.toFixed(0) + " s they are near you"); const F = W.forces[0]; ok(!!F && near > 200, "real soldiers from " + near.toFixed(0) + " m on: " + F.spec.units.join(", ")); ok(F.spec.order.type === "route" && F.spec.hostile === "wanted", "driving their road, and they shoot at a wanted man only");
  for (let i = 0; i < 80 && F.order && F.order.type === "route"; i++) W.secs(1); W.secs(8); const lk = W.CBZ.game.cityLastKnown; ok(H().ledger().menLost === 0 && H().columns()[0].men === 18, "eighteen men rode in, and eighteen are counted (none of them written off on the way)"); ok(F.orders.length > 0 && Math.hypot(F.orders[F.orders.length - 1].at.x - lk.x, F.orders[F.orders.length - 1].at.z - lk.z) < 60, "there, they go where you were last seen");
  // you beat them
  const v0 = F.v, n0 = F.alive; W.kill(F, 99, 99); W.secs(4); const L = H().ledger(); ok(Object.values(L.lost).reduce((a, b) => a + b, 0) === v0 && L.menLost >= n0, "beaten: " + v0 + " vehicles and " + n0 + " men are written off"); let same = 0; const was = Object.assign({}, L.lost); for (let i = 0; i < 400; i++) W.secs(1); const left = H().ledger(); ok(Object.keys(left.have).every((k) => (left.out[k] || 0) + (left.lost[k] || 0) <= left.have[k]), "never more out than there are"); for (let i = 0; i < 40; i++) { for (const f of W.forces) if (!f.gone) W.kill(f, 99, 99); W.secs(60); } const end = H().ledger(), n1 = W.forces.length; W.secs(300); ok(W.forces.length === n1 && !H().columns().length, "beat them all and nobody comes any more: " + n1 + " columns, lost " + JSON.stringify(end.lost)); const st = JSON.parse(JSON.stringify(W.CBZ.game)); ok(JSON.stringify(st).includes("m1_abrams"), "the losses are in the save");
}
{
  const W = world({ army: true }), H = () => W.CBZ.armyHunt; W.P.pos.set(300, 0, 160); W.secs(1); W.five(); W.CBZ.game.heat = 90000; for (let i = 0; i < 200 && !W.forces.length; i++) W.secs(1); const F = W.forces[0]; W.CBZ.game.heat = 0; W.CBZ.game.wanted = 0; W.secs(20); ok(F.gone || (F.order && F.orders.some((q) => q.type === "route" && q.route[q.route.length - 1].x < -1400)), "you are nobody any more: they drive home"); W.P.pos.set(300, 0, 160); for (let i = 0; i < 400 && H().columns().length; i++) W.secs(1); const L = H().ledger(); ok(!H().columns().length && Object.values(L.out).every((v) => !v) && Object.values(L.lost).every((v) => !v) && W.parked.every((p) => p.group.visible), "and everything stands in its place again");
  // far away from the fort it takes longer: that is worth knowing
  const time = (x) => { const Y = world({ army: true }); Y.P.pos.set(x, 0, 160); Y.secs(1); Y.five(); Y.CBZ.game.heat = 90000; let t = 0; while (!Y.forces.length && t < 400) { Y.secs(1); t++; } return t; }; const a = time(-600), b = time(500); ok(b > a + 25, "near the fort they are there in " + a + " s, at the far end of town in " + b + " s");
  // a phone
  const Y = world({ army: true }); Y.CBZ.deviceClass = "phone"; for (let i = 0; i < 8; i++) Y.CBZ.cityCops.push({ pos: { x: 290 + i, y: 0, z: 170 }, dead: false }); Y.P.pos.set(300, 0, 160); Y.secs(1); Y.five(); Y.CBZ.game.heat = 90000; let most = 0; for (let i = 0; i < 260; i++) { Y.secs(1); most = Math.max(most, Y.forces.filter((f) => !f.gone).reduce((s, f) => s + f.alive, 0)); } ok(most > 0 && most <= 12, "on a phone with 8 policemen round you: never more than " + most + " soldiers"); ok(Y.CBZ.game.cityCopTarget <= 8, "and the police step back while the army is there (" + Y.CBZ.game.cityCopTarget + ")");
}
console.log("C. the hunt");
{
  const W = world({ army: true }), H = () => W.CBZ.armyHunt; W.P.pos.set(330, 0, 200); W.secs(1); W.five(); W.CBZ.game.heat = 90000; const jobs = new Set(), posts = []; for (let i = 0; i < 420; i++) { W.secs(1); for (const c of H().columns()) { jobs.add(c.job); if (c.post && !posts.some((p) => p.id === c.id)) posts.push({ id: c.id, x: c.post.x, z: c.post.z }); } }
  ok(jobs.has("hunt") && jobs.has("ring") && jobs.has("hold"), "their jobs: " + [...jobs].join(", ")); const on = posts.every((p) => p.x % 160 === 0 && p.z % 160 === 0); ok(posts.length >= 2 && on, "the ring stands on crossings: " + posts.map((p) => p.x + "," + p.z).join(" and ")); const d = posts.map((p) => Math.hypot(p.x - 330, p.z - 200)); ok(d.every((q) => q > 100 && q < 310) && Math.hypot(posts[0].x - posts[1].x, posts[0].z - posts[1].z) > 120, "round where you were last seen (" + d.map((q) => q.toFixed(0)).join(" and ") + " m), and not on each other's");
  const ring = W.forces.find((f) => !f.gone && f.order && f.order.type === "hold" && posts.some((p) => Math.hypot(f.order.at.x - p.x, f.order.at.z - p.z) < 5)); ok(!!ring, "and there they stay");
}
{
  // out of sight: they look at the place, then round it
  const W = world({ army: true }), H = () => W.CBZ.armyHunt; W.P.pos.set(330, 0, 200); W.secs(1); W.five(); W.CBZ.game.heat = 90000; for (let i = 0; i < 260 && !(H().columns()[0] && H().columns()[0].state === "there"); i++) W.secs(1); W.roof = null; W.walls = [[-2000, 380, 2000, 380]]; W.P.pos.set(330, 0, 395); W.CBZ.game.cityLastKnown = { x: 330, z: 200, t: 0 }; const seen = []; for (let i = 0; i < 90; i++) { W.secs(1); const c = H().columns()[0]; if (c && c.spot && !seen.some((q) => Math.hypot(q.x - c.spot.x, q.z - c.spot.z) < 3)) seen.push(c.spot); }
  ok(seen.length >= 3 && Math.hypot(seen[0].x - 330, seen[0].z - 200) < 3, "they lost you: first the place, then " + (seen.length - 1) + " more round it"); ok(seen.slice(1).every((q) => { const d = Math.hypot(q.x - 330, q.z - 200); return d > 25 && d < 70; }), "none of them where you really are (" + seen.map((q) => Math.hypot(q.x - 330, q.z - 395).toFixed(0)).join(", ") + " m off)");
}
{
  // fire at one person, twenty rounds a second at 180 each, as the real line shoots
  const live = (o) => { const W = world(); W.light = o.light == null ? 1 : o.light; W.secs(1); W.five(); W.P.speed = o.speed || 0; W.P.crouch = !!o.crouch; let hp = 200, t = 0, first = null; const by = { pos: { x: o.d || 48, y: 0, z: 0 } }; while (hp > 0 && t < 60) { W.secs(0.05); t += 0.05; const v = W.CBZ.armyEyes.hit(180, { kind: "bullet" }, by); if (v > 0 && first == null) first = t; hp -= v; } return { t, first }; };
  const a = live({}), b = live({ speed: 7 }), c = live({ light: 0.05 }), d = live({ d: 260 }), e = live({ crouch: true, speed: 0 }); ok(a.first > 2 && a.first < 5, "the first rounds go over your head for " + a.first.toFixed(1) + " s"); ok(a.t > 5 && a.t < 11, "standing in the open 48 m before them you live " + a.t.toFixed(1) + " s (it was a tenth of one)"); ok(b.t > a.t * 1.25, "running " + b.t.toFixed(1) + " s"); ok(c.t > a.t * 1.15, "in the dark " + c.t.toFixed(1) + " s"); ok(d.t > a.t * 2, "260 m away " + d.t.toFixed(1) + " s"); ok(e.t > a.t, "crouched " + e.t.toFixed(1) + " s");
  const W = world(); W.secs(1); W.five(); W.secs(1); W.CBZ.armyEyes.hit(1, null, null); let sum = 0; for (let i = 0; i < 400; i++) { W.secs(0.05); for (let k = 0; k < 40; k++) sum += (i >= 360 ? 1 : 0) * W.CBZ.armyEyes.hit(180, { kind: "bullet", headshot: true }, { pos: { x: 30, y: 0, z: 0 }, vehicle: true }); } ok(sum / 2 > 30 && sum / 2 < 75, "a whole battalion at once: never more than " + (sum / 2).toFixed(0) + " health a second");
}
console.log("D. the roadblock");
{
  const grp = () => { const pos = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }, copy(o) { return this.set(o.x, o.y, o.z); } }; return { children: [], position: pos, rotation: { x: 0, y: 0, z: 0, set() {} }, scale: { set() {}, setScalar() {} }, userData: {}, visible: true, parent: null, add(c) { if (c) { c.parent = this; this.children.push(c); } return this; }, remove(c) { if (c) c.parent = null; }, traverse(f) { f(this); }, getObjectByName: () => null, updateMatrixWorld() {} }; };
  const lines = [-640, -480, -320, -160, 0, 160, 320, 480, 640];
  const town = (o) => { const W = world({ army: true, files: ["src/systems/aitactics.js", "src/city/police.js"], patch: (f, t) => (f.endsWith("police.js") ? t.replace("    updateChopper(frameDt);\n", "") : t) /* (this town has no helicopter: its model wants the whole renderer) */, before: (W, C) => {
    C.makeCharacter = () => ({ group: grp(), head: grp(), body: grp(), torso: grp(), arms: {}, legs: {}, parts: {} }); C.animChar = () => {}; C.lerpAngle = (a, b) => b; C.collide = () => false; C.roadLaneCenter = (r, d) => d * 2.5; C.roadLanesPerDir = () => 1; C.cityWhenCarBuilt = () => {}; C.camera = { position: { x: 0, y: 5, z: 0 } }; C.moves = new Proxy({ motor: () => ({ vx: 0, vz: 0, v: 0 }) }, { get: (t, k) => t[k] || (() => ({})) });
    Object.assign(C.city.arena, { root: grp(), xLines: lines, zLines: lines, ROAD: 12, minX: -700, maxX: 700, minZ: -700, maxZ: 700, randomRoadPoint: () => ({ x: -600, z: -600 }), center: { x: 0, z: 0 }, clampToCity() {} }); C.cityMakeCar = (x, z, h) => ({ pos: { x, y: 0, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } }, heading: h, group: grp(), v: 0 }); } }), C = W.CBZ;
    C.cityPoliceStation = () => (o.station || null); if (o.unseen) C.leave.unseen = o.unseen(W); if (o.zero) C.cityPoliceForceZero(); W.P.driving = true; W.P._vehicle = { vx: 0, vz: 16, dead: false, pos: W.P.pos }; W.P.pos.set(160, 0, -500); W.secs(2); let wall = null; const before = C.cityPoliceForce().alive;
    for (let t = 0; t < (o.secs || 150) && !wall; t++) { C.game.wanted = 4; C.game.heat = 5000; W.secs(1); W.P.pos.z += 4; if (W.P.pos.z > 200) W.P.pos.z = -500; const p = C.cityRoadblockPos(); if (p) wall = { t, d: Math.hypot(p.x - W.P.pos.x, p.z - W.P.pos.z), x: p.x, z: p.z, men: C.cityCops.filter((c) => c._rbForce).length, all: C.cityPoliceForce().alive, max: C.cityPoliceForce().max }; } return { W, C, wall, before }; };
  const a = town({ station: { x: 160, z: 0 } }); ok(!!a.wall && a.wall.men === 4, "with a station in the next street it stands after " + (a.wall && a.wall.t) + " s, " + (a.wall && a.wall.d.toFixed(0)) + " m ahead of you, four officers behind it"); ok(a.wall && a.wall.all === a.before, "they are four of the city's " + a.before + ", not four more (" + (a.wall && a.wall.all) + ")"); const b = town({ station: { x: -640, z: 4000 }, secs: 170 }); ok(!b.wall, "with a station four kilometres away nobody is there yet"); const c = town({ station: { x: 160, z: 0 }, zero: true }); ok(!c.wall, "with nobody left on the force there is no wall"); const d = town({ station: { x: 160, z: 0 }, unseen: (W) => () => false }); ok(!!d.wall && d.wall.d > 235, "where you would see it appear it stands further down the road, " + (d.wall && d.wall.d.toFixed(0)) + " m");
  // it goes, and who lived is in the reserve again
  a.C.game.wanted = 0; a.C.game.heat = 0; for (let i = 0; i < 40; i++) a.W.secs(1); ok(!a.C.cityCops.some((q) => q._rbForce) && a.C.cityPoliceForce().alive === a.before, "when it goes they are back with the others");
  const says = []; const W = world(); W.CBZ.city.note = (t) => says.push(t); for (const n of [1, 2, 3, 4, 5]) { W.secs(1); W.CBZ.cityRaiseStars(n, n === 5 ? "military" : "x"); } ok(says.filter((t) => /star/.test(t)).length === 5 && says.every((t) => (t.match(/\./g) || []).length <= 2), "every star is one sentence: " + says.filter((t) => /star/.test(t)).join(" / "));
}
console.log((fails ? "FIVESTAR: " + fails + " FAILED, " : "FIVESTAR: OK ") + passes + " passed"); process.exit(fails ? 1 : 0);
}

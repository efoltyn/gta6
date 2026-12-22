#!/usr/bin/env node
/* ============================================================
   tools/fivestar-check.mjs — FIVE STARS: THE ARMY COMES FOR YOU.
   Plain node, no browser. The real city/wanted.js, city/armyhunt.js and
   systems/brain.js in a small world with walls and a light.

     A. eyes: a soldier who looks at you and a gunship over you SEE you, by the
        rules everybody sees by; what they see is the one "last seen"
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
  for (const f of ["src/systems/brain.js", "src/city/law.js", "src/city/wanted.js", "src/city/armyhunt.js"].concat(o.files || [])) if (existsSync(path.join(ROOT, f))) vm.runInContext(readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
  const B = CBZ.brain.perception; B.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz)); B.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz), "city"); B.setLight(() => W.light);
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
console.log((fails ? "FIVESTAR: " + fails + " FAILED, " : "FIVESTAR: OK ") + passes + " passed"); process.exit(fails ? 1 : 0);
}

#!/usr/bin/env node
/* ============================================================
   tools/search-sweep-check.mjs — A MAN WHO LOST YOU SEARCHES.

   Plain node, no browser. The real systems/brain.js (eyes, light, walls) and
   systems/aitactics.js (updateLOS, searchStart, searchTick, engage).

   Police, soldiers, squads and every armed fighter use this search. It sent a
   man to the last place seen, picked a point 6 to 16 m from it, and on the
   next step sent him back, because he was no longer within 3 m of the place:
   nobody ever got further than 3.09 m (measured 2026-12-22).

     A. he walks out as far as he was asked to, to several places
     B. a point he cannot get to is given up, not leaned on
     C. he searches with his EYES: the cone, the light on you, the walls.
        Standing still in the dark, behind him, or behind something works
     D. a man on your heels still sees as he did (nothing changes for a chase)
     E. when the time is up he gives up: he lets go of you, and says so once
   Exit 0 = ok.
============================================================ */
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
const DT = 1 / 30;
const cross = (ax, az, bx, bz, w) => {
  const d = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return d(ax, az, bx, bz, w[0], w[1]) * d(ax, az, bx, bz, w[2], w[3]) < 0 && d(w[0], w[1], w[2], w[3], ax, az) * d(w[0], w[1], w[2], w[3], bx, bz) < 0;
};
function world(o) {
  o = o || {};
  const W = { walls: o.walls || [], light: 1, clock: 0, said: [] };
  const hit = (ax, az, bx, bz) => W.walls.some((w) => cross(ax, az, bx, bz, w));
  const CBZ = W.CBZ = { game: { mode: "city" }, CONFIG: {}, nightTrack: () => 0.5 + 0.5 * W.light, citySay: (p, line) => { W.said.push({ t: W.clock, p, line }); return true; } };
  const sb = { window: null, CBZ, THREE: { Raycaster: class { set() {} intersectObjects() { return []; } }, Vector3: V3 }, console, Math, Object, Array, Set, Map, WeakMap, WeakSet, JSON, isFinite, Number, String, Date, Infinity, NaN, Float32Array, Int32Array, Uint8Array, performance: { now: () => W.clock * 1000 } };
  sb.window = sb; vm.createContext(sb);
  for (const f of ["src/systems/brain.js", "src/systems/aitactics.js"]) vm.runInContext(readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
  const P = CBZ.brain.perception;
  P.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz)); P.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz), "city"); P.setLight(() => W.light);
  W.man = (x, z, extra) => { const pos = new V3(x, 0, z); return Object.assign({ name: "Ray", pos, target: new V3(x, 0, z), group: { position: pos, rotation: { y: 0 } }, char: {}, hp: 100, maxHp: 100, armed: true, state: "fight", rage: null }, extra || {}); };
  W.walk = (a, dx, dz, spd) => {
    const d = Math.hypot(dx, dz); if (d < 0.05) return;
    const s = Math.min(d, spd * DT), nx = a.pos.x + dx / d * s, nz = a.pos.z + dz / d * s;
    a.group.rotation.y = Math.atan2(dx, dz);
    if (!hit(a.pos.x, a.pos.z, nx, nz)) { a.pos.x = nx; a.pos.z = nz; }
  };
  W.AT = CBZ.aiTactics;
  return W;
}
let seed = 7; const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

console.log("A. he walks out");
for (const [who, lo, hi] of [["police", 6, 16], ["a squad", 5, 12]]) {
  const W = world(), a = W.man(-18, 0);
  W.AT.searchStart(a, { x: 0, z: 0 }, { dur: 30, rng });
  let far = 0, at = false, turns = 0, last = null;
  for (;;) {
    const s = W.AT.searchTick(a, DT, { sweepRadMin: lo, sweepRadMax: hi, reachR: 3, rng }); W.clock += DT;
    if (!s) break;
    W.walk(a, s.x, s.z, 3);
    const r = Math.hypot(a.pos.x, a.pos.z); if (r < 3) at = true; if (at) far = Math.max(far, r);
    const k = a._sweepGoal; if (k && k !== last) { last = k; turns++; }
  }
  ok(at, who + ": he goes to the last place first");
  ok(far >= lo && far <= hi + 0.5, who + ": asked for " + lo + " to " + hi + " m, he got " + far.toFixed(1) + " m from it");
  ok(turns >= 3, who + ": he looked at " + turns + " places in the time");
}

console.log("B. a place he cannot get to");
{
  // he is shut in a yard 10 by 10: most points lie outside it
  const W = world({ walls: [[-5, -5, 5, -5], [5, -5, 5, 5], [5, 5, -5, 5], [-5, 5, -5, -5]] }), a = W.man(0, 0);
  W.AT.searchStart(a, { x: 0, z: 0 }, { dur: 24, rng });
  let still = 0, worst = 0, px = a.pos.x, pz = a.pos.z;
  for (;;) { const s = W.AT.searchTick(a, DT, { sweepRadMin: 6, sweepRadMax: 16, reachR: 3, rng }); W.clock += DT; if (!s) break; W.walk(a, s.x, s.z, 3); if (Math.hypot(a.pos.x - px, a.pos.z - pz) < 0.02) still += DT; else { worst = Math.max(worst, still); still = 0; } px = a.pos.x; pz = a.pos.z; }
  worst = Math.max(worst, still);
  ok(worst < 2.5, "he leans on a wall for " + worst.toFixed(1) + " s at most, then looks somewhere else");
}

console.log("C. with his eyes");
const look = (W, a, t, searching) => { a._losCD = 0; if (searching) { a.searchT = 9; a.searchGoal = { x: a.pos.x, z: a.pos.z }; } else { a.searchT = 0; a.searchGoal = null; } return W.AT.updateLOS(a, t.pos.x, t.pos.z, DT, { range: 44, rng, target: t }).sees; };
{
  const W = world(), a = W.man(0, 0), front = W.man(0, 12), back = W.man(0, -12), near = W.man(0, 3);
  ok(look(W, a, front, true), "12 m before him in daylight: seen");
  ok(!look(W, a, back, true), "12 m behind his back: not seen");
  W.light = 0.03;
  ok(!look(W, a, front, true), "12 m before him in the dark: not seen");
  W.light = 1; W.walls = [[-2, 1.5, 2, 1.5]];
  ok(!look(W, a, near, true), "3 m away behind a wall: not seen");
}
console.log("D. on your heels, as before");
{
  const W = world(), a = W.man(0, 0), back = W.man(0, -12), near = W.man(0, 3), dark = W.man(0, 20);
  ok(look(W, a, back, false), "he does not lose you by turning his head");
  W.light = 0.03; ok(look(W, a, dark, false), "the dark costs him half: 20 m is still seen"); W.light = 1;
  W.walls = [[-2, 1.5, 2, 1.5]]; ok(look(W, a, near, false), "within 4 m he knows you are there");
}

console.log("E. he gives up");
{
  // engage(): the whole of it for a man in a rage. You go round a wall and stay there
  const run = (extra) => { const W = world({ walls: [[-30, 10, 30, 10]] }), a = W.man(0, 0, extra), t = W.man(0, 8); a.rage = t; a.lkx = 0; a.lkz = 8;
    let end = null;
    for (let i = 0; i < 30 * 40; i++) { W.clock += DT; if (i === 30) t.pos.set(0, 0, 26); if (a.rage) W.AT.engage(a, t, DT, { los: { giveUpT: 3.5, rng }, search: { dur: 6, sweepRadMin: 5, sweepRadMax: 12, rng }, breach: { canBreach: false, canRouteDoors: false, rng }, rng }); if (a.rage) W.walk(a, a.target.x - a.pos.x, a.target.z - a.pos.z, 3); else if (end == null) end = W.clock; }
    return { W, a, end }; };
  const r = run();
  ok(r.end != null, "he lets go of you" + (r.end != null ? " after " + r.end.toFixed(0) + " s" : ": still after you at 40 s"));
  ok(r.a.state !== "fight", "and stops fighting (" + r.a.state + ")");
  ok(r.W.said.length === 1, "he says so, once: " + JSON.stringify(r.W.said.map((s) => s.line)));
  const o = run({ _order: { kind: "attack" } });
  ok(o.end == null, "a man under your own Kill order does not give up here (city/orders.js decides that)");
  const h = run({ huntPlayer: 5 });
  ok(h.end == null, "nor a man sent for the player's life");
  ok(run({ aggr: 0.95 }).end == null && run({ _hm: { act: "fight" } }).end == null, "nor a man of the coup, the agency or a hitman mission");
  ok(run({ aggr: 0.6 }).end != null, "an angry man of the street does");
}
{
  // three of them at once: one says it
  const W = world(), L = [W.man(0, 0), W.man(1, 0), W.man(2, 0)];
  for (const a of L) { a.rage = W.man(60, 0); W.AT.searchStart(a, { x: a.pos.x, z: 0 }, { dur: 2, rng }); }
  for (let i = 0; i < 90; i++) { W.clock += DT; for (const a of L) W.AT.searchTick(a, DT, { rng }); }
  ok(W.said.length === 1, "three men giving up together: one says it (" + W.said.length + ")");
}

console.log("F. an armed fighter of the city (systems/combat_iq.js drives him, as in peds.js)");
{
  // you go behind a wall 30 m long, and on along it: he comes to the place, looks round there, and lets you go
  const W = world({ walls: [[-30, 10, 30, 10]] });
  Object.assign(W.CBZ, { now: 1000, hash01: () => 0.5, cityPeds: [], cityCops: [], onUpdate() {}, queryCollidersNear: (x, z, r, out) => { out = out || []; out.length = 0; return out; } });
  new Function("window", readFileSync(path.join(ROOT, "src/systems/combat_iq.js"), "utf8"))({ CBZ: W.CBZ });
  const a = W.man(0, -14, { weapon: "Pistol", ammo: 99, aggr: 0.6, speed: 0 }), t = W.man(0, 6, { isPlayer: true, armed: true, weapon: "Pistol" });
  W.CBZ.cityPeds.push(a); a.rage = t;
  let end = null, at = false, far = 0, through = 0, mode = {};
  for (let i = 0; i < 30 * 60 && end == null; i++) {
    W.clock += DT; W.CBZ.now = 1000 + W.clock * 1000;
    if (i === 45) t.pos.set(0, 0, 14); if (i > 45 && t.pos.x < 26) t.pos.x += 3 * DT;
    const r = W.CBZ.combatIQ.posture(a, t, DT); mode[r] = 1;
    if (!a.rage) { end = W.clock; break; }
    if (r === "search") { const d = Math.hypot(a.pos.x - 0, a.pos.z - 6); if (d < 3) at = true; if (at) far = Math.max(far, d); }
    W.walk(a, a.target.x - a.pos.x, a.target.z - a.pos.z, 3.4);
  }
  ok(mode.search, "he searches (" + Object.keys(mode).join(", ") + ")");
  ok(end != null, "and gives up" + (end ? " after " + end.toFixed(0) + " s" : ": never in 60 s"));
  ok(W.said.length === 1, "he says so: " + JSON.stringify(W.said.map((s) => s.line)));
}

console.log((fails ? "SEARCH: " + fails + " FAILED, " : "SEARCH: OK ") + passes + " passed");
process.exit(fails ? 1 : 0);

#!/usr/bin/env node
/* tools/lane-check.mjs — NOBODY FIRES THROUGH HIS OWN.

   Page, 2026-12-22 (looks/president7/10, 267 s): gunfire at the Mansion gate,
   and three officers put down by each other's stray rounds. The street's own
   trigger pull (src/city/peds.js mateInLane, then crossfire: the lines are read
   out of the file, nothing is copied here), nine officers round a gate, the
   mark moving in front of them, ten thousand trigger pulls:

     how many rounds go into a colleague, before (no question asked, and a round
     that may hit a man 1.6 m beside the muzzle) and now; how often a man with a
     mark holds his fire; and that nobody is stuck: stepping off the line gives
     him a clear one.

     node tools/lane-check.mjs     exit 1 on a fault */
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ROOT = new URL("../", import.meta.url), src = readFileSync(new URL("src/city/peds.js", ROOT), "utf8");
const fn = (text, name) => { const a = text.indexOf("\n  function " + name + "("); if (a < 0) throw new Error("no " + name); const b = text.indexOf("\n  }\n", a); return text.slice(a, b + 5); };
let seed = 7; const rng = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const OLD_PERP = "if (perp > 1.6) continue;";
function world(old) {
  let cf = fn(src, "crossfire"); if (old) cf = cf.replace(/if \(perp > Math\.min\([^;]*;/, OLD_PERP); if (old && !cf.includes(OLD_PERP)) throw new Error("crossfire has changed: this check needs a look");
  const hits = [], CBZ = { cityPeds: [], cityCops: [], player: { pos: { x: 999, y: 0, z: 999 } } };
  const ctx = vm.createContext({ CBZ, rng, Math, hurtActor: (a, t) => hits.push([a, t]), console });
  vm.runInContext([fn(src, "stateMan"), fn(src, "colleagues"), fn(src, "sameSide"), fn(src, "mateInLane"), cf, "this.api = { mateInLane, crossfire, sameSide, colleagues };"].join("\n"), ctx);
  return { CBZ, hits, api: ctx.api };
}
const man = (x, z, o) => Object.assign({ pos: { x, y: 0, z }, dead: false, ko: 0, kind: "security", _protUnit: "mansion", _protRole: "gate", ammo: 99 }, o);
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };

function shoot(old) {
  seed = 7; const W = world(old), C = W.CBZ;
  // the posts of the Mansion's gate: three behind it, four on the strip, two on the flanks
  const men = [[8.4, -4], [4.6, -6.4], [-5.4, -6], [-9, 4.9], [-3, 4.9], [3, 4.9], [9, 4.9], [-20, 1.9], [20, 1.9]].map(([x, z]) => man(x, z)); C.cityPeds.push(...men);
  let fired = 0, held = 0, mates = 0, stuck = 0, others = 0; const wait = new Map();
  const crowd = Array.from({ length: 30 }, (_, i) => man((i - 15) * 1.3, 9 + (i % 3), { kind: "civilian", _protUnit: null, _protRole: null })); C.cityPeds.push(...crowd);
  for (let k = 0; k < 10000; k++) {
    const tgt = man(-14 + rng() * 28, 7 + rng() * 9, { kind: "civilian", _protUnit: null, _protRole: null, armed: true, state: "fight" }), a = men[(rng() * 9) | 0], d = Math.hypot(tgt.pos.x - a.pos.x, tgt.pos.z - a.pos.z);
    if (d > 24) continue;
    const side = old ? 0 : W.api.mateInLane(a, tgt, d);
    if (side) {
      held++;
      // what move() does with it: two steps a second to the other side; is there a clear line within a second and a half?
      const x0 = a.pos.x, z0 = a.pos.z; let s = -side, clear = false;
      for (let t = 0; t < 30 && !clear; t++) { const dd = Math.hypot(tgt.pos.x - a.pos.x, tgt.pos.z - a.pos.z), nx = (tgt.pos.x - a.pos.x) / dd, nz = (tgt.pos.z - a.pos.z) / dd; a.pos.x += nz * s * 0.1; a.pos.z -= nx * s * 0.1; clear = !W.api.mateInLane(a, tgt, dd); }
      if (!clear) stuck++;
      a.pos.x = x0; a.pos.z = z0; continue;
    }
    fired++; const n = W.hits.length; W.api.crossfire(a, tgt, rng() < 0.45); if (W.hits.length > n) { if (men.includes(W.hits[n][1])) mates++; else others++; }
  }
  return { fired, held, mates, others, stuck, per1000: +(mates / fired * 1000).toFixed(1) };
}
const b = shoot(true), n = shoot(false);
console.log("before  " + JSON.stringify(b)); console.log("now     " + JSON.stringify(n));
ok(b.per1000 >= 3, "the old rule did put rounds into colleagues (" + b.per1000 + " a thousand)");
ok(n.per1000 <= b.per1000 / 8, "now " + n.per1000 + " a thousand");
ok(n.held / (n.held + n.fired) < 0.35, "a man with a mark holds his fire " + (100 * n.held / (n.held + n.fired)).toFixed(0) + "% of the time");
ok(n.stuck <= n.held * 0.06, "stepping off the line clears it: " + n.stuck + " of " + n.held + " were still blocked a second and a half later");
{ const W = world(false), C = W.CBZ, a = man(0, 0), t = man(0, 12, { _protUnit: null, _protRole: null, kind: "civilian" });
  C.cityPeds.push(man(0.2, 5)); ok(W.api.mateInLane(a, t, 12) === 1, "a colleague five metres ahead is in the lane, on the right"); C.cityPeds.length = 0;
  C.cityPeds.push(man(0, 5, { _protUnit: null, _protRole: null, kind: "civilian" })); t.armed = true; t.state = "fight"; ok(W.api.mateInLane(a, t, 12) === 0, "a stranger is not one of his own: with a gunman at the other end he may be hit"); t.armed = false; ok(W.api.mateInLane(a, t, 12) !== 0, "but nobody shoots past a stranger at a man who is not shooting"); C.cityPeds.length = 0;
  C.cityPeds.push(man(0, 5, { _protUnit: null, _protRole: null, kind: "civilian", _presGuest: true })); ok(W.api.mateInLane(a, t, 12) !== 0, "a guest of the President's is"); C.cityPeds.length = 0;
  t.armed = true; C.cityPeds.push(man(0, 5, { _coup: true })); ok(W.api.mateInLane(a, t, 12) === 0, "a man who has turned is not"); C.cityPeds.length = 0;
  C.isSittingPresident = () => true; C.player.pos = { x: 0.1, y: 0, z: 6 }; ok(W.api.mateInLane(a, t, 12) !== 0, "the President himself is"); C.player.pos = { x: 0.1, y: 6, z: 6 }; ok(W.api.mateInLane(a, t, 12) === 0, "not when he is on the floor above");
  const g1 = man(0, 0, { gang: "reds", _protUnit: null, _protRole: null }), g2 = man(0, 5, { gang: "reds", _protUnit: null, _protRole: null }), g3 = man(0, 5, { gang: "blues", _protUnit: null, _protRole: null }); C.player.pos.x = 99;
  C.cityPeds.push(g2); ok(W.api.mateInLane(g1, t, 12) !== 0, "one of the same gang is"); C.cityPeds[0] = g3; ok(W.api.mateInLane(g1, t, 12) === 0, "a rival is not");
  C.cityPeds[0] = man(0, 5); ok(W.api.mateInLane(man(0, 0, { kind: "civilian", _protUnit: null, _protRole: null }), t, 12) === 0, "a man firing in a panic asks nobody"); }
 // AN ORDER IN A STREET WITH PEOPLE IN IT: one man, one mark twelve metres off who only walks, six people along the pavement between them
{ const W = world(false), C = W.CBZ; seed = 11; let hit = 0, shots = 0, held = 0, longest = 0; for (let k = 0; k < 300; k++) { C.cityPeds.length = 0; W.hits.length = 0; const a = man(0, 0), t = man(rng() * 3 - 1.5, 12, { _protUnit: null, _protRole: null, kind: "civilian" }), S = Array.from({ length: 6 }, (_, i) => man(rng() * 9 - 4.5, 1.6 + i * 1.7, { _protUnit: null, _protRole: null, kind: "civilian" })); C.cityPeds.push(a, t, ...S); let wait = 0, s = 0; for (let n = 0; n < 70; n++) { const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z, d = Math.hypot(dx, dz), side = W.api.mateInLane(a, t, d); if (side) { if (!s) s = -side; held++; wait++; a.pos.x += dz / d * s * 0.2; a.pos.z -= dx / d * s * 0.2; for (const p of S) p.pos.z += 0.12; continue; } longest = Math.max(longest, wait); shots++; W.api.crossfire(a, t, rng() < 0.45); break; } hit += W.hits.length; }
  console.log("an order in a street: " + shots + " of 300 got their shot, the longest wait " + (longest * 0.14).toFixed(1) + " s, " + hit + " passers-by hit"); ok(hit === 0, "no passer-by is hit by a man carrying out an order"); ok(shots > 270, "and he gets his shot within ten seconds"); }
// NOBODY OF THE STATE FIRES AT ANOTHER (page, storm5: an officer in the street and a Secret Service man at a door, half a minute of it)
{ const A = world(false).api, P = world(false).CBZ.player, cop = { kind: "cop", pos: {} }, door = { kind: "security", archetype: "security", job: "secret service", armed: true, pos: {} }, thief = { kind: "civilian", pos: {} };
  ok(A.colleagues(cop, door) && A.colleagues(door, cop), "an officer and a Secret Service man at a door are colleagues"); ok(!A.colleagues(cop, thief), "a thief is not");
  ok(!A.colleagues(cop, Object.assign({}, door, { _coup: true })) && !A.colleagues(cop, Object.assign({}, door, { rampage: true })), "one who has gone over is not");
  ok(!A.colleagues(cop, Object.assign({}, door, { rage: { isPlayer: true } })), "one who is after the President himself is not"); ok(!A.colleagues(Object.assign({}, cop, { _order: {} }), door), "an order is an order");
  const L = readFileSync(new URL("src/city/police.js", ROOT), "utf8"); ok(/cityStateMan\(ped\)\) return/.test(L) && /cityStateMan\(p\)\)\) continue/.test(L), "police.js puts no heat on one of them and picks none of them out"); }
console.log("LANE: " + (bad ? "FAIL " + bad : "OK")); process.exit(bad ? 1 : 0);

#!/usr/bin/env node
/* tools/fight-ring-check.mjs: A FIST FIGHT DRAWS A RING, A GUN EMPTIES THE STREET.

   Thirty people on a street, you and a man hitting each other. The real brain
   (systems/brain.js, city/brain_city.js), the real voices who decide what a
   passer-by does (systems/voice.js); the bodies are moved straight at what they are
   told, thirty steps a second. Told of each blow exactly as the game tells them:
   the crime (city/wanted.js) and the witness sweep (peds.js struck).
     node tools/fight-ring-check.mjs [/other/tree]      V=1 prints who stands where */
import { createRequire } from "node:module"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.resolve(process.argv[2] || path.dirname(path.dirname(fileURLToPath(import.meta.url)))), require = createRequire(import.meta.url), UPD = [];
globalThis.window = { CBZ: { game: { mode: "city", elapsed: 0, state: "playing" }, onUpdate: (o, f) => UPD.push(f), onThird: (o, f) => UPD.push(f), onThirdDriving: (o, f) => UPD.push(f), onAlways() {}, onReset() {}, CITY: { aggro: { flee: 0.3, bold: 0.5, crook: 0.72, violent: 0.88 } } }, addEventListener() {} }; globalThis.CBZ = window.CBZ; const C = window.CBZ; C.economyMode = () => true;
for (const f of ["systems/brain", "systems/casttraits", "city/brain_city", "systems/voice"]) require(path.join(root, "src", f + ".js"));
const B = C.brain, CB = C.cityBrain; let bad = 0; const ok = (v, name, more) => { if (!v) bad++; console.log((v ? "ok   " : "FAIL ") + name + (more != null ? "  (" + more + ")" : "")); };
const V = (x, z) => ({ x, y: 0, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } }), wrap = (a) => ((a + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI;
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, DT = 1 / 30; let clock = 0, gun = null, L = [], P, vic, fled;
C.cityHasGun = () => gun === "gun"; C.cityPedFaceYaw = (p, y) => { p._fy = y; };
C.cityFleeFrom = (p, x, z) => { p.state = "flee"; p._fx = x; p._fz = z; fled.add(p); }; C.cityPanicRaise = () => {}; C.cityMarkGunpoint = () => false;
const mk = (n, x, z, o) => { const pos = V(x, z); return Object.assign({ name: n, pos, group: { position: pos, rotation: { y: rnd() * 6.28 } }, target: V(x, z), aggr: 0.15 + rnd() * 0.45, hp: 100, maxHp: 100, state: "walk", kind: "civilian", snitch: 0.3, wealth: 0.5, fear: 0, alarmed: 0, dead: false, ko: 0, speed: 1, baseSpeed: 1.4, pause: 0, armed: false, weapon: null }, o || {}); };
if (C.voice) { C.voice.setPerform((p, how, c) => { if (how === "watch") return CB.watch ? CB.watch(p, c.sx, c.sz, c.by, c.victim) : false; if (how === "glance" || how === "ignore") return true; p._how = how; return true; }, "city"); C.voice.setNear((x, z, r, out) => { for (const p of L) if (Math.hypot(p.pos.x - x, p.pos.z - z) < r) out.push(p); }, "city"); }
function street(tag) { for (const p of L) CB.release && CB.release(p); L = C.cityPeds = []; fled = new Set(); gun = null; C.game.cityMeleeWeapon = null; P = mk("YOU", 0, 0, { isPlayer: true }); C.player = P; C.city = { playerActor: P, note() {} }; C.cityCops = []; for (let i = 0; i < 30; i++) { const a = rnd() * 6.28, r = 3 + rnd() * 12; L.push(mk(tag + i, Math.cos(a) * r, Math.sin(a) * r)); } vic = mk(tag + "man", 0, 1.1); vic.rage = P; L.push(vic); }
const mid = () => [(P.pos.x + vic.pos.x) / 2, (P.pos.z + vic.pos.z) / 2], dist = (p) => { const m = mid(); return Math.hypot(p.pos.x - m[0], p.pos.z - m[1]); };
// one step of the street; each body thinks every other step, as on a phone
function step(f) { clock += DT; C.game.elapsed = clock; C.now = clock * 1000; for (const u of UPD) u(DT);
  for (let i = 0; i < L.length; i++) { const p = L[i]; if (p === vic) continue; const yaw = p.group.rotation; if (((f + i) & 1) === 0) p._own = CB.think(p, DT * 2, { playerArmed: gun === "gun", dpl: dist(p) });
    let vx = 0, vz = 0; if (p.state === "flee") { const dx = p.pos.x - p._fx, dz = p.pos.z - p._fz, d = Math.hypot(dx, dz) || 1; vx = dx / d * 4; vz = dz / d * 4; yaw.y = Math.atan2(vx, vz); }
    else if (p.moveOrder && C.now - p.moveOrder.t < 500) { const o = p.moveOrder, dx = o.x - p.pos.x, dz = o.z - p.pos.z, d = Math.hypot(dx, dz); if (d > 0.1) { vx = dx / d * o.speed; vz = dz / d * o.speed; } yaw.y = o.face != null ? o.face : Math.atan2(dx, dz); }
    else if (p._own) { if (p._fy != null) yaw.y += Math.max(-0.12, Math.min(0.12, wrap(p._fy - yaw.y))); } else if (p.state !== "idle" && p.state !== "film") { vx = Math.sin(yaw.y) * 1.4; vz = Math.cos(yaw.y) * 1.4; }
    p.pos.x += vx * DT; p.pos.z += vz * DT; p._v = Math.hypot(vx, vz); } }
const blow = () => { CB.crime("assault", vic.pos.x, vic.pos.z, P, 50); if (C.voice && C.voice.witness) C.voice.witness(vic.pos.x, vic.pos.z, "seeHit", { by: P, victim: vic }, 16); };
const watching = () => { const m = mid(); return L.filter((p) => p !== vic && p._v < 0.1 && dist(p) < 9 && p.state !== "flee" && Math.abs(wrap(Math.atan2(m[0] - p.pos.x, m[1] - p.pos.z) - p.group.rotation.y)) < 0.5); };
const say = (s) => { if (process.env.V) { const W = watching(); console.log("      " + s + ": " + W.length + " watch at " + W.map((p) => dist(p).toFixed(1)).sort((a, b) => a - b).join(" ") + "; fled " + fled.size); } };
// 1. ten seconds of fists, the pair of them moving four metres down the street half way
{ street("a"); let peak = 0, close = 99; for (let f = 0; f < 300; f++) { if (f % 21 === 0) blow(); if (f > 150 && f < 210) { P.pos.x += 2 * DT; vic.pos.x += 2 * DT; } step(f); if (f % 60 === 0) say((f / 30).toFixed(0) + " s"); if (f > 100 && f < 150) peak = Math.max(peak, watching().length); }
  const W = watching(), D = W.map(dist).sort((a, b) => a - b); ok(peak >= 10, "fists: people stop and watch", peak + " of 30 after four seconds"); ok(W.length >= 10, "they are still there when it has moved down the street", W.length); ok(D.length && D[0] > 1.8 && D[D.length - 1] < 8, "round it, not in it", D.map((d) => d.toFixed(1)).join(" ")); ok(fled.size <= 5, "and hardly anybody runs from two men with their fists", fled.size + " ran"); const film = L.filter((p) => p.state === "film").length; ok(film >= 1 && film <= 5, "a few have a phone up", film);
  const left = []; for (let f = 0; f < 480; f++) { step(f); if (f % 90 === 0) { left.push(watching().length); say("+" + (f / 30).toFixed(0) + " s"); } } ok(left[1] > 4 && watching().length <= 1, "when it is over they look a while and go, not all at once", left.join(" > ") + " > " + watching().length); }
// 2. the gun comes out in the middle of it
{ street("b"); for (let f = 0; f < 150; f++) { if (f % 21 === 0) blow(); step(f); } const was = watching().length; gun = "gun"; CB.crime("shots-fired", P.pos.x, P.pos.z, P, 55); CB.hearBang(P.pos.x, P.pos.z, 55, "gunshot", P); for (let f = 0; f < 90; f++) step(f); say("three seconds after a shot"); if (process.env.V) for (const p of L) if (p !== vic && p.state !== "flee") console.log("        " + [p.name, p.state, "resp " + p._cbResp, "witness " + (p._brain && p._brain.witness && p._brain.witness.kind + "/" + p._brain.witness.response), "threat " + (p._brain && p._brain.response), dist(p).toFixed(1) + " m", "courage " + (p._brain && p._brain.personality.courage.toFixed(2)), "cower " + (p.poseCower || 0).toFixed(1)].join(", ")); const away = L.filter((p) => p !== vic && (p.state === "flee" || (p.poseCower || 0) > 0.05)).length; ok(was >= 8 && watching().length === 0, "a shot ends the ring", was + " watched, now " + watching().length); ok(away >= 26, "and empties the street", away + " of 30 run or are down"); }
// 3. a blade is not something to stand round
{ street("c"); gun = "melee"; C.game.cityMeleeWeapon = "Knife"; let most = 0; for (let f = 0; f < 150; f++) { if (f % 21 === 0) blow(); step(f); most = Math.max(most, L.filter((p) => p._cbResp === "watch").length); } ok(most === 0, "nobody makes a ring round a knife", most); }
console.log(bad ? "FIGHT-RING: " + bad + " FAILED" : "FIGHT-RING: OK"); process.exit(bad ? 1 : 0);

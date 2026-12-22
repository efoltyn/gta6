#!/usr/bin/env node
/* tools/trolley-check.mjs — THE HOMELESS MAN'S TROLLEY, IN PLAIN NODE.

   city/trolley.js as shipped, with the kerb kit's own cart (streetprops_kit.js), on
   a street of twelve buildings, with a real body (entities/character.js): the hours
   he goes out, where he goes, that both his hands are on the bar, that the cart
   stands before him and on the ground, and what makes him let go.
     node tools/trolley-check.mjs */
import { loadRig, read } from "./lib/rig-vm.mjs";
import vm from "node:vm";
let bad = 0, n = 0; const ok = (c, s) => { n++; if (!c) bad++; console.log((c ? "  ok    " : "  FAIL  ") + s); };
const X = loadRig([]), C = X.CBZ, T = X.THREE, load = (f) => vm.runInContext(read(f), X, { filename: f });
X.document = { createElement: () => ({ style: {}, getContext: () => new Proxy({}, { get: (t, k) => k === "createRadialGradient" || k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => ({ data: [] }), set: () => true }) }), getElementById: () => null, body: { appendChild() {} }, addEventListener() {} }; X.addEventListener = () => {}; X.location = { search: "" };
const upd = []; C.onUpdate = (o, f) => upd.push([o, f]); C.onAlways = (o, f) => upd.push([o, f]);
C.hash01 = (x, z, s) => { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); };
for (const f of ["src/city/street_hardware.js", "src/city/props.js", "src/city/streetprops_kit.js", "src/city/trolley.js"]) load(f);
const root = new T.Group(), lots = []; for (let i = 0; i < 12; i++) lots.push({ cx: -60 + i * 11, cz: i % 2 ? 20 : -20, building: { door: { x: -60 + i * 11, z: i % 2 ? 14 : -14, nx: 0, nz: (i % 2 ? 1 : -1) * (i % 3 ? 1 : -1) } } });      // (every third door as the towns write it: its normal out of the front)
let hour = 12; const cols = new Set(); Object.assign(C, { game: { mode: "city" }, city: { arena: { root, lots, groundHeightAt: () => 0.08 } }, cityCamps: [{ x: 0, z: 11, r: 3.6, cart: { x: 3.4, z: 11.6, yaw: 0.7, tx: 1, tz: 0 } }, { x: 200, z: 11, r: 3.6, cart: { x: 196.6, z: 11.6, yaw: 0.7, tx: 1, tz: 0 } }, { x: 300, z: 11, r: 3.6, cart: { x: 303, z: 11.6, yaw: 0.7 } }], citySunHour: () => hour, player: { pos: { x: 0, y: 0, z: 0 } }, camera: { position: new T.Vector3(0, 2, 6) }, cityPeds: [], floorAt: null, colliderAdd: (c) => cols.add(c), colliderRemove: (c) => cols.delete(c), cityPedFaceTo() {}, net: null });
const man = (x, z) => { const ch = (C.makeCharacter || C.createCharacter)({ legs: 0x223, torso: 0x334455, arms: 0x334455 }); root.add(ch.group); const p = { char: ch, group: ch.group, pos: ch.group.position, vagrant: true, state: "walk", speed: 0, baseSpeed: 1.2, target: new T.Vector3(x, 0, z), path: null, pause: 0, ko: 0, enterT: 0 }; p.pos.set(x, 0.08, z); return p; };
// a body that walks to its target, as peds.js does for one that is steered
const walk = (p, dt) => { if (!p.controlled || p.state !== "walk") return; const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z, d = Math.hypot(dx, dz); if (d < 0.25) return; const v = Math.min(d, p.baseSpeed * dt), h = Math.atan2(dx, dz); let e = h - p.group.rotation.y; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; p.group.rotation.y += Math.max(-6 * dt, Math.min(6 * dt, e)); p.pos.x += dx / d * v; p.pos.z += dz / d * v; };
const L = () => C.campTrolley.list(), R = C.campTrolley.rules; let far = 0, worst = 0, hands = 0, lag = 0, wh = "", sum = 0; const all = [];
const run = (sec, each) => { for (let i = 0; i < sec * 20; i++) { C.now = (C.now || 0) + 50; for (const p of C.cityPeds) walk(p, 0.05); for (const [o, f] of upd) if (o === 34.45 || o === 54.85) f(0.05); if (each) each(); } };
const A = man(-4, 9); C.cityPeds.push(A);

run(20); ok(L().length >= 1 && L().filter((c) => c.camp.x < 150).every((c) => c.group && c.col) && !A._nightJob, "at noon the camp's trolley stands by the fire, solid, and nobody pushes it (" + L().length + ")");
{ const two = L().filter((c, i, a) => a.some((q) => q !== c && q.camp === c.camp)); ok(L().every((c) => Math.abs(c.home.z - 11.6) < 1e-9) && two.every((c) => Math.abs(c.home.x - c.camp.x) >= 3.3), "no trolley is parked nearer the wall or the kerb than the camp put it (" + L().length + " at three camps)"); }
const box = new T.Box3().setFromObject(L()[0].group), low = box.min.y - 0.08; ok(low > -0.02 && low < 0.02 && box.max.y < 1.5 && box.max.y > 1.1, "on its wheels on the pavement, loaded to " + (box.max.y - 0.08).toFixed(2) + " m");
hour = 17.5; const c = L()[0], seen = new Set(), stopsAt = []; let was = ""; run(420, () => {
  const j = c.job; if (!j) return; seen.add(j.state); if (j.state === "look" && was !== "look") stopsAt.push([c.man.pos.x, c.man.pos.z]); was = j.state; if (j.state === "fetch" || j.grip < 1) return;
  far = Math.max(far, Math.hypot(c.x - c.camp.x, c.z - c.camp.z)); const q = R.cart(c.man.pos.x, c.man.pos.z, c.yaw); lag = Math.max(lag, Math.hypot(q.x - c.x, q.z - c.z));
  c.man.group.updateMatrixWorld(true); for (const s of ["l", "r"]) { const part = s === "l" ? c.man.char.parts.la : c.man.char.parts.ra, low2 = part.userData.low, h = new T.Vector3(); const cap = part.userData.cap || low2; (low2.children.find((o) => o.userData && o.userData.fit) || cap).getWorldPosition(h); const sgn = s === "l" ? -1 : 1, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), bx = c.x - fx * 0.595 - fz * sgn * 0.17, bz = c.z - fz * 0.595 + fx * sgn * 0.17; const d = Math.hypot(h.x - bx, h.z - bz, h.y - (c.y + 1.065)); all.push(d); hands++; if (d > worst) { worst = d; wh = [s, j.state, (h.x - bx).toFixed(2), (h.y - c.y - 1.02).toFixed(2), (h.z - bz).toFixed(2), c.yaw.toFixed(2), c.man.group.rotation.y.toFixed(2)].join(" "); } sum += d; } });
ok(seen.has("push") && seen.has("look") && stopsAt.length >= 3, "in the evening he takes it from building to building: " + stopsAt.length + " stops in seven minutes");
ok(stopsAt.every((q) => Math.abs(q[1]) < 13.6), "always on the pavement, whichever way a door's normal was written");
ok(new Set(stopsAt.map((q) => q.map((v) => Math.round(v / 4)).join())).size >= 3 && far > 10 && far < 95, "different ones, and never far from the camp (" + far.toFixed(0) + " m)");
ok(lag < 0.02 && !c.col === !!c.man, "the trolley stands before him all the way, and is in nobody's way while he has it");
all.sort((p, q) => p - q); const p95 = all[Math.floor(all.length * 0.95)]; ok(hands > 100 && p95 < 0.04 && worst < 0.2, "both his hands are on the bar: 95 of 100 looks within " + (p95 * 100).toFixed(1) + " cm of where they hold it, the worst, in a tight corner, " + (worst * 100).toFixed(0) + " cm"); if (process.argv.includes("-v")) console.log(wh);
hour = 21.6; run(200); ok(!c.man && Math.hypot(c.x - c.home.x, c.z - c.home.z) < 3.2 && c.col && A.controlled === false && A.baseSpeed === 1.2 && !A._nightJob, "at half past nine he brings it back, leaves it by the fire, and is his own man again (" + Math.hypot(c.x - c.home.x, c.z - c.home.z).toFixed(1) + " m from its place)");
run(120); ok(!c.man, "...and there it stays for the night");
hour = 18; for (const k of L()) k.restT = 0; run(60); const cc = L().find((k) => k.man); ok(!!cc, "the next evening he goes out again"); const at = [cc.x, cc.z]; cc.man.rage = {}; run(1); ok(!cc.man && !A.controlled && cc.col && Math.hypot(cc.x - at[0], cc.z - at[1]) < 0.3 && A.rage, "hit him and he lets go: the trolley stands where it was, and his temper is his own");
A.rage = null; A.dead = true; run(90); ok(L().every((k) => !k.man), "a dead man pushes nothing"); const B = man(cc.x + 3, cc.z); C.cityPeds.push(B); run(60); ok(L().some((k) => k.man === B), "another of the camp comes for it");
{ // a town's camp written later, with people of its own (Frontier)
  let seen = false; const made = []; C.npcMintSafe = () => !seen; C.npcLife = { spawnCity: (k, at, o) => { const p = man(at.x, at.z); Object.assign(p, o, { vagrant: false, name: "p" + Math.round(at.rng() * 1e6) }); made.push(p); C.cityPeds.push(p); return p; }, destroyCity: (p) => { p.gone = true; C.cityPeds.splice(C.cityPeds.indexOf(p), 1); } };
  const k = { x: 700, z: 40, r: 3.6, folk: 3, cart: { x: 703, z: 41, yaw: 0 } }; C.cityCamps.push(k); for (let i = 0; i < 6; i++) lots.push({ cx: 660 + i * 16, cz: 20, building: { door: { x: 660 + i * 16, z: 30, nx: 0, nz: 1 } } }); hour = 12; C.player.pos.x = 690; C.player.pos.z = 40; run(8); const F = C.campTrolley.folk(), names = F.map((p) => p.name).sort().join();
  ok(F.length === 3 && F.every((p) => p.vagrant && Math.hypot(p.pos.x - 700, p.pos.z - 40) < 6) && L().some((c) => c.camp === k && c.group), "a camp added to a running world has its three people and its trolley");
  hour = 17; for (const c of L()) if (c.camp === k) c.restT = 0; run(30); ok(L().some((c) => c.camp === k && c.man && F.includes(c.man)), "and one of them takes it out");
  { const c = L().find((q) => q.camp === k), was = c.man; for (const p of F) { p.pos.x = 640; p.pos.z = 40 + F.indexOf(p); } c.man.rage = {}; run(1); was.rage = null; c.restT = 0; run(4); const q = c.man; ok(!!q && F.includes(q), "all three have wandered sixty metres off: one of them comes back for it"); c.restT = 0; }
  seen = true; C.player.pos.x = 2000; run(8); const stay = C.campTrolley.folk().length; seen = false; run(8); ok(stay === 3 && C.campTrolley.folk().length === 0 && made.every((p) => p.gone), "you are far away: they go, but not while anybody looks");
  C.player.pos.x = 690; run(8); ok(C.campTrolley.folk().map((p) => p.name).sort().join() === names, "you come back: the same three people"); C.campTrolley.folk()[0].dead = true; run(8); ok(C.campTrolley.folk().length === 2, "one of them killed stays dead: two are left");
  C.npcLife = null; k.folk = 0; C.player.pos.z = 0;
}
C.player.pos.x = 900; run(5); ok(L().every((k) => !k.man && (!k.group || !k.group.visible) && k.x === k.home.x), "you are gone: nobody is steered, nothing is drawn, and it is back at the camp");
console.log(bad ? "\nFAIL " + bad + " of " + n : "\nALL " + n + " checks pass"); process.exit(bad ? 1 : 0);

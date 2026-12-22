#!/usr/bin/env node
/* tools/household-check.mjs — A LIT WINDOW MEANS SOMEBODY IS UP IN THERE.

   city/household.js, systems/nightsight.js and city/interiorlight.js as shipped,
   on a street of houses, in plain node: what the windows say at every hour of a
   night, that it is what the fit-out puts in the rooms, and what changes it.
     nice -n 10 node tools/household-check.mjs */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { bootNight } from "./lib/night-vm.mjs";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let bad = 0, n = 0; const ok = (c, s) => { n++; if (!c) bad++; console.log((c ? "  ok    " : "  FAIL  ") + s); };
let hour = 20, bus = null;
const lots = []; for (let i = 0; i < 200; i++) lots.push({ cx: (i % 20) * 24, cz: Math.floor(i / 20) * 30, building: { ox: (i % 20) * 24, oz: Math.floor(i / 20) * 30, w: 11, d: 12, h: 6.4, oy: 0, storeys: 2, isHouse: true, home: { owned: false } } });
const shop = { cx: 600, cz: 0, building: { ox: 600, oz: 0, w: 14, d: 14, h: 5, oy: 0, storeys: 1 } }; lots.push(shop);
const live = new Set();
// two blocks of flats from the same drawing, side by side: six storeys, four flats on each, a corridor along the back
const sites = [], blocks = []; for (const ox of [1000, 1040]) { const b = { ox, oz: 0, w: 24, d: 14, h: 20.4, oy: 0, storeys: 6, FH: 3.4, floorTops: [0.14, 3.4, 6.8, 10.2, 13.6, 17, 20.4], home: { owned: false } }, l = { cx: ox, cz: 0, kind: "tower", building: b }; lots.push(l); blocks.push(l);
  for (let k = 0; k < 6; k++) sites.push({ site: { b, lot: l }, k, floor: { info: { units: [0, 1, 2, 3].map((n) => ({ floor: k, n: n + 1, y: b.floorTops[k], x0: -12 + 6 * n, x1: -6 + 6 * n, z0: 0, z1: 7, door: { x: -9 + 6 * n, z: 0 }, inX: 0, inZ: 1, alongX: true, id: k + "" + n })) } } }); }
const N = bootNight({ root, cbz: { city: { arena: { groundHeightAt: () => 0, lots } }, citySunHour: () => hour, fitoutLiveOn: (b) => live.has(b), fitoutDark: new Float32Array(32), fitoutDarkY: new Float32Array(16), cityPeds: [], streamBusHook: (h) => { bus = h; }, fitoutPlan() {}, fitoutSites: () => sites },
  files: ["src/core/seed.js", "src/systems/fixtures.js", "src/systems/nightsight.js", "src/city/fitout_plans.js", "src/city/household.js", "src/city/interiorlight.js"] });
const C = N.CBZ, H = C.household, T = N.THREE; C.city.arena.root = new T.Group(); C.scene.add(C.city.arena.root);
// four windows to a house and to the shop, two of them on the layer that glows by itself
const panes = new Map();
for (const l of lots) { if (blocks.includes(l)) continue; const b = l.building, hd = b.d / 2, a = []; for (let i = 0; i < 4; i++) { const s = i < 2 ? 1 : -1; a.push(C.cityInteriorGlow(C.city.arena.root, l.cx + (i % 2 ? 2.5 : -2.5), 1.7, l.cz + s * hd, 1.4, 1.5, { x: 0, z: s }, { lit: i % 2 === 0, warm: 1 })); } panes.set(l, a); }
const layer = (k) => C.city.arena.root.children.find((o) => o.name === "cityInteriorGlow_" + k), e = new T.Matrix4();
const lamp = (p) => { layer(p.layer).getMatrixAt(p.index, e); const m = e.elements, z = Math.hypot(m[8], m[9], m[10]); return z < 1e-4 ? "gone" : z > 1.5 ? "on" : z > 0.75 ? "own" : "off"; };
const says = (l) => { const a = panes.get(l).map(lamp); return a.includes("on") ? "lit" : a.every((q) => q === "off") ? "dark" : a.join(); };
const far = () => { C.player.pos.x = 5000; C.player.pos.z = 5000; }, to = (l, dx) => { C.player.pos.x = l.cx + (dx || 0); C.player.pos.z = l.cz; C.player.pos.y = 0; };
const clock = (h) => { hour = h; N.at(h, 6); N.settle(6, 10); }, houses = lots.slice(0, 200), count = (w) => houses.filter((l) => says(l) === w).length;

far(); const line = []; let agree = true;
for (const h of [19, 21, 22, 23, 0, 1, 3, 5, 7]) { clock(h); const c = count("lit"); line.push([h, c]); agree = agree && c + count("dark") === 200 && houses.every((l) => (says(l) === "lit") === H.up(l.cx, l.cz)); }
console.log("  houses of 200 with a light on, by the hour: " + line.map((q) => q[0] + ":00 " + q[1]).join("   "));
const at = Object.fromEntries(line);
ok(at[19] > 130 && at[19] < 185, "in the evening most houses are lit, and some are dark: nobody is in");
ok(at[22] < at[19] && at[23] < at[22] && at[0] < at[23] && at[1] < at[0], "they go to bed one after the other");
ok(at[3] < 14 && at[3] > 0 && at[1] > at[3] && at[1] < 45, "the late ones are up at one; at three the street sleeps, but for one light here and there");
ok(at[7] > 60, "and in the morning lights come on");
ok(agree, "every window says what the house says, at every hour, and a dark house has no window lit");
ok(lamp(panes.get(shop)[0]) === "own" && lamp(panes.get(shop)[1]) === "own", "a shop's windows are left as they were");
ok(houses.every((l) => [19, 22, 23.5, 1, 4].every((h) => !(H.up(l.cx, l.cz, h) && H.asleep(l.cx, l.cz, h)) && (H.up(l.cx, l.cz, h) || H.asleep(l.cx, l.cz, h)) === H.home(l.cx, l.cz, h))), "whoever is in is on the sofa or in bed, never both, never neither");

{ // what goes to the GPU, for all those windows changing through a night
  const L4 = C.city.arena.root.children.filter((o) => /^cityInteriorGlow_/.test(o.name)); let ups = 0, v = L4.map((o) => o.instanceMatrix.version); hour = 22; for (let i = 0; i < 300; i++) { hour = 22 + i / 300 * 2; if (hour >= 24) hour -= 24; N.frame(0.1); L4.forEach((o, k) => { if (o.instanceMatrix.version !== v[k]) { ups++; v[k] = o.instanceMatrix.version; } }); }
  ok(ups > 4 && ups <= 31 * L4.length, "two hours of bedtimes in thirty seconds: " + ups + " uploads of a layer, never more than one a second each");
}

// come close: the rooms are fitted out and the people in them are real
clock(21); const L = houses.find((l) => H.up(l.cx, l.cz, 21) && H.up(l.cx, l.cz, 22)), b = L.building, man = { pos: { x: L.cx + 1, y: 0, z: L.cz } };
to(L, 14); live.add(b); H.seated(L.cx, L.cz); N.settle(1, 10); N.settle(8, 10); ok(says(L) === "lit" && [0, 1, 2, 3, 4, 5, 6, 7].every((i) => { const D = C.fitoutDark; return !(L.cx > D[i * 4] && L.cx < D[i * 4 + 2] && L.cz > D[i * 4 + 1] && L.cz < D[i * 4 + 3]); }), "you stand before a lit house and nobody can be put on the sofa while you look: its light stays on, and its rooms are not in the dark"); const wait = says(L); C.cityPeds = [man]; N.settle(4, 10);
ok(wait === "lit" && says(L) === "lit", "you walk up: the light stays on while he is put on his sofa, and after");
man.dead = true; N.settle(1, 10); ok(says(L) === "dark", "he is dead: nobody is up in there"); man.dead = false; man.pos.x += 40; N.settle(1, 10); ok(says(L) === "dark", "he is out in the street: the same");
man.pos.x -= 40; const S = houses.find((l) => H.asleep(l.cx, l.cz, 1)); clock(1); to(S, 14); live.add(S.building); const sl = { pos: { x: S.cx, y: 3, z: S.cz }, _propBed: {} }; C.cityPeds = [sl]; N.settle(1, 10); const z = says(S); sl._propBed = null; N.settle(1, 10);
ok(z === "dark" && says(S) === "lit", "a sleeper's window is dark, and lights up when he gets out of bed");
C.cityPeds = [];
// inside
sl._propBed = {}; to(S); N.settle(2, 10); const box = Array.from(C.fitoutDark).slice(0, 4);
ok(C.lightAt(S.cx, S.cz, 0) < 0.35 && !C.nightSight.indoors(S.cx, S.cz, 0) && box[0] < S.cx - 5 && box[2] > S.cx + 5 && box[1] < S.cz - 5 && box[3] > S.cz + 5, "you stand in it: no light on, and its fitted rooms give none off");
S.building.home.owned = true; N.settle(1, 10); ok(says(S) === "lit" && C.nightSight.indoors(S.cx, S.cz, 0) && C.fitoutDark[0] !== box[0], "it is your own: you put the light on"); to(S, 30); N.settle(1, 10); ok(says(S) === "dark", "...and off when you leave"); S.building.home.owned = false;
// power
C.structure = { state: (l) => l === shop ? { stage: 4, frac: 0.8 } : { stage: 0, frac: 0 } }; to(shop, 20); N.settle(1, 10); const out = says(shop); C.structure = null; N.settle(1, 10);
ok(out === "dark" && lamp(panes.get(shop)[0]) === "own", "a shop shot to pieces loses its windows, and has them back when it is whole");
// the rooms behind the windows, hidden and broken ones
const p0 = panes.get(L)[0], bx = [L.cx - 8, L.cx + 8, -1, 9, L.cz - 9, L.cz + 9]; C.cityInteriorGlowHideBox(...bx, true); const hid = lamp(p0); C.cityInteriorGlowLamp(...bx, 0); const still = lamp(p0); C.cityInteriorGlowHideBox(...bx, false);
ok(hid === "gone" && still === "gone" && lamp(p0) === "off", "a painted room the fit-out hid stays hidden, and comes back with its lamp as it was set meanwhile");
C.cityInteriorGlowLamp(...bx, null); layer(p0.layer).getMatrixAt(p0.index, e); const m1 = e.elements.slice(); C.cityInteriorGlowLamp(...bx, 0.6); C.cityInteriorGlowLamp(...bx, null); layer(p0.layer).getMatrixAt(p0.index, e);
ok(e.elements.every((q, i) => Math.abs(q - m1[i]) < 1e-5) && C.cityInteriorGlowLamp(...bx, null) === 0, "put back, a window is exactly what it was, and nothing is written that did not change");

// a suburb's house, on a street that lies crooked: painted until you come near, then real (city/house_metro.js), its rooms in the pool with it
{
  const r = 0.6, c = Math.cos(r), s = Math.sin(r), Q = { x: 3000, z: 200 }, X = { pt: (x, z) => { const dx = x - Q.x, dz = z - Q.z; return [Q.x + dx * c + dz * s, Q.z - dx * s + dz * c]; }, dir: (x, z) => [x * c + z * s, -x * s + z * c] };
  const total = () => C.city.arena.root.children.filter((o) => /^cityInteriorGlow_/.test(o.name)).reduce((n, o) => n + o.count, 0), T0 = new T.Matrix4();
  const raise = () => { const q0 = C.cityInteriorGlowSeq(); for (let i = 0; i < 4; i++) { const f = i < 2 ? 1 : -1; C.cityInteriorGlow(C.city.arena.root, Q.x + (i % 2 ? 3 : -3), 1.7, Q.z + f * 5, 1.4, 1.5, { x: 0, z: f }, { lit: i % 2 === 0, warm: 1 }); } const j = C.cityInteriorGlowSince(q0); C.cityInteriorGlowTurn(j, X); return j; };
  const n0 = total(); let j = raise(); const n1 = total(), pos = j.map(([k, i]) => { layer(k).getMatrixAt(i, T0); const m = T0.elements; return { x: m[12], z: m[14], nx: m[8], nz: m[10] }; });
  const want = X.pt(Q.x - 3, Q.z + 5 - 0.18), n = X.dir(0, 1); ok(Math.hypot(pos[0].x - want[0], pos[0].z - want[1]) < 0.02 && Math.abs(pos[0].nx - n[0]) < 0.01 && Math.abs(pos[0].nz - n[1]) < 0.01, "its painted rooms are turned with it");
  const hs = { cx: Q.x, cz: Q.z, kind: "home", building: { ox: Q.x, oz: Q.z, w: 12, d: 10, h: 6, oy: 0, storeys: 2, frameYaw: r, home: { owned: false }, group: {} } }; C.structure = { extraLots: [hs], state: () => ({ stage: 0, frac: 0 }) };
  const st = () => { const a = j.map(([k, i]) => lamp({ layer: k, index: i })); return a.includes("on") ? "lit" : a.every((q) => q === "off") ? "dark" : a.join(); }; let agree = true, seen = new Set(); C.cityPeds = [];
  for (const h of [20, 22, 23.5, 1, 3]) { hour = h; C.player.pos.x = Q.x + 20; C.player.pos.z = Q.z + 20; C.player.pos.y = 0; N.at(h, 6); N.settle(1, 10); seen.add(st()); agree = agree && (st() === "lit") === H.up(Q.x, Q.z, h) && st() !== "own"; }
  ok(agree, "and it has a household like any other house: " + [...seen].join(", ") + " through the night");
  hour = 3; N.at(3, 6); const corner = X.pt(Q.x + 5, Q.z + 4), beside = [Q.x + 5.6, Q.z + 4.6]; C.player.pos.x = corner[0]; C.player.pos.z = corner[1]; N.settle(1.5, 10); const inn = C.nightSight.inside(corner[0], corner[1], 0), out = C.nightSight.inside(beside[0], beside[1], 0), unl = C.nightSight.unlit;
  ok(inn && !out && (H.up(Q.x, Q.z, 3) || unl > 0.9), "you are in it to its own walls, and in the dark if nobody is up");
  for (let i = 0; i < 40; i++) { const m = bus.mark(), k = j; bus.drop(k); j = raise(); if (bus.since(m).length !== 4) agree = false; bus.drop(k); } ok(agree && total() === n1 && n1 === n0 + 4, "forty times past the same house: its four windows are four windows (" + (total() - n0) + ")");
  C.cityInteriorGlowDrop(j); C.structure = null; far(); N.settle(1, 10);
}

// ...and its furniture: the sofa's seat is filed where the turned sofa stands (city/furniture.js as shipped)
{
  const got = [], F0 = { CBZ: { CONFIG: {}, propRegisterSeat: (x, y, z, face, kind) => { const q = { x, y, z, face, kind }; got.push(q); return q; }, propRegisterBed: (x, y, z, hx, hz) => { const q = { x, y, z, hx, hz }; got.push(q); return q; }, onUpdate() {}, onAlways() {} }, THREE: T, console, Math }; F0.window = F0;
  vm.runInContext(fs.readFileSync(path.join(root, "src/city/furniture.js"), "utf8"), vm.createContext(F0), { filename: "furniture.js" });
  const at = (name, yaw, o) => { got.length = 0; const r = F0.CBZ.furnish[name](2, 0, 1.5, yaw, Object.assign({ box: () => null, ox: 100, oz: 50 }, o)); return { rec: got.map((q) => Object.assign({}, q)), r }; }, r = 0.6, c = Math.cos(r), s = Math.sin(r), turn = (q) => [100 + (q.x - 100) * c + (q.z - 50) * s, 50 - (q.x - 100) * s + (q.z - 50) * c];
  const a = at("sofa", 0.3, {}), b = at("sofa", 0.3, { frameYaw: r }), good = a.rec.length > 0 && a.rec.every((q, i) => { const w = turn(q); return Math.hypot(w[0] - b.rec[i].x, w[1] - b.rec[i].z) < 1e-6 && Math.abs(b.rec[i].face - q.face - r) < 1e-6; }) && b.r.seats.every((q, i) => Math.abs(q.x - a.r.seats[i].x) < 1e-9);
  ok(good, "a sofa in it is sat on where it stands (" + a.rec.length + " seats turned with the house, by " + Math.hypot(a.rec[0].x - b.rec[0].x, a.rec[0].z - b.rec[0].z).toFixed(2) + " m), and drawn as before");
}

// a bay's panes (city/buildings.js: a painted room on each, nothing real behind it)
{
  const l = houses.find((q) => q.cz === 0 && q.cx > 100 && H.up(q.cx, q.cz, 21) && !H.up(q.cx, q.cz, 3)), pane = C.cityInteriorGlow(C.city.arena.root, l.cx - 2, 1.5, l.cz + 6 + 2.5, 1, 1.4, { x: 0, z: 1 }, { lit: false, warm: 0.8, inset: -0.01, keep: true }), plain = C.cityInteriorGlow(C.city.arena.root, l.cx + 2, 1.5, l.cz + 6 + 2.5, 1, 1.4, { x: 0, z: 1 }, { lit: false, warm: 0.8 });
  far(); clock(21); const a = says(l), p1 = lamp(pane); C.cityInteriorGlowHideBox(l.cx - 6.5, l.cx + 6.5, 0, 3, l.cz - 7, l.cz + 9.5, true); const near2 = lamp(pane), gone = lamp(plain); C.cityInteriorGlowHideBox(l.cx - 6.5, l.cx + 6.5, 0, 3, l.cz - 7, l.cz + 9.5, false); clock(3); const p3 = lamp(pane);
  ok(a === "lit" && p1 !== "own" && p3 === "off" && near2 !== "gone" && gone === "gone" && lamp(plain) === "own", "the pane of a bay two and a half metres before the wall goes with its house, and is not taken away when you come close; somebody else's window there is left alone");
}

// the flats
{
  const F = H.flats(), pn = new Map(), hall = []; for (const f of F) { const x = (f.x0 + f.x1) / 2, y = f.y0 + 1.9, a = []; for (const dx of [-1.4, 1.4]) a.push(C.cityInteriorGlow(C.city.arena.root, x + dx, y, 7, 1.3, 1.5, { x: 0, z: 1 }, { lit: dx < 0, warm: 1 })); pn.set(f, a); hall.push(C.cityInteriorGlow(C.city.arena.root, x, y, -7, 1.3, 1.5, { x: 0, z: -1 }, { lit: true, warm: 1 })); }
  const say2 = (f) => { const a = pn.get(f).map(lamp); return a.includes("on") ? "lit" : a.every((q) => q === "off") ? "dark" : a.join(); }, row = [];
  far(); let same = true; for (const h of [20, 23, 1, 3]) { clock(h); const c = F.filter((f) => say2(f) === "lit").length; row.push([h, c]); same = same && F.every((f) => (say2(f) === "lit") === (f.t.in && !H.abed(f.t.x, f.t.z, h)) && say2(f) !== "own,own"); }
  console.log("  flats of " + F.length + " with a light on: " + row.map((q) => q[0] + ":00 " + q[1]).join("   ") + "; vacant " + F.filter((f) => f.t.vacant).length);
  ok(F.length === 48 && row[0][1] > 18 && row[0][1] < 42 && row[1][1] < row[0][1] && row[3][1] <= 5 && same, "a flat's windows go with its own tenant and his bedtime");
  clock(20); const pat = (o) => F.filter((f) => f.b.ox === o).map((f) => say2(f)[0]).join(""); ok(pat(1000) !== pat(1040), "two blocks from one drawing do not light the same windows");
  ok(hall.every((p) => lamp(p) === "own"), "the corridor's windows are left as they were");
  clock(1.5); const z = F.find((f) => f.k === 2 && !(f.t.in && !H.abed(f.t.x, f.t.z, 1.5)) && f.b.ox === 1000), P = C.player.pos; P.x = (z.x0 + z.x1) / 2; P.z = 3; P.y = 6.8; N.settle(2, 10); const D = C.fitoutDark, Y = C.fitoutDarkY;
  const inIt = C.lightAt(P.x, P.z, P.y), hallway = C.lightAt(P.x, -4, P.y), over = C.lightAt(P.x, P.z, P.y + 3.4);
  ok(inIt < 0.35 && hallway > 0.85 && over > 0.85 && D[0] < z.x0 && D[2] > z.x1 && D[2] < z.x1 + 0.5 && Y[0] < 6.8 && Y[0] > 5.5 && Y[1] > 9 && Y[1] < 10.3, "you stand in a dark flat: it is dark to its own walls, floor and ceiling; the corridor outside its door is lit");
  { const q = z.b.floorTops, dark = (y) => y > Y[0] && y < Y[1];      // (the first box is the flat you are in)
    ok(!dark(q[2] - 0.2) && dark(q[2] + 0.05) && dark(q[3] - 0.2), "its own ceiling lights are out, and the ones on the ceiling below its floor are not"); }
  P.z = -4; N.settle(2, 10); ok(C.lightAt(P.x, P.z, P.y) > 0.85 && C.nightSight.unlit < 0.05, "in the corridor the light is on"); C.cityPeds = []; far(); N.settle(1, 10);
}

// a block of flats on a crooked street (city/metro_walkin.js)
{
  const r = 0.5, c = Math.cos(r), s = Math.sin(r), b = { ox: 6000, oz: 500, w: 24, d: 14, h: 6.8, oy: 0, storeys: 2, FH: 3.4, floorTops: [0.14, 3.4, 6.8], frameYaw: r, group: {} }, l = { cx: 6000, cz: 500, kind: "metro", building: b }, W = (x, z) => [b.ox + x * c + z * s, b.oz - x * s + z * c];
  sites.length = 0; for (let k = 0; k < 2; k++) sites.push({ site: { b, lot: l }, k, floor: { info: { units: [0, 1, 2, 3].map((n) => ({ floor: k, n: n + 1, y: b.floorTops[k], x0: -12 + 6 * n, x1: -6 + 6 * n, z0: 0, z1: 7, door: { x: -9 + 6 * n, z: 0 }, inX: 0, inZ: 1, alongX: true })) } } });
  far(); hour = 21; N.at(21, 6); C.cityPeds = []; N.settle(13, 10); const F = H.flats(), pn = F.map((f, i) => { const n = i % 4, k = Math.floor(i / 4), q = [-1.4, 1.4].map((dx) => { const p = W(-9 + 6 * n + dx, 7); return C.cityInteriorGlow(C.city.arena.root, p[0], b.floorTops[k] + 1.7, p[1], 1.3, 1.5, { x: s, z: c }, { lit: true, warm: 1 }); }); return q; });
  N.settle(3, 10); const sayF = (i) => { const a = pn[i].map(lamp); return a.includes("on") ? "lit" : a.every((q) => q === "off") ? "dark" : a.join(); }, got = F.map((f, i) => sayF(i)), want = F.map((f) => f.t.in && !H.abed(f.t.x, f.t.z, 21) ? "lit" : "dark");
  ok(F.length === 8 && got.join() === want.join() && new Set(got).size === 2, "each flat's windows are its own on a crooked street too: " + got.join(" "));
}

// break in: one of the household has something to say, and it is not said to whoever lives there (city/fitout_plans.js as shipped)
{
  const began = [], upd = []; let yours = false; const pl = { pos: { x: 3, y: 0.2, z: 3 } }, S2 = {
    CONFIG: {}, now: 10000, game: { mode: "city" }, player: pl, cityPeds: [], onUpdate: (o, f) => upd.push([o, f]), fitoutPlan() {}, cityIsChild: (q) => !!q.child, propStand: (q) => { q._propBed = null; }, crimes: [], cityCrime: (v, q) => S2.crimes.push([v, q.type]),
    cityLadder: { begin: (ped, kind, o) => { began.push([ped, kind, o]); ped._ladder = true; return {}; } } };
  const w = { CBZ: S2, THREE: T, console, Math }; w.window = w; vm.runInContext(fs.readFileSync(path.join(root, "src/city/fitout_plans.js"), "utf8"), vm.createContext(w), { filename: "fitout_plans.js" });
  const h = { house: true, id: "house:1", door: null, warned: false, x0: 0, x1: 10, z0: 0, z1: 10, y: 0.1, tall: 6, dx: 5, dz: 0, inX: 0, inZ: 1, mine: () => yours }, ped = (x, y, z, o) => Object.assign({ pos: { x, y, z }, state: "idle" }, o);
  const sofa = ped(6, 0.2, 6), kid = ped(7, 0.2, 7, { child: true }), bed = ped(6, 3.3, 6, { _propBed: {} }), folk = [sofa, kid, bed]; S2.cityPeds.push(...folk); folk.forEach((q) => S2.fitoutProps.tenantIn(q, h));
  const go = () => { for (const [o, f] of upd) if (o > 41.8 && o < 42) for (let i = 0; i < 6; i++) { S2.now += 100; f(0.1); } };
  yours = true; go(); ok(began.length === 0, "in your own house nobody asks who you are"); yours = false;
  pl.pos.y = 3.3; pl.pos.x = 1; pl.pos.z = 1; go(); ok(began.length === 0, "upstairs, quiet and across the landing: the one on the sofa below does not hear you, the sleeper sleeps on");
  pl.pos.y = 0.2; pl.pos.x = 3; pl.pos.z = 3; go(); ok(began.length === 1 && began[0][0] === sofa && began[0][1] === "trespass" && /house/.test(began[0][2].lines.warn[0]), "in the living room he is on his feet, once, and he says it is his house");
  pl.pos.x = 6; pl.pos.z = 5; pl.pos.y = 3.3; go(); ok(began.length === 1, "...and while he is saying it nobody else starts"); sofa._ladder = false; began[0][2].onEnd(sofa, { outcome: "gaveup" }); go();
  ok(S2.crimes.length === 1 && S2.crimes[0][1] === "burglary", "he gives up on you and calls it in: a burglary"); ok(began.length === 2 && began[1][0] === bed, "standing over the bed wakes whoever is in it"); ok(!began.some((q) => q[0] === kid), "a child challenges nobody");
}
console.log(bad ? "\nFAIL " + bad + " of " + n : "\nALL " + n + " checks pass"); process.exit(bad ? 1 : 0);

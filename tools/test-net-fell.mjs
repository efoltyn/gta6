// What one player knocks down falls for the others: the word that goes over the wire (net/netseen.js "fell"), and what it does there.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";
const G = loadGame({ frontier: process.argv.includes("--frontier"), device: process.argv.includes("--phone") ? "phone" : "desktop" }), C = G.CBZ, T = G.THREE, net = C.net, ST = C.standing, CP = C.crashPhys;
const A = C.city.arena = { root: new T.Group(), lots: [], annex: { lots: [] } }; C.scene.add(A.root);
Object.assign(C.game, { mode: "city", state: "playing" }); const wire = [], real = net.sendEv; net.sendEv = (m) => wire.push(JSON.parse(JSON.stringify(m)));
const as = (id) => Object.assign(net, { id, hostId: 1, active: true }), hear = (m) => { for (const f of net._evHandlers.fell) f(Object.assign({ id: 9 }, m)); };
if (!net.players.size) net.players.set(9, { id: 9 });
const add = (x, z, kind, w = 0.3, d = 0.3, h = 6) => { const c = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: 0, y1: h, noCam: true }; C.colliderAdd(c); return ST.mark(c, kind); };
const semi = (c, own) => ST.meet(c, { x: (c.minX + c.maxX) / 2, y: 0, z: c.minZ, nx: 0, nz: 1, kg: 36000, v: 20, w: 2.5, h: 3.4, own, E: null, F: CP.faceOf("semi", "front", 0) });
const stands = (c) => C.colliders.includes(c), fresh = () => { ST.clear(); wire.length = 0; };
let n = 0; const ok = (what, yes) => { assert.ok(yes, what); G.print("  ok   " + what); n++; };

as(2); for (const f of net._handlers.welcome) if (/saysFell/.test(String(f))) f({}); ok("the net listens to what falls", !!ST.tell); wire.length = 0;
// a guest's own lorry: he says it, the host's copy of the same lamp goes
as(2); let c = add(40, 40, "lamp"), r = semi(c, true); ok("a lamp falls to a lorry and leaves its box", r && r.keep > 0.9 && !stands(c));
ok("..and one word about it goes out", wire.length === 1 && wire[0].e === "fell"); let m = wire[0]; fresh();
as(1); c = add(40, 40, "lamp"); const other = add(43, 40, "lamp"); hear(m); ok("the other player's lamp falls too, the one beside it does not", !stands(c) && stands(other)); ok("..and nothing is said back", !wire.length); fresh();
// everybody else's cars: the host's word counts
as(1); c = add(60, 40, ST.trunk(0.2, 7)); semi(c, false); ok("the host tells what a car of the street knocked down", wire.length === 1); fresh();
as(2); c = add(60, 60, ST.trunk(0.2, 7)); semi(c, false); ok("a guest does not", !wire.length); fresh();
// a wall that runs on: the hole is in the same place
as(2); c = add(0, 80, { mat: "picket", t: 0.05, h: 1 }, 12, 0.2, 1); const H = 2; semi(Object.assign(c, {}), true); m = wire[0]; const left = () => C.colliders.filter((q) => q.give && q.give.mat === "picket"), here = left().map((q) => [q.minX, q.maxX]); C.colliderRemoveMany(left()); fresh();
as(1); add(0, 80, { mat: "picket", t: 0.05, h: 1 }, 12, 0.2, 1); hear(m); const there = left().map((q) => [q.minX, q.maxX]); ok("a fence loses the same piece on both sides", here.length === 2 && there.length === 2 && here.flat().every((v, i) => Math.abs(v - there.flat()[i]) < 0.7)); fresh();
// through a house: the hole is cut there whatever that side thinks of the wall
const S = C.structure, ram = S && S.ram, asked = []; C.structure = Object.assign(S || {}, { ram: (x, y, z, dx, dz, o) => { asked.push([x, z, o.E]); return asked.length < 3 ? -1 : 0.9; } });
hear({ p: [100, 100], d: [1, 0], v: 18, h: [0, 2.5, 3.4, 36000] }); for (let i = 0; i < 40; i++) ST.work ? C.updaters.concat(C.always).filter((u) => /cutHoles/.test(String(u.fn))).forEach((u) => u.fn(0.05)) : 0;
ok("a hole through a house is asked for until it is cut", asked.length === 3 && asked[0][0] === 100 && asked[0][2] >= 1e6); if (ram) S.ram = ram;
// nonsense off the wire
for (const bad of [{}, { p: "x", d: [1, 0] }, { p: [NaN, 1], d: [0, 0], v: "a" }, { p: [1e9, 1], d: [1, 0], v: 1e9 }]) hear(bad); ok("a broken word breaks nothing", true);
net.sendEv = real; G.print("\n" + n + " ok"); process.exit(0);

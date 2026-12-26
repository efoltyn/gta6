/* What the towns' works DO, without a world: Southport's boxes and Red Bluff's wall.
   Loads three, the kits and src/frontier/{port,prison}.js into a bare page and plays them.
     node tools/frontier-works-check.mjs                                              */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const R = path.join(path.dirname(fileURLToPath(import.meta.url)), "..") + "/"; let n = 0, bad = 0;
const ok = (v, name, more) => { if (v) n++; else bad++; if (!v || process.env.V) console.log((v ? "  ok   " : "  FAIL ") + name + (more != null ? "  (" + more + ")" : "")); };
globalThis.window = globalThis;
const ctx = () => new Proxy({}, { get: (t, k) => (/ImageData$/.test(String(k)) ? (a, b, c, d) => { const w = c || a, h = d || b; return { data: new Uint8ClampedArray(4 * w * h), width: w, height: h }; } : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : k === "measureText" ? () => ({ width: 9 }) : () => {}), set: () => true });
const el = () => ({ width: 64, height: 64, style: {}, addEventListener() {}, getContext: ctx, toDataURL: () => "" });
globalThis.document = { createElement: el, createElementNS: el, addEventListener() {}, body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { style: {} } };
globalThis.addEventListener = () => {}; globalThis.location = { search: "", href: "http://x/" }; globalThis.requestAnimationFrame = () => 0;
const load = (f) => vm.runInThisContext(fs.readFileSync(R + f, "utf8"), { filename: f });
load("src/vendor/three.r187.js");
const ups = [], notes = [], crimes = [], bag = {}, posts = {}, FIX = {}; let hour = 12;
const C = globalThis.CBZ = { steps:f=>f, game: { mode: "city", cash: 1000 }, CITY: {}, CONFIG: {}, colliders: [], platforms: [], losBlockers: [], onUpdate(o, f) { ups.push([o, f]); }, onAlways() {}, deviceClass: "desktop", addLandmass() {}, _landmassBuilders: [], markCollidersDirty() {}, scene: new THREE.Scene(), cityHour: () => hour, nightAmount: 0,
  hash01(x, z, s) { let h = Math.imul(Math.round(x * 7.3) ^ 0x9e37, 0x85ebca6b) ^ Math.imul(Math.round(z * 9.1) + (s | 0) * 131, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; },
  player: { pos: { x: 0, y: 0, z: 0 } }, cityEcon: { add(k, q) { bag[k] = (bag[k] || 0) + q; } }, cityCrime(s, o) { crimes.push(o.type + (o.instant ? "!" : "")); }, interactions: { registerFixtures(o) { FIX[o.id] = o; } },
  cityStaffPost(o) { const p = { o, ped: { name: o.id, pos: { x: o.x, y: 0, z: o.z }, dead: false, ko: 0, staffPost: {} } }; posts[o.id] = p; return p; }, cityStaffVenue() {}, cityExplosion() { return "was"; } };
C.cityErrand = { go(b, x, z) { const d = Math.hypot(x - b.pos.x, z - b.pos.z) || 1, k = Math.min(d, 0.8); b.pos.x += (x - b.pos.x) / d * k; b.pos.z += (z - b.pos.z) / d * k; }, through(b, to) { this.go(b, to.x, to.z); }, free() {} };
load("src/city/airport_kit.js"); load("src/city/outskirts_kit.js"); ups.length = 0;
const F = C.frontier = { height: () => 0, coast: () => 100, lightAt() {}, patch() {}, ribbon() {} }, A = { root: new THREE.Group() }; C.city = { arena: A, note(t) { notes.push(t); }, spend(q) { if (C.game.cash < q) return false; C.game.cash -= q; return true; } }; C.scene.add(A.root);
F.finishPaint = (K, mats, sh) => { for (const k in K.bk) if (!mats[k]) throw new Error("no paint called " + k); return K.finish(mats, sh); };
load("src/frontier/hulks.js"); load("src/frontier/street.js"); F.fixtures = C.interactions.registerFixtures;
load("src/frontier/port.js"); load("src/frontier/prison.js");
// (city/citystaff.js: a post whose hours are over lets go of its man; he is taken off the world unless `release` says he is somebody's)
const keep = () => { for (const k in posts) { const p = posts[k]; if (p.ped && p.o.alive && !p.o.alive(p)) { const b = p.ped; p.ped = null; if (!(p.o.release && p.o.release(b, "gone") === true)) b.dead = b.takenAway = true; } } };
const tick = (s, dt = 0.1) => { let q = 0; for (let t = 0; t < s; t += dt) { if ((q -= dt) <= 0) { q = 0.6; keep(); } for (const [, f] of ups) f(dt); } };
const wallAt = (x, z, y = 1) => C.colliders.some((c) => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && (c.y0 == null || y >= c.y0) && (c.y1 == null || y <= c.y1));

// ---- the port
F.port(A, { id: 12, name: "Southport", x: 0, z: 0 }, { x: 0, z: 0 }); tick(0.3);
const P = F.ports[0], fx = FIX.portbox, G = P.B.filter((b) => !b.level), end = (b, u) => ({ x: b.x + b.door * (6.1 - u), z: b.z }), stand = (b) => { const e = end(b, -0.7); C.player.pos.x = e.x; C.player.pos.z = e.z; };
ok(G.every((b) => { const e = end(b, 1); return wallAt(e.x, e.z); }), "a sealed box is solid", G.length + " boxes");
ok(G.every((b) => { const e = end(b, -0.8); return !wallAt(e.x, e.z); }), "there is room to stand at every door");
const verb = (id, r) => fx.verbs.find((v) => v.id === id && v.canShow(r)), rows = () => fx.list(null, C.player.pos.x, C.player.pos.z) || [];
const clerk = P.clerk.ped; C.player.pos.x = clerk.pos.x + 1; C.player.pos.z = clerk.pos.z - 1; const rc = rows().find((r) => r.clerk);
C.game.cash = 100; ok(rc && !verb("port-tip", rc), "no money, no tip"); C.game.cash = 1000; verb("port-tip", rc).onSelect(rc);
ok(C.game.cash === 750 && P.tip, "the clerk takes his money and names a box", notes.at(-1)); const tip = P.tip; ok(["powder", "watches", "laptops", "phones"].includes(F.portCargo(12, tip, 0)), "and it is a good one", F.portCargo(12, tip, 0)); ok(!verb("port-tip", rc) && verb("port-again", rc), "he is paid once for one box");
stand(tip); const rb = rows().find((r) => r.b === tip), v = rb && verb("port-break", rb); ok(v, "at its doors you can break the seal"); v.onSelect(rb); tick(2); ok(!tip.open, "it takes a while"); C.player.pos.x += 9; tick(3); ok(!tip.open, "walk off and it stays shut"); stand(tip); verb("port-break", rb).onSelect(rb); tick(5);
ok(tip.open && Object.values(bag).reduce((a, b) => a + b, 0) > 0, "stay and it is yours", JSON.stringify(bag)); ok(crimes.join() === "burglary", "a burglary for whoever saw it", crimes.join()); ok(!P.tip, "the tip is used up");
const q = end(tip, 1.2), qi = end(tip, 2.4); ok(!wallAt(q.x, q.z) && !wallAt(qi.x, qi.z), "you can walk in at the doors"); ok([-1.17, 1.17].every((s) => wallAt(q.x, q.z + s)) && wallAt(end(tip, 12.15).x, tip.z), "its three walls stand"); ok(!wallAt(end(tip, 5).x, tip.z) && wallAt(end(tip, 8).x, tip.z, 0.8), "room to stand before the goods, and the goods are solid"); ok(tip.high < 2 || wallAt(q.x, q.z, 3.5), "what stood on it still stands");
ok(F.portOpen(P, tip) === null, "it opens once"); let dull = G.find((b) => !b.open && ["tile", "paper", "nothing"].includes(F.portCargo(12, b, 0))); const before = JSON.stringify(bag); F.portOpen(P, dull); ok(JSON.stringify(bag) === before, "a dull one gives nothing", notes.at(-1));
const cols = C.colliders.length; for (const b of G) if (!b.open) F.portOpen(P, b, true); ok(P.open.length === 14, "no more than fourteen stand open"); C.player.pos.x = 600; tick(430, 0.5); ok(!P.open.length && G.every((b) => !b.open && wallAt(end(b, 1).x, b.z)), "gone a while: all shut and sealed again"); ok(C.colliders.length === G.length + C.colliders.filter((c) => !G.some((b) => b.col === c)).length && G.every((b) => !b.cols), "and no wall left over from an open one", cols + " then, " + C.colliders.length + " now"); ok(P.day === 1, "with another day's cargo"); ok(P.om.count === 0 && P.gm.count === 0, "and nothing is drawn for the ones that are shut");
C.player.pos.x = 0; tick(70); ok(P.lift.every((l) => Number.isFinite(l.G.position.z) && l.h.position.y < -2.9 && l.h.position.y > -29), "the cranes keep working");

// ---- the prison
C.colliders.length = 0; F.prison(A, { id: 8, name: "Red Bluff", x: 0, z: 0 }, { x: 1000, z: 0 }); C.player.pos.x = 1040; C.player.pos.z = 80; tick(0.3); const J = F.prisons[0], N = F.prisonPlan;
let gaps = 0; for (let x = -N.w + 0.1; x < N.w; x += 0.2) for (const s of [-1, 1]) if (!wallAt(1000 + x, s * N.d)) gaps++; for (let z = -N.d + 0.1; z < N.d; z += 0.2) for (const s of [-1, 1]) if (!wallAt(1000 + s * N.w, z)) gaps++; ok(!gaps, "the wall has no hole in it", gaps);
ok(C.cityExplosion(1000, 0, { byPlayer: true }) === "was" && !J.hole, "a bang in the middle of the yard leaves it standing"); C.cityExplosion(1026, N.d + 1, { radius: 6, power: 1, byPlayer: true });
ok(J.hole && J.S.filter((s) => !s.up).length <= 4, "a bang at its foot takes a piece out", J.S.filter((s) => !s.up).length + " lengths"); ok(!wallAt(J.hole.x, J.hole.z), "and you can walk through"); ok(crimes.at(-1) === "bombing!", "they send everybody", crimes.at(-1));  ok(/yard is running/.test(notes.at(-1)), "you are told", notes.at(-1));
const men = J.men.map((p) => p.ped); tick(70); const out = men.filter((b) => b.pos.z > N.d + 20); ok(out.length === men.length, "the yard is out", out.length + " of " + men.length); ok(out.every((b) => b.npcWanted === 2 && b.staffPost === null), "and wanted"); ok(men.every((b) => !b.takenAway), "nobody vanishes on the way"); ok(J.men[0].o.alive() === false, "nobody is put back in the yard");
hour = 23; const p2 = crimes.length; C.cityExplosion(1026, -N.d, { radius: 6, byPlayer: false }); ok(crimes.length === p2, "somebody else's bomb is not your crime");
C.nightAmount = 1; tick(0.2); ok(J.beams.every((b) => b.b.visible), "lights on the towers at night"); C.nightAmount = 0; tick(0.2); ok(J.beams.every((b) => !b.b.visible), "off by day");
C.player.pos.x = 4000; tick(620, 0.5); ok(!J.hole && J.S.every((s) => s.up) && J.rubble.count === 0 && wallAt(1025, N.d - 0.1), "ten minutes away and the wall is made good"); hour = 12; ok(J.men[0].o.alive() === true, "and the yard is let out again");
// every crime these files report is one the police know (an unknown one is worth no stars at all, and says nothing)
const table = new Set([...fs.readFileSync(R + "src/city/wanted.js", "utf8").matchAll(/^\s*"([a-z -]+)":\s*\{ stars/gm)].map((m) => m[1])); let types = 0; for (const f of fs.readdirSync(R + "src/frontier")) if (/\.js$/.test(f)) for (const m of fs.readFileSync(R + "src/frontier/" + f, "utf8").matchAll(/cityCrime\([^;]*?type: ?"([^"]+)"/g)) { types++; ok(table.has(m[1]), "a crime the police know: " + m[1], f); } ok(types >= 2 && table.size > 20, "the crime table was read", table.size + " crimes, " + types + " used");
console.log("  " + n + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);

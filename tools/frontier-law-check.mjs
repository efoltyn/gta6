#!/usr/bin/env node
/* tools/frontier-law-check.mjs — THE SHERIFF'S DAY, PLAYED WITHOUT A WORLD.
   The real towns (towns.js), the real law.js; stand-ins for the men, the cars and the
   driver, who follows the way he is given at the speed he is allowed.
     the door     his two men come to it while you look at it, from round the side
     the kerb     so does their car; and it is simply there when nobody looks
     a call       from as many as the office has, out of a place you do not see
     the drive    far off it comes all the way, also after your stars have gone, to where
                  it happened; they know you when you still stand there
     away         a town you have left holds no men and no cars
   Usage: node tools/frontier-law-check.mjs   (V=1 prints every pass) */
import { steps, stepped } from "./lib/steps-stub.mjs";
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url))); let n = 0, bad = 0;
const ok = (v, name, more) => { if (v) n++; else bad++; if (!v || process.env.V) console.log((v ? "  ok   " : "  FAIL ") + name + (more != null ? "  (" + more + ")" : "")); };
const stub = () => new Proxy({}, { get: () => class { constructor() { this.position = { set() {} }; this.rotation = {}; this.scale = { set() {} }; this.elements = []; } set() { return this; } add() { return this; } setAttribute() {} setIndex() {} makeRotationY() { return this; } makeScale() { return this; } setPosition() { return this; } } });
const sb = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Symbol, Error, Float32Array, Float64Array, Int32Array, Uint8Array, Infinity, NaN, parseFloat, parseInt, isFinite, isNaN, URLSearchParams, performance: { now: () => 0 }, THREE: stub() };
sb.window = sb; sb.location = { search: "?mode=city&frontier=1&seed=90210" }; sb.localStorage = { getItem: () => null, setItem() {} }; sb.document = { querySelector: () => null, createElement: () => ({ getContext: () => null }) }; vm.createContext(sb);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f }), ups = [];
const C = sb.CBZ = { steps, stepped, FRONTIER: true, CONFIG: {}, CITY: {}, onUpdateSorted() {}, onUpdate(o, f) { ups.push([o, f]); }, game: { mode: "city", wanted: 0, heat: 0 }, player: { pos: { x: 0, y: 0, z: 0 } }, now: 0 }, g = C.game, P = C.player.pos;
load("src/core/seed.js"); load("src/world/mountain_detail.js"); load("src/world/land_skin.js"); for (const f of ["world", "land", "trees", "towns", "places"]) load("src/frontier/" + f + ".js");
const F = C.frontier; F.motels = F.motelSites(); F.crewLots = F.crewSites(); ups.length = 0;
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), v3 = (x, z) => ({ x, y: 0, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } });
const houses = F.places.flatMap((q, i) => { const L = F.layoutOf(i); return L ? L.lots.concat(L.dead) : []; });
// does the line from you to (x, z) go through a house
const behind = (x, z) => houses.some((l) => { if (Math.abs(l.cx - P.x) > 320 || Math.abs(l.cz - P.z) > 320) return false; let a = 0, b = 1; for (const [o, d, lo, hi] of [[P.x, x - P.x, l.cx - l.w / 2, l.cx + l.w / 2], [P.z, z - P.z, l.cz - l.d / 2, l.cz + l.d / 2]]) { if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) return false; continue; } const u = (lo - o) / d, v = (hi - o) / d; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); } return b - a > 0.004; });
let eye = null; const raised = [], out = [], lines = (F.routes || []).map(([a, b, u, v]) => ({ x: (a + u) / 2, z: (b + v) / 2, vertical: a === u, len: Math.hypot(u - a, v - b), w: 22 }));
Object.assign(C, { city: { arena: { roads: lines, groundHeightAt: () => 0 }, note() {} }, cityCops: [], cityCars: [], cityLaw: { unitSees: () => true }, cityCruiserModel: () => ({ name: "Interceptor" }), cityMarkCruiser(c) { return c; },
  // in sight: within fifty degrees of where you look, nearer than 260 m, and no house in between (config.js npcMintSafe)
  sightMayStand(x,z) { return C.npcMintSafe(x,z,30); },
  npcMintSafe(x, z, d) { const q = Math.hypot(x - P.x, z - P.z); if (q < (d || 24)) return false; if (!eye || q > 260) return true; const a = Math.atan2(x - P.x, z - P.z) - Math.atan2(eye.x - P.x, eye.z - P.z); return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 0.95 || behind(x, z); },
  citySpawnCop(x, z) { const c = { pos: v3(x, z), group: { rotation: {} }, dead: false, born: { x, z, seen: !C.npcMintSafe(x, z, 8) } }; C.cityCops.push(c); return c; }, cityDismissCop(c) { const k = C.cityCops.indexOf(c); if (k >= 0) C.cityCops.splice(k, 1); c.culled = true; }, cityPostStand: (c, o) => o,
  cityAddParkedCar(x, z, h, o) { const c = { pos: v3(x, z), heading: h, v: 0, ai:false, model: o.model, _propParked: true, born: { x, z, seen: !C.npcMintSafe(x, z, 20) } }; C.cityCars.push(c); return c; }, cityScrapCar(c) { const k = C.cityCars.indexOf(c); if (k >= 0) C.cityCars.splice(k, 1); },
  roadGraph: { path: (pts) => ({ pts, len: pts.reduce((s, p, i) => s + (i ? D(p, pts[i - 1]) : 0), 0), caps: () => [] }), projectS: () => 0 }, cityRouteDrive(c, o) { c._routeDrive = Object.assign({ i: 1 }, o); return c._routeDrive; }, cityClearRouteDrive(c) { c._routeDrive = null; },
  cityPoliceUnitSaw(c) { c.v = 0; out.push(c); c._unitResp = { crew: [0, 1].map(() => { const q = C.citySpawnCop(c.pos.x + 2, c.pos.z); return q; }), t: 0 }; }, cityRaiseStars(s, why) { raised.push([s, why]); g.wanted = Math.max(g.wanted, s); } });
load("src/frontier/law.js");
// the stand-ins move: a man to his post, a car along the way it was given
const tick = (secs, each) => { for (let t = 0; t < secs; t += 0.1) { C.now += 100; for (const c of C.cityCops) if (c._post && !c.dead) { const d = D(c.pos, c._post); if (d > 0.3) { c.pos.x += (c._post.x - c.pos.x) / d * 0.35; c.pos.z += (c._post.z - c.pos.z) / d * 0.35; } }
  for (const c of C.cityCars) { const r = c._routeDrive; if (!r) continue; const W = r.route && r.route.P.pts, to = W ? W[Math.min(r.i, W.length - 1)] : { x: r.goalX, z: r.goalZ }, d = D(c.pos, to), v = Math.min(r.topV, 11) * 0.1; if (D(c.pos, { x: r.goalX, z: r.goalZ }) < r.stopDist) continue; if (d < v * 1.5) { if (W && r.i < W.length - 1) r.i++; else { c.pos.x = to.x; c.pos.z = to.z; } } else { c.pos.x += (to.x - c.pos.x) / d * v; c.pos.z += (to.z - c.pos.z) / d * v; } }
  for (const [, f] of ups.sort((a, b) => a[0] - b[0])) f(0.1); if (each && each(t) === false) return t; } return secs; };
const towns = F.places.map((q, i) => i).filter((i) => F.lawPlan(i)), at = (i, dx, dz) => { const p = F.lawPlan(i), q = p.posts[0]; P.x = p.x + q.fx * dx - q.fz * (dz || 0); P.z = p.z + q.fz * dx + q.fx * (dz || 0); };

for (const i of towns) {
  const p = F.lawPlan(i), name = F.places[i][0]; C.cityCops.length = 0; C.cityCars.length = 0; F.lawRuns().length = 0; g.wanted = 0; eye = { x: p.x, z: p.z }; at(i, 24); const S = () => F.lawPosts().get(i);
  const t = tick(45, () => !(S() && S().men.every((c, k) => c && D(c.pos, p.posts[k]) < 0.5))); ok(t < 25, name + ": his two men come to the door while you look at it", t.toFixed(0) + " s"); ok(C.cityCops.every((c) => !c.born.seen), name + ": and nobody appeared before your eyes");
  if (p.car) { const t2 = tick(80, () => !(S() && S().car)); ok(S().car && D(S().car.pos, p.car) < 4, name + ": their car comes round and parks at the kerb", t2.toFixed(0) + " s, " + (S().car ? D(S().car.pos, p.car).toFixed(1) + " m off its place" : JSON.stringify(F.lawLog.slice(-2)))); ok(C.cityCars.every((c) => !c.born.seen), name + ": it did not appear before your eyes either"); ok(S().car && S().car.ai === false && S().car._propParked && !S().car._routeDrive, name + ": and there it stands"); }
  P.x = P.z = 9000; tick(4); ok(!C.cityCops.length && !C.cityCars.length, name + ": gone, and nobody is left behind", C.cityCops.length + " men, " + C.cityCars.length + " cars"); }
{ // a call from far off, in Rivergate; the stars go out on the way
  const i = 14, p = F.lawPlan(i); eye = null; C.cityCops.length = 0; C.cityCars.length = 0; const far = F.layoutOf(i).lots.filter((l) => { const d = D({ x: l.cx, z: l.cz }, p); return d > 240 && d < 320; })[0]; P.x = far.laneTarget.x; P.z = far.laneTarget.z; tick(6); const S = F.lawPosts().get(i); ok(S && S.car, "a car is at the office before you do anything"); const car = S.car;
  g.wanted = 2; g.cityCrimeLabel = "Armed Robbery"; g.cityLastKnown = { x: P.x, z: P.z, t: C.now }; tick(3); ok(F.lawRuns().length === 1 && F.lawRuns()[0].c === car, "two stars, 240 m or more: they drive"); g.wanted = 0; const t = tick(100, () => !out.length); ok(out[0] === car && D(car.pos, P) < 36, "the stars went out, and still they come", t.toFixed(0) + " s, " + D(car.pos, P).toFixed(0) + " m from you"); ok(raised.length === 1 && raised[0][0] === 2 && raised[0][1] === "Armed Robbery", "they know you, and what for", JSON.stringify(raised)); tick(1); ok(car._unitResp.crew.every((c) => c._office === i && /^(Deputy|Officer)$/.test(c._rankWord) && c.name.startsWith(c._rankWord)), "the crew are his men");
  car._unitResp = null; tick(1); ok(/there/.test(F.lawLog.at(-1).why), "and it says why it ended", JSON.stringify(F.lawLog.at(-1))); }
{ // the same, and you are gone when they get there
  const i = 14, p = F.lawPlan(i); C.cityCops.length = 0; C.cityCars.length = 0; F.lawRuns().length = 0; out.length = raised.length = 0; g.wanted = 0; F.lawPosts().clear(); tick(6); const at0 = { x: P.x, z: P.z }; g.wanted = 1; g.cityLastKnown = { x: P.x, z: P.z, t: C.now }; tick(3); g.wanted = 0; const run = F.lawRuns()[0]; at(i, 200, 160); const t = tick(100, () => F.lawRuns().length > 0 && run.phase !== "out"); ok(!out.length && !raised.length && D(run.c.pos, at0) < 40, "you are gone: they look at the place and let it be", t.toFixed(0) + " s"); ok(run.c._patrolCar, "and go back on their round"); }
{ // near: on foot, out of a place you do not see, as many as there are
  const i = 14, p = F.lawPlan(i); C.cityCops.length = 0; eye = { x: p.x, z: p.z }; at(i, 30); const st = F.lawStation(P, 3); ok(!st.full && D(st, p) > 3 && C.npcMintSafe(st.x, st.z, 10), "you look at the door: the next man comes from round the side"); C.cityCops = Array.from({ length: 5 }, () => ({ _office: i, pos: v3(0, 0) })); ok(F.lawStation(P, 3).full, "five are out: that is all he has for three stars"); }
console.log("  " + n + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);

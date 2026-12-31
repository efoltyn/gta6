#!/usr/bin/env node
/* ============================================================
   tools/president-routes-check.mjs — THERE IS A WAY THERE, AND IT GOES
   THROUGH THE DOORS.

   Everybody the President sends for, and the Vice President all day, walks a
   planned way through the Mansion (city/president_office.js houseRoute: the
   storey's own walls, the stairs, the two front doors, the grounds). This
   builds the real estate in a vm (as president-rooms-check does: a few
   seconds, no city, no browser) and asks for every way they use, then walks
   each one as a 0.3 m body against the real colliders: no leg may pass
   through a wall, a sofa or a desk; only doors may be crossed.
     node tools/president-routes-check.mjs [-v]        exit 1 on any failure
   Then it runs whole visits on them, with the real office, presidency, staff
   and meeting files and a stand-in body that simply walks its move orders:
   how each kind of visit ends, and that it is filed as what it was. Seconds,
   so run it after any change here. Whether a real person really arrives on his
   own feet, past real doors and people, is president-visit-check.mjs (minutes).
   ============================================================ */
import fs from "fs";
import vm from "vm";
const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const VERBOSE = process.argv.includes("-v");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Float32Array, Uint16Array, Uint32Array, Int32Array, Uint8Array, Float64Array, ArrayBuffer, Symbol, Error, parseInt, parseFloat, isFinite, isNaN, Infinity, NaN, Proxy, Reflect, Promise, setTimeout, clearTimeout };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.addEventListener = function () {}; ctx.removeEventListener = function () {};
ctx.performance = { now: () => Date.now() }; ctx.requestAnimationFrame = function () {};
function ctx2d(c) {
  const base = {
    canvas: c,
    getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h }; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; },
    measureText(t) { return { width: String(t).length * 8 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    createPattern() { return {}; },
  };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; return function () {}; }, set(t, k, v) { t[k] = v; return true; } });
}
ctx.document = {
  createElement() { return { width: 300, height: 150, style: {}, getContext() { return this._c || (this._c = ctx2d(this)); }, addEventListener() {}, toDataURL() { return ""; } }; },
  getElementById() { return null; }, querySelector() { return null; }, body: { appendChild() {} }, addEventListener() {},
};
ctx.Uint8ClampedArray = Uint8ClampedArray;
vm.createContext(ctx);
function load(rel) { vm.runInContext(fs.readFileSync(ROOT + "/" + rel, "utf8"), ctx, { filename: rel }); }
load("src/vendor/three.r187.js");
const THREE = ctx.THREE;
const matCache = new Map();
const upd = [];
const ticks = [];
const CBZ = ctx.CBZ = {
  CONFIG: {}, colliders: [], platforms: [], losBlockers: [], game: { mode: "city", state: "playing" },
  cmat(c, o) { o = o || {}; const k = c + "|" + (o.emissive || 0) + "|" + (o.ei || 0); if (!matCache.has(k)) { const m = new THREE.MeshLambertMaterial({ color: c, emissive: o.emissive || 0 }); m._shared = true; matCache.set(k, m); } return matCache.get(k); },
  boxGeom(w, h, d) { return new THREE.BoxGeometry(w, h, d); },
  hash01(x, z, s) { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); },
  onUpdate(o, fn) { upd.push(fn); ticks.push({ o, fn }); }, onThird(o, fn) { this.onUpdate(o, fn); }, onThirdDriving(o, fn) { this.onUpdate(o, fn); }, pacer() { return () => false; }, stepped: function* (fn, self, args) { return fn.steps ? yield* fn.steps.apply(self, args || []) : fn.apply(self, args || []); }, steps(gen) { const run = function () { const it = gen.apply(this, arguments); let r; do r = it.next(); while (!r.done); return r.value; }; run.steps = gen; return run; }, onAlways() {}, _lm: [], addLandmass(fn, order) { this._lm.push({ fn, order }); },
  markCollidersDirty() {}, markPlatformsDirty() {},
};
CBZ.mat = CBZ.cmat; CBZ.cityPools = { add() {} };   // (city/pools.js water: not this check's)
for (const rel of ["src/city/flags.js", "src/systems/solidground.js", "src/systems/physics.js", "src/systems/stairs.js", "src/systems/bodydoors.js", "src/city/buildings_civic.js", "src/city/facade_openings.js", "src/city/buildings.js", "src/city/interior_programs.js",
  "src/city/elevators.js", "src/city/furniture.js", "src/world/roombuild.js", "src/city/govcomplex.js"]) load(rel);

let fails = 0, passes = 0;
const notes = [];
function ok(c, m, extra) { if (c) passes++; else { fails++; console.log("  FAIL " + m); if (extra && extra.length) for (const e of extra.slice(0, VERBOSE ? 40 : 8)) console.log("       " + e); } }

CBZ.registerCityRegion = function (city, r) { (city.regions = city.regions || []).push(r); return r; };
CBZ.registerNoSpawnZone = function () {};
const city = { root: new THREE.Group(), roads: [], lots: [], shopLots: [], regions: [], minX: -500, maxX: 500, minZ: -500, maxZ: 500, center: { x: 0, z: 0 } };
const oe = console.error, errs = []; console.error = (...a) => errs.push(a.map((x) => (x && x.stack ? x.stack.split("\n").slice(0, 3).join(" < ") : String(x))).join(" "));
const ow = console.warn; console.warn = () => {};
CBZ._lm.find((l) => l.order === 42).fn(city);
CBZ.city = { arena: { root: new THREE.Group() } }; CBZ.scene = CBZ.city.arena.root; CBZ.interactions = { registerZone() {}, registerFor() {}, describe() {}, registerFixtures() {} }; CBZ.propRegisterSeat = () => {};
CBZ.player = { pos: new THREE.Vector3(), dead: false }; CBZ.cityPeds = []; CBZ.cityCars = [];
load("src/city/presidency.js"); load("src/city/president_office.js");
try { CBZ.presidency._buildRoom(); } catch (e) { errs.push("sit room " + e.message); }
console.error = oe; console.warn = ow;
ok(!errs.length, "the estate builds", errs);
const O = CBZ.presidentOffice, site = CBZ.govComplexes.find((s) => s.id === "execmansion"), S = site.security, rooms = CBZ.presidentInteriorRooms(), room = (k) => rooms.find((r) => r.key === k);
const ov = room("ovaloffice"), vo = room("vpoffice"), oo = room("outeroffice"), rr = CBZ.presidency.sitRoom(), L = ov.landmarks;
const step = (n) => { const d = S.doors[n]; return { x: d.x - d.nx * 4.6, y: 0.1, z: d.z - d.nz * 4.6 }; };
const P = {
  "your desk": { x: L.presidentialDesk.x - ov.approach.nx * 2.75, y: ov.floorY, z: L.presidentialDesk.z - ov.approach.nz * 2.75 },
  "his office": { x: vo.landmarks.stand.x, y: vo.floorY, z: vo.landmarks.stand.z },
  "the outer office": { x: L.arrivalPortal.x - 3.4, y: ov.floorY, z: L.arrivalPortal.z },
  "the gate": { x: S.gate.arch.x, y: 0, z: S.gate.arch.z - 3.2 },
  "the wing's front step": step("wing"),
  "the Situation Room table": rr && rr.stations && rr.stations[0] ? { x: rr.stations[0].x, y: rr.floorY, z: rr.stations[0].z } : null,
  "the balcony door": { x: site.cx + 1.2, y: site.layout.floorTops[1], z: site.layout.facadeZ - 2.5 },
};
// what a body meets on the way (a door is not a wall: it opens for him)
const front = new Set((CBZ.cityDoorsGet ? CBZ.cityDoorsGet() : []).map((d) => d.col));
function hits(a, b, y) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15)), R = 0.3, C = O.colsNear(Math.min(a.x, b.x) - 1, Math.max(a.x, b.x) + 1, Math.min(a.z, b.z) - 1, Math.max(a.z, b.z) + 1);
  for (let i = 0; i <= n; i++) {
    const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
    for (const c of C) {
      if (c._bd || front.has(c) || x < c.minX - R || x > c.maxX + R || z < c.minZ - R || z > c.maxZ + R || (c.y1 != null && c.y1 < y + 0.45) || (c.y0 != null && c.y0 > y + 1.6)) continue;
      if (c.yaw && c.hw != null) { const co = Math.cos(c.yaw), si = Math.sin(c.yaw), dx = x - c.cx, dz = z - c.cz; if (Math.abs(dx * co - dz * si) > c.hw + R || Math.abs(dx * si + dz * co) > c.hd + R) continue; }
      return "at " + x.toFixed(1) + "," + z.toFixed(1) + " y " + y.toFixed(1) + " box " + [c.minX, c.maxX, c.minZ, c.maxZ, c.y0, c.y1].map((v) => (v == null ? "-" : v.toFixed(2))).join(" ");
    }
  }
  return null;
}
const WAYS = [["his office", "the outer office"], ["his office", "your desk"], ["your desk", "his office"], ["the gate", "the outer office"], ["your desk", "the gate"], ["the wing's front step", "the outer office"],
  ["his office", "the Situation Room table"], ["the Situation Room table", "his office"], ["the Situation Room table", "the outer office"], ["his office", "the balcony door"], ["the balcony door", "his office"]];
for (const [f, t] of WAYS) {
  if (!P[f] || !P[t]) { ok(false, f + " -> " + t + ": no such place"); continue; }
  const t0 = Date.now(); let r = null; try { r = O.houseRoute(P[f], P[t]); } catch (e) { ok(false, f + " -> " + t + " threw " + e.stack.split("\n").slice(0, 3).join(" < ")); continue; }
  const ms = Date.now() - t0;
  if (!r) { ok(false, f + " -> " + t + ": no way"); continue; }
  let len = 0, bad = [], prev = P[f], doors = 0;
  for (const w of r) { len += Math.hypot(w.x - prev.x, w.z - prev.z); if (w.door) doors++; if (!w.stair && Math.abs((w.y || 0) - (prev.y || 0)) < 0.35) { const h = hits(prev, w, w.y || 0); if (h) bad.push(h); } prev = w; }
  const e = r[r.length - 1], near = Math.hypot(e.x - P[t].x, e.z - P[t].z) < 0.6 && Math.abs((e.y || 0) - P[t].y) < 0.6;
  ok(near && !bad.length, f + " -> " + t + ": " + len.toFixed(0) + " m, " + r.length + " points, " + doors + " doors, " + ms + " ms" + (near ? "" : " STOPS SHORT"), bad);
  if (VERBOSE) console.log("  " + f + " -> " + t + ": " + len.toFixed(0) + " m, " + doors + " doors, " + ms + " ms\n     " + r.map((w) => (w.door ? "D" : w.stair ? "S" : "") + w.x.toFixed(1) + "," + (w.y || 0).toFixed(1) + "," + w.z.toFixed(1)).join("  "));
}
// ================================================================ WHOLE VISITS
{
  const g = CBZ.game, CO = { id: "republic", kind: "country", name: "Republic", approval: 60, treasury: 90000, govType: "democracy", office: { holder: "player", deputy: null } };
  let clock = 0, sid = 0; const led = {}, gone = [];
  Object.assign(CBZ, { now: 0, gov: { holds: () => ({ kind: "country", id: "republic", rec: CO, title: "President" }) }, polity: { get: (i) => (i === "republic" ? CO : null), list: (k) => (k === "country" ? [CO] : []) },
    officials: { identityOf: (i) => (led[i] ? { name: led[i].name, gender: "m" } : null), titleFor: () => "President" }, worldDay: () => 3, dayTime: () => 3 + clock / 2880, dayCycleSeconds: () => 2880, citySunHour: () => 11,
    cityWorldEnsure: () => ({ politics: g._pol || (g._pol = { scandal: 0 }) }), seedStream: (n) => { let x = 7; for (const c of String(n)) x = (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; },
    cityMintName: (r) => ["Ada", "Ben", "Cy", "Dee", "Fay", "Gus"][(r() * 6) | 0] + " " + ["Reyes", "Lind", "Moreau", "Hale", "Novak", "Varga"][(r() * 6) | 0], cityPedStash: (o) => { o._sid = "p" + ++sid; led[o._sid] = o; }, billionaires: { founders: () => [{ sid: "own", companyId: "c1" }] }, corps: { get: () => ({ name: "Harrow Steel" }) },
    citySay(a, l) { if (/, sir/.test(l) && /president_office/.test(new Error().stack)) CBZ.cityPhoneNotify({ text: l }); return true; }, cityFloorPed() {}, npcTransitionSafe: null });
  led.own = { name: "Vince Harrow" };
  const VEC = THREE.Vector3;
  CBZ.cityPostNpc = (x, z, o) => { const pos = new VEC(x, o.floorY || 0, z); const p = { pos, group: { position: pos, rotation: { y: 0 }, parent: {}, getWorldPosition: (v) => v.copy(pos) }, target: new VEC(), state: "idle", job: o.job, _occupySrc: o.src, hp: 100 }; CBZ.cityPeds.push(p); return p; };
  CBZ.cityUnpostNpc = (p) => { const i = CBZ.cityPeds.indexOf(p); if (i >= 0) CBZ.cityPeds.splice(i, 1); p.group.parent = null; gone.push(p.name); return true; };
  // the far record (city/peds.js), as hard as it can be: whoever stands without
  // an order and is not held whole is asleep at once, off the roster and out of the scene
  const asleep = [], told = [];
  CBZ.cityPersonWake = (p, on) => { if (on != null) p._recKeep = !!on; const i = asleep.indexOf(p); if (i >= 0) { asleep.splice(i, 1); p._dormant = false; p.group.parent = {}; CBZ.cityPeds.push(p); } return p; };
  CBZ.cityPersonsEach = (fn) => CBZ.cityPeds.find((p) => fn(p, false) === true) || asleep.find((p) => fn(p, true) === true) || null;
  const doze = () => { for (const p of CBZ.cityPeds.slice()) if (!p._recKeep && !p.moveOrder && !p.dead && !p._held && !p._lv && !p.inCar) { CBZ.cityPeds.splice(CBZ.cityPeds.indexOf(p), 1); asleep.push(p); p._dormant = true; p.group.parent = null; } };
  CBZ.cityPhoneNotify = (m) => { if (/, sir/.test(m.text)) told.push(m.text); };
  CBZ.custody = { holds: (p) => !!p._held }; CBZ.leave = { unseen: () => true, busy: (p) => !!p._lv, go: (p, o) => { p._lv = o; return p; }, cancel(p) { p._lv = null; } };
  const ow2 = console.warn, thrown = []; console.warn = (...a) => thrown.push(a.map((x) => (x && x.stack ? x.stack.split("\n").slice(0, 3).join(" < ") : x)).join(" "));
  load("src/city/politics.js"); load("src/city/president_staff.js"); load("src/city/president_meet.js");
  const M = CBZ.presidentMeet, d = O.deskPoint(), me = CBZ.player.pos; me.set(L.presidentialDesk.x - ov.approach.nx * 1.1, ov.floorY, L.presidentialDesk.z - ov.approach.nz * 1.1);
  let asked = null; CBZ.campaignUI = { say: (w, l, c, meta) => new Promise((r) => { asked = { w, l, c, r, meta }; }), clearDialogue() { asked = null; }, replies: () => null };
  CBZ.sayThen = (a, l, f) => f(l);
  // one tick: everybody walks his order (a stand-in for peds.js), the staff, the office, the leavers go
  const officeTick = ticks.find((t) => t.o === 38.785).fn, staffTick = ticks.find((t) => t.o === 36.25).fn;
  async function run(sec, stop) {
    for (let t = 0; t < sec; t += 0.05) {
      clock += 0.05; CBZ.now += 50;
      for (const p of CBZ.cityPeds.slice()) {
        const o = p.moveOrder; if (p._lv) { const w = p._lv; p._lv = null; w.remove(p); continue; }
        if (!o || p.dead || p._held) continue;
        const dx = o.x - p.pos.x, dz = o.z - p.pos.z, k = Math.hypot(dx, dz), st = Math.min(k, o.speed * 0.05); if (k > 1e-4) { p.pos.x += dx / k * st; p.pos.z += dz / k * st; }
        const y = CBZ.groundAt ? CBZ.groundAt(p.pos.x, p.pos.z, p.pos.y + 0.5) : p.pos.y; if (isFinite(y)) p.pos.y = y;
      }
      staffTick(0.05); officeTick(0.05); doze(); await null;
      if (stop && stop()) return t;
    }
    return null;
  }
  const phase = () => (O.guest() ? O.guest().phase : null), answers = async (id) => { const a = asked; asked = null; if (a) a.r(id); for (let i = 0; i < 6; i++) await null; };
  const call = async (id) => { const m = M.memory(); m.who = {}; m.trap.length = 0; m.who[id] = { like: 40, fear: 0, owes: 0, wrong: null, wrongDay: -99, word: null, asked: -99, no: 0 }; const a = M.ask(id), v = M.expected(id); if (v) { v.t = CBZ.dayTime(); v.sub = null; } return a; };
  await run(3);
  const VPS = CBZ.presidentStaff; ok(VPS.vpHere() && VPS.audit().vpAt === "office", "the Vice President is in his office");
  await call("vp"); let t = await run(60, () => phase() === "in:talk"); ok(t != null, "sent for, he is at your desk in " + (t || 0).toFixed(0) + " s");
  await answers("favour"); await answers("f:truth"); await answers("bye"); t = await run(60, () => VPS.audit().vpAt === "office" && !M.expected("vp")); ok(t != null, "and back in his office");
  await call("biz:c1"); t = await run(220, () => phase() === "in:talk"); ok(t != null, "an owner walks from the road to your desk in " + (t || 0).toFixed(0) + " s");
  await answers("lean"); await answers("l:threat"); await answers("bye"); t = await run(10, () => !M.expected("biz:c1")); ok(t != null && M.memory("biz:c1").wrong === "threat", "threatened, he remembers it"); await run(6);
  for (const [how, does, word] of [["detained", (p) => { p._held = true; }, "arrested"], ["died", (p) => { p.dead = true; }, "killed"]]) for (const where of ["check", "walk"]) {
    told.length = 0; await call("biz:c1"); await run(120, () => phase() === where); await run(2); const p = O.guest() && O.guest().ped; if (!p) { ok(false, "at \"" + where + "\" the visitor is gone after two seconds: " + O.audit().turnedBack); await run(200, () => !M.expected("biz:c1") && !O.guest()); continue; } does(p); t = await run(5, () => !M.expected("biz:c1"));
    const T = M.memory().trap; ok(t != null && T.length === 1 && T[0].how === how, word + " at \"" + where + "\": filed as " + (T[0] ? T[0].how : "nothing"));
    ok(told.length === 1 && told[0].includes(word === "arrested" ? "taken away" : "killed"), "  and you are told: " + told.join(" | ")); CBZ.cityUnpostNpc(p); await run(3);
  }
  await call("biz:c1"); await run(220, () => phase() === "in:talk"); { const p = O.guest() ? O.guest().ped : {}; p._held = true; await run(2); ok(M.memory().trap.length === 1 && !M.expected("biz:c1") && !O.guest(), "taken away in front of your desk: filed, and the room is free"); await run(4);
    const a = M.answerFor("biz:c1"); ok(a.verdict === "no" && a.why === "held", "ring him in his cell: " + a.line); CBZ.cityUnpostNpc(p); }
  await call("biz:c1"); await run(220, () => phase() === "in:talk"); const back = me.clone(); me.set(me.x, 0.1, me.z + 60); t = await run(12, () => !M.expected("biz:c1")); ok(t != null && t > 4 && M.memory("biz:c1").wrong === "waited", "you walk out on him: he goes after " + (t || 0).toFixed(0) + " s and minds"); await run(4);
  await call("biz:c1"); t = await run(400, () => !M.expected("biz:c1")); ok(t != null && M.memory("biz:c1").wrong === "waited" && M.memory().trap.length === 0, "you never come: he waits, then leaves after " + (t || 0).toFixed(0) + " s"); me.copy(back); await run(4);
  // killed at the check, and the man who takes over his company the same instant
  { told.length = 0; await call("biz:c1"); await run(120, () => phase() === "check"); const p = O.guest().ped; p.npcWanted = 2; p.npcHeat = 80; await run(0.2); ok(!p.npcWanted && !p.npcHeat, "booked by the street on his way to you: to your guards he is nobody's wanted man");
    const was = led.own.name; p.dead = true; led.own.name = "Somebody Else"; await run(2); ok(told.length === 1 && told[0].includes(was) && told[0].includes("killed"), "killed, and another holds his office at once: you are told of him, by name: " + told.join()); led.own.name = was; CBZ.cityUnpostNpc(p); await run(3); }
  // turned back, and why
  for (const [mk, un, say] of [[(p) => { p.state = "flee"; p._scared = true; }, null, "frightened"], [() => { CBZ.presStorm = { active: () => true }; }, () => { CBZ.presStorm = null; }, "shut"]]) {
    told.length = 0; await call("biz:c1"); await run(120, () => phase() === "check"); const p = O.guest() ? O.guest().ped : {}; mk(p);
    t = await run(9, () => { if (p._scared) p.state = "flee"; return !M.expected("biz:c1"); }); p._scared = false; if (un) un();
    ok(t != null && told.length === 1 && told[0].includes(say) && told[0].includes("at the gate"), "turned back at the gate, and you are told why: " + told.join(" | ")); await run(6);
  }
  // THE SIEGE (seen in the real page on a phone, 2026-12-22: she was in the outer
  // office, an aide was talking, armed men came near the gate, and she was sent home)
  { const safe0 = CBZ.protection, at = (id) => { told.length = 0; return call(id); }; let evac = false, held = false;
    CBZ.protection = Object.assign({}, safe0 || {}, { posture: () => (evac ? "evac" : "normal"), gateDefenseCount: () => ({ overrun: held }) });
    await at("biz:c1"); await run(200, () => phase() === "walk"); CBZ.presBookOpen = true; t = await run(200, () => phase() === "wait"); const g = O.guest(), p = g && g.ped;
    evac = held = true; await run(400); ok(t != null && O.guest() && O.guest().ped === p && phase() === "wait" && !told.length, "in the outer office, you busy for 400 s, the gate overrun and the detail on evac: he waits (" + phase() + ")" + told.join());
    CBZ.presBookOpen = false; let far = null; t = await run(60, () => { if (phase() === "in:talk" && far == null) far = Math.hypot(p.pos.x - me.x, p.pos.z - me.z); return phase() === "in:talk"; }); ok(t != null && far < 4.7, "you are free: he comes in, and says nothing before he stands at your desk (" + (far || 0).toFixed(1) + " m from you)");
    await answers("bye"); await run(20, () => !M.expected("biz:c1"));
    const no = M.answerFor("biz:c1"); ok(no.verdict === "no" && no.why === "danger", "ring somebody in town meanwhile: " + no.line);
    evac = held = false; await run(1); await at("biz:c1"); evac = true; t = await run(60, () => !M.expected("biz:c1")); ok(t != null && t < 40 && told.length === 1 && /shut/.test(told[0]), "due while the grounds are shut: told after " + (t || 0).toFixed(0) + " s: " + told.join());
    evac = false; await run(4); await at("biz:c1"); t = await run(220, () => phase() === "in:talk"); ok(t != null, "when it is over the next one comes as if nothing had happened"); await answers("bye"); await run(20, () => !M.expected("biz:c1"));
    await at("biz:c1"); CBZ.presBookOpen = true; await run(260, () => phase() === "wait"); await run(3); const q = O.guest().ped, thug = { pos: q.pos.clone(), group: { position: q.pos.clone(), rotation: { y: 0 }, parent: {} }, target: new VEC(), state: "fight", armed: true, _stormer: true, _recKeep: true, hp: 100, name: "x" }; thug.pos.x += 5;
    thug.pos.y -= 4; CBZ.cityPeds.push(thug); await run(5); ok(phase() === "wait", "an armed man a floor below: he waits"); thug.pos.y += 4; t = await run(5, () => !M.expected("biz:c1")); ok(t != null && /armed men/.test(told.join()), "an armed man five metres from him: he goes, and you are told: " + told.join());
    CBZ.cityPeds.splice(CBZ.cityPeds.indexOf(thug), 1); CBZ.presBookOpen = false; CBZ.protection = safe0; await run(6); }
  // YOU ARE NOT AT YOUR DESK (seen in the page: 105 s without a word, four steps away)
  { const home = me.clone(), spots = []; for (let x = -7; x <= 7; x += 0.7) for (let z = -7; z <= 7; z += 0.7) { me.set(home.x + x, home.y, home.z + z); if (O.audit().inOffice && O.standableAt(me.x, me.z, ov.floorY, 0.5) && Math.hypot(x, z) > 5.5) spots.push(me.clone()); }
    const far = [spots[0], spots[spots.length >> 1], spots[spots.length - 1]]; me.copy(home); let came = 0, talkAt = [];
    for (const q of far) { told.length = 0; await call("biz:c1"); me.copy(home); await run(220, () => phase() === "in:enter"); me.copy(q); t = await run(40, () => phase() === "in:talk"); if (t != null) { came++; const p = O.guest().ped; talkAt.push(Math.hypot(p.pos.x - me.x, p.pos.z - me.z).toFixed(1) + " m in " + t.toFixed(0) + " s"); } await answers("bye"); await run(25, () => !M.expected("biz:c1") && !O.guest()); await run(4); }
    ok(spots.length > 2 && came === 3, "you stand in three far corners of the room: he comes up to you and speaks: " + talkAt.join(", ")); me.copy(home); }
  // SHOTS WHILE HE IS WITH YOU, AND ON THE LAWN
  { told.length = 0; await call("biz:c1"); await run(220, () => phase() === "in:talk"); let p = O.guest().ped; for (let k = 0; k < 6; k++) { p.state = "flee"; p.path = [{ x: 0, z: 0 }]; await run(1); }
    ok(phase() === "in:talk" && !!M.expected("biz:c1") && p.state !== "flee" && !!asked, "shots at the gate for six seconds while he talks to you: he ducks, he stays, your answers are still up"); await answers("lean"); await answers("l:threat"); ok(M.memory("biz:c1").wrong === "threat", "and the talk goes on");
    const thug = { pos: p.pos.clone(), group: { position: p.pos.clone(), rotation: { y: 0 }, parent: {} }, target: new VEC(), state: "fight", armed: true, _stormer: true, _recKeep: true, hp: 100, name: "x" }; thug.pos.x += 3; CBZ.cityPeds.push(thug); t = await run(3, () => !M.expected("biz:c1")); ok(t != null, "a man with a gun comes into the room: then he runs"); CBZ.cityPeds.splice(CBZ.cityPeds.indexOf(thug), 1); await run(8);
    const safe0 = CBZ.protection; let evac = false; CBZ.protection = Object.assign({}, safe0 || {}, { posture: () => (evac ? "evac" : "normal"), gateDefenseCount: () => ({ overrun: evac }) });
    told.length = 0; await call("biz:c1"); await run(200, () => phase() === "walk"); await run(4); evac = true; p = O.guest() && O.guest().ped; if (p) p.state = "flee"; t = await run(200, () => phase() === "in:talk"); ok(t != null && !told.length, "the attack comes while he is on the lawn: he runs for the house and reaches you " + (t || 0).toFixed(0) + " s later" + told.join()); evac = false; await answers("bye"); await run(20, () => !M.expected("biz:c1")); CBZ.protection = safe0; await run(6); }
  // his body is taken from under us: once he starts again, twice you are told
  { told.length = 0; await call("biz:c1"); for (let k = 0; k < 2; k++) { await run(120, () => phase() === "check"); const g = O.guest(); if (!g) break; CBZ.cityUnpostNpc(g.ped); await run(1); if (k === 0) ok(!!M.expected("biz:c1") && !told.length, "his body lost once: he is still expected"); }
    ok(!M.expected("biz:c1") && told.length === 1, "lost twice: you are told: " + told.join(" | ")); await run(4); }
  const spokenAll = [], say0_ = CBZ.citySay; CBZ.citySay = (p, l) => { spokenAll.push(l); return say0_ ? say0_(p, l) : true; }; const said_ = () => spokenAll.slice();
  // YOU ORDER YOUR GUEST KILLED (city/hunted.js runs him; a stand-in here): two owners, one at your desk, one on the lawn
  for (const where of ["in:talk", "walk"]) { told.length = 0; await call("biz:c1"); await run(220, () => phase() === where); const p = O.guest() && O.guest().ped, said0 = said_(); let on = true; const H0 = CBZ.hunted; CBZ.hunted = { drives: (q) => on && q === p, state: () => ({ knows: true }) };
    await run(3); const T = M.memory().trap; ok(!!p && !M.expected("biz:c1") && !O.guest() && !p._lv && T.length === 1 && T[0].how === "hunted", (where === "walk" ? "on the lawn" : "at your desk") + ", and you have him hunted: the visit is over, nobody shows him out, and it is remembered"); ok(!said_().slice(said0.length).some((l) => /show myself out/.test(l)), "  he does not say goodbye"); ok(M.answerFor("biz:c1").verdict === "no", "  he will not come again: " + M.answerFor("biz:c1").line); on = false; CBZ.hunted = H0; CBZ.cityUnpostNpc(p); await run(3); }
  // THE ONE WHO SPEAKS FOR THE CROWD (city/president_public.js has the crowd: a stand-in here)
  { const st = CBZ.presidentPublic, G = O._gateway(), at = { x: G.stand.x - 9, z: G.stand.z + 7 }, safe0 = CBZ.protection; let lead = { name: "Nora Vance", gender: "f", what: "the curfew", ask: "Lift the curfew. That's all of it.", give: "Lift the curfew", mood: "angry", souls: 60 }, can = true, heard = [], gave = 0, cars = 0, took = [], bodyOf = null, crowdThere = true, giveOk = true;
    const mk = () => { const p = CBZ.cityPostNpc(at.x, at.z, { job: "activist", src: "crowd" }); p.name = lead.name; p.gender = "f"; p._recKeep = true; return (bodyOf = p); };
    CBZ.presidentPublic = Object.assign({}, st || {}, { crowdLeader: () => lead, crowdLeaderBody: () => (can ? bodyOf && !bodyOf.dead && bodyOf.group.parent ? bodyOf : mk() : null), crowdGive: () => { gave++; return giveOk ? { ok: true, line: "Then we go home." } : { ok: false, line: "He's dead. You can't give him back." }; }, crowdLeaderTold: (h) => heard.push(h), crowdLeaderBack: (p) => { took.push({ p, badge: !!p._presGuest, lv: !!p._lv, x: p.pos.x, z: p.pos.z }); return crowdThere; } });
    const K0 = CBZ.motorcade; CBZ.motorcade = { kit: { spawnCar: () => { cars++; return null; }, carLive: () => false, removeCar() {} } };
    const fresh = () => { const m = M.memory(); m.who = {}; m.trap.length = 0; heard.length = 0; took.length = 0; told.length = 0; gave = 0; v_ = null; }, ringIt = () => { const a = M.ask("crowd"); v_ = M.expected("crowd"); if (v_) v_.t = 0; return a; }; let v_ = null;
    fresh(); ok(M.people()[0].id === "crowd" && M.people()[0].name === "Nora Vance", "she is the first one you can send for: " + M.people()[0].title); ok(M.menu({ id: "crowd" }).map((c) => c.label).join() === "Hear her out,Lift the curfew,Lean on her", "what you can say: " + M.menu({ id: "crowd" }).map((c) => c.label).join(", "));
    CBZ.protection = Object.assign({}, safe0 || {}, { posture: () => "normal", gateDefenseCount: () => ({ overrun: true }) });          // the gate is shut and overrun: it is her crowd
    let a = ringIt(); ok(a.verdict === "now", "the gate shut and the noise are no reason to her: " + a.line); const own = mk(); t = await run(200, () => phase() === "in:talk");
    ok(t != null && O.guest().ped === own && cars === 0, "she steps out of the crowd in her own body and is at your desk in " + (t || 0).toFixed(0) + " s, no car"); CBZ.protection = safe0;
    ok(asked && /60 of us/.test(asked.l), "she says: " + (asked && asked.l)); await answers("cr:hear"); ok(/Lift the curfew/.test(asked && asked.l) && heard.join() === "heard" && asked.c.map((c) => c.label).join() === "Lift the curfew,Lean on her,End talk", "heard out: " + (asked && asked.l) + " Then: " + (asked && asked.c.map((c) => c.label).join(", ")));
    await answers("cr:give"); t = await run(200, () => took.length > 0); ok(gave === 1 && took.length === 1 && took[0].p === own && !took[0].badge && !took[0].lv && Math.hypot(took[0].x - G.stand.x, took[0].z - G.stand.z) < 1.5, "you give it: she walks back out of the arch and the crowd has her again after " + (t || 0).toFixed(0) + " s"); ok(heard.join() === "heard" && !M.expected("crowd") && CBZ.cityPeds.concat(asleep).filter((q) => q === own).length === 1 && !gone.includes("Nora Vance"), "once told, not twice, and her body is still in the world"); await run(3);
    fresh(); ringIt(); await run(200, () => phase() === "in:talk"); await answers("cr:hear"); await answers("bye"); await run(200, () => took.length > 0); ok(took.length === 1 && heard.join() === "heard", "heard, and nothing given: the crowd knows you listened"); await run(3);
    fresh(); ringIt(); await run(200, () => phase() === "in:talk"); giveOk = false; await answers("cr:give"); ok(phase() === "in:talk" && /give him back/.test(asked && asked.l), "what cannot be undone: " + (asked && asked.l) + " She stays"); giveOk = true; await answers("lean"); await answers("l:threat"); ok(heard.join() === "threat", "threatened: that is what they hear"); await answers("bye"); await run(200, () => took.length > 0); ok(heard.join() === "threat" && M.answerFor("crowd").line === "Come out here and say it to all of us.", "and she will not come again: " + M.answerFor("crowd").line); await run(3);
    fresh(); ringIt(); await run(200, () => phase() === "in:talk"); me.set(back.x, 0.1, back.z + 60); await run(200, () => took.length > 0); me.copy(back); ok(heard.join() === "refused" && took.length === 1, "you walk out on her: they hear that you refused"); await run(3);
    lead = Object.assign({}, lead, { name: "Ruth Amin", mood: "furious" }); if (bodyOf) CBZ.cityUnpostNpc(bodyOf); fresh(); a = ringIt(); ok(a.verdict === "price" && a.price.label === "Promise safety", "furious: " + a.line); a = M.pay("crowd"); v_ = M.expected("crowd"); if (v_) v_.t = 0; t = await run(200, () => phase() === "in:talk"); ok(t != null, "your word brings her in");
    { const p = O.guest().ped; p._held = true; await run(3); const T = M.memory().trap; ok(T.length === 1 && T[0].how === "detained" && T[0].w > 1.2 && !heard.length, "taken away after your word: remembered, and the crowd's own file hears it off the bus, not from us"); CBZ.cityUnpostNpc(p); await run(3); a = M.answerFor("crowd"); ok(a.verdict === "no", "the next word is worth nothing: " + a.line); }
    lead = Object.assign({}, lead, { name: "Ida Cole", mood: "loud" }); { const T = M.memory().trap.length; a = M.answerFor("crowd"); ok(T === 1 && a.verdict === "price", "the next crowd's speaker holds nothing against you, but knows what happened to the last: " + a.line); }
    fresh(); can = false; ringIt(); t = await run(60, () => !M.expected("crowd")); ok(t != null && t > 15 && t < 40 && told.length === 1 && /gone home/.test(told[0]), "nobody steps out of it: after " + (t || 0).toFixed(0) + " s you are told: " + told.join()); can = true;
    fresh(); ringIt(); await run(200, () => phase() === "in:talk"); lead = null; crowdThere = false; ok(M.people()[0].id !== "crowd" && phase() === "in:talk", "the crowd goes home while she is with you: the talk goes on"); await answers("bye"); const b4 = gone.length; await run(200, () => gone.length > b4); ok(took.length === 1 && gone[gone.length - 1] === "Ida Cole", "with nobody to go back to she leaves like any visitor");
    CBZ.presidentPublic = st; CBZ.motorcade = K0; await run(4); }
  // INTELLIGENCE RINGS, AND WHAT YOUR ANSWER DOES (the page run pressed before the
  // answers were up, and nothing was stopped: guarded stayed false)
  // (the speech system's own test for narration, which drops a line: it must not take ours for it)
  const SRC = fs.readFileSync(ROOT + "/src/systems/speech.js", "utf8"), cutf = (n) => { const i = SRC.indexOf("  function " + n + "("); return SRC.slice(i, SRC.indexOf("\n  }\n", i) + 4); }, SPEECH = new Function(cutf("nameOf") + cutf("isNarration") + "return isNarration;")(), heard = []; CBZ.speech = { say: (by, l) => { heard.push({ w: by, l }); asked = { w: by, l, c: [], r() {} }; return true; } };
  { const Z = CBZ.presidency, S = Z._state(), O_ = O, ev = []; for (const k of ["plot", "attack-armed"]) Z.on(k, (e) => ev.push(k + ":" + (e.phase || (e.gate ? "gate" : "market")))); const M_ = O_._M; M_.phoneQ.length = 0; M_.folders.length = 0; M_.aideQ.length = 0; M_.lastCallEnd = -1e9;
    S.roster.length = 0; S.roster.push({ sid: "c1", name: "A", rank: "bomber" }); S.rosterSeeded = true;
    const ring = async () => { M_.lastCallEnd = -1e9; const at = await run(90, () => O_.ringing()); if (at == null) return null; O_._answer(); await run(0.2); return asked; };
    const warn = (due) => { S.plot = { made: due - 2, due, gate: true, cause: "war", who: "Kesh", guarded: false, answer: null, again: false }; Z.emit("plot", { phase: "warned", gate: true, cause: "war", who: "Kesh", due }); };
    warn(50); let q = await ring(); ok(q && /planning something at the house/.test(q.l) && q.c.map((c) => c.label).join() === "Stop them,Wait", "the phone rings: " + (q && q.l));
    { const w = O_._room.phone.getWorldPosition(new VEC()), v = q.w; ok(O_.audit().line === "speaker" && v && v.pos && v.pos.distanceTo(w) < 0.01 && !(q.meta && q.meta.phone) && q.l.startsWith("This is " + v.name + ". ") && !SPEECH(v, q.l), "from across the room it is on the speaker: the words come from the telephone on the desk, and he says who he is: \"" + q.l.slice(0, 48) + "\""); } await answers("yes"); await run(6); ok(Z.plot() && Z.plot().guarded && Z.plot().answer === "stop", "\"Stop them\": the roads are watched");
    // on its day: caught, on most days; look for one of each
    let caught = null, slipped = null; for (let d = 50; d < 90 && (caught == null || slipped == null); d++) { S.plot = { made: d - 2, due: d, gate: true, cause: "war", who: "Kesh", guarded: true, answer: "stop", again: false }; ev.length = 0; Z._att.armed = null; Z._tickCellDay(d); if (ev[0] === "plot:stopped" && caught == null) caught = d; else if (ev[0] === "attack-armed:gate" && slipped == null) slipped = d; if (ev[0] === "plot:stopped" && caught === d) { q = await ring(); ok(q && /We got them, sir/.test(q.l) && !Z._att.armed, "on its day they are caught, no attack comes, and he rings as he said: " + (q && q.l)); await run(8); } }
    ok(caught != null && slipped != null, "mostly caught, now and then one gets through (day " + slipped + ")");
    Z._att.armed = null; S.plot = null; warn(200); M_.phoneQ.length = 0; Z._tickCellDay(199); q = await ring(); ok(q && /never heard back from you/.test(q.l), "you let it ring: he asks once more the day before: " + (q && q.l)); await answers("no"); await run(6); ok(Z.plot() && Z.plot().answer === "wait" && !Z.plot().guarded, "\"Wait\": nobody watches the roads"); ev.length = 0; Z._tickCellDay(200); ok(ev.includes("attack-armed:gate") && !!Z._att.armed, "and on its day they come"); Z._att.armed = null; await run(4); }
  // the table
  me.set((rr.rect.minX + rr.rect.maxX) / 2, rr.floorY, (rr.rect.minZ + rr.rect.maxZ) / 2 + 2.4); const inR = rr.inRoom(me.x, me.z); t = await run(200, () => VPS.audit().vpAt === "table"); const v = VPS.vpHere();
  ok(inR && t != null && rr.inRoom(v.pos.x, v.pos.z), "you go to the Situation Room: he takes his place at the table after " + (t || 0).toFixed(0) + " s"); me.copy(back); t = await run(200, () => VPS.audit().vpAt === "office"); ok(t != null, "you go back up, and so does he");
  // you go a long way off: he is not lost and not made a second time
  { const him = VPS.vpHere(); const all = () => CBZ.cityPeds.concat(asleep).filter((p) => p._presStaff === "vp").length; let most = 0;
    for (const m of [100, 180, 400]) { me.set(back.x + m, 0, back.z); await run(12, () => { most = Math.max(most, all()); return false; }); } me.copy(back); await run(30, () => { most = Math.max(most, all()); return VPS.audit().vpAt === "office" && all() === 1; });
    ok(him && most === 1 && all() === 1 && !VPS.vpHere()._dormant, "you go 100, 180 and 400 m off and come back: never two of him, and he is in his office"); }
  // A MAN IS HUNTED THROUGH THE HOUSE (city/manhunt.js), and nobody can see him: by doors and stairs to where he is said to be
  { load("src/city/manhunt.js"); const H = CBZ.manhunt, hTick = ticks.find((q) => q.o === 36.38).fn, clf = CBZ.clearLineOfFire; CBZ.clearLineOfFire = () => false;
    const G = O._gateway(), oval = { x: back.x, y: ov.floorY, z: back.z }, sit = { x: (rr.rect.minX + rr.rect.maxX) / 2, y: rr.floorY, z: (rr.rect.minZ + rr.rect.maxZ) / 2 + 2.4 };
    const hunt = async (from, at, sec) => { const a = CBZ.cityPostNpc(from.x, from.z, { job: "secret service", floorY: from.y }), t_ = { pos: new VEC(at.x, at.y, at.z), group: { position: new VEC(at.x, at.y, at.z), rotation: { y: 0 }, parent: {} }, name: "Marked", speed: 0, dead: false }; a._recKeep = true; a.controlled = false; const h = H.open(t_); H.tell(t_, at.x, at.z, "told", null, at.y); let best = 99, state = "", when = null, wild = 0, py = a.pos.y;
      const s0 = clock; await run(sec, () => { hTick(0.05); state = H.drive(h, a, 0.05, 4.8); const d = Math.hypot(a.pos.x - at.x, a.pos.z - at.z) + Math.abs(a.pos.y - at.y) * 3; if (Math.abs(a.pos.y - py) > 0.7) wild++; py = a.pos.y; if (d < best) best = d; if (best < 2.8 && when == null) when = clock - s0; return state === "lost" || when != null && clock - s0 > when + 25; });
      const r = { best, when, state, wild, ctl: a.controlled, places: h.net.spots ? h.net.spots.length : 0 }; H.end(t_); r.ctlAfter = a.controlled; r.walking = O.walkBusy(a); CBZ.cityUnpostNpc(a); return r; };
    let r = await hunt({ x: G.inn.x, y: 0, z: G.inn.z - 6 }, oval, 150); ok(r.when != null, "from the lawn to the Oval Office: he stands there after " + (r.when || 0).toFixed(0) + " s (nearest " + r.best.toFixed(1) + ")"); ok(r.wild === 0, "every step on a floor or a stair (" + r.wild + " jumps)");
    r = await hunt(oval, sit, 150); ok(r.when != null, "from the Oval Office to the Situation Room: " + (r.when || 0).toFixed(0) + " s (nearest " + r.best.toFixed(1) + ")"); ok(!r.walking && !r.ctlAfter, "called off, his legs are his own again");
    CBZ.clearLineOfFire = clf; }
  console.warn = ow2; ok(!thrown.length, "nothing threw", thrown);
}
console.log("PRES-ROUTES: " + (fails ? "FAIL" : "OK") + " " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);

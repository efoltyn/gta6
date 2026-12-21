#!/usr/bin/env node
/* tools/frontier-pilot-check.mjs — the Pilot story runs in Frontier.

   Plain Node, no browser. Each part takes the REAL code out of its source
   file and runs it against stubs.

   1. THE AIR START (src/frontier/world.js CBZ.CITY.airStart): over land, nose
      toward Juniper, and nothing on the first stretch of the road is high
      enough to meet a helicopter at its opening 420 m or a jet at 1,750 m.
   2. THE TITLE (src/frontier/life.js): the picker shows The Settler (the exec
      card, relabelled) and The Pilot, hides every other story, and leaves the
      story label and the aircraft list to systems/state.js.
   3. EVERY GANG CITY AIRFRAME HAS A SOURCE IN FRONTIER: each name in
      state.js FALLBACK_PLANES either stands at Fort Brandt (the names are the
      unit manifest's, or strategic.js's "B-2 SPIRIT") or the catalog builds it
      (city/origins.js airBuildSpec -> a unit id city/unitmodels.js builds, or
      a city/airframes.js type).
   4. THE LAUNCH (city/origins.js tryAirborne, the real function): Frontier
      builds an airliner/business jet at the air start at once and flies it
      from there; a military pick waits for Fort Brandt (asked with
      {airOnly:true}) and then flies from the air start; with no base on the
      map the unit is built instead. Gang City is unchanged: no build, the
      launch is over the stand, nose toward downtown.
   5. city/playeraircraft.js cityAirborneStart moves the craft to {x, z} and
      measures ground clearance there; without them it stays over its stand.
   6. city/mode.js resolveBootStreamOrigin boots a Frontier pilot at the air
      start and leaves Gang City's picks where they were.
   7. city/origins.js applyOriginCore: in Frontier a Pilot pick runs the
      composed Pilot opening (switching a Settler save to the Pilot character
      first); the Settler keeps Frontier's Juniper start.

   node tools/frontier-pilot-check.mjs   (V=1 prints every pass) */
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let passes = 0, fails = 0;
function ok(c, m) { if (c) { passes++; if (process.env.V) console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const src = (rel) => readFileSync(path.join(ROOT, rel), "utf8");
// a `function name(` inside the file's IIFE, through its closing brace at the same indent
function fnOf(text, name) {
  const at = text.indexOf("function " + name + "(");
  if (at < 0) throw new Error(name + " not found");
  const lineStart = text.lastIndexOf("\n", at) + 1;
  const indent = text.slice(lineStart, at);
  const end = text.indexOf("\n" + indent + "}\n", at);
  if (end < 0) throw new Error(name + ": no closing brace");
  return text.slice(at, end + indent.length + 2);
}
// `CBZ.name = function (...) {` through its `};` at the same indent
function assignedFn(text, name) {
  const at = text.indexOf("CBZ." + name + " = function");
  if (at < 0) throw new Error(name + " not found");
  const lineStart = text.lastIndexOf("\n", at) + 1;
  const indent = text.slice(lineStart, at);
  const end = text.indexOf("\n" + indent + "};\n", at);
  if (end < 0) throw new Error(name + ": no closing brace");
  return text.slice(at, end + indent.length + 3);
}
const ctx = { console, Math, JSON, Object, Array, Number, String, Map, Set, Error, URLSearchParams, location: { search: "?mode=city&frontier=1" } };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
const run = (code, file) => vm.runInContext(code, ctx, { filename: file });

const ORIGINS_SRC = src("src/city/origins.js");
const FALLBACK = JSON.parse(/const FALLBACK_PLANES = (\[[^\]]*\]);/.exec(src("src/systems/state.js"))[1]);
const MODEL_UNIT = {};
for (const m of /const MODEL_UNIT = \{([\s\S]*?)\};/.exec(src("src/city/unitmodels.js"))[1].matchAll(/(\w+): "(\w+)"/g)) MODEL_UNIT[m[1]] = m[2];
const MANIFEST = {};
for (const m of src("src/units/manifest.js").matchAll(/(\w+): V\("([^"]+)"/g)) MANIFEST[m[1]] = m[2];
const CIVIL_TYPES = new Set([...src("src/city/airframes.js").matchAll(/TYPES\.(\w+) = function/g)].map((m) => m[1]).concat(["heli", "vip"]));
const isMil = (n) => /b-?2|spirit|f-?35|b-?52|ah-?64|uh-?60|a400|apache|black\s*hawk/i.test(n);
const isHeli = (n) => /apache|black hawk|heli/i.test(n);

// ---- 1. the air start -------------------------------------------------------
ctx.CBZ = { FRONTIER: true, CITY: {}, CONFIG: {} };
run(src("src/frontier/world.js"), "world.js");
const F = ctx.CBZ.frontier, AS = ctx.CBZ.CITY.airStart;
{
  ok(AS && Number.isFinite(AS.x) && Number.isFinite(AS.z) && Number.isFinite(AS.heading), "world.js declares CBZ.CITY.airStart {x, z, heading}");
  ok(F.coast(AS.x, AS.z) > 200, "the air start is over land, not the sea (coast " + Math.round(F.coast(AS.x, AS.z)) + " m)");
  const [, jx, jz] = F.places[0];
  const fx = Math.sin(AS.heading), fz = Math.cos(AS.heading), d = Math.hypot(jx - AS.x, jz - AS.z);
  ok((fx * (jx - AS.x) + fz * (jz - AS.z)) / d > 0.99, "the nose points at Juniper (" + Math.round(d) + " m ahead)");
  // a helicopter opens at 420 m and 22 m/s: two minutes up the road; a jet at 1,750 m
  let heli = 0, any = 0;
  for (let s = 0; s <= 22 * 120; s += 20) for (let w = -80; w <= 80; w += 20)
    heli = Math.max(heli, F.height(AS.x + fx * s - fz * w, AS.z + fz * s + fx * w));
  for (let x = -6000; x <= 7000; x += 50) for (let z = -4800; z <= 3600; z += 50) any = Math.max(any, F.height(x, z));
  ok(heli < 420 - 150, "the road a helicopter flies for two minutes stays under 270 m (highest " + Math.round(heli) + " m)");
  ok(any < 1750 - 600, "no ground on the survey comes within 600 m of the jet's 1,750 m (highest " + Math.round(any) + " m)");
}

// ---- 2. the title -------------------------------------------------------------
{
  const html = src("index.html");
  const picker = html.slice(html.indexOf('id="originSelect"'), html.indexOf("</div>", html.indexOf('id="originSelect"')));
  const el = (cls, id, extra) => Object.assign({ cls: cls || [], id: id || null, hidden: false, textContent: "", innerHTML: "",
    style: { setProperty(k, v, p) { if (k === "display" && v === "none") this.owner.hidden = true; } } }, extra || {});
  const all = [];
  const add = (e) => { e.style.owner = e; all.push(e); return e; };
  add(el(["origin-label"])); add(el(["origin-select"], "originSelect"));
  const buttons = [...picker.matchAll(/data-origin="(\w+)"><b>([^<]*)<\/b>/g)].map((m) => {
    const b = { textContent: m[2] };
    return add(el(["origin-btn"], null, { dataset: { origin: m[1] }, inSelect: true, b, querySelector: (s) => (s === "b" ? b : null) }));
  });
  add(el(["origin-plane-wrap"], "originPlaneWrap")); add(el(["origin-label", "origin-sublabel"])); add(el(["origin-plane-wrap"], "originBoatWrap"));
  const match = (e, sel) => {
    const parts = sel.trim().split(/\s+/), last = parts[parts.length - 1];
    if (parts.length > 1 && parts[0] === "#originSelect" && !e.inSelect) return false;
    return last[0] === "#" ? e.id === last.slice(1) : e.cls.includes(last.slice(1));
  };
  const texts = { ".hub-kicker": el(), ".logo": el(), ".sub": el() };
  const title = {
    querySelector: (s) => texts[s] || all.find((e) => match(e, s)) || null,
    querySelectorAll: (s) => all.filter((e) => s.split(",").some((one) => match(e, one))),
  };
  const document = { querySelector: (s) => (s === "#title .mode-city-only" ? title : null) };
  ctx.document = document;
  run(src("src/frontier/life.js"), "life.js");
  const shown = buttons.filter((b) => !b.hidden).map((b) => b.dataset.origin);
  ok(buttons.length >= 10, "(index.html's picker parsed: " + buttons.length + " stories)");
  ok(JSON.stringify(shown) === JSON.stringify(["exec", "pilot"]), "Frontier shows exactly the Juniper start and the Pilot (" + shown.join(", ") + ")");
  ok(buttons.find((b) => b.dataset.origin === "exec").b.textContent === "The Settler", "the exec card reads The Settler");
  ok(buttons.find((b) => b.dataset.origin === "pilot").b.textContent === "The Pilot", "the Pilot card keeps its name");
  ok(!all.find((e) => e.id === "originSelect").hidden && !all.filter((e) => e.cls.includes("origin-label")).some((e) => e.hidden),
    "the story label, the aircraft label and the picker itself stay visible");
  ok(!all.find((e) => e.id === "originPlaneWrap").hidden, "the aircraft list is not forced hidden (state.js shows it for the Pilot)");
  ok(texts[".logo"].innerHTML.indexOf("FRONT") === 0, "(the rest of the Frontier title still applies)");
  delete ctx.document;
}

// ---- 3. every Gang City airframe has a source in Frontier --------------------
const milModels = {};
for (const k in MODEL_UNIT) milModels[k] = function () { return null; };
Object.defineProperty(milModels, "unitOf", { enumerable: false, value: (k) => MODEL_UNIT[k] || null });
Object.defineProperty(milModels, "has", { enumerable: false, value: () => false });
Object.defineProperty(milModels, "load", { enumerable: false, value: () => ({ then() {} }) });
const AIR_FNS = ["airStart", "normAirName", "isMilitaryAirPick", "mapParksAirPick", "airBuildSpec", "buildAirPick", "findAvailableAirRec", "ensureAirPickLoaded", "tryAirborne"];
const FLEET_SEC = +/const PENDING_FLEET_SEC = (\d+)/.exec(ORIGINS_SRC)[1];
const makeAir = run("(function (CBZ, arena, startVerb) { const PENDING_AIR_SEC = 6; const PENDING_FLEET_SEC = " + FLEET_SEC + "; let pendingAir = null;\n" +
  AIR_FNS.map((n) => fnOf(ORIGINS_SRC, n)).join("\n") +
  "\nreturn { arm: function (comp) { pendingAir = { comp: comp, t: 0 }; }, age: function (t) { pendingAir.t = t; }, pending: function () { return pendingAir; }," +
  " tryAirborne: tryAirborne, airBuildSpec: airBuildSpec, mapParksAirPick: mapParksAirPick }; })", "origins.js:air");
const SPAWN = { x: 0, z: -700 };
function world(o) {
  const log = { spawns: [], starts: [], ensure: [], stream: [], b2: 0, verbs: 0 };
  const recs = [];
  const CBZ = {
    CITY: o.airStart ? { airStart: o.airStart } : {},
    _militaryBase: o.base ? { minX: -3400, maxX: -2920, minZ: -2600, maxZ: -2100 } : undefined,
    cityMilitaryVehicles: recs, milModels,
    cityOriginPlane: () => o.want,
    SLICES: { "fort-brandt": { x: -3160, z: -2350 } },
    streamEnsurePoint: (x, z) => { log.stream.push([x, z]); return 0; },
    fortBrandtFleet: { ensure: (q) => { log.ensure.push(q || null); } },
    strategicEnsureB2: () => { log.b2++; return false; },
    cityAirborneStart: (rec, q) => { log.starts.push({ rec, q }); rec.taken = true; return { rec }; },
  };
  if (o.spawner !== false) CBZ.citySpawnMilitaryUnit = (unitId, x, z, heading, q) => {
    log.spawns.push({ unitId, x, z, heading, q });
    if (!q.civilAirframe) return null;                      // a unit file lands later
    const rec = { kind: /heli|vip/.test(q.civilAirframe) ? "heli" : "plane", model: { name: q.name }, pos: { x, y: 0, z }, civilian: true, hot: q.hot };
    recs.push(rec);
    return rec;
  };
  const air = makeAir(CBZ, () => ({ spawn: SPAWN }), () => { log.verbs++; });
  const park = (name, x, z) => { const r = { kind: isHeli(name) ? "heli" : "plane", model: { name }, pos: { x, y: 0, z } }; recs.push(r); return r; };
  return { CBZ, air, log, recs, park };
}
{
  ok(FALLBACK.length >= 8, "(state.js FALLBACK_PLANES parsed: " + FALLBACK.join(", ") + ")");
  const probe = world({ airStart: AS, base: true }).air;
  const vehicleNames = Object.values(MANIFEST).map((s) => s.toLowerCase()).concat(["b-2 spirit"]);
  for (const name of FALLBACK) {
    const spec = probe.airBuildSpec(name);
    ok(!!spec, name + ": the catalog can build it");
    if (isMil(name)) {
      ok(!!spec && Object.values(MODEL_UNIT).concat(["b2_spirit"]).includes(spec.unitId), name + ": unit " + (spec && spec.unitId) + " is one city/unitmodels.js builds");
      ok(vehicleNames.includes(name.toLowerCase()), name + ": Fort Brandt registers it under this name (the unit manifest / strategic.js)");
      ok(probe.mapParksAirPick(name), name + ": in Frontier it comes off Fort Brandt");
    } else {
      ok(!!spec && CIVIL_TYPES.has(spec.civilAirframe), name + ": " + (spec && spec.civilAirframe) + " is a city/airframes.js type");
      ok(!probe.mapParksAirPick(name), name + ": in Frontier it is built for the flight (no airport)");
    }
  }
  ok(world({}).air.mapParksAirPick("Airliner") && world({}).air.mapParksAirPick("F-35"), "Gang City (no air start) parks every pick: nothing is built");
}

// ---- 4. the launch ---------------------------------------------------------------
const near = (a, b) => Math.abs(a - b) < 1e-9;
for (const name of FALLBACK.filter((n) => !isMil(n))) {
  const W = world({ airStart: AS, base: true, want: name });
  W.air.arm({ who: "pilot" });
  const up = W.air.tryAirborne();
  const s = W.log.spawns[0], st = W.log.starts[0];
  ok(up && W.log.spawns.length === 1, "Frontier " + name + ": built once and airborne on the first try");
  ok(s && s.q.civilAirframe === W.air.airBuildSpec(name).civilAirframe && s.q.name === name && s.q.hot === true && s.x === AS.x && s.z === AS.z,
    "Frontier " + name + ": built as " + (s && s.q.civilAirframe) + " under the picker's name, hot, at the air start");
  ok(st && st.q.x === AS.x && st.q.z === AS.z && near(st.q.heading, AS.heading) && st.q.alt === 1750, "Frontier " + name + ": flies from the air start, nose north, at 1,750 m");
  ok(!W.log.stream.length && !W.log.ensure.length, "Frontier " + name + ": no Gang City airport stream, no fleet request");
  ok(W.log.verbs === 1 && !W.air.pending(), "Frontier " + name + ": the landing objective starts and the launch is done");
}
for (const name of FALLBACK.filter(isMil)) {
  const W = world({ airStart: AS, base: true, want: name });
  W.air.arm({ who: "pilot" });
  const first = W.air.tryAirborne();
  ok(!first && !W.log.spawns.length, "Frontier " + name + ": waits for Fort Brandt, builds nothing");
  ok(W.log.ensure.length && W.log.ensure[0] && W.log.ensure[0].airOnly === true, "Frontier " + name + ": asks the fleet with {airOnly:true}");
  if (/b-?2|spirit/i.test(name)) ok(W.log.b2 > 0, "Frontier " + name + ": asks strategic.js for the B-2");
  W.park(name, -3160, -2350);
  ok(W.air.tryAirborne(), "Frontier " + name + ": airborne once its stand is filled");
  const st = W.log.starts[0];
  ok(st && st.q.x === AS.x && st.q.z === AS.z && near(st.q.heading, AS.heading) && st.q.alt === (isHeli(name) ? 420 : 1750),
    "Frontier " + name + ": flies from the air start at " + (st && st.q.alt) + " m, not over Fort Brandt");
}
{
  // a survey cut below the base layer (?layer<5): the unit is built instead
  const W = world({ airStart: AS, base: false, want: "F-35" });
  W.air.arm({ who: "pilot" });
  ok(!W.air.tryAirborne() && W.log.spawns.length === 1 && W.log.spawns[0].unitId === "f35" && !W.log.spawns[0].q.civilAirframe, "no base: F-35 built from unit f35");
  W.air.age(2); W.air.tryAirborne();
  ok(W.log.spawns.length === 1, "no base: asked once while the unit file loads");
  W.park("F-35", AS.x, AS.z);
  ok(W.air.tryAirborne() && W.log.starts[0].q.x === AS.x, "no base: airborne when the unit lands");
}
{
  // nothing can be built and nothing stands: the old fallback after the wait
  const W = world({ airStart: AS, base: true, want: "Airliner", spawner: false });
  W.air.arm({ who: "pilot" });
  ok(!W.air.tryAirborne(), "no spawner: waits");
  W.park("Mystery Jet", 10, 10); W.air.age(FLEET_SEC);
  ok(W.air.tryAirborne() && W.log.starts[0].rec.model.name === "Mystery Jet", "no spawner: the existing fallback still applies after " + FLEET_SEC + " s");
}
{
  // Gang City: unchanged
  const W = world({ want: "Airliner" });
  W.air.arm({ who: "pilot" });
  ok(!W.air.tryAirborne() && !W.log.spawns.length, "Gang City Airliner: waits for Halloran, builds nothing");
  ok(W.log.stream.length === 1 && W.log.stream[0][0] === 0 && W.log.stream[0][1] === -120, "Gang City Airliner: streams the airport as before");
  const r = W.park("Airliner", 120, -150);
  ok(W.air.tryAirborne(), "Gang City Airliner: airborne once Halloran registers it");
  const st = W.log.starts[0];
  ok(st.rec === r && st.q.x == null && st.q.z == null && near(st.q.heading, Math.atan2(SPAWN.x - r.pos.x, SPAWN.z - r.pos.z)),
    "Gang City Airliner: over its own stand, nose toward downtown");
  const M = world({ want: "F-35" });
  M.air.arm({ who: "pilot" });
  M.air.tryAirborne();
  ok(M.log.ensure[0] && M.log.ensure[0].airOnly === true && M.log.stream[0][0] === -3160, "Gang City F-35: streams Fort Brandt, asks the fleet with {airOnly:true}");
}

// ---- 5. cityAirborneStart ------------------------------------------------------------
{
  class V3 { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(v) { return this.set(v.x, v.y, v.z); } }
  ctx.V3 = V3;
  const start = run("(function (CBZ, spawnFlyableFromProp, floorY, setCraftRotation, JET_MIN) {\n" + assignedFn(src("src/city/playeraircraft.js"), "cityAirborneStart") + "\nreturn CBZ.cityAirborneStart; })", "playeraircraft.js:start");
  const craftAt = (x, z) => ({ kind: "jet", cruise: 90, heading: 0, pos: new V3(x, 0, z), group: { position: new V3(x, 0, z) } });
  const P = { pos: new V3(0, 0, 0) };
  const ground = (x, z) => (x === AS.x && z === AS.z ? 1500 : 5);
  let c = craftAt(-3160, -2350);
  let s = start({ player: P }, () => c, ground, () => {}, 70)({}, { alt: 1750, speed: 150, heading: 1 });
  ok(s.pos.x === -3160 && s.pos.z === -2350 && s.pos.y === 1750, "no {x, z}: over its own stand at 1,750 m (Gang City)");
  c = craftAt(-3160, -2350);
  s = start({ player: P }, () => c, ground, () => {}, 70)({}, { alt: 1750, speed: 150, heading: AS.heading, x: AS.x, z: AS.z });
  ok(s.pos.x === AS.x && s.pos.z === AS.z && s.group.position.z === AS.z, "{x, z}: the craft and its model move to the air start");
  ok(s.pos.y === 1900, "{x, z}: ground clearance is measured at the air start (1,500 m ground -> 1,900 m)");
  ok(P.pos.x === AS.x && P.pos.z === AS.z && P.pos.y === 1900, "{x, z}: the player rides the craft there");
  ok(Math.abs(s.vz - Math.cos(AS.heading) * 150) < 1e-9 && Math.abs(s.vx) < 1e-6, "{x, z}: flying north at 150 m/s");
  // the wing flies `airspeed`: a parked airframe's 0 must not survive the start
  c = craftAt(-3160, -2350); c.airspeed = 0; c.thr = 0; c.onGround = true; c.stalled = true;
  s = start({ player: P }, () => c, ground, () => {}, 70)({}, { alt: 1750, speed: 150, heading: 1 });
  ok(s.airspeed === 150 && s.thr === null && s.onGround === false && s.stalled === false && s.sag === 0,
    "airborne start: the wing gets its 150 m/s airspeed and a fresh throttle, not a parked stall (" + s.airspeed + ")");
}

// ---- 6. the boot slice ------------------------------------------------------------------
{
  const boot = (CBZ, game) => run("(function (CBZ) {\n" + fnOf(src("src/city/mode.js"), "resolveBootStreamOrigin") + "\nreturn resolveBootStreamOrigin; })", "mode.js:boot")(CBZ)(game);
  const base = (city, plane) => ({ CITY: Object.assign({ center: { x: 0, z: -700 } }, city), SLICES: { "fort-brandt": { x: -3160, z: -2350 } }, cityOriginPlane: () => plane, cityWorldEnsure: () => null });
  let b = boot(base({ airStart: AS }, "F-35"), { cityOrigin: "pilot", cityOriginPicked: true });
  ok(b.x === AS.x && b.z === AS.z, "Frontier pilot (F-35): boots at the air start");
  b = boot(base({ airStart: AS }, "Airliner"), { cityOrigin: "pilot", cityOriginPicked: true });
  ok(b.x === AS.x && b.z === AS.z, "Frontier pilot (Airliner): boots at the air start");
  b = boot(base({ airStart: AS }, null), { cityOrigin: "exec" });
  ok(b.x === 0 && b.z === -700, "Frontier settler: boots at the centre as before");
  b = boot(base({}, "F-35"), { cityOrigin: "pilot", cityOriginPicked: true });
  ok(b.x === -3160 && b.z === -2350, "Gang City F-35: boots at Fort Brandt as before");
  b = boot(base({}, "Airliner"), { cityOrigin: "pilot", cityOriginPicked: true });
  ok(b.x === 0 && b.z === -120, "Gang City Airliner: boots at the airport as before");
}

// ---- 7. which start runs --------------------------------------------------------------
{
  const core = run("(function (CBZ, S) {\n" +
    "let introActiveFlag = false, introOptsCache = null, legacyLedger = false, pendingShared = null, pendingAir = null;\n" +
    "const g = S.g, applyLog = S.applyLog, IDS = S.IDS, ORIGIN_ALIASES = {}, PRESETS = { pilot: { who: 'pilot', where: 'airborne' } };\n" +
    "const clearScene = function () {}, normOrigin = function (id) { return IDS[id] ? id : 'exec'; }, carryShared = function () {}, parkPreviousLife = function () {};\n" +
    "const switchLedgerTo = S.switchLedgerTo, restorePos = S.restorePos, applyOrigin = S.applyOrigin, genericSafeSpawn = S.genericSafeSpawn, tryAirborne = S.tryAirborne;\n" +
    fnOf(ORIGINS_SRC, "applyOriginCore") + "\nreturn applyOriginCore; })", "origins.js:apply");
  const life = (save, frontier) => {
    const S = { g: {}, applyLog: [], IDS: { exec: 1, pilot: 1, barfly: 1 }, calls: [], vault: {} };
    let w = save ? Object.assign({}, save) : { originPlayed: false };
    S.switchLedgerTo = (id) => { S.calls.push("switch:" + id); S.vault[w.origin] = w; w = S.vault[id] || { originPlayed: false }; };
    S.restorePos = () => S.calls.push("resume");
    S.applyOrigin = (id) => { S.calls.push("story:" + id); return { compact: false, aerial: true }; };
    S.genericSafeSpawn = () => S.calls.push("safe");
    S.tryAirborne = () => { S.calls.push("air"); return false; };
    const CBZ = { frontier: frontier ? {} : null, city: { arena: { spawn: { x: 1, z: -699 } } }, player: { pos: { set() {} } },
      cityWorldEnsure: () => w, cityWorldCommit: () => S.calls.push("commit"), resetWeaponInventory() {}, fpsResetWeapons() {}, cityWorldBeginRun() {}, setCityOrigin() {} };
    const apply = core(CBZ, S);
    return (game) => { const r = apply(game); return { r, S, w: () => w }; };
  };
  let t = life(null, true)({ cityOrigin: "pilot", cityOriginPicked: true });
  ok(t.S.calls.includes("story:pilot") && t.r.introActive && t.w().origin === "pilot" && t.w().originPlayed, "Frontier, new life, The Pilot: the composed Pilot opening runs and is stamped");
  t = life(null, true)({ cityOrigin: "exec" });
  ok(!t.S.calls.includes("story:exec") && !t.r.introActive && t.w().origin === "exec" && t.w().originPlayed, "Frontier, new life, The Settler: Frontier's Juniper start");
  t = life({ origin: "exec", originPlayed: true }, true)({ cityOrigin: "pilot", cityOriginPicked: true });
  ok(t.S.calls[0] === "switch:pilot" && t.S.calls.includes("story:pilot") && t.S.vault.exec && t.S.vault.exec.origin === "exec",
    "Frontier, Settler save, The Pilot: the Settler is parked in the vault and the Pilot opening runs");
  t = life({ origin: "pilot", originPlayed: true }, true)({ cityOrigin: "pilot", cityOriginPicked: true, cityOriginPlanePicked: true });
  ok(t.S.calls.join() === "safe,air" && t.r.introActive, "Frontier, Pilot save, The Pilot picked again: relaunched airborne (Gang City's relaunch)");
  t = life({ origin: "exec", originPlayed: true }, true)({ cityOrigin: "exec" });
  ok(t.S.calls.join() === "resume" && !t.r.introActive, "Frontier, Settler save, Play: resumes where it was");
  t = life(null, false)({ cityOrigin: "pilot", cityOriginPicked: true });
  ok(t.S.calls.includes("story:pilot"), "Gang City, The Pilot: unchanged");
  t = life(null, false)({ cityOrigin: "barfly", cityOriginPicked: true });
  ok(t.S.calls.includes("story:barfly"), "Gang City, another story: unchanged");
}

console.log((fails ? "FAIL" : "ok") + "  frontier-pilot-check: " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);

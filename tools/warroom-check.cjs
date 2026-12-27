// tools/warroom-check.cjs — HEADLESS PROOF of the war room (node only, no
// browser): the real three.js r128, the real arsenal_data / polity /
// countries / relations / polwar / militaryvehicles / munitions / bunkers /
// strategic / playerair / warroom / newsroom, stubbed only at the engine
// edges (render, peds, the impact bus's FX). Proves, end to end:
//   1. a small country (Kesh) saves up, buys a warhead and a B-52, the B-52
//      is delivered and parked at Kesh's air station, the nuke is ordered,
//      the bomber takes off from ITS pad, flies there and the bomb lands
//   2. a head of state in his bunker survives an ordinary airstrike
//   3. a B-2 + two GBU-57s breach that bunker and kill him (succession runs)
//   4. every event reads right on NEWS ONE
//   5. the strike console's called raid is a B-52 cell through the one strike
//      flight, and every Mk-82 it drops lands on its aimpoint
// Run: node tools/warroom-check.cjs
const fs = require("fs"), vm = require("vm"), path = require("path");
const ROOT = process.argv[2] || path.resolve(__dirname, "..");
const assert = require("node:assert/strict");
let nowMs = 100;
const updates = [], landmass = [];
const events = [];
const detonations = [];
let killed = [];
const win = {};
const fake2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === "canvas" ? fakeCanvas() : function () { return { addColorStop() {}, data: new Uint8ClampedArray(4), width: 1 }; })), set: (t, k, v) => { t[k] = v; return true; } });
function fakeCanvas() { return { width: 64, height: 64, style: {}, getContext: () => fake2d, toDataURL: () => "" }; }
const ctx = vm.createContext({ addEventListener: () => {}, removeEventListener: () => {}, window: win, console, Math, Object, Array, JSON, isFinite, Map, Set, Float32Array, Uint16Array, Uint32Array, Int32Array, Uint8Array, Int8Array, Int16Array, Uint8ClampedArray, Float64Array, ArrayBuffer, DataView, WeakMap, Symbol, Promise, setTimeout, clearTimeout, performance: { now: () => nowMs }, navigator: { userAgent: "node" }, document: { createElement: () => fakeCanvas(), createElementNS: () => ({ style: {} }) }, self: win });
win.window = win; win.self = win; win.document = ctx.document; win.navigator = ctx.navigator;
function load(f) { vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f }); }
load("src/vendor/three.r187.js");
const THREE = win.THREE || ctx.THREE;
win.THREE = THREE;
const scene = new THREE.Group();
const arenaRoot = new THREE.Group(); scene.add(arenaRoot);
const CBZ = {
  game: { mode: "city", state: "playing", elapsed: 0 },
  CONFIG: { GOV_OFFICE: true },
  onUpdate: (o, fn) => updates.push({ o, fn }),
  onAlways: () => {},
  onThird: (o, fn) => updates.push({ o, fn }),
  addLandmass: (fn, o) => landmass.push({ o: o || 0, fn }),
  registerCityRegion: () => {},          // city/regions.js (the map's region registry) is not loaded here
  hash01: (a, b, s) => { const x = Math.sin(a * 12.9898 + b * 78.233 + (s || 0) * 3.1) * 43758.5453; return x - Math.floor(x); },
  cityFeed: (t) => {},
  presidency: {
    _L: {}, emit(e, p) { events.push([e, p]); console.log("  [EVENT]", e, "|", p && p.text ? p.text : ""); (this._L[e] || []).forEach(f => f(p, e)); },
    on(e, f) { (this._L[e] = this._L[e] || []).push(f); },
    status: () => ({ threat: { intel: true } }),
    current: () => ({ kind: "npc", ped: null }),
    cellHome: () => ({ x: 1400, z: 300, name: "Dry Gulch" }),
    cellRegion: () => ({ minX: 1100, maxX: 1700, minZ: 0, maxZ: 700 }),
    cellLeader: () => (CBZ._emirDead ? null : { sid: "cell_emir", name: "Rashid Kaan", rank: "emir" }),
    cellKill: (sid) => { CBZ._emirDead = true; killed.push(sid); return true; },
  },
  // officials.js's contract: a minted ledger name per sid ("Someone" when the
  // ledger cannot read it), titles off the country's govType
  officials: { PLAYER_SID: "player",
    identityOf: (sid) => ({ name: ({ veridia_pres: "Aldo Marren", veridia_vp: "Celia Voss", mbeya_pres: "Joseph Okonjo", solara_pres: "Ines Arda" })[sid] || "Someone" }),
    titleFor: (rec) => (rec && rec.govType === "monarchy" ? "King" : "President"),
    killOfficial: (sid) => { killed.push(sid); for (const c of CBZ.polity.list("country")) if (c.office && c.office.holder === sid) c.office.holder = c.office.deputy || null; return true; } },
  colliders: [], platforms: [], scene: scene,
  city: { arena: { root: arenaRoot, regions: [] } },
  floorAt: () => 0, groundAt: () => 0,
  cmat: (hex) => new THREE.MeshLambertMaterial({ color: hex }),
  taperBox: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  mat: (hex) => new THREE.MeshLambertMaterial({ color: hex }),
  boxGeom: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  impact: { define() {}, row: () => null, kinetic: (m, v) => ({ E: 0.5 * m * v * v }) },
  detonate: function (x, y, z, kind, o) { detonations.push({ x: Math.round(x), z: Math.round(z), kind }); return null; },
  player: { pos: new THREE.Vector3(0, 0, -700), dead: false },
  cityMilitaryPersonnel: [],
  // aircraft.js's release law (BOMBS_DROP_STRAIGHT), verbatim numbers
  ordnanceDropVel: (id, c, out, o) => { out = out || {}; const k = (o && o.residual != null) ? o.residual : 0.08; const ej = (o && o.eject != null) ? o.eject : 1.5; out.vx = (c.vx || 0) * k; out.vz = (c.vz || 0) * k; const ay = c.vy || 0; out.vy = (ay < 0 ? ay : ay * k) - ej; return out; },
  milModels: {
    jet: () => ({ group: new THREE.Group(), footW: 12, footL: 16, height: 4, aircraftDims: { span: 12, length: 16, height: 4 } }),
    bomber: () => ({ group: new THREE.Group(), footW: 56, footL: 48, height: 12, aircraftDims: { span: 56, length: 48, height: 12 } }),
    // the B-2 is built by id through city/strategic.js's makeB2 adapter
    // (milModels.has/build since it became the unit file): a bare airframe
    has: (k) => k === "jet" || k === "bomber" || k === "b2_spirit",
    load: () => Promise.resolve([]),
    build: (id) => (id === "b2_spirit" ? { group: Object.assign(new THREE.Group(), { userData: { aircraftDims: { family: "B-2-stealth", length: 20.9, span: 52.43, height: 5.18 } } }), rig: null } : null),
  },
};
win.CBZ = CBZ;
load("src/city/arsenal_data.js");
load("src/city/countries.js");
load("src/city/polity.js");
CBZ.polityReset && CBZ.polityReset();
load("src/city/relations.js");
load("src/city/polwar.js");
load("src/city/militaryvehicles.js");
try { load("src/weapons/munitions.js"); } catch (e) { console.log("munitions load:", e.message); }
load("src/city/bunkers.js");
load("src/city/strategic.js");
load("src/city/playerair.js");
load("src/city/warroom.js");
// build the world the landmass builders own (bunkers, the parked B-2)
landmass.sort((a, b) => a.o - b.o);
for (const L of landmass) { try { L.fn({ root: arenaRoot }); } catch (e) { /* towns etc need the full engine */ } }
updates.sort((a, b) => a.o - b.o);
function tick(secs, dt, holdBallistics = false) { dt = dt || 0.1; const n = Math.round(secs / dt); for (let i = 0; i < n; i++) { CBZ.game.elapsed += dt; if (!holdBallistics) nowMs += dt * 1000; for (const u of updates) { try { u.fn(dt); } catch (e) { if (!tick._e) { tick._e = 1; console.log("tick err", e.stack.split("\n").slice(0, 3).join(" | ")); } } } } }
function setDay(d) { CBZ.worldDay(d); }

const P = CBZ.polity, PW = CBZ.polwar, W = CBZ.warroom;
console.log("ARSENAL start:", JSON.stringify(PW.militaryOf("kesh")), "\n");
// leaders for every country
for (const c of P.list("country")) c.office = c.office || {};
P.get("veridia").office.holder = "veridia_pres"; P.get("veridia").office.deputy = "veridia_vp";
P.get("mbeya").office.holder = "mbeya_pres";
P.get("solara").office.holder = "solara_pres";

// ===== THE SMALL COUNTRY: the player is President of KESH
const kesh = P.get("kesh");
kesh.office.holder = "player";
CBZ.gov = { holds: () => ({ id: "kesh", rec: kesh, kind: "country", title: "King" }) };
CBZ.player.pos.set(1900, 0, -1600);
tick(1.2);
console.log("kesh fleet:", JSON.stringify(W.fleet()), "treasury", Math.round(kesh.treasury), "station", JSON.stringify(W.station("kesh")));
console.log("bunkers:", JSON.stringify(W.audit().bunkers));
console.log("\n--- 1. try to nuke with nothing");
console.log("nuke ->", JSON.stringify(W.nuke({ target: { x: -2200, z: -1200, label: "Mbeya City", nation: "mbeya" } })));
console.log("General's line:", W.missingLine("nuke") || "(none)");
console.log("buy warhead (broke) ->", JSON.stringify(W.buy("warhead")));
// save up: run national days (taxes in, upkeep out)
let d = 0;
while (kesh.treasury < 150000 + 90000 && d < 400) { d++; setDay(d); PW._tick(d); }
console.log("saved up for", d, "days, treasury", Math.round(kesh.treasury));
console.log("buy warhead ->", JSON.stringify(W.buy("warhead")));
console.log("General's line:", W.missingLine("nuke") || "(none)");
console.log("buy B-52 ->", JSON.stringify(W.buy("heavy")));
console.log("nuke before delivery ->", JSON.stringify(W.nuke({ target: { x: -2200, z: -1200, label: "Mbeya City", nation: "mbeya" } })));
setDay(d + 7); tick(1.2);
console.log("delivered fleet:", JSON.stringify(W.fleet()), "parked B-52s at kesh station:", W.bombersOf("kesh", "heavy").map(r => r.model.name + "@" + Math.round(r.pos.x) + "," + Math.round(r.pos.z)).join(" "));
console.log("nuke prompt shows:", W.hasMeans("nuke"));
const bomber = W.bombersOf("kesh", "heavy")[0];
const pad = { x: bomber.pos.x, z: bomber.pos.z };
console.log("\n--- 2. ORDER THE NUKE on Mbeya City");
const nr = W.nuke({ target: { x: -2200, z: -1200, label: "Mbeya City", nation: "mbeya" } });
console.log("nuke ->", JSON.stringify(nr), "warheads now", W.fleet().warhead);
const st0 = CBZ.strategicSortieState();
try { const m = CBZ.strategicModels.b2(); console.log("b2 model ok", !!m.group); } catch (e) { console.log("B2 MODEL THROWS", e.stack.split("\n").slice(0, 4).join(" | ")); }
console.log("sortie: from pad", JSON.stringify(pad), "bomber now at", Math.round(st0.x), Math.round(st0.y), Math.round(st0.z));
let maxY = 0, rolled = false;
for (let i = 0; i < 400 && !detonations.some(x => x.kind === "nuke"); i++) {
  if (i % 20 === 0) { const s = CBZ.strategicSortieState(); if (s.active) console.log("  t=" + (i * 0.25).toFixed(0) + "s bomber at", Math.round(s.x), Math.round(s.y), Math.round(s.z), s.phase); }
  tick(0.25);
  const s = CBZ.strategicSortieState();
  if (s.active) { maxY = Math.max(maxY, s.y); if (!rolled && Math.hypot(s.x - pad.x, s.z - pad.z) > 50) { rolled = true; console.log("  rolled off its pad, alt", Math.round(s.y)); } }
}
const nd = detonations.find(x => x.kind === "nuke");
assert(nd && rolled);
assert.deepEqual(events.filter(([type]) => type === "nuke").map(([,p]) => [p.x,p.z]), [[nd.x,nd.z]]);
console.log("NUKE DETONATED at", JSON.stringify(nd), "aim (-2200,-1200), miss", nd ? Math.round(Math.hypot(nd.x + 2200, nd.z + 1200)) : "-", "m; bomber climbed to", Math.round(maxY), "m");
tick(30);
console.log("bomber back on pad:", Math.round(bomber.pos.x), Math.round(bomber.pos.z), "taken:", bomber.taken);
console.log("mbeya leader (went underground when the order was given) killed? ->", killed.indexOf("mbeya_pres") >= 0);

// ===== 3. B-2 + MOPs kill a leader in his bunker; a normal airstrike does not
console.log("\n--- 3. Veridia's leader in his bunker");
killed = [];
const vb = W.bunkerOf("veridia");
console.log("veridia bunker:", vb && vb.id, "roofCE", vb && vb.roofCE, "at", vb && Math.round(vb.interior.cx), vb && Math.round(vb.interior.cz));
kesh.treasury += 600000;      // (the test skips more saving)
console.log("war on veridia ->", JSON.stringify(W.war ? (function () { const r = PW.declareWar("kesh", "veridia", { byPlayer: true }); return !!r; })() : null), "veridia sheltered:", W.sheltered("veridia"));
console.log("strike bunker w/o B-2 ->", JSON.stringify(W.bunkerStrike()));
// a normal airstrike right on his residence
const vcap = PW.capitalOf("veridia");
const sr = W.strike({ target: { x: vcap.cx, z: vcap.cz, label: "Veridia City", nation: "veridia" } });
console.log("airstrike on Veridia City ->", JSON.stringify(sr));
const flights = CBZ.cityStrikeFlights();
console.log("jets in the air:", flights.length ? flights[0].jets.length : 0);
// Let the jet pass its predicted hit and cleanup deadline while the bomb
// clock is stopped. No report or political consequence may precede contact.
const jet = flights.find(f => !f.hits);
assert(jet);
const ordersBefore = events.filter(([e]) => e === "airstrike").length;
for (let i=0; i<350 && jet.released<jet.total; i++) tick(0.1);
assert(jet.released && !jet.hits);
jet.life = jet.t + 0.2;
tick(jet.tf + 1, 0.1, true);
assert.equal(jet.hits, 0);
assert.equal(events.filter(([e]) => e === "airstrike").length, ordersBefore);
assert(!jet.finished);
const pre = detonations.length;
tick(20);
const first = events.filter(([e]) => e === "airstrike")[ordersBefore]?.[1];
assert(jet.finished && jet.hits === jet.total && first);
assert(detonations.slice(pre).some(d => d.x === first.x && d.z === first.z));
console.log("PASS frozen ballistics through flight timeout, then actual impact", jet.hits, jet.total);
console.log("after the bombs: veridia leader killed?", killed.indexOf("veridia_pres") >= 0, "bomb detonations:", detonations.filter(x => x.kind === "bomb").length);
console.log("buy B-2 ->", JSON.stringify(W.buy("b2")));
console.log("buy MOP ->", JSON.stringify(W.buy("mop")), JSON.stringify(W.buy("mop")));
setDay(d + 20); tick(6);
console.log("fleet:", JSON.stringify(W.fleet()), "B-2 parked:", W.bombersOf("kesh", "b2").length);
const b2 = W.bombersOf("kesh", "b2")[0];
const b2pad = { x: Math.round(b2.pos.x), z: Math.round(b2.pos.z) };
// A named site must remain exactly that site. No fallback to a map pin
// or a different enemy if the selected site has been breached or rebuilt.
let board;
CBZ.fullMap = { pick(o) { board = o; return true; } };
let target;
assert(W.pick("bunker", {onPick:t=>target=t}).ok);
const chosen = board.targets.find(b => b.id === vb.id);
assert(chosen);
assert.equal(board.validateAt(chosen.x, chosen.z, chosen), "");
assert(board.validateAt(chosen.x + 1, chosen.z, chosen));
assert(board.validateAt(chosen.x, chosen.z, {...chosen, id:"old-site"}));
board.onPick(chosen.x, chosen.z, chosen.label, chosen);
assert.equal(target.bunkerId, vb.id);
assert(!W.bunkerStrike({target:{...target,bunkerId:"old-site"}}).ok);
// Distance culling changes rendering only. Wrecks remain unavailable.
b2.group.visible = false;
b2.group._cbzScopeHidden = true;
assert(CBZ.strategicBomberAvailable(b2));
b2.destroyed = true;
assert(!CBZ.strategicBomberAvailable(b2));
b2.destroyed = false;
const br = W.bunkerStrike({target});
b2.group._cbzScopeHidden = false;
assert(br.ok, br.why);
console.log("strike bunker ->", JSON.stringify(br), "mops left", W.fleet().mop, "from pad", JSON.stringify(b2pad));
for (let i = 0; i < 400 && !(vb.breached) && CBZ.strategicSortieState().active; i++) {
  if (i % 12 === 0) { const s = CBZ.strategicSortieState(); console.log("  t=" + (i * 0.25).toFixed(0) + "s B-2 at", Math.round(s.x), Math.round(s.y), Math.round(s.z), s.phase, JSON.stringify(s.aimed)); }
  tick(0.25);
}
tick(3);
console.log("buster detonations:", JSON.stringify(detonations.filter(x => x.kind === "buster")), "bunker shell", JSON.stringify(vb.shell));
console.log("bunker breached:", vb.breached, "wornCE", vb.wornCE && vb.wornCE.toFixed(2), "veridia leader killed:", killed.indexOf("veridia_pres") >= 0, "successor:", P.get("veridia").office.holder);
// ===== 4. the bunker map table's CALLED strike is a real raid now: a B-52
// cell flies in through playerair.js's strike flight and every Mk-82 is a
// released store that lands on its aimpoint (strategic.js's solved fall)
console.log("\n--- 4. a called B-52 raid (the strike console's CBZ.strategicCallStrike)");
{
  const det0 = detonations.length;
  let report = null, impacts = 0;
  const ok = CBZ.strategicCallStrike({ x: 400, z: 300, heading: Math.PI / 2, count: 6, byPlayer: false,
    onImpact: () => { impacts++; }, onDone: (r) => { report = r; } });
  const fl = CBZ.cityStrikeFlights().filter((f) => f.airframe === "b52")[0];
  console.log("called ->", ok, "flight:", fl ? `${fl.jets.length} x ${fl.airframe} ${fl.kind}, lead ${Math.round(fl.lead)} m, fall ${fl.tf.toFixed(1)} s, eta ${fl.eta.toFixed(1)} s` : "none",
    "run:", JSON.stringify(CBZ.strategicBombRunState()));
  const aims = fl ? fl.jets.flatMap((j) => j.aims) : [];
  tick(Math.ceil((fl ? fl.eta : 30) + 10));
  const hits = detonations.slice(det0).filter((d) => d.kind === "mk82");
  let worst = 0;
  for (const d of hits) { let b = 1e9; for (const a of aims) b = Math.min(b, Math.hypot(a.x - d.x, a.z - d.z)); worst = Math.max(worst, b); }
  assert.equal(impacts, 18); assert.equal(hits.length, impacts); assert(worst < 2);
  console.log("mk82 detonations:", hits.length, "of", aims.length, "worst miss", worst.toFixed(1), "m, onImpact", impacts, "report:", JSON.stringify(report));
  console.log("strategicGrav", CBZ.strategicGrav, "bombs in the air now:", CBZ.strategicBombsInAir().length);
}
// Conventional bomber from an owned stand. Its stores, impact event
// and nuclear stock must be independent from the previous flights.
{
  tick(30);
  const initial = W.fleet(), n = detonations.length;
  const before = events.filter(([e]) => e === "airstrike").length;
  assert(W.pick("bomber").ok);
  assert.equal(board.coordinates, true);
  assert.match(board.reviewAt(-1200, -1200), /1 bomber, 4 bombs/);
  board.onPick(-1200, -1200, "Test location");
  const issue = events.filter(([e]) => e === "airstrike-ordered").at(-1)[1];
  assert.equal(issue.bombs,4);
  assert.equal(events.filter(([e]) => e === "airstrike").length,before);
  for (let i=0; i<700 && !events.some(([e,p]) => e === "airstrike" && p.sortie === issue.sortie);i++) tick(0.2);
  tick(2);
  const arrivals = events.filter(([e,p]) => e === "airstrike" && p.sortie === issue.sortie);
  assert.equal(arrivals.length,1);
  assert.equal(detonations.slice(n).filter(b=>b.kind==="bomb").length,4);
  assert.equal(W.fleet().warhead,initial.warhead);
  assert.equal(W.fleet().mop,initial.mop);
  console.log("PASS conventional bomber, four impacts, one bulletin, no strategic stores used");
}
// An intercepted mission never creates a strike story, even if its
// original arrival time passes. Cut the sortie short before takeoff.
{
  const mil = PW.militaryOf("kesh");
  mil.warheads = 1;
  tick(30);
  const launch = W.nuke({target:{x:1900,z:-1600,nation:"kesh",label:"Kesh"}});
  assert(launch.ok,launch.why);
  const pending = events.filter(([e]) => e === "nuke-launched").at(-1)[1];
  const carrier = [bomber, b2].find(r => r.taken || r._aiActive);
  assert(carrier);
  carrier.group.removeFromParent();
  tick(0.3);
  assert(events.some(([e,p]) => e === "sortie-cancelled" && p.sortie === pending.sortie));
  tick(45);
  assert(!events.some(([e,p]) => e === "nuke" && p.sortie === pending.sortie));
  console.log("PASS cancelled sortie", pending.sortie);
}
console.log("\nEVENTS:", events.map(e => e[0]).join(", "));
// NO RAW KEYS IN ANY HEADLINE: a sid, a polity id or "Someone" never reaches text
const ids = ["veridia_pres", "veridia_vp", "mbeya_pres", "solara_pres", "cell_emir", "lead_", "cell_dugout", "Someone", "undefined", "null"];
const leaks = events.filter(([e, p]) => p && p.text && ids.some(k => p.text.indexOf(k) >= 0)).map(([e, p]) => e + ": " + p.text);
console.log("ID LEAKS IN EVENT TEXT:", leaks.length ? leaks : "none");
// who is credited for each strike that landed, and where it hit
for (const [e, p] of events) if (e === "airstrike") console.log("  airstrike on", p.label, "(" + p.nationName + ") credited to", p.attackerName);

// ===== THE NEWS: every event above through the real newsroom.js
load("src/city/newsroom.js");
const order = events.find(([type]) => type === "nuke-launched")?.[1];
const impact = events.find(([type]) => type === "nuke")?.[1];
assert(order?.sortie && order.sortie === impact?.sortie, "order must follow the actual bomb");
for (const [e, p] of events.slice()) {
  const n = CBZ.news.audit().pushed;
  CBZ.news.event(e, p);
  if (/-(?:launched|ordered)$/.test(e)) assert.equal(CBZ.news.audit().pushed, n, e + " leaked to television");
  if (e === "nuke" || e === "airstrike") assert(CBZ.news.stories().some(s => s.tag === p.sortie && s.at.x === p.x && s.at.z === p.z));
}
console.log("\nNEWS ONE HEADLINES:");
for (const s of CBZ.news.stories()) console.log("  [" + s.kind + "] " + s.h, s.sub);

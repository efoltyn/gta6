#!/usr/bin/env node
/* ============================================================
   tools/president-meet-check.mjs — CALL ANYONE TO YOUR OFFICE. THEY CAN SAY NO.

   OWNER (2026-12-21): "I want to see vice president, be able to call anyone
   to meet in my office and they can reject me."

   Plain node, no browser. Two worlds:
     A. THE SEAT  the real city/polity.js, officials.js and presidency.js: the
        country has a Vice President (a save from before he existed gets one),
        he is the deputy, he is sworn in when the President dies, the General
        only takes over with nobody to swear in or in a coup, and a Vice
        President who dies, is dismissed or is taken away leaves an empty chair
        that a new one can fill.
     B. THE ANSWER  the real politics.js, president_staff.js, phone_apps.js and
        president_meet.js over a stub presidency: everybody who can be rung,
        what each of them answers in a good week, a bad week, on the eve of an
        impeachment, at war, after you kept him waiting, threatened him, or had
        the last visitor taken away; that the reason is the true one; what a
        price does; what the talk does to the country; and what is remembered.
   (The walk itself, gate to desk to gate, is tools/president-visit-check.mjs.)
     node tools/president-meet-check.mjs [-v] [--root <tree>]     exit 0 = ok
   ============================================================ */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2), V = argv.includes("-v");
const ROOT = argv.includes("--root") ? path.resolve(argv[argv.indexOf("--root") + 1]) : path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; if (V) console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(v) { return this.set(v.x, v.y, v.z); } }
const THREE = new Proxy({ Vector3: V3 }, { get: (t, k) => t[k] || class {} });
function page(CBZ, files) {
  const doc = { createElement: () => ({ style: {}, getContext: () => null, appendChild() {}, addEventListener() {} }), addEventListener() {}, body: null, getElementById: () => null, querySelector: () => null };
  const sb = { CBZ, THREE, console: { log() {}, warn() {}, error() {}, info() {} }, Math, Object, Array, Set, Map, WeakMap, JSON, isFinite, isNaN, Number, String, Date, Infinity, NaN, parseInt, parseFloat, Float32Array, Float64Array, Int32Array, Uint8Array, Int8Array, Promise, Symbol, Error, performance: { now: () => 0 },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, document: doc, requestAnimationFrame() {}, location: { search: "" }, URLSearchParams, localStorage: { getItem: () => null, setItem() {} }, navigator: { userAgent: "" }, addEventListener() {} };
  sb.window = sb; sb.globalThis = sb; sb.self = sb;
  vm.createContext(sb);
  for (const f of files) if (existsSync(path.join(ROOT, f))) vm.runInContext(readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
  return sb;
}
function stream(seed) { let x = 0; for (const c of String(seed)) x = (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0; x = x || 7; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
const FIRST = ["Ada", "Ben", "Cy", "Dee", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jon", "Kit", "Lou"], LAST = ["Okafor", "Reyes", "Lind", "Moreau", "Castell", "Ashford", "Maddox", "Novak", "Kovac", "Hale", "Adair", "Varga"];
const mintName = (r) => FIRST[(r() * 12) | 0] + " " + LAST[(r() * 12) | 0];

// ================================================================ A. THE SEAT
function seatWorld(led) {
  const upd = [], days = [];
  let day = 3, seq = 0;
  const pages = {};
  const P = { pos: new V3(0, 0, 0), dead: false, name: "Eli Foltyn" };
  const CBZ = {
    CONFIG: {}, game: { mode: "city", state: "playing", cityWorld: led || {} }, player: P, cityPeds: [], colliders: [], platforms: [], govComplexes: [],
    paceWords: d=>d+" days", onThird: (o,fn) => upd.push({o,fn}), onThirdDriving: (o,fn) => upd.push({o,fn}), onUpdate: (o, fn) => upd.push({ o: typeof o === "number" ? o : 0, fn: typeof o === "function" ? o : fn }), onAlways() {}, onNewDay: (fn) => days.push(fn),
    seedStream: stream, cityMintName: mintName, hash01: (a, b, s) => { const v = Math.sin(a * 12.9898 + b * 78.233 + (s || 0) * 0.123) * 43758.5453; return v - Math.floor(v); },
    cityPedStash: (o) => { if (!o._sid) o._sid = "p" + (++seq); pages[o._sid] = { sid: o._sid, name: o.name, job: o.job, sex: o.gender === "f" ? 1 : 0 }; },
    cityLedgerEntry: (sid) => pages[sid] || null, cityLedgerLive: () => null,
    dayPhase: () => 0, dayTime: () => day, dayCycleSeconds: () => 2880, PACE_DAY_SECONDS: 150, dayCount: () => day,
    cityKillPed: (p) => { p.dead = true; }, cityKillPlayer: () => { P.dead = true; },
    cityWorldEnsure: () => (CBZ.game.cityWorld.w || (CBZ.game.cityWorld.w = { politics: {} })),
    approvalShock() {}, cityPlayerName: () => "Eli Foltyn", addLandmass() {}, registerCityRegion: (c, r) => r, registerNoSpawnZone() {}, floorAt: () => 0,
  };
  const sb = page(CBZ, ["src/city/countries.js", "src/city/polity.js", "src/city/officials.js", "src/city/candidacy.js", "src/city/presidency.js"]);
  const w = { CBZ, P, sb, pages, tick(n = 30) { for (let i = 0; i < n; i++) for (const u of upd.slice().sort((a, b) => a.o - b.o)) { try { u.fn(0.1); } catch (e) { if (V && !w.err) { w.err = e; console.log("   (tick) " + e.message); } } } } };
  w.tick(12);
  w.rec = CBZ.polity.list("country").find((r) => r.govType !== "monarchy") || CBZ.polity.list("country")[0];
  return w;
}
function sit(w) {
  // the President's own swear-in; statecraft's holds() is what seat() reads
  w.rec.office.holder = "player";
  w.CBZ.gov = { holds: () => (w.rec.office.holder === "player" ? { kind: "country", id: w.rec.id, rec: w.rec, title: "President" } : null) };
  if (w.CBZ.presidency.begin) { try { w.CBZ.presidency.begin(); } catch (e) {} }
  w.CBZ.presidency._state().lastSeatId = w.rec.id;
  w.tick(20);
}
{
  const w = seatWorld(); sit(w);
  const Z = w.CBZ.presidency, vp = Z.cabinet().vp;
  ok(!!vp && !!vp.name, "the country has a Vice President: " + (vp && vp.name));
  ok(vp && w.rec.office.deputy === vp.sid, "and he is the country's deputy: " + w.rec.office.deputy);
  let got = null; Z.onAssassinated((e) => { got = e; });
  w.CBZ.dissent = { stage: () => 0, status: () => ({ coupDay: null }) };
  (w.CBZ.cityWorldEnsure().politics).emergencyPowers = 95;
  for (let k = 0; k < 6; k++) w.CBZ.cityKillPlayer("shot");
  w.tick(4);
  ok(got && got.successor.how === "deputy" && got.successor.sid === (vp && vp.sid), "the President dies: he is sworn in, whatever the emergency: " + JSON.stringify(got && got.successor));
  ok(w.rec.office.holder === (vp && vp.sid) && w.rec.govType !== "dictatorship", "he holds the seat and the republic is still one: " + w.rec.govType);
  ok(w.rec.office.deputy !== (vp && vp.sid), "and he is not his own deputy");
}
{
  const w = seatWorld(); sit(w);
  const Z = w.CBZ.presidency; Z.cabinet();
  let got = null; Z.onAssassinated((e) => { got = e; });
  w.CBZ.dissent = { stage: () => 4, status: () => ({ coupDay: 4 }) };
  w.CBZ.cityKillPlayer("shot"); w.tick(4);
  ok(got && got.successor.how === "junta", "killed with troops already moving: the General takes it: " + (got && got.successor.how));
}
{
  const w = seatWorld(); sit(w);
  const Z = w.CBZ.presidency, vp = Z.cabinet().vp || {};
  const heard = []; Z.on("cabinet-death", (d) => heard.push(d.role));
  w.CBZ.dissent = { stage: () => 0, status: () => ({ coupDay: null }) };
  w.CBZ.cityKillPed({ _sid: vp.sid, name: vp.name, dead: false }, { force: 1 });
  w.tick(8);
  ok(Z.cabinet().vp === null && w.rec.office.deputy == null && heard.includes("vp"), "the Vice President is killed: his chair is empty and stays empty");
  let got = null; Z.onAssassinated((e) => { got = e; });
  const Z2 = Z.fillCabinet("vp", { name: "Nora Vale", sid: "new1", gender: "f", loyalty: 85, trait: "loyal" });
  w.pages.new1 = { name: "Nora Vale", sex: 1 };
  w.tick(8);
  ok(Z2 && Z.cabinet().vp && Z.cabinet().vp.name === "Nora Vale" && w.rec.office.deputy === "new1", "a new one takes the chair and is the deputy");
  Z.vacateCabinet("vp"); w.tick(8);
  ok(Z.cabinet().vp === null && w.rec.office.deputy == null, "taken away or resigned: the deputy's chair empties too");
  w.CBZ.cityKillPlayer("shot"); w.tick(4);
  ok(got && got.successor.how === "junta", "no Vice President: the General: " + (got && got.successor.how));
}
{
  // a save from before there was a Vice President: eight posts, no ninth, no deputy
  const w0 = seatWorld(); sit(w0);
  const Z = w0.CBZ.presidency; Z.cabinet();
  const old = Z.serialize(); if (old.cabinet) delete old.cabinet.vp;
  const w = seatWorld(); sit(w); w.rec.office.deputy = null;
  w.CBZ.presidency.apply(JSON.parse(JSON.stringify(old)));
  w.CBZ.presidency._state().lastSeatId = w.rec.id;
  w.tick(20);
  const vp = w.CBZ.presidency.cabinet().vp;
  ok(vp && w.rec.office.deputy === vp.sid, "an old save gets one on load: " + (vp && vp.name));
  ok(w.CBZ.presidency.cabinet().general.name === old.cabinet.general.name, "and keeps the General it had");
  const again = JSON.parse(JSON.stringify(w.CBZ.presidency.serialize()));
  ok(!vp || (again.cabinet.vp && again.cabinet.vp.name === vp.name), "he is saved with the rest of the cabinet");
}

// ================================================================ A2. THE ATTACK
/* Seen in the page 2026-12-22: gunmen at the gate two minutes into a fresh term,
   out of nothing, every time; everybody who was on his way to you was sent home. */
{
  const life = (o) => {
    const w = seatWorld(), Z0 = w.CBZ.presidency; w.wd = 0; w.CBZ.worldDay = () => w.wd;
    // a gate and a market to strike at, and nine named men to do it
    w.CBZ.govComplexes = [{ id: "execmansion", cx: 0, cz: 0, rect: { minX: -120, maxX: 120, minZ: -120, maxZ: 120 }, gate: { x: 0, z: 120 } }];
    w.CBZ.city = Object.assign({}, w.CBZ.city, { regions: [{ name: "The Saltlands", minX: 3000, maxX: 4000, minZ: 0, maxZ: 900 }] }); let sid = 0;
    w.CBZ.cityPedStash = (o) => { o._sid = "cell" + (++sid); }; w.CBZ.cityMintName = w.CBZ.cityMintName || ((r) => "Man " + ((r() * 1e6) | 0)); w.CBZ.hash01 = w.CBZ.hash01 || ((a, b, c) => { let x = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; });
    sit(w); Z0._state().supply = o.supply != null ? o.supply : 2;
    const Z = w.CBZ.presidency, S = Z._state(), heard = []; w.CBZ.dissent = { stage: () => 0, status: () => ({ coupDay: null }) };
    w.CBZ.warroom = { enemy: () => (o.war ? "kesh" : null) }; w.CBZ.politics = { movement: () => o.movement || 0, angriest: () => ({ name: "Communists" }), approval: () => 50 };
    for (const k of ["plot", "attack-armed", "attack"]) Z.on(k, (e) => heard.push(Object.assign({ k, day: w.wd }, e)));
    w.CBZ.stateWall = { coverage: () => (o.war || o.open ? 0 : 1) };   // a wall that lets nothing through: the cell stays as it is
    for (let d = 1; d <= (o.days || 200); d++) { w.wd = d; if (o.kill === d) Z.emit("act", { verb: "kill", by: "self", news: true, target: { name: "Abel Stroud" } }); Z._tickCellDay(d);
      if (o.guard && Z.plot()) Z.guardPlot(); if (o.save && Z.plot() && !w.saved) { w.saved = true; Z.apply(JSON.parse(JSON.stringify(Z.serialize()))); } if (Z._att.armed) { heard.push({ k: "struck", day: d, gate: !!Z._att.armed.at.gate }); Z._att.armed = null; } }
    return heard;
  };
  const n = (h, k, p) => h.filter((e) => e.k === k && (!p || e.phase === p) && !e.again);
  const quiet = life({}); ok(!n(quiet, "struck").length && !n(quiet, "plot").length, "200 days with no war, nobody killed, no fury, the cell short of guns: nobody attacks");
  const war = life({ war: 1, days: 300 }), W = n(war, "plot", "warned"), X = n(war, "struck");
  ok(X.length > 0 && W.length === X.length, "at war they come: " + X.length + " times in 300 days, each one announced (" + W.length + ")");
  ok(X.every((e, i) => e.day - W[i].day === 2) && W.every((e) => e.cause === "war"), "two days after the warning, and the warning says why");
  const A2 = war.filter((e) => e.again); ok(A2.length === W.length && A2.every((e, i) => e.day === W[i].day + 1), "nobody answered: they ring once more, the day before, every time (" + A2.length + ")");
  ok(W.length && W[0].day >= 6 && X[0].day >= 8, "never in the first days of a term: warned on day " + (W[0] || {}).day + ", struck on day " + (X[0] || {}).day);
  ok(X.every((e, i) => !i || e.day - X[i - 1].day >= 16), "and seldom: " + X.map((e) => e.day).join(", "));
  const mad = life({ movement: 75, supply: 5, days: 300 }); ok(n(mad, "plot", "warned").some((e) => e.cause === "anger" && e.who === "Communists") && !n(life({ movement: 40, supply: 5, days: 300 }), "plot").length, "an enraged part of the country plots, a grumbling one does not");
  let named = 0; for (let d = 20; d < 120; d += 7) named += n(life({ kill: d, supply: 5, days: d + 8 }), "plot", "warned").filter((e) => e.cause === "killing" && e.who === "Abel Stroud").length; ok(named > 2 && named < 15, "of 15 killings " + named + " were answered with a plot, and it names the dead man");
  const g = life({ war: 1, guard: 1, days: 600 }), stopped = n(g, "plot", "stopped").length, struck = n(g, "struck").length; ok(stopped > struck, "told to stop them, they mostly do: " + stopped + " stopped, " + struck + " got through");
  const sv = life({ war: 1, save: 1, days: 300 }); ok(n(sv, "struck").length === X.length, "a plot is still on after a save and a load");
}

// ================================================================ B. THE ANSWER
if (!existsSync(path.join(ROOT, "src/city/president_meet.js"))) { console.log("  FAIL there is no src/city/president_meet.js"); fails++; finish(); }
const upd = [], newDay = [], bus = {}, said = [], peds = [];
let day = 4, hour = 11, phase = 0, minted = 0, orderOk = true, peace = 0;
const P = { pos: new V3(0, 10, 18), dead: false, gender: "m" };
const country = { id: "republic", kind: "country", name: "Republic of Libertas", approval: 52, treasury: 200000, taxRate: 0.12, govType: "democracy", office: { holder: "player", deputy: "sid_vp" } };
const kesh = { id: "kesh", kind: "country", name: "Kingdom of Kesh", office: { holder: "k1" }, govType: "republic" };
const states = [{ id: "liberty", kind: "state", parent: "republic", name: "Liberty", approval: 55, office: { holder: "g1" } }, { id: "costa", kind: "state", parent: "republic", name: "Costa", approval: 45, office: { holder: "g2" } }];
const IDS = { player: "Eli Foltyn", g1: "Rosa Quill", g2: "Abel Stroud", k1: "Omar Kesh", b1: "Vince Harrow", b2: "Lena Marsh" };
const rel = { kesh: 10 }, gangStand = { vipers: 0 };
const gangs = [{ id: "vipers", name: "Vipers", bossName: "Dutch Malone", members: [], turf: [], boss: { name: "Dutch Malone", dead: false } }];
const pol = { scandal: 0 };
const TT = { chief: "Chief of Staff", vp: "Vice President", general: "General", bureau: "Bureau Director", police: "Police Commissioner", treasury: "Treasury Secretary", cia: "CIA Director", ss: "Secret Service Director", interior: "Interior Minister" };
const NM = { chief: "Ruth Adair", vp: "Leon Brandt", general: "Marcus Hale", bureau: "Leon Varga", police: "Nadia Serrano", treasury: "Oscar Whitlock", cia: "Ida Holm", ss: "Ray Colt", interior: "Tess Mabry" };
const PS_ = { cab: {}, staff: {}, politics: {}, impeachDay: null, armed: false, storm: false };
for (const k in NM) PS_.cab[k] = { name: NM[k], sid: "sid_" + k, gender: "m", dead: false, loyalty: 60, trait: null, ideology: "dem" };
const held = [];
const CBZ = {
  game: { mode: "city", state: "playing", cash: 5000 }, player: P, CONFIG: {}, cityPeds: peds, cityGangs: gangs, economyMode: () => true,
  paceWords: d=>d+" days", onThird: (o,fn) => upd.push({o,fn}), onThirdDriving: (o,fn) => upd.push({o,fn}), onUpdate: (o, fn) => upd.push({ o, fn }), onAlways: (o, fn) => upd.push({ o, fn }), onNewDay: (fn) => newDay.push(fn),
  worldDay: () => day, citySunHour: () => hour, dayTime: () => day + phase, dayCycleSeconds: () => 2880, seedStream: stream, cityMintName: mintName,
  gov: { holds: () => (country.office.holder === "player" ? { kind: "country", id: "republic", rec: country } : null) },
  polity: { get: (id) => ({ republic: country, kesh, liberty: states[0], costa: states[1] }[id] || null), list: (k) => (k === "country" ? [country, kesh] : k === "state" ? states : []) },
  officials: { identityOf: (sid) => (IDS[sid] ? { name: IDS[sid], gender: "m" } : null), titleFor: () => "President" },
  billionaires: { founders: () => [{ sid: "b1", companyId: "c1" }, { sid: "b2", companyId: "c2" }] }, corps: { get: (id) => ({ c1: { name: "Harrow Steel" }, c2: { name: "Marsh Air" } }[id]) },
  relations: { get: (a, b) => rel[b] || 0, event: (a, b, kind, n) => { rel[b] = Math.max(-100, Math.min(100, (rel[b] || 0) + (kind === "insult" ? -n : n))); return rel[b]; } },
  warroom: { nation: () => "republic", enemy: () => CBZ._foe || null, warheads: () => 0, canWar: () => ({ ok: false }), peace: () => { peace++; CBZ._foe = null; return { ok: true }; } },
  cityGangStanding: (id) => gangStand[id] || 0, cityGangAddStanding: (id, n) => { gangStand[id] = (gangStand[id] || 0) + n; },
  cityDialogue: { contacts: () => [{ id: "px:1:2", name: "Sam Trent", friend: false }] },
  custody: { held: () => held, book: (r) => { held.push(Object.assign({ id: held.length + 1 }, r)); return r; }, release: (id) => { const i = held.findIndex((h) => h.id === id); if (i >= 0) held.splice(i, 1); }, holds: (p) => !!p._held, take: (p) => { p._held = true; return {}; } },
  cityWorldEnsure: () => ({ politics: pol }), cityPedStash: (o) => { o._sid = "minted_" + (++minted); },
  citySay: (p, line) => { said.push(line); return true; }, speech: { phone: (t) => { said.push(t); return true; } },
  interactions: { registerFor: (p, o) => { (p._iopts || (p._iopts = [])).push(o); } }, presidentInteriorRooms: () => [],
  presStorm: { active: () => PS_.storm },
};
CBZ.presidency = {
  seat: () => CBZ.gov.holds(), staff: () => PS_.staff, politicsStore: () => PS_.politics, lockdown: () => ({ active: false }),
  status: () => ({ seat: true, approval: country.approval, impeachDay: PS_.impeachDay, day, threat: { armed: PS_.armed, members: 2 }, election: {} }),
  cabinet: () => { const o = {}; for (const k in PS_.cab) { const c = PS_.cab[k]; o[k] = { name: c.name, sid: c.sid, gender: c.gender, dead: !!c.dead, loyalty: c.loyalty, display: c.name }; } if (o.vp && o.vp.dead) o.vp = null; return o; },
  cabinetRecord: (r) => PS_.cab[r] || null, CABINET_ROLES: Object.keys(NM).map((k) => ({ key: k, title: TT[k] })),
  vacateCabinet: (r) => { const c = PS_.cab[r]; if (!c) return false; c.dead = c.vacant = true; if (r === "vp") country.office.deputy = null; return true; },
  fillCabinet: (r, w) => { PS_.cab[r] = Object.assign({ dead: false }, w); if (r === "vp") country.office.deputy = w.sid; return true; },
  bureauIntel: () => true, bureauStop: () => true, officers: () => ({}),
  on(e, fn) { (bus[e] = bus[e] || []).push(fn); }, emit(e, p) { for (const fn of (bus[e] || []).concat(e !== "*" ? (bus["*"] || []) : [])) fn(p, e); },
};
page(CBZ, ["src/city/newsroom.js", "src/city/phone_apps.js", "src/city/politics.js", "src/city/president_staff.js", "src/city/president_meet.js"]);
upd.sort((a, b) => a.o - b.o);
const MT = CBZ.presidentMeet, PS = CBZ.presidentStaff, A = CBZ.phoneApps, Po = CBZ.politics;
const tick = (s) => { for (let t = 0; t < s; t += 0.25) for (const u of upd) u.fn(0.25); };
const nextDay = (n = 1) => { for (let i = 0; i < n; i++) { day++; for (const f of newDay) f(day); tick(1); } };
const news = () => (CBZ.news ? CBZ.news.stories().map((s) => s.h) : []);
const L0 = (v) => { for (const k in PS_.cab) PS_.cab[k].loyalty = v; };
const forget = () => { const m = MT.memory(); m.who = {}; m.trap.length = 0; m.due = []; };
function calm() { forget(); PS_.impeachDay = null; PS_.armed = false; PS_.storm = false; CBZ._foe = null; country.approval = 55; Po._setAll(55); pol.scandal = 0; L0(65); rel.kesh = 10; gangStand.vipers = 0; held.length = 0; hour = 11; country.govType = "democracy"; country.treasury = 200000; country.taxRate = 0.12; }
tick(2); calm();

// ---- who
const ppl = MT.people(), kinds = new Set(ppl.map((p) => p.kind)), ids = ppl.map((p) => p.id);
ok(["vp", "staff", "sen", "gov", "gang", "biz", "press", "envoy", "met"].every((k) => kinds.has(k)), "everybody who makes sense can be rung: " + [...kinds].join(", "));
ok(ppl.every((p) => p.name && p.gender !== undefined) && new Set(ids).size === ids.length, ppl.length + " real, named people, nobody twice");
ok(MT.people().map((p) => p.name).join() === ppl.map((p) => p.name).join(), "ask again and they are the same people");

// ---- a good week: most come, each in his own way
const tally = {}, lines = [], verd = {};
for (let d = 0; d < 6; d++) { for (const id of ids) { const a = MT.answerFor(id); tally[a.verdict] = (tally[a.verdict] || 0) + 1; (verd[id] = verd[id] || new Set()).add(a.verdict); lines.push(a.line); if (a.verdict === "no") ok(false, "a good week, and " + id + " says no: " + a.line); } day++; }
ok(tally.now > 20 && tally.later > 2, "a good week: " + JSON.stringify(tally));
ok(JSON.stringify(MT.answerFor("vp")) === JSON.stringify(MT.answerFor("vp")) && MT.visits().length === 0, "asking what he would say changes nothing");
hour = 2; ok(MT.answerFor("sen:" + ppl.find((p) => p.kind === "sen").sid).verdict === "later", "two in the morning: a senator comes in the morning"); hour = 11;

// ---- why they say no: the true reason, and only then
calm(); const sen = ids.find((i) => i.startsWith("sen:")), gov = "gov:liberty";
country.approval = 22; Po._setAll(22);
let a = MT.answerFor(gov); ok(a.verdict === "no" && a.why === "numbers" && a.line.includes("22"), "at 22 percent the governor will not stand next to you: " + a.line);
a = MT.answerFor(sen); ok(a.verdict === "no", "nor a senator: " + a.line + " (" + a.why + ")");
const before = news().length; MT.ask(gov); tick(1);
ok(news().some((h) => /refuses to meet the President/.test(h)) && news().length > before, "and it is on the news: " + news().find((h) => /refuses/.test(h)));
ok(MT.answerFor(gov).why === "asked", "ask him again the same day: " + MT.answerFor(gov).line);
calm(); PS_.impeachDay = day + 2;
ok(MT.answerFor(sen).verdict !== "no", "two days before the vote on you a senator who is with you still comes: " + MT.answerFor(sen).line);
Po._setAll(46); a = MT.answerFor(sen); ok(a.verdict === "no" && a.why === "vote" && /2 days/.test(a.line), "two days before the vote on you: " + a.line);
PS_.cab.vp.loyalty = 40; a = MT.answerFor("vp"); ok(a.verdict === "no" && a.why === "vote", "a cool Vice President too: " + a.line);
PS_.cab.vp.loyalty = 80; ok(MT.answerFor("vp").verdict !== "no", "a loyal one comes: " + MT.answerFor("vp").line);
calm(); PS_.armed = true; a = MT.answerFor("biz:c1"); ok(a.verdict === "no" && a.why === "danger", "shooting at the gate: " + a.line);
ok(/now|later/.test(MT.answerFor("chief").verdict), "your own Chief of Staff still comes");
calm(); PS_.cab.vp.loyalty = 12; a = MT.answerFor("vp"); ok(a.verdict === "no" && a.why === "hate", "a Vice President who has turned: " + a.line);
PS_.cab.vp.loyalty = 28; a = MT.answerFor("vp"); ok(a.verdict === "price", "one on the edge wants to hear something first: " + a.line + " [" + (a.price && a.price.label) + "]");

// ---- war: his envoy comes for peace, and the war ends
calm(); CBZ._foe = "kesh"; rel.kesh = -80;
a = MT.ask("leader:kesh"); ok(a.verdict === "price" && a.price.id === "peace", "at war, his ambassador comes only for peace: " + a.line);
a = MT.pay("leader:kesh"); ok(a.verdict === "now" && peace === 1 && MT.visits().length === 1, "you offer it, the war stops, he comes: " + a.line);

// ---- the gang boss is afraid of handcuffs, and your word is worth what you made it
calm(); a = MT.answerFor("gang:vipers");
ok(a.fear > 30, "a boss is afraid of that building: fear " + a.fear + ", " + a.verdict + ": " + a.line);
country.govType = "dictatorship"; gangStand.vipers = -20; a = MT.ask("gang:vipers");
ok(a.verdict === "price" && a.price.id === "word", "under a dictator he wants your word: " + a.line);
a = MT.pay("gang:vipers"); ok(a.verdict === "now", "you give it: " + a.line);
let v = MT.expected("gang:vipers"); MT.ended(v, "detained"); 
ok(gangStand.vipers <= -60 && MT.memory("gang:vipers").wrong === "broke", "and take him anyway: his people will not forget (standing " + gangStand.vipers + ")");
country.govType = "democracy";
a = MT.answerFor("biz:c2"); const f1 = a.fear;
ok(f1 >= 25, "now everybody else has heard: the owner's fear is " + f1);
v = (MT.ask("met:px:1:2"), MT.expected("met:px:1:2")); if (v) MT.ended(v, "died"); else MT.memory().trap.push({ day, w: 1.6, how: "died", name: "Sam Trent" });
PS_.cab.vp.loyalty = 60; const refus = ["biz:c1", "gang:vipers", gov, sen].map((i) => MT.answerFor(i)).filter((x) => x.verdict === "no" && /trap|afraid/.test(x.why));
ok(refus.length >= 2, "two men did not walk out: " + refus.map((x) => x.line).join(" / "));
nextDay(14); ok(MT.trapped() === 0, "two weeks later it is forgotten");

// ---- what you did to him
calm(); MT.ask("biz:c1"); v = MT.expected("biz:c1"); ok(!!v, "the owner is on his way"); ok(MT.ask("biz:c1").verdict === "coming", "ring him again: " + MT.ask("biz:c1").line);
MT.ended(v, "kept"); country.taxRate = 0.2; a = MT.answerFor("biz:c1");
ok(a.verdict === "no" && a.why === "waited", "you left him sitting outside: " + a.line);
nextDay(6); ok(MT.answerFor("biz:c1").why !== "waited", "a week later he has let it go");

// ---- a price is really paid
calm(); MT.memory().who[gov] = { like: -22, fear: 0, owes: 0, wrong: null, wrongDay: -99, word: null, asked: -99, no: 0 }; a = MT.answerFor(gov);
ok(a.verdict === "price" && a.price.cost === 25000, "on the fence he wants something for his state: " + a.line);
const t0 = country.treasury; MT.pay(gov); ok(country.treasury === t0 - 25000 && !!MT.expected(gov), "the treasury pays " + (t0 - country.treasury) + " and he comes");
calm(); country.treasury = 100; MT.memory().who[gov] = { like: -22, fear: 0, owes: 0, wrong: null, wrongDay: -99, word: null, asked: -99, no: 0 }; a = MT.answerFor(gov);
ok(a.verdict === "no", "with nothing in the treasury there is nothing to offer him: " + a.verdict);

// ---- the phone: two taps to ask, his answer on the line
calm(); A.hangup();
const cs = A.contacts(); ok(cs[0].id === "police-dispatch" && cs.filter(x=>A.canInvite(x.id))[0].id === "vp" && cs.some((c) => c.id === gov) && cs.some((c) => c.id === "biz:c1") && cs.some((c) => c.id === "reporter"), "the Invite list opens with the Vice President and has the rest: " + cs.map((c) => c.name).slice(0, 4).join(", ") + " ... " + cs.length);
let c = A.call("vp"); ok(c && c.choices.some(x=>x.label==="Invite") && c.choices.some(x=>x.label==="Ask to visit"), "ring him: \"" + c.line + "\" [" + c.choices.map((x) => x.label).join(" / ") + "]");
let r = A.choose("come"); ok(r && r.ok && /\w/.test(r.line) && !!MT.expected("vp"), "he answers on the line: " + r.line); A.hangup();
PS_.cab.general.loyalty = 25; c = A.call("general"); r = A.choose("come");
ok(r && r.pending && A.conv().choices.length === 2, "a sour General asks something first, and the call stays open: " + r.line + " [" + A.conv().choices.map((x) => x.label).join(" / ") + "]");
r = A.choose("pay"); ok(r && r.ok && !!MT.expected("general") && PS_.cab.general.loyalty > 25, "you say it, he comes: " + r.line); A.hangup();
c = A.call("leader:kesh"); ok(c && c.choices.some(x=>x.id==="ambassador" && x.label==="Send me your ambassador") && c.choices.some(x=>x.id==="meet"), "a foreign leader sends his ambassador"); A.hangup();
ok(["sen", "gov", "biz", "gang"].every((k) => { const i = MT.people().find((p) => p.kind === k); const q = A.call(i.id); const has = q && q.choices.some((x) => x.id === "come"); A.hangup(); return has; }), "a senator, a governor, an owner and a boss can all be asked");

// ---- the talk: every choice does something real
function visit(id) { forget(); const q = { id, state: "in" }; return q; }
calm(); L0(70);
v = visit("vp"); ok(MT.menu(v).length === 3 && MT.menu(v).every((o) => o.label.length <= 24), "three answers at a time: " + MT.menu(v).map((o) => o.label).join(" / "));
MT.act(v, "favour"); ok(MT.menu(v).some((o) => o.id === "f:speak"), "work for the Vice President: " + MT.menu(v).map((o) => o.label).join(" / "));
const l0 = PS_.cab.vp.loyalty, sc0 = (pol.scandal = 20), ap0 = Po.approval(); r = MT.act(v, "f:speak");
ok(PS.audit().vpTask === "speak" && PS_.cab.vp.loyalty > l0, "he goes to do it, and likes being asked: " + r.line);
phase += 0.2; tick(3);
ok(!PS.audit().vpTask && pol.scandal < sc0 && news().some((h) => /defends the President/.test(h)), "and comes back with it done: scandal " + sc0 + " -> " + pol.scandal);
PS_.cab.vp.loyalty = 30; v = visit("vp"); PS.vpTask("hill"); PS_.politics.congress = PS_.politics.congress || {}; const im0 = +PS_.politics.congress.impeach || 0; phase += 0.2; tick(3);
ok((+PS_.politics.congress.impeach || 0) > im0, "one who has turned works Congress for himself: impeachment " + im0 + " -> " + PS_.politics.congress.impeach);
calm(); v = visit("biz:c1"); MT.act(v, "favour"); const tr = country.treasury; r = MT.act(v, "f:fund"); if (v.step === "counter") r = MT.act(v, "c:yes");
ok(country.treasury > tr || /tax|\?/.test(r.line), "an owner puts money in the treasury, for a price: " + r.line);
v = visit("reporter"); MT.act(v, "offer"); MT.act(v, "o:money"); ok(country.treasury < 1e9, "money under the table");
const man = { name: "Vince Harrow", pos: new V3(), group: {}, dead: false, job: "chief executive", nameKnown: true };
v = visit("biz:c1"); MT.act(v, "lean"); r = MT.act(v, "l:threat", man); ok(MT.memory("biz:c1").wrong === "threat" && MT.memory("biz:c1").fear > 0, "a threat is remembered: " + r.line);
CBZ.politics.order = () => ({ ok: true, line: "Yes, sir." }); v = visit("biz:c1"); r = MT.act(v, "l:detain", man); ok(r.end && r.how === "detained" && r.agent, "taken away on the spot: \"" + r.agent + "\" / \"" + r.line + "\"");
CBZ.politics.order = () => ({ ok: false, refused: true, line: "Sir, I can't." }); v = visit("biz:c1"); r = MT.act(v, "l:detain", man); ok(r.end && r.how === "stormed", "your agents refuse, and he walks out: \"" + r.agent + "\" / \"" + r.line + "\"");
calm(); PS_.cab.vp.loyalty = 45; v = visit("vp"); MT.act(v, "lean"); r = MT.act(v, "l:resign"); ok(!r.end && !PS.vacant("vp") && /elected/.test(r.line), "ask the Vice President to resign: " + r.line);
tick(1); ok(news().some((h) => /refuses to resign/.test(h)), "which is news");
PS_.cab.vp.loyalty = 75; v = visit("vp"); MT.act(v, "lean"); r = MT.act(v, "l:resign"); ok(r.end && r.how === "resigned" && PS.vacant("vp"), "one who believes in you gives you the letter: " + r.line);
for (let i = 0; i < 8 && !(PS.nominee() && PS.nominee().role === "vp"); i++) nextDay(); ok(PS.nominee() && PS.nominee().role === "vp", "the Chief brings two names for the empty chair: " + (PS.nominee() || {}).line);
v = visit(gov); country.approval = 70; MT.act(v, "offer"); const jb = MT.menu(v).find((o) => o.id === "o:job"); ok(jb && jb.label === "Vice President", "or you offer it across the desk: " + (jb && jb.label));
let hired = false; for (let i = 0; i < 5 && !hired; i++) { v = visit(gov); r = MT.act(v, "o:job"); hired = !PS.vacant("vp"); nextDay(); } ok(hired && PS_.cab.vp.name === "Rosa Quill" && country.office.deputy === "g1", "the governor is your Vice President, and the deputy: " + PS_.cab.vp.name);

// ---- the Vice President turns, or does not
calm(); PS_.cab.vp.loyalty = 55; PS_.cab.vp.trait = null; country.approval = 25; for (let i = 0; i < 14; i++) { country.approval = 25; day++; PS._vpDaily(day); } tick(1);
ok(PS_.cab.vp.loyalty < 30 && news().some((h) => /Vice President .*(counting votes|senior officers)|Vice President's office/.test(h)), "a sinking President loses him: loyalty " + PS_.cab.vp.loyalty.toFixed(0) + ", " + (news().find((h) => /Vice President/.test(h)) || ""));
ok(/chair|signature|ready/.test(PS.vpOpinion()), "and he lets you hear it: " + PS.vpOpinion());
PS_.cab.vp.loyalty = 55; for (let i = 0; i < 14; i++) { country.approval = 62; day++; PS.nudge("vp", 0); PS_.staff.vpUsed = day; PS._vpDaily(day); } ok(PS_.cab.vp.loyalty > 60, "a winning one keeps him: " + PS_.cab.vp.loyalty.toFixed(0));

// ---- the save is plain, and a visit survives it
calm(); MT.ask("vp"); MT.ask("biz:c1"); const js = JSON.stringify(PS_.staff); ok(js.length > 10 && !/"ped"/.test(js), "what is saved is plain data (" + js.length + " bytes)");
const n0 = MT.visits().length; PS_.staff = JSON.parse(js); ok(MT.visits().length === n0 && n0 > 0 && MT.visits().every((q) => q.state === "due"), "after a load the same " + n0 + " people are still on their way");

// ---- text law
const all = said.concat(lines, news()).filter(Boolean);
ok(!all.some((s) => /[—–·•]/.test(s)), "no em dashes or middle dots: " + (all.find((s) => /[—–·•]/.test(s)) || ""));
ok(!all.some((s) => /undefined|null|NaN|\{\w+\}/.test(s)), "no holes in the lines: " + (all.find((s) => /undefined|null|NaN|\{\w+\}/.test(s)) || ""));
const src = readFileSync(path.join(ROOT, "src/city/president_meet.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
ok(!/Math\.random/.test(src), "nothing is a dice roll");
const long = (src.match(/"(?:[^"\\\n]|\\.)*"/g) || []).filter((s) => s.length > 84); ok(!long.length, "every line is short enough to read on a phone: " + long.join(" | "));
// ---- thrown out of office: whoever was on his way stays at home, and it is no snub of yours
{ calm(); const two = MT.people().filter((p) => p.kind === "sen" || p.kind === "gov").filter((p) => (MT.ask(p.id), !!MT.expected(p.id))).slice(0, 2), like = two.map((p) => MT._like(p.id)), n = news().length, exp = two.filter((p) => MT.expected(p.id)).length; CBZ.presidency.emit("ousted", { victim: "You", how: "driven out", why: "the crowd", successor: "Leon Brandt", day }); ok(exp === 2 && two.every((p) => !MT.expected(p.id)) && !MT.visits().length, "thrown out: the " + exp + " who were on their way do not come"); ok(two.every((p, k) => MT._like(p.id) >= like[k] - 0.01) && !news().slice(0, news().length - n).some((h) => /snub|waiting/i.test(h)), "and nobody holds it against you"); }
finish();
function finish() { // A NAME, said to the head of a service (city/sentmen.js has the rest; a stand-in here)
{ let out = [], asked = null; CBZ.sentMen = { heads: () => ({ bureau: "fbi", police: "police" }), out: (r) => out.filter((o) => o.role === r), names: () => [{ id: "rival", name: "A B" }, { id: "biz:c1", name: "C D" }, { id: "reporter", name: "E F" }], ask: (role, id, verb) => { asked = role + " " + id + " " + verb; return { ok: true, line: "My people are leaving now." }; }, callOff: () => { const n = out.length; out = []; return n; } };
  calm(); v = visit("bureau"); MT.act(v, "favour"); ok(MT.menu(v).map((o) => o.label).join() === "Ask the truth,Ask loyalty,Name target", "the head of a service: " + MT.menu(v).map((o) => o.label).join(" / "));
  r = MT.act(v, "f:order"); ok(r.line === "Who?" && MT.menu(v).map((o) => o.label).join() === "A B,C D,More names", "he asks who: " + MT.menu(v).map((o) => o.label).join(" / ")); MT.act(v, "w:more"); ok(MT.menu(v)[0].label === "E F", "somebody else"); MT.act(v, "w:biz:c1"); ok(MT.menu(v).length === 3 && MT.menu(v)[1].id === "h:kill" && MT.menu(v).every((o) => o.label.length <= 24), "and what: " + MT.menu(v).map((o) => o.label).join(" / "));
  r = MT.act(v, "h:kill"); ok(asked === "bureau biz:c1 kill" && r.line === "My people are leaving now.", "and he answers: " + r.line); out = [{ role: "bureau", state: "drive", result: null }]; MT.act(v, "again"); MT.act(v, "favour"); ok(MT.menu(v)[2].label === "Call them off", "while they are on the road: " + MT.menu(v)[2].label); r = MT.act(v, "f:calloff"); ok(/turning/.test(r.line) && !out.length, r.line);
  v = visit("treasury"); MT.act(v, "favour"); ok(!MT.menu(v).some((o) => o.id === "f:order"), "the Treasury has nobody to send"); CBZ.sentMen = null; }
// WHAT YOU HAD DONE, AND WHO KNOWS IT (city/known.js), with the real politics and the real visitors
{ page(CBZ, ["src/city/known.js"]); const KN = CBZ.known, P2 = CBZ.politics, con = P2.congress(), sit = con.members.filter((m) => m.status === "sitting"), sen = sit[0], mkp = (o) => Object.assign({ pos: { x: 0, y: 0, z: 0 }, nameKnown: true, group: {} }, o), cost = [];
  for (const t of [mkp({ name: "Dale Morrow", job: "plumber" }), mkp({ name: sen.name, _sid: sen.sid, _congress: sen.sid, job: "senator" })]) { const a0 = P2.approval(), s0 = pol.scandal; KN.claim(t); t.dead = true; P2.onDeath(t, { attacker: { name: "Agent" } }); KN.deed({ verb: "kill", how: "killed", ped: t, by: "president", inst: "ss", act: true }); cost.push([a0 - P2.approval(), pol.scandal - s0]); }
  ok(cost[1][0] > cost[0][0] && cost[1][1] > cost[0][1] && cost[1][1] > 1, "killed on your order: a plumber costs " + cost[0][0].toFixed(1) + " points, a senator " + cost[1][0].toFixed(1) + " (she cost nothing)"); ok(P2.congress().members.find((m) => m.sid === sen.sid).status === "dead", "and her seat is empty");
  calm(); const other = MT.people().find((p) => p.kind === "sen"), biz = MT.people().find((p) => p.kind === "biz"), f0 = MT._fear(other.id), b0 = MT._fear(biz.id); const r1 = KN.of(sen.sid); ok(!!r1 && !r1.known && MT._fear(other.id) === f0, "nobody saw it: the other senators are not more afraid"); r1.known = "seen"; r1.knownDay = r1.day = day; const f1 = MT._fear(other.id), b1 = MT._fear(biz.id);
  ok(f1 - f0 > 12 && f1 - f0 > (b1 - b0) * 1.3, "it is known: a senator is " + (f1 - f0).toFixed(0) + " more afraid of you, a businessman " + (b1 - b0).toFixed(0)); const r2 = KN.note({ id: "sen:zz", name: "Ida Cole", kind: "sen", notable: 0.7, verb: "kill", how: "killed", known: "seen", day: day, knownDay: day }), an = MT.answerFor(other.id); ok(an.verdict === "no" && /I read what happened to (Cole|\w+)/.test(an.line), "a second one, and he does not come: " + an.line); KN.book().length = 0; ok(Math.abs(MT._fear(other.id) - f0) < 0.01, "and with the record it is gone again"); }
console.log((fails ? "PRES-MEET: FAIL " : "PRES-MEET: OK ") + passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0); }

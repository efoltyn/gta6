#!/usr/bin/env node
/* ============================================================
   tools/removal-check.mjs: how long it takes to put a President out (city/removal.js).
   Plain node. The real presidency.js, politics.js, president_staff.js, newsroom.js and removal.js in a stub country.
   Shoots people as President and lets the clock run: every line of what he is told is printed with its minute (V=1).
     1. no killing, however bad, takes the office inside six minutes; murder ends in removal when he does nothing
     2. three calls about one body are one body; a gunman who came for him is no crime
     3. one death can be survived with work, and is not without; he can resign; the cabinet can put him out, or fall short
     4. a case survives a save; a dictator has no Congress; every line is clean text
   Exit 0 = ok.
============================================================ */
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0; const ok = (c, m) => { if (c) { passes++; if (process.env.V) console.log("  ok   " + m); } else { fails++; console.log("  FAIL " + m); } };

function world(o = {}) {
  const upd = [], daily = [], heard = []; let T = 0, day = 1; const player = { pos: { x: 0, y: 0, z: 0 }, dead: false, gender: o.gender || "m" };
  const rec = { id: "republic", kind: "country", name: "the Republic", approval: o.approval ?? 52, treasury: 4e5, taxRate: 0.1, govType: o.gov || "democracy", office: { holder: "player", deputy: "vp1", termDay: 99 } }, pol = { scandal: 0 };
  const names = ["Ada Okafor", "Ben Reyes", "Cy Lindqvist", "Dee Moreau", "Eli Castell", "Fay Ashford", "Gus Maddox", "Hal Novak"]; let k = 0;
  const C = { game: { mode: "city", state: "playing", cityWorld: {} }, player, CONFIG: {}, seed: 7, now: 0, onUpdate: (n, f) => upd.push([n, f]), onAlways() {}, onThird() {}, onNewDay: f => daily.push(f), economyMode: () => true, city: { playerActor: player }, cityPeds: [],
    worldDay: () => day, PACE_DAY_SECONDS: 150, dayCycleSeconds: () => 2880, paceWords: n => "in " + Math.max(1, Math.round(n * 1.25)) + " hours", hash01: () => 0.5, cityWorldEnsure: () => ({ politics: pol }), cityWorldCommit() {}, cityMintName: () => names[k++ % names.length], cityPedStash: q => { q._sid = "m" + k++; },
    gov: { holds: () => rec.office.holder === "player" ? { kind: "country", id: "republic", rec, title: "President" } : null, tyranny: () => 0 }, polity: { get: i => i === "republic" ? rec : null, list: q => q === "country" ? [rec] : [] },
    officials: { PLAYER_SID: "player", titleFor: () => "President", identityOf: s => ({ name: names[s.length % 8] }) }, cityZoneAt: () => ({ name: "Downtown" }), cityAddStars: n => heard.push([T, "STARS", String(n)]),
    phoneNotify: q => heard.push([T, q.from || q.app, q.text]) };
  const W = vm.createContext({ CBZ: C, window: null, console, performance, setTimeout: () => 0, setInterval: () => 0, clearInterval() {}, THREE: new Proxy(function () {}, { get: (t, p) => p === Symbol.toPrimitive ? () => 0 : W.THREE, apply: () => W.THREE, construct: () => ({}) }) }); W.window = { CBZ: C, THREE: W.THREE, addEventListener() {} };
  for (const f of ["presidency", "politics", "president_staff", "newsroom", "removal"]) vm.runInContext(readFileSync(path.join(ROOT, "src/city", f + ".js"), "utf8"), W, { filename: f });
  C.presidentOffice = { news: (h, q) => heard.push([T, "NEWS", h + (q && q.sub ? " | " + q.sub : "")]), whip: () => "Gil Tanaka", offer: m => { heard.push([T, "CALL " + m.who.name, m.line]); const a = o.answer && o.answer(m); if (a) { heard.push([T, "you", m[a].label]); if (m[a].run) m[a].run(); heard.push([T, m.who.name, m[a].reply]); } else m.ifIgnored && m.ifIgnored(); return m.id; } };
  C.presidency.on("impeach", e => C.presidentOffice.news(e.headline, { sub: e.sub }));
  // (what the staff rings about on any other day is not this check's business)
  const off = C.presidentOffice.offer; C.presidentOffice.offer = m => /^removal/.test(m.id) ? off(m) : null;
  const tick = s => { for (let e = 0; e < s; e += 0.25) { T += 0.25; C.now += 250; if (Math.floor(T / 150) + 1 > day) { day++; for (const f of daily) f(day); } for (const [n, f] of upd) if (n === 38.79 || n === 38.78) f(0.25); } };
  const shoot = (n, cop, q = {}) => { for (let i = 0; i < n; i++) { const p = Object.assign({ pos: { x: 6 + i, y: 0, z: 6 }, dead: true }, q); if (C.removal.body(p, { cop, armed: !!q.armed })) for (let c = 0; c < (q.calls || 1); c++) C.presidency.onPresidentialCrime({ type: cop ? "_copkill" : "murder", kill: true, copKill: !!cop, stars: 4, x: p.pos.x, z: p.pos.z }); } };
  C.presidency.begin && C.presidency.begin({ stay: true }); C.politics.congress();
  const inn = () => rec.office.holder === "player", until = (max = 3600) => { const t0 = T; while (inn() && C.removal.on() && T - t0 < max) tick(1); return (T - t0) / 60; };
  return { C, rec, pol, heard, tick, shoot, until, inn, T: () => T, show(t) { if (process.env.V) { console.log("\n== " + t); for (const h of heard) console.log("  " + (h[0] / 60).toFixed(1).padStart(5) + "  " + h[1] + ": " + h[2]); } } };
}
const first = m => "yes";

{ const w = world(); w.shoot(2); const m = w.until(); w.tick(500); w.show("two people, he does nothing"); ok(!w.inn(), "two dead and no answer: he is out"); ok(m > 14 && m < 26, "it takes " + m.toFixed(1) + " minutes"); ok(w.heard.some(h => h[1] === "STARS"), "and then the police want him"); ok(w.C.removal.state() === null, "the case is closed"); }
{ const w = world(); w.shoot(1, true); const m = w.until(); w.show("one officer"); ok(!w.inn() && m > 14, "one officer dead: out after " + m.toFixed(1)); }
{ const w = world(); for (let i = 0; i < 12; i++) { w.shoot(2, i % 3 === 0); w.tick(8); } ok(w.inn(), "twenty-four dead in a minute and a half: still President"); const m = w.until() + 1.6; w.show("a massacre"); ok(!w.inn(), "and then he is out"); ok(m > 6, "a massacre takes " + m.toFixed(1) + " minutes"); }
{ const w = world(); for (let i = 0; i < 120 && w.inn(); i++) { w.shoot(1); w.tick(10); } const m = w.T() / 60; w.show("he does not stop"); ok(m > 6, "one every ten seconds: " + m.toFixed(1) + " minutes"); }
{ const w = world(); w.shoot(1, false, { calls: 6 }); ok(w.C.removal.state().dead === 1, "six calls about one body are one body"); const s = w.pol.scandal; w.C.presidency.onPresidentialCrime({ type: "murder", kill: true, stars: 4, x: 6, z: 6 }); ok(w.pol.scandal === s, "and cost him once"); }
{ const w = world(); w.shoot(3, false, { armed: true, rage: w.C.player }); ok(!w.C.removal.state(), "gunmen who came for him are no case"); w.shoot(1, false, { armed: true, rage: w.C.player, organization: "state" }); ok(!!w.C.removal.state(), "his own agent is"); }
{ const w = world({ approval: 55, answer: first }); w.shoot(1); let n = 0; w.C.onceA = 0; while (w.inn() && w.C.removal.on() && n++ < 3000) { w.tick(1); if (n % 240 === 0) { w.pol.scandal = Math.max(0, w.pol.scandal - 6); const c = w.C.presidency.politicsStore().congress; c.impeach = Math.max(0, c.impeach - 16); } } w.show("one death, and he works for it"); ok(w.inn(), "one death, answered, and he works the Hill: he stays"); }
{ const w = world({ answer: m => /letter you can sign/.test(m.line) ? "no" : "yes" }); w.shoot(3); w.until(); w.tick(700); w.show("he resigns"); ok(!w.inn(), "he can resign"); }
{ const w = world(); for (const r of w.C.presidency.CABINET_ROLES) w.C.politics.personLoyalty(r.key, 39); w.shoot(6); w.shoot(2, true); w.until(); w.show("a cabinet of friends"); ok(w.heard.some(h => /falls short/.test(h[2])), "a loyal cabinet does not sign"); ok(!w.inn(), "the Senate does it all the same"); }
{ const w = world(); w.shoot(2); w.tick(400); const s = JSON.stringify(w.C.presidency.serialize()); w.C.presidency.apply(JSON.parse(s)); const q = w.C.removal.state(); ok(q && q.dead === 2, "a save keeps the case"); w.until(); ok(!w.inn(), "and it goes on"); }
{ const w = world({ gov: "dictatorship" }); w.shoot(5); w.tick(1800); ok(w.inn() && !w.C.removal.state(), "no Congress, no case: that is for his generals"); }
{ const w = world({ gender: "f", answer: first }); w.shoot(9); w.shoot(1, true); w.until(); w.tick(600); w.show("Madam President"); ok(!w.heard.some(h => /\bsir\b|—|undefined|NaN|\bno people\b|  /.test(h[2])), "clean words, and she is no sir"); }
console.log(passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);

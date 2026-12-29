/* net/netnation.js and net/netterms.js between three machines in one room: one set of countries, seats anybody can
   hold, what a guest does to a country done by the host, and nobody's own world written over by a visit.
     node tools/test-netnation.mjs */
import fs from "fs"; import vm from "vm";
const R = new URL("../src/", import.meta.url), src = f => fs.readFileSync(new URL(f, R), "utf8");
let pass = 0, fail = 0; const t = (n, ok, x) => { ok ? pass++ : (fail++, console.log("FAIL " + n, x === undefined ? "" : JSON.stringify(x))); };
const wait = [], ROOM = { all: [], host: 1 };
function machine(id, name, money) {
  const H = {}, E = {}, always = []; let NOW = 0;
  const g = { mode: "city", state: "playing", cash: money, cityWorld: null }, mk = (id, kind, name) => ({ id, kind, name, treasury: 50000, taxRate: 0.1, govType: "democracy", approval: 50, office: { holder: "npc:" + id, deputy: null } });
  const recs = { republic: mk("republic", "country", "the Republic"), frontier1: mk("frontier1", "city", "Rivergate"), frontier2: mk("frontier2", "city", "Coldwater") }; let hyd = null;
  const IX = ["republic", "frontier1", "frontier2"], wars = [];
  const C = { game: g, player: { pos: { x: 0, y: 0, z: 0 } }, onAlways: (o, f) => always.push(f), onUpdate() {}, city: { note: s => C.notes.push(s), addCash: n => { g.cash += n; } }, notes: [], news: [], rung: [], phoneNotify: o => C.news.push(o.text), cityWorldEnsure: () => g.cityWorld, cityWorldCommit() { g.cityWorld.polity = C.polity.serialize(); C.saved = JSON.parse(JSON.stringify(g.cityWorld)); },
    hash01: (a, b, s) => { const v = Math.sin(a * 12.9 + b * 78.2 + s) * 43758.5; return v - Math.floor(v); }, worldDay: () => C.day_, day_: 4, dayCount: () => C.day_, paceTime: () => 0.4,
    polity: { list: k => Object.values(recs).filter(r => r.kind === k), get: i => recs[i], serialize: () => ({ v: 1, day: C.day_, rec: JSON.parse(JSON.stringify(recs)) }), apply(o) { for (const k in o.rec) Object.assign(recs[k], JSON.parse(JSON.stringify(o.rec[k]))); } },
    officials: { PLAYER_SID: "player", reseat: i => { recs[i].office.holder = "npc:new"; }, identityOf: s => ({ name: String(s) }) },
    polwar: { wars, serialize: () => ({ wars: JSON.parse(JSON.stringify(wars)) }), apply(o) { wars.length = 0; wars.push(...(o.wars || [])); }, activeWarFor: i => wars.find(w => !w.ended && w.sides.includes(i)), declareWar(a, b) { wars.push({ id: wars.length, sides: [a, b], fronts: [] }); return true; }, makePeace(i) { const q = wars.find(z => !z.ended && z.sides.includes(i)); if (!q) return null; q.ended = 1; return { loser: q.sides[1] }; }, militaryOf: () => ({ troops: 100, jets: 6 }), allWars: () => wars.filter(w => !w.ended) },
    messages: { in: d => C.rung.push({ line: d.text, choices: d.choices, id: d.id }) }, sfx() {} };
  const F = C.frontier = { on: true, places: [["Juniper", 0, 0], ["Rivergate", 1, 1], ["Coldwater", 2, 2]], townId: i => IX[i], realm: { N: 3, id: i => IX[i], index: s => IX.indexOf(s), name: i => ["the Republic", "Rivergate", "Coldwater"][i], short: i => ["Juniper", "Rivergate", "Coldwater"][i], money: i => recs[IX[i]].treasury, row: i => g.cityWorld.realm.r[i], book: () => g.cityWorld.realm, head: i => i, holds: () => [], allied: (a, b) => g.cityWorld.realm.pact.includes(a + "|" + b), likes: () => 0, sour() {}, income: () => 9000, yours: i => recs[IX[i]].office.holder === "player",
    ruler: i => { const h = recs[IX[i]].office.holder; return h === "player" ? { you: true, name: "you" } : { name: String(h).replace(/^net:/, "") }; }, pay(i, n) { if (recs[IX[i]].treasury < n) return false; recs[IX[i]].treasury -= n; return true; }, earn(i, n) { recs[IX[i]].treasury += n; }, put() { return 0; }, ally(a, b, on) { const P = g.cityWorld.realm.pact, k = Math.min(a, b) + "|" + Math.max(a, b); if (on === false) { const n = P.indexOf(k); if (n >= 0) P.splice(n, 1); } else P.push(k); return true; } },
    moves: { mine: () => IX.findIndex(k => recs[k].office.holder === "player"), may: () => "", act(k, a, b) { if (k === "war") C.polwar.declareWar(IX[a], IX[b]); return true; } } };
  const net = C.net = { active: true, id, name, get hostId() { return ROOM.host; }, players: new Map(), isHost: () => net.active && net.id === ROOM.host, guest: () => net.active && net.id !== ROOM.host, on: (k, f) => (H[k] = H[k] || []).push(f), onEv: (k, f) => (E[k] = E[k] || []).push(f), emit: (k, m) => (H[k] || []).forEach(f => f(m)), hear: m => (E[m.e] || []).forEach(f => f(m)), sendTo: () => false, chat() {},
    sendEv(o) { const s = JSON.stringify(Object.assign({}, o, { t: "ev", id })); C.sent = (C.sent || 0) + s.length; for (const q of ROOM.all) if (q.net !== net && q.net.active && net.active) wait.push(() => q.net.hear(JSON.parse(s))); } };
  g.cityWorld = { version: 2, mine: name, realm: { v: 1, day: 4, r: { 0: { over: null }, 1: { over: null }, 2: { over: null } }, pact: [], eyes: { of: name } }, laws: { c: {} }, chair: { t: { 1: { s: "yours" } } } };
  C.recs = recs; C.tick = (n = 1) => { while (n--) { NOW += 2100; if (g.cityWorld !== hyd) { hyd = g.cityWorld; if (hyd.polity) C.polity.apply(hyd.polity); if (hyd.war) C.polwar.apply(hyd.war); } always.forEach(f => f(2.1)); } };
  const ctx = vm.createContext({ window: { CBZ: C }, CBZ: C, console, performance: { now: () => NOW }, setTimeout: f => wait.push(f), Math, JSON });
  for (const f of ["city/terms_read.js", "city/laws.js", "city/terms.js", "net/netnation.js", "net/netterms.js"]) vm.runInContext(src(f), ctx, { filename: f }); ROOM.all.push(C); return C;
}
const flow = () => { let n = 0; while (wait.length && n++ < 5000) wait.shift()(); }, turn = (n = 1) => { while (n--) { for (const q of ROOM.all) { q.tick(); flow(); } } };
const A = machine(1, "Ada", 90000), B = machine(2, "Bo", 4000), D = machine(3, "Cy", 500);
for (const q of ROOM.all) for (const p of ROOM.all) if (p !== q) q.net.players.set(p.net.id, { name: p.net.name });
A.recs.republic.office.holder = "player"; A.recs.frontier1.treasury = 77000; B.recs.frontier1.treasury = 11; B.game.cityWorld.laws.own = 1; B.recs.frontier2.office.holder = "player"; B.cityWorldCommit();
turn(3);
t("the guest has the host's treasuries", B.recs.frontier1.treasury === 77000, B.recs.frontier1.treasury);
t("the host's chair is somebody else's to him", B.recs.republic.office.holder === "net:Ada", B.recs.republic.office);
t("what he held at home he does not hold here", B.recs.frontier2.office.holder !== "player", B.recs.frontier2.office);
t("visiting", B.netNation.visiting() && !A.netNation.visiting());
const own = JSON.parse(JSON.stringify(B.game.cityWorld)); t("saved is his own world", own.polity.rec.frontier1.treasury === 11 && own.laws.own === 1 && own.chair.t[1].s === "yours", own.polity && own.polity.rec.frontier1.treasury);
t("whose country", B.netNation.countryOf(1) === "republic" && A.netNation.countryOf(2) === null);
// he wins a town
B.recs.frontier1.office.holder = "player"; turn(3);
t("a seat won by a guest is his for everybody", A.recs.frontier1.office.holder === "net:Bo" && D.recs.frontier1.office.holder === "net:Bo" && B.recs.frontier1.office.holder === "player", [A.recs.frontier1.office, D.recs.frontier1.office, B.recs.frontier1.office]);
t("it is in the paper", A.news.some(s => /Bo is Mayor of Rivergate/.test(s)) && D.news.some(s => /Bo is Mayor/.test(s)), [A.news, D.news]);
B.recs.frontier1.taxRate = 0.03; turn(2); t("his tax is the tax", A.recs.frontier1.taxRate === 0.03 && D.recs.frontier1.taxRate === 0.03, [A.recs.frontier1.taxRate, D.recs.frontier1.taxRate]);
B.recs.frontier2.taxRate = 0.5; turn(2); t("another's tax is not his to set", A.recs.frontier2.taxRate === 0.1 && B.recs.frontier2.taxRate === 0.1, [A.recs.frontier2.taxRate, B.recs.frontier2.taxRate]);
B.laws.tariff("frontier1", "foreign", "country", 20); turn(2); t("his tariff stands at the host's", A.laws.any("frontier1"), A.game.cityWorld.laws);
B.frontier.realm.pay(1, 7000); turn(2); t("what he pays out of his treasury is gone from it", A.recs.frontier1.treasury === 70000 && B.recs.frontier1.treasury === 70000, [A.recs.frontier1.treasury, B.recs.frontier1.treasury]);
// two rulers
B.polwar.declareWar("frontier1", "republic"); turn(2); t("war between two players", A.polwar.activeWarFor("republic") && D.polwar.activeWarFor("republic"), A.polwar.wars);
const P1 = A.terms.player(2); let r = A.netTerms.offer("$9,000 from the treasury and we have peace", P1, A.terms.you()); flow(); t("an offer of peace is in the other one's messages", r.wait && B.rung.length === 1, [r, B.rung.length]);
t("he reads what he gets", /You get: \$9,000/.test(B.rung[0].line), B.rung[0].line); const y = B.rung[0].choices[0].run(); flow(); turn(2);
t("accepted: the war is over for all", y.ok && !A.polwar.activeWarFor("republic") && !D.polwar.activeWarFor("republic"), [y, A.polwar.wars]);
t("the money went from treasury to treasury", A.recs.republic.treasury === 41000 && A.recs.frontier1.treasury === 79000, [A.recs.republic.treasury, A.recs.frontier1.treasury]);
// two people, their own pockets
r = B.netTerms.offer("$1,500 for you", B.terms.player(3), B.terms.you()); flow(); t("a friend is asked", D.rung.length === 1, D.rung.length); D.rung[0].choices[0].run(); flow(); t("cash from hand to hand", B.game.cash === 2500 && D.game.cash === 2000, [B.game.cash, D.game.cash]);
r = D.netTerms.offer("$90,000 for you", D.terms.player(2), D.terms.you()); t("nobody promises what he has not got", !r.ok, r);
B.netTerms.offer("give me $500", B.terms.player(3), B.terms.you()); flow(); D.rung[1].choices[1].run(); flow(); t("no is no", B.game.cash === 2500 && D.game.cash === 2000 && B.notes.some(s => /says no/.test(s)), B.notes);
// the law, on a player
D.cityAddStars = n => { D.game.wanted = (D.game.wanted | 0) + n; }; D.city.clearWanted = () => { D.game.wanted = 0; };
{ const y = B.terms.you(), q = B.terms.read("Arrest Cy", y, y), d = B.terms.decree(q.c, y); flow(); t("a mayor who is a player has another one looked for", d.ok && D.game.wanted === 3, [q.c, d, D.game.wanted]); }
{ const y = D.terms.you(), q = D.terms.read("Arrest Bo", y, y), d = D.terms.decree(q.c, y); flow(); t("who rules nothing has nobody arrested", !d.ok, d); }
B.netTerms.offer; D.netTerms.offer("$300 and you let Cy go", D.terms.player(2), D.terms.you()); flow(); { const k = B.rung[B.rung.length - 1]; k.choices[0].run(); flow(); t("a price for his freedom, paid, and he is free", !D.game.wanted && D.game.cash === 1700 && B.game.cash === 2800, [k.line, D.game.wanted, D.game.cash, B.game.cash]); }
// home again
B.net.active = false; B.net.emit("_offline", {}); B.tick(2); t("at home everything is as he left it", B.recs.frontier1.treasury === 11 && B.recs.frontier2.office.holder === "player" && B.game.cityWorld.laws.own === 1 && B.game.cityWorld.mine === "Bo", [B.recs.frontier1.treasury, B.recs.frontier2.office]);
turn(1); const sent = A.sent; turn(5); t("nothing new, nothing sent", A.sent - sent < 1200, A.sent - sent);
console.log((fail ? "FAILED" : "ok") + " netnation: " + pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);

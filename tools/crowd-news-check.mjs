/* DOES THE NEWS SAY HOW MANY DIED? (src/city/newsroom.js) The whole game without a screen: the crowd before the White House is
   killed in every way there is, and the number the news ends on is held against the bodies.
     node --max-old-space-size=6000 tools/crowd-news-check.mjs [--gang] [--citizen] */
import { loadGame, startRun } from "./lib/city-node.mjs";
const gang = process.argv.includes("--gang"), citizen = process.argv.includes("--citizen"); let bad = 0;
globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} bezierCurveTo() {} quadraticCurveTo() {} ellipse() {} addPath() {} };
const G = loadGame({ device: "desktop", frontier: !gang }), C = G.CBZ, P = C.player;
const ok = (n, v, x) => { if (!v) bad++; G.print(v ? "  ok " : "  BAD", n, x === undefined ? "" : typeof x === "string" ? x : JSON.stringify(x)); };
await startRun(G, { origin: citizen ? gang ? "barfly" : "hustler" : "president" }); if (citizen) { const t = C.presidency.site().gate; C.cityHour(10); P.pos.set(t.x + 40, C.floorAt(t.x + 40, t.z + 40), t.z + 40); } await G.play(citizen ? 240 : 120);
const heard = [], phone = [], pn = C.phoneNotify; C.phoneNotify = (o) => { if (o && o.app === "news") phone.push(o.text); return pn(o); };
C.news.on((s) => { if (/kill|dead|shot|struck|drives|injur|blast|explos/i.test(s.h)) heard.push(s.tag + " | " + s.h); });
// every body, once: the crowd's rows, and whoever walks the street
let extra = 0, cops = 0; const kp = C.cityKillPed; C.cityKillPed = function (p) { const was = !p || p.dead, r = kp.apply(this, arguments); if (!was && p.dead && !p._mob) extra++; return r; };
const hc = C.cityHurtCop; C.cityHurtCop = function (p) { const was = !p || p.dead, r = hc.apply(this, arguments); if (!was && p.dead && !p._mob) { extra++; cops++; } return r; };
const S = C.crowds, rows = S.S, t0 = S.toll().dead, dead = () => S.toll().dead - t0 + extra;
const M = C.mob.list().filter((m) => m.agents > 20).sort((a, b) => b.agents - a.agents)[0]; if (!M) { G.print("no crowd", C.mob.list().length); process.exit(1); }
const m = C.mob.group ? M : M, mid = () => { let x = 0, z = 0, n = 0; for (let r = 0; r < S.hi(); r++) if (rows.life[r] === S.ALIVE && Math.hypot(rows.wx[r] - at.x, rows.wz[r] - at.z) < 260) { x += rows.wx[r]; z += rows.wz[r]; n++; } return n ? { x: x / n, z: z / n, n } : null; };
let at = { x: M.x != null ? M.x : C.presidency.site().gate.x, z: M.z != null ? M.z : C.presidency.site().gate.z }; const go = async (x, z, n) => { P.pos.set(x, C.floorAt(x, z), z); P.hp = 100; P.dead = false; await G.play(n || 2); };
let q = mid(); G.print("crowd", JSON.stringify(q)); await go(q.x + 14, q.z, 30);
const near = (n) => { const L = []; for (let r = 0; r < S.hi(); r++) if (rows.life[r] === S.ALIVE) L.push([Math.hypot(rows.wx[r] - P.pos.x, rows.wz[r] - P.pos.z), r]); return L.sort((a, b) => a[0] - b[0]).slice(0, n).map((a) => a[1]); };
const heal = () => { P.hp = 100; P.dead = false; C.game.wanted = Math.min(C.game.wanted, 2); };
// three rounds every tenth of a second, at whoever is nearest: a rifle on automatic into a crowd
const gun = async (n) => { for (let i = 0; i < n; i++) { for (const r of near(3)) S.shoot(r, { head: i % 3 === 0, cal: 1.2, byPlayer: true, cause: "gunfire", fromX: P.pos.x, fromZ: P.pos.z }); await G.play(3); heal(); } };
const said = (tag) => { const L = C.news.stories().filter((s) => s.casualties || /^(mass|inc|pres):/.test(s.tag || "")).map((s) => s.tag + " | " + s.h); G.print("   ", tag, "dead", dead(), "| news now:", JSON.stringify(L)); return L; };
const line = async (n) => { q = mid(); if (q) await go(q.x + 6, q.z + 6, 2); };
await gun(30); said("a rifle"); await line(2); await gun(20); said("they ran, he followed");
for (let i = 0; i < 4; i++) { const r = near(1)[0]; if (r == null) break; await go(rows.wx[r] + 14, rows.wz[r], 1); const q = near(1)[0]; C.cityExplosion(rows.wx[q], rows.wz[q], { power: 1, radius: 7, byPlayer: true }); await G.play(12); heal(); } said("and grenades");
for (let i = 0; i < 12; i++) { const r = near(1)[0]; if (r == null) break; await go(rows.wx[r] + 3, rows.wz[r], 1); S.runOver(rows.wx[r], rows.wz[r], 1.8, 16, { byPlayer: true }); await G.play(3); heal(); } said("and a car");
await G.play(480); const L = said("a while later"), n = dead(), words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const num = (h) => { const a = (h.match(/kill\w* (?:a |an )?([\d,]+|\w+)|([\d,]+|\w+) people killed|([\d,]+|\w+) (?:people )?(?:are )?dead/i) || []).slice(1).find(Boolean); return !a ? 0 : /\d/.test(a) ? +a.replace(/,/g, "") : Math.max(0, words.indexOf(a.toLowerCase())); };
const top = Math.max(0, ...L.map(num)); // (whom somebody else shot or ran over in those minutes has a story of his own)
const others = C.news.stories().filter((q) => q.casualties && q.dead < top).reduce((a, q) => a + q.dead, 0);
ok("the news has the number", Math.abs(top + others - n) <= Math.max(1, n * 0.02) && others <= 3, [top, "and by others", others, "of", n, "officers among them", cops]);
const posts = C.holler._.B().posts.filter((p) => p.a === "news" && /kill|dead|shoot/i.test(p.x)).map((p) => p.x), T = C.removal.state(); G.print("Holler, News One:\n  " + posts.join("\n  ")); G.print("the case against him", JSON.stringify(T && { step: T.step, dead: T.dead, cops: T.cops }));
ok("News One has posted no smaller number", posts.length > 0 && posts.filter(num).every((x) => num(x) >= n * 0.9), posts.map(num)); ok("the phone ended on it", num(phone.at(-1) || "") >= n * 0.9, phone);
if (!citizen) ok("one by one they are no stories", !C.news.stories().some((q) => /^The President kills/.test(q.h)));
G.print("phone:\n  " + phone.join("\n  ")); G.print("heard:\n  " + heard.slice(-25).join("\n  "));
G.print(G.errors.length, "errors", G.errors.slice(0, 3).join("\n").slice(0, 500)); G.print(bad ? bad + " BAD" : "all well"); process.exit(bad ? 1 : 0);

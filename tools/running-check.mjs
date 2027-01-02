/* RUNNING FOR OFFICE BY SAYING SO (src/city/running.js), in the whole game without a screen.
     node --max-old-space-size=6000 tools/running-check.mjs [--gang] */
import { loadGame, startRun } from "./lib/city-node.mjs";
const gang = process.argv.includes("--gang"); let bad = 0;
globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} bezierCurveTo() {} quadraticCurveTo() {} ellipse() {} addPath() {} };
const G = loadGame({ device: "desktop", frontier: !gang }), C = G.CBZ, g = C.game;
const ok = (n, v, x) => { if (!v) bad++; G.print(v ? "  ok " : "  BAD", n, x === undefined ? "" : typeof x === "string" ? x : JSON.stringify(x)); };
await startRun(G, { origin: gang ? "barfly" : "hustler" }); await G.play(200); g.playerName = "Sam Reed";
const R = C.running, H = C.holler, say = (t) => R.announce(t, false), kind = (t) => { const a = say(t); return a ? a.say : null; };
for (const t of ["I'm running for president", "im running for president", "I am officially running for President!", "i’m gonna run for president", "elect me president", "Running for president", "I want to be the next president", "I will run for the White House"]) ok(t, /^You run for president/.test(kind(t) || ""), kind(t));
for (const t of ["I'm running for mayor", "vote me for mayor"]) ok(t, /^You run for mayor of/.test(kind(t) || ""), kind(t));
ok("governor", /governor of/.test(kind("I'm running for governor") || ""), kind("I'm running for governor")); ok("senate", /Senate/.test(kind("I'm running for the Senate") || ""), kind("I'm running for the Senate"));
for (const t of ["Should I run for president?", "I'm not running for president", "I'm running late", "the president is a clown", "I am not going to run for president", "I will never run for mayor", "I'm dropping out of the race"]) ok("nothing: " + t, say(t) === null, say(t));
// nothing in his pocket, and nowhere near a board
g.cash = 0; C.player.pos.x += 300; const w = H.write("I'm running for president"); ok("posted", w.ok && (w.post || w.wait), w.why); let n = R.now(); ok("on the ballot for president", n && n.id === "republic" && n.pct > 0, n && [n.pct, n.when, n.rivalName]); ok("for nothing", g.cash === 0, g.cash);
ok("and again is only a post", say("I'm running for president") === null); ok("one race at a time", !H.write("I'm running for mayor").ok, say("I'm running for mayor"));
await G.play(60);
g.cash = 30000; const a = n.pct, want = R.adPoints(20000), p1 = R.advertise(20000); ok("ads for $20,000", p1.ok && g.cash === 10000, p1); ok("the next ones are worth less", R.adPoints(20000) < want, [want, R.adPoints(20000)]); ok("no more than he has", !R.advertise(10001).ok); const p2 = R.advertise(137); ok("any sum", p2.ok && g.cash === 9863 && R.spent() === 20137, R.spent()); n = R.now(); ok("more would vote for him", n.pct >= a, [a, n.pct]);
ok("what Nora offers", R._nora().choices.length > 0, R._nora().choices.map((c) => c.label)); R._nora().choices[0].run(); const b = R._nora().choices.find((c) => c.label === "Buy ads"); ok("Nora sells ads", b && b.run().choices.length > 1, b && b.run().choices.map((c) => c.label));
// left and taken up again
C.cityContinueSave ? C.cityContinueSave() : C.cityWorldCommit(); const k = JSON.parse(JSON.stringify(g.cityWorld)); ok("the campaign is kept", k.bid && k.bid.spent === 20137, k.bid); G.print("  run kept:", Object.keys(k).filter((q) => JSON.stringify(k[q] || "").includes('"onBallot":true')));
const up = k.bid && k.bid.up; g.cityWorld = k; await G.play(90); ok("and there again after Continue", R.spent() === 20137 && up > 0 && C.cityAdBoards.filter((b) => b.campaign === "me").length > 0, [up, R.spent(), C.cityAdBoards.filter((b) => b.campaign === "me").length]);
await G.play(30); const q = H.write("I'm dropping out"); ok("out again", q.ok && (!R.now() || R.now().sitting), R.now());
const m = H.write("I'm running for mayor"); n = R.now(); ok("mayor", m.ok && n && n.rec.kind === "city", m.why || n && [n.kind, n.rec.name, n.pct]); const pts = R.advertise(600); ok("ads in a town", pts.ok, pts);
G.print(G.errors.length, "errors", G.errors.slice(0, 4).join("\n").slice(0, 900)); G.print(bad ? bad + " BAD" : "all well"); process.exit(bad ? 1 : 0);

#!/usr/bin/env node
/* tools/frontier-chase-live.mjs — THE CHASE'S OTHER ENDINGS, IN THE REAL WORLD.

   tools/frontier-crime-live.mjs plays the robbery that ends in a motel room.
   This plays, in the same booted Frontier (tools/lib/city-node.mjs), what that
   one does not get to:

     envelope   a day goes by, and the owner has put your money by, out of his
                own drawer and safe: what it gained is what they lost
     car        a thief gets to a car, really drives it, and leaves it when it
                is wrecked, with the money still on him
     away       nobody comes after him: he is gone, the money with him, and the
                owner thinks less of you
     fight      a thief with the nerve for it, cornered, turns and shoots; hurt,
                he gives it up, and the money is yours to take back

   Slow and heavy: ONE at a time.
   Usage: node --max-old-space-size=4096 tools/frontier-chase-live.mjs [town index, default 8] */
import { loadGame, startRun } from "./lib/city-node.mjs";
const TOWN = +(process.argv[2] || 8), t0 = Date.now(); let fails = 0;
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + "s ", ...a), ok = (c, n, i) => { if (!c) fails++; say((c ? "ok   " : "FAIL ") + n + (i != null ? "  (" + i + ")" : "")); };
const W = loadGame({ frontier: true, search: "seed=90210", device: process.env.DEVICE || "desktop" }), C = W.CBZ, g = C.game; console.log = W.print;
const err = () => { const m = {}; for (const x of W.errors.concat(W.loadErrors.map(String))) if (!/no network|Failed to parse URL/.test(x)) { const k = String(x).split("\n").slice(0, 3).join(" ").slice(0, 260); m[k] = (m[k] || 0) + 1; } return m; };
let played = 0; C.onUpdate(0.001, (dt) => { played += dt; });
const sim = async (sec, each) => { const from = played; while (played - from < sec) { await W.play(1); if (each && each(played - from) === false) break; } return played - from; };
await startRun(W); await W.play(12); C.renderer.render = () => {}; await sim(2);
const A = C.city.arena, P = C.player, T = C.frontier.towns[TOWN], D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), go = (x, z, y) => { P.pos.x = x; P.pos.z = z; P.pos.y = y || 0; };
go(T.x + 6, T.z + 8); await sim(6); say("in " + T.name);
const shop = A.shopLots.find((l) => D({ x: l.cx, z: l.cz }, T) < 130 && l.kind === "food"), way = C.cityErrand.wayIn(shop), v = () => shop.building.vendor, holds = () => ["register", "safe"].reduce((n, p) => n + C.cityTill.holds(shop, { point: p }).amount, 0);
for (let k = 0; k < 60 && !C.cityRacketMine(shop); k++) { C.cityRacket.extort(shop); if (v()) { v().rage = null; v().state = "idle"; } }
const rec = C.cityRacket.of(shop); g.wanted = 0; ok(C.cityRacketMine(shop), "signed: " + shop.building.name, "$" + C.cityRacket.tribute(shop) + " a day");

// ---- the envelope: wait for the day to turn, away from the counter so nothing else moves the money
{ go(T.x + 60, T.z + 4); await sim(2); rec.owed = 0; let took = 0; const take = C.cityTill.take; C.cityTill.take = function (l, o) { const r = take.call(C.cityTill, l, o); if (l === shop && o && o.by === "racket") took += r.taken | 0; return r; };
  const s = await sim(200, () => !(rec.owed > 0)); C.cityTill.take = take; const trib = C.cityRacket.tribute(shop), row = C.cityRacketBook().rows.find((r) => r.lot === shop);
  ok(rec.owed > 0 && rec.owed <= trib && took === rec.owed, "envelope: the day turned and he has put your money by, out of his own till", "$" + rec.owed + " of $" + trib + " after " + s.toFixed(0) + " s, $" + took + " came out of the shop, " + (row && row.line)); }

// a robbery up to the moment he is out of the door with it
async function rob(name) {
  go(T.x + 2, T.z + 14); C.cityThief.reset(); await sim(3); let run = null;
  for (let tries = 0; tries < 4; tries++) {
    for (let k = 0; k < 10 && !(run = C.cityThief.start(shop)); k++) await sim(4);
    if (!run) break; await sim(60, () => !run.how && !run.loot); if (run.loot) break;
    say("     " + run.ped.name + " never got it: " + run.how); C.cityThief.reset(); run = null; await sim(3);
  }
  ok(run && run.loot > 0, name + ": a robbery to begin with", run && run.ped.name + ", $" + run.loot); return run && run.loot ? run : null;
}
// ---- the car
{ const trust = rec.trust, run = await rob("car"); if (run) {
  const p = run.ped, face = Math.atan2(way.out.x - way.door.x, way.out.z - way.door.z), side = { x: Math.cos(face), z: -Math.sin(face) }, car = C.cityAddParkedCar(way.out.x + side.x * 9 + Math.sin(face) * 4, way.out.z + side.z * 9 + Math.cos(face) * 4, face + Math.PI / 2, { modelName: "Bison Vista" });
  if (run.phase === "run") { run.dumped = false; run.plan = { kind: "car", car, x: car.pos.x, z: car.pos.z }; }
  const at0 = { x: car.pos.x, z: car.pos.z }; let top = 0; go(way.out.x + 24, way.out.z); await sim(45, () => { if (run.phase === "run" && run.leg === 2 && run.plan.kind !== "car" && !run.dumped) run.plan = { kind: "car", car, x: car.pos.x, z: car.pos.z }; return run.phase !== "car" && !run.how; });
  ok(run.phase === "car" && car.npcDriver === p, "car: he got to it and is behind the wheel", run.phase + ", " + (run.how || "still running"));
  if (run.phase === "car") {
    const s = await sim(30, () => { top = Math.max(top, Math.abs(car.v || 0)); return run.phase === "car" && D(car.pos, at0) < 60; });
    ok(D(car.pos, at0) > 25 && top > 5, "car: it is really driven away", D(car.pos, at0).toFixed(0) + " m in " + s.toFixed(0) + " s, " + (top * 3.6).toFixed(0) + " km/h");
    if (run.phase === "car") { car.engineHp = 10; await sim(4, () => run.phase === "car"); }
    ok(run.phase !== "car" && car.npcDriver !== p && !run.how && p.cash >= run.loot && p.group.visible, "car: wrecked, he leaves it and runs on with the money", run.phase + ", driver " + (car.npcDriver ? car.npcDriver.name : "nobody") + ", $" + p.cash + " on him");
    // ---- away
    go(T.x - 900, T.z + 5); const lost = await sim(260, () => !run.how); ok(["gone", "home", "law"].includes(run.how) && !C.cityThief.owes(shop), "away: nobody came, and he is gone with it", run.how + " after " + lost.toFixed(0) + " s"); ok(run.how === "law" || rec.trust < trust, "away: the owner thinks less of you", trust.toFixed(2) + " to " + rec.trust.toFixed(2)); } } }
// ---- the fight
{ go(T.x + 6, T.z + 8); await sim(5); if (!C.cityRacketMine(shop)) for (let k = 0; k < 60 && !C.cityRacketMine(shop); k++) C.cityRacket.extort(shop);
  const run = await rob("fight"); if (run) {
    const p = run.ped; p.nerve = 1; p.aggr = 1; run.dumped = true; run.hid = true; P.hp = P.maxHp || 100; await sim(25, () => run.leg < 2 && !run.how); run.breath = 0; const hp0 = P.hp; let shots = 0; const fire = C.cityMuzzleFlash; if (fire) C.cityMuzzleFlash = function () { shots++; return fire.apply(this, arguments); };
    await sim(12, () => { if (run.phase === "run") { go(p.pos.x + 2.2, p.pos.z + 1); run.breath = 0; } return run.phase !== "corner" && !run.how; });
    ok(run.phase === "corner" && run.fights && !!p.rage, "fight: cornered, he turns on you", run.phase + ", armed " + p.armed + " with a " + p.weapon);
    if (run.fights) { const s = await sim(15, () => P.hp >= hp0 && !P.dead && run.phase === "corner"); ok(P.hp < hp0, "fight: and he means it", "you had " + Math.round(hp0) + ", you have " + Math.round(P.hp) + " after " + s.toFixed(1) + " s" + (fire ? ", " + shots + " flashes" : ""));
      P.hp = P.maxHp || 100; p.hp = (p.maxHp || 100) * 0.3; await sim(2.5, () => !p.surrender); ok(p.surrender && !run.fights && !p.rage, "fight: hurt, he gives it up", "hands up " + !!p.surrender);
      const n = run.loot, cash = g.cash; go(p.pos.x + 1.5, p.pos.z); p.cash -= n; C.city.addCash(n); await sim(0.6); ok(run.how === "caught" && C.cityThief.owes(shop) === n && g.cash === cash + n, "fight: and it is in your hand", "$" + n); } } }
ok(!Object.keys(err()).length, "end: nothing threw", JSON.stringify(err()).slice(0, 800));
console.log("\n  " + (fails ? fails + " FAILED" : "all of it holds") + "   (" + ((Date.now() - t0) / 60000).toFixed(1) + " min, " + (process.memoryUsage().rss / 1e6 | 0) + " MB)"); process.exit(fails ? 1 : 0);

#!/usr/bin/env node
/* tools/frontier-crime-live.mjs — FRONTIER'S CRIME LOOP, IN THE REAL WORLD.

   Boots the whole page in Node (tools/lib/city-node.mjs: the real map, people,
   navigator, tills and brains, nothing drawn), starts a life in Juniper, goes
   to a town and does what a player does there:

     boot      no script or frame threw
     town      the crew is standing at its house, the motel's clerk is at his desk
     trade     customers walk in and pay, and the drawer moves by what they paid
     sign      a shop is signed, and an envelope is put by when the day turns
     rob       a thief walks in at the door, and leaves with the drawer and the envelope
     hide      he reaches a motel room and the door shuts behind him; the clerk knows
     recover   the door goes in, he gives it up (or fights), and it goes back over the counter

   It is slow (minutes to boot, more on a busy Mac) and heavy: ONE at a time.
   Usage: node --max-old-space-size=4096 tools/frontier-crime-live.mjs [town index, default 8]
   The small, fast checks are chase-check, till-ledger-check, racket-check,
   frontier-motels-check and frontier-crews-check. */
import { loadGame, startRun } from "./lib/city-node.mjs";
const TOWN = +(process.argv[2] || 8), t0 = Date.now();
let fails = 0;
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + "s ", ...a);
const ok = (c, n, i) => { if (!c) fails++; say((c ? "ok   " : "FAIL ") + n + (i != null ? "  (" + i + ")" : "")); };

const W = loadGame({ frontier: true, search: "seed=90210", device: process.env.DEVICE || "desktop" });
const C = W.CBZ, g = C.game; console.log = W.print;
const err = () => { const m = {}; for (const x of W.errors.concat(W.loadErrors.map(String))) if (!/no network|Failed to parse URL/.test(x)) { const k = String(x).split("\n").slice(0, 3).join(" ").slice(0, 260); m[k] = (m[k] || 0) + 1; } return m; };
// seconds of GAME time: the steps the loop hands out (it caps a slow frame's), not the wall's
let played = 0; C.onUpdate(0.001, (dt) => { played += dt; });
const sim = async (sec, each) => { const from = played; while (played - from < sec) { await W.play(1); if (each && each(played - from) === false) break; } return played - from; };
say("scripts ran");
await startRun(W); await W.play(12); C.renderer.render = () => {};      // (nothing is drawn, so nothing need be walked for drawing: a step costs a third)
await sim(2);
const A = C.city.arena, F = C.frontier, P = C.player, T = F.towns[TOWN];
ok(!Object.keys(err()).length && g.state === "playing", "boot: no script or frame threw", JSON.stringify(err()).slice(0, 600));
const bad = {}; for (const w of W.warns) if (/Error|\[always\]|\[update\]|threw/.test(w) && !/no network/.test(w)) { const k = w.slice(0, 200); bad[k] = (bad[k] || 0) + 1; }
ok(!Object.keys(bad).length, "boot: nothing logged an error", JSON.stringify(bad).slice(0, 900));
const go = (x, z, y) => { P.pos.x = x; P.pos.z = z; P.pos.y = y || 0; };
const near = (l, r) => Math.hypot(l.cx - T.x, l.cz - T.z) < r;

// ---- town
go(T.x + 6, T.z + 8); await sim(8);
const crew = C.cityGangs.find((x) => x.turf.includes(T.crewLot)), men = crew ? crew.members.filter((m) => !m.dead && Math.hypot(m.pos.x - T.crewLot.cx, m.pos.z - T.crewLot.cz) < 40) : [];
ok(crew && men.length >= 3 && !!T.crewLot.building.group, "town: " + T.name + "'s crew is at its house", crew && crew.name + ", " + men.length);
const shops = A.shopLots.filter((l) => near(l, 130)); say("     shops: " + shops.map((l) => l.kind + ((C.cityRacket.of(l) || {}).gang ? ":" + C.cityRacket.of(l).gang : "")).join(", "));
const motel = T.motel; go(motel.building.door.x, motel.building.door.z, 0.1); await sim(5);
ok(!!motel.building.vendor && !!motel.building.motelOf, "town: the motel's clerk is at his desk", motel.building.name);
const guests = C.cityPeds.filter((p) => !p.dead && !p.vendor && Math.hypot(p.pos.x - motel.cx, p.pos.z - motel.cz) < 16).length; say("     people about the motel: " + guests);

{ // a room for the night: its door opens to you and the other one does not
  g.cash = Math.max(g.cash, 200); const cash = g.cash, had = C.cityTill.holds(motel, { point: "register" }).amount;
  const mine = C.cityMotelRent(motel); await sim(1.5);
  const L = C.cityLodgingRental(), M = motel.building.motelOf, r = L && M.lets.find((q) => q.label === L.room.n), other = M.lets.find((q) => q !== r), D = C.cityUnitDoors;
  ok(mine && r && cash - g.cash === 45 && D.mayOpen(r.door) && !D.mayOpen(other.door), "sleep: a room is $45, and its door opens to you alone", "room " + (r && r.label) + ", drawer $" + had + " then $" + C.cityTill.holds(motel, { point: "register" }).amount);
  const bed = r && C.propNearestBed ? C.propNearestBed(r.step.x, r.step.z, 5, 0.12) : null; ok(!C.propNearestBed || (bed && bed.isMine && bed.isMine()), "sleep: and its bed is yours", bed ? "bed " + bed.motelBed : "no bed lookup");
}
{ const far = F.towns.map((t) => [t.name, Math.min(...A.shopLots.filter((l) => l.kind === "pawn").map((l) => Math.hypot(l.cx - t.x, l.cz - t.z)))]).filter((q) => q[1] > 2600);
  ok(!far.length, "town: a pawnbroker is never more than a town away", far.length ? JSON.stringify(far) : A.shopLots.filter((l) => l.kind === "pawn").length + " of them"); }

// ---- rooms: a shop is as full as its trade (the chairs of every room more than
// 58 m from the origin were switched off: systems/pushables.js)
{
  const seen = {}; for (const kind of ["food", "bar", "guns", "hardware"]) {
    const l = shops.find((q) => q.kind === kind); if (!l) continue; const w = C.cityErrand.wayIn(l); go(w.inside.x, w.inside.z, 0.14); await sim(3.5);
    let chairs = 0, off = 0; const site = C.fitoutSiteAt(l.cx, l.cz), live = site && site.live[0]; if (live && live.group) live.group.traverse((o) => { if (o.isInstancedMesh && o.userData.loosePool) { if (o.visible) chairs += o.count; else off += o.count; } });
    seen[kind] = kind === "guns" ? (C.gunStores().find((q) => Math.hypot(q.x - l.cx, q.z - l.cz) < 12) || {}).guns : kind === "hardware" ? (C.cityGoodsLive(l) || []).length : chairs; if (off) seen[kind] = -off;
  }
  ok((seen.food == null || seen.food >= 8) && (seen.bar == null || seen.bar >= 8) && (seen.guns == null || seen.guns > 30) && (seen.hardware == null || seen.hardware > 8), "rooms: chairs, guns and goods are there to be seen", JSON.stringify(seen));
}

// ---- trade
const shop = shops.find((l) => l.kind === "food") || shops.find((l) => l.kind === "hardware") || shops[0], v = () => shop.building.vendor;
{
  const way = C.cityErrand.wayIn(shop); go(way.out.x, way.out.z); await sim(3);
  let was = null; const rise = []; const paid = new Set(); C.cityCustomers.clear();
  await sim(75, () => { const n = C.cityTill.holds(shop, { point: "register" }).amount; if (was != null && n > was) rise.push(n - was); was = n; for (const c of C.cityCustomers.at(shop)) if (c.paid) paid.add(c); return rise.length < 3; });
  ok(rise.length >= 1 && paid.size >= rise.length, "trade: people walk into " + shop.building.name + " and pay", "$" + rise.join(", $") + " from " + [...paid].map((c) => c.ped.name).join(", "));
}
// ---- sign
for (let k = 0; k < 60 && !C.cityRacketMine(shop); k++) { C.cityRacket.extort(shop); if (v()) { v().rage = null; v().state = "idle"; } }
const rec = C.cityRacket.of(shop); g.wanted = 0;
ok(C.cityRacketMine(shop), "sign: " + C.cityRacketOwnerName(shop) + " pays", "$" + C.cityRacket.tribute(shop) + " a day");
rec.owed = rec.owed || 40;
const B = C.cityRacketBook(); ok(B.rows.some((r) => r.lot === shop), "sign: he is on your book", JSON.stringify(B.rows.map((r) => [r.name, r.town, r.line])));

// ---- rob, with an eye on how he gets there
go(T.x + 2, T.z + 14); await sim(3);
// (a man on his way to a robbery can be stopped in the street like anybody: say why, and see the next one)
let run = C.cityThief.start(shop);
// (nobody free to do it this second is the town's own business: the game asks again, and so does this, for half a minute)
for (let k = 0; k < 8 && !run; k++) { await sim(4); run = C.cityThief.start(shop); }
for (let k = 0; k < 2 && run; k++) {
  await sim(50, () => !run.how && run.phase === "case"); if (!run.how) break; const p = run.ped;
  say("     " + p.name + " never got there: " + run.how + ", knocked down " + ((p.ko || 0) > 0) + ", fighting " + !!p.rage + ", dead " + !!p.dead + ", in the crowd " + C.cityPeds.includes(p)); C.cityThief.reset(); await sim(3); run = C.cityThief.start(shop);
}
 ok(!!run, "rob: somebody means to", run && run.ped.name);
if (run) {
  let trace = "", last = "";
  const tick = (t) => { const s = run.phase + "/" + run.leg + (run.plan ? "/" + run.plan.kind : ""); if (s !== last) { trace += " " + s + "@" + t.toFixed(0); last = s; } };
  await sim(60, (t) => { tick(t); return !run.loot && !run.how; });
  ok(run.loot > 0, "rob: in at the door, and the drawer and the envelope are his", "$" + run.loot + ";" + trace + (run.how ? " ended " + run.how + ", ko " + (run.ped.ko || 0) + ", dead " + !!run.ped.dead + ", in the crowd " + C.cityPeds.includes(run.ped) : ""));
  // ---- hide
  const room = C.cityMotelRoomFree(motel);
  if (run.loot && room) {
    run.plan = { kind: "motel", lot: motel, room, x: room.walk.x, z: room.walk.z }; trace = "";
    await sim(110, (t) => { tick(t); if (run.phase === "run" && run.leg === 2 && run.plan.kind !== "motel") run.plan = { kind: "motel", lot: motel, room, x: room.walk.x, z: room.walk.z }; return !run.how && !(run.phase === "hide" && run.leg === 3); });
    const off = Math.hypot(run.ped.pos.x - room.hide.x, run.ped.pos.z - room.hide.z);
    ok(run.phase === "hide" && run.leg === 3 && off < 2.2 && !room.door.open, "hide: he is in room " + room.label + " with the door shut", run.phase + "/" + run.leg + ", " + off.toFixed(1) + " m from his corner;" + trace);
    const rows = motel.building.vendor ? C.cityCounterRows(motel.building.vendor).map((r) => r.label) : [];
    ok(rows.includes("Anybody just come in?") && rows.some((r) => /room/i.test(r)), "hide: the clerk can be asked", rows.join(" | "));
    // ---- recover
    if (run.phase === "hide") {
      go(room.walk.x, room.walk.z, 0.12); await sim(1.2); room.door.forced = true; C.cityUnitDoors.setOpen(room.door, true); await sim(1.5);
      ok(run.phase === "corner" && (run.fights || run.ped.surrender), "recover: the door goes in, and he is cornered", run.fights ? "he fights" : "hands up");
      if (run.fights) { run.ped.hp = 20; await sim(0.6); } ok(!!run.ped.surrender, "recover: he gives it up");
      const cash = g.cash, n = run.loot; run.ped.cash -= n; C.city.addCash(n); await sim(0.4);
      ok(run.how === "caught" && C.cityThief.owes(shop) === n, "recover: it is in your hand, and known for whose it is", "$" + n + ", " + run.how);
      const way = C.cityErrand.wayIn(shop); go(way.counter.x, way.counter.z, 0.1); await sim(4);
      const all = () => C.cityTill.holds(shop, { point: "register" }).amount + C.cityTill.holds(shop, { point: "safe" }).amount, trust = rec.trust, was = all();
      ok(!!v() && C.cityRacket.giveBack(shop) && g.cash === cash && all() - was === n && rec.trust > trust, "recover: handed back over the counter, and he is yours", "shop $" + was + " then $" + all() + ", trust " + trust.toFixed(2) + " to " + rec.trust.toFixed(2));
    }
  }
}
ok(!Object.keys(err()).length, "end: nothing threw", JSON.stringify(err()).slice(0, 800));
console.log("\n  " + (fails ? fails + " FAILED" : "all of it holds") + "   (" + ((Date.now() - t0) / 60000).toFixed(1) + " min, " + (process.memoryUsage().rss / 1e6 | 0) + " MB)");
process.exit(fails ? 1 : 0);

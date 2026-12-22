#!/usr/bin/env node
/* tools/chase-check.mjs — A ROBBERY, FROM THE STREET TO WHAT YOU DO WITH THE MONEY.

   The real city/errand.js, chase.js, customers.js, racket.js and shops.js (with
   core/seed.js and economy.js) in one vm. People are points that go where they
   are told at the pace they are told; the clock, the till, the book and every
   decision are the game's own. It drives:

     take       the drawer's money, and your envelope, are on his body: nothing minted
     call       you are told who, how much and which way, and the map is marked
     caught     hands up, you take it: known for whose it is
     give back  over the counter: the shop has it again, and the owner is yours
     keep       a day later he has heard
     let go     two in a row and he stops paying; the money really leaves
     hide       a motel room, the door shut behind him, the clerk who tells you,
                the door that opens on you
     fight      an armed man with the nerve does; hurt enough, he gives it up
     car        he drives off, and when it stops he is on foot again
     killed     the cash is on the body
     hopeless   a robber stopped at the door takes nothing and nobody is called
     buy        a customer walks in, pays the listed price, and the drawer goes
                up by exactly that; with a gun out nobody is served

   Usage: node tools/chase-check.mjs   (V=1 prints every pass) */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
const ok = (c, n, i) => { if (c) { passes++; if (process.env.V) console.log("  ok   " + n + (i ? "  (" + i + ")" : "")); } else { fails++; console.log("  FAIL " + n + (i ? "  (" + i + ")" : "")); } };

function world(o = {}) {
  const sb = { console: { log() {}, warn() {}, error: (...a) => console.log("  page error:", ...a) }, Math: Object.create(Math), Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Symbol, Error, Float32Array, Uint8Array, Uint32Array, parseFloat, parseInt, isFinite, isNaN, setTimeout, clearTimeout, URLSearchParams };
  let r = 7; sb.Math.random = () => (r = (r * 16807) % 2147483647) / 2147483647;
  sb.window = sb; sb.location = { search: "?seed=" + (o.seed || 90210) };
  sb.document = { createElement: () => ({ style: {}, getContext: () => null }), getElementById: () => null, addEventListener() {} };
  sb.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  vm.createContext(sb);
  const ups = [], notes = [], says = [], asks = [], verbs = [], pins = [];
  const g = { mode: "city", state: "playing", cash: 1000, respect: 60, cityWorld: {}, elapsed: 0 };
  let day = 0.27, pace = 10;
  const W0 = { aimed: 0, aimedAt: null };
  const C = sb.CBZ = { CONFIG: {}, CITY: {}, game: g, now: 1, player: { pos: { x: 0, y: 0, z: 60 }, dead: false }, cityPeds: [], cityCars: [], cityGangs: [],
    onUpdate: (k, fn) => ups.push([k, fn]), onAlways() {}, dayTime: () => day, hourSeconds: () => 120, PACE_DAY_SECONDS: 150, citySunHour: () => (day * 24 + 6) % 24, worldDay: () => pace,
    city: { arena: { shopLots: [], lots: [], root: {} }, note: (t, s, q) => notes.push({ t, from: q && q.from }), big() {}, addCash: (n) => { g.cash += n; }, addRespect: (n) => { g.respect += n; } },
    citySay: (p, t) => says.push(t), interactions: new Proxy({ register: (k, v) => verbs.push(v), REACH: 5 }, { get: (t, k) => (k in t ? t[k] : () => {}) }),
    fullMap: { at: null, setWaypoint(x, z, label) { this.at = { x, z, label }; pins.push({ x, z, l: label }); return this.at; }, waypoint() { return this.at; }, clearWaypoint() { this.at = null; } }, cityFleeFrom() {}, sfx() {}, actorAimAt: (a, t) => { W0.aimed++; W0.aimedAt = t; },
    citySurrender: (p, q) => { p.surrender = true; p.surrenderT = q.hold; if (q.disarm) p.armed = false; return true; }, clearLineOfFire: () => !o.blind,
    cityUnitDoors: { setOpen: (d, v) => { d.open = v; } }, cityMotels: () => C._motels || [] };
  C.city.playerActor = { isPlayer: true, pos: C.player.pos };
  const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, "src/" + f + ".js"), "utf8"), sb, { filename: f });
  for (const f of ["core/seed", "city/economy", "city/shops"]) load(f);
  const real = C.cityCounterAsk; C.cityCounterAsk = (fn) => { asks.push(fn); return real ? real(fn) : undefined; };
  for (const f of ["city/errand", "city/customers", "city/racket", "city/chase"]) load(f);
  const ped = (x, z, q) => { const p = Object.assign({ name: "Sam Doe", kind: "civilian", aggr: 0.3, wealth: 0.2, cash: 20, hp: 100, maxHp: 100, state: "walk", speed: 0, baseSpeed: 2, pos: { x, y: 0, z }, group: { rotation: { y: 0 } }, target: { x, y: 0, z, set(a, b, c) { this.x = a; this.z = c; } } }, q); C.cityPeds.push(p); return p; };
  const shop = (kind, x, z) => {
    const l = { cx: x, cz: z, w: 14, d: 14, kind, building: { name: "The " + kind, shop: { kind }, w: 14, d: 14, door: { x, z: z + 8.6, nx: 0, nz: 1 }, vendorSpot: { x, z: z - 4.6, face: 0 } } };
    l.building.vendor = ped(x, z - 4.6, { kind: "vendor", vendor: l });
    C.city.arena.shopLots.push(l); C.city.arena.lots.push(l); return l;
  };
  // the city's mover, as a point: an order at its own speed, else the target at the state's gait
  const move = (p, dt) => {
    if (p.dead || p.surrender || p.ko > 0 || p.vendor || p.inCar) { p.speed = 0; return; }
    const m = p.moveOrder, gx = m ? m.x : p.target.x, gz = m ? m.z : p.target.z, d = Math.hypot(gx - p.pos.x, gz - p.pos.z);
    const v = p.state === "idle" && !m ? 0 : m ? m.speed : p.baseSpeed * (p.state === "flee" ? 2.2 : 1), s = Math.min(d, v * dt);
    if (d > 1e-6) { p.pos.x += (gx - p.pos.x) / d * s; p.pos.z += (gz - p.pos.z) / d * s; }
    p.speed = d > 0.3 ? v : 0;
  };
  const drive = (c, dt) => {
    const q = c._routeDrive; if (!q) return;
    const d = Math.hypot(q.goalX - c.pos.x, q.goalZ - c.pos.z); c.v = c.jam ? 0 : 17; const s = Math.min(d, c.v * dt);
    if (d > 0.1) { c.pos.x += (q.goalX - c.pos.x) / d * s; c.pos.z += (q.goalZ - c.pos.z) / d * s; }
    if (c.npcDriver) { c.npcDriver.pos.x = c.pos.x; c.npcDriver.pos.z = c.pos.z; }
  };
  const W = Object.assign(W0, { C, g, notes, says, asks, verbs, pins, ped, shop,
    rows: (lot) => { const out = []; for (const f of asks) f(lot.building.vendor, lot, lot.kind, (id, label, fn) => out.push({ id, label, fn })); return out; },
    verb: (id) => verbs.filter((v) => v.id === id)[0],
    run(sec, each) {
      const dt = 1 / 30;
      ups.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < sec * 30; i++) {
        C.now += 1000 * dt; day += dt / 2880; g.elapsed += dt;
        for (const [, f] of ups) f(dt);
        for (const p of C.cityPeds) move(p, dt);
        for (const c of C.cityCars) drive(c, dt);
        if (each && each() === false) return;
      }
    },
    nextDay() { pace++; }, at(x, z) { C.player.pos.x = x; C.player.pos.z = z; } });
  C.CONFIG.CUSTOMERS = !!o.customers;
  W.run(0.5);
  return W;
}
// signed the way it is signed: asked until he says yes (a refusal frightens him a little more)
const mineOf = (W, lot) => { for (let k = 0; k < 60; k++) { const q = W.C.cityRacket.of(lot); if (q && q.gang === "player") break; W.C.cityRacket.extort(lot); } const r = W.C.cityRacket.of(lot); ok(r && r.gang === "player" && r.by === "player", "sign: he pays you"); r.trust = 0.5; W.notes.length = 0; lot.building.vendor.rage = null; return r; };
const reg = (W, l) => W.C.cityTill.holds(l, { point: "register" }).amount, saf = (W, l) => W.C.cityTill.holds(l, { point: "safe" }).amount;
const last = (a) => a[a.length - 1];
function motel(W, label) {
  const m = W.shop("motel", 90, 60), room = { label, walk: { x: 90, z: 80 }, step: { x: 90, z: 77 }, hide: { x: 89, z: 74 }, door: { open: false } };
  m.building.motelOf = { office: { door: { x: 90, z: 67 } } };
  W.C._motels = [{ lot: m, M: {}, name: "Test Motel" }];
  W.C.cityMotelRoomFree = (l) => (l._held && l._held[label] ? null : room);
  W.C.cityMotelHold = (l, q, by) => { (l._held = l._held || {})[q] = by; };
  return { m, room, plan: { kind: "motel", lot: m, room, x: 90, z: 80 } };
}

// ---- take, call, caught, give back
{
  const W = world(), { C } = W, lot = W.shop("food", 0, 0), r = mineOf(W, lot); r.owed = 60;
  const thief = W.ped(12, 30), before = reg(W, lot), purse = thief.cash;
  const run = C.cityThief.start(lot, { ped: thief });
  ok(!!run, "take: somebody goes in");
  W.run(60, () => !run.loot);
  const got = run.loot;
  ok(W.aimed > 20 && W.aimedAt === lot.building.vendor, "take: his gun was on the keeper the whole time", W.aimed + " frames");
  ok(got > 60 && got <= before + 60 + 60, "take: the drawer and the envelope, and no more", "$" + got + " of $" + before + " and a $60 envelope");
  ok(thief.cash === purse + got && r.owed === 0, "take: it is on his body");
  ok(W.notes.some((n) => /took \$/.test(n.t) && /heading/i.test(n.t) && /yours/.test(n.t) && /food/.test(n.from)), "call: who, how much and which way", (last(W.notes) || {}).t);
  ok(W.pins.length && Math.hypot(W.pins[0].x - thief.pos.x, W.pins[0].z - thief.pos.z) < 6, "call: the map is marked where he is");
  // the pin follows him, and is put down once
  W.at(thief.pos.x + 6, thief.pos.z + 6); W.run(6, () => { W.at(thief.pos.x + 9, thief.pos.z + 9); });
  ok(W.pins.length === 1 && Math.hypot(C.fullMap.at.x - thief.pos.x, C.fullMap.at.z - thief.pos.z) < 9, "call: one pin, and it keeps up with him", W.pins.length + " set, " + Math.hypot(C.fullMap.at.x - thief.pos.x, C.fullMap.at.z - thief.pos.z).toFixed(1) + " m behind");
  const own = C.fullMap.setWaypoint(500, 500, "Home"); W.run(3, () => { W.at(thief.pos.x + 9, thief.pos.z + 9); });
  ok(C.fullMap.at === own && own.x === 500, "call: a pin of your own is left alone");
  // stay on him until he has no wind left
  W.run(120, () => { W.at(thief.pos.x + 1, thief.pos.z + 1); return run.phase !== "corner"; });
  ok(run.phase === "corner", "caught: run down, he stops", run.phase);
  if (run.fights) { thief.hp = 20; W.run(0.2); }
  ok(thief.surrender, "caught: his hands go up");
  const V = W.verb("thief-take"), cash = W.g.cash;
  ok(V && V.canShow(thief), "caught: the money can be taken off him");
  V.onSelect(thief);
  ok(W.g.cash === cash + got && thief.cash === purse && C.cityThief.owes(lot) === got, "caught: it is in your hand, and known for whose it is");
  const t0 = r.trust, total = reg(W, lot) + saf(W, lot), G = W.verb("rk-give-back"), v = lot.building.vendor;
  ok(G.canShow(v) && /Give back \$/.test(G.label(v)), "give back: he can be handed it", G.label(v));
  G.onSelect(v);
  ok(W.g.cash === cash && reg(W, lot) + saf(W, lot) === total + got, "give back: the shop has it again", "$" + total + " then $" + (reg(W, lot) + saf(W, lot)));
  ok(r.trust > t0 + 0.3 && !G.canShow(v), "give back: and the owner is yours", t0.toFixed(2) + " to " + r.trust.toFixed(2));
}
// ---- keep it
// ---- his own money is not the shop's: what leaves his pocket is the shop's first
{ const W = world(), { C } = W, lot = W.shop("food", 0, 0); mineOf(W, lot); const t = W.ped(12, 30); t.cash = 900; const run = C.cityThief.start(lot, { ped: t });
  W.run(60, () => !run.loot); const n = run.loot; W.at(t.pos.x, t.pos.z + 2); W.run(0.3); const k = Math.floor(n / 3); t.cash -= k; W.run(0.2);
  ok(n > 3 && !run.how && C.cityThief.owes(lot) === k && run.loot === n - k, "rich thief: you squeeze some of it out of him, and he still has the rest", "$" + k + " of $" + n + ", " + (run.how || "still running"));
  W.at(t.pos.x, t.pos.z + 2); W.run(0.1); t.cash -= n - k; W.run(0.2); ok(run.how === "caught" && C.cityThief.owes(lot) === n && t.cash === 900, "rich thief: and then all of it, with $900 of his own left on him", run.how + ", owes $" + C.cityThief.owes(lot)); }
{
  const W = world(), { C } = W, lot = W.shop("food", 0, 0), r = mineOf(W, lot), thief = W.ped(12, 30), run = C.cityThief.start(lot, { ped: thief });
  W.run(60, () => !run.loot); W.at(thief.pos.x, thief.pos.z + 2); W.run(0.3); thief.cash = 0; W.run(0.2);     // (frisked by the city's own verb)
  ok(run.how === "caught" && C.cityThief.owes(lot) > 0, "keep: robbing him by any verb counts", run.how);
  const t0 = r.trust; W.nextDay(); W.run(8);
  ok(r.trust < t0 - 0.2 && W.notes.some((n) => /kept my|nobody brought me/.test(n.t)), "keep: a day later he has heard", (last(W.notes) || {}).t);
}
// ---- let them go
{
  const W = world({ blind: true }), { C } = W, lot = W.shop("food", 0, 0), r = mineOf(W, lot), ends = [];
  r.trust = 0.9; W.at(400, 400);
  for (let k = 0; k < 2; k++) {
    const t = W.ped(12, 30), purse = t.cash, run = C.cityThief.start(lot, { ped: t });
    W.run(280, () => !run.how); ends.push(run.how);
    ok(t.cash === purse, "let go: his take is spent, not left in his pocket to find", "$" + t.cash);
    if (k === 0) ok(r.gang === "player" && W.notes.some((n) => /What am I paying you for/.test(n.t)), "let go: once, and he asks what he pays you for");
    W.run(200);
  }
  ok(ends.every((e) => e === "gone"), "let go: they get away", ends.join(", "));
  ok(!r.gang && W.notes.some((n) => /We're done/.test(n.t)), "let go: twice, and he stops paying");
}
// ---- hide, and be found
{
  const W = world(), { C } = W, lot = W.shop("food", 0, 0); mineOf(W, lot);
  const H = motel(W, "3"), thief = W.ped(12, 30, { nerve: 0.1, aggr: 0.1 }), run = C.cityThief.start(lot, { ped: thief });
  W.at(50, 10); W.run(60, () => !run.loot); run.plan = H.plan; run.leg = 2;
  W.run(60, () => !(run.phase === "hide" && run.leg === 3));
  ok(run.phase === "hide" && Math.hypot(thief.pos.x - 89, thief.pos.z - 74) < 1.5 && !H.room.door.open, "hide: he is in the room and the door is shut", run.phase + "/" + run.leg);
  const row = W.rows(H.m).filter((q) => q.id === "motel-seen")[0];
  ok(!!row, "hide: the clerk can be asked"); if (row) row.fn(H.m.building.vendor);
  ok(W.says.some((s) => /Room 3/.test(s)), "hide: and tells you which door", last(W.says));
  W.at(90, 84); W.run(1); ok(run.phase === "hide", "hide: he sits tight behind it");
  W.at(90, 80); H.room.door.open = true; W.run(0.3);
  ok(run.phase === "corner" && (thief.surrender || run.fights), "hide: the door opens on you, and that is that", run.phase);
}
// ---- hide, and be left alone
{
  const W = world(), { C } = W, lot = W.shop("food", 0, 0); mineOf(W, lot);
  const H = motel(W, "6"), t = W.ped(12, 30), run = C.cityThief.start(lot, { ped: t });
  W.at(50, 10); W.run(60, () => !run.loot); run.plan = H.plan; run.leg = 2; W.run(330, () => !run.how);
  ok(run.how === "gone" && !(H.m._held && H.m._held["6"]) && !t.controlled, "hide: nobody comes, and he is gone and the room is free", run.how);
}
// ---- fight
{
  const W = world(), { C } = W, lot = W.shop("food", 0, 0); mineOf(W, lot);
  const t = W.ped(12, 30, { nerve: 1, aggr: 1 }), run = C.cityThief.start(lot, { ped: t });
  W.run(60, () => !run.loot); W.run(120, () => { W.at(t.pos.x + 1, t.pos.z + 1); return run.phase !== "corner"; });
  ok(run.fights && t.rage && t.state === "fight" && !t.controlled, "fight: a man with a gun and the nerve does, on his own brain");
  t.hp = 30; W.run(0.2); ok(t.surrender && !t.armed, "fight: hurt enough, he gives it up");
}
// ---- killed
{
  const W = world(), { C } = W, lot = W.shop("food", 0, 0); mineOf(W, lot);
  const t = W.ped(12, 30), run = C.cityThief.start(lot, { ped: t });
  W.run(60, () => !run.loot); W.run(8); t.dead = true; W.run(1); ok(t.cash >= run.loot && !run.how, "killed: the cash is on the body");
  W.at(t.pos.x, t.pos.z); W.g.cash += t.cash; t.cash = 0; W.run(0.3);
  ok(run.how === "caught" && C.cityThief.owes(lot) === run.loot, "killed: going through his pockets gets it back", run.how);
}
// ---- the law
{
  const W = world(), { C } = W, lot = W.shop("food", 0, 0), r = mineOf(W, lot), t = W.ped(12, 30), purse = t.cash, run = C.cityThief.start(lot, { ped: t });
  W.run(60, () => !run.loot); W.run(4); const had = reg(W, lot) + saf(W, lot), t0 = r.trust; t.restraint = {}; W.run(0.2);
  ok(run.how === "law" && t.cash === purse && reg(W, lot) + saf(W, lot) === had + run.loot, "law: the police have him, and the shop has its money", run.how);
  ok(r.lost === 0 && r.trust >= t0 - 0.01 && r.gang === "player", "law: it is not held against you");
}
// ---- hopeless
{
  const W = world(), { C } = W, lot = W.shop("food", 0, 0); mineOf(W, lot);
  const before = reg(W, lot) + saf(W, lot), t = W.ped(12, 30), run = C.cityThief.start(lot, { ped: t });
  W.run(3); t.dead = true; W.run(0.5);
  ok(run.how === "stopped" && !W.notes.length && reg(W, lot) + saf(W, lot) >= before, "hopeless: stopped before the door, nothing is taken and nobody is called", run.how);
  ok(!C.cityThief.start(null) && !C.cityThief.start(W.shop("bank", 300, 0)), "hopeless: a bank is not a till to stick up");
}
// ---- car
{
  const W = world(), { C } = W, lot = W.shop("food", 0, 0); mineOf(W, lot);
  const car = { pos: { x: 24, y: 0, z: 26 }, v: 0, heading: 0 }; C.cityCars.push(car);
  C.cityNpcTakeCar = (p, c) => { c.npcDriver = p; p.inCar = c; p.controlled = true; return true; };
  C.cityNpcLeaveCar = (c) => { c.npcDriver.inCar = null; c.npcDriver.controlled = false; c.npcDriver = null; };
  C.cityRouteDrive = (c, q) => { c._routeDrive = q; };
  const t = W.ped(12, 30), run = C.cityThief.start(lot, { ped: t });
  W.at(20, 60); W.run(60, () => !run.loot); run.plan = { kind: "car", car, x: 24, z: 26 };
  W.run(30, () => run.phase !== "car"); ok(run.phase === "car" && t.inCar === car, "car: he gets in and goes", run.phase);
  W.run(3); W.at(car.pos.x, car.pos.z + 10); car.jam = true; W.run(5);
  ok(run.phase !== "car" && !t.inCar && !car.npcDriver && t.cash >= run.loot, "car: stopped, he is out of it and running, the money still on him", run.phase);
}
// ---- the door, however its builder wrote it down: the wall is where the wall is
{
  const W = world(), E = W.C.cityErrand, lot = (door, more) => ({ cx: 0, cz: 0, w: 14, d: 14, kind: "food", building: Object.assign({ w: 14, d: 14, door, vendorSpot: { x: 0, z: -4.6 } }, more) });
  const wall = (l) => { const w = E.wayIn(l); return w && +w.door.z.toFixed(2) + (w.out.z > w.door.z && w.inside.z < w.door.z ? "" : " (inside out)"); };
  ok(wall(lot({ x: 0, z: 5.4, nx: 0, nz: -1 })) === "7", "door: the mainland's point inside it"); ok(wall(lot({ x: 0, z: 8.6, nx: 0, nz: 1 })) === "7", "door: a town's point outside it");
  const st = { fuelStation: true, vendorSpot: { x: 0, z: -6 } };
  ok(wall(lot({ x: 0, z: -1.4, nx: 0, nz: 1 }, st)) === "-3" && wall(lot({ x: 0, z: -4.6, nx: 0, nz: -1 }, st)) === "-3", "door: a filling station's shop, at the back of its forecourt", wall(lot({ x: 0, z: -1.4, nx: 0, nz: 1 }, st)));
}
// ---- buy
{
  const W = world({ customers: true }), { C } = W, lot = W.shop("food", 0, 0);
  W.at(0, 14); for (let i = 0; i < 14; i++) W.ped(-30 + i * 5, 30);
  let was = reg(W, lot), inside = 0; const jumps = [];
  W.run(150, () => { const v = reg(W, lot); if (v > was) jumps.push(v - was); was = v; for (const c of C.cityCustomers.at(lot)) if (Math.abs(c.ped.pos.x) < 7 && Math.abs(c.ped.pos.z) < 7) inside++; });
  ok(jumps.length >= 3 && inside > 60, "buy: people walk in and pay", jumps.length + " sales in two and a half minutes: $" + jumps.join(", $"));
  const listed = C.cityTill.sales(lot, C.cityTill.now() - 3, C.cityTill.now()).map((s) => s.amt);
  ok(jumps.length > 0 && jumps.every((j) => listed.includes(j)), "buy: the drawer goes up by the price of what was bought");
  lot.building.vendor.surrender = true; W.run(2.2);
  ok(C.cityCustomers.at(lot).length === 0 && !C.cityPeds.some((p) => p._customer || p.controlled), "buy: with his hands up nobody is served, and nobody is left on a string");
}
console.log("\n  " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);

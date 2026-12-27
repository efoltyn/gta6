#!/usr/bin/env node
/* tools/till-ledger-check.mjs — DOES A SHOP'S DRAWER MOVE LIKE A SHOP'S DRAWER?

   Owner (2026-12-21): "businesses just, their cash register just fills up $1
   at a time, very unrealistically". city/shops.js integrated a smooth trading
   curve, so the number beside "Take" crept. It is a ledger of SALES now. This
   loads the real core/seed.js, city/economy.js and city/shops.js in one vm
   with the smallest stub of what they read, moves the sky, and counts:

     steps      the drawer only ever goes up by the price of something sold
     hours      a diner's lunch beats its mid-afternoon; a shut shop sells nothing
     float      every shift opens on a change float, whole dollars, that holds still
     drops      what leaves the drawer at a drop is in the safe a moment later
     flow       a day's sales come to what the trade's flow says (the economy is
                the one it was: nothing got richer)
     conserve   register and safe robbed on any schedule never yield more than
                was sold plus the floats the shop opened with
     tribute    money taken from the drawer is money the safe never gets
     calm       a drawer you robbed does not flicker while the shop calms down
     seed       same world, same sales; two shops, two days
     live       with somebody at the counter only what is rung up goes in

   Usage: node tools/till-ledger-check.mjs   (V=1 prints every pass) */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = process.env.CITY_ROOT || path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
const ok = (c, name, info) => { if (c) { passes++; if (process.env.V) console.log("  ok   " + name + (info ? "  (" + info + ")" : "")); } else { fails++; console.log("  FAIL " + name + (info ? "  (" + info + ")" : "")); } };

function world(seed) {
  const sb = { console, Math, Date, JSON, Object, Array, Number, String, Set, Map, WeakMap, Symbol, Error, Float32Array, Uint8Array, Uint32Array, parseFloat, parseInt, isFinite, isNaN, setTimeout, clearTimeout, URLSearchParams };
  sb.window = sb; sb.location = { search: "?seed=" + seed }; sb.document = { createElement: () => ({ style: {}, getContext: () => null }), getElementById: () => null, addEventListener() {} };
  sb.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  vm.createContext(sb);
  let day = 0.125;                                   // dayTime: days since boot, 0 = sunrise (06:00)
  const C = sb.CBZ = { CONFIG: {}, CITY: {}, game: { mode: "city", state: "playing", cash: 0 }, now: 0, player: { pos: { x: 0, y: 0, z: 0 } },
    onUpdate() {}, onAlways() {}, onThirdDriving() {}, dayTime: () => day, hourSeconds: () => 120, PACE_DAY_SECONDS: 150, city: { arena: { shopLots: [], lots: [] }, note() {}, addCash() {}, big() {} } };
  const load = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
  load("src/core/seed.js"); load("src/city/economy.js"); load("src/city/shops.js");
  C.setHour = (h) => { day = (h - 6) / 24; C.now = day * 24 * 120 * 1000; C.citySunHour = () => ((h % 24) + 24) % 24; };
  C.hour = () => day * 24 + 6;
  const mk = (kind, x, z, w = 16, d = 14) => { const l = { cx: x, cz: z, w, d, kind, building: { name: kind + " " + x, shop: { kind } } }; C.city.arena.shopLots.push(l); C.city.arena.lots.push(l); return l; };
  return { C, T: C.cityTill, mk };
}
const KINDS = ["food", "hardware", "bar", "gas", "pharmacy", "clothing", "guns", "jewelry", "barber", "lodging"];
const W = world(90210), { C, T } = W;
const lots = Object.fromEntries(KINDS.map((k, i) => [k, W.mk(k, 40 * i, 17 * i)]));
const reg = (l) => T.holds(l, { point: "register" }).amount, safe = (l) => T.holds(l, { point: "safe" }).amount;
const STEP = 1 / 120;                                // one second of play at 2 minutes an hour

// ---- steps: every rise is a sale ------------------------------------------------
for (const k of KINDS) {
  const l = lots[k]; let last = null, ones = 0, ups = 0, biggest = 0, frac = 0;
  for (let h = 30; h < 54; h += STEP) {
    C.setHour(h); const v = reg(l);
    if (v !== Math.round(v)) frac++;
    if (last != null && v > last) { ups++; if (v - last === 1) ones++; biggest = Math.max(biggest, v - last); }
    last = v;
  }
  ok(ones <= Math.max(2, ups * 0.05), "steps: " + k + " never creeps a dollar at a time", ones + " one-dollar ticks of " + ups + " rises in a day");
  ok(ups < 420, "steps: " + k + " sells a believable number of times a day", ups + " rises, biggest $" + biggest);
  ok(!frac, "steps: " + k + " holds whole dollars");
}

// ---- hours -----------------------------------------------------------------------
// gross into the drawer over [a,b), counted as the sum of rises
function takings(l, a, b) { let s = 0, last = null; for (let h = a; h < b; h += STEP) { C.setHour(h); const v = reg(l); if (last != null && v > last) s += v - last; last = v; } return s; }
{
  // (averaged over a week: one lunch may be slow)
  let lunch = 0, slack = 0, night = 0;
  for (let d = 2; d < 9; d++) { lunch += takings(lots.food, d * 24 + 11.5, d * 24 + 13.5); slack += takings(lots.food, d * 24 + 15, d * 24 + 17); }
  for (let d = 2; d < 5; d++) night += T.sales ? T.sales(lots.hardware, d * 24 + 22, d * 24 + 30).reduce((s, x) => s + x.amt, 0) : takings(lots.hardware, d * 24 + 22, d * 24 + 30);
  ok(lunch > slack * 1.5, "hours: the diner's lunch beats its mid-afternoon", "$" + Math.round(lunch / 7) + " against $" + Math.round(slack / 7) + " over the same two hours");
  ok(T.sales && night === 0, "hours: the hardware store sells nothing at night", T.sales ? "$" + night : "no list of sales to ask");
}

// ---- flow: the day's trade is the day's flow -------------------------------------
for (const k of KINDS) {
  if (!T.sales) { ok(false, "flow: " + k + " can say what it sold"); continue; }
  C.setHour(24 * 40 + 23.99);
  let s = 0, n = 0, sq = 0; for (let d = 2; d < 40; d++) for (const x of T.sales(lots[k], d * 24, d * 24 + 24)) { s += x.amt; sq += x.amt * x.amt; n++; }
  // three standard errors of a mean of n baskets this uneven (a ring among watch batteries)
  const m = s / Math.max(1, n), cv = Math.sqrt(Math.max(0, sq / Math.max(1, n) - m * m)) / Math.max(1, m);
  const want = T.flow(lots[k]) * 24 * 38, r = s / want, tol = Math.max(0.06, 3 * cv / Math.sqrt(Math.max(1, n)));
  ok(Math.abs(r - 1) < tol, "flow: " + k + "'s sales come to its flow", (r * 100).toFixed(0) + "% of $" + Math.round(want / 38) + " a day, " + (n / 38).toFixed(1) + " cash sales a day");
}

// ---- float and drops ---------------------------------------------------------------
{
  const w = world(90210), l = w.mk("food", 5, 5); let drops = 0, bad = 0, floats = new Set(), last = null, ls = null;
  for (let h = 32; h < 44; h += STEP) {
    w.C.setHour(h); const v = w.T.holds(l, { point: "register" }).amount, s = w.T.holds(l, { point: "safe" }).amount;
    if (last != null && v < last) { drops++; floats.add(v); if (s > ls && Math.abs((last - v) - (s - ls)) > 45) bad++; }
    last = v; ls = s;
  }
  ok(drops >= 5 && drops <= 8, "drops: the drawer is dropped about every two hours", drops + " in twelve hours");
  ok(!bad, "drops: what leaves the drawer is in the safe");
  ok(floats.size && Math.min(...floats) >= 40, "float: a shift opens on a float", "$" + [...floats].join(", $"));
}

// ---- conserve: rob it on any schedule ------------------------------------------------
for (const [name, every] of [["every 20 minutes", 1 / 3], ["every hour", 1], ["every five hours", 5]]) for (const k of ["food", "bar", "gas"]) {
  const w = world(4242), l = w.mk(k, 61, 12); let got = 0;
  w.C.setHour(48); w.T.holds(l, { point: "register" });
  const open = w.T.holds(l, { point: "register" }).amount + w.T.holds(l, { point: "safe" }).amount;
  for (let h = 48; h < 96; h += every) { w.C.setHour(h); got += w.T.take(l, { point: "register", rob: true, frac: 1, by: "npc" }).taken; got += w.T.take(l, { point: "safe", rob: true, by: "npc" }).taken; }
  const sold = w.T.sales ? w.T.sales(l, 48, 96).reduce((s, x) => s + x.amt, 0) : w.T.flow(l) * 48;
  ok(got <= open + sold + 1, "conserve: " + k + " robbed " + name + " yields no more than it had", "$" + got + " taken; $" + Math.round(open) + " held at the start and $" + Math.round(sold) + " sold");
}
{ // the register robbed just before a drop: the safe must not get those sales as well
  const w = world(7), l = w.mk("food", 9, 9), l2 = world(7); const m = l2.mk("food", 9, 9);
  let h = 36, prev = null; for (; h < 40; h += STEP) { w.C.setHour(h); const v = w.T.holds(l, { point: "register" }).amount; if (prev != null && v < prev - 30) break; prev = v; }
  const t0 = h - 0.1; w.C.setHour(t0); l2.C.setHour(t0);
  const took = w.T.take(l, { point: "register", rob: true, frac: 1, by: "npc" }).taken;
  w.C.setHour(h + 1.99); l2.C.setHour(h + 1.99);
  // (drawer and safe together: a robbed shop drops its drawer more often)
  const all = (q, x) => q.T.holds(x, { point: "register" }).amount + q.T.holds(x, { point: "safe" }).amount, a = all(w, l), b = all(l2, m);
  ok(Math.abs(b - a - took) <= 50, "conserve: the shop is short what the robber got", "$" + a + " against $" + b + " untouched, $" + took + " taken");
}
{ // tribute: a friendly partial take also comes off what reaches the safe
  const w = world(11), l = w.mk("food", 3, 8), u = world(11), m = u.mk("food", 3, 8);
  w.C.setHour(37); u.C.setHour(37); const paid = w.T.take(l, { point: "register", max: 40, by: "racket" }).taken;
  w.C.setHour(41); u.C.setHour(41); const d = u.T.holds(m, { point: "safe" }).amount - w.T.holds(l, { point: "safe" }).amount;
  ok(paid === 40 && d === 40, "tribute: $40 out of the drawer is $40 the safe never gets", "safe short $" + d);
}

// ---- calm: hits decay smoothly, the drawer does not follow them -------------------------
{
  const w = world(90210), l = w.mk("food", 77, 3); let jumps = 0, last = null;
  w.C.setHour(34); for (let i = 0; i < 3; i++) { w.C.setHour(34 + i * 0.7); w.T.take(l, { point: "register", rob: true, by: "npc" }); }
  for (let h = 35.41; h < 41; h += STEP) { w.C.setHour(h); const v = w.T.holds(l, { point: "register" }).amount; if (last != null && v < last) jumps++; last = v; }
  ok(jumps <= 16, "calm: a robbed drawer is dropped more often and never flickers", jumps + " falls in five and a half hours");
}

{ // emptied is emptied: robbing the safe does not send the drawer's money after it
  let bad = 0; for (const k of ["food", "gas", "bar", "hardware"]) for (let m = 0; m < 12; m++) { const w = world(500 + m), l = w.mk(k, 13 * m, 40); w.C.setHour(37 + m * 0.37); const d = w.T.holds(l, { point: "register" }).amount; w.T.take(l, { point: "safe", rob: true, by: "npc" }); if (w.T.holds(l, { point: "safe" }).amount !== 0 || w.T.holds(l, { point: "register" }).amount !== d) bad++; }
  ok(!bad, "calm: a safe you emptied is empty, and the drawer is as it was", bad + " of 48 refilled");
}

// ---- seed ------------------------------------------------------------------------------
{
  const run = (seed, x) => { const w = world(seed), l = w.mk("food", x, 4); w.C.setHour(60); return JSON.stringify([w.T.holds(l, { point: "register" }).amount, w.T.holds(l, { point: "safe" }).amount, w.T.sales ? w.T.sales(l, 48, 60) : 0]); };
  ok(run(5, 1) === run(5, 1), "seed: the same shop in the same world sells the same things");
  ok(run(5, 1) !== run(5, 90) && run(5, 1) !== run(6, 1), "seed: another shop, or another world, does not");
}

// ---- live: somebody is there to see it ----------------------------------------------------
if (T.attend) {
  const w = world(90210), l = w.mk("food", 12, 60); w.C.setHour(36); const a = w.T.holds(l, { point: "register" }).amount;
  w.T.attend(l, true); w.C.setHour(36.4); const b = w.T.holds(l, { point: "register" }).amount;
  ok(b === a, "live: with you at the counter nothing goes in by itself", "$" + a + " then $" + b);
  const s = w.T.sale(l, { name: "Burger", amt: 9 }), c = w.T.holds(l, { point: "register" }).amount;
  ok(s && c === b + 9, "live: a $9 burger rung up is $9 in the drawer", "$" + b + " then $" + c);
  w.T.attend(l, false); w.C.setHour(38.1); let sold = w.T.sales(l, 36, 38.1).reduce((q, x) => q + x.amt, 0);
  ok(sold >= 9 && w.T.sales(l, 36, 36.4).reduce((q, x) => q + x.amt, 0) === 9, "live: your being there is not paid for twice", "$" + sold + " since");
} else ok(false, "live: the ledger can be attended");

console.log("\n  " + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);

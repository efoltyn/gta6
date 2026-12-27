/* ============================================================
   race/race_weekend.js — THE SEASON: six nights, one car, one wallet.
   No THREE, no DOM. Kept on the device.

   A night has a number of laps and a purse. What you bend you pay for, or
   you bring it back bent: the car goes to the next grid as you left it. The
   crew you can afford decides how long a stop takes. A sponsor has asked for
   something tonight and pays if he gets it. Points decide who has won the
   season after the last night. The other nine have them too, and they
   remember who put them in the wall.

   weekend.open({ names, sponsors, me, storage })
     .night          { n, of, name, laps, purse }
     .deal(entries, men)  what a new night does to the field: who starts where,
                     and what each of them still has against you (race_men.js
                     keeps that while the page is open; this brings it back)
     .finish(res)    after the flag. res: { order: [slot], out, led, best,
                     damage, like(slot): what he thinks of you, -1..1 }
                     -> { place, purse, sponsor: {name, want, pay, won}, bill,
                          points, table, champion }
     .bill()  .fix()  .crewCost()  .hire()  .crewK()  .times()  .qualified(t)
   One number is never two things: `cash` is what he has, now.
============================================================ */
(function (root) {
  "use strict";
  const KEY = "cbz.bullring.season";
  const NIGHTS = [
    { name: "Opening night", laps: 12, purse: 9000 },                      // one tank does it: nobody has to stop. After this everybody does
    { name: "Dollar dog night", laps: 18, purse: 10500 },
    { name: "The Grocery Hundred", laps: 20, purse: 12000 },
    { name: "County fair", laps: 22, purse: 13000 },
    { name: "Night of champions", laps: 24, purse: 16000 },
    { name: "The last one", laps: 30, purse: 26000 },
  ];
  const SHARE = [1, 0.62, 0.47, 0.38, 0.32, 0.27, 0.23, 0.2, 0.17, 0.15, 0.13, 0.12];
  const POINTS = [40, 35, 32, 29, 27, 25, 23, 21, 19, 17, 15, 13];
  const CREW = [{ k: 1.06, cost: 0 }, { k: 0.96, cost: 8000 }, { k: 0.88, cost: 16000 }, { k: 0.81, cost: 30000 }];
  const PARTS = { front: 4200, rear: 3000, left: 1700, right: 1700, engine: 7600, aero: 1300 };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // the same night asks the same thing, however often it is opened
  function hash(a, b) { let n = (a * 374761393 + b * 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }

  function open(o) {
    const store = o.storage || (function () { try { return root && root.localStorage; } catch (e) { return null; } })(), N = o.names.length, me = o.me;
    const fresh = () => ({ v: 1, season: 1, night: 0, cash: 6000, crew: 0, damage: {}, pts: new Array(N).fill(0), heat: new Array(N).fill(0), places: [], wins: 0, titles: 0, runs: 0, best: 0 });
    let st = null;
    try { st = JSON.parse(store && store.getItem(KEY)); } catch (e) { st = null; }
    if (!st || st.v !== 1 || !Array.isArray(st.pts) || st.pts.length !== N || !Number.isFinite(st.cash) || !(st.night >= 0 && st.night < NIGHTS.length)) st = fresh();
    const base = fresh(); for (const k in base) if (st[k] == null) st[k] = base[k];
    const save = () => { try { if (store) store.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private window: this night is not kept */ } };
    const W = { state: st, save, nights: NIGHTS.length };
    Object.defineProperty(W, "night", { get: () => Object.assign({ n: st.night + 1, of: NIGHTS.length }, NIGHTS[st.night]) });

    // the one the sponsor has asked for tonight
    W.wish = function () {
      const q = hash(st.season * 31 + st.night, 5), foe = W.rival(), pay = Math.round((1800 + 900 * st.night) / 100) * 100;
      if (foe >= 0 && q < 0.34) return { id: "beat", foe, pay: pay + 600, text: "Finish ahead of " + o.names[foe] };
      if (q < 0.55) return { id: "top5", pay, text: "Top five" };
      if (q < 0.75) return { id: "lead", pay: pay + 400, text: "Lead a lap" };
      if (q < 0.9) return { id: "clean", pay, text: "Bring the car home straight" };
      return { id: "podium", pay: pay + 1500, text: "Top three" };
    };
    // whoever has the most against you; if nobody has, whoever is nearest in the points
    W.rival = function () {
      let b = -1, h = 0.16; for (let i = 0; i < N; i++) if (i !== me && st.heat[i] > h) { h = st.heat[i]; b = i; }
      if (b < 0 && st.night > 0) { let d = 1e9; for (let i = 0; i < N; i++) if (i !== me) { const q = Math.abs(st.pts[i] - st.pts[me]); if (q < d) { d = q; b = i; } } }
      return b;
    };
    W.order = () => st.pts.map((p, i) => ({ slot: i, pts: p })).sort((a, b) => b.pts - a.pts || (a.slot === me ? -1 : b.slot === me ? 1 : a.slot - b.slot));

    /* the grid. First night: as they came. After that the points leader starts
       fifth and the ones behind him in front, or it would be a procession. A
       lap against the clock (W.qualified) puts you where you earned it. */
    W.deal = function (entries, men) {
      if (men && !W.met) { W.met = true; for (let i = 0; i < N; i++) if (i !== me && st.heat[i]) (men.regard[i] || (men.regard[i] = {}))[me] = -st.heat[i]; }
      const lead = W.order(), first = st.night === 0 && st.season === 1; let slots = null;
      if (!first) { const L = lead.map((x) => x.slot).filter((i) => i !== me); const five = L.splice(0, 5).reverse(); slots = five.concat(L); const at = W.grid != null ? W.grid : 5; slots.splice(clamp(at, 0, N - 1), 0, me); }
      else if (W.grid != null) { slots = entries.map((e) => e.i).filter((i) => i !== me); slots.splice(clamp(W.grid, 0, N - 1), 0, me); }
      for (const e of entries) {
        e.gridSlot = slots ? slots.indexOf(e.i) : null; if (!e._preset) e._preset = e.preset;
        // they get a little better every season
        e.preset = Object.assign({}, e._preset, { skill: clamp(e._preset.skill + 0.03 * Math.min(4, st.season - 1), 0.3, 1) });
      }
      return slots;
    };
    /* she is as he left her: beaten straight enough to start, and no straighter.
       The shell shows it where it is (race_wear.js dent), the motor has it in it. */
    const AT = { front: [0.42, 2.4, 0, -1], rear: [-0.4, -2.36, 0, 1], left: [0.98, 0.25, -1, 0], right: [-0.98, 0.1, 1, 0] };
    W.bend = function (car) {
      for (const k in PARTS) {
        const d = Math.min(k === "engine" ? 0.34 : 0.5, st.damage[k] || 0); if (d <= 0.02) continue; car.damage[k] = Math.max(car.damage[k], d);
        if (k === "engine") car.motor.health = 1 - d; const a = AT[k]; if (!a) continue;
        for (const s of [1, -0.6]) car.real.dent(a[2] ? a[0] : a[0] * s, a[2] ? a[1] + s * 0.9 : a[1], a[2], a[3], d * 0.3, true, -1, 1);
      }
    };
    // what the others do in a lap by themselves, for the clock to be beaten
    W.times = (entries) => entries.filter((e) => e.i !== me).map((e) => ({ slot: e.i, t: 14.12 + (1 - (e._preset || e.preset).skill) * 2.0 + (hash(e.i + 7, st.season * 40 + st.night) - 0.5) * 0.24 })).sort((a, b) => a.t - b.t);
    W.qualified = function (t, entries) { W.grid = W.times(entries).filter((x) => x.t < t).length; return W.grid; };

    // what he did to it before the race was even on (a lap against the clock)
    W.hurt = function (d) { for (const k in PARTS) st.damage[k] = clamp(Math.max(st.damage[k] || 0, d && d[k] || 0), 0, 1); save(); };
    // where he came in, each night of this season so far
    W.places = () => (st.night ? st.places.slice(-st.night) : []);

    W.finish = function (r) {
      const place = r.order.indexOf(me) + 1, nt = W.night, wish = W.wish(), out = { place, night: nt, points: POINTS[place - 1] || 10, purse: Math.round(nt.purse * (SHARE[place - 1] || 0.1) / 50) * 50 };
      r.order.forEach((slot, k) => { st.pts[slot] += (POINTS[k] || 10) + (r.led && r.led[slot] ? 2 : 0); });
      const d = r.damage || {}, won = wish.id === "beat" ? r.order.indexOf(me) < r.order.indexOf(wish.foe) : wish.id === "top5" ? place <= 5 : wish.id === "podium" ? place <= 3 : wish.id === "lead" ? !!(r.led && r.led[me]) : !r.out && Math.max(d.front || 0, d.rear || 0, d.left || 0, d.right || 0) < 0.15;
      out.sponsor = { name: o.sponsors[me], want: wish.text, pay: wish.pay, won };
      for (const k in PARTS) st.damage[k] = clamp(d[k] || 0, 0, 1);
      for (let i = 0; i < N; i++) st.heat[i] = i === me ? 0 : clamp(-0.5 * r.like(i), -0.5, 0.5);              // (slept on it, half: race_men.js does the same)
      st.cash += out.purse + (won ? wish.pay : 0); st.runs++; st.places.push(place); if (st.places.length > 40) st.places.shift(); if (place === 1) st.wins++; if (r.best > 0 && (!st.best || r.best < st.best)) st.best = r.best;
      out.bill = W.bill(); out.table = W.order(); out.last = st.night === NIGHTS.length - 1; out.champion = out.last ? out.table[0].slot : -1; if (out.champion === me) { st.titles++; st.cash += 20000; out.bonus = 20000; }
      W.grid = null; W.done = out;
      // the next night is on the calendar the moment this one is over: closing the page loses nothing
      st.night++; if (st.night >= NIGHTS.length) { st.night = 0; st.season++; W.last = out.table; st.pts = new Array(N).fill(0); }
      save(); return out;
    };
    // the bill for all of it, to the nearest fifty
    W.bill = function () { let c = 0; for (const k in PARTS) c += price(k); return c; };
    const price = (k) => { const q = st.damage[k] || 0; return q > 0.05 ? Math.round(PARTS[k] * (0.25 + 0.75 * q) / 50) * 50 : 0; };
    /* fix it: all of it if he has the money, else as much as he can pay for,
       the engine and the nose first */
    W.fix = function () {
      let paid = 0; for (const k of ["engine", "front", "aero", "rear", "right", "left"]) { const q = st.damage[k] || 0; if (q <= 0.05) { st.damage[k] = 0; continue; } const c = price(k), can = Math.min(c, st.cash - paid); if (can <= 0) break; paid += can; st.damage[k] = can >= c ? 0 : q * (1 - can / c); }
      st.cash -= paid; save(); return paid;
    };
    W.crewCost = () => (CREW[st.crew + 1] ? CREW[st.crew + 1].cost : 0);
    W.hire = function () { const c = W.crewCost(); if (!c || st.cash < c) return false; st.cash -= c; st.crew++; save(); return true; };
    W.crewK = () => CREW[clamp(st.crew, 0, CREW.length - 1)].k;
    W.wipe = function () { st = W.state = fresh(); save(); };
    return W;
  }
  const api = { open, NIGHTS, CREW, PARTS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) { const CBZ = root.CBZ = root.CBZ || {}; CBZ.race = CBZ.race || {}; CBZ.race.weekend = api; }
})(typeof window !== "undefined" ? window : null);

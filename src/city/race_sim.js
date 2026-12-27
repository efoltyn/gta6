/* ============================================================
   city/race_sim.js: CBZ.raceSim, HOW A RACE IS RUN AND WHAT IT PAYS.

   Nothing here draws. A field is run metre by metre: every animal has a speed
   it can hold, a tank it empties when it goes faster, a style, a rider who
   spends the tank well or badly; they block, draft, go round, lose ground on
   the turns and tire. Nobody decides who wins.

     run = raceSim.race({ m, field, kappa(p), width, dogs, rnd })
       field: [{ num, top, accel, wind, heart, style: "E"|"P"|"S", skill, d }]
       run.step(dt)     run.R: [{ num, p, d, v, tank, place, time, urge, out }]
       run.hand = { num, urge 0..1, steer -1..1, whip }    one of them is ridden by you
     raceSim.chances({ m, field, dogs, kappa }) -> [0..1]   how often each would win, from the post he drew
     raceSim.pools(chances, handle, rnd)                    pari-mutuel: what the crowd bets
       .at(k)           the money in at k (0 opening .. 1 off); .win .place .show .total
       .odds(i)  .pays(kind, order, i, j)  .bet(kind, i, j, stake)  .guess(kind, i, j)
     raceSim.frac(dec) -> "5-2"
============================================================ */
(function () {
  "use strict";
  const CBZ = (typeof window !== "undefined" ? window : globalThis).CBZ;
  if (!CBZ) return;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const gauss = (r) => { let u = 0; for (let i = 0; i < 6; i++) u += r(); return (u - 3) * 1.414; };

  // ---------------------------------------------------------------- what a body can do
  /* hold: the speed it can go on at; tank: metres it can put on top of that before it is empty */
  function engine(q, dogs, form) {
    const top = q.top * form, w = q.wind;
    return dogs ? { top: top, hold: top * (.80 + .05 * w), tank: 52 + 26 * w, acc: q.accel } : { top: top, hold: top * (.822 + .034 * w), tank: 74 + 40 * w, acc: q.accel };
  }
  const drain = (v, h) => (v > h ? (v - h) * (v / h) * (v / h) : -(h - v) * .3);
  // the speed that empties `tank` over `left` metres
  function even(e, left, tank) {
    let lo = e.hold * .94, hi = e.top; if (tank <= 0) return e.hold * .97;
    for (let i = 0; i < 9; i++) { const v = (lo + hi) / 2; if (drain(v, e.hold) * left / v > tank) hi = v; else lo = v; }
    return lo;
  }
  // early, pressing, from behind: how far off even pace, by how far they have gone
  const STYLE = { E: (k) => .026 * (1 - ss(.35, .7, k)), P: (k) => -.004 * (1 - ss(.3, .6, k)), S: (k) => -.027 * (1 - ss(.45, .68, k)) };

  const BANK = .15, POST = { horse: .42, dog: .55 };      // of the extra ground, what is left after the banking; of a wide draw, what is still there on the turns (and in the way)
  function race(o) {
    const rnd = o.rnd || Math.random, dogs = !!o.dogs, m = o.m, W = o.width || 20, LEN = dogs ? 1.05 : 2.6, WIDE = dogs ? .5 : 1.15, SIDE = dogs ? 1.5 : 1.05, sd = dogs ? .0062 : .0050;
    const R = o.field.map(function (q) {
      const form = q.form != null ? q.form : 1 + gauss(rnd) * sd, e = engine(q, dogs, form);
      return { num: q.num, q: q, e: e, p: 0, d: q.d, v: 0, tank: e.tank, tank0: e.tank, late: Math.max(0, .09 + gauss(rnd) * (dogs ? .05 : .09)), miss: gauss(rnd) * .012 * (1.15 - (q.skill == null ? .5 : q.skill)), lane: q.d, tL: rnd() * .4, urge: 0, whip: 0, time: 0, done: false, place: 0, out: 0, press: 0, wob: rnd() * 9, bump: 0 };
    });
    const run = { t: 0, R: R, m: m, over: false, hand: null, lead: null, finishers: [] }, kap = o.kappa || function () { return 0; };

    function want(r) {
      const left = m - r.p, k = r.p / m;
      if (r.done) return Math.max(r.time2 || 0, 0);
      const H = run.hand && run.hand.num === r.num ? run.hand : null;
      if (H) {                                                                    // yours: hold him, sit still, or ask
        const u = H.urge == null ? .5 : H.urge; r.urge = u; if (H.whip) { H.whip = 0; r.whip = 1.5; }
        const cruise = Math.min(r.e.top, even(r.e, left, r.tank)); return u < .5 ? lerp(r.e.hold * .86, cruise, u * 2) : lerp(cruise, r.e.top, (u - .5) * 2);
      }
      let v = even(r.e, Math.max(left, 25), r.tank);
      if (dogs) v = lerp(r.e.top * .995, v, ss(.05, .5, k));                     // a dog does not wait
      else v *= 1 + STYLE[r.q.style || "P"](k) + r.miss * (1 - ss(.7, .95, k));
      r.urge = dogs ? 1 : clamp(.25 + .75 * ss(420, 180, left), 0, 1); if (!dogs && left < 260 && r.whip <= 0 && rnd() < .012) r.whip = .9;
      return Math.min(r.e.top, v);
    }

    function step(dt) {
      run.t += dt; const by = R.slice().sort(function (a, b) { return b.p - a.p; });
      for (let i = 0; i < by.length; i++) {
        const r = by[i]; if (run.t < r.late) continue;
        let v = want(r), draft = 0, wall = null, gapW = 1e9;
        for (const f of by) { if (f === r) continue; const g = f.p - r.p; if (g <= 0 || g > 9) continue; const s = Math.abs(f.d - r.d); if (s < WIDE * 1.15 && g < 8.5) draft = Math.max(draft, 1 - g / 9); if (s < WIDE && g < gapW) { gapW = g; wall = f; } }
        const free = v; if (wall) { const lim = wall.v + (gapW - LEN) * 1.3; if (lim < v) v = Math.max(lim, wall.v - 2.2); }
        // tired: the hold itself goes, slower for one with heart
        if (r.tank <= 0 && !r.done) { r.out = Math.min(1, r.out + dt * (.17 - .11 * r.q.heart)); v = Math.min(v, r.e.hold * (1.0 - .085 * r.out)); }
        // eye to eye: one with heart finds a little, one without shortens
        if (!dogs && !r.done && m - r.p < 350) { let near = false; for (const f of by) if (f !== r && Math.abs(f.p - r.p) < 2 && Math.abs(f.d - r.d) < 3) near = true; if (near) v *= 1 + (r.q.heart - .5) * .010; }
        if (r.whip > 0) { r.whip -= dt; if (r.tank > 0) v *= 1.012 + .012 * r.q.heart; }
        if (r.bump > 0) { r.bump -= dt; v *= .93; }
        const a = r.e.acc * (1.06 - Math.pow(r.v / (r.e.top * 1.02), 2.2)); r.v += clamp(v - r.v, -(r.done ? 1.7 : 3.4) * dt, Math.max(.35, a) * dt); r.press = clamp((free - v) / 1.2, 0, 1);
        if (!r.done && run.t > 2) r.tank = Math.min(r.tank0, r.tank - drain(r.v * (1 - .016 * draft), r.e.hold) * dt);
        else if (!r.done) r.tank -= r.v * .1 * dt;
        // over the ground: out from the rail it is further round, and the banking gives some of that back
        const p0 = r.p; r.p += r.v * dt / (1 + kap(r.p) * r.d * BANK);
        if (!r.done && r.p >= m) { r.done = true; r.time = run.t - dt + dt * (m - p0) / (r.p - p0); run.finishers.push(r); r.time2 = r.v * .8; }
        if (r.done) r.time2 = Math.max(dogs ? 5 : 7.5, r.time2 - dt * .9);
      }
      steer(dt, by);
      by.sort(function (a, b) { return a.done && b.done ? a.time - b.time : b.p - a.p; }); by.forEach(function (r, i) { r.place = i + 1; }); run.lead = by[0];
      run.over = run.finishers.length === R.length; return run;
    }

    // where across the track: down to the rail when it is free, round what is in the way
    function steer(dt, by) {
      for (const r of R) {
        if (run.t < r.late + (dogs ? .35 : 1.2)) continue; const turn = kap(r.p) > .001 || kap(r.p + 60) > .001, H = run.hand && run.hand.num === r.num && !r.done ? run.hand : null;
        if (H) { r.d += clamp(H.steer || 0, -1, 1) * 1.9 * dt * clamp(r.v / 12, .3, 1); }
        else {
          r.tL -= dt; if (r.tL <= 0) {
            r.tL = .35 + rnd() * .3; let best = 1e9, bd = r.lane; const hug = dogs ? (r.q.style === "S" ? 2.4 : r.q.style === "E" ? .7 : 1.4) : .9 + (r.q.style === "S" ? .6 : 0);
            for (let k = -3; k <= 4; k++) {
              const d = clamp(r.d + k * SIDE * .62, .7, W - 1); let c = Math.abs(d - r.d) * .5 + Math.max(0, d - hug) * (turn ? .95 : .30);
              for (const f of by) { if (f === r) continue; const g = f.p - r.p, s = Math.abs(f.d - d); if (s < WIDE * 1.05 && g > -LEN * .95 && g < 11) { const close = r.v - f.v + (r.press > .05 ? .8 : 0); if (g < LEN * .95) c += 24; else if (close > -.2 || g < 4) c += (1 - g / 11) * (7 + 6 * Math.max(0, close)); } }
              if (c < best) { best = c; bd = d; }
            } r.lane = bd;
          }
          const w = clamp((r.lane - r.d) * 1.5, -1, 1) * (dogs ? 1.9 : 1.35); r.d += w * dt * clamp(r.v / 8, 0, 1);
        }
        r.d = clamp(r.d + Math.sin(run.t * 1.3 + r.wob) * .03 * dt, .65, W - .8);
      }
      // two bodies are never in one place
      for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
        const a = R[i], b = R[j], g = Math.abs(a.p - b.p), s = b.d - a.d; if (g >= LEN * .92 || Math.abs(s) >= WIDE * .92) continue;
        const push = (WIDE * .92 - Math.abs(s)) * .5 * Math.min(1, dt * 9), sg = s >= 0 ? 1 : -1; a.d = clamp(a.d - push * sg, .65, W - .8); b.d = clamp(b.d + push * sg, .65, W - .8); if (dogs && kap(a.p) > .002 && rnd() < .02) (a.p < b.p ? a : b).bump = .35;
      }
    }
    run.step = step; return run;
  }

  // ---------------------------------------------------------------- how good is each, alone, over this distance
  function solo(q, m, dogs) {
    const e = engine(q, dogs, 1); let t = .1, p = 0, v = 0, tank = e.tank; const dt = .1;
    while (p < m && t < 400) { let w = even(e, Math.max(m - p, 25), tank); if (dogs) w = lerp(e.top * .995, w, ss(.05, .5, p / m)); if (tank <= 0) w = Math.min(w, e.hold * .97); v += clamp(w - v, -3.4 * dt, Math.max(.35, e.acc * (1.06 - Math.pow(v / (e.top * 1.02), 2.2))) * dt); if (t > 2) tank -= drain(v, e.hold) * dt; else tank -= v * .1 * dt; p += v * dt; t += dt; }
    return t - (p - m) / Math.max(1, v);
  }
  function chances(o) {
    // how far round it is altogether, so what each metre of his draw costs him
    let turn = 0; if (o.kappa) for (let p = 3; p < o.m; p += 6) turn += o.kappa(p) * 6; const wide = turn * BANK * (o.dogs ? POST.dog : POST.horse) / 17;
    const T = o.field.map(function (q) { return solo(q, o.m, o.dogs) * (1 - .0010 * ((q.skill == null ? .5 : q.skill) - .5)) - (q.heart - .5) * .16 + (q.d || 0) * wide; }), n = T.length, best = Math.min.apply(null, T), sd = (o.dogs ? .0062 : .0050) * best * (o.dogs ? 1.08 : .9) + (o.dogs ? .16 : .08);
    // the chance that i's day beats everybody's
    const P = T.map(function (t) { let s = 0; for (let k = -30; k <= 30; k++) { const z = k / 10, x = t + z * sd; let q = Math.exp(-z * z / 2); for (let j = 0; j < n; j++) if (T[j] !== t || j !== T.indexOf(t)) q *= 1 - cdf((x - T[j]) / sd); s += q; } return s; });
    const S = P.reduce(function (a, b) { return a + b; }, 0) || 1; return P.map(function (p) { return p / S; });
  }
  function cdf(z) { const t = 1 / (1 + .2316419 * Math.abs(z)), d = .3989423 * Math.exp(-z * z / 2), p = d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; }

  // ---------------------------------------------------------------- the money
  const TAKE = { win: .16, place: .16, show: .16, exacta: .21 }, FR = [[1, 9], [1, 5], [2, 5], [1, 2], [3, 5], [4, 5], [1, 1], [6, 5], [7, 5], [3, 2], [8, 5], [9, 5], [2, 1], [5, 2], [3, 1], [7, 2], [4, 1], [9, 2], [5, 1], [6, 1], [7, 1], [8, 1], [9, 1], [10, 1], [12, 1], [15, 1], [20, 1], [25, 1], [30, 1], [40, 1], [50, 1], [60, 1], [80, 1], [99, 1]];
  function frac(dec) { const x = dec - 1; let b = FR[0]; for (const f of FR) if (f[0] / f[1] <= x + .025) b = f; return b[0] + "-" + b[1]; }
  const norm = function (L) { const s = L.reduce(function (a, b) { return a + b; }, 0) || 1; return L.map(function (x) { return x / s; }); };
  // Harville: i first and j second; i in the first two, three
  const pair = (P, i, j) => P[i] * P[j] / Math.max(.02, 1 - P[i]);
  function inTop(P, i, k) {
    let s = P[i]; const n = P.length; for (let a = 0; a < n; a++) if (a !== i) s += pair(P, a, i);
    if (k > 2) for (let a = 0; a < n; a++) if (a !== i) for (let b = 0; b < n; b++) if (b !== i && b !== a) s += pair(P, a, b) * P[i] / Math.max(.02, 1 - P[a] - P[b]); return s;
  }
  function pools(P, handle, rnd) {
    rnd = rnd || Math.random; const n = P.length, blur = (s, pw) => norm(P.map(function (p) { return Math.pow(p + .004, pw) * Math.exp(gauss(rnd) * s); }));
    const line = blur(.26, .86), fin = blur(.17, .95), size = { win: handle * .42, place: handle * .16, show: handle * .13, exacta: handle * .29 };
    const mine = { win: line.map(() => 0), place: line.map(() => 0), show: line.map(() => 0), exacta: {} };
    const pl = fin.map(function (_, i) { return inTop(fin, i, 2); }), sh = fin.map(function (_, i) { return inTop(fin, i, 3); }), plN = norm(pl.map((x) => Math.pow(x, 1.08))), shN = norm(sh.map((x) => Math.pow(x, 1.1)));
    const B = { line: line, k: 0, win: 0, place: 0, show: 0, exacta: 0 };
    const share = function (kind, i) { const L = kind === "win" ? null : kind === "place" ? plN : shN; return kind === "win" ? lerp(line[i], fin[i], ss(0, .8, B.k)) : L[i]; };
    const sum = (o) => (Array.isArray(o) ? o : Object.values(o)).reduce((a, b) => a + b, 0);
    B.at = function (k) { B.k = clamp(k, 0, 1); const f = .05 + .30 * B.k + .65 * B.k * B.k * B.k; for (const q of ["win", "place", "show", "exacta"]) B[q] = size[q] * f + sum(mine[q]); B.total = B.win + B.place + B.show + B.exacta; return B; };
    const on = (kind, i) => (B[kind] - sum(mine[kind])) * share(kind, i) + mine[kind][i];
    const cut = (x) => Math.max(1.05, Math.floor(x * 20 + 1e-6) / 20);                       // (they keep the pennies)
    B.odds = (i) => cut(B.win * (1 - TAKE.win) / Math.max(1, on("win", i)));
    B.pays = function (kind, order, i, j) {
      if (kind === "win") return order[0] === i ? B.odds(i) : 0;
      if (kind === "exacta") { if (order[0] !== i || order[1] !== j) return 0; const key = i + ">" + j, base = B.exacta - sum(mine.exacta), w = base * pair(fin, i, j) + (mine.exacta[key] || 0); return cut(B.exacta * (1 - TAKE.exacta) / Math.max(1, w)); }
      const k = kind === "place" ? 2 : 3, L = order.slice(0, k); if (L.indexOf(i) < 0) return 0;
      const win = L.reduce(function (a, q) { return a + on(kind, q); }, 0), over = Math.max(0, B[kind] * (1 - TAKE[kind]) - win) / k; return cut(1 + over / Math.max(1, on(kind, i)));
    };
    // what the slip can tell you beforehand: win is the board; the others hang on who comes with it
    B.guess = function (kind, i, j) {
      if (kind === "win") return B.odds(i); if (kind === "exacta") return j == null || j === i ? 0 : B.pays("exacta", [i, j], i, j);
      const by = fin.map((p, q) => [p, q]).sort((a, b) => b[0] - a[0]).map((x) => x[1]).filter((q) => q !== i); return B.pays(kind, kind === "place" ? [i, by[0]] : [i, by[0], by[2] == null ? by[1] : by[2]], i);
    };
    B.bet = function (kind, i, j, stake) { if (kind === "exacta") mine.exacta[i + ">" + j] = (mine.exacta[i + ">" + j] || 0) + stake; else mine[kind][i] += stake; B.at(B.k); };
    B.at(0); return B;
  }
  CBZ.raceSim = { race: race, chances: chances, pools: pools, frac: frac, solo: solo, gauss: gauss };
})();

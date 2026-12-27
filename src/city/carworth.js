/* ============================================================
   city/carworth.js — WHAT A CAR IS WORTH, WHOLE AND IN PIECES.

   OWNER (chop shop): "when you go to chop shop to either sell or modify really
   cool options ... all physical assets logic and see how each of these ideas
   combines".

   The one book a chop shop reads. Pure: numbers in, numbers out, no scene, no
   dice (tools/chopshop-check.mjs runs it as it is).

   A car is its parts and the body they hang on. Every part has a share of what
   the car is worth, a weight, the time it takes to get it off, and a condition
   read from what is really wrong with it (city/crashphys.js: engineHp, the
   parts a crash broke, how far each side is folded). A part that is not there
   is worth nothing and weighs nothing.

     look(s) -> { parts: [part], body, whole, strip, shell, right, kg }
       s     { value, owned, hp, burnt, hot, P (car._parts), crash (car._crash),
               flats, doors: ["FL", ..], bumpers, hood, motor (its kind), kg }
       part  { id, kind, name, cond 0..1, pay, kg, sec }
       whole what he gives for it as it stands   strip  all its parts, one by one
       shell the bare body, by weight            right  { cost, sec, jobs } to
                                                 put it right again

   WHY ANYBODY STRIPS. Whole is quick: he pays a share of the lot and has the
   work himself. In pieces every part is sold as a part. A clean car with papers
   is worth more whole; a stolen one, or one with its nose in, is worth more in
   pieces, and that takes minutes on his lift.
   ============================================================ */
(function (root) {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // share of the car's value, new; kilograms; seconds with an air wrench
  const PART = {
    motor: { share: 0.30, kg: 165, sec: 26, name: "engine" },
    hood:  { share: 0.05, kg: 18, sec: 6, name: "hood" },
    door:  { share: 0.05, kg: 27, sec: 8, name: "door" },
    wheel: { share: 0.035, kg: 22, sec: 5, name: "wheel" },
    bump:  { share: 0.03, kg: 9, sec: 6, name: "bumper" },
  };
  /* What he pays: a car with papers whole, a stolen one whole, a part; a part
     with a number stamped in it that somebody may be looking for; a kilo of
     what is left. (The first two are economy.js's, passed in as s.rate.) */
  const RATE = { owned: 0.85, stolen: 0.42, part: 0.92, numbered: 0.72, scrap: 0.22 };
  const BODY = 0.18;                                        // the body's own share, beside its parts'
  const SIDE = { FL: "left", RL: "left", FR: "right", RR: "right" };

  /* A car that cost what a street of houses costs cannot be sold round a corner: there are
     three men who could pay it and all three know whose it is. Up to KNOWN a buyer without
     papers looks at the car, over it he pays a fiftieth. */
  const KNOWN = 3.5e6, street = (v) => (v > KNOWN ? KNOWN + (v - KNOWN) / 50 : v);
  // how good is it, 0..1; null: it is not there
  function motorCond(hp, burnt, P) { if (P && P.motor) return null; if (burnt) return 0.03; return hp >= 85 ? 1 : hp <= 0 ? 0.10 : 0.10 + 0.90 * Math.pow(hp / 85, 1.3); }
  function cond(kind, n, s) {
    const P = s.P, C = s.crash || {}, burnt = !!s.burnt;
    if (kind === "motor") return motorCond(s.hp == null ? 100 : s.hp, burnt, P);
    if (kind === "hood") return P && P.hood ? null : burnt ? 0.1 : 1 - clamp((C.front || 0) / 0.32, 0, 0.9);
    if (kind === "door") { const d = P ? P.doors[n] | 0 : 0; if (d === 3) return null; return burnt ? 0.1 : (d === 2 ? 0.55 : d === 1 ? 0.6 : 1) * (1 - clamp((C[SIDE[n]] || 0) / 0.4, 0, 0.85)); }
    if (kind === "wheel") { const b = 1 << n; if (P && P.gone & b) return null; const bend = P ? P.cam[n] + Math.abs(P.toe[n]) : 0; return burnt ? 0.15 : (bend > 0.06 ? 0.25 : 1) * ((s.flats | 0) & b ? 0.6 : 1); }
    if (kind === "bump") { const b = P ? P.bump[n] : 0; if (b === 2) return null; return burnt ? 0 : (b === 1 ? 0.35 : 1) * (1 - clamp((C[n] || 0) / 0.25, 0, 0.9)); }
    return 0;
  }
  const NAMES = { "door:FL": "front left door", "door:FR": "front right door", "door:RL": "rear left door", "door:RR": "rear right door",
    "wheel:0": "front left wheel", "wheel:1": "front right wheel", "wheel:2": "rear left wheel", "wheel:3": "rear right wheel", "bump:front": "front bumper", "bump:rear": "rear bumper" };
  function ids(s) {
    const L = [];
    if (s.motor) L.push("motor"); if (s.hood !== false) L.push("hood");
    for (const d of s.doors || []) L.push("door:" + d);
    if (s.wheels !== 0) for (let i = 0; i < 4; i++) L.push("wheel:" + i);
    if (s.bumpers) L.push("bump:front", "bump:rear");
    return L;
  }
  function bodyCond(s) {
    const C = s.crash || {}, P = s.P;
    if (s.burnt) return 0.02;
    return clamp(1 - ((C.front || 0) + (C.rear || 0) + (C.left || 0) + (C.right || 0)) / 1.1 - (P ? P.roof * 0.6 : 0), 0.05, 1);
  }
  function look(s) {
    const value = street(s.value || 3000), R = Object.assign({}, RATE, s.rate), rate = s.owned ? R.owned : R.stolen, parts = [];
    // a two-door car has the same worth in it as a four-door: its doors are the bigger ones
    const n = ids(s), each = {}; let all = BODY; for (const id of n) { const k = id.split(":")[0]; each[k] = (each[k] || 0) + 1; }
    const share = (k) => (k === "door" ? 0.20 / Math.max(1, each.door) : PART[k].share);
    let have = 0, strip = 0, gone = 0, sec = 0, cost = 0; const jobs = [];
    for (const id of n) {
      const q = id.split(":"), k = q[0], w = share(k); all += w;
      const c = cond(k, k === "wheel" ? +q[1] : q[1], s), D = PART[k];
      if (c == null) { gone += D.kg; cost += w * 1.15; sec += D.sec * 1.2; jobs.push(id); continue; }
      const stamped = k === "motor" || k === "door";
      const p = { id: id, kind: k, name: NAMES[id] || D.name, cond: c, pay: Math.round(value * w * c * (s.owned || !stamped ? R.part : R.numbered)), kg: D.kg, sec: D.sec };
      parts.push(p); have += w * c; strip += p.pay;
      if (c < 0.97) { cost += w * (1 - c) * 1.15; sec += D.sec * 1.5; jobs.push(id); }
    }
    const b = bodyCond(s); have += BODY * b; if (b < 0.97) { cost += BODY * (1 - b) * 1.4; sec += 30 * (1 - b) + 6; jobs.push("body"); }
    if (s.glass) { cost += Math.min(8, s.glass) * 0.012; sec += Math.min(8, s.glass) * 3; if (jobs.indexOf("body") < 0) jobs.push("body"); }          // a window out, or crazed
    const kg = Math.max(250, (s.kg || 1400) - gone), pct = clamp(have / all, 0, 1);
    return { parts: parts, body: b, pct: pct, whole: Math.max(Math.round(kg * R.scrap * 0.6), Math.round(value * rate * Math.pow(pct, 1.5))), strip: strip,
      shell: Math.round((kg - parts.reduce((a, p) => a + p.kg, 0)) * R.scrap), right: { cost: Math.round(value * cost), sec: sec, jobs: jobs }, kg: kg };
  }
  // the word for it, for a card
  function word(pct, onFire) { return onFire ? "on fire" : pct > 0.93 ? "clean" : pct > 0.7 ? "dented" : pct > 0.42 ? "wrecked" : pct > 0.2 ? "barely running" : "totaled"; }

  const API = { PART: PART, RATE: RATE, NAMES: NAMES, look: look, word: word, street: street };
  if (root.CBZ) root.CBZ.carWorth = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);

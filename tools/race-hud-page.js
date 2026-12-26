/* A pretend race for CBZ.raceHud (src/ui/race_hud.js), to look at it and to check it.
     tools/race-hud-page.html?kind=horse|dog|car|sprint&at=<seconds>&touch=1      or, inside the game:
     const F = raceHudFake("horse", { faces: [...] }); F.to(30)                    (to(t): run the race on to t seconds) */
window.raceHudFake = function (kind, opt) {
  "use strict";
  opt = opt || {};
  const HUD = CBZ.raceHud;
  // the cloths and jackets a real track uses, by number
  const CLOTH = ["#d8202c", "#f4f4f0", "#1f4fb5", "#f5d21c", "#1a8a3c", "#15171b", "#f07a1a", "#f08bb5", "#35c4c9", "#6a2f9a", "#9aa0a6", "#a6d52a", "#7a4a2a", "#7d1830"];
  const JACKET = ["#d8202c", "#1f4fb5", "#f4f4f0", "#1a8a3c", "#15171b", "#f07a1a", "#35c4c9", "#f5d21c"];
  const K = {
    horse: { n: 10, straight: 402, r: 128, dist: 1207, laps: 1, v: 16.6, unit: "furlong", digits: 2, title: "Race 6 · Maiden Claiming", me: 3, chute: true,
      names: ["Copper Kettle", "Midnight Ledger", "Sal's Gamble", "Dockside Rose", "Iron Wager", "Lucky Ashtray", "Parade Rest", "Gin Rummy", "Old Receipt", "Tuesday Money", "Paper Moon", "Harbor Light", "Second Helping", "Blue Notice"] },
    dog: { n: 8, straight: 118, r: 38, dist: 503, laps: 1, v: 16.4, unit: "m", digits: 2, title: "Race 3 · 503 m", me: 5,
      names: ["Tin Rabbit", "Knuckles", "Blue Streak", "Mrs Biscuit", "Nine Lives", "Rocket Sal", "Gravel", "Fast Eddie"] },
    car: { n: 10, straight: 200, r: 64, laps: 5, v: 61, digits: 3, title: "Bullring · Final", me: 4, names: ["Harlan", "Okafor", "Brandt", "Castillo", "You", "Lindqvist", "Marchetti", "Pryce", "Tanaka", "Doyle"] },
    sprint: { n: 2, open: true, dist: 320, laps: 1, v: 38, digits: 3, title: "320 metres", me: 0, names: ["You", "Vic Moretti"] },
  }[kind];
  const n = opt.n || K.n, lap = K.open ? K.dist : 2 * K.straight + 2 * Math.PI * K.r, dist = K.dist || lap * K.laps, S0 = K.open ? 0 : -dist, joins = K.chute ? K.straight / 2 + Math.PI * K.r - lap : 0;
  // s metres past the finish post, run to the left (counter-clockwise), as every track here
  function at(s, d) {
    if (K.open) return { x: d * 3, z: -s, h: -Math.PI / 2 };
    if (K.chute && s < joins) { const e = at(joins + 0.01, d); return { x: e.x + joins - s, z: e.z, h: e.h }; }      // down the chute
    const L = K.straight, a = Math.PI * K.r, half = L + a;
    s = ((s + L / 2) % lap + lap) % lap; const back = s >= half; if (back) s -= half;
    let x, z, h; if (s < L) { x = s - L / 2; z = K.r + d; h = 0; } else { const t = (s - L) / K.r; x = L / 2 + Math.sin(t) * (K.r + d); z = Math.cos(t) * (K.r + d); h = -t; }
    return back ? { x: -x, z: -z, h: h + Math.PI } : { x, z, h };
  }
  const pts = []; for (let s = 0; s <= (K.open ? K.dist : lap - 5); s += K.open ? K.dist : 5) { const p = at(s, 0); pts.push([p.x, p.z]); }
  const track = { pts, closed: !K.open, start: pts[0] };
  if (K.chute) {                                        // the gate stands down the chute, on the back straight's own line
    const g = at(S0, 0), e = at(joins + 60, 0); track.start = [g.x, g.z]; track.finish = pts[0]; track.chute = [[g.x, g.z], [e.x, e.z]];
  } else if (!K.open && K.dist) {
    const g = at(S0, 0); track.start = [g.x, g.z]; track.finish = pts[0]; }
  const colour = (i) => (kind === "horse" ? CLOTH : kind === "dog" ? JACKET : ["#c62828", "#1f4fb5", "#2b2f36", "#f07a1a", "#1a8a3c", "#f5d21c", "#6a2f9a", "#9aa0a6", "#35c4c9", "#e8e8e4"])[i % 14];
  const racers = Array.from({ length: n }, (_, i) => ({ key: "r" + i, label: K.names[i], color: colour(i), num: kind === "sprint" ? null : kind === "car" ? [3, 8, 11, 22, 17, 42, 48, 54, 88, 91][i] : i + 1, face: opt.faces ? opt.faces[i % opt.faces.length] || null : null }));
  const pace = (i, t) => K.v * t * (1 - Math.exp(-t / 2.2)) * (1 + 0.012 * Math.sin(i * 2.4) + 0.02 * Math.sin(t / 7 + i * 1.7)) - (kind === "car" ? i * 7 : 0);
  HUD.start({ id: kind, title: K.title, track, laps: K.laps, digits: K.digits, unit: K.unit, me: "r" + K.me, racers });
  let now = 0; const home = {};
  function frame(t) {
    const run = racers.map((r, i) => ({ r, i, m: home[i] ? dist + 40 : pace(i, t) }));
    for (const q of run) if (q.m >= dist && !home[q.i]) home[q.i] = t;
    run.sort((a, b) => (home[a.i] || 1e9) - (home[b.i] || 1e9) || b.m - a.m);
    const pos = {}, my = run.findIndex((q) => q.i === K.me), gap = (q) => (q ? (kind === "sprint" ? Math.abs(Math.round(q.m - run[my].m)) + " m" : Math.abs(q.m - run[my].m) / K.v) : null);
    run.forEach((q, k) => { const p = at(S0 + q.m, 2 + (q.i * 5 % 7)); pos[q.r.key] = { x: p.x, z: p.z, heading: p.h, place: k + 1 }; });
    const m = run[my].m, done = Math.max(0, Math.floor(m / lap));
    HUD.update({ time: t, lap: done + 1, left: dist - m, place: my + 1, last: done ? lap / K.v + done * 0.07 : null, best: done ? lap / K.v + 0.07 : null, ahead: gap(run[my - 1]), behind: gap(run[my + 1]), note: opt.word, racers: pos });
    if (run.every((q) => home[q.i]) || home[K.me] && t > home[K.me] + 6) F.done || (F.done = true, HUD.finish({ place: my + 1, time: home[K.me], hold: 0, note: opt.note || (kind === "sprint" ? "Won $400" : ""), rows: run.map((q, k) => ({ key: q.r.key, place: k + 1, label: q.r.label, time: home[q.i] || "", you: q.i === K.me })) }));
    return { place: my + 1, m };
  }
  const F = { K, dist, lap, racers, track, frame, done: false, now: () => now, to(t) { let q; while (now < t) { now = Math.min(t, now + 1 / 30); q = frame(now); } return q; } };
  return F;
};

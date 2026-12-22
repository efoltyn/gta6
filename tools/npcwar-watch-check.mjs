#!/usr/bin/env node
/* tools/npcwar-watch-check.mjs — WHAT SOMEBODY WATCHING WOULD CALL STUPID OR
   BROKEN, counted, on every rifleman of the infantry core.

   tools/npcwar-ai-metrics.mjs scores the page's own men (crews, bare hands,
   launchers); since 2026-10-28 every rifleman is a row of the core
   (src/battle/core/infantry.js), and nothing scored those. This runs the core
   alone (tools/lib/infantry-node.mjs) at the page's own step on open ground
   and among walls, logs every man's state every step, and counts:

   SOLDIERS (per man-minute in contact unless said)
     bareS     s standing still in the enemy's plain sight (most of him showing),
               upright, not firing
     wallS     the same with only his head and chest showing over something: a
               man up at a wall, looking for his shot
     openPct   % of the time he is stationary and an enemy can see most of him
     reloadPct % of reload time upright (not flat, not ducked) in plain sight
     lanePct   % of rounds fired with a mate standing in the line of fire
     ffHits    rounds that hit their own side, per 1,000 fired
     bunchPct  % of samples with two mates inside 2.5 m
     overlap   s inside another living man (0.55 m)
     inWall    s with his feet inside a wall, a crate or a house (not going over it)
     dither    direction reversals (not the step out from a corner and back)
     wounded   % of the downed who crawl, are dragged or are aided
   PICTURE (per man-minute alive)
     flips     posture there-and-back inside 1.5 s (not working a wall: up, down)
     changes   posture changes
     snapTurn  body turns faster than 9 rad/s
     jerk      speed jumps of more than 2.4 m/s inside one step
     sideFire  rounds fired with his body turned more than 75 degrees off the shot
     backFire  rounds fired while running away from the mark
     slide     s moving in a posture that does not move, past the half second a dive takes
     markFlip  his mark changed there and back inside 1.5 s
     ghostMove dead men who moved, or changed posture
   and what the fight was: how long, the losses, the share of time spent
   standing / kneeling / flat / moving, rounds a man a minute.

     node tools/npcwar-watch-check.mjs                 every scene, a table
     node tools/npcwar-watch-check.mjs walls --seeds 4 one scene
     node tools/npcwar-watch-check.mjs --json
     NPCWAR_ROOT=<tree> node tools/npcwar-watch-check.mjs   the same on another tree (a before)
     node tools/npcwar-watch-check.mjs --check         exit 1 past the limits below */
import { ctx, field, coverField, side, battle } from "./lib/infantry-node.mjs";
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 ? argv[i + 1] : d; };
const flag = (k) => argv.includes("--" + k);
const names = argv.filter((a, i) => !a.startsWith("--") && !(i && argv[i - 1].startsWith("--") && ["seeds", "secs"].includes(argv[i - 1].slice(2))));
const DBG = flag("why");                 // --why: what the overlaps, walls, reversals and jerks were doing
const SEEDS = +opt("seeds", 4), SECS = +opt("secs", 240);

const SCENES = [
  { id: "open", label: "open ground, 30 v 30 US mirror, 300 m", a: ["usa"], b: ["usa"], na: 30, nb: 30, gap: 300, ground: "rolling" },
  { id: "walls", label: "walls and crates, 30 v 30 US mirror, 180 m", a: ["usa"], b: ["usa"], na: 30, nb: 30, gap: 180, ground: "rolling", cover: "walls" },
  { id: "town", label: "a town, 40 US v 60 IRGC, 180 m", a: ["usa"], b: ["irgc"], na: 40, nb: 60, gap: 180, ground: "rolling", cover: "town" },
  { id: "hold", label: "30 US hold, 60 regulars attack (AK, pro), 300 m, folds", a: ["usa"], b: ["-", { trn: "pro", gun: "ak47" }], na: 30, nb: 60, gap: 300, ground: "folds", hold: 0 },
  { id: "horde", label: "100 US v 500 IRGC, open, 350 m", a: ["usa"], b: ["irgc"], na: 100, nb: 500, gap: 350, ground: "rolling", seeds: 1 },
];
const KEYS = ["bareS", "wallS", "openPct", "reloadPct", "lanePct", "ffHits", "bunchPct", "overlap", "inWall", "dither", "wounded",
  "flips", "changes", "snapTurn", "jerk", "sideFire", "backFire", "slide", "markFlip", "ghostMove"];

function place(N, gap) {
  return (s, i) => {
    const n = N[s], sq = (i / 10) | 0, slot = i % 10, wide = Math.min(Math.ceil(n / 10), 12), col = sq % wide, row = (sq / wide) | 0;
    const west = s === 0, fx = west ? 1 : -1;
    const nn = Math.min(wide, Math.ceil(n / 10));
    const lat = (col - (nn - 1) / 2) * 34, k = slot === 0 ? 0 : slot <= 4 ? slot : slot - 5, sd = slot === 0 ? 0 : slot <= 4 ? -1 : 1;
    const back = row * 40 + (slot === 0 ? 0 : 3 + k * 4), latm = lat + sd * (4 + k * 4), x0 = west ? -gap / 2 : gap / 2;
    return { x: x0 - fx * back, z: west ? latm : -latm, h: west ? Math.PI / 2 : -Math.PI / 2 };
  };
}
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

function run(S, seed) {
  const CBZ = ctx().CBZ, BI = CBZ.battleInfantry;
  const g = field({ kind: S.ground, seed: 301 + seed, half: Math.max(520, S.gap + 260) });
  const cv = S.cover ? coverField(g, { kind: S.cover, seed: 11 + seed }) : null;
  const sa = side(S.a[0], S.a[1]), sb = side(S.b[0], S.b[1]);
  const pl = place([S.na, S.nb], S.gap);
  const clear = (s, i) => {
    // (nobody forms up inside a wall)
    const p = pl(s, i);
    if (!cv) return p;
    for (let t = 0; t < 40; t++) {
      let hit = false;
      for (const b of cv.boxes) if (p.x > b.x0 - 1.2 && p.x < b.x1 + 1.2 && p.z > b.z0 - 1.2 && p.z < b.z1 + 1.2) { hit = true; break; }
      if (!hit) break;
      p.x -= (s === 0 ? 1 : -1) * 1.7;
    }
    return p;
  };
  const B = battle({ ground: g, cover: cv, seed: seed * 104729 + S.na, a: sa, b: sb, na: S.na, nb: S.nb, place: clear });
  const I = B.I, C = B.S.cols, n = B.S.rows, DT = 1 / 30;
  I.order[0] = S.hold === 0 ? { kind: "hold", x: NaN, z: NaN } : { kind: "advance", x: S.gap / 2, z: 0 };
  I.order[1] = S.hold === 1 ? { kind: "hold", x: NaN, z: NaN } : { kind: "advance", x: -S.gap / 2, z: 0 };
  I.shotR = 1e6;
  const F = BI.SHOT_F, EV = BI.EV;
  const P = Array.from({ length: n }, (_, r) => ({ x: C.x[r], z: C.z[r], h: C.heading[r], v: 0, post: C.post[r], hist: [], marks: [], leg: { x: C.x[r], z: C.z[r], mx: 0, mz: 0, t: 0 },
    downT: -1, downX: 0, downZ: 0, helped: false, deadAt: -1, dx: 0, dz: 0, dp: 0, fire: -9 }));
  const M = { contact: 0, alive: 0, bare: 0, wallS: 0, still: 0, open: 0, rel: 0, relOpen: 0, rounds: 0, lane: 0, ff: 0, smp: 0, bunch: 0, overlap: 0, wall: 0, rev: 0, down: 0, helped: 0,
    flips: 0, changes: 0, snap: 0, jerk: 0, side: 0, back: 0, slide: 0, mark: 0, ghost: 0, post: [0, 0, 0], move: 0 };
  const wallAt = (x, z) => { if (!cv) return 0; const ix = Math.floor(x - cv.x0), iz = Math.floor(z - cv.z0); return ix < 0 || iz < 0 || ix >= cv.w || iz >= cv.h ? 0 : cv.top[iz * cv.w + ix]; };
  // how much of him an enemy who could shoot at him sees: his nearest four fighting enemies, the share of his points in view
  const EYE = BI.EYE, PTS = [[1.62, 1.25, 0.9, 0.45], [1.05, 0.76, 0.38], [0.3, 0.16]];
  const dk = (r) => (C.duck && C.duck[r] ? [0, 0.32, 0.1][C.post[r]] : 0);
  const seen = (r, foes) => {
    let best = 0;
    for (const f of foes) {
      const p = PTS[C.post[r]]; let k = 0;
      for (const y of p) if (I.lineClear(C.x[f], C.y[f] + EYE[C.post[f]], C.z[f], C.x[r], C.y[r] + y - dk(r), C.z[r])) k++;
      if (k / p.length > best) best = k / p.length;
      if (best === 1) break;
    }
    return best;
  };
  let t = 0, k = 0, end = "time";
  const foesOf = (r) => {
    const L = [];
    for (let o = 0; o < n; o++) { if (C.side[o] === C.side[r] || C.life[o] !== 1 || C.down[o]) continue; const d = (C.x[o] - C.x[r]) ** 2 + (C.z[o] - C.z[r]) ** 2; if (d < 400 * 400) L.push([d, o]); }
    L.sort((a, b) => a[0] - b[0]); return L.slice(0, 4).map((a) => a[1]);
  };
  while (t < SECS) {
    I.step(DT); t += DT; k++;
    for (let i = 0; i < I.nEv; i++) { const ty = I.events[i * 4], a = I.events[i * 4 + 1] | 0; if (ty === EV.aid) P[a].helped = true; }
    I.nEv = 0; I.nExt = 0;
    // ---- the rounds
    for (let i = 0; i < I.nShot; i++) {
      const q = i * F, s = I.shots, r = s[q] | 0, dx = s[q + 4], dz = s[q + 6], stop = s[q + 7], hit = s[q + 11] | 0;
      const hl = Math.hypot(dx, dz) || 1, ux = dx / hl, uz = dz / hl;
      M.rounds++; P[r].fire = t;
      if (hit >= 0 && C.side[hit] === C.side[r]) M.ff++;
      let lane = false;
      for (let o = 0; o < n && !lane; o++) {
        if (o === r || C.side[o] !== C.side[r] || (C.life[o] !== 1 && C.life[o] !== 2) || C.down[o]) continue;
        const ox = C.x[o] - s[q + 1], oz = C.z[o] - s[q + 3], al = ox * ux + oz * uz;
        if (al < 0.4 || al > Math.min(120, stop * hl)) continue;
        if (Math.abs(ox * uz - oz * ux) > 0.4) continue;
        const y = s[q + 2] + s[q + 5] * al / hl - C.y[o];
        if (y > -0.1 && y < [1.85, 1.2, 0.42][C.post[o]]) lane = true;
      }
      if (lane) M.lane++;
      const off = Math.abs(wrap(Math.atan2(ux, uz) - C.heading[r]));
      if (off > 1.31) M.side++;
      const v = Math.hypot(C.vx[r], C.vz[r]);
      if (v > 1.5 && (C.vx[r] * ux + C.vz[r] * uz) / v < -0.3) M.back++;
    }
    I.nShot = 0;
    const slow = k % 15 === 0;             // twice a second: the sight lines and the neighbours
    for (let r = 0; r < n; r++) {
      const p = P[r], L = C.life[r];
      if (L === 4) {
        if (p.deadAt < 0) { p.deadAt = t; p.dx = C.x[r]; p.dz = C.z[r]; p.dp = C.post[r]; }
        else if (Math.hypot(C.x[r] - p.dx, C.z[r] - p.dz) > 0.05 && !p.gh) { p.gh = true; M.ghost++; }
        continue;
      }
      if (L !== 1 && L !== 2) continue;
      M.alive += DT / 60;
      const mx = C.x[r] - p.x, mz = C.z[r] - p.z, v = Math.hypot(mx, mz) / DT;
      if (Math.abs(v - p.v) > 2.4) { M.jerk++; if (DBG) tally("jerk mv" + C.mv[r] + " from " + Math.round(p.v) + " to " + Math.round(v) + (C.vlt && C.vlt[r] > 0 ? " vault" : "")); }
      const dh = Math.abs(wrap(C.heading[r] - p.h));
      if (dh / DT > 9) M.snap++;
      if (C.down[r]) {
        if (p.downT < 0) { p.downT = t; p.downX = C.x[r]; p.downZ = C.z[r]; M.down++; }
        if (!p.cnt && (p.helped || Math.hypot(C.x[r] - p.downX, C.z[r] - p.downZ) > 0.8)) { p.cnt = true; M.helped++; }
        p.x = C.x[r]; p.z = C.z[r]; p.h = C.heading[r]; p.v = v; p.post = C.post[r];
        continue;
      }
      // posture
      const po = C.post[r];
      if (po !== p.post) {
        M.changes++;
        p.hist.push([t, p.post]);
        if (p.hist.length > 4) p.hist.shift();
        const h = p.hist.length > 1 ? p.hist[p.hist.length - 2] : null;
        if (h && h[1] === po && t - h[0] < 1.5 && !(C.cvk && C.cvk[r])) M.flips++;
      }
      if (v > 0.35 && (po === 1 && v > 1.4 || po === 2 && v > 0.8 || C.postT[r] > 0 && v > 1)) { p.sl = (p.sl || 0) + DT; if (p.sl > 0.5) M.slide += DT; } else p.sl = 0;
      // his mark
      const tg = C.tgt[r];
      if (tg !== p.tg) {
        const mk = p.marks; mk.push([t, p.tg]); if (mk.length > 3) mk.shift();
        const a = mk.length > 1 ? mk[mk.length - 2] : null;
        if (tg >= 0 && a && a[1] === tg && t - a[0] < 1.5) M.mark++;
        p.tg = tg;
      }
      if (wallAt(C.x[r], C.z[r]) > 0.6 && !(C.vlt && C.vlt[r] > 0)) { M.wall += DT; if (DBG) tally("wall mv" + C.mv[r] + (L === 2 ? " rout" : "")); }
      // reversals over half-second legs
      p.leg.t += DT;
      if (p.leg.t >= 0.5) {
        const lx = C.x[r] - p.leg.x, lz = C.z[r] - p.leg.z, ld = Math.hypot(lx, lz), pd = Math.hypot(p.leg.mx, p.leg.mz);
        if (ld > 0.4) { if (pd > 0.4 && C.mv[r] !== 6 && !(C.cvk && C.cvk[r] === 2) && (lx * p.leg.mx + lz * p.leg.mz) / (ld * pd) < -0.5) { M.rev++; if (DBG) tally("rev mv" + C.mv[r] + " task" + (C.sqd[r] >= 0 ? I.squads.task[C.sqd[r]] : "-")); } p.leg.mx = lx; p.leg.mz = lz; }
        p.leg.x = C.x[r]; p.leg.z = C.z[r]; p.leg.t = 0;
      }
      const contact = L === 1 && t - C.contactT[r] < 20;
      if (contact) {
        M.contact += DT / 60;
        M.post[po] += DT; if (v > 0.3) M.move += DT;
      }
      if (slow && contact) {
        const foes = foesOf(r), s = foes.length ? seen(r, foes) : 0, D = 15 * DT;
        M.smp++;
        let near = 0;
        for (let o = 0; o < n; o++) { if (o === r || C.side[o] !== C.side[r] || (C.life[o] !== 1 && C.life[o] !== 2)) continue; const d = Math.hypot(C.x[o] - C.x[r], C.z[o] - C.z[r]); if (d < 2.5) near++; if (d < 0.55 && !C.down[o]) { M.overlap += D; if (DBG) tally("overlap mv" + C.mv[r] + "/" + C.mv[o] + " cvk" + (C.cvk ? C.cvk[r] + "/" + C.cvk[o] : "")); } }
        if (near >= 2) M.bunch++;
        if (v < 0.2) { M.still++; if (s > 0.6) M.open++; }
        if (v < 0.2 && po === 0 && C.postT[r] <= 0 && s > 0.4 && t - p.fire > 1.5) { if (s > 0.6) M.bare += D; else M.wallS += D; if (DBG) tally("bare mv" + C.mv[r] + " cvk" + (C.cvk ? C.cvk[r] : "") + " up" + (C.up ? C.up[r] : "") + " tgt" + (C.tgt[r] >= 0 ? (C.expo[r] > 0 ? "seen" : "hid") : "-") + (C.reloadT[r] > 0 ? " reload" : "") + (C.acqT[r] > 0 ? " acq" : "") + (C.laneT && C.laneT[r] > 0 ? " lane" : "")); }
        if (C.reloadT[r] > 0) { M.rel++; if (s > 0.35 && po !== 2) M.relOpen++; }
      }
      p.x = C.x[r]; p.z = C.z[r]; p.h = C.heading[r]; p.v = v; p.post = po;
    }
    if (k % 30 === 0) {
      const f = [0, 0];
      for (let r = 0; r < n; r++) if (C.life[r] === 1 && !C.down[r]) f[C.side[r]]++;
      if (!f[0] || !f[1]) { end = f[0] ? "a" : f[1] ? "b" : "-"; break; }
    }
  }
  const c = Math.max(0.01, M.contact), a = Math.max(0.01, M.alive), pc = (x, y) => (y ? 100 * x / y : 0);
  const loss = [0, 1].map((s) => { let d = 0, w = 0, f = 0, N = 0; for (let r = 0; r < n; r++) if (C.side[r] === s) { N++; if (C.life[r] === 4) d++; else if (C.life[r] === 3 || C.life[r] === 2) f++; else if (C.down[r]) w++; } return [d, w, f].map((x) => Math.round(100 * x / N)); });
  const pt = M.post[0] + M.post[1] + M.post[2] || 1;
  return { end, secs: t, loss, stance: M.post.map((x) => 100 * x / pt), moving: 100 * M.move / pt, rpm: M.rounds / c,
    bareS: M.bare / c, wallS: M.wallS / c, openPct: pc(M.open, M.still), reloadPct: pc(M.relOpen, M.rel), lanePct: pc(M.lane, M.rounds), ffHits: 1000 * M.ff / Math.max(1, M.rounds), bunchPct: pc(M.bunch, M.smp),
    overlap: M.overlap / c, inWall: M.wall / a, dither: M.rev / c, wounded: pc(M.helped, M.down),
    flips: M.flips / a, changes: M.changes / a, snapTurn: M.snap / a, jerk: M.jerk / a, sideFire: pc(M.side, M.rounds), backFire: pc(M.back, M.rounds), slide: M.slide / a, markFlip: M.mark / a, ghostMove: M.ghost };
}
const TAL = {}, tally = (k) => { TAL[k] = (TAL[k] || 0) + 1; };
const out = [];
for (const S of SCENES) {
  if (names.length && !names.includes(S.id)) continue;
  const t0 = Date.now(), R = [];
  for (let s = 1; s <= (S.seeds && !flag("full") ? Math.min(S.seeds, SEEDS) : SEEDS); s++) R.push(run(S, s));
  const mean = (f) => R.reduce((q, r) => q + f(r), 0) / R.length;
  const row = { id: S.id, label: S.label, n: R.length, ends: R.map((r) => r.end + " " + Math.round(r.secs) + "s").join(", "), secs: mean((r) => r.secs),
    lossA: [0, 1, 2].map((i) => Math.round(mean((r) => r.loss[0][i]))), lossB: [0, 1, 2].map((i) => Math.round(mean((r) => r.loss[1][i]))),
    stance: [0, 1, 2].map((i) => Math.round(mean((r) => r.stance[i]))), moving: Math.round(mean((r) => r.moving)), rpm: +mean((r) => r.rpm).toFixed(1) };
  for (const k of KEYS) row[k] = +mean((r) => r[k]).toFixed(2);
  row.wall = +((Date.now() - t0) / 1000).toFixed(1);
  out.push(row);
  if (!flag("json")) {
    console.log(S.id.padEnd(6) + S.label + "   (" + row.n + " seeds, " + row.wall + " s)");
    console.log("   fight    " + row.ends + "; lost dead/down/ran A " + row.lossA.join("/") + "%  B " + row.lossB.join("/") + "%; stand/kneel/flat " + row.stance.join("/") + "%, moving " + row.moving + "%, " + row.rpm + " rounds a man a minute");
    console.log("   soldiers " + KEYS.slice(0, 11).map((k) => k + " " + row[k]).join("  "));
    console.log("   picture  " + KEYS.slice(11).map((k) => k + " " + row[k]).join("  "));
  }
}
if (DBG) console.log(Object.entries(TAL).sort((a, b) => b[1] - a[1]).slice(0, 24).map((e) => e[1] + "  " + e[0]).join("\n"));
if (flag("json")) console.log(JSON.stringify(out, null, 1));
if (flag("check")) {
  const LIMIT = { bareS: 1.5, lanePct: 1.0, ffHits: 1.5, inWall: 0.05, overlap: 0.3, dither: 1.0, flips: 0.05, snapTurn: 0.3, jerk: 0.5, sideFire: 1, backFire: 0.5, slide: 0.1, ghostMove: 0 };
  let bad = 0;
  for (const r of out) for (const k in LIMIT) if (r[k] > LIMIT[k]) { bad++; console.log("FAIL " + r.id + " " + k + " " + r[k] + " (limit " + LIMIT[k] + ")"); }
  console.log(bad ? "npcwar-watch: " + bad + " over" : "npcwar-watch: ok");
  process.exit(bad ? 1 : 0);
}

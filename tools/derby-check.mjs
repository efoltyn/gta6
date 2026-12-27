// node tools/derby-check.mjs: races run without a screen. Are the times, the margins and the odds a racetrack's?
globalThis.window = globalThis; globalThis.CBZ = {};
await import("../src/city/race_sim.js"); const S = CBZ.raceSim;
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
let bad = 0; const ok = (c, s) => { console.log((c ? "ok   " : "FAIL ") + s); if (!c) bad++; };
const bell = () => Math.min(1, Math.max(0, (rnd() + rnd() + rnd()) / 3 * 1.5 - .25)), OV = { R: 84, L: 339.6 }, LAP = 2 * (OV.L + Math.PI * OV.R);
const kap = (gate) => (p) => { const s = (((gate + p) % LAP) + LAP) % LAP, a = 70, b = a + Math.PI * OV.R, c = b + OV.L, d = c + Math.PI * OV.R; return (s > a && s < b) || (s > c && s < d) ? 1 / OV.R : 0; };
const horse = () => ({ top: 18.4 * (.93 + .14 * bell()), accel: 5.2 * (.85 + .3 * bell()), wind: .8 * (.7 + .6 * bell()), heart: bell(), skill: rnd(), style: "EPPS"[(rnd() * 4) | 0] });
const dog = () => ({ top: 19 * (.965 + .07 * bell()), accel: 9 * (.85 + .3 * bell()), wind: .3 + .5 * bell(), heart: bell(), style: "EPS"[(rnd() * 3) | 0] });
function field(make, n, m, dogs) { const L = Array.from({ length: 90 }, make).map((q) => [S.solo(q, m, dogs), q]).sort((a, b) => a[0] - b[0]); const at = (rnd() * (90 - n * 2)) | 0, F = []; for (let i = 0; i < n; i++) F.push(L[at + Math.round(i * 1.5)][1]); for (let i = n - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [F[i], F[j]] = [F[j], F[i]]; } return F.map((q, i) => Object.assign({}, q, { num: i + 1, d: dogs ? 1 + i * .9 : 1.5 + i * 1.45 })); }
function runAll(name, make, n, m, gate, dogs, N, K) {
  let T = 0, mar = 0, spread = 0, fav = 0, cal = Array.from({ length: 6 }, () => [0, 0, 0]), len = dogs ? 1.05 : 2.4, over = 0, wide = 0, back = [0, 0, 0, 0], post = Array(n).fill(0), due = Array(n).fill(0);
  const t0 = Date.now();
  for (let r = 0; r < N; r++) {
    const F = field(make, n, m, dogs), P = S.chances({ m, field: F, dogs, kappa: K }), run = S.race({ m, field: F, kappa: K, width: dogs ? 7 : 22, dogs, rnd }); let g = 0; while (!run.over && g++ < 9000) run.step(1 / 30);
    const L = run.finishers; T += L[0].time; mar += (L[1].time - L[0].time) * L[0].v / len; spread += (L[n - 1].time - L[0].time) * L[0].v / len; const w = F.findIndex((q) => q.num === L[0].num); if (P[w] === Math.max(...P)) fav++; post[w]++; P.forEach((p, i) => { due[i] += p; });
    F.forEach((q, i) => { const b = cal[Math.min(5, (P[i] * 10) | 0)]; b[0]++; b[1] += P[i]; b[2] += i === w ? 1 : 0; }); if (!run.over) over++;
  }
  const c = cal.filter((b) => b[0] > N * .15).map((b) => `${(b[1] / b[0]).toFixed(2)}->${(b[2] / b[0]).toFixed(2)}`);
  console.log(`${name}: win ${(T / N).toFixed(1)} s, margin ${(mar / N).toFixed(1)} lengths, first to last ${(spread / N).toFixed(1)}, favourite ${(fav / N * 100).toFixed(0)}%, foreseen->came ${c.join("  ")}  (${((Date.now() - t0) / N).toFixed(1)} ms a race)`);
  return { t: T / N, mar: mar / N, spread: spread / N, fav: fav / N, over, cal, post, due, N };
}
const A = runAll("6 furlongs, 9 run", horse, 9, 1207, LAP - 1207 + 0, false, 400, kap(LAP - 1207)), B = runAll("9 furlongs, 9 run", horse, 9, 1810, 2 * LAP - 1810, false, 260, kap(2 * LAP - 1810)), D = runAll("dogs 480 m, 6 run", dog, 6, 480, 0, true, 220, (p) => { const s = (p + 40) % 420; return (s > 90 && s < 210) || (s > 300) ? 1 / 38 : 0; });
ok(!A.over && !B.over && !D.over, "every race finishes"); ok(A.t > 67 && A.t < 76, "six furlongs take 68 to 75 seconds"); ok(B.t > 105 && B.t < 117, "a mile and an eighth 1:46 to 1:56"); ok(D.t > 27 && D.t < 31, "a dog race 28 to 30 seconds");
ok(A.mar > .8 && A.mar < 3.6, "won by a neck to three lengths, usually"); ok(A.spread > 8 && A.spread < 26, "first to last 8 to 26 lengths"); ok(A.fav > .26 && A.fav < .52, "the favourite wins a third to a half");
for (const [n, X] of [["horses", A], ["dogs", D]]) { let e = 0, k = 0; for (const b of X.cal) if (b[0] > 60) { e += Math.abs(b[1] - b[2]); k += b[1]; } ok(e / k < .3, n + ": they win about as often as foreseen (off by " + (e / k * 100).toFixed(0) + "%)"); }
// and by the post he drew: the inside half of the gate and the outside half win as often as the book says
for (const [n, X] of [["horses", A], ["horses, further", B], ["dogs", D]]) { const h = X.post.length >> 1, won = X.post.slice(0, h).reduce((a, b) => a + b, 0) / X.N, due = X.due.slice(0, h).reduce((a, b) => a + b, 0) / X.N; ok(Math.abs(won - due) < .11, `${n}: the inside half won ${(won * 100).toFixed(0)}%, foreseen ${(due * 100).toFixed(0)}%`); }
// the money: over many races the crowd loses the take, no more and no less
let inn = 0, out = 0, pl = 0, sh = 0, ex = 0; for (let r = 0; r < 4000; r++) { const P = [.3, .2, .15, .12, .1, .07, .04, .02], b = S.pools(P, 90000, rnd).at(1); const L = P.slice(), ord = []; for (let k = 0; k < 3; k++) { let x = rnd() * L.reduce((a, c) => a + c, 0), i = 0; while ((x -= L[i]) > 0 && i < 7) i++; ord.push(i); L[i] = 0; } const pick = r % 8; inn++; out += b.pays("win", ord, pick); pl += b.pays("place", ord, pick); sh += b.pays("show", ord, pick); ex += b.pays("exacta", ord, pick, (pick + 1 + r % 7) % 8); }
console.log(`a dollar on anybody returns: win ${(out / inn).toFixed(2)}, place ${(pl / inn).toFixed(2)}, show ${(sh / inn).toFixed(2)}, exacta ${(ex / inn).toFixed(2)}`); ok(out / inn > .7 && out / inn < .95, "the house keeps its cut and no more");
{ const b = S.pools([.5, .3, .2], 1000, rnd).at(1), o = b.odds(2); b.bet("win", 2, null, 5000); ok(b.odds(2) < o * .5, "a big bet drags its own price down"); } ok(S.frac(3.5) === "5-2" && S.frac(2) === "1-1" && S.frac(1.4) === "2-5", "prices read as fractions");
process.exit(bad ? 1 : 0);

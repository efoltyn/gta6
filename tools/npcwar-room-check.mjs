#!/usr/bin/env node
/* tools/npcwar-room-check.mjs — DO MEN KEEP OFF ONE ANOTHER? Two 100-man sides attack each other in
   node on the infantry core; every second, every pair of living comrades inside each other is counted
   (bodies under 0.4 m apart, a man lying counted along his whole length; the helper and the helped are not).
     node tools/npcwar-room-check.mjs [most bad pairs a hundred men, default 0.3] */
import { ctx, side, field } from "./lib/infantry-node.mjs";
const MAX = +(process.argv[2] || 0.3), CBZ = ctx().CBZ; let bad = 0, seen = 0, worst = 0;
for (const seed of [4, 11, 23]) {
  const N = 100, S = CBZ.battleStore.create(2 * N + 64), I = CBZ.battleInfantry.create(S, { ground: field({ kind: "rolling", seed, half: 700 }), seed }), C = S.cols;
  const T = [I.unitType(side("usa")), I.unitType(side("irgc"))];
  for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) {
    const sq = (i / 10) | 0, k = i % 10, r = S.alloc(s, "man"), d = s ? 1 : -1;
    C.x[r] = d * (110 + (k % 5) * 3); C.z[r] = (sq - 5) * 14 + (k < 5 ? -3 : 3); C.heading[r] = -d * Math.PI / 2;
    I.add(r, T[s], s * 10 + sq, k, s);
  }
  I.order[0] = { kind: "advance", x: 900, z: 0 }; I.order[1] = { kind: "advance", x: -900, z: 0 };
  const lies = (r) => C.down[r] || C.post[r] === 2;
  for (let t = 0; t < 900; t++) {
    I.step(0.1); I.nEv = 0; if (t % 10) continue; let n = 0, live = 0;
    for (let a = 0; a < I.nRows; a++) { if (C.life[a] !== 1 || C.down[a]) continue; live++;
      for (let b = a + 1; b < I.nRows; b++) { if (C.life[b] !== 1 || C.down[b] || C.side[a] !== C.side[b] || C.aidOn[a] === b || C.aidOn[b] === a) continue; const dx = C.x[a] - C.x[b], dz = C.z[a] - C.z[b]; if (dx * dx + dz * dz > 3) continue;
        let m = 9; for (let i = lies(a) ? -1 : 0; i <= (lies(a) ? 1 : 0); i += 0.5) for (let j = lies(b) ? -1 : 0; j <= (lies(b) ? 1 : 0); j += 0.5) m = Math.min(m, Math.hypot(dx + Math.sin(C.heading[a]) * 0.75 * i - Math.sin(C.heading[b]) * 0.75 * j, dz + Math.cos(C.heading[a]) * 0.75 * i - Math.cos(C.heading[b]) * 0.75 * j));
        if (m < 0.4) n++; } }
    bad += n; seen += live; worst = Math.max(worst, n);
  }
}
const per = bad / seen * 100;
console.log(`${per <= MAX ? "PASS" : "FAIL"} comrades inside one another: ${per.toFixed(2)} pairs a hundred men (worst second ${worst} pairs; at most ${MAX})`);
process.exit(per <= MAX ? 0 : 1);

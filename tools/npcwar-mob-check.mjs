#!/usr/bin/env node
/* tools/npcwar-mob-check.mjs — WHAT DOES IT LOOK LIKE WHEN MEN TAKE ON AN
   ANIMAL WITH THEIR HANDS? A ring that moves in and out, or a pile walking into
   it. The page's own battle in node with the real bestiary and strike drivers
   (as tools/npcwar-arena.mjs), measured every tenth of a second once the animal
   has five men within ten metres:

     pile      men standing inside its reach at once: mean / worst
     facing    of those, how many stand in front of it (under 60 degrees off its
               nose), where it kills them
     ring      of the men within 10 m, the share just outside its reach
     round     how much of the circle round it they hold: 360 minus the widest gap
     turns     how often one goes in or gets out, a man a minute
     back      times a man gave ground when it came at him, a minute
     cost      men dead when it ended, who won, how long

     node tools/npcwar-mob-check.mjs [--a men --n 50 --b gorilla] [--seeds 4] */
import vm from "node:vm";
import { boot, settle, BEAST_PACKS, FIGHT_FILES } from "./lib/npcwar-node.mjs";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const N = +arg("n", 50), BEAST = arg("b", "gorilla"), SEEDS = +arg("seeds", 4), SECS = +arg("secs", 150);
const warn = console.warn; console.warn = () => {};
const S = { pile: 0, pileMax: 0, face: 0, inR: 0, ring: 0, near: 0, round: 0, k: 0, flips: 0, manMin: 0, back: 0, s: 0 }, ends = [];
for (let seed = 1; seed <= SEEDS; seed++) {
  const W = boot(`?a=men&b=${BEAST}&n=${N}v1&aw=fists&at=civ&arena=dunes&auto=1&probe=0&slowmo=0&seed=${seed}`, { packs: BEAST_PACKS, files: FIGHT_FILES, seed });
  if (W.err) { console.log("boot threw", W.err); process.exit(1); }
  await settle();
  const B = W.B(), st = new Map();
  let t = 0;
  while (t < SECS) {
    B.advance(0.1, 1 / 30); t += 0.1;
    const men = B.roster(), a = men.find((m) => m.beast && !m.dead);
    if (!a) break;
    const h = a.heading || 0, hx = Math.cos(h), hz = Math.sin(h), reach = a.reach || 2, ang = [];
    let inR = 0, near = 0, ring = 0, face = 0;
    for (const m of men) {
      if (m.beast || m.dead || m.fled || m.routed || m._apeHeld || m._apeFlying) continue;
      const dx = m.pos.x - a.pos.x, dz = m.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d > 10) continue;
      near++; ang.push(Math.atan2(dx, dz));
      if (d < reach + 0.1) { inR++; if ((dx * hx + dz * hz) / (d || 1) > 0.5) face++; } else if (d < reach + 3.2) ring++;
      const was = st.get(m); const now = d < reach + 0.1;
      if (was != null && was !== now) S.flips++;
      st.set(m, now); S.manMin += 0.1 / 60;
      if (m._mobSt === "back" && !m._wasBack) S.back++; m._wasBack = m._mobSt === "back";
    }
    if (near < 5) continue;
    S.k++; S.s += 0.1; S.pile += inR; S.pileMax = Math.max(S.pileMax, inR); S.inR += inR; S.face += face; S.ring += ring; S.near += near;
    ang.sort((p, q) => p - q); let g = ang[0] + 2 * Math.PI - ang[ang.length - 1]; for (let i = 1; i < ang.length; i++) g = Math.max(g, ang[i] - ang[i - 1]);
    S.round += 360 - g * 57.3;
    if (B.audit().over) break;
  }
  const T = B.tally(), a = B.audit(), an = B.roster().find((m) => m.beast);
  if (process.argv.includes("--why")) console.log("   seed", seed, "animal hp", an ? Math.round(an.hp) + "/" + an.maxHp : "dead", "mob", vm.runInContext("typeof MOB !== 'undefined' ? JSON.stringify(MOB.audit) : ''", W.sb), "load", an && an._mob ? an._mob.maxHold : "-", "blows", JSON.stringify(vm.runInContext("(typeof gunLedger === 'function' ? gunLedger('fists') : null)", W.sb)));
  ends.push(`${a.winner === "red" || !B.roster().some((m) => m.beast && !m.dead) ? "men" : a.over ? BEAST : "nobody yet"} ${Math.round(a.simT)}s ${T.dead.red} dead ${T.fled.red} ran`);
}
console.warn = warn;
const f = (x) => +x.toFixed(1), k = Math.max(1, S.k);
console.log(`${N} men v 1 ${BEAST} (${SEEDS} seeds): ${ends.join(" | ")}`);
console.log(`  pile ${f(S.pile / k)} mean, ${S.pileMax} worst   facing ${f(100 * S.face / Math.max(1, S.inR))}%   ring ${f(100 * S.ring / Math.max(1, S.near))}%   round ${f(S.round / k)} deg   turns ${f(S.flips / Math.max(0.01, S.manMin))} a man a minute   back ${f(S.back / Math.max(0.01, S.s / 60))} a minute`);

#!/usr/bin/env node
/* tools/npcwar-ride-check.mjs — CAN YOU WATCH A WHOLE BATTLE FROM INSIDE ONE
   SOLDIER? The page's own battle in node, ridden from the first step to the
   end (src/battle/camera/ride.js, ?cam=ride):

     cover     the share of the battle the lens was in a man of the side it was
               given (it must be all of it while that side has anybody left)
     passed    how many men it went through, and the longest gap between them
     events    WHAT THE VIEWER GETS, on his own clock (the seconds the picture is
               open): when the first thing happens to the man he is in, the
               longest he waits for the next, the share of five-second stretches
               with something in them, and what they were (crack: a round past his
               head; strike: one in the ground beside him; fires; hit; mate: one of
               his down beside him; enemy: one in sight in front inside 95 m;
               burst, grenade). How often the picture cut forward over a lull
     motion    the lens's fastest turn (deg/s) and fastest move (m/s) on any
               frame that is not a change of man: a picture nobody can follow
               is over ~400 deg/s
     ground    how low the eye ever got over the drawn ground (cm)
     same war  the battle comes out the same, to the round, ridden or not
               (slow motion off in both: it changes how many steps a second
               of battle is cut into, and that is the director's, not the ride's)

     node tools/npcwar-ride-check.mjs [--n 40] [--map dunes] [--seed 3] [--check] */
import { boot, settle, G } from "./lib/npcwar-node.mjs";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const N = +arg("n", 40), MAP = arg("map", "dunes"), SEED = +arg("seed", 3), DT = 1 / 60;
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
async function war(ride, extra) {
  const W = boot(`?map=${MAP}&red=${N}&blue=${N}&rw=carbine&bw=ak47&rt=elite&bt=pro&auto=1&probe=0&slowmo=0&killcam=0` + (ride ? "&cam=ride:a" : "") + (extra || ""), { seed: SEED });
  if (W.err) throw W.err;
  await settle();
  const B = W.B(), R = { t: 0, frames: 0, in: 0, wrong: 0, turn: 0, move: 0, low: 1e9, hops: 0, gap: 0, g: 0, ads: 0, crack: 0, downed: 0, dead: 0, view: 0, first: -1, last: 0, wait: 0, five: 0, fiveHit: 0, kinds: {}, seen: 0, dark: 0, skips: 0 };
  let p = null;
  const ground = G(W, "HOST.groundAt");
  while (R.t < 600) {
    B.advance(DT, DT); R.t += DT;
    if (ride && R.t > 0.2) {
      const s = B.rideState(), c = W.CBZ.camera.position;
      R.frames++;
      const ok = s.on && s.id != null;
      if (ok) R.in++; else { R.g += DT; R.gap = Math.max(R.gap, R.g); }
      if (ok) R.g = 0;
      if (ok && s.team !== "red") R.wrong++;
      // the viewer's own clock runs while the picture is open
      if (s.dark < 0.5) {
        R.view += DT;
        const L = G(W, "RIDE.log");
        for (; R.seen < L.length; R.seen++) { const k = L[R.seen].k; if (k === "open") continue; R.kinds[k] = (R.kinds[k] || 0) + 1; if (R.first < 0) R.first = R.view; R.wait = Math.max(R.wait, R.view - R.last); R.last = R.view; R.hot = true; if (k !== "enemy") { R.wait2 = Math.max(R.wait2 || 0, R.view - (R.last2 || 0)); R.last2 = R.view; } }
        R.five += DT; if (R.five >= 5) { R.five = 0; R.n5 = (R.n5 || 0) + 1; if (R.hot) R.fiveHit++; R.hot = false; }
      } else R.dark += DT;
      R.skips = s.skips;
      if (s.ads > 0.6) R.ads += DT; if (s.fear > 0.3) R.crack += DT; if (s.downed) R.downed += DT; if (s.dead) R.dead += DT;
      if (ok) {
        R.low = Math.min(R.low, (c.y - ground(c.x, c.z)) * 100);
        if (s.dark > 0.5) p = null;                      // (nobody sees what the lens does in the dark)
        else if (p && p.id === s.id) { R.turn = Math.max(R.turn, Math.abs(wrap(s.yaw - p.yaw)) / DT * 57.3); R.move = Math.max(R.move, Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z) / DT); }
        else if (p) R.hops++;
        if (!(s.dark > 0.5)) p = s;
        if (R.lastId != null && R.lastId !== s.id) R.hopsAll = (R.hopsAll || 0) + 1; R.lastId = s.id;
      }
    }
    if (B.audit().over) break;
  }
  const a = B.audit(), T = W.sb.__battle.tally();
  const st = G(W, "MASS.I.stats");
  return { R, end: `${a.winner} ${a.simT}s dead ${T.dead.red}/${T.dead.blue} rounds ${st.shots[0]}/${st.shots[1]} hits ${st.hits[0]}/${st.hits[1]}`, left: T.alive.red };
}
const a = await war(true), a0 = await war(true, "&skip=0"), b = await war(false), r = a.R, f = (x) => +x.toFixed(1);
console.log(`${MAP} ${N} v ${N}: ${a.end}`);
console.log(`  cover    ${f(100 * r.in / r.frames)}% of ${f(r.t)} s in a man of the side asked for (${r.wrong} frames in the wrong side)`);
console.log(`  passed   ${r.hopsAll || 0} times, longest gap ${f(r.gap)} s; ${f(r.dead)} s going down with him, ${f(r.downed)} s wounded`);
const evs = Object.entries(r.kinds).sort((x, y) => y[1] - x[1]).map((e) => e[0] + " " + e[1]).join(", ");
console.log(`  events   first at ${f(r.first)} s, longest wait ${f(r.wait)} s (${f(r.wait2 || r.view)} s not counting an enemy in sight), ${r.fiveHit} of ${r.n5 || 0} five-second stretches; ${f(r.view)} s of picture, ${f(r.dark)} s dark, ${r.skips} cuts forward`);
console.log(`           ${evs}`);
console.log(`           with every second left in (?skip=0): first at ${f(a0.R.first)} s, longest wait ${f(a0.R.wait)} s, ${a0.R.fiveHit} of ${a0.R.n5 || 0}`);
console.log(`  motion   fastest turn ${Math.round(r.turn)} deg/s, fastest move ${f(r.move)} m/s; ${f(r.ads)} s down the sights, ${f(r.crack)} s under fire`);
console.log(`  ground   lowest the eye got: ${Math.round(r.low)} cm`);
console.log(`  same war ${a0.end === b.end ? "yes (skip=0)" : "NO: " + a0.end + " v " + b.end}`);
if (process.argv.includes("--check")) {
  const bad = [r.in / r.frames < 0.98 && "cover", r.turn > 420 && "turn", r.move > 12 && "move", r.low < 10 && "ground", a0.end !== b.end && "same war", (r.first > 3 || r.first < 0) && "first event", (r.wait2 || r.view) > 9 && "wait"].filter(Boolean);
  console.log(bad.length ? "npcwar-ride: FAIL " + bad.join(", ") : "npcwar-ride: ok"); process.exit(bad.length ? 1 : 0);
}

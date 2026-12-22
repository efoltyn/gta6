#!/usr/bin/env node
/* tools/npcwar-draw-check.mjs — DOES A MAN EVER BLINK OUT, SINK, OR JUMP WHEN
   HIS BODY IS SWAPPED? The page's own battle in node (tools/lib/npcwar-node.mjs)
   with a crowd that only writes down what it is asked to draw
   (entities/crowdgpu.js's layer interface), so src/battle/mass.js and
   massdraw.js are judged on what they hand it, frame by frame:

     gone      man-frames near the lens (inside the crowd's near ring) with no
               body drawn at all: neither a rig nor a crowd body
     sink      how far a crowd man's feet are off the DRAWN ground: median and
               worst, cm (near ring)
     swap      when a man changes from a crowd body to a rig or back: how far
               he moves, rises and turns on that frame (median / worst)
     blank     man-seconds inside 45 m of the lens drawn by the crowd (its far
               face: no eyes, no mouth) while a rig was allowed him
     fall      of the men the crowd showed being killed: how many were flat on
               the very next frame (a snap), against how many were seen to fall
     rigspin   rig turns faster than 10 rad/s, per rig-minute
     behind    shots by a rig whose body faces more than 75 degrees off the shot

     node tools/npcwar-draw-check.mjs [--secs 60] [--n 60] [--map dunes] [--seed 3]
     NPCWAR_ROOT=<tree> node tools/npcwar-draw-check.mjs     another tree (a before) */
import { boot, settle, G } from "./lib/npcwar-node.mjs";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const SECS = +arg("secs", 60), N = +arg("n", 60), MAP = arg("map", "dunes"), SEED = +arg("seed", 3), CAP = arg("fullcap", "");
const W = boot(`?map=${MAP}&red=${N}&blue=${N}&rw=carbine&bw=ak47&rt=elite&bt=pro&auto=1&probe=0` + (CAP ? "&fullcap=" + CAP : ""), { seed: SEED, realClock: true });
if (W.err) { console.log("boot threw", W.err); process.exit(1); }
const CBZ = W.CBZ, wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
// the crowd, on paper
const IDS = ["rifleIdle", "rifleWalk", "rifleRun", "crouchRun", "down", "proneCrawl", "rifleProne", "rifleKneel"];
const CLIPS = IDS.map((id, i) => ({ id, index: i + 1, n: 12, period: 1, radPerM: 3, phase0: 0, speed: /Walk|Run|Crawl/.test(id) ? 1.5 : 0 }));
const layers = {};
CBZ.crowdGPU = {
  ok: () => true, gear() {}, look: () => 1, gearCode: () => 3, tier: () => ({ d1: 48, d2: 112 }), audit: () => ({}),
  addClip: (d) => { CLIPS.push({ id: d.id, index: CLIPS.length + 1, n: d.n, period: d.period, radPerM: 0, phase0: 0, speed: 0 }); return true; },
  clip: (id) => (typeof id === "number" ? CLIPS[id - 1] : CLIPS.find((c) => c.id === id)) || null,
  layer: (o) => (layers[o.name] = { live: [], next: null, begin() { this.next = []; }, add(x, y, z, yaw, lk, clip, ph) { this.next.push([x, y, z, yaw, clip, ph]); }, commit() { this.live = this.next; }, dispose() {}, clear() {} }),
};
/* (what massdraw.js needs beside addClip to register its falls: without these two
   it registers none, and every man killed on his feet read here as snapped flat,
   whatever the page does. --noclips: a crowd that takes no clips, to see that.
   The falls themselves are measured by tools/npcwar-falls-check.mjs.) */
if (process.argv.includes("--noclips")) CBZ.crowdGPU.addClip = undefined;
CBZ.meleePoses = CBZ.meleePoses || { startFall() {}, react() {}, fallTimes: () => ({ fall: 0.9 }) };
CBZ.animChar = CBZ.animChar || (() => {});
await settle();
const B = W.B(), DT = 1 / 60;
const WHY = process.argv.includes("--why"), TAL = {}, tally = (k) => { TAL[k] = (TAL[k] || 0) + 1; };
const M = { near: 0, gone: 0, sink: [], mv: [], up: [], turn: [], blank: 0, kills: 0, snaps: 0, seen: 0, spin: 0, rigS: 0, shots: 0, behind: 0, swaps: 0 };
const was = new Map(), fallen = new Map(), yaw = new Map(), fired = new Map();
G(W, "MASS.DT");                                             // (throws here if the battle has no rows)
const tier0 = new Map(), lastT = new Map();
for (let t = 0; t < SECS; t += DT) {
  B.advance(DT, DT);
  const S = G(W, "({ C: STORE.cols, n: STORE.rows, ref: STORE.ref, cam: CBZ.camera.position, nearR: CBZ.massDraw.nearR, on: CBZ.massDraw.on, simT: simT, lb: MASS.lastBlast, F: MASS.opt.fullr || CBZ.battleLod.RULES.FULL_R })");
  if (!S.on) { console.log("the crowd layer never opened"); process.exit(1); }
  const C = S.C, ground = G(W, "HOST.groundAt");
  const grid = new Map(), key = (x, z) => Math.round(x) + "," + Math.round(z);
  for (const k in layers) for (const a of layers[k].live) { const q = key(a[0], a[2]); (grid.get(q) || grid.set(q, []).get(q)).push(a); }
  const find = (x, z) => { let b = null, bd = 0.6; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const a of grid.get((Math.round(x) + i) + "," + (Math.round(z) + j)) || []) { const d = Math.hypot(a[0] - x, a[2] - z); if (d < bd) { bd = d; b = a; } } return b; };
  for (let r = 0; r < S.n; r++) {
    if (C.ext[r] || !(C.life[r] === 1 || C.life[r] === 2 || C.life[r] === 4)) continue;
    const x = C.x[r], z = C.z[r], d = Math.hypot(x - S.cam.x, z - S.cam.z), m = S.ref[r], rig = m && m.group && m.group.visible && C.tier[r] === 0;
    let now = null;
    if (rig) {
      now = { k: "rig", x: m.pos.x, y: m.pos.y, z: m.pos.z, h: m.group.rotation.y };
      if (!m.dead) {
        M.rigS += DT;
        const y0 = yaw.get(r);
        if (y0 != null && Math.abs(wrap(now.h - y0)) / DT > 10) { M.spin++; if (WHY) tally("spin mv" + C.mv[r] + " life" + C.life[r] + " down" + C.down[r] + " " + Math.round(Math.abs(wrap(now.h - y0)) / DT)); }
        yaw.set(r, now.h);
        if (C.flashT[r] !== fired.get(r)) { if (fired.has(r) && C.tgt[r] >= 0) { M.shots++; const tx = C.tgt[r] >= 0 ? C.x[C.tgt[r]] : C.lkx[r], tz = C.tgt[r] >= 0 ? C.z[C.tgt[r]] : C.lkz[r]; if (Math.abs(wrap(Math.atan2(tx - x, tz - z) - now.h)) > 1.31) { M.behind++; if (WHY) tally("behind t" + S.simT.toFixed(1) + " row" + r + " tgt" + C.tgt[r] + " mv" + C.mv[r] + " post" + C.post[r] + " core off " + Math.round(Math.abs(wrap(Math.atan2(tx - x, tz - z) - C.heading[r])) * 57.3) + " dist " + Math.round(Math.hypot(tx - x, tz - z)) + " sameTgt " + (lastT.get(r) === C.tgt[r])); } } fired.set(r, C.flashT[r]); }
      }
    } else {
      yaw.delete(r);
      if (d > S.nearR - 2) { was.delete(r); continue; }
      const a = find(x, z);
      M.near++;
      if (!a) { M.gone++; if (WHY) tally("gone life" + C.life[r] + " tier" + C.tier[r] + " mv" + C.mv[r] + " ref" + (m ? (m.group ? "vis" + m.group.visible + (m._massWait ? "wait" : "") : "") + (m.dead ? "dead" : "") : "-") + " inDead" + G(W, "CBZ.massDraw.inDead ? CBZ.massDraw.inDead[" + r + "] : -1")); }
      else {
        now = { k: "crowd", x: a[0], y: a[1], z: a[2], h: a[3], clip: a[4], ph: a[5] };
        if (!(C.vlt && C.vlt[r] > 0)) M.sink.push(Math.abs(a[1] - ground(a[0], a[2])) * 100);
        if (d < 45 && C.life[r] !== 4) { M.blank += DT; if (WHY) tally("blank " + (t < 3 ? "first 3 s " : "") + "life" + C.life[r] + " down" + C.down[r] + " want" + G(W, "MASS.sq.want[STORE.cols.squad[" + r + "]]") + " tier" + G(W, "MASS.sq.tier[STORE.cols.squad[" + r + "]]") + " pend" + G(W, "MASS.pending.length")); }
        if (C.life[r] === 4 && !fallen.has(r)) {
          fallen.set(r, 1); M.kills++;
          const p = was.get(r), c = CBZ.crowdGPU.clip(a[4]), flat = p && p.k === "crowd" && [5, 6, 7].includes(p.clip);
          if (!flat && c && c.id === "down") { M.snaps++; if (WHY) tally("snap t" + S.simT.toFixed(1) + " row" + r + " d" + d.toFixed(0) + " was " + (p ? p.k + (p.clip != null ? ":" + (CBZ.crowdGPU.clip(p.clip) || {}).id : "") : "-") + " tier0ago" + (S.simT - (tier0.get(r) ?? -99)).toFixed(2) + " fellAs" + G(W, "CBZ.massDraw.fellAs[" + r + "]") + " post" + C.post[r] + " blast" + (S.simT - (S.lb ? S.lb.t : -99)).toFixed(2)); } else M.seen++;
        }
      }
    }
    if (C.life[r] === 4) fallen.set(r, 1);
    if (C.tier[r] === 0) tier0.set(r, S.simT);
    lastT.set(r, C.tgt[r]);
    const p = was.get(r);
    if (p && now && p.k !== now.k && C.life[r] !== 4) { M.swaps++; M.mv.push(Math.hypot(now.x - p.x, now.z - p.z) * 100); M.up.push(Math.abs(now.y - p.y) * 100); M.turn.push(Math.abs(wrap(now.h - p.h)) * 57.3); }
    if (now) was.set(r, now); else was.delete(r);
  }
  if (B.audit().over) break;
}
const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0), mx = (a) => a.reduce((x, y) => Math.max(x, y), 0), f = (x) => +x.toFixed(1);
const a = B.audit();
console.log(`${MAP} ${N} v ${N}, ${a.simT} s of battle`);
console.log(`  gone     ${M.gone} of ${M.near} man-frames near the lens`);
console.log(`  sink     ${f(med(M.sink))} cm median, ${f(mx(M.sink))} worst`);
console.log(`  swap     ${M.swaps}: moves ${f(med(M.mv))}/${f(mx(M.mv))} cm, rises ${f(med(M.up))}/${f(mx(M.up))} cm, turns ${f(med(M.turn))}/${f(mx(M.turn))} deg (median/worst)`);
console.log(`  blank    ${f(M.blank)} man-seconds inside 45 m drawn without a face`);
console.log(`  fall     ${M.kills} killed as crowd bodies: ${M.snaps} snapped flat, ${M.seen} seen to fall or already lying`);
console.log(`  rigspin  ${f(M.spin / Math.max(0.01, M.rigS / 60))} a rig-minute    behind ${M.behind} of ${M.shots} shots`);
if (WHY) console.log(Object.entries(TAL).sort((a, b) => b[1] - a[1]).slice(0, 14).map((e) => "    " + e[1] + "  " + e[0]).join("\n"));

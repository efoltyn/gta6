#!/usr/bin/env node
/* tools/body-motion-check.mjs — DOES A DYING OR THROWN PERSON MOVE LIKE A PERSON?

   Owner, watching people run from disasters: "ragdoll effects of the player
   are terrible ... really weird ragdoll effects of players". This measures
   it, for every cause of death and all the ways a body leaves its feet, off
   the DRAWN rig (the real character.js, grapple.js, bodyfall.js,
   city/ragdoll.js and modes/survival.js in plain node, tools/lib/verbs-vm.mjs):

     rise    how far his centre of mass goes UP after the hit (m). Drowning,
             cold, smoke and a bullet lift nobody.
     spin    the trunk's fastest turn, averaged over 0.1 s (rev/s), and the
             total turning (rev)
     joint   the furthest any drawn joint leaves a human range (deg): hips
             -30..130 flex, 60 out, 35 across, 55 twist; knees -5..150, 12
             sideways; shoulder, elbow and neck to CBZ.human's own limits
     pop     the worst change of a joint's motion in ONE frame (cm): a
             handover from one pose system to another shows here
     snap    the worst turn of one joint in one frame (deg)
     deep    the furthest a vertex goes under the floor and stays, three frames
             running (cm): a toe through it for one frame of a hard landing is
             not a thing anyone sees
     float   how far his trunk is held off the floor at rest (cm)
     rest    seconds until nothing on him moves
     jitter  the fastest a joint still moves in the last second (mm/frame)

   Each row is the WORST of 8 runs (four sides, a man and a woman).

     node tools/body-motion-check.mjs              the table; exit 1 on a FAIL
     node tools/body-motion-check.mjs blast        only rows whose name matches
     node tools/body-motion-check.mjs --json F     write the numbers too
     BODY_SRC=/path/to/another/checkout ...        measure that tree's bodies */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import vm from "node:vm";

const argv = process.argv.slice(2), jsonAt = argv.indexOf("--json");
const JSON_OUT = jsonAt >= 0 ? argv.splice(jsonAt, 2)[1] : null;
const ONLY = argv.find((a) => !a.startsWith("--")) || "";
const DT = 1 / 60, DEG = 57.29578;
const SRC = process.env.BODY_SRC ? new URL("file://" + process.env.BODY_SRC.replace(/\/?$/, "/")) : new URL("../", import.meta.url);
// (the vm loader reads the tree it sits in, so another checkout is measured with its own)
const { loadVerbsVM } = await import(new URL("tools/lib/verbs-vm.mjs", SRC).href);

const v = loadVerbsVM({ mode: "survival" });
const { CBZ, THREE } = v;
CBZ.scene = new THREE.Scene();
CBZ.modes = CBZ.modes || {};
CBZ.registerMode = (id, m) => { CBZ.modes[id] = m; };
CBZ.islandModeOn = (m) => m === "survival";
CBZ.trauma.deathGore = () => false;                          // (blood is trauma.js's and not this check's business)
const load = (f) => { const u = new URL(f, SRC); if (existsSync(u)) vm.runInContext(readFileSync(u, "utf8"), v.ctx, { filename: f }); };
for (const f of ["src/systems/debris.js", "src/city/ragdoll.js", "src/modes/survival.js"]) load(f);
v.updaters.sort((a, b) => a.order - b.order);
CBZ.SURV = Object.assign({ staminaMax: 100, staminaRegen: 10, staminaDrain: 10 }, CBZ.SURV);
CBZ.CONFIG.RAGDOLL_ANY_MODE = true;                              // (the city rows run on this page too)
CBZ.surv.arena = { groundHeightAt: () => 0, center: { x: 0, z: 0 } };
CBZ.camera.position.set(0, 3, -8); CBZ.camera.lookAt(0, 1, 0); CBZ.camera.updateMatrixWorld(true);
const playerStep = v.updaters.filter((u) => /physics\.js$/.test(u.file)).map((u) => u.fn);

// ---- reading the drawn body --------------------------------------------------
const _v = new THREE.Vector3(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const wq = (o, out) => { o.matrixWorld.decompose(_p, out, _s); return out; };
function jointsOf(ch) {
  const P = ch.parts, L = ch.low, S = ch.sockets || {};
  return [ch.head, P.la, P.ra, P.ll, P.rl, L.la, L.ra, S.leftHand, S.rightHand, L.ll, L.rl, P.ll.userData.foot, P.rl.userData.foot];
}
const NAMES = ["head", "shoulder", "shoulder", "hip", "hip", "elbow", "elbow", "hand", "hand", "knee", "knee", "foot", "foot"];
const MASS = [0.07, 0.17, 0.17, 0.13, 0.13, 0.03, 0.03, 0.02, 0.02, 0.08, 0.08, 0.035, 0.035];
function readJoints(ch) { return jointsOf(ch).map((o) => { _v.setFromMatrixPosition(o.matrixWorld); return [_v.x, _v.y, _v.z]; }); }
const twistY = (q) => { let a = 2 * Math.atan2(q.y, q.w); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a; };
const over = (x, lo, hi) => Math.max(0, lo - x, x - hi);
const as1 = (x) => Math.asin(Math.max(-1, Math.min(1, x)));
function jointQuats(ch) {
  const B = wq(ch.body, new THREE.Quaternion()).invert(), P = ch.parts, L = ch.low, out = {};
  for (const k of ["la", "ra", "ll", "rl"]) {
    const up = wq(P[k], new THREE.Quaternion());
    out[k] = B.clone().multiply(up);
    out[k + "2"] = up.clone().invert().multiply(wq(L[k], new THREE.Quaternion()));
  }
  out.neck = B.clone().multiply(wq(ch.neck, new THREE.Quaternion()));
  return out;
}
function jointError(Q) {
  let worst = 0, who = "";
  const say = (n, e) => { if (e * DEG > worst) { worst = e * DEG; who = n; } };
  for (const k of ["ll", "rl"]) {
    const sg = k === "rl" ? 1 : -1;                         // parts.rl is the leg on +x
    _v.set(0, -1, 0).applyQuaternion(Q[k]);
    if (_v.y < 0.2) say("hip flex", over(Math.atan2(_v.z, -_v.y), -0.55, 2.3));
    say("hip out/in", over(as1(_v.x * sg), -0.62, 1.05));
    if (_v.y < 0.6) say("hip twist", over(twistY(Q[k]), -0.98, 0.98));
    _v.set(0, -1, 0).applyQuaternion(Q[k + "2"]);
    say("knee", over(Math.atan2(-_v.z, -_v.y), -0.10, 2.65));
    say("knee sideways", over(as1(_v.x), -0.21, 0.21));
  }
  const e = new THREE.Euler().setFromQuaternion(Q.neck, "XYZ"), N = CBZ.human.neckLimits;
  say("neck", Math.max(over(e.x, -N.ext - 0.02, N.flex + 0.02), over(e.y, -N.yaw - 0.02, N.yaw + 0.02), over(e.z, -N.roll - 0.02, N.roll + 0.02)));
  for (const k of ["la", "ra"]) {
    _v.set(0, -1, 0).applyQuaternion(Q[k]);
    say("shoulder behind", over(as1(_v.z), -1.08, 9));
    _v.set(0, -1, 0).applyQuaternion(Q[k + "2"]);
    say("elbow", over(Math.atan2(_v.z, -_v.y), -0.09, 2.68));
  }
  return [worst, who];
}
function extents(ch) {                                       // [lowest vertex of him, lowest vertex of his trunk]
  let lo = Infinity, tr = Infinity;
  const body = ch.body;
  ch.group.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    for (let p = o; p; p = p.parent) if (p.visible === false) return;
    const pos = o.geometry.attributes.position, e = o.matrixWorld.elements, trunk = o.parent === body;
    for (let i = 0; i < pos.count; i++) {
      const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13];
      if (wy < lo) lo = wy;
      if (trunk && wy < tr) tr = wy;
    }
  });
  return [lo, tr];
}

// ---- the ways a person goes down ----------------------------------------------
const hurt = (a, imp) => CBZ.surv.hurt(a, 1e6, imp);
const from = (d, m) => ({ fromX: -d.x * m, fromZ: -d.z * m });
/* kind: "drop" (nothing lifts him), "throw" (something does), "shove"
   (it puts him over without lifting him), "live" (thrown, and
   he gets up), "down" (knocked over, and he gets up) */
const CASES = [
  ["survival: drowned", "drop", (a) => hurt(a, { cause: "drowned in the flood" })],
  ["survival: froze", "drop", (a) => hurt(a, { cause: "frozen solid in the blizzard" })],
  ["survival: choked on ash", "drop", (a) => hurt(a, { cause: "choked by volcanic ash" })],
  ["survival: burned", "drop", (a) => hurt(a, { cause: "burned alive in the wildfire" })],
  ["survival: gas, with a source", "drop", (a, d) => hurt(a, Object.assign({ cause: "asphyxiated in the ash cloud" }, from(d, 20)))],
  ["survival: lightning", "drop", (a, d) => hurt(a, Object.assign({ cause: "struck by lightning", fling: 1.4 }, from(d, 0.5)))],
  ["survival: crushed by a building", "drop", (a, d) => CBZ.surv.hurtRadius(-d.x * 2, -d.z * 2, 6, 1e6, { cause: "crushed under a collapsing building", instakill: true })],
  ["survival: shot", "drop", (a, d) => hurt(a, Object.assign({ cause: "shot", fling: 2.7, byPlayer: true }, from(d, 9)))],
  ["survival: swept away by the wave", "throw", (a, d) => { CBZ.body.hit(a, { dir: d, force: 18, fling: 8 }); hurt(a, { cause: "swept away by the tsunami", dir: d }); }],
  ["survival: meteor", "throw", (a, d) => { CBZ.body.hit(a, Object.assign({ force: 22, fling: 12 }, from(d, 3))); hurt(a, Object.assign({ cause: "flattened by a meteor", fling: 12 }, from(d, 3))); }],
  ["survival: tornado", "throw", (a, d) => hurt(a, Object.assign({ cause: "torn apart by the tornado", fling: 8 }, from(d, 5)))],
  ["survival: nuclear front", "throw", (a, d) => hurt(a, Object.assign({ cause: "vaporized by the nuclear blast", fling: 9 }, from(d, 40)))],
  ["city: shot (knockdown)", "drop", (a, d) => { a.dead = true; CBZ.body.hit(a, { dir: d, force: 7, knockdown: 9999 }); }],
  ["city: blast kill", "throw", (a, d) => { a.dead = true; CBZ.cityRagdoll(a, { x: -d.x * 0.25, y: 1.0, z: -d.z * 0.25 }, d, 28); }],
  ["city: car kill", "shove", (a, d) => { a.dead = true; CBZ.cityRagdoll(a, { x: -d.x * 0.25, y: 0.6, z: -d.z * 0.25 }, d, 16); }],
  ["city: close shotgun", "shove", (a, d) => { a.dead = true; CBZ.cityRagdoll(a, { x: -d.x * 0.25, y: 1.2, z: -d.z * 0.25 }, d, 13); }],
  ["living: thrown by a blast", "live", (a, d) => CBZ.body.hit(a, { dir: d, force: 12, fling: 5 })],
  ["living: knocked down", "down", (a, d) => CBZ.body.hit(a, { dir: d, force: 6, knockdown: 1.3 })],
  ["living: washed off his feet", "live", (a, d) => CBZ.body.hit(a, { dir: d, force: 13, fling: 4 })],
  ["player: thrown, alive", "player-live", (a, d) => { const P = CBZ.player; P._phys = P._phys || {}; Object.assign(P._phys, { air: true, vx: d.x * 7, vy: 4.5, vz: d.z * 7 }); }],
  ["player: drowned", "player-drop", (a) => hurt(a, { cause: "drowned in the flood" })],
  ["player: froze", "player-drop", (a) => hurt(a, { cause: "frozen solid in the blizzard" })],
  ["player: meteor", "player-throw", (a, d) => hurt(a, Object.assign({ cause: "flattened by a meteor", fling: 12 }, from(d, 3)))],
];
/* What a person can do, and what the eye forgives. A throw by a meteor may
   lift him a couple of metres; nothing without a push lifts him at all. A man
   who is dying on his feet flinches, sinks or sits, sways, goes over and rolls:
   that is up to a whole turn in all, and seven or eight seconds. */
const LIMIT = {
  drop:  { rise: 0.05, spin: 1.2, turns: 1.00, joint: 6, pop: 16, snap: 26, deep: 6, float: 7, rest: 8.0, jitter: 0.6 },
  throw: { rise: 2.60, spin: 2.0, turns: 2.6,  joint: 6, pop: 30, snap: 34, deep: 8, float: 10, rest: 5.2, jitter: 0.6 },    // (float: a man lying on his own arm is an arm's thickness up)
  shove: { rise: 0.08, spin: 2.0, turns: 1.2,  joint: 6, pop: 22, snap: 32, deep: 8, float: 10, rest: 8.0, jitter: 0.6 },   // knocked off his feet along the ground
  // (alive: the same flight, then he gets up. Knocked down only: never faster than a fall)
  live:  { rise: 1.30, spin: 2.0, turns: 2.6,  joint: 6, pop: 30, snap: 34, deep: 8, float: 99, rest: 99, jitter: 99 },
  down:  { rise: 0.05, spin: 1.2, turns: 1.2,  joint: 6, pop: 16, snap: 26, deep: 8, float: 99, rest: 99, jitter: 99 },
};
// --ways N: N directions round him instead of the four (slow; a sweep, not the check)
const WAYS = +(process.argv[process.argv.indexOf("--ways") + 1] || 0) * (process.argv.includes("--ways") ? 1 : 0);
const DIRS = WAYS ? Array.from({ length: WAYS }, (_, i) => [Math.sin(0.2 + i * 2.399963), Math.cos(0.2 + i * 2.399963)]) : [[0, -1], [0, 1], [-1, 0], [0.7071, 0.7071]];

function runOne(kind, act, d, build, k) {
  v.clearActors();
  v.world({});
  CBZ.now += 5000;
  const isP = kind.startsWith("player");
  let a, ch, g;
  if (isP) {
    const P = CBZ.player, A = CBZ.surv.playerActor;
    P.dead = false; P.hp = 100; P._death = null; P._phys = null; P.pos.set(0, 0, 0); P.vy = 0; P.grounded = true; P._bf = null; P._ragSlot = null;
    A._bf = null; A._ragSlot = null; A._deathSeed = null;
    if (CBZ.clearSpectate) CBZ.clearSpectate();
    // physics.js holds on to the rig it was loaded with: the same one each time, stood up again
    ch = CBZ.playerChar; g = ch.group; a = A;
    if (ch.fall) { ch.fall.on = false; ch.fall.phase = ""; }
    if (CBZ.fallFloorDrop) CBZ.fallFloorDrop(ch); ch._ease = null;
    ch._mMy = ch._mMz = ch._mMx = ch._mMr = 0; ch._limp = null;
    if (ch.model) { ch.model.position.set(0, 0, 0); ch.model.rotation.set(0, 0, 0); }
    ch.body.rotation.set(0, 0, 0); ch.neck.rotation.set(0, 0, 0);
    for (const n in ch.parts) ch.parts[n].rotation.set(0, 0, 0);
    for (const n in ch.low) ch.low[n].rotation.set(0, 0, 0);
    g.scale.set(1, 1, 1); g.position.set(0, 0, 0); g.rotation.set(0, 0.3 * k, 0);
    CBZ.scene.add(g);
  } else {
    CBZ.player.pos.set(0, 0, -30);
    a = v.actor({ build, x: 0, z: 0, yaw: 0.3 * k, bot: true, name: "b" });
    ch = a.char; g = a.group; CBZ.scene.add(g);
  }
  ch.setHandLod(2); CBZ.human.faceLod(ch, false);
  for (let i = 0; i < 10; i++) { v.frame(DT); if (isP) CBZ.animChar(ch, 0, DT); }
  g.updateMatrixWorld(true);
  act(a, d);
  const under = [0, 0];
  const R = { rise: 0, spin: 0, turns: 0, joint: 0, pop: 0, snap: 0, deep: 0, float: 0, rest: 0, jitter: 0, note: {} };
  const N = 60 * (/drop|shove/.test(kind) ? 10 : 6);        // (dying on his feet takes seconds)
  let J1 = readJoints(ch), J2 = null, Q1 = jointQuats(ch), T1 = wq(ch.body, new THREE.Quaternion()).clone();
  const com = (J) => { let y = 0, m = 0; for (let i = 0; i < 13; i++) { y += J[i][1] * MASS[i]; m += MASS[i]; } return y / m; };
  const c0 = com(J1), win = [], frames = [];
  let up = false;
  for (let f = 0; f < N; f++) {
    // (the page runs the player's own step first, then the bodies at 24 and 25)
    if (isP) for (const fn of playerStep) { try { fn(DT); } catch (e) { v.errors.push("player: " + (e && e.message)); } }
    v.frame(DT);
    g.updateMatrixWorld(true);
    const J = readJoints(ch), Q = jointQuats(ch), T = wq(ch.body, new THREE.Quaternion()).clone();
    R.rise = Math.max(R.rise, com(J) - c0);
    const w = 2 * Math.acos(Math.min(1, Math.abs(T.dot(T1)))) / (2 * Math.PI);        // rev this frame
    win.push(w); if (win.length > 6) win.shift();
    if (win.length === 6) R.spin = Math.max(R.spin, win.reduce((x, y) => x + y, 0) / (6 * DT));
    R.turns += w > 0.0002 ? w : 0;
    const [je, who] = jointError(Q); if (je > R.joint) { R.joint = je; R.note.joint = who + " @" + (f * DT).toFixed(2); }
    let step = 0;
    for (let i = 0; i < 13; i++) {
      const dx = [0, 1, 2].map((c) => J[i][c] - J1[i][c]);
      step = Math.max(step, Math.hypot(...dx));
      if (J2) {
        const pop = Math.hypot(...[0, 1, 2].map((c) => dx[c] - (J1[i][c] - J2[i][c]))) * 100;
        if (pop > R.pop) { R.pop = pop; R.note.pop = NAMES[i] + " @" + (f * DT).toFixed(2); }
      }
    }
    for (const n in Q) { const s = 2 * Math.acos(Math.min(1, Math.abs(Q[n].dot(Q1[n])))) * DEG; if (s > R.snap) { R.snap = s; R.note.snap = n + " @" + (f * DT).toFixed(2); } }
    if (f % 3 === 0 || f > N - 3) {
      const [lo, tr] = extents(ch);
      const dp = Math.min(-lo, under[0], under[1]) * 100; under[0] = under[1]; under[1] = -lo;
      if (dp > R.deep) { R.deep = dp; R.note.deep = "@" + (f * DT).toFixed(2); }
      if (f > N - 3) R.float = Math.max(0, tr * 100);
    }
    frames.push(step * 1000);
    J2 = J1; J1 = J; Q1 = Q; T1 = T;
    if (/live|down/.test(kind)) up = !CBZ.body.busy(a) && com(J) > c0 - 0.06;
  }
  R.jitter = Math.max(...frames.slice(-60));
  let last = 0; for (let f = 0; f < N; f++) if (frames[f] > 0.6) last = f;
  R.rest = (last + 1) * DT;
  R.lying = com(J1) < 0.5; R.up = up;
  if (CBZ.ragdollDrop) CBZ.ragdollDrop(a);
  if (CBZ.bodyFall) CBZ.bodyFall.clear(a);
  if (g.parent) g.parent.remove(g);
  if (isP) { CBZ.player.dead = false; CBZ.player._death = null; CBZ.player.pos.set(0, 0, -30); }
  return R;
}

const KEYS = ["rise", "spin", "turns", "joint", "pop", "snap", "deep", "float", "rest", "jitter"];
const UNIT = ["m", "rev/s", "rev", "deg", "cm", "deg", "cm", "cm", "s", "mm/f"];
const ONE = { pop: 1, snap: 1, joint: 1, deep: 1, float: 1 };
const rows = []; let fails = 0;
console.log(`worst of ${DIRS.length * 2} runs`.padEnd(34) + KEYS.map((k) => k.padStart(8)).join("") + "\n" + " ".repeat(34) + UNIT.map((k) => k.padStart(8)).join(""));
for (const [name, kind, act] of CASES) {
  if (ONLY && !name.includes(ONLY)) continue;
  const W = {}, note = {}; let bad = 0, k = 0;
  for (const [x, z] of DIRS) for (const b of ["m", "f"]) {
    const R = runOne(kind, act, { x, y: 0, z }, b, k++);
    for (const q of KEYS) if (W[q] == null || R[q] > W[q]) { W[q] = R[q]; if (R.note[q]) note[q] = R.note[q]; }
    if (/live|down/.test(kind) ? !R.up : !R.lying) bad++;
  }
  const L = LIMIT[kind.replace("player-", "")], fail = KEYS.filter((q) => W[q] > L[q]);
  const ok = !fail.length && !bad;
  if (!ok) fails++;
  rows.push({ name, kind, ...W, note, bad, fail });
  console.log(name.padEnd(34) + KEYS.map((q) => (W[q].toFixed(ONE[q] || 2) + (W[q] > L[q] ? "*" : " ")).padStart(8)).join("") +
    (ok ? "  ok" : "  FAIL " + (bad ? (/live|down/.test(kind) ? `${bad} of ${k} not back on their feet; ` : `${bad} of ${k} not lying; `) : "") + fail.map((q) => q + (note[q] ? " (" + note[q] + ")" : "")).join(", ")));
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(rows, null, 1));
if (v.errors.length) { console.log("runtime errors: " + [...new Set(v.errors.map((e) => String(e).split("\n")[0]))].slice(0, 5).join(" | ")); fails++; }
console.log(fails ? `\n${fails} of ${rows.length} FAIL (* = over the limit)` : `\nall ${rows.length} ok`);
process.exit(fails ? 1 : 0);

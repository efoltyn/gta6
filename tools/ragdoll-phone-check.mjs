/* A CROWD GOES DOWN ON A PHONE (city/ragdoll.js, systems/grapple.js, bodyfall.js):
   the solver takes the few that are biggest on the screen, everybody else has
   the cheap fall, and nobody can tell which by looking.
     ceiling   never more solving at once than the phone's limit
     who       the ones solving are the biggest on the screen
     clock     a fall takes as long as it takes on a desktop (no slow motion)
     handover  giving up a place moves no joint further than a fall does
     end       everybody lies on the floor
   node tools/ragdoll-phone-check.mjs */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
let fails = 0;
const ok = (c, t) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + t); };
const LIMIT = 3, N = 30;
// the solver's own clock, so that this machine's load is not part of the answer
let tick = 0;                                                // ms every look at the clock costs
function page(device) {
  const v = loadVerbsVM({ mode: "survival" }), { CBZ, THREE } = v;
  { let t = 0; v.ctx.performance = { now: () => (t += tick) }; }
  CBZ.deviceClass = device; CBZ.CONFIG.RAGDOLL_ANY_MODE = true; CBZ.scene = new THREE.Scene();
  CBZ.rigHeadPx = CBZ.rigEyePx = (r) => (r._px != null ? r._px : 99);
  vm.runInContext(readFileSync(new URL("../src/city/ragdoll.js", import.meta.url), "utf8"), v.ctx, { filename: "src/city/ragdoll.js" });
  v.updaters.sort((a, b) => a.order - b.order);
  return v;
}
const P = { m: null };
function joints(THREE, ch) {
  const S = ch.sockets, V = P.m || (P.m = new THREE.Vector3());
  return [ch.head, ch.parts.la, ch.parts.ra, ch.parts.ll, ch.parts.rl, S.leftHand, S.rightHand, ch.parts.ll.userData.foot, ch.parts.rl.userData.foot].map((o) => { V.setFromMatrixPosition(o.matrixWorld); return [V.x, V.y, V.z]; });
}
/* near first: the places are taken by the ones that are killed first, and then
   have to be given up to somebody nearer */
function crowd(v, order) {
  const { CBZ, THREE } = v, A = [];
  v.clearActors(); v.world({});
  for (let i = 0; i < N; i++) {
    const a = v.actor({ build: i % 2 ? "f" : "m", x: (i % 6) * 2.2, z: Math.floor(i / 6) * 2.2, yaw: i, bot: true });
    a.char._px = 6 + (order === "far first" ? i : N - i) * 0.5; CBZ.scene.add(a.group); A.push(a);
  }
  for (let i = 0; i < 5; i++) v.frame(1 / 60);
  const J0 = [], out = { most: 0, wrong: 0, refused: 0, pop: 0, popAt: "", down: [], end: [] };
  const step = 3, down = new Array(N).fill(-1);
  for (let f = 0; f < 330; f++) {
    if (f % step === 0 && f / step < N) {               // they go one after another, a twentieth of a second apart
      const a = A[f / step], an = f * 0.8;
      a.dead = true; CBZ.body.hit(a, { dir: { x: Math.cos(an), y: 0, z: Math.sin(an) }, force: 12, fling: 5 });
    }
    v.frame(1 / 60);
    out.most = Math.max(out.most, CBZ.ragdollAudit().solving);
    // whoever has just been refused: is anybody smaller being solved?
    for (const a of A) {
      if (!a.dead || a._seen || a._ragSlot != null) { if (a._ragSlot != null) a._seen = true; continue; }
      a._seen = true; out.refused++;
      const least = Math.min(...A.filter((b) => b._ragSlot != null && b._ragActive).map((b) => b.char._px));
      if (a.char._px > least * 1.25) out.wrong++;
    }
    A.forEach((a, i) => {
      a.group.updateMatrixWorld(true);
      const J = joints(THREE, a.char), q = J0[i];
      if (q && a.dead) for (let k = 0; k < J.length; k++) { const d = Math.hypot(J[k][0] - q[k][0], J[k][1] - q[k][1], J[k][2] - q[k][2]); if (d > out.pop) { out.pop = d; out.popAt = `body ${i}, point ${k}, ${(f / 60).toFixed(2)} s`; } }
      J0[i] = J;
      if (a.dead && down[i] < 0 && f > i * step + 10 && J[0][1] < 0.45 && J[3][1] < 0.45) down[i] = (f - i * step) / 60;
    });
  }
  out.down = down; out.end = A.map((a, i) => Math.max(J0[i][0][1], J0[i][3][1]));
  A.forEach((a) => { CBZ.ragdollDrop(a); if (CBZ.bodyFall) CBZ.bodyFall.clear(a); CBZ.scene.remove(a.group); });
  out.err = v.errors.length;
  return out;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const desk = crowd(page("desktop"), "far first");
for (const order of ["far first", "near first"]) {
  const r = crowd(page("phone"), order);
  console.log(`-- ${order}`);
  ok(r.most <= LIMIT, `never more than ${LIMIT} solving at once (${r.most})`);
  ok(r.wrong === 0, `the ones solving are the biggest on the screen (${r.wrong} of ${r.refused} refused were bigger than one that was not)`);
  ok(r.down.every((t) => t >= 0) && mean(r.down) < mean(desk.down) * 1.6, `they come down in real time (${mean(r.down).toFixed(2)} s, desktop ${mean(desk.down).toFixed(2)} s)`);
  ok(r.pop < 0.40, `no joint jumps when a place changes hands (${(r.pop * 100).toFixed(0)} cm in a frame at most, ${r.popAt}; desktop ${(desk.pop * 100).toFixed(0)})`);
  ok(r.end.every((h) => h < 0.45), `everybody lies down (highest head or hip ${Math.max(...r.end).toFixed(2)} m)`);
  ok(r.err === 0, `nothing threw (${r.err})`);
}
{
  // a phone that is out of time three bodies in, every frame: nobody falls slowly for it
  tick = 1.3;
  const r = crowd(page("phone"), "far first");
  console.log("-- out of time every frame");
  ok(mean(r.down) < mean(desk.down) * 1.6 && r.down.every((t) => t >= 0), `they still come down in real time (${mean(r.down).toFixed(2)} s, desktop ${mean(desk.down).toFixed(2)} s)`);
  ok(r.end.every((h) => h < 0.45), `and lie down (highest ${Math.max(...r.end).toFixed(2)} m)`);
  tick = 0;
}
console.log(fails ? `\n${fails} FAILED` : "\nall ok");
process.exit(fails ? 1 : 0);

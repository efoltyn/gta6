/* A BORROWED WALK IS STILL A WALK (entities/gait.js share).
     list      every flag the pose code reads is one that stops the lending, or is
               written down here as harmless: a new one fails until somebody decides
     refused   whoever is doing anything else gets his own pose, that very frame
     same      a borrowed pose is the one he would have worked out himself
     joins     taking and giving back a walk moves no joint further than walking does
     feet      they do not slide
   node tools/walk-share-check.mjs */
import { readFileSync } from "node:fs";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
let fails = 0;
const ok = (c, t) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + t); };
const v = loadVerbsVM({ mode: "survival" }), { CBZ, THREE } = v, G = CBZ.gait;
CBZ.playerChar = null;

// ---- list -------------------------------------------------------------------
{
  const src = readFileSync(new URL("../src/entities/character.js", import.meta.url), "utf8");
  const i = src.indexOf("  function animCharBody(ch, speed, dt) {"), body = src.slice(i, src.indexOf("\n  }\n", src.indexOf("  function gaitPose(ch, speed, dt, J) {", i)));      // (animCharBody, wholePose, gaitPose)
  const HARMLESS = {
    parts: 1, body: 1, neck: 1, model: 1, group: 1, low: 1, sockets: 1, profile: 1, metric: 1, feet: 1, skinSlots: 1, rig: 1,             // what he is made of
    lean: 1, sway: 1, bob: 1, breath: 1, phase: 1, headYaw: 1, gait: 1, armOutZ: 1,                    // the walk's own state, or in the key
    sitPose: 1, standWay: 1,    // sitPose requires sitting, standWay is idle-only and gait excludes its blend _wt
    seatBlend: 1, seatLean: 1, reachSide: 1, reachArm: 1, reachAmt: 1, reachHigh: 1, reachTarget: 1, reachDur: 1, punchKind: 1, aimRecoil: 1, aimRecoilSide: 1, limpSpeedMul: 1,      // only read with a flag that is on the list
  };
  const read = new Set([...body.matchAll(/\bch\.([a-zA-Z]\w*)/g)].map((m) => m[1]));
  const known = new Set([...G.sharePlain, ...G.shareBusy]);
  const missing = [...read].filter((f) => !known.has(f) && !HARMLESS[f]);
  ok(read.size > 40 && !missing.length, `every flag the pose reads is accounted for (${read.size} read; not decided: ${missing.join(", ") || "none"})`);
}

const scene = new THREE.Scene(), DT = 1 / 60;
// (everybody here walks the same walk: how much two walks differ is not what is asked)
const man = (build = "m", style = "easy") => { const a = v.actor({ build, x: 0, z: 0, yaw: 0, bot: true }); scene.add(a.group); a.char._lodExt = true; if (CBZ.walkStyle) CBZ.walkStyle.know(a.char, { style, seed: 1 }); return a; };
const V = new THREE.Vector3();
const joints = (ch) => { ch.group.updateMatrixWorld(true); const S = ch.sockets, o = ch.group.position; return [ch.head, ch.low.la, ch.low.ra, S.leftHand, S.rightHand, ch.low.ll, ch.low.rl, ch.parts.ll.userData.foot, ch.parts.rl.userData.foot].map((n) => { V.setFromMatrixPosition(n.matrixWorld); return [V.x - o.x, V.y - o.y, V.z - o.z]; }); };
const gap = (A, B) => Math.max(...A.map((p, i) => Math.hypot(p[0] - B[i][0], p[1] - B[i][1], p[2] - B[i][2])));
// (the camera goes with them: past 60 m the gait has cheaper legs of its own)
const walk = (a, sp, small, dt = DT) => { a.group.position.z += sp * dt; CBZ.camera.position.set(0, 2, a.group.position.z - 8); return G.share(a.char, sp, dt, small); };
for (const b of ["m", "f"]) G.practise(man(b).char);
let n = 0; while (G.practiseStep() && n++ < 4000);
{
  let all = 0; for (const T of G.shareWalks.values()) all += T.at.filter(Boolean).length;
  ok(all >= G.shareWalks.size * [...G.shareWalks.values()][0].at.length * 0.98, `practised: ${G.shareWalks.size} walks, ${all} poses`);
}

// ---- refused ----------------------------------------------------------------
{
  const a = man("m"); for (let i = 0; i < 40; i++) walk(a, 1.5, true);
  ok(walk(a, 1.5, true) === true, "a plain walker borrows");
  const bad = [];
  for (const f of G.sharePlain) { const was = a.char[f]; a.char[f] = typeof was === "number" ? was + 1 : f === "gait" ? Object.assign({}, was) : { on: true, fake: 1 }; let got; const real = CBZ.animChar; CBZ.animChar = () => {}; got = G.share(a.char, 1.5, DT, true); CBZ.animChar = real; if (got) bad.push(f); a.char[f] = was; for (let i = 0; i < 12; i++) walk(a, 1.5, true); }
  for (const f of G.shareBusy) { const was = a.char[f]; a.char[f] = { on: true }; const real = CBZ.animChar; CBZ.animChar = () => {}; const got = G.share(a.char, 1.5, DT, true); CBZ.animChar = real; if (got) bad.push(f); a.char[f] = was; for (let i = 0; i < 12; i++) walk(a, 1.5, true); }
  ok(!bad.length, `anybody doing anything else has his own pose at once (lent anyway: ${bad.join(", ") || "none"})`);
  ok(walk(a, 1.5, false) === false, "nor is one lent to anybody big on the screen");
}

// ---- same, joins, feet --------------------------------------------------------
for (const [b, sp] of [["m", 1.2], ["m", 2.4], ["f", 1.5], ["m", 4.2], ["f", 3.3]]) {
  const own = man(b), lent = man(b), other = man(b);     // (other: a second man on his own walk; two real men are never quite the same)
  for (let i = 0; i < 120; i++) { walk(own, sp, false); walk(lent, sp, true); walk(other, sp, false); }
  lent.char.phase = own.char.phase;
  // the second man set out two radians later; he and the first are compared wherever in the stride they coincide
  let two = 0;
  {
    const bin = (a) => Math.round(((a.char.phase / (2 * Math.PI)) % 1) * 200), seen = new Map();
    other.char.phase += 2; for (let i = 0; i < 240; i++) { walk(own, sp, false); walk(other, sp, false); lent.group.position.z += sp * DT; }
    for (let i = 0; i < 240; i++) { walk(own, sp, false); seen.set(bin(own), joints(own.char)); }
    for (let i = 0; i < 240; i++) { walk(other, sp, false); const q = seen.get(bin(other)); if (q) two = Math.max(two, gap(q, joints(other.char))); }
    for (let i = 0; i < 40; i++) { walk(own, sp, false); walk(lent, sp, true); }
    lent.char.phase = own.char.phase;
  }
  let worst = 0, step = 0, was = null, kept = 0, slide = 0, ownSlide = 0, wf = null, of = null;
  const feet = (a) => [a.char.parts.ll.userData.foot, a.char.parts.rl.userData.foot].map((f) => { V.setFromMatrixPosition(f.matrixWorld); return [V.x, V.y, V.z]; });
  const low = (f) => (f[0][1] < f[1][1] ? 0 : 1);
  for (let i = 0; i < 180; i++) {
    walk(own, sp, false); if (walk(lent, sp, true)) kept++;
    lent.char.phase = own.char.phase;                     // (the same clock, so that it is the pose that is compared)
    const A = joints(own.char), B = joints(lent.char); worst = Math.max(worst, gap(A, B));
    const F = feet(lent), O = feet(own);
    if (wf) { const k = low(F); if (low(wf) === k) slide += Math.abs(F[k][2] - wf[k][2]); const j = low(O); if (low(of) === j) ownSlide += Math.abs(O[j][2] - of[j][2]); }
    wf = F; of = O;
  }
  // no further from his own than another man's walk is, or than a swinging foot goes in a frame, or
  // 8 cm: the knee that snaps straight in one frame of a slow walk is a frame softer (a borrower's
  // head is under 14 pixels tall, so that is under five of them, once a stride)
  const near = Math.max(two * 1.15, 2 * sp * DT, 0.08);
  ok(kept > 175 && worst < near, `${b} at ${sp} m/s: the borrowed pose is his own to ${(worst * 100).toFixed(1)} cm (another man's own walk ${(two * 100).toFixed(1)}; ${kept} of 180 borrowed)`);
  ok(slide < ownSlide + 0.35 * sp, `${b} at ${sp} m/s: his standing foot slides ${(slide / 3 * 100).toFixed(0)} cm a second (his own walk ${(ownSlide / 3 * 100).toFixed(0)})`);
  // taking and giving back
  const c = man(b); let normal = 0, at = 0; for (let i = 0; i < 60; i++) walk(c, sp, false);
  for (let i = 0; i < 60; i++) { walk(c, sp, false); const J = joints(c.char); if (was) normal = Math.max(normal, gap(J, was)); was = J; }
  for (let i = 0; i < 240; i++) { walk(c, sp, (i / 40 | 0) % 2 === 0); const J = joints(c.char); step = Math.max(step, gap(J, was)); was = J; }
  ok(step < Math.max(normal * 2, 0.12), `${b} at ${sp} m/s: taking it and giving it back, no joint moves more than ${(step * 100).toFixed(0)} cm in a frame (walking ${(normal * 100).toFixed(0)})`);
}
if (v.errors.length) { console.log("errors: " + v.errors.slice(0, 3).join(" | ")); fails++; }
console.log(fails ? `\n${fails} FAILED` : "\nall ok");
process.exit(fails ? 1 : 0);

#!/usr/bin/env node
/* tools/arm-limit-check.mjs — DO THE ARMS STAY ARMS? (shoulder, elbow, wrist)

   Owner (iPad): "when the player's holding the phone, their arm looks really
   stupid. It contorts weirdly." The third-person phone hold solved the upper
   arm horizontal across the chest (shoulder z +87 deg); a ped's call put the
   hand 47 cm out from the ear. entities/character.js now gives every arm
   joint a range (CBZ.human.armLimits, THE ARMS HAVE A RANGE) and
   entities/carry.js holds the phone with the body's own measures
   (CBZ.carry.phone).

   Plain node, the REAL rig + poses + verbs (tools/lib/verbs-vm.mjs):
     1. DRAWN: across the animChar states (idle, walk, run, hands up, cuffed,
        aiming, seated, typing, carrying, riding, skydiving, prone) and the
        phone holds, every arm's drawn shoulder / elbow / wrist (what the
        joint's matrix composes) is in range — the elbow never bends
        backward, never past 150, the upper arm never across the chest.
     2. STORED: the phone holds write in-range rotations themselves.
     3. THE PHONE READS AS A PHONE: at the ear the glass lies on the ear on
        its own side, not in the head, its foot by the jaw, the elbow below
        the hand; reading, the elbow hangs at the side below the shoulder, the
        phone is in front of the chest and the glass faces the eyes; filming,
        it is up before the face, a hand at each end when it lies across.
        Nobody asks for it any more: it is gone and so are the arms. Man,
        woman, teen, a heavy man.
     4. The old chicken wing (charArmTo to the old chest point) is drawn in
        range.

     node tools/arm-limit-check.mjs        exit 0 = ok */
import { loadVerbsVM } from "./lib/verbs-vm.mjs";

const vmx = loadVerbsVM({ mode: "survival" });
const { CBZ, THREE: T } = vmx;
const H = CBZ.human, L = H.armLimits, D = 180 / Math.PI;
let fails = 0, checks = 0;
function check(ok, msg) { checks++; if (!ok) { fails++; console.log("  FAIL " + msg); } }

// the DRAWN angles: decompose each joint's composed matrix into a stand-in rig
const _p = new T.Vector3(), _s = new T.Vector3();
function drawnRig(ch, arm) {
  const part = ch.parts[arm === "l" ? "la" : "ra"], low = part.userData.low, cap = part.userData.cap;
  const q = (o) => { o.updateMatrix(); const out = new T.Quaternion(); o.matrix.decompose(_p, out, _s); return out; };
  return { parts: { [arm === "l" ? "la" : "ra"]: { position: part.position, quaternion: q(part),
    userData: { low: { quaternion: q(low) }, cap: cap ? { quaternion: q(cap), userData: cap.userData } : null } } } };
}
function inRange(ch, arm, drawn) {
  const r = H.armInRange(drawn ? drawnRig(ch, arm) : ch, arm, 2e-3);
  return r === true ? null : r.join(",");
}

/* 1. every state, both arms, drawn */
const states = {
  idle: {}, walk: { speed: 3 }, run: { speed: 8 }, handsUp: { handsUp: true }, surrender: { surrender: true }, cuffed: { cuffed: true },
  aim: { aimingPose: true }, aimLong: { aimingPose: true, aimLong: true }, sitting: { sitting: true },
  typing: { typing: true, sitting: true }, carry: { carryPose: true }, riding: { riding: true },
  skydiving: { skydiving: true }, prone: { pronePose: true },
};
let storedOut = 0;
for (const [tag, o] of Object.entries(states)) {
  vmx.clearActors();
  const a = vmx.actor({});
  for (const k in o) if (k !== "speed") a.char[k] = o[k];
  vmx.setSpeed(a, o.speed || 0);
  let bad = null;
  for (let i = 0; i < 90 && !bad; i++) {
    vmx.frame(1 / 60);
    for (const arm of ["l", "r"]) { const b = inRange(a.char, arm, true); if (b) { bad = arm + " " + b + " @" + i; break; } if (inRange(a.char, arm, false)) storedOut++; }
  }
  check(!bad, "state " + tag + ": drawn arm out of range: " + bad);
}

/* 2-3. the phone holds */
function L3(ch, o, p) { return ch.body.worldToLocal(o.localToWorld(p ? p.clone() : new T.Vector3())); }
for (const spec of [{ build: "m" }, { build: "f" }, { build: "m", age: 15 }, { build: "m", physique: "heavy" }]) {
  vmx.clearActors();
  const a = vmx.actor(Object.assign({ yaw: 0.9, x: 2, z: -3 }, spec));
  const ch = a.char, tag = spec.build + (spec.age ? spec.age : "") + (spec.physique || "");
  vmx.frame(1 / 60);
  const ra = ch.parts.ra, low = ra.userData.low, cap = ra.userData.cap, P = ch.profile, k = ch.group.userData.humanScale;
  const l1 = -low.position.y, W3 = [0.0741, 0.1501, 0.0118];
  const prop = new T.Mesh(new T.BoxGeometry(...W3), new T.MeshBasicMaterial());
  prop.userData.hold = { kg: 0.2, how: "read", box: W3, mid: [0, 0, 0] };
  for (const mode of ["ear", "read", "film", "wide"]) {
    const how = mode === "wide" ? "film" : mode, ask = () => CBZ.carry.phone(ch, how, { prop, both: mode === "wide" });
    let got = null; for (let i = 0; i < 60; i++) { got = ask(); vmx.frame(1 / 60); }
    ch.group.updateMatrixWorld(true);
    check(got === prop && prop.parent === cap && ch._phone, tag + " " + mode + ": the handset is in his fist");
    const B = CBZ.carry.measure(ch), Hs = CBZ.carry.slot(ch, prop), F = Hs && CBZ.carry.HOLDS[how](B, Hs.h, -1);
    const mid = L3(ch, prop), off = F ? mid.clone().multiplyScalar(k).distanceTo(new T.Vector3().fromArray(F.c)) : 9;
    check(off < 0.012, tag + " " + mode + ": it is where it is to be (" + (off * 1000).toFixed(1) + " mm off)");
    for (const arm of mode === "wide" ? ["r", "l"] : ["r"]) {
      check(!inRange(ch, arm, false), tag + " " + mode + " " + arm + ": stored arm in range: " + inRange(ch, arm, false));
      check(!inRange(ch, arm, true), tag + " " + mode + " " + arm + ": drawn arm in range: " + inRange(ch, arm, true));
    }
    const S = L3(ch, ra), E = L3(ch, low), W = L3(ch, cap), hk = P.headSize / 0.6;
    const eye = L3(ch, ch.neck, new T.Vector3(0, ch.faceRest.eyeY, ch.faceRest.eyeZ));
    const glass = L3(ch, prop, new T.Vector3(0, 0, 1)).sub(mid).normalize(), top = L3(ch, prop, new T.Vector3(0, W3[1] / 2, 0)), foot = L3(ch, prop, new T.Vector3(0, -W3[1] / 2, 0));
    if (mode === "ear") {
      // the ear in the glass's own frame, metres: over its upper end, on its face
      const lb = CBZ.charHeadLandmarks(ch).lobe, ear = prop.worldToLocal(ch.neck.localToWorld(new T.Vector3(-Math.abs(lb[0]), lb[1] + 0.05 * hk, lb[2]))).multiply(new T.Vector3().setFromMatrixScale(prop.matrixWorld));
      check(ear.y > 0.03 && ear.y < 0.075 && Math.abs(ear.x) < 0.03 && ear.z > 0 && ear.z < 0.022, tag + " ear: the glass on the ear (" + ear.toArray().map((v) => (v * 1000).toFixed(0)) + " mm)");
      check(foot.z > top.z + 0.05 && foot.y < top.y - 0.05, tag + " ear: its foot by the jaw");
      check(E.y < W.y - 0.1 && E.z > S.z + 0.15, tag + " ear: the elbow under the hand");
      check(H.armAngles(ch, "r").flex > 1.9, tag + " ear: elbow folded");
    } else if (mode === "read") {
      check(E.y < S.y - 0.75 * l1 && Math.abs(E.x - S.x) < 0.3 * l1, tag + " read: elbow hangs at the side");
      check(W.z > 0.2 && W.y > E.y && W.y < S.y, tag + " read: the hand in front of the chest, above the elbow");
      check(glass.dot(eye.clone().sub(mid).normalize()) > 0.9, tag + " read: glass to the eyes");
      check((ch.neck.userData.tiltX || 0) > 0.2, tag + " read: chin down");
    } else {
      check(mid.z > eye.z + 0.2 && mid.y > S.y && mid.y < eye.y + 0.05, tag + " " + mode + ": the phone up before the face");
      if (mode === "wide") { const l = L3(ch, ch.parts.la.userData.cap); check(l.x > mid.x + 0.03 && W.x < mid.x - 0.03 && Math.abs(top.y - foot.y) < 0.03, tag + " wide: across, a hand at each end"); }
    }
    for (let i = 0; i < 70; i++) vmx.frame(1 / 60);
    check(!prop.parent && !ch._phone && !ch._carry && !ch._carryHome && !ch.neck.userData.tiltX, tag + " " + mode + ": not asked for, it is in his pocket");
  }
}

/* 3b. every held pose in the shared registry (entities/poses.js): stored and
   drawn in range, no arm inside the body, the hands where the job is */
for (const pose of Object.keys(CBZ.charPoses || {})) {
  vmx.clearActors();
  const a = vmx.actor({});
  a.char.pose = pose;
  let jump = 0, prev = null;
  for (let i = 0; i < 100; i++) {
    vmx.frame(1 / 60);
    a.char.group.updateMatrixWorld(true);
    const c = CBZ.charArmTo.crease(a.char, "r", new T.Vector3());
    if (prev && i > 40) jump = Math.max(jump, c.distanceTo(prev));
    prev = c;
  }
  const ch = a.char;
  for (const arm of ["l", "r"]) {
    check(!inRange(ch, arm, false) && !inRange(ch, arm, true), "pose " + pose + " " + arm + ": in range " + (inRange(ch, arm, false) || ""));
    check(CBZ.charArmTo.armPen(ch, arm) < 0.01, "pose " + pose + " " + arm + ": the arm stays out of the body (" + CBZ.charArmTo.armPen(ch, arm).toFixed(3) + ")");
  }
  check(jump < 0.03, "pose " + pose + ": the hand moves smoothly (" + (jump * 100).toFixed(1) + " cm/frame)");
  const W = ch.body.worldToLocal(CBZ.charArmTo.crease(ch, "r", new T.Vector3())), S = ch.torsoShape;
  if (pose === "table" || pose === "deal" || pose === "handsOnTable" || pose === "croupier" || pose === "dealer")
    check(W.y < S.shoulderY - 0.30 && W.z > S.D, pose + ": the hands at the table / counter, not at the chest (" + W.toArray().map((v) => v.toFixed(2)) + ")");
  if (pose === "foldarms") check(W.y < S.shoulderY - 0.15 && Math.abs(W.x) < S.AX - 0.15, "foldarms: the forearms across the ribs, not at the chin (" + W.toArray().map((v) => v.toFixed(2)) + ")");
}

/* 4. the old chicken wing is drawn in range */
{
  vmx.clearActors();
  const a = vmx.actor({});
  vmx.frame(1 / 60);
  CBZ.charArmTo(a.char, new T.Vector3(-0.16, 1.28, 0.30), "r", 1);
  const st = H.armAngles(a.char, "r");
  check(st.out < -0.9, "the old phone target still throws the stored arm across the chest (out " + st.out.toFixed(2) + ") — the clamp is what this proves");
  check(!inRange(a.char, "r", true), "the old chicken wing is DRAWN in range: " + inRange(a.char, "r", true));
}

console.log((fails ? "FAIL" : "ok") + "  arm-limit-check: " + (checks - fails) + "/" + checks + " (stored out-of-range samples in animChar states, informational: " + storedOut + ")");
process.exit(fails ? 1 : 0);

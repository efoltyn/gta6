#!/usr/bin/env node
/* tools/face-check.mjs: THE FACE (entities/faces.js on entities/character.js) in plain node.

   Builds men, women, children and teens of the heritages, moves their faces through
   the real CBZ.human.facePose and shoots rays at what is then really there (the
   moving parts of the head baked in, front faces only):
     1 eyes are seen: open, a ray at the pupil from in front reaches the ball
     2 eyes lie in their sockets: from the side the head is in the way
     3 closed is closed: no ray from seven sides at any part of the opening
       reaches the ball, whatever else the face is doing
     4 the mouth shuts: along the seam a ray meets lips, never the inside
     5 the mouth opens: the inside or the teeth; a snarl bares them
     6 the grades: near, middle and far, and the near face back part for part
     7 whose face: a nose, a mouth and an eye of a human's size, and the
       heritages as far apart as they were measured
     8 another man in the same body (human.faceAs)
     9 systems/facial.js: blinks, looks, talks, is angry, afraid, dead

     node tools/face-check.mjs          five heritages
     node tools/face-check.mjs --all    all sixteen                                 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadRig } from "./lib/rig-vm.mjs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const ctx = loadRig(["src/entities/footwear.js", "src/entities/heritage.js"]), { THREE: T, CBZ } = ctx, H = CBZ.human, FC = CBZ.faces, AT = FC.AT;
let fails = 0, checks = 0; const said = new Map();
function check(ok, msg) { checks++; if (ok) return; fails++; const k = msg.replace(/^\S+ /, "").replace(/[\d.-]+/g, "#"); if (!said.has(k)) console.log("  FAIL " + msg); said.set(k, (said.get(k) || 0) + 1); }

// ---- what is there now: every shown mesh of the head, its moving parts baked in, in the head's own space (chin y -.30 .. crown +.30)
const shown = (o) => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; }, _v = new T.Vector3();
function now(rig, names) {
  rig.group.updateMatrixWorld(true); const inv = new T.Matrix4().copy(rig.head.matrixWorld).invert(), out = [];
  for (const [name, m] of [["head", rig.head], ["eye", rig.face.eyeL], ["eye", rig.face.eyeR], ["teeth", rig.mouthIn.teethUp], ["teeth", rig.mouthIn.teethLow]]) {
    if (!shown(m) || (names && names.indexOf(name) < 0)) continue;
    m.updateWorldMatrix(true, false); const g = m.geometry, p = g.attributes.position, P = Float32Array.from(p.array), I = m.morphTargetInfluences, A = g.morphAttributes.position, M = new T.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    if (A && I) for (let k = 0; k < A.length; k++) if (I[k]) { const d = A[k].array, w = I[k]; for (let i = 0; i < d.length; i++) P[i] += w * d[i]; }
    for (let i = 0; i < P.length; i += 3) { _v.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(M); P[i] = _v.x; P[i + 1] = _v.y; P[i + 2] = _v.z; }
    out.push({ name, P, X: g.index.array, fx: name === "head" ? g.attributes.bodyFx.array : null });
  }
  return out;
}
// only the triangles about one place (all of a face's 5000 for each of thousands of rays would take minutes)
const about = (S, x, y, r) => S.map((s) => { const X = [], P = s.P; for (let i = 0; i < s.X.length; i += 3) { const a = s.X[i] * 3, b = s.X[i + 1] * 3, c = s.X[i + 2] * 3; if (Math.max(P[a], P[b], P[c]) < x - r || Math.min(P[a], P[b], P[c]) > x + r || Math.max(P[a + 1], P[b + 1], P[c + 1]) < y - r || Math.min(P[a + 1], P[b + 1], P[c + 1]) > y + r) continue; X.push(s.X[i], s.X[i + 1], s.X[i + 2]); } return { ...s, X }; });
function first(S, from, to) {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2]; let best = 1e9, hit = null;
  for (const s of S) { const P = s.P, X = s.X; for (let i = 0; i < X.length; i += 3) {
    const a = X[i] * 3, b = X[i + 1] * 3, c = X[i + 2] * 3, e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det < 1e-12) continue;      // (its back)
    const tx = from[0] - P[a], ty = from[1] - P[a + 1], tz = from[2] - P[a + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det; if (t > 0 && t < best) { best = t; hit = s; hit.at = X[i]; hit.b = X[i + 1]; hit.c = X[i + 2]; }
  } }
  if (!hit) return "nothing"; return hit.name === "head" && hit.fx[hit.at * 4] >= 249 && hit.fx[hit.b * 4] >= 249 && hit.fx[hit.c * 4] >= 249 ? "inside" : hit.name;
}
const pose = (rig, p) => H.facePose(rig, Object.assign({}, H.faceRestPose, p)), jaw = (rig) => rig.head.morphTargetInfluences[AT.jaw], infl = (rig, k) => (rig.head.morphTargetInfluences || [])[AT[k]] || 0;

const FORMS = [["man", {}], ["woman", { build: "f" }], ["child", { age: 6 }], ["teen", { age: 14 }]], IDS = process.argv.includes("--all") ? CBZ.HERITAGE_IDS : ["black", "white", "eastasian", "mideast", "islander"], mm = 1.08;
let bodies = 0;
for (const id of IDS) for (const [form, c0] of FORMS) for (const n of [0, 1]) {
  const look = Object.assign({ torso: 0x445566, arms: 0x445566, legs: 0x223344, shoes: 0x1a1a1a }, CBZ.heritageRoll(id, id + "|" + form + "|" + n, c0), c0, { bald: true, hairStyle: null, beard: null, years: n && form !== "child" && form !== "teen" ? 2 : 0 });
  const rig = H.build(look), tag = id + "/" + form + "/" + n, R = rig.faceRest, K = R.K, U = K.U; H.faceLod(rig, true); bodies++;
  const eye = (s) => [s * K.eye[0] / U[0], (K.eye[1] + s * K.off[2]) / U[1] - 0.30, K.eye[2] / U[2]], r = [K.eye[3] / U[0], K.eye[3] / U[1], K.eye[3] / U[2]];
  pose(rig, {});
  { const S = now(rig); for (const s of [-1, 1]) { const e = eye(s), A = about(S, e[0], e[1], 0.09);
    check(first(A, [e[0], e[1] - 0.1 * r[1], 3], [e[0], e[1] - 0.1 * r[1], e[2]]) === "eye", `${tag} open: his eye is seen from in front`);
    check(first(S, [e[0] + s * 3 * Math.sin(1.4), e[1], e[2] + 3 * Math.cos(1.4)], e) !== "eye", `${tag} from the side the head is before the eye`); } }
  const VIEW = [[0, 0], [0.44, 0], [-0.44, 0], [0, 0.26], [0, -0.26], [0.3, -0.2], [-0.3, -0.2]];
  for (const cp of [{ blink: 1 }, { blink: 1, lidU: -0.2, brow: "f" }, { blink: 1, pitch: -0.35 }, { blink: 1, pitch: 0.35 }, { blink: 1, yaw: 0.5 }, { blink: 1, lidL: 0.15, lidU: 0.2 }]) {
    pose(rig, cp); const S = now(rig, ["head", "eye"]); let leak = 0, all = 0;
    for (const s of [-1, 1]) { const e = eye(s), A = about(S, e[0], e[1], 0.13);
      for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) { const az = i / 3 * 0.95, el = j / 2 * 0.50, t = [e[0] + r[0] * Math.cos(el) * Math.sin(az), e[1] + r[1] * Math.sin(el), e[2] + r[2] * Math.cos(el) * Math.cos(az)];
        for (const v of VIEW) { all++; if (first(A, [t[0] + 3 * Math.sin(v[0]) * Math.cos(v[1]), t[1] + 3 * Math.sin(v[1]), t[2] + 3 * Math.cos(v[0]) * Math.cos(v[1])], t) === "eye") leak++; } } }
    check(leak === 0, `${tag} closed ${JSON.stringify(cp)}: ${leak} of ${all} rays reach the ball`);
  }
  // the seam of the lips, where it is on this face at rest
  const F = FC.whole(K.P, FC.layout(0), K.off), D = FC.D, seam = D.seam[0].map((v, i) => [K.P[v * 3], K.P[v * 3 + 1]]).sort((a, b) => a[0] - b[0]), half = seam[seam.length - 1][0];
  for (const ex of ["n", "smile", "down"]) {
    pose(rig, { mouth: ex }); const S = now(rig), A = about(S, 0, K.P[D.seam[0][0] * 3 + 1] / U[1] - 0.30, 0.10); let bad = 0; const seen = {};
    for (let i = -5; i <= 5; i++) { const x = i / 5 * half * 0.7 / U[0]; for (let j = -8; j <= 8; j++) { const y = K.P[D.seam[0][0] * 3 + 1] / U[1] - 0.30 + j * 0.0025, o = first(A, [x, y, 3], [x, y, 0]); if (o !== "head") { bad++; seen[o] = (seen[o] || 0) + 1; } } }
    check(bad <= 8, `${tag} shut mouth (${ex}): ${bad} of 187 rays see past the lips ${JSON.stringify(seen)}`);
  }
  pose(rig, { open: 0.03 }); { const y0 = K.P[D.seam[0][0] * 3 + 1] / U[1] - 0.30, A = about(now(rig), 0, y0, 0.12), o = first(A, [0, y0 - 0.012, 3], [0, y0 - 0.012, 0]); check(o === "inside" || o === "teeth", `${tag} open mouth: ${o} is seen in it`); }
  pose(rig, { open: 0.02, mouth: "snarl" }); check(rig.mouthIn.teethUp.visible, `${tag} a snarl bares the teeth`);
  // the grades
  pose(rig, {}); const tri = (m) => m.geometry.index.count / 3, f = rig.face, geo = [rig.head, f.brow, f.lashes, f.eyeL].map((m) => m.geometry), near = tri(rig.head) + tri(f.brow) + tri(f.lashes) + 2 * tri(f.eyeL);
  H.faceMid(rig, true); const mid = tri(rig.head) + tri(rig.faceNodes.farEyes); check(R.near && !rig.faceNodes.near.visible && rig.faceNodes.far.visible && mid < near * 0.42, `${tag} middle: a face on ${mid} triangles (near ${near})`);
  H.faceLod(rig, false); check(!rig.faceNodes.near.visible && !rig.faceNodes.far.visible && tri(rig.head) < mid, `${tag} far: a head alone, ${tri(rig.head)} triangles`);
  H.faceLod(rig, true); H.faceMid(rig, false); check([rig.head, f.brow, f.lashes, f.eyeL].every((m, i) => m.geometry === geo[i]) && rig.faceNodes.near.visible && !rig.faceNodes.far.visible, `${tag} near again, part for part`);
  // whose face (real millimetres)
  if (form === "man" || form === "woman") { const mouth = 2 * half * mm, L = D.lids[0], slit = Math.hypot(K.P[L[0] * 3] - K.P[L[L.length - 1] * 3], K.P[L[0] * 3 + 1] - K.P[L[L.length - 1] * 3 + 1]) * mm; check(mouth > 42 && mouth < 66, `${tag} a mouth ${mouth.toFixed(1)} mm wide`); check(slit > 24 && slit < 40, `${tag} an eye ${slit.toFixed(1)} mm from corner to corner`); }
}
// how far apart the heritages are: the wings of the nose and the fullness of the lips of the mean faces, in millimetres
{
  // the outer wall of the nostril, found on the mean head (the same point on every head; its number is the mesh's and changes with the build)
  const face = (her, form) => FC.solve(FC.idOf({ form, heritage: her, seed: 61 })).P, M = face("white", "m"); let WING = 0; for (let v = 0, d = 1e9; v < M.length / 3; v++) { const e = Math.hypot(M[v * 3] - 16.6, M[v * 3 + 1] - 82.7, M[v * 3 + 2] - 107.9); if (e < d) { d = e; WING = v; } }
  const of = (her, form) => 2 * face(her, form)[WING * 3];                                                             // (the head's own millimetres)
  const W = Object.fromEntries(["black", "white", "eastasian", "islander"].map((h) => [h, of(h, "m")])); console.log("nose, mm: " + Object.entries(W).map(([k, v]) => k + " " + v.toFixed(1)).join(", "));
  check(W.black > W.white + 6 && W.islander > W.white + 4 && W.white > 32 && W.black < 50, "x the heritages' noses are as far apart as they were measured");
}
// another man in the same body
{
  const rig = H.build({ torso: 0x445566, arms: 0x445566, legs: 0x223344, shoes: 0x1a1a1a, skin: 0xe8c4b4, hair: 0x8f7350, heritage: "white" }); H.faceLod(rig, true); const id = rig.faceRest.id, g = rig.head.geometry;
  CBZ.charSetSkin(rig, 0x4e362a); check(H.faceAs(rig, { skin: 0x4e362a, hair: 0x121315, heritage: "black" }) && rig.faceRest.id !== id && rig.head.geometry !== g && FC.HER[FC.partsOf(rig.faceRest.id).her] === "black", "x another skin, another man's face");
  pose(rig, {}); const K = rig.faceRest.K, e = [K.eye[0] / K.U[0], (K.eye[1] + K.off[2]) / K.U[1] - 0.30, K.eye[2] / K.U[2]]; check(first(now(rig), [e[0], e[1], 3], e) === "eye", "x ..and his eyes are where his lids are");
}
// systems/facial.js drives a face
{
  let tick = null; CBZ.onAlways = (o, fn) => { tick = fn; }; CBZ.now = 0; vm.runInContext(read("src/systems/facial.js"), ctx, { filename: "facial.js" });
  check(typeof tick === "function" && typeof CBZ.faceRegister === "function", "x facial.js registers its tick and CBZ.faceRegister");
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, 0.1, 500); cam.position.set(0, 1.6, 3); scene.add(cam); CBZ.camera = cam; CBZ.scene = scene;
  const screen = { domElement: { width: 1280, height: 720 } }, rig = H.build({ torso: 0x445566, arms: 0x445566, legs: 0x223344, shoes: 0x1a1a1a, skin: 0xc08a5a, hair: 0x221a14 }); scene.add(rig.group);      // (the grade is chosen by the camera that draws, as it draws)
  const a = { char: rig, group: rig.group, pos: rig.group.position }; CBZ.npcs = [a]; CBZ.player = { pos: new T.Vector3(0, 0, 3) }; const R = rig.faceRest;
  const step = (secs, fn) => { for (let t = 0; t < secs; t += 1 / 60) { CBZ.now += 1000 / 60; scene.updateMatrixWorld(true); tick(1 / 60); scene.onBeforeRender(screen, scene, cam, null); if (fn) fn(); } };
  let blinks = 0, was = false, most = 0; step(12, () => { const shut = infl(rig, "shut") > 0.6; if (shut && !was) blinks++; was = shut; most = Math.max(most, infl(rig, "jaw")); });
  check(blinks >= 2 && blinks <= 8, `x idle: he blinks at a human rate (${blinks} in 12 s)`); check(most < 0.05, "x idle: his mouth stays shut");
  const yaw = () => { const m = rig.face.eyeL.matrix.elements, U = R.K.U; return Math.atan2(m[8] * U[0], m[10] * U[2]); }; let far = 0;
  CBZ.player.pos.set(2.2, 0, 2.5); cam.position.set(2.2, 1.6, 2.5); step(1.5, () => { far = Math.max(far, yaw()); }); check(far > 0.1 || rig.neck.rotation.y > 0.1, `x he looks where the player goes (eyes ${far.toFixed(2)}, neck ${rig.neck.rotation.y.toFixed(2)})`);
  rig._say = { t0: CBZ.now, text: "Hey man, what are you looking at?", rate: 14, loud: false }; let opens = 0, closes = 0, open = false, wide = 0;
  step(2.2, () => { const j = infl(rig, "jaw"), o = j > 0.08; wide = Math.max(wide, j); if (o && !open) opens++; if (!o && open) closes++; open = o; }); check(opens >= 3 && closes >= 2 && wide > 0.12, `x his mouth moves with the words (${opens} opens, ${closes} closes, ${wide.toFixed(2)} wide)`);
  step(1.5); check(infl(rig, "jaw") < 0.02 && !rig.mouthIn.teethLow.visible, "x and shuts when it is said");
  a.aiState = "fight"; step(1); check(infl(rig, "browA") > 0.6 && infl(rig, "squint") > 0.1, `x fighting: brows down, eyes narrow (${infl(rig, "browA").toFixed(2)}, ${infl(rig, "squint").toFixed(2)})`);
  a.aiState = "flee"; step(1); check(infl(rig, "browF") > 0.6 && infl(rig, "fear") > 0.3, `x afraid: brows up, lips drawn (${infl(rig, "browF").toFixed(2)}, ${infl(rig, "fear").toFixed(2)})`);
  a.aiState = null; const ends = [];      // (how a dead man's eyes stay is dice: shut, half open, staring. What they never do is blink)
  for (let n = 0; n < 16; n++) { a.dead = true; step(3); const was = infl(rig, "shut"); step(0.6); ends.push([was, infl(rig, "shut")]); a.dead = false; step(0.4); }
  check(ends.every((e) => Math.abs(e[0] - e[1]) < 0.02), `x dead: his eyes stay as they are (${ends.map((e) => (e[1] - e[0]).toFixed(2)).join(" ")})`); check(ends.some((e) => e[0] > 0.9) && ends.some((e) => e[0] < 0.75), `x dead: some with their eyes shut, some not (${ends.filter((e) => e[0] > 0.9).length} of 16)`);
  cam.position.set(0, 1.6, 40); step(0.5); check(!R.near && !rig.faceNodes.near.visible, "x forty metres off: the far head"); cam.position.set(0, 1.6, 4); step(0.5); check(R.near && rig.faceNodes.near.visible, "x close again: his own");
}
for (const [k, n] of said) if (n > 1) console.log(`  (${n}x) ${k}`);
console.log(`${fails ? "FAIL" : "PASS"}  ${checks - fails}/${checks} face checks over ${bodies} faces`); process.exit(fails ? 1 : 0);

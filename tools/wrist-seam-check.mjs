#!/usr/bin/env node
/* tools/wrist-seam-check.mjs: WHERE THE HAND MEETS THE ARM.

   Owner: "where hands meet with arms and where shoes meet with legs ... it's
   like a little kid drew everything and you're redrawing it."

   Measured on what is drawn: the hand's, the forearm's and the cuff's own
   triangles. A ring of 24 rays walks from the heel of the hand, round the bend
   of the wrist and up the forearm, a millimetre at a time (hand metres), each
   ray coming in from outside. What it meets first must be

     CLOSED   skin or cloth facing out: never the inside of a tube, never nothing
     NO STEP  a surface that goes on where the last millimetre left it. Bare skin
              that jumps is a ring round the wrist; a sleeve may have its hem
     ONE SKIN the same colour as a millimetre before (the shader's own
              arithmetic, CBZ.bodyDetailJS), and no edge in the light on it

   BODIES: man, woman, child, old man; bare arm and sleeve; both hands; every pose at
   rest; and a hand that holds something, turned and cocked every way a wrist
   goes (CBZ.human.wristLimit), the forearm turned after it (CBZ.charWristTwist).
   FIRST PERSON: the game's own viewmodel (tools/lib/viewmodel-node.mjs): a man
   and a woman, bare and sleeved, with every gun at the hip, at its sights and
   through its reload, empty hands and fists; then one arm through every bend.

     node tools/wrist-seam-check.mjs [--verbose]     exit 0 = ok */
import { loadViewmodel, GUNS } from "./lib/viewmodel-node.mjs";

const verbose = process.argv.includes("--verbose"), DEG = 180 / Math.PI;
const V = loadViewmodel(new URL("../", import.meta.url)), { T, CBZ, H, F } = V, DET = CBZ.bodyDetailJS;
let fails = 0, checks = 0;
const said = new Map();
function check(ok, group, msg) {
  checks++;
  if (ok) return;
  fails++;
  const n = (said.get(group) || 0) + 1; said.set(group, n);
  if (n <= 4) console.log("  FAIL " + group + ": " + msg);
}

const RAYS = 24, FROM = -0.008, TO = 0.050, STEP = 0.001, OUT = 0.050;
const v = new T.Vector3(), n = new T.Vector3(), nm = new T.Matrix3(), q = new T.Quaternion(), q0 = new T.Quaternion();
// the triangles within reach of the wrist: { p: corners, n: corner normals, o: corner places in the mesh, fx, mat }
function near(roots, at, reach) {
  const tris = [];
  for (const root of roots) root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, X = g.attributes.bodyFx, I = g.index, m = o.matrixWorld, mat = Array.isArray(o.material) ? o.material[0] : o.material, e = m.elements;
    const sc = [0, 4, 8].map((k) => Math.hypot(e[k], e[k + 1], e[k + 2])), W = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); W[3 * i] = v.x; W[3 * i + 1] = v.y; W[3 * i + 2] = v.z; }
    nm.getNormalMatrix(m);
    const count = I ? I.count : P.count;
    for (let t = 0; t < count; t += 3) {
      const id = [0, 1, 2].map((j) => (I ? I.getX(t + j) : t + j));
      if (!id.some((i) => (W[3 * i] - at.x) ** 2 + (W[3 * i + 1] - at.y) ** 2 + (W[3 * i + 2] - at.z) ** 2 < reach * reach)) continue;
      const p = id.map((i) => [W[3 * i], W[3 * i + 1], W[3 * i + 2]]);
      tris.push({ p, e1: p[1].map((c, k) => c - p[0][k]), e2: p[2].map((c, k) => c - p[0][k]), two: mat.side === T.DoubleSide, mat, mesh: o,
        n: id.map((i) => { n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); return [n.x, n.y, n.z]; }),
        o: id.map((i) => [P.getX(i) * sc[0], P.getY(i) * sc[1], P.getZ(i) * sc[2]]),
        fx: X ? id.map((i) => [X.getX(i), X.getY(i), X.getZ(i), X.getW(i)]) : null });
    }
  });
  return tris;
}
// the first thing a ray meets that faces it, and whether it passed the back of anything on its way
function look(tris, ox, oy, oz, dx, dy, dz, far) {
  let best = far, hit = null, back = far;
  for (const t of tris) {
    const a = t.e1, b = t.e2, hx = dy * b[2] - dz * b[1], hy = dz * b[0] - dx * b[2], hz = dx * b[1] - dy * b[0], det = a[0] * hx + a[1] * hy + a[2] * hz;
    if (det > -1e-14 && det < 1e-14) continue;
    const f = 1 / det, sx = ox - t.p[0][0], sy = oy - t.p[0][1], sz = oz - t.p[0][2], u = f * (sx * hx + sy * hy + sz * hz);
    if (u < -1e-6 || u > 1 + 1e-6) continue;
    const qx = sy * a[2] - sz * a[1], qy = sz * a[0] - sx * a[2], qz = sx * a[1] - sy * a[0], w = f * (dx * qx + dy * qy + dz * qz);
    if (w < -1e-6 || u + w > 1 + 1e-6) continue;
    const d = f * (b[0] * qx + b[1] * qy + b[2] * qz);
    if (d < 0) continue;
    if (det > 0 || t.two) { if (d < best) { best = d; hit = { t, u, w }; } } else if (d < back) back = d;
  }
  return { d: best, hit, hollow: back < best - 1e-5 };
}
const mix = (L, h) => L[0].map((c, k) => c * (1 - h.u - h.w) + L[1][k] * h.u + L[2][k] * h.w);
function skinAt(h) {
  const N = mix(h.t.n, h), l = Math.hypot(...N) || 1, NN = N.map((c) => c / l), c = h.t.mat.color;
  const col = [c.r, c.g, c.b];
  return { N: NN, col: h.t.fx && DET ? DET({ col, fx: mix(h.t.fx, h), O: mix(h.t.o, h), N: NN, V: NN, toCam: NN }).col : col };
}
const RINGS = Math.round((TO - FROM) / STEP) + 1;
/* walk(roots, wrist, up the forearm, out along the hand, a side, one hand metre here)
   -> { hollow, thin, step, at (mm from the crease), hue, light } */
function walk(roots, W, fore, hand, u) {
  const tris = near(roots, W, 0.085 * u), res = { hollow: 0, step: 0, stepAt: 0, hue: 0, hueAt: 0, light: 0, lightAt: 0, thin: Infinity, where: "" };
  const back = hand.clone().negate(), X = new T.Vector3(Math.abs(fore.x) < 0.8 ? 1 : 0, Math.abs(fore.x) < 0.8 ? 0 : 1, 0), Y = new T.Vector3();
  X.addScaledVector(fore, -X.dot(fore)).normalize(); Y.crossVectors(fore, X);
  q0.setFromUnitVectors(fore, back);
  const C = [], Q = [];
  for (let i = 0; i < RINGS; i++) {
    const t = FROM + i * STEP, s = Math.max(0, Math.min(1, (0.012 - t) / 0.024));
    Q.push(new T.Quaternion().slerp(q0, s * s * (3 - 2 * s)));
    C.push(new T.Vector3());
  }
  const zero = Math.round(-FROM / STEP), a = new T.Vector3();
  C[zero].copy(W);
  for (let i = zero + 1; i < RINGS; i++) C[i].copy(C[i - 1]).addScaledVector(a.copy(fore).applyQuaternion(Q[i]), STEP * u);
  for (let i = zero - 1; i >= 0; i--) C[i].copy(C[i + 1]).addScaledVector(a.copy(fore).applyQuaternion(Q[i]), -STEP * u);
  const d = new T.Vector3(), was = new Array(RAYS).fill(null), far = OUT * u, inside = hand.clone().add(fore), cocked = inside.length() > 0.2;
  inside.normalize();
  const place = (i, k) => `${Math.round((FROM + i * STEP) * 1000)} mm @${(k / RAYS * 360).toFixed(0)}`;
  for (let i = 0; i < RINGS; i++) {
    // (the ring's rays lie in one plane: only what crosses it can be met)
    a.copy(fore).applyQuaternion(Q[i]);
    const c = C[i], e = a.dot(c), cross = tris.filter((t) => { let lo = 0, hi = 0; for (const p of t.p) if (a.x * p[0] + a.y * p[1] + a.z * p[2] < e) lo = 1; else hi = 1; return lo && hi; });
    for (let k = 0; k < RAYS; k++) {
      d.set(0, 0, 0).addScaledVector(X, Math.cos(k / RAYS * 2 * Math.PI)).addScaledVector(Y, Math.sin(k / RAYS * 2 * Math.PI)).applyQuaternion(Q[i]);
      const cast = (f) => look(cross, c.x + d.x * far + a.x * f, c.y + d.y * far + a.y * f, c.z + d.z * far + a.z * f, -d.x, -d.y, -d.z, far);
      let r = cast(0);
      if (!r.hit || r.hollow) { const again = cast(0.0002 * u); if (again.hit && !again.hollow) r = again; }                // (a ray along the very edge of two triangles can pass between them)
      // (at a sharp bend a ray may set out from inside the palm: nobody looks from there)
      if (r.hollow && look(cross, c.x + d.x * far, c.y + d.y * far, c.z + d.z * far, d.x, d.y, d.z, far * 2).hollow) { was[k] = null; continue; }
      if (!r.hit || r.hollow) { res.hollow++; res.where = res.where || place(i, k) + (r.hit ? " (the inside of something)" : ""); was[k] = null; continue; }
      const R = (far - r.d) / u, s = skinAt(r.hit), w = was[k]; res.thin = Math.min(res.thin, R);
      if (w && !(cocked && d.dot(inside) > -0.2)) {             // (on the inside of a bend the hand folds onto the arm)
        const st = Math.abs(R - w.R), hue = Math.max(...s.col.map((x, j) => Math.abs(x - w.col[j]) / Math.max(0.05, (x + w.col[j]) / 2))), li = Math.acos(Math.min(1, s.N[0] * w.N[0] + s.N[1] * w.N[1] + s.N[2] * w.N[2])) * DEG;
        if (st > res.step) { res.step = st; res.stepAt = place(i, k); }
        if (hue > res.hue) { res.hue = hue; res.hueAt = place(i, k); }
        if (li > res.light) { res.light = li; res.lightAt = place(i, k); }
      }
      was[k] = { col: s.col, N: s.N, R };
    }
  }
  return res;
}
const table = new Map();
function note(key, r) {
  const m = table.get(key) || { n: 0, hollow: 0, step: 0, hue: 0, light: 0, thin: Infinity };
  m.n++; m.hollow = Math.max(m.hollow, r.hollow); m.step = Math.max(m.step, r.step); m.hue = Math.max(m.hue, r.hue); m.light = Math.max(m.light, r.light); m.thin = Math.min(m.thin, r.thin); table.set(key, m);
}
// what a wrist may show: at rest, and cocked (where the skin folds); a sleeve ends in a hem, of another colour
const MAY = { bare: { step: 0.0012, hue: 0.07, light: 16 }, bent: { step: 0.0030, hue: 0.10, light: 55 }, sleeve: { step: 0.014 } };
const ALL = [];
function judge(key, tag, r, lim) {
  note(key, r); if (verbose) ALL.push([key, tag, r]);
  check(r.hollow === 0, key, `${tag}: closed all round (${r.hollow} rays see in, ${r.where})`);
  check(r.thin > 0.012, key, `${tag}: a wrist's width everywhere (${(r.thin * 1000).toFixed(1)} mm from its middle)`);
  check(r.step <= lim.step, key, `${tag}: no step (${(r.step * 1000).toFixed(1)} mm at ${r.stepAt})`);
  if (lim.hue) check(r.hue <= lim.hue, key, `${tag}: one colour (${(r.hue * 100).toFixed(1)}% at ${r.hueAt})`);
  if (lim.light) check(r.light <= lim.light, key, `${tag}: no edge in the light (${r.light.toFixed(0)} deg at ${r.lightAt})`);
}

// ------------------------------------------------------------ bodies
const SKIN = 0xc99b80, BODIES = [["man", {}], ["woman", { build: "f" }], ["child", { age: 7 }], ["old man", { age: 74 }]];
const POSES = Object.keys(H.POSES).filter((p) => !/^g:/.test(p));
const UP = new T.Vector3(), OFF = new T.Vector3(), AT = new T.Vector3(), Yax = new T.Vector3(0, 1, 0), ax = new T.Vector3(), qa = new T.Quaternion(), qb = new T.Quaternion(), ql = new T.Quaternion();
function bodySeam(rig, k) {
  const part = rig.parts[k], low = part.userData.low, hand = part.userData.cap;
  rig.group.updateMatrixWorld(true);
  UP.set(0, 1, 0).transformDirection(low.matrixWorld); OFF.set(0, 0, -1).transformDirection(hand.matrixWorld); hand.getWorldPosition(AT);
  return walk([low], AT, UP, OFF, hand.matrixWorld.getMaxScaleOnAxis());
}
for (const [who, c] of BODIES) for (const sleeve of [false, true]) {
  const rig = V.body(Object.assign({ skin: SKIN }, c, sleeve ? {} : { arms: SKIN, shortSleeve: true })), kind = sleeve ? "sleeve" : "bare";
  const watch = CBZ.wristwatch._test.recOf(rig); if (watch && watch.inst) watch.inst.visible = false;            // (the wrist under it is what this looks at)
  for (const lod of [0, 1]) {
    rig.setHandLod ? rig.setHandLod(lod) : 0;
    for (const k of ["la", "ra"]) {
      const s = k === "la" ? "l" : "r", hand = rig.parts[k].userData.cap;
      for (const pose of lod ? POSES : ["relaxed", "open", "fist"]) {
        rig.setHandPose(s, pose);
        judge(`body, ${kind}, at rest`, `${who} ${k} lod ${lod} ${pose}`, bodySeam(rig, k), MAY[kind]);
      }
      if (lod || who === "man") {
        const pose = "relaxed"; rig.setHandPose(s, pose);
        const rest = hand.quaternion.clone();
        for (const roll of [-50, 0, 50]) for (const bend of [20, 40]) for (let a = 0; a < 8; a++) {
          ax.set(Math.cos(a * Math.PI / 4), 0, Math.sin(a * Math.PI / 4));
          ql.copy(rest).premultiply(qa.setFromAxisAngle(Yax, roll / DEG)).premultiply(qb.setFromAxisAngle(ax, bend / DEG));
          if (CBZ.human.wristLimit(ql, qa)) continue;
          hand.quaternion.copy(ql); CBZ.charWristTwist(rig, s);
          const r = bodySeam(rig, k);
          judge(`body, ${kind}, cocked ${bend}`, `${who} ${k} lod ${lod} ${pose} roll ${roll} way ${a * 45}`, r, sleeve ? MAY.sleeve : MAY.bent);
        }
        hand.quaternion.copy(rest); rig.parts[k].userData.lower.rotation.y = 0;
      }
      rig.setHandPose(s, "relaxed");
    }
  }
}
// ------------------------------------------------------------ first person
const FORE = new T.Vector3(), lens = (o) => { let r = o; while (r.parent) r = r.parent; r.updateMatrixWorld(true); };
function lensSeam(side, hand) {
  const arm = side === "l" ? F.armL : F.armR, a = V.arm(side), u = V.model && V.model.userData;
  hand = hand || (side === "r" ? u.fpFire : [u.fpSupport, u.fpReloadHand].find((h) => h && h.visible));
  if (!a || !hand) return null;
  lens(F.camera);
  FORE.subVectors(a.E, a.W).normalize(); OFF.set(0, 0, -1).transformDirection(hand.matrixWorld); hand.getWorldPosition(AT);
  return walk([hand, arm], AT, FORE, OFF, a.k);
}
for (const [who, c] of BODIES.slice(0, 2)) for (const sleeve of [false, true]) {
  const rig = V.body(Object.assign({ skin: SKIN }, c, sleeve ? {} : { arms: SKIN, shortSleeve: true })), kind = sleeve ? "sleeve" : "bare";
  const watch = CBZ.wristwatch._test.recOf(rig); if (watch && watch.inst) watch.inst.visible = false;
  for (const id of GUNS.filter((g) => CBZ.weaponById(g))) {
    V.take(id);
    for (const at of ["hip", "sights", 0.2, 0.45, 0.7]) {
      V.pose(at);
      for (const s of ["r", "l"]) { const a = V.arm(s), r = a && V.inLens(a.W, V.fov(at)) && lensSeam(s); if (r) judge(`first person, ${kind}, armed`, `${who} ${id} ${at} ${s}`, r, sleeve ? MAY.sleeve : MAY.bent); }
    }
  }
  // one arm through every bend the solver allows, at both sizes a hand is drawn
  V.pose("hip");
  const We = new T.Vector3(), Ee = new T.Vector3(), Se = new T.Vector3(), hq = new T.Quaternion(), dq = new T.Quaternion(), L = F.WRIST_LIM;
  for (const s of ["r", "l"]) for (const k of [1, 1.9]) for (const ext of [-L.flex, -0.5, 0, 0.5, L.ext]) for (const dev of [-0.35, 0, 0.6]) {
    const sd = s === "l" ? -1 : 1, arm = s === "l" ? F.armL : F.armR, hand = s === "l" ? F.handL : F.handR;
    We.set(sd * 0.16, -0.10, -0.40); Ee.set(sd * 0.24, -0.32, -0.16); Se.set(sd * 0.22, -0.30, 0.18);
    FORE.subVectors(We, Ee).normalize();
    H.orientAlong(sd, FORE, 0.3, 0, hq);
    hq.multiply(dq.setFromAxisAngle(ax.set(1, 0, 0), ext)).multiply(dq.setFromAxisAngle(ax.set(0, 1, 0), sd * dev));
    if (F.wristOf(sd, We, Ee, hq, null, L).viol > 0.02) continue;
    F.vm.add(hand); hand.position.copy(We); hand.quaternion.copy(hq); hand.scale.setScalar(k); arm.visible = hand.visible = true;
    F.vm.position.set(0, 0, 0); F.vm.quaternion.identity();
    H.wearBody(hand); H.poseArm(arm, We, Ee, Se, hq, k);
    judge(`first person, ${kind}, every bend`, `${who} ${s} hand ${k} ext ${(ext * DEG).toFixed(0)} dev ${(dev * DEG).toFixed(0)}`, lensSeam(s, hand), sleeve ? MAY.sleeve : MAY.bent);
  }
}
for (const [k, m] of table) console.log(`${k.padEnd(26)} ${String(m.n).padStart(5)} wrists  hollow ${m.hollow}  step ${(m.step * 1000).toFixed(1)} mm  colour ${(m.hue * 100).toFixed(1)}%  light ${m.light.toFixed(0)} deg  thinnest ${(m.thin * 1000).toFixed(0)} mm`);
if (verbose) for (const k of table.keys()) for (const m of ["step", "hue", "light"]) console.log(`  ${k}, worst ${m}: ` + ALL.filter((a) => a[0] === k).sort((a, b) => b[2][m] - a[2][m]).filter((a, i) => i % 6 === 0).slice(0, 7).map((a) => `${a[1]} ${m === "step" ? (a[2].step * 1000).toFixed(1) : m === "hue" ? (a[2].hue * 100).toFixed(0) + "%" : a[2].light.toFixed(0)} (${a[2][m + "At"]})`).join("; "));
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);

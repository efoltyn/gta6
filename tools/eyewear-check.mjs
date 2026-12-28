#!/usr/bin/env node
/* tools/eyewear-check.mjs — GLASSES SIT ON THE HEAD THEY ARE WORN ON.

   The real faces.js, character.js and entities/eyewear.js in plain node.
   Every cut of glasses on a man's, a woman's and a child's mean face and on
   faces of their own, measured in millimetres between the triangles of the
   pair and the triangles of that very head:
     1. nothing of it is in the skin, the nose or the ear (a point is inside
        the head if a ray out of it crosses its surface an odd number of
        times), and nothing of it is in the ball of the eye;
     2. the lashes are free behind the glass, and the eye looks through it;
     3. the nose carries it: a pad lies on its side, a bridge on its ridge;
     4. the arms lie on the root of the ear and on the bone, and go down
        behind the ear; along the temple they stay near it;
     5. goggles: the foam touches the face, the strap is on the head;
     6. what a crowd wears is clear of everybody's head, and small;
     7. two draws near, one solid shape far.
   And a real rig: his own pair near, the crowd's when he has the crowd's head
   on, and back; the shop's names; the model on the shelf.
     node tools/eyewear-check.mjs [--only=aviator,wrap] [--verbose]     exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url), arg = (k) => (process.argv.find((a) => a.startsWith("--" + k + "=")) || "").split("=")[1];
const ctx = vm.createContext({ console, Math, performance, Date });
ctx.window = ctx; ctx.self = ctx;
ctx.CBZ = { CONFIG: {}, onAlways() {}, onUpdate() {}, on() {} };
for (const f of ["src/vendor/three.r187.js", "src/world/materials.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js", "src/entities/headwear.js", "src/entities/eyewear.js"]) vm.runInContext(readFileSync(new URL(f, ROOT), "utf8"), ctx, { filename: f });
const { CBZ, THREE } = ctx, EW = CBZ.eyewear, FC = CBZ.faces, verbose = process.argv.includes("--verbose");
let fails = 0, checks = 0; const worst = {};
const check = (ok, msg) => { checks++; if (!ok) { fails++; console.log("  FAIL " + msg); } };
const note = (k, v, tag, high) => { const w = worst[k]; if (!w || (high ? v > w[0] : v < w[0])) worst[k] = [v, tag]; };

/* the right half of one near head, its triangles sorted into a map seen from the side (rays out along x) and one from the front (along z) */
const L = FC.layout(0), HALF = L.half, TRI = L.tri.length / 2, heads = new Map();
function headOf(id) {
  if (heads.has(id)) return heads.get(id);
  const K = FC.solve(id), P = K.P, side = new Map(), front = new Map();
  const put = (M, u, v, t) => { const k = u * 4096 + v; let a = M.get(k); if (!a) M.set(k, a = []); a.push(t); };
  for (let t = 0; t < TRI; t += 3) {
    const v = [0, 1, 2].map((j) => HALF[L.tri[t + j]] * 3), q = v.map((o) => [P[o], P[o + 1], P[o + 2]]);
    const lo = (j) => Math.floor(Math.min(q[0][j], q[1][j], q[2][j]) / 4), hi = (j) => Math.floor(Math.max(q[0][j], q[1][j], q[2][j]) / 4);
    for (let y = lo(1); y <= hi(1); y++) { for (let z = lo(2); z <= hi(2); z++) put(side, y + 512, z + 512, q); for (let x = lo(0); x <= hi(0); x++) put(front, y + 512, x + 512, q); }
  }
  // the crossings of a ray from p out along axis a (0: x, 2: z), nearest first
  const cross = (p, a) => {
    const M = a ? front : side, b = a ? 0 : 2, list = M.get((Math.floor(p[1] / 4) + 512) * 4096 + Math.floor(p[b] / 4) + 512), out = []; if (!list) return out;
    const y = p[1] + 1.7e-4, w = p[b] + 2.3e-4;
    for (const q of list) {
      const [A, B, C] = q, d = (B[1] - C[1]) * (A[b] - C[b]) + (C[b] - B[b]) * (A[1] - C[1]); if (Math.abs(d) < 1e-12) continue;
      const s = ((B[1] - C[1]) * (w - C[b]) + (C[b] - B[b]) * (y - C[1])) / d, t = ((C[1] - A[1]) * (w - C[b]) + (A[b] - C[b]) * (y - C[1])) / d, r = 1 - s - t; if (s < 0 || t < 0 || r < 0) continue;
      const h = s * A[a] + t * B[a] + r * C[a]; if (h > p[a]) out.push(h - p[a]);
    }
    return out.sort((m, n) => m - n);
  };
  const H = { id, K, cross };
  heads.set(id, H); return H;
}
// how deep a point of the right side is in the skin, mm (0: outside): the front is asked along z, the side along x
function depth(H, p) {
  if (p[0] < 0) return 0;
  const c = H.cross(p, p[2] > 45 ? 2 : 0); if (!(c.length & 1)) return 0;
  const d = H.cross(p, p[2] > 45 ? 0 : 2); return Math.min(c[0], d.length & 1 ? d[0] : c[0]);
}

const HERS = ["white", "black", "eastasian", "latino", "southasian", "mideast"], PEOPLE = [];
for (const f of ["m", "f", "c"]) PEOPLE.push([f + " mean", f, CBZ.charHeadSurface(f).nose]);
for (const f of ["m", "f"]) for (let i = 0; i < 6; i++) PEOPLE.push([f + " own " + i, f, FC.idOf({ form: f, heritage: HERS[(i + (f === "f" ? 1 : 0)) % HERS.length], seed: 9 + i * 9, weight: [0, 2, -1, 1, 0, 2][i], years: [0, 1, 2, 0, 1, 3][i] })]);
PEOPLE.push(["c own", "c", FC.idOf({ form: "c", heritage: "black", seed: 7, weight: 1, years: 0 })]);

const only = arg("only") && arg("only").split(","), shapes = {};
for (const s in EW.STYLES) { const k = EW.STYLES[s].shape; if (!shapes[k] && (!only || only.includes(s) || only.includes(k))) shapes[k] = s; }
for (const shape in shapes) {
  const style = shapes[shape], SH = EW.SHAPES[shape];
  for (const [who, form, id] of PEOPLE) {
    const tag = shape + " on " + who, H = headOf(id), U = H.K.U, E = H.K.eye, g = EW.geometry(style, id), F = EW.fit(style, id), P = g.attributes.position, X = g.attributes.ewFx, I = g.index.array, n = P.count;
    const p = []; let finite = true; for (let i = 0; i < n; i++) { const q = [P.getX(i) * U[0], P.getY(i) * U[1], P.getZ(i) * U[2]]; if (!q.every(Number.isFinite)) finite = false; p.push(q); }
    check(finite && I.every((i) => i < n), tag + ": finite"); if (!finite) continue;
    check(g.groups.length === 2 && I.length / 3 < 7400, tag + ": two draws, " + I.length / 3 + " triangles");
    // 1. nothing in him. (the shade is a film ON him: not counted)
    let deep = 0, at = null, ball = 0; const glass = g.groups[1];
    for (let t = 0; t < I.length; t += 3) {
      if (t >= glass.start && X.getX(I[t]) > 0.5) continue; const q = [p[I[t]], p[I[t + 1]], p[I[t + 2]]], m = [0, 1, 2].map((j) => (q[0][j] + q[1][j] + q[2][j]) / 3);
      for (const s of [q[0], m]) { if (s[0] < 0) continue; const d = depth(H, s); if (d > deep) { deep = d; at = s; } if (Math.hypot(s[0] - E[0], s[1] - E[1], s[2] - E[2]) < E[3] + 1.5) ball++; }
    }
    // (goggles' foam, 20 mm of it, is pressed 2 mm onto him)
    check(deep <= (SH.goggle ? 2 : 0.35), tag + ": " + deep.toFixed(1) + " mm in the skin at " + (at || []).map((v) => v.toFixed(0))); if (!SH.goggle) note("in the skin", deep, tag, true);
    check(!ball, tag + ": in the eye");
    // 2. the lashes, and the pupil through the glass
    const lens = []; for (let t = glass.start; t < glass.start + glass.count; t += 3) if (X.getX(I[t]) < 0.5) { const q = [p[I[t]], p[I[t + 1]], p[I[t + 2]]]; if (q[0][0] + q[1][0] + q[2][0] > 0) lens.push(q); }
    const glassAt = (x, y) => { let z = -1; for (const [a, b, c] of lens) { const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-9) continue; const s = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, t = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d; if (s >= -1e-4 && t >= -1e-4 && s + t <= 1.0001) { const h = s * a[2] + t * b[2] + (1 - s - t) * c[2]; if (z < 0 || h < z) z = h; } } return z; };
    let lash = 99; const ls = FC.lashes(id).attributes.position; for (let i = 0; i < ls.count; i++) if (ls.getX(i) > 0) { const z = glassAt(ls.getX(i) * U[0], (ls.getY(i) + 0.30) * U[1]); if (z > 0) lash = Math.min(lash, z - ls.getZ(i) * U[2]); }
    check(lash > 1.0, tag + ": the lashes are " + lash.toFixed(1) + " mm behind the glass"); note("lashes behind the glass", lash, tag);
    const far = glassAt(E[0], E[1]) - E[2] - E[3]; check(glassAt(E[0], E[1]) > 0, tag + ": the eye looks past the glass");
    check(far < (SH.goggle ? 38 : 21), tag + ": the glass is " + far.toFixed(0) + " mm before the eye"); if (!SH.goggle) note("glass before the eye", far, tag, true);
    if (SH.goggle) {
      // 5. foam on the face, strap on the head
      const S = CBZ.charHeadSurface(form); let off = 0, loose = 99;
      for (let k = 0; k < 12; k++) { const y = F.ly + 34 - k * 5.4; let best = 99; for (let i = 0; i < n; i++) { const q = p[i]; if (q[0] < 30 || q[0] > 73 || Math.abs(q[1] - y) > 6 || q[2] > F.zf(q[0], q[1]) - 6) continue; const c = F.F.z(q[0], q[1]); if (c > 30) best = Math.min(best, Math.abs(q[2] - c)); } if (best < 90) off = Math.max(off, best); }
      check(off < 1.5, tag + ": the foam stands " + off.toFixed(1) + " mm off him");
      for (let i = 0; i < n; i++) { const q = p[i]; if (q[2] < -40 && q[0] >= 0) loose = Math.min(loose, S.sdf(q[0] / U[0], q[1] / U[1], q[2] / U[2]) * 330); }
      check(loose > 0 && loose < 14, tag + ": the strap is " + loose.toFixed(1) + " mm off the back of his head");
      continue;
    }
    // 3. the nose carries it
    const frame = new Set(I.slice(0, glass.start)); let nose = 99; for (const i of frame) { const q = p[i]; if (q[0] < 0 || q[0] > 17 || q[1] > E[1] + 14 || q[1] < E[1] - 24 || q[2] < 60) continue; const z = F.F.z(q[0], q[1]); if (z > 0) nose = Math.min(nose, q[2] - z); }
    check(nose < 1.6, tag + ": hangs " + nose.toFixed(1) + " mm before the nose"); note("off the nose", nose, tag, true);
    // 4. the arms
    const arm = [...frame].map((i) => p[i]).filter((q) => q[0] > 50 && q[2] < 60), under = arm.filter((q) => q[2] > -12 && q[2] < 6); let rest = 99, bone = 0, wide = 0;
    for (const q of under) for (let y = q[1]; y > q[1] - 16; y -= 0.25) if (depth(H, [q[0], y, q[2]]) > 0) { rest = Math.min(rest, q[1] - y); break; }
    check(rest < 4.5, tag + ": the arm floats " + rest.toFixed(1) + " mm over the root of the ear"); note("over the ear's root", rest, tag, true);
    for (let z = -26; z <= 40; z += 6) { let b = 99; for (const q of arm) if (Math.abs(q[2] - z) < 4) b = Math.min(b, q[0] - F.F.x(q[1], q[2])); if (b < 90) { if (z < 6) bone = Math.max(bone, b); else wide = Math.max(wide, b); } }
    check(bone < 3, tag + ": the arm stands " + bone.toFixed(1) + " mm off the bone by the ear"); check(wide < 9, tag + ": the arm stands " + wide.toFixed(1) + " mm off the temple"); note("off the temple", wide, tag, true);
    const end = F.arm[F.arm.length - 1]; check(end[2] < -18 && end[1] < E[1] - 6, tag + ": the arm does not go down behind the ear");
    if (verbose) console.log(tag, "lean", F.lean, "deep", deep.toFixed(2), "lash", lash.toFixed(1), "far", far.toFixed(1), "nose", nose.toFixed(1), "root", rest.toFixed(1), "temple", wide.toFixed(1), "tris", I.length / 3);
  }
  // 6. the crowd's
  for (const form of ["m", "f", "c", "t"]) {
    const g = EW.geometry(style, form, true), P = g.attributes.position, C = g.attributes.color, U = FC.D.unit[form], tag = shape + " in a crowd, " + form;
    check(!g.groups.length && g.index.count / 3 <= 160, tag + ": one small shape, " + g.index.count / 3); check(C.itemSize === 3 && Array.prototype.every.call(C.array, (v) => v >= 0 && v <= 1), tag + ": plain colours");
    for (const [who, f, id] of PEOPLE) { if (f !== form) continue; const H = headOf(id); let deep = 0; for (let i = 0; i < P.count; i++) deep = Math.max(deep, depth(H, [P.getX(i) * U[0], P.getY(i) * U[1], P.getZ(i) * U[2]])); check(deep < 1.2, tag + ": " + deep.toFixed(1) + " mm in " + who); note("a crowd's in the skin", deep, tag, true); }
  }
}
/* 7. on a real rig */
{
  const ch = CBZ.makeCharacter({}), m = EW.make(ch, "aviator"); ch.neck.add(m);
  check(Math.abs(m.scale.x - ch.profile.headSize / 0.6) < 1e-6, "make(): scaled by the rig's head");
  const near = m.geometry; check(Array.isArray(m.material) && m.material.length === 2 && m.userData.pedInstSkip, "near: his own pair, frame and glass");
  CBZ.human.faceMid(ch, true); check(m.geometry === EW.geometry("aviator", ch.headForm || "m", true) && !Array.isArray(m.material) && !m.material.transparent && !m.userData.pedInstSkip, "with the crowd's head on: the crowd's pair, one solid draw");
  CBZ.human.faceMid(ch, false); check(m.geometry === near && Array.isArray(m.material), "and his own again");
  const two = CBZ.makeCharacter({}), n = EW.make(two, "alpine"); two.neck.add(n); const bare = n.geometry; CBZ.headwear.wear(two, "beanie", { owner: "outfit" });
  const back = (g) => { let z = 0; const P = g.attributes.position; for (let i = 0; i < P.count; i++) z = Math.min(z, P.getZ(i)); return z * 353; };
  check(n.geometry !== bare, "a hat under the strap: the strap is laid on it (" + back(bare).toFixed(0) + " -> " + back(n.geometry).toFixed(0) + " mm)");
  check(EW.styleFor("Aviators") === "aviator" && EW.styleFor("Sunglasses") === "wayfarer" && EW.styleFor("Diamond Grill") === null, "styleFor knows the shop's names");
  for (const low of [false, true]) { const d = EW.display("Aviators", low), b = new THREE.Box3().setFromObject(d, true); check(Math.abs(b.min.y) < 1e-5 && b.max.x - b.min.x > 0.13 && b.max.x - b.min.x < 0.19, "on the shelf: " + ((b.max.x - b.min.x) * 1000).toFixed(0) + " mm wide"); }
}
console.log("eyewear-check: " + (checks - fails) + "/" + checks + " passed (" + Object.keys(shapes).length + " cuts, " + PEOPLE.length + " heads)  " + (fails ? "FAIL" : "PASS"));
for (const k in worst) console.log("  " + k + ": at worst " + worst[k][0].toFixed(1) + " mm, " + worst[k][1]);
process.exit(fails ? 1 : 0);

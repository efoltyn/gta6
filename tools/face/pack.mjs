// The CC0 anatomy pack (assets/people) as a measuring block: heads by ancestry, sex and age, as points in head millimetres.
// Head millimetres: x across, y up from the chin (0) to the crown (243.6), z forward with the eye's centre at ZE. The game
// builds a head in a cube of 0.60 and draws it 0.74 as wide and 0.87 as deep as high (a small child's 0.80, 0.94): UNIT.
import { readFileSync } from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const M = JSON.parse(readFileSync(path.join(ROOT, "assets/people/pack.json"), "utf8")), RAW = readFileSync(path.join(ROOT, "assets/people/pack.bin")), BIN = RAW.buffer.slice(RAW.byteOffset, RAW.byteOffset + RAW.length);
const T = { f32: Float32Array, i16: Int16Array, u16: Uint16Array, u32: Uint32Array, i32: Int32Array, u8: Uint8Array, i8: Int8Array }, view = (d) => new T[d.t](BIN, d.o, d.n);
const NB = M.nBase, base = view(M.base.pos), K = M.shape.K, basis = view(M.shape.basis), bscale = view(M.shape.scale), coef = view(M.shape.coef), tix = {}; M.shape.targets.forEach((n, i) => { tix[n] = i; });
const map = view(M.body.map), index = view(M.body.index), sIdx = view(M.rig.skinIndex), sWt = view(M.rig.skinWeight);
const sparse = {}; for (const p of M.detail) for (const t of p) sparse[t.name] = { idx: view(t.idx), d: view(t.d), s: t.s }; for (const k in M.expr) { const t = M.expr[k]; sparse[k] = { idx: view(t.idx), d: view(t.d), s: t.s }; }
export const CROWN = 243.6, ZE = 81, UNIT = { m: [300.4, 406, 353.2], f: [300.4, 406, 353.2], t: [300.4, 406, 353.2], c: [324.8, 406, 381.6] };      // mm to a unit
const comps = (name, v) => { const o = []; for (const p of M.macro[name]) if (p.lowest < v && v < p.highest) { const t = (v - p.lowest) / (p.highest - p.lowest); if (p.low) o.push([p.low, 1 - t]); if (p.high) o.push([p.high, t]); } return o; };
// a whole body in metres
export function body(m, det) {
  const w = {}, add = (k, x) => { if (Math.abs(x) > 1e-5 && tix[k] != null) w[k] = (w[k] || 0) + x; }, cg = comps("gender", m.gender), ca = comps("age", m.age), cm = comps("muscle", m.muscle), cw = comps("weight", m.weight);
  for (const r in m.race) for (const [a, aw] of ca) for (const [g, gw] of cg) add("macrodetails/" + r + "-" + g + "-" + a, m.race[r] * gw * aw);
  for (const [g, gw] of cg) for (const [a, aw] of ca) for (const [mu, mw] of cm) for (const [x, xw] of cw) add("macrodetails/universal-" + g + "-" + a + "-" + mu + "-" + x, gw * aw * mw * xw);
  const P = Float64Array.from(base), cv = new Float64Array(K), n3 = NB * 3;
  for (const k in w) for (let j = 0; j < K; j++) cv[j] += w[k] * coef[tix[k] * K + j];
  for (let j = 0; j < K; j++) { const c = cv[j] * bscale[j]; if (Math.abs(c) < 1e-9) continue; for (let i = 0; i < n3; i++) P[i] += c * basis[j * n3 + i]; }
  for (const k in det || {}) { const t = sparse[k]; if (!t) continue; for (let j = 0; j < t.idx.length; j++) for (let a = 0; a < 3; a++) P[t.idx[j] * 3 + a] += det[k] * t.d[j * 3 + a] * t.s; }
  return P;
}
export const sparseOf = (k) => sparse[k];
// the skin of the head and neck, welded: triangles of body points
const hb = M.rig.bones.findIndex((b) => b.name === "head"), nb = M.rig.bones.findIndex((b) => b.name === "neck_01"), ok = new Uint8Array(NB);
for (let v = 0; v < NB; v++) { let w = 0; for (let j = 0; j < 4; j++) { const b = sIdx[v * 4 + j]; if (b === hb || b === nb) w += sWt[v * 4 + j]; } ok[v] = w > 60 ? 1 : 0; }
export const TRI = []; for (let t = 0; t < index.length; t += 3) { const a = map[index[t]], b = map[index[t + 1]], c = map[index[t + 2]]; if (ok[a] && ok[b] && ok[c] && a !== b && b !== c && a !== c) TRI.push(a, b, c); }
export const base0 = base; // the pack's own rest pose, the same on both sides
export const allTri = []; for (let t = 0; t < index.length; t += 3) { const a = map[index[t]], b = map[index[t + 1]], c = map[index[t + 2]]; if (a !== b && b !== c && a !== c && a < 13380 && b < 13380 && c < 13380) allTri.push(a, b, c); }
export const NBODY = 13380, EYE = [14598, 14670];
// the measures of a body's head, and its points in head millimetres
export function head(P, like) {
  let k = like;
  if (!k) {
    const c = [0, 0, 0], n = EYE[1] - EYE[0]; for (let i = EYE[0]; i < EYE[1]; i++) for (let a = 0; a < 3; a++) c[a] += P[i * 3 + a] / n;
    let rad = 0, top = -1; for (let i = EYE[0]; i < EYE[1]; i++) rad += Math.hypot(P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]) / n;
    for (let i = 0; i < NBODY; i++) if (P[i * 3 + 1] > top) top = P[i * 3 + 1];
    let best = 1e9, my = 0; for (let i = 0; i < NBODY; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (Math.abs(x) > 0.0004 || y < top - 0.29 || y > c[1] - 0.07 || z < c[2] - 0.01) continue; const q = y - 0.55 * z; if (q < best) { best = q; my = y; } }
    k = { s: CROWN / (top - my), y0: my, z0: c[2], H: top - my };
    k.eye = [c[0] * k.s, (c[1] - my) * k.s, ZE, rad * k.s];
  }
  const Q = new Float64Array(NBODY * 3); for (let i = 0; i < NBODY; i++) { Q[i * 3] = P[i * 3] * k.s; Q[i * 3 + 1] = (P[i * 3 + 1] - k.y0) * k.s; Q[i * 3 + 2] = (P[i * 3 + 2] - k.z0) * k.s + ZE; }
  return { P: Q, k };
}
export const who = (race, gender, more) => Object.assign({ gender, age: 0.5, muscle: 0.55, weight: 0.5, race: typeof race === "string" ? { [race]: 1 } : race }, more);
// the farthest crossing of a ray from inside the head with its skin: {t, tri, b:[3]}
export function cast(P, o, d, tris, near) {
  let best = null;
  const I = tris || TRI;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-9) continue;
    const tx = o[0] - P[a], ty = o[1] - P[a + 1], tz = o[2] - P[a + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < -1e-6 || u > 1 + 1e-6) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const s = (e2x * qx + e2y * qy + e2z * qz) / det; if (s <= 0.01) continue;
    if (!best || (near ? s < best.t : s > best.t)) best = { t: s, tri: t, b: [1 - u - v, u, v] };
  }
  return best;
}

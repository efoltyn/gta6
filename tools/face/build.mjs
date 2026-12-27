/* THE HEADS, MADE ONCE: node tools/face/build.mjs [--check out.json]
   Measures the CC0 anatomy pack (assets/people) and writes src/entities/facedata.js: one head mesh in three
   grades and the shapes it can take, as small whole numbers. src/entities/faces.js reads it.
     the mesh     half a head (the other half is its mirror): skin, lids with an edge, lips that roll in, nostrils,
                  ears, a mouth behind the lips; the eyeball's bag is cut out, the neck runs on down as rings to the
                  column the body closes on (character.js NECK_RINGS). Middle and far use fewer of the same points.
     the shapes   four whole heads (a man, a woman, 12 to 17, a child), and what to add to them: ancestry, years,
                  weight, one feature at a time, and what a face does (blink, jaw, smile ...).
   The scalp is the form's own on everybody, so a cut of hair or a hat made for the form fits each of them. */
import { writeFileSync } from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { thin } from "./thin.mjs"; import { body, head, who, cast, sparseOf, NBODY, UNIT, CROWN, base0, allTri } from "./pack.mjs";
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, "../.."), RACES = ["african", "asian", "caucasian"];
const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), gs = (x, w) => Math.exp(-(x / w) * (x / w)), lerp = (a, b, t) => a + (b - a) * t, cl = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// ---- the mirror of every point ------------------------------------------------------------------------------
const mir = new Int32Array(NBODY).fill(-1);
{ const G = new Map(), q = (v) => Math.round(v * 2000), key = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
  for (let v = 0; v < NBODY; v++) { const k = key(q(base0[v * 3]), q(base0[v * 3 + 1]), q(base0[v * 3 + 2])); (G.get(k) || G.set(k, []).get(k)).push(v); }
  for (let v = 0; v < NBODY; v++) { const x = -base0[v * 3], y = base0[v * 3 + 1], z = base0[v * 3 + 2]; let b = -1, bd = 3e-4;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const w of G.get(key(q(x) + i, q(y) + j, q(z) + k)) || []) { const d = Math.hypot(base0[w * 3] - x, base0[w * 3 + 1] - y, base0[w * 3 + 2] - z); if (d < bd) { bd = d; b = w; } }
    mir[v] = b; } }
// a head's points, each the mean of itself and its mirror image
function shape(m, det, like) {
  const h = head(body(m, det), like), P = h.P, Q = new Float64Array(P.length);
  for (let v = 0; v < NBODY; v++) { const w = mir[v] < 0 ? v : mir[v]; Q[v * 3] = w === v ? 0 : (P[v * 3] - P[w * 3]) / 2; if (mir[v] < 0) Q[v * 3] = P[v * 3]; Q[v * 3 + 1] = (P[v * 3 + 1] + P[w * 3 + 1]) / 2; Q[v * 3 + 2] = (P[v * 3 + 2] + P[w * 3 + 2]) / 2; }
  return { P: Q, k: h.k };
}
const mix = (list) => { const P = new Float64Array(NBODY * 3), e = [0, 0, 0, 0]; let W = 0; for (const [h, w] of list) { W += w; for (let i = 0; i < P.length; i++) P[i] += h.P[i] * w; for (let a = 0; a < 4; a++) e[a] += h.k.eye[a] * w; } for (let i = 0; i < P.length; i++) P[i] /= W; return { P, eye: e.map((v) => v / W) }; };
export const young = {}; for (const r of RACES) for (const [g, s] of [["m", 1], ["f", 0]]) young[g + r] = shape(who(r, s));
const mean = mix(Object.values(young).map((h) => [h, 1])), R = mean.P, EY = mean.eye;

// ---- which triangles: the right half of head and neck, without the ball's bag ---------------------------------
const X = (v) => R[v * 3], Y = (v) => R[v * 3 + 1], Z = (v) => R[v * 3 + 2];
// the cut leans: high at the nape, low at the throat, where the skin stands straight
const cutY = (z) => -21.5 - 0.11 * (z + 38), over = (v) => Y(v) - cutY(Z(v)), BOT = -97.5, NOTCH = -73;
let tris = []; { const A = allTri; for (let t = 0; t < A.length; t += 3) { const a = A[t], b = A[t + 1], c = A[t + 2]; if (Math.max(over(a), over(b), over(c)) < 0 || X(a) + X(b) + X(c) < 1e-6 || Math.abs(X(a)) > 125) continue; tris.push([a, b, c]); } }
const adj = new Map(); const link = (a, b) => (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); for (const [a, b, c] of tris) { link(a, b); link(b, c); link(c, a); link(b, a); link(c, b); link(a, c); }
// only what hangs together with the brow (the pack's body has loose parts)
{ let start = -1, bd = 1e9; for (const v of adj.keys()) { const d = Math.hypot(X(v), Y(v) - 140, Z(v) - 110); if (d < bd) { bd = d; start = v; } } const S = new Set([start]), q = [start]; while (q.length) for (const w of adj.get(q.pop())) if (!S.has(w)) { S.add(w); q.push(w); } tris = tris.filter((t) => S.has(t[0])); }
// the bag behind the eye: every point between the ball and the lids' inner edge
const steps = (from) => { const D = new Map([[from, 0]]); let q = [from]; while (q.length) { const n = []; for (const v of q) for (const w of adj.get(v)) if (!D.has(w)) { D.set(w, D.get(v) + 1); n.push(w); } q = n; } return D; };
const deepest = (f, z) => { let b = -1; for (const v of adj.keys()) if (f(v) && (b < 0 || z(v) < z(b))) b = v; return b; };
const inEye = steps(deepest((v) => Math.hypot(X(v) - EY[0], Y(v) - EY[1], Z(v) - EY[2]) < 20, Z));
tris = tris.filter((t) => t.some((v) => inEye.get(v) > 10));
const inMouth = steps(deepest((v) => X(v) < 0.01 && Y(v) > 20 && Y(v) < 80 && Z(v) < 40 && Z(v) > -40, Z));

// ---- the mesh: native points, points on an edge where the neck is cut, and the neck's rings ---------------------
const V = [], idOf = new Map(), nat = (v) => { let i = idOf.get(v); if (i == null) { i = V.length; V.push({ n: v }); idOf.set(v, i); } return i; };
let F = []; const cut = new Map(), loop = new Map();
const onEdge = (a, b) => { const k = a < b ? a + "|" + b : b + "|" + a; let i = cut.get(k); if (i == null) { const t = over(a) / (over(a) - over(b)); i = V.length; V.push({ a, b, t }); cut.set(k, i); } return i; };
for (const t of tris) {
  const up = t.map((v) => over(v) >= 0), n = up.filter(Boolean).length; if (!n) continue;
  if (n === 3) { F.push(t.map(nat)); continue; }
  const k = n === 1 ? up.indexOf(true) : up.indexOf(false), a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], p = onEdge(a, b), q = onEdge(a, c);
  if (n === 1) { F.push([nat(a), p, q]); loop.set(q, p); } else { F.push([p, nat(b), nat(c)], [p, nat(c), q]); loop.set(p, q); }
}
// the cut's rim in order, from the back of the neck round to the throat, and the rings under it
const ringF = [0.09, 0.20, 0.32, 0.45, 0.58, 0.71, 0.87, 1], rim = [];
{ const inv = new Map([...loop].map(([a, b]) => [b, a])); let s = [...loop.keys()].find((v) => !inv.has(v)), at = s; const seq = [at]; while (loop.has(at)) { at = loop.get(at); seq.push(at); } if (seq.length !== loop.size + 1) throw new Error("the neck's rim is not one line: " + seq.length + " of " + (loop.size + 1)); rim.push(...seq); }
// (under the cut the rings have even points: the cut's own fall where they fall)
const NQ = 22, ringA = Array.from({ length: NQ + 1 }, (_, i) => Math.PI * (1 - i / NQ)), angOf = (() => { const c = -38; return rim.map((v, i) => { const q = V[v], x = q.n != null ? X(q.n) : lerp(X(q.a), X(q.b), q.t), z = q.n != null ? Z(q.n) : lerp(Z(q.a), Z(q.b), q.t); return i === 0 ? Math.PI : i === rim.length - 1 ? 0 : Math.atan2(Math.max(0, x), z - c); }); })();
for (let i = 1; i < angOf.length; i++) if (angOf[i] > angOf[i - 1]) throw new Error("the neck's rim turns back at " + i);
const ring = [rim]; for (let k = 0; k < ringF.length; k++) ring.push(ringA.map((a, i) => { V.push({ rim: i, k }); return V.length - 1; }));
{ let i = 0, j = 0; const A = ring[0], C = ring[1]; while (i + 1 < A.length || j + 1 < C.length) { const goA = j + 1 >= C.length || (i + 1 < A.length && angOf[i + 1] >= ringA[j + 1]); if (goA) { F.push([A[i], A[i + 1], C[j]]); i++; } else { F.push([C[j + 1], C[j], A[i]]); j++; } } }
for (let k = 1; k + 1 < ring.length; k++) for (let i = 0; i < NQ; i++) { const a = ring[k][i], b = ring[k][i + 1], c = ring[k + 1][i], d = ring[k + 1][i + 1]; F.push([a, b, c], [c, b, d]); }
const N0 = V.length;

// ---- a shape's points, on that mesh -------------------------------------------------------------------------------
// the lips meet: each native point near the seam and how far it goes toward it
const seamPts = []; for (const v of idOf.keys()) if (X(v) < 27 && Y(v) > 36 && Y(v) < 57 && Z(v) > 96 && inMouth.get(v) >= 11 && inMouth.get(v) <= 18) seamPts.push(v);
const seamAt = (x) => lerp(45.4, 44.5, sm((x - 8) / 18));
const LIPGAP = (() => { const o = []; for (let x = 0; x <= 27; x += 1.5) { let up = 99, lo = 0; for (const v of seamPts) if (Math.abs(X(v) - x) < 3.2) { const s = seamAt(X(v)); if (Y(v) > s) up = Math.min(up, Y(v)); else lo = Math.max(lo, Y(v)); } o.push([x, up, lo]); } return o; })();
export const gapAt = (x) => { const i = Math.min(LIPGAP.length - 2, Math.floor(x / 1.5)), w = cl(x / 1.5 - i); return lerp(LIPGAP[i][1] - LIPGAP[i][2], LIPGAP[i + 1][1] - LIPGAP[i + 1][2], w); };
export function points(h, base) {
  const P = h.P, O = new Float64Array(N0 * 3), eye = h.k ? h.k.eye : h.eye;
  for (let i = 0; i < N0; i++) { const v = V[i]; if (v.n != null) for (let a = 0; a < 3; a++) O[i * 3 + a] = P[v.n * 3 + a]; else if (v.a != null) for (let a = 0; a < 3; a++) O[i * 3 + a] = lerp(P[v.a * 3 + a], P[v.b * 3 + a], v.t); }
  if (base) for (const v of seamPts) { const i = idOf.get(v), s = seamAt(X(v)), up = Y(v) > s, d = Math.abs(Y(v) - s); O[i * 3 + 1] += (up ? -1 : 1) * (gapAt(X(v)) / 2 + 0.10) * (1 - sm((d - 0.4) / 7)) * (1 - sm((X(v) - 23) / 4)); }
  return { O, eye };
}

/* ---- THE NECK, from the cut down to its buried end ----------------------------------------------------------------
   COLUMN is the neck where the body closes on it, in head units: half width, half depth, its middle's z (torsoSpec reads
   the same numbers out of the data). The rings go from the skin's own outline to that, with what shows on a neck: the two
   cords from behind the ear to the collarbones, the hollow between them, a man's Adam's apple, the groove of the nape. */
// (with the head at its real size, character.js HEAD_DRAW and HEADS_TALL: 40 cm round a man's neck, 33 a woman's, 33 at fourteen, 28 at seven)
export const COLUMN = { m: [0.211, 0.171, -0.072], f: [0.175, 0.158, -0.066], t: [0.186, 0.175, -0.031], c: [0.168, 0.158, -0.031] };
const CLOSE = { m: 0.95, f: 0.95, t: 0.60, c: 0.52 };                                                                  // how far down it has become the column (a child's collar stands higher on it)
const CORD = { m: [2.6, 4.6, 4.2], f: [1.7, 0.8, 3.2], t: [1.4, 0.8, 2.4], c: [0.8, 0, 1.4] };                      // cords, apple, hollow (mm)
const seamN = (() => { const A = new Map(), S = new Set([...rim, ...ring[1], ...ring[2]]), add = (a, b) => (A.get(a) || A.set(a, new Set()).get(a)).add(b); for (const f of F) for (let k = 0; k < 3; k++) { add(f[k], f[(k + 1) % 3]); add(f[(k + 1) % 3], f[k]); } for (const v of rim) for (const w of A.get(v)) if (V[w].n != null && Y(V[w].n) < 0) S.add(w); return [...S].map((v) => [v, [...A.get(v)]]); })();
function neckRings(O, form) {
  // (the pack's neck spreads into its shoulders from the ears down: here the body brings the shoulders, so the neck stays a neck)
  { const lim = COLUMN[form][0] * UNIT[form][0] * 1.015; for (let i = 0; i < N0; i++) { if (V[i].rim != null) continue; const x = O[i * 3], y = O[i * 3 + 1], z = O[i * 3 + 2]; if (y > 34 || z > 34 || x === 0) continue; const w = sm((34 - y) / 34) * sm((34 - z) / 22), a = Math.atan2(x, z + 26), rr = Math.hypot(x, z + 26), k = Math.hypot(Math.sin(a) / lim, Math.cos(a) / 64), r1 = 1 / k; if (rr > r1) { const q = lerp(1, r1 / rr, w); O[i * 3] = x * q; O[i * 3 + 2] = -26 + (z + 26) * q; } } }
  const U = UNIT[form], [rx, rz, zc] = COLUMN[form], [cord, apple, hollow] = CORD[form];
  const line = ringA.map((a) => { let i = 0; while (i + 2 < rim.length && angOf[i + 1] > a) i++; const t = cl((angOf[i] - a) / Math.max(1e-6, angOf[i] - angOf[i + 1])), p = rim[i] * 3, q = rim[i + 1] * 3; return [lerp(O[p], O[q], t), lerp(O[p + 1], O[q + 1], t), lerp(O[p + 2], O[q + 2], t)]; });
  for (let k = 0; k < ringF.length; k++) for (let i = 0; i <= NQ; i++) {
    const v = ring[k + 1][i], y0 = line[i][1], y = lerp(y0, BOT, ringF[k]), a = ringA[i], down = (y0 - y) / (y0 - NOTCH), t = sm(down / CLOSE[form]), taper = y < NOTCH ? lerp(1, 0.66, (NOTCH - y) / (NOTCH - BOT)) : 1;
    const cx = rx * U[0] * taper * Math.sin(a), cz = zc * U[2] + rz * U[2] * taper * Math.cos(a);                   // down: 0 at the cut, 1 at the notch
    // the skin's own line goes on a little the way it was going (the back leans back), then gives way to the column
    let x = lerp(line[i][0], cx, t), z = lerp(line[i][2] + (Math.cos(a) > 0 ? -5 : -4) * Math.min(1, down) * Math.abs(Math.cos(a)), cz, t);
    const at = lerp(1.62, 0.34, cl(down)), win = sm(down / 0.4) * (1 - sm((down - 1.0) / 0.25));
    let d = cord * gs(a - at, 0.26) * win - cord * 0.5 * (gs(a - at - 0.52, 0.26) + gs(a - at + 0.50, 0.26)) * win + apple * gs(a, 0.21) * gs(y + 30, 8) - hollow * gs(a, 0.24) * gs(y - NOTCH, 13) - 1.6 * gs(a - Math.PI, 0.22) * win;
    if (a < 1e-6 || a > Math.PI - 1e-6) x = 0; O[v * 3] = x === 0 ? 0 : Math.max(0, x + d * Math.sin(a)); O[v * 3 + 1] = y; O[v * 3 + 2] = z + d * Math.cos(a);
  }
  for (const r of ring) O[r[0] * 3] = O[r[r.length - 1] * 3] = 0;
  // the young: their collar stands as high as the chin behind, so the nape goes in to the column by there
  if (form === "t" || form === "c") for (let v = 0; v < O.length / 3; v++) { const x = O[v * 3], y = O[v * 3 + 1], z = O[v * 3 + 2] - zc * U[2]; if (y > 52 || x > 90) continue;
    const a = Math.atan2(x, z), r = Math.hypot(x, z), rc = 0.985 / Math.hypot(Math.sin(a) / (rx * U[0]), Math.cos(a) / (rz * U[2])), w = sm((a - 1.15) / 0.5) * sm((52 - y) / 46); if (w && r > rc) { O[v * 3] = x * lerp(1, rc / r, w); O[v * 3 + 2] = zc * U[2] + z * lerp(1, rc / r, w); } }
  // the seam of the two, evened out
  for (let it = 0; it < 4; it++) { const Q = O.slice(); for (const [v, w] of seamN) { let x = 0, y = 0, z = 0; for (const u of w) { x += O[u * 3]; y += O[u * 3 + 1]; z += O[u * 3 + 2]; } const n = w.length, k = 0.55; if (O[v * 3] !== 0) Q[v * 3] = lerp(O[v * 3], x / n, k); Q[v * 3 + 1] = lerp(O[v * 3 + 1], y / n, k); Q[v * 3 + 2] = lerp(O[v * 3 + 2], z / n, k); } O.set(Q); }
  return O;
}

/* ---- THE SHAPES ---------------------------------------------------------------------------------------------------- */
const RM = { african: 1 / 3, asian: 1 / 3, caucasian: 1 / 3 };
// a child's own proportions (the pack's children are small adults): a rounder, deeper skull over a shorter face, bigger eyes, full cheeks, a small nose
function childlike(O, eye, q) {
  const warp = (p) => {
    let [x, y, z] = p; const e = [eye[0], eye[1], 95];
    const de = Math.hypot(Math.abs(x) - e[0], (y - e[1]) * 1.1), we = z > 45 ? 1 - sm((de - 12) / 22) : 0; if (we) { x += Math.sign(x || 1) * (Math.abs(x) - e[0]) * 0.13 * q * we; y += (y - e[1]) * 0.13 * q * we; }
    const wn = z > 80 ? gs(x, 17) * sm((y - 60) / 14) * (1 - sm((y - 104) / 16)) : 0; z -= wn * q * 0.16 * Math.max(0, z - 104); y += wn * q * 2.5; x *= 1 - 0.08 * wn * q;
    const wc = z > 20 ? gs(Math.abs(x) - 46, 20) * gs(y - 64, 22) : 0; x += Math.sign(x || 1) * 3.4 * wc * q; z += 2.6 * wc * q;
    const j = 1 - 0.075 * q, y0 = eye[1]; if (y < y0) y = y0 - (y0 - y) * j; const c = y0 * (1 - j); y = (y - c) * CROWN / (CROWN - c);
    const up = sm((y - 90) / 80); x *= 1 + 0.035 * q + 0.03 * q * up; z = -8 + (z + 8) * (1 + (z < -8 ? 0.075 : 0.025) * q);
    return [x, y, z];
  };
  for (let i = 0; i < N0; i++) { const y = O[i * 3 + 1]; if (V[i].rim != null) continue; const w = sm((y + 16) / 14), p = [O[i * 3], y, O[i * 3 + 2]], r = warp(p); for (let a = 0; a < 3; a++) O[i * 3 + a] = O[i * 3] === 0 && a === 0 ? 0 : lerp(p[a], r[a], a === 0 ? 1 : w); }
  const e = warp([eye[0], eye[1], eye[2]]); return { O, eye: [e[0], e[1], e[2] + 0.6 * q, eye[3] * (1 + 0.06 * q)] };
}
const cache = {}, hd = (g, more, race, det, like) => { const k = JSON.stringify([g, more, race, det, like && like.y0]); return cache[k] || (cache[k] = shape(who(race || RM, g, more), det, like)); };
export const FORM = { m: hd(1), f: hd(0, { muscle: 0.5 }), t: hd(0.5, { age: 0.34 }), c: hd(0.5, { age: 0.17 }) };
export const mean0 = {};                                                                     // each form's points and eye, ready
for (const f in FORM) { const r = points(FORM[f], true); let O = r.O, eye = r.eye.slice(); if (f === "c") ({ O, eye } = childlike(O, eye, 1)); if (f === "t") ({ O, eye } = childlike(O, eye, 0.28)); mean0[f] = { O: neckRings(O, f), eye }; }
// where a face may differ from its form: not the scalp, the ears or the neck
export const faceMask = (() => { const W = new Float64Array(N0), O = mean0.m.O; for (let i = 0; i < N0; i++) { const y = O[i * 3 + 1], z = O[i * 3 + 2], q = V[i]; let w = 1 - sm((y - 168) / 30); w *= y > 72 ? sm((z - 26) / 26) : lerp(sm((z + 16) / 30), sm((z - 26) / 26), sm((y - 50) / 22)); w *= sm((y + 14) / 13); if (q.n != null && inMouth.get(q.n) <= 9) w = 1; W[i] = w; } return W; })();
const sub = (a, b, mask) => { const A = points(a).O, C = points(b).O, D = new Float64Array(N0 * 3 + 6), ea = a.k ? a.k.eye : a.eye, eb = b.k ? b.k.eye : b.eye; for (let i = 0; i < N0; i++) for (let c = 0; c < 3; c++) D[i * 3 + c] = V[i].rim != null ? 0 : (A[i * 3 + c] - C[i * 3 + c]) * (mask ? mask[i] : 1); if (mask) for (let c = 0; c < 3; c++) D[N0 * 3 + c] = ea[c] - eb[c]; if (mask) D[N0 * 3 + 3] = ea[3] - eb[3]; return D; };
export const SH = {};
for (const [n, g, base] of [["M", 1, FORM.m], ["F", 0, FORM.f]]) {
  const mu = g ? 0.55 : 0.5, M = { muscle: mu };
  SH["african" + n] = sub(hd(g, M, "african"), base, faceMask); SH["asian" + n] = sub(hd(g, M, "asian"), base, faceMask);
  SH["old" + n] = sub(hd(g, { ...M, age: 0.96 }), base, faceMask);
}
// a heavy face and a lean one, drawn on the skin's own direction (the pack's weight hardly touches a head): cheeks, jowls, under the chin, round the eyes
{ const O = mean0.m.O, N = new Float64Array(N0 * 3); for (const [a, b, c] of F) { const p = [a, b, c].map((v) => [O[v * 3], O[v * 3 + 1], O[v * 3 + 2]]), u = [0, 1, 2].map((k) => p[1][k] - p[0][k]), w = [0, 1, 2].map((k) => p[2][k] - p[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += n[k]; }
  const g3 = (p, c, r) => Math.exp(-((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2) / (r * r));
  const make = (f) => { const D = new Float64Array(N0 * 3 + 6); for (let i = 0; i < N0; i++) { if (V[i].rim != null || (V[i].n != null && inMouth.get(V[i].n) < 14)) continue; const p = [O[i * 3], O[i * 3 + 1], O[i * 3 + 2]], l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1, d = f(p) * faceMask[i], e = Math.hypot((p[0] - EY[0]) / 1.2, p[1] - EY[1]), lid = p[2] > 60 ? sm((e - 11) / 9) : 1; for (let a = 0; a < 3; a++) D[i * 3 + a] = p[0] === 0 && a === 0 ? 0 : d * lid * N[i * 3 + a] / l; } return D; };
  SH.fat = make((p) => 9.5 * g3(p, [62, 44, 52], 34) + 5.5 * g3(p, [46, 70, 86], 24) + 8.5 * g3(p, [22, -4, 62], 30) + 5 * g3(p, [70, 12, 10], 26) + 2.2 * g3(p, [70, 100, 60], 26) - 1.6 * g3(p, [30, 52, 104], 11));
  SH.thin = make((p) => -5.2 * g3(p, [52, 58, 82], 21) - 2.6 * g3(p, [72, 142, 60], 22) + 1.6 * g3(p, [58, 92, 84], 13) - 2.4 * g3(p, [20, -2, 66], 26) + 1.2 * g3(p, [66, 24, 22], 14)); }
// one feature at a time: + is more of it, and the pack's own opposite is what a negative weight takes
const SL = { noseWide: "nose-scale-horiz", noseLong: "nose-scale-vert", noseHump: "nose-hump", bridgeWide: "nose-width1", tipWide: "nose-point-width", wings: "nose-nostrils-width", chinOut: "chin-prominent", chinWide: "chin-width", chinLong: "chin-height", cheekbones: "?-cheek-bones", mouthWide: "mouth-scale-horiz", lipLow: "mouth-lowerlip-volume", lipUp: "mouth-upperlip-volume", eyeBig: "?-eye-scale", eyeOpen: "?-eye-height2", browHigh: "forehead-scale-vert", oval: "head-oval", round: "head-round", square: "head-square", angle: "head-angle" };
export const missing = [];
const KS = (FORM.m.k.s + FORM.f.k.s) / 2;
for (const k in SL) for (const end of ["-incr", "-decr"]) {
  let any = 0; const D = new Float64Array(NBODY * 3);
  for (const nm of SL[k].includes("?") ? [SL[k].replace("?", "l"), SL[k].replace("?", "r")] : [SL[k]]) { const t = sparseOf(nm + end) || sparseOf(nm + (end === "-incr" ? "-out" : "-in")) || (end === "-incr" ? sparseOf(nm) : null); if (!t) continue; any = 1; for (let j = 0; j < t.idx.length; j++) if (t.idx[j] < NBODY) for (let a = 0; a < 3; a++) D[t.idx[j] * 3 + a] += t.d[j * 3 + a] * t.s * KS; }
  if (!any) { missing.push(SL[k] + end); continue; }
  const S = new Float64Array(NBODY * 3); for (let v = 0; v < NBODY; v++) { const w = mir[v] < 0 ? v : mir[v]; S[v * 3] = w === v ? 0 : (D[v * 3] - D[w * 3]) / 2; S[v * 3 + 1] = (D[v * 3 + 1] + D[w * 3 + 1]) / 2; S[v * 3 + 2] = (D[v * 3 + 2] + D[w * 3 + 2]) / 2; }
  const d = sub({ P: S, eye: [0, 0, 0, 0] }, { P: new Float64Array(NBODY * 3), eye: [0, 0, 0, 0] }, faceMask); SH[k + (end === "-incr" ? "+" : "-")] = d;
}

/* ---- WHAT A FACE DOES ------------------------------------------------------------------------------------------------ */
const X0 = (k, w = 1) => { const h = shape(who(RM, 1), { [k]: w }, FORM.m.k); return sub(h, FORM.m, null); };
const part = (D, f) => { const O = mean0.m.O, R = D.slice(); for (let i = 0; i < N0; i++) { const w = f(O[i * 3], O[i * 3 + 1], O[i * 3 + 2], i); for (let a = 0; a < 3; a++) R[i * 3 + a] *= w; } return R; };
const upper = (x, y) => sm((y - 100) / 16), lower = (x, y) => 1 - upper(x, y), plus = (A, ka, C, kc) => A.map((v, i) => v * ka + (C ? C[i] * kc : 0));
export const EX = {};
{ const jaw = X0("jaw"), smile = X0("smile"), pain = X0("pain"), fear = X0("fear"), snarl = X0("snarl"), anger = X0("anger"), nolid = (x, y, z) => { const d = Math.hypot((x - EY[0]) / 1.25, y - EY[1]); return z > 60 ? 1 - 0.75 * (1 - sm((d - 9) / 9)) : 1; };
  EX.browA = part(anger, (x, y, z) => upper(x, y) * nolid(x, y, z)); EX.browF = part(fear, (x, y, z) => upper(x, y) * nolid(x, y, z));
  EX.smile = part(smile, lower); EX.snarl = part(snarl, lower); EX.grimace = part(pain, lower); EX.fear = part(fear, lower); EX.jaw = jaw;
  const O = mean0.m.O, mk = (f) => { const D = new Float64Array(N0 * 3 + 6); for (let i = 0; i < N0; i++) { if (V[i].rim != null) continue; const d = f(O[i * 3], O[i * 3 + 1], O[i * 3 + 2], i); if (d) for (let a = 0; a < 3; a++) D[i * 3 + a] = O[i * 3] === 0 && a === 0 ? 0 : d[a]; } return D; };
  // both brows go up, the forehead gathers over them
  EX.browUp = mk((x, y, z) => { if (z < 50) return null; const w = gs(y - 146, 17) * (1 - sm((x - 52) / 20)); return w < 0.004 ? null : [0, 6.0 * w, 1.0 * w * (y > 150 ? 1 : 0.4)]; });
  // the corners pulled down, the lower lip pushed up and out
  EX.down = mk((x, y, z) => { if (z < 62 || y > 75 || y < 5) return null; const c = gs(x - 25, 10) * gs(y - 43, 13), l = gs(x, 15) * gs(y - 36, 9); return [1.2 * c, -5.0 * c + 1.5 * l, -0.6 * c + 1.6 * l]; });
  // lips pushed forward and round
  EX.pucker = mk((x, y, z) => { if (z < 70 || y > 78 || y < 14) return null; const w = gs(y - 46, 17) * (1 - sm((x - 26) / 20)); return w < 0.004 ? null : [-0.30 * x * w, 0, 5.0 * w * gs(x, 24)]; });
  // the lower lid comes up under a cheek that lifts
  EX.squint = mk((x, y, z) => { if (z < 55) return null; const u = (x - EY[0] - 1) / 19, v = EY[1] - 2 - y; if (Math.abs(u) > 1.6 || v < -4 || v > 34) return null; const c = Math.max(0, 1 - u * u * 0.55), w = c * (1 - sm(v / 30)); return [0, 3.1 * w, 0.5 * w]; });
}

/* ---- THREE GRADES ON THE SAME POINTS ----------------------------------------------------------------------------------- */
const M0 = mean0.m.O, isBag = (v) => V[v].n != null && inMouth.get(V[v].n) <= 9, isRim = new Set([...cut.values()]);
export const area = (v) => { if (V[v].rim != null || isRim.has(v)) return "neck"; if (isBag(v)) return "bag"; const x = M0[v * 3], y = M0[v * 3 + 1], z = M0[v * 3 + 2]; if (z < 32 && z > -34 && x > 70 && y > 70 && y < 144 && (x > 78 || z > -22)) return "ear"; if (z > 40 && y > -6 && y < 196) return Math.hypot(x - EY[0], y - EY[1]) < 25 && z > 58 ? "eye" : x < 34 && y > 24 && y < 104 && z > 85 ? "mid" : "face"; return "skull"; };
const openEdge = (L) => { const E = new Map(); for (const f of L) for (let k = 0; k < 3; k++) { const a = f[k], b = f[(k + 1) % 3], q = Math.min(a, b) * 1e5 + Math.max(a, b); E.set(q, (E.get(q) || 0) + 1); } const o = []; for (const [q, c] of E) if (c === 1) o.push([Math.floor(q / 1e5), q % 1e5]); return o; };
const lidRim = new Set(), bottom = new Set(ring[ring.length - 1]); for (const [a, b] of openEdge(F)) for (const v of [a, b]) if (M0[v * 3] > 5 && M0[v * 3 + 1] > 90) lidRim.add(v);
const rail = (v) => (lidRim.has(v) ? 3 : bottom.has(v) ? (M0[v * 3] === 0 ? 4 : 2) : M0[v * 3] === 0 ? 1 : 0), eyeD = (v) => Math.hypot(M0[v * 3] - EY[0], M0[v * 3 + 1] - EY[1]);
const long = { skull: 23, face: 15, bag: 45, neck: 26 };
export const NEAR = thin(M0, F, { area, left: { eye: 560, mid: 560, face: 400, skull: 520, ear: 340, neck: 190, bag: 60 }, lock: (v) => area(v) === "eye" && eyeD(v) < 17.5, rail, maxEdge: (v) => long[area(v)] || 13 }).F;
export const MID = thin(M0, NEAR, { area, left: { eye: 86, mid: 150, face: 104, skull: 132, ear: 46, neck: 56, bag: 6 }, rail, minDot: 0.1 }).F;
export const FAR = thin(M0, MID, { area, left: { eye: 14, mid: 42, face: 36, skull: 56, ear: 12, neck: 22, bag: 0 }, rail, minDot: -0.1 }).F;
// points in the order far, middle, near, so a coarser grade is the head of the list
const order = [], at = new Map(); for (const L of [FAR, MID, NEAR]) for (const f of L) for (const v of f) if (!at.has(v)) { at.set(v, order.length); order.push(v); }
export const nPts = order.length, nFar = new Set(FAR.flat()).size, nMid = new Set(MID.flat()).size, re = (L) => L.map((f) => f.map((v) => at.get(v)));
// the lids' inner edge from the nose outward: over the eye, and under it
const lids = (() => { const N = new Map(); for (const [a, b] of openEdge(NEAR)) if (lidRim.has(a) && lidRim.has(b)) { (N.get(a) || N.set(a, []).get(a)).push(b); (N.get(b) || N.set(b, []).get(b)).push(a); } const all = [...N.keys()]; const lo = all.reduce((a, b) => (M0[b * 3] < M0[a * 3] ? b : a)), hi = all.reduce((a, b) => (M0[b * 3] > M0[a * 3] ? b : a)); const walk = (s) => { const o = [lo, s]; while (o[o.length - 1] !== hi) { const c = o[o.length - 1], n = N.get(c).find((v) => v !== o[o.length - 2]); o.push(n); if (o.length > 200) throw new Error("lid"); } return o; }; const [p, q] = N.get(lo).map(walk), my = (l) => l.reduce((s, v) => s + M0[v * 3 + 1], 0) / l.length; return my(p) > my(q) ? [p, q] : [q, p]; })();

/* ---- HOW SHUT IN A POINT IS (light that cannot reach it): rays over the skin's half sphere, near things count more --------- */
export const AO = (() => {
  const n = nPts, P = new Float64Array(n * 6), I = []; for (let i = 0; i < n; i++) { const v = order[i] * 3; P[i * 3] = M0[v]; P[i * 3 + 1] = M0[v + 1]; P[i * 3 + 2] = M0[v + 2]; P[(n + i) * 3] = -M0[v]; P[(n + i) * 3 + 1] = M0[v + 1]; P[(n + i) * 3 + 2] = M0[v + 2]; }
  for (const [a, b, c] of re(NEAR)) I.push(a, b, c, a + n, c + n, b + n);
  const N = new Float64Array(n * 6); for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2], q = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx]; for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v + k] += q[k]; }
  // triangles in a grid of 12 mm boxes, and the balls
  const G = new Map(), S = 12, key = (x, y, z) => (x + 40) * 10000 + (y + 40) * 100 + (z + 40); for (let t = 0; t < I.length; t += 3) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = P[I[t + k] * 3 + a]; lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); } for (let x = Math.floor(lo[0] / S); x <= Math.floor(hi[0] / S); x++) for (let y = Math.floor(lo[1] / S); y <= Math.floor(hi[1] / S); y++) for (let z = Math.floor(lo[2] / S); z <= Math.floor(hi[2] / S); z++) { const k = key(x, y, z); (G.get(k) || G.set(k, []).get(k)).push(t); } }
  const E = mean0.m.eye, dirs = []; const K = 128; for (let i = 0; i < K; i++) { const u = (i + 0.5) / K, ph = i * 2.399963; const r = Math.sqrt(u); dirs.push([r * Math.cos(ph), r * Math.sin(ph), Math.sqrt(1 - u)]); }
  const hit = (o, d, far) => {
    let best = far; for (const s of [1, -1]) { const lx = o[0] - s * E[0], ly = o[1] - E[1], lz = o[2] - E[2], b = lx * d[0] + ly * d[1] + lz * d[2], c = lx * lx + ly * ly + lz * lz - E[3] * E[3], q = b * b - c; if (q > 0) { const t = -b - Math.sqrt(q); if (t > 0.05 && t < best) best = t; } }
    const seen = new Set(); for (let t = 0; t < best; t += S * 0.45) { const x = Math.floor((o[0] + d[0] * t) / S), y = Math.floor((o[1] + d[1] * t) / S), z = Math.floor((o[2] + d[2] * t) / S), k = key(x, y, z); if (seen.has(k)) continue; seen.add(k); for (const i of G.get(k) || []) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2], px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-9) continue; const tx = o[0] - P[a], ty = o[1] - P[a + 1], tz = o[2] - P[a + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (w < 0 || u + w > 1) continue; const s = (e2x * qx + e2y * qy + e2z * qz) / det; if (s > 0.05 && s < best) best = s; } }
    return best;
  };
  const R0 = 46, o = new Float64Array(n); for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1, nx = N[i * 3] / l, ny = N[i * 3 + 1] / l, nz = N[i * 3 + 2] / l, hx = Math.abs(nx) > 0.9 ? 0 : 1, tx0 = hx ? 0 : -nz, ty0 = hx ? nz : 0, tz0 = hx ? -ny : nx, tl = Math.hypot(tx0, ty0, tz0) || 1, t = [tx0 / tl, ty0 / tl, tz0 / tl], b = [ny * t[2] - nz * t[1], nz * t[0] - nx * t[2], nx * t[1] - ny * t[0]]; const p = [P[i * 3] + nx * 0.25, P[i * 3 + 1] + ny * 0.25, P[i * 3 + 2] + nz * 0.25]; let s = 0; for (const [u, w, c] of dirs) { const d = [t[0] * u + b[0] * w + nx * c, t[1] * u + b[1] * w + ny * c, t[2] * u + b[2] * w + nz * c], q = hit(p, d, R0); s += q >= R0 ? 0 : 1 - q / R0; } o[i] = s / K; }
  for (let i = 0; i < n; i++) if (isBag(order[i])) o[i] = 1; return o;
})();

/* ---- WRITTEN OUT ------------------------------------------------------------------------------------------------------- */
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
const flat = (O, e) => { const o = new Int16Array(nPts * 3 + 6); for (let i = 0; i < nPts; i++) for (let a = 0; a < 3; a++) o[i * 3 + a] = Math.round(O[order[i] * 3 + a] * 64); for (let a = 0; a < 3; a++) o[nPts * 3 + a] = Math.round(e[a] * 64); o[nPts * 3 + 3] = Math.round(e[3] * 64); return b64(o); };
// a change of shape: which points move (a bit each), then how far, in 127ths of the farthest
const change = (D) => { const n = nPts + 2, q = (i, a) => (i < nPts ? D[order[i] * 3 + a] : D[N0 * 3 + (i - nPts) * 3 + a]); let mx = 0; for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) mx = Math.max(mx, Math.abs(q(i, a))); const k = mx / 127, bits = new Uint8Array(Math.ceil(n / 8)), v = []; for (let i = 0; i < n; i++) { const t = [0, 1, 2].map((a) => Math.round(q(i, a) / k)); if (t[0] || t[1] || t[2]) { bits[i >> 3] |= 1 << (i & 7); v.push(...t); } } const o = new Int8Array(bits.length + v.length); o.set(new Int8Array(bits.buffer), 0); o.set(v, bits.length); return [+k.toFixed(6), b64(o)]; };
const earSet = new Set(); { const mv = new Map(); for (const s of ["l", "r"]) for (const e of ["-incr", "-decr"]) { const t = sparseOf(s + "-ear-scale" + e); if (t) t.idx.forEach((v, i) => { if (v < NBODY && X(v) > 0) mv.set(v, Math.max(mv.get(v) || 0, Math.hypot(t.d[i * 3], t.d[i * 3 + 1], t.d[i * 3 + 2]))); }); } const top = Math.max(...mv.values()); for (const [v, d] of mv) if (d > 0.13 * top && Y(v) > 74 && Y(v) < 140 && Z(v) < 16 && Z(v) > -48 && X(v) > 70) earSet.add(v); }
// the points along which the lips touch, upper and lower, the middle first
const seamOf = () => { const up = [], lo = []; for (const v of seamPts) { const i = idOf.get(v); if (!at.has(i)) continue; const s = seamAt(X(v)), d = Y(v) - s; if (Math.abs(d) > 2.2) continue; (d > 0 ? up : lo).push(i); } return [up, lo].map((l) => l.sort((a, b) => M0[a * 3] - M0[b * 3]).map((i) => at.get(i))); };
// the jaw as a hinge: the line it turns on (y, z) and how far a mouth open all the way turns it, measured off the chin and the lower lip
const jawOf = () => { const J = EX.jaw, pts = []; for (let i = 0; i < N0; i++) if (V[i].rim == null && M0[i * 3] < 16 && M0[i * 3 + 1] < 36 && M0[i * 3 + 1] > 2 && M0[i * 3 + 2] > 85) pts.push(i); let best = null; for (let y = 60; y <= 130; y += 2) for (let z = -20; z <= 40; z += 2) for (let a = 0.12; a < 0.6; a += 0.01) { const c = Math.cos(a), s = Math.sin(a); let e = 0; for (const i of pts) { const py = M0[i * 3 + 1] - y, pz = M0[i * 3 + 2] - z, qy = py * c - pz * s, qz = py * s + pz * c; e += (qy - py - J[i * 3 + 1]) ** 2 + (qz - pz - J[i * 3 + 2]) ** 2; } if (!best || e < best[0]) best = [e, y, z, a]; } console.log("jaw hinge", best[1], best[2], best[3].toFixed(2), "off by", Math.sqrt(best[0] / pts.length).toFixed(2), "mm"); return best.slice(1).map((v) => +v.toFixed(3)); };
export function write(file) {
  const tri = (L) => b64(Uint16Array.from(re(L).flat())), blink = change(X0("blink")), sh = {}, ex = {}; for (const k in SH) sh[k] = change(SH[k]); for (const k in EX) ex[k] = change(EX[k]);
  const d = { points: nPts, mid: nMid, far: nFar, scale: 64, crown: CROWN, unit: UNIT, column: COLUMN, tri: [tri(NEAR), tri(MID), tri(FAR)], form: Object.fromEntries(Object.entries(mean0).map(([f, r]) => [f, flat(r.O, r.eye)])), shut: b64(Uint8Array.from(AO, (v) => Math.round(cl(v) * 255))), kind: b64(Uint8Array.from(order, (v) => (V[v].rim != null || isRim.has(v) ? 2 : isBag(v) ? 1 : earSet.has(V[v].n) ? 3 : 0))), seam: seamOf(), jaw: jawOf(), lids: lids.map((l) => l.map((v) => at.get(v))), blink, shape: sh, does: ex };
  const s = "/* GENERATED by tools/face/build.mjs from the CC0 anatomy pack (assets/people): do not edit. Read by src/entities/faces.js,\n   where the fields are explained. */\nwindow.CBZ = window.CBZ || {};\nCBZ.FACE_DATA = " + JSON.stringify(d) + ";\n"; writeFileSync(file, s); return s.length;
}
export { neckRings, order, at, lids, isBag, lidRim, V, F, N0, R, EY, idOf, inMouth, inEye, X, Y, Z, rim, ring, shape, mix, who, sparseOf, UNIT, CROWN, cast, sm, gs, lerp, cl, ROOT, RACES, mir };
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log("src/entities/facedata.js", write(path.join(ROOT, "src/entities/facedata.js")), "bytes;", nPts, nMid, nFar, "points;", NEAR.length * 2, MID.length * 2, FAR.length * 2, "triangles");

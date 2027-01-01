/* PICTURES FOR A PHONE'S CARD, A QUARTER OF THE SIZE (core/texfree.js, WHAT LIES THERE LIES SMALL).
   Sixteen pixels in sixteen bytes (ASTC 4x4) where they took sixty-four. A block is a line of colours, two ends and twelve steps
   between them; one with more in it than a line is two of them, each with its own pixels and four steps; a grey one has thirty-two.
   A block that can be seen through somewhere is a line of colours with their clearness, twelve steps, or the colours on one
   line and the clearness on another of its own: four steps each, six where the line is one colour and darker ones of it, eight
   where it is grey. That is the edge of a letter on nothing. A wrong clearness is seen in all three colours and counts three times.
   Every block says how far it is off, and a picture that would be seen to differ is not sent back: it stays as it is.
     astcEncode(px, w, h) -> { data, rms, worst }
                             rms: of all, worst: of the worst block in a thousand, in levels of 255
   The numbers are the format's own (Khronos Data Format Specification, ASTC): how it packs threes and fives, how it opens them. */
"use strict";
// five threes in eight bits, three fives in seven: what each code says, turned round
const TRITS = new Uint8Array(243), QUINTS = new Uint8Array(125);
for (let T = 0; T < 256; T++) {
  let C, a, b, c, d, e; if ((T >> 2 & 7) === 7) { C = (T >> 5 & 7) << 2 | T & 3; d = e = 2; } else { C = T & 31; if ((T >> 5 & 3) === 3) { e = 2; d = T >> 7; } else { e = T >> 7; d = T >> 5 & 3; } }
  if ((C & 3) === 3) { c = 2; b = C >> 4; a = (C >> 3 & 1) << 1 | C >> 2 & 1 & ~(C >> 3); } else if ((C >> 2 & 3) === 3) { c = b = 2; a = C & 3; } else { c = C >> 4; b = C >> 2 & 3; a = (C >> 1 & 1) << 1 | C & 1 & ~(C >> 1); }
  const i = a + b * 3 + c * 9 + d * 27 + e * 81; if (i < 243 && !TRITS[i]) TRITS[i] = T;
}
for (let Q = 0; Q < 128; Q++) {
  let a, b, c; if ((Q >> 1 & 3) === 3 && !(Q >> 5 & 3)) { c = (Q & 1) << 2 | (Q >> 4 & 1 & ~Q) << 1 | Q >> 3 & 1 & ~Q; a = b = 4; } else {
    let C; if ((Q >> 1 & 3) === 3) { c = 4; C = (Q >> 3 & 3) << 3 | (~(Q >> 5) & 3) << 1 | Q & 1; } else { c = Q >> 5 & 3; C = Q & 31; }
    if ((C & 7) === 5) { b = 4; a = C >> 3; } else { b = C >> 3; a = C & 7; } }
  const i = a + b * 5 + c * 25; if (a < 5 && b < 5 && c < 5 && !QUINTS[i]) QUINTS[i] = Q;
}
const W4 = [0, 21, 43, 64], W32 = [], W12 = [], S12 = [], E40 = [], V40 = new Uint8Array(256);
for (let i = 0; i < 32; i++) { const v = i << 1 | i >> 4; W32.push(v > 32 ? v + 1 : v); }
{ const L = []; for (let t = 0; t < 3; t++) for (let m = 0; m < 4; m++) { const a = m & 1 ? 127 : 0, b = m >> 1, B = b << 6 | b << 2 | b; let T = t * 23 + B; T ^= a; T = a & 32 | T >> 2; L.push([T > 32 ? T + 1 : T, m, t]); }
  L.sort((x, y) => x[0] - y[0]); for (const l of L) { W12.push(l[0]); S12.push(l); } }
{ const L = []; for (let q = 0; q < 5; q++) for (let m = 0; m < 8; m++) { const a = m & 1 ? 511 : 0, b = m >> 1 & 1, c = m >> 2, B = c << 8 | b << 7 | c << 2 | b << 1 | c; let T = q * 26 + B; T ^= a; T = a & 128 | T >> 2; L.push([T, m, q]); }
  L.sort((x, y) => x[0] - y[0]); for (const l of L) E40.push(l); for (let v = 0; v < 256; v++) { let b = 0; for (let i = 1; i < 40; i++) if (Math.abs(L[i][0] - v) < Math.abs(L[b][0] - v)) b = i; V40[v] = b; } }
// the ends' other scales, 48 and 96 of them: [value, its bits, its three], and the nearest to each of 256
function scale(bits, C, B) {
  const L = [], V = new Uint8Array(256); for (let t = 0; t < 3; t++) for (let m = 0; m < 1 << bits; m++) { const A = m & 1 ? 511 : 0, T = t * C + B(m >> 1) ^ A; L.push([A & 128 | T >> 2, m, t]); }
  L.sort((x, y) => x[0] - y[0]); for (let v = 0; v < 256; v++) { let b = 0; for (let i = 1; i < L.length; i++) if (Math.abs(L[i][0] - v) < Math.abs(L[b][0] - v)) b = i; V[v] = b; }
  return { E: L, V: V, bits: bits };
}
// (and those that are whole bits: as many as there are, one behind the other)
function even(bits) { const L = [], V = new Uint8Array(256), n = (1 << bits) - 1; for (let m = 0; m <= n; m++) { let v = m, b = bits; while (b < 8) { v = v << bits | m; b += bits; } L.push([v >> b - 8, m]); } for (let v = 0; v < 256; v++) V[v] = Math.round(v * n / 255); return { E: L, V: V }; }
const W6 = [0, 12, 25, 39, 52, 64], S6 = [[0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 1, 2], [0, 1, 1], [0, 1, 0]], W8 = [0, 9, 18, 27, 37, 46, 55, 64], Q8 = even(3), Q16 = even(4);
const Q40 = { E: E40, V: V40 }, Q48 = scale(4, 22, (b) => b << 6 | b), Q96 = scale(5, 11, (b) => b << 5 | b >> 2);
// which pixels are whose, for every way there is to divide a block in two (each once)
const HALVES = [], HALF_ID = [];
{ const seen = new Set(); for (let id = 0; id < 1024; id++) {
  let p = id + 1024 >>> 0; p ^= p >>> 15; p = p - (p << 17) >>> 0; p = p + (p << 7) >>> 0; p = p + (p << 4) >>> 0; p ^= p >>> 5; p = p + (p << 16) >>> 0; p ^= p >>> 7; p ^= p >>> 3; p = (p ^ p << 6) >>> 0; p = (p ^ p >>> 17) >>> 0;
  const sq = (n) => { const v = p >>> n & 15; return v * v; }, s = id + 1024, h1 = s & 1 ? (s & 2 ? 4 : 5) : 5, h2 = s & 1 ? 5 : (s & 2 ? 4 : 5), s1 = sq(0) >> h1, s2 = sq(4) >> h2, s3 = sq(8) >> h1, s4 = sq(12) >> h2;
  let M = 0; for (let i = 0; i < 16; i++) { const x = (i & 3) << 1, y = i >> 2 << 1; if ((s1 * x + s2 * y + (p >>> 14) & 63) < (s3 * x + s4 * y + (p >>> 10) & 63)) M |= 1 << i; }
  if (!M || M === 65535 || seen.has(M) || seen.has(M ^ 65535)) continue; seen.add(M); HALVES.push(M); HALF_ID.push(id); } }
const BITS = new Uint8Array(65536); for (let i = 1; i < 65536; i++) BITS[i] = BITS[i >> 1] + (i & 1);

function astcEncode(px, w, h) {
  const bw = (w + 3) >> 2, bh = (h + 3) >> 2, out = new Uint8Array(bw * bh * 16), O = new DataView(out.buffer), word = new Uint32Array(4);
  const errs = new Uint32Array(1025), P = new Float32Array(48), W = new Uint8Array(16), E = new Int32Array(6), bestW = new Uint8Array(16), bestE = new Int32Array(12), tryW = new Uint8Array(16), tryE = new Int32Array(12);
  const A = new Float32Array(16), aW = new Uint8Array(16), bestA = new Uint8Array(16), both = new Uint8Array(32), aE = new Int32Array(2), M4 = new Float64Array(16), [mean, v4, u4, L0, L1, lo4, hi4, p4, x4] = [0, 0, 0, 0, 0, 0, 0, 0, 0].map(() => new Float64Array(4));
  let sum = 0;
  const say = function (e) { sum += e; errs[Math.min(1024, Math.sqrt(e / 48) * 16 | 0)]++; };
  const bit = function (at, v, n) { for (let i = 0; i < n; i++, at++) if (v >>> i & 1) word[at >> 5] |= 1 << (at & 31); };
  const back = function (at, v, n) { for (let i = 0; i < n; i++, at++) if (v >>> i & 1) word[127 - at >> 5] |= 1 << (127 - at & 31); };
  const ends = (v) => v < 0 ? 0 : v > 255 ? 255 : Math.round(v), own = (M, i) => M >> i & 1;
  /* THE LINE through the pixels of M and the two ends on it that suit its steps T best (Q: ends that may only be one of a scale).
     The ends into toE from `at` on, each pixel's step into toW; how far off it all is comes back */
  const line = function (M, T, Q, toE, at, toW) {
    let n = 0, mr = 0, mg = 0, mb = 0; for (let i = 0, k = 0; i < 16; i++, k += 3) if (own(M, i)) { n++; mr += P[k]; mg += P[k + 1]; mb += P[k + 2]; }
    mr /= n; mg /= n; mb /= n; let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
    for (let i = 0, k = 0; i < 16; i++, k += 3) if (own(M, i)) { const r = P[k] - mr, g = P[k + 1] - mg, b = P[k + 2] - mb; rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b; }
    let ar = rr, ag = rg, ab = rb; if (gg > rr && gg >= bb) { ar = rg; ag = gg; ab = gb; } else if (bb > rr) { ar = rb; ag = gb; ab = bb; }
    for (let i = 0; i < 5; i++) { const r = rr * ar + rg * ag + rb * ab, g = rg * ar + gg * ag + gb * ab, b = rb * ar + gb * ag + bb * ab, m = Math.max(Math.abs(r), Math.abs(g), Math.abs(b)) || 1; ar = r / m; ag = g / m; ab = b / m; }
    const l2 = ar * ar + ag * ag + ab * ab || 1; let lo = 1e9, hi = -1e9;
    for (let i = 0, k = 0; i < 16; i++, k += 3) if (own(M, i)) { const t = ((P[k] - mr) * ar + (P[k + 1] - mg) * ag + (P[k + 2] - mb) * ab) / l2; if (t < lo) lo = t; if (t > hi) hi = t; }
    if (ar + ag + ab < 0) { const t = lo; lo = hi; hi = t; }
    let a0 = mr + ar * lo, b0 = mr + ar * hi, a1 = mg + ag * lo, b1 = mg + ag * hi, a2 = mb + ab * lo, b2 = mb + ab * hi, best = 1e12; const last = T.length - 1;
    for (let turn = 0; turn < 4; turn++) {
      E[0] = ends(a0); E[1] = ends(b0); E[2] = ends(a1); E[3] = ends(b1); E[4] = ends(a2); E[5] = ends(b2);
      if (Q) for (let i = 0; i < 6; i++) E[i] = Q.E[Q.V[E[i]]][0];
      // (the brighter end second, or the card would take it for something else)
      if (E[1] + E[3] + E[5] < E[0] + E[2] + E[4]) for (let i = 0; i < 6; i += 2) { const t = E[i]; E[i] = E[i + 1]; E[i + 1] = t; }
      const lr = E[0], lg = E[2], lb = E[4], dr = E[1] - lr, dg = E[3] - lg, db = E[5] - lb, dd = dr * dr + dg * dg + db * db; let e = 0, aa = 0, ax = 0, xx = 0, p0 = 0, p1 = 0, p2 = 0, x0 = 0, x1 = 0, x2 = 0;
      for (let i = 0, k = 0; i < 16; i++, k += 3) if (own(M, i)) {
        const r = P[k] - lr, g = P[k + 1] - lg, b = P[k + 2] - lb, t = dd ? (r * dr + g * dg + b * db) / dd * 64 : 0;
        let q = t <= 0 ? 0 : t >= 64 ? last : Math.round(t / 64 * last); if (q < last && Math.abs(T[q + 1] - t) < Math.abs(T[q] - t)) q++; else if (q && Math.abs(T[q - 1] - t) < Math.abs(T[q] - t)) q--;
        const f = T[q] / 64, u = 1 - f, x = r - dr * f, y = g - dg * f, z = b - db * f; W[i] = q; e += x * x + y * y + z * z;
        aa += u * u; ax += u * f; xx += f * f; p0 += u * P[k]; p1 += u * P[k + 1]; p2 += u * P[k + 2]; x0 += f * P[k]; x1 += f * P[k + 1]; x2 += f * P[k + 2];
      }
      if (e >= best) break; best = e; for (let i = 0; i < 6; i++) toE[at + i] = E[i]; for (let i = 0; i < 16; i++) if (own(M, i)) toW[i] = W[i]; if (!e) break;
      const det = aa * xx - ax * ax; if (Math.abs(det) < 1e-6) break;
      a0 = (p0 * xx - x0 * ax) / det; b0 = (x0 * aa - p0 * ax) / det; a1 = (p1 * xx - x1 * ax) / det; b1 = (x1 * aa - p1 * ax) / det; a2 = (p2 * xx - x2 * ax) / det; b2 = (x2 * aa - p2 * ax) / det;
    }
    return best;
  };
  // the step of T nearest to t (0..64)
  const step = function (T, t) { const last = T.length - 1; let q = t <= 0 ? 0 : t >= 64 ? last : Math.round(t / 64 * last); if (q < last && Math.abs(T[q + 1] - t) < Math.abs(T[q] - t)) q++; else if (q && Math.abs(T[q - 1] - t) < Math.abs(T[q] - t)) q--; return q; };
  // the same line with the clearness for a fourth number: all sixteen pixels, twelve steps, ends of Q96
  const line4 = function (toE, toW) {
    const at = (i, c) => c < 3 ? P[i * 3 + c] : A[i]; mean.fill(0); M4.fill(0);
    for (let i = 0; i < 16; i++) for (let c = 0; c < 4; c++) mean[c] += at(i, c) / 16;
    for (let i = 0; i < 16; i++) for (let c = 0; c < 4; c++) for (let d = 0; d < 4; d++) M4[c * 4 + d] += (at(i, c) - mean[c]) * (at(i, d) - mean[d]);
    let top = 0; for (let c = 1; c < 4; c++) if (M4[c * 5] > M4[top * 5]) top = c;
    for (let c = 0; c < 4; c++) v4[c] = M4[top * 4 + c];
    for (let n = 0; n < 6; n++) { let m = 0; for (let c = 0; c < 4; c++) { let u = 0; for (let d = 0; d < 4; d++) u += M4[c * 4 + d] * v4[d]; u4[c] = u; m = Math.max(m, Math.abs(u)); } if (!m) break; for (let c = 0; c < 4; c++) v4[c] = u4[c] / m; }
    const l2 = v4[0] * v4[0] + v4[1] * v4[1] + v4[2] * v4[2] + v4[3] * v4[3] || 1; let lo = 1e9, hi = -1e9, best = 1e12;
    for (let i = 0; i < 16; i++) { let t = 0; for (let c = 0; c < 4; c++) t += (at(i, c) - mean[c]) * v4[c]; t /= l2; if (t < lo) lo = t; if (t > hi) hi = t; }
    for (let c = 0; c < 4; c++) { L0[c] = mean[c] + v4[c] * lo; L1[c] = mean[c] + v4[c] * hi; }
    for (let turn = 0; turn < 4; turn++) {
      for (let c = 0; c < 4; c++) { lo4[c] = Q96.E[Q96.V[ends(L0[c])]][0]; hi4[c] = Q96.E[Q96.V[ends(L1[c])]][0]; }
      // (the brighter end second, as above)
      if (hi4[0] + hi4[1] + hi4[2] < lo4[0] + lo4[1] + lo4[2]) for (let c = 0; c < 4; c++) { const t = lo4[c]; lo4[c] = hi4[c]; hi4[c] = t; }
      let dd = 0, e = 0, aa = 0, ax = 0, xx = 0; p4.fill(0); x4.fill(0); for (let c = 0; c < 4; c++) dd += (hi4[c] - lo4[c]) * (hi4[c] - lo4[c]) * (c < 3 ? 1 : 3);
      for (let i = 0; i < 16; i++) {
        let t = 0; if (dd) { for (let c = 0; c < 4; c++) t += (at(i, c) - lo4[c]) * (hi4[c] - lo4[c]) * (c < 3 ? 1 : 3); t = t / dd * 64; }
        const q = step(W12, t), f = W12[q] / 64, u = 1 - f; W[i] = q; aa += u * u; ax += u * f; xx += f * f;
        for (let c = 0; c < 4; c++) { const w = at(i, c), o = w - lo4[c] * u - hi4[c] * f; e += o * o * (c < 3 ? 1 : 3); p4[c] += u * w; x4[c] += f * w; }
      }
      if (e >= best) break; best = e; for (let c = 0; c < 4; c++) { toE[c * 2] = lo4[c]; toE[c * 2 + 1] = hi4[c]; } toW.set(W); if (!e) break;
      const det = aa * xx - ax * ax; if (Math.abs(det) < 1e-6) break;
      for (let c = 0; c < 4; c++) { L0[c] = (p4[c] * xx - x4[c] * ax) / det; L1[c] = (x4[c] * aa - p4[c] * ax) / det; }
    }
    return best;
  };
  // one number alone: the steps of T between two ends of Q, every `by`th of X from the first on. The ends into aE, the steps into toW
  const veil = function (X, by, T, Q, toW) {
    let lo = 255, hi = 0, best = 1e12; for (let i = 0; i < 16; i++) { const v = X[i * by]; if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let turn = 0; turn < 4; turn++) {
      const a = Q.E[Q.V[ends(lo)]][0], b = Q.E[Q.V[ends(hi)]][0], d = b - a; let e = 0, aa = 0, ax = 0, xx = 0, p = 0, x = 0;
      for (let i = 0; i < 16; i++) { const v = X[i * by], q = d ? step(T, (v - a) / d * 64) : 0, f = T[q] / 64, u = 1 - f, o = v - a * u - b * f; W[i] = q; e += o * o; aa += u * u; ax += u * f; xx += f * f; p += u * v; x += f * v; }
      if (e >= best) break; best = e; aE[0] = a; aE[1] = b; toW.set(W); if (!e) break;
      const det = aa * xx - ax * ax; if (Math.abs(det) < 1e-6) break; lo = (p * xx - x * ax) / det; hi = (x * aa - p * ax) / det;
    }
    return best;
  };
  // one colour and darker ones of it, six steps: the colour and how dark the other end is, of Q16, into toE
  const shade = function (toE, toW) {
    let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0, best = 1e12, k0 = 1e9, k1 = 0, r = 0, g = 0, b = 0;
    for (let k = 0; k < 48; k += 3) { const x = P[k], y = P[k + 1], z = P[k + 2]; rr += x * x; rg += x * y; rb += x * z; gg += y * y; gb += y * z; bb += z * z; r += x; g += y; b += z; }
    for (let i = 0; i < 6; i++) { const x = rr * r + rg * g + rb * b, y = rg * r + gg * g + gb * b, z = rb * r + gb * g + bb * b, m = Math.max(x, y, z); if (!m) break; r = x / m; g = y / m; b = z / m; }
    const l2 = r * r + g * g + b * b || 1; for (let k = 0; k < 48; k += 3) { const t = (P[k] * r + P[k + 1] * g + P[k + 2] * b) / l2; if (t < k0) k0 = t; if (t > k1) k1 = t; }
    r *= k1; g *= k1; b *= k1; const dark = Q16.E[Q16.V[ends(k1 ? k0 / k1 * 256 : 0)]][0];
    for (let turn = 0; turn < 4; turn++) {
      const R = Q16.E[Q16.V[ends(r)]][0], G = Q16.E[Q16.V[ends(g)]][0], B = Q16.E[Q16.V[ends(b)]][0], r0 = R * dark >> 8, g0 = G * dark >> 8, b0 = B * dark >> 8, dr = R - r0, dg = G - g0, db = B - b0, dd = dr * dr + dg * dg + db * db; let e = 0, ff = 0; r = g = b = 0;
      for (let i = 0, k = 0; i < 16; i++, k += 3) {
        const x = P[k] - r0, y = P[k + 1] - g0, z = P[k + 2] - b0, q = dd ? step(W6, (x * dr + y * dg + z * db) / dd * 64) : 0, f = W6[q] / 64, u = x - dr * f, v = y - dg * f, w = z - db * f, h = f + (1 - f) * dark / 256; W[i] = q; e += u * u + v * v + w * w;
        ff += h * h; r += h * P[k]; g += h * P[k + 1]; b += h * P[k + 2];
      }
      if (e >= best) break; best = e; toE[0] = R; toE[1] = G; toE[2] = B; toE[3] = dark; toW.set(W); if (!e || !ff) break; r /= ff; g /= ff; b /= ff;
    }
    return best;
  };
  // eight ends of a scale with threes in it, from bit 17 on: five share eight bits, the last three the first five of theirs
  const eight = function (Q, v) {
    for (let i = 0, o = 17; i < 8; i += 5) { let T = 0, f = 1; const n = Math.min(5, 8 - i); for (let j = 0; j < n; j++, f *= 3) T += Q.E[Q.V[v[i + j]]][2] * f; T = TRITS[T];
      for (let j = 0; j < n; j++) { bit(o, Q.E[Q.V[v[i + j]]][1], Q.bits); o += Q.bits; const k = j === 2 || j === 4 ? 1 : 2; bit(o, T & (1 << k) - 1, k); T >>= k; o += k; } }
  };
  const threes = function (w, S, bits) {        // steps with a three in each, from the far end
    for (let i = 0, o = 0; i < w.length; i += 5) { let T = 0, f = 1; const n = Math.min(5, w.length - i); for (let j = 0; j < n; j++, f *= 3) T += S[w[i + j]][2] * f; T = TRITS[T];
      for (let j = 0; j < n; j++) { back(o, S[w[i + j]][1], bits); o += bits; const k = j === 2 || j === 4 ? 1 : 2; back(o, T, k); T >>= k; o += k; } }
  };
  // the pixels in two heaps, by how near they are to each other
  const heaps = function () {
    let far = 0, a = 0, b = 0; for (let t = 0; t < 2; t++) { far = -1; a = b; for (let i = 0; i < 16; i++) { const x = P[i * 3] - P[a * 3], y = P[i * 3 + 1] - P[a * 3 + 1], z = P[i * 3 + 2] - P[a * 3 + 2], d = x * x + y * y + z * z; if (d > far) { far = d; b = i; } } }
    let c0 = P[a * 3], c1 = P[a * 3 + 1], c2 = P[a * 3 + 2], d0 = P[b * 3], d1 = P[b * 3 + 1], d2 = P[b * 3 + 2], M = 0;
    for (let t = 0; t < 3; t++) { M = 0; let n = 0, r = 0, g = 0, q = 0, R = 0, G = 0, Q = 0;
      for (let k = 0, i = 0; i < 16; i++, k += 3) { const x = P[k], y = P[k + 1], z = P[k + 2]; if ((x - d0) * (x - d0) + (y - d1) * (y - d1) + (z - d2) * (z - d2) < (x - c0) * (x - c0) + (y - c1) * (y - c1) + (z - c2) * (z - c2)) { M |= 1 << i; n++; R += x; G += y; Q += z; } else { r += x; g += y; q += z; } }
      if (!n || n === 16) break; c0 = r / (16 - n); c1 = g / (16 - n); c2 = q / (16 - n); d0 = R / n; d1 = G / n; d2 = Q / n; }
    return M;
  };
  for (let by = 0, at = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, at += 16) {
    let same = true, grey = true, clear = false; const first = (by * 4 * w + bx * 4) * 4;
    for (let y = 0, k = 0; y < 4; y++) { const yy = Math.min(h - 1, by * 4 + y) * w; for (let x = 0; x < 4; x++, k += 3) {
      const o = (yy + Math.min(w - 1, bx * 4 + x)) * 4, r = px[o], g = px[o + 1], b = px[o + 2];
      if ((A[k / 3] = px[o + 3]) !== 255) clear = true;
      if (r !== px[first] || g !== px[first + 1] || b !== px[first + 2] || px[o + 3] !== px[first + 3]) same = false; if (r !== g || g !== b) grey = false;
      P[k] = r; P[k + 1] = g; P[k + 2] = b;
    } }
    if (same) { O.setUint32(at, 0xfcfdffff); O.setUint32(at + 4, 0xffffffff); for (let c = 0; c < 3; c++) O.setUint16(at + 8 + c * 2, px[first + c] * 257, true); O.setUint16(at + 14, px[first + 3] * 257, true); say(0); continue; }
    if (clear) {
      // (way: 0 one line for all four; 1 two lines, four steps; 2 a colour and its darker ones, six; 3 grey, eight)
      let e = line4(bestE, bestW), way = 0; word.fill(0);
      const better = function (q, n, a) { if (q >= e) return; e = q; way = n; bestE.set(tryE); bestW.set(tryW); bestE[a] = aE[0]; bestE[a + 1] = aE[1]; bestA.set(aW); };
      if (e) better(line(65535, W4, Q48, tryE, 0, tryW) + veil(A, 1, W4, Q48, aW) * 3, 1, 6);
      if (e) better(shade(tryE, tryW) + veil(A, 1, W6, Q16, aW) * 3, 2, 4);
      if (e && grey) { const q = veil(P, 3, W8, Q8, tryW) * 3; tryE[0] = aE[0]; tryE[1] = aE[1]; better(q + veil(A, 1, W8, Q8, aW) * 3, 3, 2); }
      say(e);
      if (!way) { bit(0, 0x251 | 12 << 13, 17); eight(Q96, bestE); threes(bestW, S12, 2); }
      else {
        for (let i = 0; i < 16; i++) { both[i * 2] = bestW[i]; both[i * 2 + 1] = bestA[i]; }
        if (way === 1) { bit(0, 0x442 | 12 << 13, 17); eight(Q48, bestE); bit(62, 3, 2); for (let i = 0; i < 32; i++) back(i * 2, both[i], 2); }
        else if (way === 2) { bit(0, 0x443 | 10 << 13, 17); for (let i = 0; i < 6; i++) bit(17 + i * 4, Q16.V[bestE[i]], 4); bit(42, 3, 2); threes(both, S6, 1); }
        else { bit(0, 0x453 | 4 << 13, 17); for (let i = 0; i < 4; i++) bit(17 + i * 3, Q8.V[bestE[i]], 3); bit(30, 3, 2); for (let i = 0; i < 32; i++) back(i * 3, both[i], 3); }
      }
      for (let i = 0; i < 4; i++) O.setUint32(at + i * 4, word[i], true); continue;
    }
    let e = line(65535, grey ? W32 : W12, null, bestE, 0, bestW), id = -1, half = 0;
    if (!grey && e > 150) {
      const M = heaps(); let c0 = -1, c1 = -1, c2 = -1, c3 = -1, d0 = 99, d1 = 99, d2 = 99, d3 = 99;
      for (let i = 0; i < HALVES.length; i++) { const n = BITS[HALVES[i] ^ M], d = n > 8 ? 16 - n : n; if (d < d0) { d3 = d2; c3 = c2; d2 = d1; c2 = c1; d1 = d0; c1 = c0; d0 = d; c0 = i; } else if (d < d1) { d3 = d2; c3 = c2; d2 = d1; c2 = c1; d1 = d; c1 = i; } else if (d < d2) { d3 = d2; c3 = c2; d2 = d; c2 = i; } else if (d < d3) { d3 = d; c3 = i; } }
      for (const c of [c0, c1, c2, c3]) { const H = HALVES[c]; let q = line(65535 ^ H, W4, Q40, tryE, 0, tryW); if (q < e) q += line(H, W4, Q40, tryE, 6, tryW); if (q < e) { e = q; id = HALF_ID[c]; half = H; bestE.set(tryE); bestW.set(tryW); } }
    }
    say(e); word.fill(0);
    if (id >= 0) {
      bit(0, 0x42 | 1 << 11, 13); bit(13, id, 10); bit(25, 8, 4);
      for (let g = 0, o = 29; g < 12; g += 3) { const a = E40[V40[bestE[g]]], b = E40[V40[bestE[g + 1]]], c = E40[V40[bestE[g + 2]]], Q = QUINTS[a[2] + b[2] * 5 + c[2] * 25]; bit(o, a[1] | (Q & 7) << 3, 6); bit(o + 6, b[1] | (Q >> 3 & 3) << 3, 5); bit(o + 11, c[1] | (Q >> 5) << 3, 5); o += 16; }
      for (let i = 0; i < 16; i++) back(i * 2, bestW[i], 2);
    } else if (grey) { bit(0, 0x253, 17); bit(17, bestE[0], 8); bit(25, bestE[1], 8); for (let i = 0; i < 16; i++) back(i * 5, bestW[i], 5); }
    else {
      bit(0, 0x251 | 8 << 13, 17); for (let i = 0; i < 6; i++) bit(17 + i * 8, bestE[i], 8);
      threes(bestW, S12, 2);
    }
    for (let i = 0; i < 4; i++) O.setUint32(at + i * 4, word[i], true);
  }
  let left = Math.ceil(bw * bh / 1000), i = 1024; for (; i > 0; i--) { left -= errs[i]; if (left <= 0) break; }
  return { data: out, rms: Math.sqrt(sum / (bw * bh * 48)), worst: i / 16 };
}
// sent: { page, at, n, all }, the whole picture and then its smaller ones, one behind the other, a page at a time (all: bytes of it);
// then asked: { id, sizes: [[w, h], ...] }. Said: { id, got } or { id }
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) { let px = null; self.onmessage = function (e) {
  const Q = e.data, got = []; let at = 0;
  if (Q.page) { if (!Q.at) px = new ArrayBuffer(Q.all); new Uint8Array(px, Q.at, Q.n).set(new Uint8Array(Q.page, 0, Q.n)); return; }
  const P = px; px = null;
  for (const s of Q.sizes) {
    const n = s[0] * s[1] * 4, r = astcEncode(new Uint8Array(P, at, n), s[0], s[1]); at += n;
    const L = got.length;      // (what is seen from afar may be off by a little more: a whole shoe is ten pixels of the fourth)
    if (s[0] * s[1] > 1023 && (r.rms > (L ? L < 3 ? 3.5 : 5.5 : 2.5) || r.worst > (L ? L < 3 ? 20 : 21 : 17))) { self.postMessage({ id: Q.id }); return; }
    got.push(r.data);
  }
  self.postMessage({ id: Q.id, got: got }, got.map(function (a) { return a.buffer; }));
}; }

/* PICTURES FOR A PHONE'S CARD, A QUARTER OF THE SIZE (core/texfree.js, WHAT LIES THERE LIES SMALL).
   Sixteen pixels in sixteen bytes (ASTC 4x4) where they took sixty-four. A block is a line of colours, two ends and twelve steps
   between them; one with more in it than a line is two of them, each with its own pixels and four steps; a grey one has thirty-two.
   Every block says how far it is off, and a picture that would be seen to differ is not sent back: it stays as it is.
     astcEncode(px, w, h) -> { data, rms, worst }, null when it can be seen through somewhere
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
  let sum = 0;
  const say = function (e) { sum += e; errs[Math.min(1024, Math.sqrt(e / 48) * 16 | 0)]++; };
  const bit = function (at, v, n) { for (let i = 0; i < n; i++, at++) if (v >>> i & 1) word[at >> 5] |= 1 << (at & 31); };
  const back = function (at, v, n) { for (let i = 0; i < n; i++, at++) if (v >>> i & 1) word[127 - at >> 5] |= 1 << (127 - at & 31); };
  const ends = (v) => v < 0 ? 0 : v > 255 ? 255 : Math.round(v), own = (M, i) => M >> i & 1;
  /* THE LINE through the pixels of M and the two ends on it that suit its steps T best (coarse: ends that may be only one of forty).
     The ends into toE from `at` on, each pixel's step into toW; how far off it all is comes back */
  const line = function (M, T, coarse, toE, at, toW) {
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
      if (coarse) for (let i = 0; i < 6; i++) E[i] = E40[V40[E[i]]][0];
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
    let same = true, grey = true; const first = (by * 4 * w + bx * 4) * 4;
    for (let y = 0, k = 0; y < 4; y++) { const yy = Math.min(h - 1, by * 4 + y) * w; for (let x = 0; x < 4; x++, k += 3) {
      const o = (yy + Math.min(w - 1, bx * 4 + x)) * 4, r = px[o], g = px[o + 1], b = px[o + 2];
      if (px[o + 3] !== 255) return null;
      if (r !== px[first] || g !== px[first + 1] || b !== px[first + 2]) same = false; if (r !== g || g !== b) grey = false;
      P[k] = r; P[k + 1] = g; P[k + 2] = b;
    } }
    if (same) { O.setUint32(at, 0xfcfdffff); O.setUint32(at + 4, 0xffffffff); for (let c = 0; c < 3; c++) O.setUint16(at + 8 + c * 2, px[first + c] * 257, true); O.setUint16(at + 14, 65535, true); say(0); continue; }
    let e = line(65535, grey ? W32 : W12, false, bestE, 0, bestW), id = -1, half = 0;
    if (!grey && e > 150) {
      const M = heaps(); let c0 = -1, c1 = -1, c2 = -1, c3 = -1, d0 = 99, d1 = 99, d2 = 99, d3 = 99;
      for (let i = 0; i < HALVES.length; i++) { const n = BITS[HALVES[i] ^ M], d = n > 8 ? 16 - n : n; if (d < d0) { d3 = d2; c3 = c2; d2 = d1; c2 = c1; d1 = d0; c1 = c0; d0 = d; c0 = i; } else if (d < d1) { d3 = d2; c3 = c2; d2 = d1; c2 = c1; d1 = d; c1 = i; } else if (d < d2) { d3 = d2; c3 = c2; d2 = d; c2 = i; } else if (d < d3) { d3 = d; c3 = i; } }
      for (const c of [c0, c1, c2, c3]) { const H = HALVES[c]; let q = line(65535 ^ H, W4, true, tryE, 0, tryW); if (q < e) q += line(H, W4, true, tryE, 6, tryW); if (q < e) { e = q; id = HALF_ID[c]; half = H; bestE.set(tryE); bestW.set(tryW); } }
    }
    say(e); word.fill(0);
    if (id >= 0) {
      bit(0, 0x42 | 1 << 11, 13); bit(13, id, 10); bit(25, 8, 4);
      for (let g = 0, o = 29; g < 12; g += 3) { const a = E40[V40[bestE[g]]], b = E40[V40[bestE[g + 1]]], c = E40[V40[bestE[g + 2]]], Q = QUINTS[a[2] + b[2] * 5 + c[2] * 25]; bit(o, a[1] | (Q & 7) << 3, 6); bit(o + 6, b[1] | (Q >> 3 & 3) << 3, 5); bit(o + 11, c[1] | (Q >> 5) << 3, 5); o += 16; }
      for (let i = 0; i < 16; i++) back(i * 2, bestW[i], 2);
    } else if (grey) { bit(0, 0x253, 17); bit(17, bestE[0], 8); bit(25, bestE[1], 8); for (let i = 0; i < 16; i++) back(i * 5, bestW[i], 5); }
    else {
      bit(0, 0x251 | 8 << 13, 17); for (let i = 0; i < 6; i++) bit(17 + i * 8, bestE[i], 8);
      for (let i = 0, o = 0; i < 16; i += 5) { let T = 0, f = 1; const n = Math.min(5, 16 - i); for (let j = 0; j < n; j++, f *= 3) T += S12[bestW[i + j]][2] * f; T = TRITS[T];
        for (let j = 0; j < n; j++) { back(o, S12[bestW[i + j]][1], 2); o += 2; const k = j === 2 || j === 4 ? 1 : 2; back(o, T, k); T >>= k; o += k; } }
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
    if (!r || s[0] * s[1] > 1023 && (r.rms > (L ? L < 3 ? 3.5 : 5.5 : 2.5) || r.worst > (L ? L < 3 ? 20 : 21 : 17))) { self.postMessage({ id: Q.id }); return; }
    got.push(r.data);
  }
  self.postMessage({ id: Q.id, got: got }, got.map(function (a) { return a.buffer; }));
}; }

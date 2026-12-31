/* PICTURES FOR A PHONE'S CARD, A QUARTER OF THE SIZE (core/texfree.js, THE CARD'S SHELF).
   Sixteen pixels in sixteen bytes (ASTC 4x4) where they took sixty-four. Every block says how far it is off, and a picture
   that would be seen to differ is not sent back: it stays as it is. Used as a worker, and by node to be looked at.
     astcEncode(px, w, h) -> { data, rms, worst }   rms: of all, worst: of the worst block in a thousand, in levels of 255 */
"use strict";
const astcW3 = [0, 9, 18, 27, 37, 46, 55, 64], astcW5 = [];
for (let i = 0; i < 32; i++) { const v = i << 1 | i >> 4; astcW5.push(v > 32 ? v + 1 : v); }
function astcEncode(px, w, h) {
  const bw = (w + 3) >> 2, bh = (h + 3) >> 2, out = new Uint8Array(bw * bh * 16), O = new DataView(out.buffer);
  const errs = new Uint32Array(1025), P = new Float32Array(48), W = new Uint8Array(16), Wb = new Uint8Array(16), E = new Int32Array(6), Eb = new Int32Array(6);
  let sum = 0, opaque = true;
  const say = function (at, e) { sum += e; errs[Math.min(1024, Math.sqrt(e / 48) * 16 | 0)]++; };
  // how far off it is with these two ends; the nearest step for each pixel into W
  const fit = function (T, n) {
    const lr = E[0], lg = E[2], lb = E[4], dr = E[1] - lr, dg = E[3] - lg, db = E[5] - lb, dd = dr * dr + dg * dg + db * db; let e = 0;
    for (let i = 0, k = 0; i < 16; i++, k += 3) {
      const r = P[k] - lr, g = P[k + 1] - lg, b = P[k + 2] - lb, t = dd ? (r * dr + g * dg + b * db) / dd : 0;
      const q = t <= 0 ? 0 : t >= 1 ? n - 1 : Math.round(t * (n - 1)), f = T[q] / 64, x = r - dr * f, y = g - dg * f, z = b - db * f;
      W[i] = q; e += x * x + y * y + z * z;
    }
    return e;
  };
  const ends = (v) => v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  for (let by = 0, at = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, at += 16) {
    let mr = 0, mg = 0, mb = 0, same = true, grey = true; const first = (Math.min(h - 1, by * 4) * w + Math.min(w - 1, bx * 4)) * 4;
    for (let y = 0, k = 0; y < 4; y++) { const yy = Math.min(h - 1, by * 4 + y) * w; for (let x = 0; x < 4; x++, k += 3) {
      const o = (yy + Math.min(w - 1, bx * 4 + x)) * 4, r = px[o], g = px[o + 1], b = px[o + 2];
      if (px[o + 3] !== 255) opaque = false;
      if (r !== px[first] || g !== px[first + 1] || b !== px[first + 2]) same = false; if (r !== g || g !== b) grey = false;
      P[k] = r; P[k + 1] = g; P[k + 2] = b; mr += r; mg += g; mb += b;
    } }
    if (!opaque) return null;
    if (same) { O.setUint32(at, 0xfcfdffff); O.setUint32(at + 4, 0xffffffff); for (let c = 0; c < 3; c++) O.setUint16(at + 8 + c * 2, px[first + c] * 257, true); O.setUint16(at + 14, 65535, true); say(at, 0); continue; }
    // the line through its colours
    mr /= 16; mg /= 16; mb /= 16; let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
    for (let k = 0; k < 48; k += 3) { const r = P[k] - mr, g = P[k + 1] - mg, b = P[k + 2] - mb; rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b; }
    let ar = rr, ag = rg, ab = rb; if (gg > rr && gg >= bb) { ar = rg; ag = gg; ab = gb; } else if (bb > rr) { ar = rb; ag = gb; ab = bb; }
    for (let i = 0; i < 6; i++) { const r = rr * ar + rg * ag + rb * ab, g = rg * ar + gg * ag + gb * ab, b = rb * ar + gb * ag + bb * ab, m = Math.max(Math.abs(r), Math.abs(g), Math.abs(b)) || 1; ar = r / m; ag = g / m; ab = b / m; }
    const l2 = ar * ar + ag * ag + ab * ab || 1; let lo = 1e9, hi = -1e9;
    for (let k = 0; k < 48; k += 3) { const t = ((P[k] - mr) * ar + (P[k + 1] - mg) * ag + (P[k + 2] - mb) * ab) / l2; if (t < lo) lo = t; if (t > hi) hi = t; }
    // grey: one number an end, and thirty-two steps. Else three numbers an end, and eight
    const T = grey ? astcW5 : astcW3, n = T.length;
    E[0] = ends(mr + ar * lo); E[1] = ends(mr + ar * hi); E[2] = ends(mg + ag * lo); E[3] = ends(mg + ag * hi); E[4] = ends(mb + ab * lo); E[5] = ends(mb + ab * hi);
    let best = 1e12;
    for (let turn = 0; turn < 4; turn++) {
      const e = fit(T, n); if (e >= best) break; best = e; Eb.set(E); Wb.set(W); if (!e) break;
      // the two ends that suit these steps best
      let aa = 0, ax = 0, xx = 0, a0 = 0, a1 = 0, a2 = 0, x0 = 0, x1 = 0, x2 = 0;
      for (let i = 0, k = 0; i < 16; i++, k += 3) { const f = T[W[i]] / 64, g = 1 - f; aa += g * g; ax += g * f; xx += f * f; a0 += g * P[k]; a1 += g * P[k + 1]; a2 += g * P[k + 2]; x0 += f * P[k]; x1 += f * P[k + 1]; x2 += f * P[k + 2]; }
      const det = aa * xx - ax * ax; if (Math.abs(det) < 1e-6) break;
      E[0] = ends((a0 * xx - x0 * ax) / det); E[1] = ends((x0 * aa - a0 * ax) / det); E[2] = ends((a1 * xx - x1 * ax) / det); E[3] = ends((x1 * aa - a1 * ax) / det); E[4] = ends((a2 * xx - x2 * ax) / det); E[5] = ends((x2 * aa - a2 * ax) / det);
    }
    say(at, best);
    // (the brighter end second, or the card would take it for something else)
    const turned = grey ? Eb[1] < Eb[0] : Eb[1] + Eb[3] + Eb[5] < Eb[0] + Eb[2] + Eb[4], a = turned ? 1 : 0, z = 1 - a, bits = grey ? 5 : 3;
    const mode = grey ? 0x253 : 0x053, head = grey ? mode : mode | 8 << 13;
    let v0 = head, v1 = 0, sh = 17; const N = grey ? 2 : 6;
    for (let i = 0; i < N; i++, sh += 8) { const v = Eb[i & 6 | (i & 1 ? z : a)]; if (sh < 32) { v0 |= v << sh; if (sh > 24) v1 |= v >>> (32 - sh); } else v1 |= v << (sh - 32) ; }
    let v2 = 0, v3 = 0, v1b = 0;
    if (!grey) v2 = Eb[4 | z] >>> 7 & 1 ? 0 : 0;
    // six numbers end at the sixty-fifth bit
    O.setUint32(at, v0, true);
    if (!grey) v2 |= Eb[4 | z] >>> 7;
    for (let i = 0, q = 127; i < 16; i++) { const s = turned ? n - 1 - Wb[i] : Wb[i]; for (let j = 0; j < bits; j++, q--) if (s >>> j & 1) { if (q >= 96) v3 |= 1 << (q - 96); else if (q >= 64) v2 |= 1 << (q - 64); else v1b |= 1 << (q - 32); } }
    O.setUint32(at + 4, v1 | v1b, true); O.setUint32(at + 8, v2, true); O.setUint32(at + 12, v3, true);
  }
  let left = Math.ceil(bw * bh / 1000), i = 1024; for (; i > 0; i--) { left -= errs[i]; if (left <= 0) break; }
  return { data: out, rms: Math.sqrt(sum / (bw * bh * 48)), worst: i / 16 };
}
// asked: { id, px, sizes: [[w, h], ...] }, the whole picture first and then its smaller ones, one behind the other. Said: { id, got } or { id }
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) self.onmessage = function (e) {
  const Q = e.data, got = []; let at = 0;
  for (const s of Q.sizes) {
    const n = s[0] * s[1] * 4, r = astcEncode(new Uint8Array(Q.px, at, n), s[0], s[1]); at += n;
    if (!r || got.length < 3 && (r.rms > 2.5 || r.worst > 17)) { self.postMessage({ id: Q.id }); return; }
    got.push(r.data);
  }
  self.postMessage({ id: Q.id, got: got }, got.map(function (a) { return a.buffer; }));
};

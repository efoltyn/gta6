/* ============================================================
   core/heldpack.js — WHAT NOBODY READS IS HELD PACKED (phones and tablets).

   iOS can reclaim a page under pressure. The limit depends on the device and current load. After two trips across the
   country it held 396 MB of arrays, against 123 MB on the graphics card (weighed
   20 Dec 2026): walls and rooms that had never been drawn, and second copies of what
   the card already had, kept in case a ray or a collapse asked for them. They are
   boxes, mostly: the same twenty-four corners, normals and colours over and over.
   Packed they take a seventh of the room, and they open faster than the
   card takes them (hundreds of MB a second). The packed ones lie one behind the other in a
   few large shelves (WHERE THE PACKED BYTES LIE, below), and who is packed is a number.

   So an array nobody has read for a while is packed, and whoever reads `.array` gets
   it back, whole, there and then: a ray, a cut, a collapse, three's own upload. No
   reader has to know. Two things are certain by construction:
     · Nothing is ever fetched back from the card here.
     · WHO KEPT THE ARRAY IN HIS OWN HAND KEEPS THE TRUTH. A pool's owner that writes
       into the array he made (lamps, decals, cars) is found by a weak reference: while
       anybody holds it, it is that array that comes back, with all he wrote, and no copy.

   The door is core/batch.js's (GO_ARRAY, the arrays that live on the card alone):
   one `array` for all three, here, packed, or on the card.

   THE SAME FOR WHAT THE CARD HAS. An array used to be thrown away once the card had it
   and fetched back when somebody asked, which waits for the card. Now it is packed
   instead (after): a fifth of its size, and nobody waits for anything. And so the card
   need not keep what nobody draws (leave): what has not been drawn for a while, and is
   not standing in front of you, leaves it, and its next draw sends it again.

   It walks the scene and the parked districts a little every frame, and adds up what
   it meets: CBZ.memory, the one number the game can watch (see WHAT IT COMES TO).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.held) return;
  const CFG = CBZ.CONFIG = CBZ.CONFIG || {};
  if (CFG.HELD_PACKED == null) CFG.HELD_PACKED = true;
  const MIN = 2048;                    // bytes: under this the paper weighs more than the present
  const CHUNK = 32768;                 // bytes packed in one go, at most: always whole corners (the packer's `chunk`)
  const REST = 600;                    // frames unread before an unseen array is packed
  const STATIC = 35044;
  const S = { packed: 0, opened: 0, openMs: 0, packMs: 0, inHand: 0, readied: 0 };

  /* ---- the packing ---------------------------------------------------------------
     Two steps. First a shape's numbers are written down by what comes back: of a box's twenty-four corners every x is one of
     two, and a street is the same few corners over and over. So each corner says how many corners back the same one stood, or
     each of its numbers does, and only what is new is a number (CORNERS, below). Then bytes seen before are named by how far
     back they stand, as LZ4 does it, and that is quick to open. Other ways to write the numbers down (as they are, as
     differences, byte by byte) are tried beside it, and each piece takes the one that came out smallest. Not a bit is lost. */
  // (closed in itself, not a name from outside: its own text is what the worker below runs)
  function packer(CHUNK) {
    const HB = 13, HT = new Int32Array(1 << HB), MOST = CHUNK * 3, CORNERS = 65;
    const OUT = new Uint8Array(MOST + 1024), ALT = new Uint8Array(MOST + 1024), lanes = new Uint8Array(MOST);
    const P = { out: OUT };              // (out: where `piece` left it)
    let wr = 0;
    function rest(o, r) { while (r >= 255) { o[wr++] = 255; r -= 255; } o[wr++] = r; }
    // a run of bytes as they are (s[a .. a + L]), then M more that stood d back. M 0: the last
    function token(s, o, a, L, M, d) {
      const m = M ? M - 4 : 0;
      o[wr++] = (L < 15 ? L : 15) << 4 | (m < 15 ? m : 15);
      if (L >= 15) rest(o, L - 15);
      if (L > 48) { o.set(s.subarray(a, a + L), wr); wr += L; } else for (let k = 0; k < L; k++) o[wr++] = s[a + k];
      if (!M) return;
      o[wr++] = d & 255; o[wr++] = d >> 8;
      if (m >= 15) rest(o, m - 15);
    }
    // s[0 .. n] into o from w on: where it ends
    function pack(s, n, o, w) {
      const end = n - 5; let i = 0, a = 0, miss = 0;
      wr = w; HT.fill(-1);
      while (i < end) {
        const v = s[i] | s[i + 1] << 8 | s[i + 2] << 16 | s[i + 3] << 24, h = Math.imul(v, 0x9E3779B1) >>> (32 - HB), c = HT[h];
        HT[h] = i;
        if (c >= 0 && i - c < 65536 && s[c] === s[i] && s[c + 1] === s[i + 1] && s[c + 2] === s[i + 2] && s[c + 3] === s[i + 3]) {
          let l = 4; while (i + l < n && s[c + l] === s[i + l]) l++;
          token(s, o, a, i - a, l, i - c);
          i += l; a = i; miss = 0;
        } else i += 1 + (miss++ >> 5);
      }
      token(s, o, a, n - a, 0, 0);
      return wr;
    }
    /* THE SAME, WITH TIME TO LOOK (the other thread has it): every place is asked for the longest match of the last twelve like
       it, and then, from the end backwards, what the cheapest way through is. A tenth smaller, and it opens as fast. */
    let D = null;
    function packWell(s, n, o, w) {
      if (!D) D = { chain: new Int32Array(MOST), len: new Int32Array(MOST + 1), off: new Int32Array(MOST + 1), cost: new Int32Array(MOST + 2), take: new Int32Array(MOST + 1) };
      const chain = D.chain, len = D.len, off = D.off, cost = D.cost, take = D.take, end = n - 5;
      HT.fill(-1);
      for (let i = 0; i < n; i++) {
        len[i] = 0; if (i >= end) continue;
        const v = s[i] | s[i + 1] << 8 | s[i + 2] << 16 | s[i + 3] << 24, h = Math.imul(v, 0x9E3779B1) >>> (32 - HB);
        let c = HT[h], l = 0, d = 0;
        chain[i] = c; HT[h] = i;
        if (i && len[i - 1] > 64) { len[i] = len[i - 1] - 1; off[i] = off[i - 1]; continue; }      // (inside a long run: nothing better to find)
        for (let t = 12; c >= 0 && t > 0 && i - c < 65536; t--, c = chain[c]) {
          if (s[c + l] !== s[i + l]) continue;
          let k = 0; while (i + k < n && s[c + k] === s[i + k]) k++;
          if (k > l) { l = k; d = i - c; if (i + l >= n) break; }
        }
        if (l >= 4) { len[i] = l; off[i] = d; }
      }
      cost[n] = 0;
      for (let i = n - 1; i >= 0; i--) {
        let m = cost[i + 1] + 1, k = 1; const l = len[i];
        for (let q = l, t = 6; q >= 4 && t > 0; q--, t--) { const c = cost[i + q] + 3 + (q >= 19 ? 1 + ((q - 19) / 255 | 0) : 0); if (c < m) { m = c; k = q; } }
        cost[i] = m; take[i] = k;
      }
      wr = w; let a = 0;
      for (let i = 0; i < n;) { const k = take[i]; if (k > 1) { token(s, o, a, i - a, k, off[i]); i += k; a = i; } else i++; }
      token(s, o, a, n - a, 0, 0);
      return wr;
    }
    // the numbers of a as whole ones, so that not a bit is lost
    function words(a) { const b = a.BYTES_PER_ELEMENT; return b === 4 ? new Int32Array(a.buffer, a.byteOffset, a.length) : b === 2 ? new Int16Array(a.buffer, a.byteOffset, a.length) : null; }
    const T4 = new Int32Array(CHUNK / 4), T2 = new Int16Array(CHUNK / 2);
    T4[0] = 1;
    const littleEndian = new Uint8Array(T4.buffer)[0] === 1;
    // how many bytes go in one piece: whole corners
    const chunk = (b, st) => { const s = b * st; return s > 1 && s <= 256 ? CHUNK - CHUNK % s : CHUNK; };
    /* CORNERS. st numbers each, m numbers from NUM[w] on, into t: for every corner a byte, how many corners back the very same one
       stood, 0 if there is none within 254; then, one number of the corner after the other, the same for each such 0; and then
       what is still new, each as the difference to the new one before it: the lowest bytes of all, the next ones of all, ...
       (Always from and into whole numbers of four bytes: a loop that is fed now this kind of array and now that runs at half
       the speed in Safari's engine.) -> bytes of t */
    const NUM = new Int32Array(CHUNK), LIT = new Int32Array(CHUNK), LAST = new Int32Array(4096), SET = new Int32Array(4096);
    function corners(W, m, st, b, t) {
      const n = m / st | 0; let e = n, x = 0;
      SET.fill(-1);
      for (let i = 0, o = 0; i < n; i++, o += st) {
        let h = 0; for (let q = 0; q < st; q++) h = Math.imul(h ^ W[o + q], 0x9E3779B1) ^ h >>> 15;
        h = (h ^ h >>> 13) & 4095; const j = SET[h]; SET[h] = i; t[i] = 0;
        if (j < 0 || i - j > 254) continue;
        const p = j * st; let q = 0; while (q < st && W[p + q] === W[o + q]) q++;
        if (q === st) t[i] = i - j;
      }
      let was = 0;
      for (let q = 0; q < st; q++) {
        LAST.fill(-1);
        for (let i = 0, o = q; i < n; i++, o += st) {
          const v = W[o], h = Math.imul(v, 0x9E3779B1) >>> 20, j = LAST[h];
          LAST[h] = i;
          if (t[i]) continue;
          const k = j >= 0 && i - j < 255 && W[j * st + q] === v ? i - j : 0;
          t[e++] = k; if (!k) { LIT[x++] = v - was; was = v; }
        }
      }
      for (let o = n * st; o < m; o++) { LIT[x++] = W[o] - was; was = W[o]; }
      for (let k = 0; k < b; k++) for (let i = 0; i < x; i++) t[e++] = LIT[i] >>> 8 * k;
      return e;
    }
    function uncorners(t, end, W, w, m, st, b) {
      const n = m / st | 0; let z = 0;
      for (let i = 0; i < n; i++) if (t[i] === 0) z++;
      let c = n, x = n + z * st, was = 0; const X = (end - x) / b, x1 = x + X, x2 = x1 + X, x3 = x2 + X;
      if (b === 4) for (let i = 0; i < X; i++) LIT[i] = was = was + (t[x + i] | t[x1 + i] << 8 | t[x2 + i] << 16 | t[x3 + i] << 24) | 0;
      else if (b === 2) for (let i = 0; i < X; i++) LIT[i] = was = was + (t[x + i] | t[x1 + i] << 8) | 0;
      else for (let i = 0; i < X; i++) LIT[i] = was = was + t[x + i] | 0;
      x = 0;
      for (let q = 0; q < st; q++) for (let i = 0, o = w + q; i < n; i++, o += st) {
        let k = t[i]; if (k === 0) k = t[c++];
        W[o] = k === 0 ? LIT[x++] : W[o - k * st];
      }
      for (let o = w + n * st; o < w + m; o++) W[o] = LIT[x++];
    }
    /* The piece of src that begins at byte o (st: how many numbers a corner has), packed, in P.out: how long it is. well: take the
       time. Its first byte says how it was written down: 0 as differences to the corner before, 1 as it is, 2 to 64 byte by
       byte (every so many-th), 65 as CORNERS, the length of that in three bytes behind it. */
    function piece(src, st, o, well) {
      const b = src.BYTES_PER_ELEMENT, all = chunk(b, st), n = Math.min(all, src.byteLength - o), s = b * st;
      const bytes = new Uint8Array(src.buffer, src.byteOffset + o, n), W = words(src), w0 = W ? o / b : 0, m = n / b;
      const can = b <= 4 && s > 1 && s <= 64 && n >= 256, V = W || bytes;
      let A = OUT, B = ALT, end = 0, way = -1, tn = 0;
      const go = (s, n, mode, w) => { const e = pack(s, n, way < 0 ? A : B, w); if (way >= 0) { if (e >= end) return; const q = A; A = B; B = q; } end = e; way = mode; };
      if (can) { for (let i = 0; i < m; i++) NUM[i] = V[w0 + i]; tn = corners(NUM, m, st, b, lanes); go(lanes, tn, CORNERS, 4); }
      if (!can || well) {
        // Triangle lists repeat entire XYZ corners in different orders. A difference from the preceding vertex hides those exact matches.
        if (W && st && !(b === 4 && st === 3)) {
          const T = b === 4 ? T4 : T2;
          for (let i = 0; i < m; i++) { const k = w0 + i; T[i] = k >= st ? W[k] - W[k - st] : W[k]; }
          go(new Uint8Array(T.buffer, 0, n), n, 0, 1);
        } else go(bytes, n, 1, 1);
        // Smooth curved surfaces are poor delta streams. Group like bytes of each vertex instead (e.g. the high byte of every x).
        if (can && end > n * 0.50) { planes(bytes, n, s, lanes); go(lanes, n, s, 1); }
      }
      if (well) {                        // (the one that came out smallest, once more and with time)
        if (way === CORNERS) { corners(NUM, m, st, b, lanes); end = packWell(lanes, tn, A, 4); }
        else if (way > 1) { planes(bytes, n, s, lanes); end = packWell(lanes, n, A, 1); }
        else end = packWell(way ? bytes : new Uint8Array((b === 4 ? T4 : T2).buffer, 0, n), n, A, 1);
      }
      A[0] = way; if (way === CORNERS) { A[1] = tn; A[2] = tn >> 8; A[3] = tn >> 16; }
      P.out = A;
      return end;
    }
    function planes(bytes, n, stride, t) { let p = 0; for (let j = 0; j < stride; j++) for (let k = j; k < n; k += stride) t[p++] = bytes[k]; }
    // a mark for n bytes: the same bytes have the same
    function mark(d, o, n) { let h = n | 0; for (let i = 0; i < n; i++) h = Math.imul(h ^ d[o + i], 16777619); return h ^ h >>> 15; }
    function unpack(z, i, d, w, n) {       // z from i on into d[w .. w + n]
      const stop = w + n;
      for (;;) {
        const t = z[i++]; let L = t >> 4, b;
        if (L === 15) do { b = z[i++]; L += b; } while (b === 255);
        if (L > 32) { d.set(z.subarray(i, i + L), w); w += L; i += L; } else for (let k = 0; k < L; k++) d[w++] = z[i++];
        if (w >= stop) return;
        const D = z[i] | z[i + 1] << 8; i += 2;
        let M = t & 15; if (M === 15) do { b = z[i++]; M += b; } while (b === 255);
        M += 4; let c = w - D;
        if (D >= M && M > 48) { d.copyWithin(w, c, c + M); w += M; }
        else if (D === 1 && M > 48) { d.fill(d[c], w, w + M); w += M; }
        else if (M > 256 && D > 0) {
          // Overlapping matches repeat a pattern. Only copy bytes already
          // decoded, doubling the available prefix on each iteration.
          while (M > 0) {
            const length = Math.min(w - c, M);
            d.copyWithin(w, c, c + length); w += length; M -= length;
          }
        } else for (let k = 0; k < M; k++) d[w++] = d[c++];
      }
    }
    // the whole of it: B bytes, numbers of b bytes, st of them a corner. Piece i begins at zs[i][os[i]]. They come to lie in scratch, from its beginning
    function whole(zs, os, B, b, st, scratch) {
      const d = scratch || new Uint8Array(new ArrayBuffer(B)), size = chunk(b, st);
      const W = b === 4 ? new Int32Array(d.buffer) : b === 2 ? new Int16Array(d.buffer) : null;
      for (let i = 0, w = 0; w < B; i++, w += size) {
        const z = zs[i], o = os[i], stride = z[o], n = Math.min(size, B - w);
        if (stride === CORNERS) {
          const end = z[o + 1] | z[o + 2] << 8 | z[o + 3] << 16, m = n / b;
          unpack(z, o + 4, lanes, 0, end);
          if (b === 4) uncorners(lanes, end, W, w / 4, m, st, 4);
          else { uncorners(lanes, end, NUM, 0, m, st, b); (W || d).set(m < NUM.length ? NUM.subarray(0, m) : NUM, w / b); }
        } else if (stride > 1) {
          unpack(z, o + 1, lanes, 0, n);
          let pos = 0;
          if (littleEndian && b === 4 && stride % 4 === 0) {
            // A component's four byte lanes have equal length, including
            // when the chunk ends partway through a vertex. Restore each
            // word once via its integer view to preserve even NaN payloads.
            const step = stride / 4, count = n / 4;
            for (let j = 0; j < step; j++) {
              const m = Math.ceil((count - j) / step);
              for (let k = j, r = 0; r < m; k += step, r++) {
                W[w / 4 + k] = lanes[pos + r] | lanes[pos + r + m] << 8 |
                  lanes[pos + r + 2 * m] << 16 | lanes[pos + r + 3 * m] << 24;
              }
              pos += 4 * m;
            }
          } else for (let j = 0; j < stride; j++) for (let k = j; k < n; k += stride) d[w + k] = lanes[pos++];
        } else {
          unpack(z, o + 1, d, w, n);
          // The predictor can reference a vertex in the previous chunk.
          if (!stride && W && st) for (let k = Math.max(st, w / b), end = (w + n) / b; k < end; k++) W[k] += W[k - st];
        }
      }
      return d.buffer;
    }
    P.piece = piece; P.whole = whole; P.mark = mark; P.chunk = chunk;
    return P;
  }
  /* ---- WHERE THE PACKED BYTES LIE ----------------------------------------------
     Each packed piece had a buffer of its own. In Safari's allocator that took the next of its few sizes (12 KB stood in
     16), kept a whole page of 16 KB standing for as long as anything lived in it, and came with a view, a buffer, two weak
     marks and a record, four hundred bytes of them (1 Jan 2027: 20,000 pieces, 83 MB of them, 115 MB with all that). Now
     they lie one behind the other in a few shelves of half a megabyte, and a piece is a number: where it lies, how long it
     is, how many wear it, in plain columns. A piece never changes, so the same bytes lie here once, whoever brings them.
     What is let go of leaves a gap; when the gaps come to a shelf's worth, the emptiest shelf is read through, what still
     lives moves to another, and the shelf goes back to the system, whole (as RAMCloud and log-structured file systems clean
     their segments). So only a number may be kept, never a view of the bytes: they move. Two shelves stand open, one for what
     comes and one for what has been moved once: what has lived long lives on, and is not moved again and again.
     Before each piece stand its number (4 bytes) and its length (2): that is how a shelf is read through. */
  function shelves(SEG) {
    const HEAD = 6, BITS = 31 - Math.clz32(SEG);
    let cap = 0, at, len, uses, sum, next, heads = new Int32Array(8192);      // (at: shelf * SEG + place; sum: its mark; next: the next of the same row, or the next number that is free)
    const segs = [], open = [-1, -1];                                          // (segs: { b, top, live }, or null)
    const s = { pieces: 0, live: 0, dead: 0, shared: 0, moved: 0, cleaned: 0 };
    let top = 1, free = 0, sweeping = -1, hand = 0;
    function grow() {
      const n = cap ? cap * 2 : 4096, w = (a) => { const b = new Int32Array(n); if (a) b.set(a); return b; };
      at = w(at); len = w(len); uses = w(uses); sum = w(sum); next = w(next); cap = n;
      if (n > heads.length) {
        heads = new Int32Array(n);
        for (let i = 1; i < top; i++) if (uses[i] > 0) { const r = sum[i] & (n - 1); next[i] = heads[r]; heads[r] = i; }
      }
    }
    function room(n, k) {                // k: 0 for what comes, 1 for what is moved. The shelf it goes to
      let i = open[k];
      if (i < 0 || segs[i].top + HEAD + n > SEG) {
        const was = i; i = segs.indexOf(null); if (i < 0) i = segs.length;
        segs[i] = { b: new Uint8Array(new ArrayBuffer(SEG)), top: 0, live: 0 }; open[k] = i;
        if (was >= 0 && !segs[was].live) away(was);
      }
      return i;
    }
    function lay(id, n, i) {             // its head; where its bytes go
      const g = segs[i], b = g.b, w = g.top + HEAD;
      b[w - 6] = id; b[w - 5] = id >> 8; b[w - 4] = id >> 16; b[w - 3] = id >> 24; b[w - 2] = n; b[w - 1] = n >> 8;
      g.top = w + n; g.live += HEAD + n; at[id] = (i << BITS) + w; return w;
    }
    // the piece d[o .. o + n], h its mark (the packer's `mark`): its number. The same bytes get the same one
    function put(d, o, n, h) {
      for (let i = heads[h & (heads.length - 1)]; i; i = next[i]) {
        if (sum[i] !== h || len[i] !== n) continue;
        const b = segs[at[i] >> BITS].b, a = at[i] & (SEG - 1); let k = 0;
        while (k < n && b[a + k] === d[o + k]) k++;
        if (k === n) { uses[i]++; s.shared += n; return i; }
      }
      let id = free; if (id) free = next[id]; else { if (top >= cap) grow(); id = top++; }
      const i = room(n, 0), w = lay(id, n, i), b = segs[i].b;
      if (n < 64) for (let k = 0; k < n; k++) b[w + k] = d[o + k]; else b.set(d.subarray(o, o + n), w);
      const r = h & (heads.length - 1); len[id] = n; sum[id] = h; uses[id] = 1; next[id] = heads[r]; heads[r] = id;
      s.pieces++; s.live += n; return id;
    }
    function drop(id) {
      if (--uses[id] > 0) return;
      const r = sum[id] & (heads.length - 1);
      if (heads[r] === id) heads[r] = next[id]; else { let i = heads[r]; while (next[i] !== id) i = next[i]; next[i] = next[id]; }
      const i = at[id] >> BITS, g = segs[i], n = len[id];
      g.live -= HEAD + n; s.dead += HEAD + n; s.pieces--; s.live -= n;
      at[id] = -1; next[id] = free; free = id;
      if (!g.live && i !== open[0] && i !== open[1]) away(i);
    }
    function away(i) {                   // an empty shelf goes back at once, not when the collector comes round
      const g = segs[i], B = g.b.buffer; s.dead -= g.top; segs[i] = null; s.cleaned++;
      if (sweeping === i) sweeping = -1;
      giveBack(B);
    }
    // moves up to `most` bytes of the emptiest shelf together. false: there is nothing worth moving
    function tidy(most) {
      if (sweeping < 0) {
        if (s.dead < Math.max(SEG, s.live >> 5)) return false;
        let low = 0.97; for (let i = 0; i < segs.length; i++) { const g = segs[i]; if (g && i !== open[0] && i !== open[1] && g.live < low * SEG) { low = g.live / SEG; sweeping = i; } }
        if (sweeping < 0) return false;
        hand = 0;
      }
      const from = sweeping, g = segs[from], b = g.b;
      while (hand < g.top && most > 0) {
        const id = b[hand] | b[hand + 1] << 8 | b[hand + 2] << 16 | b[hand + 3] << 24, n = b[hand + 4] | b[hand + 5] << 8, w = hand + HEAD;
        hand = w + n; most -= 64;
        if (at[id] !== (from << BITS) + w) continue;                            // (it is gone, or lies elsewhere)
        const i = room(n, 1), to = lay(id, n, i); segs[i].b.set(b.subarray(w, w + n), to);
        g.live -= HEAD + n; s.dead += HEAD + n; s.moved += n; most -= n;
      }
      if (hand >= g.top) away(from);
      return true;
    }
    // where piece id lies, until the next put or tidy: bytes(id)[place(id) ...], size(id) of them
    return { stats: s, put: put, drop: drop, tidy: tidy, keep: (id) => { uses[id]++; }, bytes: (id) => segs[at[id] >> BITS].b, place: (id) => at[id] & (SEG - 1), size: (id) => len[id],
      held: () => { let n = heads.byteLength + cap * 20; for (const g of segs) if (g) n += SEG; return n; },
      each: (f) => { for (let i = 1; i < top; i++) if (uses[i] > 0 && at[i] >= 0) f(i, uses[i]); } };
  }
  // a buffer nobody else knows goes back to the system at once. Left to the collector a few large ones stand there for seconds, and the small ones made meanwhile lie down between them
  const giveBack = (b) => { if (b && b.transfer) b.transfer(0); };
  const PACKER = packer(CHUNK), shelf = shelves(524288);

  /* ---- WHO LIES PACKED, in columns ----------------------------------------------
     `h` holds an array. The first time he is packed he gets a line in these columns, for as long as he lives: h._cbzWas is
     its number, and h._cbzZ is the same number while he is packed, else nought (everybody outside only asks whether there is
     one). When he is collected his line and his pieces are let go of (LINES). His array may still be in somebody's hand when it
     is packed: that is what the weak reference is for, and it goes as soon as it points at nothing. */
  const KINDS = [Float32Array, Uint16Array, Uint32Array, Int16Array, Uint8Array, Int8Array, Uint8ClampedArray, Int32Array, Float64Array]; if (typeof Float16Array === "function") KINDS.push(Float16Array);
  const PACKED = 1, OPENED = 2;          // (zState. OPENED: in this frame; if nobody but the card came for it, it is packed as it was: asItWas)
  let zN, zKind, zAt, zOff, zVer, zGen, zState, zHasty, zAsked, zCap = 0, zTop = 1, zFree = 0, rawB = 0, packedN = 0;
  // (zN how many numbers, or the next free line; zKind: read as | packed as << 4 | numbers a corner << 8; zGen: counts who has lain here, for whoever comes back late)
  const zP = [0], zR = [null];           // its pieces: one number or a list of them; the array, weakly
  function ruled(n) {
    const w = (T, a) => { const b = new T(n); if (a) { b.set(a); giveBack(a.buffer); } return b; };
    zN = w(Int32Array, zN); zKind = w(Int32Array, zKind); zAt = w(Int32Array, zAt); zOff = w(Int32Array, zOff); zVer = w(Int32Array, zVer); zGen = w(Int32Array, zGen);
    zState = w(Uint8Array, zState); zHasty = w(Uint8Array, zHasty); zAsked = w(Uint8Array, zAsked); zCap = n;
  }
  ruled(4096);
  function line(h) {
    let s = h._cbzWas; if (s) return s;
    if (zFree) { s = zFree; zFree = zN[s]; }
    else {
      if (zTop >= zCap) ruled(zCap * 2);
      s = zTop++; zP[s] = 0; zR[s] = null;
    }
    h._cbzWas = s; LINES.register(h, s); return s;
  }
  const LINES = typeof FinalizationRegistry === "function" ? new FinalizationRegistry(function (s) { empty(s); zN[s] = zFree; zFree = s; }) : null;
  const readKind = (s) => KINDS[zKind[s] & 15], kindOf = (s) => KINDS[zKind[s] >> 4 & 15], readBytes = (s) => zN[s] * readKind(s).BYTES_PER_ELEMENT, bytesIn = (s) => zN[s] * kindOf(s).BYTES_PER_ELEMENT;
  function dropPieces(p) { if (typeof p === "number") { if (p) shelf.drop(p); } else for (let i = 0; i < p.length; i++) shelf.drop(p[i]); }
  function empty(s) {
    if (!s || !zState[s]) return;
    if (zState[s] === PACKED) { rawB -= readBytes(s); packedN--; }
    dropPieces(zP[s]); zP[s] = 0; zR[s] = null; zState[s] = zHasty[s] = zAsked[s] = 0; zGen[s]++;
    if (readies.has(s)) giveBack(forgetReady(s));
  }
  // (core/batch.js, the door: somebody has put another array there) what was packed is nobody's any more
  function drop(h) { empty(h._cbzWas); h._cbzZ = 0; }
  // the array itself, if anybody still has it
  function inHand(s) { const r = zR[s], b = r === null ? undefined : r.deref(); if (b !== undefined) return new (readKind(s))(b, zOff[s], zN[s]); if (r !== null) zR[s] = null; }
  let goneAt = 0;
  function goneBy(n) { for (; n > 0; n--) { if (++goneAt >= zTop) goneAt = 1; const r = zR[goneAt]; if (r && r.deref() === undefined) zR[goneAt] = null; } }      // (a mark that points at nothing any more is a hundredth of a megabyte for every few hundred of them)
  // [bytes open, bytes packed]
  const size = (h) => { const s = h && h._cbzZ; return s ? [readBytes(s), packedBytes(s)] : [0, 0]; };
  function packedBytes(s) { const p = zP[s]; if (typeof p === "number") return shelf.size(p); let z = 0; for (const i of p) z += shelf.size(i); return z; }
  /* A NORMAL IS PACKED AS THREE BYTES. Of 72 MB of packed corners 20 were directions in floats, which hardly pack: 6.3 MB as
     bytes (Gang City, 31 Dec 2026). They lie on the card so too (tools/three/build.mjs, _cbzDir), at most 0.4 degrees off, and
     whoever reads `array` gets floats. Only what is a "normal" by name and of length one throughout; packed again it is the same. */
  function directions(h, src) {
    if (!(h._cbzDir > 0) || !(src instanceof Float32Array) || src.length % 3) return false;
    for (let i = 0; i < src.length; i += 3) { const x = src[i], y = src[i + 1], z = src[i + 2], l = x * x + y * y + z * z; if (l !== 0 && !(l > 0.98 && l < 1.02)) return false; }
    return true;
  }
  function narrow(src, q) { for (let i = 0; i < src.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round(src[i] * 127))); return q; }
  const bytesOf = (h, src) => directions(h, src) ? narrow(src, new Int8Array(new ArrayBuffer(src.length))) : src;
  function widen(q, f) { for (let i = 0; i < q.length; i++) f[i] = q[i] / 127; return f; }      // (q may be the last quarter of f's own room)
  // where the pieces of line s lie just now
  const zs = [], os = [];
  function lie(s) { const p = zP[s]; zs.length = os.length = 0; if (typeof p === "number") { zs.push(shelf.bytes(p)); os.push(shelf.place(p)); } else for (let i = 0; i < p.length; i++) { zs.push(shelf.bytes(p[i])); os.push(shelf.place(p[i])); } }
  // line s opened into `d`, as large as what is read
  function decode(s, d) {
    const T = readKind(s), K = kindOf(s), n = zN[s], st = zKind[s] >> 8; lie(s);
    if (K === T) return new T(PACKER.whole(zs, os, n * K.BYTES_PER_ELEMENT, K.BYTES_PER_ELEMENT, st, d), 0, n);
    PACKER.whole(zs, os, n, 1, st, new Uint8Array(d.buffer, n * 3, n));
    return widen(new Int8Array(d.buffer, n * 3, n), new Float32Array(d.buffer, 0, n));
  }
  // what another thread has opened (b), as it is read
  function fromReady(s, b) {
    const T = readKind(s); if (kindOf(s) === T) return new T(b);
    const f = widen(new Int8Array(b), new T(new ArrayBuffer(zN[s] * 4))); giveBack(b); return f;
  }
  /* ---- one array at a time, a chunk at a time --------------------------------- */
  let job = null;                      // { h, src, W, st, o, parts, v, seen }
  const queue = [], fresh = [];        // (fresh: the card has them since just now)
  let freshB = 0;
  function begin(h, st) {
    const src = h._cbzArr; if (!src) return null;
    return { h: h, src: src, put: null, K: null, st: st, o: 0, out: 0, all: false, ids: [], z: 0, v: h.version, seen: h._cbzSeen };
  }
  const moved = (J) => J.h._cbzArr !== J.src || J.h.version !== J.v || (!J.f && J.h._cbzSeen !== J.seen);
  function step(J) {                   // false: more to do
    if (!J.put) J.put = bytesOf(J.h, J.src);
    const n = PACKER.piece(J.put, J.st, J.o, false); J.ids.push(shelf.put(PACKER.out, 0, n, PACKER.mark(PACKER.out, 0, n))); J.z += n;
    J.o += PACKER.chunk(J.put.BYTES_PER_ELEMENT, J.st);
    return J.o >= J.put.byteLength;
  }
  function scrap(J) { dropPieces(J.ids); J.ids.length = 0; }
  S.cold = S.coldBytes = S.again = 0;
  S.preparedBytes = S.bufferCount = S.geometryBytes = S.bufferBytes = S.bufferPeak = S.sentBytes = S.stageBytes = 0;
  function finish(J) {
    const h = J.h, src = J.src, T = KINDS.indexOf(src.constructor);
    if (J.put && J.put !== src && J.put.buffer !== stage) giveBack(J.put.buffer);
    // (what hardly packs is left as it is: it still needs one copy that can be read)
    if (J.z > src.byteLength * 0.9 || T < 0) { scrap(J); h._cbzNoPack = true; return; }
    const s = line(h); empty(s);
    zP[s] = J.ids.length === 1 ? J.ids[0] : J.ids; zN[s] = src.length; zKind[s] = T | KINDS.indexOf(J.K || J.put.constructor) << 4 | J.st << 8;
    zAt[s] = tick(); zOff[s] = src.byteOffset; zR[s] = new WeakRef(src.buffer); zState[s] = PACKED; zHasty[s] = 1;
    rawB += readBytes(s); packedN++;
    h._cbzArr = null; h._cbzZ = s; if (h._cbzGO) h._cbzGone = false;
    S.packed++;
  }
  // (core/batch.js GO_ARRAY asks) the array again: the very one, if anybody still has it
  function open(h) {
    const s = h._cbzZ; if (!s) return null;
    const t0 = performance.now(); let a = inHand(s);
    if (a) { if (readies.has(s)) giveBack(forgetReady(s)); }
    else { const r = forgetReady(s); if (r) { a = fromReady(s, r); S.readied++; } else a = decode(s, new Uint8Array(new ArrayBuffer(readBytes(s)))); }      // (r: another thread has opened it, want, below)
    h._cbzZ = 0; h._cbzArr = a; h._cbzN = (h._cbzN | 0) + 1;
    if (h._cbzCuts) { empty(s); CBZ.landCuts(h, a); }      // (houses have been taken out of it since it was packed, core/batch.js: it is not what it was)
    else { zState[s] = OPENED; rawB -= readBytes(s); packedN--; zVer[s] = h.version | 0; zAt[s] = tick(); was.push(h); }
    S.opened++; S.openMs += performance.now() - t0;
    return a;
  }
  /* WHOEVER ONLY ASKS A QUESTION OF IT reads a copy of his own and leaves it packed (opened, it stayed open for seconds or
     minutes, longer each time). For reading, here and now: nothing written into it is kept, and it is not to be held on to
     past the next yield. Not packed: null, read `array` as ever. */
  function peek(h) {
    const s = h && h._cbzZ; if (!s || h._cbzCuts) return null;
    return inHand(s) || decode(s, new Uint8Array(new ArrayBuffer(readBytes(s))));
  }
  /* A COPY THAT IS THE ASKER'S OWN, to read and then give to a worker or back (peek may hand over the very array,
     which is somebody's). It stays packed. null: not packed, or somebody holds the array: read `array`. */
  function copy(h) {
    const s = h && h._cbzZ; if (!s || h._cbzCuts || inHand(s)) return null;
    return decode(s, new Uint8Array(new ArrayBuffer(readBytes(s))));
  }
  // Read-only inputs for a one-shot table upload. Each slot lasts until
  // the next shape. Never attach scratch to a mesh or expose it to gameplay.
  // Dynamic land cuts still take the normal mutable path.
  const scratch = [];
  S.borrowBytes = S.scratchBytes = S.uploadBorrowBytes = 0;
  // No slot: it is wanted for longer than one step, and what is lent is then
  // never scratch. What was opened for the asker alone goes again at once when
  // he says so (handBack): a mesh of 18 MB would stand till the next collection.
  const mine = new WeakSet();
  function borrow(h, slot) {
    const s = h._cbzZ;
    if (!s || h._cbzCuts || slot < 0 || slot > 5) return open(h);
    let a = inHand(s); if (a) return a;
    const r = forgetReady(s), B = readBytes(s);
    if (r) { S.readied++; a = fromReady(s, r); }
    else if (slot !== undefined) return B > CHUNK * 6 ? open(h) : decode(s, slotOf(B, slot));
    else a = decode(s, new Uint8Array(new ArrayBuffer(B)));
    mine.add(a.buffer); return a;
  }
  const handBack = (a) => { if (a && mine.delete(a.buffer)) giveBack(a.buffer); };
  // Slot six belongs to WebGLAttributes.createBuffer alone. bufferData
  // consumes this view before the upload callback can draw another mesh.
  // A ray, an edit, or even that callback still gets its own mutable array.
  const UPLOAD_SLOT = 6;
  function upload(a) {
    const s = a._cbzZ;
    if (!s || !plain(a) || !on() || a._cbzArr || a._cbzCuts || a._cbzPkIndex || a._cbzQ || a._cbzQn || readies.has(s) || inHand(s)) return;
    const B = readBytes(s), n = zN[s];
    if (B > 1048576) return;
    S.uploadBorrowBytes += B;
    if (kindOf(s) === readKind(s)) return decode(s, slotOf(B, UPLOAD_SLOT));
    CARD.small = a; a._cbzDir = 2;                                       // (the card takes the bytes as they are)
    lie(s); return new (kindOf(s))(PACKER.whole(zs, os, n, 1, zKind[s] >> 8, slotOf(n, UPLOAD_SLOT)), 0, n);
  }
  function slotOf(B, slot) {
    let buf = scratch[slot];
    if (!buf || buf.length < B) {
      let size = Math.ceil(B / CHUNK)*CHUNK;
      if (slot === UPLOAD_SLOT) { size = CHUNK; while (size < B) size *= 2; }
      S.scratchBytes += size - (buf ? buf.length : 0);
      scratch[slot] = buf = new Uint8Array(size);
    }
    S.borrowBytes += B;
    return buf;
  }
  // opened for the card and for nobody else (core/instcull.js, from inside three's upload): it is packed as it was
  const was = [];
  function asItWas(h) {
    const s = h._cbzWas, a = h._cbzArr;
    if (!s || zState[s] !== OPENED || !a || zVer[s] !== (h.version | 0) || zAt[s] !== tick()) return;
    zR[s] = new WeakRef(a.buffer); zOff[s] = a.byteOffset; zState[s] = PACKED; rawB += readBytes(s); packedN++;
    h._cbzArr = null; h._cbzZ = s; if (h._cbzGO) h._cbzGone = false;
    S.packed++; h._cbzN = Math.max(0, (h._cbzN | 0) - 1);          // (nobody read it)
  }
  /* The card has it (core/batch.js goDrop, core/citystream.js dropArray): packed, soon.
     If packing is unavailable, callers retain the array for the next upload. */
  // (only: it is offered for packing, nobody said it could go. What leaves the card for a while and does not pack
  // stays here whole; drawn again before its turn came it used to be thrown away as if it had been asked for.)
  function after(h, only) {
    if (!on()) return false;
    if (!only) h._cbzDrop = true;
    if (h._cbzZ) return true;
    if (!h._cbzGO && !h._cbzHeld && !hang(h, "array")) return false;
    const a = h._cbzArr; if (!a || h._cbzNoPack || h._cbzPkIndex) return false;
    if (a.byteLength >= MIN && !h._cbzFresh) { h._cbzFresh = true; h._cbzQueuedBytes = a.byteLength; fresh.push(h); freshB += a.byteLength; }
    return true;
  }
  function hang(h, key) {
    const a = bare(h, key);
    if (!a || !a.buffer || !(a.buffer instanceof ArrayBuffer)) return false;
    if (!h.isBufferAttribute || key !== "array") Object.defineProperty(h, key, CBZ.arrayDoor);      // (an attribute has it from its class)
    h._cbzArr = a; h._cbzHeld = true; h._cbzSeen = tick(); h._cbzHv = h.version;
    return true;
  }
  const tick = () => (CBZ.gpuOnlyStats ? CBZ.gpuOnlyStats.tick : 0);

  // the array that lies under `key` for all to see, or null: a packed one is not opened by asking.
  // (every array of the world is asked every few seconds: a descriptor for each was a megabyte a second)
  const getterOf = Object.prototype.__lookupGetter__;
  function bare(h, key) {
    return h.isBufferAttribute && key === "array" ? CBZ.rawArray(h) : getterOf.call(h, key) === undefined ? h[key] || null : null;
  }

  /* ---- which arrays ------------------------------------------------------------ */
  /* `h` holds one array under `key`: an attribute's `array`, or the 16-bit places of a
     parked wall (core/citystream.js _cbzQ.q). The first time it is met its door is
     hung and nothing else; from then on it is known when it was last read. */
  function look(h, key, st, unseen, rest) {
    const s = h._cbzZ; if (s) { if (tick() - zAt[s] > 7200 && inHand(s)) { open(h); h._cbzNoPack = true; S.inHand++; } return; }
    if (h._cbzNoPack || h._cbzFresh || (h._cbzPkIndex && !h._cbzHeld)) return;
    if (!h._cbzGO && !h._cbzHeld) {
      const a = bare(h, key);
      if (!a || a.byteLength < MIN || !hang(h, key)) return;
      // (out of sight, and made long enough ago that no builder is still at it: this look is the one, as it is for what lies on a
      // shelf (others, below). To be met a second time first was a whole turn of the walk more with a street's arrays open)
      if (!unseen || !h._cbzBorn || young(h)) return;
      h._cbzSeen = tick() - REST;
    }
    const a = h._cbzArr; if (!a || a.byteLength < MIN) return;
    if (h._cbzHv !== h.version) { h._cbzHv = h.version; h._cbzSeen = tick(); return; }           // (written since: it is somebody's work)
    if (!unseen && !h._cbzOn && !h._cbzUploaded && !h._cbzPkIndex && rested(h._cbzSeen || 0) < 240) return;      // (in view and not drawn yet: its turn is next. One that has waited eight seconds for it stands behind something)
    // (whoever has been opened before is left open longer each time: with memory near its limit an array rests two seconds
    // only, and one a ray asks every three was opened and packed again all day)
    if (rested(h._cbzSeen || 0) < (unseen ? rest : rest * 2) << (M.tight > 1 ? 0 : Math.min(4, h._cbzN | 0))) return;
    if (h._cbzAsk) return;
    h._cbzAsk = true; queue.push(h, st);
  }
  // (core/drawpack.js: a sheet's corners are on the card and here, 1.6 MB of them each, and nobody reads them until something
  // joins the sheet. Asked now and then: the first time its door is hung, then it is packed when nobody has come through it)
  // (key: whoever keeps an array of his own under another name, city/crashdeform.js the shape a car had before its dents)
  function rest(a, st, key) { if (on()) look(a, key || "array", st, true, 120); }
  const plain = (a) => a && !a.isInterleavedBufferAttribute && a.usage === STATIC && !a._cbzKeep && !a._cbzMake;
  function lookGeo(g, unseen, rest) {
    const A = g.attributes;
    for (const k in A) { const a = A[k]; if (!plain(a)) continue; if (a._cbzQ || a._cbzQn) look(a._cbzQ || a._cbzQn, "q", 3, true, rest); else look(a, "array", a.itemSize, unseen, rest); }
    if (g.index && plain(g.index)) look(g.index, "array", 1, unseen, rest);
  }

  /* ---- WHAT IT COMES TO ---------------------------------------------------------
     A page cannot ask a phone how much it holds (Safari does not say). But nearly all
     of it hangs in the scene or in a parked district, and this walk passes it every few
     seconds: the arrays that are open, what is on the card, and how many things there are.
     What lies packed is not asked thing by thing: the shelves know to the byte what they take,
     their gaps with them, whoever it belongs to (1 Jan 2027: coats, hats and kits on their makers'
     shelves, pictures, and what Safari's allocator added to each small buffer were in no number of
     ours, 45 MB of them). CBZ.memory.mb is the sum of it all over a start (base) that this walk cannot see:
     the scripts and what the engine makes of them, every record that hangs in no scene. It
     grows while the game is new (code is compiled as it is first met) and then hardly any
     more: weighed at five stops of two trips on 22 Dec, Chrome's own count less this walk's
     was 330 at the start, then 373, 398, 396, 413, which is what base below follows, to
     within sixteen; on 24 Dec 350 at the start and some 450 after 1,500 frames of walking. The page of single files holds
     114 MB of script text, the released one 27, and is so much smaller. What is on the card is exact, buffer by buffer. Near the limit (core/citystream.js asks) the farthest
     districts are let go first. */
  const M = CBZ.memory = { mb: 0, arrays: 0, card: 0, things: 0, parked: 0, limit: 0, hard: 1e9, tight: 0, at: 0, base: 350, packed: 0, packedTo: 0 };          // (arrays: the open ones and all the packed ones take; packed: what those would take open, packedTo: what they do take, gaps and all)
  const THING = 1150;                  // bytes a scene object takes with its record (three's own object, weighed), before its arrays
  let turn = 0, sum = null, played = 0;                      // (played: frames of play so far)
  /* A TURN TAKES SECONDS, NOT FRAMES. What may be packed, what may leave the card and the number itself all wait for the walk to come
     round, once or twice. It went 128 to 400 things a frame, by the clock: in a dense town (52,000 of them) at 25 frames a second a
     turn is five to sixteen seconds, and longer the slower the phone, so the one with the least time and the most to hold
     was the last to let go (1 Jan 2027: thirty seconds over the limit by this count, and the page was closed). So a frame's
     share is what it takes to be round in ROUND seconds, by the turn before, and the shorter memory is, the sooner. */
  const ROUND = [10, 5, 2.5];
  let gap = 1 / 60, walked = 0, wasWalked = 0, relievedAt = -1e9;      // (gap: seconds since the frame before; walked: things met in this turn)
  const share = (all, least) => Math.max(least, Math.min(4000, Math.ceil(all * gap / ROUND[M.tight])));
  const FRAME_B = function () { const c = CBZ.renderer && CBZ.renderer.domElement; return c ? c.width * c.height * 36 : 0; };      // (the picture itself: colour and depth, four times over, and once to show)
  function count(h, live) {            // an array, once a turn
    // A parked mesh can share an attribute with a live one. Record every
    // live use, including hidden rigs and houses behind the camera.
    if (live && h._cbzOn) h._cbzOn.liveTurn = turn;
    if (h._cbzTurn === turn) return; h._cbzTurn = turn;
    const Q = h._cbzQ || h._cbzQn;
    const a = h._cbzPkIndex && !h._cbzHeld ? h._cbzPkArr : h._cbzGO || h._cbzHeld || h._cbzPkIndex ? h._cbzArr : bare(h, "array");
    if (a) h._cbzBytes = a.byteLength;
    sum.js += a ? a.byteLength : Q && !Q._cbzZ ? h.count * 6 : 0;
  }

  const stack = [];                    // [object, unseen] pairs still to walk
  /* AND EVERY OTHER ONE. A shape on its maker's shelf hangs in no scene: a kit's cut, a coat, a hat, a bench nobody has
     put up yet, a sleeper's things beside his bed. Makers handed their shelves in by name (nine of them did), and on
     30 Dec 2026 the page held 325 MB of arrays of which this walk saw 154. So nobody hands in anything any more: three
     says when an array of corners is made (tools/three/build.mjs), and it is on this register, weakly, until it is
     gone. The register is gone round a little every frame; what the walk has met in the scene is left to the walk,
     and all the rest is unseen, wherever it lies: unread for a while, it is packed. */
  /* (YOUNG ones are left alone. A builder that works in steps may hold the array in his own hand from one step to the next and
     go on writing into it; what was packed in between would come back as it was when he had half of it. Ten seconds is
     longer than any of them takes over one shape; behind the card, where they have the whole frame, two are.) */
  const young = (a) => a._cbzBorn > 0 && performance.now() - a._cbzBorn < (CBZ.cardUp || !CBZ.game || CBZ.game.state !== "playing" ? 2000 : 10000);
  /* WHAT IS FINISHED IS PUT AWAY AT ONCE. A corner takes a fifth to a third of its room packed, and opening a whole coat again is a
     thirtieth of a millisecond. The packer waits till an array has lain unread for half a minute or so, for it cannot know whether
     the one who made it is done. The one who made it knows. So whoever cuts a shape hands it in here when it is finished: it goes
     when the card has it, or after a second and a half if nobody draws it. A crowd that walked into view stood there in open
     arrays, all of it, for the whole time it took to come; and so did every street, parcel and machine (1 Jan 2027: a hundred
     megabytes of them, ten seconds into play, which the page never gave back). g: a shape, or a maker's list of shapes.
     (_cbzBorn is when an array was made, and the same below nought once it has been handed in) */
  const away = []; let awayN = 0;
  function hand1(a) { if (plain(a) && a._cbzBorn > 0) { away.push(a, performance.now()); a._cbzBorn = -a._cbzBorn; } }
  function putAway(g, deep) {
    if (!g || typeof g !== "object" || !CBZ.isMobileDevice || CFG.HELD_PACKED === false) return g;
    if (g.attributes) { for (const k in g.attributes) hand1(g.attributes[k]); hand1(g.index); hand1(g._midIx); }
    else if (g.isObject3D) g.traverse(function (o) { if (o.geometry) putAway(o.geometry); if (o.isInstancedMesh) { hand1(o.instanceMatrix); hand1(o.instanceColor); } });
    else if (!(deep > 2)) { const P = Object.getPrototypeOf(g); if (P === Array.prototype || P === Object.prototype || P === null) for (const k in g) putAway(g[k], (deep | 0) + 1); }
    return g;
  }
  CBZ.putAway = (g) => putAway(g, 0);
  function awayStep() {
    if (!away.length || ++awayN & 7) return; const now = performance.now(); let n = 0;
    for (let i = 0; i < away.length; i += 2) { const a = away[i]; if (!plain(a)) continue; if (a._cbzUploaded || now - away[i + 1] > 1500) after(a, true); else { away[n++] = a; away[n++] = away[i + 1]; } }
    away.length = n;
  }
  const born = []; let bornAt = 0, bornB = 0, bornSum = 0;
  if (CBZ.isMobileDevice && typeof WeakRef === "function" && window.THREE) { THREE.BufferAttribute.cbzDirs = true; THREE.BufferAttribute.cbzBorn = function (a) { S.geometryBytes += a.array.byteLength; a._cbzBorn = performance.now(); born.push(new WeakRef(a)); }; }
  function others(n) {
    for (; n > 0 && born.length; n--) {
      if (bornAt >= born.length) { bornAt = 0; bornB = bornSum; bornSum = 0; return; }
      const a = born[bornAt].deref();
      if (!a) { born[bornAt] = born[born.length - 1]; born.pop(); continue; }
      bornAt++;
      if (a._cbzTurn >= turn - 1) continue;                                            // (it hangs in the scene)
      const v = a._cbzGO || a._cbzHeld ? a._cbzArr : a._cbzPkIndex ? a._cbzPkArr : a.array; bornSum += v ? v.byteLength : 0;
      if (!plain(a) || a._cbzPkIndex && !a._cbzHeld || young(a)) continue;
      // (nobody has been seen to read it before its door was hung: ten seconds is long enough)
      if (v && !a._cbzGO && !a._cbzHeld && v.byteLength >= MIN && hang(a, "array")) a._cbzSeen = tick() - REST;
      look(a, "array", a.itemSize, true, CBZ.cardUp ? 6 : M.tight ? 60 : REST);      // (behind the card a phone holds the most it ever does)
    }
  }
  /* ONCE ROUND THE WHOLE REGISTER, before the card lifts (systems/state.js). The town is dressed behind it, four hundred people and
     what every shop has on its shelves, and in the thirty frames that takes the round above comes past a third of it: a phone
     held 88 MB of coats and haircuts open that nobody read any more, in the very moment it holds the most. put(ms) goes on for
     that long, here and now, without a copy for another thread; true when it has been round. */
  /* (and a little at a time all through the build and behind the card, or the town is held open as it is made) */
  let putAt = 0, putDone = 0;
  setInterval(function () { if ((CBZ.cardUp || !CBZ.game || CBZ.game.state !== "playing") && performance.now() - putDone > 1500 && put(8)) putDone = performance.now(); }, 120);
  function put(ms) {
    if (!on()) return true; const until = performance.now() + ms;
    for (let n = 1; putAt < born.length; n++) {
      const a = born[putAt++].deref(); if (!a || a._cbzTurn >= turn - 1 || !plain(a) || a._cbzPkIndex && !a._cbzHeld || young(a) || (a._cbzGO || a._cbzHeld) && tick() - (a._cbzSeen || 0) < 6) { if (!(n & 255) && performance.now() > until) return false; continue; }
      now(a, "array", a.itemSize); if (performance.now() > until) return false;
    }
    putAt = 0; return true;
  }
  // (a turn of the walk takes ROUND seconds: what is on the card is known all the while, and the sum is made again every second)
  const TEXT = document.scripts && document.scripts.length > 300 ? 0 : -87;
  // what this file itself keeps: the shelves, what was opened ahead, the rooms things are opened and sent in
  function standing() { let n = shelf.held() + readyBytes + S.scratchBytes + (stage ? PAGE : 0); for (const r of rooms) if (r) n += r.byteLength; return n; }
  function weigh() {
    // (a turn that has already met more than the whole of the last one: the number does not wait for its end to rise)
    if (sum) { M.arrays = Math.max(M.arrays, (sum.js + Math.max(bornB, bornSum) + standing()) / 1048576); M.things = Math.max(M.things, sum.n); }
    M.packed = rawB / 1048576; M.packedTo = shelf.held() / 1048576;
    M.base = 350 + TEXT + 120 * (1 - Math.exp(-played / 900)); M.card = (cardB + FRAME_B()) / 1048576 + (M.pictures || 0);
    M.mb = M.base + M.arrays + M.card + M.things * THING / 1048576; M.at = tick();
    if (CBZ.memoryWatch) try { CBZ.memoryWatch(M); } catch (e) {}
  }
  function newTurn() {
    if (sum) {
      const px = CBZ.renderer && CBZ.renderer.info ? CBZ.renderer.info.memory.textures : 0;
      M.arrays = (sum.js + Math.max(bornB, bornSum) + standing()) / 1048576; M.pictures = px * 0.3; M.things = sum.n; M.parked = sum.away;
      M.known = true; weigh();
    }
    wasWalked = walked; walked = 0; turn++; sum = { js: 0, n: 0, away: 0 };
    if (CBZ.scene) stack.push(CBZ.scene, false);
    const J = CBZ.streamJobs;
    if (J) for (const j of J) if (j.state === "parked" && j.objs) for (const it of j.objs) if (it.o && !it.o.parent) stack.push(it.o, 2);
  }
  // stands, and has not been in the picture yet, and is a good way off: opened when it is
  function farOff(o, g, cx, cz) {
    const s = g.boundingSphere, c = CBZ.camera; if (!s || !c || o.isInstancedMesh) return false;
    if (cx === undefined) { cx = c.position.x; cz = c.position.z; }
    const e = o.matrixWorld.elements, p = s.center, x = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12] - cx, z = e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14] - cz;
    const r = 120 + s.radius; return x * x + z * z > r * r;
  }
  // the whole of it more than 120 m from the eye (a pool by its own ball: all its places)
  function behindFar(o, g) {
    const s = o.isInstancedMesh ? o.boundingSphere : g.boundingSphere, c = CBZ.camera; if (!s || !c || !(s.radius >= 0)) return false;
    const e = o.matrixWorld.elements, p = s.center, x = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12] - c.position.x, z = e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14] - c.position.z, k = Math.max(1, Math.abs(e[0]) + Math.abs(e[8]), Math.abs(e[2]) + Math.abs(e[10])), r = 120 + s.radius * k;
    return x * x + z * z > r * r;
  }
  /* THE WALK GOES ON WHATEVER THE FRAME IS LIKE. It took what was left of a frame, a sixth of a millisecond of one in three
     when anything was being built, and something is always being built: driven through a town (30 Dec 2026) it had not
     been round once after 1,200 frames. CBZ.memory said nought all that while, nothing was let go for memory, nothing
     was packed, and the page had passed eight hundred megabytes when it first said a number. So a frame's share is a
     COUNT, whatever the clock says: least things of it, enough to be round in time (ROUND, above). */
  function walk(until, least) {
    let n = 0; const most = Math.max(400, least);
    while (n < most) {
      if (!stack.length) { newTurn(); if (!stack.length) return; if (n) return; }
      // (a body's own parts stand on a layer no lens looks at: entities/pedinstance.js draws them from its own pages)
      const unseen0 = stack.pop(), o = stack.pop(), unseen = unseen0 || o.visible === false, dark = unseen || !(o.layV === undefined || o.layV.mask & 1); n++; walked++; sum.n++; if (unseen0 === 2) sum.away++;
      // (a hidden box of a house: its numbers are enough, core/piece.js)
      const slim = o.isPiece === true && unseen && CBZ.thinPiece(o); if (slim) sum.n -= 0.8;
      const rest = unseen0 === 2 || M.tight ? 60 : REST;          // (a parked district is nobody's to read)
      const g = o.geometry;
      if (g) { g._cbzMet = turn; if (!dark) { const near = behindFar(o, g) ? 0 : 0.5; if (near || !(g._cbzMetV >= turn)) g._cbzMetV = turn + near; if (!near && !(g._cbzMetO && g._cbzMetO.deref() === o)) g._cbzMetO = new WeakRef(o); if (o.isInstancedMesh) o._cbzMetV = turn + near; } if (o.isInstancedMesh) o._cbzMet = turn; }
      if (g && g.attributes) {
        // Shared boxes get one GPU upload but each fixture needs its own
        // place in the draw packet. Prepare small, nearby building parts
        // through the existing bounded walk, including those behind the eye.
        if (o._cbzSt === undefined && o.isMesh && !o.isInstancedMesh && o.parent?.udV?.bld &&
            o.visible && !slim && CBZ.deviceClass === "phone" && CBZ.drawPack?.soon && CBZ.camera &&
            g.attributes.position && g.attributes.position.count <= 256 && !g._cbzNoDraw) {
          const e = o.matrixWorld.elements, v = CBZ.camera.position, dx = e[12] - v.x, dz = e[14] - v.z;
          if (dx*dx + dz*dz < 150*150 && CBZ.drawPack.soon(o)) S.fixtures = (S.fixtures || 0) + 1;
        }
        for (const k in g.attributes) { const a = g.attributes[k]; if (a && !a.isInterleavedBufferAttribute) count(a, unseen0 !== 2); }
        if (g.index) count(g.index, unseen0 !== 2);
        if (slim || !(o.udV && o.udV.dynamic)) lookGeo(g, dark || farOff(o, g), rest);
        if (o.isInstancedMesh) { const m = o.instanceMatrix, c = o.instanceColor; if (m) { count(m); if (plain(m) || m._cbzCalm) look(m, "array", 16, dark, rest); } if (c) { count(c); if (plain(c)) look(c, "array", c.itemSize, dark, rest); } }
      }
      const ch = o.children; for (let i = 0; i < ch.length; i++) stack.push(ch[i], unseen0 === 2 ? 2 : unseen);
      if (n >= least && !(n & 31) && performance.now() > until) return;
    }
  }
  /* ANOTHER THREAD PACKS (24 Dec 2026). On this one it had a millisecond of a frame and in a hard one a fifth of that: after
     1,500 frames of walking a thousand arrays stood in the queue, 32 MB, and it did not grow shorter. The worker is given a
     copy, a megabyte and a half a frame, three under way at most, and what comes back is taken when nobody has touched the array
     meanwhile (moved), as ever. Without a worker (a page that may have none, or one that failed) this thread does it, and the
     more waits the longer it may. */
  let probed = null, probeSent = false;
  function probe(text, say) { if (!hand) return; probed = say; hand.postMessage({ probe: probeSent ? "" : text }); probeSent = true; }
  let hand = null, noHand = false, flying = 0, ship = 0; const FLY = 3 * 1048576, out = new Map(), back = [];
  function hire() {
    if (hand || noHand || typeof Worker !== "function" || typeof Blob !== "function") return hand;
    try {
      const url = URL.createObjectURL(new Blob(["(" + String(function (P) {
        const KIND = { 1: Uint8Array, 2: Int16Array, 4: Int32Array, 8: Float64Array }, free = (b) => { if (b.transfer) b.transfer(0); };
        let bank = null, res = new Uint8Array(new ArrayBuffer(262144)), long = null;
        // every array of L packed, one piece behind the other, in one buffer: how long each is, its mark, and then all of them
        function pack(id, L, st, well, lead) {
          const lens = [], marks = []; let w = 0;
          for (let i = 0; i < L.length; i++) for (let o = lead ? lead[i] : 0, c = P.chunk(L[i].BYTES_PER_ELEMENT, st[i]); o < L[i].byteLength; o += c) {
            const n = P.piece(L[i], st[i], o, well);
            if (w + n > res.length) { const r = new Uint8Array(new ArrayBuffer(Math.max(res.length * 2, w + n))); r.set(res.subarray(0, w)); free(res.buffer); res = r; }
            res.set(P.out.subarray(0, n), w); lens.push(n); marks.push(P.mark(res, w, n)); w += n;
          }
          const k = lens.length, b = new ArrayBuffer(k * 8 + w);
          new Int32Array(b, 0, k).set(lens); new Int32Array(b, k * 4, k).set(marks); new Uint8Array(b, k * 8).set(res.subarray(0, w));
          self.postMessage({ id: id, k: k, b: b }, [b]);
        }
        self.onmessage = function (e) {
          const D = e.data;
          // (playlog.js, watch: how long a function takes that has run before. The first time says nothing)
          if (D.probe !== undefined) {
            if (!long) { long = new Function("x", "b", "d", D.probe); long(1); return; }
            const t = performance.now(); long(1); self.postMessage({ probe: performance.now() - t }); return;
          }
          if (D.page) {
            if (!D.at && (!bank || bank.length < D.all)) { if (bank) free(bank.buffer); bank = new Uint8Array(new ArrayBuffer(D.all)); }
            bank.set(new Uint8Array(D.page, 0, D.n), D.at); free(D.page); return;
          }
          if (D.list) pack(D.id, D.list.map(function (q) { return new KIND[q[0]](bank.buffer, q[1], q[2]); }), D.st, false, D.lead);
          else {
            // (packed pieces to open: for each array its bytes, bytes a number, numbers a corner, how many pieces and where in the bank each begins)
            const got = [], st = [], I = D.open || D.again, B = bank;
            for (let i = 0; i < I.length;) {
              const all = I[i++], b = I[i++], s = I[i++], k = I[i++], zs = [], os = []; for (let j = 0; j < k; j++) { zs.push(B); os.push(I[i++]); }
              got.push(D.again ? new KIND[b](P.whole(zs, os, all, b, s)) : P.whole(zs, os, all, b, s)); st.push(s);
            }
            if (D.open) self.postMessage({ id: D.id, got: got }, got);
            else { pack(D.id, got, st, true); for (const a of got) free(a.buffer); }
          }
          if (bank.length > 1048576) { free(bank.buffer); bank = null; }      // (one big batch is no reason to keep the room for it)
        };
      }) + ")((" + String(packer) + ")(" + CHUNK + "))"], { type: "text/javascript" }));
      hand = new Worker(url);
      hand.onmessage = function (e) { if (e.data.probe !== undefined) { if (probed) probed(e.data.probe); return; } back.push(e.data); };
      probeSent = false;
      hand.onerror = function () { noHand = true; try { hand.terminate(); } catch (e) {} hand = null; out.forEach(function (Js) { if (!Js.again) for (const p of Js) { letBe(p.J); scrap(p.J); } }); if (half) { letBe(half); scrap(half); half = null; } out.clear(); back.length = 0; flying = 0; asked.clear(); toOpen.length = 0; opening = 0; zAsked.fill(0); };
    } catch (e) { noHand = true; hand = null; }
    return hand;
  }
  /* AND OPENS. Everything that came into view was opened in the frame that first drew it, 90 ms of a frame at Juniper (24 Dec 2026).
     Whoever knows that he will want an array soon says so: want(h) is true when it is to be had at once (it is open, or lies
     ready), and else asks the other thread for it, six megabytes under way at most. What nobody fetches goes again in ten seconds. */
  const asked = new Map(), toOpen = [], readies = new Map(); let opening = 0; const OPEN = 6 * 1048576;      // (readies: line -> { b, at }, the oldest first; asked: what a message was sent for, [line, who lay there, bytes] after one another, as toOpen)
  // The in-flight limit applies only until the worker returns. Keep a
  // separate bound for decoded buffers awaiting use. Eviction drops
  // only the speculative copy. The packed source remains on its shelf.
  let readyBytes = 0;
  function forgetReady(s) {
    const r = readies.get(s); if (!r) return null;
    readies.delete(s); readyBytes -= r.b.byteLength; return r.b;
  }
  function trimReady() {
    const now = tick(), budget = M.tight > 1 ? OPEN : OPEN * 2;
    for (const [s, r] of readies) {
      // Give a completed batch one full frame to reach its consumer.
      if (now - r.at < 2 || (now - r.at <= (M.tight ? 120 : 600) && readyBytes <= budget)) break;
      giveBack(forgetReady(s));
    }
  }
  function want(h) {
    const s = h._cbzZ; if (!s || readies.has(s) || inHand(s)) return true;
    if (zAsked[s]) return false;
    if (hire() === null) return true;
    const B = bytesIn(s); if (opening && opening + Math.min(B, OPEN / 2) > OPEN) return false;      // (a large one must not wait until nobody else asks)
    zAsked[s] = 1; opening += B; toOpen.push(s, zGen[s], B); return false;
  }
  // the pieces of line s for a message: their bytes to `src`, what they are to `say`. -> where the next one goes
  function tell(s, src, say, at) {
    const p = zP[s], L = typeof p === "number" ? [p] : p, b = kindOf(s).BYTES_PER_ELEMENT;
    say.push(zN[s] * b, b, zKind[s] >> 8, L.length);
    for (const id of L) { const n = shelf.size(id), w = shelf.place(id); src.push(shelf.bytes(id).subarray(w, w + n)); say.push(at); at += Math.ceil(n / 8) * 8; }
    return at;
  }
  function askOpen() {
    if (!toOpen.length || !hand) return;
    const L = toOpen.splice(0), id = ++ship, src = [], say = []; let at = 0;
    for (let i = 0; i < L.length; i += 3) { if (zGen[L[i]] === L[i + 1] && zState[L[i]] === PACKED) at = tell(L[i], src, say, at); else { opening -= L[i + 2]; L.splice(i, 3); i -= 3; } }
    if (!L.length) return;
    asked.set(id, L); inPages(src, at, postPage); hand.postMessage({ id: id, open: say });
  }
  /* WHAT WAS PACKED IN A HURRY IS PACKED AGAIN WITH TIME. An array is packed in the moment it is done with, by the first way of
     writing it down, for it stands open till then. The other thread can look for the best way instead: a seventh smaller, at a
     fifth of the speed. So what has lain packed for ten seconds goes there once more, a quarter of a megabyte at a time (ten
     milliseconds of that thread's) and never two at once, and the smaller pieces take the place of the old. */
  let againAt = 0, againN = 0, againId = 0;
  function again() {
    if (!hand || out.has(againId) || toOpen.length || ++againN & 1) return;
    const L = [], src = [], say = []; let at = 0, raw = 0; L.again = true;
    for (let k = Math.min(zTop, 1000); k > 0 && raw < 262144; k--) {
      if (++againAt >= zTop) againAt = 1; const s = againAt;
      if (zHasty[s] && zState[s] === PACKED && tick() - zAt[s] > 600) { at = tell(s, src, say, at); L.push(s, zGen[s], typeof zP[s] === "number" ? 1 : zP[s].length); raw += bytesIn(s); }
    }
    if (!L.length) return;
    out.set(againId = ++ship, L); inPages(src, at, postPage); hand.postMessage({ id: againId, again: say });
  }
  const letBe = (J) => { if (J.free) return; J.free = true; if (J.f) settled(J.h); else J.h._cbzAsk = false; };
  function nextJob() {
    while (fresh.length || queue.length) {
      let J;
      if (fresh.length) { const h = fresh.shift(); if (!h._cbzArr) { settled(h); continue; } J = begin(h, h.itemSize || 1); J.f = true; }
      else { const st = queue.pop(), h = queue.pop(); J = begin(h, st);
        // (read or written while it waited in line: he is at work on it, and it would only be opened again)
        if (!J || h._cbzHv !== h.version || tick() - (h._cbzSeen || 0) < 60) { h._cbzAsk = false; continue; } }
      return J;
    }
    return null;
  }
  function takeBack() {
    for (const m of back) {
      if (m.got) {
        const L = asked.get(m.id); if (!L) continue; asked.delete(m.id);
        for (let i = 0; i < m.got.length; i++) {
          const s = L[i * 3], b = m.got[i]; opening -= L[i * 3 + 2];
          // (read, emptied or given to somebody else meanwhile)
          if (zGen[s] !== L[i * 3 + 1]) { giveBack(b); continue; } zAsked[s] = 0; if (zState[s] !== PACKED) { giveBack(b); continue; }
          if (readies.has(s)) giveBack(forgetReady(s)); readies.set(s, { b: b, at: tick() }); readyBytes += b.byteLength;
        }
        continue;
      }
      const Js = out.get(m.id); if (!Js) continue; out.delete(m.id);
      const k = m.k, I = new Int32Array(m.b, 0, k * 2), d = new Uint8Array(m.b); let i = 0, w = k * 8;
      // n pieces of them onto the shelf, or past them
      const take = (n) => { const ids = []; for (const e = i + n; i < e; w += I[i++]) ids.push(shelf.put(d, w, I[i], I[i + k])); return ids; }, pass = (n) => { for (const e = i + n; i < e;) w += I[i++]; }, long = (n) => { let z = 0; for (let j = i; j < i + n; j++) z += I[j]; return z; };
      if (Js.again) for (let q = 0; q < Js.length; q += 3) {
        const s = Js[q], n = Js[q + 2]; if (zGen[s] !== Js[q + 1]) { pass(n); continue; }
        zHasty[s] = 0; const p = zP[s];
        if (long(n) >= packedBytes(s)) { pass(n); continue; }
        const ids = take(n); dropPieces(p); zP[s] = ids.length === 1 ? ids[0] : ids; S.again++;
      } else for (const p of Js) {
        const J = p.J; flying -= p.b; J.out--; J.z += long(p.n);
        if (moved(J) || J.z > J.src.byteLength * 0.9) pass(p.n); else for (const id of take(p.n)) J.ids.push(id);
        if (J.out || !J.all) continue;
        letBe(J); if (moved(J)) scrap(J); else finish(J);
      }
      giveBack(m.b);
    }
    back.length = 0;
  }
  /* A worker must see a snapshot. Transferring the original would detach
     a live mesh, so a batch is copied, a page at a time, into rooms that
     stay here (32 KB to 256 KB, half a megabyte in all), and each page is
     posted, not given away: the message carries the copy outside the script
     engine's heap. A buffer that is made for every batch, or comes back from
     the worker, counts as newly allocated, whole, each time (ten megabytes a
     second at the wheel, and a collection for every forty-seven). */
  const PAGE = 262144, rooms = [];
  function room(n) {
    let i = 0, size = 32768; while (size < n) { size *= 2; i++; }
    return rooms[i] || (rooms[i] = new Uint8Array(new ArrayBuffer(size)));
  }
  // src, a list of arrays, each at the next eighth byte: page(buffer, where it goes, bytes, bytes in all)
  function inPages(list, all, page) {
    let i = 0, o = 0, at = 0;                                     // (o: bytes of list[i] already sent)
    while (at < all) {
      const n = Math.min(PAGE, all - at), R = room(n); let w = 0;
      while (w < n) {
        const a = list[i], m = Math.min(a.byteLength - o, n - w);
        if (m > 0) { R.set(new Uint8Array(a.buffer, a.byteOffset + o, m), w); o += m; w += m; }
        if (o >= a.byteLength) { w += Math.ceil(a.byteLength / 8) * 8 - a.byteLength; o = 0; i++; }
      }
      page(R.buffer, at, n, all); at += n;
    }
  }
  const postPage = (page, at, n, all) => { hand.postMessage({ page: page, at: at, n: n, all: all }); };
  // (room for the three small numbers of each normal of a batch, used again for the next one)
  let stage = null, stageAt = 0;
  function staged(n) {
    if (!stage) stage = new ArrayBuffer(PAGE); if (stageAt + n > PAGE) return new Int8Array(new ArrayBuffer(n));
    const o = stageAt; stageAt += Math.ceil(n / 8) * 8; return new Int8Array(stage, o, n);
  }
  /* A LONG ONE GOES IN PARTS, a megabyte each, and the rest of it before anybody else (half). It went whole: a town's painted corners
     are eleven megabytes, and they stood here, in the message and in the other thread's room, in the moment the town was hung in.
     A part begins with the corner before it: a piece may be written down as the differences to that. */
  const PART = 1048576; let half = null;
  function sendOff(most) {
    const Js = [], src = [], list = [], st = [], lead = [], lent = [];
    let bytes = 0; stageAt = 0;
    while (flying < FLY && bytes < most) {
      const J = half || nextJob(); if (!J) break;
      if (half && moved(J)) { half = null; J.all = true; if (!J.out) { letBe(J); scrap(J); } continue; }
      const A = J.src, T = A.constructor, K = J.K || (J.K = directions(J.h, A) ? Int8Array : T), b = K.BYTES_PER_ELEMENT, c = PACKER.chunk(b, J.st) / b;
      const from = J.o, to = Math.min(A.length, from + Math.floor(PART / b / c) * c), w = from ? J.st : 0, cut = from || to < A.length ? A.subarray(from - w, to) : A;
      const a = K === T ? cut : narrow(cut, staged(cut.length)); if (K !== T && a.buffer !== stage) lent.push(a.buffer);
      const p = { J: J, n: Math.ceil((to - from) / c), b: (to - from) * A.BYTES_PER_ELEMENT };
      J.o = to; J.out++; J.all = to >= A.length; half = J.all ? null : J;
      Js.push(p); src.push(a); st.push(J.st); lead.push(w * b);
      list.push([b, bytes, a.length]);
      bytes += Math.ceil(a.byteLength / 8) * 8;
      flying += p.b; S.sentBytes += a.byteLength;
    }
    if (!Js.length) return;
    S.stageBytes += bytes;
    inPages(src, bytes, postPage); lent.forEach(giveBack);
    out.set(++ship, Js);
    hand.postMessage({ id: ship, list, st, lead });
  }
  // one or two small arrays are no reason for a message: they go together, a dozen frames later
  let gathered = 0, going = false;
  function dueToSend() {
    const n = fresh.length + queue.length / 2; if (half) return true;
    if (!n) { gathered = 0; return going = false; }
    if (!going && n < 32 && freshB < 262144 && ++gathered < 12 && !CBZ.cardUp && M.tight < 2) return false;
    gathered = 0; return going = true;
  }
  const BACKLOG = 8 * 1048576;          // what waits here for its turn after an upload is never much more than this
  function settled(h) { h._cbzFresh = false; freshB = Math.max(0, freshB - h._cbzQueuedBytes); if (!fresh.length) freshB = 0; }
  // one array, whole, now
  function now(h, key, st) {
    if (h._cbzZ || h._cbzNoPack || h._cbzFresh || h._cbzAsk || (h._cbzPkIndex && !h._cbzHeld)) return;
    if (!h._cbzGO && !h._cbzHeld) { const a = bare(h, key); if (!a || a.byteLength < MIN || !hang(h, key)) return; }
    if (!h._cbzArr || h._cbzArr.byteLength < MIN) return;
    const J = begin(h, st); if (directions(h, J.src)) { stageAt = 0; J.put = narrow(J.src, staged(J.src.length)); } while (!step(J)); finish(J);
  }
  /* THE WHOLE WORLD, ONCE, WHEN IT STANDS AND NOBODY HAS SEEN IT (city/mode.js settle).
     The build leaves 150 MB of arrays; what is drawn opens as it is sent to the card and
     is packed again in the same breath (asItWas), so they are never all open again. It
     may stop (config.js CBZ.steps). `ahead`: behind the menu, there is time for all of it;
     else what stands within 120 m of the start is left, the first frames want it at once. */
  const all = CBZ.steps ? CBZ.steps(function* (root, ahead) {
    if (!on()) return 0;
    const tired = CBZ.pacer(), st = [], worn = new WeakSet(), C = CBZ.slice, J = CBZ.streamJobs, at = ahead || !C ? null : C;
    for (const c of root.children) st.push(c, false);               // (the root itself is out of sight until the first frame: that says nothing)
    if (J) for (const j of J) if (j.state === "parked" && j.objs) for (const it of j.objs) if (it.o && !it.o.parent) st.push(it.o, true);
    while (st.length) {
      const away = st.pop(), o = st.pop(), g = o.geometry, dark = away || o.visible === false;
      if (o.isPiece === true && dark) CBZ.thinPiece(o, true);                     // (core/piece.js: the merge made all of them whole)
      if (g && g.attributes) { for (const k in g.attributes) if (g.attributes[k]) worn.add(g.attributes[k]); if (g.index) worn.add(g.index); if (o.instanceMatrix) worn.add(o.instanceMatrix); if (o.instanceColor) worn.add(o.instanceColor); }
      if (g && g.attributes && !(o.isPiece !== true && o.udV && o.udV.dynamic) && (dark || !at || o.isInstancedMesh || farOff(o, g, at.x, at.z))) {
        const A = g.attributes;
        for (const k in A) { const a = A[k]; if (!plain(a)) continue; if (a._cbzQ || a._cbzQn) now(a._cbzQ || a._cbzQn, "q", 3); else now(a, "array", a.itemSize); if (tired()) { yield; tired(true); } }
        if (g.index && plain(g.index)) now(g.index, "array", 1);
        if (o.isInstancedMesh && (dark || !at)) { if (o.instanceMatrix && plain(o.instanceMatrix)) now(o.instanceMatrix, "array", 16); if (o.instanceColor && plain(o.instanceColor)) now(o.instanceColor, "array", o.instanceColor.itemSize); }
      }
      if (tired()) { yield; tired(true); }
      const ch = o.children; for (let i = 0; i < ch.length; i++) st.push(ch[i], dark);
    }
    // (and what lies on the shelves)
    for (let i = 0; i < born.length; i++) { const a = born[i].deref(); if (a && plain(a) && !worn.has(a) && !young(a)) now(a, "array", a.itemSize); if (tired()) { yield; tired(true); } }
    return true;
  }) : null;
  function work(until) {
    do {
      if (!job && !(job = nextJob())) return;
      const J = job;
      if (moved(J)) { job = null; letBe(J); scrap(J); continue; }
      if (step(J)) { job = null; letBe(J); finish(J); }
      // (over the backlog it goes on, but not for ever: 326 ms stood in one step when a district had just been sent up, r80)
    } while (performance.now() < until || (freshB > BACKLOG && performance.now() < until + Math.min(8, freshB / BACKLOG)));
  }
  const on = () => CFG.HELD_PACKED !== false && !!CBZ.isMobileDevice && !!CBZ.arrayDoor && typeof WeakRef === "function" && !!LINES;
  /* ---- WHAT THE CARD HAS -------------------------------------------------------
     Three never takes a buffer off the card by itself. A shape that left the scene and
     was not disposed stays, with its corners, for as long as the page lives; so did a
     machine from Fort Brandt when you had been back downtown for an hour, a street that
     was parked, and the places of a pool that has only been drawn packed ever since
     (core/drawpack.js). On a phone after two trips: 248 MB of buffers, 86 at the start in
     the same street (weighed 22 Dec). tools/three/build.mjs hands every buffer in here
     when it is made and when it goes, with the frame it was last drawn in. */
  const CARD = self.__cbzCard, list = []; let cardB = 0, at = 0;
  // Three stamps a buffer with the frame of its last use. Keep a short
  // history of active play so a five-second wait at 10 fps still lasts
  // five seconds. Only the first 900 frames need an earlier eligibility
  // check. The original policy handles older entries and single copies.
  const PAST = 4095, playAt = new Float64Array(PAST + 1);
  let playMS = 0, lastPlay = -1;
  /* HOW LONG AGO A FRAME WAS, in sixtieths of a second. The waits below were counted in frames by somebody who had sixty a second:
     "fifteen seconds" were thirty-six on a phone that drew 25, and what nobody saw stayed on its card all that while. Never
     fewer than the frames there were (behind the card the clock of play stands still). */
  function rested(at) {
    const n = tick() - at; if (!(n > 0) || n >= PAST || at < 0) return n;
    return Math.max(n, (playMS - playAt[at & PAST]) * 0.06);
  }
  function stamp(active) {
    const ms = performance.now();
    gap = 1 / 60;
    if (active && lastPlay >= 0 && ms >= lastPlay && ms - lastPlay < 1000) { playMS += ms - lastPlay; gap = Math.min(0.25, (ms - lastPlay) / 1000); }
    lastPlay = active ? ms : -1;
    playAt[CARD.t & PAST] = playMS;
  }
  /* WHAT LOST ITS CORNERS, by name: { "position of batch-inert < downtown-quayside": times it was
     left out of a picture }. Said once on the console. The picture is drawn all the same
     (tools/three/build.mjs), but a thing in this list is a bug: somebody let go of the only copy. */
  /* THE ONLY COPY STAYS. dispose() takes a shape's corners off the card, and seventy places
     call it on whatever hangs on the thing they clear away. Where the arrays had been let go of
     here because the card had them (gpuOnlyAttrs, freeStaticArrays), the shape was then nowhere,
     and whoever still wore it had nothing to draw: three threw. Such a buffer is not deleted by
     dispose. When nobody wears the shape any more it goes as everything goes (leave, below:
     fetched, looked at, packed); on a desktop with the shape itself, when that is collected.
     CBZ.geoGone(g): dispose, by whoever KNOWS it is his and dead (a freed district). */
  const gone = typeof FinalizationRegistry === "function" ? new FinalizationRegistry(function (r) { try { if (r.gl.isBuffer(r.b)) r.gl.deleteBuffer(r.b); } catch (e) {} }) : null;
  const here = function (a) { if (a._cbzGO || a._cbzHeld) return !!(a._cbzArr || a._cbzZ); return !!(a._cbzMake || a._cbzPkIndex || a.isInterleavedBufferAttribute || a._cbzArr); };
  if (CARD) CARD.keep = function (d, a, gl) {
    if (CARD.force || here(a) || a._cbzQ || a._cbzQn || a._cbzPack || a._cbzPkIndex) return false;
    if (!CBZ.isMobileDevice) { if (!gone) return false; if (!a._cbzKept) { a._cbzKept = true; gone.register(a, { gl: gl, b: d.buffer }); } }
    S.kept = (S.kept || 0) + 1; return true;
  };
  CBZ.geoGone = function (g) { if (!CARD) { g.dispose(); return; } const was = CARD.force; CARD.force = true; try { g.dispose(); } finally { CARD.force = was; } };
  /* A PHOTOGRAPHER GIVES THE CARD BACK. The booth of faces and the one of things (city/mugshot.js, city/itemicons.js) each draw in a
     picture of WebGL of their own, and every body, coat and horse they had ever taken stayed there: 23 MB after an evening's races.
     Four seconds after the last picture it all goes, off that card alone; the programs stay, and what is wanted again is sent again. */
  const booths = new WeakMap();
  CBZ.boothRests = function (rend) {
    clearTimeout(booths.get(rend));
    booths.set(rend, setTimeout(function () {
      const gl = rend.getContext(), K = !gl.isContextLost() && self.__cbzGLAttr && self.__cbzGLAttr.get(gl)?.cbz;
      if (K && K.rest) K.rest(function (g) { return !CBZ.geoReuploadable || CBZ.geoReuploadable(g); }, function (t) { return !CBZ.texDisposable || CBZ.texDisposable(t, { shared: true }); });
    }, 4000));
  };
  // the card has it, as it stands: only then may the array here go
  CBZ.onCard = function (a) {
    const r = CBZ.renderer, gl = r && r.getContext && r.getContext(), K = gl && self.__cbzGLAttr && self.__cbzGLAttr.get(gl); if (!K) return !!a._cbzUploaded;
    const b = K.get(a); return !!b && !!b.buffer && b.version === a.version;
  };
  CBZ.resetCardBuffers = function () {
    // The replacement WebGLAttributes cache will repopulate this ledger.
    for (const d of list) if (d?.a) {
      if (d.a._cbzOn === d) d.a._cbzOn = null;
      d.a._cbzUploaded = false;
      d.a = d.g = d.o = null;
    }
    list.length = cardB = at = 0;
  };
  const LOST = CBZ.lostArrays = {};
  if (CARD) CARD.lost = function (o, g, a, what) {
    let n = what + " of " + (o ? o.name || o.type : "?"); for (let p = o && o.parent, k = 0; p && k < 4; p = p.parent) if (p.name) { n += " < " + p.name; k++; }
    const u = g && g.userData || {}; n += " [" + (g ? g.name || g.type : "?") + (g && g._shared ? " shared" : "") + (g && g._cbzFreed ? " freed" : "") + (a && a._cbzGO ? " card" : "") + (a && a._cbzHeld ? " held" : "") + (a && a._cbzNoPack ? " nopack" : "") + (u.wornKit ? " " + u.wornKit : "") + "]";
    if (o && CBZ.streamLost && what !== "again") CBZ.streamLost(o);
    if (LOST[n]) { LOST[n]++; return; } if (Object.keys(LOST).length > 60) return; LOST[n] = 1;
    console.error("[lost corners] " + n);
  };
  if (CARD && CBZ.isMobileDevice) {
    const onCard = (d) => d.dir ? d.size / 3 : d.wide ? d.size / 3 * d.wide : d.size;      // (three small numbers lie there as four, a normal's three floats as four bytes: tools/three/build.mjs)
    CARD.upload = upload;
    CARD.put = function (d, a) { d.a = a; d.g = CARD.g; d.o = CARD.o; d.liveTurn = turn; a._cbzOn = d; list.push(d); cardB += onCard(d); S.bufferCount++; S.bufferBytes += onCard(d); S.bufferPeak = Math.max(S.bufferPeak, cardB); };
    CARD.resize = function (d, n) { cardB += n - d.size; S.bufferBytes += n - d.size; S.bufferPeak = Math.max(S.bufferPeak, cardB); d.size = n; };      // (room asked for by size, core/drawpack.js growPage)
    CARD.take = function (d, a) { cardB -= onCard(d); if (a._cbzOn === d) a._cbzOn = null; d.a = d.g = d.o = null; };
  }
  // may it go: it stands nowhere any more (10 s), it is hidden or waits on a shelf (15 s), or, when memory is short, it is behind you (30 s)
  function past(x, idle) {
    if (!(x._cbzMet >= turn - 1)) return idle > (M.tight ? 300 : 600);
    if (!(x._cbzMetV >= turn - 1)) return idle > (M.tight ? 420 : 900);
    // (what stands within 120 m, though it is behind him: it left the card with the rest, and when he turned round all of it was
    // sent again in one step, 104 ms of a fight; only when there is no other way. What is farther goes when it has not been in the
    // picture for fifteen seconds, and comes back as he turns towards it: ahead, below)
    return !(x._cbzMetV % 1) && idle > (M.tight ? 450 : 900) || M.tight > 1 && idle > 1800;
  }
  const flags = (g) => { for (const k in g.attributes) if (g.attributes[k]) g.attributes[k]._cbzUploaded = false; if (g.index) g.index._cbzUploaded = false; };
  function leave(d, idle, duplicateAge) {
    const a = d.a, g = d.g, o = d.o, K = d.k;
    // Only a superseded copy can be retired early. Keep the full delay
    // for a pool, its transform, the original index and ordinary meshes.
    if (idle <= 300 && (o || !g || a._cbzPack || !(g._cbzStands?.length || g._cbzListed))) return false;
    if (a._cbzSheet) return false;                                             // (core/drawpack.js: every set that moves has its places in it)
    if (o) {
      const own = a === o.instanceMatrix || a === o.instanceColor, seen = o._cbzMetV >= turn - 1;
      /* (A mesh that only ever borrows another's places and has given them back: world/water_planar.js. There is nothing of its own
         to dispose of. It was disposed of all the same, and threw: from the first look at the sea on, every round of this stopped
         there, the rest of that picture's work with it, and the buffer never went.) */
      if (o.instanceMatrix && past(o, idle)) {      // (one that still stands is not disposed of: whoever listens for that takes it for dead)
        if (!seen) o.dispose(); else { if (CBZ.drawPack && CBZ.drawPack.let) CBZ.drawPack.let(o); if (d.a) K.loose(o); }
        if (d.a) K.remove(a); return true;
      }
      if (own ? o._cbzPk && (o._cbzPk.m || o._cbzPk.onL) : !a._cbzPack) { K.loose(o); K.remove(a); return true; }     // (drawn packed since; or another has taken its place)
      return false;
    }
    if (!g || !K.forget) return false;
    if (a._cbzPack) { if (idle > 900 && CBZ.drawPack && CBZ.drawPack.let) { CBZ.drawPack.let(g); if (d.a) K.remove(a); return true; } return false; }
    let own = g.index === a; for (const k in g.attributes) if (g.attributes[k] === a) own = true;
    if (!own) { CARD.force = true; try { K.remove(a); } finally { CARD.force = false; } return true; }                                   // (the shape has other corners now)
    /* ITS CORNERS ARE ON THE CARD TWICE. What stands still is drawn from a sheet and many shapes from one list (core/drawpack.js):
       what was sent for them before they joined stayed, for they do stand in the picture, and nobody drew it again. */
    const twice = g._cbzStands && g._cbzStands.length || g._cbzListed === true;
    if (!twice && !past(g, idle)) return false;
    if (!CBZ.geoReuploadable || !CBZ.geoReuploadable(g)) {                      // (on the card alone: it has to be fetched first, a piece at a time)
      if (!g._cbzBack && !(tick() - g._cbzBackAt < 1800) && CBZ.batchQueueEvict && !here(a) && g.attributes.position && g.attributes.position._cbzUploaded) { g._cbzBack = true; CBZ.batchQueueEvict(g, function () { const n = a._cbzOn; return !!n && tick() - n.at > 600; }, function () { g._cbzBack = false; if (d.a && CBZ.geoReuploadable(g)) { K.forget(g); flags(g); } }, function () { g._cbzBack = false; g._cbzBackAt = tick(); }); }      // (it did not come back, or somebody looked at it: again in half a minute)
      return false;
    }
    const delay = twice ? duplicateAge : 300;
    const index = g.index && g.index._cbzOn;
    if (index && rested(index.at) < delay) return false;
    for (const k in g.attributes) { const n = g.attributes[k]._cbzOn; if (n && rested(n.at) < delay) return false; }      // (corners it shares with one that is drawn)
    return retire(g, K, twice);
  }
  function retire(g, K, twice) {
    if (CBZ.drawPack && CBZ.drawPack.let) CBZ.drawPack.let(g);
    K.forget(g); flags(g); S.left = (S.left || 0) + 1; if (twice) S.twice = (S.twice || 0) + 1; else if (g._cbzMetV >= turn - 1 && g._cbzMetO && !g._cbzAway) { g._cbzAway = true; behind.push(g); }
    for (const k in g.attributes) if (plain(g.attributes[k])) after(g.attributes[k], true); if (g.index && plain(g.index)) after(g.index, true);      // (whoever keeps it on a shelf of his own keeps it packed)
    return true;
  }
  // Accelerate only cold static buffers. Require a complete walk since
  // upload without any live owner, even one hidden by scope or layers.
  // Check every sibling before invalidating the shared vertex bindings.
  // Never read an array getter, request a readback or dispose an object.
  function coldAttribute(a, g, cutoff) {
    if (!plain(a) || a.isInstancedBufferAttribute || a._cbzSheet || a._cbzPack || a._cbzPkIndex) return false;
    const d = a._cbzOn;
    if (d && (d.o || d.g !== g || d.liveTurn >= turn - 1 || playAt[d.at & PAST] > cutoff)) return false;
    if (a._cbzGO || a._cbzHeld) return !!(a._cbzArr?.byteLength || a._cbzZ);
    return !!CBZ.rawArray(a)?.byteLength;
  }
  function coldCopy(d) {
    const g = d.g;
    if (d.liveTurn >= turn - 1 || d.o || !g || !d.k?.forget || g._cbzBack) return false;
    const parked = g._cbzMet >= turn - 1;
    const cutoff = playMS - (parked ? (M.tight ? 7000 : 15000) : (M.tight ? 5000 : 10000));
    if (playAt[d.at & PAST] > cutoff || !g.attributes?.position) return false;
    let own = g.index === d.a;
    if (g.index && !coldAttribute(g.index, g, cutoff)) return false;
    for (const k in g.attributes) {
      const a = g.attributes[k];
      if (!coldAttribute(a, g, cutoff)) return false;
      if (d.a === a) own = true;
    }
    if (!own || !CBZ.geoReuploadable?.(g)) return false;
    const before = cardB;
    retire(g, d.k, g._cbzStands?.length || g._cbzListed === true);
    if (cardB < before) { S.cold++; S.coldBytes += before - cardB; }
    return true;
  }
  function sweep(underLoad) {
    // At 15 FPS the old late-frame path checked 160 buffers per 12
    // frames. One pass over 9,000 buffers could take 45 seconds.
    const now = tick(), delay = M.tight ? 90 : 300;
    const max = underLoad ? 3 : M.tight > 1 ? 16 : 6;
    for (let n = Math.min(list.length, underLoad ? 128 : Math.max(160, M.tight ? Math.ceil(list.length * gap) : 0)), off = 0; n > 0 && off < max && list.length; n--) {
      if (at >= list.length) at = 0;
      const d = list[at];
      if (!d.a) { list[at] = list[list.length - 1]; list.pop(); continue; }
      at++;
      const idle = now - d.at;
      const long = rested(d.at);
      if ((long > delay && leave(d, long, delay)) ||
          (lastPlay >= 0 && idle > 0 && idle < 900 && coldCopy(d))) off++;
    }
  }
  /* THE PHONE SAYS IT IS SHORT (core/playlog.js watch: iOS told the page, and tells it again each time it comes past four fifths of
     what it may hold). What nobody would miss goes at once, all of it in this step: the rooms arrays are opened and sent through,
     those opened ahead that nobody has fetched, the room morph targets are written in, faces and pictures nobody has seen for a
     while, and off the card every shape that has not been drawn for a second and stands nowhere, or a hundred and twenty metres
     off and well outside the picture (ahead, below, brings those back before he has turned to them). -> MB let go of here and now */
  function relief() {
    if (!on()) return 0;
    let n = 0; const card = cardB, now = tick(), r = CBZ.renderer, gl = r && r.getContext && r.getContext(), K = gl && self.__cbzGLAttr && self.__cbzGLAttr.get(gl), c = CBZ.camera, P = morphs(), pics = P ? P.bytes : 0;
    for (const b of scratch) if (b) n += b.byteLength; for (const b of rooms) if (b) n += b.byteLength; if (stage) n += PAGE; scratch.length = rooms.length = 0; stage = null; S.scratchBytes = 0;
    { const was = readyBytes; for (const [s, r] of readies) if (now - r.at > 2) giveBack(forgetReady(s)); n += was - readyBytes; }
    { const was = shelf.held(); while (shelf.tidy(1e6)); n += was - shelf.held(); }
    if (P && P.buffer) { n += P.buffer.byteLength; P.buffer = null; }
    if (CBZ.facesTrim) CBZ.facesTrim(true);
    if (CBZ.cardShelf) CBZ.cardShelf.warned();
    if (c && K) {
      aim(c); const met = new Set();
      for (const d of list.slice()) {
        const g = d.g; if (!d.a || d.o || !g || met.has(g)) continue; met.add(g);
        if (now - d.at < 60 || d.a._cbzPack || g._cbzBack || !d.k || !d.k.forget || !CBZ.geoReuploadable || !CBZ.geoReuploadable(g)) continue;
        if (g._cbzMet >= turn - 1) { const o = g._cbzMetO && g._cbzMetO.deref(); if (g._cbzMetV % 1 || !o || o.geometry !== g || !g.boundingSphere || aside(o, g) >= 0) continue; }
        else if (now - d.at < 120) continue;
        let idle = true; for (const k in g.attributes) { const a = g.attributes[k], on = a && a._cbzOn; if (a._cbzSheet || a._cbzPack || on && now - on.at < 60) idle = false; } if (g.index && g.index._cbzOn && now - g.index._cbzOn.at < 60) idle = false;
        if (idle) retire(g, d.k, false);
      }
    }
    S.relieved = (S.relieved || 0) + 1; return (n + Math.max(0, card - cardB) + (P ? Math.max(0, pics - P.bytes) : 0)) / 1048576;
  }
  /* BEFORE HE HAS TURNED ALL THE WAY. What left the card though it stands is sent again when the eye has come within forty degrees
     of its picture's edge, a megabyte and a half in a step, so the turn finds it there. (What a still faster turn meets is sent
     when it is drawn, as everything is: nothing is ever missing.) The index goes with its draw: it belongs to a binding. */
  /* THE SAME FOR WHAT HAS JUST BEEN PUT INTO THE WORLD: a street is hung in well before it can be seen (core/citystream.js), and
     nothing of it was sent until the first frame that drew it, all at once. coming(roots): its small things join a sheet and its
     pools' shapes the list (core/drawpack.js soon), its pictures are painted and sent in pieces (core/fxwarm.js), and the rest goes
     up nearest first, opened by the other thread. Two megabytes and two milliseconds a step for all of it. */
  const roots = [];
  // (one job for all of them, and it holds nobody: each street had its own, eighty stood in line behind a fast car, and each kept its street,
  // its houses and their pictures in memory when he had long been out of it)
  const comers = []; let comer = null;
  function* pictures() {
    while (comers.length) {
      const L = []; for (const w of comers.splice(0, 12)) { const o = w.deref(); if (o && inWorld(o) && !(CBZ.streamFreed && CBZ.streamFreed(o))) L.push(o); }
      if (L.length) yield* CBZ.uploadSteps(L, { bytes: 5e5, pics: true, large: LARGE, later: deferredPictures });
      yield;
    }
  }
  function coming(L) {
    if (!on() || !CARD || CBZ.cardUp || !L || !L.length) return; let any = false;
    for (const o of L) if (o && o.isObject3D) { roots.push(o); comers.push(new WeakRef(o)); any = true; }
    if (any && CBZ.uploadSteps && CBZ.inPieces && !(comer && !comer.done)) comer = CBZ.inPieces(pictures(), { name: "a street's pictures" });
  }
  /* A LARGE PICTURE WAITS UNTIL HE IS NEAR. The wall of the situation room (2048 x 512) and the war map lay on the card nine megabytes large
     before he had ever been in that town: they hang deep in a house that had been put up five hundred metres off. Whoever comes within
     NEARBY of one has it sent then, a piece a frame, long before he can stand in front of it. */
  const LARGE = 4e5, NEARBY = 160, LATER = []; let laterN = 0;
  // A deferred upload must not own an entire detached district.
  const pendingPictures = new WeakSet();
  const deferredPictures = { push(o) {
    if (!pendingPictures.has(o)) { LATER.push(new WeakRef(o)); pendingPictures.add(o); }
  } };
  function nearby() {
    if (!LATER.length || ++laterN % 20) return; const c = CBZ.camera, L = []; let w = 0; if (!c) return;
    for (const ref of LATER) {
      const o = ref.deref(); if (!o) continue;
      if (CBZ.streamFreed && CBZ.streamFreed(o)) { pendingPictures.delete(o); continue; }
      const s = o.geometry && o.geometry.boundingSphere, e = o.matrixWorld.elements, q = s ? s.center : _0;
      const d = Math.hypot(e[0] * q.x + e[4] * q.y + e[8] * q.z + e[12] - c.position.x, e[2] * q.x + e[6] * q.y + e[10] * q.z + e[14] - c.position.z) - (s ? s.radius : 0);
      const range = M.tight && !CBZ.player?.driving && !CBZ.player?._aircraft ? 70 : NEARBY;
      if (d > range || !inWorld(o)) { LATER[w++] = ref; continue; }
      pendingPictures.delete(o); L.push(o);
    }
    LATER.length = w; if (L.length && CBZ.uploadSteps && CBZ.inPieces) CBZ.inPieces(CBZ.uploadSteps(L, { bytes: 5e5, pics: true, all: true }), { name: "large pictures near by" });
  }
  const inWorld = (o) => { for (; o; o = o.parent) if (o === CBZ.scene) return true; return false; };
  function unroll(until) {
    let n = 0;
    while (roots.length && ++n < 400 && !(n % 32 === 0 && performance.now() > until)) {
      const o = roots.pop(), g = o.geometry; if (CBZ.streamFreed && CBZ.streamFreed(o) || o.visible === false && !o._cbzFarcullHid && !o._cbzScopeHidden) continue;
      if (g && g.attributes && g.attributes.position && !g._cbzAway && !g._cbzNoDraw && !o.isSkinnedMesh && !(o.udV && o.udV.dynamic) && !g.attributes.position._cbzOn) { g._cbzAway = g._cbzNew = true; g._cbzMetO = new WeakRef(o); behind.push(g); sorted = 0; }
      for (let i = 0; i < o.children.length; i++) roots.push(o.children[i]);
    }
  }
  let turn8 = 0, sorted = 0, lookX = 0, lookZ = 1; const next = [];
  const behind = [], _d = CBZ.THREE || window.THREE ? new THREE.Vector3() : null;
  // who is next: what stands within forty degrees of the picture's edge, or within sixty metres, nearest first; then what has just come, on any side
  // where the lens is, which way it looks over the ground, and how far to a side "toward it" is
  const V = { px: 0, pz: 0, fx: 0, fz: 1, half: 0 };
  function aim(c) { c.getWorldDirection(_d); const f = Math.hypot(_d.x, _d.z) || 1; V.fx = _d.x / f; V.fz = _d.z / f; V.half = Math.min(2.6, Math.atan(Math.tan(c.fov * Math.PI / 360) * c.aspect) + 0.7); V.px = c.position.x; V.pz = c.position.z; }
  // how far off a shape is (from aim's place), below nought if it is over sixty metres off and forty degrees outside the picture
  function aside(o, g) {
    const s = o.isInstancedMesh ? o.boundingSphere : g.boundingSphere, e = o.matrixWorld.elements, q = s ? s.center : _0, R = s ? s.radius : 5, x = e[0] * q.x + e[4] * q.y + e[8] * q.z + e[12] - V.px, z = e[2] * q.x + e[6] * q.y + e[10] * q.z + e[14] - V.pz, l = Math.hypot(x, z), d = Math.max(0, l - R);
    return d > 60 && Math.acos(Math.max(-1, Math.min(1, (x * V.fx + z * V.fz) / l))) - Math.asin(Math.min(1, R / l)) > V.half ? -d : d;
  }
  function order(c) {
    turn8++; aim(c); let w = 0; next.length = 0;
    for (let i = 0; i < behind.length; i++) {
      const g = behind[i], o = g._cbzMetO && g._cbzMetO.deref(), P = g.attributes.position;
      if (!o || !P || P._cbzOn || g !== o.geometry || !o.parent) { g._cbzAway = false; continue; }
      behind[w++] = g;
      const q = aside(o, g); let d = Math.abs(q);
      // (nobody will send it yet: it lies packed till then. Every street that was hung in waited here with its arrays open)
      if (d > 400 && (i + turn8) % 8 === 0) lookGeo(g, true, 120);
      // (its street is put away: the mesh hangs in its parcel, and the parcel nowhere. It keeps its place in line, and nothing of it is sent)
      if (!inWorld(o)) continue;
      // (new ones all round him, when those are done. Not where memory is short: a town set up round a man who stands still went to the
      // card whole, two thirds of it behind him, and what is near and behind him is the last to leave. As he turns it is in line)
      if (q < 0) { if (g._cbzNew !== true || d > 400 || M.tight > 1) continue; d += 1000; }
      let up = true; for (let p = o; p; p = p.parent) if (!p.visible && !p._cbzScopeHidden && !(p._cbzFarcullHid && d < 150)) { up = false; break; }
      // (sent once and never drawn, a house stands before it: it left again, and is not sent every ten seconds)
      if (up && !(d > 60 && g._cbzNew !== true && g._cbzSent && tick() - g._cbzSent < 1800)) { g._cbzNear = d; next.push(g); }
    }
    behind.length = w; next.sort(function (a, b) { return a._cbzNear - b._cbzNear; }); if (next.length > 200) next.length = 200;
  }
  const _0 = { x: 0, y: 0, z: 0 };
  function ahead(late) {
    const c = CBZ.camera, r = CBZ.renderer, gl = r && r.getContext && r.getContext(), K = gl && self.__cbzGLAttr && self.__cbzGLAttr.get(gl); if (!K || !c) { roots.length = 0; return; }
    const t0 = performance.now(), until = t0 + (late ? 1 : 2), most = late ? 1e6 : 2e6;
    if (roots.length) unroll(until);
    if (!behind.length) return;
    const m = c.matrixWorld.elements, h = Math.hypot(m[8], m[10]) || 1; if (--sorted <= 0 || (m[8] * lookX + m[10] * lookZ) / h < 0.985) { sorted = 12; lookX = m[8] / h; lookZ = m[10] / h; order(c); }      // (at once when he has turned ten degrees)
    let sent = 0;
    for (let i = 0; i < next.length && sent < most && performance.now() < until; i++) {
      const g = next[i], o = g && g._cbzMetO && g._cbzMetO.deref(); const P = o && g.attributes.position; if (!P || P._cbzOn) { next[i] = null; continue; }      // (it may have been emptied since it was put in line)
      if (!g._cbzStands && CBZ.drawPack && CBZ.drawPack.soon && CBZ.drawPack.soon(o)) { g._cbzAway = false; const k = behind.indexOf(g); if (k >= 0) { behind[k] = behind[behind.length - 1]; behind.pop(); } next[i] = null; continue; }
      let here = true; for (const k in g.attributes) { const a = g.attributes[k]; if (a && a._cbzZ && !want(a)) here = false; }
      if (!here) continue;      // (it is being opened; the next in line meanwhile)
      const G = CARD.g, O = CARD.o; CARD.g = g; CARD.o = null;
      try { for (const k in g.attributes) { const a = g.attributes[k]; if (!a || a.isInstancedBufferAttribute || a.isInterleavedBufferAttribute || a._cbzPack) continue; K.update(a, gl.ARRAY_BUFFER); if (a._cbzOn) sent += a._cbzOn.size; } } finally { CARD.g = G; CARD.o = O; }
      g._cbzSent = tick(); g._cbzNew = false; next[i] = null; S.ahead = (S.ahead || 0) + 1;
    }
    let w = 0; for (let i = 0; i < next.length; i++) if (next[i]) next[w++] = next[i]; next.length = w;
  }
  let waited = 0;
  function frame(dt) {
    if (!on()) return;
    if (CARD) {
      CARD.t = tick();
      stamp(CBZ.game?.state === "playing" && !CBZ.cardUp && !CBZ.loopHold && !document.hidden);
    }
    for (let i = 0; i < was.length; i++) { const s = was[i]._cbzWas; if (zState[s] === OPENED) empty(s); } was.length = 0;
    awayStep();
    shelf.tidy(dt > 0.045 ? 16384 : 98304); goneBy(64); again();
    const play = !!CBZ.game && CBZ.game.state === "playing"; if (back.length) takeBack(); if (!play && !fresh.length && !job && !half) return;
    const t0 = performance.now(), late = (dt > 0.045 || (CBZ.stepLoad && CBZ.stepLoad() > 0)) && M.tight < 2 && !CBZ.cardUp;      // (packing can wait for a quieter moment: core/loop.js stepLoad)
    if (readies.size) trimReady();
    if (CARD && play) {
      const before = S.bufferBytes;
      ahead(late);
      S.preparedBytes += S.bufferBytes - before;
      askOpen(); nearby();
    }
    // (until the first round is done the number is not known, and that is when a phone comes to hold the most: as if it were near the
    // limit, which is where both worlds are. The number then says what it is)
    if (play && !M.known && !M.tight && CFG.MEMORY_WATCH !== false) M.tight = 1;
    if (play) { played++; if (M.known && played % 60 === 0) weigh(); }
    // (a long frame sends as much as a short one: it sent a third, and at ten frames a second thirty megabytes stood in line)
    const helped = !job && hire() !== null; if (helped && dueToSend()) sendOff(CBZ.cardUp ? 4e6 : 1.5e6);
    // (a piece of 32 KB is the least it can do, half a millisecond or more whatever time it is given: in a hard moment it
    // takes one step in three for all it has to do, unless half of what may wait is waiting; one in two when memory is short)
    // (behind the card there is time: the first round is done before he sees anything, and the number is known from the start)
    if (play) walk(performance.now() + (CBZ.cardUp ? 6 : late ? 0.15 : 0.5), share(Math.max(walked, wasWalked), CBZ.cardUp ? 1600 : M.known ? 128 : 400));
    if (play) others(share(born.length, CBZ.cardUp ? 400 : 200));      // (some thirty thousand of them)
    /* WELL OVER THE LIMIT, NOBODY WAITS FOR THE PHONE TO SAY SO (relief, above). It says it late or not at all. One long frame;
       again after ten seconds if it is still so. */
    if (play && !CBZ.cardUp && M.tight > 1 && M.mb > M.hard + 40 && playMS - relievedAt > 10000) { relievedAt = playMS; S.overdue = (S.overdue || 0) + 1; relief(); }
    if (play && (M.tight || !late || !(waited % 12))) sweep(late);
    if (late && play && (helped || freshB < BACKLOG / 2) && (++waited % (M.tight ? 2 : 3))) return;
    if (!helped) work(t0 + (CBZ.cardUp ? 8 : late ? (M.tight ? 1 : 0.2) : M.tight ? 2.5 : fresh.length ? 1.6 : 1));
    S.packMs += performance.now() - t0;
  }
  if (CBZ.onAlways) CBZ.onAlways(99.97, frame);
  /* What is on the card and stands nowhere, by name: [MB, buffers, name]. For whoever looks for the next one. */
  function strays() {
    const by = {}; for (const d of list) { if (!d.a) continue; const x = d.o || d.g; if (x && x._cbzMet >= turn - 1) continue; const k = x ? x.name || (d.o ? "pool" : "shape") + " " + (d.g && d.g.type || "") : "?"; const e = by[k] || (by[k] = [0, 0, k]); e[0] += d.size / 1048576; e[1]++; }
    return Object.values(by).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 40);
  }
  // the pictures of morph targets on the card (tools/three/morph-texture.js): how many, and their bytes
  function morphs() { const r = CBZ.renderer, gl = r && r.getContext && r.getContext(), K = gl && self.__cbzGLAttr && self.__cbzGLAttr.get(gl); return K && K.cbz && K.cbz.morphs ? K.cbz.morphs() : null; }
  CBZ.held = { stats: S, store: shelf, size: size, drop: drop, morphs: morphs, probe: probe, open: open, peek: peek, copy: copy, borrow: borrow, back: handBack, after: after, rest: rest, want: want, coming: coming, relief: relief, asItWas: asItWas, frame: frame, all: all, put: put, card: function () { return { packed: packedN, pieces: shelf.stats.pieces, gaps: shelf.stats.dead / 1048576, moved: shelf.stats.moved / 1048576, decoded: readyBytes / 1048576, opening: opening / 1048576, mb: cardB / 1048576, buffers: list.length, waits: freshB / 1048576, queued: queue.length / 2, flying: flying / 1048576, worker: !!hand, coming: behind.length + roots.length }; }, strays: strays,
    // every array of corners alive, by what keeps it open: MB and how many
    census: function () {
      const R = {}, put = function (k, b) { const e = R[k] || (R[k] = [0, 0]); e[0] += b / 1048576; e[1]++; };
      for (const w of born) {
        const a = w.deref(); if (!a) continue; const v = a._cbzGO || a._cbzHeld ? a._cbzArr : a._cbzPkIndex ? a._cbzPkArr : a.array, met = a._cbzTurn >= turn - 1 ? "scene, " : "shelf, "; if (a._cbzZ) { put("packed", size(a)[1]); continue; } if (!v) continue;
        put(met + (a._cbzNoPack ? "does not pack" : !plain(a) ? "written to" : a._cbzPkIndex && !a._cbzHeld ? "index" : young(a) ? "young" : a._cbzFresh ? "just sent up" : a._cbzAsk ? "waits its turn" : !a._cbzOn && !a._cbzUploaded ? "not on the card" : "read lately"), v.byteLength);
      }
      return R;
    } };
})();

/* ============================================================
   core/heldpack.js — WHAT NOBODY READS IS HELD PACKED (phones and tablets).

   iOS can reclaim a page under pressure. The limit depends on the device and current load. After two trips across the
   country it held 396 MB of arrays, against 123 MB on the graphics card (weighed
   20 Dec 2026): walls and rooms that had never been drawn, and second copies of what
   the card already had, kept in case a ray or a collapse asked for them. They are
   boxes, mostly: the same twenty-four corners, normals and colours over and over.
   Packed they take a tenth to a quarter of the room, and they open faster than the
   card takes them (hundreds of MB a second).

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
  const CHUNK = 32768;                 // bytes packed in one go
  const REST = 600;                    // frames unread before an unseen array is packed
  const STATIC = 35044;
  const S = { packed: 0, opened: 0, openMs: 0, packMs: 0, inHand: 0, readied: 0 };

  /* ---- the packing: bytes seen before are named by how far back they stand --- */
  // (closed in itself, not a name from outside: its own text is what the worker below runs)
  function packer(CHUNK) {
    const HB = 13, HT = new Int32Array(1 << HB);
    const OUT = new Uint8Array(CHUNK * 2), ALT = new Uint8Array(CHUNK * 2), lanes = new Uint8Array(CHUNK);
    function pack(s, o) {
      const n = s.length, end = n - 5;
      let i = 0, a = 0, w = 1, miss = 0;
      HT.fill(-1);
      const rest = function (r) { while (r >= 255) { o[w++] = 255; r -= 255; } o[w++] = r; };
      while (i < end) {
        const v = s[i] | s[i + 1] << 8 | s[i + 2] << 16 | s[i + 3] << 24, h = Math.imul(v, 0x9E3779B1) >>> (32 - HB), c = HT[h];
        HT[h] = i;
        if (c >= 0 && s[c] === s[i] && s[c + 1] === s[i + 1] && s[c + 2] === s[i + 2] && s[c + 3] === s[i + 3]) {
          let l = 4; while (i + l < n && s[c + l] === s[i + l]) l++;
          const L = i - a, M = l - 4, d = i - c;
          o[w++] = (L < 15 ? L : 15) << 4 | (M < 15 ? M : 15);
          if (L >= 15) rest(L - 15);
          for (let k = 0; k < L; k++) o[w++] = s[a + k];
          o[w++] = d & 255; o[w++] = d >> 8;
          if (M >= 15) rest(M - 15);
          i += l; a = i; miss = 0;
        } else i += 1 + (miss++ >> 5);
      }
      const L = n - a;
      o[w++] = (L < 15 ? L : 15) << 4; if (L >= 15) rest(L - 15);
      for (let k = 0; k < L; k++) o[w++] = s[a + k];
      return w;
    }
    // the same corner of the box before it: what stays the same is a row of noughts, whole numbers so that not a bit is lost
    function words(a) { const b = a.BYTES_PER_ELEMENT; return b === 4 ? new Int32Array(a.buffer, a.byteOffset, a.length) : b === 2 ? new Int16Array(a.buffer, a.byteOffset, a.length) : null; }
    const T4 = new Int32Array(CHUNK / 4), T2 = new Int16Array(CHUNK / 2);
    T4[0] = 1;
    const littleEndian = new Uint8Array(T4.buffer)[0] === 1;
    // (Safari counts an array that made its own room twice: when it is made, and again when somebody asks for its .buffer or hands
    // it to the card. One made over a buffer is counted once)
    const cut = (a, n) => { const d = new Uint8Array(new ArrayBuffer(n)); d.set(a.subarray(0, n)); return d; };
    // the piece of src that begins at byte o (st: how many numbers a corner has)
    function piece(src, st, o) {
      const n = Math.min(CHUNK, src.byteLength - o);
      const b = src.BYTES_PER_ELEMENT, bytes = new Uint8Array(src.buffer, src.byteOffset + o, n);
      // Triangle lists repeat entire XYZ corners in different orders. A
      // difference from the preceding vertex hides those exact matches.
      // Store mode 1 for direct bytes, 0 for the original predictor and
      // 2..64 for byte lanes. Each chunk chooses independently.
      const xyz = b === 4 && st === 3;
      const W = xyz ? null : words(src);
      let end;
      if (W && st) {
        const T = b === 4 ? T4 : T2, i0 = o / b, m = n / b;
        for (let i = 0; i < m; i++) { const k = i0 + i; T[i] = k >= st ? W[k] - W[k - st] : W[k]; }
        end = pack(new Uint8Array(T.buffer, 0, n), OUT);
      } else end = pack(bytes, OUT);
      // Smooth curved surfaces are poor delta streams. Group like bytes of
      // each vertex instead (e.g. the high byte of every x). Preserve all
      // bits, including sign-of-zero, and keep the smaller encoding.
      const stride = b * st;
      if (end > n * (xyz ? 0.30 : 0.50) && stride > 1 && stride <= 64 && n >= 768) {
        let pos = 0;
        for (let j = 0; j < stride; j++) for (let k = j; k < n; k += stride) lanes[pos++] = bytes[k];
        const alt = pack(lanes.subarray(0, n), ALT);
        if (alt < end) { ALT[0] = stride; return cut(ALT, alt); }
      }
      OUT[0] = xyz ? 1 : 0;
      return cut(OUT, end);
    }
    function unpack(z, d, w, n) {          // z into d[w .. w + n]
      const stop = w + n; let i = 1;
      for (;;) {
        const t = z[i++]; let L = t >> 4, b;
        if (L === 15) do { b = z[i++]; L += b; } while (b === 255);
        if (L > 32 && z.length > 4096) { d.set(z.subarray(i, i + L), w);   // (a small piece is never asked for a view of itself: own, below)
         w += L; i += L; } else for (let k = 0; k < L; k++) d[w++] = z[i++];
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
    // the whole of it: B bytes, numbers of b bytes, st of them a corner
    function whole(p, B, b, st, scratch) {
      const d = scratch || new Uint8Array(new ArrayBuffer(B));
      const W = b === 4 ? new Int32Array(d.buffer) : b === 2 ? new Int16Array(d.buffer) : null;
      for (let i = 0, w = 0; w < B; i++, w += CHUNK) {
        const stride = p[i][0], n = Math.min(CHUNK, B - w);
        if (stride > 1) {
          unpack(p[i], lanes, 0, n);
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
          unpack(p[i], d, w, n);
          // The predictor can reference a vertex in the previous chunk.
          if (!stride && W && st) for (let k = Math.max(st, w / b), end = (w + n) / b; k < end; k++) W[k] += W[k - st];
        }
      }
      return d.buffer;
    }
    return { piece: piece, words: words, whole: whole };
  }
  const PACKER = packer(CHUNK);
  /* A SMALL PIECE HAS NO BUFFER OBJECT. Made over an ArrayBuffer of its own it is three things (view, buffer, the
     buffer's room) where new Uint8Array(piece) is one and its bytes, for as long as nobody asks it for .buffer or a
     subarray. Nobody here does (unpack copies it byte by byte, and what goes to the other thread is a copy, askOpen). */
  const own = (p) => p.length <= 4096 ? new Uint8Array(p) : p;
  const lent = (p) => p.length <= 4096 ? p.slice() : p;
  /* A NORMAL IS PACKED AS THREE BYTES. Of 72 MB of packed corners 20 were directions in floats, which hardly pack: 6.3 MB as
     bytes (Gang City, 31 Dec 2026). They lie on the card so too (tools/three/build.mjs, _cbzDir), at most 0.4 degrees off, and
     whoever reads `array` gets floats. Only what is a "normal" by name and of length one throughout; packed again it is the same. */
  function bytesOf(h, src) {
    if (!(h._cbzDir > 0) || !(src instanceof Float32Array) || src.length % 3) return src;
    const n = src.length, q = new Int8Array(new ArrayBuffer(n));
    for (let i = 0; i < n; i += 3) {
      const x = src[i], y = src[i + 1], z = src[i + 2], l = x * x + y * y + z * z;
      if (l !== 0 && !(l > 0.98 && l < 1.02)) return src;
      q[i] = Math.max(-127, Math.min(127, Math.round(x * 127))); q[i + 1] = Math.max(-127, Math.min(127, Math.round(y * 127))); q[i + 2] = Math.max(-127, Math.min(127, Math.round(z * 127)));
    }
    return q;
  }
  function widen(q, f) { for (let i = 0; i < q.length; i++) f[i] = q[i] / 127; return f; }      // (q may be the last quarter of f's own room)
  const packedB = (Z) => Z.K.BYTES_PER_ELEMENT;                                                // (Z.K: the kind that is packed, Z.T the kind that is read)
  // Z opened into `d`, as large as what is read
  function decode(Z, d) {
    if (Z.K === Z.T) return new Z.T(PACKER.whole(Z.p, Z.n * packedB(Z), packedB(Z), Z.st, d), 0, Z.n);
    PACKER.whole(Z.p, Z.n, 1, Z.st, new Uint8Array(d.buffer, Z.n * 3, Z.n));
    return widen(new Int8Array(d.buffer, Z.n * 3, Z.n), new Float32Array(d.buffer, 0, Z.n));
  }
  const fromReady = (Z) => Z.K === Z.T ? new Z.T(Z.ready) : widen(new Z.K(Z.ready), new Z.T(new ArrayBuffer(Z.n * 4)));
  /* ---- one array at a time, a chunk at a time --------------------------------- */
  let job = null;                      // { h, src, W, st, o, parts, v, seen }
  const queue = [], fresh = [];        // (fresh: the card has them since just now)
  let freshB = 0;
  function begin(h, st) {
    const src = h._cbzArr; if (!src) return null;
    return { h: h, src: src, put: null, st: st, o: 0, parts: [], v: h.version, seen: h._cbzSeen };
  }
  const moved = (J) => J.h._cbzArr !== J.src || J.h.version !== J.v || (!J.f && J.h._cbzSeen !== J.seen);
  function step(J) {                   // false: more to do
    if (!J.put) J.put = bytesOf(J.h, J.src);
    J.parts.push(own(PACKER.piece(J.put, J.st, J.o))); J.o += CHUNK;
    return J.o >= J.put.byteLength;
  }
  // Only the compressed bytes are immutable. Different meshes may use the
  // same backup, never the same mutable array when opened. A hit must match
  // every byte. Similar meshes often alternate two chunks with the
  // same sampled key. Keep the two most recent candidates per key,
  // both weak, so a discarded district never stays alive for the cache.
  const shared = [];
  S.cold = S.coldBytes = 0;
  S.preparedBytes = S.bufferCount = S.geometryBytes = S.bufferBytes = S.bufferPeak = S.reusedBytes = S.sentBytes = S.stageBytes = 0;
  const BUCKETS = 16384;
  function sameChunk(p, q, n) {
    if (!q || q.length !== n) return false;
    for (let i = 0; i < n; i++) if (p[i] !== q[i]) return false;
    return true;
  }
  function intern(p) {
    const n = p.length;
    if (n < 96) return p;
    let key = n;
    for (let i = 0; i < 8; i++) {
      const k = i * n >>> 3;
      key = Math.imul(key ^ p[k] ^ (p[k + 1] << 8) ^ (p[k + 2] << 16) ^ (p[k + 3] << 24), 16777619);
    }
    key = (key ^ (key >>> 16)) & (BUCKETS - 1);
    const first = shared[key], a = first?.deref();
    if (sameChunk(p, a, n)) { S.reusedBytes += n; return a; }
    const next = shared[key + BUCKETS], b = next?.deref();
    if (sameChunk(p, b, n)) {
      shared[key] = next;
      shared[key + BUCKETS] = first;
      S.reusedBytes += n;
      return b;
    }
    if (a) shared[key + BUCKETS] = first;
    shared[key] = new WeakRef(p);
    return p;
  }
  function finish(J) {
    const h = J.h, src = J.src; let z = 0; for (const p of J.parts) z += p.length;
    if (z > src.byteLength * 0.9) {
      // A poorly compressible buffer still needs one recoverable copy.
      h._cbzNoPack = true;

      return;
    }
    for (let i = 0; i < J.parts.length; i++) J.parts[i] = intern(J.parts[i]);
    h._cbzZ = { p: J.parts.slice(), T:          // (a list grown by push has room for more)
      src.constructor, K: J.K || J.put.constructor, n: src.length, st: (J.K || J.put).BYTES_PER_ELEMENT > 1 ? J.st : 0, z: z, at: tick(), r: new WeakRef(src.buffer), o: src.byteOffset };
    h._cbzArr = null; if (h._cbzGO) h._cbzGone = false;
    S.packed++;
  }
  // (core/batch.js GO_ARRAY asks) the array again: the very one, if anybody still has it
  function open(h) {
    const Z = h._cbzZ; if (!Z) return null;
    const t0 = performance.now(), had = Z.r.deref(); let a;
    if (had) a = new Z.T(had, Z.o, Z.n);
    else if (Z.ready) { a = fromReady(Z); S.readied++; }      // (another thread has opened it: want, below)
    else a = decode(Z, new Uint8Array(new ArrayBuffer(Z.n * Z.T.BYTES_PER_ELEMENT)));
    if (Z.ready) forgetReady(Z);
    h._cbzZ = null; h._cbzArr = a; h._cbzN = (h._cbzN | 0) + 1;
    if (h._cbzCuts) { CBZ.landCuts(h, a); S.opened++; S.openMs += performance.now() - t0; return a; }      // (houses have been taken out of it since it was packed, core/batch.js: it is not what it was)
    h._cbzWas = Z; Z.v = h.version; Z.at = tick(); was.push(h);
    S.opened++; S.openMs += performance.now() - t0;
    return a;
  }
  // Read-only inputs for a one-shot table upload. Each slot lasts until
  // the next shape. Never attach scratch to a mesh or expose it to gameplay.
  // Dynamic land cuts still take the normal mutable path.
  const scratch = [];
  S.borrowBytes = S.scratchBytes = S.uploadBorrowBytes = 0;
  function borrow(h, slot) {
    const Z = h._cbzZ;
    if (!Z || h._cbzCuts || slot < 0 || slot > 5) return open(h);
    const B = Z.n * Z.T.BYTES_PER_ELEMENT;
    const had = Z.r.deref();
    if (had) return new Z.T(had, Z.o, Z.n);
    if (Z.ready) {
      const a = fromReady(Z);
      forgetReady(Z); S.readied++; return a;
    }
    if (B > CHUNK * 6) return open(h);
    return decodeIntoSlot(Z, B, slot);
  }
  // Slot six belongs to WebGLAttributes.createBuffer alone. bufferData
  // consumes this view before the upload callback can draw another mesh.
  // A ray, an edit, or even that callback still gets its own mutable array.
  const UPLOAD_SLOT = 6;
  function upload(a) {
    const Z = a._cbzZ;
    if (!Z || !plain(a) || !on() || a._cbzArr || a._cbzCuts || a._cbzPkIndex || a._cbzQ || a._cbzQn ||
        Z.ready || Z.r.deref()) return;
    const B = Z.n * Z.T.BYTES_PER_ELEMENT;
    if (B > 1048576) return;
    S.uploadBorrowBytes += B;
    if (Z.K === Z.T) return decodeIntoSlot(Z, B, UPLOAD_SLOT);
    CARD.small = a; a._cbzDir = 2;                                       // (the card takes the bytes as they are)
    return new Z.K(PACKER.whole(Z.p, Z.n, 1, Z.st, slotOf(Z.n, UPLOAD_SLOT)), 0, Z.n);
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
  const decodeIntoSlot = (Z, B, slot) => decode(Z, slotOf(B, slot));
  // opened for the card and for nobody else (core/instcull.js, from inside three's upload): it is packed as it was
  const was = [];
  function asItWas(h) {
    const Z = h._cbzWas; h._cbzWas = null;
    if (!Z || !h._cbzArr || Z.v !== h.version || Z.at !== tick()) return;
    Z.r = new WeakRef(h._cbzArr.buffer); Z.o = h._cbzArr.byteOffset; Z.at = tick();
    h._cbzArr = null; h._cbzZ = Z; if (h._cbzGO) h._cbzGone = false;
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
    if (h._cbzZ) { if (tick() - h._cbzZ.at > 7200 && h._cbzZ.r.deref()) { open(h); h._cbzNoPack = true; S.inHand++; } return; }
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
     seconds: the arrays in JS, the packed ones, what is on the card, and how many things
     there are. CBZ.memory.mb is their sum over a start (base) that this walk cannot see:
     the scripts and what the engine makes of them, every record that hangs in no scene. It
     grows while the game is new (code is compiled as it is first met) and then hardly any
     more: weighed at five stops of two trips on 22 Dec, Chrome's own count less this walk's
     was 330 at the start, then 373, 398, 396, 413, which is what base below follows, to
     within sixteen; on 24 Dec 350 at the start and some 450 after 1,500 frames of walking. The page of single files holds
     114 MB of script text, the released one 27, and is so much smaller. What is on the card is exact, buffer by buffer. Near the limit (core/citystream.js asks) the farthest
     districts are let go first. */
  const M = CBZ.memory = { mb: 0, arrays: 0, card: 0, things: 0, parked: 0, limit: 0, hard: 1e9, tight: 0, at: 0, base: 350, packed: 0, packedTo: 0 };          // (packed: what the packed ones would take open, and what they take)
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
    if (h._cbzZ) { sum.raw += h._cbzZ.n * h._cbzZ.T.BYTES_PER_ELEMENT; sum.z += h._cbzZ.z; }
    sum.js += a ? a.byteLength : h._cbzZ ? h._cbzZ.z : Q ? (Q._cbzZ ? (sum.raw += h.count * 6, sum.z += Q._cbzZ.z, Q._cbzZ.z) : h.count * 6) : 0;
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
      const v = a._cbzGO || a._cbzHeld ? a._cbzArr : a._cbzPkIndex ? a._cbzPkArr : a.array; bornSum += v ? v.byteLength : a._cbzZ ? a._cbzZ.z : 0;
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
  function weigh() {
    // (a turn that has already met more than the whole of the last one: the number does not wait for its end to rise)
    if (sum) { M.arrays = Math.max(M.arrays, (sum.js + Math.max(bornB, bornSum)) / 1048576); M.things = Math.max(M.things, sum.n); }
    M.base = 350 + TEXT + 120 * (1 - Math.exp(-played / 900)); M.card = (cardB + FRAME_B()) / 1048576 + (M.pictures || 0);
    M.mb = M.base + M.arrays + M.card + M.things * THING / 1048576; M.at = tick();
    if (CBZ.memoryWatch) try { CBZ.memoryWatch(M); } catch (e) {}
  }
  function newTurn() {
    if (sum) {
      const px = CBZ.renderer && CBZ.renderer.info ? CBZ.renderer.info.memory.textures : 0;
      M.arrays = (sum.js + Math.max(bornB, bornSum)) / 1048576; M.pictures = px * 0.3; M.things = sum.n; M.parked = sum.away; M.packed = sum.raw / 1048576; M.packedTo = sum.z / 1048576;
      M.known = true; weigh();
    }
    wasWalked = walked; walked = 0; turn++; sum = { js: 0, n: 0, away: 0, raw: 0, z: 0 };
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
      const url = URL.createObjectURL(new Blob(["(" + String(function (P, CHUNK) {
        const KIND = { 1: Uint8Array, 2: Int16Array, 4: Int32Array, 8: Float64Array }; let bank = null;
        let long = null;
        self.onmessage = function (e) {
          // (playlog.js, watch: how long a function takes that has run before. The first time says nothing)
          if (e.data.probe !== undefined) {
            if (!long) { long = new Function("x", "b", "d", e.data.probe); long(1); return; }
            const t = performance.now(); long(1); self.postMessage({ probe: performance.now() - t }); return;
          }
          const Q = e.data.open; if (Q) { const got = Q.map(function (q) { return P.whole(q.p, q.B, q.b, q.st); }); self.postMessage({ id: e.data.id, got: got }, got); return; }
          if (e.data.page) {
            const D = e.data; if (!D.at && (!bank || bank.length < D.all)) bank = new Uint8Array(new ArrayBuffer(D.all));
            bank.set(new Uint8Array(D.page, 0, D.n), D.at); return;
          }
          const st = e.data.st, res = [], give = [], L = e.data.list.map(function (q) { return new KIND[q[0]](bank.buffer, q[1], q[2]); });
          if (bank.length > 1048576) bank = null;      // (one big batch is no reason to keep the room for it)
          for (let i = 0; i < L.length; i++) { const p = []; for (let o = 0; o < L[i].byteLength; o += CHUNK) { const z = P.piece(L[i], st[i], o); p.push(z); give.push(z.buffer); } res.push(p); }
          self.postMessage({ id: e.data.id, res: res }, give);
        };
      }) + ")((" + String(packer) + ")(" + CHUNK + ")," + CHUNK + ")"], { type: "text/javascript" }));
      hand = new Worker(url);
      hand.onmessage = function (e) { if (e.data.probe !== undefined) { if (probed) probed(e.data.probe); return; } back.push(e.data); };
      probeSent = false;
      hand.onerror = function () { noHand = true; try { hand.terminate(); } catch (e) {} hand = null; out.forEach(function (Js) { for (const J of Js) letBe(J); }); out.clear(); back.length = 0; flying = 0; asked.forEach(function (L) { for (const Z of L) Z.asked = false; }); asked.clear(); toOpen.length = 0; opening = 0; };
    } catch (e) { noHand = true; hand = null; }
    return hand;
  }
  /* AND OPENS. Everything that came into view was opened in the frame that first drew it, 90 ms of a frame at Juniper (24 Dec 2026).
     Whoever knows that he will want an array soon says so: want(h) is true when it is to be had at once (it is open, or lies
     ready), and else asks the other thread for it, six megabytes under way at most. What nobody fetches goes again in ten seconds. */
  const asked = new Map(), toOpen = [], readies = new Set(); let opening = 0; const OPEN = 6 * 1048576;
  // The in-flight limit applies only until the worker returns. Keep a
  // separate bound for decoded buffers awaiting use. A consumed record
  // must also release its compressed chunks immediately. Eviction drops
  // only the speculative copy. The packed source remains on the attribute.
  let readyBytes = 0;
  function forgetReady(Z) {
    if (!readies.delete(Z)) return;
    readyBytes -= Z.ready.byteLength;
    Z.ready = null;
  }
  function trimReady() {
    const now = tick(), budget = M.tight > 1 ? OPEN : OPEN * 2;
    for (const Z of readies) {
      // Give a completed batch one full frame to reach its consumer.
      if (now - Z.rAt < 2 || (now - Z.rAt <= (M.tight ? 120 : 600) && readyBytes <= budget)) break;
      forgetReady(Z);
    }
  }
  function want(h) {
    const Z = h._cbzZ; if (!Z || Z.ready || Z.r.deref()) return true;
    if (Z.asked) return false;
    if (hire() === null) return true;
    const B = Z.n * packedB(Z); if (opening + B > OPEN && opening) return false;
    Z.asked = true; opening += B; toOpen.push(Z); return false;
  }
  function askOpen() {
    if (!toOpen.length || !hand) return; const L = toOpen.splice(0), id = ++ship; asked.set(id, L);
    hand.postMessage({ id: id, open: L.map(function (Z) { return { p: Z.p.map(lent), B: Z.n * packedB(Z), b: packedB(Z), st: Z.st }; }) });
  }
  const letBe = (J) => { if (J.f) settled(J.h); else J.h._cbzAsk = false; };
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
      if (m.got) { const L = asked.get(m.id); if (!L) continue; asked.delete(m.id); for (let i = 0; i < L.length; i++) { const Z = L[i]; Z.asked = false; Z.ready = m.got[i]; Z.rAt = tick(); opening -= Z.ready.byteLength; readyBytes += Z.ready.byteLength; readies.add(Z); } continue; }
      const Js = out.get(m.id); if (!Js) continue; out.delete(m.id);
      for (let i = 0; i < Js.length; i++) { const J = Js[i]; flying -= J.src.byteLength; letBe(J); if (!moved(J)) { J.parts = m.res[i].map(own); finish(J); } }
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
  function sendOff(most) {
    const Js = [], src = [], list = [], st = [];
    let bytes = 0;
    while (flying < FLY && bytes < most) {
      const J = nextJob(); if (!J) break;
      const a = bytesOf(J.h, J.src); J.K = a.constructor;      // (what is packed goes with the message and is not kept here)
      Js.push(J); src.push(a); st.push(J.st);
      list.push([a.BYTES_PER_ELEMENT, bytes, a.length]);
      bytes += Math.ceil(a.byteLength / 8) * 8;
      flying += J.src.byteLength; S.sentBytes += a.byteLength;
    }
    if (!Js.length) return;
    S.stageBytes += bytes;
    inPages(src, bytes, postPage);
    out.set(++ship, Js);
    hand.postMessage({ id: ship, list, st });
  }
  // one or two small arrays are no reason for a message: they go together, a dozen frames later
  let gathered = 0, going = false;
  function dueToSend() {
    const n = fresh.length + queue.length / 2;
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
    const J = begin(h, st); while (!step(J)); finish(J);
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
      if (moved(J)) { job = null; letBe(J); continue; }
      if (step(J)) { job = null; letBe(J); finish(J); }
      // (over the backlog it goes on, but not for ever: 326 ms stood in one step when a district had just been sent up, r80)
    } while (performance.now() < until || (freshB > BACKLOG && performance.now() < until + Math.min(8, freshB / BACKLOG)));
  }
  const on = () => CFG.HELD_PACKED !== false && !!CBZ.isMobileDevice && !!CBZ.arrayDoor && typeof WeakRef === "function";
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
    if (a._cbzGO || a._cbzHeld) return !!(a._cbzArr?.byteLength || a._cbzZ?.n);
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
    for (const b of scratch) if (b) n += b.byteLength; for (const b of rooms) if (b) n += b.byteLength; scratch.length = rooms.length = 0; S.scratchBytes = 0;
    { const was = readyBytes; for (const Z of readies) if (now - Z.rAt > 2) forgetReady(Z); n += was - readyBytes; }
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
    for (let i = 0; i < was.length; i++) was[i]._cbzWas = null; was.length = 0;
    awayStep();
    const play = !!CBZ.game && CBZ.game.state === "playing"; if (back.length) takeBack(); if (!play && !fresh.length && !job) return;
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
  CBZ.held = { stats: S, morphs: morphs, probe: probe, open: open, borrow: borrow, after: after, rest: rest, want: want, coming: coming, relief: relief, asItWas: asItWas, frame: frame, all: all, put: put, card: function () { return { decoded: readyBytes / 1048576, opening: opening / 1048576, mb: cardB / 1048576, buffers: list.length, waits: freshB / 1048576, queued: queue.length / 2, flying: flying / 1048576, worker: !!hand, coming: behind.length + roots.length }; }, strays: strays,
    // every array of corners alive, by what keeps it open: MB and how many
    census: function () {
      const R = {}, put = function (k, b) { const e = R[k] || (R[k] = [0, 0]); e[0] += b / 1048576; e[1]++; };
      for (const w of born) {
        const a = w.deref(); if (!a) continue; const v = a._cbzGO || a._cbzHeld ? a._cbzArr : a._cbzPkIndex ? a._cbzPkArr : a.array, met = a._cbzTurn >= turn - 1 ? "scene, " : "shelf, "; if (a._cbzZ) { put("packed", a._cbzZ.z); continue; } if (!v) continue;
        put(met + (a._cbzNoPack ? "does not pack" : !plain(a) ? "written to" : a._cbzPkIndex && !a._cbzHeld ? "index" : young(a) ? "young" : a._cbzFresh ? "just sent up" : a._cbzAsk ? "waits its turn" : !a._cbzOn && !a._cbzUploaded ? "not on the card" : "read lately"), v.byteLength);
      }
      return R;
    } };
})();

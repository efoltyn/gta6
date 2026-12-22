/* ============================================================
   core/heldpack.js — WHAT NOBODY READS IS HELD PACKED (phones and tablets).

   A phone closes the page between 1,000 and 1,500 MB. After two trips across the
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
  const S = { packed: 0, opened: 0, openMs: 0, packMs: 0, inHand: 0 };

  /* ---- the packing: bytes seen before are named by how far back they stand --- */
  const HB = 13, HT = new Int32Array(1 << HB);
  let OUT = new Uint8Array(CHUNK * 2);
  function pack(s) {
    const n = s.length, o = OUT, end = n - 5;
    let i = 0, a = 0, w = 0, miss = 0;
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
    return o.slice(0, w);
  }
  function unpack(z, d, w, n) {          // z into d[w .. w + n]
    const stop = w + n; let i = 0;
    for (;;) {
      const t = z[i++]; let L = t >> 4, b;
      if (L === 15) do { b = z[i++]; L += b; } while (b === 255);
      if (L > 32) { d.set(z.subarray(i, i + L), w); w += L; i += L; } else for (let k = 0; k < L; k++) d[w++] = z[i++];
      if (w >= stop) return;
      const D = z[i] | z[i + 1] << 8; i += 2;
      let M = t & 15; if (M === 15) do { b = z[i++]; M += b; } while (b === 255);
      M += 4; let c = w - D;
      if (D >= M && M > 48) { d.copyWithin(w, c, c + M); w += M; } else for (let k = 0; k < M; k++) d[w++] = d[c++];
    }
  }
  // the same corner of the box before it: what stays the same is a row of noughts, whole numbers so that not a bit is lost
  function words(a) { const b = a.BYTES_PER_ELEMENT; return b === 4 ? new Int32Array(a.buffer, a.byteOffset, a.length) : b === 2 ? new Int16Array(a.buffer, a.byteOffset, a.length) : null; }
  const T4 = new Int32Array(CHUNK / 4), T2 = new Int16Array(CHUNK / 2);

  /* ---- one array at a time, a chunk at a time --------------------------------- */
  let job = null;                      // { h, src, W, st, o, parts, v, seen }
  const queue = [];
  function begin(h, st) {
    const src = h._cbzArr; if (!src) return null;
    return { h: h, src: src, W: words(src), st: st, o: 0, parts: [], v: h.version, seen: h._cbzSeen };
  }
  const moved = (J) => J.h._cbzArr !== J.src || J.h.version !== J.v || J.h._cbzSeen !== J.seen;
  function step(J) {                   // false: more to do
    const src = J.src, B = src.byteLength, n = Math.min(CHUNK, B - J.o);
    let s;
    if (J.W) {
      const b = src.BYTES_PER_ELEMENT, T = b === 4 ? T4 : T2, W = J.W, i0 = J.o / b, m = n / b, st = J.st;
      for (let i = 0; i < m; i++) { const k = i0 + i; T[i] = k >= st ? W[k] - W[k - st] : W[k]; }
      s = new Uint8Array(T.buffer, 0, n);
    } else s = new Uint8Array(src.buffer, src.byteOffset + J.o, n);
    J.parts.push(pack(s)); J.o += n;
    return J.o >= B;
  }
  function finish(J) {
    const h = J.h, src = J.src; let z = 0; for (const p of J.parts) z += p.length;
    if (z > src.byteLength * 0.8) { h._cbzNoPack = true; return; }
    h._cbzZ = { p: J.parts, T: src.constructor, n: src.length, st: J.W ? J.st : 0, z: z, at: tick(), r: new WeakRef(src.buffer), o: src.byteOffset };
    h._cbzArr = null; if (h._cbzGO) h._cbzGone = false;
    S.packed++;
  }
  // (core/batch.js GO_ARRAY asks) the array again: the very one, if anybody still has it
  function open(h) {
    const Z = h._cbzZ; if (!Z) return null;
    const t0 = performance.now(), had = Z.r.deref(); let a;
    if (had) a = new Z.T(had, Z.o, Z.n);
    else {
      a = new Z.T(Z.n);
      const d = new Uint8Array(a.buffer), B = d.length;
      for (let i = 0, w = 0; w < B; i++, w += CHUNK) unpack(Z.p[i], d, w, Math.min(CHUNK, B - w));
      const W = Z.st ? words(a) : null, st = Z.st; if (W) for (let i = st; i < W.length; i++) W[i] += W[i - st];
    }
    h._cbzZ = null; h._cbzArr = a;
    S.opened++; S.openMs += performance.now() - t0;
    return a;
  }
  const tick = () => (CBZ.gpuOnlyStats ? CBZ.gpuOnlyStats.tick : 0);

  /* ---- which arrays ------------------------------------------------------------ */
  /* `h` holds one array under `key`: an attribute's `array`, or the 16-bit places of a
     parked wall (core/citystream.js _cbzQ.q). The first time it is met its door is
     hung and nothing else; from then on it is known when it was last read. */
  function look(h, key, st, unseen, rest) {
    if (h._cbzZ) { if (tick() - h._cbzZ.at > 7200 && h._cbzZ.r.deref()) { open(h); h._cbzNoPack = true; S.inHand++; } return; }
    if (h._cbzNoPack || h._cbzPkIndex) return;
    if (!h._cbzGO && !h._cbzHeld) {
      const d = Object.getOwnPropertyDescriptor(h, key), a = d && !d.get ? d.value : null;
      if (!a || !a.buffer || a.byteLength < MIN || !(a.buffer instanceof ArrayBuffer)) return;
      Object.defineProperty(h, key, CBZ.arrayDoor);
      h._cbzArr = a; h._cbzHeld = true; h._cbzSeen = tick(); h._cbzHv = h.version;
      return;
    }
    const a = h._cbzArr; if (!a || a.byteLength < MIN) return;
    if (h._cbzHv !== h.version) { h._cbzHv = h.version; h._cbzSeen = tick(); return; }           // (written since: it is somebody's work)
    if (!unseen && !h._cbzUploaded) return;                                                      // (in view and not drawn yet: its turn is next)
    if (tick() - (h._cbzSeen || 0) < (unseen ? rest : rest * 2)) return;
    if (h._cbzAsk) return;
    h._cbzAsk = true; queue.push(h, st);
  }
  const STATIC = 35044;
  const plain = (a) => a && !a.isInterleavedBufferAttribute && a.usage === STATIC && !a._cbzKeep && !(a._cbzLazyAttr && !a._cbzLazyDone);
  function lookGeo(g, unseen, rest) {
    const A = g.attributes;
    for (const k in A) { const a = A[k]; if (!plain(a)) continue; if (a._cbzQ) look(a._cbzQ, "q", 3, true, rest); else look(a, "array", a.itemSize, unseen, rest); }
    if (g.index && plain(g.index)) look(g.index, "array", 1, unseen, rest);
  }

  /* ---- WHAT IT COMES TO ---------------------------------------------------------
     A page cannot ask a phone how much it holds (Safari does not say). But nearly all
     of it hangs in the scene or in a parked district, and this walk passes it every few
     seconds: the arrays in JS, the packed ones, what is on the card, and how many things
     there are. CBZ.memory.mb is their sum over a start that does not move (the scripts,
     the engine, the sky). Near the limit (core/citystream.js asks) the farthest
     districts are let go first. */
  const M = CBZ.memory = { mb: 0, arrays: 0, card: 0, things: 0, parked: 0, limit: 0, tight: 0, at: 0, base: 270, packed: 0, packedTo: 0 };          // (packed: what the packed ones would take open, and what they take)
  const THING = 1150;                  // bytes a scene object takes with its record (three's own object, weighed), before its arrays
  let turn = 0, sum = null;
  function count(h) {                  // an array, once a turn
    if (h._cbzTurn === turn) return; h._cbzTurn = turn;
    const Q = h._cbzQ, d = h._cbzGO || h._cbzHeld || h._cbzPkIndex ? null : Object.getOwnPropertyDescriptor(h, "array");
    const a = h._cbzPkIndex ? h._cbzPkArr : d ? d.value : h._cbzArr;
    if (a) h._cbzBytes = a.byteLength;                       // (what it weighs, known while it is here)
    if (h._cbzZ) { sum.raw += h._cbzZ.n * h._cbzZ.T.BYTES_PER_ELEMENT; sum.z += h._cbzZ.z; }
    sum.js += a ? a.byteLength : h._cbzZ ? h._cbzZ.z : Q ? (Q._cbzZ ? (sum.raw += h.count * 6, sum.z += Q._cbzZ.z, Q._cbzZ.z) : h.count * 6) : 0;
    if (h._cbzUploaded || h._cbzPkIndex) sum.card += h._cbzBytes || h.count * h.itemSize * 2;
  }

  const stack = [];                    // [object, unseen] pairs still to walk
  /* A SHAPE ON A SHELF HANGS IN NO SCENE: a kit's cut, a coat, a hat, a car's merged
     trim, kept by its maker for the next one who wears it. Each maker hands its shelf in
     (CBZ.heldShelves.push(cache), a Map or a plain object of shapes, or of records of
     them). One that somebody wears is met there too, and read or not all the same. */
  const shelves = [];
  function shelf(L) {
    const one = function (v) {
      if (!v || typeof v !== "object") return;
      if (v.attributes) { for (const k in v.attributes) { const a = v.attributes[k]; if (a && !a.isInterleavedBufferAttribute) count(a); } if (v.index) count(v.index); lookGeo(v, true, REST); }
      else for (const k in v) if (v[k] && v[k].isBufferGeometry) one(v[k]);
    };
    if (L instanceof Map) L.forEach(one); else for (const k in L) one(L[k]);
  }
  function again() {
    if (sum) {
      const px = CBZ.renderer && CBZ.renderer.info ? CBZ.renderer.info.memory.textures : 0;
      M.arrays = sum.js / 1048576; M.card = sum.card / 1048576 + px * 0.36; M.things = sum.n; M.parked = sum.away; M.packed = sum.raw / 1048576; M.packedTo = sum.z / 1048576;
      M.mb = M.base + M.arrays + M.card + M.things * THING / 1048576; M.at = tick();
      if (CBZ.memoryWatch) try { CBZ.memoryWatch(M); } catch (e) {}
    }
    turn++; sum = { js: 0, card: 0, n: 0, away: 0, raw: 0, z: 0 };
    if (CBZ.scene) stack.push(CBZ.scene, false);
    const J = CBZ.streamJobs;
    for (const L of (CBZ.heldShelves || []).concat(CBZ.wornShelves || [])) shelves.push(L);
    if (J) for (const j of J) if (j.state === "parked" && j.objs) for (const it of j.objs) if (it.o && !it.o.parent) stack.push(it.o, 2);
  }
  function walk(until) {
    let n = 0;
    while (n < 400) {
      if (!stack.length && shelves.length) { shelf(shelves.pop()); if (performance.now() > until) return; continue; }
      if (!stack.length) { again(); if (!stack.length) return; if (n) return; }
      const unseen0 = stack.pop(), o = stack.pop(), unseen = unseen0 || o.visible === false; n++; sum.n++; if (unseen0 === 2) sum.away++;
      const rest = unseen0 === 2 || M.tight ? 60 : REST;          // (a parked district is nobody's to read)
      const g = o.geometry;
      if (g && g.attributes && !o.isSkinnedMesh) {
        for (const k in g.attributes) { const a = g.attributes[k]; if (a && !a.isInterleavedBufferAttribute) count(a); }
        if (g.index) count(g.index);
        if (!(o.userData && o.userData.dynamic)) lookGeo(g, unseen, rest);
        if (o.isInstancedMesh) { const m = o.instanceMatrix, c = o.instanceColor; if (m) { count(m); if (plain(m)) look(m, "array", 16, unseen, rest); } if (c) { count(c); if (plain(c)) look(c, "array", c.itemSize, unseen, rest); } }
      }
      const ch = o.children; for (let i = 0; i < ch.length; i++) stack.push(ch[i], unseen0 === 2 ? 2 : unseen);
      if (!(n & 63) && performance.now() > until) return;
    }
  }
  function work(until) {
    do {
      if (!job) {
        if (!queue.length) return;
        const st = queue.pop(), h = queue.pop(); h._cbzAsk = false; job = begin(h, st); if (!job) continue;
      }
      if (moved(job)) { job = null; continue; }
      if (step(job)) { const J = job; job = null; finish(J); }
    } while (performance.now() < until);
  }
  const on = () => CFG.HELD_PACKED !== false && !!CBZ.isMobileDevice && !!CBZ.arrayDoor && typeof WeakRef === "function";
  function frame(dt) {
    if (!on() || !CBZ.game || CBZ.game.state !== "playing") return;
    const t0 = performance.now(), late = dt > 0.045 && !M.tight;
    walk(t0 + (late ? 0.1 : 0.3)); work(t0 + (late ? 0.2 : M.tight ? 2.5 : 1));
    S.packMs += performance.now() - t0;
  }
  if (CBZ.onAlways) CBZ.onAlways(99.97, frame);
  CBZ.held = { stats: S, open: open, frame: frame };
})();

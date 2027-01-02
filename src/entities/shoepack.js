/* ============================================================
   entities/shoepack.js — REAL SHOES: scans of shoes that were in a shop,
   on one sheet (assets/shoes, made by tools/shoes/build-pack.py; whose
   scans they are is in assets/LICENSES.md).

   One pack for all of it: what is on a foot (entities/footwear.js), what
   stands on a shelf, lies in a hand and is the picture of it in the bag
   (city/itemassets.js, city/storegoods.js). Metres, toe +z, the big toe
   of a right foot at +x, the sole on y 0.

   API (CBZ.shoepack):
     IDS                      every shoe, colours of the same included
     info(id)                 {main, sole, size:[w,h,l]} (null before it is here)
     ready()                  is it here (asks for it)
     coming()                 it is not here yet but will be (false: here, or it cannot be had)
     whenReady(f)             f() once, at once if it is (or if it cannot be had)
     shape(id, few)           one right shoe, metres: a geometry (shared); few: as on a shelf
     worn(id, side)           {upper, foot}: in a shoe's own unit space (footwear.js)
     pair(id, few)            the two of them as they stand on a shelf (shared)
     material()               the sheet, lit as cloth on a person
     texture()                the sheet
============================================================ */
(function () {
  "use strict";
  const root = typeof window !== "undefined" ? window : globalThis, CBZ = root.CBZ = root.CBZ || {}, THREE = root.THREE;
  if (!THREE) return;
  const V = "?v=1", DIR = "assets/shoes/";
  const IDS = ["court", "highs", "blackhi", "runner", "canvas", "slipon", "deck", "penny", "tassel", "oxford", "wingtip", "chukka", "wheat", "lace", "heel", "ankle", "canvas-black", "runner-blue", "slipon-black", "heel-black"];
  let HEAD = null, BIN = null, asked = false, gone = false, tries = 0, TEX = null, MAT = null, waits = [];
  const SHOE = Object.create(null), GEO = Object.create(null);

  function take(buf) {
    const n = new DataView(buf).getUint32(4, true);
    HEAD = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))); BIN = buf.slice(8 + n);
    for (const e of HEAD.shoes) SHOE[e.id] = e;
  }
  function done() { const w = waits; waits = []; for (const f of w) try { f(); } catch (e) { console.error("[shoepack]", e); } }
  /* Asked for by the first who needs it. The sheet first and the shapes with it: a shoe is never seen white. */
  function ask() {
    if (asked || typeof fetch === "undefined" || typeof document === "undefined") return; asked = true;
    const small = !!CBZ.isMobileDevice, sheet = new Promise(function (ok, no) {
      const t = new THREE.TextureLoader().load(DIR + (small ? "shoes-s.jpg" : "shoes.jpg") + V, function () { ok(t); }, undefined, no);
      // (the game's colours go to the card as they are written, and so does this photograph)
      t.colorSpace = THREE.NoColorSpace; t.anisotropy = small ? 2 : 4; t.flipY = false; t._shared = true; t.name = "shoes";
    });
    Promise.all([sheet, fetch(DIR + "pack.bin" + V).then(function (r) { if (!r.ok) throw new Error("shoes " + r.status); return r.arrayBuffer(); })])
      .then(function (r) { TEX = r[0]; take(r[1]); if (MAT) { MAT.map = TEX; MAT.needsUpdate = true; } done(); })
      .catch(function (e) { if (++tries < 4) setTimeout(function () { asked = false; ask(); }, 4000 * tries); else { console.warn("[shoepack]", e && e.message || e); gone = true; done(); } });
  }

  // ------------------------------------------------------------ shapes
  const box = (e, k, out) => { const lo = e.lo[k], d = (e.up[k] - e.lo[k]) / 65535; return (v) => lo + v * d; };
  function points(e) { const q = new Uint16Array(BIN, e.p, e.n * 3), P = new Float32Array(e.n * 3), f = [0, 1, 2].map((k) => box(e, k)); for (let i = 0; i < P.length; i++) P[i] = f[i % 3](q[i]); return P; }
  function read(id, few) {
    const s = SHOE[id] || SHOE.court, e = s.of ? SHOE[s.of] : s, uv = new Float32Array(new Uint16Array(BIN, e.uv, e.n * 2)), du = s.du || [0, 0];
    for (let i = 0; i < uv.length; i++) uv[i] = uv[i] / 65535 + du[i % 2];
    return { P: points(e), N: new Int8Array(BIN, e.nr, e.n * 3), U: uv, I: few ? new Uint16Array(BIN, e.s, e.st * 3) : new Uint16Array(BIN, e.i, e.t * 3), foot: e.foot ? { P: points(e.foot), I: new Uint16Array(BIN, e.foot.i, e.foot.t * 3) } : null, lo: e.lo, up: e.up };
  }
  // f(x, y, z, out): where a point goes; m: mirrored (the other foot)
  function build(parts, name) {
    let n = 0, t = 0; for (const p of parts) { n += p.S.P.length / 3; t += p.S.I.length; }
    const P = new Float32Array(n * 3), N = new Int8Array(n * 4), U = new Float32Array(n * 2), F = new Uint8Array(n * 4), I = new Uint16Array(t), q = [0, 0, 0]; let o = 0, k = 0;
    for (const { S, f, nf, m } of parts) {
      const c = S.P.length / 3;
      for (let i = 0; i < c; i++) {
        f(S.P[i * 3], S.P[i * 3 + 1], S.P[i * 3 + 2], q); P.set(q, (o + i) * 3);
        nf(S.N[i * 3], S.N[i * 3 + 1], S.N[i * 3 + 2], q); const l = 127 / (Math.hypot(q[0], q[1], q[2]) || 1); N.set([q[0] * l, q[1] * l, q[2] * l, 0], (o + i) * 4);
        F[(o + i) * 4 + 3] = 128;
      }
      U.set(S.U, o * 2);
      for (let i = 0; i < S.I.length; i += 3) { I[k++] = o + S.I[i]; I[k++] = o + S.I[i + (m ? 2 : 1)]; I[k++] = o + S.I[i + (m ? 1 : 2)]; }
      o += c;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 4, true)); g.setAttribute("uv", new THREE.BufferAttribute(U, 2)); g.setAttribute("bodyFx", new THREE.BufferAttribute(F, 4, true));
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingBox(); g.computeBoundingSphere(); g.name = name; g._shared = true; g.userData._shared = true; g.userData.shoe = 1; return g;
  }
  const same = (x, y, z, o) => { o[0] = x; o[1] = y; o[2] = z; };
  const kept = (key, make) => HEAD ? GEO[key] || (GEO[key] = make()) : null;
  function shape(id, few) { return kept((few ? "1s" : "1") + id, () => build([{ S: read(id, few), f: same, nf: same }], "shoe~" + id)); }
  /* A pair as a shop stands it: side by side, the left a hand's breadth back of the right and each turned out a little.
     few: in the 460 triangles a shoe has on a shelf. */
  function pair(id, few) {
    if (!HEAD) return null; const key = (few ? "2s" : "2") + id; if (GEO[key]) return GEO[key];
    const S = read(id, few), w = S.up[0] - S.lo[0], x = w * 0.5 + 0.006, put = (sx, dx, dz, a) => { const c = Math.cos(a), s = Math.sin(a); return { S, m: sx < 0, f: (px, y, z, o) => { px *= sx; o[0] = px * c + z * s + dx; o[1] = y; o[2] = z * c - px * s + dz; }, nf: (px, y, z, o) => { px *= sx; o[0] = px * c + z * s; o[1] = y; o[2] = z * c - px * s; } }; };
    // (a right shoe stands on the right as one looks at the toes from behind them: at -x)
    return (GEO[key] = build([put(1, -x, 0.012, -0.05), put(-1, x, -0.012, 0.05)], "shoes~" + id));
  }
  /* ON A FOOT. footwear.js draws every shoe in a unit space (x its width, y its height, z its length), one for all sizes;
     there the shoe has the foot's length and its own proportions (a grown man's foot), its heel round the ankle. */
  const RX = 0.376 / 0.246, RY = 0.376 / 0.19;
  function worn(id, side, kx, ky) {
    if (!HEAD) return null; const key = "w" + id + side + "|" + kx + "|" + ky; if (GEO[key]) return GEO[key];
    const S = read(id), L = S.up[2] - S.lo[2], z0 = (S.up[2] + S.lo[2]) / 2, sx = kx * RX / L, sy = ky * RY / L, sz = 1 / L, m = side < 0 ? -1 : 1;
    let a = 1e9, b = -1e9; for (let i = 0; i < S.P.length; i += 3) { const z = (S.P[i + 2] - z0) / L; if (z > -0.34 && z < -0.12 && S.P[i + 1] < 0.06) { a = Math.min(a, S.P[i]); b = Math.max(b, S.P[i]); } }
    const x0 = (a + b) / 2, f = (x, y, z, o) => { o[0] = (x - x0) * sx * m; o[1] = y * sy; o[2] = (z - z0) * sz; }, nf = (x, y, z, o) => { o[0] = x * m / sx; o[1] = y / sy; o[2] = z / sz; };
    const upper = build([{ S, f, nf, m: m < 0 }], "shoe~" + id + "~1~" + side); let foot = null;
    if (S.foot) {
      const P = new Float32Array(S.foot.P.length), q = [0, 0, 0], I = new Uint16Array(S.foot.I); for (let i = 0; i < P.length; i += 3) { f(S.foot.P[i], S.foot.P[i + 1], S.foot.P[i + 2], q); P.set(q, i); }
      if (m < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
      foot = new THREE.BufferGeometry(); foot.setAttribute("position", new THREE.BufferAttribute(P, 3)); foot.setIndex(new THREE.BufferAttribute(I, 1)); foot.computeVertexNormals(); foot.computeBoundingBox(); foot.computeBoundingSphere(); foot.name = "instep~" + id + "~" + side; foot._shared = true; foot.userData._shared = true;
    }
    return (GEO[key] = { upper, foot });
  }
  function material() {
    if (!MAT) { MAT = new THREE.MeshLambertMaterial({ color: 0xffffff, map: TEX }); MAT.name = "shoes"; if (CBZ.lookMat) CBZ.lookMat(MAT); MAT._shared = true; }
    return MAT;
  }
  const hex = (s) => parseInt(s, 16);
  CBZ.shoepack = {
    IDS, shape, pair, worn, material, texture: () => TEX,
    info: (id) => { const s = SHOE[id]; if (!s) return null; const e = s.of ? SHOE[s.of] : s; return { main: hex(s.main), sole: hex(s.sole), size: [e.up[0] - e.lo[0], e.up[1] - e.lo[1], e.up[2] - e.lo[2]] }; },
    ready: () => { if (!HEAD) ask(); return !!HEAD; },
    whenReady: (f) => { if (HEAD || gone) f(); else { waits.push(f); ask(); } },
    coming: () => !HEAD && !gone && typeof fetch !== "undefined" && typeof document !== "undefined",
  };
})();

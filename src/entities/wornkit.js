/* ============================================================
   entities/wornkit.js: CBZ.wornKit, WHAT HANGS ON A PERSON OVER HIS CLOTHES.

   A painted garment (city/clothes.js) is skin tight: it is the body's own
   surface in another colour. That is right for a shirt and wrong for a coat to
   the shins, a blanket round the shoulders or a sack on the
   back, and it is why a man who sleeps in the street stood there like a
   dancer in a brown leotard. Those things have a shape of their own. They are
   cloth here: built round THIS body's real outline (character.js
   CBZ.bodySection), hanging, folded and torn.

   ONE mesh a person whatever he carries, its colours in its corners, on one
   material for cloth and one for plastic. The shape is cached per body shape
   and kind, and two bodies of nearly one size are drawn in one set of the
   crowd's (CBZ.bodyKin: loose cloth forgives a finger's breadth), so a street
   of coats is a handful of draw calls. Nothing runs per frame.

     CBZ.wornKit.wear(ch, kind | null, hex)   dress / strip. city/outfits.js calls
                                         it for every dress with the record's
                                         `worn` and `wornHex`: a kind made in
                                         white takes that colour, and every
                                         colour of it is drawn in one set.
     CBZ.wornKit.geometry(ch, kind)      the cached shape
     CBZ.wornKit.KINDS                   what there is

   Model units, the frame of rig.body: +z the front, +x the wearer's left.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.wornKit) return;

  const TAU = Math.PI * 2;
  const cl01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t), sm01 = (t) => { t = cl01(t); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  // one number per (i, k), the same on every machine
  const hash = (i, k) => { let h = Math.imul((i | 0) + 0x9e3779b9, 0x85ebca6b) ^ Math.imul((k | 0) + 0x632be5ab, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  let GRIME_K = 1;                     // (0: new cloth, no dirt in it)
  const mix = (a, b, t0) => { const t = b === GRIME ? t0 * GRIME_K : t0; return (Math.round(lerp(a >> 16 & 255, b >> 16 & 255, t)) << 16) | (Math.round(lerp(a >> 8 & 255, b >> 8 & 255, t)) << 8) | Math.round(lerp(a & 255, b & 255, t)); };
  const dim = (h, k) => (Math.min(255, Math.round((h >> 16 & 255) * k)) << 16) | (Math.min(255, Math.round((h >> 8 & 255) * k)) << 8) | Math.min(255, Math.round((h & 255) * k));
  const GRIME = 0x241d14;

  // ---- the mesh being built: corners with a colour, and how the cloth lies there
  function Mesh() { this.p = []; this.c = []; this.f = []; this.i = []; this.s = []; this.cloth = false; }      // s: 1 = cloth that folds when he sits, 0 = a thing
  /* THE WORKING LISTS ARE USED AGAIN. Each garment grew five lists of its own from nothing, and each fitting of a collar took
     new sheets for the shirt and the jacket: some hundreds of megabytes of rubbish while a town was dressed. A list emptied
     keeps its room. Two garments can be in hand at once (one laid in pieces), so each takes one and gives it back; one that
     was dropped half way is never given back and is simply collected. */
  const SPARE = [], FITS = [];
  function takeMesh() { return SPARE.pop() || new Mesh(); }
  function giveMesh(M) { M.p.length = M.c.length = M.f.length = M.i.length = M.s.length = 0; if (M.lit) M.lit.length = 0; M.cloth = false; M.round = false; if (SPARE.length < 2) SPARE.push(M); }
  function fitOf(B) { return B._fit || (B._fit = FITS.pop() || {}); }
  function giveFit(B) { const F = B._fit; if (!F) return; B._fit = B._cloth = null; if (FITS.length < 2) FITS.push(F); }
  // n numbers of kind T under this name, all nought, in a sheet that is only ever made bigger
  function room(F, name, T, n) { let a = F[name]; if (!a || a.length < n) return (F[name] = new T(Math.ceil(n * 1.25))).subarray(0, n); return a.subarray(0, n).fill(0); }
  // fold 0..1: folds in the cloth; deep 0..1: in a crease (world/materials.js, bodyFx)
  Mesh.prototype.v = function (x, y, z, hex, fold, deep) {
    this.p.push(x, y, z); this.c.push((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255);
    this.f.push(Math.round(255 * cl01(deep || 0)), 0, Math.round(255 * cl01(fold || 0)), 128);
    this.s.push(this.cloth ? 1 : 0);
    return this.p.length / 3 - 1;
  };
  Mesh.prototype.quad = function (a, b, c, d) { this.i.push(a, b, c, a, c, d); };
  // rows of corners [x, y, z, hex, fold, deep], sewn into a sheet; loop: the last column meets the first
  Mesh.prototype.sheet = function (rows, loop) {
    const id = rows.map((r) => r.map((q) => this.v(q[0], q[1], q[2], q[3], q[4], q[5]))), n = rows[0].length;
    for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k < (loop ? n : n - 1); k++) this.quad(id[r][k], id[r + 1][k], id[r + 1][(k + 1) % n], id[r][(k + 1) % n]);
    return id;
  };
  // a cord along pts; hexAt(i): its colour there; r: a number or a function of i
  Mesh.prototype.cord = function (pts, r, hexAt, sides, loop) {
    sides = sides || 5;
    const n = pts.length, rows = [];
    for (let i = 0; i < n; i++) {
      const a = pts[loop ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[loop ? (i + 1) % n : Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      let ux = 0, uy = 1, uz = 0; if (Math.abs(ty) > 0.9) { ux = 1; uy = 0; }
      const d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz; const m = Math.hypot(ux, uy, uz) || 1; ux /= m; uy /= m; uz /= m;
      const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux, rr = typeof r === "function" ? r(i) : r, row = [];
      for (let k = 0; k < sides; k++) { const g = k / sides * TAU, c = Math.cos(g) * rr, s = Math.sin(g) * rr; row.push([pts[i][0] + ux * c + wx * s, pts[i][1] + uy * c + wy * s, pts[i][2] + uz * c + wz * s, typeof hexAt === "function" ? hexAt(i, k) : hexAt, 0, 0]); }
      rows.push(row);
    }
    if (loop) rows.push(rows[0]);
    this.sheet(rows, true);
  };
  /* A THING FROM THE SHELF (city/carryitems.js) as a part of what he wears: the model he would pick up, drawn in this
     mesh. at: where its origin comes, ax ay az: where its own axes point there, k: a metre. Says how it is held. */
  const THINGS = new Map(), l2s = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  function shelf(o) {
    const key = JSON.stringify(o); let T = THINGS.get(key); if (T !== undefined) return T;
    const q = CBZ.itemAssetBaked && CBZ.itemAssetBaked(null, null, null, o), g = q && q.geometry; if (!g) return null;
    const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, seen = new Map(); T = { p: [], n: [], c: [], i: [], hold: q.userData.hold };
    for (let i = 0; i < P.count; i++) {
      const id = [P.getX(i) * 5e3, P.getY(i) * 5e3, P.getZ(i) * 5e3, N.getX(i) * 12, N.getY(i) * 12, N.getZ(i) * 12, C.getX(i) * 99, C.getY(i) * 99, C.getZ(i) * 99].map(Math.round).join(); let k = seen.get(id);
      if (k === undefined) { seen.set(id, k = T.p.length / 3); T.p.push(P.getX(i), P.getY(i), P.getZ(i)); T.n.push(N.getX(i), N.getY(i), N.getZ(i)); T.c.push(l2s(C.getX(i)), l2s(C.getY(i)), l2s(C.getZ(i))); }
      T.i.push(k);
    }
    THINGS.set(key, T); return T;
  }
  Mesh.prototype.thing = function (T, at, ax, ay, az, k) {
    const n0 = this.p.length / 3, was = this.cloth, L = this.lit || (this.lit = []); this.cloth = false;
    for (let i = 0; i < T.p.length; i += 3) {
      const x = T.p[i] * k, y = T.p[i + 1] * k, z = T.p[i + 2] * k, u = T.n[i], v = T.n[i + 1], w = T.n[i + 2];
      const id = this.v(at[0] + ax[0] * x + ay[0] * y + az[0] * z, at[1] + ax[1] * x + ay[1] * y + az[1] * z, at[2] + ax[2] * x + ay[2] * y + az[2] * z, 0, 0, 0); this.c[id * 3] = T.c[i]; this.c[id * 3 + 1] = T.c[i + 1]; this.c[id * 3 + 2] = T.c[i + 2];
      L.push(id, ax[0] * u + ay[0] * v + az[0] * w, ax[1] * u + ay[1] * v + az[1] * w, ax[2] * u + ay[2] * v + az[2] * w);
    }
    for (const i of T.i) this.i.push(n0 + i); this.cloth = was;
  };
  /* ONE COPY OF WHAT IS THE SAME. The colours, the triangles and the cloth words of a kit hang on its kind, not on the body:
     two hundred cuts carried their own, byte for byte the same (1 Jan 2027). The list of numbers is shared, never the attribute,
     so each shape still goes to the card and leaves it by itself. Only for what nobody writes into. Held weakly. */
  const SAME = new Map();
  const oneCopy = CBZ.oneCopy = function (a) {
    if (typeof WeakRef !== "function") return a;
    const u = new Uint16Array(a.buffer, a.byteOffset, a.byteLength >> 1); let h = a.length;
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
    const key = a.BYTES_PER_ELEMENT * 1e6 + a.length + ":" + h, w = SAME.get(key), b = w && w.deref();
    if (b && b.constructor === a.constructor && b.length === a.length) { const v = new Uint16Array(b.buffer, b.byteOffset, u.length); let i = 0; while (i < u.length && v[i] === u[i]) i++; if (i === u.length) return b; }
    SAME.set(key, new WeakRef(a)); return a;
  };
  Mesh.prototype.geometry = function () {
    const g = new THREE.BufferGeometry(), nv = this.p.length / 3;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute("color", new THREE.BufferAttribute(oneCopy(new Float32Array(this.c)), 3));
    g.setAttribute("bodyFx", new THREE.BufferAttribute(oneCopy(new Uint8Array(this.f)), 4, true));
    g.setIndex(new THREE.BufferAttribute(oneCopy(nv > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i)), 1));
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    if (this.lit) for (let i = 0; i < this.lit.length; i += 4) g.attributes.normal.setXYZ(this.lit[i], this.lit[i + 1], this.lit[i + 2], this.lit[i + 3]);
    g._shared = true;
    return g;
  };

  /* THE BODY BEING HUNG ON. m: a metre in its units. out(y, th, off): the point
     `off` outside its outline at height y, th round from the front to his left. */
  function bodyOf(ch) {
    const S = ch && ch.torsoShape, P = ch && ch.profile, BS = CBZ.bodySection;
    if (!S || !P || !BS || !S.pel) return null;
    const hs = ch.group && ch.group.userData && ch.group.userData.humanScale, m = 1 / (hs > 0 ? hs : 0.7), rings = new Map();
    const ring = (y) => { const k = Math.round(y * 200); let r = rings.get(k); if (!r) rings.set(k, r = BS.outline(ch, y)); return r; };
    // (the outline knows a seat only roughly: what hangs over one has to clear it)
    const seat = (y, th) => { const c = -Math.cos(th); return c > 0 && S.gluteBack && y > S.pBot && y < S.pTop + 0.03 ? S.gluteBack(y) * Math.pow(c, 0.7) * 0.9 : 0; };
    const reach = (y, th) => { const q = BS.at(ring(y), ((th % TAU) + TAU) % TAU); return Math.hypot(q[0], q[1]) + seat(y, th); };
    return { S, P, m, ch, reach, out(y, th, off) { const r = reach(y, th) + (off || 0); return [Math.sin(th) * r, y, Math.cos(th) * r]; } };
  }

  /* ---- THE SKIRTS OF A COAT --------------------------------------------------
     From the waist down: out over the hips, then straight and a little wider,
     in folds that open toward the hem. Open in front (gap: rad each side at the
     hem), torn along the hem, darker and greasier the lower it goes. */
  function skirts(M, B, o) {
    const was = M.cloth; M.cloth = true;
    const S = B.S, N = o.cols || 34, R = o.shell ? 13 : 7, yT = o.shell && clothOf(B).over ? S.pTop + 0.045 * B.m : S.pTop + (o.up != null ? o.up : 0.10) * B.m, yB = Math.max(0.05 * B.m, S.hipY * (1 - o.len)), yH = S.hipY - 0.02;
    /* (shell: the tail of a coat whose body is a jacket already. It begins inside that jacket's own
       hem and goes on down in one line; begun at the belt it was a skirt over the coat.) */
    const C = o.shell ? clothOf(B) : null, yS = S.hipY - 0.085 * S.pk + 0.012 * B.m, hung = [], hang = C && C.over ? (th, y, k) => { let h = -1; if (y < yT - 0.02) for (const d of [-1, -0.5, 0, 0.5, 1]) { const w = y + d * 0.035 * sm01((yT - y) / 0.16); if (w > yS && w < yT) h = Math.max(h, C.ray(w, th)); } else h = C.ray(y, th); /* (its rows lie a hand apart: what the jacket does between two of them counts) */ hung[k] = Math.max(h > 0 ? h + 0.004 + 0.008 * sm01((yT - y) / 0.20) : 0, (hung[k] || 0) - 0.002); return hung[k]; } : null;
    // (and opens in front where the jacket does: openX, a share of its breadth)
    if (hang && o.openX) { const g = Math.atan2(o.openX * 1.6 * (S.W + 0.03 * S.vs), C.front(0, yT, true)); o = Object.assign({}, o, { shut: g, gap: g + 0.07 }); }
    const rows = [], hem = [];
    for (let k = 0; k <= N; k++) { const a = hash(k, o.seed), b = hash((k / 3) | 0, o.seed + 7); hem.push((a - 0.4) * 0.05 * B.m * o.torn + (b > 0.80 ? 0.13 * B.m * o.torn * hash(k, o.seed + 9) : 0)); }
    for (let r = 0; r <= R; r++) {
      const t = r / R, row = [];
      for (let k = 0; k <= N; k++) {
        const g = lerp(o.shut || 0.02, o.gap, Math.pow(t, 0.8)), th = lerp(g, TAU - g, k / N), low = o.back != null ? lerp(yB, Math.max(0.05 * B.m, S.hipY * (1 - o.back)), sm01((0.35 - Math.cos(th)) / 1.0)) : yB, y = lerp(yT, low + hem[k], t);
        // (over the hips it lies on them; under them it falls)
        const u = cl01((yH - y) / Math.max(0.1, yH - yB)), base = y > yH ? B.reach(y, th) : B.reach(yH, th);
        const side = Math.abs(Math.sin(th)), wave = Math.sin(th * 9 + 1.3 * Math.sin(th * 2 + o.seed)) * 0.6 + Math.sin(th * 17 + o.seed) * 0.4;
        let q = base + (r === 0 ? 0.008 : r === 1 ? 0.038 : 0.052) * (o.off != null ? o.off : 1) + (o.flare != null ? o.flare : 0.10) * u * (1 - 0.45 * side) + wave * (0.006 + 0.030 * u) * (o.wave != null ? o.wave : 1);
        if (hang) { const h = hang(th, y, k), v = cl01((yS - y) / Math.max(0.1, yS - yB)); if (h > 0) q = h - 0.003 * (1 - sm01((yT - y) / (0.05 * B.m))) + (o.flare != null ? o.flare : 0.10) * v * (1 - 0.45 * side) + wave * 0.030 * v * (o.wave != null ? o.wave : 1); }
        const n = hash(k * 31 + r, o.seed + 3), dirt = 0.10 + 0.55 * Math.pow(t, 2.2) + 0.22 * (n > 0.72 ? 1 : 0) * t;
        row.push([Math.sin(th) * q, y, Math.cos(th) * q, mix(dim(o.hex, (0.94 + 0.12 * hash(k, o.seed + 5)) * (o.check ? o.check(k, y / B.m) : 1)), GRIME, cl01(dirt * (o.dirt != null ? o.dirt : 1))), o.torn ? 0.40 : 0.06, cl01(0.45 - wave * 0.5) * (0.2 + 0.5 * u)]);
      }
      rows.push(row);
    }
    const from = M.s.length; M.sheet(rows, false); if (hang) M.s.fill(2, from);      // (it lies on the jacket already)
    if (!(o.gap > 0) && o.len > 0.3) M.round = true;                // (closed all the way round: a leg put forward has cloth in front of it)
    // the patches: somebody else's cloth, sewn on
    for (const p of o.patches || []) {
      const [k0, r0, w, h, hex] = p, rr = [];
      for (let r = 0; r <= h; r++) { const row = []; for (let k = 0; k <= w; k++) { const q = rows[Math.min(R, r0 + r)][Math.min(N, k0 + k)], l = Math.hypot(q[0], q[2]) || 1, e = r === 0 || k === 0 || r === h || k === w ? 0.004 : 0.014; row.push([q[0] * (1 + e / l), q[1], q[2] * (1 + e / l), mix(dim(hex, 0.9 + 0.2 * hash(k + r * 5, o.seed)), GRIME, 0.2), 0.3, 0]); } rr.push(row); }
      M.sheet(rr, false);
    }
    M.cloth = was;
  }

  /* ---- SOMETHING THROWN ROUND THE SHOULDERS ------------------------------------
     A blanket, a sheet of plastic: from the neck out over the shoulders and the
     arms that hang there, and down. back / side / front: how far, in metres
     under the shoulder. open: rad each side of the front (0.02 = pulled shut). */
  function shawl(M, B, o) {
    const was = M.cloth; M.cloth = true;
    const S = B.S, P = B.P, m = B.m, N = o.cols || 38, yS = S.shoulderY, top = yS + S.R * 1.0 + 0.020 * m, yN = S.yN + (o.neckUp != null ? o.neckUp : 0.012) * m;
    const A = S.AX + S.R * 0.86 + 0.030 * m, ZF = B.reach(yS - 0.30, 0) + 0.045 * m, ZB = B.reach(yS - 0.12, Math.PI) + 0.045 * m;
    const reach = (th) => { const s = Math.sin(th), c = Math.cos(th), b = c >= 0 ? ZF : ZB, n = 2.7; return Math.pow(Math.pow(Math.abs(s) / A, n) + Math.pow(Math.abs(c) / b, n), -1 / n); };
    const C = clothOf(B), neck = (th) => { const s = Math.sin(th), c = Math.cos(th); return 1 / Math.hypot(s / (S.nRx + 0.007), c / (S.nRz + 0.007)); }, line = (th) => (C.ok ? C.at(th, 0, 0)[1] + 0.014 * m : yN);      // (the edge lies against the nape and on the collar bones: it was a hoop at one height)
    const edge = (s, c) => lerp(yS - (c > 0 ? 0.045 : 0.015) * m, top - 0.045 * m, Math.pow(s, 1.6));      // where the roof ends and it hangs
    const rows = [], R1 = 5, R2 = o.rows || 7, tear = [];
    for (let k = 0; k <= N; k++) tear.push((hash(k, o.seed) - 0.35) * 0.05 * m * o.torn + (hash((k / 2) | 0, o.seed + 1) > 0.82 ? 0.12 * m * o.torn : 0));
    const pin = o.open + (o.pinned || 0);
    for (let r = 0; r <= R1 + R2; r++) {
      const row = [], roof = r <= R1, t = roof ? r / R1 : (r - R1) / R2;
      for (let k = 0; k <= N; k++) {
        const g = roof ? lerp(o.open, o.open + 0.10, t) : lerp(o.open + 0.10, pin, t), th = lerp(g, TAU - g, k / N), s = Math.abs(Math.sin(th)), c = Math.cos(th);
        const R0 = neck(th), RR = reach(th), wave = Math.sin(th * 8 + o.seed) * 0.6 + Math.sin(th * 15 + 2) * 0.4;
        let y, q;
        if (roof) {
          // (up the slope of the neck, over the point of the shoulder; flatter over the chest and the back)
          // (it slopes like the muscle under it and turns down over the arm, no shelf)
          q = lerp(R0, RR, Math.pow(t, 0.92)); y = lerp(line(th), edge(s, c), 0.55 * t + 0.45 * t * t * t) + 0.012 * m * Math.sin(Math.PI * t) * s;
        } else {
          const drop = (c > 0 ? lerp(o.side, o.front, c * c) : lerp(o.side, o.back, Math.pow(-c, 1.4))) * m, y0 = edge(s, c);
          y = y0 - Math.max(0.05, drop - tear[k]) * t;
          q = RR + (0.012 + 0.05 * t) * (1 - 0.5 * s) + wave * 0.028 * t;
        }
        const band = !roof && o.band != null && ((t > 0.56 && t < 0.66) || (t > 0.78 && t < 0.88));
        const dirt = (roof ? 0.10 : 0.12 + 0.50 * Math.pow(t, 2)) + (hash(k * 17 + r, o.seed + 4) > 0.78 ? 0.16 : 0);
        row.push([Math.sin(th) * q, y, c * q + (roof ? S.nZc * (1 - t) : 0), mix(dim(band ? o.band : o.hex, 0.92 + 0.14 * hash(k, o.seed + 2)), GRIME, cl01(dirt * (o.dirt != null ? o.dirt : 1))), 0.6, cl01(0.4 - wave * 0.5) * (roof ? 0.15 : 0.15 + 0.5 * t)]);
      }
      rows.push(row);
    }
    M.sheet(rows, o.open <= 0.03);
    // the edge turned in, and where it is held together
    M.sheet([rows[0].map((q) => { const l = Math.hypot(q[0], q[2] - S.nZc) || 1; return [q[0] * (1 - 0.012 / l), q[1] - 0.012 * m, S.nZc + (q[2] - S.nZc) * (1 - 0.012 / l), dim(o.hex, 0.5), 0, 0.4]; }), rows[0]], o.open <= 0.03);
    if (o.open > 0.03) { const a = rows[1][0], b = rows[1][N], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = Math.max(a[2], b[2]) + 0.012; M.cord([[a[0], a[1], a[2]], [x, y - 0.02, z], [b[0], b[1], b[2]]], (i) => (i === 1 ? 0.030 : 0.016), dim(o.hex, 0.7), 6); }
    M.cloth = was;
    return rows;
  }

  /* ---- WHAT HE OWNS, ON HIS BACK ----------------------------------------------- */
  // a bed: a mat rolled round a blanket, across the shoulder blades
  function bedroll(M, B, o) {
    const S = B.S, m = B.m, y = S.shoulderY - 0.17 * m, r = 0.088 * m, L = 0.29 * m, zb = -B.reach(y, Math.PI) - r - (o.off || 0.05), n = 12, rows = [];
    const roll = (x, k) => { const a = k / n * TAU, w = 1 + 0.05 * Math.sin(a * 3 + x * 7) + 0.03 * hash(k, 21); return [x + 0, y + Math.cos(a) * r * w + 0.02 * m * Math.sin(x * 2.2), zb + Math.sin(a) * r * w]; };
    for (const t of [-1, -0.93, -0.52, -0.46, 0, 0.46, 0.52, 0.93, 1]) { const row = [], tie = Math.abs(Math.abs(t) - 0.49) < 0.05; for (let k = 0; k < n; k++) { const q = roll(t * L, k), s = tie ? 0.90 : 1; row.push([q[0], y + (q[1] - y) * s, zb + (q[2] - zb) * s, mix(dim(o.hex, 0.9 + 0.16 * hash(k, 5)), GRIME, 0.16), 0.4, tie ? 0.5 : 0]); } rows.push(row); }
    M.sheet(rows, true);
    for (const s of [-1, 1]) for (let j = 0; j < 3; j++) {                                    // (the ends: the turns of the roll)
      const r0 = r * (1 - j * 0.32), r1 = r * (1 - (j + 1) * 0.32), a = [], b = [], hex = j & 1 ? o.in : dim(o.hex, 0.75);
      for (let k = 0; k < n; k++) { const g = k / n * TAU, x = s * (L - (j === 2 ? 0.01 : 0) * m), y1 = y + 0.02 * m * Math.sin(s * L * 2.2); a.push([x, y1 + Math.cos(g) * r0, zb + Math.sin(g) * r0, hex, 0, 0.1]); b.push([x, y1 + Math.cos(g) * r1, zb + Math.sin(g) * r1, hex, 0, 0.5]); }
      M.sheet([a, b], true);
    }
    const col = 0x3a352c;
    for (const s of [-1, 1]) { const pts = []; for (let k = 0; k < 10; k++) { const g = k / 10 * TAU; pts.push([s * 0.49 * L, y + Math.cos(g) * r * 0.97 + 0.02 * m * Math.sin(s * 0.49 * L * 2.2), zb + Math.sin(g) * r * 0.97]); } M.cord(pts, 0.0065 * m, col, 5, true); }
    // two straps of webbing over the shoulders, as a pack has
    packStraps(M, B, { hex: 0x3a352c, web: 0x3a352c, hw: 0.018, webw: 0.013, pad: 0.004, at: 0.52, down: 0.15, top: (s) => [s * 0.49 * L, y + r * 0.9, zb + r * 0.45], foot: (s) => [s * 0.49 * L, y - r * 0.6, zb + r * 0.75] });
  }
  // a black sack over one shoulder, all he has in it
  function sack(M, B, o) {
    const S = B.S, m = B.m, n = 14, cx = -0.16 * m, yt = S.shoulderY + 0.005 * m, H = 0.50 * m, rows = [], R = 9;
    for (let r = 0; r <= R; r++) {
      const t = r / R, w = (t < 0.12 ? lerp(0.05, 0.028, t / 0.12) : 0.028 + 0.155 * Math.pow(Math.sin(Math.PI * Math.min(1, (t - 0.12) / 0.90) * 0.92), 0.62)) * m, y = yt + 0.05 * m - H * t, zc = -B.reach(Math.max(S.hipY, Math.min(S.shoulderY - 0.02, y)), Math.PI) - w * 0.72 - 0.035 - 0.05 * t, row = [];
      for (let k = 0; k < n; k++) { const g = k / n * TAU, l = 1 + (0.22 * hash(k * 3 + r * 7, o.seed) - 0.11) * (t > 0.15 ? 1 : 0.3); row.push([cx + 0.03 * m * t + Math.sin(g) * w * l, y + (hash(k + r, 8) - 0.5) * 0.02 * m, zc + Math.cos(g) * w * 0.82 * l, dim(o.hex, 0.75 + 0.75 * hash(k * 5 + r * 11, o.seed + 2)), 0, 0]); }
      rows.push(row);
    }
    M.sheet(rows, true);
    const last = rows[R], c = [0, 0, 0]; for (const q of last) for (let j = 0; j < 3; j++) c[j] += q[j] / n;
    M.sheet([last, last.map(() => [c[0], c[1] - 0.01, c[2], o.hex, 0, 0])], true);
    const y2 = yt + 0.05 * m - H * 0.12, z2 = rows[1][0][2]; const pts = []; for (let k = 0; k < 8; k++) { const g = k / 8 * TAU; pts.push([cx + Math.sin(g) * 0.034 * m, y2, z2 - 0.03 * m + Math.cos(g) * 0.034 * m]); } M.cord(pts, 0.006 * m, 0x2a2620, 5, true);
    // the rope it hangs from: from its neck over that shoulder, across the chest, round under the other arm to the foot of it
    const low = rows[R - 1], lo = low[Math.round(n * 0.25)], th = 1.9; overShoulder(M, B, 1, [[lo[0], lo[1], lo[2] + 0.02], [cx, y2, z2 - 0.002 * m], B.out(S.pTop - 0.02 * m, th, 0.014)], 0.008 * m, 0x6b5a40, true);
  }
  // carrier bags tied on at the hip, full of bottles
  function carriers(M, B, list, y) {
    const m = B.m;
    for (const [th, hex, s] of list) {
      const p = B.out(y, th, 0.075), n = 10, R = 6, rows = [], tx = Math.cos(th), tz = -Math.sin(th), nx = Math.sin(th), nz = Math.cos(th);
      for (let r = 0; r <= R; r++) {
        const t = r / R, w = (t < 0.15 ? 0.030 : 0.050 + 0.045 * Math.sin(Math.PI * cl01((t - 0.15) / 0.98) * 0.9)) * m * s, yy = p[1] - 0.02 * m - 0.24 * m * s * t, row = [];
        for (let k = 0; k < n; k++) { const g = k / n * TAU, l = 1 + 0.16 * (hash(k * 7 + r, 3 + (th * 10 | 0)) - 0.5), a = Math.sin(g) * w * l, b = Math.cos(g) * w * 0.62 * l + 0.035 * m * t; row.push([p[0] + tx * a + nx * b, yy, p[2] + tz * a + nz * b, mix(dim(hex, 0.80 + 0.3 * hash(k * 3 + r * 5, 6)), GRIME, 0.10 + 0.25 * t), 0, 0]); }
        rows.push(row);
      }
      M.sheet(rows, true);
      const last = rows[R]; let c = [0, 0, 0]; for (const q of last) for (let j = 0; j < 3; j++) c[j] += q[j] / n;
      M.sheet([last, last.map(() => [c[0], c[1] - 0.008, c[2], dim(hex, 0.7), 0, 0])], true);
      M.cord([[p[0] - nx * 0.05, y + 0.006 * m, p[2] - nz * 0.05], [p[0], y - 0.004 * m, p[2]], [p[0] + nx * 0.01, y - 0.035 * m, p[2] + nz * 0.01]], 0.011 * m, dim(hex, 0.8), 5);
    }
  }
  /* a scarf: a breadth of cloth wrapped twice, one end down. It lies against the neck, over the
     collar and on to the shoulders, in folds that run round (it was a tube, a hoop round the throat) */
  function scarf(M, B, o) {
    const S = B.S, m = B.m, C = clothOf(B), N = 30, W = 11, T = []; if (!C.ok) return;
    for (let r = 0; r <= W; r++) {
      const t = r / W, row = []; for (let i = 0; i < N; i++) {
        const th = i / N * TAU, f = Math.max(0, Math.cos(th)), up = lerp(0.048, 0.030, f) * m, fold = Math.sin((t * 3.2 + 0.35 * Math.sin(th + 0.6) + 0.10 * hash(i, 4)) * TAU), thick = 0.004 + 0.022 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.0055 * fold;
        const p = t < 0.42 ? C.neck(th, up * (1 - t / 0.42), 0.003 + thick * sm01(t / 0.20)) : C.at(th, (t - 0.42) / 0.58 * lerp(0.046, 0.060, f) * m, thick + (r === W ? -0.002 : 0.004), true);
        if (t >= 0.42) { const q = C.neck(th, 0, 0.003 + thick), k = 1 - sm01((t - 0.42) / 0.16); for (let j = 0; j < 3; j++) p[j] = lerp(p[j], q[j], k); }
        row.push([p[0], p[1], p[2], mix(dim(o.hex, (0.90 + 0.13 * fold) * (r === 0 || r === W ? 0.75 : 1)), GRIME, 0.12), 0.35, cl01(0.35 - 0.35 * fold)]); }
      T.push(row);
    }
    M.sheet(T, true);
    const rows = [], x0 = (o.on ? 0.018 : 0.055) * m, L = o.len * m;
    for (let r = 0; r <= 6; r++) { const t = r / 6, y = S.yN - 0.035 * m - L * t, row = []; for (let k = 0; k <= 3; k++) { const x = x0 + (k / 3 - 0.5) * 0.095 * m + 0.015 * m * t; row.push([x, y - (r === 6 ? (hash(k, 9)) * 0.03 * m : 0), Math.max(C.face(x, Math.max(S.base, y)), C.front(x, Math.max(S.base, y), true)) + (o.on ? lerp(0.040, 0.085, t) : lerp(0.030, 0.016, t)) + 0.006 * Math.sin(k * 2 + t * 5), mix(o.hex, GRIME, 0.12 + 0.35 * t), 0.4, k === 0 || k === 3 ? 0.3 : 0]); } rows.push(row); }
    M.sheet(rows, false);
  }

  /* ---- A SLEEVELESS THING OVER THE CHEST: a padded gilet, a leather cut -----------
     The body's own outline from the hips to the collar, held off it. pad: the
     rolls a quilted one is sewn in; gap: rad each side it hangs open, neck and hem. */
  function vest(M, B, o) {
    const S = B.S, m = B.m, N = o.cols || 34, R = o.rows || (o.rolls ? o.rolls * 4 : o.bands ? 25 : 14), y0 = S.pTop - o.down * m, y1 = S.yN - 0.012 * m, rows = [];
    const half = (y) => (y > S.shoulderY - 0.3 * S.R ? 1 - 0.35 * sm01((y - S.shoulderY + 0.3 * S.R) / (y1 - S.shoulderY + 0.3 * S.R)) : 1);
    // (over a jacket it lies on the jacket, wherever that stands off him: the widest of it a hand's breadth up and down)
    const under = o.rolls && clothOf(B).over ? clothOf(B) : null, lies = (y, th) => { let q = B.reach(y, th); if (under && y < S.shoulderY - 0.06 * m) for (const d of [-0.03, 0, 0.03]) { const h = under.ray(y + d * m, th); if (h - 0.012 * m > q) q = h - 0.012 * m; } return q; };
    // (down in a channel: flat at the zip, thin under the arm, drawn into small puckers along the seam)
    const puff = (pad, roll, k, r) => pad * roll * sm01(Math.min(k, N - k) / 2.6) + (1 - roll) * 0.0035 * Math.sin(k * 2.3 + r * 1.7) * sm01(Math.min(k, N - k) / 2);
    for (let r = 0; r <= R; r++) {
      const t = r / R, yR = lerp(y0, y1, t), row = [], roll = o.rolls ? Math.pow(Math.abs(Math.sin(Math.PI * o.rolls * t)), 0.72) : 0, g = lerp(o.gap[1], o.gap[0], t);
      for (let k = 0; k <= N; k++) {
        const th = lerp(g, TAU - g, k / N), y = o.point ? yR - o.point * m * Math.pow(1 - t, 3) * Math.max(0, 1 - Math.abs(Math.abs(Math.atan2(Math.sin(th), Math.cos(th))) - 0.22) / 0.55) : yR, edge = k === 0 || k === N, q = (o.point && y < S.pTop + 0.02 * m ? Math.max(B.reach(y, th), waistR(B, y, th) + 0.012) : lies(y, th)) + (o.off + (o.pad ? puff(o.pad, roll, k, r) * (1 - 0.4 * Math.sin(th) * Math.sin(th)) : 0)) * m * half(y) - (r === 0 ? 0.012 * m : 0), dip = y > S.shoulderY ? S.tf * Math.pow(Math.max(0, Math.cos(th)), 1.5) * sm01((y - S.shoulderY) / (y1 - S.shoulderY)) : 0;
        row.push([Math.sin(th) * q, y - dip, Math.cos(th) * q + (y > S.shoulderY ? S.nZc * sm01((y - S.shoulderY) / (y1 - S.shoulderY)) * 0.5 : 0), edge && o.zip != null ? o.zip : o.bands && ((t > 0.16 && t < 0.24) || (t > 0.36 && t < 0.44)) ? o.bands : dim(o.hex, (o.rolls ? 0.80 + 0.20 * roll : o.web && r > 1 && r < R - 4 ? (r & 1 ? 0.74 : 1.08) : 0.95 + 0.05 * hash(k * 7 + r, 2)) * (0.97 + 0.03 * hash(k, 5))), o.rolls ? 0.15 : 0.45, o.rolls ? 0.35 * (1 - roll) : 0]);
      }
      rows.push(row);
    }
    // (cloth: over the chest and the shoulders it lies on the shirt itself, along it: round the body's axis the slope of a collar bone is cut through)
    const C = o.cloth && clothOf(B);
    if (C && C.ok) {
      const yj = S.shoulderY - 0.17 * m; for (let k = 0; k <= N; k++) {
        let s = 0.03 * m; const T = lerp(o.gap[1], o.gap[0], 0.8), at = (r) => rows[r][k], th0 = lerp(T, TAU - T, k / N); while (s < 0.5 && C.at(th0, s, 0)[1] > yj) s += 0.012;
        for (let r = 0; r <= R; r++) { const y = lerp(y0, y1, r / R); if (y <= yj) continue; const t = (y - yj) / (y1 - yj), g = lerp(o.gap[1], o.gap[0], r / R), p = C.at(lerp(g, TAU - g, k / N), lerp(s, 0.022 * m, t), (o.rolls ? 0.010 + (o.pad || 0) * Math.pow(Math.abs(Math.sin(Math.PI * o.rolls * r / R)), 0.72) * (1 - 0.7 * t) * sm01(Math.min(k, N - k) / 2.6) : o.off + 0.005) * m, !!under), q = at(r), w = sm01(t / 0.3); for (let j = 0; j < 3; j++) q[j] = lerp(q[j], p[j], w); }
      }
    }
    // the collar stands
    if (o.collar) for (const [up, out] of [[0.016, 0.010], [0.030, 0.015]]) { const row = []; for (let k = 0; k <= N; k++) { const th = lerp(o.gap[0], TAU - o.gap[0], k / N); row.push([Math.sin(th) * (S.nRx + (0.012 + out) * m), S.yN + up * m - S.tf * Math.pow(Math.max(0, Math.cos(th)), 1.5), S.nZc + Math.cos(th) * (S.nRz + (0.012 + out) * m), k === 0 || k === N ? (o.zip != null ? o.zip : o.hex) : dim(o.hex, 0.9), 0.2, 0]); } rows.push(row); }
    M.sheet(rows, false); return rows;
  }
  // sewn on the back: x across (his left), y up, metres from the middle of the shoulder blades
  function backPatch(M, B, off) {
    const m = B.m, y0 = B.S.shoulderY - 0.20 * m, P = (x, y, hex, up) => { const X = x * m, Y = y0 + y * m; return [X, Y, (B.ch.torsoBackZ ? B.ch.torsoBackZ(X, Y) : -B.reach(Y, Math.PI)) - (off + (up || 0)) * m, hex, 0, 0]; };
    return {
      ring(cx, cy, r0, r1, hex, up, a0, a1) { const n = 18, a = [], b = []; for (let k = 0; k <= n; k++) { const g = lerp(a0 || 0, a1 != null ? a1 : TAU, k / n), s = Math.sin(g), c = Math.cos(g); a.push(P(cx + s * r1, cy + c * r1, hex, up)); b.push(P(cx + s * r0, cy + c * r0, hex, up)); } M.sheet([a, b], false); },
      bar(x0, yy0, x1, yy1, w, hex, up) { const l = Math.hypot(x1 - x0, yy1 - yy0) || 1, nx = -(yy1 - yy0) / l * w / 2, ny = (x1 - x0) / l * w / 2, a = [], b = []; for (let k = 0; k <= 3; k++) { const t = k / 3, x = lerp(x0, x1, t), y = lerp(yy0, yy1, t); a.push(P(x + nx, y + ny, hex, up)); b.push(P(x - nx, y - ny, hex, up)); } M.sheet([a, b], false); },
    };
  }
  // a flat bar from a to b, w wide, d deep
  function bar(M, a, b, w, d, hex) {
    const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(t[0], t[1], t[2]) || 1, u = [t[1] / l, -t[0] / l, 0], ul = Math.hypot(u[0], u[1]) || 1, rows = [];
    for (const [q, k] of [[a, 0.001], [a, 1], [b, 1], [b, 0.001]]) { const row = []; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) row.push([q[0] + u[0] / ul * i * w / 2 * k, q[1] + u[1] / ul * i * w / 2 * k, q[2] + j * d / 2 * k, dim(hex, j > 0 ? 0.8 : 1), 0, 0]); rows.push(row); }
    M.sheet(rows, true);
  }

  /* ---- A HARNESS OF POUCHES, AND BELTS OF ROUNDS -----------------------------------
     n magazines side by side across the belly, each in its pouch under a flap;
     two straps over the shoulders, one round the back. off: over a carrier. */
  function chestRig(M, B, hex, n, off, bare) {
    const S = B.S, m = B.m, y = S.shoulderY - 0.245 * m, o0 = 0.030 + (off || 0) * m, front = (x, yy) => (B.ch.torsoFrontZ ? B.ch.torsoFrontZ(x, yy) : B.reach(yy, 0)), W = 0.066 * m, dk = dim(hex, 0.66);
    const zAt = (x, yy) => Math.max(front(x, yy), front(x, yy + 0.05 * m), front(x, yy - 0.05 * m)) + o0;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * W * 1.06, z = zAt(x, y) + 0.006;
      bar(M, [x, y + 0.075 * m, z + 0.018 * m], [x, y - 0.085 * m, z + 0.016 * m], W * 0.96, 0.034 * m, dim(hex, 0.94 + 0.1 * (i & 1)));
      bar(M, [x, y + 0.082 * m, z + 0.020 * m], [x, y + 0.022 * m, z + 0.022 * m], W * 1.0, 0.040 * m, dk);                      // the flap
      bar(M, [x, y + 0.026 * m, z + 0.044 * m], [x, y - 0.012 * m, z + 0.042 * m], W * 0.26, 0.006 * m, 0x1b1b18);             // its tab
      if (i !== 1) bar(M, [x + 0.004 * m, y + 0.120 * m, z + 0.022 * m], [x, y + 0.078 * m, z + 0.018 * m], W * 0.70, 0.022 * m, 0x2a211a);    // the magazine stands out of it
    }
    const xe = n / 2 * W * 1.06 + 0.02 * m, zr = zAt(xe * 0.95, y);
    bar(M, [-xe - 0.012 * m, y + 0.09 * m, zr - 0.012], [-xe - 0.012 * m, y - 0.05 * m, zr - 0.012], 0.050 * m, 0.034 * m, 0x1d1f1d); bar(M, [-xe - 0.026 * m, y + 0.21 * m, zr - 0.02], [-xe - 0.022 * m, y + 0.09 * m, zr - 0.012], 0.008 * m, 0.008 * m, 0x111211);   // the radio and its aerial
    if (bare) return;
    for (const s of [-1, 1]) packStrap(M, B, s, B.out(y, Math.PI + s * 0.28, 0.018 + (off || 0) * m), 0.56 * S.AX, xe * 0.8, y + 0.07 * m, 0.020 * m, 0.014 + (off || 0) * m, dk);
    const C = clothOf(B), back = []; for (let k = 0; k <= 14; k++) { const th = lerp(0.62, TAU - 0.62, k / 14), h = C.over ? C.ray(y - 0.02 * m, th) : -1, q = (h > 0 ? h : B.reach(y - 0.02 * m, th)) + 0.016 + (off || 0) * m; back.push([Math.sin(th) * q, y - 0.02 * m, Math.cos(th) * q]); } strap(M, back, 0.017 * m, dk);
  }
  // a flat strap along pts, hw its half width: it lies flat to the body's middle
  function strap(M, pts, hw, hex) {
    const a = [], b = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], t = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], o = Math.abs(t[1]) > 0.4 * Math.hypot(t[0], t[2]) ? [pts[i][0], 0, pts[i][2]] : Math.abs(pts[i][2]) < 0.2 && Math.abs(t[2]) > Math.abs(t[0]) ? [0, 1, 0] : [pts[i][0], 0, pts[i][2]];
      let u = [t[1] * o[2] - t[2] * o[1], t[2] * o[0] - t[0] * o[2], t[0] * o[1] - t[1] * o[0]]; const l = Math.hypot(u[0], u[1], u[2]) || 1; u = u.map((v) => v / l * hw);
      if (i && (a[i - 1][0] - pts[i - 1][0]) * u[0] + (a[i - 1][1] - pts[i - 1][1]) * u[1] + (a[i - 1][2] - pts[i - 1][2]) * u[2] < 0) u = u.map((v) => -v);       // (no twist between two of them)
      a.push([pts[i][0] + u[0], pts[i][1] + u[1], pts[i][2] + u[2], hex, 0, 0]); b.push([pts[i][0] - u[0], pts[i][1] - u[1], pts[i][2] - u[2], hex, 0, 0]);
    }
    M.sheet([a, b], false);
    return a.map((q, i) => [(q[0] - pts[i][0]) / hw, (q[1] - pts[i][1]) / hw, (q[2] - pts[i][2]) / hw]);
  }
  // side -1 / 1: from that shoulder across to the other hip, front and back; 0: round the waist
  function roundsBelt(M, B, side) {
    const S = B.S, m = B.m, front = (x, y) => (B.ch.torsoFrontZ ? B.ch.torsoFrontZ(x, y) : B.reach(y, 0)), pts = [], off = 0.024 + (side > 0 ? 0.014 : 0);
    if (!side) for (let k = 0; k <= 40; k++) pts.push(B.out(S.pTop + 0.012 * m + 0.012 * m * Math.sin(k / 6), k / 40 * TAU, off + 0.006));
    else {
      const x0 = side * 0.58 * S.AX, y0 = S.shoulderY + 0.050 * m, y1 = S.pTop + 0.07 * m, ring = [];
      // down the chest to the far hip, round it, and up the back
      for (let i = 0; i <= 14; i++) { const t = i / 14, y = lerp(y0 - 0.02 * m, y1, t), x = lerp(x0, -side * S.at(y1).a * 0.90, t); ring.push([x, y, front(Math.sign(x) * Math.min(Math.abs(x), S.at(y).a * 0.90), y) + off]); }
      ring.push(B.out(y1 - 0.01 * m, -side * Math.PI / 2, off));
      for (let i = 0; i <= 14; i++) { const t = i / 14, y = lerp(y1, y0 - 0.03 * m, t), x = lerp(-side * S.at(y1).a * 0.90, x0, t); ring.push([x, y, -(B.ch.torsoBackZ ? -B.ch.torsoBackZ(Math.sign(x) * Math.min(Math.abs(x), S.at(y).a * 0.90), y) : B.reach(y, Math.PI)) - off]); }
      ring.push([x0, y0 + 0.010 * m, -0.05], [x0, y0 + 0.012 * m, 0.05], ring[0].slice());
      for (const q of ring) pts.push(q);
    }
    const up = strap(M, pts, 0.019 * m, 0x3b3626);
    // the rounds, brass and a dark tip, all along it: as many on every body, or no two would share a shape
    let len = 0; for (let i = 0; i + 1 < pts.length; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]);
    const count = side ? 60 : 44, step = len / count; let run = step * 0.5, made = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1], t = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(t[0], t[1], t[2]) || 1, u = up[i];
      // out of the belt: away from the body, square to both
      let n = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]; const nl = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map((v) => v / nl); if (n[0] * p[0] + n[2] * p[2] + n[1] * (p[1] > S.shoulderY + 0.03 * m ? 1 : 0) < 0) n = n.map((v) => -v);
      const w = [t[0] / l * 0.0088 * m, t[1] / l * 0.0088 * m, t[2] / l * 0.0088 * m];
      while (run < l && made < count) {
        const k = run / l, c = [p[0] + t[0] * k, p[1] + t[1] * k, p[2] + t[2] * k];
        const row = (a, o, hex) => { const g = [0, 1, 2].map((j) => c[j] + (u[j] * a + n[j] * o) * m); return [[g[0] - w[0], g[1] - w[1], g[2] - w[2], dim(hex, 0.62), 0, 0], [g[0] + n[0] * 0.008 * m, g[1] + n[1] * 0.008 * m, g[2] + n[2] * 0.008 * m, hex, 0, 0], [g[0] + w[0], g[1] + w[1], g[2] + w[2], dim(hex, 0.72), 0, 0]]; };
        M.sheet([row(-0.030, 0.003, 0xc0943f), row(0.014, 0.004, 0xd8ab50), row(0.018, 0.003, 0x7a4a2c), row(0.036, 0.001, 0x5b3a26)], false);
        run += step; made++;
      }
      run -= l;
    }
  }

  // a feather from a, along the direction d (unit), L long, w wide, curling by c toward (0, -1, back)
  function feather(M, a, d, L, w, c, hex, seed) {
    const was = M.cloth; M.cloth = d[1] < 0;          // (those that hang; the fan stands)
    const K = 8, rows = [], s = Math.hypot(d[0], d[2]) || 1, u = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [d[2] / s, 0, -d[0] / s];
    const v = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]];
    for (let j = 0; j <= K; j++) {
      const t = j / K, ww = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + 0.90 * t)), 0.6), p = [a[0] + d[0] * L * t, a[1] + d[1] * L * t - c * L * t * t, a[2] + d[2] * L * t], row = [];
      for (const q of [-1, -0.45, 0, 0.45, 1]) { const e = 1 + 0.14 * Math.sin(j * 4.7 + q * 6 + seed); row.push([p[0] + u[0] * ww * q * e + v[0] * 0.02 * q * q, p[1] + u[1] * ww * q * e + v[1] * 0.02 * q * q, p[2] + u[2] * ww * q * e + v[2] * 0.02 * q * q, dim(hex, (q === 0 ? 0.70 : 0.86 + 0.14 * hash(j * 5 + ((q * 4) | 0), seed)) * (0.86 + 0.14 * t)), 0, q === 0 ? 0.3 : 0]); }
      rows.push(row);
    }
    M.sheet(rows, false);
    M.cloth = was;
  }

  /* ---- WHAT MAKES A COAT A COAT ----------------------------------------------------
     Owner: "real clothes with shape, not painted boxes". A collar that stands off
     the neck and turns down over it, two lapels rolled back off the breast with an
     edge one sees the thickness of, buttons that are discs, a pocket's flap. */
  const chestAt = (B, x, y) => (B.ch.torsoFrontZ ? B.ch.torsoFrontZ(Math.sign(x) * Math.min(Math.abs(x), B.S.at(Math.min(y, B.S.shoulderY)).a * 0.9), y) : B.reach(y, 0));
  const chest = chestAt;
  /* A COLLAR IS SEWN TO THE NECKLINE. They were rings laid round the neck: a number of
     centimetres off it, at one height, as level as a plate, with the sky between them and
     the shoulders. This is the shirt he really has on, read off its own shape: at(th, s,
     off) is the point s below the neckline (along the cloth, over the shoulder or down the
     chest) and `off` proud of it; neck(th, h, off) the bare neck, h over that neckline.
     over: a jacket is on, and it is ITS surface that counts (asked with a ray). */
  function clothOf(B) {
    if (B._cloth) return B._cloth;
    const C = CBZ.humanChestCloth && CBZ.humanChestCloth(B.ch), S = B.S, m = B.m, cols = [], rings = C ? C.rings - C.first : 0, F = fitOf(B), cloP = room(F, "P", Float64Array, C ? C.cols * rings * 3 : 0), cloN = room(F, "N", Float64Array, cloP.length), cloS = room(F, "S", Float64Array, cloP.length / 3);      // (a column: its n rings from o on; cloS how far down the cloth each is)
    if (C) {
      const p = C.g.attributes.position, n = C.g.attributes.normal;
      for (let c = 0; c < C.cols; c++) {
        const o = c * rings; let k = 0;
        for (let far = 0; k < rings && far <= 0.62; k++) {
          const i = (C.first + k) * C.cols + c, j = (o + k) * 3; cloP[j] = p.getX(i); cloP[j + 1] = p.getY(i) + C.y; cloP[j + 2] = p.getZ(i); cloN[j] = n.getX(i); cloN[j + 1] = n.getY(i); cloN[j + 2] = n.getZ(i);
          if (k) far += Math.hypot(cloP[j] - cloP[j - 3], cloP[j + 1] - cloP[j - 2], cloP[j + 2] - cloP[j - 1]); cloS[o + k] = far;
        }
        const th = Math.atan2(cloP[o * 3], cloP[o * 3 + 2] - S.nZc); if (!cols.some((q) => Math.abs(q.th - th) < 1e-3)) cols.push({ o, n: k, th });
      }
      cols.sort((a, b) => a.th - b.th);
    }
    // the jacket over it: its triangles, in the frame of the body
    const jm = B.ch._jacketMesh, chest = B.ch.skinSlots && B.ch.skinSlots.torso && B.ch.skinSlots.torso[0]; let J = [];
    if (jm && jm.visible && chest && jm.geometry.index) {
      const g = jm.geometry, q = g.attributes.position, ix = g.index, dx = chest.position.x + jm.position.x, dy = chest.position.y + jm.position.y, dz = chest.position.z + jm.position.z, y0 = S.pBot - 0.05, all = room(F, "J", Float64Array, ix.count * 3); let w = 0;
      for (let t = 0; t < ix.count; t += 3) { const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2); if (q.getY(a) + dy < y0) continue; for (let e = 0; e < 3; e++) { const i = e === 0 ? a : e === 1 ? b : c; all[w++] = q.getX(i) + dx; all[w++] = q.getY(i) + dy; all[w++] = q.getZ(i) + dz; } }
      J = all.subarray(0, w);
    }
    /* (in boxes of three centimetres, and the ray asks only those it goes through. On shelves by height each of a collar's two hundred
       rays still asked the jacket all the way round: 58 ms, in one piece) */
    const SH = 0.03, box = new Map(), at3 = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512), EPS = 0.002;
    // One packed list of triangle links for this fitting, instead of an
    // expanding JS array per occupied box. Rays only ask for the furthest hit.
    const bounds = room(F, "bounds", Int32Array, J.length / 9 * 6);
    let visits = 0;
    for (let i = 0, q = 0; i < J.length; i += 9, q += 6) {
      for (let e = 0; e < 3; e++) {
        bounds[q + e] = Math.floor((Math.min(J[i + e], J[i + e + 3], J[i + e + 6]) - EPS) / SH);
        bounds[q + e + 3] = Math.floor((Math.max(J[i + e], J[i + e + 3], J[i + e + 6]) + EPS) / SH);
      }
      visits += (bounds[q+3] - bounds[q] + 1) * (bounds[q+4] - bounds[q+1] + 1) * (bounds[q+5] - bounds[q+2] + 1);
    }
    const links = room(F, "links", Uint32Array, 2 * visits);
    for (let i = 0, q = 0, t = 0; i < J.length; i += 9, q += 6) {
      for (let x = bounds[q]; x <= bounds[q+3]; x++) for (let y = bounds[q+1]; y <= bounds[q+4]; y++) for (let z = bounds[q+2]; z <= bounds[q+5]; z++) {
        const k = at3(x, y, z);
        links[t++] = i; links[t++] = box.get(k) || 0; box.set(k, t);
      }
    }
    // how far the jacket is from o along d (the last skin of it the ray leaves by), or -1
    const next = (o, c, d) => (d > 0 ? ((c + 1) * SH - o) / d : d < 0 ? (c * SH - o) / d : Infinity) + -0.02;
    const out = (ox, oy, oz, x, y, z, max) => {
      let best = -1, T = -0.02; const ax = ox + x * T, ay = oy + y * T, az = oz + z * T; let cx = Math.floor(ax / SH), cy = Math.floor(ay / SH), cz = Math.floor(az / SH);
      const sx = x > 0 ? 1 : -1, sy = y > 0 ? 1 : -1, sz = z > 0 ? 1 : -1, ux = x ? SH / Math.abs(x) : Infinity, uy = y ? SH / Math.abs(y) : Infinity, uz = z ? SH / Math.abs(z) : Infinity;
      let nx = next(ax, cx, x), ny = next(ay, cy, y), nz = next(az, cz, z);
      while (T < max) {
        for (let t0 = box.get(at3(cx, cy, cz)); t0; t0 = links[t0 - 1]) {
          const i = links[t0 - 2];
          const e1x = J[i + 3] - J[i], e1y = J[i + 4] - J[i + 1], e1z = J[i + 5] - J[i + 2], e2x = J[i + 6] - J[i], e2y = J[i + 7] - J[i + 1], e2z = J[i + 8] - J[i + 2];
          const px = y * e2z - z * e2y, py = z * e2x - x * e2z, pz = x * e2y - y * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-9 && det < 1e-9) continue;
          const tx = ox - J[i], ty = oy - J[i + 1], tz = oz - J[i + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < -0.002 || u > 1.002) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (x * qx + y * qy + z * qz) / det; if (v < -0.002 || u + v > 1.002) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) / det; if (t > -0.02 && t < max && t > best) best = t;
        }
        if (nx <= ny && nx <= nz) { T = nx; cx += sx; nx += ux; } else if (ny <= nz) { T = ny; cy += sy; ny += uy; } else { T = nz; cz += sz; nz += uz; }
      }
      return best;
    };
    const one = [0, 0, 0, 0, 0, 0], two = [0, 0, 0, 0, 0, 0];
    const col = (L, s, a) => { let k = L.o; const end = L.o + L.n - 2; while (k < end && cloS[k + 1] < s) k++; const t = Math.max(-0.5, Math.min(1, (s - cloS[k]) / (cloS[k + 1] - cloS[k] || 1))), u = cl01(t); for (let j = 0, q = k * 3; j < 3; j++, q++) { a[j] = lerp(cloP[q], cloP[q + 3], t); a[j + 3] = lerp(cloN[q], cloN[q + 3], u); } return a; };
    const at = (th, s, off, over) => {
      th = Math.atan2(Math.sin(th), Math.cos(th)); const n = cols.length; let k = 0; while (k < n && cols[k].th <= th) k++;
      const a = cols[(k + n - 1) % n], b = cols[k % n]; let w = b.th - a.th; if (w <= 0) w += TAU; let d = th - a.th; if (d < 0) d += TAU; const t = cl01(d / w), r = col(a, s, one), q = col(b, s, two); for (let j = 0; j < 6; j++) r[j] = lerp(r[j], q[j], t); const l = Math.hypot(r[3], r[4], r[5]) || 1;
      let o = off || 0; if (over && J.length) { const h = out(r[0], r[1], r[2], r[3] / l, r[4] / l, r[5] / l, 0.08); o += h >= 0 ? h : 0.026; }
      return [r[0] + r[3] / l * o, r[1] + r[4] / l * o, r[2] + r[5] / l * o];
    };
    // (straight ahead: how far forward the jacket, or the shirt, is at x, y)
    const front = (x, y, over) => { const z = chestAt(B, x, y); if (!over || !J.length) return z; const h = out(x, y, z - 0.02, 0, 0, 1, 0.14); return h >= 0 ? z - 0.02 + h : z + 0.026; };
    // (over the collar bones the chest is a slope and not a front: there it is looked up on the cloth itself)
    let net = null; const near = [0, 0, 0, 0, 0, 0, 0, 0], face = (x, y) => {
      if (y < S.shoulderY - 0.045) return chestAt(B, x, y);
      if (!net) { net = []; for (let i = -16; i <= 16; i++) for (let j = 0; j <= 24; j++) net.push(at(i * 0.095, j * 0.011, 0)); }
      // (the four nearest, nearest first)
      let w = 0, z = 0; for (let i = 0; i < 8; i += 2) { near[i] = 9; near[i + 1] = 0; }
      for (let n = 0; n < net.length; n++) { const q = net[n], d = (q[0] - x) * (q[0] - x) + (q[1] - y) * (q[1] - y); if (d < near[6]) { let i = 6; for (; i > 0 && near[i - 2] > d; i -= 2) { near[i] = near[i - 2]; near[i + 1] = near[i - 1]; } near[i] = d; near[i + 1] = q[2]; } }
      for (let i = 0; i < 8; i += 2) { const k = 1 / (near[i] + 1e-6); w += k; z += near[i + 1] * k; } return z / w;
    };
    // (the shirt itself, looked at from straight ahead: where it is at x, y and which way it faces, or null)
    /* (in rows of a sixtieth: first[r] .. first[r + 1] of `on` are the triangles that reach row r - 1024. It was a Map of
       growing lists, and a new six numbers for every triangle a look went through) */
    let first = null, on = null; const lie = (x, y, off) => {
      const p = C.g.attributes.position.array, n = C.g.attributes.normal.array, ix = C.g.index.array;
      if (!first) {
        first = room(F, "first", Int32Array, 2049);
        for (let pass = 0; pass < 2; pass++) {
          for (let t = 0; t < ix.length; t += 3) { const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3; if (n[a + 2] + n[b + 2] + n[c + 2] < 0.15) continue; const y0 = Math.min(p[a + 1], p[b + 1], p[c + 1]), y1 = Math.max(p[a + 1], p[b + 1], p[c + 1]); if (y1 + C.y < S.shoulderY - 0.16) continue; for (let k = Math.max(0, Math.floor(y0 * 60) + 1024), e = Math.min(2047, Math.floor(y1 * 60) + 1024); k <= e; k++) { if (pass) on[--first[k]] = t; else first[k]++; } }
          if (!pass) { for (let k = 1; k <= 2048; k++) first[k] += first[k - 1]; on = room(F, "on", Int32Array, first[2048]); }
        }
      }
      const v = y - C.y, row = Math.floor(v * 60) + 1024; let z = 0, T = -1, wi = 0, wj = 0;
      // (filled from the back, so each row holds its triangles last first: walked from the back, in the shirt's own order)
      if (row >= 0 && row < 2048) for (let e = first[row + 1] - 1; e >= first[row]; e--) {
        const t = on[e], a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, d = (p[b + 1] - p[c + 1]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 1] - p[c + 1]); if (Math.abs(d) < 1e-10) continue;
        const i = ((p[b + 1] - p[c + 1]) * (x - p[c]) + (p[c] - p[b]) * (v - p[c + 1])) / d, j = ((p[c + 1] - p[a + 1]) * (x - p[c]) + (p[a] - p[c]) * (v - p[c + 1])) / d, k = 1 - i - j; if (i < -1e-3 || j < -1e-3 || k < -1e-3) continue;
        const h = i * p[a + 2] + j * p[b + 2] + k * p[c + 2]; if (T < 0 || h > z) { T = t; z = h; wi = i; wj = j; }
      }
      if (T < 0) return null;
      const a = ix[T] * 3, b = ix[T + 1] * 3, c = ix[T + 2] * 3, k = 1 - wi - wj;
      const nx = wi * n[a] + wj * n[b] + k * n[c], ny = wi * n[a + 1] + wj * n[b + 1] + k * n[c + 1], nz = wi * n[a + 2] + wj * n[b + 2] + k * n[c + 2], l = Math.hypot(nx, ny, nz) || 1;
      return [x + nx / l * off, y + ny / l * off, z + nz / l * off];
    };
    const ray = (y, th) => out(0, y, 0, Math.sin(th), 0, Math.cos(th), 1);
    const upTo = (x, y, z) => (J.length ? out(x, y, z, 0, 1, 0, 0.09) : -1);
    const back = (x, y) => { const z = B.ch.torsoBackZ ? B.ch.torsoBackZ(x, y) : -B.reach(y, Math.PI); if (!J.length) return z; const h = out(x, y, z + 0.02, 0, 0, -1, 0.14); return h >= 0 ? z + 0.02 - h : z - 0.02; };
    const neck = (th, h, off) => { const q = at(th, 0, 0), y = q[1] + h; return [Math.sin(th) * (S.nRx + 0.0015 + off), y, S.nZc + Math.cos(th) * (S.nRz + 0.0015 + off)]; };
    return (B._cloth = { ok: cols.length > 8, at, neck, up: upTo, front, back, ray, face, lie, over: J.length > 0, spec: jm && jm.visible ? jm.userData.torsoPart : null });
  }
  const mid3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  /* up: how high it stands, down: how wide the leaf is behind, pt: how much wider at its two
     points in front, gap: rad each side open there, slant: how far apart the points lie;
     lift: turned up against the weather; over: it is a jacket's, and lies on the jacket */
  const whole = (it) => { let q; do q = it.next(); while (!q.done); return q.value; };
  function collar(M, B, o) { whole(collarSteps(M, B, o)); }
  function* collarSteps(M, B, o) {
    const m = B.m, C = clothOf(B), N = o.cols || 34, g = o.gap != null ? o.gap : 0.30, was = M.cloth, rows = o.lift ? [[], [], [], [], [], []] : [[], [], [], [], [], [], [], [], []]; if (!C.ok) return; M.cloth = false;
    const up = o.up * m, over = o.over !== false && C.over, inn = (o.off || 0) * m + (over ? 0.010 : 0);
    /* A SHIRT'S TWO POINTS hang down the chest (tip: how far out and down from the throat, m): from the
       side of the neck on, the edge runs down and in to them. Everywhere else it is so far down the cloth. */
    const TH = 1.15, tip = o.tip && !over ? [o.tip[0] * m, C.at(0, 0, 0)[1] - o.tip[1] * m] : null, side = tip ? C.at(TH, (o.down != null ? o.down : 0.05) * m, 0) : null;
    const hang = (a, q, off) => {
      const s = Math.sign(Math.sin(a)), e = 1 - cl01((Math.PI - Math.abs(Math.PI - ((a % TAU) + TAU) % TAU) - g) / (TH - g)), p = C.neck(a, 0, 0), bx = lerp(tip[0], side[0], 0.60), by = lerp(tip[1], side[1], 0.42), k = 1 - e;
      const x = (1 - k) * (1 - k) * tip[0] + 2 * k * (1 - k) * bx + k * k * side[0], y = (1 - k) * (1 - k) * tip[1] + 2 * k * (1 - k) * by + k * k * side[1];
      return C.lie(lerp(p[0], s * x, q), lerp(p[1], y, q), off);
    };
    yield;
    for (let i = 0; i <= N; i++) {
      if (i % 7 === 6) yield;
      const v = i / N * 2 - 1, u = Math.sign(v) * (1 - Math.pow(1 - Math.abs(v), 1.5)), th = Math.PI + u * (Math.PI - g), f = o.tip ? 0 : sm01((Math.abs(u) - (o.flat ? 0.74 : 0.58)) / (o.flat ? 0.26 : 0.42)), k = 0.95 + 0.05 * hash(i, 11), rag = o.torn ? (hash(i, 31) - 0.5) * 0.022 * m * o.torn : 0;
      const t2 = th - Math.sign(u) * (o.slant != null ? o.slant : 0.22) * f, w = (o.down != null ? o.down : 0.05) * m + (o.pt || 0) * m * f + rag, put = (r, p, q) => rows[r].push([p[0], p[1], p[2], dim(o.hex, q * k), 0.12, 0]);
      const h = up * (1 - 0.18 * f), inn2 = inn + 0.0075 * f, top = C.neck(th, h, inn2 + 0.006);
      if (o.lift) { const e = [Math.sin(th) * 0.022 * m, 0, Math.cos(th) * 0.022 * m]; put(0, C.at(th, 0.020 * m, 0.004, over), 0.8); put(1, C.at(th, 0.004 * m, 0.012, over), 1); put(2, [top[0] + e[0], top[1] + rag, top[2] + e[2]], 1.06); put(3, [top[0] + e[0] * 0.75, top[1] - 0.004 + rag, top[2] + e[2] * 0.75], 0.8); put(4, C.neck(th, h * 0.4, inn + 0.012), 0.7); put(5, C.neck(th, 0, inn + 0.004), 0.55); continue; }
      // (down over the fold and out along the cloth, a row every centimetre or so: a longer facet goes through the round of the shoulder)
      const fr = tip && Math.cos(th) > Math.cos(TH), thick = o.flat ? 0.75 : 1, on = (r, q, off, k) => put(r, fr && hang(th, q, off) || C.at(lerp(th, t2, tip ? 0 : q), w * q, off, over), k);
      put(0, C.neck(th, -0.012 * m, inn2 + 0.0016), 0.80); put(1, C.neck(th, h, inn2 + 0.0022), 0.86); put(2, [top[0], top[1] + 0.002 * m, top[2]], 1.05);
      on(3, 0.34, 0.0105 * thick, 1.02); on(4, 0.58, 0.0082 * thick, 1); on(5, 0.80, 0.0062 * thick, 0.99); on(6, 1, 0.0046, 0.97); on(7, 1, 0.0012, 0.62); on(8, 0.9, -0.002, 0.40);
    }
    if (o.band) { const R = [[], [], []]; for (let i = 0; i < 28; i++) { const th = i / 28 * TAU, f = sm01((Math.cos(th) - 0.1) / 0.8), q = inn + 0.0075 * f; [[-0.014 * m, q - 0.001, 1.0], [up * (0.94 - 0.18 * f), q + 0.0002, 1.03], [up * (0.95 - 0.18 * f), q - 0.004, 0.8]].forEach(([h, e, k], r) => { const p = C.neck(th, h, e); R[r].push([p[0], p[1], p[2], dim(o.hex, k * (1 + 0.40 * f)), 0, 0]); }); } M.sheet(R, true); }
    M.sheet(rows, false); M.cloth = was;
  }
  /* A JACKET'S COLLAR AND ITS LAPELS ARE ONE PIECE OF CLOTH. It goes round the neck, comes
     down over the collar bones along the very edge the jacket is cut at, and rolls out from
     there on to the breast until the button takes it. w: the lapel's width (m); peak: its
     point looks up; x1: open that far at the button (a coat). */
  function rollCollar(M, B, o) {
    const S = B.S, m = B.m, C = clothOf(B), sp = C.spec, was = M.cloth; if (!C.ok) return null; M.cloth = false;
    const L = sp && sp.lapel, box = sp && sp.box, over = C.over, xr = L ? L.xr : 0.8 * (S.W + 0.03 * S.vs), x0 = (L ? L.g0 : 0.215) * 2 * xr, x1 = o.x1 != null ? o.x1 * m : 0.004 * m;
    const yRow = (r) => (box ? box.y + box.h / 2 - r * box.h : S.neckY - r * 0.95 * S.vs), yA = yRow(0.105), yB = o.to != null ? S.shoulderY - o.to * m : yRow(L ? L.yb : 0.74);
    const NB = 13, NV = 13, NJ = 3, up = (o.up != null ? o.up : 0.022) * m, hi = o.hi || 0, path = [];      // (hi: that much further off the coat, a broad heavy collar)
    let gs = 1.2; { const s0 = Math.min(0.985, x0 / (S.nRx + 0.018)); gs = Math.asin(s0); }
    const notch = o.peak ? 0 : 1, xs = Math.min(x0, Math.sin(gs + 0.02) * (S.nRx + 0.018)), w0 = (o.wc2 || 0.052) * m;      // (the jacket is cut wider than a slim neck: the lapel begins where the collar ends, not out at the cut)
    // where on the shoulder (angle round the neck, way down from it) the coat is at x, y in front
    const find = (x, y) => { const z = C.front(x, y, over), th = Math.atan2(x, z - S.nZc); let b = 0, d = 9; for (let q = 0; q < 0.17; q += 0.004) { const p = C.at(th, q, 0, over), e = Math.hypot(p[0] - x, p[1] - y, p[2] - z); if (e < d) { d = e; b = q; } } return [th, b]; };
    // how high the coat itself comes up beside the neck
    const rim = (th) => { const y0 = C.neck(th, 0, 0)[1] - 0.02; let y = y0; for (let r = 0.008; r < 0.022; r += 0.001) { const h = C.up(Math.sin(th) * (S.nRx + r), y0, S.nZc + Math.cos(th) * (S.nRz + r)); if (h > 0) y = Math.max(y, y0 + h); } return y; };
    const inn = find(xs, yA), end = find(xs + w0, yA - 0.010 * m), wn = ((o.back || 0.044) + (o.wc || 0.012)) * m;
    /* THE COLLAR lies against the shirt's and on the coat's own shoulder (which comes up the neck a little way):
       it stands behind, runs down round the side and over the collar bone, and is the lapel's fold from there. */
    for (let i = 0; i <= NB; i++) { const v = i / NB, f = sm01((v - 0.35) / 0.5), th = lerp(Math.PI, gs + 0.02, v); path.push({ th, f, s: 0.009, to: th + 0.06 * Math.min(1, v * 3), so: (o.back || 0.044) * m + (o.wc || 0.012) * m * sm01((v - 0.55) / 0.45), n: 1, j: 0 }); }
    for (let i = 1; i < NJ; i++) { const v = i / NJ; path.push({ th: lerp(gs + 0.02, inn[0], v), f: 1, s: lerp(0.009, inn[1], v), to: lerp(gs + 0.08, end[0], v), so: lerp(wn, end[1], v), n: 1, j: v }); }
    const NF = path.length;
    for (let i = 0; i <= NV; i++) { const t = i / NV, v = i === 0 ? 0 : Math.pow(t, 1.15), e = i <= 2 ? w0 * (i === 2 ? 0.92 : 1) : i === 3 ? (notch ? 0.030 : 0.050) * m : lerp(o.w * m, 0.004 * m, Math.pow((t - 4 / NV) / (1 - 4 / NV), 1.55)); path.push({ x: lerp(xs, x1, v), y: lerp(yA, yB, v), w: e + lerp(x0 - xs, 0, v), rise: i === 4 ? (o.peak ? 0.030 : 0.012) * m : i < 3 ? -0.010 * m : 0, n: 0 }); }
    {                                       // (one strip of cloth, from one button up round the neck to the other)
      const R = [[], [], [], [], []], put = (r, p, k) => R[r].push([p[0], p[1], p[2], dim(o.hex, k), 0.08, 0]);
      for (let i = 0; i < path.length; i++) {
        const q = path[i];
        if (q.n) {
          const on = C.at(q.th, q.s, lerp(0.001, 0.016, q.j) + hi, over), top = mid3(C.neck(q.th, up, 0.022), [on[0], on[1] + up * 0.20 * (1 - q.j), on[2]], q.f), nk = C.neck(q.th, 0, 0.007), leaf = C.at(q.to, q.so, 0.005 + hi, over), half = C.at((q.th + q.to) / 2, (q.s * q.f + q.so) / 2, 0.015 + hi * 2, over);
          if (!q.j) top[1] = Math.max(top[1], Math.min(rim(q.th) + 0.007, on[1] + up * 1.2));
          put(0, mid3(C.neck(q.th, -0.012 * m, 0.018), mid3([nk[0], top[1] - 0.001, nk[2]], C.at(q.th, q.s - 0.006, -0.004, over), q.j), q.f), 0.55); put(1, top, 1.06); put(2, mid3(half, mid3(top, leaf, 0.5), 0.4), 1); put(3, leaf, 0.97); put(4, C.at(q.to, q.so - 0.006 * m, -0.004, over), 0.4);
        } else {
          const z = (x, y, up2) => C.front(x, y, over) + up2, xa = q.x, xo = xa + q.w, ym = q.y + (q.rise || 0), b = i === NF ? 1 : 0;
          put(0, [xa - 0.004 * m, q.y, z(xa, q.y, 0) - 0.010], 0.55); put(1, [xa - 0.002 * m, q.y + b * 0.010 * m, z(xa, q.y, (i < NF + 5 ? 0.020 : 0.010) + hi)], 1.06); put(2, [lerp(xa, xo, 0.55), lerp(q.y, ym, 0.5), z(lerp(xa, xo, 0.55), q.y, 0.016 + hi)], 1.0); put(3, [xo, ym, z(xo, ym, 0.0115 + hi)], 0.97); put(4, [xo - 0.003 * m, ym - 0.002 * m, z(xo - 0.003 * m, ym, -0.004)], 0.4);
        }
      }
      M.sheet(R.map((r) => r.slice(1).reverse().map((q) => [-q[0], q[1], q[2], q[3], q[4], q[5]]).concat(r)), false);
    }
    M.cloth = was; return { yB, front: C.front, over };
  }
  // a tie: the knot between the collar's points, the blade down the shirt to y1 (his own height; it goes in under the jacket there)
  function tie(M, B, hex, y1, w1) {
    const S = B.S, m = B.m, C = clothOf(B); if (!C.ok) return; const was = M.cloth; M.cloth = false;
    const c = C.at(0, 0, 0), yk = c[1] + 0.012 * m, rows = [], put = (y, w, d, k, off) => { const z = Math.max(C.front(0, Math.min(y, c[1] - 0.01 * m)), y > c[1] - 0.012 * m ? S.nZc + S.nRz + 0.006 : -9) + off, e = C.front(w, Math.min(y, c[1] - 0.01 * m)) + off * 0.6; rows.push([[-w, y, Math.min(z, e) - 0.004, dim(hex, 0.55 * k), 0, 0], [-w * 0.86, y, z + d * 0.4, dim(hex, 0.92 * k), 0, 0], [0, y, z + d, dim(hex, 1.06 * k), 0, 0], [w * 0.86, y, z + d * 0.4, dim(hex, 0.92 * k), 0, 0], [w, y, Math.min(z, e) - 0.004, dim(hex, 0.55 * k), 0, 0]]); };
    put(yk, 0.019 * m, 0.004 * m, 0.7, 0.004); put(yk - 0.006 * m, 0.023 * m, 0.012 * m, 0.95, 0.005); put(yk - 0.030 * m, 0.015 * m, 0.011 * m, 0.88, 0.005); put(yk - 0.036 * m, 0.0125 * m, 0.005 * m, 0.5, 0.004);
    const y0 = yk - 0.038 * m, n = 9; for (let i = 0; i <= n; i++) { const t = i / n; put(lerp(y0, y1, t), lerp(0.0135, w1 || 0.036, Math.pow(t, 0.8)) * m, 0.005 * m, i ? 1 : 0.75, 0.006); }
    const l = rows[rows.length - 1].map((q, i) => [q[0] * (i === 2 ? 1 : 0.05), y1 - 0.034 * m, C.front(0, y1 - 0.034 * m) + 0.006, q[3], 0, 0]); rows.push(l);
    M.sheet(rows, false); M.cloth = was;
  }
  function bow(M, B, hex) {
    const S = B.S, m = B.m, C = clothOf(B); if (!C.ok) return; const was = M.cloth; M.cloth = false; const c = C.at(0, 0, 0), y = c[1] - 0.012 * m, z = Math.max(S.nZc + S.nRz, C.front(0, c[1] - 0.02 * m)) + 0.030;
    for (const s of [-1, 1]) { const rows = []; for (const [x, h, d] of [[0.006, 0.009, 0.010], [0.022, 0.019, 0.012], [0.050, 0.026, 0.006], [0.056, 0.022, 0.000]]) rows.push([[s * x * m, y + h * m, z + d - 0.006, dim(hex, 0.85), 0, 0], [s * x * m, y, z + d + 0.008, dim(hex, 1.1), 0, 0], [s * x * m, y - h * m, z + d - 0.006, dim(hex, 0.7), 0, 0]]); M.sheet(rows, false); }
    bar(M, [0, y + 0.014 * m, z + 0.010], [0, y - 0.014 * m, z + 0.010], 0.018 * m, 0.016 * m, dim(hex, 1.2)); M.cloth = was;
  }
  // w: how wide (m), to: how far down they roll (m under the shoulder), x1: how far apart they meet; notch: cut or peaked
  function lapels(M, B, o) {
    const S = B.S, m = B.m, n = 7, off = (o.off != null ? o.off : 0.020), y0 = S.yN - 0.012 * m, y1 = S.shoulderY - o.to * m;
    for (const s of [-1, 1]) {
      const inn = [], mid = [], out = [], under = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, y = lerp(y0, y1, t), x0 = s * lerp(S.nRx + 0.012 * m, (o.x1 != null ? o.x1 : 0.006) * m, Math.pow(t, 0.85)), nk = i === 2 ? (o.notch != null ? o.notch : 0.62) : 1, w = o.w * m * (t < 0.30 ? lerp(0.45, 1, t / 0.30) : lerp(1, 0.04, Math.pow((t - 0.30) / 0.70, 1.3))) * nk, x2 = x0 + s * w;
        const yo = y + (i === 1 ? 0.012 : i === 3 && o.peak ? 0.030 : 0) * m, at = (x, yy) => lerp(S.nZc + S.nRz * 0.62 + 0.012 * m, chest(B, x, Math.min(yy, S.shoulderY)) + off, sm01((S.yN + 0.005 * m - yy) / (S.yN - S.shoulderY + 0.075 * m))), zi = at(x0, y), zo = at(x2, yo) + 0.003 * m;
        inn.push([x0, y, zi + 0.004 * m, dim(o.hex, 0.84), 0, 0]); mid.push([(x0 + x2) / 2, (y + yo) / 2, (zi + zo) / 2 + 0.013 * m, dim(o.hex, 1.06), 0, 0]); out.push([x2, yo, zo + 0.007 * m, dim(o.hex, 1.0), 0, 0]); under.push([x2 - s * 0.004 * m, yo - 0.003 * m, zo - 0.004 * m, dim(o.hex, 0.45), 0, 0]);
      }
      M.sheet([inn, mid, out, under], false);
    }
  }
  const button = (M, B, x, y, off, hex, r) => { const m = B.m, z = chest(B, x, y) + off, o = [], c = []; for (let k = 0; k < 8; k++) { const g = k / 8 * TAU; o.push([x + Math.sin(g) * r * m, y + Math.cos(g) * r * m, z, dim(hex, 0.7), 0, 0]); c.push([x, y, z + 0.005 * m, hex, 0, 0]); } M.sheet([c, o], true); };
  const flap = (M, B, x, y, w, h, off, hex) => { const m = B.m, a = [], b = [], c = []; for (let k = 0; k <= 3; k++) { const X = x + (k / 3 - 0.5) * w * m, z = chest(B, X, Math.max(y, B.S.pTop)) + off; a.push([X, y, z, dim(hex, 1.05), 0, 0]); b.push([X, y - h * m, z + 0.010 * m, hex, 0, 0]); c.push([X, y - h * m, z - 0.004 * m, dim(hex, 0.45), 0, 0]); } M.sheet([a, b, c], false); };
  // the whole of a coat's body with nothing in its sleeves: shell, skirts, collar, lapels. gap: [neck, waist] rad each side
  function coat(M, B, o) {
    const S = B.S, off = o.off != null ? o.off : 0.014;
    vest(M, B, { hex: o.hex, off, down: -0.02, gap: o.gap || [0.22, 0.24], cols: 22, rows: 8, zip: dim(o.hex, 0.55) });
    skirts(M, B, Object.assign({ hex: o.hex, len: 0.16, up: 0.055, flare: 0.05, off: 0.62, gap: (o.gap || [0, 0.24])[1] + 0.10, shut: (o.gap || [0, 0.24])[1], torn: 0, seed: 3, dirt: 0, cols: 26 }, o.skirt || {}));
    if (o.collar !== false) collar(M, B, Object.assign({ hex: o.hex, up: 0.030, down: 0.055, gap: 0.34 }, o.collar || {}));
    if (o.lapels !== false) lapels(M, B, Object.assign({ hex: o.hex, w: 0.070, to: 0.27, off: off * B.m + 0.012, x1: Math.sin((o.gap || [0, 0.24])[1]) * B.reach(S.pTop + 0.1 * B.m, 0) / B.m * 0.7 }, o.lapels || {}));
  }
  // it stands close round the neck, h high, and closes there
  function standCollar(M, B, hex, h, gap, over, wide) { const m = B.m, C = clothOf(B), N = 22, was = M.cloth, R = [[], [], [], []]; if (!C.ok) return; M.cloth = false; for (let i = 0; i <= N; i++) { const th = lerp(gap, TAU - gap, i / N), o = over && C.over ? 0.012 : 0, put = (r, p, k) => R[r].push([p[0], p[1], p[2], dim(hex, k), 0, 0]); put(0, C.neck(th, 0, o), 0.6); put(1, C.neck(th, h * m, o + 0.002), 0.85); put(2, C.neck(th, h * m, o + 0.008), 1.05); put(3, C.at(th, (wide || 0.006) * m, wide ? 0.030 : 0.004, over), 0.92); } M.sheet(R, false); M.cloth = was; }
  // a shirt's: a band round the neck, and two leaves turned down over it to their points
  function shirtCollar(M, B, hex) { return collarSteps(M, B, { hex, up: 0.026, down: 0.036, tip: [0.044, 0.050], gap: 0.03, band: 1 }); }
  function jacketFront(M, B, hex, o) {
    const m = B.m, S = B.S, r = rollCollar(M, B, Object.assign({ hex }, o)); if (!r) return;
    const z = r.front(0.004 * m, r.yB - 0.018 * m, r.over) + 0.004, c = [], e = []; for (let k = 0; k < 8; k++) { const g = k / 8 * TAU; e.push([0.004 * m + Math.sin(g) * 0.0105 * m, r.yB - 0.018 * m + Math.cos(g) * 0.0105 * m, z - 0.003, 0x1c1c1e, 0, 0]); c.push([0.004 * m, r.yB - 0.018 * m, z + 0.004, 0x3a3a3c, 0, 0]); } M.sheet([c, e], true);
    void S;
  }
  // stuffing coming out of a seam at (x, y) of the front or the back
  function stuffing(M, B, list) { const m = B.m; list.forEach(([th, y, r], i) => { const p = B.out(B.S.shoulderY - y * m, th, 0.040), n = [Math.sin(th), 0, Math.cos(th)]; M.cord([[p[0], p[1], p[2]], [p[0] + n[0] * r * m * 0.6, p[1] - r * m * 0.3, p[2] + n[2] * r * m * 0.6], [p[0] + n[0] * r * m * 0.8, p[1] - r * m * 1.5, p[2] + n[2] * r * m * 0.8]], (j) => r * m * [0.7, 1, 0.25][j], (j, k) => dim(0xb9b19c, 0.72 + 0.4 * hash(j * 5 + k, i)), 6); }); }

  /* ---- THE TOOLS OF A TRADE ---------------------------------------------------------
     Hung where they are carried: on the belt, across the body, on the back. */
  /* A STRAP FROM ONE HIP OVER THE OTHER SHOULDER AND BACK, in one piece: up the front, over the
     shoulder where the cloth of it is, down the back. (It ended on the chest: its last points went
     straight for the top of a shoulder that is lower than that, and into the shirt.) Pulled
     tight it goes straight over a hollow. ends: front, back, and where it lies on the hip */
  // (short: behind, it goes from the shoulder straight to ends[1], which is a bag's own end)
  function overShoulder(M, B, side, ends, hw, hex, short) {
    const S = B.S, m = B.m, C = clothOf(B); if (!C.ok) return; const xs = -side * (C.over ? 0.60 : 0.56) * S.AX, up = C.over ? 0.013 : 0.007, ridge = [];
    // over the shoulder: on each line running out from the neck, the point that lies at xs
    for (const g of [0.62, 0.85, 1.08, 1.32, 1.57, 1.85, 2.12, 2.40]) { let best = 0, bd = 9; for (let k = 2; k < 40; k++) { const q = C.at(-side * g, k * 0.009, 0), d = Math.abs(q[0] - xs); if (d < bd) { bd = d; best = k; } } const q = bd < 0.03 && C.at(-side * g, best * 0.009, up + (C.over ? 0.012 : 0), true); if (q && q[1] > S.shoulderY + 0.035) ridge.push(q); }
    if (ridge.length < 2) return;
    const run = (f, P) => { const q = [], y1 = S.pTop + 0.02 * m, x1 = side * S.at(y1).a * 0.96; for (let i = 0; i < 18; i++) { const t = i / 18, yy = lerp(y1, P[1], t), x = lerp(x1, P[0], t), cx = Math.sign(x) * Math.min(Math.abs(x), S.at(Math.min(yy, S.shoulderY)).a * 0.93); let z; if (f) { z = C.front(cx, yy, true); if (yy > S.shoulderY - 0.045) z = Math.max(z, C.face(cx, yy) + (C.over ? 0.02 : 0)); } else z = C.back(cx, yy); q.push([x, yy, z + (f ? 1 : -1) * (up + (C.over ? 0.012 : 0.003))]); }
      q.push(P); for (let k = 0; k < 70; k++) for (let i = 1; i < 18; i++) { const z = (q[i - 1][2] + q[i + 1][2]) / 2; if (f ? z > q[i][2] : z < q[i][2]) q[i][2] = z; } q.pop(); return q; };
    const F = run(true, ridge[0]), K = short ? toBag(C, ridge[ridge.length - 1], ends[1], up) : run(false, ridge[ridge.length - 1]).reverse(), hip = ends[2], mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], pts = [ends[0], mid(ends[0], mid(hip, F[0])), ...F, ...ridge, ...K, ends[1]];
    // its width lies on the body: across the way it runs, along the surface
    const a = [], b = [], c = S.shoulderY - 0.16 * m; pts.forEach((p, i) => { const u = pts[Math.max(0, i - 1)], v = pts[Math.min(pts.length - 1, i + 1)], t = [v[0] - u[0], v[1] - u[1], v[2] - u[2]], n = [p[0] * 0.25, Math.max(0, p[1] - c) * 1.6, p[2]]; let w = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]]; const l = Math.hypot(w[0], w[1], w[2]) || 1; w = w.map((q) => q / l * hw); a.push([p[0] + w[0], p[1] + w[1], p[2] + w[2], hex, 0, 0]); b.push([p[0] - w[0], p[1] - w[1], p[2] - w[2], dim(hex, 0.9), 0, 0]); });
    M.sheet([a, b], false);
  }
  function toBag(C, P, Q, up) { const q = [], N = 6; for (let i = 1; i < N; i++) { const t = i / N, x = lerp(P[0], Q[0], t), y = lerp(P[1], Q[1], t), z = lerp(P[2], Q[2], t); q.push([x, y, Math.min(z, C.back(x, y) - up)]); } return q; }
  /* THE STRAP OF A BAG SLUNG ON THE BACK (entities/carry.js): from the bag's low end round the hip,
     up across the chest, over the other shoulder and down to its high end. sp in metres, his frame. */
  function sling(ch, sp, hex) {
    if (sp.pack) return packSling(ch, sp, hex);
    const B = bodyOf(ch); if (!B) return null; const m = B.m, r2 = (v) => Math.round(v * 100), key = B.S.key + "|sling|" + m.toFixed(3) + "|" + [sp.s, r2(sp.L), r2(sp.H), r2(sp.D), r2(sp.tip), r2(sp.y), r2(sp.z), hex].join(",") + "|" + (ch._jacketMesh && ch._jacketMesh.visible && ch._jacketMesh.userData.torsoPart ? ch._jacketMesh.userData.torsoPart.key : "");
    let g = GEO[key];
    if (!g) {
      const M = new Mesh(), ux = Math.cos(sp.tip), uy = Math.sin(sp.tip), end = (k) => [(ux * k * (sp.L / 2 - 0.01) - uy * sp.H * 0.16) * m, (sp.y + uy * k * (sp.L / 2 - 0.01) + ux * sp.H * 0.16) * m, (sp.z + sp.D * 0.22) * m], lo = end(-sp.s), hi = end(sp.s), th = -sp.s * 1.75;
      const hip = B.out(Math.max(B.S.pTop - 0.02 * m, lo[1]), th, 0.014); overShoulder(M, B, -sp.s, [lo, hi, hip], 0.021 * m, hex, true); if (!M.i.length) return null;
      g = GEO[key] = M.geometry(); g.userData.wornKit = "sling";
    }
    const o = new THREE.Mesh(g, material(false, null)); o.name = "sling"; o.castShadow = false; return o;
  }
  // and the two of a pack that is on somebody's back: over both shoulders, down the chest and round under the arms to its foot
  function packSling(ch, sp, hex) {
    const B = bodyOf(ch); if (!B) return null; const m = B.m, r2 = (v) => Math.round(v * 100), key = B.S.key + "|packsling|" + m.toFixed(3) + "|" + [r2(sp.H), r2(sp.D), r2(sp.W), r2(sp.y), r2(sp.z), hex].join(",") + "|" + (ch._jacketMesh && ch._jacketMesh.visible && ch._jacketMesh.userData.torsoPart ? ch._jacketMesh.userData.torsoPart.key : "");
    let g = GEO[key];
    if (!g) {
      const M = new Mesh(), zf = sp.z + sp.D / 2;
      packStraps(M, B, { hex: hex, web: 0x181b1f, hw: 0.029, webw: 0.011, pad: 0.012, at: 0.52, top: (e) => [e * 0.060 * m, (sp.y + sp.H * 0.40) * m, (zf - 0.012) * m], foot: (e) => [e * sp.W * 0.40 * m, (sp.y - sp.H / 2 + 0.06) * m, (zf - 0.03) * m] }); if (!M.i.length) return null;
      g = GEO[key] = M.geometry(); g.userData.wornKit = "sling";
    }
    const o = new THREE.Mesh(g, material(false, null)); o.name = "sling"; o.castShadow = false; return o;
  }
  // (each edge of it is its own line on the skin: the shoulder slopes across the width of a strap)
  function shoulderStraps(M, B, at, hw, front, back) {
    const S = B.S, m = B.m, C = clothOf(B); if (!C.ok) return;
    for (const s of [-1, 1]) {
      const lines = [-1, 1].map((e) => {
        const xs = s * at * S.AX + e * hw * m, ridge = [], pts = [];
        for (const g of [0.62, 0.85, 1.08, 1.32, 1.57, 1.85, 2.12, 2.40]) { let last = null, best = null; for (let k = 1; k < 44 && !best; k++) { const q = C.at(s * g, k * 0.008, 0.004); if (last && Math.abs(q[0]) >= Math.abs(xs)) { const t = cl01((Math.abs(xs) - Math.abs(last[0])) / Math.max(1e-5, Math.abs(q[0]) - Math.abs(last[0]))); best = [xs, lerp(last[1], q[1], t), lerp(last[2], q[2], t)]; } last = q; } if (best && best[1] > S.shoulderY + 0.045 * m) ridge.push(best); }
        if (ridge.length < 3) return null;
        const y0 = S.shoulderY + front * m, y1 = S.shoulderY + back * m, A = ridge[0], Z = ridge[ridge.length - 1];
        for (let i = 0; i < 4; i++) { const y = lerp(y0, A[1], i / 4); pts.push([xs, y, Math.max(C.front(xs, y) + 0.004, lerp(C.front(xs, y0) + 0.004, A[2], i / 4))]); }
        for (let i = 0; i < 8; i++) { const t = i / 7 * (ridge.length - 1), k = Math.min(ridge.length - 2, Math.floor(t)), u = t - k; pts.push([xs, lerp(ridge[k][1], ridge[k + 1][1], u), lerp(ridge[k][2], ridge[k + 1][2], u)]); }
        // (its hind end is the seam of the shoulder, and the back stands proud of it)
        for (let i = 1; i <= 7; i++) { const t = i / 7, y = lerp(Z[1], y1, t); pts.push([xs, y, Math.min(C.back(xs, y), C.back(xs, y - 0.012)) - 0.004 - 0.005 * (1 - t)]); }
        { const n = pts.length - 8; pts[n][2] = Math.min(pts[n][2], pts[n + 1][2] + 0.012); }
        return pts;
      });
      if (lines[0] && lines[1]) M.sheet(lines.map((L) => L.map((p) => [p[0], p[1], p[2], 0xffffff, 0, 0])), false);
    }
  }
  /* THE STRAP OF A THING CARRIED ON THE BACK, over the shoulder s: from `from` on the thing up the back, over the
     shoulder at x0, down the front to (x1, y1). Each edge of it is its own line on what he has on, and it is pulled
     tight: over a hollow it goes straight. Its two edges, as many points each: six up the back, the top, nine down the front. */
  function strapEdges(B, s, from, x0, x1, y1, hw, off) {
    const S = B.S, C = clothOf(B); if (!C.ok) return null;
    const tight = (q, f) => { for (let k = 0; k < 60; k++) for (let i = 1; i < q.length - 1; i++) { const z = (q[i - 1][2] + q[i + 1][2]) / 2; if (f * (z - q[i][2]) > 0) q[i][2] = z; } return q; };
    const lines = [-1, 1].map((e) => {
      const X = x0 + e * hw, top = [];
      for (const g of [0.62, 0.85, 1.08, 1.32, 1.57, 1.85, 2.12, 2.40]) {
        let last = null; for (let k = 1; k < 48; k++) { const q = C.at(s * g, k * 0.008, off, true); if (last && Math.abs(q[0]) >= X) { const t = cl01((X - Math.abs(last[0])) / Math.max(1e-5, Math.abs(q[0]) - Math.abs(last[0]))); top.push([s * X, lerp(last[1], q[1], t), lerp(last[2], q[2], t)]); break; } last = q; }
      }
      if (top.length < 3) return null;
      const A = top[0], Z = top[top.length - 1], front = [A], hind = [Z];
      for (let i = 1; i <= 9; i++) { const t = i / 9, y = lerp(A[1], y1, t), x = s * (lerp(x0, x1, t) + e * hw), lim = S.at(Math.min(y, S.shoulderY)).a * 0.92; front.push([x, y, Math.max(C.front(s * Math.min(Math.abs(x), lim), y, true), y > S.shoulderY - 0.045 ? C.face(x, y) : -9) + off]); }
      for (let i = 1; i <= 5; i++) { const t = i / 6, y = lerp(Z[1], from[1], t), x = lerp(Z[0], from[0] + s * e * hw, t); hind.push([x, y, C.back(x, y) - off]); }
      tight(front, 1); tight(hind.concat([[from[0] + s * e * hw, from[1], from[2]]]), -1);
      return [[from[0] + s * e * hw, from[1], from[2]], ...hind.reverse().slice(0, -1), ...top.reverse(), ...front.slice(1)];
    });
    if (!lines[0] || !lines[1]) return null;
    const n = Math.min(lines[0].length, lines[1].length), cut = (L) => L.slice(0, 6).concat(L.slice(6, L.length - 9).slice(0, n - 15), L.slice(-9));
    return [cut(lines[0]), cut(lines[1])];
  }
  // flat webbing. Returns the middle of its front, top to bottom
  function packStrap(M, B, s, from, x0, x1, y1, hw, off, hex) {
    const E = strapEdges(B, s, from, x0, x1, y1, hw, off); if (!E) return null; const [a, b] = E;
    M.sheet([a.map((p) => [p[0], p[1], p[2], hex, 0, 0]), b.map((p) => [p[0], p[1], p[2], hex, 0, 0])], false);
    return a.map((p, i) => mid3(p, b[i], 0.5)).slice(-9);
  }
  // how far out he is there in what he wears
  const reachOver = (B, y, th) => { const C = clothOf(B); return Math.max(B.reach(y, th), C.over ? C.ray(y, th) : 0); };
  /* THE TWO STRAPS OF A PACK, padded, down to the ribs; there a buckle, and webbing back under the arm to the foot of it.
     top(s), foot(s): where they are sewn on (s: 1 his left); hw, webw: half widths, pad: how thick, metres. */
  function packStraps(M, B, o) {
    const S = B.S, m = B.m, C = clothOf(B), y1 = S.pTop + (o.down || 0.12) * m, was = M.cloth; M.cloth = false;
    for (const s of [-1, 1]) {
      const F = o.foot(s), E2 = strapEdges(B, s, o.top(s), (o.at || 0.52) * S.AX, S.at(y1).a * 0.80, y1, o.hw * m, C.over ? 0.012 : 0.005); if (!E2) continue;
      const edge = E2.map((L) => L.slice().reverse()), n = edge[0].length, rows = [[], [], [], [], []], dk = dim(o.hex, 0.72), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mids = edge[0].map((q, i) => mid3(q, edge[1][i], 0.5)), out = [];
      for (let i = 0; i < n; i++) { const t = sub(mids[Math.min(n - 1, i + 1)], mids[Math.max(0, i - 1)]), w = sub(edge[1][i], edge[0][i]), v = [t[1] * w[2] - t[2] * w[1], t[2] * w[0] - t[0] * w[2], t[0] * w[1] - t[1] * w[0]], l = Math.hypot(v[0], v[1], v[2]) || 1, up = v[1] * Math.max(0, mids[i][1] - S.shoulderY + 0.05) * 8 + v[2] * mids[i][2] >= 0 ? 1 : -1; out.push(v.map((q) => q / l * up)); }
      const pad = o.pad * m; for (let i = 0; i < n; i++) { const a = edge[0][i], b = edge[1][i], v = out[i], P = (t, h, hex) => [lerp(a[0], b[0], t) + v[0] * h, lerp(a[1], b[1], t) + v[1] * h, lerp(a[2], b[2], t) + v[2] * h, hex, 0, 0], end = i === 0 ? 0.3 : 1; rows[0].push(P(0, 0, dk)); rows[1].push(P(0.10, pad * 0.80 * end, o.hex)); rows[2].push(P(0.5, pad * end, o.hex)); rows[3].push(P(0.90, pad * 0.80 * end, o.hex)); rows[4].push(P(1, 0, dk)); }
      M.sheet(rows, false); M.sheet([rows.map((r) => [r[0][0], r[0][1], r[0][2], dk, 0, 0]), rows.map(() => [mids[0][0], mids[0][1], mids[0][2], dk, 0, 0])], false);
      if (o.pad > 0.006) { const L = []; for (let i = 1; i < n - 1; i++) L.push([0.30, 0.70].map((t) => { const a = edge[0][i], b = edge[1][i], h = pad * 1.12; return [lerp(a[0], b[0], t) + out[i][0] * h, lerp(a[1], b[1], t) + out[i][1] * h, lerp(a[2], b[2], t) + out[i][2] * h, o.web, 0, 0]; })); M.sheet(L, false); }
      // the webbing: out of the pad, back along his ribs, to the foot of it
      const E = mids[0], a0 = Math.atan2(E[0], E[2]), a1 = Math.atan2(F[0], F[2]), W = [mid3(mids[1], mids[0], 0.4).map((v, k) => v + out[1][k] * pad * 0.4), [E[0] + out[0][0] * 0.004, E[1], E[2] + out[0][2] * 0.004]];
      for (let i = 1; i < 6; i++) { const t = i / 6, th = lerp(a0, a1, t), y = lerp(E[1] - 0.010 * m, F[1], Math.pow(t, 1.15)), q = reachOver(B, y, th) + 0.008, r = t > 0.7 ? Math.max(q, lerp(q, Math.hypot(F[0], F[2]), (t - 0.7) / 0.3)) : q; W.push([Math.sin(th) * r, y, Math.cos(th) * r]); } W.push(F);
      strap(M, W, o.webw * m, o.web);
      const p = W[2], d = [Math.sin(lerp(a0, a1, 1 / 6)), 0, Math.cos(lerp(a0, a1, 1 / 6))]; strap(M, [mid3(W[1], p, 0.35), mid3(W[1], p, 1.0)].map((q) => [q[0] + d[0] * 0.006, q[1], q[2] + d[2] * 0.006]), o.webw * 1.5 * m, 0x15161a);
    }
    M.cloth = was;
  }
  /* A PACK ON HIS BACK: the model of it (city/carryitems.js backpack), its flat side on the cloth, leant as his back is,
     its top at the height of his shoulders, on its two straps. */
  function packOn(M, B, o) {
    const S = B.S, m = B.m, T = shelf(Object.assign({ kind: "backpack", bare: 1, lod: 0.5 }, o)); if (!T) return; const C = clothOf(B), H = T.hold.box[1] * m, y0 = S.shoulderY + 0.030 * m - H, inner = 0.086 * m, wide = 0.10 * m;
    const back = (y) => Math.min(...[-1, 0, 1].map((k) => (C.ok ? C.back(k * wide, Math.min(y, S.shoulderY - 0.02)) : -B.reach(y, Math.PI)))), at = [0.12, 0.30, 0.48, 0.66, 0.82].map((t) => [y0 + H * t, back(y0 + H * t)]);
    const lo = Math.min(at[0][1], at[1][1]), hi = Math.min(at[3][1], at[4][1]), lean = Math.max(-0.05, Math.min(0.16, (hi - lo) / (H * 0.53))); let z = 9; for (const [y, b] of at) z = Math.min(z, b - lean * (y - y0));
    const c = Math.cos(Math.atan(lean)), s = Math.sin(Math.atan(lean)), ax = [0, s, -c], ay = [0, c, s], az = [1, 0, 0], org = [0, y0, z - 0.004 - inner], put = (x, y, w) => [az[0] * w * m, org[1] + (ax[1] * x + ay[1] * y) * m, org[2] + (ax[2] * x + ay[2] * y) * m];
    M.thing(T, org, ax, ay, az, m); const h = H / m;
    packStraps(M, B, { hex: o.padHex, web: o.webHex, hw: 0.029, webw: 0.011, pad: 0.012, at: 0.52, top: (e) => put(-0.066, h * 0.90, e * 0.060), foot: (e) => put(-0.050, 0.055, e * 0.128) });
  }
  // a bag of the shelf's on the hip at th, plumb, its flat side to him, on a strap over the other shoulder
  function hipBag(M, B, th, o, hw, strapHex) {
    const S = B.S, m = B.m, T = shelf(Object.assign({ lod: 0.5 }, o)); if (!T) return; const K = T.hold, H = K.box[1] * m, D = K.box[0] * m, L = K.box[2] * m, n = [Math.sin(th), 0, Math.cos(th)], t = [-Math.cos(th), 0, Math.sin(th)], y0 = S.pTop + (o.y != null ? o.y : 0.035) * m - H; let r = 0;
    for (const y of [y0 + H * 0.1, y0 + H * 0.5, y0 + H * 0.9]) for (const k of [-0.36, 0, 0.36]) { let a = th; for (let i = 0; i < 3; i++) { const R = reachOver(B, y, a); a = th + Math.asin(Math.max(-0.9, Math.min(0.9, k * L / R))); } r = Math.max(r, reachOver(B, y, a) * Math.cos(a - th)); }
    const c = [n[0] * (r + 0.006 + D / 2), y0, n[2] * (r + 0.006 + D / 2)], e = (k) => [c[0] + t[0] * k * K.ring[1] * m, y0 + (K.ring[0] + 0.010) * m, c[2] + t[2] * k * K.ring[1] * m];
    M.thing(T, c, n, [0, 1, 0], t, m); const f = e(1)[2] > e(-1)[2] ? 1 : -1;
    overShoulder(M, B, Math.sign(Math.sin(th)), [e(f), e(-f), B.out(S.pTop - 0.03 * m, th, 0.024)], hw * m, strapHex);
  }
  // an apron from the waist: a panel in front, its strings tied behind
  // (on: what is on the cloth there, k across 0..20, y 0 at the bib .. 1 at the hem: a colour, or nothing)
  function apron(M, B, hex, len, bib, on, over) {
    const was = M.cloth; M.cloth = true;
    const S = B.S, m = B.m, N = 20, R = 7, rows = [], at = (k, y) => (on && on(k, y)) || hex, yT = S.pTop + 0.02 * m, yB = S.hipY * (1 - len), half = 1.25;
    // the bib: over the breast, and hanging from it (it ended under it, and its two straps went in there)
    const yB0 = S.shoulderY - 0.080 * m, F = (x, y) => (B.ch.torsoFrontZ ? B.ch.torsoFrontZ(x, y) : B.reach(y, 0)) + 0.022, hung = [];
    if (bib) for (let r = 0; r < 6; r++) { const t = r / 6, y = lerp(yB0, yT, t), row = []; for (let k = 0; k <= N; k++) { const u = k / N * 2 - 1, p = B.out(y, u * lerp(0.62, half, t * t), 0.020); let z = Math.abs(p[0]) < 0.8 * S.AX ? Math.max(p[2], F(p[0], y)) : p[2]; if (r) z = Math.max(z, hung[k] - 0.010 * m); hung[k] = z; row.push([p[0], y, z, dim(at(k, t * 0.4), 0.96 - 0.05 * Math.abs(u)), 0.05, 0]); } rows.push(row); }
    for (let r = 0; r <= R; r++) { const t = r / R, y = lerp(yT, yB, t), row = []; for (let k = 0; k <= N; k++) { const u = k / N * 2 - 1, th = u * half, yy = Math.max(y, S.hipY - 0.05), q = B.reach(yy, th) * (1 + (over || 0) * Math.pow(cl01((S.hipY + 0.05 - y) / (S.hipY * 0.5)), 1.15) * (0.30 + 0.70 * Math.cos(th) * Math.cos(th))) + (over ? 0.062 : 0.026) + (over ? 0.016 : 0.05) * t * (1 - 0.4 * u * u) + 0.012 * t * Math.sin(k * 1.33); row.push([Math.sin(th) * q, y, Math.cos(th) * q, dim(at(k, 0.4 + 0.6 * t), 0.98 - 0.10 * t - (k === 0 || k === N ? 0.12 : 0)), 0.05, 0.15 * t]); } rows.push(row); }
    M.sheet(rows, false);
    const s = []; for (let k = 0; k <= 16; k++) s.push(B.out(yT - 0.006 * m, lerp(half - 0.05, TAU - half + 0.05, k / 16), 0.020)); strap(M, s, 0.010 * m, dim(hex, 0.86));
    const b = B.out(yT, Math.PI, 0.032); for (const g of [-1, 1]) { M.cord([b, [b[0] + g * 0.045 * m, b[1] + 0.018 * m, b[2] - 0.018 * m], [b[0] + g * 0.060 * m, b[1] - 0.008 * m, b[2] - 0.012 * m], b], 0.0065 * m, dim(hex, 0.9), 4); M.cord([b, [b[0] + g * 0.02 * m, b[1] - 0.07 * m, b[2] - 0.01 * m], [b[0] + g * 0.032 * m, b[1] - 0.15 * m, b[2] - 0.004 * m]], 0.006 * m, dim(hex, 0.84), 4); }
    if (bib) for (const g of [-1, 1]) { const c = rows[0][0], x0 = g * Math.abs(c[0]) * 0.94, x = g * 0.40 * S.AX, y1 = S.shoulderY - 0.02 * m; strap(M, [[x0, yB0 - 0.014 * m, c[2] + 0.006], [lerp(x0, x, 0.6), lerp(yB0, y1, 0.55), F(lerp(x0, x, 0.6), lerp(yB0, y1, 0.55)) + 0.004], [x, y1, F(x, y1)], [x * 0.80, S.shoulderY + 0.070 * m, 0.02], [x * 0.75, S.shoulderY + 0.050 * m, -0.10]], 0.011 * m, dim(hex, 0.88)); }
    M.cloth = was;
  }
  // (a belt lies on the waistband. Measured off everything he has on, a seat and a tail bone with it, it stood two fingers off him like a hoop)
  const waistR = (B, y, th) => { const S = B.S, P = S.pel(Math.max(S.pBot, Math.min(y, S.pTop))), Q = S.at(Math.max(y, S.pTop + 0.004)), a = Math.max(P.a, Q.a), z = Math.cos(th) >= 0 ? Math.max(P.zf, Q.zf) : Math.max(P.zb, Q.zb) + (S.gluteBack ? S.gluteBack(y) * 0.9 : 0), n = P.n; return Math.pow(Math.pow(Math.abs(Math.sin(th)) / a, n) + Math.pow(Math.abs(Math.cos(th)) / z, n), -1 / n) + (B.sk || 0); };      // (sk: she wears a skirt, and the belt goes round that)
  function beltOf(M, B, hex, hw) { const rows = [], m = B.m, y0 = B.S.pTop - 0.012 * m; for (const [y, o, k] of [[1, 0.001, 0.6], [0.86, 0.0125, 1], [-0.86, 0.0125, 1], [-1, 0.001, 0.6]]) { const row = []; for (let k2 = 0; k2 < 32; k2++) { const th = k2 / 32 * TAU, Y = y0 + y * hw * m + 0.007 * m * (1 - Math.cos(th)), r = waistR(B, Y, th) + o; row.push([Math.sin(th) * r, Y, Math.cos(th) * r, dim(hex, k), 0, 0]); } rows.push(row); } M.sheet(rows, true); }
  // an oval plate on the front of the belt: a x b half breadths, a rope round it, a ribbon above and below, a star in the middle, stones beside it
  function plateBuckle(M, B, a, b, hex, rope, star, stone) {
    const m = B.m, S = B.S, y0 = S.pTop - 0.012 * m, z0 = waistR(B, y0, 0) + 0.020, N = 28, zAt = (x, y) => z0 + 0.007 * m * (1 - (x * x) / (a * a) * 0.7 - (y * y) / (b * b) * 0.4) - x * x * 1.1 * m, P = (x, y, d, h) => [x * m, y0 + y * m, zAt(x, y) + d, h, 0, 0], rows = [];
    for (const [k, h] of [[1, 0.55], [0.97, 0.9], [0.80, 0.86], [0.78, 1.12], [0.45, 1.0], [0, 1.08]]) rows.push(Array.from({ length: N }, (_, i) => { const g = i / N * TAU; return P(Math.cos(g) * a * k, Math.sin(g) * b * k, k === 1 ? -0.012 : k > 0.79 ? 0.001 : 0, dim(hex, h * (k > 0.5 && k < 0.9 ? 0.90 + 0.14 * (i & 1) : 1))); }));
    M.sheet(rows.reverse(), true);
    const ring = Array.from({ length: 44 }, (_, i) => { const g = i / 44 * TAU; return P(Math.cos(g) * a * 0.93, Math.sin(g) * b * 0.93, 0.003, 0).slice(0, 3); }); M.cord(ring, 0.0032 * m, (i, k) => dim(rope, (i + k) & 1 ? 0.62 : 1.18), 5, true);
    const sr = b * 0.46, st = Array.from({ length: 11 }, (_, i) => { const g = i / 10 * TAU + Math.PI / 2, r = i & 1 ? sr * 0.42 : sr; return P(Math.cos(g) * r, Math.sin(g) * r, 0.003, dim(star, i & 1 ? 0.8 : 1.1)); }); M.sheet([st.map(() => P(0, 0, 0.008, dim(star, 1.25))), st], false);
    for (const s of [-1, 1]) { bar(M, P(-a * 0.42, s * b * 0.64, 0.003, 0).slice(0, 3), P(a * 0.42, s * b * 0.64, 0.003, 0).slice(0, 3), 0.0060 * m, 0.0020 * m, dim(rope, 0.95)); if (stone != null) { const c = P(s * a * 0.62, 0, 0.007, 0); M.sheet([Array.from({ length: 9 }, () => [c[0], c[1], c[2] + 0.004, dim(stone, 1.8), 0, 0]), Array.from({ length: 9 }, (_, i) => { const g = i / 8 * TAU; return [c[0] + Math.cos(g) * 0.0058 * m, c[1] + Math.sin(g) * 0.0058 * m, c[2] - 0.004, stone, 0, 0]; })], false); } }
  }
  const onBelt = (B, th, dy, off) => B.out(B.S.pTop - 0.012 * B.m + dy * B.m, th, off);
  // round the neck and down the front: a stethoscope, a pass on a ribbon
  // (behind it lies on the shirt, under the collar; it went over the top of it)
  function necklace(M, B, r, hex, x0, y1) {
    /* A cord hangs in two straight lines from the sides of the neck to what is on it, on the
       shirt: under the collar, under a jacket's lapels, and into the open where the jacket is. */
    const S = B.S, m = B.m, C = clothOf(B), a = [], up = r * m * 0.7 + 0.0035, L = C.over && C.spec && C.spec.lapel, yE = Math.max(y1 * m + S.base, L ? C.spec.box.y + C.spec.box.h / 2 - (L.yb - 0.16) * C.spec.box.h : -9);
    const A = C.ok ? C.at(0.98, 0.006 * m, up) : [x0 * m, S.yN, S.nZc], E = [x0 * 0.12 * m, yE], N = 14, leg = (s) => { const q = []; for (let i = 0; i <= N; i++) { const t = i / N, x = lerp(A[0], E[0], t), y = lerp(A[1], E[1], t); q.push([s * x, y, (C.ok ? C.face(s * x, y) : B.reach(y, 0)) + up]); } for (let k = 0; k < 6; k++) for (let i = 1; i < N; i++) q[i][2] = Math.max(q[i][2], (q[i - 1][2] + q[i + 1][2]) / 2); return q; };
    a.push(...leg(-1).reverse()); if (C.ok) for (let i = 1; i < 9; i++) a.push(C.at(-0.98 - (TAU - 1.96) * i / 9, 0.007 * m, up - 1.1 * r * m * sm01(Math.min(i, 9 - i) / 2)));      // (behind it is sunk to half in the neck: a collar lies over it)
    a.push(...leg(1)); M.cord(a, r * m, hex, 5); return [a[0], a[a.length - 1]];
  }

  /* ---- THE KINDS ---------------------------------------------------------------
     plastic: drawn on the shiny material. bent: how far whoever wears it stoops
     (rad; his record in city/outfits.js reads it back, see STOOP below). */
  const KINDS = {
    // the winter coat, a dead man's: to the shins, done up on the two buttons it has left
    wintercoat: { bent: 0.30, build(M, B) {
      const m = B.m, S = B.S;
      skirts(M, B, { hex: 0x3b352d, len: 0.66, flare: 0.13, gap: 0.34, shut: 0.02, off: 0.8, torn: 1, seed: 11, patches: [[6, 3, 4, 2, 0x5b4a30], [23, 2, 3, 2, 0x3c4650]] });
      button(M, B, 0.022 * m, S.pTop + 0.085 * m, 0.036 * m, 0x15120f, 0.014); button(M, B, 0.020 * m, S.pTop + 0.185 * m, 0.032 * m, 0x15120f, 0.014);
      scarf(M, B, { hex: 0x5c3a2c, len: 0.22 });
    } },
    // the parka: open, to the thigh, the lining out; a bed on his back
    parka: { bent: 0.22, build(M, B) {
      skirts(M, B, { hex: 0x4a4a36, len: 0.30, flare: 0.10, gap: 0.62, shut: 0.34, torn: 0.8, seed: 29, patches: [[4, 2, 4, 3, 0x6a5c40]] });
      bedroll(M, B, { hex: 0x4d5a5e, in: 0x8f8a72, off: 0.055 });
    } },
    // a bed on his back
    bedroll: { build(M, B) { bedroll(M, B, { hex: 0x6a5a44, in: 0x9a8f78, off: 0.030 }); } },
    // a blanket round the shoulders, held shut with a knot
    blanket: { bent: 0.36, build(M, B) {
      shawl(M, B, { hex: 0x6d675b, band: 0x5a2f2a, back: 0.78, side: 0.34, front: 0.44, open: 0.16, pinned: 0.62, torn: 1.2, seed: 5 });
    } },
    // three coats too small for each other, and everything he owns in a sack
    sack: { bent: 0.34, build(M, B) {
      skirts(M, B, { hex: 0x33363c, len: 0.20, flare: 0.08, gap: 0.70, shut: 0.40, torn: 1.1, seed: 41, patches: [[20, 1, 4, 3, 0x4e3a2a]] });
      scarf(M, B, { hex: 0x4c5148, len: 0.30 });
      sack(M, B, { hex: 0x15161a, seed: 3 });
    } },
    // an army greatcoat of some old war, a head too long: it drags, its collar is up
    greatcoat: { bent: 0.26, build(M, B) {
      const m = B.m, S = B.S, H = 0x474a3c;
      coat(M, B, { hex: H, off: 0.026, gap: [0.20, 0.30], skirt: { len: 0.965, flare: 0.17, off: 1, gap: 0.62, shut: 0.30, torn: 1.3, seed: 83, dirt: 1.25, up: 0.055, cols: 34, patches: [[24, 2, 4, 2, 0x5d5340]] }, collar: { up: 0.105, lift: 1, gap: 0.42, torn: 1, off: 0.012 }, lapels: { w: 0.105, to: 0.30 } });
      for (const [x, y] of [[0.105, 0.20], [-0.105, 0.28], [0.108, 0.36]]) button(M, B, x * m, S.shoulderY - y * m, 0.044 * m, 0x8d7434, 0.014);
    } },
    // two coats, the short one over the long one, both in ribbons
    twocoats: { bent: 0.24, build(M, B) {
      const m = B.m, S = B.S;
      skirts(M, B, { hex: 0x5a4632, up: -0.02, len: 0.74, flare: 0.13, gap: 0.55, shut: 0.24, torn: 2.0, seed: 101, dirt: 1.1, cols: 32, off: 0.8, patches: [[5, 3, 3, 2, 0x37424a]] });
      coat(M, B, { hex: 0x23262b, off: 0.030, gap: [0.26, 0.34], skirt: { len: 0.30, flare: 0.13, off: 1.05, gap: 0.62, shut: 0.36, torn: 2.2, seed: 57, dirt: 0.8, cols: 30 }, collar: { up: 0.030, down: 0.075, torn: 1, off: 0.010 }, lapels: { w: 0.095, to: 0.33 } });
      carriers(M, B, [[-1.75, 0xc9c4b4, 1.15], [-2.25, 0x7b8f7a, 0.9]], S.pTop + 0.07 * m);
    } },
    // a builder's blue sheet with a hole for the head
    tarp: { bent: 0.22, plastic: true, build(M, B) { shawl(M, B, { hex: 0x2c5f94, back: 0.98, side: 0.50, front: 0.80, open: 0.02, torn: 1.0, seed: 23, dirt: 0.75, rows: 8 }); } },
    // the sleeping bag itself, round him as he got up in it, trailing behind
    sleepbag: { bent: 0.38, build(M, B) {
      shawl(M, B, { hex: 0x7a4326, band: 0x5f331d, back: 1.30, side: 0.44, front: 0.52, open: 0.20, pinned: 0.50, torn: 0.7, seed: 37, dirt: 1.15, rows: 11, cols: 40 });
      stuffing(M, B, [[2.5, 0.26, 0.030], [-2.2, 0.40, 0.024]]);
    } },
    // a padded waistcoat with its insides coming out, over a coat's rag of a tail
    gutted: { bent: 0.20, build(M, B) {
      vest(M, B, { hex: 0x5a3f36, rolls: 6, off: 0.026, pad: 0.030, down: 0.045, gap: [0.20, 0.42], zip: 0x2a2420, collar: true, cols: 26 });
      skirts(M, B, { hex: 0x3a3d38, len: 0.34, flare: 0.10, gap: 0.70, shut: 0.44, torn: 2.0, seed: 47, dirt: 1.2, cols: 28 });
      stuffing(M, B, [[0.62, 0.20, 0.030], [-0.85, 0.34, 0.034], [2.7, 0.16, 0.036], [-2.4, 0.33, 0.028]]);
      carriers(M, B, [[1.75, 0xd8d2c2, 1.1]], B.S.pTop + 0.03 * B.m);
    } },
    // a good suit, once. He still does up the one button
    oldsuit: { bent: 0.16, build(M, B) {
      const m = B.m, S = B.S, H = 0x3c3f49;
      collar(M, B, { hex: 0xb5ab92, up: 0.030, down: 0.030, pt: 0.034, gap: 0.16, slant: 0.30, over: false, flat: 1, band: 1 });
      coat(M, B, { hex: H, off: 0.020, gap: [0.24, 0.10], skirt: { len: 0.19, torn: 0.9, dirt: 1.2, seed: 71, gap: 0.40, shut: 0.12 }, collar: { up: 0.030, down: 0.060, torn: 0.6 }, lapels: { w: 0.085, to: 0.33, x1: 0.012, notch: 0.5 } });
      button(M, B, 0.010 * m, S.shoulderY - 0.345 * m, 0.034 * m, 0x14120f, 0.013);
      const t = []; for (let i = 0; i <= 6; i++) { const y = S.shoulderY - (0.06 + 0.055 * i) * m, x = 0.022 * m * Math.sin(i * 0.7); t.push([[-1, 1].map((s) => [x + s * lerp(0.014, 0.032, i / 6) * m, y, chest(B, x, y) + 0.030, dim(0x6a2430, s < 0 ? 0.8 : 1), 0, 0])][0]); } M.sheet(t, false);      // (his tie, undone)
      bar(M, [-0.055 * m, S.shoulderY - 0.13 * m, chest(B, -0.1 * m, S.shoulderY - 0.13 * m) + 0.030 * m], [-0.125 * m, S.shoulderY - 0.13 * m, chest(B, -0.12 * m, S.shoulderY - 0.13 * m) + 0.028 * m], 0.020 * m, 0.006 * m, 0x16171b);
    } },
    // three skirts, one over another, a shawl, and her bags on both arms
    skirtsthree: { bent: 0.30, build(M, B) {
      const m = B.m, S = B.S;
      skirts(M, B, { hex: 0x4a3a52, len: 0.93, flare: 0.20, gap: -0.03, shut: -0.03, torn: 1.4, seed: 91, dirt: 1.3, cols: 34, off: 0.7 });
      skirts(M, B, { hex: 0x5d5a3c, len: 0.68, flare: 0.22, gap: -0.03, shut: -0.03, torn: 1.8, seed: 93, dirt: 0.9, cols: 32, off: 1.0, patches: [[9, 2, 4, 2, 0x7a3b33]] });
      skirts(M, B, { hex: 0x6d3a34, len: 0.42, flare: 0.22, gap: -0.03, shut: -0.03, torn: 1.6, seed: 95, dirt: 0.7, cols: 30, off: 1.35 });
      shawl(M, B, { hex: 0x59564e, back: 0.42, side: 0.20, front: 0.30, open: 0.10, pinned: 0.35, torn: 1.6, seed: 13, dirt: 0.8, rows: 5, cols: 32 });
      carriers(M, B, [[1.85, 0xb9b4a6, 1.2], [-1.85, 0x8a5f34, 1.0]], S.pTop + 0.05 * m);
    } },
    // a quilted dressing gown that was pink, over everything else
    housecoat: { bent: 0.24, build(M, B) {
      const m = B.m, S = B.S, H = 0x8f6a6c;
      coat(M, B, { hex: H, off: 0.028, gap: [0.24, 0.18], skirt: { len: 0.80, flare: 0.13, off: 0.9, gap: 0.36, shut: 0.12, torn: 1.5, seed: 65, dirt: 1.3, cols: 34, patches: [[6, 3, 3, 2, 0x4a5a5f]] }, collar: { up: 0.028, down: 0.080, off: 0.008, torn: 0.6 }, lapels: { w: 0.070, to: 0.34, notch: 1 } });
      for (const y of [0.10, 0.21]) button(M, B, 0.030 * m, S.pTop + y * m, 0.046 * m, 0xd8cdb8, 0.015); carriers(M, B, [[2.0, 0x5f7f9a, 1.1]], S.pTop + 0.05 * m);
      scarf(M, B, { hex: 0x4a4d3c, len: 0.18, on: 1 });
    } },
    // ---- what every shirt, jumper and jacket has of its own ----
    shirtcollar: { tint: true, build(M, B) { return shirtCollar(M, B, 0xffffff); } },
    // a round neck, knitted double
    crewneck: { tint: true, build(M, B) { const m = B.m, C = clothOf(B), R = [[], [], [], [], []], was = M.cloth; if (!C.ok) return; M.cloth = false; for (let i = 0; i < 26; i++) { const th = i / 26 * TAU, k = i & 1 ? 0.95 : 1, put = (r, p, q) => R[r].push([p[0], p[1], p[2], dim(0xffffff, q * k), 0, 0]); put(0, C.neck(th, -0.010 * m, 0.001), 0.55); put(1, C.neck(th, 0.001 * m, 0.003), 0.85); put(2, C.at(th, 0.003 * m, 0.0045), 0.98); put(3, C.at(th, 0.019 * m, 0.0040), 0.94); put(4, C.at(th, 0.021 * m, -0.001), 0.70); } M.sheet(R, true); M.cloth = was; } },
    // it stands, and closes, close to the neck: a tunic's, a porter's
    standcollar: { tint: true, build(M, B) { standCollar(M, B, 0xffffff, 0.030, 0.06, true); } },
    // a shirt's inside a jacket: a finger of white, and its two points
    dresscollar: { tint: true, build(M, B) { return collarSteps(M, B, { hex: 0xffffff, up: 0.036, down: 0.014, tip: [0.036, 0.052], gap: 0.03, over: false, flat: 1, band: 1 }); } },
    tie: { tint: true, build(M, B) { const C = clothOf(B), S = B.S, L = C.spec && C.spec.lapel, b = C.spec && C.spec.box; tie(M, B, 0xffffff, L ? b.y + b.h / 2 - (L.yb - 0.02) * b.h : S.pTop + 0.055 * B.m, L ? 0.030 : 0.036); } },
    // on the left lapel: the flag, or a small disc
    // the two straps of a summer dress, or a vest's: from its front edge over the shoulder to its back
    dressstraps: { tint: 1, build(M, B) { shoulderStraps(M, B, 0.56, 0.0065, 0.020, -0.065); } },
    veststraps: { tint: 1, build(M, B) { shoulderStraps(M, B, 0.475, 0.0255, 0.035, 0.020); } },
    flagpin: { build(M, B) { const m = B.m, C = clothOf(B), x = 0.070 * m, y = B.S.shoulderY - 0.052 * m; if (!C.ok) return; const z = (a, b) => C.front(a, b, true) + 0.024; for (let k = 0; k < 5; k++) { const b = y - k * 0.0024 * m, h = k & 1 ? 0xf0eee6 : 0xb3212f, q = (a, c) => [x + a * m, c, z(x + a * m, c), h, 0, 0]; M.sheet([[q(-0.009, b), q(0.009, b)], [q(-0.009, b - 0.0024 * m), q(0.009, b - 0.0024 * m)]], false); } const q = (a, c) => [x + a * m, c, z(x + a * m, c) + 0.002, 0x2a3d7a, 0, 0]; M.sheet([[q(-0.009, y), q(-0.001, y)], [q(-0.009, y - 0.0065 * m), q(-0.001, y - 0.0065 * m)]], false); } },
    lapelpin: { tint: true, build(M, B) { const m = B.m, C = clothOf(B), x = 0.070 * m, y = B.S.shoulderY - 0.058 * m; if (!C.ok) return; const z = C.front(x, y, true) + 0.023, o = [], c = []; for (let k = 0; k < 9; k++) { const g = k / 9 * TAU; o.push([x + Math.sin(g) * 0.0055 * m, y + Math.cos(g) * 0.0055 * m, z, 0xb0b0b0, 0, 0]); c.push([x, y, z + 0.004, 0xffffff, 0, 0]); } M.sheet([c, o], true); } },
    // (into a waistcoat, at its V)
    tieshort: { tint: true, build(M, B) { tie(M, B, 0xffffff, B.S.shoulderY - 0.150 * B.m, 0.022); } },
    bow: { tint: true, build(M, B) { bow(M, B, 0xffffff); } },
    // ---- the street's own things ----
    // a jersey, a long tee: to the thigh, wide
    longhem: { tint: true, build(M, B) { skirts(M, B, { hex: 0xffffff, len: 0.205, up: 0.05, flare: -0.005, off: 0.66, wave: 0.40, gap: -0.05, shut: -0.05, torn: 0, seed: 15, dirt: 0, cols: 26 }); } },
    // what shows over trousers worn that low
    boxers: { tint: true, build(M, B) { const S = B.S, m = B.m; for (const [y0, y1, o, k, hex] of [[-0.035, 0.030, 0.012, 1, 0xffffff], [0.024, 0.046, 0.017, 1, 0x1c1c20]]) { const rows = [[], []]; for (let i = 0; i < 28; i++) { const th = i / 28 * TAU; [y0, y1].forEach((y, r) => { const p = B.out(S.pTop + y * m, th, o * m); rows[r].push([p[0], p[1], p[2], dim(hex, k * (i & 1 && hex === 0xffffff ? 0.82 : 1)), 0, 0]); }); } M.sheet(rows, true); } } },
    // gold, as thick as a thumb, and what hangs from it
    chain: { build(M, B) { const m = B.m, e = necklace(M, B, 0.0060, 0xd9a93a, 0.055, 0.34), y = (e[0][1] + e[1][1]) / 2, z = Math.max(e[0][2], e[1][2]) + 0.008 * m, c = [0, y - 0.020 * m, z]; M.cord([e[0], c, e[1]], 0.0060 * m, 0xe2b84c, 5); for (const [r, d, h] of [[0.030, 0, 0xc9952c], [0.024, 0.004, 0xf0cc6a], [0.011, 0.008, 0xb07f22]]) { const o = [], q = [], u = []; for (let g = 0; g < 14; g++) { const w = g / 14 * TAU, X = Math.sin(w) * r * m, Y = c[1] - 0.030 * m + Math.cos(w) * r * m; u.push([X, Y, c[2] - 0.006 * m, dim(h, 0.6), 0, 0]); o.push([X, Y, c[2] + d * m, dim(h, 0.9), 0, 0]); q.push([0, c[1] - 0.030 * m, c[2] + (d + 0.002) * m, h, 0, 0]); } M.sheet([q, o, u], true); } } },
    chains: { build(M, B) { KINDS.chain.build(M, B); necklace(M, B, 0.0045, 0xe6c05a, 0.045, 0.42); } },
    // a square of cloth round the neck, its corner in front
    neckrag: { tint: true, build(M, B) { const S = B.S, m = B.m, rows = []; for (let r = 0; r <= 4; r++) { const t = r / 4, row = []; for (let i = 0; i <= 14; i++) { const u = i / 14 * 2 - 1, th = u * 1.5 * (1 - 0.62 * t * t), c = Math.cos(th), y = S.yN + (0.020 - 0.030 * c - 0.155 * t * (1 - 0.7 * Math.abs(u))) * m, k = t < 0.3 ? 0 : 1; row.push([Math.sin(th) * (S.nRx + 0.034 * m) * (1 + 0.15 * t), y, Math.max(S.nZc + c * (S.nRz + 0.040 * m), k ? chest(B, Math.sin(th) * S.nRx, Math.min(y, S.shoulderY)) + 0.024 : -9), dim(0xffffff, 0.80 + 0.24 * ((i * 3 + r * 5) % 4 === 0 ? 1 : 0.5)), 0.4, 0]); } rows.push(row); } M.sheet(rows, false); const b = []; for (let i = 0; i <= 8; i++) { const th = lerp(1.3, TAU - 1.3, i / 8); b.push([Math.sin(th) * (S.nRx + 0.034 * m), S.yN + 0.006 * m, S.nZc + Math.cos(th) * (S.nRz + 0.036 * m)]); } M.cord(b, 0.013 * m, 0xffffff, 5); } },
    // wool, twice round and an end hanging
    muffler: { tint: true, build(M, B) { const was = GRIME_K; GRIME_K = 0; scarf(M, B, { hex: 0xffffff, len: 0.30 }); GRIME_K = was; } },
    // the hood of a parka, thrown back, fur round its edge; and the coat to the thigh
furhood: { tint: true, build(M, B) {
      const m = B.m, C = clothOf(B), N = 26, was = M.cloth; skirts(M, B, { shell: 1, openX: 0.13, hex: 0xffffff, len: 0.30, flare: 0.05, off: 0.95, gap: 0.30, shut: 0.16, torn: 0, seed: 3, dirt: 0, cols: 26 }); if (!C.ok) return; M.cloth = false;
      // the hood lies thrown back: from the neck over the collar on to the shoulders and the back, thick with its lining, and the fur is its edge
      const R = [[], [], [], [], []], fur = [];
      for (let i = 0; i <= N; i++) { const th = lerp(0.34, TAU - 0.34, i / N), b = Math.max(0, -Math.cos(th)), w = lerp(0.052, 0.150, Math.pow(b, 1.4)) * m, fat = lerp(0.014, 0.050, b), put = (r, p, k) => R[r].push([p[0], p[1], p[2], dim(0xffffff, k), 0.2, 0]); put(0, C.neck(th, -0.004 * m, 0.012), 0.5); put(1, C.neck(th, 0.030 * m, 0.016), 0.9); put(2, C.at(th, w * 0.40, fat, true), 1); put(3, C.at(th, w * 0.85, fat * 0.8, true), 0.96); put(4, C.at(th, w, 0.002, true), 0.6); fur.push(C.neck(th, 0.030 * m, 0.024)); }
      M.sheet(R, false); M.cord(fur, (i) => 0.017 * m * (0.8 + 0.4 * hash(i, 9)) * (i === 0 || i === N ? 0.6 : 1), (i, k) => dim(0x6a6a60, 0.8 + 0.5 * hash(i * 5 + k, 3)), 6, false); M.cloth = was;
    } },
    // a judge's robe: black, wide, to the ankle, pleated from the yoke
    robe: { tint: true, build(M, B) { const m = B.m; vest(M, B, { hex: 0xffffff, off: 0.030, down: -0.02, gap: [0.0, 0.0], cols: 24, rows: 8, zip: 0xffffff }); skirts(M, B, { hex: 0xffffff, len: 0.88, up: 0.055, flare: 0.17, off: 0.85, wave: 1.7, gap: 0.004, shut: 0.004, torn: 0, seed: 5, dirt: 0, cols: 40 }); standCollar(M, B, 0xffffff, 0.022, 0.0, false, 0.040); } },
    // the two white tabs at a judge's throat
jabot: { tint: true, build(M, B) { const m = B.m, C = clothOf(B); if (!C.ok) return; const c = C.at(0, 0, 0.004); for (const s of [-1, 1]) { const x = s * 0.018 * m, y = c[1] - 0.085 * m; bar(M, [x * 0.55, c[1] - 0.002 * m, C.neck(0, 0, 0.052)[2]], [x, y, C.face(x, y) + 0.060], 0.027 * m, 0.004 * m, 0xffffff); } } },
    // fur, to the elbow, over a dress
    furshrug: { tint: true, build(M, B) { const was = GRIME_K; GRIME_K = 0; const rows = shawl(M, B, { hex: 0xffffff, back: 0.27, side: 0.20, front: 0.17, open: 0.36, pinned: 0.35, torn: 0, seed: 4, dirt: 0, rows: 4, cols: 30 }); GRIME_K = was; for (const r of [2, 4, 6, 8]) if (rows[r]) M.cord(rows[r].map((q) => [q[0], q[1], q[2]]), (i) => 0.024 * B.m * (0.7 + 0.6 * hash(i, r)), (i, k) => dim(0xffffff, 0.72 + 0.4 * hash(i * 5 + k, r)), 5); } },
    // (behind her arm, on her lap when she sits: before the hip it lay where the arm hangs, and her fingers came out of the skirt under it)
    handbag: { tint: true, build(M, B) { hipBag(M, B, B.seated ? 0.45 : 2.50, { kind: "handbag", sling: 1, hex: 0xffffff, y: 0.045 }, 0.0085, 0x9a9a9a); }, load: { id: "hb", kg: 2.2, side: 1 } },
    bumbag: { tint: true, build(M, B) { const m = B.m, S = B.S; beltOf(M, B, 0x1b1c20, 0.012); for (const [w, d, k] of [[0.20, 0.050, 0.85], [0.17, 0.075, 1]]) { const a = B.out(S.pTop + 0.012 * m, 0.25, 0.03), b = B.out(S.pTop - 0.085 * m, 0.25, 0.03); bar(M, a, b, w * m, d * m, dim(0xffffff, k)); } } },
    pack: { tint: true, build(M, B) { packOn(M, B, { hex: 0xffffff, trim: 0x5c5c5c, padHex: 0x7d7d7d, webHex: 0x444444 }); }, load: { id: "bp", kg: 7, side: 0 } },
    // a jumper by its sleeves, over the shoulders
    knotted: { tint: true, build(M, B) { const S = B.S, m = B.m, was = GRIME_K; GRIME_K = 0; shawl(M, B, { hex: 0xffffff, back: 0.30, side: 0.08, front: 0.07, open: 0.5, pinned: 0.5, torn: 0, seed: 6, dirt: 0, rows: 4, cols: 26 }); GRIME_K = was; for (const s of [-1, 1]) { const p = []; for (let i = 0; i <= 6; i++) { const t = i / 6, y = S.shoulderY - (0.02 + 0.22 * t) * m, x = s * lerp(0.10, 0.015, Math.min(1, t * 2)) * m + s * (t > 0.5 ? (t - 0.5) * 0.09 * m : 0); p.push([x, y, chest(B, x, y) + 0.035]); } M.cord(p, 0.022 * m, 0xffffff, 6); } } },
    // a jacket's front: collar, lapels, two pocket flaps, the button it hangs from
    suitfront: { tint: true, build(M, B) { jacketFront(M, B, 0xffffff, { w: 0.076 }); } },
    // peaked, and wide: whoever wants to be looked at
    peakfront: { tint: true, build(M, B) { jacketFront(M, B, 0xffffff, { w: 0.094, peak: true }); } },
    // an overcoat's: deeper, thicker, a back one could sleep under
    coatfront: { tint: true, build(M, B) { rollCollar(M, B, { hex: 0xffffff, w: 0.100, back: 0.066, wc: 0.016, wc2: 0.070, up: 0.030, to: 0.33, x1: 0.050, hi: 0.008 }); } },
    // a work jacket's: a cord collar laid flat (its pockets are sewn on: city/clothes.js pocket)
    workfront: { tint: true, build(M, B) { return collarSteps(M, B, { hex: 0xb9b9b9, up: 0.026, down: 0.052, pt: 0.022, gap: 0.24, slant: 0.34 }); } },
    // leather through the loops, a buckle in front
    belt: { build(M, B) { const m = B.m, S = B.S; beltOf(M, B, 0x33241a, 0.019); const z = waistR(B, S.pTop - 0.012 * m, 0) + 0.016, y = S.pTop - 0.012 * m, w = 0.024 * m, h = 0.021 * m; for (const [a, b] of [[[-w, y + h, z], [w, y + h, z]], [[-w, y - h, z], [w, y - h, z]], [[-w, y - h, z], [-w, y + h, z]], [[w, y - h, z], [w, y + h, z]], [[-w, y, z + 0.003], [w * 0.7, y, z + 0.003]]]) bar(M, a, b, 0.007 * m, 0.007 * m, 0xb9a878); } },
    // ---- the crews (tint: made in white, worn in the crew's colour) ----
    gilet: { tint: true, build(M, B) { vest(M, B, { hex: 0xffffff, rolls: 8, off: 0.020, pad: 0.017, down: 0.060, gap: [0.03, 0.03], zip: 0x2a2a2a, collar: true, cloth: true }); } },
    longcoat: { tint: true, build(M, B) { skirts(M, B, { shell: 1, openX: 0.195, hex: 0xffffff, len: 0.62, flare: 0.075, off: 0.85, gap: 0.42, shut: 0.24, torn: 0, seed: 3, dirt: 0 }); } },
    // a boss's: the same coat, and a fur collar out to the shoulders
    furcoat: { tint: true, build(M, B) {
      const S = B.S, m = B.m, N = 30;
      skirts(M, B, { shell: 1, openX: 0.195, hex: 0xffffff, len: 0.62, flare: 0.09, off: 0.85, gap: 0.42, shut: 0.24, torn: 0, seed: 3, dirt: 0 });
      for (const [k, y, r] of [[1.0, 0.004, 0.044], [1.42, -0.022, 0.050]]) {
        const pts = []; for (let i = 0; i < N; i++) { const th = lerp(0.30, TAU - 0.30, i / (N - 1)), c = Math.cos(th); pts.push([Math.sin(th) * (S.nRx + 0.040 * m) * k * (c > 0 ? 1 - 0.18 * c : 1), S.yN + (y - (c > 0 ? 0.11 * c * k : 0.012)) * m, S.nZc + c * (S.nRz + 0.045 * m) * (c > 0 ? 1.0 : k)]); }
        M.cord(pts, (i) => r * m * (0.84 + 0.32 * hash(i, 13)) * (i === 0 || i === N - 1 ? 0.6 : 1), (i, q) => dim(0xffffff, 0.55 + 0.45 * hash(i * 7 + q, 17)), 8);
      }
    } },
    // a shirt worn open, its tails out
    tails: { tint: true, build(M, B) { skirts(M, B, { hex: 0xffffff, len: 0.13, up: 0.03, flare: 0, off: 0.7, wave: 0.35, gap: 0.62, shut: 0.46, torn: 0, seed: 23, dirt: 0 }); } },
    checktails: { tint: true, build(M, B) { skirts(M, B, { hex: 0xffffff, len: 0.13, up: 0.03, flare: 0, off: 0.7, wave: 0.35, gap: 0.62, shut: 0.46, torn: 0, seed: 23, dirt: 0, cols: 40, check: (k, y) => ((k >> 1) & 1 ? 0.62 : 1) * (Math.floor(y / 0.035) & 1 ? 0.66 : 1) }); } },
    // a club's leather, no sleeves, its mark on the back (a wheel under a halo: nobody's)
    cut: { build(M, B) {
      vest(M, B, { hex: 0x1d1a19, off: 0.014, down: 0.055, gap: [0.24, 0.40], zip: 0x3a3634 });
      const P = backPatch(M, B, 0.018), OR = 0xd2691e, BONE = 0xd9d0bb;
      P.ring(0, -0.055, 0.150, 0.198, OR, 0, -0.95, 0.95); P.ring(0, -0.045, 0.150, 0.192, OR, 0, Math.PI - 0.85, Math.PI + 0.85);
      P.ring(0, -0.050, 0.058, 0.080, BONE, 0.001); P.ring(0, -0.050, 0.001, 0.018, BONE, 0.001);
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; P.bar(Math.sin(a) * 0.012, -0.050 + Math.cos(a) * 0.012, Math.sin(a) * 0.062, -0.050 + Math.cos(a) * 0.062, 0.010, BONE, 0.001); }
      P.ring(0, 0.052, 0.030, 0.038, OR, 0.001);
    } },
    // a cane knife in its sheath down the back
    machete: { build(M, B) {
      const S = B.S, m = B.m, zb = -B.reach(S.shoulderY - 0.15 * m, Math.PI) - 0.045, a = [-0.150 * m, S.shoulderY + 0.02 * m, zb + 0.02], b = [0.145 * m, S.pTop + 0.02 * m, zb - 0.01], h = [-0.205 * m, S.shoulderY + 0.125 * m, zb + 0.03];
      bar(M, a, b, 0.062 * m, 0.016 * m, 0x4b3220); bar(M, a, h, 0.030 * m, 0.022 * m, 0x16130f); bar(M, [-0.128 * m, S.shoulderY - 0.02 * m, zb + 0.018], [-0.160 * m, S.shoulderY + 0.035 * m, zb + 0.022], 0.070 * m, 0.020 * m, 0x8c6b34);
      overShoulder(M, B, 1, [[S.at(S.pTop + 0.1 * m).a, S.pTop + 0.07 * m, 0.02], [0.12 * m, S.pTop + 0.06 * m, zb + 0.02], [S.at(S.pTop + 0.1 * m).a + 0.02, S.pTop + 0.05 * m, 0]], 0.014 * m, 0x3a2718);
    } },
    // a plate of a belt buckle
    /* ---- A WESTERN STORE'S ---- */
    // the collar of a jacket that has a shirt's inside it
    jacketcollar: { tint: true, build(M, B) { return collarSteps(M, B, { hex: 0xffffff, up: 0.032, down: 0.052, pt: 0.034, gap: 0.42, slant: 0.20 }); } },
    // a belt stamped all over, stitched at its edges; the buckle is a kind of its own
    westbelt: { tint: true, build(M, B) { const m = B.m, y0 = B.S.pTop - 0.012 * m, N = 60, rows = []; for (const [y, o, k] of [[0.021, 0.001, 0.5], [0.019, 0.0125, 0.72], [0.0145, 0.0132, 1.25], [0.013, 0.0132, 0], [-0.013, 0.0132, 0], [-0.0145, 0.0132, 1.25], [-0.019, 0.0125, 0.72], [-0.021, 0.001, 0.5]]) { const row = []; for (let i = 0; i < N; i++) { const th = i / N * TAU, Y = y0 + y * m + 0.007 * m * (1 - Math.cos(th)), r = waistR(B, Y, th) + o; row.push([Math.sin(th) * r, Y, Math.cos(th) * r, dim(0xffffff, k || ((i & 1) === (y > 0 ? 1 : 0) ? 0.72 : 1.0)), 0, 0]); } rows.push(row); } M.sheet(rows, true); } },
    // what is won, or bought to look won: a plate as wide as a hand, a rope round it, a star
    trophybuckle: { build(M, B) { plateBuckle(M, B, 0.052, 0.038, 0xb9bdc3, 0xc79a3c, 0xc79a3c); } },
    silverbuckle: { build(M, B) { plateBuckle(M, B, 0.036, 0.026, 0xb4b8be, 0x9a9ea5, 0x6f747b); } },
    goldbuckle: { build(M, B) { plateBuckle(M, B, 0.060, 0.044, 0xc79a3c, 0xe2c06a, 0xb9bdc3, 0x9a1f2a); } },
    // a waistcoat of hide: open in a deep V, cut to two points under the belt, bound, snapped, a yoke behind
    westvest: { tint: true, build(M, B) {
      const m = B.m, S = B.S, off = 0.013, V = vest(M, B, { hex: 0xffffff, off, down: 0.012, gap: [0.52, 0.20], zip: 0x8c8c8c, cols: 40, rows: 20, point: 0.075, cloth: true });
      const edge = (s) => V.map((r) => { const q = r[s > 0 ? 0 : r.length - 1], l = Math.hypot(q[0], q[2]) || 1; return [q[0] + q[0] / l * 0.002, q[1], q[2] + q[2] / l * 0.002]; });
      for (const s of [-1, 1]) { M.cord(edge(s), 0.0035 * m, 0x7a7a7a, 4); for (const y of [0.32, 0.41]) { const x = s * 0.105 * m, Y = S.shoulderY - y * m; if (y > 0.35) flap(M, B, x, Y + 0.03 * m, 0.085, 0.028, off * m + 0.004, 0xd0d0d0); } }
      for (let i = 0; i < 4; i++) button(M, B, (0.050 + 0.007 * i) * m, S.pTop + (0.035 + 0.062 * i) * m, off * m + 0.004, 0xe9e4d8, 0.0068);
    } },
    // fringe sewn along the yoke of a buckskin jacket, before and behind
    yokefringe: { tint: true, build(M, B) {
      const m = B.m, S = B.S, C = clothOf(B), n = 46; for (const back of [0, 1]) for (let i = 0; i <= n; i++) {
        const u = i / n * 2 - 1, x = u * 0.185 * m, a = Math.abs(u); if (!back && a < 0.36) continue; const y = S.shoulderY - (back ? 0.075 + 0.095 * (1 - a) : 0.070 + 0.075 * (1 - Math.abs(a - 0.62) / 0.38)) * m, z = (Y) => (back ? C.back(x, Y) - 0.006 : C.front(x, Y, true) + 0.006), L = (0.085 + 0.03 * hash(i, 5 + back)) * m, w = 0.0042 * m, h = dim(0xffffff, 0.80 + 0.3 * hash(i, 8)), k = (hash(i, 2) - 0.5) * 0.012 * m, s = back ? -1 : 1;
        const R = [[x, y], [x + k * 0.5, y - L * 0.5], [x + k, y - L]].map(([X, Y], j) => [[X - w * s, Y, z(Y) + s * 0.004 * j, j === 2 ? dim(h, 0.85) : h, 0, 0], [X + w * s, Y, z(Y) + s * 0.004 * j, h, 0, 0]]); M.sheet(R, false); }
    } },
    // chaps, as far as they are his body's: the belt low on the hips, its lace in front, a panel down each hip (the legs: entities/chaps.js)
    chapyoke: { tint: true, build(M, B) {
      const m = B.m, S = B.S, y1 = S.pTop - 0.045 * m, R = 6, N = 16; for (const s of [-1, 1]) { const rows = []; for (let r = 0; r <= R; r++) { const t = r / R, row = []; for (let k = 0; k <= N; k++) { const u = k / N, th = s * lerp(0.10 + 0.42 * sm01((t - 0.12) / 0.75), 2.35, s > 0 ? 1 - u : u), T = Math.abs(th), low = (lerp(0.055, 0.115, sm01((T - 0.15) / 0.42)) + 0.055 * sm01((T - 1.0) / 0.5) - 0.050 * sm01((T - 1.7) / 0.5)) * m, y = y1 + 0.022 * m - (0.022 * m + low) * t, q = waistR(B, y, th) + 0.0165 + (0.010 + 0.034 * sm01(t * 1.8)) * sm01(0.3 - Math.cos(th) * 1.4) + 0.020 * sm01((T - 0.55) / 0.4) * sm01((1.5 - T) / 0.5) - (0.007 + 0.010 * sm01((0.95 - T) / 0.4)) * t;      // (in front it goes in under the leg's piece; behind it stands off, where the hip fills as he sits)
        row.push([Math.sin(th) * q, y, Math.cos(th) * q, dim(0xffffff, r === 0 || r === R || k === 0 || k === N ? 0.6 : 0.96), 0.1, 0]); } rows.push(row); } M.sheet(rows, false); }
      const b = []; for (let k = 0; k <= 12; k++) { const th = lerp(2.2, TAU - 2.2, k / 12), y = y1 + 0.004 * m; b.push([Math.sin(th) * (waistR(B, y, th) + 0.017), y, Math.cos(th) * (waistR(B, y, th) + 0.017)]); } strap(M, b, 0.013 * m, 0xb8b8b8);
      for (const d of [0.010, -0.012]) { const y = y1 + d * m, z = waistR(B, y, 0) + 0.024, w = 0.030 * m; M.cord([[-w, y + 0.006 * m, z], [0, y, z + 0.004], [w, y - 0.006 * m, z]], 0.0024 * m, 0x6a6a6a, 4); }
    } },
    buckle: { build(M, B) {
      const S = B.S, m = B.m, y = S.pTop - 0.022 * m, N = 30, rows = [[], []];
      for (let k = 0; k <= N; k++) { const th = k / N * TAU; for (const j of [0, 1]) { const p = B.out(y + (j ? -0.020 : 0.020) * m, th, 0.014); rows[j].push([p[0], p[1], p[2], k & 1 ? 0x4a2f1c : 0x553823, 0, 0]); } }
      M.sheet(rows, false);
      const z = B.reach(y, 0) + 0.026, disc = (a, b, zz, hex) => { const o = [], i = []; for (let k = 0; k <= 16; k++) { const g = k / 16 * TAU; o.push([Math.sin(g) * a * m, y + Math.cos(g) * b * m, zz - 0.004, dim(hex, 0.8), 0, 0]); i.push([0, y, zz + 0.006, hex, 0, 0]); } M.sheet([i, o], false); };
      disc(0.047, 0.033, z, 0xd8b04c); disc(0.030, 0.019, z + 0.008, 0xefe2b8);
    } },
    // ---- the trades ----
    apron: { tint: true, build(M, B) { apron(M, B, 0xffffff, 0.40, false); } },
    bibapron: { tint: true, build(M, B) { apron(M, B, 0xffffff, 0.40, true); } },
    // over a skirt: it stands off as the skirt does (city/clothes.js: a frock's, half way down, a good third wider)
    pinny: { tint: true, build(M, B) { apron(M, B, 0xffffff, 0.30, false, null, 0.52); } },
    // a butcher's: striped, and it has been a morning
    butcher: { build(M, B) { apron(M, B, 0xe9e6dc, 0.52, true, (k, y) => (hash(k * 7 + 3, Math.round(y * 9)) > 0.80 && y > 0.12 && k > 3 && k < 17 ? 0x7d1f1b : hash(k * 5, Math.round(y * 7) + 9) > 0.84 && y > 0.3 ? 0xa8564c : k % 3 === 0 ? 0x2d4668 : 0)); } },
    // a white coat to the thigh, nothing round the neck
    whitecoat: { build(M, B) { skirts(M, B, { hex: 0xf0f0ec, len: 0.40, flare: 0.05, off: 0.75, gap: 0.40, shut: 0.26, torn: 0, seed: 3, dirt: 0 }); vest(M, B, { hex: 0xf0f0ec, off: 0.018, down: 0.0, gap: [0.24, 0.30], zip: 0xe0e0da }); } },
    // hide, for whoever works metal or wood: oil on it, a rule and a punch in the pocket
    leatherapron: { build(M, B) {
      const m = B.m, S = B.S; apron(M, B, 0x5a3b24, 0.34, true, (k, y) => (hash(k * 3, Math.round(y * 11)) > 0.84 ? 0x35241a : hash(k * 11, Math.round(y * 8)) > 0.88 ? 0x74502f : 0));
      const z = B.reach(S.pTop - 0.06 * m, 0) + 0.052, y = S.pTop - 0.035 * m; for (const [x, w, h, hex] of [[-0.075, 0.13, 0.085, 0x4a301d], [0.075, 0.10, 0.085, 0x4a301d]]) bar(M, [x * m, y, z], [x * m, y - h * m, z + 0.010 * m], w * m, 0.012 * m, hex);
      bar(M, [-0.105 * m, y + 0.075 * m, z - 0.004 * m], [-0.105 * m, y - 0.02 * m, z], 0.018 * m, 0.006 * m, 0xd2b45a); bar(M, [-0.060 * m, y + 0.050 * m, z - 0.004 * m], [-0.060 * m, y - 0.02 * m, z], 0.011 * m, 0.011 * m, 0x8d949c); bar(M, [0.085 * m, y + 0.045 * m, z - 0.004 * m], [0.085 * m, y - 0.02 * m, z], 0.010 * m, 0.010 * m, 0xb8402c);
    } },
    // the hem of a shirt nobody tucked in: a hand's breadth of loose cloth over the belt
    hem: { tint: true, build(M, B) { skirts(M, B, { hex: 0xffffff, len: 0.100, up: 0.045, flare: 0.0, off: 0.50, wave: 0.35, gap: -0.05, shut: -0.05, torn: 0, seed: 5, dirt: 0 }); } },
    // a cloth over the shoulder: who stands behind a bar
    barcloth: { build(M, B) {
      const S = B.S, m = B.m, x0 = 0.60 * S.AX, F = (y) => (B.ch.torsoFrontZ ? B.ch.torsoFrontZ(x0, y) : B.reach(y, 0)) + 0.022, zb = -(B.ch.torsoBackZ ? -B.ch.torsoBackZ(x0, S.shoulderY - 0.1 * m) : B.reach(S.shoulderY - 0.1 * m, Math.PI)) - 0.022, rows = [], was = M.cloth; M.cloth = false;
      const path = [[S.shoulderY - 0.21 * m, F(S.shoulderY - 0.21 * m)], [S.shoulderY - 0.12 * m, F(S.shoulderY - 0.12 * m)], [S.shoulderY - 0.02 * m, F(S.shoulderY - 0.03 * m)], [S.shoulderY + 0.066 * m, 0.02], [S.shoulderY + 0.045 * m, -0.09], [S.shoulderY - 0.05 * m, zb], [S.shoulderY - 0.16 * m, zb - 0.004]];
      path.forEach((q, i) => { const row = []; for (let k = 0; k <= 6; k++) { const u = k / 6 * 2 - 1; row.push([x0 + u * 0.062 * m, q[0] - Math.abs(u) * 0.006 * m, q[1] + 0.006 * Math.sin(k * 2.1 + i), dim(k === 1 || k === 5 ? 0x6f8fae : 0xe8e5da, 0.92 + 0.08 * hash(k, i)), 0.5, 0]); } rows.push(row); }); M.sheet(rows, false); M.cloth = was;
    } },
    // headphones round the neck, a wire into the pocket
    cans: { build(M, B) {
      const S = B.S, m = B.m, y = S.yN - 0.004 * m, pts = []; for (let i = 0; i <= 14; i++) { const th = lerp(0.62, TAU - 0.62, i / 14); pts.push([Math.sin(th) * (S.nRx + 0.050 * m), y - 0.020 * m * Math.cos(th), Math.cos(th) * (S.nRz + 0.052 * m) + S.nZc]); }
      M.cord(pts, 0.012 * m, 0x17181c, 6); for (const q of [pts[0], pts[14]]) { const l = Math.hypot(q[0], q[2]) || 1, n = [q[0] / l, -0.15, q[2] / l]; M.cord([[q[0] - n[0] * 0.014 * m, q[1], q[2] - n[2] * 0.014 * m], [q[0] + n[0] * 0.020 * m, q[1], q[2] + n[2] * 0.020 * m]], 0.040 * m, 0x2a2c32, 12); M.cord([[q[0] + n[0] * 0.019 * m, q[1], q[2] + n[2] * 0.019 * m], [q[0] + n[0] * 0.026 * m, q[1], q[2] + n[2] * 0.026 * m]], 0.026 * m, 0xd8a23a, 12); }
    } },
    // a glass on a cord: who looks at stones all day; and a camera, who looks at everything
    loupe: { build(M, B) { const e = necklace(M, B, 0.0034, 0x2a2420, 0.040, 0.20), p = e[1], q = [(e[0][0] + e[1][0]) / 2, p[1] - 0.012 * B.m, p[2] + 0.004]; M.cord([e[0], q, e[1]], 0.0034 * B.m, 0x2a2420, 4); M.cord([[q[0], q[1], q[2]], [q[0], q[1] - 0.030 * B.m, q[2] + 0.006]], 0.013 * B.m, 0x1c1d20, 10); M.cord([[q[0], q[1] - 0.030 * B.m, q[2] + 0.006], [q[0], q[1] - 0.036 * B.m, q[2] + 0.007]], 0.015 * B.m, 0xc9a13e, 10); } },
    camera: { build(M, B) { const m = B.m, e = necklace(M, B, 0.0075, 0x8a2f2a, 0.070, 0.30), y = (e[0][1] + e[1][1]) / 2, z = Math.max(e[0][2], e[1][2]) + 0.020 * m; bar(M, [0, y + 0.004 * m, z], [0, y - 0.074 * m, z + 0.004 * m], 0.135 * m, 0.050 * m, 0x1b1c1f); bar(M, [0, y + 0.018 * m, z], [0, y, z], 0.046 * m, 0.040 * m, 0x2c2e33); M.cord([[0.008 * m, y - 0.036 * m, z + 0.022 * m], [0.008 * m, y - 0.038 * m, z + 0.082 * m]], 0.031 * m, 0x24262a, 12); M.cord([[0.008 * m, y - 0.038 * m, z + 0.081 * m], [0.008 * m, y - 0.038 * m, z + 0.083 * m]], 0.024 * m, 0x4a5f86, 12); } },
    // a tape measure round the neck, both ends down the front
    tape: { build(M, B) { const m = B.m, e = necklace(M, B, 0.0085, 0xe2c23a, 0.075, 0.30); for (const s of [0, 1]) M.cord([e[s], [e[s][0], e[s][1] - (s ? 0.10 : 0.04) * m, e[s][2] + 0.004]], 0.0085 * m, s ? 0xe2c23a : 0xd0ae2c, 4); } },
    // everything he needs for today, on his back
    rucksack: { build(M, B) { packOn(M, B, { hex: 0x35506b, padHex: 0x22303f, webHex: 0x181d24 }); }, load: { id: "bp", kg: 7, side: 0 } },
    /* A PARACHUTE (city/jumpkit.js). A container as a rigger sews one: the reserve under its own flap at the top, the main under
       four flaps and a pin below it, rounded and pulled in where the two trays meet; the risers under covers over the shoulders;
       one webbing from there to the hip with the two handles on it, a strap across the chest; the pilot chute in its pouch at the bottom. */
    chutepack: { build(M, B) {
      const S = B.S, m = B.m, y0 = S.pTop - 0.015 * m, y1 = S.shoulderY + 0.030 * m, K = 0x23272d, D = 0x15181c, A = 0xe2561f, G = 0xa9b0b6, N = 26, R = 20, SE = (v, q) => Math.sign(v) * Math.pow(Math.abs(v), q);
      const zb = (y) => -B.reach(Math.min(y, S.shoulderY - 0.03 * m), Math.PI) - 0.006 * m, seam = 0.56, half = (t) => (0.118 + 0.020 * sm01(t / 0.3) - 0.028 * sm01((t - 0.72) / 0.28) - 0.007 * Math.exp(-Math.pow((t - seam) / 0.03, 2))) * m;
      const deep = (t) => (t < seam ? 0.118 + 0.022 * Math.sin(Math.PI * cl01(t / seam)) : 0.128 + 0.028 * Math.sin(Math.PI * cl01((t - seam) / (1 - seam)))) * m * (1 - 0.30 * Math.exp(-Math.pow((t - seam) / 0.028, 2))) * Math.min(1, 0.45 + t * 7) * Math.min(1, 0.35 + (1 - t) * 6);
      const lean = (y) => Math.min(zb(y), lerp(zb(y0 + 0.1 * m), zb(S.shoulderY - 0.12 * m), cl01((y - y0) / (y1 - y0))) + 0.010 * m), at = (x, t, off) => { const y = lerp(y0, y1, t), d = deep(t), e = Math.pow(1 - Math.pow(Math.abs(x), 3.2), 1 / 2.4); return [x * half(t), y, lean(y) - d * e - (off || 0) * m]; };
      const rows = []; for (let r = 0; r <= R; r++) { const t = r / R, y = lerp(y0, y1, t), row = []; for (let k = 0; k < N; k++) { const g = k / N * TAU, x = SE(Math.sin(g), 0.52), c = Math.cos(g), d = deep(t); row.push([x * half(t), y, c < 0 ? lean(y) - d * SE(-c, 0.62) : lean(y) + 0.004 * m, Math.abs(t - seam) < 0.03 ? D : dim(K, 0.96 + 0.08 * hash(k, r)), 0, Math.abs(t - seam) < 0.04 ? 0.6 : 0.05]); } rows.push(row); }
      M.sheet(rows, true); for (const r of [0, R]) { const q = rows[r], c = [0, q[0][1] + (r ? 0.010 : -0.006) * m, (q[0][2] + q[N >> 1][2]) / 2]; M.sheet([q, q.map(() => [c[0], c[1], c[2], D, 0, 0.2])], true); }
      // a panel lying on it: x from..to, t from..to, its edge bound in a tape
      const flap = (x0, x1, t0, t1, off, hex, bind, point) => { const a = [], U = [0, 0.02, 0.07, 0.072, 0.29, 0.5, 0.71, 0.928, 0.93, 0.98, 1], I = U.length - 1, J = I; for (let j = 0; j <= J; j++) { const row = []; for (let i = 0; i <= I; i++) { const e = i === 0 || j === 0 || i === I || j === J, x = lerp(x0, x1, U[i]), w = point ? 1 - 0.55 * Math.pow(U[j], 3) : 1; const q = at(x * w, lerp(t0, t1, U[j]), e ? 0.001 : off); row.push([q[0], q[1], q[2], i < 3 || i > I - 3 || j < 3 || j > J - 3 ? (bind != null ? bind : dim(hex, 0.6)) : hex, 0, 0]); } a.push(row); } M.sheet(a, false); };
      flap(-0.86, 0.86, 0.05, 0.50, 0.007, dim(K, 1.18)); flap(-0.60, 0.60, 0.18, 0.43, 0.014, K, A, false); flap(-0.80, 0.80, 0.96, 0.60, 0.008, dim(K, 1.18)); flap(-0.52, 0.52, 0.985, 0.66, 0.016, A, 0xf1ede2, true); flap(-0.30, 0.30, 0.47, 0.39, 0.019, D, A);
      for (const x of [-0.40, 0.40]) for (const t of [0.24, 0.40]) { const c = at(x, t, 0.016); M.cord(Array.from({ length: 8 }, (_, k) => [c[0] + Math.cos(k / 8 * TAU) * 0.0075 * m, c[1] + Math.sin(k / 8 * TAU) * 0.0075 * m, c[2]]), 0.0022 * m, G, 4, true); }
      for (const s of [-1, 1]) M.cord(Array.from({ length: 15 }, (_, i) => { const q = at(s * 0.985, 0.04 + 0.92 * i / 14, 0.001); q[2] = lerp(q[2], lean(q[1]) - deep(0.04 + 0.92 * i / 14) * 0.52, 1); return q; }), 0.0042 * m, A, 5);
      // the pilot chute's handle, bottom right
      { const c = at(-0.80, 0.045, 0.004); M.cord([[c[0] + 0.030 * m, c[1], c[2] + 0.035 * m], [c[0] - 0.022 * m, c[1] - 0.006 * m, c[2] + 0.045 * m]], 0.011 * m, A, 8); }
      const F = (x, y) => (B.ch.torsoFrontZ ? B.ch.torsoFrontZ(x, y) : B.reach(y, 0)) + 0.020;
      for (const s of [-1, 1]) {
        const yl = S.pTop + 0.015 * m, from = [s * 0.35 * S.AX, S.shoulderY - 0.015 * m, zb(S.shoulderY) - 0.035 * m], p = packStrap(M, B, s, from, 0.56 * S.AX, S.at(yl).a * 0.80, yl, 0.023 * m, 0.014, D); if (!p) continue;
        packStrap(M, B, s, from, 0.56 * S.AX, 0.60 * S.AX, S.shoulderY - 0.09 * m, 0.031 * m, 0.027, dim(K, 1.18));                 // the riser cover
        const h = p[p.length - 1]; strap(M, [h, [s * (S.at(yl).a + 0.026), yl - 0.012 * m, 0.0], [s * half(0.05) * 0.96, y0 + 0.02 * m, lean(y0) + 0.004]], 0.022 * m, D); M.cord(Array.from({ length: 10 }, (_, k) => [h[0] + Math.cos(k / 10 * TAU) * 0.022 * m, h[1] + Math.sin(k / 10 * TAU) * 0.022 * m, h[2] + 0.006 * m]), 0.0036 * m, G, 5, true);
        // red to let it go, the ring of the reserve on the other side
        const q = p[4], z = q[2] + 0.010 * m; if (s < 0) bar(M, [q[0], q[1] + 0.036 * m, z], [q[0], q[1] - 0.036 * m, z], 0.042 * m, 0.022 * m, 0xc8261c); else { M.cord(Array.from({ length: 12 }, (_, k) => [q[0] + Math.cos(k / 12 * TAU) * 0.026 * m, q[1] + Math.sin(k / 12 * TAU) * 0.036 * m, z]), 0.0046 * m, G, 5, true); }
      }
      { const y = S.shoulderY - 0.120 * m, xe = 0.60 * S.AX, r = []; for (let i = 0; i <= 8; i++) { const x = lerp(-xe, xe, i / 8); r.push([x, y, F(x, y) + 0.004]); } strap(M, r, 0.013 * m, D); bar(M, [0.05 * m, y + 0.017 * m, F(0.05 * m, y) + 0.010], [0.05 * m, y - 0.017 * m, F(0.05 * m, y) + 0.010], 0.024 * m, 0.006 * m, G); }
    } },
    toolbelt: { build(M, B) {
      const m = B.m; beltOf(M, B, 0x6e4a28, 0.024);
      for (const [th, w, h] of [[1.05, 0.105, 0.150], [-1.00, 0.115, 0.165], [2.05, 0.080, 0.120]]) { const a = onBelt(B, th, 0.012, 0.050), b = onBelt(B, th, -h, 0.058); bar(M, a, b, w * m, 0.050 * m, 0x8a5f34); bar(M, onBelt(B, th, 0.020, 0.052), onBelt(B, th, -0.012, 0.056), w * 1.05 * m, 0.058 * m, 0x5b3c20); }
      const h0 = onBelt(B, -1.72, 0.045, 0.045), h1 = onBelt(B, -1.72, -0.245, 0.050); bar(M, h0, h1, 0.022 * m, 0.020 * m, 0xb98a4a); bar(M, [h0[0], h0[1] + 0.012 * m, h0[2] - 0.055 * m], [h0[0], h0[1] + 0.012 * m, h0[2] + 0.060 * m], 0.026 * m, 0.024 * m, 0x7d848c);       // the hammer in its loop
      const t = onBelt(B, 1.62, -0.030, 0.045); bar(M, [t[0], t[1] + 0.034 * m, t[2]], [t[0], t[1] - 0.034 * m, t[2]], 0.066 * m, 0.036 * m, 0xe0b81e);                                                                      // the tape
    } },
    medbag: { load: { id: "sb", kg: 5, side: -1 }, build(M, B) { hipBag(M, B, B.seated ? -0.50 : -2.50, { kind: "medbag", sling: 1, L: 0.34, W: 0.15, H: 0.23, y: 0.03 }, 0.020, 0x1e2024); } },
    satchel: { load: { id: "sb", kg: 5, side: -1 }, build(M, B) { hipBag(M, B, B.seated ? -0.50 : -2.55, { kind: "satchel" }, 0.016, 0x5b3c20); } },
    airtank: { build(M, B) {
      const S = B.S, m = B.m, z = -B.reach(S.shoulderY - 0.12 * m, Math.PI) - 0.075 * m, rows = [], N = 12;
      for (const [y, r] of [[S.pTop + 0.02 * m, 0.03], [S.pTop + 0.045 * m, 0.066], [S.shoulderY - 0.10 * m, 0.068], [S.shoulderY - 0.055 * m, 0.05], [S.shoulderY - 0.035 * m, 0.022], [S.shoulderY + 0.005 * m, 0.020]]) rows.push(Array.from({ length: N }, (_, k) => [Math.sin(k / N * TAU) * r * m, y, z + Math.cos(k / N * TAU) * r * m, r < 0.03 ? 0x9aa0a6 : dim(0xd8b414, 0.88 + 0.12 * Math.cos(k / N * TAU)), 0, 0]));
      M.sheet(rows, true); bar(M, [0, S.shoulderY - 0.13 * m, z + 0.045 * m], [0, S.pTop + 0.03 * m, z + 0.045 * m], 0.24 * m, 0.02 * m, 0x1b1c1e);
      for (const s of [-1, 1]) { const p = packStrap(M, B, s, [s * 0.090 * m, S.shoulderY - 0.13 * m, z + 0.05 * m], 0.56 * S.AX, 0.62 * S.AX, S.pTop + 0.02 * m, 0.022 * m, 0.012, 0x1b1c1e); if (p) strap(M, [mid3(p[3], p[4], 0.3), mid3(p[3], p[4], 0.9)].map((q) => [q[0], q[1], q[2] + 0.008]), 0.0235 * m, 0xd8dcd2); }
      beltOf(M, B, 0x1b1c1e, 0.022);
      const h = [[0.02 * m, S.shoulderY - 0.02 * m, z], [0.42 * S.AX, S.shoulderY + 0.085 * m, -0.06], [0.50 * S.AX, S.shoulderY + 0.06 * m, 0.08]]; for (let i = 0; i <= 4; i++) { const y = lerp(S.shoulderY - 0.05 * m, S.shoulderY - 0.24 * m, i / 4), x = lerp(0.46, 0.20, i / 4) * S.AX; h.push([x, y, (B.ch.torsoFrontZ ? B.ch.torsoFrontZ(x, y) : B.reach(y, 0)) + 0.042]); } M.cord(h, 0.012 * m, 0x26282b, 6);       // the hose, to the regulator on his chest
      const e = h[h.length - 1]; bar(M, [e[0], e[1] + 0.02 * m, e[2]], [e[0], e[1] - 0.05 * m, e[2]], 0.06 * m, 0.04 * m, 0x2b2d30);
    } },
    labcoat: { build(M, B) { skirts(M, B, { hex: 0xf0f0ec, len: 0.40, flare: 0.05, off: 0.75, gap: 0.40, shut: 0.26, torn: 0, seed: 3, dirt: 0 }); const e = necklace(M, B, 0.0060, 0x24262a, 0.075, 0.30); const p = e[1]; M.cord([p, [p[0] + 0.004, p[1] - 0.03 * B.m, p[2] + 0.004]], 0.016 * B.m, 0xc4c9d0, 8); bar(M, [e[0][0], e[0][1], e[0][2]], [e[0][0] - 0.02, e[0][1] - 0.05 * B.m, e[0][2]], 0.012 * B.m, 0.010 * B.m, 0xaab0b8); } },
    steth: { build(M, B) { const e = necklace(M, B, 0.0060, 0x3a2f5a, 0.075, 0.32), p = e[1]; M.cord([p, [p[0] + 0.004, p[1] - 0.03 * B.m, p[2] + 0.004]], 0.016 * B.m, 0xc4c9d0, 8); bar(M, [e[0][0], e[0][1], e[0][2]], [e[0][0] - 0.02, e[0][1] - 0.05 * B.m, e[0][2]], 0.012 * B.m, 0.010 * B.m, 0xaab0b8); } },
    pass: { build(M, B) { const e = necklace(M, B, 0.0040, 0x2a5ea8, 0.055, 0.26), x = 0, y = (e[0][1] + e[1][1]) / 2, z = Math.max(e[0][2], e[1][2]); M.cord([e[0], [x, y - 0.012 * B.m, z + 0.004], e[1]], 0.0040 * B.m, 0x2a5ea8, 4); bar(M, [x, y - 0.015 * B.m, z + 0.006], [x, y - 0.100 * B.m, z + 0.006], 0.058 * B.m, 0.004 * B.m, 0xf2f2ee); bar(M, [x, y - 0.026 * B.m, z + 0.010], [x, y - 0.056 * B.m, z + 0.010], 0.026 * B.m, 0.003 * B.m, 0x8a6a52); } },
    // a traffic officer's: a yellow vest with two bright bands
    hivest: { build(M, B) { vest(M, B, { hex: 0xd3dc22, off: 0.007, down: 0.050, gap: [0.05, 0.05], zip: 0x9aa018, bands: 0xe8ebe6 }); } },
    // who parks your car: a brass ring of keys at the hip, a pad of claim tickets in the belt
    keyring: { build(M, B) {
      const m = B.m; beltOf(M, B, 0x15161a, 0.016);
      const c = onBelt(B, 1.15, -0.050, 0.030), ring = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU; ring.push([c[0], c[1] + Math.cos(a) * 0.036 * m, c[2] + Math.sin(a) * 0.036 * m]); } M.cord(ring, 0.0045 * m, 0xc9a13e, 5);
      for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.34, t = [c[0] + 0.004 * (i - 2) * m, c[1] - 0.034 * m, c[2] + Math.sin(a) * 0.020 * m], e = [t[0], t[1] - 0.062 * m, t[2] + Math.sin(a) * 0.045 * m]; bar(M, t, e, 0.017 * m, 0.005 * m, i & 1 ? 0xb9bec6 : 0xd6b04a); }
      const p = onBelt(B, -0.62, 0.030, 0.022), q = onBelt(B, -0.62, -0.060, 0.024); bar(M, p, q, 0.070 * m, 0.012 * m, 0xf1efe6); bar(M, p, [p[0], p[1] - 0.016 * m, p[2]], 0.074 * m, 0.016 * m, 0x8a1f24);
    } },
    // off a dock: a radio with its aerial at one hip, a steel bale hook at the other
    dockbelt: { build(M, B) {
      const m = B.m; beltOf(M, B, 0x2b2c30, 0.026);
      const a = onBelt(B, 1.35, 0.052, 0.040), b = onBelt(B, 1.35, -0.080, 0.044); bar(M, a, b, 0.062 * m, 0.036 * m, 0x17181b); bar(M, [a[0], a[1], a[2] - 0.016 * m], [a[0] + 0.004, a[1] + 0.130 * m, a[2] - 0.020 * m], 0.013 * m, 0.013 * m, 0x0e0f11); bar(M, [a[0], a[1] - 0.012 * m, a[2]], [a[0], a[1] - 0.050 * m, a[2]], 0.040 * m, 0.040 * m, 0xd8821e);
      const h = onBelt(B, -1.35, 0.030, 0.040), k = [[h[0], h[1], h[2]], [h[0], h[1] - 0.090 * m, h[2]]]; for (let i = 0; i <= 9; i++) { const g = i / 9 * Math.PI * 1.15; k.push([h[0], h[1] - 0.120 * m - Math.sin(g) * 0.062 * m, h[2] + (1 - Math.cos(g)) * 0.052 * m]); } M.cord(k, (i) => (i > 9 ? 0.0045 : 0.0085) * m, 0xaab0b8, 5);
      bar(M, [h[0], h[1] + 0.012 * m, h[2] - 0.055 * m], [h[0], h[1] + 0.012 * m, h[2] + 0.055 * m], 0.028 * m, 0.028 * m, 0x7a4a24);
    } },
    // riot: hard plates over the chest and the shoulders
    riotgear: { build(M, B) { vest(M, B, { hex: 0x1c1f24, off: 0.034, down: -0.010, gap: [0.02, 0.02], zip: 0x0e0f11, web: 1 }); const S = B.S, m = B.m; for (const s of [-1, 1]) { const rows = []; for (let r = 0; r <= 4; r++) { const t = r / 4, row = []; for (let k = 0; k <= 8; k++) { const g = lerp(-1.5, 1.5, k / 8), R = (S.R + 0.022 * m) * (0.75 + 0.35 * Math.sin(Math.PI * (0.25 + 0.5 * t))); row.push([s * (S.AX - 0.10 * m + (0.10 * m + R * Math.cos(g) * 0.95) * (0.55 + 0.45 * t)), S.shoulderY + 0.085 * m * (1 - t) + 0.02 * m - 0.10 * m * t, Math.sin(g) * R * 1.15, r === 4 ? 0x0f1013 : 0x24282e, 0, 0]); } rows.push(row); } M.sheet(rows, false); } } },
    // ---- the stage ----
    // a showgirl's tail: feathers in a fan from the small of the back, over a short skirt of them
    feathers: { tint: true, build(M, B) {
      const S = B.S, m = B.m, y = S.pTop + 0.005 * m, zb = -B.reach(y, Math.PI) - 0.02;
      for (let row = 0; row < 2; row++) for (let i = 0; i < (row ? 9 : 13); i++) {
        const n = row ? 9 : 13, g = (i / (n - 1) * 2 - 1) * (row ? 1.15 : 1.45), up = row ? 0.10 : 0.95, bk = row ? -0.75 : -0.42, l = Math.hypot(Math.sin(g), up + 0.6 * Math.cos(g), bk), d = [Math.sin(g) / l, (up + 0.6 * Math.cos(g)) / l, bk / l];
        feather(M, [Math.sin(g) * 0.10 * m, y - 0.02 * m * row, zb + 0.02 * Math.abs(g)], d, (row ? 0.44 : 0.80) * m, 0.068 * m, row ? 0.75 : 0.34, 0xffffff, i * 3 + row * 40);
      }
      for (let i = 0; i < 16; i++) { const th = lerp(0.95, TAU - 0.95, i / 15), p = B.out(S.pTop - 0.01 * m, th, 0.018), l = Math.hypot(Math.sin(th) * 0.55, -0.85, Math.cos(th) * 0.55); feather(M, p, [Math.sin(th) * 0.55 / l, -0.85 / l, Math.cos(th) * 0.55 / l], 0.25 * m, 0.045 * m, 0.10, 0xffffff, 90 + i); }
    } },
    // a dress of fringe: three tiers of threads that swing apart, to the knee
    fringe: { tint: true, build(M, B) {
      const S = B.S, m = B.m;
      skirts(M, B, { hex: 0x9a9a9a, len: 0.40, flare: 0.04, off: 0.5, wave: 0.2, gap: 0.0, shut: 0.0, up: 0.0, torn: 0, seed: 7, dirt: 0 });
      M.cloth = true;
      for (let tier = 0; tier < 3; tier++) { const N = 46, y0 = lerp(S.pTop + 0.005 * m, S.hipY * 0.72, tier / 2), L = 0.185 * m; for (let i = 0; i < N; i++) { const th = i / N * TAU, w = Math.PI / N * 0.86, r0 = B.reach(Math.max(S.hipY - 0.02, y0), th) + 0.046 + 0.030 * tier / 2, r1 = r0 + 0.022 + 0.030 * hash(i, tier), l = L * (0.88 + 0.2 * hash(i, tier + 4)), c = 0.78 + 0.22 * hash(i, tier + 9), at = (a, r, y, k) => [Math.sin(a) * r, y, Math.cos(a) * r, dim(0xffffff, c * k), 0, 0]; M.sheet([[at(th - w, r0, y0, 1), at(th + w, r0, y0, 1)], [at(th - w * 0.7, (r0 + r1) / 2 + 0.006, y0 - l * 0.5, 0.92), at(th + w * 0.7, (r0 + r1) / 2 + 0.006, y0 - l * 0.5, 0.92)], [at(th - w * 0.35, r1, y0 - l, 0.72), at(th + w * 0.35, r1, y0 - l, 0.72)]], false); } }
    } },
    // a short round skirt that stands out
    swing: { tint: true, build(M, B) { skirts(M, B, { hex: 0xffffff, len: 0.36, flare: 0.34, off: 0.4, wave: 1.5, gap: 0.0, shut: 0.0, up: 0.02, torn: 0, seed: 12, dirt: 0, cols: 44 }); } },
    // a tail coat: cut away in front, to the calf behind
    tailcoat: { tint: true, build(M, B) { skirts(M, B, { hex: 0xffffff, len: 0.06, back: 0.62, flare: 0.06, off: 0.6, wave: 0.4, gap: 1.15, shut: 0.50, up: 0.06, torn: 0, seed: 33, dirt: 0 }); } },
    // ---- the men out of the desert ----
    // a chest rig: four long magazines across the belly, a harness, a radio
    rig: { build(M, B) { chestRig(M, B, 0x8a774e, 4); } },
    // the same over a long pale shirt that hangs to the knee
    rigshirt: { build(M, B) { skirts(M, B, { hex: 0xb9ab86, len: 0.44, flare: 0.05, off: 0.75, gap: 0.12, shut: 0.02, torn: 0.35, seed: 61, dirt: 0.55 }); chestRig(M, B, 0x3f3d2f, 3); } },
    // machine gun belts, crossed, and a third for a belt
    belts: { build(M, B) { for (const s of [-1, 1]) roundsBelt(M, B, s); roundsBelt(M, B, 0); } },
    // a soldier's plate carrier that was somebody else's, too big, and his pouches
    carrier: { build(M, B) { vest(M, B, { hex: 0x5c5e42, web: 1, off: 0.030, down: -0.030, gap: [0.02, 0.02], zip: 0x42432e }); chestRig(M, B, 0x6a6846, 3, 0.022, true); } },
    // a sheet of sand coloured cloth worn as a cloak, and the rig under it
    cloak: { build(M, B) { shawl(M, B, { hex: 0xc2b189, back: 0.74, side: 0.36, front: 0.34, open: 0.42, pinned: 0.55, torn: 0.8, seed: 71, dirt: 0.42 }); chestRig(M, B, 0x3f3d2f, 4); } },
    // bin liners against the rain, one over another
    liner: { bent: 0.20, plastic: true, build(M, B) {
      shawl(M, B, { hex: 0x1b1c20, back: 0.62, side: 0.52, front: 0.58, open: 0.02, torn: 1.6, seed: 17, dirt: 0.25, rows: 8 });
      skirts(M, B, { hex: 0x191a1e, len: 0.44, flare: 0.13, gap: 0.42, shut: 0.05, torn: 1.8, seed: 19, up: 0.04 });
    } },
  };

  // ---- materials: one for cloth, one for plastic ---------------------------------
  const MATS = Object.create(null);
  function material(plastic, hex) {
    const mk = (plastic ? "p" : "c") + (hex != null ? hex | 0 : "");
    if (MATS[mk]) return MATS[mk];
    let m = plastic ? new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, specular: 0x15171a, shininess: 26 })
      : new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    if (hex != null) m.color.setHex(hex);
    if (CBZ.lookMat) m = CBZ.lookMat(m);
    m._shared = true; m.name = plastic ? "worn-plastic" : "worn-cloth";
    return (MATS[mk] = m);
  }

  // (worn cloth seen by itself, not in the crowd's sets: your own sleeve down the lens, with the first gun)
  (CBZ.drawBehindCard || (CBZ.drawBehindCard = [])).push(function () { return CBZ.warmStandIn ? [CBZ.warmStandIn(material(false), "nc")] : []; });
  const GEO = Object.create(null);
  (CBZ.wornShelves || (CBZ.wornShelves = [])).push(GEO);             // (character.js geoForget)
  /* SITTING DOWN. Cloth under the hips stood straight through the thighs and the
     chair. In front of him it goes along the thighs and hangs over the knee, at
     the sides it slides down beside them, behind it is under him. (The legs of
     a seated body go out level: character.js coatPosture says when.) */
  function overTheLap(M, B) {
    const S = B.S, P = B.P, yL = S.hipY + 0.03, T = P.legUp - 0.05, r = P.legW / 2;
    for (let v = 0; v < M.s.length; v++) {
      const i = v * 3, x = M.p[i], y = M.p[i + 1], z = M.p[i + 2], up = M.s[v] === 2 ? 0.075 : 0, y0 = yL + up; if (!M.s[v] || y >= y0) continue;      // (a coat's tail bends where it leaves the jacket, higher than a skirt from the belt)
      const L = y0 - y, ax = Math.abs(x), f = sm01((z + 0.10) / 0.16), a = Math.min(L, T);
      const side = sm01((ax - P.hipX - r * 0.35) / (r * 0.75)), mid = 1 - sm01((ax - P.hipX * 0.35) / (r * 0.6));
      const fy = y0 + (r + 0.010 - up) * sm01(a / 0.10) - (L - a) - side * (r * 1.7) * sm01(a / 0.12) - mid * r * 0.45 * sm01(a / 0.15), fz = Math.min(z, r * 0.8) + a + (L > T ? 0.05 : 0);
      const by = y0 - 0.05 - 0.05 * cl01(L), bz = z * (1 - 0.30 * cl01(L));
      M.p[i] = x * (1 + 0.04 * side * f); M.p[i + 1] = lerp(by, fy, f); M.p[i + 2] = lerp(bz, fz, f);
      // whatever that did, it lies round the thigh and not in it
      if (f > 0.3 && M.p[i + 2] < T + r) { const c = r * 1.10 + 0.022, dx = Math.abs(M.p[i]) - P.hipX, dy = M.p[i + 1] - S.hipY, d = Math.hypot(dx, dy); if (d < c && (dx > 0 || dy > 0)) { if (dx > 0 && dy < r * 0.8) M.p[i] = Math.sign(x) * (P.hipX + Math.sqrt(Math.max(0, c * c - dy * dy))); else M.p[i + 1] = S.hipY + Math.sqrt(Math.max(0, c * c - dx * dx)); } }
    }
  }
  /* TWO THINGS AT ONCE ("hem+camera"): one mesh still. What takes a colour takes it in
     its corners there, so the two are a kind of their own, by that colour. */
  function twoOf(kind, hex) {
    if (typeof kind !== "string" || kind.indexOf("+") < 0 && kind.indexOf("@") < 0) return kind;
    // ("shirtcollar@e4e1d8": that one in a colour of its own. All of them in one colour: made in white, and every colour of it is one set)
    const L = kind.split("+").map((k) => k.split("@")).filter((k) => KINDS[k[0]]), one = L.every((k) => KINDS[k[0]].tint && k[1] == null), key = kind + (one ? "" : "#" + (hex != null ? (hex | 0).toString(16) : "")); if (!L.length) return null;
    if (!KINDS[key]) KINDS[key] = { load: (L.map((k) => KINDS[k[0]].load).find((q) => q)) || null, tint: one, plastic: L.some((k) => KINDS[k[0]].plastic), bent: L.reduce((a, k) => Math.max(a, KINDS[k[0]].bent || 0), 0), *build(M, B) {
      for (const [k, own] of L) { const n = M.c.length, h = own != null ? parseInt(own, 16) : hex, it = KINDS[k].build(M, B); if (it && it.next) yield* it; yield; if (!one && KINDS[k].tint && h != null) for (let i = n; i < M.c.length; i++) M.c[i] *= (h >> (16 - 8 * (i % 3)) & 255) / 255; }
    } };
    return key;
  }
  /* ..AND IT GOES WITH THE LEGS. An apron, a coat's skirts, a gown hung stiff from the
     belt, and a knee put forward stood out through them: every keeper behind his counter,
     every stride of a long coat. Cloth is pushed, as a skirt's is (city/clothes.js
     skirtFollow, the same two rounds): at its height it is at least as far out as what
     is stretched round both the legs. Near bodies only; the rest is drawn as one crowd. */
  const _hip = [0, 1].map(() => ({ hx: 0, hy: 0, hz: 0, kx: 0, ky: 0, kz: 0, ax: 0, ay: 0, az: 0, flex: 0, fall: 0 })), _v = new THREE.Vector3(), _qi = new THREE.Quaternion(), _ql = new THREE.Quaternion();
  function stiff(o) { const w = o && o.userData.own; if (!w) return; if (o.geometry === w.g) o.geometry = w.base; CBZ.human.clothOff(w.g); o.userData.own = null; o.userData.pedInstSkip = false; }
  function follow(ch, dt) {
    const o = ch && ch._wornKit; if (!o || !o.visible) return;
    const own = o.userData.own, base = own && o.geometry === own.g ? own.base : o.geometry, low = base.userData.low, P = ch.parts, L = ch.low, B = ch.body;
    if (!low || !P || !L || !L.ll || !L.rl || o.userData.seated || (CBZ.rigEyePx && CBZ.rigEyePx(ch) < 13)) { stiff(o); return; }
    _qi.copy(B.quaternion).invert();
    for (let i = 0; i < 2; i++) {
      const leg = i ? P.rl : P.ll, lo = i ? L.rl : L.ll, foot = leg.userData.foot, q = _hip[i];
      _v.copy(leg.position).sub(B.position).applyQuaternion(_qi); q.hx = _v.x; q.hy = _v.y; q.hz = _v.z; _ql.copy(_qi).multiply(leg.quaternion);
      _v.set(0, lo.position.y, 0).applyQuaternion(_ql); q.kx = q.hx + _v.x; q.ky = q.hy + _v.y; q.kz = q.hz + _v.z; q.flex = _v.z / Math.max(0.05, Math.abs(lo.position.y));
      _v.set(0, foot ? foot.position.y : lo.position.y, 0).applyQuaternion(_ql.multiply(lo.quaternion)); q.ax = q.kx + _v.x; q.ay = q.ky + _v.y; q.az = q.kz + _v.z; q.bx = q.ax; q.by = q.ay; q.bz = q.az; q.fall = Math.min(0.7, Math.abs(_v.z) / Math.max(0.05, Math.abs(_v.y)));
      { const far = 0.7 * Math.max(0.05, -_v.y), l = Math.hypot(_v.x, _v.z); if (l > far) { q.ax = q.kx + _v.x * far / l; q.az = q.kz + _v.z * far / l; } }      // (a heel kicked up behind leaves the tail hanging from the calf: it does not carry the hem out with it)
    }
    // (both legs straight down: it hangs as it was cut)
    const over = ch._skirtMesh && ch._skirtMesh.visible ? 0.036 : 0, still = !over && Math.abs(_hip[0].flex) < 0.05 && Math.abs(_hip[1].flex) < 0.05;      // (over a skirt that the legs push out: outside that)
    if (still && !own) return;
    let W = own;
    if (!W || W.base !== base) { const g = CBZ.human.ownCloth(base, 0.45, ["position"]); if (W) CBZ.human.clothOff(W.g); W = o.userData.own = { g, base, out: new Float32Array(low.length) }; }
    if (o.geometry !== W.g) { o.geometry = W.g; o.userData.pedInstSkip = true; }
    // Drop lighting belonged to the folded coat, including its upper seams.
    if (W.dropAge != null) {
      if (W.fittedContact) {
        W.g.attributes.position.array.set(base.attributes.position.array);
        W.g.attributes.position.needsUpdate = true;
        W.fittedContact = false;
      }
      W.g.attributes.normal.array.set(base.attributes.normal.array);
      W.g.attributes.normal.needsUpdate = true;
      W.dropAge = null;
      W.lag.set(0, 0, 0);
    }
    const calf = CBZ.clothOverCalf, p = W.g.attributes.position.array, p0 = base.attributes.position.array, out = W.out, w = ((ch.profile && ch.profile.legW) || 0.2) * 0.5, back = 1 - Math.exp(-9 * (dt || 0.016)); let left = 0;
    for (let n = 0; n < low.length; n++) {
      const c = low[n] * 3, x0 = p0[c], y = p0[c + 1], z0 = p0[c + 2]; let ax = 0, az = 0, bx = 0, bz = 0, rad = 0;
      for (let i = 0; i < 2; i++) {
        const q = _hip[i]; let x, z, r, t;
        if (y >= q.ky) { t = cl01((q.hy - y) / Math.max(0.05, q.hy - q.ky)); x = q.hx + (q.kx - q.hx) * t; z = q.hz + (q.kz - q.hz) * t; r = w * (1 - 0.18 * t) * (1 + 0.55 * q.flex * q.flex); }
        else { t = cl01((q.ky - y) / Math.max(0.05, q.ky - q.ay)); x = q.kx + (q.ax - q.kx) * t; z = q.kz + (q.az - q.kz) * t; r = w * (0.82 - 0.02 * t) * (1 + 0.55 * q.fall * q.fall); }      // (cut level, a slanting shin is longer than it is thick; and there is a boot on it)
        if (i) { bx = x; bz = z; } else { ax = x; az = z; } if (r > rad) rad = r;
      }
      rad += 0.030 + over; let ex = bx - ax, ez = bz - az; const len = Math.sqrt(ex * ex + ez * ez) || 1e-6; ex /= len; ez /= len;
      const s0 = Math.max(0, Math.min(len, -(ax * ex + az * ez))), ox = ax + ex * s0, oz = az + ez * s0; let dx = x0 - ox, dz = z0 - oz; const R0 = Math.sqrt(dx * dx + dz * dz) || 1e-6; dx /= R0; dz /= R0;
      const ds = dx * ex + dz * ez, dq = Math.abs(dz * ex - dx * ez); let T = Math.min(dq > 1e-4 ? rad / dq : 9, ds > 1e-4 ? (len - s0) / ds : ds < -1e-4 ? -s0 / ds : 9);
      for (let e = 0; e < 2; e++) { const b = (e ? len - s0 : -s0) * ds, h = e ? len - s0 : s0, disc = rad * rad - h * h + b * b; if (disc > 0) { const t = b + Math.sqrt(disc); if (t > T) T = t; } }
      const want = Math.max(0, T - R0); let u = out[n]; u = want > u ? want : u + (want - u) * back; out[n] = u; if (u > left) left = u;
      p[c] = x0 + dx * u; p[c + 2] = z0 + dz * u; if (calf) p[c + 1] = calf(_hip[1], p[c], calf(_hip[0], p[c], y, p[c + 2], w * 1.05), p[c + 2], w * 1.05);
    }
    if (still && left < 0.004) { stiff(o); return; }
    W.g.attributes.position.needsUpdate = true;
  }
  const SEWN = /gilet|fringe|hood|pin|straps|collar|neck|front|tie|bow\b|robe|longcoat|furcoat|chain|pass|steth|loupe|camera|tape|whistle|labcoat/;
  function geometry(ch, kind, seated) { return CBZ.cutWhole(() => geometrySteps(ch, kind, seated)); }
  function* geometrySteps(ch, kind, seated) {
    const K = KINDS[kind], B = K && bodyOf(ch);
    if (!B) return null;
    const sewn = SEWN.test(kind), jm = sewn && ch._jacketMesh && ch._jacketMesh.visible ? ch._jacketMesh.userData.torsoPart : null;
    const key = B.S.key + "|" + kind + "|" + B.m.toFixed(3) + (jm ? "|j" + jm.key : "") + ((B.sk = /belt/.test(kind) && ch._skirtMesh && ch._skirtMesh.visible ? 0.027 : 0) ? "|sk" : "") + (seated ? "|sat" : "");
    if (GEO[key]) return GEO[key];
    yield;
    const M = takeMesh(); B.seated = !!seated;                  // (a bag on the hip is on the lap then)
    { const it = K.build(M, B); if (it && it.next) yield* it; }
    /* A COAT HANGS PLUMB. Whoever wears this kind is bent over by `bent` rad
       (city/outfits.js gives him the coat and the back together), and the coat
       is on his trunk: under the hips it is sheared forward by the same angle,
       so it falls straight to the ground over legs that stand straight. */
    yield;
    if (seated) overTheLap(M, B);
    else if (K.bent) { const k = Math.tan(K.bent), y0 = B.S.pTop; for (let i = 0; i < M.p.length; i += 3) if (M.p[i + 1] < y0) M.p[i + 2] += k * (y0 - M.p[i + 1]); }
    // whatever that did, cloth lies on a seat and not in it
    if (!seated) for (let i = 0; i < M.p.length; i += 3) {
      if (M.s[i / 3] !== 1) continue; const y = M.p[i + 1]; if (y > B.S.pTop + 0.06 || y < B.S.pBot) continue;
      const x = M.p[i], z = M.p[i + 2], r = Math.hypot(x, z) || 1, need = B.reach(y, Math.atan2(x, z)) + 0.034;
      if (r < need) { M.p[i] = x * need / r; M.p[i + 2] = z * need / r; }
    }
    yield;
    const g = M.geometry(); yield;
    g.userData.wornKit = kind; g.userData.round = !!M.round;
    if (!seated) { const low = []; for (let v = 0; v < M.s.length; v++) if (M.s[v] && M.p[v * 3 + 1] < B.S.hipY + (M.s[v] === 2 ? 0.09 : -0.03)) low.push(v); if (low.length) g.userData.low = low; }      // (what the legs can push: follow, below)
    // (loose cloth: a neighbour's size is his size to within a couple of centimetres)
    yield;
    if (CBZ.bodyKin) CBZ.bodyKin(g, "worn " + kind + (jm ? " j" : "") + (seated ? " sat" : ""), sewn ? 0.007 : 0.05);      // (but a collar on a neighbour's neck is a hoop: that one is his own to within half a centimetre)
    giveMesh(M); giveFit(B);
    return (GEO[key] = g);
  }
  function strip(ch) {
    const k = ch && ch._wornKit;
    if (!k) return;
    stiff(k);
    if (k.parent) k.parent.remove(k);
    ch._wornKit = null; bear(ch, null);
    if (CBZ.humanArmGear) CBZ.humanArmGear(ch, "worn-kit", null);
  }
  // what he wears weighs (entities/carry.js weigh, entities/gait.js), and his walk is lent to none who has it not
  function bear(ch, L) { if ((ch._wornLoad || null) === (L || null)) return; ch._wornLoad = L || undefined; ch._walk = null; if (CBZ.carry) CBZ.carry.weigh(ch); }
  // he sat down, or got up: the same thing, laid the other way
  function seat(ch, on) {
    const o = ch && ch._wornKit; if (!o || !!o.userData.seated === !!on) return;
    /* (the first of a cut is laid over the lap in pieces, a few frames, while he is still going down: in one it was 16 to 46 ms.
       coatPosture asks again in every frame. Whoever is being made, or a page with no pieces, has it at once) */
    const kind = o.userData.kind;
    if (CBZ.inPieces && CBZ.game && CBZ.game.state === "playing" && !CBZ.cardUp && !(CBZ.cutAsked && CBZ.cutAsked())) {
      const L = LAID.get(ch); let J = L && L.kind === kind && L.on === !!on ? L.J : null;
      if (!J) {
        const it = geometrySteps(ch, kind, !!on), r = it.next();
        if (!r.done) { if (L) L.J.drop(); LAID.set(ch, { kind, on: !!on, J: CBZ.inPieces(it, { name: "a coat on a seat", near: true }) }); return; }
      } else if (!J.done) return;
      LAID.delete(ch);
    }
    stiff(o); o.userData.seated = !!on;
    const g = geometry(ch, kind, !!on); if (g) o.geometry = g;
  }
  const LAID = new WeakMap();                    // who is waiting for his coat to be laid the other way
  function wear(ch, kind, hex) {
    if (!ch) return null;
    const young = ch.child || (ch.ageYears != null && ch.ageYears < 16);
    kind = twoOf(kind, hex);
    if (!kind || !KINDS[kind] || young || !ch.body || !ch.torsoShape) { strip(ch); return null; }
    const cur = ch._wornKit, tint = KINDS[kind].tint && hex != null ? hex | 0 : null;
    if (cur && cur.userData.kind === kind && cur.userData.tint === tint && cur.parent === ch.body) return cur;
    const sat = !!(cur && cur.userData.seated), g = geometry(ch, kind, sat);
    if (!g) { strip(ch); return null; }
    let o = cur; if (o) stiff(o);
    if (!o) { o = new THREE.Mesh(g, material(KINDS[kind].plastic, tint)); o.name = "worn-kit"; o.castShadow = false; o.receiveShadow = false; o.userData.clothingPart = "worn-kit"; }
    o.geometry = g; o.material = material(KINDS[kind].plastic, tint); o.userData.kind = kind; o.userData.tint = tint;
    if (o.parent !== ch.body) ch.body.add(o);
    ch._wornKit = o; bear(ch, KINDS[kind].load);
    return o;
  }

  /* HOW HIS SLEEVES END: [end, colour] pairs. An end of character.js ENDS is the sleeve's own shape; "short" the same on a
     short sleeve; a "coat" has the cuff of the shirt under it, in that colour, looking out; a "roll" is a ring of its own:
     a sleeve turned up over the elbow, measured off this arm. */
  // the end each cut of shirt or jacket has (unsaid, a plain hem)
  const FINISH = { pearl: "cuff", shirt: "cuff", check: "cuff", western: "cuff", silk: "cuff", blouse: "cuff", waist: "cuff", boiler: "cuff", field: "cuff", camo: "cuff", frock: "cuff", tunic: "cuff", braces: "cuff",
    coat: "coat", suit: "coat", suit2: "coat", blazer: "coat", porter: "coat", work: "hide", leathj: "hide", denimj: "jcuff", knit: "rib", cardi: "rib", hood: "rib", hoody: "rib", hoodie: "rib", varsity: "rib", bomber: "rib", track: "rib", wind: "rib", jersey: "rib", puffer: "elas", parka: "elas" };
  const CUFF = Object.create(null), ROLL = [[0.20, 0.002], [0.185, 0.007], [0.12, 0.009], [0.065, 0.007], [0.055, 0.002]]; CBZ.wornShelves.push(CUFF);
  function rollRing(mesh) {
    const g = mesh.geometry, key = g.uuid; if (CUFF[key]) return CUFF[key];
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox, h = b.max.y - b.min.y, p = g.attributes.position, sx = Math.abs(mesh.scale.x) || 1, sz = Math.abs(mesh.scale.z) || 1, N = 16, M = new Mesh();
    if (!(h > 0)) return null;
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    const rows = ROLL.map(([f, off]) => { const y = b.min.y + h * f, r = new Float32Array(N); let far = 0; for (let i = 0; i < p.count; i++) { if (Math.abs(p.getY(i) - y) > h * 0.16) continue; const x = (p.getX(i) - cx) * sx, z = (p.getZ(i) - cz) * sz, l = Math.hypot(x, z), k = Math.round(Math.atan2(x, z) / TAU * N + N) % N; if (l > r[k]) r[k] = l; if (l > far) far = l; } return Array.from({ length: N }, (_, k) => { const a = k / N * TAU, l = (r[k] || far * 0.92) + off / 0.7; return [cx + Math.sin(a) * l / sx, y, cz + Math.cos(a) * l / sz, off < 0.001 ? 0xb4b4b4 : 0xffffff, 0, 0]; }); });
    M.sheet(rows, true); const q = M.geometry(); q.name = "cuff~roll"; return (CUFF[key] = q);
  }
  function cuffs(ch, list) {
    const s = ch && ch.skinSlots; if (!s) return; const old = ch._cuffs, on = [], young = ch.child || (ch.ageYears != null && ch.ageYears < 16);
    let end = "hem", low = null; for (const q of list || []) if (q && q[0]) { if (q[0] === "roll") { if (!young) for (const m of s.arms || []) if (m && m.isMesh && m.visible !== false) on.push([m, "roll", q[1] | 0]); } else { end = q[0]; low = q[1]; } }
    // (what a short sleeve is made of, its forearm cannot say: he is bare there, and may put on a long one)
    if (CBZ.humanSleeveEnd) { for (const m of s.armsLower || []) CBZ.humanSleeveEnd(m, end); for (const m of s.arms || []) CBZ.humanSleeveEnd(m, "hem"); }
    if (end === "coat" && low != null) for (const m of s.armsLower || []) if (m && m.isMesh && m.visible !== false) on.push([m, "coat", low | 0]);
    const same = on.map((q) => q[1] + q[2]).join("|"); if (!old && !on.length || old && old.same === same && old.every((c, i) => c.parent === on[i][0])) return;      // (dressed again in what he has on)
    if (old) for (const c of old) if (c.parent) c.parent.remove(c);
    ch._cuffs = undefined; const out = [];
    for (const [m, style, hex] of on) { const g = style === "roll" ? rollRing(m) : CBZ.humanShirtCuff(m); if (!g) continue; const c = new THREE.Mesh(g, style === "roll" ? material(false, hex) : (CBZ.bodyMat || CBZ.cmat)(hex)); c.name = "cuff"; c.castShadow = false; if (style === "coat") c.visible = !(m.userData.limb.lod >= 2); c.userData.clothingPart = "cuff"; m.add(c); out.push(c); }
    out.same = same; if (out.length === on.length && out.length) ch._cuffs = out; else for (const c of out) if (c.parent) c.parent.remove(c);
  }
  /* HOW TROUSERS ARE CUT: [how wide the whole leg is, how wide its hem against that]. The thigh
     and the shin were drawn wider each by a number of its own, so they met at the knee in a step:
     a ring round every knee in the street. One width now, and the shin opens or closes going down. */
  const LEG = { baggy: [1.10, 1.28], loose: [1.04, 1.12], slim: [0.96, 0.94], skinny: [0.93, 0.86], legg: [0.90, 0.82] };
  // as: "suit" pressed, with a crease | "close" tights, breeches | "hose" the leg itself, in stockings or in nothing, under a skirt | unsaid: jeans (character.js humanLegCut)
  // end: how the leg is finished (character.js ENDS): "rib" on tracksuit bottoms, "jean", "press"; unsaid, a plain hem
  function legs(ch, cut, bare, as, end) {
    end = end || (as === "suit" ? "press" : "hem");
    const s = ch && ch.skinSlots, id = (cut || "") + (bare ? "~" : "") + "|" + (as || "") + "|" + end; if (!s || ch._legCut === id) return; ch._legCut = id; const C = as === "hose" ? null : LEG[cut], K = C ? C[0] : 1, hem = C && !bare ? "#" + Math.round(C[1] * 100) : "";
    [s.legs, s.legsLower].forEach((L, j) => { for (const m of L || []) if (m && m.isMesh) {
      const b = m.userData._leg0 || (m.userData._leg0 = [m.scale.x, m.scale.z]), k = j && bare ? 1 : K; m.scale.x = b[0] * k; m.scale.z = b[1] * (1 + (k - 1) * 0.8);
    } });
    if (CBZ.humanLegCut && ch.parts) for (const l of [ch.parts.ll, ch.parts.rl]) if (l && l.userData.main) { CBZ.humanLegCut(l, { hem, as: as || null, end }); if (CBZ.footwear) CBZ.footwear.shin(l); }
  }

  // STOOP: the one number for a bent back and the coat that hangs from it
  const bent = (kind) => (KINDS[kind] && KINDS[kind].bent) || 0;
  CBZ.wornKit = { KINDS, LEG, FINISH, bent, cuffs, legs, wear, bear, seat, strip, follow, geometry, material, sling };
})();

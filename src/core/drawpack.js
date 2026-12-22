/* ============================================================
   core/drawpack.js: A PHONE IS SENT ONLY WHAT ITS LENS HOLDS.

   THE WASTE (measured 2026-12-22, phone profile, downtown at 28,-700
   looking along +x): 2.45 million triangles in 551 draws. The city is
   merged for the draw COUNT: a pool of 2,770 window bars, a street grid of
   75,000 triangles, a block's trim in one mesh. Each is judged whole, so one
   corner of it in the picture draws all of it. A phone held upright sees 30
   degrees across; five sixths of those triangles were beside or behind it,
   and half of the rest were less than a pixel thick (roof drains from the
   street, a fish 440 m off under the sea).

   THE FIX. Every pool (InstancedMesh) and every big indexed mesh is divided
   once, at its first draw, into CLUSTERS: its instances or triangles by
   ground cell and by thickness. Each frame the clusters are asked the only
   two questions that matter (is it in the lens; is it thick enough to be
   seen), and what the renderer is given for that one draw is a compact
   buffer holding just those: `instanceMatrix`/`instanceColor`/`count` of a
   pool, `index`/`drawRange` of a mesh. A thing with nothing left is not
   drawn at all.

   IT IS EXACT, NOT A FAR COPY. The vertices, the materials and the order of
   draws are the game's own; nothing changes shape at a distance. What goes
   is outside the frustum, or thinner than half a CSS pixel (MIN_PX).

   NOBODY ELSE NEEDS TO KNOW. The owner's arrays are put back when the frame
   is drawn (end), so every setMatrixAt, raycast, count or index in the game
   reads what it always read. An owner that rewrites its pool is followed by
   the version it bumps; one that rewrites it every frame (people, traffic)
   is gathered every frame, instance by instance.

   Another camera (the CCTV feed, the phone's own lens, the water's mirror)
   is given the whole thing, as before. Phones only, Gang City and Frontier
   (game mode "city"; the others by name, see wanted), the WebGL renderer.

   CBZ.CONFIG.DRAW_PACK = false   everything as it was (A/B in a running page, or ?cfg_DRAW_PACK=0)
   userData.packAll  = true       this mesh is never divided
   userData.packGrow = 4          its shader moves its corners, never more than this many metres: it can be
   userData.packReach = 70        a small-printed thing, not drawn from farther than this
   userData.packFar  = 1          a building's fittings: gone where the building stands as its far copy
   CBZ.drawPack.stats()           what the last frame did
   three's side: vendor/three.r187.js projectObject asks globalThis.__cbzPack
   after its own frustum test (next to __cbzFar). tools/draw-budget-check.mjs
   holds five downtown views under their budget.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const THREE = window.THREE;
  if (!THREE || !THREE.InstancedMesh) return;
  if (CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK == null) CBZ.CONFIG.DRAW_PACK = false;   // off until a struck building gives up the right pieces (feat/downtown-diet 09b993072)

  const MIN_PX = 0.5;          // thinner than this on the screen: not drawn (CSS pixels; at 0.7 the bars of a sash window went at 50 m, and you could tell)
  const TUNE = { small: 3, thin: 1.2 };      // px: a whole mesh on its own shorter than `small`, or thinner than `thin`: not drawn (it is a draw of its own). CBZ.drawPack.tune, to try others in a running page
  const SLACK = 0.07;          // rad: a cluster is packed this far outside the lens, so a slow turn re-uses the buffer
  const SLACK_M = 1.5;         // ... and this many metres
  const HOLD = 0.026, HOLD_M = 0.5;      // ... and asked again only when the lens has turned or moved this much since
  const CELL = 18;             // m: a cluster's ground cell
  const THICK = [0.06, 0.11, 0.2, 0.36, 0.65, 1.2];      // m: thickness classes inside a cell (a window bar goes long before its wall)
  const MESH_MIN = 1200;       // triangles: a smaller mesh is judged whole
  const FEW = 96;              // a pool no bigger is asked instance by instance: no clusters to make
  const HOT_AFTER = 3;         // so is one rewritten this many times in a row (people, traffic, a street being built)
  const DIVIDE = 3;            // pools divided a frame; the others wait their turn, asked one by one
  const MESH_MS = 4;           // ms a frame for dividing, pools and big meshes together; a mesh that waits is drawn whole

  /* ---- the lens of this frame ------------------------------------------- */
  const V = { on: false, frame: 0, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0,
    th: 1, sh: 1, tv: 1, sv: 1, th2: 1, sh2: 1, tv2: 1, sv2: 1, th1: 1, sh1: 1, tv1: 1, sv1: 1, epoch: 0, ex: 1e9, ey: 0, ez: 0, efx: 0, efy: 0, efz: 0, eux: 0, euy: 0, euz: 0, eph: 0, ph: 700, sun: false, sx: 0, sz: 0, sr: 0, far: 1e9, limit: 1e9, fog: 1e9, flim: 1e9, efog: 0 };
  const S = { frame: 0, asked: 0, skipped: 0, pools: 0, meshes: 0, hot: 0, clusters: 0, repacks: 0, bytes: 0, sent: 0, whole: 0, ms: 0, built: 0, buildMs: 0 };

  function lens(cam) {
    const e = cam.matrixWorld.elements, p = cam.projectionMatrix.elements;
    V.x = e[12]; V.y = e[13]; V.z = e[14];
    V.rx = e[0]; V.ry = e[1]; V.rz = e[2]; V.ux = e[4]; V.uy = e[5]; V.uz = e[6]; V.fx = -e[8]; V.fy = -e[9]; V.fz = -e[10];
    // (off the projection itself, so a view offset or a zoom is in it: the wider side of each axis)
    V.th = (1 + Math.abs(p[8])) / p[0]; V.tv = (1 + Math.abs(p[9])) / p[5];
    V.sh = Math.sqrt(1 + V.th * V.th); V.sv = Math.sqrt(1 + V.tv * V.tv);
    V.th2 = Math.tan(Math.min(1.5, Math.atan(V.th) + SLACK)); V.tv2 = Math.tan(Math.min(1.5, Math.atan(V.tv) + SLACK));
    V.sh2 = Math.sqrt(1 + V.th2 * V.th2); V.sv2 = Math.sqrt(1 + V.tv2 * V.tv2);
    V.ph = (window.innerHeight || 800) * p[5] / 2;
    V.far = CBZ.game && CBZ.game.mode === "city" && CBZ.sight && +CBZ.cityCullRadius > 0 ? CBZ.sight().detail + 50 : 1e9; V.limit = 1e9;      // (only the city has far copies)
    // past the fog's end a thing is one flat patch of the fog's own colour (a little
    // farther for a raised eye, whose air is thinner: core/sight.js reach)
    const F = CBZ.scene && CBZ.scene.fog; V.fog = F && F.isFog && F.far > 0 ? F.far * 1.06 + Math.max(0, V.y) * 2 : 1e9;
    // A LENS THAT HAS HARDLY MOVED ASKS NOTHING. What was chosen holds until it has
    // turned HOLD or gone HOLD_M (what is chosen has that much to spare)
    V.th1 = Math.tan(Math.min(1.5, Math.atan(V.th) + HOLD)); V.tv1 = Math.tan(Math.min(1.5, Math.atan(V.tv) + HOLD)); V.sh1 = Math.sqrt(1 + V.th1 * V.th1); V.sv1 = Math.sqrt(1 + V.tv1 * V.tv1);
    const C1 = Math.cos(HOLD), mx = V.x - V.ex, my = V.y - V.ey, mz = V.z - V.ez, rad = V.sun ? 1 : 0;
    if (mx * mx + my * my + mz * mz > HOLD_M * HOLD_M || V.fx * V.efx + V.fy * V.efy + V.fz * V.efz < C1 || V.ux * V.eux + V.uy * V.euy + V.uz * V.euz < C1 || Math.abs(V.ph - V.eph) > V.eph * 0.01 || V.far !== V.efar || Math.abs(V.fog - V.efog) > 5 || rad) {
      V.epoch++; V.ex = V.x; V.ey = V.y; V.ez = V.z; V.efx = V.fx; V.efy = V.fy; V.efz = V.fz; V.eux = V.ux; V.euy = V.uy; V.euz = V.uz; V.eph = V.ph; V.efar = V.far; V.efog = V.fog;
    }
    // what is out of the picture may still throw its shadow into it
    const sun = CBZ.sun, R = CBZ.renderer, sc = sun && sun.shadow && sun.shadow.camera, t = sun && sun.target && sun.target.position;
    V.sun = !!(sun && sun.castShadow && R && R.shadowMap && R.shadowMap.enabled && sc && t);
    if (V.sun) { V.sx = t.x; V.sz = t.z; V.sr = Math.abs(sc.right || 110) * 1.42; }
  }
  // (a far form has its fog turned down, world/terrain_overhaul.js: it is there to be seen past the end)
  const foggy = (m) => !!(m && !Array.isArray(m) && m.fog !== false && !m.isShaderMaterial && !(m.userData && m.userData._cbzFogScaled));
  // a ball in the lens, and thick enough to see? wide: with the slack
  function seen(x, y, z, r, thick, wide, cast) {
    const dx = x - V.x, dy = y - V.y, dz = z - V.z, m = wide ? r + SLACK_M : r;
    const f = dx * V.fx + dy * V.fy + dz * V.fz;
    let hit = f > -m && f - r <= V.flim;
    if (hit) {
      const a = Math.abs(dx * V.rx + dy * V.ry + dz * V.rz), b = Math.abs(dx * V.ux + dy * V.uy + dz * V.uz);
      hit = wide ? a <= f * V.th2 + m * V.sh2 && b <= f * V.tv2 + m * V.sv2 : a <= f * V.th + m * V.sh && b <= f * V.tv + m * V.sv;
    }
    if (hit) {
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
      if (d > V.limit) return false;
      if (d <= 0.5 || thick * V.ph >= (wide ? MIN_PX * 0.85 : MIN_PX) * d) return true;
      hit = false;
    }
    return !!(cast && V.sun && Math.hypot(x - V.sx, z - V.sz) - r < V.sr);
  }

  /* ---- a pool's clusters -------------------------------------------------- */
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
  function protoOf(g, m) {
    let p = g._cbzProto;
    if (p) return p;
    // (a tree's picture card turns in its shader: what it can cover is its declared ball, world/treelod.js)
    if (m && m.userData && m.userData.cbzInstanceBounded && g.boundingSphere) { const s = g.boundingSphere, k = s.radius * 1.1547; return (g._cbzProto = { x: s.center.x, y: s.center.y, z: s.center.z, w: k, h: k, d: k }); }
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox; if (!b || !(b.max.x >= b.min.x)) return null;
    return (g._cbzProto = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2, w: b.max.x - b.min.x, h: b.max.y - b.min.y, d: b.max.z - b.min.z });
  }
  // instance i of a (column-major) matrix array, under the object's own matrix W: ball and thickness into I
  const I = { x: 0, y: 0, z: 0, r: 0, t: 0 };
  let GROW = 0;
  function inst(a, i, p, W, plain) {
    const o = i * 16;
    const sx = Math.sqrt(a[o] * a[o] + a[o + 1] * a[o + 1] + a[o + 2] * a[o + 2]), sy = Math.sqrt(a[o + 4] * a[o + 4] + a[o + 5] * a[o + 5] + a[o + 6] * a[o + 6]), sz = Math.sqrt(a[o + 8] * a[o + 8] + a[o + 9] * a[o + 9] + a[o + 10] * a[o + 10]);
    let A = p.w * sx, B = p.h * sy, D = p.d * sz;
    I.r = Math.sqrt(A * A + B * B + D * D) / 2;
    if (!(I.r > 1e-4)) { I.r = 0; return false; }
    // the middle of its three sizes: a bar is as thick as a bar, a pane as wide as a pane
    I.t = Math.max(Math.min(A, B), Math.min(Math.max(A, B), D));
    let x = a[o] * p.x + a[o + 4] * p.y + a[o + 8] * p.z + a[o + 12], y = a[o + 1] * p.x + a[o + 5] * p.y + a[o + 9] * p.z + a[o + 13], z = a[o + 2] * p.x + a[o + 6] * p.y + a[o + 10] * p.z + a[o + 14];
    if (!plain) {
      const e = W.elements, k = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      x = X; y = Y; z = Z; I.r *= k; I.t *= k;
    }
    I.x = x; I.y = y; I.z = z; I.r += GROW;
    return true;
  }
  // (an array the GPU alone holds comes back when read, core/batch.js GO_ARRAY, and that waits for the GPU: not for this)
  const held = (a) => (!a ? null : a._cbzPkIndex ? a._cbzPkArr : a._cbzGO && a._cbzGone ? null : a.array);
  const isPlain = (W) => { const e = W.elements; return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0; };
  const sameM = (a, e) => { for (let i = 0; i < 16; i++) if (a[i] !== e[i]) return false; return true; };
  const klass = (t) => { let k = 0; while (k < 6 && t >= THICK[k]) k++; return k; };

  // clusters from cells: a Map key -> [members]; ball of each from its members' balls
  function Clusters(n) { this.n = n; this.b = new Float32Array(n * 5); this.at = new Uint32Array(n + 1); this.on = new Uint8Array(n); }

  function buildPool(im, rec) {
    GROW = im.userData.packGrow || 0;
    const a = im.instanceMatrix.array, n = im.count, p = protoOf(im.geometry, im.material), W = im.matrixWorld, plain = isPlain(W);
    if (!a || !p) return false;
    const cells = new Map(), key = new Array(n);
    let live = 0;
    for (let i = 0; i < n; i++) {
      if (!inst(a, i, p, W, plain)) continue;
      const k = (Math.floor(I.x / CELL) * 73856093 ^ Math.floor(I.z / CELL) * 19349663 ^ Math.floor(I.y / (CELL * 1.5)) * 83492791) * 8 + klass(I.t);
      let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(i); key[i] = 1; live++;
    }
    const C = new Clusters(cells.size), ord = n > 65535 ? new Uint32Array(live) : new Uint16Array(live);
    let ci = 0, w = 0;
    cells.forEach(function (list) {
      let x = 0, y = 0, z = 0, t = 0; const m = list.length;
      for (let j = 0; j < m; j++) { inst(a, list[j], p, W, plain); x += I.x; y += I.y; z += I.z; if (I.t > t) t = I.t; }
      x /= m; y /= m; z /= m; let r = 0;
      for (let j = 0; j < m; j++) { inst(a, list[j], p, W, plain); const q = Math.sqrt((I.x - x) * (I.x - x) + (I.y - y) * (I.y - y) + (I.z - z) * (I.z - z)) + I.r; if (q > r) r = q; ord[w++] = list[j]; }
      C.b.set([x, y, z, r, t], ci * 5); C.at[ci + 1] = w; ci++;
    });
    rec.C = C; rec.ord = ord; rec.n = n; rec.k = -1; rec.epoch = -1;
    rec.W = plain ? null : W.elements.slice();
    return true;
  }

  /* ---- a mesh's clusters --------------------------------------------------- */
  // its triangles by cell; where the index runs in boxes of 24 corners (merged trim), by box, with the box's thickness
  function buildMesh(o, rec) {
    const g = o.geometry, P = g.attributes.position, X = g.index, R0 = g._cbzPkRaw, x = R0 ? R0.x : held(X), pa = R0 ? R0.p : held(P);
    if (!x || !pa || P.isInterleavedBufferAttribute || P.itemSize < 3) return false;
    const W = o.matrixWorld.elements, q = P.normalized ? (pa instanceof Int16Array ? 1 / 32767 : pa instanceof Uint16Array ? 1 / 65535 : pa instanceof Int8Array ? 1 / 127 : pa instanceof Uint8Array ? 1 / 255 : 1) : 1, st = P.itemSize;
    const nI = X.count - X.count % 3;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, k = Math.max(Math.hypot(W[0], W[1], W[2]), Math.hypot(W[4], W[5], W[6]), Math.hypot(W[8], W[9], W[10]));
    const ext = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * k, cell = Math.max(CELL, ext / 28) / k;      // (never more than 28 cells a side: the sea is one mesh)
    const cells = new Map();
    const C0 = [0, 0, 0], C1 = [0, 0, 0];
    const take = function (from, count) {
      C0[0] = C0[1] = C0[2] = 1e30; C1[0] = C1[1] = C1[2] = -1e30;
      for (let j = 0; j < count; j++) { const v = x[from + j] * st; for (let c = 0; c < 3; c++) { const u = pa[v + c] * q; if (u < C0[c]) C0[c] = u; if (u > C1[c]) C1[c] = u; } }
      const w = C1[0] - C0[0], h = C1[1] - C0[1], d = C1[2] - C0[2];
      const t = count > 3 ? Math.max(Math.min(w, h), Math.min(Math.max(w, h), d)) * k : 1e6;
      const key = (Math.floor((C0[0] + C1[0]) / 2 / cell) * 73856093 ^ Math.floor((C0[2] + C1[2]) / 2 / cell) * 19349663 ^ Math.floor((C0[1] + C1[1]) / 2 / cell) * 83492791) * 8 + klass(t);
      let c = cells.get(key); if (!c) cells.set(key, c = { l: [], n: 0, t: 0, x0: 1e30, y0: 1e30, z0: 1e30, x1: -1e30, y1: -1e30, z1: -1e30 });
      c.l.push(from, count); c.n += count; if (t > c.t) c.t = t;
      if (C0[0] < c.x0) c.x0 = C0[0]; if (C0[1] < c.y0) c.y0 = C0[1]; if (C0[2] < c.z0) c.z0 = C0[2]; if (C1[0] > c.x1) c.x1 = C1[0]; if (C1[1] > c.y1) c.y1 = C1[1]; if (C1[2] > c.z1) c.z1 = C1[2];
    };
    for (let i = 0; i < nI;) {
      let box = i + 36 <= nI;
      if (box) { let lo = 1e9, hi = -1; for (let j = i; j < i + 36; j++) { const v = x[j]; if (v < lo) lo = v; if (v > hi) hi = v; } box = hi - lo === 23; }
      if (box) { take(i, 36); i += 36; } else { take(i, 3); i += 3; }
    }
    if (cells.size < 2) return false;
    // THE INDEX KEEPS ITS OWN ORDER. city/collapse.js takes a struck tower's pieces out of a merged mesh by their
    // place in it (core/batch.js idxWrite). So a cluster is a list of runs in it: a box is one, and neighbours join
    const C = new Clusters(cells.size), runs = [], from = new Uint32Array(cells.size + 1);
    let ci = 0, w = 0;
    cells.forEach(function (c) {
      let last = -1;
      for (let j = 0; j < c.l.length; j += 2) {
        if (c.l[j] === last) runs[runs.length - 1] += c.l[j + 1]; else runs.push(c.l[j], c.l[j + 1]);
        last = c.l[j] + c.l[j + 1]; w += c.l[j + 1];
      }
      _v.set((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, (c.z0 + c.z1) / 2).applyMatrix4(o.matrixWorld);
      C.b.set([_v.x, _v.y, _v.z, Math.hypot(c.x1 - c.x0, c.y1 - c.y0, c.z1 - c.z0) / 2 * k + (o.userData.packGrow || 0), c.t], ci * 5); C.at[ci + 1] = w; from[ci + 1] = runs.length; ci++;
    });
    // (one that lets its arrays go: the index lives here now, not on the GPU, and shows itself only as before)
    if (g._evictable && !X._cbzGO) keepIndex(X, P, x);
    g._cbzPkRaw = null;
    rec.C = C; rec.runs = Uint32Array.from(runs); rec.from = from; rec.T = x.constructor; rec.attr = X; rec.ver = X.version; rec.pos = P; rec.pv = P.version; rec.k = -1; rec.epoch = -1;
    if (!X._cbzPkIndex) rec.src = x; else rec.src = null;
    rec.W = W.slice();
    return true;
  }

  /* A MERGED MESH'S INDEX, SEEN FROM OUTSIDE AS IT ALWAYS WAS. On a phone its
     arrays go once the GPU has them, corners and index together, and the game
     asks either one whether the mesh still has its shape (rays, cuts, the
     streamer's packing). The index is kept in JS now in place of the GPU's
     copy; anybody who asks while the corners are gone is told it is gone too.
     The renderer itself always gets it. */
  let drawing = 0;
  const INDEX = {
    configurable: true, enumerable: true,
    get: function () { const p = this._cbzPkPos; return !drawing && p && !p._cbzQ && !(p._cbzGO ? p._cbzArr : p.array) ? null : this._cbzPkArr; },
    set: function (v) { if (v) this._cbzPkArr = v; },
  };
  function keepIndex(X, P, arr) {
    if (X._cbzUploaded) { freeGL(X); X._cbzUploaded = false; }
    X._cbzPkArr = arr; X._cbzPkPos = P;
    if (!X._cbzPkIndex) { X._cbzPkIndex = true; Object.defineProperty(X, "array", INDEX); }
  }

  /* ---- which clusters, and is the buffer it has still right --------------- */
  // (the test of seen(), written out in the loop: twenty thousand of these a turn of the head)
  function mark(C, on, wide, cast) {
    const b = C.b, at = C.at, n = C.n, X = V.x, Y = V.y, Z = V.z, fx = V.fx, fy = V.fy, fz = V.fz, rx = V.rx, ry = V.ry, rz = V.rz, ux = V.ux, uy = V.uy, uz = V.uz;
    const th = wide ? V.th2 : V.th1, sh = wide ? V.sh2 : V.sh1, tv = wide ? V.tv2 : V.tv1, sv = wide ? V.sv2 : V.sv1, M = wide ? SLACK_M : HOLD_M, px = V.ph / (wide ? MIN_PX * 0.85 : MIN_PX), lim = V.limit, flim = V.flim, sun = cast && V.sun;
    let k = 0, ok = 1;
    for (let i = 0, o = 0; i < n; i++, o += 5) {
      const r = b[o + 3], m = r + M, dx = b[o] - X, dy = b[o + 1] - Y, dz = b[o + 2] - Z, f = dx * fx + dy * fy + dz * fz;
      let hit = 0;
      if (f > -m && f - m <= flim) {
        const a = dx * rx + dy * ry + dz * rz, c = dx * ux + dy * uy + dz * uz, A = f * th + m * sh, B = f * tv + m * sv;
        if (a <= A && a >= -A && c <= B && c >= -B) { const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - m; if (d <= 0.5 || (b[o + 4] * px >= d && d <= lim)) hit = 1; }
      }
      if (!hit && sun && Math.hypot(b[o] - V.sx, b[o + 2] - V.sz) - r < V.sr) hit = 1;
      if (wide) on[i] = hit; else if (hit && !on[i]) ok = 0;
      if (hit) k += at[i + 1] - at[i];
    }
    S.clusters += n;
    return wide || ok ? k : -k;
  }
  function choose(rec, cast) {
    if (rec.epoch === V.epoch && rec.lim === V.limit && rec.flim === V.flim) return rec.need;
    rec.epoch = V.epoch; rec.lim = V.limit; rec.flim = V.flim;
    const C = rec.C, r = mark(C, C.on, false, cast), need = Math.abs(r);
    rec.need = need;
    if (!need) return 0;
    let ok = rec.k >= 0 && r > 0;
    if (ok && rec.k > need * 2 + 600) { if (++rec.fat > 12) ok = false; } else rec.fat = 0;      // (much more in it than the lens holds, for a while: pack it again)
    if (!ok) { rec.want = mark(C, C.on, true, cast); rec.k = -1; rec.fat = 0; }
    return need;
  }
  function freeGL(attr) {
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext(), M = self.__cbzGLAttr, K = M && gl && M.get(gl);      // (three's own keeper of buffers)
    if (K && K.remove) { try { K.remove(attr); } catch (e) {} }
  }
  // a buffer for n items; grown by half again, the old one given back
  function room(rec, slot, n, size, T, Attr) {
    let a = rec[slot];
    if (a && a.array.length >= n * size && a.array.constructor === T) return a;
    if (a) freeGL(a);
    a = rec[slot] = new Attr(new T(Math.max(16, Math.ceil(n * 1.4)) * size), size);
    a.setUsage(THREE.DynamicDrawUsage); a._cbzPack = true;
    return a;
  }
  function sent(a, n) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; S.bytes += n * a.array.BYTES_PER_ELEMENT; S.repacks++; }

  // what a pool carries per instance besides three's own two (a pinned picture, a tile): the same picks, in the same order
  function extras(rec, im, pick, n) {
    rec.xv = 0;
    for (const k of rec.x) {
      const q = im.geometry.attributes[k], sz = q.itemSize, src = q.array, out = room(rec, "x_" + k, n, sz, src.constructor, THREE.InstancedBufferAttribute), d = out.array;
      out.normalized = q.normalized; if (q.gpuType !== undefined) out.gpuType = q.gpuType; rec.xv += q.version;
      for (let w = 0; w < n; w++) { const u = pick[w] * sz, v = w * sz; for (let e = 0; e < sz; e++) d[v + e] = src[u + e]; }
      sent(out, n * sz);
    }
  }
  let picks = new Uint32Array(1024);
  const pickRoom = (n) => { if (picks.length < n) picks = new Uint32Array(n * 2); return picks; };
  function gather(rec, im) {
    const C = rec.C, ord = rec.ord, n = rec.want, src = im.instanceMatrix.array, col = im.instanceColor, out = room(rec, "m", n, 16, Float32Array, THREE.InstancedBufferAttribute), d = out.array;
    const ca = col && col.array, cs = col ? col.itemSize : 0, co = ca ? room(rec, "c", n, cs, ca.constructor, THREE.InstancedBufferAttribute) : null;
    if (co) co.normalized = col.normalized;
    let w = 0;
    for (let i = 0; i < C.n; i++) {
      if (!C.on[i]) continue;
      for (let j = C.at[i]; j < C.at[i + 1]; j++, w++) {
        const s = ord[j] * 16, t = w * 16; for (let e = 0; e < 16; e++) d[t + e] = src[s + e];
        if (co) { const u = ord[j] * cs, v = w * cs; for (let e = 0; e < cs; e++) co.array[v + e] = ca[u + e]; }
      }
    }
    sent(out, w * 16); if (co) sent(co, w * cs);
    if (rec.x) { const P = pickRoom(w); let z = 0; for (let i = 0; i < C.n; i++) if (C.on[i]) for (let j = C.at[i]; j < C.at[i + 1]; j++) P[z++] = ord[j]; extras(rec, im, P, w); }
    rec.k = w; rec.cv = col ? col.version : -1;
  }
  function gatherIndex(rec) {
    const C = rec.C, n = rec.want, src = rec.attr._cbzPkIndex ? rec.attr._cbzPkArr : rec.src, R = rec.runs, out = room(rec, "i", n, 1, rec.T, THREE.BufferAttribute), d = out.array;
    let w = 0;
    for (let i = 0; i < C.n; i++) if (C.on[i]) for (let j = rec.from[i]; j < rec.from[i + 1]; j += 2) {
      const a = R[j], m = R[j + 1];
      if (m > 200) { d.set(src.subarray(a, a + m), w); w += m; } else for (let e = 0; e < m; e++) d[w++] = src[a + e];
    }
    sent(out, w); rec.k = w;
  }
  // each instance on its own, no clusters. fresh: its owner has written since
  function gatherEach(rec, im, fresh) {
    GROW = im.userData.packGrow || 0;
    const a = im.instanceMatrix.array, n = im.count, p = protoOf(im.geometry, im.material), W = im.matrixWorld, plain = isPlain(W), cast = im.castShadow, P = pickRoom(n);
    let w = 0;
    for (let i = 0; i < n; i++) if (inst(a, i, p, W, plain) && seen(I.x, I.y, I.z, I.r, I.t, true, cast)) P[w++] = i;
    let same = !fresh && rec.k === w && rec.pk && rec.pk.length >= w;
    for (let i = 0; same && i < w; i++) if (rec.pk[i] !== P[i]) same = false;
    if (same || !w) { rec.k = w; return w; }      // (the same ones, as they were: the buffer stands)
    if (!rec.pk || rec.pk.length < w) rec.pk = new Uint32Array(Math.ceil(w * 1.4)); rec.pk.set(P.subarray(0, w));
    const col = im.instanceColor, ca = col && col.array, cs = col ? col.itemSize : 0, out = room(rec, "m", w, 16, Float32Array, THREE.InstancedBufferAttribute), d = out.array, co = ca ? room(rec, "c", w, cs, ca.constructor, THREE.InstancedBufferAttribute) : null;
    if (co) co.normalized = col.normalized;
    for (let v = 0; v < w; v++) {
      const s = P[v] * 16, t = v * 16; for (let e = 0; e < 16; e++) d[t + e] = a[s + e];
      if (co) { const u = P[v] * cs, y = v * cs; for (let e = 0; e < cs; e++) co.array[y + e] = ca[u + e]; }
    }
    sent(out, w * 16); if (co) sent(co, w * cs); if (rec.x) extras(rec, im, P, w);
    rec.cv = col ? col.version : -1; rec.k = w;
    return w;
  }

  /* ---- what may be divided ------------------------------------------------- */
  const NOOP = THREE.Object3D.prototype.onBeforeRender;
  // (a shader that moves its corners can put them anywhere: core/instcull.js reads it for that)
  const okMat = (m) => { const f = THREE.InstancedMesh.cbzCull && THREE.InstancedMesh.cbzCull.materialOk; return !m || !Array.isArray(m) && (f ? f(m) : !(m.isShaderMaterial || m.isRawShaderMaterial || m.displacementMap)); };
  // (null: it can be divided. A word: why not)
  function why(o) {
    const g = o.geometry, u = o.userData;
    if (!g) return "no geometry";
    if (u && u.packAll) return "asked to be left whole";
    if (o.onBeforeRender !== NOOP) return "places itself as it is drawn";
    if (!okMat(o.material) && !(u && u.packGrow > 0)) return "its shader moves its corners";
    if (g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length) return "morphs";
    if (o.isInstancedMesh) {
      if (o.morphTexture || !o.instanceMatrix || !o.instanceMatrix.array || !g.attributes.position) return "no matrices";
      // (what else it carries per instance goes along, if the geometry is this pool's alone)
      for (const k in g.attributes) { const q = g.attributes[k]; if (q.isInstancedBufferAttribute && (q.meshPerAttribute !== 1 || !q.array || (g._cbzPoolOf && g._cbzPoolOf !== o))) return "carries " + k + " per instance, and shares it"; }
      return null;
    }
    return !o.isMesh || o.isSkinnedMesh || o.isBatchedMesh || g.isInstancedBufferGeometry ? "not a plain mesh" : !g.index ? "no index" : !g.attributes.position ? "no corners" : g.groups && g.groups.length ? "several materials" : null;
  }
  const fit = (o) => why(o) === null;

  /* ---- the renderer asks: false = draw it (as handed back), true = leave it out */
  const swapped = [];
  let spent = 0, divided = 0;
  /* A MERGED MESH LETS GO OF ITS ARRAYS WHEN THE GPU HAS THEM (core/batch.js,
     a phone's memory), and that is the first time it is drawn by anybody: the
     load's own warm-up frame, a CCTV feed, or a frame that had no time left to
     divide it. Without them it can never be divided. (In the page that was
     450,000 triangles of downtown; a stand-in renderer that uploads nothing
     never showed it.) So they are held from here, before that upload, until
     its turn comes: a few milliseconds of them a frame, drawn or not. */
  const waiting = [];
  function hold(o, g) {
    if (g._cbzPkRaw || g._cbzPackNo || g._cbzPk) return;
    const x = held(g.index), p = held(g.attributes.position); if (!x || !p) return;
    if (!g.boundingBox) g.computeBoundingBox();
    g._cbzPkRaw = { x: x, p: p }; waiting.push(o);
  }
  function build(o, g) {
    const t0 = performance.now(), rec = { o: o, C: null, k: -1, fat: 0, want: 0, epoch: -1, lim: 0, flim: 0, need: 0 };
    const ok = buildMesh(o, rec); g._cbzPkRaw = null;
    if (ok) { g._cbzPk = rec; g.addEventListener("dispose", gone); S.built++; } else g._cbzPackNo = true;
    const ms = performance.now() - t0; S.buildMs += ms; spent += ms;
    return ok ? rec : null;
  }
  function takeTurns() {
    for (let i = 0; waiting.length && spent < MESH_MS; i++) {
      const o = waiting.shift(), g = o.geometry;
      if (!g || !g._cbzPkRaw) continue;
      if (!o.parent || g._cbzPk) { g._cbzPkRaw = null; continue; }      // (gone meanwhile)
      build(o, g);
    }
  }
  const phone = () => { const v = CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK; return !!v && v !== "0" && (CBZ.deviceClass === "phone" || v === "all"); };
  function pack(o, cam) {
    if (!o.isMesh) return false;
    if (!V.on || cam !== V.cam) {
      const g = o.geometry, X = g && g.index;
      if (X && X.count >= MESH_MIN * 3 && !o.isInstancedMesh && !g._cbzPk && !g._cbzPackNo && !g._cbzPkRaw && phone() && fit(o)) hold(o, g);
      return false;
    }
    S.asked++;
    if (o.isInstancedMesh) return packPool(o);
    const g = o.geometry, X = g.index, n = X ? X.count : 0;
    // small and whole: is there a pixel of it?
    if (n < MESH_MIN * 3 || g._cbzPackNo) return tiny(o, g);
    let rec = g._cbzPk;
    // (its owner draws part of it himself: his range, his business)
    if (g.drawRange && (g.drawRange.count !== Infinity || g.drawRange.start)) { if (rec) { drop(rec); rec.k = -1; } return tiny(o, g); }
    // (its corners were written again: measure once more; a mesh that keeps bending is left whole. A merged
    // one, core/batch.js, only ever has pieces hidden or its arrays brought back)
    if (rec && !g._evictable && rec.pv !== g.attributes.position.version) { drop(rec); g._cbzPk = rec = null; g._cbzMoves = (g._cbzMoves || 0) + 1; if (g._cbzMoves > 2) g._cbzPackNo = true; if (g._cbzPackNo) return tiny(o, g); }
    // (pieces taken out of a merged one, or put back: the same clusters, gathered again)
    if (rec && rec.attr === X && X._cbzPkIndex && rec.ver !== X.version) { rec.ver = X.version; rec.k = -1; }
    if (rec && (rec.attr !== X || rec.ver !== X.version || rec.pos !== g.attributes.position || rec.o !== o)) { if (rec.o !== o) { g._cbzPackNo = true; drop(rec); g._cbzPk = null; return tiny(o, g); } drop(rec); rec = g._cbzPk = null; }      // (shared by two meshes: each needs its own order)
    if (!rec) {
      if (!fit(o)) { g._cbzPackNo = true; return tiny(o, g); }
      if (!g._cbzPkRaw && (!held(X) || !held(g.attributes.position))) return tiny(o, g);
      if (spent >= MESH_MS) { hold(o, g); return tiny(o, g); }
      rec = build(o, g); if (!rec) return tiny(o, g);
    } else if (!sameM(rec.W, o.matrixWorld.elements)) { moveMesh(rec, o); }
    S.meshes++; S.whole += n / 3; V.limit = 1e9; V.flim = foggy(o.material) ? V.fog : 1e9;
    if (!choose(rec, o.castShadow)) { S.skipped++; return true; }
    if (rec.k < 0) gatherIndex(rec);
    S.sent += rec.k / 3;
    swapped.push(1, g, rec.attr, rec);
    g.index = rec.i; g.drawRange.count = rec.k;
    return false;
  }
  // a boat's deck moves: its clusters go with it
  const _m4 = new THREE.Matrix4(), _m5 = new THREE.Matrix4();
  function moveMesh(rec, o) {
    _m4.fromArray(rec.W).invert(); _m5.multiplyMatrices(o.matrixWorld, _m4);
    const b = rec.C.b; for (let i = 0; i < b.length; i += 5) { _v.set(b[i], b[i + 1], b[i + 2]).applyMatrix4(_m5); b[i] = _v.x; b[i + 1] = _v.y; b[i + 2] = _v.z; }
    rec.W = o.matrixWorld.elements.slice(); rec.k = -1; rec.epoch = -1;
  }
  function tiny(o, g) {
    const s = g.boundingSphere, reach = o.userData && o.userData.packReach;
    if (reach && s && _v.copy(s.center).applyMatrix4(o.matrixWorld).distanceTo(_v2.set(V.x, V.y, V.z)) - s.radius > reach) { S.skipped++; return true; }
    if (!s || !(s.radius > 0) || s.radius > 40 || o.isSkinnedMesh || (o.userData && o.userData.packAll)) return false;
    const e = o.matrixWorld.elements, kx = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]), ky = Math.sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]), kz = Math.sqrt(e[8] * e[8] + e[9] * e[9] + e[10] * e[10]), r = s.radius * Math.max(kx, ky, kz);
    const c = s.center, dx = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12] - V.x, dy = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13] - V.y, dz = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14] - V.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r; if (d < 8) return false;
    if (dx * V.fx + dy * V.fy + dz * V.fz - r > V.fog && foggy(o.material)) { S.skipped++; return true; }
    // (a sign seen from behind: one flat face, one side of it, and it looks the other way. It was a draw all the
    // same. Its front is local +z, mirrored or not: three turns the winding with the matrix)
    if (g.type === "PlaneGeometry" && o.material && o.material.side === 0 && s.center.z === 0 && okMat(o.material) && dx * e[8] + dy * e[9] + dz * e[10] > 0) { S.skipped++; return true; }
    let small = r * 2 * V.ph < TUNE.small * d;
    if (!small && d > 20) { const p = protoOf(g, o.material); if (p) { const A = p.w * kx, B = p.h * ky, D = p.d * kz; small = Math.max(Math.min(A, B), Math.min(Math.max(A, B), D)) * V.ph < TUNE.thin * d; } }
    if (small) S.skipped++;
    return small;
  }
  function packPool(im) {
    let rec = im._cbzPk;
    if (rec === null) return false;
    if (rec === undefined) {
      if (!fit(im)) { im._cbzPk = null; return false; }
      im._cbzPk = rec = { C: null, k: -1, fat: 0, want: 0, ver: -1, cv: -1, runs: 0, last: -99, n: -1, W: undefined, xv: 0, epoch: -1, lim: 0, flim: 0, need: 0, pk: null, tri: tris(im.geometry) };
      im.addEventListener("dispose", gone);
      for (const k in im.geometry.attributes) if (im.geometry.attributes[k].isInstancedBufferAttribute) { (rec.x || (rec.x = [])).push(k); im.geometry._cbzPoolOf = im; }
    }
    if (!im.count) return true;
    if (im.boundingSphere === null) im.computeBoundingSphere();      // (three sorts by it, and rays start with it: measured on the whole pool, before the swap)
    const M = im.instanceMatrix, ver = M.version;
    S.whole += im.count * rec.tri;
    // (drawDist: how far its owner wants it seen. The pool is judged by its nearest corner, core/instcull.js; here each cluster is)
    V.limit = Math.min(im.userData.packFar ? V.far : 1e9, im.userData.drawDist || 1e9); V.flim = foggy(im.material) ? V.fog : 1e9;
    const moved = rec.W ? !sameM(rec.W, im.matrixWorld.elements) : rec.W === undefined || !isPlain(im.matrixWorld);
    const fresh = moved || ver !== rec.ver || rec.n !== im.count;
    if (fresh) { rec.runs = V.frame - rec.last <= 12 ? rec.runs + 1 : 1; rec.last = V.frame; }
    else if (rec.runs && V.frame - rec.last > 90) rec.runs = 0;
    const few = im.count <= FEW;
    if (few || rec.runs >= HOT_AFTER || ((fresh || !rec.C) && (divided >= DIVIDE || spent >= MESH_MS))) {
      S.hot++;
      let q = 0; if (rec.x) for (const k of rec.x) q += im.geometry.attributes[k].version;
      const dressed = (im.instanceColor && rec.cv !== im.instanceColor.version) || (rec.x && q !== rec.xv);
      if (fresh || rec.C || dressed || rec.epoch !== V.epoch || rec.lim !== V.limit || rec.flim !== V.flim) {
        gatherEach(rec, im, fresh || !!rec.C || dressed);
        rec.C = null; rec.ver = ver; rec.n = im.count; rec.W = isPlain(im.matrixWorld) ? null : im.matrixWorld.elements.slice();
        rec.epoch = V.epoch; rec.lim = V.limit; rec.flim = V.flim;
      }
      if (!rec.k) { S.skipped++; return true; }
    } else {
      if (fresh || !rec.C) {
        const t0 = performance.now(); divided++;
        if (!buildPool(im, rec)) { im._cbzPk = null; return false; }
        const ms = performance.now() - t0; rec.ver = ver; S.built++; S.buildMs += ms; spent += ms;
        const tr = CBZ.drawPack.trace; if (tr) { const k = (im.name || (im.material && im.material.name) || "pool") + " of " + im.count; tr[k] = (tr[k] || 0) + 1; }      // (tools: who makes it divide again)
      }
      S.pools++;
      if (im.instanceColor && rec.cv !== im.instanceColor.version) rec.k = -1;
      if (rec.x) { let q = 0; for (const k of rec.x) q += im.geometry.attributes[k].version; if (q !== rec.xv) rec.k = -1; }
      if (!choose(rec, im.castShadow)) { S.skipped++; return true; }
      if (rec.k < 0) gather(rec, im);
    }
    S.sent += rec.k * rec.tri;
    swapped.push(0, im, M, im.instanceColor, im.count);
    im.instanceMatrix = rec.m; if (im.instanceColor) im.instanceColor = rec.c; im.count = rec.k;
    if (rec.x) for (const k of rec.x) { im.geometry._cbzPoolOf = im; const A = im.geometry.attributes; swapped.push(2, A, k, A[k], rec); A[k] = rec["x_" + k]; }
    return false;
  }
  const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  function drop(rec) { for (const k of ["m", "c", "i"].concat(rec.x ? rec.x.map((q) => "x_" + q) : [])) if (rec[k]) { freeGL(rec[k]); rec[k] = null; } }

  function gone(e) { const o = e.target, rec = o._cbzPk; if (rec) { drop(rec); rec.k = -1; rec.pk = null; if (!rec.C) rec.epoch = -1; } if (o.geometry && o.geometry._cbzPoolOf === o) o.geometry._cbzPoolOf = null; }

  function putBack() {
    for (let i = 0; i < swapped.length;) {
      if (swapped[i] === 0) { const im = swapped[i + 1]; im.instanceMatrix = swapped[i + 2]; im.instanceColor = swapped[i + 3]; im.count = swapped[i + 4]; i += 5; }
      else if (swapped[i] === 2) { swapped[i + 1][swapped[i + 2]] = swapped[i + 3]; i += 5; }
      else { const g = swapped[i + 1]; g.index = swapped[i + 2]; g.drawRange.count = Infinity; i += 4; }
    }
    swapped.length = 0;
  }

  /* ---- one frame ------------------------------------------------------------ */
  // Gang City and Frontier. The disaster island (survival) and the prison (escape) merge their world the same
  // way and draw it with the same camera; until they have been seen in the page they are asked for by name:
  // ?cfg_DRAW_PACK_MODES=survival,escape. (The war has pools and rules of its own, src/battle/massdraw.js.)
  const wanted = () => { const m = CBZ.game && CBZ.game.mode; return !!m && phone() && (m === "city" || String(CBZ.CONFIG.DRAW_PACK_MODES || "").split(",").indexOf(m) >= 0); };
  function begin(cam) {
    if (!cam || cam !== CBZ.camera || cam.isArrayCamera || !cam.isPerspectiveCamera || !wanted()) return false;
    if (cam.parent === null) cam.updateMatrixWorld();
    V.on = true; V.cam = cam; V.frame++; spent = divided = 0; lens(cam); takeTurns();
    S.frame = V.frame; S.asked = S.skipped = S.pools = S.meshes = S.hot = S.clusters = S.repacks = S.bytes = S.sent = S.whole = 0;
    return true;
  }
  function end() { V.on = false; V.cam = null; putBack(); }
  self.__cbzPack = pack;
  CBZ.drawPack = { tune: TUNE, begin: begin, end: end, pack: pack, why: why, stats: function () { return Object.assign({}, S); }, view: V };

  // round the renderer's own frame. A picture taken inside it (a mirror) gets the whole of everything
  function wrap(R) {
    if (!R || R._cbzPackWrap || !R.render || R.isWebGPURenderer) return;
    R._cbzPackWrap = true;
    const draw = R.render;
    R.render = function (scene, cam) {
      drawing++;
      try { return frame.call(this, scene, cam, arguments); } finally { drawing--; }
    };
    function frame(scene, cam, args) {
      if (V.on || scene !== CBZ.scene || !begin(cam)) {
        if (!V.on) return draw.apply(this, args);
        const keep = swapped.slice(), c = V.cam; putBack(); V.on = false;
        try { return draw.apply(this, args); } finally { V.on = true; V.cam = c; again(keep); }
      }
      try { return draw.apply(this, args); } finally { end(); }
    }
  }
  function again(L) {
    for (let i = 0; i < L.length;) {
      if (L[i] === 0) { const im = L[i + 1], rec = im._cbzPk; im.instanceMatrix = rec.m; if (im.instanceColor) im.instanceColor = rec.c; im.count = rec.k; for (let j = 0; j < 5; j++) swapped.push(L[i + j]); i += 5; }
      else if (L[i] === 2) { L[i + 1][L[i + 2]] = L[i + 4]["x_" + L[i + 2]]; for (let j = 0; j < 5; j++) swapped.push(L[i + j]); i += 5; }
      else { const g = L[i + 1], rec = L[i + 3]; g.index = rec.i; g.drawRange.count = rec.k; for (let j = 0; j < 4; j++) swapped.push(L[i + j]); i += 4; }
    }
  }
  wrap(CBZ.renderer);
})();

/* ============================================================
   city/facades/estate_kit.js — THE GEOMETRY OF A GREAT HOUSE.

   What the box vocabulary (city/facades/house_parts.js) cannot say: a moulding
   with a profile that turns a corner in a mitre, a pitched plane, a turned
   baluster, a round tower, a canted bay, an arch. A house, its garage and its
   garden walls draw into one Sheet and come out as ONE mesh in ONE material.

   THE MATERIAL (EK.material) is a Lambert with the masonry, roofing, boarding
   and paving in one canvas atlas, drawn here once. A vertex says which layer
   it is through its uv: v carries layer * 256, so everything downstream that
   copies position, normal, uv and colour (city/collapse.js cutting a falling
   house) keeps the look without knowing about it.

   THE SHEET works in frames: a along, b up, c out. S.face(f) puts the frame on
   a facade face (a = the face's t, c = metres off the wall plane), S.at(...)
   anywhere. A frame may be mirrored; the sheet keeps the winding right.

   Every colour is a hex as the rest of the city writes them.
============================================================ */
(function () {
  "use strict";
  const C = window.CBZ, THREE = window.THREE;
  if (!C || !THREE) return;
  const EK = C.greatHouse = {};
  const PHONE = C.deviceClass === "phone", SMALL = !!C.isMobileDevice;
  const ARCH = PHONE ? 5 : 10;      // steps of an arched head: the hole, the sash and the surround share them
  EK.lite = PHONE;

  /* ---- THE LAYERS: name -> [index, metres across, metres up] ----------------- */
  const LAY = EK.LAY = {}, NAMES = [];
  const layer = function (name, w, h) { LAY[name] = { i: NAMES.length, w: w, h: h }; NAMES.push(name); };
  layer("plain", 2, 2);            // painted joinery, dressed stone, iron
  layer("stucco", 3, 3);
  layer("ashlar", 2.4, 1.6);       // 0.8 x 0.4 m blocks
  layer("brick", 1.8, 1.2);        // 225 x 75 mm gauge
  layer("rubble", 2.4, 2.4);       // fieldstone
  layer("slate", 2.4, 2.4);        // 0.2 m to the weather
  layer("tile", 2.16, 2.4);        // barrel clay tile
  layer("shingle", 2.24, 2.24);    // cedar
  layer("clap", 2.4, 2.4);         // clapboard, 0.15 m lap
  layer("wood", 1.6, 0.8);         // grain along u
  layer("boards", 1.2, 1.2);       // 0.2 m planks, grain along u
  layer("gravel", 1.2, 1.2);
  layer("flags", 2.4, 2.4);        // stone paving
  layer("leaf", 1.1, 1.1);         // ivy, box
  layer("log", 3, 1.8);            // 0.3 m logs
  layer("seam", 1.8, 1.8);         // standing-seam metal
  layer("scale", 1.2, 0.96);       // fish-scale shingle
  layer("slab", 2.4, 2.4);         // large sawn stone panels, 1.2 x 0.6
  layer("setts", 1.2, 1.2);        // granite setts
  layer("adobe", 3, 3);
  layer("glaze", 1, 1);            // a painted window: one repeat is the whole of it, drapes and the room behind
  layer("glassw", 1, 1);           // the same for a wall of glass
  layer("louvre", 1, 1);           // a shutter's leaf: one repeat is the whole of it, stiles, rails and slats
  layer("dentil", 1.2, 0.12);      // a course of dentils, five to the repeat, as tall as it is

  function hash(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const mod = (a, n) => ((a % n) + n) % n;
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // one tiling fbm, 128 x 128, read at any whole frequency
  let _nz = null;
  function noiseTile() {
    if (_nz) return _nz;
    const N = 128, A = _nz = new Float32Array(N * N);
    for (let o = 0, per = 8, amp = 0.55; o < 4; o++, per *= 2, amp *= 0.55) {
      const L = new Float32Array(per * per);
      for (let j = 0; j < per; j++) for (let i = 0; i < per; i++) L[j * per + i] = hash(i, j, 911 + o) - 0.5;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = x / N * per, v = y / N * per, i = u | 0, j = v | 0, i1 = (i + 1) % per, j1 = (j + 1) % per;
        let f = u - i, g = v - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
        const p = L[j * per + i], q = L[j * per + i1], r = L[j1 * per + i], s = L[j1 * per + i1];
        A[y * N + x] += amp * (p + (q - p) * f + (r + (s - r) * f - p - (q - p) * f) * g);
      }
    }
    return A;
  }
  // -0.5..0.5, tiling when fu and fv are whole
  function nz(u, v, fu, fv) {
    const A = _nz, x = mod(u * fu, 1) * 128, y = mod(v * (fv || fu), 1) * 128, i = x | 0, j = y | 0, i1 = (i + 1) & 127, j1 = (j + 1) & 127, f = x - i, g = y - j;
    const p = A[j * 128 + i], q = A[j * 128 + i1], r = A[j1 * 128 + i], s = A[j1 * 128 + i1];
    return p + (q - p) * f + (r + (s - r) * f - p - (q - p) * f) * g;
  }
  // nearest and second-nearest of a jittered lattice of n x m points: [d1, d2, id]
  const VO = [0, 0, 0];
  function voronoi(u, v, n, m, salt) {
    const x = u * n, y = v * m, i = Math.floor(x), j = Math.floor(y);
    let a = 9, b = 9, id = 0;
    for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
      const ci = mod(i + p, n), cj = mod(j + q, m), dx = i + p + 0.15 + 0.7 * hash(ci, cj, salt) - x, dy = j + q + 0.15 + 0.7 * hash(ci, cj, salt + 1) - y, d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; id = cj * n + ci; } else if (d < b) b = d;
    }
    VO[0] = Math.sqrt(a); VO[1] = Math.sqrt(b); VO[2] = id;
    return VO;
  }
  // what a course of units looks like: joints of j metres in cells of cw x ch
  function course(u, v, w, h, cw, ch, off, jit, j) {
    const y = v * h, r = Math.floor(y / ch), fy = y / ch - r, n = Math.round(w / cw), x = u * n + (r & 1 ? off : 0);
    let i = Math.floor(x), lo = i + jit * (hash(mod(i, n), r, 5) - 0.5), hi = i + 1 + jit * (hash(mod(i + 1, n), r, 5) - 0.5);
    if (x < lo) { i--; hi = lo; lo = i + jit * (hash(mod(i, n), r, 5) - 0.5); } else if (x >= hi) { i++; lo = hi; hi = i + 1 + jit * (hash(mod(i + 1, n), r, 5) - 0.5); }
    const ex = Math.min(x - lo, hi - x) * cw, ey = Math.min(fy, 1 - fy) * ch, e = Math.min(ex, ey);
    CO.e = e; CO.fy = fy; CO.id = hash(mod(i, n), r, 77); CO.id2 = hash(mod(i, n), r, 78); CO.fx = (x - lo) / (hi - lo); CO.ex = ex; CO.k = ss(j * 0.5, j * 1.6, e);
    return CO;
  }
  const CO = { e: 0, fy: 0, fx: 0, id: 0, id2: 0, ex: 0, k: 0 };
  // PAINT[name](u, v): light (0.5 = the tint as it is), height, warmth (-0.25..0.25)
  let LUM = 0, HT = 0, W = 0, LEAVES = null;
  const put = (l, h) => { LUM = l; HT = h; }, warm = (k) => { W = k; };
  const PAINT = {
    plain(u, v) { put(0.5 + nz(u, v, 2) * 0.045 + nz(u, v, 9) * 0.02, 0.5 + nz(u, v, 6) * 0.05); },
    stucco(u, v) { const a = nz(u, v, 1), b = nz(u, v, 7), c = nz(u, v, 3, 2); put(0.5 + a * 0.08 + b * 0.05 + c * 0.05, 0.5 + b * 0.35 + c * 0.25); },
    adobe(u, v) { const a = nz(u, v, 1), b = nz(u, v, 5), c = nz(u, v, 14, 3); put(0.5 + a * 0.12 + b * 0.07 + c * 0.05, 0.5 + a * 0.5 + b * 0.4); warm(a * 0.05); },
    ashlar(u, v) { const c = course(u, v, 2.4, 1.6, 0.8, 0.4, 0.5, 0, 0.009), n = nz(u, v, 8), m = nz(u, v, 2); put((0.5 + (c.id - 0.5) * 0.075 + n * 0.06 + m * 0.05) * (0.66 + 0.34 * c.k), 0.15 + 0.7 * c.k + n * 0.1); warm((c.id2 - 0.5) * 0.045); },
    slab(u, v) { const c = course(u, v, 2.4, 2.4, 1.2, 0.6, 0.5, 0, 0.005), n = nz(u, v, 1, 10), m = nz(u, v, 3, 24); put((0.5 + (c.id - 0.5) * 0.06 + n * 0.09 + m * 0.05) * (0.6 + 0.4 * c.k), 0.2 + 0.6 * c.k); warm((c.id2 - 0.5) * 0.04); },
    brick(u, v) { const c = course(u, v, 1.8, 1.2, 0.225, 0.075, 0.5, 0, 0.010), n = nz(u, v, 12), d = c.id > 0.86 ? -0.13 : 0; put(0.5 + (c.id - 0.5) * 0.2 + d + n * 0.12, 0.05 + 0.8 * c.k + n * 0.08); warm((c.id2 - 0.5) * 0.14); },
    rubble(u, v) { const w = 0.018, V = voronoi(u + nz(u, v, 3) * w, v + nz(v, u, 3) * w, 6, 9, 31), e = V[1] - V[0], k = ss(0.05, 0.2, e), n = nz(u, v, 8), id = hash(V[2], 3, 9); put(0.5 + (id - 0.5) * 0.26 + n * 0.16, 0.05 + k * (0.7 + (id - 0.5) * 0.2) + n * 0.18); warm((hash(V[2], 5, 9) - 0.4) * 0.16); },
    slate(u, v) { const c = course(u, v, 2.4, 2.4, 0.3, 0.2, 0.5, 0.25, 0.006), n = nz(u, v, 8, 5), lap = ss(0.0, 0.07, 1 - c.fy), butt = ss(0, 0.06, c.fy); put((0.5 + (c.id - 0.5) * 0.24 + n * 0.11) * (0.55 + 0.45 * Math.min(ss(0, 0.012, c.ex), lap)) * (0.86 + 0.14 * butt), 0.75 - 0.5 * c.fy); warm((c.id2 - 0.5) * 0.1); },
    tile(u, v) {
      const x = u * 9, i = Math.floor(x), f = x - i - 0.5, y = v * 6, a = Math.abs(f), cover = a < 0.33, yy = y + (cover ? 0 : 0.5), j = Math.floor(yy), fy = yy - j, id = hash(mod(i, 9), mod(j, 6) + (cover ? 0 : 20), 41);
      const n = nz(u, v, 7), w = cover ? 0.30 + 0.03 * (1 - fy) : 0.2;
      const h = cover ? 0.42 + 0.55 * Math.sqrt(Math.max(0, 1 - (f / 0.34) * (f / 0.34))) : 0.05;
      const edge = cover ? 1 - 0.5 * ss(w - 0.07, w + 0.03, a) : 0.42 + 0.16 * ss(0.33, 0.5, a);
      put((0.55 + (id - 0.5) * 0.24 + n * 0.12) * edge * (1 - 0.42 * ss(0.9, 1, fy)), h + (1 - fy) * 0.12); warm((hash(id * 9999, 2, 2) - 0.5) * 0.16);
    },
    shingle(u, v) { const c = course(u, v, 2.24, 2.24, 0.16, 0.14, 0.5, 0.6, 0.006), g = nz(u, v, 30, 3), lap = ss(0, 0.1, 1 - c.fy); put((0.5 + (c.id - 0.5) * 0.26 + g * 0.16) * (0.5 + 0.5 * Math.min(ss(0, 0.01, c.ex), lap)), 0.8 - 0.55 * c.fy); warm((c.id2 - 0.5) * 0.12); },
    scale(u, v) {
      // a course of round-tailed shingles over the one below it
      const n = 8, m = 8; let y = v * m, r = Math.floor(y), f = y - r, best = 0, sh = 1, id = 0;
      for (let k = 1; k >= 0; k--) {
        const rr = r + k, x = u * n + (mod(rr, 2) ? 0.5 : 0), i = Math.floor(x), fx = x - i - 0.5, fy = y - rr;            // fy: above this course's line (-1..1)
        const top = -0.5 + (0.5 - Math.sqrt(Math.max(0, 0.25 - fx * fx))) * 1.2;                                           // its round tail hangs below the line
        if (fy >= top - 0.0) { best = 0.35 + 0.4 * (1 - (fy - top) / 2); sh = ss(0, 0.14, fy - top); id = hash(mod(i, n), mod(rr, m), 61); if (k) break; }
      }
      const g = nz(u, v, 12, 4); put((0.5 + (id - 0.5) * 0.14 + g * 0.08) * (0.62 + 0.38 * sh), best);
    },
    clap(u, v) { const y = v * 16, r = Math.floor(y), f = y - r, g = nz(u, v, 2, 40), j = hash(r, 1, 21), jd = Math.abs(mod(u - j + 0.5, 1) - 0.5) * 2.4; put((0.5 + g * 0.05 + (hash(r, 2, 21) - 0.5) * 0.03) * (0.5 + 0.5 * ss(0, 0.1, 1 - f)) * (0.8 + 0.2 * ss(0.001, 0.004, jd)), 0.95 - 0.8 * f); },
    wood(u, v) { const g = nz(u, v, 1, 12), k = nz(u + g * 0.05, v, 2, 30); put(0.5 + g * 0.2 + k * 0.16, 0.5 + k * 0.4); },
    boards(u, v) { const y = v * 6, r = Math.floor(y), f = y - r, e = Math.min(f, 1 - f) * 0.2, g = nz(u + hash(r, 0, 4), v, 1, 20), k = nz(u, v, 2, 44); put((0.5 + (hash(r, 1, 4) - 0.5) * 0.12 + g * 0.16 + k * 0.1) * (0.45 + 0.55 * ss(0.002, 0.012, e)), 0.2 + 0.6 * ss(0, 0.014, e) + k * 0.2); },
    gravel(u, v) { const V = voronoi(u, v, 48, 48, 71), id = hash(V[2], 1, 3), k = ss(0.04, 0.35, V[1] - V[0]), n = nz(u, v, 2); put((0.5 + (id - 0.5) * 0.3 + n * 0.1) * (0.62 + 0.38 * k), 0.2 + 0.7 * k * (0.6 + 0.4 * id)); warm((hash(V[2], 2, 3) - 0.5) * 0.12); },
    flags(u, v) { const c = course(u, v, 2.4, 2.4, 0.8, 0.6, 0.5, 0.55, 0.012), n = nz(u, v, 5), m = nz(u, v, 14); put((0.5 + (c.id - 0.5) * 0.16 + n * 0.1 + m * 0.05) * (0.5 + 0.5 * c.k), 0.1 + 0.6 * c.k + n * 0.3); warm((c.id2 - 0.5) * 0.09); },
    setts(u, v) { const c = course(u, v, 1.2, 1.2, 0.12, 0.1, 0.5, 0.3, 0.014), n = nz(u, v, 14); put((0.5 + (c.id - 0.5) * 0.24 + n * 0.12) * (0.5 + 0.5 * c.k), 0.05 + 0.8 * ss(0, 0.03, c.e)); warm((c.id2 - 0.5) * 0.08); },
    glaze(u, v) {
      const w = v > 0.42 ? 0.12 + 0.17 * ss(0.42, 1, v) : 0.12 + 0.08 * (1 - v / 0.42), e = Math.min(u, 1 - u), f = 0.5 + 0.5 * Math.sin((u + 0.012 * Math.sin(v * 9)) * 170), d = Math.abs(u - 0.5);
      if (v > 0.93) { put(0.58 + 0.12 * f, 0.5); warm(0.05); return; }
      if (e < w) { put((0.56 + 0.14 * f) * (0.8 + 0.2 * ss(0, 0.05, w - e)), 0.5); warm(0.06); return; }
      let l = v < 0.16 ? 0.3 : v > 0.84 ? 0.5 : 0.4; if (d < 0.13 && v > 0.46 && v < 0.7) l = d < 0.11 && v > 0.48 && v < 0.68 ? 0.3 : 0.24; if (v < 0.36 && v > 0.1 && d < 0.2) l = 0.25;
      put(l * (0.86 + 0.14 * ss(0, 0.05, e - w)) + 0.1 * ss(0.3, 1, v) + 0.05 * ss(0.92, 0.94, u * 0.5 + v) + nz(u, v, 2) * 0.03, 0.5); warm(0.02);
    },
    glassw(u, v) {
      const e = Math.min(u, 1 - u), f = 0.5 + 0.5 * Math.sin(u * 300);
      if (e < 0.06) { put(0.52 + 0.12 * f, 0.5); warm(0.03); return; }
      let l = v < 0.12 ? 0.33 : v > 0.9 ? 0.52 : 0.4; if (v < 0.26 && (u > 0.14 && u < 0.4 || u > 0.62 && u < 0.72)) l = 0.24; if (u > 0.5 && u < 0.74 && v > 0.42 && v < 0.72) l = 0.32; if (Math.abs(u - 0.86) < 0.012 && v > 0.12 && v < 0.5) l = 0.26; if (Math.abs(u - 0.86) < 0.04 && v > 0.5 && v < 0.6) { l = 0.66; warm(0.12); }
      put(l + 0.12 * ss(0.35, 1, v) + 0.04 * ss(1.1, 1.12, u * 0.6 + v) + nz(u, v, 2) * 0.04, 0.5);
    },
    louvre(u, v) {
      const e = Math.min(u, 1 - u), lo = v < 0.485, b = lo ? 0.055 : 0.515, t = lo ? 0.455 : 0.955, n = nz(u, v, 3) * 0.05;
      if (e < 0.13 || v < b || v > t) { put((0.5 + n) * (0.72 + 0.28 * ss(0, 0.012, Math.min(Math.abs(e - 0.13), Math.abs(v - b), Math.abs(v - t)))), 0.8); return; }
      const f = mod((v - b) / (t - b) * 13, 1); put((0.44 + n) * (0.42 + 0.58 * ss(0, 0.34, f)) * (1.14 - 0.2 * f) * (0.7 + 0.3 * ss(0, 0.03, e - 0.13)), 0.62 - 0.5 * f);
    },
    dentil(u, v) { const a = Math.abs(mod(u * 5, 1) - 0.5), k = 1 - ss(0.27, 0.31, a); put((0.26 + 0.25 * k) * (0.75 + 0.25 * v) + nz(u, v, 2) * 0.03, 0.1 + 0.8 * k); },
    // leaves lying over one another: the highest of those that cover the place, its midrib, its rim over the dark behind
    leaf(u, v) {
      const n = 11, x = u * n, y = v * n, i0 = Math.floor(x), j0 = Math.floor(y); let top = -1, l = 0.13 + nz(u, v, 3) * 0.06, h = 0, w = 0;
      if (!LEAVES) { LEAVES = []; for (let q = 0; q < n * n * 3; q++) { const t = hash(q, 1, 81) * 6.28318, s = 0.62 + 0.4 * hash(q, 2, 81); LEAVES.push([hash(q, 3, 81), hash(q, 4, 81), Math.cos(t), Math.sin(t), s, s * (0.24 + 0.1 * hash(q, 5, 81)), hash(q, 6, 81), hash(q, 7, 81)]); } }
      for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) for (let k = 0; k < 3; k++) {
        const L = LEAVES[(mod(j, n) * n + mod(i, n)) * 3 + k]; if (L[6] < top) continue;
        const dx = x - i - L[0], dy = y - j - L[1], a = (dx * L[2] + dy * L[3]) / L[4], b = (dy * L[2] - dx * L[3]) / L[5]; if (a < -1 || a > 1) continue;
        const e = (1 - a * a) * (1 - 0.25 * a) - Math.abs(b); if (e < 0) continue;
        top = L[6]; const rib = ss(0.02, 0.1, Math.abs(b)); l = (0.27 + 0.3 * L[6] + 0.1 * L[7]) * (0.72 + 0.28 * ss(0, 0.22, e)) * (0.84 + 0.16 * rib) * (b > 0 ? 1.06 : 0.94); h = 0.25 + 0.6 * L[6] + 0.12 * ss(0, 0.4, e); w = (L[7] - 0.5) * 0.16;
      }
      put(l, h); warm(w);
    },
    log(u, v) { const y = v * 6, r = Math.floor(y), f = (y - r) * 2 - 1, g = nz(u + hash(r, 0, 6), v, 2, 30), a = Math.abs(f), k = nz(u, v, 1, 8); put(a > 0.9 ? 0.62 + g * 0.1 : (0.52 + (hash(r, 1, 6) - 0.5) * 0.1 + g * 0.18 + k * 0.1) * (0.62 + 0.38 * Math.sqrt(1 - a * a)), a > 0.9 ? 0.1 : 0.25 + 0.7 * Math.sqrt(1 - a * a) + g * 0.12); },
    seam(u, v) { const f = mod(u * 4, 1), a = Math.abs(f - 0.5) * 0.45, rib = 1 - ss(0.008, 0.016, 0.225 - a), n = nz(u, v, 6, 1), m = nz(u, v, 2); put(0.5 + n * 0.08 + m * 0.07 - (0.225 - a < 0.03 && !rib ? 0.1 : 0) + rib * 0.06, 0.2 + 0.75 * rib); },
  };

  /* THE ATLAS, one canvas: a cell per layer with its own content wrapped round it as a gutter, so a tile can repeat and
     filter without its neighbours showing. R light (half = the tint as it is), G warmth, B height. */
  const COLS = 5, ROWS = Math.ceil(NAMES.length / COLS), TILE = SMALL ? 160 : 384, GUT = SMALL ? 16 : 32, CELL = TILE + GUT * 2;
  let _tex = null, _mat = null;
  function texture() {
    if (_tex) return _tex;
    noiseTile();
    const cv = document.createElement("canvas"); cv.width = CELL * COLS; cv.height = CELL * ROWS;
    const g = cv.getContext("2d"), im = g.createImageData(CELL, CELL), D = im.data, T = new Uint8ClampedArray(TILE * TILE * 3);
    for (let l = 0; l < NAMES.length; l++) {
      const fn = PAINT[NAMES[l]];
      for (let y = 0, q = 0; y < TILE; y++) for (let x = 0; x < TILE; x++, q += 3) { W = 0; fn((x + 0.5) / TILE, (y + 0.5) / TILE); T[q] = LUM * 255; T[q + 1] = 127.5 + W * 510; T[q + 2] = HT * 255; }
      for (let y = 0, q = 0; y < CELL; y++) for (let x = 0; x < CELL; x++, q += 4) { const s = (mod(y - GUT, TILE) * TILE + mod(x - GUT, TILE)) * 3; D[q] = T[s]; D[q + 1] = T[s + 1]; D[q + 2] = T[s + 2]; D[q + 3] = 255; }
      g.putImageData(im, (l % COLS) * CELL, ((l / COLS) | 0) * CELL);
    }
    const t = _tex = new THREE.CanvasTexture(cv);
    t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = SMALL ? 2 : 8; t._shared = true; t.name = "estate-layers";
    return t;
  }
  EK.material = function () {
    if (_mat) return _mat;
    const m = _mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.name = "estate"; m._shared = true;
    m.defines = Object.assign({}, m.defines, { ESTATE: 1 });         // (a word of its own: core/batch.js leaves it whole)
    if (!SMALL) m.defines.ESTATE_BUMP = 1;
    const F = (x) => x.toFixed(6), W1 = CELL * COLS, H1 = CELL * ROWS;
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uEstate = { value: texture() };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vEst;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvEst = uv;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform highp sampler2D uEstate;\nvarying highp vec2 vEst;\nvec3 estTx; float estL, estK; highp vec2 estUv, estDx, estDy, estO;\n" +
          "vec3 estTap(highp vec2 p) { return textureGrad(uEstate, estO + (fract(p) * " + F(TILE) + " + " + F(GUT) + ") * vec2(" + F(1 / W1) + ", " + F(1 / H1) + "), estDx * vec2(" + F(TILE / W1) + ", " + F(TILE / H1) + "), estDy * vec2(" + F(TILE / W1) + ", " + F(TILE / H1) + ")).rgb; }")
        .replace("#include <color_fragment>", "#include <color_fragment>\n" +
          "estL = floor(vEst.y / 256.0 + 0.5); estUv = vec2(vEst.x, vEst.y - estL * 256.0);\n" +
          "estO = vec2(mod(estL, " + F(COLS) + ") * " + F(1 / COLS) + ", floor(estL / " + F(COLS) + " + 0.001) * " + F(1 / ROWS) + ");\n" +
          "estDx = dFdx(vEst); estDy = dFdy(vEst);\n" +
          // past the gutter's reach the layer is its own mean
          "float estP = max(length(estDx), length(estDy)) * " + F(TILE) + "; estK = 1.0 - smoothstep(" + F(GUT * 0.35) + ", " + F(GUT * 0.9) + ", estP);\n" +
          "if (estP > " + F(GUT * 0.7) + ") { estDx *= " + F(GUT * 0.7) + " / estP; estDy *= " + F(GUT * 0.7) + " / estP; }\n" +
          "estTx = estTap(estUv);\n" +
          "float estW = (estTx.g - 0.5) * 0.5;\n" +
          "vec3 estC = estTx.r * 2.0 * vec3(1.0 + estW, 1.0, 1.0 - estW);\n" +
          "if (estL > 2.5 && estL < 4.5) { float vm = max(max(vColor.r, vColor.g), 0.01); diffuseColor.rgb = mix(vec3(0.60, 0.565, 0.51) * (0.5 + 0.5 * vm), diffuseColor.rgb * estC, smoothstep(0.12, 0.42, estTx.b)); }\n" +
          "else diffuseColor.rgb *= mix(vec3(0.94), estC, estK);")
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n#ifdef ESTATE_BUMP\n{\n" +
          "float estF = 1.0 - smoothstep(14.0, 34.0, length(vViewPosition));\n" +
          "if (estF > 0.0 && estL > 0.5) {\n" +
          "vec2 dH = vec2(estTap(estUv + estDx).b, estTap(estUv + estDy).b) - estTx.b;\n" +
          "dH *= estF * ((estL > 5.5 && estL < 6.5) ? 0.075 : (estL > 13.5 && estL < 14.5) ? 0.08 : (estL > 12.5 && estL < 13.5) ? 0.05 : 0.022);\n" +
          "vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition), r1 = cross(sY, normal), r2 = cross(normal, sX);\n" +
          "float det = dot(sX, r1); vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);\n" +
          "vec3 bn = abs(det) * normal - g; if (dot(bn, bn) > 1e-12) normal = normalize(bn);\n} }\n#endif");
    };
    m.customProgramCacheKey = function () { return "estate2" + (SMALL ? "s" : ""); };
    return m;
  };

  /* ---- COLOUR ------------------------------------------------------------------ */
  EK.shade = function (hex, f) {
    const q = (s) => Math.max(0, Math.min(255, (((hex >> s) & 255) * f) | 0));
    return (q(16) << 16) | (q(8) << 8) | q(0);
  };
  EK.mix = function (a, b, t) { const q = (s) => { const p = (a >> s) & 255; return (p + (((b >> s) & 255) - p) * t) | 0; }; return (q(16) << 16) | (q(8) << 8) | q(0); };

  /* ---- PROFILES: [[p, q], ...] walked from the bottom of the member to its top.
     p is out of the wall, q up from the member's own foot. ------------------- */
  EK.prof = {
    cornice: (h, p) => PHONE ? [[0, 0], [p * 0.3, h * 0.33], [p, h * 0.55], [p, h], [0, h + 0.05]] : [[0, 0], [p * 0.12, h * 0.02], [p * 0.30, h * 0.30], [p * 0.30, h * 0.36], [p * 0.80, h * 0.40], [p * 0.80, h * 0.66], [p, h * 0.92], [p, h], [0, h + 0.05]],
    string: (h, p) => [[0, 0], [p * 0.55, h * 0.12], [p * 0.6, h * 0.30], [p, h * 0.42], [p, h * 0.86], [0, h]],
    base: (h, p) => [[p, 0], [p, h * 0.72], [p * 0.72, h * 0.82], [p * 0.4, h * 0.9], [0, h]],
    cap: (h, p) => [[0, 0], [p * 0.4, h * 0.2], [p, h * 0.5], [p, h * 0.9], [0, h]],
    flat: (h, p) => [[0, 0], [p, 0], [p, h], [0, h]],
    rail: (h, p) => [[-p, 0], [-p * 1.0, h * 0.1], [p, h * 0.1], [p, h * 0.75], [p * 0.6, h], [-p * 0.6, h], [-p, h * 0.75]],
    gutter: (h, p) => [[0, 0], [p * 0.5, h * 0.05], [p * 0.92, h * 0.45], [p, h], [p * 0.86, h], [0, h * 0.9]],
    // an architrave round an opening: p away from the opening, q out of the wall
    archi: (w, d) => PHONE ? [[0, 0], [0, d], [w, d], [w, 0]] : [[0, 0], [0, d * 0.66], [w * 0.60, d * 0.74], [w * 0.72, d], [w, d], [w, 0]],
  };
  EK.arc = function (a, b, r, t0, t1, n, ry) { const o = []; for (let i = 0; i <= n; i++) { const t = t0 + (t1 - t0) * i / n; o.push([a + Math.cos(t) * r, b + Math.sin(t) * (ry || r)]); } return o; };

  // [a0,a1]x[b0,b1] minus rectangles, merged into few pieces
  function around(a0, a1, b0, b1, hs) {
    const FO = C.facadeOpenings, L = [];
    for (const h of hs || []) if (h.t1 > a0 && h.t0 < a1 && h.y1 > b0 && h.y0 < b1) L.push({ a0: h.t0, a1: h.t1, y0: h.y0, y1: h.y1 });
    return L.length && FO && FO.solidRects ? FO.solidRects(a0, a1, b0, b1, L) : L.length ? cuts(a0, a1, b0, b1, L) : [[a0, a1, b0, b1]];
  }
  function cuts(a0, a1, b0, b1, L) {
    const xs = [a0, a1]; for (const h of L) xs.push(Math.max(a0, h.a0), Math.min(a1, h.a1)); xs.sort((p, q) => p - q);
    const out = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      if (xs[i + 1] - xs[i] < 0.004) continue;
      const m = (xs[i] + xs[i + 1]) / 2, c = L.filter((h) => m > h.a0 && m < h.a1).sort((p, q) => p.y0 - q.y0); let y = b0;
      for (const h of c) { if (h.y0 > y) out.push([xs[i], xs[i + 1], y, h.y0]); y = Math.max(y, h.y1); }
      if (y < b1) out.push([xs[i], xs[i + 1], y, b1]);
    }
    return out;
  }
  EK.around = around;

  /* ---- THE SHEET ------------------------------------------------------------------ */
  function Sheet() {
    this.P = new C.Row(Float64Array); this.N = new C.Row(Float64Array); this.U = new C.Row(Float32Array); this.K = new C.Row(Uint8Array); this.I = new C.Row(Uint32Array);
    this.n = 0; this.R = [];       // (R: the pieces, for apart)
    this.f = { x: 0, y: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: 1, s: 1 };
    this.ground = null;            // y of the ground: walls darken into it
    this.low = SMALL;              // no hairlines: louvres, flutes, turned balusters, dentils
  }
  EK.sheet = function (o) { const S = new Sheet(); if (o) Object.assign(S, o); return S; };
  const SP = Sheet.prototype;
  // a frame: origin (x, y, z), a runs along (tx, tz), c out along (nx, nz)
  SP.at = function (x, y, z, tx, tz, nx, nz, fn) {
    const o = this.f; if (nx == null) { nx = -tz; nz = tx; }
    this.f = { x: x, y: y, z: z, tx: tx, tz: tz, nx: nx, nz: nz, s: tx * nz - tz * nx > 0 ? 1 : -1 };
    if (fn) { fn(this); this.f = o; }
    return o;
  };
  // the frame of a facade face (city/facade_kit.js F.face), c = 0 on the wall plane
  SP.face = function (f, fn) { return f.horiz ? this.at(0, 0, f.out * f.halfN, 1, 0, 0, f.out, fn) : this.at(f.out * f.halfN, 0, 0, 0, 1, f.out, 0, fn); };
  // a frame inside the current one, turned by ang about up at (a, c): its a runs along (cos, sin) of the old (a, c)
  SP.turn = function (a, c, ang, fn) {
    const f = this.f, cs = Math.cos(ang), sn = Math.sin(ang);
    return this.at(f.x + f.tx * a + f.nx * c, f.y, f.z + f.tz * a + f.nz * c, f.tx * cs + f.nx * sn, f.tz * cs + f.nz * sn, -f.tx * sn + f.nx * cs, -f.tz * sn + f.nz * cs, fn);
  };
  SP.world = function (a, b, c) { const f = this.f; return [f.x + f.tx * a + f.nx * c, f.y + b, f.z + f.tz * a + f.nz * c]; };
  const HEX = new Map(), HAIR = 0.04;
  function rgb(h) { let c = HEX.get(h); if (!c) HEX.set(h, c = [((h >> 16) & 255), ((h >> 8) & 255), (h & 255)]); return c; }
  /* a convex piece, its corners in order as seen from outside (or its normals given: ns, frame directions) */
  SP.poly = function (pts, lay, col, o) {
    const n = pts.length; if (n < 3) return this;
    const f = this.f, L = LAY[lay] || LAY.plain, q = [], c = rgb(col);
    for (let i = 0; i < n; i++) { const p = pts[f.s > 0 ? i : n - 1 - i]; q.push(f.x + f.tx * p[0] + f.nx * p[2], f.y + p[1], f.z + f.tz * p[0] + f.nz * p[2]); }
    let nx = 0, ny = 0, nz2 = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = i * 3, b = j * 3; nx += (q[a + 1] - q[b + 1]) * (q[a + 2] + q[b + 2]); ny += (q[a + 2] - q[b + 2]) * (q[a] + q[b]); nz2 += (q[a] - q[b]) * (q[a + 1] + q[b + 1]); }
    const l = Math.hypot(nx, ny, nz2); if (l < 1e-9) return this; nx /= l; ny /= l; nz2 /= l;
    // (a phone: no face narrower than HAIR, which is a board's edge or a glazing bar, and no underside that nobody can stoop to)
    if (PHONE) {
      let e = 0, top = -1e9; for (let i = 0; i < n; i++) { const a = i * 3, b = (i + 1) % n * 3; e = Math.max(e, Math.hypot(q[a] - q[b], q[a + 1] - q[b + 1], q[a + 2] - q[b + 2])); top = Math.max(top, q[a + 1]); }
      if (l / (n === 3 ? 1 : 2) < HAIR * e || ny < -0.95 && this.ground != null && top - this.ground < 1.3) return this;
    }
    // the sheet's own axes: u level across the face, v up it
    let ux = nz2, uy = 0, uz = -nx, ul = Math.hypot(ux, uz);
    if (ul < 0.02) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
    let vx = ny * uz - nz2 * uy, vy = nz2 * ux - nx * uz, vz = nx * uy - ny * ux;
    if (o && o.rot) { const a = ux, b = uy, d = uz; ux = vx; uy = vy; uz = vz; vx = -a; vy = -b; vz = -d; }
    // (built at its place in the world, a sheet's v would run on into the next layer: whole repeats are taken off)
    const v0 = o && o.uv ? 0 : Math.round((q[0] * vx + q[1] * vy + q[2] * vz) / L.h), u0 = o && o.uv ? 0 : Math.round((q[0] * ux + q[1] * uy + q[2] * uz) / L.w);
    const ns = o && o.ns, uv = o && o.uv, sun = ny < -0.3 ? 0.8 : 1, k0 = (o && o.k) || 1, g = this.ground, b0 = this.n;
    for (let i = 0; i < n; i++) {
      const x = q[i * 3], y = q[i * 3 + 1], z = q[i * 3 + 2], ii = f.s > 0 ? i : n - 1 - i;
      this.P.push(x, y, z);
      if (ns) { const m = ns[ii]; this.N.push(f.tx * m[0] + f.nx * m[2], m[1], f.tz * m[0] + f.nz * m[2]); } else this.N.push(nx, ny, nz2);
      const u = uv ? uv[ii][0] : x * ux + y * uy + z * uz, v = uv ? uv[ii][1] : x * vx + y * vy + z * vz;
      this.U.push(u / L.w - u0, v / L.h - v0 + L.i * 256);
      let k = sun * k0; if (g != null && ny < 0.7) { const e = y - g; if (e < 0.9) k *= 0.74 + 0.26 * Math.max(0, e) / 0.9; }
      if (o && o.ks) k *= o.ks[ii];
      this.K.push(Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k));
    }
    for (let i = 1; i + 1 < n; i++) this.I.push(b0, b0 + i, b0 + i + 1);
    this.n += n; this.R.push(b0, this.n, lay, col);
    return this;
  };

  // a flat piece of any outline [[a, b]] in the plane c, seen from +c (holes: more outlines)
  SP.panel = function (pts, c, lay, col, holes, o) { return this._tri(pts, holes, (p) => [p[0], p[1], c], lay, col, o); };
  // a level piece [[a, c]] at height b, seen from above (down: from below)
  SP.floor = function (pts, b, lay, col, o) {
    const T = THREE.ShapeUtils.triangulateShape(ccw(pts).map(V2), []), P = ccw(pts), dn = o && o.down;
    for (const t of T) { const v = t.map((i) => [P[i][0], b, P[i][1]]); this.poly(dn ? v : v.reverse(), lay, col, o); }
    return this;
  };
  const V2 = (p) => new THREE.Vector2(p[0], p[1]);
  function ccw(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a < 0 ? pts.slice().reverse() : pts; }
  EK.ccw = ccw;
  SP._tri = function (pts, holes, map, lay, col, o) {
    const P = ccw(pts), H = (holes || []).map((h) => ccw(h).slice().reverse()), all = H.reduce((a, h) => a.concat(h), P.slice());
    const L = LAY[lay] || LAY.plain, fit = o && o.fit, at = (p) => [((p[0] - fit[0]) / fit[2] * 0.998 + 0.001) * L.w, ((p[1] - fit[1]) / fit[3] * 0.998 + 0.001) * L.h];
    const r0 = this.R.length, n0 = this.n;
    for (const t of THREE.ShapeUtils.triangulateShape(P.map(V2), H.map((h) => h.map(V2)))) this.poly([map(all[t[0]]), map(all[t[1]]), map(all[t[2]])], lay, col, fit ? { uv: [at(all[t[0]]), at(all[t[1]]), at(all[t[2]])] } : o);
    this.R.length = r0; if (this.n > n0) this.R.push(n0, this.n, lay, col);
    return this;
  };
  // glass with a room painted behind it, for a window the shell has no hole at: the outline pts in the plane c. lay "glaze" | "glassw"
  SP.glass = function (pts, c, lay, col) {
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of pts) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); b0 = Math.min(b0, p[1]); b1 = Math.max(b1, p[1]); }
    return this.panel(pts, c, lay || (a1 - a0 > 2.2 || a1 - a0 < 0.5 || b1 - b0 < 0.7 ? "glassw" : "glaze"), col != null ? col : 0xa6b1b4, null, { fit: [a0, b0, a1 - a0, b1 - b0] });
  };
  // skip: a string of the faces not to draw: b(ottom) t(op) l(eft -a) r(ight +a) f(ront +c) k (back -c)
  SP.box = function (a0, a1, b0, b1, c0, c1, lay, col, skip, o) {
    if (a1 - a0 < 0.002 || b1 - b0 < 0.002 || c1 - c0 < 0.002) return this;
    const s = skip || "", r0 = this.R.length, n0 = this.n, q = (x, y, z, X, Y, Z, a, b, c, A, B, D) => this.poly([[x, y, z], [X, Y, Z], [a, b, c], [A, B, D]], lay, col, o);
    if (!s.includes("f")) q(a0, b0, c1, a1, b0, c1, a1, b1, c1, a0, b1, c1);
    if (!s.includes("k")) q(a1, b0, c0, a0, b0, c0, a0, b1, c0, a1, b1, c0);
    if (!s.includes("r")) q(a1, b0, c1, a1, b0, c0, a1, b1, c0, a1, b1, c1);
    if (!s.includes("l")) q(a0, b0, c0, a0, b0, c1, a0, b1, c1, a0, b1, c0);
    if (!s.includes("t")) q(a0, b1, c1, a1, b1, c1, a1, b1, c0, a0, b1, c0);
    if (!s.includes("b")) q(a0, b0, c0, a1, b0, c0, a1, b0, c1, a0, b0, c1);
    this.R.length = r0; if (this.n > n0) this.R.push(n0, this.n, lay, col);
    return this;
  };
  // a square member from p to q (frame points), w wide (level), d deep
  SP.beam = function (p, q, w, d, lay, col, o) {
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz); if (l < 0.01) return this;
    const X = [dx / l, dy / l, dz / l]; let S = Math.abs(X[1]) > 0.98 ? [1, 0, 0] : norm([X[2], 0, -X[0]]); if (o && o.side) S = norm(o.side);
    const U = cross(S, X), e = (a, s, u) => [a[0] + S[0] * s * w / 2 + U[0] * u * d / 2, a[1] + S[1] * s * w / 2 + U[1] * u * d / 2, a[2] + S[2] * s * w / 2 + U[2] * u * d / 2];
    const R = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const m = R[i], n = R[(i + 1) % 4]; this.poly([e(p, m[0], m[1]), e(q, m[0], m[1]), e(q, n[0], n[1]), e(p, n[0], n[1])], lay, col, { uv: [[0, i * d], [l, i * d], [l, i * d + d], [0, i * d + d]] }); }
    this.poly(R.map((m) => e(p, m[0], m[1])), lay, col); this.poly(R.map((m) => e(q, m[0], m[1])).reverse(), lay, col);
    return this;
  };
  function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  // a round member from p to q
  // (turn: how much of the round, over its upper side; whole unless given)
  SP.rod = function (p, q, r, seg, lay, col, r2, turn) {
    const d = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]), l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (!(l > 0.005)) return this;
    const S = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : norm([d[2], 0, -d[0]]), U = cross(d, S); if (r2 == null) r2 = r; seg = PHONE ? Math.min(seg, turn ? 3 : 6) : seg; const tn = turn || 6.2832, t0 = turn ? Math.PI / 2 - turn / 2 : 0;
    const e = (t) => [S[0] * Math.cos(t) + U[0] * Math.sin(t), S[1] * Math.cos(t) + U[1] * Math.sin(t), S[2] * Math.cos(t) + U[2] * Math.sin(t)], g = (a, n, k) => [a[0] + n[0] * k, a[1] + n[1] * k, a[2] + n[2] * k];
    for (let i = 0; i < seg; i++) { const m = e(t0 + i / seg * tn), n = e(t0 + (i + 1) / seg * tn); this.poly([g(p, m, r), g(p, n, r), g(q, n, r2), g(q, m, r2)], lay, col, { ns: [m, n, n, m], uv: [[0, i * r], [0, (i + 1) * r], [l, (i + 1) * r], [l, i * r]] }); }
    return this;
  };
  /* turned work: profile [[r, y], ...] from the foot up, about (a, c). seg sides; o.flat: the sides are facets;
     o.from / o.to: part of a turn (0 = +a, a quarter turn = +c) */
  SP.lathe = function (a, c, y, prof, seg, lay, col, o) {
    o = o || {}; if (PHONE) seg = Math.max(o.flat ? seg : 5, Math.round(o.flat ? seg : seg * 0.6));
    const t0 = o.from || 0, t1 = o.to != null ? o.to : Math.PI * 2, fl = o.flat, cs = [], sn = [];
    for (let i = 0; i <= seg; i++) { const t = t0 + (t1 - t0) * i / seg; cs.push(Math.cos(t)); sn.push(Math.sin(t)); }
    for (let k = 0; k + 1 < prof.length; k++) {
      const r0 = prof[k][0], y0 = prof[k][1], r1 = prof[k + 1][0], y1 = prof[k + 1][1]; if (r0 < 1e-4 && r1 < 1e-4) continue;
      let nr = y1 - y0, ny = r0 - r1; const l = Math.hypot(nr, ny); if (l < 1e-5) continue; nr /= l; ny /= l;
      for (let i = 0; i < seg; i++) {
        // counter-clockwise from outside: +a turns to +c, so the next step lies to the LEFT of the viewer
        const j = i + 1, P = [[a + cs[j] * r0, y + y0, c + sn[j] * r0], [a + cs[i] * r0, y + y0, c + sn[i] * r0], [a + cs[i] * r1, y + y1, c + sn[i] * r1], [a + cs[j] * r1, y + y1, c + sn[j] * r1]];
        const rm = Math.max(r0, r1), da = (t1 - t0) / seg, uv = [[-j * da * rm, y0], [-i * da * rm, y0], [-i * da * rm, y0 + l], [-j * da * rm, y0 + l]], N = [[cs[j] * nr, ny, sn[j] * nr], [cs[i] * nr, ny, sn[i] * nr], [cs[i] * nr, ny, sn[i] * nr], [cs[j] * nr, ny, sn[j] * nr]];
        const keep = r1 < 1e-4 ? [0, 1, 2] : r0 < 1e-4 ? [1, 2, 3] : [0, 1, 2, 3];
        this.poly(keep.map((q) => P[q]), lay, col, { uv: keep.map((q) => uv[q]), ns: fl ? null : keep.map((q) => N[q]), k: o.k });
      }
    }
    return this;
  };
  // offsets of a path's corners: [mitre a, mitre b] per point, along the left-hand normal
  function mitres(path, closed) {
    const n = path.length, M = [], seg = (i) => { const p = path[i], q = path[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; };
    for (let i = 0; i < n; i++) {
      const a = i || closed ? seg((i + n - 1) % n) : null, b = i < n - 1 || closed ? seg(i) : null;
      if (!a) { M.push(b); continue; } if (!b) { M.push(a); continue; }
      const k = Math.max(0.2, 1 + a[0] * b[0] + a[1] * b[1]); M.push([(a[0] + b[0]) / k, (a[1] + b[1]) / k]);
    }
    return M;
  }
  /* A MOULDING. sweep: along a plan path [[a, c]] at height b, standing out to the path's LEFT (walk +a and it stands out
     to +c). rake: along a path in the wall [[a, b]] at the plane c, standing up to the path's left and out to +c.
     prof [[p, q]]: p off the path; q up (sweep) or out (rake: written [away from the opening, out of the wall]). */
  SP._run = function (path, prof, closed, map, lay, col, o) {
    o = o || {}; const M = mitres(path, closed), n = path.length, m = closed ? n : n - 1, pt = (i, k) => map(path[i][0] + M[i][0] * prof[k][0], path[i][1] + M[i][1] * prof[k][0], prof[k][1]);
    const K = o.loop ? prof.length : prof.length - 1;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n;
      for (let k = 0; k < K; k++) { const l = (k + 1) % prof.length, v = [pt(i, k), pt(j, k), pt(j, l), pt(i, l)]; this.poly(v, lay, col, o); }
    }
    if (!closed && !o.open) {
      const T = THREE.ShapeUtils.triangulateShape(ccw(prof).map(V2), []), Q = ccw(prof), P2 = (i, q) => map(path[i][0] + M[i][0] * q[0], path[i][1] + M[i][1] * q[0], q[1]);
      for (const t of T) { const a = t.map((x) => P2(0, Q[x])), b = t.map((x) => P2(n - 1, Q[x])); this.poly(o.hand < 0 ? a.reverse() : a, lay, col); this.poly(o.hand < 0 ? b : b.reverse(), lay, col); }
    }
    return this;
  };
  SP.sweep = function (path, b, prof, lay, col, o) { return this._run(path, prof, o && o.closed, (x, y, q) => [x, b + q, y], lay, col, o); };
  SP.rake = function (path, c, prof, lay, col, o) { return this._run(path, prof, o && o.closed, (x, y, q) => [x, y, c + q], lay, col, Object.assign({ hand: -1 }, o)); };

  /* ---- WALLS -------------------------------------------------------------------------
     a wall in the plane c with openings { t0, t1, y0, y1, arch: rise of its round head }. The host cuts and glazes the
     same openings in the shell behind; the skin turns into each of them by o.rev. */
  SP.wall = function (a0, a1, b0, b1, holes, c, lay, col, o) {
    o = o || {}; const rev = o.rev != null ? o.rev : 0.14, rl = o.revLay || "plain", rc = o.revCol != null ? o.revCol : EK.shade(col, 0.93), g = this.ground;
    for (const r of around(a0, a1, b0, b1, holes)) {
      const cut = g != null && r[2] < g + 0.9 && r[3] > g + 1.1 ? [r[2], g + 0.9, r[3]] : [r[2], r[3]];
      for (let i = 0; i + 1 < cut.length; i++) this.poly([[r[0], cut[i], c], [r[1], cut[i], c], [r[1], cut[i + 1], c], [r[0], cut[i + 1], c]], lay, col, o.rot ? { rot: true } : null);
    }
    for (const h of holes || []) {
      if (h.t1 <= a0 || h.t0 >= a1 || h.y1 <= b0 || h.y0 >= b1 || h.noRev) continue;
      const y0 = Math.max(b0, h.y0), e = 0.006, t0 = h.t0 + e, t1 = h.t1 - e, ar = h.arch || 0, sp = h.y1 - ar, d = c - (h.rev != null ? h.rev : rev), q = (v, k) => this.poly(v, rl, rc, k ? { k: k } : null);
      q([[t0, y0, c], [t0, y0, d], [t0, sp, d], [t0, sp, c]], 0.9); q([[t1, y0, c], [t1, sp, c], [t1, sp, d], [t1, y0, d]], 0.9);
      if (h.y0 > b0 + 0.02) q([[t0, y0 + e, c], [t1, y0 + e, c], [t1, y0 + e, d], [t0, y0 + e, d]]);
      if (!ar) { q([[t0, sp, c], [t0, sp, d], [t1, sp, d], [t1, sp, c]], 0.7); continue; }
      const m = (h.t0 + h.t1) / 2, R = (h.t1 - h.t0) / 2, A = EK.arc(m, sp, R, Math.PI, 0, ARCH, ar - 0.02);
      for (let i = 0; i + 1 < A.length; i++) {
        const p = A[i], n = A[i + 1];
        this.poly([[p[0], p[1], c], [n[0], n[1], c], [n[0], h.y1, c], [p[0], h.y1, c]], lay, col, o.rot ? { rot: true } : null);
        q([[p[0], p[1], c], [p[0], p[1], d], [n[0], n[1], d], [n[0], n[1], c]], 0.7);
        this.poly([[n[0], n[1], d + 0.004], [p[0], p[1], d + 0.004], [p[0], h.y1, d + 0.004], [n[0], h.y1, d + 0.004]].reverse(), rl, EK.shade(rc, 0.8));      // (the corner over the arch, in the frame's plane)
      }
    }
    return this;
  };
  // dressed stones up a corner of the building at plan point (a, c), turning it: long and short by turns
  SP.quoins = function (a, c, da, dc, y0, y1, h, len, proj, lay, col) {
    const n = Math.max(1, Math.round((y1 - y0) / (PHONE ? h * 1.35 : h))), H = (y1 - y0) / n;
    for (let i = 0; i < n; i++) {
      const l1 = i & 1 ? len : len * 0.62, l2 = i & 1 ? len * 0.62 : len, yb = y0 + i * H + 0.008, yt = y0 + (i + 1) * H - 0.008, k = EK.shade(col, 0.95 + 0.1 * hash(i, a * 10, c * 10));
      const A = [a + da * proj, a - da * l1].sort((p, q) => p - q), B = [c + dc * proj, c - dc * l2].sort((p, q) => p - q);
      this.box(A[0], A[1], yb, yt, dc > 0 ? c - 0.03 : c - proj, dc > 0 ? c + proj : c + 0.03, lay, k, dc > 0 ? "bk" : "bf"); this.box(da > 0 ? a - 0.03 : a - proj, da > 0 ? a + proj : a + 0.03, yb, yt, dc > 0 ? B[0] : c + 0.031, dc > 0 ? c - 0.031 : B[1], lay, k, (da > 0 ? "bl" : "br") + (dc > 0 ? "f" : "k"));
    }
    return this;
  };

  /* ---- ROOFS ----------------------------------------------------------------------------
     hip: over the rectangle [a0,a1]x[c0,c1]; steps [[inset from the wall line, height over y]] from the eave (inset < 0) to the
     top. A roof that closes makes a ridge; one that does not has a flat (its colour o.flat). */
  SP.hip = function (a0, a1, c0, c1, y, steps, lay, col, o) {
    o = o || {}; const mn = Math.min(a1 - a0, c1 - c0) / 2, R = steps.map((s) => { const i = Math.min(s[0], mn); return [a0 + i, a1 - i, c0 + i, c1 - i, y + s[1]]; });
    const no = o.no || "";                         // sides left open: f k l r
    for (let k = 0; k + 1 < R.length; k++) {
      const p = R[k], q = R[k + 1], L = o.lays && o.lays[k] || lay, cc = o.cols && o.cols[k] != null ? o.cols[k] : col, g = (v) => this.poly(clean(v), L, cc, null);
      if (!no.includes("f")) g([[p[0], p[4], p[3]], [p[1], p[4], p[3]], [q[1], q[4], q[3]], [q[0], q[4], q[3]]]);
      if (!no.includes("k")) g([[p[1], p[4], p[2]], [p[0], p[4], p[2]], [q[0], q[4], q[2]], [q[1], q[4], q[2]]]);
      if (!no.includes("r")) g([[p[1], p[4], p[3]], [p[1], p[4], p[2]], [q[1], q[4], q[2]], [q[1], q[4], q[3]]]);
      if (!no.includes("l")) g([[p[0], p[4], p[2]], [p[0], p[4], p[3]], [q[0], q[4], q[3]], [q[0], q[4], q[2]]]);
      if (o.hips != null) for (const e of [[0, 3], [1, 3], [0, 2], [1, 2]]) {
        if (no.includes(e[0] ? "r" : "l") || no.includes(e[1] === 3 ? "f" : "k")) continue;
        this.cap([p[e[0]], p[4], p[e[1]]], [q[e[0]], q[4], q[e[1]]], o.capR || 0.09, o.hips, o.capLay || "plain");
      }
    }
    const t = R[R.length - 1], w = t[1] - t[0], d = t[3] - t[2];
    if (w > 0.05 && d > 0.05) { this.poly([[t[0], t[4], t[3]], [t[1], t[4], t[3]], [t[1], t[4], t[2]], [t[0], t[4], t[2]]], "seam", o.flat != null ? o.flat : EK.shade(col, 0.8)); }
    else if (o.hips != null && Math.max(w, d) > 0.1) this.cap([t[0], t[4], t[2]], [t[1], t[4], t[3]], o.capR || 0.1, o.hips, o.capLay || "plain");
    if (o.eave !== false) this.eaves([[a0, c1], [a1, c1], [a1, c0], [a0, c0]], true, y + steps[0][1], -steps[0][0], o);
    return this;
  };
  function clean(v) { const o = []; for (const p of v) { const l = o[o.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1], l[2] - p[2]) > 1e-3) o.push(p); } const a = o[0], b = o[o.length - 1]; if (o.length > 1 && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-3) o.pop(); return o; }
  // the half-round ridge or hip tile from p to q
  SP.cap = function (p, q, r, col, lay) {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), n = r > 0.07 && lay === "tile" && !SMALL ? Math.max(1, Math.round(l / 0.46)) : 1, m = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + (n > 1 ? -r * 0.35 : 0.01), p[2] + (q[2] - p[2]) * t];
    for (let i = 0; i < n; i++) this.rod(m(i / n), m(Math.min(1, (i + 1.12) / n)), r * (n > 1 ? 1.12 : 1), 5, "plain", n > 1 ? EK.shade(col, 0.9 + 0.2 * hash(i, p[0] * 7, 3)) : col, r * (n > 1 ? 0.9 : 1), Math.PI);
    return this;
  };
  /* under the edge of a roof, round a plan path (out to its left): the soffit, the fascia, and by o: gutter, tails (exposed
     rafters), brackets (a pair at every bay), dentils */
  SP.eaves = function (path, closed, y, over, o) {
    o = o || {}; const sc = o.soffit != null ? o.soffit : 0xe6e2d8, fc = o.fascia != null ? o.fascia : sc, fh = o.fasciaH || 0.16, by = y - fh;
    this.sweep(path, 0, [[-0.02, by + 0.004], [over - 0.02, by + 0.004]], "plain", EK.shade(sc, 0.82), { closed: closed, open: true });
    this.sweep(path, 0, [[over - 0.03, by], [over, by], [over, y + 0.005], [over - 0.03, y + 0.03]], "plain", fc, { closed: closed });
    if (o.gutter != null) this.sweep(path, 0, EK.prof.gutter(0.11, 0.12).map((p) => [over + p[0], y - 0.115 + p[1]]), "plain", o.gutter, { closed: closed });
    if (o.dentils != null) this.dentils(path, by, 0.09, o.dentils, closed);
    const n = path.length, step = o.tails != null ? 0.62 : o.brackets != null ? (o.bracketStep || 1.3) : 0;
    if (!step) return this;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p = path[i], q = path[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.4) continue;
      this.turn(p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0]), () => {
        const m = Math.max(1, Math.round((l - 0.3) / step));
        for (let k = 0; k <= m; k++) {
          const a = 0.15 + (l - 0.3) * k / m;
          if (o.tails != null) this.box(a - 0.045, a + 0.045, by - 0.09, by + 0.004, -0.02, over - 0.07, "plain", o.tails, "kt");
          else { const w = 0.055, h = o.bracketH || 0.42, d = over * 0.78; for (const s of o.pair === false ? [0] : [-0.11, 0.11]) this.console(a + s, by, w, h, d, o.brackets); }
        }
      });
    }
    return this;
  };
  // a course of dentils along a plan path, their top at y, standing d out: one strip, the teeth in its paint
  SP.dentils = function (path, y, d, col, closed) {
    const M = mitres(path, closed), n = path.length, h = 0.12, at = (i, k, b) => [path[i][0] + M[i][0] * k, b, path[i][1] + M[i][1] * k];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n, p = at(i, d, y - h), q = at(j, d, y - h), l = Math.hypot(q[0] - p[0], q[2] - p[2]); if (l < 0.05) continue; const u = Math.max(0.2, Math.round(l / 1.2 * 5) / 5) * 1.2;
      this.poly([p, q, at(j, d, y), at(i, d, y)], "dentil", col, { uv: [[0, 0.002], [u, 0.002], [u, 0.118], [0, 0.118]] }); this.poly([at(i, 0, y - h), at(j, 0, y - h), q, p], "plain", EK.shade(col, 0.6));
    }
    return this;
  };
  // a scrolled bracket against the wall c = 0, its top at y: w half its width, h tall, d out
  SP.console = function (a, y, w, h, d, col) {
    const S = PHONE ? [[0, 0], [d, 0], [d, -h * 0.2], [d * 0.3, -h], [0, -h]] : [[0, 0], [d, 0], [d, -h * 0.18], [d * 0.52, -h * 0.42], [d * 0.34, -h * 0.84], [0, -h]];
    for (const s of [-1, 1]) { const T = S.map((p) => [a + s * w, y + p[1], p[0]]); for (let i = 1; i + 1 < T.length; i++) this.poly(s < 0 ? [T[0], T[i], T[i + 1]].reverse() : [T[0], T[i], T[i + 1]], "plain", col); }
    for (let i = 1; i + 1 < S.length - (PHONE ? 1 : 0); i++) { const p = S[i], q = S[i + 1]; this.poly([[a - w, y + p[1], p[0]], [a - w, y + q[1], q[0]], [a + w, y + q[1], q[0]], [a + w, y + p[1], p[0]]], "plain", col); }
    return this;
  };
  /* gable: ridge along c, from c0 (back) to c1 (front), over the walls a0..a1; walls' top at y, the ridge rise above it.
     o: over (eaves), verge (front) / vergeB (back, null = none), kick (a flatter foot), trim (barge boards), soffit, wallLay /
     wallCol + wallC (the gable wall's plane from the front wall c1; holes: outlines in it), caps */
  SP.gable = function (a0, a1, c0, c1, y, rise, lay, col, o) {
    o = o || {}; const am = (a0 + a1) / 2, hw = (a1 - a0) / 2, pt = rise / hw, ov = o.over != null ? o.over : 0.4, vf = o.verge != null ? o.verge : 0.3, vb = o.vergeB, F = c1 + vf, B = vb == null ? c0 : c0 - vb;
    const th = o.thick || 0.13, kick = o.kick || 0, yr = y + rise, tr = o.trim != null ? o.trim : 0xe6e2d8, so = o.soffit != null ? o.soffit : tr;
    /* an arm of a bigger house ends where the big roof takes it in. cut { p: [[height, c]...] up that roof from its eave, wall: the plane
       under it, face: the wall }: this.cutAt gives it for the face of the moment (estate_house.js) */
    const cut = vb == null && o.cut !== null ? o.cut || (this.cutAt ? this.cutAt() : null) : null, cp = cut && cut.p, ce = cp && cp[cp.length - 1];
    const back = (Y, up) => { if (!cut) return B; if (Y < cp[0][0] - 1e-6 || !up && Y < cp[0][0] + 1e-6) return Math.max(B, Math.min(F, cut.wall)); for (let i = 0; i + 1 < cp.length; i++) if (Y <= cp[i + 1][0] + 1e-6) { const t = (Y - cp[i][0]) / Math.max(1e-6, cp[i + 1][0] - cp[i][0]); return Math.max(B, Math.min(F, cp[i][1] + (cp[i + 1][1] - cp[i][1]) * t)); } return B; };
    const ys = []; if (cut) for (let i = 0; i < cp.length; i++) { ys.push(cp[i][0]); const n = cp[i + 1]; if (n && (cp[i][1] - B) * (n[1] - B) < 0) ys.push(cp[i][0] + (n[0] - cp[i][0]) * (B - cp[i][1]) / (n[1] - cp[i][1])); }
    for (const s of [-1, 1]) {
      const X = (h) => am + s * h, E = hw + ov, path = kick ? [[E, y - ov * pt * 0.45], [hw * (1 - kick), y + rise * kick], [0, yr]] : [[E, y - ov * pt], [0, yr]];
      for (let i = 0; i + 1 < path.length; i++) {
        const p = path[i], q = path[i + 1], T = [0, 1]; for (const Y of ys) { const t = (Y - p[1] - th) / (q[1] - p[1]); if (t > 1e-3 && t < 1 - 1e-3) T.push(t); } T.sort((a, b) => a - b);
        for (let k = 0; k + 1 < T.length; k++) {
          const h0 = p[0] + (q[0] - p[0]) * T[k], h1 = p[0] + (q[0] - p[0]) * T[k + 1], y0 = p[1] + (q[1] - p[1]) * T[k] + th, y1 = p[1] + (q[1] - p[1]) * T[k + 1] + th, v = [[X(h0), y0, F], [X(h1), y1, F], [X(h1), y1, back(y1, false)], [X(h0), y0, back(y0, true)]];
          this.poly(clean(s < 0 ? v.reverse() : v).reverse(), lay, col);
        }
        for (const e of vb == null ? [[c1 - 0.02, F]] : [[c1 - 0.02, F], [B, c0 + 0.02]]) { const w = [[X(p[0]), p[1], e[0]], [X(p[0]), p[1], e[1]], [X(q[0]), q[1], e[1]], [X(q[0]), q[1], e[0]]]; this.poly(clean(s < 0 ? w.reverse() : w), "plain", EK.shade(so, 0.85)); }
      }
      { const p = path[0], B = back(p[1] + th, true), w = [[X(p[0]), p[1], B], [X(p[0]), p[1], F], [X(hw - 0.02), y, F], [X(hw - 0.02), y, B]]; this.poly(s < 0 ? w.reverse() : w, "plain", EK.shade(so, 0.85)); const e = [[X(p[0]), p[1] - 0.03, F], [X(p[0]), p[1] - 0.03, B], [X(p[0]), p[1] + th, B], [X(p[0]), p[1] + th, F]]; this.poly(s < 0 ? e.reverse() : e, "plain", tr);
        if (o.gutter != null) this.rod([X(p[0] + 0.05), p[1] + th - 0.06, B], [X(p[0] + 0.05), p[1] + th - 0.06, F - 0.02], 0.06, 6, "plain", o.gutter);
        if (o.tails != null) { const n = Math.max(1, Math.round((F - B) / 0.62)); for (let i = 0; i <= n; i++) { const c = B + 0.1 + (F - B - 0.2) * i / n; this.beam([X(hw - 0.05), y - 0.05, c], [X(p[0] - 0.06), p[1] - 0.05, c], 0.08, 0.1, "wood", o.tails); } } }
    }
    if (cut && o.wallCol != null) {
      // its cheeks over the big roof, and the back of what stands higher than that roof's ridge
      let yw = cp[0][0]; for (let i = 0; i + 1 < cp.length; i++) if (cp[i][1] >= cut.face && cp[i + 1][1] < cut.face) yw = cp[i][0] + (cp[i + 1][0] - cp[i][0]) * (cp[i][1] - cut.face) / (cp[i][1] - cp[i + 1][1]);
      if (y > yw + 0.02 && c1 >= cut.face) for (const s of [-1, 1]) { const x = s < 0 ? a0 : a1, v = [[x, yw - 0.06, cut.face], [x, y, back(y, false)], [x, y, cut.face]]; this.poly(s < 0 ? v.reverse() : v, o.wallLay || "stucco", o.wallCol); }
      if (yr > ce[0] + 0.05) { const b = hw * Math.min(1, (yr - Math.max(y, ce[0] - th)) / rise); this.at2(-1, () => this.panel([[am - b, yr - rise * b / hw], [am + b, yr - rise * b / hw], [am, yr]], -B + 0.001, o.wallLay || "stucco", o.wallCol)); }
    }
    const line = kick ? [[a0 - ov, y - ov * pt * 0.45], [am - hw * (1 - kick), y + rise * kick], [am, yr], [am + hw * (1 - kick), y + rise * kick], [a1 + ov, y - ov * pt * 0.45]] : [[a0 - ov, y - ov * pt], [am, yr], [a1 + ov, y - ov * pt]], bh = o.board || 0.24;
    const BP = o.bargeProf || [[th - bh, 0], [th - bh, 0.05], [th - 0.07, 0.05], [th - 0.05, 0.085], [th + 0.015, 0.085], [th + 0.015, -0.02]];
    if (o.trim !== false) { this.rake(line, F - 0.03, BP, "plain", tr); if (vb != null) this.turn(0, 0, 0, () => { this.at2(-1, () => this.rake(line, -B - 0.03, BP, "plain", tr)); }); }
    if (o.wallCol != null) { const q = [[a0, y], [a1, y], [am + hw * 0, yr]], top = kick ? [[a0, y], [a1, y], [am + hw * (1 - kick), y + rise * kick], [am, yr], [am - hw * (1 - kick), y + rise * kick]] : q, wc = c1 + (o.wallC || 0); this.panel(top, wc, o.wallLay || "stucco", o.wallCol, o.holes); if (vb != null) this.at2(-1, () => this.panel(top, -c0 + (o.wallC || 0), o.wallLay || "stucco", o.wallCol)); }
    if (o.caps != null) this.cap([am, yr + th, back(yr + th, false)], [am, yr + th, F], o.capR || 0.09, o.caps, o.capLay || "plain");
    return this;
  };
  // the same place looked at from behind: c negated (a stays, so the frame turns its hand)
  SP.at2 = function (k, fn) { const f = this.f; this.f = Object.assign({}, f, { nx: f.nx * k, nz: f.nz * k, s: f.s * k }); fn(this); this.f = f; return this; };
  // a lean-to over a0..a1, from the wall (c0, y1) down to its eave (c1, y0)
  SP.shed = function (a0, a1, c0, c1, y0, y1, lay, col, o) {
    o = o || {}; const th = o.thick || 0.1, tr = o.trim != null ? o.trim : 0xe6e2d8, L = a0 - (o.rake || 0.15), R = a1 + (o.rake || 0.15);
    this.poly([[L, y0 + th, c1], [R, y0 + th, c1], [R, y1 + th, c0], [L, y1 + th, c0]], lay, col);
    this.poly([[L, y0, c0], [R, y0, c0], [R, y0, c1], [L, y0, c1]].map((p, i) => i < 2 ? [p[0], y1, p[2]] : p), "plain", EK.shade(o.soffit != null ? o.soffit : tr, 0.8));
    this.box(L, R, y0 - 0.06, y0 + th, c1 - 0.02, c1 + 0.03, "plain", tr);
    for (const s of [0, 1]) { const a = s ? R : L, v = [[a, y0 - 0.02, c1], [a, y1 - 0.02, c0], [a, y1 + th, c0], [a, y0 + th, c1]]; this.poly(s ? v : v.reverse(), "plain", tr); }
    if (o.tails != null) { const n = Math.max(1, Math.round((R - L) / 0.62)); for (let i = 0; i <= n; i++) { const a = L + 0.1 + (R - L - 0.2) * i / n; this.beam([a, y1 - 0.06, c0], [a, y0 - 0.06, c1 - 0.05], 0.08, 0.1, "wood", o.tails); } }
    return this;
  };

  /* ---- THE ORDERS ----------------------------------------------------------------------- */
  // a column of the height h standing at (a, c) on y: o.order "tuscan" | "doric" | "ionic" | "corinthian", r its foot
  SP.column = function (a, c, y, h, r, col, o) {
    o = o || {}; const seg = Math.min(o.seg || 20, PHONE ? 12 : r > 0.34 ? 18 : r > 0.17 && !this.low ? 14 : 12), k = o.order || "tuscan", lay = o.lay || "plain", q = r * 1.36, cy = y + h, top = r * 0.84;
    this.box(a - q, a + q, y, y + r * 0.42, c - q, c + q, lay, col, "b");
    const ch = k === "corinthian" ? r * 2.3 : k === "ionic" ? r * 0.95 : r * 1.0, fl = (k === "ionic" || k === "corinthian" || k === "doric") && o.flutes !== false && !this.low && r > 0.17;
    this.lathe(a, c, y + r * 0.42, PHONE ? [[r * 1.32, 0], [r * 1.18, r * 0.46], [r * 1.02, r * 0.56]] : [[r * 1.3, 0], [r * 1.33, r * 0.14], [r * 1.12, r * 0.30], [r * 1.16, r * 0.46], [r * 1.02, r * 0.56]], seg, lay, col);
    const s0 = r * 0.98, s1 = h - ch - r * 0.42, sh = PHONE ? [[r, s0], [top, s1]] : [[r, s0], [r * 0.965, s0 + (s1 - s0) * 0.52], [top, s1]];
    if (!fl) this.lathe(a, c, y, sh, seg, lay, col);
    else {                                                                        // fluted: hollow facets between fillets
      const n = r > 0.3 ? 20 : 16;
      for (let i = 0; i < n; i++) for (let j = 0; j + 1 < sh.length; j++) {
        const t = [i, i + 0.55, i + 1].map((v) => v / n * 6.28319), R = [1, 0.91, 1], g = (m, e) => [a + Math.cos(t[m]) * sh[e][0] * R[m], y + sh[e][1], c + Math.sin(t[m]) * sh[e][0] * R[m]];
        for (let m = 0; m < 2; m++) this.poly([g(m + 1, j), g(m, j), g(m, j + 1), g(m + 1, j + 1)], lay, col);
      }
    }
    if (!PHONE) this.lathe(a, c, y + s1 - r * 0.02, [[top, 0], [top * 1.13, r * 0.09], [top, r * 0.17]], seg, lay, col);
    const ct = cy - ch - r * 0.42 + r * 0.14;
    if (k === "corinthian") {
      this.lathe(a, c, ct, [[top * 0.95, 0], [top * 1.02, ch * 0.4], [top * 1.32, ch * 0.86]], seg, lay, EK.shade(col, 0.9));
      if (!this.low) for (let row = 0; row < 2; row++) for (let i = 0; i < 8; i++) {
        const t = (i + row * 0.5) / 8 * 6.2832, y0 = ct + ch * (row ? 0.16 : 0), hh = ch * (row ? 0.62 : 0.42), r0 = top * 1.03;
        this.turn(a + Math.cos(t) * r0, c + Math.sin(t) * r0, t - Math.PI / 2, () => { const w = top * 0.3; this.poly([[-w, y0, 0.0], [w, y0, 0.0], [w * 0.9, y0 + hh * 0.7, top * 0.12], [-w * 0.9, y0 + hh * 0.7, top * 0.12]], lay, col); this.poly([[-w * 0.9, y0 + hh * 0.7, top * 0.12], [w * 0.9, y0 + hh * 0.7, top * 0.12], [w * 0.4, y0 + hh, top * 0.42], [-w * 0.4, y0 + hh, top * 0.42]], lay, EK.shade(col, 1.04)); this.poly([[-w * 0.4, y0 + hh, top * 0.42], [w * 0.4, y0 + hh, top * 0.42], [w * 0.3, y0 + hh * 0.86, top * 0.5], [-w * 0.3, y0 + hh * 0.86, top * 0.5]], lay, col); });
      }
    } else this.lathe(a, c, ct, [[top, 0], [top, ch * 0.34], [top * 1.36, ch * 0.80]], seg, lay, col);
    if (k === "ionic") for (const s of [-1, 1]) for (const e of [-1, 1]) {
      const vr = r * 0.46, va = a + s * r * 1.02, vb = cy - r * 0.42 - vr * 0.75;
      const big = r > 0.34 && !PHONE, vn = big ? 14 : 10, disc = (q, k, d, f) => this.panel(EK.arc(va, vb, vr * q, 0, 6.2832 * (k - 1) / k, k - 1), c * e + r * 0.98 + d, lay, f ? EK.shade(col, f) : col);
      this.rod([va, vb, c + e * r * 0.98 - e * 0.001], [va, vb, c + e * r * 0.2], vr, vn, lay, col);
      this.at2(e, () => { disc(1, vn, 0); if (big) { disc(0.8, 12, 0.006, 0.76); disc(0.62, 10, 0.016); disc(0.44, 8, 0.02, 0.76); disc(0.24, 6, 0.04); } else disc(0.5, 6, 0.012, 0.82); });
    }
    const ab = r * (k === "corinthian" ? 1.42 : 1.36); this.box(a - ab, a + ab, cy - r * 0.42 + r * 0.14, cy, c - ab, c + ab, lay, col, "t");
    return this;
  };
  // an engaged pier: base, shaft with a sunk panel, cap. in the face frame, standing c0..c0+d out
  SP.pilaster = function (a, w, y0, y1, c0, d, col, o) {
    o = o || {}; const h = w / 2, lay = o.lay || "plain", cp = Math.min(0.34, w * 0.62), F = [[a - h, c0], [a - h, c0 + d], [a + h, c0 + d], [a + h, c0]];
    this.box(a - h, a + h, y0, y1, c0, c0 + d, lay, col, "kbt");
    if (o.panel !== false && w > 0.34) { const e = w * 0.2; this.box(a - h + e, a + h - e, y0 + 0.5, y1 - cp - 0.18, c0 + d, c0 + d + 0.022, lay, EK.shade(col, 0.96), "kb"); }
    this.sweep(F, y0, EK.prof.base(0.30, 0.06), lay, col, { open: true }); this.sweep(F, y1 - cp, EK.prof.cap(cp, 0.09), lay, col, { open: true }); this.sweep(F, y1 - cp - 0.12, EK.prof.string(0.06, 0.025), lay, col, { open: true });
    return this;
  };
  // a balustrade along a plan path (its left is the outside): piers at the corners and every o.bay metres
  SP.balustrade = function (path, y, h, col, o) {
    o = o || {}; const closed = o.closed, n = path.length, pw = o.pier || 0.34, th = 0.12, lay = o.lay || "plain", BR = h - 0.30, sm = this.low;
    const up = y > 5, far = y > 8, bal = (far ? [[0.05, 0], [0.036, 0.08], [0.076, 0.28], [0.032, 0.74], [0.052, 1]] : [[0.05, 0], [0.034, 0.08], [0.069, 0.27], [0.03, 0.72], [0.048, 0.86], [0.05, 1]]).map((p) => [p[0] * (o.fat || 1), p[1] * BR]);
    this.sweep(path, y, [[-0.12, 0], [0.12, 0], [0.12, 0.11], [0.09, 0.14], [-0.09, 0.14], [-0.12, 0.11]], lay, col, { closed: closed, loop: true }); this.sweep(path, y + h - 0.16, [[-0.10, 0], [0.10, 0], [0.13, 0.05], [0.13, 0.11], [0.10, 0.16], [-0.10, 0.16], [-0.13, 0.11], [-0.13, 0.05]], lay, col, { closed: closed, loop: true });
    const pier = (a, c, ang) => this.turn(a, c, ang, () => { const p = pw / 2; this.box(-p, p, y, y + h, -p, p, lay, col, "bt"); this.box(-p - 0.03, p + 0.03, y, y + 0.16, -p - 0.03, p + 0.03, lay, col, "b"); this.box(-p - 0.045, p + 0.045, y + h - 0.02, y + h + 0.09, -p - 0.045, p + 0.045, lay, col); if (o.urns) this.urn(0, 0, y + h + 0.09, o.urnH || 0.62, col); else if (o.balls) this.lathe(0, 0, y + h + 0.09, [[0.07, 0], [0.05, 0.06], [0.13, 0.13], [0.16, 0.22], [0.13, 0.32], [0, 0.39]], 8, lay, col); });
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p = path[i], q = path[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), ang = Math.atan2(q[1] - p[1], q[0] - p[0]); if (l < 0.3) continue;
      const m = Math.max(1, Math.round(l / (o.bay || 2.4)));
      for (let k = o.ends === false && !i && !closed ? 1 : 0; k < m + (!closed && i === n - 2 && o.ends !== false ? 1 : 0); k++) pier(p[0] + (q[0] - p[0]) * k / m, p[1] + (q[1] - p[1]) * k / m, ang);
      this.turn(p[0], p[1], ang, () => {
        for (let k = 0; k < m; k++) { const a0 = l * k / m + pw / 2 + 0.05, a1 = l * (k + 1) / m - pw / 2 - 0.05, b = Math.max(1, Math.round((a1 - a0) / (sm || far ? 0.3 : 0.25))); if (a1 - a0 < 0.15) continue; for (let j = 0; j < b; j++) { const a = a0 + (a1 - a0) * (j + 0.5) / b; if (sm) this.box(a - 0.04, a + 0.04, y + 0.12, y + h - 0.14, -0.04, 0.04, lay, col, "bt"); else this.lathe(a, 0, y + 0.13, bal, up ? 5 : 6, lay, col); } }
      });
    }
    return this;
  };
  // an iron rail along a plan path: standards, a hand rail, thin bars (o.belly: bowed balcony bars)
  SP.railing = function (path, y, h, col, o) {
    o = o || {}; const n = path.length, bar = o.bar || 0.016, step = (o.step || 0.125) * (PHONE ? 2.4 : this.low ? 1.5 : 1);
    this.sweep(path, y + h - 0.05, [[-0.025, 0], [0.025, 0], [0.025, 0.035], [0, 0.05], [-0.025, 0.035]], "plain", col, { closed: o.closed, loop: true }); this.sweep(path, y + 0.07, [[-0.014, 0], [0.014, 0], [0.014, 0.028], [-0.014, 0.028]], "plain", col, { closed: o.closed, loop: true });
    if (o.scroll && !this.low) this.sweep(path, y + h - 0.2, [[-0.01, 0], [0.01, 0], [0.01, 0.02], [-0.01, 0.02]], "plain", col, { closed: o.closed, loop: true });
    for (let i = 0; i < (o.closed ? n : n - 1); i++) {
      const p = path[i], q = path[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.05) continue;
      this.turn(p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0]), () => {
        const m = Math.max(1, Math.round(l / step)), pw = 0.024;
        for (let k = 0; k <= m; k++) { const a = l * k / m, e = k === 0 || k === m; if (e) this.box(a - pw, a + pw, y, y + h + 0.02, -pw, pw, "plain", col, "b"); else if (o.belly) { const B = [[0.09, 0], [0.2, 0.09], [0.45, 0.13], [0.7, 0.05], [0.97, 0]]; for (let j = 0; j + 1 < B.length; j++) this.beam([a, y + h * B[j][0], B[j][1]], [a, y + h * B[j + 1][0], B[j + 1][1]], bar, bar, "plain", col); } else this.box(a - bar / 2, a + bar / 2, y + 0.08, y + h - 0.045, -bar / 2, bar / 2, "plain", col, "btl"); if (o.spear) this.lathe(a, 0, y + h, [[0.012, 0], [0.028, 0.06], [0, 0.16]], 4, "plain", o.gilt || col, { flat: true }); }
      });
    }
    return this;
  };
  SP.urn = function (a, c, y, h, col, plant) {
    this.box(a - h * 0.2, a + h * 0.2, y, y + h * 0.1, c - h * 0.2, c + h * 0.2, "plain", col, "b");
    this.lathe(a, c, y + h * 0.1, [[0.15, 0], [0.07, 0.14], [0.27, 0.34], [0.33, 0.52], [0.27, 0.72], [0.38, 0.86], [0.30, 0.86], [0, 0.78]].map((p) => [p[0] * h, p[1] * h]), 12, "plain", col);
    if (plant != null) this.blob(a, y + h * 1.12, c, h * 0.42, h * 0.38, plant, 3);
    return this;
  };
  // a six-sided iron lantern, s its scale (1: 0.76 across, 1.4 high), its floor at y; o.glass false: the cage alone
  SP.lantern = function (a, y, c, s, dk, o) {
    const F = { flat: true }, g = (p) => p.map((q) => [q[0] * s, q[1] * s]);
    this.lathe(a, c, y, g([[0.05, 0], [0.30, 0.06], [0.36, 0.14]]), 6, "plain", dk, F); if (!o || o.glass !== false) this.lathe(a, c, y + 0.14 * s, g([[0.31, 0], [0.38, 0.72]]), 6, "glassw", 0xffe9b8, F);
    for (let i = 0; i < 6; i++) { const t = i / 6 * 6.2832, x = Math.cos(t) * s, z = Math.sin(t) * s; this.beam([a + x * 0.33, y + 0.14 * s, c + z * 0.33], [a + x * 0.40, y + 0.86 * s, c + z * 0.40], 0.035 * s, 0.035 * s, "plain", dk); }
    return this.lathe(a, c, y + 0.86 * s, g([[0.46, 0], [0.44, 0.06], [0.2, 0.3], [0.08, 0.42], [0.05, 0.5]]), 6, "plain", dk, F);
  };
  // an anthemion of nothing fancier than a turned finial
  SP.finial = function (a, c, y, h, col) { return this.lathe(a, c, y, [[0.10, 0], [0.05, 0.10], [0.05, 0.2], [0.16, 0.38], [0.04, 0.6], [0.02, 0.8], [0, 1]].map((p) => [p[0] * h, p[1] * h]), 8, "plain", col); };

  /* ---- STEPS: a flight in front of the plane c = c0, falling to the ground y0 from y1; o.wing: it spreads at its foot;
     o.cheeks: walls each side with a cap. Returns its treads as [a0, a1, c0, c1, top] for platforms. */
  SP.steps = function (a0, a1, c0, y0, y1, lay, col, o) {
    o = o || {}; const n = Math.max(1, Math.round((y1 - y0) / (o.riser || 0.16))), r = (y1 - y0) / n, tr = o.tread || 0.34, out = [], nose = EK.shade(col, 1.03);
    for (let i = 0; i < n; i++) { const c1 = c0 + tr * (i + 1), cb = c0 + tr * i, top = y1 - r * (i + 1) + r, w = (o.wing || 0) * i / Math.max(1, n - 1); const A = a0 - w, B = a1 + w; this.box(A, B, y0 - 0.02, top - 0.04, cb - 0.01, c1 - 0.025, lay, col, "bk"); this.box(A - 0.02, B + 0.02, top - 0.04, top, cb - 0.02, c1, "plain", nose, "k"); out.push([A, B, cb, c1, top]); }
    if (o.cheeks) for (const s of [-1, 1]) { const w = 0.34, a = s < 0 ? a0 - w - 0.03 : a1 + 0.03, c1 = c0 + tr * n + 0.1, ht = o.cheekH != null ? y1 + o.cheekH : y1 + 0.06; this.box(a, a + w, y0 - 0.02, ht, c0 - 0.01, c1, lay, col, "bk"); this.box(a - 0.05, a + w + 0.05, ht, ht + 0.09, c0 - 0.01, c1 + 0.05, "plain", nose, "k"); out.cheeks = out.cheeks || []; out.cheeks.push([a, a + w, c0, c1, ht]); }
    return out;
  };

  /* ---- WINDOWS that are not the shell's: a bay's, a dormer's, a wing's. In the plane c, set back in its frame; F.pane (the
     host's) paints the room behind it. o: frame, nx, ny lights, arch, sill, deep, glassCol */
  SP.sash = function (a0, a1, b0, b1, c, o) {
    o = o || {}; const fc = o.frame != null ? o.frame : 0xf0ede4, fw = o.fw || 0.07, d = o.deep != null ? o.deep : 0.10, ar = o.arch || 0, sp = b1 - ar, am = (a0 + a1) / 2, R = (a1 - a0) / 2;
    const head = ar ? EK.arc(am, sp, R, 0, Math.PI, ARCH, ar) : [[a1, b1], [a0, b1]], P = [[a0, b0], [a1, b0]].concat(head);
    this.glass(P, c - d, o.pane);
    this.rake([[a0, b0], [a0, sp]].concat(ar ? head.slice().reverse().slice(1, -1) : [[a0, b1], [a1, b1]].slice(ar ? 9 : 0), [[a1, sp], [a1, b0]]).filter((p, i, A) => !i || Math.hypot(p[0] - A[i - 1][0], p[1] - A[i - 1][1]) > 1e-3), c - d, [[-fw, 0], [-fw, 0.05], [0.0, 0.06], [0, 0]], "plain", fc, { closed: true });
    const nx = o.nx || Math.max(1, Math.round((a1 - a0) / 0.5)), ny = o.ny || Math.max(1, Math.round((b1 - b0) / 0.5)), mb = 0.022;
    for (let i = 1; i < nx; i++) { const a = a0 + (a1 - a0) * i / nx, u = (a - am) / R, t = ar ? sp + ar * Math.sqrt(Math.max(0, 1 - u * u)) : b1; this.box(a - mb / 2, a + mb / 2, b0 + fw * 0.6, t - fw * 0.6, c - d + 0.001, c - d + 0.035, "plain", fc, "kbt"); }
    for (let i = 1; i < ny; i++) { const b = b0 + (b1 - b0) * i / ny, w = b > sp && ar ? R * Math.sqrt(Math.max(0, 1 - Math.pow((b - sp) / ar, 2))) : R, h = o.meet && i === ny / 2 ? 0.05 : mb; this.box(am - w + fw * 0.6, am + w - fw * 0.6, b - h / 2, b + h / 2, c - d + 0.001, c - d + (h > mb ? 0.045 : 0.033), "plain", fc, "klr"); }
    if (o.sill !== false) this.box(a0 - 0.08, a1 + 0.08, b0 - 0.09, b0 + 0.008, c - d, c + 0.07, "plain", o.sillCol != null ? o.sillCol : fc);
    if (this.pane && o.room !== false) { const w = this.world(am, 0, c - d + 0.004), f = this.f; this.pane(w[0], w[1] + (b0 + sp + ar * 0.55) / 2, w[2], a1 - a0 - fw * 2, sp + ar * 0.55 - b0 - fw * 2, f.nx, f.nz); }
    return this;
  };
  // an architrave round an opening (its round head: arch), a keystone; hood "flat" | "gable" | "arch" over it on consoles
  SP.surround = function (h, c, w, d, col, o) {
    o = o || {}; const lay = o.lay || "plain", ar = h.arch || 0, sp = h.y1 - ar, am = (h.t0 + h.t1) / 2, R = (h.t1 - h.t0) / 2, foot = o.foot != null ? o.foot : h.y0;
    const path = [[h.t0, foot]].concat(ar ? EK.arc(am, sp, R, Math.PI, 0, ARCH, ar - 0.02) : [[h.t0, h.y1], [h.t1, h.y1]], [[h.t1, foot]]);
    this.rake(path, c, EK.prof.archi(w, d), lay, col);
    if (o.key) { const kh = w * 1.7, kb = w * 0.34, kt = w * 0.56, y = h.y1 - 0.02; const K = [[am - kb, y], [am + kb, y], [am + kt, y + kh], [am - kt, y + kh]]; this.panel(K, c + d + 0.05, lay, col); for (let i = 0; i < 4; i++) { const p = K[i], q = K[(i + 1) % 4]; this.poly([[q[0], q[1], c + d + 0.05], [p[0], p[1], c + d + 0.05], [p[0], p[1], c], [q[0], q[1], c]], lay, col); } }
    if (o.sill) { this.box(h.t0 - w - 0.05, h.t1 + w + 0.05, h.y0 - 0.12, h.y0 + 0.006, c - 0.02, c + d + 0.09, lay, col, "k"); if (o.sill === "corbel") for (const s of [h.t0 - w * 0.4, h.t1 + w * 0.4]) this.console(s, h.y0 - 0.12, 0.05, 0.22, d + 0.05, col); }
    if (o.hood) {
      const y = h.y1 + w + (o.frieze || 0.14), L = h.t0 - w - 0.06, Q = h.t1 + w + 0.06, dp = o.hoodD || 0.26, F = [[L, c - 0.01], [L, c + 0.05], [Q, c + 0.05], [Q, c - 0.01]];
      this.box(L + 0.06, Q - 0.06, h.y1 + w, y, c - 0.01, c + 0.05, lay, col, "kbt"); this.sweep(F, y, EK.prof.cornice(0.17, dp - 0.05), lay, col, { open: true });
      if (o.consoles !== false && !PHONE) for (const s of [L + 0.09, Q - 0.09]) this.console(s, y + 0.02, 0.06, 0.34, dp * 0.8, col);
      const y2 = y + 0.17, hw = (Q - L) / 2 + dp - 0.05, rk = PHONE ? [[-0.02, 0], [-0.02, dp], [0.13, dp], [0.13, 0]] : [[-0.02, 0], [-0.02, dp * 0.7], [0.06, dp * 0.76], [0.09, dp], [0.13, dp], [0.13, 0]];
      if (o.hood === "gable") { const rs = hw * 0.42; this.panel([[am - hw + 0.1, y2], [am + hw - 0.1, y2], [am, y2 + rs - 0.05]], c + 0.09, lay, EK.shade(col, 0.95)); this.rake([[am - hw, y2], [am, y2 + rs], [am + hw, y2]], c - 0.01, rk, lay, col); }
      else if (o.hood === "arch") { const rr = hw * 0.45; this.panel(EK.arc(am, y2, hw - 0.1, 0, Math.PI, PHONE ? 6 : 8, rr - 0.06), c + 0.09, lay, EK.shade(col, 0.95)); this.rake(EK.arc(am, y2, hw, Math.PI, 0, PHONE ? 6 : 9, rr), c - 0.01, rk, lay, col); }
    }
    return this;
  };
  // louvred shutters folded back either side of an opening
  SP.shutters = function (h, c, col, o) {
    o = o || {}; const w = o.w || (h.t1 - h.t0) / 2, y0 = h.y0, y1 = h.y1 - (h.arch ? h.arch * 0.35 : 0), off = o.off != null ? o.off : 0.03, th = 0.045, d = c + th;
    for (const s of [-1, 1]) {
      const a = s < 0 ? h.t0 - off - w : h.t1 + off; this.box(a, a + w, y0, y1, c, d, "plain", col, "kf");
      this.poly([[a, y0, d], [a + w, y0, d], [a + w, y1, d], [a, y1, d]], "louvre", col, { uv: [[0.002, 0.002], [0.998, 0.002], [0.998, 0.998], [0.002, 0.998]] });
      if (o.iron !== false && !PHONE) for (const r of [y0 + (y1 - y0) * 0.03, y1 - (y1 - y0) * 0.03]) { const x = s < 0 ? a + w - 0.14 : a, X = s < 0 ? a + w + 0.02 : a + 0.14, e = d + 0.01; this.poly([[x, r - 0.016, e], [X, r - 0.016, e], [X, r + 0.016, e], [x, r + 0.016, e]], "plain", 0x1c1c1e); }
    }
    return this;
  };

  /* ---- A PROJECTION: plan points [[a, c]] in the face frame from the wall and back to it.
     canted / square / round */
  EK.plan = {
    square: (a, w, d) => [[a - w / 2, 0], [a - w / 2, d], [a + w / 2, d], [a + w / 2, 0]],
    canted: (a, w, d, k) => { const e = k || Math.min(d, w * 0.3); return [[a - w / 2, 0], [a - w / 2 + e, d], [a + w / 2 - e, d], [a + w / 2, 0]]; },
    bow: (a, w, d, n) => EK.arc(a, 0, w / 2, Math.PI, 0, n || 8, d),
    // most of a circle centred at depth c
    round: (a, c, r, n, from) => { const f = from != null ? from : Math.asin(Math.min(1, c / r)); return EK.arc(a, c, r, Math.PI + f, -f, n || 12); },
  };
  // each straight piece of a plan path as a frame: a from its left end, c = 0 on its line
  SP.each = function (path, fn, closed) { const n = path.length; for (let i = 0; i < (closed ? n : n - 1); i++) { const p = path[i], q = path[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 0.02) this.turn(p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0]), () => fn(l, i)); } return this; };
  // a roof from a plan path up to one point (a, c, y1): a turret's cone, a bay's half pyramid; o.over, o.kick
  SP.spire = function (path, y0, y1, a, c, lay, col, o) {
    o = o || {}; const M = mitres(path, o.closed), n = path.length, ov = o.over != null ? o.over : 0.3, k = o.kick || 0.16, rise = y1 - y0, m = o.closed ? n : n - 1;
    const E = path.map((p, i) => [p[0] + M[i][0] * ov, y0 - (o.drop != null ? o.drop : 0.1), p[1] + M[i][1] * ov]), Q = path.map((p) => [p[0] + (a - p[0]) * k, y0 + rise * k * 0.62, p[1] + (c - p[1]) * k]), T = [a, y1, c];
    for (let i = 0; i < m; i++) { const j = (i + 1) % n, sm = o.smooth; const nn = (p) => { const d = norm([p[0] - a, 0, p[2] - c]), g = Math.hypot(Q[i][0] - a, Q[i][2] - c) / Math.max(0.1, y1 - Q[i][1]); return norm([d[0], g, d[2]]); }; this.poly([E[i], E[j], Q[j], Q[i]], lay, col, sm ? { ns: [nn(E[i]), nn(E[j]), nn(Q[j]), nn(Q[i])] } : null); this.poly([Q[i], Q[j], T], lay, col, sm ? { ns: [nn(Q[i]), nn(Q[j]), norm([nn(Q[i])[0] + nn(Q[j])[0], nn(Q[i])[1] * 2, nn(Q[i])[2] + nn(Q[j])[2]])] } : null); }
    if (o.eave !== false) this.eaves(path, o.closed, E[0][1], ov, o);
    if (o.finial != null) this.finial(a, c, y1 - 0.08, o.finialH || 0.9, o.finial);
    return this;
  };

  // a stack rising from y0 to y1, w along a by d; o: lay, cap colour, pots, panels
  SP.chimney = function (a, c, y0, y1, w, d, lay, col, o) {
    o = o || {}; const cap = o.cap != null ? o.cap : EK.shade(col, 1.1), ring = (g) => [[a - w / 2 - g, c + d / 2 + g], [a + w / 2 + g, c + d / 2 + g], [a + w / 2 + g, c - d / 2 - g], [a - w / 2 - g, c - d / 2 - g]], R = ring(0), CL = { closed: true };
    this.box(a - w / 2, a + w / 2, y0, y1 - 0.02, c - d / 2, c + d / 2, lay, col, "bt");
    if (o.band !== false) this.sweep(R, y1 - 0.75, EK.prof.string(0.12, 0.06), o.capLay || "plain", cap, CL);
    this.sweep(R, y1 - 0.34, [[0, 0], [0.05, 0.08], [0.11, 0.17], [0.11, 0.28], [-0.02, 0.36]], o.capLay || "plain", cap, CL);
    this.poly([[a - w / 2 - 0.03, y1 + 0.02, c + d / 2 + 0.03], [a + w / 2 + 0.03, y1 + 0.02, c + d / 2 + 0.03], [a + w / 2 + 0.03, y1 + 0.02, c - d / 2 - 0.03], [a - w / 2 - 0.03, y1 + 0.02, c - d / 2 - 0.03]], "plain", EK.shade(cap, 0.6));
    const n = o.pots != null ? o.pots : Math.max(1, Math.round(w / 0.42)); for (let i = 0; i < n; i++) this.lathe(a - w / 2 + w * (i + 0.5) / n, c, y1, [[0.15, 0], [0.105, 0.09], [0.10, 0.42], [0.13, 0.47], [0.12, 0.52], [0.085, 0.4]], 7, "plain", o.pot != null ? o.pot : 0xa9643f);
    return this;
  };

  /* ---- PLANTS ----------------------------------------------------------------------------- */
  // a clipped or shaggy body of leaves
  SP.blob = function (a, y, c, r, ry, col, salt, o) {
    o = o || {}; const U = PHONE ? 7 : 12, V = PHONE ? 4 : 7, k = o.rough != null ? o.rough : 0.12, s0 = (salt || 0) * 13 + 7, pt = (i, j) => { const t = i / U * 6.28319, p = j / V * Math.PI - Math.PI / 2, m = 1 + k * (hash(i % U, j, s0) - 0.5) * 2 * (j && j < V ? 1 : 0), n = [Math.cos(t) * Math.cos(p), Math.sin(p), Math.sin(t) * Math.cos(p)]; return { p: [a + n[0] * r * m, y + n[1] * ry * m, c + n[2] * r * m], n: norm([n[0], n[1] * r / ry + 0.15, n[2]]), k: 0.62 + 0.42 * (j / V), uv: [t * r, p * ry] }; };
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const q = [pt(i + 1, j), pt(i, j), pt(i, j + 1), pt(i + 1, j + 1)].filter((v, x) => !(j === 0 && x === 0) && !(j === V - 1 && x === 3)); this.poly(q.map((v) => v.p), o.lay || "leaf", col, { ns: q.map((v) => v.n), ks: q.map((v) => v.k), uv: q.map((v) => v.uv) }); }
    return this;
  };
  // a shrub in flower: leaf col, and n round heads of radius h in flower on the upper side of it
  SP.bloom = function (a, y, c, r, ry, col, flower, salt, n, h) {
    this.blob(a, y, c, r, ry, col, salt, { rough: 0.32 });
    n = n || 9; h = h || r * 0.27; if (this.low) n = Math.ceil(n * 0.6); const m = this.low ? 4 : 6, s = (salt || 0) * 7 + 3;
    for (let i = 0; i < n; i++) {
      const p = 0.12 + 0.95 * ((i + 0.5) / n) + 0.1 * (hash(i, s, 1) - 0.5), t = i * 2.39996 + s, N = [Math.cos(t) * Math.cos(p), Math.sin(p), Math.sin(t) * Math.cos(p)], U = [-Math.sin(t), 0, Math.cos(t)], V = [U[1] * N[2] - U[2] * N[1], U[2] * N[0] - U[0] * N[2], U[0] * N[1] - U[1] * N[0]];
      const R = h * (0.8 + 0.45 * hash(i, s, 2)), k = EK.shade(flower, 0.84 + 0.3 * hash(i, s, 4)), o = [a + N[0] * r * 0.97, y + N[1] * ry * 0.97, c + N[2] * r * 0.97], at = (j, e, u) => { const g = j / m * 6.28319, x = Math.cos(g) * e * R, z = Math.sin(g) * e * R; return [o[0] + U[0] * x + V[0] * z + N[0] * u * R, o[1] + U[1] * x + V[1] * z + N[1] * u * R, o[2] + U[2] * x + V[2] * z + N[2] * u * R]; };
      for (let j = 0; j < m; j++) { this.poly([at(j + 1, 1, 0), at(j, 1, 0), at(j, 0.72, 0.55), at(j + 1, 0.72, 0.55)], "plain", EK.shade(k, 0.82)); this.poly([at(j + 1, 0.72, 0.55), at(j, 0.72, 0.55), at(0, 0, 0.8)], "plain", k); }
    }
    return this;
  };
  // a garden wall a0..a1 x c0..c1, h high to the top of its coping, a capped pier at each end. lay, col: what it is built of
  SP.yardWall = function (a0, a1, c0, c1, y, h, lay, col, cap) {
    const x = a1 - a0 >= c1 - c0, m = x ? (c0 + c1) / 2 : (a0 + a1) / 2, t = h > 1.4 ? 0.17 : 0.13, p = t + 0.09, lo = x ? a0 : c0, hi = x ? a1 : c1, soft = lay === "adobe";
    const on = (u0, u1, v, b, e, k, c, s) => x ? this.box(u0, u1, b, e, m - v, m + v, k, c, s) : this.box(m - v, m + v, b, e, u0, u1, k, c, s);
    if (cap == null) cap = EK.shade(col, soft ? 1.06 : 1.3);
    on(lo + p, hi - p, t, y - 0.1, y + h - 0.08, lay, col, "b"); on(lo + p, hi - p, t + 0.05, y + h - 0.08, y + h, soft ? lay : "flags", cap);
    for (const u of [lo + p, hi - p]) { on(u - p, u + p, p, y - 0.1, y + h + 0.1, lay, col, "b"); on(u - p - 0.05, u + p + 0.05, p + 0.05, y + h + 0.1, y + h + 0.19, soft ? lay : "flags", cap); }
    return this;
  };
  // low box round a bed, clipped: a0..a1 x c0..c1 to height h
  SP.hedge = function (a0, a1, c0, c1, y, h, col) {
    const L = Math.max(a1 - a0, c1 - c0), n = Math.max(1, Math.round(L / 1.6)), x = a1 - a0 >= c1 - c0, e = 0.035;
    for (let i = 0; i < n; i++) { const p = i / n, q = (i + 1) / n, w = (hash(i, a0 * 9, c0 * 9) - 0.5) * 0.05, A0 = x ? a0 + L * p : a0 - w, A1 = x ? a0 + L * q : a1 + w, C0 = x ? c0 - w : c0 + L * p, C1 = x ? c1 + w : c0 + L * q, H = y + h + w * 0.8, s = (x ? (i ? "l" : "") + (i < n - 1 ? "r" : "") : (i ? "k" : "") + (i < n - 1 ? "f" : "")) + "bt"; this.box(A0, A1, y - 0.05, H - 0.08, C0, C1, "leaf", col, s); this.hip(A0, A1, C0, C1, H - 0.08, [[0, 0], [e, 0.055], [0.12, 0.08]], "leaf", EK.shade(col, 1.12), { eave: false, no: s.replace("t", "").replace("b", ""), flat: EK.shade(col, 1.18) }); }
    return this;
  };
  // yew or box cut to a figure: "cone" | "ball" | "tiers" | "column"
  SP.topiary = function (a, c, y, h, kind, col, salt) {
    const r = h * 0.3, s = salt || 1;
    if (kind === "ball") { this.rod([a, y, c], [a, y + h * 0.5, c], 0.04, 6, "wood", 0x5a4633); return this.blob(a, y + h * 0.68, c, h * 0.32, h * 0.32, col, s, { rough: 0.04 }); }
    if (kind === "tiers") { this.rod([a, y, c], [a, y + h * 0.9, c], 0.04, 6, "wood", 0x5a4633); for (const q of [[0.24, 0.24], [0.55, 0.18], [0.82, 0.13]]) this.blob(a, y + h * q[0], c, h * q[1], h * q[1] * 0.75, col, s + q[0] * 9, { rough: 0.04 }); return this; }
    const P = kind === "column" ? [[r * 0.5, 0], [r * 0.62, 0.12], [r * 0.6, 0.55], [r * 0.4, 0.82], [0, 1]] : [[r * 1.02, 0], [r * 1.1, 0.06], [r * 0.62, 0.48], [r * 0.2, 0.9], [0, 1]];
    return this.lathe(a, c, y, P.map((p) => [p[0], p[1] * h]), 10, "leaf", col);
  };
  // a rosette of stiff blades: agave, yucca, tussock. h the length of a blade, n how many, up 0 flat .. 1 upright
  SP.rosette = function (a, c, y, h, n, up, col, salt) {
    const s = salt || 1; if (PHONE) n = Math.max(5, n >> 1);
    for (let i = 0; i < n; i++) {
      const t = i * 2.39996, e = up * (0.55 + 0.6 * i / n), L = h * (0.8 + 0.3 * hash(i, s, 3)), r = Math.cos(e) * L, u = Math.sin(e) * L, x = Math.cos(t), z = Math.sin(t), w = h * 0.11, m = [a + x * r * 0.45, y + u * 0.42, c + z * r * 0.45], q = [a + x * r, y + u, c + z * r], k = EK.shade(col, 0.82 + 0.3 * i / n);
      const A = [a - z * w * 0.6, y, c + x * w * 0.6], B = [a + z * w * 0.6, y, c - x * w * 0.6], D = [m[0] - z * w, m[1], m[2] + x * w], E = [m[0] + z * w, m[1], m[2] - x * w];
      for (const f of [[A, B, E, D], [D, E, q]]) { this.poly(f, "plain", k); this.poly(f.slice().reverse(), "plain", EK.shade(k, 0.8)); }
    }
    return this;
  };
  // a slim Italian cypress
  SP.cypress = function (a, c, y, h, col, salt) { const s = salt || 1, r = 0.5 + h * 0.045; this.rod([a, y, c], [a, y + 0.5, c], 0.09, 6, "wood", 0x5a4a3a); const P = [[0.25, 0.25], [0.75, 0.6], [1, 1.5], [0.98, h * 0.45], [0.7, h * 0.72], [0.32, h * 0.9], [0, h]]; return this.lathe(a, c, y, P.map((p, i) => [p[0] * r * (1 + (hash(i, s, 5) - 0.5) * 0.16), p[1]]), 9, "leaf", col); };
  // ivy on a piece of wall in the plane c: a stem that spreads, in overlapping mats of leaf, kept off the holes
  SP.ivy = function (a0, a1, y0, y1, c, col, holes, salt) {
    const g = this.low ? 0.6 : 0.36, nx = Math.max(2, Math.round((a1 - a0) / g)), ny = Math.max(2, Math.round((y1 - y0) / g)), s = salt || 1;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const u = (i + 0.5) / nx * 2 - 1, v = (j + 0.5) / ny, edge = 1.05 - Math.abs(u) * (0.75 + v * 0.5) - Math.pow(v, 1.6) * 0.75, h0 = hash(i, j, s), h1 = hash(i, j, s + 1), h2 = hash(i, j, s + 2);
      if (edge < h0 * 0.62) continue;
      const a = a0 + (a1 - a0) * (i + 0.5) / nx + (h1 - 0.5) * g * 0.6, b = y0 + (y1 - y0) * v + (h2 - 0.5) * g * 0.6, r = g * (0.62 + 0.3 * h0);
      if ((holes || []).some((h) => a > h.t0 - r * 0.8 && a < h.t1 + r * 0.8 && b > h.y0 - r * 0.8 && b < h.y1 + r * 0.8)) continue;
      const m = 6, P = []; for (let k = 0; k < m; k++) { const t = (k + h1) / m * 6.2832, q = r * (0.75 + 0.4 * hash(k, i * 31 + j, s + 3)); P.push([a + Math.cos(t) * q, b + Math.sin(t) * q, c + 0.02 + 0.02 * h2]); }
      const top = [a, b, c + 0.07 + 0.07 * h0]; for (let k = 0; k < m; k++) this.poly([P[k], P[(k + 1) % m], top], "leaf", EK.shade(col, 0.85 + 0.3 * h2));
    }
    return this;
  };

  /* ---- OUT OF THE SHEET ------------------------------------------------------------------------- */
  SP.geometry = function () {
    const P = this.P.all(), N1 = this.N.all();
    // (no face of one piece in the plane of another's: city/facade_openings.js apart. Of one stuff and paint or not: each is dirtied from its own foot up)
    if (C.facadeOpenings) { const L = [], R = this.R; for (let i = 0; i < R.length; i += 4) L.push(P, N1, R[i], R[i + 1], R[i + 2] + R[i + 3] + "\n" + i); C.facadeOpenings.apart(L); if (this.tell) this.tell(C.facadeOpenings.standing(L)); }
    const n = this.n, g = new THREE.BufferGeometry(), N = new Int8Array(n * 3), I = this.I.all();
    for (let i = 0; i < n * 3; i++) N[i] = Math.round(N1[i] * 127);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3, true));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.U.all()), 2));
    g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(this.K.all()), 3, true));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    for (const r of [this.P, this.N, this.U, this.K, this.I]) r.over();
    this.P = this.N = this.U = this.K = this.I = this.R = null;
    return g;
  };
  SP.mesh = function (name) {
    if (!this.n) return null;
    const m = new THREE.Mesh(this.geometry(), EK.material());
    m.name = name || "estate"; m.castShadow = true; m.receiveShadow = true; m._cbzExterior = true; m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  };
})();

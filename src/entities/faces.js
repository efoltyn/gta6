/* FACES. Whose head is on which body, as a surface.

   The shapes are measured, not drawn: tools/face/build.mjs reads them off the CC0 anatomy pack (assets/people) into
   src/entities/facedata.js, and this file makes people of them. The skin on them, the eyes, brows, lashes and teeth are
   the game's own. (The pack's own people stay off, entities/people.js.)

     A FACE IS A NUMBER (`id`, see idOf): the form (m f t c), whose heritage, one of 64 brothers or sisters, how heavy, how
     old, how the lips are painted. The same number is the same face on every machine and every day.
     THREE GRADES of one mesh. Near: 5,250 triangles, a face of its own for everybody, and it moves (`DO`: lids, jaw, brows,
     mouth). Middle: 1,140, one of a few dozen heads, no moving parts, so a crowd of them is a handful of draws; it can have
     its eyes shut or its mouth open (`look`). Far: 360, one of a dozen.
     THE SCALP, THE EARS AND THE NECK ARE THE FORM'S, the same on everybody: a cut of hair, a hat, a collar made for the
     form fits each of them. Only the face differs.

   Two sets of measures. HEAD MILLIMETRES: x across (+ is his left), y up from the chin (0) to the crown (243.6), z forward.
   HEAD UNITS: what the rest of the game builds heads in, a cube of 0.60 drawn narrower than it is high (D.unit: mm to a unit).
   data: tri/form/shape/does are half a head (x >= 0), the other half is its mirror; two more "points" at the end of every list
   are the eyeball's middle and its radius. shut: how closed in a point is, 0..255. kind: 0 skin, 1 behind the lips, 2 the
   neck's own rings, 3 ear. lids: the edge over and under the eye. seam: where the lips touch. jaw: its hinge (y, z) and
   how far it turns. */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {}), D = CBZ.FACE_DATA;      // (facedata.js, just before this one)
  const EYE_MAP = 1.12, IRIS = 0.345;                                      // (rad from the eye's axis: the edge of its picture, and of the iris)
  const cl = (t) => (t < 0 ? 0 : t > 1 ? 1 : t), lerp = (a, b, t) => a + (b - a) * t, sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), gs = (x, w) => Math.exp(-(x / w) * (x / w));

  // ==================================================================================================== the data
  const LUT = new Uint8Array(128); { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; for (let i = 0; i < 64; i++) LUT[A.charCodeAt(i)] = i; }
  function bytes(s) {
    const n = s.length, pad = s[n - 2] === "=" ? 2 : s[n - 1] === "=" ? 1 : 0, o = new Uint8Array(n / 4 * 3 - pad); let j = 0;
    for (let i = 0; i < n; i += 4) { const v = LUT[s.charCodeAt(i)] << 18 | LUT[s.charCodeAt(i + 1)] << 12 | (LUT[s.charCodeAt(i + 2) & 127] << 6) | LUT[s.charCodeAt(i + 3) & 127]; o[j++] = v >> 16; if (j < o.length) o[j++] = v >> 8; if (j < o.length) o[j++] = v; }
    return o;
  }
  const N = D.points, NP = N + 2, COUNT = [N, D.mid, D.far], TRI = D.tri.map((s) => new Uint16Array(bytes(s).buffer)), KIND = bytes(D.kind), SHUT = bytes(D.shut), FORM = {};
  for (const f in D.form) { const s = new Int16Array(bytes(D.form[f]).buffer), P = FORM[f] = new Float32Array(s.length); for (let i = 0; i < s.length; i++) P[i] = s[i] / D.scale; }
  const M0 = FORM.m, MID = new Uint8Array(N); for (let i = 0; i < N; i++) MID[i] = M0[i * 3] === 0 ? 1 : 0;       // (points on the middle line are nobody's mirror)
  const _ch = {};
  function change(name) {
    if (_ch[name]) return _ch[name];
    const [k, s] = name === "blink" ? D.blink : D.shape[name] || D.does[name], b = bytes(s), nb = Math.ceil(NP / 8), idx = []; for (let i = 0; i < NP; i++) if (b[i >> 3] >> (i & 7) & 1) idx.push(i);
    const q = new Int8Array(b.buffer, nb), d = new Float32Array(idx.length * 3); for (let i = 0; i < d.length; i++) d[i] = q[i] * k;
    return (_ch[name] = { idx: new Uint16Array(idx), d });
  }
  function add(P, name, w) { if (!w) return; const { idx, d } = change(name); for (let j = 0; j < idx.length; j++) { const o = idx[j] * 3; P[o] += d[j * 3] * w; P[o + 1] += d[j * 3 + 1] * w; P[o + 2] += d[j * 3 + 2] * w; } }

  // ==================================================================================================== who
  /* The heritages (entities/heritage.js ids), as shares of the three measured ancestries [african, asian, the rest is
     european] and what else is theirs: + and - are the pack's own words for one feature at a time (D.shape). */
  const HER = {
    black: [0.92, 0.00, {}], caribbean: [0.78, 0.06, {}], white: [0.00, 0.00, {}], easteuro: [0.00, 0.08, { cheekbones: 0.35, round: 0.18, noseLong: -0.1 }],
    latino: [0.14, 0.30, {}], centralam: [0.10, 0.52, { round: 0.2, noseWide: 0.15 }], carlatino: [0.46, 0.08, {}], mexican: [0.05, 0.46, { noseHump: 0.15, cheekbones: 0.15 }],
    eastasian: [0.00, 1.00, {}], seasian: [0.16, 0.78, { noseWide: 0.25, lipLow: 0.2, lipUp: 0.2 }], filipino: [0.10, 0.72, { noseWide: 0.15, round: 0.15 }], native: [0.02, 0.56, { cheekbones: 0.5, noseHump: 0.4, noseLong: 0.25, square: 0.2 }],
    islander: [0.34, 0.50, { noseWide: 0.45, square: 0.4, chinWide: 0.25 }], mideast: [0.08, 0.02, { noseHump: 0.45, noseLong: 0.35, eyeBig: 0.15 }], southasian: [0.22, 0.12, { noseLong: 0.2, eyeBig: 0.25, lipLow: 0.15, bridgeWide: -0.1 }], mixed: [0.42, 0.14, {}],
  };
  const HID = Object.keys(HER), hix = {}; HID.forEach((h, i) => { hix[h] = i; });
  // how far people of one family lie apart, one feature at a time
  const SPREAD = { noseWide: 0.30, noseLong: 0.26, noseHump: 0.30, bridgeWide: 0.30, tipWide: 0.34, wings: 0.26, chinOut: 0.20, chinWide: 0.26, chinLong: 0.10, cheekbones: 0.30, mouthWide: 0.28, lipLow: 0.30, lipUp: 0.30, eyeBig: 0.20, eyeOpen: 0.24, browHigh: 0.35 };
  const SEX = { m: { square: 0.16, chinWide: 0.14, eyeOpen: 0.42, noseLong: 0.05 }, f: { eyeBig: 0.66, eyeOpen: 0.52, lipLow: 0.16, lipUp: 0.20, noseWide: -0.30, noseLong: -0.22, tipWide: -0.25, wings: -0.18, chinWide: -0.34, oval: 0.42, cheekbones: 0.25 }, t: { eyeOpen: 0.42, eyeBig: 0.15 }, c: { eyeOpen: 0.34, lipLow: 0.1 } };
  const FAMILY = [["black", "caribbean", "mixed", "carlatino"], ["white", "easteuro"], ["eastasian", "filipino", "seasian"], ["mideast", "southasian"], ["latino", "mexican", "centralam", "native"], ["islander"]];
  const famOf = HID.map((h) => FAMILY.findIndex((l) => l.includes(h))), CODE = "mftc";
  // form 2 bits, heritage 5, seed 6, weight 3 (-2..2), years 2 (0 young, 1 in between, 2 old), paint 2
  function idOf(o) {
    const f = Math.max(0, CODE.indexOf(o.form || "m")), h = hix[o.heritage] != null ? hix[o.heritage] : 2, kid = f > 1;
    return f + 4 * (h + 32 * (((o.seed | 0) & 63) + 64 * (Math.max(0, Math.min(4, (o.weight | 0) + 2)) + 8 * ((kid ? 0 : Math.max(0, Math.min(2, o.years | 0))) + 4 * (f === 1 ? (o.paint | 0) & 3 : 0)))));
  }
  const partsOf = (id) => ({ form: CODE[id & 3], her: (id >> 2) & 31, seed: (id >> 7) & 63, weight: ((id >> 13) & 7) - 2, years: (id >> 16) & 3, paint: (id >> 18) & 3 });
  const painted = (id, paint) => { const p = partsOf(id); return idOf({ form: p.form, heritage: HID[p.her], seed: p.seed, weight: p.weight, years: p.years, paint }); };
  // the head of a crowd nearest to him: his family's, heavy or not, old or not
  function midOf(id) { const p = partsOf(id); return idOf({ form: p.form, heritage: FAMILY[famOf[p.her]][0], seed: 61, weight: p.weight > 1 ? 2 : 0, years: p.years > 1 ? 2 : 0 }); }
  function farOf(id) { const p = partsOf(id), w = HER[HID[p.her]]; return idOf({ form: p.form, heritage: w[0] > 0.4 ? "black" : w[1] > 0.45 ? "eastasian" : "white", seed: 61, weight: 0, years: 0 }); }

  function dice(id) { let s = (Math.imul(id + 1, 2654435761) ^ 0x9e3779b9) >>> 0; const r = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; r(); return r; }
  const _who = new Map();
  /* One face: {P: half a head in millimetres, eye: [x, y, z, r], off: what is not the same left and right, form, ...} */
  function solve(id) {
    let K = _who.get(id); if (K) return K;
    K = worked(id);
    // (its points are read when a head is cut, and worked out again for it in a quarter of a millisecond unless somebody still has them:
    // sixteen kilobytes a face and some hundreds of faces known, they were the largest thing of one kind that lay packed, six megabytes)
    if (typeof WeakRef === "function") { let kept = new WeakRef(K.P); Object.defineProperty(K, "P", { get() { let P = kept.deref(); if (!P) kept = new WeakRef(P = worked(id).P); return P; } }); }
    if (_who.size > 400) _who.clear(); _who.set(id, K); return K;
  }
  function worked(id) {
    const p = partsOf(id), f = p.form, H = HER[HID[p.her]] || HER.white, fem = f === "f", kid = f === "c" || f === "t", P = FORM[f].slice(), all = p.seed >= 61, r = dice((id & 0xffff) * 7 + (p.seed << 4)), n = () => (r() + r() + r() - 1.5) * 1.35, w = {};
    // ancestry: what it is on average, and a little to either side
    let a = H[0], e = H[1]; { const j = all ? 0 : 0.16; a += n() * j * (a > 0.02 ? 1 : 0.15); e += n() * j * (e > 0.02 ? 1 : 0.15); a = cl(a); e = cl(Math.min(e, 1 - a)); }
    const c = 1 - a - e, soft = f === "c" ? 0.55 : f === "t" ? 0.8 : 1;
    for (const [s, k] of kid ? [["M", 0.5], ["F", 0.5]] : [[fem ? "F" : "M", 1]]) { add(P, "african" + s, (a - c) * k * soft); add(P, "asian" + s, (e - c) * k * soft); }
    for (const k in SPREAD) w[k] = all ? 0 : n() * SPREAD[k] * soft;
    if (!all) { const u = r(), s = 0.10 + 0.30 * r(); w[u < 0.4 ? "oval" : u < 0.7 ? "round" : "square"] = s * soft; }
    for (const L of [H[2], SEX[f]]) for (const k in L) w[k] = (w[k] || 0) + L[k] * (L === H[2] ? soft : 1);
    if (fem && w.square > 0) w.square *= 0.5;
    if (p.years) { const y = p.years > 1 ? 0.92 : 0.40; add(P, fem ? "oldF" : "oldM", y); w.lipUp = (w.lipUp || 0) - 0.35 * y; if (fem) w.lipLow = (w.lipLow || 0) - 0.30 * y; w.eyeOpen = (w.eyeOpen || 0) - 0.2 * y; }
    for (const k in w) { const v = Math.max(-1, Math.min(1, w[k])), nm = k + (v > 0 ? "+" : "-"); if (D.shape[nm]) add(P, nm, Math.abs(v)); }
    if (p.weight) add(P, p.weight > 0 ? "fat" : "thin", p.weight > 0 ? p.weight * 0.55 : -p.weight * 0.5);
    const eye = [P[N * 3], P[N * 3 + 1], P[N * 3 + 2], P[N * 3 + 3]];
    if (p.years) sag(P, (p.years > 1 ? 1 : 0.35) * (fem ? 1 : 0.45));
    seatBall(P, eye, f); ease(P, (fem ? 2.7 : kid ? 1.7 : 1.5) + (p.years > 1 ? 1.9 : p.years ? 0.8 : 0) + (all ? 0 : 0.7 * n())); closeLips(P);
    // no face is the same on both sides: the nose and the chin off the middle, one eye, one brow, one corner of the mouth higher
    const q = all ? 0 : 1, off = [n() * 1.0 * q, n() * 1.3 * q, n() * 0.6 * q, n() * 0.9 * q, n() * 1.0 * q];
    return { id, P, eye, off, form: f, fem, kid, U: D.unit[f], seed: p.seed, years: p.years, weight: p.weight, paint: p.paint, her: HID[p.her] };
  }
  /* THE YEARS, where the measured old faces are too kind (theirs are of sixty, rested; hers least of all show it): the cheek comes
     down over the fold from the wing of the nose past the mouth, a second runs on to the jaw, and the jaw's line breaks before the
     chin. foldAt(x, y): how far a place is from the two lines, + on the cheek's side, and how much of the line is there. */
  const FOLD = [[18.5, 80], [26, 66], [33, 50], [36, 38]], MARIO = [[29.5, 40], [32.5, 30], [34, 18]];
  function foldAt(L, x, y, out) {
    let best = 1e9, d = 0, w = 0, n = L.length - 1;
    for (let i = 0; i < n; i++) { const ax = L[i][0], ay = L[i][1], dx = L[i + 1][0] - ax, dy = L[i + 1][1] - ay, l = Math.hypot(dx, dy), t = ((x - ax) * dx + (y - ay) * dy) / (l * l), c = cl(t), q = Math.hypot(x - ax - c * dx, y - ay - c * dy); if (q < best) { best = q; d = ((x - ax) * -dy + (y - ay) * dx) / l > 0 ? q : -q; const s = (i + c) / n; w = sm(s / 0.14) * sm((1 - s) / 0.30); } }
    out[0] = d; out[1] = w; return out;
  }
  const _foldA = [0, 0], _foldB = [0, 0];
  function sag(P, k) {
    for (let v = 0; v < N; v++) {
      const x = M0[v * 3], y = M0[v * 3 + 1], z = M0[v * 3 + 2], o = v * 3; if (KIND[v] || z < 25 || y > 110 || y < -12) continue;
      const A = foldAt(FOLD, x, y, _foldA), B = foldAt(MARIO, x, y, _foldB), a = A[0], wa = A[1], b = B[0], wb = B[1], over = a > 0 ? gs(a - 6.5, 5) * wa : 0, in1 = gs(a, 2.4) * wa, in2 = gs(b, 2.4) * wb, jowl = Math.exp(-((x - 45) / 13) * ((x - 45) / 13) - ((y - 14) / 13) * ((y - 14) / 13)), hollow = Math.exp(-((x - 52) / 14) * ((x - 52) / 14) - ((y - 62) / 16) * ((y - 62) / 16));
      P[o + 2] += k * (1.5 * over - 1.5 * in1 - 1.1 * in2 + 1.2 * jowl - 1.0 * hollow); P[o] += k * (0.5 * over + 2.2 * jowl - 1.4 * hollow) * (x > 6 ? 1 : 0); P[o + 1] += k * (-1.3 * over - 3.2 * jowl);
    }
  }
  // the ball as big as this eye's lids want it, and as deep behind them as it lies in the form's own head
  function seatBall(P, eye, f) {
    const L = D.lids[0].concat(D.lids[1]), B = FORM[f], b = [B[N * 3], B[N * 3 + 1], B[N * 3 + 2], B[N * 3 + 3]];
    const size = (Q) => Math.hypot(Q[L[0] * 3] - Q[L[14] * 3], Q[L[0] * 3 + 1] - Q[L[14] * 3 + 1], Q[L[0] * 3 + 2] - Q[L[14] * 3 + 2]), depth = (Q, c, r) => { let s = 0; for (const v of L) s += Math.hypot(Q[v * 3] - c[0], Q[v * 3 + 1] - c[1], Q[v * 3 + 2] - c[2]) - r; return s / L.length; };
    let mx = 0, my = 0, bx = 0, by = 0; for (const v of L) { mx += P[v * 3]; my += P[v * 3 + 1]; bx += B[v * 3]; by += B[v * 3 + 1]; } const k = L.length;
    eye[0] = b[0] + (mx - bx) / k; eye[1] = b[1] + (my - by) / k; eye[3] = b[3] * Math.sqrt(size(P) / size(B));
    const want = depth(B, b, b[3]); for (let i = 0; i < 5; i++) eye[2] -= (want - depth(P, eye, eye[3])) * 1.1;
  }
  /* A FACE AT REST IS NOT A SAD ONE. The measured mouths hang at their corners (people who were told to hold still), and more with the
     years: a whole street looked as if somebody had died. Lifted here, for every grade and every one of them, and no two alike. */
  function ease(P, mm) {
    let c = D.seam[0][0]; for (const v of D.seam[0]) if (P[v * 3] > P[c * 3]) c = v; const X = P[c * 3], Y = P[c * 3 + 1];
    for (let v = 0; v < N; v++) { const dx = P[v * 3] - X, dy = P[v * 3 + 1] - Y; if (P[v * 3 + 2] < 55 || dx * dx + dy * dy > 1200) continue; const g = gs(dx, dx < 0 ? 9 : 11) * gs(dy, dy > 0 ? 11 : 8) * mm; P[v * 3 + 1] += g; P[v * 3] += 0.22 * g; P[v * 3 + 2] -= 0.12 * g; }
  }
  // the lips touch along their seam whatever has been done to them
  function closeLips(P) {
    const [U, L] = D.seam, at = (l, x) => { let s = 0, w = 0; for (const v of l) { const g = gs(P[v * 3] - x, 2.6); s += g * P[v * 3 + 1]; w += g; } return s / Math.max(w, 1e-6); };
    for (let once = 0; once < 2; once++) {
    const base = (l, x) => { let s = 0, w = 0; for (const v of l) { const g = gs(M0[v * 3] - x, 2.6); s += g * M0[v * 3 + 1]; w += g; } return s / Math.max(w, 1e-6); }, G = [];
    for (let i = 0; i <= 12; i++) { const x = i * 2.2, x0 = x; G.push((at(U, x) - at(L, x)) - (base(U, x0) - base(L, x0))); }
    for (let v = 0; v < N; v++) { const y = M0[v * 3 + 1], x = M0[v * 3]; if (M0[v * 3 + 2] < 95 || y < 34 || y > 58 || x > 27) continue; const q = Math.min(11.99, P[v * 3] / 2.2), g = lerp(G[q | 0], G[(q | 0) + 1], q % 1), d = Math.abs(y - 45); P[v * 3 + 1] += (y > 45 ? -0.5 : 0.5) * g * (1 - sm(d / 9)); }
    }
  }

  // ==================================================================================================== the mesh
  /* A GRADE laid out for drawing: the whole head's triangles, and which corner of the ink atlas each has (character.js
     HEAD_ATLAS: the front, one side for both, the back; the neck's four quarters under them). A point on the border of two
     fields is two corners with one normal. */
  const under = (z) => (z > 45 ? -9 : lerp(-9, 62, cl((45 - z) / 125)));              // the line of the jaw: what is lower is neck
  const _lay = [];
  function layout(g) {
    if (_lay[g]) return _lay[g];
    const n = COUNT[g], left = new Int32Array(n); let nf = n; for (let v = 0; v < n; v++) left[v] = MID[v] ? v : nf++;
    const T = TRI[g], I = new Uint16Array(T.length * 2); for (let t = 0; t < T.length; t += 3) { I[t] = T[t]; I[t + 1] = T[t + 1]; I[t + 2] = T[t + 2]; const o = T.length + t; I[o] = left[T[t]]; I[o + 1] = left[T[t + 2]]; I[o + 2] = left[T[t + 1]]; }
    const half = new Int32Array(nf), F = new Float32Array(nf * 3); for (let v = 0; v < n; v++) { half[v] = v; half[left[v]] = v; for (let e = 0; e < 2; e++) { const i = e ? v : left[v], s = e ? 1 : -1; F[i * 3] = s * M0[v * 3]; F[i * 3 + 1] = M0[v * 3 + 1]; F[i * 3 + 2] = M0[v * 3 + 2]; } }
    const map = new Map(), src = [], uv = [], idx = new Uint16Array(I.length), A = CBZ.human && CBZ.human.headAtlas || { W: 128, H: 64, front: [0, 64], side: [64, 96], back: [96, 128], headV: 0.80 }, U = D.unit.m, plain = [100 / 128, 1 - 4 / 64], v = [0, 0, 0], k = [0, 0, 0], p = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let t = 0; t < I.length; t += 3) {
      for (let j = 0; j < 3; j++) { const i = v[j] = I[t + j], q = p[j]; q[0] = F[i * 3]; q[1] = F[i * 3 + 1]; q[2] = F[i * 3 + 2]; k[j] = KIND[half[i]]; }
      const cx = (p[0][0] + p[1][0] + p[2][0]) / 3, cy = (p[0][1] + p[1][1] + p[2][1]) / 3, cz = (p[0][2] + p[1][2] + p[2][2]) / 3;
      const has = (q) => k[0] === q || k[1] === q || k[2] === q, neck = has(2) || (cy < under(cz) && !has(1));
      let f; if (has(1) || has(3)) f = 3; else if (neck) f = 4 + ((Math.round(Math.atan2(cx, cz + 25) / (Math.PI / 2)) + 4) & 3); else { const an = Math.abs(Math.atan2(cx, cz)); f = cy > 226 || (cy < 6 && cz < 88) ? 3 : an < 0.86 ? 0 : an > 2.36 ? 2 : 1; }
      for (let j = 0; j < 3; j++) {
        const key = v[j] * 8 + f; let o = map.get(key);
        if (o == null) {
          o = src.length; map.set(key, o); src.push(v[j]); const x = p[j][0] / U[0], y = p[j][1] / U[1] - 0.30, z = p[j][2] / U[2]; let q = plain;
          if (f < 3) { const c = f === 0 ? A.front : f === 2 ? A.back : A.side, s = f === 0 ? x / 0.6 + 0.5 : f === 2 ? 0.5 - x / 0.6 : 0.5 - z / 0.6; q = [(c[0] + cl(s) * (c[1] - c[0])) / A.W, 1 - (0.5 - y / 0.6) * A.headV]; }
          else if (f > 3) { const d = f - 4, mid = d * Math.PI / 2; let al = Math.atan2(p[j][0], p[j][2] + 25) - mid; while (al > Math.PI) al -= 2 * Math.PI; while (al < -Math.PI) al += 2 * Math.PI; let s = cl(al / (Math.PI / 2) + 0.5); if (d === 3) s = 1 - s; const c = d === 0 ? A.front : d === 2 ? A.back : A.side; q = [(c[0] + s * (c[1] - c[0])) / A.W, (1 - A.headV) * cl((y + 0.48) / 0.37)]; }
          uv.push(q[0], q[1]);
        }
        idx[t + j] = o;
      }
    }
    return (_lay[g] = { g, n, nf, left, half, tri: I, src: new Uint16Array(src), uv: new Float32Array(uv), idx });
  }
  // what leans to one side, as weights on the mean head: nose, chin, eye, brow, corner of the mouth
  const LEAN = [0, 1, 2, 3, 4].map(() => new Float32Array(N));
  for (let v = 0; v < N; v++) { const x = M0[v * 3], y = M0[v * 3 + 1], z = M0[v * 3 + 2]; if (KIND[v] > 1 || z < 30) continue; const h = sm((z - 30) / 40); LEAN[0][v] = h * gs(x, 26) * gs(y - 84, 26) * sm((z - 88) / 24); LEAN[1][v] = h * gs(y - 16, 34) * gs(x, 60); LEAN[2][v] = h * gs(x - 33, 22) * gs(y - 123, 15); LEAN[3][v] = h * gs(x - 34, 30) * gs(y - 146, 13); LEAN[4][v] = h * gs(x - 27, 17) * gs(y - 45, 16); }
  // both halves of a head, in millimetres
  function whole(P, L, off, out) {
    const F = out || new Float32Array(L.nf * 3), a = off || [0, 0, 0, 0, 0];
    for (let v = 0; v < L.n; v++) {
      const o = v * 3, x = P[o], y = P[o + 1], z = P[o + 2], sx = a[0] * LEAN[0][v] + a[1] * LEAN[1][v], sy = a[2] * LEAN[2][v] + a[3] * LEAN[3][v] + a[4] * LEAN[4][v], l = L.left[v] * 3;
      F[l] = sx - x; F[l + 1] = y - sy; F[l + 2] = z; F[o] = x + sx; F[o + 1] = MID[v] ? y : y + sy; F[o + 2] = z;
    }
    return F;
  }
  function normals(F, I, nf, out) {
    const A = out || new Float32Array(nf * 3); if (out) A.fill(0);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = F[b] - F[a], uy = F[b + 1] - F[a + 1], uz = F[b + 2] - F[a + 2], vx = F[c] - F[a], vy = F[c + 1] - F[a + 1], vz = F[c + 2] - F[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      A[a] += x; A[a + 1] += y; A[a + 2] += z; A[b] += x; A[b + 1] += y; A[b + 2] += z; A[c] += x; A[c + 1] += y; A[c + 2] += z;
    }
    return A;
  }
  // drawn corners: places in head units about the skull's middle, and the skin's own direction there
  function corners(F, Nr, L, U, pair) {
    const n = L.src.length, P = pair ? pair[0] : new Float32Array(n * 3), Q = pair ? pair[1] : new Float32Array(n * 3), a = 1 / U[0], b = 1 / U[1], c = 1 / U[2];
    for (let i = 0; i < n; i++) { const o = L.src[i] * 3, j = i * 3; P[j] = F[o] * a; P[j + 1] = F[o + 1] * b - 0.30; P[j + 2] = F[o + 2] * c; const x = Nr[o] * U[0], y = Nr[o + 1] * U[1], z = Nr[o + 2] * U[2], l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); Q[j] = x * l; Q[j + 1] = y * l; Q[j + 2] = z * l; }
    return [P, Q];
  }

  // ==================================================================================================== lids
  // how far each point of this face goes when the eye is half shut and shut: the pack's blink, as far as THIS eye is open, over THIS ball
  function lidWays(K) {
    if (K.lids) return K.lids;
    const P = K.P, [U, L] = D.lids, B = change("blink"), dy = new Map(); for (let j = 0; j < B.idx.length; j++) dy.set(B.idx[j], B.d[j * 3 + 1]);
    const low = (x) => { let i = 0; while (i + 2 < L.length && P[L[i + 1] * 3] < x) i++; const a = L[i] * 3, b = L[i + 1] * 3; return lerp(P[a + 1], P[b + 1], cl((x - P[a]) / Math.max(1e-3, P[b] - P[a]))); };
    const ks = []; for (const v of U) { const d = -(dy.get(v) || 0), gap = P[v * 3 + 1] - low(P[v * 3]); if (d > 1.5 && gap > 0.6) ks.push([P[v * 3], Math.min(1.5, (gap + 0.5) / d)]); }
    const far = (x) => { if (!ks.length) return 0.65; let i = 0; while (i + 2 < ks.length && ks[i + 1][0] < x) i++; if (ks.length < 2) return ks[0][1]; return lerp(ks[i][1], ks[i + 1][1], cl((x - ks[i][0]) / Math.max(1e-3, ks[i + 1][0] - ks[i][0]))); };
    const [ex, ey, ez, r] = K.eye, out = [0.28, 1].map(() => new Float32Array(B.idx.length * 3));      // (0.28 of the way covers half of what one sees of the ball)
    for (let j = 0; j < B.idx.length; j++) {
      const v = B.idx[j]; if (v >= N) continue; const o = v * 3, k = far(P[o]), h0 = Math.hypot(P[o] - ex, P[o + 1] - ey, P[o + 2] - ez) - r;
      for (let s = 0; s < 2; s++) {
        // (what sweeps over the ball goes over the swell of its cornea, 0.055 of r, and the straight way from one station to the next has to clear it too: a pupil looked out through a closing lid)
        const w = k * (s ? 1 : 0.28), m = r + Math.max(Math.min(2.0, h0), (0.055 * r + (s ? 0.95 : 0.35)) * sm(Math.hypot(B.d[j * 3], B.d[j * 3 + 1], B.d[j * 3 + 2]) * w / (s ? 4 : 1.4))); let x = P[o] + B.d[j * 3] * w - ex, y = P[o + 1] + B.d[j * 3 + 1] * w - ey, z = P[o + 2] + B.d[j * 3 + 2] * w - ez; const l = Math.sqrt(x * x + y * y + z * z);
        if (l < m && z > -4) { const q = m / l; x *= q; y *= q; z *= q; }
        out[s][j * 3] = MID[v] ? 0 : x + ex - P[o]; out[s][j * 3 + 1] = y + ey - P[o + 1]; out[s][j * 3 + 2] = z + ez - P[o + 2];
      }
    }
    return (K.lids = { idx: B.idx, half: out[0], shut: out[1] });
  }
  /* WHAT A FACE DOES, in the order of the near head's morphs (after the neck's three): `half` and `shut` are the two stations of
     a lid on its way down; the rest are D.does. */
  const DO = ["half", "shut", "squint", "browA", "browF", "browUp", "smile", "snarl", "grimace", "fear", "down", "jaw", "pucker"], AT = {}; DO.forEach((k, i) => { AT[k] = i + 3; });
  const wayOf = (K, k) => (k === "half" || k === "shut" ? { idx: lidWays(K).idx, d: lidWays(K)[k] } : change(k));


  // ==================================================================================================== the head as a solid
  /* What hair, beards, hats and glasses are laid on: how far the skin is from a point inside the head, in every direction, as five
     square fields of directions (+x for both sides, +z, -z, up, down). Smooth, closed under the jaw where the neck joins, without
     the ears. `level` is < 0 inside, 0 on the skin, and 1 at twice as far out. */
  const GN = 44, GP = 3, GW = GN + 1 + 2 * GP, CU = 0.30, CZ = -0.01, AXM = [[0, 1, 2, 1], [2, 0, 1, 1], [2, 0, 1, -1], [1, 0, 2, 1], [1, 0, 2, -1]];      // [major axis, u, v, sign]
  function* fieldSteps(F, L, U) {
    const T = AXM.map(() => new Float32Array(GW * GW)), Q = new Float32Array(L.nf * 3), I = L.tri, S = GN / 2;
    for (let i = 0; i < L.nf; i++) { Q[i * 3] = F[i * 3] / U[0]; Q[i * 3 + 1] = F[i * 3 + 1] / U[1] - CU; Q[i * 3 + 2] = F[i * 3 + 2] / U[2] - CZ; }
    for (let t = 0; t < I.length / 2; t += 3) { if (t % 600 === 0) yield;   // (the right half alone: the fields are the same for both)
      const a = I[t], b = I[t + 1], c = I[t + 2], ka = KIND[L.half[a]], kb = KIND[L.half[b]], kc = KIND[L.half[c]]; if (ka === 1 || (ka === 3 && kb === 3 && kc === 3) || ka === 2 || kb === 2 || kc === 2) continue;
      for (let f = 0; f < 5; f++) {
        const X = AXM[f], M = X[0], A = X[1], B = X[2], sg = X[3], ma = Q[a * 3 + M] * sg, mb = Q[b * 3 + M] * sg, mc = Q[c * 3 + M] * sg; if (ma < 0.03 || mb < 0.03 || mc < 0.03) continue;
        const ax = (Q[a * 3 + A] / ma + 1) * S + GP, ay = (Q[a * 3 + B] / ma + 1) * S + GP, bx = (Q[b * 3 + A] / mb + 1) * S + GP, by = (Q[b * 3 + B] / mb + 1) * S + GP, cx = (Q[c * 3 + A] / mc + 1) * S + GP, cy = (Q[c * 3 + B] / mc + 1) * S + GP;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(GW - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(GW - 1, Math.floor(Math.max(ay, by, cy))); if (x0 > x1 || y0 > y1) continue;
        const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(det) < 1e-9) continue; const G = T[f];
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det, u = 1 - v - w; if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue; const m = 1 / (u / ma + v / mb + w / mc); if (m > G[y * GW + x]) G[y * GW + x] = m; }
      }
    }
    for (let f = 0; f < 5; f++) {
      const [M, A, B, sg] = AXM[f], G = T[f], d = [0, 0, 0], low = (m) => (d[1] * m + CU) * U[1] < under((d[2] * m + CZ) * U[2]);
      yield; heal(G); yield;                                               // (the ear's root, the eye; then the neck is cut off along the jaw)
      for (let y = 0; y < GW; y++) for (let x = 0; x < GW; x++) { const o = y * GW + x, m = G[o] || 1; d[M] = sg; d[A] = (x - GP) / S - 1; d[B] = (y - GP) / S - 1; if (!low(m)) continue; let lo = 0, hi = m; for (let i = 0; i < 16; i++) { const q = (lo + hi) / 2; if (low(q)) hi = q; else lo = q; } G[o] = lo; }
    }
    return T;
  }
  function heal(G) {                                                       // holes (an ear's root, an eye's opening) take their rim's depth
    const todo = []; for (let i = 0; i < G.length; i++) if (!G[i]) todo.push(i);
    // (no little arrays for the four neighbours: made for every cell of every round they were 26 MB of rubbish a head)
    for (let it = 0; todo.length && it < 80; it++) {
      const put = [];
      for (const i of todo) {
        if (G[i]) continue; const x = i % GW, y = (i / GW) | 0; let s = 0, n = 0, g;
        if (x > 0 && (g = G[i - 1])) { s += g; n++; }
        if (x < GW - 1 && (g = G[i + 1])) { s += g; n++; }
        if (y > 0 && (g = G[i - GW])) { s += g; n++; }
        if (y < GW - 1 && (g = G[i + GW])) { s += g; n++; }
        if (n) put.push(i, s / n);
      }
      if (!put.length) break; for (let k = 0; k < put.length; k += 2) G[put[k]] = put[k + 1];
    }
    for (let it = 0; it < 10; it++) for (const i of todo) { const x = i % GW, y = (i / GW) | 0; if (x && y && x < GW - 1 && y < GW - 1) G[i] = (G[i - 1] + G[i + 1] + G[i - GW] + G[i + GW]) / 4; }
  }
  // the same head without its features: what a fringe, a mask or a visor hangs over
  const BL = new Float64Array(225); for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) BL[(j + 7) * 15 + i + 7] = Math.exp(-(i * i + j * j) / 18);
  function* plainSteps(T) {
    const O = T.map((G) => G.slice()), G = T[1], H = O[1], S = GN / 2, W = new Float32Array(GW * GW), A = new Float32Array(GW * GW), R = 7;
    for (let y = 0; y < GW; y++) for (let x = 0; x < GW; x++) { const u = Math.abs((x - GP) / S - 1), v = (y - GP) / S - 1; A[y * GW + x] = u < 0.20 && v > -0.62 && v < 0.02 ? 0.03 : u < 0.62 && u > 0.1 && Math.abs(v - 0.02) < 0.14 ? 0.15 : 1; W[y * GW + x] = (1 - sm((u - 0.62) / 0.34)) * sm((v + 0.98) / 0.25) * (1 - sm((v - 0.20) / 0.30)); }
    for (let y = 0; y < GW; y++, y % 4 || (yield)) for (let x = 0; x < GW; x++) { const o = y * GW + x; if (!W[o]) continue; let s = 0, n = 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= GW || Y >= GW) continue; const w = A[Y * GW + X] * BL[(j + R) * 15 + i + R]; s += w * G[Y * GW + X]; n += w; } H[o] = lerp(G[o], Math.max(s / n, Math.min(G[o], s / n + 0.004)), W[o]); }
    return O;
  }
  // (squares of two ends and a middle: the level and its slope are both unbroken)
  function level(T, x, u, z) {
    const Y = u - CU, Z = z - CZ, ax = x < 0 ? -x : x, ay = Y < 0 ? -Y : Y, az = Z < 0 ? -Z : Z; let m, G, a, b;
    if (ax >= ay && ax >= az) { m = ax; G = T[0]; a = Y; b = Z; } else if (az >= ay) { m = az; G = Z > 0 ? T[1] : T[2]; a = ax; b = Y; } else { m = ay; G = Y > 0 ? T[3] : T[4]; a = ax; b = Z; }
    if (m < 1e-9) return -1;
    const p = (a / m + 1) * (GN / 2) + GP + 0.5, q = (b / m + 1) * (GN / 2) + GP + 0.5, i = p | 0, j = q | 0, f = p - i - 0.5, g = q - j - 0.5, o = (j - 1) * GW + i;
    const u0 = 0.5 * (0.5 - f) * (0.5 - f), u1 = 0.75 - f * f, u2 = 1 - u0 - u1, v0 = 0.5 * (0.5 - g) * (0.5 - g), v1 = 0.75 - g * g, v2 = 1 - v0 - v1;
    const r = v0 * (u0 * G[o - 1] + u1 * G[o] + u2 * G[o + 1]) + v1 * (u0 * G[o + GW - 1] + u1 * G[o + GW] + u2 * G[o + GW + 1]) + v2 * (u0 * G[o + 2 * GW - 1] + u1 * G[o + 2 * GW] + u2 * G[o + 2 * GW + 1]);
    return m / r - 1;
  }
  /* THE WIDEST HEAD OF A FORM, half of it: every point of the mean one as far out as anybody's goes, brows up or drawn together. It is what a hat
     of one size has to go over. These few [heritage, seed, weight, years] bound all of them to a millimetre (tools/headwear-check.mjs tries others). */
  const WIDEST = {
    m: [["eastasian", 20, 2, 2], ["filipino", 4, 0, 0], ["easteuro", 60, 0, 2], ["easteuro", 60, 0, 0], ["black", 33, -2, 2], ["eastasian", 17, 0, 0], ["filipino", 4, 0, 2], ["mideast", 37, -2, 2], ["eastasian", 2, -2, 2], ["easteuro", 12, -2, 0]],
    f: [["easteuro", 30, 0, 0], ["eastasian", 35, 2, 0], ["mixed", 6, 2, 2], ["white", 23, -2, 0], ["black", 42, 0, 1], ["white", 29, 2, 2], ["mideast", 28, 0, 0], ["centralam", 50, 2, 1], ["easteuro", 3, 0, 0], ["black", 42, 0, 2]],
    t: [["easteuro", 21, 2, 0], ["eastasian", 21, 0, 0], ["white", 44, -2, 0], ["native", 22, 2, 0], ["carlatino", 37, -2, 0], ["centralam", 40, 0, 0], ["eastasian", 41, 0, 0]],
    c: [["easteuro", 41, 0, 0], ["eastasian", 26, 2, 0], ["white", 34, -2, 0], ["islander", 29, 2, 0], ["black", 20, 0, 0]],
  }, _widest = {};
  function widest(f) {
    if (_widest[f]) return _widest[f];
    const B = FORM[f], L = layout(0), Q = normals(whole(B, L, null), L.tri, L.nf), P = B.slice(), out = new Float32Array(N), way = new Float32Array(N * 3);
    // (how far out along its own ray from the head's middle a skin that moved by d has come: d along the skin's normal, over the ray's)
    for (let v = 0; v < N; v++) { const o = v * 3, x = B[o], y = B[o + 1] - 122, z = B[o + 2] + 3, l = Math.hypot(x, y, z), q = Math.hypot(Q[o], Q[o + 1], Q[o + 2]) || 1, c = (x * Q[o] + y * Q[o + 1] + z * Q[o + 2]) / l / q; if (KIND[v] !== 1 && KIND[v] !== 3 && c > 0.35) for (let a = 0; a < 3; a++) way[o + a] = Q[o + a] / q / c; }
    const reach = (v, x, y, z) => { const o = v * 3, r = x * way[o] + y * way[o + 1] + z * way[o + 2]; if (r > out[v]) out[v] = r; };
    for (const [heritage, seed, weight, years] of WIDEST[f]) { const A = solve(idOf({ form: f, heritage, seed, weight, years })).P; for (let v = 0; v < N; v++) reach(v, A[v * 3] - B[v * 3], A[v * 3 + 1] - B[v * 3 + 1], A[v * 3 + 2] - B[v * 3 + 2]); }
    const up = new Float32Array(N); for (const k of ["browUp", "browA", "browF"]) { const { idx, d } = change(k); for (let j = 0; j < idx.length; j++) { const v = idx[j], o = v * 3; if (v < N) up[v] = Math.max(up[v], d[j * 3] * way[o] + d[j * 3 + 1] * way[o + 1] + d[j * 3 + 2] * way[o + 2]); } }
    for (let v = 0; v < N; v++) { const o = v * 3, x = B[o], y = B[o + 1] - 122, z = B[o + 2] + 3, k = (out[v] + up[v]) / (Math.hypot(x, y, z) || 1); P[o] += x * k; P[o + 1] += y * k; P[o + 2] += z * k; }
    return (_widest[f] = P);
  }
  const _solid = {};
  // {face, plain}: a form's own head (or one person's, by id), with its features and without; "+m", "+f", "+t", "+c" the widest of a form
  // (a twentieth of a second on a phone, for each face that first puts on something that has to fit it: cut with pauses for whoever is being made in pieces)
  const inSteps = (make) => { if (CBZ.cutWhole) return CBZ.cutWhole(make); const it = make(); let r; do r = it.next(); while (!r.done); return r.value; };
  function solid(k) { return _solid[typeof k === "number" ? "k" + k : k] || inSteps(() => solidSteps(k)); }
  function* solidSteps(k) {
    const key = typeof k === "number" ? "k" + k : k; if (_solid[key]) return _solid[key]; yield;
    if (k === "kid") { const c = yield* solidSteps("c"), t = yield* solidSteps("t"), mx = (A, B) => A.map((G, f) => G.map((v, i) => Math.max(v, B[f][i]))); return (_solid.kid = { face: mx(c.face, t.face), plain: mx(c.plain, t.plain) }); }     // (the head that holds both young ones)
    const L = layout(0), K = typeof k === "number" ? solve(k) : null, wide = !K && k[0] === "+", f = K ? K.form : wide ? k[1] : FORM[k] ? k : "m", face = yield* fieldSteps(whole(K ? K.P : wide ? widest(f) : FORM[f], L, null), L, D.unit[f]), o = { face, _plain: null, get plain() { return o._plain || inSteps(function* () { if (!o._plain) { yield; o._plain = yield* plainSteps(face); } return o._plain; }); } };
    if (K) { const old = Object.keys(_solid).filter((q) => q[0] === "k" && q !== "kid"); if (old.length > 60) delete _solid[old[0]]; }
    return (_solid[key] = o);
  }

  // ==================================================================================================== the skin's record
  /* What a corner of skin tells the shader (world/materials.js): x how closed in it is; y under 0.5 the shade of cut hair in the skin,
     over it the blood under it; z how far inside the lips' border it lies (0.5 is the border, 0.30 plain skin, less is freckles); w 0.13, more where it shines, less where
     it is dry and lined. */
  const LIPU = [[0, 58.0], [3, 59.3], [6, 60.4], [9, 60.1], [13, 58.2], [18, 54.4], [22, 50.4], [25, 47.0], [27.4, 44.6]], LIPD = [[0, 30.0], [6, 30.4], [12, 32.4], [17, 35.6], [21, 39.0], [24.5, 42.2], [27.4, 44.6]];
  const key = (K, x) => { if (x <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (x <= K[i][0]) return lerp(K[i - 1][1], K[i][1], (x - K[i - 1][0]) / (K[i][0] - K[i - 1][0])); return K[K.length - 1][1]; };
  function lipAt(x, y) { if (x > 27.4) return -Math.hypot(x - 27.4, y - 44.6); const u = (key(LIPU, x) - y), d = (y - key(LIPD, x)); const s = 0.55 + 0.45 * sm((26 - x) / 10); return Math.min(u, d) * s; }
  const g2 = (x, y, a, b, r, q) => Math.exp(-((x - a) / r) * ((x - a) / r) - ((y - b) / q) * ((y - b) / q));
  let BASE = null;
  function base() {                                                         // what every face has, once: [shut in, blood, lips, shine] on the mean head
    if (BASE) return BASE; const o = (BASE = { shut: new Float32Array(N), blood: new Float32Array(N), lip: new Float32Array(N), shine: new Float32Array(N), eyeD: new Float32Array(N), edge: new Float32Array(N) }), [ex, ey] = [M0[N * 3], M0[N * 3 + 1]];
    for (let v = 0; v < N; v++) {
      const x = M0[v * 3], y = M0[v * 3 + 1], z = M0[v * 3 + 2], k = KIND[v], front = z > 40 ? sm((z - 40) / 25) : 0, s = SHUT[v] / 255;
      o.shut[v] = k === 1 ? 1 : k === 2 ? s * 0.8 : Math.min(1, 0.94 * Math.pow(s, 0.92)); o.eyeD[v] = z > 55 ? Math.hypot((x - ex) / 1.35, y - ey + 1) : 99;
      o.lip[v] = front && k === 0 && y > 14 && y < 80 && z > 80 ? cl(0.5 + lipAt(x, y) / 9) : k === 1 ? 0.62 : 0;
      o.blood[v] = k === 3 ? 0.24 : front * (0.25 * g2(x, y, 45, 90, 20, 13) + 0.07 * g2(x, y, 50, 72, 26, 20) + 0.40 * g2(x, y, 0, 80, 15, 13) * sm((z - 108) / 14) + 0.20 * g2(x, y, 17, 76, 9, 9) + 0.16 * g2(x, y, 0, 12, 18, 13) + 0.12 * g2(x, y, ex, ey + 9, 17, 6) + 0.16 * g2(x, y, ex, ey - 12, 17, 7) + 0.32 * g2(x, y, 14, ey - 2, 5, 5) + 0.10 * g2(x, y, 0, 45, 34, 20));
      o.shine[v] = front * (0.75 * g2(x, y, 0, 100, 7, 24) + 0.55 * g2(x, y, 0, 82, 9, 8) + 0.38 * g2(x, y, 0, 172, 34, 22) + 0.42 * g2(x, y, 47, 98, 17, 11) + 0.30 * g2(x, y, 0, 14, 12, 9) + 0.22 * g2(x, y, ex, ey + 8, 14, 5));
    }
    { const ez = M0[N * 3 + 2], r = M0[N * 3 + 3]; for (let v = 0; v < N; v++) { if (KIND[v] || M0[v * 3 + 2] < 70) continue; const h = Math.hypot(M0[v * 3] - ex, M0[v * 3 + 1] - ey, M0[v * 3 + 2] - ez) - r; if (h < 1.6) o.edge[v] = 1 - sm((h - 0.4) / 1.2); } }
    return o;
  }
  /* `shade` is what a life has painted on it, as character.js has it: 1 a day's growth, 2 hard living, 3 that in a hood's shadow, 4 years,
     5 an old scar, 6 that and hard living; and 8 more for a week's growth, 16 under a beard; 32 a time what is left on the scalp. */
  const hooks = { scalp: null, grown: null };                               // (character.js: where the hair begins and where a beard grows, (form, |x|, u, z) in head units)
  // how far, in millimetres, a place on the lips is from where they touch
  let _seam = null; function seamAway(v) {
    if (!_seam) { _seam = new Float32Array(N).fill(99); const S = D.seam.flat(); for (let i = 0; i < N; i++) if (M0[i * 3 + 2] > 60 && Math.abs(M0[i * 3 + 1] - 45) < 20) for (const s of S) _seam[i] = Math.min(_seam[i], Math.hypot((M0[i * 3] - M0[s * 3]) * 0.5, M0[i * 3 + 1] - M0[s * 3 + 1])); }
    return _seam[v];
  }
  function record(K, L, shade, far) {
    const B = base(), U = K.U, f = K.form, st = shade & 7, grown = shade >> 3 & 3, top = shade >> 5 & 7, tone = 0.14 / 3 * (shade >> 8), hard = st === 2 || st === 3 || st === 6, hood = st === 3, scar = st === 5 || st === 6, lined = Math.max(st === 4 ? 0.8 : 0, K.years > 1 ? 0.84 : K.years ? (K.fem ? 0.22 : 0.36) : 0), R = new Uint8Array(L.src.length * 4), done = new Int32Array(L.nf).fill(-1);
    const [ex, ey] = [M0[N * 3], M0[N * 3 + 1]], man = f === "m", stub = man ? (grown > 1 ? 0.95 : grown ? 0.72 : st === 1 ? 0.42 : st === 0 || st >= 4 ? 0.10 : 0.42) : 0, by = (t) => Math.max(0, Math.min(255, Math.round(255 * t))), spots = K.years < 2 && K.seed < 61 && { white: 5, easteuro: 6, mixed: 7 }[K.her] ? (K.seed % { white: 5, easteuro: 6, mixed: 7 }[K.her] === 0 ? 0.6 + 0.4 * (K.seed & 1) : 0) : 0;
    for (let i = 0; i < L.src.length; i++) {
      const F = L.src[i], v = L.half[F], side = F === v ? 1 : -1, q = scar ? F : v, had = done[q]; if (had >= 0) { for (let a = 0; a < 4; a++) R[i * 4 + a] = R[had * 4 + a]; continue; } done[q] = i;
      const x = M0[v * 3], y = M0[v * 3 + 1], z = M0[v * 3 + 2], u = y / U[1], ux = x / U[0], uz = z / U[2], k = KIND[v], front = sm((z - 30) / 25), e = B.eyeD[v]; let shut = B.shut[v], blood = B.blood[v], hair = 0, shine = B.shine[v], dry = 0, lip = B.lip[v] - (far && !k ? 0.16 : 0);
      if (K.fem) { blood *= 1.18; shine *= 0.8; } if (K.kid) { blood *= 1.25; shine *= 0.6; }
      if (hooks.scalp && k !== 1 && y > 40) hair = 0.70 * hooks.scalp(f, ux, u, uz, k === 3, top);
      if (stub && hooks.grown && k !== 1 && k !== 3) { const thr = hooks.grown(f, ux, u, uz); hair = Math.max(hair, stub * thr * (1 - sm((lip - 0.40) / 0.12))); }
      if (B.edge[v]) { shut = Math.max(shut, 0.40 * B.edge[v]); blood = Math.max(blood, 0.45 * B.edge[v]); }
      if (K.fem && e < 17) { const q = (1 - sm((e - 6.5) / 5)) * sm((y - ey + 2) / 4), rim = B.edge[v] * (y > ey - 1 ? 1 : 0.5); shut = Math.max(shut, (K.paint ? 0.30 : 0.14) * q, (K.paint ? 0.92 : 0.66) * rim); blood = lerp(blood, 0.10, Math.max(q, rim)); }          // (the line of her lashes, what is drawn along it, and a breath of shade on the lid)
      if (!k) shut *= 1 - 0.85 * g2(x, y, 31.5, 44.5, 6, 5);                // (the corner of a mouth is a dimple, not a slit running on into the cheek)
      if (lined) { dry += lined * front * (0.95 * sm((y - 148) / 14) * (1 - sm((y - 196) / 14)) + 0.9 * g2(x, y, ex + 24, ey - 1, 11, 13) + 0.8 * g2(x, y, ex, ey - 17, 19, 9) + 0.35 * g2(x, y, 40, 60, 24, 26)) + (y < 0 ? lined * 0.7 * front : 0); blood *= 1 + 0.35 * lined; }
      if (K.years && front && !k) { const A = foldAt(FOLD, x, y, _foldA), B = foldAt(MARIO, x, y, _foldB), a = A[0], wa = A[1], b = B[0], wb = B[1], q = K.years > 1 ? (K.fem ? 1 : 0.7) : 0.35, bag = gs(y - (ey - 15 - 0.010 * (x - ex) * (x - ex)), 2.0) * gs(x - ex + 3, 15); shut += q * (0.40 * gs(a, 2.0) * wa + 0.30 * gs(b, 1.8) * wb + 0.26 * bag); }
      if (hard) { const n = 0.5 + 0.5 * Math.sin(x * 0.05 + 1.4 * Math.sin(y * 0.032 + 1.7)) * Math.sin(y * 0.052 + 1.2 * Math.sin(x * 0.037 + 0.6)); shut += front * (0.42 * g2(x, y, ex, ey - 9, 20, 13) + 0.24 * g2(x, y, 52, 58, 15, 22) + 0.30 * sm((n - 0.5) / 0.26) * (g2(x, y, 0, 185, 60, 24) + 0.8 * g2(x, y, 52, 86, 19, 19) + 0.5 * g2(x, y, 0, 20, 17, 12))) + 0.06; blood *= 1.55; dry += 0.3 * front; }
      if (hood) shut += 0.62 * sm((y - 66) / 48) * front + 0.12;
      if (scar && side > 0) { const t = cl((ey + 40 - y) / (ey - 22)), on = sm((ey + 43 - y) / 5) * sm((y - 60) / 6) * front, w = gs(x - (ex - 4 + 24 * t), 4.2) * on; blood += 0.55 * w; shine += 0.6 * w; shut += 0.16 * gs(x - (ex + 2 + 24 * t), 3.4) * on; }
      if (lip > 0.42 && k !== 1) blood = K.fem && K.paint > 1 ? 0.55 + 0.35 * (K.paint - 2) : K.fem ? 0.34 - 0.12 * K.years : K.kid ? 0.20 : 0.05;
      if (lip > 0.30 && k !== 1) { const q = (1 - sm(seamAway(v) / 3.0)) * (1 - sm((x - 20) / 7)); shut = Math.max(shut, 0.92 * q); shine = lerp(shine, -0.8, q); }      // (where they meet the upper lip shades the lower: a wet line shone there)
      hair = cl(hair); const o = i * 4; R[o] = by(cl(shut)); R[o + 1] = by(0.5 + 0.5 * cl(blood) * (1 - hair) - 0.5 * hair); R[o + 2] = by(k === 1 ? 0.62 : Math.max(lip, 0.30 * (1 - spots * front * (g2(x, y, 0, 98, 46, 26) + 0.45 * g2(x, y, 0, 175, 52, 30))) + (hair > 0.01 ? tone : 0))); R[o + 3] = by(0.13 + 0.105 * Math.max(-1, Math.min(1, dry > 0.02 ? -cl(dry) : shine)));
    }
    return R;
  }

  // ==================================================================================================== what lies on the skin
  /* A STRIP LIES ON THE FACE: every corner of it is a place on one of the mean head's triangles, and so on that triangle of every
     head, moving or still. pins(grade, [[x, y], ...]) finds them (seen from the front, the skin nearest to one). */
  function pins(g, pts, bare) {                                            // (bare: a hole is a hole)
    const T = TRI[g], out = pts.map(() => null), top = new Float32Array(pts.length).fill(-1e9);
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3; if (KIND[T[t]] || KIND[T[t + 1]] || KIND[T[t + 2]] || M0[a + 2] < 20) continue;
      const ax = M0[a], ay = M0[a + 1], bx = M0[b], by = M0[b + 1], cx = M0[c], cy = M0[c + 1], det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(det) < 1e-7) continue;
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
      for (let i = 0; i < pts.length; i++) { const x = pts[i][0], y = pts[i][1]; if (x < x0 || x > x1 || y < y0 || y > y1) continue; const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det, u = 1 - v - w; if (u < -1e-5 || v < -1e-5 || w < -1e-5) continue; const z = u * M0[a + 2] + v * M0[b + 2] + w * M0[c + 2]; if (z > top[i]) { top[i] = z; out[i] = [T[t], T[t + 1], T[t + 2], u, v, w]; } }
    }
    // (over a hole, an eye's or a coarse head's: the nearest place on its rim)
    if (!bare) out.forEach((k, i) => {
      if (k) return; const [x, y] = pts[i]; let best = 1e9;
      for (let t = 0; t < T.length; t += 3) { if (KIND[T[t]] || KIND[T[t + 1]] || KIND[T[t + 2]] || M0[T[t] * 3 + 2] < 20) continue; for (let e = 0; e < 3; e++) { const a = T[t + e], b = T[t + (e + 1) % 3], c = T[t + (e + 2) % 3], dx = M0[b * 3] - M0[a * 3], dy = M0[b * 3 + 1] - M0[a * 3 + 1], q = cl(((x - M0[a * 3]) * dx + (y - M0[a * 3 + 1]) * dy) / Math.max(1e-6, dx * dx + dy * dy)), d = Math.hypot(M0[a * 3] + q * dx - x, M0[a * 3 + 1] + q * dy - y); if (d < best) { best = d; out[i] = [a, b, c, 1 - q, q, 0]; } } }
    });
    return out;
  }
  // the place and the skin's direction of a pin on one side (s 1 his left, -1 his right) of a head laid out whole
  function onPin(k, s, F, Nr, L, o) {
    let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0; for (let i = 0; i < 3; i++) { const v = (s > 0 ? k[i] : L.left[k[i]]) * 3, w = k[i + 3]; x += w * F[v]; y += w * F[v + 1]; z += w * F[v + 2]; const l = w / (Math.sqrt(Nr[v] * Nr[v] + Nr[v + 1] * Nr[v + 1] + Nr[v + 2] * Nr[v + 2]) || 1); a += l * Nr[v]; b += l * Nr[v + 1]; c += l * Nr[v + 2]; }
    const l = Math.sqrt(a * a + b * b + c * c) || 1; o[0] = x; o[1] = y; o[2] = z; o[3] = a / l; o[4] = b / l; o[5] = c / l; return o;
  }
  /* BROWS, on the mean head's millimetres: where along [t, x, middle, height]. A man's lies on the bone, thick, nearly straight; a
     woman's over it, thinner, with an arch; a child's is hardly there. */
  const BROW = {
    m: [[0, 8.5, 143.2, 9.0], [0.18, 16, 145.2, 11.0], [0.42, 27, 147.6, 10.4], [0.66, 38, 149.2, 8.8], [0.84, 47, 147.2, 6.4], [1, 55.5, 141.6, 3.2]],
    f: [[0, 10.0, 144.4, 8.0], [0.18, 17, 146.4, 9.6], [0.42, 28, 149.2, 9.0], [0.64, 38, 151.6, 7.4], [0.83, 47, 150.4, 5.2], [1, 56, 145.2, 2.4]],
    t: [[0, 10, 144.6, 6.6], [0.18, 17, 146.4, 8.2], [0.42, 28, 148.8, 7.6], [0.66, 38, 150.4, 6.4], [0.84, 46.5, 148.2, 4.6], [1, 54, 143.2, 2.4]],
    c: [[0, 11, 145.0, 5.0], [0.18, 18, 146.6, 6.4], [0.42, 28, 148.6, 6.0], [0.66, 37.5, 149.8, 5.0], [0.84, 45.5, 147.8, 3.6], [1, 52, 143.6, 2.0]],
  };
  const browAt = (f, t) => { const K = BROW[f]; let i = 0; while (i + 2 < K.length && K[i + 1][0] < t) i++; const q = cl((t - K[i][0]) / (K[i + 1][0] - K[i][0])); return [1, 2, 3].map((k) => lerp(K[i][k], K[i + 1][k], q)); };
  const _pin = {};
  // the same strip on any grade: nx pieces along, ny across; thick 0..2 is how thick this one's are
  function browPins(g, f, thick, nx, ny, wide) {
    const k = "b" + [g, f, thick, nx, ny].join(); if (_pin[k]) return _pin[k]; const pts = [], uv = [], T = [0.78, 1, 1.24][thick] * wide;
    for (let i = 0; i <= nx; i++) { const t = i / nx * (g ? 0.90 : 1), [x, y, h] = browAt(f, t), [x1, y1] = browAt(f, Math.min(1, t + 0.02)), [x2, y2] = browAt(f, Math.max(0, t - 0.02)), l = Math.hypot(x1 - x2, y1 - y2) || 1, ax = -(y1 - y2) / l, ay = (x1 - x2) / l; for (let j = 0; j <= ny; j++) { const v = j / ny; pts.push([x + ax * h * T * (v - 0.5), y + ay * h * T * (v - 0.5)]); uv.push(t, v); } }
    return (_pin[k] = { pins: pins(g, pts), uv, nx, ny });
  }
  /* A LID'S EDGE as one sees it: where the skin goes behind the ball, on the mean head, a column at a time; from the nose outward.
     up: the line lashes grow from, a millimetre over the edge; low: the same under the eye. */
  let EDGE = null;
  function lidEdge() {
    if (EDGE) return EDGE; const [ex, ey, ez, r] = [M0[N * 3], M0[N * 3 + 1], M0[N * 3 + 2], M0[N * 3 + 3]], xs = [], up = [], low = []; for (let i = 0; i <= 11; i++) xs.push(lerp(21.4, 45.2, i / 11));
    const find = (x, dir) => { const ys = []; for (let i = 0; i < 40; i++) ys.push(ey - 2.4 + dir * i * 0.25); const P = pins(0, ys.map((y) => [x, y]), true); for (let i = 0; i < 40; i++) { const k = P[i], h = r * r - (x - ex) * (x - ex) - (ys[i] - ey) * (ys[i] - ey); if (!k) continue; let z = 0; for (let j = 0; j < 3; j++) z += k[j + 3] * M0[k[j] * 3 + 2]; if (h <= 0 || z > ez + Math.sqrt(h)) return ys[i]; } return ey; };
    for (const x of xs) { up.push(find(x, 1)); low.push(find(x, -1)); }
    return (EDGE = { xs, up: pins(0, xs.map((x, i) => [x, up[i] + 1.1])), rim: pins(0, xs.map((x, i) => [x, up[i] + 0.35])), low: pins(0, xs.map((x, i) => [x, low[i] - 0.8])) });
  }

  /* AN EYE AT REST: the upper lid lies over the top of the iris, the lower one meets the bottom of it (white over an iris is fright).
     -> [how far down the upper lid is, 0..1 as character.js counts it (a half is `half`), how much `squint` the lower one has]. */
  const DOWN = 0.085;                                                       // (rad: eyes that look at nothing look a little down)
  function lidRest(K) {
    if (K.rest) return K.rest; const E = lidEdge(), i0 = E.xs.reduce((b, x, i) => (Math.abs(x - M0[N * 3]) < Math.abs(E.xs[b] - M0[N * 3]) ? i : b), 0), P = K.P, ways = {}; for (const k of ["half", "squint"]) { const W = wayOf(K, k), m = (ways[k] = new Map()); for (let j = 0; j < W.idx.length; j++) m.set(W.idx[j], W.d[j * 3 + 1]); }
    const y = (k, way) => { let q = 0; for (let i = 0; i < 3; i++) q += k[i + 3] * (P[k[i] * 3 + 1] + (way ? ways[way].get(k[i]) || 0 : 0)); return q; };
    const r = K.eye[3], cy = K.eye[1] - r * DOWN, R = r * Math.sin(IRIS), top = E.rim[i0], low = E.low[i0], y0 = y(top) - 0.35, y1 = y(low) + 0.8, over = K.kid ? 0.9 : K.fem ? 1.5 : 2.0;
    const a = Math.max(0, Math.min(0.62, (y0 - (cy + R - over)) / Math.max(0.5, y0 - (y(top, "half") - 0.35)) * 0.5)), b = Math.max(0, Math.min(0.8, (cy - R + 0.5 - y1) / Math.max(0.4, y(low, "squint") - y(low))));
    return (K.rest = [a, b]);
  }

  // ==================================================================================================== the heads
  const attr = (a, n, norm) => new THREE.BufferAttribute(a, n, !!norm);
  // every thing a near face does, laid out whole once for the skin, the brows and the lashes: [places, directions] at rest and at the end of each of DO
  let _mv = [];
  function moves(id) {
    let m = _mv.find((q) => q.id === id); if (m) return m;
    // (in the arrays of the one before the last: a face and all it does is a megabyte laid out, and whoever asked for that one is done with it)
    const K = solve(id), L = layout(0), old = _mv.length > 1 ? _mv.shift() : null, F = whole(K.P, L, K.off, old && old.rest[0]); m = { id, K, L, rest: [F, normals(F, L.tri, L.nf, old && old.rest[1])], does: [] };
    for (let q = 0; q < DO.length; q++) { const W = wayOf(K, DO[q]), was = old && old.does[q], F1 = was ? was[0] : new Float32Array(F.length); F1.set(F); for (let j = 0; j < W.idx.length; j++) { const v = W.idx[j]; if (v >= N) continue; const l = L.left[v] * 3, o = v * 3, x = W.d[j * 3], y = W.d[j * 3 + 1], z = W.d[j * 3 + 2]; if (l !== o) { F1[l] -= x; F1[l + 1] += y; F1[l + 2] += z; F1[o] += x; } F1[o + 1] += y; F1[o + 2] += z; } m.does.push([F1, normals(F1, L.tri, L.nf, was && was[1])]); }
    _mv.push(m); return m;
  }
  function restOf(id) { const K = solve(id), L = layout(0), F = whole(K.P, L, K.off); return { id, K, L, rest: [F, normals(F, L.tri, L.nf)] }; }
  function geometry(P, Q, uv, idx, R) {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", attr(P, 3)); g.setAttribute("normal", attr(Q, 3)); g.setAttribute("uv", attr(uv, 2)); if (R) g.setAttribute("bodyFx", attr(R, 4, true)); g.setIndex(attr(idx, 1)); return g;
  }
  // Most vertices don't move in any one expression. Keep the ones that do, as
  // the half floats the card is sent (tools/three/morph-texture.js copies them).
  // Other readers (raycasts, editing a wound, cloning a head) get a normal
  // writable array on first use.
  function dense() {
    const { idx, half } = this._cbzDelta, out = new Float32Array(this.count * 3), at = THREE.DataUtils.fromHalfFloat;
    for (let i = 0, j = 0; i < idx.length; i++, j += 3) {
      const o = idx[i] * 3;
      out[o] = at(half[j]); out[o+1] = at(half[j+1]); out[o+2] = at(half[j+2]);
    }
    return out;
  }
  let changed = new Uint16Array(0), halves = changed, cornerPair;
  /* ONE COPY OF WHAT IS THE SAME. Which corners an expression moves is the same on nearly every head, and much of how far
     (the pack's change is added to each face; as half floats it often comes out to the bit). Only read after this. */
  const same = new Map(), nought = [];
  // (the two loops on their own: in one piece with the rest of it the engine never kept good code for them)
  function sumOf(a) { const n = a.length; let h = n; for (let i = 0; i < n; i++) h = Math.imul(h ^ a[i], 16777619); return h; }
  function alike(a, b) { const n = a.length; if (b.length !== n) return false; for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false; return true; }
  // (who is gone is looked for when the list has doubled since. It was whenever there were more than 2048, and a crowd has more that
  // are all still there: each new list walked through every one of them, 175 KB of garbage and a tenth of a millisecond a time)
  let sweepAt = 2048; const leftBehind = (r, k) => { if (!r.deref()) same.delete(k); };
  function one(a) {
    const h = sumOf(a), ref = same.get(h), was = ref && ref.deref();
    if (was && alike(a, was)) return was;
    if (same.size > sweepAt) { same.forEach(leftBehind); sweepAt = Math.max(2048, same.size * 2); }
    same.set(h, new WeakRef(a)); return a;
  }
  function headDelta(a) {
    const n = a.length / 3;
    if (n > 65535) return attr(a.slice(), 3);
    if (changed.length < n) { changed = new Uint16Array(n); halves = new Uint16Array(n * 3); }
    THREE.cbzHalves(a, halves, n * 3);
    let size = 0;
    for (let i = 0, j = 0; i < n; i++, j += 3)
      if ((halves[j] | halves[j+1] | halves[j+2]) & 0x7fff) changed[size++] = i;
    if (!size && nought[n]) return nought[n];                  // (an expression that moves nothing: one for all)
    const idx = changed.slice(0, size), half = new Uint16Array(size * 3);
    for (let i = 0, j = 0; i < size; i++, j += 3) {
      const o = idx[i] * 3;
      half[j] = halves[o]; half[j+1] = halves[o+1]; half[j+2] = halves[o+2];
    }
    const b = attr(undefined, 3);
    b.count = n;
    b._cbzDelta = { idx: one(idx), half: one(half) };
    b._cbzMake = dense;
    if (!size) nought[n] = b;
    return b;
  }
  // One temporary pair for all expressions. Consume each pair before
  // calculating the next, preserving the original rounding before subtraction.
  function* headWays(m) {
    const n = m.L.src.length * 3;
    if (!cornerPair || cornerPair[0].length !== n) cornerPair = [new Float32Array(n), new Float32Array(n)];
    for (const w of m.does) yield corners(w[0], w[1], m.L, m.K.U, cornerPair);
  }
  // rest: [P, Q]; ways: the same for each of DO. The neck's three come first in every moving part, so one influence is one thing everywhere; its two for a turn stand last, on the skin alone
  const PACKED = CBZ.deviceClass === "phone", delta = PACKED ? headDelta : (a) => attr(a, 3);
  // what is only laid out to be packed by `delta` is written into the same few arrays every time (slot: which of them), all noughts
  const _tmp = []; function room(slot, n) { if (!PACKED) return new Float32Array(n); let a = _tmp[slot]; if (!a || a.length < n) a = _tmp[slot] = new Float32Array(Math.ceil(n * 1.25)); const v = a.subarray(0, n); v.fill(0); return v; }
  const SKULL = new THREE.Sphere(new THREE.Vector3(0, -0.12, 0.02), 0.62);
  function moving(g, rest, ways, neck, turn) {
    const n = rest[0].length;
    const zero = delta(room(0, n)), mp = neck || [zero, zero, zero], mn = [zero, zero, zero];
    /* The brows and the lashes have no box of their own, and whoever first measured the man (Box3.expandByObject) had three
       make one: it reads every expression in full, and they stayed in full. Said here, the way three says it, while they are
       in hand. (The skin gets its box from `boxed`.) */
    const box = PACKED && !neck && !turn && !g.boundingBox ? new THREE.Box3().setFromArray(rest[0]) : null, by = box && new THREE.Box3(), at = box && new THREE.Vector3();
    const sub = (a, b, into) => {
      for (let i = 0; i < n; i++) a[i] -= b[i];
      if (into) { by.setFromArray(a); into.expandByPoint(at.addVectors(into.min, by.min)); into.expandByPoint(at.addVectors(into.max, by.max)); }
      return delta(a);
    };
    for (const w of ways) { mp.push(sub(w[0], rest[0], box)); mn.push(sub(w[1], rest[1])); }
    if (box) g.boundingBox = box;
    if (turn) for (const t of turn) { mp.push(delta(t[0])); mn.push(delta(t[1])); }
    if (!g.boundingSphere) g.boundingSphere = SKULL.clone();      // (three measures what has none, and reads every expression in full for it: brows and lashes come and go with the head)
    g.morphTargetsRelative = true; g.morphAttributes.position = mp; g.morphAttributes.normal = mn; return g;
  }
  // (lent: in `room`, for whoever packs them at once)
  // the neck's three: how far each point under the chin goes with a nod, a tilt, a lift; its base stays in the body. on(i): it is the neck's
  function nods(P, on, lent) { const n = P.length / 3; return [0, 1, 2].map((a) => { const d = lent ? room(1 + a, n * 3) : new Float32Array(n * 3); for (let i = 0; i < n; i++) if (!on || on(i)) d[i * 3 + a] = Math.max(0, -0.30 - P[i * 3 + 1]); return d; }); }
  /* A NECK TWISTS. Its foot is seated in the collar, behind the axis the head turns on: a neck that turned whole swung out through
     the shirt by three centimetres. From the hairline and the under side of the jaw down to the neckline each point is turned back by
     more of the head's turn: these two, worth cos - 1 and sin of it (character.js neckWeights). (w * w on the first: halfway round, the
     straight way between two places runs inside the round one, and the neck would be wrung thin.) */
  function twist(P, Q, U, lent) {
    const n = P.length / 3, a = (i) => lent ? room(i, n * 3) : new Float32Array(n * 3), c = [a(1), a(2)], s = [a(3), a(4)], k = U[2] / U[0];      // (the head is drawn narrower than it is deep)
    for (let i = 0; i < n; i++) {
      const o = i * 3, t = Math.max(0, Math.min(1.4, (P[o + 2] + 0.236) / 0.347)), top = -0.22 - 0.077 * t, w = sm((top - P[o + 1]) / (0.10 - 0.007 * t)); if (w <= 0) continue;
      for (let q = 0; q < 2; q++) { const A = q ? Q : P, r = q ? 1 / k : k; c[q][o] = w * w * A[o]; c[q][o + 2] = w * w * A[o + 2]; s[q][o] = -w * A[o + 2] * r; s[q][o + 2] = w * A[o] / r; }
    }
    return [c, s];
  }
  /* tier 0 near, 1 far, 2 middle (character.js's numbers); look 0 as it is, 1 eyes shut, 2 mouth open, 3 both.
     The middle and the far head wear their brows, and the far one its eyes too, as a few dark triangles of their own. */
  const GRADE = [0, 2, 1];
  // Each crowd tier adds the same brow strips to its atlas and index.
  // Only the far head with closed lids omits the two eye strips.
  const crowdCharts = [];
  function head(id, tier, shade, look) {
    const g = GRADE[tier], L = layout(g);
    if (!g) {
      const m = moves(id), K = m.K, c = (w) => corners(w[0], w[1], L, K.U), rest = c(m.rest), G = geometry(rest[0], rest[1], L.uv, L.idx, record(K, L, shade | 0));      // (the same places on the picture, the same corners in every head: one array, a buffer each)
      const neck = nods(rest[0], (i) => KIND[L.half[L.src[i]]] === 2, true).map(delta);
      G.attributes.uv._cbzNoPack = G.index._cbzNoPack = true;
      moving(G, rest, PACKED ? headWays(m) : m.does.map(c), neck, twist(rest[0], rest[1], K.U, true));
      return boxed(G);
    }
    const K = solve(id), P = K.P.slice(), [a0, b0] = look & 1 ? [0, 0] : lidRest(K); for (const [k, w] of [["shut", look & 1 ? 1 : 0], ["half", Math.min(1, a0 * 2)], ["squint", b0], ["jaw", look & 2 ? 0.55 : 0], ["fear", look & 2 ? 0.6 : 0]]) if (w) { const W = wayOf(K, k); for (let j = 0; j < W.idx.length; j++) { const v = W.idx[j]; if (v < N) for (let a = 0; a < 3; a++) P[v * 3 + a] += W.d[j * 3 + a] * w; } }
    const F = whole(P, L, K.off), Nr = normals(F, L.tri, L.nf), [p, q] = corners(F, Nr, L, K.U), R = record(K, L, shade | 0, g === 2), X = [[], [], [], [], []], o = [], U = K.U;
    const mark = (S, up, w, lid) => { for (const s of [1, -1]) { const b = p.length / 3 + X[0].length / 3; S.pins.forEach((k, i) => { onPin(k, s, F, Nr, L, o); const t = Math.floor(i / (S.ny + 1)) / S.nx, d = lid ? 1 : i % 3 === 1 ? Math.min(1, 0.55 + 1.6 * t, 2.6 - 2 * t) : 0, h = up + (lid ? 0 : 0.9 * Math.max(0, i / S.pins.length - 0.5) * 2); X[0].push((o[0] + o[3] * h) / U[0], (o[1] + o[4] * h) / U[1] - 0.30, (o[2] + o[5] * h) / U[2]); X[1].push(o[3], o[4], o[5]); X[2].push(100 / 128, 1 - 4 / 64); X[3].push(Math.round((lid ? 150 : 90) * d), Math.round(lerp(127, w, d)), 0, 33); }); for (let i = 0; i < S.nx; i++) for (let j = 0; j < S.ny; j++) { const a = b + i * (S.ny + 1) + j, c = a + S.ny + 1; if (s > 0) X[4].push(a, c, a + 1, c, c + 1, a + 1); else X[4].push(a, a + 1, c, c, a + 1, c + 1); } } };
    const old = K.years > 1 ? 34 : 0; mark(browPins(g, K.form, thickOf(K), g === 1 ? 5 : 2, 2, g === 1 ? 1.35 : 1.6), g === 1 ? 0.7 : 2.8, (K.form === "m" ? 16 : K.form === "f" ? 26 : 44) + old);
    if (g === 2 && !(look & 1)) mark(eyePins(g), 1.2, 14, true);
    const jn = (a, b, T) => { const t = new T(a.length + b.length); t.set(a); t.set(b, a.length); return t; };
    const k = g === 2 && (look & 1) ? 3 : g;
    const chart = crowdCharts[k] || (crowdCharts[k] = {
      uv: attr(jn(L.uv, X[2], Float32Array), 2),
      index: attr(jn(L.idx, X[4], Uint16Array), 1)
    });
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", attr(jn(p, X[0], Float32Array), 3));
    G.setAttribute("normal", attr(jn(q, X[1], Float32Array), 3));
    G.setAttribute("uv", chart.uv); G.setIndex(chart.index);
    G.setAttribute("bodyFx", attr(jn(R, X[3], Uint8Array), 4, true));
    G.computeBoundingBox(); G.computeBoundingSphere(); return boxed(G, true);
  }
  // (systems/wounds.js seats a mark on the head's box, warlord/outfits.js asks its width: honest for the skull; the nose, the ears and the neck stand out of it)
  function boxed(G, still) { G.parameters = { width: 0.60, height: 0.60, depth: 0.60 }; if (!still) { G.boundingBox = new THREE.Box3(new THREE.Vector3(-0.32, -0.62, -0.34), new THREE.Vector3(0.32, 0.31, 0.42)); G.boundingSphere = SKULL.clone(); } return G; }
  const thickOf = (K) => (K.years > 1 ? 1 : (Math.imul(K.seed + 7, 2654435761) >>> 9) % 3);
  const eyePins = (g) => _pin["e" + g] || (_pin["e" + g] = { pins: pins(g, [[22, 121], [22, 124.4], [32, 119.2], [32, 128.4], [44, 121.4], [44, 126]]), nx: 2, ny: 1 });
  // the brows of a near face: hairs on a clear strip (their picture: hairs())
  function brows(id) {
    const m = moves(id), K = m.K, S = browPins(0, K.form, thickOf(K), 16, 4, 1.55), row = K.years > 1 ? 2 : K.fem || K.kid ? 1 : 0, uv = [], idx = [], o = [];
    const lay = ([F, Nr]) => { const P = new Float32Array(S.pins.length * 6), Q = new Float32Array(S.pins.length * 6); let i = 0; for (const s of [1, -1]) for (const k of S.pins) { onPin(k, s, F, Nr, m.L, o); P[i] = (o[0] + 0.45 * o[3]) / K.U[0]; P[i + 1] = (o[1] + 0.45 * o[4]) / K.U[1] - 0.30; P[i + 2] = (o[2] + 0.45 * o[5]) / K.U[2]; Q[i] = o[3]; Q[i + 1] = o[4]; Q[i + 2] = o[5]; i += 3; } return [P, Q]; };
    for (const s of [1, -1]) { const b = s > 0 ? 0 : S.pins.length; for (let i = 0; i < S.uv.length; i += 2) uv.push(0.01 + 0.98 * S.uv[i], 1 - (row + 0.97 - 0.94 * S.uv[i + 1]) / 4); for (let i = 0; i < S.nx; i++) for (let j = 0; j < S.ny; j++) { const a = b + i * (S.ny + 1) + j, c = a + S.ny + 1; if (s > 0) idx.push(a, c, a + 1, c, c + 1, a + 1); else idx.push(a, a + 1, c, c, a + 1, c + 1); } }
    const rest = lay(m.rest); return moving(geometry(rest[0], rest[1], new Float32Array(uv), new Uint16Array(idx), null), rest, m.does.map(lay));
  }
  /* LASHES, and the shade the lid throws on the ball: two ribbons from the upper lid's edge, one out into the air, one down over the
     ball, and a short one under the eye. One picture (hairs(), its last row), one draw. */
  // (still: where they are at rest and nothing else, for entities/eyewear.js: [places, directions])
  function lashes(id, still) {
    const m = still && !_mv.some((q) => q.id === id) ? restOf(id) : moves(id), K = m.K, E = lidEdge(), n = E.xs.length, [ex, ey, ez, r] = K.eye, out = (K.fem ? (K.paint ? 8.6 : 7.2) : K.kid ? 6.4 : 5.4) * (0.92 + 0.16 * ((K.seed * 37 % 64) / 63)), uv = [], idx = [], o = [];
    // how far down the lid is in each of DO: what stands out from it turns with it
    const turn = [0].concat(DO.map((k) => (k === "half" ? 0.35 : k === "shut" ? 1 : 0)));
    const lay = (w, wi) => {
      const F = w[0], Nr = w[1], P = new Float32Array(n * 42), Q = new Float32Array(n * 42); let e = 0; const put = (x, y, z, a, b, c) => { P[e] = x / K.U[0]; P[e + 1] = y / K.U[1] - 0.30; P[e + 2] = z / K.U[2]; Q[e] = a; Q[e + 1] = b; Q[e + 2] = c; e += 3; };
      for (let s = 1; s > -2; s -= 2) {
        const cx = s * ex, cy = ey + s * K.off[2];
        for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) {                                           // out: the root, the bend, the tip
          const t = i / (n - 1), T = onPin(E.up[i], s, F, Nr, m.L, o), len = out * (0.42 + 0.58 * Math.sin(Math.PI * cl(0.12 + 0.70 * t))) * (j ? j > 1 ? 1 : 0.55 : 0), d = turn[wi], side = lerp(-0.25, 0.75, t) * s, up = lerp(j > 1 ? 0.52 : 0.10, j > 1 ? -0.42 : -0.62, d), l = 1 / Math.hypot(side, up, 0.85);
          put(T[0] + side * l * len, T[1] + up * l * len, T[2] + 0.85 * l * len + 0.2, T[3] * 0.4, 0.8, 0.45);
        }
        for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const R = onPin(E.rim[i], s, F, Nr, m.L, o), dn = j ? lerp(4.6, 0.6, turn[wi]) * (0.55 + 0.45 * Math.sin(Math.PI * (0.08 + 0.84 * i / (n - 1)))) : -0.5, dx = R[0] - cx, dy = R[1] - dn - cy, dz = ez + Math.sqrt(Math.max(4, r * r - (R[0] - s * ex) ** 2 - (R[1] - dn - ey) ** 2)) - ez, l = Math.hypot(dx, dy, dz) || 1, k = Math.max(l, r + 0.35) / l; put(cx + dx * k, cy + dy * k, ez + dz * k, 0, 0.3, 0.95); }      // (never into the ball)
        for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const t = i / (n - 1), T = onPin(E.low[i], s, F, Nr, m.L, o), len = out * 0.42 * (0.3 + 0.7 * t) * j; put(T[0] + s * lerp(-0.1, 0.6, t) * len, T[1] - 0.62 * len, T[2] + 0.6 * len + 0.15, 0, 0.2, 0.95); }
      }
      return [P, Q];
    };
    if (still) return lay(m.rest, 0);
    for (let e = 0; e < 2; e++) { const V = [[K.fem ? 0.02 : 0.16, 0.46, 0.94], [1.10, 1.92], [K.fem ? 0.04 : 0.2, 0.94]]; let b = uv.length / 2; for (const R of V) { for (const v of R) for (let i = 0; i < n; i++) uv.push(0.01 + 0.98 * i / (n - 1), v <= 1 ? (v * 44) / 256 : (46 + (v - 1) * 16) / 256); for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i + 1 < n; i++) { const a = b + j * n + i, c = a + n; idx.push(a, a + 1, c, a + 1, c + 1, c); } b += R.length * n; } }
    const rest = lay(m.rest, 0); return moving(geometry(rest[0], rest[1], new Float32Array(uv), new Uint16Array(idx), null), rest, m.does.map((w, i) => lay(w, i + 1)));
  }
  /* THE HAIRS: one small picture, white on nothing, four rows from the top: a man's brow, a woman's, an old man's, and the lashes (their
     roots at the bottom) over a fade, which is the shade under the lid. */
  let _hairs = null;
  function hairs() {
    if (_hairs) return _hairs;
    const W = 256, c = document.createElement("canvas"); c.width = W; c.height = W; const g = c.getContext("2d"), r = dice(4242); g.clearRect(0, 0, W, W); g.lineCap = "round"; g.strokeStyle = "#fff";
    const hair = (x, y, a, l, bend, w, al) => { const n = 5; let px = x, py = y, t = a; for (let i = 0; i < n; i++) { const nx = px + Math.cos(t) * l / n, ny = py - Math.sin(t) * l / n; g.globalAlpha = al * (1 - 0.55 * i / n); g.lineWidth = Math.max(0.35, w * (1 - i / n)); g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); px = nx; py = ny; t += bend / n; } };
    // [row, how many, how wide a hair, how long, how much of the row's height]
    for (const [row, num, w, len, hi] of [[0, 560, 1.15, 17, 0.62], [1, 430, 0.95, 14, 0.54], [2, 230, 1.0, 24, 0.66]]) {
      const y0 = row * 64;
      g.save(); g.beginPath(); g.rect(0, y0, W, 63); g.clip();
      { const G = g.createLinearGradient(0, 0, W, 0); G.addColorStop(0, "rgba(255,255,255,0)"); G.addColorStop(0.10, "rgba(255,255,255," + (row === 2 ? 0.10 : 0.26) + ")"); G.addColorStop(0.55, "rgba(255,255,255," + (row === 2 ? 0.12 : 0.34) + ")"); G.addColorStop(0.97, "rgba(255,255,255,0)"); g.globalAlpha = 1; g.fillStyle = G; for (let k = 0; k < 5; k++) { const h = 64 * hi * (0.92 - 0.16 * k); g.globalAlpha = 0.34; g.beginPath(); g.ellipse(W * 0.48, y0 + 32, W * 0.47, h / 2, 0, 0, 7); g.fill(); } }
      for (let i = 0; i < num; i++) {
        const t = Math.pow(r(), 0.9) * 0.97 + 0.01, v = (r() + r()) / 2 * 2 - 1, half = 64 * hi / 2 * (t < 0.08 ? 0.75 + 3 * t : 1), up = v < 0.15;           // v -1 the lower edge, 1 the upper
        const turn = lerp(1.45, up ? 0.42 : 0.10, Math.min(1, t * 2.6)) - (t > 0.66 ? (t - 0.66) * 1.3 : 0) - (up ? 0 : 0.42 * Math.min(1, t * 3)), x = t * W, y = y0 + 32 - v * half * 0.86;
        hair(x, y, turn + (r() - 0.5) * 0.42, len * (0.6 + 0.6 * r()), (up ? -0.5 : -0.15) * (0.6 + 0.8 * r()), w * (0.7 + 0.6 * r()), 0.55 + 0.4 * r());
      }
      g.restore();
    }
    g.save(); g.beginPath(); g.rect(0, 212, W, 44); g.clip();
    for (let i = 0; i < 96; i++) { const t = (i + 0.2 + 0.6 * r()) / 96; hair(t * W, 256, lerp(1.95, 1.15, t) + (r() - 0.5) * 0.3, 41 * (0.55 + 0.45 * r()), (t < 0.4 ? 0.35 : -0.35) * r(), 3.4, 1); }
    { const G = g.createLinearGradient(0, 256, 0, 243); G.addColorStop(0, "rgba(255,255,255,1)"); G.addColorStop(0.45, "rgba(255,255,255,0.8)"); G.addColorStop(1, "rgba(255,255,255,0)"); g.globalAlpha = 1; g.fillStyle = G; g.fillRect(0, 243, W, 13); } g.restore();
    { const G = g.createLinearGradient(0, 210, 0, 194); G.addColorStop(0, "rgba(255,255,255,0.80)"); G.addColorStop(0.45, "rgba(255,255,255,0.36)"); G.addColorStop(1, "rgba(255,255,255,0)"); g.globalAlpha = 1; g.fillStyle = G; g.fillRect(0, 193, W, 18); }
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return (_hairs = t);
  }

  // ==================================================================================================== eyes, teeth
  /* THE BALL, radius 1, looking down +z, with the swell of the cornea. uv: the angle from its axis, EYE_MAP radians to the picture's
     edge. ballAt puts it in the head: it stays a true ball in a head that is drawn narrower than it is high. */
  function eyeball() {
    const A = [0, 0.05, 0.11, 0.18, 0.25, 0.32, 0.37, 0.44, 0.58, 0.78, 1.02, 1.30, 1.56], S = 26, P = [], Q = [], uv = [], idx = [], X = [], st = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }; const R = (a) => 1 + 0.055 * Math.pow(Math.max(0, 1 - (a / 0.40) * (a / 0.40)), 1.4);
    for (let i = 0; i < A.length; i++) for (let j = 0; j <= S; j++) { const a = A[i], b = 2 * Math.PI * j / S, q = R(a), e = 0.01, dr = (R(a + e) - R(Math.max(0, a - e))) / (a ? 2 * e : e), sa = Math.sin(a), ca = Math.cos(a), nr = sa * q - (a ? dr * ca : 0), nz = ca * q + dr * sa, l = Math.hypot(nr, nz) || 1; P.push(q * sa * Math.cos(b), q * sa * Math.sin(b), q * ca); Q.push(nr / l * Math.cos(b), nr / l * Math.sin(b), nz / l); uv.push(0.5 + 0.5 * a / EYE_MAP * Math.cos(b), 0.5 + 0.5 * a / EYE_MAP * Math.sin(b)); const y = q * sa * Math.sin(b), x = Math.abs(q * sa * Math.cos(b)); X.push(Math.round(255 * Math.min(0.97, 0.85 * st(0.06, 0.36, y) + 0.18 * st(0.20, 0.36, -y) + 0.55 * st(0.42, 0.86, x))), 0, 0, 128); }
    for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; if (i) idx.push(a, b, a + 1); idx.push(a + 1, b, b + 1); }
    const g = geometry(new Float32Array(P), new Float32Array(Q), new Float32Array(uv), new Uint16Array(idx), null); g.setAttribute("bodyFx", attr(new Uint8Array(X), 4, true)); return g;      // (x: the shade of the lids and the lashes over it)
  }
  // yaw to his left, pitch up, in radians; into `m` (a mesh's own matrix, in the space the head's mesh is in)
  // (back: millimetres it gives way to the lid)
  function ballAt(m, K, s, yaw, pitch, back) {
    const U = K.U, r = K.eye[3], cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    // R = turn about y (yaw), then about x (pitch up): its columns
    const c0 = [cy, 0, -sy], c1 = [-sy * sp, cp, -cy * sp], c2 = [sy * cp, sp, cy * cp], q = [r / U[0], r / U[1], r / U[2]];
    m.set(c0[0] * q[0], c1[0] * q[0], c2[0] * q[0], s * K.eye[0] / U[0], c0[1] * q[1], c1[1] * q[1], c2[1] * q[1], (K.eye[1] + s * K.off[2]) / U[1] - 0.30, c0[2] * q[2], c1[2] * q[2], c2[2] * q[2], (K.eye[2] - (back || 0)) / U[2], 0, 0, 0, 1); return m;
  }
  function eyeCanvas(hex, state, c) {                                           // state: true or "raw" a drinker's, "blind" gone to milk
    const blind = state === "blind", raw = !!state && !blind;
    const W = 256; if (!c) { c = document.createElement("canvas"); c.width = W; c.height = W; } const g = c.getContext("2d"), r = dice(hex & 0xffffff), C = W / 2, k = W / 2 / EYE_MAP, R = IRIS * k, rgb = (a, m) => "rgb(" + a.map((v) => Math.round(Math.max(0, Math.min(255, v * m)))).join() + ")", I = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v, i, a) => v * lerp(1.05, 0.66, sm(((0.3 * a[0] + 0.59 * a[1] + 0.11 * a[2]) / 255 - 0.10) / 0.26)));
    // the white is not white: grey and warm, darker and redder toward the corners, a few veins coming in from them
    { const G = g.createRadialGradient(C, C, R * 0.9, C, C, W * 0.52); [[0, "#aca49b", "#a89a78"], [0.45, "#a49a90", "#a08a6c"], [0.78, "#958277", "#90655a"], [1, "#7d5e53", "#6e3a31"]].forEach((q) => G.addColorStop(q[0], q[raw ? 2 : 1])); g.fillStyle = G; g.fillRect(0, 0, W, W); }
    g.lineCap = "round"; for (let i = 0; i < (raw ? 110 : 46); i++) { const a = r() * 6.283, side = Math.abs(Math.cos(a)); if (r() > 0.25 + 0.75 * side) continue; let d = W * 0.54, x = C + Math.cos(a) * d, y = C + Math.sin(a) * d, t = a + Math.PI; const n = 6 + (r() * 9 | 0); for (let j = 0; j < n; j++) { t += (r() - 0.5) * 0.9; const nx = x + Math.cos(t) * 6, ny = y + Math.sin(t) * 6; if (Math.hypot(nx - C, ny - C) < R * 1.25) break; g.strokeStyle = "rgba(168,58,46," + ((raw ? 0.46 : 0.30) * (1 - j / n)).toFixed(2) + ")"; g.lineWidth = 1.2 * (1 - j / n) + 0.3; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; } }
    if (blind) { const G = g.createRadialGradient(C, C, 0, C, C, R * 1.08); G.addColorStop(0, "#c9ced1"); G.addColorStop(0.7, "#aeb6bb"); G.addColorStop(1, "#cfc8bf"); g.fillStyle = G; g.beginPath(); g.arc(C, C, R * 1.08, 0, 7); g.fill(); return c; }
    // the iris: a soft dark ring, threads from the pupil out, a paler frill round it
    { const G = g.createRadialGradient(C, C, R * 0.80, C, C, R * 1.10); G.addColorStop(0, rgb(I, 0.40)); G.addColorStop(0.55, rgb(I, 0.16)); G.addColorStop(1, "rgba(92,78,70,0)"); g.fillStyle = G; g.beginPath(); g.arc(C, C, R * 1.10, 0, 7); g.fill(); }
    { const G = g.createRadialGradient(C, C, R * 0.2, C, C, R * 0.97); G.addColorStop(0, rgb(I, 0.72)); G.addColorStop(0.42, rgb(I, 1.22)); G.addColorStop(0.70, rgb(I, 0.94)); G.addColorStop(0.88, rgb(I, 0.50)); G.addColorStop(1, rgb(I, 0.20)); g.fillStyle = G; g.beginPath(); g.arc(C, C, R * 0.97, 0, 7); g.fill(); }
    for (let i = 0; i < 190; i++) { const a = r() * 6.283, a1 = a + (r() - 0.5) * 0.12, d0 = R * (0.36 + 0.12 * r()), d1 = R * (0.62 + 0.34 * r()), v = r() < 0.5 ? 1.45 + 0.5 * r() : 0.42 + 0.3 * r(); g.strokeStyle = rgb(I, v); g.globalAlpha = 0.20 + 0.34 * r(); g.lineWidth = 0.6 + 1.1 * r(); g.beginPath(); g.moveTo(C + Math.cos(a) * d0, C + Math.sin(a) * d0); g.lineTo(C + Math.cos(a1) * d1, C + Math.sin(a1) * d1); g.stroke(); }
    g.globalAlpha = 1; { const G = g.createRadialGradient(C, C, R * 0.39, C, C, R * 0.48); G.addColorStop(0, "#060405"); G.addColorStop(1, "rgba(10,6,5,0)"); g.fillStyle = G; g.beginPath(); g.arc(C, C, R * 0.48, 0, 7); g.fill(); g.fillStyle = "#050304"; g.beginPath(); g.arc(C, C, R * 0.405, 0, 7); g.fill(); }
    return c;
  }
  /* THE TEETH stand on an arch just behind the lips; the lower ones hang on the jaw (jawTurn) with the tongue between them. Colours are in the
     corners: `tooth` (0..1 rgb) and the gums'. In head units, in the space the head's mesh is in. */
  const ARCH = [[0, 104.2], [5, 103.7], [10, 101.8], [15, 98.0], [19.5, 92.0], [22.8, 84.0], [25.2, 74.5], [27.0, 64.0]], WIDE = [[7.9, 6.1, 7.0, 6.5, 6.3, 9.2], [5.0, 5.5, 6.4, 6.6, 6.6, 10.0]];      // (a front tooth is eight and a half real millimetres)
  function teeth(form, low, tooth, bad) {
    const P = [], Q = [], C = [], X = [], idx = [], U = D.unit[form], sc = form === "m" ? 1 : form === "f" ? 0.95 : 0.90, dz = 0, gum = [0.50, 0.20, 0.19], rr = dice(low ? 78 : 77), top = low ? 45.4 : 43.6, gumY = low ? 36.4 : 53.2, back = low ? 2.6 : 0;
    const deep = (z) => Math.round(255 * lerp(0.20, 0.86, cl((104 - z) / 40)));
    const at = (d) => { let i = 0, a = 0; for (; i + 1 < ARCH.length; i++) { const l = Math.hypot(ARCH[i + 1][0] - ARCH[i][0], ARCH[i + 1][1] - ARCH[i][1]); if (a + l >= d || i + 2 === ARCH.length) { const t = (d - a) / l; return [lerp(ARCH[i][0], ARCH[i + 1][0], t), lerp(ARCH[i][1], ARCH[i + 1][1], t), (ARCH[i][1] - ARCH[i + 1][1]) / l, (ARCH[i + 1][0] - ARCH[i][0]) / l]; } a += l; } };
    const put = (s, d, out, y, c, ny) => { const [x, z, nx, nz] = at(d); P.push(s * (x - back * 0.6 + nx * out) * sc / U[0], y / U[1] - 0.30, (z - back + nz * out + dz) / U[2]); Q.push(s * nx, ny || 0, nz); C.push(c[0], c[1], c[2]); X.push(deep(z), 0, 0, 142); };      // (in the mouth's own shadow, more the farther back)
    for (const s of [1, -1]) {
      let d = 0; WIDE[low ? 1 : 0].forEach((w, n) => {
        const b = P.length / 3, shade = 0.94 + 0.08 * rr() - 0.05 * n, stain = bad ? 0.45 + 0.45 * rr() : 1, chip = bad && rr() < 0.3 ? 3.4 * rr() : 0.5 * rr(), tip = low ? top - chip - 0.25 * n : top + chip + (n === 1 ? 0.9 : n === 2 ? -0.5 : 0.3 * n), gy = gumY + (low ? 0.3 : -0.35) * n, col = (m) => [tooth[0] * shade * m, tooth[1] * shade * m * (0.5 + 0.5 * stain), tooth[2] * shade * m * stain];
        for (const [q, o, m] of [[0.03, -0.9, 0.46], [0.20, 0.15, 0.93], [0.52, 0.42, 1.0], [0.80, 0.15, 0.93], [0.97, -0.9, 0.46]]) { const e = Math.abs(q - 0.5) * 2; put(s, d + q * w, o - 0.5, tip + (low ? -1 : 1) * 0.9 * e * e * e, col(m * 0.94)); put(s, d + q * w, o + 0.25, lerp(tip, gy, 0.5), col(m)); put(s, d + q * w, o, gy + (low ? 1 : -1) * 0.9 * e, col(m * 0.80)); put(s, d + q * w, o + 0.5, gy + (low ? -0.5 : 0.5), gum); put(s, d + q * w, -1.2, gy + (low ? -8 : 8), gum.map((v) => v * 0.6)); }
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const a = b + i * 5 + j, c = a + 5, f = (s > 0) === !low; if (f) idx.push(a, c, a + 1, c, c + 1, a + 1); else idx.push(a, a + 1, c, c, a + 1, c + 1); }
        d += w;
      });
    }
    if (low) {                                                              // the tongue
      const b = P.length / 3, n = 9, m = 7; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const t = i / n, a = Math.PI * (j / m), z = 95 - 46 * t, w = 15.5 * Math.pow(Math.sin(Math.PI * Math.min(0.5, 0.06 + 0.9 * t)), 0.6), x = Math.cos(a) * w, h = 34 + 7.5 * Math.pow(Math.sin(Math.min(1, 0.12 + t * 2.4) * Math.PI / 2), 0.8) * Math.sin(a) - 1.6 * gs(x, 2.6) * Math.sin(a) + 5 * t; P.push(x * sc / U[0], h / U[1] - 0.30, (z + dz) / U[2]); const l = Math.hypot(x / w, 1); Q.push(x / w / l, Math.max(0.2, Math.sin(a)) / l, 0.35 * (1 - t)); const k = 0.75 + 0.25 * Math.sin(a) - 0.35 * t; C.push(0.62 * k, 0.27 * k, 0.26 * k); X.push(deep(z), 0, 0, 146); }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = b + i * (m + 1) + j, c = a + m + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", attr(new Float32Array(P), 3)); g.setAttribute("normal", attr(new Float32Array(Q), 3)); g.setAttribute("color", attr(new Float32Array(C), 3)); g.setAttribute("bodyFx", attr(new Uint8Array(X), 4, true)); g.setIndex(attr(new Uint16Array(idx), 1)); return g;
  }
  // how far forward this mouth is of the mean one's: his teeth stand that much farther out (head units)
  const teethZ = (K) => (K.P[D.seam[1][1] * 3 + 2] - M0[D.seam[1][1] * 3 + 2]) / K.U[2];
  /* THE EYES OF A CROWD: both in one small mesh, the same for everybody (its middle is between them; the mesh is put and scaled to a
     face by eyesAt), coloured in its corners. */
  const E0 = [M0[N * 3], M0[N * 3 + 1], M0[N * 3 + 2], M0[N * 3 + 3]];
  function crowdEyes(light) {
    const A = [0, 0.16, 0.33, 0.37, 0.72, 1.15], S = 9, P = [], Q = [], C = [], X = [], idx = [], U = D.unit.m, iris = light ? [0.36, 0.42, 0.44] : [0.17, 0.105, 0.07], white = [0.63, 0.59, 0.55];
    for (const s of [1, -1]) { const b = P.length / 3; A.forEach((a, i) => { for (let j = 0; j < S; j++) { const t = 2 * Math.PI * j / S, x = Math.sin(a) * Math.cos(t), y = Math.sin(a) * Math.sin(t), z = Math.cos(a), c = i < 1 ? [0.02, 0.015, 0.015] : i < 2 ? iris.map((v) => v * 0.5) : i < 3 ? iris : white.map((v) => v * (i === 5 ? 0.62 : 1)); P.push((s * E0[0] + E0[3] * x) / U[0], (E0[3] * y - 0.11 * E0[3] * (i < 4 ? 1 : 0)) / U[1], E0[3] * z / U[2]); Q.push(x, y, z); C.push(c[0], c[1], c[2]); X.push(y > 0.18 ? 120 : 40, 0, 0, 148); } }); for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j < S; j++) { const p = b + i * S + j, q = b + i * S + (j + 1) % S, u = p + S, v = q + S; if (i) idx.push(p, u, q); idx.push(q, u, v); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", attr(new Float32Array(P), 3)); g.setAttribute("normal", attr(new Float32Array(Q), 3)); g.setAttribute("color", attr(new Float32Array(C), 3)); g.setAttribute("bodyFx", attr(new Uint8Array(X), 4, true)); g.setIndex(attr(new Uint16Array(idx), 1)); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
  }
  function eyesAt(mesh, K) { const k = K.eye[3] / E0[3]; mesh.position.set(0, K.eye[1] / K.U[1] - 0.30, K.eye[2] / K.U[2]); mesh.scale.set(K.eye[0] / E0[0] * D.unit.m[0] / K.U[0], k, k * D.unit.m[2] / K.U[2]); }
  /* A BEARD, A MASK, made for a form's own head, carried onto one face: every corner goes as far as the skin under it does, at rest and in
     each of CARRY, so a beard hangs on the jaw it grows on. g: in head units, y up from the chin. form "+m": it was cut on the widest head of the
     form (a hat). loose: what stands more than 8 mm off the skin follows it less, and what is that much farther out not at all (a brim).
     g.userData.hang, four numbers a corner: what hangs free goes as far as the skin at that place x, y, z does, times the fourth (under 0: see above) */
  const CARRY = DO.slice(AT.smile - 3), _und = {};
  // the box and the ball round a shape, `more` wider for what it moves by (three.js walks every corner of every moving part of it, twice)
  function bounds(G, more) {
    const P = G.attributes.position.array, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], m = more || 0; let r = 0;
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    const x = (lo[0] + hi[0]) / 2, y = (lo[1] + hi[1]) / 2, z = (lo[2] + hi[2]) / 2; for (let i = 0; i < P.length; i += 3) { const a = P[i] - x, b = P[i + 1] - y, c = P[i + 2] - z, q = a * a + b * b + c * c; if (q > r) r = q; }
    G.boundingBox = new THREE.Box3(new THREE.Vector3(lo[0] - m, lo[1] - m, lo[2] - m), new THREE.Vector3(hi[0] + m, hi[1] + m, hi[2] + m)); G.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), Math.sqrt(r) + m); return G;
  }
  /* Which of the near head's triangles (its right half, without ears and teeth) a direction from the middle of the face goes out
     through, and how much of each of its corners is there: goes over from one triangle to the next without a step. base: "m", or
     "+m", the widest head of that form. at(x, y, z) -> [triangle, a, b, c, how far out the skin is]; where it goes out through more
     than one (a jaw over a neck) the one nearest to that point, past an edge the nearest edge */
  function underOf(base) {
    if (_und[base]) return _und[base];
    const own = base[base.length - 1], B = base === own ? FORM[own] : widest(own), T = TRI[0], n = 48, M = new Float32Array(T.length * 3), G = Array.from({ length: n * n }, () => []);
    const row = (x, z) => Math.min(n - 1, Math.atan2(Math.abs(x), z) / Math.PI * n | 0), col = (x, y, z) => Math.min(n - 1, (Math.atan2(y, Math.hypot(x, z)) / Math.PI + 0.5) * n | 0), c = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], X = [0, 0, 0], Y = [0, 0, 0];
    for (let t = 0; t < T.length; t += 3) {
      if (KIND[T[t]] === 1 || KIND[T[t]] === 3) continue;
      for (let k = 0; k < 3; k++) { const v = T[t + k] * 3, p = c[k]; p[0] = B[v]; p[1] = B[v + 1] - 90; p[2] = B[v + 2] - 8; X[k] = row(p[0], p[2]); Y[k] = col(p[0], p[1], p[2]); }
      for (let k = 0; k < 3; k++) { const p = c[(k + 1) % 3], q = c[(k + 2) % 3], o = m[k]; o[0] = p[1] * q[2] - p[2] * q[1]; o[1] = p[2] * q[0] - p[0] * q[2]; o[2] = p[0] * q[1] - p[1] * q[0]; }
      const det = c[0][0] * m[0][0] + c[0][1] * m[0][1] + c[0][2] * m[0][2]; if (Math.abs(det) < 1) continue;
      for (let k = 0; k < 9; k++) M[t * 3 + k] = m[k / 3 | 0][k % 3] / det;
      const x0 = Math.min(X[0], X[1], X[2]), x1 = Math.max(X[0], X[1], X[2]), pole = x1 - x0 > n / 2, y0 = pole && c[0][1] < 0 ? 0 : Math.max(0, Math.min(Y[0], Y[1], Y[2]) - 1), y1 = pole && c[0][1] > 0 ? n - 1 : Math.min(n - 1, Math.max(Y[0], Y[1], Y[2]) + 1);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) G[y * n + x].push(t);
    }
    // (the cells' lists end to end: kept as they were filled they were 2,304 lists a head, for as long as the game runs)
    const from = new Uint32Array(n * n + 1); for (let i = 0; i < n * n; i++) from[i + 1] = from[i] + G[i].length;
    const list = new Uint16Array(from[n * n]); for (let i = 0; i < n * n; i++) list.set(G[i], from[i]);
    const seen = new Uint32Array(T.length / 3); let ask = 0;          // (a triangle lies in many cells: tried once a question)
    const at = (x, y, z) => {
      ask++;
      const X = row(x, z), Y = col(x, y, z), l = Math.hypot(x, y, z) || 1, o = [0, 1, 0, 0, l]; let best = 1e9;
      for (let r = 0; r < 16 && best > 1e3; r++) for (let j = Math.max(0, Y - r); j <= Math.min(n - 1, Y + r); j++) for (let i = X - r, side = r && Math.abs(j - Y) !== r ? 2 * r : 1; i <= X + r; i += side) {      // (the rim of a square: whole rows above and below, two cells between)
        if (i < 0 || i >= n) continue;
        for (let u = from[j * n + i], end = from[j * n + i + 1]; u < end; u++) {
          const t = list[u]; if (seen[t / 3] === ask) continue; seen[t / 3] = ask;
          const q = t * 3, a = x * M[q] + y * M[q + 1] + z * M[q + 2], b = x * M[q + 3] + y * M[q + 4] + z * M[q + 5], c = x * M[q + 6] + y * M[q + 7] + z * M[q + 8], w = a + b + c; if (!(w > 1e-6)) continue;
          const past = -Math.min(a, b, c) / w, d = past > 1e-4 ? 1e3 + past * 1e3 : Math.abs(l / w - l); if (d >= best) continue;
          const A = Math.max(0, a), D = Math.max(0, b), C = Math.max(0, c), e = A + D + C; best = d; o[0] = t; o[1] = A / e; o[2] = D / e; o[3] = C / e; o[4] = past > 1e-4 ? 0 : l / w;
        }
      }
      if (!o[4]) for (let k = 0; k < 3; k++) { const v = T[o[0] + k] * 3; o[4] += o[k + 1] * Math.hypot(B[v], B[v + 1] - 90, B[v + 2] - 8); }
      return o;
    };
    return (_und[base] = { at });
  }
  function* bindSteps(g, form, loose) {
    const U = D.unit[form[form.length - 1]], T = TRI[0], p = g.attributes.position, n = p.count;
    // (hang: [x, y, z, how much of it] what it hangs from, if not from where it is; loose: over how many mm off the skin it stops minding it)
    if (!_und[form]) { underOf(form); yield; }
    const W = underOf(form), H = g.userData.hang, o = new Float32Array(n * 6); for (let i = 0; i < n; i++) { if ((i & 63) === 63) yield;
        const far = H && H[i * 4 + 3] >= 0 ? H[i * 4 + 3] : -1, x = Math.abs(far < 0 ? p.getX(i) : H[i * 4]) * U[0], y = (far < 0 ? p.getY(i) : H[i * 4 + 1]) * U[1] - 90, z = (far < 0 ? p.getZ(i) : H[i * 4 + 2]) * U[2] - 8, w = W.at(x, y, z), h = far >= 0 ? far : loose ? 1 - sm((Math.hypot(x, y, z) - w[4] - 8) / loose) : 1;
        for (let k = 0; k < 3; k++) { o[i * 6 + k] = T[w[0] + k]; o[i * 6 + 3 + k] = w[1 + k] * h; }
      }
    g.userData.on = o;
  }
  function carry(g, form, id, alive, loose) {
    // (which skin each corner lies on is looked for once a shape: a head of long hair under a hat took a tenth of a second)
    if (!g.userData.on) { const steps = () => bindSteps(g, form, loose), whole = () => { const it = steps(); while (!it.next().done); }; if (CBZ.cutFirst) CBZ.cutFirst(whole, steps); whole(); }
    const own = form[form.length - 1], K = solve(id), U = D.unit[own], B = form === own ? FORM[own] : widest(own), T = TRI[0], p = g.attributes.position, n = p.count, bind = g.userData.on;
    // (five sheets the size of a head, lent: nothing in here stops halfway)
    const nf3 = layout(0).nf * 3, E = whole(K.P, layout(0), K.off, room(1, nf3)), F = whole(B, layout(0), null, room(2, nf3)), L = layout(0).left, P = new Float32Array(n * 3), go = (D1, scale) => { const A = room(4, n * 3); for (let i = 0; i < n; i++) { const right = p.getX(i) >= 0; for (let k = 0; k < 3; k++) { const v = bind[i * 6 + k], w = bind[i * 6 + 3 + k], o = (right ? v : L[v]) * 3; A[i * 3] += w * D1[o] / scale[0]; A[i * 3 + 1] += w * D1[o + 1] / scale[1]; A[i * 3 + 2] += w * D1[o + 2] / scale[2]; } } return A; };
    const D0 = room(3, nf3); for (let i = 0; i < D0.length; i++) D0[i] = E[i] - F[i]; const A = go(D0, K.U); for (let i = 0; i < n; i++) { P[i * 3] = p.getX(i) + A[i * 3]; P[i * 3 + 1] = p.getY(i) + A[i * 3 + 1]; P[i * 3 + 2] = p.getZ(i) + A[i * 3 + 2]; }
    const G = new THREE.BufferGeometry(); for (const k in g.attributes) if (k !== "position") G.setAttribute(k, g.attributes[k]); G.setAttribute("position", attr(P, 3)); G.setIndex(g.index); G.userData = Object.assign({}, g.userData);
    if (alive) { G.morphTargetsRelative = true; G.morphAttributes.position = CARRY.map((k) => { const q = change(k), D1 = room(3, nf3); for (let j = 0; j < q.idx.length; j++) { const v = q.idx[j]; if (v >= N) continue; const l = L[v] * 3, o = v * 3; D1[l] = -q.d[j * 3]; D1[l + 1] = q.d[j * 3 + 1]; D1[l + 2] = q.d[j * 3 + 2]; D1[o] = MID[v] ? 0 : q.d[j * 3]; D1[o + 1] = q.d[j * 3 + 1]; D1[o + 2] = q.d[j * 3 + 2]; } return delta(go(D1, K.U)); }); }
    return bounds(G, alive ? 0.08 : 0);
  }
  // the jaw open by w (1 all the way): what hangs on it, as a matrix in the head's units
  function jawTurn(m, K, w) { const [y0, z0, a0] = D.jaw, a = a0 * w, c = Math.cos(a), s = Math.sin(a), Uy = K.U[1], Uz = K.U[2], dy = y0 / Uy - 0.30, dz = z0 / Uz; m.set(1, 0, 0, 0, 0, c, -s * Uz / Uy, dy - c * dy + s * Uz / Uy * dz, 0, s * Uy / Uz, c, dz - s * Uy / Uz * dy - c * dz, 0, 0, 0, 1); return m; }

  CBZ.faces = { delta, lidRest, DOWN, widest, bounds, carry, CARRY, nods, twist, crowdEyes, eyesAt, teethZ, painted, solid, level, record, hooks, head, brows, lashes, hairs, eyeball, ballAt, eyeCanvas, teeth, jawTurn, moves, pins, onPin, lidEdge, EYE_MAP, IRIS, D, N, COUNT, KIND, FORM, HER: HID, idOf, partsOf, midOf, farOf, solve, layout, whole, normals, corners, lidWays, wayOf, change, DO, AT, under, bytes, M0, SHUT, MID, dice, gs, sm, cl, lerp };
})();

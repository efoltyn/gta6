/* tools/lib/far-over.mjs: what of a building stands out of its plain body, in a few solids. Used by tools/far-roofs.mjs, in Node.

   The far copy of a shell (city/metro.js BUILT, painted by city/metro_fabric.js) is its body with windows on it. What makes one
   know a building from afar is the rest: the gable, the false front, the tower, the porch. The real one is raised, everything it is
   made of is taken apart into its solids, and the ones that change its outline are kept, the biggest first, till what is left out is
   less than one sees.

     stacksOf(src)            house_parts.js with a notebook: which boxes are the courses of one roof
     over(THREE, b, stacks)   -> { list, lack, more, paint } metres about the building's middle, whole twentieths; square metres that are
                                 missing and too much in the worst of its views
     a solid: [colour, x0, x1, z0, z1, y0, y1]                                       a box
              [colour, x0, x1, z0, z1, y0, y1, X0, X1, Z0, Z1]                       its top another rectangle than its foot
              (and a twelfth: the colour of its two ends, if it is a gable)
              [colour, x, z, r, y0, R, y1, 8]                                        a turned piece, eight sides                       */
export const stacksOf = (src) => {
  const put = (a, b) => { if (src.split(a).length !== 2) throw new Error("house_parts.js has changed: " + a); src = src.replace(a, b); };
  put("const emit = typeof ctx.lbox === \"function\" ? ctx.lbox : ctx.dbox;", "const emit0 = typeof ctx.lbox === \"function\" ? ctx.lbox : ctx.dbox, emit = function (x, y, z, w, h, d, c) { const S = globalThis.__stack; if (S) S.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - h / 2, y + h / 2, c]); return emit0.apply(this, arguments); };");
  put("    H.stack = stack;", "    const stack0 = stack; stack = function (p, R, o) { const S = globalThis.__stack = []; try { const r = stack0(p, R, o); (globalThis.__stacks || (globalThis.__stacks = [])).push({ S, base: o.base, step: o.step || 0.15, top: r.top, n: globalThis.__shells ? globalThis.__shells() : 0 }); return r; } finally { globalThis.__stack = null; } };\n    H.stack = stack;");
  return src;
};
const CELL = .25, VIEWS = []; for (const e of [.04, .4]) for (let a = 0; a < 8; a++) VIEWS.push([a / 8 * Math.PI + .11 + (e > .1 ? .19 : 0), e]);
export class Look { constructor(r, h) { this.V = VIEWS.map(([an, e]) => ({ r: [-Math.sin(an), 0, Math.cos(an)], u: [-Math.cos(an) * Math.sin(e), Math.cos(e), -Math.sin(an) * Math.sin(e)] })); this.W = Math.ceil(r * 2 / CELL); this.H = Math.ceil((h + r) / CELL); this.r = r; }
  blank() { return this.V.map(() => new Uint8Array(this.W * this.H)); }
  // triangles into the masks; says how many points of each were new
  draw(T, M, dry) { const { W, H, r } = this, out = [];
    this.V.forEach((v, k) => { const D = M[k], mine = dry ? new Set() : null; let n = 0;
      for (let i = 0; i < T.length; i += 9) { const q = []; for (let j = 0; j < 9; j += 3) { const x = T[i + j], y = T[i + j + 1], z = T[i + j + 2]; q.push((x * v.r[0] + z * v.r[2]) / CELL + W / 2, (x * v.u[0] + y * v.u[1] + z * v.u[2] + r * .5) / CELL); }
        const [ax, ay, bx, by, gx, gy] = q, ar = (bx - ax) * (gy - ay) - (gx - ax) * (by - ay); if (Math.abs(ar) < 1e-9) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, gx))), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, gx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, gy))), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, gy)));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const o = y * W + x; if (D[o]) continue; const w = ((bx - x) * (gy - y) - (gx - x) * (by - y)) / ar, u = ((gx - x) * (ay - y) - (ax - x) * (gy - y)) / ar; if (w < -1e-6 || u < -1e-6 || w + u > 1.000001) continue; if (dry) { if (!mine.has(o)) { mine.add(o); n++; } } else { D[o] = 1; n++; } } }
      out.push(n * CELL * CELL); });
    return out; }
  // (for whoever wants to see where: the first view, x = the real one has it, o = the far one has it, . = both)
  show(A, B, k = 0, f = 6) { for (let y = this.H - 1; y > 0; y -= f) { let l = ""; for (let x = 0; x < this.W; x += f / 2) l += A[k][y * this.W + x] ? B[k][y * this.W + x] ? "." : "x" : B[k][y * this.W + x] ? "o" : " "; if (l.trim()) console.log(l); } }
  // the worst view: metres square of A that B has not, a skin of one point (a quarter of a metre) taken off
  miss(A, B, k0 = 1) { let worst = 0; const { W, H } = this; for (let k = 0; k < A.length; k++) { let n = 0; const a = A[k], b = B[k]; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const o = y * W + x; if (!a[o] || b[o]) continue; let all = 1; for (let j = -1; j < 2 && all; j++) for (let i = -1; i < 2; i++) { const q = o + j * W + i; if (!a[q] || b[q]) { all = 0; break; } } if (all) n++; } worst = Math.max(worst, n * CELL * CELL); } return worst; } }
// a solid as triangles
export function solid(s) {
  const T = [], quad = (a, b, c, d) => T.push(...a, ...b, ...c, ...a, ...c, ...d);
  if (s.length === 8) { const [, x, z, r, y0, R, y1] = s, P = (i, q, y) => [x + Math.cos(i * Math.PI / 4) * q, y, z + Math.sin(i * Math.PI / 4) * q]; for (let i = 0; i < 8; i++) { quad(P(i, r, y0), P(i + 1, r, y0), P(i + 1, R, y1), P(i, R, y1)); if (R > .05) T.push(x, y1, z, ...P(i, R, y1), ...P(i + 1, R, y1)); } return T; }
  const [, x0, x1, z0, z1, y0, y1, X0 = x0, X1 = x1, Z0 = z0, Z1 = z1] = s, a = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], b = [[X0, y1, Z0], [X1, y1, Z0], [X1, y1, Z1], [X0, y1, Z1]];
  for (let i = 0; i < 4; i++) quad(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]); quad(...b); quad(...a); return T;
}
const box = (s) => s[1] - s[0] > 1e-3;
// everything it is made of: its connected pieces
export function pieces(THREE, b, skip) {
  const out = [], v = new THREE.Vector3(), M = new THREE.Matrix4(), q = new THREE.Color(), oy = b.group.position ? b.group.position.y : 0; b.group.updateMatrixWorld(true);
  b.group.traverse((o) => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; for (let p = o; p; p = p.parent) if (p.visible === false) return; if (skip && skip(o)) return;
    const g = o.geometry, p = g.attributes.position, ix = g.index, m = Array.isArray(o.material) ? o.material[0] : o.material, n = ix ? ix.count : p.count, N = o.isInstancedMesh ? o.count : 1, vc = m && m.vertexColors && g.attributes.color;
    for (let k = 0; k < N; k++) { if (o.isInstancedMesh) { o.getMatrixAt(k, M); M.premultiply(o.matrixWorld); } else M.copy(o.matrixWorld);
      const own = new Map(), find = (a) => { let r = a; while (own.get(r) !== r) r = own.get(r); own.set(a, r); return r; }, tri = [];
      for (let i = 0; i + 2 < n; i += 3) { const P = [], K = []; let col = 0; for (let j = 0; j < 3; j++) { const w = ix ? ix.getX(i + j) : i + j; v.fromBufferAttribute(p, w).applyMatrix4(M); P.push(v.x - b.ox, v.y - oy, v.z - b.oz); if (!j) { q.copy(m && m.color || q.set(0xffffff)); const a = m && m.map && m.map.image && m.map.image.avg; if (a) q.multiply(new THREE.Color().setRGB(a[0] / 255, a[1] / 255, a[2] / 255, THREE.SRGBColorSpace)); if (vc) { q.r *= vc.getX(w); q.g *= vc.getY(w); q.b *= vc.getZ(w); } if (o.isInstancedMesh && o.instanceColor) { q.r *= o.instanceColor.getX(k); q.g *= o.instanceColor.getY(k); q.b *= o.instanceColor.getZ(k); } q.r = Math.min(1, q.r); q.g = Math.min(1, q.g); q.b = Math.min(1, q.b); col = q.getHex(); }
          K.push(col + "|" + Math.round(v.x * 200) + "," + Math.round(v.y * 200) + "," + Math.round(v.z * 200)); }
        for (const c of K) if (!own.has(c)) own.set(c, c); own.set(find(K[0]), find(K[1])); own.set(find(K[1]), find(K[2])); tri.push([K[0], P, col]); }
      const by = new Map(); for (const [c, P, col] of tri) { const r = find(c); let z = by.get(r); if (!z) by.set(r, z = { T: [], col, corners: new Set() }); z.T.push(...P); for (let j = 0; j < 9; j += 3) z.corners.add(Math.round(P[j] * 50) + "," + Math.round(P[j + 1] * 50) + "," + Math.round(P[j + 2] * 50)); }
      for (const z of by.values()) { const B = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let j = 0; j < z.T.length; j += 3) { B[0] = Math.min(B[0], z.T[j]); B[1] = Math.max(B[1], z.T[j]); B[2] = Math.min(B[2], z.T[j + 2]); B[3] = Math.max(B[3], z.T[j + 2]); B[4] = Math.min(B[4], z.T[j + 1]); B[5] = Math.max(B[5], z.T[j + 1]); } z.B = B; out.push(z); } } });
  return out;
}
// what is no box: a turned piece by its outline, else its triangles' own hull in up to four storeys
function shape(z) {
  const [x0, x1, z0, z1, y0, y1] = z.B; if (z.corners.size <= 8) { let own = 0; for (const c of z.corners) { const p = c.split(",").map((v) => v / 50); if (p[0] > x0 + .03 && p[0] < x1 - .03 || p[2] > z0 + .03 && p[2] < z1 - .03 || p[1] > y0 + .03 && p[1] < y1 - .03) own++; } if (!own) return [[z.col, x0, x1, z0, z1, y0, y1]]; }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, P = [...z.corners].map((c) => c.split(",").map((v) => v / 50)), round = z.corners.size >= 10 && Math.abs((x1 - x0) - (z1 - z0)) < .12 * (x1 - x0) + .05 && P.every((p) => Math.hypot(p[0] - cx, p[2] - cz) < (x1 - x0) * .53 + .05);
  // the levels it has corners at: how wide it is there
  const L = new Map(); for (const p of P) { const k = Math.round(p[1] * 10); let l = L.get(k); if (!l) L.set(k, l = [p[1], 1e9, -1e9, 1e9, -1e9, 0]); l[1] = Math.min(l[1], p[0]); l[2] = Math.max(l[2], p[0]); l[3] = Math.min(l[3], p[2]); l[4] = Math.max(l[4], p[2]); l[5] = Math.max(l[5], Math.hypot(p[0] - cx, p[2] - cz)); }
  let S = [...L.values()].sort((a, b) => a[0] - b[0]); if (S.length < 2) return [];
  /* A LEANING BEAM (the diagonals of a braced tower, a strut, a stair's string) has no two corners at one height but those across it: none
     of its levels has any width. It is cut level at three and seven tenths, and the two cuts are drawn out to its ends. */
  const thin = (l) => (l[2] - l[1]) * (l[4] - l[3]) < .02; if (S.every(thin)) {
    const cut = (t) => { const y = y0 + (y1 - y0) * t, R = [1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < z.T.length; i += 9) for (let j = 0; j < 3; j++) { const p = i + j * 3, q = i + (j + 1) % 3 * 3, u = z.T[p + 1], w = z.T[q + 1]; if ((u - y) * (w - y) > 0 || u === w) continue; const k = (y - u) / (w - u), x = z.T[p] + (z.T[q] - z.T[p]) * k, v = z.T[p + 2] + (z.T[q + 2] - z.T[p + 2]) * k; R[0] = Math.min(R[0], x); R[1] = Math.max(R[1], x); R[2] = Math.min(R[2], v); R[3] = Math.max(R[3], v); } return R; };
    const A = cut(.3), B = cut(.7), even = Math.abs(A[1] - A[0] - B[1] + B[0]) < .1 && Math.abs(A[3] - A[2] - B[3] + B[2]) < .1, at = (t) => A.map((v, i) => v + (B[i] - v) * (t - .3) / .4), lo = at(0), hi = at(1); if (even && A[0] < 1e8 && B[0] < 1e8 && A[1] - A[0] > .05 && A[3] - A[2] > .05) { const q = [z.col, ...lo, y0, y1, ...hi]; q.beam = Math.hypot(x1 - x0, y1 - y0, z1 - z0) > 9; return [q]; }
  }
  // (levels that lie on the line between their neighbours go)
  for (let go = true; go && S.length > 2;) { go = false; let best = -1, e = .12; for (let i = 1; i < S.length - 1; i++) { const a = S[i - 1], c = S[i + 1], t = (S[i][0] - a[0]) / (c[0] - a[0]); let d = 0; for (let j = 1; j < 6; j++) d = Math.max(d, Math.abs(a[j] + (c[j] - a[j]) * t - S[i][j])); if (d < e || S.length > 7) { if (d < e || best < 0) { e = Math.max(d, e === .12 ? 0 : 0) || d; best = i; } } } if (best > 0) { S.splice(best, 1); go = true; } }
  const out = []; for (let i = 1; i < S.length; i++) { const a = S[i - 1], c = S[i]; out.push(round ? [z.col, cx, cz, a[5], a[0], c[5], c[0], 8] : [z.col, a[1], a[2], a[3], a[4], a[0], c[0], c[1], c[2], c[3], c[4]]); } return out;
}
/* A COURSE THAT RUNS ROUND THE ROOF IS NOT A LID ON IT. A cornice or a coping is one piece, hollow, and its hull is a plate as big as the
   house: from the sides nobody could tell, and from a plane every roof was a white board where the real one is sunk behind its parapet.
   Such a piece (nothing of it over the middle of the house, seen from above) is four bars, as wide as it has stone to show upward. */
function hollow(z) {
  const [x0, x1, z0, z1] = z.B, T = z.T, at = [[.5, .5], [.3, .3], [.7, .3], [.3, .7], [.7, .7]].map(([u, v]) => [x0 + (x1 - x0) * u, z0 + (z1 - z0) * v]); let up = 0;
  for (let i = 0; i < T.length; i += 9) {
    const a = (T[i + 3] - T[i]) * (T[i + 8] - T[i + 2]) - (T[i + 6] - T[i]) * (T[i + 5] - T[i + 2]); if (Math.abs(a) < 1e-6) continue; if (a < 0) up -= a / 2;
    for (const [x, y] of at) { const s = (j, k) => ((T[i + k * 3] - T[i + j * 3]) * (y - T[i + j * 3 + 2]) - (x - T[i + j * 3]) * (T[i + k * 3 + 2] - T[i + j * 3 + 2])) * Math.sign(a); if (s(0, 1) >= 0 && s(1, 2) >= 0 && s(2, 0) >= 0) return 0; }
  }
  const p = (x1 - x0) + (z1 - z0); return Math.max(.12, Math.min(1.6, up / (2 * p) || .3));
}
function bars(s, t) { const [c, a, b, d, e, y0, y1] = s; return [[c, a, b, d, d + t, y0, y1], [c, a, b, e - t, e, y0, y1], [c, a, a + t, d + t, e - t, y0, y1], [c, b - t, b, d + t, e - t, y0, y1]].map((q) => { q.bar = true; return q; }); }
/* THE END OF A GABLE IS WALL, NOT ROOF: a solid that rises to a ridge gets the colour that shows most in its two ends (a white pediment under
   a slate roof was slate too). Null: it has no ridge. */
function gableEnd(s, Z) {
  const [, x0, x1, z0, z1, y0, y1, X0, X1, Z0, Z1] = s, wx = x1 - x0, wz = z1 - z0, h = y1 - y0; if (h < .8) return null;
  const a = X1 - X0 < wx * .2 && Z1 - Z0 > wz * .8 ? 2 : Z1 - Z0 < wz * .2 && X1 - X0 > wx * .8 ? 0 : -1; if (a < 0) return null;
  const lo = a ? z0 : x0, hi = a ? z1 : x1, o = a ? 0 : 2, c = a ? (x0 + x1) / 2 : (z0 + z1) / 2, half = (a ? wx : wz) / 2, sum = new Map();
  for (const z of Z) for (let i = 0; i < z.T.length; i += 9) {
    const T = z.T, m = (j) => (T[i + j] + T[i + 3 + j] + T[i + 6 + j]) / 3, at = m(a), y = m(1); if (Math.min(at - lo, hi - at) > 1.4 || y < y0 + h * .08 || Math.abs(m(o) - c) > half * (1 - (y - y0) / h) * .92) continue;
    const e = [0, 1, 2].map((j) => T[i + 3 + j] - T[i + j]), f = [0, 1, 2].map((j) => T[i + 6 + j] - T[i + j]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n); if (Math.abs(n[a]) < l * .9 || (n[a] > 0) !== (hi - at < at - lo)) continue;
    sum.set(z.col, (sum.get(z.col) || 0) + l / 2);
  }
  let best = null, m = half * h * .3; sum.forEach((v, k) => { if (v > m) { m = v; best = k; } }); return best;
}
export function over(THREE, b, stacks, { top = null, least = .9, skip = null, most = 24 + Math.round(b.h / 2) } = {}) {
  // (a parapet all the way round, or none: the one that puts nothing on the roof that is not there)
  if (top == null) { const o = (t) => over(THREE, b, stacks, { top: t, least, skip, most }), P = b.parapetH || 0, A = o(b.h + P); if (A.more < 1 || !P) return A; const B = o(b.h + .1); return B.more + B.lack < A.more + A.lack ? B : A; }
  const Z = pieces(THREE, b, skip), key = (B) => B.map((v) => Math.round(v * 20)).join(), courses = new Set(), C = [], paint = new Map(Z.map((z) => [key(z.B), z.col]));
  const within = (B, e) => B[0] > -b.w / 2 - e && B[1] < b.w / 2 + e && B[2] > -b.d / 2 - e && B[3] < b.d / 2 + e && B[5] < top + .1;
  // (a pierced sheet on a wall, all frames and grilles: its hull is a board nailed over the windows)
  const sheet = (z) => { const B = z.B, a = B[1] - B[0] < B[3] - B[2] ? 0 : 2, w = a ? B[1] - B[0] : B[3] - B[2], h = B[5] - B[4]; if (z.corners.size <= 8 || w * h < 3 || !within(B, .7) || (a ? B[3] - B[2] : B[1] - B[0]) > 1) return false;
    let A = 0; for (let i = 0; i < z.T.length; i += 9) { const T = z.T, e = 2 - a; A += Math.abs((T[i + 3 + e] - T[i + e]) * (T[i + 7] - T[i + 1]) - (T[i + 6 + e] - T[i + e]) * (T[i + 4] - T[i + 1])) / 2; } return A / 2 < w * h * .7; };
  for (const { S, base, step, top: t } of stacks || []) {
    const at = (y) => { const L = S.filter((q) => q[4] < y && q[5] > y && q[5] - q[4] < step * 1.3); return L.length ? [Math.min(...L.map((q) => q[0])), Math.max(...L.map((q) => q[1])), Math.min(...L.map((q) => q[2])), Math.max(...L.map((q) => q[3])), L[0][6]] : null; }, lo = at(base + step * .5), hi = at(t - step * .5); if (!lo || !hi) continue;
    // (of the colour they have, not the one that was asked for: a kit's boxes are darkened on their way to the wall, and every tiled roof stood
    // pale grey from afar and slate from near)
    // (and each course throws a line of shade on the next: seven tenths of it, measured in the picture)
    let n = 0; const mix = [0, 0, 0]; for (const q of S) { const k = key(q.slice(0, 6)), c = paint.get(k); courses.add(k); if (c == null || q[6] !== lo[4]) continue; n++; for (let i = 0; i < 3; i++) mix[i] += c >> 16 - i * 8 & 255; }
    const own = n ? mix.reduce((a, v) => a * 256 + Math.round(v / n * .72), 0) : lo[4]; if (!n && process.env.LOUD) console.log("courses without their colour at " + Math.round(b.ox) + "," + Math.round(b.oz));
    // (a storey's siding is laid in courses too, and as one plate it covered the windows it goes round)
    if (within([Math.min(lo[0], hi[0]), Math.max(lo[1], hi[1]), Math.min(lo[2], hi[2]), Math.max(lo[3], hi[3]), base, t], .15)) continue;
    C.push([own, lo[0], lo[1], lo[2], lo[3], base, t, hi[0], hi[1], hi[2], hi[3]]);
  }
  // (a house of city/facades/house_parts.js says what its roofs are)
  const own = new Set(), CB = globalThis.CBZ, said = CB && CB.HOUSE_PARTS && CB.HOUSE_PARTS.palAt(b.ox, b.oz); for (const r of said && said.roofs || []) { const s = [grade(said, r[0]), ...r.slice(1)]; C.push(s); own.add(s); }
  let r = Math.hypot(b.w, b.d) / 2, h = top; for (const z of Z) { r = Math.max(r, ...z.B.slice(0, 4).map(Math.abs)); h = Math.max(h, z.B[5]); }
  const E = new Look(r * 1.45 + 1, h + 2), body = solid([0, -b.w / 2, b.w / 2, -b.d / 2, b.d / 2, 0, top]), real = E.blank(), far = E.blank();
  // (its glass hangs in the pools of its street, not on it: the body is filled)
  E.draw(solid([0, -b.w / 2 + .1, b.w / 2 - .1, -b.d / 2 + .1, b.d / 2 - .1, 0, b.h - .05]), real); for (const z of Z) E.draw(z.T, real); E.draw(body, far);
  for (const z of Z) { const B = z.B, s = [B[1] - B[0], B[3] - B[2], B[5] - B[4]].sort((a, c) => a - c); if (s[1] < .3 || s[2] < .6 || courses.has(key(B))) continue; if (within(B, .15) || sheet(z)) continue; const S = shape(z).filter((q) => q.length === 8 || q.length > 7 && Math.max(...[7, 8, 9, 10].map((i) => Math.abs(q[i] - q[i - 6]))) > .1 || !within(q.slice(1, 7), .15)), wide = B[1] - B[0] > b.w * .6 && B[3] - B[2] > b.d * .6, t = wide && B[5] > b.h - .1 ? hollow(z) : 0;
    // (and what ends level with the roof lies under it, not in it)
    if (!t && wide) for (const q of S) if (Math.abs(q[6] - b.h) < .1 && q.length !== 8) q[6] = Math.max(q[5] + .02, b.h - .1);
    C.push(...(t ? S.flatMap((q) => bars(q, t)) : S)); }
  const size = (s) => { const T = solid(s); let m = 0; for (let i = 0; i < T.length; i += 9) m = Math.max(m, Math.hypot(T[i] - T[i + 6], T[i + 1] - T[i + 7], T[i + 2] - T[i + 8])); return m; }, L = [];
  const Q = C.map((s) => [size(s), solid(s), s]).sort((a, c) => own.has(c[2]) - own.has(a[2]) || c[0] - a[0]);      // (own: roofs the house says are its own, first)
  for (const lim of [least * 3, least]) for (const c of Q) { if (c.in || c.out || L.length >= most) continue; const n = E.draw(c[1], far, true); if (Math.max(...n) < lim && !c[2].beam) continue;      // (a great brace lies on the wall and changes no outline; the tower is known by it)
    if (!own.has(c[2]) && (c[2].length > 7 || !c[2].beam) && c.out == null) { const M = E.blank(); E.draw(c[1], M); if (E.miss(M, real) > 1) { c.out = true; continue; } }      // (a hull round something hollow)
    c.in = true; E.draw(c[1], far); L.push(c[2]); }
  for (const s of L) if (s.length === 11) { const e = gableEnd(s, Z); if (e != null && e !== s[0]) s.push(e); }
  return { list: L.map((s) => s.map((v, i) => i === 0 || i === 11 || s.length === 8 && i === 7 ? v : Math.round(v * 20) / 20)), lack: E.miss(real, far), more: E.miss(far, real), paint: said ? paintOf(said, top) : null, par: Math.round((top - b.h) * 20) / 20 };
}
/* the paint of a house of city/facades/: [its garage's walls, its garage's roof (-1: flat), wall colour, up to this height, the next above it, ...] */
const grade = (p, h) => p.own || !globalThis.CBZ.cityGradeHex ? h : globalThis.CBZ.cityGradeHex(h);      // (an estate's paint goes to the lights as it is)
function paintOf(p, top) {
  const L = []; for (const [c, y0, y1] of (p.bands || []).slice().sort((a, b) => a[1] - b[1])) { if (y1 - y0 < .6 || y1 < 0) continue; const l = L[L.length - 1]; if (l && l[0] === c) l[1] = y1; else L.push([c, y1]); }
  if (!L.length) { if (p.body == null) return null; L.push([p.body, top]); } L[L.length - 1][1] = top;
  return [grade(p, p.body != null ? p.body : L[0][0]), p.flat || p.roof == null ? -1 : grade(p, p.roof), ...L.flatMap(([c, y]) => [grade(p, c), Math.round(y * 20) / 20])];
}
// a line of the table: how wide, deep and high it is (city/metro.js uses it for that building and no other), its parapet, its solids, its panes
// (city/facade_openings.js FO.panes), its paint; 0 where it has none of one, and left off at the end
export const row = (THREE, b, stacks, panes) => { const o = over(THREE, b, stacks), t = (v) => Math.round(v * 20) / 20; return { o, row: [t(b.w), t(b.d), t(b.h), o.par, o.list, ...(o.paint ? [panes || 0, o.paint] : panes ? [panes] : [])] }; };
/* THE REST OF AN OUTLINE: G (about the origin) has pieces; what of them the triangles in `have` do not cover, seen from outside, the biggest
   first: [{ p: 9 numbers, c: colour }]. A piece of few triangles as it is, else its hull. near(x, z): where it matters. */
export function rest(THREE, G, have, near, { least = 1.6, skip = null, ox = 0, oz = 0 } = {}) {
  const at = (T) => { const o = []; for (let i = 0; i < T.length; i += 9) if (near((T[i] + T[i + 3] + T[i + 6]) / 3, (T[i + 2] + T[i + 5] + T[i + 8]) / 3) && Math.max(T[i + 1], T[i + 4], T[i + 7]) > .8) for (let j = 0; j < 9; j++) o.push(T[i + j]); return o; };      // (the ground is no outline)
  const Z = pieces(THREE, { group: G, ox, oz }, skip).filter((z) => (z.t = at(z.T)).length); for (const z of Z) { z.in = true; for (let i = 0; i < z.T.length && z.in; i += 9) if (!near((z.T[i] + z.T[i + 3] + z.T[i + 6]) / 3, (z.T[i + 2] + z.T[i + 5] + z.T[i + 8]) / 3)) z.in = false; } let r = 1, h = 1; for (const z of Z) { r = Math.max(r, ...z.B.slice(0, 4).map(Math.abs)); h = Math.max(h, z.B[5]); }
  const E = new Look(r * 1.45 + 2, h + 4), real = E.blank(), far = E.blank(), out = []; for (const z of Z) E.draw(z.t, real); E.draw(at(have), far); const first = E.miss(real, far);
  const Q = []; for (const z of Z) { const s = [z.B[1] - z.B[0], z.B[3] - z.B[2], z.B[5] - z.B[4]].sort((a, c) => a - c); if (!z.in || s[1] < .22 || s[2] < .8) continue; for (const T of z.T.length <= 40 * 9 ? [z.T] : shape(z).map(solid)) Q.push([Math.hypot(s[1], s[2]), T, z.col, z.T.length > 360 ? z : null]); }
  Q.sort((a, c) => c[0] - a[0]);
  for (const lim of [least * 4, least]) for (const q of Q) { if (q.in || q.out || q[3] && q[3].whole || Math.max(...E.draw(q[1], far, true)) < lim) continue; if (q[3]) { const M = E.blank(); E.draw(q[1], M); if (E.miss(M, real) > 1) { q.out = true; if (q[3].T.length <= 500 * 9 && !q[3].whole) { q[3].whole = true; q[1] = q[3].T; q.out = false; } else continue; } } q.in = true; E.draw(q[1], far); for (let i = 0; i < q[1].length; i += 9) out.push({ p: q[1].slice(i, i + 9), c: q[2] }); }
  const left = process.env.LEFT ? Z.map((z) => [Math.max(...E.draw(z.t, far, true)), z.B.map((v) => +v.toFixed(1)).join(), z.T.length / 9, z.t.length / 9]).sort((a, c) => c[0] - a[0]).slice(0, 4).map((q) => q.join(" ")).join(" | ") : "";
  return { T: out, left, first, lack: E.miss(real, far), more: E.miss(far, real) };
}

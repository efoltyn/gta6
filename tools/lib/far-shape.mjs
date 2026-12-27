/* tools/lib/far-shape.mjs: what is left of a thing at three hundred metres and more. Used by the tools that write Frontier's far
   forms (tools/frontier-far-motel.mjs, tools/frontier-far-things.mjs), in Node, without a page.

     canvas()                     a canvas that only knows its average colour (what a texture is from there)
     triangles(THREE, root, o)    every triangle of root by the piece it belongs to, small pieces with their corners drawn
                                  together, what o.big(sizes, box) says no to left out.  -> [{ p: 9 numbers, s: the piece's three
                                  sizes, small first, c: colour, g: what it glows with }]
     seen(T, o)                   those of them an eye outside sees */
// a canvas that only knows its average colour (what a texture is from three hundred metres)
const hex = (s) => { let m = /^#([0-9a-f]{3,6})$/i.exec(s); if (m) { let h = m[1]; if (h.length === 3) h = [...h].map((c) => c + c).join(""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1); } m = /rgba?\(([^)]+)\)/.exec(s); if (m) { const q = m[1].split(",").map(Number); return [q[0], q[1], q[2], q[3] ?? 1]; } return null; };
export const canvas = () => { const c = { width: 64, height: 64, style: {}, avg: null, all: 0, addEventListener() {}, toDataURL: () => "" };
  const ctx = { fillRect(x, y, w, h) { const q = hex(String(ctx.fillStyle)); if (!q) return; const s = Math.abs(w * h); c.all = Math.max(c.all, s); const k = Math.min(1, s / c.all) * q[3];      /* (the first is the whole of it, at whatever scale it is painted) */
    c.avg = c.avg ? c.avg.map((v, i) => v + (q[i] - v) * k) : q.slice(0, 3); }, measureText: () => ({ width: 10 }) };
  const im = (a, b, w, h) => ({ data: new Uint8ClampedArray(4 * (w || a) * (h || b)), width: w || a, height: h || b });
  c.getContext = () => new Proxy(ctx, { get: (t, k) => k in t ? t[k] : k === "getImageData" || k === "createImageData" ? im : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {} }); return c; };

const BIG = (s) => s[1] >= .6 && s[2] >= .9 || s[2] > 3 && s[1] > .11;
export function triangles(THREE, root, { skip = () => false, big = BIG, tint = null, fine = .4, small: small0 = 1.7 } = {}) {
  const T = [], V = [0, 1, 2].map(() => new THREE.Vector3()), col = new THREE.Color();
  root.traverse((o) => {
    if (!o.isMesh) return; for (let p = o; p; p = p.parent) if (skip(p)) return;
    const g = o.geometry, p = g.attributes.position, ix = g.index, m = Array.isArray(o.material) ? o.material[0] : o.material, n = ix ? ix.count : p.count;
    col.copy(m.color || col.set(0xffffff)); const a = m.map && m.map.image && m.map.image.avg; if (a) { const q = new THREE.Color().setRGB(a[0] / 255, a[1] / 255, a[2] / 255, THREE.SRGBColorSpace); col.multiply(q); }
    if (m.transparent && !a) col.set(0x10171c);
    // (what shines at night: city/motel.js turns its signs up with the street lamps)
    const glow = m.emissive && m.emissiveIntensity > 0 && m.emissive.getHex() ? (m.emissiveMap ? col.clone().multiply(m.emissive) : m.emissive).getHex() : 0;
    // (a pool: each of its instances by itself)
    const worlds = o.isInstancedMesh ? Array.from({ length: o.count }, (_, k) => { const M = new THREE.Matrix4(); o.getMatrixAt(k, M); return M.premultiply(o.matrixWorld); }) : [o.matrixWorld];
    worlds.forEach((W, no) => {
    const own = new Map(), find = (i) => { let r = i; while (own.get(r) !== r) r = own.get(r); return r; }, key = (v) => Math.round(v.x * 50) + "," + Math.round(v.y * 50) + "," + Math.round(v.z * 50), mine = [];
    for (let i = 0; i < n; i += 3) {
      const P = V.map((v, k) => v.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(W)), k = P.map(key); for (const q of k) if (!own.has(q)) own.set(q, q);
      own.set(find(k[0]), find(k[1])); own.set(find(k[1]), find(k[2])); mine.push({ p: P.flatMap((v) => [v.x, v.y, v.z]), k: k[0], c: tint ? tint(o, m, col, ix, i, no) : col.getHex(), g: glow });
    }
    const box = new Map(); for (const t of mine) { t.k = find(t.k); let b = box.get(t.k); if (!b) box.set(t.k, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); for (let i = 0; i < 9; i++) { const j = i % 3; b[j] = Math.min(b[j], t.p[i]); b[j + 3] = Math.max(b[j + 3], t.p[i]); } }
    for (const t of mine) { const b = box.get(t.k), s = [b[3] - b[0], b[4] - b[1], b[5] - b[2]].sort((x, y) => x - y); t.s = s; }
    // a bush, a letter of the sign: its corners within forty centimetres are one (a pixel is that much, where this is first seen)
    const at = new Map(), near = (t, i) => { const cell = t.s[0] < .2 ? fine * .55 : fine, q = t.k + "|" + [0, 1, 2].map((j) => Math.round(t.p[i + j] / cell)).join(); let c = at.get(q); if (!c) at.set(q, c = [0, 0, 0, 0]); return c; };
    const small = mine.filter((t) => t.s[2] < small0); for (const t of small) for (let i = 0; i < 9; i += 3) { const c = near(t, i); for (let j = 0; j < 3; j++) c[j] += t.p[i + j]; c[3]++; }
    for (const t of small) { const q = [0, 3, 6].map((i) => near(t, i)); t.gone = q[0] === q[1] || q[1] === q[2] || q[0] === q[2]; if (!t.gone) t.p = q.flatMap((c) => [c[0] / c[3], c[1] / c[3], c[2] / c[3]]); }
    for (const t of mine) if (!t.gone && big(t.s, box.get(t.k))) T.push(t);
    });
  });
  return T;
}

// (span: how wide a picture has to be to hold it; up: from how high it is looked at, radians; least: of how many of its points;
//  most: no more triangles than this, the least seen go first)
export function seen(T, { span = 44, up = [.04, .3, .7], least = 24, most = 0 } = {}) {
  // what an eye outside sees
  const seen = new Float64Array(T.length), N = 420, S = span / N;
  for (let a = 0; a < 24; a++) for (const e of up) {
    const an = a / 24 * Math.PI * 2 + .07, d = [Math.cos(an) * Math.cos(e), Math.sin(e), Math.sin(an) * Math.cos(e)], r = [-Math.sin(an), 0, Math.cos(an)], u = [-Math.cos(an) * Math.sin(e), Math.cos(e), -Math.sin(an) * Math.sin(e)], D = new Float32Array(N * N).fill(-1e9), I = new Int32Array(N * N).fill(-1);
    T.forEach((t, i) => {
      const q = [0, 3, 6].map((k) => { const v = t.p.slice(k, k + 3), f = (w) => v[0] * w[0] + v[1] * w[1] + v[2] * w[2]; return [f(r) / S + N / 2, f(u) / S + N / 2, f(d)]; }), [A, B, G] = q, ar = (B[0] - A[0]) * (G[1] - A[1]) - (G[0] - A[0]) * (B[1] - A[1]); if (Math.abs(ar) < 1e-6) return;
      const x0 = Math.max(0, Math.ceil(Math.min(A[0], B[0], G[0]))), x1 = Math.min(N - 1, Math.floor(Math.max(A[0], B[0], G[0]))), y0 = Math.max(0, Math.ceil(Math.min(A[1], B[1], G[1]))), y1 = Math.min(N - 1, Math.floor(Math.max(A[1], B[1], G[1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const w = ((B[0] - x) * (G[1] - y) - (G[0] - x) * (B[1] - y)) / ar, v = ((G[0] - x) * (A[1] - y) - (A[0] - x) * (G[1] - y)) / ar, k = 1 - w - v; if (w < 0 || v < 0 || k < 0) continue; const z = w * A[2] + v * B[2] + k * G[2]; if (z > D[y * N + x]) { D[y * N + x] = z; I[y * N + x] = i; } }
    });
    for (const i of I) if (i >= 0) seen[i]++;
  }
  function edges(t) { const v = [0, 3, 6].map((k) => t.p.slice(k, k + 3)), u = [0, 1, 2].map((j) => v[1][j] - v[0][j]), w = [0, 1, 2].map((j) => v[2][j] - v[0][j]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, m = n.map((x) => Math.round(x / l * 20)).join(), q = v.map((p) => p.map((x) => Math.round(x * 50)).join()); return [[0, 1], [1, 2], [0, 2]].map(([a, b]) => t.c + "|" + m + "|" + [q[a], q[b]].sort().join("|")); }
  const area = (t) => { const u = [0, 1, 2].map((j) => t.p[j + 3] - t.p[j]), w = [0, 1, 2].map((j) => t.p[j + 6] - t.p[j]); return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; };
  // (half a panel is none: what shares an edge and a plane with a piece that is seen, stays)
  const pick = (least) => {
    const pairs = new Set(); T.forEach((t, i) => { if (seen[i] >= least) for (const k of edges(t)) pairs.add(k); });
    return T.filter((t, i) => seen[i] >= least || seen[i] >= Math.max(4, least / 6) && t.s[2] < 1.7 && t.s[0] < .2 || area(t) > .12 && edges(t).some((k) => pairs.has(k)));
  };
  let keep = pick(least); while (most && keep.length > most && least < 5e4) keep = pick(least *= 1.5);
  return keep;
}

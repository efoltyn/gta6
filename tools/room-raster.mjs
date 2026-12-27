// A small software picture of what tools/room-dry-run.mjs built: every triangle in the scene, its vertex colour (which holds the
// baked light of a fitted room), its texture where the texture is made of rectangles, a z buffer, a PNG. No browser.
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

/* a 2D context that really paints flat rectangles (tiles, boards, panels, menus) and forgets everything else */
const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] };
function parse(s) {
  if (s && s.stops) { const n = s.stops.length || 1, a = [0, 0, 0, 0]; for (const c of s.stops) for (let i = 0; i < 4; i++) a[i] += c[i] / n; return a; }
  s = String(s).trim(); if (NAMED[s]) return NAMED[s];
  if (s[0] === "#") { const h = s.slice(1); if (h.length < 6) return [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16)).concat(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(h.length > 6 ? parseInt(h.slice(6, 8), 16) / 255 : 1); }
  const m = s.match(/[\d.]+/g); return m && m.length > 2 && s.startsWith("rgb") ? [+m[0], +m[1], +m[2], m[3] == null ? 1 : +m[3]] : [128, 128, 128, 1];
}
export function context2d(cv) {
  const st = { fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, lineWidth: 1, font: "10px x", t: [1, 0, 0, 1, 0, 0] }, stack = [], cache = new Map();
  const buf = () => { if (!cv._px || cv._px.length !== cv.width * cv.height * 3) { cv._px = new Uint8ClampedArray(cv.width * cv.height * 3).fill(255); cv._a = new Uint8Array(cv.width * cv.height); } return cv._px; };
  const rect = (x, y, w, h, style) => {
    let c = typeof style === "string" ? cache.get(style) : null; if (!c) { c = parse(style); if (typeof style === "string") cache.set(style, c); }
    const a = c[3] * st.globalAlpha, t = st.t, px = buf(), W = cv.width, H = cv.height; if (a <= 0) return;
    const xs = [x * t[0] + y * t[2] + t[4], (x + w) * t[0] + (y + h) * t[2] + t[4]], ys = [x * t[1] + y * t[3] + t[5], (x + w) * t[1] + (y + h) * t[3] + t[5]];
    const x0 = Math.max(0, Math.round(Math.min(...xs))), x1 = Math.min(W, Math.max(x0 + (Math.abs(w) > 0.4 ? 1 : 0), Math.round(Math.max(...xs)))), y0 = Math.max(0, Math.round(Math.min(...ys))), y1 = Math.min(H, Math.max(y0 + (Math.abs(h) > 0.4 ? 1 : 0), Math.round(Math.max(...ys))));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = (j * W + i) * 3; px[k] += (c[0] - px[k]) * a; px[k + 1] += (c[1] - px[k + 1]) * a; px[k + 2] += (c[2] - px[k + 2]) * a; if (a > 0.3) cv._a[j * W + i] = 1; }
  };
  let path = null; const F = {
    fillRect: (x, y, w, h) => rect(x, y, w, h, st.fillStyle), clearRect: () => { buf(); cv._a.fill(0); },
    strokeRect: (x, y, w, h) => { const l = st.lineWidth; rect(x, y, w, l, st.strokeStyle); rect(x, y + h - l, w, l, st.strokeStyle); rect(x, y, l, h, st.strokeStyle); rect(x + w - l, y, l, h, st.strokeStyle); },
    beginPath: () => { path = null; }, rect: (x, y, w, h) => { path = [x, y, w, h]; }, roundRect: (x, y, w, h) => { path = [x, y, w, h]; }, arc: (x, y, r) => { path = [x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6]; },
    ellipse: (x, y, r, q) => { path = [x - r * 0.8, y - q * 0.8, r * 1.6, q * 1.6]; }, fill: () => { if (path) rect(path[0], path[1], path[2], path[3], st.fillStyle); },
    fillText: (s, x, y) => { const px = parseFloat((st.font.match(/([\d.]+)px/) || [0, 10])[1]), w = String(s).length * px * 0.52, x0 = st.textAlign === "center" ? x - w / 2 : st.textAlign === "right" || st.textAlign === "end" ? x - w : x, a = st.globalAlpha; st.globalAlpha = a * 0.55; rect(x0, st.textBaseline === "middle" ? y - px * 0.3 : y - px * 0.6, w, px * 0.6, st.fillStyle); st.globalAlpha = a; },
    measureText: (s) => { const px = parseFloat((st.font.match(/([\d.]+)px/) || [0, 10])[1]); return { width: String(s).length * px * 0.52, actualBoundingBoxAscent: px * 0.7, actualBoundingBoxDescent: px * 0.2 }; },
    getImageData: (x, y, w, h) => { const px = buf(), d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { d[i * 4] = px[i * 3]; d[i * 4 + 1] = px[i * 3 + 1]; d[i * 4 + 2] = px[i * 3 + 2]; d[i * 4 + 3] = 255; } return { width: w, height: h, data: d }; },
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (d, x0, y0) => { const px = buf(), W = cv.width; for (let j = 0; j < d.height; j++) for (let i = 0; i < d.width; i++) { const k = ((j + y0) * W + i + x0) * 3, q = (j * d.width + i) * 4; if (d.data[q + 3] > 8) { px[k] = d.data[q]; px[k + 1] = d.data[q + 1]; px[k + 2] = d.data[q + 2]; } } cv._a.fill(1); },
    save: () => stack.push(Object.assign({}, st, { t: st.t.slice() })), restore: () => { if (stack.length) Object.assign(st, stack.pop()); }, translate: (x, y) => { const t = st.t; t[4] += x * t[0] + y * t[2]; t[5] += x * t[1] + y * t[3]; },
    scale: (x, y) => { const t = st.t; t[0] *= x; t[1] *= x; t[2] *= y; t[3] *= y; }, rotate: (a) => { const t = st.t, c = Math.cos(a), s = Math.sin(a); st.t = [t[0] * c + t[2] * s, t[1] * c + t[3] * s, t[2] * c - t[0] * s, t[3] * c - t[1] * s, t[4], t[5]]; },
    setTransform: (...m) => { st.t = m.length === 6 ? m : [1, 0, 0, 1, 0, 0]; }, resetTransform: () => { st.t = [1, 0, 0, 1, 0, 0]; },
  };
  for (const g of ["createLinearGradient", "createRadialGradient", "createConicGradient"]) F[g] = () => { const o = { stops: [], addColorStop(p, c) { o.stops.push(parse(c)); } }; return o; };
  return new Proxy(st, { get: (o, k) => (k === "canvas" ? cv : F[k] || (k in o ? o[k] : () => {})), set: (o, k, v) => { o[k] = v; return true; } });
}

const LIN = Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2)), enc = (v) => 255 * Math.pow(Math.max(0, v), 1 / 2.2);          // textures and lights are linear, the screen is not
/* draw the scene from eye to at, write a PNG */
export function shoot(THREE, scene, eye, at, file, W = 960, H = 600, fov = 62) {
  const cam = new THREE.PerspectiveCamera(fov, W / H, 0.05, 200); cam.position.set(...eye); cam.lookAt(new THREE.Vector3(...at)); cam.updateMatrixWorld(true); scene.updateMatrixWorld(true);
  const VP = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), z = new Float32Array(W * H).fill(Infinity), px = new Uint8ClampedArray(W * H * 3), M = new THREE.Matrix4(), MI = new THREE.Matrix4(), c0 = new THREE.Color();
  for (let i = 0; i < W * H; i++) { px[i * 3] = 150; px[i * 3 + 1] = 176; px[i * 3 + 2] = 198; }
  const glass = [];
  const tri = (P, g, mt, tint, fit, blend) => {
    for (const v of P) if (v[3] < 0.05) { const c = clipNear(P); for (const t of c) tri(t, g, mt, tint, fit, blend); return; }
    const S = P.map((v) => [(v[0] / v[3] * 0.5 + 0.5) * W, (0.5 - v[1] / v[3] * 0.5) * H, 1 / v[3]]), [A, B, C] = S;
    const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (!area) return; const front = area < 0; if (mt.side === 0 && !front) return; if (mt.side === 1 && front) return;
    const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1]))); if (x1 < x0 || y1 < y0) return;
    const img = mt.map && mt.map.image && mt.map.image._px ? mt.map.image : null, rep = mt.map && mt.map.repeat, bias = fit ? 1.0006 : 1, al = mt.alphaMap && mt.alphaMap.image && mt.alphaMap.image.data ? mt.alphaMap.image : null, ch = al ? Math.round(al.data.length / al.width / al.height) : 0, gi = ch > 1 ? 1 : 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const w1 = ((x + 0.5 - A[0]) * (C[1] - A[1]) - (y + 0.5 - A[1]) * (C[0] - A[0])) / area, w2 = ((B[0] - A[0]) * (y + 0.5 - A[1]) - (B[1] - A[1]) * (x + 0.5 - A[0])) / area, w0 = 1 - w1 - w2; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const iw = w0 * A[2] + w1 * B[2] + w2 * C[2], d = 1 / (iw * bias), k = y * W + x; if (d >= z[k]) continue;
      const at = (n) => (w0 * A[2] * P[0][n] + w1 * B[2] * P[1][n] + w2 * C[2] * P[2][n]) / iw; let r = at(4) * tint, g2 = at(5) * tint, b = at(6) * tint;
      if (img) { const iu = at(7) * (rep ? rep.x : 1), iv = at(8) * (rep ? rep.y : 1), tx = Math.min(img.width - 1, Math.floor((iu - Math.floor(iu)) * img.width)), ty = Math.min(img.height - 1, Math.floor((1 - (iv - Math.floor(iv))) * img.height)), q = ty * img.width + tx; if (mt.alphaTest > 0 && !img._a[q]) continue; r *= LIN[img._px[q * 3]]; g2 *= LIN[img._px[q * 3 + 1]]; b *= LIN[img._px[q * 3 + 2]]; }
      let a = blend || 1; if (al) { const iu = at(7), iv = at(8), Lp = (i, j) => al.data[(Math.max(0, Math.min(al.height - 1, j)) * al.width + Math.max(0, Math.min(al.width - 1, i))) * ch + gi] / 255, fx = iu * al.width - 0.5, fy = iv * al.height - 0.5, i0 = Math.floor(fx), j0 = Math.floor(fy), p = fx - i0, q = fy - j0; a = (Lp(i0, j0) * (1 - p) + Lp(i0 + 1, j0) * p) * (1 - q) + (Lp(i0, j0 + 1) * (1 - p) + Lp(i0 + 1, j0 + 1) * p) * q; } px[k * 3] = px[k * 3] * (1 - a) + enc(r) * a; px[k * 3 + 1] = px[k * 3 + 1] * (1 - a) + enc(g2) * a; px[k * 3 + 2] = px[k * 3 + 2] * (1 - a) + enc(b) * a; if (!blend) z[k] = d;
    }
  };
  const mesh = (o, blend) => {
    const g = o.geometry, pa = g.attributes.position; if (!pa) return; const mats = Array.isArray(o.material) ? o.material : [o.material], ca = g.attributes.color, ua = g.attributes.uv, ix = g.index, n = o.isInstancedMesh ? o.count : 1;
    for (let i = 0; i < n; i++) { M.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(i, MI); M.multiply(MI); } const E = new THREE.Matrix4().multiplyMatrices(VP, M).elements, R = M.elements; const ic = o.instanceColor ? [o.instanceColor.getX(i), o.instanceColor.getY(i), o.instanceColor.getZ(i)] : [1, 1, 1];
      const groups = g.groups && g.groups.length && mats.length > 1 ? g.groups : [{ start: 0, count: ix ? ix.count : pa.count, materialIndex: 0 }];
      for (const G of groups) { const mt = mats[G.materialIndex] || mats[0]; if (!mt || mt.visible === false) continue; if (blend == null && mt.transparent && (mt.alphaMap || mt.opacity < 0.95) && !(mt.alphaTest > 0)) { if (glass[glass.length - 1] !== o) glass.push(o); continue; } if (blend != null && !(mt.transparent && (mt.alphaMap || mt.opacity < 0.95))) continue; if (mt.opacity === 0) continue;
        const fit = /^fitout/.test(mt.name || ""), lit = mt.isMeshBasicMaterial; c0.copy(mt.color || new THREE.Color(1, 1, 1)); const em = mt.emissive ? [mt.emissive.r * (mt.emissiveIntensity || 0), mt.emissive.g * (mt.emissiveIntensity || 0), mt.emissive.b * (mt.emissiveIntensity || 0)] : [0, 0, 0];
        const V = (q) => { const x = pa.getX(q), y = pa.getY(q), zz = pa.getZ(q), cc = ca && mt.vertexColors ? [ca.getX(q), ca.getY(q), ca.getZ(q)] : [1, 1, 1]; return [E[0] * x + E[4] * y + E[8] * zz + E[12], E[1] * x + E[5] * y + E[9] * zz + E[13], E[2] * x + E[6] * y + E[10] * zz + E[14], E[3] * x + E[7] * y + E[11] * zz + E[15], cc[0] * c0.r * ic[0] + em[0], cc[1] * c0.g * ic[1] + em[1], cc[2] * c0.b * ic[2] + em[2], ua ? ua.getX(q) : 0, ua ? ua.getY(q) : 0, R[0] * x + R[4] * y + R[8] * zz, R[1] * x + R[5] * y + R[9] * zz, R[2] * x + R[6] * y + R[10] * zz]; };
        for (let q = G.start; q + 2 < Math.min(G.start + G.count, ix ? ix.count : pa.count); q += 3) { const a = V(ix ? ix.getX(q) : q), b = V(ix ? ix.getX(q + 1) : q + 1), c = V(ix ? ix.getX(q + 2) : q + 2); if (a[3] < 0.05 && b[3] < 0.05 && c[3] < 0.05) continue;
          const ux = b[9] - a[9], uy = b[10] - a[10], uz = b[11] - a[11], vx = c[9] - a[9], vy = c[10] - a[10], vz = c[11] - a[11], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1; const s = lit ? 1 : (fit ? 1.0 : 0.8) + 0.1 * ny / nl + 0.07 * nx / nl + 0.04 * nz / nl; tri([a, b, c], g, mt, s, fit, blend != null ? Math.max(0.12, mt.opacity) : 0); } }
    }
  };
  scene.traverseVisible((o) => { if (o.isMesh && o.geometry && o.material) mesh(o, null); }); for (const o of glass) mesh(o, 1);
  const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) Buffer.from(px.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
  const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }), crc = (b) => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, "latin1"); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; }, ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw, { level: 3 })), chunk("IEND", Buffer.alloc(0))]));
}
function clipNear(P) { const out = [], n = 0.051; for (let i = 0; i < 3; i++) { const a = P[i], b = P[(i + 1) % 3], ia = a[3] >= n, ib = b[3] >= n; if (ia) out.push(a); if (ia !== ib) { const t = (n - a[3]) / (b[3] - a[3]); out.push(a.map((v, k) => v + (b[k] - v) * t)); } } const r = []; for (let i = 1; i + 1 < out.length; i++) r.push([out[0], out[i], out[i + 1]]); return r; }

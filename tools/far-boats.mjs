// tools/far-boats.mjs: writes src/city/far_boat_shapes.js, the hulls as they are seen from afar (src/city/far_boats.js).
//
// Every boat afloat is a car's record, and a phone builds a record's body at sixty metres. Each hull of the registry
// (world/water_hulls.js, city/yachts.js) is built here in Node, no page, and made coarse: its corners drawn together on a grid of
// a sixteenth to a fortieth of its length, what falls flat left out, a mast or a rail kept as a thin box, nothing under water.
// Run after a change. Pass hull keys for a partial refresh, e.g. node tools/far-boats.mjs skiff freighter
import fs from "node:fs"; import vm from "node:vm"; import { fileURLToPath } from "node:url"; const R = fileURLToPath(new URL("../", import.meta.url));
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.addEventListener = () => {}; globalThis.location = { search: "", href: "http://x/" }; globalThis.localStorage = { getItem: () => null, setItem() {} };
const ctx = new Proxy({}, { get: (o, k) => k === "measureText" ? () => ({ width: 50 }) : k in o ? o[k] : () => ({ addColorStop() {}, data: new Uint8ClampedArray(4 * 512 * 512) }), set: (o, k, v) => (o[k] = v, true) }), cv = () => ({ width: 1, height: 1, getContext: () => ctx, style: {}, addEventListener() {} });
globalThis.document = { createElement: cv, createElementNS: cv, addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], body: cv(), head: cv() };
const load = (f) => { try { vm.runInThisContext(fs.readFileSync(R + f, "utf8"), { filename: f }); } catch (e) { console.log("(" + f + ": " + e.message.slice(0, 90) + ")"); } }; load("src/vendor/three.r187.js");
const cm = (c) => new THREE.MeshLambertMaterial({ color: c }), any = () => ({ add() {}, box() {}, put() {} });
const C = globalThis.CBZ = { CONFIG: {}, deviceClass: "desktop", cmat: cm, mat: cm, colliders: [], platforms: [], updaters: [], scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), onUpdate() {}, onAlways() {}, addLandmass() {}, game: { mode: "city" }, qScale: () => 1, cityPools: any(), flags: null };
const page = fs.readFileSync(R + "index.html", "utf8"), listed = [...new Set([...page.matchAll(/<script src="(src\/[^"?]+)/g)].map((m) => m[1]))];
load("src/config.js"); for (const f of listed) if (/src\/(core\/seed|world\/(hull_loft|cabinkit|boatparts|water_hulls|water_stability|water_spec)|city\/(machinekit|economy|yachts|piracy|ferry_hull))\.js/.test(f)) load(f);
// A partial refresh preserves the other artists’ existing silhouettes.
const path = R + "src/city/far_boat_shapes.js", requested = process.argv.slice(2), MH = C.marineHulls;
if (requested.length) load("src/city/far_boat_shapes.js");
const out = requested.length ? C.farBoatShapes : {};
for (const key of requested.length ? requested : MH.keys()) {
  if (!MH.get(key)) throw new Error("Unknown hull " + key);
  let g; try { g = MH.build(key); } catch (e) { console.log(key + ": " + e.stack.split("\n").slice(0, 2).join(" ")); continue; } if (!g) continue;
  const loa = MH.get(key).spec.loa, cell = loa * (key === "freighter" ? .034 : loa < 9 ? 0.06 : loa < 30 ? 0.042 : 0.026), cut = -0.3, T = []; g.updateMatrixWorld(true);
  const A = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], M = new THREE.Matrix4(), I = new THREE.Matrix4();
  g.traverse((o) => {
    if (!o.isMesh || !o.geometry) return; for (let p = o; p; p = p.parent) if (p.visible === false) return;
    const G = o.geometry, P = G.attributes.position, ix = G.index, n = ix ? ix.count : P.count, K = G.attributes.color, groups = Array.isArray(o.material) && G.groups.length ? G.groups : [{ start: 0, count: n, materialIndex: 0 }];
    for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
      M.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(k, I); M.multiply(I); }
      for (const q of groups) {
        const m = Array.isArray(o.material) ? o.material[q.materialIndex] || o.material[0] : o.material; if (!m || m.visible === false || m.transparent && m.opacity < 0.3) continue;
        const dim = m.transparent ? 0.55 : 1, c = m.color || { r: 1, g: 1, b: 1 }, one = [], col = [0, 0, 0];
        for (let i = q.start; i + 2 < Math.min(q.start + q.count, n); i += 3) {
          for (let j = 0; j < 3; j++) { const v = ix ? ix.getX(i + j) : i + j; A[j].fromBufferAttribute(P, v).applyMatrix4(M); }
          const v = ix ? ix.getX(i) : i, rgb = [c.r, c.g, c.b].map((x, j) => x * dim * (K && m.vertexColors ? [K.getX(v), K.getY(v), K.getZ(v)].map(o.userData.noSeal ? Math.sqrt : (q) => q)[j] : 1));      // (machinekit writes its colours linear)
          if (m.emissive) rgb.forEach((_, j) => rgb[j] += [m.emissive.r, m.emissive.g, m.emissive.b][j] * (m.emissiveIntensity || 1) * 0.5);
          one.push([A.map((a) => a.toArray()), rgb]); rgb.forEach((x, j) => col[j] += x);
        }
        if (!one.length) continue;
        // a mast, a rail, a stay: a thin long thing would fall flat on the grid
        const V = one.flatMap((t) => t[0]), far = (a) => V.reduce((b, p) => Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) > Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) ? p : b, a), a = far(V[0]), b = far(a), ax = b.map((x, j) => x - a[j]), len = Math.hypot(...ax) || 1, u = ax.map((x) => x / len);
        const off = V.reduce((most, p) => { const d = p.map((x, j) => x - a[j]), t = d[0] * u[0] + d[1] * u[1] + d[2] * u[2]; return Math.max(most, Math.hypot(d[0] - t * u[0], d[1] - t * u[1], d[2] - t * u[2])); }, 0);
        if (len > cell * 3 && off < cell * 0.7) {
          const w = Math.max(off * 0.6, loa * 0.002, 0.025), n1 = Math.abs(u[1]) < 0.9 ? [u[2], 0, -u[0]] : [0, -u[2], u[1]], l1 = Math.hypot(...n1), v = n1.map((x) => x / l1 * w), q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
          const rgb = col.map((x) => x / one.length), at = (e, s1, s2) => (e ? b : a).map((x, j) => x + s1 * v[j] + s2 * q[j]);
          for (const [p, r] of [[[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]], [[-1, 1], [1, 1]]]) { const A0 = at(0, ...p), B0 = at(0, ...r), A1 = at(1, ...p), B1 = at(1, ...r); T.push([[A0, B0, B1], rgb, 1], [[A0, B1, A1], rgb, 1]); }
        } else for (const t of one) T.push([t[0], t[1], 0]);
      }
    }
  });
  // the grid: a corner is the middle of all that fall in its cell
  const cells = new Map(), kid = (p) => p.map((x) => Math.round(x / cell)).join(); for (const t of T) if (!t[2]) for (const p of t[0]) { const k = kid(p); let q = cells.get(k); if (!q) cells.set(k, q = [0, 0, 0, 0]); q[0] += p[0]; q[1] += p[1]; q[2] += p[2]; q[3]++; }
  const seen = new Set(), F = []; for (const t of T) {
    if (Math.max(...t[0].map((p) => p[1])) < cut) continue; let p = t[0];
    if (!t[2]) { const k = p.map(kid); if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue; const s = k.slice().sort().join("|") + (t[1].reduce((a, b) => a + b, 0) > 1 ? "l" : "d"); if (seen.has(s)) continue; seen.add(s); p = k.map((q) => { const c = cells.get(q); return [c[0] / c[3], c[1] / c[3], c[2] / c[3]]; }); }
    const u = p[1].map((x, j) => x - p[0][j]), v = p[2].map((x, j) => x - p[0][j]), a = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; if (a < cell * cell * 0.04 && !t[2]) continue; F.push([p, t[1]]);
  }
  const box = new THREE.Box3(); F.forEach((f) => f[0].forEach((p) => box.expandByPoint(new THREE.Vector3(...p)))); const S = Math.max(...box.min.toArray().map(Math.abs), ...box.max.toArray().map(Math.abs)) / 32000, B = new Int16Array(F.length * 10);
  F.forEach((f, i) => { f[0].flat().forEach((x, j) => B[i * 10 + j] = Math.round(x / S)); const q = f[1].map((x) => Math.round(Math.sqrt(Math.max(0, Math.min(1, x))) * 31)); B[i * 10 + 9] = q[0] << 10 | q[1] << 5 | q[2]; });
  out[key] = [+S.toPrecision(6), Buffer.from(B.buffer).toString("base64")]; console.log(key.padEnd(10), String(loa).padStart(5) + " m", String(T.length).padStart(6), "->", String(F.length).padStart(5), "triangles");
}
fs.writeFileSync(path, "/* Written by tools/far-boats.mjs, which says what it is. */\n(function(C){if(C)C.farBoatShapes=" + JSON.stringify(out) + ";})(window.CBZ);\n"); console.log(fs.statSync(path).size + " bytes");

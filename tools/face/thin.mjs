// Fewer triangles on the same points: a point is folded into its neighbour while the surface moves least (quadric error,
// points kept, never moved). The mesh is half a head: `rail(v)` names the line a point must stay on (the middle, a rim), 0 none;
// `area(v)` names its part of the face and `left` how many triangles each part may keep, so an eye is not starved by a skull.
export function thin(P, F0, { area, left, weight, lock, rail, maxEdge = () => 1e9, minDot = 0.45 }) {
  const n = P.length / 3, F = F0.map((f) => f.slice()), alive = new Uint8Array(F.length).fill(1), T = Array.from({ length: n }, () => new Set()), Q = new Float64Array(n * 10), ver = new Int32Array(n);
  const pl = (a, b, c) => { const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-9) return null; return [x / l, y / l, z / l, l / 2]; };
  const addQ = (v, p, d, w) => { const [a, b, c] = p, o = v * 10; Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d; Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d; Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d; };
  F.forEach((f, i) => { const p = pl(...f); for (const v of f) T[v].add(i); if (p) { const d = -(p[0] * P[f[0] * 3] + p[1] * P[f[0] * 3 + 1] + p[2] * P[f[0] * 3 + 2]); for (const v of f) addQ(v, p, d, Math.min(1, p[3] / 6) * (weight ? weight(v) : 1)); } });
  const err = (v, w) => { const x = P[w * 3], y = P[w * 3 + 1], z = P[w * 3 + 2], q = (o) => Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9]; return q(v * 10) + 0.02 * q(w * 10); };
  const railErr = (v, w) => { let e = 0; const r = rail(v); if (!r) return 0; for (const x of ring(v)) if (x !== w && rail(x) === r && onEdge(v, x)) { const ax = P[x * 3], ay = P[x * 3 + 1], az = P[x * 3 + 2], bx = P[w * 3] - ax, by = P[w * 3 + 1] - ay, bz = P[w * 3 + 2] - az, vx = P[v * 3] - ax, vy = P[v * 3 + 1] - ay, vz = P[v * 3 + 2] - az, l = bx * bx + by * by + bz * bz || 1e-9, t = Math.max(0, Math.min(1, (vx * bx + vy * by + vz * bz) / l)); e = Math.max(e, (vx - bx * t) ** 2 + (vy - by * t) ** 2 + (vz - bz * t) ** 2); } return e * 3 * (weight ? weight(v) : 1); };
  const ring = (v) => { const s = new Set(); for (const i of T[v]) for (const x of F[i]) if (x !== v) s.add(x); return s; };
  const shared = (a, b) => { let k = 0; for (const i of T[a]) if (F[i].includes(b)) k++; return k; }, onEdge = (a, b) => shared(a, b) === 1;
  const ok = (v, w) => {
    if (lock && lock(v)) return false; const rv = rail(v), edge = onEdge(v, w);
    if (rv) { if (rail(w) !== rv || !edge) return false; } else if (edge) return false;
    const a = ring(v), b = ring(w); let c = 0; for (const x of a) if (b.has(x)) c++; if (c !== (edge ? 1 : 2)) return false;
    for (const i of T[v]) { const f = F[i]; if (f.includes(w)) continue; const g = f.map((x) => (x === v ? w : x)), p0 = pl(...f), p1 = pl(...g); if (!p1 || p1[3] < 0.02) return false; if (p0 && p0[0] * p1[0] + p0[1] * p1[1] + p0[2] * p1[2] < minDot) return false;
      let L = 0; for (let k = 0; k < 3; k++) { const x = g[k], y = g[(k + 1) % 3]; L = Math.max(L, Math.hypot(P[x * 3] - P[y * 3], P[x * 3 + 1] - P[y * 3 + 1], P[x * 3 + 2] - P[y * 3 + 2])); } if (L > maxEdge(w)) return false; if (p1[3] / (L * L) < 0.035 && (!p0 || p1[3] / (L * L) < 0.5 * p0[3] / (L * L))) return false; }
    return true;
  };
  // a heap of folds, looked at again when one of the two has changed
  const H = [], less = (a, b) => a[0] < b[0], push = (e) => { let i = H.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (!less(H[i], H[p])) break; [H[i], H[p]] = [H[p], H[i]]; i = p; } }, pop = () => { const r = H[0], e = H.pop(); if (H.length) { H[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && less(H[c + 1], H[c])) c++; if (!less(H[c], H[i])) break; [H[i], H[c]] = [H[c], H[i]]; i = c; } } return r; };
  const put = (v) => { for (const w of ring(v)) { if (lock && lock(v)) break; const l = Math.hypot(P[v * 3] - P[w * 3], P[v * 3 + 1] - P[w * 3 + 1], P[v * 3 + 2] - P[w * 3 + 2]); push([err(v, w) + railErr(v, w) + 1e-5 * l * l, v, w, ver[v]]); } };
  for (let v = 0; v < n; v++) if (T[v].size) put(v);
  const home = F.map((f) => area(f[0])), count = {}; for (const h of home) count[h] = (count[h] || 0) + 1; let worst = {};
  while (H.length) {
    const [e, v, w, a] = pop(), z = area(v); if (count[z] <= (left[z] || 0)) continue; if (ver[v] !== a || !T[v].size || !T[w].size || !shared(v, w) || !ok(v, w)) continue;
    worst[z] = Math.max(worst[z] || 0, e);
    for (const i of [...T[v]]) { const f = F[i]; if (f.includes(w)) { alive[i] = 0; count[home[i]]--; for (const x of f) T[x].delete(i); } else { F[i] = f.map((x) => (x === v ? w : x)); T[w].add(i); } } T[v].clear();
    for (let k = 0; k < 10; k++) Q[w * 10 + k] += Q[v * 10 + k]; ver[v]++; ver[w]++; for (const x of ring(w)) { ver[x]++; } put(w); for (const x of ring(w)) put(x);
  }
  return { F: F.filter((_, i) => alive[i]), count, worst };
}

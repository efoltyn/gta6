/* tools/lib/pose-fit.mjs — stands an animal as the picture's animal stands, so that what is left over is its BODY.

   No two pictures of a lion have the legs in the same place. The model has bones: here they are turned in the plane of
   the picture (neck, head, tail, every leg, fins; the spine a little) until the two outlines cover each other best.
   Four sizes go with it, because a turned bone cannot make up for them: how long the fore legs, the hind legs, the neck and
   the head are against the trunk. They come out as advice: "head 0.90" = the pictured one's head is a tenth smaller.

     rig(root, THREE, plane)       -> R: corners, weights, joints, what turns; plane "side" | "top"
     fit(R, mask, flip, from)      -> pose { q, a, s, k, r, dx, dy }: q the cover, a the angles, s the sizes
     place(R, pose)                -> Float32Array of u,v of every corner in the mask's pixels
     put(R, pose, u, v, wts)       -> the pixel where a point of the standing model goes, given its bones */
const DEG = Math.PI / 180;
// beast_kit's skeleton is a list of matrices without parents: these are they
const BEAST = [-1, 0, 1, 2, 3, 4, 5, 6, 6, 6, 0, 10, 11, 12, 2, 14, 15, 16, 17, 2, 19, 20, 21, 22, 0, 24, 25, 26, 0, 28, 29, 30, 6, 6, 6, 6, 6];
export function rig(root, THREE, plane) {
  const top = plane === "top", U = [], V = [], BI = [], BW = [], tris = [], v = new THREE.Vector3(), M = new THREE.Matrix4(), bones = []; let sk = null, first = null;
  root.traverse((o) => { if (o.isSkinnedMesh && (!sk || o.skeleton.bones.length > sk.bones.length)) { sk = o.skeleton; first = o; } });
  if (!sk) return null;
  const loose = !sk.bones.some((b) => b.parent && b.parent.isBone);
  M.multiplyMatrices(first.matrixWorld, first.bindMatrixInverse);
  sk.bones.forEach((b, i) => { v.setFromMatrixPosition(b.matrixWorld).applyMatrix4(M); bones.push({ x: v.x, y: v.y, z: v.z, p: loose ? BEAST[i] : sk.bones.indexOf(b.parent), name: b.name, kids: [] }); });
  bones.forEach((b, i) => { if (b.p >= 0) bones[b.p].kids.push(i); });
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return; for (let p = o; p; p = p.parent) if (p.visible === false) return;
    const pos = o.geometry.attributes.position, ix = o.geometry.index, base = U.length, si = o.isSkinnedMesh && o.geometry.attributes.skinIndex, sw = si && o.geometry.attributes.skinWeight;
    let hold = 0; if (!si) for (let p = o.parent; p; p = p.parent) { const k = sk.bones.indexOf(p); if (k >= 0) { hold = k; break; } }
    for (let k = 0; k < pos.count; k++) {
      o.getVertexPosition(k, v); v.applyMatrix4(o.matrixWorld); U.push(v.x); V.push(top ? v.z : v.y);
      for (let c = 0; c < 4; c++) { BI.push(si ? si.getComponent(k, c) : c ? 0 : hold); BW.push(si ? sw.getComponent(k, c) : c ? 0 : 1); }
    }
    for (let k = 0, n = ix ? ix.count : pos.count; k < n; k++) tris.push(base + (ix ? ix.getX(k) : k));
  });
  const u0 = Math.min(...minmax(U)), u1 = Math.max(...minmax(U)), L = u1 - u0, H = Math.max(...minmax(V)), R = { U: Float32Array.from(U), V: Float32Array.from(V), BI: Uint8Array.from(BI), BW: Float32Array.from(BW), tris: Uint32Array.from(tris), bones, L, top, turn: [], size: [] };
  // ---- what each bone is: a leg goes down to the ground on one side; the neck is ahead of the fore legs, the tail behind the hind ones
  const low = (i) => Math.min(bones[i].y, ...bones[i].kids.map(low)), off = (b) => Math.abs(b.z) > 0.012 * L, feet = (i) => bones[i].kids.length ? bones[i].kids.reduce((s, k) => s + feet(k), 0) : off(bones[i]) && bones[i].y < 0.15 * H ? 1 : 0;
  const tall = bones.length && !/^(root|neck|head|t\d|pec|jaw|eye)/i.test(sk.bones[0].name + (sk.bones[1] || {}).name);
  bones.forEach((b, i) => { b.kind = tall && off(b) && feet(i) === 1 && low(i) < 0.15 * H ? "leg" : off(b) ? "side" : "mid"; });
  const legs = bones.filter((b) => b.kind === "leg"), fx = legs.length ? Math.max(...legs.map((b) => b.x)) - 0.12 * L : u0 + 0.62 * L, hx = legs.length ? Math.min(...legs.map((b) => b.x)) + 0.12 * L : u0 + 0.45 * L;
  bones.forEach((b, i) => {
    b.front = b.x > (fx + hx) / 2; b.root = b.kind !== "leg" || b.p < 0 || bones[b.p].kind !== "leg";
    const small = b.kids.length === 0 && b.p >= 0 && bones[b.p].kids.length > 1, name = b.name || "";
    let lim = 0, step = 1;
    if (b.kind === "leg") lim = b.root && b.kids.length && loose && b.front ? 14 : b.kids.length ? 62 : 45;
    else if (b.kind === "side") lim = /pec|flip|fin|wing|arm/i.test(name) ? 60 : 0;
    else if (b.x < hx - 0.08 * L || /^t\d/.test(name)) { lim = legs.length ? 105 : 26; b.tail = !!legs.length; }
    else if (b.x > fx && i > 0) lim = small ? 8 : legs.length ? 48 : 14; else lim = i === 0 ? 0 : 9;
    if (/eye|lid/i.test(name)) lim = 0;
    b.lim = lim * DEG; if (lim) R.turn.push(i);
  });
  const hd = bones.map((b, i) => i).filter((i) => bones[i].kids.filter((k) => bones[k].kind === "side" && bones[k].y > 0.3 * H).length >= 2).sort((a, b) => bones[b].x - bones[a].x)[0], deep = (i) => 1 + Math.max(0, ...bones[i].kids.map(deep));
  if (legs.length && hd) { const shut = (i) => { bones[i].lim = 0; bones[i].kids.forEach(shut); }; for (const k of bones[hd].kids) if (bones[k].kind === "mid" && deep(k) < 4) shut(k); R.turn = R.turn.filter((i) => bones[i].lim); }
  R.tail = bones.map((b, i) => i).filter((i) => bones[i].tail);
  // the sizes: a limb about the joint it hangs by
  const S = (key, list, lo, hi) => { if (list.length) R.size.push({ key, list, lo, hi }); };
  if (legs.length && !top) {
    const hang = (f) => bones.map((b, i) => i).filter((i) => bones[i].kind === "leg" && bones[i].front === f && (loose && f ? bones[i].p >= 0 && bones[bones[i].p].kind === "leg" && bones[bones[i].p].root : bones[i].root));
    S("fore legs", hang(true), 0.72, 1.35); S("hind legs", hang(false), 0.72, 1.35);
    const mid = bones.map((b, i) => i).filter((i) => bones[i].kind === "mid" && bones[i].x > fx && i > 0), kidsBig = (i) => bones[i].kids.filter((k) => bones[k].kind === "side" || bones[k].kids.length).length;
    // the head is the bone the ears hang on, the neck the first one ahead of the shoulder
    const head = bones.map((b, i) => i).filter((i) => bones[i].kind === "mid" && bones[i].x > fx && bones[i].kids.filter((k) => bones[k].kind === "side" && bones[k].y > 0.3 * H).length >= 2).sort((a, b) => bones[b].x - bones[a].x)[0];
    if (head) { S("head", [head], 0.7, 1.4); let n = head; while (bones[n].p > 0 && mid.includes(bones[n].p) && bones[n].kind === "mid") n = bones[n].p; if (n !== head) S("neck", [n], 0.75, 1.35); R.nod = [n, head]; }
  }
  // ---- a light copy to try poses with: corners thrown together on a grid, bone by bone; one of each triangle
  const g = L / 70, id = new Map(), at = new Int32Array(U.length), lu = [], lv = [], li = [], lw = [];
  for (let k = 0; k < U.length; k++) { let b = 0, w = -1; for (let c = 0; c < 4; c++) if (BW[k * 4 + c] > w) { w = BW[k * 4 + c]; b = BI[k * 4 + c]; } const key = Math.round(U[k] / g) + "," + Math.round(V[k] / g) + "," + b; let j = id.get(key); if (j === undefined) { j = lu.length; id.set(key, j); lu.push(U[k]); lv.push(V[k]); for (let c = 0; c < 4; c++) { li.push(BI[k * 4 + c]); lw.push(BW[k * 4 + c]); } } at[k] = j; }
  const seen = new Set(), lt = []; for (let k = 0; k < tris.length; k += 3) { const q = [at[tris[k]], at[tris[k + 1]], at[tris[k + 2]]].sort((a, b) => a - b); if (q[0] === q[1] && q[1] === q[2]) continue; const key = q[0] * 4e8 + q[1] * 2e4 + q[2]; if (!seen.has(key)) { seen.add(key); lt.push(...q); } }
  R.lite = { U: Float32Array.from(lu), V: Float32Array.from(lv), BI: Uint8Array.from(li), BW: Float32Array.from(lw), tris: Uint32Array.from(lt), bones, L };
  return R;
}
function minmax(a) { let lo = 1e9, hi = -1e9; for (const x of a) { if (x < lo) lo = x; if (x > hi) hi = x; } return [lo, hi]; }
// every bone's turn-and-size about its joint, on top of its parent's: [a b c d e f], u' = a u + c v + e, v' = b u + d v + f
function mats(R, P, top) {
  const B = R.bones, out = [];
  const get = (i) => { if (out[i]) return out[i]; const b = B[i], a = P.a[i] || 0, s = P.s[i] || 1, c = Math.cos(a) * s, n = Math.sin(a) * s, x = b.x, y = top ? b.z : b.y, m = [c, n, -n, c, x - c * x + n * y, y - n * x - c * y]; if (b.p < 0) return (out[i] = m); const p = get(b.p); return (out[i] = [p[0] * m[0] + p[2] * m[1], p[1] * m[0] + p[3] * m[1], p[0] * m[2] + p[2] * m[3], p[1] * m[2] + p[3] * m[3], p[0] * m[4] + p[2] * m[5] + p[4], p[1] * m[4] + p[3] * m[5] + p[5]]); };
  for (let i = 0; i < B.length; i++) get(i); return out;
}
// the whole: turned by r, k pixels a metre, set at dx, dy; f = -1 when the nose points left in the picture; "up" for a top view with the nose up
function world(P, f) { const c = Math.cos(P.r) * P.k, n = Math.sin(P.r) * P.k; return f === "up" ? (u, v) => [P.dx + (n * u + c * v), P.dy - (c * u - n * v)] : (u, v) => [P.dx + f * (c * u - n * v), P.dy - (n * u + c * v)]; }
export function place(G, P, f, top, out) {
  const m = mats(G, P, top), W = world(P, f), n = G.U.length; out = out || new Float32Array(n * 2);
  for (let k = 0; k < n; k++) { const u = G.U[k], v = G.V[k]; let x = 0, y = 0; for (let c = k * 4; c < k * 4 + 4; c++) { const w = G.BW[c]; if (!w) continue; const q = m[G.BI[c]]; x += w * (q[0] * u + q[2] * v + q[4]); y += w * (q[1] * u + q[3] * v + q[5]); } const p = W(x, y); out[k * 2] = p[0]; out[k * 2 + 1] = p[1]; }
  return out;
}
export function put(R, P, f, u, v, wts) { const m = mats(R, P, R.top), W = world(P, f); let x = 0, y = 0; for (let c = 0; c < wts.length; c += 2) { const q = m[wts[c]], w = wts[c + 1]; x += w * (q[0] * u + q[2] * v + q[4]); y += w * (q[1] * u + q[3] * v + q[5]); } return W(x, y); }
export function paint(uv, tris, m, w, h, ink) {
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i] * 2, b = tris[i + 1] * 2, c = tris[i + 2] * 2, X0 = uv[a], Y0 = uv[a + 1], X1 = uv[b], Y1 = uv[b + 1], X2 = uv[c], Y2 = uv[c + 1];
    const y0 = Math.max(0, Math.round(Math.min(Y0, Y1, Y2))), y1 = Math.min(h - 1, Math.round(Math.max(Y0, Y1, Y2)));
    for (let y = y0; y <= y1; y++) {
      let l = 1e9, r = -1e9;
      const e = (ax, ay, bx, by) => { if ((ay < y - 0.5 && by < y - 0.5) || (ay > y + 0.5 && by > y + 0.5)) return; const d = by - ay; if (Math.abs(d) < 1e-6) { l = Math.min(l, ax, bx); r = Math.max(r, ax, bx); return; } const t = (y - ay) / d, x = ax + (t < 0 ? 0 : t > 1 ? 1 : t) * (bx - ax); if (x < l) l = x; if (x > r) r = x; };
      e(X0, Y0, X1, Y1); e(X1, Y1, X2, Y2); e(X2, Y2, X0, Y0);
      const x1 = Math.min(w - 1, Math.round(r)); for (let x = Math.max(0, Math.round(l)); x <= x1; x++) m[y * w + x] = ink;
    }
  }
}
export function cover(ref, m, ink) { let i = 0, u = 0; const n = ref.w * ref.h, r = ref.m; for (let k = 0; k < n; k++) { const a = r[k], b = m[k] === ink; if (a && b) i++; if (a || b) u++; } return i / u; }

/* the search: at 150 pixels, every turn tried in ever smaller steps, the big ones (a whole leg) first swept right through */
export function fit(R, ref, flip, from) {
  const F = R.lite, n = Math.max(1, Math.max(ref.w, ref.h) / 150), pad = 14, w = Math.ceil(ref.w / n) + 2 * pad, h = Math.ceil(ref.h / n) + 2 * pad, s = { w, h, m: new Uint8Array(w * h) };
  let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = Math.round((x - pad + 0.5) * n), Y = Math.round((y - pad + 0.5) * n); if (X >= 0 && Y >= 0 && X < ref.w && Y < ref.h && ref.m[Y * ref.w + X]) { s.m[y * w + x] = 1; a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); } }
  const buf = new Uint32Array(w * h), uv = new Float32Array(F.U.length * 2); let ink = 0;
  const P = { a: {}, s: {}, r: 0, k: 1, dx: 0, dy: 0, sz: {} };
  const score = () => { let pen = P.r * P.r * 6; for (const i of R.turn) { const q = (P.a[i] || 0) / R.bones[i].lim; pen += q * q * (R.bones[i].lim < 0.3 ? 0.5 : R.bones[i].kind === "mid" && !R.bones[i].tail ? 3 : 0.16); } for (const z of R.size) { const q = Math.log(P.sz[z.key] || 1) / 0.3; pen += q * q * 0.8; } place(F, P, flip, R.top, uv); paint(uv, F.tris, buf, w, h, ++ink); return cover(s, buf, ink) - pen * 0.004; };
  if (from) { P.a = { ...from.a }; P.s = { ...from.s }; P.sz = { ...from.sz }; P.r = from.r; P.k = from.k / n; P.dx = from.dx / n + pad - 0.5; P.dy = from.dy / n + pad - 0.5; }
  // set down: same length (or, where legs and neck say more, same height), corner on corner
  place(F, P, flip, R.top, uv); const bb = () => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let k = 0; k < uv.length; k += 2) { x0 = Math.min(x0, uv[k]); x1 = Math.max(x1, uv[k]); y0 = Math.min(y0, uv[k + 1]); y1 = Math.max(y1, uv[k + 1]); } return [x0, y0, x1, y1]; };
  const m0 = from ? [0, 0, 0, 0] : bb(), kx = (a1 - a0) / (m0[2] - m0[0]), ky = (b1 - b0) / (m0[3] - m0[1]); let best = -1, keep = null;
  const c0 = [(m0[0] + m0[2]) / 2, m0[3]];
  if (from) { best = score(); keep = [P.k, P.dx, P.dy]; } else for (const k of [kx, ky, Math.sqrt(kx * ky), kx * 1.12, kx * 0.9]) for (const ox of [-8, 0, 8]) for (const oy of [-4, 0, 4]) { P.k = k; P.dx = (a0 + a1) / 2 - c0[0] * k + ox; P.dy = b1 - c0[1] * k + oy; const q = score(); if (q > best) { best = q; keep = [P.k, P.dx, P.dy]; } }
  [P.k, P.dx, P.dy] = keep;
  const mid = from ? [0, 0] : [(m0[0] + m0[2]) / 2, (m0[1] + m0[3]) / 2];
  const tryIt = (set, undo) => { set(); const q = score(); if (q > best + 1e-6) { best = q; return true; } undo(); return false; };
  const nudge = (d) => {
    for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) while (tryIt(() => { P.dx += ex * d; P.dy += ey * d; }, () => { P.dx -= ex * d; P.dy -= ey * d; }));
    for (const g of [1 + d * 0.012, 1 / (1 + d * 0.012)]) { const o = [P.k, P.dx, P.dy]; tryIt(() => { P.k = o[0] * g; P.dx = o[1] + mid[0] * (o[0] - P.k); P.dy = o[2] + mid[1] * (o[0] - P.k); }, () => { [P.k, P.dx, P.dy] = o; }); }
    for (const g of [d * 0.006, -d * 0.006]) { const o = P.r; tryIt(() => { P.r = o + g; }, () => { P.r = o; }); }
  };
  const setA = (i, q) => { const lim = R.bones[i].lim; P.a[i] = Math.max(-lim, Math.min(lim, q)); };
  const sizes = (g) => { for (const z of R.size) for (const e of [g, 1 / g]) { const o = P.sz[z.key] || 1, q = Math.max(z.lo, Math.min(z.hi, o * e)); if (q !== o) tryIt(() => { P.sz[z.key] = q; for (const i of z.list) P.s[i] = q; }, () => { P.sz[z.key] = o; for (const i of z.list) P.s[i] = o; }); } };
  nudge(4); nudge(2);
  // a whole neck, tail or leg swept through
  const wag = () => { const T = R.tail; if (!T.length) return; const o = T.map((i) => P.a[i] || 0); let keep = null; for (let r = -110; r <= 110; r += 22) for (const c of [-36, -18, 0, 18, 36]) { T.forEach((i, n) => setA(i, (n ? c : r) * DEG)); const q = score(); if (q > best + 1e-6) { best = q; keep = T.map((i) => P.a[i]); } } T.forEach((i, n) => { P.a[i] = keep ? keep[n] : o[n]; }); };
  // the neck up while the head stays level: two joints that only help each other
  const nod = () => { if (!R.nod || R.nod[0] === R.nod[1]) return; const [n, h] = R.nod, o = [P.a[n] || 0, P.a[h] || 0]; let keep = null; for (let r = -45; r <= 45; r += 9) for (let c = -45; c <= 45; c += 9) { setA(n, r * DEG); setA(h, c * DEG); const q = score(); if (q > best + 1e-6) { best = q; keep = [P.a[n], P.a[h]]; } } [P.a[n], P.a[h]] = keep || o; };
  const sweep = () => { for (const i of R.turn) if (R.bones[i].lim > 0.4 && !R.bones[i].tail) { const o = P.a[i] || 0; let bq = null; for (let t = -1; t <= 1.001; t += 0.2) { setA(i, t * R.bones[i].lim * 0.9); const q = score(); if (q > best + 1e-6) { best = q; bq = P.a[i]; } } P.a[i] = bq === null ? o : bq; } };
  const fine = (steps, times) => { for (const st of steps) for (let pass = 0; pass < times; pass++) { for (const i of R.turn) for (const e of [1, -1]) for (let go = 0; go < 4; go++) { const o = P.a[i] || 0; if (!tryIt(() => setA(i, o + e * st * DEG), () => { P.a[i] = o; })) break; } nudge(Math.max(0.35, st / 4)); sizes(1 + st * 0.006); } };
  const save = () => JSON.stringify(P), load = (t) => { const o = JSON.parse(t); for (const k in o) P[k] = o[k]; };
  if (!from) {
    // the head low, level or high: three ways to begin, the one that ends best goes on
    const zero = save(); let win = null, wq = -1;
    for (const [n, h] of R.nod ? [[0, 0], [38, -38], [-30, 22]] : [[0, 0]]) { load(zero); if (R.nod) { setA(R.nod[0], n * DEG); setA(R.nod[1], h * DEG); } best = score(); nudge(4); wag(); sweep(); nod(); nudge(2); sizes(1.06); fine([8, 4], 1); if (best > wq) { wq = best; win = save(); } }
    load(win); best = score(); wag(); sweep();
  }
  fine(from ? [4, 2.5, 1.5, 0.8] : [6, 4, 2.5, 1.5, 0.8], 2);
  // back to the picture's own pixels
  const big = Object.assign({}, P, { q: best, k: P.k * n, dx: (P.dx - pad + 0.5) * n, dy: (P.dy - pad + 0.5) * n });
  return big;
}

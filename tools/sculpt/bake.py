"""tools/sculpt/bake.py: a solid animal -> assets/animals/<name>.bin + <name>_n.webp (skin relief) + <name>_m.webp (masks)

  python3 bake.py horse [--quick]
Half an animal is stored (its right side, z > 0); src/city/wildlife/animal_mesh.js mirrors it.
.bin: u32 length of a JSON header, the header, then the arrays it lists."""
import sys, json, struct, importlib, time, numpy as np, os
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates, gaussian_filter, distance_transform_edt
import pymeshlab as ml, xatlas, fast_simplification
from PIL import Image
from solid import Grid
T0 = time.time(); say = lambda *a: print("%5.1f" % (time.time() - T0), *a, flush=True)
name = sys.argv[1]; Q = "--quick" in sys.argv; M = importlib.import_module(name)
OUT = os.path.join(os.path.dirname(__file__), "../../assets/animals"); os.makedirs(OUT, exist_ok=True)


class Field:
    """the solid, and a finer one of the head"""
    def __init__(s):
        from multiprocessing import get_context; pool = get_context('fork').Pool(2); a, b = pool.apply_async(M.body, (.0034 if Q else .0024,)), pool.apply_async(M.body, (.0016 if Q else .0012, *M.HEADBOX)); s.G, s.H = a.get(), b.get(); pool.close(); s.eye = s.H.eye
    def of(s, g, P):
        q = (P - g.lo) / g.h; q[:, 2] = np.abs(q[:, 2] + g.lo[2] / g.h)
        return map_coordinates(g.d, q.T, order=1, mode="nearest")
    def head(s, P):
        b = np.array(M.HEADBOX, float); m = np.minimum(P - b[0], b[1] - P)[:, :2].min(1); return np.clip((m - .02) / .03, 0, 1)
    def __call__(s, P):
        d = s.of(s.G, P); w = s.head(P); i = w > 0
        if i.any(): d[i] = d[i] * (1 - w[i]) + s.of(s.H, P[i]) * w[i]
        return d
    def grad(s, P):
        w = s.head(P); e = (s.G.h * (1 - w) + s.H.h * w)[:, None] * .9; n = np.stack([s(P + np.eye(3)[i] * e) - s(P - np.eye(3)[i] * e) for i in range(3)], 1)
        return n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))
    def onto(s, P, k=3):
        for _ in range(k): P = P - s.grad(P) * s(P)[:, None]
        return P


S = Field(); say("solid", S.G.n, S.H.n)

# ---------------------------------------------------------------- the mesh
def shell(g, keep):
    v, f, _, _ = marching_cubes(g.d, 0, spacing=(g.h,) * 3); v += g.lo
    return v, f
v, f = shell(S.G, None); say("cubes", len(f))
def decimate(v, f, n, dens):
    ms = ml.MeshSet(); ms.add_mesh(ml.Mesh(v, f, v_scalar_array=dens(v)))
    ms.meshing_decimation_quadric_edge_collapse(targetfacenum=n, preserveboundary=True, boundaryweight=2., preservenormal=True, planarquadric=True, planarweight=.0006, qualityweight=True, optimalplacement=True)
    m = ms.current_mesh(); return m.vertex_matrix(), m.face_matrix()
v1, f1 = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_count=70000); v1 = v1.astype(float); say("first cut", len(f1))
v1, f1 = decimate(v1, f1, M.TRIS[0] // 2, M.density); say("near", len(f1), len(v1))
def tidy(v, f):
    b = np.abs(v[:, 2]) < 1.5e-3; w = S.onto(v.copy()); far = np.linalg.norm(w - v, axis=1) > .012; w[far] = v[far]
    w[b, 2] = 0; w[:, 1] = np.maximum(w[:, 1], 0); w[~b, 2] = np.maximum(w[~b, 2], 0); return w
v1 = tidy(v1, f1)
v2, f2 = decimate(v1, f1, M.TRIS[1] // 2, M.density); v2 = tidy(v2, f2); say("far", len(f2))

np.savez('/tmp/mesh_%s.npz' % name, v=v1, f=f1, v2=v2, f2=f2)
# ---------------------------------------------------------------- where each corner lies on the picture
at = xatlas.Atlas(); wide = M.magnify(v1); at.add_mesh(wide.astype(np.float32), f1.astype(np.uint32))
co = xatlas.ChartOptions(); co.max_cost = 6.; co.normal_deviation_weight = 1.2; co.normal_seam_weight = 0; co.straightness_weight = 4; co.roundness_weight = .02
po = xatlas.PackOptions(); po.resolution = 1024; po.padding = 5; po.bilinear = True
at.generate(co, po); mp, ix, uv = at[0]; say("charts", at.chart_count, "use %.2f" % at.utilization)
P, I = v1[mp], ix.astype(int)
sew = np.unique(np.round(P, 6), axis=0, return_inverse=True)[1].ravel()
N = S.grad(P); N[np.abs(P[:, 2]) < 1e-6, 2] = 0; N /= np.linalg.norm(N, axis=1, keepdims=True)
fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); flip = np.einsum("ij,ij->i", fn, N[I].mean(1)) < 0; I[flip] = I[flip][:, ::-1]; say("turned", flip.sum(), "of", len(I))

# ---------------------------------------------------------------- the pictures
R = 512 if Q else 1024
pos = np.zeros((R, R, 3)); nrm = np.zeros((R, R, 3)); gu = np.zeros((R, R, 3)); gv = np.zeros((R, R, 3)); cov = np.zeros((R, R), bool)
for t in I:
    a = uv[t] * R - .5; lo = np.maximum(0, np.floor(a.min(0)).astype(int) - 1); hi = np.minimum(R - 1, np.ceil(a.max(0)).astype(int) + 1)
    X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); d = (a[1, 0] - a[0, 0]) * (a[2, 1] - a[0, 1]) - (a[2, 0] - a[0, 0]) * (a[1, 1] - a[0, 1])
    if abs(d) < 1e-9: continue
    b1 = ((X - a[0, 0]) * (a[2, 1] - a[0, 1]) - (a[2, 0] - a[0, 0]) * (Y - a[0, 1])) / d; b2 = ((a[1, 0] - a[0, 0]) * (Y - a[0, 1]) - (X - a[0, 0]) * (a[1, 1] - a[0, 1])) / d; b0 = 1 - b1 - b2
    e = .55 / max(1e-6, np.sqrt(abs(d))); ok = (np.minimum(np.minimum(b0, b1), b2) > -e - .02); inn = np.minimum(np.minimum(b0, b1), b2) >= 0
    y, x = Y[ok], X[ok]; new = inn[ok] | ~cov[y, x]; y, x = y[new], x[new]; B = np.stack([b0[ok][new], b1[ok][new], b2[ok][new]], 1)
    p = P[t]; pos[y, x] = B @ p; nrm[y, x] = B @ N[t]; cov[y, x] |= inn[ok][new]
    # how u and v climb over the face (what three.js's tangent frame is made of)
    e1, e2 = p[1] - p[0], p[2] - p[0]; n = np.cross(e1, e2); A = n @ n
    if A < 1e-20: continue
    h1, h2 = np.cross(e2, n) / A, np.cross(n, e1) / A; du, dv = uv[t][1] - uv[t][0], uv[t][2] - uv[t][0]
    gu[y, x] = h1 * du[0] + h2 * dv[0]; gv[y, x] = h1 * du[1] + h2 * dv[1]
say("pictures laid out")
k = np.linalg.norm(nrm, axis=2) > 0; p, n0 = pos[k], nrm[k]; n0 /= np.linalg.norm(n0, axis=1, keepdims=True)
q = S.onto(p.copy(), 2); n1 = S.grad(q)
# fine relief on top: h(q), its slope along the skin
relief = np.zeros(len(q)); slope = np.zeros((len(q), 3))
for path, r, up in M.fine():
    from solid import cr
    path = cr(np.array(path, float), 8)
    best = np.full(len(q), 1e9); dirv = np.zeros((len(q), 2))
    for a, b in zip(path[:-1], path[1:]):
        e = b - a; t = np.clip(((q[:, :2] - a) @ e) / (e @ e), 0, 1); w = q[:, :2] - a - t[:, None] * e; d = np.hypot(*w.T); m = d < best; best[m] = d[m]; dirv[m] = w[m]
    side = q[:, 2] > .02; x = best / r; hgt = np.where(side, np.exp(-x * x) * r * .55 * up, 0); g = (hgt * -2 * best / (r * r))[:, None] * dirv / np.maximum(1e-9, best)[:, None]
    slope[:, :2] += g; relief += hgt
if hasattr(M, "folds"): slope += M.folds(q)
n1 = n1 - (slope - (slope * n1).sum(1, keepdims=True) * n1); n1 /= np.linalg.norm(n1, axis=1, keepdims=True)
U, V = gu[k], gv[k]; U = U - (U * n0).sum(1, keepdims=True) * n0; V = V - (V * n0).sum(1, keepdims=True) * n0
n1 = np.nan_to_num(n1); s = 1 / np.sqrt(np.maximum((U * U).sum(1), (V * V).sum(1)) + 1e-12); U *= s[:, None]; V *= s[:, None]
A = np.stack([U, V, n0], 2); c = np.linalg.solve(A + np.eye(3) * 1e-6, n1[..., None])[..., 0]; c /= np.maximum(1e-9, np.linalg.norm(c, axis=1, keepdims=True)); c[c[:, 2] < .05] = [0, 0, 1]
def spread(img):
    i = distance_transform_edt(~k, return_distances=False, return_indices=True); return img[i[0], i[1]]
im = np.zeros((R, R, 3)); im[k] = c * .5 + .5; im = spread(im)
Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)[::-1]).save(f"{OUT}/{name}_n.webp", quality=92, method=6)
ao = np.zeros(len(q))
for e, w in ((.012, .25), (.03, .35), (.07, .4)): ao += w * np.clip(S(q + n1 * e) / e, 0, 1)
mask = np.zeros((R, R, 3)); mask[k] = np.column_stack([np.clip(.15 + .85 * ao, 0, 1), M.points(q), M.bare(q)]); mask = spread(mask)
Image.fromarray((np.clip(mask, 0, 1) * 255 + .5).astype(np.uint8)[::-1]).save(f"{OUT}/{name}_m.webp", quality=88, method=6)
say("baked", R)

# ---------------------------------------------------------------- the far body borrows the near one's places on the pictures
from scipy.spatial import cKDTree
def far_uv(v, f):
    """each far triangle takes the chart its middle lies on: corners split where charts meet"""
    fc = P[I].mean(1); chart = np.arange(len(P)); 
    import itertools
    par = list(range(len(P)))
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for t in I: a, b, c_ = map(find, t); par[b] = a; par[find(t[2])] = a
    chart = np.array([find(i) for i in range(len(P))]); tree = cKDTree(fc); trees = {}
    pts, out, idx, seen = [], [], [], {}
    mid = v[f].mean(1); _, near = tree.query(mid)
    for t, m in zip(f, near):
        ch = chart[I[m][0]]
        if ch not in trees: j = np.nonzero(chart == ch)[0]; F_ = I[chart[I[:, 0]] == ch]; trees[ch] = (F_, cKDTree(P[F_].mean(1)))
        F_, kt = trees[ch]; tri = []
        for c_ in t:
            key = (c_, ch)
            if key not in seen:
                _, js = kt.query(v[c_], k=min(8, len(F_))); js = np.atleast_1d(js); bu = None; be = 1e9
                for j in js:
                    a, b, c2 = P[F_[j]]; e1, e2, w = b - a, c2 - a, v[c_] - a; d00, d01, d11, d20, d21 = e1 @ e1, e1 @ e2, e2 @ e2, w @ e1, w @ e2; dn = d00 * d11 - d01 * d01
                    if abs(dn) < 1e-18: continue
                    y, z = (d11 * d20 - d01 * d21) / dn, (d00 * d21 - d01 * d20) / dn; y, z = np.clip(y, 0, 1), np.clip(z, 0, 1); 
                    if y + z > 1: y, z = y / (y + z), z / (y + z)
                    g = np.linalg.norm(a + e1 * y + e2 * z - v[c_])
                    if bu is None or g < be: be = g; ua = uv[F_[j]]; bu = ua[0] * (1 - y - z) + ua[1] * y + ua[2] * z
                if bu is None: bu = uv[F_[js[0]][0]]
                seen[key] = len(pts); pts.append(v[c_]); out.append(bu)
            tri.append(seen[key])
        idx.append(tri)
    return np.array(pts), np.array(idx), np.array(out)
P2, I2, uv2 = far_uv(v2, f2); N2 = S.grad(P2); N2[np.abs(P2[:, 2]) < 1e-6, 2] = 0; N2 /= np.linalg.norm(N2, axis=1, keepdims=True)
fn = np.cross(P2[I2[:, 1]] - P2[I2[:, 0]], P2[I2[:, 2]] - P2[I2[:, 0]]); flip = np.einsum("ij,ij->i", fn, N2[I2].mean(1)) < 0; I2[flip] = I2[flip][:, ::-1]; say("far places", len(P2))

# ---------------------------------------------------------------- write
def norm4(W):
    o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w /= w.sum(1, keepdims=True); b = np.round(w * 255).astype(int); b[:, 0] += 255 - b.sum(1); return o.astype(np.uint8), b.astype(np.uint8)
head, blob = {"name": name, "parts": []}, b""
def part(nm, P, N, uv, I, W, **kw):
    global blob
    si, sw = norm4(W) if W is not None else (None, None); lo, hi = P.min(0), P.max(0); sz = np.maximum(hi - lo, 1e-6)
    arr = [("p", np.round((P - lo) / sz * 65535).astype("<u2")), ("n", np.round(np.clip(N, -1, 1) * 127).astype("i1")), ("t", np.round(np.clip(uv, 0, 1) * 65535).astype("<u2")), ("b", si), ("w", sw), ("i", I.astype("<u2"))]
    for k_, a in kw.pop("extra", {}).items(): arr.append((k_, np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)))
    e = {"name": nm, "n": len(P), "tri": len(I), "lo": lo.round(6).tolist(), "size": sz.round(6).tolist(), "at": {}, **kw}
    for k_, a in arr:
        if a is None: continue
        while len(blob) % 4: blob += b"\0"
        e["at"][k_] = len(blob); blob += a.tobytes()
    head["parts"].append(e)
part("skin", P, N, uv, I, M.weights(P)); part("far", P2, N2, uv2, I2, M.weights(P2))
for e in M.extras(S): part(**e)
h = json.dumps(head, separators=(",", ":")).encode(); h += b" " * (-len(h) % 4)
open(f"{OUT}/{name}.bin", "wb").write(struct.pack("<I", len(h)) + h + blob)
say("written", {f: os.path.getsize(f"{OUT}/{f}") // 1024 for f in os.listdir(OUT) if f.startswith(name)}, [(p_["name"], p_["tri"]) for p_ in head["parts"]])

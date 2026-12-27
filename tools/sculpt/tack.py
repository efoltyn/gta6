"""tools/sculpt/tack.py: saddles, pads, bridles, laid on the sculpted horse -> assets/animals/horse_tack.bin

  python3 tack.py
Everything is measured off the horse's own solid (horse.py), so it fits; src/city/tack.js mirrors
the half, bends it into the breed and dresses it. Same file format as bake.py's.
A corner carries: m = [what it is made of, how far from the edge of its piece (1 = 8 cm and more)], t = where on the piece it lies.
What it is made of: MAT below, the names tack.js colours."""
import json, os, struct, time, numpy as np
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates
import fast_simplification
from solid import *
import horse as M
T0 = time.time(); say = lambda *a: print("%5.1f" % (time.time() - T0), *a, flush=True)
OUT = os.path.join(os.path.dirname(__file__), "../../assets/animals"); ss = M.ss
MAT = {k: i for i, k in enumerate("hide trim seat metal wood wool number web rubber fleece rope horn binding".split())}
def rimd(P, E): return np.clip(np.sqrt(((P[:, None] - E[None]) ** 2).sum(2).min(1)) * 1.55 / .08, 0, 1)      # how far in from the edge

# ================================================================ the horse to lie on
def horse_solid():
    f = "/tmp/horse_solid.npz"
    if not os.path.exists(f) or os.path.getmtime(f) < os.path.getmtime(M.__file__):
        G = M.body(.0030); H = M.body(.0018, *M.HEADBOX); np.savez(f, g=G.d, glo=G.lo, gh=G.h, h=H.d, hlo=H.lo, hh=H.h)
    return np.load(f)
Z = horse_solid(); _g, _glo, _gh, _h, _hlo, _hh = Z["g"], Z["glo"], float(Z["gh"]), Z["h"], Z["hlo"], float(Z["hh"])
def _of(d, lo, h, P):
    q = (P - lo) / h; q[:, 2] = np.abs(q[:, 2] + lo[2] / h); return map_coordinates(d, q.T, order=1, mode="nearest")
HB = np.array(M.HEADBOX, float)
def S(P):
    """how far off the horse's skin"""
    P = np.asarray(P, float).reshape(-1, 3); d = _of(_g, _glo, _gh, P); w = np.clip((np.minimum(P - HB[0], HB[1] - P)[:, :2].min(1) - .02) / .03, 0, 1); i = w > 0
    if i.any(): d[i] = d[i] * (1 - w[i]) + _of(_h, _hlo, _hh, P[i]) * w[i]
    return d
def grad(P, e=.004):
    P = np.asarray(P, float).reshape(-1, 3); n = np.stack([S(P + np.eye(3)[i] * e) - S(P - np.eye(3)[i] * e) for i in range(3)], 1); return n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))
def out(o, d, off, far=.42, n=150):
    """from inside, along d, the last place that is `off` off the skin"""
    o, d = np.broadcast_arrays(np.asarray(o, float), np.asarray(d, float)); d = d / np.linalg.norm(d, axis=1, keepdims=True); r = np.linspace(0, far, n)
    P = o[:, None] + d[:, None] * r[None, :, None]; v = S(P.reshape(-1, 3)).reshape(len(o), n) - off; i = (n - 1) - np.argmax((v < 0)[:, ::-1], 1); i = np.clip(i, 0, n - 2); a, b = v[np.arange(len(o)), i], v[np.arange(len(o)), i + 1]
    t = np.clip(a / np.where(np.abs(a - b) < 1e-9, 1e-9, a - b), 0, 1); return o + d * (r[i] + t * (r[1] - r[0]))[:, None]

NB = M.NB; ARM = [*M.FR[:2]]
def weights(P):
    W = M.weights(np.column_stack([P[:, 0], P[:, 1], np.abs(P[:, 2])])); W[:, M.CHEST] += W[:, ARM].sum(1); W[:, ARM] = 0; W[:, M.LOIN] += W[:, M.HR[0]]; W[:, M.HR[0]] = 0; return W / np.maximum(1e-6, W.sum(1, keepdims=True))
RIGID = weights(np.array([[.09, .95, .02]]))
HEADW = np.eye(NB)[M.HEAD_][None]

# ================================================================ building
PARTS = {}
class Piece:
    def __init__(s): s.P, s.N, s.T, s.M, s.W, s.I = [], [], [], [], [], []; s.n = 0
    def add(s, P, N, T, I, mat, wear=0., W=None):
        P = np.asarray(P, float); N = np.asarray(N, float); N = N / np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True)); I = np.asarray(I, int).reshape(-1, 3)
        f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); fl = np.einsum("ij,ij->i", f, N[I].mean(1)) < 0; I = I.copy(); I[fl] = I[fl][:, ::-1]
        s.P.append(P); s.N.append(N); s.T.append(np.asarray(T, float)); s.M.append(np.column_stack([np.broadcast_to(MAT[mat] / 16 if isinstance(mat, str) else mat, len(P)), np.broadcast_to(wear, len(P))]).astype(float))
        w = weights(P) if W is None else np.broadcast_to(W, (len(P), NB)); s.W.append(w); s.I.append(I + s.n); s.n += len(P); return s
    def done(s, name, whole=False, **kw): PARTS[name] = dict(P=np.vstack(s.P), N=np.vstack(s.N), uv=np.vstack(s.T), m=np.vstack(s.M), W=np.vstack(s.W), I=np.vstack(s.I), whole=whole, **kw); return s

def grid_faces(a, b, loop=False):
    I = []
    for i in range(a - 1):
        for j in range(b if loop else b - 1): p, q, r, t = i * b + j, i * b + (j + 1) % b, (i + 1) * b + j, (i + 1) * b + (j + 1) % b; I += [[p, q, r], [q, t, r]]
    return np.array(I)

def sheet(pc, edge, off, thick, nx, ns, mat, wear=0., W=None, rim=None, x_of=None, uvs=None, round_=True):
    """a piece of hide or cloth on his back. edge(s, x01) -> x for the rows; rows run down from the spine:
    s in 0..1 -> arc s*L(x). edge = (x0(s), x1(s), L(u)) functions; u 0..1 back to front"""
    x0, x1, L = edge; u, s = np.linspace(0, 1, nx), np.linspace(0, 1, ns); X0, X1 = np.array([x0(k) for k in s]), np.array([x1(k) for k in s])
    # the arc: march round the barrel at each place along him
    cols = np.linspace(min(X0.min(), X1.min()) - .01, max(X0.max(), X1.max()) + .01, 26); th = np.linspace(np.pi / 2, -.9, 64); TB = []
    for x in cols:
        o = np.array([[x, .74, 0.]]); p = out(np.repeat(o, 64, 0), np.column_stack([np.zeros(64), np.sin(th), np.cos(th)]), off); p[0, 2] = 0; a = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; TB.append((a, p))
    def at(x, a):
        k = np.clip((x - cols[0]) / (cols[1] - cols[0]), 0, len(cols) - 1.001); i = int(k); f = k - i
        g = lambda j: np.array([np.interp(a, TB[j][0], TB[j][1][:, c]) for c in range(3)]); return g(i) * (1 - f) + g(i + 1) * f
    P = np.array([[at(X0[j] + (X1[j] - X0[j]) * uu, s[j] * L(uu)) for j in range(ns)] for uu in u]).reshape(-1, 3); T = np.array([[uu, sj] for uu in u for sj in s])
    n = grad(P); n[np.abs(P[:, 2]) < 1e-5, 2] = 0; idx = np.arange(nx * ns).reshape(nx, ns); rk = np.minimum(np.minimum(np.arange(nx), np.arange(nx)[::-1])[:, None], (ns - 1 - np.arange(ns))[None]).ravel()
    lift = np.where(rk == 0, thick * .35, thick); top = P + n * lift[:, None]; nt = n.copy()
    # normals lean out at the rim
    c = P.reshape(nx, ns, 3); du = np.gradient(c, axis=0); dv = np.gradient(c, axis=1); lean = np.zeros_like(c); lean[0] -= du[0]; lean[-1] += du[-1]; lean[:, -1] += dv[:, -1]; lean = lean.reshape(-1, 3); ln = np.linalg.norm(lean, axis=1); k = ln > 0; nt[k] = nt[k] * .55 + lean[k] / ln[k][:, None]
    ring = np.r_[idx[0, :], idx[1:, -1], idx[-1, ::-1][1:]]
    pc.add(top, nt, T if uvs is None else uvs(P, T), grid_faces(nx, ns), mat, rimd(P, P[ring]), W)
    # the edge down to the skin
    a, b = top[ring], P[ring] - n[ring] * .004; m = lean[ring] / np.maximum(1e-9, np.linalg.norm(lean[ring], axis=1, keepdims=True)); q = len(ring)
    pc.add(np.vstack([a, b]), np.vstack([m, m]), np.vstack([T[ring], T[ring]]), [[i, i + 1, i + q] for i in range(q - 1)] + [[i + 1, i + q + 1, i + q] for i in range(q - 1)], mat, 0, W)
    return lambda uu, ss_: (lambda j: at(np.interp(ss_, s, X0) + (np.interp(ss_, s, X1) - np.interp(ss_, s, X0)) * uu, ss_ * L(uu)))(0)

def strap(pc, pts, off, w, th, mat, n=None, wear=0., W=None, face=None, loop=False, rep=20., proj=True, taper=None):
    """a strap laid along points on the skin: lies on it, w wide, th thick"""
    P = cr(np.array(pts, float), 7 if n is None else n)
    if proj:
        for _ in range(5): P = P - grad(P) * (S(P) - off)[:, None]; P[:, 2] = np.maximum(P[:, 2], 0)
        if abs(pts[0][2]) < 1e-6: P[0, 2] = 0
        if abs(pts[-1][2]) < 1e-6: P[-1, 2] = 0
    N = grad(P) if face is None else np.broadcast_to(np.array(face, float), P.shape).copy(); t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); N -= t * (N * t).sum(1, keepdims=True); N /= np.linalg.norm(N, axis=1, keepdims=True); B = np.cross(t, N)
    if P[0, 2] == 0: N[0, 2] = 0; B[0] = np.cross([0, 0, 1.], N[0])
    if P[-1, 2] == 0: N[-1, 2] = 0; B[-1] = np.cross([0, 0, 1.], N[-1])
    m = len(P); w = np.broadcast_to(np.asarray(w, float), m) if taper is None else np.array([w * taper(i / (m - 1)) for i in range(m)]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    prof = [(-.5, 0, -1, .0), (-.5, .6, -1, .4), (-.36, 1, -.3, 1), (.36, 1, .3, 1), (.5, .6, 1, .4), (.5, 0, 1, .0)]
    V = np.array([P[i] + B[i] * a * w[i] + N[i] * b * th for i in range(m) for a, b, _, _ in prof]); NN = np.array([B[i] * c + N[i] * d for i in range(m) for _, _, c, d in prof]); T = np.array([[L[i] * rep % 1e9, a + .5] for i in range(m) for a, *_ in prof])
    pc.add(V, NN, np.column_stack([T[:, 0] / 32, T[:, 1]]), grid_faces(m, len(prof)), mat, np.clip(np.outer(w, [0, .02, .14, .14, .02, 0]).ravel() * 1.55 / .08, 0, 1), W); return P

def tube(pc, pts, r, mat, sides=7, cr_=5, W=None, wear=1., closed=False, flat=1., axis=None):
    P = np.array(pts, float); P = cr(P, cr_) if cr_ else P
    if closed: P = P[:-1]
    m = len(P); t = (np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0); t /= np.maximum(1e-9, np.linalg.norm(t, axis=1, keepdims=True)); u = np.array(axis if axis is not None else [0.13, .5, .86], float); U = u - t * (t @ u)[:, None]; U /= np.linalg.norm(U, axis=1, keepdims=True); B = np.cross(t, U); r = np.broadcast_to(np.asarray(r, float), m) if not callable(r) else np.array([r(i / (m - 1)) for i in range(m)])
    V, N, T = [], [], []
    for i in range(m):
        for j in range(sides): a = 2 * np.pi * j / sides; d = U[i] * np.cos(a) * flat + B[i] * np.sin(a); V.append(P[i] + d * r[i]); N.append(U[i] * np.cos(a) / flat + B[i] * np.sin(a)); T.append([i / m, j / sides])
    I = grid_faces(m, sides, True)
    if closed: I = np.vstack([I, [[(m - 1) * sides + j, (m - 1) * sides + (j + 1) % sides, j] for j in range(sides)], [[(m - 1) * sides + (j + 1) % sides, (j + 1) % sides, j] for j in range(sides)]])
    else:
        for e, d in ((0, -1), (m - 1, 1)): c = len(V); V.append(P[e]); N.append(t[e] * d); T.append([0, 0]); I = np.vstack([I, [[c, e * sides + j, e * sides + (j + 1) % sides] for j in range(sides)]])
    pc.add(V, N, T, I, mat, wear, W); return P

def ring(pc, c, R, r, n, mat, W=None, sides=6, m=14, sq=1.):
    n = np.array(n, float); n /= np.linalg.norm(n); a = np.cross(n, [0, 1, .01]); a /= np.linalg.norm(a); b = np.cross(n, a); q = np.linspace(0, 2 * np.pi, m + 1); tube(pc, [np.array(c) + a * np.cos(k) * R + b * np.sin(k) * R * sq for k in q], r, mat, sides, 0, W, closed=True, axis=n)

def disc(pc, c, n, R, h, mat, W=None, m=12, wear=1.):
    """a concho, a domed button"""
    c, n = np.array(c, float), np.array(n, float); n /= np.linalg.norm(n); a = np.cross(n, [.1, 1, 0]); a /= np.linalg.norm(a); b = np.cross(n, a); V, N, T, I = [c + n * h], [n], [[.5, .5]], []
    for k, (rr, hh, tilt) in enumerate(((.55, .82, .5), (.9, .4, .9), (1., -.3, 1.4))):
        for j in range(m): q = 2 * np.pi * j / m; d = a * np.cos(q) + b * np.sin(q); V.append(c + d * R * rr + n * h * hh); N.append(n + d * tilt); T.append([.5 + .5 * rr * np.cos(q), .5 + .5 * rr * np.sin(q)])
    for j in range(m): I.append([0, 1 + j, 1 + (j + 1) % m])
    for k in range(2):
        for j in range(m): p, q, r, t = 1 + k * m + j, 1 + k * m + (j + 1) % m, 1 + (k + 1) * m + j, 1 + (k + 1) * m + (j + 1) % m; I += [[p, q, r], [q, t, r]]
    pc.add(V, N, T, I, mat, wear, W)

def halve(v, i):
    """the half at z >= 0, triangles cut on the middle line so the two halves close"""
    V, out, cut = list(v), [], {}
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in cut: t = V[a][2] / (V[a][2] - V[b][2]); p = V[a] + (V[b] - V[a]) * t; p[2] = 0; cut[k] = len(V); V.append(p)
        return cut[k]
    for t in i:
        z = [V[a][2] for a in t]
        if max(z) <= 0: continue
        if min(z) >= 0: out.append(list(t)); continue
        q = []
        for k in range(3):
            a, b = t[k], t[(k + 1) % 3]
            if V[a][2] >= 0: q.append(a)
            if V[a][2] * V[b][2] < 0: q.append(mid(a, b))
        out += [[q[0], q[k], q[k + 1]] for k in range(1, len(q) - 1)]
    return np.array(V), np.array(out)

def solid(pc, f, lo, hi, h, tris, matf, W=RIGID, wearf=None):
    """a block carved from a function: f(x, y, z) < 0 inside. matf(P) -> made of"""
    ax = [np.arange(lo[i], hi[i] + h, h) for i in range(3)]; ax[2] = np.arange(-3, int(hi[2] / h) + 2) * h; X = np.meshgrid(*ax, indexing="ij"); d = f(X[0], X[1], np.abs(X[2])).astype(np.float32)
    v, i, _, _ = marching_cubes(d, 0, spacing=(h,) * 3); v = v + [ax[0][0], ax[1][0], ax[2][0]]; v, i = fast_simplification.simplify(v.astype(np.float32), i.astype(np.int32), target_count=tris); v = v.astype(float); v[:, 2] = np.where(np.abs(v[:, 2]) < h * .5, 0, v[:, 2]); v, i = halve(v, i)
    u, i = np.unique(i, return_inverse=True); i = i.reshape(-1, 3); v = v[u]; e = h * .9; g = lambda p: f(p[:, 0][:, None, None], p[:, 1][:, None, None], np.abs(p[:, 2])[:, None, None]).ravel(); n = np.stack([g(v + np.eye(3)[k] * e) - g(v - np.eye(3)[k] * e) for k in range(3)], 1); n[v[:, 2] == 0, 2] = 0
    c = v[i].mean(1); k = np.array([MAT[q] for q in matf(c)]); key = i * 16 + k[:, None]; q, i = np.unique(key, return_inverse=True); i = i.reshape(-1, 3); v, n, k = v[q // 16], n[q // 16], q % 16
    pc.add(v, n, np.column_stack([(v[:, 0] + .3) / .6, np.clip((v[:, 1] - .7) / .6, 0, 1)]), i, 0, 1 if wearf is None else wearf(v), W); pc.M[-1][:, 0] = k / 16

lin = lambda *k: (lambda s: float(np.interp(s, [q[0] for q in k], [q[1] for q in k])))
def smoothline(*k):
    c = cr(np.array(k, float), 10); return lambda s: float(np.interp(s, c[:, 0], c[:, 1]))
def side(x, y, off):
    """the point of his side over (x, y)"""
    p = out([[x, y, 0.]], [[0, 0, 1.]], off, .3)[0]; return p

def height_solid(pc, mid, drop, wide, back, front, lift, extra, matf, tris, hi=(.235, 1.17, .16), lo=(-.15, .93, 0), k=.010, h=.0034, wearf=None):
    """a seat: under a height mid(x) that falls away to the sides by drop(x) (at the edge), wide(x) half the plan, between back(z) and front, `lift` over the skin"""
    def f(X, Y, Zz):
        shp = np.broadcast(X, Y, Zz).shape; x, z = np.broadcast_to(X, shp), np.broadcast_to(Zz, shp); y = np.broadcast_to(Y, shp); w = np.interp(x, *wide); q = z / w; H = np.interp(x, *mid) - np.interp(x, *drop) * q * q; d = (y - H) * .86
        d = smax(d, z - w, k); d = smax(d, back(z) - x, k); d = smax(d, x - front, k)
        if extra is not None: d = extra(d, x, y, z)
        return smax(d, -(S(np.column_stack([x.ravel(), y.ravel(), z.ravel()])).reshape(shp) - lift), .003)
    solid(pc, f, lo, hi, h, tris, matf, RIGID, wearf)
def curve(*k): c = cr(np.array(k, float), 10); c = c[np.argsort(c[:, 0])]; return c[:, 0], c[:, 1]

def hang(pc, xc, ys, ws, off, th, mat, tilt=0., W=RIGID, n=16, m=7, uv=True):
    """a fender or a leather: lies down the side to its widest, then hangs straight"""
    y = np.linspace(ys[0], ys[1], n); w = np.interp(-y, [-q[0] for q in ws], [q[1] for q in ws]); u = np.linspace(-1, 1, m); P = np.zeros((n, m, 3))
    for i in range(n):
        for j in range(m): x = xc + tilt * (ys[0] - y[i]) + u[j] * w[i]; P[i, j] = [x, y[i], side(x, max(y[i], .52), off)[2]]
    P[:, :, 2] = np.maximum.accumulate(P[:, :, 2], 0); P[:, :, 2] = np.maximum(P[:, :, 2], P[:, m // 2, 2][:, None] - .012)
    N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); N *= np.sign(N[:, :, 2:3] + 1e-9); N /= np.linalg.norm(N, axis=2, keepdims=True); T = np.array([[(j / (m - 1)), i / (n - 1)] for i in range(n) for j in range(m)]); I = grid_faces(n, m); rim = np.zeros((n, m)); rim[0] = rim[-1] = 1; rim[:, 0] = rim[:, -1] = 1
    a, b = (P + N * th * (1 - .6 * rim[..., None])).reshape(-1, 3), (P - N * th * (1 - .6 * rim[..., None])).reshape(-1, 3); pc.add(a, N.reshape(-1, 3), T, I, mat, rimd(a, a[(r := np.r_[(idx := np.arange(n * m).reshape(n, m))[:, 0], idx[-1, 1:], idx[::-1, -1][1:], idx[0, ::-1][1:]])]), W); pc.add(b, -N.reshape(-1, 3), T, I, "trim", 1, W)
    c = P.reshape(-1, 3).mean(0); nn = a[r] - c; nn[:, 2] = 0; q = len(r); pc.add(np.vstack([a[r], b[r]]), np.vstack([nn, nn]), np.vstack([T[r], T[r]]), [[i, i + 1, i + q] for i in range(q - 1)] + [[i + 1, i + q + 1, i + q] for i in range(q - 1)], "trim", 0, W); return P

POINTS = {}
# ================================================================ under it: blankets and cloths
sq = lambda a, b, L, c=.05: (lambda s: a + c * max(0, s - .90) ** 2 * 60 * .1, lambda s: b - c * max(0, s - .90) ** 2 * 60 * .1, lambda u: L)
pc = Piece(); sheet(pc, sq(-.245, .250, .300), .0015, .0085, 22, 22, "wool"); pc.done("pad")
pc = Piece(); sheet(pc, sq(-.245, .150, .360, .06), .0015, .0045, 20, 24, "number"); pc.done("cloth")
pc = Piece(); sheet(pc, (lambda s: -.155 + .05 * s ** 3, lambda s: .185 + .035 * s - .06 * max(0, s - .7) ** 2 * 9, lambda u: .27), .0015, .0065, 18, 16, "wool"); pc.done("numnah")
say("cloths")

# ================================================================ the stock saddle
pc = Piece(); skirt = sheet(pc, (smoothline((0, -.205), (.45, -.214), (.75, -.205), (.90, -.172), (1, -.105)), smoothline((0, .212), (.35, .218), (.62, .205), (.85, .165), (1, .095)), lambda u: .232), .0110, .0075, 26, 20, "hide", 0., RIGID)
sheet(pc, (smoothline((0, -.150), (.4, -.158), (.75, -.140), (1, -.085)), smoothline((0, -.075), (.4, -.070), (.8, -.055), (1, -.060)), lambda u: .150), .0195, .0055, 9, 12, "hide", 0., RIGID)                # the rear housing
sheet(pc, (smoothline((0, -.080), (.4, -.050), (.75, -.010), (1, .055)), smoothline((0, .150), (.4, .150), (.75, .150), (1, .105)), lambda u: .182), .0195, .0060, 16, 14, "hide", 0., RIGID)              # the seat jockey
mid = curve((-.135, 1.090), (-.108, 1.092), (-.090, 1.078), (-.062, 1.040), (-.020, 1.010), (.035, 1.000), (.090, 1.008), (.135, 1.032), (.165, 1.055), (.20, 1.06)); drop = curve((-.135, .062), (-.10, .060), (-.06, .030), (0, .022), (.06, .030), (.12, .045), (.20, .05)); wide = curve((-.14, .118), (-.10, .122), (-.05, .116), (.01, .096), (.06, .076), (.11, .060), (.16, .056), (.21, .056))
def fork(d, x, y, z):
    c, s_ = np.cos(.22), np.sin(.22); u, v = (x - .183) * c + (y - 1.018) * s_, -(x - .183) * s_ + (y - 1.018) * c
    e = lambda cu, cv, cz, a, b, w, n=2.4: ((np.abs(u - cu) / a) ** n + (np.abs(v - cv) / b) ** n + (np.abs(z - cz) / w) ** n) ** (1 / n)
    sw = (e(0, .004, 0, .036, .056, .100, 2.5) - 1) * .036; leg = (e(-.002, -.060, .082, .036, .065, .036, 2.3) - 1) * .034; d = smin(smin(d, sw, .012), leg, .02)
    hx = x - .186 - (y - 1.07) * .22; nek = np.maximum(np.hypot(hx * .92, z) - (.0125 + .010 * np.clip((1.085 - y) / .03, 0, 1) ** 2), np.maximum(y - 1.122, 1.03 - y)); d = smin(d, nek, .010)
    hy = y - 1.123 - (x - .197) * .24; r = np.hypot(x - .199, z * 1.04); cap = (np.sqrt((r / .0265) ** 2 + (hy / .0080) ** 2) - 1) * .0080; return smin(d, cap, .004)
def mw(v):
    q = []
    for x, y, z in v:
        w = np.interp(x, *wide); H = np.interp(x, *mid) - np.interp(x, *drop) * (z / w) ** 2
        q.append("horn" if y > 1.082 and x > .15 else "hide" if x > .150 - .25 * z else "binding" if x < -.080 + 2.2 * z * z and y > H - .016 and y > 1.0 else "seat" if y > H - .010 and z < w * .93 else "hide")
    return q
height_solid(pc, mid, drop, wide, lambda z: -.112 + 2.6 * z * z, .22, .0175, fork, mw, 5200)
for y in (1.081, 1.087, 1.093): ring(pc, [.186 + (y - 1.07) * .22, y, 0], .0142, .0036, [.22, 1, 0], "hide", RIGID)       # the wrap at the foot of the horn
pc.done("western")
def at_skirt(x, y, off=.021): p = side(x, y, off); return p, grad(p[None])[0]
pc = Piece()                                                                    # what shines
for x, y, R in ((-.172, .893, .0135), (-.140, .815, .0135), (.183, .905, .0125), (-.040, .800, .0125), (.150, .800, .0125)): p, n = at_skirt(x, y); disc(pc, p, n, R, .0045, "metal", RIGID)
pc.done("conchos")
pc = Piece()                                                                    # plates on the corners of a parade saddle
for (x, y), a, b in (((-.178, .855), .030, .050), ((.175, .868), .026, .046), ((-.118, .800), .044, .017)):
    c = [[x + a * np.cos(k) * (1 + .12 * np.cos(4 * k)), y + b * np.sin(k) * (1 + .12 * np.cos(4 * k))] for k in np.linspace(0, 2 * np.pi, 21)[:-1]]; p0, n0 = at_skirt(x, y); V = [p0 + n0 * .004]; N = [n0]
    for r_, h_ in ((.55, .0035), (1., .001)):
        for q in c: p, n = at_skirt(x + (q[0] - x) * r_, y + (q[1] - y) * r_); V.append(p + n * h_); N.append(n if r_ < 1 else n + (p - p0) / .03)
    I = [[0, 1 + i, 1 + (i + 1) % 20] for i in range(20)] + [t for i in range(20) for t in ([1 + i, 1 + (i + 1) % 20, 21 + i], [1 + (i + 1) % 20, 21 + (i + 1) % 20, 21 + i])]; T = [[.5, .5]] + [[.5 + (q[0] - x) / .12 * r_, .5 + (q[1] - y) / .12 * r_] for r_ in (.55, 1) for q in c]; pc.add(V, N, T, I, "metal", 1, RIGID)
zz = np.linspace(0, .086, 9)                                                    # and along the cantle's back
V = [[-.119 + 2.6 * z * z, 1.078 - 6.0 * z * z * .72 + d, z] for z in zz for d in (0, -.030)]; pc.add(V, [[-1, .25, V_[2] * 4] for V_ in V], [[z * 5, d] for z in zz for d in (0, .3)], grid_faces(9, 2), "metal", 1, RIGID); pc.done("plates")
pc = Piece()                                                                    # the saddle strings
for x, y in ((-.172, .893), (-.040, .800)):
    for k, l in ((-.004, .125), (.005, .150)): p = side(x + k, y, .024); q = [side(x + k * (1 + 3 * a), y - l * a, .026) for a in (.33, .66, 1)]; tube(pc, [p, *q], .0022, "trim", 4, 3, RIGID)
pc.done("strings")
XC = .078
pc = Piece(); P = hang(pc, XC, (.905, .645), [(.905, .030), (.84, .044), (.77, .058), (.72, .056), (.68, .034), (.645, .020)], .0290, .0032, "hide"); zc = P[-1, 3, 2]
tube(pc, [[XC, .657, zc - .010], [XC, .648, zc + .006], [XC, .639, zc - .010]], .007, "trim", 6, 3, RIGID, flat=2.6, axis=[1, 0, 0]); pc.done("fender")
def stirrup(name, mat, zc, top, W_, H_, r, flat, tread):
    pc = Piece(); L = [(0, 0), (.42, -.02), (.72, -.30), (.95, -.68), (.90, -.95), (.5, -1), (0, -1)]; L = L + [(-a, b) for a, b in L[::-1][1:]]; c = cr(np.array([[0, top + b * H_, zc + a * W_] for a, b in L], float), 3); c[:, 0] = XC if name != "iron_r" else c[:, 0]
    tube(pc, c, r, mat, 7, 0, RIGID, flat=flat, axis=[1, 0, 0], closed=True)
    if tread: V = c[(c[:, 1] < top - .93 * H_)]; tube(pc, V + [0, r * 1.1, 0], r * .8, tread, 5, 0, RIGID, flat=flat * 1.25, axis=[1, 0, 0])
    pc.done(name)
stirrup("stirrup_w", "wood", zc, .640, .043, .092, .0050, 3.6, None); POINTS["foot_w"] = [XC, .640 - .087, zc]
pc = Piece(); c = np.array([XC + .018, .593, zc])                              # covers over the toes
solid(pc, lambda X, Y, Zz: smax(((((X - c[0]) / .058) ** 2 + (np.abs(Y - c[1]) / .058) ** 2.4 + (np.abs(Zz - c[2]) / .050) ** 2.4) ** .45 - 1) * .05, XC - .012 - X, .004), [XC - .03, .52, 0], [XC + .09, .67, zc + .06], .004, 700, lambda v: ["hide"] * len(v)); pc.done("taps")
def belly(x): return [side(x, .80, .006), side(x, .70, .006), side(x, .62, .006), side(x, .56, .006), out([[x, .60, 0]], [[0, -1, .55]], .006)[0], out([[x, .60, 0]], [[0, -1, 0]], .006)[0] * [1, 1, 0]]
pc = Piece(); g = belly(.168); strap(pc, g[1:], .0035, .044, .006, "web", 8, W=None, rep=60); p, n = at_skirt(.168, .712, .010); ring(pc, p, .020, .0032, n, "metal"); strap(pc, [side(.186, .845, .02), side(.178, .78, .012), side(.169, .722, .010)], .0125, .021, .004, "trim", 6); p, n = at_skirt(.187, .850, .022); ring(pc, p, .014, .0028, n, "metal", RIGID); pc.done("cinch")
pc = Piece(); B = [side(.200, .850, .02), side(.27, .812, .01), side(.345, .770, .01), side(.415, .730, .01), [.462, .712, .040], [.472, .706, 0]]; strap(pc, B, .0045, .026, .0045, "hide", 8, W=M.weights); PARTS.pop("x", 0)
E_ = pc.W[-1] = M.weights(pc.P[-1]); p = side(.415, .730, .006); disc(pc, p + grad(p[None])[0] * .006, grad(p[None])[0], .014, .005, "metal", M.weights(p[None])); disc(pc, [.482, .706, 0], [1, 0, 0], .016, .005, "metal", M.weights(np.array([[.47, .706, 0.]]))) ; pc.done("breast")
say("stock saddle", {k: len(v["I"]) for k, v in PARTS.items()})

# ================================================================ the English saddle, the race saddle, the bareback pad
def flat_saddle(name, mid, drop, wide, back, front, flap, lift, tris):
    pc = Piece()
    if flap: sheet(pc, flap, .0085, .0065, 14, 18, "hide", 0., RIGID)
    height_solid(pc, mid, drop, wide, back, front, lift, None, lambda v: ["seat" if y > np.interp(x, *mid) - np.interp(x, *drop) * (z / np.interp(x, *wide)) ** 2 - .012 else "hide" for x, y, z in v], tris, hi=(.24, 1.09, .14), k=.012, h=.0032); pc.done(name)
flat_saddle("english", curve((-.11, 1.030), (-.085, 1.034), (-.055, 1.020), (-.01, 1.000), (.05, .992), (.11, 1.000), (.155, 1.018), (.19, 1.034), (.22, 1.03)), curve((-.11, .045), (-.05, .030), (.03, .030), (.10, .045), (.2, .075)), curve((-.12, .085), (-.08, .104), (-.04, .108), (.02, .088), (.08, .062), (.14, .048), (.22, .046)), lambda z: -.098 + 3.5 * z * z, .208,
    (smoothline((0, -.045), (.35, -.020), (.65, .020), (.88, .052), (1, .100)), smoothline((0, .150), (.3, .175), (.55, .215), (.8, .225), (1, .165)), lambda u: .330), .012, 2600)
flat_saddle("race", curve((-.075, 1.000), (-.055, .998), (-.02, .985), (.04, .980), (.10, .984), (.15, .998), (.185, 1.010)), curve((-.07, .025), (0, .022), (.08, .03), (.18, .05)), curve((-.08, .050), (-.045, .066), (0, .062), (.06, .046), (.12, .036), (.19, .034)), lambda z: -.062 + 4 * z * z, .178,
    (smoothline((0, -.030), (.4, .010), (.75, .070), (1, .115)), smoothline((0, .150), (.4, .180), (.75, .195), (1, .165)), lambda u: .215), .010, 1500)
for nm, x, y0, y1, off, zmin in (("leather_e", .108, .90, .655, .024, 0), ("leather_r", .128, .93, .800, .020, 0)):
    pc = Piece(); P = hang(pc, x, (y0, y1), [(y0, .0085), (y1, .0085)], off, .0018, "trim", n=12, m=3); zc = P[-1, 1, 2]; p = P[0, 1] + [0, -.10 if nm == "leather_e" else -.05, .004]; pc.done(nm); XC = x
    stirrup("iron_e" if nm == "leather_e" else "iron_j", "metal", zc, y1 + .003, .038, .076, .0036, 1.7, "rubber"); POINTS["foot_e" if nm == "leather_e" else "foot_r"] = [x, y1 - .070, zc]
pc = Piece(); strap(pc, belly(.160), .0045, .046, .006, "trim", 8, rep=60); pc.done("girth")
pc = Piece(); strap(pc, [[.120, .985, 0], *[side(.120, y, .012) for y in (.95, .90)], *belly(.128)], .0145, .030, .003, "web", 7, rep=60); pc.done("surcingle")
pc = Piece(); sheet(pc, (smoothline((0, -.105), (.6, -.085), (1, -.02)), smoothline((0, .170), (.6, .180), (1, .14)), lambda u: .20), .0015, .0150, 16, 14, "fleece"); tube(pc, [[.150, .985, .035], [.158, 1.010, .025], [.160, 1.016, 0]], .006, "trim", 6, 4, RIGID); pc.done("bareback")
say("flat saddles")

# ================================================================ on the head
hp = M.hp
def hs(t, v, off=.004): x, y = hp(t, v); return side(x, y, off)
def h0(t, v): return [*hp(t, v), 0]
def head(pc, pts, w, th, mat, off=.0028, n=7, rep=60): strap(pc, pts, off, w, th, mat, n, W=HEADW, rep=rep)
CHEEK = [h0(-.030, .03), hs(-.022, -.045), hs(.030, -.130), hs(.16, -.185), hs(.36, -.205), hs(.58, -.200), hs(.760, -.186)]
THROAT = [hs(.012, -.115), hs(.045, -.22), hs(.085, -.34), h0(.150, -.460)]
BROW = [hs(.075, -.165), hs(.118, -.080), hs(.142, .010), h0(.150, .060)]
def bit(pc, west):
    p = hs(.775, -.183, .006); n = grad(p[None])[0]
    if west:
        disc(pc, p + n * .004, n, .0135, .0035, "metal", HEADW); k = lambda t, v, z: np.array([*hp(t, v), p[2] + z]); tube(pc, [p + [*(M.HX * -.018 + M.HU * .014), .004], p + [0, 0, .005], k(.80, -.24, .008), k(.795, -.31, .012), k(.835, -.385, .014)], np.linspace(.0040, .0028, 21), "metal", 6, 5, HEADW); q = k(.835, -.392, .014); ring(pc, q, .0075, .0018, [0, .3, 1], "metal", HEADW); POINTS["bit_w"] = q.tolist(); strap(pc, [p, [*hp(.752, -.245), .030], [*hp(.742, -.285), .016], h0(.740, -.295)], .003, .010, .0025, "trim", 5, W=HEADW)
    else: ring(pc, p + n * .002, .0165, .0026, n, "metal", HEADW, m=16); POINTS["bit_r"] = (p + n * .002).tolist()
    tube(pc, [p, [*hp(.79, -.180), 0]], .0035, "metal", 5, 2, HEADW)
pc = Piece(); head(pc, CHEEK, .0135, .0030, "hide"); head(pc, BROW, .0140, .0032, "hide", .0045); head(pc, THROAT, .0085, .0025, "hide"); bit(pc, True)
for q in ((.092, -.152), (.70, -.192)): p = hs(*q, .008); disc(pc, p, grad(p[None])[0], .0095, .0035, "metal", HEADW)
pc.done("bridle_west")
pc = Piece()
for a, b in ((.10, .30), (.42, .68)): head(pc, [hs(a, -.20 + .02 * (a < .2)), hs((a + b) / 2, -.205), hs(b, -.199)], .0125, .0030, "metal", .0058, 4)
head(pc, [hs(.118, -.080), hs(.142, .010), h0(.150, .060)], .0130, .0030, "metal", .0078, 4); pc.done("bridle_silver")
NOSE = lambda t: [h0(t - .02, .02), hs(t - .015, -.03), hs(t, -.10), hs(t + .02, -.18), hs(t + .03, -.25), h0(t + .035, -.30)]
pc = Piece(); head(pc, CHEEK, .0115, .0028, "hide"); head(pc, BROW, .0120, .0030, "trim", .0045); head(pc, THROAT, .0080, .0022, "hide"); head(pc, NOSE(.50), .0135, .0030, "hide", .0045); head(pc, [hs(.03, -.150, .004), hs(.16, -.225), hs(.34, -.245), hs(.51, -.215)], .0075, .0020, "hide"); bit(pc, False); pc.done("bridle_race")
pc = Piece(); head(pc, NOSE(.50), .0170, .0035, "web", .0035); head(pc, [h0(-.030, .03), hs(-.022, -.045), hs(.030, -.130), hs(.16, -.200), hs(.34, -.220), hs(.51, -.215)], .0160, .0035, "web"); head(pc, THROAT, .0140, .0030, "web"); q = hs(.515, -.215, .008); ring(pc, q, .0125, .0022, grad(q[None])[0], "metal", HEADW); c = np.array(h0(.54, -.325)); ring(pc, c, .0125, .0022, [0, 0, 1], "metal", HEADW); POINTS["chin"] = c.tolist(); pc.done("halter")
E3 = np.array([*M.EYE, side(*M.EYE, 0)[2] - .006]); hx = np.array([*M.HX, 0])
def hood(X, Y, Zz):
    shp = np.broadcast(X, Y, Zz).shape; P = np.column_stack([np.broadcast_to(a, shp).ravel() for a in (X, Y, Zz)]); d = S(P); t, v = M.head_tv(P); r = np.maximum(np.maximum(.035 + .10 * np.clip(-v, 0, 1) - t, t - .60 + .30 * np.clip(-v - .05, 0, 1)), -.33 - v) * M.HL; r = np.maximum(r, .100 * M.HL - np.hypot(t - .298, v + .083) * M.HL); r = np.maximum(r, .105 * M.HL - np.hypot(t - .035, v + .02) * M.HL); shell = np.maximum(np.abs(d - .0045) - .0028, r)
    q = P - E3; R = np.linalg.norm(q * [1, 1, .9], axis=1); cup = np.maximum(np.maximum(np.abs(R - .040) - .0024, q @ hx + .002 - .10 * q[:, 1]), .001 - d); return np.minimum(shell, cup).reshape(shp)
pc = Piece(); solid(pc, hood, [M.HEADBOX[0][0] + .06, M.HEADBOX[0][1] + .1, 0], [M.HEADBOX[1][0] - .03, M.HEADBOX[1][1] - .02, .125], .0026, 2600, lambda v: ["wool" if np.linalg.norm((p - E3) * [1, 1, .9]) > .0445 or p[2] < E3[2] - .01 else "trim" for p in v], HEADW); pc.done("blinkers")
say("head", {k: len(v["I"]) for k, v in PARTS.items()})

# ================================================================ write
def norm4(W): o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w /= w.sum(1, keepdims=True); b = np.round(w * 255).astype(int); b[:, 0] += 255 - b.sum(1); return o.astype(np.uint8), b.astype(np.uint8)
def pt(p, W=None): p = np.asarray(p, float); b, w = norm4(weights(p[None] * [1, 1, 1]) if W is None else W); return dict(p=p.round(5).tolist(), b=b[0].tolist(), w=(w[0] / 255).round(4).tolist())
crest = lambda x, up=.006: out([[x, .80, 0]], [[0, 1, 0]], up, .60)[0]
Q = {k: pt(v, HEADW if k in ("bit_w", "bit_r", "chin") else RIGID) for k, v in POINTS.items()}
Q.update(seat_w=pt([.030, 1.000, 0], RIGID), seat_e=pt([.030, .994, 0], RIGID), seat_r=pt([.030, .981, 0], RIGID), seat_b=pt(crest(.075), RIGID), horn=pt([.245, 1.130, 0], RIGID))
for i, x in enumerate((.335, .42, .50, .58)): c = crest(x); n = side(x, c[1] - (.045, .06, .085, .13)[i], .010); Q["neck%d" % i] = pt(n); Q["crest%d" % i] = pt(c)
# the side of his neck and shoulder as a net of places: a rein lies on it and never goes through it (z 0: past the edge of him)
RN = []
for x in np.linspace(.24, .66, 7):
    y1 = crest(x, 0)[1]; ys = np.arange(y1, .55, -.012); inn = S(np.column_stack([np.full(len(ys), x), ys, np.zeros(len(ys))])) < 0; y0 = max(.62, ys[np.argmax(~inn[2:]) + 1] if (~inn[2:]).any() else .62)
    RN += [[x, y1 + .02, 0], [x, y0 - .03, 0]] + [list(side(x, y, .004)) for y in [y1 - .009, *np.linspace(y1 - .030, y0 + .02, 5)]]
for i, p in enumerate(RN): Q["net%d" % i] = pt(p)
POINTS = Q
head_, blob = {"name": "horse_tack", "parts": [], "points": POINTS}, b""
for nm, q in PARTS.items():
    P = q["P"]; si, sw = norm4(q["W"]); lo, sz = P.min(0), np.maximum(np.ptp(P, 0), 1e-6); e = {"name": nm, "n": len(P), "tri": len(q["I"]), "lo": lo.round(6).tolist(), "size": sz.round(6).tolist(), "at": {}}
    if len(P) > 65535: raise SystemExit("too many corners " + nm)
    for k, a in (("p", np.round((P - lo) / sz * 65535).astype("<u2")), ("n", np.round(np.clip(q["N"], -1, 1) * 127).astype("i1")), ("t", np.round(np.clip(q["uv"], 0, 1) * 65535).astype("<u2")), ("b", si), ("w", sw), ("i", q["I"].astype("<u2")), ("s", np.round(np.clip(q["m"], 0, 1) * 255).astype(np.uint8))):
        while len(blob) % 4: blob += b"\0"
        e["at"][k] = len(blob); blob += a.tobytes()
    head_["parts"].append(e)
h = json.dumps(head_, separators=(",", ":")).encode(); h += b" " * (-len(h) % 4); open(OUT + "/horse_tack.bin", "wb").write(struct.pack("<I", len(h)) + h + blob); say("written", (len(h) + len(blob)) // 1024, "KB", POINTS)

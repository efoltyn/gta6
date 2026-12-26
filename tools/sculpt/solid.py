"""tools/sculpt/solid.py: an animal as one solid.

A body is a distance field on a grid (half of it: the animal is mirrored in
z = 0). Parts are SWEEPS (sections along a line: a top and a bottom point, a
half width, how square it is) and LUMPS (muscles, bones: ellipsoids and
capsules), joined softly. Units: the height at the withers = 1.
x forward, y up, z to the animal's right.
"""
import numpy as np
F = np.float32


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def cr(P, n):
    """Catmull-Rom through rows, n steps to a span."""
    P = np.asarray(P, float)
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
        for t in np.arange(n) / n:
            v = .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)
            out.append(v)
    out.append(P[-1])
    return np.array(out)


class Grid:
    def __init__(s, lo, hi, h):
        s.lo, s.h = np.array(lo, float), h
        s.n = [int(np.ceil((b - a) / h)) + 1 for a, b in zip(lo, hi)]
        s.ax = [lo[i] + h * np.arange(s.n[i]) for i in range(3)]
        s.d = np.full(s.n, .5, F)

    def box(s, lo, hi):
        sl = []
        for i in range(3):
            a = max(0, int(np.floor((lo[i] - s.lo[i]) / s.h))); b = min(s.n[i], int(np.ceil((hi[i] - s.lo[i]) / s.h)) + 1)
            if a >= b: return None
            sl.append(slice(a, b))
        return tuple(sl)

    def pts(s, sl):
        return np.meshgrid(*[s.ax[i][sl[i]].astype(F) for i in range(3)], indexing="ij", sparse=False)

    def put(s, f, lo, hi, k, op="add"):
        m = .03 + 2 * k
        sl = s.box([a - m for a in lo], [b + m for b in hi])
        if sl is None: return
        d = f(*s.pts(sl)).astype(F)
        s.d[sl] = smin(s.d[sl], d, k) if op == "add" else smax(s.d[sl], -d, k)


    def has(s, x, y):
        i, j = (x - s.lo[0]) / s.h, (y - s.lo[1]) / s.h
        return 4 < i < s.n[0] - 5 and 4 < j < s.n[1] - 5

    def soften(s, sigma, where):
        """the fat and skin over the muscle: sigma in units, where(x, y) 0..1"""
        from scipy.ndimage import gaussian_filter
        D = np.concatenate([s.d[:, :, 16:0:-1], s.d], 2) if s.lo[2] == 0 else s.d
        B = gaussian_filter(D, sigma / s.h)[:, :, -s.n[2]:]
        X, Y = np.meshgrid(s.ax[0], s.ax[1], indexing="ij"); w = where(X, Y)[..., None].astype(F)
        s.d = s.d * (1 - w) + B * w

    # ---- muscles laid in the skin: (x, y) on the side, how far they rise
    def skin(s, x, y):
        i, j = (x - s.lo[0]) / s.h, (y - s.lo[1]) / s.h
        a, b = int(i), int(j); f, g = i - a, j - b
        c = s.d[a, b] * (1 - f) * (1 - g) + s.d[a + 1, b] * f * (1 - g) + s.d[a, b + 1] * (1 - f) * g + s.d[a + 1, b + 1] * f * g
        k = np.nonzero(c < 0)[0]
        if not len(k): return s.lo[2], np.array([0, 0, 1.])
        k = k[-1]; z = k + c[k] / (c[k] - c[k + 1]) if k + 1 < len(c) else k
        q = 3; z0 = min(max(int(z), q), s.n[2] - q - 1); a = min(max(a, q), s.n[0] - q - 1); b = min(max(b, q), s.n[1] - q - 1)
        n = np.array([s.d[a + q, b, z0] - s.d[a - q, b, z0], s.d[a, b + q, z0] - s.d[a, b - q, z0], s.d[a, b, z0 + q] - s.d[a, b, z0 - q]], float)
        n[2] = max(n[2], .35 * np.linalg.norm(n) + 1e-9)
        return s.lo[2] + z * s.h, n / np.linalg.norm(n)

    def swell(s, x, y, r, rise, rot=0., k=.016, cut=False):
        """an ellipsoid (along, across, thick) in the skin at x, y, turned by rot"""
        if not s.has(x, y): return
        z, n = s.skin(x, y); r = np.array([r[0], r[1], r[2]], float)
        a = np.array([np.cos(np.radians(rot)), np.sin(np.radians(rot)), 0]); a -= n * (a @ n); a /= np.linalg.norm(a)
        M = np.stack([a, np.cross(n, a), n]); c = np.array([x, y, z]) + n * (r[2] - rise if cut else rise - r[2])
        def f(X, Y, Z):
            X, Y, Z = X - c[0], Y - c[1], Z - c[2]
            p = [M[i, 0] * X + M[i, 1] * Y + M[i, 2] * Z for i in range(3)]
            k0 = np.sqrt(sum((p[i] / r[i]) ** 2 for i in range(3))); k1 = np.sqrt(sum((p[i] / r[i] ** 2) ** 2 for i in range(3)))
            return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        e = np.sqrt(((M.T * r) ** 2).sum(1)); s.put(f, list(c - e), list(c + e), k, "cut" if cut else "add")

    def cord(s, P, r, rise, k=.012, cut=False):
        """a cord in the skin through points of the side"""
        r = np.broadcast_to(np.asarray(r, float), (len(P),)); q = np.broadcast_to(np.asarray(rise, float), (len(P),)); Q = []
        if not all(s.has(*p) for p in P): return
        for (x, y), R, e in zip(P, r, q):
            z, n = s.skin(x, y); c = np.array([x, y, z]) + n * (R - e if cut else e - R); c[2] = max(c[2], 0); Q.append(c)
        f = rope(Q, r); s.put(f[0], f[1], f[2], k, "cut" if cut else "add")


def section(u, v, ut, ub, w, nt, nb, past=None):
    """distance (about) to a section: u up from its widest level, v sideways"""
    n = np.where(u > 0, nt, nb); a = np.where(u > 0, ut, ub)
    q = (np.abs(u) / a) ** n + (np.abs(v) / w) ** n
    k = np.maximum(q, 1e-6) ** (1 / n)
    r = np.hypot(u, v); R = np.where(k > 1e-3, r / k, np.minimum(a, w))
    if past is not None: k = np.sqrt(k * k + (past / np.minimum(np.minimum(ut, ub), w)) ** 2)      # beyond an end: a dome
    return (k - 1) * R


class Sweep:
    """rows: xt yt  xb yb  w  f  nt  nb  (zc)   top, bottom, half width, the
    widest level (0 at the bottom, 1 at the top), squareness above and below"""
    def __init__(s, rows, n=6, zc=0., cap=1.):
        R = cr(rows, n); s.R = R; s.cap = cap
        s.T, s.B, s.w, s.f, s.nt, s.nb = R[:, 0:2], R[:, 2:4], R[:, 4], R[:, 5], R[:, 6], R[:, 7]
        s.z = R[:, 8] if R.shape[1] > 8 else np.full(len(R), zc)
        s.C = s.B + (s.T - s.B) * s.f[:, None]
        s.H = np.hypot(*(s.T - s.B).T); s.U = (s.T - s.B) / s.H[:, None]
        s.ut, s.ub = s.H * (1 - s.f), s.H * s.f
        s.M = s.B + (s.T - s.B) * .5

    def bounds(s):
        P = np.vstack([s.T, s.B]); return [P[:, 0].min(), P[:, 1].min(), (s.z - s.w).min()], [P[:, 0].max(), P[:, 1].max(), (s.z + s.w).max()]

    def param(s, x, y):
        """where along the sweep the plane point lies: index i and share f, and
        how far past an end it is"""
        # the slab between two neighbouring sections that holds the point
        best = np.full(x.shape, 1e9); I = np.zeros(x.shape, np.int32); G = np.zeros(x.shape); E = np.zeros(x.shape)
        n = len(s.C)
        for i in range(n - 1):
            na = np.array([s.U[i][1], -s.U[i][0]]); nb_ = np.array([s.U[i + 1][1], -s.U[i + 1][0]])
            if np.dot(na, s.M[i + 1] - s.M[i]) < 0: na = -na
            if np.dot(nb_, s.M[i + 1] - s.M[i]) < 0: nb_ = -nb_
            a = (x - s.M[i][0]) * na[0] + (y - s.M[i][1]) * na[1]
            b = -((x - s.M[i + 1][0]) * nb_[0] + (y - s.M[i + 1][1]) * nb_[1])
            t = a / np.where(np.abs(a + b) < 1e-9, 1e-9, a + b)
            inside = (a >= 0) & (b >= 0)
            mx, my = s.M[i] * .5 + s.M[i + 1] * .5
            dist = np.where(inside, 0, 1) * 10 + np.hypot(x - mx, y - my)
            ok = inside & (dist < best)
            I[ok] = i; G[ok] = t[ok]; best[ok] = dist[ok]
            if i == 0:
                o = (a < 0) & (best > 1e8); E[o] = -a[o]; I[o] = 0; G[o] = 0; best[o] = 9e7
            if i == n - 2:
                o = (b < 0) & (a >= 0) & (best > 8e7); E[o] = -b[o]; I[o] = i; G[o] = 1; best[o] = 8e7
        return I, G, E

    def __call__(s, x, y, z):
        P, Q = x[:, :, 0], y[:, :, 0]                      # the plane; z runs along the third axis
        I, G, E = s.param(P, Q)
        L = lambda a: (a[I] * (1 - G) + a[np.minimum(I + 1, len(a) - 1)] * G)[..., None]
        cx, cy, ux, uy = L(s.C[:, 0]), L(s.C[:, 1]), L(s.U[:, 0]), L(s.U[:, 1])
        u = (x - cx) * ux + (y - cy) * uy
        return section(u, z - L(s.z), L(s.ut), L(s.ub), L(s.w), L(s.nt), L(s.nb), E[..., None] / s.cap)


class Column:
    """a leg cut level: rows  y  front  back  w  zc  n   (top to bottom)"""
    def __init__(s, rows, n=6):
        s.R = cr(rows, n); s.R = s.R[np.argsort(s.R[:, 0])]

    def bounds(s):
        R = s.R; return [R[:, 2].min(), R[0, 0], (R[:, 4] - R[:, 3]).min()], [R[:, 1].max(), R[-1, 0], (R[:, 4] + R[:, 3]).max()]

    def at(s, y):
        return [np.interp(y, s.R[:, 0], s.R[:, i]) for i in range(1, 6)]

    def __call__(s, x, y, z):
        yy = y[0, :, 0]; f, b, w, c, n = [v[None, :, None] for v in s.at(yy)]
        a = (f - b) / 2; d = section(x - (f + b) / 2, z - c, a, a, w, n, n)
        # a slanting front or back is nearer than it looks along the level
        df = np.gradient((f + b).ravel() / 2, yy) if len(yy) > 1 else np.zeros(1)
        d = d / np.sqrt(1 + df[None, :, None] ** 2)
        lo, hi = s.R[0, 0], s.R[-1, 0]; e = np.maximum(lo - y, y - hi)
        return np.where(e > 0, np.hypot(np.maximum(d, 0), e), np.maximum(d, e))


def lump(c, r, rot=0., yaw=0., tilt=0.):
    """an ellipsoid: centre, radii (along, up, across), turned in the side plane, then about y, then rolled"""
    a, b, t = np.radians([rot, yaw, tilt])
    Rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
    Ry = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    Rx = np.array([[1, 0, 0], [0, np.cos(t), -np.sin(t)], [0, np.sin(t), np.cos(t)]])
    M = (Ry @ Rz @ Rx).T; c = np.array(c, float); r = np.array(r, float); R = r.max()
    def f(x, y, z):
        X, Y, Z = x - c[0], y - c[1], z - c[2]
        p = [M[i, 0] * X + M[i, 1] * Y + M[i, 2] * Z for i in range(3)]
        k0 = np.sqrt(sum((p[i] / r[i]) ** 2 for i in range(3))); k1 = np.sqrt(sum((p[i] / r[i] ** 2) ** 2 for i in range(3)))
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    ext = np.sqrt(((M.T * r) ** 2).sum(1))
    return f, list(c - ext), list(c + ext)


def rope(P, R):
    """a cord through points with radii at them"""
    P = np.asarray(P, float); R = np.broadcast_to(np.asarray(R, float), (len(P),))
    Q = cr(np.column_stack([P, R]), 5) if len(P) > 2 else np.column_stack([P, R])
    def f(x, y, z):
        d = None
        for a, b in zip(Q[:-1], Q[1:]):
            e = b[:3] - a[:3]; l2 = max(1e-12, e @ e)
            t = np.clip(((x - a[0]) * e[0] + (y - a[1]) * e[1] + (z - a[2]) * e[2]) / l2, 0, 1)
            q = np.sqrt((x - a[0] - e[0] * t) ** 2 + (y - a[1] - e[1] * t) ** 2 + (z - a[2] - e[2] * t) ** 2) - (a[3] + (b[3] - a[3]) * t)
            d = q if d is None else np.minimum(d, q)
        return d
    r = R.max(); return f, list(P.min(0) - r), list(P.max(0) + r)


def views(G, path, scale=1):
    """what the solid looks like from the side, the front, behind and above"""
    from PIL import Image
    d = np.concatenate([G.d[:, :, :0:-1], G.d], 2) if abs(G.lo[2]) < 1e-9 else G.d
    gx, gy, gz = np.gradient(d)
    L = np.array([-.35, .75, .56])
    def look(axis, rev):
        D = np.flip(d, axis) if rev else d; hit = D < 0; i = hit.argmax(axis); any_ = hit.any(axis)
        t = lambda g: np.take_along_axis(np.flip(g, axis) if rev else g, np.expand_dims(i, axis), axis).squeeze(axis)
        N = np.stack([t(gx), t(gy), t(gz)], -1); N /= np.maximum(1e-9, np.linalg.norm(N, axis=-1, keepdims=True)); return N, any_
    out = []
    for axis, rev, tr in ((2, True, 0), (0, True, 1), (0, False, 2), (1, True, 3)):
        N, a = look(axis, rev)
        if tr == 0: l = np.array([.35, .7, .62]); im = N
        elif tr == 1: l = np.array([.62, .7, .35]); im = N
        elif tr == 2: l = np.array([-.62, .7, .35]); im = N
        else: l = np.array([.3, .85, .4]); im = N
        s = np.clip((im @ l) / np.linalg.norm(l), 0, 1); g = np.where(a, 40 + 200 * s ** 1.1, 24).astype(np.uint8)
        g = g.T[::-1] if tr != 3 else g.T
        if tr == 1: g = g if True else g
        if tr in (1, 2): g = g if g.shape[1] == d.shape[2] else np.rot90(g)
        out.append(Image.fromarray(g))
    H = max(o.height for o in out[:3]); W = sum(o.width for o in out[:3]) + 30
    im = Image.new("L", (W, H + out[3].height + 10), 24); x = 0
    for o in out[:3]: im.paste(o, (x, H - o.height)); x += o.width + 15
    im.paste(out[3], (0, H + 10)); im.save(path)

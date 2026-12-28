#!/usr/bin/env python3
"""tools/shoes/build-pack.py: REAL SHOES. Photographed shoes, made small enough for a phone.

The shoes are Google Scanned Objects (CC BY 4.0, assets/LICENSES.md): each a mesh of some
25,000 triangles and a 4096 picture. For each shoe in SHOES this
  1. fetches the scan (once, into --cache),
  2. drops what cannot be seen from outside (the far inside of the toe),
  3. reduces it to TRIS triangles and unwraps it anew,
  4. bakes the photograph into one 512 tile, with the light that does not reach the
     inside, under the laces and between the welt and the ground,
  5. paints out maker's marks (`marks`: boxes in metres; what is in one is filled from
     the leather round it) and dyes the colourways (`dye`),
  6. makes the foot in it (`foot`: a skin over the opening, for the wearer's ankle),
  7. writes assets/shoes/pack.bin and the sheet, shoes.jpg (2048) and shoes-s.jpg (1024).
The game's side is src/entities/shoepack.js.

  pip install numpy pillow scipy opencv-python-headless trimesh embreex xatlas fast-simplification meshoptimizer
  python3 tools/shoes/build-pack.py [--cache DIR] [--only id,id] [--look DIR]
"""
import argparse, ctypes, io, json, os, struct, sys, urllib.request, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np, cv2, trimesh, xatlas, fast_simplification, meshoptimizer._loader
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d, median_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from trimesh.ray.ray_pyembree import RayMeshIntersector

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..", "..")
URL = "https://fuel.gazebosim.org/1.0/GoogleResearch/models/%s.zip"
TRIS, SHELF, TILE, COLS = 1150, 460, 512, 4

# ---------------------------------------------------------------- the colourways
def lin(h): return np.array([(h >> 16 & 255), (h >> 8 & 255), (h & 255)], np.float32) / 255
def lum(c): return c @ np.array([0.30, 0.59, 0.11], np.float32)
def sat(c): return (c.max(-1) - c.min(-1)) / np.maximum(c.max(-1), 1e-3)
def hue(c):
    return cv2.cvtColor((np.clip(c, 0, 1)[None] * 255).astype(np.uint8), cv2.COLOR_RGB2HSV)[0][:, 0].astype(np.float32) * 2
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def onto(c, w, hexv, base, gain=1.0):
    """dye: the cloth's own light and dark, on another colour"""
    k = (lum(c) / base)[:, None] ** gain
    return c * (1 - w[:, None]) + np.clip(lin(hexv)[None] * k, 0, 1) * w[:, None]

def dye_black_oxford(c, p):
    warm = ss(0.35, 0.60, sat(c)) * (hue(c) < 45)                 # orange sole and laces
    c = onto(c, warm, 0x231a15, 0.62)
    return onto(c, 1 - warm, 0x26211f, 0.42, 1.25)
def dye_wheat(c, p):
    red = ss(0.12, 0.4, sat(c)) * ((hue(c) < 24) | (hue(c) > 330))
    c = onto(c, red, 0xb98046, 0.34, 0.9)
    sole = ss(0.50, 0.7, lum(c)) * (sat(c) < 0.25) * (p[:, 1] < 0.034 + 0.022 * ss(0.05, 0.13, p[:, 2]))      # a tan cup sole, not a white one
    return onto(c, sole, 0xb79a72, 0.9)
def dye_highs(c, p):
    # two mints on the scan: the overlays (the stronger) go red, the panels white, the edge of the sole and what is grey stay.
    # (Which of the two a point is, its neighbours within a few millimetres decide, so the edge is an edge.)
    j = np.arange(0, len(p), 3); q = sat(c)[j]; _, i = cKDTree(p[j]).query(p, k=60, workers=-1); m = np.median(q[i], 1); x, y, z = p.T
    at = 0.19 + 0.05 * ((z > 0.052) & (z < 0.098) & (np.abs(x) < 0.034) & (y > 0.046)); at = np.where((np.abs(x - 0.002) < 0.026) & (y > 0.088) & (z > -0.062) & (z < 0.01), 0.9, at)
    k = 1 - ss(at - 0.006, at + 0.006, m); w = np.ones(len(c)); cloth = (lum(c) > 0.22) & (m > 0.07) & (y > 0.024)
    red = onto(c, w, 0x9c0c14, 0.64, 1.25); white = onto(c, w, 0xe4e2dc, 0.80, 1.1)
    return np.where(cloth[:, None], red * (1 - k[:, None]) + white * k[:, None], c)
def dye_noir(c, p): return onto(c, ss(0.05, 0.13, sat(c)) * ((hue(c) > 285) | (hue(c) < 20)) * (lum(c) > 0.06), 0x191a1c, 0.7)
def dye_blackcanvas(c, p):
    # above the stripe round the sole
    line = np.interp(p[:, 2], [-0.145, -0.08, 0.0, 0.06, 0.10, 0.125, 0.145], [0.0368, 0.0330, 0.0298, 0.0290, 0.0345, 0.0405, 0.0460])
    return onto(c, ss(0.0, 0.0012, p[:, 1] - line), 0x1d1d20, 0.80, 1.5)
def dye_bluerunner(c, p): return onto(c, ss(0.22, 0.36, sat(c)) * ((hue(c) < 30) | (hue(c) > 330)), 0x1c56c4, 0.42, 1.0)
def dye_blackslip(c, p): return onto(c, ss(0.16, 0.30, sat(c)) * ((hue(c) < 34) | (hue(c) > 330)), 0x1e1e21, 0.28, 1.0)
def dye_blackheel(c, p): return onto(c, ss(0.10, 0.25, sat(c)) * (hue(c) > 280) * (hue(c) < 350), 0x1b1a1d, 0.20, 1.0)
def dye_none(c, p): return c

# ---------------------------------------------------------------- what is taken in
# marks: [x0,x1, y0,y1, z0,z1] in metres, on the shoe as it stands (toe +z, big toe +x)
SHOES = [
  dict(id="court",   src="Reebok_SH_NEWPORT_LOW"),
  dict(id="highs",   src="Reebok_CL_DIBELLO_II", dye=dye_highs),
  dict(id="blackhi", src="Reebok_FS_HI_MINI", dye=dye_noir),
  dict(id="runner",  src="LEUCIPPUS_ADIPURE"),
  dict(id="canvas",  src="Mens_Striper_Sneaker_in_White_rnp8HUli59Y"),
  dict(id="slipon",  src="Timberland_Mens_Earthkeepers_Casco_Bay_Canvas_SlipOn"),
  dict(id="deck",    src="Mens_Authentic_Original_Boat_Shoe_in_Navy_Leather_NHHQddDLQys"),
  dict(id="penny",   src="Mens_Gold_Cup_ASV_Capetown_Penny_Loafer_in_Black_GkQBKqABeQN"),
  dict(id="tassel",  src="Mens_Tremont_Kiltie_Tassel_Loafer_in_Black_Amaretto"),
  dict(id="oxford",  src="Great_Jones_Wingtip", dye=dye_black_oxford),
  dict(id="wingtip", src="Great_Jones_Wingtip"),
  dict(id="chukka",  src="Timberland_Mens_Earthkeepers_Stormbuck_Chukka"),
  dict(id="wheat",   src="Timberland_Mens_Earthkeepers_Newmarket_6Inch_Cupsole_Boot", dye=dye_wheat),
  dict(id="lace",    src="MARTIN_WEDGE_LACE_BOOT"),
  dict(id="heel",    src="Chelsea_lo_fl_rdheel_zAQrnhlEfw8", over=-0.4),
  dict(id="ankle",   src="Sperry_TopSider_pSUFPWQXPp3", turn=1),
  # (other colours of the same: a picture more, no shape)
  dict(id="canvas-black", of="canvas", src="Mens_Striper_Sneaker_in_White_rnp8HUli59Y", dye=dye_blackcanvas),
  dict(id="runner-blue",  of="runner", src="LEUCIPPUS_ADIPURE", dye=dye_bluerunner),
  dict(id="slipon-black", of="slipon", src="Timberland_Mens_Earthkeepers_Casco_Bay_Canvas_SlipOn", dye=dye_blackslip),
  dict(id="heel-black",   of="heel",   src="Chelsea_lo_fl_rdheel_zAQrnhlEfw8", dye=dye_blackheel),
]
MARKS = json.load(open(os.path.join(HERE, "marks.json"))) if os.path.exists(os.path.join(HERE, "marks.json")) else {}

SHOE = {S['id']: S for S in SHOES}

def fetch(cache, name):
    d = os.path.join(cache, name); os.makedirs(d, exist_ok=True); o, t = os.path.join(d, "model.obj"), os.path.join(d, "texture.png")
    if not (os.path.exists(o) and os.path.exists(t)):
        z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(URL % name, timeout=300).read()))
        open(o, "wb").write(z.read("meshes/model.obj")); open(t, "wb").write(z.read("materials/textures/texture.png"))
    return o, t

def load(cache, S):
    o, t = fetch(cache, S["src"]); v, vt, f = [], [], []
    for l in open(o):
        if l.startswith("v "): v.append(l.split()[1:4])
        elif l.startswith("vt "): vt.append(l.split()[1:3])
        elif l.startswith("f "):
            q = [p.split("/")[:2] for p in l.split()[1:]]
            for i in range(1, len(q) - 1): f.append((q[0], q[i], q[i + 1]))
    v = np.array(v, np.float64); vt = np.array(vt, np.float64); f = np.array(f, np.int64) - 1
    v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)                 # z up in the scans
    if S.get("turn"): v = np.stack([v[:, 2], v[:, 1], -v[:, 0]], 1)
    F, T = f[..., 0], f[..., 1]
    mn, mx = v.min(0), v.max(0); v -= [(mn[0] + mx[0]) / 2, mn[1], (mn[2] + mx[2]) / 2]
    # the big toe to +x (a right foot, the way the game's bodies stand)
    L = np.ptp(v[:, 2]); tip = v[(v[:, 2] > v[:, 2].max() - 0.05 * L)][:, 0].mean(); mid = v[(abs(v[:, 2] - 0.18 * L) < 0.05 * L)][:, 0]
    if tip < (mid.min() + mid.max()) / 2: v[:, 0] *= -1; F = F[:, ::-1]; T = T[:, ::-1]
    # wound outward
    m = trimesh.Trimesh(v, F, process=False)
    if m.volume < 0: F = F[:, ::-1]; T = T[:, ::-1]
    img = cv2.cvtColor(cv2.imread(t), cv2.COLOR_BGR2RGB)
    img = cv2.resize(img, (1536, 1536), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    return v, F, vt, T, img

def dirs(n, k):                                                   # k directions over a half sphere, more of them straight out
    i = np.arange(k) + 0.5; r = np.sqrt(i / k); a = np.pi * (1 + 5 ** 0.5) * i
    d = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], 1)
    up = np.where(np.abs(n[:, 1:2]) < 0.9, [[0, 1.0, 0]], [[1.0, 0, 0]]); t = np.cross(up, n); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(n, t)
    return d[None, :, 0:1] * t[:, None] + d[None, :, 1:2] * b[:, None] + d[None, :, 2:3] * n[:, None]
def opened(ray, p, n, k, reach=None, ground=True):
    """how much of what is over a point is open"""
    out = np.zeros(len(p), np.float32)
    for a in range(0, len(p), 20000):
        q, m = p[a:a + 20000], n[a:a + 20000]; D = dirs(m, k); O = np.repeat(q[:, None] + m[:, None] * 6e-4, k, 1).reshape(-1, 3); E = D.reshape(-1, 3)
        hit = ray.intersects_any(O, E)
        if ground: hit |= (E[:, 1] < 0) & (O[:, 1] / np.maximum(-E[:, 1], 1e-6) < 0.05)
        out[a:a + 20000] = 1 - hit.reshape(-1, k).mean(1)
    return out

def tile_of(arg):
    cache, S, look = arg; v, F, vt, T, img = load(cache, S)
    hi = trimesh.Trimesh(v, F, process=False); ray = RayMeshIntersector(hi)
    # 2. what nobody sees
    see = opened(ray, hi.triangles_center, hi.face_normals, 40, ground=False); keep = see > 0.004
    adj = np.array(hi.face_adjacency)
    for _ in range(4): k2 = keep.copy(); k2[adj[:, 0]] |= keep[adj[:, 1]]; k2[adj[:, 1]] |= keep[adj[:, 0]]; keep = k2
    sub = trimesh.Trimesh(v, F[keep], process=True); sub.remove_unreferenced_vertices()
    # (canvas is 2 mm thick, and so is what is lost of it in the next step: the lining stands off, or it comes through)
    deep = 1 - ss(0.25, 0.5, opened(ray, sub.vertices, sub.vertex_normals, 40, ground=False)); up = sub.vertex_normals[:, 1]; sub.vertices = sub.vertices + sub.vertex_normals * (deep * 0.0022)[:, None]
    # 3. fewer triangles, a new unwrap
    P, I = fast_simplification.simplify(sub.vertices.astype(np.float32), sub.faces.astype(np.int64), target_count=S.get("tris", TRIS), agg=3)
    lo = trimesh.Trimesh(P, I, process=True); lo.remove_unreferenced_vertices()
    _, lab = connected_components(coo_matrix((np.ones(len(lo.edges)), (lo.edges[:, 0], lo.edges[:, 1])), shape=(len(lo.vertices),) * 2), directed=False)
    fl = lab[lo.faces[:, 0]]; lo = trimesh.Trimesh(lo.vertices, lo.faces[np.bincount(fl, minlength=lab.max() + 1)[fl] >= 6], process=False); lo.remove_unreferenced_vertices()
    n0 = lo.vertex_normals.copy()
    A = xatlas.Atlas(); A.add_mesh(lo.vertices.astype(np.float32), lo.faces.astype(np.uint32), n0.astype(np.float32))
    co, po = xatlas.ChartOptions(), xatlas.PackOptions(); co.max_iterations = 4; co.normal_seam_weight = 0; po.resolution = 0; po.padding = 3; po.bilinear = True; po.create_image = False
    best = None                                                   # (the largest scale that still packs in one tile)
    a, b = 100.0, 2600.0
    for _ in range(12):
        m = (a + b) / 2; A = xatlas.Atlas(); A.add_mesh(lo.vertices.astype(np.float32), lo.faces.astype(np.uint32), n0.astype(np.float32)); po.texels_per_unit = m; A.generate(co, po)
        if A.atlas_count == 1 and A.width <= TILE - 2 and A.height <= TILE - 2: best = (A[0], A.width, A.height, m); a = m
        else: b = m
    (vm, idx, uv), aw, ah, scale = best
    px = uv * [aw, ah] + 1.0                                      # in texels of the tile
    pos = lo.vertices[vm]; nor = n0[vm]
    # 4. the picture: each texel's place on the small shoe, and what the photograph has there
    pid = np.full((TILE, TILE), -1, np.int32); bar = np.zeros((TILE, TILE, 3), np.float32)
    for t, tri in enumerate(idx):
        a2, b2, c2 = px[tri]; x0, y0 = np.floor(np.minimum(np.minimum(a2, b2), c2) - 1).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a2, b2), c2) + 1).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, TILE), min(y1, TILE); X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        d = (b2[0] - a2[0]) * (c2[1] - a2[1]) - (c2[0] - a2[0]) * (b2[1] - a2[1])
        if abs(d) < 1e-9 or not X.size: continue
        u = ((X - a2[0]) * (c2[1] - a2[1]) - (c2[0] - a2[0]) * (Y - a2[1])) / d; w = ((b2[0] - a2[0]) * (Y - a2[1]) - (X - a2[0]) * (b2[1] - a2[1])) / d; B = np.stack([1 - u - w, u, w], -1)
        e = 0.9 / max(1.0, np.sqrt(abs(d))); inn = (B > -e).all(-1); full = (B >= 0).all(-1); cur = pid[y0:y1, x0:x1]
        put = full | (inn & (cur < 0)); cur[put] = t; bar[y0:y1, x0:x1][put] = np.clip(B, 0, 1)[put]
    on = pid >= 0; tri = idx[pid[on]]; B = bar[on]; B = B / B.sum(1, keepdims=True)
    q = (pos[tri] * B[..., None]).sum(1); n = (nor[tri] * B[..., None]).sum(1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    hitP, hitT = np.zeros_like(q), np.full(len(q), -1, np.int64); near = np.full(len(q), 1e9)
    for sgn, off in ((-1, 0.0035), (1, 0.0)):                     # (from just over it inward, else outward)
        O = q + n * off; D = n * sgn; L, r, tt = ray.intersects_location(O, D, multiple_hits=False)
        dd = np.linalg.norm(L - q[r], axis=1); ok = (dd < near[r]) & (dd < 0.006) & ((hi.face_normals[tt] * n[r]).sum(1) > 0.15); r, L, tt, dd = r[ok], L[ok], tt[ok], dd[ok]; hitP[r] = L; hitT[r] = tt; near[r] = dd
    miss = hitT < 0
    if miss.any():
        kd = cKDTree(hi.triangles_center); _, c = kd.query(q[miss], k=12); al = (hi.face_normals[c] * n[miss][:, None]).sum(2); j = np.argmax(al > 0.2, 1); tt = c[np.arange(len(c)), j]
        hitT[miss] = tt; hitP[miss] = trimesh.triangles.closest_point(hi.triangles[tt], q[miss])
    bc = trimesh.triangles.points_to_barycentric(hi.triangles[hitT], hitP); bc = np.nan_to_num(np.clip(bc, 0, 1)); bc /= np.maximum(bc.sum(1, keepdims=True), 1e-6)
    s = (vt[T[hitT]] * bc[..., None]).sum(1); R = img.shape[0]
    mx, my = (s[:, 0] * R - 0.5).astype(np.float32), ((1 - s[:, 1]) * R - 0.5).astype(np.float32)
    c = np.concatenate([cv2.remap(img, mx[None, i:i + 30000], my[None, i:i + 30000], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0] for i in range(0, len(mx), 30000)])
    # 5. the maker's marks, then the dye
    where = q; gone = np.zeros(len(q), bool)
    for m in MARKS.get(S["src"], []):
        x0, x1, y0, y1, z0, z1 = m["box"]; inn = (where[:, 0] >= x0) & (where[:, 0] <= x1) & (where[:, 1] >= y0) & (where[:, 1] <= y1) & (where[:, 2] >= z0) & (where[:, 2] <= z1)
        if "n" in m: inn &= (n @ np.array(m["n"], float)) > m.get("cos", 0.3)
        g = m.get("grow", 0.012); ring = ~inn & (where[:, 0] >= x0 - g) & (where[:, 0] <= x1 + g) & (where[:, 1] >= y0 - g) & (where[:, 1] <= y1 + g) & (where[:, 2] >= z0 - g) & (where[:, 2] <= z1 + g)
        if "n" in m: ring &= (n @ np.array(m["n"], float)) > m.get("cos", 0.3) - 0.2
        if "blur" in m:                                           # (print on a label: only its colour is left)
            j = np.flatnonzero(inn)[::4]; _, k = cKDTree(np.hstack([where[j], n[j] * 0.01])).query(np.hstack([where[inn], n[inn] * 0.01]), k=min(90, len(j))); c[inn] = np.median(c[j][k], 1); gone |= inn; continue
        if "pick" in m: a0, a1, b0, b1, d0, d1 = m["pick"]; ring = ~inn & (where[:, 0] >= a0) & (where[:, 0] <= a1) & (where[:, 1] >= b0) & (where[:, 1] <= b1) & (where[:, 2] >= d0) & (where[:, 2] <= d1) & (n @ np.array(m["n"], float) > m.get("cos", 0.3))
        if inn.sum() < 4 or ring.sum() < 20: print("  mark not found", S["id"], m, int(inn.sum()), int(ring.sum())); continue
        rc = c[ring]; med = np.median(rc, 0); ok = np.abs(rc - med).max(1) < m.get("like", 0.16); src, sp = rc[ok], where[ring][ok]
        dd, jj = cKDTree(sp).query(where[inn], k=min(48, len(sp))); w = 1 / (dd + 1e-3) ** 2; f = (src[jj] * w[..., None]).sum(1) / w.sum(1)[:, None]
        rng = np.random.default_rng(7); grain = src[rng.integers(0, len(src), inn.sum())] - src.mean(0); c[inn] = f + grain * m.get("grain", 0.35); gone |= inn
    # (in the shoe: a lining and an insole, without the print)
    ins = opened(ray, hitP, hi.face_normals[hitT], 40, ground=False) < 0.42; j = np.flatnonzero(ins)[::5]
    if len(j) > 100: _, k = cKDTree(np.hstack([where[j], n[j] * 0.012])).query(np.hstack([where[ins], n[ins] * 0.012]), k=90); c[ins] = np.median(c[j][k], 1)
    # (the insole: one colour, whatever was printed on it)
    bed = (n[:, 1] > 0.6) & (opened(ray, hitP, hi.face_normals[hitT], 24, ground=False) < 0.72) & (where[:, 2] < 0.02) & (under(ray, hitP) == 1)
    if bed.sum() > 80: c[bed] = np.median(c[bed & (c.sum(1) >= np.percentile(c[bed].sum(1), 30))], 0)
    c = np.clip(S.get("dye", dye_none)(c.astype(np.float32), where), 0, 1)
    ao = opened(ray, hitP, hi.face_normals[hitT], 72); ao = np.clip(0.18 + 0.95 * ao, 0, 1)
    I0 = np.zeros((TILE, TILE), np.float32); I0[on] = ao; W0 = on.astype(np.float32); ao = (cv2.GaussianBlur(I0, (0, 0), 0.8) / np.maximum(cv2.GaussianBlur(W0, (0, 0), 0.8), 1e-3))[on]
    im = np.zeros((TILE, TILE, 3), np.float32); im[on] = c * (ao[:, None] ** 0.55)     # (the photograph is in screen values, light is not)
    m = on.copy()
    for _ in range(14):                                           # run the edges out
        K = np.ones((3, 3), np.float32); w = cv2.filter2D(m.astype(np.float32), -1, K, borderType=cv2.BORDER_CONSTANT); s2 = cv2.filter2D(im * m[..., None], -1, K, borderType=cv2.BORDER_CONSTANT); new = ~m & (w > 0); im[new] = s2[new] / w[new][:, None]; m |= new
    im[~m] = c.mean(0)
    # the corner stands white: what is not a shoe on the same sheet samples it (city/itemassets.js bakeGroup)
    foot = foot_in(ray, hi, over=S.get("over", 1.0))
    out = dict(id=S["id"], src=S["src"], size=np.ptp(v, axis=0).tolist(), pos=pos, nor=nor, uv=px / TILE, idx=idx.astype(np.int64), foot=foot, im=im, texel=1000 / scale, tris=len(idx), hi=len(F))
    if look:
        p3 = pos[idx.ravel()]; u3 = (px / TILE)[idx.ravel()].copy(); u3[:, 1] = 1 - u3[:, 1]; np.concatenate([p3.astype("<f4").ravel(), u3.astype("<f4").ravel()]).tofile(os.path.join(look, S["id"] + ".bin"))
        cv2.imwrite(os.path.join(look, S["id"] + ".jpg"), cv2.cvtColor((im * 255).astype(np.uint8), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 92])
    return out

def under(ray, p):
    """how many walls are under a point (an insole has one: the outsole)"""
    L, r, _ = ray.intersects_location(p + [0, 6e-4, 0], np.tile([[0, -1.0, 0]], (len(p), 1)), multiple_hits=True); n = np.zeros(len(p), int); np.add.at(n, r, 1)
    return (n >= 2) & (n <= 3)

def foot_in(ray, hi, step=0.004, over=1.0):
    """6. the instep in the opening: from above, wherever one looks past the rim into the shoe, a skin from edge to edge,
       arched. (A boot takes the trouser leg and needs none.)"""
    lo, up = hi.bounds
    if up[1] > 0.150: return None
    X = np.arange(lo[0] - step / 2, up[0] + step, step); Z = np.arange(lo[2] - step / 2, up[2] + step, step * 1.5); G = np.stack(np.meshgrid(X, Z, indexing="ij"), -1).reshape(-1, 2)
    O = np.stack([G[:, 0], np.full(len(G), up[1] + 0.05), G[:, 1]], 1); D = np.tile([[0, -1.0, 0]], (len(G), 1)); L, r, _ = ray.intersects_location(O, D, multiple_hits=True)
    top = np.full(len(G), -1.0); np.maximum.at(top, r, L[:, 1]); n = np.zeros(len(G), int); np.add.at(n, r, 1); top = top.reshape(len(X), len(Z)); n = n.reshape(top.shape)
    hole = (top > 0) & (n <= 3) & (opened(ray, np.where(top[..., None] > 0, np.stack([G[:, 0].reshape(top.shape), top, G[:, 1].reshape(top.shape)], -1), 0).reshape(-1, 3), np.tile([[0, 1.0, 0]], (len(G), 1)), 60, ground=False).reshape(top.shape) < 0.80)
    hole &= np.meshgrid(X, Z, indexing="ij")[1] < 0.09
    _, seg = cv2.connectedComponents(cv2.morphologyEx(hole.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), connectivity=4)
    if seg.max() < 1: return None
    hole = seg == 1 + int(np.argmax([(seg == i).sum() for i in range(1, seg.max() + 1)]))
    # row by row from the heel to the vamp: how wide it is open there and how high its two edges are, evened out along the shoe
    row = [j for j in range(len(Z)) if hole[:, j].sum() >= 3]
    if len(row) < 5: return None
    R = []
    for j in row: i = np.flatnonzero(hole[:, j]); a, b = i[0], i[-1]; R.append([X[a] - step * over, X[b] + step * over, top[max(0, a - 3):a, j].max(initial=0), top[b + 1:b + 4, j].max(initial=0)])
    R = np.array(R); z = Z[row]
    for k in (2, 3): R[:, k] = median_filter(np.where(R[:, k] > 0, R[:, k], np.median(R[:, k])), 5, mode="nearest")
    R = gaussian_filter1d(R, 1.0, axis=0, mode="nearest"); y = np.minimum(R[:, 2], R[:, 3]) - 0.004
    # (its two ends go on under the leather)
    z = np.concatenate([[z[0] - step * 1.2], z, [z[-1] + step * 2, z[-1] + step * 5]]); R = np.vstack([R[:1], R, R[-1:], R[-1:]]); y = np.concatenate([[y[0] - 0.006], y, [y[-1] - 0.004, y[-1] - 0.016]])
    use = np.unique(np.round(np.linspace(0, len(z) - 1, min(len(z), 15))).astype(int)); P, F = [], []; u = np.linspace(-1, 1, 7)
    for q in use: w = (R[q, 1] - R[q, 0]) / 2; P += [[(R[q, 0] + R[q, 1]) / 2 + w * k, y[q] + (0.30 * w if 0 < q < len(z) - 2 else 0.05 * w) * (1 - k * k), z[q]] for k in u]
    for i in range(len(use) - 1):
        for j in range(6): a = i * 7 + j; F += [[a, a + 7, a + 8], [a, a + 8, a + 1]]
    return dict(pos=np.array(P), idx=np.array(F))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--cache", default="/tmp/shoe-scans"); ap.add_argument("--only"); ap.add_argument("--look"); a = ap.parse_args()
    want = [S for S in SHOES if not a.only or S["id"] in a.only.split(",")]
    if a.look: os.makedirs(a.look, exist_ok=True)
    for n in {S["src"] for S in want}: fetch(a.cache, n)
    with ProcessPoolExecutor(4) as ex: done = list(ex.map(tile_of, [(a.cache, S, a.look) for S in want]))
    for d in done: print("%-8s %5d of %5d triangles, %4d points, %.2f mm a texel, %s, foot %s" % (d["id"], d["tris"], d["hi"], len(d["pos"]), d["texel"], np.round(d["size"], 3).tolist(), None if d["foot"] is None else len(d["foot"]["idx"])))
    if a.only: return
    write(done)

def few(d, n):
    """the same points in n triangles: what a shop's shelf shows of it. The seams of the unwrapping hold."""
    I = d["idx"].astype(np.uint32).ravel(); out = np.zeros(len(I), np.uint32); P = np.ascontiguousarray(d["pos"].astype(np.float32))
    A = np.ascontiguousarray((d["nor"] / np.maximum(np.linalg.norm(d["nor"], axis=1, keepdims=True), 1e-9)).astype(np.float32)); W = np.array([0.12] * 3, np.float32)
    f = meshoptimizer._loader.lib.meshopt_simplifyWithAttributes; p, z = ctypes.c_void_p, ctypes.c_size_t        # (the package forgets to say what it takes)
    f.restype = z; f.argtypes = [p, p, z, p, z, z, p, z, p, z, p, z, ctypes.c_float, ctypes.c_uint, p]
    c = f(out.ctypes.data, I.ctypes.data, len(I), P.ctypes.data, len(P), 12, A.ctypes.data, 12, W.ctypes.data, 3, None, n * 3, 0.2, 0, None)
    return out[:c].reshape(-1, 3)

def write(done):
    """pack.bin: "SHOE", the length of the head, the head (JSON), then for each shoe its points (int16 of the box), normals
       (int8), places on the sheet (uint16) and triangles (uint16), the fewer of a shelf, and the same of the foot in it, points and triangles."""
    out = os.path.join(ROOT, "assets", "shoes"); os.makedirs(out, exist_ok=True); rows = -(-len(done) // COLS); W, Hh = TILE * COLS, TILE * rows
    sheet = np.zeros((Hh, W, 3), np.float32); head, body = [], b""
    def add(a, t):
        nonlocal body
        a = np.ascontiguousarray(a.astype(t)); body += b"\0" * (-len(body) % 4); at = len(body); body += a.tobytes(); return at
    for k, d in enumerate(done):
        x, y = k % COLS * TILE, k // COLS * TILE; sheet[y:y + TILE, x:x + TILE] = d["im"]
        lo, up = d["pos"].min(0), d["pos"].max(0); q = np.round((d["pos"] - lo) / (up - lo) * 65535)
        uv = (d["uv"] * TILE + [x, y]) / [W, Hh]; n = d["nor"] / np.maximum(np.linalg.norm(d["nor"], axis=1, keepdims=True), 1e-9); f = d["foot"]
        # triangles that follow each other share their corners
        t = np.clip((d["uv"][d["idx"]].mean(1) * TILE).astype(int), 0, TILE - 1); c = d["im"][t[:, 1], t[:, 0]]; w = d["pos"][d["idx"]]; mid = w.mean(1); w = np.linalg.norm(np.cross(w[:, 1] - w[:, 0], w[:, 2] - w[:, 0]), axis=1); out_ = d["nor"][d["idx"]].mean(1); H = up[1]
        def of(m): m = m & (w > 0); return "%02x%02x%02x" % tuple(np.round(np.average(c[m], 0, w[m]) * 255).astype(int))
        col = dict(main=of((mid[:, 1] > 0.05) & (mid[:, 1] < 0.85 * H) & (out_[:, 1] > -0.2)), sole=of((mid[:, 1] < 0.026) & (np.abs(out_[:, 1]) < 0.5)))      # (what it is from afar)
        was = next((h for h in head if h["id"] == SHOE[d["id"]].get("of")), None)
        if was: assert was["n"] == len(q) and was["t"] == len(d["idx"]); b = [q_ for q_, D in enumerate(done) if D["id"] == was["id"]][0]; head.append(dict(id=d["id"], of=was["id"], du=[(x - b % COLS * TILE) / W, (y - b // COLS * TILE) / Hh], **col)); continue
        e = dict(id=d["id"], **col, lo=[round(float(v), 5) for v in lo], up=[round(float(v), 5) for v in up], n=len(q), t=len(d["idx"]), p=add(q, "<u2"), nr=add(np.round(n * 127), "i1"), uv=add(np.round(uv * 65535), "<u2"), i=add(d["idx"], "<u2")); s = few(d, SHELF); e["s"] = add(s, "<u2"); e["st"] = len(s)
        if f is not None: fl, fu = f["pos"].min(0), f["pos"].max(0); e["foot"] = dict(lo=[round(float(v), 5) for v in fl], up=[round(float(v), 5) for v in fu], n=len(f["pos"]), t=len(f["idx"]), p=add(np.round((f["pos"] - fl) / (fu - fl) * 65535), "<u2"), i=add(f["idx"], "<u2"))
        head.append(e)
    sheet[0:6, 0:6] = 1                                           # (white: see tile_of)
    big = cv2.cvtColor((np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8), cv2.COLOR_RGB2BGR); jpg = [cv2.IMWRITE_JPEG_QUALITY, 84, cv2.IMWRITE_JPEG_OPTIMIZE, 1]
    cv2.imwrite(os.path.join(out, "shoes.jpg"), big, jpg); cv2.imwrite(os.path.join(out, "shoes-s.jpg"), cv2.resize(big, (W // 2, Hh // 2), interpolation=cv2.INTER_AREA), jpg)
    h = json.dumps(dict(white=[2.5 / W, 2.5 / Hh], shoes=head), separators=(",", ":")).encode(); h += b" " * (-len(h) % 4)
    open(os.path.join(out, "pack.bin"), "wb").write(b"SHOE" + struct.pack("<I", len(h)) + h + body)
    for n in ("pack.bin", "shoes.jpg", "shoes-s.jpg"): print(n, os.path.getsize(os.path.join(out, n)) // 1024, "KB")

if __name__ == "__main__": main()

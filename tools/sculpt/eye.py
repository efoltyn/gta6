"""tools/sculpt/eye.py: a perspective look at a solid, sphere-free: python3 eye.py horse out.png [step]"""
import sys, importlib, numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
def look(G, eye, at, fov, w, h):
    d = np.concatenate([G.d[:, :, :0:-1], G.d], 2); lo = G.lo.copy(); lo[2] = -G.h * (G.n[2] - 1)
    eye, at = np.array(eye, float), np.array(at, float); f = at - eye; f /= np.linalg.norm(f); r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r); u = np.cross(r, f)
    t = np.tan(np.radians(fov / 2)); X, Y = np.meshgrid(np.linspace(-t, t, w) * 1, np.linspace(t * h / w, -t * h / w, h))
    D = f + X[..., None] * r + Y[..., None] * u; D /= np.linalg.norm(D, axis=-1, keepdims=True)
    S = lambda P: map_coordinates(d, ((P - lo) / G.h).reshape(-1, 3).T, order=1, mode="nearest").reshape(P.shape[:-1])
    T = np.full(D.shape[:2], max(0, np.linalg.norm(eye - at) - 1.1)); hit = np.zeros_like(T, bool)
    for _ in range(90):
        v = S(eye + D * T[..., None]); hit |= v < G.h * .15; T = np.where(hit, T, T + np.maximum(v * .75, G.h * .3))
    hit &= T < np.linalg.norm(eye - at) + 1.2; P = eye + D * T[..., None]; e = G.h * .8
    N = np.stack([S(P + np.eye(3)[i] * e) - S(P - np.eye(3)[i] * e) for i in range(3)], -1); N /= np.maximum(1e-9, np.linalg.norm(N, axis=-1, keepdims=True))
    ao = np.clip(.35 + .65 * np.minimum(1, S(P + N * .03) / .03), 0, 1)
    l = np.array([.35, .8, .5]); l /= np.linalg.norm(l); H = l - D; H /= np.linalg.norm(H, axis=-1, keepdims=True)
    c = (.18 + .1 * N[..., 1] + .75 * np.clip(N @ l, 0, 1)) * ao + .35 * np.clip((N * H).sum(-1), 0, 1) ** 28
    return Image.fromarray(np.where(hit, 255 * np.clip(c, 0, 1) ** .7, 46).astype(np.uint8))
if __name__ == "__main__":
    M = importlib.import_module(sys.argv[1]); h = float(sys.argv[3]) if len(sys.argv) > 3 else .003
    if len(sys.argv) > 4: G = M.body(h, *M.HEADBOX); ims = [look(G, e, M.HEADAT, 24, 620, 620) for e in ([1.0, 1.25, 1.35], [1.75, 1.35, .75])]
    else: G = M.body(h); ims = [look(G, e, [.2, .72, 0], 27, 900, 760) for e in ([.2, 1.0, 3.6], [2.6, 1.15, 2.4])]
    o = Image.new("L", (sum(i.width for i in ims), ims[0].height)); x = 0
    for i in ims: o.paste(i, (x, 0)); x += i.width
    o.save(sys.argv[2])

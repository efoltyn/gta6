"""tools/sculpt/hairtex.py: a sheet of four locks: assets/animals/hair.webp (grey = light and dark strands, alpha = where hair is)"""
import numpy as np, os
from PIL import Image, ImageFilter
R = np.random.default_rng(3); W, H, K = 512, 512, 2; L = np.zeros((H * K, W * K)); A = np.zeros_like(L)
yy = np.arange(H * K) / (H * K)
for c in range(4):
    for i in range(260):
        r = R.random() ** .5; x0 = (R.uniform(-1, 1)); x1 = x0 * R.uniform(.45, 1.05) + R.normal(0, .10); end = R.uniform(.62, 1.) * (1 - .25 * abs(x0) ** 2); ph = R.uniform(0, 6.28); am = R.uniform(.0, .035)
        x = x0 + (x1 - x0) * yy ** 1.3 + am * np.sin(yy * R.uniform(3, 9) + ph); px = (c + .5 + x * .43) * W * K / 4; w = R.uniform(1.0, 2.6) * K * .5 * np.clip((end - yy) / .22, 0, 1) ** .6; lum = np.clip(R.normal(.62, .17), .2, 1)
        for y in range(H * K):
            if w[y] < .3: continue
            a, b = int(px[y] - w[y]), int(px[y] + w[y]) + 1; a = max(a, int(c * W * K / 4) + 2); b = min(b, int((c + 1) * W * K / 4) - 2)
            if b > a: q = np.abs(np.arange(a, b) + .5 - px[y]) / w[y]; L[y, a:b] = lum * (1 - .45 * q ** 2); A[y, a:b] = np.maximum(A[y, a:b], np.clip((1.1 - q) * 3, 0, 1))
from scipy.ndimage import distance_transform_edt
i = distance_transform_edt(A < .2, return_distances=False, return_indices=True); L = np.where(A < .2, L[i[0], i[1]], L)
im = Image.fromarray(np.dstack([L * 255, L * 255, L * 255, A * 255]).astype(np.uint8), "RGBA").resize((W, H), Image.LANCZOS)
im.save(os.path.join(os.path.dirname(__file__), "../../assets/animals/hair.webp"), quality=80, method=6); im.convert("RGB").save("/tmp/hair.png")

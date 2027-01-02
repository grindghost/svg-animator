"""
Draws the gym floor: varnished maple strips, as a tile that repeats without a seam.
    python3 site/floor.py            (needs numpy and Pillow)
"""
import numpy as np
from pathlib import Path
from PIL import Image

SCALE = 1.5                     # pixels per CSS pixel
STRIP, STRIPS, HEIGHT = 30, 30, 1260  # CSS pixels
BASE = np.array([226, 187, 134], float)
rng = np.random.default_rng(11)

s = int(STRIP * SCALE)
W, H = s * STRIPS, int(HEIGHT * SCALE)


def noise(w, h, sx, sy):
    """Smooth noise that wraps around; sx and sy are its blur radii."""
    f = np.fft.fft2(rng.standard_normal((h, w)))
    fx, fy = np.fft.fftfreq(w)[None, :], np.fft.fftfreq(h)[:, None]
    n = np.fft.ifft2(f * np.exp(-2 * np.pi**2 * ((fx * sx) ** 2 + (fy * sy) ** 2))).real
    return n / n.std()


fibre = noise(W, H, 0.8, 60)    # fine, long fibres
grain = noise(W, H, 3.2, 170)   # wider bands
cloud = noise(W, H, 16, 55)     # figure of the maple
warp = noise(W, H, 14, 120)

light = np.zeros((H, W))
warm = np.zeros((H, W))
yy = np.arange(H)
for i in range(STRIPS):
    cuts, y = [], rng.integers(0, H // 3)
    start = y
    while y < start + H:
        cuts.append(y)
        y += int(rng.integers(380, 900) * SCALE)
    if start + H - cuts[-1] < 260 * SCALE and len(cuts) > 1:
        cuts.pop()
    cuts.append(start + H)
    x = np.arange(i * s, (i + 1) * s)
    for a, b in zip(cuts, cuts[1:]):
        rows = np.arange(a, b) % H
        dx, dy = rng.integers(0, W), rng.integers(0, H)   # every board comes from another tree
        at = lambda n: n[np.ix_((rows + dy) % H, (x + dx) % W)]
        rings = np.sin((x - x[0])[None, :] / s * rng.uniform(5, 11) + at(warp) * 1.5)
        v = rng.normal(0, 2.9) + at(fibre) * 1.25 + at(grain) * 1.3 + at(cloud) * 0.9 + rings * 0.9
        light[np.ix_(rows, x)] = v
        warm[np.ix_(rows, x)] = rng.normal(0, 1.6)
        light[a % H, x] -= 17                              # end joint
        light[(a + 1) % H, x] += 3
    light[:, x[0]] -= 13                                   # long joint, with its soft edge
    light[:, x[1]] += 2.5
    light[:, x[-1]] -= 3

rgb = BASE + light[..., None] * np.array([0.92, 1.0, 1.1]) + warm[..., None] * np.array([0.7, 0.0, -1.2])
img = Image.fromarray(np.clip(rgb, 0, 255).astype('uint8'))
out = Path(__file__).resolve().parent.parent / 'src/gym/art/floor.webp'
img.save(out, quality=82, method=6)
print(out.name, img.size, out.stat().st_size // 1024, 'kB, mean', [round(c) for c in rgb.mean((0, 1))])

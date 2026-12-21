"""
Bakes the surfaces the game's models are made of (bark, planks, stone, brass...) into
client/src/assets/surfaces/<name>.webp:

    blender --background --python scripts/art/surfaces.py -- [name ...]

Each one is a square that repeats without a seam. Red: how light it is (0.5 leaves a colour as it
is). Green and blue: its slope across and up (0.5 is flat). rendering/surfaces.ts lays them on.
Whatever has a grain runs across the picture.
"""
import math
import os
import sys

import bpy
import numpy as np

N = 1024
TAU = math.pi * 2
F = np.float32
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'client', 'src', 'assets', 'surfaces')
V, U = np.meshgrid((np.arange(N) + 0.5) / N, (np.arange(N) + 0.5) / N, indexing='ij')
FY = np.abs(np.fft.fftfreq(N)[:, None] * N)
FX = np.fft.rfftfreq(N)[None, :] * N


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def gauss(x, w):
    return np.exp(-((x / w) ** 2))


def noise(seed, f, ax=1.0, ay=1.0, wide=0.6):
    """Noise that repeats, with lumps of about 1/f; ax, ay stretch it. About -1..1."""
    w = np.random.default_rng(seed).normal(size=(N, N))
    r = np.hypot(FX * ax, FY * ay) / f
    band = np.exp(-((np.log(np.maximum(r, 1e-3))) ** 2) / (2 * wide**2))
    band[0, 0] = 0
    n = np.fft.irfft2(np.fft.rfft2(w) * band, s=(N, N))
    return n / (n.std() * 2.2)


def fbm(seed, f, octaves=5, ax=1.0, ay=1.0, gain=0.5):
    out, a = 0, 1.0
    for o in range(octaves):
        out = out + a * noise(seed + o * 17, f * 2**o, ax, ay)
        a *= gain
    return out / 1.5


def at(a, u, v):
    """Read a picture at other places (to bend it)."""
    x = (u % 1) * N - 0.5
    y = (v % 1) * N - 0.5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    g = lambda i, j: a[(y0 + j) % N, (x0 + i) % N]
    return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy


def cells(n, seed, ax=1.0):
    """Distance to the closest and second closest of n points, and which is closest."""
    p = np.random.default_rng(seed).random((n, 2))
    f1, f2 = np.full((N, N), 9.0), np.full((N, N), 9.0)
    who = np.zeros((N, N), int)
    for i, (x, y) in enumerate(p):
        dx = np.abs(U - x)
        dy = np.abs(V - y)
        d = np.hypot(np.minimum(dx, 1 - dx) * ax, np.minimum(dy, 1 - dy))
        m = d < f1
        f2 = np.where(m, f1, np.minimum(f2, d))
        who = np.where(m, i, who)
        f1 = np.where(m, d, f1)
    return f1, f2, who


def grain(seed, rings=9, knots=2):
    """Timber: rings that run along it and part round its knots."""
    r = np.random.default_rng(seed)
    y = V + noise(seed, 2.2, 3.5, 1) * 0.035
    knot = np.zeros((N, N))
    for _ in range(knots):
        kx, ky, size = r.random(), r.random(), r.uniform(0.016, 0.03)
        dx = (U - kx + 0.5) % 1 - 0.5
        dy = (V - ky + 0.5) % 1 - 0.5
        q = np.hypot(dx / 2.6, dy) / size
        y = y + np.sign(dy) * size * 1.4 * np.exp(-q * 0.75) * np.exp(-((dx / 0.16) ** 2))
        knot = np.maximum(knot, step(1.25, 0.6, q))
    ring = np.sin(y * TAU * rings + noise(seed + 3, 3, 4, 1) * 1.4)
    late = step(0.35, 1, ring)
    fibre = noise(seed + 5, 150, 14, 1, 0.5)
    pore = step(0.75, 1.25, noise(seed + 7, 120, 9, 1, 0.4))
    return late, fibre, pore, knot


# ---------- the surfaces: each gives (light, height), height in parts of its width ----------
def wood():
    late, fibre, pore, knot = grain(3, 11, 2)
    tone = fbm(5, 2, 3, 3, 1)
    light = 0.54 - late * 0.12 + fibre * 0.045 - pore * 0.12 + tone * 0.06 - knot * 0.2
    h = -late * 0.0016 + fibre * 0.0006 - pore * 0.0014 - knot * 0.002
    crack = step(0.05, 0.015, np.abs(at(V, U, V + noise(9, 3, 4, 1) * 0.03) - 0.31)) * step(0.2, 0.7, noise(11, 2, 1, 0.2))
    return light - crack * 0.16, h - crack * 0.004


def planks():
    n = 4
    light, h = np.zeros((N, N)), np.zeros((N, N))
    r = np.random.default_rng(4)
    row = np.floor(V * n).astype(int)
    f = (V * n) % 1
    for k in range(n):
        late, fibre, pore, knot = grain(20 + k, 9, 2)
        s = r.random()
        g = [at(a, U + s, V * 0.9) for a in (late, fibre, pore, knot)]
        L = 0.53 - g[0] * 0.12 + g[1] * 0.05 - g[2] * 0.12 - g[3] * 0.2 + r.uniform(-0.07, 0.07)
        H = -g[0] * 0.0016 + g[1] * 0.0006 - g[2] * 0.0014
        # Boards butt end to end somewhere along each row.
        d = np.abs((U - (0.19 + k * 0.37) + 0.5) % 1 - 0.5)
        joint = step(0.0055, 0.002, d)
        L += -joint * 0.3 + step(0.014, 0.006, d) * 0.05
        H += -0.009 * step(0.011, 0.003, d)
        for side in (-1, 1):
            for y in (0.24, 0.76):
                q = np.hypot((U - (0.19 + k * 0.37) - side * 0.034 + 0.5) % 1 - 0.5, (f - y) / n) / 0.0075
                L = np.where(q < 1, 0.3 + 0.2 * step(0.8, 0, q), L - 0.1 * step(1.6, 1, q))
                H = H + np.where(q < 1, 0.0025 * np.sqrt(np.clip(1 - q * q, 0, 1)), 0)
        light = np.where(row == k, L, light)
        h = np.where(row == k, H, h)
    edge = np.minimum(f, 1 - f) / n
    light = light - 0.36 * step(0.0055, 0.0015, edge) + 0.05 * gauss(edge - 0.011, 0.004)
    h = h - 0.012 * step(0.013, 0.0, edge) ** 2
    return light, h


def bark():
    y = V + noise(31, 3, 2.5, 1) * 0.045
    a = at(noise(33, 9, 4.2, 1), U, y)
    b = at(noise(35, 20, 3.4, 1), U, y)
    ridge = 1 - np.abs(a) * 1.5
    deep = step(0.55, -0.35, ridge + b * 0.35)
    across = noise(37, 26, 1, 3.5)
    plate = step(0.55, 1.0, across) * (1 - deep)
    fine = noise(39, 90, 2, 1)
    light = 0.6 - deep * 0.34 + ridge * 0.06 - plate * 0.16 + fine * 0.06 + fbm(41, 2, 3) * 0.06
    h = 0.017 * (1 - deep) + ridge * 0.007 + b * 0.002 - plate * 0.006 + fine * 0.0011
    return light, h


def stone():
    # Weathered rock: broken planes, ledges, cracks and grit.
    f1, f2, who = cells(26, 5)
    r = np.random.default_rng(6)
    ax, ay, c = r.uniform(-1, 1, 26), r.uniform(-1, 1, 26), r.uniform(-1, 1, 26)
    p = np.random.default_rng(5).random((26, 2))
    dx = (U - p[who, 0] + 0.5) % 1 - 0.5
    dy = (V - p[who, 1] + 0.5) % 1 - 0.5
    plane = (dx * ax[who] + dy * ay[who]) * 0.09 + c[who] * 0.008
    lump = fbm(51, 4, 6)
    grit = noise(53, 160, wide=0.4)
    pits = step(0.8, 1.4, noise(55, 60))
    gap = f2 - f1 + noise(57, 14) * 0.022 + noise(58, 40) * 0.006
    crack = step(0.02, 0.004, gap) * step(-0.3, 0.5, noise(59, 3))
    h = plane + lump * 0.018 + grit * 0.0008 - pits * 0.0028 - crack * 0.016
    light = 0.52 + lump * 0.12 + c[who] * 0.045 + grit * 0.045 - pits * 0.1 - crack * 0.26
    lichen = step(0.55, 0.95, fbm(61, 5, 5)) * 0.13
    return light + lichen, h


def brick():
    rows, cols = 8, 4
    y = V * rows
    row = np.floor(y).astype(int)
    x = U * cols + 0.5 * (row % 2)
    col = np.floor(x).astype(int) % cols
    r = np.random.default_rng(8)
    t = r.uniform(-1, 1, (rows, cols))[row, col]
    tilt = r.uniform(-1, 1, (2, rows, cols))
    fx, fy = x % 1 - 0.5, y % 1 - 0.5
    wob = noise(71, 26) * 0.0042 + noise(72, 60) * 0.0016
    dx = (0.5 - np.abs(fx)) / cols
    dy = (0.5 - np.abs(fy)) / rows
    c = 0.022
    d = np.where((dx < c) & (dy < c), c - np.hypot(c - dx, c - dy), np.minimum(dx, dy)) + wob
    b = step(0.0075, 0.0125, d)
    rough = fbm(73, 14, 5)
    chip = step(0.6, 1.2, noise(75, 22)) * step(0.032, 0.013, d)
    h = b * (0.013 + rough * 0.0028 - chip * 0.008 + (fx * tilt[0, row, col] + fy * tilt[1, row, col]) * 0.004)
    h = h + (1 - b) * noise(77, 70) * 0.001
    light = np.where(b > 0.5, 0.5 + t * 0.09 + rough * 0.1 - chip * 0.1 + 0.05 * gauss(d - 0.016, 0.004), 0.66 + noise(77, 70) * 0.06)
    return light - 0.16 * gauss(d - 0.008, 0.0035), h


def metal():
    f1, f2, _ = cells(60, 9)
    dent = -0.0045 * gauss(f1, 0.055)
    lines = noise(81, 220, 26, 1, 0.45)
    r = np.random.default_rng(12)
    scr = np.zeros((N, N))
    for _ in range(70):
        x, y, a, L = r.random(), r.random(), r.uniform(-0.7, 0.7) + (r.random() < 0.2) * 1.5, r.uniform(0.02, 0.11)
        dx, dy = (U - x + 0.5) % 1 - 0.5, (V - y + 0.5) % 1 - 0.5
        s, t = dx * math.cos(a) + dy * math.sin(a), -dx * math.sin(a) + dy * math.cos(a)
        scr = np.maximum(scr, gauss(t + s * s * r.uniform(-1, 1), 0.0011) * step(L, L * 0.7, np.abs(s)) * r.uniform(0.4, 1))
    tone = fbm(83, 3, 5)
    grime = step(0.25, 0.9, fbm(85, 4, 6))
    light = 0.52 + lines * 0.028 + tone * 0.06 + scr * 0.17 - grime * 0.11
    return light, dent + lines * 0.00016 - scr * 0.0009 + tone * 0.002


def plates():
    light, h = metal()
    n = 2
    fx, fy = (U * n) % 1, (V * n) % 1
    k = np.floor(U * n).astype(int) + np.floor(V * n).astype(int) * n
    d = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) / n
    light = light + np.array([0.05, -0.04, -0.05, 0.03])[k] - 0.34 * step(0.007, 0.002, d) + 0.09 * gauss(d - 0.012, 0.004)
    h = h - 0.012 * step(0.011, 0.002, d)
    m = 5
    for ix in range(m):
        for iy in range(m):
            if 0 < ix < m - 1 and 0 < iy < m - 1:
                continue
            cx, cy = 0.09 + ix * 0.82 / (m - 1), 0.09 + iy * 0.82 / (m - 1)
            q = np.hypot(fx - cx, fy - cy) / n / 0.0135
            light = light - 0.22 * step(1.7, 1.0, q) + (q < 1) * (0.26 + 0.06 * step(0.7, 0, q))
            h = h + 0.0085 * np.sqrt(np.clip(1 - q * q, 0, 1))
    drip = step(0.2, 1.0, noise(91, 14, 1, 6)) * step(0.1, 0.8, fbm(93, 3, 4))
    return light - drip * 0.1, h


def ice():
    deep = fbm(101, 3, 5)
    f1, f2, who = cells(16, 11)
    gap = f2 - f1 + noise(103, 9) * 0.03 + noise(104, 30) * 0.008
    r = np.random.default_rng(3)
    crack = gauss(gap, 0.007) * step(-0.6, 0.3, noise(105, 3))
    haze = gauss(gap, 0.04) * 0.5
    g1, g2, _ = cells(60, 13)
    fine = gauss(g2 - g1 + noise(107, 20) * 0.012, 0.0045) * step(0.0, 0.8, noise(108, 4))
    b1, _, w = cells(150, 15)
    size = 0.0035 + 0.006 * r.random(150)[w]
    bub = step(1.1, 0.75, b1 / size)
    light = 0.47 + deep * 0.12 + crack * 0.36 + haze * 0.1 + fine * 0.17 + bub * 0.16
    h = deep * 0.012 + r.uniform(-1, 1, 16)[who] * 0.002 - crack * 0.005 + noise(109, 12) * 0.002
    return light, h


def snow():
    lump = fbm(111, 4, 5)
    grit = noise(113, 200, wide=0.4)
    glint = step(1.55, 1.9, grit + noise(115, 30) * 0.3)
    wind = noise(117, 11, 3, 1)
    return 0.53 + lump * 0.05 + grit * 0.02 + glint * 0.3, lump * 0.016 + wind * 0.003 + grit * 0.0005


def candy():
    pull = noise(121, 5, 5, 1)
    b1, _, w = cells(110, 21)
    size = 0.003 + 0.005 * np.random.default_rng(4).random(110)[w]
    bub = step(1.1, 0.7, b1 / size)
    fine = noise(123, 60, 8, 1)
    return 0.52 + pull * 0.05 + bub * 0.09 + fine * 0.012, pull * 0.0035 - bub * 0.0012 + noise(125, 7) * 0.003


def sugar():
    f1, f2, who = cells(1100, 23)
    r = np.random.default_rng(5)
    ax, ay, up = r.uniform(-1, 1, 1100), r.uniform(-1, 1, 1100), r.random(1100)
    p = np.random.default_rng(23).random((1100, 2))
    dx = (U - p[who, 0] + 0.5) % 1 - 0.5
    dy = (V - p[who, 1] + 0.5) % 1 - 0.5
    on = step(0.0, 0.004, f2 - f1) * (up[who] > 0.18)
    tilt = dx * ax[who] + dy * ay[who]
    return 0.47 + on * (0.15 + tilt * 5) , on * (0.006 + up[who] * 0.004 + tilt * 0.32)


def shingle():
    rows, cols = 8, 6
    light, h = np.zeros((N, N)), np.full((N, N), -1.0)
    r = np.random.default_rng(14)
    fibre = noise(131, 120, 1, 12, 0.5)
    y = V * rows
    row = np.floor(y).astype(int)
    for back in (1, 0):
        k = (row - back) % rows
        x = U * cols + 0.5 * (k % 2) + noise(133, 5) * 0.03
        col = np.floor(x).astype(int) % cols
        t = r.uniform(-1, 1, (rows, cols))[k, col]
        ln = 1.22 + r.uniform(-0.08, 0.08, (rows, cols))[k, col]
        fx = np.abs(x % 1 - 0.5)
        fy = y % 1 + back
        round_ = ln - 0.24 * (fx * 2) ** 3
        e = np.minimum((0.5 - fx) / cols, (round_ - fy) / rows)
        m = e > 0.002
        L = 0.53 + t * 0.11 + fibre * 0.07 - 0.12 * step(0.35, 0.0, fy) + 0.1 * gauss(e - 0.006, 0.004)
        H = 0.004 + fy * 0.012 + fibre * 0.0008 - 0.006 * step(0.008, 0.002, e)
        light = np.where(m, L, np.where(h < -0.5, 0.2, light))
        h = np.where(m, H, h)
    return light, np.maximum(h, -0.004)


def marble():
    w = fbm(141, 2, 4)
    a = at(noise(143, 3, 1.6, 1), U + w * 0.06, V + w * 0.09)
    b = at(noise(145, 8, 1.4, 1), U + w * 0.08, V + w * 0.05)
    vein = gauss(a, 0.055) * 0.75 + gauss(b, 0.05) * 0.3
    chip = step(1.05, 1.5, noise(147, 40))
    return 0.56 - vein * 0.17 + w * 0.05 + noise(149, 90) * 0.015 - chip * 0.06, w * 0.004 - vein * 0.0012 - chip * 0.002


def blocks():
    """Cut stone, laid in courses."""
    light, h = stone()
    rows = 4
    y = V * rows
    row = np.floor(y).astype(int)
    cuts = np.array([[0.0, 0.42, 0.78], [0.2, 0.55, 0.9], [0.06, 0.36, 0.7], [0.27, 0.62, 0.86]])[row]
    d = np.min(np.abs((U[..., None] - cuts + 0.5) % 1 - 0.5), -1)
    who = np.sum(U[..., None] > cuts, -1) % 3 + row * 3
    t = np.random.default_rng(16).uniform(-1, 1, 12)[who]
    fy = np.minimum(y % 1, 1 - y % 1) / rows
    c = 0.02
    e = np.where((d < c) & (fy < c), c - np.hypot(c - d, c - fy), np.minimum(d, fy)) + noise(151, 24) * 0.0035
    m = step(0.004, 0.012, e)
    return light * 0.75 + 0.13 + t * 0.07 - (1 - m) * 0.26 + 0.05 * gauss(e - 0.016, 0.005), h * 0.45 + m * 0.02 + t * 0.002


def cloth():
    n = 64
    a, b = np.sin(U * TAU * n), np.sin(V * TAU * n)
    over = np.sign(a * b)
    weave = np.where(over > 0, np.abs(b), np.abs(a))
    fold = fbm(161, 3, 3)
    return 0.46 + weave * 0.08 + fold * 0.05 + noise(163, 100) * 0.03, weave * 0.0016 + fold * 0.01


def moss():
    a = 1 - np.abs(noise(171, 34, wide=0.5)) * 1.6
    b = 1 - np.abs(noise(173, 80, wide=0.5)) * 1.6
    tuft = fbm(175, 7, 4)
    return 0.5 + a * 0.09 + b * 0.08 + tuft * 0.13, a * 0.004 + b * 0.0018 + tuft * 0.016


def rust():
    light, h = metal()
    m = step(-0.05, 0.4, fbm(181, 3, 6))
    flake = noise(183, 34)
    return light - m * (0.12 + flake * 0.09), h - m * 0.003 + m * flake * 0.0022


SURFACES = {f.__name__: f for f in (wood, planks, bark, stone, brick, metal, plates, ice, snow, candy, sugar, shingle, marble, blocks, cloth, moss, rust)}


def bake(name):
    light, h = SURFACES[name]()
    gu = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * N / 2
    gv = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 2
    # Hollows are darker, edges lighter: it holds up in flat light.
    k = np.exp(-(((np.hypot(FX, FY)) / 26) ** 2))
    soft = np.fft.irfft2(np.fft.rfft2(h) * k, s=(N, N))
    light = light + np.clip((h - soft) * 9, -0.12, 0.09)
    a = np.stack([light + 0.5 - np.mean(light), 0.5 + gu / 3, 0.5 + gv / 3, np.ones((N, N))], -1)
    a = np.clip(a, 0, 1).astype(F)
    q = a.reshape(N // 2, 2, N // 2, 2, 4).mean((1, 3)) if name not in ('planks', 'plates', 'brick', 'blocks', 'shingle', 'bark', 'stone') else a
    n = q.shape[0]
    img = bpy.data.images.new(name, n, n, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(q[::1].ravel())
    img.file_format = 'WEBP'
    img.save(filepath=os.path.join(OUT, name + '.webp'), quality=86)
    print('baked', name, round(os.path.getsize(os.path.join(OUT, name + '.webp')) / 1024), 'KB')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name in (sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []) or SURFACES:
        bake(name)

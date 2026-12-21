"""
Builds the Sky Dragon's dragon (client/src/assets/skins/dragon.glb), wound round a ball of radius 1.

    blender --background --python scripts/art/dragon.py

Two parts: 'dragon' (painted per vertex) and 'glow' (its eyes and the pearl it chases).
"""
import json
import math
import os
import struct

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'client', 'src', 'assets', 'skins', 'dragon.glb')
TAU = math.pi * 2


def rgb(s):
    c = np.array([int(s[i : i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lerp(a, b, t):
    return a + (b - a) * np.clip(t, 0, 1)[..., None] if isinstance(t, np.ndarray) else a + (b - a) * min(1, max(0, t))


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


class Part:
    def __init__(self):
        self.p, self.n, self.c, self.i = [], [], [], []
        self.count = 0

    def grid(self, p, c, closed=True):
        """Rings of points (rings, around, 3) joined into a skin."""
        r, k = p.shape[:2]
        idx = np.arange(r * k).reshape(r, k)
        a, b = idx[:-1], idx[1:]
        a2, b2 = np.roll(a, -1, 1), np.roll(b, -1, 1)
        if not closed:
            a, b, a2, b2 = a[:, :-1], b[:, :-1], a2[:, :-1], b2[:, :-1]
        tri = np.concatenate([np.stack([a, a2, b], -1).reshape(-1, 3), np.stack([a2, b2, b], -1).reshape(-1, 3)])
        self.add(p.reshape(-1, 3), np.broadcast_to(c, p.shape).reshape(-1, 3), tri)

    def add(self, p, c, tri):
        n = np.zeros_like(p)
        f = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
        for k in range(3):
            np.add.at(n, tri[:, k], f)
        # Point outwards, whichever way the rings were wound.
        mid = p.mean(0)
        if ((p - mid) * n).sum() < 0:
            n, tri = -n, tri[:, ::-1]
        self.p.append(p)
        self.n.append(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9))
        self.c.append(c)
        self.i.append(tri + self.count)
        self.count += len(p)


dragon, glow = Part(), Part()


def sweep(points, wide, thick, colors, up, around=8, part=dragon):
    """A tapering tube along points; `up` is the direction its thin side faces."""
    pts = np.asarray(points, float)
    t = unit(np.gradient(pts, axis=0))
    s = unit(np.cross(t, up))
    u = np.cross(s, t)
    a = np.arange(around) / around * TAU
    ring = pts[:, None] + s[:, None] * (np.cos(a)[None, :, None] * np.asarray(wide)[:, None, None]) + u[:, None] * (
        np.sin(a)[None, :, None] * np.asarray(thick)[:, None, None]
    )
    part.grid(ring, np.asarray(colors)[:, None])


def curve(ctrl, n):
    """A smooth line through control points."""
    c = np.asarray(ctrl, float)
    c = np.concatenate([[2 * c[0] - c[1]], c, [2 * c[-1] - c[-2]]])
    out = []
    for q in np.linspace(0, len(c) - 3 - 1e-6, n):
        i = int(q)
        f = q - i
        a, b, d, e = c[i : i + 4]
        out.append(0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f**3))
    return np.array(out)


def flame(ctrl, wide, c0, c1, up, n=7, flat=0.35, around=6):
    f = np.linspace(0, 1, n)
    w = wide * SIZE[0] * np.maximum(np.sin(math.pi * (0.25 + 0.75 * f)) ** 0.8, 0.02)
    sweep(curve(ctrl, n), w, w * flat, lerp(rgb(c0), rgb(c1), f), up, around)


SIZE = [1.0]


def ball(at, r, color, part, n=14):
    t = np.linspace(0.02, math.pi - 0.02, n)[:, None]
    a = (np.arange(n * 2) / (n * 2) * TAU)[None]
    r = np.broadcast_to(np.asarray(r, float), (3,)) * SIZE[0]
    p = np.stack([np.sin(t) * np.cos(a) * r[0], np.cos(t) * np.ones_like(a) * r[1], np.sin(t) * np.sin(a) * r[2]], -1)
    part.grid(p + np.asarray(at), rgb(color))


# ---------- the path it flies ----------
TURNS = 1.72


def track(t):
    """t: 0 at the tip of the tail, 1 at the back of the head."""
    t = np.asarray(t, float)
    lon = TAU * TURNS * t + 0.35 - TAU * TURNS + 1.15
    lat = np.radians(-60 + 98 * t + 7.5 * np.sin(TAU * 4.6 * t + 0.6) * np.minimum(1, (1.04 - t) * 6))
    d = np.stack([np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)], -1)
    rise = 0.985 + 0.1 * np.clip((t - 0.93) / 0.07, 0, 1) ** 2
    return d * rise[..., None], d


N, K = 430, 26
t = np.linspace(0, 1, N)
pos, out = track(t)
tan = unit(np.gradient(pos, axis=0))
side = unit(np.cross(tan, out))
nor = np.cross(side, tan)
run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pos, axis=0), axis=1))])
fat = 0.138 * np.minimum(1, (t / 0.42 + 0.02) ** 0.72) * (1 - 0.18 * np.clip((t - 0.86) / 0.14, 0, 1))
a = np.arange(K) / K * TAU
ang = np.minimum(a, TAU - a)  # 0 on the back, pi underneath

# Scales: every other one set back half a step, like roof tiles.
size = 0.062
row = run[:, None] / size
col = a[None] / TAU * 13
fx = (col + 0.5 * (np.floor(row).astype(int) % 2)) % 1 - 0.5
fy = row % 1
lift = np.clip(1 - np.hypot(fx * 1.5, fy - 0.35) * 1.15, 0, 1) * (ang[None] < 2.0)
belly = np.clip((ang[None] - 1.75) / 0.25, 0, 1) * np.ones((N, 1))
plate = (run[:, None] / 0.05) % 1
rad = fat[:, None] * (1 + 0.1 * lift + 0.06 * belly * plate)
body = pos[:, None] + (nor[:, None] * np.cos(a)[None, :, None] + side[:, None] * np.sin(a)[None, :, None]) * rad[..., None]
deep, mid, pale = rgb('#0a2f9c'), rgb('#1f74ff'), rgb('#7fd0ff')
c = lerp(deep, mid, np.clip(0.15 + lift * 1.15, 0, 1))
c = c + (pale - c) * (np.clip(lift - 0.62, 0, 1) * 1.6)[..., None]
c = c + (rgb('#ffc93c') * (0.55 + 0.45 * plate)[..., None] - c) * belly[..., None]
dragon.grid(body, c)


def at(q):
    """Where it is at q, and which way is forward, out and to its side."""
    p, o = track(q)
    f = unit(track(min(q + 0.002, 1))[0] - track(q - 0.002)[0])
    s = unit(np.cross(f, o))
    return p, f, np.cross(s, f), s


# A crest of golden flames all along its back.
q = 0.035
while q < 0.965:
    p, f, u, s = at(q)
    r = float(np.interp(q, t, fat))
    h = 0.05 + r * 0.55
    flame([p + u * r * 0.8, p + u * (r + h * 0.55) - f * h * 0.35, p + u * (r + h) - f * h * 1.15], h * 0.42, '#ffa51f', '#fff08a', s, 6, 0.34)
    q += 0.0135

# The tuft on its tail.
p, f, u, s = at(0.02)
for k in (-2, -1, 0, 1, 2):
    e = p - f * (0.27 - abs(k) * 0.035) + s * k * 0.075 + u * 0.03
    flame([p + f * 0.04, p - f * 0.1 + s * k * 0.05 + u * 0.03, e], 0.034, '#ff8a1a', '#fff0a0', u)

# Four legs, holding on.
for q, reach in ((0.47, 1), (0.8, 1)):
    for g in (-1, 1):
        p, f, u, s = at(q)
        r = float(np.interp(q, t, fat))

        def on(ahead, across, high):
            v = unit(p + f * ahead + s * across * g)
            return v * high

        hip = p + s * g * r * 0.6 + u * 0.01
        knee, foot = on(-0.07, r + 0.12, 1.075), on(0.08, r + 0.2, 1.035)
        n = 9
        sweep(curve([hip, knee, foot], n), np.linspace(0.055, 0.026, n), np.linspace(0.05, 0.024, n), lerp(mid, pale, np.linspace(0, 0.5, n)), unit(p))
        flame([knee, knee - f * 0.06 + u * 0.03, knee - f * 0.13 + u * 0.045], 0.026, '#ff9d1f', '#ffe27a', s)
        for k in (-1, 0, 1, 2):
            away = f * math.cos(k * 0.6) + s * g * math.sin(k * 0.6) if k < 2 else -f
            tip = unit(foot + away * 0.095) * 1.012
            flame([foot, unit(foot + away * 0.055) * 1.055, tip], 0.018, '#2f86ff', '#ffe9a8', s, 6, 0.9)

# ---------- the head ----------
p, f, u, s = at(1.0)
f = unit(f - unit(p) * 0.3)
s = unit(np.cross(f, unit(p)))
u = np.cross(s, f)
O = p + f * 0.03


BIG = 1.32


def L(x, y, z):
    """Forward, up and sideways from the back of the skull."""
    return O + (f * x + u * y + s * z) * BIG


def loft(rings, top, low, split=0.0, around=18, power=0.8):
    b = np.arange(around) / around * TAU
    P, C = [], []
    for x, y, w, h in rings:
        cs, sn = np.cos(b), np.sin(b)
        z = np.sign(cs) * np.abs(cs) ** power * w
        v = np.sign(sn) * np.abs(sn) ** power * h + y
        P.append([L(x, vv, zz) for vv, zz in zip(v, z)])
        C.append(lerp(rgb(low), rgb(top), np.clip((sn - split) * 2.2 + 0.5, 0, 1)))
    dragon.grid(np.array(P), np.array(C))


SIZE[0] = BIG
loft(
    [(-0.13, -0.01, 0.1, 0.1), (-0.04, 0.0, 0.135, 0.12), (0.05, 0.018, 0.15, 0.122), (0.13, 0.02, 0.132, 0.104),
     (0.2, 0.004, 0.1, 0.076), (0.28, -0.004, 0.088, 0.06), (0.36, 0.0, 0.092, 0.06), (0.42, 0.002, 0.08, 0.052),
     (0.455, -0.002, 0.045, 0.032), (0.462, -0.004, 0.004, 0.004)],
    '#2b86ff', '#bfe6ff', -0.35,
)
loft(
    [(0.0, -0.085, 0.1, 0.04), (0.1, -0.115, 0.09, 0.035), (0.2, -0.142, 0.072, 0.028), (0.3, -0.158, 0.066, 0.026),
     (0.37, -0.156, 0.046, 0.022), (0.395, -0.15, 0.004, 0.004)],
    '#ff5a4d', '#ffd36b', 0.1,
)
# Tongue, teeth, nostrils.
flame([L(0.12, -0.085, 0), L(0.27, -0.1, 0), L(0.43, -0.075, 0.02)], 0.036, '#e8283c', '#ff7a6b', u, 8, 0.3)
for z in (-1, 1):
    for x, w, l in ((0.4, 0.056, 0.055), (0.33, 0.074, 0.032), (0.27, 0.074, 0.03)):
        flame([L(x, -0.035, z * w), L(x, -0.05 - l * 0.4, z * w), L(x - 0.008, -0.045 - l, z * w)], 0.011, '#ffffff', '#fff6d8', s, 5, 1)
    ball(L(0.415, 0.047, z * 0.045), 0.026, '#4b9dff', dragon, 8)
    ball(L(0.435, 0.05, z * 0.052), 0.0125, '#071c52', dragon, 7)
    # Eyes under heavy golden brows.
    ball(L(0.125, 0.078, z * 0.112), 0.04, '#ffd21f', glow, 12)
    ball(L(0.149, 0.084, z * 0.133), (0.0165, 0.024, 0.0165), '#0a0a12', dragon, 8)
    flame([L(0.21, 0.092, z * 0.085), L(0.13, 0.142, z * 0.118), L(0.02, 0.165, z * 0.15), L(-0.06, 0.2, z * 0.17)], 0.03, '#ffb52e', '#fff0a0', u, 9, 0.7)
    # Antlers.
    horn = curve([L(0.04, 0.11, z * 0.06), L(-0.05, 0.2, z * 0.085), L(-0.17, 0.25, z * 0.12), L(-0.3, 0.27, z * 0.11)], 12)
    w = np.linspace(0.026, 0.005, 12) * BIG
    sweep(horn, w, w, lerp(rgb('#c98a1c'), rgb('#fff3c4'), np.linspace(0, 1, 12)), s, 8)
    for k, up_ in ((4, 0.085), (7, 0.07)):
        b = horn[k]
        twig = curve([b, b + u * up_ * 0.6 + f * 0.02 + s * z * 0.02, b + u * up_ + f * 0.055 + s * z * 0.03], 6)
        w = np.linspace(0.015, 0.003, 6) * BIG
        sweep(twig, w, w, lerp(rgb('#dca032'), rgb('#fff3c4'), np.linspace(0, 1, 6)), s, 6)
    # Long whiskers, streaming back.
    hair = curve([L(0.4, -0.01, z * 0.075), L(0.45, 0.01, z * 0.17), L(0.33, 0.06, z * 0.27), L(0.13, 0.03, z * 0.3), L(-0.03, 0.09, z * 0.35), L(-0.16, 0.06, z * 0.33)], 26)
    w = np.linspace(0.0125, 0.0025, 26) * BIG
    sweep(hair, w, w, lerp(rgb('#ffcf4a'), rgb('#fff6cf'), np.linspace(0, 1, 26)), u, 6)
    # Ears.
    flame([L(0.0, 0.07, z * 0.13), L(-0.07, 0.1, z * 0.2), L(-0.16, 0.1, z * 0.235)], 0.036, '#1f74ff', '#a8e0ff', u, 7, 0.4)
# Its mane and beard.
for ring, (back, long, wide_) in enumerate(((-0.06, 0.24, 0.04), (-0.12, 0.2, 0.042))):
    for k in range(11):
        g = (k + 0.5 * ring) / 11 * TAU
        cy, cz = math.cos(g), math.sin(g)
        if cy < -0.75:
            continue
        r0 = 0.1
        flame(
            [L(back + 0.03, cy * r0, cz * r0), L(back - long * 0.45, cy * (r0 + 0.075), cz * (r0 + 0.085)), L(back - long, cy * (r0 + 0.07) + 0.02, cz * (r0 + 0.1))],
            wide_, '#ff7a14', '#ffe680', u * cz - s * cy, 7, 0.35,
        )
for z in (-0.045, 0, 0.045):
    flame([L(0.3, -0.17, z), L(0.24, -0.215, z * 1.3), L(0.13, -0.2, z * 1.8)], 0.022, '#ff8a1a', '#ffe680', s, 6, 0.5)

# The pearl it never quite catches, with a lick of flame.
SIZE[0] = 1.1
h = unit(O + f * 0.6)
away = unit(np.cross(np.cross(h, f), h))
pearl = unit(h * math.cos(0.36) + away * math.sin(0.36)) * 1.09
ball(pearl, 0.092, '#fff3cf', glow, 16)
for k in range(6):
    g = k / 6 * TAU
    n_ = unit(pearl)
    o1 = unit(np.cross(n_, away))
    d = o1 * math.cos(g) + unit(np.cross(o1, n_)) * math.sin(g)
    flame([pearl + d * 0.07, pearl + d * 0.12 + n_ * 0.012, pearl + d * 0.15 + away * 0.075 + n_ * 0.02], 0.028, '#ff8a1a', '#ffe27a', n_, 6, 0.4)


# ---------- a small glTF file ----------
def pack(parts):
    blob, views, acc, prims = b'', [], [], []

    def put(data, count, kind, comp, norm=False, stride=None, target=34962, **more):
        nonlocal blob
        blob += b'\0' * (-len(blob) % 4)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': target, **({'byteStride': stride} if stride else {})})
        blob += data
        acc.append({'bufferView': len(views) - 1, 'componentType': comp, 'count': count, 'type': kind, **({'normalized': True} if norm else {}), **more})
        return len(acc) - 1

    for m, (name, part) in enumerate(parts):
        P, N_, C, I = (np.concatenate(x) for x in (part.p, part.n, part.c, part.i))
        n = len(P)
        z = np.zeros((n, 1))
        ps = np.round(np.concatenate([P / 2, z], 1) * 32767).astype('<i2')
        lo, hi = ps[:, :3].min(0).tolist(), ps[:, :3].max(0).tolist()
        cs = np.round(np.clip(np.concatenate([C, z + 1], 1), 0, 1) * 65535).astype('<u2')
        prims.append((name, {'attributes': {
            'POSITION': put(ps.tobytes(), n, 'VEC3', 5122, True, 8, min=lo, max=hi),
            'NORMAL': put(np.round(np.concatenate([N_, z], 1) * 127).astype('i1').tobytes(), n, 'VEC3', 5120, True, 4),
            'COLOR_0': put(cs.tobytes(), n, 'VEC4', 5123, True, 8),
        }, 'indices': put(I.astype('<u2').tobytes(), I.size, 'SCALAR', 5123, target=34963), 'material': m}))
        assert n < 65536
        print('baked', name, n, 'points', len(I), 'faces, furthest', round(float(np.linalg.norm(P, axis=1).max()), 3))
    blob += b'\0' * (-len(blob) % 4)
    doc = {
        'asset': {'version': '2.0', 'generator': 'scripts/art/dragon.py'},
        'extensionsUsed': ['KHR_mesh_quantization'],
        'extensionsRequired': ['KHR_mesh_quantization'],
        'scene': 0,
        'scenes': [{'nodes': list(range(len(prims)))}],
        'nodes': [{'mesh': k, 'name': n, 'scale': [2, 2, 2]} for k, (n, _) in enumerate(prims)],
        'meshes': [{'name': n, 'primitives': [q]} for n, q in prims],
        'materials': [{'name': n} for n, _ in prims],
        'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
    }
    j = json.dumps(doc, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    head = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(blob))
    return head + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + blob


with open(OUT, 'wb') as file:
    file.write(pack([('dragon', dragon), ('glow', glow)]))

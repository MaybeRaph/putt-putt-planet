"""
Bakes the ball skins of the Lagoon and Temple Cases (docs/CASES.md) into client/src/assets/skins/.

    blender --background --python scripts/art/case_skins.py -- [name ...]

Each skin is worked out on the ball itself (every pixel is a direction from its middle), so there is
no seam and nothing is squeezed at the poles. Four pictures per skin, read by rendering/caseSkins.ts:
    <name>.color.webp   the paint
    <name>.relief.webp  slopes: top half east, bottom half north (0.5 is flat, 1 is a slope of 1.5)
    <name>.surf.webp    red: how far it stands out, green: roughness, blue: metal
    <name>.glow.webp    what lights up (only skins that glow)
and <name>.thumb.webp, the ball as the menus show it.
"""
import math
import os
import sys

import bpy
import numpy as np

# (SKIN_W=1024 bakes quick, rough previews.)
W = int(os.environ.get('SKIN_W', 2048))
H = W // 2
TAU = math.pi * 2
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'client', 'src', 'assets', 'skins')
F = np.float32

phi = ((np.arange(W) + 0.5) / W * TAU).astype(F)[None, :]
the = ((np.arange(H) + 0.5) / H * math.pi).astype(F)[:, None]
SIN = np.maximum(np.sin(the), 1e-4)
D = np.stack([-np.cos(phi) * np.sin(the), np.cos(the) * np.ones_like(phi), np.sin(phi) * np.sin(the)], -1).astype(F)

# ---------- tools ----------
_r = np.random.default_rng(5)
PERM = np.concatenate([_r.permutation(256)] * 2).astype(np.int32)
GRAD = _r.normal(size=(256, 3)).astype(F)
GRAD /= np.linalg.norm(GRAD, axis=1, keepdims=True)


def noise(p):
    """Smooth 3D noise, about -1..1."""
    i = np.floor(p).astype(np.int32)
    f = (p - i).astype(F)
    i &= 255
    w = f * f * f * (f * (f * 6 - 15) + 10)
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                g = GRAD[PERM[(PERM[(PERM[(i[..., 0] + a) & 255] + i[..., 1] + b) & 255] + i[..., 2] + c) & 255]]
                d = g[..., 0] * (f[..., 0] - a) + g[..., 1] * (f[..., 1] - b) + g[..., 2] * (f[..., 2] - c)
                k = (w[..., 0] if a else 1 - w[..., 0]) * (w[..., 1] if b else 1 - w[..., 1])
                out = out + d * k * (w[..., 2] if c else 1 - w[..., 2])
    return out * 1.7


def fbm(p, octaves=4, gain=0.5):
    out, a, n = 0, 1.0, 0
    for o in range(octaves):
        out = out + a * noise(p * (2.03**o) + 13.7 * o)
        n += a
        a *= gain
    return out / n


def hexc(s):
    return np.array([int(s[i : i + 2], 16) / 255 for i in (1, 3, 5)], dtype=F)


def step(a, b, x):
    d = b - a
    d = np.where(np.abs(d) < 1e-9, 1e-9, d)
    t = np.clip((x - a) / d, 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a = hexc(a) if isinstance(a, str) else a
    b = hexc(b) if isinstance(b, str) else b
    t = np.asarray(t, dtype=F)
    return a + (b - a) * (t[..., None] if t.ndim == 2 else t)


def unit(v):
    v = np.array(v, dtype=F)
    return v / np.linalg.norm(v)


def frame(axis):
    a = unit(axis)
    r = unit(np.cross([0, 1, 0] if abs(a[1]) < 0.95 else [1, 0, 0], a))
    return a, r, np.cross(a, r)


def polar(axis):
    """Angle from the axis, and the way round it."""
    a, r, s = frame(axis)
    return np.arccos(np.clip(D @ a, -1, 1)), np.arctan2(D @ s, D @ r)


def wrap(x):
    return (x + math.pi) % TAU - math.pi


def blur(h, px):
    """A soft copy, wrapped round the ball."""
    k = 8
    small = h.reshape(H // k, k, W // k, k).mean((1, 3))
    s = max(px / k, 0.5)
    fy = np.fft.fftfreq(small.shape[0] * 2)[:, None]
    fx = np.fft.rfftfreq(small.shape[1])[None, :]
    pad = np.concatenate([small, small[::-1]], 0)
    pad = np.fft.irfft2(np.fft.rfft2(pad) * np.exp(-2 * (math.pi * s) ** 2 * (fx**2 + fy**2)), s=pad.shape)
    return zoom(pad[: H // k].astype(F), k)


def zoom(a, k):
    h, w = a.shape
    y = np.clip((np.arange(h * k) + 0.5) / k - 0.5, 0, h - 1)
    x = (np.arange(w * k) + 0.5) / k - 0.5
    y0 = np.floor(y).astype(int)
    x0 = np.floor(x).astype(int)
    fy, fx = (y - y0)[:, None].astype(F), (x - x0)[None, :].astype(F)
    y1 = np.minimum(y0 + 1, h - 1)
    a0, a1 = a[y0], a[y1]
    top = a0[:, x0 % w] * (1 - fx) + a0[:, (x0 + 1) % w] * fx
    bot = a1[:, x0 % w] * (1 - fx) + a1[:, (x0 + 1) % w] * fx
    return top * (1 - fy) + bot * fy


def spread(n, seed=0, jitter=0.0):
    """n points spread evenly over the ball."""
    i = np.arange(n) + 0.5
    y = 1 - 2 * i / n
    a = math.pi * (1 + 5**0.5) * i + seed
    r = np.sqrt(1 - y * y)
    p = np.stack([np.cos(a) * r, y, np.sin(a) * r], 1)
    if jitter:
        p += np.random.default_rng(seed).normal(size=p.shape) * jitter
        p /= np.linalg.norm(p, axis=1, keepdims=True)
    return p.astype(F)


def near(points, reach):
    """For every pixel: distance to the closest point within reach, and which one it is."""
    best = np.full((H, W), 9.0, F)
    who = np.zeros((H, W), np.int32)
    for i, p in enumerate(points):
        ys, xs = patch(p, reach)
        d = np.arccos(np.clip(D[ys][:, xs] @ p, -1, 1))
        b = best[np.ix_(ys, xs)]
        m = d < b
        best[np.ix_(ys, xs)] = np.where(m, d, b)
        who[np.ix_(ys, xs)] = np.where(m, i, who[np.ix_(ys, xs)])
    return best, who


def patch(p, reach):
    """Rows and columns that can lie within reach of a direction."""
    t = math.acos(max(-1, min(1, float(p[1]))))
    y0 = max(0, int((t - reach) / math.pi * H))
    y1 = min(H, int((t + reach) / math.pi * H) + 1)
    lo = min(math.sin(max(t - reach, 0)), math.sin(min(t + reach, math.pi)))
    if t - reach <= 0.02 or t + reach >= math.pi - 0.02 or lo < math.sin(reach) * 0.9:
        return np.arange(y0, y1), np.arange(W)
    c = math.atan2(float(p[2]), -float(p[0])) / TAU * W
    half = int(reach / lo / TAU * W * 1.2) + 2
    if half * 2 >= W:
        return np.arange(y0, y1), np.arange(W)
    return np.arange(y0, y1), np.arange(int(c) - half, int(c) + half) % W


class Skin:
    def __init__(self):
        self.color = np.ones((H, W, 3), F)
        self.h = np.zeros((H, W), F)
        self.rough = np.full((H, W), 0.5, F)
        self.metal = np.zeros((H, W), F)
        self.glow = None
        self.dimples = 0.0
        self.face = (0, 0.5, 1)
        """How dark the hollows are painted."""
        self.shade = 0.5

    def put(self, m, color, h=None, rough=None, metal=None):
        self.color = mix(self.color, color, m)
        for k, v in (('h', h), ('rough', rough), ('metal', metal)):
            if v is not None:
                old = getattr(self, k)
                setattr(self, k, (old + (v - old) * m).astype(F))


# ---------- the Lagoon Case ----------
def coconut():
    s = Skin()
    al, be = polar((0.12, 0.72, 0.7))
    ring = np.stack([np.cos(be), np.sin(be), al * 0], -1)
    lean = noise(D * 3) * 0.25
    b2 = be + lean
    ring = np.stack([np.cos(b2), np.sin(b2), al * 0], -1)
    hair = np.zeros((H, W), F)
    for k, (f, g) in enumerate(((9, 0.7), (21, 1.1), (48, 1.6))):
        p = ring * f
        p[..., 2] = al * g + k * 7
        hair += (1 - np.abs(noise(p)) * 2.2) * (0.5, 0.32, 0.18)[k]
    patchy = fbm(D * 2.3, 3)
    s.color = mix('#2f1a0e', '#8b5a30', np.clip(hair * 0.8 + patchy * 0.5 + 0.1, 0, 1))
    s.color = mix(s.color, '#c79a63', step(0.62, 0.95, hair) * 0.8)
    s.h = hair * 0.035
    s.rough[:] = 0.92
    # Three ridges run down from between the eyes.
    for k in range(3):
        d = np.abs(wrap(be - k * TAU / 3 - TAU / 6)) * np.sin(al)
        s.h += 0.035 * np.exp(-((d / 0.09) ** 2)) * step(0.25, 0.6, al)
        s.color = mix(s.color, '#a8743f', 0.5 * np.exp(-((d / 0.06) ** 2)) * step(0.25, 0.6, al))
    a, r, q = frame((0.12, 0.72, 0.7))
    for k in range(3):
        t = k * TAU / 3 - 0.55
        c = unit(a * math.cos(0.4) + (r * math.cos(t) + q * math.sin(t)) * math.sin(0.4))
        d = np.arccos(np.clip(D @ c, -1, 1)) + noise(D * 9) * 0.012
        s.h += 0.03 * np.exp(-(((d - 0.2) / 0.045) ** 2))
        s.put(step(0.205, 0.16, d), '#160b06', h=-0.05 + 0.02 * step(0.12, 0, d), rough=0.55)
        s.color = mix(s.color, '#d0a36c', 0.55 * np.exp(-(((d - 0.205) / 0.022) ** 2)))
    # Cracked open at the far end: a jagged white rim, and coconut water inside.
    saw = np.abs(((be / TAU * 17) % 1) - 0.5) * 2
    jag = noise(np.stack([np.cos(be) * 2.6, np.sin(be) * 2.6, be * 0], -1)) * 0.13 + (saw - 0.5) * 0.085
    t = al - (2.02 + jag)
    s.put(step(-0.012, 0.0, t), '#24130a', h=0.012, rough=0.8)
    flesh = step(0.035, 0.05, t)
    s.put(flesh, mix('#fffdf4', '#efe6d0', step(0.1, 0.36, t) + noise(D * 14) * 0.12), h=0.03 - 0.05 * step(0.16, 0.36, t), rough=0.45)
    t2 = al - 2.46 - noise(D * 3 + 4) * 0.02
    s.put(step(0, 0.03, t2), mix('#d3e7e2', '#f4fffb', step(-0.2, 0.5, noise(D * 5))), h=-0.055, rough=0.06)
    s.face = (0.1, 0.55, 1)
    return s


def star_arms(axis, arms, reach, wide, curl):
    """A starfish: how far inside it a pixel is (0 at the edge, 1 on the ridge), and where on its arm."""
    al, be = polar(axis)
    best = np.full((H, W), -1.0, F)
    along = np.zeros((H, W), F)
    side = np.zeros((H, W), F)
    for k in range(arms):
        d = wrap(be - k * TAU / arms - 0.35 - curl[k] * al * al * 0.28)
        lat = np.arcsin(np.clip(np.sin(al) * np.sin(d), -1, 1))
        run = np.arctan2(np.sin(al) * np.cos(d), np.cos(al))
        run = np.where((np.abs(d) > math.pi / 2) & (run > 0), -run, run)
        f = np.clip(run / reach, 0, 1)
        w = wide * (1 - f) ** 0.75 * (1 - 0.25 * np.sin(f * math.pi)) + 0.045
        e = np.where((run > -0.25) & (np.abs(d) < 1.6), 1 - np.abs(lat) / w, -1)
        e = np.where(run > reach, 1 - np.hypot(lat, run - reach) / 0.045, e)
        m = e > best
        best = np.where(m, e, best)
        along = np.where(m, run, along)
        side = np.where(m, lat / w, side)
    return best, along, side, al


def starfish():
    s = Skin()
    # Wet sand: fine grains, a few dark and pearly ones, and wind ripples.
    grain = np.random.default_rng(2).random((H, W)).astype(F)
    fine = noise(D * 60) * 0.5 + (grain - 0.5) * 0.7
    ripple = np.sin(D[..., 1] * 26 + noise(D * 2.4) * 5)
    s.color = mix('#d9b277', '#f6e2b4', np.clip(0.55 + fine * 0.35 + ripple * 0.13, 0, 1))
    s.color = mix(s.color, '#8d6a42', step(0.985, 0.99, grain) * 0.8)
    s.color = mix(s.color, '#ffffff', step(0.012, 0.008, grain) * 0.8)
    s.h = fine * 0.006 + ripple * 0.008
    s.rough[:] = 0.95
    d, who = near(spread(46, 3, 0.09), 0.06)
    shell = step(0.045, 0.038, d) * (who % 3 == 0)
    s.put(shell, mix('#fff3e6', '#ff9fb0', 0.5 + 0.5 * np.sin(d * 260)), h=0.02)
    axis = (0.15, 0.62, 0.77)
    e, run, side, al = star_arms(axis, 5, 1.82, 0.46, (0.5, -0.6, 0.35, -0.3, 0.7))
    s.color = mix(s.color, '#7a5230', 0.55 * step(-0.35, 0.0, e) * step(0.02, -0.02, e))
    inside = step(-0.02, 0.05, e)
    dome = np.sqrt(np.clip(1 - (1 - np.clip(e, 0, 1)) ** 2, 0, 1))
    thick = 0.105 * (1 - 0.55 * np.clip(run / 1.82, 0, 1))
    skin = mix('#d8400f', '#ff8a2e', np.clip(dome * 1.05 + noise(D * 7) * 0.2, 0, 1))
    skin = mix(skin, '#ffb14a', step(0.75, 1, e) * 0.6)
    bumps, _ = near(spread(1500, 9, 0.02), 0.05)
    dots = step(0.026, 0.012, bumps) * step(0.12, 0.3, e)
    skin = mix(skin, '#ffc27a', dots * 0.75)
    h = dome * thick + dots * 0.009
    # Rows of pale studs: one down each ridge, one along either edge.
    for off, gap, size in ((0.0, 0.125, 0.036), (0.56, 0.1, 0.021), (-0.56, 0.1, 0.021)):
        shrink = 1 - 0.45 * np.clip(run / 1.82, 0, 1)
        cell = (run / gap) % 1 - 0.5
        w = 0.46 * (1 - np.clip(run / 1.82, 0, 1)) ** 0.75 + 0.045
        q = np.hypot((side - off) * w, cell * gap) / (size * shrink)
        stud = step(1, 0.75, q) * (run > 0.06) * (run < 1.8)
        skin = mix(skin, '#ffeccb', stud)
        h = h + np.sqrt(np.clip(1 - q * q, 0, 1)) * 0.018 * (run > 0.06) * (run < 1.8)
    s.put(inside, skin, h=h, rough=0.6)
    s.face = axis
    return s


def corals(seed=4):
    rng = np.random.default_rng(seed)
    dist = np.full((H, W), 9.0, F)
    tip = np.zeros((H, W), F)
    who = np.zeros((H, W), np.int32)
    roots = spread(12, 2, 0.12)

    def branch(p, t, length, r, level, i):
        q = unit(p + t * length)
        ys, xs = patch(unit(p + q), length + r + 0.08)
        d = D[ys][:, xs]
        ab = q - p
        k = np.clip((d - p) @ ab / (ab @ ab), 0, 1)
        near_ = p + k[..., None] * ab
        near_ /= np.linalg.norm(near_, axis=-1, keepdims=True)
        rr = r * (1 - 0.25 * k)
        e = np.linalg.norm(d - near_, axis=-1) / rr
        ix = np.ix_(ys, xs)
        m = e < dist[ix]
        dist[ix] = np.where(m, e, dist[ix])
        tip[ix] = np.where(m, level + k, tip[ix])
        who[ix] = np.where(m, i, who[ix])
        if level < 3:
            for side in (-1, 1):
                a = side * rng.uniform(0.3, 0.75)
                t2 = unit(ab)
                n = np.cross(q, t2)
                branch(q, unit(t2 * math.cos(a) + n * math.sin(a)), length * rng.uniform(0.62, 0.86), r * 0.76, level + 1, i)

    for i, p in enumerate(roots):
        _, a, b = frame(p)
        turn = rng.uniform(0, TAU)
        for k in range(5):
            g = turn + k * TAU / 5 + rng.uniform(-0.2, 0.2)
            branch(p, a * math.cos(g) + b * math.sin(g), rng.uniform(0.14, 0.19), 0.056, 0, i)
    return dist, tip, who, roots


def reef():
    s = Skin()
    n = fbm(D * 1.7 + 3, 3)
    s.color = mix('#07718c', '#35d9cf', np.clip(0.5 + n * 0.8, 0, 1))
    w = D * 5 + np.stack([noise(D * 3 + k * 9) for k in range(3)], -1) * 0.9
    lines = np.minimum(np.abs(noise(w)), np.abs(noise(w * 1.7 + 5)))
    s.color = mix(s.color, '#c8fff2', step(0.07, 0.0, lines) * 0.6)
    s.rough[:] = 0.22
    dist, tip, who, roots = corals()
    # Its shade on the sand below.
    s.color = mix(s.color, '#04405c', 0.6 * step(2.1, 1.0, dist))
    pal = [hexc(c) for c in ('#ff4f8b', '#ff7a2f', '#ff6e6e', '#c04dff', '#ffb52e', '#ff5470')]
    tips = [hexc(c) for c in ('#ffd3e4', '#ffe1b0', '#ffe0d6', '#f0ccff', '#fff3bd', '#ffd9c2')]
    base = np.array(pal)[who % 6]
    end = np.array(tips)[who % 6]
    c = base + (end - base) * (step(2.4, 4.0, tip) * 0.9)[..., None]
    knob, _ = near(spread(2600, 5, 0.015), 0.04)
    c = mix(c, end, step(0.018, 0.008, knob) * 0.65)
    dome = np.sqrt(np.clip(1 - np.minimum(dist, 1) ** 2, 0, 1))
    c = c * (0.62 + 0.38 * dome[..., None])
    s.put(step(1.02, 0.94, dist), c.astype(F), h=0.012 + dome * 0.055 * (1 - tip * 0.12) + step(0.018, 0.006, knob) * 0.006, rough=0.62)
    # Little fish in the gaps.
    rng = np.random.default_rng(12)
    done = 0
    for p in spread(150, 6, 0.05):
        iy = int(math.acos(float(p[1])) / math.pi * H) % H
        ix = int((math.atan2(float(p[2]), -float(p[0])) / TAU) % 1 * W) % W
        ys, xs = patch(p, 0.1)
        if dist[np.ix_(ys, xs)][np.arccos(np.clip(D[ys][:, xs] @ p, -1, 1)) < 0.085].min() < 1.15:
            continue
        _, a, b = frame(p)
        g = rng.uniform(-0.5, 0.5) + (math.pi if rng.random() < 0.5 else 0)
        fx, fy = a * math.cos(g) + b * math.sin(g), -a * math.sin(g) + b * math.cos(g)
        x, y = D @ fx, D @ fy
        front = D @ p > 0.9
        body = np.hypot(x / 0.068, y / 0.038)
        tail = np.maximum(np.abs(y) - (-0.045 - x) * 0.75 - 0.004, np.maximum(-0.1 - x, x + 0.045)) / 0.03 + 1
        fish = np.minimum(body, tail)
        paint, band = (('#ffd21f', '#1a4cff'), ('#ff7a1a', '#ffffff'), ('#3b6bff', '#ffe14d'))[done % 3]
        col = mix(paint, band, step(0.009, 0.006, np.abs(np.abs(x + 0.005) - 0.022)))
        col = mix(col, '#101528', step(0.0085, 0.006, np.hypot(x - 0.043, y - 0.008)))
        s.put(step(1.06, 0.94, fish) * front, col, h=0.022, rough=0.25)
        done += 1
        if done > 13:
            break
    s.face = (0.2, 0.4, 1)
    return s


def jellyfish():
    s = Skin()
    axis = (0.05, 0.86, 0.5)
    al, be = polar(axis)
    deep = fbm(D * 1.6, 3)
    s.color = mix('#0a0c38', '#251a78', np.clip(0.45 + deep * 0.8 - (al - 1.6) * 0.25, 0, 1))
    glow = np.zeros((H, W, 3), F)
    s.rough[:] = 0.2

    def light(m, c, k):
        nonlocal glow
        glow = np.maximum(glow, hexc(c) * (m * k)[..., None])

    # Frilled arms and fine threads wave down from under the bell.
    for k in range(20):
        fine = k % 5 != 0
        b0 = k * TAU / 20 + 0.1
        sway = 0.2 * np.sin(al * 4.2 + k * 2.1) * step(1.2, 2.2, al) + 0.06 * np.sin(al * 11 + k)
        d = np.abs(wrap(be - b0 - sway)) * np.sin(al)
        end = 2.95 - (k * 7 % 5) * 0.09
        run = step(end, end - 0.35, al) * step(1.18, 1.3, al)
        if fine:
            m = step(0.022, 0.006, d) * run
            s.put(m, '#86f7ff', rough=0.2)
            light(m, '#4fe9ff', 0.75)
            bead = step(0.03, 0.012, np.hypot(d, ((al * 7 + k * 0.37) % 1 - 0.5) / 7)) * run
            s.put(bead, '#eaffff', h=0.012)
            light(bead, '#c8ffff', 1.0)
        else:
            w = 0.105 * (1 - 0.55 * step(1.3, 2.9, al)) * (1 + 0.32 * np.sin(al * 30 + k + 9 * wrap(be - b0 - sway)))
            m = step(1, 0.82, d / w) * run
            c = mix('#ff9cf3', '#7a4dff', np.clip(d / w, 0, 1))
            s.put(m, c, h=0.028 * np.sqrt(np.clip(1 - (d / w) ** 2, 0, 1)), rough=0.3)
            light(m * (1 - 0.6 * np.clip(d / w, 0, 1)), '#c76bff', 0.9)
    # The bell: ribs, a scalloped hem, and the four rings you can see through its top.
    hem = 1.22 + 0.07 * np.abs(np.cos(be * 8))
    e = hem - al
    bell = step(-0.01, 0.015, e)
    f = np.clip(al / 1.25, 0, 1)
    c = mix('#0f6fc4', '#27f3ff', f**1.5 * 0.85 + noise(D * 4) * 0.08)
    rib = np.abs(np.sin(be * 8)) ** 14 * step(0.45, 0.8, al)
    c = mix(c, '#d8ffff', rib * 0.75)
    c = mix(c, '#ffffff', step(0.075, 0.02, e) * 0.8)
    s.put(bell, c, h=0.045 * step(0, 0.16, e) + 0.012 * (1 - rib), rough=0.1)
    light(bell * (0.25 + 0.45 * f), '#12c9ff', 0.9)
    light(bell * rib, '#7dfbff', 1.0)
    light(bell * step(0.1, 0.02, e), '#b9ffff', 1.0)
    a, r, q = frame(axis)
    for k in range(4):
        t = k * TAU / 4 + 0.5
        o = unit(a * math.cos(0.36) + (r * math.cos(t) + q * math.sin(t)) * math.sin(0.36))
        d = np.arccos(np.clip(D @ o, -1, 1))
        m = np.exp(-(((d - 0.155) / 0.035) ** 2))
        s.color = mix(s.color, '#ff9df0', m)
        light(m, '#ff63e6', 1.0)
        s.color = mix(s.color, '#8a5cff', step(0.13, 0.06, d) * 0.45)
    # Specks of plankton.
    d, who = near(spread(300, 8, 0.06), 0.03)
    m = step(0.013, 0.004, d) * (al > 1.35) * (0.4 + 0.6 * ((who * 37 % 10) / 10))
    s.color = mix(s.color, '#9ff6ff', m)
    light(m, '#6ff0ff', 0.9)
    s.glow = glow
    s.shade = 0.2
    s.face = (0.05, 0.3, 1)
    return s


def pearl():
    s = Skin()
    w = D * 1.1 + np.stack([noise(D * 1.2 + 17 * k) for k in range(3)], -1) * 1.1
    n = fbm(w, 2, 0.35)
    m = fbm(w * 0.9 + 31, 2, 0.3)
    s.color = mix('#343849', '#7a83a3', np.clip(0.5 + n * 0.8, 0, 1))
    s.color = mix(s.color, '#3f9c86', step(-0.05, 0.75, m) * 0.6)
    s.color = mix(s.color, '#b56a9c', step(-0.05, 0.75, -m) * 0.6)
    s.color = mix(s.color, '#dfe6ff', step(0.1, 0.9, n) * 0.4)
    # Layers of nacre, like the lines on a map.
    line = np.abs(((n * 7) % 1) - 0.5) * 2
    s.color = mix(s.color, '#dfe7ff', step(0.14, 0, line) * 0.13)
    s.h = n * 0.004
    s.rough = np.clip(0.2 + line * 0.05, 0.1, 0.4)
    s.metal[:] = 0.55
    s.shade = 0
    return s


def scales(axis, n, tall=0.5):
    """
    Overlapping scales that shrink towards both ends without being squeezed (a Mercator map of the
    ball is square everywhere). Returns the distance in from a scale's edge, its own x and y and
    its number.
    """
    al, be = polar(axis)
    a = np.clip(al, 0.02, math.pi - 0.02)
    m = np.log(np.tan(a / 2)) / (TAU / n)
    x = be / (TAU / n)
    edge = np.full((H, W), -1.0, F)
    lx = np.zeros((H, W), F)
    ly = np.zeros((H, W), F)
    num = np.zeros((H, W), np.int32)
    r = 0.585
    first = np.ceil((m - r) / tall).astype(np.int32)
    for k in range(3):
        row = first + k
        dy = m - row * tall
        off = 0.5 * (row & 1)
        i = np.round(x - off)
        dx = x - off - i
        inside = np.where(dy >= 0, r - np.hypot(dx, dy * (0.92 + 0.5 * np.abs(dx))), r - np.abs(dx))
        take = (edge < 0) & (inside > 0)
        edge = np.where(take, inside, edge)
        lx, ly = np.where(take, dx, lx), np.where(take, dy, ly)
        num = np.where(take, (row * 131 + (i.astype(np.int32) % n) * 17) & 1023, num)
    return edge, lx, ly, num, al


EYE = unit((0.0, 0.42, 0.91))


def leviathan():
    s = Skin()
    e, x, y, num, al = scales((1, 0.25, 0.1), 17)
    rnd = np.random.default_rng(6).random(1024).astype(F)[num]
    tip = np.clip((y + 0.1) / 0.68, 0, 1)
    c = mix('#04282f', '#0c8074', np.clip(tip * 0.75 + rnd * 0.3, 0, 1))
    c = mix(c, '#4fe0bd', step(0.7, 1, tip) * (0.35 + 0.4 * rnd))
    c = mix(c, '#0a3f6b', (rnd > 0.78) * 0.45)
    ridge = np.exp(-((x / 0.055) ** 2)) * step(0.0, 0.25, y) * step(0.0, 0.18, e)
    c = mix(c, '#8ff5da', ridge * 0.35)
    groove = np.sin(np.hypot(x, y + 0.5) * 60) * 0.5 + 0.5
    c = c * (0.86 + 0.14 * groove[..., None])
    s.color = c.astype(F)
    s.h = 0.012 + 0.06 * tip * step(0, 0.09, e) + ridge * 0.012 + groove * 0.002
    s.rough = np.clip(0.26 + 0.15 * rnd, 0, 1).astype(F)
    s.metal[:] = 0.35
    # Light from below shows between the scales, brighter in some places.
    seam = step(0.085, 0.0, e) * (1 - step(0.75, 1, tip) * 0.35)
    where = np.clip(0.55 + fbm(D * 2.1 + 40, 2) * 1.6, 0.12, 1.2)
    glow = hexc('#2bffc8') * (seam * where)[..., None]
    s.color = mix(s.color, '#6dffe0', seam * 0.6)
    # The socket of its eye (the eye itself is a small model of its own).
    d = np.arccos(np.clip(D @ EYE, -1, 1))
    ang = np.arctan2(D[..., 0], D @ np.cross(EYE, [1, 0, 0]))
    lump = 0.5 + 0.5 * np.cos(ang * 11)
    brow = np.exp(-(((d - 0.47) / 0.075) ** 2))
    zone = step(0.6, 0.54, d)
    s.put(zone, mix('#06363c', '#17a08c', brow * (0.45 + 0.55 * lump)), h=0.02 + brow * (0.05 + 0.03 * lump), rough=0.35)
    glow *= 1 - zone[..., None]
    rim = np.exp(-(((d - 0.575) / 0.02) ** 2))
    glow = np.maximum(glow, hexc('#2bffc8') * (rim * 0.8)[..., None])
    s.put(step(0.39, 0.35, d), '#02090c', h=-0.03, rough=0.5)
    s.glow = np.clip(glow, 0, 1)
    s.face = EYE
    return s


# ---------- the Temple Case ----------
def jade():
    s = Skin()
    w = D * 1.5 + np.stack([fbm(D * 1.4 + 11 * k, 3) for k in range(3)], -1) * 1.1
    n = fbm(w, 4)
    s.color = mix('#1b6e4f', '#63c79a', np.clip(0.5 + n * 0.95, 0, 1))
    s.color = mix(s.color, '#0d4a37', step(0.2, 0.65, fbm(w * 1.4 + 50, 3)) * 0.6)
    vein = np.zeros((H, W), F)
    for f, wd, k in ((1.6, 0.035, 0.95), (3.1, 0.03, 0.6), (6.5, 0.035, 0.3)):
        vein = np.maximum(vein, step(wd, 0, np.abs(noise(w * f + 70 * f))) * k * step(-0.5, 0.2, noise(D * 2 + f)))
    s.color = mix(s.color, '#e3f9ec', vein * 0.85)
    cloud = step(0.15, 0.6, fbm(w * 0.8 + 90, 3))
    s.color = mix(s.color, '#bdeed3', cloud * 0.45)
    s.rough[:] = 0.16
    s.dimples = 0.22
    s.shade = 0.35
    return s


def mosaic():
    s = Skin()
    axis = (0.0, 0.8, 0.6)
    al, be = polar(axis)
    rows = 23
    gap = math.pi / rows
    row = np.clip((al / gap).astype(np.int32), 0, rows - 1)
    mid = (row + 0.5) * gap
    count = np.maximum(1, np.round(TAU * np.sin(mid) / gap))
    off = np.random.default_rng(1).random(rows).astype(F)[row]
    c = (be / TAU + 0.5) * count + off
    i = np.floor(c)
    bm = ((i + 0.5 - off) / count - 0.5) * TAU
    num = ((row * 71 + (i % count) * 13).astype(np.int32) * 7919) & 4095
    r = np.random.default_rng(3).random((5, 4096)).astype(F)
    # Each tile is a little crooked, and none is quite the same size.
    x = (c - i - 0.5) + (r[0][num] - 0.5) * 0.05
    y = (al / gap - row - 0.5) + (r[1][num] - 0.5) * 0.05
    t = (r[2][num] - 0.5) * 0.16
    x, y = x * np.cos(t) - y * np.sin(t), x * np.sin(t) + y * np.cos(t)
    size = 0.43 - r[3][num] * 0.03
    q = np.maximum(np.abs(x), np.abs(y))
    q = np.where((np.abs(x) > size - 0.1) & (np.abs(y) > size - 0.1), size - 0.1 + np.hypot(np.abs(x) - size + 0.1, np.abs(y) - size + 0.1), q)
    tile = step(size, size - 0.035, q)
    # The picture: a flower at either end, a gold ring, and a wave round the middle.
    am = np.minimum(mid, math.pi - mid)
    turn = np.where(mid > math.pi / 2, TAU / 12, 0)
    petal = am < 0.34 + 0.44 * np.abs(np.cos(3 * (bm + turn)))
    wave = mid - math.pi / 2 - 0.2 * np.sin(6 * bm)
    v = r[4][num]

    def pick(names):
        return np.array([hexc(n) for n in names])[(v * len(names)).astype(np.int32) % len(names)]

    cream = pick(('#f3ead2', '#e6d7b3', '#fbf5e4', '#ecdfc0', '#dccaa0'))
    teal = pick(('#2f9a94', '#1f7f86', '#49b3a4', '#27908f', '#16697a'))
    deep = pick(('#14566b', '#1a6377', '#0f4a5f'))
    red = pick(('#d0683f', '#bb5430', '#dc7d4d'))
    gold = pick(('#e8b23a', '#f2c556', '#d99c26'))

    def lay(base, new, m):
        return np.where(m[..., None], new, base)

    col = lay(cream, teal, petal)
    col = lay(col, red, am < 0.2)
    col = lay(col, gold, am < 0.08)
    col = lay(col, gold, (am > 0.86) & (am < 1.0))
    col = lay(col, teal, (np.abs(wave) < 0.2))
    col = lay(col, deep, (wave > 0.2) & (mid < 2.06))
    col = lay(col, red, (r[1][num] > 0.97) & (am > 1.05))
    grit = noise(D * 70)
    s.color = mix('#b79c6e', '#dcc597', np.clip(0.5 + grit * 0.5, 0, 1))
    col = col * (1 + noise(D * 24)[..., None] * 0.05)
    lean = (r[0][num] - 0.5) * x + (r[3][num] - 0.5) * y
    s.h = grit * 0.003 - 0.022
    s.rough[:] = 0.95
    s.put(tile, col.astype(F), h=0.012 + lean * 0.045 + 0.01 * step(size, size - 0.12, q), rough=0.22)
    s.metal = ((col == gold).all(-1) * tile * 0.7).astype(F)
    s.face = (0.0, 0.72, 0.8)
    return s


def halves(axis, turn):
    """Both ends of the ball alike: the angle from the nearer pole and the way round it."""
    al, be = polar(axis)
    far = al > math.pi / 2
    return np.where(far, math.pi - al, al), np.where(far, wrap(-be + turn), be), far


def petal_ring(al, be, lo, hi, n, off):
    """One ring of pointed petals: 1 in the middle of a petal, 0 at its edge, and how far along it is."""
    t = (al - lo) / (hi - lo)
    b = (be / TAU * n + off) % 1 - 0.5
    f = np.clip(t, 0, 1)
    half = 0.53 * np.sin(math.pi * np.clip(f, 0, 1) ** 0.62) ** 0.75
    half = np.maximum(half, 0.45 * step(0.45, 0.0, f))
    e = 1 - np.abs(b) / np.maximum(half, 1e-3)
    e = np.minimum(e, (1 - t) * 6)
    return np.where((t > 0) & (t < 1), e, -1), f, b


def mandala():
    s = Skin()
    al, be, _ = halves((0, 0.78, 0.63), TAU / 32)
    s.color = mix('#1f0d4a', '#3a1b80', step(0, 1.5, al))
    s.rough[:] = 0.35
    speck, _ = near(spread(900, 4, 0.01), 0.03)
    s.put(step(0.011, 0.005, speck), '#ffd76a', metal=0.8)

    def line(m):
        s.put(m, '#ffd35a', h=0.026, rough=0.22, metal=0.9)

    rings = (
        (1.02, 1.42, 24, 0.0, '#4b1fa0', '#b48aff'),
        (0.72, 1.24, 16, 0.5, '#8a2fb8', '#ff9be8'),
        (0.5, 1.0, 16, 0.0, '#3d1c96', '#8f6bff'),
        (0.26, 0.76, 8, 0.5, '#6d2fc4', '#d9b8ff'),
        (0.08, 0.46, 8, 0.0, '#b03ac0', '#ffc2ef'),
    )
    for lo, hi, n, off, dark, pale in rings:
        e, f, b = petal_ring(al, be, lo, hi, n, off)
        width = np.maximum(np.sin(al), 0.05) * TAU / n * 0.5
        d = e * width
        c = mix(pale, dark, np.clip(f * 1.15, 0, 1))
        c = mix(c, '#ffffff', 0.35 * np.exp(-((b * n * 0.35) ** 2) * 9) * step(0.9, 0.2, f))
        s.put(step(0, 0.01, d), c, h=0.008 + 0.018 * np.sqrt(np.clip(e, 0, 1)), rough=0.3, metal=0.1)
        line(step(-0.002, 0.003, d) * step(0.026, 0.018, d))
        # A second, thin line inside each petal, and a bead at its heart.
        line(step(0.052, 0.056, d) * step(0.068, 0.063, d) * (n < 24))
        bead = np.hypot(b * width * 2, (f - 0.62) * (hi - lo))
        line(step(0.026, 0.018, bead) * (n < 24))
    line(step(0.13, 0.12, al))
    hub = np.hypot(al, 0)
    s.put(step(0.095, 0.085, hub), '#7a2fc0', h=0.03, metal=0.1)
    line(step(0.045, 0.036, hub))
    # The belt: two gold lines with a string of beads between them.
    line(step(0.017, 0.011, np.abs(al - 1.44)))
    q = np.hypot(((be / TAU * 40) % 1 - 0.5) * TAU / 40 * np.sin(al), al - math.pi / 2)
    s.put(step(1.455, 1.465, al), '#5a22a8', rough=0.4)
    s.put(step(0.062, 0.054, q), '#ffe08a', h=0.012 + np.sqrt(np.clip(1 - (q / 0.062) ** 2, 0, 1)) * 0.045, rough=0.2, metal=0.9)
    s.shade = 0.35
    s.face = (0, 0.7, 0.72)
    return s


def sunstone():
    s = Skin()
    axis = (0, 0.45, 0.89)
    al, be, far = halves(axis, 0)
    rough = fbm(D * 5, 5)
    up = np.zeros((H, W), F)

    def raise_(m, h):
        nonlocal up
        up = np.maximum(up, m * h)

    def band(a, b, soft=0.012):
        return step(a, a + soft, al) * step(b, b - soft, al)

    def round_(n, off=0.0):
        return ((be / TAU * n + off) % 1 - 0.5) * TAU / n * np.sin(al)

    # The face in the middle.
    x, y = al * np.cos(be), al * np.sin(be)
    # (frame() turns the picture, so the face has to look up the ball.)
    a, r, q = frame(axis)
    x, y = al * np.cos(be), al * np.sin(be)
    face = step(0.37, 0.35, al)
    raise_(face, 0.75)
    dig = np.zeros((H, W), F)
    for sx in (-1, 1):
        ex = np.hypot((x - sx * 0.145) / 0.085, (y - 0.07) / 0.06)
        dig = np.maximum(dig, step(1, 0.85, ex) * step(0.4, 0.5, ex))
        raise_(step(0.45, 0.35, ex), 0.95)
        brow = np.abs(y - 0.165 - 0.03 * np.cos((x - sx * 0.145) * 16)) + 0 * x
        raise_(step(0.022, 0.012, brow) * step(0.1, 0.09, np.abs(x - sx * 0.145)), 1.0)
    raise_(step(1, 0.8, np.hypot(x / 0.045, (y - 0.0) / 0.11)), 1.0)
    mouth = np.hypot(x / 0.13, (y + 0.17) / 0.055)
    dig = np.maximum(dig, step(1, 0.88, mouth))
    raise_(step(1, 0.85, np.hypot(x / 0.045, (y + 0.215) / 0.075)), 0.9)
    up = up * (1 - dig * (np.hypot(x / 0.045, (y + 0.215) / 0.075) > 1))
    # Rings: rays, a wheel of signs, beads, feathers.
    raise_(band(0.41, 0.46), 0.8)
    b8 = round_(8)
    ray = 1 - np.abs(b8) / np.maximum(0.17 * (1 - (al - 0.46) / 0.4), 1e-3)
    raise_(step(0, 0.08, ray) * band(0.47, 0.86), 0.9)
    up = up * (1 - step(0.32, 0.4, ray) * step(0.62, 0.54, ray) * band(0.5, 0.8))
    b16 = round_(8, 0.5)
    raise_(step(0.055, 0.047, np.hypot(b16, al - 0.56)), 0.75)
    raise_(step(0.062, 0.054, np.abs(b16)) * band(0.66, 0.84), 0.7)
    raise_(band(0.87, 0.905), 0.9)
    n = 20
    k = np.floor(be / TAU * n).astype(np.int32) % n
    u, v = round_(n) / (TAU / n * 0.5), (al - 1.02) / 0.1
    box = np.maximum(np.abs(u) / 0.82, np.abs(v) / 0.92)
    raise_(step(1.0, 0.94, box), 0.7)
    kind = (k * 7 + 3) % 5
    sign = np.where(kind == 0, step(0.5, 0.4, np.hypot(u, v * 0.8)) * step(0.16, 0.24, np.hypot(u, v * 0.8)), 0)
    sign = np.where(kind == 1, step(0.16, 0.1, np.abs(np.abs(v) - 0.35)) * (np.abs(u) < 0.55), sign)
    sign = np.where(kind == 2, step(0.2, 0.13, np.hypot(np.abs(u) - 0.33, np.abs(v) - 0.36)), sign)
    sign = np.where(kind == 3, step(0.14, 0.08, np.abs(np.maximum(np.abs(u), np.abs(v) * 0.8) - 0.42)), sign)
    sign = np.where(kind == 4, step(0.15, 0.09, np.abs(np.abs(u) * 0.9 + v * 0.8 - 0.1)) * (np.abs(v) < 0.6), sign)
    up = up * (1 - sign * step(1, 0.94, box))
    raise_(band(1.135, 1.165), 0.9)
    q = np.hypot(round_(36), al - 1.215)
    raise_(np.sqrt(np.clip(1 - (q / 0.037) ** 2, 0, 1)), 0.8)
    raise_(band(1.265, 1.295), 0.9)
    # Between the two halves, steps that run round the middle.
    n = 24
    u = (be / TAU * n) % 1
    v = np.clip((al - 1.32) / (math.pi / 2 - 1.32), 0, 1)
    v = np.where(far, 2 - v, v) / 2
    stair = np.floor(np.abs(u - 0.5) * 10) / 5
    lane = (v * 2.2 - stair * 0.75) % 1
    raise_(step(0.04, 0.1, lane) * step(0.68, 0.62, lane) * band(1.325, 2, 0.01), 0.8)
    soft = blur(up, 9)
    s.h = up * 0.06 + rough * 0.007
    deep = step(0.42, 0.0, up)
    s.color = mix('#5f2c10', '#c97f3c', np.clip(0.25 + up * 0.55 + rough * 0.5, 0, 1))
    s.color = mix(s.color, '#8f3407', deep * 0.9)
    s.rough[:] = 0.75
    pulse = np.clip(0.75 + fbm(D * 3 + 8, 2) * 0.9, 0.25, 1)
    s.glow = mix(np.zeros(3, F), '#ff7a10', deep * pulse * (0.3 + 0.7 * step(0.03, 0.4, soft)))
    s.glow = np.clip(s.glow, 0, 1)
    s.shade = 0.15
    s.face = axis
    return s


def bronze():
    s = Skin()
    n = 18
    al, be, far = halves((0.25, 0.9, 0.35), TAU / n / 2)
    a = np.clip(al, 0.05, 3)
    m = -np.log(np.tan(a / 2)) / (TAU / n)
    x = be / (TAU / n)
    row = np.floor(m + 0.5).astype(np.int32)
    i = np.floor(x).astype(np.int32) % n
    u, v = x - np.floor(x) - 0.5, m + 0.5 - row - 0.5
    up = np.zeros((H, W), F)
    # Thunder pattern: square spirals, turning alternately.
    flip = np.where((i + row) % 2 == 0, 1, -1)
    uu = u * flip
    r = np.maximum(np.abs(uu), np.abs(v))
    side = np.where(np.abs(uu) > np.abs(v), np.where(uu > 0, v / np.maximum(r, 1e-4) + 1, 5 - v / np.maximum(r, 1e-4)), np.where(v > 0, 3 - uu / np.maximum(r, 1e-4), 7 + uu / np.maximum(r, 1e-4))) / 8
    f = (r * 7.2 - side) % 1
    spiral = step(0.16, 0.26, f) * step(0.72, 0.62, f) * step(0.47, 0.445, r)
    lei = (row == 1) | (row == 3) | (row >= 5)
    up = np.where(lei, spiral * 0.6, up)
    # Rows of bosses, like on an old temple bell.
    q = np.hypot(u, v)
    boss = np.sqrt(np.clip(1 - (q / 0.4) ** 2, 0, 1))
    ring = np.exp(-(((q - 0.455) / 0.025) ** 2)) * 0.35
    up = np.where((row == 2) | (row == 4), np.maximum(boss * 1.25, ring), up)
    # The belt: rolling clouds.
    w = np.abs(np.hypot(u, (v + 0.02) * 0.95) * 5 - 0.6 - np.arctan2(v, uu) / TAU)
    w = np.abs(w - np.round(w))
    up = np.where(row == 0, step(0.26, 0.16, w) * 0.7 * step(0.5, 0.46, q), up)
    for edge in (0.5, 1.5, 2.5, 3.5, 4.5):
        up = np.maximum(up, step(0.07, 0.045, np.abs(m - edge)) * 0.8)
    cap = step(0.27, 0.25, al)
    up = up * (1 - cap) + cap * np.maximum(np.sqrt(np.clip(1 - (al / 0.17) ** 2, 0, 1)) * 1.3, step(0.02, 0.012, np.abs(al - 0.225)) * 0.8)
    old = fbm(D * 3.2, 5)
    pits = fbm(D * 16, 3)
    green = np.clip(step(0.5, 0.05, up) * (0.75 + old * 1.2) + step(0.18, 0.55, old) * 0.75, 0, 1)
    metal = mix('#5b3a1b', '#c08a47', np.clip(0.35 + up * 0.55 + old * 0.35, 0, 1))
    metal = mix(metal, '#f0c57c', step(0.55, 1.1, up) * 0.75)
    patina = mix('#1c5f55', '#62bfa6', np.clip(0.5 + pits * 0.9 + old * 0.3, 0, 1))
    s.color = mix(metal, patina, green * 0.92)
    s.h = up * 0.05 + pits * 0.004 * (0.4 + green)
    s.metal = (0.92 * (1 - green)).astype(F)
    s.rough = np.clip(0.27 + green * 0.55 + pits * 0.08, 0, 1).astype(F)
    s.shade = 0.6
    s.face = (0.2, 0.55, 0.85)
    return s


def sky():
    """The sky the dragon flies in (the dragon is a model of its own, dragon.py)."""
    s = Skin()
    n = fbm(D * 1.3 + 21, 3)
    s.color = mix('#0b3a9c', '#3fa9ff', np.clip(0.45 + n * 0.75 - D[..., 1] * 0.2, 0, 1))
    s.rough[:] = 0.3
    d, who = near(spread(260, 3, 0.05), 0.03)
    s.color = mix(s.color, '#fff2b0', step(0.012, 0.004, d) * (who % 2 == 0))
    # Rolled clouds as on old silk: heaps of scrolls with a gold edge.
    rng = np.random.default_rng(8)
    for p in spread(15, 1, 0.1):
        _, a, b = frame(p)
        size = rng.uniform(0.8, 1.15)
        flip = 1 if rng.random() < 0.5 else -1
        puffs = [(-0.27, -0.03, 0.1), (0.29, -0.04, 0.09), (-0.14, 0.05, 0.135), (0.16, 0.03, 0.125), (0.02, 0.1, 0.16)]
        ys, xs = patch(p, 0.55)
        ix = np.ix_(ys, xs)
        d = D[ys][:, xs]
        px, py = d @ a * flip / size, d @ b / size
        front = d @ p > 0.75
        for cx, cy, r in puffs:
            q = np.hypot(px - cx, py - cy)
            t = np.arctan2(py - cy, px - cx) / TAU
            m = step(r, r - 0.008, q) * front * step(-0.11, -0.1, py)
            roll = np.abs((q / r * 2.4 - t + 0.25) % 1 - 0.5) * 2
            c = mix('#bcdcff', '#ffffff', np.clip((py - cy) / r * 0.6 + 0.6, 0, 1))
            c = mix(c, '#5f9fe8', step(0.2, 0.05, roll) * step(1, 0.85, q / r) * 0.8)
            c = mix(c, '#ffcf5a', step(r - 0.017, r - 0.011, q))
            s.color[ix] = mix(s.color[ix], c, m)
            s.h[ix] += (0.012 + 0.02 * np.sqrt(np.clip(1 - (q / r) ** 2, 0, 1)) - s.h[ix]) * m
            s.rough[ix] += (0.5 - s.rough[ix]) * m
    s.glow = np.clip(s.color - 0.25, 0, 1) * 0.55
    s.shade = 0.25
    return s


SKINS = {f.__name__: f for f in (coconut, starfish, reef, jellyfish, pearl, leviathan, jade, mosaic, mandala, sunstone, bronze, sky)}


# ---------- saving ----------
def save(name, a, quality):
    a = np.clip(a, 0, 1)
    if a.ndim == 2:
        a = np.repeat(a[..., None], 3, -1)
    h, w, n = a.shape
    img = bpy.data.images.new(name, w, h, alpha=n == 4)
    px = np.ones((h, w, 4), F)
    px[..., :n] = a[::-1]
    img.pixels.foreach_set(px.ravel())
    img.file_format = 'WEBP'
    img.save(filepath=os.path.join(OUT, name + '.webp'), quality=quality)
    bpy.data.images.remove(img)


def small(a, k):
    h, w = a.shape[:2]
    return a.reshape(h // k, k, w // k, k, *a.shape[2:]).mean((1, 3))


def dimples():
    img = bpy.data.images.load(os.path.join(ROOT, 'client', 'src', 'assets', 'ball-dimples.webp'))
    w, h = img.size
    px = np.empty(w * h * 4, F)
    img.pixels.foreach_get(px)
    g = px.reshape(h, w, 4)[::-1, :, 0]
    return zoom(g, W // w)


def bake(name):
    s = SKINS[name]()
    if s.dimples:
        s.h = s.h + dimples() * 0.05 * s.dimples
    s.h = s.h.astype(F)
    if s.shade:
        s.color = s.color * (1 - s.shade * np.clip((blur(s.h, 14) - s.h) * 28, -0.25, 0.8))[..., None]
    east = (np.roll(s.h, -1, 1) - np.roll(s.h, 1, 1)) / (2 * TAU / W * SIN)
    north = -np.gradient(s.h, math.pi / H, axis=0)
    fade = step(0, 0.06, np.sin(the))
    ex, no = -east * fade, -north * fade
    c = small(s.color, 2)
    save(name + '.color', c, 88)
    save(name + '.relief', np.concatenate([small(ex, 2), small(no, 2)], 0) / 3 + 0.5, 90)
    lo, hi = -0.06, 0.14
    save(name + '.surf', np.stack([small((s.h - lo) / (hi - lo), 4), small(s.rough, 4), small(s.metal, 4)], -1), 92)
    if s.glow is not None:
        save(name + '.glow', small(s.glow.astype(F), 4), 88)
    # (Pictures of the Leviathan and the Sky Dragon are taken in the game, with the eye and the dragon.)
    if name not in ('leviathan', 'sky'):
        thumb(name, s, c, small(ex, 2), small(no, 2))


def thumb(name, s, c, ex, no):
    n = 384
    q = (np.arange(n) + 0.5) / n * 2 - 1
    x, y = np.meshgrid(q * 1.04, -q * 1.04)
    r2 = x * x + y * y
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    f, _, _ = frame(s.face)
    right = unit(np.cross([0, 1, 0], f))
    up = np.cross(f, right)
    P = x[..., None] * right + y[..., None] * up + z[..., None] * f
    P /= np.linalg.norm(P, axis=-1, keepdims=True)
    t = np.arccos(np.clip(P[..., 1], -1, 1))
    p = np.arctan2(P[..., 2], -P[..., 0]) % TAU
    iy = np.clip((t / math.pi * H / 2).astype(int), 0, H // 2 - 1)
    ix = (p / TAU * W / 2).astype(int) % (W // 2)
    T = np.stack([np.sin(p), 0 * p, np.cos(p)], -1)
    B = np.cross(P, T)
    B *= np.sign(B[..., 1:2])
    nn = P + ex[iy, ix][..., None] * T + no[iy, ix][..., None] * B
    nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    L = unit(-0.45 * right + 0.75 * up + 0.65 * f)
    half = unit(L + f)
    lam = np.clip(nn @ L, 0, 1)
    rough = small(s.rough, 2)[iy, ix]
    met = small(s.metal, 2)[iy, ix]
    spec = np.clip(nn @ half, 0, 1) ** (6 + 90 * (1 - rough) ** 2) * (1 - rough) * 0.9
    col = c[iy, ix]
    out = col * (0.42 + 0.78 * lam)[..., None]
    out += spec[..., None] * (1 - met[..., None] + met[..., None] * (0.4 + col))
    if s.glow is not None:
        out += small(s.glow.astype(F), 2)[iy, ix] * 0.75
    out = out * (1 - 0.3 * (1 - z[..., None]) ** 2)
    a = step(1.0, 0.985, np.sqrt(r2))
    rgba = np.concatenate([np.clip(out, 0, 1), a[..., None]], -1).astype(F)
    save(name + '.thumb', small(rgba, 2), 88)


if __name__ == '__main__':
    names = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    os.makedirs(OUT, exist_ok=True)
    for name in names or SKINS:
        bake(name)
        print('baked', name)

"""
Bakes the ball skins of the shop and of the first six Cases, the way case_skins.py does it for the
Lagoon and Temple Cases (its tools are used here):

    blender --background --python scripts/art/ball_skins.py -- [name ...]

A skin's name is its item's: ball.melon is melon().
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import case_skins as cs  # noqa: E402
from case_skins import D, F, H, TAU, W, Skin, fbm, frame, hexc, mix, near, noise, patch, polar, scales, spread, step, unit, wrap  # noqa: E402

Y = D[..., 1]
rng = np.random.default_rng


# ---------- tools ----------
def gauss(x, w):
    return np.exp(-((x / w) ** 2))


def dome(q):
    """Half a ball seen from above: 1 in the middle, 0 at q = 1."""
    return np.sqrt(np.clip(1 - q * q, 0, 1))


def cells(points):
    """Distance to the closest and the second closest point, and which one is closest."""
    P = np.asarray(points, F)
    f1, f2 = np.empty((H, W), F), np.empty((H, W), F)
    who = np.empty((H, W), np.int32)
    for y in range(0, H, 64):
        c = D[y : y + 64].reshape(-1, 3) @ P.T
        i = np.argmax(c, 1)
        k = np.arange(len(i))
        a = c[k, i]
        c[k, i] = -2
        b = c.max(1)
        n = min(64, H - y)
        f1[y : y + 64] = np.arccos(np.clip(a, -1, 1)).reshape(n, W)
        f2[y : y + 64] = np.arccos(np.clip(b, -1, 1)).reshape(n, W)
        who[y : y + 64] = i.reshape(n, W)
    return f1, f2, who


def facets(points):
    """A cut stone: how far out its flat faces are, how close to an edge, and which face."""
    P = np.asarray(points, F)
    out, edge = np.empty((H, W), F), np.empty((H, W), F)
    who = np.empty((H, W), np.int32)
    for y in range(0, H, 64):
        c = D[y : y + 64].reshape(-1, 3) @ P.T
        i = np.argmax(c, 1)
        k = np.arange(len(i))
        a = c[k, i]
        c[k, i] = -2
        n = min(64, H - y)
        out[y : y + 64] = (1 / a - 1).reshape(n, W)
        edge[y : y + 64] = (a - c.max(1)).reshape(n, W)
        who[y : y + 64] = i.reshape(n, W)
    return out, edge, who


def stamp(p, reach, turn=0.0):
    """A patch of the ball round a direction, with flat coordinates on it."""
    ys, xs = patch(np.asarray(p, F), reach)
    d = D[ys][:, xs]
    a, r, q = frame(p)
    al = np.arccos(np.clip(d @ a, -1, 1))
    be = np.arctan2(d @ q, d @ r) - turn
    return np.ix_(ys, xs), al * np.cos(be), al * np.sin(be)


def lay(s, ix, m, color=None, lift=None, rough=None, metal=None, glow=None, h=None):
    """Put something on a patch. lift: this much above what is there; h: at this height."""
    m = np.clip(m, 0, 1).astype(F)
    if color is not None:
        s.color[ix] = mix(s.color[ix], color, m)
    if lift is not None:
        s.h[ix] += (lift * m).astype(F)
    for k, v in (('h', h), ('rough', rough), ('metal', metal)):
        if v is not None:
            a = getattr(s, k)
            a[ix] = a[ix] + (v - a[ix]) * m
    if glow is not None:
        s.glow[ix] = mix(s.glow[ix], glow, m)


def seg(u, v, ax, ay, bx, by):
    """Distance to a line from a to b, and how far along it."""
    dx, dy = bx - ax, by - ay
    k = np.clip(((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
    return np.hypot(u - ax - k * dx, v - ay - k * dy), k


def box(u, v, w, h, r=0.0):
    x, y = np.abs(u) - w + r, np.abs(v) - h + r
    return np.hypot(np.maximum(x, 0), np.maximum(y, 0)) + np.minimum(np.maximum(x, y), 0) - r


def star(u, v, r, points=5, inner=0.45):
    """Inside a star: 1 on its ridges' middle, 0 at its edge."""
    a = np.arctan2(u, v)
    k = np.abs(wrap(a * points) / points)
    half = math.pi / points
    rr = np.hypot(u, v)
    x, y = rr * np.cos(k), rr * np.sin(k)
    ix, iy = r * inner * math.cos(half), r * inner * math.sin(half)
    nx, ny = iy, r - ix
    n = math.hypot(nx, ny)
    return (r * nx - x * nx - y * ny) / n


def cracks(points, wide, warp=0.06, scale=3.0):
    f1, f2, who = cells(points)
    n = noise(D * scale * 2) * warp
    return (f2 - f1) + n * 0.4, who


def dark(s, on=0.0):
    s.glow = np.full((H, W, 3), on, F)


def steel(s, base, tone=0.12):
    s.color[:] = hexc(base)
    s.metal[:] = 1
    s.rough[:] = 0.3
    n = fbm(D * 3, 4)
    s.color *= (1 + n * tone)[..., None]
    s.rough += np.clip(fbm(D * 9 + 3, 3), -0.5, 0.5) * 0.18


def scratches(s, n, seed, strength=0.5):
    r = rng(seed)
    for p in spread(n, seed, 0.3):
        L = r.uniform(0.05, 0.22)
        ix, u, v = stamp(p, L + 0.02, r.uniform(0, TAU))
        d, k = seg(u, v + u * u * r.uniform(-1, 1), -L, 0, L, 0)
        lay(s, ix, gauss(d, 0.0035) * np.sin(k * math.pi) * strength, '#ffffff', lift=-0.002, rough=0.5)


def gear(s, p, r, teeth, color, top, turn=0.0, spokes=5, rough=0.32):
    """A flat gear lying on the ball."""
    ix, u, v = stamp(p, r * 1.25, turn)
    rr, a = np.hypot(u, v), np.arctan2(v, u)
    t = np.clip(np.sin(a * teeth) * 2.2, -1, 1) * 0.5 + 0.5
    e = r * (0.86 + 0.14 * t) - rr
    lay(s, ix, step(-0.03, 0.0, e) * 0.5, s.color[ix] * 0.35)
    m = step(-0.002, 0.004, e)
    shade = 1 + 0.12 * np.sin(rr * 420)
    lay(s, ix, m, hexc(color) * shade[..., None], h=top, rough=rough, metal=1)
    lay(s, ix, gauss(rr - r * 0.76, r * 0.03), hexc(color) * 0.55, lift=-0.006)
    if spokes:
        gap = np.abs(wrap(a * spokes)) / spokes * rr
        hole = step(0, 0.006, np.minimum(np.minimum(r * 0.66 - rr, rr - r * 0.34), gap - r * 0.09))
        lay(s, ix, hole, hexc(color) * 0.16, h=top - 0.05, rough=0.7)
    hub = rr / (r * 0.2)
    lay(s, ix, step(1, 0.9, hub), hexc(color) * 1.15, h=top + 0.018, rough=0.25)
    lay(s, ix, step(0.4, 0.3, hub), hexc(color) * 0.3, h=top)
    return ix, u, v


def rivet(s, p, r, color=None, lift=0.02):
    ix, u, v = stamp(p, r * 2)
    q = np.hypot(u, v) / r
    lay(s, ix, step(1.7, 1.0, q) * 0.5, s.color[ix] * 0.45)
    lay(s, ix, step(1, 0.92, q), color if color is not None else s.color[ix] * 1.12)
    s.h[ix] += (dome(q) * lift).astype(F)


def flower(s, p, r, colors, turn=0.0, top=0.05, petals=5, notch=0.12):
    """A blossom with cupped petals and golden stamens."""
    ix, u, v = stamp(p, r * 1.25, turn)
    rr, a = np.hypot(u, v) / r, np.arctan2(v, u)
    k = np.abs(wrap(a * petals)) / petals
    lim = np.cos(np.clip(k * petals / 2 * 0.92, 0, math.pi / 2)) ** 0.42 - notch * np.exp(-((k / 0.1) ** 2))
    e = lim - rr
    lay(s, ix, step(-0.16, 0.0, e) * 0.35, s.color[ix] * 0.45)
    m = step(-0.01, 0.03, e)
    vein = 0.5 + 0.5 * np.sin(k * 90 / (rr + 0.4))
    col = mix(colors[0], colors[1], np.clip(rr * 1.15 - 0.1, 0, 1)) * (0.95 + 0.05 * vein)[..., None]
    fold = step(0.0, 0.16, (math.pi / petals - k) * rr)
    lay(s, ix, m, col * (0.72 + 0.28 * fold)[..., None], rough=0.62, metal=0)
    bend = top * (0.45 + 0.55 * np.clip(rr, 0, 1)) * (0.55 + 0.45 * fold)
    s.h[ix] += ((bend - s.h[ix] * 0.0) * m).astype(F)
    for i in range(petals * 2):
        t = i * math.pi / petals + 0.3
        L = 0.36 if i % 2 else 0.27
        d, _ = seg(u / r, v / r, 0, 0, L * math.cos(t), L * math.sin(t))
        lay(s, ix, step(0.028, 0.012, d), colors[2], lift=0.006)
        d = np.hypot(u / r - L * math.cos(t), v / r - L * math.sin(t)) / 0.06
        lay(s, ix, step(1, 0.7, d), '#ffd34d', lift=0.016)
    lay(s, ix, step(0.13, 0.08, rr), '#ffe58a', lift=0.012)
    return ix, m


# ---------- the shop ----------
def beach():
    s = Skin()
    al, be = polar((0.1, 0.97, 0.2))
    n = 6
    k = np.floor((be / TAU % 1) * n).astype(int) % n
    pal = np.stack([hexc(c) for c in ('#f0302e', '#fbfaf4', '#ffc421', '#fbfaf4', '#1f86e0', '#fbfaf4')])
    s.color = pal[k].copy()
    s.rough[:] = 0.24
    seam = np.abs(wrap(be * n) / n) * np.sin(al)
    # Creases gather towards the caps, and each panel is blown up a little.
    cap = np.minimum(al, math.pi - al)
    fan = np.sin(be * 54 + noise(D * 3) * 2) * step(0.75, 0.2, cap)
    s.h = 0.022 * np.abs(np.sin(be * n / 2)) ** 0.5 + fan * 0.006
    s.color *= (1 + fan * 0.03)[..., None]
    s.color = mix(s.color, s.color * 0.72, gauss(seam, 0.02) * 0.8)
    s.h += 0.016 * gauss(seam, 0.012) - 0.01 * gauss(np.abs(seam) - 0.026, 0.008)
    for m, c in ((al, '#fbfaf4'), (math.pi - al, '#f0302e')):
        s.color = mix(s.color, s.color * 0.6, step(0.29, 0.25, m) * 0.7)
        s.put(step(0.25, 0.242, m), c, h=0.034, rough=0.2)
        s.h += 0.01 * gauss(m - 0.215, 0.01)
    s.put(step(0.082, 0.076, al), '#f3efe2', h=0.055)
    s.put(step(0.05, 0.046, al), '#d9d2bf', h=0.03)
    s.put(step(0.036, 0.032, al), '#fffdf5', h=0.075)
    s.face = (0.1, 0.5, 1)
    return s


def dotty():
    s = Skin()
    grain = noise(D * 42) * 0.6 + noise(D * 90) * 0.4
    s.color = mix('#5a2fd6', '#8a5cff', np.clip(0.5 + fbm(D * 3) * 0.5 + grain * 0.18, 0, 1))
    s.h = grain * 0.004
    s.rough[:] = 0.42
    pts = spread(44, 1)
    d, who = near(pts, 0.3)
    big = np.where(who % 3 == 0, 0.185, np.where(who % 3 == 1, 0.135, 0.095))
    q = d / big
    s.color = mix(s.color, '#2a1180', step(1.35, 1.0, q) * 0.6)
    s.h -= 0.01 * gauss(q - 1.12, 0.12)
    ring = np.stack([hexc(c) for c in ('#fffdf6', '#fff3c9', '#ffe3f1')])[who % 3]
    s.put(step(1, 0.96, q), ring, rough=0.16)
    s.h += dome(q) * 0.05 * step(1, 0.96, q)
    return s


def melon():
    s = Skin()
    axis = (-0.35, 0.92, -0.05)
    al, be = polar(axis)
    n = 9
    wob = noise(np.stack([np.cos(be) * 2, np.sin(be) * 2, al * 5], -1)) * 0.34 + noise(D * 16) * 0.18
    t = np.abs(wrap((be + wob * 0.55) * n)) / math.pi
    pale = step(0.44, 0.62, t + noise(D * 9) * 0.12)
    deep = mix('#0f4a1c', '#1f6f2a', np.clip(fbm(D * 12, 3) + 0.5, 0, 1))
    light = mix('#7fc257', '#c4e88e', np.clip(fbm(D * 20 + 5, 3) + 0.5, 0, 1))
    s.color = mix(deep, light, pale)
    s.h = -0.01 * np.cos(be * n) * 0.5 + noise(D * 26) * 0.0016
    s.rough[:] = 0.3
    # The dry stalk, in its dimple.
    s.h -= 0.05 * gauss(al, 0.17)
    s.color = mix(s.color, '#b9c98a', gauss(al, 0.13) * 0.8)
    s.put(step(0.07, 0.055, al + noise(D * 20) * 0.01), mix('#7a5a34', '#b08b58', 0.5 + 0.5 * np.sin(be * 9)), h=0.07, rough=0.9)
    # A slice cut off one side: rind, then ripe flesh with pips.
    cut = (0.3, 0.42, 0.86)
    c, a2 = polar(cut)
    edge = 0.8
    r = c / edge
    flesh = mix('#ff5a5f', '#e01f35', np.clip(1 - r * 1.05 + fbm(D * 7, 3) * 0.6, 0, 1))
    flesh = mix(flesh, '#ffb0a6', step(0.25, 0.55, noise(D * 30)) * 0.35)
    inside = step(edge + 0.004, edge - 0.004, c)
    face = np.maximum(math.cos(edge) / np.maximum(np.cos(c), 0.3) - 1, -0.058)
    s.put(inside, mix('#eaf6c4', flesh, step(0.94, 0.84, r)), h=face, rough=0.34)
    s.color = mix(s.color, '#8fd062', inside * step(0.965, 0.985, r))
    s.h += inside * noise(D * 24) * 0.004 * step(0.9, 0.8, r)
    a, x, y = frame(cut)
    for ring, count, off in ((0.27, 5, 0.3), (0.5, 10, 0.0), (0.66, 13, 0.2)):
        for i in range(count):
            t = off + i * TAU / count
            p = unit(a * math.cos(ring) + (x * math.cos(t) + y * math.sin(t)) * math.sin(ring))
            ix, u, v = stamp(p, 0.08)
            # Pips point at the middle of the slice.
            m = D[ix] @ unit(np.cross(np.cross(p, a), p))
            w = D[ix] @ unit(np.cross(p, a))
            q = np.hypot(w / (0.02 - m * 0.16), m / 0.036)
            lay(s, ix, step(1.5, 1, q) * 0.5, '#9c1226', lift=-0.006)
            lay(s, ix, step(1, 0.85, q), mix('#160d0a', '#4a2c1c', step(0.5, 1, q)), rough=0.14)
            s.h[ix] += (dome(np.clip(q, 0, 1)) * 0.016).astype(F)
    s.face = (0.12, 0.5, 1)
    return s


def eight():
    s = Skin()
    s.color = mix('#08090c', '#1b1d25', np.clip(fbm(D * 2.2, 4) + 0.4, 0, 1))
    s.color = mix(s.color, '#3a4056', step(0.82, 1, 1 - np.abs(noise(D * 2.6 + 9)) * 5) * 0.25)
    s.rough[:] = 0.07
    for p in ((0.1, 0.32, 1), (-0.1, -0.32, -1)):
        ix, u, v = stamp(unit(p), 0.75)
        a, r, q = frame(unit(p))
        # (The figure stands up straight.)
        v2 = u * np.dot(r, [0, 1, 0]) + v * np.dot(q, [0, 1, 0])
        u2 = u * np.dot(q, [0, 1, 0]) - v * np.dot(r, [0, 1, 0])
        k = math.hypot(np.dot(r, [0, 1, 0]), np.dot(q, [0, 1, 0]))
        u, v = u2 / k, v2 / k
        rr = np.hypot(u, v)
        lay(s, ix, gauss(rr - 0.56, 0.012), '#c9a24a', lift=-0.006, rough=0.22, metal=1)
        ivory = mix('#fffaf0', '#efe3c8', np.clip(noise(D[ix] * 9) * 0.5 + step(0.3, 0.5, rr) * 0.5, 0, 1))
        lay(s, ix, step(0.5, 0.492, rr), ivory, rough=0.12)
        lay(s, ix, gauss(rr - 0.498, 0.006), '#000000', lift=-0.008)
        up, dn = np.hypot(u, v - 0.125), np.hypot(u, v + 0.125)
        fig = np.maximum(0.052 - np.abs(up - 0.108), 0.058 - np.abs(dn - 0.135))
        lay(s, ix, step(-0.002, 0.003, fig), '#0b0b0e', lift=-0.012, rough=0.1)
    s.shade = 0.2
    s.face = (0.1, 0.32, 1)
    return s


def half():
    s = Skin()
    lobes = Y + 0.16 * np.sin(np.arctan2(D[..., 2], D[..., 0]) * 5)
    pit = near(spread(520, 2, 0.01), 0.09)[0]
    orange = mix('#ff6a00', '#ffb03a', np.clip(0.5 + fbm(D * 3, 3) - gauss(pit, 0.03) * 0.5, 0, 1))
    top = step(-0.004, 0.004, lobes)
    ang = np.arctan2(D[..., 2], D[..., 0])
    wave = np.sin(Y * 38 + np.sin(ang * 8) * 0.9)
    blue = mix('#0a6fd0', '#37c4ff', np.clip(0.5 + wave * 0.35 + fbm(D * 4 + 7, 3) * 0.4, 0, 1))
    s.color = mix(blue, orange, top)
    s.h = np.where(top > 0.5, -0.012 * gauss(pit, 0.026) + noise(D * 30) * 0.002, wave * 0.009)
    s.rough = np.where(top > 0.5, 0.36, 0.1).astype(F)
    band = np.abs(lobes)
    s.color = mix(s.color, s.color * 0.4, step(0.11, 0.06, band) * 0.7)
    s.put(step(0.066, 0.058, band), '#e9eef4', h=0.03, rough=0.16, metal=1)
    s.h += 0.012 * step(0.066, 0.02, band)
    s.color = mix(s.color, '#7d8794', gauss(band - 0.03, 0.005) * 0.8)
    s.face = (0.1, 0.28, 1)
    return s


def starfield(n, seed, size=0.013):
    pts = spread(n, seed, 0.12)
    d, who = near(pts, size * 5)
    m = 0.35 + 0.65 * rng(seed).random(n).astype(F)[who] ** 2
    tint = np.stack([hexc(c) for c in ('#ffffff', '#ffe0b8', '#bcd8ff', '#ffc6ec')])[who % 4]
    core = gauss(d, size * m) + 0.2 * gauss(d, size * m * 2.6)
    return core, tint


def galaxy():
    s = Skin()
    axis = (0.25, 0.4, 0.88)
    al, be = polar(axis)
    w = fbm(D * 2.4, 5)
    s.color = mix('#0b0626', '#2c1766', np.clip(0.4 + w, 0, 1))
    dark(s)
    # Two arms wind out from a bright heart.
    t = np.cos(2 * (be + np.log(al + 0.09) * 2.3) + w * 1.6)
    arm = step(-0.35, 1.0, t + fbm(D * 9, 4) * 0.7) * np.exp(-(((al - 0.55) / 0.62) ** 2)) * step(0.02, 0.25, al)
    dust = step(0.12, 0.45, fbm(D * 7 + 11, 4)) * step(1.5, 0.3, al)
    gas = mix(mix('#5a3cff', '#3fd2ff', np.clip(0.5 + noise(D * 4) * 0.9, 0, 1)), '#ff6ad5', np.clip(0.5 + noise(D * 3 + 5) * 1.3, 0, 1) * 0.8)
    s.color = mix(s.color, gas, arm * 0.9)
    s.color = mix(s.color, '#120a26', dust * arm * 0.7)
    heart = gauss(al, 0.2)
    s.color = mix(s.color, '#fff0cf', np.clip(heart * 1.2, 0, 1))
    far = step(0.1, 0.7, fbm(-D * 2.2 + 3, 5)) * step(1.3, 2.1, al)
    s.color = mix(s.color, mix('#ff4fa0', '#7a5cff', np.clip(0.5 + noise(D * 3) * 1.2, 0, 1)), far * 0.75)
    c, tint = starfield(1500, 4, 0.0075)
    c2, tint2 = starfield(60, 8, 0.02)
    s.glow = s.color * (arm * 1.0 + heart * 1.3 + far * 0.6)[..., None]
    for k, q in ((c, tint), (c2, tint2)):
        s.color = np.clip(s.color + q * k[..., None], 0, 1)
        s.glow = np.clip(s.glow + q * k[..., None], 0, 1.0)
    s.rough[:] = 0.06
    s.face = axis
    return s


def rainbow():
    s = Skin()
    al, be = polar((0.5, 0.8, 0.3))
    pal = np.stack([hexc(c) for c in ('#ff2b3d', '#ff8a1f', '#ffd81f', '#35d04b', '#1fb6ff', '#5a55f5', '#c045f0')])
    x = (be / TAU * 7 + al * 2.6) % 7
    k = np.floor(x).astype(int) % 7
    f = x % 1
    puff = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1))
    s.color = pal[k] * (0.72 + 0.32 * puff)[..., None]
    s.color = mix(s.color, '#ffffff', gauss(f - 0.36, 0.07) * 0.22)
    stitch = np.sin(al * 90) * step(0.86, 0.93, np.abs(2 * f - 1))
    s.h = puff * 0.06 - 0.02 + stitch * 0.004
    s.rough[:] = 0.2
    pole = np.minimum(al, math.pi - al)
    s.put(step(0.13, 0.12, pole), '#fff7e6', h=0.03)
    s.h += dome(pole / 0.13) * 0.035
    s.face = (0.35, 0.45, 1)
    return s


def swirl():
    s = Skin()
    al, be = polar((0.2, 0.55, 0.85))
    t = np.sin(6 * (be + al * 1.05) + noise(D * 2) * 0.35)
    red = step(-0.06, 0.06, t)
    s.color = mix(mix('#fffaf5', '#ffe5e2', np.clip(fbm(D * 5, 3) + 0.3, 0, 1)), mix('#c80f22', '#f5243a', np.clip(0.5 + fbm(D * 5, 3), 0, 1)), red)
    thin = np.sin(6 * (be + al * 1.05) + 2.1)
    s.color = mix(s.color, '#ff8f98', gauss(thin - 1, 0.012) * (1 - red) * 0.9)
    s.h = 0.022 * np.abs(t) ** 0.6 - 0.01 + noise(D * 5) * 0.004
    s.rough[:] = 0.08
    # A few air bubbles boiled into the sugar.
    d, w = near(spread(90, 6, 0.2), 0.03)
    s.h -= 0.006 * gauss(d, 0.009) * (w % 2 == 0)
    s.face = (0.2, 0.55, 0.85)
    s.shade = 0.7
    return s


def gold():
    s = Skin()
    steel(s, '#ffc23a', 0.08)
    d, _ = near(spread(620, 3, 0.02), 0.1)
    s.h = -0.012 * gauss(d, 0.055)
    s.rough = 0.2 + 0.06 * noise(D * 12)
    s.color = mix(s.color, '#ffe28a', gauss(d - 0.055, 0.02) * 0.4)
    for p in ((0.1, 0.36, 1), (-0.1, -0.36, -1)):
        p = unit(p)
        ix, u, v = stamp(p, 0.8)
        a, r, q = frame(p)
        ry, qy = np.dot(r, [0, 1, 0]), np.dot(q, [0, 1, 0])
        k = math.hypot(ry, qy)
        u, v = (u * qy - v * ry) / k, (u * ry + v * qy) / k
        rr = np.hypot(u, v)
        lay(s, ix, step(0.62, 0.61, rr), '#eaa51f', h=-0.02, rough=0.34)
        lay(s, ix, step(0.035, 0.028, np.abs(rr - 0.63)), '#ffd465', h=0.03, rough=0.14)
        beads = np.hypot(rr - 0.555, (np.arctan2(v, u) * 28 / math.pi % 1 - 0.5) * math.pi / 28 * 0.555) / 0.02
        lay(s, ix, step(1, 0.8, beads), '#ffe08a')
        s.h[ix] += dome(np.clip(beads, 0, 1)) * 0.02
        e = star(u, v, 0.45)
        ang = np.abs(wrap(np.arctan2(u, v) * 5) / 5)
        m = step(-0.002, 0.004, e)
        lay(s, ix, m, mix('#ffd052', '#fff0a8', np.clip(e * 6, 0, 1)), h=0.0, rough=0.1)
        s.h[ix] += (np.clip(e * 0.62, 0, 0.09) * m).astype(F)
        s.color[ix] = mix(s.color[ix], '#c67d10', gauss(e, 0.014) * 0.7)
        s.color[ix] *= (1 - 0.05 * m * step(0.3, 0, ang))[..., None]
    s.face = (0.1, 0.36, 1)
    return s


def snowflake(u, v, r):
    """How much of a snow crystal is at a spot."""
    a = np.arctan2(v, u)
    k = np.abs(wrap(a * 6) / 6)
    rr = np.hypot(u, v) / r
    x, y = rr * np.cos(k), rr * np.sin(k)
    m = step(0.045, 0.025, y) * step(1.0, 0.97, x)
    for at, L in ((0.36, 0.26), (0.58, 0.3), (0.78, 0.17)):
        d, _ = seg(x, y, at, 0, at + L * 0.5, L * 0.866)
        m = np.maximum(m, step(0.036, 0.018, d))
    return np.maximum(m, step(0.03, 0.01, np.abs(x - 0.2)))


def ferns(seed, scale=1.0):
    """Window frost: feathery crystals growing from many seeds."""
    f1, f2, who = cells(spread(60, seed, 0.25))
    r = rng(seed)
    turn = r.uniform(0, TAU, 60)
    out = np.zeros((H, W), F)
    for i, p in enumerate(spread(60, seed, 0.25)):
        ix, u, v = stamp(p, 0.42)
        a = np.arctan2(v, u) - turn[i]
        rr = np.hypot(u, v)
        k = np.abs(wrap(a * 6) / 6)
        x, y = rr * np.cos(k), rr * np.sin(k)
        rib = gauss(y, 0.007) + 0.8 * step(0.55, 1, np.sin((x - y * 0.6) * 150 * scale)) * step(0.6 * x, 0.1 * x, y)
        out[ix] = np.where(who[ix] == i, rib, out[ix])
    return np.clip(out, 0, 1), f2 - f1


def frost():
    s = Skin()
    deep = fbm(D * 2, 5)
    s.color = mix('#3f9fd8', '#a9e2fb', np.clip(0.45 + deep * 0.9, 0, 1))
    s.rough[:] = 0.08
    f, gap = ferns(3)
    s.color = mix(s.color, '#f4fcff', f * 0.85)
    s.h = f * 0.012
    s.rough += f * 0.45
    s.color = mix(s.color, '#1f78b8', gauss(gap, 0.012) * 0.5)
    for i, p in enumerate(spread(8, 5, 0.1)):
        ix, u, v = stamp(p, 0.42, i * 1.1)
        rr = np.hypot(u, v)
        lay(s, ix, step(0.4, 0.26, rr), mix('#4db2e6', '#8fd8fa', step(0, 0.35, rr)), h=0.0, rough=0.06)
        m = snowflake(u, v, 0.3)
        lay(s, ix, m, '#ffffff', h=0.03, rough=0.35)
    s.face = (0.2, 0.45, 1)
    return s


# ---------- the Meadow Case ----------
def turf(s, a='#2c6b1d', b='#7fc53a', seed=0):
    """Short grass and moss, seen from above."""
    n = 0
    for k, f in enumerate((30, 64)):
        q = D * f + seed + k * 9
        n = n + (1 - np.abs(noise(q + noise(D * 7)[..., None] * 1.5)) * 2) * (0.6, 0.4)[k]
    tuft = fbm(D * 6 + seed, 3)
    s.color = mix(a, b, np.clip(0.42 + n * 0.45 + tuft * 0.5, 0, 1))
    s.h = n * 0.014 + tuft * 0.02
    s.rough[:] = 0.9


def clover():
    s = Skin()
    turf(s, '#1d5418', '#4f9c2c')
    r = rng(3)
    order = spread(58, 4, 0.12)
    for i, p in enumerate(order):
        big = r.uniform(0.17, 0.27)
        n = 4 if i % 5 == 0 else 3
        ix, u, v = stamp(p, big * 1.2, r.uniform(0, TAU))
        rr, a = np.hypot(u, v) / big, np.arctan2(v, u)
        k = wrap(a * n) / n * n / math.pi  # -1..1 across a leaf
        lim = 0.98 * (1 - np.abs(k) ** 3.2) ** 0.6 - 0.2 * np.exp(-((k / 0.17) ** 2))
        e = lim - rr
        lay(s, ix, step(-0.14, 0.02, e) * 0.65, '#0c3410')
        m = step(-0.012, 0.02, e)
        base = '#2f9a34' if n == 3 else '#58c43c'
        tip = '#7fd15a' if n == 3 else '#c6f07a'
        col = mix(base, tip, np.clip(rr * 0.8 + noise(D[ix] * 20) * 0.2, 0, 1))
        band = gauss(rr - 0.58 + 0.22 * np.abs(k), 0.07)
        col = mix(col, '#dff5c2', band * 0.75)
        col = mix(col, '#e8ffd0', gauss(k, 0.05) * 0.5)
        rib = np.sin((rr - np.abs(k) * 0.45) * 44)
        lay(s, ix, m, col * (0.97 + 0.04 * rib)[..., None], h=0.018 + 0.026 * (i % 3) / 2, rough=0.45)
        s.h[ix] += (m * (0.028 * np.abs(k) ** 1.2 * rr + 0.0015 * rib)).astype(F)
    drops(s, 26, 8)
    s.face = unit(order[20])
    return s


def drops(s, n, seed, r=(0.018, 0.04)):
    """Beads of dew."""
    g = rng(seed)
    for p in spread(n, seed, 0.25):
        a = g.uniform(*r)
        ix, u, v = stamp(p, a * 1.6)
        q = np.hypot(u, v) / a
        lay(s, ix, gauss(q - 1, 0.18) * 0.45, s.color[ix] * 0.35)
        lay(s, ix, step(1, 0.9, q), np.clip(s.color[ix] * 1.25 + 0.05, 0, 1), rough=0.02)
        s.h[ix] += (dome(q) * a * 0.7).astype(F)


def ladybug():
    s = Skin()
    head = (0.0, 0.25, 1.0)
    al, be = polar(head)
    up = D @ unit((0, 1, -0.25))
    side = D[..., 0]
    s.color = mix('#b40f12', '#ff3a2a', np.clip(0.55 + up * 0.35 + fbm(D * 3, 3) * 0.25, 0, 1))
    s.h[:] = 0.03
    s.h += noise(D * 34) * 0.0012
    s.rough[:] = 0.1
    # Its black belly, with rings and folded legs.
    under = step(-0.2, -0.26, up)
    rings = np.sin(D[..., 2] * 18)
    s.put(under, mix('#0c0a0c', '#34272a', 0.5 + 0.5 * rings), h=-0.02, rough=0.45)
    s.h += under * rings * 0.006
    for x in (-1, 1):
        for z in (-0.45, 0.0, 0.45):
            ix, u, v = stamp(unit((x * 0.75, -0.72, z)), 0.45)
            w = D[ix]
            d, _ = seg(w[..., 0] * x, w[..., 2], 0.25, z, 0.78, z * 1.25)
            lay(s, ix, step(0.05, 0.035, d) * under[ix], '#171114', rough=0.25)
            s.h[ix] += (dome(np.clip(d / 0.05, 0, 1)) * 0.045 * under[ix]).astype(F)
    # The split between its wing cases.
    back = (1 - under) * step(0.72, 0.76, al)
    s.color = mix(s.color, '#3a0405', gauss(side, 0.012) * back)
    s.h -= 0.03 * gauss(side, 0.01) * back
    for x in (-1, 1):
        for a, b, r in ((0.42, 1.18, 0.17), (0.9, 1.45, 0.15), (0.4, 1.85, 0.18), (0.95, 2.2, 0.15), (0.32, 2.5, 0.13)):
            p = unit((x * math.sin(a), math.cos(a) * math.sin(b - 0.25), math.cos(a) * math.cos(b - 0.25)))
            ix, u, v = stamp(p, r * 1.3)
            q = np.hypot(u, v) / r + noise(D[ix] * 9) * 0.05
            m = step(1, 0.95, q) * back[ix]
            lay(s, ix, m, '#120d10', rough=0.07)
            s.h[ix] += (m * 0.008).astype(F)
    # Neck shield and head.
    shield = step(0.76, 0.745, al) * (1 - under)
    s.put(shield, '#100c0f', h=0.012, rough=0.09)
    for x in (-1, 1):
        ix, u, v = stamp(unit((x * 0.62, 0.55, 0.72)), 0.24)
        lay(s, ix, step(1, 0.92, np.hypot(u, v) / 0.15) * shield[ix], '#fff6e2', lift=0.004)
        ix, u, v = stamp(unit((x * 0.24, 0.36, 1)), 0.2)
        q = np.hypot(u, v) / 0.12
        lay(s, ix, step(1, 0.95, q), '#fffaf0', rough=0.04)
        s.h[ix] += (dome(q) * 0.06).astype(F)
        ix, u, v = stamp(unit((x * 0.2, 0.36, 1)), 0.1)
        lay(s, ix, step(0.066, 0.06, np.hypot(u, v)), '#0a0709', rough=0.03)
        ix, u, v = stamp(unit((x * 0.2 + 0.03, 0.4, 1)), 0.05)
        lay(s, ix, step(0.022, 0.016, np.hypot(u, v)), '#ffffff')
    s.color = mix(s.color, '#000000', gauss(al - 0.75, 0.016) * (1 - under) * 0.8)
    s.h -= 0.02 * gauss(al - 0.75, 0.014) * (1 - under)
    s.face = (0.55, 0.75, 0.85)
    return s


def sunflower():
    s = Skin()
    axis = unit((0.1, 0.35, 1))
    al, be = polar(axis)
    s.color[:] = hexc('#3b6b1f')
    s.color *= (1 + fbm(D * 8, 3) * 0.4)[..., None]
    s.rough[:] = 0.7

    def ring(lo, hi, n, off, c0, c1, top, thin=0.95):
        k = wrap((be - off) * n) / math.pi
        run = np.clip((al - lo) / (hi - lo), 0, 1)
        wide = np.maximum(np.sin(np.clip(run * 0.86 + 0.14, 0, 1) * math.pi), 0) ** 0.55 * thin
        wide = np.where((al > lo - 0.1) & (al < hi), wide, 0)
        e = wide - np.abs(k)
        s.color = mix(s.color, s.color * 0.35, step(-0.25, 0, e) * (al < hi) * (al > lo) * 0.7)
        m = step(0, 0.1, e) * (al < hi)
        rib = np.cos(k * 9) * 0.5 + 0.5
        c = mix(c0, c1, np.clip(run * 1.1 + rib * 0.18 - 0.1, 0, 1))
        s.put(m, c * (0.86 + 0.14 * rib)[..., None], h=top + 0.02 * (1 - np.abs(k) ** 2) + 0.004 * rib - 0.02 * run, rough=0.5)

    ring(1.75, 2.75, 13, 0.1, '#3f7a22', '#8fc24a', -0.01)
    ring(0.7, 2.15, 17, 0.0, '#d97700', '#ffb400', 0.0)
    ring(0.6, 1.9, 17, TAU / 34, '#e88a00', '#ffc91f', 0.03)
    ring(0.5, 1.45, 21, 0.05, '#f08c00', '#ffdd45', 0.06)
    # The seed head: florets packed the way they really grow.
    n = 620
    i = np.arange(n) + 0.5
    r = 0.62 * np.sqrt(i / n)
    t = i * math.pi * (3 - 5**0.5)
    a, x, y = frame(axis)
    P = a * np.cos(r)[:, None] + (x * np.cos(t)[:, None] + y * np.sin(t)[:, None]) * np.sin(r)[:, None]
    disc = step(0.63, 0.61, al)
    s.put(disc, '#1c0d06', h=0.02, rough=0.8)
    d, who = near(P, 0.04)
    q = d / 0.0225
    rr = r[who]
    c = mix(mix('#3a1c0c', '#7a4216', np.clip(rr / 0.42, 0, 1)), '#f2a51d', step(0.46, 0.6, rr))
    c = mix(c, '#9cbf4a', step(0.17, 0.04, rr) * 0.8)
    s.color = mix(s.color, c * (0.55 + 0.55 * dome(q))[..., None], disc * step(1.05, 0.85, q))
    s.h += disc * dome(np.clip(q, 0, 1)) * 0.03 + disc * 0.03 * np.sin(np.clip(al / 0.63, 0, 1) * math.pi)
    s.face = axis
    return s


def honeycomb():
    s = Skin()
    pts = spread(150, 0)
    f1, f2, who = cells(pts)
    gap = f2 - f1
    full = rng(5).random(150)[who]
    fill = full < 0.62
    wall = step(0.06, 0.03, gap)
    honey = mix('#c96a00', '#ffb515', np.clip(0.5 + fbm(D * 4, 3) - f1 * 2.0 + 0.2, 0, 1))
    hollow = mix('#5a2a06', '#a85c10', np.clip(gap * 5, 0, 1))
    s.color = np.where(fill[..., None], honey, hollow)
    s.h = np.where(fill, 0.012 + 0.02 * dome(f1 / 0.17), -0.05).astype(F)
    s.rough = np.where(fill, 0.04, 0.5).astype(F)
    cap = full > 0.9
    s.color = np.where((cap & (wall < 0.5))[..., None], mix('#e8b866', '#fbe0a0', np.clip(0.5 + noise(D * 22), 0, 1)), s.color)
    s.h = np.where(cap, 0.035 + noise(D * 20) * 0.005, s.h)
    s.rough = np.where(cap, 0.6, s.rough)
    s.put(wall, mix('#d98d1c', '#ffdf8a', step(0.05, 0.0, gap)), h=0.06, rough=0.42)
    s.h += wall * noise(D * 14) * 0.004
    # Honey runs down from the top.
    t = np.arctan2(D[..., 2], D[..., 0])
    run = 0.62 + 0.2 * np.sin(t * 3 + 1) + 0.22 * np.abs(np.sin(t * 5.5)) ** 3 + noise(np.stack([np.cos(t), np.sin(t), t * 0], -1) * 2) * 0.12
    al = np.arccos(np.clip(Y, -1, 1))
    e = run - al
    drip = step(0, 0.02, e)
    s.color = mix(s.color, s.color * 0.55, step(-0.06, 0, e) * 0.6)
    s.put(drip, mix('#ffca3a', '#e98a00', step(0.16, 0.0, e)), h=0.075, rough=0.02)
    s.h += drip * 0.03 * np.sqrt(np.clip(e / 0.12, 0, 1)) - drip * 0.03
    s.face = (0.2, 0.5, 1)
    s.glow = s.color * (np.where(fill, 0.55, 0.05) * (1 - wall) + drip * 0.4)[..., None]
    return s


def tubes(s, paths, r, color, top=0.05, rough=0.5, metal=0.0, glow=None, color2=None):
    """Round cords along lists of points on the ball."""
    best = np.full((H, W), 9.0, F)
    run = np.zeros((H, W), F)
    for j, path in enumerate(paths):
        path = [unit(p) for p in path]
        for i in range(len(path) - 1):
            p, q = path[i], path[i + 1]
            m = unit(p + q)
            ys, xs = patch(m, np.arccos(np.clip(p @ q, -1, 1)) / 2 + r * 2.2)
            d = D[ys][:, xs]
            ab = q - p
            k = np.clip((d - p) @ ab / (ab @ ab), 0, 1)
            c = p + k[..., None] * ab
            c /= np.linalg.norm(c, axis=-1, keepdims=True)
            taper = 1 - 0.6 * (i + k) / (len(path) - 1)
            e = np.linalg.norm(d - c, axis=-1) / (r * taper)
            ix = np.ix_(ys, xs)
            m = e < best[ix]
            best[ix] = np.where(m, e, best[ix])
            run[ix] = np.where(m, i + k + j * 3.7, run[ix])
    s.color = mix(s.color, s.color * 0.35, step(1.9, 1.0, best) * 0.75)
    m = step(1.02, 0.92, best)
    c = hexc(color) if isinstance(color, str) else color
    c = mix(c, color2 or c, np.clip(0.5 + 0.5 * np.sin(run * 9 + noise(D * 12) * 2), 0, 1))
    c = c * (0.6 + 0.45 * dome(np.clip(best, 0, 1)))[..., None]
    s.color = mix(s.color, c, m)
    s.h = (s.h * (1 - m) + m * (s.h * 0.3 + top * dome(np.clip(best, 0, 1)) + 0.012)).astype(F)
    s.rough = (s.rough + (rough - s.rough) * m).astype(F)
    s.metal = (s.metal + (metal - s.metal) * m).astype(F)
    if glow is not None:
        s.glow = mix(s.glow, glow, m)
    return best, run


def wander(p, steps, length, seed, bend=0.6, pull=None):
    """A path that wanders over the ball."""
    g = rng(seed)
    p = unit(p)
    _, a, b = frame(p)
    t = g.uniform(0, TAU)
    d = a * math.cos(t) + b * math.sin(t)
    out = [p]
    for _ in range(steps):
        n = np.cross(p, d)
        t = g.uniform(-bend, bend)
        d = d * math.cos(t) + n * math.sin(t)
        if pull is not None:
            d = d + np.asarray(pull) * 0.35
        p2 = unit(p + unit(d) * length)
        d = unit(d - p2 * (d @ p2))
        p = p2
        out.append(p)
    return out


def gaia():
    s = Skin()
    turf(s, '#143f1a', '#4fae3a', 5)
    dark(s)
    # The ground is split, and the world's heart shines through.
    gap, _ = cracks(spread(26, 2, 0.35), 0.1, 0.12, 2.5)
    c = step(0.075, 0.035, gap)
    s.color = mix(s.color, '#5a3d22', step(0.13, 0.07, gap))
    s.h += 0.02 * gauss(gap - 0.1, 0.03)
    s.put(c, '#0c3a1c', h=-0.05, rough=0.3)
    core = step(0.05, 0.0, gap)
    s.color = mix(s.color, '#8dffb0', core)
    s.glow = mix(np.zeros(3, F), '#2dff8a', c * 0.35 + core * 0.65)
    s.glow += (hexc('#ffe27a') * (step(0.016, 0.0, gap))[..., None] * 0.6).astype(F)
    # Golden roots wind round it, with leaves and flowers.
    paths = [wander(p, 13, 0.17, i + 3, 0.42) for i, p in enumerate(spread(9, 1, 0.2))]
    tubes(s, paths, 0.052, '#b9832a', top=0.07, rough=0.28, metal=0.85, color2='#ffdf7a', glow=(0.10, 0.07, 0.01))
    g = rng(9)
    for i, path in enumerate(paths):
        for p in path[2::2]:
            for w in range(2):
                q = unit(p + g.normal(size=3) * 0.1)
                ix, u, v = stamp(q, 0.13, g.uniform(0, TAU))
                e = 1 - np.hypot(u / 0.1, v / (0.045 * np.cos(np.clip(u / 0.1, -1, 1) * 1.3) + 0.004))
                m = step(0, 0.12, e)
                lay(s, ix, step(-0.4, 0, e) * 0.5, s.color[ix] * 0.4)
                lay(s, ix, m, mix('#38a83a', '#c4f56a', gauss(v, 0.006) + 0.3 * step(0, 1, e)), rough=0.35, metal=0)
                s.h[ix] += (m * 0.02).astype(F)
    for i, p in enumerate(spread(13, 6, 0.2)):
        flower(s, p, g.uniform(0.12, 0.2), (('#ff9ed0', '#fff2fa', '#ffd54a'), ('#ffe26a', '#fffbe0', '#ff9a3a'), ('#8fd0ff', '#f0faff', '#ffe27a'))[i % 3], g.uniform(0, TAU), top=0.04)
    s.face = (0.2, 0.45, 1)
    return s


# ---------- the Candy Case ----------
def sugar(s, n, seed, size=0.03, amount=0.8, color='#ffffff'):
    """Grains of sugar: little cubes that catch the light."""
    pts = spread(n, seed, 0.05)
    d, who = near(pts, size * 1.6)
    g = rng(seed)
    a = g.normal(size=(n, 3)).astype(F)[who]
    keep = g.random(n)[who] < amount
    q = d / (size * (0.6 + 0.5 * g.random(n).astype(F)[who]))
    P = pts[who]
    tilt = ((D - P) * a).sum(-1)
    m = step(1, 0.86, q) * keep
    lit = np.clip(0.75 + tilt * 9, 0.4, 1.2)
    s.color = mix(s.color, np.clip(mix(s.color, color, 0.72) * lit[..., None], 0, 1), m)
    s.h += (m * (0.013 + np.clip(tilt * 0.55, -0.01, 0.012))).astype(F)
    s.rough = np.where(m > 0.5, 0.16, s.rough).astype(F)
    return m


def gumdrop():
    s = Skin()
    s.color = mix('#6a1595', '#c553e8', np.clip(0.5 + Y * 0.4 + fbm(D * 2.5, 3) * 0.4, 0, 1))
    s.h = fbm(D * 2, 3) * 0.02
    s.rough[:] = 0.2
    sugar(s, 5200, 1, 0.027, 0.75, '#f3c4ff')
    sugar(s, 1500, 2, 0.04, 0.7, '#ffffff')
    s.shade = 0.6
    return s


def licorice():
    s = Skin()
    al, be = polar((0.35, 0.86, 0.35))
    n = 11
    x = (be + al * 1.25) * n / TAU
    k = np.floor(x) % n
    f = x % 1
    puff = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1))
    red = (k % 3 == 1)
    twist = np.sin(al * 46 + f * 5)
    c = np.where(red[..., None], mix('#7d0713', '#f0263a', puff * 0.9), mix('#050406', '#2e2830', puff * 0.9))
    s.color = c * (1 + twist * 0.09)[..., None]
    s.h = puff * 0.075 - 0.03 + twist * 0.004
    s.rough = (0.2 + 0.06 * twist).astype(F)
    pole = np.minimum(al, math.pi - al)
    s.put(step(0.2, 0.185, pole), mix('#0a0709', '#3a3038', 0.5 + 0.5 * np.cos(pole * 90)), h=0.045)
    s.h += step(0.2, 0.185, pole) * 0.012 * np.cos(pole * 90)
    s.face = (0.3, 0.35, 1)
    return s


def jawbreaker():
    s = Skin()
    axis = unit((0.35, 0.35, 0.87))
    al, be = polar(axis)
    pal = ['#ff2f7e', '#ffffff', '#27c3ff', '#ffe02e', '#7be04a', '#ff8a1f', '#b45cff']
    # Outside: speckled candy shell.
    s.color = mix('#fff6fb', '#ffd9ec', np.clip(fbm(D * 4, 3) + 0.5, 0, 1))
    d, who = near(spread(420, 2, 0.05), 0.07)
    big = 0.022 + 0.026 * rng(1).random(420).astype(F)[who]
    c = np.stack([hexc(pal[i]) for i in (0, 2, 3, 4, 5, 6)])[who % 6]
    s.color = mix(s.color, c, step(1.15, 0.8, d / big + noise(D * 24) * 0.25))
    s.rough[:] = 0.1
    # Bitten open: the layers underneath, one inside the other.
    edge = al + noise(np.stack([np.cos(be) * 2, np.sin(be) * 2, be * 0], -1)) * 0.09
    lim = 0.92
    inside = step(lim + 0.006, lim - 0.006, edge)
    t = np.clip(1 - edge / lim, 0, 1) * 9.2
    k = np.floor(t).astype(int)
    f = t % 1
    ring = np.stack([hexc(x) for x in ('#ff2f7e', '#ffffff', '#27c3ff', '#ffffff', '#ffe02e', '#ff8a1f', '#7be04a', '#ffffff', '#b45cff', '#ff2f7e')])[np.clip(k, 0, 9)]
    ring = ring * (0.8 + 0.2 * step(0, 0.25, f))[..., None]
    s.color = mix(s.color, '#a0326a', step(lim + 0.05, lim, edge) * 0.4)
    s.put(inside, ring, h=0.02, rough=0.28)
    s.h += inside * (-0.008 * k - 0.004 * f - 0.008 * gauss(f, 0.12) + noise(D * 20) * 0.003)
    s.put(step(0.105, 0.095, al), '#ff2f7e', h=-0.02, rough=0.08)
    s.h += dome(al / 0.105) * 0.03
    # Hairline cracks run away from the bite.
    ck = np.abs(noise(np.stack([np.cos(be) * 5, np.sin(be) * 5, al * 1.5], -1))) * step(lim, lim + 0.05, edge) + step(lim + 0.35, lim + 0.6, edge)
    s.color = mix(s.color, '#8f5a78', gauss(ck, 0.012) * (1 - inside) * 0.7)
    s.h -= gauss(ck, 0.012) * (1 - inside) * 0.01
    s.face = axis
    return s


def sprinkle(s, p, turn, L, r, color, glow=None):
    ix, u, v = stamp(p, L + r * 2.5, turn)
    d, _ = seg(u, v, -L, 0, L, 0)
    q = d / r
    lay(s, ix, step(1.9, 1.0, q) * 0.55, s.color[ix] * 0.45)
    m = step(1, 0.88, q)
    lay(s, ix, m, hexc(color) * (0.78 + 0.3 * dome(np.clip(q, 0, 1)))[..., None], rough=0.14, glow=glow)
    s.h[ix] += (dome(np.clip(q, 0, 1)) * r * 1.0).astype(F)


SPRINKLES = ('#ff3d8b', '#ffd92e', '#2ec9ff', '#ffffff', '#8b5cff', '#5be35a', '#ff8a2e')


def sprinklebomb():
    s = Skin()
    # Chocolate sponge below, thick icing above.
    crumb = fbm(D * 16, 4)
    s.color = mix('#2b130b', '#6b3a20', np.clip(0.45 + crumb * 0.9, 0, 1))
    pore, _ = near(spread(700, 4, 0.08), 0.05)
    s.h = crumb * 0.012 - 0.015 * gauss(pore, 0.012)
    s.color = mix(s.color, '#180905', gauss(pore, 0.012) * 0.7)
    s.rough[:] = 0.85
    dark(s)
    t = np.arctan2(D[..., 2], D[..., 0])
    al = np.arccos(np.clip(Y, -1, 1))
    lim = 1.62 + 0.24 * np.sin(t * 7 + np.sin(t * 2) * 1.2) + 0.12 * np.sin(t * 4 + 1)
    e = lim - al
    s.color = mix(s.color, '#120604', step(-0.09, 0.0, e) * 0.7)
    ice = step(0.0, 0.015, e)
    col = mix('#ff5fa8', '#ffa8d2', np.clip(0.5 + noise(D * 2.4) * 0.7, 0, 1))
    s.put(ice, col, h=0.0, rough=0.06)
    s.h += ice * (0.05 * np.sqrt(np.clip(e / 0.1, 0, 1)) + noise(D * 3) * 0.006)
    s.glow = mix(s.glow, col * 0.16, ice)
    g = rng(6)
    for i, p in enumerate(spread(210, 7, 0.12)):
        a = math.acos(p[1])
        tt = math.atan2(p[2], p[0])
        if a < 1.45 + 0.2 * math.sin(tt * 7 + math.sin(tt * 2) * 1.2):
            c = SPRINKLES[i % 7]
            sprinkle(s, p, g.uniform(0, TAU), g.uniform(0.035, 0.05), 0.02, c, glow=hexc(c) * 0.75)
    s.face = (0.2, 0.42, 1)
    return s


def caramel():
    s = Skin()
    q = D * 1.5
    w = np.stack([noise(q + 1), noise(q + 5), noise(q + 9)], -1)
    n = noise(D * 1.7 + w * 1.6)
    band = np.sin(n * 6.5 + D[..., 1] * 4)
    s.color = mix('#b05a14', '#f0a23c', np.clip(0.5 + band * 0.5, 0, 1))
    s.color = mix(s.color, '#fff0d0', step(0.72, 0.93, band) * 0.95)
    s.color = mix(s.color, '#5a2406', step(-0.8, -0.98, band) * 0.6)
    s.h = band * 0.016 + noise(D * 4) * 0.008
    s.rough[:] = 0.05
    # Flakes of sea salt and gold leaf.
    f1, f2, who = cells(spread(330, 4, 0.12))
    g = rng(2).random(330)[who]
    leaf = step(0.03, 0.05, f2 - f1 + noise(D * 18) * 0.03) * (g < 0.09)
    s.put(leaf, mix('#ffcf4a', '#fff2b0', np.clip(0.5 + noise(D * 26), 0, 1)), rough=0.2, metal=1)
    s.h += leaf * (0.01 + noise(D * 16) * 0.008)
    pts = spread(170, 9, 0.2)
    d, w2 = near(pts, 0.05)
    P = pts[w2]
    lo = np.maximum(np.abs(((D - P) * frame((0.3, 0.8, 0.5))[1]).sum(-1)), np.abs(((D - P) * frame((0.3, 0.8, 0.5))[2]).sum(-1)))
    salt = step(0.024, 0.02, lo) * (w2 % 3 != 0) * (d < 0.04)
    s.put(salt, '#fffaf2', rough=0.12)
    s.h += salt * 0.024
    s.face = (0.25, 0.4, 1)
    return s


def crystals(points, spike=0.05, seed=1):
    """Clusters of crystals: tilted faces round every point."""
    f1, f2, who = cells(points)
    P = np.asarray(points, F)[who]
    g = rng(seed)
    n = len(points)
    h = np.full((H, W), 9.0, F)
    face = np.zeros((H, W), np.int32)
    turn = g.uniform(0, TAU, n).astype(F)[who]
    _r = np.cross(P, np.array([0.3, 0.9, 0.2], F))
    _r /= np.linalg.norm(_r, axis=-1, keepdims=True)
    _q = np.cross(P, _r)
    u, v = (D * _r).sum(-1), (D * _q).sum(-1)
    tall = (0.6 + 0.8 * g.random(n)).astype(F)[who]
    lean = g.uniform(0.5, 1.1, (n, 6)).astype(F)
    for k in range(6):
        a = turn + k * TAU / 6
        e = 1 - (u * np.cos(a) + v * np.sin(a)) * lean[who, k] * 7.5
        face = np.where(e < h, k, face)
        h = np.minimum(h, e)
    return np.clip(h, -0.6, 1) * spike * tall, face, who, f2 - f1


def sugarnova():
    s = Skin()
    pts = spread(120, 3, 0.16)
    h, face, who, gap = crystals(pts, 0.1, 4)
    dark(s)
    tone = ((face * 0.37 + who * 0.13) % 1).astype(F)
    c = mix(mix('#c4147e', '#ff5cb8', tone), mix('#6a28d8', '#38d6ff', tone), step(0.35, 0.65, 0.5 + fbm(D * 1.6, 3)))
    s.color = mix(c, '#fff0fb', step(0.055, 0.12, h) * 0.75)
    s.h = np.clip(h, -0.055, 0.13)
    s.rough[:] = 0.07
    seam = step(0.045, 0.0, gap)
    s.color = mix(s.color, '#3a0440', seam * 0.6)
    hot = mix('#ff2fa8', '#2ce8ff', step(0.4, 0.6, 0.5 + noise(D * 2.2) * 0.7))
    s.glow = hot * (seam * 0.9 + step(0.4, -0.2, h / 0.1) * 0.25)[..., None] + c * 0.18
    core, tint = starfield(420, 5, 0.012)
    s.glow = np.clip(s.glow + tint * core[..., None], 0, 1)
    s.color = np.clip(s.color + core[..., None] * 0.7, 0, 1)
    s.face = (0.2, 0.4, 1)
    s.shade = 0.35
    return s


# ---------- the Frozen Case ----------
def snowball():
    s = Skin()
    lump = fbm(D * 2.6, 5)
    fine = noise(D * 40) * 0.5 + noise(D * 85) * 0.5
    dent = near(spread(16, 3, 0.2), 0.5)[0]
    s.shade = 0.18
    s.h = lump * 0.04 + fine * 0.0025 - 0.035 * gauss(dent, 0.2)
    s.color = mix('#c9ddf4', '#ffffff', np.clip(0.8 + lump * 0.9 + fine * 0.12, 0, 1))
    s.rough[:] = 0.75
    glint = rng(2).random((H, W)) > 0.9965
    s.rough = np.where(cs.blur(glint.astype(F), 2) > 0.004, 0.08, s.rough).astype(F)
    # Bits that got rolled up: twigs and a small red leaf.
    g = rng(4)
    for i, p in enumerate(spread(9, 5, 0.3)):
        ix, u, v = stamp(p, 0.36, g.uniform(0, TAU))
        for a in ((-0.17, 0, 0.16, 0.02), (0.02, 0.01, 0.1, 0.09), (-0.05, 0, 0.0, -0.07)):
            d, k = seg(u, v + 0.02 * np.sin(u * 30), *a)
            m = step(0.016, 0.009, d)
            lay(s, ix, step(0.05, 0.015, d) * 0.4, '#7f9fc4')
            lay(s, ix, m, mix('#3d2616', '#7a5232', np.clip(0.5 + noise(D[ix] * 40), 0, 1)), h=0.055, rough=0.8)
    for p, c in (((0.35, 0.5, 0.8), '#d8402a'), ((-0.6, -0.3, 0.6), '#e08a28'), ((0.2, -0.4, -0.9), '#d8402a')):
        ix, u, v = stamp(unit(p), 0.24, 0.6)
        a, rr = np.arctan2(v, u), np.hypot(u, v)
        e = 0.13 * (0.62 + 0.38 * np.abs(np.cos(a * 2.5)) ** 0.6 + 0.05 * np.sin(a * 23)) - rr
        m = step(-0.002, 0.004, e)
        lay(s, ix, step(-0.03, 0, e) * 0.45, '#7f9fc4')
        lay(s, ix, m, hexc(c) * (0.8 + 0.35 * np.abs(np.cos(a * 2.5)))[..., None], h=0.06, rough=0.55)
    s.face = (0.25, 0.4, 1)
    return s


def glacier():
    s = Skin()
    pts = spread(38, 4, 0.22)
    out, edge, who = facets(pts)
    ice = mix('#0f78c0', '#7fdcff', np.clip(0.5 + fbm(D * 2.4, 4) * 0.9, 0, 1))
    lines = np.sin((D @ unit((0.3, 1, 0.2)) + noise(D * 1.8) * 0.12) * 44)
    s.color = mix(ice, '#d8f6ff', step(0.5, 1, lines) * 0.3)
    s.h = np.clip(out * 0.9, 0, 0.1) - 0.02
    s.rough[:] = 0.06
    s.color = mix(s.color, '#eafaff', step(0.02, 0.0, edge) * 0.8)
    # Deep blue crevasses.
    n = np.abs(noise(D * 1.7 + 3) + noise(D * 5) * 0.16)
    ck = step(0.04, 0.012, n)
    s.color = mix(s.color, '#e6faff', gauss(n - 0.055, 0.016) * 0.7)
    s.put(ck, mix('#0a3f86', '#0fa8ea', step(0.03, 0.0, n)), h=-0.055)
    # Snow on top.
    e = Y + noise(D * 3) * 0.2 + noise(D * 9) * 0.06 - 0.42
    snow = step(0, 0.03, e)
    s.color = mix(s.color, '#5aa8d8', step(-0.08, 0, e) * 0.4)
    s.put(snow, mix('#d4e8f8', '#ffffff', np.clip(0.6 + fbm(D * 5, 4), 0, 1)), h=0.05, rough=0.8)
    s.h += snow * (fbm(D * 5, 4) * 0.02 - 0.03 * step(0.1, 0, e))
    s.face = (0.2, 0.35, 1)
    return s


def icicle():
    s = Skin()
    t = np.arctan2(D[..., 2], D[..., 0])
    al = np.arccos(np.clip(Y, -1, 1))
    s.color = mix('#1f6fb4', '#74c8f2', np.clip(0.5 + fbm(D * 3, 4), 0, 1))
    s.rough[:] = 0.1
    f, _ = ferns(8, 0.8)
    s.color = mix(s.color, '#c4ecff', f * 0.4)
    g = rng(3)
    # Two rows of icicles hang from the snow, each a round tapering drop with rings in it.
    for row, (n, lo, hi, r) in enumerate(((21, 1.7, 2.5, 0.092), (15, 1.35, 1.95, 0.125))):
        for i in range(n):
            a = (i + 0.5 * row + g.uniform(-0.18, 0.18)) * TAU / n
            end = g.uniform(lo, hi)
            d = np.abs(wrap(t - a)) * np.sin(al)
            run = np.clip(al / end, 0, 1)
            w = r * (1 - run**1.6) * (1 + 0.1 * np.sin(al * 34 + i)) + 0.012
            w = np.where(al < end, w, np.sqrt(np.clip(0.022**2 - (al - end) ** 2, 1e-8, 1)))
            q = d / w
            m = step(1, 0.92, q) * (al < end + 0.022)
            s.color = mix(s.color, '#0d4a86', step(1.45, 1, q) * (al < end) * 0.45)
            c = mix(mix('#8fd9ff', '#f2fcff', dome(np.clip(q, 0, 1))), '#3aa0de', 0.45 * step(0.4, 0.95, run))
            hh = dome(np.clip(q, 0, 1)) * (0.035 + 0.05 * (1 - run)) + 0.02 * row
            s.color = mix(s.color, c, m)
            s.h = np.where(m > 0.5, hh, s.h).astype(F)
            s.rough = np.where(m > 0.5, 0.04, s.rough).astype(F)
    lim = 0.72 + 0.09 * np.sin(t * 9 + np.sin(t * 2)) + noise(D * 4) * 0.08
    e = lim - al
    snow = step(0, 0.02, e)
    s.color = mix(s.color, '#2b77b4', step(-0.07, 0, e) * 0.5)
    s.put(snow, mix('#cfe4f8', '#ffffff', np.clip(0.65 + fbm(D * 6, 4), 0, 1)), h=0.1, rough=0.8)
    s.h += snow * (fbm(D * 6, 4) * 0.016 + 0.03 * np.sqrt(np.clip(e / 0.15, 0, 1)) - 0.03)
    s.face = (0.2, 0.22, 1)
    return s


def aurora():
    s = Skin()
    t = np.arctan2(D[..., 2], D[..., 0])
    s.color = mix('#050b2a', '#123a6a', np.clip(0.75 - Y * 0.8, 0, 1))
    dark(s)
    c, tint = starfield(700, 3, 0.009)
    c *= step(-0.2, 0.2, Y)
    ring = np.stack([np.cos(t), np.sin(t), t * 0], -1)
    for k, (base, amp, tall, c0, c1) in enumerate(((0.0, 0.17, 0.62, '#1dffb0', '#22b8ff'), (0.28, 0.14, 0.55, '#38ff8a', '#b04cff'), (0.52, 0.09, 0.4, '#22e8ff', '#ff4cd8'))):
        line = base + amp * np.sin(t * 2 + k * 2 + noise(ring * 1.6 + k * 5) * 2.4)
        up = Y - line
        ray = 0.55 + 0.45 * noise(ring * 15 + k * 3) + 0.35 * noise(ring * 40 + k)
        a = step(-0.018, 0.012, up) * np.exp(-np.clip(up, 0, 9) / (tall * (0.35 + 0.35 * np.clip(ray, 0, 2)))) * np.clip(0.35 + ray * 0.8, 0, 1.2)
        col = mix(c0, c1, np.clip(up / tall * 1.5, 0, 1))
        s.color = np.clip(s.color + col * (a * 0.75)[..., None], 0, 1)
        s.glow = np.clip(s.glow + col * (a * 0.85)[..., None], 0, 1)
    s.color = np.clip(s.color + tint * c[..., None], 0, 1)
    s.glow = np.clip(s.glow + tint * c[..., None] * 0.8, 0, 1)
    # Snowy peaks all the way round, in front of it, and a frozen lake below.
    for k, (base, amp, col, top) in enumerate(((-0.12, 0.2, '#24508c', 0.02), (-0.3, 0.22, '#1a3664', 0.05))):
        q = ring * (2.6 + k * 1.4) + k * 8
        peak = base + amp * (1 - 2 * np.abs(noise(q))) * 0.75 + 0.05 * noise(q * 4) + 0.015 * noise(q * 12)
        e = peak - Y
        m = step(0, 0.008, e)
        cap = step(0.13, 0.04, e + noise(D * 14) * 0.08)
        rock = mix(col, '#e8f6ff', cap) * (0.8 + 0.3 * step(-0.2, 0.3, noise(D * (7, 12, 7))))[..., None]
        s.put(m, rock, h=top, rough=0.6)
        s.h += m * noise(D * (9, 5, 9)) * 0.016
        s.glow = mix(s.glow, hexc('#0d3a44') * 0.5, m)
    lake = step(-0.5, -0.53, Y)
    s.put(lake, mix('#0d3f66', '#5fc9d8', np.clip(0.35 + noise(D * (3, 14, 3)) * 0.8, 0, 1)), h=0.0, rough=0.05)
    n = np.abs(noise(D * 4 + 2) + noise(D * 11) * 0.15)
    s.color = mix(s.color, '#d8fbff', gauss(n, 0.02) * lake * 0.7)
    s.glow = mix(s.glow, hexc('#0f7a70') * 0.5, lake)
    s.face = (0.2, 0.2, 1)
    return s


def diamonddust():
    s = Skin()
    out, edge, who = facets(spread(92, 1))
    _, e2, w2 = facets(spread(330, 5, 0.03))
    g = rng(2)
    tone = g.random(92).astype(F)[who]
    fire = g.random(330).astype(F)[w2]
    s.color = mix('#3fa4d4', '#ffffff', tone)
    hue = np.stack([hexc(c) for c in ('#ffffff', '#bff2ff', '#ffd9f4', '#fff6c8', '#d4d8ff')])[w2 % 5]
    s.color = mix(s.color, hue, step(0.45, 1, fire) * 0.65)
    s.h = np.clip(out * 1.0, 0, 0.13)
    s.color = mix(s.color, '#ffffff', step(0.012, 0.002, edge) * 0.9)
    s.color = mix(s.color, '#2f9ac4', gauss(edge - 0.022, 0.008) * 0.4)
    # Light bounced about inside it.
    s.color = mix(s.color, '#3aa6cc', gauss(e2, 0.004) * 0.35)
    s.rough[:] = 0.03
    s.metal[:] = 0.35
    c, _ = starfield(260, 7, 0.014)
    s.color = np.clip(s.color + c[..., None], 0, 1)
    s.glow = np.clip(c[..., None] * np.ones(3, F) + (step(0.7, 1, fire) * 0.12)[..., None] * hue, 0, 1)
    s.shade = 0
    s.face = (0.25, 0.4, 1)
    return s


def absolutezero():
    s = Skin()
    dark(s)
    pts = spread(44, 2, 0.24)
    f1, f2, who = cells(pts)
    gap = f2 - f1 + noise(D * 6) * 0.02
    out, edge, face = facets(spread(170, 6, 0.1))
    tone = rng(3).random(170).astype(F)[face]
    s.color = mix(mix('#2a7fd0', '#a8ecff', tone), '#f4feff', step(0.6, 1, tone) * 0.6)
    lift = (0.03 + 0.05 * rng(4).random(44).astype(F))[who]
    s.h = lift + np.clip(out, 0, 0.05) * 1.2 - 0.01
    s.rough[:] = 0.06
    s.color = mix(s.color, '#ffffff', step(0.006, 0.0, edge) * 0.7)
    f, _ = ferns(5, 1.2)
    rim = step(0.24, 0.12, gap)
    s.color = mix(s.color, '#ffffff', f * rim * 0.8)
    s.rough += f * rim * 0.4
    # Between the plates of ice: the cold itself.
    c = step(0.1, 0.075, gap)
    s.put(c, '#062a66', h=-0.055, rough=0.2)
    core = step(0.085, 0.0, gap)
    s.color = mix(s.color, '#dcffff', core * core)
    s.glow = mix(np.zeros(3, F), '#1fc8ff', c * 0.55) + hexc('#d8ffff') * (core**2 * 0.75)[..., None]
    s.glow += hexc('#2f9ae8') * (0.1 * (1 - c))[..., None]
    s.glow = np.clip(s.glow, 0, 1)
    for i, p in enumerate(pts[::4]):
        ix, u, v = stamp(p, 0.26, i * 0.7)
        m = snowflake(u, v, 0.17)
        lay(s, ix, m * (1 - c[ix]), '#ffffff', lift=0.012, glow=(0.55, 0.85, 1.0))
    s.face = (0.2, 0.4, 1)
    return s


# ---------- the Clockwork Case ----------
def brass():
    s = Skin()
    al, be = polar((0.12, 0.97, 0.2))
    steel(s, '#d8a544', 0.14)
    spun = np.sin(al * 640) * 0.5 + noise(np.stack([al * 70, al * 0, al * 0], -1))
    s.rough = (0.2 + 0.05 * spun + 0.1 * np.clip(fbm(D * 3 + 4, 4), 0, 1)).astype(F)
    s.color *= (1 + spun * 0.035)[..., None]
    patina = step(0.1, 0.5, fbm(D * 2.4 + 8, 5))
    s.color = mix(s.color, '#7a4f1c', patina * 0.45)

    def groove(d, w=0.012, deep=0.022):
        s.h[:] = s.h - deep * gauss(d, w) + deep * 0.4 * gauss(np.abs(d) - w * 1.9, w * 0.6)
        s.color = mix(s.color, '#3d2408', gauss(d, w) * 0.85)
        s.color = mix(s.color, '#ffe6a0', gauss(np.abs(d) - w * 1.9, w * 0.6) * 0.6)

    # A belt round the middle, with a scale like an old instrument's.
    mid = al - math.pi / 2
    belt = step(0.27, 0.262, np.abs(mid))
    s.color = mix(s.color, '#e9bd5c', belt * 0.6)
    s.h += belt * 0.026
    s.color = mix(s.color, '#3d2408', gauss(np.abs(mid) - 0.275, 0.01) * 0.8)
    deg = be / TAU * 72
    k = np.floor(deg + 0.5).astype(int) % 72
    f = np.abs(deg - np.floor(deg + 0.5)) / 72 * TAU
    long = np.where(k % 6 == 0, 0.13, np.where(k % 3 == 0, 0.085, 0.05))
    tick = step(0.0085, 0.005, f) * step(0.2, 0.19, mid) * step(0.2 - long - 0.004, 0.2 - long + 0.004, mid)
    s.put(tick, '#2c1804', rough=0.6)
    s.h -= tick * 0.012
    groove(mid + 0.18)
    for a in (0.42, 0.9, math.pi - 0.42, math.pi - 0.9):
        groove(al - a)
    for lat, n, r in ((1.09, 8, 0.045), (math.pi - 1.09, 8, 0.045), (0.24, 4, 0.036), (math.pi - 0.24, 4, 0.036)):
        a, x, y = frame((0.12, 0.97, 0.2))
        for i in range(n):
            t = (i + 0.5) * TAU / n
            p = unit(a * math.cos(lat) + (x * math.cos(t) + y * math.sin(t)) * math.sin(lat))
            rivet(s, p, r, '#f0c868', 0.024)
            ix, u, v = stamp(p, r, i * 1.3)
            lay(s, ix, step(0.008, 0.005, np.abs(v)) * step(r * 0.85, r * 0.75, np.abs(u)), '#4a2c0a', lift=-0.014)
    scratches(s, 60, 3, 0.35)
    s.face = (0.12, 0.3, 1)
    return s


def rivet_plates(s, n, seed, wide=0.022):
    pts = spread(n, seed, 0.1)
    f1, f2, who = cells(pts)
    gap = f2 - f1
    return pts, gap, who


def rivet_skin():
    s = Skin()
    steel(s, '#8d9aa5', 0.1)
    pts, gap, who = rivet_plates(s, 15, 3)
    tone = (0.78 + 0.4 * rng(5).random(15)).astype(F)[who]
    s.color *= tone[..., None]
    g = rng(7)
    a = g.normal(size=(15, 3)).astype(F)
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    grain = (D * a[who]).sum(-1)
    brushed = noise(np.stack([grain * 160, grain * 0 + who, grain * 0], -1)) * 0.6
    s.color *= (1 + brushed * 0.09)[..., None]
    s.rough = np.clip(0.32 + brushed * 0.1, 0.1, 1).astype(F)
    s.h = (0.018 * g.random(15)).astype(F)[who] + 0.014 * step(0.02, 0.05, gap)
    s.h -= 0.03 * gauss(gap, 0.018)
    s.color = mix(s.color, '#15181c', gauss(gap, 0.02) * 0.9)
    s.color = mix(s.color, '#e6eef4', gauss(gap - 0.05, 0.012) * 0.5)
    # Rust bleeds from the joints.
    rust = step(0.05, 0.4, fbm(D * 4 + 2, 5) + 0.35 * step(0.25, 0.0, gap) - 0.12)
    s.color = mix(s.color, mix('#5a2410', '#c4622a', np.clip(0.5 + noise(D * 22), 0, 1)), rust * 0.85)
    s.metal *= 1 - rust * 0.85
    s.rough += rust * 0.4
    s.h += rust * noise(D * 34) * 0.006
    # A row of rivets along both sides of every joint.
    P = spread(1400, 1)
    iy = np.clip((np.arccos(P[:, 1]) / math.pi * H).astype(int), 0, H - 1)
    ixx = (np.arctan2(P[:, 2], -P[:, 0]) / TAU * W).astype(int) % W
    near_ = [p for p, d in zip(P, gap[iy, ixx]) if abs(d - 0.145) < 0.03]
    kept = []
    for p in near_:
        if all(np.dot(p, q) < math.cos(0.15) for q in kept):
            kept.append(p)
    for p in kept:
        rivet(s, p, 0.036, None, 0.03)
    scratches(s, 80, 9, 0.5)
    s.face = (0.2, 0.35, 1)
    return s


def cogwork():
    s = Skin()
    s.color = mix('#1c0f09', '#3d2416', np.clip(0.5 + fbm(D * 5, 4), 0, 1))
    s.h[:] = -0.05
    s.rough[:] = 0.65
    s.metal[:] = 0.6
    g = rng(5)
    small = spread(34, 6, 0.16)
    for i, p in enumerate(small):
        gear(s, p, g.uniform(0.15, 0.21), 12, ('#8c8f94', '#6f5a3c', '#a0622e')[i % 3], -0.022, g.uniform(0, TAU), 0, 0.4)
    for i, p in enumerate(spread(17, 2, 0.1)):
        r = g.uniform(0.27, 0.36)
        gear(s, p, r, int(r * 58), ('#c87b3a', '#d9a94a', '#b06430')[i % 3], 0.022, g.uniform(0, TAU), (5, 6, 4)[i % 3])
    for i, p in enumerate(spread(17, 2, 0.1)[::2]):
        q = unit(p + g.normal(size=3) * 0.24)
        gear(s, q, 0.15, 10, '#f0c65c', 0.062, g.uniform(0, TAU), 0, 0.2)
    s.color *= (1 + fbm(D * 8, 3) * 0.12)[..., None]
    scratches(s, 40, 3, 0.3)
    s.face = (0.2, 0.4, 1)
    return s


def circuit():
    s = Skin()
    weave = np.sin(D[..., 0] * 170) * np.sin(D[..., 1] * 170)
    s.color = mix('#053a26', '#0b6b42', np.clip(0.5 + weave * 0.18 + fbm(D * 4, 3) * 0.6, 0, 1))
    s.rough[:] = 0.24
    dark(s)
    g = rng(8)
    chips = spread(13, 3, 0.1)
    paths = []
    # Tracks leave every chip and turn in 45 degree steps, ending in a ring.
    for c in chips:
        a, x, y = frame(c)
        for k in range(9):
            t = k * TAU / 9 + g.uniform(-0.1, 0.1)
            d = x * math.cos(t) + y * math.sin(t)
            p = unit(c + d * 0.12)
            path = [p]
            for j in range(g.integers(2, 5)):
                n = np.cross(p, d)
                if j:
                    turn = g.choice((-1, 1)) * math.pi / 4
                    d = d * math.cos(turn) + n * math.sin(turn)
                L = g.uniform(0.07, 0.2)
                p = unit(p * math.cos(L) + unit(d - p * (d @ p)) * math.sin(L))
                d = unit(d - p * (d @ p))
                path.append(p)
            paths.append(path)
    best = np.full((H, W), 9.0, F)
    lit = np.zeros((H, W), F)
    for i, path in enumerate(paths):
        on = i % 3 != 0
        for p, q in zip(path, path[1:]):
            m = unit(p + q)
            ys, xs = patch(m, np.arccos(np.clip(p @ q, -1, 1)) / 2 + 0.05)
            d = D[ys][:, xs]
            ab = q - p
            k = np.clip((d - p) @ ab / (ab @ ab), 0, 1)
            e = np.linalg.norm(d - (p + k[..., None] * ab), axis=-1)
            ix = np.ix_(ys, xs)
            m = e < best[ix]
            lit[ix] = np.where(m, on, lit[ix])
            best[ix] = np.where(m, e, best[ix])
    line = step(0.0125, 0.009, best)
    s.color = mix(s.color, '#043021', step(0.022, 0.014, best) * 0.6)
    s.put(line, np.where(lit[..., None] > 0.5, hexc('#7dffc0'), hexc('#d9a441')), rough=0.3)
    s.h += line * 0.008
    s.metal = (line * (1 - lit)).astype(F)
    s.glow = hexc('#0dff94') * (line * lit * 0.95 + gauss(best, 0.03) * lit * 0.22)[..., None]
    for i, path in enumerate(paths):
        ix, u, v = stamp(path[-1], 0.05)
        q = np.hypot(u, v)
        lay(s, ix, step(0.029, 0.025, q), '#e6b85a', lift=0.01, rough=0.25, metal=1, glow=(0, 0, 0))
        lay(s, ix, step(0.013, 0.01, q), '#02140d', lift=-0.02, metal=0)
    for i, c in enumerate(chips):
        ix, u, v = stamp(c, 0.26, g.uniform(0, TAU))
        w, h = ((0.115, 0.115), (0.135, 0.08), (0.095, 0.095))[i % 3]
        for along, across, ww in ((u, v, h), (v, u, w)):
            pin = step(0.0105, 0.007, np.abs((along / 0.034 + 0.5) % 1 - 0.5) * 0.034) * (np.abs(along) < (w if ww == h else h) - 0.012) * step(ww + 0.03, ww + 0.026, np.abs(across))
            lay(s, ix, pin, '#dfe5ea', h=0.02, rough=0.2, metal=1, glow=(0, 0, 0))
        b = box(u, v, w, h, 0.012)
        lay(s, ix, step(0.03, 0.0, b) * 0.5, '#02170f')
        lay(s, ix, step(0.003, -0.002, b), mix('#0d1114', '#262d33', step(0, -0.03, b)), h=0.055, rough=0.4, metal=0, glow=(0, 0, 0))
        r = np.hypot(u + w * 0.7, v - h * 0.65)
        lay(s, ix, step(0.012, 0.009, r), '#5c6770', lift=-0.008)
        core = box(u, v, w * 0.42, h * 0.42, 0.008)
        lay(s, ix, step(0.002, -0.002, core), '#8dffc8', lift=0.006, rough=0.1, glow=(0.1, 1.0, 0.6))
        lay(s, ix, step(0.05, 0, core) * step(-0.002, 0.004, core) * 0.35, '#0f5a3a', glow=(0.02, 0.35, 0.2))
    # Solder blobs and little lamps.
    for i, p in enumerate(spread(40, 11, 0.3)):
        if min(np.arccos(np.clip(p @ c, -1, 1)) for c in chips) > 0.23:
            ix, u, v = stamp(p, 0.07, i)
            b = box(u, v, 0.034, 0.018, 0.008)
            lay(s, ix, step(0.003, -0.002, b), ('#c9b26a', '#1d2a33', '#d85a3a')[i % 3], h=0.035, rough=0.3, metal=0, glow=(0, 0, 0))
            lay(s, ix, step(0.003, -0.002, b) * step(0.02, 0.023, np.abs(u)), '#e8edf0', metal=1)
    s.face = unit(chips[3] + np.array([0, 0.1, 0]))
    return s


def chronos():
    s = Skin()
    s.color = mix('#1a0f05', '#4a3010', np.clip(0.5 + fbm(D * 5, 4), 0, 1))
    s.h[:] = -0.05
    s.rough[:] = 0.5
    s.metal[:] = 0.8
    dark(s)
    s.glow += hexc('#00e5c0') * (0.28 * step(0.0, 0.5, fbm(D * 3 + 3, 3)))[..., None]
    g = rng(12)
    for i, p in enumerate(spread(26, 5, 0.15)):
        ix, *_ = gear(s, p, g.uniform(0.2, 0.3), 16, ('#e2a93a', '#b87a24', '#f0cf7a')[i % 3], -0.005 + 0.015 * (i % 2), g.uniform(0, TAU), 5, 0.24)
        m = s.h[ix] > -0.02
        s.glow[ix] = np.where(m[..., None], 0, s.glow[ix])
    # Clock faces, each telling another time.
    for i, p in enumerate(spread(8, 3)):
        R = 0.4
        ix, u, v = stamp(p, R * 1.25, i * 0.8)
        rr, a = np.hypot(u, v) / R, np.arctan2(u, v)
        lay(s, ix, step(1.16, 1.0, rr) * 0.6, '#120a03')
        lay(s, ix, step(1.03, 1.01, rr), '#ffcf55', h=0.055, rough=0.12, metal=1, glow=(0, 0, 0))
        s.h[ix] += (0.022 * gauss(rr - 0.94, 0.05)).astype(F)
        ivory = mix('#0b3f3a', '#0f6a60', np.clip(0.6 - rr * 0.6 + noise(D[ix] * 8) * 0.2, 0, 1))
        guil = np.sin(rr * 60 + np.sin(a * 12) * 1.4)
        lay(s, ix, step(0.87, 0.855, rr), ivory * (1 + 0.12 * guil)[..., None], h=0.032, rough=0.16, metal=0.3, glow=(0.0, 0.10, 0.085))
        k = np.abs(wrap(a * 12) / 12)
        bar = step(0.05, 0.035, k * rr) * step(0.62, 0.64, rr) * step(0.82, 0.8, rr)
        q = np.abs(wrap(a * 4) / 4)
        bar = np.maximum(bar, step(0.085, 0.07, q * rr) * step(0.56, 0.58, rr) * step(0.82, 0.8, rr))
        dot = step(0.014, 0.009, np.abs(wrap(a * 60) / 60) * rr) * step(0.02, 0.015, np.abs(rr - 0.845))
        lay(s, ix, np.maximum(bar, dot), '#9dfff0', lift=0.008, rough=0.2, glow=(0.0, 0.95, 0.8))
        for t, L, w in ((i * 1.7, 0.45, 0.055), (i * 3.1 + 1, 0.72, 0.036)):
            d, kk = seg(u / R, v / R, -0.12 * math.sin(t), -0.12 * math.cos(t), L * math.sin(t), L * math.cos(t))
            lay(s, ix, step(1, 0.8, d / (w * (1.15 - 0.8 * kk))), '#ffe59a', h=0.056, rough=0.12, metal=1, glow=(0.12, 0.09, 0.02))
        lay(s, ix, step(0.09, 0.08, rr), '#ffd566', h=0.07, metal=1, glow=(0, 0, 0))
    s.face = unit(spread(8, 3)[3])
    return s


# ---------- the Space Case ----------
def craters(s, sizes, seed, floor, rim, rays=0):
    g = rng(seed)
    for n, r0, r1 in sizes:
        for p in spread(n, seed + n, 0.35):
            r = g.uniform(r0, r1)
            ix, u, v = stamp(p, r * 2.3)
            q = np.hypot(u, v) / r + noise(D[ix] * 7 / max(r * 5, 0.5)) * 0.07
            deep = min(r * 0.32, 0.05)
            bowl = np.where(q < 1, (q * q - 1) * deep, 0) + deep * 0.55 * np.exp(-(((q - 1.04) / 0.2) ** 2))
            flat = step(1.3, 0.8, q)
            s.h[ix] = (s.h[ix] * (1 - flat * 0.7) + bowl).astype(F)
            lay(s, ix, step(1.0, 0.75, q) * 0.55, floor)
            lay(s, ix, gauss(q - 1.08, 0.14) * 0.6, rim)
            if r > 0.17:
                s.h[ix] += (gauss(q, 0.16) * deep * 0.7).astype(F)
                a = np.arctan2(v, u)
                ray = step(0.2, 0.9, noise(np.stack([np.cos(a) * 5, np.sin(a) * 5, a * 0 + r * 90], -1))) * step(2.3, 1.1, q) * step(1.0, 1.15, q)
                lay(s, ix, ray * rays, rim)


def moonrock():
    s = Skin()
    n = fbm(D * 2.6, 6)
    sea = step(0.02, 0.28, fbm(D * 1.4 + 6, 4))
    fine = noise(D * 38) * 0.5 + noise(D * 80) * 0.5
    s.color = mix('#7e7d84', '#c9c6c4', np.clip(0.5 + n * 0.8 + fine * 0.14, 0, 1))
    s.color = mix(s.color, '#54545e', sea * 0.75)
    s.h = n * 0.03 * (1 - sea * 0.6) + fine * 0.004
    s.rough[:] = 0.95
    craters(s, ((7, 0.2, 0.33), (26, 0.09, 0.16), (110, 0.035, 0.07), (380, 0.012, 0.03)), 3, '#5d5c66', '#e6e2dc', 0.55)
    s.face = (0.2, 0.4, 1)
    s.shade = 0.7
    return s


def redplanet():
    s = Skin()
    n = fbm(D * 2.2, 6)
    s.color = mix('#7a2a12', '#e0733a', np.clip(0.5 + n, 0, 1))
    s.color = mix(s.color, '#f6b27a', step(0.12, 0.5, fbm(D * 1.5 + 4, 5)) * 0.7)
    s.color = mix(s.color, '#43170f', step(0.16, 0.42, fbm(D * 1.8 + 12, 5)) * 0.65)
    dune = np.sin((D @ unit((0.4, 0.8, 0.5))) * 62 + noise(D * 4) * 5)
    sand = step(0.0, 0.3, fbm(D * 1.7 + 20, 3))
    s.h = n * 0.035 + dune * sand * 0.007 + noise(D * 40) * 0.003
    s.color *= (1 + dune * sand * 0.08)[..., None]
    s.rough[:] = 0.92
    craters(s, ((4, 0.17, 0.26), (22, 0.07, 0.13), (90, 0.025, 0.055)), 8, '#6a2512', '#f4ab78')
    # A canyon as long as a continent, with layered walls.
    al, be = polar((0.1, 0.98, 0.15))
    line = al - 1.42 - 0.13 * np.sin(be * 2 + 1) - noise(D * 3.4) * 0.17 - noise(D * 11) * 0.04
    wide = 0.075 * step(1.6, 0.9, np.abs(wrap(be + 1.4))) + 1e-4
    q = np.abs(line) / wide
    m = step(1.25, 0.9, q)
    wall = np.clip(q, 0, 1)
    s.color = mix(s.color, mix('#3a100a', '#c4562a', np.round(wall * 5) / 5), m)
    s.h = (s.h * (1 - m) + m * (-0.055 + 0.05 * np.round(wall * 5) / 5)).astype(F)
    s.color = mix(s.color, '#ffc890', gauss(q - 1.25, 0.2) * 0.4 * (wide > 0.03))
    # The big volcano, and ice at the poles.
    ix, u, v = stamp(unit((0.62, 0.62, 0.5)), 0.5)
    r = np.hypot(u, v) / 0.42 + noise(D[ix] * 5) * 0.06
    s.h[ix] += (0.085 * step(1, 0.15, r) - 0.05 * step(0.2, 0.14, r)).astype(F)
    lay(s, ix, step(1, 0.2, r) * 0.45, '#8c3416')
    for lat in (al, math.pi - al):
        e = 0.42 + noise(D * 5) * 0.12 + noise(D * 14) * 0.04 - lat
        s.put(step(0, 0.03, e), mix('#ffe9da', '#ffffff', step(0, 0.2, e)), rough=0.5)
        s.h += step(0, 0.06, e) * 0.014
    s.face = (0.15, 0.3, 1)
    return s


def ringworld():
    s = Skin()
    al, be = polar((0.32, 0.92, 0.22))
    z = np.cos(al)
    turb = noise(np.stack([np.cos(be) * 2.4, np.sin(be) * 2.4, z * 9], -1)) * 0.05 + noise(np.stack([np.cos(be) * 7, np.sin(be) * 7, z * 26], -1)) * 0.016
    y = z + turb * (1 - z * z)
    lat = np.linspace(-1, 1, 24)
    pal = ['#b98a5a', '#e8c594', '#f7e4c0', '#d99a5e', '#f3d6a4', '#a8643a', '#f0c488', '#fff0d2', '#c67a48', '#eab67a', '#fbe6c2', '#9c5a38', '#e4a868', '#fff3dc', '#cf8a55', '#f2cf9c', '#b46c40', '#f7dcae', '#e0a56a', '#fbe9c8', '#c0855a', '#e9c79a', '#a97a56', '#d8b48a']
    cols = np.stack([hexc(c) for c in pal])
    s.color = np.stack([np.interp(y, lat, cols[:, i]) for i in range(3)], -1).astype(F)
    thin = np.sin(y * 90 + noise(D * 3) * 2)
    s.color *= (1 + thin * 0.045)[..., None]
    curl = noise(np.stack([np.cos(be) * 9 + thin, np.sin(be) * 9, z * 30], -1))
    s.color = mix(s.color, '#fff6e2', step(0.25, 0.7, curl) * 0.45)
    s.rough[:] = 0.42
    s.h = thin * 0.003 + turb * 0.05
    # The great storm.
    for p, r, c0, c1 in (((0.05, -0.12, 1), 0.27, '#c23a1c', '#ff9a5a'), ((-0.8, 0.3, 0.5), 0.13, '#fff2da', '#e8b88a'), ((0.5, 0.35, -0.8), 0.16, '#fff2da', '#d08a5a')):
        ix, u, v = stamp(unit(p), r * 2)
        ex = D[ix] @ unit((0.32, 0.92, 0.22)) - unit(p) @ unit((0.32, 0.92, 0.22))
        wx = np.sqrt(np.maximum(u * u + v * v - ex * ex, 0)) * np.sign(D[ix] @ np.cross(unit((0.32, 0.92, 0.22)), unit(p)))
        q = np.hypot(wx / r, ex / (r * 0.6))
        a = np.arctan2(ex / 0.6, wx)
        sw = np.sin(a * 2 + np.log(q + 0.1) * 5 + noise(D[ix] * 8))
        lay(s, ix, step(1.25, 0.9, q), mix(c0, c1, np.clip(0.5 + sw * 0.4, 0, 1)))
        lay(s, ix, gauss(q - 1.08, 0.12) * 0.7, '#fff3dc')
        s.h[ix] += (step(1.1, 0.2, q) * 0.018 + sw * 0.004 * step(1.2, 0.8, q)).astype(F)
    # Its ring lies round it, in many thin bands with gaps.
    d = np.abs(z)
    r = d / 0.13
    m = step(1.02, 0.98, r)
    gap = step(0.35, 0.5, np.sin(r * 21) + 0.6 * np.sin(r * 47))
    grit = noise(np.stack([np.cos(be) * 60, np.sin(be) * 60, z * 160], -1))
    c = mix('#7a5a44', '#ffe9c6', np.clip(0.35 + gap * 0.5 + grit * 0.25, 0, 1))
    s.color = mix(s.color, s.color * 0.35, step(0.21, 0.13, d) * 0.8)
    s.put(m, c, h=0.1, rough=0.55)
    s.h += m * (0.02 * gap + grit * 0.008)
    s.face = (0.25, 0.25, 1)
    return s


def nebula():
    s = Skin()
    dark(s)
    q = D * 1.35
    w = np.stack([fbm(q + 1, 3), fbm(q + 5, 3), fbm(q + 9, 3)], -1)
    a = fbm(D * 1.6 + w * 2.2, 6)
    b = fbm(D * 1.9 + w[..., ::-1] * 2.4 + 14, 6)
    s.color = mix('#090322', '#2a1070', np.clip(0.5 + a, 0, 1))
    pink = step(0.0, 0.42, a)
    teal = step(0.03, 0.42, b)
    s.color = mix(s.color, '#ff2f86', pink * 0.9)
    s.color = mix(s.color, '#1fb4ff', teal * 0.75)
    s.color = mix(s.color, '#ffb26a', step(0.26, 0.5, a) * 0.85)
    s.color = mix(s.color, '#fff2d8', step(0.42, 0.62, a) * 0.9)
    lane = gauss(noise(D * 2.4 + w * 2) + noise(D * 7) * 0.2, 0.1)
    s.color = mix(s.color, '#0a0320', lane * 0.75)
    s.glow = s.color * (np.clip(pink * 0.8 + teal * 0.6, 0, 1) * (1 - lane * 0.8))[..., None]
    for n, seed, size in ((1100, 2, 0.0075), (46, 6, 0.022)):
        c, tint = starfield(n, seed, size)
        s.color = np.clip(s.color + tint * c[..., None], 0, 1)
        s.glow = np.clip(s.glow + tint * c[..., None], 0, 1)
    for p in spread(9, 4, 0.2):
        ix, u, v = stamp(p, 0.16)
        f = np.exp(-np.hypot(u, v) / 0.02) + 0.8 * (np.exp(-np.abs(u) / 0.004 - np.abs(v) / 0.045) + np.exp(-np.abs(v) / 0.004 - np.abs(u) / 0.045))
        s.glow[ix] = np.clip(s.glow[ix] + f[..., None], 0, 1)
        s.color[ix] = np.clip(s.color[ix] + f[..., None], 0, 1)
    s.rough[:] = 0.05
    s.shade = 0
    s.face = (0.2, 0.4, 1)
    return s


def eventhorizon():
    s = Skin()
    dark(s)
    axis = unit((0.18, 0.42, 0.89))
    al, be = polar(axis)
    s.color[:] = hexc('#05000d')
    s.rough[:] = 0.05
    c, tint = starfield(900, 4, 0.008)
    # Starlight is dragged into arcs round the hole.
    smear = noise(np.stack([al * 46, np.cos(be) * 1.6, np.sin(be) * 1.6], -1))
    arcs = step(0.35, 0.8, smear) * step(0.9, 1.1, al) * step(2.6, 1.6, al)
    s.color = mix(s.color, mix('#5a2aff', '#c9b4ff', np.clip(0.5 + noise(D * 3), 0, 1)), arcs * 0.7)
    s.glow = hexc('#7a4cff') * (arcs * 0.55)[..., None]
    s.glow = np.clip(s.glow + tint * (c * step(1.2, 1.6, al))[..., None], 0, 1)
    # The disc of fire spirals in: white at the brim, then gold, then red.
    r = (al - 0.42) / 0.72
    sw = be * 3 + 2.6 * np.log(np.clip(al, 0.05, 9)) * 3
    streak = noise(np.stack([al * 30, np.cos(be + al * 2.2) * 3, np.sin(be + al * 2.2) * 3], -1)) * 0.6 + 0.4 * np.sin(sw)
    body = step(0, 0.03, r) * np.exp(-np.clip(r, 0, 9) * 2.1)
    heat = np.clip(body * (1 + 0.55 * streak), 0, 1.3) * (r > 0)
    col = mix(mix('#7a0d00', '#ff6a00', np.clip(heat * 2.2, 0, 1)), '#fff3cf', step(0.5, 1.05, heat))
    s.color = mix(s.color, col, np.clip(heat * 1.8, 0, 1))
    s.glow = np.clip(s.glow * (1 - np.clip(heat, 0, 1))[..., None] + col * np.clip(heat * 1.5, 0, 1)[..., None], 0, 1)
    s.h = np.clip(heat, 0, 1) * 0.03 + streak * 0.008 * body
    # The hole itself, sunk in and quite black, with one thin ring of light.
    hole = step(0.42, 0.41, al)
    s.put(hole, '#000000', h=-0.055, rough=0.9)
    s.glow = mix(s.glow, (0.0, 0.0, 0.0), hole)
    ring = gauss(al - 0.445, 0.016)
    s.color = mix(s.color, '#ffffff', ring)
    s.glow = mix(s.glow, (1.0, 0.95, 0.82), ring)
    # At the far side a jet breaks out.
    far = math.pi - al
    jet = np.exp(-((far / 0.2) ** 2)) + 0.6 * step(0.3, 0.9, noise(np.stack([np.cos(be) * 5, np.sin(be) * 5, far * 2], -1))) * np.exp(-far * 2.6)
    s.color = mix(s.color, '#bfe4ff', np.clip(jet, 0, 1))
    s.glow = np.clip(s.glow + hexc('#6ab8ff') * (jet * 0.9)[..., None], 0, 1)
    s.shade = 0
    s.face = axis
    return s


# ---------- the Sakura Case ----------
def mochi():
    s = Skin()
    soft = fbm(D * 1.6, 3)
    flour = np.clip(0.5 + fbm(D * 9, 5) * 1.3, 0, 1)
    s.color = mix('#f29dbb', '#ffd3e0', np.clip(0.55 + soft * 0.8, 0, 1))
    s.color = mix(s.color, '#fffafa', step(0.45, 0.85, flour) * 0.75)
    s.h = soft * 0.03 + flour * 0.006 - 0.02 * gauss(near(spread(5, 3, 0.3), 0.7)[0], 0.28)
    s.rough = (0.55 + 0.35 * flour).astype(F)
    # A pickled cherry leaf is folded round it.
    axis = unit((0.05, -0.1, 1))
    a, x, y = frame(axis)
    yaw = np.arctan2(D[..., 0], D[..., 2])
    lat = np.arcsin(np.clip(Y, -1, 1))
    run = yaw / 2.6
    wide = 0.62 * np.sqrt(np.clip(1 - run * run, 0, 1)) + 0.02
    ragged = 0.02 * np.abs(((yaw * 13) % 1) * 2 - 1)
    e = (wide - ragged) - np.abs(lat + 0.12)
    inside = step(0, 0.012, e) * (np.abs(run) < 1)
    vein = np.abs(((yaw * 3.2 - np.abs(lat + 0.12) * 1.6) % 1) - 0.5)
    net = noise(D * 17)
    c = mix('#3c6a26', '#7fa644', np.clip(0.5 + net * 0.5 + fbm(D * 4, 3) * 0.5, 0, 1))
    c = mix(c, '#c4d68a', np.maximum(gauss(lat + 0.12, 0.022), gauss(vein, 0.035) * 0.75))
    s.color = mix(s.color, '#b8607e', step(-0.05, 0, e) * (np.abs(run) < 1) * 0.5)
    s.put(inside, c, h=0.045, rough=0.32)
    s.h += inside * (0.018 * gauss(lat + 0.12, 0.03) + 0.01 * gauss(vein, 0.05) + net * 0.004)
    flower(s, unit((0.12, 0.62, 0.8)), 0.36, ('#e8437f', '#ffd9e8', '#ffb3cc'), 0.4, top=0.045)
    s.face = (0.25, 0.35, 1)
    return s


def temari():
    s = Skin()
    thread = np.sin(D[..., 1] * 260 + noise(D * 3) * 2)
    s.color = mix('#7c0f1c', '#c2202e', np.clip(0.5 + thread * 0.3 + noise(D * 8) * 0.3, 0, 1))
    s.h = thread * 0.003
    s.rough[:] = 0.5
    # Twelve chrysanthemums of silk, on the corners of an icosahedron.
    g = (1 + 5**0.5) / 2
    corners = [unit(p) for p in ((0, 1, g), (0, -1, g), (0, 1, -g), (0, -1, -g), (1, g, 0), (-1, g, 0), (1, -g, 0), (-1, -g, 0), (g, 0, 1), (g, 0, -1), (-g, 0, 1), (-g, 0, -1))]
    sets = (('#ffe9b0', '#f0b429', '#e8743a', '#fff6e0'), ('#e4f7ff', '#6fc4e8', '#2b6fb8', '#fff6e0'), ('#ffe0ee', '#ff8fb8', '#d83a78', '#fff6e0'))
    for i, p in enumerate(corners):
        ix, u, v = stamp(p, 0.62, i * 0.4)
        rr, a = np.hypot(u, v), np.arctan2(v, u)
        k = np.abs(wrap(a * 10)) / math.pi  # zigzag
        z = rr / (0.5 + 0.0 * a) + 0.27 * k
        m = step(0.98, 0.965, z)
        band = np.clip(np.floor(z * 8), 0, 7).astype(int)
        f = (z * 8) % 1
        c = np.stack([hexc(sets[i % 3][(b + 1) % 4]) for b in range(8)])[band]
        fib = np.sin(z * 210)
        c = c * (0.86 + 0.14 * dome(2 * f - 1) + 0.05 * fib)[..., None]
        lay(s, ix, step(1.08, 0.98, z) * 0.6, '#3a050d')
        lay(s, ix, m, c, h=0.03, rough=0.34)
        s.h[ix] += (m * (0.018 * dome(2 * f - 1) + 0.0025 * fib)).astype(F)
        s.color[ix] = mix(s.color[ix], '#4a0a14', gauss(f, 0.05) * m * 0.55)
        lay(s, ix, step(0.07, 0.062, rr), '#ffd34d', h=0.075, rough=0.3)
    # Gold thread is laid along the edges between them.
    paths = [(p, unit(p + q), q) for i, p in enumerate(corners) for q in corners[i + 1 :] if p @ q > 0.4]
    d = np.full((H, W), 9.0, F)
    for p, _, q in paths:
        n = unit(np.cross(p, q))
        m = unit(p + q)
        off = np.abs(np.arcsin(np.clip(D @ n, -1, 1)))
        d = np.where((D @ m > 0.955), np.minimum(d, off), d)
    s.put(step(0.017, 0.011, d) * (s.h < 0.02), '#ffcf52', rough=0.25, metal=0.8)
    s.h += step(0.017, 0.005, d) * 0.012 * (s.h < 0.02)
    s.face = unit(corners[0] + corners[8] * 0.5)
    return s


def koi():
    s = Skin()
    e, x, y, num, al = scales((0.15, 0.98, 0.1), 19)
    rnd = rng(3).random(1024).astype(F)[num]
    tip = np.clip((y + 0.1) / 0.68, 0, 1)
    blot = fbm(D * 1.25 + 2, 4) + (rnd - 0.5) * 0.06
    red = step(0.02, 0.06, blot)
    ink = step(0.26, 0.3, fbm(D * 1.7 + 21, 4) + (rnd - 0.5) * 0.06)
    c = mix('#eadfd6', '#fffdfa', rnd)
    c = mix(c, mix('#d3260a', '#ff7430', np.clip(tip * 0.8 + rnd * 0.25, 0, 1)), red)
    c = mix(c, '#1b1c26', ink)
    rays = np.sin(np.arctan2(x, y + 0.75) * 40) * 0.5 + 0.5
    s.color = c * (0.86 + 0.22 * tip - 0.04 * rays)[..., None]
    s.color = mix(s.color, '#7a4a3a', step(0.05, 0.0, e) * 0.5)
    s.color = mix(s.color, '#ffe9c4', np.exp(-(((e - 0.085) / 0.03) ** 2)) * 0.55 * (1 - ink * 0.6))
    s.h = (0.01 + 0.055 * tip * step(0, 0.09, e) + rays * 0.002).astype(F)
    s.rough = (0.12 + 0.12 * rnd).astype(F)
    s.metal[:] = 0.22
    drops(s, 14, 6, (0.02, 0.045))
    s.face = (0.2, 0.35, 1)
    return s


def lantern():
    s = Skin()
    dark(s)
    al = np.arccos(np.clip(Y, -1, 1))
    t = np.arctan2(D[..., 2], D[..., 0])
    n = 13
    x = Y * 0.5 + 0.5
    f = (x * n) % 1
    puff = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1))
    fibre = noise(D * (16, 60, 16)) * 0.5 + noise(D * 30) * 0.5
    crease = np.sin(t * 60 + noise(D * 5) * 3)
    paper = mix('#f2502a', '#ffa04a', np.clip(0.35 + puff * 0.5 + fibre * 0.18, 0, 1))
    s.color = paper
    s.h = puff * 0.05 - 0.015 + crease * 0.003 * puff + fibre * 0.003
    s.rough[:] = 0.72
    rib = step(0.93, 0.98, np.abs(2 * f - 1))
    s.color = mix(s.color, '#8a4a20', rib * 0.8)
    warm = np.clip(1 - np.abs(Y) * 0.75, 0, 1) ** 1.3
    s.glow = mix('#ff5a1a', '#ffd070', warm) * (0.8 * warm * (0.55 + 0.45 * puff) * (1 - rib * 0.7) * (1 + fibre * 0.25))[..., None]

    # A crane's worth of brushwork: blossom branches and the moon, inked on the paper.
    ink = np.zeros((H, W), F)
    for sgn in (0, math.pi):
        c = np.array([math.sin(sgn + 0.2), 0.12, math.cos(sgn + 0.2)])
        ix, u, v = stamp(unit(c), 0.5)
        lay(s, ix, step(0.4, 0.39, np.hypot(u, v)), mix('#fff2cf', '#ffe09a', step(0.1, 0.4, np.hypot(u, v))), glow=(1.0, 0.86, 0.5))
    paths = []
    for sgn in (0, math.pi):
        def at(a, b):
            a += sgn + 0.2
            return (math.sin(a) * math.cos(b), math.sin(b), math.cos(a) * math.cos(b))
        paths += [[at(-0.9, -0.5), at(-0.5, -0.32), at(-0.15, -0.2), at(0.2, 0.06), at(0.5, 0.22), at(0.75, 0.5)],
                  [at(-0.15, -0.2), at(-0.02, 0.1), at(-0.12, 0.36), at(0.02, 0.55)],
                  [at(0.2, 0.06), at(0.45, -0.04), at(0.78, -0.02)]]
    keep = s.h.copy()
    tubes(s, paths, 0.034, '#1d0f12', top=0.0, rough=0.6, glow=(0.02, 0.0, 0.0))
    s.h = keep
    g = rng(3)
    for path in paths:
        for p in path[1:]:
            q = unit(np.array(p) + g.normal(size=3) * 0.06)
            h = s.h.copy()
            ix, m = flower(s, q, g.uniform(0.085, 0.13), ('#ff5f9a', '#fff0f5', '#fff0c0'), g.uniform(0, TAU), top=0.006)
            s.glow[ix] = mix(s.glow[ix], (0.95, 0.55, 0.6), m)
            s.h = h + (s.h - h) * 0.25
    # Black lacquered hoops with gold, top and bottom, and an opening where the light gets out.
    for c in (al, math.pi - al):
        s.put(step(0.44, 0.43, c), '#140d10', h=0.055, rough=0.12)
        s.color = mix(s.color, '#ffc94d', step(0.02, 0.014, np.abs(c - 0.39)))
        s.metal = np.maximum(s.metal, step(0.02, 0.014, np.abs(c - 0.39))).astype(F)
        s.glow = mix(s.glow, (0.0, 0.0, 0.0), step(0.44, 0.43, c))
        o = step(0.26, 0.25, c)
        s.put(o, '#ffe6a0', h=-0.04, rough=0.6)
        s.glow = mix(s.glow, (1.0, 0.78, 0.38), o * (0.6 + 0.4 * step(0.26, 0, c)))
    s.face = (0.2, 0.15, 1)
    return s


def kintsugi():
    s = Skin()
    # Tenmoku glaze: black, breaking to rust and blue where it ran.
    run = noise(D * (7, 1.6, 7) + noise(D * 2)[..., None] * 0.8)
    s.color = mix('#0d1218', '#1f3440', np.clip(0.5 + fbm(D * 2, 4), 0, 1))
    s.color = mix(s.color, '#3f6f86', step(0.2, 0.7, run) * 0.6)
    s.color = mix(s.color, '#7a4322', step(0.35, 0.8, noise(D * (9, 2, 9) + 6)) * 0.45)
    oil, _ = near(spread(900, 3, 0.09), 0.05)
    s.color = mix(s.color, '#8fb8c4', gauss(oil, 0.008) * 0.6)
    s.rough[:] = 0.07
    s.h = fbm(D * 2.4, 3) * 0.014
    # A hand painted white crane-blossom band shows on some shards.
    f1, f2, who = cells(spread(19, 7, 0.4))
    n = noise(D * 5) * 0.05 + noise(D * 13) * 0.016
    gap = f2 - f1 + n
    odd = np.isin(who, (2, 7, 11, 15))
    waves = np.sin(near(spread(240, 2), 0.16)[0] * 95)
    pale = mix('#f4efe2', '#2a5d9c', step(0.35, 0.6, waves))
    s.color = np.where(odd[..., None], pale, s.color)
    s.h += np.array(rng(4).uniform(-0.012, 0.012, 19), F)[who]
    vein = 0.052 + 0.02 * noise(D * 4 + 3)
    g = step(1.0, 0.85, np.abs(gap) / vein)
    s.color = mix(s.color, '#000000', step(1.35, 1.0, np.abs(gap) / vein) * 0.5)
    s.put(g, mix('#e09a1c', '#fff0a0', np.clip(0.55 + noise(D * 12) * 0.6, 0, 1)), rough=0.16, metal=1)
    s.h += g * (0.035 * dome(np.clip(np.abs(gap) / vein, 0, 1)) + noise(D * 18) * 0.005)
    # Drops of gold where the cracks meet, and a dusting beside them.
    dust = (rng(6).random((H, W)) > 0.985) * step(0.2, 0.06, np.abs(gap))
    s.color = mix(s.color, '#ffd257', dust.astype(F) * 0.9)
    s.face = (0.2, 0.4, 1)
    s.shade = 0.3
    return s


def hanami():
    s = Skin()
    dark(s)
    s.color = mix('#d8407f', '#ff9cc4', np.clip(0.5 + fbm(D * 3, 4), 0, 1))
    s.h[:] = -0.045
    s.rough[:] = 0.6
    s.glow += hexc('#ff3f8a') * 0.38
    g = rng(5)
    # Blossoms in three depths, until hardly any light gets through.
    for layer, (n, r0, r1, top) in enumerate(((60, 0.2, 0.26, 0.012), (46, 0.21, 0.29, 0.04), (26, 0.24, 0.33, 0.07))):
        for i, p in enumerate(spread(n, 3 + layer * 5, 0.1)):
            r = g.uniform(r0, r1)
            ix, u, v = stamp(p, r * 1.05)
            pal = (('#ff6fa8', '#ffe3ef', '#ffd9a0'), ('#ff8fbd', '#fff4f9', '#ffe08a'), ('#f2568f', '#ffc7dc', '#ffd9a0'))[(i + layer) % 3]
            keep = s.h[ix].copy()
            s.h[ix] = np.where(np.hypot(u, v) < r, top - 0.045 + 0.0 * keep, keep)
            jx, m = flower(s, p, r, pal, g.uniform(0, TAU), top=0.055)
            full = np.zeros((H, W), F)
            full[jx] = m
            s.h[ix] = np.where(full[ix] > 0.05, s.h[ix], keep)
            s.glow[jx] = mix(s.glow[jx], hexc(pal[0]) * (0.05 + 0.05 * layer), m)
    gx = (s.color[..., 0] > 0.95) & (s.color[..., 2] < 0.45) & (s.color[..., 1] > 0.7)
    s.glow = np.where(gx[..., None], np.array([0.75, 0.55, 0.16], F), s.glow)
    s.face = (0.2, 0.4, 1)
    return s


SKINS = {f.__name__: f for f in (
    beach, dotty, melon, eight, half, galaxy, rainbow, swirl, gold, frost,
    clover, ladybug, sunflower, honeycomb, gaia,
    gumdrop, licorice, jawbreaker, sprinklebomb, caramel, sugarnova,
    snowball, glacier, icicle, aurora, diamonddust, absolutezero,
    brass, cogwork, circuit, chronos,
    moonrock, redplanet, ringworld, nebula, eventhorizon,
    mochi, temari, koi, lantern, kintsugi, hanami,
)}
SKINS['rivet'] = rivet_skin

if __name__ == '__main__':
    names = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    cs.SKINS = SKINS
    if os.environ.get('SKIN_OUT'):
        cs.OUT = os.environ['SKIN_OUT']
    os.makedirs(cs.OUT, exist_ok=True)
    for name in names or SKINS:
        try:
            cs.bake(name)
            print('baked', name)
        except Exception:
            import traceback

            print('FAILED', name)
            traceback.print_exc()

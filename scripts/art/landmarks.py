"""
Models the big pieces and the machines that stand on the holes (docs/PROGRESS.md):

    blender --background --python scripts/art/landmarks.py -- <out.glb> [name ...]

The names start with set_ (scripts/build-props.ts makes no lighter copy of those). Sizes are the
game's own (shared/src/sim/obstacles.ts): x is towards the back of the hole, y is across, z is up.
"""
import math
import os
import sys

import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import TAU, Model, T, box, clean, cyl, export, fbm, ico, lathe, lumpy, mix, plate, push, ring, smooth, tube  # noqa: E402
from props import bolt, reduce, rock_shape  # noqa: E402

PI = math.pi
grey = lambda m, k=0.35: mix('#ffffff', '#8d8a90', m.r.random() * k)


def curved(r0, r1, a0, a1, z0, z1, thick, n=2):
    """A block of a round wall: from angle a0 to a1, r0 at its foot and r1 at its head."""
    bm = bmesh.new()
    rows = []
    for z, r in ((z0, r0), (z1, r1)):
        rows.append([[bm.verts.new((q * math.cos(a0 + (a1 - a0) * i / n), q * math.sin(a0 + (a1 - a0) * i / n), z)) for i in range(n + 1)] for q in (r, r - thick)])
    (o0, i0), (o1, i1) = rows
    for i in range(n):
        bm.faces.new((o0[i], o0[i + 1], o1[i + 1], o1[i]))
        bm.faces.new((i0[i + 1], i0[i], i1[i], i1[i + 1]))
        bm.faces.new((o1[i], o1[i + 1], i1[i + 1], i1[i]))
        bm.faces.new((o0[i + 1], o0[i], i0[i], i0[i + 1]))
    bm.faces.new((o0[0], o1[0], i1[0], i0[0]))
    bm.faces.new((o0[n], i0[n], i1[n], o1[n]))
    return bm


def drum(m, r0, r1, z0, z1, courses, n, mat, color, thick=0.07, bevel=0.014):
    """A round wall of staggered blocks."""
    R = (lambda z: r0 + (r1 - r0) * (z - z0) / (z1 - z0))
    h = (z1 - z0) / courses
    gap = 0.006
    for c in range(courses):
        lo, hi = z0 + c * h + gap, z0 + (c + 1) * h - gap
        g = gap / R(lo)
        for k in range(n):
            a = (k + (c % 2) * 0.5) * TAU / n
            out = m.r.random() * 0.012
            m.add(curved(R(lo) + out, R(hi) + out, a + g, a + TAU / n - g, lo, hi, thick), mat, color(a, (lo + hi) / 2), bevel=bevel, seg=1)
    m.add(lathe([(R(z0 + (z1 - z0) * i / 6) - 0.022, z0 + (z1 - z0) * i / 6) for i in range(7)], 24, False), mat, '#6b6660')


def cone_roof(m, R, H, z, rows, mat, color, flare=0.12, n0=22):
    """A pointed roof of overlapping shingles, turning out a little at the eaves."""
    prof = lambda t: R * (1 - t) + flare * R * max(0, 1 - t * 3) ** 2
    m.add(lathe([(prof(0) - 0.03, z), (prof(0.12) - 0.02, z + H * 0.12), (prof(0.5) - 0.02, z + H * 0.5), (0.0, z + H * 0.985)], 20), mat, '#5f5a5e')
    for row in range(rows):
        t0, t1 = row / rows * 0.94, min(1, (row + 1.45) / rows * 0.94)
        n = max(6, round(n0 * (1 - t0 * 0.82)))
        for k in range(n):
            a = (k + (row % 2) * 0.5) * TAU / n
            w = TAU / n * 0.47
            lift = 0.012 + m.r.random() * 0.012
            bm = bmesh.new()
            ps = []
            for t, l, s in ((t0, lift + 0.016, 1.0), (t0 + (t1 - t0) * 0.5, lift * 0.5 + 0.012, 1.0), (t1, 0.0, 0.9)):
                for q in (-1, 0, 1):
                    rr = prof(t) + l
                    dz = -0.02 * (1 - abs(q)) * R if t == t0 else 0
                    ps.append((Vector((rr * math.cos(a + q * w * s), rr * math.sin(a + q * w * s), z + H * t + dz)), Vector((math.cos(a), math.sin(a), 0.5)).normalized()))
            top = [bm.verts.new(p) for p, _ in ps]
            low = [bm.verts.new(p - q * 0.026) for p, q in ps]
            for i in range(2):
                for j in range(2):
                    v = i * 3 + j
                    bm.faces.new((top[v], top[v + 1], top[v + 4], top[v + 3]))
            for i, j in ((0, 1), (1, 2), (2, 5), (5, 8), (3, 0), (6, 3)):
                bm.faces.new((top[j], top[i], low[i], low[j]))
            m.add(bm, mat, color(a, t0), sharp=0.5)


def set_tower(seed):
    """A castle tower: its foot is at 0 and the top of its wall at 2.3; the tee is at -x."""
    m = Model('set_tower', seed)
    r = m.r
    top = 2.3
    m.add(lathe([(0.93, -0.35), (0.93, 0.05), (0.87, 0.12), (0.84, 0.16), (0.7, 0.16)], 28), 'wall_tint', '#bdb6ae')

    drum(m, 0.8, 0.765, 0.14, top, 9, 13, 'wall_tint', lambda a, z: mix(grey(m), '#77716c', smooth(0.7, 0.1, z) * 0.45))
    # Arrow slits.
    for z in (1.22, 1.8):
        m.add(box(0.05, 0.2, 0.44), 'trim_tint', '#ffffff', T(-0.785, 0, z), bevel=0.018)
        m.add(box(0.02, 0.075, 0.32), 'dark', '#15121c', T(-0.808, 0, z))
        m.add(box(0.02, 0.15, 0.06), 'dark', '#15121c', T(-0.808, 0, z + 0.02))
    # Corbels carrying the crown.
    n = 16
    for k in range(n):
        a = k * TAU / n
        A = T(rz=a)
        m.add(box(0.14, 0.09, 0.09), 'wall_tint', grey(m, 0.2), A @ T(0.8, 0, top - 0.1), bevel=0.02)
        m.add(box(0.19, 0.1, 0.08), 'wall_tint', grey(m, 0.2), A @ T(0.815, 0, top - 0.015), bevel=0.02)
    m.add(lathe([(0.7, top + 0.02), (0.93, top + 0.02), (0.955, top + 0.045), (0.955, top + 0.1), (0.93, top + 0.13), (0.7, top + 0.13)], 32, False), 'trim_tint', '#ffffff')
    drum(m, 0.92, 0.92, top + 0.13, top + 0.25, 1, 16, 'wall_tint', lambda a, z: grey(m), thick=0.13)
    for k in range(10):
        A = T(rz=(k + 0.5) * TAU / 10)
        m.add(curved(0.925, 0.925, -0.17, 0.17, top + 0.25, top + 0.42, 0.14), 'wall_tint', grey(m), A, bevel=0.018)
        m.add(curved(0.95, 0.935, -0.195, 0.195, top + 0.42, top + 0.475, 0.19), 'trim_tint', '#ffffff', A, bevel=0.016)
    m.add(cyl(0.8, 0.8, 0.03, 24), 'wall_tint', '#8a847e', T(0, 0, top + 0.13))
    # The turret inside it, and its roof.
    drum(m, 0.6, 0.6, top + 0.14, top + 0.62, 3, 10, 'wall_tint', lambda a, z: grey(m), thick=0.08)
    m.add(lathe([(0.5, top + 0.6), (0.65, top + 0.6), (0.68, top + 0.63), (0.68, top + 0.67), (0.5, top + 0.67)], 28, False), 'trim_tint', '#ffffff')
    tone = lambda a, t: mix(mix('#ffffff', '#9c929a', r.random() * 0.55), '#ffd9b8', r.random() * 0.2)
    cone_roof(m, 0.72, 1.35, top + 0.64, 8, 'roof_tint', tone, n0=21)
    m.add(lathe([(0.07, 0), (0.075, 0.03), (0.04, 0.07), (0.03, 0.1), (0.065, 0.14), (0.07, 0.17), (0.055, 0.21), (0.016, 0.25), (0.014, 0.78), (0.035, 0.8), (0.035, 0.83), (0, 0.87)], 14), 'brass', '#f0bd55', T(0, 0, top + 1.93))
    # A window in the turret, lit.
    for a in (PI, PI / 2, -PI / 2):
        A = T(rz=a)
        m.add(box(0.05, 0.22, 0.26), 'trim_tint', '#ffffff', A @ T(0.6, 0, top + 0.42), bevel=0.015)
        m.add(box(0.02, 0.13, 0.17), 'lamp', '#ffcf7a', A @ T(0.622, 0, top + 0.42))
        m.add(box(0.024, 0.016, 0.17), 'trim_tint', '#ffffff', A @ T(0.626, 0, top + 0.42))
    # Ivy up one side.
    for k in range(46):
        t = r.random()
        a = 2.2 + math.sin(t * 7) * 0.22 + r.uniform(-0.2, 0.2) * (1.2 - t)
        z = 0.1 + t * 1.75
        bm = lathe([(0.052, 0), (0.03, 0.02), (0, 0.03)], 5)
        m.add(bm, 'leafy', mix('#3f7a2e', '#8fbe4a', r.random()), T(0.815 * math.cos(a), 0.815 * math.sin(a), z) @ T(rz=a, ry=PI / 2 - 0.4 + r.random() * 0.5) @ T(rz=r.random() * 6, s=(1.3, 0.9, 1)))
    return m.build(reach=0.35)


def set_pennant(seed):
    m = Model('set_pennant', seed)
    bm = bmesh.new()
    n = 10
    rows = []
    for i in range(n + 1):
        t = i / n
        w = 0.13 * (1 - 0.55 * t)
        y = 0.045 * math.sin(t * 7) * t
        cut = 0.1 if i == n else 0
        rows.append([bm.verts.new((0.5 * t - (cut if q == 0 else 0), y + e * 0.008, q * w)) for e in (-1, 1) for q in (-1, 0, 1)])
    for a, b in zip(rows, rows[1:]):
        for lo, hi, j in ((0, 1, 1), (1, 2, 1), (3, 4, 0), (4, 5, 0)):
            q = (a[lo], a[hi], b[hi], b[lo])
            bm.faces.new(q if j else q[::-1])
        for j in (0, 2):
            bm.faces.new((a[j], b[j], b[j + 3], a[j + 3]))
    m.add(bm, 'cloth_tint', lambda p, n_: mix('#ffffff', '#d9d0cc', 0.5 + 0.5 * math.sin(p.x * 14)), sharp=1.2)
    return m.build(ground=False, reach=0.1)


def set_battlement(seed):
    """The wall walk over the gate: 2 long (across), 0.82 deep, standing at 0."""
    m = Model('set_battlement', seed)
    n = 7
    m.add(box(0.86, 2.02, 0.09), 'trim_tint', '#ffffff', T(0, 0, 0.0), bevel=0.02)
    for sx in (-1, 1):
        for k in range(n):
            w = 2.0 / n
            y = -1 + w * (k + 0.5)
            m.add(box(0.15, w - 0.01, 0.12), 'wall_tint', grey(m), T(sx * 0.34, y, 0.1), bevel=0.016)
            if k % 2 == 0:
                m.add(box(0.15, w - 0.03, 0.15), 'wall_tint', grey(m), T(sx * 0.34, y, 0.235), bevel=0.018)
                m.add(box(0.2, w + 0.01, 0.045), 'trim_tint', '#ffffff', T(sx * 0.34, y, 0.33), bevel=0.014)
    # The keystone and its shield, on the side the tee sees.
    pts = [(-0.21, 0.2), (0.21, 0.2), (0.21, -0.02), (0.15, -0.16), (0, -0.28), (-0.15, -0.16), (-0.21, -0.02)]
    F = T(-0.44, 0, -0.22, rz=-PI / 2, rx=0) @ T(rx=PI / 2)
    m.add(plate([(x * 1.18, y * 1.15) for x, y in pts], 0.05), 'brass', '#f0bd55', F, bevel=0.012)
    m.add(plate(pts, 0.075), 'cloth_tint', '#ffffff', F, bevel=0.012)
    star = [(math.sin(i * PI / 5) * (0.12 if i % 2 == 0 else 0.052), math.cos(i * PI / 5) * (0.12 if i % 2 == 0 else 0.052) + 0.0) for i in range(10)]
    m.add(plate(star, 0.1), 'brass', '#ffd77a', F, bevel=0.01)
    return m.build(ground=False, reach=0.3)


def set_lighthouse(seed):
    """From the rocks at 0.95 up to the ball on its roof at 5; the tee is at -x."""
    m = Model('set_lighthouse', seed)
    r = m.r
    z0, z1 = 0.95, 3.62
    R = lambda z: 0.6 + 0.32 * ((z1 - z) / (z1 - z0)) ** 1.45
    m.add(lathe([(1.03, 0.86), (1.03, 0.98), (0.99, 1.03), (0.9, 1.03)], 32), 'wall', '#c9c1b2')
    band = lambda z: int((z - z0) / (z1 - z0) * 5 * 0.9999)
    N = 15
    h = (z1 - z0) / N
    for c in range(N):
        lo, hi = z0 + 0.06 + c * h * 0.977 + 0.003, z0 + 0.06 + (c + 1) * h * 0.977 - 0.003
        mat = 'tower_b_tint' if band((lo + hi) / 2) % 2 else 'tower_a_tint'
        n = 14
        for k in range(n):
            a = (k + (c % 2) * 0.5) * TAU / n
            g = 0.003 / R(lo)
            m.add(curved(R(lo), R(hi), a + g, a + TAU / n - g, lo, hi, 0.05), mat, mix(mix('#ffffff', '#cfc8c2', r.random() * 0.5), '#9a8f80', smooth(1.6, 0.95, lo) * 0.5), bevel=0.008, seg=1)
    m.add(lathe([(R(z0 + (z1 - z0) * i / 8) - 0.012, z0 + (z1 - z0) * i / 8) for i in range(9)], 28, False), 'tower_a_tint', '#b0a89e')
    # The gallery on its brackets.
    for k in range(12):
        A = T(rz=(k + 0.5) * TAU / 12)
        m.add(plate([(0.58, 3.66), (0.86, 3.66), (0.84, 3.6), (0.7, 3.5), (0.62, 3.36), (0.58, 3.36)], 0.05), 'iron', '#59545a', A @ T(rx=PI / 2), bevel=0.008, seg=1)
    m.add(lathe([(0.5, 3.64), (0.86, 3.64), (0.9, 3.665), (0.9, 3.72), (0.87, 3.745), (0.5, 3.745)], 40, False), 'trim_tint', '#ffffff')
    for k in range(16):
        a = k * TAU / 16
        m.add(lathe([(0.02, 0), (0.012, 0.03), (0.012, 0.14), (0.02, 0.16), (0.012, 0.18), (0.012, 0.31), (0.022, 0.325), (0.018, 0.35), (0, 0.36)], 6), 'iron', '#4f4b55', T(0.84 * math.cos(a), 0.84 * math.sin(a), 3.74))
    for z in (3.87, 3.97, 4.07):
        m.add(ring(0.84, 0.016 if z > 4 else 0.009, 40, 6), 'iron', '#4f4b55', T(0, 0, z))
    # The lantern room.
    m.add(lathe([(0.44, 3.74), (0.47, 3.76), (0.47, 3.84), (0.44, 3.86), (0.3, 3.86)], 32, False), 'trim_tint', '#ffffff')
    for k in range(10):
        a = k * TAU / 10
        m.add(box(0.028, 0.03, 0.5), 'iron', '#4f4b55', T(0.43 * math.cos(a), 0.43 * math.sin(a), 4.1, rz=a), bevel=0.006, seg=1)
    m.add(ring(0.43, 0.013, 32, 6), 'iron', '#4f4b55', T(0, 0, 4.1))
    # The great lamp: ribs of glass.
    prof = []
    for i in range(13):
        t = i / 12
        prof += [((0.13 + 0.1 * math.sin(t * PI)) * (1.0 if i % 2 else 0.86), 3.9 + t * 0.4)]
    m.add(lathe([(0, 3.88), *prof, (0, 4.32)], 20), 'lamp_tint', '#ffffff')
    m.add(lathe([(0.12, 3.84), (0.16, 3.9), (0.1, 3.92)], 16), 'brass', '#e8b85a')
    m.add(lathe([(0.3, 4.33), (0.5, 4.33), (0.53, 4.36), (0.53, 4.41), (0.48, 4.43), (0.3, 4.43)], 36, False), 'trim_tint', '#ffffff')
    cone_roof(m, 0.54, 0.52, 4.4, 5, 'roof_tint', lambda a, t: mix('#ffffff', '#a59ca4', r.random() * 0.5), n0=20)
    m.add(lathe([(0.075, 4.86), (0.05, 4.9), (0.045, 4.94), (0.09, 4.99), (0.095, 5.04), (0.07, 5.1), (0.02, 5.14), (0.012, 5.42), (0, 5.44)], 14), 'brass', '#f0bd55')
    # Door and steps, and two windows with little hoods.
    F = T(-0.9, 0, 0)
    arch = [(-0.17, 0), (0.17, 0), (0.17, 0.36)] + [(0.17 * math.cos(a), 0.36 + 0.17 * math.sin(a)) for a in [i * PI / 8 for i in range(1, 8)]] + [(-0.17, 0.36)]
    big = [(x * 1.35, y * 1.1 if y > 0 else y) for x, y in arch]
    D = T(-0.885, 0, 1.0, rz=-PI / 2, ry=0) @ T(rx=PI / 2 - 0.12)
    m.add(plate(big, 0.1), 'trim_tint', '#ffffff', D, bevel=0.015)
    m.add(plate(arch, 0.13), 'timber_y', lambda p, n: mix('#7b4d2b', '#a9713f', 0.5 + 0.5 * math.sin(p.y * 55)), D, bevel=0.008)
    m.add(ico(0.022, 1), 'brass', '#f0bd55', T(-0.945, 0.09, 1.25))
    for k in range(3):
        m.add(box(0.16, 0.5 + k * 0.1, 0.07), 'wall', '#c9c1b2', T(-0.99 - k * 0.1, 0, 1.0 - k * 0.065), bevel=0.016)
    for z, a in ((2.15, PI), (2.95, PI), (2.55, PI / 2), (2.55, -PI / 2), (2.15, 0), (3.0, 0)):
        A = T(rz=a)
        q = R(z)
        m.add(box(0.07, 0.24, 0.34), 'trim_tint', '#ffffff', A @ T(q - 0.005, 0, z), bevel=0.016)
        m.add(box(0.03, 0.15, 0.24), 'lamp', '#ffcf7a', A @ T(q + 0.022, 0, z))
        m.add(box(0.034, 0.018, 0.24), 'trim_tint', '#ffffff', A @ T(q + 0.026, 0, z))
        m.add(box(0.034, 0.15, 0.018), 'trim_tint', '#ffffff', A @ T(q + 0.026, 0, z))
        m.add(box(0.14, 0.32, 0.04), 'trim_tint', '#ffffff', A @ T(q + 0.03, 0, z + 0.2, ry=0.3), bevel=0.012)
    # A lifebelt by the door.
    B = T(rz=PI + 0.5) @ T(0.875, 0, 1.45, ry=PI / 2 - 0.13)
    m.add(ring(0.12, 0.036, 24, 8), 'painted', lambda p, n: '#ffffff', B)
    for k in range(4):
        m.add(curved(0.165, 0.165, -0.25, 0.25, -0.042, 0.042, 0.09, 4), 'painted', '#e0503c', B @ T(rz=k * PI / 2 + 0.4), bevel=0.008, seg=1)
    # The rocks it stands on.
    for k in range(13):
        a = k * TAU / 13 + r.uniform(-0.1, 0.1)
        if abs((a - PI + PI) % TAU - PI) < 0.33:
            continue
        s = r.uniform(0.2, 0.34)
        bm = rock_shape(40 + k, (s, s * 0.9, s * 0.75), 12, sub=3)
        reduce(bm, 130)
        d = r.uniform(0.98, 1.12)
        m.add(bm, 'rock_tint', lambda p, n: mix('#ffffff', '#7d776f', smooth(1.1, 0.8, p.z)), T(math.cos(a) * d, math.sin(a) * d, 0.93 + r.random() * 0.06, rz=r.random() * 6), sharp=0.7)
    return m.build(ground=False, reach=0.4)


def set_volcano(seed):
    """The mountain behind the mound: 4.2 high, the lava in its own part ('lava')."""
    m = Model('set_volcano', seed)
    H, foot, rim = 4.2, 2.45, 0.74
    cols, rows = 144, 60
    # Each stream: the way it leaves the rim, how low it gets, how wide it is.
    streams = [(PI + 0.12, 0.1, 0.17), (PI - 0.75, 0.42, 0.12), (PI + 0.95, 0.5, 0.11), (1.2, 0.35, 0.14), (-1.0, 0.2, 0.15), (0.2, 0.55, 0.12)]

    def near(a, t):
        """How close to a stream: 1 in its middle, 0 at its bank."""
        best = 0.0
        for k, (a0, low, w) in enumerate(streams):
            mid = a0 + 0.2 * math.sin(t * 6 + k * 2.1) * (1 - t) + 0.07 * math.sin(t * 17 + k)
            d = abs((a - mid + PI) % TAU - PI)
            wide = w * (0.8 + 0.25 * math.sin(t * 13 + k * 3)) * smooth(low - 0.02, low + 0.14, t) * (1.5 - t * 0.35)
            if wide > 0.01:
                best = max(best, 1 - d / wide)
        return best

    def at(a, t, groove):
        rad = rim + (foot - rim) * (1 - t) ** 1.4
        z = t * H - 0.35 * (1 - t)
        d = Vector((math.cos(a), math.sin(a), 0))
        q = Vector((d.x * 2.2, d.y * 2.2, z * 0.9))
        gully = abs(math.sin(a * 4.5 + 0.8 * fbm(q, 0.6, 2) * 3))
        k = (gully - 0.55) * 0.3 * (1 - t) ** 0.7 + 0.42 * fbm(q, 0.9, 5) * (1 - t * 0.55) + 0.05 * fbm(q, 4, 3)
        ledge = (z * 2.3 + 0.8 * fbm(q, 0.8, 2)) % 1
        k += 0.09 * (smooth(0.3, 0.75, ledge) - 0.5) * (1 - t * 0.4)
        if t == 1:
            z += 0.16 * fbm(d, 2.4, 3)
        n = near(a, t)
        if groove:
            k += 0.07 * smooth(-0.6, -0.05, n) - 0.2 * smooth(-0.05, 0.4, n)
        return d * (rad + k * (0.6 + 0.4 * (1 - t))) + Vector((0, 0, z))

    rock, lava = bmesh.new(), bmesh.new()
    V = {}
    for i in range(cols):
        for j in range(rows + 1):
            V[i, j] = rock.verts.new(at(i * TAU / cols, j / rows, True))
        # Over the rim and down the throat.
        p = V[i, rows].co
        for q, (rr, dz) in enumerate(((0.84, 0.02), (0.72, -0.12), (0.6, -0.5))):
            V[i, rows + 1 + q] = rock.verts.new((p.x * rr, p.y * rr, p.z + dz))
    for i in range(cols):
        for j in range(rows + 3):
            rock.faces.new([V[(i + x) % cols, j + y] for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))])
    # The lava lies in the beds cut for it.
    for k, (a0, low, w) in enumerate(streams):
        last = None
        n = 40
        for j in range(n + 1):
            t = low + 0.01 + (0.999 - low - 0.01) * j / n
            mid = a0 + 0.2 * math.sin(t * 6 + k * 2.1) * (1 - t) + 0.07 * math.sin(t * 17 + k)
            wide = w * (0.8 + 0.25 * math.sin(t * 13 + k * 3)) * smooth(low - 0.02, low + 0.14, t) * (1.5 - t * 0.35)
            c = at(mid, t, False)
            c -= Vector((c.x, c.y, 0)).normalized() * 0.045
            row = []
            for e in range(-3, 4):
                p = at(mid + wide * e / 3, t, False)
                p = p * 0.5 + (c + (at(mid + wide * e / 3, t, False) - at(mid, t, False))) * 0.5
                p -= Vector((p.x, p.y, 0)).normalized() * (0.03 + 0.05 * (e / 3) ** 2)
                row.append(lava.verts.new(p))
            if j == n:
                over = [lava.verts.new((v.co.x * 0.7, v.co.y * 0.7, v.co.z - 0.06)) for v in row]
            if last:
                for e in range(6):
                    lava.faces.new((last[e], last[e + 1], row[e + 1], row[e]))
            last = row
        for e in range(6):
            lava.faces.new((last[e], last[e + 1], over[e + 1], over[e]))

    def stone(p, n):
        t = p.z / H
        c = mix('#5d5560', '#ffffff', 0.35 + 0.75 * smooth(0.0, 0.5, t) + 0.55 * fbm(p, 1.3, 4))
        c = mix(c, '#4a4250', smooth(0.78, 1.0, t + 0.15 * fbm(p, 2, 3)) * 0.8)
        a = math.atan2(p.y, p.x)
        return mix(c, '#2b1d22', smooth(-0.5, 0.05, near(a, t)) * 0.75)

    reduce(rock, 9000)
    m.add(rock, 'rock_tint', stone, sharp=0.8)
    m.add(lava, 'lava', lambda p, n: '#ffffff', sharp=2)
    # Boulders at its foot.
    for k in range(18):
        a = k * TAU / 18 + m.r.uniform(-0.1, 0.1)
        s = m.r.uniform(0.18, 0.42)
        bm = rock_shape(80 + k, (s, s * 0.9, s * 0.8), 12, sub=3)
        reduce(bm, 150)
        m.add(bm, 'rock_tint', lambda p, n: mix('#a39aa2', '#5d5560', smooth(0.25, 0, p.z)), T(math.cos(a) * 2.35, math.sin(a) * 2.35, 0.02, rz=k), sharp=0.7)
    return m.build(reach=0.7)


def set_crag(seed):
    """A jagged tooth of rock, about 1 round and 1 high."""
    m = Model(f'set_crag_{seed}', seed)
    r = m.r
    for k in range(4 + seed % 2):
        a = r.uniform(0, TAU)
        d = 0 if k == 0 else r.uniform(0.35, 0.6)
        h = 1.06 if k == 0 else r.uniform(0.35, 0.75)
        w = 0.62 if k == 0 else r.uniform(0.28, 0.42)
        bm = rock_shape(seed * 50 + k, (1, 1, 1), 16, sub=5, ledge=1.0)
        lean = Vector((r.uniform(-0.2, 0.2), r.uniform(-0.2, 0.2), 0))

        def spire(p, n):
            t = (p.z + 1) / 2
            q = w * (1.25 - t) ** 0.8 * 1.15
            return Vector((p.x * q, p.y * q, -0.18 + t * (h + 0.18))) + lean * t * t * h

        push(bm, spire)
        reduce(bm, 900 if k == 0 else 350)
        m.add(bm, 'rock_tint', lambda p, n: mix(mix('#5d5560', '#ffffff', 0.4 + 0.6 * p.z + 0.6 * fbm(p, 2.5, 4)), '#4a4250', smooth(0.15, -0.05, p.z) * 0.6), T(math.cos(a) * d, math.sin(a) * d, 0), sharp=0.7)
    return m.build(reach=0.5)


def set_boulder(seed):
    """A boulder a ball can be flattened by: radius 1, never by much."""
    m = Model('set_boulder', seed)
    bm = rock_shape(7, (1, 1, 1), 22, sub=5, ledge=0.3)
    push(bm, lambda p, n: p.normalized() * (0.86 + 0.16 * smooth(0.7, 1.1, p.length)))
    crack = lambda p: abs(fbm(p + Vector((3, 1, 2)), 1.4, 2))
    push(bm, lambda p, n: p - n * 0.05 * (1 - smooth(0.0, 0.05, crack(p))))
    reduce(bm, 3200)

    def col(p, n):
        c = mix('#a79a88', '#d8ccb8', 0.5 + 1.1 * fbm(p, 1.5, 4))
        c = mix(c, '#54483c', (1 - smooth(0.0, 0.07, crack(p))) * 0.8)
        return mix(c, '#7d9440', smooth(0.12, 0.3, fbm(p + Vector((9, 0, 0)), 1.2, 4)) * 0.85)

    m.add(bm, 'stone', col, sharp=0.75)
    return m.build(ground=False, reach=0.3)


def set_snowball(seed):
    m = Model('set_snowball', seed)
    r = m.r
    bm = ico(0.975, 5)
    push(bm, lambda p, n: p * (1 + 0.05 * fbm(p, 1.7, 3) + 0.022 * fbm(p, 6, 3)))
    # The way it was rolled up: a seam winding round it.
    push(bm, lambda p, n: p * (1 - 0.03 * smooth(0.85, 1.0, math.cos(p.z * 11 + math.atan2(p.y, p.x)))))
    reduce(bm, 4200)
    m.add(bm, 'snow', lambda p, n: mix('#ffffff', '#9cc4ea', smooth(0.1, 0.45, fbm(p, 2.2, 4)) * 0.6 + smooth(0.6, 1, math.cos(p.z * 11 + math.atan2(p.y, p.x))) * 0.35))
    for k in range(16):
        d = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized()
        q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        if k % 2:
            s = r.uniform(0.07, 0.13)
            m.add(lumpy(ico(s, 2), 0.05, 6, k), 'stone', '#8b8f9c', T(*(d * 0.945)) @ q @ T(s=(1, 0.8, 0.6)), sharp=0.7)
        else:
            m.add(tube([(-0.16, 0, 0), (0, 0.03, 0.035), (0.17, 0, 0.0)], lambda t: 0.026 - 0.014 * t, 6), 'bark', '#8a6242', T(*(d * 0.96)) @ q)
    return m.build(ground=False, reach=0.25)


def set_steelball(seed):
    m = Model('set_steelball', seed)
    n, rows = 48, 32
    # Eight plates, a groove between them, and a brass belt with rivets.
    bm = bmesh.new()
    V = []
    seams = lambda a: min(abs((a * 8 / TAU) % 1 - 0), abs((a * 8 / TAU) % 1 - 1)) * TAU / 8
    for j in range(1, rows):
        u = j * PI / rows
        row = []
        for i in range(n):
            a = i * TAU / n
            k = 0.975 - 0.022 * (1 - smooth(0.0, 0.06, seams(a) * math.sin(u))) * (1 if abs(math.cos(u)) < 0.86 else 0)
            k -= 0.022 * (1 - smooth(0.0, 0.05, abs(abs(math.cos(u)) - 0.86)))
            row.append(bm.verts.new((k * math.sin(u) * math.cos(a), k * math.sin(u) * math.sin(a), k * math.cos(u))))
        V.append(row)
    caps = [bm.verts.new((0, 0, 0.975)), bm.verts.new((0, 0, -0.975))]
    for a, b in zip(V, V[1:]):
        for i in range(n):
            bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    for i in range(n):
        bm.faces.new((caps[0], V[0][i], V[0][(i + 1) % n]))
        bm.faces.new((caps[1], V[-1][(i + 1) % n], V[-1][i]))
    m.add(bm, 'iron', lambda p, q: mix('#b9c0d0', '#6e7488', 0.35 + 0.8 * fbm(p, 1.6, 4)), sharp=1.2)
    m.add(lathe([(0.95, -0.2), (0.985, -0.2), (1.0, -0.17), (1.006, 0), (1.0, 0.17), (0.985, 0.2), (0.95, 0.2)], 48, False), 'brass', '#eab04a', sharp=0.4)
    for k in range(16):
        a = (k + 0.5) * TAU / 16
        for z in (-0.13, 0.13):
            bolt(m, T(math.cos(a) * 0.998, math.sin(a) * 0.998, z) @ T(rz=a, ry=PI / 2), 0.034, 'brass', '#ffd98a')
    for k in range(8):
        for u in (0.62, 1.05):
            for s in (-1, 1):
                for e in (-1, 1):
                    a = k * TAU / 8 + e * 0.11 / math.sin(u)
                    d = Vector((math.sin(u) * math.cos(a), math.sin(u) * math.sin(a), s * math.cos(u)))
                    bolt(m, T(*(d * 0.972)) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4(), 0.026, 'iron', '#d5dae6')
    return m.build(ground=False, reach=0.2)


def set_jawbreaker(seed):
    m = Model('set_jawbreaker', seed)
    cols = ['#ff3f86', '#fff6fb', '#2fc0ff', '#ffd23a', '#8a52f0', '#fff6fb', '#ff7a2f', '#35d28a']
    bands = 16
    per, rows = 5, 30
    for b in range(bands):
        bm = bmesh.new()
        V = []
        for j in range(rows + 1):
            u = 0.04 + (PI - 0.08) * j / rows
            twist = 1.9 * math.cos(u)
            row = []
            for i in range(per + 1):
                a = (b + i / per) * TAU / bands + twist
                k = 0.985 - (0.02 if i in (0, per) else 0)
                row.append(bm.verts.new((k * math.sin(u) * math.cos(a), k * math.sin(u) * math.sin(a), k * math.cos(u))))
            V.append(row)
        for p, q in zip(V, V[1:]):
            for i in range(per):
                bm.faces.new((p[i], q[i], q[i + 1], p[i + 1]))
        c = cols[b % len(cols)]
        m.add(bm, 'candy', lambda p, n, c=c: mix(c, '#ffffff', 0.25 * smooth(0.1, 0.5, fbm(p, 5, 3))), sharp=2)
    for s in (-1, 1):
        m.add(lathe([(0.16, 0.955), (0.12, 0.985), (0, 0.995)] if s > 0 else [(0, -0.995), (0.12, -0.985), (0.16, -0.955)], 20, False), 'candy', '#ff3f86')
    ob = m.build(ground=False, ao=0, reach=0.1, rays=4)
    return ob


def set_cave(seed):
    """A cave mouth in the y-z plane, its way in 1 wide each side of the middle, facing -y (the game's +z)."""
    m = Model('set_cave', seed)
    r = m.r
    n = 11
    for k in range(n):
        a = PI * k / (n - 1)
        s = r.uniform(0.3, 0.42) * (1.15 if k in (0, n - 1) else 1)
        d = 1.0 + s * 0.72
        bm = rock_shape(120 + k, (s * 1.15, s * 1.2, s), 12, sub=4)
        reduce(bm, 260)
        m.add(bm, 'rock_tint', lambda p, n_: mix(mix('#ffffff', '#8f8880', 0.5 + fbm(p, 2, 3)), '#6e7a3c' if n_.z > 0.75 else '#5d5650', 0.5 if n_.z > 0.75 else smooth(0.35, 0, p.z) * 0.6), T(math.cos(a) * d, 0.12 + r.uniform(-0.06, 0.06), math.sin(a) * d * 0.98 + 0.02, rz=r.uniform(-0.4, 0.4)), sharp=0.7)
    # Smaller stones behind, so no gaps show; and rubble at its feet.
    for k in range(9):
        a = PI * (k + 0.5) / 9
        s = r.uniform(0.3, 0.38)
        bm = rock_shape(150 + k, (s, s * 1.3, s), 10, sub=3)
        reduce(bm, 110)
        m.add(bm, 'rock_tint', '#a29a92', T(math.cos(a) * 1.3, 0.42, math.sin(a) * 1.3 + 0.02), sharp=0.7)
    for k in range(8):
        s = r.uniform(0.07, 0.15)
        bm = rock_shape(170 + k, (s, s, s * 0.8), 10, sub=2)
        x = (1 if k % 2 else -1) * r.uniform(1.15, 1.7)
        m.add(bm, 'rock_tint', '#d8d0c6', T(x, r.uniform(-0.35, -0.1), s * 0.3), sharp=0.7)
    for k, (x, z, h) in enumerate(((-0.45, 1.02, 0.24), (0.08, 1.12, 0.32), (0.5, 0.98, 0.2))):
        bm = lathe([(0, -h), (0.05, -h * 0.45), (0.11, 0), (0.09, 0.1)], 8)
        m.add(lumpy(bm, 0.02, 6, k), 'rock_tint', '#cfc6bb', T(x, 0.12, z))
    return m.build(reach=0.5)


def set_lock_half(seed):
    """Half of a boss's padlock: 0.13 thick (x from 0), 0.33 round, its middle at (0, 0.36)."""
    m = Model('set_lock_half', seed)
    A = T(0, 0, 0.36, ry=PI / 2)
    m.add(lathe([(0, 0.0), (0.3, 0.0), (0.302, 0.05), (0.3, 0.098), (0.272, 0.108), (0.262, 0.098), (0.25, 0.1), (0.235, 0.114), (0.17, 0.128), (0.12, 0.128), (0.108, 0.12), (0, 0.12)], 44), 'gold', lambda p, n: mix('#ffd05a', '#f0a22c', smooth(0.15, 0.3, math.hypot(p.y, p.z - 0.36))), A, sharp=0.5)
    m.add(lathe([(0.285, 0.0), (0.335, 0.0), (0.345, 0.012), (0.345, 0.055), (0.33, 0.07), (0.29, 0.07)], 44, False), 'iron', '#8d94aa', A, sharp=0.5)
    for k in range(12):
        a = k * TAU / 12 + PI / 12
        bolt(m, A @ T(0.316 * math.cos(a), 0.316 * math.sin(a), 0.066), 0.017, 'gold', '#ffe08a')
    # Rays cut into its face.
    for k in range(16):
        a = k * TAU / 16
        m.add(box(0.06, 0.012, 0.012), 'gold', '#c97a14', A @ T(rz=a) @ T(0.2, 0, 0.121, ry=0.2))
    m.add(ring(0.112, 0.016, 32, 8), 'iron', '#aab2c8', A @ T(0, 0, 0.126))
    return m.build(ground=False, ao=0.55, reach=0.08)


def set_lock_bow(seed):
    m = Model('set_lock_bow', seed)
    arc = [(0, -0.19, -0.07)] + [(0, -0.19 * math.cos(a), 0.19 * math.sin(a)) for a in [i * PI / 16 for i in range(17)]] + [(0, 0.19, -0.07)]
    m.add(tube(arc, 0.046, 12), 'iron', lambda p, n: mix('#aeb6cc', '#7b8299', smooth(0.1, -0.05, p.z)))
    for s in (-1, 1):
        m.add(lathe([(0.05, -0.05), (0.066, -0.045), (0.066, 0.0), (0.05, 0.008)], 16), 'gold', '#ffc64a', T(0, s * 0.19, 0), bevel=0.004, seg=1)
    return m.build(ground=False, ao=0.5, reach=0.1)


def set_bumper(seed):
    """A pinball bumper, 1 round and 1 high (the game stretches it)."""
    m = Model('set_bumper', seed)
    for odd in (0, 1):
        bm = lathe([(1.08, 0), (1.08, 0.05), (1.02, 0.1), (0.9, 0.12), (0.86, 0.2), (0.86, 0.36)], 40, False)
        away = [f for f in bm.faces if int(math.atan2(f.calc_center_median().y, f.calc_center_median().x) / TAU * 10 + 20) % 2 != odd]
        bmesh.ops.delete(bm, geom=away, context='FACES')
        m.add(bm, 'painted', ('#ff3f7e', '#ffffff')[odd], sharp=0.6)
    m.add(lathe([(0.84, 0.33), (0.98, 0.36), (1.06, 0.45), (1.08, 0.55), (1.06, 0.65), (0.98, 0.74), (0.84, 0.77)], 40, False), 'rubber', '#ff3f7e')
    m.add(lathe([(1.055, 0.5), (1.1, 0.52), (1.1, 0.58), (1.055, 0.6)], 40, False), 'lamp', '#ffe066')
    m.add(lathe([(0.84, 0.74), (0.84, 0.86), (0.98, 0.9), (1.02, 0.95), (0.98, 1.02), (0.8, 1.13), (0.5, 1.22), (0, 1.26)], 40), 'candy', lambda p, n: '#fff8ec', sharp=0.7)
    star = [(math.sin(i * PI / 5) * (0.62 if i % 2 == 0 else 0.28), math.cos(i * PI / 5) * (0.62 if i % 2 == 0 else 0.28)) for i in range(10)]
    m.add(plate(star, 0.16), 'candy', '#ffb21f', T(0, 0, 1.2), bevel=0.03)
    for k in range(10):
        a = (k + 0.5) * TAU / 10
        m.add(ico(0.07, 2), 'lamp', '#fff0a8', T(math.cos(a) * 0.87, math.sin(a) * 0.87, 1.05))
    return m.build(ao=0.6, reach=0.4)


def set_magnet(seed):
    """A horseshoe magnet hanging points down; the bend's middle is at 0."""
    m = Model('set_magnet', seed)
    n = 22
    out, inn = 0.305, 0.135
    pts = [(out, -0.2)] + [(out * math.cos(i * PI / n), out * math.sin(i * PI / n)) for i in range(n + 1)] + [(-out, -0.2), (-inn, -0.2)] + [(-inn * math.cos(i * PI / n), inn * math.sin(i * PI / n)) for i in range(n + 1)] + [(inn, -0.2)]
    m.add(plate(pts, 0.17), 'pull', '#ffffff', T(rx=PI / 2), bevel=0.022, seg=3)
    for s in (-1, 1):
        m.add(box(0.178, 0.178, 0.12), 'iron', '#e3e8f4', T(s * 0.22, 0, -0.26), bevel=0.02)
        m.add(box(0.186, 0.186, 0.022), 'iron', '#8a91a6', T(s * 0.22, 0, -0.2), bevel=0.006)
        for a in (0.55, 1.1):
            q = (out + inn) / 2
            for e in (-1, 1):
                bolt(m, T(s * q * math.cos(a), e * 0.084, q * math.sin(a), rx=PI / 2 if e < 0 else -PI / 2), 0.018, 'iron', '#d5dae6')
    m.add(ring(0.045, 0.014, 18, 8), 'iron', '#aab2c8', T(0, 0, 0.34, rx=PI / 2))
    return m.build(ground=False, ao=0.6, reach=0.2)


def set_gift(seed):
    """The mystery box: 0.42 a side, its middle at 0."""
    m = Model('set_gift', seed)
    s = 0.4
    m.add(box(s, s, s * 0.76), 'painted', lambda p, n: mix('#8a55f5', '#6a35d8', smooth(0.05, -0.2, p.z)), T(0, 0, -0.05), bevel=0.022, seg=3)
    m.add(box(s + 0.035, s + 0.035, 0.09), 'painted', '#a070ff', T(0, 0, 0.13), bevel=0.02, seg=3)
    for a in (0, PI / 2):
        m.add(box(0.085, s + 0.012, s * 0.77), 'ribbon', '#ffc93a', T(0, 0, -0.05, rz=a), bevel=0.012)
        m.add(box(0.09, s + 0.05, 0.1), 'ribbon', '#ffd65c', T(0, 0, 0.13, rz=a), bevel=0.012)
    for k in range(4):
        L = 0.13
        path = [(0, 0, 0)] + [(0.02 + L * (1 - math.cos(t)) * 0.62, 0, 0.085 * math.sin(t) * (1.25 if t < PI else 0.5)) for t in [i * TAU / 14 for i in range(1, 14)]] + [(0, 0, 0)]
        m.add(tube(path, 0.03, 6, squash=0.3), 'ribbon', '#ffd65c', T(0, 0, 0.185, rz=k * PI / 2 + PI / 4))
    m.add(lumpy(ico(0.036, 2), 0.006, 9), 'ribbon', '#ffc02a', T(0, 0, 0.2))
    # A question mark on each side.
    for a in range(4):
        F = T(rz=a * PI / 2) @ T(0, -s / 2 - 0.006, 0)
        for sx in (-1, 1):
            q = [(sx * 0.11 + 0.032 * math.cos(t), 0, 0.012 + 0.032 * math.sin(t)) for t in [PI - i * 1.25 * PI / 8 for i in range(9)]] + [(sx * 0.11, 0, -0.04)]
            m.add(tube(q, 0.0085, 6), 'lamp', '#fff2b0', F)
            m.add(ico(0.0115, 1), 'lamp', '#fff2b0', F @ T(sx * 0.11, 0, -0.068))
    return m.build(ground=False, ao=0.6, reach=0.15)


def set_case(seed):
    """A hidden case: 0.5 wide (x), 0.34 high, 0.2 deep."""
    m = Model('set_case', seed)
    for s in (-1, 1):
        m.add(box(0.5, 0.096, 0.34), 'shell_tint', '#ffffff', T(0, s * 0.05, 0), bevel=0.032, seg=4)
        for x in (-0.15, 0, 0.15):
            m.add(box(0.03, 0.014, 0.25), 'shell_tint', '#d8d4e0', T(x, s * 0.1, 0), bevel=0.006)
        for x in (-1, 1):
            for z in (-1, 1):
                m.add(ico(0.034, 2), 'brass', '#ffcb5a', T(x * 0.226, s * 0.077, z * 0.146))
    m.add(box(0.508, 0.022, 0.348), 'brass', '#ffcb5a', T(), bevel=0.01)
    for x in (-0.14, 0.14):
        m.add(box(0.062, 0.21, 0.05), 'brass', '#ffd77a', T(x, 0, 0.155), bevel=0.01)
        m.add(box(0.045, 0.216, 0.02), 'iron', '#6b6470', T(x, 0, 0.15), bevel=0.005)
    m.add(tube([(-0.09, 0, 0.17), (-0.088, 0, 0.22), (-0.06, 0, 0.245), (0, 0, 0.25), (0.06, 0, 0.245), (0.088, 0, 0.22), (0.09, 0, 0.17)], 0.017, 8), 'iron', '#3a3540')
    m.add(tube([(-0.05, 0, 0.249), (0, 0, 0.251), (0.05, 0, 0.249)], 0.024, 8), 'cloth', '#5a3a2c')
    return m.build(ground=False, ao=0.55, reach=0.12)


ALL = {f.__name__: f for f in (set_tower, set_pennant, set_battlement, set_lighthouse, set_volcano, set_boulder, set_snowball, set_steelball, set_jawbreaker, set_cave, set_lock_half, set_lock_bow, set_bumper, set_magnet, set_gift, set_case)}
ALL['set_crag_1'] = lambda s: set_crag(1)
ALL['set_crag_2'] = lambda s: set_crag(2)

if __name__ == '__main__':
    out, *names = sys.argv[sys.argv.index('--') + 1 :]
    clean()
    for n in names or ALL:
        ALL[n](1)
    export(out)

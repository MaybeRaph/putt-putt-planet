"""
Models the scenery props (docs/PROGRESS.md) and writes them to a .glb:

    blender --background --python scripts/art/props.py -- <out.glb> [name ...]

scripts/build-props.ts packs that into client/src/assets/props.glb. A material's name says what the
part is made of (rendering/props.ts); the colours are painted on the corners, with their shading.
"tint" in a material's name: the game may recolour that part.
"""
import math
import os
import sys

import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import TAU, Model, T, box, clean, cyl, export, fbm, ico, lathe, lumpy, mix, plate, push, ring, smooth, tube  # noqa: E402

PI = math.pi


def arc(cx, cy, r, a0, a1, n):
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def bolt(m, at, r=0.02, mat='iron', color='#8f8a86'):
    m.add(lathe([(r, 0), (r, r * 0.35), (r * 0.7, r * 0.85), (0, r * 1.0)], 8), mat, color, at)


# ---------- the workshop ----------
def crate(seed, open_=False):
    m = Model(f'crate_{seed}', seed)
    r = m.r
    s = 0.8
    t = 0.045
    base = ['#a8733a', '#b98448', '#9c6a38'][seed % 3]
    # Boards on every side, each a little different.
    n = 5
    w = (s - 0.05) / n
    for side in range(4):
        for i in range(n):
            c = mix(base, ['#7c4f26', '#d3a062'][r.random() > 0.5], r.random() * 0.45)
            x = -s / 2 + 0.025 + w * (i + 0.5)
            m.add(box(w - 0.012, 0.03, s - 0.05), 'timber_y', c, T(0, 0, s / 2, rz=side * PI / 2) @ T(x, -s / 2 + 0.035 + r.random() * 0.006, 0, ry=r.uniform(-0.008, 0.008)), bevel=0.006)
        # A frame round each face, and one brace across it.
        F = T(0, 0, s / 2, rz=side * PI / 2)
        for k in (-1, 1):
            m.add(box(s, t, 0.11), 'timber', mix(base, '#6b4320', 0.25), F @ T(0, -s / 2 + 0.005, k * (s / 2 - 0.055)), bevel=0.012)
        m.add(box(0.1, t * 0.9, s - 0.22), 'timber_y', mix(base, '#6b4320', 0.35), F @ T(-(s / 2 - 0.055), -s / 2 + 0.008, 0), bevel=0.01)
        L = math.hypot(s - 0.32, s - 0.22)
        m.add(box(L, t * 0.6, 0.085), 'timber', mix(base, '#c99355', 0.3), F @ T(0.05, -s / 2 + 0.014, 0, ry=math.atan2(s - 0.22, s - 0.32) * (1 if side % 2 else -1)), bevel=0.008)
        for kx in (-1, 1):
            for kz in (-1, 1):
                bolt(m, F @ T(kx * (s / 2 - 0.055), -s / 2 - 0.017, kz * (s / 2 - 0.055), rx=PI / 2), 0.018)
    for i in range(n):
        c = mix(base, ['#7c4f26', '#d3a062'][r.random() > 0.5], r.random() * 0.45)
        x = -s / 2 + 0.025 + w * (i + 0.5)
        if open_ and i == 3:
            m.add(box(w - 0.01, s + 0.03, 0.032), 'timber_z', c, T(x + 0.07, 0.03, s + 0.05, rz=0.24, ry=0.12), bevel=0.006)
        else:
            m.add(box(w - 0.01, s - 0.03, 0.032), 'timber_z', c, T(x, 0, s - 0.012), bevel=0.006)
    m.add(box(s - 0.12, s - 0.12, s - 0.1), 'timber', '#2a180c', T(0, 0, s / 2))
    for kx in (-1, 1):
        for ky in (-1, 1):
            for kz in (0.1, s - 0.1):
                m.add(box(0.135, 0.135, 0.2), 'iron', '#5b5550', T(kx * (s / 2 - 0.05), ky * (s / 2 - 0.05), kz), bevel=0.01)
    return m.build()


def barrel(seed):
    m = Model(f'barrel_{seed}', seed)
    h, r0, r1 = 0.95, 0.29, 0.37
    n = 14

    def rad(z):
        return r0 + (r1 - r0) * math.cos((z / h - 0.5) * PI) ** 0.8 if 0 <= z <= h else r0

    for i in range(n):
        bm = bmesh.new()
        c = mix('#8a5528', ['#5f3817', '#bd8246'][m.r.random() > 0.5], m.r.random() * 0.55)
        a0, a1 = (i + 0.03) * TAU / n, (i + 0.97) * TAU / n
        rows = []
        for k in range(9):
            z = h * k / 8
            R = rad(z)
            rows.append([bm.verts.new((q * math.cos(a), q * math.sin(a), z)) for a, q in ((a0, R), ((a0 + a1) / 2, R * 1.012), (a1, R), (a1, R - 0.04), (a0, R - 0.04))])
        for a, b in zip(rows, rows[1:]):
            for j in range(5):
                bm.faces.new((a[j], a[(j + 1) % 5], b[(j + 1) % 5], b[j]))
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])
        m.add(bm, 'timber_y', c, bevel=0.006, seg=1)
    for z in (0.03, h - 0.05):
        m.add(cyl(r0 - 0.03, r0 - 0.03, 0.02, 20), 'timber', '#7a4c24', T(0, 0, z))
    for z, w in ((0.1, 0.05), (0.27, 0.045), (h - 0.27, 0.045), (h - 0.1, 0.05)):
        R0, R1 = rad(z - w / 2) + 0.012, rad(z + w / 2) + 0.012
        m.add(lathe([(R0 - 0.02, z - w / 2), (R0, z - w / 2), (R1, z + w / 2), (R1 - 0.02, z + w / 2)], 32, False), 'iron', '#6d6660', bevel=0.004, seg=1)
        for i in range(4):
            a = i * TAU / 4 + 0.3
            bolt(m, T(R0 * math.cos(a), R0 * math.sin(a), z, ry=PI / 2, rz=a), 0.016)
    m.add(cyl(0.035, 0.03, 0.06, 10), 'timber', '#c69a62', T(rad(h / 2) - 0.02, 0, h / 2, ry=PI / 2), bevel=0.006)
    return m.build()


def chimney(seed):
    m = Model(f'chimney_{seed}', seed)
    H = 3.0
    soot = lambda c: lambda p, n: mix(c, '#241c1a', smooth(1.7, 3.7, p.z) * 0.62 + smooth(0.5, 0, p.z) * 0.25)
    m.add(box(1.12, 1.12, 0.3), 'cut_stone', soot('#a89886'), T(0, 0, 0.15), bevel=0.05, sub=1)
    m.add(box(0.98, 0.98, 0.12), 'cut_stone', soot('#b7a792'), T(0, 0, 0.36), bevel=0.03)
    bm = box(0.86, 0.86, H - 0.4)
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co).z) > 1], cuts=8)
    push(bm, lambda p, n: Vector((p.x * (1 - 0.05 * (p.z / H + 0.5)), p.y * (1 - 0.05 * (p.z / H + 0.5)), p.z)))
    m.add(bm, 'brick', soot('#a65a42'), T(0, 0, H / 2 + 0.2), bevel=0.02)
    for z, w, h in ((H - 0.02, 0.92, 0.09), (H + 0.07, 1.02, 0.1), (H + 0.17, 1.12, 0.1)):
        m.add(box(w, w, h), 'brick', soot('#9a5240'), T(0, 0, z + 0.05), bevel=0.015)
    m.add(box(1.2, 1.2, 0.08), 'cut_stone', soot('#a89886'), T(0, 0, H + 0.31), bevel=0.025)
    for x in (-0.24, 0.24) if seed % 2 else (0,):
        k = 1 if seed % 2 else 1.35
        m.add(lathe([(0.17 * k, 0), (0.18 * k, 0.05), (0.135 * k, 0.1), (0.115 * k, 0.34), (0.15 * k, 0.4), (0.155 * k, 0.46), (0.115 * k, 0.47), (0.1 * k, 0.3), (0, 0.29)], 20), 'clay', lambda p, n: mix('#b5613c', '#1c1614', smooth(3.45, 3.8, p.z) * 0.8), T(x, 0, H + 0.35))
    # An iron band with a tie bar.
    m.add(box(0.9, 0.9, 0.06), 'iron', '#4d4641', T(0, 0, 1.75), bevel=0.01)
    for s in range(4):
        bolt(m, T(0, 0, 1.75, rz=s * PI / 2) @ T(0, -0.45, 0, rx=PI / 2), 0.045)
    return m.build()


def pipe(seed):
    m = Model(f'pipe_{seed}', seed)
    copper = lambda p, n: mix('#b8703e', '#4f9a86', smooth(0.05, 0.5, fbm(p, 2.2, 4)) * 0.75)
    steel = '#8b939a'
    r = 0.22
    elbow = seed % 2
    if elbow:
        path = [(0, 0, 0), (0, 0, 0.8), (0, 0, 1.55)] + [(0.42 - 0.42 * math.cos(a), 0, 1.55 + 0.42 * math.sin(a)) for a in [i * PI / 14 for i in range(1, 8)]] + [(0.75, 0, 1.97)]
        m.add(tube(path, r, 22), 'copper', copper)
        m.add(lathe([(0.21, 0), (0.36, 0.2), (0.38, 0.24), (0.35, 0.24), (0.2, 0.06), (0, 0.05)], 24), 'copper', copper, T(0.72, 0, 1.97, ry=PI / 2))
        rings = [(T(0, 0, 0.12), 1), (T(0, 0, 0.95), 1), (T(0, 0, 1.52), 1), (T(0.5, 0, 1.97, ry=PI / 2), 1)]
    else:
        m.add(tube([(0, 0, z * 0.6) for z in range(5)], r, 22), 'copper', copper)
        rings = [(T(0, 0, z), 1) for z in (0.12, 1.0, 1.75)]
        m.add(lathe([(r, 0), (0.33, 0.05), (0.33, 0.12), (0.26, 0.15), (0.2, 0.15), (0.18, 0.05), (0, 0.04)], 24), 'iron', steel, T(0, 0, 2.36), bevel=0.01)
    for M, _ in rings:
        m.add(lathe([(r, -0.05), (0.315, -0.05), (0.315, -0.006), (0.3, -0.006), (0.3, 0.006), (0.315, 0.006), (0.315, 0.05), (r, 0.05)], 24, False), 'iron', steel, M, bevel=0.007, seg=1)
        for i in range(8):
            a = i * TAU / 8
            for k in (1, -1):
                bolt(m, M @ T(0.27 * math.cos(a), 0.27 * math.sin(a), 0.05 * k, rx=0 if k > 0 else PI), 0.024)
    # A gauge and a valve wheel.
    G = T(0, -r, 1.32, rx=PI / 2)
    m.add(cyl(0.045, 0.045, 0.1, 10), 'brass', '#cf9b3f', G)
    m.add(lathe([(0, 0), (0.13, 0), (0.14, 0.02), (0.14, 0.06), (0.12, 0.075), (0.112, 0.06), (0, 0.06)], 24), 'brass', lambda p, n: '#f4ecd8' if (p - Vector((0, p.y, 1.32))).length < 0.114 and n.y < -0.9 else '#d9a548', G @ T(0, 0, 0.09))
    m.add(box(0.012, 0.085, 0.01), 'iron', '#c22d22', G @ T(0.018, 0.024, 0.156, rz=-0.65))
    W = T(0, -r, 0.55, rx=PI / 2)
    m.add(cyl(0.06, 0.05, 0.14, 12), 'iron', steel, W, bevel=0.008)
    m.add(ring(0.17, 0.021, 28, 8), 'painted', '#c23a2a', W @ T(0, 0, 0.17))
    for i in range(5):
        a = i * TAU / 5
        m.add(tube([(0, 0, 0), (0.17 * math.cos(a), 0.17 * math.sin(a), 0)], 0.014, 6), 'painted', '#b03324', W @ T(0, 0, 0.17))
    m.add(lathe([(0.045, 0), (0.045, 0.03), (0, 0.05)], 12), 'brass', '#d9a548', W @ T(0, 0, 0.15))
    return m.build()


def gear(seed):
    m = Model(f'gear_{seed}', seed)
    teeth = (14, 18, 12)[seed % 3]
    R, R0 = 1.2, 1.02
    pts = []
    for i in range(teeth):
        a = i * TAU / teeth
        w = TAU / teeth
        for da, r in ((-0.27, R0), (-0.17, R), (0.17, R), (0.27, R0), (0.5, R0 - 0.004)):
            pts.append((r * math.cos(a + da * w), r * math.sin(a + da * w)))
    spokes = (5, 6, 4)[seed % 3]
    holes = []
    for i in range(spokes):
        a = i * TAU / spokes
        g = TAU / spokes
        o, q = 0.8, 0.36
        holes.append(arc(0, 0, o, a + 0.1, a + g - 0.1, 9) + arc(0, 0, q, a + g - 0.24, a + 0.24, 4))
    face = lambda c: lambda p, n: mix(c, '#5c3a16', smooth(0.05, 0.55, fbm(p, 1.7, 4)) * 0.55)
    col = ('#c8973a', '#a8632e', '#8d8f92')[seed % 3]
    mat = ('brass', 'copper', 'iron')[seed % 3]
    S = T(0, 0, 1.12, rx=PI / 2 - 0.05)
    m.add(plate(pts, 0.17, holes), mat, face(col), S, bevel=0.022, seg=2)
    m.add(ring(0.885, 0.034, 56, 8), mat, face(col), S @ T(0, 0, 0.085))
    m.add(ring(0.885, 0.034, 56, 8), mat, face(col), S @ T(0, 0, -0.085))
    m.add(lathe([(0.3, -0.17), (0.3, 0.17), (0.24, 0.2), (0.13, 0.2), (0.12, 0.13), (0.12, -0.13), (0.13, -0.2), (0.24, -0.2), (0.3, -0.17)], 28, False), mat, face(col), S, bevel=0.012, seg=1)
    m.add(cyl(0.12, 0.12, 0.5, 18), 'iron', '#6f6b68', S @ T(0, 0, -0.25), bevel=0.02)
    for i in range(spokes):
        a = (i) * TAU / spokes
        for k in (1, -1):
            bolt(m, S @ T(0.21 * math.cos(a), 0.21 * math.sin(a), 0.195 * k, rx=0 if k > 0 else PI), 0.034, 'iron', '#4a4643')
            bolt(m, S @ T(0.89 * math.cos(a), 0.89 * math.sin(a), 0.11 * k, rx=0 if k > 0 else PI), 0.03, 'iron', '#4a4643')
    return m.build(reach=0.35)


# ---------- the sweet shop ----------
def lollipop(seed):
    m = Model(f'lollipop_{seed}', seed)
    stick = [(0.02 * math.sin(z * 1.3 + seed), 0, z * 2.0 / 8) for z in range(9)]
    m.add(tube(stick, 0.05, 12), 'paper', '#fff6ea')
    R, turns = 0.66, 3.25
    if seed % 2:
        # A long rope of sugar, rolled up.
        N = 150
        path = [((0.05 + (R - 0.1) * i / N) * math.cos(i / N * turns * TAU), (0.05 + (R - 0.1) * i / N) * math.sin(i / N * turns * TAU), 0) for i in range(N + 1)]
        bm = tube(path, lambda k: 0.108 * (0.25 + 0.75 * smooth(1.0, 0.95, k)), 12, twist=0)
        m.add(bm, 'candy_tint', lambda p, n: '#ffffff', T(0, 0, 2.3, rx=PI / 2), wear=1.6)
        path = [((0.05 + (R - 0.1) * i / N) * math.cos(i / N * turns * TAU + 0.0), (0.05 + (R - 0.1) * i / N) * math.sin(i / N * turns * TAU), 0) for i in range(N + 1)]
        for k in (1, -1):
            m.add(tube([(x, y, k * 0.085) for x, y, _ in path], lambda q: 0.046 * (0.2 + 0.8 * smooth(1.0, 0.95, q)), 8), 'candy', '#fffaf4', T(0, 0, 2.3, rx=PI / 2), wear=0.6)
    else:
        # A flat one with a pressed swirl.
        n, rows = 72, 13
        bm = bmesh.new()
        lay = {}
        for side in (1, -1):
            for i in range(rows):
                rr = R * i / (rows - 1)
                for j in range(n):
                    a = j * TAU / n + rr * 1.7 * side
                    z = 0.12 * math.sqrt(max(0, 1 - (rr / R) ** 4)) + 0.026 * abs(math.cos(j * TAU / n * 6)) * math.sin(min(1, rr / R) * PI)
                    if i == rows - 1:
                        z = 0
                    lay[side, i, j] = bm.verts.new((rr * math.cos(a), rr * math.sin(a), z * side))
        for side in (1, -1):
            for i in range(rows - 1):
                for j in range(n):
                    q = [lay[side, i, j], lay[side, i + 1, j], lay[side, i + 1, (j + 1) % n], lay[side, i, (j + 1) % n]]
                    bm.faces.new(q if side > 0 else q[::-1])
        sect = {}
        bm.faces.index_update()
        k = 0
        for side in (1, -1):
            for i in range(rows - 1):
                for j in range(n):
                    sect[k] = (j // 6) % 2
                    k += 1
        a = bm.copy()
        bm.faces.ensure_lookup_table()
        a.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in sect if sect[i]], context='FACES')
        bmesh.ops.delete(a, geom=[a.faces[i] for i in sect if not sect[i]], context='FACES')
        for b, mat in ((bm, 'candy_tint'), (a, 'candy')):
            bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-4)
            m.add(b, mat, '#ffffff', T(0, 0, 2.3, rx=PI / 2))
    # A ribbon tied round the stick.
    for s in (1, -1):
        loop = [(s * (0.02 + 0.19 * math.sin(t) * 1.0), -0.055 - 0.02 * math.sin(2 * t), 1.55 + 0.1 * math.sin(2 * t) * 0.75 + 0.03 * math.sin(t)) for t in [i * PI / 10 for i in range(11)]]
        m.add(tube(loop, 0.04, 8, squash=0.35), 'cloth', '#ff4f8f')
        m.add(tube([(0, -0.05, 1.54), (s * 0.06, -0.075, 1.42), (s * 0.1, -0.06, 1.28)], lambda k: 0.035 + k * 0.012, 8, squash=0.3), 'cloth', '#e23a78')
    m.add(ico(0.05, 2), 'cloth', '#ff6fa3', T(0, -0.065, 1.55))
    return m.build()


def gumdrop(seed):
    m = Model(f'gumdrop_{seed}', seed)
    shapes = ([(0.44, 0), (0.47, 0.05), (0.45, 0.2), (0.38, 0.42), (0.27, 0.58), (0.13, 0.66), (0, 0.68)],
              [(0.42, 0), (0.46, 0.06), (0.46, 0.16), (0.4, 0.32), (0.27, 0.44), (0.12, 0.49), (0, 0.5)],
              [(0.36, 0), (0.4, 0.06), (0.35, 0.3), (0.26, 0.6), (0.17, 0.78), (0.08, 0.85), (0, 0.86)])[seed % 3]
    prof = []
    for (a, z), (b, y) in zip(shapes, shapes[1:]):
        prof += [(a + (b - a) * k / 3, z + (y - z) * k / 3) for k in range(3)]
    prof.append(shapes[-1])
    bm = lathe(prof, 48)
    if seed % 3 == 1:
        push(bm, lambda p, n: Vector((p.x, p.y, p.z)) + Vector((p.x, p.y, 0)) * 0.05 * math.cos(math.atan2(p.y, p.x) * 8))
    lumpy(bm, 0.02, 2.2, seed)
    m.add(bm, 'sugar_tint', lambda p, n: mix('#b8b8b8', '#ffffff', smooth(0, 0.45, p.z)))
    return m.build()


def candycane(seed):
    m = Model(f'candycane_{seed}', seed)
    path = [(0, 0, z * 0.1) for z in range(18)] + [(0.34 - 0.34 * math.cos(a), 0, 1.72 + 0.34 * math.sin(a)) for a in [i * PI / 16 for i in range(1, 18)]] + [(0.685, 0, 1.6), (0.68, 0, 1.52)]
    n = 24
    N = len(path)
    twist = TAU * 1.5
    full = tube(path, lambda k: 0.105 if k < 0.985 else 0.08, n, twist=twist)
    full.faces.ensure_lookup_table()
    red = [i for i in range((N - 1) * n) if (i % n) % 8 in (0, 1, 2) or (i % n) % 8 == 5]
    red = set(red)
    a = full.copy()
    a.faces.ensure_lookup_table()
    bmesh.ops.delete(full, geom=[f for f in full.faces if f.index in red], context='FACES')
    bmesh.ops.delete(a, geom=[f for f in a.faces if f.index not in red], context='FACES')
    M = T(0, 0, 0, ry=-0.06)
    m.add(full, 'candy', '#fffaf6', M)
    m.add(a, 'candy', '#e3122f', M)
    # A bow with a sprig of mint.
    for s in (1, -1):
        loop = [(s * (0.02 + 0.21 * math.sin(t)), -0.11 - 0.03 * math.sin(2 * t), 1.2 + 0.1 * math.sin(2 * t) * 0.8) for t in [i * PI / 10 for i in range(11)]]
        m.add(tube(loop, 0.05, 8, squash=0.35), 'cloth', '#2fae5c', T(-0.07, 0, 0))
        m.add(tube([(0, -0.1, 1.18), (s * 0.08, -0.13, 1.03), (s * 0.12, -0.11, 0.85)], lambda k: 0.04 + k * 0.014, 8, squash=0.3), 'cloth', '#23904a', T(-0.07, 0, 0))
    m.add(ico(0.055, 2), 'cloth', '#4cc877', T(-0.07, -0.125, 1.2))
    return m.build()


def sprinkles(m, n, spot, seed, L=0.045, r=0.013):
    cols = ('#ff3d8b', '#ffd92e', '#2ec9ff', '#ffffff', '#8b5cff', '#5be35a')
    g = m.r
    for i in range(n):
        p, nn = spot(g)
        q = nn.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        from mathutils import Matrix
        M = Matrix.Translation(p + nn * r * 0.5) @ q @ T(rz=g.uniform(0, TAU)) @ T(ry=PI / 2)
        m.add(lathe([(0, -L), (r, -L + r), (r, L - r), (0, L)], 6), 'candy', cols[i % 6], M, wear=0)


def donut(seed):
    m = Model(f'donut_{seed}', seed)
    R, r = 0.56, 0.27
    dough = ring(R, r, 40, 16)
    push(dough, lambda p, n: Vector((p.x, p.y, p.z * 0.86)))
    lumpy(dough, 0.03, 2.2, seed)
    lean = T(0, 0, 0.24)
    m.add(dough, 'cake', lambda p, n: mix('#f3cf90', '#b56a2a', smooth(0.02, 0.2, abs(p.z - 0.22))), lean)
    ice = ring(R, r + 0.028, 64, 20)
    drip = lambda a: 0.02 + 0.06 * math.sin(a * 5 + seed) + 0.05 * math.sin(a * 9 + 1) + 0.03 * math.sin(a * 13)
    dead = [f for f in ice.faces if f.calc_center_median().z * 0.86 < 0.0 + drip(math.atan2(f.calc_center_median().y, f.calc_center_median().x))]
    bmesh.ops.delete(ice, geom=dead, context='FACES')
    push(ice, lambda p, n: Vector((p.x, p.y, p.z * 0.86)))
    for _ in range(2):
        bmesh.ops.smooth_vert(ice, verts=[v for v in ice.verts if v.is_boundary], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.solidify(ice, geom=ice.faces, thickness=0.03)
    icing = ('#ff7fb5', '#5b2f1c', '#fff3e4', '#8fe0cf')[seed % 4]
    m.add(ice, 'icing', icing, lean)

    def spot(g):
        a, b = g.uniform(0, TAU), g.uniform(0.35, PI - 0.35)
        n = Vector((math.cos(b) * math.cos(a), math.cos(b) * math.sin(a), math.sin(b)))
        return Vector((R * math.cos(a), R * math.sin(a), 0.24)) + Vector((n.x, n.y, n.z * 0.86)) * (r + 0.03), n

    sprinkles(m, 42, spot, seed)
    return m.build()


def cupcake(seed):
    m = Model(f'cupcake_{seed}', seed)
    n = 48
    cup = lathe([(0.3, 0), (0.33, 0.12), (0.37, 0.26), (0.41, 0.4)], n, True)
    push(cup, lambda p, q: Vector((p.x, p.y, p.z)) * 1 + Vector((p.x, p.y, 0)) * (0.05 if round(math.atan2(p.y, p.x) / TAU * n) % 2 else -0.02) * smooth(-0.01, 0.05, p.z + 0.02))
    m.add(cup, 'paper', lambda p, q: '#ff9ac6' if round(math.atan2(p.y, p.x) / TAU * n) % 2 else '#fff2f7')
    m.add(lathe([(0.39, 0), (0.44, 0.05), (0.42, 0.13), (0.3, 0.2), (0, 0.22)], 28), 'cake', '#d99a55', T(0, 0, 0.36))
    # Piped icing winds up to a cherry.
    N = 120
    path = [((0.36 * (1 - i / N) ** 0.75) * math.cos(i / N * 3.6 * TAU), (0.36 * (1 - i / N) ** 0.75) * math.sin(i / N * 3.6 * TAU), 0.5 + 0.48 * (i / N) ** 1.05) for i in range(N + 1)]
    m.add(tube(path, lambda k: 0.125 * (1 - k * 0.62) * smooth(-0.03, 0.09, k), 12, twist=30), 'icing', ('#fff1f7', '#ffd0e6', '#c8f2e6')[seed % 3])
    m.add(ico(0.1, 3), 'candy', '#d3122c', T(0, 0, 1.06))
    m.add(tube([(0, 0, 1.13), (0.03, 0, 1.24), (0.1, 0.02, 1.33)], 0.011, 6), 'bark', '#5a7a2c')

    def spot(g):
        i = g.randint(4, 100)
        a = Vector(path[i])
        d = Vector((a.x, a.y, 0.12)).normalized()
        return a + d * 0.125 * (1 - i / N * 0.62), d

    sprinkles(m, 26, spot, seed, 0.034, 0.011)
    return m.build()


def jellybean(seed):
    m = Model(f'jellybean_{seed}', seed)
    pal = ('#ff4f7e', '#ffc832', '#43c8ff', '#7ddb4c', '#b36bff', '#ff8b3a')
    for i, (x, y, a, s) in enumerate(((0, 0, 0.3, 1), (0.38, 0.22, 1.7, 0.85), (-0.3, 0.34, 2.6, 0.8), (0.1, -0.42, 0.9, 0.72))):
        path = [(0.24 * math.sin(t), 0.1 * math.cos(t) ** 2, 0) for t in [-1.35 + 2.7 * k / 12 for k in range(13)]]
        bm = tube(path, lambda k: 0.155 * max(0.05, math.sqrt(max(0, 1 - (2 * k - 1) ** 6))), 16)
        m.add(bm, 'candy', pal[(i + seed * 2) % 6], T(x, y, 0.14 * s, rz=a, rx=0.2 * i, s=s))
    return m.build()


# ---------- the cold ----------
def snowman(seed):
    m = Model(f'snowman_{seed}', seed)
    for k, (z, r) in enumerate(((0.36, 0.44), (0.9, 0.315), (1.33, 0.225))):
        bm = ico(r, 4)
        push(bm, lambda p, n: Vector((p.x, p.y, p.z * 0.9)))
        m.add(lumpy(bm, 0.05, 2.6, seed + k * 3, 4), 'snow', '#f4f9ff', T(0, 0, z))
    m.add(lumpy(ico(0.62, 3), 0.1, 2, seed + 9), 'snow', '#e6f1fc', T(0, 0, -0.02, s=(1, 1, 0.22)))
    coal = lambda x, y, z, r: m.add(lumpy(ico(r, 2), r * 0.35, 20, seed + x * 9), 'stone_dark', '#17171c', T(x, y, z))
    for s in (1, -1):
        coal(s * 0.078, -0.2, 1.4, 0.032)
    for i in range(6):
        a = -0.85 + i * 0.34
        coal(0.115 * math.sin(a), -0.208 + 0.02 * abs(a), 1.285 - 0.05 * math.cos(a) + 0.02, 0.017)
    for z in (1.06, 0.93, 0.8):
        coal(0, -0.31 - (0.93 - z) * 0.12, z, 0.032)
    carrot = tube([(0, 0, 0), (0.005, -0.09, 0.005), (0, -0.19, 0.0), (0.01, -0.29, -0.012)], lambda k: 0.044 * (1 - k) + 0.006, 12)
    m.add(carrot, 'timber', '#f07a1c', T(0, -0.2, 1.355))
    # Twig arms, a scarf and a proper hat.
    for s in (1, -1):
        m.add(tube([(s * 0.27, 0, 0.98), (s * 0.44, -0.03, 1.07), (s * 0.6, -0.02, 1.2), (s * 0.72, -0.05, 1.26)], lambda k: 0.024 * (1 - k * 0.5), 7), 'bark', '#6b4a32')
        for dx, dz, dy in ((0.09, 0.12, 0.02), (0.13, -0.01, -0.05), (-0.01, 0.14, -0.04)):
            m.add(tube([(s * 0.6, -0.02, 1.2), (s * (0.6 + dx), -0.02 + dy, 1.2 + dz)], lambda k: 0.013 * (1 - k * 0.5), 5), 'bark', '#6b4a32')
    red, white = '#c9202c', '#f6efe2'
    bm = ring(0.205, 0.062, 36, 10)
    push(bm, lambda p, n: Vector((p.x, p.y, p.z * 0.95 + 0.018 * math.sin(math.atan2(p.y, p.x) * 3))))
    m.add(bm, 'cloth', lambda p, n: red if int((math.atan2(p.y, p.x) + PI) / TAU * 12) % 2 else white, T(0, 0, 1.13))
    for x, L in ((0.09, 0.36), (0.17, 0.28)):
        bm = box(0.1, 0.035, L)
        m.add(bm, 'cloth', lambda p, n: red if int(p.z * 14) % 2 else white, T(x, -0.255, 1.1 - L / 2, rx=-0.13, ry=-0.1), bevel=0.012, sub=5)
    hat = lathe([(0, 0), (0.29, 0), (0.3, 0.012), (0.29, 0.03), (0.175, 0.035), (0.165, 0.2), (0.18, 0.33), (0.17, 0.345), (0, 0.35)], 32)
    H = T(0.02, 0.01, 1.5, rx=-0.05, ry=0.12)
    m.add(hat, 'cloth', '#23242c', H)
    m.add(lathe([(0.176, 0.036), (0.18, 0.04), (0.176, 0.1), (0.17, 0.105)], 32, False), 'cloth', '#c9202c', H)
    for x in (-0.03, 0.01, 0.045):
        m.add(ico(0.022, 2), 'candy', '#e0303a', H @ T(x, -0.19, 0.075 + abs(x)))
    m.add(lumpy(lathe([(0.17, 0), (0.18, 0.02), (0.12, 0.05), (0, 0.06)], 20), 0.03, 6, seed), 'snow', '#ffffff', H @ T(0, 0, 0.345))
    return m.build()


def crystal(seed, name='crystal'):
    m = Model(f'{name}_{seed}', seed)
    g = m.r
    n = 6 + seed % 3
    for i in range(n):
        big = 1 if i == 0 else g.uniform(0.35, 0.72)
        h, r = 1.55 * big, 0.2 * (0.55 + 0.45 * big)
        a = i * 2.4 + g.uniform(-0.3, 0.3)
        d = 0 if i == 0 else g.uniform(0.16, 0.34)
        lean = 0.05 if i == 0 else g.uniform(0.2, 0.62)
        sides = 6
        bm = bmesh.new()
        rr = [r * g.uniform(0.82, 1.12) for _ in range(sides)]
        rows = []
        for z, k in ((-0.2, 0.7), (h * 0.32, 1), (h * 0.74, 0.86)):
            rows.append([bm.verts.new((rr[j] * k * math.cos(j * TAU / sides), rr[j] * k * math.sin(j * TAU / sides), z + (g.uniform(-0.07, 0.07) * h if k == 0.86 else 0))) for j in range(sides)])
        tip = bm.verts.new((g.uniform(-0.3, 0.3) * r, g.uniform(-0.3, 0.3) * r, h))
        for p, q in zip(rows, rows[1:]):
            for j in range(sides):
                bm.faces.new((p[j], p[(j + 1) % sides], q[(j + 1) % sides], q[j]))
        for j in range(sides):
            bm.faces.new((rows[-1][j], rows[-1][(j + 1) % sides], tip))
        bm.faces.new(rows[0][::-1])
        z1 = h
        m.add(bm, 'crystal_tint', lambda p, q, z1=z1: mix('#7f94b8', '#ffffff', smooth(-0.05, z1 * 0.85, p.z)), T(d * math.cos(a), d * math.sin(a), 0, rz=a) @ T(ry=lean), bevel=0.016, seg=1, sharp=0.4)
    if name == 'crystal':
        m.add(lumpy(ico(0.55, 3), 0.12, 2.4, seed), 'snow', '#eef6ff', T(0, 0, -0.04, s=(1, 1, 0.24)))
    else:
        m.add(lumpy(ico(0.5, 3), 0.2, 2.6, seed), 'stone', '#6a6290', T(0, 0, -0.03, s=(1, 1, 0.3)))
    return m.build(ao=0.5)


def iceblock(seed):
    m = Model(f'iceblock_{seed}', seed)
    bm = box(0.9, 0.86, 0.74)
    for v in bm.verts:
        v.co += Vector([m.r.uniform(-0.07, 0.07) for _ in range(3)])
    m.add(bm, 'ice', '#b9e6fb', T(0, 0, 0.36), bevel=0.06, seg=3)
    m.add(box(0.42, 0.4, 0.34), 'ice', '#a4dcf8', T(0.5, -0.42, 0.16, rz=0.6, ry=0.05), bevel=0.04, seg=3)
    top = lathe([(0.6, 0), (0.6, 0.05), (0.52, 0.11), (0.3, 0.15), (0, 0.16)], 32)
    push(top, lambda p, n: Vector((max(-0.46, min(0.46, p.x * 1.05)), max(-0.44, min(0.44, p.y * 1.05)), p.z - (0.12 * max(0, fbm(p, 4, 2)) + 0.03 if p.z < 0.02 else 0))))
    m.add(lumpy(top, 0.05, 3, seed), 'snow', '#ffffff', T(0, 0, 0.7))
    m.add(lumpy(ico(0.72, 3), 0.1, 2.4, seed), 'snow', '#e8f2fc', T(0.1, -0.05, -0.05, s=(1, 1, 0.2)))
    return m.build()


# ---------- space ----------
def antenna(seed):
    m = Model(f'antenna_{seed}', seed)
    H = 2.0
    legs = [(math.cos(i * TAU / 3 + 0.3), math.sin(i * TAU / 3 + 0.3)) for i in range(3)]
    for x, y in legs:
        m.add(tube([(x * 0.3, y * 0.3, 0), (x * 0.09, y * 0.09, H)], 0.024, 8), 'iron', '#c9d0dc')
        m.add(box(0.16, 0.16, 0.06), 'iron', '#6d7590', T(x * 0.3, y * 0.3, 0.02), bevel=0.012)
    for k in range(6):
        z0, z1 = H * k / 6, H * (k + 1) / 6
        for i in range(3):
            (a, b), (c, d) = legs[i], legs[(i + 1) % 3]
            r0, r1 = 0.3 - 0.21 * z0 / H, 0.3 - 0.21 * z1 / H
            m.add(tube([(a * r0, b * r0, z0), (c * r1, d * r1, z1)], 0.011, 5), 'iron', '#aab2c4')
            m.add(tube([(a * r1, b * r1, z1), (c * r1, d * r1, z1)], 0.011, 5), 'iron', '#aab2c4')
    m.add(box(0.26, 0.26, 0.16), 'painted', '#f0f2f6', T(0, 0, H + 0.04), bevel=0.03)
    # The dish looks up and out, with its feed on three struts.
    D = T(0, -0.1, H + 0.02, rx=1.0)
    m.add(lathe([(0, 0.0), (0.2, 0.03), (0.38, 0.11), (0.52, 0.22), (0.54, 0.24), (0.51, 0.24), (0.37, 0.14), (0.2, 0.06), (0, 0.035)], 36), 'painted', lambda p, n: '#ffffff', D)
    m.add(ring(0.53, 0.018, 40, 8), 'painted', '#ff8a3c', D @ T(0, 0, 0.235))
    for i in range(3):
        a = i * TAU / 3
        m.add(tube([(0.4 * math.cos(a), 0.4 * math.sin(a), 0.15), (0.03 * math.cos(a), 0.03 * math.sin(a), 0.46)], 0.01, 5), 'iron', '#aab2c4', D)
    m.add(lathe([(0, 0.4), (0.05, 0.41), (0.05, 0.48), (0.03, 0.52), (0, 0.53)], 14), 'painted', '#ff8a3c', D)
    m.add(tube([(0.05, 0.05, H + 0.1), (0.05, 0.05, H + 0.62)], 0.014, 6), 'iron', '#aab2c4')
    m.add(ico(0.055, 2), 'lamp', '#ff3b30', T(0.05, 0.05, H + 0.66))
    m.add(box(0.3, 0.2, 0.36), 'painted', '#dfe4ee', T(-0.32, 0.2, 0.18, rz=0.5), bevel=0.025)
    for i in range(3):
        m.add(ico(0.02, 1), 'lamp', ('#46ffb0', '#ffd23f', '#46c8ff')[i], T(-0.32, 0.2, 0.18, rz=0.5) @ T(-0.08 + i * 0.08, -0.105, 0.08))
    return m.build()


def alienplant(seed):
    m = Model(f'alienplant_{seed}', seed)
    g = m.r
    glow = ('#5fffd8', '#ff7df2', '#b8ff6a')[seed % 3]
    if seed % 2:
        # Curling stalks that end in lamps.
        for i in range(5):
            a = i * TAU / 5 + g.uniform(-0.3, 0.3)
            h = g.uniform(0.55, 0.95)
            path, p, t = [], Vector((0.04 * math.cos(a), 0.04 * math.sin(a), 0)), PI / 2
            for k in range(16):
                path.append(p.copy())
                t -= 0.05 + (k / 15) ** 2 * 0.55
                p = p + Vector((math.cos(a) * math.cos(t), math.sin(a) * math.cos(t), math.sin(t))) * h / 12
            m.add(tube(path, lambda k: 0.036 * (1 - k * 0.55), 8), 'skin', lambda p, n: mix('#2b2160', '#5b46b8', smooth(0, 0.7, p.z)))
            m.add(lumpy(ico(0.085, 3), 0.01, 12, i), 'lamp', glow, T(*path[-1]))
            m.add(lathe([(0.03, 0), (0.075, 0.03), (0.095, 0.085), (0.085, 0.085), (0.05, 0.03), (0, 0.02)], 10), 'skin', '#7a5ce0', T(*path[-1]) @ T(0, 0, 0.02, rx=PI))
    else:
        # A cluster of caps with gills that shine.
        for i in range(4):
            a, d = i * 2.4, 0.0 if i == 0 else 0.2
            s = 1 if i == 0 else g.uniform(0.4, 0.65)
            M = T(d * math.cos(a), d * math.sin(a), 0, ry=0.18 * math.cos(a), rx=-0.18 * math.sin(a), s=s)
            m.add(lathe([(0.07, 0), (0.045, 0.1), (0.035, 0.4), (0.05, 0.62)], 14), 'skin', lambda p, n: mix('#4b3a9a', '#b9a8ff', smooth(0, 0.6, p.z)), M)
            m.add(lathe([(0.05, 0.6), (0.16, 0.585), (0.27, 0.54), (0.26, 0.56), (0.15, 0.62), (0.05, 0.64)], 32, False), 'lamp', glow, M)
            cap = lathe([(0.27, 0.535), (0.285, 0.545), (0.27, 0.6), (0.22, 0.69), (0.13, 0.76), (0, 0.785)], 32)
            m.add(cap, 'skin', lambda p, n: mix('#6a34c8', '#ff7be8', smooth(0.5, 0.85, p.z)), M)
            for k in range(7):
                b, q = k * 2.4, 0.07 + 0.028 * k
                z = 0.785 - (q / 0.27) ** 2 * 0.2
                m.add(ico(0.022 + 0.008 * (k % 3), 2), 'lamp', glow, M @ T(q * math.cos(b), q * math.sin(b), z, s=(1, 1, 0.5)))
    m.add(lumpy(ico(0.24, 3), 0.08, 4, seed), 'moss', '#3b2f86', T(0, 0, -0.02, s=(1, 1, 0.22)))
    return m.build(reach=0.3)


# ---------- woods and stones ----------
def mushroom(seed):
    m = Model(f'mushroom_{seed}', seed)
    g = m.r
    red = ('#c8201c', '#d8742a')[seed % 2]
    for i, (x, y, s) in enumerate(((0, 0, 1), (0.2, -0.1, 0.62), (-0.14, -0.16, 0.45), (-0.16, 0.12, 0.7))[: 3 + seed % 2]):
        M = T(x, y, 0, rx=g.uniform(-0.16, 0.16), ry=g.uniform(-0.16, 0.16), s=s)
        m.add(lathe([(0.075, 0), (0.085, 0.03), (0.055, 0.1), (0.045, 0.22), (0.05, 0.31)], 18), 'cap', lambda p, n: mix('#cdb48c', '#fff6e4', smooth(0, 0.16, p.z)), M)
        skirt = lathe([(0.048, 0.22), (0.075, 0.2), (0.095, 0.17), (0.09, 0.168), (0.05, 0.205)], 20, False)
        m.add(push(skirt, lambda p, n: p + Vector((0, 0, 0.008 * math.sin(math.atan2(p.y, p.x) * 7)))), 'cap', '#f6ead0', M)
        gills = lathe([(0.05, 0.31), (0.12, 0.29), (0.2, 0.265)], 60, False)
        m.add(push(gills, lambda p, n: p + Vector((0, 0, 0.012 * (1 if round(math.atan2(p.y, p.x) / TAU * 60) % 2 else -1) * smooth(0.05, 0.1, math.hypot(p.x, p.y))))), 'cap', '#efdcb8', M)
        cap = lathe([(0.2, 0.262), (0.215, 0.268), (0.212, 0.3), (0.18, 0.37), (0.12, 0.42), (0.06, 0.44), (0, 0.445)], 30)
        m.add(lumpy(cap, 0.012, 8, i), 'cap', lambda p, n: mix('#8a1410', red, smooth(0.1, 0.42, p.z / s)), M)
        for k in range(13):
            b, q = k * 2.4 + i, 0.035 + 0.0135 * k
            z = 0.448 - (q / 0.212) ** 2.2 * 0.16
            m.add(lumpy(ico(0.016 + 0.008 * g.random(), 2), 0.006, 30, k), 'cap', '#fff6e6', M @ T(q * math.cos(b), q * math.sin(b), z, s=(1, 1, 0.55)), wear=0)
    return m.build(reach=0.2)


def rock_shape(seed, size, cuts=15, flat_=0.72, sub=5, ledge=0.5):
    import random
    g = random.Random(seed)
    bm = ico(1, sub)
    dirs = []
    for _ in range(cuts):
        d = Vector((g.gauss(0, 1), g.gauss(0, 1), g.gauss(0, 0.75))).normalized()
        dirs.append((d, g.uniform(0.66, 0.98)))

    def f(p, n):
        d = p.normalized()
        r = 1.12 + 0.1 * fbm(d + Vector((seed, 0, 0)), 1.2, 3)
        for q, h in dirs:
            c = d.dot(q)
            if c > 0.05:
                k = h / c
                # Broken faces meet at worn edges.
                w = max(0, 1 - abs(k - r) / 0.055)
                r = min(r, k) - 0.014 * w * w
        v = d * r
        v += d * (0.045 * fbm(v + Vector((0, seed, 0)), 2.6, 5) + 0.018 * fbm(v, 8, 3))
        s = v.z * 5 + 1.3 * fbm(v, 1.1, 2)
        v += Vector((d.x, d.y, 0)) * ledge * 0.045 * (smooth(0.35, 0.65, s % 1) - 0.5) * (1 - abs(d.z))
        return Vector((v.x * size[0], v.y * size[1], v.z * size[2]))

    push(bm, f)
    return bm


def rock(seed, name='rock', size=(1.25, 1.0, 0.85), tris=1400, sink=0.35, extra=True, ledge=0.5):
    m = Model(f'{name}_{seed}', seed)
    g = m.r
    col = lambda z1: lambda p, n: mix(mix('#8e8a86', '#ffffff', 0.5 + 0.9 * fbm(p, 1.6, 4)), '#6a6560', smooth(0.25, -0.05, p.z / z1) * 0.7)
    sizes = [(0, 0, size)]
    if extra:
        for k in range(1 + seed % 3):
            a = g.uniform(0, TAU)
            s = g.uniform(0.28, 0.46)
            sizes.append((math.cos(a) * size[0] * 0.92, math.sin(a) * size[1] * 0.92, tuple(q * s for q in size)))
    for k, (x, y, s) in enumerate(sizes):
        bm = rock_shape(seed * 13 + k, s, 13 + seed % 5, ledge=ledge)
        if name == 'cliff':
            # It stands on the ground: straight down from its waist, and spreading a little.
            push(bm, lambda p, n: Vector((p.x, p.y, p.z)) if p.z > 0.1 else Vector((*(Vector((p.x, p.y)).normalized() * max(math.hypot(p.x, p.y), 0.82 + 0.12 * fbm(p, 2, 3)) * (1 + 0.35 * min(0.5, 0.1 - p.z))), max(p.z, -0.45))))
        want = tris if k == 0 else tris // 4
        reduce(bm, want)
        m.add(bm, 'stone_tint', col(s[2]), T(x, y, s[2] * (1 - sink) * 0.8, rz=g.uniform(0, TAU)), sharp=0.75)
    return m.build(reach=0.8)


def sign(seed):
    """The tee sign's woodwork: two turned posts, a framed board and a little shingled roof (the game writes on it)."""
    m = Model('sign', seed)
    W, H = 2.0, 1.3
    dark, mid_, pale = '#7a4a28', '#a86a38', '#c98f55'
    for s in (-1, 1):
        x = s * (W / 2 + 0.02)
        m.add(lathe([(0.085, -1.75), (0.085, 0.3), (0.1, 0.33), (0.1, 0.4), (0.075, 0.45), (0.07, 0.95), (0.09, 1.0), (0.09, 1.9), (0.075, 1.95), (0.105, 2.0), (0.11, 2.05), (0.09, 2.1), (0.055, 2.13), (0.085, 2.19), (0.09, 2.25), (0.06, 2.31), (0, 2.33)], 14), 'timber_y', mix(dark, mid_, 0.35), T(x, 0.04, 0))
        m.add(lathe([(0.092, 0.62), (0.098, 0.64), (0.098, 0.7), (0.092, 0.72)], 14, False), 'iron', '#5a524c', T(x, 0.04, 0))
    B = T(0, 0, 1.32, rx=-0.14)
    n = 6
    for i in range(n):
        h = (H + 0.06) / n
        c = mix(mid_, (dark, pale)[i % 2], m.r.random() * 0.5)
        m.add(box(W + 0.02, 0.05, h - 0.008), 'timber', c, B @ T(0, 0.012, -H / 2 - 0.03 + h * (i + 0.5)), bevel=0.008)
    for z in (-1, 1):
        m.add(box(W + 0.24, 0.12, 0.1), 'timber', mix(mid_, pale, 0.4), B @ T(0, 0, z * (H / 2 + 0.05)), bevel=0.02, seg=3)
    for s in (-1, 1):
        m.add(box(0.1, 0.115, H + 0.02), 'timber_y', mix(mid_, pale, 0.4), B @ T(s * (W / 2 + 0.05), 0, 0), bevel=0.02, seg=3)
        for z in (-1, 1):
            m.add(lathe([(0.03, 0), (0.03, 0.01), (0.018, 0.022), (0, 0.025)], 10), 'brass', '#d9a94a', B @ T(s * (W / 2 + 0.05), -0.058, z * (H / 2 + 0.05), rx=PI / 2))
    # The roof: two rows of shingles a side on a ridge beam.
    for side in (-1, 1):
        R_ = B @ T(0, 0, H / 2 + 0.27) @ T(rx=side * 0.62)
        for row in range(3):
            k = 13
            for i in range(k):
                w = (W + 0.5) / k
                x = -(W + 0.5) / 2 + w * (i + 0.5) + (w / 2 if row % 2 else 0)
                if row % 2 and i == k - 1:
                    continue
                c = mix('#a5482c', ('#7c2f20', '#c96a3c')[m.r.random() > 0.5], m.r.random() * 0.6)
                m.add(box(w - 0.012, 0.15, 0.026), 'timber_z', c, R_ @ T(x, side * (0.075 + row * 0.085) * 1.0, -0.004 + 0.012 * (2 - row) + m.r.random() * 0.006, rx=-side * 0.09, rz=m.r.uniform(-0.02, 0.02)), bevel=0.007, seg=1)
    m.add(tube([(-(W + 0.54) / 2, 0, 0), ((W + 0.54) / 2, 0, 0)], 0.036, 10), 'timber', dark, B @ T(0, 0, H / 2 + 0.285), bevel=0.01, seg=1)
    for s in (-1, 1):
        m.add(box(0.06, 0.3, 0.06), 'timber_z', dark, B @ T(s * (W / 2 + 0.05), 0, H / 2 + 0.15), bevel=0.01)
        m.add(box(0.06, 0.06, 0.2), 'timber_y', dark, B @ T(s * (W / 2 + 0.05), 0, H / 2 + 0.18), bevel=0.01)
    return m.build(ground=False, reach=0.3)


def reduce(bm, want):
    import bpy
    me = bpy.data.meshes.new('t')
    bm.to_mesh(me)
    ob = bpy.data.objects.new('t', me)
    bpy.context.scene.collection.objects.link(ob)
    d = ob.modifiers.new('d', 'DECIMATE')
    d.ratio = min(1, want / len(me.polygons))
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    bm.clear()
    bm.from_mesh(ev.to_mesh())
    bpy.data.objects.remove(ob)


def pebble(seed):
    m = Model(f'pebble_{seed}', seed)
    g = m.r
    for i in range(4 + seed % 3):
        s = g.uniform(0.05, 0.13)
        a, d = i * 2.4, 0.07 * math.sqrt(i) * 1.6
        bm = lumpy(ico(1, 3), 0.24, 0.8, seed * 5 + i, 2)
        reduce(bm, 300)
        c = ('#ffffff', '#cfc6ba', '#a9a6a4', '#e6d6c2')[g.randrange(4)]
        m.add(bm, 'stone_tint', c, T(d * math.cos(a), d * math.sin(a), s * 0.3, rz=g.uniform(0, 6), s=(s * 1.25, s, s * 0.62)))
    return m.build(reach=0.12)


def stump(seed):
    m = Model(f'stump_{seed}', seed)
    n, rows = 40, 9
    bm = bmesh.new()
    v = []
    H = 0.55
    for k in range(rows):
        z = H * k / (rows - 1)
        row = []
        for j in range(n):
            a = j * TAU / n
            root = max(0, math.cos(a * 5 + seed)) ** 2 * math.exp(-z * 7) * 0.32
            r = 0.36 + root + 0.05 * math.exp(-z * 5) + 0.02 * math.cos(a * 11) + 0.03 * fbm((math.cos(a), math.sin(a), z), 2, 3)
            row.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z - 0.03 + (0.02 * math.cos(a * 3) if k == rows - 1 else 0))))
        v.append(row)
    for p, q in zip(v, v[1:]):
        for j in range(n):
            bm.faces.new((p[j], p[(j + 1) % n], q[(j + 1) % n], q[j]))
    m.add(bm, 'bark', lambda p, nn: mix('#4f7a2c', '#8a6244', smooth(0.02, 0.2, p.z + 0.15 * fbm(p, 3, 2))))
    top = bmesh.new()
    rings = []
    for k in range(9):
        q = 1 - k / 8
        rings.append([top.verts.new((x.co.x * q, x.co.y * q, x.co.z * 1 + (0.008 if k % 2 else 0) - 0.015 * (1 - q))) for x in v[-1]])
    for p, q in zip(rings, rings[1:]):
        for j in range(n):
            try:
                top.faces.new((p[j], p[(j + 1) % n], q[(j + 1) % n], q[j]))
            except ValueError:
                pass
    bmesh.ops.remove_doubles(top, verts=top.verts, dist=0.002)
    m.add(top, 'timber', lambda p, nn: mix('#c08a50', '#eac893', 0.5 + 0.5 * math.sin(math.hypot(p.x, p.y) * 75)))
    for i, (a, z) in enumerate(((0.6, 0.3), (0.95, 0.2), (3.6, 0.34))):
        shelf = lathe([(0, 0.05), (0.07, 0.045), (0.12, 0.02), (0.125, 0.005), (0.08, -0.01), (0, -0.015)], 18)
        m.add(shelf, 'cap', lambda p, nn: mix('#c87a3a', '#fff0d4', smooth(0.44, 0.52, math.hypot(p.x, p.y))), T(0.38 * math.cos(a), 0.38 * math.sin(a), z))
    return m.build()


MODELS = {
    'crate_1': lambda: crate(1), 'crate_2': lambda: crate(2, True), 'barrel_1': lambda: barrel(1), 'barrel_2': lambda: barrel(2),
    'chimney_1': lambda: chimney(1), 'chimney_2': lambda: chimney(2), 'pipe_1': lambda: pipe(1), 'pipe_2': lambda: pipe(2),
    'gear_1': lambda: gear(1), 'gear_2': lambda: gear(2), 'gear_3': lambda: gear(3),
    'lollipop_1': lambda: lollipop(1), 'lollipop_2': lambda: lollipop(2),
    'gumdrop_1': lambda: gumdrop(1), 'gumdrop_2': lambda: gumdrop(2), 'gumdrop_3': lambda: gumdrop(3),
    'candycane_1': lambda: candycane(1), 'donut_1': lambda: donut(1), 'donut_2': lambda: donut(2), 'donut_4': lambda: donut(4),
    'cupcake_1': lambda: cupcake(1), 'cupcake_2': lambda: cupcake(2), 'jellybean_1': lambda: jellybean(1), 'jellybean_2': lambda: jellybean(2),
    'snowman_1': lambda: snowman(1), 'crystal_1': lambda: crystal(1), 'crystal_2': lambda: crystal(2),
    'geode_1': lambda: crystal(3, 'geode'), 'geode_2': lambda: crystal(4, 'geode'), 'iceblock_1': lambda: iceblock(1),
    'antenna_1': lambda: antenna(1), 'alienplant_1': lambda: alienplant(1), 'alienplant_2': lambda: alienplant(2), 'alienplant_3': lambda: alienplant(3),
    'mushroom_1': lambda: mushroom(1), 'mushroom_2': lambda: mushroom(2), 'stump_1': lambda: stump(1),
    'rock_1': lambda: rock(1), 'rock_2': lambda: rock(2, size=(1.0, 1.1, 1.05)), 'rock_3': lambda: rock(3, size=(1.45, 1.0, 0.7)),
    'rock_4': lambda: rock(4, size=(0.9, 0.85, 1.35)), 'cliff_1': lambda: rock(5, 'cliff', (1.2, 1.0, 1.0), 1500, 0, False, 1.5), 'cliff_2': lambda: rock(8, 'cliff', (1.0, 1.0, 1.0), 1500, 0, False, 1.8),
    'cliff_3': lambda: rock(11, 'cliff', (1.1, 0.9, 1.1), 1500, 0, False, 1.3), 'sign': lambda: sign(1),
    'pebble_1': lambda: pebble(1), 'pebble_2': lambda: pebble(2),
}

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1 :]
    clean()
    for name in args[1:] or MODELS:
        ob = MODELS[name]()
        ob.name = ob.data.name = name
    export(args[0])

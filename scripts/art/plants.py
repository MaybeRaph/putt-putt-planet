"""
Grows the trees and plants. Two steps:

    blender --background --python scripts/art/plants.py -- leaves <leaves.png>
    blender --background --python scripts/art/plants.py -- <out.glb> [name ...]

The first pictures the leaf sprays (a sheet: how light they are, and their outline); the world
colours them. The second makes the models, whose leaves are bent cards wearing those sprays: their
colour holds how high (red) and how far out (green) they grow, and a number of their own (blue).
scripts/build-props.ts packs both.
"""
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import TAU, Model, T, box, clean, cyl, export, fbm, ico, lathe, lumpy, mix, push, smooth, tube  # noqa: E402

PI = math.pi
# Where each spray lies on the sheet: left, bottom, width, height.
THIRD = 1 / 3
SPRAY = {
    'broad': (0, THIRD, 0.5, THIRD), 'round': (0.5, THIRD, 0.5, THIRD), 'bough': (0, 0, 0.5, THIRD), 'frond': (0.5, 0, 0.25, THIRD), 'small': (0.75, 0, 0.25, THIRD),
    'blossom': (0, 2 * THIRD, 0.5, THIRD), 'maple': (0.5, 2 * THIRD, 0.5, THIRD),
}


# ---------- the leaf sheet ----------
def leaf(length, width, shape=1.0, fold=0.35, curl=0.25, rows=9):
    """One leaf along +y, folded at its rib."""
    bm = bmesh.new()
    tone = bm.loops.layers.float_color.new('Color')
    L = []
    for i in range(rows):
        t = i / (rows - 1)
        w = width * 0.5 * (math.sin(PI * t ** (0.75 * shape)) ** 0.8) * (1 - 0.1 * t)
        z = -curl * length * t * t
        row = []
        for k in (-1, -0.5, 0, 0.5, 1):
            row.append(bm.verts.new((w * k, length * t, z + abs(k) * w * fold)))
        L.append(row)
    for i, (a, b) in enumerate(zip(L, L[1:])):
        for k in range(4):
            f = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            f.smooth = True
            for lp in f.loops:
                edge = abs(lp.vert.co.x) / (width * 0.5 + 1e-6)
                vein = 0.07 * (i % 2) + (0.16 if abs(lp.vert.co.x) < 1e-5 else 0)
                c = 0.62 + vein + 0.1 * edge
                lp[tone] = (c, c, c, 1)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    return bm


class Spray:
    def __init__(self):
        self.bm = bmesh.new()
        self.bm.loops.layers.float_color.new('Color')

    def put(self, bm, m, tone=1.0):
        lay = bm.loops.layers.float_color.get('Color') or bm.loops.layers.float_color.new('Color')
        for f in bm.faces:
            for lp in f.loops:
                c = lp[lay][0] or 0.4
                lp[lay] = (c * tone, c * tone, c * tone, 1)
        bm.transform(m)
        me = bpy.data.meshes.new('t')
        bm.to_mesh(me)
        bm.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)

    def done(self):
        me = bpy.data.meshes.new('spray')
        self.bm.to_mesh(me)
        ob = bpy.data.objects.new('spray', me)
        bpy.context.scene.collection.objects.link(ob)
        me.materials.append(paper())
        return ob


def paper():
    m = bpy.data.materials.get('paper')
    if m:
        return m
    m = bpy.data.materials.new('paper')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    v = nt.nodes.new('ShaderNodeVertexColor')
    v.layer_name = 'Color'
    nt.links.new(v.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.6
    return m


def spray_round(size, n, seed, wide=0.62, spread=0.37, shape=1.0):
    """A clump: leaves point outward from a twig, the ones on top lying over the ones below."""
    g = random.Random(seed)
    s = Spray()
    s.put(tube([(0, -0.5, -0.1), (0.01, -0.2, -0.05), (0, 0.1, 0)], lambda k: 0.016 * (1 - k * 0.5), 6), Matrix(), 0.7)
    for i in range(n):
        q = (i + 0.5) / n
        r = spread * (1 - q) ** 0.6
        a = i * 2.39996 + g.uniform(-0.25, 0.25)
        x, y = r * math.cos(a), r * math.sin(a) * 1.0
        ang = math.atan2(y + 0.1, x) - PI / 2 + g.uniform(-0.45, 0.45)
        k = size * g.uniform(0.82, 1.15)
        s.put(leaf(k, k * wide, shape), T(x * 0.8, y * 0.8 - 0.02, q * 0.22, rz=ang) @ T(rx=-0.25 - 0.3 * (1 - q), ry=g.uniform(-0.35, 0.35)), g.uniform(0.84, 1.14) * (0.72 + 0.38 * q))
    return s.done()


def spray_bough(seed):
    """A fir branch seen from above, pointing up the picture."""
    g = random.Random(seed)
    s = Spray()

    def twig(p, a, L, w, z, tone):
        n = max(6, int(L / 0.0105))
        for i in range(n):
            t = i / n
            c = (p[0] + math.sin(-a) * L * t, p[1] + math.cos(a) * L * t)
            for side in (-1, 1, 0):
                ln = w * (1 - 0.5 * t) * g.uniform(0.8, 1.15)
                b = a - side * g.uniform(0.6, 0.95) + g.uniform(-0.12, 0.12)
                bm = bmesh.new()
                lay = bm.loops.layers.float_color.new('Color')
                hw = 0.0062
                v = [bm.verts.new(q) for q in ((-hw, 0, 0), (hw, 0, 0), (hw * 0.7, ln * 0.7, 0.002), (0, ln, 0), (-hw * 0.7, ln * 0.7, 0.002))]
                f = bm.faces.new(v)
                for lp in f.loops:
                    q = 0.55 + 0.4 * (lp.vert.co.y / ln)
                    lp[lay] = (q, q, q, 1)
                s.put(bm, T(c[0], c[1], z + (0.012 if side == 0 else 0) + g.uniform(0, 0.012), rz=b) @ T(rx=0.25 + g.uniform(-0.2, 0.3), ry=side * 0.5), tone * g.uniform(0.8, 1.15))
        s.put(tube([(p[0], p[1], z), (p[0] + math.sin(-a) * L * 0.8, p[1] + math.cos(a) * L * 0.8, z)], lambda k: 0.007 * (1 - 0.6 * k), 5), Matrix(), 0.7)

    n = 8
    for i in range(n):
        t = (i + 0.4) / n
        for side in (-1, 1):
            L = 0.43 * (1 - t) ** 0.75 + 0.05
            a = -side * (0.98 - 0.28 * t) + g.uniform(-0.07, 0.07)
            twig((0, -0.47 + 0.8 * (t + (0.03 if side > 0 else 0))), a, L, 0.056, 0.01 * i, 0.86 + 0.12 * (i % 2))
            if L > 0.2:
                for k in (0.42, 0.68):
                    p = (math.sin(-a) * L * k, -0.47 + 0.8 * (t + (0.03 if side > 0 else 0)) + math.cos(a) * L * k)
                    twig(p, a + side * 0.6, L * 0.32, 0.046, 0.01 * i + 0.01, 0.95)
    twig((0, -0.48), 0, 0.93, 0.066, 0.12, 1.12)
    return s.done()


def spray_frond(seed):
    s = Spray()
    n = 19
    for i in range(n):
        t = (i + 0.3) / n
        L = 0.235 * math.sin(PI * min(1, 0.16 + t * 0.86)) ** 0.8 + 0.012
        for side in (-1, 1):
            s.put(leaf(L, 0.062 * (1 - 0.45 * t), 0.8, 0.3, 0.12, 7), T(0, -0.48 + t * 0.93, 0.002 * i, rz=-side * (1.22 - 0.5 * t)), 0.86 + 0.24 * t + 0.05 * side)
    s.put(tube([(0, -0.5, 0.03), (0, 0.47, 0.03)], lambda k: 0.011 * (1 - 0.75 * k), 6), Matrix(), 0.95)
    return s.done()


def spray_blossom(seed):
    """Cherry blossom: a crowd of five-petalled flowers and a few buds on a twig."""
    g = random.Random(seed)
    s = Spray()
    s.put(tube([(0, -0.5, -0.1), (0.02, -0.15, -0.05), (-0.03, 0.2, 0)], lambda k: 0.014 * (1 - k * 0.6), 6), Matrix(), 0.4)
    n = 46
    for i in range(n):
        q = (i + 0.5) / n
        r = 0.42 * (1 - q) ** 0.6
        a = i * 2.39996 + g.uniform(-0.3, 0.3)
        k = 0.088 * g.uniform(0.85, 1.15)
        M = T(r * math.cos(a), r * math.sin(a), q * 0.2, rx=-math.sin(a) * r * 1.6 + g.uniform(-0.3, 0.3), ry=math.cos(a) * r * 1.6 + g.uniform(-0.3, 0.3), rz=g.uniform(0, 6))
        tone = g.uniform(0.86, 1.12) * (0.78 + 0.3 * q)
        for p in range(5):
            s.put(leaf(k, k * 0.95, 1.3, 0.22, -0.22, 7), M @ T(rz=p * TAU / 5) @ T(0, k * 0.08, 0.0), tone * (1.5 if p % 2 else 1.42))
        s.put(lathe([(k * 0.2, 0), (k * 0.16, k * 0.12), (0, k * 0.16)], 8, False), M, tone * 0.8)
        for p in range(6):
            c = p * TAU / 6 + 0.4
            s.put(ico(k * 0.05, 1), M @ T(k * 0.34 * math.cos(c), k * 0.34 * math.sin(c), k * 0.2), tone * 0.7)
    return s.done()


def spray_maple(seed):
    g = random.Random(seed)
    s = Spray()
    s.put(tube([(0, -0.5, -0.1), (0, 0, 0)], 0.008, 6), Matrix(), 0.5)
    n = 44
    for i in range(n):
        q = (i + 0.5) / n
        r = 0.4 * (1 - q) ** 0.6
        a = i * 2.39996 + g.uniform(-0.3, 0.3)
        k = 0.15 * g.uniform(0.8, 1.15)
        M = T(r * math.cos(a), r * math.sin(a), q * 0.2, rx=g.uniform(-0.4, 0.4), ry=g.uniform(-0.4, 0.4), rz=a - PI / 2 + g.uniform(-0.5, 0.5))
        for p, ln in ((0, 1.0), (-0.72, 0.86), (0.72, 0.86), (-1.4, 0.62), (1.4, 0.62), (-2.1, 0.34), (2.1, 0.34)):
            s.put(leaf(k * ln, k * 0.27, 0.9, 0.3, 0.15, 7), M @ T(rz=p), g.uniform(0.84, 1.1) * (0.75 + 0.35 * q))
    return s.done()


def leaves(out):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 40
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
    sun = bpy.data.lights.new('s', 'SUN')
    sun.energy = 2.6
    sun.angle = 0.3
    so = bpy.data.objects.new('s', sun)
    so.rotation_euler = (-0.75, -0.45, 0)
    sc.collection.objects.link(so)
    cam = bpy.data.cameras.new('c')
    cam.type = 'ORTHO'
    co = bpy.data.objects.new('c', cam)
    co.location = (0, 0, 5)
    sc.collection.objects.link(co)
    sc.camera = co
    N, NH = 1024, 1536
    sheet = np.zeros((NH, N, 4), np.float32)
    make = {
        'broad': lambda: spray_round(0.185, 74, 3, 0.6, 0.45),
        'round': lambda: spray_round(0.165, 84, 8, 0.88, 0.45, 1.15),
        'bough': lambda: spray_bough(4),
        'frond': lambda: spray_frond(1),
        'small': lambda: spray_round(0.125, 110, 5, 0.66, 0.4),
        'blossom': lambda: spray_blossom(6),
        'maple': lambda: spray_maple(2),
    }
    for name, (x, y, wd, hg) in SPRAY.items():
        ob = make[name]()
        if name == 'small':
            ob.scale = (0.58, 1.05, 1)
        W, H = int(wd * N), round(hg * NH)
        cam.ortho_scale = 1.0
        sc.render.resolution_x, sc.render.resolution_y = W, H
        p = os.path.join(os.path.dirname(out), f'_{name}.png')
        sc.render.filepath = p
        sc.render.image_settings.file_format = 'PNG'
        sc.render.image_settings.color_mode = 'RGBA'
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(p)
        a = np.empty(W * H * 4, np.float32)
        img.pixels.foreach_get(a)
        a = a.reshape(H, W, 4)
        solid = a[..., 3] > 0.5
        tone = a[..., 0]
        m, sd = tone[solid].mean(), tone[solid].std()
        tone = np.clip(0.5 + (tone - m) * min(0.17 / sd, 1.6), 0.06, 0.98)
        # Carry the colour out under the clear part, so edges don't darken with distance.
        k = a[..., 3] > 0.3
        tone = np.where(k, tone, 0)
        c = k.astype(np.float32)
        for _ in range(90):
            t2, c2 = tone * c, c.copy()
            for d in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                t2 = t2 + np.roll(tone * c, d, (0, 1))
                c2 = c2 + np.roll(c, d, (0, 1))
            tone = np.where(c > 0, tone, t2 / np.maximum(c2, 1e-6))
            c = np.where(c > 0, 1, (c2 > 0).astype(np.float32))
        tone = np.where(c > 0, tone, 0.5)
        X, Y = int(x * N), round(y * NH)
        sheet[Y : Y + H, X : X + W] = np.dstack([tone, tone, tone, a[..., 3]])
        bpy.data.objects.remove(ob)
        os.remove(p)
        print('pictured', name, 'covers', round(float(solid.mean()), 2))
    im = bpy.data.images.new('sheet', N, NH, alpha=True)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(sheet.ravel())
    im.file_format = 'PNG'
    im.save(filepath=out)


# ---------- cards ----------
class Cards:
    def __init__(self, name):
        self.name = name
        self.v, self.n, self.uv, self.c, self.f = [], [], [], [], []

    def card(self, spray, base, out, side, w, h, normal, color, bend=0.2, rows=3, cols=2, ridge=0.0, path=None):
        """A bent card from `base` along `out`; `normal(p)` lights it; `color(t, u)` gives (r, g, b)."""
        U, V, UW, UH = SPRAY[spray]
        face = side.cross(out).normalized()
        b0 = len(self.v)
        for i in range(rows):
            t = i / (rows - 1)
            for j in range(cols):
                u = j / (cols - 1) if cols > 1 else 0.5
                q = u * 2 - 1
                if path:
                    p, dir_, fc = path(t)
                else:
                    p, fc = base + out * (h * t) - face * (bend * h * t * t), face
                p = p + side * (q * w / 2) - fc * (ridge * w * abs(q) + (0 if ridge else bend * w * 0.35 * q * q))
                self.v.append(p)
                self.n.append(normal(p, t, fc).normalized())
                self.uv.append((U + UW * (0.01 + 0.98 * u), V + UH * (0.01 + 0.98 * t)))
                self.c.append((*[max(0, min(1, k)) for k in color(t, q)], 1))
        for i in range(rows - 1):
            for j in range(cols - 1):
                a = b0 + i * cols + j
                self.f += [(a, a + 1, a + 1 + cols), (a, a + 1 + cols, a + cols)]

    def build(self, mat):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        uv = me.uv_layers.new(name='UVMap')
        col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
        for l in me.loops:
            uv.data[l.index].uv = self.uv[l.vertex_index]
            col.data[l.index].color = self.c[l.vertex_index]
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0
        for p in me.polygons:
            p.use_smooth = True
        me.normals_split_custom_set_from_vertices([tuple(n) for n in self.n])
        me.materials.append(bpy.data.materials.get(mat) or bpy.data.materials.new(mat))
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        print(f'{self.name}: {len(me.polygons)} leaf triangles')
        return ob


def under(parent, child):
    child.parent = parent
    return parent


# ---------- wood ----------
def trunk(m, path, r0, r1, seed, roots=5, flare=0.9, mat='bark', color='#8a6a50', n=16, rows=16):
    """A trunk along a path, spreading into roots at its foot."""
    P = [Vector(p) for p in path]
    H = sum((b - a).length for a, b in zip(P, P[1:]))

    def at(t):
        t = max(0, min(1, t)) * (len(P) - 1)
        i = min(int(t), len(P) - 2)
        f = t - i
        a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        return 0.5 * ((2 * b) + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f**3)

    bm = bmesh.new()
    rings = []
    for i in range(rows):
        t = (i / (rows - 1)) ** 1.5
        c = at(t)
        r = r0 + (r1 - r0) * t**0.8
        ring = []
        for j in range(n):
            a = j * TAU / n
            foot = math.exp(-t * H * 3.4 / (r0 * 5))
            lobe = max(0, math.cos(a * roots + seed * 1.3 + 0.5 * math.sin(a + seed))) ** 1.6
            q = r * (1 + foot * (0.25 + lobe * flare) + 0.09 * math.cos(a * 3 + t * 5 + seed) + 0.05 * math.cos(a * 7 - t * 9))
            ring.append(bm.verts.new(c + Vector((q * math.cos(a), q * math.sin(a), -0.06 * foot))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for j in range(n):
            bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    bm.faces.new(rings[-1])
    col = lambda p, nn: mix(mix(color, '#4e6b2a', smooth(0.5, 0.0, p.z) * 0.5 * smooth(-0.2, 0.4, fbm(p, 2, 3))), '#ffffff', 0.05)
    m.add(bm, mat, col)
    return at


def limb(m, a, b, r0, r1, sag, seed, color, n=7, k=6, mat='bark'):
    a, b = Vector(a), Vector(b)
    g = random.Random(seed)
    L = (b - a).length
    j = [Vector([g.uniform(-1, 1) for _ in range(3)]) * L * 0.045 for _ in range(k)]
    pts = []
    for i in range(k):
        t = i / (k - 1)
        pts.append(a.lerp(b, t) + Vector((0, 0, sag * L * math.sin(PI * t))) + (j[i] if 0 < i < k - 1 else Vector()))
    m.add(tube(pts, lambda t: r0 + (r1 - r0) * t, n), mat, color)
    return pts


# ---------- broadleaf ----------
def canopy(name, blobs, spray, size, seed, density=1.0, skip=0.86, floor=-0.55, inner=0.5, flat=1.0, cards=None):
    """Leaf sprays all over a cluster of balls (centre, radius)."""
    g = random.Random(seed)
    cd = cards or Cards(name)
    lo = min(c.z - r for c, r in blobs)
    hi = max(c.z + r for c, r in blobs)
    mid = sum((c * r for c, r in blobs), Vector()) / sum(r for _, r in blobs)
    for bi, (c, r) in enumerate(blobs):
        for shell, dens, k in ((1.0, 1.0, 1.0), (0.62, inner, 1.25)):
            n = int(dens * density * 16 * (r * shell / size) ** 2) + 5
            for i in range(n):
                z = 1 - 2 * (i + 0.5) / n
                a = i * 2.39996 + bi
                d = Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z))
                d = (d + Vector([g.uniform(-0.16, 0.16) for _ in range(3)])).normalized()
                p = c + d * r * shell * g.uniform(0.9, 1.04)
                p.z = c.z + (p.z - c.z) * flat
                if d.z < floor or any((p - o).length < q * skip for oi, (o, q) in enumerate(blobs) if oi != bi):
                    continue
                s = size * g.uniform(0.82, 1.2) * k
                # Sprays lie on the ball like shingles, lifted at their tips.
                tan = Vector((0, 0, 1)) - d * d.z
                tan = tan.normalized() if tan.length > 0.15 else d.orthogonal().normalized()
                tan = Matrix.Rotation(g.uniform(-0.9, 0.9) + (PI if g.random() < 0.25 else 0), 3, d) @ -tan
                out = (tan + d * g.uniform(0.2, 0.75)).normalized()
                side = out.cross(d).normalized()
                own = g.random()
                far = (p - mid).normalized()
                nd = (d * 0.72 + far * 0.35 + Vector((0, 0, 0.12))).normalized()
                hh = (p.z - lo) / (hi - lo)
                local = (d.z * 0.5 + 0.5)
                opened = (0.62 + 0.38 * local) if shell == 1 else 0.18
                cd.card(spray, p - out * s * 0.5, out, side, s, s, lambda q, t, f, nd=nd, d=d: nd + (q - c).normalized() * 0.35, lambda t, q, hh=hh, local=local, o=opened, own=own: (hh * 0.55 + local * 0.45 + 0.05 * t, o * (0.86 + 0.14 * t), own), bend=0.22)
    return cd.build('leaf')


def tree(seed):
    g = random.Random(seed * 31)
    m = Model(f'tree_{seed}', seed)
    H = (4.8, 5.2, 4.4, 5.0, 4.7)[seed % 5]
    fork = H * (0.36, 0.42, 0.3, 0.4, 0.34)[seed % 5]
    lx, ly = g.uniform(-0.28, 0.28), g.uniform(-0.28, 0.28)
    col = ('#8a6248', '#7d5a44', '#96705a')[seed % 3]
    path = [(0, 0, 0), (lx * 0.3, ly * 0.4, fork * 0.5), (lx, ly, fork), (lx * 0.8 + 0.06, ly * 0.9, H * 0.62)]
    at = trunk(m, path, 0.27, 0.1, seed, 5, color=col)
    top = Vector((lx * 0.8, ly * 0.9, 0))
    blobs = [(top + Vector((0, 0, H * 0.79)), H * 0.225)]
    n = (5, 6, 5, 7, 4)[seed % 5]
    for i in range(n):
        a = i * TAU / n + g.uniform(-0.25, 0.25)
        d = H * g.uniform(0.19, 0.25)
        z = H * g.uniform(0.5, 0.64)
        r = H * g.uniform(0.16, 0.2)
        c = top + Vector((d * math.cos(a), d * math.sin(a), z))
        blobs.append((c, r))
        s = at(g.uniform(0.55, 0.85))
        limb(m, s, c - Vector((0, 0, r * 0.35)), 0.085, 0.035, 0.1, seed * 7 + i, col)
        for k in range(2):
            e = c + Vector((g.uniform(-1, 1), g.uniform(-1, 1), g.uniform(-0.2, 0.7))).normalized() * r * 0.8
            limb(m, (Vector(s) + c) / 2 + Vector((0, 0, 0.1)), e, 0.03, 0.012, 0.05, seed * 9 + i * 3 + k, col, 5, 4)
    t = m.build(ground=True, reach=0.5, rays=24)
    return under(t, canopy(f'tree_{seed}_leaves', blobs, ('broad', 'round')[seed % 2], 0.66, seed))


def cherry(kind):
    """An old Japanese cherry: crooked limbs carrying flat clouds of blossom, one above another."""
    seed = {'broad': 1, 'twisted': 2, 'weeping': 3, 'young': 4, 'light': 5}[kind]
    name = f'cherry_{seed}'
    g = random.Random(seed * 71)
    m = Model(name, seed)
    fork, spread, n, size, pad = {'broad': (1.5, 2.5, 6, 5.6, 1.15), 'twisted': (1.15, 2.7, 5, 4.9, 1.1), 'weeping': (2.2, 1.9, 6, 5.6, 0.9), 'young': (1.4, 1.5, 4, 4.4, 0.9), 'light': (1.6, 2.4, 5, 5.4, 1.35)}[kind]
    bend = {'twisted': 0.42, 'broad': 0.2}.get(kind, 0.1)
    r0 = {'young': 0.16, 'broad': 0.32, 'twisted': 0.34}.get(kind, 0.26)
    col = '#7d6660'
    path = [(0, 0, 0), (bend, -bend * 0.5, fork * 0.4), (-bend * 0.6, bend * 0.4, fork * 0.8), (bend * 0.5, 0, fork * 1.15), (bend * 0.2, 0, fork * 1.6)]
    at = trunk(m, path, r0, r0 * 0.42, seed, 5, 1.0, color=col)
    blobs = []
    for i in range(n):
        a = i * TAU / n + g.uniform(-0.3, 0.3)
        d = spread * g.uniform(0.62, 1.0)
        z = fork + (size - fork) * g.uniform(0.32, 0.66)
        end = Vector((d * math.cos(a), d * math.sin(a), z))
        s = at(g.uniform(0.62, 0.95))
        pts = limb(m, s, end, r0 * 0.42, r0 * 0.12, 0.16, seed * 11 + i, col, 8, 8)
        blobs.append((end + Vector((0, 0, 0.15)), pad * g.uniform(0.85, 1.12)))
        for k in range(1 if kind in ('young', 'light') else 2):
            p = pts[3 + k * 2]
            q = a + (1 if k else -1) * g.uniform(0.6, 1.1)
            e = p + Vector((math.cos(q), math.sin(q), g.uniform(0.35, 0.8))) * spread * g.uniform(0.34, 0.5)
            limb(m, p, e, r0 * 0.2, r0 * 0.07, 0.1, seed * 13 + i * 3 + k, col, 6, 5)
            blobs.append((e + Vector((0, 0, 0.1)), pad * g.uniform(0.6, 0.85)))
            if kind != 'light':
                limb(m, e, e + Vector((math.cos(q + 1), math.sin(q + 1), 0.5)) * 0.6, r0 * 0.07, 0.01, 0.1, seed * 17 + i * 3 + k, col, 5, 4)
    for k in range(2 if kind == 'young' else 3):
        a = k * TAU / 3 + 0.5
        e = Vector((0.75 * math.cos(a) * spread * 0.4, 0.75 * math.sin(a) * spread * 0.4, size - pad * 0.5 - 0.3 * (k % 2)))
        limb(m, at(0.97), e, r0 * 0.36, r0 * 0.1, 0.05, seed * 19 + k, col, 7, 6)
        blobs.append((e, pad * g.uniform(0.85, 1.05)))
    cd = Cards(f'{name}_leaves')
    if kind == 'weeping':
        for c, r in blobs:
            for k in range(5):
                a = g.uniform(0, TAU)
                p = c + Vector((math.cos(a) * r * 0.85, math.sin(a) * r * 0.85, -0.1))
                L = g.uniform(0.9, 2.0)
                L = min(L, p.z - 0.6)
                q = p + Vector((math.cos(a) * 0.22, math.sin(a) * 0.22, -L))
                limb(m, p, q, 0.012, 0.005, -0.06, k, col, 4, 4)
                w = 0.36
                steps = max(2, int(L / 0.3))
                for j in range(steps):
                    t = (j + 0.4) / steps
                    b = p.lerp(q, t)
                    side = Vector((-math.sin(a + j), math.cos(a + j), 0))
                    own = g.random()
                    cd.card('blossom', b + Vector((0, 0, w * 0.5)), Vector((0, 0, -1)), side, w * (1.1 - 0.4 * t), w, lambda pt, tt, f, a=a: Vector((math.cos(a), math.sin(a), 0.5)), lambda tt, u, own=own, t=t: (0.6 - 0.25 * t, 0.95, own), bend=0.15, rows=2)
    t = m.build(ground=True, reach=0.5, rays=20)
    return under(t, canopy(name, blobs, 'blossom', 0.95 if kind == 'light' else 0.56, seed, 0.8 if kind == 'light' else 0.95, skip=0.8, floor=-0.5, inner=0.35, flat=0.5, cards=cd))


def maple():
    m = Model('maple_1', 5)
    g = random.Random(5)
    col = '#6e554c'
    at = trunk(m, [(0, 0, 0), (0.12, 0.04, 0.6), (-0.08, 0.08, 1.2), (0.06, 0, 1.9)], 0.17, 0.07, 3, 5, 0.9, color=col, n=12)
    blobs = []
    for i in range(9):
        a = i * 2.39996
        d = 1.25 * math.sqrt((i + 0.6) / 9)
        e = Vector((d * math.cos(a), d * math.sin(a), 3.2 - 1.25 * (d / 1.25) ** 1.5 + g.uniform(-0.12, 0.12)))
        limb(m, at(g.uniform(0.5, 0.95)), e, 0.055, 0.015, 0.12, i, col, 6, 6)
        blobs.append((e, g.uniform(0.55, 0.75)))
    t = m.build(ground=True, reach=0.4, rays=20)
    return under(t, canopy('maple_1_leaves', blobs, 'maple', 0.5, 5, 1.0, skip=0.8, inner=0.4, flat=0.5))


def azalea(seed):
    m = Model(f'azalea_{seed}', seed)
    blobs = [(Vector((0, 0, 0.14)), 0.62)] + ([(Vector((0.55, 0.12, 0.08)), 0.42)] if seed % 2 else [(Vector((-0.45, 0.3, 0.06)), 0.4), (Vector((0.35, 0.45, 0.04)), 0.34)])
    for c, r in blobs:
        m.add(lumpy(ico(r * 0.86, 3), 0.08, 3, seed), 'moss', lambda p, n: mix('#22402a', '#a8507a', smooth(0, 0.4, p.z)), T(*c, s=(1, 1, 0.72)))
    b = m.build(ground=False, reach=0.2, rays=12)
    return under(b, canopy(f'azalea_{seed}_leaves', blobs, 'blossom', 0.27, seed, 1.7, skip=0.9, floor=-0.2, inner=0.0, flat=0.72))


def bush(seed, flowers=False):
    g = random.Random(seed * 17)
    m = Model(f'bush_{seed}', seed)
    blobs = [(Vector((0, 0, 0.42)), 0.42)]
    for i in range(4):
        a = i * TAU / 4 + g.uniform(-0.4, 0.4)
        blobs.append((Vector((0.42 * math.cos(a), 0.42 * math.sin(a), g.uniform(0.2, 0.34))), g.uniform(0.25, 0.34)))
    for i in range(5):
        c, r = blobs[i % len(blobs)]
        limb(m, (0, 0, -0.03), c, 0.03, 0.012, 0.1, seed + i, '#7a5a44', 5, 4)
    if flowers:
        for i in range(26):
            c, r = blobs[g.randrange(len(blobs))]
            d = Vector((g.gauss(0, 1), g.gauss(0, 1), abs(g.gauss(0, 1)) + 0.1)).normalized()
            p = c + d * r * 0.98
            if any((p - o).length < q * 0.98 for o, q in blobs if o is not c):
                continue
            blossom(m, Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4(), 0.075 * g.uniform(0.8, 1.2), ('#fff3f8', '#ff7fb2', '#ffd84a')[i % 3 if seed % 2 else 0])
    b = m.build(ground=False, reach=0.2, rays=16)
    return under(b, canopy(f'bush_{seed}_leaves', blobs, 'small' if seed % 2 else 'round', 0.3, seed, 0.9, floor=-0.35))


def blossom(m, M, r, color, petals=5, eye='#ffc928', cup=0.35, mat='petal'):
    for k in range(petals):
        bm = leaf(r, r * 0.86, 1.25, 0.25, -cup, 4)
        lay = bm.loops.layers.float_color.get('Color')
        bm.loops.layers.float_color.remove(lay)
        m.add(bm, mat, lambda p, n, k=k: color, M @ T(rz=k * TAU / petals) @ T(0, r * 0.1, 0.0, rx=0.22), wear=0)
    m.add(lathe([(r * 0.24, 0), (r * 0.22, r * 0.14), (r * 0.1, r * 0.22), (0, r * 0.23)], 8, False), mat, eye, M, wear=0)


# ---------- conifers ----------
def pine(seed, snow=False):
    name = f"{'snowpine' if snow else 'pine'}_{seed}"
    g = random.Random(seed * 13)
    m = Model(name, seed)
    H = (5.6, 6.0, 5.2, 5.8)[seed % 4]
    bend = g.uniform(-0.1, 0.1)
    path = [(0, 0, 0), (bend, 0, H * 0.35), (bend * 0.5, bend, H * 0.7), (0, 0, H * 0.98)]
    col = '#7a5642'
    trunk(m, path, 0.19, 0.012, seed, 6, 0.7, color=col, n=12, rows=12)
    cd = Cards(f'{name}_leaves')
    levels = (15, 17, 14, 16)[seed % 4]
    wide = (1.75, 1.55, 1.95, 1.6)[seed % 4]
    z0 = H * (0.17, 0.13, 0.2, 0.15)[seed % 4]
    pads = []
    for lv in range(levels):
        t = lv / (levels - 1)
        z = z0 + (H * 0.955 - z0) * t**0.93
        R = wide * (1 - t) ** 0.82 + 0.2
        n = max(5, round(8.4 * (1 - t * 0.45)))
        a0 = lv * 1.9
        for i in range(n):
            a = a0 + i * TAU / n + g.uniform(-0.16, 0.16)
            L = R * g.uniform(0.84, 1.1)
            d = Vector((math.cos(a), math.sin(a), 0))
            side = Vector((-math.sin(a), math.cos(a), 0))
            # Low boughs hang and lift at the tip; the top ones reach up.
            drop = 0.52 - 0.95 * t
            base = Vector((bend * 0.6 * (1 - t), 0, z + g.uniform(-0.13, 0.13) * (1 - 0.6 * t)))
            drop += g.uniform(-0.12, 0.12)

            def path_(k, L=L, d=d, base=base, drop=drop):
                p = base + d * (L * k) + Vector((0, 0, -drop * L * k + 0.3 * L * k * k * (0.8 if drop > 0 else 0)))
                tan = (d * L + Vector((0, 0, -drop * L + 0.6 * L * k * (0.8 if drop > 0 else 0)))).normalized()
                return p, tan, tan.cross(side).normalized() * -1

            own = g.random()
            for tilt, dens in ((0.0, 1.0), (0.5, 0.75)) if lv < levels - 2 else ((0.0, 1.0),):
                s2 = (side * math.cos(tilt) + Vector((0, 0, -math.sin(tilt)))).normalized()
                w = min(L * 1.2, 0.34 + L * 0.72) * dens
                cd.card('bough', base, d, s2, w, L, lambda q, k, f, d=d: d * (0.25 + 0.5 * k) + Vector((0, 0, 0.85)), lambda k, q, own=own, tilt=tilt, t=t: (0.18 + 0.42 * t + 0.4 * k - tilt * 0.3, (0.25 + 0.75 * k) * (1 - tilt * 0.45), own), rows=4, cols=3, ridge=0.2, path=path_)
            if snow and L > 0.35:
                for k, q in ((0.72, 1.0), (0.4, 0.75)) if L > 0.8 else ((0.62, 1.0),):
                    p, tan, f = path_(k)
                    pads.append((p + side * g.uniform(-0.06, 0.06) * L, tan, side, L * q, own + k))
    # A tuft at the very top.
    for i in range(4):
        a = i * TAU / 4
        d = Vector((math.cos(a) * 0.32, math.sin(a) * 0.32, 1)).normalized()
        cd.card('bough', Vector((0, 0, H * 0.93)), d, Vector((-math.sin(a), math.cos(a), 0)), 0.3, 0.5, lambda q, k, f, d=d: d, lambda k, q: (0.75 + 0.25 * k, 1, 0.5), rows=2, cols=3, ridge=0.2)
    if snow:
        for p, tan, side, L, own in pads:
            up = side.cross(tan)
            up = up if up.z > 0 else -up
            bm = ico(1, 1)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.3], context='VERTS')
            push(bm, lambda q, n: Vector((q.x * (1 - 0.25 * q.y) * (1 + 0.5 * fbm(q + Vector((own * 5, 0, 0)), 1.1, 2)), q.y, max(q.z, -0.12) * (1 + 0.4 * fbm(q + Vector((own * 9, 0, 0)), 1.6, 2)))))
            M = Matrix((side, tan, up)).transposed().to_4x4()
            m.add(bm, 'snow', '#f3f8ff', Matrix.Translation(p + up * 0.02) @ M @ Matrix.Diagonal((L * 0.17, L * 0.21, 0.035 + L * 0.035, 1)), wear=0)
        m.add(lathe([(0.12, 0), (0.1, 0.1), (0.04, 0.24), (0, 0.28)], 8), 'snow', '#ffffff', T(0, 0, H * 0.98))
    t = m.build(ground=False, reach=0.4, rays=14)
    return under(t, cd.build('needle'))


def deadtree(seed):
    g = random.Random(seed * 23)
    m = Model(f'deadtree_{seed}', seed)
    H = 4.6
    col = '#6d5a50'
    path = [(0, 0, 0), (0.15, 0.05, H * 0.28), (-0.12, 0.1, H * 0.55), (0.12, -0.05, H * 0.8), (0.3, 0.0, H)]
    at = trunk(m, path, 0.3, 0.035, seed, 6, 1.1, color=col)

    def grow(a, d, L, r, depth):
        b = a + d * L
        pts = limb(m, a, b, r, r * 0.45, 0.1, g.randrange(9999), col, 7 if depth == 2 else 5, 6)
        if depth:
            for k in range(3):
                p = pts[2 + k]
                q = (d + Vector([g.uniform(-0.9, 0.9) for _ in range(3)]) + Vector((0, 0, 0.35))).normalized()
                grow(p, q, L * g.uniform(0.42, 0.62), r * 0.5, depth - 1)

    for i in range(6):
        a = i * 2.4 + seed
        grow(at(0.34 + i * 0.1), Vector((math.cos(a), math.sin(a), g.uniform(0.25, 0.8))).normalized(), 1.35 * (1 - i * 0.09), 0.1 - i * 0.008, 2)
    return m.build(ground=True, reach=0.5, rays=20)


# ---------- low plants ----------
def fern(seed):
    g = random.Random(seed)
    m = Model(f'fern_{seed}', seed)
    m.add(lumpy(ico(0.07, 2), 0.05, 8, seed), 'bark', '#5a4634', T(0, 0, 0.02))
    cd = Cards(f'fern_{seed}_leaves')
    n = 13
    for i in range(n):
        a = i * 2.39996 + g.uniform(-0.2, 0.2)
        inner = i / n
        L = (0.95 - 0.35 * inner) * g.uniform(0.85, 1.1)
        up = 0.55 + 0.85 * inner
        d = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-math.sin(a), math.cos(a), 0))

        def path_(k, d=d, L=L, up=up):
            th = up - k * 1.35
            p = Vector((0, 0, 0.04))
            for s in range(8):
                q = up - (k * (s + 0.5) / 8) * 1.35
                p = p + (d * math.cos(q) + Vector((0, 0, math.sin(q)))) * L * k / 8
            tan = d * math.cos(th) + Vector((0, 0, math.sin(th)))
            return p, tan, (Vector((0, 0, 1)) * math.cos(th) - d * math.sin(th))

        own = g.random()
        cd.card('frond', Vector(), d, side, 0.42 * L + 0.05, L, lambda q, k, f: f * 0.6 + Vector((0, 0, 0.8)), lambda k, q, own=own: (0.25 + 0.7 * k, 0.35 + 0.65 * k, own), rows=6, cols=3, ridge=0.16, path=path_)
    return under(m.build(ground=False), cd.build('leaf'))


def blade(L, w, up, droop, rows=8):
    """A thick leaf standing up from the ground and arching over."""
    bm = bmesh.new()
    p, th = Vector((0, 0, 0)), up
    R = []
    for i in range(rows):
        t = i / (rows - 1)
        q = w * 0.5 * (math.sin(PI * min(1, 0.12 + t * 0.88) ** 1.2) ** 0.8) if i < rows - 1 else 0.002
        nrm = Vector((0, -math.sin(th), math.cos(th)))
        R.append([bm.verts.new(p + Vector((q * k, 0, 0)) + nrm * (abs(k) * q * 0.4 - (0.012 if u else 0) * (1 - abs(k)))) for k, u in ((-1, 0), (-0.5, 0), (0, 0), (0.5, 0), (1, 0), (0.5, 1), (0, 1), (-0.5, 1))])
        th -= droop / rows
        p = p + Vector((0, math.cos(th), math.sin(th))) * L / (rows - 1)
    for a, b in zip(R, R[1:]):
        for j in range(8):
            bm.faces.new((a[j], a[(j + 1) % 8], b[(j + 1) % 8], b[j]))
    return bm


def plant(seed):
    m = Model(f'plant_{seed}', seed)
    g = m.r
    n = 14 if seed % 2 else 11
    for i in range(n):
        q = i / n
        L = (0.75 - 0.3 * q) * g.uniform(0.9, 1.1)
        dark, light = (('#1f6a35', '#8fd046') if seed % 2 else ('#2a7a4a', '#c9e86a'))
        bm = blade(L, 0.2 if seed % 2 else 0.3, 0.7 + 0.75 * q, 1.5 if seed % 2 else 1.9)
        m.add(bm, 'leafy', lambda p, nn: mix(dark, light, smooth(0.05, 0.6, math.hypot(p.x, p.y)) * 0.7 + 0.25 * nn.z), T(0, 0, 0.0, rz=i * 2.39996), wear=0.5)
    if seed % 2 == 0:
        for i in range(3):
            a = i * 2.1
            m.add(tube([(0, 0, 0), (0.05 * math.cos(a), 0.05 * math.sin(a), 0.35), (0.12 * math.cos(a), 0.12 * math.sin(a), 0.62)], 0.012, 6), 'leafy', '#4f9a3a')
            blossom(m, T(0.12 * math.cos(a), 0.12 * math.sin(a), 0.62, rx=0.4), 0.13, '#ff5f7a', 6, '#ffd84a', 0.5)
    return m.build(reach=0.3)


def flower(seed):
    m = Model(f'flower_{seed}', seed)
    g = m.r
    kind = seed % 4
    cols = (('#ffffff', '#fff4fa'), ('#ff5a7a', '#ffb02e', '#c04bff'), ('#7a5cff', '#a07bff'), ('#ffcf2e', '#ff9a2e'))[kind]
    for i in range(7 if kind != 2 else 9):
        a, d = i * 2.4, 0.09 * math.sqrt(i)
        x, y = d * math.cos(a), d * math.sin(a)
        h = g.uniform(0.2, 0.36)
        lx, ly = x * 1.5 + g.uniform(-0.03, 0.03), y * 1.5 + g.uniform(-0.03, 0.03)
        m.add(tube([(x, y, -0.02), ((x + lx) / 2, (y + ly) / 2, h * 0.6), (lx, ly, h)], 0.0065, 5), 'leafy', '#4f9a3a', wear=0)
        for k in range(2):
            m.add(blade(0.17, 0.035, 1.0, 1.2, 5), 'leafy', lambda p, n: mix('#2f7a34', '#8fd046', smooth(0, 0.14, p.z)), T(x, y, 0, rz=g.uniform(0, TAU)), wear=0)
        M = T(lx, ly, h, rx=g.uniform(-0.5, 0.5), ry=g.uniform(-0.5, 0.5))
        c = cols[i % len(cols)]
        if kind == 0:
            blossom(m, M, 0.062, c, 9, '#ffc21a', 0.1)
        elif kind == 1:
            for k in range(6):
                bm = leaf(0.1, 0.075, 1.0, 0.6, -0.1, 5)
                bm.loops.layers.float_color.remove(bm.loops.layers.float_color.get('Color'))
                m.add(bm, 'petal', lambda p, n, h=h: mix(c, '#ffe9c0', smooth(0.05, 0.0, p.z - h) * 0.5), M @ T(rz=k * TAU / 6) @ T(0, 0.022, 0, rx=1.25), wear=0)
        elif kind == 2:
            for k in range(13):
                m.add(ico(0.017 * (1 - k / 20), 1), 'petal', mix(c, '#ffffff', 0.25 * (k % 2)), T(lx + 0.014 * math.cos(k * 2.4), ly + 0.014 * math.sin(k * 2.4), h - 0.02 + k * 0.012), wear=0)
        else:
            blossom(m, M, 0.07, c, 12, '#7a4a1c', 0.12)
    return m.build(ground=False, reach=0.12, rays=16)


MODELS = {
    **{f'tree_{i}': (lambda i=i: tree(i)) for i in range(1, 6)},
    **{f'pine_{i}': (lambda i=i: pine(i)) for i in range(1, 5)},
    **{f'snowpine_{i}': (lambda i=i: pine(i, True)) for i in range(1, 4)},
    **{f'deadtree_{i}': (lambda i=i: deadtree(i)) for i in range(1, 3)},
    **{f'cherry_{i + 1}': (lambda k=k: cherry(k)) for i, k in enumerate(('broad', 'twisted', 'weeping', 'young', 'light'))},
    'maple_1': maple, 'azalea_1': lambda: azalea(1), 'azalea_2': lambda: azalea(2),
    'bush_1': lambda: bush(1), 'bush_2': lambda: bush(2), 'bush_3': lambda: bush(3, True), 'bush_4': lambda: bush(4, True),
    'fern_1': lambda: fern(1), 'fern_2': lambda: fern(2), 'plant_1': lambda: plant(1), 'plant_2': lambda: plant(2),
    **{f'flower_{i}': (lambda i=i: flower(i)) for i in range(1, 5)},
}

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1 :]
    clean()
    if args[0] == 'leaves':
        leaves(args[1])
    else:
        for name in args[1:] or MODELS:
            ob = MODELS[name]()
            ob.name = ob.data.name = name
        export(args[0])

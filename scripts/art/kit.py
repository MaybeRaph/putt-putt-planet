"""Tools for modelling the game's props in Blender. Heights are z here and y in the game."""
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

TAU = math.pi * 2


def lin(c):
    if not isinstance(c, str):
        return np.array(c[:3], float)
    v = np.array([int(c[i : i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return lin(a) * (1 - t) + lin(b) * t


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def fbm(p, f=1.0, o=4):
    return noise.fractal(Vector(p) * f, 1.0, 2.0, o)


# ---------- shapes ----------
def box(w, d, h):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    return bm


def lathe(profile, n=24, close=True):
    """Turn a list of (radius, height) round the middle."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(i * TAU / n), r * math.sin(i * TAU / n), z)) for i in range(n)])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j])[::-1])
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    if close:
        for r, flip in ((rings[0], True), (rings[-1], False)):
            if len(r) > 2:
                bm.faces.new(r[::-1] if flip else r)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def cyl(r0, r1, h, n=20):
    return lathe([(r0, 0), (r1, h)], n)


def tube(path, radius, n=10, twist=0.0, squash=None):
    """A pipe along a path. radius: a number or a function of how far along (0..1)."""
    bm = bmesh.new()
    P = [Vector(p) for p in path]
    rings = []
    ref = None
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        if ref is None:
            ref = t.cross(Vector((0.3, 0.9, 0.2))).normalized()
        ref = (ref - t * ref.dot(t)).normalized()
        q = t.cross(ref)
        k = i / (len(P) - 1)
        r = radius(k) if callable(radius) else radius
        a0 = twist * k
        rings.append([bm.verts.new(p + (ref * math.cos(a0 + j * TAU / n) + q * math.sin(a0 + j * TAU / n) * (squash or 1)) * r) for j in range(n)])
    for a, b in zip(rings, rings[1:]):
        for j in range(n):
            bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def ring(R, r, n=32, m=10):
    bm = bmesh.new()
    v = [[bm.verts.new(((R + r * math.cos(b * TAU / m)) * math.cos(a * TAU / n), (R + r * math.cos(b * TAU / m)) * math.sin(a * TAU / n), r * math.sin(b * TAU / m))) for b in range(m)] for a in range(n)]
    for a in range(n):
        for b in range(m):
            bm.faces.new((v[a][b], v[(a + 1) % n][b], v[(a + 1) % n][(b + 1) % m], v[a][(b + 1) % m]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def ico(r, sub=3):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    return bm


def plate(points, depth, holes=()):
    """A flat shape (x, y) with a thickness."""
    cu = bpy.data.curves.new('c', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = depth / 2
    for loop in (points, *holes):
        s = cu.splines.new('POLY')
        s.points.add(len(loop) - 1)
        for k, p in enumerate(loop):
            s.points[k].co = (p[0], p[1], 0, 1)
        s.use_cyclic_u = True
    ob = bpy.data.objects.new('c', cu)
    me = bpy.data.meshes.new_from_object(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts, edges=bm.edges)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return bm


def push(bm, f):
    """Move every point by f(point, normal)."""
    bm.normal_update()
    for v, p in [(v, f(v.co.copy(), v.normal.copy())) for v in bm.verts]:
        v.co = p
    return bm


def lumpy(bm, amount, f=1.0, seed=0.0, o=3):
    s = Vector((seed * 7.1, seed * 3.3, seed * 5.7))
    return push(bm, lambda p, n: p + n * fbm(p + s, f, o) * amount)


def T(x=0, y=0, z=0, rx=0, ry=0, rz=0, s=1.0):
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')
    return m @ (Matrix.Diagonal((*s, 1)) if isinstance(s, (tuple, list)) else Matrix.Scale(s, 4))


class Model:
    """Parts are added one by one and leave as one object with painted, shaded corners."""

    def __init__(self, name, seed=1):
        self.name = name
        self.parts = []
        self.r = random.Random(seed)

    def add(self, bm, mat, color, at=None, bevel=0.0, seg=2, flat=False, wear=1.0, sub=0, sharp=0.6):
        """color: a hex, or a function of (point, normal). Convex edges are rounded by bevel."""
        if sub:
            bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=sub, use_grid_fill=True)
        if bevel:
            bm.normal_update()
            es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.45]
            bmesh.ops.bevel(bm, geom=es, offset=bevel, segments=seg, profile=0.6, affect='EDGES', clamp_overlap=True)
        if at is not None:
            bm.transform(at)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=bm.faces, quad_method='BEAUTY', ngon_method='BEAUTY')
        bm.normal_update()
        for f in bm.faces:
            f.smooth = not flat
        for e in bm.edges:
            e.smooth = e.calc_face_angle(0) < sharp if len(e.link_faces) == 2 else True
        self.parts.append((bm, mat, color, wear))
        return self

    def build(self, ground=True, ao=0.75, reach=0.5, rays=40):
        verts, tris = [], []
        for bm, *_ in self.parts:
            base = len(verts)
            bm.verts.index_update()
            verts += [v.co.copy() for v in bm.verts]
            tris += [[v.index + base for v in f.verts] for f in bm.faces]
        if ground:
            b = len(verts)
            verts += [Vector(p) for p in ((-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0))]
            tris += [[b, b + 1, b + 2], [b, b + 2, b + 3]]
        tree = BVHTree.FromPolygons(verts, tris)
        dirs = []
        for i in range(rays):
            z = math.sqrt(1 - (i + 0.5) / rays)
            a = i * 2.39996
            dirs.append((math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z))
        obs = []
        for bm, mat, color, wear in self.parts:
            me = bpy.data.meshes.new(self.name)
            lay = bm.loops.layers.float_color.new('Color')
            shade = {}
            for v in bm.verts:
                n = v.normal if v.normal.length > 0.1 else Vector((0, 0, 1))
                x = n.orthogonal().normalized()
                y = n.cross(x)
                hit = 0.0
                for d in dirs:
                    q = x * d[0] + y * d[1] + n * d[2]
                    h = tree.ray_cast(v.co + n * 0.004 + q * 0.002, q, reach)
                    if h[0] is not None:
                        hit += 1 - h[3] / reach * 0.7
                k = 1 - ao * min(1, hit / rays * 1.15)
                if wear and v.link_edges:
                    L = sum((e.other_vert(v).co - v.co).length for e in v.link_edges) / len(v.link_edges)
                    c = sum(((e.other_vert(v).co - v.co).dot(n) for e in v.link_edges)) / len(v.link_edges) / max(L, 1e-6)
                    k *= 1 + max(-0.12, min(0.28, (-c - 0.12) * 0.55)) * wear
                shade[v.index] = k
            for f in bm.faces:
                for l in f.loops:
                    c = color(l.vert.co, l.vert.normal) if callable(color) else color
                    if isinstance(c, tuple) and len(c) == 2:  # painted per face
                        c = c[0]
                    c = lin(c) * shade[l.vert.index]
                    l[lay] = (*np.clip(c, 0, 1), 1)
            bm.to_mesh(me)
            bm.free()
            me.materials.append(bpy.data.materials.get(mat) or bpy.data.materials.new(mat))
            ob = bpy.data.objects.new(self.name, me)
            bpy.context.scene.collection.objects.link(ob)
            obs.append(ob)
        bpy.ops.object.select_all(action='DESELECT')
        for ob in obs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        if len(obs) > 1:
            bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active
        ob.name = self.name
        ob.data.name = self.name
        ob.data.color_attributes.active_color_index = 0
        ob.data.color_attributes.render_color_index = 0
        m = ob.modifiers.new('n', 'WEIGHTED_NORMAL')
        m.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier='n')
        self.parts = []
        print(f'{self.name}: {len(ob.data.polygons)} triangles')
        return ob


def clean():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)


def export(path):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_texcoords=False, export_materials='EXPORT', export_animations=False)

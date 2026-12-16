"""Run with Blender --background --factory-startup --python scripts/putters.py.
Blender +Y is the back of the head. Export indexed meshes in Three Y-up."""
import bpy
import json
from pathlib import Path
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
slots = {}
for key, rgb in dict(body=(.05,.22,.28), trim=(1,.48,.04), steel=(.62,.72,.8),
                     rubber=(.02,.025,.03), sight=(1,1,1)).items():
    mat = bpy.data.materials.new(key)
    mat.diffuse_color = (*rgb,1)
    mat.metallic = .65 if key in ('body','steel') else .1
    slots[key] = mat


def finish(key, bevel):
    ob = bpy.context.object
    ob.data.materials.append(slots[key])
    bevel_mod = ob.modifiers.new('Machined edges','BEVEL')
    bevel_mod.width = bevel
    bevel_mod.segments = 3
    bevel_mod.harden_normals = True
    ob.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    ob.name = model + '.' + key
    parts.append(ob)
    return ob


def block(key,x,y,z,w,d,h,b=.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x,y,z))
    ob = bpy.context.object
    ob.dimensions = w,d,h
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(key,b)


def rod(key,a,b,r,s=None,edge=.001):
    delta = Vector(b)-Vector(a)
    bpy.ops.mesh.primitive_cone_add(vertices=20,radius1=r,radius2=s or r,
        depth=delta.length,location=Vector(a)+delta*.5)
    ob = bpy.context.object
    ob.rotation_euler = delta.to_track_quat('Z','Y').to_euler()
    for p in ob.data.polygons:
        p.use_smooth = len(p.vertices)==4
    return finish(key,edge)


def shaft(z):
    return (-.137-.21*(z-.24),.018+.065*(z-.24),z)


def export():
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    data = {}
    for key in slots:
        verts, indices, lookup = [], [], {}
        for ob in parts:
            if ob.active_material != slots[key]:
                continue
            obj = ob.evaluated_get(graph)
            mesh = obj.data
            matrix = obj.matrix_world
            normals = mesh.corner_normals
            for tri in mesh.loop_triangles:
                for i in tri.loops:
                    x,y,z = matrix @ mesh.vertices[mesh.loops[i].vertex_index].co
                    a,b,c = matrix.to_3x3() @ normals[i].vector
                    v = tuple(round(q*100000) for q in (x,z,-y)) + tuple(round(q*127) for q in (a,c,-b))
                    if v not in lookup:
                        lookup[v] = len(lookup)
                        verts.extend(v)
                    indices.append(lookup[v])
        data[key] = [verts, indices]
    return data


models = {}
for j,model in enumerate(('blade','mallet','fang')):
    parts = []
    block('body',0,.042,.066,.37,.068,.126,.019)
    block('steel',0,.009,.067,.304,.012,.093,.005)
    block('sight',0,.004,.067,.278,.008,.079,.003)
    for k in range(-3,4):
        block('steel',0,0,.067+k*.009,.237,.001,.0018,.0004)
    for sign in (-1,1):
        x = sign*.144
        block('body',x,.078,.053,.081,.096,.098,.016)
        rod('steel',(x,.124,.053),(x,.13,.053),.026)
        rod('trim',(x,.129,.053),(x,.132,.053),.017)
        block('rubber',x,.132,.053,.021,.002,.005,.0008)
    if model == 'blade':
        block('body',0,.089,.023,.32,.065,.04,.012)
        block('trim',0,.077,.075,.185,.009,.038)
        for x in (-.036,0,.036):
            rod('rubber',(x,.08,.075),(x,.083,.075),.011)
    if model == 'mallet':
        rod('body',(0,.145,.006),(0,.145,.097),.125,edge=.015)
        rod('rubber',(0,.145,.095),(0,.145,.102),.104)
        block('trim',0,.16,.102,.048,.155,.009)
        block('sight',0,.16,.108,.009,.14,.004,.001)
    if model == 'fang':
        for sign in (-1,1):
            arm = block('body',sign*.125,.171,.047,.063,.212,.081,.014)
            arm.rotation_euler.z = sign*.20
            stripe = block('trim',sign*.122,.187,.088,.021,.138,.006,.002)
            stripe.rotation_euler.z = sign*.20
        block('rubber',0,.104,.034,.22,.083,.05,.01)
        block('trim',0,.108,.06,.012,.064,.004,.001)
    block('sight',0,.042,.13,.009,.053,.004,.001)
    # Plumber's neck. Each socket overlaps the next piece, even after bevelling.
    block('body',-.112,.045,.169,.030,.034,.121,.006)
    block('body',-.123,.032,.218,.055,.054,.029,.008)
    rod('steel',shaft(.207),shaft(.266),.022,.019,.003)
    rod('steel',shaft(.249),shaft(.88),.011,.016)
    rod('trim',shaft(.263),shaft(.274),.016,.014)
    rod('rubber',shaft(.823),shaft(1.125),.024,.032,.003)
    for z in (.825,.847,1.097,1.121):
        r = .026+(z-.825)*.027
        rod('trim',shaft(z),shaft(z+.008),r)
    rod('body',shaft(1.128),shaft(1.135),.03)
    models[model] = export()
    for ob in parts:
        ob.location.x += (j-1)*.62

target = root/'client/src/rendering/putters.json'
target.write_text(json.dumps(models,separators=(',',':')))
bpy.ops.wm.save_as_mainfile(filepath=str(root/'shots/Putters.blend'))

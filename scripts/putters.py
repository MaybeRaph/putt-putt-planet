"""Run with Blender --background --factory-startup --python scripts/putters.py.
Blender +Y is the back of the head. Export indexed meshes in Three Y-up."""
import bpy
import json
from math import sin, cos, pi, atan2, hypot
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
            if slots[key].name not in ob.data.materials:
                continue
            obj = ob.evaluated_get(graph)
            mesh = obj.to_mesh() if ob.type == 'CURVE' else obj.data
            matrix = obj.matrix_world
            normals = mesh.corner_normals
            for tri in mesh.loop_triangles:
                if mesh.materials[tri.material_index].name != slots[key].name:
                    continue
                for i in tri.loops:
                    x,y,z = matrix @ mesh.vertices[mesh.loops[i].vertex_index].co
                    a,b,c = matrix.to_3x3() @ normals[i].vector
                    v = tuple(round(q*100000) for q in (x,z,-y)) + tuple(round(q*127) for q in (a,c,-b))
                    if v not in lookup:
                        lookup[v] = len(lookup)
                        verts.extend(v)
                    indices.append(lookup[v])
            if ob.type == 'CURVE':
                obj.to_mesh_clear()
        assert verts and indices, (model,key)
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


def mesh_object(name, vertices, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    return ob


def slab(key, outline, front, depth, edge):
    # Counterclockwise profile seen from the ball, extruded away from it.
    n = len(outline)
    verts = [(x,y,z) for y in (front,front+depth) for x,z in outline]
    faces = [list(range(n)),list(reversed(range(n,2*n)))]
    for i in range(n):
        j = (i+1)%n
        faces.append((i,i+n,j+n,j))
    mesh_object(model,verts,faces)
    return finish(key,edge)


def palette(**colors):
    slots.clear()
    for key,hexcolor in colors.items():
        mat = bpy.data.materials.new(model+'.'+key)
        mat.diffuse_color = tuple((v/255)**2.2 for v in bytes.fromhex(hexcolor))+(1,)
        mat.roughness = .21 if model=='cane' else .56
        slots[key] = mat


def save_special(offset):
    models[model] = export()
    for ob in parts:
        ob.location.x += offset
        ob.location.y += 1.0


def handle(key, origin, width, depth, length, lean, bevel=.004):
    x,y,z = origin
    ob = block(key,x-sin(lean)*length/2,y,z+cos(lean)*length/2,width,depth,length,bevel)
    ob.rotation_euler.y = -lean
    return ob


# A salt-bleached board. Split ends and missing corners are in the silhouette.
model,parts = 'wood',[]
palette(body='c6ae8f',trim='654430',rubber='33221b',sight='ecd4ac',steel='84543b')
board = [(-.098,.035),(-.084,.009),(-.031,.007),(-.026,.112),(-.018,.008),
         (.057,.004),(.065,.019),(.089,.022),(.094,.14),(.088,.15),(.096,.173),
         (.092,.673),(.099,.695),(.094,1.091),(.072,1.113),(.038,1.117),
         (.033,1.052),(.028,1.119),(-.063,1.124),(-.091,1.099),(-.097,.87),
         (-.086,.857),(-.095,.814)]
def plank(points):
    return [(x-.18*z,z) for x,z in points]
slab('body',plank(board),0,.054,.005)
# Fine raised fibres, knots and tapered splits on both sides.
from random import Random
rng=Random(12)
for y in [-.00055,.0538]:
    for i in range(46):
        x=rng.uniform(-.079,.079)
        z=rng.uniform(.04,1.02)
        h=min(rng.uniform(.023,.27),1.085-z)
        w=rng.uniform(.00045,.002)
        slab(rng.choice(['trim','sight']),plank([(x,z),(x+w,z+h*.44),
             (x-.003,z+h),(x-w,z+h*.54)]),y,.0008,0)
    for x,z,r in [(.016,.173,.016),(-.046,.57,.009),(.022,.89,.012)]:
        for k in range(3):
            ring=[(x+r*cos(a)*(1-k*.29),z+r*sin(a)*(1.78-k*.54)) for a in [i*pi/10 for i in range(20)]]
            slab(['trim','body','rubber'][k],plank(ring),y+(-1 if y<0 else 1)*k*.00045,.0008,0)
        slab('trim',plank([(x,z),(x+.005,z+.055),(x-.002,z+.138),(x+.001,z+.058)]),y,.0008,0)
    for x,z in [(-.051,.09),(.044,.405),(-.032,1.038)]:
        rod('steel',(x-.18*z,y-.001,z),(x-.18*z,y+.002,z),.006,edge=.0006)
save_special(-.64)

# Continuous heel and toe on a slim composite hockey stick.
model,parts = 'hockey',[]
palette(body='202228',trim='d61b2e',sight='f6f4e9',rubber='11141b')
slab('body',[(-.258,.285),(-.17,.076),(-.148,.04),(-.117,.021),(-.072,.011),
             (.033,.005),(.149,.009),(.185,.018),(.2,.033),(.206,.058),
             (.2,.082),(.186,.095),(.166,.098),(.064,.083),(-.02,.079),
             (-.072,.086),(-.109,.102),(-.14,.128),(-.165,.17),(-.216,.301)],0,.032,.006)
angle=.396
def stick(x,h):
    return (-.184+cos(angle)*x-sin(angle)*h,.161+sin(angle)*x+cos(angle)*h)
def section(h,w,d,length,key):
    x,z=stick(0,h)
    handle(key,(x,.016,z),w,d,length,angle)
section(.005,.044,.032,.997,'body')
section(.898,.046,.034,.111,'rubber')
section(.996,.049,.038,.018,'rubber')
for y in [-.0008,.0318]:
    for h in [.14,.64]:
        for key,pts in [('trim',[(-.016,0),(.016,.124),(.016,.275),(-.016,.138)]),
                        ('sight',[(-.016,.038),(.016,.155),(.016,.238),(-.016,.124)])]:
            slab(key,[stick(x,h+t) for x,t in pts],y+(.0004 if y>0 else -.0004)*(key=='sight'),.001,0)
    for n in range(5):
        h=.44+.023*n
        slab('trim',[stick(x,h+t) for x,t in [(-.014,0),(.014,.013),(.014,.027),(-.014,.014)]],y,.001,0)
save_special(.16)

# Sweep a glossy striped tube along a straight shaft and a semicircular hook.
model,parts = 'cane',[]
palette(body='fff5db',trim='c5002e',sight='ee3543')
R=.122
r=.044
path=[]
for i in range(69):
    path.append((-.122-.16*(1-i/68),1.09-(1.09-R-r-.005)*i/68,-pi/2+.172))
for i in range(1,41):
    t=pi*i/40
    path.append((-R*cos(t),R+r+.005-R*sin(t),t-pi/2))
for i in range(1,7):
    path.append((R,R+r+.005+i*.012,pi/2))
# Roll each end into a softly rounded lip.
rings=[]
for i,(x,z,t) in enumerate(path):
    for a in ([-1.45,-1.1,-.7,-.36,0] if i==0 else [0,.36,.7,1.1,1.45] if i==len(path)-1 else [0]):
        rings.append((x+.019*sin(a)*cos(t),z+.019*sin(a)*sin(t),t,r*cos(a)))
verts,faces,colors=[],[],[]
length=0
phases=sorted(set([i/32 for i in range(32)]+[.47,.488,.52,.538,.57,.588]))
n=len(phases)
for i,(x,z,t,radius) in enumerate(rings):
    if i:
        length+=hypot(x-rings[i-1][0],z-rings[i-1][1])
    for j,u in enumerate(phases):
        a=2*pi*(u+length/.295)
        verts.append((x+radius*sin(t)*cos(a),r+radius*sin(a),z-radius*cos(t)*cos(a)))
        if i:
            k=(i-1)*n+j
            l=(i-1)*n+(j+1)%n
            faces.append((k,l,l+n,k+n))
            colors.append(1 if u<.21875 else 2 if any(lo<=u<lo+.018 for lo in [.47,.52,.57]) else 0)
faces.extend([list(reversed(range(n))),list(range(len(verts)-n,len(verts)))])
ob=mesh_object(model,verts,faces)
parts.append(ob)
for mat in slots.values():
    ob.data.materials.append(mat)
for poly,idx in zip(ob.data.polygons,colors):
    poly.use_smooth=True
    poly.material_index=idx
save_special(.68)

def oval(key, center, size, tilt=0, segments=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=12,location=center)
    ob=bpy.context.object
    ob.scale=size
    ob.rotation_euler.y=tilt
    ob.data.materials.append(slots[key])
    ob.name=model+'.'+key
    for poly in ob.data.polygons:
        poly.use_smooth=True
    parts.append(ob)


def sweep(key, points, width, y):
    # Smooth tapered tube in the plane of the club.
    verts, faces=[],[]
    n=16
    for i,(x,z,radius) in enumerate(points):
        left=points[max(0,i-1)]
        right=points[min(len(points)-1,i+1)]
        t=atan2(right[1]-left[1],right[0]-left[0])
        for j in range(n):
            a=2*pi*j/n
            verts.append((x+radius*sin(t)*cos(a),y+radius*width*sin(a),z-radius*cos(t)*cos(a)))
            if i:
                k=(i-1)*n+j
                l=(i-1)*n+(j+1)%n
                faces.append((k,l,l+n,k+n))
    faces.extend([list(reversed(range(n))),list(range(len(verts)-n,len(verts)))])
    ob=mesh_object(model+'.'+key,verts,faces)
    ob.data.materials.append(slots[key])
    for poly in ob.data.polygons:
        poly.use_smooth=True
    parts.append(ob)


def row_two(offset):
    save_special(offset)
    for ob in parts:
        ob.location.y+=1


# A little upside-down lawn ornament. The round cheek is the striking surface.
model,parts='flamingo',[]
palette(body='ff6494',trim='e82f65',sight='ffb87e',rubber='211824',steel='fff3d4')
y=.081
oval('body',(0,y,.089),(.105,.081,.083),-.12)
# The S bend grows wider where it enters the breast.
curve=bpy.data.curves.new('Flamingo neck','CURVE')
curve.dimensions='3D'
curve.resolution_u=6
curve.bevel_depth=.039
curve.bevel_resolution=3
curve.use_fill_caps=True
spline=curve.splines.new('BEZIER')
path=[(-.04,.094,1.24),(-.14,.115,1.02),(-.181,.193,.86),(-.155,.278,.85),
      (-.056,.365,.92),(-.049,.435,1.12),(-.114,.501,1.68),(-.199,.529,1.87)]
spline.bezier_points.add(len(path)-1)
for pt,(x,z,radius) in zip(spline.bezier_points,path):
    pt.co=x,y,z
    pt.handle_left_type=pt.handle_right_type='AUTO'
    pt.radius=radius
neck=bpy.data.objects.new('Flamingo neck',curve)
bpy.context.collection.objects.link(neck)
curve.materials.append(slots['body'])
parts.append(neck)
oval('body',(-.215,y,.547),(.215,.107,.122),.12)
oval('trim',(-.39,y,.568),(.124,.068,.053),.23)
for side in [-1,1]:
    oval('trim',(-.253,y+side*.063,.524),(.174,.051,.082),.18)
    for i in range(4):
        oval('body',(-.315+i*.035,y+side*.094,.505+i*.018),(.096-i*.006,.023,.022),.27+i*.08,14)
    oval('steel',(.04,y+side*.068,.078),(.027,.011,.025))
    oval('rubber',(.044,y+side*.077,.078),(.014,.006,.015))
    oval('steel',(.048,y+side*.082,.083),(.004,.002,.004),0,10)
    # Two parallel legs and webbed feet at the handle.
    a=(-.209+side*.036,y,.613)
    b=(-.268+side*.026,y,.866)
    c=(-.31+side*.021,y,1.096)
    rod('trim',a,b,.015,.012)
    oval('trim',b,(.017,.016,.022))
    rod('trim',b,c,.012,.014)
    oval('trim',(c[0]+.026,y+side*.019,1.097),(.059,.023,.017),-.16)
    for j in [-1,0,1]:
        rod('trim',(c[0]+.03,y+side*.02,1.098),(c[0]+.095-abs(j)*.012,y+side*.02+j*.019,1.112),.01,.006)
sweep('sight',[(.066,.105,.043),(.104,.108,.043),(.14,.115,.036),(.156,.124,.032)],1.15,y)
sweep('rubber',[(.147,.12,.035),(.166,.129,.032),(.179,.15,.026),(.188,.177,.017),(.188,.203,.004)],1.1,y)
row_two(.12)


# Vintage enamel moon cruiser. Brass rivets and a domed blue porthole.
model,parts='rocket',[]
palette(body='f1e7d6',trim='d62332',rubber='163047',steel='e7a341',sight='10bfea')
y=.152
def barrel(key,z0,z1,r0,r1=None,b=.003):
    rod(key,(0,y,z0),(0,y,z1),r0,r1,b)

barrel('rubber',.005,.121,.15,.104,.008)
barrel('steel',.019,.039,.149,.143)
barrel('trim',.103,.235,.102,.132)
barrel('steel',.203,.228,.131,.135)
barrel('body',.223,.508,.133,.154)
barrel('body',.505,.756,.154,.133)
barrel('trim',.731,.766,.137,.132)
barrel('steel',.761,.779,.134,.13)
sweep('trim',[(0,.774,.13),(0,.82,.121),(0,.878,.104),(0,.939,.077),(0,.999,.044),(0,1.047,.009)],1,y)
rod('steel',(0,y,1.036),(0,y,1.106),.007)
oval('steel',(0,y,1.104),(.019,.019,.019))
for side in [-1,1]:
    profile=[(.077,.134),(.197,.013),(.235,.013),(.227,.136),(.212,.216),(.174,.295),(.112,.355)]
    slab('trim',[(side*x,z) for x,z in profile[::side]],y-.023,.046,.009)
    rod('steel',(side*.213,y,.009),(side*.213,y,.025),.026)
    for key,r,d in [('rubber',.093,.164),('steel',.086,.174),('rubber',.068,.179)]:
        rod(key,(0,y+side*.102,.592),(0,y+side*d,.592),r,edge=.004)
    oval('sight',(0,y+side*.174,.592),(.06,.024,.06))
    for j in range(8):
        a=j*pi/4
        oval('body',(.077*cos(a),y+side*.174,.592+.077*sin(a)),(.005,.004,.005),0,10)
    for i in range(3):
        block('rubber',0,y+side*(.142-i*.002),.39-i*.029,.081,.012,.012,.005)
barrel('trim',.432,.451,.152,.154)
row_two(-.71)


# Croquet. The barrel axis follows the shot so the circular end meets the ball.
model,parts='hammer',[]
palette(body='995329',steel='e5aa4e',trim='cd3033',sight='edbf82',rubber='45251a')
y=.153
rod('body',(0,.004,.104),(0,.302,.104),.099,edge=.008)
for side in [-1,1]:
    def along(distance):
        return (0,y+side*distance,.104)
    rod('steel',along(.112),along(.137),.101,edge=.002)
    rod('rubber',along(.1),along(.105),.1)
    rod('sight',along(.147),along(.153),.088,edge=.002)
    rod('body',along(.151),along(.154),.079)
    rod('trim',along(.153),along(.155),.023)
block('sight',0,y,.203,.008,.203,.002,.0008)
barrel('rubber',.18,.238,.043,.03)
barrel('steel',.224,.242,.035,.031)
barrel('sight',.235,.923,.027,.022)
for z in [.26,.284,.752,.777]:
    barrel('trim',z,z+.013,.028,.028,.001)
barrel('steel',.812,.834,.031)
barrel('rubber',.828,1.107,.03,.035)
for i in range(14):
    z=.836+.019*i
    barrel('body',z,z+.005,.031+i*.00036,.031+i*.00036,.001)
barrel('steel',1.096,1.11,.036)
barrel('trim',1.106,1.125,.035,.032)
row_two(.68)

target=root/'client/src/rendering/putters.json'
target.write_text(json.dumps(models,separators=(',',':')))
(root/'shots').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'shots/Retro-Putters.blend'))

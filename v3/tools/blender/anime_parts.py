"""Original anime-style parts that HANG, for Character Studio 3D's swing bones (Daniel 2026-12-14, anime templates).
Made here from scratch (CC0, Project Behavior), on the Quaternius UBC skeleton so every UBC base can wear them:
  Hair_Ponytail.glb, Hair_TwinTails.glb   = the UBC "SimpleParted" hair cap (CC0) + generated tails, all on Head
  Anime_Skirt_Pleated.glb                 = pleated skirt, on pelvis (Hips)
  Anime_Skirt_CoatTails.glb               = two coat tails at the back, on pelvis (Hips)
They carry NO swing bones: char3d.js makes those from the mesh when a character wears them.
Run (pip bpy): python v3/tools/blender/anime_parts.py <characters folder>"""
import bpy, bmesh, math, os, sys
from mathutils import Vector

CH = os.path.abspath(sys.argv[-1] if len(sys.argv) > 1 else 'characters')
UBC = os.path.join(CH, 'bases', 'quaternius_ubc')
OUT = os.path.join(CH, 'bases', 'anime_parts')


def fresh(glb):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    return arm


def bone_head(arm, name):
    return arm.matrix_world @ arm.data.bones[name].head_local


def skin(obj, arm, group):
    """weight every vertex of obj 1.0 to one bone, armature modifier + parent like the imported parts"""
    vg = obj.vertex_groups.new(name=group)
    vg.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
    obj.parent = arm
    mod = obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm


def mat(name, rgb, rough=.7):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    return m


def export(name, keep):
    for o in list(bpy.data.objects):
        if o.type != 'ARMATURE' and o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='SELECT')
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', use_selection=True,
                              export_animations=False, export_skins=True, export_morph=False, export_yup=True)
    print('wrote', name)


def tube(name, pts, radii, ring=12, flat=1.0, ridge=.18, seed=0):
    """a hair tail: rings along pts (each with its radius), a few soft ridges round it (anime clumps), closed tip"""
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = t.cross(Vector((0, 0, 1)))
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        up = side.cross(t).normalized()
        r = radii[i]
        rr = []
        for k in range(ring):
            a = 2 * math.pi * k / ring
            wob = 1 + ridge * math.cos(a * 3 + seed + i * .35) * (i / len(pts))   # clumps get sharper toward the tip
            rr.append(bm.verts.new(p + (side * math.cos(a) * flat + up * math.sin(a)) * r * wob))
        rings.append(rr)
    for i in range(len(rings) - 1):
        for k in range(ring):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % ring], rings[i + 1][(k + 1) % ring], rings[i + 1][k]))
    tip = bm.verts.new(pts[-1] + (pts[-1] - pts[-2]).normalized() * radii[-1] * 2)
    for k in range(ring):
        bm.faces.new((rings[-1][k], rings[-1][(k + 1) % ring], tip))
    bm.faces.new(list(reversed(rings[0])))
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def curve(a, b, c, n):
    """quadratic bezier a -> c pulled toward b, n points"""
    out = []
    for i in range(n):
        t = i / (n - 1)
        out.append(a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t)
    return out


def taper(n, r0, rmax, rtip, peak=.3):
    out = []
    for i in range(n):
        t = i / (n - 1)
        out.append(r0 + (rmax - r0) * (t / peak) if t < peak else rtip + (rmax - rtip) * ((1 - t) / (1 - peak)) ** .8)
    return out


def hair(name, tails):
    arm = fresh(os.path.join(UBC, 'Hair_SimpleParted.glb'))
    cap = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Hair'))
    # tails take the cap's own colour: every tail vertex uses the UV of the cap's back-most vertex
    uvl = cap.data.uv_layers.active
    back = max(cap.data.vertices, key=lambda v: (cap.matrix_world @ v.co).y)
    uv = next(uvl.data[li].uv.copy() for li in range(len(cap.data.loops)) if cap.data.loops[li].vertex_index == back.index)
    obs = []
    for i, (pts, radii, flat) in enumerate(tails):
        ob = tube('tail%d' % i, pts, radii, flat=flat, seed=i * 1.7)
        ob.data.uv_layers.new(name=uvl.name)
        for d in ob.data.uv_layers[0].data:
            d.uv = uv
        ob.data.materials.append(cap.data.materials[0])
        skin(ob, arm, 'Head')
        obs.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    cap.select_set(True)
    bpy.context.view_layer.objects.active = cap
    bpy.ops.object.join()
    cap.name = cap.data.name = name
    export(name, [cap])


def body_radii(z0, z1):
    """half widths (x) and depths (y, about the middle) of the UBC female body between heights z0..z1"""
    fresh(os.path.join(UBC, 'Superhero_Female.glb'))
    body = bpy.data.objects['Superhero_Female']
    ps = [body.matrix_world @ v.co for v in body.data.vertices]
    ps = [p for p in ps if z0 <= p.z <= z1 and abs(p.x) < .3]
    rx = max(abs(p.x) for p in ps)
    ylo, yhi = min(p.y for p in ps), max(p.y for p in ps)
    return rx, (yhi - ylo) / 2, (yhi + ylo) / 2


def ring_skirt(name, top, bot, rx, ry, cy, flare, pleats, arcs=None, thick=.008, rows=14, cols=96, colour=(.07, .09, .2)):
    """a skirt (arcs None = all round) or strips of it (arcs = [(a0, a1) radians], 0 = back), solidified, on pelvis"""
    arm = fresh(os.path.join(UBC, 'Superhero_Female.glb'))
    bm = bmesh.new()
    for arc in (arcs or [None]):
        a0, a1 = arc if arc else (0, 2 * math.pi)
        n = cols if not arc else max(8, int(cols * (a1 - a0) / (2 * math.pi)))
        grid = []
        for r in range(rows + 1):
            t = r / rows
            z = top + (bot - top) * t
            f = 1 + (flare - 1) * t ** 1.3
            row = []
            for k in range(n):
                a = a0 + (a1 - a0) * k / (n - (1 if arc else 0))
                tri = abs(((a * pleats / (2 * math.pi)) % 1) - .5) * 2                       # pleat zig-zag 0..1
                pr = 1 + (.07 * t + .015) * (tri - .5) if pleats else 1
                row.append(bm.verts.new((math.sin(a) * rx * f * pr, cy + math.cos(a) * ry * f * pr, z)))
            grid.append(row)
        for r in range(rows):
            for k in range(n if not arc else n - 1):
                k2 = (k + 1) % n
                bm.faces.new((grid[r][k], grid[r + 1][k], grid[r + 1][k2], grid[r][k2]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    for p in me.polygons:
        p.use_smooth = True
    sol = ob.modifiers.new('Solid', 'SOLIDIFY')
    sol.thickness = thick
    sol.offset = 1
    bpy.ops.object.modifier_apply(modifier='Solid')
    me.calc_normals() if hasattr(me, 'calc_normals') else None
    me.materials.append(mat(name + '_Cloth', colour))
    skin(ob, arm, 'pelvis')
    export(name, [ob])


if __name__ == '__main__':
    # on the SimpleParted cap's skeleton: Head pivot (0, .017, 1.60), cap up to 1.84, back of the head at y +.1
    P = Vector
    hair('Hair_Ponytail', [(curve(P((0, .085, 1.765)), P((0, .17, 1.74)), P((0, .15, 1.30)), 22), taper(22, .022, .042, .006, .25), .8)])
    hair('Hair_TwinTails', [(curve(P((s * .075, .05, 1.775)), P((s * .16, .09, 1.70)), P((s * .13, .08, 1.28)), 22), taper(22, .018, .036, .005, .22), .85)
                            for s in (1, -1)])
    rx, ry, cy = body_radii(.95, 1.05)
    ring_skirt('Anime_Skirt_Pleated', 1.07, .70, rx + .02, ry + .02, cy, 1.45, 18)
    rx, ry, cy = body_radii(.98, 1.06)
    ring_skirt('Anime_Skirt_CoatTails', 1.03, .42, rx + .025, ry + .025, cy, 1.25, 0, arcs=[(-math.radians(80), -math.radians(10)), (math.radians(10), math.radians(80))], colour=(.12, .1, .1))

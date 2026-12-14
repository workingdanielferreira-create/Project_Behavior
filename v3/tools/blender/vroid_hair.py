"""VRoid CC0 anime hair -> Character Studio 3D hair parts (Daniel 2026-12-14: "a lot more female hairstyles, more
detail, mapped better").
Source: "VRoid Studio CC0 models" (OpenGameArt, https://opengameart.org/content/vroid-studio-cc0-models): sample
avatars from the VRoid Studio alphas by the VRoid Project (pixiv), VRM 0.x. Licence read from each file's own VRM meta
(see characters/bases/CREDITS.md, vroid_hair). Only the hair is taken: the Hair001 mesh + the HairBack scalp layer.

  1. map:  head by head. The VRoid head (face + head-weighted body skin) is scaled per axis onto the UBC head (width
           above the ears, depth, crown height), then every hair vertex keeps its own distance to the scalp: along the
           ray from the head centre it sits as far out of the UBC scalp as it sat out of the VRoid one. Below the head
           (long hair on the back / shoulders) it follows the neck with the body's size ratio, blended in at the neck.
  2. fit:  hair that would sit inside the UBC shoulders / back / chest is pushed out of it (GAP).
  3. skin: every vertex on the Head bone (like the UBC / Proxy hair; Character Studio's swing bones add the sway).
  4. cover: the scalp skin right under the HairBack layer is stored as extras "c3d_cover" (see proxy_import.py).
  5. look: textures as they are (VRoid hair textures are white / grey strands: the studio tint colours them), the
           material colour set to white, alpha kept as a cut-out.

Writes characters/bases/vroid_hair/<Female|Male>_<Style>.glb (every style for both UBC bodies).
Run (pip bpy): python -I v3/tools/blender/vroid_hair.py <folder with the .vrm files> <characters folder>"""
import bpy, bmesh, os, sys, base64, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SRC = os.path.abspath(sys.argv[1])
CH = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else 'characters')
UBC = os.path.join(CH, 'bases', 'quaternius_ubc')
OUT = os.path.join(CH, 'bases', 'vroid_hair')
GAP, COVER, DEEP = .005, .03, .02
# source file -> style name (what the studio lists)
# (AvatarSample_D_Darkness has the same hair as AvatarSample_D, so it is left out)
STYLES = {'HairSample_Female': 'Cat_Ear_Twin_Tails', 'AvatarSample_D': 'Blunt_Bob_Hairclip', 'AvatarSample_E': 'Mushroom_Bob_Ahoge',
          'AvatarSample_F': 'Short_Fluffy_Horn_Clips', 'AvatarSample_G': 'Long_Side_Ponytail', 'Sendagaya_Shino': 'Long_Straight_Hime',
          'HairSample_Male': 'Spiky_Short'}
# (Sakurada_Fumiriya's hair is left out too: its cards do not survive the fit, the top of the head shows through)
ONLY = os.environ.get('VH_ONLY', '')


def say(*a):
    print(*a, flush=True)


def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def ubc(sex):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(UBC, 'Superhero_%s.glb' % sex))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name.lower().startswith('superhero'))
    eyes = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Eyes'))
    body['eye_z'] = float(world(eyes)[:, 2].mean())
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o is not body:
            bpy.data.objects.remove(o, do_unlink=True)
    return arm, body


def strongest(o):
    names = {g.index: g.name for g in o.vertex_groups}
    return [max(((g.weight, names[g.group]) for g in v.groups), default=(0, ''))[1] for v in o.data.vertices]


def world(o):
    return np.array([tuple(o.matrix_world @ v.co) for v in o.data.vertices])


def bvh_of(o, keep=None):
    """BVH of o in world space; keep = vertex mask (faces with all corners kept)"""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    if keep is not None:
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(keep[v.index] for v in f.verts)], context='FACES')
    t = BVHTree.FromBMesh(bm)
    bm.free()
    return t


def head_box(P):
    """centre + size of a head point cloud: width above the ears, depth, crown over the head bone"""
    z0, z1 = P[:, 2].min(), P[:, 2].max()
    band = P[(P[:, 2] > z0 + .55 * (z1 - z0)) & (P[:, 2] < z0 + .85 * (z1 - z0))]
    return np.array([0, (band[:, 1].min() + band[:, 1].max()) / 2, 0]), \
        np.array([np.abs(band[:, 0]).max(), band[:, 1].max() - band[:, 1].min(), z1])


def ray(bvh, c, d, far=.4):
    h = bvh.ray_cast(Vector(c), Vector(d), far)
    return (h[0] - Vector(c)).length if h[0] is not None else None


class HeadMap:
    # source rig: head / neck bones, eye landmark (a bone, or a z height), head-skin test on a vertex's strongest group
    VROID = {'head': 'J_Bip_C_Head', 'neck': 'J_Bip_C_Neck', 'eye': 'J_Adj_L_FaceEye', 'is_head': lambda g: g == 'J_Bip_C_Head'}

    def __init__(self, arm, body, varm, vhead_objs, rig=None):
        rig = rig or self.VROID
        reg = strongest(body)
        Pu = world(body)
        self.hu = np.array(tuple(arm.matrix_world @ arm.data.bones['Head'].head_local))
        self.nu = np.array(tuple(arm.matrix_world @ arm.data.bones['neck_01'].head_local))
        mu = np.array([r == 'Head' for r in reg])
        self.bvh_u = bvh_of(body, mu)                       # UBC head skin
        self.bvh_body = bvh_of(body, ~mu)                   # the rest of the UBC body (push-out target)
        self.hv = np.array(tuple(varm.matrix_world @ varm.data.bones[rig['head']].head_local))
        self.nv = np.array(tuple(varm.matrix_world @ varm.data.bones[rig['neck']].head_local))
        pts, objs = [], []
        for o in vhead_objs:
            r = strongest(o)
            m = np.array([rig['is_head'](x) for x in r])
            pts.append(world(o)[m])
            objs.append((o, m))
        Pv = np.concatenate(pts)
        cu, su = head_box(Pu[mu])
        cv, sv = head_box(Pv)
        self.cu, self.cv = cu + np.array([0, 0, self.hu[2]]), cv + np.array([0, 0, self.hv[2]])
        self.k = np.array([su[0] / sv[0], su[1] / sv[1], (su[2] - self.hu[2]) / (sv[2] - self.hv[2])])
        self.kb = (self.hu[2] - 0) / (self.hv[2] - 0)       # body below the head: overall size ratio
        # heights by landmarks (head bone, eyes, crown): bangs end at the same place over the eyes
        ev = rig['eye'] if isinstance(rig['eye'], float) else np.array(tuple(varm.matrix_world @ varm.data.bones[rig['eye']].head_local))[2]
        self.zv = np.array([self.hv[2], ev, sv[2]])
        self.zu = np.array([self.hu[2], body['eye_z'], su[2]])
        # the VRoid head skin, mapped (for the scalp distances)
        bm = bmesh.new()
        for o, m in objs:
            t = bmesh.new()
            t.from_mesh(o.data)
            t.transform(o.matrix_world)
            bmesh.ops.delete(t, geom=[f for f in t.faces if not all(m[v.index] for v in f.verts)], context='FACES')
            for v in t.verts:
                v.co = Vector(self.affine(np.array(tuple(v.co))))
            me = bpy.data.meshes.new('tmp')
            t.to_mesh(me)
            bm.from_mesh(me)
            bpy.data.meshes.remove(me)
            t.free()
        self.bvh_v = BVHTree.FromBMesh(bm)
        bm.free()
        zt = self.hu[2] + su[2] - self.hu[2]
        self.c = np.array([0, cu[1], self.hu[2] + .45 * (zt - self.hu[2])])   # head centre for the scalp rays
        say('  head scale', self.k.round(3), 'body', round(self.kb, 3))

    def affine(self, p):
        q = self.cu + (p - self.cv) * self.k
        zv, zu = self.zv, self.zu
        i = 0 if p[2] < zv[1] else 1
        q[2] = zu[i] + (p[2] - zv[i]) * (zu[i + 1] - zu[i]) / (zv[i + 1] - zv[i])
        return q

    def __call__(self, p):
        a = self.affine(p)
        # keep the distance to the scalp along the ray from the head centre
        d = a - self.c
        L = np.linalg.norm(d)
        if L > 1e-6:
            d /= L
            w = ss(-.75, -.35, d[2])
            if w > 0:
                rs, ru = ray(self.bvh_v, self.c, d), ray(self.bvh_u, self.c, d)
                if rs is not None and ru is not None and abs(ru - rs) < .05:
                    a = self.c + d * (L + (ru - rs) * w)
        b = self.nu + (p - self.nv) * self.kb
        wh = ss(self.nv[2], self.hv[2] + .015, p[2])
        return a * wh + b * (1 - wh)


def push_out(me, bvh, gap, iters=3):
    vs = me.vertices
    nb = [[] for _ in vs]
    for e in me.edges:
        a, b = e.vertices
        nb[a].append(b)
        nb[b].append(a)
    moved = set()
    for it in range(iters):
        for v in vs:
            q, n, _, d = bvh.find_nearest(v.co, .15)
            if q is None:
                continue
            off = (v.co - q).dot(n)
            if off < gap and off > -.08:
                v.co = q + n * gap
                moved.add(v.index)
        if it < iters - 1:
            new = {}
            for i in moved:
                if nb[i]:
                    c = sum((vs[k].co for k in nb[i]), Vector()) / len(nb[i])
                    new[i] = vs[i].co.lerp(c, .5)
            for i, c in new.items():
                vs[i].co = c
    return len(moved)


def hair_object(name):
    """Hair001 + the HairBack faces of Body, as one new mesh (world space, no weights), one material slot each"""
    bm, mats, idx = bmesh.new(), [], []
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        if o.name.startswith('Hair'):
            keep = set(range(len(o.data.materials)))
        elif o.name.startswith('Body'):
            keep = {i for i, m in enumerate(o.data.materials) if m and 'HairBack' in m.name}
        else:
            continue
        if not keep:
            continue
        t = bmesh.new()
        t.from_mesh(o.data)
        t.transform(o.matrix_world)
        bmesh.ops.delete(t, geom=[f for f in t.faces if f.material_index not in keep], context='FACES')
        slot = {}
        for k in sorted(keep):
            slot[k] = len(mats)
            mats.append(o.data.materials[k])
        idx += [slot[f.material_index] for f in t.faces]
        me = bpy.data.meshes.new('tmp')
        t.to_mesh(me)
        t.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    bm.faces.ensure_lookup_table()
    for f, k in zip(bm.faces, idx):                       # (appending a mesh to a bmesh loses its material indices)
        f.material_index = k
    me = bpy.data.meshes.new(name)
    for m in mats:
        me.materials.append(m)
    bm.to_mesh(me)
    bm.free()
    out = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(out)
    out.data.shape_keys and out.shape_key_clear()
    # colour factor white (the textures carry the strands), cut-out alpha. (Slots are replaced in place: clearing
    # them would reset every face's material index.)
    for i, m in enumerate(list(out.data.materials)):
        m = m.copy()
        if m.use_nodes:
            tex = next((n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE'), None)
            grey_texture(tex.image if tex else None)          # (unlit samples have no BSDF: still their texture)
            b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if b:
                for l in list(b.inputs['Base Color'].links):
                    if l.from_node.type != 'TEX_IMAGE':          # a colour multiply node in between: wire the texture straight in
                        tex = next((n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE'), None)
                        if tex:
                            m.node_tree.links.new(tex.outputs['Color'], b.inputs['Base Color'])
                b.inputs['Metallic'].default_value = 0
                b.inputs['Emission Strength'].default_value = 0
        m.use_backface_culling = False               # VRoid hair cards are seen from both sides (MToon cull off)
        m.blend_method = 'CLIP'
        m.alpha_threshold = .5
        out.data.materials[i] = m
    return out


def grey_texture(img, force=False):
    """hair textures to light grey strands (some samples bake a dark colour in): the studio tint then gives any colour.
    Colourful textures (ribbons, clips, horns) keep their colours."""
    if img is None or img.get('c3d_grey') is not None:
        return
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    a = px[:, 3] > .5
    if not a.any():
        return
    rgb = px[a, :3]
    sat = (rgb.max(1) - rgb.min(1)).mean()
    img['c3d_grey'] = float(sat)
    if sat > .12 and not force:
        return
    lum = px[:, :3] @ np.array([.2126, .7152, .0722], dtype=np.float32)
    hi = np.percentile(lum[a], 98) or 1
    g = np.clip(lum / hi, 1e-4, 1)
    m = float(np.clip(g[a].mean(), .02, .98))
    g = g ** (math.log(.8) / math.log(m)) * .97           # same strand detail, average brightness .8
    px[:, 0] = px[:, 1] = px[:, 2] = g
    img.pixels[:] = px.ravel()
    img.update()
    img.pack()                                            # the exporter writes the packed (edited) pixels


def fix_glb(path):
    """material settings the Blender exporter does not take from these node trees: white colour factor (the texture is
    the hair), cut-out alpha (no sorting trouble), lit (Character Studio makes its own toon material anyway)"""
    import json, struct
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    for m in j.get('materials', []):
        m.setdefault('pbrMetallicRoughness', {})['baseColorFactor'] = [1, 1, 1, 1]
        m['alphaMode'], m['alphaCutoff'], m['doubleSided'] = 'MASK', .5, True
        (m.get('extensions') or {}).pop('KHR_materials_unlit', None)
        if 'extensions' in m and not m['extensions']:
            del m['extensions']
    used = j.get('extensionsUsed', [])
    if 'KHR_materials_unlit' in used:
        used.remove('KHR_materials_unlit')
    if not used:
        j.pop('extensionsUsed', None)
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    rest = b[20 + n:]
    out = struct.pack('<I', len(js)) + b'JSON' + js + rest
    open(path, 'wb').write(b[:8] + struct.pack('<I', 12 + len(out)) + out)


def face_out(me, c):
    """hair cards facing out (away from the head, below it away from the body's axis): some samples have cards
    whose normals point in, which a toon material shades black"""
    bm = bmesh.new()
    bm.from_mesh(me)
    n = 0
    for f in bm.faces:
        p = f.calc_center_median()
        q = Vector((c[0], c[1], min(p.z, c[2])))
        if f.normal.dot(p - q) < 0:
            f.normal_flip()
            n += 1
    bm.to_mesh(me)
    bm.free()
    if me.has_custom_normals:
        me.free_normals_split() if hasattr(me, 'free_normals_split') else None
        bpy.ops.object.select_all(action='DESELECT')
    return n


def cover_mask(body, hair):
    """scalp skin under the HairBack layer (that layer is solid, the strands are not)"""
    hb = [i for i, m in enumerate(hair.data.materials) if 'HairBack' in m.name]
    if not hb:
        return '', 0
    bm = bmesh.new()
    bm.from_mesh(hair.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in hb], context='FACES')
    bvh = BVHTree.FromBMesh(bm)
    bm.free()
    reg = strongest(body)
    bits = bytearray((len(body.data.vertices) + 7) // 8)
    n = 0
    for v in body.data.vertices:
        if reg[v.index] != 'Head':
            continue
        p, nr = body.matrix_world @ v.co, (body.matrix_world.to_3x3() @ v.normal).normalized()
        if bvh.ray_cast(p - nr * DEEP, nr, COVER + DEEP)[0] is not None:
            bits[v.index >> 3] |= 1 << (v.index & 7)
            n += 1
    return base64.b64encode(bytes(bits)).decode(), n


def hair_skin(hair, arm, M):
    hair.parent = arm
    # Head over the skull; below it the hair rides the neck, then the upper spine (shoulders / back / chest),
    # so a bowed head does not swing long hair off the back. The rig is untouched: only this part's weights.
    zh, zn = M.hu[2], M.nu[2]
    gs = {b: hair.vertex_groups.new(name=b) for b in ('Head', 'neck_01', 'spine_03')}
    for v in hair.data.vertices:
        z = v.co.z
        a = float(ss(zh - .03, zh + .04, z))                 # Head share
        c = float(ss(zn - .01, zn - .08, z))                 # spine share
        w = {'Head': a, 'spine_03': c * (1 - a), 'neck_01': (1 - a) * (1 - c)}
        for b, x in w.items():
            if x > 1e-4:
                gs[b].add([v.index], x, 'REPLACE')
    mod = hair.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm


def load_vrm(path, key):
    """import a VRM 0.x (glTF 2.0) file turned round to face the UBC bodies' way; returns the new objects"""
    before = set(bpy.data.objects)
    if path.lower().endswith('.vrm'):   # the glTF importer reads it under a .glb name
        tmp = os.path.join(bpy.app.tempdir or '/tmp', key + '.glb')
        with open(path, 'rb') as a, open(tmp, 'wb') as b:
            b.write(a.read())
        path = tmp
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    varm = next(o for o in new if o.type == 'ARMATURE')
    varm.rotation_mode = 'XYZ'
    varm.rotation_euler[2] += math.pi           # VRM 0.x models face glTF -Z (the UBC bodies face +Z): turn round
    bpy.context.view_layer.update()
    return new


def run():
    files = sorted(f for f in os.listdir(SRC) if f.lower().endswith(('.vrm', '.glb')))
    for sex in ('Female', 'Male'):
        for f in files:
            key = os.path.splitext(f)[0].replace(' ', '_')
            if key not in STYLES or (ONLY and ONLY not in key):
                continue
            arm, body = ubc(sex)
            new = load_vrm(os.path.join(SRC, f), key)
            varm = next(o for o in new if o.type == 'ARMATURE')
            heads = [o for o in new if o.type == 'MESH' and (o.name.startswith('Face') or o.name.startswith('Body'))]
            M = HeadMap(arm, body, varm, heads)
            borrow = not any('HairBack' in (m.name if m else '') for o in heads for m in o.data.materials)
            if borrow:
                # no scalp layer in this sample: borrow the VRoid base's (Base_Female, CC0), so no bald patch shows
                new += load_vrm(os.path.join(SRC, 'Base_Female.vrm'), 'Base_Female')
            fn = sex + '_' + STYLES[key]
            hair = hair_object(fn)
            if borrow:   # ... cut to the style's own length (a short cut must not get the base's long cap)
                me = hair.data
                hb = {i for i, m in enumerate(me.materials) if 'HairBack' in m.name}
                zs = [v.co.z for v in me.vertices]
                low = np.percentile([zs[p.vertices[0]] for p in me.polygons if p.material_index not in hb], 2)
                bm = bmesh.new()
                bm.from_mesh(me)
                bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in hb and f.calc_center_median().z < low], context='FACES')
                bm.to_mesh(me)
                bm.free()
            for o in new:
                bpy.data.objects.remove(o, do_unlink=True)
            for v in hair.data.vertices:
                v.co = Vector(M(np.array(tuple(v.co))))
            moved = push_out(hair.data, M.bvh_body, GAP)
            for a in [a for a in hair.data.attributes if a.name == 'custom_normal']:
                hair.data.attributes.remove(a)       # normals from the (moved) shape, not the source's
            flipped = face_out(hair.data, M.c)
            for p in hair.data.polygons:
                p.use_smooth = True
            hair.data.update()
            cov, nc = cover_mask(body, hair)
            hair_skin(hair, arm, M)
            if cov:
                hair['c3d_cover'] = cov
            hair['c3d_src'] = 'VRoid Project (pixiv), VRoid Studio alpha sample %s, OpenGameArt "VRoid Studio CC0 models"' % key
            hair.name = hair.data.name = fn
            os.makedirs(OUT, exist_ok=True)
            bpy.ops.object.select_all(action='DESELECT')
            arm.select_set(True)
            hair.select_set(True)
            bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, fn + '.glb'), export_format='GLB', use_selection=True,
                                      export_animations=False, export_skins=True, export_morph=False, export_yup=True,
                                      export_extras=True)
            fix_glb(os.path.join(OUT, fn + '.glb'))
            say('%-34s %6d verts  pushed %4d  flipped %5d  covers %4d' % (fn, len(hair.data.vertices), moved, flipped, nc))


if __name__ == '__main__':
    run()

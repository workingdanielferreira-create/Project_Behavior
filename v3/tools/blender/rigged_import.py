"""Rigged character .blend -> Character Studio 3D parts (Daniel 2026-12-14, the packs he downloaded into v3/lib).
Source / licence of these packs: UNKNOWN, supplied by Daniel (see characters/bases/CREDITS.md): check before any release.

Takes the hair and clothes off a rigged character and fits them onto the Quaternius UBC female AND male bodies with
the same maps as the other packs, so they wear like every other part. The UBC rig is never touched:

  clothes: proxy_import.Mapper with this character's body as the source (joints from its deform bones, body regions
           from each vertex's strongest bone), pushed out of the UBC body, weights copied from the UBC skin under them
           (skirts ride the pelvis), skin under them hidden ("c3d_cover").
  hair:    vroid_hair.HeadMap with this character's head as the source (head / neck bones, eye height, scalp distances),
           pushed off the body, Head -> neck -> upper spine weights, scalp cap = cover layer.

Textures are cut to TEX px (normal / roughness maps dropped: the studio draws its own toon material); a separate alpha
map is folded into the colour map's alpha (cut-out). Writes characters/bases/supplied_parts/<slot>/<Female|Male>_<Name>.glb.
Run (pip bpy): python -I v3/tools/blender/rigged_import.py <Freya.blend> <characters folder>"""
import bpy, bmesh, os, re, sys, json, struct
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import proxy_import as px          # noqa: E402  (both read argv[1] / argv[2] the same way: blend, characters folder)
import vroid_hair as vh            # noqa: E402

SRC, CH = px.SRC, px.CH
OUT = os.path.join(CH, 'bases', 'supplied_parts')
TEX = 1024

# per source file: its rig (Rigify DEF bones), the pieces to take and where they go
PACKS = {
    'Freya': {
        'rig': 'Unity_Rig', 'body': 'Body', 'eyes': 'Eyes', 'head': 'DEF-spine.006', 'neck': 'DEF-spine.004',
        'hair': {'Hair': 'Long_Layered'},                        # object -> style name; its 'Cap' material = scalp cover
        'clothes': {'Top': ('torso', 'Halter_Top'), 'Skirt': ('skirt', 'Pleated_Mini_Skirt'),
                    'Stockings': ('socks', 'Thigh_High_Stockings')},
    },
}
# Rigify deform bone -> Proxy-style body region (what proxy_import.Mapper reads)
REGION = [(r'DEF-spine$', 'Groin'), (r'DEF-spine\.001', 'Lower Belly'), (r'DEF-spine\.002', 'Upper Belly'),
          (r'DEF-(spine\.003|breast)', 'Chest'), (r'DEF-shoulder', 'Shoulders'), (r'DEF-spine\.00[45]', 'Neck'),
          (r'DEF-upper_arm', 'Upper Arm'), (r'DEF-forearm', 'Lower Arm'), (r'DEF-(hand|f_|thumb|palm)', 'Hand'),
          (r'DEF-(pelvis|glute|anus|vagina)', 'Groin'), (r'DEF-thigh', 'Upper Leg'), (r'DEF-shin', 'Lower Leg'),
          (r'DEF-(foot|toe)', 'Foot')]
BODYBONE = re.compile(r'DEF-(spine(\.00[0-5])?$|shoulder|upper_arm|forearm|hand|f_|thumb|palm|breast|pelvis|glute|anus|vagina|thigh|shin|foot|toe)')


def region(g):
    for pat, r in REGION:
        if re.match(pat, g):
            return r
    return 'Head'


def source_body(rig, body, eyes):
    """(joints, points, regions) of the source body in proxy_import's terms"""
    H = lambda n: np.array(tuple(rig.matrix_world @ rig.data.bones[n].head_local))
    T = lambda n: np.array(tuple(rig.matrix_world @ rig.data.bones[n].tail_local))
    P = vh.world(body)
    reg = [region(g) for g in vh.strongest(body)]
    j = {}
    for s in 'LR':
        j['shoulder' + s] = H('DEF-upper_arm.' + s)
        j['elbow' + s] = H('DEF-forearm.' + s)
        j['wrist' + s] = H('DEF-hand.' + s)
        j['hand' + s] = T('DEF-f_middle.03.' + s)
        j['hip' + s] = H('DEF-thigh.' + s)
        j['knee' + s] = H('DEF-shin.' + s)
        j['ankle' + s] = H('DEF-foot.' + s)
        j['toe' + s] = T('DEF-toe.' + s) * np.array([1, 1, 0])
    j['neck'] = H('DEF-spine.004')
    j['head'] = H('DEF-spine.006')
    j['top'] = np.array([0, 0, P[:, 2].max()])
    return j, P, reg


def find_img(mat, *keys):
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and all(k.lower() in n.image.name.lower() for k in keys):
            return n.image
    return None


def small_image(img, alpha=None, name=None):
    """a TEX px copy of img (alpha = a separate mask folded into its alpha channel), packed"""
    out = img.copy()
    out.name = name or img.name
    if max(out.size) > TEX:
        out.scale(TEX, TEX)
    if alpha is not None:
        a = alpha.copy()
        a.scale(*out.size)
        px_ = np.array(out.pixels[:], dtype=np.float32).reshape(-1, 4)
        pa = np.array(a.pixels[:], dtype=np.float32).reshape(-1, 4)
        px_[:, 3] = pa[:, :3].mean(1)
        out.pixels[:] = px_.ravel()
        bpy.data.images.remove(a)
    out.update()
    out.pack()
    return out


def plain_material(mat, name, alpha_key=None):
    """the colour map only (+ cut-out alpha), on a plain Principled BSDF"""
    col = find_img(mat, 'basecolor')
    alpha = find_img(mat, alpha_key) if alpha_key else None
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    b.inputs['Metallic'].default_value = 0
    b.inputs['Roughness'].default_value = .8
    if col is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = small_image(col, alpha, name)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if alpha is not None:
            nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    return m


def fix_glb(path, cutout):
    """white colour factor (the texture is the colour), cut-out alpha where the part has holes, both sides drawn"""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    for m in j.get('materials', []):
        m.setdefault('pbrMetallicRoughness', {})['baseColorFactor'] = [1, 1, 1, 1]
        if cutout:
            m['alphaMode'], m['alphaCutoff'] = 'MASK', .5
        else:
            m.pop('alphaMode', None)
        m['doubleSided'] = True
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    out = struct.pack('<I', len(js)) + b'JSON' + js + b[20 + n:]
    open(path, 'wb').write(b[:8] + struct.pack('<I', 12 + len(out)) + out)


def baked(o):
    """o as one plain world-space mesh in its rest shape (modifiers such as Subdivision applied, armature at rest)"""
    for m in o.modifiers:
        if m.type == 'ARMATURE':
            m.show_viewport = False
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    me.transform(o.matrix_world)
    out = bpy.data.objects.new(o.name + '_fit', me)
    bpy.context.scene.collection.objects.link(out)
    return out


def export(arm, o, slot, fn, cutout, uv=True):
    d = os.path.join(OUT, slot)
    os.makedirs(d, exist_ok=True)
    o.name = o.data.name = fn
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    o.select_set(True)
    path = os.path.join(d, fn + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=False,
                              export_skins=True, export_morph=False, export_yup=True, export_extras=True,
                              export_texcoords=uv)
    fix_glb(path, cutout)
    return path


def run():
    key = os.path.splitext(os.path.basename(SRC))[0]
    pk = PACKS[key]
    for sex in px.SEXES:
        arm, body = vh.ubc(sex)
        got = px.append({pk['rig'], pk['body'], pk['eyes']} | set(pk['hair']) | set(pk['clothes']))
        rig = got[pk['rig']]
        rig.data.pose_position = 'REST'
        bpy.context.view_layer.update()
        src = source_body(rig, got[pk['body']], got[pk['eyes']])
        M = px.Mapper(None, arm, body, src=src)
        ubvh = vh.bvh_of(body)
        # ---- clothes
        for name, (slot, label) in pk['clothes'].items():
            o = baked(got[name])
            mats = [plain_material(m, '%s_%s' % (key, label), 'alpha') for m in got[name].data.materials]
            cut = any(find_img(m, 'alpha') for m in got[name].data.materials)
            o.data.materials.clear()
            for m in mats:
                o.data.materials.append(m)
            mode = 'column' if slot in px.COLUMN else 'limbs'
            for v in o.data.vertices:
                v.co = Vector(M(np.array(tuple(v.co)), mode))
            moved = px.push_out(o.data, ubvh, px.GAP)
            o.data.update()
            for p in o.data.polygons:
                p.use_smooth = True
            cov, nc = ('', 0) if cut else px.cover_mask(body, o)    # see-through cloth hides no skin
            px.skin(o, arm, body, slot, M.ju['hipL'][2] if mode == 'column' else None)
            if cov:
                o['c3d_cover'] = cov
            o['c3d_src'] = 'Supplied by Daniel (source / licence unknown): %s.blend, %s' % (key, name)
            fn = '%s_%s_%s' % (sex, key, label)
            export(arm, o, slot, fn, cut)
            px.say('%-6s %-40s %6d verts  pushed %5d  covers %5d' % (slot, fn, len(o.data.vertices), moved, nc))
            bpy.data.objects.remove(o, do_unlink=True)
        # ---- hair
        eye_z = float(vh.world(got[pk['eyes']])[:, 2].mean())
        is_head = lambda g: g == pk['head'] or not BODYBONE.match(g)
        H = vh.HeadMap(arm, body, rig, [got[pk['body']]],
                       rig={'head': pk['head'], 'neck': pk['neck'], 'eye': eye_z, 'is_head': is_head})
        for name, style in pk['hair'].items():
            src_o = got[name]
            o = baked(src_o)
            mats = []
            for m in src_o.data.materials:
                cap = 'cap' in m.name.lower()     # the scalp cap: vroid_hair.cover_mask reads 'HairBack' layers
                nm = plain_material(m, '%s_%s_%s' % (key, style, 'HairBack' if cap else 'Hair'), 'alpha')
                vh.grey_texture(nm.node_tree.nodes['Image Texture'].image, force=not cap)   # brown strands: grey, so the tint works
                mats.append(nm)
            o.data.materials.clear()
            for m in mats:
                o.data.materials.append(m)
            for v in o.data.vertices:
                v.co = Vector(H(np.array(tuple(v.co))))
            moved = vh.push_out(o.data, H.bvh_body, vh.GAP)
            flipped = vh.face_out(o.data, H.c)
            for p in o.data.polygons:
                p.use_smooth = True
            o.data.update()
            cov, nc = vh.cover_mask(body, o)
            vh.hair_skin(o, arm, H)
            if cov:
                o['c3d_cover'] = cov
            o['c3d_src'] = 'Supplied by Daniel (source / licence unknown): %s.blend, %s' % (key, name)
            fn = '%s_%s_%s' % (sex, key, style)
            export(arm, o, 'hair', fn, True)
            px.say('hair   %-40s %6d verts  pushed %5d  flipped %5d  covers %5d' % (fn, len(o.data.vertices), moved, flipped, nc))


# ------------------------------------------------------------------------------------------------ strand hair sheet
# nv+toufa.obj: ~84 strand-mesh hairstyles laid out on a grid (one per cell, every one made for the same head; Maya cm,
# facing +Z). Each style: cell centre = its own x middle, crown = its row's top; one shared scale onto the UBC head.
SHEET_K = float(os.environ.get('RI_K', 1.04))        # hair band width / UBC head width (the shell sits a little off the skull)
DECIMATE = .5         # triangles kept per style
ROW_CM = 30            # styles whose tops are this close share a row (= the same head height)


def sheet_styles():
    bpy.ops.wm.obj_import(filepath=SRC, use_split_groups=True)
    obs = [o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.vertices) > 500]
    info = []
    for o in obs:
        P = vh.world(o)
        if np.ptp(P[:, 0]) > 60:       # not one hairstyle (a group strung across the sheet)
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        info.append([o, P, P[:, 2].max()])
    info.sort(key=lambda t: -t[2])
    rows, out = [], []
    for t in info:                                 # rows from the top of the sheet down
        if not rows or rows[-1][0] - t[2] > ROW_CM:
            rows.append([t[2], []])
        rows[-1][1].append(t)
    for r, (top, mem) in enumerate(rows):
        top = float(np.median([t[2] for t in mem]))    # crown: a bun or a hat sticks up past it
        for t in sorted(mem, key=lambda t: t[1][:, 0].mean()):
            out.append((t[0], t[1], top))
    return out


def run_sheet():
    only = os.environ.get('RI_ONLY', '')
    for sex in px.SEXES:
        arm, body = vh.ubc(sex)
        reg = vh.strongest(body)
        Pu = vh.world(body)
        mu = np.array([g == 'Head' for g in reg])
        cu, su = vh.head_box(Pu[mu])                # band centre y, (half width, depth, crown z)
        bvh = vh.bvh_of(body)
        styles = sheet_styles()
        # source head size from the tightest styles: the band (8-14 cm under the crown) of a short cut hugs the skull
        widths = []
        for o, P, top in styles:
            b = P[(P[:, 2] < top - 8) & (P[:, 2] > top - 14)]
            if len(b) > 50:
                widths.append(np.percentile(np.abs(b[:, 0] - P[:, 0].mean()), 99))
        k = su[0] * SHEET_K / np.percentile(widths, 10)
        say_k = True
        H = type('H', (), {})()
        H.hu = np.array(tuple(arm.matrix_world @ arm.data.bones['Head'].head_local))
        H.nu = np.array(tuple(arm.matrix_world @ arm.data.bones['neck_01'].head_local))
        mat = bpy.data.materials.new('Strand_Hair')
        mat.use_nodes = True
        bs = mat.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Base Color'].default_value = (.86, .86, .86, 1)    # light grey: the studio tint gives any colour
        bs.inputs['Metallic'].default_value = 0
        for n, (o, P, top) in enumerate(styles, 1):
            fn = '%s_Strand_Hair_%02d' % (sex, n)
            if only and not re.search(only, fn):
                bpy.data.objects.remove(o, do_unlink=True)
                continue
            b = P[(P[:, 2] < top - 8) & (P[:, 2] > top - 14)]
            cx = P[:, 0].mean()
            cy = (b[:, 1].min() + b[:, 1].max()) / 2 if len(b) > 50 else P[:, 1].mean()
            me = o.data
            me.transform(o.matrix_world)
            o.matrix_world.identity()
            if DECIMATE < 1:                         # thin strands keep their look at about half the triangles
                bpy.context.view_layer.objects.active = o
                d = o.modifiers.new('dec', 'DECIMATE')
                d.ratio = DECIMATE
                bpy.ops.object.modifier_apply(modifier=d.name)
                P = vh.world(o)
            Q = (P - np.array([cx, cy, top])) * k + np.array([0, cu[1], su[2] + float(os.environ.get('RI_DZ', .006))])
            me.vertices.foreach_set('co', Q.ravel())
            moved = vh.push_out(me, bvh, vh.GAP)
            me.materials.clear()
            me.materials.append(mat)
            for p in me.polygons:
                p.use_smooth = True
            me.update()
            vh.hair_skin(o, arm, H)
            o['c3d_src'] = 'Supplied by Daniel (source / licence unknown): nv+toufa.obj, group %s' % o.name
            export(arm, o, 'hair', fn, False, uv=False)   # no texture: no UVs
            if say_k:
                px.say('  scale', round(k, 5))
                say_k = False
            px.say('hair   %-40s %6d verts  pushed %5d' % (fn, len(me.vertices), moved))
            bpy.data.objects.remove(o, do_unlink=True)


if __name__ == '__main__':
    run_sheet() if SRC.lower().endswith('.obj') else run()

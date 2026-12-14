"""Proxy wardrobe -> Character Studio 3D parts (Daniel 2026-12-14, QoL #8 "as many free outfits / hair as possible").
Source: "Proxy" by overscore_media, OpenGameArt, CC0 1.0 (https://opengameart.org/content/proxy):
315 modern clothes / hair / accessories made for its own base body (unrigged, untextured, half models + Mirror).
This script fits every kept item onto the Quaternius UBC female AND male bodies (CC0), so they wear like the UBC parts:

  1. map:  Proxy body -> UBC body. Torso / head / skirts by height slices (each slice's width and depth scaled to the
           UBC body's), arms and legs by bone segments (A-pose arms rotate up into the UBC T-pose), blended at the joints.
  2. fit:  every vertex pushed out of the UBC body (closest point + its normal, GAP m), smoothed, pushed again.
  3. skin: weights copied from the UBC body under it (nearest face), so a part moves exactly as the skin it covers;
           hair / hats / face items ride the Head bone only. The rig itself is never touched.
  4. cover: the body vertices hidden under the part (ray along the body normal hits it within COVER m) are stored on
         the part as extras "c3d_cover" (base64 bit mask, UBC body vertex order); Character Studio leaves those body
           triangles out while the part is worn, so skin cannot poke through.

Writes characters/bases/proxy_parts/<slot>/<Female|Male>_<Item>.glb.
Run (pip bpy): python -I v3/tools/blender/proxy_import.py <proxy_1.5.blend> <characters folder> [item name filter]"""
import bpy, bmesh, math, os, re, sys, base64
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

SRC = os.path.abspath(sys.argv[1])
CH = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else 'characters')
ONLY = sys.argv[3] if len(sys.argv) > 3 else ''
UBC = os.path.join(CH, 'bases', 'quaternius_ubc')
OUT = os.path.join(CH, 'bases', 'proxy_parts')
GAP, COVER, DEEP = .006, .035, .03
SEXES = ('Female', 'Male')

# Proxy collection -> studio slot. Collections not listed are skipped.
SLOTS = {'Hair': 'hair', 'Hats and Caps': 'head', 'Helmets': 'head', 'Head Items': 'head',
         'Glasses': 'face', 'Prescription Glasses': 'face', 'Sunglasses': 'face', 'Safety Glasses': 'face',
         'Masquerade Masks': 'face', 'Face Items': 'face', 'PPE and Face Masks': 'face',
         'Necklaces': 'neck', 'Scarves': 'neck', 'Ties': 'neck', 'Neck Items': 'neck',
         'Tops': 'torso', 'Crop Tops': 'torso', 'Dresses': 'torso', 'Full-Body Outfits': 'torso',
         'Top Accessories': 'outer', 'Skirts': 'skirt', 'Pants and Shorts': 'legs',
         'Hand Items': 'hands', 'One-Handed': 'hands', 'Socks': 'socks',
         'Footwear': 'feet', 'High Heeled Shoes': 'feet', 'Skates': 'feet', 'Footwear Accessories': 'socks'}
# kept out: novelty / workwear / medical / underwear items that make no fighter (Daniel: anime, standout characters)
SKIP = {'Lampshade', 'Laughing Emoji Head', 'Disco Ball Head', 'Pumpkin Head', 'Oven Mitts', 'Cleaning Gloves',
        'Gardening Gloves', 'Medical Gloves', 'Santa Beard', 'Santa Hat', 'Chef Hat', 'Hairnet', 'Partial Hairnet',
        'Surgical Cap', 'Scrub Cap', 'Scrubs Top', 'Surgical Mask', 'Surgical Loupes', 'Cotton Face Mask',
        'Disposable Face Mask', 'Polyester Face Mask', 'Pleated Face Mask', 'N95 Respirator', 'Duckbill N95 Mask',
        'Dust Mask', 'FFP2 Mask', 'FFP3 Mask', 'KF94 Mask', 'Mouth Shield', 'Face Shield', 'Cleanroom Suit',
        'Ankle Monitor', 'LED Therapy Mask', 'Hard Hat', 'Soda Jerk Hat', 'Flight Attendant Hat', 'Green Visor',
        'Umbrella Hat', 'Propeller Hat', 'Mushroom Cap', 'Banya Cap', 'Bucket Hat with Face Shield',
        'Trapper Hat with Face Mask', 'UV Protection Cap', 'UV Protection Hat', 'High-Vis Jacket', 'Football Helmet',
        'Bicycle Helmet', 'Snorkel', 'Snorkel Mask', 'Scuba Goggles', 'Swim Cap', 'Powdered Wig', 'Drawing Tablet Glove (Right Hand)', 'Drawing Tablet Glove (Left Hand)',
        'Duck Bill', 'Apron', 'Welding Mask', 'Safety Glasses', 'Yellow Safety Glasses', 'Safety Earmuffs', 'Lampshade',
        'Bowler Hat', 'Pork Pie Hat', 'Sombrero', 'Fez', 'Pillbox Hat', 'Cloche Hat', 'Toque', 'Hard Hat', 'Nose Warmer',
        'Wool Neck Gaiter', 'Elbow Gloves', 'Transparent Gloves', 'Pink Gloves', 'Mittens', 'Boxing Gloves', 'Slippers',
        'Rubber Boots', 'Work Pants', 'Ballet Shoes', 'Wedge Sandals', 'Dress Flats', 'Smartwatch (Left Hand)',
        'Smartwatch (Right Hand)', 'Cap with Neck Protector', 'Bucket Hat', 'Sun Hat', 'Straw Hat with Built-In Sunglasses',
        'Jester Hat', 'Ushanka', 'Pirate Hat', 'Riding Helmet', 'Army Helmet', 'Wedding Veil', 'Bridesmaid Dress',
        'Spaghetti Strap Chemise', 'Dickey Collar', 'Cool Shades', 'Wrap-Around Safety Glasses', 'Engineering Goggles'}
HEAD_ONLY = {'hair', 'head', 'face'}         # rigid on the Head bone
COLUMN = {'skirt'}                           # mapped by height slices all the way down (no splitting at the legs)
COLUMN_COLL = {'Dresses'}


def say(*a):
    print(*a, flush=True)


def ubc(sex):
    """fresh scene with the UBC body: armature, body mesh (evaluated, world space)"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(UBC, 'Superhero_%s.glb' % sex))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name.lower().startswith('superhero'))
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o is not body:
            bpy.data.objects.remove(o, do_unlink=True)
    return arm, body


def append(names):
    with bpy.data.libraries.load(SRC, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n in names]
    out = {}
    for o in dst.objects:
        if o is not None:
            bpy.context.scene.collection.objects.link(o)
            out[o.name] = o
    return out


def items():
    """[(name, collection, slot)] from the blend (read without loading the objects)"""
    import json, subprocess
    out = []
    with bpy.data.libraries.load(SRC, link=False) as (src, dst):
        dst.collections = list(src.collections)
    for c in dst.collections:
        if c is None or c.name not in SLOTS:
            continue
        for o in c.objects:
            if o.type == 'MESH' and o.name.strip() not in SKIP:
                out.append((o.name, c.name, SLOTS[c.name]))
    for c in dst.collections:
        if c is not None:
            bpy.data.collections.remove(c)
    for o in list(bpy.data.objects):
        if o.users == 0:
            bpy.data.objects.remove(o)
    return sorted(set(out))


# ------------------------------------------------------------------------------------------------ body measurements
def world_verts(o, key=None):
    """world positions; key = a shape key fully on (the Proxy base's "High Heels" pose for heeled shoes)"""
    if key and o.data.shape_keys and key in o.data.shape_keys.key_blocks:
        kb = o.data.shape_keys.key_blocks[key]
        return np.array([tuple(o.matrix_world @ v.co) for v in kb.data])
    return np.array([tuple(o.matrix_world @ v.co) for v in o.data.vertices])


def proxy_regions(base):
    """per vertex region name (strongest vertex group) of the Proxy base"""
    names = {g.index: g.name for g in base.vertex_groups}
    return [max(((g.weight, names[g.group]) for g in v.groups), default=(0, ''))[1] for v in base.data.vertices]


def ubc_regions(body, arm):
    """per vertex strongest bone of the UBC body, as a Proxy-like region name"""
    gname = {g.index: g.name for g in body.vertex_groups}
    R = {'pelvis': 'Groin', 'spine_01': 'Lower Belly', 'spine_02': 'Upper Belly', 'spine_03': 'Chest', 'neck_01': 'Neck',
         'Head': 'Head', 'clavicle': 'Shoulders', 'upperarm': 'Upper Arm', 'lowerarm': 'Lower Arm', 'hand': 'Hand',
         'thigh': 'Upper Leg', 'calf': 'Lower Leg', 'foot': 'Foot', 'ball': 'Foot'}
    out = []
    for v in body.data.vertices:
        w, g = max(((g.weight, gname[g.group]) for g in v.groups), default=(0, ''))
        b = re.sub(r'_(l|r)$', '', g)
        out.append(R.get(b, 'Hand' if re.match(r'(index|middle|ring|pinky|thumb)', b) else 'Chest'))
    return out


def ring(P, reg, a, b, side):
    """centre of the boundary between two regions on one side (x > 0 = 1, < 0 = -1, 0 = both)"""
    pts = []
    for i, r in enumerate(reg):
        if r != a:
            continue
        if side and P[i, 0] * side < .02:
            continue
        pts.append(i)
    return pts


def joints_proxy(base, key=None):
    """joint centres of the Proxy base from its region boundaries (edges whose ends are in different groups)"""
    P, reg = world_verts(base, key), proxy_regions(base)
    acc = {}
    for e in base.data.edges:
        a, b = e.vertices
        ga, gb = reg[a], reg[b]
        if ga == gb:
            continue
        m = (P[a] + P[b]) / 2
        sd = 1 if m[0] > .02 else -1 if m[0] < -.02 else 0
        acc.setdefault((frozenset((ga, gb)), sd), []).append(m)
    def J(a, b, sd):
        pts = acc.get((frozenset((a, b)), sd), [])
        if sd == 0:
            pts = pts + acc.get((frozenset((a, b)), 1), []) + acc.get((frozenset((a, b)), -1), [])
        c = np.mean(pts, axis=0)
        if sd == 0:
            c[0] = 0
        return c
    j = {}
    for s, sd in (('L', 1), ('R', -1)):
        j['shoulder' + s] = J('Shoulders', 'Upper Arm', sd)
        j['elbow' + s] = (J('Elbow', 'Upper Arm', sd) + J('Elbow', 'Lower Arm', sd)) / 2
        j['wrist' + s] = J('Hand', 'Lower Arm', sd)
        j['hip' + s] = J('Groin', 'Upper Leg', sd)
        j['knee' + s] = (J('Knee', 'Upper Leg', sd) + J('Knee', 'Lower Leg', sd)) / 2
        j['ankle' + s] = J('Foot', 'Lower Leg', sd)
        hand = P[[i for i, r in enumerate(reg) if r == 'Hand' and P[i, 0] * sd > 0]]
        d = j['wrist' + s] - j['elbow' + s]
        j['hand' + s] = hand[np.argmax(hand @ (d / np.linalg.norm(d)))]
        foot = P[[i for i, r in enumerate(reg) if r == 'Foot' and P[i, 0] * sd > 0]]
        j['toe' + s] = foot[np.argmin(foot[:, 1])]
        j['toe' + s] = np.array([j['ankle' + s][0], j['toe' + s][1], foot[:, 2].min()])
    # the knee / elbow groups are patches on one side of the joint: centre each joint in its limb's cross-section
    for s, sd in (('L', 1), ('R', -1)):
        for a, b, c, names in (('hip', 'knee', 'ankle', {'Upper Leg', 'Knee', 'Lower Leg'}), ('knee', 'ankle', 'toe', {'Lower Leg', 'Foot'}),
                               ('shoulder', 'elbow', 'wrist', {'Upper Arm', 'Elbow', 'Lower Arm'}), ('elbow', 'wrist', 'hand', {'Lower Arm', 'Hand'})):
            Q = P[[i for i, r in enumerate(reg) if r in names and P[i, 0] * sd > 0]]
            for _ in range(3):
                ax = j[c + s] - j[a + s]
                ax /= np.linalg.norm(ax)
                d = (Q - j[b + s]) @ ax
                band = Q[np.abs(d) < .03 * P[:, 2].max()]
                if len(band) >= 4:
                    j[b + s] = band.mean(axis=0)
    j['neck'] = J('Neck', 'Shoulders', 0)
    j['head'] = J('Head', 'Neck', 0)
    j['top'] = np.array([0, 0, P[:, 2].max()])
    return j, P, reg


def joints_ubc(arm, P):
    H = lambda n: np.array(tuple(arm.matrix_world @ arm.data.bones[n].head_local))
    T = lambda n: np.array(tuple(arm.matrix_world @ arm.data.bones[n].tail_local))
    j = {}
    for s, b in (('L', 'l'), ('R', 'r')):
        j['shoulder' + s] = H('upperarm_' + b)
        j['elbow' + s] = H('lowerarm_' + b)
        j['wrist' + s] = H('hand_' + b)
        j['hand' + s] = T('middle_04_leaf_' + b)
        j['hip' + s] = H('thigh_' + b)
        j['knee' + s] = H('calf_' + b)
        j['ankle' + s] = H('foot_' + b)
        j['toe' + s] = T('ball_leaf_' + b) * np.array([1, 1, 0])
    j['neck'] = H('neck_01')
    j['head'] = H('Head')
    j['top'] = np.array([0, 0, P[:, 2].max()])
    return j


TORSO = {'Groin', 'Lower Belly', 'Upper Belly', 'Chest', 'Shoulders', 'Neck', 'Head', 'Lips', 'Nose', 'Eyebrows', 'Eye', 'Ear'}
LEGS = {'Upper Leg', 'Knee', 'Lower Leg', 'Foot', 'Groin'}


def profile(P, reg, keep, zs, dz):
    """half width (x), front / back (y) of the body parts in `keep` round each height in zs"""
    out = []
    m = np.array([r in keep for r in reg])
    Q = P[m]
    for z in zs:
        s = Q[np.abs(Q[:, 2] - z) < dz]
        if len(s) < 8:
            out.append(None)
            continue
        out.append((np.abs(s[:, 0]).max(), s[:, 1].min(), s[:, 1].max()))
    # fill gaps from neighbours
    for i in range(len(out)):
        if out[i] is None:
            k = min((abs(k - i), k) for k in range(len(out)) if out[k] is not None)[1]
            out[i] = out[k]
    return np.array(out)


class Column:
    """height-slice map: z by landmark pairs, x / y scaled by each slice's measured width / depth"""
    def __init__(self, jp, ju, Pp, regp, Pu, regu, legs):
        zp = [0, jp['ankleL'][2], jp['kneeL'][2], jp['hipL'][2], jp['shoulderL'][2], jp['neck'][2], jp['head'][2], jp['top'][2]]
        zu = [0, ju['ankleL'][2], ju['kneeL'][2], ju['hipL'][2], ju['shoulderL'][2], ju['neck'][2], ju['head'][2], ju['top'][2]]
        self.zp, self.zu = np.array(zp), np.array(zu)
        top = zp[-1]
        self.zs = np.linspace(0, top, 60)
        keep = (TORSO | LEGS) if legs else TORSO
        a = profile(Pp, regp, keep, self.zs, top / 60)
        b = profile(Pu, regu, keep, np.interp(self.zs, self.zp, self.zu), self.zu[-1] / 60)
        self.sx = b[:, 0] / a[:, 0]
        self.cp, self.cu = (a[:, 1] + a[:, 2]) / 2, (b[:, 1] + b[:, 2]) / 2
        self.sy = (b[:, 2] - b[:, 1]) / (a[:, 2] - a[:, 1])
        h = self.zu[-1] / self.zp[-1]   # thin slices (crotch, neck) can't give wild ratios
        self.sx, self.sy = np.clip(self.sx, .6 * h, 1.6 * h), np.clip(self.sy, .6 * h, 1.6 * h)
        k = np.ones(5) / 5
        for n in ('sx', 'sy', 'cp', 'cu'):
            v = getattr(self, n)
            setattr(self, n, np.convolve(np.pad(v, 2, mode='edge'), k, mode='valid'))

    def __call__(self, p):
        z = np.clip(p[2], 0, self.zs[-1])
        g = lambda v: np.interp(z, self.zs, v)
        zz = np.interp(p[2], self.zp, self.zu) if p[2] <= self.zp[-1] else self.zu[-1] + (p[2] - self.zp[-1]) * (self.zu[-1] - self.zu[-2]) / (self.zp[-1] - self.zp[-2])
        return np.array([p[0] * g(self.sx), g(self.cu) + (p[1] - g(self.cp)) * g(self.sy), zz])


def frame(a, b):
    ax = (b - a) / np.linalg.norm(b - a)
    f = np.array([0, -1., 0]) - ax * ax[1] * -1
    if np.linalg.norm(f) < 1e-3:
        f = np.array([0, 0, 1.]) - ax * ax[2]
    f /= np.linalg.norm(f)
    return ax, f, np.cross(ax, f), np.linalg.norm(b - a)


class Seg:
    """one limb segment, Proxy joints a -> b onto UBC joints A -> B (rotated frame, length + thickness scaled)"""
    def __init__(self, a, b, A, B, rp, ru):
        self.a, self.A = a, A
        self.fp, self.fu = frame(a, b), frame(A, B)
        self.k = self.fu[3] / self.fp[3]
        self.r = ru / rp if rp > 1e-6 else self.k

    def t(self, p):
        return (p - self.a) @ self.fp[0]

    def __call__(self, p):
        d = p - self.a
        ax, f, s, L = self.fp
        AX, F, S, _ = self.fu
        return self.A + AX * (d @ ax) * self.k + (F * (d @ f) + S * (d @ s)) * self.r


def radius(P, reg, names, a, b):
    m = np.array([r in names for r in reg]) & (P[:, 0] * np.sign(a[0]) > 0)   # this side only
    Q = P[m]
    ax = (b - a) / np.linalg.norm(b - a)
    d = Q - a
    t = d @ ax
    Q = Q[(t > 0) & (t < np.linalg.norm(b - a))]
    d = Q - a
    perp = d - np.outer(d @ ax, ax)
    return float(np.median(np.linalg.norm(perp, axis=1))) if len(Q) else 0


def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


class Mapper:
    def __init__(self, base, arm, body, key=None, src=None):
        """src = another source body's (joints, points, regions) (rigged_import.py); default = the Proxy base"""
        self.jp, self.Pp, self.regp = src or joints_proxy(base, key)
        self.Pu = world_verts(body)
        self.regu = ubc_regions(body, arm)
        self.ju = joints_ubc(arm, self.Pu)
        jp, ju, Pp, Pu, rp, ru = self.jp, self.ju, self.Pp, self.Pu, self.regp, self.regu
        self.col = Column(jp, ju, Pp, rp, Pu, ru, False)
        self.colLegs = Column(jp, ju, Pp, rp, Pu, ru, True)
        self.seg = {}
        for s in 'LR':
            for nm, a, b, reg in (('up', 'shoulder', 'elbow', {'Upper Arm', 'Elbow'}), ('fore', 'elbow', 'wrist', {'Lower Arm', 'Elbow'}),
                                  ('hand', 'wrist', 'hand', {'Hand'}), ('thigh', 'hip', 'knee', {'Upper Leg', 'Knee'}),
                                  ('calf', 'knee', 'ankle', {'Lower Leg', 'Knee'}), ('foot', 'ankle', 'toe', {'Foot'})):
                self.seg[nm + s] = Seg(jp[a + s], jp[b + s], ju[a + s], ju[b + s],
                                       radius(Pp, rp, reg, jp[a + s], jp[b + s]), radius(Pu, ru, reg, ju[a + s], ju[b + s]))
        self.h = (ju['top'][2]) / (jp['top'][2])   # overall size ratio
        kd = KDTree(len(Pp))
        for i, p in enumerate(Pp):
            kd.insert(p, i)
        kd.balance()
        self.kd = kd

    def chain(self, p, names, widths):
        """weights along column -> seg1 -> seg2 -> seg3 (each by how far p is past that segment's start)"""
        w, carry = [], 1.
        for n, wd in zip(names, widths):
            s = ss(-wd, wd, self.seg[n].t(p))
            w.append(carry * (1 - s))
            carry *= s
        w.append(carry)
        return w

    def __call__(self, p, mode):
        if mode == 'column':
            return self.colLegs(p)
        _, i, _ = self.kd.find(p)
        r = self.regp[i]
        side = 'L' if p[0] > 0 else 'R'
        H = self.jp['top'][2]
        if r in ('Shoulders', 'Upper Arm', 'Elbow', 'Lower Arm', 'Hand'):
            names = ['up' + side, 'fore' + side, 'hand' + side]
            w = self.chain(p, names, [.06 * H, .025 * H, .02 * H])
            maps = [self.col] + [self.seg[n] for n in names]
        elif r in ('Upper Leg', 'Knee', 'Lower Leg', 'Foot') or (r == 'Groin' and abs(p[0]) > .03 * H):
            names = ['thigh' + side, 'calf' + side, 'foot' + side]
            w = self.chain(p, names, [.03 * H, .025 * H, .02 * H])
            maps = [self.col] + [self.seg[n] for n in names]
        else:
            return self.col(p)
        out = np.zeros(3)
        for wi, m in zip(w, maps):
            if wi > 1e-4:
                out += wi * m(p)
        return out


# ------------------------------------------------------------------------------------------------ per item
def bake_item(o, slot):
    """the item as one plain mesh (Mirror etc. applied; Solidify kept aside), world space. Returns (obj, solidify)"""
    sol = None
    for m in o.modifiers:
        if m.type == 'SOLIDIFY':
            sol = (m.thickness, m.offset)
            m.show_viewport = False
    if not any(m.type == 'SUBSURF' for m in o.modifiers) and len(o.data.polygons) < 1500:
        s = o.modifiers.new('sub', 'SUBSURF')
        s.levels = 1
        s.subdivision_type = 'CATMULL_CLARK'
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    me.transform(o.matrix_world)
    out = bpy.data.objects.new(o.name.strip(), me)
    bpy.context.scene.collection.objects.link(out)
    return out, sol


def used_material(me, slot):
    """drop the colour-variant material slots nobody uses (hair carries 20 dyes). Colours: the pack's are linear and
    the game draws linear, so they go to sRGB-like values (else navy / black ones read as pure black and the studio's
    tint, a multiply, can't lift them). Hair goes light grey: the tint then gives it any colour."""
    used = sorted({p.material_index for p in me.polygons})
    mats = [me.materials[i] for i in used]
    remap = {u: k for k, u in enumerate(used)}
    for p in me.polygons:
        p.material_index = remap[p.material_index]
    me.materials.clear()
    for k, m in enumerate(mats):
        m = m.copy()
        b = m.node_tree.nodes.get('Principled BSDF') if m.use_nodes else None
        if b:
            c = b.inputs['Base Color'].default_value
            rgb = (.86, .86, .86) if slot == 'hair' and k == 0 else tuple(max(0, x) ** (1 / 2.2) for x in c[:3])
            b.inputs['Base Color'].default_value = (*rgb, 1)
            b.inputs['Metallic'].default_value = 0
        me.materials.append(m)


def push_out(me, bvh, gap, iters=3):
    """every vertex outside the body by gap; moved ones smoothed a little, then pushed again"""
    vs = me.vertices
    nb = [[] for _ in vs]
    for e in me.edges:
        a, b = e.vertices
        nb[a].append(b)
        nb[b].append(a)
    moved = set()
    for it in range(iters):
        for v in vs:
            q, n, _, d = bvh.find_nearest(v.co)
            if q is None:
                continue
            off = (v.co - q).dot(n)
            if off < gap:
                v.co = q + n * gap + (v.co - q - n * off) * 0   # straight out along the body normal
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


def skin(o, arm, body, slot, hang=None):
    """hang = hip height: below it (skirts, dresses) the cloth rides the pelvis, so a raised knee does not tear the hem
    up with it (Character Studio's swing bones move the hem instead)"""
    o.parent = arm
    if slot == 'skirt':
        vg = o.vertex_groups.new(name='pelvis')
        vg.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    elif slot in HEAD_ONLY:
        vg = o.vertex_groups.new(name='Head')
        vg.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    else:
        for g in body.vertex_groups:
            o.vertex_groups.new(name=g.name)
        bpy.context.view_layer.objects.active = o
        dt = o.modifiers.new('dt', 'DATA_TRANSFER')
        dt.object = body
        dt.use_vert_data = True
        dt.data_types_verts = {'VGROUP_WEIGHTS'}
        dt.vert_mapping = 'POLYINTERP_NEAREST'
        dt.layers_vgroup_select_src = 'ALL'
        dt.layers_vgroup_select_dst = 'NAME'
        bpy.ops.object.modifier_apply(modifier=dt.name)
        # 4 strongest bones per vertex, normalised (what glTF / three keep)
        for v in o.data.vertices:
            gs = sorted(((g.weight, g.group) for g in v.groups if g.weight > 0), reverse=True)
            keep, t = gs[:4], sum(w for w, _ in gs[:4]) or 1
            for w, gi in gs[4:]:
                o.vertex_groups[gi].remove([v.index])
            for w, gi in keep:
                o.vertex_groups[gi].add([v.index], w / t, 'REPLACE')
        if hang is not None:
            pel = o.vertex_groups.get('pelvis') or o.vertex_groups.new(name='pelvis')
            for v in o.data.vertices:
                f = float(ss(hang + .02, hang - .08, v.co.z))
                if f <= 0:
                    continue
                for g in v.groups:
                    if g.group != pel.index:
                        o.vertex_groups[g.group].add([v.index], g.weight * (1 - f), 'REPLACE')
                cur = next((g.weight for g in v.groups if g.group == pel.index), 0)
                pel.add([v.index], cur * (1 - f) + f, 'REPLACE')
        used = {g.group for v in o.data.vertices for g in v.groups if g.weight > 0}
        for g in [g for g in o.vertex_groups if g.index not in used]:
            o.vertex_groups.remove(g)
    m = o.modifiers.new('Armature', 'ARMATURE')
    m.object = arm


def cover_mask(body, part):
    """base64 bit mask (body vertex order): body vertices with the part right over them"""
    bm = bmesh.new()
    bm.from_mesh(part.data)
    bvh = BVHTree.FromBMesh(bm)
    bm.free()
    bits = bytearray((len(body.data.vertices) + 7) // 8)
    n = 0
    for v in body.data.vertices:
        p, nr = body.matrix_world @ v.co, (body.matrix_world.to_3x3() @ v.normal).normalized()
        hit = bvh.ray_cast(p - nr * DEEP, nr, COVER + DEEP)   # from a little inside: cloth that dips under the skin counts too
        if hit[0] is not None:
            bits[v.index >> 3] |= 1 << (v.index & 7)
            n += 1
    return base64.b64encode(bytes(bits)).decode(), n


def file_name(sex, name):
    return sex + '_' + re.sub(r'[^A-Za-z0-9]+', '_', name.strip()).strip('_')


def run():
    todo = [t for t in items() if not ONLY or re.search(ONLY, t[0], re.I)]
    if os.environ.get('PX_BASE'):   # debug: the Proxy body itself, mapped (how well the map lines it up with the UBC body)
        todo.append(('Base Model', 'debug', 'torso'))
    say(len(todo), 'items')
    for sex in SEXES:
        arm, body = ubc(sex)
        got = append({'Base Model'} | {t[0] for t in todo})
        orig = got['Base Model']
        M = Mapper(orig, arm, body)
        Mh = Mapper(orig, arm, body, 'High Heels')   # heeled shoes were made for the base's tip-toe pose
        if os.environ.get('PX_BASE'):
            got['Base Model'] = orig.copy()
            got['Base Model'].data = orig.data.copy()
            bpy.context.scene.collection.objects.link(got['Base Model'])
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bm.transform(body.matrix_world)
        bvh = BVHTree.FromBMesh(bm)
        bm.free()
        bpy.data.objects.remove(orig, do_unlink=True)
        for name, coll, slot in todo:
            src = got.get(name)
            if src is None:
                say('missing', name)
                continue
            o, sol = bake_item(src, slot)
            bpy.data.objects.remove(src, do_unlink=True)
            used_material(o.data, slot)
            mode = 'column' if slot in COLUMN or coll in COLUMN_COLL else 'limbs'
            for v in o.data.vertices:
                v.co = Vector((Mh if coll == 'High Heeled Shoes' else M)(np.array(tuple(v.co)), mode))
            moved = push_out(o.data, bvh, GAP) if coll != 'debug' else 0
            if sol:
                s = o.modifiers.new('sol', 'SOLIDIFY')
                s.thickness = abs(sol[0]) * M.h
                s.offset = 1
                bpy.context.view_layer.objects.active = o
                bpy.ops.object.modifier_apply(modifier=s.name)
            o.data.update()
            for p in o.data.polygons:
                p.use_smooth = True
            cov, nc = cover_mask(body, o)
            skin(o, arm, body, slot, M.ju['hipL'][2] if mode == 'column' else None)
            o['c3d_cover'] = cov
            o['c3d_src'] = 'Proxy by overscore_media (OpenGameArt, CC0 1.0): ' + name.strip()
            fn = file_name(sex, name)
            o.name = o.data.name = fn
            d = os.path.join(OUT, slot)
            os.makedirs(d, exist_ok=True)
            bpy.ops.object.select_all(action='DESELECT')
            arm.select_set(True)
            o.select_set(True)
            bpy.ops.export_scene.gltf(filepath=os.path.join(d, fn + '.glb'), export_format='GLB', use_selection=True,
                                      export_animations=False, export_skins=True, export_morph=False, export_yup=True,
                                      export_extras=True)
            say('%s %-40s %5d verts  pushed %4d  covers %4d' % (slot, fn, len(o.data.vertices), moved, nc))
            bpy.data.objects.remove(o, do_unlink=True)


if __name__ == '__main__':
    run()

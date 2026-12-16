"""More base bodies for Character Studio 3D (Daniel 2026-12-15: "multiple variations of base templates for both male
and female ... use and rig the models I've shared, find more and rig them appropriately").

Every base keeps its ORIGINAL rig (Daniel 2026-12-16): all its bones under their own names, its own weights and rest
pose; the humanoid bones are listed in the scene extras pb_bone_map {original: RIG_SPEC name} and take their RIG_SPEC
names at load (retarget.js rtUseMap). --template = the old way: RIG_SPEC names in the file, every extra bone merged
into the one it hangs from (one plain humanoid chain). retarget.js lines that rest up with the clips' (T- vs A-pose) and carries each bone's world
rotation over, so every game clip plays on it; the rigs / clips of the existing bodies are not touched.

Three kinds of source:
  vrm     VRoid avatars (VRM 0.x): J_Bip_* humanoid bones renamed; the hair / skirt / bust spring bones and face
          adjust bones are merged into the bone they hang from (their weights added to it). Turned to face +Z.
  rigify  a Rigify DEF- rig (Freya.blend): DEF bones renamed, split segments (.001), palms, breasts, glutes, face
          bones merged into their parents.
  mesh    an unrigged closed body (the mannequins): reduced, a skeleton placed from the body's own cross sections
          (arms / legs / neck found slice by slice), weights by Blender's bone heat.
Textures are cut to TEX px. Writes characters/bases/<folder>/<Name>.glb.
  blend   any other rigged .blend (Rigify metarig names, or hips / spine.01 / arm_upper.L style): same as rigify.
  mhx     a Diffeomorphic DAZ import with an MHX rig (Lucia): its deform bones (face bones included) as one plain
          hierarchy, a separate hair rig joined on, active fit shape keys kept, adult-anatomy bones / faces and see-through
          eye shells removed. Extra argument: the folder holding the textures.
Run (pip bpy): python -I v3/tools/blender/base_import.py <kind> <source file> <out.glb> [mesh: target triangles |
vrm: another VRoid avatar to take hair from when this one is bald] [--template]"""
import bpy, bmesh, math, os, re, sys, json, struct, shutil
import numpy as np
from mathutils import Vector, Matrix

TEMPLATE = '--template' in sys.argv          # old way: extra bones merged into their parents, humanoid bones renamed
sys.argv = [a for a in sys.argv if a != '--template']
KIND, SRC, OUT = sys.argv[1], os.path.abspath(sys.argv[2]), os.path.abspath(sys.argv[3])
BONE_MAP = {}                                # original rig: {original bone name: RIG_SPEC name}, written to the scene extras
TEX = 1024
SIDES = (('L', 'Left'), ('R', 'Right'))


def say(*a):
    print(*a, flush=True)


# ------------------------------------------------------------------------------------------------ bone names
def vrm_name(n):
    m = re.match(r'J_Bip_C_(\w+)$', n)
    if m:
        return {'Hips': 'Hips', 'Spine': 'Spine', 'Chest': 'Spine1', 'UpperChest': 'Spine2', 'Neck': 'Neck',
                'Head': 'Head'}.get(m.group(1))
    m = re.match(r'J_Bip_([LR])_(\w+?)(\d?)$', n)
    if not m:
        return None
    side = dict(SIDES)[m.group(1)]
    part, k = m.group(2), m.group(3)
    limb = {'Shoulder': 'Shoulder', 'UpperArm': 'Arm', 'LowerArm': 'ForeArm', 'Hand': 'Hand', 'UpperLeg': 'UpLeg',
            'LowerLeg': 'Leg', 'Foot': 'Foot', 'ToeBase': 'ToeBase'}
    if part in limb and not k:
        return side + limb[part]
    fing = {'Thumb': 'Thumb', 'Index': 'Index', 'Middle': 'Middle', 'Ring': 'Ring', 'Little': 'Pinky'}
    if part in fing and k:
        return '%sHand%s%s' % (side, fing[part], k)
    return None


def rigify_name(n):
    spine = {'DEF-spine': 'Hips', 'DEF-spine.001': 'Spine', 'DEF-spine.002': 'Spine1', 'DEF-spine.003': 'Spine2',
             'DEF-spine.004': 'Neck', 'DEF-spine.006': 'Head'}
    if n in spine:
        return spine[n]
    m = re.match(r'DEF-(\w+?)(?:\.(\d\d))?\.([LR])$', n)
    if not m:
        return None
    side = dict(SIDES)[m.group(3)]
    part, k = m.group(1), m.group(2)
    limb = {'shoulder': 'Shoulder', 'upper_arm': 'Arm', 'forearm': 'ForeArm', 'hand': 'Hand', 'thigh': 'UpLeg',
            'shin': 'Leg', 'foot': 'Foot', 'toe': 'ToeBase'}
    if part in limb and not k:
        return side + limb[part]
    fing = {'thumb': 'Thumb', 'f_index': 'Index', 'f_middle': 'Middle', 'f_ring': 'Ring', 'f_pinky': 'Pinky'}
    if part in fing and k:
        return '%sHand%s%d' % (side, fing[part], int(k))
    return None


def graft_hair(arm, path):
    """Hair001 of another VRoid avatar (VRoid's own heads all share one design): moved by the difference of the two
    head bones, every vertex on the Head bone"""
    before = set(bpy.data.objects)
    tmp = os.path.join(bpy.app.tempdir or '/tmp', 'hair_src.glb')
    shutil.copy(path, tmp)
    bpy.ops.import_scene.gltf(filepath=tmp)
    new = [o for o in bpy.data.objects if o not in before]
    arm2 = next(o for o in new if o.type == 'ARMATURE')
    arm2.rotation_mode = 'XYZ'
    arm2.rotation_euler[2] += math.pi
    bpy.context.view_layer.update()
    hair = next(o for o in new if o.type == 'MESH' and o.name.startswith('Hair'))
    me = bpy.data.meshes.new_from_object(hair)
    me.transform(hair.matrix_world)
    h1 = arm.matrix_world @ arm.data.bones['J_Bip_C_Head'].head_local
    h2 = arm2.matrix_world @ arm2.data.bones['J_Bip_C_Head'].head_local
    me.transform(Matrix.Translation(h1 - h2))
    me.transform(arm.matrix_world.inverted())
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    out = bpy.data.objects.new('Hair001', me)
    bpy.context.scene.collection.objects.link(out)
    out.parent = arm
    out.vertex_groups.clear()                         # the other avatar's spring bones mean nothing here
    out.vertex_groups.new(name='J_Bip_C_Head').add(list(range(len(me.vertices))), 1.0, 'REPLACE')
    out.modifiers.new('Armature', 'ARMATURE').object = arm
    return out


def blend_name(n):
    """a rigged .blend: Rigify DEF- or metarig names, or the plain hips / spine.01 / arm_upper.L style"""
    if n.startswith('DEF-'):
        return rigify_name(n)
    trunk = {'hips': 'Hips', 'spine': 'Spine', 'spine.01': 'Spine', 'chest': 'Spine2', 'spine.02': 'Spine2',
             'neck': 'Neck', 'head': 'Head'}
    if n in trunk:
        return trunk[n]
    m = re.match(r'(\w+?)(?:\.(\d\d))?\.([LR])$', n)
    if not m:
        return None
    side = dict(SIDES)[m.group(3)]
    part, k = m.group(1), m.group(2)
    limb = {'shoulder': 'Shoulder', 'upper_arm': 'Arm', 'arm_upper': 'Arm', 'forearm': 'ForeArm', 'arm_lower': 'ForeArm',
            'hand': 'Hand', 'thigh': 'UpLeg', 'legs_upper': 'UpLeg', 'shin': 'Leg', 'legs_lower': 'Leg', 'foot': 'Foot',
            'toe': 'ToeBase'}
    if part in limb and not k:
        return side + limb[part]
    fing = {'thumb': 'Thumb', 'f_index': 'Index', 'f_middle': 'Middle', 'f_ring': 'Ring', 'f_pinky': 'Pinky'}
    if part in fing and k:
        return '%sHand%s%d' % (side, fing[part], int(k))
    return None


def original_skeleton(arm, name_of):
    """the rig as it shipped (Daniel 2026-12-16: "use the models' original rigs"): every bone kept under its own name,
    weights untouched; only the humanoid bones are listed (BONE_MAP -> glTF scene extras pb_bone_map), so the game /
    studios give them their RIG_SPEC names at load (retarget.js rtUseMap). Parent-first: when two bones would take the
    same RIG_SPEC name (spine / spine.01), the upper one gets it."""
    taken = set()
    def walk(b):
        n = name_of(b.name)
        if n and n not in taken:
            BONE_MAP[b.name] = n
            taken.add(n)
        for c in b.children:
            walk(c)
    for b in arm.data.bones:
        if b.parent is None:
            walk(b)
    say('  original rig kept:', len(arm.data.bones), 'bones,', len(BONE_MAP), 'humanoid')


def fold_influences(arm, meshes, most=4):
    """three.js reads 4 bone influences per vertex: where a vertex has more, the weakest of the rig's OWN (not humanoid)
    bones hands its weight to its parent bone, until 4 are left. At rest pose an own bone follows its parent, so the
    body moves exactly as the old merged import did, and the bone itself stays in the rig."""
    par = {b.name: b.parent.name if b.parent else None for b in arm.data.bones}
    folded = 0
    for o in meshes:
        gi = {g.index: g.name for g in o.vertex_groups}
        for v in o.data.vertices:
            w = {gi[e.group]: e.weight for e in v.groups if e.weight > 1e-6 and gi.get(e.group) in par}
            changed = False
            while len(w) > most:
                own = [n for n in w if n not in BONE_MAP and par.get(n)]
                if not own:
                    break
                n = min(own, key=lambda k: w[k])
                w[par[n]] = w.get(par[n], 0) + w.pop(n)
                changed = True
            if changed:
                folded += 1
                for g in o.vertex_groups:
                    if g.name in par:
                        g.remove([v.index])
                for n, x in w.items():
                    (o.vertex_groups.get(n) or o.vertex_groups.new(name=n)).add([v.index], x, 'REPLACE')
    say('  vertices with more than', most, 'influences folded:', folded)


def mhx_name(n):
    """an MHX rig (Diffeomorphic DAZ importer: pelvis, DEF-spine, upper_arm.bend.L ...), deform bones only"""
    trunk = {'pelvis': 'Hips', 'DEF-spine': 'Spine', 'DEF-chest': 'Spine1', 'DEF-chest-1': 'Spine2', 'neck': 'Neck',
             'head': 'Head', 'lowerJaw': 'Jaw'}
    if n in trunk:
        return trunk[n]
    limb = {'clavicle': 'Shoulder', 'upper_arm.bend': 'Arm', 'forearm.bend': 'ForeArm', 'hand0': 'Hand',
            'thigh.bend': 'UpLeg', 'shin': 'Leg', 'foot': 'Foot', 'toe': 'ToeBase', 'eye': 'Eye'}
    if re.search(r'\.[LR]$', n) and n[:-2] in limb:
        return dict(SIDES)[n[-1]] + limb[n[:-2]]
    m = re.match(r'(\w+?)(?:\.(\d\d))?\.([LR])$', n)
    if not m:
        return None
    side = dict(SIDES)[m.group(3)]
    part, k = m.group(1), m.group(2)
    fing = {'thumb': 'Thumb', 'f_index': 'Index', 'f_middle': 'Middle', 'f_ring': 'Ring', 'f_pinky': 'Pinky'}
    if part in fing and k:
        return '%sHand%s%d' % (side, fing[part], int(k))
    return None


# MHX deform bones follow control bones through constraints; without them they need a plain chain (new parent)
MHX_PARENT = {'DEF-spine': 'pelvis', 'thigh.bend': 'pelvis', 'shin': 'thigh.bend', 'upper_arm.bend': 'clavicle',
              'forearm.bend': 'upper_arm.bend', 'hand0': 'forearm.bend'}
ADULT = re.compile(r'^(Genitals|Anus|Anus_open|Vagina_open)$|genital|anus', re.I)


def mhx_skeleton(arm, meshes):
    """keep the DEFORM bones of an MHX rig (its real skinning rig, face bones included) as one plain hierarchy:
    control / IK / mechanism bones (they only drive the deform bones through constraints) are dropped, limb deform
    bones get their chain parent (MHX_PARENT), adult-anatomy bones are merged into the pelvis"""
    bones = arm.data.bones
    for o in meshes:                                   # adult bones' weights -> pelvis
        t = o.vertex_groups.get('pelvis') or o.vertex_groups.new(name='pelvis')
        for g in [g for g in o.vertex_groups if ADULT.search(g.name)]:
            for v in o.data.vertices:
                for e in v.groups:
                    if e.group == g.index and e.weight > 0:
                        t.add([v.index], e.weight, 'ADD')
            o.vertex_groups.remove(g)
    keep = {b.name for b in bones if b.use_deform and not ADULT.search(b.name)}
    def new_parent(b):
        key = b.name[:-2] if re.search(r'\.[LR]$', b.name) else b.name
        if key in MHX_PARENT:
            return MHX_PARENT[key] + b.name[len(key):] if MHX_PARENT[key] != 'pelvis' else 'pelvis'
        p = b.parent
        while p is not None and p.name not in keep:
            p = p.parent
        return p.name if p is not None else None
    par = {n: new_parent(bones[n]) for n in keep}
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    for n, p in par.items():
        eb[n].use_connect = False
        eb[n].parent = eb[p] if p else None
    for b in [b for b in eb if b.name not in keep]:
        eb.remove(b)
    bpy.ops.object.mode_set(mode='OBJECT')
    say('  MHX deform rig:', len(arm.data.bones), 'bones')


def plain_skeleton(arm, meshes, name_of):
    """rename the humanoid bones; every other bone below one is merged into the nearest renamed ancestor (weights
    added), so the skeleton is one plain chain. Bones above the humanoid ones (a root) are kept as they are.
    Default is now the ORIGINAL rig (original_skeleton); this runs only with --template."""
    if not TEMPLATE:
        original_skeleton(arm, name_of)
        return fold_influences(arm, meshes)
    new = {b.name: name_of(b.name) for b in arm.data.bones}
    into = {}
    for b in arm.data.bones:
        if new[b.name]:
            continue
        p = b.parent
        while p is not None and not new[p.name]:
            p = p.parent
        if p is not None:
            into[b.name] = p.name
    for o in meshes:
        for src, dst in into.items():
            g = o.vertex_groups.get(src)
            if not g:
                continue
            t = o.vertex_groups.get(dst) or o.vertex_groups.new(name=dst)
            for v in o.data.vertices:
                for e in v.groups:
                    if e.group == g.index and e.weight > 0:
                        t.add([v.index], e.weight, 'ADD')
            o.vertex_groups.remove(g)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    for n in into:
        b = eb.get(n)
        if b:
            eb.remove(b)
    bpy.ops.object.mode_set(mode='OBJECT')
    for b in arm.data.bones:
        if new.get(b.name):
            b.name = new[b.name]
    say('  bones kept', len(arm.data.bones), 'merged', len(into))


# ------------------------------------------------------------------------------------------------ mesh-only bodies
def slices(P, z, dz, gap):
    """clusters (along x) of the points in the slice round height z: [(xmin, xmax, centre xyz, n)]"""
    s = P[np.abs(P[:, 2] - z) < dz]
    if len(s) == 0:
        return []
    s = s[np.argsort(s[:, 0])]
    cut = np.where(np.diff(s[:, 0]) > gap)[0] + 1
    out = []
    for part in np.split(s, cut):
        if len(part) >= 6:
            out.append((part[:, 0].min(), part[:, 0].max(), part.mean(0), len(part)))
    return out


def find_skeleton(P):
    """joints of an unrigged standing body (feet on z ~ 0, facing -Y, arms down or in an A-pose)"""
    z0, z1 = P[:, 2].min(), P[:, 2].max()
    H = z1 - z0
    cx = (P[:, 0].min() + P[:, 0].max()) / 2
    dz, gap = .004 * H, .006 * H
    zs = np.arange(z0 + .02 * H, z1, .005 * H)
    S = {round(z, 5): slices(P, z, dz, gap) for z in zs}
    # armpit: going down from the head, the first height with a piece out on each side of the torso
    armpit = None
    for z in zs[::-1]:
        if z > z0 + .85 * H or z < z0 + .55 * H:
            continue
        c = S[round(z, 5)]
        if len(c) >= 3 and c[0][2][0] < cx - .05 * H and c[-1][2][0] > cx + .05 * H:
            armpit = z
            break
    # crotch: the torso splits into two legs; the hands still hang beside it there (4 pieces), or have ended (2)
    crotch = None
    for z in zs[::-1]:
        if z > armpit - .1 * H:
            continue
        c = S[round(z, 5)]
        mid_ = [p for p in c[1:-1]] if len(c) >= 4 else ([] if len(c) != 2 else c)
        if len(mid_) >= 2:
            crotch = z
            break
    # arm centre lines: the outermost pieces from the armpit down to the fingertips (3 pieces above the crotch, 4 below)
    arms = {'L': [], 'R': []}
    for z in zs[::-1]:
        if z > armpit:
            continue
        c = S[round(z, 5)]
        if len(c) < (3 if z > crotch else 4):
            if z < crotch:
                break
            continue
        for s, piece in (('R', c[0]), ('L', c[-1])):      # facing -Y: the body's left is +X
            arms[s].append(piece[2])
    legs = {'L': [], 'R': []}
    for z in zs:
        if z > crotch:
            break
        c = sorted([p for p in S[round(z, 5)] if abs(p[2][0] - cx) < .14 * H], key=lambda p: p[2][0])
        if len(c) >= 2:
            legs['R'].append(c[0][2])
            legs['L'].append(c[-1][2])
    # neck: the thinnest slice between the shoulders and the head
    best = None
    for z in zs:
        if z < z0 + .78 * H or z > z0 + .93 * H:
            continue
        c = [p for p in S[round(z, 5)] if abs(p[2][0] - cx) < .08 * H]
        if c:
            w = max(p[1] for p in c) - min(p[0] for p in c)
            if best is None or w < best[0]:
                best = (w, z, np.mean([p[2] for p in c], axis=0))
    neck_z, neck_c = best[1], best[2]
    def mid(z):
        c = [p for p in S[round(min(zs, key=lambda q: abs(q - z)), 5)] if abs(p[2][0] - cx) < .1 * H]
        return np.mean([p[2] for p in c], axis=0) if c else np.array([cx, P[:, 1].mean(), z])
    J = {}
    hips = mid(crotch + .045 * H)
    hips[2] = crotch + .045 * H
    J['Hips'] = hips
    top_sp = neck_z - .06 * H
    for i, n in enumerate(('Spine', 'Spine1', 'Spine2')):
        z = hips[2] + (top_sp - hips[2]) * (i + 1) / 4
        J[n] = mid(z)
        J[n][2] = z
    J['Neck'] = np.array([cx, neck_c[1], neck_z - .025 * H])
    J['Head'] = np.array([cx, neck_c[1], neck_z + .015 * H])
    J['HeadTop_End'] = np.array([cx, neck_c[1], z1])
    for s, side in SIDES:
        A = np.array(arms[s])                   # top -> fingertip
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))])
        at = lambda f: np.array([np.interp(f * L[-1], L, A[:, k]) for k in range(3)])
        sh = A[0] + np.array([0, 0, .035 * H])
        J[side + 'Arm'] = sh
        J[side + 'Shoulder'] = np.array([cx + (sh[0] - cx) * .25, sh[1], sh[2] + .01 * H])
        J[side + 'ForeArm'] = at(.40)
        J[side + 'Hand'] = at(.75)
        J[side + 'HandMiddle1'] = at(.88)
        J[side + 'HandMiddle4'] = A[-1]
        G = np.array(legs[s])                   # ankle (low) -> crotch
        J[side + 'UpLeg'] = np.array([G[-1][0], G[-1][1], crotch - .005 * H])
        kz = z0 + .285 * H
        J[side + 'Leg'] = G[np.argmin(np.abs(G[:, 2] - kz))].copy()
        az = z0 + .05 * H
        J[side + 'Foot'] = G[np.argmin(np.abs(G[:, 2] - az))].copy()
        foot = P[(P[:, 2] < z0 + .06 * H) & (np.sign(P[:, 0] - cx) == (1 if s == 'L' else -1))]
        toe = foot[np.argmin(foot[:, 1])]
        J[side + 'Toe_End'] = np.array([J[side + 'Foot'][0], toe[1], z0])
        J[side + 'ToeBase'] = J[side + 'Foot'] + (J[side + 'Toe_End'] - J[side + 'Foot']) * .65
        J[side + 'ToeBase'][2] = z0 + .012 * H
    say('  armpit %.3f crotch %.3f neck %.3f (H %.3f)' % (armpit - z0, crotch - z0, neck_z - z0, H))
    return J


CHAIN = [('Hips', 'Spine', None), ('Spine', 'Spine1', 'Hips'), ('Spine1', 'Spine2', 'Spine'), ('Spine2', 'Neck', 'Spine1'),
         ('Neck', 'Head', 'Spine2'), ('Head', 'HeadTop_End', 'Neck')]
for _s, side in SIDES:
    CHAIN += [(side + 'Shoulder', side + 'Arm', 'Spine2'), (side + 'Arm', side + 'ForeArm', side + 'Shoulder'),
              (side + 'ForeArm', side + 'Hand', side + 'Arm'), (side + 'Hand', side + 'HandMiddle1', side + 'ForeArm'),
              (side + 'HandMiddle1', side + 'HandMiddle4', side + 'Hand'),
              (side + 'UpLeg', side + 'Leg', 'Hips'), (side + 'Leg', side + 'Foot', side + 'UpLeg'),
              (side + 'Foot', side + 'ToeBase', side + 'Leg'), (side + 'ToeBase', side + 'Toe_End', side + 'Foot')]


def build_armature(J):
    a = bpy.data.armatures.new('Armature')
    arm = bpy.data.objects.new('Armature', a)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for n, t, p in CHAIN:
        b = a.edit_bones.new(n)
        b.head, b.tail = Vector(J[n]), Vector(J[t])
        if p:
            b.parent = a.edit_bones[p]
            b.use_connect = (Vector(J[n]) - a.edit_bones[p].tail).length < 1e-4
    # roll: every bone's Z axis toward the back (+Y) for the trunk / legs, up for the arms (does not change motion:
    # retarget.js works in world rotations; it keeps the rest frames tidy for anyone posing it in Blender)
    for b in a.edit_bones:
        b.align_roll(Vector((0, 0, 1)) if re.search('Arm|Hand|Shoulder', b.name) else Vector((0, 1, 0)))
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def limb_clean(body, arm):
    """bone heat leaks between parts that touch at rest (hands on the thighs): each vertex keeps only the bones of
    the limb it belongs to (its nearest bone's arm / leg / trunk), weights normalised; unweighted ones take the
    nearest bone"""
    segs = {b.name: (np.array(tuple(b.head_local)), np.array(tuple(b.tail_local))) for b in arm.data.bones}
    def group(n):
        m = re.match(r'(Left|Right)(Shoulder|Arm|ForeArm|Hand)', n)
        if m:
            return m.group(1) + 'Arm'
        m = re.match(r'(Left|Right)(UpLeg|Leg|Foot|ToeBase)', n)
        return m.group(1) + 'Leg' if m else 'Trunk'
    names = list(segs)
    A = np.array([segs[n][0] for n in names])
    B = np.array([segs[n][1] for n in names])
    gi = {g.index: g.name for g in body.vertex_groups}
    for n in names:
        if body.vertex_groups.get(n) is None:
            body.vertex_groups.new(name=n)
    # 1. each vertex's limb by its nearest bone, then 2. by the mesh itself: a patch cut off from the rest of its limb
    # (thigh skin next to a hanging hand) takes its neighbours' limb, so only one connected piece per limb is left
    V = np.array([tuple(v.co) for v in body.data.vertices])
    ab = B - A
    lab, near = [], []
    for p in V:
        t = np.clip(((p - A) * ab).sum(1) / np.maximum((ab * ab).sum(1), 1e-9), 0, 1)
        n = names[int(np.argmin(np.linalg.norm(A + ab * t[:, None] - p, axis=1)))]
        near.append(n)
        lab.append(group(n))
    nb = [[] for _ in V]
    for e in body.data.edges:
        i, j = e.vertices
        nb[i].append(j)
        nb[j].append(i)
    for _ in range(4):
        comp = [-1] * len(V)
        parts = []
        for i in range(len(V)):
            if comp[i] >= 0:
                continue
            st, mem = [i], [i]
            comp[i] = len(parts)
            while st:
                x = st.pop()
                for y in nb[x]:
                    if comp[y] < 0 and lab[y] == lab[i]:
                        comp[y] = len(parts)
                        st.append(y)
                        mem.append(y)
            parts.append(mem)
        biggest = {}
        for k, mem in enumerate(parts):
            g = lab[mem[0]]
            if g not in biggest or len(mem) > len(parts[biggest[g]]):
                biggest[g] = k
        moved = 0
        for k, mem in enumerate(parts):
            if biggest[lab[mem[0]]] == k:
                continue
            ms = set(mem)
            votes = {}
            for x in mem:
                for y in nb[x]:
                    if y not in ms:
                        votes[lab[y]] = votes.get(lab[y], 0) + 1
            if votes:
                g = max(votes, key=votes.get)
                for x in mem:
                    lab[x] = g
                moved += len(mem)
        if not moved:
            break
    fixed = 0
    for v in body.data.vertices:
        mine = lab[v.index]
        ws = [(gi[e.group], e.weight) for e in v.groups if e.weight > 0]
        keep = [(n, w) for n, w in ws if group(n) == mine or (mine != 'Trunk' and n in ('Spine2', 'Hips'))]
        if len(keep) < len(ws) or not keep:
            fixed += 1
        if not keep:
            p = V[v.index]
            cand = [k for k, n in enumerate(names) if group(n) == mine]
            t = np.clip(((p - A[cand]) * ab[cand]).sum(1) / np.maximum((ab[cand] ** 2).sum(1), 1e-9), 0, 1)
            keep = [(names[cand[int(np.argmin(np.linalg.norm(A[cand] + ab[cand] * t[:, None] - p, axis=1)))]], 1.0)]
        tot = sum(w for _, w in keep)
        for n, w in ws:
            body.vertex_groups[n].remove([v.index])
        for n, w in keep:
            body.vertex_groups[n].add([v.index], w / tot, 'REPLACE')
    say('  weights cleaned on', fixed, 'verts')


def load_mesh_body(path, tris):
    tmp = os.path.join(bpy.app.tempdir or '/tmp', 'body.fbx')
    shutil.copy(path, tmp)
    bpy.ops.import_scene.fbx(filepath=tmp)
    body = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
    for o in list(bpy.data.objects):
        if o is not body:
            bpy.data.objects.remove(o, do_unlink=True)
    body.data.transform(body.matrix_world)
    body.matrix_world = Matrix.Identity(4)
    P = np.array([tuple(v.co) for v in body.data.vertices])
    off = np.array([(P[:, 0].min() + P[:, 0].max()) / 2, (P[:, 1].min() + P[:, 1].max()) / 2, P[:, 2].min()])
    body.data.transform(Matrix.Translation(Vector(-off)))     # feet on the ground, centred
    pts = surface_points(body.data, 400000)                   # for the skeleton: dense even samples of the skin
    bpy.context.view_layer.objects.active = body
    d = body.modifiers.new('dec', 'DECIMATE')
    d.ratio = min(1, tris / max(1, len(body.data.polygons)))
    bpy.ops.object.modifier_apply(modifier=d.name)
    for p in body.data.polygons:
        p.use_smooth = True
    m = bpy.data.materials.new('Mannequin')
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (.82, .80, .78, 1)
    b.inputs['Roughness'].default_value = .6
    body.data.materials.clear()
    body.data.materials.append(m)
    say('  body', len(body.data.vertices), 'verts', len(body.data.polygons), 'faces')
    return body, pts


def surface_points(me, n):
    """n points spread evenly (by area) over the mesh surface"""
    me.calc_loop_triangles()
    V = np.array([tuple(v.co) for v in me.vertices])
    T = np.array([tuple(t.vertices) for t in me.loop_triangles])
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    rng = np.random.default_rng(1)
    k = rng.choice(len(T), n, p=area / area.sum())
    u, v = rng.random(n), rng.random(n)
    f = u + v > 1
    u[f], v[f] = 1 - u[f], 1 - v[f]
    return a[k] + (b[k] - a[k]) * u[:, None] + (c[k] - a[k]) * v[:, None]


IMG_OVERRIDE = {'pupil': 'eyeDeepDarkBlue'}     # QueChan's pupils


def legacy_image(mat):
    """old .blend materials keep their texture outside the node tree: pick the file image by name (material 'skin' ->
    image 'skin'), else the largest image (one UV atlas)"""
    if any(n.type == 'TEX_IMAGE' and n.image for n in mat.node_tree.nodes):
        return None
    imgs = [i for i in bpy.data.images if i.size[0] > 0 and i.source == 'FILE']
    key = IMG_OVERRIDE.get(mat.name, re.sub(r'\.\d+$', '', mat.name)).lower()
    hit = [i for i in imgs if key in i.name.lower() or i.name.lower().split('.')[0] in key]
    if hit:
        return hit[0]
    return max(imgs, key=lambda i: i.size[0] * i.size[1]) if imgs else None


def mhx_colour(mat):
    """a DAZ material's colour map (Torso-C, *_BaseColor, *_C, *Base_C, *_df1 ...), not its bump / spec / normal maps"""
    imgs = [n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and n.image.size[0] > 0]
    good = re.compile(r'(-C|_C|BaseColor|Base_C|_df\d*|texture|TX5|_06B|Color_\d+|Eye-\d|EyelashesO)$', re.I)
    hit = [i for i in imgs if good.search(os.path.splitext(i.name)[0]) and not re.search(r'AO$|_n$|Normal', i.name)]
    return hit[0] if hit else None


def colour_only(mat, img=None):
    """the material's colour map only (+ a separate alpha map folded into its alpha): normal / roughness maps would
    only add megabytes, the studio draws its own toon material"""
    imgs = [n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]
    if img is not None:
        imgs = [img]
    col = next((i for i in imgs if re.search('basecolor', i.name, re.I)), imgs[0] if len(imgs) == 1 else None)
    if col is None and imgs:
        col = next((i for i in imgs if not re.search('normal|_n\\b|rough|spec|alpha|ao\\b', i.name, re.I)), None)
    alpha = next((i for i in imgs if re.search('alpha', i.name, re.I) and i is not col), None)
    m = bpy.data.materials.new(mat.name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Roughness'].default_value = .8
    if col is not None:
        img = col.copy()
        if max(img.size) > TEX:
            img.scale(TEX, TEX)
        if alpha is not None:
            a = alpha.copy()
            a.scale(*img.size)
            px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
            px[:, 3] = np.array(a.pixels[:], dtype=np.float32).reshape(-1, 4)[:, :3].mean(1)
            img.pixels[:] = px.ravel()
        img.pack()
        t = m.node_tree.nodes.new('ShaderNodeTexImage')
        t.image = img
        m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
        cut = alpha is not None or (img.channels == 4 and
                                    float(np.array(img.pixels[3::4], dtype=np.float32).min()) < .5)   # hair cards
        if cut:
            m.node_tree.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    return m


# ------------------------------------------------------------------------------------------------ export
def shrink_images():
    for img in bpy.data.images:
        if img.size[0] > TEX or img.size[1] > TEX:
            img.scale(min(TEX, img.size[0]), min(TEX, img.size[1]))
            img.pack()


def fix_glb(path):
    """white colour factor, lit, cut-out alpha (VRoid eyelines / lashes / hair cards), both sides"""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    for m in j.get('materials', []):
        pb = m.setdefault('pbrMetallicRoughness', {})
        if 'baseColorTexture' in pb:
            pb['baseColorFactor'] = [1, 1, 1, 1]
        if m.get('alphaMode') == 'BLEND':
            m['alphaMode'], m['alphaCutoff'] = 'MASK', .5
        m['doubleSided'] = True
        (m.get('extensions') or {}).pop('KHR_materials_unlit', None)
        if 'extensions' in m and not m['extensions']:
            del m['extensions']
    if BONE_MAP:                              # original rig: which of its bones are the humanoid ones
        sc = j['scenes'][j.get('scene', 0)]
        sc.setdefault('extras', {}).update({'pb_bone_map': BONE_MAP, 'pb_rig': 'original'})
    used = [u for u in j.get('extensionsUsed', []) if u != 'KHR_materials_unlit']
    if used:
        j['extensionsUsed'] = used
    else:
        j.pop('extensionsUsed', None)
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    out = struct.pack('<I', len(js)) + b'JSON' + js + b[20 + n:]
    open(path, 'wb').write(b[:8] + struct.pack('<I', 12 + len(out)) + out)


def export(arm, meshes):
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    for o in meshes:                          # no vertex colours (VRoid's black COLOR_0 turns a body black in three)
        for a in [a for a in o.data.color_attributes]:
            o.data.color_attributes.remove(a)
    for o in meshes:                          # no shape keys (VRoid faces carry dozens; the studio makes its own face)
        if o.data.shape_keys:
            o.shape_key_clear()
    bpy.ops.object.select_all(action='DESELECT')
    for o in [arm] + meshes:
        o.select_set(True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False,
                              export_skins=True, export_morph=False, export_yup=True, export_extras=False)
    fix_glb(OUT)
    say('wrote', OUT, len(arm.data.bones), 'bones', ', '.join(o.name for o in meshes), '%.1f MB' % (os.path.getsize(OUT) / 1e6))


def flatten(arm):
    """apply the armature object's own transform (a VRM's 180 deg turn) to its bones and children"""
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    for c in arm.children:
        c.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def run():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if KIND == 'vrm':
        tmp = os.path.join(bpy.app.tempdir or '/tmp', 'avatar.glb')
        shutil.copy(SRC, tmp)
        bpy.ops.import_scene.gltf(filepath=tmp)
        arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
        arm.rotation_mode = 'XYZ'
        arm.rotation_euler[2] += math.pi                 # VRM 0.x faces glTF -Z: turn round to +Z
        bpy.context.view_layer.update()
        for o in list(bpy.data.objects):
            if o.type not in ('ARMATURE', 'MESH'):
                bpy.data.objects.remove(o, do_unlink=True)
        for o in [o for o in bpy.data.objects if o.type == 'MESH' and not re.match(r'(Body|Face|Hair)', o.name)]:
            bpy.data.objects.remove(o, do_unlink=True)          # stray helper meshes (an Icosphere in Base_Female)
        meshes = [o for o in bpy.data.objects if o.type == 'MESH']
        if len(sys.argv) > 4 and not any(o.name.startswith('Hair') for o in meshes):
            meshes.append(graft_hair(arm, sys.argv[4]))       # a bald base avatar: another VRoid sample's hair
        flatten(arm)
        plain_skeleton(arm, meshes, vrm_name)
        for o in meshes:
            o.name = o.name.replace('.baked', '')
    elif KIND == 'rigify':
        keep = ['Body', 'Eyebrows', 'Eyelashes', 'Eyes', 'Mouth', 'Hair', 'Under']
        with bpy.data.libraries.load(SRC, link=False) as (src, dst):
            dst.objects = [n for n in src.objects if n in keep + ['Unity_Rig']]
        for o in dst.objects:
            bpy.context.scene.collection.objects.link(o)
        arm = bpy.data.objects['Unity_Rig']
        arm.data.pose_position = 'REST'
        meshes = [bpy.data.objects[n] for n in keep if n in bpy.data.objects]
        for o in meshes:
            bpy.context.view_layer.objects.active = o
            for m in list(o.modifiers):
                if m.type != 'ARMATURE':
                    bpy.ops.object.modifier_apply(modifier=m.name)
                else:
                    m.object = arm
        plain_skeleton(arm, meshes, rigify_name)
        for o in meshes:
            o.name = 'Freya_' + o.name
            for i, m in enumerate(o.data.materials):
                if m:
                    o.data.materials[i] = colour_only(m)
    elif KIND == 'blend':                                   # any rigged .blend (CC0 OpenGameArt bodies)
        bpy.ops.wm.open_mainfile(filepath=SRC, load_ui=False)
        meshes = [o for o in bpy.data.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' and m.object for m in o.modifiers)]
        arm = next(m.object for m in meshes[0].modifiers if m.type == 'ARMATURE')
        meshes = [o for o in meshes if any(m.type == 'ARMATURE' and m.object is arm for m in o.modifiers)]
        for o in list(bpy.data.objects):
            if o is not arm and o not in meshes:
                bpy.data.objects.remove(o, do_unlink=True)
        arm.data.pose_position = 'REST'
        for o in [arm] + meshes:                             # out of any hidden / excluded collection
            for c in list(o.users_collection):
                c.objects.unlink(o)
            bpy.context.scene.collection.objects.link(o)
            o.hide_set(False)
            o.hide_viewport = False
        if bpy.context.object and bpy.context.object.mode != 'OBJECT':
            bpy.ops.object.mode_set(mode='OBJECT')
        for o in meshes:
            bpy.context.view_layer.objects.active = o
            for m in list(o.modifiers):
                if m.type != 'ARMATURE':
                    bpy.ops.object.modifier_apply(modifier=m.name)
            if o.parent is not arm:                          # keep its place, hang it on the rig
                mw = o.matrix_world.copy()
                o.parent = arm
                o.matrix_world = mw
        for c in [c for b in arm.pose.bones for c in b.constraints]:
            c.mute = True                                    # IK etc.: the rest pose only
        flatten(arm)
        plain_skeleton(arm, meshes, blend_name)
        stem = os.path.splitext(os.path.basename(OUT))[0]
        for o in meshes:
            o.name = stem + '_' + o.name
            for i, m in enumerate(o.data.materials):
                if m:
                    o.data.materials[i] = colour_only(m, legacy_image(m))
    elif KIND == 'mhx':                                     # a Diffeomorphic DAZ import (MHX rig), e.g. Lucia
        bpy.ops.wm.open_mainfile(filepath=SRC, load_ui=False)
        texdir = sys.argv[4] if len(sys.argv) > 4 else ''
        for img in bpy.data.images:                          # textures shipped beside the .blend
            f = os.path.join(texdir, os.path.basename(bpy.path.abspath(img.filepath) or img.name))
            if texdir and os.path.isfile(f):
                img.filepath = f
                img.reload()
        arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE' and len(o.data.bones) > 100)
        for c in [c for b in arm.pose.bones for c in b.constraints]:
            c.mute = True
        arm.data.pose_position = 'REST'
        for o in list(bpy.data.objects):                     # extra armatures (a hair rig on a head bone) join the body's
            if o.type == 'ARMATURE' and o is not arm:
                head = o.parent_bone if o.parent_type == 'BONE' else 'head'
                roots = [b.name for b in o.data.bones if b.parent is None]
                bpy.context.view_layer.update()
                rig_bones = {b.name for b in o.data.bones}
                for c in [c for c in bpy.data.objects if c.type == 'MESH' and (c.parent is o or any(m.type == 'ARMATURE' and m.object is o for m in c.modifiers))]:
                    t = c.vertex_groups.get(head) or c.vertex_groups.new(name=head)   # groups with no bone of that rig (hair root ...) ride the head
                    for g in [g for g in c.vertex_groups if g.name not in rig_bones and g.name != head]:
                        for v in c.data.vertices:
                            for e in v.groups:
                                if e.group == g.index and e.weight > 0:
                                    t.add([v.index], e.weight, 'ADD')
                        c.vertex_groups.remove(g)
                    mw = c.matrix_world.copy()                   # hang it on the body's rig first: joining deletes its own
                    c.parent = arm
                    c.parent_type = 'OBJECT'
                    c.matrix_world = mw
                    for m in c.modifiers:
                        if m.type == 'ARMATURE' and m.object is o:
                            m.object = arm
                bpy.ops.object.mode_set(mode='OBJECT') if bpy.context.object and bpy.context.object.mode != 'OBJECT' else None
                bpy.ops.object.select_all(action='DESELECT')
                o.select_set(True)
                arm.select_set(True)
                bpy.context.view_layer.objects.active = arm
                bpy.ops.object.join()
                bpy.ops.object.mode_set(mode='EDIT')
                for r in roots:
                    arm.data.edit_bones[r].parent = arm.data.edit_bones[head]
                    arm.data.bones  # noqa
                bpy.ops.object.mode_set(mode='OBJECT')
                for r in roots:
                    for b in [arm.data.bones[r]] + list(arm.data.bones[r].children_recursive):
                        b.use_deform = True
        meshes = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('GZM')]
        for o in meshes:
            if not any(m.type == 'ARMATURE' for m in o.modifiers):  # rigid on a bone (a bandana on the head)
                mw = o.matrix_world.copy()
                bone = o.parent_bone or 'head'
                o.parent = arm
                o.parent_type = 'OBJECT'
                o.matrix_world = mw
                g = o.vertex_groups.new(name=bone)
                g.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
                o.modifiers.new('Armature', 'ARMATURE').object = arm
        for o in list(bpy.data.objects):
            if o is not arm and o not in meshes:
                bpy.data.objects.remove(o, do_unlink=True)
        for o in [arm] + meshes:
            for c in list(o.users_collection):
                c.objects.unlink(o)
            bpy.context.scene.collection.objects.link(o)
            o.hide_set(False)
            o.hide_viewport = False
        for o in meshes:
            bpy.context.view_layer.objects.active = o
            if o.data.shape_keys:                            # keep the shape the file shows (active fit keys), then drop the keys
                kb = o.data.shape_keys.key_blocks
                base = np.array([v.co for v in kb[0].data])
                for k in kb[1:]:
                    if k.value and not k.mute:
                        rel = np.array([v.co for v in k.relative_key.data])
                        base += k.value * (np.array([v.co for v in k.data]) - rel)
                o.shape_key_clear()
                for v, c in zip(o.data.vertices, base):
                    v.co = c
            for m in list(o.modifiers):
                if m.type == 'ARMATURE':
                    m.object = arm
                else:
                    o.modifiers.remove(m)                    # subsurf / auto smooth: the low cage is the game mesh
            drop = [i for i, mt in enumerate(o.data.materials) if mt and re.search(r'genital|anus|moisture|cornea', mt.name, re.I)]
            if drop:                                         # adult anatomy and see-through eye shells
                bm = bmesh.new()
                bm.from_mesh(o.data)
                bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in drop], context='FACES')
                bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
                bm.to_mesh(o.data)
                bm.free()
            if o.parent is not arm:
                mw = o.matrix_world.copy()
                o.parent = arm
                o.matrix_world = mw
        bpy.ops.object.mode_set(mode='OBJECT') if bpy.context.object and bpy.context.object.mode != 'OBJECT' else None
        flatten(arm)
        mhx_skeleton(arm, meshes)
        plain_skeleton(arm, meshes, mhx_name)
        stem = os.path.splitext(os.path.basename(OUT))[0]
        for o in meshes:
            o.name = stem + '_' + o.name.strip().replace(' ', '_')
            for i, mt in enumerate(o.data.materials):
                if mt:
                    o.data.materials[i] = colour_only(mt, mhx_colour(mt))
    elif KIND == 'mesh':
        body, pts = load_mesh_body(SRC, int(sys.argv[4]) if len(sys.argv) > 4 else 24000)
        J = find_skeleton(pts)
        arm = build_armature(J)
        bpy.ops.object.select_all(action='DESELECT')
        body.select_set(True)
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')      # bone heat weights
        limb_clean(body, arm)
        meshes = [body]
        body.name = os.path.splitext(os.path.basename(OUT))[0]
    else:
        raise SystemExit('kind: vrm | rigify | blend | mhx | mesh')
    shrink_images()
    export(arm, meshes)


if __name__ == '__main__':
    run()

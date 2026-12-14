"""Character Studio 3D: import the CC0 anime-proportioned base "Base Rigged Stylized Humanoid Character (YW)" by
Girush (OpenGameArt, CC0) as a studio base body: characters/bases/girush_yw/YW_Male.glb.

Run (bpy from pip is enough, no Blender app):
    python v3/tools/blender/yw_import.py "<extracted>/baseMesh_A1_(human_YW)_by_Girush.blend" characters/bases/girush_yw

What it does to the source (only in the exported copy):
  - metres (the .blend is in cm), modifiers applied (mirror, displacement), materials rebuilt with the pack's own
    textures (the .blend still uses old non-node materials, which the glTF exporter cannot read);
  - the in-between twist / helper bones (HumerusRoll, LowerArm.001, Tibia.001, Spine1.001, Sacrum.001, genitalia) are
    merged into their parent bone (their weights added to it), so the skeleton is a plain humanoid chain;
  - bones renamed to RIG_SPEC (Mixamo) names: Hips, Spine, Spine1, Spine2, Neck, Head, Left/Right Shoulder, Arm,
    ForeArm, Hand, fingers (by where they sit on the hand), UpLeg, Leg, Foot, ToeBase, LeftEye / RightEye, and the
    pack's sword mount = Weapon_R / WeaponTip_R.
The bones' own rest pose (a T-pose) is kept; retarget.js lines the rest up with the clips' (T-pose vs A-pose).
"""
import os
import sys

import bpy

SRC, OUT = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=SRC)
base = os.path.dirname(SRC)

MERGE = ['HumerusRoll.L', 'HumerusRoll.R', 'LowerArm.L.001', 'LowerArm.R.001', 'Tibia.L.001', 'Tibia.R.001',
         'Spine1.001', 'Sacrum.001', 'genitalia']
NAMES = {'Sacrum': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Spine3': 'Spine2', 'Spine3.002': 'Neck', 'head': 'Head',
         'eye.L': 'LeftEye', 'eye.R': 'RightEye', 'right_sword_mount': 'Weapon_R', 'right_sword_mount_end': 'WeaponTip_R'}
for s, side in (('L', 'Left'), ('R', 'Right')):
    NAMES.update({'Clavicle.' + s: side + 'Shoulder', 'Humerus.' + s: side + 'Arm', 'LowerArm.' + s: side + 'ForeArm',
                  'hand001.' + s: side + 'Hand', 'Femur.' + s: side + 'UpLeg', 'Tibia.' + s: side + 'Leg',
                  'Foot.' + s: side + 'Foot', 'Foot.%s.001' % s: side + 'ToeBase'})
    # finger chains from the wrist: 002 = thumb (goes forward + down), then front to back: 005 index, 009 middle,
    # 012 ring, 015 pinky (checked on the rest pose)
    for first, finger in (('002', 'Thumb'), ('005', 'Index'), ('009', 'Middle'), ('012', 'Ring'), ('015', 'Pinky')):
        n = int(first)
        chain = [first, '%03d' % (n + 1), '%03d' % (n + 2)] if finger != 'Index' else ['005', '007', '008']
        for i, c in enumerate(chain):
            NAMES['hand%s.%s' % (c, s)] = '%sHand%s%d' % (side, finger, i + 1)

arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in list(bpy.data.objects):
    if o.type not in ('ARMATURE', 'MESH'):
        bpy.data.objects.remove(o)

# 1. modifiers: apply everything but the armature (one armature modifier per mesh, pointing at the rig)
for o in meshes:
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        if m.type == 'ARMATURE':
            if m.object is None:
                o.modifiers.remove(m)
            continue
        bpy.ops.object.modifier_apply(modifier=m.name)
    if not any(m.type == 'ARMATURE' for m in o.modifiers):
        o.modifiers.new('Armature', 'ARMATURE').object = arm

# 2. merge helper bones into their parents (weights added), then drop them
parent_of = {b.name: b.parent.name for b in arm.data.bones if b.parent}
for o in meshes:
    for h in MERGE:
        g = o.vertex_groups.get(h)
        if not g:
            continue
        tgt = parent_of[h]
        while tgt in MERGE:
            tgt = parent_of[tgt]
        t = o.vertex_groups.get(tgt) or o.vertex_groups.new(name=tgt)
        for v in o.data.vertices:
            for e in v.groups:
                if e.group == g.index and e.weight > 0:
                    t.add([v.index], e.weight, 'ADD')
        o.vertex_groups.remove(g)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for h in MERGE:
    b = eb.get(h)
    if not b:
        continue
    for c in list(b.children):
        c.use_connect = False
        c.parent = b.parent
    eb.remove(b)
bpy.ops.object.mode_set(mode='OBJECT')

# 3. RIG_SPEC names (vertex groups follow bone renames)
for b in arm.data.bones:
    if b.name in NAMES:
        b.name = NAMES[b.name]

# 4. materials from the pack's textures
def mat(name, img_file=None, color=(1, 1, 1, 1)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Roughness'].default_value = 1.0
    if img_file:
        tex = m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(os.path.join(base, img_file))
        m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    return m

MATS = {'body.001': mat('YW_Body', 'baseMesh_A1_body.png'), 'baseMesh1_A1.001': mat('YW_Head', 'baseMesh_A1_face.png'),
        'eye.L': mat('YW_Eye', 'black_eye.png'), 'hair': mat('YW_Hair', None, (.32, .13, .07, 1))}
MATS['eye.R'] = MATS['eye.L']
NICE = {'body.001': 'YW_Body', 'baseMesh1_A1.001': 'YW_Head', 'eye.L': 'Eyes_L', 'eye.R': 'Eyes_R', 'hair': 'Hair_YW'}
for o in meshes:
    m = MATS.get(o.name)
    if m:
        o.data.materials.clear()
        o.data.materials.append(m)
    o.name = NICE.get(o.name, o.name)

# 5. metres: scale the rig + meshes down 100x and apply
bpy.ops.object.select_all(action='DESELECT')
for o in [arm] + meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = arm
arm.scale = (.01, .01, .01)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

os.makedirs(OUT, exist_ok=True)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'YW_Male.glb'), export_format='GLB', export_animations=False,
                          export_skins=True, export_morph=False, export_apply=False, export_yup=True)
print('wrote', os.path.join(OUT, 'YW_Male.glb'), len(arm.data.bones), 'bones')

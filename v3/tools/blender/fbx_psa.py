"""FBX animation files (UE mannequin skeleton) -> ActorX .psa files that ue_pack.py build reads (Daniel 2026-12-04:
Unity "Katana Sword Animation Pack", "convert to be compatible as we did with the dual sword pack").

Run with Blender's Python module (pip install bpy) or Blender itself; unity_pack.py runs it for you:

    python -I fbx_psa.py <fbx folder> <psa folder> [--model rest.fbx] [--all] [--list files.txt]
    blender -b -P fbx_psa.py -- <fbx folder> <psa folder> [...]

Each .fbx below <fbx folder> becomes <psa folder>/<same relative path>.psa: one sequence, every frame of the
armature's action at the file's own frame rate. Bones = the FBX armature's (parents first); keys = each bone's
transform local to its parent, from WORLD matrices (object x pose bone), so the two files' armature spaces (a model
FBX Z-up, the clips Y-up turned 90 deg) never have to agree. Rest = the --model FBX's bind pose (the pack's A-pose
mesh) where it has the bone, else the clip file's own rest. Blender gives a bone the FBX node's frame (x a fixed axis
swap), the same in every file of one rig, so rest and pose rotations compare; each file is checked: its parent-local
bone offsets must match the model's (printed as "offset gap"). Positions in cm (as Unreal). Combat clips only unless
--all (ue_pack.keep_clip, the same test build uses), so time is not spent on walk / run cycles.
"""
import os
import sys

import bpy
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import numpy as np  # noqa: E402
import ue_pack  # noqa: E402
import ue5_asset  # noqa: E402  (write_psa)

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]


def opt(name, default=None, flag=False):
    if name not in argv:
        return default
    i = argv.index(name)
    if flag:
        argv.pop(i)
        return True
    v = argv[i + 1]
    del argv[i:i + 2]
    return v


MODEL = opt("--model")
EVERYTHING = opt("--all", False, True)
LIST = opt("--list")
SRC, OUT = argv[:2]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)


def armature():
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if not arms:
        raise ValueError("no armature")
    return max(arms, key=lambda o: len(o.data.bones))


def split(m):
    """4x4 world matrix (with the armature's scale) -> (quat xyzw, position cm)."""
    loc, rot, _ = m.decompose()
    return np.array([rot.x, rot.y, rot.z, rot.w]), np.array(loc) * 100.0


def local(world, parents):
    """world 4x4 per bone -> local (q xyzw, p cm) per bone; rotations orthonormalised (scale dropped)."""
    q, p = np.zeros((len(world), 4)), np.zeros((len(world), 3))
    W = []
    for m in world:
        loc, rot, _ = m.decompose()
        W.append(Matrix.LocRotScale(loc * 100.0, rot, None))
    for i, par in enumerate(parents):
        lm = W[i] if par < 0 else W[par].inverted() @ W[i]
        loc, rot, _ = lm.decompose()
        q[i], p[i] = (rot.x, rot.y, rot.z, rot.w), tuple(loc)
    return q, p


def model_rest(path):
    reset()
    bpy.ops.import_scene.fbx(filepath=path)
    arm = armature()
    out = {b.name.lower(): arm.matrix_world @ b.matrix_local for b in arm.data.bones}
    out["root"] = arm.matrix_world.copy()               # the model's root node became the armature object
    return out


def bone_order(arm):
    names, parents = [], []
    for b in arm.data.bones:                             # Blender lists bones parents first
        names.append(b.name)
        parents.append(names.index(b.parent.name) if b.parent else -1)
    return names, parents


def convert(path, out, rest_w):
    reset()
    bpy.ops.import_scene.fbx(filepath=path)
    arm = armature()
    ad = arm.animation_data
    act = ad.action if ad else None
    if act is None:
        raise ValueError("no animation on the armature")
    scn = bpy.context.scene
    rate = float(scn.render.fps) / scn.render.fps_base
    f0, f1 = (int(round(v)) for v in act.frame_range)
    names, parents = bone_order(arm)
    pbs = [arm.pose.bones[n] for n in names]
    own = [arm.matrix_world @ b.matrix_local for b in arm.data.bones]
    rest = [rest_w.get(n.lower(), own[i]) if rest_w else own[i] for i, n in enumerate(names)]
    rq, rp = local(rest, parents)
    Q, P = [], []
    for f in range(f0, f1 + 1):
        scn.frame_set(f)
        q, p = local([arm.matrix_world @ pb.matrix for pb in pbs], parents)
        Q.append(q)
        P.append(p)
    Q, P = np.array(Q), np.array(P)
    # parent-local bone offsets are fixed by the skeleton: if this file's bone frames match the model's, they agree
    gap = 0.0
    if rest_w:
        for i, n in enumerate(names):
            low = n.lower()
            # IK / weapon helpers and the root's children (pelvis = root motion) really move: not skeleton offsets
            if (parents[i] >= 0 and low in rest_w and parents[parents[i]] >= 0
                    and not low.startswith(("ik_", "katana", "weapon", "sheath"))):
                gap = max(gap, float(np.max(np.linalg.norm(P[:, i] - rp[i], axis=-1))))
    name = os.path.splitext(os.path.basename(path))[0]
    ue5_asset.write_psa(out, {"names": names, "parents": parents, "rest": np.concatenate([rq, rp], -1),
                              "q": Q, "p": P, "rate": rate, "name": name})
    return len(Q), rate, gap


def main():
    if LIST:
        with open(LIST, encoding="utf-8") as f:
            files = [os.path.join(SRC, x.strip()) for x in f if x.strip()]
    else:
        files = [os.path.join(dp, f) for dp, _, fs in os.walk(SRC) for f in fs if f.lower().endswith(".fbx")]
    files.sort(key=str.lower)
    rest_w = model_rest(MODEL) if MODEL else None
    todo, skipped = [], 0
    for f in files:
        rel = os.path.relpath(f, SRC)
        if os.path.abspath(f) == os.path.abspath(MODEL or ""):
            continue
        if not EVERYTHING and not ue_pack.keep_clip(ue_pack.clip_parts(rel)):
            skipped += 1
            continue
        todo.append((f, rel))
    print("fbx_psa: %d clips to convert (%d not combat, skipped)%s" % (len(todo), skipped,
          "" if MODEL else "; no --model: each file's own rest is used"), flush=True)
    worst, bad = 0.0, []
    for k, (f, rel) in enumerate(todo):
        out = os.path.join(OUT, os.path.splitext(rel)[0] + ".psa")
        try:
            n, rate, gap = convert(f, out, rest_w)
        except Exception as e:                           # noqa: BLE001
            bad.append((rel, str(e)))
            continue
        worst = max(worst, gap)
        if gap > 5.0:
            print("  offset gap %.2f cm (bone frames may not match the model): %s" % (gap, rel))
        if k % 20 == 0 or k == len(todo) - 1:
            print("  %4d/%d  %s  (%d frames @ %g fps)" % (k + 1, len(todo), rel, n, rate), flush=True)
    for rel, why in bad:
        print("  FAILED", rel, why)
    print("fbx_psa: wrote %d .psa files to %s; worst parent-local offset gap vs the model %.3f cm"
          % (len(todo) - len(bad), OUT, worst))


main()

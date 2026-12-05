"""Blademaster (Daniel 2026-12-05): one fighter that swaps katana -> nodachi -> greatsword INSIDE one string, built by
stitching the imported Unity / UE pack clips (characters/ual_swordsman/packs/*.glb) into ONE continuous choreography.

Daniel's picks: new fighter (characters/blademaster/), "stitch + reduce" (cut the best pack segments, blend each hit's
end into the next hit's start, reduce to key poses), swaps inside one string, normal string + special + ultimate.

How a string is built (STRINGS):
  1. each segment = one pack clip between a start / end window (s);
  2. between two segments the best TRANSITION pair (a frame late in A, a frame early in B) is searched: pose distance
     of hands / feet / elbows / knees / head / blade tip in the hips' heading frame + their velocities (a motion graph);
  3. B is turned + moved on the ground so its hips land where A's are at that pair, and the two cross-fade over XFADE
     (slerp per bone, lerp hips), both still playing = no frozen pose at the seam;
  4. the whole string is one timeline, cut into the action clips at the transition middles, so each hit's last pose IS
     the next hit's first pose (STYLE.md lesson 1). Each clip is re-zeroed (starts at the origin facing +Z; V3's root
     motion carries the fighter along its ground path);
  5. dense 60 fps -> key poses + eases (keyreduce.py).
Weapon swaps: scene extras pb_body.wset {id: weapons3d cfg} + pb_body.swaps {clip: [[t, id], ...]}; V3 (glbody.js
glbSwap) rebuilds the hand's weapon when the clip time passes a swap.

    python v3/tools/blademaster/gen_blademaster.py            write characters/blademaster/blademaster.glb
    python v3/tools/blademaster/gen_blademaster.py --sheet D  also write review stick-figure sheets into folder D
"""
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(HERE)
sys.path.insert(0, TOOLS)
import retarget2d as r  # noqa: E402
import keyreduce as kr  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(TOOLS))
PACKS = os.path.join(ROOT, "characters", "ual_swordsman", "packs")
NAME = "blademaster"
FPS = 60
XFADE = 0.14             # s, cross-fade at a seam
WINDUP = 0.15            # s, a hit enters its next segment at least this long before that segment's strike
SWAP_WIN = 0.30          # s, the weapon changes on the fastest blade frame this soon after a swap seam
TOL = (0.07, 0.16)       # key reduction tolerance (body, blade tip) in m: few keys, Rig Forge 3D edits them
FEAT = ("RightHand", "LeftHand", "RightFoot", "LeftFoot", "RightForeArm", "LeftForeArm", "RightLeg", "LeftLeg", "Head",
        "WeaponTip_R")
FEAT_W = np.array([1.5, 1.0, 1.2, 1.2, .8, .6, .8, .8, .8, .5])

# weapons (v3/js/weapons3d.js shapes, metres): the nodachi = a long katana, the greatsword two-handed
WSET = {
    "katana": {"on": True, "shape": "katana", "len": 1.0, "curve": .07},
    "nodachi": {"on": True, "shape": "katana", "len": 1.45, "w": .036, "curve": .09, "handle": .40, "guard": .09},
    "greatsword": {"on": True, "shape": "greatsword", "len": 1.35, "w": .12, "handle": .36, "guard": .34},
}
K = "Katana"
N = "Nodachi_Sword"
G = "Great_Sword"
KC1 = "02_Attack__01_Version_01__01_Combo_Attack_01__Combo_Attack_01_0%d"
NC2 = "02_Attack__02_Combo_Attack_02__AS_Combo_Attack_02_0%d_Seq"
GC1A = "02_Attack__01_Combo_Attack_01__AS_Combo_Attack_01_All_Seq"
GC1 = "02_Attack__01_Combo_Attack_01__AS_Combo_Attack_01_0%d_Seq"

# segment: (pack, clip, weapon, t0, t1, action it belongs to). t0 / t1 = where the segment may start / end; the seam
# search looks for the transition in [t1 - span, t1 + span] of A and [t0, t0 + span] of B.
STRINGS = {
    "normal": {
        "segments": [
            (K, KC1 % 1, "katana", 0.00, 0.62, "attack_normal"),        # iai draw-cut, blade held out
            (K, KC1 % 2, "katana", 0.00, 0.78, "attack_normal_2"),      # rising cut, blade overhead
            (N, NC2 % 2, "nodachi", 0.00, 0.95, "attack_normal_3"),     # swap: long sweeping cut
            (N, NC2 % 3, "nodachi", 0.00, 1.45, "attack_normal_4"),     # nodachi double cut
            (G, GC1A, "greatsword", 1.10, 4.17, "attack_normal_5"),     # swap: greatsword heave, leap, slam, planted, rise
        ],
        "span": 0.30,
    },
}


class Pack:
    _cache = {}

    def __init__(self, rig):
        self.rig = rig

    def dense(self, pack, clip):
        key = (pack, clip)
        if key not in Pack._cache:
            j, b = r.read_glb(os.path.join(PACKS, pack + ".glb"))
            an = next(a for a in j["animations"] if a["name"] == clip)
            Pack._cache[key] = kr.clip_from_glb(self.rig, j, b, an)
        return Pack._cache[key]


# ---------- ground frame helpers ----------
def world_of(rig, pose):
    hi = rig.i("Hips")
    T0 = rig.T[hi]
    rig.T[hi] = pose[1]
    W, P = rig.fk(pose[0])
    rig.T[hi] = T0
    return W, P


def heading(rig, P):
    """facing angle about world +Y (0 = +Z), from the hip joints (body right = -X at rest)."""
    rt = P[rig.i("RightUpLeg")] - P[rig.i("LeftUpLeg")]
    f = np.cross(np.array([0.0, 1.0, 0.0]), rt)
    return math.atan2(f[0], f[2])


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def move_pose(rig, pose, yaw, pivot, offset):
    """turn the pose by yaw about world +Y round pivot (world xz), then shift by offset (world xz)."""
    hi = rig.i("Hips")
    par = rig.parent[hi]
    Wp = rig.restW[par]                     # root frame (Z-up export)
    Pp = rig.restP[par]
    Rw = rot_y(yaw)
    Rl = Wp.T @ Rw @ Wp
    local = dict(pose[0])
    local[hi] = Rl @ local.get(hi, rig.R[hi])
    hw = Pp + Wp @ pose[1]
    pv = np.array([pivot[0], 0.0, pivot[1]])
    hw = Rw @ (hw - pv) + pv + np.array([offset[0], 0.0, offset[1]])
    return local, Wp.T @ (hw - Pp)


def features(rig, P):
    hp = P[rig.i("Hips")]
    h = heading(rig, P)
    R = rot_y(-h)
    return np.array([R @ (P[rig.i(n)] - np.array([hp[0], 0, hp[2]])) for n in FEAT])


def blend(rig, a, b, u):
    local = {}
    for n in rig.joints:
        qa = r.m2q(a[0].get(n, rig.R[n]))
        qb = r.m2q(b[0].get(n, rig.R[n]))
        local[n] = r.q2m(kr.slerp(qa, qb, u))
    return local, a[1] * (1 - u) + b[1] * u


# ---------- stitching ----------
def seam(rig, A, B, a_lo, a_hi, b_lo, b_hi):
    """best (fa, fb) frame pair: A frame in [a_lo, a_hi], B frame in [b_lo, b_hi]."""
    fa_all = [world_of(rig, p)[1] for p in A]
    fb_all = [world_of(rig, p)[1] for p in B]
    FA = [features(rig, P) for P in fa_all]
    FB = [features(rig, P) for P in fb_all]
    best = None
    for fa in range(max(1, a_lo), min(len(A) - 2, a_hi) + 1):
        va = FA[fa + 1] - FA[fa - 1]
        for fb in range(max(1, b_lo), min(len(B) - 2, b_hi) + 1):
            vb = FB[fb + 1] - FB[fb - 1]
            d = np.sum(FEAT_W * np.linalg.norm(FA[fa] - FB[fb], axis=1)) + \
                2.0 * np.sum(FEAT_W * np.linalg.norm(va - vb, axis=1))
            if best is None or d < best[0]:
                best = (d, fa, fb)
    return best


def build_string(rig, spec):
    pk = Pack(rig)
    segs = spec["segments"]
    span = int(round(spec["span"] * FPS))
    xf = int(round(XFADE * FPS))
    out = []                     # list of (pose, weapon, action)
    marks = []                   # (frame in out, kind, info)
    cur = None                   # current segment's dense poses (already moved into place), its start frame in out
    for si, (pack, clip, wpn, t0, t1, act) in enumerate(segs):
        _, poses = pk.dense(pack, clip)
        f0 = int(round(t0 * FPS))
        f1 = min(len(poses) - 1, int(round(t1 * FPS)))
        if cur is None:
            P0 = world_of(rig, poses[f0])[1]
            h0, hp = heading(rig, P0), P0[rig.i("Hips")]
            poses = [move_pose(rig, p, -h0, (hp[0], hp[2]), (-hp[0], -hp[2])) for p in poses]
            cur = {"poses": poses, "f0": f0, "f1": f1, "wpn": wpn, "act": act}
            continue
        A = cur["poses"]
        a_hi = min(len(A) - 1, cur["f1"] + span)        # past the end: A holds its last pose in the fade
        a_lo = max(cur["f0"] + 1, cur["f1"] - span)
        pkB, _ = hits_of(rig, poses[f0:f1 + 1])          # B must keep a wind-up: enter it >= WINDUP before its strike
        b_hi = f0 + span if not pkB else max(f0 + 2, min(f0 + span, f0 + pkB[0] - int(WINDUP * FPS)))
        d, fa, fb = seam(rig, A, poses, a_lo, a_hi, f0, b_hi)
        # emit A up to the seam
        for f in range(cur["f0"], fa):
            out.append((A[f], cur["wpn"], cur["act"]))
        # align B at fb onto A at fa
        PA = world_of(rig, A[fa])[1]
        PB = world_of(rig, poses[fb])[1]
        dy = heading(rig, PA) - heading(rig, PB)
        hb = PB[rig.i("Hips")]
        ha = PA[rig.i("Hips")]
        moved = [move_pose(rig, p, dy, (hb[0], hb[2]), (ha[0] - hb[0], ha[2] - hb[2])) for p in poses]
        seam_at = len(out)
        for k in range(xf):
            u = (k + 0.5) / xf
            u = u * u * (3 - 2 * u)
            pa = A[min(len(A) - 1, fa + k)]
            pb = moved[min(len(moved) - 1, fb + k)]
            out.append((blend(rig, pa, pb, u), wpn if u >= 0.5 else cur["wpn"], act if u >= 0.5 else cur["act"]))
        marks.append((seam_at + xf // 2, "seam", {"cost": round(float(d), 2), "from": cur["act"], "to": act,
                                                  "swap": wpn != cur["wpn"], "a": round(fa / FPS, 2),
                                                  "b": round(fb / FPS, 2)}))
        cur = {"poses": moved, "f0": fb + xf, "f1": f1, "wpn": wpn, "act": act}
    for f in range(cur["f0"], cur["f1"] + 1):
        out.append((cur["poses"][f], cur["wpn"], cur["act"]))
    return out, marks


def hits_of(rig, poses):
    """strike frames: peaks of the blade tip's speed relative to the hips' heading frame."""
    tips = []
    for p in poses:
        P = world_of(rig, p)[1]
        tips.append(features(rig, P)[-1])
    sp = np.r_[0, np.linalg.norm(np.diff(np.array(tips), axis=0), axis=1) * FPS]
    top = float(sp.max()) if len(sp) else 0.0
    pk = []
    for i in sorted(range(3, len(sp) - 3), key=lambda i: -sp[i]):      # strongest first, >= 0.15 s apart
        if sp[i] == max(sp[i - 3:i + 4]) and sp[i] > max(9.0, 0.5 * top) and all(abs(i - k) >= 9 for k in pk):
            pk.append(i)
    return sorted(pk), sp


def split(rig, out):
    """one clip per action; consecutive actions share their boundary pose."""
    clips, order = {}, []
    for i, (pose, wpn, act) in enumerate(out):
        if act not in clips:
            clips[act] = {"poses": [], "wpn": [], "start": i}
            order.append(act)
            if i > 0:                                    # the next clip starts ON the previous clip's last pose
                clips[act]["poses"].append(out[i - 1][0])
                clips[act]["wpn"].append(out[i - 1][1])
        clips[act]["poses"].append(pose)
        clips[act]["wpn"].append(wpn)
    for act in order:
        c = clips[act]
        P0 = world_of(rig, c["poses"][0])[1]
        h0, hp = heading(rig, P0), P0[rig.i("Hips")]
        c["poses"] = [move_pose(rig, p, -h0, (hp[0], hp[2]), (-hp[0], -hp[2])) for p in c["poses"]]
        c["times"] = [k / FPS for k in range(len(c["poses"]))]
        _, sp = hits_of(rig, c["poses"])
        seams = [k for k in range(1, len(c["wpn"])) if c["wpn"][k] != c["wpn"][k - 1]]
        sw = [[0.0, c["wpn"][0]]]
        for k in seams:                                  # swap on the fastest blade frame soon after the seam
            old, new = c["wpn"][k - 1], c["wpn"][k]
            win = range(k, min(len(sp), k + int(SWAP_WIN * FPS)))
            k2 = max(win, key=lambda i: sp[i]) if len(win) else k
            for i in range(k, k2):
                c["wpn"][i] = old
            sw.append([round(k2 / FPS, 3), new])
        c["swaps"] = sw
    return clips, order


def build(sheet_dir=None):
    bj, bb = r.read_glb(r.BODY)
    rig = r.Rig(bj, bb)
    new_clips, swaps, hits, report = {}, {}, {}, {}
    for sname, spec in STRINGS.items():
        out, marks = build_string(rig, spec)
        clips, order = split(rig, out)
        report[sname] = {"frames": len(out), "seams": [m[2] for m in marks]}
        for act in order:
            c = clips[act]
            pk, _ = hits_of(rig, c["poses"])
            hits[act] = [round(k / FPS, 3) for k in pk]
            swaps[act] = c["swaps"]
            tt, pp, ee = kr.reduce(rig, c["times"], c["poses"], tol_body=TOL[0], tol_tip=TOL[1], must=pk + [int(round(s[0] * FPS)) for s in c["swaps"]])
            new_clips[act] = (tt, pp, ee)
            report[sname][act] = {"len": round(c["times"][-1], 2), "keys": len(tt), "hits": hits[act],
                                  "swaps": swaps[act]}
            if sheet_dir:
                sheet(rig, act, c, os.path.join(sheet_dir, act + ".png"), pk)
    meta = {"pb_body": {"body": "ual_swordsman", "weapons": {"R": dict(WSET["katana"]), "L": False},
                        "wset": WSET, "swaps": swaps, "hits": hits, "anim3d": [],
                        "source": "v3/tools/blademaster/gen_blademaster.py (stitched from characters/ual_swordsman/packs)"}}
    outj, bin_ = r.pack(bj, bb, meshes=False, keep_anims=False, new_clips=new_clips, rig=rig, extras=meta)
    os.makedirs(os.path.join(ROOT, "characters", NAME), exist_ok=True)
    path = os.path.join(ROOT, "characters", NAME, NAME + ".glb")
    total = r.save_glb(path, outj, bin_)
    print(json.dumps(report, indent=1))
    print("%s (%d KB)" % (os.path.relpath(path, ROOT), total // 1024))
    return {"path": path, "rig": rig, "body": (bj, bb), "clips": new_clips, "swaps": swaps, "hits": hits,
            "order": [a for s_ in STRINGS.values() for a in dict.fromkeys(x[5] for x in s_["segments"])]}


def sheet(rig, act, c, path, pk, step=4, cols=12):
    """side-view stick figures of a clip (review), blade coloured by the weapon held."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    bones = [("Hips", "Spine"), ("Spine", "Spine2"), ("Spine2", "Neck"), ("Neck", "Head"),
             ("Spine2", "RightArm"), ("RightArm", "RightForeArm"), ("RightForeArm", "RightHand"),
             ("Spine2", "LeftArm"), ("LeftArm", "LeftForeArm"), ("LeftForeArm", "LeftHand"),
             ("Hips", "RightUpLeg"), ("RightUpLeg", "RightLeg"), ("RightLeg", "RightFoot"),
             ("Hips", "LeftUpLeg"), ("LeftUpLeg", "LeftLeg"), ("LeftLeg", "LeftFoot")]
    wl = {"katana": 1.0, "nodachi": 1.45, "greatsword": 1.35}
    wc = {"katana": "#00b8d4", "nodachi": "#e0006a", "greatsword": "#ff8f00"}
    idx = sorted(set(list(range(0, len(c["poses"]), step)) + pk))
    rows = (len(idx) + cols - 1) // cols
    fig, axs = plt.subplots(rows, cols, figsize=(cols * 1.5, rows * 1.9 + .5))
    axs = np.atleast_2d(axs)
    for a in axs.flat:
        a.axis("off")
    for n, f in enumerate(idx):
        a = axs.flat[n]
        P = world_of(rig, c["poses"][f])[1]
        hp = P[rig.i("Hips")]
        for p, q in bones:
            A, B = P[rig.i(p)], P[rig.i(q)]
            col = "#d32f2f" if "Right" in p + q else ("#1565c0" if "Left" in p + q else "k")
            a.plot([A[2] - hp[2], B[2] - hp[2]], [A[1], B[1]], col, lw=1.1)
        h, t = P[rig.i("Weapon_R")], P[rig.i("WeaponTip_R")]
        w = c["wpn"][f]
        d = (t - h) / max(1e-6, np.linalg.norm(t - h)) * wl[w]
        a.plot([h[2] - hp[2], h[2] + d[2] - hp[2]], [h[1], h[1] + d[1]], color=wc[w], lw=2.4 if w == "greatsword" else 1.8)
        a.plot([-1.5, 1.5], [0, 0], "#7cb342", lw=.5)
        a.set_xlim(-1.6, 1.6)
        a.set_ylim(-.1, 2.7)
        a.set_aspect("equal")
        a.set_title(("HIT " if f in pk else "") + "%.2fs" % (f / FPS), fontsize=6, color="r" if f in pk else "k")
    fig.suptitle("%s  %.2f s  (side view, facing right)  swaps %s" % (act, c["times"][-1], c["swaps"]), fontsize=8)
    fig.tight_layout()
    fig.savefig(path, dpi=75)
    plt.close(fig)


if __name__ == "__main__":
    sd = sys.argv[sys.argv.index("--sheet") + 1] if "--sheet" in sys.argv else None
    if sd:
        os.makedirs(sd, exist_ok=True)
    build(sd)

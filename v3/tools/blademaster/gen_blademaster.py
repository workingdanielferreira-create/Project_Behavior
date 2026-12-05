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
WINDUP = 0.22            # s, a hit enters its next segment at least this long before that segment's strike
FOLLOW_T = 0.22          # s, a segment is left no sooner than this after its last strike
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
KC2 = "02_Attack__01_Version_01__02_Combo_Attack_02__Combo_Attack_02_0%d"
KDA = "02_Attack__01_Version_01__15_Dash_Air_Attack__Dash_Air_Attack"
NC2 = "02_Attack__02_Combo_Attack_02__AS_Combo_Attack_02_0%d_Seq"
NRA = "02_Attack__16_Run_Attack__AS_Run_Attack_01_Seq"
GC1A = "02_Attack__01_Combo_Attack_01__AS_Combo_Attack_01_All_Seq"
GREST = "01_Idle__AS_Idle_to_Idle_Combat_Seq"
GHOLD = "01_Idle__AS_Idle_Combat_Seq"
KGUARD = "08_Hit__02_Hit_Combat__08_Block_Combat__Parry_Combat_R"
KPCR = "02_Attack__01_Version_01__14_Parry_Counter_Attack__Parry_Counter_Attack_R"
NUP = "02_Attack__15_Attack_Up__AS_Attack_Up_Floor_To_Air_02_Seq"
GSWEEP = "02_Attack__04_Combo_Attack_04__AS_Combo_Attack_04_01_Seq"

# segment: (pack, clip, weapon, t0, t1, action it belongs to). t0 / t1 = where the segment may start / end; the seam
# search looks for the transition in [t1 - span, t1 + span] of A and [t0, t0 + span] of B.
# v2 (Daniel 2026-12-05, after his ZZZ references: Sunbringer, Manato, Lindverne, Severian): the height changes every
# hit (STYLE.md lesson 4) - low iai -> leaping cut -> wide sweep -> leaping slam into a near-floor lunge -> heave, leap,
# planted slam -> greatsword rested on the shoulder (a punctuated ending, Manato).
STRINGS = {
    "normal": {
        "segments": [
            (K, KC1 % 1, "katana", 0.10, 0.62, "attack_normal"),        # iai (v3): held coil, the draw IS the cut, deep lunge held at full reach
            (K, KDA, "katana", 0.00, 0.80, "attack_normal_2"),          # dash, dip, leaping rising cut
            (N, NC2 % 2, "nodachi", 0.00, 0.95, "attack_normal_3"),     # swap (twirl): long low sweep
            (N, NRA, "nodachi", 0.00, 1.15, "attack_normal_4"),         # leaping overhead slam -> lunge 0.45 m off the floor
            (G, GC1A, "greatsword", 1.10, 3.55, "attack_normal_5"),     # swap (twirl): heave, leap, diving slam, planted
            (G, GREST, "greatsword", 0.45, 1.00, "attack_normal_5"),    # rise, blade swung onto the shoulder
            (G, GHOLD, "greatsword", 0.00, 0.80, "attack_normal_5"),    # moving hold with the blade on the shoulder
        ],
        "span": 0.30,
        "nowindup": (5, 6),
        "coil": 0.20,             # s of held iai coil before the draw (v3)       # segments with no strike of their own (the rest): no wind-up rule
    },
    # attack_special = "Arsenal Answer" (Daniel 2026-12-05): K plays the version of the weapon in hand (pb_body via the
    # kit's action_settings.attack_special.by_weapon). Each is its own clip (one segment, the same style + physics pass).
    # katana: a high guard held while K is held (stance3d: the clip stands on pb_body.stance[clip]), lowered on release;
    # a parried hit plays attack_special_counter (the turn, a passing cut into a low zanshin, the flourish back up).
    "sp_katana": {"segments": [(K, KGUARD, "katana", 0.00, 0.83, "attack_special")], "span": 0.30, "nowindup": (0,),
                  "stance": (0.10, 0.45)},
    "sp_counter": {"segments": [(K, KPCR, "katana", 0.10, 2.55, "attack_special_counter")], "span": 0.30},
    # nodachi: the rising cut that launches, the body following the blade up (pb_body.rise: the hips' lift becomes the
    # fighter's real altitude in V3, so he is airborne beside the launched target when the clip ends: the jump chase)
    "sp_nodachi": {"segments": [(N, NUP, "nodachi", 0.00, 0.72, "attack_special_nodachi")], "span": 0.30, "rise": True},
    # greatsword: from the shoulder rest (N5's ending), a full spin sweep at waist height that throws the drag wave
    "sp_greatsword": {"segments": [(G, GSWEEP, "greatsword", 0.00, 1.60, "attack_special_greatsword")], "span": 0.30},
}

# locomotion of its own (V3 drops the shared body's idle / run for a character with clips): (pack, clip, t0, loop end
# searched in [t1a, t1b]); the loop closes on the frame most like the first one, then blends into it
LOCO = {
    "idle": (N, "01_Idle__02_Idle_Combat__AS_Idle_Combat_Seq", 0.0, (2.6, 4.2)),
    "run": (N, "04_Run__02_Run_Combat__01_Run_Combat_F_0__02_IP__AS_Run_Combat_Loop_F_0_Seq", 0.0, None),
}

# style pass (v2): what the pack mocap lacked next to the references (measured: 25-35 % of frames near-still, torso
# lean 17-32 deg mean, swaps that pop)
STILL_V = 1.2            # m/s mean joint speed under which a frame counts as slow
STILL_SPEED = 1.8        # slow frames play this much faster (dead time cut; holds keep drifting, never freeze)
SNAP_IN = (8, 1.35)      # the last N frames into a strike play this much faster (snap)
FOLLOW = (6, 0.80)       # the first N frames after it this much slower (the cut lingers)
CRUNCH = 20.0            # deg, chest pitched into each strike (Spine1 + Spine2)
COIL = (9, 12.0, 10.0)   # frames before a strike, deg chest coiled back (wind-up) / deg whipped through on the hit
TWIRL = (6, 9, 360.0)
# v3 (Daniel 2026-12-05: "do the N1 draw and the deeper lunges")
DRAW_ACT = "attack_normal"   # the iai draw: coil held longer, then the arc pushed wider (exaggerate)
DRAW_COIL = (20, 0.70)   # the N frames before the snap play this slow: a held, quivering coil (Severian)
DRAW_PUSH = (12, 14, 1.3, ("RightShoulder", "RightArm", "Spine1", "Spine2"))
DRAW_ARC = (3, 0.6, 3, 0.6)   # the draw: N frames into the strike this slow (the arc reads), N after it this slow
#                               (the pack holds full extension 2-3 frames: held ~0.15 s here, "the cut lingers")
#            frames before / after the strike, how much further each bone turns from the coil pose, bones
LUNGE = (0.22, 9.0, 0.44, 0.22)   # strike lunge: hips drop (m), envelope sigma (frames), never below (m), feet planted under (m)    # swap twirl: frames before / after the swap frame, degrees spun about the forearm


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
def features_t(rig, P):
    """FEAT joints relative to the hips on the ground, in the TARGET frame (world +Z = toward the target): unlike
    features() this sees which way the body faces, so a seam keeps the string on one target line (v3)."""
    hp = P[rig.i("Hips")]
    return np.array([P[rig.i(n)] - np.array([hp[0], 0, hp[2]]) for n in FEAT])


def seam(rig, A, B, a_lo, a_hi, b_lo, b_hi):
    """best (fa, fb) frame pair: A frame in [a_lo, a_hi], B frame in [b_lo, b_hi] (both in the target frame)."""
    fa_all = [world_of(rig, p)[1] for p in A]
    fb_all = [world_of(rig, p)[1] for p in B]
    FA = [features_t(rig, P) for P in fa_all]
    FB = [features_t(rig, P) for P in fb_all]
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


ACT_YAW = {}             # action -> world yaw of its target line (the +Z of the pack clip that opens it)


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
        if cur is None:                                  # the pack's own +Z = toward the target: kept (v3), only moved
            P0 = world_of(rig, poses[f0])[1]
            hp = P0[rig.i("Hips")]
            poses = [move_pose(rig, p, 0.0, (hp[0], hp[2]), (-hp[0], -hp[2])) for p in poses]
            ACT_YAW.setdefault(act, 0.0)
            n = int(round(spec.get("coil", 0) * FPS))
            if n:                                        # the string opens on a held coil: the same pose sinking 4 cm
                hold = []
                for k in range(n):
                    u = (k + 1) / float(n)
                    got = leg_ik(rig, poses[f0][0], poses[f0][1], 0.04 * u * u * (3 - 2 * u))
                    hold.append(got if got else poses[f0])
                poses = poses[:f0] + hold + poses[f0:]
                f1 += n
            cur = {"poses": poses, "f0": f0, "f1": f1, "wpn": wpn, "act": act}
            continue
        A = cur["poses"]
        a_hi = min(len(A) - 1, cur["f1"] + span)        # past the end: A holds its last pose in the fade
        a_lo = max(cur["f0"] + 1, cur["f1"] - span)
        pkA, _ = hits_of(rig, A[cur["f0"]:cur["f1"] + 1])    # A keeps its follow-through: leave it >= FOLLOW_T after its last strike
        if pkA:
            a_lo = max(a_lo, min(a_hi - 1, cur["f0"] + pkA[-1] + int(FOLLOW_T * FPS)))
        pkB, _ = hits_of(rig, poses[f0:f1 + 1]) if si not in spec.get("nowindup", ()) else ([], None)
        # B must keep a wind-up: enter it >= WINDUP before its strike
        b_hi = f0 + span if not pkB else max(f0 + 2, min(f0 + span, f0 + pkB[0] - int(WINDUP * FPS)))
        d, fa, fb = seam(rig, A, poses, a_lo, a_hi, f0, b_hi)
        xf = int(round(min(0.26, max(XFADE, 0.10 + 0.012 * d)) * FPS))   # a bigger pose gap blends longer
        # emit A up to the seam
        for f in range(cur["f0"], fa):
            out.append((A[f], cur["wpn"], cur["act"]))
        # align B at fb onto A at fa
        PA = world_of(rig, A[fa])[1]
        PB = world_of(rig, poses[fb])[1]
        dy = 0.0                                         # one target line for the whole string: B keeps its pack +Z
        hb = PB[rig.i("Hips")]
        ha = PA[rig.i("Hips")]
        moved = [move_pose(rig, p, dy, (hb[0], hb[2]), (ha[0] - hb[0], ha[2] - hb[2])) for p in poses]
        if act not in ACT_YAW:                            # this segment's target line (its pack +Z) after the turn
            ACT_YAW[act] = dy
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


def rodrigues(axis, deg):
    a = np.asarray(axis, float)
    a = a / max(1e-9, np.linalg.norm(a))
    t = math.radians(deg)
    K_ = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + math.sin(t) * K_ + (1 - math.cos(t)) * K_ @ K_


def joint_speed(rig, out):
    """mean speed (m/s) of hands / feet / head / elbows / knees in the hips' heading frame + the hips' own speed."""
    F, H = [], []
    for p in out:
        P = world_of(rig, p[0])[1]
        F.append(features(rig, P)[:-1])
        H.append(P[rig.i("Hips")])
    F, H = np.array(F), np.array(H)
    v = np.r_[0, np.linalg.norm(np.diff(F, axis=0), axis=2).mean(1) * FPS]
    vh = np.r_[0, np.linalg.norm(np.diff(H, axis=0), axis=1) * FPS]
    v = np.maximum(v, 0.5 * vh)
    v[0] = v[1] if len(v) > 1 else 0
    return v


def warp(rig, out):
    """retime the whole string: dead time cut (slow frames faster), snap into every strike, the cut lingers after it.
    Frames are re-sampled on the 60 fps grid (bones slerped between the two nearest source frames)."""
    v = joint_speed(rig, out)
    pk, _ = hits_of(rig, [o[0] for o in out])
    sp = 1.0 + (STILL_SPEED - 1.0) * np.clip(1.0 - v / STILL_V, 0.0, 1.0)
    for h in pk:
        sp[max(0, h - SNAP_IN[0]):h] *= SNAP_IN[1]
        sp[h:h + FOLLOW[0]] *= FOLLOW[1]
    h0 = next((h for h in pk if out[h][2] == DRAW_ACT), None)
    if h0 is not None:                                   # the iai coil lingers before the draw
        sp[max(0, h0 - SNAP_IN[0] - DRAW_COIL[0]):max(0, h0 - SNAP_IN[0])] = DRAW_COIL[1]
        sp[max(0, h0 - DRAW_ARC[0]):h0] = DRAW_ARC[1]
        sp[h0:h0 + DRAW_ARC[2]] = DRAW_ARC[3]
    sp = np.convolve(np.r_[sp[:2], sp, sp[-2:]], np.ones(5) / 5, mode="valid")
    tau = np.r_[0, np.cumsum(1.0 / sp[:-1])]                   # output frame index of each source frame
    res = []
    for k in range(int(math.floor(tau[-1])) + 1):
        i = int(np.clip(np.searchsorted(tau, k, side="right") - 1, 0, len(out) - 1))
        j = min(i + 1, len(out) - 1)
        u = 0.0 if j == i else (k - tau[i]) / max(1e-9, tau[j] - tau[i])
        base = out[i] if u < 0.5 else out[j]
        res.append((blend(rig, out[i][0], out[j][0], u), base[1], base[2]))
    return res


def qpow(q, k):
    """quaternion q (x, y, z, w) raised to k: the same turn, k times as far."""
    q = np.asarray(q, float)
    if q[3] < 0:
        q = -q
    s_ = np.linalg.norm(q[:3])
    if s_ < 1e-9:
        return np.array([0.0, 0.0, 0.0, 1.0])
    ang = 2 * math.atan2(s_, q[3]) * k
    return np.r_[q[:3] / s_ * math.sin(ang / 2), math.cos(ang / 2)]


def qmul(a, b):
    x1, y1, z1, w1 = a
    x2, y2, z2, w2 = b
    return np.array([w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
                     w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2])


def exaggerate(rig, out):
    """the iai draw pushed wider (animation "push"): from the coil pose, each listed bone turns DRAW_PUSH[2] times as far
    through the strike, easing in from the coil and back out after the follow-through (continuous at both ends)."""
    pk, _ = hits_of(rig, [o[0] for o in out])
    h0 = next((h for h in pk if out[h][2] == DRAW_ACT), None)
    if h0 is None:
        return out
    a, b, K_, bones = DRAW_PUSH
    f0, f1 = max(0, h0 - a), min(len(out) - 1, h0 + b)
    ref = out[f0][0][0]
    idx = [rig.i(n) for n in bones]
    res = list(out)
    for f in range(f0 + 1, f1):
        u = (f - f0) / float(f1 - f0)
        k = 1.0 + (K_ - 1.0) * math.sin(math.pi * u) ** 0.7          # peaks round the strike, 1 at both ends
        local = dict(out[f][0][0])
        for i in idx:
            q0 = r.m2q(ref.get(i, rig.R[i]))
            q1 = r.m2q(local.get(i, rig.R[i]))
            q0i = np.r_[-q0[:3], q0[3]]
            local[i] = r.q2m(qmul(q0, qpow(qmul(q0i, q1), k)))
        res[f] = ((local, out[f][0][1]), out[f][1], out[f][2])
    return res


def leg_ik(rig, local, hips_t, drop):
    """lower the hips by `drop` m with both feet left where they are (two-bone IK, knee in its own bend plane, foot
    keeps its world turn). Returns (local, hips_t) or None if a leg cannot reach."""
    hi = rig.i("Hips")
    W, P = world_of(rig, (local, hips_t))
    Wp = rig.restW[rig.parent[hi]]
    new_t = hips_t + Wp.T @ np.array([0.0, -drop, 0.0])
    out = dict(local)
    for side in ("Right", "Left"):
        u_, l_, f_ = rig.i(side + "UpLeg"), rig.i(side + "Leg"), rig.i(side + "Foot")
        H, Kn, A = P[u_], P[l_], P[f_]
        H2 = H - np.array([0.0, drop, 0.0])
        l1, l2 = np.linalg.norm(Kn - H), np.linalg.norm(A - Kn)
        d = np.linalg.norm(A - H2)
        if d > l1 + l2 - 1e-3 or d < abs(l1 - l2) + 0.05:
            return None
        uu = (A - H2) / d
        pole = Kn - H2
        v = pole - np.dot(pole, uu) * uu
        if np.linalg.norm(v) < 0.08 * l1:                # leg (near) straight: its bend plane is undefined -> the knee
            hd = heading(rig, P)                           # points the way the body faces, as a knee does
            fw = np.array([math.sin(hd), 0.0, math.cos(hd)])
            v = fw - np.dot(fw, uu) * uu
            if np.linalg.norm(v) < 1e-6:
                return None
        v /= np.linalg.norm(v)
        al = math.acos(np.clip((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1))
        K2 = H2 + l1 * (math.cos(al) * uu + math.sin(al) * v)
        n0 = np.cross(Kn - H, A - Kn)                     # the knee's bend plane, kept: thigh direction AND plane aligned
        n1 = np.cross(K2 - H2, A - K2)
        if np.linalg.norm(n0) > 1e-4 and np.linalg.norm(n1) > 1e-4:
            if np.dot(n0, n1) < 0:
                n1 = -n1
            def frame(t_, n_):
                t_ = t_ / np.linalg.norm(t_)
                n_ = n_ - np.dot(n_, t_) * t_
                n_ = n_ / np.linalg.norm(n_)
                return np.column_stack([t_, n_, np.cross(t_, n_)])
            R1 = frame(K2 - H2, n1) @ frame(Kn - H, n0).T
        else:
            R1 = r.rot_between(Kn - H, K2 - H2)
        Wu = R1 @ W[u_]
        out[u_] = W[rig.parent[u_]].T @ Wu
        R2 = r.rot_between(R1 @ (A - Kn), A - K2)
        Wl = R2 @ R1 @ W[l_]
        out[l_] = Wu.T @ Wl
        out[f_] = Wl.T @ W[f_]
    return out, new_t


def deepen(rig, out):
    """deeper lunges (references: hips near the floor on the strikes): round every grounded strike the hips sink up to
    LUNGE[0] m (Gaussian, LUNGE[1] frames), never below LUNGE[2] m, feet kept planted by leg IK."""
    pk, _ = hits_of(rig, [o[0] for o in out])
    f = np.arange(len(out))[:, None]
    env = np.clip(np.exp(-((f - np.array(pk)[None, :]) / LUNGE[1]) ** 2).sum(1), 0, 1) if pk else np.zeros(len(out))
    reach = np.zeros(len(out))                           # a held lunge sinks too: how far the blade is out from the hips
    for k, (pose, w, a) in enumerate(out):
        P = world_of(rig, pose)[1]
        d_ = P[rig.i("WeaponTip_R")] - P[rig.i("Hips")]
        reach[k] = math.hypot(d_[0], d_[2])
    ext = np.clip((reach - 1.0) / 0.4, 0, 1)
    ext = ext * ext * (3 - 2 * ext)
    ext = np.convolve(np.r_[ext[:4], ext, ext[-4:]], np.ones(9) / 9, mode="valid")
    env = np.maximum(env, ext)
    res = list(out)
    for k, (pose, w, a) in enumerate(out):
        if env[k] < 0.03:
            continue
        P = world_of(rig, pose)[1]
        hy = P[rig.i("Hips")][1]
        feet = max(P[rig.i("RightFoot")][1], P[rig.i("LeftFoot")][1])
        if feet > LUNGE[3]:                                # airborne / a foot up: no lunge
            continue
        drop = min(LUNGE[0] * env[k], max(0.0, hy - LUNGE[2]))
        for _ in range(4):                                 # a leg that can't reach: try less
            if drop < 0.01:
                break
            got = leg_ik(rig, pose[0], pose[1], drop)
            if got:
                res[k] = (got, w, a)
                break
            drop *= 0.6
    return res


def accent(rig, out):
    """line of action on the strikes: the chest coils back before each strike, then crunches forward + whips through
    on it (hip-shoulder separation, v3-animation "Attitude"); Gaussian envelopes, spread over Spine1 + Spine2."""
    pk, _ = hits_of(rig, [o[0] for o in out])
    if not pk:
        return out
    f = np.arange(len(out))[:, None]
    h = np.array(pk)[None, :]
    e_hit = np.exp(-((f - h) / 5.0) ** 2).sum(1)
    e_wind = np.exp(-((f - (h - COIL[0])) / 5.0) ** 2).sum(1)
    s1, s2 = rig.i("Spine1"), rig.i("Spine2")
    up = np.array([0.0, 1.0, 0.0])
    res = []
    for k, (pose, w, a) in enumerate(out):
        pitch = CRUNCH * min(1.0, e_hit[k])
        yaw = -COIL[1] * min(1.0, e_wind[k]) + COIL[2] * min(1.0, e_hit[k])
        if abs(pitch) < 0.2 and abs(yaw) < 0.2:
            res.append((pose, w, a))
            continue
        W, P = world_of(rig, pose)
        fwd = np.array([math.sin(heading(rig, P)), 0.0, math.cos(heading(rig, P))])
        R = rodrigues(up, yaw / 2) @ rodrigues(np.cross(up, fwd), pitch / 2)
        local = dict(pose[0])
        Wp1 = W[rig.parent[s1]]
        local[s1] = Wp1.T @ R @ Wp1 @ local.get(s1, rig.R[s1])
        W1 = Wp1 @ local[s1]                                  # Spine1's new world rotation
        Wp2 = W1 if rig.parent[s2] == s1 else W[rig.parent[s2]]
        local[s2] = Wp2.T @ R @ Wp2 @ local.get(s2, rig.R[s2])
        res.append(((local, pose[1]), w, a))
    return res


def twirl(rig, poses, k2, sign=1):
    """the weapon spun once round the forearm through the swap frame k2 (the new weapon appears mid-spin)."""
    wi, hi, fi = rig.i("Weapon_R"), rig.i("RightHand"), rig.i("RightForeArm")
    a, b = TWIRL[0], TWIRL[1]
    for k in range(max(1, k2 - a), min(len(poses) - 1, k2 + b + 1)):
        u = (k - (k2 - a)) / float(a + b)
        u = u * u * (3 - 2 * u)
        W, P = world_of(rig, poses[k])
        arm = P[hi] - P[fi]
        ax = W[hi].T @ arm                                    # forearm direction in the hand's frame
        local = dict(poses[k][0])
        local[wi] = rodrigues(ax, sign * TWIRL[2] * u) @ local.get(wi, rig.R[wi])
        poses[k] = (local, poses[k][1])


def blade_hits(rig, pose, wpn, margin=0.015):
    """(part, closest point on part, closest point on blade) for every body part the blade passes through
    (anim_audit's capsules, the drawn weapon's own length, the grip end skipped)."""
    from anim_audit import segdist  # noqa
    W, P = world_of(rig, pose)
    if wpn not in WSET:                                  # empty hand (the ultimate's summon): nothing to cut with
        return [], W, P, np.array([0.0, 1.0, 0.0])
    g = lambda n: P[rig.i(n)]
    h, t = g("Weapon_R"), g("WeaponTip_R")
    d = (t - h) / max(1e-9, np.linalg.norm(t - h))
    L = WSET[wpn]["len"] + 0.08
    a, b = h + d * 0.25 * L, h + d * L
    parts = {"torso": (g("Spine"), g("Neck"), .11), "head": (g("Head"), g("HeadTop_End"), .10),
             "thigh R": (g("RightUpLeg"), g("RightLeg"), .08), "thigh L": (g("LeftUpLeg"), g("LeftLeg"), .08)}
    out = []
    for nm, (p, q, rad) in parts.items():
        if segdist(a, b, p, q) < rad + margin:
            best = None                                     # closest pair, sampled
            for u in np.linspace(0, 1, 11):
                x = a + (b - a) * u
                for v in np.linspace(0, 1, 7):
                    y = p + (q - p) * v
                    dd = np.linalg.norm(x - y)
                    if best is None or dd < best[0]:
                        best = (dd, y, x)
            out.append((nm, best[1], best[2]))
    return out, W, P, d


def place_swaps(rig, out):
    """each weapon change moves to the fastest blade frame <= SWAP_WIN after its seam, and the weapon is twirled
    through it (the direction that does not cut through the body)."""
    _, sp = hits_of(rig, [o[0] for o in out])
    seams = [k for k in range(1, len(out)) if out[k][1] != out[k - 1][1]]
    for k in seams:
        old = out[k - 1][1]
        win = range(k, min(len(sp), k + int(SWAP_WIN * FPS)))
        k2 = max(win, key=lambda i: sp[i]) if len(win) else k
        for i in range(k, k2):
            out[i] = (out[i][0], old, out[i][2])
        best = None
        for sign in (1, -1):
            trial = [o[0] for o in out]
            twirl(rig, trial, k2, sign)
            n = sum(len(blade_hits(rig, trial[i], out[i][1])[0]) for i in range(max(0, k2 - TWIRL[0]), min(len(out), k2 + TWIRL[1] + 1)))
            if best is None or n < best[0]:
                best = (n, trial)
        for i in range(len(out)):
            out[i] = (best[1][i], out[i][1], out[i][2])
    return out


KEEP = set()             # global frames clean() fixed: always kept as key poses


def clean(rig, out):
    """physics clean-up after the stitch / style passes (v3-animation review questions):
    - knees / elbows never bend backward (the flex about their hinge is clamped to the mocap range);
    - the blade never passes through the body (turned out of the body about the hand, smoothed in time);
    - no foot through the floor (the hips lifted, smoothed)."""
    import anim_audit
    A = anim_audit.Auditor()
    n = len(out)
    poses = [o[0] for o in out]
    # 1) hinges
    for k in range(n):
        local = dict(poses[k][0])
        for b in anim_audit.HINGES:
            i = rig.i(b)
            lo = A.flex[b][0] + 3
            for _ in range(8):                               # the swing is not a pure hinge turn: iterate
                D = rig.R[i].T @ local.get(i, rig.R[i])
                flex = math.degrees(np.dot(A.swing(D, A.axis[b]), A.hinge[b]))
                if flex >= lo - 0.5:
                    break
                local[i] = rig.R[i] @ rodrigues(A.hinge[b], lo - flex) @ D
                KEEP.add(k)                                  # kept as a key: a tween between keys could bend it back
        poses[k] = (local, poses[k][1])
    # 2) blade clearance: per frame the smallest turn of the weapon (about the hand) that clears the body
    wi, hi_ = rig.i("Weapon_R"), rig.i("RightHand")
    rv = np.zeros((n, 3))
    for k in range(n):
        hits, W, P, d = blade_hits(rig, poses[k], out[k][1])
        if not hits:
            continue
        away = sum((x - y) / max(1e-6, np.linalg.norm(x - y)) for _, y, x in hits)
        ax = np.cross(d, away)
        if np.linalg.norm(ax) < 1e-6:
            continue
        for ang in range(6, 91, 6):
            Rw = rodrigues(ax, ang)
            Rl = W[hi_].T @ Rw @ W[hi_]
            local = dict(poses[k][0])
            local[wi] = Rl @ local.get(wi, rig.R[wi])
            if not blade_hits(rig, (local, poses[k][1]), out[k][1], margin=0.05)[0]:
                rv[k] = r.unit(W[hi_].T @ ax) * math.radians(ang)
                break
    if np.any(rv):
        mag = np.linalg.norm(rv, axis=1)
        dil = rv.copy()
        for k in range(n):                                    # hold the strongest turn round each frame, then ease
            lo, hi2 = max(0, k - 4), min(n, k + 5)
            j = lo + int(np.argmax(mag[lo:hi2]))
            dil[k] = rv[j] * (1.0 if mag[j] > 0 else 0)
        ker = np.array([1, 2, 3, 2, 1], float)
        ker /= ker.sum()
        sm = np.array([np.convolve(np.r_[dil[:2, c], dil[:, c], dil[-2:, c]], ker, mode="valid") for c in range(3)]).T
        sm = np.where(np.linalg.norm(sm, axis=1)[:, None] >= mag[:, None], sm, rv)
        for k in range(n):
            a = np.linalg.norm(sm[k])
            if a > 1e-4:
                if np.linalg.norm(rv[k]) > 0:
                    KEEP.add(k)                              # the turned frames stay key poses
                local = dict(poses[k][0])
                local[wi] = rodrigues(sm[k] / a, math.degrees(a)) @ local.get(wi, rig.R[wi])
                poses[k] = (local, poses[k][1])
    # 2b) whatever still cuts the body after the smoothing: fixed on its own (the same search, from that frame)
    for k in range(n):
        for _ in range(3):
            hits, W, P, d = blade_hits(rig, poses[k], out[k][1], margin=0.02)
            if not hits:
                break
            away = sum((x - y) / max(1e-6, np.linalg.norm(x - y)) for _, y, x in hits)
            ax = np.cross(d, away)
            if np.linalg.norm(ax) < 1e-6:
                break
            for ang in range(4, 91, 4):
                local = dict(poses[k][0])
                local[wi] = (W[hi_].T @ rodrigues(ax, ang) @ W[hi_]) @ local.get(wi, rig.R[wi])
                if not blade_hits(rig, (local, poses[k][1]), out[k][1], margin=0.04)[0]:
                    break
            poses[k] = (local, poses[k][1])
            KEEP.add(k)
    # 3) ground
    lift = np.zeros(n)
    for k in range(n):
        P = world_of(rig, poses[k])[1]
        lift[k] = max(0.0, rig.rest_low - r.lowest_point(rig, P))
    if np.any(lift > 0.005):
        dil = np.array([lift[max(0, k - 3):k + 4].max() for k in range(n)])
        ker = np.array([1, 2, 3, 2, 1], float) / 9
        sm = np.maximum(lift, np.convolve(np.r_[dil[:2], dil, dil[-2:]], ker, mode="valid"))
        hi = rig.i("Hips")
        Wp = rig.restW[rig.parent[hi]]
        for k in range(n):
            if sm[k] > 1e-4:
                poses[k] = (poses[k][0], poses[k][1] + Wp.T @ np.array([0.0, sm[k], 0.0]))
    return [(poses[k], out[k][1], out[k][2]) for k in range(n)]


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
        hp = P0[rig.i("Hips")]
        h0 = ACT_YAW.get(act, heading(rig, P0))         # faced by its target line, not its hips (a side-on iai coil)
        c["poses"] = [move_pose(rig, p, -h0, (hp[0], hp[2]), (-hp[0], -hp[2])) for p in c["poses"]]
        c["times"] = [k / FPS for k in range(len(c["poses"]))]
        sw = [[0.0, c["wpn"][0]]]
        for k in range(1, len(c["wpn"])):
            if c["wpn"][k] != c["wpn"][k - 1]:
                sw.append([round(k / FPS, 3), c["wpn"][k]])
        c["swaps"] = sw
    return clips, order


# ULTIMATE (Daniel 2026-12-05): the approved previz version D "Daniel's mix" (previz/previz.py VERSIONS["D_mix"]),
# stitched there, then the same style + physics pass as the strings here. The clip is baked IN PLACE (hips ground path
# and lift above the floor taken out) and its movement is kept as pb_body.track3d.ultimate, which V3 (ult3d.js) lays
# out between where he starts and where the target stands: before the katana flash the path hangs off the start, after
# it off the target (the flash slides across whatever the gap is, up to the 14 m trigger range).
ULT = "D_mix"
ULT_ACT = "ultimate"
# per segment (label prefix): weapon, damage per stroke, knockback, kb elevation (deg); the main target is held in the
# air by ult3d.js (no knockback on it), the rest of the enemies a slash catches are thrown as usual
ULT_DMG = (("FLASH", "katana", 120, 14, 0), ("turn left", "nodachi", 60, 15, 62), ("NODACHI: blink pass", "nodachi", 45, 8, 0),
           ("blink pass", "nodachi", 45, 8, 0), ("EXPLOSIVE", "greatsword", 140, 20, -40))
ULT_BURST = {"damage": 220, "radius_m": 2.4}     # every cut opens at once, 1 s after the dive (main target + anyone near it)
ULT_HOLD_UP = 2.6                                # m, the target's height once knocked up
# step 2 FX (Daniel 2026-12-05): the 3 swords are summoned as light blades (his Kingdom Hearts keyblade reference: a
# glint, a white-hot bar of light with a yellow-tinted edge, the sword forms inside it, glints run along it) and float
# behind his right shoulder (katana left, greatsword middle, nodachi right); every swap forms the new one in his hand the
# same way. (summon start s, weapon) in the order they appear
ULT_SUMMON = ((0.08, "katana"), (0.30, "greatsword"), (0.52, "nodachi"))


def ult_shots(at, flash0, up_hit, blinks, dive_hit, burst_t, end_t):
    """camera shots keyed to the beats (ACTCAM settings, v3/js/actcam.js; played in turn by ult3d.js)."""
    def shot(t0, t1, **o):
        c = {"enabled": True, "priority": "always", "in_ms": 160, "out_ms": 320, "hold_ms": 0,
             "length_ms": int(round((t1 - t0) * 1000))}
        c.update(o)
        return [round(t0, 3), c]
    return [
        shot(0.0, flash0 - 0.18, pivot="fighter", angle_deg=150, dist_m=3.4, height_m=0.5, side_m=0.4, look="fighter",
             look_h_m=1.45, fov=52, push_pct=18),                                   # summon: low hero angle
        shot(flash0 - 0.18, up_hit - 0.3, pivot="mid", angle_deg=90, dist_m=7.5, height_m=0.9, side_m=0, look="mid",
             look_h_m=1.0, fov=48),                                                 # the flash cut, side on
        shot(up_hit - 0.3, blinks[0], pivot="target", angle_deg=210, dist_m=4.2, height_m=0.4, side_m=0, look="target",
             look_h_m=2.2, fov=56, rise_m=1.6),                                     # the knock-up, looking up
        shot(blinks[0], blinks[-1], pivot="target", angle_deg=60, dist_m=8.5, height_m=3.2, side_m=0, look="target",
             look_h_m=1.0, fov=50, orbit_dps=38),                                   # the blink passes, orbiting it
        shot(blinks[-1], dive_hit - 0.05, pivot="target", angle_deg=100, dist_m=5.2, height_m=0.3, side_m=0,
             look="fighter", look_h_m=0.9, fov=58),                                 # hanging over it, from below
        shot(dive_hit - 0.05, burst_t - 0.12, pivot="fighter", angle_deg=105, dist_m=6.2, height_m=1.0, side_m=0,
             look="fighter", look_h_m=0.9, fov=50, shake=0.8, shake_at_ms=60, crash_pct=14, crash_at_ms=60),   # the dive + crater
        shot(burst_t - 0.12, burst_t + 0.95, pivot="target", angle_deg=165, dist_m=7.0, height_m=1.6, side_m=0,
             look="target", look_h_m=1.2, fov=52),                                  # the burst
        shot(burst_t + 0.95, end_t, pivot="fighter", angle_deg=140, dist_m=3.6, height_m=1.3, side_m=0.2,
             look="fighter", look_h_m=1.4, fov=46, push_pct=10),                    # greatsword on the shoulder
    ]


def ult_clip(rig):
    """-> (times, poses, weapons, track3d, hit times, swaps): the ultimate, in place, + its movement / beats."""
    sys.path.insert(0, os.path.join(HERE, "previz"))
    import previz  # noqa
    st = previz.stitch(ULT, rig)
    out = [(o[0], o[1] or "none", ULT_ACT) for o in st["out"]]
    KEEP.clear()
    out = clean(rig, deepen(rig, accent(rig, out)))
    n = len(out)
    hi = rig.i("Hips")
    H = np.array([world_of(rig, o[0])[1][hi] for o in out])
    alt = np.array([max(0.0, r.lowest_point(rig, world_of(rig, o[0])[1]) - rig.rest_low) for o in out])
    poses = [previz.shift(rig, o[0], -(H[k][0] - H[0][0]), -(H[k][2] - H[0][2]), -alt[k]) for k, o in enumerate(out)]
    wpn = [o[1] for o in out]
    segs = st["segs"]
    seg_at = lambda lab: next(i for i, s_ in enumerate(segs) if s_["lab"] == lab)
    phases = []
    for t, si in st["hits"]:
        lab = segs[si]["lab"]
        m = next((d for d in ULT_DMG if lab.startswith(d[0])), None)
        if m:
            phases.append({"t0": round(t - 0.16, 3), "t1": round(t + 0.24, 3), "weapon": m[1], "damage": m[2],
                           "knockback": m[3], "elev": m[4], "hit": t})
    blinks = [round(st["labels"][k][0], 3) for k, s_ in enumerate(segs) if s_.get("place")]
    burst_t = st["at"]("EXPLOSIVE dive slash straight down", "h0+1.0")
    up = seg_at("turn left: katana -> light -> nodachi, backwards RISING slash (knock-up)")
    hits_up = [h[0] for h in st["hits"] if h[1] == up]
    hold = [[st["flashes"][0][0], 0.0], [hits_up[0], 0.0], [round(hits_up[0] + 0.3, 3), ULT_HOLD_UP],
            [burst_t, ULT_HOLD_UP + 0.15]]
    track = {"fps": FPS, "tx": round(float(-H[0][0]), 3), "tz": round(float(previz.TZ - H[0][2]), 3),
             "x": [round(float(v), 3) for v in H[:, 0] - H[0][0]], "z": [round(float(v), 3) for v in H[:, 2] - H[0][2]],
             "alt": [round(float(v), 3) for v in alt], "flash": st["flashes"][0], "blinks": blinks, "phases": phases,
             "hold": {"keys": hold, "release": burst_t}, "burst": dict(ULT_BURST, t=burst_t),
             "range_m": 14}
    dive = seg_at("EXPLOSIVE dive slash straight down")
    dive_hit = [h[0] for h in st["hits"] if h[1] == dive][0]
    land = next((k / FPS for k in range(int(dive_hit * FPS), n) if alt[k] < 0.03), dive_hit)
    sw0 = [[round(k / FPS, 3), out[k][1]] for k in range(1, n) if out[k][1] != out[k - 1][1]]
    track.update({"flashes": st["flashes"], "summon": [list(x) for x in ULT_SUMMON], "draws": sw0,
                  "dive": {"hit": dive_hit, "land": round(land, 3)},
                  "shots": ult_shots(st["at"], st["flashes"][0][0], hits_up[0], blinks, dive_hit, burst_t, (n - 1) / FPS)})
    times = [k / FPS for k in range(n)]
    sw = [[0.0, wpn[0]]]
    for k in range(1, n):
        if wpn[k] != wpn[k - 1]:
            sw.append([round(k / FPS, 3), wpn[k]])
    pk = [int(round(h[0] * FPS)) for h in st["hits"]]
    must = sorted(set(pk + list(KEEP) + [int(round(s_[0] * FPS)) for s_ in sw] +
                      [f for b in blinks for f in (int(round(b * FPS)) - 1, int(round(b * FPS)))]))
    must = [f for f in must if 0 <= f < n]
    for _ in range(4):                                   # the tween between keys must stay clean too
        tt, pp, ee = kr.reduce(rig, times, poses, tol_body=TOL[0], tol_tip=TOL[1], must=must)
        _, dense = kr.resample(rig, tt, pp, ee)
        bad = [f for f in range(min(len(dense), n)) if blade_hits(rig, dense[f], wpn[f], margin=0.015)[0]]
        if not bad:
            break
        must = sorted(set(must + bad))
    return (tt, pp, ee), poses, wpn, track, [round(h[0], 3) for h in st["hits"]], sw


def build(sheet_dir=None):
    bj, bb = r.read_glb(r.BODY)
    rig = r.Rig(bj, bb)
    new_clips, swaps, hits, report, stance, rise = {}, {}, {}, {}, {}, []
    for sname, spec in STRINGS.items():
        KEEP.clear()                                     # frame numbers are per string
        out, marks = build_string(rig, spec)
        out = clean(rig, place_swaps(rig, deepen(rig, accent(rig, exaggerate(rig, warp(rig, out))))))
        clips, order = split(rig, out)
        report[sname] = {"frames": len(out), "seams": [m[2] for m in marks]}
        for act in order:
            c = clips[act]
            pk, _ = hits_of(rig, c["poses"])
            hits[act] = [round(k / FPS, 3) for k in pk]
            swaps[act] = c["swaps"]
            off = c["start"] - (1 if c["start"] > 0 else 0)
            keep = [g - off for g in KEEP if 0 <= g - off < len(c["poses"])]
            must = pk + keep + [int(round(s[0] * FPS)) for s in c["swaps"]]
            if spec.get("stance"):                       # the guard frame: the calmest frame in the window, kept as a key
                sp_ = joint_speed(rig, [(p, None, None) for p in c["poses"]])
                lo_, hi_ = (int(round(x * FPS)) for x in spec["stance"])
                lo_, hi_ = min(lo_, len(sp_) - 2), min(hi_, len(sp_) - 1)
                kf = min(range(lo_, hi_ + 1), key=lambda i: sp_[i])
                stance[act] = round(kf / FPS, 3)
                must = must + [kf]
            if spec.get("rise"):
                rise.append(act)
            for _ in range(4):                               # the tween between keys must stay clean too
                tt, pp, ee = kr.reduce(rig, c["times"], c["poses"], tol_body=TOL[0], tol_tip=TOL[1], must=must)
                _, dense = kr.resample(rig, tt, pp, ee)
                bad = [f for f in range(min(len(dense), len(c["poses"])))
                       if blade_hits(rig, dense[f], c["wpn"][f], margin=0.015)[0]]
                if not bad:
                    break
                must = sorted(set(must + bad))
            new_clips[act] = (tt, pp, ee)
            report[sname][act] = {"len": round(c["times"][-1], 2), "keys": len(tt), "hits": hits[act],
                                  "swaps": swaps[act]}
            if sheet_dir:
                sheet(rig, act, c, os.path.join(sheet_dir, act + ".png"), pk)
    uc, _, _, track, uh, usw = ult_clip(rig)
    new_clips[ULT_ACT], hits[ULT_ACT], swaps[ULT_ACT] = uc, uh, usw
    report[ULT_ACT] = {"len": round(len(track["x"]) / FPS, 2), "keys": len(uc[0]), "hits": uh, "swaps": usw,
                       "phases": track["phases"], "blinks": track["blinks"]}
    pk_ = Pack(rig)
    for act, (pack, clip, t0, win) in LOCO.items():
        _, poses = pk_.dense(pack, clip)
        f0 = int(round(t0 * FPS))
        if win:                                          # close the loop on the most similar frame
            F0 = features(rig, world_of(rig, poses[f0])[1])
            lo, hi = int(win[0] * FPS), min(len(poses) - 1, int(win[1] * FPS))
            f1 = min(range(lo, hi + 1), key=lambda f: np.sum(FEAT_W * np.linalg.norm(features(rig, world_of(rig, poses[f])[1]) - F0, axis=1)))
        else:
            f1 = len(poses) - 1
        seq = [poses[f] for f in range(f0, f1 + 1)]
        nb = min(12, len(seq) // 4)                      # last frames ease into the first pose: seamless loop
        for k in range(nb):
            u = (k + 1) / (nb + 1)
            seq[-nb + k] = blend(rig, seq[-nb + k], seq[0], u * u * (3 - 2 * u))
        P0 = world_of(rig, seq[0])[1]
        h0, hp = heading(rig, P0), P0[rig.i("Hips")]
        seq = [move_pose(rig, p, -h0, (hp[0], hp[2]), (-hp[0], -hp[2])) for p in seq]
        hp = world_of(rig, seq[0])[1][rig.i("Hips")]
        seq = [move_pose(rig, p, 0.0, (0, 0), (-world_of(rig, p)[1][rig.i("Hips")][0] + hp[0],
                                                 -world_of(rig, p)[1][rig.i("Hips")][2] + hp[2])) for p in seq] if act == "run" else seq
        times = [k / FPS for k in range(len(seq))]
        new_clips[act] = kr.reduce(rig, times, seq, tol_body=0.012, tol_tip=0.03)   # idle sway is small: tight
        report[act] = {"len": round(times[-1], 2), "keys": len(new_clips[act][0])}
    meta = {"pb_body": {"body": "ual_swordsman", "weapons": {"R": dict(WSET["katana"]), "L": False},
                        "wset": WSET, "wrest": "katana", "swaps": swaps, "hits": hits, "anim3d": [],
                        "stance": stance, "rise": rise, "track3d": {ULT_ACT: track},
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

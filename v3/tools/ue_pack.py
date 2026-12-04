"""Unreal animation packs (.uasset) -> a Rig Forge 3D move pack (Daniel 2026-11-29: "scripted solution to convert
files to correct format then import").

Two steps, both run on the PC that has the pack (pure Python + numpy, no Blender, no Unreal Editor):

  1. convert: UModel / UEViewer (umodel.exe, https://www.gildor.org/en/projects/umodel) exports every AnimSequence of
     the pack to ActorX .psa files (+ .psk for any skeletal mesh, used as the rest skeleton when present).
  2. build:   every .psa sequence is retargeted onto the shared body (characters/ual_swordsman/ual_swordsman.glb) and
     stored as key poses (keyreduce.py) in characters/ual_swordsman/packs/<Name>.glb, same format as the Paragon hero
     packs: Rig Forge 3D lists it in the Move pack dropdown as "Pack · <Name>".

    python ue_pack.py all     <pack folder (holds the .uasset files)> [Name] [options]   (convert, then build)
    python ue_pack.py convert <pack folder> <psa folder> [--game ue4.27] [--umodel path\\to\\umodel.exe]
    python ue_pack.py build   <psa folder> <Name> [--all | --keep REGEX] [--check] [--limit N] [--out file.glb]
    python ue_pack.py info    <file.psa | file.psk>                                       (what is inside one file)

Options: --game = UModel's -game value (default ue4.27; the pack's UE5 copy needs ue5.x). --all = every clip;
default = combat only (Daniel 2026-11-29: attacks, executions, blocks, dodges, hit reactions; no walk / run / idle),
decided per clip by the folders under the pack's Animations folder (COMBAT / LOCO below). --check = worst bone
direction gap vs the source, per clip. umodel.exe is looked for at --umodel, %UMODEL%, v3/tools/umodel/umodel.exe,
then PATH.

Retarget = paragon_moves.py's (UE5 Manny) maths without Blender: each mapped body bone takes the source bone's world
rotation change from its rest, after a rest alignment that turns the body bone's rest direction (head -> mapped child)
onto the source's:  want(t) = G (srcPose(s) srcRest(s)^-1) G^T  align(t)  bodyRest(t)   (G = source frame -> body
frame). Bone lengths stay the body's; Hips follows the pelvis path scaled by the hip height ratio (root motion kept).
Skeleton = UE4 mannequin (spine_01..03, as fbx_moves.py) or UE5 Manny (spine_01..05, as paragon_moves.py), detected.

ActorX files do not say which way their quaternions turn or which axes they use, so both are DETECTED from the rest
skeleton: the variant (root / child bones conjugated or not) that gives straight legs, arms and spine in the rest
pose wins, and the frame G comes from the rest body itself (up = feet -> head, forward = foot -> ball, left = the _l
bones' side). `info` prints what was detected; `build` prints it once per skeleton.
"""
import glob
import os
import re
import shutil
import struct
import subprocess
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import retarget2d as r  # noqa: E402

OUT_DIR = os.path.join(r.CHARS, "ual_swordsman", "packs")
FPS = 60                                     # keyreduce grid
UMODEL_GAME = "ue4.27"

# ---------------------------------------------------------------- which clips (combat only by default)
# tested on the clip's folders below Animations/ (and the file name when it sits at the top), lower case
COMBAT = r"attack|atk|combo|skill|special|ultimate|execut|exeut|finish|takedown|target|victim|block|guard|parry|" \
         r"counter|deflect|dodge|evade|roll|step|dash|hit|damage|react|flinch|stagger|knock|stun|launch|air|death|" \
         r"die|dead|down|getup|get_up"
LOCO = r"walk|run|jog|sprint|idle|turn|locomot|strafe|stand|move|equip|unequip|draw|sheath|jump|fall|land|crouch"


def keep_clip(parts, keep_rx=None, everything=False):
    """parts = the clip's folders (outer first) + its name. Combat folder anywhere = keep; else a locomotion
    folder = drop; a clip with neither keeps if its name looks like combat."""
    if everything:
        return True
    low = [p.lower() for p in parts]
    if keep_rx:
        return any(re.search(keep_rx, p) for p in low)
    folders, name = low[:-1], low[-1]
    for p in folders:                                   # the outermost folder that says something decides
        if re.search(COMBAT, p):
            return True
        if re.search(LOCO, p):
            return False
    return bool(re.search(COMBAT, name)) and not re.search(LOCO, name)


def clean(s):
    """'02_Attack' -> 'Attack', 'AS_Walk_Block_Start_F_0_Seq' -> 'Walk Block Start F 0'."""
    s = re.sub(r"^\d+[_\s-]*", "", s)
    s = re.sub(r"^(AS|A|Anim|AM)_", "", s)
    s = re.sub(r"_(Seq|Anim|Sequence)$", "", s, flags=re.I)
    return s.replace("_", " ").strip() or "Other"


def clip_parts(rel, seq_name=None):
    """psa path under the export folder -> the folders below Animations/ (+ Sequence<N>/) and the clip name."""
    p = os.path.splitext(rel.replace("\\", "/"))[0].split("/")
    low = [x.lower() for x in p]
    if "animations" in low:
        p = p[low.index("animations") + 1:]
    # Sequence<N>/ (Dual Sword) and a file-format folder (Unity packs: Animations/FBX/, Humanoid/) say nothing
    while len(p) > 1 and re.match(r"^(sequence\d*|fbx|humanoid|generic)$", p[0], re.I):
        p = p[1:]
    if seq_name and clean(seq_name) != clean(p[-1]):
        p = p + [seq_name]
    return p


def clip_id(parts):
    return re.sub(r"[^A-Za-z0-9_]+", "_", "__".join(parts))[:120]


# ---------------------------------------------------------------- ActorX .psa / .psk
def _chunks(path):
    with open(path, "rb") as f:
        data = f.read()
    o, out = 0, {}
    while o + 32 <= len(data):
        cid = data[o:o + 20].split(b"\0", 1)[0].decode("latin-1")
        _, size, count = struct.unpack_from("<iii", data, o + 20)
        o += 32
        out[cid] = (size, count, data[o:o + size * count])
        o += size * count
    return out


def _bones(size, count, raw):
    """FNamedBoneBinary / VBone: name[64], flags, children, parent, quat xyzw, pos xyz, length, size xyz."""
    bones = []
    for k in range(count):
        b = raw[k * size:(k + 1) * size]
        name = b[:64].split(b"\0", 1)[0].decode("latin-1").strip()
        _, _, parent = struct.unpack_from("<Iii", b, 64)
        q = struct.unpack_from("<4f", b, 76)
        p = struct.unpack_from("<3f", b, 92)
        bones.append({"name": name, "parent": parent if k else -1, "q": np.array(q, float), "p": np.array(p, float)})
    return bones


def read_psk(path):
    ch = _chunks(path)
    key = next((k for k in ch if k.startswith("REFSKEL")), None)
    return _bones(*ch[key]) if key else None


def read_psa(path):
    """-> (bones, [{name, group, rate, frames, q (F, B, 4), p (F, B, 3)}])."""
    ch = _chunks(path)
    bones = _bones(*ch["BONENAMES"])
    B = len(bones)
    size, count, raw = ch["ANIMINFO"]
    seqs = []
    for k in range(count):
        a = raw[k * size:(k + 1) * size]
        name = a[:64].split(b"\0", 1)[0].decode("latin-1").strip()
        group = a[64:128].split(b"\0", 1)[0].decode("latin-1").strip()
        v = _animinfo(a)
        total, rate, first, n = v[0], v[6], v[8], v[9]
        seqs.append({"name": name, "group": group, "rate": rate or 30.0, "first": first, "frames": n, "bones": total})
    ksize, kcount, kraw = ch["ANIMKEYS"]
    keys = np.frombuffer(kraw, dtype="<f4").reshape(kcount, ksize // 4).astype(float)
    for s in seqs:
        blk = keys[s["first"] * B:(s["first"] + s["frames"]) * B].reshape(s["frames"], B, -1)
        s["p"], s["q"] = blk[:, :, 0:3], blk[:, :, 3:7]
    return bones, seqs


def _animinfo(a):
    # TotalBones, RootInclude, KeyCompressionStyle, KeyQuotum (int32), KeyReduction, TrackTime, AnimRate (float),
    # StartBone, FirstRawFrame, NumRawFrames (int32)
    v = struct.unpack_from("<iiiifffiii", a, 128)
    return v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9]


# ---------------------------------------------------------------- maths (batched)
def qmat(q):
    """(..., 4) xyzw -> (..., 3, 3)."""
    q = q / np.linalg.norm(q, axis=-1, keepdims=True)
    x, y, z, w = q[..., 0], q[..., 1], q[..., 2], q[..., 3]
    m = np.empty(q.shape[:-1] + (3, 3))
    m[..., 0, 0] = 1 - 2 * (y * y + z * z)
    m[..., 0, 1] = 2 * (x * y - z * w)
    m[..., 0, 2] = 2 * (x * z + y * w)
    m[..., 1, 0] = 2 * (x * y + z * w)
    m[..., 1, 1] = 1 - 2 * (x * x + z * z)
    m[..., 1, 2] = 2 * (y * z - x * w)
    m[..., 2, 0] = 2 * (x * z - y * w)
    m[..., 2, 1] = 2 * (y * z + x * w)
    m[..., 2, 2] = 1 - 2 * (x * x + y * y)
    return m


def conj(q, root, child, parents):
    q = q.copy()
    for i, par in enumerate(parents):
        if (root if par < 0 else child):
            q[..., i, :3] *= -1
    return q


def fk(parents, q, p):
    """q (..., B, 4), p (..., B, 3) local -> world rotations (..., B, 3, 3), positions (..., B, 3)."""
    R = qmat(q)
    W, P = np.empty_like(R), np.empty_like(p)
    for i, par in enumerate(parents):
        if par < 0:
            W[..., i, :, :], P[..., i, :] = R[..., i, :, :], p[..., i, :]
        else:
            W[..., i, :, :] = W[..., par, :, :] @ R[..., i, :, :]
            P[..., i, :] = P[..., par, :] + np.einsum("...ij,...j->...i", W[..., par, :, :], p[..., i, :])
    return W, P


def angle(a, b):
    a, b = r.unit(a), r.unit(b)
    return float(np.degrees(np.arccos(np.clip(np.dot(a, b), -1, 1))))


# ---------------------------------------------------------------- skeleton map (UE mannequin -> body)
SIDE = {"l": "Left", "r": "Right"}
FING = {"thumb": "Thumb", "index": "Index", "middle": "Middle", "ring": "Ring", "pinky": "Pinky"}
LIMB = {"clavicle": "Shoulder", "upperarm": "Arm", "lowerarm": "ForeArm", "hand": "Hand",
        "thigh": "UpLeg", "calf": "Leg", "foot": "Foot", "ball": "ToeBase"}
SPINE_UE4 = {"pelvis": "Hips", "spine_01": "Spine", "spine_02": "Spine1", "spine_03": "Spine2", "neck_01": "Neck",
             "head": "Head"}
SPINE_UE5 = {"pelvis": "Hips", "spine_02": "Spine", "spine_04": "Spine1", "spine_05": "Spine2", "neck_01": "Neck",
             "head": "Head"}                           # paragon_moves.py: Manny's 5 spine bones -> the body's 3, by height
DIR_CHILD = {"Spine": "Spine1", "Spine1": "Spine2", "Spine2": "Neck", "Neck": "Head"}
for _s in ("Left", "Right"):
    DIR_CHILD.update({_s + "Shoulder": _s + "Arm", _s + "Arm": _s + "ForeArm", _s + "ForeArm": _s + "Hand",
                      _s + "Hand": _s + "HandMiddle1", _s + "UpLeg": _s + "Leg", _s + "Leg": _s + "Foot",
                      _s + "Foot": _s + "ToeBase"})
    for _f in FING.values():
        for _k in (1, 2):
            DIR_CHILD[_s + "Hand" + _f + str(_k)] = _s + "Hand" + _f + str(_k + 1)


def body_name(n, spine):
    n = n.lower()
    if n in spine:
        return spine[n]
    base, _, s = n.rpartition("_")
    if s in SIDE:
        if base in LIMB:
            return SIDE[s] + LIMB[base]
        parts = base.split("_")
        if parts[0] in FING and len(parts) == 2 and parts[1].isdigit():
            return SIDE[s] + "Hand" + FING[parts[0]] + str(int(parts[1]))
    return None


class Source:
    """One UE skeleton (bone list) with its detected conventions and its map onto the body."""

    NEED = ("pelvis", "thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "ball_r",
            "upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r", "neck_01", "head")

    def __init__(self, bones, rest_bones=None, conv=None):
        self.names = [b["name"] for b in bones]
        self.parents = [b["parent"] for b in bones]
        low = [n.lower() for n in self.names]
        self.ix = {n: i for i, n in enumerate(low)}
        miss = [n for n in self.NEED if n not in self.ix]
        if miss:
            raise ValueError("not a UE mannequin skeleton (missing %s)" % ", ".join(miss))
        rest = bones
        if rest_bones:                                  # a .psk's REFSKELT: same bones by name
            by = {b["name"].lower(): b for b in rest_bones}
            if all(n in by for n in low):
                rest = [by[n] for n in low]
        self.rest_src = "psk" if rest is not bones else "psa"
        self.q0 = np.array([b["q"] for b in rest])
        self.p0 = np.array([b["p"] for b in rest])
        if not np.any(np.abs(self.p0) > 1e-6):
            raise ValueError("the .psa holds no rest skeleton and no matching .psk was found next to it")
        self.spine = SPINE_UE5 if "spine_05" in self.ix else SPINE_UE4
        self.kind = "UE5 Manny" if self.spine is SPINE_UE5 else "UE4 mannequin"
        # quaternion convention: the variant with the straightest rest limbs / spine wins
        scores = []
        for cr in (False, True):
            for cc in (False, True):
                W, P = fk(self.parents, conj(self.q0, cr, cc, self.parents), self.p0)
                up = P[self.ix["head"]][2] - (P[self.ix["foot_l"]][2] + P[self.ix["foot_r"]][2]) / 2
                scores.append((self._bend(P), cr, cc, up))
        # a mirrored variant can be just as straight (bend ties within a degree, e.g. the UE5 reader's raw quats):
        # then the one standing upright in Unreal's Z-up wins
        best = min(sc[0] for sc in scores)
        scores = [(sc[0] if sc[0] < best + 1.0 and sc[3] > 0 else sc[0] + 1.0, sc[1], sc[2]) for sc in scores]
        scores.sort()
        if conv is not None:                            # the writer knows its convention (unity_pack: Blender's)
            scores.sort(key=lambda sc: (sc[1], sc[2]) != tuple(conv))
        self.bend, self.conj_root, self.conj_child = scores[0]
        # the root's turn rarely matters (a still root bone); the margin that counts is the child bones' variant
        self.bend_next = min(sc for sc, cr, cc in scores if cc != self.conj_child)
        self.restW, self.restP = fk(self.parents, self._c(self.q0), self.p0)
        self.G = self._frame(self.restP)

    def _c(self, q):
        return conj(q, self.conj_root, self.conj_child, self.parents)

    def _P(self, P, n):
        return P[self.ix[n]]

    def _bend(self, P):
        g = lambda n: self._P(P, n)  # noqa: E731
        top = "spine_05" if "spine_05" in self.ix else "spine_03" if "spine_03" in self.ix else "neck_01"
        up = g(top) - g("pelvis")
        s = 0.0
        for side in "lr":
            s += angle(g("calf_" + side) - g("thigh_" + side), g("foot_" + side) - g("calf_" + side))
            s += angle(g("lowerarm_" + side) - g("upperarm_" + side), g("hand_" + side) - g("lowerarm_" + side))
            s += angle(g("thigh_" + side) - g("foot_" + side), up)
        s += angle(up, g("head") - g(top))
        return s

    def _frame(self, P):
        g = lambda n: self._P(P, n)  # noqa: E731
        feet = (g("foot_l") + g("foot_r")) / 2
        u = r.unit(g("head") - feet)
        fw = (g("ball_l") - g("foot_l")) + (g("ball_r") - g("foot_r"))
        f = r.unit(fw - np.dot(fw, u) * u)
        lrh = np.cross(u, f)
        side = (g("thigh_l") - g("thigh_r")) + (g("upperarm_l") - g("upperarm_r"))
        self.mirrored = float(np.dot(side, lrh)) < 0
        x = -lrh if self.mirrored else lrh
        G = np.array([x, u, f])                          # rows: source axes -> body X (left), Y (up), Z (forward)
        snap = np.round(G)
        if np.all(np.abs(G - snap) < 0.15) and np.all(np.abs(snap).sum(0) == 1) and np.all(np.abs(snap).sum(1) == 1):
            G = snap
        self.snapped = G is snap
        return G

    def describe(self):
        return ("%s, %d bones, rest from .%s; quaternions: root %s, child bones %s (bend %.1f deg, next best %.1f); "
                "frame %s%s" % (self.kind, len(self.names), self.rest_src,
                                "conjugated" if self.conj_root else "as stored",
                                "conjugated" if self.conj_child else "as stored", self.bend, self.bend_next,
                                "mirrored (left-handed)" if self.mirrored else "right-handed",
                                ", axis-aligned" if self.snapped else ", NOT axis-aligned (check the result)"))


class Target:
    """The shared body + per-source offsets."""

    def __init__(self):
        self.j, self.b = r.read_glb(r.BODY)
        self.rig = r.Rig(self.j, self.b)
        rig = self.rig
        self.hi = rig.i("Hips")
        self.toe_y = min(rig.restP[rig.i(n)][1] for n in ("LeftToeBase", "RightToeBase"))
        self.cache = {}

    def plan(self, src):
        key = (tuple(src.names), tuple(src.parents))
        if key in self.cache:
            return self.cache[key]
        rig = self.rig
        pair = {}
        for i, n in enumerate(src.names):
            t = body_name(n, src.spine)
            if t and t in rig.idx:
                pair[t] = i
        G = src.G
        sP = {t: G @ src.restP[i] for t, i in pair.items()}
        off = {}
        for t, i in pair.items():
            c = DIR_CHILD.get(t)
            ti = rig.i(t)
            if c and c in pair:
                al = r.rot_between(rig.restP[rig.i(c)] - rig.restP[ti], sP[c] - sP[t])
            else:
                al = np.eye(3)
            off[ti] = al @ rig.restW[ti]
        order = [i for i in rig.order]
        mapped = {rig.i(t): i for t, i in pair.items()}
        pel = pair["Hips"]
        ball = (sP["LeftToeBase"][1] + sP["RightToeBase"][1]) / 2 if "LeftToeBase" in sP else 0.0
        k = (rig.restP[self.hi][1] - self.toe_y) / max(1e-6, sP["Hips"][1] - ball)
        plan = {"pair": pair, "mapped": mapped, "off": off, "order": order, "pel": pel, "k": k, "ball": ball,
                "pel0": sP["Hips"].copy()}
        self.cache[key] = plan
        return plan

    def retarget(self, src, q, p, rate, check=False):
        """Source local keys (F, B, 4) / (F, B, 3) at `rate` fps -> dense 60 fps (times, poses) for keyreduce."""
        rig, pl = self.rig, self.plan(src)
        F = q.shape[0]
        dur = (F - 1) / rate if F > 1 else 0.5
        times = [min(dur, k / FPS) for k in range(int(round(dur * FPS)) + 1)]
        # resample the source keys to the 60 fps grid (nlerp, shortest way; positions lerp)
        x = np.array(times) * rate
        a = np.clip(np.floor(x).astype(int), 0, F - 1)
        bnext = np.clip(a + 1, 0, F - 1)
        u = (x - a)[:, None, None]
        qa, qb = q[a], q[bnext]
        qb = np.where((np.sum(qa * qb, -1, keepdims=True) < 0), -qb, qb)
        qq = qa * (1 - u) + qb * u
        pp = p[a] * (1 - u) + p[bnext] * u
        W, P = fk(src.parents, src._c(qq), pp)
        G = src.G
        D = G @ (W @ np.swapaxes(src.restW, -1, -2)[None]) @ G.T          # G (W Wr^T) G^T, per frame and bone
        hip_par = rig.parent.get(self.hi)
        Wp = rig.restW[hip_par] if hip_par is not None else np.eye(3)
        Pp = rig.restP[hip_par] if hip_par is not None else np.zeros(3)
        poses, worst = [], 0.0
        for fi in range(len(times)):
            want, local = {}, {}
            for ti in pl["order"]:
                par = rig.parent.get(ti)
                pw = want.get(par) if par is not None else None
                if ti in pl["mapped"]:
                    w = D[fi, pl["mapped"][ti]] @ pl["off"][ti]
                    local[ti] = (pw if pw is not None else np.eye(3)).T @ w
                elif pw is not None:
                    w = pw @ rig.R[ti]
                else:
                    w = rig.restW[ti]
                want[ti] = w
            sp = G @ P[fi, pl["pel"]]
            out = rig.restP[self.hi] + pl["k"] * (sp - pl["pel0"])
            out[1] = self.toe_y + pl["k"] * (sp[1] - pl["ball"])
            hT = Wp.T @ (out - Pp)
            poses.append((local, hT))
            if check and fi % 5 == 0:
                bw, bp = rig.fk(local)
                for t, c in DIR_CHILD.items():
                    if t in pl["pair"] and c in pl["pair"] and "Hand" not in t:
                        dt = bp[rig.i(c)] - bp[rig.i(t)]
                        ds = G @ (P[fi, pl["pair"][c]] - P[fi, pl["pair"][t]])
                        worst = max(worst, angle(dt, ds))
        return times, poses, worst


# ---------------------------------------------------------------- step 1: UModel
def find_umodel(arg=None):
    for c in (arg, os.environ.get("UMODEL"), os.path.join(HERE, "umodel", "umodel.exe"),
              os.path.join(HERE, "umodel", "umodel"), shutil.which("umodel"), shutil.which("umodel.exe")):
        if c and os.path.isfile(c):
            return c
    sys.exit("umodel.exe not found. Download UE Viewer (UModel) from https://www.gildor.org/en/projects/umodel, unzip "
             "it into v3\\tools\\umodel\\ (so v3\\tools\\umodel\\umodel.exe exists), or pass --umodel <path>.")


def content_root(pack):
    """The folder UModel mounts as /Game: the one ABOVE the pack's top folder (e.g. above Dual_Sword/)."""
    pack = os.path.abspath(pack)
    for d, subs, files in os.walk(pack):
        if any(f.lower().endswith(".uasset") for f in files):
            parts = os.path.relpath(d, pack).replace("\\", "/").split("/")
            low = [x.lower() for x in parts]
            if "animations" in low:                     # <root>/<Pack>/Animations/... -> <root>
                i = low.index("animations")
                if i == 0:                              # the <Pack> folder itself was given
                    return os.path.dirname(pack)
                return os.path.normpath(os.path.join(pack, *parts[:i - 1]))
    return os.path.dirname(pack)


def convert(pack, out, game=UMODEL_GAME, umodel=None):
    root = content_root(pack)
    files = sorted(glob.glob(os.path.join(os.path.abspath(pack), "**", "*.uasset"), recursive=True))
    files = [f for f in files if not re.search(r"[\\/](demo|maps|materials|textures)[\\/]", f, re.I)]
    os.makedirs(out, exist_ok=True)
    import ue5_asset
    if ue5_asset.is_ue5_pack(files):                    # UE5 editor packages: UModel cannot read them
        print("UE5 packages: built-in reader (ue5_asset.py), root %s, %d packages -> %s" % (root, len(files), out))
        bad = ue5_asset.export_pack(root, files, out)
        for f, why in bad[:20]:
            print("  FAILED", os.path.relpath(f, pack), why[0][:160])
        psa = glob.glob(os.path.join(out, "**", "*.psa"), recursive=True)
        print("convert: %d .psa files, %d packages failed" % (len(psa), len(bad)))
        return psa
    exe = find_umodel(umodel)
    print("umodel %s, -game=%s, root %s, %d packages -> %s" % (exe, game, root, len(files), out))
    t0, bad = time.time(), []
    for i, f in enumerate(files):
        cmd = [exe, "-path=" + root, "-out=" + os.path.abspath(out), "-game=" + game, "-export", "-notex", "-nostat",
               f]
        try:
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
            if res.returncode != 0:
                bad.append((f, (res.stdout + res.stderr).strip().splitlines()[-1:] or ["exit %d" % res.returncode]))
        except (OSError, subprocess.TimeoutExpired) as e:
            bad.append((f, [str(e)]))
        if i % 25 == 0 or i == len(files) - 1:
            print("  %4d/%d  %.0fs" % (i + 1, len(files), time.time() - t0), flush=True)
    psa = glob.glob(os.path.join(out, "**", "*.psa"), recursive=True)
    for f, why in bad[:20]:
        print("  FAILED", os.path.relpath(f, pack), why[0][:160])
    print("convert: %d .psa files, %d packages failed" % (len(psa), len(bad)))
    if not psa:
        print("No animations came out. Usual causes: the pack's animations use Epic's mannequin skeleton, which the\n"
              "pack does not ship (put the UE4 Mannequin folder from a Third Person template next to the pack's folder,\n"
              "so <root>/Mannequin/... exists), or -game does not match the files (try --game ue5.0 .. ue5.x).")
    return psa


# ---------------------------------------------------------------- step 2: build the move pack
def build(psa_dir, name, everything=False, keep_rx=None, check=False, limit=None, out=None, conv=None, pack_set="UE pack"):
    """conv = (conjugate root, conjugate child bones) when the .psa writer's quaternion convention is known (else
    detected); pack_set = pb_pack.set (the kind of source pack)."""
    import keyreduce as kr
    tg = Target()
    psks = {}
    for f in glob.glob(os.path.join(psa_dir, "**", "*.psk*"), recursive=True):
        try:
            bones = read_psk(f)
        except Exception:                                   # noqa: BLE001
            continue
        if bones:
            psks[tuple(b["name"].lower() for b in bones)] = bones
    files = sorted(glob.glob(os.path.join(psa_dir, "**", "*.psa"), recursive=True), key=str.lower)
    print("build: %d .psa files, %d rest skeletons (.psk)" % (len(files), len(psks)))
    srcs, clips, meta, cats, dropped, bad = {}, {}, {}, {}, {}, []
    dupes = 0
    t0 = time.time()
    worst_all = 0.0
    for fi, f in enumerate(files):
        rel = os.path.relpath(f, psa_dir)
        try:
            bones, seqs = read_psa(f)
        except Exception as e:                              # noqa: BLE001
            bad.append((rel, "unreadable: %s" % e))
            continue
        key = tuple(b["name"].lower() for b in bones)
        if key not in srcs:
            rest = next((v for k, v in psks.items() if set(key) <= set(k)), None)
            try:
                srcs[key] = Source(bones, rest, conv)
                print("  skeleton: " + srcs[key].describe())
            except ValueError as e:
                srcs[key] = e
        src = srcs[key]
        if isinstance(src, ValueError):
            bad.append((rel, str(src)))
            continue
        for s in seqs:
            parts = clip_parts(rel, s["name"] if len(seqs) > 1 else None)
            cat, nm = clean(parts[0]) if len(parts) > 1 else "Other", clean(parts[-1])
            if not keep_clip(parts, keep_rx, everything):
                dropped[cat] = dropped.get(cat, 0) + 1
                continue
            if limit and len(clips) >= limit:
                continue
            cid = clip_id(parts)
            if cid in clips:
                # the same clip in another Sequence<N>/ folder (Dual Sword: Sequence2 = the same moves on UE5 Manny);
                # files are sorted, so the first folder's copy is kept
                dupes += 1
                continue
            times, poses, worst = tg.retarget(src, s["q"], s["p"], s["rate"], check)
            worst_all = max(worst_all, worst)
            clips[cid] = kr.reduce(tg.rig, times, poses)
            sub = " / ".join(clean(x) for x in parts[1:-1])
            meta[cid] = {"name": (sub + " · " if sub else "") + nm, "cat": cat,
                         "src": "%s (%s): %s" % (name, src.kind, "/".join(parts))}
            cats[cat] = cats.get(cat, 0) + 1
            if check:
                print("    %-60s worst direction gap %.1f deg" % (cid[:60], worst))
        if fi % 20 == 0 or fi == len(files) - 1:
            print("  %4d/%d files, %d moves  %.0fs" % (fi + 1, len(files), len(clips), time.time() - t0), flush=True)
    for rel, why in bad[:20]:
        print("  SKIPPED", rel, why)
    if len(bad) > 20:
        print("  ... %d more skipped" % (len(bad) - 20))
    print("kept:    " + ", ".join("%s %d" % kv for kv in sorted(cats.items())))
    print("dropped: " + (", ".join("%s %d" % kv for kv in sorted(dropped.items())) or "none"))
    if dupes:
        print("same clip in another Sequence folder (kept the first): %d" % dupes)
    if check:
        print("check: worst limb / spine direction gap %.2f deg" % worst_all)
    if not clips:
        sys.exit("no moves to write")
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", name).strip("_") or "Pack"
    out = os.path.abspath(out or os.path.join(OUT_DIR, safe + ".glb"))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    o, ob = r.pack(tg.j, tg.b, meshes=False, keep_anims=False, new_clips=clips, rig=tg.rig,
                   extras={"pb_moves": meta, "pb_pack": {"hero": name.replace("_", " "), "set": pack_set},
                           "pb_body": {"body": "ual_swordsman", "library": True}})
    total = r.save_glb(out, o, ob)
    print("wrote %s (%d KB, %d moves)" % (out, total // 1024, len(clips)))
    return out


def info(path):
    if path.lower().endswith(".psa"):
        bones, seqs = read_psa(path)
        print("%d bones, %d sequences" % (len(bones), len(seqs)))
        for s in seqs[:30]:
            print("  %-40s %4d frames @ %.0f fps" % (s["name"], s["frames"], s["rate"]))
        rest = None
        for f in glob.glob(os.path.join(os.path.dirname(path), "**", "*.psk*"), recursive=True):
            rest = read_psk(f) or rest
    else:
        bones, rest = read_psk(path), None
        print("%d bones" % len(bones))
    try:
        print(Source(bones, rest).describe())
    except ValueError as e:
        print("not usable:", e)


def _opt(a, name, default=None):
    if name in a:
        i = a.index(name)
        v = a[i + 1]
        del a[i:i + 2]
        return v
    return default


def main(argv):
    a = list(argv)
    if not a or a[0] not in ("all", "convert", "build", "info"):
        print(__doc__)
        return
    cmd = a.pop(0)
    game = _opt(a, "--game", UMODEL_GAME)
    umodel = _opt(a, "--umodel")
    keep_rx = _opt(a, "--keep")
    limit = _opt(a, "--limit")
    out = _opt(a, "--out")
    flags = {x for x in a if x.startswith("--")}
    a = [x for x in a if not x.startswith("--")]
    kw = dict(everything="--all" in flags, keep_rx=keep_rx, check="--check" in flags,
              limit=int(limit) if limit else None, out=out)
    if cmd == "info":
        info(a[0])
    elif cmd == "convert":
        convert(a[0], a[1], game, umodel)
    elif cmd == "build":
        build(a[0], a[1], **kw)
    else:
        pack = os.path.abspath(a[0].rstrip("\\/"))
        name = a[1] if len(a) > 1 else os.path.basename(pack)
        name = re.sub(r"\s*\(.*?\)\s*", " ", name).strip()
        tmp = os.path.join(HERE, "umodel", "_export", re.sub(r"[^A-Za-z0-9_-]+", "_", name))
        if os.path.isdir(tmp) and "--reconvert" not in flags and glob.glob(os.path.join(tmp, "**", "*.psa"), recursive=True):
            print("using the earlier export in %s (--reconvert to run UModel again)" % tmp)
        else:
            convert(pack, tmp, game, umodel)
        build(tmp, name, **kw)


if __name__ == "__main__":
    main(sys.argv[1:])

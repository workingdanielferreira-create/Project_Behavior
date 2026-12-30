"""Body part animation library for Rig Forge 3D (Mr D 2026-12-30): every clearly different motion each body part does,
taken from all the clips in the project and grouped into action types -> v3/data/partanims.gen.js.

    python v3/tools/part_anims.py            rebuild the library (deterministic)
    python v3/tools/part_anims.py --stats    also print the counts per part and type

Sources: the shared body's clips, the weapon move pack, the Unreal / Paragon packs and every fighter .glb on the same
skeleton (rest pose equal to the shared body's). Bases on their own rigs, _backups and "additive" clips are left out.

Each part (arms, hands ... as in Part-template poses) is cut to the stretch of a clip where IT moves, long stretches
split where it slows down. Left is mirrored onto right, so a sided part is stored once. Two cuts are the same motion
when the joints they move (the parts hanging on it included) stay within MERGE part-lengths of each other on average and
2.5 x MERGE at the worst moment, and their lengths are within 2x. The first one seen stands for them all; its action
type is the most common one among the cuts it stands for.
"""
import base64
import collections
import glob
import json
import os
import re
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import keyreduce as kr  # noqa: E402
import retarget2d as r  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
UAL = os.path.join(ROOT, "characters", "ual_swordsman")
OUT = os.path.join(ROOT, "v3", "data", "partanims.gen.js")
FPS = 15.0              # sampling rate of the cuts
CMP = 24                # samples two cuts are compared on
MAX_S = 1.8             # a longer stretch of motion is split where it is slowest
FING = ["Thumb", "Index", "Middle", "Ring", "Pinky"]


def fingers(s):
    return [s + "Hand" + f + str(i) for f in FING for i in (1, 2, 3)]


# part -> (sided, bones compared (side "Right"), bones also carried (nested, as Part-template poses),
#          still below this many degrees, merge distance in part lengths)
PARTS = collections.OrderedDict([
    ("upper", (False, ["Spine", "Spine1", "Spine2", "Neck", "Head"], None, 9, .46)),
    ("lower", (False, ["Hips", "RightUpLeg", "RightLeg", "LeftUpLeg", "LeftLeg"], None, 9, .40)),
    ("arms", (True, ["RightShoulder", "RightArm", "RightForeArm"], None, 14, .50)),
    ("hands", (True, ["RightHand"], None, 14, .30)),
    ("fingers", (True, fingers("Right"), None, 16, .27)),
    ("legs", (True, ["RightUpLeg", "RightLeg"], None, 12, .38)),
    ("feet", (True, ["RightFoot"], None, 14, .30)),
    ("toes", (True, ["RightToeBase"], None, 14, .15)),
])


def carried(part):
    """every bone a variation stores (side Right for sided parts): the compared ones + the parts inside it."""
    both = lambda names: [s + n for s in ("Right", "Left") for n in names]
    if part == "upper":
        return (PARTS["upper"][1] + both(["Shoulder", "Arm", "ForeArm", "Hand"]) + fingers("Right") + fingers("Left"))
    if part == "lower":
        return ["Hips"] + both(["UpLeg", "Leg", "Foot", "ToeBase"])
    if part == "arms":
        return PARTS["arms"][1] + ["RightHand"] + fingers("Right")
    if part == "hands":
        return ["RightHand"] + fingers("Right")
    if part == "legs":
        return PARTS["legs"][1] + ["RightFoot", "RightToeBase"]
    if part == "feet":
        return ["RightFoot", "RightToeBase"]
    return PARTS[part][1]


# ---------------------------------------------------------------- quaternions (x, y, z, w), arrays (..., 4)
def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0)
    bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def qinv(q):
    return q * np.array([-1.0, -1.0, -1.0, 1.0])


def qrot(q, v):
    u, w = q[..., :3], q[..., 3:]
    t = 2 * np.cross(u, v)
    return v + w * t + np.cross(u, t)


def qang(a, b):
    return np.degrees(2 * np.arccos(np.clip(np.abs((a * b).sum(-1)), 0, 1)))


def mirror_name(n):
    return "Right" + n[4:] if n.startswith("Left") else "Left" + n[5:] if n.startswith("Right") else n


class Skel:
    """the shared body: rest pose, parents, world rest frames."""

    def __init__(self):
        j, _ = r.read_glb(r.BODY)
        self.name = [n.get("name", "") for n in j["nodes"]]
        parent = {c: i for i, n in enumerate(j["nodes"]) for c in n.get("children", [])}
        self.q = {}
        self.t = {}
        self.par = {}
        for i, n in enumerate(j["nodes"]):
            k = n.get("name", "")
            self.q[k] = np.array(n.get("rotation", [0, 0, 0, 1]), float)
            self.t[k] = np.array(n.get("translation", [0, 0, 0]), float)
            self.par[k] = self.name[parent[i]] if i in parent else None
        self.W = {}
        self.P = {}
        for k in self.name:
            self.world(k)
        side = self.P["LeftUpLeg"] - self.P["RightUpLeg"]
        self.n = side / np.linalg.norm(side)

    def world(self, k):
        if k in self.W:
            return self.W[k], self.P[k]
        p = self.par[k]
        if p is None:
            self.W[k], self.P[k] = self.q[k], self.t[k]
        else:
            w, pos = self.world(p)
            self.W[k], self.P[k] = qmul(w, self.q[k]), pos + qrot(w, self.t[k])
        return self.W[k], self.P[k]

    def PW(self, k):
        return self.W[self.par[k]] if self.par[k] else np.array([0, 0, 0, 1.0])

    def mirror(self, bone, q):
        """local rotations of `bone` -> the same motion on its mirror bone."""
        m = mirror_name(bone)
        d = qmul(qmul(self.PW(bone), q), qinv(self.W[bone]))
        v = d[..., :3]
        v = v - 2 * (v @ self.n)[..., None] * self.n
        d = np.concatenate([-v, d[..., 3:]], -1)
        return qmul(qmul(qinv(self.PW(m)), d), self.W[m])


# ---------------------------------------------------------------- reading clips
def sample_clip(j, b, anim, keys_meta, sk, names):
    """{bone: (T, 4)} + hips translation (T, 3) at FPS, tweened as the game does (pb_keys eases)."""
    tracks = {}
    dur = 0.0
    for ch in anim["channels"]:
        path = ch["target"]["path"]
        if path not in ("rotation", "translation"):
            continue
        bone = names[ch["target"]["node"]]
        s = anim["samplers"][ch["sampler"]]
        t = r.acc_array(j, b, s["input"]).astype(float).reshape(-1)
        v = r.acc_array(j, b, s["output"]).astype(float)
        tracks[(bone, path)] = (t, v)
        dur = max(dur, float(t[-1]))
    n = max(2, int(round(dur * FPS)) + 1)
    ts = np.linspace(0, dur, n)
    meta = keys_meta.get(anim.get("name")) or {}
    eases = meta.get("e") or []

    def at(t, v):
        if len(t) == 1:
            return np.repeat(v[:1], n, 0)
        i = np.clip(np.searchsorted(t, ts, side="right") - 1, 0, len(t) - 2)
        u = np.clip((ts - t[i]) / np.maximum(t[i + 1] - t[i], 1e-9), 0, 1)
        if len(eases) == len(t):
            u = np.array([kr.ease(eases[a + 1], x) for a, x in zip(i, u)])
        a, c = v[i], v[i + 1]
        if v.shape[1] == 4:
            c = np.where(((a * c).sum(-1) < 0)[:, None], -c, c)
        q = a + (c - a) * u[:, None]           # nlerp: the keys are dense enough for 15 fps cuts
        if v.shape[1] == 4:
            q /= np.linalg.norm(q, axis=1)[:, None]
        return q

    out = {}
    for bone in sk.name:
        if (bone, "rotation") in tracks:
            out[bone] = at(*tracks[(bone, "rotation")])
        else:
            out[bone] = np.repeat(sk.q[bone][None], n, 0)
    hips = at(*tracks[("Hips", "translation")]) if ("Hips", "translation") in tracks else np.repeat(sk.t["Hips"][None], n, 0)
    return out, hips, dur


def sources():
    files = [(os.path.join(UAL, "ual_swordsman.glb"), "Body moves"), (os.path.join(UAL, "ual_moves.glb"), "Weapon moves")]
    files += [(f, "Pack " + os.path.basename(f)[:-4].replace("_", " ")) for f in sorted(glob.glob(os.path.join(UAL, "packs", "*.glb")))]
    files += [(f, "Paragon " + os.path.basename(f)[:-4]) for f in sorted(glob.glob(os.path.join(UAL, "paragon", "*.glb")))]
    for f in sorted(glob.glob(os.path.join(ROOT, "characters", "*", "*.glb"))):
        d = os.path.basename(os.path.dirname(f))
        if d not in ("ual_swordsman", "scenes", "bases", "weapons3d") and os.path.basename(f) == d + ".glb":
            files.append((f, d))
    return files


def same_skeleton(j, sk):
    q = {n.get("name"): np.array(n.get("rotation", [0, 0, 0, 1]), float) for n in j["nodes"]}
    test = ("Hips", "Spine", "LeftArm", "RightForeArm", "LeftUpLeg", "Head")
    return all(k in q and qang(q[k], sk.q[k]) < 1.0 for k in test)


# ---------------------------------------------------------------- cutting
def windows(q, extra=None):
    """(a, b) sample ranges where the part moves. q: (T, B, 4); extra: (T,) hips height in body heights."""
    n = q.shape[0]
    speed = qang(q[1:], q[:-1]).max(1) * FPS
    active = speed > 25
    if extra is not None:
        active |= np.abs(np.diff(extra)) * FPS > 0.12
    runs = []
    i = 0
    while i < len(active):
        if not active[i]:
            i += 1
            continue
        k = i
        while k < len(active) and active[k]:
            k += 1
        if runs and i - runs[-1][1] <= int(0.15 * FPS):
            runs[-1][1] = k
        else:
            runs.append([i, k])
        i = k
    out = []
    for a, c in runs:
        a, c = max(0, a - 1), min(n - 1, c + 1)
        if c - a < 3:
            continue
        out += split_slow(a, c, np.convolve(speed, np.ones(3) / 3, "same"))
    return out


def split_slow(a, c, speed):
    """(a, c) cut down to MAX_S pieces at the slowest moment (never closer than 0.4 s to an end)."""
    if c - a <= MAX_S * FPS:
        return [(a, c)]
    edge = int(0.4 * FPS)
    lo, hi = a + edge, min(c - edge, a + int(MAX_S * FPS))
    k = lo + int(np.argmin(speed[lo:hi + 1]))
    return [(a, k)] + split_slow(k, c, speed)


def resample(q, n):
    """(T, B, 4) -> (n, B, 4)."""
    x = np.linspace(0, q.shape[0] - 1, n)
    i = np.minimum(x.astype(int), q.shape[0] - 2)
    u = (x - i)[:, None, None]
    a, c = q[i], q[i + 1]
    c = np.where(((a * c).sum(-1) < 0)[..., None], -c, c)
    out = a + (c - a) * u
    return out / np.linalg.norm(out, axis=-1, keepdims=True)


class Cluster:
    def __init__(self, merge):
        self.merge = merge
        self.F = None
        self.L = np.zeros(0)
        self.items = []

    def add(self, feat, length, kind):
        """feat: (samples, points, 3). -> (item, is new)"""
        f = feat.astype(np.float32)
        n = len(self.items)
        if n:
            ratio = np.maximum(self.L[:n], length) / np.maximum(np.minimum(self.L[:n], length), 0.2)
            near = np.nonzero(ratio <= 2.0)[0]
            if len(near):                                    # quick reject on every 4th sample first
                quick = np.linalg.norm(self.F[near, ::4] - f[::4], axis=-1).max(-1).mean(-1)
                near = near[quick < self.merge * 1.6]
            if len(near):
                d = np.linalg.norm(self.F[near] - f, axis=-1).max(-1)
                mean = d.mean(1)
                ok = np.nonzero((mean < self.merge) & (d.max(1) < self.merge * 2.2))[0]
                if len(ok):
                    item = self.items[near[ok[np.argmin(mean[ok])]]]
                    item["same"] += 1
                    item["votes"][kind] += 1
                    return item, False
        if self.F is None or n == len(self.F):
            grow = max(256, n)
            F = np.zeros((n + grow,) + f.shape, np.float32)
            L = np.zeros(n + grow)
            if n:
                F[:n], L[:n] = self.F[:n], self.L[:n]
            self.F, self.L = F, L
        self.F[n], self.L[n] = f, length
        item = {"same": 1, "votes": collections.Counter([kind])}
        self.items.append(item)
        return item, True


# points compared per part: (bone, weight). Positions from the part's root (kept at rest), in part lengths.
def points(part):
    arm = lambda s, w: [(s + "ForeArm", w), (s + "Hand", w), (s + "HandMiddle1", w)]
    hand = lambda s, w: [(s + "Hand" + f + "4", w) for f in FING]
    if part == "upper":
        return ("Hips", [("Spine2", 1.5), ("Head", 1.5), ("HeadTop_End", 1.2)] + arm("Right", .5) + arm("Left", .5)), "Spine"
    if part == "lower":
        leg = lambda s: [(s + "Leg", 1.0), (s + "Foot", 1.0), (s + "ToeBase", .8)]
        return ("Hips", leg("Right") + leg("Left")), "leg"
    if part == "arms":
        return ("RightShoulder", arm("Right", 1.0) + hand("Right", .4)), "arm"
    if part == "hands":
        return ("RightForeArm", [("RightHandMiddle1", 1.0), ("RightHandIndex1", 1.0), ("RightHandPinky1", 1.0)] + hand("Right", .5)), "hand"
    if part == "fingers":
        return ("RightHand", hand("Right", 1.0)), "hand"
    if part == "legs":
        return ("RightUpLeg", [("RightLeg", 1.0), ("RightFoot", 1.0), ("RightToeBase", .7), ("RightToe_End", .5)]), "leg"
    if part == "feet":
        return ("RightLeg", [("RightToeBase", 1.0), ("RightToe_End", 1.0)]), "foot"
    return ("RightFoot", [("RightToe_End", 1.0)]), "toe"


def length_of(sk, key):
    n = lambda b: float(np.linalg.norm(sk.t[b]))
    return {"Spine": n("Spine1") + n("Spine2") + n("Neck") + n("Head"), "leg": n("RightLeg") + n("RightFoot"),
            "arm": n("RightForeArm") + n("RightHand"), "hand": n("RightHandMiddle1") * 2,
            "foot": n("RightToeBase") + n("RightToe_End"), "toe": n("RightToe_End") * 2}[key]


def feature(sk, part, local, n):
    """local {bone: (n, 4)} -> (n, points, 3); bones not given are at rest."""
    (root, pts), key = points(part)
    pos, rot = {root: np.zeros((n, 3))}, {}
    rot[root] = qmul(np.repeat(sk.PW(root)[None], n, 0), local.get(root, np.repeat(sk.q[root][None], n, 0)))

    def fk_to(b):
        if b in pos:
            return
        par = sk.par[b]
        fk_to(par)
        pos[b] = pos[par] + qrot(rot[par], np.repeat(sk.t[b][None], n, 0))
        rot[b] = qmul(rot[par], local.get(b, np.repeat(sk.q[b][None], n, 0)))

    scale = length_of(sk, key)
    out = []
    for b, w in pts:
        fk_to(b)
        out.append(pos[b] * (w / scale))
    return np.stack(out, 1)


def yaw_of(sk, q):
    """turn about up (swing-twist) of hips local rotations (n, 4) from rest."""
    d = qmul(qmul(np.repeat(sk.PW("Hips")[None], len(q), 0), q), np.repeat(qinv(sk.W["Hips"])[None], len(q), 0))
    return 2 * np.arctan2(d[:, 1], d[:, 3])


# ---------------------------------------------------------------- action types (from the part's own motion)
def fk(sk, poses, chain, i0, i1):
    """positions + world rotations along `chain` (root first) for samples i0..i1, root at its rest."""
    w = np.repeat(sk.PW(chain[0])[None], i1 - i0 + 1, 0)
    p = np.zeros((i1 - i0 + 1, 3))
    P, W = [], []
    for k, b in enumerate(chain):
        if k:
            p = p + qrot(w, np.repeat(sk.t[b][None], len(p), 0))
        w = qmul(w, poses[b][i0:i1 + 1])
        P.append(p)
        W.append(w)
    return P, W


def reversals(x, big):
    """how many times x turns round by more than `big`."""
    turns, ref, d = 0, x[0], 0
    for v in x:
        if d >= 0 and v > ref:
            ref, d = v, 1
        elif d <= 0 and v < ref:
            ref, d = v, -1
        elif d == 1 and ref - v > big:
            turns, ref, d = turns + 1, v, -1
        elif d == -1 and v - ref > big:
            turns, ref, d = turns + 1, v, 1
        elif d == 0 and abs(v - ref) > big:
            d = 1 if v > ref else -1
            ref = v
    return turns


HINTS = [("down", r"\b(death|dead|die|dying|knock ?down|knock ?back|knock ?up|get ?up|faint)"),
         ("hit", r"\bhit ?react|^hit\b|\bflinch|\bstagger|\bstun|\bdamage|\bdizzy"),
         ("roll", r"\b(roll|dodge|evade|tumble|dive)"),
         ("jump", r"\b(jump|leap|land|fall|apex|air)"),
         ("walk", r"\b(walk|jog|strafe|run|running|sprint)"),
         ("block", r"\b(block|guard|defend|defense|defence|parry|shield)"),
         ("aim", r"\b(aim|shoot|shot|pistol|rifle|reload)|\bbow\b"),
         ("magic", r"\b(cast|spell|magic|channel|throw)"),
         ("emote", r"\b(emote|taunt|dance|greet|cheer|laugh)")]
ATTACKISH = r"\b(attack|swing|slash|combo|dash|roll|sword|punch|strike|slice|chop)"


def words(label):
    s = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", label)
    return re.sub(r"[_\-.]+", " ", s).lower()


def hint(label):
    s = words(label)
    for key, rx in HINTS:
        if re.search(rx, s):
            return key
    return ""


def classify(sk, part, poses, hy, a, b, label, side):
    """action type of the cut (side = the side the data came from; positions are measured before mirroring)."""
    h = hint(label)
    S = "Left" if side == "L" else "Right"
    out_sign = 1.0 if side == "L" else -1.0               # +X is the body's left: "outwards" for this limb
    dur = (b - a) / FPS
    if part == "arms":
        P, W = fk(sk, poses, [S + "Shoulder", S + "Arm", S + "ForeArm", S + "Hand"], a, b)
        L = np.linalg.norm(sk.t[S + "ForeArm"]) + np.linalg.norm(sk.t[S + "Hand"])
        v = (P[3] - P[1]) / L                             # shoulder -> hand, in the chest's frame
        x, y, z = v[:, 0] * out_sign, v[:, 1], v[:, 2]
        speed = np.linalg.norm(np.diff(v, axis=0), axis=1) * FPS
        peak = float(speed.max())
        travel = float(speed.sum() / FPS)
        ext = np.linalg.norm(v, axis=1)
        if h == "down":
            return "Fall / knocked down"
        if h == "hit":
            return "Hit reaction"
        if h == "roll":
            return "Roll / dodge"
        if travel < 0.35:
            return "Small gesture / settle"
        if (h == "walk" or re.search(r"\b(pivot|travel)", words(label))) and not re.search(ATTACKISH, words(label)):
            return "Walk / run arm swing"
        if h == "block":
            return "Block / guard"
        w = words(label)
        hand_up = (y > -0.1) & (P[3][:, 1] > P[2][:, 1])     # raised, and above the elbow
        best, run = (0, 0), 0
        for i, on in enumerate(hand_up):                     # the longest unbroken raised stretch
            run = run + 1 if on else 0
            if run > best[1] - best[0]:
                best = (i - run + 1, i + 1)
        lo_, hi_ = best
        if h != "walk" and not re.search(ATTACKISH, w) and hi_ - lo_ >= max(0.6 * FPS, 0.5 * len(x)):
            if (re.search(r"\b(wave|waves|waving|bye|byebye|goodbye|hello|greet)\b", w)
                    or (reversals(x[lo_:hi_], 0.12) >= 3 and travel < 4 and peak < 5)):
                return "Wave"
        if h == "aim" and peak < 5:
            return "Aim / shoot"
        if h == "magic":
            return "Cast / throw"
        if h == "emote":
            return "Gesture / emote"
        k = int(np.argmax(speed))
        lo, hi = max(0, k - 3), min(len(v) - 1, k + 4)
        d = v[hi] - v[lo]
        dx, dy, dz = d[0] * out_sign, d[1], d[2]
        top_i = int(np.argmax(y))
        fall = y[top_i:top_i + 6]                          # from overhead, 0.6 arm lengths down within 0.4 s
        if y[top_i] > 0.35 and y[top_i] - fall.min() > 0.75 and speed[top_i:top_i + 6].max(initial=0) >= 3.5:
            return "Swing down"
        if peak >= 3.0 and travel >= 0.6:
            if dz > 0.25 and dz >= abs(dx) * 0.9 and dz >= abs(dy) * 0.9 and ext[hi] > ext[lo] + 0.12:
                return "Punch / thrust"
            if abs(dy) > 0.5 and abs(dy) > abs(dx) * 1.2 and abs(dy) >= abs(dz):
                return "Swing down" if dy < 0 else "Swing up"
            if abs(dx) >= abs(dz) * 0.8 or abs(dy) > abs(dz):
                return "Swing across" if dx < 0 else "Swing outwards"
            return "Punch / thrust" if dz > 0 else "Pull back / wind up"
        if y[-1] - y[0] > 0.4:
            return "Raise"
        if y[0] - y[-1] > 0.4 and travel < 1.6 * (y[0] - y[-1]):
            return "Lower"
        if travel > 2.5:
            return "Circle / flourish"
        if z[-1] - z[0] > 0.3:
            return "Reach forward"
        if z[0] - z[-1] > 0.3:
            return "Pull back / wind up"
        return "Hold / adjust" if y.mean() > -0.4 else "Arm move low"
    if part in ("legs", "lower"):
        sides = [S] if part == "legs" else ["Right", "Left"]
        leg = np.linalg.norm(sk.t["RightLeg"]) + np.linalg.norm(sk.t["RightFoot"])
        feet = []
        for s in sides:
            P, W = fk(sk, poses, ["Hips", s + "UpLeg", s + "Leg", s + "Foot"], a, b)
            feet.append((P[3] - P[1]) / leg)
        drop = (hy[a:b + 1] - hy[a:b + 1].max()) if part == "lower" else np.zeros(b - a + 1)
        low = float(hy[a:b + 1].min()) if part == "lower" else 1.0
        speed = max(float((np.linalg.norm(np.diff(f, axis=0), axis=1) * FPS).max()) for f in feet)
        lift = max(float(f[:, 1].max()) for f in feet)
        fwd = max(float(np.abs(f[:, 2]).max()) for f in feet)
        span = max(float(np.ptp(f, axis=0).max()) for f in feet)
        osc = max(reversals(f[:, 2], 0.25) for f in feet)
        if h == "down" or (part == "lower" and low < 0.3 and h != "roll"):
            return "Fall / knocked down"
        if h == "hit":
            return "Hit reaction"
        if h == "roll":
            return "Roll / dodge"
        if span < 0.12 and float(np.ptp(drop)) < 0.08:
            return "Stance shift"
        if h == "walk" and (osc >= 1 or span > 0.3):
            return "Walk / run"
        if h == "jump":
            return "Jump / land"
        kick = False
        for f in feet:                                     # at one moment: foot up high, leg straight, out front / aside, fast
            r_ = np.linalg.norm(f, axis=1)
            sp = np.linalg.norm(np.gradient(f, axis=0), axis=1) * FPS
            hit = (f[:, 1] > -0.5) & (r_ > 0.88) & ((f[:, 2] > 0.35) | (np.abs(f[:, 0]) > 0.45))
            if len(feet) > 1:                              # the other foot stays clearly lower
                other = feet[1] if f is feet[0] else feet[0]
                hit &= other[:, 1] < f[:, 1] - 0.2
            if re.search(r"launch ?pad", words(label)):
                hit &= False
            for k in np.nonzero(hit)[0]:
                if sp[max(0, k - 3):k + 1].max() > 3.0 and r_[k] - r_[max(0, k - 6):k + 1].min() > 0.1:
                    kick = True
        if part == "lower" and hy[a:b + 1].max() > 1.12:
            return "Jump / land"
        if kick:
            return "Kick"
        if lift > -0.6:
            return "Knee raise / leg lift"
        if part == "lower" and float(np.ptp(drop)) > 0.18:
            return "Crouch / rise"
        if low < 0.65 and part == "lower":
            return "Low stance move"
        if span > 0.35:
            return "Step / lunge"
        return "Stance shift"
    if part == "upper":
        still_hips = {**poses, "Hips": np.repeat(sk.q["Hips"][None], len(poses["Hips"]), 0)}   # the torso's own motion
        P, W = fk(sk, still_hips, ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"], a, b)
        chest = qmul(W[3], qinv(np.repeat(sk.W["Spine2"][None], b - a + 1, 0)))
        head = qmul(qmul(W[5], qinv(np.repeat(sk.W["Head"][None], b - a + 1, 0))), qinv(chest))
        up = qrot(chest, np.repeat(np.array([[0, 1.0, 0]]), b - a + 1, 0))
        yaw = np.degrees(np.unwrap(2 * np.arctan2(chest[:, 1], chest[:, 3])))     # swing-twist: steady in deep bends
        pitch = np.degrees(np.arctan2(up[:, 2], up[:, 1]))
        roll = np.degrees(np.arctan2(up[:, 0], up[:, 1]))
        rng = [float(np.ptp(yaw)), float(np.ptp(pitch)), float(np.ptp(roll))]
        hr = float(qang(head, head[:1]).max())
        if h == "down":
            return "Fall / knocked down"
        if h == "hit":
            return "Hit reaction"
        if h == "roll":
            return "Roll / dodge"
        if h == "walk":
            return "Walk / run torso"
        if h == "emote":
            return "Gesture / emote"
        if max(rng) < 12:
            return "Head turn / nod" if hr > 20 else "Breathe / sway"
        if max(rng) < 25 and hr > max(rng) * 1.5:
            return "Head turn / nod"
        top = int(np.argmax(rng))
        if top == 0:
            return "Twist"
        if top == 2:
            return "Side lean"
        if pitch.min() < -10 and -pitch.min() > pitch.max() * 0.6:
            return "Lean back"
        return "Bend forward" if pitch[-1] >= pitch[0] else "Straighten up"
    if part == "hands":
        q = poses[S + "Hand"][a:b + 1]
        rel = qmul(qinv(np.repeat(sk.q[S + "Hand"][None], len(q), 0)), q)
        axis = sk.t[S + "HandMiddle1"] / np.linalg.norm(sk.t[S + "HandMiddle1"])
        twist = np.degrees(2 * np.arctan2(rel[:, :3] @ axis, rel[:, 3]))
        twist = (twist + 180) % 360 - 180
        bend = qang(rel, rel[:1])
        speed = float((qang(q[1:], q[:-1]) * FPS).max())
        if h == "down":
            return "Fall / knocked down"
        n_rev = reversals(bend, 18)
        if n_rev >= 4 and n_rev / max(dur, 0.1) >= 2.5:
            return "Wrist wave / shake"
        if speed > 240:
            return "Fast wrist move"
        if float(np.ptp(twist)) > 0.7 * float(bend.max()):
            return "Wrist turn (roll)"
        return "Wrist bend"
    if part == "fingers":
        curl = []
        for f in FING:
            c = sum(qang(poses[S + "Hand" + f + str(i)][a:b + 1], np.repeat(sk.q[S + "Hand" + f + str(i)][None], b - a + 1, 0))
                    for i in (1, 2, 3))
            curl.append(c)
        curl = np.array(curl)                              # (5, T) degrees of bend from the flat rest hand
        mean = curl[1:].mean(0)
        end = curl[:, -1]
        if reversals(mean, 25) >= 2:
            return "Finger wiggle / flex"
        if end[1] < 50 and end[2:].min() > 110:
            return "Point"
        if mean[-1] - mean[0] > 30:
            return "Close into fist / grip"
        if mean[0] - mean[-1] > 30:
            return "Open / release"
        return "Grip adjust"
    if part == "feet":
        P, W = fk(sk, poses, ["Hips", S + "UpLeg", S + "Leg", S + "Foot", S + "ToeBase"], a, b)
        rel = qmul(qinv(np.repeat(sk.q[S + "Foot"][None], b - a + 1, 0)), poses[S + "Foot"][a:b + 1])
        d = qrot(rel, np.repeat(sk.t[S + "ToeBase"][None], b - a + 1, 0))
        d0 = sk.t[S + "ToeBase"]
        side_ang = np.degrees(np.arccos(np.clip((d / np.linalg.norm(d, axis=1)[:, None]) @ (d0 / np.linalg.norm(d0)), -1, 1)))
        toe = qrot(qmul(W[3], qinv(np.repeat(sk.W[S + "Foot"][None], b - a + 1, 0))), np.repeat(np.array([[0, 0, 1.0]]), b - a + 1, 0))
        shank = P[3] - P[2]
        shank /= np.linalg.norm(shank, axis=1)[:, None]
        local_toe = P[4] - P[3]
        local_toe /= np.linalg.norm(local_toe, axis=1)[:, None]
        ankle = np.degrees(np.arccos(np.clip((shank * local_toe).sum(1), -1, 1)))   # small = toes pointed
        del toe, side_ang
        if h == "walk":
            return "Walk / run foot roll"
        if reversals(ankle, 15) >= 2:
            return "Foot roll / tap"
        d = ankle[-1] - ankle[0]
        if d < -15:
            return "Point the foot"
        if d > 15:
            return "Flex the foot"
        return "Ankle turn"
    q = poses[S + "ToeBase"][a:b + 1]
    if h == "walk":
        return "Walk / run toe push"
    bend = qang(q, np.repeat(sk.q[S + "ToeBase"][None], len(q), 0))
    if reversals(bend, 12) >= 2:
        return "Toe tap / wiggle"
    return "Toes bend" if bend[-1] >= bend[0] else "Toes straighten"


# ---------------------------------------------------------------- storing
def reduce_keys(q, extra, tol=6.0):
    """sample indices to keep so that nlerp between them stays within tol degrees (and 1.5 % of body height)."""
    n = q.shape[0]
    keys = {0, n - 1}

    def fit(a, b):
        if b - a < 2:
            return
        u = (np.arange(a + 1, b) - a) / (b - a)
        x = q[b]
        x = np.where(((q[a] * x).sum(-1) < 0)[..., None], -x, x)
        g = q[a][None] + (x - q[a])[None] * u[:, None, None]
        g /= np.linalg.norm(g, axis=-1, keepdims=True)
        err = qang(g, q[a + 1:b]).max(1) / tol
        if extra is not None:
            err = np.maximum(err, np.abs(extra[a] + (extra[b] - extra[a]) * u - extra[a + 1:b]) / 0.015)
        i = int(np.argmax(err))
        if err[i] > 1:
            keys.add(a + 1 + i)
            fit(a, a + 1 + i)
            fit(a + 1 + i, b)

    fit(0, n - 1)
    return sorted(keys)


def pack_quats(q):
    return base64.b64encode(np.round(np.clip(q, -1, 1) * 127).astype(np.int8).tobytes()).decode()


def nice(name):
    return re.sub(r"\s+", " ", re.sub(r"[_]+", " ", name.split("__")[-1])).strip()


# ---------------------------------------------------------------- main
def build(stats=False):
    sk = Skel()
    clusters = {p: Cluster(PARTS[p][4]) for p in PARTS}
    hip0 = sk.P["Hips"][1]
    seen = collections.Counter()
    for path, src in sources():
        j, b = r.read_glb(path)
        if not same_skeleton(j, sk):
            print("skipped (own rig):", os.path.relpath(path, ROOT))
            continue
        names = [n.get("name", "") for n in j["nodes"]]
        ex = (j.get("scenes", [{}])[0].get("extras") or {})
        meta = ex.get("pb_keys") or {}
        moves = ex.get("pb_moves") or {}
        hip_rest = [n for n in j["nodes"] if n.get("name") == "Hips"][0].get("translation", [0, 0, 0])
        for anim in j.get("animations", []):
            an = anim.get("name", "")
            if re.search(r"additive|_msa\b|t ?pose|a ?pose", an, re.I):
                seen["left out"] += 1
                continue
            seen["clips"] += 1
            poses, hips, dur = sample_clip(j, b, anim, meta, sk, names)
            if dur < 0.15:
                continue
            m = moves.get(an) or {}
            label = m.get("name") or nice(an)
            h_w = qrot(np.repeat(sk.PW("Hips")[None], len(hips), 0), hips - np.array(hip_rest))[:, 1]
            hy = (hip0 + h_w) / hip0                       # hips height, 1 = standing
            for part, (sided, own, _, still, _m) in PARTS.items():
                for side in (("R", "L") if sided else ("B",)):
                    bones = [mirror_name(x) for x in own] if side == "L" else own
                    q = np.stack([poses[x] for x in bones], 1)
                    for a, c in windows(q, hy if part == "lower" else None):
                        cut = q[a:c + 1]
                        rng = max(float(qang(cut, cut[:1]).max()), float(qang(cut, cut[-1:]).max()))
                        if rng < still and not (part == "lower" and np.ptp(hy[a:c + 1]) > 0.08):
                            continue
                        seen["cuts " + part] += 1
                        if side == "L":
                            cut = np.stack([sk.mirror(x, cut[:, i]) for i, x in enumerate(bones)], 1)
                        keep = carried(part)
                        local = {}
                        for x in keep:
                            if side == "L":
                                local[x] = sk.mirror(mirror_name(x), poses[mirror_name(x)][a:c + 1])
                            else:
                                local[x] = poses[x][a:c + 1]
                        small = {x: resample(v[:, None], CMP)[:, 0] for x, v in local.items()}
                        if part == "lower":                 # the turn it starts with does not matter; turning does
                            yaw0 = yaw_of(sk, small["Hips"][:1])[0]
                            off = np.array([0, np.sin(-yaw0 / 2), 0, np.cos(-yaw0 / 2)])
                            P = np.repeat(sk.PW("Hips")[None], CMP, 0)
                            small["Hips"] = qmul(qinv(P), qmul(np.repeat(off[None], CMP, 0), qmul(P, small["Hips"])))
                        feat = feature(sk, part, small, CMP)
                        if part == "lower":                 # hips height counts too (in leg lengths)
                            yy = np.interp(np.linspace(0, c - a, CMP), np.arange(c - a + 1), hy[a:c + 1])
                            up = np.zeros((CMP, 1, 3))
                            up[:, 0, 1] = (yy - 1.0) * hip0 / length_of(sk, "leg")
                            feat = np.concatenate([feat, up], 1)
                        kind = classify(sk, part, poses, hy, a, c, label, side)
                        item, new = clusters[part].add(feat, (c - a) / FPS, kind)
                        if new:
                            item.update(poses=np.stack([local[x] for x in keep], 1), bones=keep,
                                        hy=hy[a:c + 1] if part == "lower" else None, name=label, src=src,
                                        ms=int(round((c - a) / FPS * 1000)), t0=round(a / FPS, 2))
        print(f"{src}: {len(j.get('animations', []))} clips", flush=True)
    write(sk, clusters, seen, stats)


def write(sk, clusters, seen, stats):
    used = sorted({x for p in PARTS for x in carried(p)} | {x for p in PARTS for x in carried(p)})
    chain = set()
    for x in used + [mirror_name(x) for x in used] + ["LeftHand", "RightHand"]:
        for tip in (x, x + "4" if re.search(r"(Thumb|Index|Middle|Ring|Pinky)3$", x) else x):
            k = tip
            while k:
                chain.add(k)
                k = sk.par.get(k)
    for x in ("HeadTop_End", "LeftToe_End", "RightToe_End"):
        if x in sk.q:
            chain.add(x)
    chain |= {k[:-1] + "4" for k in chain if re.search(r"(Thumb|Index|Middle|Ring|Pinky)3$", k) and k[:-1] + "4" in sk.q}
    order = []

    def add(k):
        if k in order:
            return
        if sk.par[k] in chain:
            add(sk.par[k])
        order.append(k)

    for k in sk.name:
        if k in chain:
            add(k)
    rnd = lambda v: [round(float(x), 6) for x in v]
    skel = [[k, sk.par[k] if sk.par[k] in chain else None, rnd(sk.q[k]), rnd(sk.t[k])] for k in order]
    parts = {}
    for part, cl in clusters.items():
        items = []
        names = collections.Counter()
        for it in cl.items:
            it["type"] = it["votes"].most_common(1)[0][0]
        for it in sorted(cl.items, key=lambda i: (i["type"], -i["same"], i["name"].lower(), i["src"], i["t0"])):
            q = it["poses"]
            keys = reduce_keys(q, it["hy"])
            data = {}
            for i, x in enumerate(it["bones"]):
                col = q[keys, i]
                if float(qang(q[:, i], q[:1, i]).max()) < 2.0:
                    col = col[:1]                              # held still: one value
                    if float(qang(col[0], sk.q[x])) < 2.0:
                        continue                               # at rest the whole time: not stored
                data[x] = pack_quats(col)
            nm = it["name"]
            names[(it["type"], nm)] += 1
            if names[(it["type"], nm)] > 1:
                nm = f"{nm} ({names[(it['type'], nm)]})"
            n = q.shape[0]
            e = {"t": it["type"], "n": nm, "s": it["src"], "at": it["t0"], "ms": it["ms"], "c": it["same"],
                 "k": [round(k / (n - 1), 4) for k in keys], "b": data}
            if it["hy"] is not None:
                e["y"] = [round(float(it["hy"][k]), 3) for k in keys]
            items.append(e)
        parts[part] = items
    head = ('/* GENERATED by v3/tools/part_anims.py (do not edit): the body part animation library of Rig Forge 3D.\n'
            '   skel = shared body rest skeleton [name, parent, local q, local t]; parts[part] = [{t type, n name, s source,\n'
            '   ms, c cuts merged into it, k key times 0..1, b {bone: base64 int8 quaternions (x127), one per key or one}, y hips\n'
            '   height (1 = standing)}]. Sided parts are stored as the RIGHT side. */\n')
    body = json.dumps({"v": 1, "skel": skel, "parts": parts}, separators=(",", ":"))
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write(head + "window.PB_PARTANIMS=" + body + ";\n")
    print(dict(seen))
    print("written", os.path.relpath(OUT, ROOT), round(os.path.getsize(OUT) / 1e6, 2), "MB")
    for part, items in parts.items():
        c = collections.Counter(i["t"] for i in items)
        print(f"{part}: {len(items)}", dict(c.most_common()) if stats else "")


if __name__ == "__main__":
    build("--stats" in sys.argv)

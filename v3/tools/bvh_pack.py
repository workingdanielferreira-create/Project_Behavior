"""BVH mocap -> a Rig Forge 3D move pack (Daniel 2026-12-16: "find as many good quality feminine animations").

Same result as ue_pack.py (characters/ual_swordsman/packs/<Name>.glb, key poses on the shared body, Rig Forge 3D lists
it as "Pack · <Name>"), and the same retarget maths (ue_pack.Source / Target: each mapped body bone takes the source
bone's world rotation change from its rest, after a rest direction alignment; Hips follows the pelvis scaled by hip
height, root motion kept). Only the reader is new: a BVH file holds its rest skeleton (OFFSETs, zero rotations) and
Euler channels in a stated order, so nothing has to be detected.

Bones are found by STRUCTURE, not by name (BVH sets name them differently: 100STYLE calls the upper arm
"RightShoulder", Mixamo calls the clavicle that): hips = the joint with the two leg chains and the spine; chest = the
first spine joint that branches; arm chain = clavicle, upper arm, forearm, hand (no clavicle if it has 3); leg chain =
thigh, shin, foot, toe; side from the name (Left / L / _l). Each clip is turned to face the body's forward and starts
at the origin (facing = the hips' left-right line; a straight walk / run is turned to travel exactly forward / back /
left / right, a turning move keeps its turn: Clip.cut "auto").

    python bvh_pack.py 100style <folder of 100STYLE .bvh + Frame_Cuts.csv> [Name] [--check]
    python bvh_pack.py cologne  <folder of Cologne .bvh + takes.tsv>        [Name] [--check]
    python bvh_pack.py bandai   <Bandai-Namco-Research-Motiondataset folder> [Name] [--check] [--style feminine]
    python bvh_pack.py info     <file.bvh>

The sources (licences, what each holds, where to download) are listed in v3/tools/library/feminine_sources.md.
"""
import csv
import glob
import os
import re
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import retarget2d as r  # noqa: E402
import ue_pack as up  # noqa: E402


# ---------------------------------------------------------------- BVH reader
def read_bvh(path):
    """-> names, parents, offsets (B, 3), channels [(joint, [names])], rate, motion (F, C)."""
    with open(path, "r", errors="replace") as f:
        txt = f.read()
    head, _, motion = txt.partition("MOTION")
    tok = head.split()
    names, parents, offs, chans, stack = [], [], [], [], []
    i, last = 0, -1
    while i < len(tok):
        t = tok[i]
        if t in ("ROOT", "JOINT"):
            names.append(tok[i + 1])
            parents.append(stack[-1] if stack else -1)
            offs.append([0.0, 0.0, 0.0])
            chans.append([])
            last = len(names) - 1
            i += 2
        elif t == "End":                                  # End Site: skip its block
            depth, i = 0, i + 2
            while True:
                if tok[i] == "{":
                    depth += 1
                elif tok[i] == "}":
                    depth -= 1
                    if depth == 0:
                        break
                i += 1
            i += 1
        elif t == "{":
            stack.append(last)
            i += 1
        elif t == "}":
            stack.pop()
            i += 1
        elif t == "OFFSET":
            offs[stack[-1]] = [float(x) for x in tok[i + 1:i + 4]]
            i += 4
        elif t == "CHANNELS":
            n = int(tok[i + 1])
            chans[stack[-1]] = tok[i + 2:i + 2 + n]
            i += 2 + n
        else:
            i += 1
    lines = motion.strip().split("\n")
    nf = int(lines[0].split(":")[1])
    ft = float(lines[1].split(":")[1])
    data = np.array(" ".join(lines[2:2 + nf]).split(), dtype=np.float64)
    nc = sum(len(c) for c in chans)
    data = data[:(len(data) // nc) * nc].reshape(-1, nc)
    return names, parents, np.array(offs), chans, 1.0 / ft, data


def _qaxis(axis, deg):
    a = np.radians(deg) / 2
    q = np.zeros(deg.shape + (4,))
    q[..., "XYZ".index(axis)] = np.sin(a)
    q[..., 3] = np.cos(a)
    return q


def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(a, -1, 0)
    bx, by, bz, bw = np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by,
                     aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw,
                     aw * bw - ax * bx - ay * by - az * bz], -1)


def local_keys(names, offs, chans, data):
    """Euler channels -> local quaternions (F, B, 4) xyzw (R = R_ch1 R_ch2 R_ch3) and positions (F, B, 3)."""
    F, B = len(data), len(names)
    q = np.zeros((F, B, 4))
    q[..., 3] = 1
    p = np.repeat(offs[None], F, 0).astype(np.float64)
    c = 0
    for bi, ch in enumerate(chans):
        for name in ch:
            v = data[:, c]
            c += 1
            if name.endswith("rotation"):
                q[:, bi] = qmul(q[:, bi], _qaxis(name[0].upper(), v))
            elif name.endswith("position"):
                p[:, bi, "XYZ".index(name[0].upper())] = v
    return q, p


# ---------------------------------------------------------------- skeleton by structure -> UE mannequin names
def _side(n):
    s = n.lower()
    if re.search(r"(^|[^a-z])l([^a-z]|$)|left|_l$|^l_|\.l$", s):
        return "l"
    if re.search(r"(^|[^a-z])r([^a-z]|$)|right|_r$|^r_|\.r$", s):
        return "r"
    return None


def ue_names(names, parents):
    """Rename the mapped joints to the UE mannequin names ue_pack.Source expects; others get an x_ prefix."""
    kids = {i: [] for i in range(len(names))}
    for i, pa in enumerate(parents):
        if pa >= 0:
            kids[pa].append(i)

    def chain(i):
        out = [i]
        while kids[out[-1]]:
            out.append(kids[out[-1]][0])
        return out

    def depth(i):
        return 1 + max((depth(k) for k in kids[i]), default=0)
    hips = next(i for i in range(len(names)) if len(kids[i]) >= 3)
    legs, spine0 = {}, None
    for k in kids[hips]:
        s = _side(names[k])
        if s and depth(k) >= 4 and s not in legs:
            legs[s] = chain(k)
        else:
            spine0 = k if spine0 is None or depth(k) > depth(spine0) else spine0
    sp = [spine0]
    while len(kids[sp[-1]]) == 1:
        sp.append(kids[sp[-1]][0])
    chest = sp[-1]
    arms, neck = {}, None
    for k in kids[chest]:
        s = _side(names[k])
        if s and s not in arms:
            arms[s] = chain(k)
        else:
            neck = k
    out = ["x_" + n for n in names]
    out[hips] = "pelvis"
    pick = sp if len(sp) <= 3 else [sp[0], sp[-2], sp[-1]]
    ids = {1: ["spine_01"], 2: ["spine_01", "spine_03"], 3: ["spine_01", "spine_02", "spine_03"]}[len(pick)]
    for j, nm in zip(pick, ids):
        out[j] = nm
    nk = chain(neck)
    out[nk[0]] = "neck_01"
    out[nk[-1] if len(nk) > 1 else nk[0]] = "head"
    for s, c in arms.items():
        c = c[:4] if len(c) >= 4 else [None] + c[:3]
        for j, nm in zip(c, ("clavicle", "upperarm", "lowerarm", "hand")):
            if j is not None:
                out[j] = "%s_%s" % (nm, s)
    for s, c in legs.items():
        for j, nm in zip(c[:4], ("thigh", "calf", "foot", "ball")):
            out[j] = "%s_%s" % (nm, s)
    return out


TURN_DEG = 30.0      # cut "auto": a move that turns more than this (first 0.4 s vs last) keeps its turn
TRAVEL_MIN = 0.5     # ... travels if the hips end at least this x hip height away (in a line: STRAIGHT)
STRAIGHT = 0.12      # ... a line = the hips never stray more than this x the distance from start-to-end
SNAP_DEG = 35.0      # ... and its heading is snapped onto forward / back / left / right when this close,
FACE_DEG = 10.0      # ... turning its facing at most this far off forward for it


class Clip:
    """One BVH file read and mapped: src (ue_pack.Source), q / p local keys, rate."""

    def __init__(self, path, upright=None):
        """upright = {bone name: local quaternion} that counts as standing straight for the spine / neck / head
        (the performer's neutral stance, see neutral_spine); None = the file's own rest."""
        names, parents, offs, chans, rate, data = read_bvh(path)
        self.path, self.rate = path, rate
        self.ue = ue_names(names, parents)
        bones = [{"name": n, "parent": pa, "q": [0, 0, 0, 1], "p": list(o)} for n, pa, o in zip(self.ue, parents, offs)]
        self.q, self.p = local_keys(names, offs, chans, data)
        if upright:
            for bo in bones:
                if bo["name"] in upright:
                    bo["q"] = list(upright[bo["name"]])
        self.src = up.Source(bones, conv=(False, False))
        if self.src.bend > 30:
            # zero rotations are no pose here (Bandai Namco: every OFFSET along X, the joint orients live in the
            # keys): the first frame (standing) is the rest instead
            for bi, bo in enumerate(bones):
                bo["q"], bo["p"] = list(self.q[0, bi]), list(self.p[0, bi])
            self.src = up.Source(bones, conv=(False, False))
            # that frame's head-over-feet line leans (mid stride), so take "up" from the world axis instead (else a
            # walk's forward travel turns partly into a climb)
            G = self.src.G
            k = int(np.argmax(np.abs(G[1])))
            u = np.zeros(3)
            u[k] = np.sign(G[1][k])
            # left / forward from the HIPS' left-right line, not the toes (Daniel 2026-12-16: moves "positioned to the
            # right rather than center and facing forward"): standing feet splay out unevenly, and a toe-based forward
            # put that frame's hips 5-20 deg off the body's forward, so every run / walk crabbed sideways
            P = self.src.restP
            x = P[self.src.ix["thigh_l"]] - P[self.src.ix["thigh_r"]]
            x = r.unit(x - np.dot(x, u) * u)
            if np.dot(x, G[0]) < 0:
                x = -x
            fixG = np.array([x, u, np.cross(x, u)])
        else:
            fixG = None
        if fixG is not None:
            self.src.G = fixG
        # rest standing on the floor at the origin, like the keys (mocap floor = 0): pelvis above the origin, toes at
        # height 0 (a BVH rest has its root at 0, so the hip height ratio would read the feet 1 m low)
        u = self.src.G[1]
        P = self.src.restP
        pel = P[self.ix("pelvis")]
        low = min(P[self.ix(n)] @ u for n in ("ball_l", "ball_r", "foot_l", "foot_r"))
        root = next(i for i, pa in enumerate(parents) if pa < 0)
        bones[root]["p"] = list(np.array(bones[root]["p"]) - (pel - (pel @ u) * u) - low * u)
        self.src = up.Source(bones, conv=(False, False))
        if fixG is not None:
            self.src.G = fixG
        self.src.kind = "BVH"
        self.parents = parents
        self.up = self.src.G[1]                          # source up axis

    def world(self, a=0, b=None):
        W, P = up.fk(self.parents, self.q[a:b], self.p[a:b])
        return W, P

    def ix(self, n):
        return self.src.ix[n]

    def cut(self, a, b, face="auto"):
        """Frames a..b turned to face the body's forward, pelvis starting at the origin -> (q, p).

        face: "mean" = the hips' mean left-right line over the frames faces forward; "start" = the first 0.4 s do (a
        move that turns: it starts facing forward and the turn stays); "auto" (Daniel 2026-12-16 "center and facing
        forward") = a move that travels in a straight line is turned by its mean line and then so it travels exactly
        forward / back / left / right (the nearest of the four to its own heading, within SNAP_DEG; never turning its
        mean facing more than FACE_DEG off forward for it); one that stays
        put goes by its mean line unless it turns more than TURN_DEG (first 0.4 s vs last); anything else (a turn, a
        curved path) goes by "start", so its turn stays."""
        q, p = self.q[a:b + 1].copy(), self.p[a:b + 1].copy()
        _, P = up.fk(self.parents, q, p)
        u = r.unit(self.up)
        lat = P[:, self.ix("thigh_l")] - P[:, self.ix("thigh_r")]
        flat = lambda v: v - np.outer(v @ u, u) if v.ndim == 2 else v - (v @ u) * u  # noqa: E731
        turn = lambda m, t: np.arctan2(np.dot(np.cross(m, t), u), np.dot(m, t))      # noqa: E731  m -> t about up
        n0 = max(1, int(0.4 * self.rate))
        lat = flat(lat)
        lat = lat / (np.linalg.norm(lat, axis=1)[:, None] + 1e-9)
        t = r.unit(flat(self.src.G[0]))              # the source way the retarget maps onto the body's left
        line = None                                   # a straight walk / run: its unit heading
        pel = flat(P[:, self.ix("pelvis")])
        d = pel[-1] - pel[0]
        ln = float(np.linalg.norm(d))
        if ln > TRAVEL_MIN * float(self.src.restP[self.ix("pelvis")] @ u):
            if float(np.abs((pel - pel[0]) @ np.cross(u, d / ln)).max()) / ln < STRAIGHT:
                line = d / ln
        if face == "auto":
            same = abs(np.degrees(turn(r.unit(lat[:n0].mean(0)), r.unit(lat[-n0:].mean(0))))) < TURN_DEG and \
                np.linalg.norm(lat.mean(0)) > 0.95                  # and never faced far away in between (a circle)
            face = "mean" if same or line is not None else "start"
        m = r.unit((lat if face == "mean" else lat[:n0]).mean(0))
        ang = turn(m, t)
        if face == "mean" and line is not None:
            rel = turn(np.cross(m, u), line)                                          # heading from the facing
            k = np.round(rel / (np.pi / 2)) * (np.pi / 2)
            if abs(rel - k) < np.radians(SNAP_DEG):
                # facing wins (walk / run clips are no root motion in the game, glbPrepRM: the fighter moves the way
                # it faces): the hips stay within FACE_DEG of forward and only the rest of a twist (a style that runs
                # turned, e.g. 100STYLE Neutral run back) is left in the heading
                ang -= np.clip(rel - k, -np.radians(FACE_DEG), np.radians(FACE_DEG))
        Rq = np.concatenate([u * np.sin(ang / 2), [np.cos(ang / 2)]])
        R = r.q2m(Rq)
        roots = [i for i, pa in enumerate(self.parents) if pa < 0]
        pel0 = flat(R @ P[0, self.ix("pelvis")])
        for ri in roots:
            q[:, ri] = qmul(np.broadcast_to(Rq, q[:, ri].shape), q[:, ri])
            p[:, ri] = p[:, ri] @ R.T - pel0
        return q, p


def features(clip, a, b, step):
    """Pose features per frame (joint positions about the pelvis, height kept), pelvis path, hips' left-right line."""
    _, P = clip.world(a, b)
    P = P[::step]
    u = r.unit(clip.up)
    pel = P[:, clip.ix("pelvis")]
    rel = P - (pel - np.outer(pel @ u, u))[:, None]
    keys = [clip.ix(n) for n in up.Source.NEED]
    lat = P[:, clip.ix("thigh_l")] - P[:, clip.ix("thigh_r")]
    lat = lat - np.outer(lat @ u, u)
    return rel[:, keys].reshape(len(P), -1), pel - np.outer(pel @ u, u), lat / np.linalg.norm(lat, axis=1)[:, None]


def find_loop(clip, a, b, lo_s, hi_s, travel=0.0):
    """Best looping window inside frames a..b, lasting lo_s..hi_s seconds: start and end poses and joint speeds match,
    the hips turn < 25 deg over it, and (travel > 0) it moves at least travel x hip height per second (a stop or the
    turn at the end of the capture room is no walk cycle)."""
    step = max(1, int(round(clip.rate / 30)))
    f, pel, lat = features(clip, a, b, step)
    dt = step / clip.rate
    vel = np.vstack([np.diff(f, axis=0), np.diff(f, axis=0)[-1:]]) / dt
    sc = np.linalg.norm(f.reshape(len(f), -1, 3), axis=-1).mean() + 1e-6       # body size
    hip = float(clip.src.restP[clip.ix("pelvis")] @ r.unit(clip.up))
    lo, hi = max(2, int(round(lo_s / dt))), int(round(hi_s / dt))
    best = None
    n = len(f)
    if n <= lo + 2:
        return a, b
    for s in range(0, n - lo - 1, 2):
        e = np.arange(s + lo, min(n, s + hi + 1))
        if not len(e):
            continue
        d = np.linalg.norm(f[e] - f[s], axis=1) / sc + 0.08 * dt * np.linalg.norm(vel[e] - vel[s], axis=1) / sc
        bad = (lat[e] @ lat[s]) < np.cos(np.radians(25))
        if travel:
            speed = np.linalg.norm(pel[e] - pel[s], axis=1) / ((e - s) * dt)
            bad |= speed < travel * hip
        d = np.where(bad, np.inf, d)
        k = int(np.argmin(d))
        if np.isfinite(d[k]) and (best is None or d[k] < best[0]):
            best = (d[k], s, int(e[k]))
    if best is None:
        return None
    return a + best[1] * step, a + best[2] * step


# ---------------------------------------------------------------- sources
S100_MOVES = {"FW": ("Walk", "walk", 0.8, 1.8, .3), "FR": ("Run", "run", 0.5, 1.2, .8),
              "BW": ("Walk back", "walk back", 0.8, 1.8, .25), "BR": ("Run back", "run back", 0.5, 1.2, .5),
              "SW": ("Side step", "side step", 0.8, 2.0, .2), "SR": ("Side run", "side run", 0.5, 1.6, .4),
              "ID": ("Idle", "idle", 3.0, 6.0, 0)}                # category, label, loop s min / max, min travel
S100_STYLE = {"FairySteps": "Fairy steps", "GracefulArms": "Graceful arms", "WiggleHips": "Wiggle hips",
              "OnHeels": "On heels", "CrossOver": "Cross-over (catwalk)", "ArmsBehindBack": "Arms behind back",
              "TogetherStep": "Together step", "SwingShoulders": "Swing shoulders", "OnToesCrouched": "On toes crouched",
              "BouncyLeft": "Bouncy left", "BouncyRight": "Bouncy right", "KarateChop": "Karate chop"}


def neutral_spine(path):
    """The mean local turn of every bone from the pelvis up to the head in a neutral idle: the 100STYLE performer
    stands with the head ~26 deg and the chest ~15 deg forward of the BVH rest line, which the retarget would read as
    a hunch in every move; taking the neutral stance as "upright" keeps the styles' own lean and drops that."""
    c = Clip(path)
    kids = {}
    for i, pa in enumerate(c.parents):
        kids.setdefault(pa, []).append(i)
    head, chain = c.ix("head"), []
    i = c.parents[head]
    while i >= 0 and i != c.ix("pelvis"):
        chain.append(i)
        i = c.parents[i]
    out = {}
    for bi in chain + [head]:
        q = c.q[:, bi].copy()
        q[np.sum(q * q[:1], -1) < 0] *= -1
        m = q.mean(0)
        out[c.ue[bi]] = m / np.linalg.norm(m)
    return out


def src_100style(folder):
    """Every <Style>_<FW|FR|BW|BR|SW|SR|ID>.bvh in the folder: one looping cycle each, cut inside Frame_Cuts.csv."""
    cuts = {}
    fc = os.path.join(folder, "Frame_Cuts.csv")
    if os.path.exists(fc):
        for row in csv.DictReader(open(fc)):
            cuts[row["STYLE_NAME"]] = row
    ref = os.path.join(folder, "Neutral_ID.bvh")
    upright = neutral_spine(ref) if os.path.exists(ref) else None
    for f in sorted(glob.glob(os.path.join(folder, "*.bvh"))):
        m = re.match(r"(.+)_(FW|FR|BW|BR|SW|SR|ID)\.bvh$", os.path.basename(f))
        if not m:
            continue
        style, mv = m.groups()
        cat, label, lo, hi, travel = S100_MOVES[mv]
        clip = Clip(f, upright)
        a, b = 0, len(clip.q) - 1
        row = cuts.get(style)
        if row and row.get(mv + "_START", "N/A") != "N/A":
            a, b = int(row[mv + "_START"]), min(b, int(row[mv + "_STOP"]))
        loop = find_loop(clip, a, b, lo, hi, travel)
        if loop is None:
            print("  no clean loop in %s (skipped)" % os.path.basename(f))
            continue
        a, b = loop
        nice = S100_STYLE.get(style, style)
        yield clip, a, b, "auto", cat, "%s %s" % (nice, label), "100STYLE %s_%s.bvh frames %d-%d" % (style, mv, a, b)


def _raised(P, ix):
    """per frame: either arm not yet hanging (hand less than 0.85 arm length below the shoulder)."""
    out = np.zeros(len(P), bool)
    for s in "lr":
        arm = P[:, ix("hand_" + s)] - P[:, ix("upperarm_" + s)]
        out |= -arm[:, 1] < 0.85 * (np.linalg.norm(arm, axis=1) + 1e-6)
    return out


def _tpose(P, ix):
    """per frame: both arms stretched out sideways (the calibration T-pose at the start / end of a take)."""
    out = np.ones(len(P), bool)
    for s in "lr":
        arm = P[:, ix("hand_" + s)] - P[:, ix("upperarm_" + s)]
        ln = np.linalg.norm(arm, axis=1) + 1e-6
        out &= (np.abs(arm[:, 1]) / ln < 0.35)
    return out


# None = left out: the calibration T-pose, and moves that need stairs / a box under the feet
COLOGNE_CAT = [("t pose|ascending|climb|obstacle", None), ("dancing|discofox|dance", "Dance"),
               ("boxing|tantrum|rage", "Attack"),
               ("tennis", "Sport"), ("running|sprint|jogging", "Run"), ("waving", "Gesture"), ("jump", "Jump"),
               ("crouch", "Crouch"), ("walk|ambling|tiptoe", "Walk")]
PATH_WORDS = {"straightforward", "winding", "circular", "suit oversized"}


def src_cologne(folder):
    """Every take in takes.tsv (file, description from the database: actor, gender, role, mood, movement); the
    calibration T-pose at the start / end of each take is trimmed."""
    rows = [ln.rstrip("\n").split("\t") for ln in open(os.path.join(folder, "takes.tsv"))]
    seen = {}
    for u, desc in rows:
        f = os.path.join(folder, os.path.basename(u))
        if not os.path.exists(f):
            continue
        w = desc.split()
        actor = w[0] if w[1] in "fm" else " ".join(w[:2])
        rest = desc[len(actor):].split(None, 3)          # gender, role, mood, movement
        if len(rest) < 4 or rest[0] != "f":
            continue
        role, mood, move = rest[1], rest[2], rest[3].strip(" ,").replace(", suit oversized", "").replace("suit oversized", "")
        cat = next((c for rx, c in COLOGNE_CAT if re.search(rx, move.lower())), "Other")
        if cat is None:
            continue
        try:
            clip = Clip(f)
        except Exception as e:                            # noqa: BLE001
            print("  unreadable %s (%s), skipped" % (os.path.basename(f), e))
            continue
        _, P = clip.world()
        tp = _tpose(P, clip.ix)
        a, b = 0, len(P) - 1
        while a < b and tp[a]:
            a += 1
        while b > a and tp[b]:
            b -= 1
        # then the arms coming down from / going up to the T-pose (up to 1 s; a take that keeps them out is kept)
        up_arm = _raised(P, clip.ix)
        lim = int(1.0 * clip.rate)
        a0, b0 = a, b
        while a < b and a - a0 < lim and up_arm[a]:
            a += 1
        while b > a and b0 - b < lim and up_arm[b]:
            b -= 1
        if (b - a) / clip.rate < 0.5:
            continue
        label = ", ".join(t.strip() for t in move.split(",") if t.strip() and t.strip() not in PATH_WORDS)
        tag = " ".join(x for x in (role if role.lower() not in ("neutral", "human") else "",
                                   mood if mood.lower() != "neutral" else "") if x)
        name = "%s %s%s" % (actor, label, " (%s)" % tag.lower() if tag else "")
        n = seen[name] = seen.get(name, 0) + 1
        if n > 1:
            name += " %d" % n
        yield clip, a, b, "auto", cat, name, "Cologne MoCap DB, %s: %s (%s)" % (actor, desc, os.path.basename(f))


BANDAI_CAT = [("walk-turn", "Turn"), ("walk-back|walk-left|walk-right", "Walk"), ("walk", "Walk"), ("run|dash", "Run"),
              ("wave|bye", "Wave"), ("raise", "Gesture"), ("bow|guide|respond|call", "Gesture"),
              ("kick|punch|slash", "Attack"), ("dance", "Dance")]


def src_bandai(folder, style="feminine"):
    """Every dataset-<n>_<content>_<style>_<id>.bvh of that style under the folder (both datasets)."""
    for f in sorted(glob.glob(os.path.join(folder, "**", "*.bvh"), recursive=True), key=str.lower):
        m = re.match(r"dataset-(\d)_(.+)_([a-z-]+)_(\d+)\.bvh$", os.path.basename(f))
        if not m or m.group(3) != style:
            continue
        ds, content, _, num = m.groups()
        cat = next(c for rx, c in BANDAI_CAT if re.search(rx, content))
        clip = Clip(f)
        name = "%s %s (set %s)" % (content.replace("-", " ").capitalize(), num.lstrip("0") or "0", ds)
        yield clip, 0, len(clip.q) - 1, "auto", cat, name, "Bandai Namco Research Motiondataset-%s %s" % (
            ds, os.path.basename(f))


# ---------------------------------------------------------------- build
def build(items, name, pack_set, check=False, out=None):
    import keyreduce as kr
    tg = up.Target()
    clips, meta, cats = {}, {}, {}
    t0, worst_all = time.time(), 0.0
    for n, (clip, a, b, face, cat, nm, src) in enumerate(items):
        q, p = clip.cut(a, b, face)
        tg.cache.clear()            # the plan is cached by bone names; every file has its own rest (actor, first frame)
        times, poses, worst = tg.retarget(clip.src, q, p, clip.rate, check)
        worst_all = max(worst_all, worst)
        cid = re.sub(r"[^A-Za-z0-9_]+", "_", "%s__%s" % (cat, nm))[:120]
        # an idle's breathing / weight shift is smaller than the reducer's 3 cm: keep it (1 cm)
        clips[cid] = kr.reduce(tg.rig, times, poses, tol_body=0.01 if cat == "Idle" else kr.TOL_BODY)
        meta[cid] = {"name": nm, "cat": cat, "src": "%s: %s" % (name, src)}
        cats[cat] = cats.get(cat, 0) + 1
        print("  %4d %-12s %-48s %5.2fs %3d keys%s  %.0fs" % (
            n + 1, cat, nm[:48], times[-1], len(clips[cid][0]), "  gap %.1f deg" % worst if check else "",
            time.time() - t0), flush=True)
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", name).strip("_") or "Pack"
    out = os.path.abspath(out or os.path.join(up.OUT_DIR, safe + ".glb"))
    print("moves: " + ", ".join("%s %d" % kv for kv in sorted(cats.items())))
    if check:
        print("check: worst limb / spine direction gap %.2f deg" % worst_all)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    o, ob = r.pack(tg.j, tg.b, meshes=False, keep_anims=False, new_clips=clips, rig=tg.rig,
                   extras={"pb_moves": meta, "pb_pack": {"hero": name.replace("_", " "), "set": pack_set},
                           "pb_body": {"body": "ual_swordsman", "library": True}})
    total = r.save_glb(out, o, ob)
    print("wrote %s (%d KB, %d moves)" % (out, total // 1024, len(clips)))
    return out


def main(argv):
    a = list(argv)
    if len(a) < 2 or a[0] not in ("100style", "cologne", "bandai", "info"):
        print(__doc__)
        return
    cmd, folder = a[0], a[1]
    style = up._opt(a, "--style", "feminine")
    out = up._opt(a, "--out")
    flags = {x for x in a if x.startswith("--")}
    a = [x for x in a[2:] if not x.startswith("--")]
    if cmd == "info":
        c = Clip(folder)
        print("%d frames @ %.0f fps; %s" % (len(c.q), c.rate, c.src.describe()))
        print({n: m for n, m in zip(read_bvh(folder)[0], c.ue) if not m.startswith("x_")})
        return
    name = a[0] if a else {"100style": "Feminine_Styles", "cologne": "Feminine_Mocap", "bandai": "Feminine_NC"}[cmd]
    items = {"100style": lambda: src_100style(folder), "cologne": lambda: src_cologne(folder),
             "bandai": lambda: src_bandai(folder, style)}[cmd]()
    sets = {"100style": "BVH mocap (100STYLE, CC BY 4.0)", "cologne": "BVH mocap (Cologne MoCap DB, CC BY 4.0)",
            "bandai": "BVH mocap (Bandai Namco Research, CC BY-NC 4.0)"}
    build(items, name, sets[cmd], "--check" in flags, out)


if __name__ == "__main__":
    main(sys.argv[1:])

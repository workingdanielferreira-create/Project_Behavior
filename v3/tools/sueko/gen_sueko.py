"""Sueko's authored 3D clips (2026-12-12, Daniel: "create Sueko's moveset ... he can fly and fire energy beams ...
a unique mechanism"), written into characters/Sueko/Sueko.anim3d.json, then baked by v3/tools/anim3d.py.

    python v3/tools/sueko/gen_sueko.py [clip ...]     rewrite the clips (default: all)
    python v3/tools/anim3d.py Sueko --check            audit; without --check = bake into Sueko.glb
    bash v3/tools/sueko/review/go.sh <clip> <tag>      key stills + motion GIF (v3/tools/sueko/review/out/)

Sueko = a flying beam fighter who draws STARLINES with his beams and detonates them (v3/js/starline3d.js). His body
language: open palms (light comes out of them), long lines, a dancer's poise in the air rather than a brawler's guard.
Every beam hand is an open palm pushed out on a straight arm; the off hand counterweights low and wide.
Helpers (key / palm / meet / foot / air_feet) are Puck's (v3/tools/puck/gen_puck.py): chest / head in WORLD terms,
arms in body space (+Z = target, +X = his left, m).
"""
import json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'puck'))
sys.path.insert(0, os.path.join(HERE, '..'))
from gen_puck import key, palm, meet, foot, air_feet, arm, U, r3, REST_HIPS  # noqa: E402
from anim3d import rot_euler  # noqa: E402

OUT = os.path.join(HERE, '..', '..', '..', 'characters', 'Sueko', 'Sueko.anim3d.json')
OVER = {"spine": [1.0, 6], "R": [1.5, 8], "L": [1.5, 8], "Rfist": [1.75, 8], "Lfist": [1.75, 8], "head": [2.0, 10]}

# the one ready stance every ground move starts / ends on (so the J string chains pose to pose)
G_HIPS, G_HROT, G_CHEST, G_HEAD = [0, -0.10, 0.0], [-14, 8, 2], [-20, 14, 4], [-4, 8, 0]
G_FR, G_FL = (-0.15, -0.28), (0.14, 0.30)


def feet_ready(**kw):
    return foot(*G_FR, yaw=-28, knee=(-0.4, 0.1, 1)), foot(*G_FL, yaw=12, knee=(0.3, 0.1, 1))


def guard(t, ease, label="ready", lift=0.0):
    """Ready: weight on the back leg, right palm low by the hip (loaded), left palm out in front at chest height
    (aiming), fingers loose."""
    M = rot_euler(*G_CHEST)
    fR, fL = feet_ready()
    k = key(t, ease, [G_HIPS[0], G_HIPS[1] + lift, G_HIPS[2]], G_HROT, G_CHEST, G_HEAD,
            ([0, 0, 0.3], [-0.5, -1, -0.4], [0, 0, 1]), ([0, 0, 0.3], [0.5, -1, 0], [0, 0, 1]), fR, fL, label=label)
    k["R"] = palm(M, [0.03, -0.42, 0.06], [-0.5, -1, -0.6], [0.2, -0.6, 1], [0.1, 0.2, 1], 0.35, clav=[0, -6])
    k["L"] = palm(M, [-0.06, -0.20, 0.38], [0.5, -1, -0.1], [-0.3, -0.2, 1], [-0.2, 0.6, 1], 0.3, clav=[0, 10])
    return k


def lower(t, prev, sides, label="arms come down"):
    """An in-between on the way back to ready: the hands come down in front of the body, palms down, fingers
    forward, so the forearms turn over gradually instead of flipping on one frame."""
    k = json.loads(json.dumps(prev)); k["t"] = t; k["ease"] = "inout"; k["label"] = label
    M = rot_euler(*G_CHEST)
    if "R" in sides:
        k["R"] = palm(M, [0.02, -0.38, 0.22], [-0.6, -1, -0.3], [0, -1, 0.3], [0, 0.1, 1], 0.3, clav=[0, 0])
    if "L" in sides:
        k["L"] = palm(M, [-0.04, -0.34, 0.26], [0.6, -1, -0.3], [0, -1, 0.3], [0, 0.1, 1], 0.3, clav=[0, 6])
    return k


# ---------------------------------------------------------------- J string: Star Needles (N1 right, N2 left) + Lance (N3)
def needle(side):
    """One palm strike that fires a needle beam: coil, the hand drives straight out (arm locked, palm to the target,
    fingers up), the other hand snaps back to the hip; then the arm stays out a beat (the needle flies) and
    gathers back to ready. Travels a short step in."""
    s = 1 if side == "R" else -1         # +1: the right (near, -X) hand strikes
    K = [guard(0.0, "inout", "ready")]
    # 0.08 coil: the striking side pulls back, chest wrung away from it, the hand drawn back to the ribs
    M = rot_euler(-36 * s, 16, 6 * s)
    k = key(0.08, "in", [0, -0.12, -0.02], [-24 * s, 10, 3 * s], [-36 * s, 16, 6 * s], [-10 * s, 8, 0],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]), *feet_ready(), label="coil")
    hit = palm(M, [0.04 * s, -0.30, -0.12], [-0.6 * s, -1, -0.7], [0.4 * s, 0.1, 1], [0, 0.4, 1], 0.4, clav=[0, -18])
    off = palm(M, [-0.08 * s, -0.16, 0.36], [0.5 * s, -1, -0.1], [-0.2 * s, -0.2, 1], [-0.2 * s, 0.7, 1], 0.3, clav=[0, 14])
    k["R"], k["L"] = (hit, off) if s == 1 else (off, hit)
    K.append(k)
    # 0.14 STRIKE: the hips whip round, the chest follows past them; the striking arm locked straight at chest height,
    # palm out, fingers up; the free hand yanked back to the hip
    ch = [22 * s, 22, -4 * s]
    M = rot_euler(*ch)
    k = key(0.14, "snap", [0, -0.14, 0.16], [12 * s, 16, -3 * s], ch, [6 * s, 10, -2 * s],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]),
            foot(G_FR[0], G_FR[1] + 0.04, yaw=-20, pitch=25, knee=(-0.3, 0, 1)), foot(G_FL[0], G_FL[1] + 0.12, yaw=10, knee=(0.3, 0.1, 1)),
            label="STRIKE: palm out")
    hit = palm(M, [-0.10 * s, -0.06, 0.62], [-0.5 * s, -1, 0.1], [0, -0.45, 1], [0.05 * s, 1, 0.45], 0.1, clav=[-2, 26])
    off = palm(M, [0.06 * s, -0.42, -0.06], [0.5 * s, -1, -0.6], [-0.3 * s, 0.3, 1], [0, -0.2, 1], 0.4, clav=[0, -12])
    k["R"], k["L"] = (hit, off) if s == 1 else (off, hit)
    k["_M"] = ch
    k = aim(k, {("R" if s == 1 else "L"): [0.12 * s, -0.05, 1]})
    K.append(k)
    # 0.24 the needle flies: arm held out, the body settling into it (moving hold)
    k2 = json.loads(json.dumps(k)); k2["t"] = 0.24; k2["ease"] = "out"; k2["label"] = "hold: the needle flies"
    k2["hips"]["pos"] = r3([0, -0.16, 0.20]); K.append(k2)
    g = guard(0.42, "inout", "gather back to ready"); g["hips"]["pos"] = r3([0, -0.10, 0.22])
    for f_ in ("fR", "fL"):
        g[f_]["ankle"] = r3(np.array(g[f_]["ankle"]) + [0, 0, 0.16])
    K.append(g)
    return {"length": 0.42, "arm_space": "chest", "physics": True, "overlap": OVER,
            "about": "Star Needle (%s palm): coil, palm strike on a locked arm (needle beam at 0.14 s), held a beat, "
                     "back to ready." % ("right" if s == 1 else "left"), "keys": K}


def _solve(k):
    import anim3d
    B = getattr(_solve, "B", None) or anim3d.Body()
    _solve.B = B
    c = anim3d.full_keys(B, [{kk: vv for kk, vv in k.items() if kk != "_M"}])[0]
    c["arm_space"] = "chest"
    sv = anim3d.Solver(B); sv.pose(c, 0.0); W, P = sv.fk()
    return B, P


def meet_one(k, want):
    """meet() for one hand: the other hand's wrist stays where the key already puts it."""
    B, P = _solve(k)
    full = {}
    for sd, S in (("R", "Right"), ("L", "Left")):
        full[sd] = want.get(sd, list(P[B.rig.i(S + "Hand")]))
    return meet(k, full)


def aim(k, dirs, ext=0.53):
    """Straight arms: each given hand's wrist goes ext m from ITS OWN shoulder (as the key leans / drives the
    shoulder girdle) along a body-space direction; the other hand stays. Solved twice (the clavicle moves)."""
    for _ in range(2):
        B, P = _solve(k)
        want = {}
        for sd, S in (("R", "Right"), ("L", "Left")):
            want[sd] = list(P[B.rig.i(S + "Arm")] + U(dirs[sd]) * ext) if sd in dirs else list(P[B.rig.i(S + "Hand")])
        M = k.get("_M")
        k = meet(k, want)
        if M is not None:
            k["_M"] = M
    k.pop("_M", None)
    return k


def lance():
    """N3 Star Lance (two hands): both palms gathered at the right hip, then pushed out together side by side
    (thumbs together, fingers up) on locked arms; this one lays a starline."""
    K = [guard(0.0, "inout", "ready")]
    ch = [-70, 12, 12]
    M = rot_euler(*ch)
    k = key(0.14, "in", [0, -0.20, -0.06], [-34, 8, 6], ch, [-24, 6, 0],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]), *feet_ready(), label="gather at the hip")
    k["R"] = palm(M, [-0.1, -0.4, -0.1], [-0.6, -0.5, -0.7], [0.2, 0.4, 1], [-0.85, -0.1, 0.45], 0.55)
    k["L"] = palm(M, [-0.4, -0.4, 0.1], [0.4, -1, 0.6], [-0.1, -1, -0.1], [-0.85, -0.1, 0.45], 0.55, clav=[0, 20])
    k["_M"] = ch
    k = meet(k, {"R": [-0.30, 0.86, -0.14], "L": [-0.28, 0.96, -0.12]})
    K.append(k)
    ch = [2, 30, 0]
    M = rot_euler(*ch)
    k = key(0.24, "snap", [0, -0.24, 0.20], [-8, 20, 0], ch, [0, 14, 0],
            ([0, 0, 0.6], [-0.6, -1, 0], [0, 0, 1]), ([0, 0, 0.6], [0.6, -1, 0], [0, 0, 1]),
            foot(G_FR[0], G_FR[1] - 0.08, yaw=-30, pitch=-8, knee=(-0.2, -0.3, 1)), foot(G_FL[0], G_FL[1] + 0.18, yaw=12, knee=(0.2, 0.1, 1)),
            label="LANCE: both palms out")
    k["R"] = palm(M, [0.08, -0.1, 0.5], [-0.4, -1, 0.1], [0, -0.45, 1], [0.12, 1, 0.45], 0.1, clav=[-4, 22])
    k["L"] = palm(M, [-0.08, -0.1, 0.5], [0.4, -1, 0.1], [0, -0.45, 1], [-0.12, 1, 0.45], 0.1, clav=[-4, 22])
    k["_M"] = ch
    k = meet(k, {"R": [-0.05, 1.30, 0.6], "L": [0.05, 1.30, 0.6]}, straight=0.544)
    K.append(k)
    k2 = json.loads(json.dumps(k)); k2["t"] = 0.44; k2["ease"] = "out"; k2["label"] = "hold: the lance burns"
    k2["hips"]["pos"] = r3([0, -0.22, 0.14]); K.append(k2)
    g = guard(0.62, "inout", "back to ready"); g["hips"]["pos"] = r3([0, -0.10, 0.12])
    for f_ in ("fR", "fL"):
        g[f_]["ankle"] = r3(np.array(g[f_]["ankle"]) + [0, 0, 0.06])
    K.append(g)
    return {"length": 0.62, "arm_space": "chest", "physics": True, "overlap": OVER,
            "about": "Star Lance (two palms, N3): gather at the right hip, push both palms out side by side (0.24 s), "
                     "hold while the lance burns, back to ready.", "keys": K}


# ---------------------------------------------------------------- K: Star Lance (charged, one hand, aimed down the left arm)
def special():
    """The archer: the left arm points at the target (the sight), the right palm drawn back by the ear charging,
    then it drives through past the left hand (the left pulls back to the hip) and the beam fires at 0.46 s; held,
    a recoil, back to ready."""
    K = [guard(0.0, "inout", "ready")]
    def draw(t, ease, hz, coil, label, curl=0.5):
        ch = [-60 - coil, 8, 10]
        M = rot_euler(*ch)
        k = key(t, ease, [0, -0.16, hz], [-40 - coil * 0.4, 6, 4], ch, [-50 - coil * 0.4, 6, 0],
                ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]),
                foot(G_FR[0], G_FR[1] - 0.06, yaw=-60, knee=(-0.8, 0.3, -0.4)), foot(G_FL[0], G_FL[1] + 0.06, yaw=15, knee=(0.4, 0.2, 1)),
                label=label)
        k["R"] = palm(M, [0.0, 0.0, 0.0], [-0.6, 0.0, -1], [0.3, 0.1, 1], [0, 1, 0.2], curl, clav=[6, -22])
        k["L"] = palm(M, [0, 0, 0.6], [0.3, -1, 0], [-0.2, 0.0, 1], [0, 0.3, 1], 0.1, clav=[0, 18])
        k["_M"] = ch
        k = meet(k, {"R": [-0.20, 1.34, -0.16 + hz], "L": [0.02, 1.30, 0.50 + hz]})
        k["_M"] = ch
        return aim(k, {"L": [-0.05, 0.06, 1]})
    K.append(draw(0.18, "out", -0.04, 0, "draw: sight arm out, palm back by the ear"))
    K.append(draw(0.40, "inout", -0.08, 8, "charging (moving hold)", curl=0.65))
    ch = [14, 26, -4]
    M = rot_euler(*ch)
    k = key(0.46, "snap", [0, -0.18, 0.18], [8, 18, -2], ch, [4, 12, 0],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]),
            foot(G_FR[0], G_FR[1] - 0.06, yaw=-30, pitch=20, knee=(-0.3, -0.1, 1)), foot(G_FL[0], G_FL[1] + 0.06, yaw=12, knee=(0.3, 0.1, 1)),
            label="FIRE: right palm drives through")
    k["R"] = palm(M, [-0.1, -0.06, 0.62], [-0.5, -1, 0.1], [0, -0.45, 1], [0.05, 1, 0.45], 0.1, clav=[-2, 28])
    k["L"] = palm(M, [0.06, -0.42, -0.06], [0.5, -1, -0.6], [-0.3, 0.3, 1], [0, -0.2, 1], 0.4, clav=[0, -12])
    k["_M"] = ch
    k = aim(k, {"R": [0.14, 0.0, 1]})
    K.append(k)
    rec = json.loads(json.dumps(k)); rec["t"] = 0.56; rec["ease"] = "out"; rec["label"] = "recoil: the beam kicks back"
    rec["hips"]["pos"] = r3([0, -0.16, 0.06]); K.append(rec)
    hold = json.loads(json.dumps(k)); hold["t"] = 0.95; hold["ease"] = "inout"; hold["label"] = "holding the beam"
    hold["hips"]["pos"] = r3([0, -0.18, 0.12]); K.append(hold)
    K.append(lower(1.05, hold, "R"))
    K.append(guard(1.15, "inout", "back to ready"))
    return {"length": 1.15, "arm_space": "chest", "physics": True, "overlap": OVER,
            "about": "Star Lance (K): left arm aims, right palm drawn back by the ear charging, drives through (beam at "
                     "0.46 s), held to 0.95 s, back to ready.", "keys": K}


# ---------------------------------------------------------------- L: Starfall (the snap)
def starfall():
    """The tell: the right hand reaches high overhead, palm up, fingers spread (every line flares white); the snap:
    the arm yanks down and the hand closes into a fist in front of the chest as he crunches forward (ignite at
    0.40 s); the left arm flung out low and wide."""
    K = [guard(0.0, "inout", "ready")]
    ch = [-10, -18, -8]
    M = rot_euler(*ch)
    k = key(0.16, "out", [0, -0.02, -0.04], [-6, -4, -4], ch, [0, -22, 0],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]),
            foot(G_FR[0], G_FR[1], yaw=-28, pitch=10), foot(G_FL[0], G_FL[1], yaw=12, knee=(0.3, 0.1, 1)), label="reach for the sky")
    k["R"] = palm(M, [0, 0, 0], [-1, 0.2, -0.3], [0, 1, 0.2], [0, 0.3, 1], 0.0, clav=[18, 0])
    k["L"] = palm(M, [0, 0, 0], [1, -0.6, -0.2], [0, -1, 0.3], [1, -0.4, 0.3], 0.2, clav=[0, -10])
    k["_M"] = ch
    k = meet(k, {"R": [-0.22, 2.08, 0.10], "L": [0.62, 1.02, 0.08]})
    K.append(k)
    hold = json.loads(json.dumps(k)); hold["t"] = 0.32; hold["ease"] = "inout"; hold["label"] = "the tell: hand high (lines flare)"
    hold["hips"]["pos"] = r3([0, 0.0, -0.06]); K.append(hold)
    mid = json.loads(json.dumps(hold)); mid["t"] = 0.36; mid["ease"] = "in"; mid["label"] = "the pull starts"
    mch = [0, 10, 0]; M = rot_euler(*mch)
    mid["R"] = palm(M, [0, 0, 0], [-1, -0.2, -0.2], [0, 0.3, 1], [0, 1, 0.3], 0.5, clav=[10, 6])
    mid["_M"] = mch
    mid = meet_one(mid, {"R": [-0.20, 1.80, 0.26]}); mid.pop("_M", None)
    K.append(mid)
    ch = [6, 40, 6]
    M = rot_euler(*ch)
    k = key(0.40, "snap", [0, -0.26, 0.08], [2, 24, 2], ch, [0, 26, 0],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]),
            foot(G_FR[0], G_FR[1], yaw=-28, pitch=20, knee=(-0.4, 0, 1)), foot(G_FL[0], G_FL[1], yaw=12, knee=(0.3, 0.1, 1)),
            label="SNAP: fist pulled down, everything ignites")
    k["R"] = palm(M, [0, 0, 0.3], [-1, -0.6, 0.2], [0.3, 1, 0.2], [0, 0.2, 1], 0.95, clav=[-8, 20])   # the hand snatches shut
    k["L"] = palm(M, [0, 0, 0], [1, -0.6, -0.4], [0, -1, -0.3], [1, -0.5, -0.4], 0.25, clav=[0, -16])
    k["_M"] = ch
    k = meet(k, {"R": [-0.06, 1.10, 0.36], "L": [0.70, 0.86, -0.12]})
    k["_M"] = ch
    k = aim(k, {"R": [0.25, -0.7, 1]}, ext=0.42)
    K.append(k)
    fol = json.loads(json.dumps(k)); fol["t"] = 0.56; fol["ease"] = "out"; fol["label"] = "follow-through: crunched over the fist"
    fol["hips"]["pos"] = r3([0, -0.28, 0.10]); K.append(fol)
    K.append(lower(0.68, fol, "R"))
    K.append(guard(0.80, "inout", "back to ready"))
    return {"length": 0.80, "arm_space": "chest", "physics": True, "overlap": OVER,
            "about": "Starfall (L): right hand high, palm up (the tell, 0.16-0.32 s), snapped down into a fist as he "
                     "crunches forward (ignite at 0.40 s), back to ready.", "keys": K}


# ---------------------------------------------------------------- I: Zodiac (ultimate)
def ultimate():
    """Gather both palms at the chest, then the right arm thrown straight up, palm to the sky (he calls three stars
    down round the target at ~0.5 s), held, arms spread wide (load), then both hands sweep in and crush shut in
    front of him (ignite at 1.65 s), crunched over, back to ready."""
    K = [guard(0.0, "inout", "ready")]
    ch = [0, 30, 0]
    M = rot_euler(*ch)
    k = key(0.22, "in", [0, -0.30, 0.0], [0, 22, 0], ch, [0, 20, 0],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]),
            foot(-0.20, -0.10, yaw=-25, knee=(-0.5, 0.1, 1)), foot(0.20, 0.14, yaw=20, knee=(0.5, 0.1, 1)), label="gather: palms at the chest")
    k["R"] = palm(M, [0, 0, 0], [-1, -0.6, -0.2], [1, 0, 0.2], [0, 1, 0.3], 0.3)
    k["L"] = palm(M, [0, 0, 0], [1, -0.6, -0.2], [-1, 0, 0.2], [0, 1, 0.3], 0.3)
    k["_M"] = ch
    k = meet(k, {"R": [-0.05, 1.10, 0.42], "L": [0.05, 1.10, 0.42]})
    K.append(k)
    up = [0, -14, -10]
    M = rot_euler(*up)
    k = key(0.42, "snap", [0, 0.04, 0.0], [0, -6, -4], up, [0, -30, 0],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]),
            foot(-0.20, -0.10, y=0.05, yaw=-25, pitch=18), foot(0.20, 0.14, yaw=20, knee=(0.5, 0.1, 1)), label="CALL: right palm to the sky")
    k["R"] = palm(M, [0, 0, 0], [-1, 0.1, -0.3], [0, 1, 0], [0, 0.2, 1], 0.0, clav=[22, 0])
    k["L"] = palm(M, [0, 0, 0], [1, -0.5, -0.3], [0, -1, 0.2], [1, -0.6, 0.2], 0.2, clav=[0, -12])
    k["_M"] = up
    k = meet(k, {"R": [-0.16, 2.12, 0.02], "L": [0.66, 0.98, 0.0]})
    K.append(k)
    hold = json.loads(json.dumps(k)); hold["t"] = 1.10; hold["ease"] = "inout"; hold["label"] = "the stars fall (moving hold)"
    hold["hips"]["pos"] = r3([0, 0.06, -0.04]); K.append(hold)
    ch = [0, -10, 0]
    M = rot_euler(*ch)
    k = key(1.45, "in", [0, -0.06, -0.08], [0, -4, 0], ch, [0, 6, 0],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]),
            foot(-0.20, -0.10, yaw=-25, knee=(-0.5, 0.1, 1)), foot(0.20, 0.14, yaw=20, knee=(0.5, 0.1, 1)), label="load: arms spread wide")
    k["R"] = palm(M, [0, 0, 0], [-0.4, -1, -0.6], [0, 0, 1], [-1, 0.2, 0.1], 0.1, clav=[4, -24])
    k["L"] = palm(M, [0, 0, 0], [0.4, -1, -0.6], [0, 0, 1], [1, 0.2, 0.1], 0.1, clav=[4, -24])
    k["_M"] = ch
    k = meet(k, {"R": [-0.74, 1.46, -0.10], "L": [0.74, 1.46, -0.10]})
    K.append(k)
    ch = [0, 44, 0]
    M = rot_euler(*ch)
    k = key(1.65, "snap", [0, -0.34, 0.12], [0, 28, 0], ch, [0, 28, 0],
            ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]),
            foot(-0.20, -0.10, yaw=-25, pitch=15, knee=(-0.5, 0.1, 1)), foot(0.20, 0.14, yaw=20, knee=(0.5, 0.1, 1)),
            label="CRUSH: both fists slam shut, everything ignites")
    k["R"] = arm(M, [0, 0, 0.3], [-1, -0.6, 0.1], [0.3, 1, 0.2], [-6, 22]); k["R"]["fist"] = True
    k["L"] = arm(M, [0, 0, 0.3], [1, -0.6, 0.1], [-0.3, 1, 0.2], [-6, 22]); k["L"]["fist"] = True
    k["_M"] = ch
    k = meet(k, {"R": [-0.07, 1.08, 0.44], "L": [0.07, 1.08, 0.44]})
    k["_M"] = ch
    k = aim(k, {"R": [0.35, -0.75, 1], "L": [-0.35, -0.75, 1]}, ext=0.44)
    K.append(k)
    fol = json.loads(json.dumps(k)); fol["t"] = 1.95; fol["ease"] = "out"; fol["label"] = "crunched over (the sky burns)"
    fol["hips"]["pos"] = r3([0, -0.36, 0.14]); K.append(fol)
    K.append(lower(2.22, fol, "RL"))
    K.append(guard(2.40, "inout", "back to ready"))
    return {"length": 2.40, "arm_space": "chest", "physics": True, "overlap": OVER,
            "about": "Zodiac (I): palms gathered, right palm thrown to the sky (stars fall at ~0.5 s), held, arms spread, "
                     "both fists crushed shut in front (ignite at 1.65 s), back to ready.", "keys": K}


# ---------------------------------------------------------------- flight: hover (air) and flying forward (air_move)
def hover():
    """Hanging in the air: upright with a slight forward lean, the right knee drawn up, the left leg hanging long
    with the toes pointed, arms loose and a little out, palms down; a slow breathing bob (loops)."""
    def pose(t, ease, lift, arms, label):
        ch = [-8, 8, 2]
        M = rot_euler(*ch)
        hy = REST_HIPS + lift - 0.05
        fR = {"ankle": r3([-0.12, hy - 0.42, 0.20]), "knee": r3(U([-0.1, 0.4, 1])), "yaw": -10, "pitch": 40}
        fL = {"ankle": r3([0.11, hy - 0.80, -0.08]), "knee": r3(U([0.1, 0.0, 1])), "yaw": 8, "pitch": 50}
        k = key(t, ease, [0, lift, 0], [-6, 4, 2], ch, [-2, 6, 0],
                ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]), fR, fL, label=label)
        k["R"] = palm(M, [-0.12, -0.48 + arms, 0.10], [-0.6, -1, -0.2], [0, -1, 0.1], [-0.3, -0.3, 1], 0.35)
        k["L"] = palm(M, [0.12, -0.48 + arms, 0.12], [0.6, -1, -0.2], [0, -1, 0.1], [0.3, -0.3, 1], 0.35)
        return k
    K = [pose(0.0, "inout", 0.30, 0.0, "hover"), pose(0.8, "inout", 0.35, 0.05, "breath in (rise, arms float)"),
         pose(1.6, "inout", 0.30, 0.0, "hover")]
    return {"length": 1.6, "arm_space": "chest", "overlap": OVER, "about": "Hover loop: one knee up, the other leg long, palms down, slow bob.", "keys": K}


def fly():
    """Flying forward: pitched well over toward where he goes, chest leading, both arms swept back along the body,
    palms open and trailing, legs long behind him together, toes pointed; a small roll wobble (loops)."""
    def pose(t, ease, roll, label):
        ch = [0, 62, roll]
        M = rot_euler(*ch)
        hy = REST_HIPS - 0.05
        fR = {"ankle": r3([-0.08, hy - 0.62, -0.50]), "knee": r3(U([-0.1, -0.6, 1])), "yaw": -4, "pitch": 70}
        fL = {"ankle": r3([0.08, hy - 0.52, -0.62]), "knee": r3(U([0.1, -0.5, 1])), "yaw": 4, "pitch": 70}
        k = key(t, ease, [0, 0.0, 0.0], [0, 50, roll * 0.5], ch, [0, 10, 0],
                ([0, 0, 0.3], [-1, -1, 0], [0, 0, 1]), ([0, 0, 0.3], [1, -1, 0], [0, 0, 1]), fR, fL, label=label)
        k["R"] = palm(M, [-0.10, -0.40, -0.36], [-0.4, -0.3, -1], [0.2, 1, -0.2], [0, -0.2, -1], 0.2, clav=[0, -20])
        k["L"] = palm(M, [0.10, -0.40, -0.36], [0.4, -0.3, -1], [-0.2, 1, -0.2], [0, -0.2, -1], 0.2, clav=[0, -20])
        return k
    K = [pose(0.0, "inout", 4, "fly: arms swept back"), pose(0.4, "inout", -4, "fly: wobble"), pose(0.8, "inout", 4, "fly")]
    return {"length": 0.8, "arm_space": "chest", "overlap": OVER, "about": "Flying forward loop: pitched over, arms swept back, legs trailing.", "keys": K}


CLIPS = {"attack_normal": lambda: needle("R"), "attack_normal_2": lambda: needle("L"), "attack_normal_3": lance,
         "attack_special": special, "attack_special_2": starfall, "ultimate": ultimate, "air": hover, "air_move": fly}


def main(argv):
    spec = json.load(open(OUT)) if os.path.exists(OUT) else {"format": "pb_anim3d", "version": 1, "clips": {}}
    spec["notes"] = ("Sueko: a flying beam fighter (open palms, long lines, a dancer's poise in the air). Authored in "
                     "v3/tools/sueko/gen_sueko.py (2026-12-12, design freedom from Daniel); not yet reviewed by Daniel. "
                     "Clip lengths = the fxkit timing; beam / ignite moments: N1 / N2 0.14 s, N3 0.24 s, K 0.46 s, "
                     "L ignite 0.40 s, I stars ~0.5 s and ignite 1.65 s.")
    for name in (argv or CLIPS):
        spec["clips"][name] = CLIPS[name]()
    json.dump(spec, open(OUT, "w"), indent=1)
    print("wrote", os.path.relpath(OUT), sorted(spec["clips"]))


if __name__ == "__main__":
    main(sys.argv[1:])

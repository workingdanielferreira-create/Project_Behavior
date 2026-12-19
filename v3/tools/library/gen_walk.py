"""Feminine walk cycles for the Rig Forge 3D move library (Doodo 2026-12-19).

    python v3/tools/library/gen_walk.py            write the walk clips into library/moves.anim3d.json
    python v3/tools/library/gen_walk.py --print    print the clip JSON only

Reference (study only, nothing traced or imported): four turntable videos of a Zenless Zone Zero character's walk
(front / side / back / three-quarter), 60 fps. Measured from them: one full cycle (two steps) = 80 frames = 1.333 s
(90 steps a minute, a slow, sure walk). What the walk is made of:

- Catwalk line: each foot lands on the middle line, just across it; the swing foot comes round the planted one.
- Hip hike: the planted side's hip rides up and out (pelvis roll ~9 deg, hips shifted ~3.5 cm over that foot), the
  free side drops; the hip also turns forward with the swinging leg (pelvis yaw ~9 deg).
- Counter in the shoulders: the chest turns and tilts against the pelvis (net ~ -0.6x), so the waist twists; the
  head stays level and looks ahead (small lag + a slight tilt).
- Posture: pelvis tipped forward (butt out), lower back arched, chest up and open, shoulders down and back.
- Legs: the planted knee locks straight, the heel lifts late; after the toe-off the shin flicks UP behind (foot
  pointed), the knee swings through forward and low, the leg reaches out nearly straight and lands softly.
- Arms: hang a hand's width away from the thighs, elbows a little bent, palms facing back with the fingers flared
  out and down; a modest swing opposite the legs, the hands trailing the arms (overlap) so they flick.

In place (RIG_SPEC: locomotion clips stay in place, the game moves the fighter): the planted foot glides back along
the floor like a treadmill at the walk speed (`auto_lift: false`, every ankle height keyed), `loop: true`.
Phases: right heel contact at 0, left at 0.5; keys every 1/8 cycle = the classic contact / down / passing / up.
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
OUT = os.path.join(HERE, "moves.anim3d.json")

T = 80 / 60.0                 # one cycle (two steps), measured from the reference
NK = 8                        # keys per cycle
STANCE = 0.625                # planted share of the cycle (toe-off at 5/8)
ZC = -0.05                    # middle of the stride (body z), the rest ankle sits at -0.036
Z0 = 0.40                     # contact this far ahead of ZC; toe-off the same behind -> stride 2 * Z0 / STANCE * ...
FOOT = (-0.089, 0.228)        # ankle -> toe tip at rest (y, z), shared body
FLOOR = 0.015                 # toe tip height at rest
ANK = 0.104                   # ankle height at rest
HIP_PITCH = 5.0               # pelvis tipped forward (butt out) ...
# Doodo 2026-12-19 round 3: heel first at contact (toes up), and a steadier head
HEEL_PITCH = -18.0            # toes up at heel contact
HEEL_Y = 0.114                # ankle raised so the heel (not the toe) is what touches the floor
PASS_PITCH = 14.0             # foot pitch at the passing key
HIP_BOB = 0.4                 # pelvis pitch wobble (deg) per step
SPINE_BOB = 0.3               # chest pitch wobble (deg) per step
HEAD_STEADY = 1.0             # head pitch counters the body's nod per step (deg)
HEAD_SHIFT = -1.2            # leads the nod by the head lag
HEAD_OVERLAP = [4, 6]         # less overshoot: smoother
# Doodo round 4: arms / wrists / hands flow, clear of the hips
ARM_OUT = 0.16                # hand carried out from the body (chest-space reach x per unit down)
ARM_HIP = 0.07                # extra out while this side's hip sways out
ARM_FLEX_BACK = 26.0          # elbow bend on the back swing (deg)
ARM_FLEX_FRONT = 36.0         # ... and in front
ARM_FLEX_HIP = 20.0            # extra elbow bend while this side's hip is out
ARM_FWD_HIP = 0.12             # hand carried forward while this side's hip is out
ELBOW_OUT = -0.1               # elbow pole x: lower = elbow tucked in, forearm angled out
ARM_LEAD = 0.2                # the hand moves out a touch before the hip arrives (rad of the cycle)
PALM_IN = 0.4                 # forearm turn: palm turns in toward the thigh on the forward swing
WRIST_LAG = 0.6               # fingers trail the hand's travel this late (rad of the cycle)
WRIST_DRAG = 1.1              # how far the fingers trail
SWING = 0.18                  # hand swing forward / back (m, chest space)
SWING_LAG = 0.2               # the arm swing trails the pelvis (rad of the cycle)
CURL = 0.45                    # fingers: 0 flat .. 1 cupped
CASCADE = 0.6                 # relaxed hand: index curls less, pinky more
SPINE_PITCH = -18.0           # ... and the lower back arched against it: chest up and open, the body upright


def STANCE_FLEX(p):
    """Knee flex (deg) of a planted leg at its phase: lands straight, gives a little as it takes the weight, locks."""
    return 3.0 + 1.5 * math.sin(math.pi * min(p / 0.25, 1.0)) if p < 0.25 else 3.0


def toe_ankle(toe_z, pitch):
    """Ankle (y, z) that puts the toe tip on the floor at toe_z with the foot pitched (deg, + = toes down)."""
    t = math.radians(pitch)
    dy = FOOT[0] * math.cos(t) - FOOT[1] * math.sin(t)
    dz = FOOT[0] * math.sin(t) + FOOT[1] * math.cos(t)
    return FLOOR - dy, toe_z - dz


def leg(p, side):
    """Foot controls at the leg's own phase p (0 = its heel contact). side = +1 right (-X), -1 left."""
    p %= 1.0
    sx = -side                            # body x sign of this leg's side
    yaw = -6.0 * side                     # toes a little out
    if p <= STANCE + 1e-9:                # planted: glide back at walk speed
        z = ZC + Z0 - 2 * Z0 * p / STANCE
        if p <= 0.5 + 1e-9:                # flat until the other foot lands (the back leg stays long)
            y, pitch = (HEEL_Y, HEEL_PITCH) if p == 0 else (ANK, 0.0)
        else:                             # heel peels up, the toe tip stays on the treadmill line
            u = (p - 0.5) / (STANCE - 0.5)
            pitch = 40 * u
            toe_z = z + FOOT[1]           # where the toe tip was while flat
            y, z = toe_ankle(toe_z, pitch)
        x = -sx * 0.022                   # catwalk: each foot lands just across the middle line
        knee = [-sx * 0.10, 0.0, 1.0]     # locked, a touch inward
        return {"ankle": [round(x, 4), round(y, 4), round(z, 4)], "knee": knee, "yaw": yaw, "pitch": round(pitch, 2)}
    u = (p - STANCE) / (1 - STANCE)       # swing: 0 toe-off .. 1 contact (keys at 1/3, 2/3)
    if abs(u - 1 / 3) < 1e-6:             # the flick: shin up behind, foot pointed
        return {"ankle": [round(sx * 0.05, 4), 0.33, ZC - 0.24], "knee": [sx * 0.03, -0.75, 1.0], "yaw": yaw * 0.5,
                "pitch": 50.0}
    if abs(u - 2 / 3) < 1e-6:             # passing: knee through forward and low, foot coming round to the middle
        return {"ankle": [round(sx * 0.03, 4), 0.26, ZC - 0.10], "knee": [-sx * 0.06, -0.55, 1.0], "yaw": yaw * 0.7,
                "pitch": PASS_PITCH}
    raise ValueError(p)


def pose(phi):
    w = 2 * math.pi * phi
    s, c = math.sin(w), math.cos(w)
    hy = 12.0 * c                                        # pelvis turns with the swinging leg (R forward at 0)
    hr = -13.0 * math.sin(w - 0.25)                      # hip hike: planted side up, peaks just after passing
    hp = HIP_PITCH + HIP_BOB * math.cos(2 * w)               # tipped forward: butt out
    hips = {"pos": [round(-0.035 * math.sin(w - 0.15), 4), 0.0, 0.0],
            "rot": [round(hy, 2), round(hp, 2), round(hr, 2)]}
    # Doodo 2026-12-19: only the WAIST swings; the chest stays centred and nearly level over it
    sy, sr = -1.25 * hy, -1.3 * hr                       # waist twists: shoulders counter the pelvis
    spine = [round(sy, 2), round(SPINE_PITCH + SPINE_BOB * math.cos(2 * w), 2), round(sr, 2)]
    head = [round(-0.85 * (hy + sy), 2), round(14.0 - HEAD_STEADY * math.cos(2 * w - HEAD_SHIFT), 2), round(-0.75 * (hr + sr) + 4.0, 2)]

    def arm(side):                                       # side +1 = R (-X)
        sx = -side
        ca, sa = math.cos(w - SWING_LAG), math.sin(w - SWING_LAG)   # the arms trail the hips a few frames
        z = (-SWING * ca) if side > 0 else (SWING * ca)  # R back when the R leg is forward (phi 0)
        if z > 0:
            z *= 0.8                                     # the forward swing is shorter than the back swing
        vz = (0.15 * sa) if side > 0 else (-0.15 * sa)   # which way the hand is travelling (forward +)
        # Doodo round 4: the hand passes the hip just as that hip sways out under the planted leg (Lucia's wide hips
        # met it there). It goes AROUND the hip, not wider: on that side the elbow bends more and the forearm carries
        # the hand forward / out, easing in and out with the hip (the upper arm stays by the ribs)
        hx = -0.035 * math.sin(w - 0.15 + ARM_LEAD)       # the pelvis shift, ARM_LEAD rad early
        out = max(0.0, -hx if side > 0 else hx) / 0.035   # 0..1: this side's hip is out
        out = out * out * (3 - 2 * out)                    # eased
        flex = ARM_FLEX_BACK + (ARM_FLEX_FRONT - ARM_FLEX_BACK) * max(z, 0.0) / (0.8 * SWING) + ARM_FLEX_HIP * out
        ln = 2 * 0.2735 * math.cos(math.radians(flex / 2))
        d = (sx * (ARM_OUT + ARM_HIP * out), -0.5, z - 0.03 + ARM_FWD_HIP * out)
        m = math.sqrt(sum(v * v for v in d))
        reach = [round(v / m * ln, 4) for v in d]
        # wrist + hand flow: the forearm turns with the swing (palm back on the back swing, turning in toward the
        # thigh as it comes forward) and the fingers trail the hand's travel a beat late (WRIST_LAG rad)
        t = min(max((z + SWING) / (1.8 * SWING), 0.0), 1.0)          # 0 = back swing .. 1 = front
        bx, bz = sx * (0.15 - PALM_IN * t), -1.0 + 0.4 * PALM_IN * t
        vl = 0.15 * math.sin(w - SWING_LAG - WRIST_LAG) * (1 if side > 0 else -1)
        return {"reach": reach, "elbow": [round(sx * ELBOW_OUT, 3), -0.2, -1.0],
                "palm": True, "blade": [round(bx, 3), -0.35, round(bz, 3)],
                "fing": [round(sx * 0.3, 3), -0.95, round(-0.25 - WRIST_DRAG * vl, 3)], "curl": CURL, "cascade": CASCADE,
                "clav": [round(-4.0 + 4.0 * max(-z, 0.0) / SWING, 2), round(-1.0 + 25.0 * z, 2)]}

    out = {"hips": hips, "spine": spine, "head": head, "R": arm(+1), "L": arm(-1),
           "fR": leg(phi, +1), "fL": leg(phi - 0.5, -1)}
    hips["pos"][1] = round(hips_height(out, {"fR": phi % 1.0, "fL": (phi - 0.5) % 1.0}), 4)
    return out


def hips_height(k, phase):
    """Hips y offset that keeps every planted leg straight-ish (STANCE_FLEX deg at the knee): the pelvis rides up
    over the locked leg and dips through the double support, instead of a keyed bob that bends the knees."""
    import numpy as np
    import anim3d
    B = _body()
    up0 = {"fR": B.P("RightUpLeg") - B.P("Hips"), "fL": B.P("LeftUpLeg") - B.P("Hips")}
    L1 = float(np.linalg.norm(B.P("RightLeg") - B.P("RightUpLeg")))
    L2 = float(np.linalg.norm(B.P("RightFoot") - B.P("RightLeg")))
    R = anim3d.rot_euler(*k["hips"]["rot"])
    ys = []
    for s in ("fR", "fL"):
        p = phase[s]
        if p > STANCE + 1e-9:
            continue
        flex = STANCE_FLEX(p)
        d = math.sqrt(L1 * L1 + L2 * L2 - 2 * L1 * L2 * math.cos(math.radians(180 - flex)))
        a = np.array(k[s]["ankle"], float)
        hp = B.P("Hips") + np.array([k["hips"]["pos"][0], 0.0, k["hips"]["pos"][2]]) + R @ up0[s]
        h = a - hp
        ys.append(a[1] + math.sqrt(max(d * d - h[0] ** 2 - h[2] ** 2, 0.0)) - hp[1])   # hip right over the leg
    return min(min(ys) if ys else 0.0, 0.0)


_B = []


def _body():
    if not _B:
        import anim3d
        _B.append(anim3d.Body())
    return _B[0]


LABELS = ["R contact", "R down", "R passing (L flick)", "R up", "L contact", "L down", "L passing (R flick)", "L up"]


def clip():
    keys = []
    for i in range(NK + 1):
        phi = i / NK
        k = {"t": round(phi * T, 4), "ease": "linear", "label": LABELS[i % NK]}
        k.update(pose(phi % 1.0))
        keys.append(k)
    return {"cat": "Feminine", "name": "Sultry catwalk walk", "approved": True,
            "length": round(T, 4), "loop": True, "auto_lift": False, "arm_space": "chest",
            "overlap": {"spine": [3, 6], "head": HEAD_OVERLAP, "R": [4, 4], "L": [4, 4], "Rfist": [6, 8], "Lfist": [6, 8]},
            "notes": "Doodo 2026-12-19: a seductive, confident catwalk walk on the female base rig from four reference "
                     "videos (front / side / back / 3-4). Loop, in place. Written by library/gen_walk.py.",
            "keys": keys}


CLIPS = {"fm_catwalk": clip}


def main():
    cl = {k: f() for k, f in CLIPS.items()}
    if "--print" in sys.argv:
        print(json.dumps(cl, indent=1))
        return
    spec = json.load(open(OUT, encoding="utf-8"))
    spec["clips"].update(cl)
    json.dump(spec, open(OUT, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print("wrote", ", ".join(cl), "->", OUT)


if __name__ == "__main__":
    main()

"""Blademaster ULTIMATE previz (Daniel 2026-12-05): rough draft GIFs of complete ultimate sequences, built from the
imported pack clips so the motion reads like the real thing. NOT the shipped clip: no style / physics pass beyond the
retime (warp), no key reduction. Daniel picks a version (or mixes), THEN it is built properly in gen_blademaster.py.

His draft (UNTITLED.pptx, 2 slides) = the shared opening of every version:
  1. all 3 swords appear as beams of light and settle at his right (katana left, greatsword middle, nodachi right);
  2. he reaches across his chest for the katana, steps back (right foot) into a stance with the blade held up toward
     the target, flashes forward THROUGH the target (one cut) and lands past it in a held low stance; rising, he turns
     left, the katana goes back to light, the light reveals the nodachi as his left shoulder comes round, and he
     starts a horizontal sweep.
Weapon roles: katana = the classic one-slash kill, nodachi = rapid slashes in quick succession, greatsword =
overwhelming power and destruction.

    python v3/tools/blademaster/previz/previz.py <version>      -> previz/out/<version>.js (view.html reads it)
    bash  v3/tools/blademaster/previz/go.sh <version>           -> previz/out/<version>.gif
"""
import json
import math
import os
import sys
import base64

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
BM = os.path.dirname(HERE)
sys.path.insert(0, BM)
sys.path.insert(0, os.path.dirname(BM))
import gen_blademaster as gb  # noqa: E402
import retarget2d as r  # noqa: E402

FPS = 60
K, N, G = "Katana", "Nodachi_Sword", "Great_Sword"
TZ = 3.4                          # the target stands this far down +Z from where he starts
CL = {
    "k_buff": (K, "02_Attack__01_Version_01__06_Buff__Buff"),
    "k_power": (K, "02_Attack__01_Version_01__17_Power_Attack__Power_Attack"),
    "k_iai": (K, "02_Attack__01_Version_01__01_Combo_Attack_01__Combo_Attack_01_01"),
    "k_speed": (K, "02_Attack__01_Version_01__07_Attack_Speed_Katana__01_Attack_Speed_Katana__Attack_Speed_Katana_All"),
    "n_c2": (N, "02_Attack__02_Combo_Attack_02__AS_Combo_Attack_02_02_Seq"),
    "n_ult": (N, "02_Attack__11_Ultimate_Attack__01_Ultimate_Attack__AS_Ultimate_Attack_All_Seq"),
    "n_s5L": (N, "02_Attack__09_Skill_Attack__AS_Skill_05_Loop_Seq"),
    "n_s5E": (N, "02_Attack__09_Skill_Attack__AS_Skill_05_End_Seq"),
    "n_up": (N, "02_Attack__15_Attack_Up__AS_Attack_Up_Floor_To_Air_02_Seq"),
    "n_dash": (N, "02_Attack__18_Dash_Air_Attack__AS_Dash_Air_Attack_Seq"),
    "n_s3": (N, "02_Attack__09_Skill_Attack__AS_Skill_03_Seq"),
    "n_wave": (N, "02_Attack__06_Combo_Attack_Wave__AS_Combo_Attack_Wave_All_Seq"),
    "g_a2fS": (G, "02_Attack__08_Attack_Air_to_Floor_01__AS_Attack_Air_to_Floor_01_Start_Seq"),
    "g_a2fL": (G, "02_Attack__08_Attack_Air_to_Floor_01__AS_Attack_Air_to_Floor_01_Loop_Seq"),
    "g_a2fE": (G, "02_Attack__08_Attack_Air_to_Floor_01__AS_Attack_Air_to_Floor_01_End_Seq"),
    "g_torS": (G, "02_Attack__06_Tornado_Attack__01_Tornado_Attack__AS_Tornado_Attack_Start_Seq"),
    "g_torL": (G, "02_Attack__06_Tornado_Attack__01_Tornado_Attack__AS_Tornado_Attack_Loop_Seq"),
    "g_torE": (G, "02_Attack__06_Tornado_Attack__01_Tornado_Attack__AS_Tornado_Attack_End_Seq"),
    "g_up": (G, "02_Attack__11_Attack_Up__AS_Attack_Up_Seq"),
    "g_exec2": (G, "02_Attack__15_Execution__01_Execution__AS_Execution_02_Seq"),
    "g_hold": (G, "01_Idle__AS_Idle_Combat_Seq"),
    "g_c3": (G, "02_Attack__03_Combo_Attack_03__AS_Combo_Attack_03_All_Seq"),
}


def S(key, t0, t1, w, lab, **o):
    pack, clip = CL[key]
    return dict(p=pack, c=clip, t0=t0, t1=t1, w=w, lab=lab, **o)


# ---- the shared opening (Daniel's slides 1-2) ----
OPEN = [
    S("k_buff", 0.0, 0.95, None, "summon: 3 swords of light", speed=0.7),
    S("k_power", 0.05, 1.05, "katana", "grip across the chest, step back, blade up at the target", hold=0.35),
    S("k_iai", 0.14, 0.60, "katana", "FLASH: one cut through the target", flash=(0.07, 0.06, 2.6)),
    S("k_speed", 1.28, 1.80, "katana", "held low stance past the target", hold=0.30),
]
SWEEP = S("n_c2", 0.0, 0.95, "nodachi", "turn left: katana -> light -> nodachi, horizontal sweep", yaw=172)

VERSIONS = {
    # A: the nodachi pushes in with a storm of cuts and pops the target up; the greatsword falls on it from the sky.
    "A_meteor": dict(
        title="A  “Meteorfall”",
        segs=OPEN + [
            SWEEP,
            S("n_ult", 0.25, 1.05, "nodachi", "NODACHI: advancing storm of cuts", reach=1.3),
            S("n_s5L", 0.0, 0.25, "nodachi", "flurry", speed=1.3),
            S("n_s5L", 0.0, 0.25, "nodachi", "flurry", speed=1.3),
            S("n_s5L", 0.0, 0.25, "nodachi", "flurry", speed=1.3),
            S("n_s5E", 0.0, 0.45, "nodachi", "flurry"),
            S("n_up", 0.0, 0.72, "nodachi", "rising cut: launch", lift=[(0.25, 0.0), (0.72, 3.2)]),
            S("g_a2fS", 0.0, 0.42, "greatsword", "GREATSWORD from the light, overhead in the air",
              lift=[(0.0, 3.4), (0.42, 4.0)]),
            S("g_a2fL", 0.0, 0.33, "greatsword", "dive", lift=[(0.0, 4.0), (0.33, 2.2)]),
            S("g_a2fE", 0.0, 1.55, "greatsword", "METEOR slam: crater + shockwave", lift=[(0.0, 2.2), (0.18, 0.0)]),
        ],
        enemy=[("FLASH: one cut through the target", 0.0, 0.0), ("rising cut: launch", "h0", 0.0),
               ("rising cut: launch", 0.72, 3.0), ("dive", 0.0, 3.2), ("METEOR slam: crater + shockwave", "h0", 0.0, "down")],
        fx=[("METEOR slam: crater + shockwave", "h0", "crater", 3.2), ("METEOR slam: crater + shockwave", "h0", "ring", 7.0),
            ("METEOR slam: crater + shockwave", "h0", "pillar", 4.0)],
        stops=[("FLASH: one cut through the target", "h0", 0.25), ("METEOR slam: crater + shockwave", "h0", 0.35)],
        ending="greatsword rests on the shoulder; the katana and nodachi hang behind him as light",
    ),
    # B: the nodachi turns into blink passes crossing the target from new angles; the greatsword becomes a vortex.
    "B_tempest": dict(
        title="B  “Tempest”",
        segs=OPEN + [
            SWEEP,
            S("n_dash", 0.22, 0.62, "nodachi", "NODACHI: blink pass 1", place=(200, 3.6), flash=(0.10, 0.08, 2.4)),
            S("n_dash", 0.22, 0.62, "nodachi", "blink pass 2", place=(110, 3.6), flash=(0.10, 0.08, 2.4)),
            S("n_dash", 0.22, 0.62, "nodachi", "blink pass 3", place=(320, 3.6), flash=(0.10, 0.08, 2.4)),
            S("n_dash", 0.22, 0.62, "nodachi", "blink pass 4", place=(40, 3.6), flash=(0.10, 0.08, 2.4)),
            S("n_s3", 0.60, 1.40, "nodachi", "last pass lands", place=(150, 2.6), reach=1.4),
            S("g_torS", 0.0, 0.35, "greatsword", "GREATSWORD: vortex begins", reach=1.2),
            S("g_torL", 0.0, 0.35, "greatsword", "vortex"),
            S("g_torL", 0.0, 0.35, "greatsword", "vortex"),
            S("g_torL", 0.0, 0.35, "greatsword", "vortex"),
            S("g_torL", 0.0, 0.35, "greatsword", "vortex"),
            S("g_torE", 0.0, 1.75, "greatsword", "CATACLYSM: last spin hurls it out"),
        ],
        enemy=[("GREATSWORD: vortex begins", 0.0, 0.0, "orbit_on"), ("CATACLYSM: last spin hurls it out", "h-1", 1.2, "orbit_off"),
               ("CATACLYSM: last spin hurls it out", "h-1+0.05", 0.0, "fling")],
        fx=[("GREATSWORD: vortex begins", 0.0, "vortex", 2.55), ("CATACLYSM: last spin hurls it out", "h-1", "ring", 8.0)],
        stops=[("FLASH: one cut through the target", "h0", 0.25), ("CATACLYSM: last spin hurls it out", "h-1", 0.35)],
        ending="sword swung onto the shoulder; the storm drops",
    ),
    # C: the nodachi fires a barrage of crescent waves from range; the greatsword throws the target up and guillotines
    # it from the sky; the KATANA comes back for the last word: a slow sheathe, every cut opens on the click.
    # D = Daniel's mix (2026-12-05): katana flash cut (as drafted) -> the turn becomes a BACKWARDS RISING slash (A's
    # knock-up) -> B's blink passes, crossing the target IN THE AIR -> A's meteor dive cuts through it, the target is
    # NOT dragged down (it stays up) -> 1 s after the drop slash C's slash burst, then the target drops.
    "D_mix": dict(
        title="D  Daniel's mix",
        segs=OPEN + [
            S("n_up", 0.0, 0.72, "nodachi", "turn left: katana -> light -> nodachi, backwards RISING slash (knock-up)",
              yaw=172, lift=[(0.25, 0.0), (0.72, 2.6)]),
            S("n_dash", 0.22, 0.62, "nodachi", "NODACHI: blink pass 1 (in the air)", place=(200, 3.6), flash=(0.10, 0.08, 2.4), lift=[(0.0, 2.2)]),
            S("n_dash", 0.22, 0.62, "nodachi", "blink pass 2", place=(110, 3.6), flash=(0.10, 0.08, 2.4), lift=[(0.0, 2.5)]),
            S("n_dash", 0.22, 0.62, "nodachi", "blink pass 3", place=(320, 3.6), flash=(0.10, 0.08, 2.4), lift=[(0.0, 1.9)]),
            S("n_dash", 0.22, 0.62, "nodachi", "blink pass 4", place=(40, 3.6), flash=(0.10, 0.08, 2.4), lift=[(0.0, 2.4)]),
            # Daniel 2026-12-05: rise to the top with the greatsword cocked overhead, just above the target, HOLD ~0.5 s,
            # then an explosive dive slash straight down past it (not a limp fall toward it)
            S("g_a2fS", 0.0, 0.42, "greatsword", "GREATSWORD from the light: rises, cocked overhead", place=(165, 1.15),
              hang=(0.40, 0.95), lift=[(0.0, 3.0), (0.40, 3.95), (1.35, 4.08)]),
            S("g_a2fE", 0.0, 1.55, "greatsword", "EXPLOSIVE dive slash straight down",
              lift=[(0.0, 4.08), (0.10, 3.4), (0.22, 0.0)]),
            S("g_hold", 0.0, 3.0, "greatsword", "slash burst ... it drops"),
        ],
        enemy=[("FLASH: one cut through the target", 0.0, 0.0),
               ("turn left: katana -> light -> nodachi, backwards RISING slash (knock-up)", "h0", 0.0),
               ("turn left: katana -> light -> nodachi, backwards RISING slash (knock-up)", "e", 2.6),
               ("EXPLOSIVE dive slash straight down", "h0+1.0", 2.75),
               ("EXPLOSIVE dive slash straight down", "h0+1.55", 0.0, "down")],
        fx=[("EXPLOSIVE dive slash straight down", "h0", "streak", 3.6),
            ("EXPLOSIVE dive slash straight down", "l", "fcrater", 2.6),
            ("EXPLOSIVE dive slash straight down", "l", "fring", 6.5),
            ("EXPLOSIVE dive slash straight down", "h0+1.0", "cuts", 12)],
        stops=[("FLASH: one cut through the target", "h0", 0.25), ("EXPLOSIVE dive slash straight down", "h0", 0.2),
               ("EXPLOSIVE dive slash straight down", "l", 0.3),
               ("EXPLOSIVE dive slash straight down", "h0+1.0", 0.4)],
        ending="greatsword on the shoulder; the target drops after the burst",
    ),
    "C_guillotine": dict(
        title="C  “Last Word”",
        segs=OPEN + [
            SWEEP,
            S("n_wave", 0.10, 1.35, "nodachi", "NODACHI: barrage of crescent waves", waves=True),
            S("g_up", 0.0, 0.55, "greatsword", "GREATSWORD: upheaval launch", reach=1.1),
            S("g_exec2", 0.20, 1.60, "greatsword", "leap, heave, GUILLOTINE from the sky",
              lift=[(0.15, 0.0), (0.5, 1.1), (0.8, 1.1), (1.0, 0.0)]),
            S("k_iai", 1.30, 2.50, "katana", "katana back: slow sheathe ... click", speed=0.55),
        ],
        enemy=[("GREATSWORD: upheaval launch", 0.08, 0.0), ("GREATSWORD: upheaval launch", 0.55, 2.6),
               ("leap, heave, GUILLOTINE from the sky", "h0", 2.4), ("leap, heave, GUILLOTINE from the sky", "l", 0.0, "down"),
               ("katana back: slow sheathe ... click", 0.35, 0.0, "up"), ("katana back: slow sheathe ... click", "e-0.25", 0.0, "down")],
        sheathe=("katana back: slow sheathe ... click", "e-0.25"),
        fx=[("leap, heave, GUILLOTINE from the sky", "l", "crater", 2.6), ("leap, heave, GUILLOTINE from the sky", "l", "ring", 6.0),
            ("katana back: slow sheathe ... click", "e-0.25", "click", 0),
            ("katana back: slow sheathe ... click", "e-0.25", "cuts", 9), ("katana back: slow sheathe ... click", "e-0.25", "pillar", 6.0)],
        stops=[("FLASH: one cut through the target", "h0", 0.25), ("leap, heave, GUILLOTINE from the sky", "l", 0.30),
               ("katana back: slow sheathe ... click", "e-0.25", 0.45)],
        ending="katana sheathed: every cut opens at once on the click",
    ),
}


def resample(rig, poses, speed):
    if abs(speed - 1.0) < 1e-6:
        return list(poses)
    out, n = [], int((len(poses) - 1) / speed) + 1
    for k in range(n):
        x = k * speed
        i = int(x)
        j = min(i + 1, len(poses) - 1)
        out.append(gb.blend(rig, poses[i], poses[j], x - i))
    return out


def hips_w(rig, p):
    return gb.world_of(rig, p)[1][rig.i("Hips")]


def shift(rig, p, dx, dz, dy=0.0):
    q = gb.move_pose(rig, p, 0.0, (0.0, 0.0), (dx, dz))
    if dy:
        hi = rig.i("Hips")
        Wp = rig.restW[rig.parent[hi]]
        q = (q[0], q[1] + Wp.T @ np.array([0.0, dy, 0.0]))
    return q


def smooth(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


def lift_at(keys, t):
    if t <= keys[0][0]:
        return keys[0][1]
    for (a, ya), (b, yb) in zip(keys, keys[1:]):
        if t <= b:
            u = (t - a) / max(1e-6, b - a)
            return ya + (yb - ya) * (u if yb < ya else 1 - (1 - u) ** 2)   # rise eases out, falls accelerate
    return keys[-1][1]


def stitch(name, rig=None):
    """the version's segments stitched + retimed: out = [(pose, weapon or None, (segment, raw frame))] in the target
    frame (he starts at the origin facing +Z, the target at (0, 0, TZ)) and its timeline (hits, flashes, swaps, ...).
    gen_blademaster.py builds the shipped ultimate from this (then its own style + physics pass)."""
    V = VERSIONS[name]
    if rig is None:
        bj, bb = r.read_glb(r.BODY)
        rig = r.Rig(bj, bb)
    pk = gb.Pack(rig)
    span = int(0.30 * FPS)
    out = []           # (pose, weapon, (seg, raw frame))
    seg_t = []         # per segment: first emitted frame
    cur = None
    yaw = 0.0
    for si, s in enumerate(V["segs"]):
        raw = resample(rig, pk.dense(s["p"], s["c"])[1], s.get("speed", 1.0))
        sp = s.get("speed", 1.0)
        f0 = int(round(s["t0"] * FPS / sp))
        f1 = min(len(raw) - 1, int(round(s["t1"] * FPS / sp)))
        hits, _ = gb.hits_of(rig, raw[f0:f1 + 1])
        s["_hits"] = [f0 + h for h in hits]
        if s.get("hold"):                                 # a moving hold: the pose at f0 sinking 4 cm on leg IK
            n = int(s["hold"] * FPS)
            hold = []
            for k in range(n):
                u = smooth((k + 1) / float(n))
                got = gb.leg_ik(rig, raw[f0][0], raw[f0][1], 0.04 * u)
                hold.append(got if got else raw[f0])
            raw = raw[:f0] + hold + raw[f0:]
            f1 += n
            s["_hits"] = [h + n for h in s["_hits"]]
        if s.get("hang"):                                 # a held pose (in the air): that frame repeated, the lift drifts it
            th, sec = s["hang"]
            fh = min(f1, int(round(th * FPS / sp)))
            n = int(sec * FPS)
            raw = raw[:fh] + [raw[fh]] * n + raw[fh:]
            f1 += n
            s["_hits"] = [h + (n if h >= fh else 0) for h in s["_hits"]]
        if "yaw" in s:
            yaw = math.radians(s["yaw"])
        place = s.get("place")
        if place:                                         # a blink: start on a ring round the target, facing it
            a = math.radians(place[0])
            px, pz = math.sin(a) * place[1], TZ + math.cos(a) * place[1]
            yaw = math.atan2(-math.sin(a), -math.cos(a))
        # this segment in the world: turned onto its target line (pack +Z = toward the target)
        R = gb.rot_y(yaw)
        if cur is None:
            h0 = hips_w(rig, raw[f0])
            moved = [gb.move_pose(rig, p, yaw, (h0[0], h0[2]), (-h0[0], -h0[2])) for p in raw]
            fa = fb = None
        else:
            A = cur["poses"]
            a_lo = max(cur["f0"] + 1, cur["f1"] - span)
            a_hi = min(len(A) - 2, cur["f1"] + span)
            b_hi = min(len(raw) - 2, f0 + span)
            if s["_hits"]:
                b_hi = max(f0 + 2, min(b_hi, s["_hits"][0] - int(0.18 * FPS)))
            if cur["hits"]:                              # A keeps its follow-through (>= 0.18 s after its last strike)
                a_lo = max(a_lo, min(a_hi - 1, cur["hits"][-1] + int(0.18 * FPS)))
            a_hi = max(a_hi, min(len(A) - 2, cur["f0"] + 2))
            a_lo = max(1, min(a_lo, a_hi - 1))
            b_hi = max(b_hi, max(1, f0) + 1)
            Rinv = gb.rot_y(-yaw)
            FA = {f: np.array([Rinv @ v for v in gb.features_t(rig, gb.world_of(rig, A[f])[1])])
                  for f in range(a_lo - 1, a_hi + 2)}
            FB = {f: gb.features_t(rig, gb.world_of(rig, raw[f])[1]) for f in range(max(0, f0 - 1), b_hi + 2)}
            best = None
            for fa_ in range(a_lo, a_hi + 1):
                va = FA[fa_ + 1] - FA[fa_ - 1]
                for fb_ in range(max(1, f0), b_hi + 1):
                    vb = FB[fb_ + 1] - FB[fb_ - 1]
                    d = np.sum(gb.FEAT_W * np.linalg.norm(FA[fa_] - FB[fb_], axis=1)) + \
                        2.0 * np.sum(gb.FEAT_W * np.linalg.norm(va - vb, axis=1))
                    if best is None or d < best[0]:
                        best = (d, fa_, fb_)
            d, fa, fb = best
            if place:                                    # a blink: A plays to its end, B from its start (a cut)
                fa, fb, d = max(cur["f0"] + 1, min(len(A) - 2, cur["f1"])), max(1, f0), 0.0
            ha = hips_w(rig, A[fa])
            hb = hips_w(rig, raw[fb])
            if place:
                ha = np.array([px, 0.0, pz])
            moved = [gb.move_pose(rig, p, yaw, (hb[0], hb[2]), (ha[0] - hb[0], ha[2] - hb[2])) for p in raw]
        fwd = R @ np.array([0.0, 0.0, 1.0])
        start = fb if fb is not None else f0
        if "reach" in s:                                  # scale the travel so he ends `reach` m short of the target
            hs, he = hips_w(rig, moved[start]), hips_w(rig, moved[f1])
            tgt = np.array([0.0, 0.0, TZ])
            want = np.dot(tgt - hs, fwd) - s["reach"]
            got = np.dot(he - hs, fwd)
            k = 0.0 if abs(got) < 0.05 else max(0.0, min(1.5, want / got))
            nm = []
            for p in moved:
                h = hips_w(rig, p)
                dlt = (h - hs) * (k - 1.0)
                nm.append(shift(rig, p, dlt[0], dlt[2]))
            moved = nm
        if s.get("flash"):                               # flash step: the body slides `dist` along the line in `dur`
            tf, dur, past = s["flash"]
            hs = hips_w(rig, moved[f0])
            tgt = np.array([0.0, 0.0, TZ])
            dist = np.dot(tgt - hs, fwd) + past
            ff, fd = f0 + int(tf * FPS), max(1, int(dur * FPS))
            moved = [shift(rig, p, *(fwd[[0, 2]] * dist * smooth((f - ff) / fd))) for f, p in enumerate(moved)]
            s["_flash"] = (ff, fd)
        if s.get("lift"):
            moved = [shift(rig, p, 0.0, 0.0, lift_at(s["lift"], (f - f0) / FPS)) for f, p in enumerate(moved)]
        s["_yaw"] = yaw
        if cur is not None:
            for f in range(cur["f0"], fa):
                out.append((A[f], cur["w"], (cur["si"], f)))
            xf = int(round(min(0.22, max(0.10, 0.10 + 0.012 * d)) * FPS)) if not place else 4
            seg_t.append(len(out))
            for k in range(xf):
                u = smooth((k + 0.5) / xf)
                pa = A[min(len(A) - 1, fa + k)]
                pb = moved[min(len(moved) - 1, fb + k)]
                if place:                                # blink: no pose blend across the gap, a cut
                    out.append((pb, s["w"], (si, fb + k)))
                else:
                    out.append((gb.blend(rig, pa, pb, u), s["w"] if u >= 0.5 else cur["w"],
                                (si, fb + k) if u >= 0.5 else (cur["si"], fa + k)))
            cur = {"poses": moved, "f0": fb + xf, "f1": f1, "w": s["w"], "si": si, "hits": s["_hits"]}
        else:
            seg_t.append(0)
            cur = {"poses": moved, "f0": f0, "f1": f1, "w": s["w"], "si": si, "hits": s["_hits"]}
    for f in range(cur["f0"], cur["f1"] + 1):
        out.append((cur["poses"][f], cur["w"], (cur["si"], f)))
    out = gb.warp(rig, out)                              # dead time cut, snap into strikes, cuts linger

    # ---- timeline: segments, hits, swaps, flashes, enemy track, FX ----
    T = [i / FPS for i in range(len(out))]
    HY = [hips_w(rig, o[0])[1] for o in out]
    first = {}
    for i, o in enumerate(out):
        first.setdefault(o[2][0], i)
    segs = V["segs"]

    def at(lab, dt):                                     # time of (segment label, seconds into it)
        si = next(i for i, s in enumerate(segs) if s["lab"] == lab)
        if isinstance(dt, str) and dt.startswith("l"):   # "l+0.0": the landing after the segment's first hit
            hs = [h[0] for h in hits if h[1] == si]
            t0_ = hs[0] if hs else first.get(si, 0) / FPS
            fr = [i for i, o in enumerate(out) if o[2][0] == si and i / FPS > t0_ and HY[i] < 0.62]
            return round((fr[0] if fr else int(t0_ * FPS)) / FPS + float(dt[1:] or 0), 3)
        if isinstance(dt, str) and dt.startswith("e"):   # "e-0.2": seconds before the segment's last frame
            last = max(i for i, o in enumerate(out) if o[2][0] == si)
            return round(last / FPS + float(dt[1:] or 0), 3)
        if isinstance(dt, str):                          # "h0" / "h-1" (+ offset "h0+0.1"): that hit of the segment
            hs = [h[0] for h in hits if h[1] == si]
            k, _, off = dt[1:].partition("+")
            return round(hs[int(k)] + float(off or 0), 3) if hs else round(first.get(si, 0) / FPS, 3)
        return round(first.get(si, 0) / FPS + dt, 3)
    hits, flashes = [], []
    for si, s in enumerate(segs):
        for h in (s["_hits"] if s["w"] else []):
            c = [i for i, o in enumerate(out) if o[2][0] == si]
            if c:
                i = min(c, key=lambda i: abs(out[i][2][1] - h))
                if abs(out[i][2][1] - h) < 4:
                    hits.append([round(i / FPS, 3), si])
        if s.get("_flash"):
            ff, fd = s["_flash"]
            c = [i for i, o in enumerate(out) if o[2][0] == si and ff <= o[2][1] <= ff + fd]
            if c:
                flashes.append([round(c[0] / FPS, 3), round(c[-1] / FPS + 1 / FPS, 3)])
    if V.get("sheathe"):
        ts = at(*V["sheathe"])
        out = [(o[0], None if i / FPS >= ts else o[1], o[2]) for i, o in enumerate(out)]
    swaps, w = [], "?"
    for i, o in enumerate(out):
        if o[1] != w:
            swaps.append([round(i / FPS, 3), o[1]])
            w = o[1]
    labels = [[round(first[si] / FPS, 3), s["lab"], s["w"]] for si, s in enumerate(segs) if si in first]
    enemy = []
    for e in V.get("enemy", []):
        enemy.append([at(e[0], e[1]), e[2], e[3] if len(e) > 3 else ""])
    fx = [[at(a, b), kind, val] for a, b, kind, val in V.get("fx", [])]
    stops = [[at(a, b), d] for a, b, d in V.get("stops", [])]
    waves = [h[0] for h in hits if segs[h[1]].get("waves")]

    return {"out": out, "rig": rig, "swaps": swaps, "hits": hits, "flashes": flashes, "labels": labels, "enemy": enemy,
            "fx": fx, "stops": stops, "waves": waves, "segs": segs, "at": at}


def build(name):
    V = VERSIONS[name]
    bj, bb = r.read_glb(r.BODY)
    rig = r.Rig(bj, bb)
    st = stitch(name, rig)
    out, swaps, hits, flashes, labels = st["out"], st["swaps"], st["hits"], st["flashes"], st["labels"]
    enemy, fx, stops, waves = st["enemy"], st["fx"], st["stops"], st["waves"]
    T = [i / FPS for i in range(len(out))]
    os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
    j, b = r.pack(bj, bb, meshes=True, keep_anims=False, new_clips={"ult": (T, [o[0] for o in out])}, rig=rig)
    glb = os.path.join(HERE, "out", name + ".glb")
    r.save_glb(glb, j, bytes(b))
    meta = {"len": T[-1], "tz": TZ, "title": V["title"], "ending": V["ending"], "swaps": swaps, "hits": hits,
            "flashes": flashes, "labels": labels, "enemy": enemy, "fx": fx, "stops": stops, "waves": waves,
            "wset": gb.WSET}
    with open(os.path.join(HERE, "out", name + ".js"), "w") as fh:
        fh.write("window.GLB=%s;window.META=%s;" % (json.dumps(base64.b64encode(open(glb, "rb").read()).decode()),
                                                    json.dumps(meta)))
    print(json.dumps({k: meta[k] for k in ("len", "swaps", "hits", "flashes", "labels", "enemy", "fx", "stops")}))


def built(name="D_mix"):
    """the SHIPPED ultimate (gen_blademaster.ult_clip: style + physics pass, key poses as the game tweens them) with its
    movement track laid back on (target at TZ, as in the game when he starts TZ m away) -> out/<name>_built.js, the
    previz viewer's format: bash go.sh <name>_built (the go.sh build step is skipped for *_built)."""
    import keyreduce as kr  # noqa
    bj, bb = r.read_glb(r.BODY)
    rig = r.Rig(bj, bb)
    (tt, pp, ee), _, wpn, tr, _, _ = gb.ult_clip(rig)
    _, dense = kr.resample(rig, tt, pp, ee)
    n = min(len(dense), len(tr["x"]))
    out = [(shift(rig, dense[k], tr["x"][k], tr["z"][k], tr["alt"][k]), None if wpn[k] == "none" else wpn[k], None)
           for k in range(n)]
    st = stitch(name, rig)                                # the timeline (labels, enemy, fx, stops) of the same cut
    T = [i / FPS for i in range(n)]
    swaps, w = [], "?"
    for i, o in enumerate(out):
        if o[1] != w:
            swaps.append([round(i / FPS, 3), o[1]])
            w = o[1]
    tag = name + "_built"
    os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
    j, b = r.pack(bj, bb, meshes=True, keep_anims=False, new_clips={"ult": (T, [o[0] for o in out])}, rig=rig)
    glb = os.path.join(HERE, "out", tag + ".glb")
    r.save_glb(glb, j, bytes(b))
    V = VERSIONS[name]
    meta = {"len": T[-1], "tz": TZ, "title": V["title"] + " (BUILT: shipped clip)", "ending": V["ending"], "swaps": swaps,
            "hits": st["hits"], "flashes": st["flashes"], "labels": st["labels"], "enemy": st["enemy"], "fx": st["fx"],
            "stops": st["stops"], "waves": st["waves"], "wset": gb.WSET}
    with open(os.path.join(HERE, "out", tag + ".js"), "w") as fh:
        fh.write("window.GLB=%s;window.META=%s;" % (json.dumps(base64.b64encode(open(glb, "rb").read()).decode()),
                                                    json.dumps(meta)))
    print(json.dumps({"len": meta["len"], "keys": len(tt), "swaps": swaps}))


if __name__ == "__main__":
    if sys.argv[1].endswith("_built"):
        built(sys.argv[1][:-len("_built")])
    else:
        build(sys.argv[1])

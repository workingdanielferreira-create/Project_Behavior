"""Sueko's clips from the animation packs (Doodo 2026-12-12: "define the actions from a theoretical standpoint, then
refer to all available animation asset packs to re-enact the vision"). The theory per move is in SUEKO_MOVES below
(and the thread's moveset_theory.md); each action = one or more Paragon hero clips (characters/ual_swordsman/
paragon/<Hero>.glb, already on the shared body), stitched like Blademaster (gen_blademaster.seam: best frame pair,
B moved onto A, cross-fade), optionally retimed (piecewise time warp), loops closed on their most similar frame,
then reduced to key poses (keyreduce.py) and written into characters/Sueko/Sueko.glb. Every other clip in the .glb
(idle, run, defend, transform, switch_*) is kept as it is. pb_body.packs lists the clips built here, so
retarget2d.py keeps them on a rebuild.

    python v3/tools/sueko/gen_sueko_packs.py              write the clips, print strike times
    python v3/tools/sueko/gen_sueko_packs.py --dry        only print what would be built
"""
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(HERE)
sys.path.insert(0, TOOLS)
sys.path.insert(0, os.path.join(TOOLS, "blademaster"))
import retarget2d as r  # noqa: E402
import keyreduce as kr  # noqa: E402
import gen_blademaster as gb  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(TOOLS))
LIB = os.path.join(ROOT, "characters", "ual_swordsman")
NAME = "Sueko"
FPS = 60
XFADE = 0.12

# action: {segs: [(hero, clip, t0, t1)], warp: [(src s, out s) ...] on the stitched timeline, loop: (lo, hi) s window
# for the loop end, strike: the hand(s) whose speed peak = the release (kit timing), theory: one line}
SUEKO_MOVES = {
    "attack_normal": {
        "theory": "Star Needle: right palm cocked by the shoulder, snapped straight at the target, recoil to guard",
        "segs": [("Gideon", "Attack__Primary_Attack_A_Medium", 0.0, 0.62, "air")],
        "warp": [(0.0, 0.0), (0.62, 0.48)], "strike": ("fwd", "RightHand")},
    "attack_normal_2": {
        "theory": "Star Needle II: the mirror, left palm, torso counter-rotating",
        "segs": [("Gideon", "Attack__Primary_Attack_B_Medium", 0.0, 0.62, "air")],
        "warp": [(0.0, 0.0), (0.62, 0.48)], "strike": ("fwd", "LeftHand")},
    "attack_normal_3": {
        "theory": "Star Comet: an airborne spinning surge, the arm whipped round and flung at the target, settling back into the hover",
        "segs": [("Fey", "Ability__Ability_RMB", 0.0, 1.43)],
        "warp": None, "strike": ("fwd", "RightHand"), "strike_win": (0.25, 0.8)},
    "attack_special": {
        "theory": "Star Lance: casting arm swung back, plant a wide braced stance, both hands forward, hold the channel",
        "segs": [("Phase", "Attack__Primary_Attack_C_Fast", 0.0, 0.32, "air"), ("Phase", "R_Ability_Loop", 0.0, 0.95)],
        "warp": None, "strike": ("reach", "RightHand", "LeftHand")},
    "attack_special_2": {
        "theory": "Starfall: reach out with open hands (the tell), clench, haul back to the chest (the detonation)",
        "segs": [("Phase", "RMB_Pull", 0.0, 1.30, "air")],
        "warp": [(0.0, 0.0), (0.317, 0.40), (1.30, 1.38)], "strike": ("back", "RightHand", "LeftHand")},
    "ultimate": {
        "theory": "Zodiac: rise higher with both arms thrown to the sky (call), hold the reach, crush both down in mid-air",
        "segs": [("Fey", "Ability__Ability_R_Intro", 0.0, 1.16), ("Gideon", "Cosmic_Rift", 0.56, 1.88, "air")],
        "warp": [(0.0, 0.0), (0.6, 0.6), (1.15, 1.5), (2.47, 2.82)], "strike": ("low", "RightHand", "LeftHand")},
    "air": {
        "theory": "Hover: levitating, one knee tucked, arms floating out",
        "segs": [("Muriel", "Travel_Idle", 0.0, 2.68)], "loop": (2.0, 2.68)},
    "air_move": {
        "theory": "Flight: flat out, body horizontal (Dragon Ball flight)",
        "segs": [("Muriel", "Travel_Fwd", 0.0, 3.0)], "loop": (1.6, 3.0)},
}
_glb = {}
if os.environ.get("SUEKO_TRY"):                          # try a clip on an action: SUEKO_TRY="act=Hero:clip:t0:t1" (review)
    _a, _c = os.environ["SUEKO_TRY"].split("=", 1)
    _h, _k, _t0, _t1 = _c.split(":")
    SUEKO_MOVES[_a] = dict(SUEKO_MOVES[_a], segs=[(_h, _k, float(_t0), float(_t1))], warp=None)


def load(rig, hero, clip):
    p = os.path.join(LIB, "paragon", hero + ".glb")
    if not os.path.exists(p):
        p = os.path.join(LIB, "packs", hero + ".glb")
    if p not in _glb:
        _glb[p] = r.read_glb(p)
    j, b = _glb[p]
    an = next(a for a in j["animations"] if a["name"] == clip)
    return kr.clip_from_glb(rig, j, b, an)[1]


HOVER = ("Muriel", "Travel_Idle")                       # the levitating lower body every grounded cast is put on


def _legs(rig):
    """joints from the hips down (hips + both legs): the hover clip's; everything else = the cast's."""
    hi = rig.i("Hips")
    keep = {hi}
    for root in ("LeftUpLeg", "RightUpLeg"):
        st = [rig.i(root)]
        while st:
            n = st.pop()
            keep.add(n)
            st += [c for c, p_ in rig.parent.items() if p_ == n]
    return keep


def airborne(rig, poses, phase=0.0):
    """Sueko fights from the sky (Doodo 2026-12-12): a grounded cast is played on the hover's lower body. Hips + legs =
    Muriel's levitation (looped), the torso keeps the cast's WORLD orientation (Spine re-solved under the new hips), so
    arms still aim where the cast aimed; the cast's hip drop / lean is carried as a small tilt of the hips."""
    hov = load(rig, *HOVER)
    hov = hov[:int(2.0 * FPS)]
    legs = _legs(rig)
    hi, sp = rig.i("Hips"), rig.i("Spine")
    out = []
    for k, (loc, hT) in enumerate(poses):
        hl, hT2 = hov[(k + int(phase * FPS)) % len(hov)]
        new = dict(loc)
        for n in legs:
            new[n] = hl.get(n, rig.R[n])
        Wc, _ = gb.world_of(rig, (loc, hT))
        Wn, _ = gb.world_of(rig, (new, hT2))
        new[sp] = Wn[hi].T @ Wc[hi] @ loc.get(sp, rig.R[sp])
        out.append((new, hT2.copy()))
    return out


def origin(rig, poses):
    """moved so the first frame's hips stand over the origin (the pack's own +Z = toward the target, kept)."""
    hp = gb.world_of(rig, poses[0])[1][rig.i("Hips")]
    return [gb.move_pose(rig, p, 0.0, (hp[0], hp[2]), (-hp[0], -hp[2])) for p in poses]


def stitch(rig, segs):
    out = None
    xf = int(round(XFADE * FPS))
    for seg in segs:
        hero, clip, t0, t1 = seg[:4]
        poses = load(rig, hero, clip)
        if len(seg) > 4 and seg[4] == "air":
            poses = airborne(rig, poses)
        f0, f1 = int(round(t0 * FPS)), min(len(poses) - 1, int(round(t1 * FPS)))
        if out is None:
            out = origin(rig, poses[f0:f1 + 1])
            continue
        span = int(0.2 * FPS)
        d, fa, fb = gb.seam(rig, out, poses, len(out) - 1 - span, len(out) - 2, f0, f0 + span)
        PA, PB = gb.world_of(rig, out[fa])[1], gb.world_of(rig, poses[fb])[1]
        ha, hb = PA[rig.i("Hips")], PB[rig.i("Hips")]
        moved = [gb.move_pose(rig, p, 0.0, (hb[0], hb[2]), (ha[0] - hb[0], ha[2] - hb[2])) for p in poses]
        head = out[:fa]
        for k in range(xf):
            u = (k + 0.5) / xf
            u = u * u * (3 - 2 * u)
            head.append(gb.blend(rig, out[min(len(out) - 1, fa + k)], moved[min(f1, fb + k)], u))
        out = head + moved[fb + xf:f1 + 1]
    return out


def retime(rig, poses, warp):
    """piecewise-linear time warp: [(source s, output s)] -> dense output at FPS (slerp between source frames)."""
    if not warp:
        return poses
    src = np.array([w[0] for w in warp])
    dst = np.array([w[1] for w in warp])
    n = int(round(dst[-1] * FPS)) + 1
    out = []
    for k in range(n):
        s = float(np.interp(k / FPS, dst, src)) * FPS
        i = min(len(poses) - 1, int(math.floor(s)))
        u = s - i
        out.append(poses[i] if u < 1e-6 or i >= len(poses) - 1 else gb.blend(rig, poses[i], poses[i + 1], u))
    return out


def close_loop(rig, poses, win):
    F0 = gb.features(rig, gb.world_of(rig, poses[0])[1])
    lo, hi = int(win[0] * FPS), min(len(poses) - 1, int(win[1] * FPS))
    f1 = min(range(lo, hi + 1), key=lambda f: np.sum(gb.FEAT_W * np.linalg.norm(
        gb.features(rig, gb.world_of(rig, poses[f])[1]) - F0, axis=1)))
    seq = poses[:f1 + 1]
    nb = min(14, len(seq) // 4)
    for k in range(nb):
        u = (k + 1) / (nb + 1)
        seq[-nb + k] = gb.blend(rig, seq[-nb + k], seq[0], u * u * (3 - 2 * u))
    # a loop must not travel: the hips' ground drift is taken out
    h0 = gb.world_of(rig, seq[0])[1][rig.i("Hips")]
    return [gb.move_pose(rig, p, 0.0, (0, 0), (h0[0] - gb.world_of(rig, p)[1][rig.i("Hips")][0],
                                                h0[2] - gb.world_of(rig, p)[1][rig.i("Hips")][2])) for p in seq]


def grounded(rig, poses):
    """the pack bodies (UE Manny) crouch deeper than ours: lift the hips where a foot would sink through the floor,
    the lift eased over neighbouring frames (no pop)."""
    hi = rig.i("Hips")
    Wp = rig.restW[rig.parent[hi]]
    sink = np.array([max(0.0, rig.rest_low - 0.005 - r.lowest_point(rig, gb.world_of(rig, p)[1])) for p in poses])
    if sink.max() <= 0:
        return poses
    k = 6
    lift = np.array([sink[max(0, i - k):i + k + 1].max() for i in range(len(sink))])
    w = np.hanning(2 * k + 3)[1:-1]
    lift = np.maximum(np.convolve(np.pad(lift, k, mode="edge"), w / w.sum(), mode="valid"), sink)
    return [(p[0], p[1] + Wp.T @ np.array([0.0, lift[i], 0.0])) for i, p in enumerate(poses)]


def strike(rig, poses, spec):
    """the release frame: fwd = peak forward (+Z) hand speed, back = peak backward (the pull), down = peak downward
    (the slam), low = the hands' lowest frame (the slam lands), reach = first frame the hands get to 92 % of their furthest forward reach (a held beam starts)."""
    mode, hands = spec[0], spec[1:]
    pts = np.array([[gb.world_of(rig, p)[1][rig.i(h)] for h in hands] for p in poses]).mean(1)     # frames x 3
    if mode == "low":                                    # the slam lands: hands at their lowest
        f = int(np.argmin(pts[:, 1]))
        return f, float(pts[f, 1])
    if mode == "reach":
        z = pts[:, 2] - pts[0, 2]
        f = int(np.argmax(z >= 0.92 * z.max()))
        return f, float(z[f])
    ax, sg = {"fwd": (2, 1), "back": (2, -1), "down": (1, -1)}[mode]
    v = np.r_[0, np.diff(pts[:, ax]) * FPS] * sg
    f = int(np.argmax(v))
    return f, float(v[f])


def build(dry=False, only=None, preview=None):
    bj, bb = r.read_glb(r.BODY)
    rig = r.Rig(bj, bb)
    clips, report = {}, {}
    for act, m in SUEKO_MOVES.items():
        if only and act not in only:
            continue
        poses = stitch(rig, m["segs"])
        poses = retime(rig, poses, m.get("warp"))
        if m.get("loop"):
            poses = close_loop(rig, poses, m["loop"])
        else:
            poses = grounded(rig, poses)
        times = [k / FPS for k in range(len(poses))]
        must = []
        rep = {"len": round(times[-1], 2)}
        if m.get("strike"):
            w0, w1 = (int(x * FPS) for x in m.get("strike_win", (0, len(poses) / FPS)))
            f, v = strike(rig, poses[w0:w1 + 1], m["strike"])
            f += w0
            must.append(f)
            rep["strike_s"] = round(f / FPS, 3)
            rep["strike_frac"] = round(f / max(1, len(poses) - 1), 3)
        tol = (0.012, 0.03) if m.get("loop") else (0.03, 0.06)
        clips[act] = kr.reduce(rig, times, poses, must=must, tol_body=tol[0], tol_tip=tol[1])
        rep["keys"] = len(clips[act][0])
        report[act] = rep
    print(json.dumps(report, indent=1))
    if preview:                                          # the tweened clips on the full-mesh body (review renders)
        dense = {a: kr.resample(rig, *c) for a, c in clips.items()}
        j, b = r.pack(bj, bb, meshes=True, keep_anims=False, new_clips=dense, rig=rig)
        r.save_glb(preview, j, bytes(b))
    if dry:
        return report
    path = os.path.join(ROOT, "characters", NAME, NAME + ".glb")
    sj, sb = r.read_glb(path)
    sj["animations"] = [a for a in sj["animations"] if a["name"] not in clips]
    pb = dict((sj["scenes"][0].get("extras") or {}).get("pb_body") or {})
    pb["anim3d"] = [a for a in pb.get("anim3d", []) if a not in clips]
    if not pb["anim3d"]:
        pb.pop("anim3d")
    pb["packs"] = {a: [list(s[:2]) for s in m["segs"]] for a, m in SUEKO_MOVES.items()}
    pb["source"] = "v3/tools/sueko/gen_sueko_packs.py (Paragon pack clips) + retarget2d.py (the rest)"
    out, bin_ = r.pack(sj, sb, meshes=False, keep_anims=True, new_clips=clips, rig=rig, extras={"pb_body": pb})
    total = r.save_glb(path, out, bin_)
    print("%s (%d KB)" % (os.path.relpath(path, ROOT), total // 1024))
    json.dump(report, open(os.path.join(HERE, "packs", "report.json"), "w"), indent=1)
    return report


if __name__ == "__main__":
    a = sys.argv[1:]
    build("--dry" in a or "--preview" in a, [x for x in a if not x.startswith("--") and not x.endswith(".glb")] or None,
          next((x for x in a if x.endswith(".glb")), None) if "--preview" in a else None)

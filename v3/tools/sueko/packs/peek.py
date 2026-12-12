"""Peek at pack clips: side + front stick figures of a few clips, one row each (choosing clips for Sueko).

    python v3/tools/sueko/packs/peek.py out.png Hero:clip[@t0-t1] ...   (Hero = paragon/<Hero>.glb or packs/<Name>.glb)
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, TOOLS)
sys.path.insert(0, os.path.join(TOOLS, "blademaster"))
import retarget2d as r  # noqa: E402
import gen_blademaster as gb  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(TOOLS))
LIB = os.path.join(ROOT, "characters", "ual_swordsman")
BONES = [("Hips", "Spine"), ("Spine", "Spine2"), ("Spine2", "Neck"), ("Neck", "Head"),
         ("Spine2", "RightArm"), ("RightArm", "RightForeArm"), ("RightForeArm", "RightHand"),
         ("Spine2", "LeftArm"), ("LeftArm", "LeftForeArm"), ("LeftForeArm", "LeftHand"),
         ("Hips", "RightUpLeg"), ("RightUpLeg", "RightLeg"), ("RightLeg", "RightFoot"),
         ("Hips", "LeftUpLeg"), ("LeftUpLeg", "LeftLeg"), ("LeftLeg", "LeftFoot")]
_glb = {}


def load(hero, clip, rig):
    p = os.path.join(LIB, "paragon", hero + ".glb")
    if not os.path.exists(p):
        p = os.path.join(LIB, "packs", hero + ".glb")
    if p not in _glb:
        _glb[p] = r.read_glb(p)
    j, b = _glb[p]
    an = next(a for a in j["animations"] if a["name"] == clip)
    return gb.kr.clip_from_glb(rig, j, b, an)


def main():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    out, specs = sys.argv[1], sys.argv[2:]
    bj, bb = r.read_glb(r.BODY)
    rig = r.Rig(bj, bb)
    cols = 8
    fig, axs = plt.subplots(len(specs) * 2, cols, figsize=(cols * 1.7, len(specs) * 4.0))
    axs = np.atleast_2d(axs)
    for a in axs.flat:
        a.axis("off")
    for si, s in enumerate(specs):
        hero, rest = s.split(":", 1)
        clip, win = (rest.split("@") + [None])[:2]
        times, poses = load(hero, clip, rig)
        f0, f1 = 0, len(poses) - 1
        if win:
            a_, b_ = win.split("-")
            f0, f1 = int(float(a_) * 60), min(f1, int(float(b_) * 60))
        idx = np.linspace(f0, f1, cols).round().astype(int)
        P0 = gb.world_of(rig, poses[f0])[1]
        h0 = P0[rig.i("Hips")]
        for c, f in enumerate(idx):
            P = gb.world_of(rig, poses[f])[1]
            for row, (u, v) in enumerate(((2, 1), (0, 1))):      # side (z right), front (x)
                a = axs[si * 2 + row, c]
                for p, q in BONES:
                    A, B = P[rig.i(p)] - h0, P[rig.i(q)] - h0
                    col = "#d32f2f" if "Right" in p + q else ("#1565c0" if "Left" in p + q else "k")
                    a.plot([A[u], B[u]], [A[v] + h0[1], B[v] + h0[1]], col, lw=1.6)
                a.plot([-1.6, 1.6], [0, 0], "#7cb342", lw=.5)
                a.set_xlim(-1.1, 1.1)
                a.set_ylim(-.1, 2.2)
                a.set_aspect("equal")
                if row == 0:
                    a.set_title("%.2f" % (f / 60.0), fontsize=6)
        axs[si * 2, 0].text(-1.1, 2.3, "%s  %s  (%.2f s)  side / front" % (hero, clip, times[-1]), fontsize=9,
                            color="#333")
    fig.subplots_adjust(0.01,0.01,0.99,0.97,0.02,0.12)
    fig.savefig(out, dpi=80)


if __name__ == "__main__":
    main()

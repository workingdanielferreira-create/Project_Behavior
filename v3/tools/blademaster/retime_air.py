"""Blademaster air string retime (Daniel 2026-12-08: "properly correct the timings ... fluidity and seamlessness,
natural looking"; his picks: retime + join the ends, new lengths, attack_air_normal_3 accelerating and uneven).

Works on Daniel's own Rig Forge 3D save (characters/blademaster/blademaster.glb): his key POSES stay; only the key
TIMES move (a piecewise-linear time warp per clip, WARPS below, old clip seconds -> new clip seconds, keys rounded onto
the 60 fps grid), and the LAST key of attack_air_normal / _2 / _3 becomes the next clip's FIRST pose (every bone + the
hip height), eased in "smooth", and all four start with their hips on one ground spot (see C below), so the string
flows 1 -> 2 -> 3 -> 4 with no pop at the cross-fade. attack_air_normal_4 keeps its landing end.

What was wrong (measured at game speed): dead stalls after the strikes (blade < 2 m/s for 0.2 s in _1 / _2, 0.53 s
in _4), the clips settling back to a standing guard before the next hit, _3 / _4 played 2.83x their pack speed (blade
tip ~100 m/s = 1.7 m per frame: a strobe), _3's four repeats identical (a metronome), and 1.2-1.3 m (hand) / 2-3 m
(tip) jumps between one clip's end and the next one's start.

Also writes the new lengths into blademaster.fxkit.json `timing` (frames at 16.667 ms) and the Rig Forge 3D Moves
blocks (pb_rig3d.segs, frames warped the same way). A backup of both files goes to characters/blademaster/_backups.

    python v3/tools/blademaster/retime_air.py           refuses unless the clips still have their old lengths
"""
import json
import os
import shutil
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import retarget2d as r  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
CDIR = os.path.join(ROOT, "characters", "blademaster")
GLB = os.path.join(CDIR, "blademaster.glb")
FXK = os.path.join(CDIR, "blademaster.fxkit.json")
FPS = 60.0

# old clip time -> new clip time (seconds). The pieces, by what the clip does there:
WARPS = {
    # 3 quick cuts (kept at their own speed) | near-still 0.2 s -> 0.1 s moving hold | settle -> flow into _2
    "attack_air_normal": ([0, 0.45, 0.65, 1.033], [0, 0.45, 0.55, 0.75]),
    # opening cut | 0.15 s still wind-up -> 0.08 | strike (own speed) | 0.2 s stall -> 0.1 | flow into _3
    "attack_air_normal_2": ([0, 0.25, 0.40, 0.533, 0.733, 1.033], [0, 0.25, 0.33, 0.463, 0.563, 0.80]),
    # four "Speed Katana Air Start" repeats (0.6 s each in the pack): 0.40 / 0.34 / 0.29 s = 1.5x / 1.76x / 2.07x
    # (accelerating, uneven); the last: swing 0.12, tense micro-hold 0.06, lunging cut 0.26 (into _4)
    "attack_air_normal_3": ([0, 0.6, 1.2, 1.8, 2.067, 2.267, 2.833],
                            [0, 0.40, 0.74, 1.03, 1.15, 1.21, 1.47]),
    # rise 0.25 | strike 0.34 | 1.5 s dead hang -> 0.10 moving hold | wind-up 0.18 | flurry 0.36 (1.5x) | slow rise
    # 0.20 | last cut 0.16 | down to the floor 0.10
    "attack_air_normal_4": ([0, 0.6, 1.25, 2.75, 3.2, 3.75, 4.45, 4.75, 5.0],
                            [0, 0.25, 0.59, 0.69, 0.87, 1.23, 1.43, 1.59, 1.69]),
}
OLD_LEN = {"attack_air_normal": 1.033, "attack_air_normal_2": 1.033, "attack_air_normal_3": 2.833,
           "attack_air_normal_4": 5.0}
CHAIN = ["attack_air_normal", "attack_air_normal_2", "attack_air_normal_3", "attack_air_normal_4"]
JOIN_EASE = "smooth"
RM_MIN = 0.25            # v3/js/retarget.js GLB_RM_MIN (1.8 m body)


def warp(name, t):
    a, b = WARPS[name]
    return float(np.interp(t, a, b))


def main():
    j, b = r.read_glb(GLB)
    b = bytearray(b)
    anims = {a["name"]: a for a in j["animations"]}
    names = [n.get("name", "") for n in j["nodes"]]
    ex = j["scenes"][0]["extras"]
    pk = ex["pb_keys"]
    for c in CHAIN:
        end = max(float(r.acc_array(j, b, s["input"])[-1, 0]) for s in anims[c]["samplers"])
        if abs(end - OLD_LEN[c]) > 0.01:
            print("refused: %s is %.3f s long, expected %.3f (already retimed, or re-saved?)" % (c, end, OLD_LEN[c]))
            return 1
    stamp = time.strftime("%Y%m%d-%H%M%S")
    os.makedirs(os.path.join(CDIR, "_backups"), exist_ok=True)
    shutil.copy(GLB, os.path.join(CDIR, "_backups", "blademaster.%s-retime_air.glb" % stamp))
    shutil.copy(FXK, os.path.join(CDIR, "_backups", "blademaster.fxkit.%s-retime_air.json" % stamp))

    def append(arr, typ, minmax=False):
        arr = np.ascontiguousarray(arr, dtype=np.float32)
        while len(b) % 4:
            b.append(0)
        j["bufferViews"].append({"buffer": 0, "byteOffset": len(b), "byteLength": arr.nbytes})
        b.extend(arr.tobytes())
        a = {"bufferView": len(j["bufferViews"]) - 1, "componentType": 5126, "count": int(arr.shape[0]), "type": typ}
        if minmax:
            a["min"], a["max"] = [float(arr.min())], [float(arr.max())]
        j["accessors"].append(a)
        return len(j["accessors"]) - 1

    # the first pose of every clip (read BEFORE anything changes)
    first = {}
    for c in CHAIN:
        an = anims[c]
        first[c] = {(ch["target"]["node"], ch["target"]["path"]):
                    r.acc_array(j, b, an["samplers"][ch["sampler"]]["output"])[0].astype(float).copy()
                    for ch in an["channels"]}
    # Hip ground spot: V3 (retarget.js glbPrepRM) pins a travelling clip's hips (>= RM_MIN on the ground) to its FIRST
    # frame and moves the fighter instead, so the string only joins on the ground if every clip starts with its hips on
    # ONE spot (the four starts' centroid: each clip moves <= ~0.17 m). A clip that does not travel (_1) also ends there.
    hipk = next((k for k in first[CHAIN[0]] if names[k[0]] == "Hips" and k[1] == "translation"), None)
    C = np.mean([first[c][hipk][:2] for c in CHAIN], axis=0)
    shift = {c: C - first[c][hipk][:2] for c in CHAIN}
    report = {}
    for ci, c in enumerate(CHAIN):
        an = anims[c]
        nxt = CHAIN[ci + 1] if ci + 1 < len(CHAIN) else None
        info = pk.get(c) or {}
        bt = info.get("b") or {}
        for ch in an["channels"]:
            s = an["samplers"][ch["sampler"]]
            node, path = ch["target"]["node"], ch["target"]["path"]
            ts = r.acc_array(j, b, s["input"])[:, 0].astype(float)
            vs = r.acc_array(j, b, s["output"]).astype(float).copy()
            tn = names[node] + (".quaternion" if path == "rotation" else ".position" if path == "translation" else "." + path)
            el = list(bt.get(tn) or [])
            nt = [round(warp(c, t) * FPS) / FPS for t in ts]
            keep = []                      # two keys on one frame: keep the later one (closer to what follows)
            for k in range(len(nt)):
                if keep and abs(nt[k] - nt[keep[-1]]) < 1e-6:
                    if keep[-1] == 0:
                        continue           # the first key stays the first key
                    keep[-1] = k
                else:
                    keep.append(k)
            nt = np.array([nt[k] for k in keep])
            vs = vs[keep]
            if len(el) == len(ts):
                el = [el[k] for k in keep]
            hips = path == "translation" and names[node] == "Hips"
            if hips:
                travels = np.hypot(*(vs[-1][:2] - vs[0][:2])) >= RM_MIN
                vs[:, :2] += shift[c]
            if nxt and (node, path) in first[nxt] and len(nt) >= 2:
                v = first[nxt][(node, path)].copy()
                if hips:                                       # root is Z-up: x / y = ground, z = hip height
                    v[:2] = vs[-1][:2] if travels else C       # a travelling clip keeps its own end (= the fighter's travel)
                if path == "rotation" and np.dot(v, vs[-2]) < 0:
                    v = -v
                vs[-1] = v
                if len(el) == len(nt):
                    el[-1] = JOIN_EASE
            s["input"] = append(nt.reshape(-1, 1), "SCALAR", minmax=True)
            s["output"] = append(vs, {1: "SCALAR", 3: "VEC3", 4: "VEC4"}[vs.shape[1]])
            if tn in bt:
                bt[tn] = el
        new_len = WARPS[c][1][-1]
        report[c] = new_len
        seg = (ex.get("pb_rig3d") or {}).get("segs", {}).get(c)
        if seg:
            for blk in seg["list"]:
                blk["a"] = int(round(warp(c, blk["a"] / FPS) * FPS))
                blk["b"] = int(round(warp(c, blk["b"] / FPS) * FPS))
            seg["n"] = int(round(new_len * FPS))
    r.save_glb(GLB, j, bytes(b))

    fx = json.load(open(FXK, encoding="utf-8"))
    for c, ln in report.items():
        fx["timing"][c] = {"frame_ms": 16.667, "frames": int(round(ln * FPS))}
    with open(FXK, "w", encoding="utf-8") as f:
        json.dump(fx, f, indent=1, ensure_ascii=False)
        f.write("\n")
    for c, ln in report.items():
        print("%-22s %.3f s -> %.3f s (%d frames)" % (c, OLD_LEN[c], ln, round(ln * FPS)))
    return 0


if __name__ == "__main__":
    sys.exit(main())

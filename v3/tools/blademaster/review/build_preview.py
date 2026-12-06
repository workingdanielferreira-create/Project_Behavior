"""Full-mesh preview of the Blademaster's whole string as ONE clip (the action clips played back to back, each placed
where the last one ended, key poses tweened as in V3) + its weapon swaps -> out/preview.js for view.html."""
import base64, json, math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, os.path.dirname(os.path.dirname(HERE)))
import gen_blademaster as gb, keyreduce as kr, retarget2d as r
res = gb.build()
rig, (bj, bb) = res["rig"], res["body"]
acts = sys.argv[1].split(",") if len(sys.argv) > 1 else list(dict.fromkeys(x[5] for x in gb.STRINGS["normal"]["segments"]))   # default: the normal string
times, poses, swaps, hits, bounds = [], [], [], [], []
t0 = 0.0
for a in acts:
    tt, pp = kr.resample(rig, *res["clips"][a])
    if poses:                                         # place this clip where the last one ended
        P1 = gb.world_of(rig, poses[-1])[1]
        P0 = gb.world_of(rig, pp[0])[1]
        h1, h0 = P1[rig.i("Hips")], P0[rig.i("Hips")]
        pp = [gb.move_pose(rig, p, gb.heading(rig, P1) - gb.heading(rig, P0), (h0[0], h0[2]), (h1[0] - h0[0], h1[2] - h0[2])) for p in pp]
        tt, pp = tt[1:], pp[1:]                        # its first pose IS the last one's end
        base = t0
    else:
        base = 0.0
    off = t0 if times else 0.0
    shift = (tt[0] - 1.0 / 60) if times else 0.0
    for x, p in zip(tt, pp):
        times.append(off + x - shift if times else x)
        poses.append(p)
    start = times[0] if not bounds else bounds[-1][2]
    for s in res["swaps"][a]:
        swaps.append([round(start + s[0], 3), s[1]])
    for h in res["hits"][a]:
        hits.append(round(start + h, 3))
    bounds.append([a, start, times[-1]])
    t0 = times[-1]
os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
j, b = r.pack(bj, bb, meshes=True, keep_anims=False, new_clips={"string": (times, poses)}, rig=rig)
glb = os.path.join(HERE, "out", "prev.glb")
r.save_glb(glb, j, bytes(b))
open(os.path.join(HERE, "out", "preview.js"), "w").write("window.GLB=%s;window.LEN=%f;window.WSET=%s;window.SWAPS=%s;window.HITS=%s;window.BOUNDS=%s;" % (
    json.dumps(base64.b64encode(open(glb, "rb").read()).decode()), times[-1], json.dumps(gb.WSET), json.dumps(swaps),
    json.dumps(hits), json.dumps(bounds)))
print(json.dumps({"len": round(times[-1], 2), "swaps": swaps, "hits": hits, "bounds": bounds}))

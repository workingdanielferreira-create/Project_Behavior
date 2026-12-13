"""Basic weapon set for V3 (Daniel 2026-12-13): free CC0 weapon models -> characters/weapons3d/<id>.glb.

    python v3/tools/weapons_import.py <kaykit_gltf_dir> <polyhaven_dir> [out_dir]

    <kaykit_gltf_dir>  = KayKit Character Pack: Adventurers 1.0, addons/kaykit_character_pack_adventures/Assets/gltf
                         (https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0, CC0)
    <polyhaven_dir>    = one folder per Poly Haven asset (<id>/<id>.gltf + .bin + textures/<id>_diff_1k.jpg), the 1k glTF
                         downloads from https://polyhaven.com/models (CC0)
    out_dir            = default characters/weapons3d

No Blender needed (numpy + Pillow + fast_simplification). Every weapon is written as ONE small .glb (one mesh, its
base-colour texture embedded, no normal / roughness maps: V3 draws them toon + ink) in the V3 weapon frame
(v3/js/weapons3d.js shape "mesh"): origin = the middle of the grip (where the fist closes), +Y = grip -> tip, +X = the
edge / head / barrel / shield-face side, flat faces along +-Z. Sources, licences and what was changed are in
characters/weapons3d/CREDITS.md; the per-model defaults (name, grip, roll, size range) are in weapons3d.js PBW_MODELS.
"""
import io
import json
import math
import os
import struct
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

# id: (pack, source name, turn about Y (deg, so +X = edge side), grip shift (source units, added to y before the turn),
#      scale (source units -> metres), triangle target (0 = keep), texture px, notes)
# Turns: KayKit axes have their heads on -X (180); crossbow / shield face +Z (90 = barrel / face to +X, like the pistol);
# the Poly Haven katana's tip curves to +X (its spine), so 180 puts the edge on +X.
WEAPONS = {
    "kk_sword":      ("kaykit", "sword_1handed",    0,   0.0,   0.66, 0, 256),
    "kk_greatsword": ("kaykit", "sword_2handed",    0,   0.0,   0.68, 0, 256),
    "kk_axe":        ("kaykit", "axe_1handed",      180, 0.0,   0.75, 0, 256),
    "kk_great_axe":  ("kaykit", "axe_2handed",      180, 0.0,   0.82, 0, 256),
    "kk_dagger":     ("kaykit", "dagger",           0,   0.0,   0.44, 0, 256),
    "kk_staff":      ("kaykit", "staff",            0,   0.0,   0.80, 0, 256),
    "kk_wand":       ("kaykit", "wand",             0,   0.0,   0.55, 0, 256),
    "kk_crossbow":   ("kaykit", "crossbow_1handed", 90,  0.0,   0.70, 0, 256),
    "kk_shield":     ("kaykit", "shield_round",     90,  0.0,   0.70, 0, 256),
    "kk_shield_spiked": ("kaykit", "shield_spikes", 90,  0.0,   0.70, 0, 256),
    "ph_katana":     ("polyhaven", "antique_katana_01",    180, 0.18, 1.00, 0,    512),
    "ph_mace":       ("polyhaven", "ornate_medieval_mace", 0,   0.01, 1.25, 5000, 512),
    "ph_war_hammer": ("polyhaven", "ornate_war_hammer",    0,   0.0,  1.30, 0,    512),
}
# shields / crossbows sit a little out from the fist (the handle is behind the face): metres along +X after scaling
FACE_OUT = {"kk_shield": 0.05, "kk_shield_spiked": 0.05}


def read_gltf(path):
    d = json.load(open(path))
    base = os.path.dirname(path)
    bins = [open(os.path.join(base, b["uri"]), "rb").read() for b in d["buffers"]]

    def acc(i):
        a = d["accessors"][i]
        bv = d["bufferViews"][a["bufferView"]]
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a["componentType"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", 0)
        item = np.dtype(dt).itemsize * n
        if stride and stride != item:
            raw = np.frombuffer(bins[bv["buffer"]], dtype=np.uint8, count=stride * a["count"], offset=off)
            return np.frombuffer(raw.reshape(-1, stride)[:, :item].tobytes(), dtype=dt).reshape(-1, n) if n > 1 else None
        arr = np.frombuffer(bins[bv["buffer"]], dtype=dt, count=a["count"] * n, offset=off)
        return arr.reshape(-1, n) if n > 1 else arr

    P, N, T, I = [], [], [], []
    img = None
    for node in d["nodes"]:
        if "mesh" not in node:
            continue
        M = node_matrix(node)
        for prim in d["meshes"][node["mesh"]]["primitives"]:
            at = prim["attributes"]
            p = acc(at["POSITION"]).astype(np.float64)
            p = (np.c_[p, np.ones(len(p))] @ M.T)[:, :3]
            n = acc(at["NORMAL"]).astype(np.float64) @ np.linalg.inv(M[:3, :3])
            t = acc(at["TEXCOORD_0"]).astype(np.float64)
            ix = acc(prim["indices"]).astype(np.int64) + sum(len(x) for x in P)
            P.append(p); N.append(n); T.append(t); I.append(ix)
            mat = d["materials"][prim["material"]]
            tex = mat.get("pbrMetallicRoughness", {}).get("baseColorTexture")
            if tex is not None and img is None:
                img = os.path.join(base, d["images"][d["textures"][tex["index"]]["source"]]["uri"])
    return np.vstack(P), np.vstack(N), np.vstack(T), np.concatenate(I).reshape(-1, 3), img


def node_matrix(node):
    M = np.eye(4)
    if "matrix" in node:
        return np.array(node["matrix"]).reshape(4, 4).T
    if "scale" in node:
        M = np.diag(list(node["scale"]) + [1.0]) @ M
    if "rotation" in node:
        x, y, z, w = node["rotation"]
        R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        R4 = np.eye(4); R4[:3, :3] = R; M = R4 @ M
    if "translation" in node:
        T4 = np.eye(4); T4[:3, 3] = node["translation"]; M = T4 @ M
    return M


def decimate(P, N, T, F, target):
    """quadric decimation to ~target triangles; UVs / normals follow each kept vertex (fast_simplification replay)"""
    if not target or len(F) <= target:
        return P, N, T, F
    import fast_simplification as fs
    red = 1.0 - target / len(F)
    _, _, coll = fs.simplify(P.astype(np.float32), F.astype(np.int64), target_reduction=red, return_collapses=True)
    P2, F2, mapping = fs.replay_simplification(P.astype(np.float32), F.astype(np.int64), coll)
    first = {}
    for old, new in enumerate(mapping):
        first.setdefault(int(new), old)
    src = np.array([first[j] for j in range(len(P2))])
    keep = (F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])
    return P2.astype(np.float64), N[src], T[src], F2[keep]


def texture_bytes(path, px, jpeg):
    im = Image.open(path)
    im = im.convert("RGB") if jpeg else im.convert("RGBA")
    if im.width > px:
        im = im.resize((px, px * im.height // im.width), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, "JPEG", quality=88) if jpeg else im.save(b, "PNG", optimize=True)
    return b.getvalue(), "image/jpeg" if jpeg else "image/png"


def write_glb(path, name, P, N, T, F, tex, mime):
    P = P.astype(np.float32); N = N.astype(np.float32); T = T.astype(np.float32)
    nl = np.linalg.norm(N, axis=1, keepdims=True); N = (N / np.maximum(nl, 1e-9)).astype(np.float32)
    F = F.astype(np.uint16 if len(P) < 65536 else np.uint32)
    chunks, views, accs = [], [], []

    def add(data, target=None):
        off = sum(len(c) for c in chunks)
        raw = data.tobytes()
        chunks.append(raw + b"\0" * ((4 - len(raw) % 4) % 4))
        v = {"buffer": 0, "byteOffset": off, "byteLength": len(raw)}
        if target:
            v["target"] = target
        views.append(v)
        return len(views) - 1

    vp = add(P, 34962); accs.append({"bufferView": vp, "componentType": 5126, "count": len(P), "type": "VEC3",
                                     "min": P.min(0).tolist(), "max": P.max(0).tolist()})
    vn = add(N, 34962); accs.append({"bufferView": vn, "componentType": 5126, "count": len(N), "type": "VEC3"})
    vt = add(T, 34962); accs.append({"bufferView": vt, "componentType": 5126, "count": len(T), "type": "VEC2"})
    vi = add(F.reshape(-1), 34963); accs.append({"bufferView": vi, "componentType": 5123 if F.dtype == np.uint16 else 5125,
                                                 "count": F.size, "type": "SCALAR"})
    vimg = add(np.frombuffer(tex, dtype=np.uint8))
    g = {"asset": {"version": "2.0", "generator": "Project Behavior v3/tools/weapons_import.py"},
         "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"name": name, "mesh": 0}],
         "meshes": [{"name": name, "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, "indices": 3, "material": 0}]}],
         "materials": [{"name": name, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 1}}],
         "textures": [{"source": 0, "sampler": 0}], "samplers": [{"magFilter": 9729, "minFilter": 9987}],
         "images": [{"bufferView": vimg, "mimeType": mime}],
         "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": sum(len(c) for c in chunks)}]}
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    bin_ = b"".join(chunks)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(bin_), 0x004E4942)); f.write(bin_)


def main():
    argv = sys.argv[1:]
    kk, ph = argv[0], argv[1]
    out = argv[2] if len(argv) > 2 else os.path.join(ROOT, "characters", "weapons3d")
    os.makedirs(out, exist_ok=True)
    for wid, (pack, src, turn, shift, scale, target, px) in WEAPONS.items():
        path = os.path.join(kk, src + ".gltf") if pack == "kaykit" else os.path.join(ph, src, src + ".gltf")
        P, N, T, F, img = read_gltf(path)
        n0 = len(F)
        P, N, T, F = decimate(P, N, T, F, target)
        P[:, 1] += shift
        a = math.radians(turn)
        R = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
        P = (P @ R.T) * scale
        N = N @ R.T
        P[:, 0] += FACE_OUT.get(wid, 0.0)
        tex, mime = texture_bytes(img, px, pack == "polyhaven")
        dst = os.path.join(out, wid + ".glb")
        write_glb(dst, wid, P, N, T, F, tex, mime)
        print("%-17s %5d -> %5d tris, y %.2f .. %.2f m, x %.2f .. %.2f, %d KB" % (
            wid, n0, len(F), P[:, 1].min(), P[:, 1].max(), P[:, 0].min(), P[:, 0].max(), os.path.getsize(dst) // 1024))


if __name__ == "__main__":
    main()

"""Basic weapon set for V3 (Daniel 2026-12-13): free CC0 weapon models -> characters/weapons3d/<id>.glb.

    python v3/tools/weapons_import.py <src_root> [out_dir]

    <src_root>/kaykit     KayKit Character Pack: Adventurers 1.0, addons/kaykit_character_pack_adventures/Assets/gltf
                          (https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0, CC0)
    <src_root>/polyhaven  one folder per Poly Haven asset (<id>/<id>.gltf + .bin + textures/<id>_diff_1k.jpg), the 1k glTF
                          downloads from https://polyhaven.com/models (CC0)
    <src_root>/oga        OpenGameArt downloads (CC0), unzipped:
                            med/  "Medieval Weapons Pack - Sept 2018.zip" by Quaternius (opengameart.org/content/lowpoly-medieval-weapons)
                            gun/  "ultimate_gun_pack_by_quaternius.zip" by Quaternius (opengameart.org/content/low-poly-guns-pack)
                            dsw/  "doublesword.zip" (opengameart.org/content/double-sword)
    out_dir               default characters/weapons3d

numpy + Pillow + fast_simplification; OBJ / FBX sources also need the `bpy` package (pip install bpy) to read them.
Every weapon is written as ONE small .glb (one mesh, one embedded base-colour texture: the model's own, or a small
palette built from its flat material colours; no normal / roughness maps: V3 draws them toon + ink) in the V3 weapon
frame (v3/js/weapons3d.js shape "mesh"): origin = the middle of the grip (where the fist closes), +Y = grip -> tip (guns:
the grip, barrel toward +X), +X = the edge / head / barrel / shield-face side, flat faces along +-Z. Two are made here:
`gen_lance` (built from scratch) and `oga_double_blade` (two copies of the OpenGameArt double sword joined hilt to hilt).
Sources, licences and changes: characters/weapons3d/CREDITS.md. Per-model settings (parts, defaults): weapons3d.js PBW_MODELS.
"""
import io
import json
import math
import os
import struct
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
QMED = "oga/med/Medieval Weapons Pack - Sept 2018/OBJ/"
QGUN = "oga/gun/Ultimate Gun Pack - July 2019/OBJ/"

# id: src (path under <src_root>), axes (weapon x, y, z as signed source axes), grip (source point -> origin), scale
# (source units -> metres), tris (decimate target, 0 = keep), px (texture), out (metres added after), colors (material
# name -> hex, for sources without usable colours). Turns: KayKit axes have their heads on -X; crossbow / shield face +Z
# (-> +X, like the pistol); the Poly Haven katana's tip curves to +X (its spine), so it is turned to put the edge on +X;
# the Quaternius bow's arc is on -X (-> +X); the double sword lies along -Z.
T180 = "-x,y,-z"
T90 = "z,y,-x"
WEAPONS = {
    "kk_sword":         dict(src="kaykit/sword_1handed.gltf", scale=0.66),
    "kk_greatsword":    dict(src="kaykit/sword_2handed.gltf", scale=0.68),
    "kk_axe":           dict(src="kaykit/axe_1handed.gltf", axes=T180, scale=0.75),
    "kk_great_axe":     dict(src="kaykit/axe_2handed.gltf", axes=T180, scale=0.82),
    "kk_dagger":        dict(src="kaykit/dagger.gltf", scale=0.44),
    "kk_staff":         dict(src="kaykit/staff.gltf", scale=0.80),
    "kk_wand":          dict(src="kaykit/wand.gltf", scale=0.55),
    "kk_crossbow":      dict(src="kaykit/crossbow_1handed.gltf", axes=T90, scale=0.70),
    "kk_shield":        dict(src="kaykit/shield_round.gltf", axes=T90, scale=0.70, out=(0.05, 0, 0)),
    "kk_shield_spiked": dict(src="kaykit/shield_spikes.gltf", axes=T90, scale=0.70, out=(0.05, 0, 0)),
    "ph_katana":        dict(src="polyhaven/antique_katana_01/antique_katana_01.gltf", axes=T180, grip=(0, -0.18, 0), scale=1.0, px=512),
    "ph_mace":          dict(src="polyhaven/ornate_medieval_mace/ornate_medieval_mace.gltf", grip=(0, -0.01, 0), scale=1.25, tris=5000, px=512),
    "ph_war_hammer":    dict(src="polyhaven/ornate_war_hammer/ornate_war_hammer.gltf", scale=1.30, px=512),
    # Quaternius (OpenGameArt, CC0), flat colours
    "q_scythe":         dict(src=QMED + "Scythe.obj", grip=(0, 0.2, 0), scale=0.30),
    "q_spear":          dict(src=QMED + "Spear.obj", grip=(0, 1.0, 0), scale=0.23),
    "q_bow":            dict(src=QMED + "Bow_Wooden.obj", axes=T180, grip=(-0.3, 0, 0), scale=0.22),
    "q_double_hammer":  dict(src=QMED + "Hammer_Double.obj", grip=(0, -0.6, 0), scale=0.23),
    "q_claymore":       dict(src=QMED + "Claymore.obj", grip=(0, 0.2, 0), scale=0.22),
    "q_double_axe":     dict(src=QMED + "Axe_Double.obj", grip=(0, -1.6, 0), scale=0.22),
    "q_sniper":         dict(src=QGUN + "SniperRifle_1.obj", grip=(0.0, -0.25, 0), scale=0.17),
    "q_shotgun":        dict(src=QGUN + "Shotgun_1.obj", grip=(-0.05, -0.15, 0), scale=0.19),
    "q_rifle":          dict(src=QGUN + "AssaultRifle_1.obj", grip=(0.0, -0.1, 0), scale=0.29),
    "q_smg":            dict(src=QGUN + "SubmachineGun_1.obj", grip=(0.05, -0.15, 0), scale=0.22),
    "q_revolver":       dict(src=QGUN + "Revolver_1.obj", grip=(-0.08, -0.12, 0), scale=0.15),
    # OpenGameArt "Double Sword" (CC0): a plain double-edged sword, no colours in the file
    "oga_double_sword": dict(src="oga/dsw/DoubleSword.fbx", axes="x,-z,y", grip=(0, 0, -0.1), scale=0.30,
                             colors={"Blade": "#c9d2dc", "Guard": "#b08a3c", "Hilt": "#4a3020"}),
}
# made here: a lance (from scratch) and a double-bladed sword (two double swords hilt to hilt)
GENERATED = ["gen_lance", "oga_double_blade"]


def stage(path):
    """OBJ / FBX -> a temporary .glb through bpy (run in a child Python so bpy's state never leaks)"""
    out = tempfile.mktemp(suffix=".glb")
    code = ("import bpy,sys\nsrc,dst=sys.argv[1],sys.argv[2]\nbpy.ops.wm.read_factory_settings(use_empty=True)\n"
            "(bpy.ops.import_scene.fbx if src.lower().endswith('.fbx') else bpy.ops.wm.obj_import)(filepath=src)\n"
            "for o in bpy.data.objects: o.select_set(o.type=='MESH')\n"
            "bpy.ops.export_scene.gltf(filepath=dst,export_format='GLB',use_selection=True,export_apply=True)\n")
    subprocess.run([sys.executable, "-c", code, path, out], check=True, capture_output=True)
    return out


def read_model(path):
    """-> P, N, T (n x 3, n x 3, n x 2), F (m x 3), mats: per vertex material index, materials [(name, rgb or None)],
    image path / PIL image of the shared base-colour texture (or None)"""
    if path.lower().endswith((".obj", ".fbx")):
        path = stage(path)
    if path.lower().endswith(".glb"):
        b = open(path, "rb").read()
        n = struct.unpack("<I", b[12:16])[0]
        d = json.loads(b[20:20 + n])
        bins = [b[20 + n + 8:]]
        base = None
    else:
        d = json.load(open(path))
        base = os.path.dirname(path)
        bins = [open(os.path.join(base, x["uri"]), "rb").read() for x in d["buffers"]]

    def acc(i):
        a = d["accessors"][i]
        bv = d["bufferViews"][a["bufferView"]]
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a["componentType"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        arr = np.frombuffer(bins[bv.get("buffer", 0)], dtype=dt, count=a["count"] * n, offset=off)
        return arr.reshape(-1, n) if n > 1 else arr

    P, N, T, I, MI = [], [], [], [], []
    mats, img = [], None
    for node in d["nodes"]:
        if "mesh" not in node:
            continue
        M = node_matrix(node)
        for prim in d["meshes"][node["mesh"]]["primitives"]:
            at = prim["attributes"]
            p = acc(at["POSITION"]).astype(np.float64)
            p = (np.c_[p, np.ones(len(p))] @ M.T)[:, :3]
            n_ = acc(at["NORMAL"]).astype(np.float64) @ np.linalg.inv(M[:3, :3]) if "NORMAL" in at else np.zeros_like(p)
            t = acc(at["TEXCOORD_0"]).astype(np.float64) if "TEXCOORD_0" in at else np.zeros((len(p), 2))
            ix = acc(prim["indices"]).astype(np.int64) + sum(len(x) for x in P)
            mat = d["materials"][prim["material"]] if "material" in prim else {}
            pbr = mat.get("pbrMetallicRoughness", {})
            tex = pbr.get("baseColorTexture")
            if tex is not None and img is None:
                im = d["images"][d["textures"][tex["index"]]["source"]]
                if "uri" in im:
                    img = os.path.join(base, im["uri"])
                else:
                    bv = d["bufferViews"][im["bufferView"]]
                    img = Image.open(io.BytesIO(bins[0][bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]))
            rgb = None if tex is not None else tuple(pbr.get("baseColorFactor", [0.8, 0.8, 0.8, 1])[:3])
            mats.append((mat.get("name", ""), rgb))
            P.append(p); N.append(n_); T.append(t); I.append(ix); MI.append(np.full(len(p), len(mats) - 1))
    return np.vstack(P), np.vstack(N), np.vstack(T), np.concatenate(I).reshape(-1, 3), np.concatenate(MI), mats, img


def srgb(c):
    """glTF baseColorFactor (linear) -> 0..255 sRGB"""
    return tuple(int(round(255 * (12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055))) for v in c)


def palette(T, MI, mats, colors):
    """flat material colours -> a small texture with one 8 px cell per material, every vertex's UV in its cell"""
    n = len(mats)
    side = 8 * max(1, math.ceil(math.sqrt(n)))
    im = Image.new("RGB", (side, side), (200, 200, 200))
    cols = side // 8
    T = T.copy()
    for k, (name, rgb) in enumerate(mats):
        hexc = next((v for key, v in (colors or {}).items() if key.lower() in name.lower()), None)
        c = tuple(int(hexc[i:i + 2], 16) for i in (1, 3, 5)) if hexc else srgb(rgb or (0.8, 0.8, 0.8))
        cx, cy = (k % cols) * 8, (k // cols) * 8
        im.paste(c, (cx, cy, cx + 8, cy + 8))
        T[MI == k] = [(cx + 4) / side, (cy + 4) / side]
    return T, im


def axes_matrix(spec):
    """'x,y,z' style (weapon axis <- signed source axis) -> 3 x 3"""
    R = np.zeros((3, 3))
    for row, tok in enumerate(spec.split(",")):
        tok = tok.strip()
        R[row, "xyz".index(tok[-1])] = -1.0 if tok.startswith("-") else 1.0
    return R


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


def decimate(P, N, T, F, MI, target):
    """quadric decimation to ~target triangles; UVs / normals follow each kept vertex (fast_simplification replay)"""
    if not target or len(F) <= target:
        return P, N, T, F, MI
    import fast_simplification as fs
    red = 1.0 - target / len(F)
    _, _, coll = fs.simplify(P.astype(np.float32), F.astype(np.int64), target_reduction=red, return_collapses=True)
    P2, F2, mapping = fs.replay_simplification(P.astype(np.float32), F.astype(np.int64), coll)
    first = {}
    for old, new in enumerate(mapping):
        first.setdefault(int(new), old)
    src = np.array([first[j] for j in range(len(P2))])
    keep = (F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])
    return P2.astype(np.float64), N[src], T[src], F2[keep], MI[src]


def texture_bytes(path, px, jpeg):
    im = path if isinstance(path, Image.Image) else Image.open(path)
    im = im.convert("RGB") if jpeg else im.convert("RGBA")
    if im.width > px:
        im = im.resize((px, px * im.height // im.width), Image.LANCZOS)
    elif im.width <= 64:   # a palette: keep its cells sharp
        im = im.resize((64, 64), Image.NEAREST)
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


def build(src_root, wid, e):
    P, N, T, F, MI, mats, img = read_model(os.path.join(src_root, e["src"]))
    P, N, T, F, MI = decimate(P, N, T, F, MI, e.get("tris", 0))
    if img is None or e.get("colors"):
        T, img = palette(T, MI, mats, e.get("colors"))
    R = axes_matrix(e.get("axes", "x,y,z"))
    P = ((P - np.array(e.get("grip", (0, 0, 0)))) @ R.T) * e["scale"] + np.array(e.get("out", (0, 0, 0)))
    N = N @ R.T
    return P, N, T, F, img


def gen_lance():
    """a jousting lance from scratch: grip, a funnel vamplate over the fist, a long fluted cone (flat colours)"""
    parts, cols = [], {"grip": (74, 48, 32), "plate": (190, 160, 90), "shaft": (226, 226, 232), "band": (160, 40, 48), "tip": (210, 214, 222)}
    def lathe(prof, key, seg=14):
        """prof = [(y, r), ...] -> a closed surface of revolution about +Y"""
        P, F = [], []
        for y, r in prof:
            for k in range(seg):
                a = 2 * math.pi * k / seg
                P.append((r * math.cos(a), y, r * math.sin(a)))
        for i in range(len(prof) - 1):
            for k in range(seg):
                a, b = i * seg + k, i * seg + (k + 1) % seg
                F += [(a, a + seg, b), (b, a + seg, b + seg)]
        parts.append((np.array(P, float), np.array(F, int), key))
    lathe([(-0.22, 0.0), (-0.22, 0.03), (-0.20, 0.034), (0.10, 0.03), (0.12, 0.0)], "grip")
    lathe([(0.08, 0.035), (0.14, 0.05), (0.30, 0.17), (0.31, 0.17), (0.32, 0.05)], "plate")
    lathe([(0.30, 0.055), (0.45, 0.06), (0.47, 0.065), (0.49, 0.06)], "band")
    lathe([(0.49, 0.06), (1.6, 0.035), (2.4, 0.015), (2.42, 0.0)], "shaft")
    names = list(cols)
    P, F, MI, off = [], [], [], 0
    for p, f, key in parts:
        P.append(p); F.append(f + off); MI.append(np.full(len(p), names.index(key))); off += len(p)
    P, F, MI = np.vstack(P), np.vstack(F), np.concatenate(MI)
    N = P.copy(); N[:, 1] = 0; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    T, img = palette(np.zeros((len(P), 2)), MI, [(k, None) for k in names], {k: "#%02x%02x%02x" % cols[k] for k in names})
    return P, N, T, F, img


def gen_double_blade(src_root):
    """two copies of the double sword joined at the pommels: blades out both ends, a long shared hilt"""
    P, N, T, F, img = build(src_root, "oga_double_sword", WEAPONS["oga_double_sword"])
    g = P[(P[:, 0] > 0.05)][:, 1].min()                 # the guard's lowest point (its cross-bar is the only part that wide)
    lo = P[:, 1] < g
    P[lo, 1] = g + (P[lo, 1] - g) * 1.8                 # a longer hilt: each half holds one hand
    h = -P[:, 1].min()                                  # hilt below the grip point
    P1 = P.copy(); P1[:, 1] += h
    P2 = P.copy() * np.array([-1, -1, 1]); P2[:, 1] -= h
    N2 = N * np.array([-1, -1, 1])
    F2 = F + len(P)                                     # a 180 turn about Z keeps the winding
    return np.vstack([P1, P2]), np.vstack([N, N2]), np.vstack([T, T]), np.vstack([F, F2]), img


def main():
    argv = sys.argv[1:]
    src_root = argv[0]
    out = argv[1] if len(argv) > 1 else os.path.join(ROOT, "characters", "weapons3d")
    only = set(argv[2].split(",")) if len(argv) > 2 else None
    os.makedirs(out, exist_ok=True)
    for wid in list(WEAPONS) + GENERATED:
        if only and wid not in only:
            continue
        e = WEAPONS.get(wid, {})
        if wid == "gen_lance":
            P, N, T, F, img = gen_lance()
        elif wid == "oga_double_blade":
            P, N, T, F, img = gen_double_blade(src_root)
        else:
            P, N, T, F, img = build(src_root, wid, e)
        jpeg = "polyhaven" in e.get("src", "")
        tex, mime = texture_bytes(img, e.get("px", 256), jpeg)
        dst = os.path.join(out, wid + ".glb")
        write_glb(dst, wid, P, N, T, F, tex, mime)
        print("%-17s %5d tris, x %.2f .. %.2f, y %.2f .. %.2f m, %d KB" % (
            wid, len(F), P[:, 0].min(), P[:, 0].max(), P[:, 1].min(), P[:, 1].max(), os.path.getsize(dst) // 1024))


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Fitted wardrobe importer (V3, Daniel 2026-12-24): real, textured clothes / hair / shoes / hats for every body.

Reads the web assets of github.com/ffunch/vrm-avatar-maker (web/assets: a selection of CC0 MakeHuman community items,
each one bound point by point to the MakeHuman base body) and writes
  characters/bases/wardrobe/_body/Female.glb, Male.glb   the two bodies the items are cut on (skeleton + skin, no texture)
  characters/bases/wardrobe/<slot>/<Item>.glb            one item, laid on its body, RIG_SPEC bone names, its own weights
  characters/bases/wardrobe/wardrobe.json                the list Character Studio shows (name, slot, layer, cloth, author)
  characters/bases/wardrobe/thumbs/<Item>.webp           pictures for the wardrobe grid
v3/js/garment3d.js then fits any item onto any body when it is put on: nothing here is made for one character.
Outfits modelled as one mesh (shirt + jeans) are cut into their loose pieces, so each piece can be worn by itself.

  python3 v3/tools/wardrobe_import.py <vrm-avatar-maker folder> characters     (needs numpy + pillow)
"""
import gzip, io, json, os, re, struct, sys
import numpy as np
from PIL import Image

TEX = 1024
# id: (slot, name, body, {options}); layer = what lies over what (1 skin tight .. 9 coat)
#   split 'top' / 'bottom' = only the loose pieces above / below the waist of a one-mesh outfit
#   cloth = how far the free cloth may swing (0 = follows the body only), 1 = a full skirt
T = {
  # tops
  "joepal_crude_t-shirt_female": [("torso", "Fitted T-Shirt", "F", {})],
  "toigo_basic_tucked_t-shirt": [("torso", "Tucked T-Shirt", "M", {})],
  "namuhekam_male_polo_shirt": [("torso", "Polo Shirt", "M", {})],
  "toigo_fisherman_sweater": [("torso", "Knit Sweater", "M", {})],
  "toigo_turtleneck_halter_top": [("torso", "Halter Top", "F", {})],
  "toigo_keyhole_tank_top": [("torso", "Tank Top", "F", {})],
  "toigo_bodice-style_top": [("torso", "Bodice", "F", {})],
  "toigo_camisole_top": [("torso", "Camisole", "F", {"cloth": .3})],
  "rehmanpolanski_viking_tunic": [("torso", "Tunic", "M", {"cloth": .5})],
  # one-mesh outfits, cut into their pieces
  "male_casualsuit04": [("torso", "Blue T-Shirt", "M", {"split": "top"}), ("legs", "Straight Jeans", "M", {"split": "bottom"})],
  "male_casualsuit06": [("torso", "White T-Shirt", "M", {"split": "top"}), ],
  "male_casualsuit01": [("torso", "Denim Shirt and Jeans", "M", {})],
  "male_casualsuit03": [("torso", "Striped Shirt", "M", {"split": "top"}), ],
  "male_casualsuit05": [("outer", "Field Jacket and Shirt", "M", {"split": "top"}), ],
  "male_elegantsuit01": [("outer", "Suit Jacket and Shirt", "M", {"split": "top"}), ("legs", "Suit Trousers", "M", {"split": "bottom"})],
  "female_casualsuit01": [("torso", "Slim T-Shirt", "F", {"split": "top"}), ("legs", "Skinny Jeans", "F", {"split": "bottom"})],
  "female_casualsuit02": [("torso", "Soft T-Shirt", "F", {"split": "top"}), ("legs", "Jean Shorts", "F", {"split": "bottom"})],
  "female_sportsuit01": [("torso", "Sport Crop Top", "F", {"split": "top"}), ("legs", "Sport Trousers", "F", {"split": "bottom"})],
  "male_casualsuit02": [("torso", "Long Sleeve Shirt", "M", {"split": "top"}), ],
  "male_worksuit01": [("torso", "Dungarees", "M", {})],
  "female_elegantsuit01": [("torso", "Striped Blouse", "F", {"split": "top"}), ("skirt", "Pencil Skirt", "F", {"split": "bottom", "cloth": .25})],
  # whole suits, robes, dresses (torso slot)
  "thegreatengineer_galactic_warrior_uniform": [("torso", "Galactic Uniform", "M", {})],
  "matcreator_mc-skinsuit_2022": [("torso", "Black Bodysuit", "M", {"layer": 1})],
  "ours_space_suit": [("torso", "Space Suit", "M", {"layer": 1})],
  "ours_neon_suit": [("torso", "Neon Bodysuit", "M", {"layer": 1})],
  "culturalibre_heroine_suit_2": [("torso", "Striped Combat Suit", "F", {"layer": 1})],
  "donitz_monk_robe": [("outer", "Monk Robe", "M", {"cloth": .8})],
  "ours_wizard_robe": [("outer", "Wizard Robe", "M", {"cloth": .8})],
  "ours_sorcerer_robe": [("outer", "Sorcerer Robe", "M", {"cloth": .8})],
  "mindfront_kimono": [("outer", "Kimono", "F", {"cloth": .8})],
  "toigo_halter_dress_knee_length": [("torso", "Halter Dress", "F", {"cloth": 1})],
  "toigo_halter_dress_midi": [("torso", "Halter Midi Dress", "F", {"cloth": .8})],
  "toigo_halter_dress_with_fluted_skirt": [("torso", "Fluted Evening Dress", "F", {"cloth": .9})],
  "toigo_cut_out_dress": [("torso", "Cut Out Dress", "F", {"cloth": .3})],
  "toigo_shift_dress": [("torso", "Shift Dress", "F", {"cloth": .6})],
  "toigo_camisole_dress_with_full_skirt": [("torso", "Full Skirt Dress", "F", {"cloth": 1})],
  "toigo_strapless_ruffle_top_dress": [("torso", "Strapless Dress", "F", {"cloth": 1})],
  "toigo_bodice_dress_with_lace_ruffle_skirt": [("torso", "Lace Bodice Dress", "F", {"cloth": 1})],
  "toigo_keyhole_neck_dress": [("torso", "Keyhole Dress", "F", {"cloth": .7})],
  "toigo_dress_with_tiered_skirt": [("torso", "Tiered Dress", "F", {"cloth": .9})],
  # bottoms
  "toigo_wool_pants": [("legs", "Wool Trousers", "M", {})],
  "cortu_cargo_pants": [("legs", "Cargo Trousers", "M", {})],
  "toigo_harem_pants": [("legs", "Harem Trousers", "F", {"cloth": .25})],
  "cortu_jeans_shorts": [("legs", "Denim Shorts", "F", {})],
  "rehmanpolanski_viking_pants": [("legs", "Leather Trousers", "M", {})],
  "toigo_long_full_skirt": [("skirt", "Long Full Skirt", "F", {"cloth": 1})],
  "toigo_skirt_with_lace_ruffle": [("skirt", "Lace Ruffle Skirt", "F", {"cloth": 1})],
  "toigo_tiered_mini_skirt": [("skirt", "Tiered Mini Skirt", "F", {"cloth": .8})],
  "toigo_tiered_skirt": [("skirt", "Tiered Skirt", "F", {"cloth": .9})],
  # shoes
  "shoes02": [("feet", "Trail Sneakers", "M", {})], "shoes01": [("feet", "Leather Shoes", "M", {})],
  "shoes03": [("feet", "Black Ankle Boots", "M", {})], "shoes04": [("feet", "Black Dress Shoes", "M", {})],
  "shoes05": [("feet", "White Trainers", "M", {})], "shoes06": [("feet", "Blue Trainers", "M", {})],

  "toigo_mj_cloth_shoes": [("feet", "Mary Jane Shoes", "F", {})],
  "culturalibre_hero_boots_1": [("feet", "Red Knee Boots", "M", {})], "culturalibre_hero_boots_2": [("feet", "Blue Knee Boots", "M", {})],
  "culturalibre_heroine_boots_1": [("feet", "Black Thigh Boots", "F", {})], "culturalibre_heroine_boots_2": [("feet", "Green Cuffed Boots", "F", {})],
  "culturalibre_heroine_boots_4": [("feet", "Combat Boots", "F", {"color": [.17, .14, .12]})], "rehmanpolanski_viking_boots": [("feet", "Fur Boots", "M", {})],
  # hair
  "short02": [("hair", "Short Side Part", "M", {})], "short01": [("hair", "Short Swept", "M", {})], "short03": [("hair", "Short Rounded", "M", {})],
  "short04": [("hair", "Short Cropped", "M", {})], "culturalibre_hair_05": [("hair", "Short Layered", "M", {})],
  "cortu_short_messy_hair": [("hair", "Short Messy", "M", {})], 

  "bob02": [("hair", "Bob", "F", {"swing": .35})], "bob01": [("hair", "Long Bob", "F", {"swing": .5})],
  "toigo_blunt_bob": [("hair", "Blunt Bob", "F", {"swing": .5})], "toigo_blunt_bob_with_bangs": [("hair", "Blunt Bob with Bangs", "F", {"swing": .5})],
  "toigo_curled_under_bob": [("hair", "Curled Bob", "F", {"swing": .5})], "toigo_curled_under_bob_with_bangs": [("hair", "Curled Bob with Bangs", "F", {"swing": .5})],
  "toigo_inverted_bob": [("hair", "Inverted Bob", "F", {"swing": .5})], "toigo_inverted_bob_with_bangs": [("hair", "Inverted Bob with Bangs", "F", {"swing": .5})],
  "cortu_straight_bangs": [("hair", "Straight with Bangs", "F", {"swing": .7})], "faydaen_hair_1": [("hair", "Long Loose", "F", {"swing": .8})],
  "long01": [("hair", "Long Straight", "F", {"swing": 1})], "ponytail01": [("hair", "Ponytail", "F", {"swing": 1})], "braid01": [("hair", "Braid", "F", {"swing": .8})],
  "rehmanpolanski_moustache_viking": [("beard", "Moustache", "M", {})], "beard_goatee": [("beard", "Goatee", "M", {})],
  "beard_short": [("beard", "Jawline Beard", "M", {})], "rehmanpolanski_beard_viking": [("beard", "Long Beard", "M", {})],
  # face + head
  "spamrakuen_tbm_glasses_frames_01": [("face", "Black Frames", "M", {})], "spamrakuen_sagerfrogs_glasses_01": [("face", "Red Frames", "F", {})],
  "spamrakuen_sagerfrogs_glasses_02": [("face", "Narrow Glasses", "F", {})], "spamrakuen_sagerfrogs_glasses_03": [("face", "Half Rim Glasses", "F", {})],
"toigo_round_glasses_leopard": [("face", "Round Tinted Glasses", "F", {})],
  "visor_band": [("face", "Visor", "M", {})], "visor_slit": [("face", "Slit Visor", "M", {})], "culturalibre_hero_mask_3": [("face", "Domino Mask", "M", {})],
  "fedora01": [("head", "Fedora", "M", {})], "fedora_cocked": [("head", "Tilted Fedora", "M", {})], "aethelraed_unraed_cloche_hat": [("head", "Cloche Hat", "F", {})],
  "joepal_xmas_cap": [("head", "Santa Hat", "M", {})], "culturalibre_motorcycle_helmet": [("head", "Motorcycle Helmet", "M", {})],
"culturalibre_skull_helmet": [("head", "Horned Skull Helmet", "M", {})],
  "donitz_monk_robe_hood": [("head", "Monk Hood", "M", {})], "ours_wizard_hood": [("head", "Wizard Hood", "M", {})], "ours_sorcerer_hood": [("head", "Sorcerer Hood", "M", {})],
  "culturalibre_minotaur_horns": [("head", "Horns", "M", {})], "culturalibre_faun_horns": [("head", "Faun Horns", "M", {})],
}
LAYER = {"hair": 9, "beard": 3, "face": 4, "head": 10, "torso": 4, "legs": 3, "skirt": 5, "feet": 2, "outer": 7}
RIGID = {"face", "head"}          # keeps its own shape (moved / sized as one piece, never bent onto the face)
CUT = {"hair", "beard"}           # drawn with the picture's own see-through edge

BONE = {"pelvis": "Hips", "spine_01": "Spine", "spine_02": "Spine1", "spine_03": "Spine2", "neck_01": "Neck", "head": "Head"}
for s, S in (("l", "Left"), ("r", "Right")):
    for a, b in (("thigh", "UpLeg"), ("calf", "Leg"), ("foot", "Foot"), ("ball", "ToeBase"), ("clavicle", "Shoulder"), ("upperarm", "Arm"),
                 ("lowerarm", "ForeArm"), ("hand", "Hand")):
        BONE[a + "_" + s] = S + b
    BONE["eye_" + s] = S + "Eye"
    for f in ("thumb", "index", "middle", "ring", "pinky"):
        for k in (1, 2, 3):
            BONE["%s_0%d_%s" % (f, k, s)] = "%sHand%s%d" % (S, f.capitalize(), k)

DT = {"f": "<f4", "I": "<u4", "h": "<i2", "H": "<u2"}


def bin_of(path, layout):
    raw = gzip.open(path + ".gz").read()
    out = {}
    for k, v in layout.items():
        off, n, kind = v[:3]
        flag = v[3] if len(v) > 3 else ""
        size = np.dtype(DT[kind]).itemsize
        b = raw[off:off + n * size]
        if flag:
            u = np.frombuffer(b, np.uint8)
            a = (u[:n].astype(np.uint16) | (u[n:].astype(np.uint16) << 8)).view(DT[kind])
            if flag == "xyz":
                a = a.reshape(3, -1).T.reshape(-1)
        else:
            a = np.frombuffer(b, DT[kind])
        out[k] = a
    return out


class Src:
    def __init__(self, root):
        A = self.A = os.path.join(root, "web", "assets")
        j = lambda p: json.load(open(os.path.join(A, p)))
        self.index = j("index.json")
        bi, mi, rig = j("base.json"), j("macros.json"), j("rig.json")
        b = bin_of(os.path.join(A, "base.bin"), bi["layout"])
        self.rest = b["positions"].reshape(-1, 3).astype(float)
        self.tri = b["source"][b["indices"]].reshape(-1, 3)
        m = bin_of(os.path.join(A, "macros.bin"), mi["layout"])
        sk = bin_of(os.path.join(A, "skin.bin"), rig["layout"])
        self.bones, self.cubes = rig["bones"], rig["cubes"]
        self.J, self.W = sk["joints"].reshape(-1, 4).astype(int), sk["weights"].reshape(-1, 4).astype(float)
        self.body = {}
        for k, sex in (("F", "female"), ("M", "male")):
            P = self.rest.copy()
            for name in ("caucasian-%s-young" % sex,):
                g = m[name + ":g"].astype(int)
                P[np.cumsum(g) - 1] += m[name + ":d"].reshape(-1, 3) * mi["quant"]
            self.body[k] = P

    def joints(self, P):
        def at(e):
            return P[self.cubes[e["cube"]]].mean(0) if "cube" in e else P[e["mean"]].mean(0)
        return [at(b["head"]) for b in self.bones], [at(b["tail"]) for b in self.bones]

    def item(self, iid):
        info = json.load(open(os.path.join(self.A, "items", iid + ".json")))
        return info, bin_of(os.path.join(self.A, "items", iid + ".bin"), info["layout"])


def normals(P, tri):
    n = np.zeros_like(P)
    a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
    f = np.cross(b - a, c - a)
    for k in range(3):
        np.add.at(n, tri[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Glb:
    def __init__(self):
        self.j = {"asset": {"version": "2.0", "generator": "wardrobe_import.py"}, "bufferViews": [], "accessors": [], "buffers": [{}]}
        self.b = bytearray()

    def view(self, data, target=None):
        self.b += b"\0" * (-len(self.b) % 4)
        v = {"buffer": 0, "byteOffset": len(self.b), "byteLength": len(data)}
        if target:
            v["target"] = target
        self.b += data
        self.j["bufferViews"].append(v)
        return len(self.j["bufferViews"]) - 1

    def acc(self, a, typ, ct, target=None, mm=False):
        e = {"bufferView": self.view(a.tobytes(), target), "componentType": ct, "count": len(a) if typ != "SCALAR" else a.size, "type": typ}
        if mm:
            e["min"], e["max"] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
        self.j["accessors"].append(e)
        return len(self.j["accessors"]) - 1

    def save(self, path):
        self.b += b"\0" * (-len(self.b) % 4)
        self.j["buffers"][0]["byteLength"] = len(self.b)
        t = json.dumps(self.j, separators=(",", ":")).encode()
        t += b" " * (-len(t) % 4)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(t) + len(self.b)))
            f.write(struct.pack("<II", len(t), 0x4E4F534A) + t + struct.pack("<II", len(self.b), 0x004E4942) + self.b)


def write(S, path, name, body, P, N, uv, tri, J, W, tex=None, cut=False, extras=None, color=None):
    """one skinned mesh on the body's skeleton (bones upright, no turn of their own: only the joint places matter)"""
    y0 = S.body[body][S.tri.reshape(-1)][:, 1].min()
    m = lambda a: (a - [0, y0, 0]) / 10.0
    g = Glb()
    heads, tails = S.joints(S.body[body])
    keep = [i for i, b in enumerate(S.bones) if b["name"] != "Root"]
    idx = {b: k for k, b in enumerate(keep)}
    H = {i: m(heads[i]) for i in keep}
    nodes, kids = [], {}
    for i in keep:
        p = S.bones[i]["parent"]
        o = H[i] - (H[p] if p in H else 0)
        nodes.append({"name": BONE[S.bones[i]["name"]], "translation": [float(x) for x in o]})
        if p in idx:
            kids.setdefault(idx[p], []).append(idx[i])
    n0 = len(nodes)
    for nm in ("Head", "LeftToeBase", "RightToeBase"):       # end joints, for the last bones' direction
        k = next(q for q, n in enumerate(nodes) if n["name"] == nm)
        t = m(tails[keep[k]]) - H[keep[k]]
        kids.setdefault(k, []).append(len(nodes))
        nodes.append({"name": {"Head": "HeadTop_End"}.get(nm, nm.replace("Base", "_End")), "translation": [float(x) for x in t]})
    for k, c in kids.items():
        nodes[k]["children"] = c
    ibm = np.tile(np.eye(4, dtype="<f4"), (n0, 1, 1))
    for i in keep:
        ibm[idx[i], 3, :3] = -H[i]
    root = len(nodes)
    nodes.append({"name": name, "mesh": 0, "skin": 0})
    nodes.append({"name": "Armature", "children": [0, root]})
    lut = np.array([idx.get(i, 0) for i in range(len(S.bones))])
    at = {"POSITION": g.acc(m(P).astype("<f4"), "VEC3", 5126, 34962, True), "NORMAL": g.acc(N.astype("<f4"), "VEC3", 5126, 34962),
          "JOINTS_0": g.acc(lut[J].astype("u1"), "VEC4", 5121, 34962), "WEIGHTS_0": g.acc(W.astype("<f4"), "VEC4", 5126, 34962)}
    if uv is not None:
        at["TEXCOORD_0"] = g.acc(uv.astype("<f4"), "VEC2", 5126, 34962)
    prim = {"attributes": at, "indices": g.acc(tri.astype("<u2" if len(P) < 65536 else "<u4").reshape(-1), "SCALAR", 5123 if len(P) < 65536 else 5125, 34963)}
    if tex:
        g.j["images"] = [{"bufferView": g.view(tex), "mimeType": "image/webp"}]
        g.j["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]
        g.j["textures"] = [{"sampler": 0, "extensions": {"EXT_texture_webp": {"source": 0}}}]
        g.j["extensionsUsed"] = g.j["extensionsRequired"] = ["EXT_texture_webp"]
        mat = {"name": name, "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 1}}
        if cut:
            mat.update(alphaMode="MASK", alphaCutoff=.35)
        g.j["materials"] = [mat]
        prim["material"] = 0
    elif color:   # no picture of its own: one plain colour
        g.j["materials"] = [{"name": name, "doubleSided": True, "pbrMetallicRoughness": {"baseColorFactor": color + [1], "metallicFactor": 0, "roughnessFactor": 1}}]
        prim["material"] = 0
    g.j.update(meshes=[{"name": name, "primitives": [prim]}], nodes=nodes, scene=0,
               scenes=[{"nodes": [len(nodes) - 1], "extras": extras or {}}],
               skins=[{"joints": list(range(n0)), "skeleton": 0, "inverseBindMatrices": g.acc(ibm.reshape(-1, 16), "MAT4", 5126)}])
    g.save(path)


def pieces(tri, n):
    p = np.arange(n)

    def find(a):
        while p[a] != a:
            p[a] = p[p[a]]
            a = p[a]
        return a
    for a, b, c in tri:
        ra, rb, rc = find(a), find(b), find(c)
        p[rb] = ra
        p[find(rc)] = ra
    return np.array([find(i) for i in range(n)])


def picture(path, cut):
    im = Image.open(path)
    im = im.convert("RGBA" if cut else "RGB")
    if max(im.size) > TEX:
        im.thumbnail((TEX, TEX), Image.LANCZOS)
    f = io.BytesIO()
    im.save(f, "WEBP", quality=84, method=5)
    return f.getvalue()


# gloves, socks, bands: a thin layer cut straight out of the body's own surface, so they lie on any body as its skin does
SKINTIGHT = [  # name, slot, what, colour, off the skin (m)
    ("Short Gloves", "hands", ("arm", None, .035), [.07, .07, .08], .0025),
    ("Long Gloves", "hands", ("arm", None, .20), [.55, .04, .06], .0025),
    ("Fingerless Gloves", "hands", ("mitt", None, .05), [.12, .10, .09], .0025),
    ("Wristbands", "bracers", ("arm", .015, .085), [.75, .12, .1], .005),
    ("Leather Bracers", "bracers", ("arm", .02, .19), [.30, .17, .09], .006),
    ("Ankle Socks", "socks", ("leg", None, .04), [.9, .9, .92], .002),
    ("Knee Socks", "socks", ("leg", None, .36), [.08, .08, .1], .002),
    ("Thigh Socks", "socks", ("leg", None, .56), [.1, .09, .12], .002),
    ("Choker", "neck", ("neck", .012, .03), [.06, .05, .07], .004),
    ("Belt", "belt", ("waist", .02, .06), [.26, .14, .07], .009),
]


def clip(P, F, tri, f, sign):
    """keeps the part of the faces where sign * f >= 0 (new points on the cut line)"""
    f = f * sign
    P, F, val, out, cut = list(P), list(F), list(f), [], {}

    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in cut:
            u = val[a] / (val[a] - val[b])
            cut[k] = len(P)
            P.append(P[a] + (P[b] - P[a]) * u)
            F.append(F[a] + (F[b] - F[a]) * u)
            val.append(0.0)
        return cut[k]
    for t in tri:
        poly = []
        for e in range(3):
            a, b = t[e], t[(e + 1) % 3]
            if val[a] >= 0:
                poly.append(a)
            if (val[a] >= 0) != (val[b] >= 0) and val[a] != 0 and val[b] != 0:
                poly.append(mid(a, b))
        for e in range(1, len(poly) - 1):
            out.append((poly[0], poly[e], poly[e + 1]))
    return np.array(P), np.array(F), np.array(out, int).reshape(-1, 3)


def skintight(S, chars, items):
    used = np.unique(S.tri)
    lut = np.full(len(S.rest), -1)
    lut[used] = np.arange(len(used))
    P0, t0 = S.body["F"][used], lut[S.tri]
    N0 = normals(P0, t0)
    nb = len(S.bones)
    F0 = np.zeros((len(used), nb))
    for e in range(4):
        np.add.at(F0, (np.arange(len(used)), S.J[used][:, e]), S.W[used][:, e])
    heads, _ = S.joints(S.body["F"])
    at = {BONE[b["name"]]: (i, heads[i]) for i, b in enumerate(S.bones) if b["name"] in BONE}
    names = [BONE.get(b["name"], "") for b in S.bones]
    for name, slot, (kind, lo, hi), color, off in SKINTIGHT:
        parts = []
        for side in ("Left", "Right") if kind not in ("waist", "neck") else ("",):
            if kind == "waist":
                own = [k for k, b in enumerate(names) if re.match("Hips|Spine|.*UpLeg", b)]
                f = P0[:, 1] - at["LeftUpLeg"][1][1]
            elif kind == "neck":
                own = [k for k, b in enumerate(names) if re.match("Neck|Head|Spine2|.*Shoulder", b)]
                a, b = at["Neck"][1], at["Head"][1]
                f = (P0 - a) @ ((b - a) / np.linalg.norm(b - a))
            elif kind == "leg":
                own = [k for k, b in enumerate(names) if re.match(side + "(UpLeg|Leg|Foot|Toe)", b)]
                f = P0[:, 1] - at[side + "Foot"][1][1]
            else:
                own = [k for k, b in enumerate(names) if re.match(side + "(ForeArm|Hand)", b)]
                w, e = at[side + "Hand"][1], at[side + "ForeArm"][1]
                f = (P0 - w) @ ((e - w) / np.linalg.norm(e - w))
            f = f / 10.0
            mine = F0[:, own].sum(1) > (.5 if kind != "leg" else .35)
            t = t0[mine[t0].all(1)]
            Q = np.concatenate([F0, N0, f[:, None]], 1)
            P = P0
            P, Q, t = clip(P, Q, t, hi - Q[:, -1], 1)
            if lo is not None:
                P, Q, t = clip(P, Q, t, Q[:, -1] - lo, 1)
            if kind == "mitt":      # the fingers stick out from the middle of their first joint
                g = np.full(len(P), .02)
                fam = [[k for k, b in enumerate(names) if b.startswith(side + "Hand" + d)] for d in ("Thumb", "Index", "Middle", "Ring", "Pinky")]
                best = np.stack([Q[:, x].sum(1) for x in fam], 1)
                for d, x in zip(("Thumb", "Index", "Middle", "Ring", "Pinky"), range(5)):
                    a, b = at[side + "Hand" + d + "1"][1], at[side + "Hand" + d + "2"][1]
                    L = np.linalg.norm(b - a)
                    u = (P - a) @ ((b - a) / L) / L
                    on = (best.argmax(1) == x) & (best.max(1) > .3)
                    g[on] = np.minimum(.02, (.62 - u[on]) * L / 10)
                P, Q, t = clip(P, Q, t, g, 1)
            parts.append((P, Q, t))
        P = np.concatenate([p[0] for p in parts])
        Q = np.concatenate([p[1] for p in parts])
        t = np.concatenate([p[2] + sum(len(q[0]) for q in parts[:k]) for k, p in enumerate(parts)])
        use = np.unique(t)
        l2 = np.full(len(P), -1)
        l2[use] = np.arange(len(use))
        P, Q, t = P[use], Q[use], l2[t]
        n = Q[:, nb:nb + 3] / np.maximum(np.linalg.norm(Q[:, nb:nb + 3], axis=1, keepdims=True), 1e-9)
        F = Q[:, :nb]
        J4 = np.argsort(-F, axis=1)[:, :4]
        W4 = np.take_along_axis(F, J4, 1)
        W4 /= np.maximum(W4.sum(1, keepdims=True), 1e-9)
        idn = name.replace(" ", "_")
        rel = "bases/wardrobe/%s/%s.glb" % (slot, idn)
        e = {"file": rel, "name": name, "slot": slot, "body": "Female", "layer": LAYER.get(slot, 5), "tris": int(len(t)), "author": "cut from the MakeHuman body", "licence": "CC0"}
        os.makedirs(os.path.dirname(os.path.join(chars, rel)), exist_ok=True)
        write(S, os.path.join(chars, rel), idn, "F", P + n * off * 10, n, None, t, J4, W4, None, False,
              {"pb_garment": {k: e[k] for k in e if k not in ("file", "tris")}}, color)
        items.append(e)


# accessories of the older CC0 set (overscore_media, OpenGameArt) that sit well with the new fitting: listed, not copied
OLDER = {"neck": "Neck_Warmer Neckerchief Oversized_Scarf",
         "face": "Eyepatch Kitsune_Mask Scouter Cartridge_Respirator Ski_Goggles Sunglasses Half_Rim_Glasses",
         "head": "Baseball_Cap Beret Cat_Ears Cowboy_Hat Headband Top_Hat Witch_Hat"}


def main():
    src, chars = sys.argv[1:3]
    S = Src(src)
    out = os.path.join(chars, "bases", "wardrobe")
    os.makedirs(os.path.join(out, "thumbs"), exist_ok=True)
    for k, nm in (("F", "Female"), ("M", "Male")):
        used = np.unique(S.tri)
        lut = np.full(len(S.rest), -1)
        lut[used] = np.arange(len(used))
        P, t = S.body[k][used], lut[S.tri]
        write(S, os.path.join(out, "_body", nm + ".glb"), "Wardrobe_Body_" + nm, k, P, normals(P, t), None, t, S.J[used], S.W[used])
    authors = {}
    for line in open(os.path.join(src, "ASSETS.md")):
        c = [x.strip() for x in line.strip().strip("|").split("|")]
        if len(c) == 3 and c[2] == "CC0":
            authors[c[0]] = c[1]
    label = {i["id"]: i["label"] for c in S.index["categories"].values() for i in c["items"]}
    items, size = [], 0
    for iid, outs in T.items():
        info, B = S.item(iid)
        n = info["vertexCount"]
        refs, w, off = B["refs"].reshape(-1, 3).astype(int), B["weights"].reshape(-1, 3).astype(float), B["offsets"].reshape(-1, 3).astype(float)
        source, uv = B["source"].astype(int), B["uv"].reshape(-1, 2).copy()
        uv[:, 1] = 1 - uv[:, 1]
        tri = B["indices"].reshape(-1, 3).astype(int)
        piece = pieces(source[tri], n)
        cut = bool(info.get("cutout"))
        tex = picture(os.path.join(S.A, "textures", info["texture"]), cut) if info.get("texture") else None
        for slot, name, body, opt in outs:
            BP = S.body[body]
            sc = [abs(BP[info["scale"][a][0], k] - BP[info["scale"][a][1], k]) / info["scale"][a][2] if a in info["scale"] else 1 for k, a in enumerate("xyz")]
            P = (BP[refs] * w[:, :, None]).sum(1) + off * sc
            # weights: the three body points' own, mixed
            full = np.zeros((n, len(S.bones)))
            for q in range(3):
                for e in range(4):
                    np.add.at(full, (np.arange(n), S.J[refs[:, q], e]), S.W[refs[:, q], e] * np.maximum(w[:, q], 0))
            J4 = np.argsort(-full, axis=1)[:, :4]
            W4 = np.take_along_axis(full, J4, 1)
            W4 /= np.maximum(W4.sum(1, keepdims=True), 1e-9)
            t = tri
            if "split" in opt:
                waist = S.joints(BP)[0][next(i for i, b in enumerate(S.bones) if b["name"] == "spine_01")][1]
                vp = piece[source[t[:, 0]]]
                mid = {p: P[piece == p][:, 1].mean() for p in np.unique(vp)}
                up = np.array([mid[p] > waist for p in vp])
                t = t[up if opt["split"] == "top" else ~up]
                if not len(t):
                    print("!! nothing", opt["split"], "in", iid)
                    continue
            nor = normals(P, source[tri])
            use = np.unique(t)
            lut = np.full(len(source), -1)
            lut[use] = np.arange(len(use))
            vs = source[use]
            idn = name.replace(" ", "_")
            rel = "bases/wardrobe/%s/%s.glb" % (slot, idn)
            e = {"file": rel, "name": name, "slot": slot, "body": "Female" if body == "F" else "Male", "layer": opt.get("layer", LAYER[slot]), "tris": int(len(t)),
                 "author": authors.get(label.get(iid, ""), "MakeHuman community"), "licence": "CC0"}
            for k in ("cloth", "swing"):
                if k in opt:
                    e[k] = opt[k]
            if slot in RIGID:
                e["rigid"] = 1
            write(S, os.path.join(chars, rel), idn, body, P[vs], nor[vs], uv[use], lut[t], J4[vs], W4[vs], tex, cut,
                  {"pb_garment": {k: e[k] for k in e if k not in ("file", "tris")}}, opt.get("color"))
            size += os.path.getsize(os.path.join(chars, rel))
            items.append(e)
    skintight(S, chars, items)
    for slot, l in OLDER.items():
        for nm in l.split():
            items.append({"file": "bases/proxy_parts/%s/Female_%s.glb" % (slot, nm), "name": nm.replace("_", " "), "slot": slot, "body": "Female", "author": "overscore_media", "licence": "CC0"})
    items.sort(key=lambda e: (e["slot"], e["name"]))
    json.dump({"format": "pb_wardrobe", "version": 1, "source": "MakeHuman community assets (CC0), selection by github.com/ffunch/vrm-avatar-maker",
               "bodies": {"Female": "bases/wardrobe/_body/Female.glb", "Male": "bases/wardrobe/_body/Male.glb"}, "items": items},
              open(os.path.join(out, "wardrobe.json"), "w"), indent=1)
    print(len(items), "items", round(size / 1e6, 1), "MB")


main()

"""Asset Review 3D: list every reviewable V3 asset with a fingerprint per thing you judge.

"Asset Review 3D.bat" runs this before it opens v3/tools/assetreview3d.html (Daniel 2026-12-27: "create a fun game
that takes all the assets needed to be updated or reviewed for a specific category of something associated to them
quickly"). A page opened from disk can't list folders, so the list is packed into v3/data/review.gen.js
(window.PB3_REVIEW, gitignored, rebuilt every launch).

What it writes, per asset .glb:
  path     from the game folder, with "/" (characters/weapons3d/kk_axe.glb, v3/assets/creatures/elk.glb)
  cat      category (CATS below), group = its sub folder, name = from the file name (wardrobe.json names for clothes)
  look     fingerprint of everything that is not an animation (meshes, skin, materials, pictures, node layout), by content
  id/node  environment kits: one entry per prop (root node of the kit), id = path@node name (#2 ... when names repeat), node = index
  clips    {clip name: fingerprint of that clip's own keys}
A verdict in the page is stored with the fingerprint it was given on, so "changed since you judged it" is exact per
clip: re-baking a creature's walk only brings its walk back, not its death.

Fingerprints are sha1 of the bytes (16 hex). Files are only re-read when their size or time changes
(v3/data/review_hash.cache.json, gitignored), so a launch after the first is quick (the first reads every model once:
under a minute for ~1 GB).

Usage:  python v3/tools/review_manifest.py   (paths are found from this file)
"""
import hashlib
import json
import os
import struct
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
V3 = os.path.dirname(HERE)
ROOT = os.path.dirname(V3)
CHARS = os.path.join(ROOT, "characters")
OUT = os.path.join(V3, "data", "review.gen.js")
CACHE = os.path.join(V3, "data", "review_hash.cache.json")
VERSION = 4   # bump when the fingerprint maths changes (every cached entry is re-read)

# category id, title, where its files are (from the game folder), sub folders to leave out
BODY_DIRS = ("supplied_bases", "vroid_bases", "oga_bases", "girush_yw", "cutout_bases", "downloads", "quaternius_outfits")
PART_DIRS = ("supplied_parts", "proxy_parts", "anime_parts", "vroid_hair", "quaternius_ubc", "cutouts")
NOT_FIGHTERS = {"bases", "weapons3d", "scenes", "planets", "monsters", "_baked", "_backups"}   # scenes need their cast: not judged here


def glb_parts(data):
    """(json dict, bin bytes) of a .glb, or (None, None) if it is not one."""
    if len(data) < 20 or data[:4] != b"glTF":
        return None, None
    pos, js, bn = 12, None, b""
    while pos + 8 <= len(data):
        ln, kind = struct.unpack_from("<II", data, pos)
        chunk = data[pos + 8:pos + 8 + ln]
        if kind == 0x4E4F534A:
            js = json.loads(chunk.decode("utf-8", "replace"))
        elif kind == 0x004E4942:
            bn = chunk
        pos += 8 + ln
    return js, bn


def fingerprints(data):
    """{'look': fp, 'clips': {name: fp}, 'tris': n, 'parts': [[root node name, fp]]} of one .glb's bytes.
    Everything is hashed by CONTENT, never by index in the file, so re-baking one clip (which moves every buffer after it)
    changes that clip only: look = the scene's nodes (names, places), meshes, skins, materials, textures, pictures."""
    js, bn = glb_parts(data)
    if js is None:
        return {"look": hashlib.sha1(data).hexdigest()[:16], "clips": {}, "tris": 0, "parts": []}
    acc, views, nodes = js.get("accessors", []), js.get("bufferViews", []), js.get("nodes", [])
    H = lambda *xs: hashlib.sha1(b"|".join(x if isinstance(x, bytes) else str(x).encode() for x in xs)).hexdigest()[:16]
    memo = {}

    def view_bytes(vi):
        v = views[vi] if isinstance(vi, int) and 0 <= vi < len(views) else {}
        if v.get("buffer", 0) != 0:
            return b""
        o = v.get("byteOffset", 0)
        return bn[o:o + v.get("byteLength", 0)]

    def acc_fp(ai):
        if ("a", ai) not in memo:
            a = acc[ai] if isinstance(ai, int) and 0 <= ai < len(acc) else {}
            vi = a.get("bufferView")
            stride = views[vi].get("byteStride", 0) if isinstance(vi, int) and 0 <= vi < len(views) else 0
            raw = b""
            if vi is not None:   # only this accessor's own bytes: views are often shared by every clip
                es = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}.get(a.get("type"), 1) * \
                    {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}.get(a.get("componentType"), 4)
                n, o = a.get("count", 0), a.get("byteOffset", 0)
                raw = view_bytes(vi)[o:o + ((stride or es) * (n - 1) + es if n else 0)]
            memo[("a", ai)] = H(a.get("count"), a.get("type"), a.get("componentType"), a.get("normalized", False),
                                stride if stride != 0 else "", json.dumps(a.get("sparse"), sort_keys=True), raw)
        return memo[("a", ai)]

    def tex_fp(ti):
        t = (js.get("textures") or [])[ti] if isinstance(ti, int) and ti < len(js.get("textures") or []) else {}
        im = (js.get("images") or [])[t["source"]] if "source" in t and t["source"] < len(js.get("images") or []) else {}
        smp = (js.get("samplers") or [])[t["sampler"]] if "sampler" in t and t["sampler"] < len(js.get("samplers") or []) else {}
        return H(json.dumps(smp, sort_keys=True), im.get("uri", ""), im.get("mimeType", ""), view_bytes(im["bufferView"]) if "bufferView" in im else b"")

    def deref(o):   # a material with its textures replaced by what they show
        if isinstance(o, dict):
            return {k: (tex_fp(v) if k == "index" and isinstance(v, int) else deref(v)) for k, v in o.items()}
        if isinstance(o, list):
            return [deref(x) for x in o]
        return o

    def mat_fp(mi):
        m = (js.get("materials") or [])[mi] if isinstance(mi, int) and mi < len(js.get("materials") or []) else {}
        return H(json.dumps(deref(m), sort_keys=True))

    def mesh_fp(mi):
        m = (js.get("meshes") or [])[mi]
        parts = []
        for p in m.get("primitives", []):
            parts.append(H(p.get("mode", 4), sorted((k, acc_fp(v)) for k, v in p.get("attributes", {}).items()),
                           acc_fp(p["indices"]) if "indices" in p else "", mat_fp(p.get("material")),
                           [sorted((k, acc_fp(v)) for k, v in t.items()) for t in p.get("targets", [])]))
        return H(m.get("name", ""), parts, m.get("weights", ""))

    def skin_fp(si):
        sk = (js.get("skins") or [])[si]
        return H(acc_fp(sk["inverseBindMatrices"]) if "inverseBindMatrices" in sk else "",
                 [nodes[j].get("name", "") for j in sk.get("joints", []) if j < len(nodes)])

    def node_fp(ni, depth=0):
        if ("n", ni) in memo:
            return memo[("n", ni)]
        n = nodes[ni] if 0 <= ni < len(nodes) else {}
        memo[("n", ni)] = H(n.get("name", ""), n.get("translation", ""), n.get("rotation", ""), n.get("scale", ""), n.get("matrix", ""),
                            mesh_fp(n["mesh"]) if "mesh" in n else "", skin_fp(n["skin"]) if "skin" in n else "",
                            [node_fp(c, depth + 1) for c in n.get("children", []) if depth < 200])
        return memo[("n", ni)]

    clips = {}
    for i, an in enumerate(js.get("animations", [])):
        name = an.get("name") or ("clip_%d" % i)
        if name in clips:   # two clips with one name: three.js finds the first, so only that one can be judged
            continue
        sm, ch_fp = an.get("samplers", []), []
        for ch in an.get("channels", []):
            t = ch.get("target", {})
            nn = t.get("node", -1)
            s_ = sm[ch.get("sampler", 0)] if ch.get("sampler", 0) < len(sm) else {}
            ch_fp.append(H(nodes[nn].get("name", nn) if 0 <= nn < len(nodes) else "?", t.get("path", ""), s_.get("interpolation", "LINEAR"),
                           acc_fp(s_["input"]) if "input" in s_ else "", acc_fp(s_["output"]) if "output" in s_ else ""))
        clips[name] = H(sorted(ch_fp))
    sc = js.get("scenes") or [{"nodes": [i for i in range(len(nodes)) if not any(i in m.get("children", []) for m in nodes)]}]
    roots = sc[js.get("scene", 0) if js.get("scene", 0) < len(sc) else 0].get("nodes", [])
    def mesh_tris(m):
        t = 0
        for p in m.get("primitives", []):
            if p.get("mode", 4) != 4:
                continue
            a = p.get("indices")
            if a is not None and a < len(acc):
                t += acc[a].get("count", 0) // 3
            elif "POSITION" in p.get("attributes", {}):
                t += acc[p["attributes"]["POSITION"]].get("count", 0) // 3
        return t

    def node_tris(ni, depth=0):
        n = nodes[ni] if 0 <= ni < len(nodes) else {}
        t = mesh_tris(js["meshes"][n["mesh"]]) if "mesh" in n and n["mesh"] < len(js.get("meshes", [])) else 0
        return t + sum(node_tris(c, depth + 1) for c in n.get("children", []) if depth < 200)

    parts = [[nodes[r].get("name", "node %d" % r) if r < len(nodes) else "?", node_fp(r), node_tris(r)] for r in roots]
    tris = sum(mesh_tris(m) for m in js.get("meshes", []))
    return {"look": H([p[1] for p in parts]), "clips": clips, "tris": tris, "parts": parts}


def nice(stem):
    return stem.replace("_", " ").replace("-", " ").strip()


def collect():
    """[(path from the game folder, category, group, name, extra dict)]."""
    out = []

    def glbs(folder, cat, group_of=None, skip=()):
        base = os.path.join(ROOT, folder)
        if not os.path.isdir(base):
            return
        for dp, dn, fn in os.walk(base):
            dn[:] = sorted(d for d in dn if d not in skip and not d.startswith("_back"))
            for f in sorted(fn):
                if not f.lower().endswith(".glb"):
                    continue
                full = os.path.join(dp, f)
                rel = os.path.relpath(full, ROOT).replace(os.sep, "/")
                sub = os.path.relpath(dp, base).replace(os.sep, "/")
                group = group_of(sub) if group_of else ("" if sub == "." else sub)
                out.append((rel, cat, group, nice(f[:-4]), {}))

    glbs("v3/assets/creatures", "creatures")
    # a creature whose moves were edited in Rig Forge 3D plays its own copy (Monster Studio 3D "edited", characters/monsters/)
    try:
        with open(os.path.join(CHARS, "monsters3d.json"), "r", encoding="utf-8") as f:
            edited = set(json.load(f).get("edited", []))
    except (OSError, ValueError, AttributeError):
        edited = set()
    for i, o in enumerate(out):
        st = os.path.basename(o[0])[:-4]
        own = "characters/monsters/%s.glb" % st
        if st in edited and os.path.isfile(os.path.join(ROOT, own)):
            out[i] = (own, "creatures", "edited in Rig Forge", o[3], {})
    for d in sorted(os.listdir(CHARS)) if os.path.isdir(CHARS) else []:
        p = os.path.join(CHARS, d)
        if d in NOT_FIGHTERS or not os.path.isdir(p):
            continue
        for f in sorted(os.listdir(p)):
            if f.lower().endswith(".glb") and not f.lower().endswith("_drafts.glb"):   # drafts are not going in
                out.append(("characters/%s/%s" % (d, f), "fighters", d, nice(f[:-4]), {}))
    glbs("characters/weapons3d", "weapons")
    for d in BODY_DIRS:
        glbs("characters/bases/" + d, "bodies", lambda s, d=d: d)
    for d in PART_DIRS:
        glbs("characters/bases/" + d, "parts", lambda s, d=d: d if s == "." else d + "/" + s)
    # clothes: names, slot, body and credit from wardrobe.json, picture from thumbs/
    wj = os.path.join(CHARS, "bases", "wardrobe", "wardrobe.json")
    try:
        with open(wj, "r", encoding="utf-8") as f:
            W = json.load(f)
    except (OSError, ValueError):
        W = {"items": []}
    for it in W.get("items", []):
        rel = "characters/" + it.get("file", "")
        if not os.path.isfile(os.path.join(ROOT, rel)):
            continue
        stem = os.path.basename(rel)[:-4]
        thumb = "characters/bases/wardrobe/thumbs/%s__%s.webp" % (it.get("slot", ""), stem)
        ex = {"body": it.get("body", ""), "credit": " ".join(x for x in (it.get("author", ""), it.get("licence", "")) if x)}
        if os.path.isfile(os.path.join(ROOT, thumb)):
            ex["thumb"] = thumb
        out.append((rel, "wardrobe", it.get("slot", ""), it.get("name") or nice(stem), ex))
    glbs("v3/assets/env", "environment")
    return out


def main():
    t0 = time.time()
    try:
        with open(CACHE, "r", encoding="utf-8") as f:
            cache = json.load(f)
        if cache.get("v") != VERSION:
            cache = {}
    except (OSError, ValueError):
        cache = {}
    files = cache.get("files", {})
    keep, items, read = {}, [], 0
    for rel, cat, group, name, ex in collect():
        full = os.path.join(ROOT, rel)
        try:
            st = os.stat(full)
        except OSError:
            continue
        key = "%d:%d" % (st.st_size, int(st.st_mtime))
        c = files.get(rel)
        if not c or c.get("k") != key:
            try:
                with open(full, "rb") as f:
                    fp = fingerprints(f.read())
            except (OSError, ValueError) as e:
                print("Asset Review: could not read %s (%s)" % (rel, e))
                continue
            c = dict(fp, k=key)
            read += 1
        keep[rel] = c
        it = {"path": rel, "cat": cat, "group": group, "name": name, "bytes": st.st_size, "time": int(st.st_mtime),
              "look": c["look"], "clips": c["clips"], "tris": c.get("tris", 0)}
        it.update(ex)
        if cat == "environment" and len(c.get("parts", [])) > 1:   # a kit = many props side by side at the origin: one card each
            seen = {}
            for i, part in enumerate(c["parts"]):
                pn, pfp = part[0], part[1]
                seen[pn] = seen.get(pn, 0) + 1
                tag = pn + ("#%d" % seen[pn] if seen[pn] > 1 else "")   # by name, so a re-export in another order keeps each verdict on its prop
                items.append(dict(it, id=rel + "@" + tag, node=i, node_name=pn, name=nice(pn) + (" %d" % seen[pn] if seen[pn] > 1 else ""),
                                  group=name, look=pfp, clips={}, tris=part[2] if len(part) > 2 else 0))
        else:
            items.append(it)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(CACHE, "w", encoding="utf-8") as f:
        json.dump({"v": VERSION, "files": keep}, f)
    body = json.dumps({"format": "pb_review_manifest", "version": VERSION, "made": int(time.time()), "items": items},
                      separators=(",", ":"))
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("/* GENERATED by v3/tools/review_manifest.py (Asset Review 3D.bat runs it): do not edit. */\n")
        f.write("window.PB3_REVIEW = " + body + ";\n")
    print("Asset Review: %d assets listed (%d read) in %.1f s" % (len(items), read, time.time() - t0))
    return 0


if __name__ == "__main__":
    sys.exit(main())

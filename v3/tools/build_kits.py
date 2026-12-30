"""Build v3/data/kits.gen.js from the real characters in characters/.

run_v3.bat runs this before opening the game, so whatever FX Studio / Rig
Forge last saved is what V3 plays.  A page opened from disk can't read other
local files, so the kits are packed into one script that index.html loads
(window.PB3_KITS = {key: {...}}).

For each characters/<folder>/ with a character.json and a *.fxkit.json and at
least one enabled damaging effect, it keeps what V3 uses: the character.json
name / palette / stats / predicates, and from the FX file the timing, action
settings, effects, anchors, entry sets, paths, space, character scale,
palette LUT, dodge, movement style, targeting, unique ability and states.
Images are not packed.

Bodies: the test body characters/ual_swordsman/ual_swordsman.glb (v3/RIG_SPEC.md
section 8) is packed as base64 into v3/data/body.gen.js (window.PB3_BODY).
Every kit wears it. A kit whose folder holds its own <folder>.glb (kit "own_glb":
true; skeleton + that character's clips from v3/tools/retarget2d.py, no mesh) has
that file packed too (window.PB3_BODIES = {folder: glb}); V3 retargets its clips
onto the shared body (js/retarget.js).

World: characters/world3d.json (World Studio 3D, the little planet) -> v3/data/world.gen.js
(window.PB3_WORLD; null = the defaults in v3/js/world3d.js).
Monsters: characters/monsters3d.json (Monster Studio 3D) -> v3/data/monsters.gen.js (window.PB3_MONSTERS; null = the
defaults in v3/js/monsters3d.js).

Usage:  python v3/tools/build_kits.py   (paths are found from this file)
"""
import base64
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
V3 = os.path.dirname(HERE)
ROOT = os.path.dirname(V3)
CHARS = os.path.join(ROOT, "characters")
OUT = os.path.join(V3, "data", "kits.gen.js")
BODY_GLB = os.path.join(CHARS, "ual_swordsman", "ual_swordsman.glb")
WEAPONS_DIR = os.path.join(CHARS, "weapons3d")      # shared weapon meshes (weapons3d.js shape "mesh"), not a character
BODY_OUT = os.path.join(V3, "data", "body.gen.js")
MONSTERS_JSON = os.path.join(CHARS, "monsters3d.json")   # Monster Studio 3D (stats, levels, groups, places, times)
MONSTERS_OUT = os.path.join(os.path.dirname(OUT), "monsters.gen.js")
WORLD_JSON = os.path.join(CHARS, "world3d.json")   # World Studio 3D settings (the little planet)
WORLD_OUT = os.path.join(V3, "data", "world.gen.js")

FX_KEYS = ("timing", "action_settings", "effects", "anchors", "entry_sets", "paths", "space",
           "character_scale", "palette_lut", "dodge", "movement_style", "targeting", "unique_ability",
           "states", "retreat", "damaged", "aim", "fight_rhythm", "guard", "flight", "sprint",
           "transform3d", "form_sets", "action_order", "stagger", "starlines3d", "hit_assist")   # action_order: list order = combo / trigger priority (js/realkits.js); transform3d: V3 forms (FX Studio 3D Transformations, js/realkits.js)
CH_KEYS = ("name", "display_name", "description", "predicates", "stats", "palette")


def load(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def moves_from(ch_path):
    """character.json "moves_from": "bases/<folder>/<Base>" (Mr D 2026-12-30, Sasuke): a fighter made from a base body
    plays the clips and FX saved on that base, read live, so work done on the base in the studios reaches the game. A
    file of its own in the fighter's folder wins. "" = not linked."""
    try:
        link = str(load(ch_path).get("moves_from") or "").strip("/")
    except Exception:
        return ""
    ok = re.match(r"bases/[\w./-]+$", link) and ".." not in link
    return link if ok else ""


def build():
    kits, skipped = {}, []
    for folder in sorted(os.listdir(CHARS)):
        d = os.path.join(CHARS, folder)
        if not os.path.isdir(d) or os.path.abspath(d) == os.path.abspath(WEAPONS_DIR):
            continue
        ch_path = os.path.join(d, "character.json")
        fx_paths = glob.glob(os.path.join(d, "*.fxkit.json"))
        link = moves_from(ch_path)
        if link and not fx_paths:
            fx_paths = [p for p in [os.path.join(CHARS, link + ".fxkit.json")] if os.path.exists(p)]
        if not os.path.exists(ch_path) or not fx_paths:
            skipped.append((folder, "no character.json / FX file"))
            continue
        try:
            ch, fx = load(ch_path), load(fx_paths[0])
        except Exception as e:      # a broken file must not stop the game
            skipped.append((folder, "unreadable: %s" % e))
            continue
        # a linked fighter's action_defaults fill in what its FX file does not say yet (conditions = when the AI uses it)
        for act, dv in ((ch.get("action_defaults") or {}) if link else {}).items():
            cur = fx.setdefault("action_settings", {}).setdefault(act, {})
            if not cur.get("conditions"):
                cur.update({k: v for k, v in dv.items() if k == "conditions" or cur.get(k) is None})
        effects = fx.get("effects") or []
        swings = [(a.get("swing3d") or {}) for a in (fx.get("action_settings") or {}).values() if isinstance(a, dict)]
        if not any(e.get("enabled", True) and (e.get("battle") or {}).get("deals_damage") for e in effects) and \
                not any(s.get("on") and s.get("hits") and float(s.get("damage") or 0) > 0 for s in swings):
            # a damaging weapon swing slash (fx3d.js swing3d) counts too (Blademaster, 2026-12-05: no 2D FX at all)
            skipped.append((folder, "no damaging effect"))
            continue
        key = folder.lower()
        kit = {"key": key, "folder": folder, "own_glb": os.path.exists(os.path.join(d, folder + ".glb")),
               "c3d": os.path.exists(os.path.join(d, folder + ".char3d.json"))}   # Character Studio 3D body (write_body)
        if link and not kit["own_glb"] and kit["c3d"] and os.path.exists(os.path.join(CHARS, link + ".glb")):
            kit["own_glb"] = True
            kit["clips_from"] = link + ".glb"
        kit.update({k: ch.get(k) for k in CH_KEYS if k in ch})
        kit["fxkit"] = {k: fx.get(k) for k in FX_KEYS if k in fx}
        kits[key] = kit
    return kits, skipped


def main():
    kits, skipped = build()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    body = json.dumps(kits, separators=(",", ":"), ensure_ascii=False)
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("// Generated by v3/tools/build_kits.py from characters/ - do not edit.\n")
        f.write("window.PB3_KITS=" + body + ";\n")
    os.replace(tmp, OUT)
    print("V3 kits: %d characters -> %s (%d KB)" % (len(kits), os.path.relpath(OUT, ROOT), len(body) // 1024))
    write_body(kits)
    write_world()
    write_monsters()
    for name, why in skipped:
        print("  skipped %s: %s" % (name, why))
    return 0


def write_body(kits):
    """Pack the shared test body (a missing file = no body: every fighter keeps its stand-in) and every
    kit's own <folder>.glb (window.PB3_BODIES = {folder: base64 glb})."""
    tmp = BODY_OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("// Generated by v3/tools/build_kits.py from characters/ - do not edit.\n")
        if os.path.exists(BODY_GLB):
            with open(BODY_GLB, "rb") as g:
                data = base64.b64encode(g.read()).decode("ascii")
            name = os.path.splitext(os.path.basename(BODY_GLB))[0]
            f.write("window.PB3_BODY={name:%s,glb:\"%s\"};\n" % (json.dumps(name), data))
            print("V3 body: %s -> %s (%d KB)" % (name, os.path.relpath(BODY_OUT, ROOT), len(data) // 1024))
        else:
            f.write("window.PB3_BODY=null;\n")
            print("V3 body: %s not found - stand-in bodies" % os.path.relpath(BODY_GLB, ROOT))
        f.write("window.PB3_BODIES={};\n")
        for kit in kits.values():
            if not kit.get("own_glb"):
                continue
            folder = kit["folder"]
            if kit.get("clips_from"):    # a base body's own file: packed by write_c3d when it is the body worn too (glbody.js reads it there)
                src = os.path.join(CHARS, kit["clips_from"])
            else:
                src = os.path.join(CHARS, folder, folder + ".glb")
            if kit.get("clips_from") and c3d_base(folder) == kit["clips_from"]:
                print("V3 body: %s plays the clips saved in %s" % (folder, kit["clips_from"]))
                continue
            with open(src, "rb") as g:
                data = base64.b64encode(g.read()).decode("ascii")
            f.write("window.PB3_BODIES[%s]=\"%s\";\n" % (json.dumps(folder), data))
            print("V3 body: %s wears its own %s.glb (%d KB)" % (folder, folder, len(data) // 1024))
        write_c3d(f, kits)
        # modelled weapons (weapons3d.js shape "mesh", e.g. Oathkeeper & Oblivion): window.PB3_WEAPONS = {id: glb}
        f.write("window.PB3_WEAPONS={};\n")
        for path in sorted(glob.glob(os.path.join(WEAPONS_DIR, "*.glb"))):
            wid = os.path.splitext(os.path.basename(path))[0]
            with open(path, "rb") as g:
                data = base64.b64encode(g.read()).decode("ascii")
            f.write("window.PB3_WEAPONS[%s]=\"%s\";\n" % (json.dumps(wid), data))
            print("V3 weapon mesh: %s (%d KB)" % (wid, len(data) // 1024))
    os.replace(tmp, BODY_OUT)


def c3d_base(folder):
    try:
        return load(os.path.join(CHARS, folder, folder + ".char3d.json")).get("base_file") or ""
    except Exception:
        return ""


def write_c3d(f, kits):
    """Character Studio 3D (Daniel 2026-12-13, "per fighter"): a kit whose folder holds <folder>.char3d.json wears that
    character. Packs the designs and every file they name (base body, skin, parts; weapons are in PB3_WEAPONS, the
    placeholder body in PB3_BODY): window.PB3_C3D = {designs: {folder: design}, files: {path: base64}}. glbody.js builds
    them with char3d.js at load. A missing file is reported and left out (that part is then not worn)."""
    designs, files = {}, {}
    for kit in kits.values():
        if not kit.get("c3d"):
            continue
        folder = kit["folder"]
        try:
            d = load(os.path.join(CHARS, folder, folder + ".char3d.json"))
        except Exception as e:
            print("  Character Studio body for %s unreadable: %s" % (folder, e))
            continue
        designs[folder] = d
        need = [d.get("base_file"), d.get("skin_file")] + [(p or {}).get("file") for p in (d.get("parts") or {}).values()]
        need += [x for x in (d.get("part_bodies") or []) if isinstance(x, str)]   # the bodies the worn pieces were cut on (garment3d.js)
        base = d.get("base_file") or ""
        rig = re.sub(r"\.glb$", ".rig.json", base, flags=re.I) if base else ""
        if rig and rig != base and os.path.isfile(os.path.join(CHARS, rig)):
            need.append(rig)    # Rig Studio 3D's joint / weight fix for the base (char3d.js c3dBaseGltf)
        for rel in need:
            if not rel or rel in files:
                continue
            path = os.path.abspath(os.path.join(CHARS, rel))
            if os.path.abspath(path) == os.path.abspath(BODY_GLB):
                continue            # already packed as PB3_BODY
            if not path.startswith(os.path.abspath(CHARS)) or not os.path.isfile(path):
                print("  Character Studio body for %s: missing %s" % (folder, rel))
                continue
            with open(path, "rb") as g:
                files[rel] = base64.b64encode(g.read()).decode("ascii")
        print("V3 body: %s wears its Character Studio 3D character (%s)" % (folder, d.get("base", "?")))
    f.write("window.PB3_C3D={designs:%s,files:{}};\n" % json.dumps(designs, separators=(",", ":"), ensure_ascii=False))
    for rel, data in sorted(files.items()):
        f.write("window.PB3_C3D.files[%s]=\"%s\";\n" % (json.dumps(rel), data))


def write_world():
    """characters/world3d.json (World Studio 3D) -> v3/data/world.gen.js (window.PB3_WORLD; null = defaults).
    The game merges it over its defaults (js/world3d.js), so a missing or partial file is fine."""
    data = None
    if os.path.exists(WORLD_JSON):
        try:
            with open(WORLD_JSON, encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, ValueError) as e:
            print("V3 world: could not read %s (%s) - default planet" % (os.path.relpath(WORLD_JSON, ROOT), e))
    tmp = WORLD_OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("// Generated by v3/tools/build_kits.py from characters/world3d.json - do not edit.\n")
        f.write("window.PB3_WORLD=" + json.dumps(data, separators=(",", ":"), ensure_ascii=False) + ";\n")
    os.replace(tmp, WORLD_OUT)
    print("V3 world: %s" % ("characters/world3d.json" if data is not None else "default planet (no characters/world3d.json yet)"))


def planet_names():
    """The worlds saved in World Studio 3D (characters/planets/*.planet.json): [{file, name}] for Wild world's list."""
    folder, out = os.path.join(CHARS, "planets"), []
    for fn in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        if not fn.lower().endswith(".planet.json"):
            continue
        try:
            with open(os.path.join(folder, fn), encoding="utf-8") as f:
                j = json.load(f)
            if isinstance(j, dict) and isinstance(j.get("cfg"), dict):
                out.append({"file": fn, "name": str(j.get("name") or fn[:-len(".planet.json")])})
        except (OSError, ValueError) as e:
            print("V3 planets: could not read %s (%s)" % (fn, e))
    return out


def write_monsters():
    """characters/monsters3d.json (Monster Studio 3D) -> v3/data/monsters.gen.js (window.PB3_MONSTERS; null = defaults)."""
    data = None
    if os.path.exists(MONSTERS_JSON):
        try:
            with open(MONSTERS_JSON, encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, ValueError) as e:
            print("V3 monsters: could not read %s (%s) - defaults" % (os.path.relpath(MONSTERS_JSON, ROOT), e))
    tmp = MONSTERS_OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("// Generated by v3/tools/build_kits.py from characters/monsters3d.json - do not edit.\n")
        f.write("window.PB3_MONSTERS=" + json.dumps(data, separators=(",", ":"), ensure_ascii=False) + ";\n")
        f.write("window.PB3_PLANETS=" + json.dumps(planet_names(), separators=(",", ":"), ensure_ascii=False) + ";\n")
    os.replace(tmp, MONSTERS_OUT)
    print("V3 monsters: %s" % ("characters/monsters3d.json" if data is not None else "defaults (no characters/monsters3d.json yet)"))

if __name__ == "__main__":
    sys.exit(main())

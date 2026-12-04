"""Unity animation packs (.unitypackage with FBX clips on the UE mannequin skeleton) -> a Rig Forge 3D move pack
(Daniel 2026-12-04: Katana Sword Animation Pack, "convert to be compatible as we did with the dual sword pack").

    python unity_pack.py all    <pack.unitypackage> [Name] [--all] [--check] [--blender path\\to\\blender.exe]
    python unity_pack.py unpack <pack.unitypackage> <folder>

Three steps; the result is the same kind of file as the Dual Sword pack (characters/ual_swordsman/packs/<Name>.glb,
Rig Forge 3D: Move pack -> "Pack · <Name>"):

  1. unpack: a .unitypackage is a tar.gz of <guid>/asset + <guid>/pathname; the .fbx files are written out under
     their Unity paths in v3/tools/umodel/_export/<Name>/fbx/ (gitignored; reused unless --reconvert).
  2. fbx -> .psa: blender/fbx_psa.py (Blender: this Python if it has bpy, else blender.exe from --blender, %BLENDER%
     or PATH) writes one ActorX .psa per combat clip, rest = the pack's model FBX (the first .fbx under a Model /
     Mesh / Character folder, else none).
  3. build: ue_pack.py build (retarget onto the shared body, key poses, combat clips only unless --all).
"""
import glob
import os
import re
import shutil
import subprocess
import sys
import tarfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ue_pack  # noqa: E402

FBX_PSA = os.path.join(HERE, "blender", "fbx_psa.py")


def unpack(pkg, out, everything=False):
    """-> list of written files (relative). Only .fbx files (the Unity-side .anim / .controller / .prefab are
    Unity-only); with everything=False the clips are still all written, the combat filter runs at step 2."""
    os.makedirs(out, exist_ok=True)
    paths, assets = {}, {}
    with tarfile.open(pkg, "r:gz") as t:
        for m in t:
            if not m.isfile():
                continue
            guid, _, leaf = m.name.lstrip("./").partition("/")
            if leaf == "pathname":
                paths[guid] = t.extractfile(m).read().decode("utf-8", "replace").splitlines()[0].strip()
            elif leaf == "asset":
                assets[guid] = m
        written = []
        for guid, p in sorted(paths.items(), key=lambda kv: kv[1].lower()):
            if guid not in assets or not p.lower().endswith(".fbx"):
                continue
            rel = p[len("Assets/"):] if p.startswith("Assets/") else p
            parts = [x for x in rel.replace("\\", "/").split("/") if x not in ("", ".", "..")]
            dst = os.path.join(out, *parts)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with t.extractfile(assets[guid]) as src, open(dst, "wb") as f:
                shutil.copyfileobj(src, f)
            written.append(os.path.join(*parts))
    return written


def find_model(files):
    for f in files:
        if re.search(r"(^|[\\/])(model|models|mesh|meshes|character|characters)[\\/]", f, re.I):
            return f
    return None


def run_blender(args, blender=None):
    try:
        import bpy  # noqa: F401
        cmd = [sys.executable, "-I", FBX_PSA] + args
    except ImportError:
        exe = blender or os.environ.get("BLENDER") or shutil.which("blender")
        if not exe:
            sys.exit("fbx -> psa needs Blender: install it (or pip install bpy) and pass --blender path\\to\\blender.exe")
        cmd = [exe, "-b", "--factory-startup", "-P", FBX_PSA, "--"] + args
    print("running:", " ".join('"%s"' % c if " " in c else c for c in cmd), flush=True)
    if subprocess.call(cmd):
        sys.exit("fbx -> psa failed")


def main(argv):
    if len(argv) < 3 or argv[1] not in ("all", "unpack"):
        sys.exit(__doc__)
    a = argv[2:]
    blender = ue_pack._opt(a, "--blender")
    flags = {x for x in a if x.startswith("--")}
    a = [x for x in a if not x.startswith("--")]
    everything, check, reconvert = "--all" in flags, "--check" in flags, "--reconvert" in flags
    if argv[1] == "unpack":
        print("unpacked %d .fbx files" % len(unpack(a[0], a[1])))
        return
    pkg = a[0]
    name = a[1] if len(a) > 1 else re.sub(r"_v?\d+(\.\d+)*$", "", os.path.splitext(os.path.basename(pkg))[0])
    work = os.path.join(HERE, "umodel", "_export", name)
    fbx, psa = os.path.join(work, "fbx"), os.path.join(work, "psa")
    if reconvert:
        shutil.rmtree(work, ignore_errors=True)
    if not glob.glob(os.path.join(psa, "**", "*.psa"), recursive=True):
        files = unpack(pkg, fbx)
        model = find_model(files)
        print("unpacked %d .fbx files; rest skeleton: %s" % (len(files), model or "none (each clip's own rest)"))
        args = [fbx, psa] + (["--model", os.path.join(fbx, model)] if model else []) + (["--all"] if everything else [])
        run_blender(args, blender)
    else:
        print("reusing %s (--reconvert to unpack again)" % psa)
    # fbx_psa.py writes Blender quaternions (Hamilton, child local to parent): no detection needed
    ue_pack.build(psa, name, everything=everything, check=check, conv=(False, False), pack_set="Unity pack")


if __name__ == "__main__":
    main(sys.argv)

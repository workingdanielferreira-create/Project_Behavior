"""
Project Behavior V3 - updater
Double-click v3\\update_v3.bat (or "Update V3.bat" in the game folder).  It:

  1. asks GitHub for the newest commit on main (no caching) and prints it,
  2. asks GitHub for that commit's file list (one API call: every file's
     git blob hash) and compares it with your copy, then downloads ONLY the
     files that differ, several at a time, each pinned to the commit
     (raw.githubusercontent.com) and checked against its hash.  Your files'
     hashes are cached in .update_v3_cache.json (by size + modified time),
     so an update with nothing new takes seconds.  If the file list can't
     be had, it falls back to the old way: the whole commit as one zip
     (~400 MB, slow),
  3. writes only the V3 parts that differ from your copy, checking each file
     after writing:
       - v3/                 the 3D game + Rig Forge 3D (v3/tools/rigforge3d.html) + FX Studio 3D
                             (v3/tools/fxstudio3d.html) + World Studio 3D (v3/tools/worldstudio3d.html)
       - Rig Forge 3D.bat    the Rig Forge 3D launcher
       - FX Studio 3D.bat    the FX Studio 3D launcher
       - World Studio 3D.bat the World Studio 3D launcher (the little planet's settings)
       - Rig Studio 3D.bat, Character Studio 3D.bat, Weight Studio 3D.bat, Face Studio 3D.bat, Interaction Studio 3D.bat,
         Monster Studio 3D.bat, Asset Studio 3D.bat, Asset Review 3D.bat  their launchers
       - Update V3.bat       this updater's launcher in the game folder
       - tools/fx/studio/    FX Studio's runtime (V3 plays every FX with it)
       - characters/         the characters V3 packs into its kits
     The 2D game files are left alone (update_latest.bat updates those),
  4. keeps your own edits to characters/ files, e.g. a .glb you saved from
     Rig Forge 3D (same rule and the same .sync_state.json record as
     update_latest.py / update_game.py),
  5. then asks what to open: 1 = V3 game, 2 = Rig Forge 3D, 3 = FX Studio 3D, 4 = World Studio 3D,
     Enter = nothing.

The commit it installed is saved in .last_update_v3.json in the game folder.
No token needed (the repo is public); a GITHUB_TOKEN env var or .gh_token
file is used for the one API call if present.
"""
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
import urllib.error
import urllib.request
import zipfile

REPO = "workingdanielferreira-create/Project_Behavior"
BRANCH = "main"
TOOLS = os.path.dirname(os.path.abspath(__file__))
V3 = os.path.dirname(TOOLS)
ROOT = os.path.dirname(V3)
SYNC_STATE = os.path.join(ROOT, ".sync_state.json")
LAST_UPDATE = os.path.join(ROOT, ".last_update_v3.json")
HASH_CACHE = os.path.join(ROOT, ".update_v3_cache.json")
WORKERS = 8          # files downloaded at once
UA = "Project_Behavior-update_v3"

# What the V3 updater writes (repo paths).  Folders end in "/".
V3_PATHS = (
    "v3/",
    "Rig Forge 3D.bat",
    "FX Studio 3D.bat",
    "World Studio 3D.bat",
    "Rig Studio 3D.bat",
    "Character Studio 3D.bat",
    "Weight Studio 3D.bat",
    "Face Studio 3D.bat",
    "Interaction Studio 3D.bat",
    "Monster Studio 3D.bat",
    "Asset Studio 3D.bat",
    "Asset Review 3D.bat",
    "Update V3.bat",
    "Import UE Pack.bat",
    "Import Unity Pack.bat",
    "tools/fx/studio/",
    "characters/",
    ".gitignore",        # + upload_game.py: what must never be uploaded (the Local pack)
    "upload_game.py",
)
RIGFORGE3D = ("v3/tools/rigforge3d.html", "v3/js/fxsafe.js", "v3/js/livesync.js", "v3/js/editin.js", "v3/js/groundcheck.js", "v3/lib/", "Rig Forge 3D.bat")
FXSTUDIO3D = ("v3/tools/fxstudio3d.html", "v3/js/fx3d.js", "v3/js/drawpath.js", "v3/js/pathedit.js", "v3/js/eblade3d.js", "v3/js/cleave3d.js", "v3/js/flame3d.js", "v3/js/fxsafe.js", "v3/js/livesync.js", "v3/js/editin.js", "v3/js/groundcheck.js", "v3/lib/", "FX Studio 3D.bat")
WORLDSTUDIO3D = ("v3/tools/worldstudio3d.html", "v3/js/world3d.js", "v3/js/cave3d.js", "v3/js/cover3d.js", "v3/js/worldpaint.js", "v3/js/groundpaint.js", "v3/js/fence3d.js", "v3/js/flow3d.js", "v3/js/fill3d.js", "v3/js/growth3d.js", "v3/js/landscape.js", "v3/js/placement.js", "v3/js/regions.js", "v3/js/planetpresets.js", "v3/js/envkits.js", "v3/assets/env/", "v3/js/cleave3d.js", "World Studio 3D.bat")
# Never written: local-only files (also gitignored, listed here to be safe).
GENERATED = re.compile(r"characters/ual_swordsman/(ual_moves(_drafts)?|paragon/[^/]+|packs/[^/]+)\.glb$")
SKIP = ("v3/.window-profile/", "v3/tools/umodel/", "v3/data/kits.gen.js", "v3/data/world.gen.js", "v3/data/review.gen.js",
        "v3/data/review_hash.cache.json", "characters/live_view.json",
        "characters/_baked/")


# ---------------------------------------------------------------- helpers
def _token():
    tok = os.environ.get("GITHUB_TOKEN", "").strip()
    if tok:
        return tok
    p = os.path.join(ROOT, ".gh_token")
    if os.path.exists(p):
        try:
            with open(p, "r", encoding="utf-8-sig") as f:
                return f.read().strip()
        except OSError:
            pass
    return ""


def _get(url, timeout=60, api=False, use_token=True):
    headers = {"User-Agent": UA, "Cache-Control": "no-cache", "Pragma": "no-cache"}
    if api:
        headers["Accept"] = "application/vnd.github+json"
        tok = _token() if use_token else ""
        if tok:
            headers["Authorization"] = "token " + tok
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        if api and use_token and e.code == 401:
            print("NOTE: GitHub rejected your token (401); continuing without it.\n")
            return _get(url, timeout, api, use_token=False)
        raise


def _blob_sha(content):
    h = hashlib.sha1()
    h.update(b"blob %d\0" % len(content))
    h.update(content)
    return h.hexdigest()


def _local_sha(path):
    try:
        with open(path, "rb") as f:
            return _blob_sha(f.read())
    except OSError:
        return None


class _HashCache:
    """Local file -> git blob hash, reused while the file's size + modified time are unchanged."""

    def __init__(self):
        self.data = _load_json(HASH_CACHE) if os.path.exists(HASH_CACHE) else {}

    def sha(self, rel, path):
        try:
            st = os.stat(path)
        except OSError:
            return None
        rec = self.data.get(rel)
        if rec and rec[0] == st.st_size and rec[1] == st.st_mtime_ns:
            return rec[2]
        sha = _local_sha(path)
        if sha is not None:
            self.data[rel] = [st.st_size, st.st_mtime_ns, sha]
        return sha

    def save(self):
        _save_json(HASH_CACHE, self.data)


def _load_json(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _save_json(path, data):
    try:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=1)
    except OSError:
        pass


def _matches(rel, paths):
    return any(rel == p or (p.endswith("/") and rel.startswith(p)) for p in paths)


def _wanted(rel):
    if "__pycache__" in rel.split("/") or rel.endswith((".pyc", ".pyo")):
        return False
    return _matches(rel, V3_PATHS) and not _matches(rel, SKIP)


# ---------------------------------------------------------------- steps
def latest_commit():
    """(sha, first line of message, date) of the newest commit on main."""
    data = json.loads(_get(f"https://api.github.com/repos/{REPO}/commits/{BRANCH}", api=True).decode())
    msg = (data.get("commit", {}).get("message") or "").splitlines()
    date = data.get("commit", {}).get("committer", {}).get("date", "")
    return data["sha"], (msg[0] if msg else ""), date


def remote_tree(ref):
    """{repo path: (blob sha, size)} of every file in commit ref, or None if GitHub won't say."""
    data = json.loads(_get(f"https://api.github.com/repos/{REPO}/git/trees/{ref}?recursive=1", api=True).decode())
    if data.get("truncated"):
        return None
    return {e["path"]: (e["sha"], e.get("size", 0)) for e in data.get("tree", []) if e.get("type") == "blob"}


def _raw(ref, rel):
    url = f"https://raw.githubusercontent.com/{REPO}/{ref}/" + urllib.parse.quote(rel)
    for attempt in range(3):
        try:
            return _get(url, timeout=300)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


def _write(rel, content, sha):
    """Write content to rel (via a temp file), check it; returns None or an error text."""
    path = os.path.join(ROOT, *rel.split("/"))
    tmp = path + ".v3update.tmp"
    try:
        os.makedirs(os.path.dirname(path) or ROOT, exist_ok=True)
        with open(tmp, "wb") as f:
            f.write(content)
        try:
            os.replace(tmp, path)
        except OSError:
            # Windows can refuse to replace a file another program holds: write over it in place.
            os.remove(tmp)
            with open(path, "wb") as f:
                f.write(content)
    except OSError as e:
        try:
            os.remove(tmp)
        except OSError:
            pass
        return str(e)
    if _local_sha(path) != sha:
        return "written but did not match after writing"
    return None


def _keep_copy(rel, state):
    """Before a characters/ file is overwritten: if this PC's copy was never recorded by an update (so the updater can't
    tell your own edit from an old download), copy it into <folder>/_backups/<name>.<date-time><ext> first, the same
    place and name Rig Forge 3D / FX Studio 3D use, so Rig Forge's "Load previous versions" can bring it back."""
    if not rel.startswith("characters/") or state.get(rel) is not None:
        return
    path = os.path.join(ROOT, *rel.split("/"))
    if not os.path.isfile(path):
        return
    try:
        folder, name = os.path.split(path)
        stem, ext = os.path.splitext(name)
        t = time.time()
        stamp = time.strftime("%Y%m%d-%H%M%S", time.localtime(t)) + "-%03d" % int((t % 1) * 1000)
        os.makedirs(os.path.join(folder, "_backups"), exist_ok=True)
        with open(path, "rb") as f:
            data = f.read()
        with open(os.path.join(folder, "_backups", stem + "." + stamp + ext), "wb") as f:
            f.write(data)
    except OSError:
        pass


def _plan(entries, state, cache):
    """entries: [(rel, sha)].  Returns (todo [(rel, sha)], kept) and records matching characters/ files."""
    todo, kept = [], []
    for rel, sha in entries:
        path = os.path.join(ROOT, *rel.split("/"))
        local = cache.sha(rel, path)
        if local == sha:
            if rel.startswith("characters/"):
                state[rel] = sha
            continue
        # A characters/ file changed on this PC since the last update: keep it. Generated move packs
        # (ual_moves*.glb, built by move_library.py) are never edited by hand: always take the new one.
        if rel.startswith("characters/") and local is not None and not GENERATED.search(rel):
            rec = state.get(rel)
            if rec is not None and rec != local:
                kept.append(rel)
                continue
        todo.append((rel, sha))
    return todo, kept


def apply_tree(ref, tree):
    """Download + write only the V3 files that differ; returns (changed, kept, failed, total)."""
    state = _load_json(SYNC_STATE)
    cache = _HashCache()
    entries = [(rel, sha) for rel, (sha, _) in sorted(tree.items()) if _wanted(rel)]
    todo, kept = _plan(entries, state, cache)
    size = sum(tree[rel][1] for rel, _ in todo)
    changed, failed = [], []
    if todo:
        print(f"{len(todo)} file(s) to download ({size / 1e6:.1f} MB)...")
    done_bytes = 0
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        jobs = {pool.submit(_raw, ref, rel): (rel, sha) for rel, sha in todo}
        for n, job in enumerate(as_completed(jobs), 1):
            rel, sha = jobs[job]
            try:
                content = job.result()
            except Exception as e:
                failed.append(f"{rel} (download failed: {e})")
                continue
            if _blob_sha(content) != sha:
                failed.append(f"{rel} (downloaded copy did not match GitHub's hash)")
                continue
            _keep_copy(rel, state)
            err = _write(rel, content, sha)
            if err:
                failed.append(f"{rel} ({err})")
                continue
            changed.append(rel)
            cache.sha(rel, os.path.join(ROOT, *rel.split("/")))
            if rel.startswith("characters/"):
                state[rel] = sha
            done_bytes += tree[rel][1]
            if len(todo) > 20 and (n % 25 == 0 or n == len(todo)):
                print(f"  {n}/{len(todo)} files, {done_bytes / 1e6:.1f}/{size / 1e6:.1f} MB")
    changed.sort()
    _save_json(SYNC_STATE, state)
    cache.save()
    return changed, kept, failed, len(entries)


def download_zip(ref):
    print(f"Downloading {ref[:12]} as one zip (this can take a minute)...")
    data = _get(f"https://codeload.github.com/{REPO}/zip/{ref}", timeout=600)
    print(f"Downloaded {len(data) / 1e6:.1f} MB.\n")
    return zipfile.ZipFile(io.BytesIO(data))


def apply_zip(z):
    """Fallback: write every V3 file in the zip that differs; returns (changed, kept, failed, total)."""
    state = _load_json(SYNC_STATE)
    cache = _HashCache()
    infos = {}
    entries = []
    for info in z.infolist():
        if info.is_dir():
            continue
        parts = info.filename.split("/", 1)   # strip "<repo>-<ref>/"
        if len(parts) < 2 or not parts[1] or not _wanted(parts[1]):
            continue
        content = z.read(info)
        infos[parts[1]] = content
        entries.append((parts[1], _blob_sha(content)))
    todo, kept = _plan(entries, state, cache)
    changed, failed = [], []
    for rel, sha in todo:
        _keep_copy(rel, state)
        err = _write(rel, infos[rel], sha)
        if err:
            failed.append(f"{rel} ({err})")
            continue
        changed.append(rel)
        cache.sha(rel, os.path.join(ROOT, *rel.split("/")))
        if rel.startswith("characters/"):
            state[rel] = sha
    _save_json(SYNC_STATE, state)
    cache.save()
    return changed, kept, failed, len(entries)


def _open_bat(name):
    path = os.path.join(ROOT, *name.split("/"))
    if not os.path.exists(path):
        print(f"Could not find {name}.")
        return
    if os.name == "nt":
        os.startfile(path)                    # runs the .bat in its own window
    else:
        subprocess.Popen(["sh", path], cwd=os.path.dirname(path))


def ask_launch():
    print("\nOpen now?  1 = V3 game   2 = Rig Forge 3D   3 = FX Studio 3D   4 = World Studio 3D   Enter = nothing")
    try:
        pick = input("> ").strip()
    except EOFError:
        pick = ""
    if pick == "1":
        _open_bat("v3/run_v3.bat")
        print("V3 game opening.")
    elif pick == "2":
        _open_bat("Rig Forge 3D.bat")
        print("Rig Forge 3D opening.")
    elif pick == "3":
        _open_bat("FX Studio 3D.bat")
        print("FX Studio 3D opening.")
    elif pick == "4":
        _open_bat("World Studio 3D.bat")
        print("World Studio 3D opening.")


def main():
    print("Project Behavior V3 updater\n")
    prev = _load_json(LAST_UPDATE).get("sha", "")
    try:
        sha, msg, date = latest_commit()
        print(f"Latest on GitHub: {sha[:7]}  {date}\n  \"{msg}\"\n")
    except Exception as e:
        # API refused (rate limit / outage): the branch zip still works.
        print(f"Could not ask GitHub for the latest commit ({e}).\n"
              f"Falling back to the '{BRANCH}' branch zip.\n")
        sha, msg, date = BRANCH, "", ""
    if prev:
        print(f"Last installed by this updater: {prev[:7]}\n")

    t0 = time.time()
    result = None
    if sha != BRANCH:
        try:
            tree = remote_tree(sha)
            if tree is None:
                print("GitHub's file list came back incomplete; using the full zip instead.\n")
            else:
                result = apply_tree(sha, tree)
                if result[2] and len(result[2]) > 20:
                    # Many downloads failed (network trouble): the one-zip route may get through.
                    print(f"{len(result[2])} downloads failed; trying the full zip instead.\n")
                    result = None
        except Exception as e:
            print(f"Could not get the file list from GitHub ({e}); using the full zip instead.\n")
            result = None
    if result is None:
        try:
            z = download_zip(sha)
        except Exception as e:
            print(f"Download failed ({e}). Your current V3 files are unchanged.")
            ask_launch()
            return
        with z:
            result = apply_zip(z)
    changed, kept, failed, total = result

    print(f"Checked {total} V3 files.")
    if changed:
        print(f"Updated {len(changed)} file(s):")
        for f in changed:
            print(f"  - {f}")
    else:
        print("Everything already matched the latest version.")
    if kept:
        print("Kept your local character edits (not overwritten):")
        for f in kept:
            print(f"  - {f}")
    if failed:
        print("FAILED:")
        for f in failed:
            print(f"  - {f}")
    if any(_matches(f, RIGFORGE3D) for f in changed):
        print("\nRig Forge 3D updated: if it is open, close it and open it again.")
    if any(_matches(f, FXSTUDIO3D) for f in changed) or any(f.startswith("tools/fx/studio/") for f in changed):
        print("FX Studio 3D updated: if it is open, press Ctrl+F5 in it.")
    if any(_matches(f, WORLDSTUDIO3D) for f in changed):
        print("World Studio 3D updated: if it is open, press Ctrl+F5 in it.")
    if any(f.startswith("tools/fx/studio/") for f in changed):
        print("FX Studio files changed: if FX Studio is open, press Ctrl+F5 in it.")
    if any(f.startswith("v3/") for f in changed):
        print("V3 game files changed: if the V3 window is open, press Ctrl+F5 in it (or reopen it).")
    if sha != BRANCH and not failed:
        _save_json(LAST_UPDATE, {"sha": sha, "message": msg, "date": date})
    print(f"\nDone in {time.time() - t0:.0f} s.")

    ask_launch()


if __name__ == "__main__":
    main()

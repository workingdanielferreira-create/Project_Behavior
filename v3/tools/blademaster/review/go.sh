#!/bin/bash
# Blademaster review loop: rebuild the glb from the packs, audit, render the whole string (side | 3/4) as a GIF at
# half speed + a sheet of the hit / swap frames.   bash v3/tools/blademaster/review/go.sh <tag> [action,action,...]
# (default: the normal string; e.g. attack_normal_5,attack_special_greatsword for a special)   (out/ is gitignored)
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../../.."
cd "$ROOT" && python3 v3/tools/anim_audit.py characters/blademaster/blademaster.glb | sed -n '/-- all clips/,$p' | grep -v " 0/"
cd "$HERE" && mkdir -p out && python3 build_preview.py $2 | tail -1
rm -rf out/m && node shoot.js 0.05 out/m side,q34 && python3 compose.py "out/string_${1:-v1}.gif" "out/string_${1:-v1}_sheet.png"

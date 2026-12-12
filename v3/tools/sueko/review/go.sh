#!/bin/bash
# Review loop for a Sueko clip: bash v3/tools/sueko/review/go.sh <clip> <tag>
# regenerates the clip (gen_sueko.py), audits it, renders with Puck's review tools (full mesh, side / 3/4 / front)
# and writes v3/tools/sueko/review/out/<clip>_keys_<tag>.gif (each key 1.1 s), <clip>_motion_<tag>.gif and
# <clip>_sheet_<tag>.png. Needs node + playwright (pre-installed in cloud sessions). out/ is gitignored.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../../.."; PR="$ROOT/v3/tools/puck/review"
cd "$ROOT" && python3 v3/tools/sueko/gen_sueko.py "$1" >/dev/null && python3 v3/tools/anim3d.py Sueko --check --clips "$1" | grep -v " 0/" | grep -v "note:" | tail -12
cd "$PR" && mkdir -p out && python3 build_preview.py Sueko "$1" | grep -v "note:" || true
mkdir -p "$HERE/out"
python3 - "$1" "$HERE/out" <<'PY'
import json, sys
spec = json.load(open('../../../../characters/Sueko/Sueko.anim3d.json'))['clips'][sys.argv[1]]
ks = [k['t'] for k in spec['keys']]; L = spec['length']
json.dump({'times': ks, 'views': ['side', 'q34', 'front'], 'labels': [k.get('label', '') for k in spec['keys']], 'ms': 1100}, open(sys.argv[2] + '/keys.json', 'w'))
n = int(round(L * 30)); json.dump({'times': [i / 30 for i in range(n + 1)], 'views': ['side', 'q34'], 'ms': 66}, open(sys.argv[2] + '/motion.json', 'w'))
PY
rm -rf "$HERE/out/k" "$HERE/out/m"; node shoot.js "$HERE/out/keys.json" "$HERE/out/k" >/dev/null && node shoot.js "$HERE/out/motion.json" "$HERE/out/m" >/dev/null
cd "$HERE" && python3 compose.py "$1" "out/$1_keys_$2.gif" out/keys.json out/k "out/$1_sheet_$2.png" && python3 compose.py "$1" "out/$1_motion_$2.gif" out/motion.json out/m

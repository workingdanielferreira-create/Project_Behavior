#!/bin/bash
# Review a pack-built Sueko clip: bash v3/tools/sueko/packs/review.sh <clip> <tag>
# -> v3/tools/sueko/review/out/<clip>_pack_<tag>.gif (side / 3/4 / front, 15 fps) + _sheet_ png. Uses Puck's renderer.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../../.."; PR="$ROOT/v3/tools/puck/review"; OUT="$HERE/../review/out"
mkdir -p "$PR/out" "$OUT"
cd "$ROOT" && python3 v3/tools/sueko/gen_sueko_packs.py "$1" --preview "$PR/out/prev.glb" | tr -d '\n ' ; echo
python3 - "$1" "$PR/out" "$OUT" <<'PY'
import sys, json, base64, struct
clip, d, out = sys.argv[1:]
g = open(d + '/prev.glb', 'rb').read(); n = struct.unpack('<I', g[12:16])[0]; j = json.loads(g[20:20 + n])
L = max(j['accessors'][s['input']]['max'][0] for a in j['animations'] for s in a['samplers'])
open(d + '/preview.js', 'w').write('window.GLB="%s";window.CLIP="%s";window.LEN=%f;' % (base64.b64encode(g).decode(), clip, L))
k = int(round(L * 15)); json.dump({'times': [i / 15 for i in range(k + 1)], 'views': ['side', 'q34', 'front'], 'ms': 133}, open(out + '/motion.json', 'w'))
PY
rm -rf "$OUT/m"; cd "$PR" && node shoot.js "$OUT/motion.json" "$OUT/m" >/dev/null
cd "$HERE/../review" && python3 compose.py "$1" "out/$1_pack_$2.gif" out/motion.json out/m >/dev/null
python3 - "$1" "$2" <<'PY'
import sys, json
from PIL import Image, ImageDraw
c, tag = sys.argv[1:]
T = json.load(open("out/motion.json"))["times"]; n = len(T); idx = sorted(set(round(i * (n - 1) / 9) for i in range(10)))
S = Image.new("RGB", (260 * len(idx), 560), "white"); d = ImageDraw.Draw(S)
for k, i in enumerate(idx):
    for r, v in enumerate(("side", "q34")):
        S.paste(Image.open("out/m/%d_%s.png" % (i, v)).crop((70, 20, 450, 540)).resize((254, 274)), (260 * k, 280 * r + 6))
    d.text((260 * k + 6, 0), "%.2fs" % T[i], fill="red")
S.save("out/%s_packsheet_%s.png" % (c, tag)); print("sheet", c)
PY

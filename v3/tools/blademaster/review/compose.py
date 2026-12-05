"""out/m/meta.json frames -> labelled GIF (views side by side) + a contact sheet PNG of the hits and swaps."""
import json, sys
from PIL import Image, ImageDraw
sys.path.insert(0, "out")
pv = open("out/preview.js").read()
def var(n):
    a = pv.index("window.%s=" % n) + len("window.%s=" % n); return json.loads(pv[a:pv.index(";window.", a) if ";window." in pv[a:] else pv.rindex(";")])
BOUNDS, HITS = var("BOUNDS"), var("HITS")
COL = {"katana": (0, 184, 212), "nodachi": (224, 0, 106), "greatsword": (255, 143, 0)}
meta = json.load(open("out/m/meta.json"))
gif_out, sheet_out = sys.argv[1], sys.argv[2]
frames, picks = [], []
for row in meta:
    ims = [Image.open(f).convert("RGB") for f in row["files"]]
    w = sum(i.width for i in ims); h = ims[0].height + 34
    f = Image.new("RGB", (w, h), "white"); x = 0
    for i in ims: f.paste(i, (x, 34)); x += i.width
    d = ImageDraw.Draw(f); t = row["t"]
    act = next((b[0] for b in BOUNDS if b[1] - 1e-6 <= t <= b[2] + 1e-6), "")
    hit = any(abs(t - h_) < 0.026 for h_ in HITS)
    d.rectangle([0, 0, w, 33], fill=COL.get(row["w"], (90, 90, 90)))
    d.text((10, 10), "%5.2fs  %s  [%s]%s" % (t, act, row["w"], "   HIT" if hit else ""), fill="white")
    frames.append(f)
    if hit or len(frames) == 1 or meta[len(frames) - 2]["w"] != row["w"]:
        picks.append(f)
picks.append(frames[-1])
frames[0].save(gif_out, save_all=True, append_images=frames[1:], duration=int(round(meta[1]["t"] * 1000 * 2)), loop=0)
cols = 2; tw, th = frames[0].width // 2, frames[0].height // 2
s = Image.new("RGB", (tw * cols, th * ((len(picks) + cols - 1) // cols)), "white")
for i, f in enumerate(picks): s.paste(f.resize((tw, th)), ((i % cols) * tw, (i // cols) * th))
s.save(sheet_out)
print(gif_out, len(frames), "frames;", sheet_out, len(picks), "stills")

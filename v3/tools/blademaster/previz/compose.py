"""out/<v>_f -> out/<v>.gif: the two views side by side, a caption bar (phase + weapon), real time, hit-stops held."""
import json, sys
from PIL import Image, ImageDraw, ImageFont
v = sys.argv[1]
D = json.load(open("out/%s_f/meta.json" % v)); M, rows = D["M"], D["rows"]
COL = {"katana": (41, 240, 255), "nodachi": (255, 46, 136), "greatsword": (255, 170, 26), "": (200, 200, 210)}
try:
    F1 = ImageFont.truetype("DejaVuSans-Bold.ttf", 17); F2 = ImageFont.truetype("DejaVuSans.ttf", 15)
except OSError:
    F1 = F2 = ImageFont.load_default()
step = rows[1]["t"] - rows[0]["t"]
frames, durs = [], []
for row in rows:
    ims = [Image.open(f).convert("RGB") for f in row["files"]]
    ims[1] = ims[1].resize((ims[1].width * 2 // 3, ims[1].height * 2 // 3))
    w = ims[0].width + ims[1].width; h = ims[0].height + 46
    f = Image.new("RGB", (w, h), (12, 14, 20))
    f.paste(ims[0], (0, 46)); f.paste(ims[1], (ims[0].width, 46))
    d = ImageDraw.Draw(f); lab, wp = row["lab"]
    d.rectangle([0, 0, w, 45], fill=(20, 23, 32)); d.rectangle([0, 42, w, 45], fill=COL.get(wp or "", (200, 200, 210)))
    d.text((12, 4), M["title"], fill="white", font=F1)
    d.text((12, 23), "%5.2fs  %s" % (row["t"], lab), fill=COL.get(wp or "", (220, 220, 230)), font=F2)
    d.text((ims[0].width + 8, 52), "side", fill=(150, 160, 180), font=F2)
    # timeline: weapon in hand per phase, hits, now
    x0, y0, tw = ims[0].width + 14, 46 + ims[1].height + 18, ims[1].width - 28
    L = rows[-1]["t"]; X = lambda t: x0 + tw * t / L
    d.text((x0, y0), "timeline  (ticks = strikes)", fill=(150, 160, 180), font=F2)
    prev = None
    for r2 in rows:
        c = COL.get(r2["lab"][1] or "", (90, 90, 100)); d.rectangle([X(r2["t"]), y0 + 24, X(r2["t"] + step) + 1, y0 + 38], fill=c)
    for h_, _ in M["hits"]:
        d.line([X(h_), y0 + 40, X(h_), y0 + 50], fill="white", width=2)
    d.polygon([(X(row["t"]) - 6, y0 + 62), (X(row["t"]) + 6, y0 + 62), (X(row["t"]), y0 + 52)], fill="white")
    yy = y0 + 72
    seen = []
    for r2 in rows:
        if r2["lab"][0] not in seen: seen.append(r2["lab"][0])
    cur = lab
    for nm in seen[max(0, seen.index(cur) - 2):seen.index(cur) + 4]:
        d.text((x0, yy), ("> " if nm == cur else "   ") + nm[:44], fill="white" if nm == cur else (120, 128, 145), font=F2); yy += 19
    if row is rows[-1] or row["t"] > L - 1.2:
        d.text((x0, yy + 6), "END: " + M["ending"][:46], fill=(255, 220, 140), font=F2)
        if len(M["ending"]) > 46: d.text((x0 + 44, yy + 25), M["ending"][46:92], fill=(255, 220, 140), font=F2)
    frames.append(f); dur = step
    for st, ln in M["stops"]:
        if st <= row["t"] < st + step:
            dur += ln
    durs.append(int(round(dur * 1000)))
durs[-1] += 1500
frames = [f.quantize(colors=128, method=Image.Quantize.FASTOCTREE) for f in frames]
frames[0].save("out/%s.gif" % v, save_all=True, append_images=frames[1:], duration=durs, loop=0, optimize=True)
print("out/%s.gif" % v, len(frames), "frames", round(sum(durs) / 1000, 1), "s")

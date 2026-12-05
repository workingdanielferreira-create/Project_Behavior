import sys
from PIL import Image
v, n0, n1, st = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
g = Image.open("out/%s.gif" % v); fr = []
i = 0
try:
    while True:
        g.seek(i)
        if n0 <= i < n1 and (i - n0) % st == 0: fr.append(g.convert("RGB").resize((g.width // 2, g.height // 2)))
        i += 1
except EOFError: pass
c = 3; w, h = fr[0].size; s = Image.new("RGB", (w * c, h * ((len(fr) + c - 1) // c)))
for k, f in enumerate(fr): s.paste(f, ((k % c) * w, (k // c) * h))
s.save("out/%s_sheet_%d.png" % (v, n0)); print("out/%s_sheet_%d.png" % (v, n0), len(fr))

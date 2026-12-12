"""compose.py clip out.gif times.json frames_dir [sheet.png]: the views side by side, labelled -> GIF (+ a contact sheet)."""
import sys, json
from PIL import Image, ImageDraw, ImageFont
clip, out, tf, fd = sys.argv[1:5]
T = json.load(open(tf))
try: F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18)
except Exception: F = None
NAMES = {'side': 'side (target ->)', 'q34': '3/4 front', 'front': 'front'}
ims = []
for i, t in enumerate(T['times']):
    panel = Image.new('RGB', (520 * len(T['views']), 600), 'white')
    for k, v in enumerate(T['views']):
        panel.paste(Image.open('%s/%d_%s.png' % (fd, i, v)), (520 * k, 40))
    dr = ImageDraw.Draw(panel)
    dr.text((10, 8), '%s   t=%.3fs   %s' % (clip, t, T['labels'][i] if T.get('labels') else ''), fill='black', font=F)
    for k, v in enumerate(T['views']):
        dr.text((10 + 520 * k, 575), NAMES[v], fill='#555', font=F)
    ims.append(panel)
ims[0].save(out, save_all=True, append_images=ims[1:], duration=T.get('ms', 900), loop=0)
if len(sys.argv) > 5:
    w, h = ims[0].size; sc = 0.5; cols = 2; rows = (len(ims) + 1) // 2
    s = Image.new('RGB', (int(w * sc) * cols, int(h * sc) * rows), 'white')
    for i, im in enumerate(ims): s.paste(im.resize((int(w * sc), int(h * sc))), ((i % cols) * int(w * sc), (i // cols) * int(h * sc)))
    s.save(sys.argv[5])
print(out, len(ims))

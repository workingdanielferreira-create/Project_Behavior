"""v3/tools/assets_fx.py — pack the CC0 FX downloads into v3/assets/fx (flipbooks + index.json). See v3/assets/fx/CREDITS.md.
Usage: python assets_fx.py <unzipped OGA packs dir> <OGA loose-file download dir> <v3/assets/fx>"""
import glob, json, math, os, re, shutil, sys
from PIL import Image
X, D, F = sys.argv[1:4]
def nkey(p): return [int(t) if t.isdigit() else t for t in re.split(r'(\d+)', os.path.basename(p))]
index = {}
def flip(pack, name, frames, cell_max=256):
    frames = sorted(frames, key=nkey); ims = [Image.open(f).convert('RGBA') for f in frames]
    w = max(i.width for i in ims); h = max(i.height for i in ims)
    s = min(1.0, cell_max / max(w, h)); cw, ch = max(1, round(w * s)), max(1, round(h * s))
    n = len(ims); cols = math.ceil(math.sqrt(n)); rows = math.ceil(n / cols)
    sheet = Image.new('RGBA', (cols * cw, rows * ch), (0, 0, 0, 0))
    for k, im in enumerate(ims):
        if s < 1: im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
        sheet.paste(im, ((k % cols) * cw + (cw - im.width) // 2, (k // cols) * ch + (ch - im.height) // 2))
    d = os.path.join(F, pack); os.makedirs(d, exist_ok=True)
    fn = re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_') + '.png'
    sheet.save(os.path.join(d, fn), optimize=True)
    index.setdefault(pack, {})[fn] = {'type': 'flipbook', 'frames': n, 'cols': cols, 'rows': rows, 'frame_w': cw, 'frame_h': ch}
def still(pack, src, name=None, cap=1024):
    im = Image.open(src).convert('RGBA')
    if max(im.size) > cap: im.thumbnail((cap, cap), Image.LANCZOS)
    d = os.path.join(F, pack); os.makedirs(d, exist_ok=True)
    fn = re.sub(r'[^a-z0-9]+', '_', (name or os.path.splitext(os.path.basename(src))[0]).lower()).strip('_') + '.png'
    im.save(os.path.join(d, fn), optimize=True); index.setdefault(pack, {})[fn] = {'type': 'still', 'w': im.width, 'h': im.height}
# 1. Slash Effect Collection (MetaShinryu): single white slash shapes, tintable
for f in glob.glob(X + '/Slash_Effect_Collection/*/Small/small_*.png'): still('oga_slashes', f)
for f in glob.glob(X + '/Slash_Effect_Collection/*/Big/*.png') + glob.glob(X + '/Slash_Effect_Collection/*/Huge/*.png'):
    if 'Sheet' not in f: still('oga_slashes', f, 'big_' + os.path.splitext(os.path.basename(f))[0])
# 2. Weapon Slash - Effect (Cethiel): 4 styles x 5 swings
E = X + '/Everything_0'
for style in sorted(os.listdir(E)):
    p = os.path.join(E, style)
    if not os.path.isdir(p): continue
    for sw in sorted(os.listdir(p)):
        fr = glob.glob(os.path.join(p, sw, '*.png'))
        if fr: flip('oga_weapon_slash', f'{style}_{sw}', fr)
# 3. Earth Impact (Cethiel)
for sw in sorted(os.listdir(X + '/Earth_Impact_-_Magic_Effect')):
    fr = glob.glob(os.path.join(X, 'Earth_Impact_-_Magic_Effect', sw, '*.png'))
    if len(fr) > 1: flip('oga_earth_impact', f'earth_impact_{sw}', fr)
# 4. Blue Ring Explosion (Grahhhhh)
flip('oga_blue_ring', 'blue_ring_explosion', glob.glob(X + '/Blue_Ring_Explosion/*.png'), 200)
# 5. Plasma Electric (Reactorcore)
for d in sorted(glob.glob(X + '/rc_art_-_plasma_electric_animations/*/Sprites/*/')):
    flip('oga_plasma_electric', os.path.basename(d.rstrip('/')), glob.glob(d + '*.png'))
# 6. Blender volumetric effects (rubberduck): 20 sequences
for d in sorted(glob.glob(X + '/blender-volumetric-particles-effects/effect-images/*/*/')):
    a, b = d.rstrip('/').split('/')[-2:]
    flip('oga_volumetric', f'{a}_{b.replace("+", "_and_")}', glob.glob(d + '*.png'), 192)
# 7. Summoning circles (Luke.RUSTLTD, City Building Game Art) + charge (VSG) + explosion atlas (TheJosh)
for f in glob.glob(X + '/summoning_circles/*.png'): still('oga_magic_circles', f, cap=1024)
for f in glob.glob(X + '/SummoningCircle/SummoningCircle/*.PNG'): still('oga_magic_circles', f, 'summoning_circle_cbk', cap=1024)
for f in ['fx_0_0.png', 'fx_1.png']: still('oga_charge', os.path.join(D, f), 'charge_' + f.split('_')[1].split('.')[0])
still('oga_explosion_atlas', os.path.join(D, 'explosion_atlas_512x512.png'), 'explosion_atlas')
for pack, items in index.items():
    json.dump(items, open(os.path.join(F, pack, 'index.json'), 'w'), indent=1, sort_keys=True)
    print(pack, len(items))

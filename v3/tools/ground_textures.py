"""Ground pictures for the Asset painter's Paths & ground brushes (Mr D 2026-12-27: "the art of a great texture paint is the
art of making it impossible to tell that it's a painted texture").

    python3 v3/tools/ground_textures.py <folder with the photos ground_<k>.jpg> <output folder>

A photo repeats visibly because of what is large in it (a dark corner, one red patch, a stain), and looks pasted on because
its colours do not belong to the world. So for each picture:
  1. everything wider than about a fifth of the tile is evened out, brightness and colour (it wraps, so the edges still match);
  2. the grain is brought to one contrast, softly limited, so no single spot catches the eye tile after tile;
  3. the colour is set to the wanted mean, keeping a share of the photo's own colour differences (moss stays green).
The large variation comes back in js/groundpaint.js, laid over the world and not over the tile, so it never repeats."""
import sys, os
import numpy as np
from PIL import Image

# k: (mean colour, contrast, share of the photo's own colour differences, evened out from (share of the tile))
LOOK = {
    'gravel': ('#b3a387', .17, .25, .10), 'tar': ('#6d6d70', .10, .2, .14), 'sand': ('#d9c490', .07, .2, .10), 'beaten': ('#94714e', .11, .3, .10),
    'cobble': ('#9c9788', .19, .45, .22), 'rocky': ('#a08d72', .17, .3, .12), 'pavement': ('#b3aa9a', .13, .3, .2), 'grass': ('#869052', .13, .45, .06),
    'brick': ('#a8624a', .15, .25, .15), 'herringbone': ('#9a5c43', .16, .22, .15), 'yellow_brick': ('#d0a94c', .15, .3, .15), 'river_cobble': ('#a49a88', .21, .5, .12),
    'mossy_cobble': ('#8b8f72', .19, .5, .2), 'stony_dirt': ('#7d6349', .15, .4, .10), 'slabs': ('#b0aca2', .10, .25, .2), 'flagstone': ('#ab9d84', .19, .35, .25),
    'crazy_paving': ('#97958f', .18, .5, .25), 'hex': ('#b8b2a4', .13, .3, .2), 'boardwalk': ('#a87f55', .15, .25, .2), 'woodchip': ('#a9764a', .17, .4, .10),
    'mud': ('#6a4a34', .13, .25, .10), 'snow': ('#dfe6ee', .022, .1, .05), 'leaves': ('#a56c2e', .19, .3, .08), 'cracked_mud': ('#c19a72', .16, .3, .2),
    'red_sand': ('#c0704a', .07, .12, .08), 'overgrown_cobble': ('#8a8a66', .17, .6, .15)}


def blur(a, sigma):
    """gaussian blur that wraps round the tile's edges"""
    h, w = a.shape[:2]
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None]
    k = np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))
    f = lambda c: np.fft.irfft2(np.fft.rfft2(c) * k, (h, w))
    return f(a) if a.ndim == 2 else np.stack([f(a[..., i]) for i in range(a.shape[2])], -1)


# laid grounds: the rows of one picture must not differ from each other, or a wide floor shows stripes from afar
ROWS = ('cobble', 'pavement', 'brick', 'yellow_brick', 'mossy_cobble', 'slabs', 'overgrown_cobble', 'boardwalk')
# soft limit on what stands out, in spreads (below, above): prints in snow, peeled patches and leaves on planks, dark tufts
CAP = {'snow': (1.4, 1.6), 'boardwalk': (2.6, 1.2), 'grass': (1.3, 1.6), 'yellow_brick': (2.0, 1.7)}


def remake(img, look, k=''):
    mean, contrast, chroma, even = look
    a = np.asarray(img.convert('RGB'), float) / 255
    n = a.shape[0]
    a = blur(a, .55 * n / 512)
    lum = a @ [.3, .59, .11]
    ch = a - lum[..., None]
    s = even * n / 2
    d = lum - blur(lum, s)                       # 1. nothing large left in it
    sd = np.sqrt(blur(d * d, s * 1.5))           #    ... nor a rough and a smooth half
    d = d / (.35 * d.std() + .65 * np.maximum(sd, .3 * d.std()))
    if k == 'snow':                              # boot prints and all: keep how grainy it is, not what is drawn in it
        phase = np.fft.rfft2(np.random.default_rng(7).normal(size=d.shape))
        d = np.fft.irfft2(np.abs(np.fft.rfft2(d)) * phase / np.abs(phase), d.shape)
        d /= d.std()
    lo, hi = CAP.get(k, (2.6, 2.2))
    d = np.where(d > 0, hi * np.tanh(d / hi), lo * np.tanh(d / lo))   # 2.
    if k in ROWS:                                # rows (columns for planks) as wide as a stone: one brightness, joints kept
        ax = 0 if k == 'boardwalk' else 1
        line = d.mean(ax)
        w = max(3, int(n * (.11 if k in ('cobble', 'pavement', 'slabs', 'boardwalk', 'yellow_brick') else .055)))
        F = np.fft.rfft(line)
        F[np.arange(len(F)) >= n / w * .9] = 0       # what changes slower than from row to row
        low = np.fft.irfft(F, n)
        d = d - (low[None] if ax == 0 else low[:, None])
    d = d / d.std() * contrast
    ch = blur(ch - blur(ch, s), 1.2 * n / 512)
    m = np.array([int(mean[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    out = m * (1 + d[..., None] * 1.0) + ch * chroma
    out += m - out.mean((0, 1))
    return Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype('uint8'))


if __name__ == '__main__':
    src, dst = sys.argv[1:3]
    os.makedirs(dst, exist_ok=True)
    for k, look in LOOK.items():
        remake(Image.open(os.path.join(src, f'ground_{k}.jpg')), look, k).save(os.path.join(dst, f'ground_{k}.jpg'), quality=90)
        print(k)

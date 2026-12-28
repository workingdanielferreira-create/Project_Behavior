"""v3/tools/base_autorig.py - give a downloaded humanoid that has NO skeleton one of ours (Mr D 2026-12-28, the Sasuke model), as a
Character Studio base for characters/bases/downloads/ (README "Mr D's own downloads"; models that come WITH a rig: base_download.mjs).

    pip install numpy pillow
    python -I v3/tools/base_autorig.py <in.glb> <out.glb> [--model sasuke] [--height 1.7]

The mesh, its UVs and normals are kept, only scaled to metres with the feet on y = 0; the two exceptions are `tuck` (cloth hidden under
other cloth is pulled in up to 3 cm, what a sleeve hides up to 2 cm, so it does not poke through in a stride) and `corner` (normals evened out
round the mouth's corners, x y z and two radii in metres at 1.7 m: they pointed every way and the game's ink line folded into black marks).
What is added:
- a RIG_SPEC skeleton (fingers too), joints read off the model's own cross sections (MODELS below, in the file's own units, left side
  only: the right side is its mirror image). No rotation on any bone: retarget.js compares world rotations;
- skin weights worked out from where a point sits along its limb, blended over a band round each joint, then smoothed over the
  mesh. Points at the same spot always get the same weights, so seams between two meshes cannot open;
- meshes named for what they are: "Hair" gets the studio's swing chains by its name (char3d.js c3dSwingOf), "Sword" can be hidden;
- pictures as JPEG, at most --tex pixels.
Another model = another entry in MODELS plus, if its parts differ, its own rule in Skin.weigh."""
import io, json, struct, sys
import numpy as np
from PIL import Image

J_SASUKE = {  # file units (cm-like), y up, facing +z
    'Hips': (0, 68, 0), 'Spine': (0, 75, -.5), 'Spine1': (0, 82, -1), 'Spine2': (0, 90, -1.5), 'Neck': (0, 101, -1.5), 'Head': (0, 107, -.5), 'HeadTop_End': (0, 121, -.5),
    'LeftShoulder': (3, 96.5, -1), 'LeftArm': (13, 92.6, -1.5), 'LeftForeArm': (24.4, 82.3, -2.2), 'LeftHand': (36.2, 70.5, -1.4),
    'LeftUpLeg': (7.2, 66, .2), 'LeftLeg': (12.6, 37, .9), 'LeftFoot': (17.1, 9, -1.5), 'LeftToeBase': (17.6, 2.8, 7.6), 'LeftToe_End': (17.6, 2, 13.6)}
# fingers: (along the hand, out of its back, z) from HAND0; the last one is the tip
HAND0, HD, HN = np.array([40., 67, 0]), np.array([1, -1, 0]) / 2 ** .5, np.array([1, 1, 0]) / 2 ** .5
FING = {'Index': [(-1.4, .2, 1.05), (3.3, .25, 1.05), (5.25, .1, 1.05), (7.3, .05, 1.0)], 'Middle': [(-1.4, .3, -.65), (3.8, .45, -.65), (5.8, .35, -.65), (8.2, .4, -.65)],
        'Ring': [(-1.4, .05, -2.45), (3.0, 0, -2.5), (4.95, -.1, -2.5), (7.1, -.1, -2.4)], 'Pinky': [(-1.6, -.4, -4.1), (1.8, -.5, -4.1), (3.2, -.6, -4.05), (5, -.55, -3.95)],
        'Thumb': [(-4.3, -1.2, 1.0), (-1.7, -2.4, 1.7), (.4, -2.8, 1.9), (2.4, -3.1, 1.9)]}
MODELS = {'sasuke': dict(joints=J_SASUKE, meshes=[  # (name, rule, material) per mesh of the file, in order
    ('Face', 'body', 'Face'), ('Eye_R', 'head', 'Eye_R'), ('Eye_L', 'head', 'Eye_L'), ('Hair', 'head', 'Hair'), ('Mouth', 'head', 'Mouth'), ('Robe', 'skirt', 'Robe'),
    ('Pants', 'body', 'Pants'), ('Skin', 'body', 'Skin'), ('Shirt', 'cloth', 'Shirt'), ('Sword', 'sword', 'Sword')], tuck={'Pants': 'Robe'}, sleeve={'Shirt': .5, 'Skin': 1.4}, corner={'Face': (.0188, 1.4288, .0739, .005, .011)})}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def skeleton(M):
    J = {k: np.array(v, float) for k, v in M['joints'].items()}
    for f, P in FING.items():
        for i, (s, n, z) in enumerate(P):
            J['LeftHand%s%d' % (f, i + 1)] = HAND0 + HD * s + HN * n + np.array([0, 0, z])
    for k in [k for k in J if k.startswith('Left')]:
        J['Right' + k[4:]] = J[k] * [-1, 1, 1]
    par = {'Hips': None, 'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck', 'HeadTop_End': 'Head'}
    for s in ('Left', 'Right'):
        for a, b in (('Shoulder', 0), ('Arm', 'Shoulder'), ('ForeArm', 'Arm'), ('Hand', 'ForeArm'), ('UpLeg', 1), ('Leg', 'UpLeg'), ('Foot', 'Leg'), ('ToeBase', 'Foot'), ('Toe_End', 'ToeBase')):
            par[s + a] = 'Spine2' if b == 0 else 'Hips' if b == 1 else s + b
        for f in FING:
            for i in range(1, 5):
                par['%sHand%s%d' % (s, f, i)] = s + 'Hand' if i == 1 else '%sHand%s%d' % (s, f, i - 1)
    order = []
    def walk(b):
        order.append(b)
        for c in par:
            if par[c] == b:
                walk(c)
    walk('Hips')
    return J, par, order


class Skin:
    def __init__(self, J, order):
        self.J, self.ix = J, {b: i for i, b in enumerate(order)}

    def chain(self, W, amt, P, names, pts, band):
        """share `amt` out along a chain: names[k] owns from pts[k] on, blended +-band[k] across the joint's own plane"""
        rest = amt.copy()
        for k in range(len(names) - 1, 0, -1):
            a, b, c = pts[k - 1], pts[k], pts[k + 1] if k + 1 < len(pts) else None
            d = (b - a) / np.linalg.norm(b - a)
            if c is not None:
                e = (c - b) / np.linalg.norm(c - b); d = d + e; d /= np.linalg.norm(d)
            w = rest * smooth(-band[k], band[k], (P - b) @ d)
            W[:, self.ix[names[k]]] += w; rest = rest - w
        W[:, self.ix[names[0]]] += rest

    def trunk(self, W, amt, P, top):
        y, J = P[:, 1], self.J
        rest = amt.copy()
        for n, prev, band in (('Head', 'Neck', 2.2), ('Neck', 'Spine2', 3.), ('Spine2', 'Spine1', 4.), ('Spine1', 'Spine', 3.5), ('Spine', 'Hips', 3.5)):
            if n in ('Head', 'Neck') and not top:
                continue
            lean = .6 * (P[:, 2] - J[n][2]) if n == 'Head' else .35 * (P[:, 2] - J[n][2]) if n == 'Neck' else 0   # the chin belongs to the head, the nape to the neck
            w = rest * smooth(-band, band, y + lean - J[n][1]); W[:, self.ix[n]] += w; rest = rest - w
        W[:, self.ix['Hips']] += rest

    def hand(self, W, amt, Q, s):
        R = Q - HAND0; u, n, z = R @ HD, R @ HN, Q[:, 2]
        th = smooth(1.2, 1.9, -n) * smooth(-5.2, -3., u) * smooth(-.9, .3, z) * (u < 3.4)
        F = lambda f: [HAND0 + HD * a + HN * b + np.array([0, 0, c]) for a, b, c in FING[f]]
        self.chain(W, amt * th, Q, [s + 'Hand'] + [s + 'HandThumb%d' % i for i in (1, 2, 3)], [self.J['LeftHand']] + F('Thumb'), [0, 1.2, .8, .6])
        lim = [.2, -1.6, -3.35]; soft = np.where(u < .3, .35, .02)       # between two fingers: soft in the palm, sharp once they part
        c = [smooth(-soft, soft, z - l) for l in lim]
        sh = {'Index': c[0], 'Middle': c[1] * (1 - c[0]), 'Ring': c[2] * (1 - c[1]), 'Pinky': 1 - c[2]}
        for f, w in sh.items():
            self.chain(W, amt * (1 - th) * w, Q, [s + 'Hand'] + [s + 'Hand%s%d' % (f, i) for i in (1, 2, 3)], [self.J['LeftHand']] + F(f), [0, 1.3, .7, .55])

    def weigh(self, P, rule):
        J, W = self.J, np.zeros((len(P), len(self.ix))); one = np.ones(len(P)); ax = np.abs(P[:, 0])
        if rule == 'head':
            W[:, self.ix['Head']] = 1; return W
        if rule == 'sword':                      # one stiff piece on the lower back
            W[:, self.ix['Spine']] = W[:, self.ix['Spine1']] = .5; return W
        low = one * smooth(7, -8, P[:, 1] - 65 + .45 * np.maximum(ax - 7, 0))
        if rule == 'skirt':                      # hangs from the hips and lies over the thighs; named Robe, not Skirt: swing chains lag behind a lifted thigh and the trousers came through
            legs = low * (.55 + .45 * np.maximum(smooth(2, 7, ax), 0)) * np.where(P[:, 2] < 0, 1 - .3 * smooth(0, 8, -P[:, 2]) * smooth(12, 4, ax), 1)   # over a thigh as the trousers under it, looser at the back
            L = smooth(-7, 7, P[:, 0]); self.trunk(W, 1 - legs, P, False); W[:, self.ix['LeftUpLeg']] += legs * L; W[:, self.ix['RightUpLeg']] += legs * (1 - L)
            return W
        for s, sg in (('Left', 1), ('Right', -1)):
            Q = P * [sg, 1, 1]; x, y = Q[:, 0], Q[:, 1]
            along = x - 13.4 + .15 * np.clip(92 - y, -6, 6)       # the shoulder cut: nearly upright, from the top of the shoulder to the armpit
            arm = smooth(-4.5, 4.5, along) * (y > 58) * np.maximum(smooth(81, 88, y), smooth(11, 17, x))   # below the armpit the flank is not the arm
            cla = (1 - arm) * smooth(3, 11.5, x) * smooth(88, 95, y) * .85
            fore = np.array([J['LeftArm'], J['LeftForeArm'], J['LeftHand']])
            A = np.zeros_like(W); self.chain(A, arm, Q, [s + 'Arm', s + 'ForeArm', s + 'Hand'], list(fore) + [J['LeftHandMiddle1']], [0, 3.2, 2.2])
            h = A[:, self.ix[s + 'Hand']].copy(); A[:, self.ix[s + 'Hand']] = 0; self.hand(A, h, Q, s)
            W += A; W[:, self.ix[s + 'Shoulder']] += cla
            lg = low * smooth(-2.2, 2.2, x)
            crotch = .45 * np.exp(-(x / 3.5) ** 2) * smooth(46, 56, y); W[:, self.ix['Hips']] += lg * crotch
            B = np.zeros_like(W); self.chain(B, lg * (1 - crotch), Q, [s + 'UpLeg', s + 'Leg'], [J['LeftUpLeg'], J['LeftLeg'], J['LeftFoot']], [0, 4.5])
            sh = B[:, self.ix[s + 'Leg']].copy()
            foot = smooth(11.5, 6.5, y - .25 * np.maximum(Q[:, 2], 0)); toe = foot * smooth(5.8, 9.4, Q[:, 2]) * smooth(9, 6, y)
            B[:, self.ix[s + 'Leg']] = sh * (1 - foot); B[:, self.ix[s + 'Foot']] = sh * (foot - toe); B[:, self.ix[s + 'ToeBase']] = sh * toe
            W += B
        self.trunk(W, np.clip(1 - W.sum(1), 0, 1), P, rule == 'body')
        return W


def relax(W, P, F, rounds):
    """even the weights out over the mesh; points at the same spot are one point"""
    _, inv = np.unique(np.round(P, 3), axis=0, return_inverse=True); inv = inv.ravel(); n = inv.max() + 1
    V = np.zeros((n, W.shape[1])); cnt = np.bincount(inv, minlength=n); np.add.at(V, inv, W); V /= cnt[:, None]
    e = np.r_[inv[F[:, [0, 1]]], inv[F[:, [1, 2]]], inv[F[:, [2, 0]]]]; e = np.unique(np.sort(e, 1), axis=0); e = e[e[:, 0] != e[:, 1]]
    deg = np.bincount(e.ravel(), minlength=n)[:, None]
    for _ in range(rounds):
        S = np.zeros_like(V); np.add.at(S, e[:, 0], V[e[:, 1]]); np.add.at(S, e[:, 1], V[e[:, 0]])
        V = np.where(deg > 0, .5 * V + .5 * S / np.maximum(deg, 1), V)
    return V[inv]


def share(W, P, src, reach):
    """weights averaged from the points of src = (P, W) close by, so two layers of cloth lying on each other move as one. Returns them and
    how near src is (1 = touching, 0 = out of reach)"""
    out, near = W.copy(), np.zeros(len(P))
    for i in range(len(P)):
        d = np.linalg.norm(src[0] - P[i], axis=1); m = d.min()
        if m < reach:
            g = np.exp(-((d - m) / (.35 * reach)) ** 2); g[d > m + reach] = 0; out[i] = g @ src[1] / g.sum(); near[i] = smooth(reach, .6 * reach, m)
    return out, near


def inward(P, a, b, sg):
    """unit direction and distance from each point to the line a-b (left side; mirrored for the right). Never by the normals: some of the cloth has them turned round"""
    m = np.stack([sg, sg * sg, sg * sg], 1); Q = P * m; d = (b - a) / np.linalg.norm(b - a); t = a + ((Q - a) @ d)[:, None] * d - Q; n = np.linalg.norm(t, axis=1)
    return t / np.maximum(n, 1e-9)[:, None] * m, n


def tuck(P, F, over, J, reach=7., pull=2.4):
    """pull the part of the trousers that lies hidden under `over` (P, F) in toward the thigh bone a little, so it cannot poke through when the hip bends"""
    A, B, C = (over[0][over[1][:, i]] for i in range(3)); e1, e2 = B - A, C - A; hit = np.zeros(len(P))
    to, r = inward(P, J['LeftUpLeg'], J['LeftLeg'], np.where(P[:, 0] < 0, -1, 1))
    for i in range(len(P)):
        d = -to[i]; h = np.cross(d, e2); det = (e1 * h).sum(1); ok = np.abs(det) > 1e-9; f = np.where(ok, 1 / np.where(ok, det, 1), 0)
        s = P[i] - A; u = f * (s * h).sum(1); q = np.cross(s, e1); v = f * (q @ d); t = f * (e2 * q).sum(1)
        hit[i] = np.any(ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > -.8) & (t < reach))
    k = relax(hit[:, None], P, F, 4)[:, 0]                       # eased out toward the parts that show
    return P + to * np.minimum(pull * smooth(.4, .95, k) * smooth(1, 4, np.abs(P[:, 0])), .5 * r)[:, None]


def lining(P, UV, im, J, pull):
    """what a sleeve hides (its inside layer, the top of the arm), told by its black paint: moved toward the arm, so a fold does not push it through the outside"""
    px = np.asarray(im.convert('L'), float); h, w = px.shape; u = UV - np.floor(UV); lum = px[np.minimum((u[:, 1] * h).astype(int), h - 1), np.minimum((u[:, 0] * w).astype(int), w - 1)]
    to, r = inward(P, J['LeftArm'], J['LeftForeArm'], np.where(P[:, 0] < 0, -1, 1))
    return P + to * np.minimum(pull * smooth(90, 45, lum) * smooth(10, 14, np.abs(P[:, 0])) * smooth(27, 25, np.abs(P[:, 0])), .45 * r)[:, None]


def main():
    a = sys.argv[1:]; opt = lambda k, d: a[a.index(k) + 1] if k in a else d
    src, out, M = a[0], a[1], MODELS[opt('--model', 'sasuke')]; H, TEX = float(opt('--height', 1.7)), int(opt('--tex', 1024))
    b = open(src, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); B = b[28 + n:]
    def acc(i):
        q = g['accessors'][i]; v = g['bufferViews'][q['bufferView']]; c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[q['type']]; t = {5126: '<f4', 5123: '<u2', 5125: '<u4'}[q['componentType']]
        w = c * int(t[2]); st = v.get('byteStride') or w; o = v.get('byteOffset', 0) + q.get('byteOffset', 0)
        raw = np.frombuffer(B, 'u1', st * (q['count'] - 1) + w, o); ii = np.arange(q['count'])[:, None] * st + np.arange(w); return raw[ii].copy().view(t).reshape(-1, c)
    root = np.array(g['nodes'][g['scenes'][0]['nodes'][0]].get('matrix', np.eye(4).T.ravel())).reshape(4, 4).T[:3, :3]   # the export's Z-up / flipped wrapper
    G = []
    for m in g['meshes']:
        p, = m['primitives']; A = p['attributes']; G.append((acc(A['POSITION']) @ root.T, acc(A['NORMAL']) @ root.T, acc(A['TEXCOORD_0']), acc(p['indices']).reshape(-1, 3).astype(int), p['material']))
    lo, hi = min(q[0][:, 1].min() for q in G), max(q[0][:, 1].max() for q in G); k = H / (hi - lo); new = lambda P: (P - [0, lo, 0]) * k
    J, par, order = skeleton(M); sk = Skin(J, order)
    J2 = {b: new(p) for b, p in J.items()}
    buf, views, accs = bytearray(), [], []
    def put(x, target=None):
        while len(buf) % 4: buf.append(0)
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(x), **({'target': target} if target else {})}); buf.extend(x); return len(views) - 1
    def add(x, ty, ct, target=None, **kw):
        accs.append({'bufferView': put(x.tobytes(), target), 'componentType': ct, 'count': len(x), 'type': ty, **kw}); return len(accs) - 1
    nodes = [{'name': b, 'translation': [float(v) for v in J2[b] - (J2[par[b]] if par[b] else 0)]} for b in order]
    for i, b in enumerate(order):
        c = [j for j, x in enumerate(order) if par[x] == b]
        if c: nodes[i]['children'] = c
    ibm = np.tile(np.eye(4, dtype='<f4'), (len(order), 1, 1)); ibm[:, 3, :3] = [-J2[b] for b in order]   # column-major: the move sits in the last row
    skin = {'joints': list(range(len(order))), 'skeleton': 0, 'inverseBindMatrices': add(ibm.reshape(-1, 16), 'MAT4', 5126)}
    meshes, mats, images, used = [], [], [], {}
    def picture(i):
        v = g['bufferViews'][g['images'][g['textures'][i]['source']]['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(B[o:o + v['byteLength']])).convert('RGB')
    def tex(i):
        if i not in used:
            im = picture(i)
            if max(im.size) > TEX: im = im.resize([s * TEX // max(im.size) for s in im.size], Image.LANCZOS)
            f = io.BytesIO(); im.save(f, 'JPEG', quality=90, subsampling=0); images.append({'mimeType': 'image/jpeg', 'bufferView': put(f.getvalue())}); used[i] = len(images) - 1
        return used[i]
    face = next(m['pbrMetallicRoughness']['baseColorTexture']['index'] for m in g['materials'] if m['name'] == 'face')
    for (name, rule, mname), (P, N, UV, F, mi) in zip(M['meshes'], G):
        W = sk.weigh(P, rule)
        P0 = P
        if name in M.get('tuck', {}): o_ = next(q for q, c in zip(G, M['meshes']) if c[0] == M['tuck'][name]); P = tuck(P, F, (o_[0], o_[3]), J)
        if rule in ('body', 'cloth', 'skirt'): W = relax(W, P0, F, 14 if rule == 'cloth' else 3)
        if rule == 'cloth': W = share(W, P0, (P0, W), 1.1)[0]         # the outside and its lining
        if name in M.get('tuck', {}):                                 # hidden cloth moves with the cloth over it
            Po = o_[0]; Wo = relax(sk.weigh(Po, 'skirt'), Po, o_[3], 3); S, near = share(W, P0, (Po, Wo), 4.5)
            f = (near * relax((np.linalg.norm(P - P0, axis=1) > .05).astype(float)[:, None], P0, F, 6)[:, 0])[:, None]; W = W + (S - W) * np.clip(f * 1.6, 0, 1)
        o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w = np.where(w < .004, 0, w); w /= w.sum(1, keepdims=True)
        w8 = np.floor(w * 255 + .5).astype(int); w8[:, 0] += 255 - w8.sum(1); o = np.where(w8 > 0, o, 0)
        if name in M.get('sleeve', {}): P = lining(P, UV, picture(g['materials'][mi]['pbrMetallicRoughness']['baseColorTexture']['index']), J, M['sleeve'][name])
        if name in M.get('corner', {}):
            x, y, z, r0, r1 = M['corner'][name]; sg = np.where(P[:, 0] < 0, -1, 1)[:, None] * [1, 0, 0] + [0, 1, 1]; Q, n = new(P) * 1.7 / H * sg, N * sg
            q = np.linalg.norm(Q - [x, y, z], axis=1); m = n[(q > r0) & (q < r1)].mean(0); m /= np.linalg.norm(m)   # the skin round the corner
            n = n + (m - n) * smooth(r1, r0, q)[:, None]; N = n / np.linalg.norm(n, axis=1, keepdims=True) * sg
        P2 = new(P).astype('<f4'); it = '<u2' if len(P) < 65536 else '<u4'
        at = {'POSITION': add(P2, 'VEC3', 5126, 34962, min=P2.min(0).tolist(), max=P2.max(0).tolist()), 'NORMAL': add(N.astype('<f4'), 'VEC3', 5126, 34962), 'TEXCOORD_0': add(UV.astype('<f4'), 'VEC2', 5126, 34962),
              'JOINTS_0': add(o.astype('u1'), 'VEC4', 5121, 34962), 'WEIGHTS_0': add(w8.astype('u1'), 'VEC4', 5121, 34962, normalized=True)}
        t = g['materials'][mi]['pbrMetallicRoughness'].get('baseColorTexture', {'index': face})['index']   # teeth and tongue came without a picture: theirs is painted on the face's
        mats.append({'name': mname, 'doubleSided': True, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .6, 'baseColorTexture': {'index': tex(t)}}})
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': add(F.astype(it).ravel(), 'SCALAR', 5123 if it == '<u2' else 5125, 34963), 'material': len(mats) - 1}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1, 'skin': 0})
    J8 = {'asset': {'version': '2.0', 'generator': 'Project Behavior base_autorig.py', 'extras': g['asset'].get('extras', {})}, 'scene': 0,
          'scenes': [{'nodes': [0] + list(range(len(order), len(nodes))), 'extras': {'pb_bone_map': {b: b for b in order}, 'pb_rig': 'original'}}], 'nodes': nodes, 'skins': [skin], 'meshes': meshes, 'materials': mats,
          'textures': [{'source': i, 'sampler': 0} for i in range(len(images))], 'images': images, 'samplers': [{'wrapS': 10497, 'wrapT': 10497}], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
    j = json.dumps(J8, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); buf.extend(b'\0' * (-len(buf) % 4)); J8['buffers'][0]['byteLength'] = len(buf)
    open(out, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(buf)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(buf), b'BIN\0') + bytes(buf))
    print(out, len(order), 'bones,', len(meshes), 'meshes,', sum(len(q[3]) for q in G), 'triangles, %.2f MB' % ((len(j) + len(buf)) / 1e6))


main()

"""Put a base model's OWN face weights back into its saved <Base>.rig.json (Daniel 2026-12-25, face animation).

Auto / smoothed skin weights spread over the whole head leave the wrong bones on the face (Lucia: teeth bones on the lips,
eyeball bones on the lids, lid bones on the eyeball). Invisible while nothing moves the face, torn the moment the jaw
opens. This copies the artist's weights from the .glb back for every point the artist gave to a face bone, and leaves
every other point (body, neck, hair, clothes: everything painted in Weight Studio 3D) byte for byte as saved.

  python v3/tools/face_weights_restore.py characters/bases/supplied_bases/Lucia_Female.glb [--check]
"""
import base64, json, re, struct, sys
import numpy as np

FACE = re.compile(r'^(DEF-)?(lip|brow|jaw|lid|eyelid|squint|cheek|teeth|tongue|eye|nos|forehead|temple|chin|nasolabial|centerBrow|midNose|belowJaw|upperTeeth|lowerTeeth|upperFaceRig|lowerFaceRig)|^(Jaw|LeftEye|RightEye)$')
KIND = {5121: np.uint8, 5123: np.uint16, 5126: np.float32}


def main(path, check):
    raw = open(path, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]
    gj, blob = json.loads(raw[20:20 + n]), raw[28 + n:]

    def acc(i):
        a = gj['accessors'][i]; v = gj['bufferViews'][a['bufferView']]; t = np.dtype(KIND[a['componentType']])
        r = np.ndarray((a['count'], 4), t, blob, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride') or 4 * t.itemsize, t.itemsize))
        return r / np.iinfo(t).max if a.get('normalized') else r

    side = re.sub(r'\.glb$', '.rig.json', path); text = open(side, encoding='utf-8').read(); rig = json.loads(text); total = 0
    for node in gj['nodes']:
        s = rig.get('skin', {}).get(node.get('name'))
        if not s or 'mesh' not in node or 'skin' not in node or 'w16' not in s: continue
        A = gj['meshes'][node['mesh']]['primitives'][0]['attributes']; names = [gj['nodes'][k]['name'] for k in gj['skins'][node['skin']]['joints']]
        J0, W0 = acc(A['JOINTS_0']), np.asarray(acc(A['WEIGHTS_0']), float); m = s['n']
        if len(J0) != m: continue
        face = np.array([bool(FACE.search(b)) for b in names]); on = (W0 * face[J0]).sum(1) > .02
        if not on.any(): continue
        bones = list(s['bones']); J = np.frombuffer(base64.b64decode(s['j']), '<u2').reshape(m, 4).copy(); W = np.frombuffer(base64.b64decode(s['w16']), '<u2').reshape(m, 4).copy()
        for i in np.nonzero(on)[0]:
            w = W0[i] / W0[i].sum()
            for k in range(4):
                b = names[J0[i, k]] if w[k] > 0 else None
                if b and b not in bones: bones.append(b)
                J[i, k] = bones.index(b) if b else 0; W[i, k] = round(w[k] * 65535)
        old = np.frombuffer(base64.b64decode(s['w16']), '<u2').reshape(m, 4); changed = int(((old != W).any(1)).sum())
        if changed:
            total += changed; print(f"{node['name']}: {changed} of {m} points back to the model's own face weights")
            s['bones'] = bones; s['j'] = base64.b64encode(J.astype('<u2').tobytes()).decode(); s['w16'] = base64.b64encode(W.astype('<u2').tobytes()).decode()
    print('total', total)
    if total and not check:
        open(side, 'w', encoding='utf-8', newline='').write(json.dumps(rig, separators=(',', ':'), ensure_ascii=False) + ('\n' if text.endswith('\n') else ''))


if __name__ == '__main__': main(sys.argv[1], '--check' in sys.argv)

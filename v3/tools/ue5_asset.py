"""UE5 editor .uasset animations -> ActorX .psa, without UModel (Daniel 2026-11-29: the "Dual Sword Animation Pack"
ships UE 5.3 editor assets only; UModel reads UE4 packages only).

A UE5 (5.2+) editor AnimSequence keeps no compressed tracks in the package (those live in the DDC). Its keys sit in an
AnimationSequencerDataModel: a MovieScene with one MovieSceneControlRigParameterSection driven by an FKControlRig in
Direct mode, whose TransformParameterNamesAndCurves hold, per bone ("<bone>_CONTROL"), nine MovieSceneFloatChannels =
the bone's LOCAL transform (Translation xyz in cm, Rotation xyz = FRotator roll / pitch / yaw in degrees, Scale xyz).
Unkeyed channels use their default value (= the rest pose). The bone list and the rest pose come from the Skeleton
asset the sequence points at (its ReferenceSkeleton, UE5 doubles).

UE 5.0 / 5.1 editor sequences (Nodachi pack, 2026-12-04) keep raw keys in an AnimDataModel instead
UE 4.x editor sequences (Great Sword pack, 2026-12-04) keep native RawAnimationData after the tags (_read_ue4_raw).
(BoneAnimationTracks: PosKeys / RotKeys / ScaleKeys per bone, local, float), read by _read_raw_model.

Written for UE 5.3 packages (FileVersionUE5 1009, old property tags) and checked on the Dual Sword pack: Euler order
verified by forward kinematics (rest feet land on the rest ankle height). Newer packages (5.4+: complete type names in
property tags, script serialization offsets) are refused with a message instead of being misread.

    python ue5_asset.py <file.uasset>                 what is inside (exports, skeleton, frames)
    python ue5_asset.py <file.uasset> <out.psa>       write one .psa

ue_pack.py convert uses export_pack() automatically when a pack's files are UE5 packages.
"""
import math
import os
import re
import struct
import sys

import numpy as np

UE5_MAX = 1009                     # newest FileVersionUE5 this reader understands (UE 5.3)


class _R:
    def __init__(self, d, o=0):
        self.d, self.o = d, o

    def i32(self):
        v = struct.unpack_from("<i", self.d, self.o)[0]
        self.o += 4
        return v

    def u32(self):
        v = struct.unpack_from("<I", self.d, self.o)[0]
        self.o += 4
        return v

    def i64(self):
        v = struct.unpack_from("<q", self.d, self.o)[0]
        self.o += 8
        return v

    def u8(self):
        v = self.d[self.o]
        self.o += 1
        return v

    def f32(self):
        v = struct.unpack_from("<f", self.d, self.o)[0]
        self.o += 4
        return v

    def skip(self, n):
        self.o += n

    def fstr(self):
        n = self.i32()
        if n == 0:
            return ""
        if n < 0:
            s = self.d[self.o:self.o - n * 2].decode("utf-16-le")
            self.o -= n * 2
        else:
            s = self.d[self.o:self.o + n].decode("latin-1")
            self.o += n
        return s[:-1]


class Package:
    """Summary, names, imports and exports of one uncooked UE4.27 / UE5.0-5.3 package."""

    def __init__(self, path):
        self.path = path
        with open(path, "rb") as f:
            d = self.d = f.read()
        r = _R(d)
        if r.u32() != 0x9E2A83C1:
            raise ValueError("not an Unreal package")
        self.legacy = r.i32()
        if self.legacy != -4:
            r.i32()
        self.ue4 = r.i32()
        self.ue5 = r.i32() if self.legacy <= -8 else 0
        r.i32()                                            # licensee
        if self.legacy <= -9 or self.ue5 > UE5_MAX:
            raise ValueError("package from a newer Unreal (FileVersionUE5 %d); this reader knows up to UE 5.3" % self.ue5)
        r.skip(r.i32() * 20)                               # custom versions
        r.i32()                                            # total header size
        r.fstr()                                           # package name
        self.flags = r.u32()
        if self.flags & 0x80000000:
            raise ValueError("cooked package (editor-only data stripped); export it from the editor instead")
        name_count, name_off = r.i32(), r.i32()
        if self.ue5 >= 1008:
            r.skip(8)                                      # soft object paths
        r.fstr()                                           # localization id (editor packages)
        r.skip(8)                                          # gatherable text
        exp_count, exp_off = r.i32(), r.i32()
        imp_count, imp_off = r.i32(), r.i32()
        r = _R(d, name_off)
        self.names = []
        for _ in range(name_count):
            self.names.append(r.fstr())
            r.skip(4)                                      # hashes
        r = _R(d, imp_off)
        self.imports = []
        for _ in range(imp_count):
            cpkg, cname, outer, name = self.fname(r), self.fname(r), r.i32(), self.fname(r)
            if self.ue4 >= 520:
                self.fname(r)                              # package name
            if self.ue5 >= 1003:
                r.skip(4)                                  # optional
            self.imports.append({"cls": cname, "outer": outer, "name": name})
        r = _R(d, exp_off)
        self.exports = []
        for _ in range(exp_count):
            cls, _sup, _tmpl, outer = r.i32(), r.i32(), r.i32(), r.i32()
            name = self.fname(r)
            r.skip(4)                                      # object flags
            size, off = r.i64(), r.i64()
            r.skip(12)                                     # forced export, not for client / server
            if self.ue5 < 1005:
                r.skip(16)                                 # package guid
            if self.ue5 >= 1006:
                r.skip(4)                                  # inherited instance
            r.skip(12)                                     # package flags, not always loaded, is asset
            if self.ue5 >= 1003:
                r.skip(4)                                  # generate public hash
            r.skip(20)                                     # dependency offsets
            self.exports.append({"cls": cls, "outer": outer, "name": name, "size": size, "off": off})

    def fname(self, r):
        i, n = r.i32(), r.i32()
        s = self.names[i]
        return s if n == 0 else "%s_%d" % (s, n - 1)

    def class_of(self, e):
        c = e["cls"]
        return self.imports[-c - 1]["name"] if c < 0 else self.exports[c - 1]["name"] if c > 0 else None

    def export(self, cls):
        return next((e for e in self.exports if self.class_of(e) == cls), None)

    def import_path(self, idx):
        """Import index (negative) -> '/Game/.../Asset' of its outermost package."""
        while idx < 0:
            im = self.imports[-idx - 1]
            if im["outer"] == 0:
                return im["name"]
            idx = im["outer"]
        return None

    def tags(self, r, end):
        """Tagged properties (pre-5.4 tags) from r.o: [(name, type, extra, array index, value offset, size)]."""
        out = []
        while r.o < end:
            name = self.fname(r)
            if name == "None":
                break
            typ, size, idx, extra = self.fname(r), r.i32(), r.i32(), None
            if typ == "StructProperty":
                extra = self.fname(r)
                r.skip(16)
            elif typ == "BoolProperty":
                extra = r.u8()
            elif typ in ("ByteProperty", "EnumProperty", "ArrayProperty", "SetProperty"):
                extra = self.fname(r)
            elif typ == "MapProperty":
                extra = (self.fname(r), self.fname(r))
            if r.u8():
                r.skip(16)                                 # property guid
            out.append((name, typ, extra, idx, r.o, size))
            r.o += size
        return out

    def props(self, e):
        r = _R(self.d, e["off"])
        t = self.tags(r, e["off"] + e["size"])
        return t, r.o


# ---------------------------------------------------------------- skeleton
def read_skeleton(path):
    """Skeleton .uasset -> (names, parents, rest (B, 7) = quat xyzw + pos cm, local)."""
    pk = Package(path)
    e = pk.export("Skeleton")
    if e is None:
        raise ValueError("%s holds no Skeleton" % os.path.basename(path))
    _, o = pk.props(e)
    r = _R(pk.d, o)
    r.skip(4)                                              # serialized guid flag
    n = r.i32()
    names, parents = [], []
    for _ in range(n):
        names.append(pk.fname(r))
        parents.append(r.i32())
        r.fstr()                                           # export name (editor)
    if r.i32() != n:
        raise ValueError("unexpected ReferenceSkeleton layout in %s" % os.path.basename(path))
    lwc = pk.ue5 >= 1004
    fmt, sz = ("<10d", 80) if lwc else ("<10f", 40)
    rest = np.array([struct.unpack_from(fmt, pk.d, r.o + sz * i)[:7] for i in range(n)], float)
    return names, parents, rest


# ---------------------------------------------------------------- animation
def _channel(d, o):
    r = _R(d, o)
    r.skip(2)                                              # pre / post infinity extrapolation
    tsize, n = r.i32(), r.i32()
    if tsize != 4:
        raise ValueError("unexpected key time size %d" % tsize)
    times = np.frombuffer(d, "<i4", n, r.o).astype(float)
    r.skip(4 * n)
    vsize, m = r.i32(), r.i32()
    raw = d[r.o:r.o + vsize * m]
    r.skip(vsize * m)
    vals = np.frombuffer(raw, "<f4").reshape(m, vsize // 4)[:, 0].astype(float) if m else np.zeros(0)
    interp = np.frombuffer(raw, np.uint8).reshape(m, vsize)[:, 21] if m else np.zeros(0, np.uint8)
    tang = np.frombuffer(raw, "<f4").reshape(m, vsize // 4)[:, 1:3].astype(float) if m else np.zeros((0, 2))
    default = r.f32()
    r.skip(4)                                              # has default
    num, den = r.i32(), r.i32()
    return {"t": times, "v": vals, "interp": interp, "tan": tang, "default": default, "tick": num / max(1, den)}


def _eval(ch, ticks):
    """Sample a float channel at tick positions (linear / constant / cubic Hermite, clamped outside the keys)."""
    t, v = ch["t"], ch["v"]
    if len(t) == 0:
        return np.full(len(ticks), ch["default"])
    if len(t) == 1:
        return np.full(len(ticks), v[0])
    x = np.clip(ticks, t[0], t[-1])
    i = np.clip(np.searchsorted(t, x, side="right") - 1, 0, len(t) - 2)
    t0, t1 = t[i], t[i + 1]
    dt = np.maximum(t1 - t0, 1e-9)
    u = (x - t0) / dt
    a, b = v[i], v[i + 1]
    mode = ch["interp"][i]
    lin = a + (b - a) * u
    h00, h10, h01, h11 = 2 * u ** 3 - 3 * u ** 2 + 1, u ** 3 - 2 * u ** 2 + u, -2 * u ** 3 + 3 * u ** 2, u ** 3 - u ** 2
    cub = h00 * a + h10 * dt * ch["tan"][i, 1] + h01 * b + h11 * dt * ch["tan"][i + 1, 0]
    return np.where(mode == 1, a, np.where(mode == 2, cub, lin))   # RCIM_Linear 0, Constant 1, Cubic 2


def rotator_quat(roll, pitch, yaw):
    """FRotator (degrees) -> FQuat xyzw, as FRotator::Quaternion (arrays)."""
    k = math.pi / 360.0
    sr, cr = np.sin(roll * k), np.cos(roll * k)
    sp, cp = np.sin(pitch * k), np.cos(pitch * k)
    sy, cy = np.sin(yaw * k), np.cos(yaw * k)
    return np.stack([cr * sp * sy - sr * cp * cy, -cr * sp * cy - sr * cp * sy,
                     cr * cp * sy - sr * sp * cy, cr * cp * cy + sr * sp * sy], -1)


def _rate(pk, tags):
    t = next((x for x in tags if x[0] == "SamplingFrameRate"), None)
    if t is None:
        return None
    sub = {x[0]: struct.unpack_from("<i", pk.d, x[4])[0] for x in pk.tags(_R(pk.d, t[4]), t[4] + t[5])}
    return sub.get("Numerator", 0) / max(1, sub.get("Denominator", 1)) or None


def read_anim(path, find_skeleton):
    """AnimSequence .uasset -> dict(name, skeleton path, rate, q (F, B, 4), p (F, B, 3), names, parents, rest).
    find_skeleton('/Game/...') -> local .uasset path."""
    pk = Package(path)
    seq = pk.export("AnimSequence")
    if seq is None:
        raise ValueError("no AnimSequence")
    tags, _ = pk.props(seq)
    sk = next((x for x in tags if x[0] == "Skeleton"), None)
    if sk is None:
        raise ValueError("the sequence names no skeleton")
    sk_path = pk.import_path(struct.unpack_from("<i", pk.d, sk[4])[0])
    nframes = next((struct.unpack_from("<i", pk.d, x[4])[0] for x in tags if x[0] == "NumberOfKeys"), 0)
    rate = _rate(pk, tags) or 30.0
    sec = pk.export("MovieSceneControlRigParameterSection")
    if sec is None:
        if pk.export("AnimDataModel") is None and any(x[0] == "AnimationTrackNames" for x in tags):
            return _read_ue4_raw(pk, path, seq, sk_path, find_skeleton)
        return _read_raw_model(pk, path, sk_path, find_skeleton)
    stags, _ = pk.props(sec)
    tp = next((x for x in stags if x[0] == "TransformParameterNamesAndCurves"), None)
    if tp is None:
        raise ValueError("control rig section has no transform curves")
    r = _R(pk.d, tp[4])
    count = r.i32()
    inner = pk.tags(r, r.o + 256)[0]                       # the array's inner struct tag
    r = _R(pk.d, inner[4])
    curves = {}
    for _ in range(count):
        el, nm = pk.tags(r, inner[4] + inner[5]), None
        c = {}
        for (name, typ, extra, idx, off, _size) in el:
            if typ == "NameProperty":
                nm = pk.fname(_R(pk.d, off))
            elif extra == "MovieSceneFloatChannel":
                c.setdefault(name, [None, None, None])[idx] = _channel(pk.d, off)
        if nm:
            curves[re.sub(r"_CONTROL$", "", nm).lower()] = c
    skel_file = find_skeleton(sk_path)
    if not skel_file:
        raise ValueError("skeleton %s not found in the pack" % sk_path)
    names, parents, rest = read_skeleton(skel_file)
    tick = next((ch["tick"] for c in curves.values() for chs in c.values() for ch in chs if ch), rate)
    if nframes <= 0:
        last = max((ch["t"][-1] for c in curves.values() for chs in c.values() for ch in chs if ch and len(ch["t"])),
                   default=0.0)
        nframes = int(round(last / tick * rate)) + 1
    ticks = np.arange(nframes) * (tick / rate)
    F, B = nframes, len(names)
    q = np.tile(rest[None, :, :4], (F, 1, 1))
    p = np.tile(rest[None, :, 4:7], (F, 1, 1))
    used = 0
    for bi, bn in enumerate(names):
        c = curves.get(bn.lower())
        if not c:
            continue
        used += 1
        if c.get("Translation"):
            p[:, bi] = np.stack([_eval(ch, ticks) if ch else np.full(F, rest[bi, 4 + k])
                                 for k, ch in enumerate(c["Translation"])], -1)
        if c.get("Rotation") and any(c["Rotation"]):
            rx, ry, rz = (_eval(ch, ticks) if ch else np.zeros(F) for ch in c["Rotation"])
            q[:, bi] = rotator_quat(rx, ry, rz)
    if used < B // 2:
        raise ValueError("only %d of %d bones have curves" % (used, B))
    return {"name": os.path.splitext(os.path.basename(path))[0], "skeleton": sk_path, "rate": rate, "q": q, "p": p,
            "names": names, "parents": parents, "rest": rest}


def _struct_array(pk, off):
    """ArrayProperty of a native struct at off -> (count, inner struct name, data offset)."""
    r = _R(pk.d, off)
    n = r.i32()
    if n == 0:
        return 0, None, r.o
    inner = pk.tags(r, r.o + 256)[0]
    return n, inner[2], inner[4]


def _read_raw_model(pk, path, sk_path, find_skeleton):
    """UE 5.0 / 5.1 editor AnimSequence (Daniel 2026-12-04, Nodachi pack): keys in an AnimDataModel export,
    BoneAnimationTracks = [{InternalTrackData: {PosKeys Vector3f[], RotKeys Quat4f[], ScaleKeys Vector3f[]},
    BoneTreeIndex, Name}], tagged properties; each key array holds NumberOfKeys keys or 1 (constant). LOCAL bone
    transforms (cm, quat xyzw), the same as the 5.2+ sequencer channels."""
    dm = pk.export("AnimDataModel")
    if dm is None:
        raise ValueError("no animation data model (neither 5.0-5.1 raw tracks nor a 5.2+ sequencer model)")
    tags, _ = pk.props(dm)
    tr = next((x for x in tags if x[0] == "BoneAnimationTracks"), None)
    if tr is None:
        raise ValueError("data model has no bone tracks")
    nkeys = next((struct.unpack_from("<i", pk.d, x[4])[0] for x in tags if x[0] == "NumberOfKeys"), 0)
    rate = _rate_raw(pk, tags) or 30.0
    skel_file = find_skeleton(sk_path)
    if not skel_file:
        raise ValueError("skeleton %s not found in the pack" % sk_path)
    names, parents, rest = read_skeleton(skel_file)
    low = {n.lower(): i for i, n in enumerate(names)}
    r = _R(pk.d, tr[4])
    count = r.i32()
    inner = pk.tags(r, r.o + 256)[0]
    r = _R(pk.d, inner[4])
    tracks = []
    for _ in range(count):
        el = pk.tags(r, inner[4] + inner[5])
        nm, keys = None, {}
        for (name, typ, extra, idx, off, size) in el:
            if typ == "NameProperty":
                nm = pk.fname(_R(pk.d, off))
            elif extra == "RawAnimSequenceTrack":
                for (kn, _kt, _ke, _ki, ko, _ks) in pk.tags(_R(pk.d, off), off + size):
                    n, sname, do = _struct_array(pk, ko)
                    if n == 0:
                        continue
                    if sname in ("Vector3f", "Quat4f"):
                        w = 4 if sname == "Quat4f" else 3
                        keys[kn] = np.frombuffer(pk.d, "<f4", n * w, do).reshape(n, w).astype(float)
                    elif sname in ("Vector", "Quat"):
                        w = 4 if sname == "Quat" else 3
                        keys[kn] = np.frombuffer(pk.d, "<f8", n * w, do).reshape(n, w).astype(float)
                    else:
                        raise ValueError("unexpected key struct %s" % sname)
        if nm:
            tracks.append((nm, keys))
    F = max([nkeys] + [len(k) for _n, ks in tracks for k in ks.values()])
    B = len(names)
    q = np.tile(rest[None, :, :4], (F, 1, 1))
    p = np.tile(rest[None, :, 4:7], (F, 1, 1))
    used = 0
    for nm, ks in tracks:
        bi = low.get(nm.lower())
        if bi is None:
            continue
        used += 1
        for kn, arr, dst in (("PosKeys", None, p), ("RotKeys", None, q)):
            a = ks.get(kn)
            if a is None:
                continue
            dst[:, bi] = a[np.minimum(np.arange(F), len(a) - 1)] if len(a) < F else a[:F]
    if used < B // 3:
        raise ValueError("only %d of %d bones have tracks" % (used, B))
    nq = np.linalg.norm(q, axis=-1, keepdims=True)
    q = q / np.maximum(nq, 1e-9)
    return {"name": os.path.splitext(os.path.basename(path))[0], "skeleton": sk_path, "rate": rate, "q": q, "p": p,
            "names": names, "parents": parents, "rest": rest}


def _read_ue4_raw(pk, path, seq, sk_path, find_skeleton):
    """UE 4.x editor AnimSequence (Daniel 2026-12-04, Great Sword pack: most clips saved by 4.26 / 4.27): the keys are
    not tagged properties but UAnimSequence's native RawAnimationData right after them: [strip flags (2 bytes)]
    int32 track count, then per track PosKeys / RotKeys / ScaleKeys, each a bulk array (int32 element size, int32
    count, float data: FVector 12 / FQuat 16 bytes). Track i = AnimationTrackNames[i]; LOCAL transforms (cm, quat
    xyzw), as the UE5 raw tracks. A few native bytes (guid flag, curve data) sit between the tags and the strip
    flags, so the track block is found by its signature (track count, 12-byte pos keys) and must parse to the end."""
    tags, o = pk.props(seq)
    t = next(x for x in tags if x[0] == "AnimationTrackNames")
    r = _R(pk.d, t[4])
    tnames = [pk.fname(r) for _ in range(r.i32())]
    n = len(tnames)
    end = seq["off"] + seq["size"]
    d = pk.d

    def parse(at):
        if at + 4 > end or struct.unpack_from("<i", d, at)[0] != n:
            return None
        at += 4
        out = []
        for _ in range(n):
            arrs = []
            for w in (3, 4, 3):
                if at + 8 > end:
                    return None
                es, c = struct.unpack_from("<ii", d, at)
                if c < 0 or (c and es != w * 4) or at + 8 + c * w * 4 > end:
                    return None
                arrs.append(np.frombuffer(d, "<f4", c * w, at + 8).reshape(c, w).astype(float))
                at += 8 + c * w * 4
            out.append(arrs)
        return out

    tracks = None
    for at in range(o, min(o + 512, end - 4)):
        tracks = parse(at)
        if tracks is not None:
            break
    if tracks is None:
        raise ValueError("UE4 raw animation tracks not found")
    nframes = next((struct.unpack_from("<i", d, x[4])[0] for x in tags if x[0] in ("NumFrames", "NumberOfKeys")), 0)
    length = next((struct.unpack_from("<f", d, x[4])[0] for x in tags if x[0] == "SequenceLength"), 0.0)
    skel_file = find_skeleton(sk_path)
    if not skel_file:
        raise ValueError("skeleton %s not found in the pack" % sk_path)
    names, parents, rest = read_skeleton(skel_file)
    low = {nm.lower(): i for i, nm in enumerate(names)}
    F = max([nframes] + [len(a) for tr in tracks for a in tr])
    rate = (F - 1) / length if length > 0 and F > 1 else 30.0
    q = np.tile(rest[None, :, :4], (F, 1, 1))
    p = np.tile(rest[None, :, 4:7], (F, 1, 1))
    used = 0
    for nm, (pos, rot, _scl) in zip(tnames, tracks):
        bi = low.get(nm.lower())
        if bi is None:
            continue
        used += 1
        for a, dst in ((pos, p), (rot, q)):
            if len(a):
                dst[:, bi] = a[np.minimum(np.arange(F), len(a) - 1)]
    if used < len(names) // 3:
        raise ValueError("only %d of %d bones have tracks" % (used, len(names)))
    q = q / np.maximum(np.linalg.norm(q, axis=-1, keepdims=True), 1e-9)
    return {"name": os.path.splitext(os.path.basename(path))[0], "skeleton": sk_path, "rate": rate, "q": q, "p": p,
            "names": names, "parents": parents, "rest": rest}


def _rate_raw(pk, tags):
    t = next((x for x in tags if x[0] == "FrameRate"), None)
    if t is None:
        return None
    sub = {x[0]: struct.unpack_from("<i", pk.d, x[4])[0] for x in pk.tags(_R(pk.d, t[4]), t[4] + t[5])}
    return sub.get("Numerator", 0) / max(1, sub.get("Denominator", 1)) or None


# ---------------------------------------------------------------- .psa writer
def _chunk(cid, size, count):
    return struct.pack("<20siii", cid.encode("latin-1"), 20100422, size, count)


def write_psa(path, a):
    names, parents, rest, q, p = a["names"], a["parents"], a["rest"], a["q"], a["p"]
    F, B = q.shape[0], len(names)
    kids = [sum(1 for x in parents if x == i) for i in range(B)]
    out = [_chunk("ANIMHEAD", 0, 0), _chunk("BONENAMES", 120, B)]
    for i, n in enumerate(names):
        out.append(struct.pack("<64sIii4f3ff3f", n.encode("latin-1")[:63], 0, kids[i], max(0, parents[i]),
                               *rest[i, :4], *rest[i, 4:7], 0.0, 0.0, 0.0, 0.0))
    out.append(_chunk("ANIMINFO", 168, 1))
    nm = a["name"].encode("latin-1")[:63]
    out.append(struct.pack("<64s64siiiifffiii", nm, b"None", B, 1, 0, B * F, 0.0, float(F), float(a["rate"]),
                           0, 0, F))
    out.append(_chunk("ANIMKEYS", 32, F * B))
    keys = np.concatenate([p, q, np.full((F, B, 1), 1.0 / a["rate"])], -1).astype("<f4")
    out.append(keys.tobytes())
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "wb") as f:
        f.write(b"".join(out))


# ---------------------------------------------------------------- whole pack
def is_ue5_pack(files):
    """True when the pack's packages are UE5 (UModel cannot read them)."""
    for f in files[:20]:
        try:
            with open(f, "rb") as fh:
                h = fh.read(8)
            if len(h) == 8 and struct.unpack("<Ii", h)[1] <= -8:
                return True
        except OSError:
            pass
    return False


def _locate(root, game_path):
    """'/Game/Pack/Demo/X' -> the local .uasset: under root (or a parent of it), else the first file named X.uasset."""
    rel = re.sub(r"^/Game/", "", game_path or "").split("/")
    d = os.path.abspath(root)
    for _ in range(4):
        f = os.path.join(d, *rel) + ".uasset"
        if os.path.isfile(f):
            return f
        d = os.path.dirname(d)
    want = rel[-1].lower() + ".uasset"
    best, score = None, -1
    for d, _subs, files in os.walk(root):
        for f in files:
            if f.lower() == want:
                # same-named assets in several folders (Nodachi: Mannequins/ and Mannequin_UE4/ SK_Mannequin):
                # the one whose folders match the game path's trailing folders wins
                parts = os.path.relpath(d, root).replace("\\", "/").lower().split("/")
                k = 0
                for a, b in zip(reversed(parts), reversed([x.lower() for x in rel[:-1]])):
                    if a != b:
                        break
                    k += 1
                if k > score:
                    best, score = os.path.join(d, f), k
    return best


def export_pack(root, files, out, log=print):
    """Every AnimSequence in `files` -> <out>/<path under root>.psa. root = the folder mounted as /Game."""
    cache = {}

    def find_skeleton(game_path):
        if game_path not in cache:
            cache[game_path] = _locate(root, game_path)
        return cache[game_path]

    ok, bad, other = 0, [], 0
    for i, f in enumerate(files):
        try:
            pk_head = Package(f)
            if pk_head.export("AnimSequence") is None:
                other += 1
                continue
            del pk_head
            a = read_anim(f, find_skeleton)
            rel = os.path.splitext(os.path.relpath(f, root))[0] + ".psa"
            write_psa(os.path.join(out, rel), a)
            ok += 1
        except Exception as e:                             # noqa: BLE001
            bad.append((f, [str(e)]))
        if i % 50 == 0 or i == len(files) - 1:
            log("  %4d/%d  %d animations" % (i + 1, len(files), ok))
    log("built-in UE5 reader: %d animations, %d other assets skipped, %d failed" % (ok, other, len(bad)))
    return bad


def main(argv):
    if not argv:
        print(__doc__)
        return
    f = argv[0]
    root = f
    while os.path.dirname(root) != root and os.path.basename(root).lower() != "animations":
        root = os.path.dirname(root)
    root = os.path.dirname(os.path.dirname(root))         # <root>/<Pack>/Animations

    def find_skeleton(gp):
        return _locate(root, gp)

    pk = Package(f)
    print("FileVersionUE4 %d, UE5 %d, %d exports" % (pk.ue4, pk.ue5, len(pk.exports)))
    for e in pk.exports:
        print("  %-40s %s" % (pk.class_of(e), e["name"]))
    if pk.export("AnimSequence") is not None:
        a = read_anim(f, find_skeleton)
        print("skeleton %s: %d bones; %d frames @ %g fps" % (a["skeleton"], len(a["names"]), a["q"].shape[0],
                                                             a["rate"]))
        if len(argv) > 1:
            write_psa(argv[1], a)
            print("wrote", argv[1])


if __name__ == "__main__":
    main(sys.argv[1:])

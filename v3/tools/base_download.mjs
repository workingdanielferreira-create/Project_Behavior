// v3/tools/base_download.mjs — turn a downloaded rigged humanoid (.glb, e.g. a Sketchfab export) into a Character Studio base body
// for characters/bases/downloads/ (README "Mr D's own downloads"; credits in characters/bases/CREDITS.md).
// Needs: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions gl-matrix
// Usage: node base_download.mjs <in.glb> <out.glb> [--height 1.7] [--map bones.json] [--drop-material Line] [--keep-moves]
//                                [--pose "Bone:x,y,z;Bone2:x,y,z"]   (turn a source bone + its children about the WORLD axes, degrees,
//                                before baking: e.g. ties / tails modelled sticking straight out made to hang; that pose becomes the rest)
//
// What it does, and what it never touches:
// - bakes the export's wrapper nodes (Sketchfab_model, Collada scene, 0.01 / cm scales, Z-up turns) into ONE clean skeleton:
//   metres, +Y up, feet on y = 0, no scale on any bone, skeleton root straight under the scene (a bone may keep a turn its
//   child cancels, as in the source rig: retargeting compares world rotations);
// - every vertex is re-bound to that rest pose (its rest position is the model's own skinned rest position), so the SKIN WEIGHTS,
//   the joints' spots and how the rig moves the mesh stay exactly as modelled;
// - humanoid bones get their RIG_SPEC (Mixamo) names: a "mixamorig:" prefix and a Sketchfab "_<number>" suffix are dropped, or a
//   --map {"source name": "RIG_SPEC name" | "own name"} names them (rigs with numbered bones like ID23); every other bone stays
//   the rig's own bone (hair, cloth, face ...), listed by retarget.js rtUseMap as rtOwn;
// - scene extras pb_bone_map {name: RIG_SPEC name} + pb_rig 'original' (as v3/tools/blender/base_import.py writes them);
// - its own moves are left out (bases play the shared game clips) unless --keep-moves; --drop-material removes meshes with that
//   material (e.g. an inverted-hull "Line" outline: the game draws its own ink outline).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import { mat4, vec3, quat } from 'gl-matrix';
import fs from 'fs';

const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const [inp, out] = argv; if (!inp || !out) { console.error('usage: node base_download.mjs <in.glb> <out.glb> [--height 1.7] [--map bones.json] [--drop-material Line] [--keep-moves]'); process.exit(1); }
const POSE = (opt('--pose') || '').split(';').filter(Boolean).map(e => { const [b, a] = e.split(':'); return [b, a.split(',').map(Number)]; });
const HEIGHT = +opt('--height', 1.7), MAP = opt('--map') ? JSON.parse(fs.readFileSync(opt('--map'), 'utf8')) : {}, DROP = opt('--drop-material'), KEEP_MOVES = argv.includes('--keep-moves');
const SPEC = new Set(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End', 'Jaw', 'LeftEye', 'RightEye']);
for (const s of ['Left', 'Right']) {
  for (const b of ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase', 'Toe_End']) SPEC.add(s + b);
  for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let i = 1; i <= 4; i++) SPEC.add(s + 'Hand' + f + i);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inp); doc.setLogger({ debug() {}, info() {}, warn() {}, error: console.error });
const root = doc.getRoot(), scene = root.getDefaultScene() || root.listScenes()[0];
const skins = root.listSkins(); if (skins.length !== 1) throw new Error('expected one skin, found ' + skins.length);
const skin = skins[0], joints = skin.listJoints(), jset = new Set(joints);
const parentOf = new Map(); for (const n of root.listNodes()) for (const c of n.listChildren()) parentOf.set(c, n);

if (!KEEP_MOVES) for (const a of root.listAnimations()) a.dispose();
const meshNodes = root.listNodes().filter(n => n.getMesh() && n.getSkin());
if (DROP) for (const n of meshNodes.slice()) {
  const m = n.getMesh(); for (const p of m.listPrimitives()) if (p.getMaterial() && p.getMaterial().getName() === DROP) { m.removePrimitive(p); p.dispose(); }
  if (!m.listPrimitives().length) { n.dispose(); meshNodes.splice(meshNodes.indexOf(n), 1); }
}

// 1. old world matrices of the joints, their skin matrices (world x inverse bind)
const W = new Map(joints.map(j => [j, j.getWorldMatrix()]));
for (const [bn, deg] of POSE) { const b = joints.find(j => j.getName() === bn); if (!b) throw new Error('--pose: no bone ' + bn);
  const piv = mat4.getTranslation(vec3.create(), W.get(b)), q = quat.fromEuler(quat.create(), deg[0], deg[1], deg[2]);
  const R = mat4.fromRotationTranslationScaleOrigin(mat4.create(), q, [0, 0, 0], [1, 1, 1], piv);
  const sub = j => { W.set(j, mat4.multiply(mat4.create(), R, W.get(j))); for (const c of j.listChildren()) if (jset.has(c)) sub(c); }; sub(b); }
const ibmAcc = skin.getInverseBindMatrices(), IBM = joints.map((_, i) => ibmAcc.getElement(i, new Array(16)));
const SK = joints.map((j, i) => mat4.multiply(mat4.create(), W.get(j), IBM[i]));

// 2. every vertex at its skinned rest position (old world units)
const restOf = new Map();
let minY = Infinity, maxY = -Infinity;
for (const n of meshNodes) for (const p of n.getMesh().listPrimitives()) {
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), J = p.getAttribute('JOINTS_0'), Wt = p.getAttribute('WEIGHTS_0');
  const cnt = P.getCount(), pos = new Float32Array(cnt * 3), nor = N ? new Float32Array(cnt * 3) : null;
  const v = [0, 0, 0], nn = [0, 0, 0], jj = [0, 0, 0, 0], ww = [0, 0, 0, 0], M = new Float32Array(16), t = vec3.create();
  for (let i = 0; i < cnt; i++) {
    P.getElement(i, v); J.getElement(i, jj); Wt.getElement(i, ww); M.fill(0);
    const s = ww[0] + ww[1] + ww[2] + ww[3] || 1;
    for (let k = 0; k < 4; k++) if (ww[k]) { const S = SK[jj[k]]; for (let e = 0; e < 16; e++) M[e] += S[e] * ww[k] / s; }
    vec3.transformMat4(t, v, M); pos.set(t, i * 3); minY = Math.min(minY, t[1]); maxY = Math.max(maxY, t[1]);
    if (nor) { N.getElement(i, nn); const x = M[0] * nn[0] + M[4] * nn[1] + M[8] * nn[2], y = M[1] * nn[0] + M[5] * nn[1] + M[9] * nn[2], z = M[2] * nn[0] + M[6] * nn[1] + M[10] * nn[2];
      const l = Math.hypot(x, y, z) || 1; nor.set([x / l, y / l, z / l], i * 3); }
  }
  restOf.set(p, { pos, nor });
}
const k = HEIGHT / (maxY - minY), lift = -minY * k;   // metres, feet on the ground
const toNew = v => [v[0] * k, v[1] * k + lift, v[2] * k];

// 3. rigid new joint world matrices (rotation kept, scale dropped, translation in metres)
const W2 = new Map();
for (const j of joints) { const m = W.get(j), r = quat.normalize(quat.create(), mat4.getRotation(quat.create(), m)), t = toNew(mat4.getTranslation(vec3.create(), m));
  W2.set(j, mat4.fromRotationTranslation(mat4.create(), r, t)); }

// 4. skeleton straight under the scene, locals from the new world matrices
const tops = joints.filter(j => !jset.has(parentOf.get(j)));
if (tops.length !== 1) throw new Error('expected one skeleton root, found ' + tops.map(t => t.getName()));
const top = tops[0];
for (const c of scene.listChildren()) scene.removeChild(c);
for (const n of root.listNodes()) for (const c of n.listChildren()) if (!jset.has(n) || !jset.has(c)) n.removeChild(c);   // only joint -> joint links stay
scene.addChild(top);
for (const j of joints) { const pj = parentOf.get(j), L = jset.has(pj) ? mat4.multiply(mat4.create(), mat4.invert(mat4.create(), W2.get(pj)), W2.get(j)) : W2.get(j);
  j.setMatrix(L); j.setScale([1, 1, 1]); }   // setMatrix decomposes; scale is 1 by construction
for (const n of meshNodes) { n.setMatrix(mat4.create()); scene.addChild(n); }
skin.setSkeleton(top);

// 5. vertices in the new rest pose, inverse binds = inverse of the new joint matrices
for (const [p, r] of restOf) {
  const P = p.getAttribute('POSITION'), cnt = P.getCount(), a = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) a.set(toNew(r.pos.subarray(i * 3, i * 3 + 3)), i * 3);
  const P2 = doc.createAccessor().setType('VEC3').setArray(a).setBuffer(P.getBuffer()); p.setAttribute('POSITION', P2);
  if (r.nor) p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(r.nor).setBuffer(P.getBuffer()));
}
const ibm2 = new Float32Array(joints.length * 16); joints.forEach((j, i) => ibm2.set(mat4.invert(mat4.create(), W2.get(j)), i * 16));
skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm2).setBuffer(ibmAcc.getBuffer()));

// 6. names: RIG_SPEC for humanoid bones, the rest kept as the rig's own; scene extras for rtUseMap
const used = new Set(), boneMap = {};
for (const j of joints) {
  const src = j.getName(); let nm = MAP[src] || src.replace(/^mixamorig\d*[:_]?/i, '').replace(/_\d+$/, '');
  if (!nm || used.has(nm)) nm = (nm || 'Bone') + '_' + joints.indexOf(j);
  used.add(nm); j.setName(nm); if (SPEC.has(nm)) boneMap[nm] = nm;
}
const missing = ['Hips', 'Spine', 'Head', 'LeftArm', 'RightArm', 'LeftUpLeg', 'RightUpLeg', 'LeftFoot', 'RightFoot'].filter(b => !boneMap[b]);
if (missing.length) throw new Error('humanoid bones not found: ' + missing.join(', ') + ' (name them with --map)');
scene.setExtras(Object.assign({}, scene.getExtras(), { pb_bone_map: boneMap, pb_rig: 'original' }));

// 7. leftovers out (old wrapper nodes, old accessors, empty nodes)
for (const n of root.listNodes()) if (!jset.has(n) && !meshNodes.includes(n) && n.getMesh() == null) n.dispose();
await doc.transform(prune({ keepAttributes: true }), dedup());   // keep NORMAL on unlit materials: the game draws them toon-lit
root.getAsset().generator = 'Project Behavior base_download.mjs (glTF-Transform)';
await io.write(out, doc);
console.log(`${out}: ${joints.length} bones (${Object.keys(boneMap).length} RIG_SPEC), ${meshNodes.length} meshes, height ${HEIGHT} m (x${k.toFixed(5)}), moves ${KEEP_MOVES ? 'kept' : 'left out'}`);

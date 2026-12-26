// Bakes downloaded creature models into game-ready .glb files (assets/creatures): one skinned mesh and one texture each,
// only the clips the game plays (named idle / walk / run / special..., starting at 0 s), flat display floors dropped,
// heavy meshes thinned. The cast, their sizes and the credits live in js/creaturecast.js.
// The hit / die / dead / attack clips are NOT made here: run tools/creature_moves/make.sh on the baked files afterwards.
//   npm i @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions meshoptimizer sharp   (any folder)
//   node creatures_bake.mjs <folder with the original .glb files> <output folder>
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsPBRSpecularGlossiness } from '@gltf-transform/extensions';
import { prune, dedup, resample, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const [, , SRC, OUT] = process.argv;
// id: [source file, texture size, clips {game name: source clip}, options {ratio: share of triangles kept}]
const CAST = {
  elk: ['elk-animated-stylized-26e5.glb', 512, { idle: 'Stand_Breathing_01', idle2: 'Stand_Eating_01', walk: 'Walk', run: 'Trot' }, { ratio: .5, inplace: true }],
  slime: ['slime-a126.glb', 256, { idle: 'Idle', idle2: 'Pulse', walk: 'Walk' }],
  goblin: ['golin-shaman-c5a5.glb', 256, { idle: 'Idle', idle2: 'Channel', walk: 'Walk' }],
  wasp: ['cartoony-wasp-animated-6aed.glb', 512, { idle: 'Idle_Flying' }],
  rabbit: ['low-poly-animated-rabbit-dcf4.glb', 256, { idle: 'idle_1', idle2: 'eat', walk: 'walk', run: 'run' }],
  elephant: ['elephant-4ae1.glb', 512, { idle: 'TRS|idle', idle2: 'TRS|eating', walk: 'TRS|walk', run: 'TRS|run', special: 'TRS|idle Trumped' }],
  spider: ['hybrid-spider-animated-505b.glb', 512, { idle: 'Idle', walk: 'Walking' }   /* 'Aggressive' is broken in the original: the body jumps away */, { ratio: .6 }],
  smallfry: ['small-fry-7b61.glb', 256, { idle: 'idle', walk: 'enemy_walk' }],
  demon: ['demon-ranged-animated-game-ready-ac6a.glb', 256, { idle: 'ranged idle', walk: 'ranged move' }],
  skeleton: ['kaykit-skeleton-minion.glb', 512, { idle: 'Idle', walk: 'Walking_A', run: 'Running_A', idle2: 'Taunt' }, { ratio: .7 }],
  skeleton_boss: ['kaykit-skeleton-warrior.glb', 512, { idle: 'Idle', walk: 'Walking_A', run: 'Running_A', idle2: 'Taunt' }, { ratio: .8 }],
  zombie: ['low-poly-zombie-0d60.glb', 256, { walk: 'Walk', special: 'Attack' }],
  troll: ['troll-bceb.glb', 1024, { idle: 'idle', idle2: 'idle_break', walk: 'walk', run: 'run', special: 'attack2' }],
  treemonster: ['tree-monster-62d0.glb', 1024, { idle: 'Idle01', idle2: 'Idle02', walk: 'Walk', special: 'Attack03' }],
  helldrake: ['hell-drake-c850.glb', 1024, { idle: 'idle', idle2: 'idle_turn', walk: 'walk_cycle', special: 'roar' }, { ratio: .28 }],
  mushroom: ['mushroom-boss-game-ready-with-an-ee61.glb', 1024, { idle: 'Idle', walk: 'Walk', special: 'Attack' }],
  titanoboa: ['zombie-titanoboa-low-poly-animat-c0a5.glb', 512, { idle: 'Reposo', walk: 'Caminar' }],
  blightqueen: ['fireborne-blight-queen-0f65.glb', 1024, { idle: 'Basic Idle', idle2: 'Lay Egg', walk: 'Walk Cycle', special: 'Spray Fire' }, { ratio: .5 }],
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const only = process.argv.slice(4);
for (const [id, [file, size, clips, opt = {}]] of Object.entries(CAST)) {
  if (only.length && !only.includes(id)) continue;
  const src = await io.read(path.join(SRC, file)), root = src.getRoot(), scene = root.getDefaultScene() || root.listScenes()[0];
  const meshNodes = [];
  scene.traverse(n => { if (n.getMesh()) meshNodes.push(n); });

  // ---- materials -> cells of one atlas
  const mats = [], cellOf = m => { let i = mats.indexOf(m); if (i < 0) i = mats.push(m) - 1; return i; };
  const parts = [];
  for (const n of meshNodes) for (const p of n.getMesh().listPrimitives()) {
    const pos = p.getAttribute('POSITION'), tris = (p.getIndices() ? p.getIndices().getCount() : pos.getCount()) / 3;
    if (!n.getSkin() && flatFloor(pos) && tris < 100) { console.log(id, 'dropped a flat floor'); continue; }
    parts.push({ n, p, cell: cellOf(p.getMaterial()) });
  }
  const grid = Math.ceil(Math.sqrt(mats.length)), cs = Math.floor(size / grid), layers = [];
  let mask = false;
  for (let i = 0; i < mats.length; i++) {
    const m = mats[i], sg = m && m.getExtension('KHR_materials_pbrSpecularGlossiness');
    const f = sg ? sg.getDiffuseFactor() : m ? m.getBaseColorFactor() : [1, 1, 1, 1], tex = sg ? sg.getDiffuseTexture() : m && m.getBaseColorTexture();
    const em = m && m.getEmissiveFactor(), lum = em && Math.max(...em) > .5 && !m.getEmissiveTexture();
    const srgb = v => Math.round(255 * Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2)), soft = m && m.getAlphaMode() !== 'OPAQUE';
    let img;
    if (tex) {
      img = sharp(Buffer.from(tex.getImage())).resize(cs, cs, { fit: 'fill' }).ensureAlpha();
      const { data } = await img.raw().toBuffer({ resolveWithObject: true });
      const k = f.slice(0, 3).map(v => Math.pow(v, 1 / 2.2));
      for (let q = 0; q < data.length; q += 4) {
        for (let c = 0; c < 3; c++) data[q + c] = Math.round(data[q + c] * k[c]);
        if (!soft) data[q + 3] = 255; else if (data[q + 3] < 128) mask = true;
      }
      img = sharp(data, { raw: { width: cs, height: cs, channels: 4 } });
    } else {
      const c = lum ? em : f;
      img = sharp({ create: { width: cs, height: cs, channels: 4, background: { r: srgb(c[0]), g: srgb(c[1]), b: srgb(c[2]), alpha: 1 } } });
    }
    layers.push({ input: await img.png().toBuffer(), left: (i % grid) * cs, top: Math.floor(i / grid) * cs });
  }
  const sheet = sharp({ create: { width: cs * grid, height: cs * grid, channels: 4, background: { r: 128, g: 128, b: 128, alpha: 1 } } }).composite(layers);
  const sheetPng = sharp(await sheet.png().toBuffer());
  const image = mask ? await sheetPng.png({ palette: true, quality: 90 }).toBuffer() : await sheetPng.flatten().jpeg({ quality: 86 }).toBuffer();

  // ---- one skinned mesh: skinned parts keep their joints, stiff parts hang on their own node as a joint
  const doc = new Document(), buf = doc.createBuffer(), out = doc.createScene(), map = new Map();
  const copy = n => { const c = doc.createNode(n.getName()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
    map.set(n, c); n.listChildren().forEach(k => c.addChild(copy(k))); return c; };
  scene.listChildren().forEach(n => out.addChild(copy(n)));
  const joints = [], ibm = [], key = new Map();
  const joint = (n, m) => { const k = n.getName() + '|' + root.listNodes().indexOf(n) + '|' + m.map(v => v.toFixed(5)).join(); let i = key.get(k);
    if (i == null) { i = joints.push(map.get(n)) - 1; ibm.push(...m); key.set(k, i); } return i; };
  const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], P = [], N = [], T = [], J = [], W = [], X = [];
  for (const { n, p, cell } of parts) {
    const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0'), jo = p.getAttribute('JOINTS_0'), we = p.getAttribute('WEIGHTS_0'), sk = n.getSkin();
    const base = P.length / 3, cnt = pos.getCount(), remap = [];
    if (sk) { const im = sk.getInverseBindMatrices(); sk.listJoints().forEach((j, i) => remap.push([j, im ? im.getElement(i, []) : I4])); }
    const own = sk ? 0 : joint(n, I4), a = [];
    // tiled UVs are shifted into the texture's own square, so they stay inside their atlas cell
    let u0 = 0, v0 = 0; if (uv) { const lo = uv.getMinNormalized([]); u0 = Math.floor(lo[0] + 1e-4); v0 = Math.floor(lo[1] + 1e-4); const hi = uv.getMaxNormalized([]); if (hi[0] - u0 > 1.01 || hi[1] - v0 > 1.01) console.log(id, 'tiled UVs', lo, hi); }
    const cl = v => .002 + .996 * (v > 1.0001 ? v - Math.floor(v) : v);
    for (let i = 0; i < cnt; i++) {
      pos.getElement(i, a); P.push(a[0], a[1], a[2]);
      if (nor) { nor.getElement(i, a); N.push(a[0], a[1], a[2]); } else N.push(0, 1, 0);
      if (uv) { uv.getElement(i, a); T.push((cell % grid + cl(a[0] - u0)) / grid, (Math.floor(cell / grid) + cl(a[1] - v0)) / grid); } else T.push((cell % grid + .5) / grid, (Math.floor(cell / grid) + .5) / grid);
      if (sk) { const w = we.getElement(i, []), j = jo.getElement(i, []), s = w[0] + w[1] + w[2] + w[3] || 1;
        for (let q = 0; q < 4; q++) { J.push(w[q] > 0 ? joint(remap[j[q]][0], remap[j[q]][1]) : 0); W.push(w[q] / s); } }
      else { J.push(own, 0, 0, 0); W.push(1, 0, 0, 0); }
    }
    const ix = p.getIndices(); for (let i = 0, m = ix ? ix.getCount() : cnt; i < m; i++) X.push(base + (ix ? ix.getScalar(i) : i));
  }
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  const mat = doc.createMaterial(id).setBaseColorTexture(doc.createTexture(id).setImage(new Uint8Array(image)).setMimeType(mask ? 'image/png' : 'image/jpeg')).setMetallicFactor(0).setRoughnessFactor(1);
  if (mask) mat.setAlphaMode('MASK').setAlphaCutoff(.5);
  if (mats.some(m => m && m.getDoubleSided())) mat.setDoubleSided(true);
  const prim = doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(T)))
    .setAttribute('JOINTS_0', acc('VEC4', joints.length > 255 ? new Uint16Array(J) : new Uint8Array(J))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(W))).setIndices(acc('SCALAR', P.length / 3 > 65535 ? new Uint32Array(X) : new Uint16Array(X)));
  const skin = doc.createSkin(id).setInverseBindMatrices(acc('MAT4', new Float32Array(ibm)));
  joints.forEach(j => skin.addJoint(j));
  out.addChild(doc.createNode('body').setMesh(doc.createMesh(id).addPrimitive(prim)).setSkin(skin));

  // ---- the clips the game plays, starting at 0 s
  const all = root.listAnimations();
  for (const [name, want] of Object.entries(clips)) {
    const an = all.find(c => c.getName() === want) || all.find(c => c.getName().split('|').pop().trim() === want) || all.find(c => c.getName().endsWith(want)) || all.find(c => c.getName().includes(want));
    if (!an) { console.log(id, 'NO CLIP', want, '-', all.map(c => c.getName()).join(', ')); continue; }
    let t0 = Infinity; an.listSamplers().forEach(s => { t0 = Math.min(t0, s.getInput().getScalar(0)); });
    const c = doc.createAnimation(name), ins = new Map();
    for (const ch of an.listChannels()) {
      const tn = ch.getTargetNode(), s = ch.getSampler(); if (!tn || !map.get(tn) || ch.getTargetPath() === 'weights') continue;
      let ia = ins.get(s.getInput()); if (!ia) { ia = acc('SCALAR', new Float32Array(Array.from(s.getInput().getArray(), t => t - t0))); ins.set(s.getInput(), ia); }
      const o = s.getOutput(), vals = new Float32Array(o.getCount() * o.getElementSize()), e = [];
      for (let i = 0; i < o.getCount(); i++) { o.getElement(i, e); vals.set(e, i * o.getElementSize()); }
      // opt.inplace: the clip walks away from its start; take the straight-line drift out (the game moves the body itself)
      if (opt.inplace && (name === 'walk' || name === 'run') && ch.getTargetPath() === 'translation') { const tm = ia.getArray(), m = o.getCount() - 1, d = [0, 1, 2].map(k => vals[m * 3 + k] - vals[k]);
        for (let i = 1; i <= m; i++) for (let k = 0; k < 3; k++) vals[i * 3 + k] -= d[k] * tm[i] / tm[m]; }
      const smp = doc.createAnimationSampler().setInput(ia).setOutput(acc(o.getType(), vals)).setInterpolation(s.getInterpolation());
      c.addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(map.get(tn)).setTargetPath(ch.getTargetPath()).setSampler(smp));
    }
  }
  const steps = [weld()];
  if (opt.ratio) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: opt.ratio, error: .01 }));
  steps.push(resample(), dedup(), prune());
  await doc.transform(...steps);
  // smaller numbers: weights as bytes
  const pr = doc.getRoot().listMeshes()[0].listPrimitives()[0], wa = pr.getAttribute('WEIGHTS_0'), wb = new Uint8Array(wa.getCount() * 4), e = [];
  for (let i = 0; i < wa.getCount(); i++) { wa.getElement(i, e); const q = e.map(v => Math.round(v * 255)); q[q.indexOf(Math.max(...q))] += 255 - q[0] - q[1] - q[2] - q[3]; wb.set(q, i * 4); }
  wa.setArray(wb).setNormalized(true);
  const bin = await io.writeBinary(doc); fs.writeFileSync(path.join(OUT, id + '.glb'), bin);
  console.log(id.padEnd(14), (bin.length / 1024 | 0) + ' KB', pr.getIndices().getCount() / 3 + ' tris', doc.getRoot().listSkins()[0].listJoints().length + ' joints', 'image ' + (image.length / 1024 | 0) + ' KB', doc.getRoot().listAnimations().map(a => a.getName()).join(' '));
}
function flatFloor(pos) { const a = pos.getMin([]), b = pos.getMax([]), d = [0, 1, 2].map(i => b[i] - a[i]).sort((x, y) => x - y); return d[0] < d[2] * .02 && d[1] > d[2] * .5; }

// Bakes downloaded creature models into game-ready .glb files (assets/creatures): one skinned mesh and one texture each,
// only the clips the game plays (named idle / walk / run / special..., starting at 0 s), flat display floors dropped,
// heavy meshes thinned. The cast, their sizes and the credits live in js/creaturecast.js.
// For the 18 creatures of the Wild world: run tools/creature_moves/make.sh afterwards (it puts back the made hurt / death / dead / attack).
//   npm i @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions meshoptimizer sharp   (any folder)
//   node creatures_bake.mjs <folder with the original .glb files> <output folder> [ids]   (run a copy beside node_modules,
//   with creatures_lib.mjs next to it). The rest of the creatures, one line each, are in creatures_lib.mjs; when this is done,
//   creatures_gen.js measures the results and writes js/creaturelib.gen.js + the credits.
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsPBRSpecularGlossiness } from '@gltf-transform/extensions';
import { prune, dedup, resample, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { LIB, FIRST } from './creatures_lib.mjs';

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

// the attack / hurt / death moves of the first cast, then the library: [file end, texture, clips, options]
for (const id in FIRST) CAST[id][2] = { ...CAST[id][2], ...FIRST[id][1] };
const TRIS = { mob: 4500, animal: 3500, plant: 5000, prop: 3000, monster: 7000, leader: 8000, semiboss: 10000, boss: 13000 }, TEX = { mob: 512, animal: 512, plant: 512, prop: 512, monster: 1024, leader: 1024, semiboss: 1024, boss: 1024 };
for (const [id, [src, , role, , , clips, o = {}]] of Object.entries(LIB)) CAST[id] = ['*' + src, o.tex || TEX[role], o.noclips ? {} : clips, { ...o, tris: o.tris || TRIS[role] }];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const only = process.argv.slice(4);
for (const [id, [file, size, clips, opt = {}]] of Object.entries(CAST)) {
  if (only.length && !only.includes(id)) continue;
  const from = fs.readdirSync(SRC).find(f => f === file || f.endsWith((file[0] === '*' ? file.slice(1) : file.slice(-8, -4)) + '.glb'));
  if (!from) { console.log(id, 'NO SOURCE', file); continue; }
  const src = await io.read(path.join(SRC, from)), root = src.getRoot(), scene = root.getDefaultScene() || root.listScenes()[0];
  const meshNodes = [];
  scene.traverse(n => { if (n.getMesh()) meshNodes.push(n); });

  // ---- materials -> cells of one atlas
  const keep = opt.keep && new RegExp(opt.keep), drop = opt.drop && new RegExp(opt.drop);
  const mats = [], cellOf = m => { let i = mats.indexOf(m); if (i < 0) i = mats.push(m) - 1; return i; };
  const parts = [];
  for (const n of meshNodes) for (const p of n.getMesh().listPrimitives()) {
    const tag = n.getName() + '|' + (p.getMaterial() ? p.getMaterial().getName() : '');
    if (p.getMode() !== 4 || keep && !keep.test(tag) || drop && drop.test(tag)) continue;
    const pos = p.getAttribute('POSITION'), tris = (p.getIndices() ? p.getIndices().getCount() : pos.getCount()) / 3;
    if (!n.getSkin() && tris < 100 && (LIB[id] ? displayFloor(n, pos, meshNodes) : flatFloor(pos))) { console.log(id, 'dropped a flat floor'); continue; }
    parts.push({ n, p, cell: cellOf(p.getMaterial()) });
  }
  const grid = Math.ceil(Math.sqrt(mats.length)), cs = Math.floor(size / grid), layers = [];
  let mask = false;
  for (let i = 0; i < mats.length; i++) {
    const m = mats[i], sg = m && m.getExtension('KHR_materials_pbrSpecularGlossiness');
    let f = sg ? sg.getDiffuseFactor() : m ? m.getBaseColorFactor() : [1, 1, 1, 1], tex = sg ? sg.getDiffuseTexture() : m && m.getBaseColorTexture();
    if (m && !tex && m.getEmissiveTexture() && Math.max(...f.slice(0, 3)) < .1) { tex = m.getEmissiveTexture(); f = [1, 1, 1, 1]; }   // painted with light only
    const em = m && m.getEmissiveFactor(), lum = em && Math.max(...em) > .5 && !m.getEmissiveTexture();
    const srgb = v => Math.round(255 * Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2)), soft = m && m.getAlphaMode() !== 'OPAQUE';
    let img;
    if (tex) {
      img = sharp(Buffer.from(tex.getImage())).resize(cs, cs, { fit: 'fill' }).ensureAlpha();
      const { data } = await img.raw().toBuffer({ resolveWithObject: true });
      const k = f.slice(0, 3).map(v => Math.pow(v, 1 / 2.2));
      // see-through pictures: cut out where empty; thin glass (all of it faint) stays solid
      let seen = 0, sum = 0; if (soft) for (let q = 3; q < data.length; q += 4) if (data[q] > 12) { seen++; sum += data[q]; }
      const glass = soft && sum / (seen || 1) < 140;
      for (let q = 0; q < data.length; q += 4) {
        if (glass) data[q + 3] = data[q + 3] > 12 ? 255 : 0;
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
  const sheet = sharp({ create: { width: cs * grid, height: cs * grid, channels: 4, background: { r: 128, g: 128, b: 128, alpha: mask ? 0 : 1 } } }).composite(layers);
  const sheetPng = sharp(await sheet.png().toBuffer());
  const image = mask ? await sheetPng.png({ palette: true, quality: 90 }).toBuffer() : await sheetPng.flatten().jpeg({ quality: 86 }).toBuffer();

  // ---- one skinned mesh: skinned parts keep their joints, stiff parts hang on their own node as a joint
  const doc = new Document(), buf = doc.createBuffer(), out = doc.createScene(), map = new Map();
  const copy = n => { const c = doc.createNode(n.getName()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
    map.set(n, c); n.listChildren().forEach(k => c.addChild(copy(k))); return c; };
  scene.listChildren().forEach(n => out.addChild(copy(n)));
  // no pictures at all, but painted corners: keep those colours instead of an atlas
  const paint = parts.every(q => q.p.getAttribute('COLOR_0')) && mats.every(m => m && !m.getBaseColorTexture()), K = [];
  const joints = [], ibm = [], key = new Map();
  const joint = (n, m) => { const k = n.getName() + '|' + root.listNodes().indexOf(n) + '|' + m.map(v => v.toFixed(5)).join(); let i = key.get(k);
    if (i == null) { i = joints.push(map.get(n)) - 1; ibm.push(...m); key.set(k, i); } return i; };
  // opt.flap: wings whose beat was a shape change (the game has none): each side turns on a hinge along the body instead
  const wings = [], hinge = (n, side) => { const h = doc.createNode('wing' + (side > 0 ? 'R' : 'L')); map.get(n).addChild(h); wings.push([h, side]); ibm.push(...I4); return joints.push(h) - 1; };
  const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], P = [], N = [], T = [], J = [], W = [], X = [], back = [];
  for (const { n, p, cell } of parts) {
    const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0'), jo = p.getAttribute('JOINTS_0'), we = p.getAttribute('WEIGHTS_0'), sk = n.getSkin();
    const base = P.length / 3, cnt = pos.getCount(), remap = [];
    if (sk) { const im = sk.getInverseBindMatrices(); sk.listJoints().forEach((j, i) => remap.push([j, im ? im.getElement(i, []) : I4])); }
    const own = sk ? 0 : joint(n, I4), a = [], wing = opt.flap && new RegExp(opt.flap).test(n.getName()) && [1, -1].map(side => hinge(n, side));
    // tiled UVs are shifted into the texture's own square, so they stay inside their atlas cell
    let u0 = 0, v0 = 0; if (uv) { const lo = uv.getMinNormalized([]); u0 = Math.floor(lo[0] + 1e-4); v0 = Math.floor(lo[1] + 1e-4); const hi = uv.getMaxNormalized([]); if (hi[0] - u0 > 1.01 || hi[1] - v0 > 1.01) console.log(id, 'tiled UVs', lo, hi); }
    const cl = v => .002 + .996 * (v > 1.0001 ? v - Math.floor(v) : v);
    for (let i = 0; i < cnt; i++) {
      pos.getElement(i, a); P.push(a[0], a[1], a[2]);
      if (paint) { p.getAttribute('COLOR_0').getElement(i, a); const f = p.getMaterial().getBaseColorFactor(); for (let k = 0; k < 3; k++) K.push(Math.pow(Math.min(1, a[k] * f[k]), 1 / 2.2)); pos.getElement(i, a); }
      if (nor) { nor.getElement(i, a); N.push(a[0], a[1], a[2]); } else N.push(0, 1, 0);
      if (uv) { uv.getElement(i, a); T.push((cell % grid + cl(a[0] - u0)) / grid, (Math.floor(cell / grid) + cl(a[1] - v0)) / grid); } else T.push((cell % grid + .5) / grid, (Math.floor(cell / grid) + .5) / grid);
      if (sk) { const w = we.getElement(i, []), j = jo.getElement(i, []), s = w[0] + w[1] + w[2] + w[3] || 1;
        for (let q = 0; q < 4; q++) { J.push(w[q] > 0 ? joint(remap[j[q]][0], remap[j[q]][1]) : 0); W.push(w[q] / s); } }
      else { J.push(wing ? wing[P[P.length - 3] > 0 ? 0 : 1] : own, 0, 0, 0); W.push(1, 0, 0, 0); }
    }
    const ix = p.getIndices(), at0 = X.length; for (let i = 0, m = ix ? ix.getCount() : cnt; i < m; i++) X.push(base + (ix ? ix.getScalar(i) : i));
    if (opt.thin && new RegExp(opt.thin[0]).test(n.getName() + '|' + p.getMaterial().getName())) strands(P, X, at0, opt.thin[1]);
    if (LIB[id] && !opt.oneside && p.getMaterial() && p.getMaterial().getDoubleSided()) sheets(P, X, at0).forEach(t => back.push(t));
  }
  // thin sheets (wings, leaves, capes, fur) get a real back side: the ink outline would paint a one-sheet surface black from behind
  const twin = new Map(), twinOf = v => { let q = twin.get(v); if (q == null) { q = P.length / 3; twin.set(v, q); P.push(...P.slice(v * 3, v * 3 + 3)); N.push(-N[v * 3], -N[v * 3 + 1], -N[v * 3 + 2]); T.push(T[v * 2], T[v * 2 + 1]); J.push(...J.slice(v * 4, v * 4 + 4)); W.push(...W.slice(v * 4, v * 4 + 4)); if (paint) K.push(...K.slice(v * 3, v * 3 + 3)); } return q; };
  for (const t of back) X.push(twinOf(X[t]), twinOf(X[t + 2]), twinOf(X[t + 1]));
  if (back.length) console.log(id, 'back sides', back.length);
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  const mat = doc.createMaterial(id).setMetallicFactor(0).setRoughnessFactor(1);
  if (!paint) mat.setBaseColorTexture(doc.createTexture(id).setImage(new Uint8Array(image)).setMimeType(mask ? 'image/png' : 'image/jpeg'));
  if (mask) mat.setAlphaMode('MASK').setAlphaCutoff(.5);
  if (mats.some(m => m && m.getDoubleSided())) mat.setDoubleSided(true);
  const prim = doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(T)))
    .setAttribute('JOINTS_0', acc('VEC4', joints.length > 255 ? new Uint16Array(J) : new Uint8Array(J))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(W))).setIndices(acc('SCALAR', P.length / 3 > 65535 ? new Uint32Array(X) : new Uint16Array(X)));
  if (paint) prim.setAttribute('COLOR_0', acc('VEC3', new Float32Array(K)));
  const skin = doc.createSkin(id).setInverseBindMatrices(acc('MAT4', new Float32Array(ibm)));
  joints.forEach(j => skin.addJoint(j));
  out.addChild(doc.createNode('body').setMesh(doc.createMesh(id).addPrimitive(prim)).setSkin(skin));

  // ---- the clips the game plays, starting at 0 s
  const all = root.listAnimations();
  for (const [name, spec] of Object.entries(clips)) {
    const [want, from0, to0, loop] = [].concat(spec);
    const an = all.find(c => c.getName() === want) || all.find(c => c.getName().split('|').pop().trim() === want) || all.find(c => c.getName().endsWith(want)) || all.find(c => c.getName().includes(want));
    if (!an) { console.log(id, 'NO CLIP', want, '-', all.map(c => c.getName()).join(', ')); continue; }
    let t0 = Infinity; an.listSamplers().forEach(s => { t0 = Math.min(t0, s.getInput().getScalar(0)); });
    const c = doc.createAnimation(name), ins = new Map();
    const cut = to0 != null && cutTimes(an, t0 + from0, t0 + to0, loop);
    for (const ch of an.listChannels()) {
      const tn = ch.getTargetNode(), s = ch.getSampler(); if (!tn || !map.get(tn) || ch.getTargetPath() === 'weights') continue;
      if (cut) {   // a move cut out of a long take: sampled at 30 a second
        const n = Math.max(2, Math.round((cut[1] - cut[0]) * 30) + 1), es = s.getOutput().getElementSize(), tt = new Float32Array(n), vv = new Float32Array(n * es);
        for (let i = 0; i < n; i++) { tt[i] = (cut[1] - cut[0]) * i / (n - 1); vv.set(valueAt(s, cut[0] + tt[i]), i * es); }
        const smp = doc.createAnimationSampler().setInput(acc('SCALAR', tt)).setOutput(acc(s.getOutput().getType(), vv)).setInterpolation('LINEAR');
        c.addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(map.get(tn)).setTargetPath(ch.getTargetPath()).setSampler(smp)); continue; }
      let ia = ins.get(s.getInput()); if (!ia) { ia = acc('SCALAR', new Float32Array(Array.from(s.getInput().getArray(), t => t - t0))); ins.set(s.getInput(), ia); }
      const o = s.getOutput(), vals = new Float32Array(o.getCount() * o.getElementSize()), e = [];
      for (let i = 0; i < o.getCount(); i++) { o.getElement(i, e); vals.set(e, i * o.getElementSize()); }
      // opt.inplace: the clip walks away from its start; take the straight-line drift out (the game moves the body itself)
      if (opt.inplace && (name === 'walk' || name === 'run') && ch.getTargetPath() === 'translation') { const tm = ia.getArray(), m = o.getCount() - 1, d = [0, 1, 2].map(k => vals[m * 3 + k] - vals[k]);
        for (let i = 1; i <= m; i++) for (let k = 0; k < 3; k++) vals[i * 3 + k] -= d[k] * tm[i] / tm[m]; }
      // opt.fall [clip, bone, share]: a fall that would end under the ground, shortened
      if (opt.fall && name === opt.fall[0] && ch.getTargetPath() === 'translation' && new RegExp(opt.fall[1]).test(tn.getName())) { const m = vals.length - 3, d = [0, 1, 2].map(k => Math.abs(vals[m + k] - vals[k])), k = d.indexOf(Math.max(...d)); for (let i = k + 3; i < vals.length; i += 3) vals[i] = vals[k] + (vals[i] - vals[k]) * opt.fall[2]; }
      const smp = doc.createAnimationSampler().setInput(ia).setOutput(acc(o.getType(), vals)).setInterpolation(s.getInterpolation());
      c.addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(map.get(tn)).setTargetPath(ch.getTargetPath()).setSampler(smp));
    }
  }
  if (wings.length) { const c = doc.createAnimation('idle'), n = 25, tt = acc('SCALAR', Float32Array.from({ length: n }, (_, i) => i / (n - 1) * .8));
    for (const [h, side] of wings) { const v = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const w = i / (n - 1) * 2 * Math.PI, q = (.45 + .85 * Math.sin(w + .35 * Math.sin(w))) * side / 2; v.set([0, 0, Math.sin(q), Math.cos(q)], i * 4); }
      const smp = doc.createAnimationSampler().setInput(tt).setOutput(acc('VEC4', v)).setInterpolation('LINEAR'); c.addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(h).setTargetPath('rotation').setSampler(smp)); } }
  // opt.hold [clip, bones]: a held thing (a child of the hand) sits in the hand, even without the moves
  if (opt.hold) for (const ch of all.find(c => c.getName().includes(opt.hold[0])).listChannels()) if (new RegExp(opt.hold[1]).test(ch.getTargetNode().getName())) map.get(ch.getTargetNode())[{ translation: 'setTranslation', rotation: 'setRotation', scale: 'setScale' }[ch.getTargetPath()]]([...valueAt(ch.getSampler(), 0)]);
  // nothing to stand with (no moves, or moves that may not be shared): one frozen pose as idle, marked as made here
  const has = doc.getRoot().listAnimations().filter(a => a.listChannels().length), names = has.map(a => a.getName());
  if (LIB[id] && !names.includes('idle') && !names.includes('walk')) {
    const an = opt.still ? all.find(c => c.getName().includes(opt.still)) : names.length && all.find(c => c.getName().includes([].concat(Object.values(clips)[0])[0]));
    if (an) for (const ch of an.listChannels()) { const n = map.get(ch.getTargetNode()), v = n && ch.getTargetPath() !== 'weights' && valueAt(ch.getSampler(), 0); if (v) n[{ translation: 'setTranslation', rotation: 'setRotation', scale: 'setScale' }[ch.getTargetPath()]]([...v]); }
    const n0 = out.listChildren()[0], t = n0.getTranslation(), smp = doc.createAnimationSampler().setInput(acc('SCALAR', new Float32Array([0, 1]))).setOutput(acc('VEC3', new Float32Array([...t, ...t])));
    doc.createAnimation('idle').addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(n0).setTargetPath('translation').setSampler(smp)).setExtras({ pb_made: true }); }
  const total = X.length / 3, steps = [weld()];
  // opt.smooth: hard edges keep a model from being simplified; join the corners first and make soft normals afterwards
  if (opt.smooth) prim.setAttribute('NORMAL', null);
  if (opt.tris && total > opt.tris * 1.1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: opt.tris / total, error: opt.err || .02 }));
  if (opt.ratio) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: opt.ratio, error: .01 }));
  if (opt.smooth) steps.push(d => softNormals(d, acc));
  steps.push(resample(), dedup(), prune());
  await doc.transform(...steps);
  const left = doc.getRoot().listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3; if (opt.tris && left > opt.tris * 1.3) console.log(id, 'STILL HEAVY', left, 'wanted', opt.tris);
  // smaller numbers: weights as bytes
  const pr = doc.getRoot().listMeshes()[0].listPrimitives()[0], wa = pr.getAttribute('WEIGHTS_0'), wb = new Uint8Array(wa.getCount() * 4), e = [];
  for (let i = 0; i < wa.getCount(); i++) { wa.getElement(i, e); const q = e.map(v => Math.round(v * 255)); q[q.indexOf(Math.max(...q))] += 255 - q[0] - q[1] - q[2] - q[3]; wb.set(q, i * 4); }
  wa.setArray(wb).setNormalized(true);
  const bin = await io.writeBinary(doc); fs.writeFileSync(path.join(OUT, id + '.glb'), bin);
  console.log(id.padEnd(14), (bin.length / 1024 | 0) + ' KB', pr.getIndices().getCount() / 3 + ' tris', doc.getRoot().listSkins()[0].listJoints().length + ' joints', 'image ' + (image.length / 1024 | 0) + ' KB', doc.getRoot().listAnimations().map(a => a.getName()).join(' '));
}
// fur made of thousands of loose strands: keep only a share of the loose pieces (the big ones always)
function strands(P, X, at0, share) { const ids = new Map(), v = i => { const k = P[i * 3].toFixed(5) + ',' + P[i * 3 + 1].toFixed(5) + ',' + P[i * 3 + 2].toFixed(5); let q = ids.get(k); if (q == null) ids.set(k, q = ids.size); return q; }, up = [], find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, tri = [];
  for (let t = at0; t < X.length; t += 3) { const q = [X[t], X[t + 1], X[t + 2]].map(v); tri.push(q[0]); q.forEach(a => { if (up[a] == null) up[a] = a; }); up[find(q[0])] = find(q[1]); up[find(q[1])] = find(q[2]); }
  const size = new Map(); tri.forEach(a => { const c = find(a); size.set(c, (size.get(c) || 0) + 1); }); const keep = []; tri.forEach((a, i) => { const c = find(a); if (size.get(c) > 400 || (c * 0.6180339887) % 1 < share) keep.push(X[at0 + i * 3], X[at0 + i * 3 + 1], X[at0 + i * 3 + 2]); });
  X.length = at0; for (const q of keep) X.push(q); }
// the triangles (their start in X) of every loose piece with a lot of open edge, from index at0 on
function sheets(P, X, at0) { const ids = new Map(), v = i => { const k = P[i * 3].toFixed(5) + ',' + P[i * 3 + 1].toFixed(5) + ',' + P[i * 3 + 2].toFixed(5); let q = ids.get(k); if (q == null) ids.set(k, q = ids.size); return q; }, up = [], find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, E = new Map(), tri = [];
  for (let t = at0; t < X.length; t += 3) { const q = [v(X[t]), v(X[t + 1]), v(X[t + 2])]; if (q[0] === q[1] || q[1] === q[2] || q[0] === q[2]) continue; tri.push([t, q[0]]); q.forEach(a => { if (up[a] == null) up[a] = a; }); up[find(q[0])] = find(q[1]); up[find(q[1])] = find(q[2]);
    for (let k = 0; k < 3; k++) { const a = q[k], b = q[(k + 1) % 3], e = a < b ? a * 1e7 + b : b * 1e7 + a; E.set(e, (E.get(e) || 0) + 1); } }
  const open = new Map(), all = new Map(); for (const [e, n] of E) { const c = find(Math.floor(e / 1e7)); all.set(c, (all.get(c) || 0) + 1); if (n === 1) open.set(c, (open.get(c) || 0) + 1); }
  return tri.filter(([, a]) => { const c = find(a); return (open.get(c) || 0) > all.get(c) * .1; }).map(q => q[0]); }
function softNormals(doc, acc) { const p = doc.getRoot().listMeshes()[0].listPrimitives()[0], pos = p.getAttribute('POSITION'), ix = p.getIndices().getArray(), sum = new Map(), n = pos.getCount(), v = i => pos.getElement(i, []), at = Array.from({ length: n }, (_, i) => v(i).map(q => q.toFixed(5)).join());
  for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [v(ix[i]), v(ix[i + 1]), v(ix[i + 2])], e = b.map((q, k) => q - a[k]), f = c.map((q, k) => q - a[k]), g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    for (let k = 0; k < 3; k++) { const s = sum.get(at[ix[i + k]]) || [0, 0, 0]; g.forEach((q, j) => { s[j] += q; }); sum.set(at[ix[i + k]], s); } }
  const N = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const s = sum.get(at[i]) || [0, 1, 0], l = Math.hypot(...s) || 1; N.set(s.map(q => q / l), i * 3); } p.setAttribute('NORMAL', acc('VEC3', N)); }
// a flat plate the model was shown on: thin top to bottom in the world, below the other stiff parts and at least about as wide
function worldBox(pos, M) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], v = [];
  for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); for (let k = 0; k < 3; k++) { const q = M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]; lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); } } return [lo, hi]; }
function displayFloor(n, pos, nodes) { const [lo, hi] = worldBox(pos, n.getWorldMatrix()), x = hi[0] - lo[0], z = hi[2] - lo[2], w = Math.max(x, z);
  if (!(hi[1] - lo[1] < w * .02 && Math.min(x, z) > w * .4)) return false;
  for (const m of nodes) if (m !== n && !m.getSkin()) for (const p of m.getMesh().listPrimitives()) { const [a, b] = worldBox(p.getAttribute('POSITION'), m.getWorldMatrix()); if (a[1] < lo[1] - w * .05 || Math.max(b[0] - a[0], b[2] - a[2]) > w * 1.4) return false; }
  return true; }
function flatFloor(pos) { const a = pos.getMin([]), b = pos.getMax([]), d = [0, 1, 2].map(i => b[i] - a[i]).sort((x, y) => x - y); return d[0] < d[2] * .02 && d[1] > d[2] * .5; }
// a channel's value at time t (s)
function valueAt(s, t) { const T = s.getInput().getArray(), o = s.getOutput(), cub = s.getInterpolation() === 'CUBICSPLINE', at = i => o.getElement(cub ? i * 3 + 1 : i, []), n = T.length;
  if (t <= T[0]) return at(0); if (t >= T[n - 1]) return at(n - 1);
  let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; }
  const A = at(a), B = at(b), k = s.getInterpolation() === 'STEP' ? 0 : (t - T[a]) / (T[b] - T[a] || 1);
  if (A.length === 4) { const d = A.reduce((q, v, i) => q + v * B[i], 0) < 0 ? -1 : 1, q = A.map((v, i) => v + (d * B[i] - v) * k), l = Math.hypot(...q) || 1; return q.map(v => v / l); }
  return A.map((v, i) => v + (B[i] - v) * k); }
// where to cut: as asked, or for a loop the two nearby moments whose poses match best (up to .35 s either way at the end)
function cutTimes(an, a, b, loop) { if (!loop) return [a, b]; const rot = an.listChannels().filter(c => c.getTargetPath() === 'rotation').map(c => c.getSampler());
  const pose = t => rot.flatMap(s => { const q = valueAt(s, t), g = q[3] < 0 ? -1 : 1; return q.map(v => v * g); }), diff = (x, y) => x.reduce((q, v, i) => q + (v - y[i]) ** 2, 0);
  let best = [1e9, a, b]; for (let i = -3; i <= 3; i++) { const s = a + i / 30, P = pose(s), P1 = pose(s + 1 / 30); for (let e = b - .35; e <= b + .35; e += 1 / 30) { const d = diff(P, pose(e)) + diff(P1, pose(e + 1 / 30)); if (d < best[0]) best = [d, s, e]; } }
  return best.slice(1); }

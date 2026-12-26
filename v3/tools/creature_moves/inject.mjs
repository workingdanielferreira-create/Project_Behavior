// Writes generated creature clips (JSON from the generator) into a creature .glb, replacing clips of the same name.
//   node inject.mjs <creature.glb> <clips.json> [--from <source.glb> name=srcClip ...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import fs from 'fs';
const [, , GLB, JSONF, ...rest] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(GLB), root = doc.getRoot(), buf = root.listBuffers()[0], nodes = root.listNodes();
const drop = n => { for (const a of root.listAnimations()) if (a.getName() === n) { a.listChannels().forEach(c => c.dispose()); a.listSamplers().forEach(s => s.dispose()); a.dispose(); } };
const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
const same = (v, k) => { for (let i = k; i < v.length; i += k) for (let j = 0; j < k; j++) if (Math.abs(v[i + j] - v[j]) > 1e-6) return false; return true; };
function addClip(name, times, tracks) {
  drop(name); const A = doc.createAnimation(name), T = acc('SCALAR', new Float32Array(times)), T2 = acc('SCALAR', new Float32Array([times[0], times[times.length - 1]]));
  for (const tr of tracks) {
    const node = nodes[tr.node]; if (!node) { console.warn('no node', tr.name); continue; }
    for (const [path, vals, k, type] of [['rotation', tr.q, 4, 'VEC4'], ['translation', tr.p, 3, 'VEC3'], ['scale', tr.s, 3, 'VEC3']]) {
      if (!vals) continue; const flat = same(vals, k), v = flat ? vals.slice(0, k).concat(vals.slice(0, k)) : vals;
      const s = doc.createAnimationSampler().setInput(flat ? T2 : T).setOutput(acc(type, new Float32Array(v))).setInterpolation('LINEAR');
      A.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s));
    }
  }
}
if (JSONF && JSONF !== '-') { const J = JSON.parse(fs.readFileSync(JSONF, 'utf8'));
  for (const n in J.clips) { const c = J.clips[n]; if (!c.tracks) continue; addClip(n, c.times, c.tracks); console.log(GLB, '+', n, c.times.length, 'frames', c.tracks.length, 'tracks'); } }
// copy clips by node name from another file (KayKit originals)
const fi = rest.indexOf('--from');
if (fi >= 0) { const src = await io.read(rest[fi + 1]), map = rest.slice(fi + 2).map(s => s.split('='));
  const byName = new Map(nodes.map(n => [n.getName(), n]));
  for (const [dst, from] of map) { const a = src.getRoot().listAnimations().find(x => x.getName() === from); if (!a) { console.warn('no clip', from); continue; }
    drop(dst); const A = doc.createAnimation(dst); let t0 = Infinity;
    for (const ch of a.listChannels()) t0 = Math.min(t0, ch.getSampler().getInput().getMin([])[0]);
    for (const ch of a.listChannels()) { const n = byName.get(ch.getTargetNode().getName()); if (!n) continue; const s0 = ch.getSampler();
      const tin = Array.from(s0.getInput().getArray()).map(t => t - t0), out = Array.from(s0.getOutput().getArray());
      const s = doc.createAnimationSampler().setInput(acc('SCALAR', new Float32Array(tin))).setOutput(acc(s0.getOutput().getType(), new Float32Array(out))).setInterpolation(s0.getInterpolation());
      A.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(n).setTargetPath(ch.getTargetPath()).setSampler(s)); }
    console.log(GLB, '+', dst, '<-', from, A.listChannels().length, 'channels'); } }
await doc.transform(prune({ propertyTypes: ['Accessor'] }));   // the replaced clips' data goes, so a re-bake does not grow the file
await io.write(GLB, doc);

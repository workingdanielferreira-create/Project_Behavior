// v3/tools/assets_kit.mjs — build one V3 environment kit .glb from a folder of glTF props (see v3/assets/env/CREDITS.md).
// Needs: npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions sharp
// Usage: node assets_kit.mjs <out.glb> <maxTexPx> <props/*.gltf>   (QUANT=0 to skip quantization)
// node kit.mjs <out.glb> <maxTex> <file.gltf|glb>...
// Merges many glTF props into ONE .glb: one scene, one top-level node per source file (named after the file,
// at the origin), shared textures stored once, textures resized to maxTex, PNG -> JPEG where no alpha is used.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, dedup, prune, textureCompress, unpartition, weld, quantize } from '@gltf-transform/functions';
import sharp from 'sharp';
import path from 'path';
const [out, maxTex, ...files] = process.argv.slice(2); const M = +maxTex;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = (await io.read(files[0])).setLogger({ debug(){}, info(){}, warn(){}, error: console.error });
const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
function group(d, sc, name) {
  const g = d.createNode(name);
  for (const n of sc.listChildren()) { sc.removeChild(n); g.addChild(n); }
  sc.addChild(g);
}
group(doc, scene, path.basename(files[0]).replace(/\.(gltf|glb)$/, ''));
for (const f of files.slice(1)) {
  let d; try { d = await io.read(f); } catch (e) { console.error('SKIP (unreadable):', path.basename(f), e.code || e.message); continue; }
  const map = mergeDocuments(doc, d);
  for (const sc of d.getRoot().listScenes()) {
    const s2 = map.get(sc); const g = doc.createNode(path.basename(f).replace(/\.(gltf|glb)$/, ''));
    for (const n of s2.listChildren()) { s2.removeChild(n); g.addChild(n); }
    scene.addChild(g); s2.dispose(); break;
  }
}
for (const sc of doc.getRoot().listScenes()) if (sc !== scene) sc.dispose();
doc.getRoot().setDefaultScene(scene);
await doc.transform(unpartition(), dedup(), prune({ keepAttributes: false }));
const alphaTex = new Set();
for (const m of doc.getRoot().listMaterials()) if (m.getAlphaMode() !== 'OPAQUE' && m.getBaseColorTexture()) alphaTex.add(m.getBaseColorTexture());
await doc.transform(textureCompress({ encoder: sharp, resize: [M, M], targetFormat: undefined }));
// JPEG for opaque PNGs (no alpha needed)
for (const t of doc.getRoot().listTextures()) {
  if (t.getMimeType() !== 'image/png' || alphaTex.has(t)) continue;
  const img = await sharp(Buffer.from(t.getImage())).flatten({ background: '#000' }).jpeg({ quality: 88 }).toBuffer();
  t.setImage(new Uint8Array(img)).setMimeType('image/jpeg').setURI((t.getURI() || t.getName() || 'tex').replace(/\.png$/i, '') + '.jpg');
}
if (process.env.QUANT !== '0') await doc.transform(quantize());
await io.write(out, doc);
const names = scene.listChildren().map(n => n.getName());
console.log(out, names.length, 'props;', doc.getRoot().listTextures().length, 'textures');

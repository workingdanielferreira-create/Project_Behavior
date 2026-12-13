// v3/tools/assets_bake.mjs — bake the "baked_*" V3 environment kits (garden, jungle, dunes, metropolis) with
// @threenative/procedural-environment (MIT; its scans are CC0, see v3/assets/env/CREDITS.md).
// Needs: npm i @threenative/procedural-environment@0.1.26   (run in a scratch folder, not in the repo)
// Usage: node assets_bake.mjs            -> bake/kits/<theme>/<Piece>.glb, one file per piece, triangle counts printed
// Then:  node assets_kit.mjs v3/assets/env/baked_<theme>.glb 1024 bake/kits/<theme>/*.glb
// (pieces over the envkits.js budget were dropped by hand before merging: metropolis HVAC, Drain, Tire, Transformer, Signal)
import * as E from '@threenative/procedural-environment';
import fs from 'fs'; import path from 'path';
const R = 'bake/kits', log = [];
async function veg(theme, name, preset, seed, lod) {
  const dir = path.join(R, '_tmp'); const r = await E.bakeVegetation({ preset, seed, lods: [lod], out: dir });
  const f = r[0]; fs.mkdirSync(path.join(R, theme), { recursive: true }); fs.renameSync(f.path, path.join(R, theme, name + '.glb')); log.push([theme, name, f.triangles]); }
async function city(theme, name, module, o) {
  const dir = path.join(R, '_tmp'); try { const r = await E.bakeCity({ module, out: dir, ...o });
  const f = r[0]; fs.mkdirSync(path.join(R, theme), { recursive: true }); fs.renameSync(f.path, path.join(R, theme, name + '.glb')); log.push([theme, name, f.triangles]); }
  catch (e) { log.push([theme, name, 'FAIL ' + ((e.cause && e.cause.code) || e.message.slice(0, 50))]); } }
const T = (t, fn) => fn(t);
// ---- garden: sakura / maple / ginkgo / bamboo, flowers and soft grass
for (const s of [1, 2, 3]) await veg('garden', 'Sakura_' + s, 'sakura', s, 2);
for (const s of [1, 2]) await veg('garden', 'Maple_' + s, 'jmaple', s, 2);
for (const s of [1, 2]) await veg('garden', 'Ginkgo_' + s, 'ginkgo', s, 2);
for (const s of [1, 2]) await veg('garden', 'Bamboo_' + s, 'bamboo', s, 2);
for (const s of [4, 5]) await veg('garden', 'Sakura_Grand_' + s, 'sakura', s, 1);
await veg('garden', 'Ginkgo_Grand_3', 'ginkgo', 3, 1);
for (const p of ['lushgrass', 'meadowgrass', 'seedgrass', 'clover', 'daisy', 'bluebell', 'lavender', 'sasa', 'plume', 'poppy', 'fireweed']) for (const s of [1, 2]) await veg('garden', 'Cover_' + p + '_' + s, p, s, 0);
for (const p of ['azalea', 'hazel', 'blueberry']) await veg('garden', 'Shrub_' + p, p, 1, 0);
// ---- jungle: tropical giants, palms, ferns
for (const s of [1, 2]) await veg('jungle', 'Kapok_' + s, 'kapok', s, 2);
for (const s of [1, 2]) await veg('jungle', 'Jacaranda_' + s, 'jacaranda', s, 2);
for (const s of [1, 2]) await veg('jungle', 'Araucaria_' + s, 'araucaria', s, 2);
for (const s of [1, 2, 3]) await veg('jungle', 'Coconut_' + s, 'coconut', s, 1);
await veg('jungle', 'Banana_1', 'banana', 1, 1);
for (const s of [3, 4]) await veg('jungle', 'Kapok_Grand_' + s, 'kapok', s, 1);
await veg('jungle', 'Baobab_Grand_1', 'baobab', 1, 1);
for (const p of ['lushgrass', 'sasa', 'swordfern', 'bracken', 'treefernling', 'reeds', 'tussock', 'clover']) for (const s of [1, 2]) await veg('jungle', 'Cover_' + p + '_' + s, p, s, 0);
for (const p of ['elephantear', 'bromeliad', 'salal']) await veg('jungle', 'Shrub_' + p, p, 1, 0);
// ---- dunes: desert / savanna flora
for (const s of [1, 2]) await veg('dunes', 'Acacia_' + s, 'acacia', s, 2);
for (const s of [1, 2, 3]) await veg('dunes', 'Saguaro_' + s, 'saguaro', s, 0);
for (const s of [1, 2]) await veg('dunes', 'Joshua_' + s, 'joshua', s, 1);
for (const s of [1, 2]) await veg('dunes', 'FanPalm_' + s, 'fanpalm', s, 1);
await veg('dunes', 'Baobab_Grand_2', 'baobab', 2, 1);
for (const p of ['drygrass', 'bunchgrass', 'savannagrass', 'marigold']) for (const s of [1, 2]) await veg('dunes', 'Cover_' + p + '_' + s, p, s, 0);
for (const p of ['agave', 'creosote', 'thornbush', 'rosemary']) await veg('dunes', 'Shrub_' + p, p, 1, 0);
// ---- metropolis: towers, blocks, street furniture
for (const [n, f, seed] of [['Tower_A', 12, 1], ['Tower_B', 9, 2], ['Tower_C', 7, 3]]) await city('metropolis', n, 'skyscraper', { floors: f, seed, detail: 0 });
for (const [n, m, f, seed] of [['Office_A', 'office', 6, 1], ['Office_B', 'office', 4, 2], ['Apartments_A', 'apartments', 5, 1], ['Apartments_B', 'apartments', 3, 2],
  ['Store_A', 'store', 2, 1], ['Store_B', 'store', 2, 2], ['Rowhouses_A', 'rowhouses', 3, 1], ['Warehouse_A', 'warehouse', 2, 1], ['Garage_A', 'garage', 2, 1], ['House_A', 'house', 2, 1]])
  await city('metropolis', n, m, { floors: f, seed, detail: 0, dressing: false });
for (const [n, m] of [['Lamp', 'lamp'], ['Signal', 'signal'], ['Shelter', 'shelter'], ['Hydrant', 'hydrant'], ['Mailbox', 'civic-mailbox'], ['Dumpster', 'civic-dumpster'],
  ['HVAC', 'civic-hvac'], ['Antenna', 'civic-antenna'], ['Transformer', 'civic-transformer'], ['Manhole', 'civic-manhole'], ['Drain', 'civic-drain'], ['Barrier', 'barrier'], ['Tire', 'tire'], ['Kerb', 'kerb']])
  await city('metropolis', n, m, { detail: 0 });
for (const p of ['lushgrass', 'clover']) await veg('metropolis', 'Cover_' + p, p, 1, 0);
fs.rmSync(path.join(R, '_tmp'), { recursive: true, force: true });
for (const l of log) console.log(l.join('\t'));

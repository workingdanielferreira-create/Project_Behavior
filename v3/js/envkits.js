'use strict';
/* Environment kits (Doodo 2026-12-13: "use the recently acquired environmental assets in the world's environment").
   The CC0 art packs in v3/assets/env/<kit>.glb (one top-level node per prop, see v3/assets/env/CREDITS.md) dress the
   planets. Doodo picked ONE FULL THEME PER PLANET: each planet of the planet system is dressed end to end by one theme
   (World Studio 3D section "Environment kits": Planet 1 / 2 / 3 theme):
     nature  - Stylized Nature: trees, grass, flowers, ferns, pebbles, rocks; rock faces and giant twisted trees
     village - Medieval Village houses (assembled from the modular walls / roofs) + Fantasy Props (crates, barrels, stalls ...)
     city    - Downtown City blocks, brick column pillars, bollards / planters / AC units
     scifi   - Modular Sci-Fi rooms (4 m cells), column pillars, crates / barrels / terminals; no trees
   world3d.js asks this file for the pieces (EnvKits.make); if a kit is not loaded yet (or missing) the world uses its
   hand-made shapes and EnvKits.onLoad tells the host (planet.js / World Studio 3D) to rebuild once the art is in.
   Loading: XMLHttpRequest on file:// (run_v3.bat starts the game with --allow-file-access-from-files); World Studio 3D
   can also read the files through a picked folder (EnvKits.source). Each kit is parsed once; a part's geometry is
   de-quantized and baked once on first use (shared by every copy); materials become cel (toon) copies per world. */
const EnvKits = (function () {
const FILES = {nature: 'stylized_nature', props: 'fantasy_props', village: 'medieval_village', scifi: 'scifi', city: 'downtown_city', rocks: 'polyhaven_rocks',
  // baked with @threenative/procedural-environment (MIT generators, CC0 scans): textured leaf cards / flowers / towers, see CREDITS.md
  garden: 'baked_garden', jungle: 'baked_jungle', dunes: 'baked_dunes', metro: 'baked_metropolis',
  vehicles: 'vehicles'};   // Kenney Car Kit (CC0): cars, trucks, tractor, cones, crash debris (Regions: towns, farms)
// the game page sits in v3/, the studios in v3/tools/: try the likely folder first (a miss only logs a 'not found')
const BASES = (typeof location !== 'undefined' && /\/tools\/[^/]*$/.test(location.pathname)) ? ['../assets/env/', 'assets/env/'] : ['assets/env/', '../assets/env/', 'v3/assets/env/'];
const K = {};          // kit -> {state: 0 loading / 1 ok / -1 failed, nodes: {name: Object3D}, parts: {name: part}, wait: []}
const LISTEN = [];     // onLoad callbacks
let source = null;     // optional async (fileName) -> ArrayBuffer | null (World Studio 3D folder link)
const seq = (base, a, b) => { const o = []; for (let i = a; i <= b; i++) o.push(base + i); return o; };

/* ---------------------------------------------------------------- themes
   Each list entry: part name, or [part name, kit] when the part is not in the theme's main kit. h = wanted height range
   (m, before the section's size %), so every pack lands at the game's scale (a fighter is 1.8 m). */
const THEMES = {
  nature: {label: 'Nature', kits: ['nature', 'rocks'], kit: 'nature',
    trees: {pine: {list: seq('Pine_', 1, 5), h: [5, 8]}, round: {list: seq('CommonTree_', 1, 5), h: [4.5, 7.5]}, dead: {list: seq('DeadTree_', 1, 5), h: [4.5, 8]},
      twisted: {list: seq('TwistedTree_', 1, 5), h: [7, 10]}},
    grass: {list: ['Grass_Common_Short', 'Grass_Common_Tall', 'Grass_Wispy_Short', 'Grass_Wispy_Tall', 'Clover_1', 'Clover_2', 'Fern_1', 'Plant_1', 'Plant_7', 'Flower_3_Single', 'Flower_4_Single', 'Flower_3_Group', 'Mushroom_Common'], h: [.35, .8]},
    stones: {list: seq('Pebble_Round_', 1, 5).concat(seq('Pebble_Square_', 1, 6)), h: [.12, .3], wide: true},
    pillars: {list: ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'], h: [3.2, 6], stack: ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3']},
    columns: {list: ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'], h: [3, 5]},
    props: {list: ['Bush_Common', 'Bush_Common_Flowers', 'Plant_1_Big', 'Flower_4_Group', 'Flower_3_Group'], h: [.8, 1.6]},
    builds: ['grand_tree', 'rock_face']},
  village: {label: 'Medieval village', kits: ['village', 'props', 'nature'], kit: 'village',
    trees: {pine: {list: [['Pine_1', 'nature'], ['Pine_3', 'nature']], h: [5, 7.5]}, round: {list: seq('CommonTree_', 1, 5).map(n => [n, 'nature']), h: [4.5, 7]},
      dead: {list: [['DeadTree_1', 'nature'], ['DeadTree_2', 'nature']], h: [4, 6.5]}, twisted: {list: seq('CommonTree_', 1, 5).map(n => [n, 'nature']), h: [4.5, 7]}},
    grass: {list: [['Grass_Common_Short', 'nature'], ['Grass_Wispy_Short', 'nature'], ['Clover_1', 'nature'], ['Flower_4_Single', 'nature']], h: [.3, .6]},
    stones: {list: ['Prop_Brick1', 'Prop_Brick2', 'Prop_Brick3', 'Prop_Brick4', ['Pebble_Square_1', 'nature'], ['Pebble_Square_3', 'nature']], h: [.15, .3], wide: true},
    pillars: {list: [['Rock_Medium_1', 'nature'], ['Rock_Medium_3', 'nature']], h: [2.6, 4.5], stack: [['Crate_Wooden', 'props'], ['Barrel', 'props'], 'Prop_Crate']},
    columns: {list: [['Stall_Empty', 'props'], ['Stall_Cart_Empty', 'props'], 'Prop_Wagon'], h: null},
    props: {list: [['Barrel', 'props'], ['Barrel_Apples', 'props'], ['Crate_Wooden', 'props'], 'Prop_Crate', ['FarmCrate_Apple', 'props'], ['FarmCrate_Carrot', 'props'], ['Bench', 'props'],
      ['Anvil_Log', 'props'], ['WeaponStand', 'props'], ['Dummy', 'props'], ['Cauldron', 'props'], ['Whetstone', 'props'], ['Workbench', 'props'], ['Table_Large', 'props'],
      ['Vase_2', 'props'], 'Prop_WoodenFence_Single', ['Barrel_Holder', 'props'], ['CandleStick_Stand', 'props'], ['Cage_Small', 'props'], ['Bag', 'props']], h: null},
    builds: ['house', 'house', 'house', 'tower_house'], budget: {props: 3200}},
  city: {label: 'City', kits: ['city', 'nature', 'props'], kit: 'city',
    trees: {pine: {list: [['CommonTree_3', 'nature'], ['CommonTree_4', 'nature']], h: [5, 7]}, round: {list: seq('CommonTree_', 1, 5).map(n => [n, 'nature']), h: [4.5, 6.5]},
      dead: {list: [['DeadTree_1', 'nature']], h: [4, 6]}, twisted: {list: [['CommonTree_2', 'nature']], h: [4.5, 6.5]}},
    grass: {list: [['Grass_Common_Short', 'nature'], ['Grass_Wispy_Short', 'nature']], h: [.25, .5]},
    stones: {list: ['Prop_Drain', 'Prop_ManholeCover', ['Pebble_Square_2', 'nature'], ['Pebble_Square_4', 'nature']], h: null, wide: true},
    pillars: {list: ['pillar:metal'], h: [4, 7], stack: ['Metal_Column_Bottom', 'Metal_Column_Center', 'Metal_Column_Top']},
    columns: {list: ['Prop_Planter_Single', 'Sidewalk_Planter'], h: null},
    props: {list: ['Prop_Bollard', 'Prop_ACUnit', 'Prop_Planter_Single', ['Crate_Metal', 'props'], ['Bucket_Metal', 'props'], ['Barrel', 'props'], ['Bench', 'props']], h: null},
    builds: ['Building_Small_1', 'Building_Medium_2_001', 'Building_Large_2']},
  scifi: {label: 'Sci-fi', kits: ['scifi', 'nature'], kit: 'scifi', noTrees: true,
    trees: null,
    grass: {list: ['Prop_Vent_Small', 'Prop_Clamp', 'Prop_Light_Floor', 'Prop_Cable_1'], h: null},
    stones: {list: seq('Pebble_Square_', 1, 6).map(n => [n, 'nature']), h: [.2, .45], wide: true},   // (the Poly Haven moon rocks are 3-10k triangles each: too heavy for thousands)
    pillars: {list: ['Column_Round', 'Column_Hollow', 'Column_Pipes', 'Column_Simple'], h: [3.5, 6.5], stack: ['Prop_Crate3', 'Prop_Crate4', 'Prop_Barrel_Large']},
    columns: {list: ['Column_Large_Straight'], h: [6, 9]},
    props: {list: ['Prop_Barrel_Large', 'Prop_Crate3', 'Prop_Crate4', 'Prop_Computer', 'Prop_Chest', 'Prop_ItemHolder', 'Prop_Fan_Small', 'Prop_PipeHolder'], h: null},
    builds: ['room', 'room', 'pad']}  ,
  /* Baked themes (2026-12-13, "small and efficient, but must not look low poly"): textured leaf-card trees at their
     lightest LOD (1.3-4k triangles), real flower / grass clumps (50-500 triangles), all swaying in the wind (WIND below).
     'part:<name>' in builds = that whole piece of the theme's kit as a set piece (a grand tree, a tower). */
  garden: {label: 'Sakura garden (baked)', kits: ['garden', 'nature', 'rocks'], kit: 'garden',
    trees: {pine: {list: ['Bamboo_1', 'Bamboo_2'], h: [6, 9]}, round: {list: seq('Sakura_', 1, 3), h: [4.5, 7]}, dead: {list: ['Maple_1', 'Maple_2'], h: [3.5, 5.5]},
      twisted: {list: ['Ginkgo_1', 'Ginkgo_2'], h: [6, 9]}},
    grass: {list: ['lushgrass', 'meadowgrass', 'seedgrass', 'clover', 'daisy', 'bluebell', 'lavender', 'sasa', 'plume', 'poppy', 'fireweed'].flatMap(n => ['Cover_' + n + '_1', 'Cover_' + n + '_2']), h: [.3, .7]},
    stones: {list: seq('Pebble_Round_', 1, 5).map(n => [n, 'nature']), h: [.12, .3], wide: true},
    pillars: {list: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']], h: [3.2, 6], stack: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']]},
    columns: {list: [['Rock_Medium_1', 'nature'], ['Rock_Medium_3', 'nature']], h: [3, 5]},
    props: {list: ['Shrub_azalea', 'Shrub_hazel', 'Shrub_blueberry'], h: [.8, 1.6]},
    builds: ['part:Sakura_Grand_4', 'part:Sakura_Grand_5', 'part:Ginkgo_Grand_3', 'rock_face'], grand: [9, 13]},
  jungle: {label: 'Jungle (baked)', kits: ['jungle', 'nature', 'rocks'], kit: 'jungle',
    trees: {pine: {list: ['Araucaria_1', 'Araucaria_2'], h: [7, 10]}, round: {list: ['Kapok_1', 'Kapok_2'], h: [6, 9]}, dead: {list: seq('Coconut_', 1, 3), h: [5, 8]},
      twisted: {list: ['Jacaranda_1', 'Jacaranda_2'], h: [5, 8]}},
    grass: {list: ['lushgrass', 'sasa', 'swordfern', 'bracken', 'treefernling', 'reeds', 'tussock', 'clover'].flatMap(n => ['Cover_' + n + '_1', 'Cover_' + n + '_2']), h: [.35, .9]},
    stones: {list: seq('Pebble_Round_', 1, 5).map(n => [n, 'nature']), h: [.12, .3], wide: true},
    pillars: {list: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']], h: [3.2, 6], stack: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']]},
    columns: {list: [['Rock_Medium_2', 'nature']], h: [3, 5]},
    props: {list: ['Shrub_elephantear', 'Shrub_bromeliad', 'Shrub_salal', 'Banana_1'], h: [.9, 2.2]},
    builds: ['part:Kapok_Grand_3', 'part:Kapok_Grand_4', 'part:Baobab_Grand_1', 'rock_face'], grand: [10, 14]},
  dunes: {label: 'Desert dunes (baked)', kits: ['dunes', 'nature', 'rocks'], kit: 'dunes',
    trees: {pine: {list: seq('Saguaro_', 1, 3), h: [3, 5.5]}, round: {list: ['Acacia_1', 'Acacia_2'], h: [4, 6.5]}, dead: {list: ['Joshua_1', 'Joshua_2'], h: [3.5, 6]},
      twisted: {list: ['FanPalm_1', 'FanPalm_2'], h: [4.5, 7]}},
    grass: {list: ['drygrass', 'bunchgrass', 'savannagrass', 'marigold'].flatMap(n => ['Cover_' + n + '_1', 'Cover_' + n + '_2']), h: [.3, .7]},
    stones: {list: seq('Pebble_Square_', 1, 6).map(n => [n, 'nature']), h: [.12, .3], wide: true},
    pillars: {list: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']], h: [3.5, 7], stack: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']]},
    columns: {list: [['Rock_Medium_3', 'nature']], h: [3, 5]},
    props: {list: ['Shrub_agave', 'Shrub_creosote', 'Shrub_thornbush', 'Shrub_rosemary'], h: [.7, 1.5]},
    builds: ['part:Baobab_Grand_2', 'rock_face', 'rock_face'], grand: [8, 11]},
  metropolis: {label: 'Metropolis (baked)', kits: ['metro', 'city', 'garden', 'props'], kit: 'metro',
    trees: {pine: {list: [['Ginkgo_1', 'garden'], ['Ginkgo_2', 'garden']], h: [5, 7]}, round: {list: seq('Sakura_', 1, 3).map(n => [n, 'garden']), h: [4.5, 6.5]},
      dead: {list: [['Maple_1', 'garden']], h: [3.5, 5]}, twisted: {list: [['Maple_2', 'garden']], h: [3.5, 5]}},
    grass: {list: ['Cover_lushgrass', 'Cover_clover'], h: [.25, .5]},
    stones: {list: ['Manhole', ['Prop_Drain', 'city'], ['Prop_ManholeCover', 'city']], h: null, wide: true},
    pillars: {list: ['pillar:metal'], h: [4, 7], stack: [['Crate_Metal', 'props'], ['Barrel', 'props'], 'Dumpster']},
    columns: {list: ['Lamp', 'Shelter', 'Antenna'], h: null},
    props: {list: ['Hydrant', 'Mailbox', 'Dumpster', 'Barrier', 'Kerb', ['Prop_Bollard', 'city'], ['Prop_Planter_Single', 'city']], h: null},
    builds: ['part:Tower_A', 'part:Tower_B', 'part:Tower_C', 'part:Office_A', 'part:Office_B', 'part:Apartments_A', 'part:Apartments_B', 'part:Store_A', 'part:Store_B', 'part:Rowhouses_A', 'part:Warehouse_A', 'part:House_A'],
    budget: {props: 3200}}
};
const THEME_IDS = Object.keys(THEMES);

/* ---------------------------------------------------------------- loading */
function xhr(url) { return new Promise(res => { try { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer';
  x.onload = () => res((x.status === 0 || x.status === 200) && x.response && x.response.byteLength > 20 ? x.response : null); x.onerror = () => res(null); x.send(); } catch (e) { res(null); } }); }
async function fetchKit(file) { for (const b of BASES) { const r = await xhr(b + file + '.glb'); if (r) return r; }
  if (source) { try { const r = await source(file + '.glb'); if (r) return r; } catch (e) {} } return null; }
function loadKit(kit) {
  let E = K[kit]; if (E) return E.p; E = K[kit] = {state: 0, nodes: {}, parts: {}};
  E.p = fetchKit(FILES[kit]).then(buf => new Promise(res => {
    if (!buf || !THREE.GLTFLoader) { E.state = -1; res(false); return; }
    new THREE.GLTFLoader().parse(buf, '', g => { g.scene.updateMatrixWorld(true); g.scene.children.forEach(c => { E.nodes[c.name] = c; });
      // the game renders in linear space (no output encoding): show the packs' sRGB textures as authored
      g.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => ['map', 'emissiveMap'].forEach(k => { if (m[k]) { m[k].encoding = THREE.LinearEncoding; m[k].needsUpdate = true; } })); }); E.state = 1; res(true); },
      err => { console.warn('PB3: env kit failed', kit, err); E.state = -1; res(false); }); }));
  return E.p; }
// load every kit the given themes need; done(anyNew) when all settled. A kit that fails stays failed (the theme then
// falls back to the hand-made shapes) until EnvKits.retry() (e.g. after World Studio 3D links the art folder).
function load(themes, done) { const need = new Set(); (themes || THEME_IDS).forEach(t => { const T = THEMES[t]; if (T) T.kits.forEach(k => need.add(k)); });
  const before = [...need].filter(k => K[k] && K[k].state === 1).length;
  return Promise.all([...need].map(loadKit)).then(() => { const now = [...need].filter(k => K[k].state === 1).length;
    if (now > before) LISTEN.forEach(f => { try { f(); } catch (e) { console.error(e); } }); if (done) done(now > before); }); }
// load single kits (Regions need kits outside the planet's theme); done(anyNew); new art tells the hosts to rebuild
function loadKits(kits, done) { const before = kits.filter(k => K[k] && K[k].state === 1).length;
  return Promise.all(kits.map(loadKit)).then(() => { const now = kits.filter(k => K[k] && K[k].state === 1).length;
    if (now > before) LISTEN.forEach(f => { try { f(); } catch (e) { console.error(e); } }); if (done) done(now > before); }); }
function retry() { for (const k in K) if (K[k].state === -1) delete K[k]; }
function ready(theme) { const T = THEMES[theme]; return !!T && T.kits.every(k => K[k] && K[k].state === 1); }
function wanted(theme) { const T = THEMES[theme]; return !!T && T.kits.some(k => !K[k] || K[k].state === 0); }

/* ---------------------------------------------------------------- parts (baked once) */
const DQ = {Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535};
function floatAttr(a) { if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) return a.clone();
  const n = a.count, s = a.itemSize, out = new Float32Array(n * s), d = a.normalized ? DQ[a.array.constructor.name] || 1 : 1;
  for (let i = 0; i < n; i++) for (let k = 0; k < s; k++) { let v = a.getComponent ? a.getComponent(i, k) : (k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i)); v /= d; if (a.normalized && d !== 255 && d !== 65535) v = Math.max(-1, v); out[i * s + k] = v; }
  return new THREE.BufferAttribute(out, s); }
// a part = the node's meshes with their transforms baked into float geometry: {meshes: [{geo, mat}], box}
function part(kit, name) {
  const E = K[kit]; if (!E || E.state !== 1) return null; if (E.parts[name] !== undefined) return E.parts[name];
  const node = E.nodes[name]; if (!node) { E.parts[name] = null; return null; }
  const meshes = [], box = new THREE.Box3();
  node.traverse(o => { if (!o.isMesh || !o.geometry) return; const src = o.geometry, geo = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) if (src.attributes[k]) geo.setAttribute(k, floatAttr(src.attributes[k]));
    // the baked kits colour grass / leaf scans per vertex (COLOR_0, linear): keep it, as sRGB like the textures
    if (src.attributes.color && o.material && [].concat(o.material)[0].vertexColors) { const c = floatAttr(src.attributes.color), a = c.array;
      for (let i = 0; i < a.length; i++) if (c.itemSize < 4 || i % 4 !== 3) a[i] = a[i] <= .0031308 ? a[i] * 12.92 : 1.055 * Math.pow(a[i], 1 / 2.4) - .055;
      geo.setAttribute('color', c); }
    if (src.index) geo.setIndex(src.index.clone());
    geo.applyMatrix4(o.matrixWorld); if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.computeBoundingBox(); box.union(geo.boundingBox);
    (Array.isArray(o.material) ? [o.material[0]] : [o.material]).forEach(m => meshes.push({geo, mat: m, tris: (geo.index ? geo.index.count : geo.attributes.position.count) / 3})); });
  E.parts[name] = meshes.length ? {meshes, box, name, tris: meshes.reduce((a, m) => a + m.tris, 0)} : null; return E.parts[name]; }
/* Triangle budget per piece (efficiency first, Doodo 2026-12-12): a world holds hundreds of trees / props, so pieces over
   the budget are left out of a list while lighter ones are in it (a theme can raise one: THEMES[t].budget). */
const BUDGET = {trees: 4200, grass: 700, stones: 250, props: 3000, pillars: 3000, columns: 3000};
const INK_MAX = 2600;   // no ink copy on meshes heavier than this (it would double them)
function partOf(theme, entry) { const T = THEMES[theme]; if (Array.isArray(entry)) return part(entry[1], entry[0]); return part(T.kit, entry); }

/* ---------------------------------------------------------------- per-world materials + ink */
// world: the World3D world (its grad map, nb() defines, palette); tint: 0..1 toward the look colour for plants / ground
const PLANT = /leaf|leaves|foliage|grass|flower|vine|clover|plant|fern|bush/i, BARK = /bark|trunk/i, ROCKY = /rock|path|pebble|stone|moon/i;
function matFor(world, m, tint) {
  const W = world._kitMats || (world._kitMats = new Map()); let c = W.get(m); if (c) return c;
  const alpha = m.alphaTest > 0 || (m.userData && m.userData.alphaMode === 'MASK'), blend = !!m.transparent && m.opacity < 1 || (m.userData && m.userData.alphaMode === 'BLEND');
  const col = m.color ? m.color.clone() : new THREE.Color(1, 1, 1), pal = world.pal, nm = m.name || '';
  const pc = PLANT.test(nm) ? pal.leaf[0] : BARK.test(nm) ? pal.trunk : ROCKY.test(nm) ? pal.rock[0] : null;
  if (pc != null && tint > 0) col.lerp(new THREE.Color(pc).multiplyScalar(1.6), tint * .6);
  c = new THREE.MeshToonMaterial({color: col, map: m.map || null, gradientMap: world.grad, side: THREE.DoubleSide, vertexColors: !!m.vertexColors,
    alphaTest: alpha ? Math.max(.4, m.alphaTest || .5) : 0, transparent: blend && !alpha, opacity: blend ? Math.max(.35, m.opacity) : 1, depthWrite: !(blend && !alpha)});
  if (m.emissive && m.emissive.getHex()) { c.emissive = m.emissive.clone(); if (m.emissiveMap) c.emissiveMap = m.emissiveMap; }
  c.defines = Object.assign({}, c.defines || {}, {PB_NOBEND: ''}); c.userData.kitAlpha = alpha || blend;
  if (PLANT.test(nm) && alpha && world.cfg.kits && world.cfg.kits.wind_pct !== 0) addWind(c, (world.cfg.kits.wind_pct == null ? 100 : world.cfg.kits.wind_pct) / 100);
  W.set(m, c); return c; }
/* Wind (2026-12-13): grass, flowers and leaves sway on the GPU, no extra geometry or CPU work. The bend grows with the
   height above the piece's base (soft cap, so a 10 m tree moves ~0.5 m at the top and a 0.5 m tuft ~5 cm) and each
   instance / copy gets its own phase from where it stands, so a field ripples instead of swinging in step. */
const WIND = {value: 0};
if (typeof requestAnimationFrame !== 'undefined') { const tick = t => { WIND.value = t / 1000; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
function addWind(mat, k) { const A = {value: .11 * k};
  mat.onBeforeCompile = sh => { sh.uniforms.pbT = WIND; sh.uniforms.pbWA = A;
    sh.vertexShader = 'uniform float pbT;\nuniform float pbWA;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 pbP = instanceMatrix[3].xyz;
      #else
        vec3 pbP = modelMatrix[3].xyz;
      #endif
      float pbH = max(transformed.y, 0.0), pbPh = dot(pbP, vec3(.37, .21, .29)) * 3.0;
      float pbS = pbWA * pbH / (1.0 + .15 * pbH);
      transformed.x += pbS * (sin(pbT * 1.7 + pbPh) * .7 + sin(pbT * 3.3 + pbPh * 1.9 + transformed.y) * .3);
      transformed.z += pbS * .55 * cos(pbT * 1.3 + pbPh * 1.3);`); };
  mat.customProgramCacheKey = () => 'pbKitWind'; mat.userData.wind = A; }
// back-face ink pushed out along the normal (works on any mesh, unlike the hand-made shapes' scaled copies)
function inkFor(world) { if (world._kitInk) return world._kitInk;
  const m = new THREE.MeshBasicMaterial({color: 0x04050b, side: THREE.BackSide}); m.defines = {PB_NOBEND: ''}; const U = {value: .035};
  m.onBeforeCompile = sh => { sh.uniforms.pbInk = U; sh.vertexShader = 'uniform float pbInk;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize( normal ) * pbInk;'); };
  m.customProgramCacheKey = () => 'pbKitInk'; m.userData.U = U; world._kitInk = m; return m; }
function disposeWorld(world) { if (world._kitMats) { world._kitMats.forEach(m => m.dispose()); world._kitMats = null; } if (world._kitInk) { world._kitInk.dispose(); world._kitInk = null; } }

/* A copy of a part, standing on y = 0 and centred in x / z (centre: false keeps the pack's own origin), scaled by s.
   Returns {g: Group, h, r (footprint radius), w, d (footprint size)}. ink: outline on solid meshes. */
function build(world, p, s, o) { o = o || {}; const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const b = p.box, cx = o.centre === false ? 0 : (b.min.x + b.max.x) / 2, cz = o.centre === false ? 0 : (b.min.z + b.max.z) / 2;
  inner.position.set(-cx * s, -b.min.y * s, -cz * s); inner.scale.setScalar(s);
  const tint = o.tint == null ? .35 : o.tint, inkOn = o.ink !== false && world.cfg.kits && world.cfg.kits.outline !== false, ink = inkOn ? inkFor(world) : null;
  const flat = (b.max.y - b.min.y) * s < .06;
  for (const mm of p.meshes) { const mat = matFor(world, mm.mat, tint); const mesh = new THREE.Mesh(mm.geo, mat); inner.add(mesh);
    if (ink && !mat.userData.kitAlpha && !flat && mm.tris <= INK_MAX) { const im = new THREE.Mesh(mm.geo, ink); im.scale.setScalar(1); mesh.add(im); } }
  const w = (b.max.x - b.min.x) * s, d = (b.max.z - b.min.z) * s;
  return {g, h: (b.max.y - b.min.y) * s, r: Math.max(.2, Math.min(w, d) * .45), w, d}; }
// a random entry of a theme list as a built copy at wanted height h (or natural size x s when the list has no h range)
function make(world, theme, key, sub, s) {
  const T = THEMES[theme]; if (!T) return null; let L = T[key]; if (L && sub) L = L[sub]; if (!L || !L.list || !L.list.length) return null;
  const cap = (T.budget && T.budget[key]) || BUDGET[key] || 1e9, light = L.list.filter(e => { const q = partOf(theme, e); return q && q.tris <= cap; }), list = light.length ? light : L.list;
  for (let k = 0; k < 4; k++) { const e = world.pick(list); const p = partOf(theme, e); if (!p) continue;
    const ph = Math.max(.02, p.box.max.y - p.box.min.y); let sc = s;
    if (L.h) { const want = world.r(L.h[0], L.h[1]) * s; sc = L.wide ? want / Math.max(.02, Math.max(p.box.max.x - p.box.min.x, p.box.max.z - p.box.min.z)) : want / ph; }
    const out = build(world, p, sc, {tint: (world.cfg.kits ? world.cfg.kits.tint_pct : 35) / 100}); out.name = p.name; out.p = p; out.sc = sc; return out; }
  return null; }

return {FILES, THEMES, THEME_IDS, BUDGET, load, loadKit, loadKits, addWind, retry, ready, wanted, part, partOf, build, make, matFor, inkFor, disposeWorld,
  onLoad: f => { LISTEN.push(f); }, set source(f) { source = f; }, get source() { return source; }, state: k => K[k] ? K[k].state : null};
})();
if (typeof window !== 'undefined') window.EnvKits = EnvKits;

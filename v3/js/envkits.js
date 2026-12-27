'use strict';
/* Environment kits (Doodo 2026-12-13: "use the recently acquired environmental assets in the world's environment").
   The art packs in v3/assets/env/<kit>.glb (one top-level node per prop, see v3/assets/env/CREDITS.md) dress the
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
  vehicles: 'vehicles',   // Kenney Car Kit (CC0): cars, trucks, tractor, cones, crash debris (Regions: towns, farms)
  ruins: 'dungeon_ruins',   // Quaternius LowPoly Modular Dungeon (CC0, opengameart.org/content/lowpoly-modular-dungeon-pack): stone walls, columns, arches, stairs -> breakable ruins
  ruins2: 'modular_ruins',   // Quaternius Ultimate Modular Ruins (CC0, quaternius.com/packs/ultimatemodularruins.html): broken / overgrown walls, arches, stairs, statues -> temples, arcades
  // Mr D's own downloads (2026-12-26, credits in v3/assets/env/CREDITS.md): see SETS
  slum: 'slum_village', giants: 'giant_trees', navy: 'navy_ship', space: 'black_hole', people: 'townspeople'};
/* model sets: every piece of these kits gets its own tile in the Asset painter. [kit, painter group, what the set is, {piece: label}] */
const SETS = [
  ['giants', 'Trees', 'the giant trees', {Banyan_tree: 'Banyan tree (giant)', Old_tree: 'Old autumn tree (giant)'}],
  ['slum', 'Buildings', 'the slum village', {Hut_corner: 'Slum hut', Hut_front: 'Slum hut with porch', Hut_wooden: 'Wooden slum hut', Hut_wooden_front: 'Wooden slum hut, open front', Big_house: 'Big tin house', Big_house_open: 'Big tin house, open sides', Big_house_open_back: 'Big tin house, open back', Market_shelter: 'Market shelter'}],
  ['slum', 'Props', 'the slum village', {Walkway_side: 'Wooden platform', Walkway_narrow: 'Narrow walkway', Walkway_end: 'Walkway end', Walkway_stairs: 'Walkway corner', Fence: 'Tin fence', Barricade: 'Striped barricade', Roof_sheet: 'Roof sheet', Tarpaulin: 'Blue tarpaulin', Tyres: 'Tyre', Barrel: 'Blue barrel', Water_barrel: 'Rusty barrel', Box: 'Plastic crate', Wooden_crate: 'Wooden crate', Crate_stack: 'Stack of crates', Hen_cage: 'Hen cages', Air_conditioner: 'Air conditioner', Hoops: 'Barrel hoops', Sign_post: 'Wooden sign post', Power_pole_cable: 'Power poles with cable', Power_pole_cable_half: 'Power pole, loose cable'}],
  ['navy', 'Vehicles & ships', 'the navy ship', {Patrol_ship: 'Navy patrol ship'}],
  ['space', 'Rocks & crystals', 'the black hole', {Black_hole: 'Black hole'}],
  ['people', 'People', 'the townspeople (they stand still)', Object.fromEntries([['Man', 12], ['Woman', 10]].flatMap(([k, n]) => Array.from({length: n}, (_, i) => [k + '_' + String(i + 1).padStart(2, '0'), k + ' ' + (i + 1)])))]];
const LOCAL = typeof PB_LOCAL !== 'undefined' ? PB_LOCAL : {};   // the PC-only pack: its kits lie in v3/local/env
Object.assign(FILES, LOCAL.kits || {}); SETS.push(...(LOCAL.sets || []));
const CURVE = new Set(LOCAL.curve || []);   // 'kit:piece' = a wide flat sheet of ground: bent to the planet it lies on, or its edges would hang in the air
// a copy of part geometry geo laid round a planet of radius R (m); s = its scale, (cx, y0, cz) = the spot that stays put. Kept per part, radius and size
function curved(geo, R, s, cx, y0, cz) { const C = geo.userData.pbCurve || (geo.userData.pbCurve = {}), key = R.toFixed(2) + '|' + s.toFixed(3); if (C[key]) return C[key];
  const g = geo.clone(), P = g.attributes.position, A = new Float32Array(P.count * 3); g.userData = {};
  for (let i = 0; i < P.count; i++) { const x = P.getX(i) - cx, y = P.getY(i) - y0, z = P.getZ(i) - cz, r = Math.hypot(x, z), a = r * s / R, h = R / s + y, k = r > 1e-6 ? Math.sin(a) * h / r : 1;
    A[i * 3] = cx + x * k; A[i * 3 + 1] = y0 + Math.cos(a) * h - R / s; A[i * 3 + 2] = cz + z * k; }
  g.setAttribute('position', new THREE.BufferAttribute(A, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox(); return C[key] = g; }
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
  nature: {label: 'Nature', kits: ['nature', 'rocks', 'ruins', 'ruins2'], kit: 'nature',
    trees: {pine: {list: seq('Pine_', 1, 5), h: [5, 8]}, round: {list: seq('CommonTree_', 1, 5), h: [4.5, 7.5]}, dead: {list: seq('DeadTree_', 1, 5), h: [4.5, 8]},
      twisted: {list: seq('TwistedTree_', 1, 5), h: [7, 10]}},
    grass: {list: ['Grass_Common_Short', 'Grass_Common_Tall', 'Grass_Wispy_Short', 'Grass_Wispy_Tall', 'Clover_1', 'Clover_2', 'Fern_1', 'Plant_1', 'Plant_7', 'Flower_3_Single', 'Flower_4_Single', 'Flower_3_Group', 'Mushroom_Common'], h: [.35, .8]},
    stones: {list: seq('Pebble_Round_', 1, 5).concat(seq('Pebble_Square_', 1, 6)), h: [.12, .3], wide: true},
    pillars: {list: ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'], h: [3.2, 6], stack: ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3']},
    columns: {list: ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'], h: [3, 5]},
    props: {list: ['Bush_Common', 'Bush_Common_Flowers', 'Plant_1_Big', 'Flower_4_Group', 'Flower_3_Group'], h: [.8, 1.6]},
    builds: ['grand_tree', 'rock_face', 'ruin', 'colonnade', 'temple', 'arcade']},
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
    builds: ['city_block', 'city_block', 'city_block', 'city_tower']},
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
  garden: {label: 'Sakura garden (baked)', kits: ['garden', 'nature', 'rocks', 'ruins', 'ruins2'], kit: 'garden',
    trees: {pine: {list: ['Bamboo_1', 'Bamboo_2'], h: [6, 9]}, round: {list: seq('Sakura_', 1, 3), h: [4.5, 7]}, dead: {list: ['Maple_1', 'Maple_2'], h: [3.5, 5.5]},
      twisted: {list: ['Ginkgo_1', 'Ginkgo_2'], h: [6, 9]}},
    grass: {list: ['lushgrass', 'meadowgrass', 'seedgrass', 'clover', 'daisy', 'bluebell', 'lavender', 'sasa', 'plume', 'poppy', 'fireweed'].flatMap(n => ['Cover_' + n + '_1', 'Cover_' + n + '_2']), h: [.3, .7]},
    stones: {list: seq('Pebble_Round_', 1, 5).map(n => [n, 'nature']), h: [.12, .3], wide: true},
    pillars: {list: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']], h: [3.2, 6], stack: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']]},
    columns: {list: [['Rock_Medium_1', 'nature'], ['Rock_Medium_3', 'nature']], h: [3, 5]},
    props: {list: ['Shrub_azalea', 'Shrub_hazel', 'Shrub_blueberry'], h: [.8, 1.6]},
    builds: ['part:Sakura_Grand_4', 'part:Sakura_Grand_5', 'part:Ginkgo_Grand_3', 'rock_face', 'colonnade', 'arcade'], grand: [9, 13]},
  jungle: {label: 'Jungle (baked)', kits: ['jungle', 'nature', 'rocks', 'ruins', 'ruins2'], kit: 'jungle',
    trees: {pine: {list: ['Araucaria_1', 'Araucaria_2'], h: [7, 10]}, round: {list: ['Kapok_1', 'Kapok_2'], h: [6, 9]}, dead: {list: seq('Coconut_', 1, 3), h: [5, 8]},
      twisted: {list: ['Jacaranda_1', 'Jacaranda_2'], h: [5, 8]}},
    grass: {list: ['lushgrass', 'sasa', 'swordfern', 'bracken', 'treefernling', 'reeds', 'tussock', 'clover'].flatMap(n => ['Cover_' + n + '_1', 'Cover_' + n + '_2']), h: [.35, .9]},
    stones: {list: seq('Pebble_Round_', 1, 5).map(n => [n, 'nature']), h: [.12, .3], wide: true},
    pillars: {list: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']], h: [3.2, 6], stack: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']]},
    columns: {list: [['Rock_Medium_2', 'nature']], h: [3, 5]},
    props: {list: ['Shrub_elephantear', 'Shrub_bromeliad', 'Shrub_salal', 'Banana_1'], h: [.9, 2.2]},
    builds: ['part:Kapok_Grand_3', 'part:Kapok_Grand_4', 'part:Baobab_Grand_1', 'rock_face', 'ruin', 'temple', 'temple'], grand: [10, 14]},
  dunes: {label: 'Desert dunes (baked)', kits: ['dunes', 'nature', 'rocks', 'ruins', 'ruins2'], kit: 'dunes',
    trees: {pine: {list: seq('Saguaro_', 1, 3), h: [3, 5.5]}, round: {list: ['Acacia_1', 'Acacia_2'], h: [4, 6.5]}, dead: {list: ['Joshua_1', 'Joshua_2'], h: [3.5, 6]},
      twisted: {list: ['FanPalm_1', 'FanPalm_2'], h: [4.5, 7]}},
    grass: {list: ['drygrass', 'bunchgrass', 'savannagrass', 'marigold'].flatMap(n => ['Cover_' + n + '_1', 'Cover_' + n + '_2']), h: [.3, .7]},
    stones: {list: seq('Pebble_Square_', 1, 6).map(n => [n, 'nature']), h: [.12, .3], wide: true},
    pillars: {list: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']], h: [3.5, 7], stack: [['Rock_Medium_1', 'nature'], ['Rock_Medium_2', 'nature'], ['Rock_Medium_3', 'nature']]},
    columns: {list: [['Rock_Medium_3', 'nature']], h: [3, 5]},
    props: {list: ['Shrub_agave', 'Shrub_creosote', 'Shrub_thornbush', 'Shrub_rosemary'], h: [.7, 1.5]},
    builds: ['part:Baobab_Grand_2', 'rock_face', 'ruin', 'colonnade', 'temple', 'arcade'], grand: [8, 11]},
  metropolis: {label: 'Metropolis (baked)', kits: ['metro', 'city', 'garden', 'props'], kit: 'metro',
    trees: {pine: {list: [['Ginkgo_1', 'garden'], ['Ginkgo_2', 'garden']], h: [5, 7]}, round: {list: seq('Sakura_', 1, 3).map(n => [n, 'garden']), h: [4.5, 6.5]},
      dead: {list: [['Maple_1', 'garden']], h: [3.5, 5]}, twisted: {list: [['Maple_2', 'garden']], h: [3.5, 5]}},
    grass: {list: ['Cover_lushgrass', 'Cover_clover'], h: [.25, .5]},
    stones: {list: ['Manhole', ['Prop_Drain', 'city'], ['Prop_ManholeCover', 'city']], h: null, wide: true},
    pillars: {list: ['pillar:metal'], h: [4, 7], stack: [['Crate_Metal', 'props'], ['Barrel', 'props'], 'Dumpster']},
    columns: {list: ['Lamp', 'Shelter', 'Antenna'], h: null},
    props: {list: ['Hydrant', 'Mailbox', 'Dumpster', 'Barrier', 'Kerb', ['Prop_Bollard', 'city'], ['Prop_Planter_Single', 'city']], h: null},
    builds: ['city_tower', 'city_tower', 'city_tower', 'city_block', 'city_block'],   // modular (breakable); the baked solid towers / offices / stores are left out
    budget: {props: 3200}}
};
const THEME_IDS = Object.keys(THEMES);

/* Material class of a piece (2026-12-25, for destruction: HP, how it breaks, dust colour): wood | stone | brick | concrete |
   metal | glass | plant, from the part's name (first match wins). A list entry may name it itself: [part, kit, mat]. */
const MATS = [['glass', /glass|fullwindow|metal_window/i], ['plant', /tree|pine|araucaria|coconut|jacaranda|bush|shrub|grass|flower|fern|plant|leaf|clover|bamboo|sakura|maple|ginkgo|kapok|baobab|palm|saguaro|acacia|joshua|agave|creosote|banana|cover_|mushroom|hedge|hay/i],
  ['brick', /brick/i], ['wood', /wood|plaster|crate|barrel|cart|wagon|stall|bench|fence|table|workbench|dummy|bookcase|chest|door|bag|log|plank|barn|roof_roundtiles|roof_tower|chimney/i],
  ['metal', /metal|steel|iron|pipe|vent|clamp|computer|terminal|fan|acunit|bollard|dumpster|hydrant|mailbox|anvil|cauldron|bucket|cage|lamp|antenna|column_(round|hollow|pipes|simple|large)|itemholder|cable|car|truck|tractor|silo/i],
  ['concrete', /concrete|sidewalk|trim|planter|kerb|barrier|platform|wallastra|wallband|wallwindow|shelter|cornice|roof_|floor|street|manhole|drain|tower_|office|apartment|store|rowhouse|warehouse|house_|garage/i],
  ['stone', /./]];
// the model sets' own pieces, by name (kit = one of SETS): the list above was made for the older kits' names
const SET_KITS = new Set(SETS.map(s => s[0])), SET_MATS = [['plant', /(^|_)tree|palm|cactus/i], ['stone', /rocks|mesa|beach|rubble|desert/i], ['metal', /ship|roof_sheet|rusty|water_barrel|fence|big_house|hen_cage|air_cond|conditioner|sign|lamp|lights|pole|hydrant|bin|meter|totem|railing|barrier|bollard|kiosk|shelter|hoops|barrel/i],
  ['wood', /hut|walkway|crate|box|barricade|driftwood|root|market|bench|tarpaulin|tyre|^man_|^woman_/i], ['concrete', /skyscraper|mid_rise|shop|tower|media|bank|bridge|plaza|house|warehouse|toilet/i]];
function matOf(name, kit) { if (kit && SET_KITS.has(kit)) for (const [m, re] of SET_MATS) if (re.test(name)) return m; name = Array.isArray(name) ? (name[2] || name[0]) : String(name || ''); if (/^(wood|stone|brick|concrete|metal|glass|plant)$/.test(name)) return name;
  for (const [m, re] of MATS) if (re.test(name)) return m; return 'stone'; }

/* ---------------------------------------------------------------- loading */
function xhr(url) { return new Promise(res => { try { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer';
  x.onload = () => res((x.status === 0 || x.status === 200) && x.response && x.response.byteLength > 20 ? x.response : null); x.onerror = () => res(null); x.send(); } catch (e) { res(null); } }); }
async function fetchKit(file, own) { for (const b of BASES) { const r = await xhr((own ? b.replace('assets/', 'local/') : b) + file + '.glb'); if (r) return r; }
  if (source) { try { const r = await source(file + '.glb'); if (r) return r; } catch (e) {} } return null; }
function loadKit(kit) {
  let E = K[kit]; if (E) return E.p; E = K[kit] = {state: 0, nodes: {}, parts: {}};
  E.p = fetchKit(FILES[kit], !!(LOCAL.kits && LOCAL.kits[kit])).then(buf => new Promise(res => {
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
  const shell = /^blackhole_skin|^blackhole_ring2/i.test(nm);   // shells turned inside out: seen from both sides (or with an outline) they hide the black core
  c = new THREE.MeshToonMaterial({color: col, map: m.map || null, gradientMap: world.grad, side: shell ? THREE.FrontSide : THREE.DoubleSide, vertexColors: !!m.vertexColors,
    alphaTest: alpha ? Math.max(.4, m.alphaTest || .5) : 0, transparent: blend && !alpha, opacity: blend ? Math.max(.35, m.opacity) : 1, depthWrite: !(blend && !alpha)});
  if (m.emissive && m.emissive.getHex()) { c.emissive = m.emissive.clone(); if (m.emissiveMap) c.emissiveMap = m.emissiveMap; }
  c.defines = Object.assign({}, c.defines || {}, {PB_NOBEND: ''}); c.userData.kitAlpha = alpha || blend || shell;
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
  for (const mm of p.meshes) { const geo = o.curve ? curved(mm.geo, o.curve, s, cx, b.min.y, cz) : mm.geo, mat = matFor(world, mm.mat, tint); const mesh = new THREE.Mesh(geo, mat); inner.add(mesh);
    if (ink && !mat.userData.kitAlpha && !flat && mm.tris <= INK_MAX) { const im = new THREE.Mesh(geo, ink); im.scale.setScalar(1); mesh.add(im); } }
  const w = (b.max.x - b.min.x) * s, d = (b.max.z - b.min.z) * s;
  return {g, h: (b.max.y - b.min.y) * s, r: Math.max(.2, Math.min(w, d) * .45), w, d}; }
// a random entry of a theme list as a built copy at wanted height h (or natural size x s when the list has no h range)
function make(world, theme, key, sub, s) {
  const T = THEMES[theme]; if (!T) return null; let L = T[key]; if (L && sub) L = L[sub]; if (!L || !L.list || !L.list.length) return null;
  const cap = (T.budget && T.budget[key]) || BUDGET[key] || 1e9, light = L.list.filter(e => { const q = partOf(theme, e); return q && q.tris <= cap; }), list = light.length ? light : L.list;
  for (let k = 0; k < 4; k++) { const e = world.pick(list); const p = partOf(theme, e); if (!p) continue;
    const ph = Math.max(.02, p.box.max.y - p.box.min.y); let sc = s;
    if (L.h) { const want = world.r(L.h[0], L.h[1]) * s; sc = L.wide ? want / Math.max(.02, Math.max(p.box.max.x - p.box.min.x, p.box.max.z - p.box.min.z)) : want / ph; }
    const out = build(world, p, sc, {tint: (world.cfg.kits ? world.cfg.kits.tint_pct : 35) / 100}); out.name = p.name; out.p = p; out.sc = sc; out.mat = matOf(Array.isArray(e) && e[2] ? e[2] : p.name); out.g.userData.mat = out.mat; return out; }
  return null; }

/* Merge a modular structure (2026-12-25, with the destruction thread): every module (a child node carrying
   userData.module, as world3d.js _kitBuild makes them; a door inside a wall stays with its wall) is baked into ONE mesh per
   material + one ink mesh, so a building costs a few draw calls instead of 150-500. Each vertex keeps its module index in
   the float attribute `pbMod`; group.userData.pbModules = [{name, mat, row, box: [minX, minY, minZ, maxX, maxY, maxZ]}]
   (box in the group's own frame), so destruction can cut single modules out in the shader. The merged geometries go into
   world.geos (freed with the world). Returns the number of modules (0 = nothing to merge, group untouched). */
function mergeStructure(world, group) {
  group.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), mods = [], seen = new Map();
  const ink = world._kitInk, byMat = new Map(), inkParts = [], v = new THREE.Vector3(); let misc = null;
  const modOf = o => { let top = null; for (let q = o; q && q !== group; q = q.parent) if (q.userData && q.userData.module) top = q; return top; };
  group.traverse(o => { if (!o.isMesh || o.material === ink) return; const mn = modOf(o) || misc || (misc = {userData: {module: 'misc', mat: 'stone'}});   // loose meshes: one 'misc' module
    let k = seen.get(mn); if (k == null) { k = mods.length; seen.set(mn, k); mods.push({name: mn.userData.module, mat: mn.userData.mat || matOf(mn.userData.module), row: mn.userData.row || null, box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]}); }
    const part = {geo: o.geometry, mat: o.matrixWorld.clone().premultiply(inv), k};
    (byMat.get(o.material) || byMat.set(o.material, []).get(o.material)).push(part); if (o.children.some(c => c.isMesh && c.material === ink)) inkParts.push(part); });
  if (mods.length < 2) return 0;
  // where its doors are (boxes in the group's own frame): painted vines keep them free (js/growth3d.js)
  const doors = []; group.traverse(o => { if (!o.userData.door) return; const bx = new THREE.Box3(); o.traverse(q => { if (!q.isMesh || q.material === ink) return; if (!q.geometry.boundingBox) q.geometry.computeBoundingBox(); bx.union(q.geometry.boundingBox.clone().applyMatrix4(q.matrixWorld.clone().premultiply(inv))); }); if (!bx.isEmpty()) doors.push(bx); });
  const bake = (parts, material) => { let nv = 0, ni = 0; const hasUv = parts.every(p => p.geo.attributes.uv), hasCol = parts.some(p => p.geo.attributes.color);
    const csz = hasCol ? Math.max(...parts.map(p => p.geo.attributes.color ? p.geo.attributes.color.itemSize : 3)) : 0;
    for (const p of parts) { nv += p.geo.attributes.position.count; ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = hasUv ? new Float32Array(nv * 2) : null, col = hasCol ? new Float32Array(nv * csz).fill(1) : null, mod = new Float32Array(nv);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), nm = new THREE.Matrix3(); let o = 0, oi = 0;
    for (const p of parts) { const a = p.geo.attributes, n = a.position.count, B = mods[p.k].box; nm.getNormalMatrix(p.mat);
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(a.position, i).applyMatrix4(p.mat); pos[(o + i) * 3] = v.x; pos[(o + i) * 3 + 1] = v.y; pos[(o + i) * 3 + 2] = v.z;
        B[0] = Math.min(B[0], v.x); B[1] = Math.min(B[1], v.y); B[2] = Math.min(B[2], v.z); B[3] = Math.max(B[3], v.x); B[4] = Math.max(B[4], v.y); B[5] = Math.max(B[5], v.z);
        if (a.normal) { v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize(); nor[(o + i) * 3] = v.x; nor[(o + i) * 3 + 1] = v.y; nor[(o + i) * 3 + 2] = v.z; }
        if (uv) { uv[(o + i) * 2] = a.uv.getX(i); uv[(o + i) * 2 + 1] = a.uv.getY(i); }
        if (col && a.color) for (let c = 0; c < a.color.itemSize; c++) col[(o + i) * csz + c] = a.color.array[i * a.color.itemSize + c];
        mod[o + i] = p.k; }
      if (p.geo.index) { const ix = p.geo.index.array; for (let i = 0; i < ix.length; i++) idx[oi + i] = ix[i] + o; oi += ix.length; } else { for (let i = 0; i < n; i++) idx[oi + i] = o + i; oi += n; }
      o += n; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); if (col) g.setAttribute('color', new THREE.BufferAttribute(col, csz)); g.setAttribute('pbMod', new THREE.BufferAttribute(mod, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingBox(); g.computeBoundingSphere(); (world.geos || (world.geos = [])).push(g); return new THREE.Mesh(g, material); };
  const meshes = []; byMat.forEach((parts, material) => meshes.push(bake(parts, material)));
  if (ink && inkParts.length) meshes.push(bake(inkParts, ink));
  for (const c of group.children.slice()) group.remove(c);
  const inner = new THREE.Group(); inner.name = 'merged'; meshes.forEach(m => inner.add(m)); group.add(inner);
  group.userData.pbModules = mods; group.userData.doors = doors; group.userData.merged = true; return mods.length; }

return {FILES, SETS, CURVE, THEMES, THEME_IDS, BUDGET, matOf, mergeStructure, load, loadKit, loadKits, addWind, retry, ready, wanted, part, partOf, build, make, matFor, inkFor, disposeWorld,
  onLoad: f => { LISTEN.push(f); }, busy: () => Object.values(K).some(E => E.state === 0),   // busy: some art is still being read
  set source(f) { source = f; }, get source() { return source; }, state: k => K[k] ? K[k].state : null,
  names: k => K[k] && K[k].state === 1 ? Object.keys(K[k].nodes).filter(n => n).sort() : []};   // every model of a loaded kit (World Studio Asset painter: any model)
})();
if (typeof window !== 'undefined') window.EnvKits = EnvKits;

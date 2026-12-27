'use strict';
/* Asset painter (Daniel 2026-12-25): "a new feature in World Studio called 'asset painter' ... very similar to how the
   skin weight painter works, but instead of colours it paints environment assets ... every single possible asset we've
   defined for the environments ... I select an asset type to paint, then I just click and drag across the surface of
   the world and that environment asset gets populated there."

   This file is the RUNTIME half, shared by World Studio 3D and the game (world3d.js calls it, so a painted planet is the
   same planet in a battle). The page half (brush, asset list, undo, Blank planet, Save planet) is js/assetpaint.js.

   Data: cfg.paint = {p1: [dab, ...], p2, p3} (world3d.js merge keeps it), one list per planet of the planet system, in
   the order it was painted. A dab is one brush mark:
     {a: asset id, u: [x, y, z] (spot, planet space), r: brush radius (m), h: height / depth (m, land), s: size %,
      y: turn (rad), z: its own random seed, k: stroke number, n: how many (ground cover)}
   Every painted thing is built from its OWN seed, after everything the generator made, so it comes out the same every
   time and never shifts what the generator placed. Kinds of asset (CATALOG):
     land   - shapes the ground (world3d.js _buildTerrain -> land()): mountain, hill, round hill, valley, ridge, gorge,
              plateau, lake. A drag lays a dab every brush radius, so the blobs sum to an even ridge / range / channel.
     region - a whole place (regions.js planAt via regions()): village, city, farm, swamp, desert, cave (with its mountain).
     item   - one solid, breakable thing per dab spot (build()): every tree species of every art theme, rocks, pillars,
              boulder stacks, crystals, columns, props (each kit model on its own too), every building type, grand trees,
              rock faces, and any model of any art kit (cars, lamps, stalls ...).
     cover  - small ground decoration without collisions (grass / flowers / stones / crystals), n pieces per dab.
     tool   - the eraser: removes what is painted under it (the page drops those dabs) and anything the generator placed
              there (stored as an erase dab, applied in order).
   Art: a painted thing may come from any theme (a sakura on a desert planet); its kits are loaded for it (kitsFor(),
   w.kitWait makes the host rebuild once they are in). Trees / rocks / columns fall back to the hand-made shapes when the
   art can't be read; buildings and models are left out until it can. */
const WorldPaint = (function () {
const TH = () => typeof EnvKits !== 'undefined' ? EnvKits.THEMES : {};
const V = a => new THREE.Vector3(a[0], a[1], a[2]).normalize();
function rng(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const nameOf = e => Array.isArray(e) ? e[0] : e;
const kitOfEntry = (t, e) => Array.isArray(e) ? e[1] : (TH()[t] || {}).kit;
const nice = n => String(n).replace(/^(Cover|Shrub|Prop)_/, '').replace(/_(\d+|Single|Group)$/, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
const dabsOf = (cfg, n) => (cfg && cfg.paint && cfg.paint['p' + (n || 1)]) || [];

/* ---------------------------------------------------------------- ground textures (Paths & ground)
   v3/assets/env/ground_<k>.jpg (512 px, Poly Haven CC0: v3/assets/env/CREDITS.md); [k, label, note, colour (no
   picture yet), real size of one tile (m)] */
const PATHS = [
  ['gravel', 'Gravel path', 'Loose grey-brown gravel.', '#a48560', 2.25], ['tar', 'Tar road', 'Cracked asphalt.', '#5a5a54', 3],
  ['sand', 'Sand path', 'Soft pale sand.', '#a6956a', 1.5], ['beaten', 'Beaten earth path', 'Trodden bare dirt.', '#64513b', 2],
  ['cobble', 'Cobblestone path', 'Square-cut cobbles.', '#90816b', 1], ['rocky', 'Rocky path', 'A stony mountain trail.', '#947f67', 2],
  ['pavement', 'Pavement', 'Concrete paver blocks.', '#735f4d', 2], ['grass', 'Grass path', 'Worn dirt with tufts of grass.', '#8e805f', 1],
  ['brick', 'Brick path', 'Red-brown brick paving.', '#5f4e40', 2], ['herringbone', 'Herringbone brick', 'Bricks laid in a herringbone.', '#513b29', 1.8],
  ['yellow_brick', 'Yellow brick road', 'Worn yellow bricks.', '#9b8c6a', 2], ['river_cobble', 'River cobbles', 'Round river stones set close.', '#896d4a', 1.8],
  ['mossy_cobble', 'Mossy cobbles', 'Old cobbles with moss in the joints.', '#786b48', 2], ['stony_dirt', 'Stony dirt track', 'Dark earth full of small stones.', '#483420', 2.2],
  ['slabs', 'Paving slabs', 'Big square concrete slabs.', '#807364', 1.8], ['flagstone', 'Flagstone path', 'Irregular stone slabs.', '#816a53', 2],
  ['crazy_paving', 'Crazy paving', 'Grey stone pieces set in mortar.', '#5e554a', 1.8], ['hex', 'Hex paving', 'Hexagonal concrete pavers.', '#aa9981', 1.6],
  ['boardwalk', 'Boardwalk', 'Weathered wooden planks.', '#514239', 2], ['woodchip', 'Wood chip path', 'A garden path of wood chips.', '#835a38', 2.1],
  ['mud', 'Muddy track', 'Wet mud with wheel ruts.', '#532e18', 2.25], ['snow', 'Snow path', 'Trodden snow.', '#a5a5a7', 2],
  ['leaves', 'Leafy path', 'A forest floor of fallen leaves.', '#917033', 3], ['cracked_mud', 'Cracked dry mud', 'Sun-baked cracked clay.', '#d2a87b', 1.5],
  ['red_sand', 'Red desert sand', 'Rust-red sand.', '#845842', 3], ['overgrown_cobble', 'Overgrown cobbles', 'Wet cobbles with grass between them.', '#827a65', 3]];
const PATH = Object.fromEntries(PATHS.map(p => [p[0], p]));
const GTEX = {};   // k -> {tex, img (once in), wait: [callbacks]}
const GBASES = (typeof location !== 'undefined' && /\/tools\/[^/]*$/.test(location.pathname)) ? ['../assets/env/', 'assets/env/'] : ['assets/env/', '../assets/env/', 'v3/assets/env/'];
const xhrBuf = url => new Promise(res => { try { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer';
  x.onload = () => res((x.status === 0 || x.status === 200) && x.response && x.response.byteLength > 100 ? x.response : null); x.onerror = () => res(null); x.send(); } catch (e) { res(null); } });
// a stand-in picture (its colour with a little grain) until the real one is in, or for good when it can't be read
function groundStandIn(k) { const P = PATH[k], cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = P[3]; x.fillRect(0, 0, 64, 64);
  const c = new THREE.Color(P[3]), r = rng(k.length * 97 + 13); for (let i = 0; i < 500; i++) { const t = c.clone().offsetHSL(0, 0, (r() - .5) * .14); x.fillStyle = '#' + t.getHexString(); x.fillRect(r() * 64, r() * 64, 2, 2); }
  return cv; }
// the texture of path k (shared by every world on the page); cb() once the real picture is in
function groundTex(k, cb) { if (typeof document === 'undefined' || !PATH[k]) return null; let G = GTEX[k];
  if (!G) { G = GTEX[k] = {tex: new THREE.CanvasTexture(groundStandIn(k)), img: null, wait: [], failed: false}; const t = G.tex; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    (async () => { let buf = null; for (const b of GBASES) { buf = await xhrBuf(b + 'ground_' + k + '.jpg'); if (buf) break; }
      if (!buf && typeof EnvKits !== 'undefined' && EnvKits.source) try { buf = await EnvKits.source('ground_' + k + '.jpg'); } catch (e) { buf = null; }
      if (!buf) { G.failed = true; G.wait.splice(0).forEach(f => { try { f(false); } catch (e) {} }); return; }
      const url = URL.createObjectURL(new Blob([buf], {type: 'image/jpeg'})), im = new Image();
      im.onload = () => { G.img = im; t.image = im; t.needsUpdate = true; G.wait.splice(0).forEach(f => { try { f(true); } catch (e) {} }); };
      im.onerror = () => { G.failed = true; G.wait.splice(0).forEach(f => { try { f(false); } catch (e) {} }); }; im.src = url; })(); }
  if (cb) { if (G.img || G.failed) cb(!!G.img); else G.wait.push(cb); } return G.tex; }
// World Studio linked the art folder after a picture failed: try the failed ones again
function groundRetry() { for (const k in GTEX) if (GTEX[k].failed) delete GTEX[k]; }

/* ---------------------------------------------------------------- the catalog: every asset, its own item
   {id, label, group, kind, note, r (brush radius m), n (per dab), h (height m), kits (art it needs), ...build keys} */
let CAT = null, BY = null;
const GROUPS = ['Tools', 'Land', 'Paths & ground', 'Landforms', 'Regions', 'Trees', 'Grand trees & rock faces', 'Rocks & crystals', 'Columns', 'Props', 'Buildings', 'Vehicles & ships', 'People', 'Kit models', 'Grass & small stones', 'Moss & vines', 'Covers & bridges'];
function catalog() {
  if (CAT) return CAT; const L = [], T = TH(), seen = new Set(), add = o => { if (seen.has(o.id)) return; seen.add(o.id); L.push(o); };
  const tl = t => (T[t] && T[t].label || t).replace(/ \(baked\)$/, '');
  add({id: 'erase', label: 'Eraser', group: 'Tools', kind: 'tool', r: 5, note: 'Removes everything under the brush: what you painted AND what the generator placed (trees, rocks, buildings, grass). Painted land and regions under it go too; generated mountains stay (flatten them with Flatten / plateau).'});
  // land (drag = a dab every brush radius, so they join into one even shape)
  add({id: 'land:mountain', label: 'Mountain', group: 'Land', kind: 'land', r: 10, h: 14, note: 'A peak with shoulders. Drag for a mountain range.'});
  add({id: 'land:massif', label: 'Great mountain', group: 'Land', kind: 'land', r: 20, h: 18, note: 'A big wide massif like the generator\'s Great mountains: skirt, body and summit stacked, never a spike (radius kept at least twice its height).'});
  add({id: 'land:range', label: 'Mountain range', group: 'Land', kind: 'land', r: 8, h: 12, line: 0, peaks: true, note: 'A chain of peaks joined by a ridge along the drag (one peak every brush radius).'});
  add({id: 'land:hill', label: 'Hill', group: 'Land', kind: 'land', r: 6, h: 3, note: 'A low rise. Drag for rolling ground.'});
  add({id: 'land:dome', label: 'Round hill', group: 'Land', kind: 'land', r: 8, h: 4, note: 'A smooth dome (stacked layers).'});
  add({id: 'land:ridge', label: 'Ridge', group: 'Land', kind: 'land', r: 4, h: 6, line: 0, note: 'A raised line along the drag.'});
  add({id: 'land:valley', label: 'Valley / dip', group: 'Land', kind: 'land', r: 8, h: -5, note: 'Sinks the ground. Drag for a long valley.'});
  add({id: 'land:gorge', label: 'Gorge', group: 'Land', kind: 'land', r: 3, h: -6, line: 1, note: 'A steep channel cut along the drag (it cuts straight through mountains).'});
  add({id: 'land:plateau', label: 'Flatten / plateau', group: 'Land', kind: 'land', r: 6, line: 2, level: true, note: 'Levels the ground to the height where the stroke starts (start on a mountain side for a terrace, on the plain to flatten hills away).'});
  add({id: 'land:sea', label: 'Sea / big lake', group: 'Land', kind: 'land', r: 24, h: -8, lake: true, note: 'A wide deep basin that fills with water: drag to make it as big as you like (a whole sea planet is the Water section\'s Sea planet).'});
  add({id: 'land:lake', label: 'Lake', group: 'Land', kind: 'land', r: 7, h: -4, lake: true, note: 'A basin that fills with water. One stroke = one lake.'});
  // shaped land + water (Daniel 2026-12-26 "land depth (including different shaped brushes)", "water + depth"): the brush
  // shape and side are picked on the page (world3d.js shapedE); a drag is ONE even dig / raise (painting over it again
  // does not stack), so the depth is exactly the brush's
  add({id: 'land:sculpt', label: 'Land depth (shaped)', group: 'Land', kind: 'land', r: 6, h: -3, sculpt: true, note: 'Raises (+) or digs (-) the ground by exactly the Height / depth, in the brush shape you pick (round, square, hexagon, star, ring, natural) with soft, flat (steep walls) or cone sides. Drag for one even trench / terrace; painting over it again keeps the same depth.'});
  add({id: 'water:pool', label: 'Water (with depth)', group: 'Land', kind: 'land', r: 6, h: 2.5, sculpt: true, lake: true, water: true, note: 'Digs a basin of the brush shape exactly Water depth deep and fills it with water (Water level = how full). Drag for a pond, a canal or a moat: one stroke = one body of water.'});
  // paths & ground textures (Daniel 2026-12-26): real CC0 textures from Poly Haven laid ON the ground along the drag
  PATHS.forEach(([k, lb, note]) => add({id: 'path:' + k, label: lb, group: 'Paths & ground', kind: 'path', tex: k, r: k === 'tar' ? 2.5 : 1.6, note: note + ' Drag = a path as wide as the brush; a click = a round patch. Things the generator put there make way.'}));
  // landforms (the Landscape composer's links, each its own brush: js/landscape.js)
  const LSX = typeof Landscape !== 'undefined' ? Landscape : null;
  if (LSX) [['MOUNTAIN', 'mountain', 'Mountain', 12, 12], ['VALLEY', 'valley', 'Valley', 7, 5], ['HILL', 'hill', 'Hills', 8, 3]].forEach(([T0, g, lb, r, h]) => LSX[T0].forEach(([id, l, note]) =>
    add({id: 'link:' + g + ':' + id, label: l, group: 'Landforms', kind: 'land', link: g, lid: id, r, h: g === 'valley' ? -h : h,
      note: (g === 'hill' ? 'A group of hills: ' : 'A ' + g + ' with this feature: ') + note + ' One per click (its size = the brush, ' + (g === 'valley' ? 'depth' : 'height') + ' = Height); it ties to the generated mountains / valleys nearest to it.'})));
  // regions: whole places
  add({id: 'region:village', label: 'Village', group: 'Regions', kind: 'region', type: 'urban', style: 'village', r: 26, kits: ['village', 'props', 'rocks'], note: 'Dirt lanes, houses facing them, a square with a statue.'});
  add({id: 'region:city', label: 'City', group: 'Regions', kind: 'region', type: 'urban', style: 'city', r: 34, kits: ['vehicles', 'city', 'metro', 'rocks'], note: 'Asphalt streets with lanes, sidewalks, towers, a plaza, street lamps, parked cars.'});
  add({id: 'region:farm', label: 'Farm', group: 'Regions', kind: 'region', type: 'rural', r: 30, kits: ['vehicles', 'props', 'village'], note: 'Fenced wheat / crop / ploughed fields, a farmyard with a barn, silo, hay bales, a tractor.'});
  add({id: 'region:swamp', label: 'Swamp', group: 'Regions', kind: 'region', type: 'swamp', r: 24, kits: ['nature', 'jungle'], note: 'A murky shallow basin with islets, trees in the water, reeds, lily pads, logs.'});
  add({id: 'region:desert', label: 'Desert', group: 'Regions', kind: 'region', type: 'desert', r: 30, kits: ['dunes', 'rocks'], note: 'Rows of soft dunes, cacti, joshua trees, agave, boulders.'});
  add({id: 'region:cave', label: 'Cave (with its mountain)', group: 'Regions', kind: 'region', type: 'cave', r: 14, h: 16, kits: ['rocks'], note: 'Raises a mountain and runs a tunnel down into a cavern under it. The mouth faces the way you drag (a click: random).'});
  // trees: the planet's own art (or the hand-made shapes), then every species of every theme
  [['pine', 'Conifer'], ['round', 'Leafy tree'], ['dead', 'Bare tree'], ['twisted', 'Twisted tree']].forEach(([k, lb]) =>
    add({id: 'tree:' + k, label: lb + ' (this planet\'s art)', group: 'Trees', kind: 'item', make: 'tree', sub: k, r: 4, n: 2, note: 'Takes this planet\'s art theme (section Environment kits), or the hand-made tree without art.'}));
  add({id: 'tree:grove', label: 'Forest grove (this planet\'s art)', group: 'Trees', kind: 'item', make: 'tree', sub: 'mix', r: 10, n: 8, note: 'Dense mixed trees, like the generator\'s forest groves (the kinds of section Scenery). Drag for a forest.'});
  for (const t in T) { const TR = T[t].trees; if (!TR) continue;
    for (const k in TR) { const e = TR[k].list[0], sp = nice(nameOf(e)); const id = 'tree:' + t + ':' + k, key = 'sp:' + nameOf(e); if (seen.has(key)) continue; seen.add(key);
      add({id, label: sp, group: 'Trees', kind: 'item', make: 'tree', sub: k, theme: t, kits: T[t].kits, r: 4, n: 2, note: sp + ' from the ' + tl(t) + ' art.'}); } }
  // grand trees and rock faces (set pieces)
  add({id: 'build:grand_tree', label: 'Grand twisted tree', group: 'Grand trees & rock faces', kind: 'item', make: 'build', sub: 'grand_tree', kits: ['nature'], r: 6, n: 1});
  add({id: 'build:rock_face', label: 'Rock face', group: 'Grand trees & rock faces', kind: 'item', make: 'build', sub: 'rock_face', kits: ['rocks'], r: 6, n: 1});
  for (const t in T) (T[t].builds || []).filter(b => /^part:/.test(b)).forEach(b => add({id: 'build:' + b + '@' + t, label: nice(b.slice(5)).replace(/ Grand$/, '') + ' (grand)', group: 'Grand trees & rock faces',
    kind: 'item', make: 'build', sub: b, theme: t, kits: [T[t].kit], r: 6, n: 1, note: 'A giant from the ' + tl(t) + ' art.'}));
  // rocks, pillars, crystals
  add({id: 'pillar', label: 'Rock pillar (this planet\'s art)', group: 'Rocks & crystals', kind: 'item', make: 'pillar', r: 4, n: 1});
  add({id: 'stack', label: 'Boulder stack (this planet\'s art)', group: 'Rocks & crystals', kind: 'item', make: 'stack', r: 4, n: 1});
  add({id: 'boulder', label: 'Loose boulder (this planet\'s art)', group: 'Rocks & crystals', kind: 'item', make: 'boulder', r: 4, n: 3});
  const pk = new Set(); for (const t in T) { const P = T[t].pillars; if (!P) continue;
    const a = JSON.stringify(P.list), b = JSON.stringify(P.stack);
    if (!pk.has(a)) { pk.add(a); add({id: 'pillar@' + t, label: (a.includes('pillar:metal') ? 'Metal column' : nice(nameOf(P.list[0]))) + ' pillar (' + tl(t) + ')', group: 'Rocks & crystals', kind: 'item', make: 'pillar', theme: t, kits: T[t].kits, r: 4, n: 1}); }
    if (P.stack && !pk.has(b)) { pk.add(b); add({id: 'stack@' + t, label: nice(nameOf(P.stack[0])) + ' stack (' + tl(t) + ')', group: 'Rocks & crystals', kind: 'item', make: 'stack', theme: t, kits: T[t].kits, r: 4, n: 1}); } }
  add({id: 'crystal', label: 'Crystal cluster', group: 'Rocks & crystals', kind: 'item', make: 'crystal', r: 4, n: 2});
  // columns
  add({id: 'column', label: 'Old column (this planet\'s art)', group: 'Columns', kind: 'item', make: 'column', r: 4, n: 1});
  const ck = new Set(); for (const t in T) { const C = T[t].columns; if (!C) continue; const a = JSON.stringify(C.list); if (ck.has(a)) continue; ck.add(a);
    add({id: 'column@' + t, label: nice(nameOf(C.list[0])) + ' (' + tl(t) + ' columns)', group: 'Columns', kind: 'item', make: 'column', theme: t, kits: T[t].kits, r: 4, n: 1}); }
  // props: the planet's own (random), each theme's (random), then every single prop / column model
  add({id: 'prop', label: 'Prop (this planet\'s art, random)', group: 'Props', kind: 'item', make: 'prop', r: 4, n: 2});
  for (const t in T) if (T[t].props) add({id: 'prop@' + t, label: tl(t) + ' props (random)', group: 'Props', kind: 'item', make: 'prop', theme: t, kits: T[t].kits, r: 4, n: 2});
  for (const t in T) for (const key of ['props', 'columns']) { const P = T[t][key]; if (!P) continue;
    P.list.forEach(e => { const nm = nameOf(e), kit = kitOfEntry(t, e); if (/^pillar:/.test(nm)) return; add({id: 'model:' + kit + ':' + nm, label: nice(nm), group: 'Props', kind: 'item', make: 'model', kit, name: nm, hr: P.h, kits: [kit], r: 3, n: 1, note: 'From the ' + kit + ' art kit.'}); }); }
  // buildings (every set piece type), breakable piece by piece
  [['house', 'Village house', 'village'], ['tower_house', 'Village tower house', 'village'], ['city_block', 'City block (brick)', 'city'], ['city_tower', 'City tower (glass)', 'city'],
   ['ruin', 'Ruin', 'ruins'], ['colonnade', 'Colonnade', 'ruins'], ['temple', 'Temple', 'ruins2'], ['arcade', 'Arcade', 'ruins2'], ['room', 'Sci-fi room', 'scifi'], ['pad', 'Landing pad', 'scifi']]
    .forEach(([k, lb, kit]) => add({id: 'build:' + k, label: lb, group: 'Buildings', kind: 'item', make: 'build', sub: k, kits: [kit], r: 8, n: 1}));
  // model sets (EnvKits.SETS: Mr D's own downloads + the PC-only pack), one tile per piece, at the size they were made
  if (typeof EnvKits !== 'undefined') for (const [kit, group, what, list] of EnvKits.SETS) for (const nm in list) if (!L.some(o => o.id === 'model:' + kit + ':' + nm)) add({id: 'model:' + kit + ':' + nm, label: list[nm], group, kind: 'item', make: 'model', kit, name: nm, kits: [kit], r: 3, n: 1, note: 'From ' + what + '. One per click; Size makes it bigger or smaller.'});
  // any model of any kit (cars, lamps, stalls, statues, walls ...): picked by name on the page
  add({id: 'model', label: 'Any model of any art kit…', group: 'Kit models', kind: 'item', make: 'model', r: 3, n: 1, pick: true, note: 'Pick the art kit and the model below the list (every model in v3/assets/env).'});
  // ground cover
  add({id: 'cover:grass', label: 'Grass (this planet\'s art)', group: 'Grass & small stones', kind: 'cover', sub: 'grass', r: 4, n: 12});
  add({id: 'cover:stones', label: 'Pebbles (this planet\'s art)', group: 'Grass & small stones', kind: 'cover', sub: 'stones', r: 4, n: 6});
  add({id: 'cover:crystals', label: 'Small crystals', group: 'Grass & small stones', kind: 'cover', sub: 'crystals', r: 4, n: 6});
  const gk = new Set(); for (const t in T) for (const key of ['grass', 'stones']) { const G = T[t][key]; if (!G) continue;
    const base = new Map(); G.list.forEach(e => { const b = nameOf(e).replace(/_\d+$/, ''); if (!base.has(b)) base.set(b, []); base.get(b).push(e); });
    for (const [b, es] of base) { const id = 'cover:' + kitOfEntry(t, es[0]) + ':' + b; if (gk.has(id)) continue; gk.add(id);
      add({id, label: nice(b), group: 'Grass & small stones', kind: 'cover', sub: key, theme: t, list: es, h: G.h, wide: G.wide, kits: [...new Set(es.map(e => kitOfEntry(t, e)))], r: 4, n: key === 'grass' ? 12 : 6}); } }
  if (typeof window !== 'undefined') (window.PAINT_EXTRA || []).forEach(add);   // js/cave3d.js, js/cover3d.js, js/flow3d.js, js/fill3d.js
  // the same name twice (two themes' "Common tree"): say whose art it is
  const cnt = {}; L.forEach(o => { const k = o.group + '|' + o.label; cnt[k] = (cnt[k] || 0) + 1; });
  L.forEach(o => { if (cnt[o.group + '|' + o.label] > 1 && o.theme && !/\(/.test(o.label)) o.label += ' (' + tl(o.theme) + ')'; });
  const c2 = {}, k2 = {}; L.forEach(o => { const k = o.group + '|' + o.label; c2[k] = (c2[k] || 0) + 1; });   // still the same: number them
  L.forEach(o => { const k = o.group + '|' + o.label; if (c2[k] > 1) { k2[k] = (k2[k] || 0) + 1; o.label += ' · ' + k2[k]; } });
  CAT = L; BY = Object.fromEntries(L.map(o => [o.id, o])); return L; }
// an asset by id ('model:<kit>:<name>' works for any kit model, listed or not)
function def(id) { catalog(); if (BY[id]) return BY[id]; const m = /^model:([^:]+):(.+)$/.exec(id);
  if (m) return (BY[id] = {id, label: nice(m[2]), group: 'Kit models', kind: 'item', make: 'model', kit: m[1], name: m[2], kits: [m[1]], r: 3, n: 1}); return null; }

/* ---------------------------------------------------------------- art */
const kitState = k => typeof EnvKits === 'undefined' ? -1 : EnvKits.state(k);
function kitsReady(D) { return !D.kits || D.kits.every(k => kitState(k) === 1); }
// ask for the art an asset needs; true once it is in. false + w.kitWait = the host rebuilds when it arrives
function wantKits(w, D) { if (kitsReady(D)) return true; if (typeof EnvKits === 'undefined') return false;
  const miss = D.kits.filter(k => kitState(k) == null || kitState(k) === 0); if (miss.length) { w.kitWait = true; EnvKits.loadKits(miss); } return false; }
// every kit the painted planets need (the game loads them with the planets' own: main.js)
function kitsFor(cfg) { const s = new Set(); for (const p of ['p1', 'p2', 'p3']) for (const d of dabsOf(cfg, p.slice(1))) { const D = def(d.a); if (D && D.kits) D.kits.forEach(k => s.add(k)); } return [...s]; }
function withTheme(w, t, f) { if (!t) return f(); const a = w.theme, b = w.kitsOn; w.theme = t; w.kitsOn = true; try { return f(); } finally { w.theme = a; w.kitsOn = b; } }
function withRnd(w, z, f) { const keep = w.rnd; w.rnd = rng(z); try { return f(); } finally { w.rnd = keep; } }

/* ---------------------------------------------------------------- land + regions (inside world3d.js _buildTerrain) */
// every land shape and region dab, in the order they were painted (a later one works on what is under it).
// K = the Regions kit (add / strip = the painted terrain tables, lake = a painted basin for _planWater)
function terrain(w, K) { const L = dabsOf(w.cfg, w.planetNo), last = {}, R = w.R, RG = typeof Regions !== 'undefined' ? Regions : null; let lake = null;
  const endLake = () => { if (lake && K.lake) { const v = lake.v; K.lake(v[0].c, v[0].r, lake.fill != null ? {always: true, fill: lake.fill} : {always: true}); const t = w.tValleys[w.tValleys.length - 1]; for (let i = 1; i < v.length; i++) t.push(v[i]); } lake = null; };
  for (let di = 0; di < L.length; di++) { const d = L[di], D = def(d.a); if (!D || (D.kind !== 'land' && D.kind !== 'region')) continue;
    const c = V(d.u), q = rng(d.z || 1);
    if (!(D.lake && lake && lake.k === d.k)) endLake();
    if (D.kind === 'region') { if (!RG || !RG.planAt) continue; if (!w.regions) w.regions = [];
      const g = RG.planAt(Object.assign({}, K, {rng: q}), D.type, c, Math.max(6, d.r || D.r), {style: D.style, a: d.y, H: d.h, D: K.G && K.G.cave_depth_m});
      if (g) { g.painted = true; g.z = d.z || 1; g.di = di; w.regions.push(g); } continue; }
    const r = Math.max(.5, d.r || D.r), h = d.h != null ? d.h : (D.h || 0);
    const away = (c0, dist) => { const t = new THREE.Vector3(q() - .5, q() - .5, q() - .5); t.addScaledVector(c0, -t.dot(c0)); if (t.lengthSq() < 1e-8) t.set(1, 0, 0); t.normalize();
      return c0.clone().applyAxisAngle(new THREE.Vector3().crossVectors(c0, t).normalize(), dist / R).normalize(); };
    if (D.link) { if (typeof Landscape === 'undefined' || !Landscape.one || !K.along) continue; const rr = (a, b) => a + q() * (b - a);
      const LK = {R, T: K.T || w.cfg.terrain, flat: K.flat || 0, rnd: q, r: rr, add: K.add, strip: K.strip, along: K.along, beyond: K.beyond || ((a, b, dd) => away(b, dd)), away, spot: () => c, mC: K.mC || [], vC: K.vC || [], lake: (lc, lr) => K.lake && K.lake(lc, lr, {always: true})};
      const x = D.link === 'mountain' ? {c, rad: r, H: Math.max(1, Math.abs(h)), src: null} : D.link === 'valley' ? {c, e: K.along(c, rr(0, 6.28), r * 1.6), rad: r, D: Math.max(.5, Math.abs(h))} : c;
      // the mountain / valley the feature belongs to, then the feature (hills: the group is the whole thing)
      if (D.link === 'mountain') K.add(c, r, x.H, 1.15);
      else if (D.link === 'valley') { const n = 3; for (let k = 0; k < n; k++) K.add(c.clone().lerp(x.e, k / (n - 1)).normalize(), r * (.85 - k * .1), -x.D * (1 - k * .15), 1); }
      try { Landscape.one(LK, D.link, D.lid, x, D.link === 'hill' ? {hR: r, hH: Math.max(.5, Math.abs(h))} : null); } catch (e) { console.warn('PB3 paint landform', D.lid, e); }
      continue; }
    if (D.sculpt) { const S = typeof World3D !== 'undefined' ? World3D : null, si = Math.max(0, S ? S.SHAPES.indexOf(d.f || 'round') : 0), pi = Math.max(0, S ? S.PROFILES.indexOf(d.p || (D.water ? 'flat' : 'soft')) : 0);
      const turn = (((d.y || 0) / (Math.PI * 2)) % 1 + 1) % 1;
      K.add(c, r, d.b != null ? -.01 : D.water ? -Math.max(.2, Math.abs(h)) : h, 10 + si * 3 + pi + Math.min(.998, turn));
      if (D.water) { if (!lake) lake = {k: d.k, v: [], fill: d.w != null ? d.w : 100}; lake.v.push({c: c.clone(), r}); }
      continue; }
    if (D.peaks) { const pv = last[d.a + d.k]; K.add(c, r, h, 1.2); if (pv) K.strip(pv, c, r * .7, h * .45, h * .45, 0); last[d.a + d.k] = c; continue; }   // range: a peak per dab + the ridge to the last one
    if (D.line != null) { const pv = last[d.a + d.k]; K.strip(pv || c, c, r, h, h, D.line); last[d.a + d.k] = c; continue; }
    if (d.a === 'land:massif') { const H = Math.max(1, h), mr = Math.max(r, H * 2); K.add(c, mr, H * .42, 1); K.add(c, mr * .62, H * .33, 1.1); K.add(c, mr * .3, H * .25, 1.25); continue; }
    if (d.a === 'land:mountain') { K.add(c, r, h, 1.2); for (let k = 0; k < 2; k++) K.add(away(c, r * (.3 + q() * .4)), r * (.4 + q() * .25), h * (.3 + q() * .35), 1.2); }
    else if (d.a === 'land:dome') { for (let k = 0; k < 3; k++) K.add(c, r * (1 - k * .3), h / 3, 1); }
    else K.add(c, r, h, 1);
    if (D.lake) { if (!lake) lake = {k: d.k, v: []}; lake.v.push({c: c.clone(), r}); } }
  endLake(); }

/* ---------------------------------------------------------------- the generator's things on painted ground (build()) */
// world3d.js placed its things on the ground as generated (painting never moves them): seat them on the painted ground
// and clear them out of painted lakes and painted regions. h0 = the ground as generated, h = as painted
function h0(w, u) { w._noPaint = true; try { return w.hU(u); } finally { w._noPaint = false; } }
const wetIn = (w, L, u, hf) => { let h; return L.some(b => w._inB(b, u) && (h === undefined ? (h = hf()) : h) < b.full - .05); };
// under water now but not on the world as generated (a painted lake, or a generated lake the painted land raised), or in a painted region
function inPainted(w, u, pad) {
  if (w.waterOn && wetIn(w, w.waters, u, () => w.hU(u)) && !wetIn(w, w._genWaters || [], u, () => h0(w, u))) return true;
  if (w.regions && typeof Regions !== 'undefined') for (const g of w.regions) if (g.painted && Regions.inside(w, g, u, pad || 0)) return true;
  return false; }
function dropItem(w, it) { w.setFade(it, 1); if (it.mesh.parent) it.mesh.parent.remove(it.mesh); if (w._dropStump) w._dropStump(it); it.dead = true; it.erased = true; it.regrowAt = 0;
  const i = w.items.indexOf(it); if (i >= 0) w.items.splice(i, 1); for (let j = w.solids.length - 1; j >= 0; j--) if (w.solids[j].item === it) w.solids.splice(j, 1); }
// instanced meshes laid on the ground: ground cover + the Regions' instanced decor (wheat, reeds, stones ...)
function groundInst(w) { const out = w.cover.filter(c => !c.wp).map(c => ({im: c.im, c}));
  w.root.children.forEach(m => { if (m.isInstancedMesh && m.userData.rgDecor) out.push({im: m}); }); return out; }
// where the painted land reaches: [x, y, z, cos of the reach] (a spot outside all of them has the generated height)
function reach(w) { const R = w.R, out = [], cap = (x, y, z, m) => { const l = Math.hypot(x, y, z) || 1; out.push([x / l, y / l, z / l, Math.cos(Math.min(Math.PI, m / R + .02))]); };
  const t = w.tp, G = w.gp; for (let j = (w.tn0 || 0) * 6; j < w.tn * 6; j += 6) cap(t[j], t[j + 1], t[j + 2], t[j + 3]);
  for (let j = (w.gn0 || 0) * 10; j < w.gn * 10; j += 10) { const ax = G[j], ay = G[j + 1], az = G[j + 2], bx = G[j + 3], by = G[j + 4], bz = G[j + 5];
    cap(ax + bx, ay + by, az + bz, Math.hypot(ax - bx, ay - by, az - bz) / 2 * R + G[j + 6]); }
  const S = w.tSm; if (S) for (let j = (w.tSm0 || 0) * 4; j < S.length; j += 4) cap(S[j], S[j + 1], S[j + 2], S[j + 3]);
  return out; }
function reseat(w, land) { const caps = land ? reach(w) : [], near = u => caps.some(c => u.x * c[0] + u.y * c[1] + u.z * c[2] >= c[3]); const T = new THREE.Vector3(), M = new THREE.Matrix4(), Z = new THREE.Matrix4().makeScale(0, 0, 0), n = {moved: 0, cleared: 0};
  for (const it of w.items.slice()) { if (it.painted) continue; const r = Math.max(.5, ...(it.cols || []).map(c => c.r || 0));
    if (inPainted(w, it.u, r)) { dropItem(w, it); n.cleared++; continue; }
    if (land && near(it.u)) { const dh = w.hU(it.u) - h0(w, it.u); if (Math.abs(dh) > .01) { it.mesh.position.addScaledVector(it.u, dh); n.moved++; } } }
  for (const {im, c} of groundInst(w)) { const A = im.instanceMatrix.array; let dirty = false;
    for (let i = 0; i < im.count; i++) { T.set(A[i * 16 + 12], A[i * 16 + 13], A[i * 16 + 14]); if (T.lengthSq() < 1e-6) continue; const u = T.clone().normalize();
      if (inPainted(w, u, 0)) { im.setMatrixAt(i, Z); if (c) { c.keep.set(Z.elements, i * 16); c.hid[i] = Math.max(c.hid[i], 30000); } dirty = true; continue; }
      if (!land || !near(u)) continue; const dh = w.hU(u) - h0(w, u); if (Math.abs(dh) < .01) continue;
      M.fromArray(A, i * 16); M.elements[12] += u.x * dh; M.elements[13] += u.y * dh; M.elements[14] += u.z * dh; im.setMatrixAt(i, M); if (c) c.keep.set(M.elements, i * 16); dirty = true; }
    if (dirty) im.instanceMatrix.needsUpdate = true; }
  // the Regions' ground meshes (roads, yards, fields) follow the painted ground too
  if (land) w.root.children.forEach(m => { if (!m.isMesh || m.isInstancedMesh || !m.userData.rgDecor) return; const P = m.geometry.attributes.position; let dirty = false;
    for (let i = 0; i < P.count; i++) { T.fromBufferAttribute(P, i); const l = T.length(), u = T.divideScalar(l); if (!near(u)) continue; const dh = w.hU(u) - h0(w, u); if (Math.abs(dh) < .01) continue; P.setXYZ(i, u.x * (l + dh), u.y * (l + dh), u.z * (l + dh)); dirty = true; }
    if (dirty) { P.needsUpdate = true; m.geometry.computeBoundingSphere(); } });
  return n; }
// the painted regions' houses, fields, swamps ... (after the generator's: own random numbers, so painting never shifts them)
function buildRegions(w) { const P = (w.regions || []).filter(g => g.painted); if (!P.length || typeof Regions === 'undefined' || !Regions.build) return;
  if (typeof EnvKits !== 'undefined' && Regions.kitsOf) { const miss = Regions.kitsOf(P).filter(k => EnvKits.state(k) == null || EnvKits.state(k) === 0); if (miss.length) { w.kitWait = true; EnvKits.loadKits(miss); } }
  // one at a time, each with its dab number (an erase dab only takes what was painted before it: erase(), build())
  for (const g of P) { const n0 = w.items.length, c0 = new Set(w.root.children); withRnd(w, (g.z || 1) * 7 + 1, () => Regions.build(w, [g]));
    for (let i = n0; i < w.items.length; i++) { w.items[i].painted = true; w.items[i].di = g.di; }
    w.root.children.forEach(m => { if (!c0.has(m)) m.userData.di = g.di; }); } }

/* ---------------------------------------------------------------- things */
// the mesh of one painted thing: {g, h, r, kind, group, lift, foot, opts, cols} (cols = world-relative, filled in place())
function make(w, D, d) {
  const P = w.cfg.pillars, Sc = w.cfg.scenery, KC = w.cfg.kits || {}, s = (d.s || 100) / 100, pal = w.pal;
  if (D.theme || D.make === 'build' || D.make === 'model') { if (!wantKits(w, D) && !['tree', 'pillar', 'stack', 'column', 'prop'].includes(D.make)) return null; }
  const art = !D.kits || kitsReady(D), th = art ? D.theme : null;   // no art (yet): the hand-made shape of that kind
  return withRnd(w, d.z || 1, () => withTheme(w, th, () => {
    if (D.make === 'tree') { const k = D.sub === 'mix' ? w.pick(Sc.tree_kinds && Sc.tree_kinds.length ? Sc.tree_kinds : ['pine', 'round']) : D.sub || 'round'; if (th && !(TH()[th] || {}).trees) return null; const m = w._treeMesh(k, s * Sc.size_pct / 100);
      return {g: m.g, h: m.h, r: m.r, kind: 'tree', group: 'scenery', lift: -.05, foot: m.r, opts: {hp: Sc.hp, maxHp: Sc.hp, solid: !!Sc.solid, color: pal.leaf[0], height: m.h}, solid: !!Sc.solid}; }
    if (D.make === 'pillar' || D.make === 'stack' || D.make === 'boulder') { const one = D.make === 'boulder', sp = P.size_pct / 100 * s;
      const pm = w._pillarMesh(one ? sp * w.r(.55, 1.15) : sp, D.make !== 'pillar', one);
      return {g: pm.g, h: pm.h, r: pm.r, kind: 'pillar', group: 'pillars', lift: -.1, foot: pm.r, opts: {hp: P.hp, maxHp: P.hp, color: pal.rock[0], height: pm.h, parts: pm.parts}, solid: true}; }
    if (D.make === 'crystal' || D.make === 'column' || D.make === 'prop' || D.make === 'model') { const ss = s * Sc.size_pct / 100; let m;
      if (D.make === 'crystal') m = w._crystalMesh(ss);
      else if (D.make === 'column') m = w._columnMesh(ss);
      else if (D.make === 'prop') { m = w.kit('props', null, ss); if (!m) return null; m.r = Math.max(.25, Math.min(1.6, Math.max(m.w, m.d) * .42)); m.col = pal.dirt; }
      else { const p = typeof EnvKits !== 'undefined' ? EnvKits.part(D.kit, D.name) : null; if (!p) { if (typeof EnvKits !== 'undefined') wantKits(w, D); return null; }
        const ph = Math.max(.02, p.box.max.y - p.box.min.y), sc = D.hr ? w.r(D.hr[0], D.hr[1]) * ss / ph : ss;
        m = EnvKits.build(w, p, sc, {tint: (KC.tint_pct || 0) / 100, curve: EnvKits.CURVE.has(D.kit + ':' + D.name) ? w.R : 0}); m.r = Math.max(.25, Math.min(6, Math.max(m.w, m.d) * .42)); m.col = pal.dirt; m.g.userData.mat = EnvKits.matOf(D.name, D.kit); }
      return {g: m.g, h: m.h, r: m.r, kind: D.make === 'model' ? 'prop' : D.make, group: 'scenery', lift: -.05, foot: m.r, opts: {hp: Sc.hp, maxHp: Sc.hp, solid: !!Sc.solid, color: m.col, height: m.h}, solid: !!Sc.solid}; }
    if (D.make === 'build') { if (!kitsReady(D)) return null; const b = w._kitBuild(D.sub, s * (KC.building_size_pct || 100) / 100); if (!b) return null;
      const ph = !(b.modular || b.mat === 'plant' || b.mat === 'stone');
      return {g: b.g, h: b.h, r: b.rad, kind: 'building', group: 'buildings', lift: -.15, foot: Math.min(b.rad * .6, 6), bcols: b.cols, opts: {solid: true, color: pal.rock[0], height: b.h, theme: th || w.theme, bkind: D.sub, mat: b.mat, placeholder: ph}, solid: true}; }
    return null; })); }
// does a thing of footprint r fit at u (no other solid under it)?
function fits(w, u, r) { const R = w.R; return !w.solids.some(c => !(c.item && c.item.dead) && c.u.angleTo(u) * R < c.r + r + .25); }
/* put one painted thing in the world. check = only where it fits (the page while painting; a rebuild places as stored).
   Returns the item or null. */
function place(w, d, check) { const D = def(d.a); if (!D || D.kind !== 'item') return null; const m = make(w, D, d); if (!m) return null;
  const u = V(d.u); if (check && (!fits(w, u, m.r) || w.wetU(u))) return null;   // not under water (a rebuild would leave it out too)
  w.orient(m.g, u, m.lift, d.y == null ? 0 : d.y, m.foot);
  let cols; if (m.bcols) cols = m.bcols.map(c => ({u: new THREE.Vector3(c[0], 0, c[1]).applyQuaternion(m.g.quaternion).add(m.g.position).normalize(), r: c[2], h: c[3]}));
  else cols = m.solid ? [{r: m.r, h: m.h}] : [];
  const it = w._addItem(m.kind, m.group, u, m.g, cols, m.opts); if (it) it.painted = true; return it || null; }
// take everything out within rad (m) of u: things (painted and generated) and ground cover. gen = only what the generator made
function erase(w, u, rad, gen, di) { const R = w.R, gone = new Set(), later = o => di != null && o && o.di != null && o.di > di;
  for (let i = w.items.length - 1; i >= 0; i--) { const it = w.items[i]; if (gen && it.painted) continue; if (later(it)) continue; if (it.u.angleTo(u) * R > rad) continue;
    w.setFade(it, 1); if (it.mesh.parent) it.mesh.parent.remove(it.mesh); if (w._dropStump) w._dropStump(it); it.dead = true; it.erased = true; it.regrowAt = 0; gone.add(it); w.items.splice(i, 1); }
  if (gone.size) for (let i = w.solids.length - 1; i >= 0; i--) if (gone.has(w.solids[i].item)) w.solids.splice(i, 1);
  const cosR = Math.cos(Math.min(Math.PI, rad / R)), Z = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const c of w.cover) { if (c.wp && gen) continue; let n = 0;
    for (let i = 0; i < c.hid.length; i++) { if (c.us[i * 3] * u.x + c.us[i * 3 + 1] * u.y + c.us[i * 3 + 2] * u.z < cosR) continue; if (c.hid[i] < 30000) { c.hid[i] = 30000; c.im.setMatrixAt(i, Z); n++; } }
    if (n) c.im.instanceMatrix.needsUpdate = true; }
  if (!gen) w.root.children.forEach(m => { if (!m.isInstancedMesh || !m.userData.rgDecor || later(m.userData)) return; const A = m.instanceMatrix.array; let n = 0;   // the Regions' wheat, reeds, stones ...
    for (let i = 0; i < m.count; i++) { const x = A[i * 16 + 12], y = A[i * 16 + 13], z = A[i * 16 + 14], l = Math.hypot(x, y, z); if (l < 1e-3 || (x * u.x + y * u.y + z * u.z) / l < cosR) continue; m.setMatrixAt(i, Z); n++; }
    if (n) m.instanceMatrix.needsUpdate = true; });
  return gone.size; }

/* ---------------------------------------------------------------- ground cover (instanced, no collisions) */
const COVER_GEO = {grass: s => new THREE.ConeGeometry(.09 * s, .55 * s, 4), stones: s => new THREE.DodecahedronGeometry(.22 * s, 0), crystals: s => new THREE.OctahedronGeometry(.22 * s, 0)};
// the spots of cover dab i (its own seed; dropped where a later erase dab reaches, on steep faces and in water)
function coverSpots(w, L, i) { const d = L[i], q = rng(d.z || 1), c = V(d.u), R = w.R, r = Math.max(.3, d.r || 4), n = Math.max(0, Math.min(400, Math.round(d.n || 10))), out = [];
  const t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(), t2 = new THREE.Vector3().crossVectors(c, t1);
  const er = []; for (let j = i + 1; j < L.length; j++) if (L[j].a === 'erase') er.push([V(L[j].u), (L[j].r || 4) / R]);
  for (let k = 0; k < n; k++) { const a = q() * Math.PI * 2, dd = Math.sqrt(q()) * r, sc = .75 + q() * .55, yaw = q() * Math.PI * 2, j = q();
    const u = c.clone().addScaledVector(t1, Math.cos(a) * dd / R).addScaledVector(t2, Math.sin(a) * dd / R).normalize();
    if (er.some(([e, ar]) => u.angleTo(e) < ar)) continue; if (w.terrOn && w.steepU(u, .4)) continue; if (w.wetU(u)) continue; out.push({u, sc, yaw, j}); }
  return out; }
// (re)build every painted ground cover mesh of this world from the dab list L
function cover(w, L) { L = L || dabsOf(w.cfg, w.planetNo);
  (w._wpCover || []).forEach(c => { w.root.remove(c.im); const i = w.cover.indexOf(c); if (i >= 0) w.cover.splice(i, 1); if (c.mk && w.mats[c.mk]) { w.mats[c.mk].dispose(); delete w.mats[c.mk]; } }); w._wpCover = [];
  const by = new Map(); L.forEach((d, i) => { const D = def(d.a); if (!D || D.kind !== 'cover') return; const s = (d.s || 100) / 100; w._dkTo = i; const pts = coverSpots(w, L, i); w._dkTo = null; pts.forEach(p => { p.s = s; p.i = i; });
    if (!by.has(D)) by.set(D, []); by.get(D).push(...pts); });
  const C = w.cfg.cover || {}, cs = (C.size_pct || 100) / 100, o = new THREE.Object3D(), M = new THREE.Matrix4(), S = new THREE.Matrix4(), col = new THREE.Color(), tint = ((w.cfg.kits || {}).tint_pct || 0) / 100;
  const push = (im, us, mk) => { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; w.root.add(im);
    const c = {im, us, keep: im.instanceMatrix.array.slice(), hid: new Uint16Array(im.count), wp: true, mk}; w.cover.push(c); w._wpCover.push(c); };
  for (const [D, pts] of by) { if (!pts.length) continue;
    // the list of kit pieces: its own, or this planet's theme for "this planet's art"
    let list = D.list, h = D.h, wide = D.wide, theme = D.theme;
    if (!list && D.sub !== 'crystals' && w.kitsOn) { const KT = w.kitTheme(); const G = KT && KT[D.sub]; if (G && G.list.length) { list = G.list.slice(0, 5); h = G.h; wide = G.wide; theme = w.theme; } }
    if (list && D.kits && !wantKits(w, D)) list = null;
    const parts = list ? list.map(e => EnvKits.partOf(theme, e)).filter(Boolean).slice(0, 5) : [];
    if (parts.length) { parts.forEach((p, vi) => { const mine = pts.filter((_, k) => k % parts.length === vi); if (!mine.length) return;
        const b = p.box, ph = Math.max(.02, b.max.y - b.min.y), wd = Math.max(.02, b.max.x - b.min.x, b.max.z - b.min.z), mid = h ? (h[0] + h[1]) / 2 * cs : cs, sc = h ? mid / (wide ? wd : ph) : cs;
        const T0 = new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2), us = new Float32Array(mine.length * 3);
        const ims = p.meshes.map(mm => new THREE.InstancedMesh(mm.geo, EnvKits.matFor(w, mm.mat, tint), mine.length));
        mine.forEach((q, j) => { w._dkTo = q.i; w.orient(o, q.u, -.02, q.yaw); w._dkTo = null; o.updateMatrix(); const k = sc * q.sc * q.s; S.makeScale(k, k, k); M.copy(o.matrix).multiply(S).multiply(T0); col.setScalar(.86 + q.j * .14);
          ims.forEach(im => { im.setMatrixAt(j, M); im.setColorAt(j, col); }); us[j * 3] = q.u.x; us[j * 3 + 1] = q.u.y; us[j * 3 + 2] = q.u.z; });
        ims.forEach(im => push(im, us)); }); continue; }
    // hand-made (no art): like world3d.js _buildCover
    const k = D.sub === 'stones' ? 'stones' : D.sub === 'crystals' ? 'crystals' : 'grass', geo = COVER_GEO[k](cs); w.geos.push(geo);
    const cols = k === 'grass' ? w.pal.grass : k === 'stones' ? w.pal.rock : w.pal.crystal, lift = k === 'grass' ? .25 * cs : k === 'stones' ? .08 * cs : .3 * cs;
    const mat = k === 'crystals' ? w.nbMat(new THREE.MeshBasicMaterial({color: 0xffffff})) : w.nbMat(new THREE.MeshToonMaterial({color: 0xffffff, gradientMap: w.grad})); const mk = 'wpc' + (w._wpN = (w._wpN || 0) + 1); w.mats[mk] = mat;
    const per = k === 'grass' ? 3 : 1, im = new THREE.InstancedMesh(geo, mat, pts.length * per), us = new Float32Array(pts.length * per * 3); let j = 0;
    for (const q of pts) for (let b = 0; b < per; b++) { w._dkTo = q.i; w.orient(o, q.u, lift, q.yaw); w._dkTo = null; if (k === 'grass') { o.translateX((b - 1) * .1 * cs); o.rotateZ((b - 1) * .3); o.scale.setScalar(q.sc * q.s); }
      else if (k === 'stones') o.scale.set(q.sc * 1.2 * q.s, q.sc * .6 * q.s, q.sc * q.s); else { o.scale.set(q.s, (1.6 + q.j * 1.4) * q.s, q.s); o.rotateX(q.j - .5); }
      o.updateMatrix(); im.setMatrixAt(j, o.matrix); col.set(cols[(q.j * cols.length) | 0] || cols[0]).offsetHSL(0, 0, (q.sc - 1) * .1); im.setColorAt(j, col); us[j * 3] = q.u.x; us[j * 3 + 1] = q.u.y; us[j * 3 + 2] = q.u.z; j++; }
    push(im, us, mk); } }

/* ---------------------------------------------------------------- paths & ground textures
   One mesh per stroke laid on the ground (a ribbon as wide as the brush with round ends, or a round patch for a click),
   textured with its Poly Haven picture at its real size (Size % scales it), a ragged edge cut by the picture's own
   grain. Later strokes draw over earlier ones. No collisions: decoration on the ground, like the Regions' roads. */
const PATH_LIFT = .045, PATH_TONE = 0xb4a27e;   // the planet's lights (bluish sky light 0xb0c0ff + sun) are bright and cool: the photos are toned down and warmed back so they keep their own colours
function pathMat(w, k, layer) { const key = 'wpp_' + k + '_' + layer; if (w.mats[key]) return w.mats[key];
  const m = w.nbMat(new THREE.MeshToonMaterial({color: PATH_TONE, map: groundTex(k), gradientMap: w.grad, polygonOffset: true, polygonOffsetFactor: -2 - layer, polygonOffsetUnits: -4 - layer * 2}));
  m.customProgramCacheKey = () => 'pbPath';
  m.onBeforeCompile = sh => { sh.vertexShader = 'attribute float pe;\nvarying float vPe;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvPe = pe;');
    sh.fragmentShader = 'varying float vPe;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\n\t{ float pg = texture2D( map, vUv * 0.37 + 0.21 ).g * 0.6 + texture2D( map, vUv * 1.9 ).r * 0.4; if ( vPe > 0.8 + 0.2 * pg ) discard; }'); };
  return (w.mats[key] = m); }
// the strokes of the dab list: [{D, d0 (first dab), i (its index), pts: [u], r, s}] in painting order
function pathStrokes(L) { const out = [], by = new Map();
  L.forEach((d, i) => { const D = def(d.a); if (!D || D.kind !== 'path') return; const key = d.a + '|' + (d.k == null ? 'i' + i : d.k);
    let S = by.get(key); if (!S) { S = {D, d0: d, i, pts: [], r: Math.max(.2, d.r || D.r)}; by.set(key, S); out.push(S); } S.pts.push(V(d.u)); });
  return out; }
function pathMesh(w, S, layer) { const R = w.R, r = S.r, P = PATH[S.D.tex], tile = Math.max(.1, P[4] * (S.d0.s || 100) / 100), pos = [], nrm = [], uv = [], pe = [], idx = [];
  const put = (q, a, b, e) => { const h = (w.terrOn ? w.hU(q) : 0) + PATH_LIFT; pos.push(q.x * (R + h), q.y * (R + h), q.z * (R + h)); nrm.push(q.x, q.y, q.z); uv.push(a / tile, b / tile); pe.push(e); };
  const pts = S.pts.filter((u, i) => !i || u.angleTo(S.pts[i - 1]) * R > .05);
  if (pts.length < 2) { const c = pts[0], t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(), t2 = new THREE.Vector3().crossVectors(c, t1);
    const nr = Math.max(2, Math.ceil(r / .6)), na = Math.max(16, Math.min(64, Math.ceil(r * 6)));
    put(c, 0, 0, 0); for (let i = 1; i <= nr; i++) for (let j = 0; j < na; j++) { const rr = r * i / nr, a = j / na * Math.PI * 2, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      put(c.clone().addScaledVector(t1, x / R).addScaledVector(t2, z / R).normalize(), x, z, rr / r); }
    for (let j = 0; j < na; j++) idx.push(0, 1 + (j + 1) % na, 1 + j);
    for (let i = 1; i < nr; i++) for (let j = 0; j < na; j++) { const a = 1 + (i - 1) * na + j, b = 1 + (i - 1) * na + (j + 1) % na, c2 = a + na, d2 = b + na; idx.push(a, b, c2, b, d2, c2); } }
  else { // the stroke's line, resampled smoothly (Catmull-Rom) every ~0.4 m, ends pushed out by r for round caps
    const cr = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return new THREE.Vector3(
      .5 * (2 * b.x + (-a.x + c.x) * t + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * t2 + (-a.x + 3 * b.x - 3 * c.x + d.x) * t3),
      .5 * (2 * b.y + (-a.y + c.y) * t + (2 * a.y - 5 * b.y + 4 * c.y - d.y) * t2 + (-a.y + 3 * b.y - 3 * c.y + d.y) * t3),
      .5 * (2 * b.z + (-a.z + c.z) * t + (2 * a.z - 5 * b.z + 4 * c.z - d.z) * t2 + (-a.z + 3 * b.z - 3 * c.z + d.z) * t3)).normalize(); };
    const line = [], n = pts.length; for (let i = 0; i < n - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)], m = Math.max(1, Math.ceil(b.angleTo(c) * R / .4));
      for (let k = 0; k < m; k++) line.push(cr(a, b, c, d, k / m)); } line.push(pts[n - 1].clone());
    const ext = (p, q) => { const ax = new THREE.Vector3().crossVectors(q, p); if (ax.lengthSq() < 1e-14) return p.clone(); return p.clone().applyAxisAngle(ax.normalize(), r / R).normalize(); };
    const capN = Math.max(2, Math.ceil(r / .4)), L2 = []; for (let k = capN; k >= 1; k--) L2.push({u: ext(line[0], line[1]).lerp(line[0], 1 - k / capN).normalize(), o: k / capN});
    line.forEach(u => L2.push({u, o: 0})); const e = line.length - 1; for (let k = 1; k <= capN; k++) L2.push({u: line[e].clone().lerp(ext(line[e], line[e - 1]), k / capN).normalize(), o: k / capN});
    const nc = Math.max(2, Math.ceil(2 * r / .6)); let sAcc = 0;
    for (let i = 0; i < L2.length; i++) { const u = L2[i].u, a = L2[Math.max(0, i - 1)].u, b = L2[Math.min(L2.length - 1, i + 1)].u, dir = new THREE.Vector3().subVectors(b, a), side = new THREE.Vector3().crossVectors(u, dir).normalize();
      if (i) sAcc += L2[i - 1].u.angleTo(u) * R;
      for (let j = 0; j <= nc; j++) { const off = -r + 2 * r * j / nc, ac = Math.abs(off) / r, o = L2[i].o; put(u.clone().addScaledVector(side, off / R).normalize(), off, sAcc, Math.sqrt(ac * ac + o * o)); }
      if (i) { const o0 = (i - 1) * (nc + 1), o1 = i * (nc + 1); for (let j = 0; j < nc; j++) idx.push(o0 + j, o1 + j, o0 + j + 1, o0 + j + 1, o1 + j, o1 + j + 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('pe', new THREE.Float32BufferAttribute(pe, 1)); g.setIndex(idx); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, pathMat(w, S.D.tex, layer)); m.userData.wpPath = true; m.renderOrder = -7; return m; }
// (re)build every painted path of this world from the dab list L; clear = also take out what the generator placed under them
function paths(w, L, clear) { L = L || dabsOf(w.cfg, w.planetNo);
  (w._wpPaths || []).forEach(m => { w.root.remove(m); m.geometry.dispose(); const i = w.geos.indexOf(m.geometry); if (i >= 0) w.geos.splice(i, 1); }); w._wpPaths = [];
  pathStrokes(L).forEach((S, n) => { if (clear) L.forEach((d, i) => { if (d.a === S.d0.a && d.k === S.d0.k && (d.k != null || i === S.i)) erase(w, V(d.u), S.r + .6, true, i); });
    w._dkTo = S.i; const m = pathMesh(w, S, n % 6); w._dkTo = null; w.geos.push(m.geometry); w.root.add(m); w._wpPaths.push(m); }); }

/* ---------------------------------------------------------------- world3d.js: after everything the generator made */
function build(w, painted) { const L = dabsOf(w.cfg, w.planetNo); if (!L.length) return; let n = 0;
  if (painted) { const pr = (w.regions || []).some(g => g.painted); w._noDeck = true; try { w.paintSeat = reseat(w, !!w.pOrd); if (pr) buildRegions(w); } finally { w._noDeck = false; } }
  // in painting order: an erase dab takes what stands before it; a thing painted before a lake / region painted over it is left out
  const PR = (w.regions || []).filter(g => g.painted);
  for (let i = 0; i < L.length; i++) { const d = L[i], D = def(d.a); if (!D) continue;
    if (d.a === 'erase') erase(w, V(d.u), d.r || D.r, false, i);
    else if (D.kind === 'item') { const u = V(d.u);
      if (PR.some(g => g.di > i && Regions.inside(w, g, u, .5)) || w.waters.some(b => b.painted && w._inB(b, u) && w.hU(u) < b.full - .05)) continue;
      w._dkTo = i; const it = place(w, d, false); if (it) { n++; const h = w.hU(u); w._dkTo = null; if (w.dkN && w.hU(u) > h + .3) { it.under = true; w.solids.forEach(s => { if (s.item === it) s.un = true; }); } } w._dkTo = null; } }   // a cover painted over it later: it stands under it
  cover(w, L); paths(w, L, true); w.paintStats = {things: n, dabs: L.length}; }
/* ---------------------------------------------------------------- previews (World Studio's asset icons: js/asseticons.js) */
// the mesh of one thing as painted (not placed): {g, h, r} or null (its art not in yet)
// (never asks the world for art: a picture must not make the planet rebuild when it comes in)
function mesh(w, id) { const D = def(id); if (!D || D.kind !== 'item' || D.pick) return null; if (D.kits && !kitsReady(D) && (D.make === 'build' || D.make === 'model')) return null;
  const kw = w.kitWait; try { return make(w, D, {a: id, s: 100, z: 7, y: 0}); } catch (e) { return null; } finally { w.kitWait = kw; } }
// what a land / landform brush lays down, on a flat stand-in planet round +Y: {blobs: [[c, rad, H, sh]], strips: [[a, b, w, hA, hB, mode]], lakes, R}
function preview(id) { const D = def(id); if (!D || D.kind !== 'land') return null; const R = 1000, r = D.r || 6, h = D.h || 0, at = x => [Math.sin(x / R), Math.cos(x / R), 0];
  let dabs = [{a: id, u: at(0), r, h, z: 7, k: 1}];
  if (D.level) dabs = [{a: 'land:massif', u: at(0), r: r * 1.8, h: r * 1.1, z: 7, k: 1}, ...[-1, 0, 1].map(k => ({a: id, u: at(k * r * .5), r, h: r * .45, k: 2}))];   // a terrace cut into a mountain
  else if (D.line != null || D.peaks) dabs = [-1, 0, 1].map(k => ({a: id, u: at(k * r * (D.peaks ? 1.2 : 1)), r, h, z: 7 + k, k: 1}));
  else if (D.lake) dabs = [-.5, .5].map(k => ({a: id, u: at(k * r), r, h, z: 7, k: 1}));
  const ops = {blobs: [], strips: [], lakes: null, R}, w = {cfg: {paint: {p1: dabs}}, planetNo: 1, R, regions: null, tValleys: []};
  const frame = c => { const t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(); return [t1, new THREE.Vector3().crossVectors(c, t1)]; };
  const along = (c, a, d) => { const [t1, t2] = frame(c), dir = t1.multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)); return c.clone().applyAxisAngle(new THREE.Vector3().crossVectors(c, dir).normalize(), d / R).normalize(); };
  const beyond = (b, c, d) => { const ax = new THREE.Vector3().crossVectors(b, c); if (ax.lengthSq() < 1e-10) return along(c, 0, d); return c.clone().applyAxisAngle(ax.normalize(), d / R).normalize(); };
  const T = typeof World3D !== 'undefined' && World3D.defaults ? World3D.defaults().terrain : {};
  terrain(w, {R, T, flat: 0, G: {}, mC: [], vC: [], along, beyond, add: (c, rad, H, sh) => { ops.blobs.push([c.clone(), rad, H, sh]); return true; },
    strip: (a, b, wd, hA, hB, m) => { ops.strips.push([a.clone(), b.clone(), wd, hA, hB, m]); }, lake: (c, rad) => { w.tValleys.push([{c: c.clone(), r: rad}]); }});
  ops.lakes = w.tValleys; return ops; }
// the art of an asset that could not be loaded (painting it would place nothing)
const kitsFailed = D => !!(D && D.kits && D.kits.some(k => kitState(k) === -1));
const has = (cfg, n, kinds) => dabsOf(cfg, n).some(d => { const D = def(d.a); return D && kinds.includes(D.kind); });

return {GROUPS, catalog, def, kitsFor, kitsReady, kitsFailed, terrain, build, mesh, preview, place, erase, cover, paths, groundTex, groundRetry, PATHS, fits, has, dabsOf, rng, nice};
})();
if (typeof window !== 'undefined') window.WorldPaint = WorldPaint;

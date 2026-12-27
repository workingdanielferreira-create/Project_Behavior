'use strict';
/* THE DROWNED: the way DOWN. A warm island, a jungle isle, then the sea floor: reef, a city under water, the edge, the trench.
   The sea floor is the planet's own ground (0 m), the sea stands 14 m over it, the islands stick out, the trench falls to -30.
   Stages: 1 Landfall (level 8-13) > 2 Fernback Isle and the Mangroves (12-19) > 3 the Reef, the Sunken City (18-26) > 4 the Maw
   (24-31), its great shark (34-38) and what sleeps in the cave under it. Behind: the Cold Teeth, the Whale Road, Smoke Isle, the Lost Ring. */
function planDrowned(base) {
  const SEA = 14, c = base({planet: {radius_m: 120, looks: ['meadow'], patches: 40}, kits: {planet1: 'jungle', buildings: 0, props: 0}, gravity: {gravity_pct: 45, jump_pct: 150},
    water: {sea: true, sea_level_m: SEA, start_island: false, clarity_pct: 62, wade_slow_pct: 28, sandy_bed: true, flood_caves: true}, terrain: {pale_peaks: false}, regions: {cars_pct: 12}, cover: {grass: 5, stones: 4}, scenery: {trees: 0, tree_kinds: ['round', 'twisted'], groves: 0, forest: false},
    atmosphere: {clouds: 34, fog_pct: 125, motes: 420}, sky: {moons: 2, moon_size_pct: 180, stars: 350}});
  const p = new WK.Plan('The_Drowned', 'The Drowned', 5203, c), at = (b, d) => p.at(b, d), O = at(0, 0);
  const port = p.place('saltmarket', at(140, 20), 13), fern = p.place('fernback', at(62, 88), 30), mang = p.place('mangroves', at(282, 82), 26), reef = p.place('reef', at(330, 66), 22), city = p.place('sunken_city', at(8, 104), 37),
    wreck = p.place('wreck', at(40, 62), 12), maw = p.place('maw', at(2, 190), 40), kelp = p.place('kelp_forest', at(318, 128), 26), cold = p.place('cold_teeth', at(176, 176), 34), whale = p.place('whale_road', at(262, 176), 36),
    smoke = p.place('smoke_isle', at(94, 190), 26), ring = p.place('lost_ring', at(196, 318), 26), pillars = p.place('storm_pillars', at(128, 116), 26), grave = p.place('ship_graves', at(228, 104), 18);
  p.place('landfall', O, 26); p.place('beach', at(210, 26), 10);
  const palm = ['tree:jungle:dead', 'tree:jungle:dead', 'tree:jungle:round'], fernT = ['tree:jungle:pine', 'tree:jungle:round', 'tree:jungle:twisted'], bush = ['model:jungle:Shrub_elephantear', 'model:jungle:Shrub_bromeliad', 'model:jungle:Shrub_salal', 'model:jungle:Banana_1'];
  // an island: a wide beach that runs down into the sea, then the land on it
  const isle = (u, r, h, on) => { if (!on) p.flat(u, r * 1.75, SEA - 4); for (let i = 0; i < 4; i++) p.flat(p.off(u, i * 97 + 30, r * .62), r * .72, SEA + 1.1); p.flat(u, r * 1.08, SEA + 1.4); p.raise(u, r * .8, h, {p: 'soft'}); };
  /* ---------------- the land */
  p.swells(20, 90, 370, [1.5, 5]);
  p.flat(at(140, 26), 34, SEA - 4); isle(O, 34, 2.4); isle(at(140, 24), 17, .8, 1); p.hill(at(300, 14), 13, 4);
  isle(fern, 32, 5); p.massif(p.off(fern, 30, 10), 34, 12); p.hill(p.off(fern, 250, 14), 12, 4);
  for (const [b, d, r] of [[24, 34, 6], [36, 46, 6.5], [48, 56, 6]]) p.flat(at(b, d), r * 1.9, SEA + .8);                            // sandbars: stepping stones to Fernback
  p.flat(mang, 40, SEA - 3); for (const [b, d, r] of [[0, 0, 11], [50, 13, 8], [120, 15, 9], [200, 13, 8], [270, 16, 9], [330, 14, 8], [20, 24, 7], [160, 25, 7]]) p.flat(p.off(mang, b, d), r * 1.25, SEA + .7);   // the mangroves: mud banks with channels between
  isle(cold, 14, 2); for (let i = 0; i < 11; i++) p.raise(p.off(cold, i * 137.5, 9 + 26 * Math.sqrt(i / 11)), p.r(7, 11), p.r(18, 30), {f: i % 3 ? 'hexagon' : 'square', p: 'cone'});                                       // ice teeth
  isle(smoke, 26, 2); p.dab('link:mountain:caldera', smoke, {r: 24, h: 17, k: ++p.k});
  p.flat(ring, 46, SEA - 4); p.stroke('land:plateau', p.ring(ring, 25, 0, 330, 5), {r: 13, h: SEA + 1.5}); p.flat(ring, 13, 5);
  for (let i = 0; i < 9; i++) p.raise(p.off(pillars, i * 137.5, 25 * Math.sqrt((i + .4) / 9)), p.r(4, 6.5), p.r(20, 34), {f: 'round', p: 'flat'});                                                                        // the storm pillars
  p.raise(reef, 24, -1.5); for (let i = 0; i < 8; i++) p.hill(p.off(reef, i * 45, 15), 7, p.r(2, 5));
  p.range([p.off(kelp, 60, 24), p.off(kelp, 90, 14), p.off(kelp, 130, 20)], 8, 6);
  p.raise(whale, 46, -11); p.raise(p.off(whale, 90, 30), 26, -8);
  // the shelf breaks off behind the city: three great steps into the dark
  p.raise(maw, 50, -10, {f: 'natural'}); p.raise(p.off(maw, 0, 5), 37, -10, {f: 'natural'}); p.raise(p.off(maw, 0, 8), 25, -11, {f: 'natural', p: 'flat'}); p.gorge([p.off(city, 0, 30), at(4, 146), p.off(maw, 180, 24)], 7, q => -2 - 17 * q);
  p.raise(at(337, 58), 6.5, 46, {f: 'hexagon', p: 'flat'}); p.raise(at(10, 58), 5.5, 38, {f: 'round', p: 'flat'}); p.raise(at(16, 66), 4.5, 27, {f: 'hexagon', p: 'flat'});   // the Gate: sea stacks you see from the first step, the way down lies between them
  p.region('city', city, 37);
  /* ---------------- under the land */
  const mouth = p.off(fern, 200, 20), den = p.off(fern, 30, 10); p.tunnel([mouth, p.off(fern, 200, 4), den], 3.6, SEA + 1, {hole: true, slope: 14, c: 6}); p.cavern(den, 14, SEA + 1, 10.5); p.place('serpent_den', den, 11);                  // dry: the serpent's den
  const thr = p.off(maw, 0, 42), th0 = p.off(maw, 0, 8); p.tunnel([th0, p.off(maw, 0, 24), thr], 4.6, -40, {c: 9, slope: 42}); p.cavern(thr, 17, -40, 15); p.place('drowned_throne', thr, 15);
  const g1 = p.off(kelp, 100, 16); p.tunnel([p.off(kelp, 270, 10), kelp, g1], 3.4, -8, {c: 6, slope: 26}); p.cavern(g1, 10, -8, 8); p.place('sea_cave', g1, 10);
  /* ---------------- ways and ground */
  p.patch('sand', O, 15); for (const [b, d] of [[40, 26], [100, 27], [180, 27], [230, 27], [290, 27], [340, 27]]) p.patch('sand', at(b, d), 10); p.patch('sand', p.off(fern, 230, 32), 9); p.patch('sand', p.off(fern, 270, 32), 9); p.patch('sand', p.off(cold, 0, 0), 7);
  for (const [b, d] of [[24, 34], [36, 46], [48, 56]]) p.patch('sand', at(b, d), 6); for (const [b, d, r] of [[0, 0, 9], [50, 13, 6], [120, 15, 7], [200, 13, 6], [270, 16, 7]]) p.patch('mud', p.off(mang, b, d), r);
  p.path('boardwalk', p.way([at(150, 6), p.off(port, 180, 4), p.off(port, 0, 16)], 1), 1.6); p.path('beaten', p.way([O, at(300, 16), at(296, 30)], 1, 2), 1.4); p.path('sand', p.way([at(24, 14), at(24, 34), at(36, 46), at(48, 56), p.off(fern, 200, 26), mouth], 1, 1), 2);
  p.path('river_cobble', p.way([at(352, 34), at(344, 54), at(356, 66), p.off(city, 180, 34)], 1, 2), 2.2); p.path('river_cobble', p.way([p.off(city, 0, 36), at(4, 146), p.off(maw, 180, 24)], 1, 1), 2.4);
  p.patch('cracked_mud', p.off(maw, 0, 8), 14); p.patch('river_cobble', reef, 12); p.patch('mossy_cobble', kelp, 12); p.patch('gravel', p.off(maw, 180, 24), 9);
  /* ---------------- what stands there */
  const B = (a, u, to, s, r) => p.put(a, u, s || 100, to ? p.face(u, to) : null, r || 5);
  // Landfall and Saltmarket: huts on the sand, boats never came back
  B('model:slum:Market_shelter', p.off(port, 300, 6), port, 100, 3); B('model:slum:Big_house_open', p.off(port, 60, 7), port, 100, 4); B('model:slum:Hut_wooden', p.off(port, 120, 8), port, 100, 3); B('model:slum:Hut_corner', p.off(port, 210, 8), port, 100, 3);
  p.put('model:props:Stall_Empty', p.off(port, 0, 2), 100, null, 1.4); p.strew(['model:props:Barrel', 'model:props:Crate_Wooden', 'model:props:Bag', 'model:slum:Water_barrel'], port, 12, 9, {gap: .9}); [[330, 3, 'Man_02'], [80, 3, 'Woman_05'], [190, 5, 'Man_09'], [20, 9, 'Woman_08']].forEach(([b, d, n]) => p.put('model:people:' + n, p.off(port, b, d), 100, null, .5));
  p.strew(palm, O, 34, 26, {in: 9, gap: 2.6, lo: SEA + .8, s: [90, 160]}); p.strew(bush, O, 32, 18, {in: 9, gap: 1.6, lo: SEA + 1}); p.put('build:part:Kapok_Grand_3@jungle', at(300, 14), 110, null, 5); p.cover(['cover:jungle:Cover_tussock', 'cover:jungle:Cover_lushgrass', 'cover:jungle:Cover_reeds'], O, 30, 260);
  // Fernback: the isle time forgot
  p.put('build:part:Kapok_Grand_4@jungle', p.off(fern, 270, 12), 120, null, 5); p.put('build:part:Baobab_Grand_1@jungle', p.off(fern, 120, 20), 100, null, 5); p.put('model:giants:Banyan_tree', p.off(fern, 330, 26), 90, null, 6);
  p.strew(fernT, fern, 36, 70, {gap: 2.3, lo: SEA + .8, s: [100, 190]}); p.strew(bush, fern, 34, 34, {gap: 1.5, lo: SEA + .8, s: [100, 170]}); p.cover(['cover:jungle:Cover_swordfern', 'cover:jungle:Cover_bracken', 'cover:jungle:Cover_treefernling'], fern, 32, 420); p.shard(p.off(fern, 200, 27), 4, 3, 70);
  // the mangroves: roots, reeds, a raised hut or two
  p.strew(['tree:jungle:twisted', 'tree:nature:twisted', 'tree:jungle:round'], mang, 28, 48, {gap: 2, any: true, lo: 8, s: [90, 170]}); p.cover(['cover:jungle:Cover_reeds', 'cover:jungle:Cover_sasa'], mang, 26, 260); B('model:slum:Hut_wooden', p.off(mang, 120, 14), mang, 110, 3); B('model:slum:Hut_wooden_front', p.off(mang, 330, 13), mang, 110, 3); p.fence('palisade', p.ring(mang, 9, 20, 160, 2.2));
  // the reef: coral of crystal and living stone
  p.strew(['crystal'], reef, 23, 24, {wet: true, gap: 1.3, s: [60, 150]}); p.strew(['model:jungle:Shrub_bromeliad', 'model:jungle:Shrub_elephantear', 'model:garden:Shrub_azalea'], reef, 25, 30, {wet: true, gap: 1.3, s: [110, 220]}); p.strew(['boulder', 'stack@village', 'model:nature:Rock_Medium_1'], reef, 27, 12, {wet: true, gap: 2, s: [60, 110]});
  // the wreck, and the graves of the other ships
  p.put('model:navy:Patrol_ship', wreck, 100, 1.1, 8); p.strew(['model:slum:Crate_stack', 'model:props:Barrel', 'model:slum:Wooden_crate'], wreck, 16, 10, {wet: true, gap: 1.2, in: 8}); p.put('model:navy:Patrol_ship', p.off(grave, 200, 9), 80, 2.6, 7); p.put('model:navy:Patrol_ship', p.off(grave, 20, 12), 70, 4.4, 7); p.strew(['model:slum:Crate_stack', 'boulder', 'model:slum:Barrel'], grave, 22, 12, {wet: true, gap: 1.6});
  // the sunken city: its towers still break the surface; kelp in the streets
  p.strew(['model:jungle:Shrub_elephantear', 'tree:garden:pine'], city, 48, 26, {in: 38, wet: true, gap: 2.2, s: [110, 180]}); p.shard(p.off(city, 0, 43), 6, 5, 110); p.shard(p.off(city, 180, 42), 3, 3, 80); B('build:temple', p.off(city, 90, 48), city, 110, 8); B('build:colonnade', p.off(city, 60, 48), city, 100, 6); B('build:ruin', p.off(city, 120, 48), city, 110, 6);
  // silt and weed over its streets
  for (let i = 0; i < 16; i++) p.patch(['sand', 'mud', 'mossy_cobble', 'sand'][i % 4], p.off(city, i * 137.5, 35 * Math.sqrt((i + .4) / 16)), p.r(5, 9)); p.strew(['model:jungle:Shrub_elephantear', 'model:jungle:Shrub_bromeliad', 'tree:garden:pine', 'crystal'], city, 34, 30, {wet: true, on: true, gap: 2.4, s: [90, 170]});
  // trails on the sea floor behind the city
  p.path('river_cobble', p.way([p.off(maw, 270, 40), p.off(whale, 90, 34), whale], 1, 4), 1.6); p.path('river_cobble', p.way([whale, p.off(grave, 0, 16)], 1, 4), 1.6); p.path('river_cobble', p.way([p.off(cold, 0, 40), p.off(ring, 180, 36)], 1.2, 5), 1.6);
  p.path('river_cobble', p.way([p.off(city, 90, 42), p.off(pillars, 270, 20)], 1, 4), 1.6); p.path('river_cobble', p.way([p.off(pillars, 0, 22), p.off(smoke, 180, 34)], 1, 4), 1.6); p.path('river_cobble', p.way([p.off(smoke, 90, 34), p.off(cold, 270, 34)], 1.2, 4), 1.6);
  // the kelp forest: whole trees of it, up to the light
  p.strew(['tree:garden:pine', 'tree:garden:pine', 'tree:jungle:pine'], kelp, 28, 60, {wet: true, gap: 2.2, s: [130, 230]}); p.strew(['boulder', 'model:nature:Rock_Medium_2'], kelp, 28, 10, {wet: true, gap: 2, s: [70, 120]}); p.strew('crystal', kelp, 26, 8, {wet: true, gap: 1.4, s: [60, 110]});
  // the Maw: bare rock, then nothing, then the shard
  p.strew(['pillar@village', 'pillar', 'stack@village'], maw, 46, 20, {wet: true, gap: 2.6, s: [90, 190], steep: 2.6}); p.shard(p.off(maw, 0, 8), 14, 13, 170); p.shard(p.off(maw, 180, 24), 6, 6, 120);
  // Cold Teeth, Smoke Isle, the Lost Ring, the pillars
  p.strew('crystal', cold, 30, 9, {any: true, gap: 1.4, s: [70, 140]}); p.patch('snow', cold, 9); p.strew(['tree:nature:dead'], smoke, 27, 16, {gap: 2.2, lo: SEA + .6}); p.strew(['pillar', 'boulder'], smoke, 30, 10, {gap: 2, lo: SEA + .4, s: [60, 110]}); p.patch('gravel', p.off(smoke, 180, 24), 8);
  p.strew(palm, ring, 38, 24, {in: 20, gap: 2.4, lo: SEA + .8, s: [100, 170]}); p.strew(bush, ring, 38, 12, {in: 20, gap: 1.6, lo: SEA + .8}); for (let i = 0; i < 4; i++) B('build:colonnade', p.off(ring, i * 90 + 30, 9), ring, 90, 4); p.shard(ring, 5, 4, 130);
  for (let i = 0; i < 26; i++) { const v = at(p.r(0, 360), p.r(120, 370)); if (p.free(v, 4, {wet: true})) p.strew(p.pick([['crystal'], ['model:jungle:Shrub_elephantear', 'model:jungle:Shrub_bromeliad'], ['boulder', 'model:nature:Rock_Medium_3'], ['tree:garden:pine']]), v, 9, 6, {wet: true, gap: 2, s: [70, 170]}); }
  /* ---------------- who lives there */
  const night = [19, 6], sea = o => Object.assign({area: 'water'}, o), floor = o => Object.assign({area: 'seabed'}, o);
  p.live('seagull', 'landfall', 2).live('turtle', [at(340, 44), 14], 1, sea({add: 6})).live('seal', 'beach', 1).live('slime', [at(295, 26), 9], 1, {add: 7}).live('crocodile', 'mangroves', 1, {add: 11}).live('butterflyblue', 'fernback', 2, {hours: [5, 20]});
  p.live('elephant', 'fernback', 1, {add: 4}).live('stego', 'fernback', 1, {add: 5}).live('pachy', [p.off(fern, 260, 16), 16], 1, {add: 5}).live('predator', [p.off(fern, 120, 16), 18], 1, {add: 8}).live('spider', 'fernback', 1, {hours: night, add: 14}).live('titanoboa', 'serpent_den', 1, {area: 'cave', r: 10, add: -7}).live('arachnobeast', 'serpent_den', 1, {area: 'cave', r: 20, add: 13});
  p.live('lizardman', 'mangroves', 1, {add: 13}).live('lizardblue', 'mangroves', 1, {add: 12}).live('smallfry', 'mangroves', 1, {add: 11}).live('lizardlord', 'mangroves', 1, {r: 14, add: 6});
  p.live('jellyfish', 'reef', 1, sea({add: 14})).live('turtle', 'reef', 1, sea({add: 14})).live('elementalcrab', 'reef', 1, floor({add: 8})).live('smallfry', 'reef', 1, floor({add: 15})).live('zorag', 'wreck', 1, sea({r: 20, add: 9})).live('snapjaw', 'wreck', 1, floor({r: 16, add: 8}));
  p.live('reptilesoldier', 'sunken_city', 2, floor({add: 18})).live('slime', 'sunken_city', 1, floor({add: 17})).live('seaserpent', 'sunken_city', 1, sea({add: 9})).live('plaguedoctor', 'sunken_city', 1, floor({r: 20, add: 10})).live('jellyfish', 'kelp_forest', 1, sea({add: 18})).live('seaserpent', 'kelp_forest', 1, sea({add: 11})).live('bandtroll', 'sea_cave', 1, {area: 'cave', r: 10, add: 6});
  p.live('zorag', 'maw', 2, sea({add: 15})).live('elementalcrab', 'maw', 1, floor({add: 16})).live('megalodon', 'maw', 1, sea({r: 26, add: 6})).live('arachnobeast', 'drowned_throne', 1, {area: 'cave', r: 20, add: 24}).live('hydra', 'drowned_throne', 1, {area: 'cave', r: 8, add: 23});
  p.live('penguin', 'cold_teeth', 2, {add: 12}).live('seal', 'cold_teeth', 1, {add: 12}).live('orca', [p.off(cold, 270, 30), 26], 1, sea({add: 16})).live('iceelemental', 'cold_teeth', 1, {add: 12}).live('mythicwhale', 'whale_road', 1, sea({add: 20})).live('orca', 'whale_road', 1, sea({add: 18})).live('seaserpent', 'storm_pillars', 1, sea({add: 12})).live('reptilesoldier', 'ship_graves', 1, floor({add: 16}));
  p.live('leathdrake', 'smoke_isle', 1, {add: 12}).live('seagull', 'lost_ring', 1).live('lizardman', 'lost_ring', 1, {r: 36, add: 20}).live('seagull', 'cold_teeth', 1);
  return p.done();
}

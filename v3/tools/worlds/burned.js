'use strict';
/* THE BURNED: the way IN. Desert, a red canyon, a dead city, then under the smoking mountain, down to the molten heart.
   Stages: 1 the Last Camp and the Bonefields (level 20-26) > 2 Redcut, Rustport, the Hall of Swords (24-32) > 3 the Ashen City
   (28-36) > 4 the Throat (34-40), the Black Drake in the Core (44-48). Behind: Obsidian Spires, the Hive, the Glass Flats, the Roost, the Wound. */
function planBurned(base) {
  const c = base({planet: {radius_m: 120, looks: ['lava'], patches: 60}, kits: {planet1: 'dunes', buildings: 0, props: 0}, gravity: {gravity_pct: 70, jump_pct: 125},
    water: {sea: false, clarity_pct: 40}, regions: {cars_pct: 18}, cover: {grass: 4, stones: 6}, scenery: {trees: .35, tree_kinds: ['round', 'dead', 'pine'], groves: 6, grove_radius_m: 4, grove_density: 4},
    atmosphere: {clouds: 10, fog_pct: 125, motes: 520}, sky: {moons: 1, moon_size_pct: 260, stars: 300, ring_chance: 100, ring_width_pct: 60}});
  const p = new WK.Plan('The_Burned', 'The Burned', 6301, c), at = (b, d) => p.at(b, d), O = at(0, 0);
  const throat = p.place('throat', at(0, 100), 15), oasis = p.place('last_water', at(42, 40), 14), bones = p.place('bonefields', at(302, 78), 32), red = p.place('redcut', at(72, 104), 16), port = p.place('rustport', at(256, 88), 22),
    ash = p.place('ashen_city', at(158, 98), 38), halls = p.place('hall_of_swords', at(212, 112), 16), spires = p.place('obsidian_spires', at(88, 186), 28), glass = p.place('glass_flats', at(196, 204), 30), hive = p.place('hive', at(284, 176), 18),
    roost = p.place('roost', at(142, 232), 22), fields = p.place('fire_fields', at(4, 206), 34), dunes = p.place('worm_sea', at(248, 262), 36), wound = p.place('the_wound', at(20, 338), 30);
  p.place('last_camp', at(200, 14), 14); p.place('foot', at(0, 32), 12);
  const dead = ['tree:nature:dead', 'tree:dunes:dead'], cactus = ['tree:dunes:pine', 'tree:dunes:dead'], scrub = ['model:dunes:Shrub_agave', 'model:dunes:Shrub_creosote', 'model:dunes:Shrub_thornbush'], stone = ['boulder', 'stack@village', 'pillar'];
  /* ---------------- the land */
  p.dab('region:desert', O, {r: 46}); p.raise(O, 22, 2, {f: 'round'}); for (const [b, d, r, h] of [[340, 36, 12, 2.5], [110, 38, 14, 3], [160, 44, 13, 2.4], [250, 42, 13, 3]]) p.hill(at(b, d), r, h);
  p.swells(30, 125, 365, [2, 7]);
  // the Throat: a cone with its top blown off and fire in it, scarred by old lava
  p.hill(throat, 64, 14); p.hill(throat, 46, 19); p.hill(throat, 30, 21); p.flat(throat, 19, 48); p.raise(throat, 13, -9, {f: 'round', p: 'flat'}); p.lava(throat, 11.5, 3, {f: 'round', w: 90});
  for (const [b, d0, d1] of [[215, 24, 50], [320, 24, 46], [95, 24, 52]]) p.gorge(p.way([p.off(throat, b, d0), p.off(throat, b + 14, (d0 + d1) / 2), p.off(throat, b + 4, d1)], 8), 3.4, q => 26 * Math.pow(1 - q, 1.6) - 1);
  for (const [b, d, r] of [[219, 54, 6], [324, 51, 6], [99, 57, 7]]) p.lava(p.off(throat, b, d), r, 2);
  // Redcut: a canyon you can get lost in, with side arms and two mesas standing in it
  p.massif(p.off(red, 80, 24), 28, 13); p.massif(p.off(red, 270, 22), 26, 11); p.gorge([at(62, 62), at(66, 76), at(76, 90), at(70, 106), at(80, 122), at(74, 140), at(84, 154)], 8, q => -3 - 11 * Math.sin(Math.PI * Math.min(1, q * 1.15))); p.gorge([at(76, 90), at(88, 92), at(98, 100)], 5.5, q => -10 + 9 * q); p.gorge([at(80, 122), at(66, 128), at(56, 138)], 5.5, q => -12 + 11 * q);
  p.raise(at(70, 106), 13, -2.5, {p: 'flat'});
  // spires, glass, roost, wound
  for (let i = 0; i < 15; i++) p.raise(p.off(spires, i * 137.5, 28 * Math.sqrt((i + .3) / 15)), p.r(3.2, 6), p.r(9, 24), {f: i % 2 ? 'hexagon' : 'square', p: 'cone'}); p.raise(glass, 34, -4, {p: 'flat'});
  p.dab('link:mountain:mesa', roost, {r: 26, h: 20, k: ++p.k}); p.flat(roost, 17, 20); p.ramp(p.way([p.off(roost, 200, 46), p.off(roost, 150, 34), p.off(roost, 95, 25), p.off(roost, 60, 13)], 4), 4, 1, 20);
  p.range([at(120, 160), at(128, 172), at(136, 180)], 11, 9); p.range([at(318, 210), at(326, 228), at(330, 250)], 14, 13); p.massif(at(300, 290), 34, 16); p.massif(hive, 32, 15);
  p.raise(wound, 38, 9, {f: 'ring'}); p.raise(wound, 24, -13, {f: 'round'}); p.lava(p.off(wound, 40, 12), 6, 2);
  for (const [b, d, r] of [[0, 0, 9], [60, 18, 6], [130, 22, 7], [200, 17, 6], [265, 23, 7], [330, 20, 6]]) p.lava([p.off(fields, b, d), p.off(fields, b + 25, d + 5)], r, 1.8);                                                   // the fire fields: lakes of it with dry ways between
  p.pool([oasis, p.off(oasis, 60, 6)], 7, 2.2, {cl: 0x1f8fa8}); p.region('desert', bones, 32); p.region('desert', dunes, 38); p.region('city', ash, 38);
  /* ---------------- under the land */
  // the way in: gate, forge hall, the winding stair of fire, the Core
  const gate = at(0, 42), forge = p.off(throat, 180, 28), core = p.off(throat, 0, 8); p.tunnel([gate, p.off(throat, 180, 42), forge], 4.6, -12, {hole: true, slope: 32, c: 8}); p.cavern(forge, 13, -12, 11); p.place('forge', forge, 13);
  const pit1 = p.off(forge, 270, 14); p.cavern(pit1, 7, -17, 14, {g: 0});
  p.tunnel([forge, p.off(throat, 140, 36), p.off(throat, 100, 34), p.off(throat, 60, 33), p.off(throat, 25, 32), core], 5.4, -46, {h0: -12, slope: 25, c: 9}); p.cavern(core, 27, -46, 23); p.place('core', core, 22);
  const lk = [p.off(core, 300, 27), p.off(core, 70, 28)]; lk.forEach(u => p.cavern(u, 13, -51, 17, {g: 0})); p.place('winding', p.off(throat, 80, 34), 20);
  p.raise(p.off(gate, 90, 13), 5, 17, {f: 'hexagon', p: 'cone'}); p.raise(p.off(gate, 270, 13), 5, 14, {f: 'hexagon', p: 'cone'});   // two black horns: the gate
  p.pour(pit1, 420, true); lk.forEach(u => p.pour(u, 900, true));
  // the Hall of Swords: rooms and corridors under a ruined temple. Two ways in
  const r1 = halls, r2 = p.off(halls, 90, 22), r3 = p.off(halls, 0, 22), r4 = p.off(halls, 45, 32); const hm = p.off(halls, 200, 24); p.tunnel([hm, p.off(halls, 200, 8), r1], 3.6, -10, {slope: 30, c: 6}); for (const [u, r] of [[r1, 9], [r2, 7], [r3, 7], [r4, 11]]) p.cavern(u, r, -10, 6.5);
  p.tunnel([r1, r2], 3, -10, {h0: -10}); p.tunnel([r1, r3], 3, -10, {h0: -10}); p.tunnel([r2, r4], 3, -10, {h0: -10}); p.tunnel([r3, r4], 3, -10, {h0: -10}); p.tunnel([r4, p.off(r4, 60, 16), p.off(r4, 70, 34)], 3.4, -10, {h0: -10, up: true}); p.place('sword_vault', r4, 11);
  const hv = p.off(hive, 180, 31); p.tunnel([hv, p.off(hive, 180, 12), hive], 3.6, -9, {slope: 28, c: 6}); p.cavern(hive, 13, -9, 11); p.tunnel([hive, p.off(hive, 80, 18), p.off(hive, 100, 34)], 3.2, -9, {h0: -9, up: true});
  /* ---------------- ways and ground */
  p.path('red_sand', p.way([O, at(4, 24), at(0, 34), gate], 1, 2), 2.2); p.path('sand', p.way([O, at(30, 20), oasis], 1, 2), 1.6); p.path('stony_dirt', p.way([oasis, at(56, 56), at(62, 62), at(66, 76), at(76, 90), at(70, 106), at(80, 122), at(74, 140), at(84, 154), p.off(spires, 200, 20)], 1.2, 0), 2);
  p.path('red_sand', p.way([O, at(318, 24), p.off(bones, 180, 20)], 1, 3), 1.6); p.path('cracked_mud', p.way([O, at(250, 26), at(262, 52), p.off(port, 180, 18)], 1, 3), 1.9); p.path('tar', p.way([at(180, 10), at(168, 30), at(160, 48), p.off(ash, 180, 36)], 1.4, 3), 2.4);
  p.path('gravel', p.way([p.off(port, 180, 22), at(240, 70), at(226, 88), hm], 1, 3), 1.6); p.path('gravel', p.way([p.off(ash, 0, 38), at(150, 170), p.off(roost, 200, 46)], 1.2, 4), 1.7); p.path('cracked_mud', p.way([at(0, 34), at(24, 44), at(38, 70), p.off(throat, 70, 62)], 1.2, 2), 2); p.path('cracked_mud', p.way([p.off(throat, 70, 62), p.off(throat, 40, 66), p.off(fields, 180, 26)], 1.2, 2), 2);
  for (const [b, d] of [[0, 0], [60, 24], [120, 24], [180, 24], [240, 24], [300, 24]]) p.patch('cracked_mud', p.off(fields, b, d), 11); for (const [b, d] of [[180, 58], [140, 56], [100, 60], [240, 56], [280, 58]]) p.patch('cracked_mud', p.off(throat, b, d), 10, 200); p.patch('cracked_mud', wound, 14); p.patch('cracked_mud', port, 13);
  // trails of the far side
  p.path('gravel', p.way([p.off(roost, 200, 46), p.off(glass, 90, 32), glass], 1.2, 4), 1.5); p.path('gravel', p.way([glass, p.off(dunes, 90, 36)], 1.2, 4), 1.5); p.path('sand', p.way([p.off(dunes, 270, 30), at(272, 220), hv], 1.2, 4), 1.5);
  p.path('gravel', p.way([p.off(port, 0, 26), hv], 1.2, 4), 1.5); p.path('cracked_mud', p.way([hv, at(316, 180), p.off(fields, 270, 30)], 1.2, 4), 1.5); p.path('cracked_mud', p.way([p.off(fields, 0, 34), p.off(wound, 180, 30)], 1.2, 5), 1.6); p.path('gravel', p.way([p.off(spires, 90, 26), p.off(roost, 270, 40)], 1.2, 4), 1.5);
  // ash, soot and cracked ground over the dead city's streets
  for (let i = 0; i < 16; i++) p.patch(['tar', 'gravel', 'cracked_mud', 'gravel'][i % 4], p.off(ash, i * 137.5, 36 * Math.sqrt((i + .4) / 16)), p.r(5, 9));
  for (const [b, d] of [[60, 40], [160, 41], [250, 41], [330, 40]]) p.patch('cracked_mud', p.off(ash, b, d), 9); p.patch('red_sand', at(70, 106), 9); p.patch('sand', oasis, 11);
  /* ---------------- what stands there */
  const B = (a, u, to, s, r) => p.put(a, u, s || 100, to ? p.face(u, to) : null, r || 5);
  // the Last Camp: the end of the road for most
  B('model:slum:Tarpaulin', at(190, 12), O, 100, 2.4); B('model:slum:Tarpaulin', at(230, 13), O, 100, 2.4); p.put('model:props:Cauldron', at(210, 9), 120, null, 1); p.put('model:village:Prop_Wagon', at(165, 15), 100, null, 2); p.put('model:props:Stall_Cart_Empty', at(245, 17), 100, null, 2); [['Man_04', 200, 8], ['Woman_03', 222, 10], ['Man_11', 176, 11]].forEach(([n, b, d]) => p.put('model:people:' + n, at(b, d), 100, null, .5));
  p.strew(cactus, O, 50, 22, {in: 18, gap: 2.4}); p.strew(scrub, O, 50, 28, {in: 10, gap: 1.4}); p.strew(stone, O, 54, 9, {in: 24, gap: 2.2, s: [50, 100]});
  p.strew(['tree:dunes:twisted'], oasis, 19, 15, {in: 9, gap: 2.2, s: [90, 150]}); p.cover(['cover:dunes:Cover_savannagrass', 'cover:dunes:Cover_bunchgrass', 'cover:dunes:Cover_marigold'], oasis, 17, 300); p.put('build:part:Baobab_Grand_2@dunes', p.off(oasis, 100, 22), 100, null, 5);
  // the Bonefields and the worm's sea: columns of a drowned temple, half buried
  p.strew(['column@dunes', 'column'], bones, 30, 8, {gap: 2, in: 5, on: true}); [[30, 12], [110, 17], [200, 14], [290, 19]].forEach(([b, d], i) => B(i % 2 ? 'build:ruin' : 'build:colonnade', p.off(bones, b, d), bones, 100, 5)); B('build:ruin', p.off(bones, 40, 36), bones, 100, 6); p.strew(['column'], dunes, 36, 8, {gap: 3, on: true}); p.shard(p.off(bones, 180, 36), 4, 4, 80);
  // Redcut: an orc war camp on the canyon floor
  const war = p.place('war_camp', at(70, 106), 11); [[75, 8], [265, 8]].forEach(([b, d], i) => B(['model:slum:Hut_wooden', 'model:slum:Hut_corner', 'model:slum:Hut_wooden_front'][i], p.off(war, b, d), war, 100, 3)); p.put('model:props:Cauldron', p.off(war, 270, 3), 190, null, 1.2); p.put('model:props:WeaponStand', p.off(war, 100, 5), 130, null, 1); p.put('model:props:Cage_Small', p.off(war, 220, 5), 190, null, 1.2); p.fence('palisade', p.ring(at(66, 78), 6, 40, 140, 2)); p.strew(stone, red, 46, 22, {gap: 2, steep: 2.4, s: [60, 130]}); p.strew(dead, red, 44, 9, {gap: 2.2});
  // Rustport: a town of scrap round a machine that still runs
  [[0, 14, 'Big_house'], [50, 15, 'Hut_front'], [95, 13, 'Big_house_open'], [150, 15, 'Hut_corner'], [215, 14, 'Big_house_open_back'], [270, 15, 'Hut_wooden'], [320, 14, 'Market_shelter']].forEach(([b, d, n]) => B('model:slum:' + n, p.off(port, b, d), port, 100, 3.8));
  p.strew(['model:slum:Tyres', 'model:slum:Barrel', 'model:slum:Crate_stack', 'model:slum:Air_conditioner', 'model:scifi:Prop_Barrel_Large', 'model:scifi:Prop_Crate3', 'model:metro:Dumpster'], port, 22, 24, {gap: 1.4, on: true}); p.fence('kit_tin', p.ring(port, 25, 200, 330, 2.4)); p.fence('kit_tin', p.ring(port, 25, 10, 150, 2.4)); p.put('model:scifi:Prop_Computer', port, 160, null, 1.2); p.put('model:scifi:Column_Large_Straight', p.off(port, 120, 4), 130, null, 1.2); p.put('model:scifi:Column_Large_Straight', p.off(port, 300, 4), 130, null, 1.2); p.put('model:metro:Antenna', p.off(port, 20, 6), 200, null, 1);
  // the Ashen City
  p.strew(dead, ash, 54, 22, {in: 40, gap: 2.4}); p.strew(dead, ash, 34, 16, {on: true, gap: 3}); p.fence('kit_barricade', p.ring(ash, 42, 165, 178, 2.2)); p.fence('kit_barricade', p.ring(ash, 42, 184, 198, 2.2)); p.shard(p.off(ash, 90, 44), 7, 6, 130); p.shard(p.off(ash, 270, 44), 5, 5, 110); B('build:ruin', p.off(ash, 20, 48), ash, 100, 6); B('build:ruin', p.off(ash, 330, 48), ash, 100, 6);
  // the Hall of Swords: the temple over it
  B('build:temple', p.off(halls, 160, 19), hm, 110, 8); B('build:colonnade', p.off(halls, 235, 19), hm, 100, 6); p.strew(['column', 'column@dunes', 'pillar@village'], halls, 28, 12, {gap: 2, in: 12}); B('build:arcade', p.off(halls, 300, 20), halls, 90, 6);
  // the Throat: its gate, its slopes
   p.shard(p.off(gate, 180, 9), 6, 6, 130); p.strew(stone, throat, 66, 34, {in: 22, gap: 2.2, steep: 2.4, s: [60, 140]}); p.strew(dead, throat, 72, 18, {in: 44, gap: 2.4});
  // the far side
  p.strew(['pillar', 'pillar@village'], spires, 32, 14, {gap: 2.2, steep: 2.4, s: [90, 170]}); p.strew('crystal', glass, 32, 34, {gap: 1.8, s: [70, 190]}); p.strew(stone, glass, 38, 10, {in: 26, gap: 2.4}); p.shard(roost, 5, 9, 110); p.strew(stone, hive, 34, 14, {gap: 2.2, steep: 2.4}); p.strew(dead, fields, 40, 18, {gap: 2.2}); p.strew(stone, fields, 40, 12, {gap: 2.2, s: [60, 110]}); p.shard(wound, 13, 11, 230); p.strew(['pillar@village', 'pillar'], wound, 42, 12, {in: 28, gap: 2.6, s: [100, 180]});
  p.copses([cactus, ['tree:dunes:round'], ['tree:nature:dead'], stone, scrub], 44, 125, 365, {s: [80, 160], with: scrub});
  /* ---------------- who lives there */
  const cave = o => Object.assign({area: 'cave'}, o), night = [19, 6];
  p.live('fennec', 'last_camp', 1, {r: 30, add: 14}).live('camel', 'last_water', 1, {r: 22, add: 14}).live('horse', [at(120, 40), 14], 1, {add: 14}).live('lizardblue', [at(330, 46), 16], 1, {add: 19}).live('leathdrake', 'bonefields', 1, {r: 40, add: 12}).live('sandworm', 'bonefields', 1, {area: 'desert', add: 7});
  p.live('orcwarrior', 'war_camp', 1, {r: 16, add: 14}).live('orcaxe', 'war_camp', 1, {r: 16, add: 14}).live('orc', 'war_camp', 1, {r: 14, add: 17}).live('cyclops', [at(82, 146), 14], 1, {add: 9}).live('leathdrake', [p.off(red, 80, 24), 18], 1, {add: 16});
  p.live('drone', 'rustport', 2, {add: 23}).live('walkerbot', 'rustport', 1, {r: 30, add: 24}).live('catfishmech', 'rustport', 1, {r: 16, add: 11}).live('cultist', 'hall_of_swords', 1, cave({r: 18, add: 24})).live('chestmimic', 'hall_of_swords', 1, cave({r: 30, add: 25})).live('bladesword', 'sword_vault', 1, cave({r: 24, add: 26})).live('minotaur', 'sword_vault', 1, cave({r: 9, add: 12}));
  p.live('zombie', 'ashen_city', 3, {area: 'town', add: 27}).live('cultist', 'ashen_city', 1, {area: 'town', hours: night, add: 28}).live('wrecker', [p.off(ash, 180, 48), 16], 1, {add: 18}).live('oni', 'ashen_city', 1, {area: 'town', add: 18}).live('jester', 'ashen_city', 1, {area: 'town', hours: [22, 5], add: 19}).live('flyingbeast', 'ashen_city', 1, {r: 44, hours: night, add: 28});
  p.live('demon', 'foot', 1, {r: 18, add: 28}).live('elementalcrab', 'forge', 1, cave({r: 14, add: 22})).live('demon', 'winding', 2, cave({r: 34, add: 32})).live('spinebeast', 'forge', 1, cave({r: 10, add: 16})).live('eurodragon', 'core', 1, cave({r: 14, add: 16})).live('fireelemental', [p.off(throat, 180, 60), 16], 1, {add: 20});
  p.live('fireelemental', 'fire_fields', 2, {add: 24}).live('demon', 'fire_fields', 1, {add: 32}).live('helldrake', 'fire_fields', 1, {add: 16}).live('spinebeast', 'obsidian_spires', 1, {add: 15}).live('wyvern', 'obsidian_spires', 1, {add: 23}).live('antqueen', 'hive', 1, cave({r: 14, add: 18})).live('spider', 'hive', 2, cave({r: 34, add: 28})).live('blightqueen', 'hive', 1, cave({r: 8, add: 8}));
  p.live('arachnobeast', 'glass_flats', 2, {hours: night, add: 28}).live('camel', 'glass_flats', 1, {add: 20}).live('megawyvern', 'roost', 1, {r: 14, add: -14, hours: [20, 4]}).live('sandworm', 'worm_sea', 1, {area: 'desert', add: 15}).live('swiftdragon', 'the_wound', 1, {r: 20, add: 22}).live('demon', 'the_wound', 1, {add: 34});
  return p.done();
}

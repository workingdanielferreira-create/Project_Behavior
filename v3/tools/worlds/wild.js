'use strict';
/* THE WILD: the way UP. Meadow, village, deep wood, old ruins, then the frozen mountain you see from the first step.
   Stages: 1 First Meadow (level 1-5) > 2 Brookvale and the Goblin Dell (4-9) > 3 Deepwood, Kingsfall, the Mushroom Deep (8-14)
   > 4 the Frozen Crown (14-20), the Unfallen King on its top (24-28). Behind the mountain: Winterwood, the Barrows, Hollowmoor, World's End. */
function planWild(base) {
  const c = base({planet: {radius_m: 120, looks: ['meadow'], patches: 60}, kits: {planet1: 'garden', buildings: 0, props: 0}, gravity: {gravity_pct: 55, jump_pct: 140},
    water: {sea: false, clarity_pct: 45}, cover: {grass: 20, stones: 1.5}, scenery: {trees: .55, tree_kinds: ['round', 'pine'], groves: 14, grove_radius_m: 5, grove_density: 7},
    atmosphere: {clouds: 26, fog_pct: 135, motes: 300}, sky: {moons: 1, moon_size_pct: 160, stars: 350}});
  const p = new WK.Plan('The_Wild', 'The Wild', 4101, c), at = (b, d) => p.at(b, d > 150 ? 150 + (d - 150) * .78 : d), O = at(0, 0);
  const crown = p.place('crown', at(0, 100), 15), vill = p.place('brookvale', at(74, 78), 32), farm = p.place('goldacre', at(122, 84), 25), lake = p.place('mirror_lake', at(94, 134), 17),
    wood = p.place('deepwood', at(288, 94), 36), glade = p.place('elder_glade', at(292, 116), 12), ruins = p.place('kingsfall', at(246, 84), 22), dell = p.place('goblin_dell', at(182, 74), 16),
    shroom = p.place('mushroom_deep', at(212, 122), 14), plains = p.place('elk_plains', at(140, 142), 34), moor = p.place('hollowmoor', at(124, 176), 27), bees = p.place('honeyglade', at(178, 176), 24),
    winter = p.place('winterwood', at(4, 226), 34), frost = p.place('frost_lake', at(336, 206), 16), barrow = p.place('barrows', at(204, 262), 24), wolfs = p.place('wolf_hills', at(262, 190), 30), roost = p.place('griffin_downs', at(84, 246), 28), end = p.place('worlds_end', at(150, 400), 22);
  p.place('meadow', at(20, 26), 24); p.place('pass', at(4, 42), 12);
  const T = {leaf: ['tree:garden:round', 'tree:nature:round'], pine: ['tree:nature:pine'], odd: ['tree:garden:twisted', 'tree:nature:twisted', 'tree:garden:dead'], dead: ['tree:nature:dead']};
  /* ---------------- the land */
  p.raise(O, 24, 2.6, {f: 'round'});                                                   // the knoll you wake on: it looks over the meadow
  for (const [b, d, r, h] of [[24, 34, 12, 1.6], [335, 40, 13, 2.2], [200, 38, 14, 2], [120, 40, 13, 1.8], [270, 46, 12, 2.4]]) p.hill(at(b, d), r, h);
  p.hill(crown, 72, 15); p.hill(crown, 50, 17); p.hill(crown, 28, 20); p.massif(p.off(crown, 118, 34), 34, 13); p.massif(p.off(crown, 235, 36), 36, 15);            // the mountain and its two shoulders
  p.range([at(305, 56), at(316, 50), at(328, 44)], 7, 6); p.range([at(30, 44), at(42, 50), at(52, 58)], 7, 6);        // foothills: the pass lies between them
  p.range([at(280, 150), at(268, 158), at(256, 160)], 14, 13); p.ridge([at(228, 170), at(240, 178), at(252, 184)], 10, 7);
  for (const [b, d] of [[78, 226], [86, 240], [94, 252], [82, 262], [98, 236]]) p.hill(at(b, d), 17, p.r(5, 8));        // the downs
  p.massif(shroom, 34, 17); p.raise(p.off(dell, 0, 0), 20, -4.5, {p: 'flat'});
  p.raise(glade, 16, 1.4, {f: 'round'}); p.raise(wood, 14, -1.6);
  for (let i = 0; i < 7; i++) p.dab('land:dome', p.off(barrow, i * 51 + 10, i ? 15 : 0), {r: i ? 6 : 9, h: i ? 2.6 : 4.2, k: ++p.k});          // grave mounds
  p.raise(end, 30, 5, {f: 'ring', p: 'soft'});
  // the road to the top: one long turn round the mountain, always climbing, with ledges to stop on
  const climb = [], w0 = p.w(), N = 84; for (let i = 0; i <= N; i++) { const q = i / N, b = 188 + 430 * q, h = 3 + 42 * Math.pow(q, .94); let lo = 5, hi = 71; for (let j = 0; j < 24; j++) { const m = (lo + hi) / 2; if (w0.hU(p.off(crown, b, m)) > h) lo = m; else hi = m; } climb.push([p.off(crown, b, Math.max(9, hi)), h]); }
  p.stroke('land:plateau', climb.map(q => q[0]), i => ({r: 4.4, h: +climb[i][1].toFixed(2)}));
  const ledge = (q, r, id, out) => { const [u, h] = climb[Math.round(q * N)], v = u.clone().lerp(crown, -(out || .06)).normalize(); p.flat(v, r, +h.toFixed(2)); p.place(id, v, r); return v; };
  const camp = ledge(.2, 10, 'high_camp'), tarn = ledge(.44, 13, 'tarn', .1), gate = ledge(.72, 9, 'kings_gate');
  p.flat(crown, 20, 45.5);                                                              // the crown itself: a flat arena
  const horns = [];
  // the horns that give the Crown its name. Those on the near side stand below the arena's rim: over this small a globe only they rise above it from where you wake
  // each one takes the spot on its bearing that is furthest from the road, and never reaches the road
  for (const [b, top, most] of [[104, 60, 11], [140, 72, 12], [172, 57, 11], [206, 80, 13], [240, 62, 11], [325, 62, 10], [15, 68, 10], [60, 60, 10]]) { let v = null, best = 0; for (let d = 27; d <= 50; d++) { const q = p.off(crown, b, d), near = Math.min(...climb.map(c => p.m(c[0], q))); if (near > best + .3) { best = near; v = q; } }
    const r = Math.min(most, best - 1.5); if (r < 6) { p.log.push('no room for horn ' + b); continue; } p.raise(v, r, +(top - p.h(v)).toFixed(1), {f: 'round', p: 'cone'}); horns.push([v, r]); }
  // the road once more over the finished mountain: what the ledges, horns and the Crown left too steep becomes a ramp you can walk
  { const S = climb.map(q => p.h(q[0])), d = climb.map((q, i) => i ? p.m(q[0], climb[i - 1][0]) : 0), G = .5; for (let n = 0; n < 400; n++) for (let i = 1; i < S.length; i++) { const over = Math.abs(S[i] - S[i - 1]) - G * d[i]; if (over > 0) { const s = Math.sign(S[i] - S[i - 1]) * over / 2; S[i] -= s; S[i - 1] += s; } }
    climb.forEach((q, i) => { q[1] = S[i]; }); p.stroke('land:plateau', climb.map(q => q[0]), i => ({r: 3.6, h: +S[i].toFixed(2)})); }
  // water: the lake, the frozen lake, the tarn, ponds
  p.pool([lake, p.off(lake, 40, 9), p.off(lake, 200, 8)], 15, 4); p.pool([frost, p.off(frost, 80, 9)], 14, 1.1, {cl: 0xeaf6ff, w: 100}); p.pool(p.off(tarn, 200, 1), 7, 1.8, {w: 90}); p.pool(p.off(end, 0, 0), 15, 3.5); p.flat(at(336, 27), 8, 1.2); p.pool(at(336, 27), 5.5, 1.8); p.pool(p.off(bees, 90, 14), 6, 1.6);
  p.region('village', vill, 32); p.region('farm', farm, 25); p.region('farm', moor, 26);
  // the far side: a grey ridge, a long lake and a rift between them
  p.range([at(112, 262), at(122, 280), at(132, 300), at(138, 324), at(136, 346)], 17, 15); p.gorge([at(240, 238), at(248, 262), at(262, 286), at(270, 316), at(264, 340)], 7, -11); p.pool([at(52, 292), at(48, 312), at(38, 330), at(30, 350)], 17, 4.5); p.massif(at(318, 300), 40, 20);
  p.swells(26, 130, 365, [2, 6]);
  /* ---------------- under the land */
  const crypt = p.off(ruins, 90, 14); p.tunnel([p.off(ruins, 250, 14), p.off(ruins, 260, 2), crypt], 3.4, -11, {slope: 26}); p.cavern(crypt, 11, -11, 9); p.place('crypt', crypt, 11);
  const mh = p.off(shroom, 180, 31); p.tunnel([mh, p.off(shroom, 180, 14), shroom], 3.6, -6, {slope: 20, c: 6}); p.cavern(shroom, 14, -6, 13); p.tunnel([shroom, p.off(shroom, 70, 16), p.off(shroom, 80, 34)], 3.4, -6, {h0: -6, up: true}); p.place('mushroom_deep', shroom, 14);
  const ice = p.off(crown, 300, 30), hI = climb[Math.round(.6 * N)]; { const b = hI[0], h = hI[1], a = b.clone().lerp(crown, .64).normalize(); p.tunnel([p.off(b, 0, 0).lerp(crown, .2).normalize(), a], 3.2, h, {h0: h, hole: true, c: 6}); p.cavern(a, 8, h, 7); p.place('ice_hall', a, 8); }
  /* ---------------- ways */
  const road = p.way([O, at(40, 22), at(62, 42), p.off(vill, 180, 32)], 1, 2); p.path('stony_dirt', road, 1.7);
  p.path('stony_dirt', p.way([p.off(vill, 110, 30), p.off(farm, 285, 24)], 1, 1.5), 1.6); p.path('beaten', p.way([p.off(farm, 20, 24), at(124, 132), p.off(moor, 190, 26)], 1, 3), 1.5);
  p.path('overgrown_cobble', p.way([O, at(318, 28), at(298, 58), wood, glade], 1, 3), 1.5); p.path('mossy_cobble', p.way([O, at(262, 30), at(250, 58), p.off(ruins, 180, 12)], 1, 2.5), 1.8);
  p.path('beaten', p.way([O, at(172, 30), at(180, 55), p.off(dell, 180, 10)], 1, 2.5), 1.5); p.path('beaten', p.way([p.off(dell, 20, 12), at(204, 94), mh], 1, 2.5), 1.4);
  p.path('rocky', p.way([at(14, 18), at(6, 30), climb[0][0]], 1, 2), 1.9); p.path('rocky', climb.slice(0, 40).map(q => q[0]), 2); p.path('snow', climb.slice(40).map(q => q[0]), 2.8);
  p.path('grass', p.way([p.off(dell, 330, 12), at(170, 120), at(176, 160), p.off(bees, 180, 11)], 1, 4), 1.4);
  for (let i = 0; i < 12; i++) p.patch('snow', p.off(winter, i * 137.5, 32 * Math.sqrt((i + .3) / 12)), 10);
  p.dab('erase', crown, {r: 46}); p.dab('erase', winter, {r: 30});
  p.patch('slabs', crown, 8);
  horns.forEach(([v, r]) => p.patch('snow', v, r * .5));                              // white tips
  p.patch('leaves', wood, 9); p.patch('leaves', p.off(wood, 60, 18), 8); p.patch('leaves', p.off(wood, 200, 18), 8); p.patch('mossy_cobble', glade, 7); p.patch('mud', dell, 9); p.patch('slabs', ruins, 8);
  /* ---------------- what stands there */
  const B = (a, u, to, s, r) => p.put(a, u, s || 100, to ? p.face(u, to) : null, r || 5);
  // First Meadow
  p.put('build:part:Sakura_Grand_4@garden', p.off(at(300, 17), 0, 0), 100, null, 4); p.put('model:props:Bench', at(330, 9), 100, null, 1); p.put('model:slum:Sign_post', at(30, 13), 100, null, 1);
  p.strew(['model:nature:Bush_Common_Flowers', 'model:garden:Shrub_azalea'], O, 44, 26, {in: 12, gap: 1.4}); p.strew(T.leaf, O, 52, 18, {in: 24, gap: 3}); p.cover(['cover:garden:Cover_daisy', 'cover:garden:Cover_poppy', 'cover:garden:Cover_bluebell', 'cover:garden:Cover_meadowgrass'], O, 42, 620);
  // Brookvale: people on the lanes, a palisade on the mountain side, stalls
  p.fence('palisade', p.ring(vill, 35, 230, 330, 2.4)); [[20, 6, 1], [200, 7, 4], [110, 9, 7], [300, 10, 10]].forEach(([b, d, n], i) => p.put('model:people:' + (i % 2 ? 'Woman_' : 'Man_') + String(n).padStart(2, '0'), p.off(vill, b, d), 100, null, .5));
  p.put('model:props:Stall_Cart_Empty', p.off(vill, 160, 34), 100, null, 2); p.put('model:village:Prop_Wagon', p.off(vill, 185, 35), 100, null, 2); p.put('build:grand_tree', p.off(vill, 60, 39), 90, null, 4);
  // Mirror Lake
  p.strew(['tree:garden:twisted', 'build:part:Ginkgo_Grand_3@garden'], lake, 34, 5, {in: 24, gap: 5}); p.strew(T.leaf, lake, 40, 14, {in: 22, gap: 3}); p.path('boardwalk', p.way([p.off(lake, 190, 26), p.off(lake, 195, 17)], 1), 1.4);
  // Deepwood: thicker toward the middle, old giants round the glade, stones that were there before the trees
  p.put('model:giants:Old_tree', p.off(glade, 0, 17), 100, null, 6); p.put('model:giants:Banyan_tree', p.off(wood, 250, 22), 100, null, 6); for (let i = 0; i < 7; i++) p.put('column@garden', p.off(glade, i * 51 + 20, 11), 90, null, 1.2);
  p.strew(T.leaf.concat(T.odd), wood, 40, 85, {gap: 2.3, s: [95, 165]}); p.strew(T.pine, p.off(wood, 60, 24), 26, 26, {gap: 2.4, s: [110, 170]}); p.strew(['model:nature:Rock_Medium_1', 'model:nature:Rock_Medium_2', 'model:nature:Rock_Medium_3'], wood, 40, 14, {gap: 1.6, s: [35, 70]}); p.cover(['cover:nature:Fern', 'cover:garden:Cover_sasa', 'cover:nature:Mushroom_Common'], wood, 38, 460); p.shard(p.off(glade, 200, 9), 4, 4, 70);
  // Kingsfall: a broken avenue to a temple over the king's crypt
  B('build:temple', p.off(ruins, 0, 17), ruins, 100, 8); B('build:colonnade', p.off(ruins, 330, 9), null, 90, 5); B('build:ruin', p.off(ruins, 40, 21), ruins, 100, 6); B('build:ruin', p.off(ruins, 300, 20), ruins, 95, 6); B('build:arcade', p.off(ruins, 145, 19), ruins, 90, 6);
  p.fence('kit_ruin', p.ring(ruins, 24, 190, 235, 2.2)); p.strew(['column', 'boulder'], ruins, 25, 8, {gap: 1.8, in: 6}); p.strew(T.dead, ruins, 32, 8, {in: 20, gap: 2.5}); p.shard(p.off(ruins, 200, 8), 4, 4, 70);
  // Goblin Dell: a stolen village in a hole
  [[62, 9], [108, 10], [150, 9.5], [285, 10]].forEach(([b, d], i) => B(['model:slum:Hut_wooden', 'model:slum:Hut_corner', 'model:slum:Hut_front', 'model:slum:Hut_wooden_front'][i], p.off(dell, b, d), dell, 100, 3.2)); p.put('model:props:Cauldron', dell, 170, null, 1.2); p.put('model:props:Cage_Small', p.off(dell, 220, 5), 180, null, 1); p.put('model:props:WeaponStand', p.off(dell, 250, 6), 100, null, 1);
  p.fence('palisade', p.ring(dell, 21, 20, 160, 2.4)); p.fence('palisade', p.ring(dell, 21, 200, 340, 2.4)); p.strew(['model:props:Barrel', 'model:props:Crate_Wooden', 'model:props:Bag'], dell, 13, 10, {gap: 1}); p.strew(T.pine, dell, 36, 20, {in: 24, gap: 2.4});
  // Elk Plains, Honeyglade: open ground and flowers
  p.strew(T.leaf, plains, 42, 9, {gap: 4, s: [130, 180]}); p.cover(['cover:garden:Cover_meadowgrass', 'cover:garden:Cover_seedgrass', 'cover:garden:Cover_plume'], plains, 38, 420);
  p.put('model:giants:Banyan_tree', bees, 120, null, 7); p.cover(['cover:garden:Cover_lavender', 'cover:garden:Cover_fireweed', 'cover:garden:Cover_poppy'], bees, 26, 420); p.strew(['model:nature:Bush_Common_Flowers', 'model:garden:Shrub_azalea'], bees, 27, 16, {gap: 1.6});
  // Hollowmoor: the village nobody came back to
  for (let i = 0; i < 7; i++) p.patch('mud', p.off(moor, i * 51, i ? 17 : 0), 9); B('build:ruin', p.off(moor, 30, 33), moor, 100, 6); B('build:house', p.off(moor, 75, 34), moor, 95, 6); B('build:ruin', p.off(moor, 330, 33), moor, 90, 6); B('build:tower_house', p.off(moor, 120, 34), moor, 100, 6); p.strew(T.dead, moor, 46, 26, {in: 14, gap: 2.4, on: true}); p.shard(p.off(moor, 215, 32), 5, 5, 80);
  // the road up: pines thin out, then only ice and stone
  p.strew(T.pine, crown, 88, 80, {in: 44, gap: 2.4, hi: 17, s: [100, 160], steep: 2.2}); p.strew(['boulder', 'stack@village', 'model:nature:Rock_Medium_3'], crown, 80, 30, {in: 18, gap: 2, steep: 2.2}); p.strew(['pillar@garden', 'pillar'], crown, 44, 8, {in: 21, gap: 2.4, lo: 14, steep: 2.4});
  p.put('model:slum:Tarpaulin', p.off(camp, 40, 5), 100, null, 2); p.put('model:props:Cauldron', camp, 120, null, 1); p.put('model:props:Crate_Wooden', p.off(camp, 120, 4), 100, null, 1); p.fence('palisade', p.ring(camp, 8, 300, 400, 2)); p.put('model:people:Man_07', p.off(camp, 200, 2), 100, null, .5);
  p.strew(['crystal'], tarn, 13, 7, {in: 8, gap: 1.2, s: [80, 150], on: true}); p.fence('kit_ruin', p.ring(gate, 7, 60, 130, 2)); B('build:colonnade', p.off(gate, 20, 6), gate, 85, 4);
  p.fence('castle', p.ring(crown, 13, 300, 385, 3)); p.fence('castle', p.ring(crown, 13, 65, 115, 3)); B('build:ruin', p.off(crown, 45, 12), crown, 100, 4);   // what is left of the king's keep: two arms of its wall round his arena, a gap where it fell
   p.shard(p.off(crown, 0, 9), 9, 7, 190);
  // behind the mountain: Winterwood and the frozen lake, the wolf hills, the downs, the barrows, the end of the world
  p.strew(T.pine, winter, 36, 48, {gap: 2.5, s: [110, 180]}); p.strew(T.dead, winter, 36, 9, {gap: 2.4}); p.strew('crystal', frost, 26, 8, {in: 16, gap: 1.4, s: [70, 140]}); p.patch('snow', p.off(frost, 0, 17), 8); for (let i = 0; i < 8; i++) p.patch('snow', p.off(frost, i * 45, 20), 9); p.patch('snow', frost, 14); p.patch('snow', p.off(frost, 80, 9), 12);
  p.strew(T.pine.concat(T.odd), wolfs, 32, 34, {gap: 2.6, s: [100, 160]}); p.strew(['boulder', 'stack@village'], roost, 30, 12, {gap: 2.4}); p.strew(T.leaf, roost, 34, 8, {gap: 4});
  p.strew(['column', 'model:nature:Rock_Medium_2'], barrow, 26, 14, {gap: 1.6}); p.strew(T.dead, barrow, 32, 12, {gap: 2.4}); p.shard(p.off(barrow, 90, 4), 5, 4, 80); B('build:ruin', p.off(barrow, 180, 22), barrow, 100, 6);
  for (let i = 0; i < 5; i++) B('build:colonnade', p.off(end, i * 72 + 20, 20), end, 90, 5); p.put('build:part:Sakura_Grand_5@garden', p.off(end, 90, 24), 130, null, 5); p.strew(T.leaf, end, 40, 16, {in: 28, gap: 3}); p.shard(p.off(end, 270, 24), 6, 5, 110);
  // the ring road of the far side: every place there has a trail to the next one
  p.path('beaten', p.way([p.off(moor, 60, 28), at(104, 214), p.off(roost, 180, 20)], 1, 4), 1.3); p.path('beaten', p.way([roost, at(50, 250), p.off(winter, 90, 28)], 1, 4), 1.3); p.path('gravel', p.way([winter, p.off(frost, 90, 24)], 1, 3), 1.3);
  p.path('gravel', p.way([p.off(frost, 270, 24), at(300, 206), wolfs], 1, 4), 1.3); p.path('gravel', p.way([wolfs, at(232, 226), p.off(barrow, 270, 24)], 1, 4), 1.3);
  p.path('gravel', p.way([p.off(bees, 0, 24), at(190, 222), p.off(barrow, 180, 24)], 1, 4), 1.3); p.path('gravel', p.way([p.off(barrow, 0, 24), at(180, 340), p.off(end, 180, 28)], 1.2, 5), 1.3);
  for (let i = 0; i < 22; i++) p.cover([['cover:garden:Cover_poppy', 'cover:garden:Cover_meadowgrass'], ['cover:garden:Cover_lavender', 'cover:garden:Cover_seedgrass'], ['cover:garden:Cover_fireweed', 'cover:garden:Cover_daisy'], ['cover:nature:Fern', 'cover:garden:Cover_bluebell']][i % 4], at(i * 137.5, 150 + 210 * Math.sqrt((i + .5) / 22)), 15, 90);   // flower fields all over the far side
  p.copses([T.leaf, T.pine, T.odd, ['tree:garden:round'], ['tree:nature:round'], ['tree:garden:twisted']], 78, 130, 365, {s: [130, 210], with: ['model:nature:Bush_Common', 'model:nature:Rock_Medium_2']});
  /* ---------------- who lives there. Day = grazers, night = what the village shuts its doors for */
  const day = [5, 20], night = [19, 6];
  p.live('rabbit', 'meadow', 2).live('butterfly', 'meadow', 1, {hours: day}).live('robin', 'meadow', 1, {hours: day}).live('slime', [at(180, 44), 16], 1, {add: -2}).live('cow', 'goldacre', 1, {area: 'farm'}).live('robin', 'brookvale', 1, {area: 'town', hours: day});
  p.live('deer', [at(330, 50), 20], 1).live('fox', [at(280, 52), 16], 1).live('elk', 'elk_plains', 2, {hours: day}).live('deer', 'elk_plains', 1).live('rabbit', 'elk_plains', 1).live('griffin', 'griffin_downs', 2, {add: 2});
  p.live('goblin', 'goblin_dell', 2, {add: 2}).live('apegoblin', [p.off(dell, 60, 30), 14], 1, {add: 2}).live('beebird', 'honeyglade', 2, {add: 4}).live('wasp', 'honeyglade', 1, {add: 5});
  p.live('wolfpup', [p.off(wood, 200, 20), 14], 1, {add: 3}).live('alphawolf', 'wolf_hills', 2).live('apegoblin', 'deepwood', 1, {add: 5}).live('spirit', 'deepwood', 1, {hours: night, add: 7}).live('werewolf', 'deepwood', 1, {hours: night, add: 2}).live('treemonster', 'elder_glade', 1, {add: -5, r: 16});
  p.live('skeleton', 'kingsfall', 1, {hours: night, add: 6}).live('skeleton_mage', 'crypt', 1, {area: 'cave', r: 22, add: 7}).live('oldking', 'crypt', 1, {area: 'cave', r: 9, add: -11}).live('bat', 'mushroom_deep', 1, {area: 'cave', r: 26, add: 6}).live('slime', 'mushroom_deep', 1, {area: 'cave', r: 26, add: 7}).live('mushroom', 'mushroom_deep', 1, {area: 'cave', r: 8, add: -13});
  p.live('scarecrow', 'hollowmoor', 2, {area: 'farm', hours: night, add: 8}).live('scarecrowmonster', [p.off(moor, 200, 36), 12], 1, {hours: night, add: 9}).live('hornedhost', [p.off(moor, 60, 36), 14], 1, {hours: [21, 5], add: 2}).live('nightbeast', 'barrows', 1, {hours: night, add: -2}).live('skeleton_rogue', 'barrows', 2, {add: 9}).live('skeleton_boss', 'barrows', 1, {hours: night});
  p.live('arcticfox', 'winterwood', 1, {add: 6}).live('arcticfox', [p.off(crown, 60, 40), 14], 1).live('wursr', 'winterwood', 2, {add: 3}).live('iceelemental', 'frost_lake', 1, {r: 26, add: 4}).live('troll', 'pass', 1, {r: 18, add: -9});
  p.live('wursr', 'high_camp', 1, {r: 14, add: 2}).live('cragle', 'tarn', 1, {r: 16, add: 4}).live('iceelemental', 'kings_gate', 1, {r: 12, add: 5}).live('ogre', 'ice_hall', 1, {area: 'cave', r: 12, add: -1}).live('wyvern', [p.off(crown, 90, 30), 22], 1, {add: 6}).live('unfallenking', 'crown', 1, {r: 12, add: -4});
  p.live('elk', 'worlds_end', 1, {r: 34, add: 10}).live('butterfly', 'worlds_end', 1, {r: 30}).live('treeman', [p.off(end, 90, 34), 16], 1, {add: 1});
  return p.done();
}

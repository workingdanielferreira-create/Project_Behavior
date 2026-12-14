'use strict';
/* Planet presets (2026-12-13): ready-made tiny-planet battle worlds for World Studio 3D ("Planet preset…" next to
   Open file…). A preset only sets the keys it lists; everything else (impact FX, cleaves, destructibles ...) keeps the
   user's current values. Each one is a whole planet system: Planet 1 = where the fight starts, 2 and 3 = the worlds
   you leap / get knocked to. Themes come from envkits.js (the baked ones are the light, textured, wind-swayed kits).
   Apply, look, tweak, then Save: the game reads characters/world3d.json as always. */
// regions (regions.js): every count listed, so nothing carries over from the last preset
const RGN = o => Object.assign({enabled: true, urban: 0, rural: 0, swamp: 0, desert: 0, caves: 0, start_in: 'none'}, o);
const PLANET_PRESETS = [
  {id: 'sakura_shrine', name: 'Sakura Shrine', note: 'Pink sakura and ginkgo groves, flower meadows swaying, calm lakes in the valleys.',
    cfg: {planet: {radius_m: 42, looks: ['meadow'], patches: 45, start_clear_m: 14},
      system: {planets: 3}, kits: {enabled: true, planet1: 'garden', planet2: 'jungle', planet3: 'village', buildings: 6, props: 4, tint_pct: 10, wind_pct: 120},
      terrain: {enabled: true, compose: true, compose_style: 'lakeland', hill_groups: 5, mountains: 5, mountain_height_m: 10, mountain_size_m: 16, valleys: 5, valley_depth_m: 6, hill_form: 'domes', hills: 12, hill_height_m: 4, hill_size_m: 11, layer_m: 2, cliff_pct: 60},
      regions: RGN({urban: 1, urban_style: 'village', urban_size_m: 30, rural: 1, rural_size_m: 32, wheat_pct: 55, start_in: 'urban'}),
      water: {enabled: true, lake_chance: 75, fill_pct: 85, sea: false, clarity_pct: 45},
      scenery: {enabled: true, trees: 3, forest: true, groves: 12, grove_density: 7}, cover: {enabled: true, grass: 70, stones: 4, crystals: 0},
      sky: {enabled: true, stars: 300, nebula: false, moons: 1, ring_chance: 10}, atmosphere: {enabled: true, fog: true, fog_pct: 120, clouds: 28, cloud_height_m: 18, motes: 350}}},
  {id: 'neon_metropolis', name: 'Neon Metropolis', note: 'A night city planet: glass towers, offices and street furniture, flat streets, a starry ringed sky.',
    cfg: {planet: {radius_m: 58, looks: ['dusk'], patches: 20, start_clear_m: 16},
      system: {planets: 3}, kits: {enabled: true, planet1: 'metropolis', planet2: 'city', planet3: 'scifi', buildings: 22, building_size_pct: 110, props: 6, tint_pct: 0, wind_pct: 80},
      terrain: {enabled: true, mountains: 0, valleys: 0, hills: 6, hill_height_m: .6, layer_m: 0, cliff_pct: 0, flat_start_m: 30},
      regions: RGN({urban: 1, urban_style: 'city', urban_size_m: 44, cars_pct: 65, start_in: 'urban'}),
      water: {enabled: true, lake_chance: 0, sea: false},
      scenery: {enabled: true, trees: .8, forest: false, crystals: 0, columns: 1.5}, cover: {enabled: true, grass: 12, stones: 3, crystals: 0},
      sky: {enabled: true, stars: 1500, nebula: true, moons: 2, ring_chance: 60, ring_width_pct: 120}, atmosphere: {enabled: true, fog: true, fog_pct: 140, clouds: 8, motes: 420}}},
  {id: 'jungle_archipelago', name: 'Jungle Archipelago', note: 'A sea planet: only the jungle-covered mountains stay dry; fights start on an island.',
    cfg: {planet: {radius_m: 60, looks: ['meadow'], patches: 55},
      system: {planets: 3}, kits: {enabled: true, planet1: 'jungle', planet2: 'garden', planet3: 'dunes', buildings: 8, props: 5, tint_pct: 15, wind_pct: 130},
      terrain: {enabled: true, compose: true, compose_style: 'rolling', hill_groups: 4, mountain_form: 'range', mountains: 4, mountain_height_m: 12, mountain_size_m: 18, valleys: 4, hills: 26, hill_height_m: 2, layer_m: 2.5, cliff_pct: 70},
      water: {enabled: true, sea: true, sea_level_m: 2.5, start_island: true, lake_chance: 30, clarity_pct: 55, splash_size_pct: 130},
      scenery: {enabled: true, trees: 3.5, forest: true, groves: 14, grove_density: 8}, cover: {enabled: true, grass: 75, stones: 3},
      sky: {enabled: true, stars: 400, moons: 2, ring_chance: 25}, atmosphere: {enabled: true, fog: true, fog_pct: 110, clouds: 42, cloud_height_m: 22, motes: 300}}},
  {id: 'desert_colossus', name: 'Desert Colossus', note: 'Three great sandstone mountains with narrow gorges cut through them, saguaro and acacia, a giant baobab, dust in the air.',
    cfg: {planet: {radius_m: 55, looks: ['desert'], patches: 70},
      system: {planets: 3}, kits: {enabled: true, planet1: 'dunes', planet2: 'metropolis', planet3: 'nature', buildings: 5, props: 3, tint_pct: 20, wind_pct: 60},
      terrain: {enabled: true, compose: true, compose_style: 'canyonlands', hill_groups: 3, mountain_form: 'massif', mountains: 3, mountain_height_m: 28, mountain_size_m: 28, mountain_near_m: 40, valley_form: 'gorges', valleys: 3, valley_depth_m: 6, gorge_width_m: 7, gorge_exits: 2, hills: 14, layer_m: 3, cliff_pct: 92},
      regions: RGN({desert: 2, desert_size_m: 30, dune_height_m: 2.6, caves: 2, cave_depth_m: 8, start_in: 'desert'}),
      water: {enabled: true, lake_chance: 10, fill_pct: 40, sea: false},
      scenery: {enabled: true, trees: 1.2, forest: false}, cover: {enabled: true, grass: 25, stones: 12, crystals: 0},
      sky: {enabled: true, stars: 600, moons: 3, ring_chance: 80, ring_width_pct: 150}, atmosphere: {enabled: true, fog: true, fog_pct: 170, clouds: 6, motes: 700}}},
  {id: 'crystal_moon', name: 'Crystal Moon', note: 'A tiny low-gravity moon: long triple jumps, crystal fields, a huge ringed sky.',
    cfg: {planet: {radius_m: 34, looks: ['crystal', 'moon'], patches: 60, start_clear_m: 10},
      system: {planets: 3, gap_m: 90}, kits: {enabled: true, planet1: 'scifi', planet2: 'nature', planet3: 'metropolis', buildings: 4, props: 2, wind_pct: 40},
      gravity: {gravity_pct: 55, jump_pct: 140, max_jumps: 3, launch_carry_pct: 160},
      terrain: {enabled: true, compose: true, compose_style: 'volcanic', hill_groups: 4, mountains: 6, mountain_height_m: 10, mountain_size_m: 12, valleys: 4, valley_depth_m: 6, hills: 12, layer_m: 2, cliff_pct: 85},
      water: {enabled: true, lake_chance: 0, sea: false},
      scenery: {enabled: true, trees: .3, forest: false, crystals: 3}, cover: {enabled: true, grass: 0, stones: 14, crystals: 14},
      landmarks: {enabled: true, count: 8}, sky: {enabled: true, stars: 3000, nebula: true, moons: 4, moon_size_pct: 140, ring_chance: 100, ring_width_pct: 180},
      atmosphere: {enabled: true, fog: false, clouds: 0, motes: 500}}},
  {id: 'lava_forge', name: 'Lava Forge', note: 'A ring of black volcanic ranges walls the arena in, gorges lead out through them; embers drifting.',
    cfg: {planet: {radius_m: 50, looks: ['lava'], patches: 75},
      system: {planets: 3}, kits: {enabled: true, planet1: 'dunes', planet2: 'scifi', planet3: 'village', buildings: 3, props: 2, tint_pct: 60, wind_pct: 50},
      terrain: {enabled: true, compose: true, compose_style: 'volcanic', hill_groups: 2, mountain_form: 'range', mountain_place: 'ring', mountain_near_m: 32, mountains: 4, mountain_height_m: 13, mountain_size_m: 16, valley_form: 'gorges', valleys: 4, valley_depth_m: 5, gorge_width_m: 6, gorge_exits: 2, hills: 18, layer_m: 2.5, cliff_pct: 88},
      water: {enabled: true, lake_chance: 0, sea: false},
      scenery: {enabled: true, trees: .6, forest: false, crystals: 1.5}, cover: {enabled: true, grass: 8, stones: 18, crystals: 6},
      sky: {enabled: true, stars: 800, nebula: true, moons: 1, ring_chance: 30}, atmosphere: {enabled: true, fog: true, fog_pct: 180, clouds: 30, cloud_height_m: 25, motes: 900}}},
  {id: 'frozen_peaks', name: 'Frozen Peaks', note: 'Three great ice mountains, clear glacier lakes, snow drifting through the pines.',
    cfg: {planet: {radius_m: 48, looks: ['ice'], patches: 50},
      system: {planets: 3}, kits: {enabled: true, planet1: 'nature', planet2: 'village', planet3: 'garden', buildings: 5, props: 2, tint_pct: 50, wind_pct: 90},
      terrain: {enabled: true, compose: true, compose_style: 'alpine', hill_groups: 4, mountain_form: 'massif', mountains: 3, mountain_height_m: 26, mountain_size_m: 26, mountain_var_pct: 20, valleys: 6, valley_depth_m: 8, hills: 20, layer_m: 3, cliff_pct: 75},
      regions: RGN({caves: 1, cave_depth_m: 8}),
      water: {enabled: true, lake_chance: 80, fill_pct: 90, sea: false, clarity_pct: 70},
      scenery: {enabled: true, trees: 2.5, forest: true, groves: 10}, cover: {enabled: true, grass: 20, stones: 10, crystals: 3},
      sky: {enabled: true, stars: 1200, nebula: true, moons: 2, ring_chance: 40}, atmosphere: {enabled: true, fog: true, fog_pct: 150, clouds: 40, cloud_height_m: 30, motes: 800}}},
  {id: 'heartland', name: 'Heartland', note: 'Every region on one planet: a town of streets and cars, wheat farms in fenced fields, a reedy swamp, a sand desert of dunes and a mountain with a cave running down into a cavern.',
    cfg: {planet: {radius_m: 74, looks: ['meadow'], patches: 40, start_clear_m: 14},
      system: {planets: 3}, kits: {enabled: true, planet1: 'nature', planet2: 'village', planet3: 'dunes', buildings: 2, props: 3, tint_pct: 20, wind_pct: 110},
      terrain: {enabled: true, compose: true, compose_style: 'balanced', hill_groups: 3, mountain_form: 'massif', mountains: 3, mountain_height_m: 18, mountain_size_m: 20, valleys: 3, valley_depth_m: 5, hills: 10, hill_height_m: 2.5, layer_m: 2, cliff_pct: 65},
      regions: RGN({urban: 1, urban_style: 'city', urban_size_m: 34, cars_pct: 55, rural: 1, rural_size_m: 34, wheat_pct: 65, swamp: 1, swamp_size_m: 28, desert: 1, desert_size_m: 36, dune_height_m: 2.2, caves: 1, cave_depth_m: 7, start_in: 'urban'}),
      water: {enabled: true, lake_chance: 40, fill_pct: 80, sea: false, clarity_pct: 40},
      scenery: {enabled: true, trees: 2, forest: true, groves: 6}, cover: {enabled: true, grass: 55, stones: 6, crystals: 0},
      sky: {enabled: true, stars: 500, moons: 1, ring_chance: 30}, atmosphere: {enabled: true, fog: true, fog_pct: 110, clouds: 30, cloud_height_m: 22, motes: 300}}},
  {id: 'duel_garden', name: 'Duel Garden (one tiny planet)', note: 'One small garden planet for close one-on-one duels: you come round the globe fast.',
    cfg: {planet: {radius_m: 28, looks: ['meadow', 'dusk'], patches: 40, start_clear_m: 18},
      system: {planets: 1}, kits: {enabled: true, planet1: 'garden', buildings: 3, props: 3, tint_pct: 10, wind_pct: 120},
      terrain: {enabled: true, compose: true, compose_style: 'fortress', hill_groups: 3, mountains: 3, mountain_height_m: 6, mountain_size_m: 10, valleys: 2, valley_depth_m: 4, hill_form: 'domes', hills: 8, hill_height_m: 3.5, hill_size_m: 8, layer_m: 1.5, cliff_pct: 55, flat_start_m: 20},
      water: {enabled: true, lake_chance: 60, fill_pct: 80, sea: false},
      scenery: {enabled: true, trees: 2, forest: true, groves: 6}, cover: {enabled: true, grass: 60, stones: 3, crystals: 0},
      sky: {enabled: true, stars: 600, moons: 2, ring_chance: 50}, atmosphere: {enabled: true, fog: true, clouds: 16, cloud_height_m: 12, motes: 300}}}
];
/* landform keys every preset starts from (the classic forms), so one preset's gorges / great mountains never carry
   over into the next preset picked */
const PRESET_LANDFORM = {mountain_form: 'peaks', mountain_place: 'scatter', mountain_var_pct: 30, mountain_near_m: 0, mountain_far_m: 0,
  valley_form: 'hollows', gorge_width_m: 6, gorge_exits: 2, hill_form: 'bumps', hill_size_m: 10,
  compose: false, compose_style: 'balanced', link_pct: 70, links_each: 1, hill_groups: 4, zones: true};
/* cfg (a full world config) with a preset's keys laid over it; returns a new object (merge() it afterwards) */
function applyPlanetPreset(cfg, preset) {
  const o = JSON.parse(JSON.stringify(cfg || {}));
  o.regions = Object.assign({}, o.regions || {}, {enabled: false});   // regions only where the preset asks for them
  for (const sec in preset.cfg) { o[sec] = Object.assign({}, o[sec] || {}, sec === 'terrain' ? PRESET_LANDFORM : {}, preset.cfg[sec]); }
  return o; }
if (typeof window !== 'undefined') { window.PLANET_PRESETS = PLANET_PRESETS; window.applyPlanetPreset = applyPlanetPreset; }

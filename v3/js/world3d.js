'use strict';
/* World 3D (Daniel 2026-11-24): the little planet V3 fights on. Shared by the game (v3/js/planet.js) and
   World Studio 3D (v3/tools/worldstudio3d.html), so the studio preview IS the game's world.
   Settings file: characters/world3d.json (format pb_world3d), packed by build_kits.py into data/world.gen.js
   (window.PB3_WORLD). Every section and every destructible type has its own on / off.

   How the globe works:
   - The fight itself stays on the flat sim plane (2D px, no walls when the planet is on). A vertex-shader bend
     (installBend, patched into three.js's project_vertex chunk) wraps every normal object onto a sphere of radius R
     about the ANCHOR (the eased fight centre): a point d metres from the anchor sits at arc length d round the globe,
     its height along the local up. Fighters, FX, shots and dust need no changes and follow the curve.
   - The planet and everything ON it (ground, cover, pillars, scenery, buildings, craters, clouds, ring) live in one
     group that is NOT bent (define PB_NOBEND). As the anchor moves the group rolls (quaternion Q), so you can run all
     the way round the globe and come back to the same rocks.
   - Planet-fixed things are stored as unit vectors u (planet space). flatOf(u) gives their spot on the sim plane
     right now (used for collisions); surfaceU(x, z) turns a sim spot into u (used for craters / blasts).
   The look is randomised each world (seed) from the assets that are switched on. */
const World3D = (function () {

/* ------------------------------------------------------------------ settings schema
   field: [key, label, type, default, min, max, step, help]   type: bool | num | list (default = array, min = options) | pick (one of min = [value, label] pairs)
   js/impact3d.js (loaded right after this file) appends the Impact FX sections. */
const LOOKS = ['meadow', 'dusk', 'moon', 'crystal', 'lava', 'ice', 'desert'];
// Environment kit themes (v3/js/envkits.js): one per planet ('random' = one the other planets don't use)
const KIT_THEMES = [['random', 'Random'], ['nature', 'Nature'], ['village', 'Medieval village'], ['city', 'City'], ['scifi', 'Sci-fi'],
  ['garden', 'Sakura garden (baked)'], ['jungle', 'Jungle (baked)'], ['dunes', 'Desert dunes (baked)'], ['metropolis', 'Metropolis (baked)']];
const LS = typeof Landscape !== 'undefined' ? Landscape : null;   // js/landscape.js (load it before this file)
const SECTIONS = [
  {id: 'planet', title: 'Planet', help: 'The globe itself. Off = the flat walled arena exactly as before.', fields: [
    ['enabled', 'Planet on', 'bool', true, 0, 0, 0, 'Off = the old flat arena with walls (everything else on this page except Gravity is ignored).'],
    ['radius_m', 'Planet radius (m)', 'num', 55, 15, 400, 1, 'A fighter is 1.8 m tall. Smaller = the horizon comes closer and you run round it faster.'],
    ['seed', 'World seed', 'num', 0, 0, 99999, 1, '0 = a new random world every fight. Any other number = always the same world.'],
    ['looks', 'Ground looks to pick from', 'list', LOOKS.slice(), LOOKS, 0, 0, 'Each world picks one of the ticked looks at random (colours of ground, rocks, trees, sky).'],
    ['patches', 'Ground patchiness (%)', 'num', 60, 0, 100, 1, 'How blotchy the ground colours are.'],
    ['start_clear_m', 'Open ground at the start (m)', 'num', 14, 0, 80, 1, 'Nothing is placed this close to where the fight starts.'],
    ['roll_ease', 'Globe turn speed', 'num', 3, 0.5, 20, 0.5, 'How quickly the globe turns to keep the fight on top (higher = tighter).']]},
  {id: 'system', title: 'Planet system', help: 'Three planets instead of one (Doodo 2026-12-12). The planet you stand on is the home ground (everything above works on it); the others hang in the sky. Fly or Planet leap (V) between them: crossing into another planet\'s gravity makes it the home ground. Planets have HP: ultimates, slams, countered K / L hits, splats and K.O.s wear them down, and at 0 a planet shatters for the rest of the match. Needs the planet on. Game only (the studio previews one planet).', fields: [
    ['enabled', 'Planet system on', 'bool', true, 0, 0, 0, 'Off = the single little planet as before.'],
    ['planets', 'Planets', 'num', 3, 1, 3, 1, 'How many planets (the first is where the fight starts).'],
    ['gap_m', 'Gap between planets (m)', 'num', 110, 30, 600, 5, 'Open space between two planet surfaces. A fighter is 1.8 m tall.'],
    ['siblings', 'Planets 2 and 3', 'pick', 'own', [['own', 'Made from these settings'], ['set', 'The other planets of the game']], 0, 0, 'The other planets of the game = The Drowned and The Burned (characters/planets/), each with its own settings, whatever is set for Planets 2 and 3 here. In battles only; this preview still shows planets made from these settings.'],
    ['size_mix_pct', 'Size difference (%)', 'num', 30, 0, 80, 1, 'The other planets are Planet radius x (100 +/- this) %.'],
    ['elev_deg', 'Height in the sky (deg)', 'num', 42, 10, 85, 1, 'How high over the horizon the other planets hang, seen from the start spot.'],
    ['planet_hp', 'Planet HP', 'num', 3000, 100, 50000, 50, 'Each planet\'s health. 0 = it shatters (gone for the rest of the match).'],
    ['ult_pct', 'Ultimate damage to the planet (%)', 'num', 100, 0, 1000, 5, 'An ultimate hit on a fighter at the ground passes this % of its damage to the planet.'],
    ['counter_pct', 'Countered K / L damage (%)', 'num', 150, 0, 1000, 5, 'A parry counter hit at the ground passes this % of its damage to the planet.'],
    ['slam_pct', 'Slam damage (%)', 'num', 40, 0, 1000, 5, 'Heavy hits (and spikes) at the ground pass this % of their damage to the planet.'],
    ['splat_dmg', 'Splat damage', 'num', 60, 0, 2000, 5, 'A ground splat / thrown fighter landing hard.'],
    ['ko_dmg', 'K.O. damage', 'num', 250, 0, 5000, 10, 'A K.O. on the planet.'],
    ['last_safe', 'Last planet can\'t shatter', 'bool', true, 0, 0, 0, 'The last planet standing stops at 1 HP.'],
    ['space_alt_m', 'Space starts at (m)', 'num', 85, 20, 86, 1, 'Higher than this over a planet = space flight (straight lines, weaker gravity). Flyers climb past it with R. Never more than 86 m: the normal flight ceiling is about 92 m, so 86 is the most.'],
    ['space_gravity_pct', 'Gravity in space (%)', 'num', 45, 0, 200, 1, '% of the normal gravity, pulling toward the planet whose gravity you are in.'],
    ['space_speed_pct', 'Flight speed in space (%)', 'num', 260, 50, 1000, 5, 'Flyers in space: % of their running speed.'],
    ['well_margin_m', 'Gravity handover margin (m)', 'num', 12, 0, 40, 1, 'Another planet takes you only once it is this much closer than yours (no flip-flopping).'],
    ['handover_ms', 'Camera turn softness (ms)', 'num', 900, 0, 3000, 10, 'Nearing a planet, the camera turns upright for it gradually by distance (held still out in space, no half-way flip); this softens that turn in time. Higher = steadier.'],
    ['leap', 'Planet leap (V)', 'bool', true, 0, 0, 0, 'Hold V, let go: a big leap to the planet you aim at (the camera centre), or toward your T target when you aim at open space (nothing locked = no leap). Everyone can leap; the AI leaps to find you.'],
    ['leap_charge_ms', 'Leap charge (ms)', 'num', 350, 0, 2000, 10, 'Hold V at least this long.'],
    ['leap_speed', 'Leap speed (m/s)', 'num', 75, 10, 400, 1, ''],
    ['leap_cd_ms', 'Leap cooldown (ms)', 'num', 2500, 0, 20000, 50, ''],
    ['seek_m', 'AI seeks you past (m)', 'num', 45, 10, 400, 1, 'An AI opponent farther than this (on another planet / in space) travels toward you.'],
    ['seek_delay_s', 'AI seek delay (s)', 'num', 2.5, 0, 30, 0.1, 'It waits up to this long first (random).'],
    ['edge_m', 'Soft edge past the planets (m)', 'num', 160, 20, 2000, 5, 'Space ends this far out from the outermost planet: past it you are slowed and gently turned back (never pulled by someone else\'s travel).'],
    ['edge_pull', 'Soft edge pull', 'num', 6, 0, 60, 0.5, 'm/s\u00b2 per 10 m past the edge.'],
    ['bubble_m', 'Fight bubble (m)', 'num', 40, 10, 200, 1, 'Efficiency layer 1: within this of the camera = full detail, full sim.'],
    ['near_m', 'Near layer (m)', 'num', 170, 30, 1000, 5, 'Layer 2: full models, planets keep their scenery.'],
    ['far_m', 'Far layer (m)', 'num', 650, 100, 5000, 10, 'Layer 3: planets as bare shells, fighters as markers. Past it (layer 4) = a cheap stand-in sphere.'],
    ['cull_items', 'Horizon culling', 'bool', true, 0, 0, 0, 'Scenery behind a planet\'s horizon (as the camera sees it) is not drawn.'],
    ['markers', 'Far opponent marker', 'bool', true, 0, 0, 0, 'A marker + distance over an opponent that is far away (and on the screen edge when off screen).'],
    ['lod_readout', 'Show the layer readout', 'bool', false, 0, 0, 0, 'A small readout (top left): what is in each layer and the system\'s ms per frame.']]},
  {id: 'terrain', title: 'Mountains & valleys', help: 'Real ground height: mountains, valleys and small hills built from stacked layers (terraces). Fighters walk on it, fall off ledges, slide along cliffs (the AI jumps up them) and splat into them when thrown. Needs the planet on.', fields: [
    ['enabled', 'Mountains & valleys on', 'bool', true, 0, 0, 0, 'Off = the smooth round globe as before.'],
    ['mountain_form', 'Mountain form', 'pick', 'peaks', [['peaks', 'Peaks (classic)'], ['massif', 'Great mountains'], ['range', 'Mountain ranges']], 0, 0, 'How each mountain is put together. Peaks = a main peak with a few shoulders. Great mountains = a big wide massif (skirt, body and summit stacked) with ridges running down its sides that you can climb; kept wide enough (radius at least twice its height) to never look like a spike. Ranges = a chain of 4-6 peaks joined by a ridge.'],
    ['mountains', 'Mountains', 'num', 8, 0, 30, 1, 'Over the whole planet (Ranges: each is a whole chain).'],
    ['mountain_height_m', 'Mountain height (m)', 'num', 16, 0, 80, 0.5, 'A fighter is 1.8 m tall. Each mountain is 65-125 % of this.'],
    ['mountain_size_m', 'Mountain radius (m)', 'num', 18, 3, 80, 1, ''],
    ['mountain_var_pct', 'Height spread (%)', 'num', 30, 0, 100, 1, 'Each mountain is this much taller or lower than Mountain height, at random. 0 = all the same height.'],
    ['mountain_place', 'Mountain placement', 'pick', 'scatter', [['scatter', 'Scattered'], ['ring', 'Ring round the start (arena bowl)'], ['far', 'Far side (backdrop)']], 0, 0, 'Where the mountains stand. Ring = evenly round the start spot, walling the arena in. Far side = on the other half of the planet: they rise over the horizon and only come into play when the fight travels there.'],
    ['mountain_near_m', 'Mountains no closer than (m)', 'num', 0, 0, 600, 1, 'Distance over the ground from the start spot. 0 = just outside the flat start. Ring: the ring sits here.'],
    ['mountain_far_m', 'Mountains no further than (m)', 'num', 0, 0, 1200, 1, '0 = anywhere on the planet. (Half way round the planet is 3.14 x the planet radius.)'],
    ['valley_form', 'Valley form', 'pick', 'hollows', [['hollows', 'Hollows (classic)'], ['gorges', 'Gorges through the mountains']], 0, 0, 'Hollows = wide sunk hollows (lakes can fill them). Gorges = a deep narrow channel cut from inside a mountain, through the next mountain and out, with one or more exits that ramp back up to the plain.'],
    ['valleys', 'Valleys', 'num', 6, 0, 30, 1, 'Long hollows sunk into the planet (Gorges: each is a channel system).'],
    ['valley_depth_m', 'Valley depth (m)', 'num', 9, 0, 60, 0.5, ''],
    ['valley_size_m', 'Valley radius (m)', 'num', 15, 3, 80, 1, 'Hollows only.'],
    ['gorge_width_m', 'Gorge width (m)', 'num', 6, 2, 40, 0.5, 'Across the whole channel; the flat floor is about 40 % of it, the rest is steep wall.'],
    ['gorge_exits', 'Gorge exits', 'num', 2, 1, 4, 1, 'Ways out of each gorge. The first one runs through the nearest other mountain (connecting the two), the rest leave in other directions.'],
    ['hill_form', 'Hill form', 'pick', 'bumps', [['bumps', 'Bumps & dips (classic)'], ['domes', 'Rounded hills']], 0, 0, 'Bumps = low bumps and hollows. Rounded hills = 3 stacked layers each, so every hill is a smooth dome curving from its top down to its foot (with layers on, it reads as round terraces).'],
    ['hills', 'Small hills & dips', 'num', 24, 0, 80, 1, 'Low bumps and hollows for variety (Rounded hills: how many hills).'],
    ['hill_height_m', 'Hill height (m)', 'num', 1.6, 0, 30, 0.1, 'Rounded hills look best at 3-8 m.'],
    ['hill_size_m', 'Hill radius (m)', 'num', 10, 2, 60, 0.5, 'Rounded hills only (bumps are 4-9 m).'],
    // Landscape composer (js/landscape.js): links that tie mountains, valleys and hills together, and zones the rest follows
    ['compose', 'Cohesive landscape', 'bool', false, 0, 0, 0, 'Mountains, valleys and hills grow links to each other (foothills, passes, crater lakes, river runs, hill stairways ...) and trees, rocks, crystals and buildings follow the land. Off = everything placed on its own, as before.'],
    ['compose_style', 'Landscape style', 'pick', 'balanced', LS ? Object.entries(LS.STYLES).map(([k, v]) => [k, v[0]]) : [['balanced', 'Balanced']], 0, 0, 'A ready-made set of links. Custom = use the three lists below.'],
    ['link_pct', 'Linked features (%)', 'num', 70, 0, 100, 1, 'Chance for each mountain and valley to grow links.'],
    ['links_each', 'Links each', 'num', 1, 1, 3, 1, 'How many links each linked mountain / valley grows.'],
    ['hill_groups', 'Hill groups', 'num', 4, 0, 30, 1, 'Extra groups of hills laid out by the hill links (clusters, stairways, amphitheatres ...).'],
    ['mountain_links', 'Mountain links (Custom style)', 'list', LS ? LS.MOUNTAIN.map(x => x[0]) : [], LS ? LS.MOUNTAIN.map(x => x[0]) : [], 0, 0, LS ? LS.MOUNTAIN.map(x => x[1] + ': ' + x[2]).join(' ') : ''],
    ['valley_links', 'Valley links (Custom style)', 'list', LS ? LS.VALLEY.map(x => x[0]) : [], LS ? LS.VALLEY.map(x => x[0]) : [], 0, 0, LS ? LS.VALLEY.map(x => x[1] + ': ' + x[2]).join(' ') : ''],
    ['hill_links', 'Hill links (Custom style)', 'list', LS ? LS.HILL.map(x => x[0]) : [], LS ? LS.HILL.map(x => x[0]) : [], 0, 0, LS ? LS.HILL.map(x => x[1] + ': ' + x[2]).join(' ') : ''],
    ['zones', 'Scenery follows the land', 'bool', true, 0, 0, 0, 'With Cohesive landscape on: trees grow at mountain feet, along valleys and shores (few on peaks), rocks gather at cliff feet, crystals on peaks and in gorges, buildings on the plains.'],
    ['layer_m', 'Layer height (m)', 'num', 2.5, 0, 10, 0.1, 'Height of each ground layer (terrace). 0 = smooth slopes, no layers.'],
    ['cliff_pct', 'Cliff steepness (%)', 'num', 80, 0, 98, 1, 'How much of each layer is flat ledge; the rest is the cliff face up to the next layer. Higher = narrower, steeper cliffs.'],
    ['strata', 'Layer colours', 'bool', true, 0, 0, 0, 'Each layer gets its own colour band (deep valley floors, rocky heights, pale peaks); cliff faces show striped rock.'],
    ['pale_peaks', 'Pale peaks', 'bool', true, 0, 0, 0, 'With Layer colours: high ground turns to rock and then to snow / pale stone. Off = it keeps its own green (warm islands).'],
    ['flat_start_m', 'Flat ground at the start (m)', 'num', 16, 0, 80, 1, 'The fight starts on level ground; mountains and valleys rise and fall beyond this.'],
    ['max_slope_deg', 'Steepest walkable slope (deg)', 'num', 50, 5, 89, 1, 'Steeper than this is a cliff.'],
    ['cliffs_block', 'Cliffs block', 'bool', true, 0, 0, 0, 'Fighters cannot walk up a cliff: they slide along it and the AI jumps up. Off = walk up anything.'],
    ['step_up_m', 'Step-up height (m)', 'num', 0.4, 0, 3, 0.05, 'A ledge this low is stepped onto without a jump.'],
    ['cliff_splat', 'Cliff splat', 'bool', true, 0, 0, 0, 'A fighter thrown hard into a cliff gets a CLIFF SPLAT.'],
    ['block_shots', 'Terrain blocks shots', 'bool', true, 0, 0, 0, 'Shots flying into a mountain side or a cliff hit it.']]},
  // Regions (js/regions.js, Daniel 2026-12-14): whole areas laid out as one place - towns, farms, swamps, deserts, caves
  {id: 'regions', title: 'Regions: towns, farms, swamps, deserts, caves', help: 'Whole areas of the planet laid out as one place, each shaping its ground and placing its own things in order, and keeping the loose scenery out of the way (no stray rocks on the roads, no trees in the desert). Needs the planet on; deserts, swamps and caves need Mountains & valleys.', fields: [
    ['enabled', 'Regions on', 'bool', false, 0, 0, 0, 'Off = no regions (as before).'],
    ['urban', 'Towns / cities', 'num', 1, 0, 4, 1, 'Flattened ground with a street grid: buildings on the blocks facing the streets, sidewalks, street lamps, parked and stopped cars, and an open plaza with a statue in the middle (room to fight).'],
    ['urban_size_m', 'Town radius (m)', 'num', 34, 14, 90, 1, ''],
    ['urban_style', 'Town style', 'pick', 'auto', [['auto', 'Auto (city on city / metropolis / sci-fi planets, else village)'], ['city', 'City: asphalt, sidewalks, cars'], ['village', 'Village: dirt lanes, houses, carts']], 0, 0, ''],
    ['cars_pct', 'Cars (%)', 'num', 55, 0, 100, 1, 'Share of the kerb spots with a parked car (and a few stopped in the lanes). Cars are solid and can be smashed.'],
    ['rural', 'Farms', 'num', 1, 0, 4, 1, 'Flattened farmland: a patchwork of fenced fields (wheat, crop rows, ploughed soil) between dirt tracks, a barn, a silo, a farmhouse, hay bales and a tractor, hedgerow trees round the edge.'],
    ['rural_size_m', 'Farm radius (m)', 'num', 36, 14, 90, 1, ''],
    ['wheat_pct', 'Wheat fields (%)', 'num', 60, 0, 100, 1, 'Share of the fields that are tall wheat (it sways in the wind); the rest are crop rows or ploughed soil.'],
    ['swamp', 'Swamps', 'num', 1, 0, 4, 1, 'A wide shallow basin of murky water dotted with islets, trees standing in the water, reeds along the edges, lily pads and fallen logs.'],
    ['swamp_size_m', 'Swamp radius (m)', 'num', 32, 12, 90, 1, ''],
    ['desert', 'Deserts', 'num', 1, 0, 4, 1, 'Open sand with rows of soft dunes (no layers), cacti, joshua trees and agave, scattered boulders. No grass or trees grow there.'],
    ['desert_size_m', 'Desert radius (m)', 'num', 46, 14, 120, 1, ''],
    ['dune_height_m', 'Dune height (m)', 'num', 2.2, 0, 8, 0.1, ''],
    ['caves', 'Caves', 'num', 1, 0, 4, 1, 'A tunnel opening in the side of a mountain, sloping down into a cavern under it: rock roof (it turns see-through while the fight is inside), stalagmites, stalactites and glowing crystals. Needs mountains at least 8 m tall.'],
    ['cave_depth_m', 'Cavern depth (m)', 'num', 7, 2, 20, 0.5, 'How far the cavern floor lies under the plain.'],
    ['start_in', 'The fight starts in', 'pick', 'none', [['none', 'Open ground'], ['urban', 'The first town (its plaza)'], ['rural', 'The first farm (its yard)'], ['desert', 'The first desert']], 0, 0, '']]},
  {id: 'water', title: 'Water', help: 'Lakes in some of the valleys, or a whole sea. A slow entry only ripples out; a fast one splashes away from where it hits. Each lake holds a hidden amount of water: every splash throws some of it out (a hit faster than what is left empties it) and the spray rains back where it lands. Needs the planet on; lakes need Mountains & valleys.', fields: [
    ['enabled', 'Water on', 'bool', true, 0, 0, 0, 'Off = dry valleys, no sea.'],
    ['lake_chance', 'Valleys with a lake (%)', 'num', 50, 0, 100, 1, 'Each valley is picked at random (from the world seed).'],
    ['fill_pct', 'Lake fill (%)', 'num', 75, 5, 100, 1, 'How far up its valley a full lake comes (100 = to the brim).'],
    ['sea', 'Sea planet', 'bool', false, 0, 0, 0, 'Water all round the globe up to Sea level: only ground above it stays dry.'],
    ['sea_level_m', 'Sea level (m)', 'num', 1, -60, 80, 0.5, 'Over the plain ground (0). Raise it past the hills and only the mountains stick out.'],
    ['start_island', 'Dry start island', 'bool', true, 0, 0, 0, 'With the sea over the start spot, the fight starts on an island just above it (as wide as Flat ground at the start).'],
    ['splash_speed', 'Splash speed (px/s)', 'num', 700, 50, 6000, 10, 'Entering or moving through water slower than this only ripples; faster splashes. Walking is 240-520 px/s, a jump lands at about 1,250.'],
    ['hold_px_s', 'Lake hold (px/s)', 'num', 3500, 100, 20000, 50, 'The hidden amount of water, as a speed: a full lake of the usual size is emptied in one go by a hit this fast. It drops as water is thrown out, so a half-empty lake empties at half this.'],
    ['size_holds', 'Bigger lakes hold more', 'bool', true, 0, 0, 0, 'The hold grows with how much water a lake has (wide, deep lakes are harder to empty).'],
    ['sea_hold_px_s', 'Sea hold (px/s)', 'num', 60000, 1000, 500000, 1000, 'The same for the sea.'],
    ['splash_loss_pct', 'Water thrown per splash (%)', 'num', 100, 0, 400, 5, 'Below the hold, how much a splash throws out (more the closer it comes to the hold).'],
    ['rainback_pct', 'Spray that rains back (%)', 'num', 60, 0, 100, 1, 'Of the water in each spray drop that lands back inside a lake valley (or the sea). Drops landing on dry ground are lost.'],
    ['splash_size_pct', 'Splash size (%)', 'num', 100, 20, 400, 5, 'How high and far the spray flies.'],
    ['ripple_size_pct', 'Ripple size (%)', 'num', 100, 0, 400, 5, ''],
    ['wake_ms', 'Wading ripple every (ms)', 'num', 260, 60, 2000, 10, 'While a fighter moves through water.'],
    ['wade_slow_pct', 'Wading slow-down (%)', 'num', 40, 0, 95, 1, 'Walking speed lost in water this deep (next setting) or deeper; less when shallower.'],
    ['wade_depth_m', 'Full slow-down depth (m)', 'num', 1.1, 0.1, 5, 0.05, 'A fighter is 1.8 m tall: 1.1 = waist deep.'],
    ['cushion', 'Water breaks falls', 'bool', true, 0, 0, 0, 'A thrown fighter landing in water over 0.4 m deep gets no GROUND SPLAT.'],
    ['shots', 'Shots & FX touch water', 'bool', true, 0, 0, 0, 'Shots, travelling FX and beam heads skimming or diving into water ripple / splash it too.'],
    ['clarity_pct', 'See-through (%)', 'num', 30, 0, 90, 1, ''],
    ['sandy_bed', 'Sandy sea floor', 'bool', false, 0, 0, 0, 'Sea planet only: the ground under the sea is sand near the shore and turns blue and dark with depth, instead of grass. High ground is counted from the sea level, so low islands stay green.'],
    ['flood_caves', 'Sea fills caves', 'bool', false, 0, 0, 0, 'Sea planet only: tunnels and caverns lower than the sea are full of water. Off = the air stays in them.']]},
  {id: 'gravity', title: 'Gravity', help: 'Jumps, falls and throws. Used on the planet AND the flat arena; 100 % = as before.', fields: [
    ['gravity_pct', 'Gravity (%)', 'num', 100, 10, 400, 1, 'How hard everything falls back down.'],
    ['jump_pct', 'Jump height (%)', 'num', 100, 10, 400, 1, 'First jump and double jump height.'],
    ['max_jumps', 'Jumps in a row', 'num', 2, 1, 6, 1, '2 = jump + double jump.'],
    ['fast_fall_pct', 'Fast fall (F) strength (%)', 'num', 100, 0, 400, 1, ''],
    ['bounce_pct', 'Thrown-fighter bounce (%)', 'num', 22, 0, 100, 1, 'How high a thrown fighter bounces once when it lands.'],
    ['splat_speed', 'Ground splat speed (px/s)', 'num', 1500, 300, 6000, 50, 'A thrown fighter landing faster than this gets a GROUND SPLAT.'],
    ['launch_power_pct', 'Launch power (%)', 'num', 100, 10, 500, 5, 'Knockback speed when a hit throws a fighter into the air.'],
    ['launch_carry_pct', 'Launch carry (%)', 'num', 100, 10, 1000, 5, 'How far a thrown fighter keeps flying. 400+ = flies far over the horizon, round the globe.'],
    ['ground_slide_pct', 'Ground slide (%)', 'num', 100, 10, 400, 5, 'How far a knockback slides along the ground.']]},
  {id: 'sky', title: 'Sky', help: 'Stars, nebula, moons and a planetary ring.', fields: [
    ['enabled', 'Sky extras on', 'bool', true],
    ['stars', 'Stars', 'num', 900, 0, 5000, 50, ''],
    ['nebula', 'Nebula colours', 'bool', true, 0, 0, 0, 'Soft colour clouds painted on the sky.'],
    ['moons', 'Moons (up to)', 'num', 2, 0, 6, 1, 'Each world has 0 .. this many moons.'],
    ['moon_size_pct', 'Moon size (%)', 'num', 100, 20, 400, 5, ''],
    ['ring_chance', 'Ring chance (%)', 'num', 50, 0, 100, 1, 'Chance the planet has a ring round it.'],
    ['ring_width_pct', 'Ring width (%)', 'num', 100, 20, 300, 5, '']]},
  {id: 'atmosphere', title: 'Atmosphere', help: 'Haze, clouds and floating dust.', fields: [
    ['enabled', 'Atmosphere on', 'bool', true],
    ['fog', 'Horizon haze', 'bool', true, 0, 0, 0, 'Distance fog in the sky colour.'],
    ['fog_pct', 'Haze distance (%)', 'num', 100, 10, 400, 5, 'Higher = clearer, further view.'],
    ['clouds', 'Clouds', 'num', 22, 0, 150, 1, 'Clouds drifting round the planet.'],
    ['cloud_height_m', 'Cloud height (m)', 'num', 16, 3, 150, 1, ''],
    ['cloud_speed', 'Cloud speed (%)', 'num', 100, 0, 1000, 5, ''],
    ['motes', 'Floating dust motes', 'num', 220, 0, 2000, 10, 'Specks floating round the camera.']]},
  {id: 'cover', title: 'Ground cover', help: 'Small decoration on the ground (no collisions). Amounts are per 1,000 m² (a 32 m square).', fields: [
    ['enabled', 'Ground cover on', 'bool', true],
    ['grass', 'Grass tufts', 'num', 30, 0, 200, 1, ''],
    ['stones', 'Small stones', 'num', 6, 0, 80, 1, ''],
    ['crystals', 'Small crystals', 'num', 2, 0, 40, 0.5, ''],
    ['size_pct', 'Size (%)', 'num', 100, 20, 400, 5, '']]},
  {id: 'pillars', title: 'Destructible: pillars & boulders', help: 'Rock pillars and boulder stacks. Block bodies and shots; break on strong hits, throws and blasts.', fields: [
    ['enabled', 'Pillars on', 'bool', true],
    ['density', 'Pillars per 1,000 m²', 'num', 1.2, 0, 10, 0.1, ''],
    ['size_pct', 'Size (%)', 'num', 100, 30, 400, 5, ''],
    ['multi_chance', 'Boulder stacks (%)', 'num', 35, 0, 100, 1, 'Chance a pillar is a stack of 2-3 boulders instead.'],
    ['hp', 'Toughness (HP)', 'num', 120, 1, 2000, 1, ''],
    ['break_speed', 'Smash-through speed (px/s)', 'num', 1600, 100, 8000, 50, 'A thrown fighter at least this fast smashes straight through.'],
    ['break_damage', 'One-hit break damage', 'num', 45, 1, 500, 1, 'A single hit, shot or blast this strong breaks it at once.'],
    ['chip_pct', 'Chip damage (%)', 'num', 60, 0, 200, 5, 'Weaker hits still wear it down by this % of their damage.'],
    ['block_shots', 'Blocks shots', 'bool', true],
    ['splat', 'Pillar splat', 'bool', true, 0, 0, 0, 'A fighter thrown into one (and not breaking it) gets a PILLAR SPLAT.'],
    ['regrow_s', 'Regrow after (s)', 'num', 15, 0, 600, 1, '0 = stays broken until the next fight.']]},
  {id: 'ground', title: 'Destructible: ground damage', help: 'Craters, trenches and scorch marks left on the ground.', fields: [
    ['enabled', 'Ground damage on', 'bool', true],
    ['craters', 'Craters', 'bool', true, 0, 0, 0, 'Splats, heavy hits, hard landings, K.O.s and blasts.'],
    ['crater_pct', 'Crater size (%)', 'num', 100, 20, 400, 5, ''],
    ['crater_depth_pct', 'Crater depth (% of its radius)', 'num', 45, 0, 150, 5, 'Craters are holes cut into the planet. 0 = a flat mark.'],
    ['lip_pct', 'Rim height (%)', 'num', 100, 0, 300, 5, 'The raised, broken lip of dirt round a crater or trench.'],
    ['trenches', 'Trenches', 'bool', true, 0, 0, 0, 'Fast knockback slides (and low beams / FX, see "FX and the world") carve a trench.'],
    ['trench_depth_pct', 'Trench depth (% of its width)', 'num', 40, 0, 150, 5, ''],
    ['debris', 'Thrown dirt & rocks', 'bool', true, 0, 0, 0, 'Craters and trenches throw up rocks and dust as they are dug.'],
    ['scorch', 'Scorch marks', 'bool', true, 0, 0, 0, 'Shots and blasts that hit the ground or a pillar.'],
    ['fade_s', 'Fade after (s)', 'num', 25, 0, 600, 1, '0 = stays until the next fight. A fading crater fills back in.'],
    ['max_marks', 'Most marks at once', 'num', 120, 5, 400, 5, 'The oldest goes first.']]},
  {id: 'fxworld', title: 'FX and the world', help: 'How FX Studio FX treat the planet in the fight. They always follow the curve of the ground (a beam keeps its height as it travels round the globe).', fields: [
    ['enabled', 'FX touch the world', 'bool', true],
    ['props', 'Moving FX hit scenery', 'bool', true, 0, 0, 0, 'Travelling FX and beams damage the pillars, boulders, trees and crystals they pass through (same break / chip rules, once per effect) and keep going.'],
    ['props_min_damage', 'Hit scenery: least damage', 'num', 1, 0, 500, 1, ''],
    ['beam_trench', 'Beams carve trenches', 'bool', true, 0, 0, 0, 'A beam whose head runs low over the ground (or dives into it) digs a trench under it.'],
    ['beam_min_damage', 'Beam trench: least damage', 'num', 30, 0, 500, 1, 'v1 used more than 30.'],
    ['beam_low_m', 'Beam trench: head lower than (m)', 'num', 1.6, 0, 10, 0.1, 'A fighter is 1.8 m, so beams fired from the body count.'],
    ['beam_width_pct', 'Beam trench width (%)', 'num', 100, 20, 400, 5, 'Of the beam\'s own width.'],
    ['streaks', 'Low flyers scar the ground', 'bool', true, 0, 0, 0, 'Any other travelling FX skimming the ground (orbs, lasers, crescents, slashes) leaves a furrow behind it.'],
    ['streak_min_damage', 'Scar: least damage', 'num', 40, 0, 500, 1, ''],
    ['streak_low_m', 'Scar: lower than (m)', 'num', 0.9, 0, 10, 0.1, ''],
    ['streak_width_pct', 'Scar width (%)', 'num', 100, 20, 400, 5, ''],
    ['impacts', 'Big impacts crater', 'bool', true, 0, 0, 0, 'Impact bursts (pulse) close to the ground leave a crater where they burst.'],
    ['impact_min_damage', 'Impact crater: least damage', 'num', 10, 0, 500, 1, 'An impact that does damage of its own counts from this much.'],
    ['impact_min_px', 'Impact crater: or this big (FX px)', 'num', 150, 0, 2000, 10, 'Its end radius in FX Studio px (28 px = one body); counts even with no damage. 0 = size never counts.'],
    ['impact_low_m', 'Impact crater: lower than (m)', 'num', 1.5, 0, 10, 0.1, ''],
    ['impact_size_pct', 'Impact crater size (%)', 'num', 100, 10, 400, 5, '']]},
  {id: 'cleaves', title: 'Cleaves', help: 'How FX Studio 3D ground cleaves (Rift Cleave, Tectonic Crescent, Shatter Cross, Horizon Reap, Heaven Splitter) cut the planet in the fight. Pick one under the preview and click the planet to test it.', fields: [
    ['enabled', 'Cleaves cut the world', 'bool', true, 0, 0, 0, 'Off = cleaves are only FX (their light, slabs and dust still play).'],
    ['dig', 'Fissures & trenches', 'bool', true, 0, 0, 0, 'The cracks are dug into the ground as real cut-in fissures (needs Ground damage on).'],
    ['width_pct', 'Fissure width (%)', 'num', 100, 20, 400, 5, ''],
    ['depth_pct', 'Fissure depth (% of its width)', 'num', 140, 0, 400, 5, 'Deeper than ordinary trenches: a cleave splits the ground.'],
    ['glow_s', 'Molten glow (s)', 'num', 6, 0, 120, 0.5, 'The floor of a fresh fissure glows in the cleave\'s colour, then cools. 0 = none.'],
    ['craters', 'Craters', 'bool', true, 0, 0, 0, 'Where a cleave slams down or ends.'],
    ['crater_pct', 'Crater size (%)', 'num', 100, 20, 400, 5, ''],
    ['scenery', 'Cut scenery', 'bool', true, 0, 0, 0, 'Pillars, boulders, trees and crystals in a cleave\'s path take its damage (same break / chip rules as other hits).'],
    ['scenery_pct', 'Scenery damage (%)', 'num', 150, 0, 1000, 5, 'Of the cleave\'s own damage.'],
    ['slice', 'Clean slant cuts', 'bool', true, 0, 0, 0, 'Scenery a cleave breaks is cut clean through on a slant: the top slides off and falls, the stump stays until it regrows. Off = it shatters as usual.'],
    ['slice_deg', 'Cut slant (deg)', 'num', 28, 0, 70, 1, '0 = a level cut.'],
    ['fade_s', 'Fade after (s)', 'num', 40, 0, 600, 1, '0 = stays until the next fight. (Ground damage\'s "Most marks at once" still applies.)'],
    ['shake_pct', 'Destruction shake (%)', 'num', 100, 0, 300, 5, 'Extra camera shake when a cleave breaks scenery (game only).']]},
  {id: 'scenery', title: 'Destructible: scenery', help: 'Trees, crystal clusters and old columns. They break when hit, thrown into or blasted.', fields: [
    ['enabled', 'Breakable scenery on', 'bool', true],
    ['trees', 'Trees per 1,000 m²', 'num', 1.5, 0, 40, 0.1, 'Scattered trees, outside the forest groves.'],
    ['tree_kinds', 'Tree kinds to pick from', 'list', ['pine', 'round', 'dead'], ['pine', 'round', 'dead', 'twisted'], 0, 0, 'Twisted = the big gnarled trees of the nature kit (a round tree without kit art).'],
    ['forest', 'Forest groves', 'bool', true, 0, 0, 0, 'Trees also grow in dense groves with open clearings between them (the fight starts in a clearing). Off = scattered trees only.'],
    ['groves', 'Groves', 'num', 10, 1, 60, 1, ''],
    ['grove_radius_m', 'Grove radius (m)', 'num', 10, 3, 60, 1, ''],
    ['grove_density', 'Trees per 100 m² in a grove', 'num', 6, 0.5, 30, 0.5, 'Thick in the middle, thinning out at the edge. At most 700 grove trees per world.'],
    ['grove_gap_m', 'Least gap between grove trees (m)', 'num', 0.8, 0, 5, 0.1, ''],
    ['crystals', 'Crystal clusters per 1,000 m²', 'num', 0.5, 0, 10, 0.1, ''],
    ['columns', 'Old columns per 1,000 m²', 'num', 0.4, 0, 10, 0.1, ''],
    ['size_pct', 'Size (%)', 'num', 100, 30, 300, 5, ''],
    ['hp', 'Toughness (HP)', 'num', 40, 1, 1000, 1, ''],
    ['break_speed', 'Smash-through speed (px/s)', 'num', 900, 100, 8000, 50, ''],
    ['break_damage', 'One-hit break damage', 'num', 25, 1, 500, 1, ''],
    ['solid', 'Solid (fighters bump into them)', 'bool', true, 0, 0, 0, 'Off = fighters pass through; they still break when hit.'],
    ['regrow_s', 'Regrow after (s)', 'num', 20, 0, 600, 1, '0 = stays broken until the next fight.']]},
  {id: 'kits', title: 'Environment kits (art)', help: 'Doodo 2026-12-13: each planet is dressed end to end by ONE theme of modelled art (v3/assets/env; source + licence unknown, see CREDITS.md): its trees, grass, stones, pillars, columns, props and buildings all come from that theme. The amounts and break rules above still apply. Off, or while the art loads / is missing = the hand-made shapes as before.', fields: [
    ['enabled', 'Kit art on', 'bool', true, 0, 0, 0, 'Off = the hand-made shapes on every planet.'],
    ['planet1', 'Planet 1 theme (where the fight starts)', 'pick', 'nature', KIT_THEMES, 0, 0, ''],
    ['planet2', 'Planet 2 theme', 'pick', 'village', KIT_THEMES, 0, 0, ''],
    ['planet3', 'Planet 3 theme', 'pick', 'scifi', KIT_THEMES, 0, 0, 'Random = a theme the other planets do not use, if one is left.'],
    ['buildings', 'Buildings / set pieces', 'num', 7, 0, 40, 1, 'Over the whole planet: village houses, city blocks, sci-fi rooms and landing pads, or (nature) giant trees and rock faces. They break cell by cell and collapse (section Structures: destruction); the old houses / city blocks / rooms / pads are drafting placeholders, left out unless Placeholder buildings is ticked there.'],
    ['building_size_pct', 'Building size (%)', 'num', 100, 30, 300, 5, ''],
    ['props', 'Props per 1,000 m²', 'num', 2.5, 0, 40, 0.5, 'Small breakable props of the theme (bushes, crates, barrels, stalls, bollards, terminals ...). They use the "Destructible: scenery" break rules.'],
    ['tint_pct', 'Tint plants to the planet look (%)', 'num', 35, 0, 100, 1, 'Leaves, grass and rocks lean toward the planet look colours (0 = the packs\' own colours).'],
    ['wind_pct', 'Wind sway (%)', 'num', 100, 0, 300, 5, 'Grass, flowers and leaves of the kit art sway in the wind (on the GPU: free). 0 = still.'],
    ['outline', 'Ink outline', 'bool', true, 0, 0, 0, 'A thin dark outline round solid kit pieces, like the fighters.'],
    ['merge', 'Merge buildings (fast)', 'bool', true, 0, 0, 0, 'Each modular building / set piece is drawn as a few merged meshes instead of one per wall, window and roof piece (150-500 draw calls down to 3-6). Its walls still break one by one.']]},
  // Purposeful placement (js/placement.js, Daniel 2026-12-25): every piece is placed for a reason, sparingly
  {id: 'placement', title: 'Purposeful placement', help: 'Every tree, rock, crystal, column, prop and building comes from a place with a reason: forests by shores, valley floors and mountain feet; single trees at forest edges, along water, a few alone on hills; boulders fanned down from cliff feet; pillars on high ground and as cover round the start; columns as ruins; crystals in gorges and on peaks; buildings in hamlets with props round them. Open land is kept between places. Off = everything scattered at random over the planet, as before.', fields: [
    ['enabled', 'Purposeful placement on', 'bool', true, 0, 0, 0, 'Off = the old random scatter (the per-1,000 m\u00b2 numbers placed evenly everywhere).'],
    ['amount_pct', 'Amount (%)', 'num', 55, 0, 200, 5, 'Of the per-1,000 m\u00b2 numbers in the other sections (pillars, trees, crystals, columns, props, grove trees). Lower = more open land.'],
    ['site_gap_m', 'Open land between places (m)', 'num', 14, 0, 80, 1, 'Least open ground between two places (a forest and a ruin, two rockfalls ...). Things that belong together (a forest and its edge trees, a ruin at a forest edge, a camp by a shore) may touch.'],
    ['arena_cover', 'Cover round the start', 'num', 5, 0, 20, 1, 'Breakable pillars / boulders in 2-3 uneven clusters just outside the start clearing, with open lanes between them.'],
    ['lone_trees_pct', 'Lone trees (%)', 'num', 15, 0, 100, 1, 'Of the scattered trees: standing alone on a hill or plain (never more than a few per planet). The rest stand at forest edges, along water and in small copses.'],
    ['cover_patch_pct', 'Ground cover in patches (%)', 'num', 70, 0, 100, 1, 'Grass grows in patches (thicker by forests and water); stones only near rocks and cliffs; small crystals near crystal veins. 0 = grass evenly everywhere.'],
    ['show_sites', 'Show placement reasons (World Studio)', 'bool', false, 0, 0, 0, 'A coloured ring round each place, by its reason (see the readout). Only in World Studio 3D.']]}
];
function defaults() {
  const o = {format: 'pb_world3d', version: 1};
  for (const s of SECTIONS) { o[s.id] = {}; for (const f of s.fields) o[s.id][f[0]] = Array.isArray(f[3]) ? f[3].slice() : f[3]; }
  o.ranges = {}; o.paint = {};
  return o;
}
// Defaults + whatever the file holds (wrong types / unknown keys dropped; numbers kept as typed, no clamping).
function merge(src) {
  const o = defaults(); if (!src || typeof src !== 'object') return o;
  for (const s of SECTIONS) { const v = src[s.id]; if (!v || typeof v !== 'object') continue;
    for (const f of s.fields) { const x = v[f[0]];
      if (f[2] === 'bool' && typeof x === 'boolean') o[s.id][f[0]] = x;
      else if (f[2] === 'num' && typeof x === 'number' && isFinite(x)) o[s.id][f[0]] = x;
      else if (f[2] === 'list' && Array.isArray(x)) o[s.id][f[0]] = x.filter(k => f[4].includes(k));
      else if (f[2] === 'pick' && typeof x === 'string' && f[4].some(p => p[0] === x)) o[s.id][f[0]] = x; } }   // pick: one of [value, label] (Impact FX, js/impact3d.js)
  o.ranges = mergeRanges(src.ranges); o.paint = mergePaint(src.paint);
  return o;
}
/* Asset painter (js/worldpaint.js, Daniel 2026-12-25): paint = {p1: [dab, ...], p2, p3}, one list per planet of the
   planet system, in painting order. A dab = {a: asset id, u: [x, y, z] spot (planet space), r: brush radius m, h: height m,
   s: size %, y: turn (rad), z: seed, k: stroke, n: count} + the keys below; only those, numbers finite. */
const PAINT_KEYS = ['r', 'h', 's', 'y', 'z', 'k', 'n', 'c', 'g', 'w', 'l', 'b', 't', 'e', 'v', 'o', 'cl'];   // + caves (c, g), pools (w, l, b), covers (t, e), poured water (v), shaped land on one side only (o), a pool's own colour (cl)
const PAINT_WORDS = ['f', 'p', 'q', 'm'];   // brush shape, sides, source of running water, what a cover is made of
function mergePaint(src) { const o = {}; if (!src || typeof src !== 'object') return o;
  for (const p of ['p1', 'p2', 'p3']) { const L = src[p]; if (!Array.isArray(L)) continue; const out = [];
    for (const d of L) { if (!d || typeof d.a !== 'string' || !Array.isArray(d.u) || d.u.length !== 3 || !d.u.every(x => typeof x === 'number' && isFinite(x))) continue;
      const q = {a: d.a, u: d.u.slice()}; for (const k of PAINT_KEYS) if (typeof d[k] === 'number' && isFinite(d[k])) q[k] = d[k]; for (const k of PAINT_WORDS) if (typeof d[k] === 'string' && /^\w{1,16}$/.test(d[k])) q[k] = d[k]; out.push(q); }
    if (out.length) o[p] = out; }
  return o; }

/* ------------------------------------------------------------------ ranges (Daniel 2026-12-25)
   "The world generator is a randomly generated world, so put a range in which it can generate from": any number setting
   of a section that shapes the planet (RANGE_SECTIONS) can carry a min / max per planet of the planet system. Stored
   beside the plain values, so the field tuples and old files are unchanged:
     ranges: {p1: {terrain: {mountain_height_m: [10, 50]}}, p2: {...}, p3: {...}}
   Planet 2 / 3 without a range of their own use Planet 1's (as they already share every plain value); no range at all =
   the plain value, so a saved world looks exactly as before until a range is set. Typed numbers are kept as typed (no
   clamping to the slider). rollCfg() makes the copy a World builds from: every ranged number picked at random between
   its min and max (snapped to the field's step), from its own random numbers (seed, planet, section, key), so the
   world's other random draws, and so its layout, are untouched. WHEN it rolls = the seed it is given (World: the world
   seed, so a fixed seed always gives the same picks and seed 0 new picks every fight; opts.rollSeed changes that).
   Not ranged: the World seed, and the sections that are game rules for the whole system rather than what a planet is
   (planet system, gravity, FX and the world, cleaves, Impact FX). */
const RANGE_SKIP = {planet: ['seed']};
const RANGE_RULES = ['system', 'gravity', 'fxworld', 'cleaves', 'impactfx'];
const rangeSection = id => !RANGE_RULES.includes(id) && !/^ifx_/.test(id);
function rangeField(sid, key) {
  if (!rangeSection(sid) || (RANGE_SKIP[sid] || []).includes(key)) return null;
  const s = SECTIONS.find(q => q.id === sid), f = s && s.fields.find(q => q[0] === key); return f && f[2] === 'num' ? f : null; }
function mergeRanges(src) { const o = {}; if (!src || typeof src !== 'object') return o;
  for (const p of ['p1', 'p2', 'p3']) { const P = src[p]; if (!P || typeof P !== 'object') continue;
    for (const sid in P) { const S = P[sid]; if (!S || typeof S !== 'object') continue;
      for (const k in S) { const r = S[k]; if (!rangeField(sid, k) || !Array.isArray(r) || r.length !== 2 || !r.every(x => typeof x === 'number' && isFinite(x))) continue;
        ((o[p] = o[p] || {})[sid] = o[p][sid] || {})[k] = [Math.min(r[0], r[1]), Math.max(r[0], r[1])]; } } }
  return o; }
// the range planet n (1-3) uses for a setting: its own, else Planet 1's, else null. own = only its own.
function rangeOf(cfg, n, sid, key, own) { const R = cfg && cfg.ranges; if (!R) return null;
  const get = p => R[p] && R[p][sid] && R[p][sid][key] || null;
  return get('p' + n) || (own || n === 1 ? null : get('p1')); }
function hashStr(h, s) { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function rollOne(f, r, seed, n, sid) { const lo = Math.min(r[0], r[1]), hi = Math.max(r[0], r[1]); if (!(hi > lo)) return lo;
  const r01 = rngOf(hashStr(hashStr((seed >>> 0) ^ 0x9e3779b9, 'p' + n + '.' + sid + '.'), f[0]))(), st = f[6];
  if (!(st > 0)) return lo + r01 * (hi - lo);
  const steps = Math.floor((hi - lo) / st + 1e-9);   // every step from lo to hi equally likely (ends included)
  return Math.min(hi, +(lo + Math.floor(r01 * (steps + 1)) * st).toFixed(6)); }
// a copy of cfg with every number that has a range (for planet n) picked from it. cfg.rolled = {'section.key': value}.
function rollCfg(cfg, n, seed) { n = n || 1; const R = cfg && cfg.ranges; if (!R || !Object.keys(R).length) return cfg;
  const o = Object.assign({}, cfg), rolled = {};
  for (const s of SECTIONS) { if (!cfg[s.id] || !rangeSection(s.id)) continue; let sec = null;
    for (const f of s.fields) { const r = rangeField(s.id, f[0]) && rangeOf(cfg, n, s.id, f[0]); if (!r) continue;
      if (!sec) sec = o[s.id] = Object.assign({}, cfg[s.id]);
      sec[f[0]] = rolled[s.id + '.' + f[0]] = rollOne(f, r, seed, n, s.id); } }
  o.rolled = rolled; o.planetNo = n; return o; }

/* ------------------------------------------------------------------ the bend (vertex shader) */
const BEND = {x: 0, y: 0, z: 0, w: 0};   // x / z = anchor (scene units), w = planet radius (0 = flat, no bend)
function installBend() {
  if (THREE.__pbBend) return; THREE.__pbBend = true;
  const C = THREE.ShaderChunk;
  C.logdepthbuf_pars_vertex = C.logdepthbuf_pars_vertex + `
uniform vec4 pbBend;
vec3 pbBendP(vec3 p) {
  vec2 d = p.xz - pbBend.xz; float r = length(d); if (r < 1e-5) return p;
  float R = pbBend.w, th = r / R, rr = R + p.y; vec2 dir = d / r;
  return vec3(pbBend.x + dir.x * sin(th) * rr, cos(th) * rr - R, pbBend.z + dir.y * sin(th) * rr);
}`;
  C.project_vertex = `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
#ifndef PB_NOBEND
if (pbBend.w > 0.0) { vec4 pbW = modelMatrix * mvPosition; pbW.xyz = pbBendP(pbW.xyz); mvPosition = viewMatrix * pbW; }
else mvPosition = modelViewMatrix * mvPosition;
#else
mvPosition = modelViewMatrix * mvPosition;
#endif
gl_Position = projectionMatrix * mvPosition;`;
  // one shared value object: UniformsUtils.clone copies plain objects by reference, so every material sees it
  for (const k in THREE.ShaderLib) { const s = THREE.ShaderLib[k]; if (s && s.uniforms) s.uniforms.pbBend = {value: BEND}; }
}
// The same bend in JS (camera, HUD labels): scene point v (flat) -> where it is drawn. Returns a new vector.
function bendV(v) {
  if (!(BEND.w > 0)) return v.clone();
  const dx = v.x - BEND.x, dz = v.z - BEND.z, r = Math.hypot(dx, dz); if (r < 1e-5) return v.clone();
  const R = BEND.w, th = r / R, rr = R + v.y;
  return new THREE.Vector3(BEND.x + dx / r * Math.sin(th) * rr, Math.cos(th) * rr - R, BEND.z + dz / r * Math.sin(th) * rr);
}

/* ------------------------------------------------------------------ looks (palettes) */
const PAL = {
  meadow: {deep: 0x2f6a58, peak: 0xf2f5fa, ground: [0x4f8f3e, 0x6aa84a, 0x3b7134], dirt: 0x7a5c3a, rock: [0x8a8c98, 0x6c6f7d], grass: [0x7cc957, 0x5aa845], leaf: [0x3f9a4a, 0x2f7d3f, 0x7fb84a], trunk: 0x5a3d26, crystal: [0x7fe3ff, 0xa58bff], sky: [0x2b62b8, 0xa8d6f5], fog: 0xb4d4ec, neb: [0xffffff, 0xbfe0ff], ring: 0xdfe8f5, cloud: 0xffffff, moon: [0xf2f0e6, 0xd9d4c6], water: 0x2f8fd0, foam: 0xe8f6ff},
  dusk: {deep: 0x0d1130, peak: 0x8e96d8, ground: [0x1a2148, 0x232c5c, 0x141a3a], dirt: 0x2c2552, rock: [0x2f3668, 0x242a52], grass: [0x3b4d8f, 0x4a3f8f], leaf: [0x3a3f8a, 0x2c3170, 0x5a4aa0], trunk: 0x1c1838, crystal: [0x9a7aff, 0x5fd0ff], sky: [0x0a0d24, 0x3a2f6a], fog: 0x1c1f44, neb: [0x7a4ad0, 0x3a6ad0], ring: 0x8a86c8, cloud: 0x8a86c8, moon: [0xe8e4ff, 0xb8b0e8], water: 0x2a3a8a, foam: 0x9fb0ff},
  moon: {deep: 0x55575e, peak: 0xd8dae0, ground: [0x8d8f96, 0x9fa1a8, 0x76787f], dirt: 0x5e6068, rock: [0x6e7079, 0x55575f], grass: [0x9a9ca4, 0x85878f], leaf: [0x7d7f88, 0x6a6c75, 0x92949c], trunk: 0x4a4c53, crystal: [0xcfe8ff, 0xffffff], sky: [0x02030a, 0x1a1c2a], fog: 0x14151f, neb: [0x40508a, 0x8a5070], ring: 0xb8b8c0, cloud: 0x9a9aa4, moon: [0x6aa0ff, 0xffa060], water: 0x3a4a66, foam: 0xc8d4e8},
  crystal: {deep: 0x24184a, peak: 0xd8c8ff, ground: [0x3b2a6a, 0x4d3a8a, 0x2c2054], dirt: 0x5a3f8f, rock: [0x5c4a9a, 0x463a7a], grass: [0x8a6aff, 0x5fd0e0], leaf: [0x6a5aff, 0x40c0e0, 0xb070ff], trunk: 0x2c2054, crystal: [0x70f0ff, 0xff7af0, 0xb0a0ff], sky: [0x120a30, 0x6a3fa0], fog: 0x40306a, neb: [0xff60d0, 0x60c0ff], ring: 0xc0a0ff, cloud: 0xd0c0ff, moon: [0xffd0f8, 0xc0f0ff], water: 0x5a8aff, foam: 0xf0d8ff},
  lava: {deep: 0xff5a10, peak: 0x5a3a34, ground: [0x2a1a1a, 0x3a2220, 0x1c1212], dirt: 0x6a2a10, rock: [0x3a2a28, 0x2a1e1c], grass: [0xff6a1a, 0x9a3a10], leaf: [0x5a2a1a, 0x3a1c14, 0xff7a2a], trunk: 0x1a1010, crystal: [0xff8a2a, 0xffd04a], sky: [0x1a0606, 0x8a2a10], fog: 0x4a1a10, neb: [0xff4a1a, 0xffa040], ring: 0xff9a5a, cloud: 0x5a4a48, moon: [0xffc080, 0xff7040], water: 0xff6a1a, foam: 0xffe07a},
  ice: {deep: 0x8fb8dc, peak: 0xffffff, ground: [0xdde8f2, 0xc4d8ea, 0xeef4fa], dirt: 0x9ab8d4, rock: [0xa8c4dc, 0x86a6c4], grass: [0xffffff, 0xcfe4f4], leaf: [0xbfe0f0, 0x9cc8e4, 0xe8f6ff], trunk: 0x6a7f94, crystal: [0x9fe8ff, 0xd0f4ff], sky: [0x3a6aa8, 0xcfe6f8], fog: 0xdcecf8, neb: [0xa0e0ff, 0xffffff], ring: 0xe8f4ff, cloud: 0xffffff, moon: [0xffffff, 0xd8e8ff], water: 0x6ac8f0, foam: 0xffffff},
  desert: {deep: 0xa86e3a, peak: 0xf4dcb0, ground: [0xd9a860, 0xe4b874, 0xc6924c], dirt: 0xa8703a, rock: [0xb07a4a, 0x8f5f38], grass: [0xa8a040, 0xc0b060], leaf: [0x6f8f3a, 0x5a7a30, 0x9aa848], trunk: 0x6a4a2a, crystal: [0x60e0d0, 0xffe080], sky: [0x3a7ac8, 0xf0d8a8], fog: 0xf0d8b0, neb: [0xffd0a0, 0xffffff], ring: 0xf0e0c0, cloud: 0xffffff, moon: [0xfff4e0, 0xe8d8c0], water: 0x2aa0c0, foam: 0xf4fff8}
};

/* ------------------------------------------------------------------ helpers */
function rngOf(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const UP = new THREE.Vector3(0, 1, 0);
function gradMap() { const d = new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; }
const NB = {PB_NOBEND: ''};
const PASSES = [0, 2, 1, 3];
/* Shaped land (the Asset painter's Land depth and Water brushes, Daniel 2026-12-26 "land depth (including different
   shaped brushes)", "water + depth"): a PAINTED blob whose shape value is 10 or more has a plan shape and a side
   profile: sh = 10 + shape * 3 + profile + turn / 2 pi (the fraction). Shapes (SHAPES): round, square, hexagon, star,
   ring, natural (a wobbly edge); profiles (PROFILES): soft (rounded), flat (steep walls, flat top / floor), cone. Every
   shape fits inside the blob's radius. Generated blobs keep 1..1.5, so old worlds are untouched. Returns the height
   share 0..1 at unit vector n (0 outside). */
const SHAPES = ['round', 'square', 'hexagon', 'star', 'ring', 'natural'], PROFILES = ['soft', 'flat', 'cone'], ONE_SIDE = 100;
function shapedE(nx, ny, nz, cx, cy, cz, rad, sh, R) {
  // out of reach = 0 at once: this runs for every painted mark on every ground height asked. Every shape fits inside rad,
  // measured on the blob's tangent plane (rad / R = the sine of the angle). The far half of the planet lies over the same
  // plane, so a mark also shaped the exact opposite side of the planet; marks painted since 2026-12-27 (dab key o,
  // sh + ONE_SIDE) don't. Older ones keep their copy: Mr D built on one (the seabed of Ocean Caverns)
  const dot = nx * cx + ny * cy + nz * cz; if ((1 - dot * dot) * R * R >= rad * rad * 1.0001 + R * R * 1e-6) return 0;   // + the rounding of the stored spots
  if (sh >= ONE_SIDE) { if (dot <= 0) return 0; sh -= ONE_SIDE; }
  const f = Math.floor(sh), code = f - 10, shape = Math.floor(code / 3), prof = code - shape * 3, ang = (sh - f) * Math.PI * 2;
  // the blob's own tangent frame: t1 = a x c (a = +Y, or +X near the poles), t2 = c x t1
  const ax = Math.abs(cy) < .9 ? 0 : 1, ay = 1 - ax; let t1x = ay * cz, t1y = -ax * cz, t1z = ax * cy - ay * cx; const l1 = Math.hypot(t1x, t1y, t1z) || 1; t1x /= l1; t1y /= l1; t1z /= l1;
  const t2x = cy * t1z - cz * t1y, t2y = cz * t1x - cx * t1z, t2z = cx * t1y - cy * t1x, dx = nx - cx, dy = ny - cy, dz = nz - cz;
  const x0 = (dx * t1x + dy * t1y + dz * t1z) * R, z0 = (dx * t2x + dy * t2y + dz * t2z) * R, ca = Math.cos(ang), sa = Math.sin(ang), x = x0 * ca + z0 * sa, z = z0 * ca - x0 * sa, d = Math.hypot(x, z);
  let q;   // 0 in the middle .. 1 on the edge
  if (shape === 1) q = Math.max(Math.abs(x), Math.abs(z)) / (rad * Math.SQRT1_2);
  else if (shape === 2) { const A = rad * .866; q = Math.max(Math.abs(x), Math.abs(x * .5 + z * .866), Math.abs(x * .5 - z * .866)) / A; }
  else if (shape === 3) { const t = Math.atan2(z, x); q = d / (rad * (.42 + .58 * Math.pow(Math.abs(Math.cos(t * 2.5)), 1.6))); }
  else if (shape === 4) q = Math.abs(d - rad * .68) / (rad * .32);
  else if (shape === 5) { const t = Math.atan2(z, x); q = d / (rad * (.78 + .13 * Math.sin(t * 3 + 1.3 + ang * 5) + .09 * Math.sin(t * 5 + ang * 11))); }
  else q = d / rad;
  if (!(q < 1)) return 0; const k = 1 - q;
  if (prof === 1) { const m = Math.min(1, k / .22); return m * m * (3 - 2 * m); }
  if (prof === 2) return k;
  return k * k * (3 - 2 * k); }
const WP = () => typeof WorldPaint !== 'undefined' ? WorldPaint : null;   // js/worldpaint.js: the Asset painter's painted land, regions and things (optional)   // terrain strip modes in order: add (ridges), flatten, carve (gorges), cave carve
const RG = typeof Regions !== 'undefined' ? Regions : null;   // js/regions.js (load it before this file)
// water (see _planWater): ring waves per body, spray drops at once, metres per game px (a fighter = 1.8 m = 88 px)
const WRIP = 24, DROPS = 420, PXM = 1.8 / 88;
// water surface: unit-sphere vertex pushed out / in by the ring waves (+ a slow swell); vW = the height, for the cel bands
const WATER_VS = `vec3 pn = normalize(position); float wd = 0.0;
for (int i = 0; i < ${WRIP}; i++) { vec4 a = wRip[i]; vec4 b = wRipB[i]; float age = wT - a.w;
  if (b.z <= 0.0 || age < 0.0 || age > b.z) continue;
  float d = acos(clamp(dot(pn, a.xyz), -1.0, 1.0)) * wR; float x = d - age * b.y;
  float env = exp(-x * x / (b.w * b.w * 1.2)) * (1.0 - age / b.z) / (1.0 + d * 0.22);
  wd += b.x * env * cos(x * 6.2831853 / b.w); }
wd += 0.022 * sin(dot(pn, vec3(0.8, 0.36, 0.48)) * wR * 1.6 + wT * 1.6) + 0.018 * sin(dot(pn, vec3(-0.3, 0.75, 0.59)) * wR * 2.1 - wT * 1.25);
vW = wd;
vec3 transformed = pn * (1.0 + wd / wR);`;
// crests go to foam, troughs darken (toon bands, no extra lights)
const WATER_FS = `diffuseColor.rgb = mix(diffuseColor.rgb, wFoam, smoothstep(0.06, 0.13, vW));
diffuseColor.rgb *= 1.0 - 0.25 * smoothstep(0.05, 0.14, -vW);
diffuseColor.a = mix(diffuseColor.a, 1.0, smoothstep(0.06, 0.13, vW));`;
const num0 = (v, d) => { v = +v; return isFinite(v) ? v : d; };
// built-in materials only take defines after construction (it is not a constructor option)
function nb(m) { m.defines = Object.assign({}, m.defines || {}, NB); return m; }

/* ------------------------------------------------------------------ the world */
class World {
  // scene: THREE.Scene. cfg: merged settings. opts: {seed, studio}
  constructor(scene, cfg, opts) {
    opts = opts || {}; this.scene = scene; this.studio = !!opts.studio;
    // sat = a satellite planet of the planet system (v3/js/space3d.js): no sky / motes of its own, never writes the bend
    // (space3d.js places its root); radius / look may be given (opts.radius, opts.look)
    this.sat = !!opts.sat; this.coverTris = opts.coverTris || 0;   // coverTris: heaviest ground-cover piece allowed (0 = the kit budget; the Wild world's big planets need light ones)
    this.seed = opts.seed || cfg.planet.seed || ((Math.random() * 1e9) | 0); this.rnd = rngOf(this.seed);
    // ranges: this planet's own picks (opts.planet = 1-3 of the planet system); this.cfg is what every part reads
    this.planetNo = opts.planet || 1; this.cfg = cfg = rollCfg(cfg, this.planetNo, opts.rollSeed != null ? opts.rollSeed : this.seed);
    const P = cfg.planet; this.R = Math.max(2, opts.radius || P.radius_m);
    const looks = (P.looks && P.looks.length ? P.looks : LOOKS); this.lookName = looks[(this.rnd() * looks.length) | 0]; if (opts.look && PAL[opts.look]) this.lookName = opts.look; this.pal = PAL[this.lookName] || PAL.dusk;
    this.Q = new THREE.Quaternion(); this.A = new THREE.Vector3();   // planet roll, anchor (scene units, flat)
    this.time = 0; this.items = []; this.solids = []; this.marks = []; this.debris = []; this.grows = []; this.cover = []; this.slices = [];
    this.grad = gradMap(); this.mats = {}; this.geos = [];
    this.inkMat = nb(new THREE.MeshBasicMaterial({color: 0x04050b, side: THREE.BackSide}));
    this.root = new THREE.Group(); this.root.name = 'pb_planet'; scene.add(this.root);   // rolls with Q
    this.sky = new THREE.Group(); this.sky.name = 'pb_sky'; scene.add(this.sky);          // follows the camera
    this.area = 4 * Math.PI * this.R * this.R;
    this._pickTheme(opts);
    this._buildTerrain();
    // Asset painter (js/worldpaint.js): the generator places its things on the world AS GENERATED (painted land, lakes and
    // regions left out, the water planned without them: same random numbers), so painting never moves them;
    // worldpaint.js build() then seats them on the painted ground, clears them out of painted lakes / regions and adds
    // the painted things
    const allR = this.regions, painted = !!(this.pOrd || (allR && allR.some(g => g.painted)) || this.tValleys.some(v => v.painted) || this.cvN || (typeof Fill3D !== 'undefined' && Fill3D.has(this)));
    let genW = null;
    if (painted) { const tv = this.tValleys; this._noPaint = true; this.tValleys = tv.filter(v => !v.painted); this._planWater(); genW = [this.waters, this.waterOn, this.drops, this.wTime];
      this.tValleys = tv; this._noPaint = false; }
    this._planWater(); this._buildGround();
    let fullW = null;
    if (painted) { const genR = (allR || []).filter(g => !g.painted); this.regions = genR.length || (this.cfg.regions && this.cfg.regions.enabled) ? genR : null; this._noPaint = true;
      fullW = [this.waters, this.waterOn, this.drops, this.wTime]; [this.waters, this.waterOn, this.drops, this.wTime] = genW; }
    this._buildRegions(); this.place = typeof Placement !== 'undefined' ? Placement.plan(this) : null; this._buildSky(); this._buildAtmos(); this._buildCover();
    this._buildKitBuilds(); this._buildPillars(); this._buildScenery();
    if (painted) { this._noPaint = false; this.regions = allR; this._genWaters = genW[0]; [this.waters, this.waterOn, this.drops, this.wTime] = fullW; }
    this._buildWater();
    if (WP()) WP().build(this, painted);   // the Asset painter's regions, things + ground cover, and its erasing
    if (this.cvN) Cave3D.finish(this);   // painted caves and tunnels (js/cave3d.js)
    if (this.place) Placement.finish(this); this._place();
    if (typeof Flow3D !== 'undefined') Flow3D.build(this);   // running water (js/flow3d.js)
    if (typeof Growth3D !== 'undefined') Growth3D.build(this);   // painted moss and vines (js/growth3d.js): last, over all that stands
  }
  /* Environment kit theme (v3/js/envkits.js, Doodo 2026-12-13: one full theme per planet). opts.theme = given by the planet
     system (space3d.js), else the Planet 1 setting; 'random' = one not in opts.usedThemes. kitsOn only once the theme's
     art is loaded: until then the hand-made shapes are used and kitWait asks the host to rebuild (EnvKits.onLoad). */
  _pickTheme(opts) {
    this.theme = null; this.kitsOn = false; this.kitWait = false; const KC = this.cfg.kits;
    if (!KC || !KC.enabled || typeof EnvKits === 'undefined') return;
    let t = opts.theme || KC.planet1;
    if (!EnvKits.THEMES[t]) { const ids = EnvKits.THEME_IDS, used = opts.usedThemes || [], free = ids.filter(i => !used.includes(i)), L = free.length ? free : ids;
      t = L[(rngOf(this.seed ^ 0x5bd1e995)() * L.length) | 0]; }
    this.theme = t; this.kitsOn = EnvKits.ready(t);
    if (!this.kitsOn && EnvKits.wanted(t)) { this.kitWait = true; EnvKits.load([t]); } }
  // a kit piece of this world's theme (null = use the hand-made shape): key / sub in EnvKits.THEMES, s = size factor
  kit(key, sub, s) { if (!this.kitsOn) return null; return EnvKits.make(this, this.theme, key, sub, s); }
  kitTheme() { return this.kitsOn ? EnvKits.THEMES[this.theme] : null; }
  // Regions (js/regions.js): lay out the towns, farms, swamps, deserts and caves (their art kits load first if missing:
  // kitWait makes the host rebuild once they are in)
  _buildRegions() { if (!this.regions || !this.regions.length) return;
    if (typeof EnvKits !== 'undefined') { const miss = (RG.kitsOf ? RG.kitsOf(this.regions) : RG.kitsFor(this.cfg, this.theme)).filter(k => EnvKits.state(k) == null || EnvKits.state(k) === 0);
      if (miss.length) { this.kitWait = true; EnvKits.loadKits(miss); } }
    RG.build(this); }
  // may a loose thing of this kind stand at u? (Regions keep their own ground: no stray rocks on roads, no trees in sand)
  regionOk(kind, u) { return !this.regions || !this.regions.length || this.rnd() < RG.allow(this, kind, u); }
  nbMat(m) { return nb(m); }
  // the ground height with the caves left out (the mountain over a cavern = its rock roof)
  hNoCave(u) { this._noCave = true; const h = this.hU(u); this._noCave = false; return h; }
  // ---------------------------------------------------------------- materials
  toon(c, extra) { const k = 't' + c + (extra ? JSON.stringify(extra) : ''); if (!this.mats[k]) this.mats[k] = nb(new THREE.MeshToonMaterial(Object.assign({color: c, gradientMap: this.grad}, extra || {}))); return this.mats[k]; }
  basic(c, extra) { const k = 'b' + c + (extra ? JSON.stringify(extra) : ''); if (!this.mats[k]) this.mats[k] = nb(new THREE.MeshBasicMaterial(Object.assign({color: c}, extra || {}))); return this.mats[k]; }
  inked(geo, mat, s) { this.geos.push(geo); const a = new THREE.Mesh(geo, mat); const b = new THREE.Mesh(geo, this.inkMat); b.scale.setScalar(s || 1.06); a.add(b); return a; }
  pick(arr) { return arr[(this.rnd() * arr.length) | 0]; }
  r(a, b) { return a + this.rnd() * (b - a); }
  // ---------------------------------------------------------------- planet space helpers
  randU() { const z = this.r(-1, 1), a = this.r(0, Math.PI * 2), s = Math.sqrt(1 - z * z); return new THREE.Vector3(Math.cos(a) * s, z, Math.sin(a) * s); }
  // u far enough from the start spot (top, u = +Y at fight start) and from other solids
  freeU(rad, tries, kind) { if (this.place && kind) { const pu = Placement.spot(this, kind, rad); if (pu !== undefined) return pu; }   // purposeful placement (js/placement.js)
    const clear = this.cfg.planet.start_clear_m / this.R, z = kind && this.zonesOn;
    for (let i = 0; i < (tries || 30) * (z ? 3 : 1); i++) { const u = this.randU(); if (Math.acos(Math.min(1, u.y)) < clear + rad / this.R) continue;
      if (this.solids.some(s => s.u.angleTo(u) * this.R < s.r + rad + 0.6)) continue; if (this.steepU(u, rad)) continue; if (this.wetU(u)) continue;
      if (z && !this.wants(kind, u)) continue; if (!this.regionOk(kind || 'thing', u)) continue; return u; }
    return null; }
  // Landscape zones (js/landscape.js): does a thing of this kind want to stand at u? (always yes with zones off)
  wants(kind, u) { return !this.zonesOn || this.rnd() < LS.want(kind, LS.zone(this, u)); }
  // orient obj so its +Y is u, random spin, base lifted
  orient(obj, u, lift, spin, foot) { obj.position.copy(u).multiplyScalar(this.R + (foot ? this.hBase(u, foot) : this.hU(u)) + (lift || 0)); obj.quaternion.setFromUnitVectors(UP, u);
    if (spin !== 0) obj.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin == null ? this.r(0, Math.PI * 2) : spin)); }
  // planet space u -> spot on the flat sim plane, scene units {x, z} (valid near the anchor)
  flatOf(u) { const v = u.clone().applyQuaternion(this.Q); const th = Math.acos(Math.max(-1, Math.min(1, v.y))), h = Math.hypot(v.x, v.z);
    if (h < 1e-6) return {x: this.A.x, z: this.A.z, th}; return {x: this.A.x + v.x / h * th * this.R, z: this.A.z + v.z / h * th * this.R, th}; }
  // flat scene spot -> planet space unit vector
  surfaceU(x, z) { const dx = x - this.A.x, dz = z - this.A.z, d = Math.hypot(dx, dz), th = d / this.R;
    const v = d < 1e-6 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(dx / d * Math.sin(th), Math.cos(th), dz / d * Math.sin(th));
    return v.applyQuaternion(this.Q.clone().invert()); }
  // flat direction (dx, dz) at spot u -> planet-space tangent
  tangentAt(u, dx, dz) { const w = new THREE.Vector3(dx, 0, dz).applyQuaternion(this.Q.clone().invert()); w.addScaledVector(u, -w.dot(u)); return w.lengthSq() > 1e-9 ? w.normalize() : null; }
  /* ---------------------------------------------------------------- terrain: mountains, valleys, layers (Daniel 2026-12-02)
     Ground height h (m, + up) over the round globe, made of blobs: each mountain = a main peak + 2-3 shoulders, each valley =
     2-3 sunk blobs in a line, plus small hills / dips. Summed, flattened round the start spot (flat_start_m), then cut into
     layers (terraces): each layer_m band is a flat ledge for cliff_pct % of it and a cliff face up to the next one.
     Planet things stand on it (orient), the ground mesh is displaced by it, and the game reads it on the flat sim plane
     (hFlat: renderer.js VA / V lift everything drawn by it, planet.js walks fighters / shots over it).
     Feature table: 6 floats each (centre x y z, radius m, height m, sharpness); tp = planet space, ts = turned by Q
     (scene frame, updated in _place) so the flat-plane lookup needs no quaternion per call. */
  _buildTerrain() {
    const T = this.cfg.terrain, P = this.cfg.planet, Wt = this.cfg.water, R = this.R; this.terrOn = false; this.tn = 0; this.gn = 0; this.tValleys = []; this.tIsl = null;
    if (!P.enabled) return;
    // Water "Dry start island" (Daniel 2026-12-06): the sea over the start spot -> the start ground is lifted just above it
    const isl = Wt && Wt.enabled && Wt.sea && Wt.start_island && Wt.sea_level_m > -.3 ? Wt.sea_level_m + .45 : null;
    const tOn = !!(T && T.enabled);
    if (!tOn && isl == null) return;
    const f = [], rnd = rngOf(this.seed * 7 + 13), r = (a, b) => a + rnd() * (b - a);
    // Regions (js/regions.js): planned last, with their own random numbers; ops = null without terrain (no ground shaping)
    const sm = [], RC = this.cfg.regions; this.regions = null;
    const planRegions = ops => { if (!RG || !RC) return; const nop = () => false;
      const K = {R, G: RC, theme: this.theme, flat: Math.max(0, T.flat_start_m), rng: rngOf(this.seed * 23 + 7), terrain: !!ops,
        add: ops ? ops.add : nop, strip: ops ? ops.strip : nop, along: ops ? ops.along : null, mC: ops ? ops.mC : [], vC: ops && ops.vC || [], beyond: ops ? ops.beyond : null, T,
        smooth: (c, rad) => { if (ops) sm.push(c.x, c.y, c.z, rad); },
        lake: (c, rad, o) => { const v = [{c: c.clone(), r: rad}]; Object.assign(v, o || {}); this.tValleys.push(v); }};
      this.regions = RC.enabled ? RG.plan(K) : [];
      this.tSm0 = sm.length / 4;   // smooth zones the generator made (the painted ones follow)
      // the Asset painter, in painting order: land shapes and whole regions (towns, farms, swamps, deserts, caves)
      if (WP() && RG.planAt) WP().terrain(this, Object.assign({}, K, ops ? {add: addP, strip: stripP} : {},
        {lake: (c, rad, o) => { const v = [{c: c.clone(), r: rad}]; Object.assign(v, o || {}, {painted: true}); this.tValleys.push(v); }}));
      if (!RC.enabled && !this.regions.length) this.regions = null; };
    const randU = () => { const z = r(-1, 1), a = r(0, Math.PI * 2), q = Math.sqrt(1 - z * z); return new THREE.Vector3(Math.cos(a) * q, z, Math.sin(a) * q); };
    const flat = Math.max(0, T.flat_start_m);
    const away = (c, d) => { const t = new THREE.Vector3(r(-1, 1), r(-1, 1), r(-1, 1)); t.addScaledVector(c, -t.dot(c)); if (t.lengthSq() < 1e-6) t.set(1, 0, 0).addScaledVector(c, -c.x);
      t.normalize(); return c.clone().applyAxisAngle(new THREE.Vector3().crossVectors(c, t).normalize(), d / R).normalize(); };
    const spot = rad => { for (let k = 0; k < 40; k++) { const c = randU(); if (Math.acos(Math.min(1, c.y)) * R >= flat + rad * .5) return c; } return null; };
    const add = (c, rad, H, sh) => { if (f.length < 520 * 6 && rad > .2 && Math.abs(H) > 1e-3) { f.push(c.x, c.y, c.z, rad, H, sh); return true; } return false; };
    // the Asset painter's land (js/worldpaint.js): own tables, applied AFTER the start clearing is flattened, so what is
    // painted on the start spot stays (pf blobs, pg strips; same layouts as f / g)
    // pord = the order they were painted in ([0 blob / 1 strip, index] pairs): a later dab works on what is under it (a
    // mountain painted over a plateau stands on it, a plateau painted over a mountain levels it)
    const pf = [], pg = [], pord = [];
    this.paintCap = false;
    const addP = (c, rad, H, sh) => { if (pf.length >= 900 * 6) this.paintCap = true; if (pf.length < 900 * 6 && rad > .2 && Math.abs(H) > 1e-3) { pord.push(0, pf.length / 6); pf.push(c.x, c.y, c.z, rad, H, sh); return true; } return false; };
    const stripP = (a, b, w, hA, hB, mode) => { const n = Math.max(1, Math.ceil(a.angleTo(b) / .25));
      if (pg.length + n * 10 > 1500 * 10) this.paintCap = true;
      for (let k = 0; k < n && pg.length < 1500 * 10; k++) { const p0 = a.clone().lerp(b, k / n).normalize(), p1 = a.clone().lerp(b, (k + 1) / n).normalize();
        pord.push(1, pg.length / 10); pg.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, w, hA + (hB - hA) * k / n, hA + (hB - hA) * (k + 1) / n, mode); } };
    // each valley's blobs are kept (Water: lakes fill some of them)
    let vb = null; const addV = (c, rad, H) => { if (add(c, rad, H, 1)) vb.push({c: c.clone(), r: rad}); };
    if (tOn) {
    // Landforms (Daniel 2026-12-13): mountain form / placement / height spread, gorges, rounded hills. The classic forms
    // draw the random numbers in the same order as before, so old worlds come out the same.
    const MF = T.mountain_form || 'peaks', PL = T.mountain_place || 'scatter', VAR = (T.mountain_var_pct == null ? 30 : T.mountain_var_pct) / 100;
    const nM = Math.round(T.mountains), mC = [], vC = [];   // mountains / valleys, for the gorges and the landscape composer
    // the point d m from c along direction angle a (round c's own tangent frame), or along the great circle from b through c
    const frame = c => { const t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(); return [t1, new THREE.Vector3().crossVectors(c, t1)]; };
    const along = (c, a, d) => { const [t1, t2] = frame(c), dir = t1.multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a));
      return c.clone().applyAxisAngle(new THREE.Vector3().crossVectors(c, dir).normalize(), d / R).normalize(); };
    const beyond = (b, c, d) => { const ax = new THREE.Vector3().crossVectors(b, c); if (ax.lengthSq() < 1e-10) return along(c, r(0, 6.28), d); return c.clone().applyAxisAngle(ax.normalize(), d / R).normalize(); };
    let ringA = null, ringAt = null;
    const spotM = (rad, i) => { const near = T.mountain_near_m || 0, far = T.mountain_far_m || 0;
      if (PL === 'scatter' && !near && !far) return spot(rad);
      const lo = Math.max(flat + rad * .5, near), hi = Math.max(lo, far > 0 ? Math.min(far, Math.PI * R) : Math.PI * R);
      if (PL === 'ring') { if (ringA == null) ringA = r(0, 6.28); const d = Math.min(hi, Math.max(near, flat + rad * .85) + r(-.1, .1) * rad);
        ringAt = {a: ringA + (i + r(-.2, .2)) / Math.max(1, nM) * Math.PI * 2, d}; return along(new THREE.Vector3(0, 1, 0), ringAt.a, d); }
      const l2 = PL === 'far' ? Math.min(Math.PI * R * .97, Math.max(lo, Math.PI * R * .55)) : lo, h2 = Math.max(l2, hi);
      const cz = Math.cos(l2 / R) - rnd() * (Math.cos(l2 / R) - Math.cos(h2 / R));   // even over the band's area
      return along(new THREE.Vector3(0, 1, 0), r(0, 6.28), Math.acos(Math.max(-1, Math.min(1, cz))) * R); };
    // ridge / carve strips: great-circle pieces (cut short so the straight chord hugs the ground)
    const g = []; const strip = (a, b, w, hA, hB, mode) => { const n = Math.max(1, Math.ceil(a.angleTo(b) / .25));
      for (let k = 0; k < n && g.length < 1100 * 10; k++) { const p0 = a.clone().lerp(b, k / n).normalize(), p1 = a.clone().lerp(b, (k + 1) / n).normalize();
        g.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, w, hA + (hB - hA) * k / n, hA + (hB - hA) * (k + 1) / n, mode); } };
    for (let i = 0; i < nM; i++) { let rad = T.mountain_size_m * r(.7, 1.3), H = T.mountain_height_m * (.95 + (rnd() * 2 - 1) * VAR);
      if (MF === 'massif') { rad = Math.min(Math.max(rad * 1.4, H * 2), R * 1.2); H = Math.min(H, rad * .5); }
      const c = spotM(rad, i); if (!c) continue; mC.push({c, rad, H});
      if (MF === 'massif') {   // skirt + body + summit stacked (sums to H at the top), ridges running down the sides
        add(c, rad, H * .42, 1); add(c, rad * .62, H * .33, 1.1); add(c, rad * .3, H * .25, 1.25);
        const n = 3 + (rnd() * 3 | 0), a0 = r(0, 6.28);
        for (let k = 0; k < n; k++) { const e = along(c, a0 + (k + r(-.3, .3)) / n * Math.PI * 2, rad * r(.8, 1.05)); strip(c, e, rad * r(.14, .2), H * r(.16, .24), 0, 0); }
      } else if (MF === 'range') {   // a chain of peaks, each joined to the last by a ridge
        // (Ring placement: the chain follows the ring, so the ranges wall the arena in)
        const n = 4 + (rnd() * 3 | 0), step = rad * r(.45, .6), ring = PL === 'ring' && ringAt, N0 = new THREE.Vector3(0, 1, 0); let prev = null, prevH = 0, p = c;
        if (ring) p = along(N0, ringAt.a - (n - 1) / 2 * step / Math.max(1, R * Math.sin(ringAt.d / R)), ringAt.d);
        for (let k = 0; k < n; k++) { const hk = H * r(.7, 1) * (k === 0 || k === n - 1 ? .65 : 1), rk = rad * r(.6, .8);
          if (Math.acos(Math.min(1, p.y)) * R > flat + rk * .4) { add(p, rk, hk, r(1, 1.15)); if (prev) strip(prev, p, rk * .55, prevH * .6, hk * .6, 0); prev = p; prevH = hk; }
          if (ring) p = away(along(N0, ringAt.a + (k + 1 - (n - 1) / 2) * step / Math.max(1, R * Math.sin(ringAt.d / R)), ringAt.d), step * r(0, .12));
          else { const nx = prev && prev !== p ? beyond(prev, p, step) : along(p, r(0, 6.28), step); p = away(nx, step * r(0, .3)); }
          if (k === n - 1) mC.push({c: prev || c, rad: rk, H: prevH || hk}); }
      } else {
        add(c, rad, H, r(1.05, 1.35)); const n = 2 + (rnd() * 2 | 0);
        for (let k = 0; k < n; k++) add(away(c, rad * r(.3, .8)), rad * r(.4, .65), H * r(.35, .75), r(1, 1.5)); } }
    if (T.valley_form === 'gorges') {   // channels cut from inside a mountain, through the next one and out to the plain
      for (let i = 0; i < Math.round(T.valleys); i++) { const D = Math.max(.5, T.valley_depth_m * r(.8, 1.2)), w = Math.max(1, T.gorge_width_m) * r(.85, 1.15);
        const m = mC.length ? mC[i % mC.length] : null, hub = m ? m.c : spot(T.valley_size_m); if (!hub) continue; const hr = m ? m.rad : T.valley_size_m;
        const ex = Math.max(1, Math.min(4, Math.round(T.gorge_exits || 1))), a0 = r(0, 6.28);
        const others = mC.filter(o => o !== m && o.c.angleTo(hub) * R < Math.PI * R * .6).sort((p, q) => p.c.angleTo(hub) - q.c.angleTo(hub));
        for (let k = 0; k < ex; k++) { const pts = [hub]; const o = k === 0 ? others[0] : null;
          if (o) { pts.push(o.c); pts.push(beyond(hub, o.c, o.rad + w + 4)); } else pts.push(along(hub, a0 + k / ex * Math.PI * 2 + r(-.4, .4), hr + w + 4 + r(0, 8)));
          // wiggle the legs, then carve: floor -D, ramping up to the plain over the last 35 % (the exit)
          const path = [hub]; for (let j = 1; j < pts.length; j++) { const A = pts[j - 1], B = pts[j], L = A.angleTo(B) * R, n = Math.max(2, Math.ceil(L / 7)), ph = r(0, 6.28);
            const side = new THREE.Vector3().crossVectors(A, B).normalize();
            for (let q = 1; q <= n; q++) { const t = q / n, u = A.clone().lerp(B, t).normalize(); if (q < n && side.lengthSq() > .5) u.addScaledVector(side, Math.sin(t * Math.PI) * Math.sin(t * 7 + ph) * w * .9 / R).normalize(); path.push(u); } }
          let tot = 0; const cum = [0]; for (let j = 1; j < path.length; j++) cum.push(tot += path[j - 1].angleTo(path[j]) * R);
          const fl = d => { const t = tot > 0 ? d / tot : 1; return t < .65 ? -D : -D * (1 - (t - .65) / .35); };
          for (let j = 1; j < path.length; j++) strip(path[j - 1], path[j], w * .5, fl(cum[j - 1]), fl(cum[j]), 1);
          vC.push({c: hub, e: path[Math.max(0, Math.round(path.length * .6) - 1)], rad: w, D}); } }
    } else
    for (let i = 0; i < Math.round(T.valleys); i++) { const rad = T.valley_size_m * r(.7, 1.3), H = -T.valley_depth_m * r(.7, 1.2), c = spot(rad); if (!c) continue;
      vb = []; const n = 2 + (rnd() * 2 | 0); let prev = c, p = away(c, rad * r(.5, .8)); addV(c, rad * r(.6, .9), H * r(.7, 1));   // a line of sunk blobs
      for (let k = 1; k < n; k++) { addV(p, rad * r(.6, .9), H * r(.7, 1)); const nx = p.clone().multiplyScalar(2).sub(prev).normalize(); prev = p; p = away(nx, rad * r(0, .25)); }
      if (vb.length) { this.tValleys.push(vb); vC.push({c: vb[0].c, e: vb[vb.length - 1].c, rad, D: -H}); } }
    if (T.hill_form === 'domes') for (let i = 0; i < Math.round(T.hills); i++) { const rad = Math.max(2, T.hill_size_m || 10) * r(.7, 1.3), H = T.hill_height_m * r(.7, 1.2), c = spot(rad * .6); if (!c) continue;
      for (let k = 0; k < 3; k++) add(k ? away(c, rad * r(0, .07)) : c, rad * (1 - k * .3), H / 3, 1); }   // 3 stacked layers -> a smooth dome
    else for (let i = 0; i < Math.round(T.hills); i++) { const rad = r(4, 9), c = spot(rad * .5); if (!c) continue; add(c, rad, T.hill_height_m * r(.6, 1) * (rnd() < .55 ? 1 : -1), 1); }
    // Landscape composer: links between the mountains, valleys and hills (js/landscape.js); draws its random numbers
    // after everything above, so the classic parts stay where they were
    this.tLinks = null;
    if (T.compose && LS) this.tLinks = LS.compose({R, T, flat, rnd, r, add, strip, along, beyond, away, spot, mC, vC,
      lake: (c, rad) => this.tValleys.push([{c: c.clone(), r: rad}])});
    planRegions({add, strip, along, mC, vC, beyond});
    this.gn0 = g.length / 10; g.push(...pg); this.gn = g.length / 10; this.gp = new Float32Array(g); this.gs = new Float32Array(g);
    }
    if (!tOn) { this.gn = this.gn0 = 0; this.gp = this.gs = new Float32Array(0); planRegions(null); }
    this.tn0 = f.length / 6; f.push(...pf);   // painted blobs after the generated ones (tn0 = how many generated)
    this.pOrd = null; if (pord.length) { const gn0 = this.gn0 || 0; this.pOrd = new Int32Array(pord); for (let i = 0; i < pord.length; i += 2) this.pOrd[i + 1] += pord[i] ? gn0 : this.tn0; }
    this.tSm = sm.length ? new Float32Array(sm) : null; this.tSmS = this.tSm ? this.tSm.slice() : null;
    this.tn = f.length / 6; this.tp = new Float32Array(f); this.ts = new Float32Array(f);
    this.tStep = tOn ? Math.max(0, T.layer_m) : 0; this.tRamp = Math.max(.02, 1 - T.cliff_pct / 100); this.tFlat = flat; this.tBlend = Math.max(6, flat * .6);
    this.tS = new THREE.Vector3(0, 1, 0); this.tSs = new THREE.Vector3(0, 1, 0);   // the start spot: planet space / scene frame
    this.tMax = Math.max(1, T.mountain_height_m); this.tMin = Math.max(1, T.valley_depth_m);
    this.tIsl = isl; this.tIslR = Math.max(6, flat);
    this.terrOn = this.tn > 0 || this.gn > 0 || isl != null || !!this.tSm;
    this.zonesOn = !!(this.terrOn && tOn && T.compose && T.zones && LS);
  }
  // height (m) at unit vector n (nx, ny, nz) with table t (tp or ts) and start spot s
  _th(nx, ny, nz, t, s) {
    const R = this.R; let h = 0;
    const blobs = (j0, j1) => { for (let j = j0 * 6, n = j1 * 6; j < n; j += 6) { const dx = nx - t[j], dy = ny - t[j + 1], dz = nz - t[j + 2], rad = t[j + 3];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) * R; if (d >= rad) continue; const k = 1 - d / rad, e = k * k * (3 - 2 * k);
      h += t[j + 4] * (t[j + 5] === 1 ? e : Math.pow(e, t[j + 5])); } };
    const tn0 = this.tn0 == null ? this.tn : this.tn0, gn0 = this.gn0 == null ? this.gn : this.gn0;
    blobs(0, tn0);
    // strips (Landforms): ridges add along a segment; gorge carves pull the ground down to their floor (flat middle
    // 40 %, steep walls), applied after everything that adds so a gorge cuts straight through a mountain
    const G = t === this.tp ? this.gp : this.gs;
    const seg = (j, pass) => { const ax = G[j], ay = G[j + 1], az = G[j + 2], bx = G[j + 3] - ax, by = G[j + 4] - ay, bz = G[j + 5] - az, px = nx - ax, py = ny - ay, pz = nz - az;
        const ll = bx * bx + by * by + bz * bz, q = ll > 0 ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / ll)) : 0;
        const ex = px - bx * q, ey = py - by * q, ez = pz - bz * q, d = Math.sqrt(ex * ex + ey * ey + ez * ez) * R, w = G[j + 6]; if (d >= w) return;
        const v = G[j + 7] + (G[j + 8] - G[j + 7]) * q;
        if (pass === 0) { const k = 1 - d / w; h += v * k * k * (3 - 2 * k); }
        else if (pass === 2) { const k = Math.min(1, (1 - d / w) / .25), e = k * k * (3 - 2 * k); h += (v - h) * e; }   // flatten (Regions: towns, farms)
        else { const k = Math.min(1, (1 - d / w) / .6), e = k * k * (3 - 2 * k); if (h > v) h += (v - h) * e; } };
    if (gn0) for (const pass of PASSES) { if (pass === 3 && this._noCave) continue; for (let j = 0, n = gn0 * 10; j < n; j += 10) if (G[j + 9] === pass) seg(j, pass); }
    if (this.tFlat > 0 || this.tBlend > 0) { const sd = Math.sqrt((nx - s.x) ** 2 + (ny - s.y) ** 2 + (nz - s.z) ** 2) * R, a = this.tFlat, b = a + this.tBlend;
      const q = Math.max(0, Math.min(1, (sd - a) / (b - a))); h *= q * q * (3 - 2 * q); }
    // the Asset painter's land on top, in painting order (js/worldpaint.js): not flattened at the start spot, so it stays
    // where it was painted. _noPaint = the ground as generated (the generator places its things on that: worldpaint.js)
    // shaped blobs (sh >= 10) painted one after another with the same height and shape JOIN (the highest share wins, not
    // the sum): a dragged dig is one even floor at its depth, painting over it again does not dig deeper
    const P = this.pOrd; if (P && !this._noPaint) { let gH = NaN, gC = -1, gE = 0;
      for (let i = 0; i < P.length; i += 2) { const j = P[i + 1];
        if (P[i] === 0) { const o = j * 6, sh = t[o + 5];
          if (sh >= 10) { const e = shapedE(nx, ny, nz, t[o], t[o + 1], t[o + 2], t[o + 3], sh, R), H = t[o + 4], c = Math.floor(sh) % ONE_SIDE;
            if (H === gH && c === gC) { if (e > gE) { h += H * (e - gE); gE = e; } } else { gH = H; gC = c; gE = e; h += H * e; } continue; }
          gH = NaN; blobs(j, j + 1); }
        else { gH = NaN; const m = G[j * 10 + 9]; if (!(m === 3 && this._noCave)) seg(j * 10, m); } } }
    const st = this.tStep; if (st > 0) { const raw = h, q = h / st, fl = Math.floor(q), x = Math.max(0, Math.min(1, (q - fl - (1 - this.tRamp)) / this.tRamp)); h = (fl + x * x * (3 - 2 * x)) * st;
      // smooth zones (Regions: dunes, swamps, caves): no layers there, blended back in at the edge
      if (this.tSm) { const S = t === this.tp ? this.tSm : this.tSmS; let m = 0;
        for (let j = 0, n = this._noPaint && this.tSm0 != null ? this.tSm0 * 4 : S.length; j < n; j += 4) { const d = Math.sqrt((nx - S[j]) ** 2 + (ny - S[j + 1]) ** 2 + (nz - S[j + 2]) ** 2) * R; if (d >= S[j + 3]) continue;
          const k = Math.min(1, (1 - d / S[j + 3]) / .35); m = Math.max(m, k * k * (3 - 2 * k)); }
        if (m > 0) h += (raw - h) * m; } }
    // dry start island (Water): flat top just over the sea, a beach sloping down over tBlend (after the layers, so the
    // layers never sink it under the sea)
    if (this.tIsl != null) { const sd = Math.sqrt((nx - s.x) ** 2 + (ny - s.y) ** 2 + (nz - s.z) ** 2) * R, q = Math.max(0, Math.min(1, (sd - this.tIslR) / this.tBlend));
      if (q < 1) { const hi = this.tIsl - (this.tIsl + 1.5) * q * q * (3 - 2 * q); if (hi > h) h = hi; } }
    return this.rn && !this._noPaint ? this._runBed(nx, ny, nz, h, t === this.tp) : h; }   // running water digs its own level bed (js/flow3d.js)
  // planet-space unit vector u -> ground height (m)
  hU(u) { if (!this.terrOn) return 0; const l = Math.hypot(u.x, u.y, u.z) || 1; return this._th(u.x / l, u.y / l, u.z / l, this.tp, this.tS); }
  // flat sim-plane spot (scene units x, z) -> ground height (m) there right now
  hFlat(x, z) { if (!this.terrOn) return 0; const dx = x - this.A.x, dz = z - this.A.z, d = Math.hypot(dx, dz), th = d / this.R;
    if (d < 1e-6) return this._th(0, 1, 0, this.ts, this.tSs); const s = Math.sin(th) / d; return this._th(dx * s, Math.cos(th), dz * s, this.ts, this.tSs); }
  // n points on a ring of radius r (m) round u
  _ring(u, r, n) { const t1 = new THREE.Vector3(Math.abs(u.y) < .9 ? 0 : 1, Math.abs(u.y) < .9 ? 1 : 0, 0).cross(u).normalize(), t2 = new THREE.Vector3().crossVectors(u, t1), out = [];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; out.push(u.clone().addScaledVector(t1, Math.cos(a) * r / this.R).addScaledVector(t2, Math.sin(a) * r / this.R).normalize()); }
    return out; }
  // the lowest ground under a footprint of radius r round u (things stand on it without hanging off a ledge)
  hBase(u, r) { if (!this.terrOn) return 0; let h = this.hU(u); for (const q of this._ring(u, Math.max(.3, r * .8), 6)) h = Math.min(h, this.hU(q)); return h; }
  // ground too uneven under a footprint of radius r (placement skips it)
  steepU(u, r) { if (!this.terrOn) return false; const h = this.hU(u), lim = Math.max(.6, r * .35); return this._ring(u, Math.max(.6, r), 6).some(q => Math.abs(this.hU(q) - h) > lim); }
  _tScene() { if (!this.terrOn) return; const q = this.Q, v = new THREE.Vector3(), a = this.tp, b = this.ts;
    for (let j = 0, n = this.tn * 6; j < n; j += 6) { v.set(a[j], a[j + 1], a[j + 2]).applyQuaternion(q); b[j] = v.x; b[j + 1] = v.y; b[j + 2] = v.z; }
    for (let j = 0, n = this.gn * 10, a = this.gp, b = this.gs; j < n; j += 10) for (const o of [0, 3]) { v.set(a[j + o], a[j + o + 1], a[j + o + 2]).applyQuaternion(q); b[j + o] = v.x; b[j + o + 1] = v.y; b[j + o + 2] = v.z; }
    if (this.tSm) for (let j = 0, a = this.tSm, b = this.tSmS; j < a.length; j += 4) { v.set(a[j], a[j + 1], a[j + 2]).applyQuaternion(q); b[j] = v.x; b[j + 1] = v.y; b[j + 2] = v.z; }
    this.tSs.copy(this.tS).applyQuaternion(q); }
  // ---------------------------------------------------------------- anchor + roll
  setAnchor(x, z, snap, dt) {
    const k = snap ? 1 : 1 - Math.exp(-this.cfg.planet.roll_ease * (dt || 0.016));
    const nx = this.A.x + (x - this.A.x) * k, nz = this.A.z + (z - this.A.z) * k; const dx = nx - this.A.x, dz = nz - this.A.z, d = Math.hypot(dx, dz);
    if (d > 1e-7) { const axis = new THREE.Vector3(-dz / d, 0, dx / d); this.Q.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, d / this.R)).normalize(); }
    this.A.set(nx, 0, nz); this._place(); }
  _place() { this._tScene(); if (this.sat) return; this.root.position.set(this.A.x, -this.R, this.A.z); this.root.quaternion.copy(this.Q);
    BEND.x = this.A.x; BEND.z = this.A.z; BEND.w = this.studio ? 0 : this.R; }
  // ---------------------------------------------------------------- ground
  _buildGround() {
    const P = this.cfg.planet, T = this.cfg.terrain, pal = this.pal, R = this.R, tOn = this.terrOn;
    // finer with terrain (~0.8 m edges) so the layer cliffs read as cliffs
    const det = tOn ? Math.max(6, Math.min(90, Math.round(1.1 * R / .8) - 1)) : Math.max(6, Math.min(60, Math.round(1.05 * R / 2.2) - 1));
    const g = new THREE.IcosahedronGeometry(R, det); this.geos.push(g);
    const pos = g.attributes.position, col = []; const c0 = new THREE.Color(pal.ground[0]), c1 = new THREE.Color(pal.ground[1]), c2 = new THREE.Color(pal.ground[2]), cd = new THREE.Color(pal.dirt);
    const K = []; for (let i = 0; i < 5; i++) K.push([this.randU().multiplyScalar(this.r(1.5, 5)), this.r(0, 6.28)]);
    const pt = P.patches / 100; const tmp = new THREE.Color(), v = new THREE.Vector3();
    // terrain: push every vertex out by the ground height (shared corners are worked out once)
    const hv = new Float32Array(pos.count);
    if (tOn) { const seen = new Map();
      for (let i = 0; i < pos.count; i++) { v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize(); const key = Math.round(v.x * 4e4) + ',' + Math.round(v.y * 4e4) + ',' + Math.round(v.z * 4e4);
        let h = seen.get(key); if (h === undefined) { h = this.hU(v); seen.set(key, h); } hv[i] = h; pos.setXYZ(i, v.x * (R + h), v.y * (R + h), v.z * (R + h)); } }
    // layer colours (Daniel 2026-12-02): deep valley floors, rocky heights, pale peaks, a light / dark band per layer and
    // striped rock on the cliff faces between layers
    const Wc = this.cfg.water, bed = Wc && Wc.enabled && Wc.sea && Wc.sandy_bed ? Wc.sea_level_m : -Infinity, sand = new THREE.Color(), SAND_BED = new THREE.Color(0xe2cf9c), SEA_BED = new THREE.Color(0x7fa39a), DEEP_BED = new THREE.Color(0x2b3a4e);
    const strata = tOn && T.enabled && T.strata, st = this.tStep || 1, cliffCos = Math.cos((T ? T.max_slope_deg : 50) * Math.PI / 180);
    const deep = new THREE.Color(pal.deep || pal.ground[2]), peak = new THREE.Color(pal.peak || pal.rock[0]), rk0 = new THREE.Color(pal.rock[0]), rk1 = new THREE.Color(pal.rock[1]);
    const rockBands = [cd.clone().multiplyScalar(.9), rk0.clone().multiplyScalar(.85), rk1.clone().multiplyScalar(.8), cd.clone().lerp(rk0, .5).multiplyScalar(.75)];
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3(), pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3();
    // per face (non-indexed): one colour per triangle -> faceted toon patches
    for (let i = 0; i < pos.count; i += 3) {
      v.set((pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3).normalize();
      let n = 0; for (const [k, ph] of K) n += Math.sin(v.dot(k) + ph); n = n / K.length;   // -1..1
      const j = (Math.sin(i * 12.9898) * 43758.5453) % 1;   // a little per-face jitter
      tmp.copy(c0).lerp(n > 0 ? c1 : c2, Math.min(1, Math.abs(n) * 2.2 * pt));
      if (n > 0.55 && pt > 0) tmp.lerp(cd, Math.min(1, (n - 0.55) * 3 * pt));
      if (strata) { const hf = (hv[i] + hv[i + 1] + hv[i + 2]) / 3;
        pa.fromBufferAttribute(pos, i); pb.fromBufferAttribute(pos, i + 1); pc.fromBufferAttribute(pos, i + 2);
        nrm.crossVectors(e1.subVectors(pb, pa), e2.subVectors(pc, pa)).normalize();
        if (Math.abs(nrm.dot(v)) < cliffCos && Math.max(hv[i], hv[i + 1], hv[i + 2]) - Math.min(hv[i], hv[i + 1], hv[i + 2]) > .15) {   // a cliff face: striped rock
          const b = Math.floor(hf / (st * .34)); tmp.copy(rockBands[((b % 4) + 4) % 4]);
          if (this.lookName === 'lava' && hf < 0) tmp.lerp(deep, .35); }
        else if (hf < bed) { const dp = bed - hf; tmp.lerp(dp < 7 ? sand.copy(SAND_BED).lerp(SEA_BED, dp / 7) : sand.copy(SEA_BED).lerp(DEEP_BED, Math.min(1, (dp - 7) / 20)), .86); }
        else { const t = bed > 0 ? (hf - bed) / Math.max(12, this.tMax - bed) : hf >= 0 ? hf / this.tMax : hf / this.tMin, b = Math.round(hf / st);
          if (t > 0 && T.pale_peaks === false) tmp.lerp(rk0, t * .3); else if (t > 0) { tmp.lerp(rk0, Math.min(.7, t * .85)); if (t > .7) tmp.lerp(peak, Math.min(1, (t - .7) / .3)); }
          else if (t < 0) tmp.lerp(deep, Math.min(.85, -t * 1.05));
          if (b) tmp.offsetHSL(0, 0, (b % 2 ? -.035 : .03)); } }
      if (this.regions) RG.tint(this, v, tmp, (hv[i] + hv[i + 1] + hv[i + 2]) / 3);   // sand, mud, paving, cave rock
      tmp.offsetHSL(0, 0, (j - 0.5) * 0.03);
      for (let q = 0; q < 3; q++) col.push(tmp.r, tmp.g, tmp.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (tOn) { g.computeVertexNormals(); g.computeBoundingSphere(); }
    const m = new THREE.Mesh(g, nb(new THREE.MeshToonMaterial({vertexColors: true, gradientMap: this.grad})));
    m.renderOrder = -8;   // before the crater masks (-7) and bowls (-6): see _bowl
    this.ground = m; this.root.add(m);
  }
  // ---------------------------------------------------------------- sky (stars, nebula, moons) + ring
  _buildSky() {
    const S = this.cfg.sky, pal = this.pal, on = S.enabled;
    if (this.sat) { this._buildRing(on); return; }   // a satellite planet: only its own ring (the sky belongs to the first planet)
    // dome: sky gradient (+ nebula blotches), never fogged, drawn first
    const g = new THREE.SphereGeometry(300, 40, 20); this.geos.push(g); const pos = g.attributes.position, c = [];
    const top = new THREE.Color(pal.sky[0]), hz = new THREE.Color(pal.sky[1]); const nebs = [];
    if (on && S.nebula) for (let i = 0; i < 5; i++) nebs.push([this.randU(), this.r(.25, .6), new THREE.Color(this.pick(pal.neb)), this.r(.15, .35)]);
    const v = new THREE.Vector3(), tc = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
      tc.copy(hz).lerp(top, Math.pow(Math.max(0, v.y), .55));
      for (const [u, w, nc, a] of nebs) { const d = v.angleTo(u); if (d < w * 2) tc.lerp(nc, a * Math.max(0, 1 - d / (w * 2)) ** 2); }
      c.push(tc.r, tc.g, tc.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const dome = new THREE.Mesh(g, nb(new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false})));
    dome.renderOrder = -10; this.sky.add(dome);
    if (on && S.stars > 0) { const n = Math.round(S.stars), p = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const u = this.randU(); u.y = Math.abs(u.y) * .95 + .05; u.normalize().multiplyScalar(this.r(250, 290)); p[i * 3] = u.x; p[i * 3 + 1] = u.y; p[i * 3 + 2] = u.z; }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.geos.push(sg);
      const st = new THREE.Points(sg, nb(new THREE.PointsMaterial({color: 0xdfe6ff, size: 1.1, sizeAttenuation: true, fog: false, transparent: true, opacity: this.lookName === 'meadow' || this.lookName === 'desert' || this.lookName === 'ice' ? .35 : .9, depthWrite: false})));
      st.renderOrder = -9; this.sky.add(st); }
    if (on) { const nm = Math.round(this.rnd() * (S.moons + .999)) | 0;
      for (let i = 0; i < Math.min(nm, S.moons); i++) { const r = this.r(6, 18) * S.moon_size_pct / 100; const mg = new THREE.IcosahedronGeometry(r, 3); this.geos.push(mg);
        const mm = new THREE.Mesh(mg, nb(new THREE.MeshBasicMaterial({color: this.pick(pal.moon), fog: false})));
        const u = this.randU(); u.y = this.r(.15, .75); u.normalize(); mm.position.copy(u).multiplyScalar(240); mm.renderOrder = -8;
        // a darker crescent shadow over one side
        const sh = new THREE.Mesh(mg, nb(new THREE.MeshBasicMaterial({color: pal.sky[0], fog: false, transparent: true, opacity: .55, depthWrite: false})));
        sh.position.set(r * .35, r * .1, r * .3); sh.scale.setScalar(.98); mm.add(sh); this.sky.add(mm); }
      this._buildRing(on); }
  }
  _buildRing(on) { const S = this.cfg.sky, pal = this.pal;
    if (on && this.rnd() * 100 < S.ring_chance) { const R = this.R, w = S.ring_width_pct / 100; const rg = new THREE.RingGeometry(R * 1.55, R * (1.55 + .8 * w), 128, 3); this.geos.push(rg);
        const rc = rg.attributes.position, cc = []; const a = new THREE.Color(pal.ring), b = new THREE.Color(pal.ring).offsetHSL(0, 0, -.25);
        for (let i = 0; i < rc.count; i++) { const d = Math.hypot(rc.getX(i), rc.getY(i)); const t = Math.sin(d * 1.7) * .5 + .5; const q = a.clone().lerp(b, t); cc.push(q.r, q.g, q.b); }
        rg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
        const ring = new THREE.Mesh(rg, nb(new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: .55, depthWrite: false, fog: false})));
        ring.rotation.set(Math.PI / 2 + this.r(-.5, .5), 0, this.r(-.4, .4)); this.root.add(ring); this.ring = ring; }
  }
  // ---------------------------------------------------------------- atmosphere: clouds + motes (fog is set by the host)
  _buildAtmos() {
    const A = this.cfg.atmosphere; this.clouds = null; this.motes = null; if (!A.enabled) return;
    if (A.clouds > 0) { this.clouds = new THREE.Group(); this.root.add(this.clouds); const cm = this.toon(this.pal.cloud, {transparent: true, opacity: .85});
      for (let i = 0; i < A.clouds; i++) { const c = new THREE.Group(); const u = this.randU(); const n = 3 + (this.rnd() * 4 | 0); const s = this.r(1.5, 4);
        for (let k = 0; k < n; k++) { const sg = new THREE.IcosahedronGeometry(s * this.r(.6, 1.1), 1); this.geos.push(sg); const b = new THREE.Mesh(sg, cm); b.position.set((k - n / 2) * s * .8, this.r(-.2, .4) * s, this.r(-.5, .5) * s); b.scale.y = .55; c.add(b); }
        this.orient(c, u, A.cloud_height_m * this.r(.8, 1.25)); this.clouds.add(c); c.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; }); }
      this.cloudAxis = this.randU(); }
    if (A.motes > 0 && !this.sat) { const n = Math.round(A.motes), p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = this.r(-30, 30);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.geos.push(g);
      this.motes = new THREE.Points(g, nb(new THREE.PointsMaterial({color: this.pick(this.pal.crystal), size: .12, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending})));
      this.motes.frustumCulled = false; this.motesV = Array.from({length: n}, () => [this.r(-.4, .4), this.r(-.2, .3), this.r(-.4, .4)]); this.sky.add(this.motes); }
  }
  // fog distances for the host scene (null = no fog)
  fogRange() { const A = this.cfg.atmosphere; if (!A.enabled || !A.fog) return null; const k = A.fog_pct / 100; const hz = Math.sqrt(2 * this.R * 12);
    return [Math.max(10, hz * .55 * k), Math.max(30, (hz * 1.6 + 40) * k)]; }
  // ---------------------------------------------------------------- ground cover (instanced, no collisions)
  _buildCover() {
    const C = this.cfg.cover; if (!C.enabled) return; const s = C.size_pct / 100, per = this.area / 1000;
    const kinds = [
      ['grass', new THREE.ConeGeometry(.09 * s, .55 * s, 4), this.pal.grass, .25 * s],
      ['stones', new THREE.DodecahedronGeometry(.22 * s, 0), this.pal.rock, .08 * s],
      ['crystals', new THREE.OctahedronGeometry(.22 * s, 0), this.pal.crystal, .3 * s]];
    const clear = this.cfg.planet.start_clear_m * .35 / this.R; const o = new THREE.Object3D(), col = new THREE.Color();
    const KT = this.kitTheme();
    for (const [k, geo, cols, lift] of kinds) { const n = Math.min(12000, Math.round(C[k] * per)); if (!n) continue;
      if (KT && k !== 'crystals') { const L = KT[k]; if (L && L.list.length) this._kitCover(L, Math.round(n * (k === 'grass' ? 1.4 : 1)), clear, s); continue; }
      this.geos.push(geo);
      const mat = k === 'crystals' ? nb(new THREE.MeshBasicMaterial({color: 0xffffff})) : nb(new THREE.MeshToonMaterial({color: 0xffffff, gradientMap: this.grad}));
      const im = new THREE.InstancedMesh(geo, mat, k === 'grass' ? n * 3 : n); let j = 0; const us = new Float32Array(im.count * 3);
      for (let i = 0; i < n; i++) { let u = this.randU(); if (Math.acos(Math.min(1, u.y)) < clear) u = this.randU();
        if (this.terrOn && this.steepU(u, .4)) continue;   // nothing sticks out of a cliff face
        if (this.wetU(u)) continue;   // nor out of a lake / the sea
        if (this.zonesOn && !this.wants(k === 'crystals' ? 'crystal' : k, u)) continue;   // Landscape zones
        if (this.place && !Placement.coverOk(this, k, u)) continue;   // purposeful placement: patches, stones by rocks
        if (!this.regionOk(k === 'crystals' ? 'crystal' : k, u)) continue;
        const blades = k === 'grass' ? 3 : 1;
        for (let b = 0; b < blades; b++) { us[j * 3] = u.x; us[j * 3 + 1] = u.y; us[j * 3 + 2] = u.z; this.orient(o, u, lift, null); if (k === 'grass') { o.translateX((b - 1) * .1 * s); o.rotateZ((b - 1) * .3); o.scale.setScalar(this.r(.7, 1.3)); }
          else if (k === 'stones') { o.scale.set(this.r(.6, 1.6), this.r(.4, .9), this.r(.6, 1.6)); }
          else { o.scale.set(1, this.r(1.6, 3), 1); o.rotateX(this.r(-.4, .4)); }
          o.updateMatrix(); im.setMatrixAt(j, o.matrix); col.set(this.pick(cols)).offsetHSL(0, 0, this.r(-.05, .05)); im.setColorAt(j, col); j++; } }
      if (!j) continue;   // nothing placed: an empty instanced mesh with no colours breaks the renderer
      im.count = j; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; this.root.add(im);
      this.cover.push({im, us, keep: im.instanceMatrix.array.slice(), hid: new Uint16Array(j)}); }
  }
  /* Kit ground cover: up to 5 pieces of the theme's list, each mesh one InstancedMesh (same hide / show bookkeeping as the
     hand-made cover), n spread over them. Sized by the list's height range (or footprint width for stones). */
  _kitCover(L, n, clear, s) {
    const all = L.list.slice().sort(() => this.rnd() - .5).map(e => EnvKits.partOf(this.theme, e)).filter(Boolean), cap = Math.min(EnvKits.BUDGET[L === this.kitTheme().grass ? 'grass' : 'stones'], this.coverTris || 1e9);
    const light = all.filter(p => p.tris <= cap), vars = (light.length ? light : all).slice(0, 5); if (!vars.length) return;
    const zk = L === this.kitTheme().grass ? 'grass' : 'stones';
    const tint = this.cfg.kits.tint_pct / 100, o = new THREE.Object3D(), M = new THREE.Matrix4(), S = new THREE.Matrix4(), col = new THREE.Color();
    vars.forEach((p, vi) => { const b = p.box, ph = Math.max(.02, b.max.y - b.min.y), wd = Math.max(.02, b.max.x - b.min.x, b.max.z - b.min.z);
      const mid = L.h ? (L.h[0] + L.h[1]) / 2 * s : s, sc = L.h ? mid / (L.wide ? wd : ph) : s; const m = Math.ceil(n / vars.length);
      const T = new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
      const ims = p.meshes.map(mm => new THREE.InstancedMesh(mm.geo, EnvKits.matFor(this, mm.mat, tint), m)); const us = new Float32Array(m * 3); let j = 0;
      for (let i = 0; i < m; i++) { let u = this.randU(); if (Math.acos(Math.min(1, u.y)) < clear) u = this.randU();
        if (this.terrOn && this.steepU(u, .4)) continue; if (this.wetU(u)) continue; if (this.zonesOn && !this.wants(zk, u)) continue; if (!this.regionOk(zk, u)) continue; if (this.place && !Placement.coverOk(this, zk, u)) continue;
        this.orient(o, u, -.02, null); o.updateMatrix(); const k = sc * this.r(.75, 1.3); S.makeScale(k, k * this.r(.85, 1.15), k);
        M.copy(o.matrix).multiply(S).multiply(T); col.setScalar(this.r(.86, 1));
        ims.forEach(im => { im.setMatrixAt(j, M); im.setColorAt(j, col); }); us[j * 3] = u.x; us[j * 3 + 1] = u.y; us[j * 3 + 2] = u.z; j++; }
      if (!j) return;   // nothing placed (all wet / steep / unwanted): an empty instanced mesh with no colours breaks the renderer
      ims.forEach(im => { im.count = j; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; this.root.add(im);
        this.cover.push({im, us: us.subarray(0, j * 3), keep: im.instanceMatrix.array.slice(), hid: new Uint16Array(j)}); }); }); }
  // Ground cover inside a new hole (bowl group g: local x along it, half length hl, half width w) is hidden while the
  // hole lasts (else grass would float over it); returns the list to give back (_dropMark -> _showCover).
  _hideCover(g, hl, w) {
    const out = [], R = this.R, u = g.position.clone().normalize(), reach = hl + w * 1.5, cosR = Math.cos(Math.min(Math.PI, reach / R));
    const qi = g.quaternion.clone().invert(), v = new THREE.Vector3(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const c of this.cover) { let n = 0;
      for (let i = 0; i < c.hid.length; i++) { const x = c.us[i * 3], y = c.us[i * 3 + 1], z = c.us[i * 3 + 2];
        if (x * u.x + y * u.y + z * u.z < cosR) continue;
        v.set(x, y, z).multiplyScalar(R).sub(g.position).applyQuaternion(qi);
        if (Math.hypot(Math.max(0, Math.abs(v.x) - hl), v.z) > w * 1.45) continue;
        if (c.hid[i]++ === 0) { c.im.setMatrixAt(i, Z); n++; } out.push(c, i); }
      if (n) c.im.instanceMatrix.needsUpdate = true; }
    return out;
  }
  _showCover(list) { const M = new THREE.Matrix4(), dirty = new Set();
    for (let k = 0; k < list.length; k += 2) { const c = list[k], i = list[k + 1]; if (--c.hid[i] === 0) { c.im.setMatrixAt(i, M.fromArray(c.keep, i * 16)); dirty.add(c); } }
    dirty.forEach(c => { c.im.instanceMatrix.needsUpdate = true; }); }
  /* What is drawn of the ground cover (game only; Daniel 2027-01-01). this.cover keeps every tuft (holes, erasing, caves edit
     it); its meshes are on a layer the camera skips, and each carries a child mesh holding only the tufts the camera can see:
     in its view, this side of the planet's curve and within dist metres. dist 0 = everything. Redone when the camera has
     moved or turned a little, or a tuft changed. */
  cullCover(cam, dist) {
    if (!this.cover.length) return;
    const st = this._cull || (this._cull = {p: new THREE.Vector3(), q: new THREE.Quaternion(), d: -1});
    const moved = st.d !== dist || (dist > 0 && (st.p.distanceTo(cam.position) > 1 || st.q.angleTo(cam.quaternion) > .05 || st.fov !== cam.fov));
    let F = null, C = null, horizon = 0, low = 0;
    for (const c of this.cover) { const src = c.im; let d = c.draw;
      if (!d) { const n = c.hid.length; d = c.draw = new THREE.InstancedMesh(src.geometry, src.material, n); d.frustumCulled = false; d.renderOrder = src.renderOrder;
        d.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (src.instanceColor) d.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        d.matrixAutoUpdate = false; src.updateMatrix(); src.matrixAutoUpdate = false; src.layers.set(31); src.add(d); c.seen = -1; }
      if (!moved && c.seen === src.instanceMatrix.version) continue;
      if (dist > 0 && !F) { this.root.updateMatrixWorld(); cam.updateMatrixWorld();
        const M = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(this.root.matrixWorld);
        F = new THREE.Frustum().setFromProjectionMatrix(M); C = this.root.worldToLocal(cam.position.clone());
        low = this.R - (this.terrOn ? this.tMin || 0 : 0); horizon = Math.acos(Math.min(1, low / Math.max(low, C.length()))); }
      const A = src.instanceMatrix.array, B = d.instanceMatrix.array, ca = src.instanceColor && src.instanceColor.array, cb = d.instanceColor && d.instanceColor.array; let m = 0;
      const S = new THREE.Sphere();
      for (let i = 0, n = src.count; i < n; i++) { const o = i * 16; if (!A[o] && !A[o + 1] && !A[o + 2]) continue;   // hidden (a hole, the eraser)
        if (dist > 0) { const x = A[o + 12], y = A[o + 13], z = A[o + 14], far = Math.hypot(x - C.x, y - C.y, z - C.z); if (far > dist) continue;
          if (far > 6) { const l = Math.hypot(x, y, z) || 1, cl = C.length() || 1; if ((x * C.x + y * C.y + z * C.z) / (l * cl) < Math.cos(Math.min(Math.PI, horizon + Math.acos(Math.min(1, low / (l + 1.5))))) ) continue; }
          S.center.set(x, y, z); S.radius = 2 + far * .06; if (!F.intersectsSphere(S)) continue; }
        for (let k = 0; k < 16; k++) B[m * 16 + k] = A[o + k];
        if (cb) { cb[m * 3] = ca[i * 3]; cb[m * 3 + 1] = ca[i * 3 + 1]; cb[m * 3 + 2] = ca[i * 3 + 2]; } m++; }
      d.count = m; d.visible = m > 0; d.instanceMatrix.needsUpdate = true; if (cb) d.instanceColor.needsUpdate = true; c.seen = src.instanceMatrix.version; }
    if (moved) { st.d = dist; st.p.copy(cam.position); st.q.copy(cam.quaternion); st.fov = cam.fov; }
  }
  // ---------------------------------------------------------------- items (solids): pillars, scenery, buildings
  _addItem(kind, group, u, mesh, cols, o) {
    const it = Object.assign({kind, group, u, mesh, hp: 1, maxHp: 1, dead: false, regrowAt: 0, solid: true, breakable: true, color: 0x888888, height: 2}, o || {});
    it.cols = cols.map(c => ({item: it, u: c.u || u, r: c.r, h: c.h})); it.cols.forEach(c => this.solids.push(c));
    it.sight = this._sightShapes(kind, mesh);
    mesh.traverse(o => { if (o !== mesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });   // parts never move on their own (the wobble below updates them)
    this.items.push(it); this.root.add(mesh); return it; }
  /* Sight shapes (camera, Daniel 2026-11-26): upright cylinders {r, y0, y1} in the item's own frame (y = along its up),
     measured from the mesh. Trees = a thin trunk + the crown above it, so a low camera can see under the leaves. */
  _sightShapes(kind, mesh) {
    const p = mesh.position.clone(), q = mesh.quaternion.clone(), s = mesh.scale.clone();
    mesh.position.set(0, 0, 0); mesh.quaternion.identity(); mesh.scale.set(1, 1, 1); mesh.updateMatrixWorld(true);
    const box = o => { const b = new THREE.Box3().setFromObject(o); return {r: Math.max(.2, Math.abs(b.min.x), Math.abs(b.max.x), Math.abs(b.min.z), Math.abs(b.max.z)), y0: Math.max(0, b.min.y), y1: b.max.y}; };
    let out;
    if (kind === 'tree' && mesh.userData.kitTree) { const b = box(mesh);   // kit tree: one mesh; trunk = the lower third, crown above
      out = [{r: .45, y0: 0, y1: b.y1 * .35}, {r: b.r, y0: b.y1 * .3, y1: b.y1}]; }
    else if (kind === 'tree' && mesh.children.length > 1) { const tr = box(mesh.children[0]), rest = mesh.children.slice(1);
      const b = new THREE.Box3(); rest.forEach(c => b.expandByObject(c)); tr.r = Math.min(tr.r, .45);
      out = [tr, {r: Math.max(Math.abs(b.min.x), Math.abs(b.max.x), Math.abs(b.min.z), Math.abs(b.max.z)), y0: Math.max(0, b.min.y), y1: b.max.y}]; }
    else out = [box(mesh)];
    mesh.position.copy(p); mesh.quaternion.copy(q); mesh.scale.copy(s); mesh.updateMatrixWorld(true); return out; }
  /* See-through fade (camera, Daniel 2026-11-26): k = 1 solid .. 0 gone. Below 1 the item's meshes swap to their own
     copies of its materials that drop pixels in a 4x4 ordered (Bayer) pattern (screen-door dither, the cel look stays
     crisp), drawn after the solid scene (transparent queue), so whatever stands behind shows through the holes. Back to 1 =
     the shared materials again and the copies are freed. */
  setFade(it, k) {
    k = Math.max(0, Math.min(1, k));
    if (k >= .999) { if (!it.fadeU) return; it.mesh.traverse(o => { if (o.userData.pbMat) { o.material = o.userData.pbMat; delete o.userData.pbMat; } });
      it.fadeMats.forEach(m => m.dispose()); it.fadeMats = null; it.fadeU = null; return; }
    if (!it.fadeU) { const U = it.fadeU = {value: 1}; const made = new Map(); it.fadeMats = [];
      it.mesh.traverse(o => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return; const m = o.material; let c = made.get(m);
        if (!c) { c = m.clone(); c.defines = Object.assign({}, m.defines || {}); c.transparent = true;
          // keep the material's own shader hooks (structure cut-outs js/destruct3d.js, kit wind, ink push): clone() drops them
          const prev = m.onBeforeCompile, key0 = m.customProgramCacheKey ? m.customProgramCacheKey() : ''; c.customProgramCacheKey = () => key0 + 'pbFade';
          c.onBeforeCompile = (sh, r) => { if (prev) prev.call(c, sh, r); sh.uniforms.pbFade = U; sh.fragmentShader = 'uniform float pbFade;\n' + sh.fragmentShader.replace('#include <dithering_fragment>',
            '#include <dithering_fragment>\n{ vec2 pbA = floor(gl_FragCoord.xy), pbH = floor(pbA * .5);\n  float pbB = fract(dot(pbH, vec2(.5, pbH.y * .75))) * .25 + fract(dot(pbA, vec2(.5, pbA.y * .75)));\n  if (pbB >= pbFade) discard; }'); };
          made.set(m, c); it.fadeMats.push(c); }
        o.userData.pbMat = m; o.material = c; }); }
    it.fadeU.value = k; }
  /* kit pillar: one piece sized to the theme's height range, a stack of 2-3 pieces (rocks, crates, barrels; the city's
     metal column = bottom / centre / top in order), or the city's tall metal column (bottom + centres + top, thickened) */
  _kitPillar(s, stack, one) {
    const KT = this.kitTheme(); if (!KT || !KT.pillars) return null; const P = KT.pillars, th = this.theme, g = new THREE.Group(), parts = []; let y = 0, r = 0;
    const put = (p, sc, overlap) => { const b = EnvKits.build(this, p, sc, {tint: this.cfg.kits.tint_pct / 100}); b.g.position.set(this.r(-.08, .08) * b.w, y, this.r(-.08, .08) * b.d);
      b.g.rotation.y = this.r(0, Math.PI * 2); g.add(b.g); parts.push(b.g); y += b.h * (overlap || 1); r = Math.max(r, Math.min(b.w, b.d) * .48); };
    if (stack && P.stack) { const ordered = th === 'city', n = ordered ? 3 : one ? 1 : 2 + (this.rnd() * 2 | 0), big = th === 'nature' ? this.r(.8, 1.1) : this.r(1.4, 1.9);
      for (let k = 0; k < n; k++) { const p = EnvKits.partOf(th, ordered ? P.stack[k] : this.pick(P.stack)); if (!p) continue; put(p, s * (ordered ? 1.1 : big * this.r(.85, 1.1)), th === 'nature' ? .78 : 1); }
      if (parts.length) return {g, h: y, r: Math.max(.5, r), parts}; return null; }
    const e = this.pick(P.list);
    if (e === 'pillar:metal') { const want = this.r(P.h[0], P.h[1]) * s, mid = Math.max(0, Math.round(want / 2.4) - 2), sc = want / (3 * (2 + mid)) * 1.5;
      const seq = ['Metal_Column_Bottom']; for (let k = 0; k < mid; k++) seq.push('Metal_Column_Center'); seq.push('Metal_Column_Top');
      const spin = this.r(0, Math.PI * 2);
      for (const nm of seq) { const p = EnvKits.part('city', nm); if (!p) return null; const b = EnvKits.build(this, p, sc, {tint: 0}); b.g.position.y = y; b.g.rotation.y = spin; g.add(b.g); parts.push(b.g); y += b.h; r = Math.max(r, Math.min(b.w, b.d) * .5); }
      return {g, h: y, r: Math.max(.5, r), parts}; }
    const m = this.kit('pillars', null, s); if (!m) return null; return {g: m.g, h: m.h, r: Math.max(.4, Math.min(m.w, m.d) * .45), parts: [m.g]}; }
  // one = a single loose boulder (purposeful placement's rockfall scree)
  _pillarMesh(s, stack, one) { const kp = this._kitPillar(s, stack && !(one && this.theme === 'city'), one); if (kp) return kp;
    const pal = this.pal, g = new THREE.Group(); let y = 0; const parts = [];
    if (stack) { const n = one ? 1 : 2 + (this.rnd() * 2 | 0); let r = this.r(1.2, 1.8) * s;
      for (let k = 0; k < n; k++) { const b = this.inked(new THREE.DodecahedronGeometry(r, 0), this.toon(pal.rock[k % 2])); b.scale.y = .8; b.position.set(this.r(-.2, .2) * r, y + r * .8, this.r(-.2, .2) * r); b.rotation.set(this.r(0, 3), this.r(0, 3), 0); g.add(b); parts.push(b); y += r * 1.45; r *= this.r(.65, .85); }
      return {g, h: y, r: 1.6 * s, parts}; }
    const h = this.r(3.5, 7) * s, r = this.r(.8, 1.5) * s; const n = 2 + (this.rnd() * 2 | 0);
    for (let k = 0; k < n; k++) { const sh = h / n; const b = this.inked(new THREE.CylinderGeometry(r * (1 - (k + 1) * .12), r * (1 - k * .12) * 1.05, sh, 6 + (this.rnd() * 2 | 0)), this.toon(pal.rock[k % 2]), 1.05); b.position.set(this.r(-.1, .1), y + sh / 2, this.r(-.1, .1)); b.rotation.y = this.r(0, 3); g.add(b); parts.push(b); y += sh; }
    const cap = this.inked(new THREE.DodecahedronGeometry(r * .7, 0), this.toon(pal.rock[1])); cap.position.y = y; cap.scale.y = .6; g.add(cap); parts.push(cap);
    return {g, h: y + r * .3, r: r * 1.05, parts}; }
  _buildPillars() {
    const P = this.cfg.pillars; if (!P.enabled) return; const s = P.size_pct / 100; const n = this.place ? Placement.count(this, 'pillar') : Math.min(400, Math.round(P.density * this.area / 1000));
    for (let i = 0; i < n; i++) { const stack = this.place ? Placement.stack(this, P.multi_chance) : this.rnd() * 100 < P.multi_chance; const one = stack === 'boulder';
      const pm = this._pillarMesh(one ? s * this.r(.55, 1.15) : s, !!stack, one); const u = this.freeU(pm.r, 30, 'pillar'); if (!u) continue;
      this.orient(pm.g, u, -.1, undefined, pm.r); this._addItem('pillar', 'pillars', u, pm.g, [{r: pm.r, h: pm.h}], {hp: P.hp, maxHp: P.hp, color: this.pal.rock[0], height: pm.h, parts: pm.parts}); }
  }
  _treeMesh(kind, s) { const kt = this.kit('trees', kind, s);
    if (kt) { kt.g.userData.kitTree = true; return {g: kt.g, h: kt.h, r: Math.max(.3, Math.min(.9, .45 * s * kt.h / 5.5))}; }
    const pal = this.pal, g = new THREE.Group(); const trunk = this.toon(pal.trunk); let h;
    if (kind === 'pine') { h = this.r(4, 7) * s; const t = this.inked(new THREE.CylinderGeometry(.18 * s, .28 * s, h * .4, 6), trunk); t.position.y = h * .2; g.add(t);
      const lc = this.toon(this.pick(pal.leaf)); for (let k = 0; k < 3; k++) { const c = this.inked(new THREE.ConeGeometry((1.6 - k * .4) * s, h * .38, 7), lc, 1.05); c.position.y = h * (.38 + k * .2); c.rotation.y = this.r(0, 1); g.add(c); } }
    else if (kind === 'round' || kind === 'twisted') { h = this.r(3.5, 6) * s; const t = this.inked(new THREE.CylinderGeometry(.2 * s, .32 * s, h * .55, 6), trunk); t.position.y = h * .27; g.add(t);
      const lc = this.toon(this.pick(pal.leaf)); for (let k = 0; k < 3; k++) { const c = this.inked(new THREE.IcosahedronGeometry(this.r(1, 1.6) * s, 0), lc, 1.05); c.position.set(this.r(-.6, .6) * s, h * .7 + this.r(-.3, .4) * s, this.r(-.6, .6) * s); g.add(c); } }
    else { h = this.r(3, 5.5) * s; const t = this.inked(new THREE.CylinderGeometry(.12 * s, .3 * s, h, 5), trunk); t.position.y = h / 2; g.add(t);
      for (let k = 0; k < 4; k++) { const L = this.r(.8, 1.6) * s; const b = this.inked(new THREE.CylinderGeometry(.04 * s, .1 * s, L, 4), trunk); const a = this.r(0, 6.28); b.position.set(Math.cos(a) * L * .35, h * this.r(.55, .9), Math.sin(a) * L * .35); b.rotation.set(Math.sin(a) * .9, 0, -Math.cos(a) * .9); g.add(b); } }
    return {g, h, r: .45 * s}; }
  _buildScenery() {
    const S = this.cfg.scenery; if (!S.enabled) return; const s = S.size_pct / 100, per = this.area / 1000, pal = this.pal;
    const add = (kind, n, make) => { const pn = this.place ? Placement.count(this, kind) : null; for (let i = 0; i < (pn != null ? pn : Math.min(500, Math.round(n * per))); i++) { const m = make(); const u = this.freeU(m.r + .5, 30, kind); if (!u) continue; this.orient(m.g, u, -.05, undefined, m.r);
      this._addItem(kind, 'scenery', u, m.g, S.solid ? [{r: m.r, h: m.h}] : [], {hp: S.hp, maxHp: S.hp, solid: !!S.solid, color: m.col, height: m.h}); } };
    const tree = () => { const k = this.pick(S.tree_kinds); const m = this._treeMesh(k, s); m.col = pal.leaf[0]; return m; };
    const KT = this.kitTheme(), trees = S.tree_kinds.length && !(KT && KT.noTrees);   // the sci-fi theme has no trees
    if (trees && S.forest) this._buildGroves(S, tree);
    if (trees) add('tree', S.trees, tree);
    // kit props (crates, barrels, bushes, bollards ...): breakable scenery of the theme
    if (KT && this.cfg.kits.props > 0) add('prop', this.cfg.kits.props, () => { const m = this.kit('props', null, s); if (!m) return {g: new THREE.Group(), h: .1, r: .3, col: pal.rock[0]};
      m.r = Math.max(.25, Math.min(1.6, Math.max(m.w, m.d) * .42)); m.col = pal.dirt; return m; });
    add('crystal', S.crystals, () => this._crystalMesh(s));
    add('column', S.columns, () => this._columnMesh(s));
  }
  // one crystal cluster / old column (null-free: the hand-made column when the theme has none); also the Asset painter's
  _crystalMesh(s) { const pal = this.pal, g = new THREE.Group(); const c = this.pick(pal.crystal); const cm = this.basic(c); let h = 0;
    for (let k = 0; k < 4; k++) { const q = this.inked(new THREE.OctahedronGeometry(1, 0), cm, 1.1); const hh = this.r(1, 2.6) * s; q.scale.set(.35 * s, hh, .35 * s); const a = k * 1.7; q.position.set(Math.cos(a) * .4 * s, hh * .6, Math.sin(a) * .4 * s); q.rotation.set(Math.sin(a) * .35, 0, -Math.cos(a) * .35); g.add(q); h = Math.max(h, hh * 1.6); }
    return {g, h, r: .8 * s, col: c}; }
  _columnMesh(s) { const pal = this.pal, kc = this.kit('columns', null, s); if (kc) { kc.r = Math.max(.4, Math.min(2.4, Math.min(kc.w, kc.d) * .45)); kc.col = pal.rock[0]; return kc; }
    const g = new THREE.Group(); const h = this.r(2, 5) * s; const m = this.toon(pal.rock[0]);
    const c = this.inked(new THREE.CylinderGeometry(.5 * s, .55 * s, h, 10), m); c.position.y = h / 2; g.add(c); const b = this.inked(new THREE.BoxGeometry(1.4 * s, .35 * s, 1.4 * s), this.toon(pal.rock[1])); b.position.y = .17 * s; g.add(b);
    if (this.rnd() < .5) { const t = this.inked(new THREE.BoxGeometry(1.3 * s, .3 * s, 1.3 * s), this.toon(pal.rock[1])); t.position.y = h; g.add(t); } else c.rotation.z = this.r(-.05, .05);
    return {g, h, r: .6 * s, col: pal.rock[0]}; }
  /* Forest groves (Daniel 2026-11-26: "fighting in very condensed areas like forests"): S.groves centres round the globe
     (never over the start clearing), each filled with trees thick in the middle and thinning out to grove_radius_m
     (uniform disk + a falloff), at least grove_gap_m apart, at most 700 grove trees per world. */
  _buildGroves(S, make) {
    const R = this.R, rad = Math.max(1, S.grove_radius_m), clear = this.cfg.planet.start_clear_m / R, placed = [];
    const pc = this.place ? Placement.groves(this) : null, ng = pc ? pc.length : Math.max(1, S.groves);
    const want = Math.min(700, Math.round(ng * Math.PI * rad * rad / 100 * S.grove_density)); const per = Math.max(1, Math.ceil(want / Math.max(1, ng)));
    const centres = pc || []; if (!pc) for (let i = 0; i < Math.max(1, Math.round(S.groves)); i++) { for (let k = 0; k < (this.zonesOn ? 60 : 20); k++) { const c = this.randU(); if (Math.acos(Math.min(1, c.y)) < clear + rad * .6 / R) continue; if (this.zonesOn && (this.wetU(c) || !this.wants('tree', c))) continue; if (!this.regionOk('grove', c)) continue; centres.push(c); break; } }
    const near = (c, d) => { const t = new THREE.Vector3(this.r(-1, 1), this.r(-1, 1), this.r(-1, 1)); t.addScaledVector(c, -t.dot(c)); if (t.lengthSq() < 1e-6) return null; t.normalize();
      return c.clone().applyAxisAngle(new THREE.Vector3().crossVectors(c, t).normalize(), d / R).normalize(); };
    let made = 0;
    for (const c of centres) { for (let i = 0; i < per && made < want; i++) { const m = make();
      let u = null; for (let k = 0; k < 14 && !u; k++) { const d = rad * Math.sqrt(this.rnd()) * (this.rnd() < .7 ? 1 : this.r(.3, .7)); const q = near(c, d); if (!q) continue;
        if (Math.acos(Math.min(1, q.y)) < clear + (m.r + .5) / R) continue;
        if (placed.some(p => p.u.angleTo(q) * R < p.r + m.r + S.grove_gap_m)) continue;
        if (this.solids.some(s => s.item.kind !== 'tree' && s.u.angleTo(q) * R < s.r + m.r + .6)) continue; if (this.steepU(q, m.r + .3)) continue; if (this.wetU(q)) continue; if (!this.regionOk('tree', q)) continue; u = q; }
      if (!u) continue; placed.push({u, r: m.r}); made++; this.orient(m.g, u, -.05, undefined, m.r);
      this._addItem('tree', 'scenery', u, m.g, S.solid ? [{r: m.r, h: m.h}] : [], {hp: S.hp, maxHp: S.hp, solid: !!S.solid, color: m.col, height: m.h, grove: true}); } }
  }
  // ---------------------------------------------------------------- kit buildings / set pieces (group buildings: solid, never break)
  _buildKitBuilds() {
    const KT = this.kitTheme(), KC = this.cfg.kits; if (!KT || !KT.builds || !(KC.buildings > 0)) return; const s = KC.building_size_pct / 100;
    for (let i = 0, nBld = this.place ? Placement.count(this, 'building') : Math.min(40, KC.buildings); i < nBld; i++) { const kind = this.pick(KT.builds), b = this._kitBuild(kind, s); if (!b) continue;
      const ph = !(b.modular || b.mat === 'plant' || b.mat === 'stone'); if (ph && this.placeholderSkip && this.placeholderSkip(kind, true)) continue;   // js/destruct3d.js: old builds are drafting placeholders
      const u = this.freeU(b.rad, 60, 'building'); if (!u) continue;
      this.orient(b.g, u, -.15, this.r(0, Math.PI * 2), Math.min(b.rad * .6, 6));
      const cols = b.cols.map(c => ({u: new THREE.Vector3(c[0], 0, c[1]).applyQuaternion(b.g.quaternion).add(b.g.position).normalize(), r: c[2], h: c[3]}));
      this._addItem('building', 'buildings', u, b.g, cols, {solid: true, color: this.pal.rock[0], height: b.h, theme: this.theme, bkind: kind, mat: b.mat, placeholder: ph}); } }   // breakable: js/destruct3d.js
  /* one set piece of the theme, built round its own origin: {g, h, rad (footprint radius, m), cols: [[x, z, r, h]] (local, m)}
     house / tower_house = Medieval Village modular walls (2 m x 3.12 m) on a W x D module grid, corner posts, a round-tile
     roof sized to it, a door, sometimes a second floor / chimney; room = Sci-Fi 4 m cells walled round with one door; pad =
     a round landing pad ringed by tall columns; Building_* = a whole Downtown City building; grand_tree / rock_face = the
     nature kit's giant twisted trees and the Poly Haven rock faces. */
  // a set piece, merged per material with its module table (EnvKits.mergeStructure: a few draw calls, modules still breakable)
  _kitBuild(kind, s, o) { const b = this._kitBuildRaw(kind, s, o); if (b) { let n = 0; b.g.traverse(q => { if (q.userData && q.userData.module) n++; }); b.modular = n > 1; }   // built from modules = breakable piece by piece
    if (b && this.cfg.kits.merge !== false && EnvKits.mergeStructure) EnvKits.mergeStructure(this, b.g); return b; }
  _kitBuildRaw(kind, s, o) {   // o.fit = longest footprint side allowed (m), city buildings only
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); const cols = [], th = this.theme, tint = this.cfg.kits.tint_pct / 100;
    const piece = (kit, name, x, y, z, ry, sc, parent) => { const p = EnvKits.part(kit, name); if (!p) return null;
      const b = EnvKits.build(this, p, sc || 1, {centre: false, tint}); b.g.position.set(x, y, z); b.g.rotation.y = ry || 0; (parent || inner).add(b.g);
      b.g.name = name; b.g.userData.module = name; b.g.userData.mat = EnvKits.matOf(name); return b; };   // one node per module (destruction reads name + mat)
    const grid = (w, d, h, k) => { const st = Math.max(1.4, Math.min(w, d) / 2), nx = Math.max(1, Math.round(w / st)), nz = Math.max(1, Math.round(d / st));
      for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) cols.push([(-w / 2 + (a + .5) * w / nx) * k, (-d / 2 + (c + .5) * d / nz) * k, Math.max(w / nx, d / nz) * .62 * k, h * k]); };
    if (kind === 'house' || kind === 'tower_house') {
      const tower = kind === 'tower_house', W = tower ? 2 : 2 + (this.rnd() < .4 ? 1 : 0), D = tower ? 2 : W + (this.rnd() * 2 | 0), floors = tower ? 3 : 1 + (this.rnd() < .45 ? 1 : 0);
      const brick = this.rnd() < .5, FH = 3.12, sc = s * this.r(.95, 1.1);
      const set = st => st === 0 && brick ? ['Wall_UnevenBrick_Straight', 'Wall_UnevenBrick_Window_Wide_Round', 'Wall_UnevenBrick_Window_Thin_Round', 'Wall_UnevenBrick_Window_Wide_Flat', 'Wall_UnevenBrick_Door_Round']
        : ['Wall_Plaster_Straight', 'Wall_Plaster_Window_Wide_Round', 'Wall_Plaster_Window_Thin_Round', 'Wall_Plaster_WoodGrid', 'Wall_Plaster_Door_Round'];
      const sides = [[W, i => [-W + 1 + 2 * i, D], 0], [W, i => [W - 1 - 2 * i, -D], Math.PI], [D, i => [-W, D - 1 - 2 * i], -Math.PI / 2], [D, i => [W, -D + 1 + 2 * i], Math.PI / 2]];
      const doorAt = (W / 2) | 0;
      for (let st = 0; st < floors; st++) { const y = st * FH, L = set(st);
        sides.forEach(([n, at, ry], si) => { for (let i = 0; i < n; i++) { const [x, z] = at(i), door = st === 0 && si === 0 && i === doorAt;
          const w = piece('village', door ? L[4] : L[(this.rnd() * 4) | 0], x, y, z, ry); if (door && w) { const dr = piece('village', 'Door_1_Round', -.53, .03, -.1, 0, 1, w.g); if (dr) dr.g.userData.door = 1; } } });
        for (const [x, z] of [[-W, -D], [W, -D], [-W, D], [W, D]]) piece('village', 'Corner_ExteriorWide_Wood', x, y, z, 0); }
      const top = floors * FH, roof = tower ? 'Roof_Tower_RoundTiles' : 'Roof_RoundTiles_' + 2 * W + 'x' + 2 * D; const rf = piece('village', roof, 0, top, 0, 0);
      if (!rf) return null;
      if (!tower && this.rnd() < .5) piece('village', 'Prop_Chimney', W - .8, top - 1.2, -D + 1, 0);
      inner.scale.setScalar(sc); grid(W * 2, D * 2, top, sc);
      return {g, h: (top + rf.h * .8) * sc, rad: Math.hypot(W, D) * sc + .5, cols, mat: brick ? 'brick' : 'wood'}; }
    if (kind === 'ruin' || kind === 'colonnade') return this._ruinBuild(kind === 'colonnade', s, g, inner, cols, piece);
    if (kind === 'temple' || kind === 'arcade') return this._templeBuild(kind === 'arcade', s, g, inner, cols, piece);
    if (kind === 'city_block' || kind === 'city_tower') return this._cityBuild(kind === 'city_tower', s, g, inner, cols, piece, grid, o && o.fit);
    if (kind === 'room') {
      const shapes = [[[0, 0]], [[0, 0], [1, 0]], [[0, 0], [1, 0], [2, 0]], [[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [0, 1], [1, 1]]], cells = this.pick(shapes), C = 4, sc = s * this.r(.95, 1.1);
      const has = (a, b) => cells.some(c => c[0] === a && c[1] === b), mx = Math.max(...cells.map(c => c[0])), mz = Math.max(...cells.map(c => c[1]));
      const ox = -mx * C / 2, oz = -mz * C / 2; const walls = ['WallAstra_Straight', 'WallAstra_Straight_Window', 'WallWindow_Straight', 'WallBand_Straight', 'WallAstra_Straight_Divided'];
      const edges = []; cells.forEach(([a, b]) => { const x = ox + a * C, z = oz + b * C;
        piece('scifi', this.pick(['Platform_DarkPlates', 'Platform_Metal2', 'Platform_Squares']), x, .04, z, 0);
        if (!has(a - 1, b)) edges.push([x, z, 0, x - 2, z]); if (!has(a + 1, b)) edges.push([x, z, Math.PI, x + 2, z]);
        if (!has(a, b + 1)) edges.push([x, z, Math.PI / 2, x, z + 2]); if (!has(a, b - 1)) edges.push([x, z, -Math.PI / 2, x, z - 2]);
        if (this.rnd() < .55) piece('scifi', this.pick(['Prop_Computer', 'Prop_Crate3', 'Prop_Barrel_Large', 'Prop_ItemHolder']), x + this.r(-1, 1), 0, z + this.r(-1, 1), this.r(0, 6.28)); });
      const door = (this.rnd() * edges.length) | 0;
      edges.forEach(([x, z, ry, ex, ez], k) => { const along = Math.abs(Math.sin(ry)) > .5 ? [1, 0] : [0, 1];   // the wall runs along x when it closes a +/- z side
        if (k === door) { piece('scifi', 'Door_Frame_Square', ex, 0, ez, along[0] ? 0 : Math.PI / 2);
          for (const q of [-1, 1]) cols.push([(ex + along[0] * q * 2.1) * sc, (ez + along[1] * q * 2.1) * sc, .45 * sc, 5 * sc]); return; }
        piece('scifi', this.pick(walls), x, 0, z, ry);
        for (const q of [-1, 1]) cols.push([(ex + along[0] * q) * sc, (ez + along[1] * q) * sc, 1.1 * sc, 3 * sc]); });
      inner.scale.setScalar(sc); return {g, h: 5 * sc, rad: Math.hypot(mx + 1, mz + 1) * C / 2 * sc + .5, cols, mat: 'metal'}; }
    if (kind === 'pad') { const sc = s * this.r(1, 1.25), n = 2 + (this.rnd() * 3 | 0), a0 = this.r(0, 6.28);
      if (!piece('scifi', 'Platform_Round1', 0, .03, 0, 0)) return null;
      for (let k = 0; k < n; k++) { const a = a0 + k / n * Math.PI * 2, x = Math.cos(a) * 3.6, z = Math.sin(a) * 3.6;
        piece('scifi', 'Column_Large_Straight', x, 0, z, -a, this.r(.55, .8)); cols.push([x * sc, z * sc, .8 * sc, 8 * sc]); }
      for (let k = 0; k < 4; k++) { const a = a0 + (k + .5) / 4 * Math.PI * 2; piece('scifi', 'Prop_Light_Floor', Math.cos(a) * 2.6, .05, Math.sin(a) * 2.6, -a); }
      inner.scale.setScalar(sc); return {g, h: 8 * sc, rad: 4.4 * sc, cols, mat: 'concrete'}; }
    if (kind === 'grand_tree') { const p = EnvKits.part('nature', 'TwistedTree_' + (1 + (this.rnd() * 5 | 0))); if (!p) return null; const sc = s * this.r(.85, 1.15);
      const b = EnvKits.build(this, p, sc, {centre: false, tint}); inner.add(b.g); cols.push([0, 0, 1.1 * sc, b.h]); return {g, h: b.h, rad: 3 * sc, cols, mat: 'plant'}; }
    if (kind === 'rock_face') { const p = EnvKits.part('rocks', this.pick(['rock_face_01_1k', 'rock_face_02_1k'])); if (!p) return null;
      const b = EnvKits.build(this, p, s * this.r(1.8, 2.6), {tint}); inner.add(b.g); grid(b.w, b.d, b.h, 1); return {g, h: b.h, rad: Math.hypot(b.w, b.d) * .42, cols, mat: 'stone'}; }
    if (/^part:/.test(kind)) { const T = EnvKits.THEMES[th], p = EnvKits.part(T.kit, kind.slice(5)); if (!p) return null;   // a whole piece of a baked kit (grand tree, tower)
      const ph = Math.max(.1, p.box.max.y - p.box.min.y), sc = T.grand ? s * this.r(T.grand[0], T.grand[1]) / ph : s * this.r(.5, .62);
      const b = EnvKits.build(this, p, sc, {tint: T.grand ? tint : 0}); inner.add(b.g);
      if (T.grand) cols.push([0, 0, Math.max(.8, Math.min(b.w, b.d) * .08), b.h]); else grid(b.w * .9, b.d * .9, b.h, 1);
      return {g, h: b.h, rad: T.grand ? Math.max(2.5, Math.min(b.w, b.d) * .35) : Math.hypot(b.w, b.d) * .5, cols, mat: EnvKits.matOf(kind.slice(5))}; }
    if (/^Building_/.test(kind)) { const p = EnvKits.part('city', kind); if (!p) return null;
      const b = EnvKits.build(this, p, s * this.r(.5, .62), {tint: 0}); inner.add(b.g); grid(b.w * .9, b.d * .9, b.h, 1); return {g, h: b.h, rad: Math.hypot(b.w, b.d) * .5, cols}; }
    return null; }
  /* Modular city building (2026-12-25, replaces the whole Downtown City Building_* meshes: 18-45k triangles each, one
     solid piece): assembled from the same kit's 2 m x 3 m facade modules on a W x D module grid, one row per floor, so it
     is a fraction of the triangles and every wall / window / column / cornice / roof is its own node for destruction.
     block = brick facades, 2-4 floors; tower = glass / metal facades, 5-7 floors. Ground floor = shop fronts + a door. */
  _cityBuild(tower, s, g, inner, cols, piece, grid, fit) {
    const sc = s * this.r(.92, 1.05), cap = fit ? Math.max(1, Math.floor(fit / (2 * sc))) : 9, FH = 3;   // a side = 2 W m (x sc)
    const W = Math.min(cap, tower ? 3 : 3 + (this.rnd() * 3 | 0)), D = Math.min(cap, tower ? 3 + (this.rnd() < .35 ? 1 : 0) : 3 + (this.rnd() < .5 ? 1 : 0));
    const floors = tower ? 5 + (this.rnd() * 3 | 0) : 2 + (this.rnd() * 3 | 0);
    // (Brick_Plain_* / Metal_Plain_* bake to nothing and Metal_FirstFloor_Wall has a broken red band: left out)
    // facade bays: each column of a side keeps one module up all its floors (reads as architecture, not noise)
    const bays = tower ? ['Metal_FullWindow', 'Metal_FullWindow', 'Trim_Plain_3'] : ['Brick_Window_Square_Single', 'Brick_Window_Square_Single', 'Brick_Window_Trim_Single'];
    const bayOf = {}, bay = (si, i) => bayOf[si + ':' + i] || (bayOf[si + ':' + i] = i % 2 && this.rnd() < .5 ? bays[bays.length - 1] : bays[(this.rnd() * (bays.length - 1)) | 0]);
    const shop = ['Trim_FirstFloor_Window_001', 'Trim_FirstFloor_Wall'];
    const sides = [[W, i => [-W + 1 + 2 * i, D], 0], [W, i => [W - 1 - 2 * i, -D], Math.PI], [D, i => [-W, D - 1 - 2 * i], -Math.PI / 2], [D, i => [W, -D + 1 + 2 * i], Math.PI / 2]];
    const doorAt = (W / 2) | 0, row = st => st === 0 ? 'ground' : 'floor' + st;
    for (let st = 0; st < floors; st++) { const y = st * FH;
      sides.forEach(([n, at, ry], si) => { for (let i = 0; i < n; i++) { const [x, z] = at(i), door = st === 0 && si === 0 && i === doorAt;
        const name = door ? 'DoorFrame_Metal_Single' : st === 0 ? (i % 2 && si > 1 ? shop[1] : shop[0]) : bay(si, i);
        const w = piece('city', name, x, y, z, ry); if (!w) continue; w.g.userData.row = row(st); this._dropInk(w.g);   // facades: the corner columns + cornice carry the outline
        if (door) piece('city', this.pick(['Door_2', 'Door_3']), .5, 0, -.1, 0, 1, w.g); } });
      for (const [x, z] of [[-W, -D], [W, -D], [-W, D], [W, D]]) { const c = piece('city', st === 0 ? 'Trim_Column_Bottom' : st === floors - 1 ? 'Trim_Column_Top' : 'Trim_Column_Center', x, y, z, 0); if (c) c.g.userData.row = row(st); } }
    const top = floors * FH;
    sides.forEach(([n, at, ry]) => { for (let i = 0; i < n; i++) { const [x, z] = at(i), c = piece('city', 'Cornice_Trim_Center', x, top, z, ry); if (c) c.g.userData.row = 'roof'; } });
    const rf = piece('city', 'Roof_4x4', 0, top + .25, 0, 0); if (!rf) return null; rf.g.scale.set(W / 2, 1, D / 2); rf.g.userData.row = 'roof';
    for (let k = 0, n = this.rnd() * 3 | 0; k < n; k++) { const a = piece('city', 'Prop_ACUnit', this.r(-W + 1, W - 1), top + .05, this.r(-D + 1, D - 1), this.pick([0, Math.PI / 2])); if (a) a.g.userData.row = 'roof'; }
    inner.scale.setScalar(sc); grid(W * 2, D * 2, top, sc);
    return {g, h: (top + 1) * sc, rad: Math.hypot(W, D) * sc + .5, cols, mat: tower ? 'glass' : 'brick'}; }
  /* Stone ruins for the nature themes (2026-12-25, Quaternius Modular Dungeon kit 'ruins', CC0): breakable remains instead of
     the removed landmarks. ruin = a roofless hall: a back wall, broken side walls (each 2 m bay 0-2 courses high), corner
     columns (some missing or fallen), an arch doorway, a statue / plinth inside, rubble round it. colonnade = two rows of
     columns 4 m apart (some broken off or fallen), an arch at one end, scattered floor stones. Every piece is a module. */
  // take the ink copies off a kit piece (pieces whose own detail lines already read as outline: half the triangles)
  _dropInk(g) { const ink = EnvKits.inkFor(this), drop = []; g.traverse(o => { if (o.isMesh && o.material === ink) drop.push(o); }); drop.forEach(o => o.parent.remove(o)); }
  _ruinBuild(colonnade, s, g, inner, cols, piece) {
    // walls and arches carry their own dark mortar lines: no ink copy (it would double their ~1,700 / 4,500 triangles)
    const NOINK = /^(Wall_Modular|Arch|Floor_)/;
    const sc = s * this.r(.9, 1.1), P = (n, x, y, z, ry, row) => { const b = piece('ruins', n, x, y, z, ry); if (!b) return null; b.g.userData.row = row || 'ground';
      if (NOINK.test(n)) this._dropInk(b.g); return b; };
    const fallen = (n, x, z, a) => { const b = P(n, x, .65, z, a); if (!b) return; b.g.rotation.set(0, a, Math.PI / 2, 'YXZ'); b.g.position.y = .65;   // tipped over about its base
      const mid = new THREE.Vector3(0, 2, 0).applyEuler(b.g.rotation); cols.push([(x + mid.x) * sc, (z + mid.z) * sc, 1.3 * sc, 1.3 * sc]); };
    const column = (x, z) => { const k = this.rnd(), n = this.pick(['Column', 'Column2']);
      if (k < .15) return; if (k < .3) { fallen(n, x + this.r(-.5, .5), z + this.r(-.5, .5), this.r(0, 6.28)); return; }
      P(n, x, 0, z, this.pick([0, Math.PI / 2])); cols.push([x * sc, z * sc, .7 * sc, 4 * sc]); };
    const rubble = (n, R) => { for (let i = 0; i < n; i++) { const a = this.r(0, 6.28), d = this.r(.6, 1) * R; P(this.pick(['Brick', 'Brick', 'Floor_BricksSeparate']), Math.cos(a) * d, 0, Math.sin(a) * d, this.r(0, 6.28)); } };
    let W, D;
    if (colonnade) { const n = 3 + (this.rnd() * 3 | 0); W = 2.4; D = (n - 1) * 2;
      for (let i = 0; i < n; i++) for (const x of [-W, W]) column(x, -D + i * 4);
      if (this.rnd() < .6) { P('Arch', 0, 0, D + 3, 0); cols.push([-1.8 * sc, (D + 3) * sc, .6 * sc, 4 * sc], [1.8 * sc, (D + 3) * sc, .6 * sc, 4 * sc]); }   // clear of the last column pair
      for (let i = 0; i < 4 + (this.rnd() * 4 | 0); i++) P('Floor_BricksSeparate2', this.r(-W + .5, W - .5), 0, this.r(-D, D), this.r(0, 6.28));
      if (this.rnd() < .5) P('Pedestal2', 0, 0, -D - 1.5, 0);
      rubble(4 + (this.rnd() * 4 | 0), Math.max(W, D) + 1.5); }
    else { W = 2 + (this.rnd() < .5 ? 1 : 0); D = 2 + (this.rnd() < .5 ? 1 : 0);
      const wall = (x, z, ry, courses) => { for (let c = 0; c < courses; c++) { P('Wall_Modular', x, c * 2, z, ry, 'course' + c); }
        if (courses) { if (this.rnd() < .5) P('WallCover_Modular', x, courses * 2, z, ry, 'course' + courses); cols.push([x * sc, z * sc, 1.05 * sc, courses * 2 * sc]); } };
      for (let i = 0; i < W; i++) wall(-W + 1 + 2 * i, -D, 0, i === (W / 2 | 0) && this.rnd() < .5 ? 2 : this.rnd() < .85 ? 1 : 0);   // the back wall stands best (walls are ~1,700 triangles a bay: kept few)
      for (const [sx, ry] of [[-W, Math.PI / 2], [W, Math.PI / 2]]) for (let i = 0; i < D; i++) wall(sx, -D + 1 + 2 * i, ry, this.rnd() < .3 ? 1 : 0);
      for (const [x, z] of [[-W, -D], [W, -D], [-W, D], [W, D]]) column(x, z);
      if (this.rnd() < .65) { P('Arch', 0, 0, D, 0); cols.push([-1.8 * sc, D * sc, .6 * sc, 4 * sc], [1.8 * sc, D * sc, .6 * sc, 4 * sc]); }
      if (this.rnd() < .45) { const pd = P('Pedestal', 0, 0, -D / 3, 0), st = EnvKits.part('ruins', 'Statue_Horse');   // the statue's own pivot sits off the model: centre it from its box
        if (pd && st) { P('Statue_Horse', -(st.box.min.x + st.box.max.x) / 2, pd.h, -D / 3 - (st.box.min.z + st.box.max.z) / 2, 0); cols.push([0, -D / 3 * sc, 1 * sc, 6 * sc]); } }
      else if (this.rnd() < .6) { P('Pedestal2', 0, 0, -D / 3, 0); cols.push([0, -D / 3 * sc, .9 * sc, 2.3 * sc]); }
      for (let i = 0; i < 3 + (this.rnd() * 4 | 0); i++) P('Floor_BricksSeparate2', this.r(-W + .8, W - .8), 0, this.r(-D + .8, D - .8), this.r(0, 6.28));
      rubble(5 + (this.rnd() * 5 | 0), Math.max(W, D) + 1.2); }
    inner.scale.setScalar(sc);
    return {g, h: (colonnade ? 4 : 6) * sc, rad: Math.hypot(W, D) * sc + 1.5, cols, mat: 'stone'}; }
  /* Temples + arcades (2026-12-25) from Quaternius Ultimate Modular Ruins (kit 'ruins2', CC0): 2 m wall bays (broken,
     holed, windowed, overgrown), 4 m arch walls, free-standing arches, square / round columns, stairs, fox / stag statues.
     Every piece is its own module (row 'course0' / 'course1' / 'ground'), so the destruction thread can break it bay by bay.
     temple = a roofless hall, W x D bays, entered through an arch wall up a flight of stairs, a statue at the back;
     arcade = a run of 3-5 arches in one style (some fallen to bare columns), sometimes a second run behind it.
     Walls, arches, stairs and floors bring their own dark edges: no ink copy (~20k triangles a building). */
  _templeBuild(arcade, s, g, inner, cols, piece) {
    const NOINK = /^(Wall|Window|Arch|Stairs|Floor|Curve|Grass|Statue_Stag)/;   // grass blades / antlers go black under an ink shell
    let T = 0; const CAP = 22000, later = [];   // triangles: the frame (walls, arches, columns, stairs, statue) always goes in; extras queue in `later` and stop at the cap
    const sc = s * this.r(.9, 1.1), P = (n, x, y, z, ry, row, k) => { const q = EnvKits.part('ruins2', n); if (!q) return null;
      const b = piece('ruins2', n, x, y, z, ry, k); if (!b) return null; T += q.tris * (NOINK.test(n) ? 1 : 2); b.g.userData.row = row || 'ground';
      b.g.userData.mat = EnvKits.matOf(n) === 'plant' ? 'plant' : 'stone';   // all of it is stone (matOf reads Column_Round as sci-fi metal, Floor as concrete)
      if (NOINK.test(n)) this._dropInk(b.g); return b; };
    const extra = (n, x, y, z, ry, row, then) => later.push([n, x, y, z, ry, row, then]);
    const col = (x, z, r, h) => cols.push([x * sc, z * sc, r * sc, h * sc]);
    const statue = (n, x, z, ry, k) => { const q = EnvKits.part('ruins2', n); if (!q) return;   // the stag's pivot sits off the model: centre it from its box
      if (n === 'Statue_Stag') ry += Math.PI / 2;   // the stag looks down its local -x, the fox down +z
      const cx = (q.box.min.x + q.box.max.x) / 2 * k, cz = (q.box.min.z + q.box.max.z) / 2 * k, c = Math.cos(ry), sn = Math.sin(ry);
      P(n, x - (cx * c + cz * sn), 0, z - (-cx * sn + cz * c), ry, 'ground', k); col(x, z, 1, 3.8); };
    const fallen = (n, x, z, a) => { const b = P(n, x, .33, z, a); if (!b) return; b.g.rotation.set(0, a, Math.PI / 2, 'YXZ'); b.g.position.y = .33;   // tipped over about its base
      const mid = new THREE.Vector3(0, 2, 0).applyEuler(b.g.rotation); col(x + mid.x, z + mid.z, 1.1, .7); };
    const column = (x, z, n) => { const k = this.rnd(); n = n || this.pick(['Column_Square', 'Column_Round']);
      if (k < .12) return; if (k < .27) { fallen(n, x + this.r(-.4, .4), z + this.r(-.4, .4), this.r(0, 6.28)); return; }
      if (k < .45) { P('Column_Round_Short', x, 0, z, 0); col(x, z, .45, 1.9); return; }
      P(n, x, 0, z, this.pick([0, Math.PI / 2])); col(x, z, .5, 4); };
    const litter = (n, R) => { for (let i = 0; i < n; i++) { const a = this.r(0, 6.28), d = this.r(.55, 1) * R;
      extra(this.pick(['Bricks', 'Bricks', 'Brick', 'Brick', 'Pot1_Broken', 'Bush_Round', 'Grass', 'Grass']), Math.cos(a) * d, 0, Math.sin(a) * d, this.r(0, 6.28)); } };
    const FLOOR = ['Floor_Squares', 'Floor_SquareLarge', 'Floor_Diamond', 'Floor_Hole_Corner'];
    let W, D, reach = 0;
    if (arcade) { const n = 3 + (this.rnd() * 3 | 0), two = n === 3 && this.rnd() < .5, style = this.pick(['Arch_Round', 'Arch_Round_RoundColumn', 'Arch_Gothic']), SP = 3.1;
      W = n * SP / 2; D = two ? 2.2 : .6; const rows = two ? [-2, 2] : [0];
      for (const z of rows) for (let i = 0; i < n; i++) { const x = -W + SP / 2 + i * SP;
        if (this.rnd() < .22) { column(x - 1.3, z, 'Column_Round'); column(x + 1.3, z, 'Column_Round'); continue; }   // the arch fell: its legs stand (or lie) alone
        P(style, x, 0, z, 0, 'course0'); col(x - 1.4, z, .45, 3.6); col(x + 1.4, z, .45, 3.6); }
      if (this.rnd() < .4) { const e = this.pick([-1, 1]); statue(this.pick(['Statue_Fox', 'Statue_Stag']), e * (W + 1.6), 0, -e * Math.PI / 2, .8); reach = 1.2; }
      const cells = Math.floor(W);   // floor: one tile per 2 m cell along the run, on the arch line(s)
      for (const z of rows) for (let c = 0; c < cells; c++) if (this.rnd() < .45) extra(this.pick(FLOOR), -cells + 1 + 2 * c, .02, z, this.pick([0, Math.PI / 2]));
      litter(5 + (this.rnd() * 5 | 0), Math.max(W, D) + 1.2); }
    else { W = 3 + (this.rnd() < .5 ? 1 : 0); D = 2 + (this.rnd() < .5 ? 1 : 0);
      const BAY = ['Wall', 'Wall', 'Wall_Broken', 'Wall_Hole', 'Window_Open', 'Wall_Overgrown', 'Window_Bars_Overgrown', 'Wall_Double_Broken'];
      const bay = (x, z, ry, gap) => { if (this.rnd() < gap) return; const n = this.pick(BAY), o = n === 'Wall_Double_Broken' ? .25 : 0; P(n, x - o * Math.sin(ry), 0, z - o * Math.cos(ry), ry, 'course0');   // the double wall is centred in its thickness: pushed out onto the wall line
        const tall = n === 'Wall_Double_Broken' ? 1 : 2; col(x, z, 1.05, tall); const ci = cols.length - 1;
        if (tall === 2 && this.rnd() < .25) { const up = this.pick(['Wall_Broken', 'Wall_Overgrown', 'Wall_Half']);   // Wall_Half's thickness runs the other way: turned round
          extra(up, x, 2, z, up === 'Wall_Half' ? ry + Math.PI : ry, 'course1', () => { cols[ci][3] = 4 * sc; }); } };
      for (let i = 0; i < W; i++) bay(-W + 1 + 2 * i, -D, 0, .12);   // the back wall stands best
      for (const [sx, ry] of [[-W, Math.PI / 2], [W, -Math.PI / 2]]) for (let i = 0; i < D; i++) bay(sx, -D + 1 + 2 * i, ry, .35);
      P(this.pick(['Wall_ArchRound', 'Wall_ArchRound_Broken', 'Wall_ArchRound_Overgrown', 'Wall_ArchRound_Overgrown_Broken']), 0, 0, D, Math.PI, 'course0');
      col(-1.6, D, .6, 4); col(1.6, D, .6, 4);
      for (let x = 2; x < W; x += 2) for (const e of [-1, 1]) { if (W - x >= 2) bay(e * (x + 1), D, Math.PI, .4); }
      if (W % 2) for (const e of [-1, 1]) if (this.rnd() < .7) { P('Wall_Half', e * (W - .5), 0, D, 0, 'course0'); col(e * (W - .5), D, .6, 2); }   // ry 0: flush with the arch wall's face
      for (const [x, z] of [[-W, -D], [W, -D], [-W, D], [W, D]]) column(x, z, 'Column_Square');
      if (this.rnd() < .7) P('Stairs', 0, 0, D + 1.27, Math.PI / 2);   // the flight climbs along its local +x: turned so the top step meets the arch
      if (this.rnd() < .65) statue(this.pick(['Statue_Fox', 'Statue_Fox', 'Statue_Stag']), 0, -D + 1.4, 0, .8);
      for (let i = -W + 1; i < W; i += 2) for (let j = -D + 1; j < D; j += 2) if (this.rnd() < .35) extra(this.pick(FLOOR), i, .02, j, this.pick([0, Math.PI / 2, Math.PI]));
      litter(6 + (this.rnd() * 5 | 0), Math.max(W, D) + 1.3); }
    for (const [n, x, y, z, ry, row, then] of later) { const q = EnvKits.part('ruins2', n);   // extras in order: upper courses, floor, rubble
      if (!q || T + q.tris * (NOINK.test(n) ? 1 : 2) > CAP) continue; if (P(n, x, y, z, ry, row) && then) then(); }
    inner.scale.setScalar(sc);
    return {g, h: 4.6 * sc, rad: (Math.hypot(W, D) + reach) * sc + 1.5, cols, mat: 'stone'}; }
  // ---------------------------------------------------------------- hits on items
  cfgOf(it) { return it.group === 'pillars' ? this.cfg.pillars : it.group === 'scenery' ? this.cfg.scenery : null; }
  // dmg = damage of a hit / shot / blast, speed = px/s of a thrown fighter (0 if none). dir = planet tangent (optional).
  // Returns 'break', 'chip', 'block' (unbreakable) or null (dead / no effect).
  hitItem(it, dmg, speed, dir) {
    if (it.dead) return null; const C = this.cfgOf(it); if (!it.breakable || !C) return 'block';
    if ((speed && speed >= C.break_speed) || dmg >= C.break_damage) { this.breakItem(it, dir, Math.max(dmg, speed / 40)); return 'break'; }
    const chip = dmg * (C.chip_pct == null ? 100 : C.chip_pct) / 100; it.hp -= chip;
    if (it.hp <= 0) { this.breakItem(it, dir, dmg); return 'break'; }
    // wobble on a chip
    it.wob = 1; return 'chip'; }
  breakItem(it, dir, power) {
    if (it.dead) return; it.dead = true; it.mesh.visible = false; this.setFade(it, 1); const C = this.cfgOf(it);
    if (this.onBreak) { try { this.onBreak(it, dir, power); } catch (e) { console.error(e); } }   // the game's camera (destruction shot)
    it.regrowAt = C && C.regrow_s > 0 ? this.time + C.regrow_s : 0;
    // debris: chunks of the item fly off (planet gravity pulls them back), dust
    const n = it.kind === 'pillar' ? 12 : it.kind === 'tree' ? 8 : 7; const base = it.u.clone().multiplyScalar(this.R + this.hU(it.u));
    const col = it.kind === 'tree' ? [this.pal.trunk, it.color] : [it.color, this.pal.rock[1]];
    for (let i = 0; i < n; i++) { const sz = this.r(.2, .55) * (it.kind === 'pillar' ? 1.4 : 1); const geo = new THREE.DodecahedronGeometry(sz, 0); this.geos.push(geo);
      const m = this.inked(geo, it.kind === 'crystal' ? this.basic(it.color) : this.toon(col[i % 2]));
      const p = base.clone().addScaledVector(it.u, this.r(.3, it.height)); m.position.copy(p); this.root.add(m);
      const t = new THREE.Vector3(this.r(-1, 1), this.r(-1, 1), this.r(-1, 1)); t.addScaledVector(it.u, -t.dot(it.u)).normalize();
      const v = t.multiplyScalar(this.r(2, 6)).addScaledVector(it.u, this.r(3, 9)); if (dir) v.addScaledVector(dir, this.r(4, 10) * Math.min(2, (power || 20) / 30));
      this.debris.push({m, v, life: this.r(1.4, 2.4), t: 0, spin: new THREE.Vector3(this.r(-8, 8), this.r(-8, 8), this.r(-8, 8)), sz}); }
    for (let i = 0; i < 6; i++) this._puff(it.u, this.r(.2, it.height * .7), this.pal.fog || 0xaaaaaa); }
  _puff(u, h, col) { const g = new THREE.IcosahedronGeometry(this.r(.5, 1), 0); this.geos.push(g); const m = new THREE.Mesh(g, nb(this.basic(col, {transparent: true, opacity: .45, depthWrite: false}).clone()));
    m.position.copy(u).multiplyScalar(this.R + this.hU(u) + h); this.root.add(m); const t = new THREE.Vector3(this.r(-1, 1), this.r(-1, 1), this.r(-1, 1)); t.addScaledVector(u, -t.dot(u));
    this.debris.push({m, v: t.multiplyScalar(this.r(1, 3)).addScaledVector(u, this.r(.5, 2)), life: this.r(.6, 1.1), t: 0, puff: true}); }
  // blast at planet spot u: radius m, damage. Returns how many items it broke.
  blastU(u, radius, dmg) { let n = 0; for (const it of this.items) { if (it.dead || !it.breakable) continue; const d = it.u.angleTo(u) * this.R; if (d > radius + 1) continue;
      const dir = it.u.clone().sub(u); dir.addScaledVector(it.u, -dir.dot(it.u)); if (dir.lengthSq() > 1e-9) dir.normalize();
      if (this.hitItem(it, dmg * (1 - .5 * Math.min(1, d / (radius + 1))), 0, dir.lengthSq() ? dir : null) === 'break') n++; }
    return n; }
  // ---------------------------------------------------------------- ground damage
  _mark(o) { const G = this.cfg.ground; this.marks.push(o); this.root.add(o.m); o.born = this.time; o.fade = G.fade_s;
    while (this.marks.length > G.max_marks) this._dropMark(this.marks.shift()); }
  _dropMark(x) { this.root.remove(x.m); if (x.cover) { this._showCover(x.cover); x.cover = null; } if (x.own) { x.own.geos.forEach(g => g.dispose()); x.own.mats.forEach(m => m.dispose()); } }
  _decalMat(c, op) { return nb(new THREE.MeshBasicMaterial({color: c, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2})); }
  /* Cut-in bowls (Daniel 2026-11-25: craters with real depth). A bowl = a stadium round a segment (half length hl along
     its local x = dir, radius w), dug `depth` m into the planet at u, with a raised broken lip `lipH` m round it.
     Drawn through the stencil buffer so it really looks cut into the ground:
       1. ground (renderOrder -8) as usual;
       2. masks (-7): each hole's opening lying on the ground surface, no colour, stencil = 1 where it is visible;
       3. depth reset (-6): the same openings again, stencil == 1 only, writing the FAR depth: the ground's depth is
          gone inside every visible opening;
       4. bowls (-5): the insides of the holes, stencil == 1 only, normal depth test: the nearest bowl surface wins, so
          a ray through one opening can carry on into the next trench piece (open ends) and a far hole never shows
          through near ground. They write their depth, so fighters, pillars and FX drawn later sit in front of / behind
          them correctly;
       5. lip (0): ordinary geometry round the outline (the near lip hides part of the hole, like a real rim).
     Two outlines:
     - round (craters, knockback trenches): a stadium round a segment, rings x rays, irregular (per-ray jitter);
     - flat (`cut`, FX trenches / furrows): a straight piece cut square at both ends, the lip only along its sides. Pieces
       laid end to end (planet.js fxFurrow) share their end lines exactly, so they join into one seamless trench.
     The three materials are shared by every hole (this.mats.dig*). */
  _bowl(u, dir, hl, w, depth, lipH, kind, cut, caps) {
    const g = new THREE.Group(); this.orient(g, u, 0, dir ? 0 : null);
    if (dir) { const local = dir.clone().applyQuaternion(g.quaternion.clone().invert()); g.rotateY(Math.atan2(-local.z, local.x)); }
    const R = this.R, crater = kind === 'crater';
    const sph = (x, z) => Math.sqrt(Math.max(0, R * R - x * x - z * z)) - R;   // the sphere's surface in the bowl's frame
    // + the terrain under that spot, measured from the ground at the middle (where the group stands)
    const hc = this.terrOn ? this.hU(u) : 0, gq = g.quaternion.clone(), gc = u.clone().normalize().multiplyScalar(R), tv = new THREE.Vector3();
    const gy = this.terrOn ? (x, z) => { const y = sph(x, z); tv.set(x, y, z).applyQuaternion(gq).add(gc); return y + this.hU(tv) - hc; } : sph;
    const across = (a, b, n) => { const o = []; for (let i = 0; i <= n; i++) o.push(a + (b - a) * i / n); return o; };
    const own = {geos: [], mats: []}, fadeGeos = [], M = this._digMats();
    const dirt = new THREE.Color(this.pal.dirt), floor = dirt.clone().multiplyScalar(.42), ink = new THREE.Color(0x0c0a10), burnt = new THREE.Color(0x1c130d);
    const top = dirt.clone().multiplyScalar(1.18), base = new THREE.Color(this.pal.ground[0]).lerp(dirt, .5), LS = [.97, 1.07, 1.2, 1.42], LH = [0, 1, .55, 0];
    const prof = s => crater ? 1 - Math.pow(Math.min(1, s), 2.6) : 1 - s * s;
    const lm = this.mats.lipv || (this.mats.lipv = nb(new THREE.MeshToonMaterial({vertexColors: true, gradientMap: this.grad})));
    // flat-shaded (faceted toon, like the ground); y split into the sphere surface + the dug / raised part for the fade
    const facet = geo => { const n = geo.toNonIndexed(); geo.dispose(); n.computeVertexNormals(); const p = n.attributes.position, yb = new Float32Array(p.count), yo = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) { yb[i] = gy(p.getX(i), p.getZ(i)); yo[i] = p.getY(i) - yb[i]; } fadeGeos.push({geo: n, yb, yo}); own.geos.push(n); return n; };
    /* One outline shape S = {NC columns, wrap, at(s, k) -> [x, z], straight: rows run across (+z .. -z) instead of out from
       the middle}, built into parent: mask + depth reset, bowl, lip. Triangles (a, b, c) + (b, d, c) face up. */
    const build = (S, parent) => {
      const grid = (rows, fn) => { const pos = [], col = [], idx = [], n = S.wrap ? S.NC : S.NC - 1, NC = S.NC;
        rows.forEach((s, j) => { for (let k = 0; k < NC; k++) { const [x, z] = S.at(s, k), o = fn(s, j, k, x, z); pos.push(x, o[0], z); if (o[1]) col.push(o[1].r, o[1].g, o[1].b); } });
        for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < n; k++) { const a = j * NC + k, b = j * NC + (k + 1) % NC, c = a + NC, d = b + NC; idx.push(a, b, c, b, d, c); }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        if (col.length) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); return geo; };
      // 2. mask + 3. depth reset
      const mg = grid(S.straight ? [1, 0, -1] : [0, .5, 1], (s, j, k, x, z) => [gy(x, z) + .03]); own.geos.push(mg);
      const mask = new THREE.Mesh(mg, M.mask), reset = new THREE.Mesh(mg, M.reset); mask.renderOrder = -7; reset.renderOrder = -6; parent.add(mask, reset);
      // 4. bowl: dirt at the rim -> dark floor (+ a scorched middle in a crater), a dark ink band just inside the rim
      const rows = S.straight ? [1, .94].concat(across(.8, -.8, 6), [-.94, -1]) : across(0, .94, 6).concat([1]);
      const bg = facet(grid(rows, (s, j, k, x, z) => { const a = Math.abs(s), c = floor.clone().lerp(dirt, Math.pow(a, 1.6));
        if (crater && a < .4) c.lerp(burnt, (1 - a / .4) * .7); if (a > .93) c.lerp(ink, .75);
        return [gy(x, z) - depth * prof(a) * (S.rough && a > 0 && a < 1 ? 1 + (this.rnd() - .5) * .16 : 1), c]; }));
      const bowl = new THREE.Mesh(bg, M.bowl); bowl.renderOrder = -5; parent.add(bowl);
      // 5. lip: starts just inside the rim and a little below the ground (no sliver of ground at the edge), peaks just
      //    outside it, slopes back to the ground; broken (per-column height)
      if (lipH > .005) {
        const lj = []; for (let k = 0; k < S.NC; k++) lj.push(this.rnd() < .18 ? this.r(.15, .45) : this.r(.75, 1.3));
        const lipY = (j, k, x, z) => gy(x, z) + (j === 0 ? -.05 : lipH * LH[j] * lj[k] + (j === 3 ? .012 : 0)), lipC = j => j === 3 ? base : j === 0 ? dirt : top;
        if (S.straight) {   // two strips along the sides (rows ordered +z -> -z on each)
          parent.add(new THREE.Mesh(facet(grid(LS.slice().reverse(), (s, j, k, x, z) => { const i = 3 - j; return [lipY(i, k, x, z), lipC(i)]; })), lm));
          parent.add(new THREE.Mesh(facet(grid(LS.map(s => -s), (s, j, k, x, z) => [lipY(j, k, x, z), lipC(j)])), lm));
        } else parent.add(new THREE.Mesh(facet(grid(LS, (s, j, k, x, z) => [lipY(j, k, x, z), lipC(j)])), lm));
      }
    };
    let main;
    // a straight piece reaches ext past both ends: neighbours that turn a little overlap instead of leaving a wedge gap
    // at the bend (same cross profile, so a straight overlap is invisible)
    const ext = cut ? w * .6 : 0, hx = hl + ext;
    if (cut) {   // straight piece: columns along x, s across (+ = +z side)
      const NC = Math.max(2, Math.ceil(hx * 2 / .5) + 1); main = {NC, wrap: false, straight: true, at: (s, k) => [-hx + 2 * hx * k / (NC - 1), s * w]};
    } else {     // round: rays round the segment, a broken irregular rim (jitter smoothed so it reads as rock, not noise)
      const NC = crater ? 30 : 24; let jit = []; for (let k = 0; k < NC; k++) jit.push(1 + (this.rnd() - .5) * (crater ? .3 : .14));
      jit = jit.map((v, k) => (jit[(k + NC - 1) % NC] + 2 * v + jit[(k + 1) % NC]) / 4);
      main = {NC, wrap: true, rough: true, at: (s, k) => { const f = (k + .5) / NC * Math.PI * 2, c = Math.cos(f), r = s * w * jit[k]; return [(c >= 0 ? hl : -hl) + r * c, r * Math.sin(f)]; }};
    }
    build(main, g);
    // half-round end caps of a straight piece (same cross profile as the piece, so they meet it without a seam); each in
    // its own group so a trench that grows on hides the old end cap (planet.js)
    const capG = {};
    if (cut) for (const side of caps || []) { const cx = side === 'end' ? hx : -hx, f0 = side === 'end' ? -Math.PI / 2 : Math.PI / 2, NC = 10;
      const cg = new THREE.Group(); g.add(cg); capG[side] = cg;
      build({NC, wrap: false, at: (s, k) => { const f = f0 + Math.PI * k / (NC - 1); return [cx + s * w * Math.cos(f), s * w * Math.sin(f)]; }}, cg); }
    // loose rocks round the rim of a crater
    if (crater) for (let i = 0; i < Math.min(10, 3 + w * 2); i++) { const k = (this.rnd() * main.NC) | 0, sz = this.r(.06, .14) * Math.min(3, w), [x, z] = main.at(this.r(1.05, 1.45), k);
      const geo = new THREE.DodecahedronGeometry(sz, 0), m = nb(this.toon(this.pal.rock[1], {transparent: true}).clone()); own.geos.push(geo); own.mats.push(m);
      const b = new THREE.Mesh(geo, m); b.position.set(x, gy(x, z) + sz * .3, z); g.add(b); }
    // the hole's shape for holeAt (groundsense.js: a fighter over it stands on nothing): a stadium round the segment
    const hole = {u: u.clone().normalize(), dir: dir ? dir.clone().normalize() : null, hl: hx, w, depth, crater};
    return {m: g, kind, own, fadeGeos, caps: capG, cover: this._hideCover(g, hx, w), hole};
  }
  /* depth (m) the ground is dug down at the flat sim-plane spot (scene x, z) by a crater / trench (_bowl), filling back
     in with the mark's fade; 0 = undug. The walk height (hFlat) ignores holes, so a fighter standing over one is drawn
     at the rim height over the hole (Daniel 2026-12-05: "standing on nothing"); groundsense.js reads this. */
  holeAt(x, z) {
    if (!this.marks.length) return 0; let best = 0; const u = this.surfaceU(x, z), t = new THREE.Vector3();
    for (const mk of this.marks) { const H = mk.hole; if (!H) continue;
      t.copy(u).sub(H.u); t.addScaledVector(H.u, -t.dot(H.u)).multiplyScalar(this.R);   // tangent offset from the hole's middle (m)
      const along = H.dir ? t.dot(H.dir) : 0, across = Math.sqrt(Math.max(0, t.lengthSq() - along * along));
      const s = Math.hypot(Math.max(0, Math.abs(along) - H.hl), across) / H.w; if (s >= 1) continue;
      const left = mk.fade > 0 ? mk.fade - (this.time - mk.born) : 1e9, k = left < 2 ? Math.max(0, left / 2) : 1;
      best = Math.max(best, H.depth * (H.crater ? 1 - Math.pow(s, 2.6) : 1 - s * s) * k); }
    return best; }
  _digMats() { const m = this.mats; if (m.digMask) return {mask: m.digMask, reset: m.digReset, bowl: m.digBowl};
    m.digMask = nb(new THREE.MeshBasicMaterial({colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp}));
    m.digReset = new THREE.ShaderMaterial({colorWrite: false, depthWrite: true, depthFunc: THREE.AlwaysDepth, stencilWrite: true, stencilRef: 1,
      stencilFunc: THREE.EqualStencilFunc, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position.z = gl_Position.w * 0.999999; }',
      fragmentShader: 'void main() { gl_FragColor = vec4( 0.0 ); }'});
    m.digBowl = nb(new THREE.MeshToonMaterial({vertexColors: true, gradientMap: this.grad, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc}));
    return {mask: m.digMask, reset: m.digReset, bowl: m.digBowl}; }
  crater(u, size) { const G = this.cfg.ground; if (!G.enabled || !G.craters) return; const r = size * G.crater_pct / 100; if (r < .2) return;
    this._mark(this._bowl(u, null, 0, r, r * G.crater_depth_pct / 100, r * .2 * G.lip_pct / 100, 'crater'));
    if (G.debris) this.kick(u, null, Math.min(8, 2 + r * 2), 8 + r * 4); }
  // len = length along dir (m), w = half width (m); opts {depth (x the setting), lip (x), kind 'trench' | 'streak', debris (rocks),
  // cut: square ends (pieces laid end to end join seamlessly; needs dir), caps: ['start', 'end'] half-round ends of a cut piece}
  // Returns the mark (its .caps.end / .caps.start groups can be hidden when the trench grows on), or undefined.
  trench(u, dir, len, w, opts) { const G = this.cfg.ground; if (!G.enabled || !G.trenches) return; opts = opts || {};
    const d = 2 * w * G.trench_depth_pct / 100 * (opts.depth == null ? 1 : opts.depth), lip = w * .3 * G.lip_pct / 100 * (opts.lip == null ? 1 : opts.lip);
    const mk = this._bowl(u, dir, len / 2, w, d, lip, opts.kind || 'trench', !!(opts.cut && dir && len > .05), opts.caps); this._mark(mk);
    if (G.debris) this.kick(u, dir, opts.debris == null ? 2 : opts.debris, 6 + w * 6);
    return mk; }
  // dirt kicked up at u: n small rocks thrown (along dir when given, else all round) + a puff of dust; power ~ m/s
  kick(u, dir, n, power) { n = Math.round(n) || 0; if (n <= 0) return;
    const base = u.clone().multiplyScalar(this.R + this.hU(u) + .1), col = [this.pal.dirt, this.pal.rock[1]];
    for (let i = 0; i < n; i++) { const sz = this.r(.07, .2) * Math.min(2, (power || 8) / 10 + .5), geo = new THREE.DodecahedronGeometry(sz, 0); this.geos.push(geo);
      const m = this.inked(geo, this.toon(col[i % 2])); m.position.copy(base); this.root.add(m);
      const t = new THREE.Vector3(this.r(-1, 1), this.r(-1, 1), this.r(-1, 1)); t.addScaledVector(u, -t.dot(u)); if (t.lengthSq() > 1e-9) t.normalize();
      const v = t.multiplyScalar(this.r(.5, 1.5) * (power || 8) * .25).addScaledVector(u, this.r(.5, 1) * (power || 8) * .6); if (dir) v.addScaledVector(dir, this.r(.3, .9) * (power || 8) * .5);
      this.debris.push({m, v, life: this.r(.9, 1.6), t: 0, spin: new THREE.Vector3(this.r(-9, 9), this.r(-9, 9), this.r(-9, 9)), sz}); }
    this._puff(u, this.r(.1, .4), this.pal.fog || 0xaaaaaa); }
  scorch(u, size) { const G = this.cfg.ground; if (!G.enabled || !G.scorch) return; const g = new THREE.Group(); this.orient(g, u, .02);
    const m = new THREE.Mesh(new THREE.CircleGeometry(size, 12), this._decalMat(0x0a0806, .55)); m.rotation.x = -Math.PI / 2; g.add(m); this.geos.push(m.geometry); this._mark({m: g, kind: 'scorch'}); }
  /* ---------------------------------------------------------------- water (Daniel 2026-12-06)
     Bodies of water: lakes in randomly picked valleys (lake_chance %, from the world seed) and / or one sea round the whole
     globe (sea_level_m). Each body b = {kind, c (planet-space centre), capM / cosCap (the area it may cover), floor / full
     (ground height of the bottom / of a full surface, m), amount (0..1 of full: the hidden amount of water), shown (amount
     eased for drawing; the level the game reads), sizeK}. Surface height = floor + (full - floor) * sqrt(shown) (a bowl:
     volume ~ depth²).
     - Below splash_speed (px/s) an entry / movement only ripples out from where it is (waves in the vertex shader: up to
       WRIP rings per body, each from its own spot and time).
     - Faster = a splash: spray drops fly away from the entry point (forward along the way it was moving, outward all
       round, up), a big ring wave, and water leaves the body. The body's HIDDEN HOLD = hold_px_s x sizeK x amount (sea:
       sea_hold_px_s x amount): a splash at least that fast throws out ALL of it (the valley empties, the spray flies off
       the whole surface); slower ones throw out amount x ((speed - splash) / (hold - splash))^1.5 x splash_loss_pct. As the
       amount drops the hold drops with it, so a drained lake empties ever more easily.
     - Every drop carries its share of the thrown water; one landing back inside a lake's valley (under its full line) or
       in the sea gives rainback_pct % of it back to that body. Drops landing on dry ground are lost.
     The game side (planet.js) feeds fighters, shots and FX in through waterHit and reads levels through waterFlat. */
  _planWater() {
    const Wt = this.cfg.water, P = this.cfg.planet, R = this.R; this.waters = []; this.waterOn = false; this.drops = []; this.wTime = {value: 0};
    if (!Wt || !Wt.enabled || !P.enabled) return;
    const rnd = rngOf(this.seed * 11 + 5), seaFull = Wt.sea ? Wt.sea_level_m : -Infinity;
    for (const v of this.tValleys || []) { if (!v.always && rnd() * 100 >= Wt.lake_chance) continue;
      const c = v.reduce((a, b) => a.add(b.c), new THREE.Vector3()).normalize(); let capM = 0;
      for (const b of v) capM = Math.max(capM, c.angleTo(b.c) * R + b.r); capM += 1.5;
      const S0 = this._disk(c, capM, v.dabs ? 24 : 14), S = v.dabs ? S0.filter(s => v.dabs.some(q => q.c.distanceTo(s.u) * R < q.r)) : S0; let floor = Infinity; for (const s of S) floor = Math.min(floor, s.h);
      let rim = Infinity; for (const q of this._ring(c, capM, 40)) rim = Math.min(rim, this.hU(q));   // never spills past its area
      const full = v.level != null ? (v.always ? v.level : Math.min(v.level, rim - .15)) : floor + (rim - .15 - floor) * Math.max(0, Math.min(100, Number.isFinite(v.fill) ? v.fill : Wt.fill_pct)) / 100;   // v.fill: the Asset painter's Water brush (v is an array: v.fill alone is its method)
      if (full - floor < .35 || full <= seaFull + .05) continue;
      let vol = 0; const cell = Math.PI * capM * capM / S0.length; for (const s of S) if (s.h < full) vol += (full - s.h) * cell;
      this.waters.push({kind: 'lake', c, capM, cosCap: Math.cos(Math.min(Math.PI, capM / R)), floor, full, amount: 1, shown: 1, vol, color: v.color, lava: !!v.lava, region: v.region, painted: !!v.painted, run: v.run, dabs: v.dabs,
        sizeK: Math.max(.35, Math.min(4, Math.sqrt(vol / 900)))}); }
    if (Wt.sea) this.waters.push({kind: 'sea', c: new THREE.Vector3(0, 1, 0), capM: Math.PI * R, cosCap: -2, full: Wt.sea_level_m,
      floor: Math.min(Wt.sea_level_m - 1, -(this.cfg.terrain.valley_depth_m || 9) * 1.4 - 1), amount: 1, shown: 1, vol: Infinity, sizeK: 1});
    this.waterOn = this.waters.length > 0;
  }
  // u lies in the area body b may cover: its disk, or (running water, js/flow3d.js) only where it was painted
  _inB(b, u) { if (u.x * b.c.x + u.y * b.c.y + u.z * b.c.z < b.cosCap) return false; return !b.dabs || b.dabs.some(q => q.c.distanceTo(u) * this.R < q.r + .3); }
  // ground samples {u, h} on a grid over a disk of radius rad (m) round u (n per side of the middle)
  _disk(u, rad, n) { const t1 = new THREE.Vector3(Math.abs(u.y) < .9 ? 0 : 1, Math.abs(u.y) < .9 ? 1 : 0, 0).cross(u).normalize(), t2 = new THREE.Vector3().crossVectors(u, t1), out = [];
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const x = i / n * rad, z = j / n * rad; if (x * x + z * z > rad * rad) continue;
      const q = u.clone().addScaledVector(t1, x / this.R).addScaledVector(t2, z / this.R).normalize(); out.push({u: q, h: this.hU(q)}); }
    return out; }
  levelOf(b, full) { return b.floor + (b.full - b.floor) * (full ? 1 : Math.sqrt(Math.max(0, b.shown))); }
  // the hidden hold of body b right now (px/s): a splash at least this fast empties it
  holdOf(b) { const Wt = this.cfg.water; return b.lava ? Infinity : b.kind === 'sea' ? Wt.sea_hold_px_s * b.amount : Wt.hold_px_s * (Wt.size_holds ? b.sizeK : 1) * b.amount; }
  // planet-space unit u with ground height h (m) -> the deepest water over it {b, level, depth} or null
  waterU(u, h) { if (!this.waterOn) return null; if (h == null) h = this.hU(u); let best = null;
    for (const b of this.waters) { if (b.shown <= .002) continue; if (!this._inB(b, u)) continue;
      const L = this.levelOf(b); if (h < L && (!best || L - h > best.depth)) best = {b, level: L, depth: L - h}; }
    return best; }
  // flat sim spot (scene units) -> {b, level, depth, ground (m), u} or null
  waterFlat(x, z) { if (!this.waterOn) return null; const u = this.surfaceU(x, z), h = this.hFlat(x, z), w = this.waterU(u, h);
    if (w) { w.ground = h; w.u = u; } return w; }
  // the basin a drop landing at u falls into (a lake's valley under its full line, or the sea), or null
  basinU(u, h) { for (const b of this.waters) { if (!this._inB(b, u)) continue; if (h < b.full) return b; } return null; }
  // placement: would u be under a full lake / the sea?
  wetU(u) { if (!this.waterOn) return false; const h = this.hU(u);
    return this.waters.some(b => this._inB(b, u) && h < b.full - .05); }
  _buildWater() {
    if (!this.waterOn) return; this.waters.forEach((b, bi) => this._waterMesh(b, 'water' + bi)); this._buildDrops(); }
  // the surface of body b (its material = this.mats[key])
  _waterMesh(b, key) { const R = this.R, pal = this.pal, Wt = this.cfg.water, foam = new THREE.Color(b.lava ? 0xffe27a : pal.foam || 0xffffff);
    const op = b.lava ? 1 : 1 - Math.max(0, Math.min(.95, Wt.clarity_pct / 100));
      let g;
      if (b.geo) g = b.geo();   // poured water (js/fill3d.js): over its own cells
      else if (b.kind === 'sea') { g = new THREE.IcosahedronGeometry(1, Math.max(8, Math.min(80, Math.round(1.1 * R / .75) - 1))); }
      else {   // a grid laid over the lake's disk (azimuthal: grid metres = arc metres), local +Y = its centre; quads well above
               // the full line are left out (dry ground always covers them)
        const step = Math.max(.3, Math.min(1.2, b.capM / 42)), n = Math.ceil(b.capM / step), q = new THREE.Quaternion().setFromUnitVectors(UP, b.c);
        const pos = [], hgt = [], idx = [], at = new Map(), v = new THREE.Vector3();
        const vert = (i, j) => { const k = i + ',' + j; if (at.has(k)) return at.get(k); const x = i * step, z = j * step, r = Math.hypot(x, z), a = r / R;
          if (r < 1e-6) v.set(0, 1, 0); else v.set(x / r * Math.sin(a), Math.cos(a), z / r * Math.sin(a));
          const id = pos.length / 3; pos.push(v.x, v.y, v.z); hgt.push(this.hU(v.clone().applyQuaternion(q))); at.set(k, id); return id; };
        for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
          if (Math.hypot((i + .5) * step, (j + .5) * step) > b.capM + step) continue;
          if (b.dabs) { const x = (i + .5) * step, z = (j + .5) * step, l = Math.hypot(x, z) || 1, th = l / R; v.set(x / l * Math.sin(th), Math.cos(th), z / l * Math.sin(th)).applyQuaternion(q); if (!b.dabs.some(d => d.c.distanceTo(v) * R < d.r + step * .5)) continue; }
          const a = vert(i, j), c = vert(i + 1, j), d = vert(i + 1, j + 1), e = vert(i, j + 1);
          if (Math.min(hgt[a], hgt[c], hgt[d], hgt[e]) > b.full + .6) continue; idx.push(a, e, c, c, e, d); }
        g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); }
      g.setAttribute('normal', g.attributes.position.clone()); this.geos.push(g);
      b.ripA = []; b.ripB = []; for (let i = 0; i < WRIP; i++) { b.ripA.push(new THREE.Vector4(0, 1, 0, -1e6)); b.ripB.push(new THREE.Vector4(0, 0, 0, 1)); }
      b.uR = {value: R + this.levelOf(b)};
      const U = {wRip: {value: b.ripA}, wRipB: {value: b.ripB}, wT: this.wTime, wR: b.uR, wFoam: {value: foam}};
      const m = nb(new THREE.MeshToonMaterial({color: b.color || (b.lava ? 0xff5a12 : pal.water || 0x2f8fd0), gradientMap: this.grad, transparent: op < .999, opacity: op, emissive: b.lava ? 0xc83200 : 0, side: b.kind === 'sea' ? THREE.DoubleSide : THREE.FrontSide}));
      m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
        sh.vertexShader = 'uniform vec4 wRip[' + WRIP + '];\nuniform vec4 wRipB[' + WRIP + '];\nuniform float wT;\nuniform float wR;\nvarying float vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', WATER_VS);
        sh.fragmentShader = 'uniform vec3 wFoam;\nvarying float vW;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + WATER_FS); };
      this.mats[key] = m;
      const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 2; mesh.userData.water = b;
      if (b.kind === 'lake') mesh.quaternion.setFromUnitVectors(UP, b.c);
      mesh.scale.setScalar(b.uR.value); b.mesh = mesh; b.qi = mesh.quaternion.clone().invert(); b.slot = 0; this.root.add(mesh); }
  _buildDrops() { const pal = this.pal, foam = new THREE.Color(pal.foam || 0xffffff);
    // spray drops: one instanced mesh (planet space), up to DROPS at once
    const dg = new THREE.IcosahedronGeometry(1, 1); this.geos.push(dg);
    const dm = this.mats.drop = nb(new THREE.MeshBasicMaterial({color: new THREE.Color(pal.water || 0x2f8fd0).lerp(foam, .55)}));
    this.dropMesh = new THREE.InstancedMesh(dg, dm, DROPS); this.dropMesh.count = 0; this.dropMesh.frustumCulled = false;
    this.dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.root.add(this.dropMesh);
  }
  // the water meshes (studio: click a lake to test a splash)
  waterMeshes() { return this.waterOn ? this.waters.filter(b => b.mesh && b.mesh.visible).map(b => b.mesh) : []; }
  /* A ring wave on body b from planet spot u: amp (m, crest height), len (m, wavelength), speed (m/s outward), life (s),
     delay (s). Replaces the weakest ring left on that body. */
  ripple(b, u, amp, len, speed, life, delay) { if (!b || !b.ripA || !(amp > .004)) return;
    let k = 0, lo = Infinity; for (let i = 0; i < WRIP; i++) { const A = b.ripA[i], B = b.ripB[i], age = this.wTime.value - A.w;
      const e = age < 0 || age > B.z ? 0 : B.x * (1 - age / B.z); if (e < lo) { lo = e; k = i; } }
    const l = u.clone().normalize().applyQuaternion(b.qi); b.ripA[k].set(l.x, l.y, l.z, this.wTime.value + (delay || 0)); b.ripB[k].set(amp, speed, life, Math.max(.3, len)); }
  /* Something enters / moves through body b at planet spot u. dir = planet tangent it moves along (or null), speed px/s,
     o = {wake (moving in it, not a fresh entry), size (x: fighter 1, shot ~.5), down (0..1 how straight down)}.
     Returns 'ripple', 'splash' or 'empty' (it threw out all the water). */
  waterHit(b, u, dir, speed, o) {
    if (!b || !this.waterOn) return null; o = o || {}; const Wt = this.cfg.water, sz = o.size == null ? 1 : o.size, rk = Wt.ripple_size_pct / 100, sp = Math.max(0, speed || 0);
    if (sp < Wt.splash_speed) { const f = Math.min(1, sp / Math.max(1, Wt.splash_speed));
      this.ripple(b, u, (.05 + .11 * f) * rk * sz * (o.wake ? .8 : 1), .9 + .4 * f, 2 + 1.4 * f, 2.2, 0);
      if (!o.wake && sp > Wt.splash_speed * .45) this._spray(b, u, dir, sp, Math.round(3 * sz), 0, o);   // a few flicks
      return 'ripple'; }
    const H = this.holdOf(b), empty = sp >= H; let lost;
    if (empty) lost = b.amount;
    else { const f = (sp - Wt.splash_speed) / Math.max(1, H - Wt.splash_speed); lost = b.amount * Math.min(1, Math.pow(f, 1.5) * Wt.splash_loss_pct / 100 * (o.wake ? .35 : 1)); }
    b.amount = Math.max(0, b.amount - lost);
    const over = Math.min(4, sp / Math.max(1, Wt.splash_speed) - 1);
    this.ripple(b, u, (.22 + .2 * over) * rk * Math.min(2.5, sz), 1.5 + .4 * over, 4.5 + over, 2.8, 0);
    this.ripple(b, u, (.12 + .1 * over) * rk * Math.min(2.5, sz), 1.1, 3.2 + over * .6, 2.4, .22);
    const n = Math.round(Math.min(70, (8 + 14 * over) * Math.min(2, sz) * (o.wake ? .5 : 1)));
    if (empty && b.kind === 'lake') { this._spray(b, u, dir, sp, Math.max(4, n >> 1), lost * .25, o); this._sheet(b, u, sp, lost * .75); }
    else this._spray(b, u, dir, sp, Math.max(4, n), lost, o);
    return empty ? 'empty' : 'splash'; }
  // spray: n drops from u, flying away from where it hit (forward along dir the flatter the entry, outward all round, up);
  // they carry `water` (amount) between them
  _spray(b, u, dir, speed, n, water, o) { if (n <= 0) return; const Wt = this.cfg.water, R = this.R, k = Wt.splash_size_pct / 100;
    const un = u.clone().normalize(), L = this.levelOf(b), base = un.clone().multiplyScalar(R + L + .05);
    const t1 = new THREE.Vector3(Math.abs(un.y) < .9 ? 0 : 1, Math.abs(un.y) < .9 ? 1 : 0, 0).cross(un).normalize(), t2 = new THREE.Vector3().crossVectors(un, t1);
    const vs = Math.min(24, speed * PXM * .3) * k, fw = dir ? Math.max(0, Math.min(.85, 1 - (o.down == null ? .3 : o.down))) : 0, sz = o.size == null ? 1 : o.size;
    for (let i = 0; i < n; i++) { const a = this.r(0, Math.PI * 2), out = t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a));
      if (fw > 0) out.multiplyScalar(1 - fw).addScaledVector(dir, fw * this.r(.6, 1.6)); if (out.lengthSq() > 1e-9) out.normalize();
      const p = base.clone().addScaledVector(out, this.r(.05, .45) * Math.min(2, sz));
      const v = out.multiplyScalar(vs * this.r(.35, 1)).addScaledVector(un, vs * this.r(.6, 1.35) * (1 - .45 * fw));
      this._drop(p, v, this.r(.05, .13) * Math.min(1.8, .6 + .4 * sz) * Math.sqrt(k), water / n); } }
  // the whole lake thrown out: drops rise off its surface all over, flung away from the entry point
  _sheet(b, u, speed, water) { const R = this.R, L = this.levelOf(b), k = this.cfg.water.splash_size_pct / 100, n = 90, un = u.clone().normalize();
    const S = this._disk(b.c, b.capM, 9).filter(s => s.h < L); if (!S.length) return;
    for (let i = 0; i < n; i++) { const s = S[(this.rnd() * S.length) | 0], q = s.u, away = q.clone().sub(un); away.addScaledVector(q, -away.dot(q));
      const d = away.length() * R; if (away.lengthSq() > 1e-9) away.normalize(); else away.copy(this.tangentAt(q, 1, 0) || new THREE.Vector3(1, 0, 0));
      const vs = Math.min(26, speed * PXM * .22) * k * this.r(.5, 1.1) * (1 / (1 + d * .04));
      this._drop(q.clone().multiplyScalar(R + L + .05), away.multiplyScalar(vs * this.r(.6, 1.2)).addScaledVector(q, vs * this.r(.7, 1.4)), this.r(.07, .2) * Math.sqrt(k), water / n); } }
  _drop(p, v, s, w) { if (this.drops.length >= DROPS) { const o = this.drops.shift(); if (o.w > 0) { const b = this.basinU(o.p.clone().normalize(), this.hU(o.p)); if (b) b.amount = Math.min(1, b.amount + o.w * this.cfg.water.rainback_pct / 100); } }
    this.drops.push({p, v, s, w, t: 0}); }
  _waterStep(dt, g) {
    if (!this.waterOn) return; const R = this.R, Wt = this.cfg.water, ease = 1 - Math.exp(-dt * 3.5);
    this.wTime.value += dt;
    for (const b of this.waters) { b.shown += (b.amount - b.shown) * ease; if (Math.abs(b.amount - b.shown) < 1e-4) b.shown = b.amount;
      const L = this.levelOf(b); b.uR.value = R + L; if (b.mesh) { b.mesh.scale.setScalar(R + L); b.mesh.visible = b.shown > .002; } }
    if (!this.dropMesh) return; const M = new THREE.Matrix4(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), un = new THREE.Vector3();
    let j = 0;
    for (let i = 0; i < this.drops.length; i++) { const d = this.drops[i]; d.t += dt; const p = d.p, len = p.length();
      d.v.addScaledVector(p, -g * dt / len); p.addScaledVector(d.v, dt); const L = p.length(); un.copy(p).divideScalar(L);
      const h = this.hU(un), wa = this.waterU(un, h), surf = R + (wa ? wa.level : h);
      if ((L <= surf && d.v.dot(un) < 0) || d.t > 6) {   // landed: back into water (ripple, water back) or on dry ground (lost)
        if (wa && d.s > .08 && this.rnd() < .35) this.ripple(wa.b, un, .03 + d.s * .25, .7, 1.8, 1.2, 0);
        const bs = d.w > 0 ? this.basinU(un, h) : null; if (bs) bs.amount = Math.min(1, bs.amount + d.w * Wt.rainback_pct / 100);
        continue; }
      // stretched along its flight
      const sp = d.v.length(); Q.setFromUnitVectors(UP, sp > 1e-4 ? S.copy(d.v).divideScalar(sp) : UP); S.set(d.s, d.s * Math.min(3, 1 + sp * .06), d.s);
      M.compose(p, Q, S); this.dropMesh.setMatrixAt(j, M); this.drops[j++] = d; }
    this.drops.length = j; this.dropMesh.count = j; this.dropMesh.instanceMatrix.needsUpdate = true; }
  // studio HUD / debug: [{kind, pct, hold}]
  waterInfo() { return this.waterOn ? this.waters.map(b => ({kind: b.kind, pct: Math.round(b.amount * 100), hold: Math.round(this.holdOf(b))})) : []; }
  /* ---------------------------------------------------------------- cleaves (Daniel 2026-12-06, cleave3d.js)
     The ground cleaves' world side, settings section `cleaves`. cleaveOp(op, a) is called by the game (planet.js
     planetCleave) and by World Studio 3D's test click; spots are flat scene units (x, z) as everywhere on the sim plane.
       dig     a = {pts [[x, z], ...] (the crack), w (m, half width of the FX crack), depth (x), kind, glow, col, pct, chain}
               -> a chain {last, first} to pass back next time (one seamless fissure)
       crater  a = {x, z, r, pct}         scorch  a = {x, z, r}
       hitline a = {ax, az, bx, bz, r, dmg, mul}         scenery within r m of the segment takes dmg x mul x scenery_pct
       slice   a = {x, z, fx, fz, sx, sz, r0, r1, arc, dmg, mul}   scenery in the arc (about forward f, side s) between r0 .. r1
       blast   a = {x, z, r, dmg, mul}
     Returns {broke: n} (or the chain for dig). */
  cleaveOp(op, a) {
    const C = this.cfg.cleaves; if (!C || !C.enabled || !a) return op === 'dig' ? (a && a.chain) || null : {broke: 0};
    const pct = num0(a.pct, 1), G = this.cfg.ground;
    if (op === 'dig') { if (!C.dig || !G.enabled || !a.pts || a.pts.length < 2) return a.chain || null;
      // kind 'gash' (a razor carving: swing slashes that reach the ground, cleaves' cv_cut gash): thin, deep, almost no lip, few rocks
      const gash = a.kind === 'gash', w = Math.max(gash ? .035 : .15, num0(a.w, .4) * (gash ? 1 : 1.15) * pct * C.width_pct / 100), depth = 2 * w * C.depth_pct / 100 * num0(a.depth, 1), lip = w * (gash ? .08 : .35) * G.lip_pct / 100;
      let ch = a.chain || {last: null, first: true}; const P = a.pts;
      for (let i = 0; i < P.length - 1; i++) { const sx = P[i][0], sz = P[i][1], ex = P[i + 1][0], ez = P[i + 1][1], dx = ex - sx, dz = ez - sz, d = Math.hypot(dx, dz); if (d < .05) continue;
        const u = this.surfaceU((sx + ex) / 2, (sz + ez) / 2), dir = this.tangentAt(u, dx, dz); if (!dir) continue; const caps = []; if (ch.first) caps.push('start'); if (i === P.length - 2) caps.push('end');
        const mk = this._bowl(u, dir, d / 2, w, depth, lip, gash ? 'trench' : a.kind || 'trench', true, caps); mk.fade = C.fade_s; this._mark(mk); mk.fade = C.fade_s;
        if (a.glow && C.glow_s > 0) this._cleaveGlow(mk, d / 2 + w * .6, w, depth, a.col);
        if (G.debris && i % (gash ? 4 : 2) === 0) this.kick(u, dir, 1, 6 + w * 6);
        if (ch.last && ch.last.caps && ch.last.caps.end) ch.last.caps.end.visible = false; ch.last = mk; ch.first = false; }
      return ch; }
    if (op === 'crater') { if (!C.craters || !G.enabled) return {broke: 0}; const u = this.surfaceU(a.x, a.z), r = num0(a.r, 1) * pct * C.crater_pct / 100; if (r < .2) return {broke: 0};
      const mk = this._bowl(u, null, 0, r, r * G.crater_depth_pct / 100 * 1.2, r * .25 * G.lip_pct / 100, 'crater'); this._mark(mk); mk.fade = C.fade_s;
      if (C.glow_s > 0 && a.col) this._cleaveGlow(mk, 0, r * .55, r * G.crater_depth_pct / 100 * 1.2, a.col, true);
      if (G.debris) this.kick(u, null, Math.min(10, 3 + r * 2), 9 + r * 4); return {broke: 0}; }
    if (op === 'scorch') { if (G.enabled && G.scorch) { this.scorch(this.surfaceU(a.x, a.z), num0(a.r, 1) * pct); const mk = this.marks[this.marks.length - 1]; if (mk) mk.fade = C.fade_s; } return {broke: 0}; }
    if (!C.scenery) return {broke: 0};
    const dmg = num0(a.dmg, 0) * num0(a.mul, 1) * C.scenery_pct / 100; if (dmg <= 0) return {broke: 0}; let broke = 0;
    const each = (test, dirOf, slice) => { for (const it of this.items) { if (it.dead || !it.breakable) continue; const f = this.flatOf(it.u), rr = (it.cols[0] && it.cols[0].r) || .5;
        if (!test(f, rr)) continue; const dv = dirOf(f), dir = this.tangentAt(it.u, dv[0], dv[1]);
        if (this.cleaveHitItem(it, dmg, dir, slice && C.slice, a.col) === 'break') broke++; } };
    if (op === 'hitline') { const ax = a.ax, az = a.az, bx = a.bx, bz = a.bz, dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, r = num0(a.r, 1);
      each((f, rr) => { const t = L > 1e-9 ? Math.max(0, Math.min(1, ((f.x - ax) * dx + (f.z - az) * dz) / L)) : 0; return Math.hypot(f.x - ax - dx * t, f.z - az - dz * t) <= r + rr; },
        f => { const t = L > 1e-9 ? Math.max(0, Math.min(1, ((f.x - ax) * dx + (f.z - az) * dz) / L)) : 0, ox = f.x - ax - dx * t, oz = f.z - az - dz * t, k = Math.hypot(ox, oz) || 1; return [ox / k * .6 + dx * .2, oz / k * .6 + dz * .2]; }, false); }
    else if (op === 'slice') { const fx = a.fx, fz = a.fz, sx = a.sx, sz = a.sz, half = num0(a.arc, Math.PI) / 2;
      each((f, rr) => { const ox = f.x - a.x, oz = f.z - a.z, d = Math.hypot(ox, oz); if (d < num0(a.r0, 0) - rr || d > num0(a.r1, 1) + rr) return false;
        if (half >= Math.PI) return true; const an = Math.atan2(ox * sx + oz * sz, ox * fx + oz * fz); return Math.abs(an) <= half + rr / Math.max(1, d); },
        f => { const ox = f.x - a.x, oz = f.z - a.z, d = Math.hypot(ox, oz) || 1; return [ox / d + fx * .3, oz / d + fz * .3]; }, true); }   // out along the pressure wave
    else if (op === 'blast') { const r = num0(a.r, 2);
      each((f, rr) => Math.hypot(f.x - a.x, f.z - a.z) <= r + rr, f => [f.x - a.x, f.z - a.z], false); }
    return {broke}; }
  // dmg against one item with the cleave rules: break -> a clean slant cut (slice) or the usual shatter; chip otherwise
  cleaveHitItem(it, dmg, dir, slice, col) {
    if (it.dead) return null; const C = this.cfgOf(it); if (!it.breakable || !C) return 'block';
    const brk = dmg >= C.break_damage || (it.hp -= dmg * (C.chip_pct == null ? 100 : C.chip_pct) / 100) <= 0;
    if (!brk) { it.wob = 1; return 'chip'; }
    if (slice) this.sliceItem(it, dir, dmg, col); else this.breakItem(it, dir, dmg); return 'break'; }
  /* A clean slant cut (Horizon Reap etc.): the item is replaced by two copies of its own mesh, each cut by the same plane in
     the shader (its materials copied with a discard past the plane, both sides drawn so the cut shows solid): the stump stays
     where it stood until the item regrows, the top slides down the cut, topples and fades. A glowing cut face on the stump
     cools in the cleave's colour. Plane in the item's own frame (y = up): through (0, hc, 0), tilted slice_deg toward dir. */
  sliceItem(it, dir, power, col) {
    if (it.dead) return; it.dead = true; it.mesh.visible = false; this.setFade(it, 1); const C = this.cfgOf(it), Cc = this.cfg.cleaves;
    if (this.onBreak) { try { this.onBreak(it, dir, power); } catch (e) { console.error(e); } }
    it.regrowAt = C && C.regrow_s > 0 ? this.time + C.regrow_s : 0;
    const m0 = it.mesh, iq = m0.quaternion.clone().invert(), dl = (dir ? dir.clone() : new THREE.Vector3(1, 0, 0).applyQuaternion(m0.quaternion)).applyQuaternion(iq).setY(0);
    if (dl.lengthSq() < 1e-6) dl.set(1, 0, 0); dl.normalize();
    const s = Math.max(0, Math.min(70, Cc.slice_deg)) * Math.PI / 180 * (.75 + .5 * this.rnd()), hc = it.height * this.r(.3, .55), rr = (it.cols[0] && it.cols[0].r) || .6;
    const n = new THREE.Vector3(0, Math.cos(s), 0).addScaledVector(dl, Math.sin(s)).normalize(), plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(0, hc, 0));
    const mats = [];
    // a copy of the item's mesh kept on one side of the plane (keep +1 = above, -1 = below); the plane is turned into each part's own frame
    const cut = keep => { const c = m0.clone(true); c.visible = true; c.position.set(0, 0, 0); c.quaternion.identity(); c.scale.copy(m0.scale); c.updateMatrixWorld(true);
      c.traverse(o => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
        const pl = plane.clone().applyMatrix4(new THREE.Matrix4().copy(o.matrixWorld).invert()), U = {value: new THREE.Vector4(pl.normal.x * keep, pl.normal.y * keep, pl.normal.z * keep, pl.constant * keep)};
        const m = o.material.clone(); m.defines = Object.assign({}, o.material.defines || {}); if (m.side !== THREE.BackSide) m.side = THREE.DoubleSide;
        m.onBeforeCompile = sh => { sh.uniforms.pbCut = U;
          sh.vertexShader = 'uniform vec4 pbCut;\nvarying float pbCv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npbCv = dot( pbCut.xyz, transformed ) + pbCut.w;');
          sh.fragmentShader = 'varying float pbCv;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', 'if ( pbCv < 0.0 ) discard;\n#include <clipping_planes_fragment>'); };
        m.customProgramCacheKey = () => 'pbCut'; o.material = m; mats.push(m); });
      return c; };
    const stump = cut(-1); stump.position.copy(m0.position); stump.quaternion.copy(m0.quaternion); this.root.add(stump);
    // the glowing cut face on the stump
    let face = null; if (col) { const fm = nb(new THREE.MeshBasicMaterial({color: new THREE.Color(col).lerp(new THREE.Color(1, 1, 1), .4), transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending}));
      const fg = new THREE.CircleGeometry(rr * 1.05, 16); face = new THREE.Mesh(fg, fm); face.position.set(0, hc, 0); face.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); stump.add(face); mats.push(fm); this.geos.push(fg); }
    const pivot = new THREE.Group(); pivot.position.copy(m0.position).addScaledVector(it.u, hc * m0.scale.y); pivot.quaternion.copy(m0.quaternion); this.root.add(pivot);
    const top = cut(1); top.position.set(0, -hc, 0); pivot.add(top);
    const slide = dl.clone().multiplyScalar(Math.cos(s)).addScaledVector(new THREE.Vector3(0, 1, 0), -Math.sin(s)), axis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dl).normalize();
    it.stump = {m: stump, mats, face};
    this.slices.push({it, pivot, top, p0: pivot.position.clone(), q0: pivot.quaternion.clone(), slide, axis, dl, hc: hc * m0.scale.y, reach: rr * 1.6 + .4, acc: 6 + 14 * Math.sin(s) + 3 * this.rnd(), t: 0, life: 3.2});
    // a few chips and a puff at the cut
    const base = m0.position.clone().addScaledVector(it.u, hc * m0.scale.y);
    for (let i = 0; i < 4; i++) { const sz = this.r(.08, .2), geo = new THREE.DodecahedronGeometry(sz, 0); this.geos.push(geo); const m = this.inked(geo, it.kind === 'crystal' ? this.basic(it.color) : this.toon(it.kind === 'tree' ? this.pal.trunk : it.color));
      m.position.copy(base); this.root.add(m); const v = dl.clone().applyQuaternion(m0.quaternion).multiplyScalar(this.r(3, 7)).addScaledVector(it.u, this.r(1, 4));
      this.debris.push({m, v, life: this.r(.8, 1.4), t: 0, spin: new THREE.Vector3(this.r(-8, 8), this.r(-8, 8), this.r(-8, 8)), sz}); }
    this._puff(it.u, hc * .8, this.pal.fog || 0xaaaaaa); }
  _sliceStep(dt) {
    for (let i = this.slices.length - 1; i >= 0; i--) { const sl = this.slices[i]; sl.t += dt; const t = sl.t;
      const tSlide = Math.sqrt(2 * sl.reach / sl.acc), d = t < tSlide ? .5 * sl.acc * t * t : sl.reach, tt = Math.max(0, t - tSlide * .8);
      const ang = Math.min(1.5, 3.2 * tt * tt), drop = Math.min(sl.hc * .92, 4.9 * tt * tt);
      const off = sl.slide.clone().multiplyScalar(d).add(new THREE.Vector3(0, -drop, 0)).add(sl.dl.clone().multiplyScalar(Math.sin(ang) * .35)).applyQuaternion(sl.q0);
      sl.pivot.position.copy(sl.p0).add(off); sl.pivot.quaternion.copy(sl.q0).multiply(new THREE.Quaternion().setFromAxisAngle(sl.axis, ang));
      if (t > sl.life - .5) sl.pivot.scale.setScalar(Math.max(.01, (sl.life - t) / .5));
      if (t >= sl.life) { this.root.remove(sl.pivot); sl.top.traverse(o => { if (o.isMesh && o.material) o.material.dispose(); }); this.slices.splice(i, 1); } }
    for (const it of this.items) if (it.stump && it.stump.face) { const m = it.stump.face.material; m.opacity = Math.max(0, m.opacity - dt * .35); if (m.opacity <= 0) { it.stump.m.remove(it.stump.face); it.stump.face = null; } } }
  _dropStump(it) { if (!it.stump) return; this.root.remove(it.stump.m); it.stump.mats.forEach(m => m.dispose()); it.stump = null; }
  // a molten line glowing on a fresh fissure's floor (or a disc in a crater), cooling over glow_s
  _cleaveGlow(mk, hl, w, depth, col, disc) {
    const geo = disc ? new THREE.CircleGeometry(w, 14) : new THREE.PlaneGeometry(hl * 2, Math.max(.06, w * .45)); geo.rotateX(-Math.PI / 2);
    const m = nb(new THREE.MeshBasicMaterial({color: new THREE.Color(col || '#ff7a2a').lerp(new THREE.Color(1, 1, 1), .2), transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending}));
    const g = new THREE.Mesh(geo, m); g.position.y = -depth * (disc ? .9 : .82) + .02; g.renderOrder = 1; mk.m.add(g);
    mk.own = mk.own || {geos: [], mats: []}; mk.own.geos.push(geo); mk.own.mats.push(m); mk.glow = {m, born: this.time, s: this.cfg.cleaves.glow_s, c0: m.color.clone()}; }
  // ---------------------------------------------------------------- per-frame update (real seconds)
  // camPos: camera position (scene); canRegrow(item) -> false while something stands in the way (host check)
  update(dt, camPos, canRegrow) {
    this.time += dt; const g = 53 * (this.cfg.gravity.gravity_pct / 100);   // 2600 px/s² in metres
    if (camPos) { this.sky.position.copy(camPos); }
    if (this.clouds && this.cloudAxis) this.clouds.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(this.cloudAxis, dt * .01 * this.cfg.atmosphere.cloud_speed / 100));
    if (this.motes) { const a = this.motes.geometry.attributes.position.array; for (let i = 0; i < this.motesV.length; i++) { for (let k = 0; k < 3; k++) { a[i * 3 + k] += this.motesV[i][k] * dt; if (a[i * 3 + k] > 30) a[i * 3 + k] -= 60; else if (a[i * 3 + k] < -30) a[i * 3 + k] += 60; } }
      this.motes.geometry.attributes.position.needsUpdate = true; }
    for (let i = this.debris.length - 1; i >= 0; i--) { const d = this.debris[i]; d.t += dt; const p = d.m.position; const len = p.length();
      if (d.puff) { p.addScaledVector(d.v, dt); d.m.scale.setScalar(1 + d.t * 2); d.m.material.opacity = .45 * (1 - d.t / d.life); }
      else { d.v.addScaledVector(p, -g * dt / len); p.addScaledVector(d.v, dt); d.m.rotation.x += d.spin.x * dt; d.m.rotation.y += d.spin.y * dt;
        const L = p.length(), gr = this.R + (this.terrOn ? this.hU(p) : 0) + d.sz * .5; if (L < gr) { p.multiplyScalar(gr / L); const n = p.clone().normalize(); const vn = d.v.dot(n); if (vn < 0) d.v.addScaledVector(n, -vn * 1.35); d.v.multiplyScalar(.6); d.spin.multiplyScalar(.6); }
        if (d.t > d.life - .4) d.m.scale.setScalar(Math.max(.01, (d.life - d.t) / .4)); }
      if (d.t >= d.life) { this.root.remove(d.m); if (d.puff) d.m.material.dispose(); this.debris.splice(i, 1); } }
    this._waterStep(dt, g);
    if (this.regions && this.regions.length) RG.step(this, dt);   // cave roofs see-through while the fight is inside
    for (const it of this.items) {
      if (it.wob > 0) { it.wob = Math.max(0, it.wob - dt * 4); const w = Math.sin(this.time * 60) * .06 * it.wob; it.mesh.children.forEach(c => { c.rotation.z = (c.userData.rz == null ? (c.userData.rz = c.rotation.z) : c.userData.rz) + w; c.updateMatrix(); }); }
      if (it.dead && it.regrowAt > 0 && this.time >= it.regrowAt && (!canRegrow || canRegrow(it))) { it.dead = false; it.hp = it.maxHp; it.mesh.visible = true; it.grow = 0; this._dropStump(it); }
      if (it.grow != null) { it.grow = Math.min(1, it.grow + dt * 2.5); const e = 1 - Math.pow(1 - it.grow, 3); it.mesh.scale.setScalar(Math.max(.01, e)); if (it.grow >= 1) it.grow = null; } }
    if (this.slices.length || this.items.some(it => it.stump)) this._sliceStep(dt);
    for (const mk of this.marks) if (mk.glow) { const g = mk.glow, k = 1 - (this.time - g.born) / Math.max(.1, g.s);
      if (k <= 0) { g.m.opacity = 0; g.m.visible = false; mk.glow = null; } else { g.m.opacity = Math.pow(k, 1.4); g.m.color.copy(g.c0).lerp(new THREE.Color(.5, .06, 0), 1 - k); } }
    for (let i = this.marks.length - 1; i >= 0; i--) { const mk = this.marks[i]; if (!(mk.fade > 0)) continue; const age = this.time - mk.born; const left = mk.fade - age;
      if (left < 2) { const k = Math.max(0, left / 2);
        mk.m.traverse(o => { if (o.material && o.material.transparent) { if (o.material.userData.op == null) o.material.userData.op = o.material.opacity; o.material.opacity = o.material.userData.op * k; } });
        // a bowl fills back in: the dug / raised part eases to the bare ground
        if (mk.fadeGeos) mk.fadeGeos.forEach(f => { const p = f.geo.attributes.position; for (let j = 0; j < p.count; j++) p.setY(j, f.yb[j] + f.yo[j] * k); p.needsUpdate = true; }); }
      if (left <= 0) { this._dropMark(mk); this.marks.splice(i, 1); } }
  }
  dispose() { this.marks.forEach(x => this._dropMark(x)); this.marks = []; this.items.forEach(it => { this.setFade(it, 1); this._dropStump(it); });
    this.slices.forEach(sl => { this.root.remove(sl.pivot); sl.top.traverse(o => { if (o.isMesh && o.material) o.material.dispose(); }); }); this.slices = [];
    this.scene.remove(this.root); this.scene.remove(this.sky); this.geos.forEach(g => g.dispose && g.dispose());
    for (const k in this.mats) this.mats[k].dispose(); if (typeof EnvKits !== 'undefined') EnvKits.disposeWorld(this); this.inkMat.dispose(); this.grad.dispose(); if (!this.sat) BEND.w = 0; }
}

// Gravity numbers for the game (gravity.js / fighter.js / combat.js read these; 100 % = the old constants).
function gravityOf(cfg) { const G = cfg.gravity;
  return {gravity: 2600 * G.gravity_pct / 100, jump: G.jump_pct / 100, maxJumps: Math.max(1, Math.round(G.max_jumps)), fastFall: 3.2 * G.fast_fall_pct / 100,
    bounce: G.bounce_pct / 100, splat: G.splat_speed, launchPower: G.launch_power_pct / 100, airFric: 1.1 * 100 / Math.max(1, G.launch_carry_pct), groundFric: 7 * 100 / Math.max(1, G.ground_slide_pct)}; }

return {SECTIONS, LOOKS, PAL, defaults, merge, rangeField, rangeOf, rollCfg, rngOf, installBend, bendV, BEND, World, gravityOf, SHAPES, PROFILES, ONE_SIDE, shapedE};
})();
if (typeof window !== 'undefined') window.World3D = World3D;

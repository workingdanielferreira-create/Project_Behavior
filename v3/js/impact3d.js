'use strict';
/* Impact3D: environmental impact FX (Daniel 2026-12-06), shared by the game, World Studio 3D and FX Studio 3D.
   Ten anime-style ground impacts, each fully set up by its own settings (World Studio 3D section "Impact FX: <name>",
   or per action in FX Studio 3D "Ground impact FX"):
     1 dust_blast    directional dust blast: cel smoke clouds rolled out along the ground (away from the hit / all round / wind)
     2 shock_ring    ground shockwave ring: light ring + dust wall racing out, pebbles hop as it passes
     3 eruption      sky eruption: a geyser of dirt and rocks shot straight up, plume at the top, rocks rain back down
     4 upheaval      upheaval crater: the ground pushed out, rock slabs punch up round it, tilted and stacked on each other
     5 fissure       glowing fissure cracks: branching cracks race out, glow, vent, plates lift along them
     6 fireball      fireball mushroom: white-hot flash, fire ball rises and cools to smoke, stem + rolling cap, skirt
     7 implosion     implosion -> detonation: dust, rocks and light sucked into a core, a beat, then it bursts
     8 shrapnel      shrapnel burst: sharp shards fly out low and fast with smoke trails, bounce, spark
     9 chain_blast   chain blast line: explosions walk out in a line, uneven rhythm, each kicking dirt + a crater
    10 energy_dome   energy dome blast: layered cel shell of light, ground ring, rim debris, sparkles, light pillar
   The look: 2.5D cel (flat toon bands + ink outlines), smoke that pops away (shrinks) instead of fading, white-hot
   cores, impact-frame flashes, speed lines. "Chaotic control": every piece seeded at random in lobes / clumps with
   uneven timing, never two the same (Chaos %).
   Every piece is CLOSED FORM in its age (ballistic + drag + wind + bounces worked out at spawn), so FX Studio 3D can
   scrub the timeline; the game just adds dt. Drawn through a few shared InstancedMesh pools (one draw call each).
   Coordinates: metres, y up, in the System's parent (the game: the flat scene, bent onto the planet by the shader;
   World Studio 3D: a frame on the planet's surface). */
const Impact3D = (function () {
const TAU = Math.PI * 2, D2R = Math.PI / 180;

/* ------------------------------------------------------------------ settings schema
   field: [key, label, type, default, min, max, step, help] (World Studio 3D format);
   type 'pick' = one of min (a list of [value, label]); 'list' = any of min (values). */
const TINTS = [['auto', 'this world\'s ground'], ['dirt', 'brown dirt'], ['ash', 'grey ash'], ['sand', 'pale sand'], ['snow', 'snow'], ['soot', 'black soot']];
const TINT = {
  dirt: {dust: 0xb08c64, dark: 0x6a4e34, rock: 0x7f6650},
  ash: {dust: 0xb4b8c4, dark: 0x60646f, rock: 0x6c6f7d},
  sand: {dust: 0xeed39c, dark: 0xb08a54, rock: 0xb48c5c},
  snow: {dust: 0xf4f8ff, dark: 0xa8bcd8, rock: 0x9ab4d0},
  soot: {dust: 0x5a5662, dark: 0x24222a, rock: 0x3a3640}};
const GLOWS = [['fighter', 'the fighter\'s colour'], ['white', 'white-hot'], ['gold', 'gold'], ['orange', 'fire orange'], ['cyan', 'cyan'], ['violet', 'violet'], ['red', 'crimson'], ['green', 'toxic green'], ['lava', 'lava']];
const GLOW = {white: 0xf4f8ff, gold: 0xffc857, orange: 0xff7a2a, cyan: 0x5fe0ff, violet: 0xa58bff, red: 0xff3a5a, green: 0x7aff6a, lava: 0xff5a10};
const DIRS = [['away', 'away from the hit'], ['round', 'all round'], ['wind', 'fixed angle / wind']];
const N = (k, l, d, mn, mx, st, h) => [k, l, 'num', d, mn, mx, st, h || ''];
const B = (k, l, d, h) => [k, l, 'bool', d, 0, 0, 0, h || ''];
const P = (k, l, d, o, h) => [k, l, 'pick', d, o, 0, 0, h || ''];
const dirF = (mode, spread) => [
  P('dir_mode', 'Direction', mode, DIRS, 'Away = along the hit / knockback / attack line. All round = every way. Fixed angle = the world wind\'s way (World Studio 3D "Impact FX"), or north with no wind, turned by Angle.'),
  N('angle_deg', 'Angle (°)', 0, -180, 180, 1, 'Turns the direction by this much.'),
  ...(spread == null ? [] : [N('spread_deg', 'Spread (°)', spread, 0, 360, 1, 'Width of the fan; 360 = all round.')])];
const common = (life) => [
  N('size_pct', 'Size (%)', 100, 10, 500, 5, ''),
  N('amount_pct', 'Amount (%)', 100, 10, 400, 5, 'How many pieces (smoke, rocks, sparks).'),
  N('speed_pct', 'Playback speed (%)', 100, 20, 400, 5, 'The whole effect plays faster / slower.'),
  N('life_pct', 'Lasts (%)', 100, 20, 500, 5, 'How long the smoke and rubble stay (about ' + life + ' s at 100 %).'),
  N('chaos_pct', 'Chaos (%)', 60, 0, 100, 1, 'Seeded randomness: pieces bunch up in lobes, timing goes uneven, never two alike. 0 = tidy and even.')];

const KINDS = [
  {id: 'dust_blast', title: 'Directional dust blast', help: 'Cel smoke clouds blown out along the ground in a fan, billowing up as they roll, with grit thrown low. Use it all round, away from a hit, or carried by the wind.',
    fields: [...dirF('away', 80),
      N('reach_m', 'Reach (m)', 9, 1, 40, 0.5, 'How far the front clouds roll. A fighter is 1.8 m.'),
      N('roll_s', 'Roll-out time (s)', 0.7, 0.1, 4, 0.05, 'Time for the clouds to get most of the way out.'),
      N('puffs', 'Clouds', 26, 2, 120, 1, ''),
      N('puff_m', 'Cloud size (m)', 1.1, 0.2, 5, 0.05, ''),
      N('billow_m', 'Billow height (m)', 1.6, 0, 8, 0.1, 'How high the clouds churn up as they roll.'),
      N('grit', 'Grit & pebbles', 14, 0, 80, 1, ''),
      N('wind_pct', 'Wind pull (%)', 60, 0, 200, 5, 'How much the world wind carries the smoke after it slows.'),
      B('lines', 'Speed lines', true, 'Anime streaks shooting out along the fan.'),
      P('tint', 'Colour', 'auto', TINTS), ...common(2.4)]},
  {id: 'shock_ring', title: 'Ground shockwave ring', help: 'A ring of light and a low wall of dust racing out along the ground; pebbles hop as the front passes. Several rings in a row for a big hit.',
    fields: [
      N('radius_m', 'Radius (m)', 10, 1, 60, 0.5, ''),
      N('speed_mps', 'Speed (m/s)', 26, 2, 150, 1, ''),
      N('rings', 'Rings', 2, 1, 6, 1, ''),
      N('gap_ms', 'Gap between rings (ms)', 140, 0, 1000, 10, ''),
      N('wall_m', 'Dust wall height (m)', 0.9, 0, 4, 0.05, ''),
      N('pebbles', 'Pebbles', 30, 0, 150, 1, ''),
      B('glow', 'Light ring', true, 'The bright ring at the front (anime shock band).'),
      N('skew_pct', 'Push one way (%)', 0, 0, 100, 1, 'Stretches the ring along the direction below (an oval thrown ahead of the hit).'),
      ...dirF('away', null),
      P('tint', 'Colour', 'auto', TINTS), ...common(1.6)]},
  {id: 'eruption', title: 'Sky eruption', help: 'Something lands straight into the ground and the ground answers: a geyser of dirt and rocks shoots straight up into the sky, plumes at the top and rains rocks back down round it.',
    fields: [
      N('height_m', 'Height (m)', 14, 2, 80, 0.5, ''),
      N('width_m', 'Column width (m)', 2.4, 0.3, 12, 0.1, ''),
      N('rise_s', 'Rise time (s)', 0.45, 0.1, 3, 0.05, 'Time for the top of the column to get up there.'),
      N('rocks', 'Rocks', 26, 0, 150, 1, ''),
      N('rock_m', 'Rock size (m)', 0.5, 0.1, 3, 0.05, ''),
      N('fallout_m', 'Fallout radius (m)', 8, 0, 40, 0.5, 'How far round the rocks rain back down.'),
      N('lean_deg', 'Lean (°)', 0, 0, 60, 1, 'Tips the column along the direction below.'),
      ...dirF('away', null),
      B('plume', 'Plume at the top', true, 'The top billows out into a cloud.'),
      B('skirt', 'Dust skirt', true, 'A ring of dust rolls out at the base.'),
      B('lines', 'Speed lines', true, 'Anime streaks shooting up round the column.'),
      B('crater', 'Leaves a crater', true, 'A real hole in the ground (planet ground damage).'),
      P('tint', 'Colour', 'auto', TINTS), ...common(3)]},
  {id: 'upheaval', title: 'Upheaval crater', help: 'The ground is pushed outwards: rings of rock slabs punch up round the impact, tilted out and stacked up on each other, then sink back after a while.',
    fields: [
      N('radius_m', 'Radius (m)', 3.2, 0.5, 20, 0.1, 'Where the first ring of slabs comes up.'),
      N('rows', 'Rings of slabs', 2, 1, 5, 1, ''),
      N('slabs', 'Slabs (first ring)', 12, 3, 60, 1, 'Outer rings get more.'),
      N('stack_max', 'Stacked up to', 3, 1, 5, 1, 'Slabs piled on each other at most.'),
      N('slab_m', 'Slab size (m)', 1.2, 0.2, 6, 0.05, ''),
      N('tilt_deg', 'Tilt out (°)', 35, 0, 85, 1, 'How far the slabs lean away from the centre.'),
      N('rise_ms', 'Punch-up time (ms)', 160, 20, 2000, 10, ''),
      N('stay_s', 'Stays (s)', 8, 0.5, 120, 0.5, 'Then they sink back.'),
      N('jag_pct', 'Jaggedness (%)', 50, 0, 100, 1, 'Uneven sizes, angles and gaps.'),
      N('skew_pct', 'Pile one way (%)', 40, 0, 100, 1, 'Bigger, higher piles on the side the direction below points to.'),
      ...dirF('away', null),
      B('crater', 'Leaves a crater', true, ''),
      B('dust', 'Dust', true, ''),
      P('tint', 'Colour', 'auto', TINTS), ...common(8)]},
  {id: 'fissure', title: 'Glowing fissure cracks', help: 'Cracks race out from the impact, branching, glowing from inside; plates lift along them and they vent light and steam.',
    fields: [...dirF('round', 360),
      N('cracks', 'Cracks', 7, 1, 30, 1, ''),
      N('length_m', 'Length (m)', 8, 1, 40, 0.5, ''),
      N('branch_pct', 'Branching (%)', 45, 0, 100, 1, ''),
      N('speed_mps', 'Speed (m/s)', 30, 2, 200, 1, ''),
      N('width_m', 'Width (m)', 0.22, 0.03, 1.5, 0.01, ''),
      P('glow', 'Glow', 'lava', [['none', 'none (dark cracks)'], ...GLOWS]),
      B('vents', 'Vents', true, 'Light and steam puff out of the cracks.'),
      B('plates', 'Lifted plates', true, 'Ground plates pop up and tilt along the cracks.'),
      N('stay_s', 'Stays (s)', 5, 0.5, 120, 0.5, ''),
      P('tint', 'Colour', 'auto', TINTS), ...common(5)]},
  {id: 'fireball', title: 'Explosion: fireball mushroom', help: 'A white-hot flash, then a fire ball swells and rises, cooling into dark smoke; a stem pulls up under it, the cap rolls, a dust skirt runs out along the ground.',
    fields: [
      N('size_m', 'Fire ball size (m)', 3.5, 0.5, 20, 0.1, ''),
      N('rise_m', 'Rises (m)', 6, 0, 40, 0.5, ''),
      N('rise_s', 'Rise time (s)', 1.4, 0.2, 6, 0.1, ''),
      N('fire_s', 'Burns (s)', 0.6, 0.05, 4, 0.05, 'Then the fire turns to smoke.'),
      P('fire', 'Fire colour', 'orange', GLOWS),
      B('stem', 'Stem', true, ''),
      B('cap_roll', 'Rolling cap', true, 'Smoke rolls round the ball (a mushroom cap).'),
      B('skirt', 'Dust skirt', true, ''),
      N('embers', 'Embers', 30, 0, 200, 1, ''),
      B('flash', 'Impact frame', true, 'White flash + camera shake when it goes off.'),
      B('crater', 'Leaves a crater', true, ''),
      P('tint', 'Smoke colour', 'soot', TINTS), ...common(4)]},
  {id: 'implosion', title: 'Explosion: implosion -> detonation', help: 'Dust, rocks and streaks of light are sucked IN to a glowing core, a held beat, then it detonates outward.',
    fields: [
      N('pull_m', 'Pull radius (m)', 7, 1, 40, 0.5, ''),
      N('pull_ms', 'Pull time (ms)', 600, 100, 4000, 10, ''),
      N('hold_ms', 'Beat before the burst (ms)', 120, 0, 2000, 10, ''),
      N('burst_m', 'Burst radius (m)', 6, 1, 40, 0.5, ''),
      N('lift_m', 'Core height (m)', 1.2, 0, 10, 0.1, ''),
      N('bits', 'Pulled bits', 40, 0, 200, 1, ''),
      N('rocks', 'Burst rocks', 18, 0, 150, 1, ''),
      P('glow', 'Colour', 'violet', GLOWS),
      B('lines', 'Converging speed lines', true, ''),
      B('ring', 'Ground ring', true, ''),
      B('flash', 'Impact frame', true, ''),
      B('crater', 'Leaves a crater', true, ''),
      P('tint', 'Dust colour', 'auto', TINTS), ...common(3)]},
  {id: 'shrapnel', title: 'Explosion: shrapnel burst', help: 'A sharp pop: shards and rocks fly out low and fast with smoke trails, skip and bounce along the ground and spark where they land.',
    fields: [...dirF('away', 140),
      N('shards', 'Shards', 28, 1, 200, 1, ''),
      N('speed_mps', 'Speed (m/s)', 26, 2, 120, 1, ''),
      N('up_deg', 'Launch angle (°)', 18, -10, 80, 1, 'Above level; low = skimming the ground.'),
      N('shard_m', 'Shard size (m)', 0.45, 0.05, 3, 0.05, ''),
      N('bounce_pct', 'Bounce (%)', 35, 0, 90, 1, ''),
      B('trails', 'Smoke trails', true, ''),
      B('sparks', 'Landing sparks', true, ''),
      B('pop', 'Smoke pop', true, 'A burst of smoke where it went off.'),
      N('stay_s', 'Shards stay (s)', 4, 0.2, 60, 0.2, ''),
      P('tint', 'Colour', 'auto', TINTS), ...common(4)]},
  {id: 'chain_blast', title: 'Explosion: chain blast line', help: 'Explosions walk out from the impact in a line, one after another on an uneven beat, each kicking up dirt and leaving a small crater.',
    fields: [...dirF('away', null),
      N('blasts', 'Blasts', 6, 2, 30, 1, ''),
      N('length_m', 'Length (m)', 14, 2, 80, 0.5, ''),
      N('step_ms', 'Time between (ms)', 110, 10, 1000, 5, ''),
      N('jitter_pct', 'Uneven beat (%)', 45, 0, 100, 1, ''),
      N('size_m', 'Blast size (m)', 1.8, 0.3, 10, 0.1, ''),
      N('grow_pct', 'Last blast size (%)', 140, 20, 400, 5, 'Of the first one.'),
      N('zigzag_m', 'Wander (m)', 1.2, 0, 10, 0.1, 'Side to side.'),
      P('fire', 'Fire colour', 'orange', GLOWS),
      N('rocks', 'Rocks per blast', 6, 0, 40, 1, ''),
      B('craters', 'Craters', true, ''),
      P('tint', 'Colour', 'auto', TINTS), ...common(3)]},
  {id: 'energy_dome', title: 'Explosion: energy dome', help: 'A white-hot flash and a layered cel dome of light swelling over the ground, a ring at its foot, rocks thrown off its rim, sparkles and a pillar of light.',
    fields: [
      N('radius_m', 'Radius (m)', 6, 1, 40, 0.5, ''),
      N('grow_ms', 'Grow time (ms)', 260, 30, 3000, 10, ''),
      N('hold_ms', 'Hold (ms)', 200, 0, 4000, 10, ''),
      P('glow', 'Colour', 'cyan', GLOWS),
      N('bands', 'Shell layers', 3, 1, 5, 1, 'Nested cel shells, brighter inside.'),
      N('debris', 'Rim debris', 24, 0, 150, 1, ''),
      N('sparkles', 'Sparkles', 30, 0, 200, 1, ''),
      B('pillar', 'Light pillar', true, ''),
      B('flash', 'Impact frame', true, ''),
      B('scorch', 'Scorch mark', true, ''),
      P('tint', 'Debris colour', 'auto', TINTS), ...common(3)]}];
const KIND = {}; KINDS.forEach(k => { KIND[k.id] = k; });

// World Studio 3D: one master section (events, wind) + one section per kind (World3D.SECTIONS)
const EVENTS = [['splat', 'Ground splat', ['upheaval', 'eruption', 'shock_ring'], 100, 'A thrown fighter slammed into the ground.'],
  ['landing', 'Hard landing', ['shock_ring', 'dust_blast'], 45, 'A fast fall / heavy landing.'],
  ['heavy', 'Heavy hit', ['dust_blast'], 60, 'A heavy / blowback hit on a fighter near the ground.'],
  ['ko', 'K.O.', ['fireball', 'upheaval'], 100, ''],
  ['fx_impact', 'FX impact on the ground', ['energy_dome', 'fissure'], 70, 'An FX Studio impact burst close to the ground (planet "FX and the world").'],
  ['break', 'Scenery breaks', ['shrapnel', 'dust_blast'], 70, 'A pillar, boulder, tree or crystal is smashed.'],
  ['slide', 'Knockback slide', ['dust_blast'], 50, 'A fast knockback starts sliding along the ground (blown the way it slides).']];
const IDS = KINDS.map(k => k.id);
const MASTER = {id: 'impactfx', title: 'Impact FX', help: 'Anime environmental impact FX on top of the craters and trenches: tick which FX each world event fires. Each FX has its own section below. FX Studio 3D can also fire any of them from an action ("Ground impact FX"). Works on the planet and on the flat arena.', fields: [
  B('enabled', 'World events fire Impact FX', true, 'Off = no Impact FX from splats, landings, hits, K.O.s etc. FX Studio 3D per-action impacts still play.'),
  N('size_pct', 'Size, all (%)', 100, 10, 400, 5, ''),
  N('amount_pct', 'Amount, all (%)', 100, 10, 400, 5, 'Fewer pieces = lighter on the GPU.'),
  N('wind_deg', 'Wind from (°)', 0, -180, 180, 1, 'Direction the wind blows TOWARD, 0 = north. Smoke drifts with it; "fixed angle / wind" FX point with it.'),
  N('wind_mps', 'Wind speed (m/s)', 2, 0, 30, 0.5, ''),
  N('gust_pct', 'Gusts (%)', 40, 0, 100, 1, 'The wind rises and falls.'),
  N('max_live', 'Most at once', 24, 1, 120, 1, 'The oldest goes first.'),
  N('cooldown_ms', 'Same event again after (ms)', 150, 0, 3000, 10, 'Stops spam from rapid repeats of one event.'),
  ...EVENTS.flatMap(([k, l, d, pct, h]) => [['ev_' + k, l + ': FX', 'list', d.slice(), IDS, 0, 0, h], N('ev_' + k + '_pct', l + ': size (%)', pct, 10, 400, 5, '')])]};
const SECTIONS = [MASTER, ...KINDS.map(k => ({id: 'ifx_' + k.id, title: 'Impact FX: ' + k.title, help: k.help, fields: k.fields}))];

function defaults(kind) { const k = KIND[kind]; const o = {}; if (!k) return o; for (const f of k.fields) o[f[0]] = Array.isArray(f[3]) ? f[3].slice() : f[3]; return o; }
function mergeField(f, x, o) {
  if (f[2] === 'bool' && typeof x === 'boolean') o[f[0]] = x;
  else if (f[2] === 'num' && typeof x === 'number' && isFinite(x)) o[f[0]] = x;
  else if (f[2] === 'pick' && typeof x === 'string' && f[4].some(p => p[0] === x)) o[f[0]] = x;
  else if (f[2] === 'list' && Array.isArray(x)) o[f[0]] = x.filter(v => f[4].includes(v)); }
function cfg(kind, src) { const o = defaults(kind); const k = KIND[kind]; if (k && src && typeof src === 'object') for (const f of k.fields) mergeField(f, src[f[0]], o); return o; }
// FX Studio 3D per-action entries: action_settings[a].impact3d = [{kind, at_ms, at, ahead_m, side_m, height_m, set: {...}}]
const ATS = [['target', 'the target'], ['fighter', 'the fighter'], ['front', 'in front of the fighter'], ['mid', 'half way between']];
function entry(e) { if (!e || typeof e !== 'object' || !KIND[e.kind]) return null;
  return {kind: e.kind, on: e.on !== false, at_ms: Math.max(0, +e.at_ms || 0), at: ATS.some(a => a[0] === e.at) ? e.at : 'target', ahead_m: +e.ahead_m || 0, side_m: +e.side_m || 0,
    on_hit: !!e.on_hit, set: cfg(e.kind, e.set), name: typeof e.name === 'string' ? e.name : ''}; }
function actList(src) { if (!Array.isArray(src)) return null; const l = src.map(entry).filter(e => e && e.on); return l.length ? l : null; }

/* ------------------------------------------------------------------ helpers */
function rngOf(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - (1 - t) * (1 - t) * (1 - t);
const easeBack = t => { const c = 1.9; t -= 1; return 1 + (c + 1) * t * t * t + c * t * t; };
const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _c3 = new THREE.Color();
function mixHex(a, b, t, out) { _c1.setHex(a); _c2.setHex(b); return (out || new THREE.Color()).copy(_c1).lerp(_c2, clamp(t, 0, 1)); }
function gradMap() { const d = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; }

/* ------------------------------------------------------------------ instanced pools */
const POOLS = {
  puff: {geo: () => new THREE.IcosahedronGeometry(1, 1), mat: 'toon', ink: 1.07, cap: 3200},
  fpuff: {geo: () => new THREE.IcosahedronGeometry(1, 1), mat: 'flat', ink: 1.08, cap: 1600},
  rock: {geo: () => new THREE.DodecahedronGeometry(1, 0), mat: 'toon', ink: 1.1, cap: 2000},
  slab: {geo: () => new THREE.CylinderGeometry(0.78, 1, 1, 5), mat: 'toon', ink: 1.07, cap: 900},
  shard: {geo: () => new THREE.ConeGeometry(0.5, 1, 4), mat: 'toon', ink: 1.12, cap: 1200},
  glow: {geo: () => new THREE.IcosahedronGeometry(1, 1), mat: 'add', cap: 2400},
  core: {geo: () => new THREE.IcosahedronGeometry(1, 2), mat: 'flat', ink: 1.06, cap: 200},
  ring: {geo: () => new THREE.RingGeometry(0.8, 1, 64).rotateX(-Math.PI / 2), mat: 'addD', cap: 300},
  band: {geo: () => new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2), mat: 'flatD', cap: 300},
  bar: {geo: () => new THREE.BoxGeometry(1, 1, 1), mat: 'decal', cap: 1600},
  gbar: {geo: () => new THREE.BoxGeometry(1, 1, 1), mat: 'add', cap: 1600},
  dome: {geo: () => new THREE.SphereGeometry(1, 40, 14, 0, TAU, 0, Math.PI / 2), mat: 'addD', cap: 60}};
const ORDER = Object.keys(POOLS);

class System {
  /* parent: where it draws. hooks (all optional): groundH(x, z) m, pal() {dust, dark, rock}, onCrater(x, y, z, r),
     onScorch(x, y, z, r), onShake(k), onFlash(k, hex). */
  constructor(parent, hooks) {
    this.parent = parent; this.hooks = hooks || {}; this.list = []; this.time = 0; this.wind = {x: 0, z: 0, gust: 0};
    this.grad = gradMap(); this.root = new THREE.Group(); this.root.name = 'impact3d'; parent.add(this.root);
    const ink = new THREE.MeshBasicMaterial({color: 0x07060c, side: THREE.BackSide});
    const mats = {
      toon: () => new THREE.MeshToonMaterial({color: 0xffffff, gradientMap: this.grad}),
      flat: () => new THREE.MeshBasicMaterial({color: 0xffffff}),
      flatD: () => new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3}),
      decal: () => new THREE.MeshBasicMaterial({color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4}),
      add: () => new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}),
      addD: () => new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide})};
    this.pools = {}; this.disp = [ink];
    for (const id of ORDER) { const d = POOLS[id], geo = d.geo(), mat = mats[d.mat](); this.disp.push(geo, mat);
      const m = new THREE.InstancedMesh(geo, mat, d.cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.count = 0;   /* r128 sizes the colour buffer by count: set it first */ m.renderOrder = d.mat === 'add' || d.mat === 'addD' ? 3 : 0; this.root.add(m);
      const p = {m, n: 0, cap: d.cap, ink: null};
      if (d.ink) { const g2 = geo.clone().scale(d.ink, d.ink, d.ink); this.disp.push(g2); const k = new THREE.InstancedMesh(g2, ink, d.cap); k.instanceMatrix = m.instanceMatrix; k.frustumCulled = false; k.count = 0; this.root.add(k); p.ink = k; }
      this.pools[id] = p; }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._col = new THREE.Color();
  }
  gh(x, z) { const h = this.hooks.groundH; return h ? (h(x, z) || 0) : 0; }
  pal(tint) { if (tint && tint !== 'auto' && TINT[tint]) return TINT[tint]; const p = this.hooks.pal && this.hooks.pal(); return p || TINT.dirt; }
  setWind(deg, mps, gustPct) { const a = (deg || 0) * D2R; this.wind.x = Math.sin(a) * (mps || 0); this.wind.z = Math.cos(a) * (mps || 0); this.wind.gust = (gustPct || 0) / 100; }
  /* spawn(kind, settings, at {x,y,z} (ground point), dir {x,z} | null (the hit's way), opts {scale, amount, seed, col (fighter hex), t0, quiet})
     returns the effect, or null. t0 = its start on this System's clock (FX Studio scrubbing); default now. */
  spawn(kind, set, at, dir, opts) {
    const K = KIND[kind]; if (!K) return null; opts = opts || {}; const c = cfg(kind, set);
    const seed = opts.seed != null ? opts.seed : (Math.random() * 1e9) | 0, R = rngOf(seed);
    let dx = dir ? dir.x : 0, dz = dir ? dir.z : 0, dl = Math.hypot(dx, dz);
    const w = this.wind, wl = Math.hypot(w.x, w.z);
    let base;   // base angle (radians, atan2(x, z): 0 = +z)
    if (c.dir_mode === 'wind') base = wl > 1e-3 ? Math.atan2(w.x, w.z) : 0;
    else if (c.dir_mode === 'round' || dl < 1e-4) base = R() * TAU;
    else base = Math.atan2(dx / dl, dz / dl);
    base += (c.angle_deg || 0) * D2R;
    const e = {kind, c, seed, R, o: new THREE.Vector3(at.x, at.y != null ? at.y : this.gh(at.x, at.z), at.z), base,
      round: c.dir_mode === 'round', S: (c.size_pct / 100) * (opts.scale || 1), A: (c.amount_pct / 100) * (opts.amount || 1),
      sp: c.speed_pct / 100, L: c.life_pct / 100, ch: c.chaos_pct / 100, t0: opts.t0 != null ? opts.t0 : this.time, age: 0, dur: 0,
      ps: [], hooks: [], fired: 0, fcol: opts.col != null ? opts.col : 0xffffff, quiet: !!opts.quiet, wind: {x: w.x, z: w.z}};
    e.pal = this.pal(c.tint);
    BUILD[kind](this, e);
    for (const p of e.ps) { this._solve(e, p); e.dur = Math.max(e.dur, p.b + p.life); }
    e.hooks.sort((a, b) => a.t - b.t);
    const max = opts.max || 0; if (max > 0) while (this.list.length >= max) this.list.shift();
    this.list.push(e); return e;
  }
  // a fan direction for piece i: clumped into seeded lobes by Chaos (uneven, never a tidy even spread)
  fan(e, spreadDeg) { const R = e.R, S = (e.round ? 360 : spreadDeg) * D2R;
    if (!e.lobes) { const n = 2 + ((R() * 4) | 0); e.lobes = []; for (let i = 0; i < n; i++) e.lobes.push({a: (R() - .5) * S, w: .15 + R() * .35}); }
    if (R() < e.ch * .75) { const l = e.lobes[(R() * e.lobes.length) | 0]; return e.base + l.a + (R() - .5) * S * l.w; }
    return e.base + (R() - .5) * S; }
  /* pieces: closed-form ballistic. p: {pool, x,y,z (offset from e.o), vx,vy,vz, k (drag 1/s), g (m/s², + = down), b (birth s),
     life, s (peak size), ax [x,y,z] aspect, a (grow fraction), z (shrink fraction), col, col2, col3, c2 (when col3 starts, 0..1),
     wf (wind 0..), land (stops on the ground), bounce (0..1), spin [x,y,z] rad/s, rot [x,y,z], minY (keep above ground by), fade (additive dim)} */
  _at(p, s, t, out) { const k = p.k || 0, e = k > 0 ? Math.exp(-k * t) : 1, f = k > 0 ? (1 - e) / k : t, g = p.g || 0;
    out.x = s.x + s.vx * f; out.z = s.z + s.vz * f;
    out.y = k > 0 ? s.y + (s.vy + g / k) * f - g * t / k : s.y + s.vy * t - .5 * g * t * t; return out; }
  _vy(p, s, t) { const k = p.k || 0, g = p.g || 0; if (k > 0) { const e = Math.exp(-k * t); return s.vy * e - g / k * (1 - e); } return s.vy - g * t; }
  _solve(e, p) {
    p.life = Math.max(.02, p.life); p.b = Math.max(0, p.b || 0); p.ax = p.ax || [1, 1, 1]; p.rot = p.rot || [0, 0, 0]; p.spin = p.spin || [0, 0, 0];
    p.segs = [{t: 0, x: p.x, y: p.y, z: p.z, vx: p.vx || 0, vy: p.vy || 0, vz: p.vz || 0}];
    if (!p.land) return; const o = e.o, v = {x: 0, y: 0, z: 0}; let bn = p.bounce > 0 ? 2 : 0;
    for (let si = 0; si < 3; si++) { const s = p.segs[si], T = p.life - s.t; let lo = 0, hi = -1; const n = 22;
      for (let i = 1; i <= n; i++) { const t = T * i / n; this._at(p, s, t, v); const gy = this.gh(o.x + v.x, o.z + v.z) - o.y + p.s * p.ax[1] * .4;
        if (v.y < gy && this._vy(p, s, t) < 0) { hi = t; break; } lo = t; }
      if (hi < 0) return;
      for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; this._at(p, s, m, v); const gy = this.gh(o.x + v.x, o.z + v.z) - o.y + p.s * p.ax[1] * .4; if (v.y < gy) hi = m; else lo = m; }
      this._at(p, s, hi, v); const gy = this.gh(o.x + v.x, o.z + v.z) - o.y + p.s * p.ax[1] * .4;
      const k = p.k || 0, ek = k > 0 ? Math.exp(-k * hi) : 1, vy = this._vy(p, s, hi);
      const land = {t: s.t + hi, x: v.x, y: gy, z: v.z, vx: s.vx * ek, vy: 0, vz: s.vz * ek, rest: true};
      if (bn > 0 && -vy > 2.5) { bn--; land.rest = false; land.vy = -vy * p.bounce; land.vx *= .55; land.vz *= .55; p.segs.push(land); p.lands = p.lands || []; p.lands.push(land.t); continue; }
      land.vx = land.vz = 0; p.segs.push(land); p.lands = p.lands || []; p.lands.push(land.t); p.restT = land.t; return; }
  }
  // position of piece p at its own age t (since birth) -> out (offset from e.o); returns true while flying
  pos(e, p, t, out) { const sg = p.segs; let s = sg[0]; for (let i = sg.length - 1; i > 0; i--) if (t >= sg[i].t) { s = sg[i]; break; }
    if (s.rest) { out.x = s.x; out.y = s.y; out.z = s.z; return false; }
    this._at(p, s, t - s.t, out);
    if (p.wf) { const tt = t - s.t, k = p.k || 1, f = (1 - Math.exp(-k * tt)) / k, gu = 1 + this.wind.gust * Math.sin(this.time * 1.7 + p.b * 9) * .8, d = (tt - f) * p.wf * gu;
      out.x += e.wind.x * d; out.z += e.wind.z * d; }
    if (p.minY != null) { const gy = this.gh(e.o.x + out.x, e.o.z + out.z) - e.o.y + p.minY; if (out.y < gy) out.y = gy; }
    return true; }
  emit(pool, x, y, z, sx, sy, sz, q, col) { const P = this.pools[pool]; if (!P || P.n >= P.cap || !(sx > 1e-4 && sy > 1e-4 && sz > 1e-4)) return;
    // clear view: a solid piece that would swallow the camera is skipped (this.cam = camera spot in this System's space)
    const C = this.cam; if (C && P.ink) { const r = Math.max(sx, sy, sz) + (this.camR || .5), dx = x - C.x, dy = y - C.y, dz = z - C.z; if (dx * dx + dy * dy + dz * dz < r * r) return; }
    this._p.set(x, y, z); this._s.set(sx, sy, sz); this._m.compose(this._p, q, this._s); P.m.setMatrixAt(P.n, this._m); P.m.setColorAt(P.n, col); P.n++; }
  emitE(pool, x, y, z, sx, sy, sz, rx, ry, rz, col) { this._e.set(rx, ry, rz); this._q.setFromEuler(this._e); this.emit(pool, x, y, z, sx, sy, sz, this._q, col); }
  _drawPiece(e, p, age) {
    const t = age - p.b; if (t < 0 || t > p.life) return; const u = t / p.life, o = e.o, v = this._p2 || (this._p2 = new THREE.Vector3());
    const fly = this.pos(e, p, t, v);
    const a = p.a == null ? .15 : p.a, z = p.z == null ? .35 : p.z;
    let s = u < a ? easeOut(u / a) : u > 1 - z ? Math.pow((1 - u) / z, .6) : 1; s *= p.s; if (p.grow) s *= 1 + p.grow * u;
    if (p.tw) s *= .55 + .45 * Math.abs(Math.sin(t * p.tw + p.b * 7));
    const col = this._col; if (p.col3 != null && u >= p.c2) mixHex(p.col2, p.col3, (u - p.c2) / Math.max(.01, 1 - p.c2), col);
    else if (p.col2 != null) mixHex(p.col, p.col2, p.col3 != null ? u / Math.max(.01, p.c2) : u, col); else col.setHex(p.col);
    if (p.fade) col.multiplyScalar(Math.pow(1 - u, p.fade));
    const tr = p.restT != null ? Math.min(t, p.restT) : t;
    let pool = p.pool; if (p.pool2 && u >= p.swap) pool = p.pool2;
    if (p.align && fly) { const s0 = p.segs; let sg = s0[0]; for (let i = s0.length - 1; i > 0; i--) if (t >= s0[i].t) { sg = s0[i]; break; }
      const tt = t - sg.t, kk = p.k || 0, ek = kk > 0 ? Math.exp(-kk * tt) : 1, d = this._d || (this._d = new THREE.Vector3());
      d.set(sg.vx * ek, this._vy(p, sg, tt), sg.vz * ek); if (d.lengthSq() > 1e-6) { d.normalize(); this._q.setFromUnitVectors(UPV, d); this._q2 = this._q2 || new THREE.Quaternion(); this._q2.setFromAxisAngle(UPV, p.rot[1] + p.spin[1] * t); this._q.multiply(this._q2);
        this.emit(pool, o.x + v.x, o.y + v.y, o.z + v.z, s * p.ax[0], s * p.ax[1], s * p.ax[2], this._q, col); return; } }
    this.emitE(pool, o.x + v.x, o.y + v.y, o.z + v.z, s * p.ax[0], s * p.ax[1], s * p.ax[2], p.rot[0] + p.spin[0] * tr, p.rot[1] + p.spin[1] * tr, p.rot[2] + p.spin[2] * tr, col);
  }
  _fire(e, age) { while (e.fired < e.hooks.length && e.hooks[e.fired].t <= age) { const h = e.hooks[e.fired++]; if (!e.quiet && !this.mute) { try { h.fn(this.hooks); } catch (err) { console.error(err); } } } }
  // the game: advance by dt seconds of real time
  step(dt) { this.time += dt; for (let i = this.list.length - 1; i >= 0; i--) { const e = this.list[i]; e.age = (this.time - e.t0) * e.sp; this._fire(e, e.age); if (e.age > e.dur + .05) this.list.splice(i, 1); }
    this.render(); }
  // FX Studio 3D: everything at clock time t (scrub); hooks fire only going forward
  setTime(t) { this.time = t; for (const e of this.list) { const a = (t - e.t0) * e.sp; if (a < e.age) e.fired = e.hooks.findIndex(h => h.t > a) < 0 ? e.hooks.length : e.hooks.findIndex(h => h.t > a); e.age = a; this._fire(e, a); }
    this.render(); }
  clear() { this.list.length = 0; this.render(); }
  liveCount() { return this.list.length; }
  render() { for (const id of ORDER) this.pools[id].n = 0;
    for (const e of this.list) { if (e.age < 0) continue; for (const p of e.ps) this._drawPiece(e, p, e.age); const d = DRAW[e.kind]; if (d) d(this, e, e.age); }
    for (const id of ORDER) { const P = this.pools[id]; P.m.count = P.n; P.m.instanceMatrix.needsUpdate = true; if (P.m.instanceColor) P.m.instanceColor.needsUpdate = true; if (P.ink) P.ink.count = P.n; } }
  dispose() { this.parent.remove(this.root); this.disp.forEach(x => x.dispose && x.dispose()); this.grad.dispose(); this.list = []; }
}
const UPV = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ shared builders */
const rr = (R, a, b) => a + R() * (b - a);
const sgn = R => R() < .5 ? -1 : 1;
function spinOf(R, k) { return [rr(R, -k, k), rr(R, -k, k), rr(R, -k, k)]; }
// cel smoke puff (toon, ink, pops away by shrinking)
function puff(e, o) { e.ps.push(Object.assign({pool: 'puff', k: 2, g: 0, a: .18, z: .45, rot: [e.R() * 6, e.R() * 6, 0], spin: spinOf(e.R, .8), minY: o.s ? o.s * .35 : .2}, o)); }
function rock(e, o) { const R = e.R, s = o.s; e.ps.push(Object.assign({pool: 'rock', k: .25, g: 18, a: .04, z: .15, land: true, bounce: .3, ax: [rr(R, .7, 1.3), rr(R, .55, 1.1), rr(R, .7, 1.3)], rot: [R() * 6, R() * 6, R() * 6], spin: spinOf(R, 9)}, o, {s})); }
// low dust ring rolling out round a point (skirts, small blasts)
function skirt(e, n, r, sz, t0, life, col, col2, ox, oz) { const R = e.R;
  for (let i = 0; i < n; i++) { const a = R() * TAU, k = 3.2, sp = r * k * rr(R, .6, 1.05);
    puff(e, {x: (ox || 0) + Math.sin(a) * .3, y: sz * .4, z: (oz || 0) + Math.cos(a) * .3, vx: Math.sin(a) * sp, vy: rr(R, .2, 1.4), vz: Math.cos(a) * sp, k, g: -.6,
      b: t0 + R() * .06 * (1 + e.ch * 2), life: life * rr(R, .7, 1.2), s: sz * rr(R, .65, 1.3), col, col2, wf: .4}); } }
function speedLine(e, x, y, z, vx, vy, vz, len, w, b, life, col) {
  e.ps.push({pool: 'gbar', x, y, z, vx, vy, vz, k: 0, g: 0, b, life, s: 1, ax: [w, len, w], a: .05, z: .6, col, fade: 1.5, align: true}); }
const lerpHex = (a, b, t) => mixHex(a, b, t).getHex();

/* ------------------------------------------------------------------ the ten FX */
const BUILD = {}, DRAW = {};

// 1 directional dust blast
BUILD.dust_blast = (sys, e) => { const c = e.c, R = e.R, S = e.S, L = e.L, pal = e.pal;
  const k = 3 / Math.max(.05, c.roll_s), n = Math.round(c.puffs * e.A), light = lerpHex(pal.dust, 0xffffff, .25);
  for (let i = 0; i < n; i++) { const a = sys.fan(e, c.spread_deg), f = Math.pow(R(), .55), d = c.reach_m * S * f * rr(R, .85, 1.1);
    const sp = d * k, size = c.puff_m * S * (.55 + f * .9) * rr(R, .7, 1.3) * (1 + e.ch * (R() - .5) * .6);
    puff(e, {x: Math.sin(a) * .2, y: size * .5, z: Math.cos(a) * .2, vx: Math.sin(a) * sp, vy: c.billow_m * S * k * rr(R, .1, .55), vz: Math.cos(a) * sp, k, g: -c.billow_m * S * .25,
      b: R() * .08 * (1 + e.ch * 3) + f * .05, life: 2.4 * L * rr(R, .65, 1.25), s: size, grow: .6, col: light, col2: pal.dust, wf: c.wind_pct / 100}); }
  // rolling billows: born later, mid way out, churning up higher
  for (let i = 0; i < Math.round(n * .45); i++) { const a = sys.fan(e, c.spread_deg), f = rr(R, .25, .8), d = c.reach_m * S * f, tb = c.roll_s * f * .6;
    const size = c.puff_m * S * rr(R, .6, 1.1);
    puff(e, {x: Math.sin(a) * d * .55, y: size * .4, z: Math.cos(a) * d * .55, vx: Math.sin(a) * d * 1.2, vy: c.billow_m * S * rr(R, .8, 2), vz: Math.cos(a) * d * 1.2, k: 1.8, g: -.4,
      b: tb + R() * .15, life: 2 * L * rr(R, .6, 1.1), s: size, grow: .8, col: pal.dust, col2: pal.dark, wf: c.wind_pct / 100}); }
  for (let i = 0; i < Math.round(c.grit * e.A); i++) { const a = sys.fan(e, c.spread_deg), sp = rr(R, 6, 16) * Math.sqrt(S);
    rock(e, {x: 0, y: .2, z: 0, vx: Math.sin(a) * sp, vy: rr(R, 1.5, 5), vz: Math.cos(a) * sp, b: R() * .05, life: 2.2 * L * rr(R, .7, 1.2), s: rr(R, .06, .18) * S, col: pal.rock, bounce: .35}); }
  if (c.lines) for (let i = 0; i < Math.round(10 * e.A); i++) { const a = sys.fan(e, c.spread_deg), sp = c.reach_m * S * 4;
    speedLine(e, Math.sin(a) * .5, rr(R, .1, 1.2) * S, Math.cos(a) * .5, Math.sin(a) * sp, 0, Math.cos(a) * sp, rr(R, 1.2, 2.6) * S, .05, R() * .06, .22, 0xffffff); }
};

// 2 ground shockwave ring
BUILD.shock_ring = (sys, e) => { const c = e.c, R = e.R, S = e.S, pal = e.pal, rad = c.radius_m * S, T = rad / Math.max(.5, c.speed_mps) * 1.6;
  e.ring = {rad, T, n: c.rings, gap: c.gap_ms / 1000, sk: c.skew_pct / 100};
  const front = (j, r) => j * e.ring.gap + T * (1 - Math.sqrt(Math.max(0, 1 - r / rad)));   // time the front j reaches radius r
  const ex = (a) => 1 + e.ring.sk * Math.cos(a - e.base);
  for (let j = 0; j < c.rings; j++) { const n = Math.round(22 * e.A * (1 - j * .15));
    for (let i = 0; i < n; i++) { const a = (i + (R() - .5) * (.4 + e.ch)) / n * TAU, r = rad * rr(R, .25, 1) * ex(a), b = front(j, r / ex(a));
      const h = c.wall_m * S * (1 - j * .2) * rr(R, .6, 1.2);
      puff(e, {x: Math.sin(a) * r, y: h * .45, z: Math.cos(a) * r, vx: Math.sin(a) * rr(R, 1, 3), vy: rr(R, .3, 1.2) * h, vz: Math.cos(a) * rr(R, 1, 3), k: 2.5, g: -.3,
        b, life: 1.6 * e.L * rr(R, .5, 1.1), s: h * rr(R, .8, 1.4), a: .1, z: .55, col: lerpHex(pal.dust, 0xffffff, .2), col2: pal.dust, wf: .5}); } }
  for (let i = 0; i < Math.round(c.pebbles * e.A); i++) { const a = R() * TAU, r = rad * Math.sqrt(R()) * ex(a);
    rock(e, {x: Math.sin(a) * r, y: .1, z: Math.cos(a) * r, vx: Math.sin(a) * rr(R, .5, 2.5), vy: rr(R, 2, 5.5) * Math.sqrt(S), vz: Math.cos(a) * rr(R, .5, 2.5), b: front(0, r / ex(a)),
      life: 1.4 * e.L * rr(R, .8, 1.3), s: rr(R, .05, .14) * S, col: pal.rock, bounce: .3}); }
  e.dur = T + c.gap_ms / 1000 * c.rings + .4;
};
DRAW.shock_ring = (sys, e, age) => { const g = e.ring, o = e.o, c = e.c, col = sys._col;
  for (let j = 0; j < g.n; j++) { const t = age - j * g.gap; if (t < 0 || t > g.T) continue; const u = t / g.T, r = g.rad * (1 - (1 - u) * (1 - u)), s = Math.max(.05, r);
    const sx = s * (1 + g.sk * .5), sz = s * (1 + g.sk * .5) * (1 - g.sk * .35), q = sys._q.setFromAxisAngle(UPV, e.base);
    const y = o.y + .06 + (sys.gh(o.x, o.z) - o.y);
    mixHex(e.pal.dust, e.pal.dark, u, col); sys.emit('band', o.x, y, o.z, sx * 1.02, 1, sz * 1.02, q, col);
    if (c.glow) { col.setHex(0xffffff).multiplyScalar(Math.pow(1 - u, 1.2) * (1 - j * .2)); sys.emit('ring', o.x, y + .02, o.z, sx, 1, sz, q, col); } } };

// 3 sky eruption
BUILD.eruption = (sys, e) => { const c = e.c, R = e.R, S = e.S, L = e.L, pal = e.pal, H = c.height_m * S, rise = Math.max(.05, c.rise_s), g = 2 * H / (rise * rise);
  const lean = Math.tan(c.lean_deg * D2R), lx = Math.sin(e.base) * lean, lz = Math.cos(e.base) * lean, W = c.width_m * S;
  const n = Math.round(46 * e.A);
  for (let i = 0; i < n; i++) { const f = Math.pow(R(), .7), h = H * (.25 + .75 * f), vy = Math.sqrt(2 * g * h), a = R() * TAU, r = W * .35 * R();
    puff(e, {x: Math.sin(a) * r, y: .3, z: Math.cos(a) * r, vx: Math.sin(a) * W * rr(R, .2, .9) + vy * lx, vy, vz: Math.cos(a) * W * rr(R, .2, .9) + vy * lz, k: 0, g,
      b: R() * rise * .55 * (1 + e.ch), life: (vy / g) * rr(R, 1.4, 2) + .3 * L, s: W * (.35 + .55 * f) * rr(R, .7, 1.25), a: .08, z: .4, grow: .5,
      col: lerpHex(pal.dust, 0xffffff, .15), col2: pal.dark, minY: .2}); }
  if (c.plume) for (let i = 0; i < Math.round(16 * e.A); i++) { const a = R() * TAU, sp = rr(R, 2, 6) * Math.sqrt(S);
    puff(e, {x: H * lx + Math.sin(a) * W * .3, y: H * rr(R, .85, 1.02), z: H * lz + Math.cos(a) * W * .3, vx: Math.sin(a) * sp, vy: rr(R, .5, 2), vz: Math.cos(a) * sp, k: 1.6, g: -.3,
      b: rise * rr(R, .8, 1.05), life: 2.6 * L * rr(R, .7, 1.2), s: W * rr(R, .6, 1.1), grow: .7, col: pal.dust, col2: pal.dark, wf: .8, minY: 1}); }
  const fo = c.fallout_m * S;
  for (let i = 0; i < Math.round(c.rocks * e.A); i++) { const h = H * rr(R, .45, 1.1), vy = Math.sqrt(2 * 18 * h), tf = 2 * vy / 18, d = fo * Math.sqrt(R()), a = R() * TAU;
    rock(e, {x: 0, y: .3, z: 0, vx: Math.sin(a) * d / tf + vy * lx, vy, vz: Math.cos(a) * d / tf + vy * lz, k: 0, g: 18, b: R() * rise * .6,
      life: tf + 1.5 * L * rr(R, 1, 2), s: c.rock_m * S * rr(R, .5, 1.3), col: R() < .5 ? pal.rock : pal.dark, bounce: .25}); }
  if (c.skirt) skirt(e, Math.round(16 * e.A), W * 1.6, W * .55, 0, 1.6 * L, lerpHex(pal.dust, 0xffffff, .2), pal.dust);
  if (c.lines) for (let i = 0; i < Math.round(12 * e.A); i++) { const a = R() * TAU, r = W * rr(R, .7, 1.6);
    speedLine(e, Math.sin(a) * r, rr(R, 0, H * .3), Math.cos(a) * r, 0, H / rise * 1.6, 0, rr(R, H * .15, H * .35), .06, R() * rise * .5, .3, 0xffffff); }
  if (c.crater) e.hooks.push({t: 0, fn: h => h.onCrater && h.onCrater(e.o.x, e.o.y, e.o.z, W * .9)});
  e.hooks.push({t: 0, fn: h => h.onShake && h.onShake(.7 * Math.min(1.5, S))});
};

// 4 upheaval crater: slabs pushed out, tilted, stacked
BUILD.upheaval = (sys, e) => { const c = e.c, R = e.R, S = e.S, pal = e.pal, jag = c.jag_pct / 100;
  e.slabs = []; const stay = c.stay_s * e.L, sink = 1.2, rise = c.rise_ms / 1000;
  for (let row = 0; row < c.rows; row++) { const rad = c.radius_m * S * (1 + row * .55), n = Math.round(c.slabs * (1 + row * .45) * Math.min(2, e.A));
    for (let i = 0; i < n; i++) { if (R() < jag * .18) continue;
      const a = (i + (R() - .5) * jag * .9) / n * TAU + row * .3, w = 1 + c.skew_pct / 100 * Math.cos(a - e.base);
      const r = rad * (1 + (R() - .5) * jag * .3), size = c.slab_m * S * (1 - row * .18) * (.7 + .3 * w) * rr(R, 1 - jag * .4, 1 + jag * .3);
      const stack = Math.max(1, Math.min(c.stack_max, Math.round(1 + R() * (c.stack_max - .5) * Math.min(1.4, w) * (row === 0 ? 1 : .75))));
      const radial = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), tan = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
      const base = new THREE.Vector3(radial.x * r, 0, radial.z * r); base.y = sys.gh(e.o.x + base.x, e.o.z + base.z) - e.o.y;
      let tilt = (c.tilt_deg * D2R) * rr(R, .7, 1.2) * (1 - row * .15), top = base.clone(), twist = (R() - .5) * jag * .8;
      const col = lerpHex(R() < .5 ? pal.rock : pal.dark, pal.dust, R() * .3);
      for (let k = 0; k < stack; k++) { const h = size * rr(R, .9, 1.6) * (k ? .75 : 1), wd = size * rr(R, .8, 1.3), th = size * rr(R, .35, .55);
        const up = new THREE.Vector3().copy(UPV).multiplyScalar(Math.cos(tilt)).addScaledVector(radial, Math.sin(tilt)).normalize();
        const rx = new THREE.Vector3().copy(radial).multiplyScalar(Math.cos(tilt)).addScaledVector(UPV, -Math.sin(tilt));
        const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rx, up, tan)).multiply(new THREE.Quaternion().setFromAxisAngle(UPV, twist));
        const ctr = top.clone().addScaledVector(up, h * .5 * (k ? 1 : .7)); if (k) ctr.addScaledVector(radial, th * rr(R, .1, .5));
        e.slabs.push({p: ctr, q, sx: th, sy: h, sz: wd, up, b: row * .07 + (r / Math.max(.1, rad)) * .03 + k * .06 + R() * .07 * (1 + e.ch * 2), col, k});
        top = ctr.clone().addScaledVector(up, h * .5); tilt += (12 + R() * 30) * D2R * (R() < .2 ? -1 : 1); twist += (R() - .5) * .6; }
      // chunks thrown off as it punches up
      for (let m = 0; m < 2; m++) rock(e, {x: base.x, y: .3, z: base.z, vx: radial.x * rr(R, 2, 6), vy: rr(R, 3, 8), vz: radial.z * rr(R, 2, 6), b: row * .07 + R() * .1, life: 2 * e.L * rr(R, .7, 1.2), s: size * rr(R, .12, .25), col: pal.rock}); } }
  e.up = {rise, stay, sink};
  if (c.dust) skirt(e, Math.round(18 * e.A), c.radius_m * S * 2.2, c.slab_m * S * .9, .02, 1.8 * e.L, lerpHex(pal.dust, 0xffffff, .2), pal.dust);
  if (c.crater) e.hooks.push({t: 0, fn: h => h.onCrater && h.onCrater(e.o.x, e.o.y, e.o.z, c.radius_m * S * .85)});
  e.hooks.push({t: 0, fn: h => h.onShake && h.onShake(.6 * Math.min(1.5, S))});
  e.dur = Math.max(e.dur, stay + sink + 1);
};
DRAW.upheaval = (sys, e, age) => { const o = e.o, U = e.up, col = sys._col;
  for (const s of e.slabs) { const t = age - s.b; if (t < 0) continue; const u = clamp(t / U.rise, 0, 1), k = easeBack(u);
    let off = (1 - k) * s.sy * 1.1; const st = age - U.stay; if (st > 0) off += easeOut(clamp(st / U.sink, 0, 1)) * s.sy * 1.3; if (st > U.sink) continue;
    col.setHex(s.col); sys.emit('slab', o.x + s.p.x - s.up.x * off, o.y + s.p.y - s.up.y * off, o.z + s.p.z - s.up.z * off, s.sx, s.sy, s.sz, s.q, col); } };

// 5 glowing fissure cracks
BUILD.fissure = (sys, e) => { const c = e.c, R = e.R, S = e.S, pal = e.pal; e.segs = [];
  const glow = c.glow === 'none' ? null : c.glow === 'fighter' ? e.fcol : GLOW[c.glow];
  const grow = (x, z, a, len, d0, w, depth) => { let d = d0, L = 0;
    while (L < len) { const sl = rr(R, .5, 1.1) * Math.sqrt(S), a2 = a + (R() - .5) * (.3 + e.ch) * .9;
      const x2 = x + Math.sin(a2) * sl, z2 = z + Math.cos(a2) * sl, ww = w * (1 - L / len * .75);
      e.segs.push({x, z, x2, z2, a: a2, l: sl, d, w: ww}); x = x2; z = z2; d += sl; L += sl; a = a2 * .7 + a * .3;
      if (depth < 2 && R() < c.branch_pct / 100 * .35) grow(x, z, a + sgn(R) * rr(R, .4, 1.1), (len - L) * rr(R, .3, .7), d, ww * .7, depth + 1); } };
  for (let i = 0; i < Math.round(c.cracks * Math.min(2, e.A)); i++) grow(0, 0, sys.fan(e, c.spread_deg), c.length_m * S * rr(R, .55, 1.15), 0, c.width_m * S, 0);
  e.fis = {sp: c.speed_mps, stay: c.stay_s * e.L, glow};
  e.segs.forEach((s, i) => { const t = s.d / c.speed_mps; s.t = t; const mx = (s.x + s.x2) / 2, mz = (s.z + s.z2) / 2;
    if (c.plates && i % 2 === 0) { const side = sgn(R), nx = Math.cos(s.a) * side, nz = -Math.sin(s.a) * side, ps = rr(R, .35, .7) * Math.sqrt(S);
      e.ps.push({pool: 'slab', x: mx + nx * ps * .7, y: 0, z: mz + nz * ps * .7, vx: 0, vy: rr(R, .6, 1.6), vz: 0, k: 7, g: 0, b: t, life: e.fis.stay + .5, s: ps, ax: [1, .22, 1],
        rot: [nz * rr(R, .2, .5), R() * 6, -nx * rr(R, .2, .5)], a: .02, z: .1, col: lerpHex(pal.rock, pal.dust, R() * .4)}); }
    if (c.vents && glow && R() < .35) for (let k = 0; k < 2; k++) puff(e, {pool: R() < .5 ? 'glow' : 'puff', x: mx, y: .1, z: mz, vx: rr(R, -.4, .4), vy: rr(R, 1.5, 4), vz: rr(R, -.4, .4), k: 1.2, g: -.5,
      b: t + R() * .4 + k * .3, life: rr(R, .6, 1.3), s: rr(R, .2, .45) * Math.sqrt(S), col: glow, col2: pal.dust, fade: 0, minY: .1, wf: .6}); });
  e.hooks.push({t: 0, fn: h => h.onShake && h.onShake(.35)});
  e.dur = Math.max(e.dur, e.fis.stay + 1);
};
DRAW.fissure = (sys, e, age) => { const o = e.o, F = e.fis, col = sys._col, q = sys._q;
  const fade = age > F.stay ? clamp(1 - (age - F.stay) / .8, 0, 1) : 1; if (fade <= 0) return;
  for (const s of e.segs) { const t = age - s.t; if (t < 0) continue; const u = clamp(t * F.sp / Math.max(.01, s.l), 0, 1), l = s.l * u;
    const x = o.x + s.x + Math.sin(s.a) * l * .5, z = o.z + s.z + Math.cos(s.a) * l * .5, y = sys.gh(x, z) + .025;
    q.setFromAxisAngle(UPV, s.a); col.setHex(0x0a0810); sys.emit('bar', x, y, z, s.w * fade, .03, l, q, col);
    if (F.glow != null) { const pulse = .6 + .4 * Math.sin(age * 9 + s.d * 2), heat = Math.min(1, t * 6) * Math.max(.25, 1 - t / (F.stay * .9)) * pulse * fade;
      col.setHex(F.glow).multiplyScalar(heat); sys.emit('gbar', x, y + .02, z, s.w * .55, .06, l, q, col);
      col.setHex(0xffffff).multiplyScalar(heat * Math.max(0, 1 - t * 1.5)); sys.emit('gbar', x, y + .03, z, s.w * .22, .07, l, q, col); } } };

// 6 fireball mushroom
BUILD.fireball = (sys, e) => { const c = e.c, R = e.R, S = e.S, L = e.L, pal = e.pal, Z = c.size_m * S, fire = c.fire === 'fighter' ? e.fcol : GLOW[c.fire] || GLOW.orange;
  const smoke = pal.dark, hot = lerpHex(fire, 0xffffff, .55);
  e.fb = {Z, rise: c.rise_m * S, rs: c.rise_s, fire, hot, smoke, fs: c.fire_s, life: 4 * L, roll: c.cap_roll, blobs: []};
  for (let i = 0; i < Math.round(26 * e.A); i++) { const th = R() * TAU, ph = Math.acos(rr(R, -.6, 1)); e.fb.blobs.push({x: Math.sin(ph) * Math.sin(th), y: Math.cos(ph) * .8, z: Math.sin(ph) * Math.cos(th),
    s: rr(R, .3, .55) * (1 + e.ch * (R() - .5)), d: R() * .15 * (1 + e.ch), w: rr(R, 1.5, 4) * sgn(R), ph: R() * TAU}); }
  if (c.stem) e.fb.stem = Array.from({length: Math.round(10 * e.A)}, (_, i) => ({f: (i + R() * .6) / Math.round(10 * e.A), a: R() * TAU, o: rr(R, .05, .2), s: rr(R, .7, 1.1)}));
  if (c.cap_roll) e.fb.cap = Array.from({length: Math.round(14 * e.A)}, (_, i) => ({a: (i + R() * .5) / Math.round(14 * e.A) * TAU, p: R() * TAU, s: rr(R, .7, 1.1)}));
  if (c.skirt) skirt(e, Math.round(22 * e.A), Z * 2.2, Z * .35, .03, 2 * L, lerpHex(pal.dust, 0xffffff, .2), pal.dust);
  for (let i = 0; i < Math.round(c.embers * e.A); i++) { const a = R() * TAU, sp = rr(R, 4, 14) * Math.sqrt(S);
    e.ps.push({pool: 'glow', x: 0, y: Z * .4, z: 0, vx: Math.sin(a) * sp * .6, vy: rr(R, 4, 13) * Math.sqrt(S), vz: Math.cos(a) * sp * .6, k: .8, g: 9, b: R() * .2, life: rr(R, .8, 1.8), s: rr(R, .05, .13) * Math.sqrt(S),
      col: 0xffffff, col2: fire, fade: 1, tw: 18, land: true, bounce: 0}); }
  if (c.flash) e.hooks.push({t: 0, fn: h => { h.onFlash && h.onFlash(.55, 0xffffff); h.onShake && h.onShake(1.1 * Math.min(1.5, S)); }});
  if (c.crater) e.hooks.push({t: 0, fn: h => { h.onCrater && h.onCrater(e.o.x, e.o.y, e.o.z, Z * .6); h.onScorch && h.onScorch(e.o.x, e.o.y, e.o.z, Z * 1.1); }});
  e.dur = Math.max(e.dur, e.fb.life + .2);
};
DRAW.fireball = (sys, e, age) => { const F = e.fb, o = e.o, col = sys._col, life = F.life; if (age > life) return;
  const rise = F.rise * (1 - Math.exp(-2.2 * age / F.rs)), cy = o.y + F.Z * .55 + rise, R0 = F.Z * (1 - Math.exp(-7 * age)) * (1 + .25 * age);
  const smokeT = clamp((age - F.fs) / Math.max(.05, F.fs * 1.2), 0, 1), end = clamp((age - life * .65) / (life * .35), 0, 1);
  // white-hot core flash
  if (age < .22) { const u = age / .22; col.setHex(0xffffff); sys.emitE('core', o.x, o.y + F.Z * .45, o.z, F.Z * .9 * easeOut(Math.min(1, u * 3)) * (1 - u * u), F.Z * .9 * easeOut(Math.min(1, u * 3)) * (1 - u * u), F.Z * .9 * easeOut(Math.min(1, u * 3)) * (1 - u * u), 0, 0, 0, col); }
  for (const b of F.blobs) { const t = age - b.d; if (t < 0) continue; const r = R0 * (1 + .15 * Math.sin(t * b.w + b.ph));
    const s = F.Z * b.s * Math.min(1, t * 8) * (1 - end * end) * (1 + .3 * smokeT);
    if (smokeT < 1) mixHex(F.hot, F.fire, clamp(t / Math.max(.05, F.fs), 0, 1), col); else col.setHex(F.smoke);
    if (smokeT > 0 && smokeT < 1) mixHex(F.fire, F.smoke, smokeT, col);
    sys.emitE(smokeT < .5 ? 'fpuff' : 'puff', o.x + b.x * r, cy + b.y * r, o.z + b.z * r, s, s, s, b.ph, t * .3, 0, col); }
  if (F.stem) for (const s of F.stem) { const h = (cy - o.y) * s.f, w = F.Z * (.28 + .2 * (1 - s.f)) * s.s * Math.min(1, age * 3) * (1 - end);
    mixHex(F.fire, F.smoke, clamp(smokeT + s.f * .3, 0, 1), col); const rr2 = F.Z * s.o;
    sys.emitE(smokeT < .3 ? 'fpuff' : 'puff', o.x + Math.sin(s.a + age) * rr2, o.y + h, o.z + Math.cos(s.a + age) * rr2, w, w * 1.3, w, 0, s.a, 0, col); }
  if (F.cap && age > F.rs * .35) for (const c of F.cap) { const ps = c.p + age * 3.2, rr2 = R0 * .9 + F.Z * .25 * Math.cos(ps), sz = F.Z * .32 * c.s * (1 - end) * Math.min(1, (age - F.rs * .35) * 3);
    mixHex(F.fire, F.smoke, clamp(smokeT + .3, 0, 1), col);
    sys.emitE('puff', o.x + Math.sin(c.a) * rr2, cy - R0 * .2 + F.Z * .25 * Math.sin(ps), o.z + Math.cos(c.a) * rr2, sz, sz, sz, ps, c.a, 0, col); } };

// 7 implosion -> detonation
BUILD.implosion = (sys, e) => { const c = e.c, R = e.R, S = e.S, pal = e.pal, glow = c.glow === 'fighter' ? e.fcol : GLOW[c.glow] || GLOW.violet;
  const T = c.pull_ms / 1000, H = c.hold_ms / 1000, D = T + H, lift = c.lift_m * S, P = c.pull_m * S, Bm = c.burst_m * S;
  e.imp = {T, D, lift, P, B: Bm, glow, bits: [], lines: []};
  for (let i = 0; i < Math.round(c.bits * e.A); i++) { const a = R() * TAU, r = P * rr(R, .4, 1), y = R() < .5 ? rr(R, 0, .4) : rr(R, 0, lift * 2 + 1);
    e.imp.bits.push({x: Math.sin(a) * r, y, z: Math.cos(a) * r, t0: R() * T * .45 * (1 + e.ch), t1: T * rr(R, .7, 1), s: rr(R, .3, .75) * Math.sqrt(S), k: R() < .35 ? 'rock' : R() < .55 ? 'glow' : 'puff', sp: R() * 6}); }
  if (c.lines) for (let i = 0; i < Math.round(18 * e.A); i++) { const a = R() * TAU, el = rr(R, -.2, .9); e.imp.lines.push({x: Math.sin(a) * Math.cos(el), y: Math.sin(el), z: Math.cos(a) * Math.cos(el), t0: R() * T * .8, l: rr(R, .25, .45)}); }
  for (let i = 0; i < Math.round(c.rocks * e.A); i++) { const a = R() * TAU, sp = rr(R, 7, 18) * Math.sqrt(S);
    rock(e, {x: 0, y: lift, z: 0, vx: Math.sin(a) * sp, vy: rr(R, 2, 9), vz: Math.cos(a) * sp, b: D, life: 2 * e.L * rr(R, .8, 1.3), s: rr(R, .12, .35) * S, col: R() < .5 ? pal.rock : pal.dark, bounce: .3}); }
  skirt(e, Math.round(20 * e.A), Bm * 1.1, Bm * .18, D, 1.6 * e.L, lerpHex(pal.dust, 0xffffff, .3), pal.dust);
  for (let i = 0; i < Math.round(20 * e.A); i++) { const a = R() * TAU, el = rr(R, 0, 1.2), sp = Bm * rr(R, 3, 6);
    e.ps.push({pool: 'glow', x: 0, y: lift, z: 0, vx: Math.sin(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp, vz: Math.cos(a) * Math.cos(el) * sp, k: 4, g: 0, b: D, life: rr(R, .3, .6), s: rr(R, .12, .3) * Math.sqrt(S), col: 0xffffff, col2: glow, fade: 1.2}); }
  e.hooks.push({t: 0, fn: h => h.onShake && h.onShake(.15)});
  e.hooks.push({t: D, fn: h => { if (c.flash) h.onFlash && h.onFlash(.6, 0xffffff); h.onShake && h.onShake(1.2 * Math.min(1.5, S));
    if (c.crater) { h.onCrater && h.onCrater(e.o.x, e.o.y, e.o.z, Bm * .35); h.onScorch && h.onScorch(e.o.x, e.o.y, e.o.z, Bm * .7); } }});
  e.dur = Math.max(e.dur, D + 1.4);
};
DRAW.implosion = (sys, e, age) => { const I = e.imp, o = e.o, col = sys._col, cy = o.y + I.lift;
  if (age < I.D) {   // pull in
    for (const b of I.bits) { const t = (age - b.t0) / (b.t1 - b.t0); if (t < 0 || t > 1) continue; const k = t * t * t;
      const x = lerp(b.x, 0, k), y = lerp(b.y + (sys.gh(o.x + b.x, o.z + b.z) - o.y), I.lift, k), z = lerp(b.z, 0, k), s = b.s * (1 - k * .8) * Math.min(1, t * 6);
      if (b.k === 'glow') col.setHex(I.glow).multiplyScalar(.5 + k); else if (b.k === 'rock') col.setHex(e.pal.rock); else col.setHex(e.pal.dust);
      sys.emitE(b.k, o.x + x, o.y + y, o.z + z, s, s, s, b.sp + age * 6, b.sp, 0, col); }
    const q = sys._q2 || (sys._q2 = new THREE.Quaternion()), dv = sys._d || (sys._d = new THREE.Vector3());
    for (const l of I.lines) { const t = (age - l.t0) / .25; if (t < 0 || t > 1) continue; const r = I.P * (1 - t) * 1.1 + .4, len = I.P * l.l * (1 - t * .6);
      dv.set(l.x, l.y, l.z); sys._q.setFromUnitVectors(UPV, dv); col.setHex(0xffffff).multiplyScalar(1 - t * .5);
      sys.emit('gbar', o.x + l.x * (r + len / 2), cy + l.y * (r + len / 2), o.z + l.z * (r + len / 2), .04, len, .04, sys._q, col); }
    const u = clamp(age / I.T, 0, 1), cs = (.15 + .4 * u * u) * Math.sqrt(e.S) * (1 + .15 * Math.sin(age * 40) * u);
    col.setHex(0xffffff); sys.emitE('core', o.x, cy, o.z, cs, cs, cs, 0, 0, 0, col);
    col.setHex(I.glow).multiplyScalar(.6 + .4 * u); sys.emitE('glow', o.x, cy, o.z, cs * 2.4, cs * 2.4, cs * 2.4, 0, 0, 0, col);
    return; }
  const t = age - I.D;   // detonation
  if (t < .5) { const u = t / .5, r = I.B * easeOut(Math.min(1, u * 1.6));
    col.setHex(I.glow).multiplyScalar(Math.pow(1 - u, 1.5)); sys.emitE('glow', o.x, cy, o.z, r, r * .9, r, 0, 0, 0, col);
    col.setHex(0xffffff).multiplyScalar(Math.pow(1 - u, 2)); sys.emitE('glow', o.x, cy, o.z, r * .55, r * .5, r * .55, 0, 0, 0, col);
    if (t < .12) { const cs = I.B * .35 * (1 - t / .12); col.setHex(0xffffff); sys.emitE('core', o.x, cy, o.z, cs, cs, cs, 0, 0, 0, col); } }
  if (e.c.ring && t < .7) { const u = t / .7, r = I.B * 1.4 * easeOut(u), y = sys.gh(o.x, o.z) + .06;
    col.setHex(0xffffff).multiplyScalar(1 - u); sys.emitE('ring', o.x, y, o.z, r, 1, r, 0, 0, 0, col);
    col.setHex(I.glow); sys.emitE('band', o.x, y - .01, o.z, r * 1.03 * (1 - u * .1), 1, r * 1.03 * (1 - u * .1), 0, 0, 0, col.multiplyScalar(1 - u * .7)); } };

// 8 shrapnel burst
BUILD.shrapnel = (sys, e) => { const c = e.c, R = e.R, S = e.S, pal = e.pal; e.shr = [];
  for (let i = 0; i < Math.round(c.shards * e.A); i++) { const a = sys.fan(e, c.spread_deg), el = (c.up_deg + (R() - .5) * 30 * (.5 + e.ch)) * D2R, sp = c.speed_mps * Math.sqrt(S) * rr(R, .55, 1.15);
    const p = {pool: R() < .7 ? 'shard' : 'rock', x: 0, y: .35 * S, z: 0, vx: Math.sin(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp, vz: Math.cos(a) * Math.cos(el) * sp, k: .5, g: 16,
      b: R() * .04 * (1 + e.ch * 2), life: c.stay_s * e.L * rr(R, .7, 1.2), s: c.shard_m * S * rr(R, .5, 1.3), ax: [rr(R, .35, .6), rr(R, 1, 1.8), rr(R, .35, .6)],
      a: .01, z: .12, land: true, bounce: c.bounce_pct / 100, col: R() < .5 ? pal.rock : lerpHex(pal.rock, 0xffffff, .2), align: true, rot: [0, R() * 6, 0], spin: [0, rr(R, -14, 14), 0]};
    e.ps.push(p); e.shr.push(p); }
  if (c.pop) skirt(e, Math.round(14 * e.A), 2.5 * S, .7 * S, 0, 1.3 * e.L, 0xffffff, pal.dust);
  e.hooks.push({t: 0, fn: h => h.onShake && h.onShake(.5 * Math.min(1.5, S))});
};
DRAW.shrapnel = (sys, e, age) => { const c = e.c, o = e.o, col = sys._col, v = sys._v || (sys._v = new THREE.Vector3());
  if (age < .1) { const s = 1.4 * Math.sqrt(e.S) * (1 - age / .1); col.setHex(0xffffff); sys.emitE('core', o.x, o.y + .4, o.z, s, s, s, 0, 0, 0, col); }
  for (const p of e.shr) { const t = age - p.b; if (t < 0 || t > p.life) continue;
    if (c.trails && (p.restT == null || t < p.restT + .3)) for (let j = 1; j <= 5; j++) { const tj = t - j * .045; if (tj < 0) break; if (p.restT != null && tj > p.restT) continue;
      this_pos(sys, e, p, tj, v); const s = p.s * .5 * (1 - j / 6) * clamp(1 - (t - (p.restT || 1e9)) / .3, 0, 1); mixHex(0xffffff, e.pal.dust, j / 5, col);
      sys.emitE('puff', o.x + v.x, o.y + v.y, o.z + v.z, s, s, s, j, j, 0, col); }
    if (c.sparks && p.lands) for (const lt of p.lands) { const d = t - lt; if (d < 0 || d > .18) continue; this_pos(sys, e, p, lt, v);
      for (let j = 0; j < 4; j++) { const a = j * 1.7 + p.b * 30, r = d * 9; col.setHex(0xffd27a).multiplyScalar(1 - d / .18);
        sys.emitE('glow', o.x + v.x + Math.sin(a) * r, o.y + v.y + d * 4, o.z + v.z + Math.cos(a) * r, .07, .07, .07, 0, 0, 0, col); } } } };
function this_pos(sys, e, p, t, out) { return sys.pos(e, p, t, out); }

// 9 chain blast line
BUILD.chain_blast = (sys, e) => { const c = e.c, R = e.R, S = e.S, pal = e.pal, fire = c.fire === 'fighter' ? e.fcol : GLOW[c.fire] || GLOW.orange;
  const n = Math.max(2, Math.round(c.blasts)), dx = Math.sin(e.base), dz = Math.cos(e.base), L = c.length_m * S; let t = 0; e.cb = [];
  for (let i = 0; i < n; i++) { const f = i / (n - 1), d = 1.2 * S + L * f * rr(R, .92, 1.08), side = (R() - .5) * 2 * c.zigzag_m * S * (i ? 1 : 0);
    const x = dx * d + dz * side, z = dz * d - dx * side, sz = c.size_m * S * lerp(1, c.grow_pct / 100, f) * rr(R, .8, 1.2), y = sys.gh(e.o.x + x, e.o.z + z) - e.o.y;
    e.cb.push({x, y, z, t, sz});
    for (let k = 0; k < Math.round(9 * e.A); k++) { const a = R() * TAU, el = rr(R, .1, 1.4), sp = sz * rr(R, 2, 4.5);
      e.ps.push({pool: 'fpuff', pool2: 'puff', swap: .35, x, y: y + sz * .3, z, vx: Math.sin(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp + sz, vz: Math.cos(a) * Math.cos(el) * sp, k: 3.5, g: -1,
        b: t + R() * .05, life: 1.6 * e.L * rr(R, .6, 1.2), s: sz * rr(R, .35, .6), a: .06, z: .4, grow: .5, col: lerpHex(fire, 0xffffff, .6), col2: fire, col3: pal.dark, c2: .3, wf: .6, minY: .2, rot: [R() * 6, R() * 6, 0], spin: spinOf(R, 1)}); }
    for (let k = 0; k < Math.round(c.rocks * e.A); k++) { const a = R() * TAU, sp = rr(R, 2, 7) * Math.sqrt(sz);
      rock(e, {x, y: y + .2, z, vx: Math.sin(a) * sp + dx * 2, vy: rr(R, 4, 10) * Math.sqrt(sz / 1.8), vz: Math.cos(a) * sp + dz * 2, b: t, life: 1.8 * e.L * rr(R, .8, 1.3), s: rr(R, .1, .28) * sz, col: R() < .5 ? pal.rock : pal.dark, bounce: .25}); }
    skirt(e, Math.round(6 * e.A), sz * 1.4, sz * .3, t, 1.1 * e.L, lerpHex(pal.dust, 0xffffff, .2), pal.dust, x, z);
    const tt = t, xx = x, zz = z, ss = sz;
    e.hooks.push({t: tt, fn: h => { h.onShake && h.onShake(.3 + .2 * Math.min(2, ss / 2)); if (c.craters && h.onCrater) h.onCrater(e.o.x + xx, e.o.y + y, e.o.z + zz, ss * .45); }});
    t += c.step_ms / 1000 * (1 + (R() - .5) * 2 * c.jitter_pct / 100); }
  e.cbFire = fire;
};
DRAW.chain_blast = (sys, e, age) => { const o = e.o, col = sys._col;
  for (const b of e.cb) { const t = age - b.t; if (t < 0 || t > .14) continue; const u = t / .14, s = b.sz * .8 * Math.sin(u * Math.PI);
    col.setHex(0xffffff); sys.emitE('core', o.x + b.x, o.y + b.y + b.sz * .3, o.z + b.z, s, s, s, 0, 0, 0, col);
    col.setHex(e.cbFire).multiplyScalar(1 - u); sys.emitE('glow', o.x + b.x, o.y + b.y + b.sz * .3, o.z + b.z, s * 1.8, s * 1.8, s * 1.8, 0, 0, 0, col); } };

// 10 energy dome
BUILD.energy_dome = (sys, e) => { const c = e.c, R = e.R, S = e.S, pal = e.pal, glow = c.glow === 'fighter' ? e.fcol : GLOW[c.glow] || GLOW.cyan;
  const G = c.grow_ms / 1000, H = c.hold_ms / 1000, rad = c.radius_m * S; e.dm = {G, H, rad, glow, bands: c.bands, pillar: c.pillar};
  for (let i = 0; i < Math.round(c.debris * e.A); i++) { const a = R() * TAU, sp = rr(R, 4, 10) * Math.sqrt(S);
    rock(e, {x: Math.sin(a) * rad * .95, y: .2, z: Math.cos(a) * rad * .95, vx: Math.sin(a) * sp, vy: rr(R, 4, 10) * Math.sqrt(S), vz: Math.cos(a) * sp, b: G * rr(R, .7, 1.05), life: 2 * e.L * rr(R, .8, 1.3), s: rr(R, .12, .35) * S, col: R() < .5 ? pal.rock : pal.dark, bounce: .3}); }
  for (let i = 0; i < Math.round(c.sparkles * e.A); i++) { const a = R() * TAU, r = rad * Math.sqrt(R());
    e.ps.push({pool: 'glow', x: Math.sin(a) * r, y: rr(R, .1, rad * .6), z: Math.cos(a) * r, vx: rr(R, -.5, .5), vy: rr(R, .8, 2.5), vz: rr(R, -.5, .5), k: .5, g: -.2, b: G * .5 + R() * (G + H), life: rr(R, .8, 2) * e.L, s: rr(R, .05, .12) * Math.sqrt(S),
      col: 0xffffff, col2: glow, fade: .8, tw: 14}); }
  skirt(e, Math.round(18 * e.A), rad * .6, rad * .14, G * .8, 1.4 * e.L, lerpHex(pal.dust, 0xffffff, .3), pal.dust, 0, 0);
  if (c.flash) e.hooks.push({t: 0, fn: h => { h.onFlash && h.onFlash(.5, 0xffffff); h.onShake && h.onShake(.9 * Math.min(1.5, S)); }});
  if (c.scorch) e.hooks.push({t: G, fn: h => h.onScorch && h.onScorch(e.o.x, e.o.y, e.o.z, rad * .8)});
  e.dur = Math.max(e.dur, G + H + 1);
};
DRAW.energy_dome = (sys, e, age) => { const D = e.dm, o = e.o, col = sys._col, y = sys.gh(o.x, o.z) + .02; const end = D.G + D.H + .6; if (age > end) return;
  const gu = easeOut(clamp(age / D.G, 0, 1)), out = clamp((age - D.G - D.H) / .6, 0, 1), r = D.rad * gu * (1 + out * .15);
  for (let i = 0; i < D.bands; i++) { const k = 1 - i / (D.bands + .5), rb = r * k, br = (i === D.bands - 1 ? 1 : .35 + .4 * i / D.bands) * (1 - out);
    col.setHex(i === D.bands - 1 ? lerpHex(D.glow, 0xffffff, .6) : D.glow).multiplyScalar(br * (.8 + .2 * Math.sin(age * 30 + i)));
    sys.emitE('dome', o.x, y, o.z, rb, rb * .9, rb, 0, age * .5 * (i % 2 ? 1 : -1), 0, col); }
  if (age < .14) { const s = D.rad * .4 * (1 - age / .14); col.setHex(0xffffff); sys.emitE('core', o.x, y + s * .3, o.z, s, s, s, 0, 0, 0, col); }
  const rr2 = r * (1 + out * .6); col.setHex(0xffffff).multiplyScalar(1 - out); sys.emitE('ring', o.x, y + .04, o.z, rr2 * 1.02, 1, rr2 * 1.02, 0, 0, 0, col);
  col.setHex(D.glow).multiplyScalar(1 - out * .6); sys.emitE('band', o.x, y + .02, o.z, rr2 * 1.07, 1, rr2 * 1.07, 0, 0, 0, col);
  if (D.pillar && age < D.G + D.H + .3) { const pu = clamp(age / .12, 0, 1), po = clamp((age - D.G - D.H) / .3, 0, 1), w = D.rad * .12 * (1 - po) * pu, h = D.rad * 3.2 * easeOut(pu);
    col.setHex(D.glow).multiplyScalar(1 - po); sys.emitE('glow', o.x, y + h * .5, o.z, w * 1.8, h * .5, w * 1.8, 0, 0, 0, col);
    col.setHex(0xffffff).multiplyScalar(1 - po); sys.emitE('glow', o.x, y + h * .5, o.z, w * .7, h * .5, w * .7, 0, 0, 0, col); } };

return {KINDS, KIND, SECTIONS, EVENTS, TINTS, GLOWS, DIRS, ATS, defaults, cfg, entry, actList, System, rngOf};
})();
if (typeof window !== 'undefined') window.Impact3D = Impact3D;
// World Studio 3D sections: the master "Impact FX" + one per FX, appended to the world's schema (world3d.js loads first)
if (typeof World3D !== 'undefined' && !World3D.SECTIONS.some(s => s.id === 'impactfx')) World3D.SECTIONS.push(...Impact3D.SECTIONS);

'use strict';
/* FX 3D runtime (Daniel 2026-11-24): FX Studio's 2D FX laid in the 3D world, shared by the V3 game (fxlive.js) and
   FX Studio 3D (tools/fxstudio3d.html). The FX keep their 2D anime look: FX Studio's own runtime (fxkit.js + style
   files, unchanged) plays and draws them, and each effect is painted onto a flat card PLACED in 3D (2.5D):
     - Every action gets its own "lane": an FXK.Player in a 2D frame locked when the action starts: origin = the
       fighter's body centre, 2D x = level toward the target (else the facing), 2D y = straight down. So shots fly at
       the target in a real vertical plane and keep flying where they were fired when the fighter moves on.
     - Anchors (haR, wtip, head ...) come from the 3D body's bones (RIG_SPEC section 3 map, Rig Forge 3D's pb_rig3d
       anchors, or any bone "bone:<Name>"), so FX start where the 3D hand / blade really is.
     - Each effect's `fx3d` block (fxkit.json, beside the 2D data) says how it lies: side (the vertical plane through
       the aim line), flat (horizontal at its height), ground (flat on the floor), billboard (faces the camera); plus
       tilt / yaw / pitch, pivot, a 3D offset, size, an ink edge and the hit depth.
     - Hits: every enemy whose body is within depth_m of the effect's plane is tested in that plane with FX Studio's
       own hit rules (FXK.resolveHits), one hit count per enemy (Daniel: "every enemy it touches").
   Per-action body movement in 3D (`action_settings[a].move3d`): start spot (stay / blink / dash to a spot round the
   target), then a path (line / leap / arc / zigzag / flank / hit & retreat) to an end spot round the target.
   3D cel-shaded FX (Daniel 2026-11-24, "3D in shape, 2D in cell shading"): the foundational kinds are real 3D meshes
   instead of a drawing on a card, per effect `fx3d.render` (auto / 3d = 3D toon, card = the 2D drawing as before;
   auto = 3D for the kinds below, a card for the rest):
     - ribbon (laser trail): a tube along its trail, tapering to its tail; sprite orb / bolt: a sphere / capsule head
       with a laser streak, a tapered tube stretched away opposite the way it flies (longer the faster it goes)
     - beam: a tube (base -> head widths, wobble, side count) with a bulb at the head and a flare at the base
     - particles: 3D chunks (shards / balls) that spin and also spread out of the plane
     - glow (orb): a sphere; pulse (impact): an expanding shell + a flat shock ring + radial spikes
   Look = flat colour bands by how much the surface faces the camera (no gradients), a white-hot flat core where it faces
   the camera, a dark ink outline (inverted hull); every part tunable (fx3d toon_* / laser_* / beam_* / impact_* /
   chunk_*). Hits of a 3D effect use its 3D shape: an enemy's distance off the effect's plane is folded into the 2D
   hit test, so a sphere / tube hits whatever it touches in 3D (FX Studio's damage / re-hit / pierce rules kept).
   Units here: metres, y up. */
(function (G) {
const THREE = G.THREE, FXK = G.FXK;
const D = Math.PI / 180;
const U = 1.8 / 28;                 // metres per 2D px (a 2D fighter stands 28 px = a 1.8 m body)
const HURT = 16;                    // 2D hurt radius in px (PROJ_HIT_RADIUS)
const MAX_TEX = 2048;
// FX Studio / Rig Forge anchor ids -> [bone, where on it, fallback bone] (v3/rig_spec.json "anchors")
const ANCHORS = {root: ['Hips', 'ground'], hip: ['Hips', 'head'], chest: ['Spine2', 'mid'], neck: ['Neck', 'head'], head: ['Head', 'mid'],
  shL: ['LeftArm', 'head'], shR: ['RightArm', 'head'], shB: ['Spine2', 'tail'], elL: ['LeftForeArm', 'head'], elR: ['RightForeArm', 'head'],
  haL: ['LeftHand', 'head'], haR: ['RightHand', 'head'], hpL: ['LeftUpLeg', 'head'], hpR: ['RightUpLeg', 'head'], knL: ['LeftLeg', 'head'],
  knR: ['RightLeg', 'head'], ftL: ['LeftFoot', 'head'], ftR: ['RightFoot', 'head'],
  wtip: ['WeaponTip_R', 'head', 'RightHandMiddle4'], wtip2: ['WeaponTip_L', 'head', 'LeftHandMiddle4']};
const LAYS = ['auto', 'side', 'flat', 'ground', 'billboard'];
/* Spin & turn on the effect's own centre (Daniel 2026-12-02, "rotate on their center axis"): per effect fx3d.rot_axis
   facing (in its own plane, a saw blade) / up (a spinning top) / aim (the aim line, a drill) / tumble (a seeded tilted
   axis per copy), about rot_centre middle (the effect's own point; two-ended effects the middle of the two) / spawn (its
   start point) / figure (the body centre), + rot_off [fwd, up, side] m. Spin = spin_deg_s (spin_dir cw / ccw / random
   per copy, seeded +- spin_jit_pct speed per copy, spin_wobble_pct = seeded uneven surges, spin_ramp_ms spin-up,
   spin_stop_ms slows to a stop at the end of its life); Turn = turn_from_deg -> turn_to_deg over turn_ms (0 = its life),
   turn_ease. Applied in Runner.xform, so the card, the 3D shapes AND the hits all turn together. */
const ROT_AXES = ['facing', 'up', 'aim', 'tumble'], ROT_CENTRES = ['middle', 'spawn', 'figure'], SPIN_DIRS = ['cw', 'ccw', 'random'];
const ROT_NUMS = ['spin_deg_s', 'spin_jit_pct', 'spin_wobble_pct', 'spin_ramp_ms', 'spin_stop_ms', 'turn_from_deg', 'turn_to_deg', 'turn_ms'];
const PIVOTS = ['spawn', 'figure'];
const DEF3D = {lay: 'auto', tilt_deg: 0, yaw_deg: 0, pitch_deg: 0, pivot: 'spawn', anchor: '', offset: [0, 0, 0], size_pct: 100, ink_px: 0, depth_m: 0.8,
  render: 'auto', toon_bands: 3, toon_core_pct: 30, toon_shade_pct: 55, toon_core: '#ffffff', toon_ink_m: 0.02, toon_alpha_pct: 100, toon_sides: 12,
  laser_streak: 5, laser_max_m: 6, laser_width_pct: 85, beam_bulb_pct: 130, beam_flare_pct: 150, beam_wobble_pct: 8, beam_width_pct: 100,
  impact_shell: true, impact_shell_pct: 35, impact_ring: true, impact_spikes: 8, impact_spike_pct: 90, chunk_shape: 'shard', chunk_spread_pct: 60, chunk_size_pct: 120,
  strike_limb: 'auto', strike_glow_pct: 50, strike_spin_deg: 90, strike_ground: true, blade_thick_pct: 35,
  kb_dir: 'auto', kb_angle_deg: 0, kb_elev_deg: 0, kb_spread_deg: 0,
  card_fit: 'fx', card_size: 'exact', card_res_pct: 100,
  path: null,   // a hand-drawn path the effect travels (drawpath.js; FX Studio 3D "Drawn path", Mr D 2026-12-31)
  rot_axis: 'facing', rot_centre: 'middle', rot_off: [0, 0, 0], spin_deg_s: 0, spin_dir: 'cw', spin_jit_pct: 0, spin_wobble_pct: 0,
  spin_ramp_ms: 0, spin_stop_ms: 0, turn_from_deg: 0, turn_to_deg: 0, turn_ms: 0, turn_ease: 'inout',
  bs_shape: 'lance', bs_bow_m: 1.2, bs_slash: true, bs_trail: 0, bs_w_min_m: 0.06, bs_w_max_m: 0.9, bs_spd_min: 10, bs_spd_max: 100,
  bs_side_m: 0, bs_gap_m: 0, bs_along_pct: 70, bs_sheet_deg: 0, bs_sheet_jit_deg: 25, bs_alpha_pct: 85, bs_core_pct: 35, bs_glow: false,
  bs_mesh_tint_pct: 0, bs_mesh_spin: 0, bs_mesh_roll_deg: 0};
/* 3D card blades (Daniel 2026-11-29, "the blade laser on a 3D plane" + speed slashes; eblade3d.js CardBlade): an FX Studio
   blade sprite (not a 3D swarm) with a Laser trail (params.laser_trail > 0) or Render 3d is a real 3D blade instead of
   a card. bs_shape = its 3D blade; bs_bow_m = how far its flight bows out of the aim plane (seeded side and 35-100 % of
   it per blade, none at launch and at the target, most halfway; 0 = stays in the plane); the slash ribbon: bs_slash on,
   bs_trail samples (0 = the Laser trail's count, else 14), width bs_w_min_m .. bs_w_max_m by the speed bs_spd_min ..
   bs_spd_max (m/s), bs_side_m out sideways, bs_gap_m behind the blade, from bs_along_pct of the blade (0 hilt .. 100
   tip), sheet turned bs_sheet_deg (+ seeded +- bs_sheet_jit_deg) about the flight, bs_alpha_pct, bs_core_pct, bs_glow. */
const BS_NUMS = ['bs_bow_m', 'bs_trail', 'bs_w_min_m', 'bs_w_max_m', 'bs_spd_min', 'bs_spd_max', 'bs_side_m', 'bs_gap_m', 'bs_along_pct', 'bs_sheet_deg',
  'bs_sheet_jit_deg', 'bs_alpha_pct', 'bs_core_pct'];
const BS_SHAPES = ['lance', 'katana', 'great', 'feather', 'star'];
/* Modelled weapon as the 3D blade (Daniel 2026-12-13, eblade3d.js CardBlade): bs_shape 'mesh:<id>' = characters/weapons3d/<id>.glb
   (weapons3d.js PBW_MODELS lists the basic set), bs_mesh_tint_pct (0..100, toward the effect colour), bs_mesh_spin (turns / s
   end over end, signed), bs_mesh_roll_deg (about its length). */
const BS_MESH = /^mesh:[A-Za-z0-9_\-]+$/;
const BS_MESH_NUMS = ['bs_mesh_tint_pct', 'bs_mesh_spin', 'bs_mesh_roll_deg'];
/* Card performance (Daniel 2026-11-29, new_fighter's ultimate: two homing Ethereal blades each repainted + re-uploaded a
   2048 x 2048 card every frame). Per effect, card effects only: card_fit = what the card's canvas covers: fx = only the
   effect's own drawings (+ margin), centre = also the fighter's body centre (the old box: a shot far from the body
   stretched its card back to the body). card_size = the canvas: exact = the size needed (64 px steps), re-made smaller
   once it is 1.5 x too big; pow2 = the next power of two, only re-made smaller at 4 x (old). card_res_pct = the card's
   max resolution, 100 = 3 canvas px per screen px (old fixed cap), lower = softer up close, cheaper. */
const CARD_FITS = ['fx', 'centre'], CARD_SIZES = ['exact', 'pow2'];
/* Knockback angle (Daniel 2026-11-28): which way a hit of this effect throws its target. kb_dir = what the angle is measured
   from: auto = off (away from the attacker, heavy hits may launch / spike as before), line = attacker -> target, facing =
   the attacker's facing, travel = the effect's own travel / swing at the hit. kb_angle_deg turns it (0 = along it, 90 = to
   its right, -90 = left, 180 = back), kb_elev_deg tips it up (+, launch) / down (-, spike), kb_spread_deg = random +- on
   both. Strength stays battle.knockback + the hit weight (combat.js damage). */
// Ethereal blade swarm keys (eblade3d.js, Daniel 2026-11-29): eb_* on the same fx3d block, merged into the defaults
if (G.EBLADE3D) Object.assign(DEF3D, G.EBLADE3D.DEF);
// Ground cleave keys (cleave3d.js, Daniel 2026-12-06): cv_* on the same fx3d block
if (G.CLEAVE3D) Object.assign(DEF3D, G.CLEAVE3D.DEF);
// Black flame keys (flame3d.js Amaterasu, Mr D 2026-12-29): am_* on the same fx3d block
if (G.FLAME3D) Object.assign(DEF3D, G.FLAME3D.DEF);
if (G.SLASHPROP3D) Object.assign(DEF3D, G.SLASHPROP3D.DEF);   // library slashes (sl_*)
const KB_DIRS = ['auto', 'line', 'facing', 'travel'];
const RENDERS = ['auto', '3d', 'card'];
const CHUNKS = ['shard', 'ball', 'cube'];
const TOON_PRIMS = ['ribbon', 'beam', 'particles', 'glow', 'pulse'];
// 3D strikes (Daniel 2026-11-25): the punch, the kicks and the serious punch. Energy-look parts are 3D shapes, ink / gritty
// parts stay on the card. strike_limb = the 3D fist / foot the strike drives out from (auto = picked from the body).
const STRIKE_KICKS = ['roundhouse_kick', 'thrust_kick', 'axe_kick', 'spinning_kick', 'rising_kick'];
const STRIKE_LIMBS = ['auto', 'haR', 'haL', 'ftR', 'ftL', 'none'];
const LIMB_ROOT = {haR: 'elR', haL: 'elL', ftR: 'knR', ftL: 'knL'};
function strikeKind(fx) {
  if (!fx || fx.prim !== 'technique') return '';
  const s = fx.params && fx.params.style;
  return s === 'impact_punch' ? 'punch' : STRIKE_KICKS.indexOf(s) >= 0 ? 'kick' : s === 'serious_punch' ? 'serious' : '';
}
// Hyper FX (Daniel 2026-11-26, tools/fx/studio/hyperfx.js): punching FX riding the 3D fist + standalone impact FX
function hyperKind(fx) {
  if (!fx || fx.prim !== 'technique' || !G.HYPERFX) return '';
  return G.HYPERFX.isHyper(fx.params && fx.params.style) ? 'hyper' : '';
}
const TOON_NUMS = ['toon_bands', 'toon_core_pct', 'toon_shade_pct', 'toon_ink_m', 'toon_alpha_pct', 'toon_sides', 'laser_streak', 'laser_max_m',
  'laser_width_pct', 'beam_bulb_pct', 'beam_flare_pct', 'beam_wobble_pct', 'beam_width_pct', 'impact_shell_pct', 'impact_spikes', 'impact_spike_pct',
  'chunk_spread_pct', 'chunk_size_pct', 'strike_glow_pct', 'strike_spin_deg', 'blade_thick_pct'];
const MOVE_PATHS = ['none', 'line', 'leap', 'arc', 'zigzag', 'flank', 'hit_retreat', 'drawn'];   // drawn = move3d.draw (drawpath.js)
// Free movement (Daniel 2026-12-01): `frame` 'self' = no homing. Spots are measured from the fighter itself along a
// forward locked at the action's start (toward the target then, else its facing) and the move is a list of `steps`.
const MOVE_FRAMES = ['target', 'self'];
const STEP_KINDS = ['dash', 'jump', 'fall', 'orbit', 'blink', 'wait', 'rotate', 'strike'];   // strike = dashes onto the target and follows it live (2026-12-11)
const STEP_DEFAULTS = {kind: 'dash', fwd: 2, side: 0, up: 0, ms: 200, start_ms: -1, delay_ms: 0, repeat: 1, alt_side: false, ease: 'inout',
  arc_m: 0, deg: 360, yaw_deg: 0, pitch_deg: 0, roll_deg: 0, alongside: false, rot_pivot: 'centre', rot_fwd: 0, rot_side: 0, rot_up: 0, pivot_from: 'self', pivot_fwd: 1.5, pivot_side: 0, pivot_up: 0, turn: 0, jitter_deg: 0, jitter_m: 0, dir_from: 'forward'};
const STEP_PIVOTS = ['self', 'start', 'target'];   // orbit centre: the fighter's spot when the step begins / the action's start spot / the target
const STEP_DIRS = ['forward', 'last'];
const ROT_PIVOTS = ['centre', 'feet'];   // rotate pivot: a point of the body itself (turns on its own axis, never moves it; old 'step' / 'start' = centre)
const ROT_C = 0.9;   // body centre height (m)             // offsets along the locked forward / along the way the last step went
function stepCfg(s) { const c = {}; s = s || {}; for (const k in STEP_DEFAULTS) c[k] = s[k] === undefined ? STEP_DEFAULTS[k] : s[k]; return c; }
const START_MODES = ['stay', 'blink', 'dash', 'blade'];   // blade = blinks onto one of its own hop blades (bladehop3d.js)
const MOVE_EASES = ['inout', 'linear', 'in', 'out'];
const MOVE_DEFAULTS = {enabled: false, start_mode: 'stay', start_dist_m: 2.5, start_angle_deg: 0, start_height_m: 0, start_ms: 120,
  path: 'line', from_frame: 0, to_frame: -1, end_dist_m: 0.9, end_angle_deg: 0, end_height_m: 0, arc_m: 1.5, side: 'left', zigs: 3,
  ease: 'inout', face: 'target', blade_pick: 'newest', draw: null,
  // track_pct (2026-12-11, Blademaster air attacks "won't home onto the target"): measured from the target, the move
  // used to aim at where the target stood when the action STARTED, so a target that moved (or was knocked back by the
  // first hit) was missed. Now the spots follow the target live: track_pct % of the target's move since the start is
  // added, blended in along the path (0 at a 'stay' start spot, all of it at the end spot), so the start never jumps
  // and the end lands on the target. 0 = the old locked spots
  track_pct: 100,
  frame: 'target', self_fwd_m: 0, self_side_m: 0, self_up_m: 0, steps: [], steps_fit: false, seed_mode: 'random',
  // Boundary (Daniel 2026-12-05): where the body may not be while the action plays, measured from the target's feet as
  // it stands each tick (game: live; studio: the dummy). bound_min_m / bound_max_m = straight-line 3D distance (0 = no
  // limit); bound_x / y / z = signed ranges in the target's frame (locked at the start): Z + = toward where the fighter
  // stood (in front), - = behind it; X + = toward Side (mirrors with the move); Y + = above the target's feet.
  // Outside = snapped to the closest allowed spot.
  // bound_start (Daniel 2026-12-05): Only at start = the limits hold for the first ms only (the start spot is snapped
  // into them, e.g. never inside the target), then the boundary is removed; the whole move shifts with that snap (no jump)
  bound: false, bound_start: false, bound_min_m: 0, bound_max_m: 0,
  bound_x: false, bound_x_min: -3, bound_x_max: 3, bound_y: false, bound_y_min: 0, bound_y_max: 4, bound_z: false, bound_z_min: 0.5, bound_z_max: 6};
// face: 'target' / 'travel' / 'forward' (the forward locked at the start; free movement)   // blade_pick: start_mode blade (newest / behind / nearest)

function num(v, d) { v = +v; return isFinite(v) ? v : d; }
// An effect's 3D block with every field filled (the file keeps only what was set).
function cfg3d(fx) {
  const s = (fx && fx.fx3d) || {}, c = {};
  for (const k in DEF3D) c[k] = s[k] === undefined ? (Array.isArray(DEF3D[k]) ? DEF3D[k].slice() : DEF3D[k]) : s[k];
  if (LAYS.indexOf(c.lay) < 0) c.lay = 'auto';
  if (PIVOTS.indexOf(c.pivot) < 0) c.pivot = 'spawn';
  c.offset = [0, 1, 2].map(i => num((c.offset || [])[i], 0));
  ['tilt_deg', 'yaw_deg', 'pitch_deg', 'ink_px', 'depth_m'].forEach(k => { c[k] = num(c[k], DEF3D[k]); });
  c.size_pct = Math.max(1, num(c.size_pct, 100));
  c.anchor = typeof c.anchor === 'string' ? c.anchor : '';
  if (RENDERS.indexOf(c.render) < 0) c.render = 'auto';
  if (CHUNKS.indexOf(c.chunk_shape) < 0) c.chunk_shape = 'shard';
  if (STRIKE_LIMBS.indexOf(c.strike_limb) < 0) c.strike_limb = 'auto';
  c.strike_ground = c.strike_ground !== false;
  if (KB_DIRS.indexOf(c.kb_dir) < 0) c.kb_dir = 'auto';
  if (CARD_FITS.indexOf(c.card_fit) < 0) c.card_fit = 'fx';
  if (CARD_SIZES.indexOf(c.card_size) < 0) c.card_size = 'exact';
  c.card_res_pct = Math.max(10, Math.min(100, num(c.card_res_pct, 100)));
  ['kb_angle_deg', 'kb_elev_deg', 'kb_spread_deg'].forEach(k => { c[k] = num(c[k], 0); });
  c.kb_elev_deg = Math.max(-90, Math.min(90, c.kb_elev_deg)); c.kb_spread_deg = Math.max(0, c.kb_spread_deg);
  TOON_NUMS.forEach(k => { c[k] = num(c[k], DEF3D[k]); });
  c.toon_bands = Math.max(1, Math.min(6, Math.round(c.toon_bands))); c.toon_sides = Math.max(3, Math.min(48, Math.round(c.toon_sides)));
  c.impact_spikes = Math.max(0, Math.min(48, Math.round(c.impact_spikes)));
  c.impact_shell = c.impact_shell !== false; c.impact_ring = c.impact_ring !== false;
  if (typeof c.toon_core !== 'string' || !/^#[0-9a-f]{6}$/i.test(c.toon_core)) c.toon_core = DEF3D.toon_core;
  BS_NUMS.forEach(k => { c[k] = num(c[k], DEF3D[k]); }); c.bs_trail = Math.max(0, Math.min(60, Math.round(c.bs_trail)));
  if (BS_SHAPES.indexOf(c.bs_shape) < 0 && !BS_MESH.test(String(c.bs_shape || ''))) c.bs_shape = 'lance';
  BS_MESH_NUMS.forEach(k => { c[k] = num(c[k], DEF3D[k]); }); c.bs_mesh_tint_pct = Math.max(0, Math.min(100, c.bs_mesh_tint_pct)); c.bs_slash = c.bs_slash !== false; c.bs_glow = c.bs_glow === true;
  if (ROT_AXES.indexOf(c.rot_axis) < 0) c.rot_axis = 'facing';
  if (ROT_CENTRES.indexOf(c.rot_centre) < 0) c.rot_centre = 'middle';
  if (SPIN_DIRS.indexOf(c.spin_dir) < 0) c.spin_dir = 'cw';
  if (MOVE_EASES.indexOf(c.turn_ease) < 0) c.turn_ease = 'inout';
  c.rot_off = [0, 1, 2].map(i => num((c.rot_off || [])[i], 0));
  ROT_NUMS.forEach(k => { c[k] = num(c[k], 0); });
  c.spin_jit_pct = Math.max(0, Math.min(100, c.spin_jit_pct)); c.spin_wobble_pct = Math.max(0, c.spin_wobble_pct);
  c.spin_ramp_ms = Math.max(0, c.spin_ramp_ms); c.spin_stop_ms = Math.max(0, c.spin_stop_ms); c.turn_ms = Math.max(0, c.turn_ms);
  c._rot = c.spin_deg_s !== 0 || c.turn_from_deg !== 0 || c.turn_to_deg !== 0;
  c.parts = s.parts && typeof s.parts === 'object' ? s.parts : {};   // per-part settings (partCfg)
  c.extra = s.extra && typeof s.extra === 'object' ? s.extra : {};   // style extras (Runner.xn)
  return c;
}
// A blade sprite drawn as a real 3D blade + slash ribbon (not a swarm): it has a Laser trail, or Render 3d.
function blade3(fx, c) {
  if (!fx || fx.prim !== 'sprite' || !fx.params || fx.params.shape !== 'blade') return false;
  c = c || cfg3d(fx); if (c.render === 'card' || (G.EBLADE3D && G.EBLADE3D.isSwarm(fx, c))) return false;
  return c.render === '3d' || num(fx.params.laser_trail, 0) > 0;
}
// Does this effect draw as a 3D cel-shaded shape? (render 3d / auto for the foundational kinds; a blade: a 3D swarm, or a
// 3D blade with a slash when it has a Laser trail / Render 3d, else a card)
function is3d(fx, c) {
  c = c || cfg3d(fx); if (!fx || c.render === 'card') return false;
  if (G.CLEAVE3D && G.CLEAVE3D.isCleave(fx, c)) return true;   // a ground cleave (cleave3d.js)
  if (G.FLAME3D && G.FLAME3D.isFlame(fx, c)) return true;   // a black flame (flame3d.js)
  if (G.SLASHPROP3D && G.SLASHPROP3D.isSlash(fx, c)) return true;   // a library slash (slashprop3d.js)
  if (fx.prim === 'sprite') return !(fx.params && fx.params.shape === 'blade') || !!(G.EBLADE3D && G.EBLADE3D.isSwarm(fx, c)) || blade3(fx, c);
  if (strikeKind(fx) || bladeKind(fx) || gunKind(fx) || hyperKind(fx)) return true;
  return TOON_PRIMS.indexOf(fx.prim) >= 0;
}
// auto: soft / round FX (glows, particles, rings, afterimages) face the camera, everything else lies in the aim plane
function autoLay(fx) { return ['glow', 'particles', 'pulse', 'ghost'].indexOf(fx.prim) >= 0 ? 'billboard' : 'side'; }
function layOf(fx, c) { c = c || cfg3d(fx); const l = c.lay === 'auto' ? autoLay(fx) : c.lay; return l === 'billboard' && is3d(fx, c) ? 'side' : l; }
function moveCfg(m) { const c = {}; m = m || {}; for (const k in MOVE_DEFAULTS) c[k] = m[k] === undefined ? (Array.isArray(MOVE_DEFAULTS[k]) ? [] : MOVE_DEFAULTS[k]) : m[k]; return c; }
// effects of a fxkit file, per action, normalised (runtime copies; the 3D anchor rides as "3d:<id>")
function byAction(F) {
  const by = {};
  for (const raw of (F && F.effects) || []) {
    if (raw.enabled === false || !raw.action) continue;
    let e; try { e = FXK.normalize(JSON.parse(JSON.stringify(raw))); } catch (err) { continue; }
    e._c3 = cfg3d(raw); if (e._c3.anchor) e.anchor = '3d:' + e._c3.anchor;
    (by[e.action] || (by[e.action] = [])).push(e);
  }
  return by;
}

// Effects a path checkpoint starts (drawpath.js cks[].fx) leave their action's own schedule: {action: {id: effect}}.
function takeHeld(F, by) {
  const P = G.PATH3D, held = {}; if (!P) return held;
  // a swarm / cleave / flame places itself: its path never runs, so it holds nothing
  const runs = e => { const c = e._c3; return !((G.EBLADE3D && G.EBLADE3D.isSwarm(e, c)) || (G.CLEAVE3D && G.CLEAVE3D.isCleave(e, c)) || (G.FLAME3D && G.FLAME3D.isFlame(e, c)) || (G.SLASHPROP3D && G.SLASHPROP3D.isSlash(e, c) && !P.active(c && c.path))); };   // a painted slash does run its line
  const refs = path => path && P.active(path) ? (path.cks || []).map(k => k && k.fx).filter(Boolean) : [];
  const AS = (F && F.action_settings) || {}, T = (F && F.timing) || {};
  Object.keys(by).forEach(a => {
    const byId = {}; by[a].forEach(e => { byId[fxId(e)] = e; });
    const out = e => runs(e) ? refs(e._c3.path).filter(id => id !== fxId(e) && byId[id]) : [];
    // the body's line only fires while the action plays
    const m = AS[a] && AS[a].move3d, body = [];
    if (m && m.enabled && m.path === 'drawn' && m.frame !== 'self' && P.active(m.draw)) {
      const c = P.cfg(m.draw), t = T[a] || {}, fms = +t.frame_ms || FXK.TICK_MS, end = Math.max(1, +t.frames || 1) * fms, t0 = Math.max(0, num(m.from_frame, 0)) * fms + c.delay_ms;
      const dot = P.build(c, P.frame({x: 0, y: 0, z: 0}, null, null)).dotFrac;
      c.cks.forEach(k => { if (k.fx && byId[k.fx] && t0 + P.toReal(c, k.t, dot) < end) body.push(k.fx); });
    }
    const named = new Set(body); by[a].forEach(e => out(e).forEach(id => named.add(id)));
    if (!named.size) return;
    // held = named by a checkpoint AND reachable from something that does start (so a loop A -> B -> A keeps playing)
    const got = new Set(), todo = by[a].filter(e => !named.has(fxId(e))).reduce((l, e) => l.concat(out(e)), body.slice());
    while (todo.length) { const id = todo.pop(); if (got.has(id)) continue; got.add(id); todo.push(...out(byId[id])); }
    by[a] = by[a].filter(e => { const id = fxId(e); if (!got.has(id)) return true; (held[a] || (held[a] = {}))[id] = e; return false; });
  });
  return held;
}
function fxId(e) { return String(e.id || e.name || ''); }

/* ---------------------------------------------------------------- ink-edged card material */
const INK_FRAG = [
  '#ifdef USE_MAP',
  'vec4 texelColor = texture2D( map, vUv );',
  'if ( uInk > 0.0 ) {',
  '  float m = 0.0;',
  '  for ( int i = 0; i < 8; i ++ ) { float an = float( i ) * 0.7853982; m = max( m, texture2D( map, vUv + vec2( cos( an ), sin( an ) ) * uTexel * uInk ).a ); }',
  '  float e = clamp( ( m - texelColor.a ) * 1.6, 0.0, 1.0 ) * step( 0.2, m );',
  '  texelColor += vec4( 0.02, 0.027, 0.05, 1.0 ) * e * ( 1.0 - texelColor.a );',
  '}',
  'texelColor = mapTexelToLinear( texelColor );',
  'diffuseColor *= texelColor;',
  '#endif'].join('\n');
function makeCard(scene) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const tex = new THREE.CanvasTexture(cv); tex.premultiplyAlpha = true; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const u = {uInk: {value: 0}, uTexel: {value: new THREE.Vector2(1 / 256, 1 / 256)}};
  const mat = new THREE.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide});
  mat.onBeforeCompile = sh => { sh.uniforms.uInk = u.uInk; sh.uniforms.uTexel = u.uTexel;
    sh.fragmentShader = 'uniform float uInk;\nuniform vec2 uTexel;\n' + sh.fragmentShader.replace('#include <map_fragment>', INK_FRAG); };
  // (cards bend through three.js's patched project_vertex, world3d.js installBend: the segments let a long card curve)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, CARD_SEGS, CARD_SEGS), mat); mesh.renderOrder = 3; mesh.frustumCulled = false; scene.add(mesh);
  return {cv, ctx: cv.getContext('2d'), tex, mat, mesh, u, used: false};
}
// exact (card_size): the needed size in 64 px steps, re-made once 1.5 x too big; else the next power of two, re-made at 4 x
function sizeCard(c, w, h, exact) {
  const p2 = exact ? v => Math.min(MAX_TEX, Math.max(64, Math.ceil(Math.max(1, v) / 64) * 64))
    : v => Math.min(MAX_TEX, Math.max(256, 1 << Math.ceil(Math.log2(Math.max(1, v)))));
  const W2 = p2(w), H2 = p2(h), k = exact ? 1.5 : 4;
  if (c.cv.width < W2 || c.cv.height < H2 || c.cv.width > W2 * k || c.cv.height > H2 * k) {
    c.cv.width = W2; c.cv.height = H2; c.tex.dispose(); c.u.uTexel.value.set(1 / W2, 1 / H2);
  }
}

/* ---------------------------------------------------------------- 3D cel-shaded shapes */
// Bands by how much the surface faces the camera; the facing middle = the white-hot core; uInk = the hull pass (ink).
// Tubes are a unit cylinder (y -0.5 tail .. 0.5 head) tapered in the shader (uR0 tail, uR1 head radius, metres).
// The planet (Daniel 2026-11-25, "FX should bend as the planet's ground bends"): the same globe bend as world3d.js
// installBend (uBend = World3D.BEND: anchor x / z, w = planet radius, 0 = flat), applied in world space after the
// taper / ink inflate, so a beam laid level on the flat sim plane is drawn following the ground at the same height.
// The normal is bent with it (for the bands). Tubes and cards are split along their length so they can curve.
const TOON_VS = [
  'uniform float uR0; uniform float uR1; uniform float uTaper; uniform float uInflate; uniform vec4 uBend; uniform float uVA;',
  'attribute float aA;',
  'varying vec3 vN; varying vec3 vV; varying float vD; varying float vA;',
  'vec3 bendP( vec3 p ) {',
  '  if ( uBend.w <= 0.0 ) return p;',
  '  vec2 d = p.xz - uBend.xz; float r = length( d ); if ( r < 1e-5 ) return p;',
  '  float th = r / uBend.w, rr = uBend.w + p.y; vec2 dir = d / r;',
  '  return vec3( uBend.x + dir.x * sin( th ) * rr, cos( th ) * rr - uBend.w, uBend.z + dir.y * sin( th ) * rr );',
  '}',
  'void main() {',
  '  vA = uVA > 0.5 ? aA : 1.0;',
  '  vec3 p = position;',
  '  if ( uTaper > 0.5 ) p.xz *= mix( uR0, uR1, clamp( p.y + 0.5, 0.0, 1.0 ) );',
  '  vec4 wp = modelMatrix * vec4( p, 1.0 );',
  '  vec3 nv = normalize( normalMatrix * normal );',
  '  vec3 nw = normalize( ( vec4( nv, 0.0 ) * viewMatrix ).xyz );',
  '  wp.xyz += nw * uInflate;',
  '  vec3 bp = bendP( wp.xyz );',
  '  vec3 bn = normalize( bendP( wp.xyz + nw * 0.05 ) - bp );',
  '  vec4 mv = viewMatrix * vec4( bp, 1.0 );',
  '  vN = normalize( ( viewMatrix * vec4( bn, 0.0 ) ).xyz ); vV = normalize( -mv.xyz ); vD = -mv.z;',
  '  gl_Position = projectionMatrix * mv;',
  '}'].join('\n');
const FLAT_BEND = {x: 0, y: 0, z: 0, w: 0};
const bendRef = () => (G.World3D && G.World3D.BEND) || FLAT_BEND;
const TUBE_SEGS = 28, CARD_SEGS = 16;   // along a tube / across a card: enough to follow the globe's curve
const TOON_FS = [
  'uniform vec3 uCol; uniform vec3 uShade; uniform vec3 uCore; uniform float uBands; uniform float uCoreT; uniform float uAlpha; uniform float uInk;',
  'varying vec3 vN; varying vec3 vV; varying float vD; varying float vA;',
  'void main() {',
  // near the camera a shape fades out (a big shock ring / flash passing the lens never blanks the screen)
  '  float nf = smoothstep( 0.35, 1.8, vD ) * vA;',
  '  if ( nf <= 0.0 ) discard;',
  '  if ( uInk > 0.5 ) { gl_FragColor = vec4( 0.02, 0.027, 0.05, uAlpha * nf ); return; }',
  '  float f = abs( dot( normalize( vN ), normalize( vV ) ) );',
  '  vec3 c;',
  '  if ( uCoreT > 0.0 && f >= 1.0 - uCoreT ) c = uCore;',
  '  else { float k = f / max( 0.001, 1.0 - uCoreT ); float i = min( uBands - 1.0, floor( k * uBands ) );',
  '    c = mix( uShade, uCol, uBands > 1.0 ? i / ( uBands - 1.0 ) : 1.0 ); }',
  '  gl_FragColor = vec4( c, uAlpha * nf );',
  '}'].join('\n');
const GEO = {};
function toonGeo(kind, sides) {
  const k = kind + sides; if (GEO[k]) return GEO[k];
  let g;
  if (kind === 'tube') g = new THREE.CylinderGeometry(1, 1, 1, sides, TUBE_SEGS, false);
  else if (kind === 'sph') g = new THREE.SphereGeometry(1, sides, Math.max(4, Math.round(sides * 0.7)));
  else if (kind === 'ring') g = new THREE.TorusGeometry(1, 0.045, 5, Math.max(12, sides * 3));
  else if (kind === 'shard') g = new THREE.OctahedronGeometry(1, 0);
  else if (kind === 'cube') g = new THREE.BoxGeometry(1.3, 1.3, 1.3);
  else if (/^arc\d$/.test(kind)) g = new THREE.TorusGeometry(1, 0.045, 5, 18, Math.PI * 2 / +kind.slice(3) * 0.62);   // a broken ring's piece
  else g = new THREE.IcosahedronGeometry(1, 0);   // ball
  return (GEO[k] = g);
}
function toonUniforms(ink) {
  return {uCol: {value: new THREE.Color()}, uShade: {value: new THREE.Color()}, uCore: {value: new THREE.Color()}, uBands: {value: 3}, uCoreT: {value: 0.3},
    uAlpha: {value: 1}, uInk: {value: ink ? 1 : 0}, uR0: {value: 1}, uR1: {value: 1}, uTaper: {value: 0}, uInflate: {value: 0}, uVA: {value: 0}, uBend: {value: bendRef()}};
}
function makeToon(scene, kind, sides) {
  const geo = kind === 'band' ? bandGeo() : toonGeo(kind, sides);   // a band (sword FX) has its own changing geometry
  const mk = ink => { const m = new THREE.ShaderMaterial({uniforms: toonUniforms(ink), vertexShader: TOON_VS, fragmentShader: TOON_FS,
    transparent: true, depthWrite: true, side: ink ? THREE.BackSide : THREE.FrontSide}); m.uniforms.uVA.value = kind === 'band' ? 1 : 0; return m; };
  const m = new THREE.Mesh(geo, mk(false)), h = new THREE.Mesh(geo, mk(true));
  m.renderOrder = 4; h.renderOrder = 5; m.frustumCulled = h.frustumCulled = false; scene.add(m); scene.add(h);
  return {key: kind + sides, kind, sides, m, h, used: false};
}
/* ---- the transformation's flame sheath (Daniel 2026-11-26: "make it look like an actual aura", hyperfx.js shape "aura")
   One open unit cylinder (y 0 feet .. 1 top) shaped in the vertex shader into a teardrop shell hugging the body
   (uBaseW width at the feet, uTop how far the top closes), its top torn up into flame tongues by noise rising over time
   (uFlames round it, uTongue length, uSpeed, uChaos), leaning with the fighter's move (uLean, world m at the top). The
   fragment shader cuts gaps between the tongues (uGaps) with a crisp cel edge (uSharp), bands the colour from deep to hot
   by how much the surface turns away from the camera (a bright rim, a see-through middle: uRim / uInner, uBands), and
   fades near the camera like every 3D FX. The noise is sampled on (cos, sin) of the angle, so there is no seam. */
const TRAIL_N = 24;   // points on the aura's comet-stretch path (see below)
const AURA_NOISE = [
  'float hh( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }',
  'float vn( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );',
  '  return mix( mix( mix( hh( i ), hh( i + vec3( 1, 0, 0 ) ), f.x ), mix( hh( i + vec3( 0, 1, 0 ) ), hh( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),',
  '             mix( mix( hh( i + vec3( 0, 0, 1 ) ), hh( i + vec3( 1, 0, 1 ) ), f.x ), mix( hh( i + vec3( 0, 1, 1 ) ), hh( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }',
  'float fbm( vec3 p, float ch ) { return 0.6 * vn( p ) + 0.28 * ch * vn( p * 2.07 + 5.3 ) + 0.12 * ch * vn( p * 4.3 + 1.7 ); }',
  'vec3 fp( float a, float y, float k, float tsp ) { return vec3( cos( a ) * k, sin( a ) * k, y * 2.2 - tsp ); }'].join('\n');
const AURA_VS = [
  'uniform float uR; uniform float uH; uniform float uBaseW; uniform float uTop; uniform float uFlames; uniform float uTongue;',
  'uniform float uT; uniform float uSpeed; uniform float uChaos; uniform float uSeed; uniform vec3 uLean; uniform vec4 uBend; uniform float uRing; uniform float uFlare; uniform float uSpike;',
  'uniform float uClose; uniform float uBowl;',
  'uniform vec3 uP[' + TRAIL_N + ']; uniform float uTrailOn; uniform float uTrailK; uniform float uTTaper; uniform float uThin;',
  'varying float vT;',
  'varying float vY; varying float vAng; varying vec3 vN; varying vec3 vV; varying float vD; varying float vTip;',
  AURA_NOISE,
  'vec3 bendP( vec3 p ) {',
  '  if ( uBend.w <= 0.0 ) return p;',
  '  vec2 d = p.xz - uBend.xz; float r = length( d ); if ( r < 1e-5 ) return p;',
  '  float th = r / uBend.w, rr = uBend.w + p.y; vec2 dir = d / r;',
  '  return vec3( uBend.x + dir.x * sin( th ) * rr, cos( th ) * rr - uBend.w, uBend.z + dir.y * sin( th ) * rr );',
  '}',
  'vec3 pathAt( float s ) {',   // the trail path at s (0 the body .. 1 the tail), evenly spaced points
  '  float f = clamp( s, 0.0, 1.0 ) * ' + (TRAIL_N - 1).toFixed(1) + '; float u = f - min( floor( f ), ' + (TRAIL_N - 2).toFixed(1) + ' );',
  '  vec3 A = uP[ 0 ], B = uP[ 1 ];',
  '  for ( int k = 0; k < ' + (TRAIL_N - 1) + '; k++ ) { if ( float( k ) == min( floor( f ), ' + (TRAIL_N - 2).toFixed(1) + ' ) ) { A = uP[ k ]; B = uP[ k + 1 ]; } }',
  '  return mix( A, B, u );',
  '}',
  'float prof( float y ) {',   // the teardrop: from the feet out to the widest just below the chest, then closing over the head
  '  float w = mix( mix( uBaseW, 1.0, uClose ), 1.0, smoothstep( 0.0, 0.32, y ) );',   // off the ground the feet widen ...
  '  w *= 1.0 - uTop * pow( clamp( ( y - 0.38 ) / 0.62, 0.0, 1.0 ), 1.7 );',
  '  if ( uBowl > 0.0 && y < uBowl ) { float q = 1.0 - y / uBowl; w *= 1.0 - uClose + uClose * sqrt( max( 0.0, 1.0 - q * q ) ); }',   // ... and close in a round bowl
  '  return w;',
  '}',
  'void main() {',
  '  float y = position.y + 0.5, a = atan( position.z, position.x );',
  '  float tsp = uT * 0.045 * uSpeed;',
  '  float k = uFlames / 6.2832 * 1.6;',
  '  float n = fbm( fp( a, y, k, tsp ) + uSeed, uChaos );',
  '  float tongue = pow( max( 0.0, n - 0.3 ) / 0.7, mix( 1.3, 3.2, uSpike ) ) * uTongue * 1.7 * smoothstep( 0.3, 1.0, y );',   // tongues shoot up near the top (sharper = higher power)
  '  float wob = 1.0 + uChaos * 0.16 * ( fbm( fp( a, y * 1.3, k * 0.7, tsp * 1.3 ) + uSeed + 9.1, uChaos ) - 0.5 );',
  '  float pr = uRing > 0.5 ? max( 0.05, 1.0 + uFlare * ( y + tongue * 0.6 ) ) : prof( y );',   // a flame layer: a ring flaring out as it rises
  '  float r = pr * wob * ( 1.0 - ( uRing > 0.5 ? 0.15 : 0.55 ) * clamp( tongue, 0.0, 1.0 ) );',   // a tongue narrows as it rises
  '  float yy = y + tongue * 0.6;',
  '  vec3 p = vec3( cos( a ) * r * uR, yy * uH, sin( a ) * r * uR ) + uLean * yy * yy;',
  '  vec4 wp = modelMatrix * vec4( p, 1.0 );',
  '  float sT = 0.0;',
  '  if ( uTrailOn > 0.5 ) {',   // the comet stretch: the back of the shell flows down the path into the tail
  '    vec3 d = wp.xyz - uP[ 0 ], Td = uP[ 1 ] - uP[ 0 ]; float dl = length( d ), tl = length( Td );',
  '    if ( dl > 1e-5 && tl > 1e-6 ) { Td /= tl;',
  '      float al = dot( d, Td ), b = al / dl;',
  '      sT = pow( clamp( ( b + 0.1 ) / 1.1, 0.0, 1.0 ), 1.6 ) * uTrailK;',
  '      vec3 pp = d - Td * al;',
  '      float sc = pow( max( 0.0, 1.0 - sT ), uTTaper ) * mix( 1.0, uThin, smoothstep( 0.0, 0.35, sT ) );',
  '      wp.xyz = pathAt( sT ) + pp * sc + Td * al * ( 1.0 - sT );',
  '    }',
  '  }',
  '  vT = sT;',
  '  float qb = uBowl > 0.0 && uRing < 0.5 ? uClose * clamp( 1.0 - y / uBowl, 0.0, 1.0 ) : 0.0;',   // the bowl faces down
  '  vec3 nw = normalize( vec3( cos( a ) * ( 1.0 - qb ), 0.35 * ( 0.5 - y ) + 0.4 * tongue - 2.2 * qb, sin( a ) * ( 1.0 - qb ) ) );',
  '  vec3 bp = bendP( wp.xyz );',
  '  vec4 mv = viewMatrix * vec4( bp, 1.0 );',
  '  vN = normalize( ( viewMatrix * vec4( nw, 0.0 ) ).xyz ); vV = normalize( -mv.xyz ); vD = -mv.z;',
  '  vY = yy; vAng = a; vTip = tongue;',
  '  gl_Position = projectionMatrix * mv;',
  '}'].join('\n');
const AURA_FS = [
  'uniform vec3 uCol; uniform vec3 uHot; uniform vec3 uEdge; uniform float uAlpha; uniform float uRim; uniform float uInner; uniform float uBands;',
  'uniform float uGaps; uniform float uSharp; uniform float uFlames; uniform float uT; uniform float uSpeed; uniform float uChaos; uniform float uSeed; uniform float uRing;',
  'varying float vY; varying float vAng; varying vec3 vN; varying vec3 vV; varying float vD; varying float vTip; varying float vT;',
  AURA_NOISE,
  'void main() {',
  '  float nf = smoothstep( 0.35, 1.8, vD ); if ( nf <= 0.0 ) discard;',
  '  float tsp = uT * 0.045 * uSpeed, k = uFlames / 6.2832 * 1.6;',
  // flame density: noise rising with time, denser at the roots, thinning out toward the tips
  '  float n = fbm( fp( vAng, vY, k * 1.4, tsp * 1.15 ) + uSeed + 3.7, uChaos );',
  '  float dens = n + ( 1.0 - clamp( vY, 0.0, 1.4 ) ) * 0.55 - uGaps * 0.55 + 0.12;',
  '  float soft = mix( 0.22, 0.015, uSharp );',
  '  float m = smoothstep( 0.5 - soft, 0.5 + soft, dens );',
  '  m *= 1.0 - smoothstep( 1.05, 1.5, vY );',   // the very tips burn off
  '  m *= 1.0 - smoothstep( 0.62, 1.0, vT );',   // the tail thins out and burns off at its end
  '  m *= 1.0 - 0.5 * smoothstep( 0.04, 0.45, vT );',   // the stretched shells overlap there: keep them from adding up to flat white
  '  if ( uRing > 0.5 ) m *= smoothstep( 0.0, 0.45, vY );',   // a layer's ring line is never drawn: only its flames
  '  if ( m <= 0.01 ) discard;',
  '  float f = 1.0 - abs( dot( normalize( vN ), normalize( vV ) ) );',   // 0 facing the camera .. 1 at the silhouette
  '  float i = clamp( mix( uInner, 1.0, pow( f, 1.6 ) ) * uRim + ( dens - 0.5 ) * 0.6 + smoothstep( 0.6, 1.3, vY ) * 0.45, 0.0, 1.0 );',   // tips burn hot
  '  float b = uBands > 1.0 ? floor( i * uBands ) / ( uBands - 1.0 ) : 1.0; b = clamp( b, 0.0, 1.0 );',
  '  vec3 c = b < 0.5 ? mix( uEdge, uCol, b * 2.0 ) : mix( uCol, uHot, ( b - 0.5 ) * 2.0 );',
  '  float al = uAlpha * m * nf * mix( uInner, 1.0, pow( f, 1.2 ) );',
  '  gl_FragColor = vec4( c, clamp( al, 0.0, 1.0 ) );',
  '}'].join('\n');
let AURA_GEO = null;
function makeAura(scene) {
  if (!AURA_GEO) AURA_GEO = new THREE.CylinderGeometry(1, 1, 1, 72, 48, true);
  const U0 = () => ({uR: {value: 1}, uH: {value: 1}, uBaseW: {value: 0.6}, uTop: {value: 0.75}, uFlames: {value: 7}, uTongue: {value: 1},
    uT: {value: 0}, uSpeed: {value: 1}, uChaos: {value: 1}, uSeed: {value: 0}, uLean: {value: new THREE.Vector3()}, uBend: {value: bendRef()},
    uCol: {value: new THREE.Color()}, uHot: {value: new THREE.Color()}, uEdge: {value: new THREE.Color()}, uAlpha: {value: 1}, uRim: {value: 1},
    uInner: {value: 0.2}, uBands: {value: 3}, uGaps: {value: 0.4}, uSharp: {value: 0.8}, uRing: {value: 0}, uFlare: {value: 0}, uSpike: {value: 0},
    uClose: {value: 0}, uBowl: {value: 0}, uP: {value: Array.from({length: TRAIL_N}, () => new THREE.Vector3())},
    uTrailOn: {value: 0}, uTrailK: {value: 0}, uTTaper: {value: 1}, uThin: {value: 1}});
  const mat = new THREE.ShaderMaterial({uniforms: U0(), vertexShader: AURA_VS, fragmentShader: AURA_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide});
  const m = new THREE.Mesh(AURA_GEO, mat); m.frustumCulled = false; m.renderOrder = 3; scene.add(m);
  return {m, used: false};
}
/* ---- the aura's comet stretch (Daniel 2026-11-28: the trail must not read as a second part, "one whole, a liquid flame"):
   no separate trail mesh. Every aura shell (sheath, inner layer, flame layers) bends its OWN surface along the path the
   body took (uP[TRAIL_N], flat world, uP[0] = the body centre): a point facing back along the path (b = its direction
   from the centre . the path's first direction) is pulled down the path by sT (0 front / sides .. 1 the very back = the
   tail tip), its width round the path scaled by (1 - sT)^uTTaper and thinned toward uThin, so the back of the aura flows
   out into one tapering tail; uTrailK fades it in with the trail's length (the uniforms live in AURA_VS above). */
const _col = new THREE.Color(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _bx = new THREE.Matrix4();
function rgb01(c, out) { return out.setRGB(Math.max(0, Math.min(255, c[0])) / 255, Math.max(0, Math.min(255, c[1])) / 255, Math.max(0, Math.min(255, c[2])) / 255); }
// nearest point to (x, y) on the polyline pts [[x, y] ...]
function nearOnLine(pts, x, y) {
  let best = null, bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L > 1e-9 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0, px = a[0] + dx * t, py = a[1] + dy * t;
    const d = (px - x) * (px - x) + (py - y) * (py - y); if (d < bd) { bd = d; best = [px, py]; }
  }
  return best;
}
// a sprite's motion this tick (px / tick): its velocity, else its last trail step
function spriteVel(inst) {
  let vx = +inst.vx || 0, vy = +inst.vy || 0;
  if (vx * vx + vy * vy < 1e-4 && inst.trail && inst.trail.length > 1) { const t = inst.trail, n = t.length; vx = t[n - 1][0] - t[n - 2][0]; vy = t[n - 1][1] - t[n - 2][1]; }
  return [vx, vy];
}

/* ---------------------------------------------------------------- runner: one per fighter */
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _bl2 = new THREE.Vector3(), _bl3 = new THREE.Vector3();
const _cr = new THREE.Vector3(), _cu = new THREE.Vector3(), _cf = new THREE.Vector3();
const UPV = new THREE.Vector3(0, 1, 0);
/* o = {fx: fxkit json, palette {body, accent}, anchors3d: pb_rig3d anchors or null, scene,
        onHit(enemyRef, damage, knockback, inst), onHitstop(ticks), onShake(px)} */
function Runner(o) {
  this.o = o; this.by = byAction(o.fx); this.held = takeHeld(o.fx, this.by); this.stamp = 0; this.lanes = []; this.cards = []; this.toons = []; this.auras = []; this.ctx = null; this.cur = null;
  this.hurtNow = null; this.curEnemy = null; this.laneId = 0; this.defended = 0; this.landed = 0; this.swarms = []; this._ebDir = null; this.cbl = []; this.tickN = 0; this.swS = {}; this.swStrokes = []; this.swPool = []; this.swT = 0; this.swKey = null; this.swHit = new Map();
  const F = o.fx || {}, pal = o.palette || {}, rgb = h => FXK.hexRgb(h || '#ffffff', [255, 255, 255]), sp = F.space || {};
  this.lut = FXK.buildLut([rgb(pal.body), rgb(pal.accent)]);
  this.lib = {entry_sets: F.entry_sets || [], paths: F.paths || []};
  this.a2d = F.anchors || {}; this.origin = sp.image_origin_px || [240, 240];
  this.kImg = (+sp.game_px_per_image_px || 0.27) * (+F.character_scale || 1);
  const R = this;
  this.host = {
    get facing() { return R.cur ? R.cur.facing : 1; }, get target() { return R.cur ? R.cur.target : [40, 0]; },
    get hurt() { return R.hurtNow; }, get wang() { return 90; }, get lut() { return R.lut; }, get pscale() { return 1; },
    get lib() { return R.lib; }, get showHitboxes() { return false; }, get solo() { return !(R.ctx && R.ctx.target); },
    get shots() { return []; },
    anchor(n) { return R.anchor2d(n); },
    blinkPoint() { return null; }, snapshot() { return {}; }, outline() { return null; }, drawGhost() {},
    hitstop(n) { if (o.onHitstop) o.onHitstop(n); }, shake(px) { if (o.onShake) o.onShake(px); },
    onIntercept() {}, onDrag() {},
    // o.onHit returns a number of ticks when the target DEFENDED (dodge i-frames, a parry window ...): tryHit then
    // gives the effect its hit back; anything else = the hit landed (FX Studio 3D's dummy always takes it)
    onHit(inst, dmg, dx, dy, kb) { const e = R.curEnemy; if (!e || !o.onHit) return; const r = o.onHit(e.ref, dmg, kb, inst, R.kbDir(inst, e, dx, dy));
      if (typeof r === 'number' && r > 0) R.defended = Math.max(R.defended, r); else R.landed++; }};
}
// The world direction (unit Vector3, y up) a hit of inst throws enemy e (kb_dir / kb_angle_deg / kb_elev_deg / kb_spread_deg),
// or null = the game's own push (kb_dir auto). dx, dy = FX Studio's 2D hit direction in the effect's plane (travel / swing).
const _kh = new THREE.Vector3(), _kt = new THREE.Vector3();
Runner.prototype.kbDir = function (inst, e, dx, dy) {
  const c = inst._c || cfg3d(inst.src || inst.fx), ctx = this.ctx; if (!c || c.kb_dir === 'auto' || !ctx) return null;
  const line = () => { _kh.set(e.centre.x - ctx.centre.x, 0, e.centre.z - ctx.centre.z); if (_kh.lengthSq() < 1e-8) facing(); };
  const facing = () => { _kh.set(ctx.facing ? ctx.facing.x : 1, 0, ctx.facing ? ctx.facing.z : 0); };
  if (c.kb_dir === 'facing') facing();
  else if (c.kb_dir === 'travel' && this._ebDir) { _kh.set(this._ebDir.x, 0, this._ebDir.z); if (_kh.lengthSq() < 1e-6) line(); }   // a swarm blade: its own flight
  else if (c.kb_dir === 'travel' && inst._pc) { this.pathTan(inst, _kh).setY(0); if (_kh.lengthSq() < 1e-6) line(); }   // its drawn path
  else if (c.kb_dir === 'travel' && this.cur && this.curXf) {
    const xf = this.curXf; this.xform(this.cur, inst, xf); this.axes(this.cur, xf);
    _kt.copy(xf.ax).multiplyScalar(+dx || 0).addScaledVector(xf.ay, -(+dy || 0)); _kh.set(_kt.x, 0, _kt.z);
    if (_kh.lengthSq() < 1e-6) line();
  } else line();
  if (_kh.lengthSq() < 1e-8) _kh.set(1, 0, 0);
  _kh.normalize();
  const sp = c.kb_spread_deg, j = () => sp > 0 ? (Math.random() * 2 - 1) * sp : 0;
  const a = (c.kb_angle_deg + j()) * D, el = Math.max(-90, Math.min(90, c.kb_elev_deg + j())) * D;
  const hx = _kh.x * Math.cos(a) - _kh.z * Math.sin(a), hz = _kh.z * Math.cos(a) + _kh.x * Math.sin(a);   // + = to its right (y up)
  return new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el));
};
Runner.prototype.reload = function (fx) { this.o.fx = fx; this.by = byAction(fx); this.held = takeHeld(fx, this.by); };
Runner.prototype.dropSwarms = function () { (this.swarms || []).forEach(s => { try { s.dispose(); } catch (err) { console.error('eblade3d', err); } }); this.swarms = [];
  (this.cbl || []).forEach(e => { try { e.cb.dispose(); } catch (err) { console.error('eblade3d card blade', err); } if (e.inst._cb === e.cb) e.inst._cb = null; }); this.cbl = [];
  (this.swStrokes || []).forEach(k => { if (k.sm) try { k.sm.dispose(); } catch (err) { console.error('fx3d swing', err); } }); (this.swPool2 || []).forEach(m => { try { m.dispose(); } catch (err) { console.error('fx3d swing', err); } }); this.swPool2 = [];
  (this.swStrokes || []).concat(this.swPool || []).forEach(k => { try { (k.mesh || k).dispose(); } catch (err) { console.error('fx3d swing', err); } }); this.swStrokes = []; this.swPool = []; this.swS = {};
  (this.swGashes || []).forEach(g => { try { g.dispose(); } catch (err) { console.error('fx3d carve', err); } }); this.swGashes = [];
  (this.swBursts || []).forEach(b => { try { b.dispose(); } catch (err) { console.error('fx3d swing burst', err); } }); this.swBursts = []; };
Runner.prototype.reset = function () { this.dropSwarms(); this.lanes = []; this.ckDone = null; this.cards.forEach(c => { c.mesh.visible = false; }); this.toons.forEach(t => { t.m.visible = t.h.visible = false; }); this.auras.forEach(a => { a.m.visible = false; }); };
Runner.prototype.clear = function () {
  this.dropSwarms(); this.lanes = []; this.ckDone = null;
  this.toons.forEach(t => { [t.m, t.h].forEach(x => { if (x.parent) x.parent.remove(x); x.material.dispose(); }); if (t.key === 'band0') t.m.geometry.dispose(); }); this.toons = [];
  this.cards.forEach(c => { if (c.mesh.parent) c.mesh.parent.remove(c.mesh); c.tex.dispose(); c.mat.dispose(); c.mesh.geometry.dispose(); });
  this.cards = [];
  this.auras.forEach(a => { if (a.m.parent) a.m.parent.remove(a.m); a.m.material.dispose(); }); this.auras = [];
};
Runner.prototype.liveCount = function () { let n = this.swarms.length; this.lanes.forEach(l => { n += l.player.insts.length; }); return n; };
// world point -> a lane's 2D frame (px, y down)
Runner.prototype.toFrame = function (l, W) { _v.copy(W).sub(l.O); return [_v.dot(l.X) / U, -_v.dot(l.Y) / U]; };
Runner.prototype.boneHead = function (n, out) { const b = this.ctx && this.ctx.bone ? this.ctx.bone(n) : null; if (!b) return null; return b.getWorldPosition(out); };
Runner.prototype.boneTail = function (n, out) {
  const b = this.ctx && this.ctx.bone ? this.ctx.bone(n) : null; if (!b) return null;
  const c = b.children.find(x => x.isBone && !/^Weapon/.test(x.name)) || b.children.find(x => x.isBone);
  return c ? c.getWorldPosition(out) : b.getWorldPosition(out);
};
// a 3D anchor in world space, or null (not on this body)
Runner.prototype.anchorWorld = function (id, out) {
  out = out || new THREE.Vector3(); const ctx = this.ctx; if (!ctx || !id) return null;
  if (id === 'figure') return out.copy(ctx.centre);
  if (id === 'root' || id === 'ground') return out.copy(ctx.feet);
  const A3 = this.o.anchors3d && this.o.anchors3d[id];
  if (A3 && ctx.bone) {
    const b = ctx.bone(A3.bone);
    if (b) {
      const c = b.children.find(x => x.isBone && !/^Weapon/.test(x.name)) || b.children.find(x => x.isBone);
      out.set(0, 0, 0); if (c) out.copy(c.position).multiplyScalar(+A3.t || 0);
      const sd = A3.side || A3.off || [0, 0, 0]; out.x += +sd[0] || 0; out.y += +sd[1] || 0; out.z += +sd[2] || 0;
      b.updateWorldMatrix(true, false); b.localToWorld(out);
      if (A3.ground) out.y = ctx.feet.y;
      return out;
    }
  }
  if (id.indexOf('bone:') === 0) return this.boneHead(id.slice(5), out);
  const m = ANCHORS[id]; if (!m) return null;
  let p = this.boneHead(m[0], out);
  if (!p && m[2]) p = this.boneHead(m[2], out);
  if (!p) return null;
  if (m[1] === 'ground') out.y = ctx.feet.y;
  else if (m[1] === 'tail' || m[1] === 'mid') { const t = this.boneTail(m[0], _w); if (t) { if (m[1] === 'tail') out.copy(t); else out.lerp(t, 0.5); } }
  return out;
};
Runner.prototype.anchor2d = function (n) {
  const l = this.cur, ctx = this.ctx; if (!l || !ctx) return [0, 0];
  // FX Studio 3D's "Start at" rides as "3d:<id>" (byAction), so strip that BEFORE the figure / target check: a
  // "3d:target" used to miss it, find no bone and fall back to the body centre (Daniel 2026-11-26)
  const id = typeof n === 'string' && n.indexOf('3d:') === 0 ? n.slice(3) : n;
  if (id === 'target') return l.target.slice();
  if (l.ckAt) return this.toFrame(l, l.ckAt);   // started by a checkpoint: it comes out of that spot
  if (id === 'figure') return l.fig.slice();
  const W = this.anchorWorld(id, new THREE.Vector3());
  if (W) return this.toFrame(l, W);
  // a 2D-only anchor (coat tails, extra lines): the 2D drawing's own point, round the body centre
  const row = (this.a2d[l.name] || {})[id]; if (!row) return l.fig.slice();
  const fr = ctx.frame || 0; let p = null;
  for (let i = Math.min(fr, row.length - 1); i >= 0 && !p; i--) p = row[i];
  for (let j = fr + 1; j < row.length && !p; j++) p = row[j];
  return p ? [l.fig[0] + (p[0] - this.origin[0]) * this.kImg * l.facing, l.fig[1] + (p[1] - this.origin[1]) * this.kImg] : l.fig.slice();
};
Runner.prototype.newLane = function (key, name, a, ctx) {
  const X = new THREE.Vector3();
  if (ctx.target) X.copy(ctx.target.centre).sub(ctx.centre); X.y = 0;
  if (X.lengthSq() < 1e-6) X.copy(ctx.facing).setY(0);
  if (X.lengthSq() < 1e-6) X.set(0, 0, 1);
  X.normalize();
  const Y = UPV.clone(), L = new THREE.Vector3().crossVectors(X, Y).normalize();
  return {id: ++this.laneId, key, name, active: true, player: new FXK.Player(), t: 0, frames: a ? Math.max(1, a.frames | 0) : 1,
    frameMs: a ? Math.max(1, +a.frameMs || 16) : FXK.TICK_MS, O: ctx.centre.clone(), X, Y, L, groundY: num(ctx.groundY, 0),
    follow: !a, fig: [0, 0], figLat: 0, target: [40, 0], facing: 1};
};
Runner.prototype.laneLive = function (l, ctx) {
  if (l.follow && l.active && !l.player.insts.some(i => !FXK.bodyBound(i))) {   // idle / run auras ride the fighter
    l.O.copy(ctx.centre);
    const X = ctx.target ? _v.copy(ctx.target.centre).sub(ctx.centre).setY(0) : _v.copy(ctx.facing).setY(0);
    if (X.lengthSq() > 1e-6) { l.X.copy(X).normalize(); l.L.crossVectors(l.X, l.Y).normalize(); }
  } else if (!l.shot && !l.noAim && ctx.target) this.reaim(l, ctx);   // noAim: a carrying effect (fxlive.js carry) keeps the line it was thrown on
  else if (l.shot && l.home && ctx.target && l.player.insts.length) this.aimShot(l, l.player.insts[0], ctx.target.centre);
  l.fig = this.toFrame(l, ctx.centre); l.figLat = _v.copy(ctx.centre).sub(l.O).dot(l.L);
  l.target = ctx.target ? this.toFrame(l, ctx.target.centre) : [40, 0];
  l.tgtLat = ctx.target ? _v.copy(ctx.target.centre).sub(l.O).dot(l.L) : l.figLat;   // the target off the lane's plane
  if (!l.shot) l.facing = l.target[0] - (l.ckAt ? this.toFrame(l, l.ckAt)[0] : l.fig[0]) < 0 ? -1 : 1;   // a shot keeps the facing it left with
};
/* Aim (Daniel 2026-11-26, "FX phasing through the target"): an action's lane used to lock its plane toward where the
   target stood when the action STARTED, so once the target side-stepped every later effect flew / swung beside it.
   - An action lane now turns about the vertical (REAIM_DEG a tick at most, never flipping: the plane only has to hold
     both bodies) so the fighter -> target line stays in it. Body-bound effects (attached / orbit / weapon) are re-placed
     from the bones every tick, so they follow.
   - A free effect (shot, thrown blade, ground slam ...) leaves into its own SHOT lane the tick it is free (detach):
     that frame is the lane's, turned about the effect's own point so the target lies in its plane (aimShot), then
     frozen, so a shot flies straight at where the target was when it left (a real side-step still dodges it).
     A homing shot's lane re-aims every tick (it homes in 3D); a keyed motion switch re-aims it once. */
const REAIM_DEG = 15, SHOT_LANES = 48;
const _ra = new THREE.Vector3(), _rs = new THREE.Vector3();
Runner.prototype.reaim = function (l, ctx) {
  const F = _ra.copy(ctx.target.centre).sub(ctx.centre).setY(0); if (F.lengthSq() < 0.04) return; F.normalize();
  if (F.dot(l.X) < 0) F.negate();
  const ang = Math.acos(Math.max(-1, Math.min(1, F.dot(l.X)))); if (ang < 1e-4) return;
  const sg = l.X.z * F.x - l.X.x * F.z < 0 ? -1 : 1;
  l.X.applyAxisAngle(UPV, sg * Math.min(ang, REAIM_DEG * D)).setY(0).normalize(); l.L.crossVectors(l.X, l.Y).normalize();
};
// an instance's point in world space in lane l (its card offsets / turns aside)
Runner.prototype.instWorld = function (l, inst, out) {
  const lat = inst._lat == null ? l.figLat : inst._lat;
  return out.copy(l.O).addScaledVector(l.X, inst.x * U).addScaledVector(l.Y, -inst.y * U).addScaledVector(l.L, lat);
};
// turn shot lane l about the vertical through inst's point so T (world) lies in its plane; inst keeps its 2D spot
Runner.prototype.aimShot = function (l, inst, T) {
  if (inst._tgt) return;   // it started ON the target: already there
  const S = this.instWorld(l, inst, _rs), d = _ra.copy(T).sub(S), u = d.dot(l.X), v = d.dot(l.L);
  if (Math.abs(u) < 0.3 || Math.abs(v) < 0.02) return;
  l.X.multiplyScalar(Math.abs(u)).addScaledVector(l.L, Math.sign(u) * v).setY(0).normalize(); l.L.crossVectors(l.X, l.Y).normalize();
  const lat = inst._lat == null ? 0 : inst._lat;
  l.O.copy(S).addScaledVector(l.X, -inst.x * U).addScaledVector(l.Y, inst.y * U).addScaledVector(l.L, -lat);
};
const SHOT_MOVES = {travel: 1, homing: 1, zigzag: 1, boomerang: 1};
// move free insts (same tick, same effect = one lane) out of lane l into a new shot lane
Runner.prototype.detach = function (l, insts, ctx) {
  this.cur = l;
  const sl = {id: ++this.laneId, key: l.key + '~shot', name: l.name, active: false, shot: true, home: false, player: new FXK.Player(), t: l.t,
    frames: l.frames, frameMs: l.frameMs, O: l.O.clone(), X: l.X.clone(), Y: l.Y.clone(), L: l.L.clone(), groundY: l.groundY, follow: false, cast: l.cast,
    fig: l.fig.slice(), figLat: l.figLat, target: l.target.slice(), tgtLat: l.tgtLat, facing: l.facing};
  sl.player.clock = l.player.clock; sl.player.t = l.player.t; sl.player.lastT = l.player.lastT;
  for (const inst of insts) {
    this.initInst(l, inst);
    if (inst._blT != null && inst._bl != null) inst._lat = inst._bl;   // was riding a limb until now: it leaves from there
    const i = l.player.insts.indexOf(inst); if (i >= 0) l.player.insts.splice(i, 1);
    sl.player.insts.push(inst); inst._mk3 = inst.fx.motion.kind;
  }
  sl.home = insts.some(i => i.fx.motion.kind === 'homing');
  if (ctx && ctx.target) this.aimShot(sl, insts[0], ctx.target.centre);
  return sl;
};
// after every lane ticked: free effects leave their action lanes; a shot lane whose effect switched motion re-aims
Runner.prototype.sortShots = function (ctx) {
  const add = [];
  for (const l of this.lanes) {
    if (l.shot) {
      const sw = l.player.insts.find(i => i._mk3 !== i.fx.motion.kind);
      if (sw) { l.player.insts.forEach(i => { i._mk3 = i.fx.motion.kind; }); l.home = l.player.insts.some(i => i.fx.motion.kind === 'homing');
        if (ctx.target && SHOT_MOVES[sw.fx.motion.kind]) this.aimShot(l, sw, ctx.target.centre); }
      continue;
    }
    const free = l.player.insts.filter(i => !i.dead && !FXK.bodyBound(i) && !i.cont && !i.open);
    if (!free.length) continue;
    const groups = new Map();
    free.forEach(i => { const k = (i.src || i.fx); let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(i); });
    groups.forEach(g => add.push(this.detach(l, g, ctx)));
  }
  add.forEach(sl => this.lanes.push(sl));
  this.cur = null;
};
/* One 16 ms tick. ctx = {centre, feet: Vector3 (world), facing: level unit Vector3, bone(name) -> Object3D | null,
   target: {centre} | null, enemies: [{centre, r (m), ref}], action: {key, name, frames, frameMs} | null,
   moving, gone, frame (2D frame index, for 2D-only anchors), groundY} */
Runner.prototype.tick = function (ctx) {
  this.ctx = ctx;
  const a = ctx.action, key = a ? a.key : ctx.moving ? '~run' : '~idle', name = a ? a.name : ctx.moving ? 'run' : 'idle';
  let lane = this.lanes.find(l => l.active);
  if (!lane || lane.key !== key) { if (lane) lane.active = false; lane = this.newLane(key, name, a, ctx); lane.cast = this.castN = (this.castN || 0) + 1; this.lanes.push(lane); }
  // a held action (game hold.js): freeze = charging, nothing new fires and the lane's clock stands still (live FX keep
  // going); seek = a continuous hold jumped back to its loop start / on to its loop end (lane ticks, the player re-fires)
  const frz = !!(a && a.freeze), seek = a && a.seek != null ? a.seek : null;
  if (seek != null) lane.t = Math.max(0, seek - 1);
  this.stamp++;
  for (const l of this.lanes) {
    if (l.wait > 0) { if (!frz) l.wait--; continue; }   // a drawn path's later copy, not started yet
    this.cur = l; this.laneLive(l, ctx); this.hurtNow = null;
    const hold = l.active && frz;
    const fx = l.fire ? (l.t < l.frames ? l.fire : []) : l.active ? (this.by[l.name] || []) : [];   // fire = started by a checkpoint
    try { l.player.tick(fx, this.host, l.t, l.frames, l.frameMs, hold ? {hold: true} : {}); }
    catch (err) { console.error('fx3d tick', err); }
    try { this.pathStep(l, hold); } catch (err) { console.error('fx3d path', err); }
    if (!hold) l.t++;
    try { this.blade3Step(l); } catch (err) { console.error('fx3d blade3', err); }
    this.hits(l, ctx);
  }
  this.blade3Orphans();
  try { this.swingStep(ctx); } catch (err) { console.error('fx3d swing', err); }
  try { this.burstScan(); } catch (err) { console.error('fx3d burst', err); }   // Blade burst on 2D blade effects
  this.tickSwarms(ctx, frz);
  this.cur = null;
  this.sortShots(ctx);
  this.lanes = this.lanes.filter(l => l.active || l.wait > 0 || l.player.insts.length || (l.fire && l.t < l.frames));
  // too many lanes: drop the oldest finished one, but never one holding a lasting transformation aura (hyperfx.js);
  // shot lanes have their own (bigger) cap
  const keep = l => G.HYPERFX && G.HYPERFX.isTransform && l.player.insts.some(i => G.HYPERFX.isTransform((i.fx.params || {}).style));
  const own = this.lanes.filter(l => !l.shot && !l.pover);
  while (own.length > 8) { let i = own.findIndex(l => !l.active && !keep(l)); if (i < 0) i = own.findIndex(l => !l.active); if (i < 0) break; this.lanes.splice(this.lanes.indexOf(own[i]), 1); own.splice(i, 1); }
  let ns = this.lanes.filter(l => l.shot).length;
  while (ns > SHOT_LANES) { const i = this.lanes.findIndex(l => l.shot); this.lanes.splice(i, 1); ns--; }
};
/* 3D card blades (blade3, eblade3d.js CardBlade): after its lane ticked, each one's bow out of the aim plane (inst._z3, in
   2D px; w3 / hits3d / worldFx / hopBeacons all read it, so it hits and is landed on where it is drawn) and its blade +
   slash ribbon are placed from FX Studio's tip (inst.x / y) and angle (FXK.hopSpot = the blade's middle; lodged = its
   lodge angle). Bow: progress u from where it started moving toward the lane's target, z = bs_bow_m x seeded k x sin(pi u). */
const _b3 = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false};
const _bt = new THREE.Vector3(), _bh = new THREE.Vector3(), _bd = new THREE.Vector3();
Runner.prototype.blade3Step = function (l) {
  const EB = G.EBLADE3D; if (!EB || !EB.CardBlade) return;
  const dt = FXK.TICK_MS / 1000;
  for (const inst of l.player.insts) {
    this.initInst(l, inst); if (inst._s3 !== 'blade3') continue;
    const c = inst._c, P = inst.fx.params || {}, ps = inst.ps || 1, xf = _b3;
    this.xform(l, inst, xf); this.axes(l, xf);
    const vx = +inst.vx || 0, vy = +inst.vy || 0, moving = !inst.lodge && vx * vx + vy * vy > 0.25, z0 = inst._z3 || 0;
    if (moving && !inst._bs0) inst._bs0 = [inst.x, inst.y];
    let z = z0;
    if (!inst.lodge) {
      z = 0;
      if (inst._bs0 && c.bs_bow_m) {
        if (inst._bsk == null) { const h = hash01((inst.seed | 0) >>> 0, 977, l.id); inst._bsk = (h < 0.5 ? -1 : 1) * (0.35 + 1.3 * Math.abs(h - 0.5)); }
        const S = inst._bs0, T = l.target, dx = T[0] - S[0], dy = T[1] - S[1], L2 = dx * dx + dy * dy;
        const u = L2 > 1 ? Math.max(0, Math.min(1, ((inst.x - S[0]) * dx + (inst.y - S[1]) * dy) / L2)) : 1;
        z = c.bs_bow_m * inst._bsk * Math.sin(Math.PI * u) / xf.Us;
      }
    }
    inst._z3 = z;
    const mid = FXK.hopSpot ? FXK.hopSpot(inst) : [inst.x - 1, inst.y];
    const ang = inst.lodge && inst.lodge.a != null ? inst.lodge.a : Math.atan2(inst.y - mid[1], inst.x - mid[0]);
    const Lpx = 2 * Math.max(0.5, +P.radius || 0) * Math.max(1, +P.stretch || 1) * ps;
    const d = _bd.copy(xf.ax).multiplyScalar(Math.cos(ang)).addScaledVector(xf.ay, -Math.sin(ang));
    if (moving) { const st = Math.hypot(vx, vy), al = (Math.cos(ang) * vx + Math.sin(ang) * vy) / st; d.multiplyScalar(st).addScaledVector(xf.az, (z - z0) * al); }   // tilts with the bow (as far as it points along its flight)
    if (d.lengthSq() < 1e-10) d.copy(xf.ax); d.normalize();
    const tip = this.w3(inst, xf, inst.x, inst.y, 0, _bt), hilt = _bh.copy(tip).addScaledVector(d, -Lpx * xf.Us);
    const spawn = +P.spawn_ms > 0 && (P.spawn_style || 'none') !== 'none' ? Math.max(0, Math.min(1, inst.age * FXK.TICK_MS / +P.spawn_ms)) : 1;
    const show = !inst.dead && !inst.hopUsed && inst.age >= 0 && inst.age < inst.life, k = spawn * Math.max(0, Math.min(1, (inst.life - inst.age) / 4));
    let cb = inst._cb;
    if (!cb) { cb = inst._cb = new EB.CardBlade({scene: this.o.scene, rgb: FXK.colorPair(inst.fx, this.lut)[0], shape: c.bs_shape, seed: ((inst.seed || 1) ^ Math.imul(l.id, 7919)) >>> 0}); this.cbl.push({cb, inst}); }
    const n = c.bs_trail > 0 ? c.bs_trail : num(P.laser_trail, 0) > 0 ? num(P.laser_trail, 0) : 14;
    cb.step({hilt, dir: d, len: Lpx * xf.Us, show, k, plane: xf.az, c, dt, n, add: moving && show});
    cb._tk = this.tickN + 1;
  }
};
// blades whose instance is gone: the blade goes, the slash runs out, then they are dropped
Runner.prototype.blade3Orphans = function () {
  const tk = ++this.tickN, dt = FXK.TICK_MS / 1000;
  this.cbl = this.cbl.filter(e => {
    if (e.cb._tk === tk) return true;
    const c = e.inst._c; let ok = false;
    try { e.cb.step({hilt: e.cb.pe || _bh.set(0, -999, 0), dir: _bd.set(0, 1, 0), len: 1, show: false, k: 0, plane: _bd, c, dt, n: 60, add: false}); ok = e.cb.live(); } catch (err) { console.error('fx3d blade3', err); }
    if (!ok) { e.cb.dispose(); if (e.inst._cb === e.cb) e.inst._cb = null; }
    return ok;
  });
};
/* Weapon swing slash (Daniel 2026-11-29: "slashing motion fx, like when a character swings their blade, a visual crescent
   or motion evidencing the swinging of a weapon which games typically use to damage targets with"). Per action
   `action_settings[a].swing3d` (SWING_DEFAULTS; FX Studio 3D section "Weapon swing slash"), Solo + Battle, game + preview.
   While the action plays frames start_frame..end_frame (-1 = to the end), the HELD 3D weapon of hand R / L / both
   (weapons3d.js: the Rig Forge 3D / modelled weapon on Weapon_<side>, its length measured from its meshes; else the
   body's own Weapon_<side> -> WeaponTip_<side> line) is read every tick. Its tip speed (m/s) at or above min_speed lays
   samples of the swing (sub-steps between ticks so a fast arc stays round); below it, the stroke ends. Each sample =
   the edge band: outer edge at along_pct of the blade (0 hilt .. 100 tip) + out_m further out along the blade, + side_m
   off the swing plane; band width (inward from the outer edge) by the tip speed THEN: w_min_m at <= spd_min .. w_max_m
   at >= spd_max (smooth), so a faster swing = a thicker crescent. Drawn from lag_ms behind the blade for trail_ms,
   tapering to its tail (eblade3d.js SwingStroke: white-hot cutting edge core_pct, colour, darker inner band shade_pct,
   alpha_pct, glow). hits: enemies the band sweeps through take damage / knockback (kb_dir swing = along the swing,
   line / facing / auto), once per enemy per action run; a defended hit (dodge, parry, blink) can land later.
   Re-tick (Daniel 2026-11-29): rehit_ms > 0 = the band can hit the same enemy again once that long has passed since its
   last hit on it (while it keeps sweeping through them); rehit_stroke = each new stroke (crescent) can hit everyone once
   more. Both off (0 / false) = once per run, as before. */
const SWING_DEFAULTS = {on: false, hand: 'R', start_frame: 0, end_frame: -1, min_speed: 4, along_pct: 100, out_m: 0, side_m: 0, lag_ms: 0, trail_ms: 170,
  w_min_m: 0.12, w_max_m: 0.85, spd_min: 6, spd_max: 30, color: '', color_l: '', core_pct: 30, alpha_pct: 90, shade_pct: 55, glow: false,
  hits: false, damage: 6, knockback: 6, kb_dir: 'swing', kb_elev_deg: 0, kb_angle_deg: 0, rehit_ms: 0, rehit_stroke: false, hide_orig: false,
  burst: 'none', burst_color: '', burst_size_pct: 100, style: 'band', depth_m: 0, line_pct: 100,
  carve: true, carve_reach_m: 0.3, carve_w_pct: 100, carve_hot_s: 1.2, carve_fade_s: 6, carve_world: true,
  persist: false, len_min_m: 0.5, len_max_m: 2.5};
/* Always on, sized by speed (Daniel 2026-12-13, Thear's ultimate: "constantly active, and adjusts by size based on speed"):
   persist on = the stroke never ends on a slow blade (min_speed is ignored) and never shrinks to nothing when the blade
   slows or stops. The crescent is measured along the tip's path instead of by time: it shows the last len_min_m (slow)
   .. len_max_m (fast) metres of the swing, and the whole crescent's width is w_min_m .. w_max_m, both by the CURRENT tip
   speed between spd_min and spd_max (smooth, eased tick to tick). A blade at rest keeps its last len_min_m of arc at the
   slow width. Lasts (trail_ms) still sets how long the slash hangs (the speed-sized length is only its least arc), and how
   fast it fades out once the frames end. Off = the timed trail as before. */
/* Ground carving (Daniel 2026-12-07: "when a character's sword slashes through the ground, it will leave the actual slash
   through the ground as a carving"; lines = "based on how many weapon swing slash fx it has active"): every stroke (the
   original and each copy, so one carving per active slash) whose edge band reaches the ground (within carve_reach_m above
   it, or through it) carves its own path there as it passes: cleave3d.js Gash, a razor-thin cut with needle ends, its edges
   white-hot -> slash colour -> ember -> cold over carve_hot_s, scorch, a line of dust; it stays carve_fade_s, then fades.
   Width by the stroke's width then (a faster swing cuts wider) x carve_w_pct. carve_world: also cut into the planet for real
   (planet.js planetCleave 'dig' kind gash -> world3d.js, World Studio 3D section Cleaves). A copy's carve: same / on / off. */
/* kb_elev_deg / kb_angle_deg (Daniel 2026-12-05, Blademaster's nodachi launcher): the hit's knockback tipped up (+) /
   down (-) from the swing / line / facing direction and turned right (+) / left about the vertical, as an effect's
   Knockback direction (kbDir). 90 = straight up: a launcher (combat.js: an upward push lifts the target into the air). */
/* Slash style (Daniel 2026-12-05: "unique kinds of slash effects ... motion fx", like Kingdom Hearts / ZZZ / Wuthering
   Waves swings): swing3d.style = how the stroke's trail is shaped and moves (slashfx3d.js STYLES: band = the plain
   crescent, layered, strands, smear, ring, fan, angular, streak, wake, curl, stepped). Same samples, same hitbox. */
const SW_CAM = new THREE.Quaternion();   // star / dot facing before the first draw(cam)
const swStyles = () => (G.SLASHFX3D && G.SLASHFX3D.STYLES) || ['band'];
/* depth_m (Daniel 2026-12-05 "let slash fx have thickness too", his pick: both): 3D thickness off the swing plane (0 =
   the flat sheet; > 0 = every part is a slab, front + back + edge walls). line_pct = weight of the thin parts (strands,
   motion lines, streaks, sparks, rims, ink outlines), 100 = as designed. Copies: their own style / depth / line weight
   (style 'same', depth_m / line_pct -1 = the original's). */
/* Burst on hit (Daniel 2026-12-04, Ronin's ice theme: "frost burst on hits"): burst 'frost' = every hit the band LANDS
   (not a defended one) bursts ice there: a white flash, faceted ice shards flung out along the swing and up (gravity,
   spin, seeded so no two alike), a frost ring on the ground under the enemy and drifting frost motes. Visual only (the
   slash's own damage is the hit). burst_color '' = the stroke's colour; burst_size_pct scales it all. */
const SWING_BURSTS = ['none', 'frost'];
/* Copies (Daniel 2026-12-02: "multiple of the same slash fx at the same time, scaled up or down on all axes and
   measurements, repositioned to play out at set locations while still matching the original's movement"). swing3d.copies
   = list; each copy replays every sample of the original stroke, moved and reshaped:
   from fighter = offset right / up / forward of the fighter (x_m, y_m, z_m, turns with it); target = the swing replayed
   with the fighter's body centre put on the target (+ the same offsets); slash = offset along the blade (x) / off the
   swing plane (y) / ahead along the swing (z), so it runs beside the original. Scaled about the weapon's grip (the
   hand): size_pct x sx / sy / sz_pct (right / up / forward of the fighter), width_pct = the band's width, length_pct = how
   long it hangs (trail_ms); turned about the grip by yaw / pitch / roll (deg). delay_ms = plays that long after the
   original. color '' = the original's colour, alpha_pct -1 = the original's, glow same / on / off. hits same (= the
   original's hits + damage) / own (own damage / knockback) / off; each copy is its own hitbox (once per enemy per run,
   the original's re-hit rules). swing3d.hide_orig = only the copies show (the hidden original neither draws nor hits). */
const SWING_COPY_DEFAULTS = {on: true, from: 'fighter', x_m: 0, y_m: 0, z_m: 1, size_pct: 100, sx_pct: 100, sy_pct: 100, sz_pct: 100,
  width_pct: 100, length_pct: 100, yaw_deg: 0, pitch_deg: 0, roll_deg: 0, delay_ms: 0, color: '', alpha_pct: -1, glow: 'same',
  hits: 'same', damage: 6, knockback: 6, style: 'same', depth_m: -1, line_pct: -1, own_frames: false, start_frame: 0, end_frame: -1, carve: 'same'};
/* A copy's own frames (Daniel 2026-12-06: "copies to have their own start-end frames"; his pick: fully independent):
   own_frames on = the copy plays while the action is on its frames start_frame..end_frame (-1 = to the end), reading the
   held blade itself, also where the original is off (outside its frames / phases) or hidden; the original's slash
   speed / width / reach settings (its phase's when one is live) still shape it. own_frames off = the original's frames
   (as before). */
/* Phases (Daniel 2026-12-05, Blademaster's ultimate: one action, three weapons): swing3d.phases = list of
   {start_frame, end_frame, + any swing setting (color, color_l, damage, knockback, kb_elev_deg ...)}. When the list is
   not empty the swing is live only inside a phase, with that phase's settings over the action's own; each phase is its
   own hitbox (every enemy can be hit once per phase). */
const SWING_PHASE_KEYS = ['color', 'color_l', 'damage', 'knockback', 'kb_dir', 'kb_elev_deg', 'kb_angle_deg', 'out_m', 'w_min_m', 'w_max_m', 'trail_ms', 'min_speed', 'len_min_m', 'len_max_m', 'alpha_pct', 'core_pct', 'glow', 'hits', 'burst', 'burst_color'];
function swingPhase(c, fr) {
  if (!c || !c.phases.length) return c;
  const i = c.phases.findIndex(p => fr >= p.start_frame && (p.end_frame < 0 || fr <= p.end_frame)); if (i < 0) return null;
  const p = c.phases[i], o = Object.assign({}, c, {_ph: i});
  for (const k of SWING_PHASE_KEYS) if (p[k] !== undefined && p[k] !== '') o[k] = typeof c[k] === 'number' ? num(p[k], c[k]) : typeof c[k] === 'boolean' ? !!p[k] : p[k];
  return o;
}
const SWING_FROM = ['fighter', 'target', 'slash'], SWING_TRI = ['same', 'on', 'off'], SWING_CHITS = ['same', 'own', 'off'];
function swingCopyCfg(s) {
  s = s || {}; const c = {};
  for (const k in SWING_COPY_DEFAULTS) { const d = SWING_COPY_DEFAULTS[k], v = s[k] === undefined ? d : s[k]; c[k] = typeof d === 'number' ? num(v, d) : v; }
  c.on = c.on !== false; if (SWING_FROM.indexOf(c.from) < 0) c.from = 'fighter'; if (SWING_TRI.indexOf(c.glow) < 0) c.glow = 'same'; if (SWING_TRI.indexOf(c.carve) < 0) c.carve = 'same'; if (SWING_CHITS.indexOf(c.hits) < 0) c.hits = 'same';
  c.color = typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '';
  if (c.style !== 'same' && swStyles().indexOf(c.style) < 0) c.style = 'same';
  c.delay_ms = Math.max(0, c.delay_ms); c.length_pct = Math.max(1, c.length_pct); c.width_pct = Math.max(0, c.width_pct);
  c.own_frames = !!c.own_frames; c.start_frame = Math.max(0, c.start_frame);
  return c;
}
/* Style traits (Daniel 2026-12-06: "configure the unique traits of each of them. ie. overshoot, whether the overshoot fx
   lines go both ways or either way, how long the overshoot is etc"): swing3d.traits = {style: {trait: value}} (slashfx3d.js
   TRAITS / traits(): each style keeps its own, missing = the style's designed default). Only the styles set are kept,
   each cleaned to its rows. A copy drawing a style reads the original's traits for it. */
function swingTraits(raw) {
  const SX = G.SLASHFX3D, out = {}; if (!raw || typeof raw !== 'object') return out;
  for (const k in raw) if (raw[k] && typeof raw[k] === 'object') out[k] = SX && SX.TRAITS && SX.TRAITS[k] ? SX.traits(k, raw) : Object.assign({}, raw[k]);
  return out;
}
const SWING_JUMP_M = 1.2;   // the hand moving more than this in one tick RELATIVE TO THE BODY = a snap, not a swing
const SWING_BLINK_M = 4;    // the body itself moving more than this in one tick = a blink / teleport (a fast leap or fall is not)
const SWING_REST_M = 0.008; // persist: a sample whose tip moved less than this replaces the last one (a blade at rest piles none up)
// the swing width at tip speed v (w_min_m .. w_max_m between spd_min .. spd_max, smoothstep)
function swingW(c, v) {
  const q = c.spd_max > c.spd_min ? Math.max(0, Math.min(1, (v - c.spd_min) / (c.spd_max - c.spd_min))) : v >= c.spd_max ? 1 : 0;
  return {q: q * q * (3 - 2 * q), w: Math.max(0, c.w_min_m + (c.w_max_m - c.w_min_m) * q * q * (3 - 2 * q))};
}
// add samples qs to stroke k (persist: a tip that has not moved replaces the last sample, so a resting blade keeps its arc)
function swingPush(k, qs) {
  let lo = k.s.length;   // returns how many samples at the end are new or changed (the hit test sweeps those)
  for (const q of qs) {
    const l = k.s[k.s.length - 1];
    if (k.c && k.c.persist && l && (l.M ? 1 : 0) === (q.M ? 1 : 0)) {
      const a = _swP1.copy(l.H).addScaledVector(l.D, l.L), b = _swP2.copy(q.H).addScaledVector(q.D, q.L);
      if (l.M) { a.sub(l.H).applyMatrix3(l.M).add(l.H2); b.sub(q.H).applyMatrix3(q.M).add(q.H2); }
      if (a.distanceTo(b) < SWING_REST_M && k.s.length > 1) { k.s[k.s.length - 1] = q; lo = Math.min(lo, k.s.length - 1); continue; }
    }
    k.s.push(q);
  }
  return k.s.length - lo;
}
const _swP1 = new THREE.Vector3(), _swP2 = new THREE.Vector3();
const SWING_HANDS = ['R', 'L', 'both'], SWING_KB = ['swing', 'line', 'facing', 'auto'];
function swingCfg(s) {
  s = s || {}; const c = {};
  for (const k in SWING_DEFAULTS) { const d = SWING_DEFAULTS[k], v = s[k] === undefined ? d : s[k]; c[k] = typeof d === 'number' ? num(v, d) : v; }
  c.on = !!c.on; c.hits = !!c.hits; c.glow = !!c.glow; c.carve = c.carve !== false; c.carve_world = c.carve_world !== false;
  c.carve_reach_m = Math.max(0, c.carve_reach_m); c.carve_w_pct = Math.max(0, c.carve_w_pct); c.carve_hot_s = Math.max(0, c.carve_hot_s); c.carve_fade_s = Math.max(0, c.carve_fade_s); c.rehit_stroke = !!c.rehit_stroke; c.rehit_ms = Math.max(0, c.rehit_ms);
  if (SWING_HANDS.indexOf(c.hand) < 0) c.hand = 'R'; if (SWING_KB.indexOf(c.kb_dir) < 0) c.kb_dir = 'swing';
  const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '';
  c.color = hex(c.color); c.color_l = hex(c.color_l);   // color_l = the left hand's own colour when hand is both (Daniel 2026-11-29; empty = color)
  c.trail_ms = Math.max(16, c.trail_ms); c.lag_ms = Math.max(0, c.lag_ms); c.hide_orig = !!c.hide_orig;
  c.persist = !!c.persist; c.len_min_m = Math.max(0, c.len_min_m); c.len_max_m = Math.max(0, c.len_max_m);
  if (swStyles().indexOf(c.style) < 0) c.style = 'band'; c.depth_m = Math.max(0, c.depth_m); c.line_pct = Math.max(0, c.line_pct);
  if (SWING_BURSTS.indexOf(c.burst) < 0) c.burst = 'none'; c.burst_color = hex(c.burst_color); c.burst_size_pct = Math.max(0, c.burst_size_pct);
  c.copies = Array.isArray(s.copies) ? s.copies.map(swingCopyCfg) : [];
  c.traits = swingTraits(s.traits);
  c.phases = Array.isArray(s.phases) ? s.phases.filter(p => p && typeof p === 'object').map(p => Object.assign({}, p, {start_frame: num(p.start_frame, 0), end_frame: num(p.end_frame, -1)})) : [];
  return c;
}
const _sw1 = new THREE.Vector3(), _sw2 = new THREE.Vector3(), _sw3 = new THREE.Vector3(), _swq = new THREE.Quaternion(), _sws = new THREE.Vector3();
const _swM = new THREE.Matrix4(), _swM2 = new THREE.Matrix4();
// a built weapon group's length along its +Y (blade tip) from its meshes; 0 = nothing loaded yet
function weaponTop(g) {
  g.updateWorldMatrix(true, true); const inv = _swM.copy(g.matrixWorld).invert(); let top = 0;
  g.traverse(o => { if (!o.isMesh || !o.geometry) return; const geo = o.geometry; if (!geo.boundingBox) geo.computeBoundingBox(); const bb = geo.boundingBox; if (!bb) return;
    const m = _swM2.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < 8; i++) { _sw1.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(m); top = Math.max(top, _sw1.y); } });
  return top;
}
// the held weapon of one hand in world space: out = {H (hilt / grip), D (unit, to the tip), L (m)} or null (none / hidden)
Runner.prototype.weaponSeg = function (side, out) {
  const ctx = this.ctx, b = ctx && ctx.bone ? ctx.bone('Weapon_' + side) : null; if (!b) return null;
  let g = null; for (const ch of b.children) if (ch.userData && ch.userData.pbw) { g = ch; break; }
  if (g) {
    if (!g.visible) return null;   // hidden (its FX copy is out, weapons3d.js pbwFxHeld)
    let top = g.userData.pbwTop; if (!(top > 0)) top = g.userData.pbwTop = weaponTop(g); if (!(top > 0.05)) return null;
    g.updateWorldMatrix(true, false); g.matrixWorld.decompose(out.H, _swq, _sws);
    out.D.set(0, 1, 0).applyQuaternion(_swq).normalize(); out.L = top * Math.abs(_sws.y); return out;
  }
  const t = ctx.bone('WeaponTip_' + side); if (!t) return null;
  b.updateWorldMatrix(true, false); t.updateWorldMatrix(true, false);
  b.getWorldPosition(out.H); t.getWorldPosition(_sw1); out.D.copy(_sw1).sub(out.H); out.L = out.D.length(); if (out.L < 0.05) return null; out.D.divideScalar(out.L); return out;
};
// a sample's edge band (outer, inner) at width factor k; a copy's sample (q.M) is then moved / reshaped about its grip
function swingBand(c, q, k, O, I) {
  O.copy(q.H).addScaledVector(q.D, q.L * c.along_pct / 100 + c.out_m).addScaledVector(q.N, c.side_m);
  I.copy(O).addScaledVector(q.D, -q.w * k);
  if (q.M) { O.sub(q.H).applyMatrix3(q.M).add(q.H2); I.sub(q.H).applyMatrix3(q.M).add(q.H2); }
  return I;
}
const _swE = new THREE.Euler(), _swR = new THREE.Matrix4(), _swB = new THREE.Matrix4(), _swS3 = new THREE.Matrix4();
const _swF = new THREE.Vector3(), _swRt = new THREE.Vector3(), _swUp = new THREE.Vector3(0, 1, 0), _swO = new THREE.Vector3();
// a copy of one original sample q (cc = the copy's settings): grip moved by its offset, the rest scaled / turned about it
function swingCopySample(q, cc, ctx, now) {
  const F = _swF.copy(ctx.facing || _swF.set(0, 0, 1)).setY(0); if (F.lengthSq() < 1e-8) F.set(0, 0, 1); F.normalize();
  const Rt = _swRt.crossVectors(_swUp, F).normalize();   // the fighter's right (the lane's L is its left)
  _swB.makeBasis(Rt, _swUp, F);
  const k = cc.size_pct / 100;
  _swE.set(cc.pitch_deg * D, cc.yaw_deg * D, cc.roll_deg * D, 'YXZ'); _swR.makeRotationFromEuler(_swE);
  _swS3.makeScale(k * cc.sx_pct / 100, k * cc.sy_pct / 100, k * cc.sz_pct / 100);
  const W = new THREE.Matrix4().copy(_swB).multiply(_swR).multiply(_swS3).multiply(_swM.copy(_swB).transpose());
  const H2 = q.H.clone();
  if (cc.from === 'slash') {
    const Sd = _swO.crossVectors(q.N, q.D); if (Sd.lengthSq() > 1e-10) Sd.normalize();
    H2.addScaledVector(q.D, cc.x_m).addScaledVector(q.N, cc.y_m).addScaledVector(Sd, cc.z_m);
  } else {
    if (cc.from === 'target' && ctx.target && ctx.target.centre) H2.sub(ctx.centre).add(ctx.target.centre);
    H2.addScaledVector(Rt, cc.x_m).addScaledVector(_swUp, cc.y_m).addScaledVector(F, cc.z_m);
  }
  const M = new THREE.Matrix3().setFromMatrix4(W);
  return {t: q.t + cc.delay_ms, H: q.H, D: q.D, L: q.L, w: q.w * cc.width_pct / 100, N: q.N, H2, M,
    V: q.V ? q.V.clone().applyMatrix3(M).normalize() : null};
}
Runner.prototype.swingStep = function (ctx) {
  const EB = G.EBLADE3D; if (!EB || !EB.SwingStroke) return;
  const TK = FXK.TICK_MS, now = (this.swT += TK), a = ctx.action;
  const as = a && this.o.fx && this.o.fx.action_settings ? this.o.fx.action_settings[a.name] : null;
  const fr = num(ctx.frame, 0), cb = as && as.swing3d && as.swing3d.on ? swingCfg(as.swing3d) : null, c = swingPhase(cb, fr);
  // the action just ended with its last stroke still closing in (hit assist); ctx.endHit (the game, hitassist.js haEnd) runs it as that action's hit, or not at all when it was cut short
  if (this.swA && (!a || a.key !== this.swKey)) {
    const L = this.swStrokes.filter(k => k.net && k.key === this.swKey), go = () => { for (const k of L) this.swingNetEnd(ctx, k, now); };
    if (L.length) { if (ctx.endHit) ctx.endHit(this.swKey, go); else go(); } this.swA = null;
  }
  if (a && a.key !== this.swKey) { this.swKey = a.key; this.swHit = new Map(); this.swA = null; if (G.HITASSIST) { const A = G.HITASSIST.of(this.o.fx, a.name); if (A.on && (A.who === 'all' || ctx.you)) this.swA = A; } }   // a new run of the action: everyone can be hit again (hitbox -> ref -> {t, k} = last hit time / stroke)
  const run = !!cb && !!a && !a.freeze, inWin = (s0, s1) => fr >= s0 && (s1 < 0 || fr <= s1);
  const live = run && !!c && inWin(c.start_frame, c.end_frame);   // the original
  // the copies: live on the original's frames, or on their own (own_frames, independent of the original)
  const cLive = cb ? cb.copies.map(cc => run && cc.on && (cc.own_frames ? inWin(cc.start_frame, cc.end_frame) : live)) : [];
  const anyLive = live || cLive.some(Boolean), sc = c || cb;   // sc = the settings the blade is read with (the live phase's, else the action's)
  const endCopy = (st, ci) => { const k = st.cp[ci]; if (k) { k.open = false; k.endT = now + k.cc.delay_ms; } delete st.cp[ci]; };
  const endOrig = st => { if (st.cur) { st.cur.open = false; st.cur.endT = now; } st.cur = null; };
  const endAll = st => { endOrig(st); for (const ci in st.cp) endCopy(st, ci); };
  const newMesh = () => { const m = this.swPool.pop() || new EB.SwingStroke(this.o.scene); m.setVisible(!!this.ctx); return m; };
  for (const side of ['R', 'L']) {
    const st = this.swS[side] || (this.swS[side] = {cur: null, cp: {}, prev: null, seg: {H: new THREE.Vector3(), D: new THREE.Vector3(), L: 0}});
    if (!st.cp) st.cp = {};
    const seg = anyLive && !ctx.gone && (sc.hand === 'both' || sc.hand === side) ? this.weaponSeg(side, st.seg) : null;
    if (!seg) { endAll(st); st.prev = null; continue; }
    const tip = _sw2.copy(seg.H).addScaledVector(seg.D, seg.L);
    const P = st.prev; st.prev = {H: seg.H.clone(), D: seg.D.clone(), L: seg.L, T: tip.clone(), C: ctx.centre.clone()};
    if (!P) continue;
    // a blink / teleport / snap (the hand jumps): the stroke ends there, never an arc across the map
    // (measured against the body, so a fast leap / fall / dash carrying the fighter never cuts the slash: Daniel 2026-12-13)
    const bodyStep = _sw1.copy(ctx.centre).sub(P.C);
    if (bodyStep.length() > SWING_BLINK_M || _sw3.copy(seg.H).sub(P.H).sub(bodyStep).length() > SWING_JUMP_M) { endAll(st); st.vS = null; continue; }
    // swing speed = the tip's speed relative to the body (a dash or knockback alone never thickens it)
    const vel = _sw3.copy(tip).sub(P.T).sub(bodyStep), v = vel.length() / (TK / 1000);
    st.vS = st.vS == null ? v : st.vS + (v - st.vS) * 0.35;   // eased speed: the persist crescent's size follows it smoothly
    if (!sc.persist && v < sc.min_speed) { endAll(st); continue; }   // too slow: this stroke ends (persist: never)
    const w = swingW(sc, v).w;
    const N = new THREE.Vector3().crossVectors(seg.D, vel); if (N.lengthSq() < 1e-10) N.set(0, 1, 0); N.normalize();
    const V = vel.lengthSq() > 1e-10 ? vel.clone().normalize() : null;
    // this tick's samples: q0 = where the blade was last tick (a new stroke starts there), then sub-steps so a fast arc stays round
    const q0 = {t: now - TK, H: P.H.clone(), D: P.D.clone(), L: P.L, w, N: N.clone(), V}, add = [];
    const ang = Math.acos(Math.max(-1, Math.min(1, P.D.dot(seg.D)))), n = Math.max(1, Math.min(8, Math.ceil(ang / (5 * D))));
    for (let i = 1; i <= n; i++) {
      const f = i / n; add.push({t: now - TK * (1 - f), H: P.H.clone().lerp(seg.H, f), D: P.D.clone().lerp(seg.D, f).normalize(), L: P.L + (seg.L - P.L) * f, w, N: N.clone(), V});
    }
    // the original (a new phase = a new stroke: its own colour / hitbox)
    if (st.cur && (!live || st.cur.c._ph !== c._ph)) endOrig(st);
    if (live) {
      let fresh = false;
      if (!st.cur) { st.cur = {id: (this.swId = (this.swId || 0) + 1), hb: c._ph != null ? 'o' + c._ph : 'o', s: [], c, side, t0: now, key: a.key, rgb: this.swingRgb(c, side), open: true, mesh: newMesh()}; this.swStrokes.push(st.cur); fresh = true; }
      else st.cur.c = c;
      st.cur.v = st.vS;
      const qs = fresh ? [q0].concat(add) : add, nq = swingPush(st.cur, qs);
      this.swingCarve(st.cur, qs, ctx);
      if (nq && c.hits && !c.hide_orig && c.damage >= 0 && ctx.enemies && ctx.enemies.length) this.swingHits(ctx, c, c, st.cur, nq, now);
    }
    // the copies: one stroke each, fed the same samples moved / reshaped (a copy added mid-stroke joins at once)
    cb.copies.forEach((cc, ci) => {
      let k = st.cp[ci];
      if (k && (!cLive[ci] || (!cc.own_frames && k.c._ph !== sc._ph))) { endCopy(st, ci); k = null; }   // a copy on the original's frames follows its phases
      if (!cLive[ci]) return;
      let fresh = false;
      if (!k) { k = st.cp[ci] = {id: (this.swId = (this.swId || 0) + 1), hb: 'c' + ci, ci, cc, s: [], pend: [], c: sc, side, t0: now, key: a.key, rgb: null, open: true, mesh: newMesh()}; this.swStrokes.push(k); fresh = true; }
      k.c = sc; k.cc = cc; k.v = st.vS;
      for (const q of fresh ? [q0].concat(add) : add) k.pend.push(swingCopySample(q, cc, ctx, now));
    });
    for (const ci in st.cp) if (!cb.copies[ci]) endCopy(st, ci);   // a copy deleted mid-stroke
  }
  // copies: samples whose delay has run join their stroke (and hit then)
  for (const k of this.swStrokes) {
    if (!k.pend || !k.pend.length) continue;
    let m = 0; const got = []; while (k.pend.length && k.pend[0].t <= now) { got.push(k.pend.shift()); m++; }
    if (m) m = swingPush(k, got);
    if (got.length) this.swingCarve(k, got, ctx);
    const cc = k.cc, kc = k.c, hc = cc.hits === 'off' ? null : cc.hits === 'own' ? {damage: cc.damage, knockback: cc.knockback, kb_dir: kc.kb_dir, kb_elev_deg: kc.kb_elev_deg, kb_angle_deg: kc.kb_angle_deg, rehit_ms: kc.rehit_ms, rehit_stroke: kc.rehit_stroke} : kc.hits ? kc : null;
    if (m && hc && hc.damage >= 0 && ctx.enemies && ctx.enemies.length) this.swingHits(ctx, kc, hc, k, m, now);
  }
  // hit assist: a stroke that ended while still closing in on an enemy in front of the fighter rescues it now
  if (this.swA && run) for (const k of this.swStrokes) if (k.net && !k.open && k.key === a.key && !(k.pend && k.pend.length)) this.swingNetEnd(ctx, k, now);
  // age, draw, drop (a styled stroke draws through slashfx3d.js and may hang on past its last sample: SLASHFX3D.EXTRA)
  const SX = G.SLASHFX3D, keep = [];
  for (const k of this.swStrokes) {
    const kc = k.c, cc = k.cc, trail = kc.trail_ms * (cc ? cc.length_pct / 100 : 1), sty0 = cc && cc.style !== 'same' ? cc.style : kc.style;
    const dep = cc && cc.depth_m >= 0 ? cc.depth_m : kc.depth_m, lw = (cc && cc.line_pct >= 0 ? cc.line_pct : kc.line_pct) / 100;
    const viaB = !!SX && (sty0 !== 'band' || dep > 0 || !!(kc.traits && kc.traits.band)), sty = viaB ? sty0 : 'band';   // the plain band with thickness / own traits goes through the builder too
    const T = SX && SX.traits ? SX.traits(sty, kc.traits) : null, extra = !SX ? 0 : SX.extraMs ? SX.extraMs(sty, T, trail) : SX.EXTRA[sty] || 0, life = kc.lag_ms + trail + extra;
    k.rgb = cc && cc.color ? FXK.hexRgb(cc.color, [255, 255, 255]) : this.swingRgb(kc, k.side);
    // persist: each sample's age is its distance back along the tip's path (synthetic), the crescent's length and width by
    // the current speed; once the frames end it slides out over trail_ms like a timed one
    const syn = kc.persist ? this.swingSyn(k, kc, cc, trail, now, life) : null;
    if (!syn) while (k.s.length && now - k.s[0].t > life) k.s.shift();
    const done = !k.open && !(k.pend && k.pend.length) && (!k.s.length || (k.endT !== undefined && now - k.endT > life));
    if (done) {
      this.swingCarveEnd(k);
      k.mesh.set({rgb: k.rgb, core: '#ffffff', coreW: 0, alpha: 0, shade: 1, glow: false}, []); k.mesh.setVisible(false); this.swPool.push(k.mesh);
      if (k.sm) { k.sm.clear(); k.sm.setVisible(false); (this.swPool2 || (this.swPool2 = [])).push(k.sm); k.sm = null; }
      continue;
    }
    const al = cc && cc.alpha_pct >= 0 ? cc.alpha_pct : kc.alpha_pct, gl = cc && cc.glow !== 'same' ? cc.glow === 'on' : kc.glow;
    const show = !!cc || !kc.hide_orig;
    if (viaB) {
      k.mesh.set({rgb: k.rgb, core: '#ffffff', coreW: 0, alpha: 0, shade: 1, glow: false}, []);
      if (!k.sm) { k.sm = (this.swPool2 && this.swPool2.pop()) || new SX.SlashMesh(this.o.scene); k.sm.setVisible(!!this.ctx); }
      k.sm.begin(gl, dep, lw);
      if (show && k.s.length) {
        const col = new THREE.Color(k.rgb[0] / 255, k.rgb[1] / 255, k.rgb[2] / 255);
        const look = {col, core: new THREE.Color(1, 1, 1), shade: col.clone().multiplyScalar(Math.max(0, kc.shade_pct) / 100), pale: col.clone().lerp(new THREE.Color(1, 1, 1), 0.55),
          ink: col.clone().multiplyScalar(0.1).add(new THREE.Color(0.02, 0.025, 0.045)), coreW: Math.max(0, Math.min(1, kc.core_pct / 100)), alpha: Math.max(0, Math.min(1, al / 100))};
        const E = [], s0 = Math.max(0, k.s.length - 220);
        for (let i = s0; i < k.s.length; i++) {
          const q = syn ? syn.q[i] : k.s[i], O = new THREE.Vector3(), I = new THREE.Vector3(); swingBand(kc, q, 1, O, I);
          const Gp = q.M ? q.H2.clone() : q.H.clone(), R = O.clone().sub(I); let w = R.length();
          if (w > 1e-5) R.divideScalar(w); else { R.copy(O).sub(Gp); const l = R.length(); if (l > 1e-5) R.divideScalar(l); else R.set(0, 1, 0); w = 0; }
          const N = q.M ? q.N.clone().applyMatrix3(q.M).normalize() : q.N;
          E.push({O, I, G: Gp, R, N, w, t: syn ? now - syn.age[i] : q.t, age: syn ? syn.age[i] : now - q.t});
        }
        try { SX.build(sty, k.sm, {E, now, cam: this._camQ || SW_CAM, endT: k.open || k.endT === undefined ? -1 : k.endT, lag: kc.lag_ms, trail, look, seed: (k.id * 7919) % 1000 + 1, T}); }
        catch (err) { console.error('slashfx3d', sty, err); }
      }
      k.sm.end(); keep.push(k); continue;
    }
    if (k.sm) { k.sm.clear(); k.sm.setVisible(false); (this.swPool2 || (this.swPool2 = [])).push(k.sm); k.sm = null; }
    const quads = [];
    if (show) for (let i = k.s.length - 1; i >= 0; i--) {
      const q = syn ? syn.q[i] : k.s[i], age = syn ? syn.age[i] : now - q.t; if (age < kc.lag_ms) continue;
      const u = Math.max(0, Math.min(1, (age - kc.lag_ms) / trail));
      const O = new THREE.Vector3(), I = new THREE.Vector3(); swingBand(kc, q, Math.pow(1 - u, 0.6), O, I); quads.push([O, I, u]);
    }
    k.mesh.set({rgb: k.rgb, core: '#ffffff', coreW: Math.max(0, Math.min(1, kc.core_pct / 100)), alpha: Math.max(0, Math.min(1, al / 100)),
      shade: Math.max(0, kc.shade_pct) / 100, glow: gl}, quads);
    keep.push(k);
  }
  this.swStrokes = keep;
  if (this.swGashes && this.swGashes.length) this.swGashes = this.swGashes.filter(g => { let ok = false; try { ok = g.tick(TK / 1000); } catch (err) { console.error('fx3d carve', err); } if (!ok) g.dispose(); return ok; });
  if (this.swBursts && this.swBursts.length) this.swBursts = this.swBursts.filter(b => { const ok = b.step(TK / 1000); if (!ok) b.dispose(); return ok; });
};
// persist (swing3d.persist): stroke k's samples as drawn = {q: samples with the crescent's current width, age: synthetic ms}.
// age = the YOUNGER of its real age and lag_ms + trail_ms x (distance back along the tip's path / the current length), + the
// time since the frames ended. So Lasts (trail_ms) still sets how long the slash hangs (Daniel 2026-12-13: "Lasts is not
// working"), and the speed-sized length only keeps it from ever shrinking below that arc when the blade slows or rests.
Runner.prototype.swingSyn = function (k, kc, cc, trail, now, life) {
  const n = k.s.length; if (!n) return {q: [], age: []};
  const v = k.v == null ? 0 : k.v, sw = swingW(kc, v), Lv = Math.max(1e-3, kc.len_min_m + (kc.len_max_m - kc.len_min_m) * sw.q);
  const wk = cc ? cc.width_pct / 100 : 1, keepL = Math.max(kc.len_min_m, kc.len_max_m, Lv) * 1.15;
  const shift = !k.open && k.endT !== undefined ? Math.max(0, now - k.endT) : 0;
  const tipOf = (q, o) => { o.copy(q.H).addScaledVector(q.D, q.L); if (q.M) o.sub(q.H).applyMatrix3(q.M).add(q.H2); return o; };
  const age = new Array(n), q = new Array(n); let arc = 0, cut = -1;
  tipOf(k.s[n - 1], _swP1);
  for (let i = n - 1; i >= 0; i--) {
    if (i < n - 1) { tipOf(k.s[i], _swP2); arc += _swP2.distanceTo(_swP1); _swP1.copy(_swP2); }
    const real = now - k.s[i].t;
    if (k.open && arc > keepL && real > life && cut < 0) cut = i;
    age[i] = Math.min(real, kc.lag_ms + trail * arc / Lv) + shift;
    q[i] = Object.assign({}, k.s[i], {w: sw.w * wk});
  }
  if (cut > 0) { k.s.splice(0, cut); age.splice(0, cut); q.splice(0, cut); }   // far past the longest crescent: dropped
  return {q, age};
};
// ground carving (swing3d.carve): the newly added samples qs of stroke k; where its edge band reaches the ground the stroke's
// own gash (cleave3d.js Gash) grows there, and (carve_world) the planet is cut along it in short chained pieces
const _swC1 = new THREE.Vector3(), _swC2 = new THREE.Vector3(), _swCP = new THREE.Vector3();
Runner.prototype.swingCarve = function (k, qs, ctx) {
  const CV = G.CLEAVE3D, kc = k.c, cc = k.cc; if (!CV || !CV.Gash || !kc || !qs.length) return;
  const on = cc && cc.carve !== 'same' ? cc.carve === 'on' : kc.carve; if (!on || (!cc && kc.hide_orig) || !(kc.carve_w_pct > 0)) { this.swingCarveEnd(k); return; }
  const gy = num(ctx.groundY, 0), reach = kc.carve_reach_m;
  for (const q of qs) {
    const O = _swC1, I = _swC2; swingBand(kc, q, 1, O, I);
    // the slash's cutting edge (outer edge, the blade's tip line) within reach of the ground carves straight under itself, so
    // the line traces the swing smoothly (through the ground too: the tip's path under it)
    if (O.y > gy + reach) { this.swingCarveEnd(k); continue; }   // above the ground: this carving ends (a later dip starts a new one)
    const P = _swCP.copy(O); P.y = gy;
    const wmax = Math.max(0.1, kc.w_max_m), hw = (0.018 + 0.045 * Math.min(1, q.w / wmax)) * kc.carve_w_pct / 100;
    if (!k.gash) {
      const rgb = cc && cc.color ? FXK.hexRgb(cc.color, [255, 255, 255]) : k.rgb || this.swingRgb(kc, k.side), col = new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
      k.gash = new CV.Gash({scene: this.o.scene, col, hot_s: kc.carve_hot_s, fade_s: kc.carve_fade_s, seed: (k.id * 7919 + (k.nG = (k.nG || 0) + 1) * 104729) >>> 0});
      k.gash.setVisible(!!this.ctx); (this.swGashes || (this.swGashes = [])).push(k.gash); k.gW = []; k.gCh = null;
    }
    if (k.gash.add(P, hw) && kc.carve_world && typeof G.planetCleave === 'function') {
      k.gW.push([P.x, P.z]); k.gHw = hw;
      if (k.gW.length >= 4) this.swingCarveDig(k, false);
    }
  }
};
Runner.prototype.swingCarveDig = function (k, last) {
  const W = k.gW; if (!W || W.length < 2 || typeof G.planetCleave !== 'function') { if (W && last) W.length = 0; return; }
  try { k.gCh = G.planetCleave('dig', {pts: W.slice(), w: k.gHw * 1.3, depth: 3, kind: 'gash', glow: false, pct: 1, chain: k.gCh}) || k.gCh; } catch (err) { console.error('fx3d carve dig', err); }
  k.gW = last ? [] : [W[W.length - 1]];   // the next piece starts where this one ended
};
Runner.prototype.swingCarveEnd = function (k) { if (!k.gash) return; this.swingCarveDig(k, true); k.gash.close(); k.gash = null; k.gCh = null; };
// a landed swing hit's burst (swing3d.burst): at = the band point that touched enemy e, V = the swing's travel
Runner.prototype.swingBurst = function (c, K, e, at, V) {
  if (c.burst !== 'frost' || !this.o.scene) return;
  const rgb = c.burst_color ? FXK.hexRgb(c.burst_color, [255, 255, 255]) : this.swingRgb(c, K.side), r = e.r || 0.45;
  const P = e.centre.clone().lerp(at, Math.min(1, r * 0.8 / Math.max(1e-4, at.distanceTo(e.centre))));   // on the body's surface toward the cut
  const gy = Number.isFinite(e.ground) ? e.ground : this.ctx && Number.isFinite(this.ctx.groundY) ? this.ctx.groundY : e.centre.y - 0.9;
  const G = e.centre.y - gy < 2.2 ? new THREE.Vector3(e.centre.x, gy + 0.03, e.centre.z) : null;   // high in the air: no ground spikes / ring
  (this.swBursts || (this.swBursts = [])).push(new FrostBurst(this.o.scene, P, V, G, rgb, c.burst_size_pct / 100));
};
/* FrostBurst (swing3d burst 'frost'): flat cel ice, ink backs, ~0.7 s. */
const _fbGeo = {};
function fbGeo(k) {
  if (_fbGeo[k]) return _fbGeo[k];
  return (_fbGeo[k] = k === 'shard' ? new THREE.OctahedronGeometry(1, 0) : k === 'ring' ? new THREE.RingGeometry(0.78, 1, 40, 1) : k === 'spike' ? new THREE.ConeGeometry(1, 1, 5, 1) : new THREE.SphereGeometry(1, 12, 8));
}
function FrostBurst(scene, P, V, G, rgb, k) {
  this.scene = scene; this.g = new THREE.Group(); this.t = 0; this.life = 0.75; this.k = k = Math.max(0.05, k);
  const col = new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255), pale = col.clone().lerp(new THREE.Color(1, 1, 1), 0.65), deep = col.clone().multiplyScalar(0.45);
  const mat = (c, o, add) => new THREE.MeshBasicMaterial({color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending});
  const ink = new THREE.MeshBasicMaterial({color: 0x05070d, side: THREE.BackSide, transparent: true, opacity: 0.9, depthWrite: false});
  const sw = V && V.lengthSq() > 1e-8 ? V.clone().normalize() : new THREE.Vector3(1, 0, 0), rnd = (a, b) => a + Math.random() * (b - a);
  this.mats = [ink];
  // flash: a white-hot star on the contact point
  this.flash = new THREE.Mesh(fbGeo('ball'), mat(0xffffff, 1, true)); this.flash.position.copy(P); this.flash.scale.setScalar(0.32 * k); this.g.add(this.flash); this.mats.push(this.flash.material);
  // shards: thrown along the swing + out + up, uneven sizes and speeds
  this.shards = []; const n = 9 + Math.floor(Math.random() * 6);
  for (let i = 0; i < n; i++) {
    const d = new THREE.Vector3(rnd(-1, 1), rnd(-0.2, 1.1), rnd(-1, 1)).normalize().addScaledVector(sw, rnd(0.3, 1.4)).normalize();
    const m = new THREE.Mesh(fbGeo('shard'), mat(i % 3 === 0 ? 0xffffff : i % 3 === 1 ? pale : col, 1));
    const o = new THREE.Mesh(fbGeo('shard'), ink); o.scale.setScalar(1.28); m.add(o);
    const len = rnd(0.12, 0.34) * k, wd = len * rnd(0.18, 0.32);
    m.scale.set(wd, len, wd); m.position.copy(P); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    this.g.add(m); this.mats.push(m.material);
    this.shards.push({m, v: d.multiplyScalar(rnd(3.5, 9) * Math.sqrt(k)), w: new THREE.Vector3(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14)), s0: m.scale.clone(), die: rnd(0.4, 0.7)});
  }
  // ice spikes: a short crown jutting out of the ground under the enemy, hangs a beat then shatters (shrinks)
  this.spikes = []; const ns = G ? 4 + Math.floor(Math.random() * 4) : 0, a0 = Math.random() * Math.PI * 2;
  for (let i = 0; i < ns; i++) {
    const a = a0 + (i / ns) * Math.PI * 2 + rnd(-0.35, 0.35), rr = rnd(0.25, 0.6) * k, h = rnd(0.35, 0.8) * k;
    const m = new THREE.Mesh(fbGeo('spike'), mat(i % 2 ? pale : col, 1)); const o = new THREE.Mesh(fbGeo('spike'), ink); o.scale.setScalar(1.2); m.add(o);
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    m.position.copy(G).addScaledVector(out, rr); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out.clone().multiplyScalar(rnd(0.25, 0.6)).setY(1).normalize());
    m.userData.h = h; m.userData.w = h * rnd(0.18, 0.28); m.scale.set(0.001, 0.001, 0.001); this.g.add(m); this.mats.push(m.material);
    this.spikes.push({m, d: rnd(0, 0.06)});
  }
  // frost ring on the ground + a faint inner disc (airborne: a ring round the contact instead, facing the swing)
  this.ring = new THREE.Mesh(fbGeo('ring'), mat(pale, 0.9)); this.g.add(this.ring); this.mats.push(this.ring.material);
  this.disc = new THREE.Mesh(fbGeo('ring'), mat(deep, 0.35)); this.g.add(this.disc); this.mats.push(this.disc.material);
  if (G) { this.ring.rotation.x = this.disc.rotation.x = -Math.PI / 2; this.ring.position.copy(G); this.disc.position.copy(G).setY(G.y - 0.005); }
  else { this.ring.position.copy(P); this.disc.position.copy(P); this.ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), sw); this.disc.quaternion.copy(this.ring.quaternion); }
  // frost motes: drift and rise slowly
  const N = 18, p = new Float32Array(N * 3); this.mv = [];
  for (let i = 0; i < N; i++) { p[i * 3] = P.x + rnd(-0.2, 0.2) * k; p[i * 3 + 1] = P.y + rnd(-0.2, 0.2) * k; p[i * 3 + 2] = P.z + rnd(-0.2, 0.2) * k; this.mv.push(new THREE.Vector3(rnd(-1, 1), rnd(0.1, 1), rnd(-1, 1)).multiplyScalar(rnd(0.4, 1.6) * k)); }
  this.pg = new THREE.BufferGeometry(); this.pg.setAttribute('position', new THREE.BufferAttribute(p, 3));
  this.pm = new THREE.PointsMaterial({color: pale, size: 0.07 * k, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending});
  this.g.add(new THREE.Points(this.pg, this.pm)); this.mats.push(this.pm);
  scene.add(this.g);
}
FrostBurst.prototype.step = function (dt) {
  const t = (this.t += dt), k = this.k;
  if (t >= this.life) return false;
  const f = Math.min(1, t / 0.09); this.flash.scale.setScalar((0.32 + 0.5 * f) * k); this.flash.material.opacity = Math.max(0, 1 - t / 0.1);
  for (const s of this.shards) {
    s.v.y -= 14 * dt; s.m.position.addScaledVector(s.v, dt); s.v.multiplyScalar(Math.pow(0.18, dt));
    s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt;
    const u = Math.max(0, Math.min(1, (t - s.die * 0.6) / (s.die * 0.4))); s.m.scale.copy(s.s0).multiplyScalar(1 - u); s.m.visible = u < 1;
  }
  for (const s of this.spikes) {   // grow 0.06 s (snap), hold, shatter (shrink) from 0.45 s
    const tt = t - s.d, g = Math.max(0, Math.min(1, tt / 0.06)), gone = Math.max(0, Math.min(1, (tt - 0.42) / 0.16)), e = g * (1 - gone);
    s.m.visible = e > 0.001; const h = s.m.userData.h, w = s.m.userData.w;
    s.m.scale.set(Math.max(1e-3, w * (1 - gone * 0.5)), Math.max(1e-3, h * e), Math.max(1e-3, w * (1 - gone * 0.5)));
    s.m.position.y = this.ring.position.y + h * e * 0.5 - 0.02;   // spikes only exist with a ground point (ring on it)
  }
  const ur = Math.min(1, t / 0.35), er = 1 - Math.pow(1 - ur, 3);
  this.ring.scale.setScalar((0.25 + 1.15 * er) * k); this.ring.material.opacity = 0.9 * (1 - ur);
  this.disc.scale.setScalar((0.2 + 0.7 * er) * k); this.disc.material.opacity = 0.35 * Math.max(0, 1 - t / this.life);
  const a = this.pg.attributes.position.array;
  for (let i = 0; i < this.mv.length; i++) { a[i * 3] += this.mv[i].x * dt; a[i * 3 + 1] += this.mv[i].y * dt; a[i * 3 + 2] += this.mv[i].z * dt; }
  this.pg.attributes.position.needsUpdate = true; this.pm.opacity = Math.max(0, 1 - t / this.life);
  return true;
};
FrostBurst.prototype.dispose = function () {
  this.scene.remove(this.g); this.pg.dispose(); this.mats.forEach(m => { try { m.dispose(); } catch (err) { console.error('fx3d frost', err); } });
};
// a stroke's colour: hand both -> the left hand's own colour (color_l, empty = color); else color; empty = the accent
Runner.prototype.swingRgb = function (c, side) {
  const pal = this.o.palette || {}, h = (c.hand === 'both' && side === 'L' && c.color_l) || c.color || pal.accent || pal.body || '#ffffff';
  return FXK.hexRgb(h, [255, 255, 255]);
};
// hits of the band swept since last tick (the last m samples of stroke K + the one before them). c = the band's settings,
// hc = damage / knockback / kb_dir / re-hit rules; each hitbox (K.hb: the original 'o', copy i 'c<i>') keeps its own hit list
/* The swing's hit test (Doodo 2026-12-12): every tick's new piece of the stroke = the quads between consecutive samples,
   tested exactly (closest point on its two triangles vs the enemy's sphere). It used to test a 4 x 3 grid of points per
   piece, sized for a ~1 m blade: a long reach (out_m, a copy's size_pct) spread those points metres apart, so a big
   slash passed through an enemy between them. The quad runs from the band's inner edge to its outer edge, or, for a
   style drawn further in toward the hilt (slashfx3d.js hitInner: fan / strands), from where that drawing starts: the
   slash hits where it is drawn. */
const _shT = new THREE.Vector3();
const _shAB = new THREE.Vector3(), _shAC = new THREE.Vector3(), _shAP = new THREE.Vector3(), _shBP = new THREE.Vector3(), _shCP = new THREE.Vector3();
// closest point to P on triangle a b c (Ericson, Real-Time Collision Detection 5.1.5) -> out
function triClosest(P, a, b, c, out) {
  const ab = _shAB.subVectors(b, a), ac = _shAC.subVectors(c, a), ap = _shAP.subVectors(P, a);
  const d1 = ab.dot(ap), d2 = ac.dot(ap); if (d1 <= 0 && d2 <= 0) return out.copy(a);
  const bp = _shBP.subVectors(P, b), d3 = ab.dot(bp), d4 = ac.dot(bp); if (d3 >= 0 && d4 <= d3) return out.copy(b);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return out.copy(a).addScaledVector(ab, d1 / (d1 - d3));
  const cp = _shCP.subVectors(P, c), d5 = ab.dot(cp), d6 = ac.dot(cp); if (d6 >= 0 && d5 <= d6) return out.copy(c);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return out.copy(a).addScaledVector(ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return out.copy(b).addScaledVector(_shT.subVectors(c, b), (d4 - d3) / ((d4 - d3) + (d5 - d6)));
  const den = 1 / (va + vb + vc); return out.copy(a).addScaledVector(ab, vb * den).addScaledVector(ac, vc * den);
}
// the hit edge of sample q: O = outer edge, I = where the hit area starts inward (band inner edge, or fi of grip -> O)
function swingHitEdge(c, q, fi, O, I) {
  swingBand(c, q, 1, O, I);
  if (fi >= 0) { const Gp = q.M ? q.H2 : q.H, Ix = _shT.copy(Gp).lerp(O, fi); if (Ix.distanceToSquared(O) > I.distanceToSquared(O)) I.copy(Ix); }
}
Runner.prototype.swingHits = function (ctx, c, hc, K, m, now) {
  const S = K.s, first = Math.max(1, S.length - m), O = new THREE.Vector3(), I = new THREE.Vector3(), O2 = new THREE.Vector3(), I2 = new THREE.Vector3(), Pp = new THREE.Vector3();
  let hm = this.swHit.get(K.hb); if (!hm) this.swHit.set(K.hb, hm = new Map());
  const V = S.length ? S[S.length - 1].V : null;
  const SX = G.SLASHFX3D, sty = K.cc && K.cc.style !== 'same' ? K.cc.style : c.style;
  const fi = SX && SX.hitInner ? SX.hitInner(sty, SX.traits ? SX.traits(sty, c.traits) : null) : -1;
  const A0 = this.swA;
  if (A0 && A0.arc_deg > 0) for (let i = first; i < S.length; i++) { swingHitEdge(c, S[i], fi, O, I); K.reach = Math.max(K.reach || 0, Math.hypot(O.x - ctx.centre.x, O.z - ctx.centre.z)); K.y0 = Math.min(K.y0 == null ? Infinity : K.y0, O.y, I.y); K.y1 = Math.max(K.y1 == null ? -Infinity : K.y1, O.y, I.y); }
  for (const e of ctx.enemies) {
    const last = hm.get(e.ref);
    if (last && !(hc.rehit_ms > 0 && now - last.t >= hc.rehit_ms) && !(hc.rehit_stroke && last.k !== K.id)) continue;
    // no assist: a ball round the body's middle. Hit assist: the whole body, feet to head, grown by grow_m, for the first hit
    // on this enemy only: re-hits and the other copies then have to touch it themselves, so the assist adds no damage
    const A = A0 && this.swingFirst(K, e.ref) ? A0 : null;
    const rr = (e.r || 0.4) + 0.08, lim = rr + (A ? A.grow_m : 0), P = _shE; let dm = Infinity;
    const hh = A ? Math.max(0, (e.h || 0.9) - (e.r || 0.4)) : 0, np = hh > 0 ? Math.min(8, Math.ceil(2 * hh / rr)) : 0;
    for (let i = first; i < S.length && dm > lim; i++) {
      swingHitEdge(c, S[i - 1], fi, O, I); swingHitEdge(c, S[i], fi, O2, I2);
      for (let j = 0; j <= np && dm > lim; j++) {
        P.copy(e.centre); if (np) P.y += hh * (2 * j / np - 1);
        for (let t = 0; t < 2 && dm > lim; t++) {
          const d = (t ? triClosest(P, I, O2, I2, Pp) : triClosest(P, I, O, O2, Pp)).distanceTo(P);
          if (d < dm) { dm = d; _shB.copy(Pp); }
        }
      }
    }
    if (!(dm <= lim)) { if (A && A.arc_deg > 0 && dm < Infinity) this.swingNet(ctx, c, hc, K, e, dm, V, now); continue; }
    this.swingLand(ctx, c, hc, K, e, _shB.clone(), V, now);
  }
};
const _shE = new THREE.Vector3(), _shB = new THREE.Vector3();
// the slash of stroke K lands on enemy e at point `at` (a defended contact does not count: it may still land later in the swing)
Runner.prototype.swingLand = function (ctx, c, hc, K, e, at, V, now) {
  const inst = this.swInst || (this.swInst = {fx: {prim: 'sprite', name: 'Swing slash', tag: 'blade', motion: {kind: 'attached'}, params: {}, battle: {}}});
  inst.fx.battle = {deals_damage: true, damage: hc.damage, knockback: hc.knockback, pierce: true, rehit_ticks: 0, armed: 1};
  inst._c = Object.assign({}, cfg3d(inst.fx), {kb_dir: hc.kb_dir === 'swing' ? 'travel' : hc.kb_dir, kb_elev_deg: +hc.kb_elev_deg || 0, kb_angle_deg: +hc.kb_angle_deg || 0});
  this.curEnemy = e; this.defended = 0; this.landed = 0; this._ebDir = V ? V.clone() : null;
  try { this.host.onHit(inst, hc.damage, 1, 0, hc.knockback); } catch (err) { console.error('fx3d swing hit', err); }
  this._ebDir = null; this.curEnemy = null;
  if (this.defended > 0 && !this.landed) return false;
  let hm = this.swHit.get(K.hb); if (!hm) this.swHit.set(K.hb, hm = new Map());
  hm.set(e.ref, {t: now, k: K.id});
  if (c.burst !== 'none') try { this.swingBurst(c, K, e, at, V); } catch (err) { console.error('fx3d swing burst', err); }
  return true;
};
/* Hit assist's whiff rescue (hitassist.js arc_deg / reach_m): an enemy in front, in reach, that the blade itself did not
   touch is hit when the slash has come in toward it and passed its closest point (or leaves / ends while still closing in).
   A blade that only moves away (a wind-up, a backswing) never rescues, so the hit always lands with the cut. Only while
   nothing of this slash has hit it, so a rescued swing deals what a clean one would, never more. */
// nothing of this slash has hit the enemy yet (this run of the action; a phase is a slash of its own)
Runner.prototype.swingFirst = function (K, ref) {
  const since = K.c && K.c._ph != null ? K.t0 : -Infinity;
  for (const m of this.swHit.values()) { const x = m.get(ref); if (x && x.t >= since) return false; }
  return true;
};
Runner.prototype.swingArc = function (ctx, K, e) {
  const A = this.swA, dx = e.centre.x - ctx.centre.x, dz = e.centre.z - ctx.centre.z, d = Math.hypot(dx, dz), r = e.r || 0.4, h = e.h || 0.9;
  if (d - r > (K.reach || 0) + A.grow_m + A.reach_m) return false;
  const up = A.grow_m + 0.2;   // height: the body (feet to head) has to be level with what the stroke covered, so a jump still clears a low cut
  if (!(e.centre.y - h <= K.y1 + up && e.centre.y + h >= K.y0 - up)) return false;
  if (d < 0.5) return true;   // standing in each other: no front or back
  const F = ctx.facing, l = Math.hypot(F.x, F.z) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (dx * F.x + dz * F.z) / (d * l)))) / D <= A.arc_deg / 2;
};
const SWING_NEAR_M = 0.1;   // the blade has to come this much closer to the enemy before a rescue counts
Runner.prototype.swingNet = function (ctx, c, hc, K, e, dm, V, now) {
  const net = K.net || (K.net = {m: new Map()}); net.c = c; net.hc = hc; net.V = V;
  let g = net.m.get(e.ref); const inA = this.swingArc(ctx, K, e);
  if (g) {
    const moved = g.p.distanceTo(e.centre), own = g.f.distanceTo(ctx.centre); g.p.copy(e.centre); g.f.copy(ctx.centre);
    if (moved > 0.5) { net.m.delete(e.ref); g = null; }   // it blinked / dashed off: it got away
    else if (!inA) {   // out of the arc: caught if the fighter's own lunge carried it past, not if the enemy got out
      if (g.ap && own > moved) this.swingLand(ctx, c, hc, K, e, g.at, V, now);
      net.m.delete(e.ref); return;
    } else if (g.ap && dm > g.d + 0.03) { if (this.swingLand(ctx, c, hc, K, e, g.at, V, now)) net.m.delete(e.ref); return; }
  }
  if (!inA) return;
  if (!g) { net.m.set(e.ref, {d: dm, hi: dm, ap: false, at: _shB.clone(), p: e.centre.clone(), f: ctx.centre.clone()}); return; }
  if (!g.ap && dm > g.hi) { g.hi = g.d = dm; g.at.copy(_shB); }   // still drawing back: measure the way in from here
  if (dm < g.d) { g.d = dm; g.at.copy(_shB); if (g.hi - dm >= SWING_NEAR_M) g.ap = true; }
};
// a stroke that ended while still closing in on an enemy: the rescue lands now
Runner.prototype.swingNetEnd = function (ctx, k, now) {
  const net = k.net; k.net = null; if (!net) return;
  for (const e of ctx.enemies || []) { const g = net.m.get(e.ref);
    if (g && g.ap && g.p.distanceTo(e.centre) <= 0.5 && this.swingFirst(k, e.ref) && this.swingArc(ctx, k, e)) this.swingLand(ctx, net.c, net.hc, k, e, g.at, net.V, now); }
};
/* Ethereal blade swarms (eblade3d.js): the first instance of a swarm effect in an action lane opens ONE 3D swarm (an
   emitter's other copies are ignored); the swarm then lives on its own clock (it outlives the 2D instance and its lane),
   places its blades, strikes and hits every tick. */
Runner.prototype.tickSwarms = function (ctx, frz) {
  const EB = G.EBLADE3D, CV = G.CLEAVE3D, FL = G.FLAME3D; const SL = G.SLASHPROP3D; if (!EB && !CV && !FL && !SL) return;
  for (const l of this.lanes) {
    this.cur = l;
    for (const inst of l.player.insts) {
      if (inst._swc) continue; inst._swc = 1;
      this.initInst(l, inst);
      if (inst._s3 === 'cleave' && CV) {   // a ground cleave (cleave3d.js): one per effect per lane, on its own clock like a swarm
        const src = inst.src || inst.fx, key = 'cv|' + String(src.id || src.name || 'cleave'), seen = l._sw || (l._sw = new Set());
        if (seen.has(key)) continue; seen.add(key);
        try { this.swarms.push(new CV.Cleave({runner: this, inst, ctx, c: inst._c, rgb: FXK.colorPair(inst.fx, this.lut)[0], palette: this.o.palette || {}, X: l.X.clone(),
          seed: ((inst.seed || 1) ^ strHash(key) ^ Math.imul(l.id, 7919)) >>> 0})); } catch (err) { console.error('cleave3d', err); }   // l.id differs per cast: no two alike
        continue;
      }
      if (inst._s3 === 'flame' && FL) {   // a black flame (flame3d.js): one per effect per lane, on its own clock, on the target
        const src = inst.src || inst.fx, key = 'am|' + String(src.id || src.name || 'flame'), seen = l._sw || (l._sw = new Set());
        if (seen.has(key)) continue; seen.add(key);
        try { this.swarms.push(new FL.Flame({runner: this, inst, ctx, c: inst._c, X: l.X.clone(), seed: ((inst.seed || 1) ^ strHash(key) ^ Math.imul(l.id, 7919)) >>> 0})); } catch (err) { console.error('flame3d', err); }
        continue;
      }
      if (inst._s3 === 'slashfx' && SL) {   // a library slash (slashprop3d.js): every firing of the effect is its own slash, on its own clock
        try { const xf = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false}; this.xform(l, inst, xf);
          this.swarms.push(new SL.Slash({runner: this, inst, ctx, lane: l, c: inst._c, rgb: FXK.colorPair(inst.fx, this.lut)[0], P: xf.P.clone(), q: xf.q.clone(), size: inst._c.size_pct / 100, X: l.X.clone().multiplyScalar(inst.facing < 0 ? -1 : 1),
            seed: ((inst.seed || 1) ^ Math.imul(l.id, 7919)) >>> 0})); } catch (err) { console.error('slashprop3d', err); }
        continue;
      }
      if (inst._s3 !== 'swarm' || !EB) continue;
      const src = inst.src || inst.fx, key = String(src.id || src.name || 'blade'), seen = l._sw || (l._sw = new Set());
      if (seen.has(key)) continue; seen.add(key);
      try {
        const xf = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false}; this.xform(l, inst, xf);
        this.swarms.push(new EB.Swarm({runner: this, inst, ctx, c: inst._c, rgb: FXK.colorPair(inst.fx, this.lut)[0], S: xf.P.clone(), X: l.X.clone(),
          seed: ((inst.seed || 1) ^ strHash(key) ^ Math.imul(l.id, 7919)) >>> 0}));
      } catch (err) { console.error('eblade3d', err); }
    }
  }
  this.cur = null;
  const dt = frz ? 0 : FXK.TICK_MS / 1000;
  // a swarm may add blades while it ticks (a Blade burst's scatter blades, hopBurst): they join after this pass
  const live = this.swarms; this.swarms = [];
  const kept = live.filter(s => { let ok = false; try { ok = s.tick(ctx, dt); } catch (err) { console.error('eblade3d tick', err); } if (!ok) s.dispose(); return ok; });
  this.swarms = kept.concat(this.swarms);
};
Runner.prototype.initInst = function (l, inst) {
  if (inst._c) return;
  const src = inst.src || inst.fx; inst._c = src._c3 || cfg3d(src); inst._r3 = is3d(inst.fx, inst._c); inst._lay = layOf(inst.fx, inst._c);
  // a 3D strike: drawn as 3D shapes (+ a card for its ink / gritty parts), hit by FX Studio's own punch / kick line
  inst._s3 = inst._r3 ? (G.SLASHPROP3D && G.SLASHPROP3D.isSlash(inst.fx, inst._c) ? 'slashfx' : '') || (G.FLAME3D && G.FLAME3D.isFlame(inst.fx, inst._c) ? 'flame' : '') || (G.CLEAVE3D && G.CLEAVE3D.isCleave(inst.fx, inst._c) ? 'cleave' : '') || (G.EBLADE3D && G.EBLADE3D.isSwarm(inst.fx, inst._c) ? 'swarm' : '') || (blade3(inst.fx, inst._c) ? 'blade3' : '') || strikeKind(inst.fx) || bladeKind(inst.fx) || gunKind(inst.fx) || hyperKind(inst.fx) : ''; if (inst._s3) { inst._r3 = false; inst._lay = inst._c.lay === 'auto' ? 'side' : inst._lay; }
  inst._pv = inst._c.pivot === 'figure' ? l.fig.slice() : [inst.x, inst.y];
  inst._sp = [inst.x, inst.y];   // its start point (rot_centre spawn)
  const an = typeof inst.fx.anchor === 'string' ? inst.fx.anchor.replace(/^3d:/, '') : '';
  const W = an && an !== 'figure' && an !== 'target' && this.ctx ? this.anchorWorld(an, new THREE.Vector3()) : null;
  inst._tgt = an === 'target';   // started ON the target: it lies where the target is, not in the fighter's plane
  inst._lat = W ? _v.copy(W).sub(l.O).dot(l.L) : inst._tgt ? num(l.tgtLat, l.figLat) : l.figLat; inst._latF = l.figLat;
  if (l.ckAt) { inst._ckAt = l.ckAt; if (!inst._tgt) inst._lat = inst._latF = 0; }   // the lane lies through that spot
  if (G.PATH3D && G.PATH3D.active(inst._c.path) && inst._s3 !== 'swarm' && inst._s3 !== 'cleave' && inst._s3 !== 'flame' && inst._s3 !== 'slashfx' && this.ctx) this.pathInit(inst, l);
};
/* ---- drawn paths (drawpath.js, Mr D 2026-12-31) ----
   An effect with fx3d.path rides the line: its own centre is put on the path point every tick (its drawing, spin, size
   and hits come with it), whatever its own movement would have done. The line's frame (forward toward the target) is
   locked when the effect spawns; 'me' / 'target' points follow them live. */
const _pf = new THREE.Vector3(), _pt = new THREE.Vector3(), _po = new THREE.Vector3(), _qp = new THREE.Quaternion(), _qy = new THREE.Quaternion();
const feetOf = c => new THREE.Vector3(c.x, c.y - ROT_C, c.z);
Runner.prototype.pathFrame = function () {
  const ctx = this.ctx, S = ctx.feet ? ctx.feet.clone() : feetOf(ctx.centre);
  return G.PATH3D.frame(S, ctx.target ? feetOf(ctx.target.centre) : null, ctx.facing);
};
Runner.prototype.pathInit = function (inst, l) {
  const P = G.PATH3D, c = P.cfg(inst._c.path), over = l && l.pover;
  inst._pc = c; inst._pfr = over && over.fr || this.pathFrame(); inst._evT = -1; inst._off = 0;
  const seed = (inst.seed | 0) >>> 0;
  inst._spread = c.spread_m > 0 ? [0, 1, 2].map(i => (hash01(seed, i + 1, 131) * 2 - 1) * c.spread_m) : [0, 0, 0];
  const dot = this.pathCurve(inst).dotFrac;
  if (over) {   // a renewed effect takes the line up where the old one was; an extra copy rides it from the start
    c.copies = 1;
    if (over.from != null) { inst._off = P.toReal(c, over.from, dot); c.delay_ms = 0; inst._evT = over.from; }
    if (over.copy) c.cks.forEach(k => { k.fx = ''; k.act = ''; k.renew = k.leave = false; });   // a copy starts nothing itself
  }
  if (!inst.cont && isFinite(inst.life)) {
    const need = Math.ceil((c.delay_ms + P.total(c, dot) + c.hold_ms - inst._off) / FXK.TICK_MS) + 1; inst.life = c.end === 'stay' ? Math.max(inst.life, need) : Math.max(1, need); }
};
// ms of the line's own clock at an age in ticks
Runner.prototype.pathMs = function (inst, age) {
  return G.PATH3D.toLine(inst._pc, age * FXK.TICK_MS - inst._pc.delay_ms + inst._off, this.pathCurve(inst).dotFrac);
};
// the line as it lies this tick, and where the effect is on it at an age in ticks (fractions allowed)
Runner.prototype.pathCurve = function (inst) {
  if (inst._cvS !== this.stamp) {
    const ctx = this.ctx, fr = inst._pfr;
    const me = ctx.feet ? [ctx.feet.x, ctx.feet.y, ctx.feet.z] : fr.S;
    const tl = ctx.target ? [ctx.target.centre.x, ctx.target.centre.y - ROT_C, ctx.target.centre.z] : fr.T;
    inst._cv = G.PATH3D.build(inst._pc, fr, me, tl); inst._cvS = this.stamp;
  }
  return inst._cv;
};
Runner.prototype.pathAt = function (inst, age, out) {
  const cv = this.pathCurve(inst), p = cv.at(G.PATH3D.frac(inst._pc, this.pathMs(inst, age)));
  return out.set(p[0] + inst._spread[0], p[1] + inst._spread[1], p[2] + inst._spread[2]);
};
Runner.prototype.pathTan = function (inst, out) {
  const cv = this.pathCurve(inst), t = cv.tan(G.PATH3D.frac(inst._pc, this.pathMs(inst, inst._pAge != null ? inst._pAge : inst.age)));
  return out.set(t[0], t[1], t[2]);
};
// inside xform: the effect's centre becomes its pivot, the pivot goes to the path point; face = turned along the line
Runner.prototype.pathPlace = function (l, inst, out) {
  const c = inst._pc, C = rotCentre(l, inst, {rot_centre: 'middle'}), o = inst._c.offset;
  inst._pv = [C[0], C[1]];
  this.pathAt(inst, inst._pAge != null ? inst._pAge : inst.age, out.P).addScaledVector(l.X, o[0]).addScaledVector(l.Y, o[1]).addScaledVector(l.L, o[2]);
  if (!c.face || out.bill || inst._lay === 'ground') return;
  const t = this.pathTan(inst, _pt), f = _pf.copy(l.X).multiplyScalar(inst.facing < 0 ? -1 : 1).setY(0).normalize();
  const h = Math.hypot(t.x, t.z);
  if (h > 0.05) inst._yaw = Math.atan2(f.z * t.x - f.x * t.z, f.x * t.x + f.z * t.z);
  // a thrown / aimed effect's drawing already points along its own heading in the plane: level that first, so its nose
  // follows the line and not the line plus that angle
  const vx = +inst.vx || 0, vy = +inst.vy || 0;
  if (vx * vx + vy * vy > 0.25) inst._head = new THREE.Vector3().addScaledVector(l.X, vx).addScaledVector(l.Y, -vy).normalize();
  if (inst._head) out.q.premultiply(_qp.setFromUnitVectors(inst._head, f));
  _qy.setFromAxisAngle(UPV, inst._yaw || 0);
  _po.copy(f).applyQuaternion(_qy);   // the level way it now faces
  _qp.setFromAxisAngle(_po.cross(UPV).normalize(), Math.atan2(t.y, h));
  out.q.premultiply(_qy).premultiply(_qp);
};
// checkpoints that start something: on an effect's own path, and on the body's drawn path (the Runner runs both, so the
// studio preview and the game agree). Fired once per lane.
Runner.prototype.pathStep = function (l, hold) {
  const P = G.PATH3D; if (!P || hold) return;
  const once = key => { const m = l._ck || (l._ck = new Set()); if (m.has(key)) return false; m.add(key); return true; };
  for (const inst of l.player.insts) {
    const sc = (inst.src || inst.fx)._c3; if (l.ckAt || (sc && sc.path)) this.initInst(l, inst);
    if (!inst._pc) continue;
    const c = inst._pc, now = this.pathMs(inst, inst.age), src = inst.src || inst.fx;
    // once per emission, not per instance or lane: a count of 3 is one emission, and a flying one changes lanes
    const em = l.cast + '|' + fxId(src) + '|' + (inst.t0 || 0) + '|' + Math.round(inst._off || 0) + (inst._ckAt ? '|' + inst._ckAt.toArray().map(v => v.toFixed(2)) : ''), done = this.ckDone || (this.ckDone = new Set());
    const first = key => { if (done.has(em + key)) return false; if (done.size > 2000) done.clear(); done.add(em + key); return true; };
    // copies: one more every gap_ms, each riding the same line
    if (c.copies > 1 && first('|copies')) for (let i = 1; i < c.copies; i++) this.pathCopy(l, src, {copy: true, fr: inst._pfr}, Math.round(i * c.gap_ms / FXK.TICK_MS));
    for (const k of P.fired(c, inst._evT, now)) {
      if (first('|' + c.cks.indexOf(k))) {
        const p = this.pathCurve(inst).at(k.s), at = new THREE.Vector3(p[0], p[1], p[2]);
        if (k.leave) this.pathLeave(l, src, at);
        if (k.renew) this.pathCopy(l, src, {from: k.t, fr: inst._pfr});
        this.pathFire(l, k, at);
      }
      if (k.renew) { inst.life = inst.age; inst.dead = true; break; }   // every one of the old emission ends here
    }
    inst._evT = Math.max(inst._evT, now);
  }
  if (!l.active || l.fire || l.shot) return;
  const as = ((this.o.fx || {}).action_settings || {})[l.name], m = as && as.move3d;
  if (!m || !m.enabled || m.path !== 'drawn' || m.frame === 'self' || !P.active(m.draw)) return;
  if (!l._bp) { const c = P.cfg(m.draw); l._bp = {c, fr: this.pathFrame(), t: -1, t0: Math.max(0, num(m.from_frame, 0)) * l.frameMs + c.delay_ms}; }
  const b = l._bp, ctx = this.ctx, now = P.toLine(b.c, l.t * FXK.TICK_MS - b.t0, P.build(b.c, b.fr).dotFrac);
  for (const k of P.fired(b.c, b.t, now)) if (once('body|' + b.c.cks.indexOf(k))) {
    const tl = ctx.target ? [ctx.target.centre.x, ctx.target.centre.y - ROT_C, ctx.target.centre.z] : null;
    const p = P.build(b.c, b.fr, b.fr.S, tl).at(k.s); this.pathFire(l, k, new THREE.Vector3(p[0], p[1] + ROT_C, p[2])); }
  b.t = Math.max(b.t, now);
};
// ck.fx = an effect of this action starts where the checkpoint is; ck.act = another action begins (the game, o.onPathAct)
// the effect again, riding the line (renew / copies); it starts on this tick
Runner.prototype.pathCopy = function (l, src, over, wait) {
  const e = Object.assign({}, src, {start_frame: 0, end_frame: src.end_frame < 0 ? -1 : Math.max(0, src.end_frame - Math.max(0, src.start_frame))});
  e._c3 = src._c3;
  this.lanes.push(Object.assign({}, l, {O: l.O.clone(), X: l.X.clone(), Y: l.Y.clone(), L: l.L.clone(), id: ++this.laneId, key: l.key + '~cp', active: false, fire: [e], player: new FXK.Player(), t: 0, pover: over, wait: wait || 0, follow: false, _ck: null, _bp: null, _sw: null}));
};
// a copy that stays at the checkpoint and plays out there, off the line
Runner.prototype.pathLeave = function (l, src, at) {
  if ((l.depth || 0) >= 4) return;
  const e = Object.assign({}, src, {start_frame: 0, end_frame: src.end_frame < 0 ? -1 : Math.max(0, src.end_frame - Math.max(0, src.start_frame))});
  e._c3 = Object.assign({}, src._c3, {path: null});
  this.lanes.push(this.spotLane(l, e, at));
};
Runner.prototype.pathFire = function (l, k, at) {
  if (k.act && this.o.onPathAct) this.o.onPathAct(k.act);
  const src = k.fx && (this.held[l.name] || {})[k.fx]; if (!src || (l.depth || 0) >= 4) return;   // depth: no endless chain
  const e = Object.assign({}, src, {start_frame: 0, end_frame: src.end_frame < 0 ? -1 : Math.max(0, src.end_frame - Math.max(0, src.start_frame))});
  e._c3 = src._c3;
  this.lanes.push(this.spotLane(l, e, at));
};
// a lane standing on a spot of a drawn path, facing the target, that fires one effect
Runner.prototype.spotLane = function (l, e, at) {
  const O = at.clone(), X = new THREE.Vector3(); if (this.ctx.target) X.copy(this.ctx.target.centre).sub(O).setY(0);
  if (X.lengthSq() < 0.04) X.copy(l.X); X.normalize();
  return {id: ++this.laneId, key: l.key + '~ck', name: l.name, active: false, fire: [e], ckAt: at, player: new FXK.Player(), t: 0,
    frames: l.frames, frameMs: l.frameMs, O, X, Y: l.Y.clone(), L: new THREE.Vector3().crossVectors(X, l.Y).normalize(), groundY: l.groundY, follow: false, cast: l.cast,
    noAim: true, depth: (l.depth || 0) + 1, fig: [0, 0], figLat: 0, target: [40, 0], tgtLat: 0, facing: 1};
};
/* How far out of the lane's plane a body-bound (attached / orbit / weapon) effect lies NOW. The 2D runtime moves it
   inside the plane every tick (anchorPos), but the out-of-plane part used to be locked where it spawned, so an effect
   attached to a hand / foot / blade stayed put whenever the limb moved sideways or the body turned (Daniel 2026-11-26:
   "when I attach fx to any body part it just stays in the same place"). It now reads the anchor's live 3D point each
   tick (figure = the body centre, target = the target, a 2D-only anchor = the body's sideways move since spawn). */
Runner.prototype.boundLat = function (l, inst) {
  if (inst._blT === l.t) return inst._bl;
  if (l.ckAt && String(inst.fx.anchor).replace(/^3d:/, '') !== 'target') return 0;
  const an = typeof inst.fx.anchor === 'string' ? inst.fx.anchor.replace(/^3d:/, '') : '';
  let lat;
  if (an === 'target') lat = num(l.tgtLat, inst._lat);
  else if (!an || an === 'figure') lat = l.figLat;
  else {
    const W = an.indexOf('set:') === 0 || !this.ctx ? null : this.anchorWorld(an, _bl3);
    lat = W ? _bl2.copy(W).sub(l.O).dot(l.L) : inst._lat + l.figLat - inst._latF;
  }
  if (inst._c.pivot === 'figure') inst._pv = l.fig.slice();   // the turn pivot rides the body too
  inst._blT = l.t; inst._bl = lat; return lat;
};
// where an instance's card lies: pivot (world), turn, metres per 2D px
Runner.prototype.xform = function (l, inst, out) {
  const c = inst._c, lay = inst._lay, Us = U * c.size_pct / 100;
  // a homing effect steers in the lane's own 2D frame (FXK moveInst), so its card is sized / tilted about its OWN point
  // now (2026-12-11): sized / tilted about where it spawned, its whole flight path was shrunk and turned with it and it
  // homed onto a spot beside / above the target (Blademaster's air crescents: size 54 %, tilt 54 deg = circled 2 m
  // round a point 5 m over the target's head, never hit)
  if (c.pivot !== 'figure' && inst.fx.motion && inst.fx.motion.kind === 'homing') { inst._pv[0] = inst.x; inst._pv[1] = inst.y; }
  const lat = FXK.bodyBound(inst) ? this.boundLat(l, inst) : inst._lat;
  const P = out.P.copy(l.O).addScaledVector(l.X, inst._pv[0] * U).addScaledVector(l.Y, -inst._pv[1] * U).addScaledVector(l.L, lat);
  if (lay === 'ground') P.y = l.groundY + 0.03;
  P.addScaledVector(l.X, c.offset[0]).addScaledVector(l.Y, c.offset[1]).addScaledVector(l.L, c.offset[2]);
  const roll = (lay === 'flat' || lay === 'ground' ? 90 : 0) + c.tilt_deg;
  out.q.setFromAxisAngle(l.Y, c.yaw_deg * D).multiply(_qa.setFromAxisAngle(l.L, c.pitch_deg * D)).multiply(_q.setFromAxisAngle(l.X, roll * D));
  out.Us = Us; out.bill = lay === 'billboard'; out.rb = 0;
  if (inst._pc) this.pathPlace(l, inst, out);
  if (c._rot) this.rotate(l, inst, out);
  return out;
};
/* Spin & turn (see ROT_AXES): the effect's 2D frame turns by R about a local axis through its centre C, so every frame
   point p maps to P + q (C + R (p - C)) = [P + q C - q R C] + (q R) p: P and q are rewritten and everything that places
   or hit-tests through xform / axes / w3 (card, 3D shapes, hits) turns with it. A billboard only turns in the screen:
   out.rb (radians) + out.rc (centre, 2D) are read by draw / hurtFor. */
const _rv = new THREE.Vector3(), _rw = new THREE.Vector3(), _rx = new THREE.Vector3(), _rq = new THREE.Quaternion();
function rotEase(k, u) { u = Math.max(0, Math.min(1, u)); return k === 'linear' ? u : k === 'in' ? u * u * u : k === 'out' ? 1 - Math.pow(1 - u, 3) : u * u * (3 - 2 * u); }
// degrees turned at the instance's age (spin integrated tick by tick so ramps / stops / wobble add up; cached, rewinds recount)
function rotDeg(inst, c) {
  const age = Math.max(0, inst.age | 0), TK = FXK.TICK_MS || 16, seed = ((inst.seed | 0) >>> 0) ^ 0x5bd1e995;
  let a = 0;
  if (c.spin_deg_s) {
    if (inst._rsT == null || age < inst._rsT) { inst._rsT = 0; inst._rsA = 0; }
    const h = k => hash01(seed, k, 71), dir = c.spin_dir === 'ccw' ? -1 : c.spin_dir === 'random' ? (h(1) < 0.5 ? -1 : 1) : 1;
    const w = c.spin_deg_s * dir * (1 + (h(2) * 2 - 1) * c.spin_jit_pct / 100) * TK / 1000;
    const f1 = 0.6 + 1.6 * h(3), f2 = 2.3 + 3.1 * h(4), p1 = 6.283 * h(5), p2 = 6.283 * h(6), wob = c.spin_wobble_pct / 100;
    const life = isFinite(inst.life) && inst.life > 0 ? inst.life : Infinity, ramp = c.spin_ramp_ms / TK, stop = c.spin_stop_ms / TK;
    for (let t = inst._rsT; t < age; t++) {
      let f = ramp > 0 ? Math.min(1, (t + 0.5) / ramp) : 1;
      if (stop > 0 && life < Infinity) f = Math.min(f, Math.max(0, (life - t - 0.5) / stop));
      if (wob) { const s = t * TK / 1000; f *= Math.max(0, 1 + wob * (0.62 * Math.sin(6.283 * f1 * s + p1) + 0.38 * Math.sin(6.283 * f2 * s + p2))); }
      inst._rsA += w * f;
    }
    inst._rsT = age; a += inst._rsA;
  }
  if (c.turn_from_deg || c.turn_to_deg) {
    const T = c.turn_ms > 0 ? c.turn_ms / TK : Math.max(1, isFinite(inst.life) ? inst.life : 60);
    a += c.turn_from_deg + (c.turn_to_deg - c.turn_from_deg) * rotEase(c.turn_ease, age / T);
  }
  return a;
}
// the 2D point an instance turns about (rot_centre), before rot_off
function rotCentre(l, inst, c) {
  if (c.rot_centre === 'figure') return l.fig;
  if (c.rot_centre === 'spawn') return inst._sp || inst._pv;
  return inst.x2 != null && isFinite(inst.x2) ? [(inst.x + inst.x2) / 2, (inst.y + inst.y2) / 2] : [inst.x, inst.y];
}
Runner.prototype.rotate = function (l, inst, out) {
  const c = inst._c, deg = rotDeg(inst, c); if (!deg) return;
  const C = rotCentre(l, inst, c), Us = out.Us, cx = C[0] + c.rot_off[0] / Us, cy = C[1] - c.rot_off[1] / Us;
  if (out.bill) { out.rb = deg * D; out.rc = [cx, cy]; return; }
  let ax;
  if (c.rot_axis === 'up') ax = l.Y; else if (c.rot_axis === 'aim') ax = l.X; else if (c.rot_axis === 'facing') ax = l.L;
  else {   // tumble: a seeded tilted axis per copy
    const seed = ((inst.seed | 0) >>> 0) ^ 0x2f6b, u = hash01(seed, 1, 73) * 2 - 1, th = hash01(seed, 2, 73) * 6.283, r = Math.sqrt(1 - u * u);
    ax = _rx.set(0, 0, 0).addScaledVector(l.X, r * Math.cos(th)).addScaledVector(l.Y, r * Math.sin(th)).addScaledVector(l.L, u).normalize();
  }
  const vc = _rv.set(0, 0, 0).addScaledVector(l.X, (cx - inst._pv[0]) * Us).addScaledVector(l.Y, -(cy - inst._pv[1]) * Us).addScaledVector(l.L, c.rot_off[2]);
  _rq.setFromAxisAngle(ax, deg * D);
  _rw.copy(vc).applyQuaternion(_rq).sub(vc).applyQuaternion(out.q);   // q R C - q C
  out.P.sub(_rw); out.q.multiply(_rq);
};
// an enemy body in an instance's plane: its 2D hurt circle, or null (too far from the plane)
Runner.prototype.hurtFor = function (l, inst, e, xf) {
  this.xform(l, inst, xf);
  const d = _w.copy(e.centre).sub(xf.P);
  if (!xf.bill) d.applyQuaternion(_q.copy(xf.q).invert());
  const n = Math.abs(d.dot(l.L)), tol = (xf.bill ? inst._c.depth_m * 2 : inst._c.depth_m) + (e.r || 0.4);
  if (n > tol) return null;
  let x = inst._pv[0] + d.dot(l.X) / xf.Us, y = inst._pv[1] - d.dot(l.Y) / xf.Us;
  if (xf.bill && xf.rb) {   // a spinning billboard: back into its turned drawing (the inverse of draw's screen turn)
    const sx = l.X.dot(_cr) < 0 ? -1 : 1, cs = Math.cos(xf.rb), sn = Math.sin(xf.rb) * sx, X = x - xf.rc[0], Y = y - xf.rc[1];
    x = xf.rc[0] + cs * X - sn * Y; y = xf.rc[1] + sn * X + cs * Y;
  }
  return {x, y, r: HURT * U / xf.Us};
};
/* One hit test against this.curEnemy / this.hurtNow; st = that enemy's own hit count for the instance (null for a
   particle chunk: the chunk keeps its own). A contact the target DEFENDS (dodge i-frames, a parry window, a blink:
   the game's onHit returns the ticks it still lasts) no longer uses the effect up (Daniel 2026-11-26, "FX phasing
   through the target"): its hit count, life and lodging go back as they were and it is not tested on that enemy again
   until the defence is over, so it can still land. Returns true when a hit landed. */
Runner.prototype.tryHit = function (inst, st) {
  if (st && inst.age < (st.wait == null ? -1e9 : st.wait)) return false;
  const sv = st ? [inst.hits, inst.lastHit, inst.ringHits] : null;
  if (st) { inst.hits = st.hits; inst.lastHit = st.lastHit; inst.ringHits = st.ringHits; }
  const parts = inst.parts, k = {age: inst.age, life: inst.life, dead: inst.dead, lodge: inst.lodge, hits: inst.hits, lastHit: inst.lastHit,
    rh: Object.assign({}, inst.ringHits), pq: parts ? parts.map(q => [q.hits, q.lastHit]) : null};
  this.defended = 0; this.landed = 0;
  try { FXK.resolveHits(inst, this.host, 1); } catch (err) { console.error('fx3d hit', err); }
  const back = this.defended > 0 && !this.landed;
  if (back) {
    inst.age = k.age; inst.life = k.life; inst.dead = k.dead; inst.lodge = k.lodge; inst.hits = k.hits; inst.lastHit = k.lastHit; inst.ringHits = k.rh;
    if (parts) { inst.parts = parts; parts.forEach((q, i) => { q.hits = k.pq[i][0]; q.lastHit = k.pq[i][1]; q._wait = inst.age + this.defended; }); }
    if (st) st.wait = inst.age + this.defended;
  }
  if (st) { st.hits = inst.hits; st.lastHit = inst.lastHit; st.ringHits = inst.ringHits; inst.hits = sv[0]; inst.lastHit = sv[1]; inst.ringHits = sv[2]; }
  return this.landed > 0;
};
// particles: each chunk on its own (hurt(q) = its hurt circle or null), so one defended chunk never undoes another's hit
Runner.prototype.partHits = function (inst, hurt) {
  const keep = [], all = inst.parts || [];
  for (const q of all) {
    if (q._wait != null && inst.age < q._wait) { keep.push(q); continue; }
    const h = hurt(q); if (!h) { keep.push(q); continue; }
    inst.parts = [q]; this.hurtNow = h; this.tryHit(inst, null);
    if (inst.parts.length) keep.push(q);
  }
  inst.parts = keep;
};
// Fast free effects (a homing punch flies 150-200 px a tick, the hurt circle is 32 across): also tested at points
// along this tick's path, so nothing skips over a body between two ticks.
const SWEEP_PRIMS = {sprite: 1, glow: 1, technique: 1};
Runner.prototype.sweep = function (inst) {
  const px = inst._sx, py = inst._sy; inst._sx = inst.x; inst._sy = inst.y;
  if (px == null || inst.age < 1 || !SWEEP_PRIMS[inst.fx.prim] || FXK.bodyBound(inst)) return null;
  const m = Math.hypot(inst.x - px, inst.y - py), r = HURT * 0.8; if (m <= r || m > 4000) return null;
  const n = Math.min(24, Math.ceil(m / r)), out = [];
  for (let i = 1; i < n; i++) out.push([px + (inst.x - px) * i / n, py + (inst.y - py) * i / n]);
  return out;
};
Runner.prototype.hits = function (l, ctx) {
  const en = ctx.enemies || []; if (!en.length) return;
  const xf = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false};
  this.curXf = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false};   // kbDir's own (travel)
  for (const inst of l.player.insts.slice()) {
    const b = inst.fx.battle; if (!b || !b.deals_damage || inst.dead) continue;
    this.initInst(l, inst); if (inst._s3 === 'swarm' || inst._s3 === 'cleave' || inst._s3 === 'flame' || inst._s3 === 'slashfx') continue;   // the swarm's own blades / the cleave's own parts hit (eblade3d.js / cleave3d.js)
    if (inst._pc) { this.hitsPath(l, inst, en, xf); continue; }
    const path = this.sweep(inst), x1 = inst.x, y1 = inst.y, over = inst.age >= inst.life;
    if (path) path.push([x1, y1]);
    let ended = false;
    for (const p of path || [[x1, y1]]) {
      inst.x = p[0]; inst.y = p[1];
      if (inst._r3 || inst._s3 === 'blade3') this.hits3d(l, inst, en, xf); else this.hitsCard(l, inst, en, xf);
      if (inst.dead || (!over && inst.age >= inst.life)) { ended = true; break; }   // it landed and ends there (non-piercing)
    }
    if (!ended) { inst.x = x1; inst.y = y1; }
  }
  this.hurtNow = null; this.curEnemy = null;
};
// an effect on a drawn path is tested along the line since the last tick (every 0.25 m), so a fast stroke or a corner
// can't skip past a body
Runner.prototype.hitsPath = function (l, inst, en, xf) {
  const a = this.pathAt(inst, inst.age - 1, _pt), d = a.distanceTo(this.pathAt(inst, inst.age, _po));
  const n = inst.age < 1 ? 1 : Math.max(1, Math.min(32, Math.ceil(d / 0.25))), age = inst.age, over = age >= inst.life;
  for (let i = 1; i <= n && !inst.dead; i++) {
    inst._pAge = age - 1 + i / n;
    if (inst._r3 || inst._s3 === 'blade3') this.hits3d(l, inst, en, xf); else this.hitsCard(l, inst, en, xf);
    if (!over && inst.age >= inst.life) break;
  }
  delete inst._pAge;
};
Runner.prototype.hitsCard = function (l, inst, en, xf) {
  const hb = inst._hb || (inst._hb = new Map());
  for (const e of en) {
    const h = this.hurtFor(l, inst, e, xf); if (!h) continue;
    this.curEnemy = e;
    if (inst.fx.prim === 'particles') { this.partHits(inst, () => h); if (inst.dead) break; continue; }
    let s = hb.get(e.ref); if (!s) { s = {hits: 0, lastHit: -1e9, ringHits: {}}; hb.set(e.ref, s); }
    this.hurtNow = h; this.tryHit(inst, s);
    if (inst.dead) break;
  }
  this.hurtNow = null; this.curEnemy = null;
};
// The plane axes of an instance (after xform): along (2D x), up (2D -y), out of the plane.
Runner.prototype.axes = function (l, xf) {
  xf.ax = (xf.ax || new THREE.Vector3()).copy(l.X).applyQuaternion(xf.q); xf.ay = (xf.ay || new THREE.Vector3()).copy(l.Y).applyQuaternion(xf.q);
  xf.az = (xf.az || new THREE.Vector3()).copy(l.L).applyQuaternion(xf.q); return xf;
};
// 2D frame point (+ px out of the plane) -> world
Runner.prototype.w3 = function (inst, xf, x, y, z, out) {
  return out.copy(xf.P).addScaledVector(xf.ax, (x - inst._pv[0]) * xf.Us).addScaledVector(xf.ay, -(y - inst._pv[1]) * xf.Us).addScaledVector(xf.az, ((z || 0) + (inst._z3 || 0)) * xf.Us);   // _z3 = a 3D blade's bow
};
// The 2D point of the shape an enemy at (ex, ey) is measured from (null = nothing to hit now).
Runner.prototype.shapePoint = function (inst, ex, ey) {
  const p = inst.fx.prim;
  if (p === 'beam') { const b = FXK.beamSegs(inst, this.host, 1); if (!b) return null; return nearOnLine(b.segs.length > 1 && !(inst.fx.params.jitter > 0) ? [[b.tx, b.ty], [b.hx, b.hy]] : b.segs.reduce((a, q) => a.concat([[q[0], q[1]], [q[2], q[3]]]), []), ex, ey); }
  if (p === 'ribbon') { const h = inst.hist || []; return h.length ? nearOnLine(h, ex, ey) : null; }
  return [inst.x, inst.y];
};
// 3D hits: the enemy's distance off the plane (n) is folded into its 2D offset from the nearest point of the shape, so
// FX Studio's own 2D test measures the true 3D distance (exact for spheres round a point and tubes round a line).
Runner.prototype.hits3d = function (l, inst, en, xf) {
  this.xform(l, inst, xf); this.axes(l, xf);
  const hb = inst._hb || (inst._hb = new Map()), r = HURT * U / xf.Us;
  const fold = (S, ex, ey, nn) => { let dx = ex - S[0], dy = ey - S[1], d = Math.hypot(dx, dy); if (d < 1e-6) { dx = 0; dy = -1; d = 1; }
    const D3 = Math.hypot(d, nn); return {x: S[0] + dx / d * D3, y: S[1] + dy / d * D3, r}; };
  for (const e of en) {
    const dv = _d.copy(e.centre).sub(xf.P), ex = inst._pv[0] + dv.dot(xf.ax) / xf.Us, ey = inst._pv[1] - dv.dot(xf.ay) / xf.Us, nn = dv.dot(xf.az) / xf.Us - (inst._z3 || 0);
    this.curEnemy = e;
    if (inst.fx.prim === 'particles') {   // each chunk is out of the plane by its own spread
      this.partHits(inst, q => fold([q.x, q.y], ex, ey, nn - (q._lv || 0) * (q.age || 0)));
      continue;
    }
    if (Math.abs(nn) > 4000) continue;
    const S = this.shapePoint(inst, ex, ey); if (!S) continue;
    let st = hb.get(e.ref); if (!st) { st = {hits: 0, lastHit: -1e9, ringHits: {}}; hb.set(e.ref, st); }
    this.hurtNow = fold(S, ex, ey, nn); this.tryHit(inst, st);
    if (inst.dead) break;
  }
  this.hurtNow = null; this.curEnemy = null;
};
/* ---- drawing the 3D shapes ---- */
Runner.prototype.toon = function (kind, sides) {
  const key = kind + sides; let t = this.toons.find(x => !x.used && x.key === key);
  if (!t) { t = makeToon(this.o.scene, kind, sides); this.toons.push(t); }
  t.used = true; t.m.visible = t.h.visible = true; return t;
};
// colour / look onto a shape; rgb = [r, g, b] 0..255, alpha 0..1, ink = metres (0 = none)
Runner.prototype.paint = function (t, c, rgb, alpha, ink) {
  const L = this.partLook(t, rgb, alpha, ink, c.toon_ink_m); let coreT = -1, add = false;   // the part's own look (null = untouched)
  if (L) { rgb = L[0]; alpha = L[1]; coreT = L[2]; if (L[3] != null) ink = L[3]; add = L[4]; }
  const a = Math.max(0, Math.min(1, alpha * c.toon_alpha_pct / 100));
  [t.m, t.h].forEach(x => { const u = x.material.uniforms;
    rgb01(rgb, u.uCol.value); u.uShade.value.copy(u.uCol.value).multiplyScalar(Math.max(0, c.toon_shade_pct) / 100);
    u.uCore.value.set(c.toon_core); u.uBands.value = c.toon_bands; u.uCoreT.value = coreT >= 0 ? coreT : Math.max(0, Math.min(0.95, c.toon_core_pct / 100)); u.uAlpha.value = a;
    x.material.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
  });
  const ik = ink == null ? c.toon_ink_m : ink;
  // the colour pass draws first and keeps its depth when there is an ink outline, so the ink shell (drawn after) only
  // shows round the silhouette; a see-through shape with no ink (impact shell) never hides what is behind it
  t.m.material.depthWrite = !add && (a > 0.97 || ik > 0);
  t.h.material.uniforms.uInflate.value = Math.max(0, ik); t.h.visible = ik > 0 && a > 0.02; t.m.visible = a > 0.005;
  return t;
};
Runner.prototype.sphere = function (c, P, r, rgb, alpha, ink, scl) {
  const t = this.paint(this.toon('sph', c.toon_sides), c, rgb, alpha, ink);
  [t.m, t.h].forEach(x => { x.position.copy(P); x.quaternion.identity(); x.scale.set(r, r, r); x.material.uniforms.uTaper.value = 0; });
  if (scl) [t.m, t.h].forEach(x => { x.quaternion.copy(scl.q); x.scale.set(r * scl.x, r * scl.y, r * scl.z); });
  return t;
};
// tapered tube from A (radius r0) to B (radius r1)
Runner.prototype.tube = function (c, A, B, r0, r1, rgb, alpha, ink) {
  const L = _b.copy(B).sub(A).length(); if (L < 1e-4) return null;
  const t = this.paint(this.toon('tube', c.toon_sides), c, rgb, alpha, ink);
  _a.copy(_b).divideScalar(L); _q.setFromUnitVectors(UPV, _a);
  [t.m, t.h].forEach(x => { x.position.copy(A).addScaledVector(_a, L / 2); x.quaternion.copy(_q); x.scale.set(1, L, 1);
    const u = x.material.uniforms; u.uTaper.value = 1; u.uR0.value = Math.max(0, r0); u.uR1.value = Math.max(0, r1); });
  return t;
};
/* ---- Part settings (Daniel 2026-11-26: "update the settings of all the current 3D FX to get deeper configurative options";
   his picks: a panel per FX family + style extras, every kind of control per part, the cel look stays the base and a part
   can override it, all families at once).
   Every 3D shape an effect draws belongs to a PART (the drawing code calls this.pt(id) before each group: "sparks",
   "shock", "blade" ...). Per effect `fx3d.parts[id]` (PART_KEYS, a missing key = its default, a missing part = untouched):
     on / amount_pct (below 100 = some pieces dropped, above = extra copies scattered round each piece) / size_pct /
     length_pct (tubes + chips stretched along themselves) / spread_pct (pushed out from the FX's centre) / drift_ms +
     rise_ms (each piece keeps moving outward / upward from when it first showed) / colour (own, custom, white; mixed in by
     color_mix_pct) / opacity_pct / glow_pct (brighter, past 100 toward white) / additive / core_pct (-1 = the cel base) /
     ink base / on / off / chaos_pct (each piece wanders on its own clock) / flicker_pct.
   Colour, opacity, glow, cel and flicker apply when a piece is painted; position, size, length, spread, drift, chaos and
   extra copies in partPass after the whole frame is drawn (so every drawing routine gets them without its own code).
   `fx3d.extra[key]` = style extras: counts the drawings build structure from (tongues, fins, barrels, prongs ...), read
   with this.xn(key, default). FX Studio 3D lists both per effect (partsOf / extrasOf) and can solo one part (preview). */
const PART_KEYS = {on: true, amount_pct: 100, size_pct: 100, length_pct: 100, spread_pct: 100, drift_ms: 0, rise_ms: 0,
  color_mode: 'own', color: '#ffffff', color_mix_pct: 100, opacity_pct: 100, glow_pct: 100, additive: false, core_pct: -1, ink: 'base',
  chaos_pct: 0, flicker_pct: 0};
const PART_COLORS = ['own', 'custom', 'white'];
const PART_INKS = ['base', 'on', 'off'];
const P_ = (id, l, h) => [id, l, h || ''];
const BASIC_PARTS = {
  beam: [P_('tube', 'Beam tube'), P_('bulb', 'Head bulb'), P_('flare', 'Base flare')],
  ribbon: [P_('trail', 'Trail tube'), P_('head', 'Head ball')],
  sprite: [P_('head', 'Head (orb / bolt)'), P_('streak', 'Laser streak')],
  glow: [P_('orb', 'Glow sphere')],
  particles: [P_('chunks', 'Chunks')],
  pulse: [P_('shell', 'Expanding shell'), P_('ring', 'Shock ring'), P_('spikes', 'Spikes')]};
const IMPACT_PARTS = [P_('flash', 'Impact flash', 'The white flash where it lands'), P_('pressure', 'Pressure spheres', 'Pushed along the blow'),
  P_('halo', 'Halo'), P_('rays', 'Rays', 'Spilling forward in a cone'), P_('star', 'Spike star'), P_('shock', 'Shock rings', 'Standing across the blow (+ the broken one)'),
  P_('sparks', 'Sparks', 'Thrown on with the blow, falling'), P_('frame', 'Impact frame', 'Flash + focus lines facing the camera (impact_frame local / full)')];
const STRIKE_PARTS = [P_('windup', 'Wind-up glint', 'Glint + ring drawing in before the blow'), P_('strokes', 'Air strokes', 'Wind tubes spiralling round the path'),
  P_('smear', 'Smear frames', 'Tapered forearm / shin smears'), P_('afterglow', 'After-glows', 'The two glows trailing the fist / foot'), P_('fist', 'Fist / foot', 'The stretched sphere driving out')]
  .concat(IMPACT_PARTS, [P_('ground_ring', 'Ground rings', 'Level rings + glow disc on the floor'), P_('dust', 'Dust puffs'), P_('ground_sparks', 'Ground sparks', 'Kicked up off the wave\'s edge'),
    P_('vortex', 'Vortex rings', 'Spinning kick'), P_('crater', 'Crater', 'Axe kick: scorch disc + cracks'), P_('rocks', 'Rocks', 'Axe kick: shards thrown up')]);
const SERIOUS_PARTS = [P_('windup', 'Wind-up', 'Pull-in rings, motes, the glint'), P_('clouds', 'Clouds', 'Blown apart all round the line'), P_('cone', 'Shock cone', 'Three nested cones'),
  P_('vapour', 'Vapour rings'), P_('speed_lines', 'Speed lines'), P_('front', 'Shock front'), P_('split', 'Sky split'), P_('fist', 'Fist'), P_('flash', 'Fist flash + spikes')];
const BLADE_COMMON = [P_('aura', 'Aura band', 'The soft band round the blade'), P_('blade', 'Blade', 'The main band (inked)'), P_('edge', 'Hot edge', 'White-hot edge / core line')];
const BLADE_PARTS = {
  slash: [P_('glow', 'Bloom glow')].concat(BLADE_COMMON, [P_('air_lines', 'Air lines'), P_('path', 'Path glow', 'The whole path glowing as it ends'), P_('pressure', 'Pressure line'),
    P_('glint', 'Head glint'), P_('sparks', 'Sparks'), P_('cross', 'Cross X (combo cross)'), P_('hit_marks', 'Hit marks')]),
  wave: [P_('pressure', 'Pressure rings'), P_('bursts', 'Launch burst'), P_('afterimages', 'Afterimages')].concat(BLADE_COMMON,
    [P_('core', 'Dark core'), P_('tongues', 'Flame tongues'), P_('glow', 'Centre glow'), P_('embers', 'Embers'), P_('shards', 'End shards'), P_('hit_marks', 'Hit marks')]),
  crescent: [P_('bursts', 'Launch bursts'), P_('x_glints', 'X glints'), P_('target_mark', 'Moonfall target mark'), P_('afterimages', 'Afterimages')].concat(BLADE_COMMON,
    [P_('core', 'Dark core'), P_('tongues', 'Flame tongues'), P_('glow', 'Centre glow'), P_('embers', 'Embers'), P_('drag_streaks', 'Drag wind streaks'), P_('contact', 'Drag contact glow'),
      P_('chips', 'Drag chips'), P_('sparks', 'Sparks'), P_('speed_lines', 'Fall speed lines'), P_('slam', 'Moonfall slam', 'Flash + light pillar'), P_('shock', 'Slam rings'),
      P_('shards', 'Shards'), P_('hit_marks', 'Hit marks')]),
  thrust: [P_('charge', 'Charge glint'), P_('speed_lines', 'Speed lines')].concat(BLADE_COMMON, [P_('glint', 'Tip glint'), P_('pressure', 'Pressure rings'),
    P_('sparks', 'Sparks'), P_('pierced', 'Pierced line'), P_('hit_marks', 'Hit marks')]),
  arc: [P_('blade', 'Band'), P_('edge', 'White core')]};
BLADE_PARTS.line = BLADE_PARTS.slash.filter(p => p[0] !== 'cross');
const GUN_PARTS = {
  smoke: P_('smoke', 'Smoke'), casings: P_('casings', 'Casings / shells'), muzzle: P_('muzzle', 'Muzzle flash'), prongs: P_('prongs', 'Muzzle prongs'),
  muzzle_rings: P_('muzzle_rings', 'Muzzle cone / rings'), trail: P_('trail', 'Round trail', 'Tracer streaks, comet tails, ghosts, the bolt'),
  round: P_('round', 'Round head', 'The bullet / orb / drill body'), rings: P_('rings', 'Round rings', 'Rifling / spinning rings'), grooves: P_('grooves', 'Drill grooves + wind'),
  lightning: P_('lightning', 'Lightning'), rocket: P_('rocket', 'Rocket body + fins'), exhaust: P_('exhaust', 'Exhaust flame'), barrels: P_('barrels', 'Gatling barrels'),
  heat: P_('heat', 'Barrel heat glow'), charge_orb: P_('charge_orb', 'Charging orb'), charge_streaks: P_('charge_streaks', 'Charge streaks'),
  charge_rings: P_('charge_rings', 'Charge rings + release star'), laser: P_('laser', 'Aim laser'), reticle: P_('reticle', 'Reticle'), rail: P_('rail', 'Rail beam'),
  helix: P_('helix', 'Rail helix'), impact_flash: P_('impact_flash', 'Impact flash'), fireball: P_('fireball', 'Impact glow / fireball'), star: P_('star', 'Spike star + flying lines'),
  shock: P_('shock', 'Impact rings'), sparks: P_('sparks', 'Sparks'), shards: P_('shards', 'Shards'), hands: P_('hands', 'Hand glows')};
const GUN_LOOK = {tracer: [], pellet: [], slug: ['rings', 'star', 'shock'], orb: ['rings', 'fireball', 'shock'], rocket: ['rocket', 'exhaust', 'fireball', 'shock'],
  drill: ['grooves', 'shards', 'star', 'shock'], bolt: ['lightning', 'shock'], rail: ['rail', 'helix', 'rings', 'star', 'shock']};
const GUN_STYLE = {gatling: ['barrels', 'heat'], charged_blast: ['charge_orb', 'charge_streaks', 'charge_rings', 'lightning'], sniper_rail: ['laser', 'reticle']};
const HYPER_PARTS = [P_('glows', 'Glows & orbs', 'Every sphere: flashes, fists, fireballs, mist'), P_('streaks', 'Streaks, bolts & flames', 'Every tube: speed lines, flame tongues, lightning, jets'),
  P_('rings', 'Rings', 'Shock / pressure / vortex rings'), P_('debris', 'Debris & shards', 'Rocks, ice, chips')];
// Chidori (hyperfx.js pfx_chidori, Daniel 2026-12-29): its own parts; the glows are additive in its preset
const CHIDORI_PARTS = [P_('core', 'Hand core', 'The white-hot ball swallowing the hand'), P_('core_glow', 'Core glow', 'The blue bloom round it'),
  P_('crackle', 'Crackle', 'Bolts jumping out of the core'), P_('crackle_glow', 'Crackle glow'), P_('bolts', 'Wake lightning', 'The lightning the hand drags behind it'),
  P_('bolts_glow', 'Wake glow'), P_('pieces', 'Broken-off tips', 'The pieces the dying ends break into'), P_('pieces_glow', 'Broken-off tips glow'),
  P_('burst', 'Contact burst', 'The forked bolt on the contact beat')];
// a part list for an effect: [[id, label, hint]]
function partsOf(fx) {
  if (!fx) return [];
  const sk = strikeKind(fx), bk = bladeKind(fx), gk = gunKind(fx);
  if (hyperKind(fx)) return fx.params && fx.params.style === 'pfx_chidori' ? CHIDORI_PARTS : HYPER_PARTS;
  if (sk === 'serious') return SERIOUS_PARTS;
  if (sk) return STRIKE_PARTS;
  if (bk) return BLADE_PARTS[bk] || [];
  if (gk === 'ki') return ['smoke', 'hands', 'muzzle', 'trail', 'round', 'impact_flash', 'fireball', 'shock', 'sparks'].map(k => GUN_PARTS[k]);
  if (gk === 'gun') {
    const st = fx.params.style, g = (G.GUNFX && G.GUNFX.GUNS[st]) || {}, ids = ['smoke'];
    if (g.shells) ids.push('casings');
    ids.push('muzzle', 'prongs', 'muzzle_rings');
    (GUN_STYLE[st] || []).forEach(k => ids.push(k));
    if (g.look !== 'rail') ids.push('trail', 'round');
    (GUN_LOOK[g.look] || []).forEach(k => { if (ids.indexOf(k) < 0) ids.push(k); });
    if (ids.indexOf('fireball') < 0) ids.push('fireball');
    ids.push('impact_flash', 'sparks');
    return ids.map(k => GUN_PARTS[k]);
  }
  return BASIC_PARTS[fx.prim] || [];
}
// style extras: [key, label, min, max, step, default, hint]
const X_ = (k, l, mn, mx, d, h) => [k, l, mn, mx, 1, d, h || ''];
function extrasOf(fx) {
  if (!fx) return [];
  const sk = strikeKind(fx), bk = bladeKind(fx), gk = gunKind(fx), st = fx.params && fx.params.style, out = [];
  if (sk === 'serious') out.push(X_('clouds', 'Clouds per side', 0, 40, 10), X_('speed_lines', 'Speed lines', 0, 80, 18));
  else if (sk) out.push(X_('strokes', 'Air strokes', 0, 16, 4, 'Wind strokes spiralling round the path'), X_('rays', 'Impact rays', 0, 40, 9), X_('star_spikes', 'Impact star spikes', 0, 40, 8),
    X_('cracks', 'Crater cracks (axe kick)', 0, 24, 7));
  if (bk === 'slash') out.push(X_('air_lines', 'Air lines', 0, 12, 3));
  if (bk === 'line') out.push(X_('air_lines', 'Air lines per side', 0, 12, 2));
  if (bk === 'wave' || bk === 'crescent') out.push(X_('tongues', 'Flame tongues per moon', 0, 40, 11), X_('afterimages', 'Afterimages', 0, 10, 3));
  if (gk === 'gun') {
    const g = (G.GUNFX && G.GUNFX.GUNS[st]) || {};
    out.push(X_('prongs', 'Muzzle prongs', 0, 16, 5));
    if (g.look === 'rocket') out.push(X_('fins', 'Rocket fins', 0, 12, 4));
    if (g.look === 'drill') out.push(X_('grooves', 'Drill grooves', 0, 12, 4));
    if (g.look === 'bolt') out.push(X_('bolt_arcs', 'Arcs round the head', 0, 12, 3));
    if (g.look === 'slug' || g.look === 'rail' || g.look === 'drill') out.push(X_('star_spikes', 'Impact star spikes', 0, 24, 6));
    if (g.look === 'rail') out.push(X_('rail_rings', 'Rail rings', 0, 16, 4));
    if (st === 'gatling') out.push(X_('barrels', 'Gatling barrels', 1, 16, 6));
  }
  return out;
}
// an effect's part settings, merged with the defaults (null = untouched), cached on its cfg
function partCfg(c, id) {
  const cache = c._pp || (c._pp = {}); if (id in cache) return cache[id];
  const s = c.parts && c.parts[id]; if (!s || typeof s !== 'object') return (cache[id] = null);
  const p = {}; let dflt = true;
  for (const k in PART_KEYS) { let v = s[k] === undefined ? PART_KEYS[k] : s[k]; if (typeof PART_KEYS[k] === 'number') v = num(v, PART_KEYS[k]); p[k] = v; if (v !== PART_KEYS[k]) dflt = false; }
  p.on = p.on !== false; p.additive = !!p.additive;
  if (PART_COLORS.indexOf(p.color_mode) < 0) p.color_mode = 'own'; if (PART_INKS.indexOf(p.ink) < 0) p.ink = 'base';
  if (typeof p.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(p.color)) p.color = '#ffffff';
  p._rgb = FXK.hexRgb(p.color, [255, 255, 255]);
  return (cache[id] = dflt ? null : p);
}
function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function hash01(a, b, c) { let h = (a ^ Math.imul(b + 0x9E37, 0x85EBCA6B) ^ Math.imul(c + 1, 0xC2B2AE35)) >>> 0; h ^= h >>> 16; h = Math.imul(h, 0x7FEB352D); h ^= h >>> 15; h = Math.imul(h, 0x846CA68B); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
// the part the next shapes belong to; C = its own centre (spread / drift), else the effect's
Runner.prototype.pt = function (id, C) {
  this._pid = id; const I = this._pI;
  this._pp = I && I._c ? partCfg(I._c, id) : null; this._pC = C ? C.clone() : null;
};
// a style extra (count), the default when the effect hasn't set it
Runner.prototype.xn = function (k, d) { const I = this._pI, x = I && I._c && I._c.extra; const v = x && x[k] != null ? +x[k] : d; return Math.max(0, Math.round(isFinite(v) ? v : d)); };
const _pv = new THREE.Vector3(), _pd = new THREE.Vector3(), _pw = new THREE.Vector3();
// paint-time part look: colour, glow, opacity, flicker, amount (dropped pieces); returns [rgb, alpha, coreT or -1, ink or null, additive]
Runner.prototype.partLook = function (t, rgb, alpha, ink, baseInk) {
  const I = this._pI, id = this._pid, ks = this._pks || (this._pks = {});
  t.pid = id; t.pi = I; t.pk = ks[id] = (ks[id] || 0) + 1; t.pc = this._pC; t.pp = this._pp;
  const p = this._pp; if (!p) return null;
  const seed = ((I && I.seed) >>> 0) ^ strHash(id || '');
  if (!p.on) return [rgb, 0, -1, null, false];
  const am = p.amount_pct / 100;
  if (am < 1 && hash01(seed, t.pk, 11) >= am) return [rgb, 0, -1, null, false];
  let c = rgb;
  if (p.color_mode !== 'own') { const tg = p.color_mode === 'white' ? [255, 255, 255] : p._rgb, k = Math.max(0, Math.min(1, p.color_mix_pct / 100));
    c = [c[0] + (tg[0] - c[0]) * k, c[1] + (tg[1] - c[1]) * k, c[2] + (tg[2] - c[2]) * k]; }
  const g = Math.max(0, p.glow_pct / 100);
  if (g !== 1) { c = g < 1 ? [c[0] * g, c[1] * g, c[2] * g] : (() => { const w = Math.min(1, g - 1), m = Math.min(g, 1.6); return [Math.min(255, c[0] * m) + (255 - Math.min(255, c[0] * m)) * w * 0.6, Math.min(255, c[1] * m) + (255 - Math.min(255, c[1] * m)) * w * 0.6, Math.min(255, c[2] * m) + (255 - Math.min(255, c[2] * m)) * w * 0.6]; })(); }
  let a = alpha * Math.max(0, p.opacity_pct / 100);
  if (p.flicker_pct > 0) { const age = (I && I.age) || 0, r1 = hash01(seed, t.pk, 21), r2 = hash01(seed, t.pk, 22);
    const n = 0.5 + 0.5 * (0.6 * Math.sin(age * (0.9 + 1.7 * r1) + r2 * 6.3) + 0.4 * Math.sin(age * (2.3 + 2.9 * r2) + r1 * 6.3));
    a *= 1 - Math.min(1, p.flicker_pct / 100) * n; }
  const ik = p.ink === 'off' ? 0 : p.ink === 'on' ? Math.max(ink || 0, baseInk) : null;
  return [c, a, p.core_pct >= 0 ? Math.min(0.95, p.core_pct / 100) : -1, ik, p.additive];
};
// after the frame: position / size / length / spread / drift / chaos / copies / solo for every piece painted this frame
Runner.prototype.partPass = function () {
  const solo = this.o.solo, n0 = this.toons.length, TK = (FXK.TICK_MS || 16) / 1000;
  for (let i = 0; i < n0; i++) {
    const t = this.toons[i]; if (!t.used || t.dup) continue;
    if (solo && t.pi && ((t.pi.src || t.pi.fx).id === solo.id) && t.pid !== solo.part) { t.m.visible = t.h.visible = false; continue; }
    const p = t.pp; if (!p || !t.m.visible) continue;
    const I = t.pi, band = t.kind === 'band', seed = ((I && I.seed) >>> 0) ^ strHash(t.pid || '');
    const pos = _pv.copy(band ? t.bc : t.m.position), C = t.pc || (I && I._wc) || pos;
    const sz = Math.max(0, p.size_pct / 100), ln = Math.max(0, p.length_pct / 100), sp = p.spread_pct / 100;
    _pd.copy(pos).sub(C); const dl = _pd.length();
    const out = _pw.copy(C).addScaledVector(_pd, sp);
    if (p.drift_ms || p.rise_ms) {
      const bm = I._pb || (I._pb = {}), key = t.pid + '|' + t.pk; if (bm[key] == null) bm[key] = I.age;
      const dt = Math.max(0, I.age - bm[key]) * TK;
      if (dl > 1e-4) out.addScaledVector(_pd, p.drift_ms * dt / dl); else out.y += p.drift_ms * dt;
      out.y += p.rise_ms * dt;
    }
    // a size reference for chaos / copies (m)
    const ref = band ? 0.25 : t.kind === 'tube' ? Math.max(t.m.material.uniforms.uR0.value, t.m.material.uniforms.uR1.value) * 2 + t.m.scale.y * 0.15 : Math.max(t.m.scale.x, t.m.scale.y) * (t.kind === 'ring' || /^arc/.test(t.kind) ? 0.3 : 1);
    if (p.chaos_pct > 0) { const age = I.age || 0, k = p.chaos_pct / 100 * (ref * sz + 0.05);
      for (let ax = 0; ax < 3; ax++) { const r1 = hash01(seed, t.pk, 31 + ax), r2 = hash01(seed, t.pk, 41 + ax);
        const v = Math.sin(age * (0.12 + 0.5 * r1) + r2 * 6.28) * 0.65 + Math.sin(age * (0.37 + 0.9 * r2) + r1 * 6.28) * 0.35;
        out.setComponent(ax, out.getComponent(ax) + v * k); } }
    [t.m, t.h].forEach(x => {
      const u = x.material.uniforms;
      if (band) { x.scale.setScalar(sz); x.position.copy(out).addScaledVector(t.bc, -sz); return; }
      x.position.copy(out);
      if (t.kind === 'tube') { u.uR0.value *= sz; u.uR1.value *= sz; x.scale.y *= ln; }
      else if (t.kind === 'shard' || t.kind === 'cube' || t.kind === 'ball') x.scale.set(x.scale.x * sz * ln, x.scale.y * sz, x.scale.z * sz);
      else x.scale.multiplyScalar(sz);
    });
    const am = p.amount_pct / 100;
    if (am > 1 && !band) {
      const extra = Math.floor(am - 1) + (hash01(seed, t.pk, 51) < (am - 1) % 1 ? 1 : 0);
      for (let j = 0; j < Math.min(extra, 8); j++) {
        const d = this.toon(t.kind, t.sides); d.dup = 1;
        [[t.m, d.m], [t.h, d.h]].forEach(([s, x]) => { const a = s.material.uniforms, b = x.material.uniforms;
          ['uCol', 'uShade', 'uCore'].forEach(k => b[k].value.copy(a[k].value));
          ['uBands', 'uCoreT', 'uAlpha', 'uR0', 'uR1', 'uTaper', 'uInflate', 'uVA'].forEach(k => { b[k].value = a[k].value; });
          x.material.depthWrite = s.material.depthWrite; x.material.blending = s.material.blending; x.visible = s.visible;
          x.position.copy(s.position); x.quaternion.copy(s.quaternion); x.scale.copy(s.scale); });
        const th = hash01(seed, t.pk * 16 + j, 61) * Math.PI * 2, ph = Math.acos(hash01(seed, t.pk * 16 + j, 62) * 2 - 1), rr = (ref * sz * 1.5 + 0.12) * (0.5 + hash01(seed, t.pk * 16 + j, 63)) * (1 + p.chaos_pct / 100);
        _pd.set(Math.sin(ph) * Math.cos(th), Math.cos(ph) * 0.6, Math.sin(ph) * Math.sin(th)).multiplyScalar(rr);
        d.m.position.add(_pd); d.h.position.add(_pd);
      }
    }
  }
  for (let i = 0; i < this.toons.length; i++) this.toons[i].dup = 0;
};
Runner.prototype.draw3d = function (l, inst, xf) {
  const fx = inst.fx, P = fx.params || {}, c = inst._c, Us = xf.Us, lut = this.lut;
  const col = FXK.colorPair(fx, lut)[0], ink = c.toon_ink_m, W = (x, y, z, o) => this.w3(inst, xf, x, y, z, o || new THREE.Vector3());
  const prim = fx.prim;
  if (prim === 'beam') {
    const b = FXK.beamSegs(inst, this.host, 1); if (!b) return;
    const wk = c.beam_width_pct / 100, wob = 1 + c.beam_wobble_pct / 100 * Math.sin(inst.age * 0.9 + (inst.seed || 0)), a = b.am;
    const segs = b.segs.length > 1 && !(P.jitter > 0) ? [[b.tx, b.ty, b.hx, b.hy, b.wT, b.wH]] : b.segs.map(q => [q[2], q[3], q[0], q[1], q[4], q[4]]);
    this.pt('tube'); segs.forEach(q => this.tube(c, W(q[0], q[1]), W(q[2], q[3]), q[4] / 2 * Us * wk * wob, q[5] / 2 * Us * wk * wob, col, a, ink));
    this.pt('bulb'); if (c.beam_bulb_pct > 0) this.sphere(c, W(b.hx, b.hy), b.wH / 2 * Us * wk * wob * c.beam_bulb_pct / 100, col, a, ink);
    this.pt('flare'); if (c.beam_flare_pct > 0) this.sphere(c, W(b.tx, b.ty), b.wT / 2 * Us * wk * wob * c.beam_flare_pct / 100, col, a, ink);
    return;
  }
  if (prim === 'ribbon') {   // laser trail: a tube along it, thick at the head, thinning to the tail
    let h = inst.hist || [], n = h.length;
    if (inst._pc) {   // on a drawn path the trail is the stretch of line just travelled
      n = Math.max(8, Math.min(40, n || 14)); const wk2 = c.laser_width_pct / 100, al2 = Math.max(0, Math.min(1, (+P.alpha || 255) / 255));
      let prev2 = this.pathAt(inst, Math.max(0, inst.age - n + 1), new THREE.Vector3()); this.pt('trail');
      for (let i = 1; i < n; i++) { const cur = this.pathAt(inst, Math.max(0, inst.age - n + 1 + i), new THREE.Vector3());
        const wA = t => (P.taper ? P.w_tail + (P.w_head - P.w_tail) * t : P.w_head) / 2 * Us * wk2;
        if (prev2.distanceToSquared(cur) > 1e-8) this.tube(c, prev2, cur, wA((i - 1) / n), wA(i / n), col, al2, ink); prev2 = cur; }
      this.pt('head'); this.sphere(c, prev2, (+P.w_head || 4) / 2 * Us * wk2 * 1.15, col, al2, ink);
      return;
    }
    if (n < 2) return;
    const wk = c.laser_width_pct / 100, wAt = t => (P.taper ? P.w_tail + (P.w_head - P.w_tail) * t : P.w_head) / 2 * Us * wk, al = Math.max(0, Math.min(1, (+P.alpha || 255) / 255));
    let prev = W(h[0][0], h[0][1]); this.pt('trail');
    for (let i = 1; i < n; i++) { const cur = W(h[i][0], h[i][1]); this.tube(c, prev, cur, wAt((i - 1) / n), wAt(i / n), col, al, ink); prev = cur; }
    this.pt('head'); this.sphere(c, prev, wAt(1) * 1.15, col, al, ink);
    return;
  }
  if (prim === 'sprite') {   // orb / bolt: a head + a laser streak stretched opposite its motion
    if (inst.age >= inst.life) return;
    const fade = P.fade ? Math.max(0, 1 - inst.age / inst.life) : 1, r = Math.max(0.5, +P.radius || 3) * Us * 1.25, H = W(inst.x, inst.y);
    let v = spriteVel(inst);
    if (inst._pc) v = [this.pathAt(inst, inst.age, _pt).distanceTo(this.pathAt(inst, inst.age - 1, _po)) / Us * (inst.facing < 0 ? -1 : 1), 0];   // the streak runs back along the line
    const sp = Math.hypot(v[0], v[1]); this.pt('head');
    if (P.shape === 'bolt' && sp > 0.01 && (+P.stretch || 1) > 1.001) {
      _bx.makeBasis(xf.ax, xf.ay, xf.az); const q = new THREE.Quaternion().setFromRotationMatrix(_bx).multiply(_qa.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.atan2(v[1], v[0])));
      this.sphere(c, H, r, col, fade, ink, {q, x: +P.stretch, y: 1, z: 1});
    } else this.sphere(c, H, r, col, fade, ink);
    const L = Math.min(c.laser_max_m, sp * c.laser_streak * Us);
    this.pt('streak'); if (L > r * 0.8) { const T = W(inst.x - v[0] / sp * L / Us, inst.y - v[1] / sp * L / Us); this.tube(c, T, H, 0, r * c.laser_width_pct / 100, col, fade, ink); }
    return;
  }
  if (prim === 'glow') {   // orb
    if (inst.age >= inst.life) return;
    const t = FXK.lifeT(inst);
    let k = P.fade === 'out' ? 1 - t : P.fade === 'in' ? t : P.fade === 'inout' ? Math.sin(t * Math.PI) : 1;
    if (inst.cont) k = P.fade === 'in' ? t : 1;
    const pk = P.pulse_hz > 0 ? 0.85 + 0.15 * Math.sin(2 * Math.PI * P.pulse_hz * (inst.age * FXK.TICK_MS / 1000)) : 1;
    const gr = Math.max(+P.core_r || 0, (P.r_start + (P.r_end - P.r_start) * t) * 0.6) * Us * pk;
    this.pt('orb'); if (gr > 0 && k > 0) this.sphere(c, W(inst.x, inst.y), gr, col, k, ink);
    return;
  }
  if (prim === 'particles') {   // 3D chunks
    const parts = inst.parts || [], kind = c.chunk_shape; this.pt('chunks');
    parts.forEach((q, i) => {
      if (q._lv == null) { const v = Math.hypot(q.vx || 0, q.vy || 0) || 1; q._lv = (Math.random() * 2 - 1) * v * c.chunk_spread_pct / 100; q._sp = [Math.random() * 6, Math.random() * 6, 0.08 + Math.random() * 0.25]; }
      const tt = Math.min(1, q.age / q.life); let size = q.s0;
      if (P.size_over_life === 'shrink') size = q.s1 + (q.s0 - q.s1) * (1 - tt); else if (P.size_over_life === 'grow') size = q.s0 + (q.s1 - q.s0) * tt;
      else if (P.size_over_life === 'pulse') size = q.s0 + (q.s1 - q.s0) * Math.sin(Math.min(1, tt) * Math.PI);
      const rr = Math.max(0.5, size) / 2 * Us * c.chunk_size_pct / 100;
      const rgb = [q.rgb1[0] + (q.rgb2[0] - q.rgb1[0]) * tt, q.rgb1[1] + (q.rgb2[1] - q.rgb1[1]) * tt, q.rgb1[2] + (q.rgb2[2] - q.rgb1[2]) * tt];
      const tn = this.paint(this.toon(kind, 0), c, rgb, Math.max(0, 1 - tt), ink * 0.6), a = q.age * q._sp[2];
      [tn.m, tn.h].forEach(x => { this.w3(inst, xf, q.x, q.y, q._lv * q.age, x.position); x.rotation.set(q._sp[0] + a, q._sp[1] + a * 0.7, a * 0.4); x.scale.setScalar(rr);
        x.material.uniforms.uTaper.value = 0; });
    });
    return;
  }
  if (prim === 'pulse') {   // impact: shell + shock ring + spikes
    const rings = FXK.pulseRings(inst, 1), sh = FXK.pulseShape(inst, this.host), C = W(inst.x, inst.y);
    _bx.makeBasis(xf.ax, xf.ay, xf.az); const qb = new THREE.Quaternion().setFromRotationMatrix(_bx).multiply(_qa.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -sh.tilt * D));
    const c2 = FXK.colorPair(fx, lut)[1];
    rings.forEach((q, j) => {
      if (q.a <= 0.004 || q.r <= 0) return;
      const R = q.r * Us;
      this.pt('shell', C); if (c.impact_shell) { const s0 = Object.assign({}, c, {toon_core_pct: 0}); this.sphere(s0, C, R, c2, q.a * c.impact_shell_pct / 100, 0, {q: qb, x: sh.sx, y: sh.sy, z: Math.max(sh.sx, sh.sy)}); }
      this.pt('ring', C); if (c.impact_ring) { const t = this.paint(this.toon('ring', c.toon_sides), c, col, q.a, ink * 0.5);
        [t.m, t.h].forEach(x => { x.position.copy(C); x.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2); x.scale.set(R * sh.sx, R * sh.sy, R * (1 + q.w * Us * 2)); x.material.uniforms.uTaper.value = 0; }); }
      this.pt('spikes', C); if (j === 0 && c.impact_spikes > 0) {
        const rnd = FXK.rng((inst.seed || 1) + 7), L = R * c.impact_spike_pct / 100, base = Math.max(0.02, (q.w || 2) * Us * 0.8);
        for (let k = 0; k < c.impact_spikes; k++) {
          const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * 2 - 1), dir = _d.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
          const len = L * (0.55 + 0.45 * rnd()), A = C.clone().addScaledVector(dir, R * 0.35), B = C.clone().addScaledVector(dir, R * 0.35 + len);
          this.tube(c, A, B, base, 0, col, q.a, ink * 0.5);
        }
      }
    });
  }
};
/* ---- 3D strikes (Daniel 2026-11-25: "recreate the FX into 3D, start with punching motion and impact effects") ----
   The punch (strikefx.js), the kicks (kickfx.js) and the serious punch (powerfx.js). FX Studio's own timeline and random
   streams decide what happens (STRIKEFX / KICKFX .parts, POWERFX.sp); here it is rebuilt as 3D cel-shaded shapes:
     - motion: the fist / foot starts at the REAL 3D hand / foot (strike_limb, auto = the one driving forward) and drives
       out to FX Studio's full reach along the aim, then back; smear frames = tapered tubes of the forearm / shin, air
       strokes = tubes spiralling round its path (strike_spin_deg), the fist = a sphere stretched by its speed
     - impact: opens as a forward 3D cone round the blow: a white flash, pressure spheres pushed along it, rays, a star of
       spikes, a shock ring standing across the blow (+ a broken one), sparks thrown on with gravity; the impact frame
       (flash + focus lines) faces the camera
     - ground (fx_env): rings, dust, sparks, the axe crater (scorch disc, cracks, debris) and the spinning kick's vortex
       lie level on the floor (strike_ground) and spread all round
   Only the energy look is 3D for now (Daniel: "energy first"); ink / gritty parts stay on the effect's card. Hits are
   FX Studio's own punch / kick line in the effect's plane (unchanged). Glow sizes x strike_glow_pct (a 2D glow is soft,
   a sphere is solid). */
const _s1 = new THREE.Vector3(), _s2 = new THREE.Vector3(), _s3 = new THREE.Vector3(), _sq = new THREE.Quaternion(), ZV = new THREE.Vector3(0, 0, 1), XV = new THREE.Vector3(1, 0, 0);
const SLib = () => G.SWORDFX.lib;
function noCore(c) { return c._nc || (c._nc = Object.assign({}, c, {toon_core_pct: 0})); }
function easeO(u) { u = Math.max(0, Math.min(1, u)); return 1 - Math.pow(1 - u, 3); }
function easeI(u) { u = Math.max(0, Math.min(1, u)); return u * u * u; }
// a unit vector deg away from u, turned az round it
function coneDir(u, deg, az, out) {
  const p1 = Math.abs(u.y) < 0.9 ? _s1.set(0, 1, 0) : _s1.set(1, 0, 0); p1.crossVectors(u, p1).normalize();
  const p2 = _s2.crossVectors(u, p1);
  const s = Math.sin(deg * D), cz = Math.cos(deg * D);
  return out.copy(u).multiplyScalar(cz).addScaledVector(p1, Math.cos(az) * s).addScaledVector(p2, Math.sin(az) * s).normalize();
}
function strikeCard(inst) {
  if (inst._s3 !== 'punch' && inst._s3 !== 'kick') return false;
  const P = inst.fx.params || {}, H = G.HITFX;
  return ['fx_motion', 'fx_impact', 'fx_env'].some(k => { const v = H.look(P, k); return v === 'ink' || v === 'gritty'; });
}
// while a strike's card is painted: its energy parts and impact frame are 3D, so the card leaves them out
function strikeCardPatch(insts) {
  const out = [];
  insts.forEach(i => {
    if (i._s3 !== 'punch' && i._s3 !== 'kick') return; const P = i.fx.params; if (!P || out.some(x => x[0] === P)) return;
    out.push([P, P.fx_motion, P.fx_impact, P.fx_env, P.impact_frame]);
    ['fx_motion', 'fx_impact', 'fx_env'].forEach(k => { if (G.HITFX.look(P, k) === 'energy') P[k] = 'off'; });
    P.impact_frame = 'off';
  });
  return () => out.forEach(x => { ['fx_motion', 'fx_impact', 'fx_env', 'impact_frame'].forEach((k, j) => { if (x[j + 1] === undefined) delete x[0][k]; else x[0][k] = x[j + 1]; }); });
}
// a ring (torus) round axis n through C, radius R; zk = depth along the axis; rot = turn round n
Runner.prototype.torus = function (c, kind, C, n, R, zk, rot, rgb, a, ink) {
  if (!(R > 1e-3) || a <= 0.004) return null;
  const t = this.paint(this.toon(kind, kind === 'ring' ? c.toon_sides : 0), c, rgb, a, ink);
  _sq.setFromUnitVectors(ZV, n).multiply(_qa.setFromAxisAngle(ZV, rot || 0));
  [t.m, t.h].forEach(x => { x.position.copy(C); x.quaternion.copy(_sq); x.scale.set(R, R, R * (zk || 1)); x.material.uniforms.uTaper.value = 0; });
  return t;
};
// a strike's limb history: the 3D anchors it may drive out from, per tick of the effect
const _br = new THREE.Vector3(), _bp = new THREE.Vector3();
Runner.prototype.boneRec = function (inst, ids) {
  const h = inst._bh || (inst._bh = {}), a = Math.max(0, inst.age | 0);
  ids.forEach(id => { const r = h[id] || (h[id] = []); if (!r[a]) { const W = this.anchorWorld(id, new THREE.Vector3()); if (W) r[a] = W; } });
};
Runner.prototype.boneAt = function (inst, id, t, out) {
  if (inst._pc) {   // on a drawn path the hand it was tied to IS the line (other joints keep their offset from that hand)
    if (t < 0 || !this.boneRaw(inst, id, t, out)) return null;
    const ref = inst._pRef && this.boneRaw(inst, inst._pRef, t, _br);
    if (ref) out.sub(ref); else out.set(0, 0, 0);
    return out.add(this.pathAt(inst, t, _bp));
  }
  return this.boneRaw(inst, id, t, out);
};
Runner.prototype.boneRaw = function (inst, id, t, out) {
  const r = inst._bh && inst._bh[id]; if (!r || !r.length) return null;
  let i0 = Math.min(r.length - 1, Math.floor(t)), i1 = Math.max(0, Math.ceil(t));
  while (i0 >= 0 && !r[i0]) i0--; while (i1 < r.length && !r[i1]) i1++;
  if (i0 < 0 && i1 >= r.length) return null;
  if (i0 < 0) return out.copy(r[i1]); if (i1 >= r.length || i1 === i0) return out.copy(r[i0]);
  return out.copy(r[i0]).lerp(r[i1], Math.max(0, Math.min(1, (t - i0) / (i1 - i0))));
};
// which 3D fist / foot this strike drives out from (null = FX Studio's line only)
Runner.prototype.strikeLimbId = function (inst, S) {
  const c = inst._c; if (c.strike_limb === 'none') return null;
  if (c.strike_limb !== 'auto') return c.strike_limb;
  if (inst._lim) return inst._lim;
  const an = typeof inst.fx.anchor === 'string' ? inst.fx.anchor.replace(/^3d:/, '') : '';
  if (LIMB_ROOT[an]) return (inst._lim = an);
  const cand = S.kind === 'kick' ? ['ftR', 'ftL'] : ['haR', 'haL'], l = this.cur, t = inst.age;
  let best = null, bd = -Infinity;
  cand.forEach(id => { const r = inst._bh && inst._bh[id]; if (!r) return; const f = r.find(Boolean), n = this.boneRaw(inst, id, t, _s3); if (!f || !n) return;
    const d = n.dot(l.X) - f.dot(l.X); if (d > bd) { bd = d; best = id; } });
  if (best && t >= S.M.tc) inst._lim = best;   // locked once the blow lands
  return best;
};
// how far out the strike is (0 = at the 3D fist, 1 = at FX Studio's reach)
function strikeOut(S, q, t) {
  const M = S.M;
  if (S.ext) return Math.max(0, Math.min(1, Math.hypot(q[2] - q[0], q[3] - q[1]) / Math.max(1, S.reach)));
  if (t <= M.t0) return 0; if (t < M.tc) return easeO((t - M.t0) / Math.max(1e-3, M.tc - M.t0)); if (t <= M.tm) return 1;
  return t < M.tout ? 1 - easeI((t - M.tm) / Math.max(1e-3, M.tout - M.tm)) : 0;
}
// the limb at tick t in 3D: {T tip, R root, u (unit motion), s}
Runner.prototype.limb3 = function (inst, xf, S, t) {
  const q = S.M.limb(t), T = this.w3(inst, xf, q[2], q[3], 0, new THREE.Vector3()), R = this.w3(inst, xf, q[0], q[1], 0, new THREE.Vector3());
  const s = S.lim ? strikeOut(S, q, t) : 1;
  if (S.lim && s < 1) {
    const B = this.boneAt(inst, S.lim, t, new THREE.Vector3()); if (B) T.copy(B.lerp(T, s));
    const BR = this.boneAt(inst, LIMB_ROOT[S.lim], t, new THREE.Vector3()); if (BR) R.copy(BR.lerp(R, s));
  }
  const u = xf.ax.clone().multiplyScalar(q[4]).addScaledVector(xf.ay, -q[5]);
  if (u.lengthSq() < 1e-8) u.copy(xf.ax); u.normalize();
  return {T, R, u, s};
};
Runner.prototype.drawStrike = function (l, inst, xf) {
  const Lb = SLib(), P = inst.fx.params || {}, c = inst._c, Us = xf.Us, kind = inst._s3, H = G.HITFX, ink = c.toon_ink_m;
  const col = Lb.colours(inst, this.host)[0], HOTc = [255, 255, 255], gk = c.strike_glow_pct / 100;
  if (kind === 'serious') return this.drawSerious(l, inst, xf, col, gk);
  if (kind === 'hyper') return this.drawHyper(l, inst, xf);
  if (kind === 'gun') return this.drawGun(l, inst, xf);
  if (kind === 'ki') return this.drawKi(l, inst, xf);
  if (kind !== 'punch' && kind !== 'kick') return this.drawBlade(l, inst, xf);
  const pt = (kind === 'punch' ? G.STRIKEFX : G.KICKFX).parts(inst, 1);
  const S = {kind, M: pt.motion, reach: pt.reach, ext: kind === 'punch' || !!pt.thrust, lim: null};
  const cand = kind === 'kick' ? ['ftR', 'ftL', 'knR', 'knL'] : ['haR', 'haL', 'elR', 'elL'];
  const an = typeof inst.fx.anchor === 'string' ? inst.fx.anchor.replace(/^3d:/, '') : '';
  if (LIMB_ROOT[an] && cand.indexOf(an) < 0) cand.push(an, LIMB_ROOT[an]);
  if (c.strike_limb !== 'auto' && LIMB_ROOT[c.strike_limb] && cand.indexOf(c.strike_limb) < 0) cand.push(c.strike_limb, LIMB_ROOT[c.strike_limb]);
  this.boneRec(inst, cand); S.lim = l.ckAt && !inst._pc ? null : this.strikeLimbId(inst, S); inst._pRef = S.lim;
  const t = inst.age, M = S.M;
  // ---- motion (fx_motion)
  if (H.look(P, 'fx_motion') === 'energy') {
    const rf = M.rf * Us, Wd = M.W * Us;
    this.pt('windup'); if (t < M.t0) {   // wind-up: a glint drawing in
      const L0 = this.limb3(inst, xf, S, M.t0), e = (t + 1) / Math.max(1, M.t0);
      this.sphere(c, L0.T, rf * (0.8 + 1.2 * e) * gk, col, (120 + 100 * e) / 255, ink);
      this.torus(noCore(c), 'ring', L0.T, L0.u, rf * (3 - 2 * e), 0.6, 0, HOTc, 150 * e / 255, 0);
    } else {
      const K = H.K;
      this.pt('strokes'); if ((P.motion_arcs === undefined ? true : P.motion_arcs) && t <= M.tm + K.ARC_LINGER) {   // air strokes spiralling round the path
        const te = Math.min(t, M.tm), f = t <= M.tm ? 1 : 1 - (t - M.tm) / (K.ARC_LINGER + 1);
        for (let j = 0, nStroke = this.xn('strokes', K.ARC_N + 1); j < nStroke; j++) {
          const r = Lb.rngFor(inst.seed, j, 300);
          const off = r.uniform(-1, 1) * (rf * 0.6 + Wd * 0.4), lag = r.uniform(0, 0.5), span = r.uniform(2, 3.4), gap = r.uniform(0.38, 0.55), wmax = r.uniform(1.4, 2.6) * Us;
          const az0 = r() * Math.PI * 2, tw = r.uniform(-1, 1) * c.strike_spin_deg * D;
          const s1 = te - lag, s0 = Math.max(M.t0, s1 - span); if (s1 - s0 < 0.3) continue;
          [[0, gap - 0.06], [gap + 0.06, 1]].forEach(uu => {
            const N = 6, pts = [];
            for (let k = 0; k < N; k++) {
              const kk = uu[0] + (uu[1] - uu[0]) * k / (N - 1), L3 = this.limb3(inst, xf, S, s0 + (s1 - s0) * kk);
              pts.push(L3.T.addScaledVector(coneDir(L3.u, 90, az0 + tw * kk, _d), Math.abs(off)));
            }
            for (let k = 1; k < N; k++) this.tube(c, pts[k - 1], pts[k], wmax * 0.8 * Math.sin(Math.PI * (k - 1) / (N - 1)), wmax * 0.8 * Math.sin(Math.PI * k / (N - 1)), col, 150 / 255 * f, 0);
          });
        }
      }
      this.pt('smear'); if ((P.motion_smear === undefined ? true : P.motion_smear) && t < M.tc) {   // smear frames of the forearm / shin
        for (let k = K.SMEAR_N; k > 0; k--) {
          const s = t - K.SMEAR_STEP * k; if (s < M.t0) continue;
          const L3 = this.limb3(inst, xf, S, s), ln = L3.T.distanceTo(L3.R); if (ln < 2 * Us) continue;
          const q = 1 - (k - 1) / K.SMEAR_N, Rr = _s2.copy(L3.T).lerp(L3.R, Math.min(1, K.SMEAR_LEN * rf / ln)).clone();
          this.tube(noCore(c), Rr, L3.T, rf * 0.45, rf * (0.75 + 0.2 * q), col, 95 / 255 * q * 1.6, 0);
        }
      }
      if (t < M.tout) {   // the fist / foot, stretched by its speed, with two after-glows
        const fade = t <= M.tm ? 1 : 1 - (t - M.tm) / Math.max(1, M.tout - M.tm), L3 = this.limb3(inst, xf, S, t);
        if (L3.T.distanceTo(L3.R) > Us) {
          this.pt('afterglow'); [[2, 60], [1, 100]].forEach(ja => { const g = this.limb3(inst, xf, S, Math.max(M.t0, t - ja[0])); this.sphere(noCore(c), g.T, rf * 1.8 * gk, col, ja[1] / 255 * fade, 0); });
          const prev = this.limb3(inst, xf, S, Math.max(M.t0, t - 1)), v = L3.T.clone().sub(prev.T), sp = v.length();
          const st = 1 + Math.min(1.6, sp / Math.max(1e-3, rf * 3));
          _sq.setFromUnitVectors(XV, sp > 1e-4 ? v.divideScalar(sp) : L3.u);
          this.pt('fist'); this.sphere(c, L3.T, rf * 1.4 * gk * 1.6, col, fade, ink, {q: _sq.clone(), x: st, y: 1 / Math.sqrt(st), z: 1 / Math.sqrt(st)});
        }
      }
    }
  }
  // ---- surroundings (fx_env), then the impacts (fx_impact)
  if (H.look(P, 'fx_env') === 'energy') pt.env.forEach(ev => this.strikeEnv(l, inst, xf, ev, col, gk));
  const doImp = H.look(P, 'fx_impact') === 'energy';
  pt.impacts.forEach(m => {
    const C = this.w3(inst, xf, m.x, m.y, 0, new THREE.Vector3());
    const u3 = xf.ax.clone().multiplyScalar(m.u[0]).addScaledVector(xf.ay, -m.u[1]); if (u3.lengthSq() < 1e-8) u3.copy(xf.ax); u3.normalize();
    this.impactFrame3d(inst, c, C, m.a, m.sc, m.salt, col, Us);
    if (doImp) this.impact3d(inst, c, C, u3, m.a, m.sc, m.salt, col, Us, gk, c.strike_ground ? l.groundY : null);
  });
};
// The energy impact as a forward 3D cone round the blow u3 (hitfx impEnergy).
Runner.prototype.impact3d = function (inst, c, C, u3, a, sc, salt, col, Us, gk, gy) {
  const Lb = SLib(), K = G.HITFX.K, P = inst.fx.params || {}, HOTc = [255, 255, 255], ink = c.toon_ink_m, nc = noCore(c);
  if (!(a >= 0 && a < K.IMPACT_LIFE)) return;
  const q = a / K.IMPACT_LIFE, d3 = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  this.pt('flash', C); if (a < 6) this.sphere(nc, C, (18 + 24 * easeO(a / 6)) * sc * Us * gk, HOTc, 1 - a / 6, 0);   // flash
  this.pt('pressure', C); if (a < 10) { const e = easeO(a / 10);   // pressure spheres pushed along the blow
    for (let k = 0; k < 3; k++) this.sphere(c, A.copy(C).addScaledVector(u3, (6 + 16 * k) * sc * e * Us), (22 - 5 * k) * sc * (0.6 + 0.6 * e) * Us * gk, col, (190 - 50 * k) / 255 * (1 - a / 10), 0); }
  this.pt('halo', C); this.sphere(nc, C, (26 + 20 * easeO(q)) * sc * Us * gk, col, 120 / 255 * (1 - q) * 0.6, 0);   // halo
  this.pt('rays', C); if (a < 9) { const f = 1 - a / 9, e = easeO(a / 4);   // rays spilling forward
    for (let j = 0, nr = this.xn('rays', 9); j < nr; j++) { const r = Lb.rngFor(inst.seed, j, 500 + salt);
      const dg = r.uniform(-38, 38), ln = r.uniform(40, 110) * sc * e * Us, w = r.uniform(3, 6) * sc * Us, d0 = 6 * sc * Us; coneDir(u3, Math.abs(dg), r() * Math.PI * 2, d3);
      this.tube(c, A.copy(C).addScaledVector(d3, d0), B.copy(C).addScaledVector(d3, d0 + ln), w * 0.5 * f, 0, col, 170 / 255 * f, ink * 0.5); } }
  this.pt('star', C); if (a < 7) { const qs = a / 7, e = easeO(a / 3);   // a star of spikes all round
    for (let j = 0, ns = this.xn('star_spikes', 8); j < ns; j++) { const r = Lb.rngFor(inst.seed, j, 520 + salt), th = r() * Math.PI * 2, ph = Math.acos(r() * 2 - 1);
      d3.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      this.tube(c, C, B.copy(C).addScaledVector(d3, (14 + 22 * e) * sc * Us * r.uniform(0.7, 1.15)), (5 + 6 * e) * 0.35 * sc * Us, 0, col, 1 - qs, ink * 0.5); }
    this.sphere(c, C, (5 + 4 * e) * sc * Us, HOTc, Math.pow(1 - qs, 1.5), 0); }
  this.pt('shock', C); [[0, 0, 1], [1, 4, 1.6]].forEach(rg => {   // shock ring standing across the blow, and a broken one further out
    const aa = a - rg[1]; if (aa < 0) return;
    const qq = aa / (K.IMPACT_LIFE - rg[1]), ee = easeO(qq), kk = rg[2], P0 = A.copy(C).addScaledVector(u3, 10 * sc * ee * kk * Us), R = (10 + 46 * ee) * sc * kk * Us;
    if (rg[0] === 0) this.torus(c, 'ring', P0, u3, R, 0.7, 0, col, 210 / 255 * (1 - qq), ink * 0.5);
    else { const r = Lb.rngFor(inst.seed, 0, 540 + salt), n = 3 + Math.trunc(r() * 3), t0 = r() * Math.PI * 2;
      for (let i = 0; i < n; i++) this.torus(c, 'arc' + n, P0, u3, R, 0.7, t0 + i * Math.PI * 2 / n, col, 190 / 255 * (1 - qq), ink * 0.5); }
  });
  this.pt('sparks', C); const nSp = Math.max(0, Math.round(14 * (+P.density || 1) * sc));   // sparks thrown on with the blow, falling
  for (let j = 0; j < nSp; j++) {
    const r = Lb.rngFor(inst.seed, j, 560 + salt), life = 10 + 10 * r(); if (a >= life) continue;
    const dg = r.uniform(-65, 65), sp = r.uniform(3, 9), fd = Lb.dragDist(0.87, a), dk = Math.pow(0.87, a), q2 = a / life;
    coneDir(u3, Math.abs(dg), r() * Math.PI * 2, d3);
    B.copy(C).addScaledVector(d3, sp * fd * Us); B.y -= 0.1 * a * a * Us;
    A.copy(B).addScaledVector(d3, -sp * dk * 2.4 * Us);
    if (gy != null && B.y < gy + 0.03) { const k = Math.max(0, gy + 0.03 - A.y); B.y = A.y = gy + 0.03; A.addScaledVector(d3, -k * 0.5); }   // skid on the floor
    this.tube(nc, A, B, 0, 0.9 * Us, Lb.mix(HOTc, col, q2), 1 - q2, 0);
  }
};
// FX Studio's impact frame (strike params impact_frame local / full): a flash + focus lines, facing the camera.
Runner.prototype.impactFrame3d = function (inst, c, C, a, sc, salt, col, Us) {
  const P = inst.fx.params || {}, mode = P.impact_frame || 'off', SF = G.STRIKEFX;
  if ((mode !== 'local' && mode !== 'full') || !(a >= 0 && a < SF.IMPACT_FRAME_TICKS) || SF.HIT_OPTION_STYLES.indexOf(P.style) < 0) return;
  const full = mode === 'full', camD = this._camPos ? C.distanceTo(this._camPos) : 20;
  const R = full ? Math.max(0.3, Math.min(7, camD * 0.6)) : (+P.impact_frame_r || 0) * sc * Us; if (R < 0.05) return;
  this.pt('frame', C); const Lb = SLib(), lit = a === 0, INKc = SF.INK, bg = lit ? [255, 255, 255] : INKc, fg = lit ? INKc : Lb.mix(col, [255, 255, 255], 0.5), nc = noCore(c);
  this.sphere(nc, C, R * (full ? 1 : 0.6), bg, (full ? (lit ? 190 : 150) : (lit ? 235 : 200)) / 255, 0);
  const Rl = full ? R * 4 : R, n = full ? 32 : 22, F = new THREE.Vector3().copy(C).addScaledVector(_cf, R * (full ? 1 : 0.6) * 1.02), d3 = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  for (let j = 0; j < n; j++) {
    const r = Lb.rngFor(inst.seed, j, 130 + salt), an = (j + r.uniform(-0.4, 0.4)) * Math.PI * 2 / n, r0 = Rl * r.uniform(0.18, 0.45), hw = r.uniform(0.012, 0.03);
    d3.copy(_cr).multiplyScalar(Math.cos(an)).addScaledVector(_cu, Math.sin(an));
    this.tube(nc, A.copy(F).addScaledVector(d3, r0), B.copy(F).addScaledVector(d3, Rl), 0, Rl * hw, fg, (lit ? 230 : 200) / 255, 0);
  }
};
// The energy surroundings (hitfx env): ev = [kind, age, x, y, ux, uy, size, salt] in the effect's 2D frame.
Runner.prototype.strikeEnv = function (l, inst, xf, ev, col, gk) {
  const Lb = SLib(), K = G.HITFX.K, P = inst.fx.params || {}, c = inst._c, nc = noCore(c), Us = xf.Us, kind = ev[0], a = ev[1], sc = ev[6], salt = ev[7];
  const UP = UPV, HOTc = [255, 255, 255], ink = c.toon_ink_m;
  const G0 = this.w3(inst, xf, ev[2], ev[3], 0, new THREE.Vector3()); if (c.strike_ground && kind !== 'vortex' && kind !== 'kickup') G0.y = l.groundY + 0.02;
  const hx = _s3.copy(xf.ax).setY(0); if (hx.lengthSq() < 1e-6) hx.copy(l.X); hx.normalize(); const hX = hx.clone();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), d3 = new THREE.Vector3();
  // dust puffs (hitfx puffs, energy): drifting along the ground (dirx = the way along the aim; 0 = all round), rising
  const puffs = (life, n, spread, rise, size, sl, dirx) => { this.pt('dust', G0);
    for (let j = 0; j < n; j++) {
      const r = Lb.rngFor(inst.seed, j, sl), lf = life * r.uniform(0.7, 1); if (a >= lf) continue;
      const q = a / lf, e = easeO(q), az = dirx ? Math.atan2(0, dirx) + r.uniform(-0.7, 0.7) : (j + r.uniform(-0.3, 0.3)) * Math.PI * 2 / n;
      const sp = spread * e * r.uniform(0.4, 1), hz = d3.copy(hX).applyAxisAngle(UP, az);
      A.copy(G0).addScaledVector(hz, sp * Us).addScaledVector(UP, rise * e * r.uniform(0.3, 1) * Us);
      this.sphere(nc, A, size * (0.6 + 0.9 * e) * r.uniform(0.7, 1.3) * 0.8 * Us * gk, col, 150 / 255 * (1 - q), 0);
    }
  };
  if (kind === 'push') {
    if (a < 0 || a >= 16) return; const q = a / 16, e = easeO(q);
    this.pt('ground_ring', G0); this.torus(nc, 'ring', G0, UP, (6 + 26 * e) * sc * Us, 0.5, 0, col, 180 / 255 * (1 - q), 0);
    puffs(16, 4, 26 * sc, 8 * sc, 6 * sc, 700 + salt, ev[4]); return;
  }
  if (kind === 'kickup') { if (a < 0 || a >= 18) return; puffs(18, Math.max(1, Math.round(5 * (+P.density || 1))), 12, 26, 7, 720 + salt, 0); return; }
  if (kind === 'vortex') {   // wind rings round the body, level, turning with the kick
    const Ln = ev[4], s = ev[5], fade = ev[6], cc = Lb.mix(col, HOTc, 0.3); this.pt('vortex', G0);
    for (let j = 0; j < 3; j++) { const R = Ln * (0.8 + 0.25 * j) * Us, Cj = A.copy(G0).addScaledVector(UP, -Ln * 0.15 * (j - 1) * Us).clone();
      for (let i = 0; i < 3; i++) this.torus(nc, 'arc3', Cj, UP, R, 0.6, -s * (a * 0.55 + j * 1.3) + i * Math.PI * 2 / 3, cc, (190 - 40 * j) / 255 * fade, 0); }
    return;
  }
  if (kind === 'crater') {   // axe kick: scorch disc, cracks running out all round, debris thrown up, a ground wave
    if (a < 0 || a >= K.CRATER_LIFE) return;
    const q = a / K.CRATER_LIFE, e = easeO(Math.min(1, a / 8)), R = (22 + 26 * e) * sc * Us;
    this.pt('crater', G0); _sq.setFromUnitVectors(ZV, UP); this.sphere(nc, A.copy(G0).addScaledVector(UP, 0.01), R, K.SCORCH, 120 / 255 * (1 - q) * 1.5, 0, {q: _sq.clone(), x: 1, y: 1, z: 0.04});
    const nCr = this.xn('cracks', 7); for (let j = 0; j < nCr; j++) { const r = Lb.rngFor(inst.seed, j, 780 + salt), an = (j + r.uniform(-0.35, 0.35)) * Math.PI * 2 / Math.max(1, nCr), ln = (20 + 60 * e) * sc * r.uniform(0.6, 1.2);
      let prev = G0.clone().addScaledVector(UP, 0.03);
      for (let k = 1; k < 5; k++) { const hz = d3.copy(hX).applyAxisAngle(UP, an + r.uniform(-0.25, 0.25)), cur = G0.clone().addScaledVector(hz, ln * k / 4 * Us).addScaledVector(UP, 0.03);
        this.tube(c, prev, cur, 1.3 * Us * (1 - k / 6), 1.3 * Us * (1 - (k + 1) / 6), col, 1 - q, 0); prev = cur; } }
    const n = Math.max(0, Math.round(8 * (+P.density || 1))); this.pt('rocks', G0);
    for (let j = 0; j < n; j++) { const r = Lb.rngFor(inst.seed, j, 800 + salt), vx = r.uniform(-3, 3), vy = r.uniform(3, 7), h = vy * a - 0.225 * a * a; if (h < -4) continue;
      const hz = d3.copy(hX).applyAxisAngle(UP, r() * Math.PI * 2); A.copy(G0).addScaledVector(hz, Math.abs(vx) * a * Us).addScaledVector(UP, Math.max(0, h) * Us);
      const tn = this.paint(this.toon('shard', 0), c, K.ROCK, 1 - q, ink * 0.6), sz = r.uniform(2, 4) * Us, sp = a * 0.3;
      [tn.m, tn.h].forEach(x => { x.position.copy(A); x.rotation.set(j + sp, j * 0.7 + sp * 0.6, sp * 0.4); x.scale.setScalar(sz); x.material.uniforms.uTaper.value = 0; });
      this.sphere(nc, A, sz * 1.6 * gk, col, 200 / 255 * (1 - q) * 0.5, 0); }
    this.strikeEnv(l, inst, xf, ['ground', a, ev[2], ev[3], 0, 0, sc * 1.2, salt + 1], col, gk); return;
  }
  // ground wave under an impact: a level ring, a flat glow and sparks kicked up off its edge
  if (a < 0 || a >= K.ENV_LIFE) return;
  const q = a / K.ENV_LIFE, e = easeO(q), R = (14 + 56 * e) * sc * Us;
  this.pt('ground_ring', G0); this.torus(nc, 'ring', G0, UP, R, 0.5, 0, col, 200 / 255 * (1 - q), 0);
  _sq.setFromUnitVectors(ZV, UP); this.sphere(nc, G0, R * 0.7, col, 90 / 255 * (1 - q) * 0.7, 0, {q: _sq.clone(), x: 1, y: 1, z: 0.05});
  this.pt('ground_sparks', G0); for (let j = 0; j < 6; j++) { const r = Lb.rngFor(inst.seed, j, 740 + salt), az = r() * Math.PI * 2, hz = d3.copy(hX).applyAxisAngle(UP, az).clone();
    A.copy(G0).addScaledVector(hz, R * r.uniform(0.5, 1)); B.copy(A).addScaledVector(hz, 8 * Us).addScaledVector(UP, r.uniform(2, 10) * (1 - q) * Us);
    this.tube(nc, A, B, 0.65 * Us, 0, Lb.mix(col, HOTc, 0.5), 220 / 255 * (1 - q), 0); }
};
// The serious punch (powerfx drawSerious) in 3D: a round shock cone with vapour rings, clouds blown out all round.
/* ---- Hyper FX (Daniel 2026-11-26: "10 punching FX and 10 impact FX, anime hyper action, stylised") ----
   hyperfx.js gives each style as a list of shapes in a local blow frame [f, v, s] (px); here they become cel-shaded 3D
   shapes. A punching FX stands on its anchor's REAL 3D point (default the right hand) and reads that point's path tick by
   tick, so afterimages, trails and jets follow whatever punch clip plays; forward = toward the target (else the way the
   fist moves, else the aim). An impact stands where it was spawned (normally ON the target), forward = caster -> it. */
const _hF = new THREE.Vector3(), _hV = new THREE.Vector3(), _hS = new THREE.Vector3(), _hO = new THREE.Vector3(), _hA = new THREE.Vector3(), _hB = new THREE.Vector3();
Runner.prototype.drawHyper = function (l, inst, xf) {
  const H = G.HYPERFX, ctx = this.ctx; if (!H || !ctx) return;
  const P = inst.fx.params || {}, c = inst._c, Us = xf.Us, punch = H.isPunch(P.style), tf = !!(H.isTransform && H.isTransform(P.style));
  const an = typeof inst.fx.anchor === 'string' ? inst.fx.anchor.replace(/^3d:/, '') : '';
  const O = _hO;
  let id = null;
  if (punch && !(l.ckAt && !inst._pc)) {   // the fist: its anchor's real 3D point, kept per tick (a checkpoint's copy stands on the checkpoint)
    id = an && an !== 'figure' && an !== 'target' && this.anchorWorld(an, _hA) ? an : 'haR';
    this.boneRec(inst, [id]); inst._pRef = id;
    if (!this.boneAt(inst, id, inst.age, O)) this.w3(inst, xf, inst.x, inst.y, 0, O);
  } else if (tf && !inst._pc) O.copy(ctx.centre);   // a transformation stands on the fighter's live body centre, long after its action
  else this.w3(inst, xf, inst.x, inst.y, 0, O);
  // forward
  const F = _hF.set(0, 0, 0);
  if (tf) { if (ctx.target) F.copy(ctx.target.centre).sub(O); F.y = 0; if (F.lengthSq() < 1e-6) F.copy(ctx.facing).setY(0); }
  else if (punch) {
    if (ctx.target) { F.copy(ctx.target.centre).sub(O); if (F.dot(l.X) < 0.05 * F.length()) F.set(0, 0, 0); }
    if (F.lengthSq() < 1e-6 && this.boneAt(inst, id, inst.age - 2, _hA)) F.copy(O).sub(_hA);
  } else { F.copy(O).sub(ctx.centre); F.y *= 0.35; }
  if (inst._pc && inst._pc.face) this.pathTan(inst, F);   // it points the way the drawn line goes
  if (F.lengthSq() < 1e-6) F.copy(xf.ax);
  F.normalize();
  const V = _hV.copy(UPV).addScaledVector(F, -F.y); if (V.lengthSq() < 1e-6) V.copy(l.L).cross(F); V.normalize();
  const S = _hS.crossVectors(F, V).normalize();
  const loc = (W, out) => { _hA.copy(W).sub(O); out.push([_hA.dot(F) / Us, _hA.dot(V) / Us, _hA.dot(S) / Us]); };
  const path = []; let sp = 0;
  if (punch) {
    for (let k = H.pathTicks ? H.pathTicks(P) : 12; k >= 0; k--) if (this.boneAt(inst, id, inst.age - k, _hB)) loc(_hB, path);   // Chidori keeps its whole wake's worth
    const n = path.length; if (n > 1) sp = Math.hypot(path[n - 1][0] - path[n - 2][0], path[n - 1][1] - path[n - 2][1], path[n - 1][2] - path[n - 2][2]);
  }
  const gy = (num(l.groundY, 0) + 0.03 - O.y) / Us / Math.max(0.3, V.y);
  let fy = null, vel = null, spot = null, hist = null;
  if (tf) {   // the feet, and the body's move per tick (eased) so the flames stream behind a moving fighter
    fy = (ctx.feet.y - O.y) / Us;
    const h = inst._tv || (inst._tv = {age: -1, p: O.clone(), v: new THREE.Vector3()});
    if (h.age !== inst.age) {
      let jump = false;
      if (h.age >= 0) { _hA.copy(O).sub(h.p).divideScalar(Math.max(1, inst.age - h.age)); if (_hA.lengthSq() > 4) { _hA.set(0, 0, 0); jump = true; } h.v.lerp(_hA, 0.35); }
      // the path the body centre took, one point per tick, newest first (the aura's flame trail); a teleport starts it over
      const hs = h.hist || (h.hist = []); if (jump || inst.age < h.age) hs.length = 0;
      hs.unshift(O.clone()); if (hs.length > 130) hs.length = 130;
      h.p.copy(O); h.age = inst.age;
    }
    vel = [h.v.dot(F) / Us, h.v.dot(V) / Us, h.v.dot(S) / Us];
    hist = h.hist.map(q => { _hA.copy(q).sub(O); return [_hA.dot(F) / Us, _hA.dot(V) / Us, _hA.dot(S) / Us]; });
    // where the burst went off (followed until then): cracks / burst debris stay there
    if (!inst._tO || inst.age <= H.tfx(P).c + 1) inst._tO = (inst._tO || new THREE.Vector3()).copy(O);
    _hA.copy(inst._tO).sub(O); spot = [_hA.dot(F) / Us, 0, _hA.dot(S) / Us];   // level only: ground parts already sit on the floor (gy)
  }
  const shapes = H.parts(inst, this.host, {t: inst.age, ps: 1, path, sp, gy, fy, vel, spot, hist, solo: !ctx.target});
  const w = (p, out) => out.copy(O).addScaledVector(F, p[0] * Us).addScaledVector(V, p[1] * Us).addScaledVector(S, p[2] * Us);
  const dirW = (d, out) => out.set(0, 0, 0).addScaledVector(F, d[0]).addScaledVector(V, d[1]).addScaledVector(S, d[2]).normalize();
  for (const e of shapes) {
    const cc = e.core === false ? noCore(c) : c, ink = (e.ink == null ? 1 : e.ink) * c.toon_ink_m, P0 = w(e.p, new THREE.Vector3());
    this.pt(e.part || (e.k === 'sph' ? 'glows' : e.k === 'tube' ? 'streaks' : e.k === 'ring' ? 'rings' : e.k === 'aura' ? '' : 'debris'), O);   // a shape may name its own part (Chidori)
    if (e.k === 'sph') {
      let st = null;
      if (e.st > 1.01 && e.d) { const q = new THREE.Quaternion().setFromUnitVectors(XV, dirW(e.d, _hA)); st = {q, x: e.st, y: 1, z: 1}; }
      this.sphere(cc, P0, e.r * Us, e.c, e.a, ink, st);
    } else if (e.k === 'tube') this.tube(cc, P0, w(e.q, new THREE.Vector3()), e.r * Us, e.r1 * Us, e.c, e.a, ink);
    else if (e.k === 'ring') this.torus(cc, 'ring', P0, dirW(e.n, new THREE.Vector3()), e.r * Us, 1, 0, e.c, e.a, ink);
    else if (e.k === 'aura') this.aura3(c, P0, e, Us, inst.age, w);
    else {   // a chunk (shard / cube / ball)
      const t = this.paint(this.toon(e.k, 0), cc, e.c, e.a, ink), rt = e.rot || [0, 0, 0];
      [t.m, t.h].forEach(x => { x.position.copy(P0); x.rotation.set(rt[0], rt[1], rt[2]); x.scale.setScalar(e.r * Us); x.material.uniforms.uTaper.value = 0; });
    }
  }
};
// the flame sheath (+ its inner hot layer): e = hyperfx.js shape {p feet, r, h, lean (px), c main, hot, edge, a, look}
Runner.prototype.aura3 = function (c, P0, e, Us, age, w) {
  const L = e.look || {}, lean = w(e.lean || [0, 0, 0], new THREE.Vector3()).sub(w([0, 0, 0], new THREE.Vector3()));
  const layers = L.layer2 ? [[1, e.c, e.edge || e.c, e.hot || e.c, 1, 0], [0.72, e.hot || e.c, e.c, [255, 255, 255], 0.75, 4.3]] : [[1, e.c, e.edge || e.c, e.hot || e.c, 1, 0]];
  for (const [k, cm, ce, ch, ak, sd] of layers) {
    let A = this.auras.find(x => !x.used); if (!A) { A = makeAura(this.o.scene); this.auras.push(A); }
    A.used = true; const m = A.m, u = m.material.uniforms; m.visible = true;
    m.position.copy(P0); m.quaternion.identity(); m.scale.set(1, 1, 1);
    m.material.blending = L.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    u.uR.value = e.r * Us * k; u.uH.value = e.h * Us * (0.55 + 0.45 * k); u.uBaseW.value = num(L.base, 0.6); u.uTop.value = Math.min(1, num(L.top, 0.75));
    u.uFlames.value = num(L.flames, 7); u.uTongue.value = num(L.tongue, 1); u.uT.value = age; u.uSpeed.value = num(L.speed, 1) * (k < 1 ? 1.25 : 1);
    u.uChaos.value = num(L.chaos, 1); u.uSeed.value = num(L.seed, 0) + sd; u.uLean.value.copy(lean).multiplyScalar(k < 1 ? 0.8 : 1); u.uBend.value = bendRef();
    rgb01(cm, u.uCol.value); rgb01(ch, u.uHot.value); rgb01(ce, u.uEdge.value);
    u.uAlpha.value = Math.max(0, Math.min(1, e.a * num(L.opacity, 0.75) * ak * c.toon_alpha_pct / 100)); u.uRim.value = num(L.rim, 1);
    const tr = L.trail; u.uTrailOn.value = tr && tr.pts && tr.pts.length > 1 ? 1 : 0;
    if (u.uTrailOn.value) { const n = Math.min(TRAIL_N, tr.pts.length);
      for (let i = 0; i < TRAIL_N; i++) w(tr.pts[Math.round(i * (n - 1) / (TRAIL_N - 1))], u.uP.value[i]);
      u.uTrailK.value = Math.max(0, Math.min(1, num(tr.k, 1))); u.uTTaper.value = Math.max(0, num(tr.taper, 0.8)); u.uThin.value = Math.max(0.05, Math.min(2, num(tr.thin, 1))); }
    u.uClose.value = Math.max(0, Math.min(1, num(L.close, 0))); u.uBowl.value = Math.max(0, Math.min(0.9, num(L.bowl, 0)));
    u.uRing.value = L.ring ? 1 : 0; u.uFlare.value = num(L.flare, 0); u.uSpike.value = Math.min(1, num(L.spike, 0));
    u.uInner.value = Math.min(1, num(L.inner, 0.18)); u.uBands.value = Math.max(1, num(L.bands, 3)); u.uGaps.value = Math.min(1, num(L.gaps, 0.4)); u.uSharp.value = Math.min(1, num(L.sharp, 0.8));
  }
};
Runner.prototype.drawSerious = function (l, inst, xf, c0, gk) {
  const Lb = SLib(), SP = G.POWERFX.sp, P = inst.fx.params || {}, c = inst._c, nc = noCore(c), Us = xf.Us, t = inst.age, ink = c.toon_ink_m;
  const cs = Lb.colours(inst, this.host), col = cs[0], bright = cs[1], HOTc = [255, 255, 255];
  const Tw = SP.ti(P, 'swing_ticks', 1), Th = SP.ti(P, 'hold_ticks', 1), rf = +P.radius, Lr = +P.length, dens = +P.density || 1;
  const fw = (fr, x, y, o) => { const p = fr.w(x, y); return this.w3(inst, xf, p[0], p[1], 0, o || new THREE.Vector3()); };
  const aim = xf.ax.clone().multiplyScalar(inst.tq_f[0]).addScaledVector(xf.ay, -inst.tq_f[1]); if (aim.lengthSq() < 1e-8) aim.copy(xf.ax); aim.normalize();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), d3 = new THREE.Vector3();
  this.pt('windup'); if (t < Tw) {   // the wind-up: stillness, air pulling in, motes lifting, a glint
    const fr0 = Lb.frame(inst), u = t / Tw, fist = fw(fr0, -rf * easeO(u), 0);
    for (let j = 0; j < 2; j++) { const v = ((t / 9 + j * 0.5) % 1 + 1) % 1; this.torus(nc, 'ring', fist, aim, rf * (1.2 + 5 * (1 - v)) * Us, 0.6, 0, Lb.mix(col, HOTc, 0.5), 120 / 255 * u * v, 0); }
    for (let i = 0; i < Math.max(0, Math.round(8 * dens)); i++) { const r = Lb.rngFor(inst.seed, i, 601), per = r.uniform(26, 44), v = ((t / per + r()) % 1 + 1) % 1, dx = r.uniform(-60, 60);
      A.copy(fw(fr0, 0, 0, A)); A.addScaledVector(l.X, dx * Us).addScaledVector(l.L, r.uniform(-40, 40) * Us); A.y = l.groundY + v * 40 * Us;
      this.sphere(nc, A, 2.2 * Us, Lb.mix(col, HOTc, 0.3), 140 / 255 * Math.sin(Math.PI * v) * u, 0); }
    this.sphere(c, fist, rf * 2 * Us * gk, col, 100 / 255 * u + 0.25, ink);
    if (t >= Tw - 4) { const g = (t - (Tw - 4)) / 4;
      for (let j = 0; j < 6; j++) { coneDir(aim, 90, j * Math.PI / 3, d3); this.tube(nc, fist, B.copy(fist).addScaledVector(d3, rf * (1 + 2.5 * g) * Us * 1.4), rf * 0.25 * Us, 0, HOTc, 1, 0); }
      this.tube(nc, A.copy(fist).addScaledVector(aim, -rf * 3 * g * Us), B.copy(fist).addScaledVector(aim, rf * 3 * g * Us), 0.0, rf * 0.3 * Us, HOTc, 1, 0); }
    return;
  }
  const k = t - Tw, fr = SP.frame(inst), df = SP.cap(inst, SP.front(P, 1, k));
  const aC = k < SP.OUT + Th ? 1 : Math.max(0, 1 - (k - SP.OUT - Th) / 14);
  const aS = Math.max(0, Math.min(1, k / (Th * 0.6 + 1))) * (k < SP.OUT + Th ? 1 : Math.max(0, 1 - (k - SP.OUT - Th) / SP.SPLIT_LIFE));
  const O = fw(fr, 0, 0);
  // clouds blown apart all round the line
  this.pt('clouds', O); const nC = Math.max(0, Math.round(this.xn('clouds', 10) * dens));
  for (let j = 0; j < nC; j++) for (let s = -1; s <= 1; s += 2) {
    const r = Lb.rngFor(inst.seed, j, 611 + (s > 0 ? 1 : 0)), clx = (j + 0.5) / nC * Lr * 1.4; if (clx > df * 1.4) continue;
    const push = (k - clx / (Lr * 1.4) * Th) * r.uniform(1.2, 2.4), rad = SP.hw(P, 1, Math.min(clx, Lr)) * 0.6 + Math.max(0, push), sz = r.uniform(18, 34);
    coneDir(aim, 90, (s > 0 ? 0 : Math.PI) + r.uniform(-1.4, 1.4), d3);
    A.copy(O).addScaledVector(aim, clx * Us).addScaledVector(d3, rad * Us);
    this.sphere(nc, A, sz * Us * 0.55, SP.CLOUD, 60 / 255 * aS * 2.2, ink * 0.6);
  }
  if (aC > 0 && df > 2) {
    // the shock cone: three nested round cones (outer colour, bright, white-hot core), curved like FX Studio's
    this.pt('cone', O); [[1, col, 55], [0.6, bright, 70], [0.22, HOTc, 110]].forEach(cn => {
      for (let i = 0; i < 4; i++) { const x0 = df * i / 4, x1 = df * (i + 1) / 4;
        this.tube(nc, A.copy(O).addScaledVector(aim, x0 * Us), B.copy(O).addScaledVector(aim, x1 * Us), SP.hw(P, 1, x0) * cn[0] * Us, SP.hw(P, 1, x1) * cn[0] * Us, cn[1], cn[2] / 255 * aC * 1.8, 0); }
    });
    this.pt('vapour', O); for (let i = 0; i < SP.RINGS; i++) {   // vapour rings left where the front passed
      const ki = (i + 0.5) * Th / SP.RINGS, aa = k - ki; if (aa < 0 || aa >= 20) continue;
      const qq = aa / 20, rlx = SP.front(P, 1, ki);
      this.torus(nc, 'ring', A.copy(O).addScaledVector(aim, rlx * Us), aim, SP.hw(P, 1, rlx) * (1 + 0.3 * qq) * Us, 0.4, 0, HOTc, 170 / 255 * (1 - qq) * aC, 0);
    }
    this.pt('speed_lines', O); for (let i = 0; i < Math.max(0, Math.round(this.xn('speed_lines', 18) * dens)); i++) {   // speed lines racing along it, all round
      const r = Lb.rngFor(inst.seed, i, 621), v = r.uniform(-1, 1), sln = r.uniform(40, 120), slx = ((k * r.uniform(0.04, 0.08) + r()) % 1) * df;
      coneDir(aim, 90, r() * Math.PI * 2, d3);
      const rad = Math.abs(v) * 0.9 * Us;
      A.copy(O).addScaledVector(aim, Math.max(0, slx - sln) * Us).addScaledVector(d3, SP.hw(P, 1, Math.max(0, slx - sln)) * rad);
      B.copy(O).addScaledVector(aim, slx * Us).addScaledVector(d3, SP.hw(P, 1, slx) * rad);
      this.tube(nc, A, B, 0, 0.8 * Us, Lb.mix(col, HOTc, 0.6), 200 / 255 * aC, 0);
    }
    this.pt('front', O); if (k < SP.OUT + Th + 8) {   // the shock front
      const aF = k < SP.OUT + Th ? 1 : 1 - (k - SP.OUT - Th) / 8, hw = SP.hw(P, 1, df); A.copy(O).addScaledVector(aim, df * Us);
      this.torus(c, 'ring', A, aim, hw * Us, 1.6, 0, col, 120 / 255 * aF * 1.5, ink);
      this.torus(nc, 'ring', A, aim, hw * Us * 0.97, 0.8, 0, HOTc, 230 / 255 * aF, 0);
    }
  }
  this.pt('split', O); if (aS > 0) {   // the sky split along its line
    const end = Math.min(Lr * 1.6, df * 1.6); B.copy(O).addScaledVector(aim, end * Us);
    this.tube(nc, O, B, 5 * Us, 5 * Us, col, 70 / 255 * aS, 0);
    this.tube(nc, O, B, 1.3 * Us, 1.3 * Us, HOTc, 230 / 255 * aS, 0);
    this.sphere(nc, B, 24 * Us * gk, HOTc, 160 / 255 * aS, 0);
  }
  const fist = A.copy(O).addScaledVector(aim, rf * 3 * easeO(Math.min(1, k / SP.OUT)) * Us).clone();   // the fist and its flash
  this.pt('fist', fist); if (aC > 0) this.sphere(c, fist, rf * 2.4 * Us * gk, col, Math.min(1, 170 / 255 * aC + 0.3), ink);
  this.pt('flash', fist); if (k < SP.FLASH) { const q = k / SP.FLASH, e = easeO(q);
    this.sphere(nc, fist, (30 + 60 * e) * Us * gk, HOTc, 1 - q, 0);
    for (let j = 0; j < 10; j++) { const r = Lb.rngFor(inst.seed, j, 631), th = r() * Math.PI * 2, ph = Math.acos(r() * 2 - 1);
      d3.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      this.tube(nc, fist, B.copy(fist).addScaledVector(d3, (20 + 50 * e) * Us), (7 + 10 * e) * 0.3 * Us, 0, HOTc, 240 / 255 * (1 - q), 0); } }
};
/* ---- 3D sword FX (Daniel 2026-11-25, batch 2 "sword slashes + crescents") ----
   Slash-family techniques (every SWORDFX.CUTS style incl. the combos), straight_slash, crescent_wave, the six crescent
   styles, forward_thrust and the `arc` kind. The blade itself is a BAND: FX Studio's crescent outline (outer rim -> inner
   edge, slice by slice) given a real bevelled thickness (blade_thick_pct of its width, a lens section) with its tail fading
   per vertex, an aura band round it, a white-hot leading edge and (crescents) a dark core and flame tongues off its back.
   Around it: the head glint, air lines, the afterglow path, sparks (thrown out of the plane too, with gravity), hit marks,
   launch bursts, X glints, embers, end shards, the drag's contact point and the moonfall's slam on the floor. Ground
   crescents (drag / fall) stand on the floor (strike_ground). Hits stay FX Studio's own (unchanged). */
const BAND_MAX = 64, BAND_IX = [];
function bandIndex(flip) {
  if (BAND_IX[flip]) return BAND_IX[flip];
  // 6 vertices a row: the +nz face (outer, ridge, inner) and the -nz face (inner, ridge, outer), each face its own
  // vertices so it shades flat-bright with a light ridge (shared edges made the whole face fall into the shade band)
  const ix = [];
  for (let i = 0; i < BAND_MAX - 1; i++) for (const r of [0, 1, 3, 4]) {
    const a = i * 6 + r, b = a + 1, c = a + 6, d = b + 6;
    if (flip) ix.push(a, b, c, b, d, c); else ix.push(a, c, b, b, c, d);
  }
  return (BAND_IX[flip] = new THREE.BufferAttribute(new Uint16Array(ix), 1));
}
function bandGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BAND_MAX * 18), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(BAND_MAX * 18), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(BAND_MAX * 6), 1).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(bandIndex(0)); return g;
}
const BLADE_STYLES = ['straight_slash', 'crescent_wave', 'forward_thrust'];
function bladeKind(fx) {
  if (!fx) return '';
  if (fx.prim === 'arc') return 'arc';
  if (fx.prim !== 'technique') return '';
  const s = fx.params && fx.params.style, SW = G.SWORDFX, CR = G.CRESCENTFX;
  if (SW && SW.CUTS[s]) return 'slash';
  if (s === 'straight_slash') return 'line';
  if (s === 'crescent_wave') return 'wave';
  if (s === 'forward_thrust') return 'thrust';
  if (CR && CR.STYLES.indexOf(s) >= 0) return 'crescent';
  return '';
}
const _bm = new THREE.Vector3(), _bo = new THREE.Vector3(), _bs = new THREE.Vector3(), _bc = new THREE.Vector3();
/* rows [{O, I, th (m), a}] -> a closed lens-section band (outer, +nz face, inner, -nz face) */
Runner.prototype.band = function (c, rows, nz, rgb, alpha, ink) {
  const n = Math.min(BAND_MAX, rows.length); if (n < 2 || alpha <= 0.004) return null;
  const t = this.paint(this.toon('band', 0), c, rgb, alpha, ink), g = t.m.geometry, P = g.attributes.position.array, A = g.attributes.aA.array;
  for (let i = 0; i < BAND_MAX; i++) {
    const r = rows[Math.min(i, n - 1)], th = Math.max(0, r.th || 0), a = r.a == null ? 1 : Math.max(0, Math.min(1, r.a)), k = i * 18;
    _bm.copy(r.O).add(r.I).multiplyScalar(0.5);
    const V = [r.O, null, r.I, r.I, null, r.O];
    for (let j = 0; j < 6; j++) {
      const q = k + j * 3;
      if (V[j]) { P[q] = V[j].x; P[q + 1] = V[j].y; P[q + 2] = V[j].z; }
      else { const sg = j === 1 ? th : -th; P[q] = _bm.x + nz.x * sg; P[q + 1] = _bm.y + nz.y * sg; P[q + 2] = _bm.z + nz.z * sg; }
      A[i * 6 + j] = a;
    }
  }
  // winding so the faces point out (the ink hull inflates along the normals)
  const r0 = rows[0], r1 = rows[n - 1];
  _bs.copy(r1.O).add(r1.I).sub(r0.O).sub(r0.I); _bo.copy(rows[n >> 1].O).sub(rows[n >> 1].I);
  const flip = _bc.crossVectors(_bs, _bo).dot(nz) > 0 ? 1 : 0;
  if (g.index !== bandIndex(flip)) g.setIndex(bandIndex(flip));
  g.attributes.position.needsUpdate = true; g.attributes.aA.needsUpdate = true;
  g.computeVertexNormals(); g.setDrawRange(0, (n - 1) * 24);
  t.bc = (t.bc || new THREE.Vector3()).set(0, 0, 0); for (let i = 0; i < n; i++) t.bc.add(rows[i].O).add(rows[i].I); t.bc.multiplyScalar(0.5 / n);   // its centre (partPass)
  [t.m, t.h].forEach(x => { x.position.set(0, 0, 0); x.quaternion.identity(); x.scale.set(1, 1, 1); x.material.uniforms.uTaper.value = 0; });
  return t;
};
// a thin lens-section line through world points pts, half width r (m)
Runner.prototype.line3 = function (c, pts, r, nz, rgb, alpha, ink, aFn) {
  if (pts.length < 2 || r <= 0) return null;
  const rows = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], tg = _bs.copy(b).sub(a);
    const n = _bo.crossVectors(tg, nz); if (n.lengthSq() < 1e-12) n.set(0, 1, 0); n.normalize();
    return {O: p.clone().addScaledVector(n, r), I: p.clone().addScaledVector(n, -r), th: r, a: aFn ? aFn(i / (pts.length - 1)) : 1};
  });
  return this.band(c, rows, nz, rgb, alpha, ink);
};
// a diamond streak A -> B (thick in the middle), as two cones
Runner.prototype.diamond3 = function (c, A, B, w, rgb, a, ink) {
  const M = _bm.copy(A).add(B).multiplyScalar(0.5).clone();
  this.tube(c, A, M, 0, w, rgb, a, ink); this.tube(c, M, B, w, 0, rgb, a, ink);
};
// FX Studio's hit marks (swordfx hitMarks): an X glint, a ring and a flash where each hit landed
Runner.prototype.hitMarks3 = function (inst, xf, WP, col, u2, dirf, gk) {
  const Lb = SLib(), Gm = G.SWORDFX.geo, c = inst._c, nc = noCore(c), Us = xf.Us, t = inst.age, HOTc = [255, 255, 255];
  this.pt('hit_marks'); (inst.tq_hits || []).forEach(h => {
    const k = t - h[2]; if (k < 0 || k >= Gm.HIT_MARK_LIFE) return;
    const u0 = dirf ? dirf(h[2]) : u2, f = 1 - k / Gm.HIT_MARK_LIFE, e = easeO(k / 4), L = (18 + 10 * e) * Us, C = WP(h[0], h[1]);
    [u0, FXK.rot(u0.slice(), 70)].forEach(u => {
      const d = this.dir3(xf, u);
      this.diamond3(nc, C.clone().addScaledVector(d, -L), C.clone().addScaledVector(d, L), 1.6 * Us * f + 0.01, col, 220 / 255 * f, 0);
    });
    this.torus(nc, 'ring', C, _cf, (4 + 20 * easeO(k / Gm.HIT_MARK_LIFE)) * Us, 0.5, 0, col, 200 / 255 * f, 0);
    this.sphere(nc, C, 14 * Us * f * gk, HOTc, 230 / 255 * f, 0);
  });
};
Runner.prototype.dir3 = function (xf, u) { const d = xf.ax.clone().multiplyScalar(u[0]).addScaledVector(xf.ay, -u[1]); return d.lengthSq() > 1e-12 ? d.normalize() : d.copy(xf.ax); };
// a 2D spark (start, 2D velocity, drag, age, gravity px/tick^2) thrown out of the plane by vz, streaked along its motion
Runner.prototype.spark3 = function (c, xf, P0, vx, vy, vz, drag, k, grav, len, r, rgb, a, gy) {
  const Us = xf.Us, fd = SLib().dragDist(drag, k), dk = Math.pow(drag, k);
  const v = this.dir3(xf, [vx, vy]).multiplyScalar(Math.hypot(vx, vy) * Us).addScaledVector(xf.az, vz * Us);
  const B = P0.clone().addScaledVector(v, fd); B.y -= 0.5 * grav * k * k * Us;
  const cv = v.clone().multiplyScalar(dk); cv.y -= grav * k * Us;
  const A = B.clone().addScaledVector(cv, -len);
  if (gy != null && B.y < gy + 0.03) { B.y = gy + 0.03; A.y = Math.max(A.y, gy + 0.03); }
  this.tube(c, A, B, 0, r, rgb, a, 0);
};
Runner.prototype.drawBlade = function (l, inst, xf) {
  const kind = inst._s3, Lb = SLib(), cs = kind === 'arc' ? FXK.colorPair(inst.fx, this.lut) : Lb.colours(inst, this.host), c = inst._c, gk = c.strike_glow_pct / 100;
  const gy = c.strike_ground ? l.groundY : null;
  let dy = 0;
  if (kind === 'crescent' && c.strike_ground && G.CRESCENTFX.onGround(inst)) {   // a ground crescent stands on the floor
    const gp = G.CRESCENTFX.groundPoint(inst, 1); dy = l.groundY + 0.02 - this.w3(inst, xf, gp[0], gp[1], 0, _bc).y;
  }
  const WP = (x, y, o) => { o = this.w3(inst, xf, x, y, 0, o || new THREE.Vector3()); o.y += dy; return o; };
  const A = {l, inst, xf, WP, col: cs[0], bright: cs[1], deep: cs[2] || cs[0], gk, gy, kth: c.blade_thick_pct / 100};
  if (kind === 'slash') this.slash3(A);
  else if (kind === 'line') this.sline3(A);
  else if (kind === 'wave') this.wave3(A);
  else if (kind === 'crescent') this.crescent3(A);
  else if (kind === 'thrust') this.thrust3(A);
  else if (kind === 'arc') this.arc3(A);
};
/* slash family (swordfx drawSlash / drawCut / drawCross) */
Runner.prototype.slash3 = function (A) {
  const {inst, xf, WP, col, bright, gk} = A, SW = G.SWORDFX, Gm = SW.geo, Lb = SLib(), P = inst.fx.params, fr = Lb.frame(inst);
  const starts = Gm.cutStarts(P), end = Lb.swing(P) + Gm.fadeT(P) + Gm.SPARK_LIFE, geos = starts.map((s, ci) => new Gm.SlashGeo(inst, 1, ci));
  starts.forEach((s, ci) => { const t = inst.age - s; if (t >= 0 && t < end) this.cut3(A, geos[ci], fr, t, ci); });
  if (P.style === 'combo_cross') this.cross2(A, fr, geos, starts);
  const dirf = starts.length > 1 ? b => { let ci = 0; starts.forEach((s, i) => { if (s <= b) ci = i; }); return fr.d(geos[ci].d[0], geos[ci].d[1]); } : null;
  this.hitMarks3(inst, xf, WP, col, fr.d(geos[0].d[0], geos[0].d[1]), dirf, gk);
};
Runner.prototype.cut3 = function (A, g, fr, t, ci) {
  const {inst, xf, WP, col, bright, gk, gy, kth} = A, Lb = SLib(), P = inst.fx.params, c = inst._c, nc = noCore(c), Us = xf.Us, nz = xf.az, ink = c.toon_ink_m, HOTc = [255, 255, 255];
  const st = g.state(t), tail = st[0], head = st[1], ga = st[2], R = g.R, Ts = g.Ts, sl = g.slices(t);
  const W = (s, r) => { const q = g.local(s, r), p = fr.w(q[0], q[1]); return WP(p[0], p[1]); };
  if (sl.length) {
    this.pt('glow'); if (t <= Ts + 6) { const bf = ga * (t <= Ts ? 1 : 1 - (t - Ts) / 6); this.sphere(nc, W(tail + (head - tail) * 0.7, R), Math.min(0.9 * R, 36) * Us * gk * 0.8, col, 80 / 255 * bf, 0); }
    const hz = 5;
    this.pt('aura'); this.band(nc, sl.map(q => ({O: W(q[0], R + 0.3 * q[2] + hz), I: W(q[0], R - 0.7 * q[2] - hz), th: q[2] * kth * Us * 0.3, a: ga * Math.pow(q[1], 0.9)})), nz, col, 70 / 255, 0);
    this.pt('blade'); this.band(c, sl.map(q => ({O: W(q[0], R + 0.3 * q[2]), I: W(q[0], R - 0.7 * q[2]), th: q[2] * kth * Us * 0.5, a: ga * Math.pow(q[1], 0.9)})), nz, Lb.mix(col, bright, 0.55), 235 / 255, ink);
    this.pt('edge'); this.band(nc, sl.map(q => { const e = Math.max(1.2, 0.3 * q[2]); return {O: W(q[0], R + 0.3 * q[2] + 0.3), I: W(q[0], R + 0.3 * q[2] - e), th: q[2] * kth * Us * 0.55, a: Math.pow(ga * Math.pow(q[1], 0.9), 1.2)}; }), nz, HOTc, 1, 0);
  }
  this.pt('air_lines'); if (t <= Ts + 4 && head - tail > 0.05) {   // air lines riding the cut
    const sf = t <= Ts ? 1 : 1 - (t - Ts) / 4;
    for (let k = 0, nl = this.xn('air_lines', 3); k < nl; k++) { const r = R + 5 + 4 * k, sa = Math.max(tail, head - 0.45 + 0.1 * k), sb = head - 0.05; if (sb - sa < 0.02) continue;
      const pl = []; for (let j = 0; j < 10; j++) pl.push(W(sa + (sb - sa) * j / 9, r));
      this.line3(nc, pl, 0.55 * Us, nz, col, 120 / 255 * sf * (1 - k * 0.25), 0, u => Math.sin(Math.PI * u)); }
  }
  const k2 = (t - (Ts - 1)) / 10;   // the whole path, glowing as it ends
  this.pt('path'); if (k2 >= 0 && k2 < 1) { const path = []; for (let j = 0; j < 25; j++) path.push(W(j / 24, R + 0.1 * g.W));
    this.line3(nc, path, 1.75 * Us, nz, col, 160 / 255 * (1 - k2), 0); this.line3(nc, path, 0.6 * Us, nz, HOTc, Math.pow(1 - k2, 2), 0); }
  const k3 = (t - Ts) / 12;   // a pressure line widening off it
  this.pt('pressure'); if (k3 >= 0 && k3 < 1) { const rr = R * (1 + 0.35 * easeO(k3)), pw = []; for (let j = 0; j < 21; j++) pw.push(W(0.1 + 0.8 * j / 20, rr));
    this.line3(nc, pw, (1 * (1 - k3) + 0.1) * Us, nz, col, 130 / 255 * (1 - k3), 0, u => Math.sin(Math.PI * u)); }
  this.pt('glint'); if (t <= Ts + 3) {   // the head glint
    const fa = t <= Ts ? 1 : 1 - (t - Ts) / 3, hp = W(head, R), pp = W(Math.max(0, head - 0.03), R), u = hp.clone().sub(pp); if (u.lengthSq() < 1e-10) u.copy(xf.ax); u.normalize();
    this.sphere(c, hp, 7 * Us * gk, col, Math.min(1, 200 / 255 * fa + 0.2), ink * 0.5); this.sphere(nc, hp, 6 * Us * gk, HOTc, fa, 0);
    const v = _bo.crossVectors(u, nz).normalize().clone();
    this.diamond3(nc, hp.clone().addScaledVector(u, -16 * Us), hp.clone().addScaledVector(u, 16 * Us), 0.9 * Us, HOTc, 230 / 255 * fa, 0);
    this.diamond3(nc, hp.clone().addScaledVector(v, -6 * Us), hp.clone().addScaledVector(v, 6 * Us), 0.7 * Us, HOTc, 230 / 255 * fa, 0);
  }
  this.pt('sparks'); const nsp = Math.max(0, Math.round(16 * (+P.density || 1)));   // sparks thrown off the edge, out of the plane too
  for (let i = 0; i < nsp; i++) {
    const rg = Lb.rngFor(inst.seed, i, 7 + 100 * ci), b = 1 + rg() * (Ts - 1), life = 10 + rg() * 10, kk = t - b; if (kk < 0 || kk >= life) continue;
    const sb2 = easeO(b / Ts), q0 = g.local(sb2, R + 0.2 * g.W), q1 = g.local(Math.min(1, sb2 + 0.02), R + 0.2 * g.W), p0 = fr.w(q0[0], q0[1]), p1 = fr.w(q1[0], q1[1]);
    let tx = p1[0] - p0[0], ty = p1[1] - p0[1]; const nn = Math.hypot(tx, ty) || 1; tx /= nn; ty /= nn;
    const ph = g.phi(sb2), rd = fr.d(ph[0], ph[1]), sp = rg.uniform(2.5, 6.5), out = rg.uniform(0.1, 0.7), vz = rg.uniform(-0.8, 0.8) * sp, q = kk / life;
    this.spark3(nc, xf, WP(p0[0], p0[1]), (tx + rd[0] * out) * sp, (ty + rd[1] * out) * sp, vz, 0.88, kk, 0.22, 1.6, 0.8 * Us, Lb.mix(HOTc, col, q), 1 - q, gy);
  }
};
Runner.prototype.cross2 = function (A, fr, geos, starts) {   // combo_cross: the X flaring where the two cuts cross
  const {inst, xf, WP, col, gk} = A, Lb = SLib(), Gm = G.SWORDFX.geo, c = inst._c, nc = noCore(c), Us = xf.Us, HOTc = [255, 255, 255];
  const a = inst.age - (starts[1] + Lb.swing(inst.fx.params)); if (a < 0 || a >= Gm.CROSS_LIFE) return;
  const ga = geos[0], gb = geos[1], pa = ga.local(0.5, ga.R), pb = gb.local(0.5, gb.R), m = fr.w((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2), C = WP(m[0], m[1]);
  const q = a / Gm.CROSS_LIFE, e = easeO(a / 6), L = (0.9 + 0.5 * e) * ga.R * Us; this.pt('cross', C);
  [ga, gb].forEach(gg => { const d = this.dir3(xf, fr.d(gg.d[0], gg.d[1]));
    this.diamond3(c, C.clone().addScaledVector(d, -L), C.clone().addScaledVector(d, L), 3 * Us * (1 - q) + 0.01, col, 230 / 255 * (1 - q), c.toon_ink_m * 0.5); });
  this.sphere(nc, C, (20 + 26 * e) * Us * (1 - q) * gk, HOTc, 240 / 255 * (1 - q), 0);
  this.torus(nc, 'ring', C, xf.az, (8 + 0.9 * ga.R * easeO(q)) * Us, 0.6, 0, col, 200 / 255 * (1 - q), 0);
  for (let i = 0; i < 10; i++) { const r = Lb.rngFor(inst.seed, i, 31), life = 10 + 8 * r(); if (a >= life) continue;
    const an = r.uniform(0, Math.PI * 2), sp = r.uniform(3, 8), qq = a / life;
    this.spark3(nc, xf, C, Math.cos(an) * sp, Math.sin(an) * sp, r.uniform(-1, 1) * sp, 0.86, a, 0, 1.8, 0.75 * Us, Lb.mix(HOTc, col, qq), 1 - qq, null); }
};
/* straight_slash (slashline.js) */
Runner.prototype.sline3 = function (A) {
  const {inst, xf, WP, col, bright, gk, gy, kth} = A, Lb = SLib(), SL = G.SLASHLINE, P = inst.fx.params, t = inst.age, c = inst._c, nc = noCore(c), Us = xf.Us, nz = xf.az, ink = c.toon_ink_m, HOTc = [255, 255, 255];
  const S = SL.size(inst, 1), g = new SL.Geo(inst, S), fr = Lb.frame(inst), Ts = Lb.swing(P), hd = SL.hold(P);
  const sp = SL.span(P, t), lo = sp[0], hi = sp[1], head = sp[2], ga = sp[3], wf = sp[4];
  const AT = s => { const p = fr.w.apply(fr, g.at(s)); return WP(p[0], p[1]); };
  const E = (s, off) => { const p = g.at(s), tg = g.tangent(s), q = fr.w(p[0] - tg[1] * off, p[1] + tg[0] * off); return WP(q[0], q[1]); };
  if (t < Ts + hd + SL.fade(P) && hi - lo > 0.004 && ga > 0.01) {
    const sl = SL.slices(g, lo, hi, wf), uA = s => head !== null && hi > lo ? 1 - Math.abs(s - head) / Math.max(1e-6, hi - lo) : 0.7;
    this.pt('glow'); if (t <= Ts + 6) this.sphere(nc, AT((lo + hi) / 2), Math.min(0.45 * g.L, 40 * S) * Us * gk * 0.8, col, 80 / 255 * (t <= Ts ? 1 : 1 - (t - Ts) / 6) * ga, 0);
    const hz = 5 * S;
    this.pt('aura'); this.band(nc, sl.map(q => ({O: E(q[0], 0.5 * q[1] + hz), I: E(q[0], -0.5 * q[1] - hz), th: q[1] * kth * Us * 0.3, a: ga * (0.35 + 0.65 * uA(q[0]))})), nz, col, 70 / 255, 0);
    this.pt('blade'); this.band(c, sl.map(q => ({O: E(q[0], 0.5 * q[1]), I: E(q[0], -0.5 * q[1]), th: q[1] * kth * Us * 0.5, a: ga * (0.35 + 0.65 * uA(q[0]))})), nz, Lb.mix(col, bright, 0.55), 235 / 255, ink);
    this.pt('edge'); this.band(nc, sl.map(q => { const e = Math.max(0.8 * S, 0.22 * q[1]); return {O: E(q[0], e * 0.5), I: E(q[0], -e * 0.5), th: q[1] * kth * Us * 0.56, a: Math.pow(ga * (0.35 + 0.65 * uA(q[0])), 1.2)}; }), nz, HOTc, 1, 0);
    this.pt('air_lines'); if (t <= Ts + 4) { const sf = t <= Ts ? 1 : 1 - (t - Ts) / 4;
      for (let k = 0, nl = this.xn('air_lines', 2); k < nl; k++) [1, -1].forEach(sd => { const off = sd * (g.W * 0.5 + (5 + 5 * k) * S), a0 = lo + (hi - lo) * (0.1 + 0.1 * k), a1 = hi - (hi - lo) * 0.05; if (a1 - a0 < 0.02) return;
        const pl = []; for (let j = 0; j < 10; j++) pl.push(E(a0 + (a1 - a0) * j / 9, off));
        this.line3(nc, pl, 0.55 * S * Us, nz, col, 110 / 255 * sf * (1 - 0.35 * k), 0, u => Math.sin(Math.PI * u)); }); }
  }
  const k2 = (t - (Ts - 1)) / 10;
  this.pt('path'); if (k2 >= 0 && k2 < 1) { const path = []; for (let j = 0; j < 25; j++) path.push(AT(j / 24));
    this.line3(nc, path, 1.75 * S * Us, nz, col, 160 / 255 * (1 - k2), 0); this.line3(nc, path, 0.6 * S * Us, nz, HOTc, Math.pow(1 - k2, 2), 0); }
  const k3 = (t - Ts) / 12;
  this.pt('pressure'); if (k3 >= 0 && k3 < 1) { const off3 = g.W * 0.5 + 18 * S * easeO(k3);
    [1, -1].forEach(sd => { const pl = []; for (let j = 0; j <= 20; j++) pl.push(E(0.1 + 0.8 * j / 20, sd * off3));
      this.line3(nc, pl, (0.9 * S * (1 - k3) + 0.1) * Us, nz, col, 110 / 255 * (1 - k3), 0, u => Math.sin(Math.PI * u)); }); }
  const frm = SL.from_(P);
  this.pt('glint'); if (t <= Ts + 3) { const fa = t <= Ts ? 1 : 1 - (t - Ts) / 3, kk = Lb.easeOut3(Math.min(t, Ts) / Ts);
    (frm === 'end' ? [1 - kk] : frm === 'centre' ? [0.5 - 0.5 * kk, 0.5 + 0.5 * kk] : [kk]).forEach(hs => {
      const hp = AT(hs); let u = this.dir3(xf, fr.d.apply(fr, g.tangent(hs))); if (frm === 'end' || (frm === 'centre' && hs < 0.5)) u.negate();
      this.sphere(c, hp, 7 * S * Us * gk, col, Math.min(1, 200 / 255 * fa + 0.2), ink * 0.5); this.sphere(nc, hp, 6 * S * Us * gk, HOTc, fa, 0);
      const v = _bo.crossVectors(u, nz).normalize().clone();
      this.diamond3(nc, hp.clone().addScaledVector(u, -16 * S * Us), hp.clone().addScaledVector(u, 16 * S * Us), 0.9 * S * Us, HOTc, 230 / 255 * fa, 0);
      this.diamond3(nc, hp.clone().addScaledVector(v, -6 * S * Us), hp.clone().addScaledVector(v, 6 * S * Us), 0.7 * S * Us, HOTc, 230 / 255 * fa, 0); }); }
  this.pt('sparks'); const nSp = Math.max(0, Math.round(16 * (+P.density || 1)));
  for (let i = 0; i < nSp; i++) {
    const r = Lb.rngFor(inst.seed, i, 211), b = 1 + r() * (Ts - 1), life = 10 + r() * 10, kt = t - b; if (kt < 0 || kt >= life) continue;
    const kb = Lb.easeOut3(b / Ts), sb = frm === 'end' ? 1 - kb : frm === 'centre' ? 0.5 + (i % 2 ? 0.5 : -0.5) * kb : kb;
    const p0 = fr.w.apply(fr, g.at(sb)), td = fr.d.apply(fr, g.tangent(sb)); let tx = td[0], ty = td[1];
    if (frm === 'end' || (frm === 'centre' && i % 2 === 0)) { tx = -tx; ty = -ty; }
    const side = r.uniform(-0.7, 0.7), spd = r.uniform(2.5, 6.5) * S, vz = r.uniform(-0.8, 0.8) * spd, q = kt / life;
    this.spark3(nc, xf, WP(p0[0], p0[1]), (tx - ty * side) * spd, (ty + tx * side) * spd, vz, 0.88, kt, 0.22 * S, 1.6, 0.8 * S * Us, Lb.mix(HOTc, col, q), 1 - q, gy);
  }
  this.hitMarks3(inst, xf, WP, col, SL.cutDir(inst), null, gk);
};
/* one crescent moon in 3D (crescentfx blade / swordfx drawWave): fr = its 2D frame (w(x, y)) */
Runner.prototype.moon3 = function (A, fr, R, W, k, tl, mi, fade, half) {
  const {inst, xf, WP, col, deep, gk, kth} = A, Lb = SLib(), CR = G.CRESCENTFX, c = inst._c, nc = noCore(c), Us = xf.Us, nz = xf.az, ink = c.toon_ink_m, HOTc = [255, 255, 255];
  if (fade <= 0) return;
  const ph = (inst.seed % 1000) * 0.01 + mi * 1.7, pts = CR.pts(R, W, k, 20, half), P3 = (x, y) => { const p = fr.w(x, y); return WP(p[0], p[1]); };
  const rowsAt = (o0, o1, thk) => pts.map(q => ({O: P3(q[1][0] - q[2][0] * q[3] * o0, q[1][1] - q[2][1] * q[3] * o0), I: P3(q[1][0] - q[2][0] * q[3] * o1, q[1][1] - q[2][1] * q[3] * o1), th: q[3] * kth * Us * thk}));
  this.pt('aura'); this.band(nc, pts.map(q => ({O: P3(q[1][0] + q[2][0] * 6 * k, q[1][1] + q[2][1] * 6 * k), I: P3(q[1][0] - q[2][0] * (q[3] + 4 * k), q[1][1] - q[2][1] * (q[3] + 4 * k)), th: q[3] * kth * Us * 0.3})), nz, col, 80 / 255 * fade, 0);
  this.pt('blade'); this.band(c, rowsAt(0, 1, 0.5), nz, Lb.mix(col, HOTc, 0.25), 235 / 255 * fade, ink);
  const e = half ? pts.length : pts.length - 2;   // the dark core, standing just proud of both faces
  this.pt('core'); this.band(nc, pts.slice(2, e).map(q => { const mm = q[3] * (0.88 + 0.2 * Lb.flame(q[0], tl, ph)); return {O: P3(q[1][0] - q[2][0] * q[3] * 0.3, q[1][1] - q[2][1] * q[3] * 0.3), I: P3(q[1][0] - q[2][0] * mm, q[1][1] - q[2][1] * mm), th: q[3] * kth * Us * 0.56}; }), nz, Lb.mix(deep, col, 0.3), 240 / 255 * fade, 0);
  const front = []; pts.forEach(q => { if (Math.abs(q[0]) < 0.85) front.push(P3(q[1][0], q[1][1])); });
  this.pt('edge'); this.line3(nc, front, 1.1 * k * Us, nz, HOTc, fade, 0, u => Math.pow(Math.sin(Math.PI * u), 0.5));
  this.pt('tongues'); const nTg = this.xn('tongues', 11);
  for (let i = 0; i < nTg; i++) {   // flame tongues off its back, fanning out of the plane
    const v = nTg > 1 ? -0.9 + 1.8 * i / (nTg - 1) : 0, r = Lb.rngFor(inst.seed, i, 17 + 40 * mi), u1 = r.uniform(0.6, 1.4), u2 = r.uniform(3.4, 5.2), zf = r.uniform(-0.45, 0.45);
    if (half && v > 0.05) continue;
    const a = v * CR.K.ARC_DEG * D, dx = Math.cos(a), dy = Math.sin(a), ww = W * k * Math.pow(1 - Math.pow(Math.abs(v), 1.8), 0.85);
    const bx = (CR.K.CX * R + R * dx) * k - dx * ww * 0.8, by = R * dy * k - dy * ww * 0.8;
    const ln = (18 + 30 * Lb.flame(v, tl, ph + i) * u1) * k * (1 - 0.45 * Math.abs(v));
    const ux = -1, uy = 0.6 * v + 0.25 * Math.sin(tl * 0.7 + i * 1.7 + mi), n = Math.hypot(ux, uy);
    const B0 = P3(bx, by), B1 = P3(bx + ux / n * ln, by + uy / n * ln).addScaledVector(nz, zf * ln * Us);
    this.tube(nc, B0, B1, u2 * k * Us * 0.5, 0, col, 170 / 255 * fade, 0);
  }
  const mid = half ? pts[pts.length - 1] : pts[pts.length >> 1]; this.pt('glow');
  this.sphere(nc, P3(mid[1][0], mid[1][1]), 20 * k * Us * gk * 0.7, col, 130 / 255 * fade, 0);
};
// launch flash (crescentfx burst): glow, a cross-cut diamond and a ring (flat < 1 = lying on the ground)
Runner.prototype.burst3 = function (A, x, y, vx, vy, t, flat) {
  const {inst, xf, WP, col, gk} = A, nc = noCore(inst._c), Us = xf.Us, HOTc = [255, 255, 255]; if (t < 0 || t >= 14) return;
  const q = t / 14, e = easeO(q), C = WP(x, y), d = this.dir3(xf, [vx, vy]); this.pt('bursts', C);
  this.sphere(nc, C, (14 + 30 * e) * Us * gk, col, 160 / 255 * (1 - q), 0);
  this.diamond3(nc, C.clone().addScaledVector(d, -45 * Us), C.clone().addScaledVector(d, 45 * Us), 2 * Us * (1 - q) + 0.01, col, 220 / 255 * (1 - q), 0);
  this.diamond3(nc, C.clone().addScaledVector(d, -40 * Us), C.clone().addScaledVector(d, 40 * Us), 0.7 * Us * (1 - q) + 0.01, HOTc, 1 - q, 0);
  this.torus(nc, 'ring', C, flat != null && flat < 1 ? UPV : xf.az, (6 + 26 * e) * Us, 0.6, 0, col, 180 / 255 * (1 - q), 0);
};
// an X glint where blades cross / split (crescentfx cross)
Runner.prototype.xglint3 = function (A, x, y, f, a, life, size) {
  const {inst, xf, WP, col, gk} = A, nc = noCore(inst._c), Us = xf.Us, HOTc = [255, 255, 255], C = WP(x, y), q = a / life, e = easeO(a / 5), ln = size * (0.7 + 0.5 * e) * Us;
  this.pt('x_glints', C); [38, -38].forEach(dg => { const d = this.dir3(xf, FXK.rot([f[0], f[1]], dg));
    this.diamond3(inst._c, C.clone().addScaledVector(d, -ln), C.clone().addScaledVector(d, ln), 1.7 * Us * (1 - q) + 0.01, col, 230 / 255 * (1 - q), inst._c.toon_ink_m * 0.5); });
  this.sphere(nc, C, (10 + 16 * e) * Us * (1 - q) * gk, HOTc, 230 / 255 * (1 - q), 0);
  this.torus(nc, 'ring', C, xf.az, (6 + size * 0.8 * easeO(q)) * Us, 0.6, 0, col, 190 / 255 * (1 - q), 0);
};
// a blade shattering where it ended (crescentfx shards): spinning 3D diamond chips
Runner.prototype.shards3 = function (A, fr, R, k, mi, a, half, cnt) {
  const {inst, xf, WP, col, gk} = A, Lb = SLib(), CR = G.CRESCENTFX, c = inst._c, Us = xf.Us, HOTc = [255, 255, 255], q = a / CR.K.SHARD_LIFE; if (q >= 1 || a < 0) return;
  const ff = 1 - Math.min(1, a / 10), cp = fr.w((CR.K.CX + 1) * R * k * 0.5, half ? -0.4 * R * k : 0);
  this.pt('shards', WP(cp[0], cp[1])); this.sphere(noCore(c), WP(cp[0], cp[1]), 40 * k * Us * ff * gk * 0.7, HOTc, 200 / 255 * ff, 0);
  for (let i = 0; i < cnt; i++) {
    const r = Lb.rngFor(inst.seed, i, 91 + 40 * mi); let v = r.uniform(-0.9, 0.9); const j1 = r.uniform(-0.4, 0.4), j2 = r.uniform(-0.4, 0.4), sp = r.uniform(2, 6);
    const rot = r.uniform(0, Math.PI * 2) + r.uniform(-0.25, 0.25) * a, ln = r.uniform(7, 12) * (0.6 + 0.4 * k), vz = r.uniform(-0.7, 0.7) * sp;
    if (half) v = -Math.abs(v);
    const an = v * CR.K.ARC_DEG * D, p = fr.w((CR.K.CX * R + R * Math.cos(an)) * k, R * Math.sin(an) * k), dd = fr.d(Math.cos(an) + j1, Math.sin(an) + j2), fd = Lb.dragDist(0.93, a);
    const X = WP(p[0], p[1]).addScaledVector(this.dir3(xf, dd), sp * fd * Us * Math.hypot(dd[0], dd[1])).addScaledVector(xf.az, vz * fd * Us); X.y -= 0.05 * a * a * Us;
    const tn = this.paint(this.toon('shard', 0), c, Lb.mix(col, HOTc, 0.35), 1 - q, c.toon_ink_m * 0.6);
    [tn.m, tn.h].forEach(x => { x.position.copy(X); x.rotation.set(rot, rot * 0.7 + i, a * 0.2); x.scale.set(ln * Us, 2.4 * Us * (1 - q) + 0.01, 1.2 * Us); x.material.uniforms.uTaper.value = 0; });
  }
};
// embers shed off the blades' backs (crescentfx embers), as small glowing chips (capped)
Runner.prototype.embers3 = function (A, list, R, W) {
  const {inst, xf, WP, col, deep} = A, Lb = SLib(), CR = G.CRESCENTFX, P = inst.fx.params, nc = noCore(inst._c), Us = xf.Us, HOTc = [255, 255, 255], t = inst.age;
  const per = Math.max(0, Math.round(3 * (+P.density || 1) / Math.sqrt(Math.max(1, list.n)))); if (!per) return;
  let left = 40; this.pt('embers');
  for (let b = t - 1; b >= Math.max(0, t - CR.K.EMBER_LIFE) && left > 0; b--) {
    const mo = list.at(b);
    for (const m of mo) {
      const mi = m[0], fr = m[1], k = m[2], half = m[5]; if (m[6] >= 0) continue;
      for (let j = 0; j < per && left > 0; j++) {
        const r = Lb.rngFor(inst.seed, b * 16 + mi, 300 + j), life = 14 + 16 * r(), a = t - b; let v = r.uniform(-0.9, 0.9); const bv = r.uniform(0.5, 2.5), pv = r.uniform(-1.2, 1.2);
        if (a >= life) continue; if (half) v = -Math.abs(v);
        const an = v * CR.K.ARC_DEG * D, ww = W * Math.pow(1 - Math.pow(Math.abs(v), 1.8), 0.85);
        const s = fr.w((CR.K.CX * R + R * Math.cos(an) - Math.cos(an) * ww) * k, (R * Math.sin(an) - Math.sin(an) * ww) * k), vv = fr.d(-bv, pv), fd = Lb.dragDist(0.93, a);
        const X = WP(s[0] + vv[0] * fd, s[1] + vv[1] * fd).addScaledVector(xf.az, Math.sin(b * 1.7 + j * 2.3 + mi) * 1.6 * fd * Us); X.y -= 0.5 * 0.18 * a * a * Us;
        const q = a / life, ec = q < 0.5 ? Lb.mix(HOTc, col, Math.min(1, q * 2)) : Lb.mix(col, deep, (q - 0.5) * 2);
        this.sphere(nc, X, 1.6 * Us * (1 - q * 0.5), ec, 230 / 255 * (1 - q), 0); left--;
      }
    }
  }
};
/* crescent_wave (swordfx drawWave): one travelling moon */
Runner.prototype.wave3 = function (A) {
  const {inst, xf, WP, col, gk} = A, Lb = SLib(), Gm = G.SWORDFX.geo, P = inst.fx.params, t = inst.age, g = new Gm.WaveGeo(inst, 1), fr = Lb.frame(inst), Us = xf.Us, nc = noCore(inst._c);
  const L = g.L, k = g.grow(t), fade = t < L ? 1 : 1 - Lb.cl((t - L) / 8), f = inst.tq_f, o0 = inst.tq_o;
  const spd = Math.hypot(inst.x - o0[0], inst.y - o0[1]) / Math.max(1, Math.min(t, L)), posAt = b => { b = Math.min(b, L); return [o0[0] + f[0] * spd * b, o0[1] + f[1] * spd * b]; };
  const aim = this.dir3(xf, f);
  this.pt('pressure'); for (let b = 0; b <= Math.min(t, L); b += 8) { const a = t - b; if (a >= 14) continue;   // pressure rings left along its path
    const e = easeO(a / 14), cc = posAt(b); this.torus(nc, 'ring', WP(cc[0] - f[0] * 0.2 * g.R, cc[1] - f[1] * 0.2 * g.R), aim, (0.9 + 0.6 * e) * g.R * k * Us, 0.3, 0, col, 90 / 255 * (1 - a / 14), 0); }
  this.burst3(A, o0[0], o0[1], fr.vx, fr.vy, t);
  if (fade > 0) {
    this.pt('afterimages'); for (let j = 1, na = this.xn('afterimages', 3); j <= na; j++) { const ox = -spd * 2.2 * j, frj = {w: (x, y) => fr.w(x + ox, y)}, pts = G.CRESCENTFX.pts(g.R, g.W, k, 20, false);   // afterimages
      this.band(nc, pts.map(q => ({O: WP.apply(null, frj.w(q[1][0], q[1][1])), I: WP.apply(null, frj.w(q[1][0] - q[2][0] * q[3], q[1][1] - q[2][1] * q[3])), th: q[3] * A.kth * Us * 0.3})), xf.az, col, 55 / 255 / j * fade, 0); }
    this.moon3(A, fr, g.R, g.W, k, t, 0, fade, false);
  }
  this.embers3(A, {n: 1, at: b => { if (b >= L) return []; const p = posAt(b); return [[0, new Lb.Frame(p[0], p[1], f, inst.tq_m), g.grow(b), 1, b, false, -1]]; }}, g.R, g.W);
  if (t >= L) this.shards3(A, fr, g.R, k, 0, t - L, false, 10);
  this.hitMarks3(inst, xf, WP, col, f, null, gk);
};
/* the six crescent styles (crescentfx draw) */
Runner.prototype.crescent3 = function (A) {
  const {inst, xf, WP, col, gk, gy} = A, Lb = SLib(), CR = G.CRESCENTFX, P = inst.fx.params, st = P.style, t = inst.age, R = +P.radius, W = +P.thickness, Us = xf.Us;
  const c = inst._c, nc = noCore(c), HOTc = [255, 255, 255], f = inst.tq_f, m = inst.tq_m, o = inst.tq_o, nx = -f[1] * m, ny = f[0] * m, Lf = CR.activeTicks(P);
  // under the blades: launch flashes, crossing glints, the moonfall's mark
  if (st === 'crescent_drag') this.burst3(A, o[0], o[1] + CR.gp(inst, 1), 0, -1, t, 0.4);
  else if (st === 'crescent_helix' || st === 'crescent_split' || st === 'crescent_return') this.burst3(A, o[0], o[1], nx, ny, t);
  const spd = CR.spd(inst);
  if (st === 'crescent_helix' && spd > 0.01) {
    const d0 = CR.reach(inst, 1), wv = Math.max(0.25, +(P.weaves == null ? 2 : P.weaves));
    for (let j = 1; j < 40; j++) { const sj = j * d0 / wv, tj = sj / spd; if (tj >= Lf) break; const a = t - tj; if (a >= 0 && a < 10) this.xglint3(A, o[0] + f[0] * sj, o[1] + f[1] * sj, f, a, 10, 0.8 * R); }
  } else if (st === 'crescent_split' && spd > 0.01) {
    const ss = Lb.cl(+(P.split_pct == null ? 45 : P.split_pct) / 100) * CR.reach(inst, 1), a = t - ss / spd;
    if (a >= 0 && a < 14 && ss / spd < Lf) { this.xglint3(A, o[0] + f[0] * ss, o[1] + f[1] * ss, f, a, 14, 1.5 * R); this.xglint3(A, o[0] + f[0] * ss, o[1] + f[1] * ss, [nx, ny], a, 14, R); }
  } else if (st === 'crescent_scatter') {
    this.pt('bursts'); CR.scatterPlan(inst, P, CR.count(P)).forEach(pl => { const a2 = t - pl[0]; if (a2 < 0 || a2 >= 8) return;
      const q = a2 / 8, d = FXK.rot([f[0], f[1]], pl[1] * m), ln = 38 * pl[3], C = WP(o[0], o[1]);
      this.sphere(nc, C, (10 + 18 * easeO(q)) * Us * gk, col, 150 / 255 * (1 - q), 0);
      this.diamond3(nc, WP(o[0] + d[1] * ln, o[1] - d[0] * ln), WP(o[0] - d[1] * ln, o[1] + d[0] * ln), 1.5 * Us * (1 - q) + 0.01, col, 220 / 255 * (1 - q), 0);
      this.diamond3(nc, C, WP(o[0] + d[0] * ln * 1.6, o[1] + d[1] * ln * 1.6), 0.7 * Us * (1 - q) + 0.01, HOTc, 240 / 255 * (1 - q), 0); });
  } else if (st === 'crescent_fall') {
    const ti = CR.impactTick(P), g = CR.groundPoint(inst, 1);
    this.pt('target_mark'); if (t < ti) { const u = t / ti, rx = R * (1.6 - 0.5 * u), G0 = WP(g[0], g[1]), th = +(P.fall_angle_deg == null ? 18 : P.fall_angle_deg) * D, hh = (+P.length || 0) + 2 * R;
      this.torus(nc, 'ring', G0, UPV, rx * Us, 0.5, 0, col, (60 + 160 * u) / 255, 0); this.torus(nc, 'ring', G0, UPV, rx * 0.55 * Us, 0.5, 0, HOTc, 140 / 255 * u * u, 0);
      this.tube(nc, WP(g[0] - Math.sin(th) * m * hh, g[1] - Math.cos(th) * hh), G0, 0.4 * Us * (1 + u), 0.6 * Us * (1 + u), col, (30 + 90 * u) / 255, 0);
      this.sphere(nc, G0, (8 + 14 * u) * Us * gk, col, 120 / 255 * u, 0); }
  }
  const mo = CR.moons(inst, 1, t);
  this.pt('afterimages'); const nAf = this.xn('afterimages', 3);
  (st === 'crescent_fall' && t > CR.impactTick(P) + 1 ? [] : Array.from({length: nAf}, (_, i) => nAf - i)).forEach(j => {   // afterimages
    CR.moons(inst, 1, t - 2 * j).forEach(q => { if (q[6] >= 0) return; const now = mo.find(z => z[0] === q[0]); if (!now || now[3] <= 0) return;
      const pts = CR.pts(R, W, q[2], 20, q[5]), fr = q[1];
      this.band(nc, pts.map(p => { const a = fr.w(p[1][0], p[1][1]), b = fr.w(p[1][0] - p[2][0] * p[3], p[1][1] - p[2][1] * p[3]); return {O: WP(a[0], a[1]), I: WP(b[0], b[1]), th: p[3] * A.kth * Us * 0.3}; }), xf.az, col, 55 / 255 / j * now[3], 0); });
  });
  mo.forEach(q => { if (q[3] > 0) this.moon3(A, q[1], R, W, q[2], q[4], q[0], q[3], q[5]); });
  const n = ['crescent_helix', 'crescent_scatter', 'crescent_split'].indexOf(st) >= 0 ? CR.count(P) : 1;
  this.embers3(A, {n, at: b => CR.moons(inst, 1, b)}, R, W);
  if (st === 'crescent_drag') this.drag3(A, mo, R, W);
  else if (st === 'crescent_fall') this.fall3(A, mo, R, W);
  const cnt = mo.length <= 1 ? 10 : 6;
  mo.forEach(q => { if (q[6] >= 0) this.shards3(A, q[1], R, q[2], q[0], q[6], q[5], cnt); });
  this.hitMarks3(inst, xf, WP, col, f, null, gk);
};
// the ground drag: wind streaks off the fin, the white-hot contact point, sparks / chips thrown back along the floor
Runner.prototype.drag3 = function (A, mo, R, W) {
  const {inst, xf, WP, col, gk, gy} = A, Lb = SLib(), CR = G.CRESCENTFX, P = inst.fx.params, t = inst.age, Us = xf.Us, c = inst._c, nc = noCore(c), HOTc = [255, 255, 255];
  const f = inst.tq_f, m = inst.tq_m, Lf = CR.activeTicks(P), dens = +P.density || 1, sx = (m >= 0 ? 1 : -1) * Math.max(Math.abs(f[0]), 0.3), gp = CR.gp(inst, 1);
  if (t < Lf && mo.length) {
    const fr = mo[0][1], k = mo[0][2];
    this.pt('drag_streaks'); for (let j = 0; j < Math.round(6 * dens); j++) {
      const slot = Math.floor((t + j * 3) / 5), r = Lb.rngFor(inst.seed, slot, 600 + j), v = -r.uniform(0.05, 0.92), ln = r.uniform(1.4, 3.6) * R, rise = r.uniform(-0.18, 0.1);
      const u = ((t + j * 3) % 5) / 5, an = v * CR.K.ARC_DEG * D, ww = W * k * Math.pow(1 - Math.pow(Math.abs(v), 1.8), 0.85);
      const p0 = fr.w((CR.K.CX * R + R * Math.cos(an)) * k - Math.cos(an) * ww - u * 0.5 * R, R * Math.sin(an) * k), p1 = [p0[0] - sx * ln * (0.4 + 0.6 * u), p0[1] - f[1] * ln * (0.4 + 0.6 * u) + rise * ln];
      this.tube(nc, WP(p1[0], p1[1]), WP(p0[0], p0[1]), 0, (0.5 + 0.7 * (1 - Math.abs(v))) * Us, col, 150 / 255 * Math.sin(Math.PI * u), 0);
    }
    const g = CR.groundPoint(inst, 1), G0 = WP(g[0], g[1]), fl = 0.75 + 0.25 * Math.sin(t * 1.9 + (inst.seed % 97));
    this.pt('contact', G0); this.sphere(nc, G0, 26 * k * Us * gk * 0.7, col, 170 / 255 * fl, 0); this.sphere(nc, G0, 11 * k * Us * gk, HOTc, fl, 0);
    this.torus(nc, 'ring', G0, UPV, 0.9 * R * k * Us, 0.5, t * 0.3, col, 150 / 255 * fl, 0);
  }
  const per = Math.max(0, Math.round(4 * dens)), grav = 0.34;
  for (let b = Math.max(0, t - 20); b < Math.min(t, Lf); b++) {
    const pp = inst.tq_path[Math.max(0, Math.min(inst.tq_path.length - 1, b))], px = pp[0], py = pp[1] + gp, P0 = WP(px, py);
    for (let j = 0; j < per; j++) {
      const r = Lb.rngFor(inst.seed, b, 500 + j), life = 8 + 12 * r(), a = t - b, bv = r.uniform(1.5, 7.5), up = r.uniform(0.6, 5.5), side = r.uniform(-1, 1), chip = r() < 0.3; if (a >= life) continue;
      const q = a / life, vz = side * 2.5;
      this.pt(chip ? 'chips' : 'sparks'); if (chip) { const fd = Lb.dragDist(0.9, a), X = P0.clone().addScaledVector(this.dir3(xf, [-sx, 0]), bv * fd * Us).addScaledVector(xf.az, vz * fd * Us);
        X.y += Math.max(0, up * fd - 0.5 * grav * a * a) * Us;
        const tn = this.paint(this.toon('shard', 0), c, Lb.mix(col, HOTc, 0.2), 1 - q, c.toon_ink_m * 0.5);
        [tn.m, tn.h].forEach(x => { x.position.copy(X); x.rotation.set(a * 0.4 + j, b, a * 0.3); x.scale.setScalar(2 * Us * (1 - q * 0.4)); x.material.uniforms.uTaper.value = 0; }); }
      else this.spark3(nc, xf, P0, -sx * bv + side * 0.4, -f[1] * bv - up, vz, 0.9, a, grav, 1.9, 0.75 * Us, Lb.mix(HOTc, col, q), 1 - q, gy);
    }
  }
};
// the moonfall: speed lines as it drops, then the slam on the floor
Runner.prototype.fall3 = function (A, mo, R, W) {
  const {inst, xf, WP, col, gk, gy} = A, Lb = SLib(), CR = G.CRESCENTFX, P = inst.fx.params, t = inst.age, Us = xf.Us, c = inst._c, nc = noCore(c), HOTc = [255, 255, 255];
  const m = inst.tq_m, ti = CR.impactTick(P), th = +(P.fall_angle_deg == null ? 18 : P.fall_angle_deg) * D, ax = Math.sin(th) * m, ay = Math.cos(th), g = CR.groundPoint(inst, 1), G0 = WP(g[0], g[1]);
  if (t >= CR.K.FALL_WIND && t < ti && mo.length) {
    const fr = mo[0][1], k = mo[0][2];
    this.pt('speed_lines'); for (let j = 0; j < 7; j++) { const r = Lb.rngFor(inst.seed, Math.floor(t / 2), 700 + j), yy = r.uniform(-0.95, 0.95) * R * k, ln = r.uniform(1.2, 3.2) * R, p0 = fr.w(CR.K.CX * R * k - 0.2 * R, yy);
      this.tube(nc, WP(p0[0] - ax * ln, p0[1] - ay * ln).addScaledVector(xf.az, r.uniform(-0.6, 0.6) * R * Us), WP(p0[0], p0[1]), 0, 0.7 * Us, col, 150 / 255, 0); }
  }
  const a = t - ti; if (a < 0 || a >= 24) return;
  const q = a / 24, e = easeO(a / 9), ff = 1 - Math.min(1, a / 10);
  this.pt('slam', G0); this.sphere(nc, G0, (30 + 50 * e) * Us * gk, HOTc, 240 / 255 * ff, 0);
  this.sphere(nc, G0, 2.2 * R * (0.5 + 0.5 * e) * Us * gk, col, 150 / 255 * (1 - q), 0);
  const hh = ((+P.length || 0) * 0.6 + 2.5 * R) * (1 - 0.3 * q);   // the light pillar along its fall
  this.diamond3(nc, G0, WP(g[0] - ax * hh, g[1] - ay * hh), ((0.5 * W + 6) * ff + 0.3) * Us * 0.5, col, 200 / 255 * ff, 0);
  this.diamond3(nc, G0, WP(g[0] - ax * hh * 0.92, g[1] - ay * hh * 0.92), ((0.16 * W + 2) * ff + 0.2) * Us * 0.5, HOTc, ff, 0);
  this.pt('shock', G0); for (let j = 0; j < 3; j++) { const aa = a - j * 3; if (aa < 0) continue; const qq = aa / 20; if (qq >= 1) continue;
    this.torus(j ? nc : c, 'ring', G0, UPV, (0.5 + 2.3 * easeO(qq)) * R * (1 + 0.25 * j) * Us, 0.5, 0, j ? col : HOTc, 220 / 255 * (1 - qq), j ? 0 : c.toon_ink_m * 0.5); }
  this.pt('shards', G0); for (let i = 0; i < Math.max(0, Math.round(18 * (+P.density || 1))); i++) {   // shards thrown up all round
    const r = Lb.rngFor(inst.seed, i, 720), life = 12 + 12 * r(), an = -Math.PI * r.uniform(0.08, 0.92), sp = r.uniform(3, 10), ln = r.uniform(5, 11); if (a >= life) continue;
    const az = r() * Math.PI * 2, hz = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)), fd = Lb.dragDist(0.92, a), q2 = a / life;
    const X = G0.clone().addScaledVector(hz, Math.cos(an) * sp * fd * Us * Math.sign(Math.cos(an) || 1)).addScaledVector(UPV, Math.max(0, -Math.sin(an) * sp * fd - 0.15 * a * a) * Us);
    const tn = this.paint(this.toon('shard', 0), c, Lb.mix(col, HOTc, 0.3), 1 - q2, c.toon_ink_m * 0.5);
    [tn.m, tn.h].forEach(x => { x.position.copy(X); x.rotation.set(a * 0.3 + i, az, a * 0.2); x.scale.set(ln * Us, 1.1 * Us * (1 - q2) + 0.01, 1.1 * Us); x.material.uniforms.uTaper.value = 0; });
  }
};
/* forward_thrust (swordfx drawThrust): a tapered spear of light */
Runner.prototype.thrust3 = function (A) {
  const {inst, xf, WP, col, bright, gk, gy} = A, Lb = SLib(), Gm = G.SWORDFX.geo, P = inst.fx.params, t = inst.age, fr = Lb.frame(inst), c = inst._c, nc = noCore(c), Us = xf.Us, HOTc = [255, 255, 255], ink = c.toon_ink_m;
  const Lmax = +P.length, Wd = +P.thickness, T = Gm.thrTimes(P), l = Gm.thrLen(P, t, Lmax), O = WP(inst.x, inst.y), aim = this.dir3(xf, inst.tq_f), dens = +P.density || 1;
  this.pt('charge', O); if (t < T[0] + 1) { const cp = Lb.cl(t / T[0]), fa = t < T[0] ? 1 : 0.5; this.tube(nc, O.clone().addScaledVector(aim, -14 * cp * Us), O, 0, 1 * Us, Lb.mix(col, HOTc, cp), 200 / 255 * fa, 0);
    this.sphere(nc, O, (5 + 8 * cp) * Us * gk, HOTc, 220 / 255 * fa, 0); }
  this.pt('speed_lines', O); if (t >= T[0] && t < T[1] + 6) { const fa = t < T[1] ? 1 : 1 - (t - T[1]) / 6, reach = t < T[1] ? l : Lmax;   // speed lines all round it
    for (let i = 0; i < Math.max(0, Math.round(7 * dens)); i++) { const r = Lb.rngFor(inst.seed, i, 21), side = r.uniform(-2.4, 2.4) * Wd, su0 = r.uniform(0, 0.45), su1 = Math.min(1, su0 + r.uniform(0.3, 0.55)), az = r() * Math.PI * 2;
      const off = coneDir(aim, 90, az, new THREE.Vector3()).multiplyScalar(Math.abs(side) * Us);
      this.tube(nc, O.clone().addScaledVector(aim, su0 * reach * Us).add(off), O.clone().addScaledVector(aim, su1 * reach * Us).add(off), 0, 0.55 * Us, Lb.mix(col, HOTc, 0.4), 150 / 255 * fa, 0); } }
  if (l > 1) {
    const segs = 4, at = u => O.clone().addScaledVector(aim, u * l * Us);
    for (let j = 0; j < segs; j++) { const u0 = j / segs, u1 = (j + 1) / segs, h0 = Gm.thrHw(u0, Wd) * Us, h1 = Gm.thrHw(u1, Wd) * Us;
      this.pt('aura', O); this.tube(nc, at(u0), at(u1), h0 * 1.6, h1 * 1.6, col, 110 / 255, 0);
      this.pt('blade', O); this.tube(c, at(u0), at(u1), h0, h1, Lb.mix(col, bright, u1), 225 / 255, ink);
      this.pt('edge', O); this.tube(nc, at(u0), at(u1), h0 * 0.35, h1 * 0.35, HOTc, 1, 0); }
    const tip = at(1); this.pt('glint', tip); this.sphere(nc, tip, 8 * Us * gk, col, 110 / 255, 0); this.sphere(nc, tip, 7 * Us * gk, HOTc, 230 / 255, 0);
    const v = coneDir(aim, 90, 0, new THREE.Vector3());
    this.diamond3(nc, tip.clone().addScaledVector(aim, -14 * Us), tip.clone().addScaledVector(aim, 14 * Us), 0.6 * Us, HOTc, 230 / 255, 0);
    this.diamond3(nc, tip.clone().addScaledVector(v, -5 * Us), tip.clone().addScaledVector(v, 5 * Us), 0.6 * Us, HOTc, 230 / 255, 0);
    this.sphere(nc, O, 7 * Us * gk, col, 150 / 255, 0);
  }
  const a = t - T[1];
  if (a >= 0 && a < 12) {   // pressure rings round the point + sparks thrown forward
    const q = a / 12, e = easeO(q), tip = O.clone().addScaledVector(aim, Lmax * Us); this.pt('pressure', tip);
    this.torus(nc, 'ring', tip, aim, (5 + 22 * e) * Us, 0.4, 0, col, 220 / 255 * (1 - q), 0);
    this.torus(nc, 'ring', O.clone().addScaledVector(aim, Lmax * (0.72 - 0.1 * e) * Us), aim, (4 + 14 * e) * Us, 0.4, 0, HOTc, 160 / 255 * (1 - q), 0);
    this.sphere(nc, tip, 22 * Us * (1 - q) * gk, HOTc, 210 / 255 * (1 - q), 0);
    this.pt('sparks', tip); for (let i = 0; i < Math.max(0, Math.round(10 * dens)); i++) { const r = Lb.rngFor(inst.seed, i, 23), life = 9 + 7 * r(); if (a >= life) continue;
      const dg = r.uniform(-35, 35), sp = r.uniform(3, 8), qq = a / life, d3 = coneDir(aim, Math.abs(dg), r() * Math.PI * 2, new THREE.Vector3()), fd = Lb.dragDist(0.86, a), dk = Math.pow(0.86, a);
      const B = tip.clone().addScaledVector(d3, sp * fd * Us); this.tube(nc, B.clone().addScaledVector(d3, -sp * dk * 1.5 * Us), B, 0, 0.6 * Us, Lb.mix(HOTc, col, qq), 1 - qq, 0); }
  }
  this.pt('pierced', O); if (t >= T[2] && t < T[3] + Gm.THR_FADE) { const q = (t - T[2]) / (Gm.THR_RETRACT + Gm.THR_FADE), bt = O.clone().addScaledVector(aim, Lmax * Us);   // the pierced line, hanging
    this.tube(nc, O, bt, (1.3 * (1 - q) + 0.15) * Us, (1.3 * (1 - q) + 0.15) * Us, col, 150 / 255 * (1 - q), 0);
    this.tube(nc, O, bt, 0.5 * Us, 0.5 * Us, HOTc, 220 / 255 * (1 - q) * (1 - q), 0); }
  this.hitMarks3(inst, xf, WP, col, inst.tq_f, null, gk);
};
/* the `arc` kind (FXK arcSegs): a crescent band round its centre, its tail fading, a white core */
Runner.prototype.arc3 = function (A) {
  const {inst, xf, WP, col, kth} = A, P = inst.fx.params, c = inst._c, nc = noCore(c), Us = xf.Us, segs = FXK.arcSegs(inst, 1), R = +P.radius;
  if (!segs.length) return;
  const rows = [], core = [];
  segs.slice().sort((p, q) => p[5] - q[5]).forEach((q, i, arr) => {
    const ends = i === arr.length - 1 ? [q[0], q[0] + q[1]] : [q[0]];
    ends.forEach(a0 => { const a = a0 * D, dx = Math.cos(a), dy = -Math.sin(a), w = q[2], cw = P.width * P.core_width * (0.25 + 0.75 * q[3]);
      rows.push({O: WP(inst.x + dx * (R + w / 2), inst.y + dy * (R + w / 2)), I: WP(inst.x + dx * (R - w / 2), inst.y + dy * (R - w / 2)), th: w * kth * Us * 0.5, a: q[4] / 255});
      core.push({O: WP(inst.x + dx * (R + cw / 2), inst.y + dy * (R + cw / 2)), I: WP(inst.x + dx * (R - cw / 2), inst.y + dy * (R - cw / 2)), th: w * kth * Us * 0.56, a: q[4] / 255 * P.core_alpha}); });
  });
  this.pt('blade'); this.band(c, rows, xf.az, col, 1, c.toon_ink_m);
  this.pt('edge'); this.band(nc, core, xf.az, [255, 255, 255], 1, 0);
};
/* ---- 3D gunfire + ki barrage (Daniel 2026-11-26, batch 3 of "more 3D FX") ----
   The ten GUNFX styles (machine gun, shotgun, magnum, charged blast, dual pistols, sniper rail, gatling, rocket barrage,
   drill bullet, thunder bullet) and STRIKEFX's ki barrage. Rounds fly exactly where FX Studio puts them (GUNFX.geo.rounds,
   STRIKEFX.ki.shots), so hits are unchanged; each is rebuilt in 3D: tracers / pellets / slugs = tapered streaks with a
   hot head (slugs wrapped in rifling rings), the orb = a sphere with ghosts and spinning rings, the rocket = a steel
   missile with fins, an exhaust flame and a smoke trail, the drill = a cone with spiral wind, the thunder bullet = a
   jagged 3D lightning trail. Muzzles: flash, star, prongs fanned in 3D, the shotgun's flash cone, pressure rings, the gun
   kata's swing. Around them: brass / shells tumbling out and bouncing on the floor, smoke, the gatling's spinning barrels,
   the charged blast's gathering orb, the sniper's laser + reticle (facing the camera) and its rail with a true 3D helix.
   Impacts: sparks thrown back in a cone, the heavy hit (3D spike star, shock rings across the line), fireballs, lightning
   dropping from the sky, drill shards. Ki: comet shots, hand glows, flashes, detonations with smoke piling up. */
function gunKind(fx) {
  if (!fx || fx.prim !== 'technique') return '';
  const s = fx.params && fx.params.style;
  if (G.GUNFX && G.GUNFX.STYLES.indexOf(s) >= 0) return 'gun';
  return s === 'ki_barrage' ? 'ki' : '';
}
// jagged lightning in 3D from A to B (offsets in both directions across the line)
function jag3(inst, key, A, B, n, amp) {
  const r = SLib().rngFor(inst.seed, key, 700), d = B.clone().sub(A), u = d.clone().normalize();
  const p1 = Math.abs(u.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0); p1.cross(u).normalize(); const p2 = u.clone().cross(p1);
  const pts = [A.clone()];
  for (let m = 1; m < n; m++) pts.push(A.clone().addScaledVector(d, m / n).addScaledVector(p1, r.uniform(-1, 1) * amp).addScaledVector(p2, r.uniform(-1, 1) * amp));
  pts.push(B.clone()); return pts;
}
// a polyline of tubes (lightning, arcs)
Runner.prototype.poly3 = function (c, pts, r, rgb, a) { for (let i = 1; i < pts.length; i++) this.tube(c, pts[i - 1], pts[i], r, r, rgb, a, 0); };
// smoke / dust puffs (gunfx puffs): grey balls drifting out and rising, fading in then out
Runner.prototype.puffs3 = function (inst, key, C, a, life, n, size, rgb, rise, Us) {
  if (a < 0 || a >= life || n <= 0) return;
  const Lb = SLib(), nc = noCore(inst._c), q = a / life;
  for (let j = 0; j < n; j++) {
    const r = Lb.rngFor(inst.seed, key, 300 + j), an = r.uniform(0, Math.PI * 2), dr = r.uniform(0.2, 1.0) * size * easeO(a / 14);
    const el = r.uniform(-0.6, 0.6), X = C.clone().add(new THREE.Vector3(Math.cos(an) * Math.cos(el), Math.sin(el), Math.sin(an) * Math.cos(el)).multiplyScalar(dr * Us));
    X.y += r.uniform(0.3, 1.0) * rise * a * Us;
    this.sphere(nc, X, size * r.uniform(0.5, 0.9) * (0.5 + 0.8 * easeO(a / 18)) * Us * 0.6, rgb, 0.55 * Math.pow(1 - q, 1.5) * Math.min(1, a / 3), 0);
  }
};
// sparks (gunfx sparks) in a 3D cone round dir
Runner.prototype.sparks3 = function (inst, key, C, dir, cone, a, n, col, spLo, spHi, life0, Us, gy) {
  const Lb = SLib(), nc = noCore(inst._c), HOTc = [255, 255, 255], d3 = new THREE.Vector3();
  for (let j = 0; j < n; j++) {
    const r = Lb.rngFor(inst.seed, key, 500 + j), life = life0 * (0.6 + 0.6 * r()); if (a >= life) continue;
    const dg = Math.abs(r.uniform(-cone, cone)), sp = r.uniform(spLo, spHi), fd = Lb.dragDist(0.86, a), dk = Math.pow(0.86, a), qq = a / life;
    coneDir(dir, dg, r() * Math.PI * 2, d3);
    const B = C.clone().addScaledVector(d3, sp * fd * Us); B.y -= 0.1 * a * a * Us;
    const A = B.clone().addScaledVector(d3, -sp * dk * 1.6 * Us);
    if (gy != null && B.y < gy + 0.03) { B.y = gy + 0.03; A.y = Math.max(A.y, gy + 0.03); }
    this.tube(nc, A, B, 0, 0.65 * Us, Lb.mix(HOTc, col, qq), 1 - qq, 0);
  }
};
// a 3D spike star (gunfx spikes): n spikes round dir's plane + a few out of it
Runner.prototype.star3 = function (inst, key, C, dir, n, rOut, rIn, rgb, a, rot) {
  const Lb = SLib(), nc = noCore(inst._c), d3 = new THREE.Vector3(), r = Lb.rngFor(inst.seed, key, 760);
  for (let j = 0; j < n + 3; j++) {
    if (j < n) coneDir(dir, 90, (rot || 0) + j * Math.PI * 2 / n, d3); else coneDir(dir, r.uniform(10, 60) * (j % 2 ? 1 : -1) + (j % 2 ? 0 : 180), r() * 6.28, d3);
    this.tube(nc, C.clone().addScaledVector(d3, rIn * 0.4), C.clone().addScaledVector(d3, rOut), rIn * 0.45, 0, rgb, a, 0);
  }
};
Runner.prototype.drawGun = function (l, inst, xf) {
  const Lb = SLib(), GF = G.GUNFX, Gm = GF.geo, P = inst.fx.params, st = P.style, g = GF.GUNS[st], t = inst.age, c = inst._c, nc = noCore(c), Us = xf.Us, ink = c.toon_ink_m;
  const cs = Lb.colours(inst, this.host), col = cs[0], deep = cs[2] || cs[0], HOTc = [255, 255, 255], gk = c.strike_glow_pct / 100, gy = c.strike_ground ? l.groundY : null;
  const dens = +P.density || 1, all = Gm.rounds(inst, 1), smoke = Lb.mix(Gm.SMOKE, deep, 0.25), lb = GF.launches(P);
  const WP = (x, y, o) => this.w3(inst, xf, x, y, 0, o || new THREE.Vector3()), D3 = u => this.dir3(xf, u);
  const nDust = Math.max(0, Math.round(g.dust * dens)), nSmoke = Math.max(0, Math.round(g.smoke * dens));
  const hside = new THREE.Vector3().crossVectors(UPV, D3([inst.tq_f[0], 0])).normalize();
  // 1: smoke, casings, rockets
  for (const s of all) {
    const k = t - s.b;
    if (s.j === 0) {
      const h = s.head(0), O = WP(s.ox, s.oy);
      this.pt('smoke', O); if (nSmoke) this.puffs3(inst, s.i * 4 + 2, O.clone().addScaledVector(D3(h), 8 * Us), k, Gm.SMOKE_LIFE, nSmoke, g.flash_px * 0.7, smoke, 0.45, Us);
      this.pt('casings', O); if (g.shells && dens > 0) this.casing3(inst, s.i * 4 + 3, O, D3(h), hside, k, g.shells, Us, gy);
    }
    if (s.look === 'rail') { this.pt('smoke'); inst.tq_imp.forEach((im, n) => this.puffs3(inst, 9100 + n, WP(im[1], im[2]), t - im[0] - Gm.RAIL_DELAY, Gm.SMOKE_LIFE, nDust, +P.thickness * 0.6, smoke, 0.35, Us)); continue; }
    const en = s.end(inst);
    if (s.look === 'rocket') {
      this.pt('smoke'); for (let kp = 0; kp < Math.min(k, en[0] - s.b); kp += Gm.ROCKET_PUFF) { const pp = s.pos(kp); this.puffs3(inst, 20000 + s.i * 64 + Math.floor(kp / Gm.ROCKET_PUFF), WP(pp[0], pp[1]), k - kp, 30, 1, +P.radius * 1.6, smoke, 0.15, Us); }
      if (t < en[0]) this.rocket3(inst, xf, s, k, t, col, Us);
    }
    const bl = Gm.blastAt(inst, s); this.pt('smoke'); if (bl && nDust) this.puffs3(inst, s.i * 4 + 1, WP(bl[1], bl[2]), t - bl[0], Gm.SMOKE_LIFE, nDust, +P.thickness * 0.6 * s.size, smoke, 0.35, Us);
  }
  this.pt('smoke'); if (st === 'gatling' && t > lb[lb.length - 1]) { const mp = Gm.at(inst.tq_path, t);
    for (let m = 0; m < 4; m++) this.puffs3(inst, 9200 + m, WP(mp[0], mp[1] - 4), t - lb[lb.length - 1] - m * 3, Gm.SMOKE_LIFE, Math.max(0, Math.round(2 * dens)), 6, smoke, 0.6, Us); }
  // 2: the gun before / while it fires
  if (st === 'gatling') this.gatling3(inst, xf, P, col, t, lb.filter(b => b <= t).length, lb.length, Us, gk);
  else if (st === 'charged_blast') this.charge3(inst, xf, P, col, Lb.mix(col, HOTc, 0.4), t, lb[0], dens, Us, gk);
  else if (st === 'sniper_rail') this.aim3(inst, xf, P, col, t, lb[0], Us, gk);
  // 3: muzzles, rounds, impacts
  for (const s of all) {
    const k = t - s.b;
    if (s.j === 0) this.muzzle3(inst, xf, g, s, k, col, P, Us, gk);
    if (s.look === 'rail') { this.rail3(inst, xf, s, P, col, t, dens, Us, gk, gy); continue; }
    const en = s.end(inst);
    if (t < en[0]) { this.round3(inst, xf, s, k, t, col, Lb.mix(col, HOTc, 0.25 + s.tint), P, en[1], Us, gk); continue; }
    const bl = Gm.blastAt(inst, s); if (bl) this.gunImpact3(inst, xf, s, t - bl[0], WP(bl[1], bl[2]), bl[3], col, P, dens, Us, gk, gy);
  }
  if (g.look === 'drill') inst.tq_imp.forEach((im, n) => this.heavy3(inst, 9300 + n, WP(im[1], im[2]), D3(inst.tq_f), t - im[0], Gm.IMPACT_LIFE.drill, +P.thickness * Us, dens, col, Us, gk, gy));
};
// a brass casing / shotgun shell kicked out sideways, tumbling, bouncing on the floor
Runner.prototype.casing3 = function (inst, key, O, aim, side, a, kind, Us, gy) {
  const Gm = G.GUNFX.geo, Lb = SLib(), c = inst._c; if (a < 0 || a >= Gm.CASING_LIFE) return;
  const r = Lb.rngFor(inst.seed, key, 200), vb = r.uniform(1.0, 2.2), vu = r.uniform(2.4, 3.8), vs = r.uniform(1.2, 2.6) * (r() < 0.5 ? -1 : 1);
  const X = O.clone().addScaledVector(aim, -vb * a * 0.5 * Us).addScaledVector(side, vs * a * Us); X.y += (vu * a - 0.5 * Gm.CASING_G * a * a) * Us;
  if (gy != null && X.y < gy + 0.02) X.y = gy + 0.02;
  const fade = a < Gm.CASING_LIFE - 8 ? 1 : (Gm.CASING_LIFE - a) / 8, hl = (kind === 2 ? 5.5 : 3.6) / 2 * Us, hw = (kind === 2 ? 2.4 : 1.5) / 2 * Us;
  const rt = r.uniform(0, 6.28) + a * r.uniform(0.35, 0.6), u = new THREE.Vector3(Math.cos(rt), Math.sin(rt * 0.7) * 0.6, Math.sin(rt)).normalize();
  if (kind === 2) { this.tube(c, X.clone().addScaledVector(u, -hl), X.clone().addScaledVector(u, hl * 0.35), hw, hw, Gm.HULL, fade, c.toon_ink_m * 0.4);
    this.tube(c, X.clone().addScaledVector(u, hl * 0.35), X.clone().addScaledVector(u, hl), hw, hw, Gm.BRASS, fade, c.toon_ink_m * 0.4); }
  else this.tube(c, X.clone().addScaledVector(u, -hl), X.clone().addScaledVector(u, hl), hw, hw, Gm.BRASS, fade, c.toon_ink_m * 0.4);
};
Runner.prototype.muzzle3 = function (inst, xf, g, s, k, col, P, Us, gk) {
  if (k >= g.flash || k < 0) return;
  const Lb = SLib(), c = inst._c, nc = noCore(c), HOTc = [255, 255, 255], q = k / g.flash, X = this.w3(inst, xf, s.ox, s.oy, 0, new THREE.Vector3()), u = this.dir3(xf, s.head(0));
  const fs = g.flash_px * s.size * (1 - 0.35 * q) * Us, e = easeO(q), d3 = new THREE.Vector3();
  this.pt('muzzle', X); this.sphere(nc, X, fs * 1.3 * gk, col, 210 / 255 * (1 - q), 0); this.sphere(nc, X, fs * 0.5 * gk * 1.4, HOTc, 1 - q, 0);
  const v = coneDir(u, 90, k * 0.7, new THREE.Vector3());
  this.diamond3(nc, X.clone().addScaledVector(u, -fs * 1.4), X.clone().addScaledVector(u, fs * 1.4), 0.8 * Us, HOTc, 235 / 255 * (1 - q), 0);
  this.diamond3(nc, X.clone().addScaledVector(v, -fs * 0.6), X.clone().addScaledVector(v, fs * 0.6), 0.8 * Us, HOTc, 235 / 255 * (1 - q), 0);
  this.pt('prongs', X); const PR0 = [-28, 0, 28, 28, 28], nPr = this.xn('prongs', 5);
  Array.from({length: nPr}, (_, i) => i < 5 ? PR0[i] : 28).forEach((dg, jj) => {   // prongs fanned round the barrel
    const r = Lb.rngFor(inst.seed, s.i, 120 + jj), ln = fs * (dg === 0 ? 1.2 : 0.75) * r.uniform(0.8, 1.2) * (1 - 0.5 * q);
    coneDir(u, Math.abs(dg), jj * 2.1 + (dg < 0 ? Math.PI : 0), d3);
    this.tube(nc, X, X.clone().addScaledVector(d3, ln), fs * 0.11, 0, Lb.mix(col, HOTc, 0.5), 230 / 255 * (1 - q), 0);
  });
  this.pt('muzzle_rings', X); if (s.look === 'pellet') {   // the shotgun's flash cone + pressure ring
    const half = ((+P.span || 0) * 0.6 + 6) * D, lnc = fs * 2.4 * (0.6 + 0.4 * e);
    this.tube(nc, X, X.clone().addScaledVector(u, lnc), fs * 0.15, Math.tan(half) * lnc, col, 120 / 255 * (1 - q), 0);
    this.torus(nc, 'ring', X.clone().addScaledVector(u, fs * 1.4 * e), u, fs * (0.6 + 1.3 * e), 0.5, 0, HOTc, 200 / 255 * (1 - q), 0);
  } else if (['slug', 'orb', 'rail', 'drill'].indexOf(s.look) >= 0) {
    if (s.look === 'slug') [1, -1].forEach(sd => { const w = coneDir(u, 90, sd > 0 ? 0 : Math.PI, new THREE.Vector3()), J = X.clone().addScaledVector(u, fs * 0.25);
      this.tube(nc, J, J.clone().addScaledVector(w, fs * 0.8), fs * 0.08, 0, HOTc, 220 / 255 * (1 - q), 0); });
    [[0, 1.0], [2, 1.5]].forEach(dk => { const aa = k - dk[0], kk = dk[1]; if (aa < 0) return; const qq = g.flash > dk[0] ? aa / (g.flash - dk[0]) : 1, ee = easeO(qq);
      this.torus(nc, 'ring', X.clone().addScaledVector(u, fs * 0.6 * ee * kk), u, fs * (0.5 + 1.1 * ee) * kk, 0.4, 0, HOTc, 200 / 255 * (1 - qq), 0); });
  } else if (s.look === 'rocket') this.tube(nc, X.clone().addScaledVector(u, -fs * 1.6), X, 0, fs * 0.35, Lb.mix(col, HOTc, 0.3), 200 / 255 * (1 - q), 0);
  if (P.style === 'dual_pistols') {   // gun-kata: the swing arc of the hand that fired
    const sd2 = s.v % 2 === 0 ? 1 : -1, pts = [];
    for (let m = 0; m < 9; m++) pts.push(X.clone().addScaledVector(coneDir(u, (-0.9 + 1.4 * m / 8) * sd2 / D, sd2 > 0 ? Math.PI / 2 : -Math.PI / 2, d3), 14 * Us));
    this.line3(nc, pts, (1 * (1 - q) + 0.15) * Us, xf.az, Lb.mix(col, HOTc, 0.4), 200 / 255 * (1 - q), 0, uu => Math.sin(Math.PI * uu));
  }
};
Runner.prototype.round3 = function (inst, xf, s, k, t, col, tint, P, stopped, Us, gk) {
  const Lb = SLib(), Gm = G.GUNFX.geo, c = inst._c, nc = noCore(c), ink = c.toon_ink_m, HOTc = [255, 255, 255], r = +P.radius * s.size * Us;
  const WPp = p => this.w3(inst, xf, p[0], p[1], 0, new THREE.Vector3()), X = WPp(s.pos(k)), u = this.dir3(xf, s.head(k)), look = s.look;
  const fa = ['tracer', 'pellet', 'slug'].indexOf(look) >= 0 ? (stopped ? 1 : Math.max(0, Math.min(1, (s.flight - k) / Math.max(1, s.flight * Gm.FADE_TAIL)))) : 1;
  if (look === 'tracer' || look === 'pellet') {
    const T = WPp(s.pos(Math.max(0, k - (look === 'tracer' ? Gm.TRACER_TAIL : 1.6))));
    this.pt('trail', X); this.tube(nc, T, X, 0, r * (look === 'tracer' ? 0.75 : 0.6), tint, 230 / 255 * fa, 0);
    this.pt('round', X); this.sphere(c, X, r * 1.2 * gk * 1.4, col, fa, ink * 0.4);
  } else if (look === 'slug') {
    this.pt('rings', X); for (let j = 0; j < 4; j++) { const kj = k - (j + 1) * 0.8; if (kj < 0) break;
      this.torus(nc, 'ring', WPp(s.pos(kj)), u, r * (1.6 + 0.5 * j), 0.5, 0, Lb.mix(col, HOTc, 0.3), 170 / 255 * (1 - j / 4) * fa, 0); }
    const T = WPp(s.pos(Math.max(0, k - 2.6)));
    this.pt('trail', X); this.tube(nc, T, X, 0, r * 0.9, col, 150 / 255 * fa, 0); this.tube(nc, T, X, 0, r * 0.35, HOTc, 230 / 255 * fa, 0);
    this.pt('round', X); _sq.setFromUnitVectors(XV, u); this.sphere(c, X, r * 1.5 * gk * 1.3, col, fa, ink, {q: _sq.clone(), x: 1.6, y: 1, z: 1});
  } else if (look === 'orb') {
    const fl = 0.88 + 0.12 * Math.sin(t * 1.7);
    this.pt('trail', X); [[4, 40], [2, 70]].forEach(ja => this.sphere(nc, WPp(s.pos(Math.max(0, k - ja[0]))), r * 1.8 * gk, col, ja[1] / 255, 0));
    const T = WPp(s.pos(Math.max(0, k - 5))); this.tube(nc, T, X, 0, r * 0.7, col, 120 / 255, 0);
    this.pt('round', X); this.sphere(c, X, r * 1.6 * fl * gk * 1.3, tint, 1, ink);
    this.pt('rings', X); for (let j = 0; j < 2; j++) this.torus(nc, 'ring', X, coneDir(u, 55, t * 0.35 + j * Math.PI, new THREE.Vector3()), r * 1.4, 0.6, t * 0.2, HOTc, 170 / 255, 0);
  } else if (look === 'drill') {
    const R = r, base = X.clone().addScaledVector(u, -R * 0.6), tip = X.clone().addScaledVector(u, R * 2.4);
    this.pt('round', X); this.sphere(nc, X, R * 2.8 * gk * 0.7, col, 0.35, 0);
    this.tube(c, base, tip, R * 1.05, 0, col, 1, ink); this.tube(nc, base, tip, R * 0.6, 0, Lb.mix(col, HOTc, 0.6), 0.9, 0);
    this.pt('grooves', X); const nGr = this.xn('grooves', 4);
    for (let j = 0; j < nGr; j++) {   // spiral grooves turning round the cone
      const pts = []; for (let m = 0; m <= 6; m++) { const pp = m / 6, an = j * Math.PI * 2 / Math.max(1, nGr) + t * Gm.DRILL_SPIN * 6.28 + pp * 3;
        pts.push(base.clone().lerp(tip, pp).addScaledVector(coneDir(u, 90, an, new THREE.Vector3()), R * 1.1 * (1 - pp))); }
      this.poly3(nc, pts, 0.35 * Us, HOTc, 0.8); }
    [1, -1].forEach(sd => { const pts = []; for (let m = 0; m < 15; m++) { const db = m * R * 0.9;   // wind helix behind it
      pts.push(base.clone().addScaledVector(u, -db).addScaledVector(coneDir(u, 90, sd * (t * 0.9 + m * 0.7), new THREE.Vector3()), R * (1.3 - m * 0.06))); }
      this.line3(nc, pts, 0.7 * Us, xf.az, col, 150 / 255, 0, uu => 1 - uu); });
  } else if (look === 'bolt') {
    const d = s.sp * k, d0 = Math.max(0, d - 160), n = Math.max(1, Math.min(24, Math.trunc((d - d0) / Gm.BOLT_SEG) + 1)), rr = Lb.rngFor(inst.seed, s.i, 400 + Math.floor(t / 2)), pts = [];
    for (let m = 0; m < n + 1; m++) { const dm = d0 + (d - d0) * m / n, o = m === n ? 0 : rr.uniform(-7, 7), oz = m === n ? 0 : rr.uniform(-7, 7), w = s.fr.d(Math.cos(s.ang) * dm, Math.sin(s.ang) * dm), h = s.head(k);
      pts.push(this.w3(inst, xf, s.ox + w[0] - h[1] * o, s.oy + w[1] + h[0] * o, oz, new THREE.Vector3())); }
    const flb = 0.7 + 0.3 * Math.sin(t * 2.7 + s.i);
    this.pt('trail', X); this.poly3(nc, pts, 1.3 * Us, col, 150 / 255 * flb); this.poly3(nc, pts, 0.5 * Us, HOTc, 200 / 255 * flb);
    this.pt('round', X); this.sphere(c, X, r * 1.4 * gk * 1.4, Lb.mix(col, HOTc, 0.4), 1, ink * 0.5);
    this.pt('lightning', X); for (let j = 0, nb = this.xn('bolt_arcs', 3); j < nb; j++) { const ra = Lb.rngFor(inst.seed, s.i, 420 + Math.floor(t / 2) * 3 + j), apts = [X.clone()], d3 = new THREE.Vector3(ra.uniform(-1, 1), ra.uniform(-1, 1), ra.uniform(-1, 1)).normalize();
      for (let m = 0; m < 3; m++) { d3.add(new THREE.Vector3(ra.uniform(-0.8, 0.8), ra.uniform(-0.8, 0.8), ra.uniform(-0.8, 0.8))).normalize(); apts.push(apts[m].clone().addScaledVector(d3, r * 1.6)); }
      this.poly3(nc, apts, 0.6 * Us, Lb.mix(col, HOTc, 0.5), 200 / 255); }
  }
};
Runner.prototype.rocket3 = function (inst, xf, s, k, t, col, Us) {
  const Lb = SLib(), Gm = G.GUNFX.geo, c = inst._c, nc = noCore(c), HOTc = [255, 255, 255], r = +inst.fx.params.radius * s.size * Us;
  const p = s.pos(k), X = this.w3(inst, xf, p[0], p[1], 0, new THREE.Vector3()), u = this.dir3(xf, s.head(k)), body = Lb.mix(Gm.STEEL, col, 0.15);
  _sq.setFromUnitVectors(XV, u); const q = _sq.clone();
  this.pt('rocket', X); this.sphere(c, X, r * 0.65, body, 1, c.toon_ink_m * 0.6, {q, x: 2.9, y: 1, z: 1});   // the body
  this.sphere(c, X.clone().addScaledVector(u, r * 1.4), r * 0.5, col, 1, c.toon_ink_m * 0.6);   // the nose band
  const nFin = this.xn('fins', 4);
  for (let j = 0; j < nFin; j++) {   // fins
    const w = coneDir(u, 90, j * Math.PI * 2 / Math.max(1, nFin) + k * 0.15, new THREE.Vector3()), F = X.clone().addScaledVector(u, -r * 1.3).addScaledVector(w, r * 0.7);
    const tn = this.paint(this.toon('shard', 0), c, col, 1, c.toon_ink_m * 0.5);
    [tn.m, tn.h].forEach(x => { x.position.copy(F); x.quaternion.setFromUnitVectors(XV, u); x.scale.set(r * 0.6, r * 0.55, r * 0.09); x.material.uniforms.uTaper.value = 0; });
    x_rot(tn, w, u);
  }
  const r2 = Lb.rngFor(inst.seed, s.i, 140 + t % 16), ln = r * (2.6 + 1.6 * r2()), B = X.clone().addScaledVector(u, -r * 1.8);   // the exhaust
  this.pt('exhaust', B);
  this.tube(nc, B.clone().addScaledVector(u, -ln), B, 0, r * 0.55, col, 220 / 255, 0); this.tube(nc, B.clone().addScaledVector(u, -ln * 0.6), B, 0, r * 0.25, HOTc, 1, 0);
  this.sphere(nc, B, r * 2.2 * 0.5, col, 150 / 255, 0);
};
function x_rot(tn, w, u) {   // stand a fin's flat side along w (its spine along u)
  const m = new THREE.Matrix4().makeBasis(u, w, new THREE.Vector3().crossVectors(u, w));
  [tn.m, tn.h].forEach(x => x.quaternion.setFromRotationMatrix(m));
}
Runner.prototype.gunImpact3 = function (inst, xf, s, a, X, stopped, col, P, dens, Us, gk, gy) {
  const Gm = G.GUNFX.geo, look = s.look, life = Gm.IMPACT_LIFE[look], B = +P.thickness * s.size * Us, nc = noCore(inst._c), HOTc = [255, 255, 255];
  const u = this.dir3(xf, s.head(!stopped ? s.flight : Math.max(0, inst.tq_ki[s.i][0] - s.b))), key = s.i * 4 + 1;
  if (look === 'tracer' || look === 'pellet') {
    if (a >= life) return; const sc = look === 'pellet' ? 0.7 : 1, q = a / life;
    this.pt('impact_flash', X); if (a < 3) this.sphere(nc, X, B * (0.5 + 0.5 * easeO(a / 3)) * sc * gk * 1.4, HOTc, 1 - a / 3, 0);
    this.pt('fireball', X); this.sphere(nc, X, B * (0.8 + 0.8 * easeO(q)) * sc * gk, col, 180 / 255 * (1 - q) * 0.7, 0);
    this.pt('sparks', X); this.sparks3(inst, key, X, u.clone().negate(), 70, a, Math.max(0, Math.round(4 * dens)), col, 2, 5.5, 12, Us, gy);
  } else if (look === 'slug') this.heavy3(inst, key, X, u, a, life, B, dens, col, Us, gk, gy);
  else if (look === 'orb' || look === 'rocket') this.explode3(inst, key, X, a, life, B, dens, col, Us, gk, gy);
  else if (look === 'bolt') this.strike3(inst, key, X, a, life, B, dens, col, Us, gk, gy);
  else if (look === 'drill') this.shatter3(inst, key, X, u, a, life, B, dens, col, Us, gk);
};
Runner.prototype.heavy3 = function (inst, key, X, u, a, life, B, dens, col, Us, gk, gy) {
  if (a < 0 || a >= life) return;
  const Lb = SLib(), nc = noCore(inst._c), HOTc = [255, 255, 255], q = a / life, d3 = new THREE.Vector3();
  this.pt('impact_flash', X); if (a < 5) this.sphere(nc, X, B * (0.6 + 0.8 * easeO(a / 5)) * gk * 1.3, HOTc, 1 - a / 5, 0);
  const nSt = this.xn('star_spikes', 6); this.pt('star', X);
  if (a < 9) { const e = easeO(a / 4), qs = a / 9; this.star3(inst, key, X, u, nSt, B * (0.5 + 0.9 * e), B * (0.2 + 0.2 * e), col, 225 / 255 * (1 - qs), 0.2 * qs);
    this.star3(inst, key + 1, X, u, nSt, B * (0.3 + 0.5 * e), B * (0.12 + 0.1 * e), HOTc, Math.pow(1 - qs, 1.5), 0.2 * qs + 0.5); }
  this.pt('fireball', X); this.sphere(nc, X, B * (0.9 + 0.7 * easeO(q)) * gk, col, 140 / 255 * (1 - q) * 0.6, 0);
  this.pt('shock', X); [[0, 1.0], [3, 1.4]].forEach(dk => { const aa = a - dk[0], k = dk[1]; if (aa < 0) return; const qq = aa / (life - dk[0]), ee = easeO(qq);
    this.torus(nc, 'ring', X.clone().addScaledVector(u, B * 0.4 * ee * k), u, B * (0.3 + 1.5 * ee) * k, 0.4, 0, col, 210 / 255 * (1 - qq), 0); });
  this.pt('star', X); if (a < 11) { const ql = a / 11; for (let j = 0; j < 10; j++) { const r = Lb.rngFor(inst.seed, key, 600 + j), th = r() * 6.28, ph = Math.acos(r() * 2 - 1);
    d3.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)); const r1 = B * (0.4 + 1.5 * easeO(ql)) * r.uniform(0.8, 1.2), ln = B * r.uniform(0.4, 0.8) * (1 - ql);
    this.tube(nc, X.clone().addScaledVector(d3, r1), X.clone().addScaledVector(d3, r1 + ln), 0.5 * Us, 0, Lb.mix(HOTc, col, ql), 230 / 255 * (1 - ql), 0); } }
  this.pt('sparks', X); this.sparks3(inst, key, X, u.clone().negate(), 80, a, Math.max(0, Math.round(9 * dens)), col, 3, 7.5, 18, Us, gy);
};
Runner.prototype.explode3 = function (inst, key, X, a, life, B, dens, col, Us, gk, gy) {
  if (a < 0 || a >= life) return;
  const Lb = SLib(), c = inst._c, nc = noCore(c), HOTc = [255, 255, 255], q = a / life, ee = easeO(a / 9);
  this.pt('impact_flash', X); if (a < 6) this.sphere(nc, X, B * (0.8 + 0.9 * easeO(a / 6)) * gk * 1.3, HOTc, 1 - a / 6, 0);
  this.pt('fireball', X); this.sphere(nc, X, B * (1.0 + 0.9 * ee) * gk, col, 215 / 255 * (1 - q) * 0.6, 0);   // the fireball swelling, its hot heart
  this.sphere(c, X, B * (0.55 + 0.5 * ee) * gk * 1.2, Lb.mix(col, HOTc, 0.6), Math.pow(1 - q, 2), c.toon_ink_m * 0.6);
  for (let j = 0; j < 5; j++) { const r = Lb.rngFor(inst.seed, key, 860 + j), th = r() * 6.28, ph = Math.acos(r() * 2 - 1), d3 = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.abs(Math.cos(ph)) * 0.8, Math.sin(ph) * Math.sin(th));
    this.sphere(c, X.clone().addScaledVector(d3, B * 0.7 * ee), B * r.uniform(0.3, 0.5) * (1 - 0.6 * q) * gk * 1.4, Lb.mix(col, HOTc, 0.25), (1 - q) * 0.85, c.toon_ink_m * 0.5); }   // billows
  this.pt('shock', X); [[0, 1.0, UPV], [4, 1.5, _cf]].forEach(dk => { const aa = a - dk[0]; if (aa < 0) return; const qq = aa / (life - dk[0]);
    this.torus(nc, 'ring', X, dk[2], B * (0.5 + 1.6 * easeO(qq)) * dk[1], 0.5, 0, col, 190 / 255 * (1 - qq), 0); });
  this.pt('sparks', X); this.sparks3(inst, key, X, UPV, 180, a, Math.max(0, Math.round(12 * dens)), col, 3, 8, 22, Us, gy);
};
Runner.prototype.strike3 = function (inst, key, X, a, life, B, dens, col, Us, gk, gy) {   // lightning drops from the sky
  if (a < 0 || a >= life) return;
  const Lb = SLib(), nc = noCore(inst._c), HOTc = [255, 255, 255], q = a / life;
  this.pt('lightning', X); if (a < 10) { const r = Lb.rngFor(inst.seed, key, 800), top = X.clone().add(new THREE.Vector3(r.uniform(-30, 30) * Us, 170 * Us, r.uniform(-30, 30) * Us)), fl = 0.75 + 0.25 * Math.sin(a * 3.1);
    const pts = jag3(inst, key * 64 + Math.floor(a / 2), top, X, 9, 12 * Us); this.poly3(nc, pts, 2.1 * Us, col, 210 / 255 * fl * (1 - a / 10)); this.poly3(nc, pts, 0.8 * Us, HOTc, 1 - a / 10); }
  this.pt('impact_flash', X); if (a < 5) this.sphere(nc, X, B * (0.8 + 0.8 * easeO(a / 5)) * gk * 1.3, HOTc, 1 - a / 5, 0);
  this.pt('fireball', X); this.sphere(nc, X, B * (0.9 + 0.6 * easeO(q)) * gk, col, 160 / 255 * (1 - q) * 0.6, 0);
  const G0 = X.clone(); if (gy != null) G0.y = gy + 0.02;
  this.pt('shock', X); this.torus(nc, 'ring', G0, UPV, B * (0.4 + 1.4 * easeO(q)), 0.5, 0, col, 190 / 255 * (1 - q), 0);
  this.pt('lightning', X); if (a < 14) for (let j = 0; j < 6; j++) { const r2 = Lb.rngFor(inst.seed, key, 820 + j), th = r2() * 6.28, ph = Math.acos(r2() * 2 - 1), ln = B * r2.uniform(0.6, 1.1);
    const E = X.clone().addScaledVector(new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)), ln);
    this.poly3(nc, jag3(inst, key * 64 + 32 + j + Math.floor(a / 2) * 6, X, E, 4, 5 * Us), 0.6 * Us, Lb.mix(col, HOTc, 0.5), 230 / 255 * (1 - a / 14)); }
  this.pt('sparks', X); this.sparks3(inst, key, X, UPV, 60, a, Math.max(0, Math.round(6 * dens)), col, 2.5, 6, 16, Us, gy);
};
Runner.prototype.shatter3 = function (inst, key, X, u, a, life, B, dens, col, Us, gk) {   // the drill bursts into spinning shards
  if (a < 0 || a >= life) return;
  const Lb = SLib(), c = inst._c, nc = noCore(c), HOTc = [255, 255, 255], q = a / life, d3 = new THREE.Vector3();
  this.pt('impact_flash', X); if (a < 5) this.sphere(nc, X, B * (0.6 + 0.6 * easeO(a / 5)) * gk * 1.3, HOTc, 1 - a / 5, 0);
  this.pt('fireball', X); this.sphere(nc, X, B * (0.7 + 0.6 * easeO(q)) * gk, col, 150 / 255 * (1 - q) * 0.6, 0);
  this.pt('shards', X); for (let j = 0; j < Math.max(0, Math.round(8 * dens)); j++) { const r = Lb.rngFor(inst.seed, key, 900 + j), sp = r.uniform(2.5, 6), fd = Lb.dragDist(0.9, a), sz = B * r.uniform(0.15, 0.3);
    coneDir(u, Math.abs(r.uniform(-70, 70)), r() * 6.28, d3); const S = X.clone().addScaledVector(d3, sp * fd * Us), rt = r.uniform(0, 6.28) + a * r.uniform(-0.4, 0.4);
    const tn = this.paint(this.toon('shard', 0), c, Lb.mix(col, HOTc, 0.5), 1 - q, c.toon_ink_m * 0.5);
    [tn.m, tn.h].forEach(x => { x.position.copy(S); x.rotation.set(rt, rt * 0.6 + j, a * 0.3); x.scale.set(sz, sz * 0.5, sz * 0.35); x.material.uniforms.uTaper.value = 0; }); }
};
Runner.prototype.gatling3 = function (inst, xf, P, col, t, fired, total, Us, gk) {   // six barrels turning round the aim
  const Gm = G.GUNFX.geo, Lb = SLib(), c = inst._c, nc = noCore(c), endf = Gm.cad(P) + Gm.hold(P); if (t > endf + Gm.GAT_SPIN_DOWN) return;
  const am = Gm.aim(inst, t), f = am[2], u = this.dir3(xf, f), fade = t <= endf ? 1 : 1 - (t - endf) / Gm.GAT_SPIN_DOWN, phi = Gm.gatPhi(P, t);
  const M = this.w3(inst, xf, am[0] + f[0] * 4, am[1] + f[1] * 4, 0, new THREE.Vector3());
  this.pt('barrels', M); this.torus(c, 'ring', M, u, 6 * Us, 1.2, 0, col, 170 / 255 * fade, c.toon_ink_m * 0.4);
  const nBr = Math.max(1, this.xn('barrels', 6)); for (let j = 0; j < nBr; j++) { const w = coneDir(u, 90, phi + j * Math.PI * 2 / nBr, new THREE.Vector3()), Bp = M.clone().addScaledVector(w, 5 * Us);
    this.tube(c, Bp.clone().addScaledVector(u, -6 * Us), Bp.clone().addScaledVector(u, 4 * Us), 1.1 * Us, 1.1 * Us, Lb.mix(Gm.STEEL, col, 0.3), fade, c.toon_ink_m * 0.4); }
  const heat = fired / Math.max(1, total); this.pt('heat', M);
  this.sphere(nc, M, 10 * Us * gk * 0.8, Lb.mix([255, 90, 30], col, 0.3), 170 / 255 * heat * fade, 0);
  this.sphere(nc, M, 4 * Us * gk * 1.2, Lb.mix([255, 200, 120], [255, 255, 255], 0.3), 200 / 255 * heat * fade, 0);
};
Runner.prototype.charge3 = function (inst, xf, P, col, tint, t, b, dens, Us, gk) {   // the charged blast gathering its orb
  if (t > b) return;
  const Gm = G.GUNFX.geo, Lb = SLib(), c = inst._c, nc = noCore(c), HOTc = [255, 255, 255], c0 = Gm.cad(P), am = Gm.aim(inst, t), f = am[2], u = this.dir3(xf, f);
  const M = this.w3(inst, xf, am[0] + f[0] * 6, am[1] + f[1] * 6, 0, new THREE.Vector3()), R = +P.radius * Us, e = easeO(t / c0), fl = 0.85 + 0.15 * Math.sin(t * 1.3), rr = R * (0.25 + 0.85 * e);
  this.pt('charge_orb', M); this.sphere(nc, M, rr * 2.4 * fl * gk * 0.8, col, 150 / 255 * 0.6, 0); this.sphere(c, M, rr * 1.3 * gk * 1.3, tint, 1, c.toon_ink_m * 0.6);
  const d3 = new THREE.Vector3();
  this.pt('charge_streaks', M); for (let j = 0; j < Math.max(0, Math.round(12 * dens)); j++) {   // streaks pulled in from all round
    const r0 = Lb.rngFor(inst.seed, j, 640), off = r0.uniform(0, Gm.CHARGE_P), cyc = Math.floor((t + off) / Gm.CHARGE_P), p = (((t + off) / Gm.CHARGE_P) % 1 + 1) % 1;
    const r = Lb.rngFor(inst.seed, j, 650 + cyc), th = r.uniform(0, 6.28), ph = Math.acos(r() * 2 - 1), rad = r.uniform(36, 70) * Us;
    d3.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)); const dd = rad * (1 - easeI(p)) + rr * 0.6, d2 = dd + rad * 0.25 * (1 - p);
    this.tube(nc, M.clone().addScaledVector(d3, d2), M.clone().addScaledVector(d3, dd), 0, 0.7 * Us, Lb.mix(col, HOTc, p), 230 / 255 * p, 0);
  }
  this.pt('charge_rings', M); if (t < c0) for (let m = 0; m < 2; m++) { const q = (((t + m * Gm.CHARGE_RING) / (2 * Gm.CHARGE_RING)) % 1 + 1) % 1, rg = 50 * Us * (1 - easeI(q)) + rr * 0.3;
    this.torus(nc, 'ring', M, coneDir(u, m ? 60 : 0, t * 0.2, new THREE.Vector3()), rg, 0.5, 0, col, 180 / 255 * q, 0); }
  else { const a = t - c0; if (a < 5) this.star3(inst, 690, M, _cf, 4, R * 3.2 * (1 - a / 5), R * 0.4, HOTc, 1 - a / 5, Math.PI / 4);
    this.pt('lightning', M); if (e > 0.6) for (let j = 0; j < 2; j++) { const ra = Lb.rngFor(inst.seed, j, 680 + Math.floor(t / 2)); d3.set(ra.uniform(-1, 1), ra.uniform(-1, 1), ra.uniform(-1, 1)).normalize();
      this.poly3(nc, jag3(inst, 690 + Math.floor(t / 2) * 2 + j, M, M.clone().addScaledVector(d3, rr * 2.2), 3, 3 * Us), 0.5 * Us, HOTc, 200 / 255); } }
};
Runner.prototype.aim3 = function (inst, xf, P, col, t, b, Us, gk) {   // the sniper's laser + a reticle facing the camera
  if (t >= b) return;
  const Gm = G.GUNFX.geo, Lb = SLib(), nc = noCore(inst._c), HOTc = [255, 255, 255], am = Gm.aim(inst, t), f = am[2], Lp = +P.length;
  const e = easeO(t / Math.max(1, b)), fl = 0.6 + 0.4 * Math.sin(t * 2.1), O = this.w3(inst, xf, am[0], am[1], 0, new THREE.Vector3());
  let ex = am[0] + f[0] * Lp, ey = am[1] + f[1] * Lp;
  this.pt('laser', O); this.tube(nc, O, this.w3(inst, xf, ex, ey, 0, new THREE.Vector3()), 0.5 * Us, 0.5 * Us, col, 120 / 255 * fl, 0);
  this.tube(nc, O, this.w3(inst, xf, ex, ey, 0, new THREE.Vector3()), 0.22 * Us, 0.22 * Us, HOTc, 150 / 255 * fl, 0);
  if (Gm.tracks(inst)) { const tp = Gm.at(inst.tq_tp, Gm.lockTick(inst, t)); if (Math.hypot(tp[0] - am[0], tp[1] - am[1]) < Lp) { ex = tp[0]; ey = tp[1]; } }
  const E = this.w3(inst, xf, ex, ey, 0, new THREE.Vector3()), rad = (26 - 18 * e) * Us, rt = (1 - e) * Math.PI / 2;
  this.pt('reticle', E); this.torus(nc, 'ring', E, _cf, rad, 0.3, 0, col, 210 / 255, 0);
  for (let j = 0; j < 4; j++) { const an = rt + j * Math.PI / 2, d3 = _cr.clone().multiplyScalar(Math.cos(an)).addScaledVector(_cu, Math.sin(an));
    this.tube(nc, E.clone().addScaledVector(d3, rad * 0.6), E.clone().addScaledVector(d3, rad * 1.4), 0.6 * Us, 0.6 * Us, HOTc, 230 / 255, 0); }
  if (e > 0.8 && t % 4 < 2) this.sphere(nc, E, 4 * Us * gk * 1.4, HOTc, 1, 0);
  this.pt('laser', O); if (b - t <= 6) { const q = (b - t) / 6; this.star3(inst, 691, O, _cf, 4, (14 * (1 - q) + 2) * Us, 1.2 * Us, HOTc, 1 - q, 0); }
};
Runner.prototype.rail3 = function (inst, xf, s, P, col, t, dens, Us, gk, gy) {   // the rail: a beam with a true 3D helix, rings, heavy hits
  const Gm = G.GUNFX.geo, Lb = SLib(), nc = noCore(inst._c), HOTc = [255, 255, 255], k = t - s.b, linger = Math.max(1, Gm.hold(P)); if (k < 0) return;
  const ln = Gm.railLine(s), A = this.w3(inst, xf, ln[0], ln[1], 0, new THREE.Vector3()), Bp = this.w3(inst, xf, ln[2], ln[3], 0, new THREE.Vector3()), u = Bp.clone().sub(A), Lr = u.length(); u.normalize();
  if (k < linger) {
    const q = k / linger, W = +P.radius * (k < 2 ? 2.2 : 1.0) * (1 - q) * Us;
    this.pt('rail', A); this.tube(nc, A, Bp, W * 1.3 + 0.01, W * 1.3 + 0.01, col, 200 / 255 * (1 - q), 0); this.tube(nc, A, Bp, W * 0.5 + 0.01, W * 0.5 + 0.01, HOTc, Math.pow(1 - q, 1.5), 0);
    const amp = +P.radius * (1.8 + 2.4 * easeO(q)) * Us;
    this.pt('helix', A); [0, 1].forEach(sd => { const pts = []; for (let m = 0; m < 41; m++) { const d = Lr * m / 40, an = d / (14 * Us) + sd * Math.PI + k * 0.5;
      pts.push(A.clone().addScaledVector(u, d).addScaledVector(coneDir(u, 90, an, new THREE.Vector3()), amp)); }
      this.line3(nc, pts, 0.65 * Us, xf.az, Lb.mix(col, HOTc, 0.3), 170 / 255 * (1 - q), 0); });
    this.pt('rings', A); const nRr = this.xn('rail_rings', 4); Array.from({length: nRr}, (_, i) => (i + 0.6) / nRr).forEach((fr_, j) => { const aa = k - j; if (aa < 0) return; const qq = Math.min(1, aa / linger), ee = easeO(qq);
      this.torus(nc, 'ring', A.clone().addScaledVector(u, Lr * fr_), u, (6 + 22 * ee) * Us, 0.3, 0, col, 170 / 255 * (1 - qq), 0); });
  }
  inst.tq_imp.forEach((im, n) => { const a = t - im[0] - Gm.RAIL_DELAY, X = this.w3(inst, xf, im[1], im[2], 0, new THREE.Vector3());
    if (a < 0) { this.pt('impact_flash', X); if (t >= im[0]) this.sphere(nc, X, 6 * Us * gk * 1.3, HOTc, 230 / 255, 0); return; }
    this.heavy3(inst, 9000 + n, X, u, a, Gm.IMPACT_LIFE.rail, +P.thickness * Us, dens, col, Us, gk, gy); });
};
/* the ki barrage (strikefx drawKi) */
Runner.prototype.drawKi = function (l, inst, xf) {
  const Lb = SLib(), K = G.STRIKEFX.ki, P = inst.fx.params, t = inst.age, c = inst._c, nc = noCore(c), Us = xf.Us, ink = c.toon_ink_m, HOTc = [255, 255, 255];
  const cs = Lb.colours(inst, this.host), col = cs[0], deep = cs[2] || cs[0], gk = c.strike_glow_pct / 100, gy = c.strike_ground ? l.groundY : null;
  const fr = new K.Fr(inst, 1), r0 = +P.radius * Us, B0 = +P.thickness * Us, dens = +P.density || 1, all = K.shots(inst, 1), smoke = Lb.mix(K.SMOKE, deep, 0.25);
  const WPp = p => this.w3(inst, xf, p[0], p[1], 0, new THREE.Vector3()), d3 = new THREE.Vector3();
  for (const s of all) {   // smoke piling up where they went off
    if (s.b > t) break; const bl = K.blastAt(inst, s, fr), a = t - bl[0];
    if (a < 0 || a >= K.SMOKE_LIFE || K.goneSilent(inst, s.i)) continue;
    this.pt('smoke'); this.puffs3(inst, 6000 + s.i, WPp([bl[1], bl[2]]), a, K.SMOKE_LIFE, Math.max(0, Math.round(3 * dens)), +P.thickness * s.size, smoke, 0.55, Us);
  }
  const last = all.length ? all[all.length - 1].b : 0;
  if (t <= last + 4) { const fa = t <= last ? 1 : 1 - (t - last) / 4, fl = 0.8 + 0.2 * Math.sin(t * 2.3);   // the hands glow
    this.pt('hands'); [1, -1].forEach(side => { const h = fr.f.d(0, side * K.SIDE), X = WPp([inst.x + h[0], inst.y + h[1]]);
      this.sphere(nc, X, 16 * Us * fl * gk * 0.7, col, 150 / 255 * fa, 0); this.sphere(nc, X, 6 * Us * gk * 1.3, HOTc, 220 / 255 * fa, 0); }); }
  for (const s of all) {
    if (s.b > t) break;
    const k = t - s.b, en = s.end(inst), e = en[0], stopped = en[1], tint = Lb.mix(col, HOTc, 0.3 + s.tint), rs = r0 * s.size;
    if (k < K.FLASH) { const qf = k / K.FLASH, M = WPp(s.pos(fr, 0)), u = this.dir3(xf, fr.f.d(Math.cos(s.ang) * fr.h, Math.sin(s.ang) * fr.v));   // muzzle flash
      this.pt('muzzle', M); this.sphere(nc, M, (10 + 10 * easeO(qf)) * Us * s.size * gk * 0.8, col, 220 / 255 * (1 - qf) * 0.7, 0); this.sphere(nc, M, 6 * Us * s.size * gk * 1.2, HOTc, 1 - qf, 0);
      this.star3(inst, 6100 + s.i, M, u, 4, 16 * Us * s.size * (1 - 0.4 * qf), 1.2 * Us, HOTc, 230 / 255 * (1 - qf), 0); }
    if (t < e) {   // in flight: comet tail, glowing body, white-hot core
      const X = WPp(s.pos(fr, k)), T = WPp(s.pos(fr, Math.max(0, k - 2.5))), fl2 = 0.88 + 0.12 * Math.sin(t * 1.7 + s.i * 2.1);
      this.pt('trail', X); this.tube(nc, T, X, 0, rs * 0.95, col, 140 / 255, 0); this.tube(nc, T, X, 0, rs * 0.4, tint, 200 / 255, 0); this.pt('round', X);
      this.sphere(nc, X, rs * 3.4 * fl2 * gk * 0.6, col, 120 / 255 * 0.7, 0);
      this.sphere(c, X, rs * 1.8 * gk * 1.2, tint, 1, ink * 0.6);
      continue;
    }
    const ad = t - e; if (ad >= K.BLAST_LIFE || K.goneSilent(inst, s.i)) continue;   // detonation
    const bp = K.blastAt(inst, s, fr), X = WPp([bp[1], bp[2]]), qd = ad / K.BLAST_LIFE, ee = easeO(ad / 8), Bd = B0 * s.size * (stopped ? 1 : 0.85);
    this.pt('impact_flash', X); if (ad < 5) this.sphere(nc, X, Bd * (0.7 + 0.9 * easeO(ad / 5)) * gk * 1.3, HOTc, 1 - ad / 5, 0);
    this.pt('fireball', X); this.sphere(nc, X, Bd * (0.9 + 1.0 * ee) * gk, col, 210 / 255 * (1 - qd) * 0.6, 0);
    this.sphere(c, X, Bd * (0.5 + 0.45 * ee) * gk * 1.2, Lb.mix(col, HOTc, 0.6), Math.pow(1 - qd, 2), ink * 0.6);
    this.pt('shock', X); if (s.kind >= 1) this.torus(nc, 'ring', X, s.kind === 2 ? UPV : _cf, Bd * (0.5 + 1.7 * easeO(qd)), 0.5, 0, col, 190 / 255 * (1 - qd), 0);
    const nsp = Math.max(0, Math.round((4 + 5 * (s.kind === 2 ? 1 : 0)) * dens)); this.pt('sparks', X);
    for (let j = 0; j < nsp; j++) { const rg = Lb.rngFor(inst.seed, s.i, 80 + j), life = 9 + 9 * rg(); if (ad >= life) continue;
      const th = rg.uniform(0, 6.28), ph = Math.acos(rg() * 2 - 1), sp = rg.uniform(2.5, 6.5), fd = Lb.dragDist(0.87, ad), dk = Math.pow(0.87, ad), qq = ad / life;
      d3.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      const Bq = X.clone().addScaledVector(d3, sp * fd * Us); Bq.y -= 0.08 * ad * ad * Us; if (gy != null && Bq.y < gy + 0.03) Bq.y = gy + 0.03;
      this.tube(nc, Bq.clone().addScaledVector(d3, -sp * dk * 1.6 * Us), Bq, 0, 0.7 * Us, Lb.mix(HOTc, col, qq), 1 - qq, 0); }
  }
};
let RID = 0;
/* Paint every live effect onto its card(s) and place them. cam = the THREE camera, H = drawing buffer height (px).
   opts.hidden: hide body-bound FX (blinked out). */
Runner.prototype.draw = function (cam, H, opts) {
  const ctx = this.ctx; this.cards.forEach(c => { c.used = false; }); this.toons.forEach(t => { t.used = false; }); this.auras.forEach(a => { a.used = false; });
  (this.swarms || []).forEach(s => { s.setVisible(!!ctx); if (ctx && s.view) try { s.view(cam); } catch (err) { console.error('fx3d view', err); } }); this.cbl.forEach(e => e.cb.setVisible(!!ctx)); (this.swStrokes || []).forEach(k => { k.mesh.setVisible(!!ctx); if (k.sm) k.sm.setVisible(!!ctx); }); (this.swGashes || []).forEach(g => g.setVisible(!!ctx));
  if (!ctx) { this.cards.forEach(c => { c.mesh.visible = false; }); this.toons.forEach(t => { t.m.visible = t.h.visible = false; }); this.auras.forEach(a => { a.m.visible = false; }); return; }
  const hidden = !!(opts && opts.hidden), tanH = Math.tan(cam.fov * Math.PI / 360); this._camPos = cam.position; this._camQ = cam.quaternion;
  _cr.set(1, 0, 0).applyQuaternion(cam.quaternion); _cu.set(0, 1, 0).applyQuaternion(cam.quaternion); _cf.set(0, 0, 1).applyQuaternion(cam.quaternion);
  const groups = new Map(), solid = [];
  for (const l of this.lanes) for (const inst of l.player.insts) {
    if (hidden && FXK.bodyBound(inst)) continue;
    this.initInst(l, inst);
    if (inst._s3 === 'swarm' || inst._s3 === 'blade3' || inst._s3 === 'cleave' || inst._s3 === 'flame' || inst._s3 === 'slashfx') continue;   // drawn by its swarm / its 3D blade (eblade3d.js) / its cleave (cleave3d.js), placed each tick
    if (inst._r3) { solid.push([l, inst]); continue; }   // 3D cel-shaded shape, no card
    if (inst._s3) { solid.push([l, inst]); if (!strikeCard(inst)) continue; }   // 3D strike (+ a card for its ink / gritty parts)
    const src = inst.src || inst.fx, k = l.id + '|' + (src.id || src.name) + (inst._c.pivot === 'spawn' ? '|' + inst.seed + '|' + (inst.ep == null ? '' : inst.ep) : '')
      + (inst._c._rot || inst._pc ? '|r' + (inst._rid || (inst._rid = ++RID)) : '');   // a spinning effect turns on its own card
    let g = groups.get(k); if (!g) { g = {l, insts: []}; groups.set(k, g); } g.insts.push(inst);
  }
  let ci = 0;
  const xf = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false};
  for (const g of groups.values()) {
    const l = g.l, i0 = g.insts[0]; this.xform(l, i0, xf);
    const cc = i0._c, ctr = cc.card_fit === 'centre';   // card performance (card_fit / card_size / card_res_pct)
    let x0 = ctr ? -40 : Infinity, y0 = ctr ? -40 : Infinity, x1 = ctr ? 40 : -Infinity, y1 = ctr ? 40 : -Infinity;
    for (const i of g.insts) {
      const P = i.fx.params || {}, m = Math.min(1400, Math.max(60, +P.length || 0, +P.radius || 0, +P.r_end || 0, +P.span || 0) + 30);
      x0 = Math.min(x0, i.x - m); x1 = Math.max(x1, i.x + m); y0 = Math.min(y0, i.y - m); y1 = Math.max(y1, i.y + m);
      if (i.x2 != null) { x0 = Math.min(x0, i.x2 - m); x1 = Math.max(x1, i.x2 + m); y0 = Math.min(y0, i.y2 - m); y1 = Math.max(y1, i.y2 + m); }
    }
    x0 = Math.max(x0, -1600); y0 = Math.max(y0, -1600); x1 = Math.min(x1, 1600); y1 = Math.min(y1, 1600);
    const bw = x1 - x0, bh = y1 - y0, cx = x0 + bw / 2, cy = y0 + bh / 2, Us = xf.Us;
    // card centre + axes
    let ax, ay, sx = 1;
    if (xf.bill) { ax = _cr.clone(); ay = _cu.clone(); sx = l.X.dot(_cr) < 0 ? -1 : 1; }
    else { ax = l.X.clone().applyQuaternion(xf.q); ay = l.Y.clone().applyQuaternion(xf.q); }
    let C = xf.P.clone().addScaledVector(ax, (cx - i0._pv[0]) * Us * sx).addScaledVector(ay, -(cy - i0._pv[1]) * Us);
    if (xf.bill && xf.rb) {   // a spinning billboard turns in the screen about its centre (rotate)
      const cs = Math.cos(xf.rb), sn = Math.sin(xf.rb), rc = xf.rc;
      const Cc = xf.P.clone().addScaledVector(ax, (rc[0] - i0._pv[0]) * Us * sx).addScaledVector(ay, -(rc[1] - i0._pv[1]) * Us);
      const ax2 = ax.clone().multiplyScalar(cs).addScaledVector(ay, sn), ay2 = ay.clone().multiplyScalar(cs).addScaledVector(ax, -sn);
      C = Cc.addScaledVector(ax2, (cx - rc[0]) * Us * sx).addScaledVector(ay2, -(cy - rc[1]) * Us);
    }
    const dist = Math.max(0.5, _w.copy(C).sub(cam.position).dot(_cf) * -1);
    let dens = Math.max(0.4, Math.min(3 * cc.card_res_pct / 100, H / (2 * tanH * dist) * Us)); dens = Math.min(dens, MAX_TEX / bw, MAX_TEX / bh);
    const cw = Math.ceil(bw * dens), ch = Math.ceil(bh * dens);
    const layers = xf.bill ? [['behind'], ['front']] : [['behind', 'front']];
    this.cur = l;
    layers.forEach((lays, li) => {
      const c = this.cards[ci] || (this.cards[ci] = makeCard(this.o.scene)); ci++; c.used = true;
      sizeCard(c, cw, ch, cc.card_size === 'exact'); const q2 = c.ctx;
      q2.setTransform(1, 0, 0, 1, 0, 0); q2.clearRect(0, 0, c.cv.width, c.cv.height); q2.globalAlpha = 1; q2.globalCompositeOperation = 'source-over';
      q2.setTransform(dens, 0, 0, dens, -x0 * dens, -y0 * dens);
      const keep = l.player.insts, unpatch = strikeCardPatch(g.insts); l.player.insts = g.insts;
      try { lays.forEach(ly => l.player.draw(q2, this.host, ly, 1, false)); } catch (err) { console.error('fx3d draw', err); }
      l.player.insts = keep; unpatch();
      c.tex.repeat.set(cw / c.cv.width, ch / c.cv.height); c.tex.offset.set(0, 1 - ch / c.cv.height); c.tex.needsUpdate = true;
      c.u.uInk.value = Math.max(0, i0._c.ink_px);
      const m = c.mesh; m.visible = true;
      if (xf.bill) { m.quaternion.copy(cam.quaternion); if (xf.rb) m.quaternion.multiply(_q.setFromAxisAngle(ZV, xf.rb)); m.position.copy(C).addScaledVector(_cf, li ? 0.38 : -0.38); }
      else { const az = new THREE.Vector3().crossVectors(ax, ay); m.quaternion.setFromRotationMatrix(_m.makeBasis(ax, ay, az)); m.position.copy(C); }
      m.scale.set(bw * Us * sx, bh * Us, 1);
    });
  }
  const xs = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false};
  for (const [l, inst] of solid) { this.cur = l; this.xform(l, inst, xs); this.axes(l, xs);
    this._pI = inst; this._pks = {}; inst._wc = this.w3(inst, xs, inst.x, inst.y, 0, inst._wc || new THREE.Vector3()); this.pt('');
    try { if (inst._s3) this.drawStrike(l, inst, xs); else this.draw3d(l, inst, xs); } catch (err) { console.error('fx3d draw3d', err); } }
  this._pI = null; this._pp = null;
  try { this.partPass(); } catch (err) { console.error('fx3d parts', err); }
  this.cur = null;
  this.cards.forEach(c => { if (!c.used) c.mesh.visible = false; });
  this.toons.forEach(t => { if (!t.used) t.m.visible = t.h.visible = false; });
  this.auras.forEach(a => { if (!a.used) a.m.visible = false; });
};
/* Debug outline of where each live effect lies (FX Studio 3D): [{P (pivot), ax, ay, w, h, lay}] */
Runner.prototype.planes = function () {
  const out = [], xf = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false};
  for (const l of this.lanes) for (const inst of l.player.insts) {
    this.initInst(l, inst); this.xform(l, inst, xf);
    out.push({P: xf.P.clone(), ax: l.X.clone().applyQuaternion(xf.q), ay: l.Y.clone().applyQuaternion(xf.q), lay: inst._lay, fx: inst.src || inst.fx});
  }
  return out;
};

/* The live effects in world space, for the planet (Daniel 2026-11-25; fxlive.js -> planet.js planetFx): one entry per
   instance {inst, prim, moving (beam, or a travelling / non-attached motion), H (head, else centre), T (beam tail or
   null), r (m: beam half width, orb radius ...), dmg (its battle damage, 0 if it deals none), rEnd (pulse end radius,
   FX px)}. Scene metres on the flat sim plane (before the planet bend). */
Runner.prototype.worldFx = function () {
  const out = [], xf = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false};
  if (!this.ctx) return out;
  for (const l of this.lanes) {
    this.cur = l;
    for (const inst of l.player.insts) {
      const fx = inst.fx, prim = fx.prim;
      if (inst.dead || inst.age < 0 || prim === 'ghost' || prim === 'particles') continue;
      if ((prim === 'sprite' || prim === 'glow') && inst.age >= inst.life) continue;
      try {
        this.initInst(l, inst); if (inst._s3 === 'swarm' || inst._s3 === 'cleave' || inst._s3 === 'flame' || inst._s3 === 'slashfx') continue;   // its striking blades are listed below (a cleave digs through planetCleave itself)
        this.xform(l, inst, xf); this.axes(l, xf);
        const P = fx.params || {}, b = fx.battle || {}, mk = fx.motion && fx.motion.kind;
        const e = {inst, prim, moving: prim === 'beam' || (!!mk && mk !== 'attached' && mk !== 'orbit'), H: null, T: null, r: 0,
          dmg: b.deals_damage ? Math.max(0, +b.damage || 0) : 0, rEnd: 0};
        if (prim === 'beam') {
          const s = FXK.beamSegs(inst, this.host, 1); if (!s) continue;
          e.T = this.w3(inst, xf, s.tx, s.ty, 0, new THREE.Vector3()); e.H = this.w3(inst, xf, s.hx, s.hy, 0, new THREE.Vector3());
          e.r = Math.max(s.wH || 0, s.wT || 0, 2) / 2 * xf.Us;
        } else {
          let x = inst.x, y = inst.y;
          if (prim === 'ribbon') { const h = inst.hist || []; if (!h.length) continue; x = h[h.length - 1][0]; y = h[h.length - 1][1]; }
          e.H = this.w3(inst, xf, x, y, 0, new THREE.Vector3());
          e.r = (prim === 'sprite' ? Math.max(0.5, +P.radius || 3) : prim === 'glow' ? Math.max(+P.core_r || 0, (+P.r_end || 0) * 0.6, 2)
            : prim === 'ribbon' ? Math.max(1, +P.w_head || 4) / 2 : prim === 'pulse' ? 0 : 12) * xf.Us;
          if (prim === 'pulse') e.rEnd = Math.max(0, +P.r_end || 0) * xf.Us / U;
        }
        out.push(e);
      } catch (err) { console.error('fx3d worldFx', err); }
    }
  }
  this.cur = null;
  (this.swarms || []).forEach(s => { try { s.worldFx().forEach(e => out.push(e)); } catch (err) { console.error('eblade3d worldFx', err); } });
  return out;
};

/* Blade hop beacons (bladehop3d.js, Daniel 2026-11-29): the FX Studio blade effects with Blade hop on (FXK.hopIsBeacon) in
   world space, plus every swarm / thrown blade that is one (eblade3d.js beacons). Entry: {kind, field, planted, launched,
   seq, at (blade middle, m), feet (where a fighter lands), hilt, dir, shape, size, rgb, arriveMode, consume()}.
   field = not thrown by a chain and planted or standing still (fully appeared), as laser/bladehop.py is_field. */
Runner.prototype.hopBeacons = function () {
  const out = [], xf = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false};
  if (!this.ctx || !FXK.hopIsBeacon) return out;
  for (const l of this.lanes) {
    this.cur = l;
    for (const inst of l.player.insts) {
      try {
        if (!FXK.hopIsBeacon(inst)) continue;
        this.initInst(l, inst); if (inst._s3 === 'swarm') continue;
        this.xform(l, inst, xf); this.axes(l, xf);
        const P = inst.fx.params || {}, planted = !!(inst.lodge && inst.lodge.g), sp = FXK.hopSpot(inst);
        const at = this.w3(inst, xf, inst.x, inst.y, 0, new THREE.Vector3()), S = this.w3(inst, xf, sp[0], sp[1], 0, new THREE.Vector3());
        const still = Math.hypot(+inst.vx || 0, +inst.vy || 0) < 0.5, appeared = (P.spawn_style || 'none') === 'none' || !(+P.spawn_ms > 0) || inst.age * FXK.TICK_MS >= +P.spawn_ms;   // fxkit.js bladeSpawnU >= 1
        const field = !inst.hopTh && !inst.hopRc && (planted || (still && appeared));
        const gy = num(l.groundY, 0), feet = planted ? S.clone().setY(gy) : S.clone().setY(Math.max(gy, S.y - 0.9));
        const dir = at.clone().sub(S); if (dir.lengthSq() < 1e-8) dir.set(0, -1, 0); dir.normalize();
        const len = Math.max(0.4, (+P.radius || 2) * 2 * (+P.stretch || 4) * U);
        out.push({kind: 'fx', inst, field, planted, launched: !!inst.hopL, seq: inst.hopL ? inst.hopLt : -inst.age, at: S.clone().lerp(at, 0.5), feet,
          hilt: S, dir, shape: inst._s3 === 'blade3' ? inst._c.bs_shape : 'lance', size: Math.max(0.35, Math.min(2.5, len / 1.8)), rgb: FXK.colorPair(inst.fx, this.lut)[0], arriveMode: P.hop_arrive || 'catch',
          consume() { inst.hopUsed = true; inst.age = Math.max(inst.age, inst.life); inst.lt = []; }});
      } catch (err) { console.error('fx3d hopBeacons', err); }
    }
  }
  this.cur = null;
  (this.swarms || []).forEach(s => { if (s.beacons) try { s.beacons().forEach(b => out.push(b)); } catch (err) { console.error('eblade3d beacons', err); } });
  return out;
};
/* Blade burst (Daniel 2026-11-29: "a trigger for finisher: when a blade of that fx hits its destination, an explosion from
   that point knocks back all the blades away"). c = the effect's fx3d (eb_burst_*), P = the destination (world m).
   Every own hop blade within eb_burst_r_m is taken and blown straight out from P as a scatter HopBlade (closer = faster,
   seeded jitter, eb_burst_lift_pct of the speed upward): it hits enemies it crosses (eb_burst_damage / _kb, once each),
   then re-plants as a field hop blade for eb_burst_stay_ms or fades (eb_burst_after). */
Runner.prototype.hopBurst = function (c, P, rgb) {
  if (!this.ctx) return 0;
  P = P.clone(); const r = Math.max(0.5, num(c.eb_burst_r_m, 10)), spd = Math.max(1, num(c.eb_burst_speed, 28)), lift = num(c.eb_burst_lift_pct, 45) / 100;
  const bs = this.hopBeacons().filter(b => b.at.distanceTo(P) <= r);
  const seed0 = (Math.random() * 4294967296) >>> 0;
  this.addHopBlade({shards: true, P, dir: UPV, shape: 'lance', size: 1.2, rgb: rgb || (bs[0] && bs[0].rgb) || [200, 230, 255], cfg: {}, seed: seed0, blastR: Math.min(r, 14)});
  if (this.o.onShake && num(c.eb_burst_shake, 10) > 0) this.o.onShake(num(c.eb_burst_shake, 10));
  const cfg = {damage: num(c.eb_burst_damage, 6), knockback: num(c.eb_burst_kb, 8), laser_trail: 8, speed: 1};
  bs.forEach((b, i) => {
    const h = (seed0 + Math.imul(i + 1, 0x9E3779B1)) >>> 0, j = k => (((Math.imul(h ^ (h >>> 13), 0x85EBCA6B + k * 2) >>> 0) % 10000) / 10000);
    const away = b.at.clone().sub(P); away.y = 0; if (away.lengthSq() < 1e-4) away.set(Math.cos(j(1) * Math.PI * 2), 0, Math.sin(j(1) * Math.PI * 2));
    const dist = away.length(); away.normalize().applyAxisAngle(UPV, (j(2) - 0.5) * 0.5);
    const v = away.multiplyScalar(spd * (0.55 + 0.45 * (1 - dist / r)) * (0.8 + 0.4 * j(3))); v.y = v.length() * lift * (0.6 + 0.8 * j(4));
    b.consume(); b.gone = true;
    this.addHopBlade({P: b.hilt.clone().setY(Math.max(b.hilt.y, num(this.ctx.groundY, 0) + 0.05)), dir: b.dir, shape: b.shape, size: b.size, rgb: b.rgb, cfg, seed: h,
      scatter: {v, after: c.eb_burst_after || 'replant', stay: num(c.eb_burst_stay_ms, 8000) / 1000}});
  });
  return bs.length;
};
// 2D blade effects (cards) with eb_burst: a blade "arrives" when it plants / lodges / stops (hangs), or passes its target
// with nowhere to stop (hop_after fly); the burst is at its world point then. first / every / last per effect, per lane.
Runner.prototype.burstScan = function () {
  const xf = {P: new THREE.Vector3(), q: new THREE.Quaternion(), Us: U, bill: false}, groups = new Map();
  for (const l of this.lanes) {
    this.cur = l;
    for (const inst of l.player.insts) {
      const fx = inst.fx; if (fx.prim !== 'sprite' || (fx.params || {}).shape !== 'blade') continue;
      this.initInst(l, inst); const c = inst._c; if (!c || !c.eb_burst || c.eb_burst === 'off' || inst._s3 === 'swarm') continue;
      const src = inst.src || fx, gk = src.id + '|' + (src.name || '') + '|' + (l.cast || 0);
      let g = groups.get(gk); if (!g) groups.set(gk, g = {wait: 0, hits: [], c, cast: l.cast || 0});
      const P = fx.params, there = !!inst.lodge || !!inst.hopStopped || (!!inst.hopPassed && (P.hop_after || 'fly') === 'fly');
      if (!there) { g.wait++; continue; }
      if (inst._bz) continue; inst._bz = 1;
      this.xform(l, inst, xf); this.axes(l, xf); g.hits.push({P: this.w3(inst, xf, inst.x, inst.y, 0, new THREE.Vector3()), rgb: FXK.colorPair(fx, this.lut)[0]});
    }
  }
  this.cur = null;
  const N = this._bzN || (this._bzN = new Map());   // bursts so far per effect per cast
  groups.forEach((g, gk) => {
    for (const h of g.hits) {
      const how = g.c.eb_burst, n = (N.get(gk) || 0) + 1;
      if ((how === 'first' || how === 'last') && N.get(gk)) continue;
      if (how === 'last' && g.wait > 0) continue;
      N.set(gk, n); this.hopBurst(g.c, h.P, h.rgb);
    }
  });
  if (N.size > 200) N.clear();
};
// a Blade hop throw / shatter burst (eblade3d.js HopBlade), owned and ticked with the swarms; o = HopBlade's options
Runner.prototype.addHopBlade = function (o) {
  const EB = G.EBLADE3D; if (!EB || !EB.HopBlade || !this.ctx) return null;
  try { const b = new EB.HopBlade(Object.assign({runner: this, ctx: this.ctx}, o)); this.swarms.push(b); return b; } catch (err) { console.error('hop blade', err); return null; }
};

/* ---------------------------------------------------------------- per-action body movement (move3d) */
function easeU(k, u) { u = Math.max(0, Math.min(1, u)); return k === 'linear' ? u : k === 'in' ? u * u : k === 'out' ? 1 - (1 - u) * (1 - u) : u * u * (3 - 2 * u); }
// a spot round the target T: dist from it, angle 0 = on the side S stands on, 180 = behind it; height over T's feet
// (no floor, Daniel 2026-11-29: a negative height ends below the baseline)
function spotAround(T, S, dist, ang, h) {
  let dx = S.x - T.x, dz = S.z - T.z, l = Math.hypot(dx, dz); if (l < 1e-4) { dx = -1; dz = 0; l = 1; } dx /= l; dz /= l;
  const c = Math.cos(ang * D), s = Math.sin(ang * D);
  return new THREE.Vector3(T.x + (dx * c - dz * s) * dist, T.y + h, T.z + (dx * s + dz * c) * dist);
}
/* cfg = move3d, S = the fighter's feet, T = the target's feet (world, m), frames / frameMs = the action's timing,
   rnd = random 0..1. Returns {at(ms, out) -> feet Vector3, total, face, P0, E, startEnd, t0, t1, samples(n)}. */
function movePlan(cfg, S, T, frames, frameMs, rnd, blade, fallbackYaw) { return boundPlan(movePlan0(cfg, S, T, frames, frameMs, rnd, blade, fallbackYaw), fallbackYaw); }
function movePlan0(cfg, S, T, frames, frameMs, rnd, blade, fallbackYaw) {
  if (cfg && cfg.frame === 'self') return selfPlan(cfg, S, T, frames, frameMs, rnd, blade, fallbackYaw);
  if (cfg && cfg.path === 'drawn' && G.PATH3D && G.PATH3D.active(cfg.draw)) return drawnPlan(cfg, S, T, frames, frameMs, fallbackYaw);
  const c = moveCfg(cfg), sgn = c.side === 'right' ? -1 : c.side === 'random' ? ((rnd || Math.random)() < 0.5 ? 1 : -1) : 1;
  if (c.path === 'drawn') c.path = 'none';
  S = S.clone(); T = T.clone();
  const total = Math.max(1, frames) * frameMs;
  // blade (bladehop3d.js): blade = the picked hop blade's landing spot (feet, same frame as S / T); none out = as blink
  const P0 = c.start_mode === 'stay' ? S.clone() : c.start_mode === 'blade' && blade ? blade.clone()
    : spotAround(T, S, num(c.start_dist_m, 2.5), num(c.start_angle_deg, 0) * sgn, num(c.start_height_m, 0));
  const startEnd = c.start_mode === 'dash' ? Math.max(16, num(c.start_ms, 120)) : 0;
  const E = c.path === 'none' ? P0.clone() : spotAround(T, P0, num(c.end_dist_m, 0.9), num(c.end_angle_deg, 0) * sgn, num(c.end_height_m, 0));
  let t0 = Math.max(0, num(c.from_frame, 0)) * frameMs, t1 = (num(c.to_frame, -1) < 0 ? frames : Math.min(frames, num(c.to_frame, frames))) * frameMs;
  t0 = Math.max(t0, startEnd); if (t1 <= t0) t1 = t0 + frameMs;
  const dx = E.x - P0.x, dz = E.z - P0.z, dl = Math.hypot(dx, dz) || 1, px = -dz / dl * sgn, pz = dx / dl * sgn, arc = num(c.arc_m, 1.5);
  const zigs = Math.max(1, Math.round(num(c.zigs, 3)));
  function path(u, out) {
    if (c.path === 'hit_retreat') { const v = u < 0.5 ? easeU(c.ease, u * 2) : 1 - easeU(c.ease, (u - 0.5) * 2); return out.copy(P0).lerp(E, v); }
    const v = easeU(c.ease, u); out.copy(P0).lerp(E, v);
    if (c.path === 'leap') out.y += arc * 4 * v * (1 - v);
    else if (c.path === 'arc') { const k = arc * Math.sin(Math.PI * v); out.x += px * k; out.z += pz * k; }
    else if (c.path === 'zigzag') { const k = arc * 0.5 * (2 / Math.PI) * Math.asin(Math.sin(Math.PI * zigs * v)); out.x += px * k; out.z += pz * k; }
    else if (c.path === 'flank') {   // round the target's side: quadratic curve through a point beside it
      const Cx = T.x + px * arc * 2, Cz = T.z + pz * arc * 2, w = 1 - v;
      out.x = w * w * P0.x + 2 * w * v * Cx + v * v * E.x; out.z = w * w * P0.z + 2 * w * v * Cz + v * v * E.z;
    }
    return out;
  }
  const endP = c.path === 'hit_retreat' ? P0 : E;
  function at0(ms, out) {
    out = out || new THREE.Vector3();
    if (ms < startEnd) return out.copy(S).lerp(P0, easeU('out', ms / startEnd));
    if (c.path === 'none' || ms <= t0) return out.copy(P0);
    if (ms >= t1) return out.copy(endP);
    return path((ms - t0) / (t1 - t0), out);
  }
  // path progress 0 (start spot) .. 1 (end spot); hit_retreat goes out and back (1 at the turn, 0 again at the end)
  function prog(ms) {
    if (c.path === 'none' || ms <= t0) return 0;
    if (ms >= t1) return c.path === 'hit_retreat' ? 0 : 1;
    const u = (ms - t0) / (t1 - t0);
    return c.path === 'hit_retreat' ? (u < 0.5 ? easeU(c.ease, u * 2) : 1 - easeU(c.ease, (u - 0.5) * 2)) : easeU(c.ease, u);
  }
  // track_pct: how much of the target's move since the start the body follows at ms. A start spot round the target
  // (blink / dash) is the target's from the first tick; a 'stay' / blade start is the fighter's own, so the share grows
  // along the path and the end spot is the live target's
  const trk = Math.max(0, num(c.track_pct, 100)) / 100, own = c.start_mode === 'stay' || c.start_mode === 'blade';
  function follow(ms) { if (ms < startEnd) return own ? 0 : easeU('out', ms / startEnd); return own ? prog(ms) : 1; }
  const _dT = new THREE.Vector3();
  function at(ms, out, Tlive) { out = at0(ms, out); if (Tlive && trk > 0) out.addScaledVector(_dT.copy(Tlive).sub(T), trk * follow(ms)); return out; }
  function samples(n) { const pts = []; n = n || 48; for (let i = 0; i <= n; i++) pts.push(at(total * i / n)); return pts; }
  return {at, total, face: c.face, P0, E: endP, S, T, startEnd, t0, t1, samples, cfg: c, sgn, prog, track: trk > 0, blink: c.start_mode === 'blink' || c.start_mode === 'blade', blade: c.start_mode === 'blade' && !!blade};
}

// The body on a hand-drawn path (move3d.path 'drawn', move3d.draw; drawpath.js): from from_frame (+ its delay) it rides
// the line and then stays on the last point. 'me' / 'spot' points are measured from where it stood, 'target' points
// follow the target live.
function drawnPlan(cfg, S, T, frames, frameMs, fallbackYaw) {
  const P = G.PATH3D, c = moveCfg(cfg), d = P.cfg(c.draw); S = S.clone(); T = T.clone();
  const fr = P.frame(S, T.distanceToSquared(S) > 1e-8 ? T : null, isFinite(fallbackYaw) ? {x: Math.cos(fallbackYaw), z: Math.sin(fallbackYaw)} : null);
  const total = Math.max(1, frames) * frameMs, t0 = Math.max(0, num(c.from_frame, 0)) * frameMs + d.delay_ms;
  const base = P.build(d, fr), live = d.pts.some(q => q.a === 'target'), t1 = t0 + P.total(d, base.dotFrac);
  const prog = ms => P.atT(d, ms - t0, base.dotFrac);
  function at(ms, out, Tlive) {
    out = out || new THREE.Vector3();
    if (ms < t0) return out.copy(S);
    const cv = Tlive && live ? P.build(d, fr, fr.S, [Tlive.x, Tlive.y, Tlive.z]) : base, p = cv.at(prog(ms));
    return out.set(p[0], p[1], p[2]);
  }
  const P0 = at(t0, new THREE.Vector3()), E = at(t1, new THREE.Vector3());
  function samples(n) { const pts = []; n = n || 48; for (let i = 0; i <= n; i++) pts.push(at(total * i / n)); return pts; }
  return {at, total, face: c.face, P0, E, S, T, startEnd: 0, t0, t1, samples, cfg: c, sgn: c.side === 'right' ? -1 : 1, prog, track: live, blink: false, blade: false, drawn: true};
}

/* Free movement (frame 'self'): forward F = level from S toward T at the start (locked), else fallbackYaw (radians,
   world x = cos, z = sin), L = F turned toward `side`. Start: stay / blink / dash to S + self_fwd/side/up (blade as
   before). Then `steps` run one after another from from_frame (after the start dash): each waits delay_ms, then
     dash  = moves by fwd / side / up over ms (ease, arc_m = hop height on the way)
     jump  = rises by up (+ fwd / side drift), decelerating; stays up
     fall  = drops to the ground (y 0) (+ fwd / side drift), accelerating like gravity
     orbit = turns deg round a pivot (self / start / target + pivot offsets) over ms, rising by up
     blink = vanishes and reappears fwd / side / up away at once (ms = time it stays hidden before the next step)
     wait  = hovers / stands ms
     rotate = turns the whole body (Daniel 2026-12-05) by yaw_deg (round its up axis, + toward side), pitch_deg (head over
              heels, + = forward flip) and roll_deg (cartwheel, + = head toward side) about its body centre over ms, while
              it also moves by fwd / side / up (arc_m hop). The turn adds up step after step and is kept until the action
              ends (then upright, normal facing). plan.rot(ms) = {yaw, pitch, roll} in radians: yaw added to three.js
              rotation.y (on top of Faces), pitch = rotation.x, roll = rotation.z (order YXZ); null when no rotate step.
              It turns the body on its OWN axis only: the path is never moved by it. rot_pivot centre / feet (+ rot_fwd /
              rot_side / rot_up, body-local m) = the body point that stays still while it turns (plan.rot gives it as
              lx / ly / lz; byaw / bpitch / broll = the same turn, kept for the renderers). alongside = runs at its start
              time ON TOP of the step chain (no cut, no wait, own offsets unused): turns while a dash goes on
   repeat runs a step n times (alt_side flips side every other one), jitter_deg / jitter_m = seeded wobble per run (a
   flame, never twice alike), dir_from 'last' = offsets along the way the previous step travelled (chains turn).
   start_ms (Daniel 2026-12-05) >= 0 = the step starts at that time on the action's clock (ms from the action's start,
   never before a start dash ends; delay_ms still waits after it); -1 = right after the step before. Starting before the
   step(s) before have ended cuts them where they are then (a step not begun yet is dropped) and this one takes over
   from that spot. steps_fit = the whole list (start times too) is stretched / squeezed into from_frame .. to_frame.
   Heights have no floor. */
function selfPlan(cfg, S, T, frames, frameMs, rnd, blade, fallbackYaw) {
  const c = moveCfg(cfg), R = rnd || Math.random, sgn = c.side === 'right' ? -1 : c.side === 'random' ? (R() < 0.5 ? 1 : -1) : 1;
  S = S.clone(); T = T.clone();
  const total = Math.max(1, frames) * frameMs;
  let fx = T.x - S.x, fz = T.z - S.z, fl = Math.hypot(fx, fz);
  if (fl < 1e-4 || !isFinite(fl)) { const y = isFinite(fallbackYaw) ? fallbackYaw : 0; fx = Math.cos(y); fz = Math.sin(y); fl = 1; }
  fx /= fl; fz /= fl;
  const F = new THREE.Vector3(fx, 0, fz), L = new THREE.Vector3(fz, 0, -fx).multiplyScalar(sgn);
  const off = (base, f, l, u, dF, dL) => new THREE.Vector3(base.x + dF.x * f + dL.x * l, base.y + u, base.z + dF.z * f + dL.z * l);
  const P0 = c.start_mode === 'stay' ? S.clone() : c.start_mode === 'blade' && blade ? blade.clone()
    : off(S, num(c.self_fwd_m, 0), num(c.self_side_m, 0), num(c.self_up_m, 0), F, L);
  const startEnd = c.start_mode === 'dash' ? Math.max(16, num(c.start_ms, 120)) : 0;
  // build the segments
  const segs = [], blinks = [];
  let t = Math.max(startEnd, Math.max(0, num(c.from_frame, 0)) * frameMs), at0 = t, cur = P0.clone(), dF = F.clone(), dL = L.clone();
  const rots = [];   // rotate events {t0, t1, tc, ease, d {yaw, pitch, roll}, piv, lp (body pivot), C (fixed pivot), off}
  const rotEv = (st, flip, t0, ms) => { const ev = {t0, t1: t0 + ms, ease: st.ease, piv: ROT_PIVOTS.indexOf(st.rot_pivot) >= 0 ? st.rot_pivot : 'centre',
      d: {yaw: num(st.yaw_deg, 0) * flip * sgn * D, pitch: num(st.pitch_deg, 0) * D, roll: -num(st.roll_deg, 0) * flip * sgn * D},
      off: [num(st.rot_fwd, 0), num(st.rot_side, 0) * flip, num(st.rot_up, 0)]};
    ev.lp = new THREE.Vector3(ev.off[1] * sgn, (ev.piv === 'feet' ? 0 : ROT_C) + ev.off[2], ev.off[0]);   // always on its own body
    rots.push(ev); return ev; };
  (Array.isArray(c.steps) ? c.steps : []).forEach(raw => {
    if (!raw || raw.enabled === false) return;
    const st = stepCfg(raw), n = Math.max(1, Math.min(64, Math.round(num(st.repeat, 1))));
    const sAt = num(st.start_ms, -1);
    if (st.kind === 'rotate' && st.alongside) {   // on top of the chain: its own clock, the chain's t is untouched
      let ta = sAt >= 0 ? Math.max(startEnd, sAt) : t;
      for (let r = 0; r < n; r++) { ta += Math.max(0, num(st.delay_ms, 0)); const ms = Math.max(16, num(st.ms, 200)); rotEv(st, st.alt_side && r % 2 ? -1 : 1, ta, ms); ta += ms; }
      return;
    }
    if (sAt >= 0) {   // own start time: cut whatever is still running then
      t = Math.max(startEnd, sAt);
      while (segs.length && segs[segs.length - 1].t0 >= t) { const x = segs.pop(); if (x.rv) x.rv.dead = true; }
      while (blinks.length && blinks[blinks.length - 1] >= t) blinks.pop();
      const g = segs[segs.length - 1];
      if (g && (g.tc === undefined ? g.t1 : g.tc) > t) { g.tc = t; g.Bc = seg(g, (t - g.t0) / Math.max(1e-6, g.t1 - g.t0), new THREE.Vector3()); if (g.rv) g.rv.tc = t; }
      cur = g ? (g.Bc || g.B).clone() : P0.clone();
    }
    for (let r = 0; r < n; r++) {
      t += Math.max(0, num(st.delay_ms, 0));
      if (st.dir_from !== 'last') { dF = F.clone(); dL = L.clone(); }
      const jd = num(st.jitter_deg, 0) * (R() * 2 - 1) * D, jm = num(st.jitter_m, 0);
      const cj = Math.cos(jd), sj = Math.sin(jd);
      const eF = new THREE.Vector3(dF.x * cj + dL.x * sj, 0, dF.z * cj + dL.z * sj), eL = new THREE.Vector3(dL.x * cj - dF.x * sj, 0, dL.z * cj - dF.z * sj);
      const flip = st.alt_side && r % 2 ? -1 : 1;
      const f = num(st.fwd, 0) + jm * (R() * 2 - 1), l = num(st.side, 0) * flip + jm * (R() * 2 - 1), u = num(st.up, 0) + jm * 0.5 * (R() * 2 - 1);
      const ms = st.kind === 'blink' ? 0 : Math.max(16, num(st.ms, 200));
      const g = {kind: st.kind, t0: t, t1: t + ms, A: cur.clone(), ease: st.ease, arc: num(st.arc_m, 0)};
      if (st.kind === 'rotate') g.rv = rotEv(st, flip, t, ms);
      if (st.kind === 'wait') g.B = cur.clone();
      else if (st.kind === 'fall') { g.B = off(cur, f, l, 0, eF, eL); g.B.y = 0; g.ease = raw.ease === undefined ? 'in' : st.ease; }
      else if (st.kind === 'jump') { g.B = off(cur, f, l, raw.up === undefined ? 3 : u, eF, eL); g.ease = raw.ease === undefined ? 'out' : st.ease; }
      else if (st.kind === 'strike') {   // onto the target: stops fwd short of it along the approach (- = past it), side
        // aside, up over its feet; follows it live (plan.at's Tlive), so a target that moved is still struck
        let ax = T.x - cur.x, az = T.z - cur.z, al = Math.hypot(ax, az);
        if (al < 1e-4) { ax = eF.x; az = eF.z; al = 1; } ax /= al; az /= al;
        const sx = az * sgn * flip, sz = -ax * sgn * flip;
        g.B = new THREE.Vector3(T.x - ax * f + sx * num(st.side, 0), T.y + u, T.z - az * f + sz * num(st.side, 0)); g.home = true;
        if (raw.ease === undefined) g.ease = 'in';
      }
      else if (st.kind === 'orbit') {
        const pb = st.pivot_from === 'start' ? S : st.pivot_from === 'target' ? T : cur;
        g.C = off(pb, num(st.pivot_fwd, 0), num(st.pivot_side, 0) * flip, 0, eF, eL); g.C.y = cur.y;
        g.deg = num(st.deg, 360) * flip * D; g.up = u; g.eF = eF; g.eL = eL;
        const vx = cur.x - g.C.x, vz = cur.z - g.C.z;   // cur in (F, L) round C, turned toward L as the angle grows
        g.vf = vx * eF.x + vz * eF.z; g.vl = vx * eL.x + vz * eL.z;
        g.B = orbitAt(g, 1, new THREE.Vector3());
      } else g.B = off(cur, f, l, u, eF, eL);   // dash / blink
      if (st.kind === 'blink') { blinks.push(t); g.t1 = t; t += Math.max(0, num(st.ms, 0)); }
      else t = g.t1;
      // the way this step went (for dir_from 'last'); turn = extra turn of that heading (deg, toward side)
      const mx = g.B.x - g.A.x, mz = g.B.z - g.A.z, ml = Math.hypot(mx, mz);
      if (ml > 1e-3 && st.kind !== 'orbit') { dF.set(mx / ml, 0, mz / ml); dL.set(dF.z * sgn, 0, -dF.x * sgn); }
      const tr = num(st.turn, 0) * D; if (tr) { const a = dF.clone(); dF.set(a.x * Math.cos(tr) + dL.x * Math.sin(tr), 0, a.z * Math.cos(tr) + dL.z * Math.sin(tr)); dL.set(dF.z * sgn, 0, -dF.x * sgn); }
      segs.push(g); cur = g.B.clone();
    }
  });
  // fit into from_frame .. to_frame
  const w1 = (num(c.to_frame, -1) < 0 ? frames : Math.min(frames, num(c.to_frame, frames))) * frameMs;
  if (c.steps_fit && segs.length && t > at0 && w1 > at0) {
    const k = (w1 - at0) / (t - at0), m = x => at0 + (x - at0) * k;
    segs.concat(rots).forEach(g => { g.t0 = m(g.t0); g.t1 = m(g.t1); if (g.tc !== undefined) g.tc = m(g.tc); }); for (let i = 0; i < blinks.length; i++) blinks[i] = m(blinks[i]); t = w1;
  }
  const stepsEnd = rots.reduce((m, e) => e.dead ? m : Math.max(m, e.tc === undefined ? e.t1 : e.tc), t);
  function seg(g, u, out) {
    if (g.kind === 'orbit') return orbitAt(g, easeU(g.ease, u), out);
    const v = easeU(g.ease, u); out.copy(g.A).lerp(g.B, v);
    if (g.arc) out.y += g.arc * 4 * v * (1 - v);
    return out;
  }
  function baseAt(ms, out) {   // the step chain alone
    out = out || new THREE.Vector3();
    if (ms < startEnd) return out.copy(S).lerp(P0, easeU('out', ms / startEnd));
    let p = P0;
    for (let i = 0; i < segs.length; i++) { const g = segs[i];
      if (ms < g.t0) return out.copy(p);
      if (ms < (g.tc === undefined ? g.t1 : g.tc)) return seg(g, (ms - g.t0) / (g.t1 - g.t0), out);
      p = g.Bc || g.B; }
    return out.copy(p);
  }
  // rotate events: progress (eased, held after the end / cut), live ones in start order
  const RV = rots.filter(e => !e.dead).sort((a, b) => a.t0 - b.t0);
  const evU = (e, ms) => ms < e.t0 ? -1 : easeU(e.ease, (Math.min(ms, e.tc === undefined ? e.t1 : e.tc) - e.t0) / Math.max(1e-6, e.t1 - e.t0));
  // strike steps follow the target live: the target's move since the start is added in along a strike (eased like it)
  // and kept for every step after it (they go on from where it struck)
  const homes = segs.filter(g => g.home), _dT = new THREE.Vector3();
  function homeW(ms) { let w = 0; for (const g of homes) { if (ms < g.t0) break; const te = g.tc === undefined ? g.t1 : g.tc;
      w = ms >= te ? 1 : Math.max(w, easeU(g.ease, (ms - g.t0) / Math.max(1e-6, g.t1 - g.t0))); } return w; }
  const at = homes.length ? function (ms, out, Tlive) { out = baseAt(ms, out); if (Tlive) { const w = homeW(ms); if (w > 0) out.addScaledVector(_dT.copy(Tlive).sub(T), w); } return out; } : baseAt;   // turning never moves the body
  function rotAt(ms, out) {   // the body's turn at ms (held after each step, kept to the action's end)
    out = out || {}; out.yaw = out.pitch = out.roll = out.byaw = out.bpitch = out.broll = 0; let lp = null;
    for (let i = 0; i < RV.length; i++) { const e = RV[i], u = evU(e, ms); if (u < 0) break;
      out.yaw += e.d.yaw * u; out.pitch += e.d.pitch * u; out.roll += e.d.roll * u;
      if (e.lp) { out.byaw += e.d.yaw * u; out.bpitch += e.d.pitch * u; out.broll += e.d.roll * u; lp = e.lp; } }
    out.lx = lp ? lp.x : 0; out.ly = lp ? lp.y : ROT_C; out.lz = lp ? lp.z : 0;
    return out;
  }
  const E = at(Math.max(total, stepsEnd) + 1);
  function samples(n) { const pts = []; n = n || 48; const end = Math.max(total, stepsEnd); for (let i = 0; i <= n; i++) pts.push(at(end * i / n)); return pts; }
  return {at, rot: RV.length ? rotAt : null, total, face: c.face, P0, E, S, T, F, startEnd, t0: at0, t1: stepsEnd, stepsEnd, blinks, samples, cfg: c, sgn, self: true, track: homes.length > 0,
    fwdYaw: Math.atan2(F.z, F.x), blink: c.start_mode === 'blink' || c.start_mode === 'blade', blade: c.start_mode === 'blade' && !!blade};
}
function orbitAt(g, v, out) {
  const a = g.deg * v, ca = Math.cos(a), sa = Math.sin(a), f = g.vf * ca - g.vl * sa, l = g.vf * sa + g.vl * ca;
  return out.set(g.C.x + g.eF.x * f + g.eL.x * l, g.A.y + g.up * v, g.C.z + g.eF.z * f + g.eL.z * l);
}

/* Boundary (move3d.bound, Daniel 2026-12-05): wraps a plan so at(ms, out, Tlive) never leaves the allowed space round
   the target. Tlive = the target's feet now (game); none = where it stood at the start (plan.T). The frame is locked at
   the start: Z = level from the target toward where the fighter stood, X = toward Side, Y = up. Each axis range is a
   hard wall; the overall min / max is a sphere round the target's feet. Outside = the closest allowed spot (a sphere
   pushes straight out / in, a wall clamps), alternated a few times so both hold where they can; where they cannot
   both hold (e.g. an axis range wholly inside the min distance) the axis ranges win. */
function boundOn(c) { return !!(c && c.bound) && (num(c.bound_min_m, 0) > 0 || num(c.bound_max_m, 0) > 0 || !!(c.bound_x || c.bound_y || c.bound_z)); }
function boundFrame(P, fallbackYaw) {
  let zx = P.S.x - P.T.x, zz = P.S.z - P.T.z, l = Math.hypot(zx, zz);
  if (l < 1e-4 || !isFinite(l)) {
    if (P.F) { zx = -P.F.x; zz = -P.F.z; } else { const y = isFinite(fallbackYaw) ? fallbackYaw : 0; zx = -Math.cos(y); zz = -Math.sin(y); }
    l = Math.hypot(zx, zz) || 1;
  }
  const Z = new THREE.Vector3(zx / l, 0, zz / l), sg = P.sgn || 1, X = new THREE.Vector3(-Z.z * sg, 0, Z.x * sg);
  return {X, Z};
}
function boundClamp(c, Fr, p, T, out) {
  out = out || new THREE.Vector3();
  const dx = p.x - T.x, dz = p.z - T.z, X = Fr.X, Z = Fr.Z;
  let x = dx * X.x + dz * X.z, y = p.y - T.y, z = dx * Z.x + dz * Z.z;
  const mn = Math.max(0, num(c.bound_min_m, 0)), mx = Math.max(0, num(c.bound_max_m, 0));
  const lim = k => { if (!c['bound_' + k]) return null; let a = num(c['bound_' + k + '_min'], -1e9), b = num(c['bound_' + k + '_max'], 1e9); return a <= b ? [a, b] : [b, a]; };
  const LX = lim('x'), LY = lim('y'), LZ = lim('z');
  const axes = () => { if (LX) x = Math.min(LX[1], Math.max(LX[0], x)); if (LY) y = Math.min(LY[1], Math.max(LY[0], y)); if (LZ) z = Math.min(LZ[1], Math.max(LZ[0], z)); };
  for (let i = 0; i < 6; i++) {
    axes();
    let r = Math.hypot(x, y, z), moved = false;
    if (mx > 0 && mx >= mn && r > mx) { const k = mx / r; x *= k; y *= k; z *= k; moved = true; }
    else if (mn > 0 && r < mn) {
      if (r < 1e-6) { x = 0; y = 0; z = mn; }   // right on the target: out to the front
      else { const k = mn / r; x *= k; y *= k; z *= k; }
      moved = true;
    }
    if (!moved) break;
  }
  axes();
  return out.set(T.x + X.x * x + Z.x * z, T.y + y, T.z + X.z * x + Z.z * z);
}
function boundPlan(P, fallbackYaw) {
  if (!P || !boundOn(P.cfg)) return P;
  const c = P.cfg, Fr = boundFrame(P, fallbackYaw), raw = P.at;
  if (c.bound_start) {   // Only at start: snap the first ms into bounds, then no boundary; the rest rides the same offset
    // (measured from the target: the offset fades out along the path, 2026-12-11, so the end spot still lands where
    // it is set instead of being carried off the target by the snap)
    const r0 = raw(0, new THREE.Vector3()), d = boundClamp(c, Fr, r0, P.T, new THREE.Vector3()).sub(r0), pg = !P.self && P.prog;
    P.at = function (ms, out, Tlive) { return raw(ms, out, Tlive).addScaledVector(d, pg ? 1 - pg(ms) : 1); };
    P.samples = function (n) { const pts = []; n = n || 48; const end = Math.max(P.total, P.stepsEnd || 0); for (let i = 0; i <= n; i++) pts.push(P.at(end * i / n)); return pts; };
    P.P0 = P.P0.clone().add(d); P.E = P.E.clone().add(d);
    P.bound = {X: Fr.X, Z: Fr.Z, start: true, clamp: (p, T, out) => boundClamp(c, Fr, p, T || P.T, out)};
    return P;
  }
  P.at = function (ms, out, Tlive) { out = raw(ms, out, Tlive); return boundClamp(c, Fr, out, Tlive || P.T, out); };
  P.samples = function (n) { const pts = []; n = n || 48; const end = Math.max(P.total, P.stepsEnd || 0); for (let i = 0; i <= n; i++) pts.push(P.at(end * i / n)); return pts; };
  P.P0 = boundClamp(c, Fr, P.P0, P.T); P.E = boundClamp(c, Fr, P.E, P.T);
  P.bound = {X: Fr.X, Z: Fr.Z, clamp: (p, T, out) => boundClamp(c, Fr, p, T || P.T, out)};
  return P;
}

G.FX3D = {boundOn, boundPlan, MOVE_FRAMES, STEP_KINDS, ROT_PIVOTS, STEP_DEFAULTS, STEP_PIVOTS, STEP_DIRS, stepCfg, selfPlan, hyperKind, U, HURT, ANCHORS, LAYS, PIVOTS, DEF3D, KB_DIRS, MOVE_DEFAULTS, MOVE_PATHS, START_MODES, MOVE_EASES, RENDERS, CHUNKS, TOON_PRIMS, STRIKE_LIMBS,
  PART_KEYS, PART_COLORS, PART_INKS, partsOf, extrasOf, partCfg,
  strikeKind, bladeKind, gunKind, cfg3d, is3d, blade3, BS_SHAPES, SWING_DEFAULTS, SWING_HANDS, SWING_KB, swingCfg, SWING_COPY_DEFAULTS, swingCopyCfg, autoLay, layOf, moveCfg, byAction, Runner, movePlan, spotAround, easeU};
})(window);

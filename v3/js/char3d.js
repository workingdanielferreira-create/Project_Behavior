'use strict';
/* Character Studio 3D runtime (V3, Daniel 2026-12-13). ONE copy, shared by the studio (v3/tools/charstudio3d.html) and,
   later, the game / Rig Forge 3D / FX Studio 3D: it builds a character from a design file
   characters/<name>/<name>.char3d.json (format pb_char3d) out of the base bodies, outfit parts, hair and weapons in
   characters/ (credits: characters/bases/CREDITS.md, characters/weapons3d/CREDITS.md).

   The rig comes first (Daniel's top rule: "the rig must keep moving the model exactly as it was set up"):
   - nothing here adds, removes, renames or turns a bone. Body sliders only change bone LENGTHS (the rest position of a
     child bone along / across its parent) and how thick the flesh round a bone is;
   - the change is BAKED: every skinned mesh is reshaped in its rest pose with its own skin weights (each bone's share of
     a vertex moved by that bone's change), then re-bound to the new rest skeleton (fresh inverse bind matrices). The
     result is an ordinary skinned mesh on an ordinary, unscaled skeleton, so animation clips (rotations; the hips'
     height is scaled by retarget.js) move it exactly as before, and retarget.js keeps working on it;
   - outfit parts / hair made for the same skeleton are bound to the base body's own bones by name, and reshaped with
     the same bake, so they follow the body and every slider;
   - weapons hang from Weapon_R / Weapon_L bones (RIG_SPEC section 2), added under the hands when a base has none, and
     built by weapons3d.js exactly as in Rig Forge 3D and the game.
   Needs three.js r128, GLTFLoader, retarget.js (rtCanon, RT_CHAIN), weapons3d.js. */

const C3D_FORMAT = 'pb_char3d', C3D_VERSION = 1;

/* ---- the asset catalogue (paths relative to the characters folder). The studio also scans the folder, so a new
   file dropped into characters/bases/ shows up with a name made from its file name. ---- */
/* asset sources: every credit / licence set to unknown (Daniel 2026-12-16: "make all credit of all assets set to unknown") */
const C3D_SRC = {
  ubc: {name: 'unknown', lic: 'unknown', url: ''},
  outfits: {name: 'unknown', lic: 'unknown', url: ''},
  ual: {name: 'unknown', lic: 'unknown', url: ''},
  proxy: {name: 'unknown', lic: 'unknown', url: ''},
  vroid: {name: 'unknown', lic: 'unknown', url: ''},
  quechan: {name: 'unknown', lic: 'unknown', url: ''},
  kzu: {name: 'unknown', lic: 'unknown', url: ''},
  stock: {name: 'unknown', lic: 'unknown', url: ''},
  supplied: {name: 'unknown', lic: 'unknown', url: ''},
  anime: {name: 'unknown', lic: 'unknown', url: ''},
  girush: {name: 'unknown', lic: 'unknown', url: ''},
  weapons: {name: 'unknown', lic: 'unknown', url: ''}};
const C3D_BASES = [
  {id: 'ubc_male', name: 'Base male', file: 'bases/quaternius_ubc/Superhero_Male.glb', src: 'ubc', sex: 'male',
   skins: [{id: 'light', name: 'Light', file: 'bases/quaternius_ubc/skins/T_Superhero_Male_Light.jpg'},
           {id: 'dark', name: 'Dark', file: 'bases/quaternius_ubc/skins/T_Superhero_Male_Dark.jpg'}]},
  {id: 'ubc_female', name: 'Base female', file: 'bases/quaternius_ubc/Superhero_Female.glb', src: 'ubc', sex: 'female',
   skins: [{id: 'light', name: 'Light', file: 'bases/quaternius_ubc/skins/T_Superhero_Female_Light.jpg'},
           {id: 'dark', name: 'Dark', file: 'bases/quaternius_ubc/skins/T_Superhero_Female_Dark.jpg'}]},
  {id: 'yw_male', name: 'Anime male (YW)', file: 'bases/girush_yw/YW_Male.glb', src: 'girush', sex: 'male', skins: []},
  // more templates (Daniel 2026-12-15), rigged to the game skeleton by v3/tools/blender/base_import.py; own hair / clothes
  {id: 'vroid_female', name: 'Anime female (VRoid)', file: 'bases/vroid_bases/VRoid_Female.glb', src: 'vroid', sex: 'female', skins: []},
  {id: 'vroid_female_twintails', name: 'Anime female, twin tails (VRoid)', file: 'bases/vroid_bases/VRoid_Female_Twin_Tails.glb', src: 'vroid', sex: 'female', skins: []},
  {id: 'vroid_male', name: 'Anime male (VRoid)', file: 'bases/vroid_bases/VRoid_Male.glb', src: 'vroid', sex: 'male', skins: []},
  {id: 'vroid_male_fumiriya', name: 'Anime male, long coat (VRoid)', file: 'bases/vroid_bases/VRoid_Male_Fumiriya.glb', src: 'vroid', sex: 'male', skins: []},
  {id: 'freya_female', name: 'Realistic female (Freya)', file: 'bases/supplied_bases/Freya_Female.glb', src: 'supplied', sex: 'female', skins: []},
  {id: 'quechan_female', name: 'Chibi anime female (QueChan)', file: 'bases/oga_bases/QueChan_Female.glb', src: 'quechan', sex: 'female', skins: []},
  {id: 'kzu_female', name: 'Street female (Kzu)', file: 'bases/oga_bases/Kzu_Female.glb', src: 'kzu', sex: 'female', skins: []},
  {id: 'lucia_female', name: 'Realistic female (Lucia)', file: 'bases/supplied_bases/Lucia_Female.glb', src: 'supplied', sex: 'female', skins: []},
  {id: 'mannequin_female', name: 'Mannequin female', file: 'bases/supplied_bases/Mannequin_Female.glb', src: 'stock', sex: 'female', skins: []},
  {id: 'mannequin_male', name: 'Mannequin male', file: 'bases/supplied_bases/Mannequin_Male.glb', src: 'stock', sex: 'male', skins: []},
  {id: 'ual', name: 'Game body (mannequin)', file: 'ual_swordsman/ual_swordsman.glb', src: 'ual', sex: '', skins: []}];
/* part slots, in the order they are listed. One part per slot. */
const C3D_SLOTS = [
  ['hair', 'Hair'], ['eyebrows', 'Eyebrows'], ['beard', 'Beard'], ['head', 'Headwear'], ['face', 'Face (glasses, masks)'], ['neck', 'Neck'],
  ['shoulders', 'Shoulders'], ['outer', 'Over the top'], ['torso', 'Torso'], ['belt', 'Belt'], ['skirt', 'Skirt / tails'], ['arms', 'Arms'], ['bracers', 'Bracers'],
  ['hands', 'Hands'], ['legs', 'Legs'], ['knees', 'Knee pads'], ['socks', 'Socks'], ['feet', 'Feet']];
/* file name -> slot (first match wins) */
const C3D_SLOT_RULES = [[/hair_beard/i, 'beard'], [/skirt|coattails/i, 'skirt'], [/^hair_/i, 'hair'], [/^eyebrows_/i, 'eyebrows'], [/_head_/i, 'head'],
  [/_acc_pauldron/i, 'shoulders'], [/_body_belt/i, 'belt'], [/_body/i, 'torso'], [/_arms_bracer/i, 'bracers'], [/_arms/i, 'arms'],
  [/_feet_kneepad/i, 'knees'], [/_feet/i, 'feet'], [/_legs/i, 'legs']];
const C3D_PART_FILES = ['quaternius_ubc/Hair_Long.glb', 'quaternius_ubc/Hair_Buns.glb', 'quaternius_ubc/Hair_SimpleParted.glb',
  'quaternius_ubc/Hair_Buzzed.glb', 'quaternius_ubc/Hair_BuzzedFemale.glb', 'quaternius_ubc/Hair_Beard.glb',
  'quaternius_ubc/Eyebrows_Regular.glb', 'quaternius_ubc/Eyebrows_Female.glb',
  'anime_parts/Hair_Ponytail.glb', 'anime_parts/Hair_TwinTails.glb', 'anime_parts/Anime_Skirt_Pleated.glb', 'anime_parts/Anime_Skirt_CoatTails.glb'].concat(
  ['Male_Ranger_Head_Hood', 'Female_Ranger_Head_Hood', 'Male_Ranger_Acc_Pauldron', 'Female_Ranger_Acc_Pauldrons',
   'Male_Ranger_Body', 'Female_Ranger_Body', 'Male_Peasant_Body', 'Female_Peasant_Body', 'Male_Ranger_Body_Belts',
   'Female_Ranger_Body_Belts', 'Male_Ranger_Arms', 'Female_Ranger_Arms', 'Male_Peasant_Arms', 'Female_Peasant_Arms',
   'Male_Ranger_Arms_Bracer', 'Female_Ranger_Arms_Bracer', 'Male_Ranger_Legs', 'Female_Ranger_Legs', 'Male_Peasant_Legs',
   'Female_Peasant_Legs', 'Male_Ranger_Feet_KneePads', 'Female_Ranger_Feet_Kneepads', 'Male_Ranger_Feet_Boots',
   'Female_Ranger_Feet_Boots', 'Male_Peasant_Feet', 'Female_Peasant_Feet'].map(n => 'quaternius_outfits/parts/' + n + '.glb')).map(f => 'bases/' + f);
function c3dPartInfo(file) {
  const base = String(file).split('/').pop().replace(/\.glb$/i, ''), vr = /vroid_hair\//.test(file),
    sp = /supplied_parts\//.test(file),
    px = vr ? [0, 'hair'] : String(file).match(/(?:proxy|supplied)_parts\/(\w+)\//);   // proxy_parts|supplied_parts/<slot>/<Sex>_<Item>.glb, vroid_hair/<Sex>_<Style>.glb
  const rule = px ? [0, px[1]] : C3D_SLOT_RULES.find(r => r[0].test(base));
  const name = px ? base.replace(/^(Male|Female)_/, '').replace(/_/g, ' ') : base.replace(/^(Male|Female)_/, (m, s) => s + ' ').replace(/^Hair_|^Eyebrows_/, '').replace(/_/g, ' ').replace(/\bAcc\b /, '');
  return {file, id: base, slot: rule ? rule[1] : 'torso', name, sex: /^female/i.test(base) ? 'female' : /^male/i.test(base) ? 'male' : '',
    src: /quaternius_outfits/.test(file) ? 'outfits' : /quaternius_ubc/.test(file) ? 'ubc' : /anime_parts/.test(file) ? 'anime' : vr ? 'vroid' : sp ? 'supplied' : px ? 'proxy' : ''};}
/* Anime looks (Daniel 2026-12-14: no medieval default, standout characters, female AND male): whole outfits made of
   the Proxy wardrobe (characters/bases/proxy_parts, fitted to both UBC bodies). slot: [item, tint]. */
const C3D_LOOKS = {
  'Street runner': {hair: ['Feathered_Short_Cut', '#e8e2d6'], torso: ['Hoodie_with_Hood_Down', '#ffffff'], legs: ['Baggy_Cargo_Pants', '#ffffff'], hands: ['Fingerless_Gloves', '#3a3f4a'], feet: ['Running_Shoes', '#ff6a3d'], face: ['Elevation_Mask', '#ffffff']},
  'Kitsune ronin': {hair: ['Half_Top_Knot', '#1a1412'], face: ['Kitsune_Mask', '#ffffff'], torso: ['Sleeveless_Turtleneck', '#2a2f45'], outer: ['Open_Front_Cardigan', '#9a3b2e'], legs: ['Palazzo_Pants', '#ffffff'], hands: ['Wrist_Cuffs', '#d8b56a'], feet: ['Sandals', '#ffffff']},
  'Idol': {hair: ['Pigtails', '#ff9ac8'], head: ['Cat_Ears', '#ffffff'], neck: ['Choker_Necklace', '#ffffff'], torso: ['Off_The_Shoulder_Top', '#ffffff'], skirt: ['Tiered_Skirt', '#ffc0e0'], socks: ['Thigh_Socks', '#ffffff'], feet: ['Platform_Ankle_Boots', '#ffffff']},
  'Agent': {hair: ['Sleek_Bun', '#1a1412'], face: ['Sunglasses', '#ffffff'], torso: ['Collared_Shirt', '#ffffff'], outer: ['Blazer', '#ffffff'], neck: ['Neck_Tie', '#8a1f1f'], legs: ['Dress_Pants', '#ffffff'], hands: ['Black_Gloves', '#ffffff'], feet: ['Work_Boots', '#3a3030']},
  'Shadow assassin': {head: ['Assassin_Hood', '#ffffff'], face: ['Face_Scarf', '#2a2a35'], torso: ['Long_Sleeve_Athletic_Top', '#30304a'], legs: ['Leggings', '#ffffff'], hands: ['Fingerless_Gloves', '#ffffff'], feet: ['Work_Boots', '#2a2a2a']},
  'Cyber scout': {hair: ['Peek_a_Boo_Bangs', '#3a3f8a'], face: ['Scouter', '#ffffff'], head: ['ATC_Headset', '#ffffff'], torso: ['Full_Bodysuit', '#4a5070'], hands: ['Shoulder_Gloves', '#20232c'], feet: ['Knee_High_Chunky_Heel_Boots', '#ffffff']},
  'Skater': {hair: ['Double_Buns', '#d8b56a'], head: ['Headband', '#ffffff'], torso: ['Cropped_Sweatshirt', '#ffffff'], legs: ['Short_Shorts', '#ffffff'], socks: ['Knee_Socks', '#ffffff'], feet: ['Roller_Skates', '#ffffff']},
  'Witch': {head: ['Witch_Hat', '#ffffff'], hair: ['Long_Wavy_Hair', '#8a1f1f'], torso: ['Corset_Top', '#2a2030'], skirt: ['Asymmetric_Ruffle_Skirt', '#5a3a7a'], hands: ['Arm_Warmers', '#ffffff'], socks: ['Thigh_Socks', '#2a2030'], feet: ['Knee_High_Block_Heel_Boots', '#2a2030']},
  'Duelist': {hair: ['Long_Mid_Ponytail', '#e8e2d6'], face: ['Monocle', '#ffffff'], torso: ['Formal_Waistcoat', '#ffffff'], outer: ['Sash', '#c03040'], legs: ['Dress_Pants', '#ffffff'], hands: ['White_Gloves', '#ffffff'], feet: ['Knee_High_Block_Heel_Boots', '#3a2a20']},
  'Brawler': {hair: ['Mullet', '#a7743c'], neck: ['Gold_Necklace', '#ffffff'], torso: ['Tank_Top', '#f0f0f0'], legs: ['Sweatpants', '#3a3f4a'], hands: ['Washbands', '#c03040'], feet: ['Running_Shoes', '#ffffff']},
  'Masquerade': {hair: ['Long_Curly_Hair', '#1a1412'], face: ['Colombina_Mask', '#ffd040'], neck: ['Pearl_Necklace', '#ffffff'], torso: ['Evening_Gown', '#8a1f3a'], hands: ['Shoulder_Gloves', '#1a1a1a'], feet: ['Ankle_Strap_Stilettos', '#1a1a1a']},
  'Snow ops': {head: ['Ski_Helmet', '#ffffff'], face: ['Ski_Goggles', '#ffffff'], torso: ['Winter_Jacket_with_Hood', '#ffffff'], legs: ['Baggy_Cargo_Pants', '#e8e8e8'], hands: ['Black_Gloves', '#ffffff'], feet: ['Knee_High_Chunky_Heel_Boots', '#ffffff']}};
/* a look's part file for a body (sex 'female' / 'male') */
function c3dLookFile(slot, id, sex) { return 'bases/proxy_parts/' + slot + '/' + (sex === 'male' ? 'Male_' : 'Female_') + id + '.glb'; }
/* whole outfits = a part per slot (the pack's full outfit files are these same parts) */
const C3D_OUTFITS = {
  'Male ranger': {sex: 'male', parts: {head: 'Male_Ranger_Head_Hood', shoulders: 'Male_Ranger_Acc_Pauldron', torso: 'Male_Ranger_Body', belt: 'Male_Ranger_Body_Belts', arms: 'Male_Ranger_Arms', bracers: 'Male_Ranger_Arms_Bracer', legs: 'Male_Ranger_Legs', knees: 'Male_Ranger_Feet_KneePads', feet: 'Male_Ranger_Feet_Boots'}},
  'Male peasant': {sex: 'male', parts: {torso: 'Male_Peasant_Body', arms: 'Male_Peasant_Arms', legs: 'Male_Peasant_Legs', feet: 'Male_Peasant_Feet'}},
  'Female ranger': {sex: 'female', parts: {head: 'Female_Ranger_Head_Hood', shoulders: 'Female_Ranger_Acc_Pauldrons', torso: 'Female_Ranger_Body', belt: 'Female_Ranger_Body_Belts', arms: 'Female_Ranger_Arms', bracers: 'Female_Ranger_Arms_Bracer', legs: 'Female_Ranger_Legs', knees: 'Female_Ranger_Feet_Kneepads', feet: 'Female_Ranger_Feet_Boots'}},
  'Female peasant': {sex: 'female', parts: {torso: 'Female_Peasant_Body', arms: 'Female_Peasant_Arms', legs: 'Female_Peasant_Legs', feet: 'Female_Peasant_Feet'}}};

/* ---- body sliders. Bones by RIG_SPEC (Mixamo) name; S = Left / Right. How: L = bone length (moves its children out
   along it), T = thickness across it, G = the bone AND everything below it grow evenly (head, hands, feet).
   side: one value per side (linked by the studio's Link L / R). ---- */
const C3D_BODY = [
  {k: 'bulk', g: 'Overall', l: 'Build (thin .. heavy)', how: 'T', bones: ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'SShoulder', 'SArm', 'SForeArm', 'SUpLeg', 'SLeg'], min: .5, max: 2},
  {k: 'head', g: 'Head & neck', l: 'Head size', how: 'G', bones: ['Head'], min: .5, max: 1.8},
  {k: 'neck_len', g: 'Head & neck', l: 'Neck length', how: 'L', bones: ['Neck'], min: .3, max: 2.5},
  {k: 'neck_thick', g: 'Head & neck', l: 'Neck thickness', how: 'T', bones: ['Neck'], min: .5, max: 2.2},
  {k: 'torso_len', g: 'Torso', l: 'Torso length', how: 'L', bones: ['Spine', 'Spine1', 'Spine2'], min: .5, max: 1.8},
  {k: 'chest', g: 'Torso', l: 'Chest', how: 'T', bones: ['Spine2'], min: .5, max: 2.2},
  {k: 'waist', g: 'Torso', l: 'Waist', how: 'T', bones: ['Spine', 'Spine1'], min: .5, max: 2.2},
  {k: 'hips', g: 'Torso', l: 'Hips', how: 'T', bones: ['Hips'], min: .5, max: 2.2},
  {k: 'bust', g: 'Torso', l: 'Bust', how: 'R', bones: [], min: .3, max: 3},
  {k: 'glutes', g: 'Torso', l: 'Glutes', how: 'R', bones: [], min: .4, max: 2.6},
  {k: 'shoulders', g: 'Torso', l: 'Shoulder width', how: 'L', bones: ['SShoulder'], min: .4, max: 2, side: 1},
  {k: 'upper_arm_len', g: 'Arms', l: 'Upper arm length', how: 'L', bones: ['SArm'], min: .5, max: 1.8, side: 1},
  {k: 'upper_arm_thick', g: 'Arms', l: 'Upper arm thickness', how: 'T', bones: ['SArm'], min: .5, max: 2.4, side: 1},
  {k: 'forearm_len', g: 'Arms', l: 'Forearm length', how: 'L', bones: ['SForeArm'], min: .5, max: 1.8, side: 1},
  {k: 'forearm_thick', g: 'Arms', l: 'Forearm thickness', how: 'T', bones: ['SForeArm'], min: .5, max: 2.4, side: 1},
  {k: 'hand', g: 'Arms', l: 'Hand size', how: 'G', bones: ['SHand'], min: .5, max: 2, side: 1},
  {k: 'thigh_len', g: 'Legs', l: 'Thigh length', how: 'L', bones: ['SUpLeg'], min: .5, max: 1.8, side: 1},
  {k: 'thigh_thick', g: 'Legs', l: 'Thigh thickness', how: 'T', bones: ['SUpLeg'], min: .5, max: 2.4, side: 1},
  {k: 'shin_len', g: 'Legs', l: 'Shin length', how: 'L', bones: ['SLeg'], min: .5, max: 1.8, side: 1},
  {k: 'shin_thick', g: 'Legs', l: 'Shin thickness', how: 'T', bones: ['SLeg'], min: .5, max: 2.4, side: 1},
  {k: 'foot', g: 'Legs', l: 'Foot size', how: 'G', bones: ['SFoot'], min: .5, max: 2, side: 1}];
/* how R = a soft region of flesh (no bone: bust, glutes), shaped before the bone bake like the face; 1 = as modelled */
/* body keys as stored: side sliders get _L / _R */
function c3dBodyKeys() { const out = []; C3D_BODY.forEach(s => { if (s.side) out.push(s.k + '_L', s.k + '_R'); else out.push(s.k); }); return out; }
const C3D_BODY_PRESETS = {
  'Neutral': {},
  'Slim': {bulk: .85, chest: .92, waist: .88, hips: .94, neck_thick: .9},
  'Athletic': {bulk: 1.06, chest: 1.12, waist: .92, shoulders: 1.1, upper_arm_thick: 1.1, thigh_thick: 1.06},
  'Heavy': {bulk: 1.3, chest: 1.15, waist: 1.4, hips: 1.2, neck_thick: 1.2},
  'Hero': {chest: 1.2, waist: .9, shoulders: 1.2, upper_arm_thick: 1.2, forearm_thick: 1.15, neck_thick: 1.15, head: .92, thigh_len: 1.06, shin_len: 1.06},
  'Lanky': {bulk: .85, torso_len: 1.1, upper_arm_len: 1.15, forearm_len: 1.15, thigh_len: 1.15, shin_len: 1.15, neck_len: 1.2},
  'Chibi': {head: 1.6, torso_len: .75, upper_arm_len: .7, forearm_len: .7, thigh_len: .65, shin_len: .65, hand: 1.2, foot: 1.2, neck_len: .5},
  /* anime-style proportions (long legs, small head, slim limbs; original presets, made to read like stylised action-game
     casts) */
  'Anime heroine': {head: .9, neck_len: 1.15, neck_thick: .82, shoulders: .9, upper_arm_thick: .82, forearm_thick: .8, hand: .88, chest: .95, waist: .8, hips: 1.12,
    bust: 1.35, glutes: 1.15, torso_len: .96, thigh_len: 1.16, shin_len: 1.18, thigh_thick: 1.06, shin_thick: .86, foot: .86},
  'Anime hero': {head: .9, neck_len: 1.1, shoulders: 1.08, chest: 1.05, waist: .86, hips: .95, upper_arm_thick: .95, forearm_thick: .92, thigh_len: 1.13, shin_len: 1.15,
    thigh_thick: .95, shin_thick: .9, hand: .94, foot: .92},
  'Anime petite': {head: 1.06, bulk: .88, neck_thick: .82, shoulders: .86, waist: .84, hips: 1.04, bust: 1.1, upper_arm_thick: .8, forearm_thick: .78, hand: .86,
    thigh_len: 1.08, shin_len: 1.1, shin_thick: .85, foot: .84},
  'Anime tall': {head: .86, neck_len: 1.2, bulk: .92, torso_len: 1.04, upper_arm_len: 1.08, forearm_len: 1.08, waist: .85, thigh_len: 1.2, shin_len: 1.22, shin_thick: .88, foot: .9},
  'Brawler': {bulk: 1.15, chest: 1.25, shoulders: 1.25, upper_arm_thick: 1.35, forearm_thick: 1.4, hand: 1.2, neck_thick: 1.4, head: .9}};

/* ---- the design file ---- */
/* shared colour palette (QoL 6, Daniel 2026-12-14): 4 named colours per character. A part / accessory / weapon
   tint linked to one carries pal = the role, and the studio rewrites its tint when the palette changes. The game only
   reads tint, so a palette never changes how anything is built or moves. */
const C3D_PAL_ROLES = [['main', 'Main'], ['second', 'Second'], ['accent', 'Accent'], ['hair', 'Hair']];
const C3D_PAL_DEF = {main: '#2a2f5a', second: '#f2ecf7', accent: '#ff4f9a', hair: '#1a1412'};
const c3dPalRole = r => C3D_PAL_ROLES.some(x => x[0] === r) ? r : '';
function c3dPalMerge(o) { const p = {}; C3D_PAL_ROLES.forEach(([k]) => { p[k] = c3dCol(o && o[k], C3D_PAL_DEF[k]); }); return p; }
function c3dDefault() {
  const body = {}; c3dBodyKeys().forEach(k => { body[k] = 1; });
  return {format: C3D_FORMAT, version: C3D_VERSION, name: 'new_character', base: 'ubc_male', skin: 'light', skin_tint: '#ffffff',
    height: 1.8, body, bones: {}, face: c3dFaceDefault(), hide_skin: true, fit_on: true, base_meshes: {}, parts: {hair: c3dPartDef('bases/quaternius_ubc/Hair_SimpleParted.glb')},
    weapons: {R: false, L: false}, grip: {R: c3dGripDef(), L: c3dGripDef()}, acc: [], swing_on: true, shade: Object.assign({}, C3D_SHADE_DEF), palette: Object.assign({}, C3D_PAL_DEF), notes: ''};}
/* swing = how much the part's hanging bits swing (0 = rigid, as before), stiff = how fast they spring back */
function c3dPartDef(file) { return {file, tint: '#ffffff', fit: 0, pos: [0, 0, 0], rot: [0, 0, 0], scale: 1, swing: C3D_SW_SLOTS[c3dPartInfo(file).slot] || 0, stiff: .5}; }
/* design.jiggle = {joint: {swing, stiff, weight, col, thr, damp, k_up, k_side, rot, lim, stretch}}: this character's own amount / stiffness / gravity weight /
   damping / up-down + side stiffness x / swing about the joint + its angle limit + squash and stretch (rigfit.js RF_JIG_RANGE) /
   collision / collision threshold (cm) / skin weight coverage (cov_up / down / left / right / front / back, cm -20..20) /
   spread limit (spread cm 0..20, -1 = off) / crease stop (crease 0..1, 0 = off)
   for a joint its rig makes jiggle
   (Rig Studio 3D rig.jiggle); a missing value = the rig's */
function c3dJigMerge(o) { const out = {}; if (!o || typeof o !== 'object') return out;
  for (const n in o) { const j = o[n] || {}, e = {}; if (j.swing != null) e.swing = c3dNum(j.swing, .5, 0, 1); if (j.stiff != null) e.stiff = c3dNum(j.stiff, .5, 0, 1); if (j.weight != null) e.weight = c3dNum(j.weight, 0, 0, 1); if (j.col != null) e.col = c3dNum(j.col, 0, 0, 1); if (j.thr != null) e.thr = c3dNum(j.thr, 1, 0, 5); if (typeof RF_JIG_RANGE === 'object') Object.keys(RF_JIG_RANGE).forEach(k => { if (j[k] != null) e[k] = c3dNum(j[k], RF_JIG_DEF[k], RF_JIG_RANGE[k][0], RF_JIG_RANGE[k][1]); }); ['up', 'down', 'left', 'right', 'front', 'back'].forEach(k => { if (j['cov_' + k] != null) e['cov_' + k] = c3dNum(j['cov_' + k], 0, -20, 20); }); if (j.spread != null) e.spread = c3dNum(j.spread, -1, -1, 20); if (j.crease != null) e.crease = c3dNum(j.crease, 0, 0, 1); if (j.floor != null) e.floor = c3dNum(j.floor, 0, 0, .9); if (j.cov_corner != null) e.cov_corner = c3dNum(j.cov_corner, 0, 0, 1) > 0 ? 1 : 0; if (Object.keys(e).length) out[String(n).replace(/[^\w.\-]/g, '')] = e; }
  return out; }
function c3dGripDef() { return {pos: [0, 0, 0], rot: [0, 0, 0]}; }
const c3dNum = (v, d, lo, hi) => { v = +v; if (!isFinite(v)) v = d; return Math.max(lo, Math.min(hi, v)); };
const c3dCol = (v, d) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d;
const c3dVec = (v, d, lo, hi) => [0, 1, 2].map(i => c3dNum(v && v[i], d, lo, hi));
/* any input -> a clean design (missing / bad values = defaults; unknown keys dropped) */
function c3dMerge(j) {
  const D = c3dDefault(), o = j && typeof j === 'object' ? j : {};
  const out = {format: C3D_FORMAT, version: C3D_VERSION, name: String(o.name || D.name).replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '_') || D.name,
    base: typeof o.base === 'string' && o.base ? o.base : D.base, skin: typeof o.skin === 'string' ? o.skin : D.skin,
    skin_tint: c3dCol(o.skin_tint, D.skin_tint), height: c3dNum(o.height, D.height, .5, 4), body: {}, bones: c3dJointMerge(o.bones), face: {}, hide_skin: o.hide_skin !== false, fit_on: o.fit_on !== false, base_meshes: {}, parts: {},
    weapons: {R: false, L: false}, grip: {}, acc: c3dAccMerge(o.acc), swing_on: o.swing_on !== false, jiggle: c3dJigMerge(o.jiggle), shade: c3dShadeMerge(o.shade), palette: c3dPalMerge(o.palette), notes: typeof o.notes === 'string' ? o.notes : ''};
  /* the files the base + skin come from, written into the file too, so a reader (build_kits.py packs them for the
     game) needs no copy of the catalogue */
  const B = c3dBase(out.base); out.base_file = B ? B.file : String(o.base_file || out.base);
  const sk = B && B.skins.find(x => x.id === out.skin); out.skin_file = sk ? sk.file : '';
  const b = o.body || {};
  C3D_BODY.forEach(s => { const keys = s.side ? [s.k + '_L', s.k + '_R'] : [s.k];
    keys.forEach(k => { out.body[k] = c3dNum(b[k] != null ? b[k] : b[s.k], 1, .2, 3); }); });
  const fc = o.face || {}; C3D_FACE.forEach(s => { out.face[s.k] = c3dNum(fc[s.k], 0, -2, 2); });
  const bm = o.base_meshes || {};
  for (const n in bm) { const m = bm[n] || {}; out.base_meshes[n] = {on: m.on !== false, tint: c3dCol(m.tint, '#ffffff')};
    if (m.swing != null) out.base_meshes[n].swing = c3dNum(m.swing, 0, 0, 1); if (m.stiff != null) out.base_meshes[n].stiff = c3dNum(m.stiff, .5, 0, 1);
    if (m.pos || m.rot || m.scale != null) { const P = {pos: c3dVec(m.pos, 0, -1, 1), rot: c3dVec(m.rot, 0, -180, 180), scale: c3dNum(m.scale, 1, .2, 3)};   // the model's own piece moved / turned / sized (Parts tab)
      if (P.scale !== 1 || P.pos.some(v => v) || P.rot.some(v => v)) Object.assign(out.base_meshes[n], P); } }
  const P = o.parts && typeof o.parts === 'object' ? o.parts : D.parts;
  C3D_SLOTS.forEach(([slot]) => { const p = P[slot]; if (!p || typeof p.file !== 'string') return;
    out.parts[slot] = {file: p.file, tint: c3dCol(p.tint, '#ffffff'), fit: c3dNum(p.fit, 0, 0, 1),
      pos: c3dVec(p.pos, 0, -1, 1), rot: c3dVec(p.rot, 0, -180, 180), scale: c3dNum(p.scale, 1, .2, 3),
      swing: c3dNum(p.swing, C3D_SW_SLOTS[slot] || 0, 0, 1), stiff: c3dNum(p.stiff, .5, 0, 1)};
    if (c3dPalRole(p.pal)) out.parts[slot].pal = p.pal; if (p.dye) out.parts[slot].dye = true; });
  { const fb = new Set(); if (!/^ubc_/.test(out.base)) for (const k in out.parts) if (C3D_XFER_SRC.indexOf(c3dPartInfo(out.parts[k].file).src) >= 0) fb.add(c3dXferBody({base: B || {sex: ''}}, out.parts[k].file));
    out.part_bodies = [...fb].sort(); }   // the UBC bodies the parts are carried from (read by the game, packed by build_kits.py)
  ['R', 'L'].forEach(s => { const w = o.weapons && o.weapons[s]; out.weapons[s] = w && typeof w === 'object' ? JSON.parse(JSON.stringify(w)) : false;
    const g = o.grip && o.grip[s] || {}; out.grip[s] = {pos: c3dVec(g.pos, 0, -.3, .3), rot: c3dVec(g.rot, 0, -180, 180)}; });
  return out;}
function c3dBase(id) { return C3D_BASES.find(b => b.id === id) || null; }
/* per-joint edits {bone name: {L, T, G}} (only values off 1 are kept) */
const C3D_JOINT_KEYS = ['L', 'T', 'G'];
function c3dJointMerge(o) { const out = {}; if (!o || typeof o !== 'object') return out;
  for (const n in o) { const j = o[n]; if (!j || typeof j !== 'object' || !/^[\w\-. ]{1,64}$/.test(n)) continue; const e = {};
    C3D_JOINT_KEYS.forEach(k => { const v = c3dNum(j[k], 1, .2, 3); if (v !== 1) e[k] = v; }); if (Object.keys(e).length) out[n] = e; }
  return out; }

/* ================================================================== building ================================== */
/* load(path) -> Promise<ArrayBuffer | null>; the studio reads the picked folder, the game will read its pack */
/* an original-rig base (its own bones kept, scene extras pb_bone_map) gets its humanoid bones' RIG_SPEC names here
   (retarget.js rtUseMap), so the studio, Rig Studio 3D and the game all see the same names */
function c3dParse(buf) { return new Promise((res, rej) => new THREE.GLTFLoader().parse(buf, '', g => { if (typeof rtUseMap === 'function') rtUseMap(g.scene); res(g); }, rej)); }
const C3D_TPL = {};   // path -> Promise<gltf> (each file parsed once; built characters clone what they need)
function c3dGltf(load, path) { if (!C3D_TPL[path]) C3D_TPL[path] = load(path).then(b => { if (!b) throw new Error('missing ' + path); return c3dParse(b); });
  C3D_TPL[path].catch(() => { delete C3D_TPL[path]; }); return C3D_TPL[path]; }
/* a base body with its rig fix (Rig Studio 3D, Daniel 2026-12-15): <Base>.rig.json beside the .glb moves the joints /
   adds the template's missing bones / sets new skin weights (rigfit.js rfApply), once per loaded file. No sidecar =
   the body exactly as modelled. C3D_RIGS[path] = a rig being edited in Rig Studio 3D (used instead of the file). */
const C3D_RIGS = {};
async function c3dBaseGltf(load, path) { const gl = await c3dGltf(load, path);
  if (!gl.c3dRig) gl.c3dRig = (async () => { if (typeof rfApply !== 'function') return null; let rig = C3D_RIGS[path];
    if (rig === undefined) { try { const b = await load(String(path).replace(/\.glb$/i, '.rig.json')); if (b) rig = JSON.parse(new TextDecoder().decode(b)); } catch (e) { rig = null; } }
    return rig ? rfApply(gl.scene, rig) : null; })();
  await gl.c3dRig; return gl; }
const C3D_TEX = {};
function c3dTexture(load, path) { if (!C3D_TEX[path]) C3D_TEX[path] = load(path).then(b => new Promise((res, rej) => {
    if (!b) { rej(new Error('missing ' + path)); return; }
    const img = new Image(), url = URL.createObjectURL(new Blob([b])); img.onload = () => { const t = new THREE.Texture(img); t.flipY = false;
      t.encoding = THREE.LinearEncoding; t.needsUpdate = true; URL.revokeObjectURL(url); res(t); }; img.onerror = () => rej(new Error('bad image ' + path)); img.src = url; }));
  C3D_TEX[path].catch(() => { delete C3D_TEX[path]; }); return C3D_TEX[path]; }

/* skinned deep copy with its own bones (same as glbody.js glbClone) */
function c3dClone(src) { const out = src.clone(true), bones = {}; out.traverse(o => { if (o.isBone) bones[o.name] = o; });
  const orig = []; src.traverse(o => { if (o.isSkinnedMesh) orig.push(o); }); let i = 0;
  out.traverse(o => { if (!o.isSkinnedMesh) return; const s = orig[i++];
    o.bind(new THREE.Skeleton(s.skeleton.bones.map(b => bones[b.name]), s.skeleton.boneInverses.map(m => m.clone())), s.bindMatrix.clone()); });
  return out;}

/* toon + ink look (the game's), keeping the model's own texture and vertex colours */
function c3dMaterials(mesh, grad) {
  const src = mesh.material || {};
  /* colours as stored (the game renders without sRGB output, like Rig Forge 3D's weapons in it): the studio and the
     game then show the same colours */
  if (src.map) { src.map.encoding = THREE.LinearEncoding; src.map.needsUpdate = true; }
  const morph = !!(mesh.geometry.morphAttributes && mesh.geometry.morphAttributes.position);
  const mat = new THREE.MeshToonMaterial({map: src.map || null, color: 0xffffff, gradientMap: grad || null, skinning: true, morphTargets: morph,
    vertexColors: !!src.vertexColors, transparent: !!src.transparent, alphaTest: src.alphaTest || 0, side: src.side != null ? src.side : THREE.FrontSide});
  mat.userData.baseColor = (src.color || new THREE.Color(1, 1, 1)).clone();   // the model's own colour (tint multiplies it)
  mat.name = src.name || '';
  const ink = new THREE.MeshToonMaterial({color: 0x05070d, side: THREE.BackSide, skinning: true, morphTargets: morph});
  const iw = {value: .006}; Object.defineProperty(ink.userData, 'iw', {value: iw, enumerable: false});   // outline width (shading ink_w)
  ink.onBeforeCompile = sh => { sh.uniforms.c3dInkW = iw; sh.vertexShader = 'uniform float c3dInkW;\n' + sh.vertexShader.replace('#include <project_vertex>', 'transformed += normalize(objectNormal) * c3dInkW;\n#include <project_vertex>'); };
  return {mat, ink};}

/* a part (or the base's own mesh) = one SkinnedMesh with its untouched rest data kept for re-baking */
/* a plain (not interleaved) copy of an attribute; normalized integer data (weights) read back as 0..1 floats */
function c3dPlain(at, float) { if (!at) return at; const n = at.count, k = at.itemSize, F = ['getX', 'getY', 'getZ', 'getW'];
  const A = at.array, signed = A instanceof Int8Array || A instanceof Int16Array || A instanceof Int32Array;
  const scale = at.normalized && !(A instanceof Float32Array) ? Math.pow(2, 8 * A.BYTES_PER_ELEMENT - (signed ? 1 : 0)) - 1 : 1;
  const out = float || at.normalized ? new Float32Array(n * k) : new at.array.constructor(n * k);
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) out[i * k + j] = at[F[j]](i) / scale;
  return new THREE.BufferAttribute(out, k, false);}
function c3dWrap(mesh, bones, grad, info) {
  const g = mesh.geometry.clone();
  for (const n in g.attributes) g.setAttribute(n, c3dPlain(g.attributes[n], n === 'skinWeight'));
  for (const n in g.morphAttributes) g.morphAttributes[n] = g.morphAttributes[n].map(a => c3dPlain(a, true));
  const pa = g.attributes.position, na = g.attributes.normal;
  const src = {pos: Float32Array.from(pa.array), nor: na ? Float32Array.from(na.array) : null,
    morph: (g.morphAttributes.position || []).map(a => Float32Array.from(a.array)), morphN: (g.morphAttributes.normal || []).map(a => Float32Array.from(a.array)),
    si: Uint16Array.from(g.attributes.skinIndex.array), sw: Float32Array.from(g.attributes.skinWeight.array)};   // the mesh's own weights (swing bones mix into a copy)
  const sk = mesh.skeleton, map = sk.bones.map(b => bones[b.name] || bones[rtCanon(b.name)] || null);
  if (map.some(b => !b)) return null;   // made for another skeleton
  const inv0 = sk.boneInverses.map(m => m.clone());
  /* a part made for the base's original rest pose, on a base whose joints Rig Studio moved: its binds follow the move
     (rigfit.js rfFix), so it stays where it was modelled */
  if (info && info.kind === 'part' && info.fix) sk.bones.forEach((b, j) => { const F = info.fix[rtCanon(b.name)]; if (F) inv0[j].premultiply(F); });
  const out = new THREE.SkinnedMesh(g, null); out.name = mesh.name;
  const M = c3dMaterials(mesh, grad); out.material = M.mat; out.frustumCulled = false;
  out.bind(new THREE.Skeleton(map, inv0.map(m => m.clone())), mesh.bindMatrix.clone());
  if (mesh.morphTargetInfluences) { out.morphTargetDictionary = mesh.morphTargetDictionary; out.morphTargetInfluences = mesh.morphTargetInfluences.slice(); }
  const ink = new THREE.SkinnedMesh(g, M.ink); ink.name = mesh.name + '_ink'; ink.frustumCulled = false; ink.bind(out.skeleton, out.bindMatrix);
  if (out.morphTargetInfluences) { ink.morphTargetDictionary = out.morphTargetDictionary; ink.morphTargetInfluences = out.morphTargetInfluences; }
  out.userData.c3d = Object.assign({src, inv0, ink, n0: map.length}, info || {});
  if (mesh.userData && mesh.userData.rfBaseMesh) out.userData.rfBaseMesh = true;   // the breast base set (rigfit.js rfBaseScene)
  const U = out.userData.c3d; U.hw = c3dHeadWeights(out); if (U.hw) c3dAddExprMorphs(out, U);   // on the head: face edits + expressions
  return out;}

/* Build a character. Returns {root (Group: add to the scene), model (the base body scene: bones + meshes; give it to
   AnimationMixer / rtClips), bones (name -> bone, real + canonical names), meshes: [{mesh, kind: 'base' | 'part', slot,
   name}], design, problems: [text]}. Nothing is baked yet: call c3dApply(ch) (the studio calls it after each change). */
async function c3dBuild(design, load, grad) {
  const d = c3dMerge(design), B = c3dBase(d.base) || {id: d.base, file: d.base_file, name: d.base, skins: []}, problems = [];
  const gl = await c3dBaseGltf(load, B.file);
  const model = c3dClone(gl.scene); model.name = 'c3d_body';
  /* bones take their RIG_SPEC (Mixamo) names (upperarm_l -> LeftArm ...), so every V3 system that looks a bone up by
     name (anchors, weapons, root motion, ground check) finds it. Only the NAME changes: the bones, their rest pose and
     every skin weight stay exactly as modelled. */
  model.traverse(o => { if (!o.isBone) return; const c = rtCanon(o.name); if (c !== o.name && !model.getObjectByName(c)) { o.userData.srcName = o.name; o.name = c; } });
  const root = new THREE.Group(); root.name = 'c3d_' + d.name; root.add(model);
  const ch = {root, model, design: d, base: B, bones: {}, meshes: [], problems, grad, rest: new Map(), load, rigFix: gl.scene.userData.rfFix || null, rigBase: gl.scene.userData.rfRig ? gl.scene.userData.rfRig.template || 'pb_humanoid_2' : '', faceRig: gl.scene.userData.rfRig && gl.scene.userData.rfRig.face ? gl.scene.userData.rfRig : null, jigRig: gl.scene.userData.rfRig && (gl.scene.userData.rfRig.jiggle || gl.scene.userData.rfRig.breast_base) ? gl.scene.userData.rfRig : null, rig: gl.scene.userData.rfRig || null};
  model.updateMatrixWorld(true);
  model.traverse(o => { if (o.isBone) { ch.bones[o.name] = o; const c = rtCanon(o.name); if (!ch.bones[c]) ch.bones[c] = o;
    if (o.userData.srcName && !ch.bones[o.userData.srcName]) ch.bones[o.userData.srcName] = o;
    ch.rest.set(o, {p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone()}); } });
  // the base's own meshes (body, eyes, brows ...)
  const own = []; model.traverse(o => { if (o.isSkinnedMesh) own.push(o); });
  own.forEach(o => { const w = c3dWrap(o, ch.bones, grad, {kind: 'base', name: o.name}), par = o.parent; par.remove(o);
    if (w) { par.add(w); ch.meshes.push({mesh: w, kind: 'base', name: o.name}); } else problems.push('base mesh ' + o.name + ' has bones outside its skeleton'); });
  { const ri = model.matrixWorld.clone().invert(); ch.W0 = new Map(); ch.rest.forEach((r, b) => { ch.W0.set(b, ri.clone().multiply(b.matrixWorld)); }); }   // rest bones as modelled (refit reference)
  ch.feet0 = c3dFeetY(ch); ch.fm = c3dFaceMarks(ch); ch.bm = c3dBodyMarks(ch); ch.rb = c3dRegionBones(ch);
  c3dWeaponBones(ch);
  await c3dSetSkin(ch, d.skin);
  for (const slot in d.parts) { try { await c3dSetPart(ch, slot, d.parts[slot]); } catch (e) { problems.push(slot + ': ' + e.message); } }
  await c3dAccLoad(d);
  c3dApply(ch);
  return ch;}
/* the base's body mesh = the one skinned to the most body bones (hips, spine, arms, legs), then the most vertices.
   Not just the biggest: a VRoid / Lucia / Freya hair mesh has more vertices than the body, and taking it for the body
   left the face, bust / glutes, skin and clothes fit working on the hair (Daniel 2026-12-16 "hardly makes changes") */
const C3D_CORE = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase'];
function c3dCoreScore(o) { const g = o.geometry, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, n = g.attributes.position.count;
  const role = o.skeleton.bones.map(b => C3D_CORE.indexOf(rtCanon(rtRole(b).name).replace(/^(Left|Right)/, ''))), seen = new Set();
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (sw[i * 4 + k] > .3) { const r = role[si[i * 4 + k]]; if (r >= 0) seen.add(r); }
  return seen.size * 1e7 + n; }
function c3dSkinMesh(ch) { if (ch.skinM && ch.meshes.indexOf(ch.skinM) >= 0) return ch.skinM; let best = null, bs = -1;
  ch.meshes.forEach(m => { if (m.kind !== 'base') return; const s = m.score != null ? m.score : (m.score = c3dCoreScore(m.mesh)); if (s > bs) { bs = s; best = m; } });
  return ch.skinM = best; }
/* the mesh the face is read from: the body if its head is skinned, else the base's own face / head mesh (VRoid keeps
   the face apart from the body), never hair / brows / lashes / eyes */
/* the body's pieces: a body made of several primitives (one per material: VRoid, Lucia, the game body) is ONE skin,
   every primitive of the body's node counts (fit, skin under clothes, bust / glutes, skin tint) */
function c3dPrims(ch, m) { if (!m) return []; const par = m.mesh.parent, base = m.name.replace(/_\d+$/, '');
  return ch.meshes.filter(x => x.kind === 'base' && x.mesh.parent === par && (x === m || x.name === base || x.name.replace(/_\d+$/, '') === base)); }
function c3dSkinSet(ch) { const b = c3dSkinMesh(ch); if (ch.skinSet && ch.skinSet.m === b) return ch.skinSet.list; const list = c3dPrims(ch, b); ch.skinSet = {m: b, list}; return list; }
/* the body's skin plus a breast base set on it (rigfit.js rfBaseScene: breasts of their own, skin too): clothes fit over
   it, it hides under them and takes the skin tint. Not in c3dSkinSet: body landmarks, thickness and the region bones
   stay measured on the body as modelled */
function c3dCoverSet(ch) { const s = c3dSkinSet(ch), b = ch.meshes.filter(m => m.kind === 'base' && m.mesh.userData.rfBaseMesh && s.indexOf(m) < 0); return b.length ? s.concat(b) : s; }
const c3dIsSkin = (ch, m) => c3dCoverSet(ch).indexOf(m) >= 0;
function c3dHeadMesh(ch) { const body = c3dSkinMesh(ch); let best = null, n = 0;
  ch.meshes.forEach(m => { if (m.kind !== 'base' || !m.mesh.userData.c3d.hw || (m !== body && /hair|brow|lash|eye|tooth|teeth|tongue|mouth/i.test(m.name))) return;
    const hw = m.mesh.userData.c3d.hw; let k = 0; for (let i = 0; i < hw.length; i++) if (hw[i] > .5) k++; if (m === body) k *= 1.5; if (k > n) { n = k; best = m; } });
  return best; }
async function c3dSetSkin(ch, id) { const s = (ch.base.skins || []).find(x => x.id === id), body = c3dSkinMesh(ch); ch.design.skin = s ? s.id : ''; ch.design.skin_file = s ? s.file : '';
  if (!body) return; const mat = body.mesh.material; if (!mat.userData.map0) mat.userData.map0 = mat.map || 'none';
  let tex = mat.userData.map0 === 'none' ? null : mat.userData.map0;
  if (s) { try { tex = await c3dTexture(ch.load, s.file); } catch (e) { ch.problems.push('skin: ' + e.message); } }
  mat.map = tex; mat.needsUpdate = true;
  ch.meshes.forEach(m => { if (m && m.mesh && m.mesh.userData && m.mesh.userData.rfBaseMesh) { const bm = m.mesh.material; if (bm && bm !== mat) { bm.map = tex; bm.needsUpdate = true; } } }); }   // the breast base set (rigfit.js rfBaseScene) wears the body's skin
/* put a part on (cfg = {file, tint, fit, pos, rot, scale}) or take it off (cfg null) */
async function c3dSetPart(ch, slot, cfg) {
  const old = ch.meshes.filter(m => m.kind === 'part' && m.slot === slot);
  old.forEach(m => { const o = m.mesh; c3dSwingDrop(o); o.parent && o.parent.remove(o); const ink = o.userData.c3d.ink; ink.parent && ink.parent.remove(ink); });
  ch.meshes = ch.meshes.filter(m => old.indexOf(m) < 0);
  if (!cfg) { delete ch.design.parts[slot]; return true; }
  const gl = await c3dGltf(ch.load, cfg.file), found = [];
  gl.scene.updateMatrixWorld(true); gl.scene.traverse(o => { if (o.isSkinnedMesh) found.push(o); });
  const host = c3dSkinMesh(ch); const parent = host ? host.mesh.parent : ch.model;
  const X = c3dNeedsXfer(ch, cfg.file) ? await c3dXferSrc(ch, cfg.file) : null;
  let n = 0; found.forEach(o0 => { const xf = X && host ? c3dXferMesh(ch, X, o0, host.mesh) : null, o = xf ? xf.mesh : o0;
    const w = c3dWrap(o, ch.bones, ch.grad, {kind: 'part', slot, name: o.name, cover: xf ? null : c3dCoverOf(o0), fix: xf ? null : ch.rigFix, xfer: xf ? xf.U : null});
    if (!w) return; parent.add(w); ch.meshes.push({mesh: w, kind: 'part', slot, name: o.name}); n++; });
  if (!n) throw new Error(String(cfg.file).split('/').pop() + ' is made for another skeleton (bones do not match this base)');
  ch.design.parts[slot] = cfg; return true;}

/* ---- wardrobe on every body (Daniel 2026-12-16: "most characters don't even have assigned parts"). The wardrobe
   parts are modelled on the two UBC bodies. On any other base a part is carried over BY THE RIG: each of its bones'
   piece moves from that bone's joint on the UBC body to the same joint on this body, turned onto this body's bone
   direction and stretched to its bone length (blended by the part's own skin weights), then fitted to this body's
   surface keeping the gap it had to the UBC skin (c3dFit, xfer). Its weights stay its own (mapped by RIG_SPEC name;
   a bone this rig lacks = its nearest parent), so it moves with the clips like the body. ---- */
const C3D_XFER_SRC = ['ubc', 'outfits', 'anime', 'vroid', 'supplied', 'proxy'];
function c3dNeedsXfer(ch, file) { return !/^ubc_/.test(ch.base.id) && C3D_XFER_SRC.indexOf(c3dPartInfo(file).src) >= 0; }
/* the UBC body a part was made on */
function c3dXferBody(ch, file) { const i = c3dPartInfo(file), sex = i.sex || ch.base.sex || 'male';
  return 'bases/quaternius_ubc/Superhero_' + (sex === 'female' ? 'Female' : 'Male') + '.glb'; }
/* the source body (rest joints by RIG_SPEC name, surface grid) and the joint-to-joint moves onto this body; once per body */
async function c3dXferSrc(ch, file) { const path = c3dXferBody(ch, file); ch.xsrc = ch.xsrc || {}; if (ch.xsrc[path]) return ch.xsrc[path];
  const gl = await c3dGltf(ch.load, path), sc = gl.scene; sc.updateMatrixWorld(true);
  const J = {}; sc.traverse(o => { if (o.isBone) { const c = rtCanon(o.name); if (!J[c]) J[c] = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); } });
  let body = null; sc.traverse(o => { if (o.isSkinnedMesh && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o; });
  const n = body.geometry.attributes.position.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(body.bindMatrix);
  const pa = body.geometry.attributes.position, na = body.geometry.attributes.normal;
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(body.bindMatrix).toArray(P, i * 3); if (na) v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize().toArray(N, i * 3); }
  const cell = .04, grid = new Map(), key = (x, y, z) => x + ',' + y + ',' + z;
  for (let i = 0; i < n; i++) { const k = key(Math.floor(P[i * 3] / cell), Math.floor(P[i * 3 + 1] / cell), Math.floor(P[i * 3 + 2] / cell)); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
  // this body's joints (as modelled), model space
  const T = {}; ch.W0.forEach((m, b) => { const c = rtCanon(b.name); if (!T[c] && !b.userData.rtOwn) T[c] = new THREE.Vector3().setFromMatrixPosition(m); });
  const hs = (J.Head || v.set(0, 1.6, 0)).y - (J.LeftFoot ? J.LeftFoot.y : 0), ht = (T.Head ? T.Head.y : 1.6) - (T.LeftFoot ? T.LeftFoot.y : 0), kAll = hs > 1e-3 ? ht / hs : 1;
  /* how thick the flesh is round each bone (mean distance of the skin it moves from the bone line), on both bodies:
     a part also widens / narrows across a bone by that ratio (a broad mannequin chest vs the slim UBC one) */
  const thick = (list, J0) => { const sum = {}, cnt = {}, v2 = new THREE.Vector3(), a = new THREE.Vector3();
    list.forEach(([o, names]) => { const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pa2 = g.attributes.position, n2 = pa2.count;
      for (let i = 0; i < n2; i += 2) { let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = [sw.getX, sw.getY, sw.getZ, sw.getW][k].call(sw, i); if (w > bw) { bw = w; bi = [si.getX, si.getY, si.getZ, si.getW][k].call(si, i); } }
        const c = names[bi], pr = RT_CHAIN.find(p => p[0] === c); if (!c || !J0[c] || !pr || !J0[pr[1]]) continue;
        v2.fromBufferAttribute(pa2, i).applyMatrix4(o.bindMatrix); const d = J0[pr[1]].clone().sub(J0[c]), l2 = d.lengthSq(); if (l2 < 1e-10) continue;
        const t2 = Math.max(0, Math.min(1, v2.clone().sub(J0[c]).dot(d) / l2)); a.copy(J0[c]).addScaledVector(d, t2); sum[c] = (sum[c] || 0) + v2.distanceTo(a); cnt[c] = (cnt[c] || 0) + 1; } });
    const out = {}; for (const c in sum) if (cnt[c] > 20) out[c] = sum[c] / cnt[c]; return out; };
  const thS = thick([[body, body.skeleton.bones.map(b => rtCanon(b.name))]], J), thT = thick(c3dSkinSet(ch).map(m => [m.mesh, m.mesh.skeleton.bones.map(b => rtCanon(rtRole(b).name))]), T);
  const M = {}, rot = {};
  const chainKid = c => { const pr = RT_CHAIN.find(p => p[0] === c); return pr && J[pr[1]] && T[pr[1]] ? pr[1] : null; };
  const parentOf = {}; sc.traverse(o => { if (o.isBone && o.parent && o.parent.isBone) parentOf[rtCanon(o.name)] = rtCanon(o.parent.name); });
  const order = Object.keys(J).sort((a, b) => { let da = 0, db = 0; for (let x = a; parentOf[x]; x = parentOf[x]) da++; for (let x = b; parentOf[x]; x = parentOf[x]) db++; return da - db; });
  order.forEach(c => { if (!T[c]) return; const kid = chainKid(c); let q = new THREE.Quaternion(), k = kAll, dir = null;
    if (kid) { const ds = J[kid].clone().sub(J[c]), dt = T[kid].clone().sub(T[c]); if (ds.lengthSq() > 1e-10 && dt.lengthSq() > 1e-10) { q.setFromUnitVectors(ds.clone().normalize(), dt.clone().normalize()); k = dt.length() / ds.length(); dir = dt.normalize(); } }
    else { let p = parentOf[c]; while (p && !rot[p]) p = parentOf[p]; if (p) q.copy(rot[p]); }
    rot[c] = q;
    const tr = thS[c] && thT[c] ? Math.max(.5, Math.min(2.5, thT[c] / thS[c])) : k;   // across the bone: the flesh ratio
    const S = new THREE.Matrix4(); if (dir) S.copy(c3dScaleMat(dir, k, tr)); else S.makeScale(k, k, k);
    M[c] = new THREE.Matrix4().makeTranslation(T[c].x, T[c].y, T[c].z).multiply(S).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-J[c].x, -J[c].y, -J[c].z)); });
  return ch.xsrc[path] = {path, P, N, n, grid, cell, key, M, parentOf}; }
/* one part mesh carried onto this body: a stand-in mesh (positions in the host body's mesh space, this body's bones
   and rest binds) for c3dWrap, and U.xfer = its gap to the UBC skin per vertex */
function c3dXferMesh(ch, X, o, host) {
  const sk = o.skeleton, names = sk.bones.map(b => rtCanon(b.name)), useM = [], tb = [];
  names.forEach((c, j) => { let x = c; while (x && !(X.M[x] && ch.bones[x])) x = X.parentOf[x]; if (!x) x = 'Hips'; useM.push(X.M[x] || new THREE.Matrix4()); tb.push(ch.bones[x] || ch.bones.Hips); });
  if (tb.some(b => !b)) return null;
  const g = o.geometry.clone(), pa = g.attributes.position, na = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = pa.count;
  const HB = host.bindMatrix, HBi = HB.clone().invert(), bind = o.bindMatrix, A = new THREE.Matrix4(), v = new THREE.Vector3(), N3 = new THREE.Matrix3(), L = new Float32Array(16);
  const gap = new Float32Array(n).fill(NaN), t = {i: [], w: []}, mp = g.morphAttributes.position || [], mn = g.morphAttributes.normal || [];
  for (let i = 0; i < n; i++) { L.fill(0); let tw = 0;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent ? sw.getComponent(i, k) : [sw.getX, sw.getY, sw.getZ, sw.getW][k].call(sw, i); if (!w) continue; const j = [si.getX, si.getY, si.getZ, si.getW][k].call(si, i);
      const e = useM[j].elements; for (let q = 0; q < 16; q++) L[q] += w * e[q]; tw += w; }
    if (tw < 1e-6) A.identity(); else { for (let q = 0; q < 16; q++) L[q] /= tw; A.fromArray(L); }
    v.fromBufferAttribute(pa, i).applyMatrix4(bind);   // UBC model space
    // its gap to the UBC skin, before the move (signed, along the skin normals near it)
    { const d = c3dFitNear(X, v.x, v.y, v.z, t); if (d >= 0 && d < C3D_FIT_REACH) { let c = 0, ws = 0; for (let k = 0; k < C3D_FIT_K; k++) { const j = t.i[k], w = t.w[k]; if (!w) continue;
        c += ((v.x - X.P[j * 3]) * X.N[j * 3] + (v.y - X.P[j * 3 + 1]) * X.N[j * 3 + 1] + (v.z - X.P[j * 3 + 2]) * X.N[j * 3 + 2]) * w; ws += w; } if (ws) gap[i] = c / ws; } }
    v.applyMatrix4(A).applyMatrix4(HBi); pa.setXYZ(i, v.x, v.y, v.z);
    N3.setFromMatrix4(HBi.clone().multiply(A).multiply(bind));
    if (na) { v.fromBufferAttribute(na, i).applyMatrix3(new THREE.Matrix3().getNormalMatrix(HBi.clone().multiply(A).multiply(bind))).normalize(); na.setXYZ(i, v.x, v.y, v.z); }
    mp.forEach(at => { v.fromBufferAttribute(at, i).applyMatrix3(N3); at.setXYZ(i, v.x, v.y, v.z); });
    mn.forEach(at => { v.fromBufferAttribute(at, i).applyMatrix3(N3); at.setXYZ(i, v.x, v.y, v.z); }); }
  const inv = tb.map(b => (ch.W0.get(b) || new THREE.Matrix4()).clone().invert());
  const mesh = {name: o.name, geometry: g, material: o.material, bindMatrix: HB.clone(), skeleton: {bones: tb, boneInverses: inv},
    morphTargetInfluences: o.morphTargetInfluences, morphTargetDictionary: o.morphTargetDictionary};
  return {mesh, U: {gap, from: X.path}}; }

/* Weapon_R / Weapon_L (+ WeaponTip_*) under the hands, when the base has none: at the middle of the fist, the weapon
   line out of the thumb side (pinky knuckle -> index knuckle), so weapons3d.js holds a sword the way the game's body
   does. They are plain bones (no skin), placed again after every bake, and moved by the design's grip offsets. */
function c3dWeaponBones(ch) { ch.wb = {};
  ['R', 'L'].forEach(s => { const hand = ch.bones[(s === 'R' ? 'Right' : 'Left') + 'Hand']; if (!hand) return;
    let w = ch.bones['Weapon_' + s], own = false;
    if (!w) { w = new THREE.Bone(); w.name = 'Weapon_' + s; hand.add(w); own = true; ch.bones[w.name] = w; }
    let t = ch.bones['WeaponTip_' + s];
    if (!t) { t = new THREE.Bone(); t.name = 'WeaponTip_' + s; t.position.set(0, .1, 0); w.add(t); ch.bones[t.name] = t; }
    ch.wb[s] = {w, t, own, p0: w.position.clone(), q0: w.quaternion.clone()}; }); }
function c3dPlaceWeaponBones(ch) {
  const B = ch.bones, v = n => B[n] ? B[n].getWorldPosition(new THREE.Vector3()) : null;
  ['R', 'L'].forEach(s => { const wb = ch.wb[s]; if (!wb) return; const side = s === 'R' ? 'Right' : 'Left', hand = B[side + 'Hand'];
    const g = ch.design.grip[s] || c3dGripDef();
    if (wb.own) {
      const h = v(side + 'Hand'), mid = v(side + 'HandMiddle1'), ix = v(side + 'HandIndex1'), pk = v(side + 'HandPinky1');
      const centre = h && mid ? h.clone().lerp(mid, .75) : h, axis = ix && pk ? ix.clone().sub(pk).normalize() : new THREE.Vector3(0, 1, 0);
      hand.updateMatrixWorld(true); const inv = hand.matrixWorld.clone().invert(), hq = hand.getWorldQuaternion(new THREE.Quaternion());
      wb.w.position.copy(centre).applyMatrix4(inv);
      const local = axis.clone().applyQuaternion(hq.clone().invert()).normalize();
      wb.w.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), local); wb.t.position.set(0, .1, 0);
    } else { wb.w.position.copy(wb.p0); wb.w.quaternion.copy(wb.q0); }
    // grip offsets (m / deg) in the weapon frame: x = edge side, y = along the weapon, z = across
    wb.w.position.add(new THREE.Vector3().fromArray(g.pos).applyQuaternion(wb.w.quaternion));
    const e = new THREE.Euler(g.rot[0] * Math.PI / 180, g.rot[1] * Math.PI / 180, g.rot[2] * Math.PI / 180);
    wb.w.quaternion.multiply(new THREE.Quaternion().setFromEuler(e)); }); }

/* ---- the bake ---- */
/* Every body edit is a scale about a joint of the rig (Daniel 2026-12-16: "adjust things based around the anchors
   from the rigs instead of just warping the model"): each bone's skin is scaled in that bone's own frame, round its
   own joint (L along the bone, T across it, G all of it and everything below), weighted by the rig's own skin weights.
   An original rig's own bones (twist / bend segments, breast, glute, skirt, hair ...) follow the humanoid bone they
   hang from with the SAME scale about the same anchors (so a Rigify / DAZ arm made of twist segments thickens and
   lengthens as one), on top of their own edits. Region sliders (bust, glutes) scale the rig's breast / glute bones
   round their joints when the rig has them; a body without them gets a soft region tied to its chest / hips.
   Per-joint edits: design.bones {bone name: {L, T, G}} (Body tab, "Every joint"). Returns per bone {L, T, G, M}
   (M = the bone-frame scale matrix, null = none). */
function c3dBoneScales(ch) {
  const d = ch.design, out = new Map(), want = new Map();
  const put = (b, how, v) => { if (!b || v == null || v === 1) return; let o = want.get(b); if (!o) want.set(b, o = {L: 1, T: 1, G: 1}); o[how] *= v; };
  C3D_BODY.forEach(s => { const sides = s.side ? ['Left', 'Right'] : ['']; sides.forEach(side => {
    const v = d.body[s.side ? s.k + (side === 'Left' ? '_L' : '_R') : s.k]; if (v == null || v === 1) return;
    if (s.how === 'R') { (ch.rb && ch.rb[s.k] || []).forEach(b => put(b, 'G', v)); return; }
    s.bones.forEach(n => { if (n[0] === 'S' && /^S[A-Z]/.test(n)) { if (s.side) put(ch.bones[side + n.slice(1)], s.how, v); else { put(ch.bones['Left' + n.slice(1)], s.how, v); put(ch.bones['Right' + n.slice(1)], s.how, v); } }
      else put(ch.bones[n], s.how, v); }); }); });
  const J = d.bones || {}; for (const n in J) { const b = ch.bones[n]; if (!b) continue; put(b, 'L', J[n].L); put(b, 'T', J[n].T); put(b, 'G', J[n].G); }
  const R0 = c3dRestRot(ch), Q = new THREE.Quaternion(), Qm = new THREE.Matrix4(), Qi = new THREE.Matrix4();
  const walk = (o, gAcc, role) => { let r = role;
    if (o.isBone) { const w = want.get(o), g = gAcc * (w ? w.G : 1), own = o.userData.rtOwn && role;
      let M = null; const L = (w ? w.L : 1), T = (w ? w.T : 1);
      if (L !== 1 || T !== 1 || g !== 1) M = c3dScaleMat(c3dAxis(ch, o), L * g, T * g);
      if (own && role.S) {   // the humanoid bone it hangs from: its scale, carried into this bone's frame (same anchors in model space)
        const a = R0.get(o), b = R0.get(role.b); if (a && b) { Q.copy(a).invert().multiply(b); Qm.makeRotationFromQuaternion(Q); Qi.copy(Qm).invert();
          const C = Qm.clone().multiply(role.S).multiply(Qi); M = M ? C.multiply(M) : C; } }
      out.set(o, {L: L * g, T: T * g, G: g, M});
      if (!o.userData.rtOwn) r = {b: o, S: (L !== 1 || T !== 1) ? c3dScaleMat(c3dAxis(ch, o), L, T) : null};   // what own bones below carry (G already rides gAcc)
      gAcc = g; }
    o.children.forEach(c => walk(c, gAcc, r)); };
  walk(ch.model, 1, null); return out;}
/* Every joint of the rig that moves skin, found from the character's own skeleton (Daniel 2026-12-16: every character
   must have parts to amend): [{name (key in design.bones), label, group, own, n (skinned vertices)}], grouped by the
   body part it hangs from. Swing / weapon bones and bones that move no skin are left out. */
const C3D_JOINT_GROUPS = [['Head', 'Head & face'], ['Neck', 'Neck'], ['Torso', 'Torso & hips'], ['Left arm', 'Left arm'], ['Left hand', 'Left hand'], ['Right arm', 'Right arm'], ['Right hand', 'Right hand'],
  ['Left leg', 'Left leg'], ['Right leg', 'Right leg'], ['Other', 'Other']];
function c3dJointGroup(b) { const c = rtCanon(rtRole(b).name), side = /^Left/.test(c) ? 'Left ' : /^Right/.test(c) ? 'Right ' : '', r = c.replace(/^(Left|Right)/, '');
  if (/^Head/.test(r)) return 'Head'; if (r === 'Neck') return 'Neck'; if (/^(Hips|Spine)/.test(r)) return 'Torso';
  if (/^Hand/.test(r)) return side + 'hand'; if (/^(Shoulder|Arm|ForeArm)$/.test(r)) return side + 'arm'; if (/^(UpLeg|Leg|Foot|ToeBase|Toe_End)$/.test(r)) return side + 'leg';
  return 'Other'; }
function c3dJoints(ch) { if (ch.joints) return ch.joints; const cnt = new Map();
  ch.meshes.forEach(m => { if (m.kind !== 'base') return; const o = m.mesh, U = o.userData.c3d, si = U.src.si, sw = U.src.sw;
    for (let i = 0; i < si.length; i++) if (sw[i] > .2 && si[i] < U.n0) { const b = o.skeleton.bones[si[i]]; cnt.set(b, (cnt.get(b) || 0) + 1); } });
  const out = []; ch.rest.forEach((r, b) => { const n = cnt.get(b) || 0; if (n < 8 || /^(Weapon|Swing_)/.test(b.name)) return;
    const src = (b.userData.srcName || b.name).replace(/^mixamorig\d*[:_]?/i, ''), nice = b.userData.rtOwn ? '' : c3dJointName(b.name);
    out.push({name: b.name, label: nice ? nice + (src !== b.name ? ' · ' + src : '') : src, group: c3dJointGroup(b), own: !!b.userData.rtOwn, n, bone: b}); });
  const order = C3D_JOINT_GROUPS.map(g => g[0]); out.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  return ch.joints = out; }
/* a RIG_SPEC bone in words (LeftForeArm -> Left forearm) */
const C3D_JOINT_WORDS = {Hips: 'Hips', Spine: 'Lower spine', Spine1: 'Middle spine', Spine2: 'Chest', Neck: 'Neck', Head: 'Head', Shoulder: 'shoulder', Arm: 'upper arm', ForeArm: 'forearm',
  Hand: 'hand', UpLeg: 'thigh', Leg: 'shin', Foot: 'foot', ToeBase: 'toes', Jaw: 'Jaw', HeadTop_End: 'Head top'};
function c3dJointName(n) { const m = String(n).match(/^(Left|Right)?(.*)$/), side = m[1] || '', r = m[2], w = C3D_JOINT_WORDS[r];
  if (w) return side ? side + ' ' + w : w.charAt(0).toUpperCase() + w.slice(1);
  const f = r.match(/^Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/); if (f) return (side ? side + ' ' : '') + f[1].toLowerCase() + ' ' + f[2];
  return ''; }
/* the joint (bone) that moves the vertex i of a mesh most */
function c3dVertexJoint(o, i) { const U = o.userData.c3d; if (!U) return null; let b = -1, w = -1;
  for (let k = 0; k < 4; k++) { const j = U.src.si[i * 4 + k]; if (j < U.n0 && U.src.sw[i * 4 + k] > w) { w = U.src.sw[i * 4 + k]; b = j; } } return b >= 0 ? o.skeleton.bones[b] : null; }
/* rest rotation (model space) of every bone, as modelled */
function c3dRestRot(ch) { if (ch.R0) return ch.R0; const R = new Map(), p = new THREE.Vector3(), s = new THREE.Vector3();
  ch.W0.forEach((m, b) => { const q = new THREE.Quaternion(); m.decompose(p, q, s); R.set(b, q); }); return ch.R0 = R; }
/* the rig's own bones that ARE a body region (breast / bust / pectoral, glute / buttock), roots only (a chain's
   lower bones are scaled with it), when they carry real skin on the body: region -> [bones] */
const C3D_REGION_BONES = {bust: /breast|bust|pector|boob/i, glutes: /glute|butt|buttock/i};
function c3dRegionBones(ch) { const out = {}, cnt = new Map();
  c3dSkinSet(ch).forEach(m => { const o = m.mesh, g = o.geometry, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array;
    for (let i = 0; i < si.length; i++) if (sw[i] > .2) { const b = o.skeleton.bones[si[i]]; cnt.set(b, (cnt.get(b) || 0) + 1); } });
  const name = b => (b.userData.srcName || '') + ' ' + b.name;
  for (const k in C3D_REGION_BONES) { const re = C3D_REGION_BONES[k], L = [];
    ch.rest.forEach((r, b) => { if (!re.test(name(b)) || (b.parent && re.test(name(b.parent)))) return;
      let n = 0; b.traverse(x => { n += cnt.get(x) || 0; }); if (n >= 20) L.push(b); });
    if (L.length) out[k] = L; }
  return out; }
/* the bone's length axis in its own frame (towards its main child, RIG_SPEC chain), null = leaf */
function c3dAxis(ch, bone) { if (bone.userData.c3dAx !== undefined) return bone.userData.c3dAx;
  const c = rtCanon(bone.name), pair = RT_CHAIN.find(p => p[0] === c); let child = pair && ch.bones[pair[1]], ax = null;
  // the next joint of the chain, also when the rig has its own bones in between (a Rigify arm: upper_arm -> upper_arm.001 -> forearm)
  if (child && child.parent !== bone) { let x = child.parent; while (x && x !== bone && x.userData.rtOwn) x = x.parent; if (x !== bone) child = null; }
  if (child && child.parent !== bone && ch.W0 && ch.W0.get(bone) && ch.W0.get(child)) {
    const p = new THREE.Vector3().setFromMatrixPosition(ch.W0.get(child)).applyMatrix4(ch.W0.get(bone).clone().invert()); if (p.lengthSq() > 1e-12) ax = p.normalize(); }
  else { if (!child || child.parent !== bone) { const kids = bone.children.filter(x => x.isBone && !/^(Weapon|Swing_)/.test(x.name)), hum = kids.filter(x => !x.userData.rtOwn);
      child = (hum.length ? hum : kids).sort((a, b) => b.position.length() - a.position.length())[0]; }
    const r = child && ch.rest.get(child); ax = r && r.p.lengthSq() > 1e-12 ? r.p.clone().normalize() : null; }
  bone.userData.c3dAx = ax; return ax;}
/* 3x3 scale in a bone's frame: L along its axis, T across it */
function c3dScaleMat(ax, L, T) { const m = new THREE.Matrix4();
  if (!ax) return m.makeScale(T, T, T);
  const x = ax.x, y = ax.y, z = ax.z, k = L - T;
  m.set(T + k * x * x, k * x * y, k * x * z, 0, k * y * x, T + k * y * y, k * y * z, 0, k * z * x, k * z * y, T + k * z * z, 0, 0, 0, 0, 1); return m;}
/* apply the design: rest skeleton (bone lengths, feet kept on the ground), every mesh reshaped + re-bound, part
   colours / fit, weapons. Bones are left in their NEW rest pose; a playing clip poses them again next frame. */
function c3dApply(ch) {
  if (typeof rfJigSurfUndo === 'function') ch.meshes.forEach(m => rfJigSurfUndo(m.mesh.geometry));   // rigfit's smooth surface + hang shapes off first (made again by the jiggle setup): every step here reads the body's own points and morphs
  if (typeof rfHangUndo === 'function') rfHangUndo(ch.model);
  const d = ch.design, model = ch.model, sc = c3dBoneScales(ch);
  // 1. rest pose with the new lengths (child offset = parent's scale applied to its rest offset)
  ch.rest.forEach((r, b) => { b.quaternion.copy(r.q); b.scale.copy(r.s);
    const ps = b.parent && b.parent.isBone ? sc.get(b.parent) : null;
    b.position.copy(r.p); if (ps && ps.M) b.position.applyMatrix4(ps.M); });
  const rootInv = () => { model.updateMatrixWorld(true); return model.matrixWorld.clone().invert(); };
  // 2. feet back on the ground: the hips move up / down by what the legs gained / lost
  const hips = ch.bones.Hips;
  if (hips && isFinite(ch.feet0)) { const dy = ch.feet0 - c3dFeetY(ch);
    if (Math.abs(dy) > 1e-6) { const par = hips.parent; model.updateMatrixWorld(true);
      const m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(par.matrixWorld).invert().multiply(model.matrixWorld));
      hips.position.add(new THREE.Vector3(0, dy, 0).applyMatrix3(m)); } }
  if (hips) ch.hipRest = hips.position.clone();
  c3dPlaceWeaponBones(ch); const ri = rootInv();
  c3dAccs(ch, sc);   // accessories ride their bones (placed from the rest pose)
  // new rest world (model space) per bone
  const W = new Map(); ch.rest.forEach((r, b) => { W.set(b, ri.clone().multiply(b.matrixWorld)); });
  // 3. reshape + re-bind every mesh
  ch.meshes.forEach(m => c3dBakeMesh(ch, m, W, sc));
  // 3a. clothes / hair / gear refit to the new body surface (rest shape only: weights and bones untouched)
  c3dFit(ch);
  // 3b. swing bones (hair / cloth), added on top of the skeleton
  c3dSwingCols(ch, W); ch.meshes.forEach(m => c3dSwingBake(ch, m, W));
  try { c3dJiggleBake(ch); } catch (e) { ch.jig = []; ch.problems.push('jiggle: ' + e.message); }   // 3c. flesh jiggle on the joints the rig asks for (Rig Studio 3D, rigfit.js); a fault there never stops the body showing
  ch.swKey = ++c3dSwingSetup.n;   // runtime swing state (c3dSwingSetup) is made again after each bake
  // 4. looks
  c3dLooks(ch);
  if (typeof pbwAttach === 'function') c3dWeapons(ch);
  ch.root.scale.setScalar(1); ch.root.updateMatrixWorld(true);
  ch.restH = c3dRestHeight(ch); ch.root.scale.setScalar(ch.restH > 0 ? d.height / ch.restH : 1);
}
/* lowest foot / toe bone, model space (y up) */
function c3dFeetY(ch) { const model = ch.model; model.updateMatrixWorld(true); const ri = model.matrixWorld.clone().invert(); let y = Infinity;
  ['LeftToe_End', 'RightToe_End', 'LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot'].forEach(n => {
    const b = ch.bones[n]; if (b) y = Math.min(y, b.getWorldPosition(new THREE.Vector3()).applyMatrix4(ri).y); });
  return y;}
/* a mesh's own offset: a part's, or the base piece's (base_meshes[name].pos / rot / scale; a piece made of several
   primitives turns round their shared middle) */
function c3dOffsetCfg(ch, m) { if (m.kind === 'part') return ch.design.parts[m.slot] || null; const c = ch.design.base_meshes[m.name];
  if (!c || !c.pos) return null; const U = m.mesh.userData.c3d;
  if (!U.mid) { const b = new THREE.Box3(), v = new THREE.Vector3(); c3dPrims(ch, m).forEach(x => { const s = x.mesh.userData.c3d.src.pos; for (let i = 0; i < s.length; i += 3) b.expandByPoint(v.set(s[i], s[i + 1], s[i + 2]).applyMatrix4(x.mesh.bindMatrix)); });
    U.mid = b.getCenter(new THREE.Vector3()); }
  return c; }
function c3dBakeMesh(ch, m, W, sc) {
  const o = m.mesh, U = o.userData.c3d, g = o.geometry, sk = o.skeleton, n = U.n0;   // the mesh's own bones (swing bones are placed by c3dSwingBake)
  const cfg = c3dOffsetCfg(ch, m);
  // part offsets (model space, about the part's own middle): pos (m), rot (deg), scale
  let P = null;
  if (cfg && (cfg.scale !== 1 || cfg.pos.some(v => v) || cfg.rot.some(v => v))) P = c3dPartMatrix(o, cfg);
  // per joint: mesh-local -> mesh-local  =  bind^-1 * W'_j * S_j * W_j^-1 * P * bind
  const bind = o.bindMatrix, bindI = bind.clone().invert(), J = new Float32Array(n * 16);
  for (let j = 0; j < n; j++) { const b = sk.bones[j], s = sc.get(b), Wn = W.get(b) || new THREE.Matrix4();
    const M = bindI.clone().multiply(Wn); if (s && s.M) M.multiply(s.M); M.multiply(U.inv0[j]);
    if (P) M.multiply(P); M.multiply(bind); M.toArray(J, j * 16);
    sk.boneInverses[j].copy(Wn).invert(); }
  const si = {array: U.src.si}, sw = {array: U.src.sw}, pa = g.attributes.position, na = g.attributes.normal;   // baked by the mesh's own weights
  const src = U.src, A = new Float32Array(16), mp = (g.morphAttributes.position || []).slice(0, src.morph.length), mn = (g.morphAttributes.normal || []).slice(0, src.morphN.length);   // the mesh's own shape keys (+ expressions); live ones the jiggle adds after them (Physical flesh, hang shapes) are not baked: the swing setup after each bake makes them again
  const pos = pa.array, nor = na ? na.array : null, fp = c3dFaceBake(ch, o);   // fp = rest positions with the face edit
  for (let i = 0, cnt = pa.count; i < cnt; i++) {
    A.fill(0);
    for (let k = 0; k < 4; k++) { const w = sw.array[i * 4 + k]; if (!w) continue;
      const j = si.array[i * 4 + k], o16 = j * 16; for (let q = 0; q < 16; q++) A[q] += w * J[o16 + q]; }
    const x = fp[i * 3], y = fp[i * 3 + 1], z = fp[i * 3 + 2];
    pos[i * 3] = A[0] * x + A[4] * y + A[8] * z + A[12]; pos[i * 3 + 1] = A[1] * x + A[5] * y + A[9] * z + A[13]; pos[i * 3 + 2] = A[2] * x + A[6] * y + A[10] * z + A[14];
    if (nor || mp.length) {
      // inverse-transpose of the 3x3 part for normals; the 3x3 itself for morph deltas
      const a = A[0], b = A[4], c = A[8], dd = A[1], e = A[5], f = A[9], gg = A[2], h = A[6], k2 = A[10];
      mp.forEach((at, t) => { const s = src.morph[t], X = s[i * 3], Y = s[i * 3 + 1], Z = s[i * 3 + 2], r = at.array;
        r[i * 3] = a * X + b * Y + c * Z; r[i * 3 + 1] = dd * X + e * Y + f * Z; r[i * 3 + 2] = gg * X + h * Y + k2 * Z; });
      const co = [e * k2 - f * h, f * gg - dd * k2, dd * h - e * gg, c * h - b * k2, a * k2 - c * gg, b * gg - a * h, b * f - c * e, c * dd - a * f, a * e - b * dd];
      const nt = (s, r) => { const X = s[i * 3], Y = s[i * 3 + 1], Z = s[i * 3 + 2];
        let u = co[0] * X + co[1] * Y + co[2] * Z, v = co[3] * X + co[4] * Y + co[5] * Z, w = co[6] * X + co[7] * Y + co[8] * Z; const l = Math.hypot(u, v, w) || 1;
        r[i * 3] = u / l; r[i * 3 + 1] = v / l; r[i * 3 + 2] = w / l; };
      if (nor) nt(src.nor, nor);
      mn.forEach((at, t) => { const s = src.morphN[t], X = s[i * 3], Y = s[i * 3 + 1], Z = s[i * 3 + 2], r = at.array;   // normal deltas: rotate only
        let u = co[0] * X + co[1] * Y + co[2] * Z, v = co[3] * X + co[4] * Y + co[5] * Z, w = co[6] * X + co[7] * Y + co[8] * Z;
        const l0 = Math.hypot(X, Y, Z), l = Math.hypot(u, v, w) || 1; r[i * 3] = u / l * l0; r[i * 3 + 1] = v / l * l0; r[i * 3 + 2] = w / l * l0; }); } }
  pa.needsUpdate = true; if (na) na.needsUpdate = true; mp.forEach(a => { a.needsUpdate = true; }); mn.forEach(a => { a.needsUpdate = true; });
  g.computeBoundingBox(); g.computeBoundingSphere();
  const ink = U.ink; if (!ink.parent && o.parent) o.parent.add(ink);}
/* ---- refit (Daniel 2026-12-14, #9): when the body sliders change the body, every part (clothes, hair, headwear,
   gear) keeps the gap it had to the skin as modelled. Each part vertex near the skin is tied to its 4 nearest body
   8 nearest vertices of the UNEDITED base (its gap to each, along their normals). After each bake (which already
   grows / shrinks every part with its bones, like the body) it is pushed out by as much as the neighbour that came
   closest needs to get its gap back, fading out with distance (C3D_FIT_REACH). Never pulled in. Only the rest shape moves: skin weights and bones are untouched,
   so the part still moves with the rig as before. Design fit_on (Parts tab, default on). ---- */
const C3D_FIT_REACH = .08;
/* a mesh as the UNEDITED skeleton wears it (model space): what the bake gives with every slider at 1 (a part made in
   another bind pose lands where it is really worn), with the part's own offset P (model space, before the bones) */
function c3dNeutral(ch, o, P, nor) { const U = o.userData.c3d, sk = o.skeleton, n = U.src.pos.length / 3, out = new Float32Array(n * 3), bind = o.bindMatrix;
  const J = []; for (let j = 0; j < U.n0; j++) { const M = (ch.W0.get(sk.bones[j]) || new THREE.Matrix4()).clone().multiply(U.inv0[j]); if (P) M.multiply(P); J.push(M.multiply(bind)); }
  const v = new THREE.Vector3(), a = new THREE.Vector3(), N3 = new THREE.Matrix3();
  for (let i = 0; i < n; i++) { a.set(0, 0, 0); let t = 0;
    for (let k = 0; k < 4; k++) { const w = U.src.sw[i * 4 + k]; if (!w) continue; const j = U.src.si[i * 4 + k]; if (j >= U.n0) continue;
      if (nor) v.fromArray(U.src.nor, i * 3).applyMatrix3(N3.getNormalMatrix(J[j])); else v.fromArray(U.src.pos, i * 3).applyMatrix4(J[j]);
      a.addScaledVector(v, w); t += w; }
    if (t) a.divideScalar(t); if (nor) a.normalize(); a.toArray(out, i * 3); }
  return out; }
function c3dFitRef(ch) { const body = c3dSkinMesh(ch); if (!body || !ch.W0) return null; const o = body.mesh;
  if (ch.fitRef && ch.fitRef.o === o) return ch.fitRef;
  const skin = c3dCoverSet(ch).map(m => m.mesh), PL = [], NL = []; let n = 0;
  skin.forEach(x => { const U = x.userData.c3d, k = U.src.pos.length / 3; PL.push(c3dNeutral(ch, x, null)); NL.push(U.src.nor ? c3dNeutral(ch, x, null, true) : new Float32Array(k * 3)); n += k; });
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3); { let at = 0; PL.forEach((a, i) => { P.set(a, at); N.set(NL[i], at); at += a.length; }); }
  /* a breast base set lies over the body's own chest skin: that skin is not what clothes sit on there (it is under the
     breast), so a top's points take the breast as their skin and are pushed out over it, not held at the chest under it */
  /* the breast itself is not in the fit's skin either (c3dOverBase lays clothes over it); it stays in the list for the
     cover (its points under a top are hidden like the body's) */
  const far = new Uint8Array(n); { let nb = 0; skin.forEach((x, k) => { if (!x.userData.rfBaseMesh) nb += PL[k].length / 3; });
    if (nb < n) { const hit = new Uint8Array(nb); let at = 0; skin.forEach((x, k) => { const c = PL[k].length / 3; if (x.userData.rfBaseMesh) { const g = x.geometry; c3dXferCoverRay(P, N, nb, PL[k], g.userData.rfAllIndex || g.index, hit, C3D_BASE_UNDER); far.fill(1, at, at + c); } at += c; });
      for (let j = 0; j < nb; j++) if (hit[j]) far[j] = 1; } }
  const cell = .04, grid = new Map(), key = (x, y, z) => x + ',' + y + ',' + z;
  for (let i = 0; i < n; i++) { if (far[i]) continue; const k = key(Math.floor(P[i * 3] / cell), Math.floor(P[i * 3 + 1] / cell), Math.floor(P[i * 3 + 2] / cell)); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
  return ch.fitRef = {o, skin, n, P, N, grid, cell, key}; }
/* up to C3D_FIT_K nearest unedited body vertices within C3D_FIT_R (at least the 4 nearest): [indices], [weights =
   how much each counts, 1 near .. 0 at the radius], distance to the nearest */
const C3D_FIT_K = 32, C3D_FIT_R = .035;
function c3dFitNear(R, x, y, z, out) { const c = R.cell, cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c), best = [];
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let e = -2; e <= 2; e++) { const l = R.grid.get(R.key(cx + a, cy + b, cz + e)); if (!l) continue;
    for (const i of l) { const dx = R.P[i * 3] - x, dy = R.P[i * 3 + 1] - y, dz = R.P[i * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz;
      if (best.length < C3D_FIT_K || d < best[best.length - 1][0]) { best.push([d, i]); best.sort((p, q) => p[0] - q[0]); if (best.length > C3D_FIT_K) best.pop(); } } }
  if (!best.length) return -1; const r = Math.max(C3D_FIT_R, Math.sqrt(best[Math.min(3, best.length - 1)][0]) * 1.2);
  best.forEach((p, k) => { const d = Math.sqrt(p[0]) / r; out.i[k] = p[1]; out.w[k] = d < 1 ? 1 - d * d : 0; });
  for (let k = best.length; k < C3D_FIT_K; k++) { out.i[k] = best[0][1]; out.w[k] = 0; } return Math.sqrt(best[0][0]); }
function c3dFit(ch) { const R = c3dFitRef(ch); if (!R) return; const on = ch.design.fit_on !== false;
  const v = new THREE.Vector3(), q = new THREE.Vector3(), nn = new THREE.Vector3();
  const BP = new Float32Array(R.n * 3), BN = new Float32Array(R.n * 3);   // the baked body (every primitive of it), model space
  { let at = 0; R.skin.forEach(body => { const bg = body.geometry.attributes.position.array, bn = body.geometry.attributes.normal ? body.geometry.attributes.normal.array : null;
    const bm = body.bindMatrix, b3 = new THREE.Matrix3().getNormalMatrix(bm), k = bg.length / 3;
    for (let i = 0; i < k; i++) { v.fromArray(bg, i * 3).applyMatrix4(bm).toArray(BP, (at + i) * 3); if (bn) v.fromArray(bn, i * 3).applyMatrix3(b3).normalize().toArray(BN, (at + i) * 3); } at += k; }); }
  const SK = c3dBaseFront(ch, R, BP);
  ch.meshes.forEach(m => { if (R.skin.indexOf(m.mesh) >= 0 || m.kind === 'base' && !/hair|beard|brow/i.test(m.name)) return;   // the base's own eyes etc. ride the face field
    const o = m.mesh, U = o.userData.c3d, g = o.geometry, pa = g.attributes.position, n = pa.count, bind = o.bindMatrix, bindI = bind.clone().invert(), X = U.xfer;
    if (!on && !X) return;   // a part carried from the UBC body is always fitted (that is how it sits on this body)
    // binding: the part as it is NOW worn (its own offsets included) against the unedited body; redone when the offsets change
    const cfg = c3dOffsetCfg(ch, m), okey = cfg ? JSON.stringify([cfg.pos, cfg.rot, cfg.scale]) : '';
    const K = C3D_FIT_K;
    if (!U.fit || U.fit.key !== okey || U.fit.R !== R) { const F = {key: okey, R, i: new Int32Array(n * K), w: new Float32Array(n * K), c0: new Float32Array(n * K), k: new Float32Array(n)}, t = {i: [], w: []};
      const P = cfg && (cfg.scale !== 1 || cfg.pos.some(x => x) || cfg.rot.some(x => x)) ? c3dPartMatrix(o, cfg) : null, src = c3dNeutral(ch, o, P);
      for (let i = 0; i < n; i++) { v.fromArray(src, i * 3);
        const d = c3dFitNear(R, v.x, v.y, v.z, t); if (d < 0 || d > C3D_FIT_REACH) continue;
        let c = 0; q.set(0, 0, 0); nn.set(0, 0, 0);
        for (let k = 0; k < K; k++) { const j = t.i[k], w = t.w[k]; F.i[i * K + k] = j; F.w[i * K + k] = w; q.x += R.P[j * 3] * w; q.y += R.P[j * 3 + 1] * w; q.z += R.P[j * 3 + 2] * w; nn.x += R.N[j * 3] * w; nn.y += R.N[j * 3 + 1] * w; nn.z += R.N[j * 3 + 2] * w;
          F.c0[i * K + k] = (v.x - R.P[j * 3]) * R.N[j * 3] + (v.y - R.P[j * 3 + 1]) * R.N[j * 3 + 1] + (v.z - R.P[j * 3 + 2]) * R.N[j * 3 + 2]; }   // its gap to each neighbour
        nn.normalize(); c = v.clone().sub(q).dot(nn); if (c < -.002 && !(X && isFinite(X.gap[i]))) continue;   // modelled inside the skin on purpose: left alone
        if (X && isFinite(X.gap[i])) for (let k = 0; k < K; k++) F.c0[i * K + k] = Math.max(.002, X.gap[i]);   // carried: the gap it had to the UBC skin (never inside)
        F.k[i] = 1 - Math.max(0, Math.min(1, (d - C3D_FIT_REACH * .6) / (C3D_FIT_REACH * .4))); }
      U.fit = F; F.src = X ? src : null; }
    const F = U.fit, A = pa.array; let moved = 0; U.fitBad = 0;
    for (let i = 0; i < n; i++) { const k = F.k[i]; if (!k) continue; nn.set(0, 0, 0); v.fromArray(A, i * 3).applyMatrix4(bind); let need = 0, ws = 0, avg = 0;
      for (let e = 0; e < K; e++) { const j = F.i[i * K + e], w = F.w[i * K + e]; nn.x += BN[j * 3] * w; nn.y += BN[j * 3 + 1] * w; nn.z += BN[j * 3 + 2] * w;
        if (!w) continue; const c = (v.x - BP[j * 3]) * BN[j * 3] + (v.y - BP[j * 3 + 1]) * BN[j * 3 + 1] + (v.z - BP[j * 3 + 2]) * BN[j * 3 + 2];
        if (X) { avg += (F.c0[i * K + e] - c) * w; ws += w; } need = Math.max(need, (F.c0[i * K + e] - c) * w); }   // the skin that grew most toward it decides (a bulge between cloth vertices too)
      if (X) { const dc = (need > 1e-4 ? need : ws ? avg / ws : 0) * k; nn.normalize();   // carried: out where any skin comes through, else in to its own gap
        if (Math.abs(dc) < 1e-5) continue; v.addScaledVector(nn, dc).applyMatrix4(bindI).toArray(A, i * 3); moved++; continue; }
      nn.normalize(); const dc = need * k; if (dc < 1e-5) continue;   // only ever pushed out
      if (dc > .003) U.fitBad = (U.fitBad || 0) + 1;
      v.addScaledVector(nn, dc).applyMatrix4(bindI).toArray(A, i * 3); moved++; }
    if (SK) moved += c3dOverBase(SK, A, bind, bindI, g.index);
    if (moved) { pa.needsUpdate = true; g.computeBoundingSphere(); } U.fitMoved = moved;
    if (F.src) { const fp = new Float32Array(n * 3); for (let i = 0; i < n; i++) v.fromArray(A, i * 3).applyMatrix4(bind).toArray(fp, i * 3);   // once per binding: after the push, on the cloth as it now sits
      c3dXferCover(ch, R, U, F.src, o, {P: fp, BP, BN}); F.src = null; } }); }
/* clothes over a breast base set (rigfit.js rfBaseScene): a top made for a smaller chest lay inside the breast, and the
   nearest-skin fit above can't lift it out (inside a 10 cm breast the nearest skin is its own rim). So the front of
   every part is laid over the breast's front as it is laid on the chest (model space, along z as the base set's own
   depth map), C3D_OVER_GAP off it, eased in over the first 2 cm of the breast off the chest. The flesh then carries those
   points with the breast as it settles into its standing shape and as it moves (rigfit.js rfMemCloth). Null = no base set */
const C3D_OVER_GAP = .004, C3D_OVER_CELL = .006;
function c3dBaseFront(ch, R, BP) { let at = 0, G = null, Bd = null; const c = C3D_OVER_CELL, key = (x, y) => x + ',' + y, pts = [];
  R.skin.forEach(o => { const k = o.geometry.attributes.position.count; if (o.userData.rfBaseMesh && typeof rfBaseData === 'function') { const b = rfBaseData(o).body; if (b) { Bd = Bd || b; G = G || new Map();
      for (let i = at; i < at + k; i++) { const x = BP[i * 3], y = BP[i * 3 + 1], z = BP[i * 3 + 2], q = key(Math.floor(x / c), Math.floor(y / c)); if (z - rfBaseBodyZ(b, x, y) > .005) pts.push(x, y, z); if (!(z > (G.get(q) ?? -1e9))) continue; G.set(q, z); } } } at += k; });
  return G && Bd ? {G, Bd, c, key, pts: Float32Array.from(pts)} : null; }
function c3dOverBase(SK, A, bind, bindI, index) { const v = new THREE.Vector3(), {G, Bd, c, key} = SK; let n = 0;
  for (let i = 0; i < A.length / 3; i++) { v.fromArray(A, i * 3).applyMatrix4(bind); const zb = rfBaseBodyZ(Bd, v.x, v.y); if (v.z < zb - .02) continue;   // the back of the top: not over the breast
    const cx = Math.floor(v.x / c), cy = Math.floor(v.y / c); let zf = -1e9; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const z = G.get(key(cx + a, cy + b)); if (z != null && z > zf) zf = z; }
    if (zf < -1e8) continue; const k = rfFleshSm(.005, .02, zf - zb), want = zf + C3D_OVER_GAP; if (k <= 0 || v.z >= want) continue;
    v.z += (want - v.z) * k; v.applyMatrix4(bindI).toArray(A, i * 3); n++; }
  return n + c3dOverTris(SK, A, bind, bindI, index); }
/* a low-poly top has only a few points over each breast: its triangles span the breast and the breast came through
   between them. Each front triangle is lifted (its three points together) as far as the breast reaches through it
   (+ C3D_OVER_GAP), a few rounds: the top stands over the breast like real cloth does over a full bust */
function c3dOverTris(SK, A, bind, bindI, index) { if (!index) return 0; const I = index.array, nv = A.length / 3, M = new Float32Array(nv * 3), P = SK.pts, Bd = SK.Bd, c = .02, G = new Map(), key = (x, y) => x + ',' + y, v = new THREE.Vector3();
  for (let i = 0; i < nv; i++) v.fromArray(A, i * 3).applyMatrix4(bind).toArray(M, i * 3);
  for (let p = 0; p < P.length / 3; p++) { const k = key(Math.floor(P[p * 3] / c), Math.floor(P[p * 3 + 1] / c)); let l = G.get(k); if (!l) G.set(k, l = []); l.push(p); }
  const front = new Uint8Array(nv); for (let i = 0; i < nv; i++) front[i] = M[i * 3 + 2] >= rfBaseBodyZ(Bd, M[i * 3], M[i * 3 + 1]) - .02 ? 1 : 0;
  const lift = new Float32Array(nv), moved = new Uint8Array(nv);
  for (let round = 0; round < C3D_OVER_ROUNDS; round++) { lift.fill(0); let any = 0;
    for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], d = I[t + 2]; if (!front[a] || !front[b] || !front[d]) continue;
      const ax = M[a * 3], ay = M[a * 3 + 1], bx = M[b * 3], by = M[b * 3 + 1], dx = M[d * 3], dy = M[d * 3 + 1], det = (by - dy) * (ax - dx) + (dx - bx) * (ay - dy); if (Math.abs(det) < 1e-9) continue;
      let pen = 0; for (let X = Math.floor(Math.min(ax, bx, dx) / c); X <= Math.floor(Math.max(ax, bx, dx) / c); X++) for (let Y = Math.floor(Math.min(ay, by, dy) / c); Y <= Math.floor(Math.max(ay, by, dy) / c); Y++) { const l = G.get(key(X, Y)); if (!l) continue;
        for (const p of l) { const px = P[p * 3], py = P[p * 3 + 1], u = ((by - dy) * (px - dx) + (dx - bx) * (py - dy)) / det, w = ((dy - ay) * (px - dx) + (ax - dx) * (py - dy)) / det, z = 1 - u - w; if (u < 0 || w < 0 || z < 0) continue;
          const cz = u * M[a * 3 + 2] + w * M[b * 3 + 2] + z * M[d * 3 + 2], need = P[p * 3 + 2] + C3D_OVER_GAP - cz; if (need > pen) pen = need; } }
      if (pen > 1e-4) { any = 1; lift[a] = Math.max(lift[a], pen); lift[b] = Math.max(lift[b], pen); lift[d] = Math.max(lift[d], pen); } }
    if (!any) break; for (let i = 0; i < nv; i++) if (lift[i] > 0) { M[i * 3 + 2] += lift[i]; moved[i] = 1; } }
  let n = 0; for (let i = 0; i < nv; i++) if (moved[i]) { v.fromArray(M, i * 3).applyMatrix4(bindI).toArray(A, i * 3); n++; } return n; }
const C3D_OVER_ROUNDS = 6;
/* skin under a carried part (it has no mask made for this body): each body vertex a part vertex lies within 3.5 cm
   of (outside the skin) is under it; a body triangle with all three under it is hidden (c3dMaskOne), per primitive */
function c3dXferCover(ch, R, U, src, o, fit) { const hit = new Uint8Array(R.n), t = {i: [], w: []}, n = src.length / 3;
  for (let i = 0; i < n; i++) { const x = src[i * 3], y = src[i * 3 + 1], z = src[i * 3 + 2], d = c3dFitNear(R, x, y, z, t); if (d < 0 || d > .035) continue;
    for (let k = 0; k < C3D_FIT_K; k++) { const j = t.i[k]; const dx = R.P[j * 3] - x, dy = R.P[j * 3 + 1] - y, dz = R.P[j * 3 + 2] - z; if (dx * dx + dy * dy + dz * dz < .035 * .035) hit[j] = 1; } }
  if (o && fit) { c3dXferCoverRay(fit.BP, fit.BN, R.n, fit.P, o.geometry.index, hit);
    // a breast base set (last in R.skin): a top stands off a full breast like a tent (below and between them), so its skin is looked for further out
    let nb = 0; R.skin.forEach(x => { if (!x.userData.rfBaseMesh) nb += x.geometry.attributes.position.count; }); if (nb < R.n) c3dXferCoverRay(fit.BP, fit.BN, R.n, fit.P, o.geometry.index, hit, C3D_BASE_COVER, nb); }
  const cov = new Map(); let at = 0; R.skin.forEach(o => { const k = o.geometry.attributes.position.count, b = new Uint8Array((k + 7) >> 3);
    for (let i = 0; i < k; i++) if (hit[at + i]) b[i >> 3] |= 1 << (i & 7); cov.set(o, b); at += k; });
  U.tcover = cov; U.tcoverN = (U.tcoverN || 0) + 1; }
/* skin the cloth's SURFACE lies on (Daniel 2026-12-24, Lucia's nipple showed through a carried top standing still): the
   cover above only reaches the body points nearest each cloth vertex, and a low-poly top has its vertices a few cm
   apart, so a small sharp shape between them (a nipple, the tip of a full breast) was left showing through. Now every
   body point whose own normal line crosses one of the cloth's triangles within C3D_COVER_RAY (in or out) is under the
   cloth and hidden too. Past a hem the line misses the cloth, so no hole opens beside it */
const C3D_COVER_RAY = .05, C3D_BASE_UNDER = .25, C3D_BASE_COVER = .1;   // m: the skin under a breast base set is found along its normal up to 25 cm out (the breast's own projection, bust slider included)
function c3dXferCoverRay(BP, BN, nb, src, index, hit, reach, from) { const nt = index ? index.count / 3 : src.length / 9, I = index ? index.array : null, cell = .03, G = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, f = Math.floor;
  for (let t = 0; t < nt; t++) { let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let e = 0; e < 3; e++) { const v = (I ? I[t * 3 + e] : t * 3 + e) * 3; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], src[v + a]); hi[a] = Math.max(hi[a], src[v + a]); } }
    if (hi[0] - lo[0] > .3 || hi[1] - lo[1] > .3 || hi[2] - lo[2] > .3) continue;   // a huge triangle (a cape's sheet): not skin cover
    for (let x = f(lo[0] / cell); x <= f(hi[0] / cell); x++) for (let y = f(lo[1] / cell); y <= f(hi[1] / cell); y++) for (let z = f(lo[2] / cell); z <= f(hi[2] / cell); z++) { const k = key(x, y, z); let l = G.get(k); if (!l) G.set(k, l = []); l.push(t); } }
  const D = reach || C3D_COVER_RAY, ns = Math.max(4, Math.ceil(2 * D / (cell * .8))), seen = new Set(), vtx = (t, e) => (I ? I[t * 3 + e] : t * 3 + e) * 3;
  for (let j = from || 0; j < nb; j++) { if (hit[j]) continue; const px = BP[j * 3], py = BP[j * 3 + 1], pz = BP[j * 3 + 2]; let nx = BN[j * 3], ny = BN[j * 3 + 1], nz = BN[j * 3 + 2]; const nl = Math.hypot(nx, ny, nz); if (!(nl > 0)) continue; nx /= nl; ny /= nl; nz /= nl;
    const ox = px - nx * D, oy = py - ny * D, oz = pz - nz * D; seen.clear(); let found = false;
    for (let s = 0; s <= ns && !found; s++) { const u = s / ns * 2 * D, l = G.get(key(f((ox + nx * u) / cell), f((oy + ny * u) / cell), f((oz + nz * u) / cell))); if (!l) continue;
      for (const t of l) { if (seen.has(t)) continue; seen.add(t); const a = vtx(t, 0), b = vtx(t, 1), c = vtx(t, 2);   // segment o -> o + 2D n against the triangle (Moller-Trumbore)
        const e1x = src[b] - src[a], e1y = src[b + 1] - src[a + 1], e1z = src[b + 2] - src[a + 2], e2x = src[c] - src[a], e2y = src[c + 1] - src[a + 1], e2z = src[c + 2] - src[a + 2];
        const hx = ny * e2z - nz * e2y, hy = nz * e2x - nx * e2z, hz = nx * e2y - ny * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-12) continue;
        const sx = ox - src[a], sy = oy - src[a + 1], sz = oz - src[a + 2], w = (sx * hx + sy * hy + sz * hz) / det; if (w < 0 || w > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (nx * qx + ny * qy + nz * qz) / det; if (v < 0 || w + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) / det; if (d >= 0 && d <= 2 * D) { found = true; break; } } }
    if (found) hit[j] = 1; } }
/* the part's own offset (pos / rot / scale), model space, about its middle (as c3dBakeMesh applies it) */
function c3dPartMatrix(o, cfg) { const U = o.userData.c3d;
  if (!U.mid) { const b = new THREE.Box3(), v = new THREE.Vector3(); for (let i = 0; i < U.src.pos.length; i += 3) b.expandByPoint(v.set(U.src.pos[i], U.src.pos[i + 1], U.src.pos[i + 2]).applyMatrix4(o.bindMatrix)); U.mid = b.getCenter(new THREE.Vector3()); }
  const c = U.mid, e = new THREE.Euler(cfg.rot[0] * Math.PI / 180, cfg.rot[1] * Math.PI / 180, cfg.rot[2] * Math.PI / 180);
  return new THREE.Matrix4().makeTranslation(c.x + cfg.pos[0], c.y + cfg.pos[1], c.z + cfg.pos[2]).multiply(new THREE.Matrix4().makeRotationFromEuler(e))
    .multiply(new THREE.Matrix4().makeScale(cfg.scale, cfg.scale, cfg.scale)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); }
/* Skin under clothes (body masking, the usual character-creator trick against the body poking through): base body
   triangles whose strongest bone is one a worn part covers are left out of the drawn mesh (bones, weights and the
   triangles themselves are kept, so taking the part off brings them back). Bones by RIG_SPEC name without Left / Right. */
const C3D_COVER = {torso: ['Spine', 'Spine1', 'Spine2'], legs: ['Hips', 'UpLeg', 'Leg'], feet: ['Foot', 'ToeBase', 'Toe_End'], arms: ['Arm', 'ForeArm']};
/* A part can carry its own skin mask (glTF extras "c3d_cover", made by proxy_import.py: one bit per base body vertex,
   set where the part lies right over the skin). Then exactly the skin under it is hidden instead of whole bone regions. */
function c3dCoverOf(o) { for (let x = o; x; x = x.parent) { const c = x.userData && x.userData.c3d_cover; if (typeof c === 'string') {
    if (!C3D_COVERS[c]) { const b = atob(c), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); C3D_COVERS[c] = a; }
    return C3D_COVERS[c]; } } return null; }
const C3D_COVERS = {};
function c3dMask(ch) { c3dCoverSet(ch).forEach(m => c3dMaskOne(ch, m)); }
function c3dMaskOne(ch, body) { const o = body.mesh, g = o.geometry, U = o.userData.c3d;
  if (!U.tri) { const idx = g.index ? Array.from(g.index.array) : Array.from({length: g.attributes.position.count}, (_, i) => i);
    const si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, names = o.skeleton.bones.map(b => rtCanon(rtRole(b).name).replace(/^(Left|Right)/, ''));
    const top = v => { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > w) { w = sw[v * 4 + k]; b = si[v * 4 + k]; } return names[b]; };
    const reg = []; for (let t = 0; t < idx.length; t += 3) { const a = top(idx[t]), b = top(idx[t + 1]), c = top(idx[t + 2]); reg.push(a === b || a === c ? a : b === c ? b : a); }
    U.tri = {idx, reg}; U.maskKey = null; g.userData.rfAllIndex = new THREE.BufferAttribute(Uint32Array.from(idx), 1); }   // every triangle, for the flesh (rigfit.js rfIx)
  const hide = new Set(), masks = [], nv = g.attributes.position.count, on = ch.design.hide_skin !== false;
  if (on) ch.meshes.forEach(m => { const Um = m.mesh.userData.c3d, c = m.kind === 'part' && (Um.tcover ? Um.tcover.get(o) : Um.cover); if (c && c.length === (nv + 7) >> 3) masks.push([m.slot, c, Um.tcoverN || 0]);
    else if (m.kind === 'part' && Um.tcover) masks.push([m.slot, new Uint8Array((nv + 7) >> 3), 0]); });   // carried part: its own cover (none on this primitive), never whole regions
  if (on) for (const s in ch.design.parts) if (!masks.some(x => x[0] === s)) (C3D_COVER[s] || []).forEach(n => hide.add(n));   // parts without their own mask: by bone region
  const key = [...hide].sort().join(',') + '|' + masks.map(x => x[0] + ch.design.parts[x[0]].file + x[2]).sort().join(','); if (key === U.maskKey) return; U.maskKey = key;
  const cov = v => { for (const [, c] of masks) if (c[v >> 3] & (1 << (v & 7))) return true; return false; }, I = U.tri.idx;
  const keep = []; for (let t = 0; t < U.tri.reg.length; t++) if (!hide.has(U.tri.reg[t]) && !(masks.length && cov(I[t * 3]) && cov(I[t * 3 + 1]) && cov(I[t * 3 + 2]))) keep.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1)); }
/* dye (QoL 6): the part's own colours are swapped for the tint, keeping each piece's lightness next to the part's
   biggest piece (that one shows the tint exactly, darker trims stay darker). Plain colours only: a textured piece
   still multiplies. Without dye the tint multiplies the modelled colour, as before. */
const c3dLum = c => .2126 * c.r + .7152 * c.g + .0722 * c.b;
function c3dDyeRef(ch, slot) { let best = null, n = -1;
  ch.meshes.forEach(m => { if (m.kind !== 'part' || m.slot !== slot || m.mesh.material.map) return; const g = m.mesh.geometry, k = g.index ? g.index.count : g.attributes.position.count;
    if (k > n) { n = k; best = m.mesh.material.userData.baseColor || null; } });
  return best ? Math.max(.02, c3dLum(best)) : 1; }
function c3dLooks(ch) { const d = ch.design, ref = {}; c3dMask(ch); c3dShade(ch);
  ch.meshes.forEach(m => { const o = m.mesh, mat = o.material, base = mat.userData.baseColor || new THREE.Color(1, 1, 1);
    let tint = '#ffffff', on = true, fit = null;
    if (m.kind === 'part') { const c = d.parts[m.slot]; if (c) { tint = c.tint; fit = c.fit;
      if (c.dye && !mat.map) { if (ref[m.slot] == null) ref[m.slot] = c3dDyeRef(ch, m.slot); const k = Math.min(1.4, c3dLum(base) / ref[m.slot]);
        mat.color.set(tint).multiplyScalar(k); o.visible = true; o.userData.c3d.ink.visible = true;
        if (fit != null && o.morphTargetInfluences && o.morphTargetInfluences.length && o.userData.c3d.expr0 !== 0) o.morphTargetInfluences[0] = fit; return; } } }
    else { const bm = d.base_meshes[m.name]; on = c3dPieceOn(ch, m.name); if (bm) tint = bm.tint;
      if (c3dIsSkin(ch, m)) tint = c3dMulHex(tint, d.skin_tint); }
    mat.color.copy(base).multiply(new THREE.Color(tint)); o.visible = on; o.userData.c3d.ink.visible = on;
    if (fit != null && o.morphTargetInfluences && o.morphTargetInfluences.length && o.userData.c3d.expr0 !== 0) o.morphTargetInfluences[0] = fit; }); }
/* a base piece shown? the design's own choice, else the base's default (<Base>.rig.json pieces_off, rigfit.js) */
function c3dPieceOn(ch, name) { const bm = ch.design.base_meshes[name]; return bm ? bm.on !== false : !(typeof rfPieceOff === 'function' && rfPieceOff(ch.rig, name)); }
function c3dMulHex(a, b) { return '#' + new THREE.Color(a).multiply(new THREE.Color(b)).getHexString(); }
function c3dWeapons(ch) { const d = ch.design; if (!ch.wmats) { const inkW = new THREE.MeshToonMaterial({color: 0x05070d, side: THREE.BackSide});
    inkW.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', 'transformed += normalize(objectNormal) * 0.006;\n#include <project_vertex>'); };
    ch.wmats = {blade: new THREE.MeshToonMaterial({color: 0xe8f4ff, gradientMap: ch.grad, emissive: new THREE.Color(0x223044)}),
      hilt: new THREE.MeshToonMaterial({color: 0x2a2f3c, gradientMap: ch.grad}), ink: inkW}; }
  const key = JSON.stringify(d.weapons); if (key === ch.wkey && ch.wdone) return; ch.wkey = key; ch.wdone = true;
  pbwAttach(ch.model, {R: d.weapons.R || {on: false, shape: 'sword'}, L: d.weapons.L || {on: false, shape: 'sword'}}, ch.wmats); }
function c3dRestHeight(ch) { const b = new THREE.Box3(); ch.root.updateMatrixWorld(true);
  ch.meshes.forEach(m => { if (m.kind !== 'base' || !m.mesh.visible) return;   // rest pose = bind space (model space); positions only (three's box also counts shape keys)
    b.union(new THREE.Box3().setFromBufferAttribute(m.mesh.geometry.attributes.position).applyMatrix4(m.mesh.bindMatrix)); });
  return b.isEmpty() ? 0 : b.max.y - Math.min(0, b.min.y);}
/* put the skeleton back in the (new) rest pose: the studio's "Rest pose" view */
function c3dRestPose(ch) { ch.rest.forEach((r, b) => { b.quaternion.copy(r.q); }); if (ch.bones.Hips && ch.hipRest) ch.bones.Hips.position.copy(ch.hipRest); c3dSwingRest(ch.model); }

/* ================================================================== face ======================================= */
/* The UBC heads have no face bones and no shape keys, so the face is shaped the same way the body is: BAKED into the
   rest mesh, never by moving a bone. Each slider is a soft region (a smooth falloff round a landmark: eye, brow, nose,
   mouth, chin, cheek, ear) that moves / scales the head's vertices; every mesh on the head (skin, eyes, brows, hair,
   hood, beard) gets the same field, so they stay together. Values -1..1, 0 = as modelled. Only vertices skinned to
   Head move, weighted by how much they follow Head, so the neck seam never tears and the rig is untouched.
   Landmarks are found on the base itself (eye meshes, brow meshes, the profile of the face), so any UBC-like base
   works. Units: u = the distance between the eyes. */
const C3D_FACE = [
  {k: 'head_width', g: 'Head shape', l: 'Head width'}, {k: 'head_height', g: 'Head shape', l: 'Head height'}, {k: 'head_depth', g: 'Head shape', l: 'Head depth'},
  {k: 'eye_size', g: 'Eyes', l: 'Eye size'}, {k: 'eye_spacing', g: 'Eyes', l: 'Eye spacing'}, {k: 'eye_height', g: 'Eyes', l: 'Eye height'}, {k: 'eye_tilt', g: 'Eyes', l: 'Eye tilt (outer corners up)'},
  {k: 'brow_height', g: 'Brows', l: 'Brow height'}, {k: 'brow_tilt', g: 'Brows', l: 'Brow tilt (outer ends up)'}, {k: 'brow_depth', g: 'Brows', l: 'Brow ridge'},
  {k: 'nose_size', g: 'Nose', l: 'Nose size'}, {k: 'nose_length', g: 'Nose', l: 'Nose length (sticks out)'}, {k: 'nose_height', g: 'Nose', l: 'Nose height'}, {k: 'nose_width', g: 'Nose', l: 'Nose width'},
  {k: 'mouth_width', g: 'Mouth', l: 'Mouth width'}, {k: 'mouth_height', g: 'Mouth', l: 'Mouth height'}, {k: 'lips', g: 'Mouth', l: 'Lips (fuller)'},
  {k: 'jaw_width', g: 'Jaw & chin', l: 'Jaw width'}, {k: 'chin_length', g: 'Jaw & chin', l: 'Chin length'}, {k: 'chin_forward', g: 'Jaw & chin', l: 'Chin forward'}, {k: 'chin_width', g: 'Jaw & chin', l: 'Chin width'},
  {k: 'cheeks', g: 'Cheeks & ears', l: 'Cheeks (fuller)'}, {k: 'ear_size', g: 'Cheeks & ears', l: 'Ear size'}, {k: 'ear_out', g: 'Cheeks & ears', l: 'Ears stick out'}];
const C3D_FACE_PRESETS = {
  'Neutral': {}, 'Heroic': {jaw_width: .5, chin_length: .3, chin_forward: .3, brow_depth: .4, nose_length: .2, eye_size: -.2, cheeks: -.3},
  'Anime': {eye_size: .9, eye_height: -.3, nose_size: -.6, nose_length: -.5, mouth_width: -.3, chin_width: -.6, jaw_width: -.6, chin_length: .2, head_height: .1},
  'Brute': {jaw_width: 1, chin_width: .6, brow_depth: .8, brow_height: -.5, eye_size: -.5, nose_size: .5, nose_width: .6, lips: .3, head_width: .15, ear_out: .3},
  'Elf': {ear_size: .9, ear_out: .5, eye_tilt: .6, brow_tilt: .6, chin_width: -.5, jaw_width: -.4, cheeks: -.4, nose_width: -.3, head_height: .1},
  'Gentle': {eye_size: .3, brow_height: .3, brow_tilt: -.3, cheeks: .5, chin_length: -.3, jaw_width: -.3, lips: .3, mouth_width: -.1},
  'Stern': {brow_height: -.6, brow_tilt: .4, brow_depth: .5, eye_size: -.35, mouth_width: .15, lips: -.5, jaw_width: .3, cheeks: -.5}};
/* expressions = the RIG_SPEC shape keys, made from the same landmarks; they follow the face sliders */
const C3D_EXPR = ['Blink_L', 'Blink_R', 'Mouth_Open', 'Brow_Angry', 'Brow_Up', 'Brow_Sad', 'Mouth_Smile', 'Mouth_Grit', 'Eyes_Wide'];
const C3D_EXPR_LOOKS = {   // studio preview buttons (a mix of shape keys), name -> {key: amount}
  'Neutral': {}, 'Blink': {Blink_L: 1, Blink_R: 1}, 'Wink': {Blink_L: 1, Mouth_Smile: .5}, 'Smile': {Mouth_Smile: 1, Eyes_Wide: .1}, 'Angry': {Brow_Angry: 1, Mouth_Grit: .7},
  'Shout': {Mouth_Open: 1, Brow_Angry: .8}, 'Surprised': {Eyes_Wide: 1, Brow_Up: 1, Mouth_Open: .6}, 'Sad': {Brow_Sad: 1, Mouth_Grit: .2, Blink_L: .25, Blink_R: .25},
  'Effort': {Mouth_Grit: 1, Brow_Angry: .6, Blink_L: .4, Blink_R: .4}};
function c3dFaceDefault() { const f = {}; C3D_FACE.forEach(s => { f[s.k] = 0; }); return f; }
/* head weight per vertex of a wrapped mesh (0..1: how much it follows Head), null when nothing does */
function c3dHeadWeights(mesh) { const sk = mesh.skeleton, g = mesh.geometry, onHead = sk.bones.map(b => rtCanon(rtRole(b).name) === 'Head');   // an original rig's own head bones (hair, face) count as the head
  if (onHead.indexOf(true) < 0) return null; const si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, n = g.attributes.position.count, hw = new Float32Array(n); let any = false;
  for (let i = 0; i < n; i++) { let w = 0; for (let k = 0; k < 4; k++) if (onHead[si[i * 4 + k]]) w += sw[i * 4 + k]; hw[i] = w; if (w > .01) any = true; }
  return any ? hw : null; }
/* add the expression shape keys (empty, filled at bake) to a mesh that sits on the head */
function c3dAddExprMorphs(out, U) { const g = out.geometry, n = g.attributes.position.count;
  if (!g.morphAttributes.position) g.morphAttributes.position = []; const hasN = g.morphAttributes.normal && g.morphAttributes.normal.length;
  g.morphTargetsRelative = true;   // deltas (as glTF stores them), never absolute positions
  U.expr0 = g.morphAttributes.position.length; out.morphTargetDictionary = Object.assign({}, out.morphTargetDictionary || {});
  C3D_EXPR.forEach((name, e) => { const a = new THREE.BufferAttribute(new Float32Array(n * 3), 3); a.name = name; g.morphAttributes.position.push(a); U.src.morph.push(new Float32Array(n * 3));
    if (hasN) { g.morphAttributes.normal.push(new THREE.BufferAttribute(new Float32Array(n * 3), 3)); U.src.morphN.push(new Float32Array(n * 3)); }
    out.morphTargetDictionary[name] = U.expr0 + e; });
  out.morphTargetInfluences = (out.morphTargetInfluences || []).concat(C3D_EXPR.map(() => 0));
  out.material.morphTargets = true; out.material.needsUpdate = true; const ink = U.ink; ink.material.morphTargets = true; ink.material.needsUpdate = true;
  ink.morphTargetDictionary = out.morphTargetDictionary; ink.morphTargetInfluences = out.morphTargetInfluences; }
/* landmarks of the base's face (model space, rest), found once per build */
function c3dFaceMarks(ch) {
  const pts = (m, test) => { const o = m.mesh, U = o.userData.c3d, s = U.src.pos, hw = U.hw, out = [], v = new THREE.Vector3();
    for (let i = 0; i < s.length / 3; i++) { if (test && !test(hw ? hw[i] : 0)) continue; v.set(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]).applyMatrix4(o.bindMatrix); out.push(v.clone()); } return out; };
  const mid = a => a.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, a.length));
  const body = c3dHeadMesh(ch); if (!body || !body.mesh.userData.c3d.hw) return null;
  const H = [].concat(...c3dPrims(ch, body).filter(m => m.mesh.userData.c3d.hw && (m === body || !/hair|brow|lash|eye|tooth|teeth|tongue|mouth/i.test(m.name))).map(m => pts(m, w => w > .5))); if (H.length < 50) return null;
  const box = new THREE.Box3().setFromPoints(H), top = box.max.y, hb = ch.bones.Head; ch.model.updateMatrixWorld(true);
  const piv = hb.getWorldPosition(new THREE.Vector3()).applyMatrix4(ch.model.matrixWorld.clone().invert());
  const named = re => ch.meshes.find(m => m.kind === 'base' && re.test(m.name) && m !== body && !c3dIsSkin(ch, m));
  const eyeM = named(/eye(?!brow|lash)/i), browM = named(/brow/i);
  let EL, ER; if (eyeM) { const P = pts(eyeM); EL = mid(P.filter(p => p.x > 0)); ER = mid(P.filter(p => p.x < 0)); }
  if (!EL || !EL.lengthSq()) { const y = top - (top - piv.y) * .48, z = box.max.z - .03; EL = new THREE.Vector3(.035, y, z); ER = new THREE.Vector3(-.035, y, z); }
  const u = Math.max(.02, EL.x - ER.x);
  let BL, BR; if (browM) { const P = pts(browM); BL = mid(P.filter(p => p.x > 0)); BR = mid(P.filter(p => p.x < 0)); }
  if (!BL || !BL.lengthSq()) { BL = EL.clone().add(new THREE.Vector3(0, .32 * u, .05 * u)); BR = ER.clone().add(new THREE.Vector3(0, .32 * u, .05 * u)); }
  const ey = (EL.y + ER.y) / 2, ez = (EL.z + ER.z) / 2;
  // front surface z near (x, y), from the skin
  const surf = (x, y, r) => { let z = -Infinity; r = r || .15 * u; H.forEach(p => { if (Math.abs(p.x - x) < r && Math.abs(p.y - y) < r && p.z > z) z = p.z; }); return isFinite(z) ? z : ez; };
  // nose tip = the front-most point of the middle line below the eyes; chin = the lowest front point of the head
  let N = null; H.forEach(p => { if (Math.abs(p.x) < .1 * u && p.y < ey - .2 * u && p.y > ey - 1.6 * u && (!N || p.z > N.z)) N = p; });
  if (!N) N = new THREE.Vector3(0, ey - .6 * u, ez + .25 * u);
  let chinY = Infinity; H.forEach(p => { if (Math.abs(p.x) < .2 * u && p.z > N.z - .6 * u && p.y < N.y) chinY = Math.min(chinY, p.y); });
  if (!isFinite(chinY)) chinY = N.y - 1.1 * u;
  const my = N.y - .475 * (N.y - chinY), M = new THREE.Vector3(0, my, surf(0, my, .08 * u));
  const cy = chinY + .25 * (N.y - chinY), CH = new THREE.Vector3(0, cy, surf(0, cy, .1 * u));
  const kx = EL.x * 1.55, ky = (ey + N.y) / 2 - .2 * u, KL = new THREE.Vector3(kx, ky, surf(kx, ky) - .1 * u), KR = new THREE.Vector3(-kx, ky, surf(-kx, ky) - .1 * u);
  // ears: the widest head points between the nose and the brows, behind the eyes
  const ear = s => { const band = H.filter(p => p.x * s > 0 && p.y < ey + .4 * u && p.y > N.y - .4 * u && p.z < ez - .4 * u); if (!band.length) return null;
    const mx = Math.max(...band.map(p => p.x * s)), e = band.filter(p => p.x * s > mx - .35 * u); const c = mid(e); return {c, root: c.clone().setX(c.x - s * .3 * u), out: mx}; };
  const EaL = ear(1), EaR = ear(-1);
  // the face's middle in the Head bone's own frame (the studio's close-up follows the head while a clip plays)
  const hm = ch.model.matrixWorld.clone().invert().multiply(hb.matrixWorld), look = new THREE.Vector3(0, (ey + chinY) / 2, ez).applyMatrix4(hm.invert());
  return {u, piv, look, top, EL, ER, BL, BR, N, M, CH, chinY, KL, KR, EaL, EaR, hx: (box.max.x - box.min.x) / 2, front: box.max.z, back: box.min.z};}
/* the face field: returns f(p) -> displacement (model space) for the design's face values; null = nothing to do */
function c3dFaceField(F, k) { if (!F) return null; const on = C3D_FACE.some(s => k[s.k]); if (!on) return null;
  const u = F.u, V = n => k[n] || 0, G = (p, c, rx, ry, rz) => { const dx = (p.x - c.x) / rx, dy = (p.y - c.y) / ry, dz = (p.z - c.z) / rz; return Math.exp(-(dx * dx + dy * dy + dz * dz)); };
  const rot = (d, p, c, ang, w) => { if (!ang || w < 1e-4) return; const x = p.x - c.x, y = p.y - c.y, a = ang * w, cs = Math.cos(a), sn = Math.sin(a); d.x += x * cs - y * sn - x; d.y += x * sn + y * cs - y; };
  return p => { const d = new THREE.Vector3();
    // head shape: about the Head bone (the neck joint stays where it is)
    d.x += (p.x - F.piv.x) * .22 * V('head_width'); d.y += (p.y - F.piv.y) * .22 * V('head_height'); d.z += (p.z - (F.front + F.back) / 2) * .22 * V('head_depth');
    [[F.EL, F.BL, F.KL, F.EaL, 1], [F.ER, F.BR, F.KR, F.EaR, -1]].forEach(([E, B, K, Ea, s]) => {
      let g = G(p, E, .55 * u, .45 * u, .6 * u);
      if (g > 1e-4) { const sc = .4 * V('eye_size'); d.x += (p.x - E.x) * sc * g; d.y += (p.y - E.y) * sc * g; d.z += (p.z - E.z) * sc * .5 * g;
        d.x += s * .14 * u * V('eye_spacing') * g; d.y += .14 * u * V('eye_height') * g; rot(d, p, E, s * .3 * V('eye_tilt'), g); }
      g = G(p, B, .6 * u, .3 * u, .55 * u);
      if (g > 1e-4) { d.y += .16 * u * V('brow_height') * g; d.z += .1 * u * V('brow_depth') * g; rot(d, p, B, s * .35 * V('brow_tilt'), g); }
      g = G(p, K, .5 * u, .45 * u, .6 * u);
      if (g > 1e-4 && V('cheeks')) { d.x += s * .1 * u * V('cheeks') * g; d.z += .07 * u * V('cheeks') * g; }
      if (Ea) { g = G(p, Ea.c, .45 * u, .65 * u, .55 * u); if (g > 1e-4 && (p.x * s > Ea.root.x * s)) { const t = Math.min(1, (p.x * s - Ea.root.x * s) / (.3 * u));
        const sc = .45 * V('ear_size') * g * t; d.x += (p.x - Ea.root.x) * sc; d.y += (p.y - Ea.c.y) * sc; d.z += (p.z - Ea.c.z) * sc;
        d.x += s * .25 * u * V('ear_out') * g * t; } } });
    let g = G(p, F.N, .45 * u, .5 * u, .4 * u);
    if (g > 1e-4) { const base = new THREE.Vector3(0, F.N.y, F.N.z - .35 * u), sc = .35 * V('nose_size') * g;
      d.x += (p.x - base.x) * sc + p.x * .45 * V('nose_width') * g; d.y += (p.y - base.y) * sc + .12 * u * V('nose_height') * g; d.z += (p.z - base.z) * sc;
      d.z += .2 * u * V('nose_length') * Math.max(0, Math.min(1, (p.z - base.z) / (.35 * u))) * g; }
    g = G(p, F.M, .75 * u, .3 * u, .45 * u);
    if (g > 1e-4) { d.x += p.x * .35 * V('mouth_width') * g; d.y += .12 * u * V('mouth_height') * g;
      const gl = G(p, F.M, .55 * u, .2 * u, .35 * u); d.z += .07 * u * V('lips') * gl; d.y += (p.y - F.M.y) * .35 * V('lips') * gl; }
    // jaw: the lower head widens / narrows more the lower it is (above the nose nothing changes)
    if (V('jaw_width') && p.y < F.N.y) { const t = Math.min(1, (F.N.y - p.y) / Math.max(1e-4, F.N.y - F.chinY)); d.x += p.x * .25 * V('jaw_width') * t * t * (p.z > F.piv.z - .5 * u ? 1 : .5); }
    g = G(p, F.CH, .8 * u, .55 * u, .7 * u);
    if (g > 1e-4) { d.y -= .18 * u * V('chin_length') * g; d.z += .15 * u * V('chin_forward') * g; d.x += p.x * .4 * V('chin_width') * g; }
    return d; }; }
/* expression shape key e (index in C3D_EXPR) at p (after the face edit; F = landmarks moved by the edit) */
function c3dExprDelta(F, e, p) { const u = F.u, d = new THREE.Vector3(), G = (c, rx, ry, rz) => { const dx = (p.x - c.x) / rx, dy = (p.y - c.y) / ry, dz = (p.z - c.z) / rz; return Math.exp(-(dx * dx + dy * dy + dz * dz)); };
  const G4 = (c, rx, ry, rz) => { const dx = (p.x - c.x) / rx, dy = (p.y - c.y) / ry, dz = (p.z - c.z) / rz, q = dx * dx + dy * dy + dz * dz; return Math.exp(-q * q); };   // flat-topped: the whole lid closes
  const name = C3D_EXPR[e];
  if (name === 'Blink_L' || name === 'Blink_R') { const E = name === 'Blink_L' ? F.EL : F.ER, g = G4(E, .62 * u, .26 * u, .55 * u);
    const lid = E.y - .08 * u; d.y += (lid - p.y) * .97 * g; d.z -= .04 * u * g * (p.y > E.y ? 1 : 0); }
  else if (name === 'Eyes_Wide') { [F.EL, F.ER].forEach(E => { const g = G(E, .6 * u, .45 * u, .55 * u); d.y += (p.y - E.y) * .45 * g; }); }
  else if (name === 'Brow_Up') { [F.BL, F.BR].forEach(B => { d.y += .2 * u * G(B, .75 * u, .4 * u, .6 * u); }); }
  else if (name === 'Brow_Angry' || name === 'Brow_Sad') { const s = name === 'Brow_Angry' ? -1 : 1;
    [[F.BL, 1], [F.BR, -1]].forEach(([B, sd]) => { const inner = B.clone().setX(B.x * .35), outer = B.clone().setX(B.x * 1.5), gi = G(inner, .4 * u, .35 * u, .5 * u), go = G(outer, .4 * u, .35 * u, .5 * u);
      d.y += s * .18 * u * gi - s * .06 * u * go; if (s < 0) { d.x -= sd * .06 * u * gi; d.z += .04 * u * gi; } }); }
  else if (name === 'Mouth_Open') {   // the jaw turns down round a pivot behind the mouth; the lower lip and chin go with it
    const J = new THREE.Vector3(0, F.M.y + .25 * u, F.M.z - 1.4 * u), half = .05 * u + 1.6 * Math.max(0, Math.abs(p.x) - .34 * u);   // past the corners the skin bends softly (no fold)
    const below = Math.max(0, Math.min(1, (F.M.y - p.y) / (2 * half) + .5));
    const front = Math.max(0, Math.min(1, (p.z - (F.M.z - 1.3 * u)) / (.5 * u))), side = Math.exp(-Math.pow(p.x / (1.2 * u), 4)), w = below * front * side;
    if (w > 1e-4) { const a = .26 * w, y = p.y - J.y, z = p.z - J.z, cs = Math.cos(a), sn = Math.sin(a); d.y += y * cs + z * sn - y; d.z += -y * sn + z * cs - z; } }
  else if (name === 'Mouth_Smile') { [1, -1].forEach(s => { const C = new THREE.Vector3(s * .42 * u, F.M.y, F.M.z - .12 * u), g = G(C, .35 * u, .3 * u, .45 * u);
      d.y += .2 * u * g; d.x += s * .07 * u * g; d.z -= .03 * u * g; const K = s > 0 ? F.KL : F.KR; d.y += .05 * u * G(K, .5 * u, .4 * u, .6 * u); }); }
  else if (name === 'Mouth_Grit') { const g = G(F.M, .75 * u, .3 * u, .45 * u); d.x += p.x * .18 * g; d.y += (p.y - F.M.y) * .6 * G(F.M, .6 * u, .22 * u, .4 * u);
    [1, -1].forEach(s => { d.y -= .05 * u * G(new THREE.Vector3(s * .42 * u, F.M.y, F.M.z - .12 * u), .3 * u, .3 * u, .45 * u); }); }
  return d;}
/* the face part of a bake: positions (mesh space) with the face edit, and the expression shape keys; cached per
   face values */
/* body regions (how R): landmarks on the base body, found once per build. bust = the front-most chest point each side,
   glutes = the back-most hip point each side (model space, rest); r = a size from the body's own width there */
function c3dBodyMarks(ch) { const skin = c3dSkinSet(ch); if (!skin.length) return null; const v = new THREE.Vector3(), out = {};
  const pick = (bones, side, cmp) => { let best = null, w = 0; skin.forEach(m => { const o = m.mesh, s = o.userData.c3d.src.pos, g = o.geometry;
    const si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, names = o.skeleton.bones.map(b => rtCanon(rtRole(b).name).replace(/^(Left|Right)/, ''));
    const top = i => { let b = 0, w2 = -1; for (let k = 0; k < 4; k++) if (sw[i * 4 + k] > w2) { w2 = sw[i * 4 + k]; b = si[i * 4 + k]; } return names[b]; };
    for (let i = 0; i < s.length / 3; i++) { if (bones.indexOf(top(i)) < 0) continue;
      v.set(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]).applyMatrix4(o.bindMatrix); if (v.x * side < .02) continue; w = Math.max(w, Math.abs(v.x));
      if (!best || cmp(v, best)) best = v.clone(); } }); return best && {p: best, w}; };
  [[1, 'L'], [-1, 'R']].forEach(([sd, n]) => {
    const b = pick(['Spine1', 'Spine2'], sd, (a, c) => a.z > c.z); if (b) { const r = Math.max(.04, b.w * .42); out['bust' + n] = {c: b.p.clone().setZ(b.p.z - r * .9), r, tip: b.p}; }
    const q = pick(['Hips', 'UpLeg'], sd, (a, c) => a.z < c.z); if (q) { const r = Math.max(.05, q.w * .5); out['glutes' + n] = {c: q.p.clone().setZ(q.p.z + r * .9), r, tip: q.p}; } });
  return out; }
/* the body region field for the design (null = nothing to do): displacement (model space) at p */
function c3dBodyField(ch) { const B = ch.bm, d = ch.design.body; if (!B) return null;
  const use = [['bust', 'bust'], ['glutes', 'glutes']].filter(([k]) => d[k] != null && d[k] !== 1 && !(ch.rb && ch.rb[k])); if (!use.length) return null;   // the rig's own breast / glute bones do it (c3dBoneScales)
  return p => { const out = new THREE.Vector3();
    use.forEach(([k]) => { const v = d[k] - 1; ['L', 'R'].forEach(n => { const m = B[k + n]; if (!m) return;
      const dx = (p.x - m.c.x) / m.r, dy = (p.y - m.c.y) / (m.r * 1.1), dz = (p.z - m.c.z) / (m.r * 1.6), q = dx * dx + dy * dy + dz * dz; if (q > 9) return;
      const g = Math.exp(-q * 1.2), ahead = k === 'bust' ? (p.z > m.c.z ? 1 : .3) : (p.z < m.c.z ? 1 : .3);   // swell outward, not into the body
      out.x += (p.x - m.c.x) * v * .55 * g * ahead; out.y += (p.y - m.c.y) * v * .5 * g * ahead - (k === 'bust' && v > 0 ? m.r * .18 * v * g * ahead : 0); out.z += (p.z - m.c.z) * v * g * ahead; }); });
    return out; }; }
/* the bust slider on a breast base set (rigfit.js rfBaseScene, a breast mesh of its own on the body): the breast stands
   further off the chest (its projection, the base set's own size) by the slider, its footprint and its tucked rim stay
   where they lie on the body, so it never comes off the chest or sinks into it; the body skin under it is left alone */
function c3dBaseBust(ch, o) { const v = ch.design.body.bust; if (!o.userData.rfBaseMesh || v == null || v === 1 || typeof rfBaseData !== 'function') return null;
  const Bd = rfBaseData(o).body; if (!Bd) return null;
  return p => { const zb = rfBaseBodyZ(Bd, p.x, p.y), d = p.z - zb; return new THREE.Vector3(0, 0, d > 0 ? d * (v - 1) * Math.min(1, d / C3D_BUST_RIM) : 0); }; }
const C3D_BUST_RIM = .03;   // m: the rim eases in over the first 3 cm off the chest (no ledge where the breast meets the chest)
/* the pre-bake (rest pose, model space, before the bones): face edit + body regions + the expression shape keys.
   Returns the rest positions (mesh space) the bone bake starts from; cached per values */
function c3dFaceBake(ch, o) { const U = o.userData.c3d, bf = c3dBaseBust(ch, o) || (o.userData.rfBaseMesh ? null : c3dBodyField(ch)); if (!U.hw && !bf) return U.src.pos;
  const key = JSON.stringify([ch.design.face, bf ? [ch.design.body.bust, ch.design.body.glutes] : 0]); if (U.fkey === key && U.fpos) return U.fpos;
  const F0 = ch.fm, f = U.hw ? c3dFaceField(F0, ch.design.face || {}) : null, s = U.src.pos, n = s.length / 3;
  const fpos = U.fpos && U.fpos.length === s.length ? U.fpos : new Float32Array(s.length);
  const bind = o.bindMatrix, bindI = bind.clone().invert(), b3 = new THREE.Matrix3().setFromMatrix4(bindI), p = new THREE.Vector3(), q = new THREE.Vector3();
  // landmarks moved with the edit, so the expressions fit the edited face
  let F = F0; if (f && F0) { F = Object.assign({}, F0); ['EL', 'ER', 'BL', 'BR', 'N', 'M', 'CH', 'KL', 'KR'].forEach(n2 => { F[n2] = F0[n2].clone().add(f(F0[n2])); }); }
  // a face rig from Rig Studio 3D (rig.face): the expressions are its joint poses (rigfit.js rfFaceBaker), else the landmarks' own
  const fb = ch.faceRig && typeof rfFaceBaker === 'function' ? c3dFaceRigBaker(ch, f) : null, dt = new THREE.Vector3();
  for (let i = 0; i < n; i++) { const w = U.hw ? U.hw[i] : 0; fpos[i * 3] = s[i * 3]; fpos[i * 3 + 1] = s[i * 3 + 1]; fpos[i * 3 + 2] = s[i * 3 + 2];
    if (w < .01 && !bf) { if (U.expr0 != null) C3D_EXPR.forEach((_, e) => { const m = U.src.morph[U.expr0 + e]; m[i * 3] = m[i * 3 + 1] = m[i * 3 + 2] = 0; }); continue; }
    p.set(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]).applyMatrix4(bind);
    if (bf) { q.copy(bf(p)); if (q.x || q.y || q.z) { p.add(q); q.applyMatrix3(b3); fpos[i * 3] += q.x; fpos[i * 3 + 1] += q.y; fpos[i * 3 + 2] += q.z; } }
    if (w < .01) { if (U.expr0 != null) C3D_EXPR.forEach((_, e) => { const m = U.src.morph[U.expr0 + e]; m[i * 3] = m[i * 3 + 1] = m[i * 3 + 2] = 0; }); continue; }
    if (f) { q.copy(f(p)).multiplyScalar(w); p.add(q); q.applyMatrix3(b3); fpos[i * 3] += q.x; fpos[i * 3 + 1] += q.y; fpos[i * 3 + 2] += q.z; }
    const W = fb ? fb.weights(p) : null;
    if (U.expr0 != null && (F || fb)) C3D_EXPR.forEach((name, e) => { const m = U.src.morph[U.expr0 + e], dd = (fb ? fb.delta(name, p, W, dt) : c3dExprDelta(F, e, p)).multiplyScalar(w).applyMatrix3(b3);
      m[i * 3] = dd.x; m[i * 3 + 1] = dd.y; m[i * 3 + 2] = dd.z; }); }
  U.fkey = key; U.fpos = fpos; return fpos; }
/* the face rig's baker for the design's face values (one per values, shared by the character's meshes) */
function c3dFaceRigBaker(ch, f) { const key = JSON.stringify(ch.design.face || {}); if (ch.fbKey !== key) { ch.fbKey = key; ch.fb = rfFaceBaker(ch.faceRig, f); } return ch.fb; }
/* ---- the live face (studio preview + game): blinks on its own and reacts to the clip playing ---- */
const C3D_MOODS = [[/^(ko|knockdown)/, {Blink_L: 1, Blink_R: 1, Brow_Sad: .5}], [/^(hit_|stagger|impact)/, {Blink_L: .7, Blink_R: .7, Brow_Sad: .7, Mouth_Grit: .8}],
  [/^(attack_.*ultimate|ultimate(?!_hold))/, {Mouth_Open: 1, Brow_Angry: 1}], [/^(attack|parry|chain_attack|ultimate_hold)/, {Brow_Angry: .8, Mouth_Grit: .6}],
  [/^defend/, {Brow_Angry: .5, Mouth_Grit: .9}], [/^(dodge|switch_|transform)/, {Eyes_Wide: .4, Brow_Up: .3}]];
function c3dMood(clip) { const n = String(clip || '').split('@')[0]; for (const [re, look] of C3D_MOODS) if (re.test(n)) return look; return {}; }
/* the meshes with expression keys under root: [{o, i0}] (ink meshes share their body's influence list) */
function c3dFaceMeshes(root) { const out = []; root.traverse(o => { const d = o.isSkinnedMesh && !/_ink$/.test(o.name) && o.morphTargetDictionary;
  if (d && d.Blink_L != null) out.push({o, i0: d.Blink_L}); }); return out; }
/* one frame: look = {key: amount} (eased in), plus a blink every few seconds when blink is on. st = any object kept
   between frames. dt in seconds. */
function c3dFaceTick(st, list, look, dt, blink, rules) { if (!list.length) return; st.t = (st.t || 0) + dt; st.w = st.w || {};
  if (st.nb == null) st.nb = st.t + 1 + Math.random() * 3;
  let b = 0; if (blink !== false) { const k = (st.t - st.nb) / .16; if (k >= 1) st.nb = st.t + (Math.random() < .15 ? .25 : 2 + Math.random() * 4); else if (k > 0) b = Math.sin(Math.PI * k); }
  const e = Math.min(1, dt * 12);
  C3D_EXPR.forEach(n => { const want = look[n] || 0; st.w[n] = (st.w[n] || 0) + (want - (st.w[n] || 0)) * e; });
  const out = rules ? c3dFaceRules(st.w, b) : null;
  C3D_EXPR.forEach((n, i) => { const v = out ? out[n] : /^Blink/.test(n) ? Math.max(st.w[n], b) : st.w[n];
    list.forEach(m => { m.o.morphTargetInfluences[m.i0 + i] = v; }); }); }
/* Face override rules (Daniel 2026-12-15, rig layer 7; VRM 1.0 expression overrideBlink / overrideMouth, "blend"
   mode = scaled by 1 - the overriding weight). Game only, setting rigFace; off = the plain sum above.
   - one shape per group: in mouth / brow, the strongest key stays, the others fade by 1 - its weight, so a clip
     switch (attack grit -> ultimate open) never stacks two mouths into a torn one.
   - the idle blink is held off by wide eyes (fully) and an angry brow (half); a scripted blink (KO) is untouched
     and any blink closes wide eyes by its own amount. w = the eased weights, b = the idle blink (0..1). Returns {key: influence}. */
const C3D_FACE_GROUPS = [['Mouth_Open', 'Mouth_Grit', 'Mouth_Smile'], ['Brow_Angry', 'Brow_Sad', 'Brow_Up']];
const C3D_FACE_BLINK = {Eyes_Wide: 1, Brow_Angry: .5};
function c3dFaceRules(w, b) { const o = {}; C3D_EXPR.forEach(n => { o[n] = w[n] || 0; });
  C3D_FACE_GROUPS.forEach(g => { let top = g[0]; g.forEach(n => { if (o[n] > o[top]) top = n; });
    g.forEach(n => { if (n !== top) o[n] *= 1 - o[top]; }); });
  let hold = 0; for (const n in C3D_FACE_BLINK) hold = Math.max(hold, o[n] * C3D_FACE_BLINK[n]);
  const bl = b * (1 - hold); o.Blink_L = Math.max(o.Blink_L, bl); o.Blink_R = Math.max(o.Blink_R, bl);
  o.Eyes_Wide *= 1 - Math.max(o.Blink_L, o.Blink_R); return o; }

/* ================================================================== swing (hair + cloth) ======================== */
/* Swing bones (Daniel 2026-12-14, anime templates step 2): hair and cloth that hang (ponytails, long hair, skirts,
   coat tails) get chains of extra bones, made by the studio from the mesh itself. They are ADDED to the skeleton,
   never in place of a bone: the RIG_SPEC bones, their rest pose and every clip stay exactly as they were. How it works:
   - after each bake, the part's hanging vertices (those that follow a trunk bone: Head, Neck, Spine*, Hips, and hang
     below it) are cut into C3D_SW_SECTORS slices round that bone; each slice with enough vertices gets a chain of
     C3D_SW_SEGS bones from the hang line down to its lowest point, placed through the middle of the slice.
   - those vertices are re-weighted: (1 - s) x their own weights + s x the chain's, s = the part's Swing amount
     ramping in from the hang line. At rest the chain sits where the mesh was baked, so the rest shape is unchanged.
   - every frame (c3dSwingTick, studio + game) a spring per bone (verlet, like VRM spring bones) lets the chain lag,
     bounce and settle, pushed out of capsules round the head, neck, chest, hips and legs.
   The physics settings live on each chain's first bone (userData.c3dSwing), so a clone of the body (the game's
   glbClone) carries them. Bones are named Swing_<part>_<chain>_<n>. */
const C3D_SW_SECTORS = 8, C3D_SW_SEGS = 3;
const C3D_SW_TRUNK = ['Head', 'Neck', 'Spine2', 'Spine1', 'Spine', 'Hips'];
const C3D_SW_SLOTS = {hair: 1, skirt: 1};   // parts that swing unless told not to (the rest default to 0)
const C3D_SW_COLS = [['Head', ''], ['Neck', 'Head'], ['Spine2', 'Neck'], ['Spine1', 'Spine2'], ['Spine', 'Spine1'], ['Hips', ''],
  ['LeftUpLeg', 'LeftLeg'], ['RightUpLeg', 'RightLeg'], ['LeftLeg', 'LeftFoot'], ['RightLeg', 'RightFoot']];   // [bone, capsule end bone ('' = a ball round its flesh)]
/* swing amount + stiffness of a built mesh, from the design */
function c3dSwingOf(ch, m) { const d = ch.design;
  if (m.kind === 'part') { const c = d.parts[m.slot]; return c ? {amt: c.swing, stiff: c.stiff} : {amt: 0, stiff: .5}; }
  const bm = d.base_meshes[m.name] || {};
  return {amt: bm.swing != null ? bm.swing : !c3dIsSkin(ch, m) && /hair|skirt|cape|tail/i.test(m.name) ? 1 : 0, stiff: bm.stiff != null ? bm.stiff : .5}; }
/* the dominant bone of each vertex, by the mesh's OWN weights (index into its skeleton) */
function c3dTopBone(U, i) { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (U.src.sw[i * 4 + k] > w) { w = U.src.sw[i * 4 + k]; b = U.src.si[i * 4 + k]; } return b; }
const c3dMatScale = M => new THREE.Vector3().setFromMatrixColumn(M, 0).length() || 1;
/* capsules round the body (from the base body's baked flesh), in each bone's own frame: ch.swCols = [{b, a, c, r}] */
function c3dSwingCols(ch, W) { ch.swCols = []; ch.swHeadTop = null;
  const flesh = {};   // RIG_SPEC bone -> model-space points of the base's own still meshes (body, head, eyes) that follow it
  ch.meshes.forEach(m => { if (m.kind !== 'base' || c3dSwingOf(ch, m).amt > 0) return; const o = m.mesh, U = o.userData.c3d, P = o.geometry.attributes.position;
    const nm = o.skeleton.bones.map(b => rtCanon(rtRole(b).name));
    for (let i = 0; i < P.count; i++) { const k = nm[c3dTopBone(U, i)]; (flesh[k] = flesh[k] || []).push(new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix)); } });
  if (flesh.Head) ch.swHeadTop = Math.max(...flesh.Head.map(p => p.y));
  C3D_SW_COLS.forEach(([n, e]) => { const b = ch.bones[n], pts = flesh[n]; if (!b || !W.get(b) || !pts || pts.length < 8) return;
    let a = new THREE.Vector3().setFromMatrixPosition(W.get(b)), c = e && ch.bones[e] && W.get(ch.bones[e]) ? new THREE.Vector3().setFromMatrixPosition(W.get(ch.bones[e])) : null;
    if (!c) { a = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts.length); c = a.clone(); }
    const ds = pts.map(p => c3dSegDist(p, a, c)).sort((x, y) => x - y), r = ds[ds.length >> 1] * .9;
    const inv = W.get(b).clone().invert(), sc = c3dMatScale(W.get(b));
    ch.swCols.push({b, n, a, c, r, al: a.clone().applyMatrix4(inv), cl: c.clone().applyMatrix4(inv), rl: r / sc}); }); }
function c3dSegDist(p, a, c, out) { const ab = c.clone().sub(a), l2 = ab.lengthSq(); let t = l2 > 1e-12 ? p.clone().sub(a).dot(ab) / l2 : 0; t = Math.max(0, Math.min(1, t));
  const q = a.clone().addScaledVector(ab, t); if (out) out.copy(q); return p.distanceTo(q); }
/* chains for one mesh (after its bake): place / make the bones, re-weight, set their bind */
function c3dSwingBake(ch, m, W) {
  const o = m.mesh, U = o.userData.c3d, g = o.geometry, P = g.attributes.position, n = P.count, S = c3dSwingOf(ch, m);
  if (!(S.amt > 0) && !U.swb) return;
  const sk = o.skeleton, sw = g.attributes.skinWeight;
  const orig = () => { const a = g.attributes.skinIndex, b = g.attributes.skinWeight; a.array.set(U.src.si); b.array.set(U.src.sw); a.needsUpdate = b.needsUpdate = true; };
  // the anchor: the trunk bone most of the mesh follows
  const names = sk.bones.map((b, j) => j < U.n0 ? rtCanon(rtRole(b).name) : ''), cnt = {}, top = new Int32Array(n);
  for (let i = 0; i < n; i++) { top[i] = c3dTopBone(U, i); const nm = names[top[i]]; if (C3D_SW_TRUNK.indexOf(nm) >= 0) cnt[top[i]] = (cnt[top[i]] || 0) + 1; }
  let aj = -1; for (const j in cnt) if (aj < 0 || cnt[j] > cnt[aj]) aj = +j;
  const A = aj >= 0 ? sk.bones[aj] : null, WA = A && W.get(A);
  const off = () => { if (U.swb) { orig(); U.swb.chains.forEach(c => { c.bones[0].userData.c3dSwing = null; }); U.swb.live = 0; } };
  if (!(S.amt > 0) || !WA) { off(); return; }
  // the hang line: the bone's pivot (trunk), half way up the head (Head)
  const pv = new THREE.Vector3().setFromMatrixPosition(WA), MP = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix); MP[i * 3] = v.x; MP[i * 3 + 1] = v.y; MP[i * 3 + 2] = v.z; }
  let y0 = pv.y; if (names[aj] === 'Head') { const ht = ch.swHeadTop != null ? ch.swHeadTop : pv.y + .25; y0 = pv.y + .5 * Math.max(.05, ht - pv.y); }
  const cand = []; let ymin = Infinity; for (let i = 0; i < n; i++) if (top[i] === aj && MP[i * 3 + 1] < y0) { cand.push(i); ymin = Math.min(ymin, MP[i * 3 + 1]); }
  if (cand.length < 6 || y0 - ymin < .03) { off(); return; }
  const C = C3D_SW_SECTORS, N = C3D_SW_SEGS, step = Math.PI * 2 / C, ang = i => Math.atan2(MP[i * 3] - pv.x, MP[i * 3 + 2] - pv.z);
  const dA = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
  const owned = c => cand.filter(i => dA(ang(i), c * step) < step / 2);
  const live = c => { const own = owned(c); return own.length >= 4 && y0 - Math.min(...own.map(i => MP[i * 3 + 1])) >= .02; };
  if (!U.swb) { let any = false; for (let c = 0; c < C && !any; c++) any = live(c); if (!any) { off(); return; } }   // nothing hangs: no bones made
  // the bones (made once per mesh, placed again each bake)
  if (!U.swb) { const tag = String(m.kind === 'part' ? m.slot : m.name).replace(/\W+/g, ''), chains = [];
    for (let c = 0; c < C; c++) { const bones = []; let par = A;
      for (let k = 0; k < N; k++) { const b = new THREE.Bone(); b.name = 'Swing_' + tag + '_' + c + '_' + k; par.add(b); bones.push(b); par = b; }
      chains.push({bones, tail: new THREE.Vector3()}); }
    const all = sk.bones.slice(0, U.n0).concat(...chains.map(c => c.bones)), inv = sk.boneInverses.slice(0, U.n0).concat(...chains.map(c => c.bones.map(() => new THREE.Matrix4())));
    const nsk = new THREE.Skeleton(all, inv); o.bind(nsk, o.bindMatrix); U.ink.bind(nsk, o.bindMatrix); if (sk.dispose) sk.dispose();
    if (!(g.attributes.skinIndex.array instanceof Uint16Array)) g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(g.attributes.skinIndex.array), 4));
    U.swb = {A, chains}; }
  const swb = U.swb, base = U.n0, WAi = WA.clone().invert(), sc = c3dMatScale(WA), ramp = Math.max(.02, .35 * (y0 - ymin));
  // each slice: its own lowest point, joints through its middle
  swb.live = 0;
  swb.chains.forEach((ch2, c) => { const ca = c * step, own = owned(c);
    ch2.on = live(c); ch2.ymin = ch2.on ? Math.min(...own.map(i => MP[i * 3 + 1])) : y0;
    const J = []; let last = null;
    for (let k = 0; k <= N; k++) { const yk = y0 - k / N * (y0 - ch2.ymin), band = Math.max(.01, (y0 - ch2.ymin) / N * .6); let sx = 0, sz = 0, w = 0;
      own.forEach(i => { const dy = Math.abs(MP[i * 3 + 1] - yk); if (dy < band) { const q = 1 - dy / band; sx += MP[i * 3] * q; sz += MP[i * 3 + 2] * q; w += q; } });
      const p = w > 0 ? new THREE.Vector3(sx / w, yk, sz / w) : last ? new THREE.Vector3(last.x, yk, last.z) : new THREE.Vector3(pv.x + Math.sin(ca) * .05, yk, pv.z + Math.cos(ca) * .05);
      J.push(p); last = p; }
    ch2.J = J;
    // bones in the anchor's frame (no turn of their own at rest): first at joint 0, each next at the next joint
    const L = J.map(p => p.clone().applyMatrix4(WAi));
    ch2.bones.forEach((b, k) => { b.quaternion.set(0, 0, 0, 1); b.scale.set(1, 1, 1); b.position.copy(k ? L[k].clone().sub(L[k - 1]) : L[0]);
      const Wb = WA.clone().multiply(new THREE.Matrix4().makeTranslation(L[k].x, L[k].y, L[k].z)); o.skeleton.boneInverses[base + c * N + k].copy(Wb).invert(); });
    ch2.tail.copy(L[N]).sub(L[N - 1]);
    // physics settings on the first bone (cloned with the body)
    if (!ch2.on) { ch2.bones[0].userData.c3dSwing = null; return; }
    swb.live++;
    const cols = (ch.swCols || []).map(cl => { let dmin = Infinity; for (let k = 1; k <= N; k++) dmin = Math.min(dmin, c3dSegDist(J[k], cl.a, cl.c));
      const r = Math.min(cl.r, dmin * .95); return r > cl.r * .3 ? [cl.n, cl.al.x, cl.al.y, cl.al.z, cl.cl.x, cl.cl.y, cl.cl.z, r / c3dMatScale(W.get(cl.b))] : null; }).filter(Boolean);
    const st = S.stiff;
    ch2.bones[0].userData.c3dSwing = {names: ch2.bones.map(b => b.name), tail: ch2.tail.toArray(), k: .015 + .3 * st * st, drag: .08 + .14 * st, mpu: 1 / sc, cols}; });
  // weights: the slice's chain (two nearest slices blended), along the chain by height, mixed in by s
  const SI = g.attributes.skinIndex.array, SW = sw.array; orig();
  const tmp = [];
  cand.forEach(i => { const y = MP[i * 3 + 1], s = S.amt * c3dSmooth(0, ramp, y0 - y); if (s <= 0) return;
    const a = ang(i), ws = new Map();
    for (let c = 0; c < C; c++) { const ch2 = swb.chains[c]; if (!ch2.on) continue; const wa = 1 - dA(a, c * step) / step; if (wa <= 0) continue;
      const u = Math.max(0, Math.min(1, (y0 - y) / (y0 - ch2.ymin))) * N;
      for (let k = 0; k < N; k++) { const wk = Math.max(0, 1 - Math.abs(Math.max(.5, Math.min(N - .5, u)) - (k + .5))); if (wk > 0) ws.set(base + c * N + k, (ws.get(base + c * N + k) || 0) + wa * wk); } }
    let tot = 0; ws.forEach(x => { tot += x; }); if (tot <= 0) return;
    tmp.length = 0; for (let k = 0; k < 4; k++) if (SW[i * 4 + k] > 0) tmp.push([SI[i * 4 + k], SW[i * 4 + k] * (1 - s)]);
    ws.forEach((x, j) => tmp.push([j, x / tot * s]));
    tmp.sort((p, q) => q[1] - p[1]); let sum = 0; for (let k = 0; k < 4 && k < tmp.length; k++) sum += tmp[k][1];
    for (let k = 0; k < 4; k++) { const t = tmp[k]; SI[i * 4 + k] = t ? t[0] : 0; SW[i * 4 + k] = t ? t[1] / sum : 0; } });
  g.attributes.skinIndex.needsUpdate = true; sw.needsUpdate = true; }
const c3dSmooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/* take a mesh's chains off the skeleton (part taken off) */
function c3dSwingDrop(o) { const U = o.userData.c3d; if (!U || !U.swb) return; U.swb.chains.forEach(c => { const b = c.bones[0]; b.parent && b.parent.remove(b); }); U.swb = null; }
function c3dSwingRest(root) { root.traverse(o => { if (o.isBone && /^Swing_/.test(o.name)) { o.quaternion.set(0, 0, 0, 1); const J = o.userData.rfJig; if (J) { o.position.fromArray(J.lc); if (J.F) o.quaternion.fromArray(J.F); o.scale.set(1, 1, 1); } } }); }   // a swinging jiggle bone rests at its turn F
/* flesh jiggle (rigfit.js rfJiggleBake): the rig's jiggle joints with this character's overrides. Starts from the
   weights the swing bake left (it restores the mesh's own weights first); a mesh without swing is restored here */
function c3dJiggleBake(ch) { if (typeof rfJiggleBake !== 'function') return;
  const list = rfJigList(ch.jigRig, ch.design.jiggle); ch.jig = list;
  ch.meshes.forEach(m => { const o = m.mesh, U = o.userData.c3d, g = o.geometry; if (U.swb || !U.jg) return;
    g.attributes.skinIndex.array.set(U.src.si); g.attributes.skinWeight.array.set(U.src.sw); g.attributes.skinIndex.needsUpdate = g.attributes.skinWeight.needsUpdate = true; });
  if (!list.length && !ch.meshes.some(m => m.mesh.userData.c3d.jg)) return;
  ch.meshes.forEach(m => { const g = m.mesh.geometry; if (!(g.attributes.skinIndex.array instanceof Uint16Array)) g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(g.attributes.skinIndex.array), 4)); });
  ch.jigPts = rfJiggleBake(ch.meshes.map(m => m.mesh), list, n => ch.bones[n] || ch.model.getObjectByName(n));
  ch.meshes.forEach(m => { const o = m.mesh, U = o.userData.c3d; U.jg = list.length > 0; if (U.ink.skeleton !== o.skeleton) U.ink.bind(o.skeleton, o.bindMatrix); }); }

/* ---- runtime (studio + game): st = c3dSwingSetup(model) after each build / bake; c3dSwingTick(st, dt) every frame
   after the clip has posed the body. on = false puts every chain back at rest. ---- */
function c3dSwingSetup(root) { const by = {}, out = {chains: [], acc: 0, root}; root.traverse(o => { if (o.name) by[o.name] = o; });
  // a chain's bones are found UNDER its own first bone: a part with several meshes (VRoid hair) has a chain set per
  // mesh with the same names, and a whole-model name lookup sent every set to one mesh's bones (simulated 2-3 times a
  // step = jitter, the other meshes' hair never moved)
  root.traverse(o => { const d = o.isBone && o.userData.c3dSwing; if (!d) return; const bones = d.names.map((n, i) => i === 0 ? o : o.getObjectByName(n));
    if (bones.some(b => !b)) return;
    out.chains.push({bones, d, tail: new THREE.Vector3().fromArray(d.tail), cols: d.cols.map(c => ({b: by[c[0]], a: new THREE.Vector3(c[1], c[2], c[3]), c: new THREE.Vector3(c[4], c[5], c[6]), r: c[7]})).filter(c => c.b),
      pc: [], pp: [], head: null}); });
  out.jig = typeof rfJiggleSetup === 'function' ? rfJiggleSetup(root) : null;   // flesh jiggle bones (rigfit.js), ticked with the swing
  out.key = out.chains.map(c => c.bones[0].uuid + c.d.k).join(); return out; }
c3dSwingSetup.n = 0;
const C3D_SW_DT = 1 / 60, C3D_SW_MAX_DEG = 75;
/* follow (0..1, the game's Settings > Rig layers > Hair follows the body; tools pass none = 0): VRM-style "center"
   space. The share of the body's own travel and turning (the model root's move since the last tick) that the hair
   points ride along with, so a dash, a blink-short snap or a fast turn doesn't fling it to its limit; sway of the
   body inside the model (hips, chest, head) still swings it. 0 = world space, exactly as before. */
function c3dSwingTick(st, dt, on, follow) { if (!st) return;
  if (st.jig && (st.jig.list.length || (st.jig.flesh && st.jig.flesh.length))) rfJiggleTick(st.jig, dt, on, follow, st.kick);
  if (!st.chains.length) { st.kick = null; return; }
  if (on === false) { st.chains.forEach(c => { c.bones.forEach(b => b.quaternion.set(0, 0, 0, 1)); c.pc = []; c.pp = []; }); st.rm = null; return; }
  if (st.chains.some(c => !c.bones[0].parent)) st.chains = st.chains.filter(c => c.bones[0].parent);   // a part taken off since setup
  st.acc = Math.min(st.acc + Math.max(0, dt), C3D_SW_DT * 4); let steps = 0;
  st.root.updateMatrixWorld(true);
  if (follow > 0) { const T = C3D_SWT; if (st.rm && dt > 0) { T.m.copy(st.root.matrixWorld).multiply(T.m2.copy(st.rm).invert());
      st.chains.forEach(c => { for (let k = 0; k < c.pc.length; k++) { if (!c.pc[k]) continue;
        c.pc[k].lerp(T.t.copy(c.pc[k]).applyMatrix4(T.m), follow); c.pp[k].lerp(T.t.copy(c.pp[k]).applyMatrix4(T.m), follow); } }); }
    st.rm = (st.rm || new THREE.Matrix4()).copy(st.root.matrixWorld); } else st.rm = null;
  while (st.acc >= C3D_SW_DT) { st.acc -= C3D_SW_DT; steps++; st.chains.forEach(c => c3dSwingStep(c, C3D_SW_DT, st.kick)); st.kick = null; }
  if (!steps) st.chains.forEach(c => c3dSwingPose(c)); }
const C3D_SWT = {h: new THREE.Vector3(), r: new THREE.Vector3(), n: new THREE.Vector3(), q: new THREE.Vector3(), t: new THREE.Vector3(), a: new THREE.Vector3(), c: new THREE.Vector3(),
  m: new THREE.Matrix4(), m2: new THREE.Matrix4(), pq: new THREE.Quaternion(), qw: new THREE.Quaternion(), f: new THREE.Vector3(), to: new THREE.Vector3(), s: new THREE.Vector3()};
function c3dSwingStep(c, dt, kick) { const T = C3D_SWT, N = c.bones.length, d = c.d;
  const par0 = c.bones[0].parent, wpu = c3dMatScale(par0.matrixWorld) / (d.mpu || 1);   // world units per metre
  T.h.copy(c.bones[0].position).applyMatrix4(par0.matrixWorld);
  if (c.head && c.head.distanceTo(T.h) > wpu * .8) { c.pc = []; c.pp = []; }   // teleport / blink: start again at rest
  c.head = (c.head || new THREE.Vector3()).copy(T.h);
  for (let k = 0; k < N; k++) { const b = c.bones[k], par = b.parent;
    b.quaternion.set(0, 0, 0, 1); b.updateMatrix(); b.matrixWorld.multiplyMatrices(par.matrixWorld, b.matrix);
    const tl = k < N - 1 ? c.bones[k + 1].position : c.tail;
    T.h.setFromMatrixPosition(b.matrixWorld); T.r.copy(tl).applyMatrix4(b.matrixWorld);   // head + rest tail (world)
    const len = T.r.distanceTo(T.h); if (len < 1e-6) continue;
    if (!c.pc[k]) { c.pc[k] = T.r.clone(); c.pp[k] = T.r.clone(); }
    const pc = c.pc[k], pp = c.pp[k];
    T.n.copy(pc).sub(pp); const vmax = len * .5; if (T.n.length() > vmax) T.n.setLength(vmax);
    T.n.multiplyScalar(1 - d.drag).add(pc).addScaledVector(T.q.copy(T.r).sub(pc), d.k);
    T.n.y -= 9.8 * wpu * dt * dt * .5;
    if (kick) T.n.addScaledVector(kick, wpu * dt);
    T.n.sub(T.h).setLength(len).add(T.h);
    // never more than C3D_SW_MAX_DEG off its rest line (a fighter turning round in one frame would flip it)
    T.f.copy(T.r).sub(T.h).normalize(); T.to.copy(T.n).sub(T.h).normalize(); T.qw.setFromUnitVectors(T.f, T.to);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(T.qw.w))), lim = C3D_SW_MAX_DEG * Math.PI / 180;
    if (ang > lim) { T.qw.slerp(T.pq.identity(), 1 - lim / ang); T.n.copy(T.f).applyQuaternion(T.qw).multiplyScalar(len).add(T.h); }
    c.cols.forEach(cl => { T.a.copy(cl.a).applyMatrix4(cl.b.matrixWorld); T.c.copy(cl.c).applyMatrix4(cl.b.matrixWorld);
      const r = cl.r * c3dMatScale(cl.b.matrixWorld), dd = c3dSegDist(T.n, T.a, T.c, T.f);
      if (dd < r) { if (dd > 1e-9) T.n.sub(T.f).setLength(r).add(T.f); T.n.sub(T.h).setLength(len).add(T.h); } });
    pp.copy(pc); pc.copy(T.n);
    c3dSwingAim(b, T.r, T.n); } }
/* turn a swing bone (at rest: no turn of its own) so its rest tail points at p */
function c3dSwingAim(b, rest, p) { const T = C3D_SWT; T.h.setFromMatrixPosition(b.matrixWorld);
  T.f.copy(rest).sub(T.h).normalize(); T.to.copy(p).sub(T.h).normalize(); if (T.f.lengthSq() < .5 || T.to.lengthSq() < .5) return;
  T.qw.setFromUnitVectors(T.f, T.to); const ang = 2 * Math.acos(Math.min(1, Math.abs(T.qw.w))), lim = C3D_SW_MAX_DEG * Math.PI / 180;
  if (ang > lim) T.qw.slerp(T.pq.identity(), 1 - lim / ang);   // never past the limit, whatever pushed it
  b.parent.matrixWorld.decompose(T.a, T.pq, T.s);
  b.quaternion.copy(T.pq).invert().multiply(T.qw).multiply(T.pq); b.updateMatrix(); b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix); }
/* between physics steps: hold the last result on the freshly posed body */
function c3dSwingPose(c) { const T = C3D_SWT, N = c.bones.length;
  for (let k = 0; k < N; k++) { const b = c.bones[k]; if (!c.pc[k]) return; b.quaternion.set(0, 0, 0, 1); b.updateMatrix(); b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix);
    const tl = k < N - 1 ? c.bones[k + 1].position : c.tail; T.r.copy(tl).applyMatrix4(b.matrixWorld);
    T.h.setFromMatrixPosition(b.matrixWorld); T.n.copy(c.pc[k]).sub(T.h).setLength(T.r.distanceTo(T.h)).add(T.h); c3dSwingAim(b, T.r, T.n); } }
/* a push (world units per second) for the studio's Shake test */
function c3dSwingKick(st, v) { if (st) st.kick = v.clone(); }

/* ================================================================== shading (anime look) ======================== */
/* Anime shading (Daniel 2026-12-14, anime templates step 3; the body / rig came first, this is the look). Design
   `shade`: style 'game' = the game's own 3-step toon (as before), 'anime' = cel shading built on the same toon
   material: one clean light / shadow split (split, soft) into a COLOURED shadow (shadow: shadows take a hue instead
   of going grey), a rim light round the silhouette (rim, rim_col), a hard highlight band on hair (spec), faces kept
   bright (face: the head's skin lets less shadow in, like anime faces), and the outline's width / colour (ink_w,
   ink_col). Lights and meshes are untouched: only the materials change, so the game shows the same thing. The
   settings ride on each material's userData.c3dShade, so the game's material copies get them back (c3dShadeHook). */
const C3D_SHADE_PRESETS = {
  'Game toon': {style: 'game'},
  'Anime soft': {style: 'anime', shadow: '#a89cc4', split: .48, soft: .05, rim: .3, rim_col: '#ffffff', spec: .45, face: .65, ink_w: 1, ink_col: '#1d1626'},
  'Anime sharp': {style: 'anime', shadow: '#8a7aaa', split: .5, soft: .006, rim: .45, rim_col: '#ffffff', spec: .6, face: .55, ink_w: 1.2, ink_col: '#120d18'},
  'Anime warm': {style: 'anime', shadow: '#c79a90', split: .5, soft: .02, rim: .4, rim_col: '#ffe1c2', spec: .5, face: .7, ink_w: 1, ink_col: '#2a1612'},
  'Anime night': {style: 'anime', shadow: '#5d5c92', split: .54, soft: .015, rim: .6, rim_col: '#8fd3ff', spec: .55, face: .45, ink_w: 1.1, ink_col: '#0a0c1c'}};
const C3D_SHADE_DEF = Object.assign({}, C3D_SHADE_PRESETS['Anime sharp']);
function c3dShadeMerge(o) { const D = C3D_SHADE_DEF, s = o && typeof o === 'object' ? o : {style: 'game'};
  return {style: s.style === 'anime' ? 'anime' : 'game', shadow: c3dCol(s.shadow, D.shadow), split: c3dNum(s.split, D.split, .2, .8), soft: c3dNum(s.soft, D.soft, 0, .2),
    rim: c3dNum(s.rim, D.rim, 0, 1.5), rim_col: c3dCol(s.rim_col, D.rim_col), spec: c3dNum(s.spec, D.spec, 0, 1.5), face: c3dNum(s.face, D.face, 0, 1),
    ink_w: c3dNum(s.ink_w, D.ink_w, 0, 4), ink_col: c3dCol(s.ink_col, D.ink_col)}; }
/* the light -> shadow ramp as an RGB gradient (the toon shader reads it by N.L): shadow colour, one soft step, white */
const C3D_RAMPS = {};
function c3dRamp(sh) { const k = sh.shadow + sh.split + sh.soft; if (C3D_RAMPS[k]) return C3D_RAMPS[k];
  const n = 256, d = new Uint8Array(n * 4), c = new THREE.Color(sh.shadow), e = Math.max(.002, sh.soft);
  for (let i = 0; i < n; i++) { const t = i / (n - 1), v = c3dSmooth(sh.split - e, sh.split + e, t);
    d[i * 4] = 255 * (c.r + (1 - c.r) * v); d[i * 4 + 1] = 255 * (c.g + (1 - c.g) * v); d[i * 4 + 2] = 255 * (c.b + (1 - c.b) * v); d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return C3D_RAMPS[k] = t; }
/* (re)attach the anime shader edits to a toon material from its userData.c3dShade {rim, rim_col, spec, face} */
function c3dShadeHook(mat) { const s = mat.userData.c3dShade; if (!s) { mat.onBeforeCompile = function () {}; mat.customProgramCacheKey = () => ''; return; }
  const u = mat.userData.c3dU || (mat.userData.c3dU = {});
  Object.defineProperty(mat.userData, 'c3dU', {value: u, enumerable: false, configurable: true, writable: true});   // live uniforms: kept out of JSON copies
  u.c3dRim = u.c3dRim || {value: 0}; u.c3dRimCol = u.c3dRimCol || {value: new THREE.Color()}; u.c3dSpec = u.c3dSpec || {value: 0}; u.c3dFace = u.c3dFace || {value: 0};
  u.c3dRim.value = s.rim; u.c3dRimCol.value.set(s.rim_col); u.c3dSpec.value = s.spec; u.c3dFace.value = s.face;
  mat.customProgramCacheKey = () => 'c3dAnime';
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float c3dHw;\nvarying float vC3dHw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvC3dHw = c3dHw;');
    /* cel model: the key light (first directional light) decides light / shadow through the ramp, and the WHOLE
       light (key + ambient) is tinted by it, so the shadow keeps its colour instead of being washed grey by ambient */
    sh.fragmentShader = sh.fragmentShader.replace('#include <gradientmap_pars_fragment>',
      '#include <gradientmap_pars_fragment>\nuniform float c3dRim; uniform vec3 c3dRimCol; uniform float c3dSpec; uniform float c3dFace; varying float vC3dHw;')
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', [
      'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
      '#if NUM_DIR_LIGHTS > 0 && defined( USE_GRADIENTMAP )',
      '{ float dd = dot( normalize( normal ), directionalLights[ 0 ].direction );',
      '  vec3 rc = texture2D( gradientMap, vec2( dd * 0.5 + 0.5, 0.0 ) ).rgb; rc = mix( rc, vec3( 1.0 ), c3dFace * clamp( vC3dHw, 0.0, 1.0 ) );',
      '  outgoingLight = ( diffuseColor.rgb * directionalLights[ 0 ].color + reflectedLight.indirectDiffuse ) * rc + totalEmissiveRadiance; }',
      '#endif'].join('\n'))
      .replace('#include <tonemapping_fragment>', [
      '{ vec3 vv = normalize( vViewPosition ); vec3 nn = normalize( normal );',
      '  float edge = smoothstep( 0.58, 0.72, 1.0 - max( dot( nn, vv ), 0.0 ) );',
      '  gl_FragColor.rgb += c3dRimCol * c3dRim * edge * ( 0.35 + 0.65 * diffuseColor.rgb );',
      '  #if NUM_DIR_LIGHTS > 0',
      '  if ( c3dSpec > 0.0 ) { vec3 hh = normalize( directionalLights[ 0 ].direction + vv ); float sp = pow( max( dot( nn, hh ), 0.0 ), 24.0 );',
      '    gl_FragColor.rgb += c3dSpec * smoothstep( 0.42, 0.5, sp ) * mix( vec3( 1.0 ), diffuseColor.rgb + 0.4, 0.4 ); }',
      '  #endif',
      '}', '#include <tonemapping_fragment>'].join('\n')); };
  mat.needsUpdate = true; }
/* per-vertex face weight (head skin of the base's own meshes, not hair) for the "faces stay bright" setting */
function c3dFaceAttr(ch, m) { const o = m.mesh, g = o.geometry, n = g.attributes.position.count; if (g.attributes.c3dHw) return;
  const U = o.userData.c3d, own = m.kind === 'base' && !/hair/i.test(m.name) && U.hw, a = new Float32Array(n); if (own) a.set(U.hw);
  g.setAttribute('c3dHw', new THREE.BufferAttribute(a, 1)); }
/* apply the design's shading to every mesh (c3dLooks calls it) */
function c3dShade(ch) { const sh = ch.design.shade, anime = sh.style === 'anime', ramp = anime ? c3dRamp(sh) : null;
  const key = JSON.stringify(sh); const ink = new THREE.Color(anime ? sh.ink_col : 0x05070d), iw = .006 * (anime ? sh.ink_w : 1);
  ch.meshes.forEach(m => { const o = m.mesh, mat = o.material, U = o.userData.c3d; c3dFaceAttr(ch, m);
    U.ink.material.color.copy(ink); U.ink.material.userData.iw.value = iw;
    if (mat.userData.c3dShadeKey === key) return; mat.userData.c3dShadeKey = key;
    if (!mat.userData.grad0) Object.defineProperty(mat.userData, 'grad0', {value: mat.gradientMap || 'none', enumerable: false, configurable: true, writable: true});
    if (!anime) { delete mat.userData.c3dShade; mat.gradientMap = mat.userData.grad0 === 'none' ? null : mat.userData.grad0; c3dShadeHook(mat); return; }
    const hair = (m.kind === 'part' && m.slot === 'hair') || (m.kind === 'base' && /hair/i.test(m.name));
    mat.userData.c3dShade = {rim: sh.rim, rim_col: sh.rim_col, spec: hair ? sh.spec : 0, face: sh.face};
    mat.gradientMap = ramp; c3dShadeHook(mat); });
  if (ch.wmats) ch.wmats.ink.color.copy(ink);
  if (ch.accInk) { ch.accInk.color.copy(ink); ch.accInk.userData.iw.value = iw; } }

/* ================================================================== accessories ================================ */
/* Accessories on any bone (QoL 2, Daniel 2026-12-14): small rigid pieces pinned to a bone (earrings, horns, a halo, a
   pouch on the hip, a sword on the back ...). Each is a plain mesh under the bone, never skinned, so the rig and
   every clip are untouched: the piece simply rides the bone. Design `acc` = [{kind, bone, pos [m], rot [deg], scale,
   tint}]; pos / rot are in the CHARACTER's frame at rest (x = its left, y = up, z = front; rot 0 = upright), measured
   from the bone's joint, so "up" always means up whatever way the bone points. kind = a shape below or 'w:<weapon id>'
   (any Rig Forge 3D weapon model). */
const C3D_ACC_MAX = 16;
const C3D_ACC_SHAPES = {
  ball: ['Ball', () => new THREE.SphereGeometry(.04, 16, 12)],
  box: ['Box', () => new THREE.BoxGeometry(.07, .07, .07)],
  ring: ['Ring (earring, bangle)', () => new THREE.TorusGeometry(.035, .007, 8, 28)],
  halo: ['Halo', () => new THREE.TorusGeometry(.13, .008, 8, 48).rotateX(Math.PI / 2)],
  horn: ['Horn (curved)', () => { const g = new THREE.ConeGeometry(.025, .14, 12, 8); g.translate(0, .07, 0); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) - 2.2 * y * y); } g.computeVertexNormals(); return g; }],
  spike: ['Spike', () => new THREE.ConeGeometry(.015, .12, 8).translate(0, .06, 0)],
  cylinder: ['Cylinder (pouch, scroll)', () => new THREE.CylinderGeometry(.03, .03, .09, 14)],
  plate: ['Plate (badge, armour plate)', () => new THREE.BoxGeometry(.1, .1, .012)],
  ear: ['Pointed ear tip', () => { const g = new THREE.ConeGeometry(.02, .08, 8); g.scale(1, 1, .4); g.rotateZ(-1.1); return g; }],
  wing: ['Wing (flat blade)', () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(.12, .05, .25, .18); s.quadraticCurveTo(.15, .02, .22, -.04);
    s.quadraticCurveTo(.1, -.02, 0, 0); return new THREE.ExtrudeGeometry(s, {depth: .01, bevelEnabled: false}); }]};
function c3dAccDef(kind, bone) { return {kind: kind || 'ball', bone: bone || 'Head', pos: [0, .12, 0], rot: [0, 0, 0], scale: 1, tint: '#ffffff'}; }
function c3dAccMerge(list) { return (Array.isArray(list) ? list : []).slice(0, C3D_ACC_MAX).filter(a => a && typeof a.kind === 'string' && (C3D_ACC_SHAPES[a.kind] || /^w:\w+/.test(a.kind)))
  .map(a => ({kind: a.kind, bone: typeof a.bone === 'string' && a.bone ? a.bone : 'Head', pos: c3dVec(a.pos, 0, -1.5, 1.5), rot: c3dVec(a.rot, 0, -180, 180),
    scale: c3dNum(a.scale, 1, .05, 8), tint: c3dCol(a.tint, '#ffffff'), ...(c3dPalRole(a.pal) ? {pal: a.pal} : {})})); }
function c3dAccName(kind) { if (C3D_ACC_SHAPES[kind]) return C3D_ACC_SHAPES[kind][0]; const id = kind.slice(2);
  return (typeof pbwModel === 'function' ? pbwModel(id).name : id) + ' (weapon)'; }
/* bones an accessory can sit on: the body's first (RIG_SPEC order), then the rest (no swing bones) */
function c3dAccBones(ch) { const out = [], seen = new Set(); const put = b => { if (b && !seen.has(b.name) && !/^Swing_/.test(b.name)) { seen.add(b.name); out.push(b.name); } };
  C3D_SPEC_BODY.concat(['Weapon_R', 'Weapon_L']).forEach(n => put(ch.bones[n])); ch.model.traverse(o => { if (o.isBone) put(o); }); return out; }
/* (re)build the accessories on their bones; bones must be in their rest pose (c3dApply calls it) */
function c3dAccs(ch, sc) { const d = ch.design, model = ch.model, bf = c3dBodyField(ch);
  model.traverse(o => { if (o.userData.c3dAcc) o.userData.c3dAccOld = true; });
  const old = []; model.traverse(o => { if (o.userData.c3dAccOld) old.push(o); }); old.forEach(o => o.parent && o.parent.remove(o));
  if (!d.acc.length) return;
  if (!ch.accInk) { ch.accInk = new THREE.MeshToonMaterial({color: 0x05070d, side: THREE.BackSide}); const iw = {value: .006};
    Object.defineProperty(ch.accInk.userData, 'iw', {value: iw, enumerable: false});
    ch.accInk.onBeforeCompile = sh => { sh.uniforms.c3dInkW = iw; sh.vertexShader = 'uniform float c3dInkW;\n' + sh.vertexShader.replace('#include <project_vertex>', 'transformed += normalize(objectNormal) * c3dInkW;\n#include <project_vertex>'); }; }
  ch.accGeo = ch.accGeo || {};
  model.updateMatrixWorld(true); const mi = model.matrixWorld.clone().invert(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), K = new THREE.Vector3();
  const sh = d.shade, anime = sh.style === 'anime';
  d.acc.forEach((a, i) => { const bone = ch.bones[a.bone] || model.getObjectByName(a.bone); if (!bone) return;   // a bone this base lacks: left off
    mi.clone().multiply(bone.matrixWorld).decompose(P, Q, K); const k = K.x || 1, qi = Q.clone().invert();
    const g = new THREE.Group(); g.name = 'acc_' + i + '_' + a.kind; g.userData.c3dAcc = true; g.userData.accIndex = i;
    const off = new THREE.Vector3().fromArray(a.pos), s = sc && sc.get(bone);
    if (s && s.M) { const G = s.G || 1, R = new THREE.Matrix4().makeRotationFromQuaternion(Q);   // the offset grows with the bone (a badge stays on a broader chest), its own size by G below
      off.applyMatrix4(R.clone().invert()).applyMatrix4(s.M).applyMatrix4(R); }
    if (bf) off.add(bf(P.clone().add(off)));   // bust / glutes sliders move what sits on them
    g.position.copy(off).applyQuaternion(qi).divideScalar(k);
    g.quaternion.copy(qi).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(a.rot[0] * Math.PI / 180, a.rot[1] * Math.PI / 180, a.rot[2] * Math.PI / 180)));
    g.scale.setScalar(a.scale * (s ? s.G : 1) / k);
    const mat = new THREE.MeshToonMaterial({color: new THREE.Color(a.tint), gradientMap: anime ? c3dRamp(sh) : ch.grad});
    if (anime) { mat.userData.c3dShade = {rim: sh.rim, rim_col: sh.rim_col, spec: 0, face: 0}; c3dShadeHook(mat); }
    if (C3D_ACC_SHAPES[a.kind]) { const geo = ch.accGeo[a.kind] || (ch.accGeo[a.kind] = C3D_ACC_SHAPES[a.kind][1]());
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; const ink = new THREE.Mesh(geo, ch.accInk); ink.renderOrder = -1; ink.userData.c3dAccInk = true; g.add(m, ink); }
    else if (typeof pbwMeshInto === 'function') pbwMeshInto(g, {mesh: a.kind.slice(2), size: 1, bulk: 1, tint: a.tint, tint_pct: a.tint === '#ffffff' ? 0 : 70}, {blade: {gradientMap: mat.gradientMap}, ink: ch.accInk});
    bone.add(g); }); }
/* weapon models used as accessories, loaded before the first bake (so the game's copy of the body has them) */
async function c3dAccLoad(d) { if (typeof pbwMesh !== 'function') return; for (const a of d.acc || []) if (/^w:/.test(a.kind)) await new Promise(r => pbwMesh(a.kind.slice(2), r)); }

/* ---- measurements (m, at the character's height): what the Claude export reports ---- */
function c3dMeasure(ch) {
  c3dRestPose(ch); ch.root.updateMatrixWorld(true);
  const p = n => { const b = ch.bones[n]; return b ? b.getWorldPosition(new THREE.Vector3()) : null; }, dist = (a, b) => { const A = p(a), B = p(b); return A && B ? +A.distanceTo(B).toFixed(3) : null; };
  const base = ch.root.getWorldPosition(new THREE.Vector3()), r3 = v => v ? [+(v.x - base.x).toFixed(3), +(v.y - base.y).toFixed(3), +(v.z - base.z).toFixed(3)] : null;
  return {height: +ch.design.height.toFixed(3), hip_height: r3(p('Hips')) && r3(p('Hips'))[1], shoulder_width: dist('LeftArm', 'RightArm'),
    upper_arm_L: dist('LeftArm', 'LeftForeArm'), forearm_L: dist('LeftForeArm', 'LeftHand'), upper_arm_R: dist('RightArm', 'RightForeArm'), forearm_R: dist('RightForeArm', 'RightHand'),
    thigh_L: dist('LeftUpLeg', 'LeftLeg'), shin_L: dist('LeftLeg', 'LeftFoot'), thigh_R: dist('RightUpLeg', 'RightLeg'), shin_R: dist('RightLeg', 'RightFoot'),
    neck: dist('Neck', 'Head'), torso: dist('Hips', 'Neck'),
    anchors: {hip: r3(p('Hips')), chest: r3(p('Spine2')), neck: r3(p('Neck')), head: r3(p('Head')), shL: r3(p('LeftArm')), shR: r3(p('RightArm')),
      elL: r3(p('LeftForeArm')), elR: r3(p('RightForeArm')), haL: r3(p('LeftHand')), haR: r3(p('RightHand')), knL: r3(p('LeftLeg')), knR: r3(p('RightLeg')),
      ftL: r3(p('LeftFoot')), ftR: r3(p('RightFoot')), wtip: r3(p('WeaponTip_R')), wtip2: r3(p('WeaponTip_L'))}};}
/* rig check: the RIG_SPEC body bones this character has (by Mixamo name), weapon bones, mesh + bone counts */
const C3D_SPEC_BODY = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'].concat(...['Left', 'Right'].map(s => [s + 'Shoulder', s + 'Arm', s + 'ForeArm', s + 'Hand', s + 'UpLeg', s + 'Leg', s + 'Foot', s + 'ToeBase']));
function c3dRigCheck(ch) { let n = 0; ch.model.traverse(o => { if (o.isBone) n++; });
  const missing = C3D_SPEC_BODY.filter(k => !ch.bones[k]);
  let own = 0, based = 0; ch.model.traverse(o => { if (o.isBone && o.userData.rtOwn && !/^Swing_/.test(o.name)) { if (o.userData.rfAdded) based++; else own++; } });   // an original rig's own bones (retarget.js rtUseMap) / a rig base's added ones (rigfit.js)
  const tpl = ch.rigBase && typeof rfTpl === 'function' ? rfTpl(ch.rigBase) : null;
  return {bones: n, spec_found: C3D_SPEC_BODY.length - missing.length, spec_total: C3D_SPEC_BODY.length, missing, own_bones: own,
    rig_base: tpl ? tpl.label : 'model\'s own rig (no Rig Studio file)', rig_base_bones: based,
    weapon_bones: ['Weapon_R', 'WeaponTip_R', 'Weapon_L', 'WeaponTip_L'].filter(k => ch.bones[k]), meshes: ch.meshes.length,
    skinned_to_base: ch.meshes.every(m => m.mesh.skeleton.bones.every(b => ch.rest.has(b) || /^Swing_/.test(b.name))),
    swing: ch.meshes.filter(m => m.mesh.userData.c3d.swb && m.mesh.userData.c3d.swb.live).map(m => ({mesh: m.name, anchor: rtCanon(m.mesh.userData.c3d.swb.A.name), chains: m.mesh.userData.c3d.swb.live, bones_per_chain: C3D_SW_SEGS})),
    jiggle: (ch.jig || []).map(j => ({joint: j.n, amount: +j.amt.toFixed(2), stiffness: +j.stiff.toFixed(2), weight: +(j.weight || 0).toFixed(2), collision: +(j.col || 0).toFixed(2), threshold_cm: +(j.thr != null ? j.thr : 1).toFixed(1), spread_cm: j.spread != null ? j.spread : null, crease_stop: j.crease || 0, clean_up: j.floor || 0, coverage_corner_only: !!(j.cov && j.cov.corner), coverage_cm: j.cov && j.cov.some(x => x) ? Object.fromEntries(['up', 'down', 'left', 'right', 'front', 'back'].map((k, i) => [k, j.cov[i]]).filter(e => e[1])) : null})), jiggle_points: ch.jigPts || 0,
    swing_bones: (() => { let k = 0; ch.model.traverse(o => { if (o.isBone && /^Swing_/.test(o.name)) k++; }); return k; })(),
    face_shape_keys: ch.meshes.some(m => m.mesh.userData.c3d.expr0 != null) ? C3D_EXPR.slice() : [], face_meshes: ch.meshes.filter(m => m.mesh.userData.c3d.expr0 != null).map(m => m.name)};}

/* ================================================================== Claude export ============================= */
/* One Markdown file Claude reads in one go: what the character is, in words and tables first, then the full design
   JSON (the exact file the studio saves) and the rig / measurements as JSON, so nothing has to be guessed. */
function c3dClaudeMarkdown(ch, extra) {
  const d = ch.design, B = ch.base, mz = c3dMeasure(ch), rig = c3dRigCheck(ch), x = extra || {}, L = [];
  const src = k => C3D_SRC[k] ? C3D_SRC[k].name + ' (' + C3D_SRC[k].lic + ')' : 'unknown source';
  const pct = v => v === 1 ? '100 %' : Math.round(v * 100) + ' %';
  L.push('# Character: ' + d.name, '',
    '> Made in Character Studio 3D (Project Behavior V3) on ' + new Date().toISOString().slice(0, 10) + '. File format `pb_char3d` v' + C3D_VERSION + '.',
    '> This file describes the character completely: read the summary, then the JSON blocks at the end hold the exact values.', '');
  L.push('## Summary', '', '| | |', '|---|---|',
    '| Name | ' + d.name + ' |', '| Base body | ' + (B.name || d.base) + ' (`' + (B.file || d.base) + '`) |',
    '| Skin | ' + (d.skin || 'model default') + ', tint ' + d.skin_tint + ' |', '| Height | ' + d.height.toFixed(2) + ' m |',
    '| Parts worn | ' + (Object.keys(d.parts).length ? Object.keys(d.parts).map(s => s + ': ' + String(d.parts[s].file).split('/').pop().replace('.glb', '')).join(', ') : 'none') + ' |',
    '| Right hand | ' + c3dWeaponText(d.weapons.R) + ' |', '| Left hand | ' + c3dWeaponText(d.weapons.L) + ' |');
  if (x.game) L.push('| Game data | ' + x.game + ' |');
  L.push('');
  if (d.notes) L.push('## Designer notes', '', d.notes, '');
  L.push('## Body proportions', '', '100 % = the base body as modelled. Length sliders change bone lengths, thickness sliders the flesh round a bone, size sliders the bone and everything below it.', '',
    '| Group | Setting | Left / centre | Right |', '|---|---|---|---|');
  C3D_BODY.forEach(s => { const a = s.side ? d.body[s.k + '_L'] : d.body[s.k], b = s.side ? d.body[s.k + '_R'] : null;
    L.push('| ' + s.g + ' | ' + s.l + ' | ' + pct(a) + ' | ' + (b == null ? '' : pct(b)) + ' |'); });
  const fz = C3D_FACE.filter(f => d.face[f.k]);
  L.push('', '## Face', '', '0 = the base face as modelled, -1 .. 1 = the slider range (baked into the head mesh; no face bones).', '');
  if (fz.length) { L.push('| Group | Setting | Value |', '|---|---|---|'); fz.forEach(f => L.push('| ' + f.g + ' | ' + f.l + ' | ' + (+d.face[f.k]).toFixed(2) + ' |')); }
  else L.push('All face sliders at 0 (as modelled).');
  L.push('', 'Expression shape keys (glTF morph targets, RIG_SPEC names) on ' + (rig.face_meshes.join(', ') || 'no mesh') + ': ' + (rig.face_shape_keys.join(', ') || 'none') + '. In the game the face is live: it blinks on its own and takes the mood of the clip playing (attacks angry, ultimate shout, hits wince, KO eyes shut).');
  L.push('', '## Swing (hair and cloth)', '', 'Swing bones are ADDED to the skeleton (named `Swing_<part>_<chain>_<n>`, children of the trunk bone the part follows); the RIG_SPEC bones and clips are untouched. A spring per bone makes the hanging bits lag, bounce and settle, kept out of the head, chest, hips and legs. ' + (d.swing_on ? 'Swing is on.' : 'Swing is OFF for this character (the chains stay at rest).'), '');
  if (rig.swing.length) { L.push('| Mesh | Follows | Chains | Bones per chain |', '|---|---|---|---|'); rig.swing.forEach(w => L.push('| ' + w.mesh + ' | ' + w.anchor + ' | ' + w.chains + ' | ' + w.bones_per_chain + ' |')); }
  else L.push('Nothing on this character hangs far enough to swing.');
  L.push('', '## Flesh jiggle', '', rig.jiggle.length ? 'Joints the rig (Rig Studio 3D, rig.jiggle) makes jiggle: a bone `Swing_Jiggle_<joint>` is added under each, takes a share of that joint\'s skin weight (more on the outer flesh, less on the bone) and springs after the body moves. At rest it sits exactly on the joint, so the rest shape and clips are unchanged. ' + rig.jiggle_points + ' skin points jiggle. ' + (d.swing_on ? 'On (with the swing).' : 'OFF for this character (the swing switch is off).') : 'None (the rig has no jiggle joints).', '');
  if (rig.jiggle.length) { L.push('| Joint | Amount | Stiffness | Weight (gravity) | Collision | Threshold (cm) | Skin weight coverage (cm) |', '|---|---|---|---|---|---|---|'); rig.jiggle.forEach(j => L.push('| ' + j.joint + ' | ' + j.amount + ' | ' + j.stiffness + ' | ' + j.weight + ' | ' + (j.collision || 'off') + ' | ' + (j.collision ? j.threshold_cm : '-') + ' | ' + (j.coverage_cm ? Object.keys(j.coverage_cm).map(k => k + ' ' + (j.coverage_cm[k] > 0 ? '+' : '') + j.coverage_cm[k]).join(', ') : 'own weights') + (j.spread_cm != null ? ', spread limit ' + j.spread_cm + ' cm' : '') + (j.crease_stop ? ', crease stop ' + j.crease_stop : '') + (j.clean_up ? ', clean up ' + j.clean_up : '') + ' |')); }
  const sh = d.shade; L.push('', '## Look (shading)', '', sh.style === 'anime' ? 'Anime cel shading: shadow colour ' + sh.shadow + ', edge at ' + sh.split + ' (softness ' + sh.soft + '), rim light ' + sh.rim + ' ' + sh.rim_col + ', hair shine ' + sh.spec + ', bright face ' + sh.face + ', outline ' + sh.ink_w + 'x ' + sh.ink_col + '. Materials only: meshes, bones and lights are unchanged.' : 'The game\'s own 3-step toon shading.');
  L.push('', '## Accessories', '', d.acc.length ? 'Rigid pieces pinned to a bone (plain meshes under the bone, never skinned: they ride the bone, the rig is unchanged). Offset / turn are in the character\'s rest frame (x left, y up, z front) from the bone\'s joint.' : 'None.');
  if (d.acc.length) { L.push('', '| # | Piece | Bone | Offset (m) | Turn (deg) | Size | Colour |', '|---|---|---|---|---|---|---|');
    d.acc.forEach((a, i) => L.push('| ' + (i + 1) + ' | ' + c3dAccName(a.kind) + ' | ' + a.bone + ' | ' + a.pos.join(', ') + ' | ' + a.rot.join(', ') + ' | ' + a.scale + ' | ' + a.tint + ' |')); }
  L.push('', '## Measurements (rest pose, metres)', '', '| Measure | Value |', '|---|---|');
  ['height', 'hip_height', 'shoulder_width', 'torso', 'neck', 'upper_arm_L', 'forearm_L', 'upper_arm_R', 'forearm_R', 'thigh_L', 'shin_L', 'thigh_R', 'shin_R'].forEach(k => L.push('| ' + k + ' | ' + mz[k] + ' |'));
  L.push('', '## Parts', '', '| Slot | File | Tint | Fit | Offset (m) | Turn (deg) | Scale | Source |', '|---|---|---|---|---|---|---|---|');
  Object.keys(d.parts).forEach(s => { const p = d.parts[s], i = c3dPartInfo(p.file);
    L.push('| ' + s + ' | `' + p.file + '` | ' + p.tint + (p.dye ? ' (dye)' : '') + ' | ' + p.fit + ' | ' + p.pos.join(', ') + ' | ' + p.rot.join(', ') + ' | ' + p.scale + ' | ' + src(i.src) + ' |'); });
  const jn = Object.keys(d.bones || {}); if (jn.length) { L.push('', 'Joint edits (scale round that joint of the rig: G size, L length, T thickness):', ''); jn.forEach(n => L.push('- `' + n + '`: ' + Object.entries(d.bones[n]).map(([k, v]) => k + ' ' + v).join(', '))); }
  if (d.part_bodies && d.part_bodies.length) L.push('', 'Wardrobe parts carried onto this body by its rig from: ' + d.part_bodies.map(f => '`' + f + '`').join(', '));
  const bm = Object.keys(d.base_meshes); if (bm.length) { L.push('', 'Base meshes changed:', ''); bm.forEach(n => L.push('- `' + n + '`: ' + (d.base_meshes[n].on ? 'shown' : 'hidden') + ', tint ' + d.base_meshes[n].tint)); }
  if (ch.rig && Array.isArray(ch.rig.pieces_off) && ch.rig.pieces_off.length) L.push('', 'Base pieces hidden by default (the base\'s rig file, pieces_off): ' + ch.rig.pieces_off.map(n => '`' + n + '`' + (d.base_meshes[n] ? ' (this character: ' + (d.base_meshes[n].on ? 'shown' : 'hidden') + ')' : '')).join(', '));
  L.push('', '## Rig', '',
    '- Skeleton of the base body, unchanged in names and bone directions: ' + rig.bones + ' bones; RIG_SPEC body bones found ' + rig.spec_found + ' / ' + rig.spec_total + (rig.missing.length ? ' (missing: ' + rig.missing.join(', ') + ')' : '') + '.',
    '- Bone names are matched to RIG_SPEC (Mixamo) names by `v3/js/retarget.js` `rtCanon` (e.g. `upperarm_l` = `LeftArm`). Clips move this body through `rtClips`, the same code the game uses.',
    '- Weapon bones: ' + (rig.weapon_bones.join(', ') || 'none') + '. Every part is skinned to the base skeleton: ' + (rig.skinned_to_base ? 'yes' : 'NO') + '.',
    '- Body sliders are baked into the meshes and the rest skeleton (bone lengths only, no bone scale), so animation drives the body exactly like the unedited base.',
    '- Face sliders are baked into the rest mesh of every head-skinned mesh (no bone added or moved). RIG_SPEC face bones (Jaw, LeftEye, RightEye) are not added; the face uses shape keys only.',
    '- Swing bones: ' + rig.swing_bones + ' (added after the bake, see Swing). Every RIG_SPEC bone keeps its rest pose; the swing bones are never keyed by a clip.',
    '- Bones carry their RIG_SPEC names in the built character (the base file\'s own names are kept in each bone\'s userData.srcName).',
    '- Original rig: ' + (rig.own_bones ? rig.own_bones + ' bones of the model\'s own skeleton are kept (hair / cloth / twist / face bones, listed in the base file\'s scene extras `pb_bone_map` for the humanoid ones); they follow their parent bone in every clip and can be moved / turned in Rig Studio 3D.' : 'none (game bones only).'),
    '- In the game: a fighter whose folder holds `<folder>.char3d.json` wears this body (built by v3/js/char3d.js at load, clips retargeted onto it).', '');
  L.push('## Credits', '', '- Base: ' + src(B.src));
  const used = new Set(Object.values(d.parts).map(p => c3dPartInfo(p.file).src)); used.forEach(k => { if (k && k !== B.src) L.push('- Parts: ' + src(k)); });
  if (d.weapons.R || d.weapons.L) L.push('- Weapons: ' + src('weapons'));
  L.push('', '## Design file (JSON, exactly what `' + d.name + '.char3d.json` holds)', '', '```json', JSON.stringify(d, null, 2), '```', '',
    '## Rig and measurements (JSON)', '', '```json', JSON.stringify({rig, measurements: mz}, null, 2), '```', '');
  if (x.actions) L.push('## Actions (from the character\'s FX Studio file)', '', x.actions, '');
  return L.join('\n');}
function c3dWeaponText(w) { if (!w || w.on === false) return 'empty';
  if (w.shape === 'mesh') { const m = typeof pbwModel === 'function' ? pbwModel(w.mesh) : {name: w.mesh}; return m.name + ' (`' + w.mesh + '`)'; }
  return w.shape || 'weapon'; }

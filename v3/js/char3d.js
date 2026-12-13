'use strict';
/* Character Studio 3D runtime (V3, Daniel 2026-12-13). ONE copy, shared by the studio (v3/tools/charstudio3d.html) and,
   later, the game / Rig Forge 3D / FX Studio 3D: it builds a character from a design file
   characters/<name>/<name>.char3d.json (format pb_char3d) out of the CC0 base bodies, outfit parts, hair and weapons in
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
const C3D_SRC = {
  ubc: {name: 'Quaternius, Universal Base Characters [Standard]', lic: 'CC0 1.0', url: 'https://quaternius.itch.io/universal-base-characters'},
  outfits: {name: 'Quaternius, Modular Character Outfits - Fantasy [Standard]', lic: 'CC0 1.0', url: 'https://quaternius.itch.io/modular-character-outfits-fantasy'},
  ual: {name: 'Quaternius, Universal Animation Library 1 + 2 (Standard) + Mesh2Motion', lic: 'CC0 1.0', url: 'https://quaternius.itch.io'},
  weapons: {name: 'see characters/weapons3d/CREDITS.md (KayKit, Poly Haven, Quaternius, OpenGameArt: CC0)', lic: 'CC0 1.0 (keyblades: CC-BY-4.0)', url: ''}};
const C3D_BASES = [
  {id: 'ubc_male', name: 'Base male', file: 'bases/quaternius_ubc/Superhero_Male.glb', src: 'ubc', sex: 'male',
   skins: [{id: 'light', name: 'Light', file: 'bases/quaternius_ubc/skins/T_Superhero_Male_Light.jpg'},
           {id: 'dark', name: 'Dark', file: 'bases/quaternius_ubc/skins/T_Superhero_Male_Dark.jpg'}]},
  {id: 'ubc_female', name: 'Base female', file: 'bases/quaternius_ubc/Superhero_Female.glb', src: 'ubc', sex: 'female',
   skins: [{id: 'light', name: 'Light', file: 'bases/quaternius_ubc/skins/T_Superhero_Female_Light.jpg'},
           {id: 'dark', name: 'Dark', file: 'bases/quaternius_ubc/skins/T_Superhero_Female_Dark.jpg'}]},
  {id: 'ual', name: 'Game body (mannequin)', file: 'ual_swordsman/ual_swordsman.glb', src: 'ual', sex: '', skins: []}];
/* part slots, in the order they are listed. One part per slot. */
const C3D_SLOTS = [
  ['hair', 'Hair'], ['eyebrows', 'Eyebrows'], ['beard', 'Beard'], ['head', 'Headwear'], ['shoulders', 'Shoulders'],
  ['torso', 'Torso'], ['belt', 'Belt'], ['arms', 'Arms'], ['bracers', 'Bracers'], ['legs', 'Legs'], ['knees', 'Knee pads'], ['feet', 'Feet']];
/* file name -> slot (first match wins) */
const C3D_SLOT_RULES = [[/hair_beard/i, 'beard'], [/^hair_/i, 'hair'], [/^eyebrows_/i, 'eyebrows'], [/_head_/i, 'head'],
  [/_acc_pauldron/i, 'shoulders'], [/_body_belt/i, 'belt'], [/_body/i, 'torso'], [/_arms_bracer/i, 'bracers'], [/_arms/i, 'arms'],
  [/_feet_kneepad/i, 'knees'], [/_feet/i, 'feet'], [/_legs/i, 'legs']];
const C3D_PART_FILES = ['quaternius_ubc/Hair_Long.glb', 'quaternius_ubc/Hair_Buns.glb', 'quaternius_ubc/Hair_SimpleParted.glb',
  'quaternius_ubc/Hair_Buzzed.glb', 'quaternius_ubc/Hair_BuzzedFemale.glb', 'quaternius_ubc/Hair_Beard.glb',
  'quaternius_ubc/Eyebrows_Regular.glb', 'quaternius_ubc/Eyebrows_Female.glb'].concat(
  ['Male_Ranger_Head_Hood', 'Female_Ranger_Head_Hood', 'Male_Ranger_Acc_Pauldron', 'Female_Ranger_Acc_Pauldrons',
   'Male_Ranger_Body', 'Female_Ranger_Body', 'Male_Peasant_Body', 'Female_Peasant_Body', 'Male_Ranger_Body_Belts',
   'Female_Ranger_Body_Belts', 'Male_Ranger_Arms', 'Female_Ranger_Arms', 'Male_Peasant_Arms', 'Female_Peasant_Arms',
   'Male_Ranger_Arms_Bracer', 'Female_Ranger_Arms_Bracer', 'Male_Ranger_Legs', 'Female_Ranger_Legs', 'Male_Peasant_Legs',
   'Female_Peasant_Legs', 'Male_Ranger_Feet_KneePads', 'Female_Ranger_Feet_Kneepads', 'Male_Ranger_Feet_Boots',
   'Female_Ranger_Feet_Boots', 'Male_Peasant_Feet', 'Female_Peasant_Feet'].map(n => 'quaternius_outfits/parts/' + n + '.glb')).map(f => 'bases/' + f);
function c3dPartInfo(file) {
  const base = String(file).split('/').pop().replace(/\.glb$/i, ''), rule = C3D_SLOT_RULES.find(r => r[0].test(base));
  const name = base.replace(/^(Male|Female)_/, (m, s) => s + ' ').replace(/^Hair_|^Eyebrows_/, '').replace(/_/g, ' ').replace(/\bAcc\b /, '');
  return {file, id: base, slot: rule ? rule[1] : 'torso', name, sex: /^female/i.test(base) ? 'female' : /^male/i.test(base) ? 'male' : '',
    src: /quaternius_outfits/.test(file) ? 'outfits' : /quaternius_ubc/.test(file) ? 'ubc' : ''};}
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
  {k: 'bulk', g: 'Overall', l: 'Build (thin .. heavy)', how: 'T', bones: ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'SShoulder', 'SArm', 'SForeArm', 'SUpLeg', 'SLeg'], min: .7, max: 1.5},
  {k: 'head', g: 'Head & neck', l: 'Head size', how: 'G', bones: ['Head'], min: .6, max: 1.6},
  {k: 'neck_len', g: 'Head & neck', l: 'Neck length', how: 'L', bones: ['Neck'], min: .3, max: 2.2},
  {k: 'neck_thick', g: 'Head & neck', l: 'Neck thickness', how: 'T', bones: ['Neck'], min: .6, max: 1.8},
  {k: 'torso_len', g: 'Torso', l: 'Torso length', how: 'L', bones: ['Spine', 'Spine1', 'Spine2'], min: .6, max: 1.5},
  {k: 'chest', g: 'Torso', l: 'Chest', how: 'T', bones: ['Spine2'], min: .7, max: 1.6},
  {k: 'waist', g: 'Torso', l: 'Waist', how: 'T', bones: ['Spine', 'Spine1'], min: .6, max: 1.7},
  {k: 'hips', g: 'Torso', l: 'Hips', how: 'T', bones: ['Hips'], min: .7, max: 1.6},
  {k: 'shoulders', g: 'Torso', l: 'Shoulder width', how: 'L', bones: ['SShoulder'], min: .5, max: 1.8, side: 1},
  {k: 'upper_arm_len', g: 'Arms', l: 'Upper arm length', how: 'L', bones: ['SArm'], min: .6, max: 1.6, side: 1},
  {k: 'upper_arm_thick', g: 'Arms', l: 'Upper arm thickness', how: 'T', bones: ['SArm'], min: .6, max: 1.9, side: 1},
  {k: 'forearm_len', g: 'Arms', l: 'Forearm length', how: 'L', bones: ['SForeArm'], min: .6, max: 1.6, side: 1},
  {k: 'forearm_thick', g: 'Arms', l: 'Forearm thickness', how: 'T', bones: ['SForeArm'], min: .6, max: 1.9, side: 1},
  {k: 'hand', g: 'Arms', l: 'Hand size', how: 'G', bones: ['SHand'], min: .6, max: 1.8, side: 1},
  {k: 'thigh_len', g: 'Legs', l: 'Thigh length', how: 'L', bones: ['SUpLeg'], min: .6, max: 1.6, side: 1},
  {k: 'thigh_thick', g: 'Legs', l: 'Thigh thickness', how: 'T', bones: ['SUpLeg'], min: .6, max: 1.8, side: 1},
  {k: 'shin_len', g: 'Legs', l: 'Shin length', how: 'L', bones: ['SLeg'], min: .6, max: 1.6, side: 1},
  {k: 'shin_thick', g: 'Legs', l: 'Shin thickness', how: 'T', bones: ['SLeg'], min: .6, max: 1.8, side: 1},
  {k: 'foot', g: 'Legs', l: 'Foot size', how: 'G', bones: ['SFoot'], min: .6, max: 1.6, side: 1}];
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
  'Brawler': {bulk: 1.15, chest: 1.25, shoulders: 1.25, upper_arm_thick: 1.35, forearm_thick: 1.4, hand: 1.2, neck_thick: 1.4, head: .9}};

/* ---- the design file ---- */
function c3dDefault() {
  const body = {}; c3dBodyKeys().forEach(k => { body[k] = 1; });
  return {format: C3D_FORMAT, version: C3D_VERSION, name: 'new_character', base: 'ubc_male', skin: 'light', skin_tint: '#ffffff',
    height: 1.8, body, hide_skin: true, base_meshes: {}, parts: {hair: c3dPartDef('bases/quaternius_ubc/Hair_SimpleParted.glb')},
    weapons: {R: false, L: false}, grip: {R: c3dGripDef(), L: c3dGripDef()}, notes: ''};}
function c3dPartDef(file) { return {file, tint: '#ffffff', fit: 0, pos: [0, 0, 0], rot: [0, 0, 0], scale: 1}; }
function c3dGripDef() { return {pos: [0, 0, 0], rot: [0, 0, 0]}; }
const c3dNum = (v, d, lo, hi) => { v = +v; if (!isFinite(v)) v = d; return Math.max(lo, Math.min(hi, v)); };
const c3dCol = (v, d) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d;
const c3dVec = (v, d, lo, hi) => [0, 1, 2].map(i => c3dNum(v && v[i], d, lo, hi));
/* any input -> a clean design (missing / bad values = defaults; unknown keys dropped) */
function c3dMerge(j) {
  const D = c3dDefault(), o = j && typeof j === 'object' ? j : {};
  const out = {format: C3D_FORMAT, version: C3D_VERSION, name: String(o.name || D.name).replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '_') || D.name,
    base: typeof o.base === 'string' && o.base ? o.base : D.base, skin: typeof o.skin === 'string' ? o.skin : D.skin,
    skin_tint: c3dCol(o.skin_tint, D.skin_tint), height: c3dNum(o.height, D.height, .5, 4), body: {}, hide_skin: o.hide_skin !== false, base_meshes: {}, parts: {},
    weapons: {R: false, L: false}, grip: {}, notes: typeof o.notes === 'string' ? o.notes : ''};
  /* the files the base + skin come from, written into the file too, so a reader (build_kits.py packs them for the
     game) needs no copy of the catalogue */
  const B = c3dBase(out.base); out.base_file = B ? B.file : String(o.base_file || out.base);
  const sk = B && B.skins.find(x => x.id === out.skin); out.skin_file = sk ? sk.file : '';
  const b = o.body || {};
  C3D_BODY.forEach(s => { const keys = s.side ? [s.k + '_L', s.k + '_R'] : [s.k];
    keys.forEach(k => { out.body[k] = c3dNum(b[k] != null ? b[k] : b[s.k], 1, .2, 3); }); });
  const bm = o.base_meshes || {};
  for (const n in bm) { const m = bm[n] || {}; out.base_meshes[n] = {on: m.on !== false, tint: c3dCol(m.tint, '#ffffff')}; }
  const P = o.parts && typeof o.parts === 'object' ? o.parts : D.parts;
  C3D_SLOTS.forEach(([slot]) => { const p = P[slot]; if (!p || typeof p.file !== 'string') return;
    out.parts[slot] = {file: p.file, tint: c3dCol(p.tint, '#ffffff'), fit: c3dNum(p.fit, 0, 0, 1),
      pos: c3dVec(p.pos, 0, -1, 1), rot: c3dVec(p.rot, 0, -180, 180), scale: c3dNum(p.scale, 1, .2, 3)}; });
  ['R', 'L'].forEach(s => { const w = o.weapons && o.weapons[s]; out.weapons[s] = w && typeof w === 'object' ? JSON.parse(JSON.stringify(w)) : false;
    const g = o.grip && o.grip[s] || {}; out.grip[s] = {pos: c3dVec(g.pos, 0, -.3, .3), rot: c3dVec(g.rot, 0, -180, 180)}; });
  return out;}
function c3dBase(id) { return C3D_BASES.find(b => b.id === id) || null; }

/* ================================================================== building ================================== */
/* load(path) -> Promise<ArrayBuffer | null>; the studio reads the picked folder, the game will read its pack */
function c3dParse(buf) { return new Promise((res, rej) => new THREE.GLTFLoader().parse(buf, '', res, rej)); }
const C3D_TPL = {};   // path -> Promise<gltf> (each file parsed once; built characters clone what they need)
function c3dGltf(load, path) { if (!C3D_TPL[path]) C3D_TPL[path] = load(path).then(b => { if (!b) throw new Error('missing ' + path); return c3dParse(b); });
  C3D_TPL[path].catch(() => { delete C3D_TPL[path]; }); return C3D_TPL[path]; }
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
  ink.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', 'transformed += normalize(objectNormal) * 0.006;\n#include <project_vertex>'); };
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
    morph: (g.morphAttributes.position || []).map(a => Float32Array.from(a.array)), morphN: (g.morphAttributes.normal || []).map(a => Float32Array.from(a.array))};
  const sk = mesh.skeleton, map = sk.bones.map(b => bones[b.name] || bones[rtCanon(b.name)] || null);
  if (map.some(b => !b)) return null;   // made for another skeleton
  const inv0 = sk.boneInverses.map(m => m.clone());
  const out = new THREE.SkinnedMesh(g, null); out.name = mesh.name;
  const M = c3dMaterials(mesh, grad); out.material = M.mat; out.frustumCulled = false;
  out.bind(new THREE.Skeleton(map, inv0.map(m => m.clone())), mesh.bindMatrix.clone());
  if (mesh.morphTargetInfluences) { out.morphTargetDictionary = mesh.morphTargetDictionary; out.morphTargetInfluences = mesh.morphTargetInfluences.slice(); }
  const ink = new THREE.SkinnedMesh(g, M.ink); ink.name = mesh.name + '_ink'; ink.frustumCulled = false; ink.bind(out.skeleton, out.bindMatrix);
  if (out.morphTargetInfluences) { ink.morphTargetDictionary = out.morphTargetDictionary; ink.morphTargetInfluences = out.morphTargetInfluences; }
  out.userData.c3d = Object.assign({src, inv0, ink}, info || {});
  return out;}

/* Build a character. Returns {root (Group: add to the scene), model (the base body scene: bones + meshes; give it to
   AnimationMixer / rtClips), bones (name -> bone, real + canonical names), meshes: [{mesh, kind: 'base' | 'part', slot,
   name}], design, problems: [text]}. Nothing is baked yet: call c3dApply(ch) (the studio calls it after each change). */
async function c3dBuild(design, load, grad) {
  const d = c3dMerge(design), B = c3dBase(d.base) || {id: d.base, file: d.base_file, name: d.base, skins: []}, problems = [];
  const gl = await c3dGltf(load, B.file);
  const model = c3dClone(gl.scene); model.name = 'c3d_body';
  /* bones take their RIG_SPEC (Mixamo) names (upperarm_l -> LeftArm ...), so every V3 system that looks a bone up by
     name (anchors, weapons, root motion, ground check) finds it. Only the NAME changes: the bones, their rest pose and
     every skin weight stay exactly as modelled. */
  model.traverse(o => { if (!o.isBone) return; const c = rtCanon(o.name); if (c !== o.name && !model.getObjectByName(c)) { o.userData.srcName = o.name; o.name = c; } });
  const root = new THREE.Group(); root.name = 'c3d_' + d.name; root.add(model);
  const ch = {root, model, design: d, base: B, bones: {}, meshes: [], problems, grad, rest: new Map(), load};
  model.updateMatrixWorld(true);
  model.traverse(o => { if (o.isBone) { ch.bones[o.name] = o; const c = rtCanon(o.name); if (!ch.bones[c]) ch.bones[c] = o;
    if (o.userData.srcName && !ch.bones[o.userData.srcName]) ch.bones[o.userData.srcName] = o;
    ch.rest.set(o, {p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone()}); } });
  // the base's own meshes (body, eyes, brows ...)
  const own = []; model.traverse(o => { if (o.isSkinnedMesh) own.push(o); });
  own.forEach(o => { const w = c3dWrap(o, ch.bones, grad, {kind: 'base', name: o.name}), par = o.parent; par.remove(o);
    if (w) { par.add(w); ch.meshes.push({mesh: w, kind: 'base', name: o.name}); } else problems.push('base mesh ' + o.name + ' has bones outside its skeleton'); });
  ch.feet0 = c3dFeetY(ch);
  c3dWeaponBones(ch);
  await c3dSetSkin(ch, d.skin);
  for (const slot in d.parts) { try { await c3dSetPart(ch, slot, d.parts[slot]); } catch (e) { problems.push(slot + ': ' + e.message); } }
  c3dApply(ch);
  return ch;}
/* the base's body mesh = the one with the most vertices */
function c3dSkinMesh(ch) { let best = null; ch.meshes.forEach(m => { if (m.kind === 'base' && (!best || m.mesh.geometry.attributes.position.count > best.mesh.geometry.attributes.position.count)) best = m; }); return best; }
async function c3dSetSkin(ch, id) { const s = (ch.base.skins || []).find(x => x.id === id), body = c3dSkinMesh(ch); ch.design.skin = s ? s.id : ''; ch.design.skin_file = s ? s.file : '';
  if (!body) return; const mat = body.mesh.material; if (!mat.userData.map0) mat.userData.map0 = mat.map || 'none';
  let tex = mat.userData.map0 === 'none' ? null : mat.userData.map0;
  if (s) { try { tex = await c3dTexture(ch.load, s.file); } catch (e) { ch.problems.push('skin: ' + e.message); } }
  mat.map = tex; mat.needsUpdate = true;}
/* put a part on (cfg = {file, tint, fit, pos, rot, scale}) or take it off (cfg null) */
async function c3dSetPart(ch, slot, cfg) {
  const old = ch.meshes.filter(m => m.kind === 'part' && m.slot === slot);
  old.forEach(m => { const o = m.mesh; o.parent && o.parent.remove(o); const ink = o.userData.c3d.ink; ink.parent && ink.parent.remove(ink); });
  ch.meshes = ch.meshes.filter(m => old.indexOf(m) < 0);
  if (!cfg) { delete ch.design.parts[slot]; return true; }
  const gl = await c3dGltf(ch.load, cfg.file), found = [];
  gl.scene.updateMatrixWorld(true); gl.scene.traverse(o => { if (o.isSkinnedMesh) found.push(o); });
  const host = c3dSkinMesh(ch); const parent = host ? host.mesh.parent : ch.model;
  let n = 0; found.forEach(o => { const w = c3dWrap(o, ch.bones, ch.grad, {kind: 'part', slot, name: o.name});
    if (!w) return; parent.add(w); ch.meshes.push({mesh: w, kind: 'part', slot, name: o.name}); n++; });
  if (!n) throw new Error(String(cfg.file).split('/').pop() + ' is made for another skeleton (bones do not match this base)');
  ch.design.parts[slot] = cfg; return true;}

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
/* per bone: {L, T, G} from the design (G already multiplied down the chain) */
function c3dBoneScales(ch) {
  const d = ch.design, out = new Map(), want = {};
  const put = (name, how, v) => { const b = ch.bones[name]; if (!b) return; const o = want[b.uuid] || (want[b.uuid] = {b, L: 1, T: 1, G: 1}); o[how] *= v; };
  C3D_BODY.forEach(s => { const sides = s.side ? ['Left', 'Right'] : ['']; sides.forEach(side => {
    const v = d.body[s.side ? s.k + (side === 'Left' ? '_L' : '_R') : s.k]; if (v == null || v === 1) return;
    s.bones.forEach(n => { if (n[0] === 'S' && /^S[A-Z]/.test(n)) { if (s.side) put(side + n.slice(1), s.how, v); else { put('Left' + n.slice(1), s.how, v); put('Right' + n.slice(1), s.how, v); } }
      else put(n, s.how, v); }); }); });
  const walk = (o, gAcc) => { if (o.isBone) { const w = want[o.uuid], g = gAcc * (w ? w.G : 1);
      out.set(o, {L: (w ? w.L : 1) * g, T: (w ? w.T : 1) * g, G: g}); gAcc = g; }
    o.children.forEach(c => walk(c, gAcc)); };
  walk(ch.model, 1); return out;}
/* the bone's length axis in its own frame (towards its main child, RIG_SPEC chain), null = leaf */
function c3dAxis(ch, bone) { if (bone.userData.c3dAx !== undefined) return bone.userData.c3dAx;
  const c = rtCanon(bone.name), pair = RT_CHAIN.find(p => p[0] === c); let child = pair && ch.bones[pair[1]];
  if (!child || child.parent !== bone) child = bone.children.filter(x => x.isBone && !/^Weapon/.test(x.name)).sort((a, b) => b.position.length() - a.position.length())[0];
  const r = child && ch.rest.get(child); const ax = r && r.p.lengthSq() > 1e-12 ? r.p.clone().normalize() : null;
  bone.userData.c3dAx = ax; return ax;}
/* 3x3 scale in a bone's frame: L along its axis, T across it */
function c3dScaleMat(ax, L, T) { const m = new THREE.Matrix4();
  if (!ax) return m.makeScale(T, T, T);
  const x = ax.x, y = ax.y, z = ax.z, k = L - T;
  m.set(T + k * x * x, k * x * y, k * x * z, 0, k * y * x, T + k * y * y, k * y * z, 0, k * z * x, k * z * y, T + k * z * z, 0, 0, 0, 0, 1); return m;}
/* apply the design: rest skeleton (bone lengths, feet kept on the ground), every mesh reshaped + re-bound, part
   colours / fit, weapons. Bones are left in their NEW rest pose; a playing clip poses them again next frame. */
function c3dApply(ch) {
  const d = ch.design, model = ch.model, sc = c3dBoneScales(ch);
  // 1. rest pose with the new lengths (child offset = parent's scale applied to its rest offset)
  ch.rest.forEach((r, b) => { b.quaternion.copy(r.q); b.scale.copy(r.s);
    const ps = b.parent && b.parent.isBone ? sc.get(b.parent) : null;
    b.position.copy(r.p); if (ps && (ps.L !== 1 || ps.T !== 1)) b.position.applyMatrix4(c3dScaleMat(c3dAxis(ch, b.parent), ps.L, ps.T)); });
  const rootInv = () => { model.updateMatrixWorld(true); return model.matrixWorld.clone().invert(); };
  // 2. feet back on the ground: the hips move up / down by what the legs gained / lost
  const hips = ch.bones.Hips;
  if (hips && isFinite(ch.feet0)) { const dy = ch.feet0 - c3dFeetY(ch);
    if (Math.abs(dy) > 1e-6) { const par = hips.parent; model.updateMatrixWorld(true);
      const m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(par.matrixWorld).invert().multiply(model.matrixWorld));
      hips.position.add(new THREE.Vector3(0, dy, 0).applyMatrix3(m)); } }
  if (hips) ch.hipRest = hips.position.clone();
  c3dPlaceWeaponBones(ch); const ri = rootInv();
  // new rest world (model space) per bone
  const W = new Map(); ch.rest.forEach((r, b) => { W.set(b, ri.clone().multiply(b.matrixWorld)); });
  // 3. reshape + re-bind every mesh
  ch.meshes.forEach(m => c3dBakeMesh(ch, m, W, sc));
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
function c3dBakeMesh(ch, m, W, sc) {
  const o = m.mesh, U = o.userData.c3d, g = o.geometry, sk = o.skeleton, n = sk.bones.length;
  const cfg = m.kind === 'part' ? ch.design.parts[m.slot] : null;
  // part offsets (model space, about the part's own middle): pos (m), rot (deg), scale
  let P = null;
  if (cfg && (cfg.scale !== 1 || cfg.pos.some(v => v) || cfg.rot.some(v => v))) {
    if (!U.mid) { const b = new THREE.Box3(), v = new THREE.Vector3(); for (let i = 0; i < U.src.pos.length; i += 3) b.expandByPoint(v.set(U.src.pos[i], U.src.pos[i + 1], U.src.pos[i + 2]).applyMatrix4(o.bindMatrix)); U.mid = b.getCenter(new THREE.Vector3()); }
    const c = U.mid, e = new THREE.Euler(cfg.rot[0] * Math.PI / 180, cfg.rot[1] * Math.PI / 180, cfg.rot[2] * Math.PI / 180);
    P = new THREE.Matrix4().makeTranslation(c.x + cfg.pos[0], c.y + cfg.pos[1], c.z + cfg.pos[2])
      .multiply(new THREE.Matrix4().makeRotationFromEuler(e)).multiply(new THREE.Matrix4().makeScale(cfg.scale, cfg.scale, cfg.scale))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); }
  // per joint: mesh-local -> mesh-local  =  bind^-1 * W'_j * S_j * W_j^-1 * P * bind
  const bind = o.bindMatrix, bindI = bind.clone().invert(), J = new Float32Array(n * 16);
  for (let j = 0; j < n; j++) { const b = sk.bones[j], s = sc.get(b) || {L: 1, T: 1}, Wn = W.get(b) || new THREE.Matrix4();
    const M = bindI.clone().multiply(Wn).multiply(c3dScaleMat(c3dAxis(ch, b), s.L, s.T)).multiply(U.inv0[j]);
    if (P) M.multiply(P); M.multiply(bind); M.toArray(J, j * 16);
    sk.boneInverses[j].copy(Wn).invert(); }
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pa = g.attributes.position, na = g.attributes.normal;
  const A = new Float32Array(16), mp = g.morphAttributes.position || [], mn = g.morphAttributes.normal || [];
  const pos = pa.array, nor = na ? na.array : null, src = U.src;
  for (let i = 0, cnt = pa.count; i < cnt; i++) {
    A.fill(0);
    for (let k = 0; k < 4; k++) { const w = sw.array[i * 4 + k]; if (!w) continue;
      const j = si.array[i * 4 + k], o16 = j * 16; for (let q = 0; q < 16; q++) A[q] += w * J[o16 + q]; }
    const x = src.pos[i * 3], y = src.pos[i * 3 + 1], z = src.pos[i * 3 + 2];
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
/* Skin under clothes (body masking, the usual character-creator trick against the body poking through): base body
   triangles whose strongest bone is one a worn part covers are left out of the drawn mesh (bones, weights and the
   triangles themselves are kept, so taking the part off brings them back). Bones by RIG_SPEC name without Left / Right. */
const C3D_COVER = {torso: ['Spine', 'Spine1', 'Spine2'], legs: ['Hips', 'UpLeg', 'Leg'], feet: ['Foot', 'ToeBase', 'Toe_End'], arms: ['Arm', 'ForeArm']};
function c3dMask(ch) { const body = c3dSkinMesh(ch); if (!body) return; const o = body.mesh, g = o.geometry, U = o.userData.c3d;
  if (!U.tri) { const idx = g.index ? Array.from(g.index.array) : Array.from({length: g.attributes.position.count}, (_, i) => i);
    const si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, names = o.skeleton.bones.map(b => rtCanon(b.name).replace(/^(Left|Right)/, ''));
    const top = v => { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > w) { w = sw[v * 4 + k]; b = si[v * 4 + k]; } return names[b]; };
    const reg = []; for (let t = 0; t < idx.length; t += 3) { const a = top(idx[t]), b = top(idx[t + 1]), c = top(idx[t + 2]); reg.push(a === b || a === c ? a : b === c ? b : a); }
    U.tri = {idx, reg}; U.maskKey = null; }
  const hide = new Set(); if (ch.design.hide_skin !== false) for (const s in ch.design.parts) (C3D_COVER[s] || []).forEach(n => hide.add(n));
  const key = [...hide].sort().join(','); if (key === U.maskKey) return; U.maskKey = key;
  const keep = []; for (let t = 0; t < U.tri.reg.length; t++) if (!hide.has(U.tri.reg[t])) keep.push(U.tri.idx[t * 3], U.tri.idx[t * 3 + 1], U.tri.idx[t * 3 + 2]);
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1)); }
function c3dLooks(ch) { const d = ch.design; c3dMask(ch);
  ch.meshes.forEach(m => { const o = m.mesh, mat = o.material, base = mat.userData.baseColor || new THREE.Color(1, 1, 1);
    let tint = '#ffffff', on = true, fit = null;
    if (m.kind === 'part') { const c = d.parts[m.slot]; if (c) { tint = c.tint; fit = c.fit; } }
    else { const bm = d.base_meshes[m.name]; if (bm) { on = bm.on !== false; tint = bm.tint; }
      if (m === c3dSkinMesh(ch)) tint = c3dMulHex(tint, d.skin_tint); }
    mat.color.copy(base).multiply(new THREE.Color(tint)); o.visible = on; o.userData.c3d.ink.visible = on;
    if (fit != null && o.morphTargetInfluences && o.morphTargetInfluences.length) o.morphTargetInfluences[0] = fit; }); }
function c3dMulHex(a, b) { return '#' + new THREE.Color(a).multiply(new THREE.Color(b)).getHexString(); }
function c3dWeapons(ch) { const d = ch.design; if (!ch.wmats) { const inkW = new THREE.MeshToonMaterial({color: 0x05070d, side: THREE.BackSide});
    inkW.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', 'transformed += normalize(objectNormal) * 0.006;\n#include <project_vertex>'); };
    ch.wmats = {blade: new THREE.MeshToonMaterial({color: 0xe8f4ff, gradientMap: ch.grad, emissive: new THREE.Color(0x223044)}),
      hilt: new THREE.MeshToonMaterial({color: 0x2a2f3c, gradientMap: ch.grad}), ink: inkW}; }
  const key = JSON.stringify(d.weapons); if (key === ch.wkey && ch.wdone) return; ch.wkey = key; ch.wdone = true;
  pbwAttach(ch.model, {R: d.weapons.R || {on: false, shape: 'sword'}, L: d.weapons.L || {on: false, shape: 'sword'}}, ch.wmats); }
function c3dRestHeight(ch) { const b = new THREE.Box3(); ch.root.updateMatrixWorld(true);
  ch.meshes.forEach(m => { if (m.kind !== 'base' || !m.mesh.visible) return; const g = m.mesh.geometry; g.computeBoundingBox();
    b.union(g.boundingBox.clone().applyMatrix4(m.mesh.bindMatrix)); });   // rest pose = bind space (model space)
  return b.isEmpty() ? 0 : b.max.y - Math.min(0, b.min.y);}
/* put the skeleton back in the (new) rest pose: the studio's "Rest pose" view */
function c3dRestPose(ch) { ch.rest.forEach((r, b) => { b.quaternion.copy(r.q); }); if (ch.bones.Hips && ch.hipRest) ch.bones.Hips.position.copy(ch.hipRest); }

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
  return {bones: n, spec_found: C3D_SPEC_BODY.length - missing.length, spec_total: C3D_SPEC_BODY.length, missing,
    weapon_bones: ['Weapon_R', 'WeaponTip_R', 'Weapon_L', 'WeaponTip_L'].filter(k => ch.bones[k]), meshes: ch.meshes.length,
    skinned_to_base: ch.meshes.every(m => m.mesh.skeleton.bones.every(b => ch.rest.has(b)))};}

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
  L.push('', '## Measurements (rest pose, metres)', '', '| Measure | Value |', '|---|---|');
  ['height', 'hip_height', 'shoulder_width', 'torso', 'neck', 'upper_arm_L', 'forearm_L', 'upper_arm_R', 'forearm_R', 'thigh_L', 'shin_L', 'thigh_R', 'shin_R'].forEach(k => L.push('| ' + k + ' | ' + mz[k] + ' |'));
  L.push('', '## Parts', '', '| Slot | File | Tint | Fit | Offset (m) | Turn (deg) | Scale | Source |', '|---|---|---|---|---|---|---|---|');
  Object.keys(d.parts).forEach(s => { const p = d.parts[s], i = c3dPartInfo(p.file);
    L.push('| ' + s + ' | `' + p.file + '` | ' + p.tint + ' | ' + p.fit + ' | ' + p.pos.join(', ') + ' | ' + p.rot.join(', ') + ' | ' + p.scale + ' | ' + src(i.src) + ' |'); });
  const bm = Object.keys(d.base_meshes); if (bm.length) { L.push('', 'Base meshes changed:', ''); bm.forEach(n => L.push('- `' + n + '`: ' + (d.base_meshes[n].on ? 'shown' : 'hidden') + ', tint ' + d.base_meshes[n].tint)); }
  L.push('', '## Rig', '',
    '- Skeleton of the base body, unchanged in names and bone directions: ' + rig.bones + ' bones; RIG_SPEC body bones found ' + rig.spec_found + ' / ' + rig.spec_total + (rig.missing.length ? ' (missing: ' + rig.missing.join(', ') + ')' : '') + '.',
    '- Bone names are matched to RIG_SPEC (Mixamo) names by `v3/js/retarget.js` `rtCanon` (e.g. `upperarm_l` = `LeftArm`). Clips move this body through `rtClips`, the same code the game uses.',
    '- Weapon bones: ' + (rig.weapon_bones.join(', ') || 'none') + '. Every part is skinned to the base skeleton: ' + (rig.skinned_to_base ? 'yes' : 'NO') + '.',
    '- Body sliders are baked into the meshes and the rest skeleton (bone lengths only, no bone scale), so animation drives the body exactly like the unedited base.',
    '- Bones carry their RIG_SPEC names in the built character (the base file\'s own names are kept in each bone\'s userData.srcName).',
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

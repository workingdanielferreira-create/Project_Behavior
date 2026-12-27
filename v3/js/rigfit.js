'use strict';
/* Rig fit (V3, Daniel 2026-12-15): "give me control over the rig placement within the models themselves ... update the
   rig skeleton base as it's far too simple".
   A base body's rig can be fixed WITHOUT touching its .glb: Rig Studio 3D (v3/tools/rigstudio3d.html) writes a sidecar
   <Base>.rig.json beside it, and every place that loads that base (Character Studio 3D, the game through char3d.js)
   applies it at load with rfApply. Delete the sidecar = the body exactly as before.
   The sidecar holds:
   - joints: model-space position of every template joint (RF_BONES). A bone that moves keeps its world rotation; the
     meshes' inverse binds are corrected so the body stays where it is at rest and only the pivots move;
   - rot (optional): {name: [x, y, z, w]} model-space turn of a joint's rest orientation (the Rotate rings);
   - weights: 'keep' (the model's own skin weights; safe for artist-weighted bodies) or 'auto' (rfAutoWeights, stored
     in skin{} so a later change of the algorithm never changes a saved rig), 'lucia' (From Lucia, stored the same way)
     or 'painted' (stored 16-bit in skin{}.w16). Every skin weighting (these, soft / smooth and the jiggle coverage
     keys) is made in Weight Studio 3D (v3/tools/weightstudio3d.html, 2026-12-18); Rig Studio keeps it as saved when
     joints move: bones are stored by name, inverse binds come from the joints;
   - the template's missing bones are added (fingers, toes, head top, jaw, eyes ...), so every base carries the whole
     skeleton. An original rig's OWN bones (hair / skirt / twist / face bones, retarget.js rtUseMap) can be moved and
     turned too: joints / rot keyed by their own name (Rig Studio saves only the ones moved). Clips still play: retarget.js carries each named bone's world rotation, extra bones follow their parent.
   - base_same (optional): {base bone: the body's own bone that already does its job} (rfBaseMatch): not added;
   - template: the rig base (rfTpl: pb_humanoid_2 = Male, the game skeleton; lucia_female = Female, Lucia's rig).
   Needs three.js r128 + retarget.js (rtCanon). Nothing here runs unless a base has a .rig.json. */
const RF_FORMAT = 'pb_rig', RF_VERSION = 1, RF_TEMPLATE = 'pb_humanoid_2';
/* the template skeleton (RIG_SPEC names): [name, parent, deform]. deform = gets skin weight from rfAutoWeights */
const RF_BONES = (() => { const B = [['Hips', null, 1], ['Spine', 'Hips', 1], ['Spine1', 'Spine', 1], ['Spine2', 'Spine1', 1], ['Neck', 'Spine2', 1],
  ['Head', 'Neck', 1], ['HeadTop_End', 'Head', 0], ['Jaw', 'Head', 0], ['LeftEye', 'Head', 0], ['RightEye', 'Head', 0]];
  ['Left', 'Right'].forEach(s => { B.push([s + 'Shoulder', 'Spine2', 1], [s + 'Arm', s + 'Shoulder', 1], [s + 'ForeArm', s + 'Arm', 1], [s + 'Hand', s + 'ForeArm', 1]);
    ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].forEach(f => { for (let i = 1; i <= 4; i++) B.push([s + 'Hand' + f + i, i === 1 ? s + 'Hand' : s + 'Hand' + f + (i - 1), i < 4 ? 1 : 0]); });
    B.push([s + 'UpLeg', 'Hips', 1], [s + 'Leg', s + 'UpLeg', 1], [s + 'Foot', s + 'Leg', 1], [s + 'ToeBase', s + 'Foot', 1], [s + 'Toe_End', s + 'ToeBase', 0]); });
  return B; })();
const RF_PARENT = {}, RF_DEFORM = {}; RF_BONES.forEach(([n, p, d]) => { RF_PARENT[n] = p; RF_DEFORM[n] = !!d; });
/* the bone a deforming bone points at (its segment's end) */
function rfTail(n) { if (n === 'Hips') return 'Spine'; if (n === 'Spine2') return 'Neck'; if (n === 'Head') return 'HeadTop_End';
  let m = n.match(/^(Left|Right)Hand$/); if (m) return m[1] + 'HandMiddle1';
  m = n.match(/^(.*Hand\D+)(\d)$/); if (m) return m[1] + (+m[2] + 1);
  const next = {Spine: 'Spine1', Spine1: 'Spine2', Neck: 'Head', Shoulder: 'Arm', Arm: 'ForeArm', ForeArm: 'Hand', UpLeg: 'Leg', Leg: 'Foot', Foot: 'ToeBase', ToeBase: 'Toe_End'};
  m = n.match(/^(Left|Right)?(\w+)$/); const t = m && next[m[2]]; return t ? (m[1] || '') + t : null; }   // own bone names can hold - or . (Lucia's DEF-spine-1)
function rfMirrorName(n) { return n.replace(/^Left/, '#').replace(/^Right/, 'Left').replace(/^#/, 'Right'); }
/* which limb a bone belongs to (skin weights never leak across limbs) */
function rfLimb(n) { const m = n.match(/^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/); if (m) return m[1] + 'Arm';
  const l = n.match(/^(Left|Right)(UpLeg|Leg|Foot|Toe)/); return l ? l[1] + 'Leg' : 'Trunk'; }

/* ================================================================== rig bases (Daniel 2026-12-16) ===============
   "Add a rig base. Use Lucia's rig as the female option, and keep the current as the male version."
   A rig base = the skeleton a body is rigged to in Rig Studio 3D, saved as rig.template:
   - pb_humanoid_2 (Male): RF_BONES above, exactly as before (every rig saved so far, and a rig with no template);
   - lucia_female (Female): RF_BONES + Lucia's own bones (base lucia_female, her DAZ Genesis 8 Female rig through
     base_import.py's MHX route): upper-arm / forearm / thigh twist, pectorals, ten toe bones per foot, ears, brows,
     lids, cheeks, nose, lips, teeth, tongue (RF_LUCIA_EXTRA: [name as the game reads it, parent, deform]). Left out:
     her ponytail (her hair) and the segments that sit BETWEEN game bones (mid spine, mid neck, palm, tarsal): adding
     those would re-parent game bones, and their skin goes to the game bone above them instead.
   The game bones keep their RIG_SPEC names, so every clip and retarget plays exactly as before: retarget.js carries
   the game bones' world rotations, Lucia's bones follow the bone they hang from (as on Lucia herself). Bones a body
   lacks are placed from Lucia's layout (rfTplFit) and are marked as the rig's own (rtOwn) so rtRole finds the game
   bone above them. "From Lucia" weights (rfTransferWeights) copy her artist skin weights onto the body.
   RF_LUCIA_J = her joints, model space (metres, H = her height), read by Rig Studio from Lucia_Female.glb. */
const RF_LUCIA_EXTRA = [
  ['forearmtwistL', 'LeftForeArm', 0], ['upper_armtwistL', 'LeftArm', 0], ['forearmtwistR', 'RightForeArm', 0], ['upper_armtwistR', 'RightArm', 0],
  ['browInnerL', 'Head', 0], ['browInnerR', 'Head', 0], ['browMidL', 'Head', 0], ['browMidR', 'Head', 0], ['browOuterL', 'Head', 0],
  ['browOuterR', 'Head', 0], ['centerBrow', 'Head', 0], ['cheekUpperL', 'Head', 0], ['cheekUpperR', 'Head', 0], ['earL', 'Head', 0],
  ['earR', 'Head', 0], ['eyelidInnerL', 'Head', 0], ['eyelidInnerR', 'Head', 0], ['eyelidLowerL', 'Head', 0], ['eyelidLowerR', 'Head', 0],
  ['eyelidLowerInnerL', 'Head', 0], ['eyelidLowerInnerR', 'Head', 0], ['eyelidLowerOuterL', 'Head', 0], ['eyelidLowerOuterR', 'Head', 0],
  ['eyelidOuterL', 'Head', 0], ['eyelidOuterR', 'Head', 0], ['eyelidUpperL', 'Head', 0], ['eyelidUpperR', 'Head', 0], ['eyelidUpperInnerL', 'Head', 0],
  ['eyelidUpperInnerR', 'Head', 0], ['eyelidUpperOuterL', 'Head', 0], ['eyelidUpperOuterR', 'Head', 0], ['lipBelowNoseL', 'Head', 0],
  ['lipBelowNoseR', 'Head', 0], ['lipNasolabialCreaseL', 'Head', 0], ['lipNasolabialCreaseR', 'Head', 0], ['lipUpperInnerL', 'Head', 0],
  ['lipUpperInnerR', 'Head', 0], ['lipUpperMiddle', 'Head', 0], ['lipUpperOuterL', 'Head', 0], ['lipUpperOuterR', 'Head', 0], ['belowJaw', 'Jaw', 0],
  ['cheekLowerL', 'Jaw', 0], ['cheekLowerR', 'Jaw', 0], ['chin', 'Jaw', 0], ['jawClenchL', 'Jaw', 0], ['jawClenchR', 'Jaw', 0], ['lipBelow', 'Jaw', 0],
  ['lipCornerL', 'Jaw', 0], ['lipCornerR', 'Jaw', 0], ['lipLowerInnerL', 'Jaw', 0], ['lipLowerInnerR', 'Jaw', 0], ['lipLowerMiddle', 'Jaw', 0],
  ['lipLowerOuterL', 'Jaw', 0], ['lipLowerOuterR', 'Jaw', 0], ['lowerTeeth', 'Jaw', 0], ['tongue01', 'lowerTeeth', 0], ['tongue02', 'tongue01', 0],
  ['tongue03', 'tongue02', 0], ['tongue04', 'tongue03', 0], ['nasolabialLowerL', 'Jaw', 0], ['nasolabialLowerR', 'Jaw', 0],
  ['nasolabialMouthCornerL', 'Jaw', 0], ['nasolabialMouthCornerR', 'Jaw', 0], ['midNoseBridge', 'Head', 0], ['nasolabialMiddleL', 'Head', 0],
  ['nasolabialMiddleR', 'Head', 0], ['nasolabialUpperL', 'Head', 0], ['nasolabialUpperR', 'Head', 0], ['nose', 'Head', 0], ['nostrilL', 'Head', 0],
  ['nostrilR', 'Head', 0], ['squintInnerL', 'Head', 0], ['squintInnerR', 'Head', 0], ['squintOuterL', 'Head', 0], ['squintOuterR', 'Head', 0],
  ['upperTeeth', 'Head', 0], ['pectoralL', 'Spine1', 1], ['pectoralR', 'Spine1', 1], ['big_toe01L', 'LeftToeBase', 1], ['big_toe02L', 'big_toe01L', 1],
  ['small_toe_101L', 'LeftToeBase', 1], ['small_toe_102L', 'small_toe_101L', 1], ['small_toe_201L', 'LeftToeBase', 1],
  ['small_toe_202L', 'small_toe_201L', 1], ['small_toe_301L', 'LeftToeBase', 1], ['small_toe_302L', 'small_toe_301L', 1],
  ['small_toe_401L', 'LeftToeBase', 1], ['small_toe_402L', 'small_toe_401L', 1], ['thightwistL', 'LeftUpLeg', 0], ['big_toe01R', 'RightToeBase', 1],
  ['big_toe02R', 'big_toe01R', 1], ['small_toe_101R', 'RightToeBase', 1], ['small_toe_102R', 'small_toe_101R', 1],
  ['small_toe_201R', 'RightToeBase', 1], ['small_toe_202R', 'small_toe_201R', 1], ['small_toe_301R', 'RightToeBase', 1],
  ['small_toe_302R', 'small_toe_301R', 1], ['small_toe_401R', 'RightToeBase', 1], ['small_toe_402R', 'small_toe_401R', 1],
  ['thightwistR', 'RightUpLeg', 0], ['gluteL', 'Hips', 1], ['gluteR', 'Hips', 1]];   // glutes: not Lucia's own (DAZ has none), added 2026-12-17 (rfGluteCarve)
const RF_LUCIA_J = {H: 1.7975,
  Hips: [0, 1.0702, 0.017], Spine: [0, 1.0687, 0.0012], Spine1: [0, 1.2218, 0.0137], Spine2: [0, 1.3538, -0.022], Neck: [0, 1.537, -0.0403],
  Head: [0, 1.6152, -0.0187], Jaw: [0, 1.6411, 0.0009], LeftEye: [0.0315, 1.6715, 0.061], RightEye: [-0.0315, 1.6715, 0.061],
  LeftShoulder: [0.0371, 1.4651, -0.0411], LeftArm: [0.1508, 1.4468, -0.0465], LeftForeArm: [0.3203, 1.2689, -0.0487],
  LeftHand: [0.4973, 1.0832, 0.021], LeftHandThumb1: [0.5034, 1.0669, 0.0372], LeftHandThumb2: [0.5145, 1.0434, 0.0704],
  LeftHandThumb3: [0.523, 1.0188, 0.0853], LeftHandIndex1: [0.5548, 1.0261, 0.0524], LeftHandIndex2: [0.5794, 0.9956, 0.0576],
  LeftHandIndex3: [0.5921, 0.9793, 0.059], LeftHandMiddle1: [0.5593, 1.0251, 0.0317], LeftHandMiddle2: [0.5888, 0.993, 0.034],
  LeftHandMiddle3: [0.6034, 0.9727, 0.0353], LeftHandRing1: [0.5556, 1.0284, 0.0128], LeftHandRing2: [0.5819, 0.998, 0.0105],
  LeftHandRing3: [0.5959, 0.9815, 0.0093], LeftHandPinky1: [0.5478, 1.0287, -0.0076], LeftHandPinky2: [0.5664, 1.0082, -0.0106],
  LeftHandPinky3: [0.5776, 0.996, -0.0127], LeftUpLeg: [0.0877, 0.9612, 0], LeftLeg: [0.1493, 0.5074, -0.014], LeftFoot: [0.2065, 0.0857, -0.0458],
  LeftToeBase: [0.2472, 0.0325, 0.0699], RightShoulder: [-0.037, 1.4651, -0.0411], RightArm: [-0.1507, 1.4468, -0.0465],
  RightForeArm: [-0.3203, 1.2689, -0.0487], RightHand: [-0.4973, 1.0832, 0.0211], RightHandThumb1: [-0.5035, 1.0669, 0.0375],
  RightHandThumb2: [-0.5146, 1.0435, 0.0712], RightHandThumb3: [-0.5234, 1.019, 0.0868], RightHandIndex1: [-0.555, 1.0261, 0.0531],
  RightHandIndex2: [-0.5799, 0.9958, 0.0591], RightHandIndex3: [-0.5929, 0.9794, 0.0606], RightHandMiddle1: [-0.5595, 1.0251, 0.0322],
  RightHandMiddle2: [-0.5891, 0.9928, 0.0346], RightHandMiddle3: [-0.604, 0.9723, 0.0362], RightHandRing1: [-0.5557, 1.0283, 0.013],
  RightHandRing2: [-0.5821, 0.9978, 0.0108], RightHandRing3: [-0.5962, 0.9811, 0.0098], RightHandPinky1: [-0.5479, 1.0285, -0.0076],
  RightHandPinky2: [-0.5663, 1.0078, -0.0106], RightHandPinky3: [-0.5775, 0.9953, -0.0126], RightUpLeg: [-0.0877, 0.961, 0],
  RightLeg: [-0.1493, 0.5075, -0.014], RightFoot: [-0.2066, 0.0856, -0.0458], RightToeBase: [-0.2472, 0.0324, 0.0699],
  forearmtwistL: [0.4088, 1.1761, -0.0139], upper_armtwistL: [0.2355, 1.3578, -0.0476], forearmtwistR: [-0.4088, 1.176, -0.0138],
  upper_armtwistR: [-0.2355, 1.3578, -0.0476], browInnerL: [0.0229, 1.6899, 0.0833], browInnerR: [-0.0229, 1.6899, 0.0834],
  browMidL: [0.0397, 1.6899, 0.0804], browMidR: [-0.0396, 1.6899, 0.0804], browOuterL: [0.0517, 1.6843, 0.0693], browOuterR: [-0.0517, 1.6844, 0.0693],
  centerBrow: [0, 1.6899, 0.0898], cheekUpperL: [0.0509, 1.6431, 0.0675], cheekUpperR: [-0.0509, 1.6431, 0.0675], earL: [0.0686, 1.6516, -0.0103],
  earR: [-0.0684, 1.6516, -0.0102], eyelidInnerL: [0.0313, 1.6715, 0.0613], eyelidInnerR: [-0.0312, 1.6715, 0.0613],
  eyelidLowerL: [0.0315, 1.6713, 0.0614], eyelidLowerR: [-0.0315, 1.6713, 0.0614], eyelidLowerInnerL: [0.0312, 1.6713, 0.0614],
  eyelidLowerInnerR: [-0.0312, 1.6713, 0.0614], eyelidLowerOuterL: [0.0317, 1.6713, 0.0614], eyelidLowerOuterR: [-0.0317, 1.6713, 0.0614],
  eyelidOuterL: [0.0317, 1.6715, 0.0613], eyelidOuterR: [-0.0317, 1.6715, 0.0613], eyelidUpperL: [0.0315, 1.6716, 0.0614],
  eyelidUpperR: [-0.0315, 1.6716, 0.0614], eyelidUpperInnerL: [0.0312, 1.6716, 0.0614], eyelidUpperInnerR: [-0.0312, 1.6716, 0.0614],
  eyelidUpperOuterL: [0.0318, 1.6716, 0.0614], eyelidUpperOuterR: [-0.0317, 1.6716, 0.0614], lipBelowNoseL: [0.0122, 1.6285, 0.0849],
  lipBelowNoseR: [-0.0122, 1.6285, 0.0849], lipNasolabialCreaseL: [0.0236, 1.618, 0.0844], lipNasolabialCreaseR: [-0.0237, 1.618, 0.0844],
  lipUpperInnerL: [0.0111, 1.6134, 0.0861], lipUpperInnerR: [-0.0111, 1.6134, 0.0862], lipUpperMiddle: [0, 1.6166, 0.0897],
  lipUpperOuterL: [0.0207, 1.6113, 0.0834], lipUpperOuterR: [-0.0207, 1.6114, 0.0834], belowJaw: [0, 1.5624, 0.0433],
  cheekLowerL: [0.0537, 1.6107, 0.0557], cheekLowerR: [-0.0537, 1.6105, 0.0557], chin: [0, 1.574, 0.0709], jawClenchL: [0.0614, 1.6068, 0.0131],
  jawClenchR: [-0.0614, 1.6067, 0.013], lipBelow: [0, 1.5866, 0.0826], lipCornerL: [0.0297, 1.6085, 0.0739], lipCornerR: [-0.0297, 1.6084, 0.0739],
  lipLowerInnerL: [0.0109, 1.6047, 0.0831], lipLowerInnerR: [-0.0109, 1.6047, 0.0831], lipLowerMiddle: [0, 1.6016, 0.0858],
  lipLowerOuterL: [0.0207, 1.6015, 0.0799], lipLowerOuterR: [-0.0206, 1.6015, 0.0799], lowerTeeth: [0, 1.6158, 0.0567], tongue01: [0, 1.6034, 0.0386],
  tongue02: [0, 1.612, 0.0485], tongue03: [0, 1.6142, 0.0604], tongue04: [0, 1.614, 0.072], nasolabialLowerL: [0.0296, 1.5902, 0.0667],
  nasolabialLowerR: [-0.0295, 1.5901, 0.0667], nasolabialMouthCornerL: [0.0388, 1.6092, 0.0708], nasolabialMouthCornerR: [-0.0388, 1.6091, 0.0707],
  midNoseBridge: [0, 1.6696, 0.0864], nasolabialMiddleL: [0.0276, 1.6316, 0.0802], nasolabialMiddleR: [-0.0276, 1.6316, 0.0802],
  nasolabialUpperL: [0.0173, 1.6505, 0.0825], nasolabialUpperR: [-0.0173, 1.6505, 0.0825], nose: [0, 1.6405, 0.0984],
  nostrilL: [0.0104, 1.6363, 0.0938], nostrilR: [-0.0103, 1.6363, 0.0938], squintInnerL: [0.0266, 1.6591, 0.0748],
  squintInnerR: [-0.0266, 1.6591, 0.0749], squintOuterL: [0.048, 1.6624, 0.068], squintOuterR: [-0.048, 1.6624, 0.068],
  upperTeeth: [0, 1.6267, 0.0592], pectoralL: [0.0358, 1.3083, -0.073], pectoralR: [-0.0357, 1.3083, -0.073], big_toe01L: [0.2167, 0.0321, 0.0774],
  big_toe02L: [0.2245, 0.0255, 0.1009], small_toe_101L: [0.2394, 0.0363, 0.0786], small_toe_102L: [0.2464, 0.0307, 0.0988],
  small_toe_201L: [0.2546, 0.0375, 0.0762], small_toe_202L: [0.2599, 0.0314, 0.0938], small_toe_301L: [0.2646, 0.0354, 0.0702],
  small_toe_302L: [0.2691, 0.0302, 0.0836], small_toe_401L: [0.2782, 0.0339, 0.0632], small_toe_402L: [0.2806, 0.0298, 0.0736],
  thightwistL: [0.1185, 0.7343, -0.007], big_toe01R: [-0.2167, 0.0321, 0.0774], big_toe02R: [-0.2245, 0.0255, 0.1009],
  small_toe_101R: [-0.2394, 0.0363, 0.0786], small_toe_102R: [-0.2464, 0.0307, 0.0988], small_toe_201R: [-0.2546, 0.0375, 0.0762],
  small_toe_202R: [-0.2599, 0.0314, 0.0938], small_toe_301R: [-0.2646, 0.0354, 0.0702], small_toe_302R: [-0.2691, 0.0302, 0.0836],
  small_toe_401R: [-0.2782, 0.0339, 0.0632], small_toe_402R: [-0.2806, 0.0298, 0.0736], thightwistR: [-0.1185, 0.7342, -0.007],
  HeadTop_End: [0, 1.8416, -0.0187], LeftHandIndex4: [0.6245, 0.9567, 0.0871], LeftHandMiddle4: [0.6368, 0.9438, 0.0716],
  LeftHandRing4: [0.6314, 0.9494, 0.0499], LeftHandPinky4: [0.6096, 0.9643, 0.035], LeftHandThumb4: [0.5487, 1.0312, 0.0256],
  LeftToe_End: [0.2472, 0.027, 0.1508], RightHandIndex4: [-0.6246, 0.9567, 0.0876], RightHandMiddle4: [-0.637, 0.9437, 0.0721],
  RightHandRing4: [-0.6316, 0.9494, 0.0504], RightHandPinky4: [-0.6174, 0.9642, 0.0356], RightHandThumb4: [-0.5488, 1.0312, 0.026],
  RightToe_End: [-0.2472, 0.027, 0.1507], gluteL: [0.09, 0.928, -0.105], gluteR: [-0.09, 0.928, -0.105]};
const RF_TEMPLATES = {
  pb_humanoid_2: {id: 'pb_humanoid_2', label: 'Male (game skeleton)', short: 'Male', bones: RF_BONES},
  lucia_female: {id: 'lucia_female', label: "Female (Lucia's rig)", short: 'Female', bones: RF_BONES.concat(RF_LUCIA_EXTRA), ref: 'bases/supplied_bases/Lucia_Female.glb', rest: RF_LUCIA_J,
    fit: {gluteL: 'LeftUpLeg', gluteR: 'RightUpLeg'}}};   // placed from the thigh (the Hips -> Spine segment is ~0 long on her)
Object.values(RF_TEMPLATES).forEach(t => { t.parent = {}; t.deform = {}; t.extra = {}; t.bones.forEach(([n, p, d]) => { t.parent[n] = p; t.deform[n] = !!d; if (RF_PARENT[n] === undefined) t.extra[n] = p; }); });
const RF_LUCIA_PARENT = RF_TEMPLATES.lucia_female.parent;   // every base bone's parent (Lucia's set holds the Male one)
/* a rig's base: its template id (none / unknown = Male, the one every rig had before) */
function rfTpl(id) { return RF_TEMPLATES[id] || RF_TEMPLATES[RF_TEMPLATE]; }
/* mirror twin of a rig-base extra (Lucia's names end in L / R: pectoralL, big_toe01R) */
function rfExtraMirror(n) { return /L$/.test(n) ? n.slice(0, -1) + 'R' : /R$/.test(n) ? n.slice(0, -1) + 'L' : null; }
/* the segment that gives joint n its frame: the nearest bone at or above n (by the template) with a tail, both known */
function rfFrameSeg(n, tpl, J, L) { let b = n; while (b) { const t = rfTail(b); if (t && J[b] && J[t] && L[b] && L[t]) return [b, t]; b = tpl.parent[b]; } return null; }
/* an orthonormal frame along a segment (x = the segment, y = forward (+Z) taken off it, z = x cross y) */
function rfSegFrame(a, b) { const d = new THREE.Vector3().subVectors(b, a), len = d.length() || 1e-9; d.divideScalar(len);
  const f = Math.abs(d.z) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1); const u = f.sub(d.clone().multiplyScalar(f.dot(d))).normalize();
  return {o: a.clone(), m: new THREE.Matrix4().makeBasis(d, u, new THREE.Vector3().crossVectors(d, u)), len}; }
/* place the rig base's extra joints a body is missing, from the template's rest layout (Lucia's): each one keeps its
   spot relative to the segment it hangs from (turned onto the body's segment, scaled by its length), so A-pose /
   T-pose and other proportions fit. J = {name: Vector3} (model space), filled in place; returns the names added */
function rfTplFit(J, id) { const tpl = rfTpl(id), R0 = tpl.rest, added = []; if (!R0) return added;
  const L = {}; for (const n in R0) if (Array.isArray(R0[n])) L[n] = new THREE.Vector3().fromArray(R0[n]);
  tpl.bones.forEach(([n, p]) => { if (J[n] || !L[n] || RF_PARENT[n] !== undefined) return; let a = tpl.fit && tpl.fit[n] || p; while (a && !J[a]) a = tpl.parent[a]; if (!a || !L[a]) return;
    const seg = rfFrameSeg(a, tpl, J, L); let off = L[n].clone().sub(L[a]);
    if (seg) { const fb = rfSegFrame(J[seg[0]], J[seg[1]]), fl = rfSegFrame(L[seg[0]], L[seg[1]]);
      off.applyMatrix4(fl.m.clone().transpose()).multiplyScalar(fb.len / fl.len).applyMatrix4(fb.m); }
    J[n] = J[a].clone().add(off); added.push(n); });
  return added; }
/* ---- which bones of a rig base does a body ALREADY have? (Mr D 2026-12-26: "if I select a different base rig for a
   character that already has a rig, it should simply add the anchors and bones it doesn't already have")
   Same-named bones are found by name (rfBoneMap / own names); this finds the ones that do the same JOB under another name:
   Freya's DEF-breast.L is Lucia's pectoralL, DEF-lid.T.L her upper lid, a VRoid J_Adj_L_FaceEye the game's LeftEye.
   A bone's job = its region (the words in its name: breast / glute / ear / brow / lid / lip / cheek / nose / jaw / chin /
   teeth / tongue / toes / eye / limb twist / finger, toe and head tips) + the game bone it hangs from + its side (where it
   sits, not its name: every rig writes L / R its own way).
   own = [{name, parent, p: Vector3}] the body's own bones (not the game bones), H = its height, at = {base bone: Vector3}
   (where the base would put its bones), ids = the base bones to look for. Returns {same: {base: own}, maybe: {base: own}}:
   - same: the body has it. One whole part (breast, glute, ear, tongue, eye, limb twist) = every base bone of that part;
     a zone of many small bones (brow, lids, lips, toes ...) = paired one to one, the nearest first;
   - maybe: the body rigs that zone with fewer bones than the base (or only its middle / its sides), or the name is not
     clear. Rig Studio leaves these out and shows them, so the person decides.
   Hair, clothes, IK / control bones never count. */
const RF_JOB_WHOLE = /^(breast|glute|ear|tongue|eye|twist|tip)$/, RF_JOB_NOT = /^(hair|bangs?|skirt|cloth|clothes|sleeve|cape|coat|hood|scarf|string|ribbon|bandana|lash|lashes|eyelash|eyelashes|leaves|flower|wings?|tail|horn|antennae?|shield|weapon|ik|fk|ctrl|control|pole|target|earrings?|glasses|mask|helmet)$/;
function rfWords(n) { return String(n).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^A-Za-z]+/g, ' ').trim().toLowerCase().split(' '); }
/* the side a name gives (only asked for a bone sitting on the middle line: Rigify's lip.T.L starts there and runs left), and
   whether a name says upper (1) or lower (-1), 0 = neither */
function rfNameSide(n) { const w = rfWords(n); return w.some(x => /^([tb]?l|left)$/.test(x)) ? 'L' : w.some(x => /^([tb]?r|right)$/.test(x)) ? 'R' : ''; }
function rfNameUp(n) { const w = rfWords(n); return w.some(x => /^(upper|up|top|t[lr]?)$/.test(x)) ? 1 : w.some(x => /^(lower|low|down|dn|dw|bottom|b[lr]?)$/.test(x)) ? -1 : 0; }
/* an own bone's job: {r: region, at: the game bone it belongs to ('' where it does not matter), sure} or null */
function rfOwnJob(o, role) { const w = rfWords(o.name), has = re => w.some(x => re.test(x)), end = has(/^(end|nub|tip|top|leaf)$/), job = (r, sure, at) => ({r, at: at || '', sure: sure !== false && !has(/^(correction|corrective|helper)$/)});
  if (has(RF_JOB_NOT) || /hair/i.test(o.name) || /(^|[^A-Za-z])IK/.test(o.name)) return null;
  let m = role.match(/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)3$/);
  if (m) return o.parent === role && (end || /(^|\D)0?4(\D|$)/.test(o.name)) ? job('tip', true, role.slice(0, -1) + '4') : null;
  if (/^(Left|Right)ToeBase$/.test(role) && end && o.parent === role) return job('tip', true, role.replace('Base', '_End'));
  if (role === 'Head' && o.parent === role && has(/^head$/) && has(/^(end|nub|tip|top)$/)) return job('tip', true, 'HeadTop_End');
  const limb = /^(Left|Right)(Arm|ForeArm|UpLeg)$/.test(role); if (limb && has(/twist|roll/)) return job('twist', true, role);   // before the tips: Prix's LeafLeftForeArmRoll1
  if (end && !/Head|Neck/.test(role)) return null;
  if (/^(Hips|Spine\d?)$/.test(role)) { if (has(/^(breasts?|busts?|boobs?|pectorals?|pecs?)$/)) return job('breast'); if (has(/^chest$/)) return job('breast', false);
    return has(/^(glutes?|butts?|buttocks?|but)$/) ? job('glute') : null; }
  if (/UpLeg$/.test(role) && has(/^(glutes?|butts?|buttocks?)$/)) return job('glute');
  if (limb) { const own = {Arm: /upper ?arm/, ForeArm: /fore ?arm|lower ?arm/, UpLeg: /thigh|up(per)? ?leg/}[role.replace(/^Left|^Right/, '')];
    return own.test(w.join(' ')) ? job('twist', !has(/^sec$/), role) : null; }   // a limb's second segment (Rigify upper_arm.L.001) bends and turns like a twist bone
  if (/^(Left|Right)(Foot|ToeBase)$/.test(role)) return has(/toe/) || has(/^(foot|feet)$/) && has(/^(thumb|index|middle|ring|pinky|finger)$/) ? job('toe') : null;
  if (role !== 'Head' && role !== 'Jaw') return null;
  return has(/brow/) ? job('brow') : has(/^(eye)?lids?$/) ? job('lid') : has(/^squint$/) ? job('squint') : has(/^nasolabial$/) ? job('nasolabial') : has(/^(lips?|mouth)$/) ? job('lip') : has(/^cheeks?$/) ? job('cheek')
    : has(/^(nose|nostrils?)$/) ? job('nose') : has(/teeth|tooth/) ? job('teeth') : has(/^tongue$/) ? job('tongue') : has(/^chin$/) ? job('chin') : has(/^(jaw|mandible|mandibula)$/) ? job('jaw') : has(/^ears?$/) ? job('ear') : has(/^eyes?(ball)?$/) ? job('eye') : null; }
/* a base bone's job: {r, at, s: side (L / R / '' = middle)} or null (a bone with no such twin: spine, limbs ...) */
function rfBaseJob(n) { const s = /^Left/.test(n) || /L$/.test(n) ? 'L' : /^Right/.test(n) || /R$/.test(n) ? 'R' : '', t = n.match(/^(forearm|upper_arm|thigh)twist/), sd = s === 'L' ? 'Left' : 'Right';
  if (t) return {r: 'twist', at: sd + {forearm: 'ForeArm', upper_arm: 'Arm', thigh: 'UpLeg'}[t[1]], s}; if (/Hand\D+4$|Toe_End$|^HeadTop_End$/.test(n)) return {r: 'tip', at: n, s: n === 'HeadTop_End' ? '' : s};
  for (const [r, re] of [['breast', /^pectoral/], ['glute', /^glute/], ['toe', /_toe/], ['brow', /brow/i], ['lid', /^eyelid/], ['squint', /^squint/], ['nasolabial', /^nasolabial/], ['lip', /^lip/], ['cheek', /^cheek/], ['nose', /^nos|NoseBridge$/], ['teeth', /Teeth$/], ['tongue', /^tongue/], ['chin', /^chin/], ['jaw', /jaw/i], ['ear', /^ear[LR]$/], ['eye', /^(Left|Right)Eye$/]])
    if (re.test(n)) return {r, at: '', s}; return null; }
/* toe bones as rows, one per toe: from the middle of the body out, each from its root to its tip */
function rfToeRows(L, pos, parent, mx) { const S = new Set(L), rows = L.filter(x => !S.has(parent(x))).map(x => { const r = [x]; for (let n; (n = L.find(y => parent(y) === r[r.length - 1])) && r.length < 9;) r.push(n); return r; });
  return rows.sort((a, b) => Math.abs(pos(a[0]).x - mx) - Math.abs(pos(b[0]).x - mx)); }
function rfBaseMatch(own, H, at, ids, mx) { const EX = RF_LUCIA_PARENT, toeRows = (L, pos, parent) => rfToeRows(L, pos, parent, mx || 0);
   const by = {}, same = {}, maybe = {}, O = [], hold = /^(brow|lip|nose)$/; own.forEach(o => { by[o.name] = o; });
  const role = o => { let x = o.parent, k = 0; while (x && by[x] && k++ < 99) x = by[x].parent; return x || ''; };
  own.forEach(o => { const j = rfOwnJob(o, role(o)); if (!j) return; const dx = o.p.x - (mx || 0); O.push({o, r: j.r, at: j.at, sure: j.sure, s: /^(tip|twist)$/.test(j.r) ? '' : Math.abs(dx) >= .003 * H ? (dx > 0 ? 'L' : 'R') : rfNameSide(o.name)}); });
  const G = {}; ids.forEach(n => { const j = rfBaseJob(n); if (!j) return; const side = /^(tip|twist)$/.test(j.r) ? '' : j.s, k = j.r + '|' + j.at + '|' + side; (G[k] = G[k] || {r: j.r, at: j.at, s: side, L: []}).L.push(n); });
  const off = new THREE.Vector3(), tv = new THREE.Vector3(), d = (n, x) => at[n] ? tv.copy(x.o.p).add(off).distanceTo(at[n]) : 1e3, spot = n => /Below|Crease|Corner/.test(n) ? 1 : 0,
    cost = (n, x) => d(n, x) + (rfNameUp(n) * rfNameUp(x.o.name) < 0 ? .5 * H : 0) + (spot(n) && !/below|crease|corner/i.test(x.o.name) ? .1 * H : 0),   // an upper lip never pairs with a lower one; the corner / crease spots only after the lips themselves
    near = (n, L) => L.reduce((a, x) => !a || cost(n, x) < cost(n, a) ? x : a, null);
  for (const k in G) { const g = G[k], zone = O.filter(x => x.r === g.r && x.at === g.at), mine = zone.filter(x => x.s === g.s), sure = mine.filter(x => x.sure); off.set(0, 0, 0);
    if (!mine.length) { if (zone.length && hold.test(g.r) && (!g.s || zone.every(x => !x.s))) g.L.forEach(n => { maybe[n] = near(n, zone).o.name; }); continue; }   // rigged by its sides only / its middle only
    if (RF_JOB_WHOLE.test(g.r)) { g.L.forEach(n => { (sure.length ? same : maybe)[n] = near(n, sure.length ? sure : mine).o.name; }); continue; }
    if (g.r === 'toe') { const B = toeRows(g.L, n => at[n], n => (EX[n] || '')), C = toeRows(mine, x => x.o.p, x => mine.find(y => y.o.name === x.o.parent) || '');   // the same number of toes: toe by toe from the big one, joint by joint
      if (B.length === C.length) { B.forEach((r, i) => r.forEach((n, k) => { same[n] = C[i][Math.min(k, C[i].length - 1)].o.name; })); continue; } }
    const pairs = [], usedN = {}, usedO = new Set(), L = g.L.filter(n => at[n] && n !== 'Jaw'); off.set(0, 0, 0);
    if (L.length) { mine.forEach(x => off.addScaledVector(x.o.p, -1 / mine.length)); L.forEach(n => off.addScaledVector(at[n], 1 / L.length)); }   // the zone as a whole laid over the base's: only the layout inside it counts
    g.L.forEach(n => mine.forEach(x => pairs.push([n, x, n === 'Jaw' ? -1 : cost(n, x)])));   // the jaw itself first: the bones round it come after
    pairs.sort((a, b) => a[2] - b[2] || d(a[0], a[1]) - d(b[0], b[1])).forEach(([n, x]) => { if (usedN[n] || usedO.has(x)) return; usedN[n] = 1; usedO.add(x); (x.sure ? same : maybe)[n] = x.o.name; });
    g.L.forEach(n => { if (!usedN[n] && !/^(jaw|chin)$/.test(g.r)) maybe[n] = near(n, mine).o.name; }); }
  return {same, maybe}; }
/* the base bones a rig file says the body already has: rig.base_same {base bone: own bone}. They are never added; their
   children (and any skin stored on them) go to the body's own bone */
function rfSameBone(rig, n, find) { const o = rig && rig.base_same && rig.base_same[n]; return o ? find(o) : null; }
/* ---- "From Lucia" skin weights: a body takes the reference body's own (artist) skin weights.
   src = {pos: Float32Array (model space), si, sw (n x 4), bones: [names], role: Uint8Array per vertex (its main game
   bone, index into RF_BONES)}, built by rfTransferSource from the reference scene's body mesh (its largest skinned
   mesh: her hair, clothes and lashes carry other weights). dst: one mesh's model-space positions + index + normals,
   with the body's joints J. Each vertex is first carried into the reference body like skinning: every bone's move
   (body segment -> her segment, turned and scaled) blended by the vertex's auto weights (rfAutoWeights: soft joints,
   smoothing, one connected piece per limb), so the mapping has no seams. There it takes the inverse-distance mix of
   the 4 nearest reference vertices whose main bone is one of its own auto bones or next to one (a hip never takes a
   hanging hand's weights), smoothed along the skin (opt.smooth passes, default 4). Weights on reference bones the rig
   base doesn't skin go to the bone above them.
   Returns {bones, si, sw} like rfAutoWeights (for rfPackSkin). */
const RF_BI = {}; RF_BONES.forEach(([n], i) => { RF_BI[n] = i; });
const rfComp = (a, i, k) => k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i);   // (r128 has no getComponent)
function rfTransferSource(scene, id) { const tpl = rfTpl(id), pos = [], si = [], sw = [], role = [], names = [], idx = {};
  scene.updateMatrixWorld(true); const ri = scene.matrixWorld.clone().invert(), v = new THREE.Vector3();
  const keep = b => { let x = b; while (x && x.isBone) { const c = rtCanon(x.name); if (tpl.deform[c]) return c; x = x.parent; } return 'Hips'; };
  const main = b => { let x = b; while (x && x.isBone) { const c = rtCanon(x.name); if (RF_PARENT[c] !== undefined) return c; x = x.parent; } return 'Hips'; };
  // her body: the skinned mesh with the most points (not hair / clothes / lashes), all of its primitives (a multi-material mesh loads as a group of them)
  const NOT_SKIN = RF_NOT_SKIN;
  const groups = new Map(); scene.traverse(m => { if (!m.isSkinnedMesh || !m.geometry.attributes.skinIndex || NOT_SKIN.test(m.name) || m.parent && NOT_SKIN.test(m.parent.name)) return; const k = m.parent && !m.parent.isBone && m.parent !== scene && m.parent.children.every(c => c.isMesh) ? m.parent : m;
    const e = groups.get(k) || {n: 0, list: []}; e.n += m.geometry.attributes.position.count; e.list.push(m); groups.set(k, e); });
  let body = null; groups.forEach(e => { if (!body || e.n > body.n) body = e; });
  (body ? body.list : []).forEach(m => { const g = m.geometry, P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight, M = ri.clone().multiply(m.matrixWorld);
    const bk = m.skeleton.bones.map(b => { const k = keep(b); if (idx[k] === undefined) { idx[k] = names.length; names.push(k); } return idx[k]; }), br = m.skeleton.bones.map(main);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); pos.push(v.x, v.y, v.z); const acc = {};
      for (let k = 0; k < 4; k++) { const w = rfComp(W, i, k), j = rfComp(I, i, k); si.push(bk[j]); sw.push(w); acc[br[j]] = (acc[br[j]] || 0) + w; }
      let top = 'Hips', tw = -1; for (const r in acc) if (acc[r] > tw) { tw = acc[r]; top = r; } role.push(RF_BI[top] || 0); } });
  return {pos: Float32Array.from(pos), si: Uint16Array.from(si), sw: Float32Array.from(sw), role: Uint8Array.from(role), bones: names}; }
function rfTransferWeights(J, src, pos, index, opt) {
  opt = opt || {}; const R0 = opt.rest || RF_LUCIA_J, L = {}; for (const n in R0) if (Array.isArray(R0[n])) L[n] = new THREE.Vector3().fromArray(R0[n]);
  const lab = rfAutoWeights(J, pos, index, {normals: opt.normals}), n = pos.length / 3;
  const cell = .03, grid = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, ns = src.pos.length / 3;
  for (let i = 0; i < ns; i++) { const k = key(Math.floor(src.pos[i * 3] / cell), Math.floor(src.pos[i * 3 + 1] / cell), Math.floor(src.pos[i * 3 + 2] / cell)); let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(i); }
  // bones next to each game bone (itself, parent, children): which reference vertices a vertex weighted to it may take from
  const near = {}; RF_BONES.forEach(([b, p]) => { (near[b] = near[b] || new Set()).add(RF_BI[b]); if (p) { near[b].add(RF_BI[p]); (near[p] = near[p] || new Set()).add(RF_BI[b]); } });
  const frames = {}, frameOf = b => { if (frames[b] !== undefined) return frames[b]; const t = rfTail(b); if (!(t && J[b] && J[t] && L[b] && L[t])) return frames[b] = RF_PARENT[b] ? frameOf(RF_PARENT[b]) : null;
      const fb = rfSegFrame(J[b], J[t]), fl = rfSegFrame(L[b], L[t]), k = fl.len / fb.len;   // body point -> the same spot on her: into the body's segment frame, scaled, out of hers
      return frames[b] = new THREE.Matrix4().makeTranslation(fl.o.x, fl.o.y, fl.o.z).multiply(fl.m).multiply(new THREE.Matrix4().makeScale(k, k, k))
        .multiply(fb.m.clone().transpose()).multiply(new THREE.Matrix4().makeTranslation(-fb.o.x, -fb.o.y, -fb.o.z)); };
  const out = {bones: src.bones.slice(), si: new Uint16Array(n * 4), sw: new Float32Array(n * 4)}, nb = out.bones.length, dense = new Float32Array(n * nb), p = new THREE.Vector3(), q = new THREE.Vector3(), tv = new THREE.Vector3(), acc = new Map();
  for (let i = 0; i < n; i++) { p.fromArray(pos, i * 3); q.set(0, 0, 0); let wt = 0; const ok = new Set();
    for (let k = 0; k < 4; k++) { const w = lab.sw[i * 4 + k]; if (!(w > 0)) continue; const bn = lab.bones[lab.si[i * 4 + k]], F = frameOf(bn);
      if (w > .02 && near[bn]) near[bn].forEach(x => ok.add(x)); if (F) { q.addScaledVector(tv.copy(p).applyMatrix4(F), w); wt += w; } }
    if (wt > 0) p.copy(q.multiplyScalar(1 / wt));
    const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell), cz = Math.floor(p.z / cell); let best = [], any = [];
    for (let r = 0; r < 10; r++) { for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
        if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== r) continue; const c = grid.get(key(cx + x, cy + y, cz + z)); if (!c) continue;
        for (const j of c) { const d = (src.pos[j * 3] - p.x) ** 2 + (src.pos[j * 3 + 1] - p.y) ** 2 + (src.pos[j * 3 + 2] - p.z) ** 2; (ok.has(src.role[j]) ? best : any).push([d, j]); } }
      if (best.length >= 4 && r >= 1) break; }
    if (best.length < 4) best = best.concat(any);
    best.sort((a, b) => a[0] - b[0]); acc.clear();
    best.slice(0, 4).forEach(([d, j]) => { const w = 1 / (Math.sqrt(d) + 1e-4); for (let k = 0; k < 4; k++) { const sw = src.sw[j * 4 + k]; if (sw > 0) acc.set(src.si[j * 4 + k], (acc.get(src.si[j * 4 + k]) || 0) + sw * w); } });
    if (!acc.size) { const bn = lab.bones[lab.label[i]], b = out.bones.indexOf(bn); acc.set(b >= 0 ? b : out.bones.indexOf('Hips') >= 0 ? out.bones.indexOf('Hips') : 0, 1); }
    const tot = [...acc.values()].reduce((s, w) => s + w, 0); acc.forEach((w, b) => { dense[i * nb + b] = w / tot; }); }
  // smoothing along the skin (welded points, so UV seams never split), then the 4 strongest, normalised
  let lo = Infinity, hi = -Infinity; for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
  const q5 = 1e-5 * Math.max(1e-6, hi - lo);
  const wk = new Map(), wid = new Int32Array(n); let nw = 0;
  for (let i = 0; i < n; i++) { const k = Math.round(pos[i * 3] / q5) + ',' + Math.round(pos[i * 3 + 1] / q5) + ',' + Math.round(pos[i * 3 + 2] / q5); let w = wk.get(k); if (w === undefined) { w = nw++; wk.set(k, w); } wid[i] = w; }
  let D = new Float32Array(nw * nb), cnt = new Float32Array(nw); for (let i = 0; i < n; i++) { const w = wid[i]; cnt[w]++; for (let b = 0; b < nb; b++) D[w * nb + b] += dense[i * nb + b]; }
  for (let w = 0; w < nw; w++) for (let b = 0; b < nb; b++) D[w * nb + b] /= cnt[w];
  const nbr = Array.from({length: nw}, () => new Set()), nt = index ? index.length / 3 : n / 3;
  for (let t = 0; t < nt; t++) { const a = wid[index ? index[t * 3] : t * 3], b = wid[index ? index[t * 3 + 1] : t * 3 + 1], c = wid[index ? index[t * 3 + 2] : t * 3 + 2]; nbr[a].add(b).add(c); nbr[b].add(a).add(c); nbr[c].add(a).add(b); }
  for (let pass = 0; pass < (opt.smooth != null ? opt.smooth : 4); pass++) { const N = new Float32Array(nw * nb);
    for (let w = 0; w < nw; w++) { const L2 = nbr[w]; for (let b = 0; b < nb; b++) { let m = 0; L2.forEach(x => { m += D[x * nb + b]; }); N[w * nb + b] = L2.size ? .5 * D[w * nb + b] + .5 * m / L2.size : D[w * nb + b]; } }
    D = N; }
  for (let i = 0; i < n; i++) { const w = wid[i], top = []; for (let b = 0; b < nb; b++) { const v = D[w * nb + b]; if (v > 1e-4) top.push([b, v]); }
    top.sort((a, b) => b[1] - a[1]); top.length = Math.min(4, top.length); const tot = top.reduce((s, e) => s + e[1], 0) || 1;
    top.forEach(([b, v], k) => { out.si[i * 4 + k] = b; out.sw[i * 4 + k] = v / tot; }); }
  return out; }
/* ---- base64 <-> typed arrays (the stored skin weights) ---- */
function rfB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function rfUnB64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

/* bones of a scene by canonical name (first found wins) */
function rfBoneMap(scene) { const out = {}; scene.traverse(o => { if (!o.isBone) return; const c = rtCanon(o.name); if (!out[c]) out[c] = o; }); return out; }
/* the skinned / plain meshes of a scene that make up the body (not bones, not helpers) */
function rfMeshes(scene) { const out = []; scene.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position) out.push(o); }); return out; }
/* model-space joint positions of a scene as it is now (template names; missing joints left out) */
function rfJointsOf(scene) { scene.updateMatrixWorld(true); const ri = scene.matrixWorld.clone().invert(), B = rfBoneMap(scene), J = {};
  RF_BONES.forEach(([n]) => { if (B[n]) J[n] = B[n].getWorldPosition(new THREE.Vector3()).applyMatrix4(ri).toArray(); }); return J; }

/* Apply a rig (the .rig.json object) to a freshly parsed base scene, in place. Returns {added, moved, skinned}.
   scene.userData.rfFix = {canonical name: Matrix4 inv(new rest) * old rest}: parts made for the old rest (hair,
   clothes) multiply their own inverse binds by it so they stay where they were (char3d.js c3dWrap). */
function rfApply(scene, rig) {
  if (!scene || !rig || rig.format !== RF_FORMAT) return null;
  scene.updateMatrixWorld(true);
  const S = scene.matrixWorld, Si = S.clone().invert(), B = rfBoneMap(scene), old = new Map(), info = {added: 0, moved: 0, skinned: 0};
  scene.traverse(o => { if (o.isBone) old.set(o, o.matrixWorld.clone()); });
  // 1. the template's missing bones (under their parent; same world rotation as it)
  //    A bone the body has under another name (rig.base_same) is not added: what hangs from it goes to the body's own.
  //    Bones of another base the rig was saved with stay (picking a base only ever adds)
  let root = B.Hips ? B.Hips.parent : scene; const byName = n => { let f = null; scene.traverse(o => { if (!f && o.isBone && o.name === n) f = o; }); return f; }, same = n => rfSameBone(rig, n, byName);
  const T = rfTpl(rig.template), addB = T.bones.concat(...Object.values(RF_TEMPLATES).filter(t => t !== T).map(t => t.bones.filter(([n]) => T.parent[n] === undefined)));
  addB.forEach(([n, p]) => { if (B[n] || !rig.joints || !rig.joints[n] || same(n)) return; let par = p ? B[p] || same(p) : root; while (!par && p) { p = RF_LUCIA_PARENT[p]; par = p ? B[p] || same(p) : root; } if (!par) return;
    const b = new THREE.Bone(); b.name = n; b.userData.rfAdded = true; if (RF_PARENT[n] === undefined) b.userData.rtOwn = true;   // a rig base's extra bone (Lucia's): follows the game bone above it
    par.add(b); b.updateMatrixWorld(true); B[n] = b; old.set(b, null); info.added++; });
  // 1b. bones added by hand in Rig Studio 3D ("Add new bone", Daniel 2026-12-27): rig.new_bones = [{name, parent, deform}],
  //     parents first. A real bone under its parent, its own name kept (rtCanon leaves it as it is); deform false = an
  //     anchor (an attach point: no skin is painted on it). Clips leave it following its parent (rtOwn)
  const nref = new Map(); rfNewBones(rig).forEach(e => { const n = e.name; if (B[n] || byName(n) || !rig.joints || !rig.joints[n]) return; const par = B[e.parent] || byName(e.parent) || same(e.parent); if (!par) return;
    const b = new THREE.Bone(); b.name = n; b.userData.rfAdded = b.userData.rfNew = b.userData.rtOwn = true; if (e.deform === false) b.userData.rfAnchor = true;
    par.add(b); b.updateMatrixWorld(true); B[n] = b; old.set(b, null); info.added++; info.new_bones = (info.new_bones || 0) + 1;
    const r0 = old.get(par) || nref.get(par); if (r0) nref.set(b, r0); });   // its rest turn is read from the parent's ORIGINAL rest (rig.rot is a turn from there), never twice
  // 2. new world matrices, parents first: a template joint goes to its new spot keeping its world rotation / scale;
  //    any other bone keeps its local transform (follows its parent)
  const want = new Map(), tp = new THREE.Vector3(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
  const visit = o => { if (o.isBone) { const par = o.parent, PW = want.get(par) || par.matrixWorld; let c = rtCanon(o.name), j = rig.joints && rig.joints[c];
      if (!(j && B[c] === o)) { c = o.name; j = rig.joints && RF_PARENT[c] === undefined ? rig.joints[c] : null; }   // an original rig's own bone, by its own name
      let W;
      if (j) { const ref = old.get(o) || nref.get(o) || PW; ref.decompose(tp, tq, ts); tp.fromArray(j).applyMatrix4(S);
        const r = rig.rot && rig.rot[c]; if (r) tq.premultiply(rfModelQ(S, r));   // turned in Rig Studio: its rest orientation turns too
        W = new THREE.Matrix4().compose(tp, tq, ts); }
      else { o.updateMatrix(); W = PW.clone().multiply(o.matrix); }
      want.set(o, W); }
    o.children.forEach(visit); };
  visit(scene);
  want.forEach((W, o) => { const PW = want.get(o.parent) || o.parent.matrixWorld; const L = PW.clone().invert().multiply(W);
    L.decompose(o.position, o.quaternion, o.scale); });
  scene.updateMatrixWorld(true);
  const fix = {}; want.forEach((W, o) => { const O = old.get(o); if (!O) return; const F = W.clone().invert().multiply(O);
    if (!F.equals(new THREE.Matrix4())) { fix[rtCanon(o.name)] = F; info.moved++; o.userData.rfBind = F.toArray(); } });   // rfBind: where the skin really sits under a moved bone (face3d.js turns the face about it)
  scene.userData.rfFix = fix; scene.userData.rfRig = rig;   // the whole rig (char3d.js reads its face section)
  // 3. every mesh: keep weights (inverse binds corrected) or take the stored auto / painted weights (new skeleton).
  //    A stored bone name is the bone's canonical name, else (two bones share one: Weight Studio 3D saves the bone's
  //    own name then) its own name
  rfMeshes(scene).forEach((m, mi) => { const sk = rig.skin && (rig.skin[m.name] || rig.skin['#' + mi]);
    if (m.isSkinnedMesh) { const bones = m.skeleton.bones, inv = m.skeleton.boneInverses;
      const corr = bones.map((b, j) => { const O = old.get(b); return O ? O.clone().multiply(inv[j]) : null; });   // rest-to-bind offset of each bone (I when bound at rest)
      const C0 = corr.find(Boolean) || new THREE.Matrix4();
      if (sk && sk.n === m.geometry.attributes.position.count) {
        const nb = sk.bones.map(n => B[n] || byName(n) || same(n)); if (nb.some(b => !b)) return;
        const D = rfSkinData(sk); if (!(rig.painted && rig.painted.face)) info.face = (info.face || 0) + rfFaceBack(m, D, nb);
        const ninv = nb.map(b => { const j = bones.indexOf(b); return want.get(b).clone().invert().multiply(j >= 0 && corr[j] ? corr[j] : C0); });
        rfSetSkin(m.geometry, D); m.bind(new THREE.Skeleton(nb, ninv), m.bindMatrix); info.skinned++; }
      else { bones.forEach((b, j) => { if (corr[j]) inv[j].copy(want.get(b) || b.matrixWorld).invert().multiply(corr[j]); }); } }
    else if (sk && sk.n === m.geometry.attributes.position.count) {   // a plain mesh becomes skinned (a body that came without a rig)
      const nb = sk.bones.map(n => B[n] || byName(n) || same(n)); if (nb.some(b => !b)) return;
      const sm = new THREE.SkinnedMesh(m.geometry, m.material); sm.name = m.name; sm.position.copy(m.position); sm.quaternion.copy(m.quaternion); sm.scale.copy(m.scale);
      m.parent.add(sm); m.parent.remove(m); sm.updateMatrixWorld(true);
      rfSetSkin(sm.geometry, rfSkinData(sk)); sm.bind(new THREE.Skeleton(nb, nb.map(b => want.get(b).clone().invert())), sm.matrixWorld.clone()); info.skinned++; } });
  // a part saved on a new bone (Asset Studio 3D: the body file can't hold a bone that only rfApply makes): bound to an
  // ancestor in the file and tagged userData.pb_ride = the new bone's name; re-bound to it here, at rest, all its skin on it
  rfMeshes(scene).forEach(m => { const n = m.userData && m.userData.pb_ride, b = n && m.isSkinnedMesh ? B[n] || byName(n) : null; if (!b || m.skeleton.bones.indexOf(b) >= 0) return;   // already on it (its skin painted in Weight Studio): as it is
    const g = m.geometry = m.geometry.clone(), k = g.attributes.position.count, I = new Uint16Array(k * 4), W = new Float32Array(k * 4); for (let i = 0; i < k; i++) W[i * 4] = 1;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));   // the whole part on that one bone
    scene.updateMatrixWorld(true); m.bind(new THREE.Skeleton([b]), m.bindMatrix); info.rides = (info.rides || 0) + 1; });
  info.glutes = rfGluteScene(scene);   // glute bones with no skin yet: carved as Freya's (rfGluteCarve)
  rfMeshes(scene).forEach(m => { if (rfPieceOff(rig, m.name)) { m.visible = false; m.userData.rfOff = true; info.off = (info.off || 0) + 1; } });
  try { info.breast_base = rfBaseScene(scene, rig); } catch (e) { console.warn('breast base: could not build', e); rfBaseFail(scene, rig); }   // the breast base set (off unless rig.breast_base.on)
  return info; }
/* rig.new_bones as a clean list (Rig Studio 3D "Add new bone"): [{name, parent, deform}], bad entries left out */
function rfNewBones(rig) { const L = rig && Array.isArray(rig.new_bones) ? rig.new_bones : []; return L.filter(e => e && typeof e.name === 'string' && e.name && typeof e.parent === 'string' && e.parent); }
/* pieces a base opens without (Daniel 2026-12-19): rig.pieces_off = mesh names as three.js names them (each material
   of a multi-material mesh by its own name). Hidden in every studio and the game; the .glb keeps them, its weights
   untouched, so ticking one back on brings it back. Set from Character Studio 3D (Parts tab) or Weight Studio 3D */
function rfPieceOff(rig, name) { return !!(rig && Array.isArray(rig.pieces_off) && name && rig.pieces_off.indexOf(name) >= 0); }
/* a model-space rotation (stored [x, y, z, w]) as a world rotation (scene matrix S) */
function rfModelQ(S, r) { const sq = new THREE.Quaternion(); S.decompose(new THREE.Vector3(), sq, new THREE.Vector3());
  return sq.clone().multiply(new THREE.Quaternion().fromArray(r)).multiply(sq.clone().invert()); }
/* Lips, lids, teeth ... keep the MODEL'S OWN weights (Daniel 2026-12-25: "the skinning of the models lips is poorly done
   and had bled unto each other"): saved weights that were generated or smoothed over a whole head hang the lips on the
   teeth bones and the lids on the eyeballs. Nothing shows until a face moves, then the mouth tears open as a slit. Every
   point the .glb gives to a face bone gets those weights back as the rig is applied, so a rig file saved long ago is right
   in every studio and the game without being changed; all other points stay as saved. A file saved by Weight Studio 3D since
   (painted.face) started from the right face, so it is used as saved. m = the mesh as loaded, D = the stored weights,
   nb = their bones; returns how many points changed. Same bones as v3/tools/face_weights_restore.py */
const RF_FACEB = /^(DEF-)?(lip|brow|jaw|lid|eyelid|squint|cheek|teeth|tongue|eye|nos|forehead|temple|chin|nasolabial|centerBrow|midNose|belowJaw|upperTeeth|lowerTeeth|upperFaceRig|lowerFaceRig)|^(Jaw|LeftEye|RightEye)$/;
/* per point: does the model itself give it to a face bone (more than 2 %)? null = no such point */
function rfFacePoints(m) { const g = m.geometry, I = g.attributes.skinIndex, W = g.attributes.skinWeight; if (!m.isSkinnedMesh || !I || !W) return null;
  const face = m.skeleton.bones.map(b => RF_FACEB.test(b.name)); if (!face.some(Boolean)) return null;
  const on = new Uint8Array(I.count); let any = 0; for (let i = 0; i < I.count; i++) { let t = 0, f = 0; for (let k = 0; k < 4; k++) { const w = rfComp(W, i, k); t += w; if (face[rfComp(I, i, k)]) f += w; } if (f > .02 * t) { on[i] = 1; any++; } }
  return any ? on : null; }
function rfFaceBack(m, D, nb) { const on = rfFacePoints(m); if (!on) return 0; const I = m.geometry.attributes.skinIndex, W = m.geometry.attributes.skinWeight, bones = m.skeleton.bones, at = new Map(); let changed = 0;
  nb.forEach((b, j) => { if (!at.has(b)) at.set(b, j); });
  for (let i = 0; i < D.n; i++) { if (!on[i]) continue; let t = 0, off = 0; for (let k = 0; k < 4; k++) t += rfComp(W, i, k);
    const was = {}; for (let k = 0; k < 4; k++) was[D.si[i * 4 + k]] = (was[D.si[i * 4 + k]] || 0) + D.sw[i * 4 + k];
    for (let k = 0; k < 4; k++) { const w = rfComp(W, i, k) / t, b = bones[rfComp(I, i, k)]; let j = 0; if (w > 0) { j = at.get(b); if (j === undefined) { j = nb.length; nb.push(b); D.bones.push(b.name); at.set(b, j); } was[j] = (was[j] || 0) - w; }
      D.si[i * 4 + k] = j; D.sw[i * 4 + k] = w > 0 ? w : 0; }
    for (const j in was) off = Math.max(off, Math.abs(was[j])); if (off > .002) changed++; }
  return changed; }
function rfSetSkin(g, D) {
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(D.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(D.sw, 4)); }
/* a stored skin entry -> {n, bones, si (Uint16, 4 per point), sw (Float32, normalised)}. Weights are bytes (w, /255:
   auto / From Lucia) or, from Weight Studio 3D, 16-bit (w16, /65535: painted weights keep their precision) */
function rfSkinData(sk) { const n = sk.n, j8 = rfUnB64(sk.j), J = Uint16Array.from(new Uint16Array(j8.buffer, j8.byteOffset, n * 4)), W = new Float32Array(n * 4);
  if (sk.w16) { const b = rfUnB64(sk.w16), w = new Uint16Array(b.buffer, b.byteOffset, n * 4); for (let i = 0; i < n * 4; i++) W[i] = w[i] / 65535; }
  else { const w8 = rfUnB64(sk.w); for (let i = 0; i < n * 4; i++) W[i] = w8[i] / 255; }
  for (let i = 0; i < n; i++) { let t = W[i * 4] + W[i * 4 + 1] + W[i * 4 + 2] + W[i * 4 + 3]; if (t <= 0) { W[i * 4] = 1; t = 1; } for (let k = 0; k < 4; k++) W[i * 4 + k] /= t; }
  return {n, bones: (sk.bones || []).slice(), si: J, sw: W}; }

/* mesh names that are not the body's own skin (hair, lashes, clothes: Lucia's bra is CP_Lousia_Bar) */
const RF_NOT_SKIN = /hair|lash|brow|bandana|earring|shoe|boot|bra\b|_bra|(^|_)bar(_|\d|$)|top|short|pant|skirt|dress|sock|glove|cloth|jacket|bikini|lingerie|underwear/i;
/* ---- glute bones (Daniel 2026-12-17: "add glute bones to the Lucia model and the general female base rig, the skin
   weighting applied automatically in the same fashion as Freya"). Freya's own rig (Rigify) has DEF-glute.L / .R hanging
   from the pelvis with the artist's weights; Lucia (DAZ) has none, so gluteL / gluteR are added (Female rig base +
   Lucia's rig.json) and their skin is carved here, at load, modelled on Freya's: a plateau of RF_GLUTE.w (Freya ~.55)
   inside an ellipsoid round the glute joint (Freya's radii, scaled by the thigh's length), fading out between e = .8 and
   1.15 (e = the ellipsoid distance), only behind the hip (the front of the hip / groin keeps its weights), never over the
   body's middle (the crack), and taken only from the pelvis / spine / that side's thigh weights (a hanging hand's skin
   never gives any). The glute joint sits at the centre of that skin, ~4 cm under the buttock's surface, as Freya's.
   Only when the glute bones carry no weight yet (Freya's own, a body painted elsewhere, keep theirs). The jiggle
   (rig.jiggle gluteL / gluteR, rfJiggleBake: coverage, crease, one point one part, still buffer) then reads these
   weights like Freya's. Rest pose unchanged: the glute bone follows the pelvis, its skin sits where it was. */
const RF_GLUTE = {w: .55, r: [.09, .12, .08], e0: .8, e1: 1.15, back: .086, thigh: .4075, side: {gluteL: 'Left', gluteR: 'Right'}};
const RF_GLUTE_FROM = /^(Hips|Spine|(Left|Right)UpLeg)$/;
/* the carve on plain weights: pos (n x 3) and J {Hips, LeftUpLeg, LeftLeg, RightUpLeg, RightLeg, gluteL, gluteR: Vector3} in
   one space; si / sw (n x 4, plain typed arrays) changed in place; role[k] = the game bone (RIG_SPEC name) of skin index
   k; gi = {gluteL: index, gluteR: index}. Returns the number of points that took glute weight */
const rfSmooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function rfGluteCarve(pos, n, si, sw, role, J, gi) { const G = [], ws = [0, 0, 0, 0, 0], ix = [0, 0, 0, 0, 0], ord = [0, 1, 2, 3, 4]; let cnt = 0;
  for (const g in RF_GLUTE.side) { const c = J[g], sd = RF_GLUTE.side[g], up = J[sd + 'UpLeg'], kn = J[sd + 'Leg'];
    if (!c || !up || gi[g] == null) continue; const k = kn ? Math.max(.3, Math.min(3, up.distanceTo(kn) / RF_GLUTE.thigh)) : 1;
    G.push({c, g: gi[g], sx: Math.sign(c.x - (J.Hips ? J.Hips.x : 0)) || (sd === 'Left' ? 1 : -1), mx: J.Hips ? J.Hips.x : 0, k, r: RF_GLUTE.r.map(r => r * k), from: new RegExp('^(Hips|Spine|' + sd + 'UpLeg)$')}); }
  if (!G.length) return 0;
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    for (const q of G) { const dx = (x - q.c.x) / q.r[0], dy = (y - q.c.y) / q.r[1], dz = (z - q.c.z) / q.r[2], e = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (e >= RF_GLUTE.e1) continue;
      let w = RF_GLUTE.w * (1 - rfSmooth(RF_GLUTE.e0, RF_GLUTE.e1, e))
        * rfSmooth(-.02 * q.k, .02 * q.k, q.c.z + RF_GLUTE.back * q.k - z)   // behind the hip only
        * rfSmooth(0, .01, (x - q.mx) * q.sx);   // its own side of the middle
      if (!(w > 1e-3)) continue;
      let have = 0; for (let s = 0; s < 4; s++) if (sw[i * 4 + s] > 0 && role[si[i * 4 + s]] && q.from.test(role[si[i * 4 + s]])) have += sw[i * 4 + s];
      if (!(have > 1e-3)) continue; w = Math.min(w, have); const keep = (have - w) / have;
      for (let s = 0; s < 4; s++) { ix[s] = si[i * 4 + s]; ws[s] = sw[i * 4 + s] * (sw[i * 4 + s] > 0 && role[si[i * 4 + s]] && q.from.test(role[si[i * 4 + s]]) ? keep : 1); }
      ix[4] = q.g; ws[4] = w; ord.sort((a, b) => ws[b] - ws[a]); let t = 0; for (let s = 0; s < 4; s++) t += ws[ord[s]]; t = t || 1;
      const ni = ord.slice(0, 4).map(o => ix[o]), nw = ord.slice(0, 4).map(o => ws[o] / t);
      for (let s = 0; s < 4; s++) { si[i * 4 + s] = ni[s]; sw[i * 4 + s] = nw[s]; } cnt++; break; } }
  return cnt; }
/* the game bone a bone belongs to (itself, else the nearest RIG_SPEC bone above it): Lucia's thigh twist -> LeftUpLeg */
function rfGameRole(b) { let x = b; while (x && x.isBone) { const c = rtCanon(x.name); if (RF_PARENT[c] !== undefined) return c; if (RF_GLUTE_NOT.test(x.name)) return null; x = x.parent; } return null; }
const RF_GLUTE_NOT = /skirt|hair|cloth|cape|coat|ribbon|tail|bust|breast|swing|jiggle/i;   // own bones that swing on their own (a skirt): their skin never gives to a glute
/* the carve on a loaded scene (rfApply's last step; Rig Studio's Test, Character Studio, the game, Rig Forge): the scene's
   gluteL / gluteR bones that no skin follows yet join each skinned mesh's skeleton (inverse bind from the pelvis's, so
   rest stays rest) and take their skin. Returns the number of points carved */
function rfGluteScene(scene) { const gb = {}; scene.traverse(o => { if (o.isBone && RF_GLUTE.side[rtCanon(o.name)]) gb[rtCanon(o.name)] = o; }); if (!Object.keys(gb).length) return 0;
  const meshes = []; scene.traverse(o => { if (o.isSkinnedMesh && o.skeleton && o.geometry.attributes.skinIndex && !/hair/i.test(o.name)) meshes.push(o); });
  // already weighted (an artist's glutes): leave them
  for (const m of meshes) { const W = m.geometry.attributes.skinWeight, I = m.geometry.attributes.skinIndex;
    for (const g in gb) { const j = m.skeleton.bones.indexOf(gb[g]); if (j < 0) continue; for (let i = 0; i < I.count; i++) for (let k = 0; k < 4; k++) if (rfComp(I, i, k) === j && rfComp(W, i, k) > 0) return 0; } }
  scene.updateMatrixWorld(true); let total = 0; const skels = new Map(), v = new THREE.Vector3(), M = new THREE.Matrix4();
  meshes.forEach(m => { const sk = m.skeleton, bones = sk.bones, hi = bones.findIndex(b => rtCanon(b.name) === 'Hips'); if (hi < 0) return;
    let S = skels.get(sk); if (!S) { const corr = M.copy(bones[hi].matrixWorld).multiply(sk.boneInverses[hi]).clone();   // the pelvis's rest-to-bind offset
      const nb = bones.slice(), ni = sk.boneInverses.map(x => x.clone()), gi = {};
      for (const g in gb) { let j = nb.indexOf(gb[g]); if (j < 0) { j = nb.length; nb.push(gb[g]); ni.push(gb[g].matrixWorld.clone().invert().multiply(corr)); } gi[g] = j; }
      const J = {}; nb.forEach((b, j) => { const c = rtCanon(b.name); if (/^(Hips|(Left|Right)(UpLeg|Leg)|glute[LR])$/.test(c) && !J[c]) J[c] = new THREE.Vector3().setFromMatrixPosition(M.copy(ni[j]).invert()); });
      S = {nb, ni, gi, J, role: nb.map(rfGameRole), sk: null, used: false}; skels.set(sk, S); }
    const g = m.geometry, P = g.attributes.position, n = P.count, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix).toArray(pos, i * 3);
    const W = rfJigPlain(g), c = rfGluteCarve(pos, n, W.si, W.sw, S.role, S.J, S.gi); if (!c) return;
    g.attributes.skinIndex.needsUpdate = g.attributes.skinWeight.needsUpdate = true; total += c;
    if (!S.sk) S.sk = new THREE.Skeleton(S.nb, S.ni); m.bind(S.sk, m.bindMatrix); });
  // the other meshes on a skeleton that changed share the new one (same bone order, glutes appended)
  meshes.forEach(m => { const S = skels.get(m.skeleton); if (S && S.sk && m.skeleton !== S.sk) m.bind(S.sk, m.bindMatrix); });
  return total; }
/* ================================================================== auto skin weights =========================
   Industry auto-riggers (Mixamo, AccuRig, Blender's bone heat after Baran & Popovic's Pinocchio) give each skin point to
   the bones it can "see", softly blended over the joints. This is a simple, predictable version of that:
   1. each vertex takes its nearest bone segment (vertices welded by position, so UV seams never split a region);
   2. per limb (arm / leg / trunk) only the largest connected piece of skin is kept: a patch cut off from the rest of its
      limb (thigh skin next to a hanging hand, waist skin under a hand on the hip) goes to the limb around it;
   3. over each joint the weight fades from the parent to the child across the plane that halves the bend, over
      soft x the limb's own thickness (elbows, knees fold on a crease, not a cut);
   4. a few smoothing passes along the skin (welded mesh), then the 4 strongest weights, normalised.
   J = {name: Vector3 (model space)}, pos = Float32Array of model-space positions, index = triangle indices or null,
   opt.normals = model-space vertex normals (optional: lets a bone own only skin it sits behind).
   Returns {bones: [names], si: Uint16Array(n*4), sw: Float32Array(n*4), label: Int16Array(n) (bone index per vertex)} */
function rfAutoWeights(J, pos, index, opt) {
  opt = Object.assign({soft: .8, smooth: 6}, opt || {});
  const n = pos.length / 3, names = RF_BONES.filter(([b, , d]) => d && J[b] && J[rfTail(b)]).map(b => b[0]), nb = names.length, bi = {};
  names.forEach((b, i) => { bi[b] = i; });
  const A = names.map(b => J[b]), D = names.map(b => J[rfTail(b)].clone().sub(J[b])), L2 = D.map(d => Math.max(1e-12, d.lengthSq()));
  const limb = names.map(rfLimb), par = names.map(b => { let p = RF_PARENT[b]; while (p && bi[p] === undefined) p = RF_PARENT[p]; return p ? bi[p] : -1; });
  // weld + neighbours
  let lo = Infinity, hi = -Infinity; for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
  const H = Math.max(1e-6, hi - lo), q = H * 1e-5, key = new Map(), wid = new Int32Array(n); let nw = 0;
  for (let i = 0; i < n; i++) { const k = Math.round(pos[i * 3] / q) + ',' + Math.round(pos[i * 3 + 1] / q) + ',' + Math.round(pos[i * 3 + 2] / q);
    let w = key.get(k); if (w === undefined) { w = nw++; key.set(k, w); } wid[i] = w; }
  const P = new Float32Array(nw * 3); for (let i = 0; i < n; i++) { P[wid[i] * 3] = pos[i * 3]; P[wid[i] * 3 + 1] = pos[i * 3 + 1]; P[wid[i] * 3 + 2] = pos[i * 3 + 2]; }
  const nbSet = Array.from({length: nw}, () => new Set()), tri = index ? index : null, nt = tri ? tri.length / 3 : n / 3;
  for (let t = 0; t < nt; t++) { const a = wid[tri ? tri[t * 3] : t * 3], b = wid[tri ? tri[t * 3 + 1] : t * 3 + 1], c = wid[tri ? tri[t * 3 + 2] : t * 3 + 2];
    nbSet[a].add(b).add(c); nbSet[b].add(a).add(c); nbSet[c].add(a).add(b); }
  const nbr = nbSet.map(s => Array.from(s));
  // welded normals (if given): a bone can only own skin it sits BEHIND (inside the body), a cheap stand-in for
  // Pinocchio's visibility test, so the side of the chest never goes to an arm hanging just outside it
  const NW = opt.normals ? new Float32Array(nw * 3) : null;
  if (NW) { for (let i = 0; i < n; i++) { const w = wid[i]; NW[w * 3] += opt.normals[i * 3]; NW[w * 3 + 1] += opt.normals[i * 3 + 1]; NW[w * 3 + 2] += opt.normals[i * 3 + 2]; }
    for (let w = 0; w < nw; w++) { const l = Math.hypot(NW[w * 3], NW[w * 3 + 1], NW[w * 3 + 2]) || 1; NW[w * 3] /= l; NW[w * 3 + 1] /= l; NW[w * 3 + 2] /= l; } }
  // 1. nearest segment it can see (optionally only among bones of one limb), unless that is more than `far` (12% of the
  //    skeleton's height) farther than the nearest one: then the nearest (small separate meshes, flipped normals)
  let jlo = Infinity, jhi = -Infinity; A.forEach((a, k) => { jlo = Math.min(jlo, a.y, a.y + D[k].y); jhi = Math.max(jhi, a.y, a.y + D[k].y); });
  const far = .12 * Math.max(1e-6, jhi - jlo);
  const v = new THREE.Vector3(), tmp = new THREE.Vector3(), nv = new THREE.Vector3();
  const nearest = (w, lim) => { v.fromArray(P, w * 3); if (NW) nv.fromArray(NW, w * 3); let best = -1, bd = Infinity, any = -1, ad = Infinity;
    for (let k = 0; k < nb; k++) { if (lim && limb[k] !== lim) continue; const t = Math.max(0, Math.min(1, tmp.copy(v).sub(A[k]).dot(D[k]) / L2[k]));
      tmp.copy(A[k]).addScaledVector(D[k], t); const d = tmp.distanceToSquared(v); if (d < ad) { ad = d; any = k; }
      if (NW && tmp.sub(v).dot(nv) > .15 * Math.sqrt(d)) continue;   // the bone is outside the skin here
      if (d < bd) { bd = d; best = k; } }
    return best >= 0 && Math.sqrt(bd) < Math.sqrt(ad) + far ? best : any; };   // a "visible" bone far off (fingers for a toe whose normals face away) is no answer
  const lab = new Int32Array(nw); for (let w = 0; w < nw; w++) lab[w] = nearest(w);
  // 2. one connected piece per limb
  for (let pass = 0; pass < 4; pass++) { const comp = new Int32Array(nw).fill(-1), parts = [];
    for (let s = 0; s < nw; s++) { if (comp[s] >= 0) continue; const g = limb[lab[s]], mem = [s], st = [s]; comp[s] = parts.length;
      while (st.length) { const x = st.pop(); for (const y of nbr[x]) if (comp[y] < 0 && limb[lab[y]] === g) { comp[y] = parts.length; st.push(y); mem.push(y); } }
      parts.push(mem); }
    const big = {}; parts.forEach((mem, k) => { const g = limb[lab[mem[0]]]; if (big[g] === undefined || mem.length > parts[big[g]].length) big[g] = k; });
    let moved = 0;
    parts.forEach((mem, k) => { const g = limb[lab[mem[0]]]; if (big[g] === k) return; const votes = {};
      mem.forEach(x => nbr[x].forEach(y => { if (comp[y] !== k) { const h = limb[lab[y]]; votes[h] = (votes[h] || 0) + 1; } }));
      let to = null, bv = 0; for (const h in votes) if (votes[h] > bv) { bv = votes[h]; to = h; }
      if (!to) return; mem.forEach(x => { lab[x] = nearest(x, to); }); moved += mem.length; });
    if (!moved) break; }
  // limb thickness per bone: median distance of its skin to its segment
  const rad = new Float32Array(nb), lists = names.map(() => []);
  for (let w = 0; w < nw; w++) { const k = lab[w]; v.fromArray(P, w * 3); const t = Math.max(0, Math.min(1, tmp.copy(v).sub(A[k]).dot(D[k]) / L2[k]));
    lists[k].push(tmp.copy(A[k]).addScaledVector(D[k], t).distanceTo(v)); }
  lists.forEach((l, k) => { l.sort((a, b) => a - b); rad[k] = l.length ? l[l.length >> 1] : Math.sqrt(L2[k]) * .25; });
  // 3. joint blends: a vertex of bone k fades to its parent across k's head joint, and to its nearest child across that child's joint
  const kids = names.map(() => []); par.forEach((p, k) => { if (p >= 0) kids[p].push(k); });
  const unit = names.map((b, k) => D[k].clone().normalize());
  const plane = k => { const p = par[k]; const inc = A[k].clone().sub(p >= 0 ? A[p] : A[k]); if (inc.lengthSq() < 1e-12) return unit[k].clone();
    return inc.normalize().add(unit[k]).normalize(); };
  const N = names.map((b, k) => plane(k));
  // ball joints (shoulder, hip, neck) swing far: they fade over a wider band than hinges (elbow, knee)
  const wide = names.map(b => /(Arm|UpLeg|Neck|Head)$/.test(b) && !/ForeArm$/.test(b) ? 1.6 : 1);
  for (let k = 0; k < nb; k++) rad[k] *= wide[k];
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const Wt = Array.from({length: nw}, () => new Map());
  for (let w = 0; w < nw; w++) { const k = lab[w], m = Wt[w]; v.fromArray(P, w * 3);
    let own = 1;
    if (par[k] >= 0) { const r = Math.max(1e-5, opt.soft * rad[k]), s = tmp.copy(v).sub(A[k]).dot(N[k]); const c = smooth(-r, r, s);
      if (c < 1) { m.set(par[k], (m.get(par[k]) || 0) + own * (1 - c)); own *= c; } }
    let bc = -1, bd = Infinity; kids[k].forEach(c => { const d = v.distanceToSquared(A[c]); if (d < bd) { bd = d; bc = c; } });
    if (bc >= 0) { const r = Math.max(1e-5, opt.soft * rad[bc]), s = tmp.copy(v).sub(A[bc]).dot(N[bc]); const c = smooth(-r, r, s);
      if (c > 0) { m.set(bc, (m.get(bc) || 0) + own * c); own *= 1 - c; } }
    m.set(k, (m.get(k) || 0) + own); }
  // 4. smoothing over the welded mesh (each vertex half its own, half its neighbours'). Only along the skin, so it
  //    softens the trunk / arm and trunk / leg seams but cannot reach a hand that merely touches a thigh
  for (let it = 0; it < opt.smooth; it++) { const next = new Array(nw);
    for (let w = 0; w < nw; w++) { const m = new Map(), ns = nbr[w];
      Wt[w].forEach((x, k) => m.set(k, x * .5)); const f = ns.length ? .5 / ns.length : 0;
      if (!ns.length) Wt[w].forEach((x, k) => m.set(k, x));
      ns.forEach(y => Wt[y].forEach((x, k) => m.set(k, (m.get(k) || 0) + x * f))); next[w] = m; }
    for (let w = 0; w < nw; w++) Wt[w] = next[w]; }
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), label = new Int16Array(n);
  const wsi = new Uint16Array(nw * 4), wsw = new Float32Array(nw * 4);
  for (let w = 0; w < nw; w++) { const e = Array.from(Wt[w].entries()).sort((a, b) => b[1] - a[1]).slice(0, 4); const t = e.reduce((s, x) => s + x[1], 0) || 1;
    e.forEach(([k, x], j) => { wsi[w * 4 + j] = k; wsw[w * 4 + j] = x / t; }); }
  for (let i = 0; i < n; i++) { const w = wid[i]; label[i] = lab[w]; for (let j = 0; j < 4; j++) { si[i * 4 + j] = wsi[w * 4 + j]; sw[i * 4 + j] = wsw[w * 4 + j]; } }
  return {bones: names, si, sw, label}; }
/* auto weights -> the stored form (bytes, base64) */
/* 16-bit form (Weight Studio 3D: painted weights): the rounding error is shared out so each point still sums to 1 */
function rfPackSkin16(W, n) { const w16 = new Uint16Array(n * 4); for (let i = 0; i < n; i++) { const o = i * 4;
    const q = [0, 1, 2, 3].map(k => Math.round(Math.max(0, W.sw[o + k]) * 65535)); const t = q.reduce((a, b) => a + b, 0); let big = 0; for (let k = 1; k < 4; k++) if (q[k] > q[big]) big = k; q[big] += 65535 - t; for (let k = 0; k < 4; k++) w16[o + k] = Math.max(0, Math.min(65535, q[k])); }
  const j16 = Uint16Array.from(W.si); return {n, bones: W.bones, j: rfB64(new Uint8Array(j16.buffer)), w16: rfB64(new Uint8Array(w16.buffer))}; }
function rfPackSkin(W, n) { const w8 = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { let rest = 255; const o = i * 4;
    const q = [0, 1, 2, 3].map(k => Math.round(W.sw[o + k] * 255)); const t = q.reduce((a, b) => a + b, 0); q[0] += rest - t; for (let k = 0; k < 4; k++) w8[o + k] = Math.max(0, q[k]); }
  const j16 = Uint16Array.from(W.si); return {n, bones: W.bones, j: rfB64(new Uint8Array(j16.buffer)), w: rfB64(w8)}; }

/* ================================================================== placement helpers (Rig Studio 3D) =========== */
/* the [in, out] spans of a ray through a closed body: hits sorted along the ray, paired in order */
function rfSpans(ray, meshes) { const rc = new THREE.Raycaster(ray.origin, ray.direction, 0, 1e4); const hits = rc.intersectObjects(meshes, false).map(h => h.distance).sort((a, b) => a - b);
  const d = []; hits.forEach(x => { if (!d.length || x - d[d.length - 1] > 1e-5) d.push(x); });
  const out = []; for (let i = 0; i + 1 < d.length; i += 2) out.push([d[i], d[i + 1]]); return out; }
/* move p to the middle of the body along dir (the span that holds it, else the nearest one within reach).
   Returns the span width (0 = nothing found). maxW skips spans wider than that (the torso when centring a limb) */
function rfCentreAlong(p, dir, meshes, reach, maxW) { const o = p.clone().addScaledVector(dir, -50), sp = rfSpans(new THREE.Ray(o, dir), meshes);
  let best = null, bd = Infinity; sp.forEach(([a, b]) => { const t = 50; const d = t < a ? a - t : t > b ? t - b : 0; if (d < bd && (!maxW || b - a <= maxW)) { bd = d; best = [a, b]; } });
  if (!best || bd > reach) return 0; p.copy(o).addScaledVector(dir, (best[0] + best[1]) / 2); return best[1] - best[0]; }
/* sensible spots for template joints a body is missing, from the ones it has (H = body height): fingers along the
   hand, toes to the front of the foot, head top, jaw, eyes. Rig Studio then centres them in the body. */
function rfGuessMissing(J, H) {
  const V = n => J[n] ? J[n].clone() : null, set = (n, p) => { if (!J[n] && p) J[n] = p; };
  const head = V('Head'), neck = V('Neck');
  if (head) { const hl = .12 * H; set('HeadTop_End', head.clone().add(new THREE.Vector3(0, hl * 1.05, 0)));
    set('Jaw', head.clone().add(new THREE.Vector3(0, hl * .12, hl * .12)));
    set('LeftEye', head.clone().add(new THREE.Vector3(.032 * H, hl * .45, hl * .42))); set('RightEye', head.clone().add(new THREE.Vector3(-.032 * H, hl * .45, hl * .42))); }
  ['Left', 'Right'].forEach(s => { const hand = V(s + 'Hand'), fore = V(s + 'ForeArm');
    if (hand && fore) { const a = hand.clone().sub(fore).normalize(), up = new THREE.Vector3(0, 0, 1), sd = up.sub(a.clone().multiplyScalar(up.dot(a))).normalize();
      const palm = .05 * H, seg = .021 * H, w = .042 * H;
      const off = {Index: .38, Middle: .12, Ring: -.13, Pinky: -.38}; const mid = V(s + 'HandMiddle1');
      const knuck = mid ? mid : hand.clone().addScaledVector(a, palm);
      for (const f in off) { const k1 = knuck.clone().addScaledVector(sd, off[f] * w).addScaledVector(a, f === 'Middle' ? 0 : f === 'Pinky' ? -.15 * seg : -.05 * seg);
        const L = f === 'Pinky' ? .75 : f === 'Middle' ? 1.05 : .95; for (let i = 1; i <= 4; i++) set(s + 'Hand' + f + i, k1.clone().addScaledVector(a, (i - 1) * seg * L)); }
      const t1 = hand.clone().addScaledVector(a, palm * .25).addScaledVector(sd, w * .45), td = a.clone().add(sd).normalize();
      for (let i = 1; i <= 4; i++) set(s + 'HandThumb' + i, t1.clone().addScaledVector(td, (i - 1) * seg * 1.05)); }
    const foot = V(s + 'Foot'); if (foot) { const toe = V(s + 'ToeBase') || foot.clone().add(new THREE.Vector3(0, -foot.y * .7, .09 * H)); toe.y = Math.min(toe.y, .015 * H); set(s + 'ToeBase', toe);
      set(s + 'Toe_End', new THREE.Vector3(toe.x, toe.y, toe.z + .045 * H)); } });
  if (!J.Spine1 && J.Spine && J.Spine2) J.Spine1 = J.Spine.clone().lerp(J.Spine2, .5);
  if (!J.Neck && head && J.Spine2) J.Neck = J.Spine2.clone().lerp(head, .6);
  return J; }
/* ---- Auto place (an unrigged or badly rigged standing body: feet on y = 0, facing +Z, arms down or in an A-pose).
   Joint spots follow common humanoid rigs (Mixamo / VRM / the reference viewers Daniel showed): hips just below the
   navel, thigh joints INSIDE the top of each thigh at the groin, knees / ankles in the middle of the leg, neck at its
   base, head at the top of the neck, clavicles beside the neck, the arm joint in the shoulder ball, elbows / wrists in
   the middle of the arm. The body is cut into thin height slices (surface samples); the legs are followed up from the
   feet slice by slice (so a hand hanging beside a thigh is never taken for it), the arms down from the armpits.
   Returns {name: Vector3} for the main joints (fingers / toes / face come from rfGuessMissing). */
function rfSurface(meshes, count) { const tris = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; let tot = 0;
  meshes.forEach(m => { const g = m.geometry, P = g.attributes.position, I = g.index ? g.index.array : null, nt = I ? I.length / 3 : P.count / 3, M = m.matrixWorld;
    for (let t = 0; t < nt; t++) { for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, I ? I[t * 3 + k] : t * 3 + k).applyMatrix4(M);
      const a = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).length() / 2; if (a <= 0) continue;
      tot += a; tris.push([v[0].clone(), v[1].clone(), v[2].clone(), tot]); } });
  const out = new Float32Array(count * 3); let s = 12345; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) { const r = rnd() * tot; let lo = 0, hi = tris.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (tris[m][3] < r) lo = m + 1; else hi = m; }
    const T = tris[lo]; let a = rnd(), b = rnd(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
    out[i * 3] = T[0].x + (T[1].x - T[0].x) * a + (T[2].x - T[0].x) * b; out[i * 3 + 1] = T[0].y + (T[1].y - T[0].y) * a + (T[2].y - T[0].y) * b; out[i * 3 + 2] = T[0].z + (T[1].z - T[0].z) * a + (T[2].z - T[0].z) * b; }
  return out; }
function rfAutoPlace(meshes) {
  const P = rfSurface(meshes, 160000), n = P.length / 3; let y0 = Infinity, y1 = -Infinity, xa = Infinity, xb = -Infinity;
  for (let i = 0; i < n; i++) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); xa = Math.min(xa, P[i * 3]); xb = Math.max(xb, P[i * 3]); }
  const H = y1 - y0, cx = (xa + xb) / 2, dy = .004 * H, gap = .008 * H, step = .005 * H, NS = Math.floor(H / step);
  const bins = Array.from({length: NS + 1}, () => []); for (let i = 0; i < n; i++) bins[Math.min(NS, Math.floor((P[i * 3 + 1] - y0) / step))].push(i);
  const slice = y => { const k = Math.round((y - y0) / step), pts = []; for (let j = k - 1; j <= k + 1; j++) if (bins[j]) bins[j].forEach(i => { if (Math.abs(P[i * 3 + 1] - y) < dy) pts.push(i); });
    pts.sort((a, b) => P[a * 3] - P[b * 3]); const cl = []; let cur = [];
    pts.forEach(i => { if (cur.length && P[i * 3] - P[cur[cur.length - 1] * 3] > gap) { cl.push(cur); cur = []; } cur.push(i); }); if (cur.length) cl.push(cur);
    return cl.filter(c => c.length >= 5).map(c => { let sx = 0, sz = 0, za = Infinity, zb = -Infinity; c.forEach(i => { sx += P[i * 3]; sz += P[i * 3 + 2]; za = Math.min(za, P[i * 3 + 2]); zb = Math.max(zb, P[i * 3 + 2]); });
      return {x0: P[c[0] * 3], x1: P[c[c.length - 1] * 3], x: sx / c.length, z: (za + zb) / 2, zs: za + (zb - za) * .42, w: P[c[c.length - 1] * 3] - P[c[0] * 3], d: zb - za, n: c.length}; }); };
  const at = (y, x, z) => new THREE.Vector3(x, y, z);
  // legs: from the ankles up, each side following the piece nearest its last centre, until both sides are one piece
  const legs = {L: [], R: []}; let crotch = null;
  { let yy = y0 + .04 * H, c = slice(yy).filter(p => Math.abs(p.x - cx) < .2 * H).sort((a, b) => a.x - b.x);
    if (c.length >= 2) { let l = c[c.length - 1], r = c[0];
      for (yy = y0 + .04 * H; yy < y0 + .7 * H; yy += step) { const s = slice(yy); if (!s.length) continue;
        const near = q => s.reduce((b, p) => !b || Math.abs(p.x - q.x) < Math.abs(b.x - q.x) ? p : b, null), nl = near(l), nr = near(r);
        if (nl === nr || Math.abs(nl.x - l.x) > .05 * H || Math.abs(nr.x - r.x) > .05 * H) { crotch = yy; break; }
        legs.L.push([yy, nl]); legs.R.push([yy, nr]); l = nl; r = nr; } } }
  if (crotch === null) crotch = y0 + .47 * H;
  // armpit: going down from the shoulders, the first height with pieces out on both sides of the trunk
  let armpit = y0 + .72 * H;
  for (let yy = y0 + .85 * H; yy > y0 + .55 * H; yy -= step) { const s = slice(yy); if (s.length >= 3 && s[0].x < cx - .06 * H && s[s.length - 1].x > cx + .06 * H) { armpit = yy; break; } }
  // neck: the thinnest trunk slice between the shoulders and the head
  let neck = null; for (let yy = y0 + .78 * H; yy < y0 + .94 * H; yy += step) { const s = slice(yy).filter(p => Math.abs(p.x - cx) < .08 * H); if (!s.length) continue;
    const w = Math.max(...s.map(p => p.x1)) - Math.min(...s.map(p => p.x0)); if (!neck || w < neck.w) neck = {y: yy, w, z: s.reduce((a, p) => a + p.z, 0) / s.length}; }
  if (!neck) neck = {y: y0 + .86 * H, w: .06 * H, z: 0};
  const trunk = y => { const s = slice(y).filter(p => Math.abs(p.x - cx) < .12 * H); if (!s.length) return null; const big = s.reduce((a, b) => a.n > b.n ? a : b); return big; };
  const J = {}, tz = y => { const t = trunk(y); return t ? t.zs : neck.z; };
  J.Hips = at(crotch + .055 * H, cx, tz(crotch + .055 * H));
  J.Neck = at(neck.y - .028 * H, cx, tz(neck.y - .028 * H)); J.Head = at(neck.y + .018 * H, cx, neck.z);
  const sp = [J.Hips.y, J.Neck.y]; ['Spine', 'Spine1', 'Spine2'].forEach((k, i) => { const y = sp[0] + (sp[1] - sp[0]) * [.22, .48, .76][i]; J[k] = at(y, cx, tz(y)); });
  // arms: the outermost pieces from the armpit down to the fingertips
  const arms = {L: [], R: []};
  { let l = null, r = null; for (let yy = armpit; yy > y0 + .2 * H; yy -= step) { const s = slice(yy); if (s.length < 2) continue;
      const ol = s[s.length - 1], or = s[0]; const okL = ol.x > cx + .05 * H && (!l || Math.abs(ol.x - l.x) < .04 * H), okR = or.x < cx - .05 * H && (!r || Math.abs(or.x - r.x) < .04 * H);
      if (okL) { arms.L.push([yy, ol]); l = ol; } if (okR) { arms.R.push([yy, or]); r = or; }
      if (!okL && !okR && l && r) break; } }
  ['L', 'R'].forEach(s => { const side = s === 'L' ? 'Left' : 'Right', sg = s === 'L' ? 1 : -1, A = arms[s], G = legs[s];
    if (A.length > 4) { const top = A[0][1], ext = A.map(([y, p]) => at(y, p.x, p.z)), L = [0];
      for (let i = 1; i < ext.length; i++) L.push(L[i - 1] + ext[i].distanceTo(ext[i - 1]));
      const shoulder = at(armpit + .035 * H, top.x - sg * .15 * top.w, top.z), tot = L[L.length - 1] + shoulder.distanceTo(ext[0]);
      const along = f => { let d = f * tot - shoulder.distanceTo(ext[0]); if (d <= 0) return shoulder.clone().lerp(ext[0], f * tot / shoulder.distanceTo(ext[0]));
        for (let i = 1; i < ext.length; i++) if (L[i] >= d) return ext[i - 1].clone().lerp(ext[i], (d - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1])); return ext[ext.length - 1].clone(); };
      J[side + 'Arm'] = shoulder; J[side + 'ForeArm'] = along(.42); J[side + 'Hand'] = along(.755); J[side + 'HandMiddle1'] = along(.875); J[side + 'HandMiddle4'] = ext[ext.length - 1].clone();
      // clavicle: level with the shoulder ball, beside the neck (a sloped clavicle makes every clip shrug: retarget.js lines bone directions up)
      J[side + 'Shoulder'] = at(shoulder.y + .004 * H, cx + (shoulder.x - cx) * .28, (shoulder.z + J.Neck.z) / 2 + .008 * H); }
    if (G.length > 4) { const yAt = y => { let b = G[0]; G.forEach(g => { if (Math.abs(g[0] - y) < Math.abs(b[0] - y)) b = g; }); return b[1]; };
      const narrow = (a, b) => { let best = null; G.forEach(([y, p]) => { if (y < y0 + a * H || y > y0 + b * H) return; if (!best || p.w < best[1].w) best = [y, p]; }); return best; };
      const kn = narrow(.24, .32) || [y0 + .28 * H, yAt(y0 + .28 * H)], an = narrow(.03, .075) || [y0 + .05 * H, yAt(y0 + .05 * H)];
      const th = yAt(crotch - .03 * H);
      J[side + 'UpLeg'] = at(crotch + .025 * H, th.x - sg * .1 * th.w, th.z); J[side + 'Leg'] = at(kn[0], kn[1].x, kn[1].z); J[side + 'Foot'] = at(an[0], an[1].x, an[1].z - .1 * an[1].d);
      let fz = -Infinity, fp = null; for (let i = 0; i < n; i++) if (P[i * 3 + 1] < y0 + .05 * H && Math.sign(P[i * 3] - cx) === sg && P[i * 3 + 2] > fz) { fz = P[i * 3 + 2]; fp = i; }
      if (fp !== null) { J[side + 'Toe_End'] = at(y0 + .01 * H, J[side + 'Foot'].x, fz); J[side + 'ToeBase'] = J[side + 'Foot'].clone().lerp(J[side + 'Toe_End'], .62); J[side + 'ToeBase'].y = y0 + .018 * H; } } });
  J.HeadTop_End = at(y1, cx, J.Head.z);
  return {J, H, crotch, armpit, neck: neck.y}; }
/* ---- Hands (Daniel 2026-12-16: "improve the rig placement, specifically for the hand and fingers").
   The hand is read from the mesh itself, the way auto-riggers find fingers. The skin past the wrist is welded into
   one surface and every vertex gets its walking distance over that skin from the wrist (geodesic: a finger is never
   mixed up with the one beside it, or the hand with a thigh it hangs beside). The merge tree of that distance (skin
   added from the farthest in, little bumps folded into the branch they sit on) gives one branch per free finger: its
   tip and the web where it joins the palm. A finger's centre line = the middle of its skin rings of equal walking
   distance (inside the finger, bent fingers too).
   Fingers sculpted together (the mannequins, fists, low-poly mitts) give fewer branches: those fingers are TRACED
   instead. The hand's middle line is followed from the wrist (each step re-centred in the hand's thickness, so it
   follows a curl), the knuckle row is found at the palm length of a real hand, the hand's width there is split into
   four fingers and each finger is followed out the same way to the skin at its tip (re-centred side to side as soon
   as it stands free).
   The joints sit on the centre lines at the bone lengths of a real hand, fitted to the artist rigs of the bases
   (VRoid, Lucia, Freya, Superhero, YW, QueChan: about 0.5-1 cm from them): the knuckle (MCP) back inside the palm
   from the web, then the middle and end joints (PIP, DIP) and the tip; the thumb's base (CMC) between the wrist and
   the thumb's own knuckle. The thumb = the branch whose web is nearest the wrist; the index = the finger beside it.
   J needs <side>ForeArm and <side>Hand. Returns {name: Vector3} for <side>HandThumb1..4, Index1..4 ... Pinky1..4
   (+ .how = 'branches' / 'traced'), or null when the mesh shows no hand there (then rfGuessMissing's guess). */
const RF_HAND_K = {web: .2, pip: .4, dip: .66, tipIn: .55, cmc: .32, tmcp: .16, tip3: .46,   // fitted to the artist rigs (rfHandFit)
  palm: .49, off: [-.015, 0, -.01, -.045], tlen: .6};   // traced: wrist -> middle knuckle / hand length, knuckle row offsets (index .. pinky), thumb length / middle's
function rfEig3(C) {   // symmetric 3x3 (array of 9) -> eigenvectors as columns sorted by eigenvalue (ascending), Jacobi
  const a = C.slice(), V = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let it = 0; it < 30; it++) { let p = 0, q = 1; if (Math.abs(a[2]) > Math.abs(a[p * 3 + q])) { p = 0; q = 2; } if (Math.abs(a[5]) > Math.abs(a[p * 3 + q])) { p = 1; q = 2; }
    const apq = a[p * 3 + q]; if (Math.abs(apq) < 1e-14) break; const th = (a[q * 3 + q] - a[p * 3 + p]) / (2 * apq), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < 3; k++) { const akp = a[k * 3 + p], akq = a[k * 3 + q]; a[k * 3 + p] = c * akp - s * akq; a[k * 3 + q] = s * akp + c * akq; }
    for (let k = 0; k < 3; k++) { const apk = a[p * 3 + k], aqk = a[q * 3 + k]; a[p * 3 + k] = c * apk - s * aqk; a[q * 3 + k] = s * apk + c * aqk; }
    for (let k = 0; k < 3; k++) { const vkp = V[k * 3 + p], vkq = V[k * 3 + q]; V[k * 3 + p] = c * vkp - s * vkq; V[k * 3 + q] = s * vkp + c * vkq; } }
  return [0, 1, 2].map(i => ({l: a[i * 4], v: new THREE.Vector3(V[i], V[3 + i], V[6 + i])})).sort((x, y) => x.l - y.l); }
/* a finger tip for an own rig that stops at the last joint: its last bone (a -> b) carried on to the skin, kept inside */
function rfOwnTip(a, b, meshes, H) { const d = b.clone().sub(a), L = d.length(); if (L < 1e-5) return null; d.divideScalar(L);
  meshes = meshes.filter(m => !/blade|sword|weapon|katana|shield|staff|spear|gun/i.test(m.name) && m.geometry.attributes.position.count >= 120);
  const sp = rfSpans(new THREE.Ray(b.clone().addScaledVector(d, -50), d), meshes).find(([x, y]) => x <= 50 + 1e-4 && y >= 50 - 1e-4);
  const e = sp ? sp[1] - 50 : L * .9; return b.clone().addScaledVector(d, Math.max(.003 * H, Math.min(e * .78, L * 1.4))); }
/* the wrist where the arm is narrowest between the forearm and the knuckles (Auto place's wrist is a share of the arm
   length): girth = thickness x width of the skin across the arm, centred there. J needs <side>ForeArm, <side>Hand and
   the knuckle <side>HandMiddle1 (rfHandFit). Returns a Vector3 or null */
function rfWristFit(meshes, J, side, H) { const F = J[side + 'ForeArm'], M = J[side + 'HandMiddle1'], W0 = J[side + 'Hand']; if (!F || !M || !W0) return null;
  meshes = meshes.filter(m => !/blade|sword|weapon|katana|shield|staff|spear|gun/i.test(m.name) && m.geometry.attributes.position.count >= 120);
  const d = M.clone().sub(F), L = d.length(); d.normalize(); const up = Math.abs(d.y) < .9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1), a = new THREE.Vector3().crossVectors(d, up).normalize(), b = new THREE.Vector3().crossVectors(d, a);
  const spanW = (p, dir) => { const o = p.clone().addScaledVector(dir, -50), sp = rfSpans(new THREE.Ray(o, dir), meshes).filter(([x, y]) => x <= 50 + .03 * H && y >= 50 - .03 * H); let best = null; sp.forEach(q => { const dd = Math.max(0, q[0] - 50, 50 - q[1]); if (!best || dd < best[2]) best = [q[0] - 50, q[1] - 50, dd]; }); return best; };
  let best = null; for (let t = .6; t <= .9; t += .015) { const p = F.clone().addScaledVector(d, t * L), s1 = spanW(p, a); if (!s1) continue; p.addScaledVector(a, (s1[0] + s1[1]) / 2); const s2 = spanW(p, b); if (!s2) continue;
    p.addScaledVector(b, (s2[0] + s2[1]) / 2); const gth = (s1[1] - s1[0]) * (s2[1] - s2[0]); if (!best || gth < best[0] * .97) best = [gth, p]; }
  return best ? best[1] : null; }
/* every finger joint inside the skin (3 rays across it, 2 of them inside); one that isn't is moved back along its
   bone toward the joint before it (the wrist for a base joint) to the nearest spot that is, else centred there */
function rfInside(q, meshes) { let c = 0; [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach(d => { const dir = new THREE.Vector3(...d), o = q.clone().addScaledVector(dir, -50);
  if (rfSpans(new THREE.Ray(o, dir), meshes).some(([a, b]) => a <= 50 && b >= 50)) c++; }); return c >= 2; }
function rfHandInside(out, meshes, side, Wr, H) {
  ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].forEach(f => { for (let i = 1; i <= 4; i++) { const n = side + 'Hand' + f + i, q = out[n]; if (!q || rfInside(q, meshes)) continue;
    const prev = i > 1 ? out[side + 'Hand' + f + (i - 1)] : Wr; let done = false;
    for (let t = .1; t <= 1.001 && !done; t += .1) { const c = q.clone().lerp(prev, t); if (rfInside(c, meshes)) { q.copy(c.lerp(prev, .1)); done = true; } }
    if (!done) { const d = q.clone().sub(prev).normalize(), up = Math.abs(d.y) < .9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), a = new THREE.Vector3().crossVectors(d, up).normalize(), b = new THREE.Vector3().crossVectors(d, a);
      rfCentreAlong(q, a, meshes, .01 * H); rfCentreAlong(q, b, meshes, .01 * H); } } });
  return out; }
function rfHandFit(meshes, J, side, H, dbg) {
  const Wr = J[side + 'Hand'], Fa = J[side + 'ForeArm']; if (!Wr || !Fa) return null;
  meshes = meshes.filter(m => !/blade|sword|weapon|katana|shield|staff|spear|gun/i.test(m.name) && m.geometry.attributes.position.count >= 120);   // the body, not a weapon in the hand
  const ax = Wr.clone().sub(Fa).normalize(), Rr = .17 * H, R2 = Rr * Rr, back = -.03 * H, q = 2e-4 * H, K = RF_HAND_K;
  // welded vertices of the hand region (any mesh) with their skin area, and the region's triangles (for rays)
  const key = new Map(), X = [], Y = [], Z = [], A = [], adj = [], tri = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], d = new THREE.Vector3();
  const vid = p => { d.subVectors(p, Wr); if (d.lengthSq() > R2 || d.dot(ax) < back) return -1;
    const k = Math.round(p.x / q) + ',' + Math.round(p.y / q) + ',' + Math.round(p.z / q); let i = key.get(k);
    if (i === undefined) { i = X.length; key.set(k, i); X.push(p.x); Y.push(p.y); Z.push(p.z); A.push(0); adj.push(new Map()); } return i; };
  meshes.forEach(m => { const g = m.geometry, P = g.attributes.position, I = g.index ? g.index.array : null, nt = I ? I.length / 3 : P.count / 3, M = m.matrixWorld, ids = [0, 0, 0];
    for (let t = 0; t < nt; t++) { for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, I ? I[t * 3 + k] : t * 3 + k).applyMatrix4(M);
      if (v[0].distanceToSquared(Wr) > R2 * 1.5 && v[1].distanceToSquared(Wr) > R2 * 1.5 && v[2].distanceToSquared(Wr) > R2 * 1.5) continue;
      let ok = 0, any = -1; for (let k = 0; k < 3; k++) { ids[k] = vid(v[k]); if (ids[k] >= 0) { ok++; any = ids[k]; } }
      if (any >= 0) tri.push(any, v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z); if (ok < 2) continue;
      const ar = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).length() / 6;
      for (let k = 0; k < 3; k++) { const a = ids[k], b = ids[(k + 1) % 3]; if (a >= 0) A[a] += ar; if (a < 0 || b < 0 || a === b) continue;
        const L = v[k].distanceTo(v[(k + 1) % 3]); adj[a].set(b, L); adj[b].set(a, L); } } });
  const n = X.length; if (n < 40) return null;
  const pt = i => new THREE.Vector3(X[i], Y[i], Z[i]), sOf = i => (X[i] - Wr.x) * ax.x + (Y[i] - Wr.y) * ax.y + (Z[i] - Wr.z) * ax.z;
  const span = (p, dir, reach) => { rc.set(p.clone().addScaledVector(dir, -Rr * 2), dir); rc.far = Rr * 4;
    const hs = rc.intersectObject(proxy, false).map(h => h.distance - Rr * 2).sort((a, b) => a - b), dd = []; hs.forEach(x => { if (!dd.length || x - dd[dd.length - 1] > 1e-5) dd.push(x); });
    let best = null, bd = Infinity; for (let i = 0; i + 1 < dd.length; i += 2) { const a = dd[i], b = dd[i + 1], o = a > 0 ? a : b < 0 ? -b : 0; if (o < bd) { bd = o; best = [a, b]; } }
    return best && bd <= (reach || 0) ? best : null; };
  // pieces of the region; the hand = the pieces whose wrist ring is centred on the wrist joint (not a thigh beside it)
  const comp = new Int32Array(n).fill(-1); let nc = 0; for (let i = 0; i < n; i++) { if (comp[i] >= 0) continue; const st = [i]; comp[i] = nc;
    while (st.length) { const a = st.pop(); adj[a].forEach((L, b) => { if (comp[b] < 0) { comp[b] = nc; st.push(b); } }); } nc++; }
  const sc = Array.from({length: nc}, () => ({x: 0, y: 0, z: 0, c: 0, lo: Infinity, hi: -Infinity, n: 0}));
  for (let i = 0; i < n; i++) { const c = sc[comp[i]], s = sOf(i); c.n++; c.lo = Math.min(c.lo, s); c.hi = Math.max(c.hi, s); if (Math.abs(s) < .012 * H) { c.x += X[i]; c.y += Y[i]; c.z += Z[i]; c.c++; } }
  let best = -1, bd = Infinity; sc.forEach((c, k) => { if (c.c < 4) return; const dd = Math.hypot(c.x / c.c - Wr.x, c.y / c.c - Wr.y, c.z / c.c - Wr.z); c.d = dd; if (dd < bd) { bd = dd; best = k; } });
  if (best < 0 || bd > .04 * H) return null;
  const keep = new Uint8Array(nc); sc.forEach((c, k) => { if (k === best || c.c >= 4 && c.d < bd + .015 * H && c.hi > .03 * H && c.hi < .14 * H) keep[k] = 1; });   // not a sword in the hand
  for (let pass = 0, more = true; more && pass < 6; pass++) { more = false; const kept = []; for (let i = 0; i < n; i++) if (keep[comp[i]]) kept.push(i);   // separate finger pieces (low-poly / segmented hands): join each island lying on the hand, piece after piece
    sc.forEach((c, k) => { if (keep[k] || c.n < 4 || c.lo < -.005 * H || c.hi - c.lo > .1 * H) return; let bi = -1, bj = -1, bb = (.008 * H) ** 2;
      const cut = c.lo + (c.hi - c.lo) * .3;   // from its near end, onto skin nearer the wrist (a segment joins the one before it, not the finger beside it)
      for (let i = 0; i < n; i++) { if (comp[i] !== k || sOf(i) > cut) continue; for (const j of kept) { if (sOf(j) > cut) continue; const dd = (X[i] - X[j]) ** 2 + (Y[i] - Y[j]) ** 2 + (Z[i] - Z[j]) ** 2; if (dd < bb) { bb = dd; bi = i; bj = j; } } }
      if (bi >= 0) { const L = Math.sqrt(bb); adj[bi].set(bj, L); adj[bj].set(bi, L); keep[k] = 2; more = true; } }); }
  // rays against the hand's own skin only (fast, and a thigh it rests on never pairs up with it): the span of skin holding p along dir, as offsets from p
  const tp = []; for (let i = 0; i < tri.length; i += 10) if (keep[comp[tri[i]]]) for (let k = 1; k < 10; k++) tp.push(tri[i + k]);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
  const proxy = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({side: THREE.DoubleSide})), rc = new THREE.Raycaster();
  // walking distance from the wrist ring
  const g = new Float64Array(n).fill(Infinity), heap = [], push = (i, dd) => { heap.push([dd, i]); let c = heap.length - 1; while (c) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  for (let i = 0; i < n; i++) if (keep[comp[i]] && sOf(i) <= 0) { g[i] = 0; push(i, 0); }
  while (heap.length) { const [dd, a] = pop(); if (dd > g[a]) continue; adj[a].forEach((L, b) => { if (keep[comp[b]] && dd + L < g[b]) { g[b] = dd + L; push(b, dd + L); } }); }
  const order = []; for (let i = 0; i < n; i++) if (g[i] < Infinity && sOf(i) > 0) order.push(i); if (order.length < 30) return null;
  order.sort((a, b) => g[b] - g[a]);
  // merge tree, farthest first; a branch that meets a taller one dies there (its persistence = its peak - that distance)
  const par = new Int32Array(n).fill(-1), peak = new Int32Array(n), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, dead = [];
  order.forEach(i => { par[i] = i; peak[i] = i; adj[i].forEach((L, b) => { if (par[b] < 0) return; const ra = find(i), rb = find(b); if (ra === rb) return;
    const [hi, lo] = g[peak[ra]] >= g[peak[rb]] ? [ra, rb] : [rb, ra]; dead.push({tip: peak[lo], per: g[peak[lo]] - g[i]}); par[lo] = hi; }); });
  const top = peak[find(order[0])], gmax = g[top];
  const tips = [top].concat(dead.filter(e => e.per > .016 * H && g[e.tip] > .25 * gmax).sort((a, b) => b.per - a.per).map(e => e.tip))
    .filter((t, k, arr) => arr.findIndex(u => pt(u).distanceTo(pt(t)) < .01 * H) === k).slice(0, 5);
  // pass 2: each vertex's branch (bumps folded into the branch they meet; where two branches meet = palm)
  const fid = new Int8Array(n).fill(-1), tipOf = new Map(), lab = new Int8Array(n), pend = new Map(), baseG = tips.map(() => -1); tips.forEach((t, k) => tipOf.set(t, k)); par.fill(-1);
  order.forEach(i => { par[i] = i; lab[i] = tipOf.has(i) ? tipOf.get(i) : -1; pend.set(i, lab[i] < 0 ? [i] : []); if (lab[i] >= 0) fid[i] = lab[i];
    adj[i].forEach((L, b) => { if (par[b] < 0) return; const ra = find(i), rb = find(b); if (ra === rb) return; const la = lab[ra], lb = lab[rb], to = la === -1 ? rb : ra, from = to === ra ? rb : ra;
      par[from] = to; const P1 = pend.get(from), P0 = pend.get(to); pend.delete(from);
      if (la >= 0 && lb >= 0) { [la, lb].forEach(f => { if (f < tips.length && baseG[f] < 0) baseG[f] = g[i]; }); lab[to] = 99; }
      else { const L2 = lab[to] >= 0 ? lab[to] : lab[from]; lab[to] = L2; if (L2 >= 0) { P1.concat(P0).forEach(u => { if (fid[u] < 0) fid[u] = L2; }); pend.set(to, []); } else P0.push(...P1); } });
    const r = find(i); if (lab[r] >= 0 && fid[i] < 0) fid[i] = lab[r]; });
  // each branch's centre line: area-weighted middle of its rings of equal walking distance
  const F = tips.map((t, k) => { const b0 = baseG[k] < 0 ? 0 : baseG[k], gt = g[t], NB = 10, ring = Array.from({length: NB}, () => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { if (fid[i] !== k || g[i] < b0) continue; const u = Math.min(NB - 1, Math.floor((g[i] - b0) / (gt - b0 + 1e-9) * NB)), w = A[i] + 1e-12, R0 = ring[u]; R0[0] += X[i] * w; R0[1] += Y[i] * w; R0[2] += Z[i] * w; R0[3] += w; }
    return {tip: pt(t), base: b0, line: ring.filter(r => r[3] > 0).map(r => new THREE.Vector3(r[0] / r[3], r[1] / r[3], r[2] / r[3])), len: gt - b0}; });
  if (dbg) Object.assign(dbg, {n, tips: F.map(f => [f.tip.toArray(), f.base / H, f.len / H])});
  const poly = (L, t) => { let tot = 0; const seg = []; for (let i = 1; i < L.length; i++) { seg.push(L[i].distanceTo(L[i - 1])); tot += seg[i - 1]; }
    let dd = t * tot; for (let i = 1; i < L.length; i++) { if (dd <= seg[i - 1] || i === L.length - 1) return L[i - 1].clone().lerp(L[i], Math.min(1, dd / Math.max(1e-9, seg[i - 1]))); dd -= seg[i - 1]; } return L[L.length - 1].clone(); };
  const plen = L => L.reduce((s, p, i) => i ? s + p.distanceTo(L[i - 1]) : 0, 0), out = {};
  const branchJoints = (f, nm) => { const L = f.line.slice(), tipP = L[L.length - 1].clone().lerp(f.tip, K.tipIn); L.push(tipP);
    const dir = L[Math.min(L.length - 1, 3)].clone().sub(L[0]).normalize(), vis = plen(L), H_ = side + 'Hand' + nm;
    if (nm === 'Thumb') { const mcp = L[0].clone().addScaledVector(dir, -K.tmcp * vis); L.unshift(mcp);
      out[H_ + 2] = mcp; out[H_ + 3] = poly(L, K.tip3); out[H_ + 4] = tipP; out[H_ + 1] = Wr.clone().lerp(mcp, K.cmc); return; }
    const mcp = L[0].clone().addScaledVector(dir, -K.web * vis); L.unshift(mcp);
    out[H_ + 1] = mcp; out[H_ + 2] = poly(L, K.pip); out[H_ + 3] = poly(L, K.dip); out[H_ + 4] = tipP; };
  const good = F.filter(f => f.line.length >= 4 && f.len < .09 * H);
  if (good.length >= 5) {   // five free fingers
    const th = good.reduce((a, f) => f.base < a.base ? f : a, good[0]), rest = good.filter(f => f !== th), w0 = th.line[0];
    rest.sort((a, b) => a.line[0].distanceTo(w0) - b.line[0].distanceTo(w0)); const ix = rest[0];
    rest.sort((a, b) => a.line[0].distanceTo(ix.line[0]) - b.line[0].distanceTo(ix.line[0]));
    branchJoints(th, 'Thumb'); ['Index', 'Middle', 'Ring', 'Pinky'].forEach((nm, k) => branchJoints(rest[k], nm));
    // fingers must keep their order across the hand at every joint (pieces joined across fingers can cross them): else traced
    const P = i => ['Index', 'Middle', 'Ring', 'Pinky'].map(f => out[side + 'Hand' + f + i]), lat = P(1)[3].clone().sub(P(1)[0]).normalize();
    if ([1, 2, 3, 4].every(i => { const u = P(i).map(p => p.dot(lat)); return u[0] < u[1] && u[1] < u[2] && u[2] < u[3]; })) { out.how = 'branches'; return rfHandInside(out, meshes, side, Wr, H); }
    for (const k in out) delete out[k]; }
  // ---- traced: fingers sculpted together. Hand frame: palm normal = the flattest direction of the palm's skin
  const pal = order.filter(i => g[i] < .55 * gmax && g[i] > .12 * gmax), cm = new THREE.Vector3(); let wsum = 0;
  if (pal.length < 12) return null; pal.forEach(i => { cm.x += X[i] * A[i]; cm.y += Y[i] * A[i]; cm.z += Z[i] * A[i]; wsum += A[i]; }); cm.divideScalar(wsum || 1);
  const C = [0, 0, 0, 0, 0, 0, 0, 0, 0]; pal.forEach(i => { const e = [X[i] - cm.x, Y[i] - cm.y, Z[i] - cm.z]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] += e[r] * e[c] * A[i]; });
  const nrm = rfEig3(C)[0].v, perp = (u, dd) => u.clone().sub(dd.clone().multiplyScalar(u.dot(dd))).normalize();
  // follow a line through the skin from p along dir: each step re-centred in the thickness (n) and, once the piece
  // around it is narrower than free (one finger), side to side too. Returns the points + the skin at its end
  const trace = (p0, d0, step, free) => { const L = [p0.clone()]; let p = p0.clone(), dd = d0.clone();
    for (let k = 0; k < 200; k++) { const nn = perp(nrm, dd), ww = new THREE.Vector3().crossVectors(nn, dd).normalize(); let q1, s1 = null;
      for (const h of [step, step * .5, step * .25]) { q1 = p.clone().addScaledVector(dd, h); s1 = span(q1, nn, h * .6);   // a sharp curl: shorter steps
        if (!s1 && free) { const s0 = span(q1, ww, free * .5); if (s0 && s0[1] - s0[0] < free) { q1.addScaledVector(ww, (s0[0] + s0[1]) / 2); s1 = span(q1, nn, h * .6); } }   // in the slit between two fingers: into the nearer one
        if (s1) break; }
      if (!s1) break;
      q1.addScaledVector(nn, (s1[0] + s1[1]) / 2);
      if (free) { const s2 = span(q1, ww, step * .25); if (s2 && s2[1] - s2[0] < free) q1.addScaledVector(ww, (s2[0] + s2[1]) / 2); }   // standing free: its middle side to side
      const nd = q1.clone().sub(p); if (nd.length() < 1e-6) break; dd.lerp(nd.normalize(), .7).normalize(); p = q1; L.push(p.clone()); }
    const s = span(p, dd, 0); return {L, end: p.clone().addScaledVector(dd, s ? s[1] : 0), dir: dd}; };
  const st = .006 * H, mid = trace(Wr, perp(cm.clone().sub(Wr), nrm), st, 0), Lh = plen(mid.L) + mid.end.distanceTo(mid.L[mid.L.length - 1]);
  if (mid.L.length < 6 || Lh < .05 * H) return null;
  const K0 = poly(mid.L.concat([mid.end]), K.palm), dK = poly(mid.L.concat([mid.end]), K.palm + .05).sub(K0).normalize(), nK = perp(nrm, dK), wK = new THREE.Vector3().crossVectors(nK, dK).normalize();
  // the hand's width at the knuckle row (rays through the palm, side to side), thumb side = the free branch nearest the wrist, else the front (+Z)
  const prof = []; for (let u = -.4 * Lh; u <= .4 * Lh; u += Lh / 100) { const p = K0.clone().addScaledVector(wK, u), s = span(p, nK, .004 * H); prof.push([u, s ? s[1] - s[0] : 0]); }
  const mx = Math.max(...prof.map(r => r[1])); let i0 = prof.findIndex(r => Math.abs(r[0]) < Lh / 150 + 1e-9); if (i0 < 0) i0 = prof.length >> 1;
  const on = i => prof[i] && prof[i][1] > .25 * mx, gap = 5;   // slits between fingers bridged
  let ia = i0, ib = i0; for (let i = i0; i >= 0 && i0 - i < 200; i--) { if (on(i)) ia = i; else if (ia - i > gap) break; } for (let i = i0; i < prof.length; i++) { if (on(i)) ib = i; else if (i - ib > gap) break; }
  const u0 = prof[ia][0], u1 = prof[ib][0], width = u1 - u0;
  if (width < .02 * H) return null;
  const thumbB = F.filter(f => f.line.length >= 4 && f.len < .09 * H && f.base < .5 * Lh).map(f => ({f, u: f.tip.clone().sub(K0).dot(wK), a: f.tip.clone().sub(K0).dot(dK)}))
    .filter(t => t.u < u0 + .1 * width || t.u > u1 - .1 * width).sort((a, b) => a.f.base - b.f.base)[0];
  const sg = thumbB ? Math.sign(thumbB.u - (u0 + u1) / 2) || 1 : Math.sign(wK.z) || 1, edge = sg > 0 ? u1 : u0;
  if (dbg) Object.assign(dbg, {Lh: Lh / H, width: width / H, thumb: !!thumbB});
  // each finger = the skin past the knuckle row in its share of the hand's width (shares fan out from behind the
  // wrist, like fingers do); its centre line = the middle of its rings of equal walking distance (a curl too)
  const kn = [0, 1, 2, 3].map(k => { const u = edge - sg * (k + .5) * width / 4, p = K0.clone().addScaledVector(wK, u).addScaledVector(dK, K.off[k] * Lh), s = span(p, nK, .01 * H); if (s) p.addScaledVector(nK, (s[0] + s[1]) / 2); return {u, p}; });
  const O = K0.clone().addScaledVector(dK, -2.5 * K0.distanceTo(Wr)), ang = (x, y, z) => { const e = new THREE.Vector3(x - O.x, y - O.y, z - O.z); return Math.atan2(e.dot(wK) * -sg, e.dot(dK)); };
  const ka = kn.map(c => ang(c.p.x, c.p.y, c.p.z)), lim = [0, 1, 2, 3].map(k => [k ? (ka[k - 1] + ka[k]) / 2 : ka[0] - (ka[1] - ka[0]) * .7, k < 3 ? (ka[k] + ka[k + 1]) / 2 : ka[3] + (ka[3] - ka[2]) * .9]);   // the outer two not into the thumb / past the hand
  let gK = 0, cK = 0; order.forEach(i => { const e = new THREE.Vector3(X[i] - K0.x, Y[i] - K0.y, Z[i] - K0.z); if (Math.abs(e.dot(dK)) < .006 * H && Math.abs(e.dot(wK) - (u0 + u1) / 2) < width / 2) { gK += g[i]; cK++; } }); gK = cK ? gK / cK : 0;
  const thF = thumbB ? F.indexOf(thumbB.f) : -1, NB = 9;
  ['Index', 'Middle', 'Ring', 'Pinky'].forEach((nm, k) => { const ring = Array.from({length: NB}, () => [0, 0, 0, 0]); let tip = -1, gt = gK;
    const mine = order.filter(i => { if (g[i] <= gK || thF >= 0 && fid[i] === thF || (X[i] - K0.x) * dK.x + (Y[i] - K0.y) * dK.y + (Z[i] - K0.z) * dK.z < -.06 * Lh) return false; const t = ang(X[i], Y[i], Z[i]); return t >= lim[k][0] && t < lim[k][1]; });
    mine.forEach(i => { if (g[i] > gt) { gt = g[i]; tip = i; } });
    mine.forEach(i => { const u = Math.min(NB - 1, Math.floor((g[i] - gK) / (gt - gK + 1e-9) * NB)), w = A[i] + 1e-12, R0 = ring[u]; R0[0] += X[i] * w; R0[1] += Y[i] * w; R0[2] += Z[i] * w; R0[3] += w; });
    const L = [kn[k].p].concat(ring.filter(r => r[3] > 0).map(r => new THREE.Vector3(r[0] / r[3], r[1] / r[3], r[2] / r[3]))), H_ = side + 'Hand' + nm;
    for (let r = 0; r < 2; r++) for (let i = L.length - 2; i > 0; i--) L[i] = L[i - 1].clone().add(L[i + 1]).multiplyScalar(.25).addScaledVector(L[i], .5);   // smoothed (uneven rings on a curl)
    if (tip >= 0) L.push(L[L.length - 1].clone().lerp(pt(tip), K.tipIn)); else L.push(kn[k].p.clone().addScaledVector(dK, .45 * Lh));
    out[H_ + 1] = L[0].clone(); out[H_ + 2] = poly(L, K.pip); out[H_ + 3] = poly(L, K.dip); out[H_ + 4] = L[L.length - 1].clone(); });
  if (thumbB) branchJoints(thumbB.f, 'Thumb');
  else {   // thumb sculpted onto the hand too: from beside the wrist toward the thumb side, followed out
    const p = Wr.clone().addScaledVector(dK, .18 * Lh).addScaledVector(wK, edge * .7), s = span(p, nK, .01 * H); if (s) p.addScaledVector(nK, (s[0] + s[1]) / 2);
    const t = trace(p, dK.clone().addScaledVector(wK, sg * .8).normalize(), st * .6, width / 4 * 1.8), L = t.L.concat([t.L[t.L.length - 1].clone().lerp(t.end, K.tipIn * .8 + .2)]), H_ = side + 'HandThumb';
    out[H_ + 1] = Wr.clone().lerp(L[0], .55); out[H_ + 2] = L[0].clone(); out[H_ + 3] = poly(L, .55); out[H_ + 4] = L[L.length - 1].clone(); }
  out.how = 'traced'; return rfHandInside(out, meshes, side, Wr, H); }

/* ================================================================== face rig =====================================
   Face rig (Daniel 2026-12-15: "a dedicated section within the rig studio where the face can be rigged at a granular
   level"). Game face rigs are joint based: Roblox's dynamic heads ask for < 50 face joints (eyelid joints of their own,
   one pose per FACS shape), facial-rig guides ask for separate upper / lower lids and lips, left / right apart.
   Here: 24 face joints sit on the skin (brows 3 per side, lids 2, cheek, nostril, lip corner, upper / lower lip each
   side, nose tip, mid lips, chin) plus the rig's Jaw and eyes. Each joint pulls the skin inside its reach (an ellipsoid,
   flat-topped falloff); upper lid / lip joints never pull skin below the eye / mouth line and lower ones never above it.
   Every expression shape key of the game (char3d.js C3D_EXPR) is a POSE of these joints (move / turn / squash each
   one) and is BAKED into the same shape keys when the character is built. So the game's face (blinks, moods, face
   rules) runs unchanged, no bone is added to the skeleton and no clip changes. No face section in a rig = the old
   procedural shape keys, exactly as before.
   rig.face = {joints: {name: [x, y, z]} (model space, rest), reach: {name: [rx, ry, rz]} (metres),
               poses: {expression: {joint: {t: [x, y, z] metres, r: [x, y, z, w], s: [x, y, z]}}}}
   Jaw's reach is read differently: x = half width of the lower face that turns with it, y = how soft the mouth line
   is, z = how far in front of the pivot the turn fades in. */
const RF_EXPR = ['Blink_L', 'Blink_R', 'Mouth_Open', 'Brow_Angry', 'Brow_Up', 'Brow_Sad', 'Mouth_Smile', 'Mouth_Grit', 'Eyes_Wide'];   // = char3d.js C3D_EXPR
/* [name, parent ('Head' | 'Jaw'), gate (lidU / lidL: above / below the eye line, lipU / lipL: the mouth line), reach (x eye distance)] */
const RF_FACE = (() => { const F = [['NoseTip', 'Head', null, [.2, .2, .25]], ['LipUpper', 'Head', 'lipU', [.2, .18, .35]], ['LipLower', 'Jaw', 'lipL', [.2, .18, .35]], ['Chin', 'Jaw', 'lipL', [.5, .4, .5]]];
  ['Left', 'Right'].forEach(s => F.push([s + 'BrowInner', 'Head', null, [.25, .2, .4]], [s + 'BrowMid', 'Head', null, [.25, .2, .4]], [s + 'BrowOuter', 'Head', null, [.25, .2, .4]],
    [s + 'LidUpper', 'Head', 'lidU', [.6, .16, .5]], [s + 'LidLower', 'Head', 'lidL', [.55, .15, .45]], [s + 'Cheek', 'Head', null, [.45, .4, .5]], [s + 'Nostril', 'Head', null, [.14, .14, .2]],
    [s + 'LipCorner', 'Head', null, [.28, .25, .4]], [s + 'LipUpper', 'Head', 'lipU', [.2, .18, .35]], [s + 'LipLower', 'Jaw', 'lipL', [.2, .18, .35]]));
  return F; })();
const RF_FACE_INFO = {}; RF_FACE.forEach(([n, p, g, r]) => { RF_FACE_INFO[n] = {parent: p, gate: g, reach: r}; });
const RF_JAW_REACH = [1.2, .05, .5];
/* face landmarks + joints guessed from the head's skin. H = model-space points of the head (head skin weight > .5),
   EL / ER = eye centres (eye mesh or the rig's eye joints), BL / BR = brow centres (brow mesh) or null.
   Returns {joints, reach, jaw: [x, y, z], u} */
function rfFaceGuess(H, EL, ER, BL, BR) {
  const u = Math.max(.02, Math.abs(EL.x - ER.x)), ey = (EL.y + ER.y) / 2, ez = (EL.z + ER.z) / 2, sL = EL.x > ER.x ? 1 : -1;
  const surf = (x, y, r) => { let z = -Infinity; r = r || .15 * u; H.forEach(p => { if (Math.abs(p.x - x) < r && Math.abs(p.y - y) < r && p.z > z) z = p.z; }); return isFinite(z) ? z : ez + .2 * u; };
  const mx = (EL.x + ER.x) / 2;
  let N = null; H.forEach(p => { if (Math.abs(p.x - mx) < .1 * u && p.y < ey - .2 * u && p.y > ey - 1.6 * u && (!N || p.z > N.z)) N = p; });
  N = N ? N.clone() : new THREE.Vector3(mx, ey - .6 * u, ez + .25 * u);
  let chinY = Infinity; H.forEach(p => { if (Math.abs(p.x - mx) < .2 * u && p.z > N.z - .6 * u && p.y < N.y) chinY = Math.min(chinY, p.y); });
  if (!isFinite(chinY)) chinY = N.y - 1.1 * u;
  const my = N.y - .475 * (N.y - chinY), J = {}, R = {}, inset = .03 * u;
  const put = (n, x, y, dz) => { J[n] = [x, y, surf(x, y, .08 * u) - inset + (dz || 0) * u]; R[n] = RF_FACE_INFO[n].reach.map(v => v * u); };
  put('NoseTip', mx, N.y); put('LipUpper', mx, my + .08 * u); put('LipLower', mx, my - .09 * u); put('Chin', mx, chinY + .25 * (N.y - chinY), -.05);
  [['Left', EL, BL, sL], ['Right', ER, BR, -sL]].forEach(([s, E, B, sd]) => { B = B ? B.clone() : E.clone().add(new THREE.Vector3(0, .32 * u, .05 * u)); B.y = Math.max(B.y, E.y + .28 * u); const x = v => mx + sd * v;   // brows on the brow ridge, never on the lid
    put(s + 'BrowInner', mx + (B.x - mx) * .4, B.y - .03 * u); put(s + 'BrowMid', B.x, B.y); put(s + 'BrowOuter', mx + (B.x - mx) * 1.45, B.y - .06 * u);
    put(s + 'LidUpper', E.x, E.y + .08 * u); put(s + 'LidLower', E.x, E.y - .1 * u);
    put(s + 'Cheek', mx + (E.x - mx) * 1.55, (ey + N.y) / 2 - .2 * u, -.07); put(s + 'Nostril', x(.17 * u), N.y - .12 * u, -.03);
    put(s + 'LipCorner', x(.42 * u), my, -.04); put(s + 'LipUpper', x(.22 * u), my + .07 * u); put(s + 'LipLower', x(.22 * u), my - .08 * u); });
  R.Jaw = RF_JAW_REACH.map(v => v * u);
  return {joints: J, reach: R, jaw: [mx, my + .25 * u, surf(mx, my, .08 * u) - 1.4 * u], u}; }
/* the default pose of every expression, from where the joints are (eye distance u from the eye joints) */
function rfFacePoses(J, u) { const P = {}, y = n => J[n] ? J[n][1] : 0, add = (e, n, t, r, s) => { if (!J[n]) return; (P[e] = P[e] || {})[n] = Object.assign({}, t ? {t} : {}, r ? {r} : {}, s ? {s} : {}); };
  const U = v => v.map(a => a * u);
  [['Left', 'Blink_L', 1], ['Right', 'Blink_R', -1]].forEach(([s, e]) => { const E = J[s + 'Eye'], c = E ? E[1] - .08 * u : y(s + 'LidUpper') - .24 * u;
    add(e, s + 'LidUpper', [0, c - y(s + 'LidUpper'), .03 * u], null, [1, .12, 1]); add(e, s + 'LidLower', [0, c - y(s + 'LidLower'), .01 * u], null, [1, .3, 1]); });
  ['Left', 'Right'].forEach(s => { const sd = J[s + 'LipCorner'] && J.LipUpper ? Math.sign(J[s + 'LipCorner'][0] - J.LipUpper[0]) || 1 : (s === 'Left' ? 1 : -1);
    add('Eyes_Wide', s + 'LidUpper', U([0, .07, .01])); add('Eyes_Wide', s + 'LidLower', U([0, -.04, 0]));
    ['BrowInner', 'BrowMid', 'BrowOuter'].forEach(b => add('Brow_Up', s + b, U([0, .2, .02])));
    add('Brow_Angry', s + 'BrowInner', U([-sd * .06, -.18, .04])); add('Brow_Angry', s + 'BrowMid', U([-sd * .02, -.07, .02])); add('Brow_Angry', s + 'BrowOuter', U([0, .05, 0]));
    add('Brow_Sad', s + 'BrowInner', U([sd * .02, .22, 0])); add('Brow_Sad', s + 'BrowMid', U([0, .05, 0])); add('Brow_Sad', s + 'BrowOuter', U([0, -.06, 0]));
    add('Mouth_Smile', s + 'LipCorner', U([sd * .06, .16, -.03])); add('Mouth_Smile', s + 'Cheek', U([0, .06, .02])); add('Mouth_Smile', s + 'LidLower', U([0, .04, 0]));
    add('Mouth_Grit', s + 'LipCorner', U([sd * .08, -.04, 0])); add('Mouth_Grit', s + 'LipUpper', U([0, .07, .02])); add('Mouth_Grit', s + 'LipLower', U([0, -.09, .02])); });
  add('Mouth_Grit', 'LipUpper', U([0, .08, .02])); add('Mouth_Grit', 'LipLower', U([0, -.1, .02]));
  add('Mouth_Open', 'Jaw', null, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), .26).toArray());
  return P; }
/* everything a bake needs, for a rig with a face section (null = none). move(p) -> displacement or null: the face
   sliders' edit (char3d.js c3dFaceField), so the joints follow an edited face. Returns {keys, J, u, weights(p),
   delta(expression, p, W, out), mat(expression, key)} */
function rfFaceBaker(rig, move) { const f = rig && rig.face; if (!f || !f.joints) return null;
  const J = {}; for (const n in f.joints) if (RF_FACE_INFO[n]) J[n] = new THREE.Vector3().fromArray(f.joints[n]);
  ['Jaw', 'LeftEye', 'RightEye'].forEach(n => { const a = (rig.joints && rig.joints[n]) || f.joints[n]; if (a) J[n] = new THREE.Vector3().fromArray(a); });
  if (!J.LeftEye || !J.RightEye) return null;
  if (move) for (const n in J) { const d = move(J[n].clone()); if (d) J[n].add(d); }
  const u = Math.max(.01, Math.abs(J.LeftEye.x - J.RightEye.x)), keys = (J.Jaw ? ['Jaw'] : []).concat(RF_FACE.map(b => b[0]).filter(n => J[n]));
  const reach = keys.map(n => { const r = f.reach && f.reach[n]; return r ? r.slice() : (n === 'Jaw' ? RF_JAW_REACH : RF_FACE_INFO[n].reach).map(v => v * u); });
  const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  // the mouth line: through the corners and the middle of the mid lips
  const mid = J.LipUpper && J.LipLower ? (J.LipUpper.y + J.LipLower.y) / 2 : null, CL = J.LeftLipCorner, CR = J.RightLipCorner, cx = J.LipUpper ? J.LipUpper.x : (J.LeftEye.x + J.RightEye.x) / 2;
  const lineY = x => { const C = (x - cx) * ((CL ? CL.x : 1) - cx) >= 0 ? CL : CR; const m = mid != null ? mid : C ? C.y : 0; if (!C) return m;
    const k = Math.min(1, Math.abs(x - cx) / Math.max(1e-4, Math.abs(C.x - cx))); return m + (C.y - m) * k; };
  const cornerX = CL && CR ? Math.abs(CL.x - CR.x) / 2 : .42 * u;
  const weights = p => { const out = []; let tot = 0;
    keys.forEach((n, k) => { const r = reach[k]; let w;
      if (n === 'Jaw') { const half = Math.max(1e-4, r[1]) + 1.6 * Math.max(0, Math.abs(p.x - cx) - cornerX * .8);
        w = sm((lineY(p.x) - p.y) / (2 * half) + .5) * sm((p.z - J.Jaw.z) / Math.max(1e-4, r[2]) - .2) * Math.exp(-Math.pow((p.x - cx) / Math.max(1e-4, r[0]), 4)); }
      else { const c = J[n], dx = (p.x - c.x) / r[0], dy = (p.y - c.y) / r[1], dz = (p.z - c.z) / r[2], q = dx * dx + dy * dy + dz * dz; if (q > 4) return;
        w = Math.exp(-q * q); const g = RF_FACE_INFO[n].gate;
        if (g === 'lidU' || g === 'lidL') { const E = J[n.startsWith('Left') ? 'LeftEye' : 'RightEye'], t = (p.y - E.y) / (.08 * u); w *= sm((g === 'lidU' ? t : -t) * .5 + .5); }
        else if (g === 'lipU' || g === 'lipL') { const t = (p.y - lineY(p.x)) / (.05 * u); w *= sm((g === 'lipU' ? t : -t) * .5 + .5); } }
      if (w > 1e-3) { out.push([k, w]); tot += w; } });
    if (tot > 1) out.forEach(a => { a[1] /= tot; }); return out; };
  const M = {};
  const local = (e, n) => { const ps = f.poses && f.poses[e] && f.poses[e][n]; if (!ps) return null; const c = J[n];
    const t = new THREE.Vector3().fromArray(ps.t || [0, 0, 0]), q = new THREE.Quaternion().fromArray(ps.r || [0, 0, 0, 1]), s = new THREE.Vector3().fromArray(ps.s || [1, 1, 1]);
    return new THREE.Matrix4().makeTranslation(c.x + t.x, c.y + t.y, c.z + t.z).multiply(new THREE.Matrix4().compose(new THREE.Vector3(), q, s)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); };
  const mat = (e, k) => { if (!M[e]) { const jaw = J.Jaw ? local(e, 'Jaw') : null;
      M[e] = keys.map(n => { const L = n === 'Jaw' ? jaw : local(e, n); if (n !== 'Jaw' && RF_FACE_INFO[n].parent === 'Jaw' && jaw) return L ? jaw.clone().multiply(L) : jaw; return L; }); }
    return M[e][k]; };
  const q = new THREE.Vector3();
  const delta = (e, p, W, out) => { out.set(0, 0, 0); W.forEach(([k, w]) => { const m = mat(e, k); if (!m) return; q.copy(p).applyMatrix4(m).sub(p); out.addScaledVector(q, w); }); return out; };
  return {keys, J, u, reach, weights, delta, mat}; }

/* ================================================================== jiggle (flesh physics, Daniel 2026-12-16) =====
   "In Rig Studio, add a setting to add motion physics to any anchor of the character, which uses the weightings + the
   swing / stiffness settings in Character Studio, for more realistic skin and fat physics."
   rig.jiggle = {joint: {amt, stiff}} (Rig Studio's Jiggle box on the picked joint; no entry = no physics, the default).
   For each jiggling joint A a bone Swing_Jiggle_<A> is ADDED under it (A and every other bone stay exactly as they
   were, clips never key it; the Swing_ prefix keeps every rig layer, accessory list and bone picker off it):
   - weights: each skin point gives a share s of its weight on A to the jiggle bone: s = amt x (its weight on A) x a
     fall-off that is low on the bone and full at the flesh's outer edge (distance from A's bone segment, against the
     90th percentile of A's skin). Clothes / hair over the skin take the share of the skin point right under them (they
     move together, no poke-through). A point whose 4 influences are all taken gives its smallest one (under 6 %) to
     its other bones to make room, else it keeps its weights. At rest the jiggle bone = A exactly (inverse bind = T(-c) x A's), so the body and every clip look the same
     until the body moves;
   - the bone sits at the centroid c of that share (A's own frame); every frame (rfJiggleTick) it is a damped spring
     towards where A carries c: it lags, overshoots and settles, at most `reach` away. Stiffness uses the same 0..1
     scale as Character Studio's swing stiffness (low = soft and wobbly, high = firm); Amount = how much of the skin
     moves and how far. A character can override both per joint (Character Studio, design.jiggle), and its swing switch
     turns the jiggle on / off with the hair and cloth.
   - collision (col 0..1, 0 = off; Daniel 2026-12-16): the flesh is a ball (its share's mean distance from c) that the
     body's own limbs (not the bones A is jointed to: their bend shapes that skin; capsules round the spine / neck / head / arm / forearm / hand / thigh / shin / foot bones, as thick
     as their skin), the weapons in the hands and the other colliding jiggle joints push out of instead of passing
     through. Whatever overlaps it in the bind pose is its baseline (the chest it sits on, a thigh under the glutes): only
     sinking deeper than that + the threshold (thr, cm) pushes. The push is col x the overlap, the speed into the
     contact is taken out and bounced back by .2 + .4 x stiffness, two flesh balls share it by their mass (amount +
     weight: the heavier gives less), and the flesh still never leaves its reach.
   The spring settings ride on the bone's userData.rfJig (plain data), so a clone of the body (the game's glbClone)
   carries them. Used by Character Studio + the game (char3d.js c3dJiggleBake / c3dSwingTick), Rig Studio's Test and
   Rig Forge 3D (rfJiggleScene + rfJiggleTick). */
const RF_JIG_DEF = {amt: .5, stiff: .5, weight: 0, col: 0, thr: 1, damp: 0, k_up: 1, k_side: 1, rot: 0, lim: 30, stretch: 0, inward: 0}, RF_JIG_DT = 1 / 60, RF_JIG_FREE = .06;
/* motion keys (Daniel 2026-12-18, jiggle research: the spring was slow and bouncy and could only slide). Missing = as before:
   damp 0..1 = damping ratio (0 = tied to stiffness as before, ~0.15; 0.25-0.35 = one big bounce, one small, settled),
   k_up / k_side .2..3 = stiffness x for up-down (world vertical) / for front-back + side to side (1 = same as before),
   rot 0..1 = how much the flesh SWINGS about its joint instead of sliding (0 = slides, as before), lim 5..90 = the
   swing's angle limit (deg, soft), stretch 0..1 = squash and stretch along the joint -> flesh line (volume kept);
   inward 0..10 cm (Daniel 2026-12-22: "place a limit to how far into itself it can move ... filled with fat, not
   hollow") = how far the flesh may sink down or back into the body (the body's own down and back at rest, carried by
   the joint), a soft stop; up, forward and sideways stay free (0 = no limit, as before) */
const RF_JIG_RANGE = {damp: [0, 1], k_up: [.2, 3], k_side: [.2, 3], rot: [0, 1], lim: [5, 90], stretch: [0, 1], inward: [0, 10]};
const rfJigVal = (r, o, k) => { const v = +(o[k] != null ? o[k] : r[k]), m = RF_JIG_RANGE[k]; return isFinite(v) ? Math.max(m[0], Math.min(m[1], v)) : RF_JIG_DEF[k]; };
/* skin weight coverage (Daniel 2026-12-16): one gauge per direction, cm, + = the jiggling skin reaches that much further
   that way, - = pulls in (a + on one side and - on the other shifts it). Keys in the rig / design: cov_<dir>. Directions
   are the body's rest frame: up +y, down -y, left = the character's own left (+x), right -x, front +z, back -z */
const RF_JIG_COV = ['up', 'down', 'left', 'right', 'front', 'back'], RF_JIG_COV_MAX = 20;
const RF_JIG_COV_AX = {left: [0, 1], right: [0, -1], up: [1, 1], down: [1, -1], front: [2, 1], back: [2, -1]};
const rfJigCov = (r, o) => { const c = RF_JIG_COV.map(k => { const v = +(o['cov_' + k] != null ? o['cov_' + k] : r['cov_' + k]); return isFinite(v) ? Math.max(-RF_JIG_COV_MAX, Math.min(RF_JIG_COV_MAX, v)) : 0; });
  if (+(o.cov_corner != null ? o.cov_corner : r.cov_corner) > 0) c.corner = 1; return c; };   // cov_corner 1 = corner only
const rfJigName = n => 'Swing_Jiggle_' + String(n).replace(/\W+/g, '_');
/* sag by paint colour (Daniel 2026-12-23: "the cheek slightly sagging over its connection to the body ... the same logic
   on the pec ... a weight setting 0..100 that works within the same skin weight colouring ... how much gravity per
   colour ... a compass so it always knows which way is down, as she leans, turns or gets whipped round").
   Keys on rig.jiggle[joint] (set in Weight Studio 3D beside the colours): sag 0..100 = how far the skin hangs (100 =
   RF_SAG_MAX_CM at full colour, red); sag_b = 5 percentages for the colour bands 20 / 40 / 60 / 80 / 100 % weight (how
   much of that colour's pull it gets, blended between bands; default 100 each = the sag follows the colour); sag_mode
   'always' (hangs at rest too: the overhang that makes a fold) or 'tilt' (the body as modelled when upright, the sag
   only as the part turns away from upright). A bone Swing_Sag_<joint> under the jiggle bone takes the share
   colour x band % of each point's jiggle skin (so the jiggle still moves all of it) and is moved along world down,
   read in the part's own frame every frame (the compass), eased by the part's own spring. 0 = off, as before.
   sag_lift 0..100 (Daniel 2026-12-23: "the further forward the foot is raised, the glutes begin to raise and tighten,
   the under-glute shadow less as the cheek tightens") = how much the limb next to the part (the joint beside it under
   the same parent: a glute's thigh) swinging forward takes the hang away: none at rest, all of it at 70 deg forward
   and then the cheek rises a little (up to 40 % of the hang the other way); swinging back eases it half as much.
   sag_push 0..100 (Daniel 2026-12-23, "soften the ledge": swung back past ~25 deg the thigh's skin slid up through
   the cheek's, a hard ledge no weights can stop) = that limb swinging BACK pushes the part up and out of its way:
   100 = RF_SAG_PUSH_CM at 45 deg back, along the limb's own backward swing and up. Works with sag 0 too.
   grav_turn 0..100 + grav_lim 5..90 deg (Daniel 2026-12-23: "shift the weight of the breast through the physics: if
   she were upside down, they lie the way breasts would") = the whole part TURNS about its joint toward wherever down
   is now, against how down was when she stood upright (so standing it is exactly as modelled): grav_turn % of the
   angle between the two, soft-limited to grav_lim; upside down it turns over her front toward the collarbone. Eased on
   the part's own spring (a flip swings it over, no snap). Rides the jiggle bone, so the spring's jiggle stays on top */
const RF_HANG_BONES = .8, RF_HANG_SIDEB = .6, RF_GRAV_PIVOT = .6, RF_GRAV_SPIN = .25, RF_SAG_MAX_CM = 5, RF_SAG_PUSH_CM = 6, RF_SAG_BANDS = [.2, .4, .6, .8, 1];
const rfSagName = n => 'Swing_Sag_' + String(n).replace(/\W+/g, '_');
const rfJigSag = (r, o) => { const g = k => o[k] != null ? o[k] : r[k], v = +g('sag'), sag = isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
  const b = Array.isArray(g('sag_b')) ? g('sag_b') : [], sag_b = RF_SAG_BANDS.map((_, i) => { const x = +b[i]; return isFinite(x) ? Math.max(0, Math.min(100, x)) : 100; });
  const l = +g('sag_lift'), sag_lift = isFinite(l) ? Math.max(0, Math.min(100, l)) : 0, u = +g('sag_push'), sag_push = isFinite(u) ? Math.max(0, Math.min(100, u)) : 0;
  const tr = +g('tear'), tear = isFinite(tr) ? Math.max(0, Math.min(100, tr)) : 0;
  const gt = +g('grav_turn'), grav_turn = isFinite(gt) ? Math.max(0, Math.min(100, gt)) : 0, gl = +g('grav_lim'), grav_lim = isFinite(gl) ? Math.max(5, Math.min(90, gl)) : 40;
  return {sag, sag_b, sag_mode: g('sag_mode') === 'tilt' ? 'tilt' : 'always', sag_lift, sag_push, tear, grav_turn, grav_lim}; };
/* the share (0..1) of a point of colour w that hangs: the band % at w, blended between the bands */
function rfSagPct(b, w) { const B = RF_SAG_BANDS; if (w <= B[0]) return b[0] / 100; for (let i = 1; i < B.length; i++) if (w <= B[i]) { const t = (w - B[i - 1]) / (B[i] - B[i - 1]); return (b[i - 1] + (b[i] - b[i - 1]) * t) / 100; } return b[B.length - 1] / 100; }
const rfJigNum = (v, d) => { v = +v; return isFinite(v) ? Math.max(0, Math.min(1, v)) : d; };
/* the joints that jiggle: rig.jiggle, with a character's overrides ({joint: {swing, stiff, weight, col, thr}}); amt 0 =
   off. weight 0..1 = how much gravity pulls the flesh down (0 = none, as before; 1 = full gravity); col 0..1 = how
   solidly it collides (0 = off, as before), thr = how far (cm, 0..5) something may sink into it before it pushes back;
   cov = the 6 coverage gauges in RF_JIG_COV order (cm, -20..20, 0 = the joint's own skin weights, as before);
   spread = how far (cm, 0..20) the jiggling skin may fade out past the coverage edge (0 = hard cut at the edge;
   missing / negative = off: the weights' own soft fade, as before); crease 0..1 = how strongly a fold in the skin
   (a crease / crevice where this part meets the next) stops the jiggle weight crossing it (0 = off, as before);
   floor 0..0.9 = clean up: faint weight under it (the soft spill round the part) is dropped (0 = off, as before) */
function rfJigList(rig, over) { let J = rig && rig.jiggle; const out = [], bs = rig && RF_BASE_FAILED.has(rig) ? null : rfBaseCfg(rig && rig.breast_base);
  if (bs) { J = Object.assign({}, J && typeof J === 'object' ? J : {}); RF_BASE_JOINTS.forEach(n => { J[n] = Object.assign({}, J[n] || {}, {flesh: bs.flesh}); if (!(rfJigNum(J[n].amt, RF_JIG_DEF.amt) > 0)) J[n].amt = 1; });
    for (const n in J) if (RF_BASE_OWN.test(n) && !RF_BASE_JOINTS.includes(n)) delete J[n]; }   // (a breast bone of the body's own swings nothing: its skin is gone)   // the breast base set: its joints play Physical flesh
  if (!J || typeof J !== 'object') return out;
  for (const n in J) { const r = J[n] || {}, o = over && over[n] || {};
    const amt = rfJigNum(o.swing != null ? o.swing : r.amt, RF_JIG_DEF.amt), stiff = rfJigNum(o.stiff != null ? o.stiff : r.stiff, RF_JIG_DEF.stiff);
    const weight = rfJigNum(o.weight != null ? o.weight : r.weight, RF_JIG_DEF.weight);
    const col = rfJigNum(o.col != null ? o.col : r.col, RF_JIG_DEF.col), t = +(o.thr != null ? o.thr : r.thr), thr = isFinite(t) ? Math.max(0, Math.min(5, t)) : RF_JIG_DEF.thr;
    const cov = rfJigCov(r, o), sp = +(o.spread != null ? o.spread : r.spread), spread = isFinite(sp) && sp >= 0 ? Math.min(RF_JIG_COV_MAX, sp) : null;
    const crease = rfJigNum(o.crease != null ? o.crease : r.crease, 0), floor = Math.min(.9, rfJigNum(o.floor != null ? o.floor : r.floor, 0));
    const cm = (k, hi) => { const v = +(o[k] != null ? o[k] : r[k]); return isFinite(v) ? Math.max(0, Math.min(hi, v)) : 0; }, fade_up = cm('fade_up', 10), len = cm('len', 100);
    const mo = {}; Object.keys(RF_JIG_RANGE).forEach(k => { mo[k] = rfJigVal(r, o, k); });
    const sg = rfJigSag(r, o);
    const shape = r.shape && typeof r.shape === 'object' ? r.shape : null;   // hang settings + hand sculpting (Weight Studio 3D), base only
    const surf = !(bs && RF_BASE_JOINTS.includes(n)) && +(o.surf != null ? o.surf : r.surf) > 0 ? 1 : 0;   // smooth surface (finer, curved skin round the part: rfJigSurface)
    const flesh = rfFleshCfg(r.flesh, o.flesh);   // physics-based flesh (BREAST_PHYSICS.md): replaces the bone spring / sag / hang for this part
    if (amt > 0) out.push(Object.assign({n, amt, stiff, weight, col, thr, cov, spread, crease, floor, fade_up, len, painted: rig.weights === 'painted', shape, surf, flesh}, mo, sg)); }
  return out; }
/* the spring of a joint: per 60 Hz step, k = pull back, drag = damping (stiffness 0..1 as Character Studio's swing) */
const rfJigSpring = (st, damp, kup, kside) => { const k = .02 + .28 * st * st, drag = .03 + .12 * st, kv = k * (kup || 1), kh = k * (kside || 1);
  // damping ratio z on its own (Daniel 2026-12-18): per step the speed keeps exp(-2 z sqrt(k)) (z .15 = the old drag)
  const dr = kk => damp > 0 ? Math.min(.95, 1 - Math.exp(-2 * damp * Math.sqrt(kk))) : drag;
  return {k, drag, kv, kh, dv: dr(kv), dh: dr(kh)}; };
/* plain Uint16 / Float32 weights on a geometry (glTF data can be bytes / normalized) */
function rfJigPlain(g) { let si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  if (!(si.array instanceof Uint16Array) || si.isInterleavedBufferAttribute) { const a = new Uint16Array(si.count * 4); for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) a[i * 4 + k] = rfComp(si, i, k); si = new THREE.BufferAttribute(a, 4); g.setAttribute('skinIndex', si); }
  if (!(sw.array instanceof Float32Array) || sw.isInterleavedBufferAttribute || sw.normalized) { const a = new Float32Array(sw.count * 4); for (let i = 0; i < sw.count; i++) for (let k = 0; k < 4; k++) a[i * 4 + k] = rfComp(sw, i, k); sw = new THREE.BufferAttribute(a, 4); g.setAttribute('skinWeight', sw); }
  return {si: si.array, sw: sw.array}; }
/* nearest point of a point set within r (bind space): a grid of r-sized cells; returns (pos, i) -> index or -1 */
function rfJigNear(P, n, r) { const G = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, c = a => Math.floor(a / r);
  for (let i = 0; i < n; i++) { const k = key(c(P[i * 3]), c(P[i * 3 + 1]), c(P[i * 3 + 2])); let l = G.get(k); if (!l) G.set(k, l = []); l.push(i); }
  return (Q, i) => { const x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2], cx = c(x), cy = c(y), cz = c(z); let best = -1, bd = r * r;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) { const l = G.get(key(cx + a, cy + b, cz + d)); if (!l) continue;
      for (const j of l) { const dx = P[j * 3] - x, dy = P[j * 3 + 1] - y, dz = P[j * 3 + 2] - z, q = dx * dx + dy * dy + dz * dz; if (q < bd) { bd = q; best = j; } } }
    return best; }; }
const rfJigScale = M => new THREE.Vector3().setFromMatrixColumn(M, 0).length() || 1;
/* distance from p to the segment a-b (THREE.Vector3s) */
function rfSegDist(p, a, b, out) { const ab = RF_JC.ab.subVectors(b, a), l2 = ab.lengthSq(), t = l2 > 1e-12 ? Math.max(0, Math.min(1, RF_JC.ap.subVectors(p, a).dot(ab) / l2)) : 0;
  const c = (out || RF_JC.c).copy(a).addScaledVector(ab, t); return p.distanceTo(c); }
const RF_JC = {ab: new THREE.Vector3(), ap: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), v: new THREE.Vector3(), m: new THREE.Matrix4()};
/* the body's own collider capsules (bind space): spine / neck / head / limb bones, from the bone to its tail, as thick
   as the skin that mostly follows the bone (median distance; hair left out) */
const RF_JIG_COLS = /^(Spine|Spine1|Spine2|Neck|Head|(Left|Right)(Arm|ForeArm|Hand|UpLeg|Leg|Foot))$/;
function rfJigColBones(M, find) { const out = [], seen = new Map();
  M.forEach(x => x.m.skeleton.bones.forEach((b, j) => { if (!b || seen.has(b) || !RF_JIG_COLS.test(rtCanon(b.name))) return;
    const RB = new THREE.Matrix4().copy(x.m.skeleton.boneInverses[j]).invert(), p1 = new THREE.Vector3().setFromMatrixPosition(RB);
    let tb = find(rfTail(rtCanon(b.name)) || ''); if (!tb || tb.parent !== b) tb = b.children.filter(c => c.isBone && !/^(Swing_|Weapon)/.test(c.name)).sort((a, c) => c.position.lengthSq() - a.position.lengthSq())[0];
    const tl = tb ? tb.position.toArray() : null, p2 = tl ? new THREE.Vector3().fromArray(tl).applyMatrix4(RB) : p1.clone();
    const o = {b, p1, p2, tl, ds: []}; seen.set(b, o); out.push(o); }));
  const v = new THREE.Vector3();
  M.forEach(x => { if (/hair/i.test(x.m.name)) return; const bones = x.m.skeleton.bones;
    for (let i = 0; i < x.n; i++) { let bk = -1, bw = 0; for (let k = 0; k < 4; k++) { const w = x.W.sw[i * 4 + k]; if (w > bw) { bw = w; bk = x.W.si[i * 4 + k]; } }
      const o = bk >= 0 && seen.get(bones[bk]); if (o) o.ds.push(rfSegDist(v.fromArray(x.pos, i * 3), o.p1, o.p2)); } });
  return out.filter(o => o.ds.length > 8).map(o => { o.ds.sort((a, b) => a - b); o.r = o.ds[o.ds.length >> 1]; delete o.ds; return o; }); }
/* skin weight coverage: the joint's weights on the body (wB per point, bind space) moved out or in, one direction at a
   time. The region = the points it holds over a quarter (weighted centre c; per axis and side its reach E = the 95th
   percentile). A gauge of g cm on a side moves that side's edge g cm: on that side each point reads the weight of the
   point it maps back to along that axis (inside the new edge E + g scaled by E / (E + g), past it moved by g, so the
   soft fade past the edge keeps its shape). Where that spot has no skin (it falls inside the body or out in the air:
   a front / back gauge on a torso) the point keeps its own weight if it is inside the new edge, else 0. Gauges that
   reach out add (max), gauges that pull in cut (min). spread (cm, null = off; Daniel 2026-12-17: "precisely set the
   weighting without it spilling over"): past each side's edge (E + its gauge) the weight fades to 0 over spread cm
   (smooth), and nothing reaches past edge + spread; 0 = a hard cut at the edge. 0 everywhere and no spread = wB.
   painted (rig.weights 'painted', Daniel 2026-12-24: "I cannot skin weight higher up Freya's chest than this"): the
   painted weights ARE the coverage, so the spread limit only stops what the gauges add past the edge, never the
   joint's own painted weight (the box is measured from the weight over a quarter, so lighter paint above it was cut) */
function rfJigCoverage(x, wB, cov, spread, crease, floor, painted) { const n = x.n, P = x.pos, c = [0, 0, 0]; let cw = 0;
  for (let i = 0; i < n; i++) if (wB[i] > .25) { for (let a = 0; a < 3; a++) c[a] += P[i * 3 + a] * wB[i]; cw += wB[i]; }
  if (!(cw > 0)) return floor > 0 ? rfJigFloor(Float32Array.from(wB), floor) : wB; for (let a = 0; a < 3; a++) c[a] /= cw;
  const near = rfJigNear(P, n, .04), Q = new Float32Array(3), up = Float32Array.from(wB), dn = new Float32Array(n).fill(1); let cut = false;   // dn = the cap inward gauges put on a point (1 = none): only points on a pulled-in side are capped, so a + on another side still adds
  const corner = !!cov.corner && cov.filter(v => v > 1e-2).length > 1;   // corner only: outward gauges reach only together, into the corner they share (not each straight out on its own)
  RF_JIG_COV.forEach((k, m) => { const g = cov[m] / 100; if (!(Math.abs(g) > 1e-4)) return; if (corner && g > 0) return; const [a, sg] = RF_JIG_COV_AX[k];
    const d = []; for (let i = 0; i < n; i++) if (wB[i] > .25) { const o = (P[i * 3 + a] - c[a]) * sg; if (o > 0) d.push(o); }
    d.sort((p, q) => p - q); const E = Math.max(.01, d.length ? d[Math.floor(d.length * .95)] : .01), E2 = E + g, T = g > 0 ? up : dn; if (g < 0) cut = true;
    for (let i = 0; i < n; i++) { const o = (P[i * 3 + a] - c[a]) * sg; if (!(o > 0)) continue;
      let w; if (E2 <= 1e-3) w = 0;
      else { const o2 = o <= E2 ? o * E / E2 : o - g; Q[0] = P[i * 3]; Q[1] = P[i * 3 + 1]; Q[2] = P[i * 3 + 2]; Q[a] = c[a] + o2 * sg;
        const nb = near(Q, 0); w = nb >= 0 ? wB[nb] : o <= E2 ? wB[i] : 0; }
      T[i] = g > 0 ? Math.max(T[i], w) : Math.min(T[i], w); } });
  // two or more gauges reaching out also reach out together (diagonally: Up + Left covers the corner between them,
  // which neither reaches alone because each only looks straight back along its own axis)
  const OUT = []; RF_JIG_COV.forEach((k, m) => { const g = cov[m] / 100; if (g > 1e-4) { const [a, sg] = RF_JIG_COV_AX[k], d = [];
    for (let i = 0; i < n; i++) if (wB[i] > .25) { const o = (P[i * 3 + a] - c[a]) * sg; if (o > 0) d.push(o); }
    d.sort((p, q) => p - q); OUT.push({a, sg, g, E: Math.max(.01, d.length ? d[Math.floor(d.length * .95)] : .01)}); } });
  if (OUT.length > 1) for (let i = 0; i < n; i++) { let moved = 0; Q[0] = P[i * 3]; Q[1] = P[i * 3 + 1]; Q[2] = P[i * 3 + 2];
    for (const D of OUT) { const o = (P[i * 3 + D.a] - c[D.a]) * D.sg; if (!(o > 0)) { moved = -1; break; } const E2 = D.E + D.g; Q[D.a] = c[D.a] + (o <= E2 ? o * D.E / E2 : o - D.g) * D.sg; moved++; }
    // only the corner every outward gauge points into (Up + Left + Back = the upper-outer-back corner)
    if (moved < 2) continue; const nb = near(Q, 0); if (nb >= 0 && wB[nb] > up[i]) up[i] = wB[nb]; }
  if (cut) for (let i = 0; i < n; i++) up[i] = Math.min(up[i], dn[i]);
  // a part off to one side (a breast, a glute) never gains skin over the body's middle: the gauges reach up to the
  // cleavage / the crack but never onto the twin on the other side (its own weights there are left as they were)
  // (Daniel 2026-12-17, a strip inside the glute crack: the crack's own points sit right on the middle, so nothing
  // is gained within 3 mm of it and nothing at all, own weight included, past it)
  if (Math.abs(c[0]) > .02) { const sx = Math.sign(c[0]); for (let i = 0; i < n; i++) { const o = P[i * 3] * sx; if (o < 0) up[i] = 0; else if (o < .003 && up[i] > wB[i]) up[i] = wB[i]; } }
  if (spread != null && spread >= 0) { const F = spread / 100;   // the spread limit: a box round c, each side at its (moved) edge
    RF_JIG_COV.forEach((k, m) => { const [a, sg] = RF_JIG_COV_AX[k], d = []; for (let i = 0; i < n; i++) if (wB[i] > .25) { const o = (P[i * 3 + a] - c[a]) * sg; if (o > 0) d.push(o); }
      d.sort((p, q) => p - q); const edge = Math.max(.01, d.length ? d[Math.floor(d.length * .95)] : .01) + (cov[m] || 0) / 100;
      for (let i = 0; i < n; i++) { if (!(up[i] > 0)) continue; const o = (P[i * 3 + a] - c[a]) * sg - edge; if (o <= 0) continue;
        const keep = painted ? Math.min(up[i], wB[i]) : 0;   // painted: its own weight stays, only the gauges' spill fades
        if (F <= 1e-4 || o >= F) { up[i] = keep; continue; } const t = o / F; up[i] = Math.max(keep, up[i] * (1 - t * t * (3 - 2 * t))); } }); }
  if (crease > 0 && x.m) { let mx = 0; for (let i = 0; i < n; i++) if (wB[i] > mx) mx = wB[i];
    const T = rfJigFolds(x, wB, Math.min(.25, .5 * mx) + .35 * Math.min(1, crease) * mx); if (T) {   // higher crease = only the part's strong weight counts as its own side of the fold, so its own faint weight past the fold goes too
    const lim = .3 / crease;   // crease stop: the fold the weight has to climb over
    for (let i = 0; i < n; i++) if (up[i] > 0) { const t = Math.min(1, T[i] / lim); up[i] *= 1 - t * t * (3 - 2 * t); } } }
  return floor > 0 ? rfJigFloor(up, floor) : up; }
/* clean up (Daniel 2026-12-17: "clean up all the leakage around the area"): weight under floor goes, eased out over
   the 0.15 above it, so the faint spill round a part is dropped while its own strong weight is kept as it was */
function rfJigFloor(w, f) { for (let i = 0; i < w.length; i++) { const v = w[i]; if (!(v > 0)) continue; const t = Math.max(0, Math.min(1, (v - f) / .15)); w[i] = v * t * t * (3 - 2 * t); } return w; }
/* crease detection (Daniel 2026-12-17: "recognise when there is a crevice so that instead of immediately leaking to the
   next part, it first prioritises the crease"): over the body's surface (vertices welded across UV seams), every edge
   that bends INWARD (the normals turn toward each other: a fold, a crevice) costs how much it turns (0..2, about the
   bend angle in radians); flat and outward-curved skin is free. T[i] = the least inward bend to climb from the
   joint's own skin (its weight over a quarter) to point i (Dijkstra). Skin on this side of a fold, the fold's own
   valley included, stays near 0; the next part over the fold gets the whole bend (~1.4 for a right-angle fold) */
const RF_JIG_FOLD0 = 8;   // bends gentler than a 12.5 cm radius are not creases
function rfJigFolds(x, wB, s0 = .25) { const m = x.m, g = m.geometry, Na = g.attributes.normal; if (!Na) return null;
  const n = x.n, P = x.pos, seedKey = (() => { let h = 0, c = 0; for (let i = 0; i < n; i++) if (wB[i] > s0) { h = (h * 31 + i) % 2147483647; c++; } return c + ':' + h; })();
  // cached per geometry + seeds + space: the slider only changes the fade, so dragging it never redoes this
  const C = rfJigFolds.cache || (rfJigFolds.cache = new WeakMap()), M0 = x.M || m.bindMatrix, ck = seedKey + '|' + M0.elements.map(v => v.toFixed(4)).join(',');
  const hit = C.get(g); if (hit && hit.k === ck && hit.n === n) return hit.T;
  // weld across UV seams: sort vertices by a quantised position key
  const q = 2e4, ord = new Int32Array(n), kx = new Float64Array(n); for (let i = 0; i < n; i++) { ord[i] = i; kx[i] = Math.round(P[i * 3] * q) * 1e10 + Math.round(P[i * 3 + 1] * q) * 1e5 + Math.round(P[i * 3 + 2] * q); }
  ord.sort((a, b) => kx[a] - kx[b] || P[a * 3] - P[b * 3] || P[a * 3 + 1] - P[b * 3 + 1] || P[a * 3 + 2] - P[b * 3 + 2]);
  const id = new Int32Array(n); let u = -1, pk = NaN, px = NaN, py = NaN, pz = NaN;
  for (let r = 0; r < n; r++) { const i = ord[r], X = Math.round(P[i * 3] * q), Y = Math.round(P[i * 3 + 1] * q), Z = Math.round(P[i * 3 + 2] * q); if (X !== px || Y !== py || Z !== pz) { u++; px = X; py = Y; pz = Z; } id[i] = u; } u++;
  const nm = new THREE.Matrix3().getNormalMatrix(M0), v = new THREE.Vector3(), N = new Float64Array(u * 3), Pw = new Float64Array(u * 3), seed = new Uint8Array(u);
  for (let i = 0; i < n; i++) { const w = id[i]; v.fromBufferAttribute(Na, i).applyMatrix3(nm); N[w * 3] += v.x; N[w * 3 + 1] += v.y; N[w * 3 + 2] += v.z; Pw[w * 3] = P[i * 3]; Pw[w * 3 + 1] = P[i * 3 + 1]; Pw[w * 3 + 2] = P[i * 3 + 2]; if (wB[i] > s0) seed[w] = 1; }
  for (let w = 0; w < u; w++) { const l = Math.hypot(N[w * 3], N[w * 3 + 1], N[w * 3 + 2]) || 1; N[w * 3] /= l; N[w * 3 + 1] /= l; N[w * 3 + 2] /= l; }
  // edges (each triangle side, both ways) in CSR form; duplicates are harmless
  const ix = g.index ? g.index.array : null, tri = Math.floor((ix ? ix.length : n) / 3), deg = new Int32Array(u + 1);
  const vt = (t, k) => id[ix ? ix[t * 3 + k] : t * 3 + k];
  for (let t = 0; t < tri; t++) for (let k = 0; k < 3; k++) { const a = vt(t, k), b = vt(t, (k + 1) % 3); if (a !== b) { deg[a + 1]++; deg[b + 1]++; } }
  for (let w = 0; w < u; w++) deg[w + 1] += deg[w];
  const to = new Int32Array(deg[u]), cost = new Float64Array(deg[u]), len = new Float64Array(deg[u]), fill = deg.slice(0, u);
  for (let t = 0; t < tri; t++) for (let k = 0; k < 3; k++) { const a = vt(t, k), b = vt(t, (k + 1) % 3); if (a === b) continue;
    const dx = Pw[b * 3] - Pw[a * 3], dy = Pw[b * 3 + 1] - Pw[a * 3 + 1], dz = Pw[b * 3 + 2] - Pw[a * 3 + 2], l = Math.hypot(dx, dy, dz) || 1e-9;
    const c = Math.max(0, -((N[b * 3] - N[a * 3]) * dx + (N[b * 3 + 1] - N[a * 3 + 1]) * dy + (N[b * 3 + 2] - N[a * 3 + 2]) * dz) / (l * l));   // inward bend per metre along this edge
    to[fill[a]] = b; cost[fill[a]] = c; len[fill[a]++] = l; to[fill[b]] = a; cost[fill[b]] = c; len[fill[b]++] = l; }
  // each vertex's sharpest inward bend in any direction (1/m; a crease bends sharply across, a saddle like the crotch
  // too), minus RF_JIG_FOLD0 so gentle body curves are free; an edge costs its length x its ends' mean = the bend climbed
  const K = new Float64Array(u); for (let w = 0; w < u; w++) { let mx = 0; for (let k = deg[w]; k < deg[w + 1]; k++) if (cost[k] > mx) mx = cost[k]; K[w] = Math.max(0, mx - RF_JIG_FOLD0); }
  for (let w = 0; w < u; w++) for (let k = deg[w]; k < deg[w + 1]; k++) cost[k] = len[k] * (K[w] + K[to[k]]) / 2 + 1e-6 * len[k];
  // Dijkstra with a typed binary heap (lazy deletion)
  const D = new Float64Array(u).fill(Infinity), cap = deg[u] + u + 1, HD = new Float64Array(cap), HV = new Int32Array(cap); let hn = 0;
  const push = (d, w) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (HD[p] <= d) break; HD[i] = HD[p]; HV[i] = HV[p]; i = p; } HD[i] = d; HV[i] = w; };
  const pop = () => { const w = HV[0], ld = HD[--hn], lv = HV[hn]; let i = 0; for (;;) { const l = i * 2 + 1; if (l >= hn) break; const r = l + 1, c = r < hn && HD[r] < HD[l] ? r : l; if (HD[c] >= ld) break; HD[i] = HD[c]; HV[i] = HV[c]; i = c; } HD[i] = ld; HV[i] = lv; return w; };
  for (let w = 0; w < u; w++) if (seed[w]) { D[w] = 0; push(0, w); }
  while (hn > 0) { const d = HD[0], w = pop(); if (d > D[w]) continue; for (let k = deg[w]; k < deg[w + 1]; k++) { const b = to[k], nd = d + cost[k]; if (nd < D[b]) { D[b] = nd; push(nd, b); } } }
  const T = new Float32Array(n); for (let i = 0; i < n; i++) T[i] = D[id[i]];
  C.set(g, {k: ck, n, T}); return T; }
/* Add / place the jiggle bones and share the weights out. meshes = SkinnedMeshes whose CURRENT weights are the ones to
   start from (the caller restores them first on a re-bake); find(name) = the bone of a rig joint name. Returns the
   number of skin points that jiggle. Joints no longer in the list keep their (idle) bone with no weight. */
/* one skin point, one jiggling part: parts = [{wB (own weights as they came), wC (covered weights, cut in place)}] on
   the same mesh. A point goes to the part whose (covered) weight is highest there, so a part's coverage gauges win
   the skin they are set to reach over another part's faint own weight (equal: the one with more own weight). Every other part's wC there = 0 (part.cut = true when that happened). Returns any cut */
/* a dedicated flesh bone (a breast / glute bone, not one of the game skeleton's limbs) keeps its own painted skin
   (own weight >= RF_JIG_FLESH) against a jiggling limb (Daniel 2026-12-18: Freya's jiggling thigh took ~60 % of the
   painted glute, whose upper 40 % was all that still jiggled) */
const RF_JIG_SEAM = .04, RF_JIG_FLESH = .1, rfJigLimb = n => RF_BONES.some(b => b[0] === n);
function rfJigOwn(n, parts) { let any = false; const fl = parts.map(P => !rfJigLimb(P.n));
  for (let i = 0; i < n; i++) { let o = -1, best = 0;
    for (let p = 0; p < parts.length; p++) { const P = parts[p], sc = P.wC[i] + 1e-3 * P.wB[i] + (fl[p] && P.wB[i] >= RF_JIG_FLESH ? 1 : 0); if (sc > best) { best = sc; o = p; } }
    for (let p = 0; p < parts.length; p++) if (p !== o && parts[p].wC[i] > 0) { parts[p].wC[i] = 0; parts[p].cut = any = true; } }
  return any; }
/* a still seam between parts (Daniel 2026-12-19: "split these two weight skins from each other so that they are no
   longer touching"): one point one part still let a point of one part share a skin triangle with a point of another
   (Freya's glute and jiggling thigh interlocked along the outer hip, 73 triangles a side). Every mesh edge (welded
   seams included) whose two ends follow two different parts loses the weaker end (a limb's before a flesh part's), until no triangle holds two parts:
   a line of skin that follows neither always runs between them. x = {m (mesh), pos, n}, parts = [{wC}] (cut in place).
   Returns null (nothing cut) or zone (per point: the part that won its seam point, else -1), which rfJigBuffer counts
   as that part's skin, so the loser still eases to 0 before the seam instead of stepping down at it */
function rfJigSplit(x, parts) { const g = x.m && x.m.geometry, idx = g && g.index ? g.index.array : null; if (!idx || parts.length < 2) return false;
  const n = x.n, P = x.pos, key = i => Math.round(P[i * 3] * 1e4) + ',' + Math.round(P[i * 3 + 1] * 1e4) + ',' + Math.round(P[i * 3 + 2] * 1e4);
  const G = new Map(), rep = new Int32Array(n); for (let i = 0; i < n; i++) { const k = key(i); let r = G.get(k); if (r == null) G.set(k, r = i); rep[i] = r; }
  const nb = new Map(); for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = rep[idx[t + e]], b = rep[idx[t + (e + 1) % 3]]; if (a === b) continue;
    let l = nb.get(a); if (!l) nb.set(a, l = new Set()); l.add(b); l = nb.get(b); if (!l) nb.set(b, l = new Set()); l.add(a); }
  const own = new Int16Array(n).fill(-1), ow = new Float32Array(n);   // per welded point: its part and that part's weight
  for (let i = 0; i < n; i++) { const r = rep[i]; parts.forEach((q, k) => { if (q.wC[i] > ow[r]) { ow[r] = q.wC[i]; own[r] = k; } }); }
  const fl = parts.map(q => !rfJigLimb(q.n)), drop = new Int16Array(n).fill(-1); let any = false;   // a flesh part (breast, glute) keeps its skin against a limb, as in rfJigOwn
  for (let pass = 0; pass < 8; pass++) { let c = 0;
    nb.forEach((l, a) => { if (own[a] < 0 || drop[a] >= 0) return; l.forEach(b => { if (own[b] < 0 || drop[b] >= 0 || drop[a] >= 0 || own[b] === own[a]) return; const sa = ow[a] + (fl[own[a]] ? 1 : 0), sb = ow[b] + (fl[own[b]] ? 1 : 0), lo = sa < sb || (sa === sb && a < b) ? a : b; drop[lo] = own[lo === a ? b : a]; c++; }); });
    if (!c) break; any = true; }
  if (!any) return null; const zone = new Int16Array(n).fill(-1);
  for (let i = 0; i < n; i++) { const z = drop[rep[i]]; if (z < 0) continue; zone[i] = z; parts.forEach(q => { if (q.wC[i] > 0) { q.wC[i] = 0; q.cut = true; } }); }
  return zone; }
/* still buffer between parts (Daniel 2026-12-17: nothing of one part may touch another, "even if you create layers so
   they don't interfere"): a hard step from a jiggling point to a still one tears the skin open when it shakes, so every
   part's weight eases to 0 over RF_JIG_BUF metres before any skin another part owns and before the body's middle (a part
   off to one side). The points right at the border follow neither part: the skin between two parts never moves apart.
   P = positions (n x 3), parts = [{wB, wC}] (wC cut in place). Returns true when anything changed */
const RF_JIG_BUF = .025, RF_JIG_BUF_LIMB = .06;
function rfJigBuffer(P, n, parts, zone) { const own = new Int16Array(n).fill(-1); let any = false;
  parts.forEach((q, k) => { for (let i = 0; i < n; i++) if (q.wC[i] > 1e-3) own[i] = k; }); if (zone) for (let i = 0; i < n; i++) if (zone[i] >= 0) own[i] = zone[i];
  parts.forEach((q, k) => { let mx = 0, mw = 0; for (let i = 0; i < n; i++) if (q.wB[i] > .25) { mx += P[i * 3] * q.wB[i]; mw += q.wB[i]; }
    const cx = mw > 0 ? mx / mw : 0, sx = Math.abs(cx) > .02 ? Math.sign(cx) : 0;
    const B = []; for (let i = 0; i < n; i++) if ((own[i] >= 0 && own[i] !== k) || (sx && P[i * 3] * sx < .003)) B.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const R = q.n && rfJigLimb(q.n) ? RF_JIG_BUF_LIMB : RF_JIG_BUF;
    if (!B.length) return; const BP = Float32Array.from(B), near = rfJigNear(BP, BP.length / 3, R), Q = new Float32Array(3);
    for (let i = 0; i < n; i++) { if (!(q.wC[i] > 0)) continue; Q[0] = P[i * 3]; Q[1] = P[i * 3 + 1]; Q[2] = P[i * 3 + 2]; const j = near(Q, 0); if (j < 0) continue;
      const d = Math.hypot(BP[j * 3] - Q[0], BP[j * 3 + 1] - Q[1], BP[j * 3 + 2] - Q[2]), t = Math.min(1, d / R), f = t * t * (3 - 2 * t);
      if (f < 1) { q.wC[i] *= f; q.cut = any = true; } } });
  return any; }
/* every jiggling part's own skin and covered weights, then one point one part + the still buffer (rfJiggleBake's
   first step; Weight Studio 3D's Jiggle view runs the same to show what each jiggle bone takes). M = [{m (mesh),
   W {si, sw}, pos (bind space), n, M (bind matrix), bones (optional: what si indexes; else m.skeleton.bones)}],
   L = rfJigList entries with A = the joint's bone (as found in bones). Sets e.best {x, j, c}, e.wB, e.wC, e.own.
   memo (optional) = {key(e) -> string, map}: a part whose key is unchanged reuses its covered weights */
function rfJigParts(M, L, memo) {
  // first every part's own skin (the mesh with most of its weight) and its covered weights, from the weights as they
  // came (before any part moves skin to its jiggle bone), so one part never sees another's jiggle bone as free skin
  L.forEach(e => { const A = e.A;
    // the body's own skin, never a piece of clothing over it (Daniel 2026-12-22: Lucia's bra has more points on her
    // pectorals than her low-res body, so the bra was taken as the skin and the chest above the cups never jiggled =
    // a sharp edge); clothes only when no skin mesh carries the joint
    const skin = rfJigIsSkin;
    let best = null; M.forEach(x => { const j = (x.bones || x.m.skeleton.bones).indexOf(A); if (j < 0 || rfJigWorn(x)) return; let c = 0; for (let i = 0; i < x.n * 4; i++) if (x.W.si[i] === j && x.W.sw[i] > 0) c++;
      const s = c > 0 && skin(x); if (!best || (s && !best.s) || (s === best.s && c > best.c)) best = {x, j, c, s}; });
    if (!best || !best.c) return; e.best = best; const mk = memo && memo.key(e) + '|' + M.indexOf(best.x), hit = mk && memo.map.get(mk);
    if (hit) { e.wB = hit.wB; e.wC = Float32Array.from(hit.wC); rfJigAlong(e, best.x); return; }
    const body = best.x, wB = new Float32Array(body.n);
    for (let i = 0; i < body.n; i++) for (let k = 0; k < 4; k++) if (body.W.si[i * 4 + k] === best.j && body.W.sw[i * 4 + k] > 0) wB[i] = body.W.sw[i * 4 + k];
    const cov = e.cov && e.cov.some(x => Math.abs(x) > 1e-3) ? e.cov : null;
    e.wB = wB; e.wC = Float32Array.from(cov || e.spread != null || e.crease > 0 || e.floor > 0 ? rfJigCoverage(body, wB, e.cov || [0, 0, 0, 0, 0, 0], e.spread, e.crease, e.floor, e.painted) : wB);
    if (mk) { if (memo.map.size > 64) memo.map.clear(); memo.map.set(mk, {wB, wC: Float32Array.from(e.wC)}); }
    rfJigAlong(e, body); });
  // one skin point, one part (Daniel 2026-12-17: "under no circumstance should a part's weighting touch one of the
  // other parts"): a point goes to the jiggling part with most of its own weight there, else the one covering it most
  M.forEach(x => { const P = L.filter(e => e.best && e.best.x === x); if (!P.length) return; let zone = null; if (P.length > 1) { rfJigOwn(x.n, P); zone = rfJigSplit(x, P); } rfJigBuffer(x.pos, x.n, P, zone); rfJigFade(x.pos, x.n, P); P.forEach(e => { if (e.cut) e.own = true; }); });
  return L; }
/* down the limb (Daniel 2026-12-24: "Lucia's whole upper leg is shaking ... it should only be her glutes, with a
   secondary shake to the upper half of the thigh, it shouldn't be shaking by her knees"). len 0..100 (%, 0 / missing =
   off, as before) = how far down the limb the jiggling skin reaches, measured from the limb's top joint toward the next
   joint down (a thigh: hip -> knee). Full weight over the first half of that, then an S-curve to none at len %, so the
   skin by the next joint (the knee) never shakes. A joint with no child bone of its own (Lucia's thigh twist) measures
   along its parent's limb. Scales the part's covered weights e.wC in place (x = the part's skin mesh); clothes follow
   the skin under them (the bake's limit on: nothing past the body's share) */
/* (x.boneOf: Weight Studio 3D's parts name their joint by its bone number; it turns that into the bone) */
function rfJigAlongF(e, x) { const L = (e.len || 0) / 100; if (!(L > 0) || !x || !x.m || !x.m.skeleton) return null;
  const sk = x.m.skeleton, A = e.A && e.A.isBone ? e.A : x.boneOf ? x.boneOf(e.A) : null; if (!A) return null; const bind = b => { const k = sk.bones.indexOf(b); return k >= 0 ? new THREE.Matrix4().copy(sk.boneInverses[k]).invert() : null; };
  const kid = b => b.children.filter(c => c.isBone && !/^(Swing_|Weapon)/.test(c.name)).sort((a, b) => b.position.lengthSq() - a.position.lengthSq())[0];
  let RT = bind(A), c = kid(A);
  if (!c) { const P = A.parent; if (!P || !P.isBone) return null; RT = bind(P) || (RT && RT.clone().multiply(new THREE.Matrix4().compose(A.position, A.quaternion, A.scale).invert())); c = kid(P); }
  if (!RT || !c) return null; const p0 = new THREE.Vector3().setFromMatrixPosition(RT), seg = c.position.clone().applyMatrix4(RT).sub(p0), l2 = seg.lengthSq(); if (!(l2 > 1e-10)) return null;
  return (P, i) => { const t = Math.max(0, ((P[i * 3] - p0.x) * seg.x + (P[i * 3 + 1] - p0.y) * seg.y + (P[i * 3 + 2] - p0.z) * seg.z) / l2) / L;
    if (t <= .5) return 1; if (t >= 1) return 0; const u = (1 - t) / .5; return u * u * (3 - 2 * u); }; }
function rfJigAlong(e, x) { if (!e.wC) return; const f = rfJigAlongF(e, x); if (!f) return; const w = e.wC;
  for (let i = 0; i < x.n; i++) if (w[i] > 0) w[i] *= f(x.pos, i);
  e.cut = true; }
/* a mesh of the body's own skin (not clothes, hair, lashes ...): Lucia's body comes as several submeshes (hips, legs ...) */
// a worn wardrobe piece (garment3d.js) is never the body: a long robe carries more thigh weight than some legs do
const rfJigWorn = x => !!(x && x.m && x.m.userData.c3d && x.m.userData.c3d.gar);
const rfJigIsSkin = x => !!x && !!x.m && !RF_NOT_SKIN.test(x.m.name || '') && !(x.m.parent && !x.m.parent.isBone && RF_NOT_SKIN.test(x.m.parent.name || ''));
/* fade up (Daniel 2026-12-19: "needs some weighting fading up slightly to remove that sharp angle from the upper
   chest"). fade_up (cm, 0..10, 0 = off), upper half of the part only (above its centre): still skin above its top edge
   (mostly upward from its nearest weighted point, a real edge under .3) takes that edge's weight easing to 0 over
   fade_up cm, then the band (its soft edge + the new slope) is smoothed, so the top bends onto the chest instead of
   kinking. Never onto another part's skin or across the body's middle; the cleavage, sides and fold below are left as
   they are. Makes the bake use these weights (e.own, e.grow). P = bind positions, parts = [{wB, wC, ...}] */
function rfJigFade(P, n, parts) { const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  parts.forEach((q, k) => { const up = (q.fade_up || 0) / 100; if (!(up > 0)) return;
    const others = i => parts.some((o, m) => m !== k && o.wC[i] > 1e-3);
    let mx = 0, my = 0, mw = 0; for (let i = 0; i < n; i++) if (q.wB[i] > .25) { mx += P[i * 3] * q.wB[i]; my += P[i * 3 + 1] * q.wB[i]; mw += q.wB[i]; } const sx = mw > 0 && Math.abs(mx / mw) > .02 ? Math.sign(mx / mw) : 0, cy = mw > 0 ? my / mw : -1e9;
    if (up > 0) { const S = [], si = []; for (let i = 0; i < n; i++) if (q.wC[i] > 1e-3) { S.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); si.push(i); }
      if (S.length) { const SP = Float32Array.from(S), near = rfJigNear(SP, si.length, up), h = Math.max(.008, up / 4), zone = [];
        const Zs = []; for (let i = 0; i < n; i++) if (!(q.wC[i] > 1e-3)) Zs.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
        const edge = rfJigNear(Float32Array.from(Zs), Zs.length / 3, h);
        // upper half only (above the part's centre: the top and upper slope; the cleavage, sides and fold below are left as
        // they are). Still skin above the part's edge (mostly upward from its nearest weighted point, which is a real edge: under .3,
        // so a hole inside the part such as the nipple is left alone; not another part's, not across the middle) takes
        // that edge's weight, easing to 0 over fade_up cm
        for (let i = 0; i < n; i++) { if (P[i * 3 + 1] < cy) continue; if (q.wC[i] > 1e-3) { if (q.wC[i] < .6 && edge(P, i) >= 0) zone.push(i); continue; }
          if (others(i) || (sx && P[i * 3] * sx < .003)) continue; const j = near(P, i); if (j < 0) continue; const we = q.wC[si[j]];
          const dx = P[i * 3] - SP[j * 3], dy = P[i * 3 + 1] - SP[j * 3 + 1], dz = P[i * 3 + 2] - SP[j * 3 + 2], d = Math.hypot(dx, dy, dz);
          if (!(dy > 0) || dy < .5 * d || we >= .3) continue; q.wC[i] = we * (1 - sm(d / up)); if (q.wC[i] > 1e-3) { zone.push(i); q.grow = q.cut = true; } else q.wC[i] = 0; }
        // then a light smoothing over that band (the part's soft edge + the new slope), so the edge's step becomes a slope
        const G = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, c = v => Math.floor(v / h);
        for (let i = 0; i < n; i++) { if (others(i)) continue; const kk = key(c(P[i * 3]), c(P[i * 3 + 1]), c(P[i * 3 + 2])); let l = G.get(kk); if (!l) G.set(kk, l = []); l.push(i); }   // every point (zeros too: the slope eases into the still skin)
        const inz = new Uint8Array(n); zone.forEach(i => inz[i] = 1);
        const nb = zone.map(i => { const out = [], x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], cx = c(x), cy = c(y), cz = c(z);
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) { const l = G.get(key(cx + a, cy + b, cz + d)); if (!l) continue;
            for (const j of l) { const r2 = ((P[j * 3] - x) ** 2 + (P[j * 3 + 1] - y) ** 2 + (P[j * 3 + 2] - z) ** 2) / (h * h); if (r2 <= 1) out.push(j, Math.exp(-3 * r2)); } }
          return out; });
        const w = Float32Array.from(q.wC), w2 = new Float32Array(zone.length);
        for (let it = 0; it < 3; it++) { zone.forEach((i, z) => { const l = nb[z]; let s = 0, t = 0; for (let m = 0; m < l.length; m += 2) { s += w[l[m]] * l[m + 1]; t += l[m + 1]; } w2[z] = t > 0 ? s / t : w[i]; });
          zone.forEach((i, z) => { w[i] = w2[z]; }); }
        zone.forEach(i => { q.wC[i] = w[i] > 2e-3 ? w[i] : 0; q.cut = true; }); } }
  }); }
/* point i: g of its jiggle share (slot js) hangs on the sag bone gj. All of it: the slot just changes bone; part of it:
   it needs one more influence (a free slot, else the smallest other gives way as in the bake: tiny = shared out,
   bigger = to A's slot / the biggest other). keep = A's slot (-1 none) */
function rfSagSplit(I, Wt, i, js, keep, gj, g) { const t = Wt[i * 4 + js]; g = Math.min(t, g); if (g < 1e-4) return;
  if (g > t - 1e-4) { I[i * 4 + js] = gj; return; }
  let free = -1; for (let k = 0; k < 4; k++) if (k !== js && !(Wt[i * 4 + k] > 0)) free = k;
  if (free < 0) { let lo = -1; for (let k = 0; k < 4; k++) if (k !== js && k !== keep && (lo < 0 || Wt[i * 4 + k] < Wt[i * 4 + lo])) lo = k; if (lo < 0) return;
    const wl = Wt[i * 4 + lo];
    if (wl < RF_JIG_FREE) { for (let k = 0; k < 4; k++) if (k !== lo) Wt[i * 4 + k] /= 1 - wl; g = Math.min(Wt[i * 4 + js], g / (1 - wl) * (1 - wl)); }
    else { let to = keep; if (to < 0) for (let k = 0; k < 4; k++) if (k !== lo && k !== js && (to < 0 || Wt[i * 4 + k] > Wt[i * 4 + to])) to = k; if (to < 0) to = js; Wt[i * 4 + to] += wl; }
    Wt[i * 4 + lo] = 0; free = lo; }
  Wt[i * 4 + js] -= g; I[i * 4 + free] = gj; Wt[i * 4 + free] = g; }
/* smooth surface (Daniel 2026-12-23: "smooth out this edge at the bottom of the breast"): Lucia has one row of
   triangles, ~3.5 cm, across the fold, so the breast's lower outline is a few long straight segments and shows their
   corners. A joint with surf on gets its skin's triangles split (RF_SURF_LEVELS times, each in 4) at every bake; the new
   points sit on the CURVED surface the vertex normals describe (Phong tessellation), so the outline is a round curve.
   Neighbours split the shared edges too (no cracks, also across the body's submeshes: edges matched by bind-space
   position). Original points and their weights are never changed (they move exactly as before); new points take the
   mean of their edge's attributes, skin and hang shapes. The split comes LAST (end of rfJiggleSetup, after the bake and
   the hang shapes' sim): a finer mesh fed to the bake / sim moved and shaped the breast differently (tried first). Each
   bake takes the last split off (geometry.userData.rfSub) and notes the points to split (userData.rfSurfOn), so body
   edits (Character Studio) stay in step. The .glb and the saved weights are unchanged */
const RF_SURF_LEVELS = 2, RF_SURF_PHONG = .75;
function rfJigSurfUndo(g) { const u = g.userData.rfSub; if (!u) return; const n0 = u.n0, cut = A => { const k = A.itemSize, out = new THREE.BufferAttribute(A.array.slice(0, n0 * k), k, A.normalized); out.name = A.name; return out; };
  for (const nm in g.attributes) g.setAttribute(nm, cut(g.attributes[nm])); for (const nm in g.morphAttributes) g.morphAttributes[nm] = g.morphAttributes[nm].map(cut);
  g.setIndex(new THREE.BufferAttribute(u.idx0.slice(), 1)); g.clearGroups(); u.groups0.forEach(gr => g.addGroup(gr.start, gr.count, gr.materialIndex)); g.userData.rfSub = null; }
function rfJigSurface(meshes, ON) {
  const all = meshes.filter(m => m.isSkinnedMesh && m.skeleton && m.geometry.index && m.geometry.attributes.skinIndex && !RF_NOT_SKIN.test(m.name || '') && !(m.parent && !m.parent.isBone && RF_NOT_SKIN.test(m.parent.name || '')));
  const B = all.filter(m => ON.has(m)); if (!B.length) return;
  B.forEach(m => { const g = m.geometry; g.userData.rfSub = {n0: g.attributes.position.count, idx0: g.index.array.slice(), groups0: g.groups.map(gr => Object.assign({}, gr))}; });
  const v = new THREE.Vector3(), key = (x, i) => { v.fromBufferAttribute(x.geometry.attributes.position, i).applyMatrix4(x.bindMatrix); return Math.round(v.x * 1e4) + ',' + Math.round(v.y * 1e4) + ',' + Math.round(v.z * 1e4); };
  for (let lv = 0; lv < RF_SURF_LEVELS; lv++) {
    const lvOn = new Map(); if (lv > 0) B.forEach(m => { const n = m.geometry.attributes.position.count, o0 = ON.get(m), a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = i < o0.length ? o0[i] : 1; lvOn.set(m, a); });
    // 1) the edges to split: every edge of a triangle touching the joints' skin (position keys, shared by every mesh)
    const cut = new Set(), K = new Map();
    B.forEach(m => { const g = m.geometry, I = g.attributes.skinIndex, Wt = g.attributes.skinWeight, n = g.attributes.position.count, ks = new Array(n), on = new Uint8Array(n);
      const o0 = ON.get(m); for (let i = 0; i < n; i++) { ks[i] = key(m, i); if (lv === 0 ? o0[i] : lvOn.get(m)[i]) on[i] = 1; }
      K.set(m, ks); const ix = g.index;
      for (let t = 0; t < ix.count; t += 3) { const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2); if (!(on[a] || on[b] || on[c])) continue;
        [[a, b], [b, c], [c, a]].forEach(([p, q]) => { if (ks[p] !== ks[q]) cut.add(ks[p] < ks[q] ? ks[p] + '|' + ks[q] : ks[q] + '|' + ks[p]); }); } });
    // 2) split them in every mesh
    B.forEach(m => { const g = m.geometry, ks = K.get(m), n0 = g.attributes.position.count, ix = g.index, mid = new Map(), add = [];
      const isCut = (p, q) => ks[p] !== ks[q] && cut.has(ks[p] < ks[q] ? ks[p] + '|' + ks[q] : ks[q] + '|' + ks[p]);
      const M = (p, q) => { const k = p < q ? p + ',' + q : q + ',' + p; let r = mid.get(k); if (r == null) { r = n0 + add.length; add.push(p < q ? [p, q] : [q, p]); mid.set(k, r); } return r; };
      const had = g.groups.length > 0, groups = had ? g.groups.map(gr => Object.assign({}, gr)) : [{start: 0, count: ix.count, materialIndex: 0}], out = [], ng = [];
      groups.forEach(gr => { const s0 = out.length;
        for (let t = gr.start; t < gr.start + gr.count; t += 3) { const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2), cab = isCut(a, b), cbc = isCut(b, c), cca = isCut(c, a), nc = cab + cbc + cca;
          if (!nc) { out.push(a, b, c); continue; }
          if (nc === 3) { const ab = M(a, b), bc = M(b, c), ca = M(c, a); out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue; }
          const [x, y, z, c2] = cab ? [a, b, c, cbc] : cbc ? [b, c, a, cca] : [c, a, b, cab], xy = M(x, y);   // the first cut edge is (x, y)
          if (nc === 1) { out.push(x, xy, z, xy, y, z); continue; }
          if (c2) { const yz = M(y, z); out.push(x, xy, z, xy, y, yz, xy, yz, z); } else { const zx = M(z, x); out.push(x, xy, zx, xy, y, z, xy, z, zx); } }
        ng.push({start: s0, count: out.length - s0, materialIndex: gr.materialIndex}); });
      if (!add.length) return;
      const N = n0 + add.length, grow = (A, norm) => { const k = A.itemSize, src = A.array, dst = new src.constructor(N * k); dst.set(src.subarray(0, n0 * k));
        add.forEach(([p, q], j) => { const o = (n0 + j) * k; let l = 0; for (let c = 0; c < k; c++) { dst[o + c] = (src[p * k + c] + src[q * k + c]) / 2; l += dst[o + c] * dst[o + c]; } if (norm && l > 1e-12) { l = Math.sqrt(l); for (let c = 0; c < k; c++) dst[o + c] /= l; } });
        const r = new THREE.BufferAttribute(dst, k, A.normalized); r.name = A.name; return r; };
      const P0 = g.attributes.position.array, N0 = g.attributes.normal ? g.attributes.normal.array : null;
      for (const nm in g.attributes) { if (nm === 'skinIndex' || nm === 'skinWeight') continue; g.setAttribute(nm, grow(g.attributes[nm], nm === 'normal')); }
      // Phong: the midpoint pulled toward both ends' tangent planes (the surface the normals describe), not left on the flat edge
      if (N0) { const P = g.attributes.position.array; add.forEach(([p, q], j) => { const o = (n0 + j) * 3; let dx = 0, dy = 0, dz = 0;
        [p, q].forEach(u => { const d = (P[o] - P0[u * 3]) * N0[u * 3] + (P[o + 1] - P0[u * 3 + 1]) * N0[u * 3 + 1] + (P[o + 2] - P0[u * 3 + 2]) * N0[u * 3 + 2]; dx -= d * N0[u * 3] / 2; dy -= d * N0[u * 3 + 1] / 2; dz -= d * N0[u * 3 + 2] / 2; });
        const c = N0[p * 3] * N0[q * 3] + N0[p * 3 + 1] * N0[q * 3 + 1] + N0[p * 3 + 2] * N0[q * 3 + 2], t = Math.max(0, Math.min(1, (c - .35) / .45)), k = RF_SURF_PHONG * t * t * (3 - 2 * t);   // a real crease (the fold: ends facing far apart) is left as it is, no lip
        P[o] += k * dx; P[o + 1] += k * dy; P[o + 2] += k * dz; }); }
      for (const nm in g.morphAttributes) g.morphAttributes[nm] = g.morphAttributes[nm].map(A => grow(A, false));
      { const I = g.attributes.skinIndex, Wt = g.attributes.skinWeight, si = new Float32Array(N * 4), sw = new Float32Array(N * 4);
        for (let i = 0; i < n0; i++) for (let k = 0; k < 4; k++) { si[i * 4 + k] = rfComp(I, i, k); sw[i * 4 + k] = rfComp(Wt, i, k); }
        add.forEach(([p, q], j) => { const acc = new Map(); [p, q].forEach(u => { for (let k = 0; k < 4; k++) { const w = sw[u * 4 + k]; if (w > 0) acc.set(si[u * 4 + k], (acc.get(si[u * 4 + k]) || 0) + w / 2); } });
          const top = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 4), tot = top.reduce((a_, e) => a_ + e[1], 0) || 1, o = (n0 + j) * 4; top.forEach(([b, w], k) => { si[o + k] = b; sw[o + k] = w / tot; }); });
        const SI = new (I.array.constructor)(N * 4); for (let i = 0; i < N * 4; i++) SI[i] = si[i];
        g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); }
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1)); g.clearGroups(); if (had) ng.forEach(gr => g.addGroup(gr.start, gr.count, gr.materialIndex));
      g.computeBoundingBox(); g.computeBoundingSphere(); }); } }
function rfJiggleBake(meshes, list, find) {
  const bm = new THREE.Matrix4(), v = new THREE.Vector3(), seg = new THREE.Vector3(), q = new THREE.Vector3(); let moved = 0;
  const L = list.map(e => { const A = find(e.n); return A && A.isBone ? Object.assign({A}, e) : null; }).filter(Boolean);
  // smooth surface: the last split comes off first; the points the joints move are noted now (plain weights), the split
  // itself comes AFTER the bake, so the bake (and how the flesh moves) is exactly as without it
  meshes.forEach(m => m.geometry && rfJigSurfUndo(m.geometry));
  const SB = L.filter(e => e.surf > 0).map(e => e.A); meshes.forEach(m => { if (m.geometry) m.geometry.userData.rfSurfOn = null; });
  if (SB.length) meshes.forEach(m => { if (!m.isSkinnedMesh || !m.skeleton || !m.geometry.index || !m.geometry.attributes.skinIndex) return; const js = SB.map(b => m.skeleton.bones.indexOf(b)).filter(j => j >= 0); if (!js.length) return;
    const g = m.geometry, I = g.attributes.skinIndex, Wt = g.attributes.skinWeight, n = g.attributes.position.count, on = new Uint8Array(n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (rfComp(Wt, i, k) > 0 && js.includes(rfComp(I, i, k))) on[i] = 1; g.userData.rfSurfOn = on; });
  // every jiggle bone made so far goes idle first (back at its centroid, no physics), the listed ones are set again
  meshes.forEach(m => m.skeleton && m.skeleton.bones.forEach(b => { if (b && b.userData.rfJig) { b.position.fromArray(b.userData.rfJig.lc); b.quaternion.set(0, 0, 0, 1); b.scale.set(1, 1, 1); b.userData.rfJig = null; } if (b && b.userData.rfSag) { b.position.set(0, 0, 0); b.userData.rfSag = null; } }));
  // per mesh: plain weights, bind-space positions
  const M = meshes.filter(m => m.isSkinnedMesh && m.skeleton && m.geometry.attributes.skinIndex).map(m => { const W = rfJigPlain(m.geometry), P = m.geometry.attributes.position, n = P.count, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix); v.toArray(pos, i * 3); }
    return {m, W, pos, n, M: m.bindMatrix}; });
  const C = L.some(e => e.col > 0) ? rfJigColBones(M.filter(x => !rfJigWorn(x)), find) : [];
  rfJigParts(M, L);
  L.forEach(e => { const A = e.A, best = e.best; if (!best) return;
    // A's segment (bind space), from the mesh with most of A's skin
    const RA = bm.copy(best.x.m.skeleton.boneInverses[best.j]).invert().clone(), pa = new THREE.Vector3().setFromMatrixPosition(RA), sA = rfJigScale(RA);
    let tb = find(rfTail(e.n) || ''); if (!tb || tb.parent !== A) tb = A.children.filter(c => c.isBone && !/^(Swing_|Weapon)/.test(c.name)).sort((a, b) => b.position.lengthSq() - a.position.lengthSq())[0];
    const pt = tb ? tb.position.clone().applyMatrix4(RA) : pa.clone(); seg.subVectors(pt, pa); const l2 = seg.lengthSq();
    const dist = p => { const t = l2 > 1e-12 ? Math.max(0, Math.min(1, q.subVectors(p, pa).dot(seg) / l2)) : 0; return p.distanceTo(q.copy(pa).addScaledVector(seg, t)); };
    // fall-off scale: 90th percentile distance of the skin that mostly follows A
    const ds = []; M.forEach(x => { if (rfJigWorn(x)) return; const j = x.m.skeleton.bones.indexOf(A); if (j < 0) return;
      for (let i = 0; i < x.n; i++) for (let k = 0; k < 4; k++) if (x.W.si[i * 4 + k] === j && x.W.sw[i * 4 + k] > .5) { ds.push(dist(v.fromArray(x.pos, i * 3))); break; } });
    ds.sort((a, b) => a - b); const dmax = Math.max(1e-4, ds.length ? ds[Math.floor(ds.length * .9)] : .05);
    // painted weights (Weight Studio 3D) are used AS PAINTED (Daniel 2026-12-18: the bake halved them with Amount and
    // re-shaped them with this fall-off, so the game never showed what the Jiggle view showed); Amount then only sets
    // the reach. Other weights: Amount x the fall-off, as before
    const own = (x, i, w) => { if (e.painted) return w; const t = Math.min(1, dist(v.fromArray(x.pos, i * 3)) / dmax), f = t * t * (3 - 2 * t); return e.amt * w * (.25 + .75 * f); };
    // clothes / hair over the skin move as the skin right under them (else the skin pokes through when they part)
    const body = best.x, sB = new Float32Array(body.n), wC = e.wC;   // the joint's weights on the body, stretched / pulled in per direction, minus other parts' skin
    const cov = e.cov && e.cov.some(x => Math.abs(x) > 1e-3) ? e.cov : e.grow ? [0, 0, 0, 0, 0, 0] : null;   // fade up = skin past the joint's own (like coverage)
    for (let i = 0; i < body.n; i++) if (wC[i] > 0) sB[i] = own(body, i, wC[i]);
    const near = rfJigNear(body.pos, body.n, .04);
    // a cloth point takes the body's share round it (Gaussian over 1.5 cm, its zeros included), not its one nearest body
    // point's: the nearest point flips from point to point along a strap, so a jiggling thigh tore the thong into a
    // sawtooth (Daniel 2026-12-19, the jagged leg side on a forward bend)
    const SH = .015, SG = new Map(), sk3 = (x, y, z) => Math.floor(x / SH) + ',' + Math.floor(y / SH) + ',' + Math.floor(z / SH);
    for (let i = 0; i < body.n; i++) { const k = sk3(body.pos[i * 3], body.pos[i * 3 + 1], body.pos[i * 3 + 2]); let l = SG.get(k); if (!l) SG.set(k, l = []); l.push(i); }
    const sAt = (P, i, nb) => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], cx = Math.floor(x / SH), cy = Math.floor(y / SH), cz = Math.floor(z / SH); let a = 0, t = 0;
      for (let u = -1; u <= 1; u++) for (let o = -1; o <= 1; o++) for (let r = -1; r <= 1; r++) { const l = SG.get((cx + u) + ',' + (cy + o) + ',' + (cz + r)); if (!l) continue;
        for (const q of l) { const d2 = ((body.pos[q * 3] - x) ** 2 + (body.pos[q * 3 + 1] - y) ** 2 + (body.pos[q * 3 + 2] - z) ** 2) / (SH * SH); if (d2 > 1) continue; const g = Math.exp(-3 * d2); a += g * sB[q]; t += g; } }
      return t > 0 ? a / t : sB[nb]; };
    // a skin point's share: without coverage at most its weight on A (as before); with it, any skin the gauges cover
    const lim = e.spread != null || e.crease > 0 || e.floor > 0 || e.own || e.len > 0;   // (or another part owns some of its skin: nothing reaches past the body weights there either)   // spread limit on: every share goes through the limited body weights (no spill past it)
    // down the limb (len): the body's other skin submeshes (Lucia's legs under her hips mesh) take their OWN weights, faded
    // the same way down the limb, not only the hips mesh's share near their seam (that stopped the thigh dead at the seam).
    // On the seam itself a point takes its twin's share exactly (no tear), easing into its own over RF_JIG_SEAM
    const AF = new Map(), along = x => { if (!AF.has(x)) AF.set(x, e.len > 0 && rfJigIsSkin(x) ? rfJigAlongF(e, x) || (() => 1) : null); return AF.get(x); };
    const seam = (x, i, w, fx) => { const o = w > 0 ? own(x, i, w) * fx(x.pos, i) : 0, nb = near(x.pos, i); if (nb < 0) return o;
      const d = Math.hypot(x.pos[i * 3] - body.pos[nb * 3], x.pos[i * 3 + 1] - body.pos[nb * 3 + 1], x.pos[i * 3 + 2] - body.pos[nb * 3 + 2]);
      if (d < 1e-3) return Math.min(w, sB[nb]); const t = Math.min(1, d / RF_JIG_SEAM), k = t * t * (3 - 2 * t); return (1 - k) * Math.min(w, sAt(x.pos, i, nb)) + k * o; };
    const share = (x, i, w) => { if (x === body) return cov || lim ? sB[i] : own(x, i, w); const fx = !cov && along(x); if (fx) return seam(x, i, w, fx); const nb = near(x.pos, i); if (nb < 0) return w > 0 && !lim ? own(x, i, w) : 0; const sv = sAt(x.pos, i, nb); return cov ? sv : Math.min(w, sv); };
    // the bone: at the centroid of the share (A's frame)
    const c = new THREE.Vector3(); let cw = 0;
    for (let i = 0; i < body.n; i++) if (sB[i] > 0) { c.addScaledVector(v.fromArray(body.pos, i * 3), sB[i]); cw += sB[i]; }
    if (cw > 0) c.divideScalar(cw); else c.copy(pa); const cb = c.clone();
    const lc = c.applyMatrix4(best.x.m.skeleton.boneInverses[best.j]);
    // collision: the flesh ball (mean distance of the share from its centre) and its colliders, with their bind overlap
    let cd = null; if (e.col > 0) { let rs = 0, rw = 0;
      for (let i = 0; i < body.n; i++) if (sB[i] > 0) { rs += sB[i] * v.fromArray(body.pos, i * 3).distanceTo(cb); rw += sB[i]; }
      const rad = Math.max(.01, rw > 0 ? rs / rw : .04);
      cd = {rad, cb: cb.toArray(), cols: C.filter(o => o.b !== A && o.b !== A.parent && o.b.parent !== A).map(o => ({b: o.b.name, tl: o.tl, r: o.r, base: Math.max(0, rad + o.r - rfSegDist(cb, o.p1, o.p2))}))}; }
    const name = rfJigName(e.n); let b = A.children.find(o => o.isBone && o.name === name);
    if (!b) { b = new THREE.Bone(); b.name = name; b.userData.rtOwn = true; A.add(b); }
    // swing / stretch (rot / stretch > 0): the bone's rest turn F puts its +Y on the joint -> flesh line (A's own
    // origin = the pivot), so it can turn about the joint and scale along that line; F is in the inverse bind, so the
    // rest shape stays exact. Off (or the flesh sits on the joint): no turn, as before
    const swg = (e.rot > 0 || e.stretch > 0) && lc.length() > .005 / sA, F = new THREE.Quaternion();
    if (swg) F.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lc.clone().normalize());
    b.position.copy(lc); b.quaternion.copy(F); b.scale.set(1, 1, 1); b.updateMatrixWorld(true);
    const sp = rfJigSpring(e.stiff, e.damp, e.k_up, e.k_side);
    b.userData.rfJig = {n: e.n, amt: e.amt, stiff: e.stiff, weight: e.weight || 0, col: cd ? e.col : 0, thr: e.thr != null ? e.thr : 1, coll: cd, k: sp.k, drag: sp.drag, kv: sp.kv, kh: sp.kh, dv: sp.dv, dh: sp.dh,
      rot: swg ? e.rot : 0, lim: e.lim || 30, stretch: swg ? e.stretch : 0, F: swg ? F.toArray() : null, lc: lc.toArray(), reach: (.015 + .05 * e.amt) / sA, sa: sA,
      inward: e.inward > 0 ? e.inward : 0, idir: e.inward > 0 ? rfJigInDirs(best.x.m.skeleton.boneInverses[best.j]) : null,
      gturn: e.grav_turn > 0 ? e.grav_turn / 100 : 0, glim: e.grav_lim || 40, gdir: e.grav_turn > 0 ? rfJigGravDirs(best.x.m.skeleton.boneInverses[best.j]) : null,
      tear: e.tear > 0 ? e.tear / 100 : 0, sagk: (e.sag || 0) / 100, hdir: e.tear > 0 ? rfJigInDirs(best.x.m.skeleton.boneInverses[best.j]) : null, shape: e.tear > 0 ? e.shape : null, flesh: e.flesh || null};
    // sag (sag > 0): a bone right under the jiggle bone (at rest = it exactly), userData.rfSag; rd = world down at rest
    // in the jiggle bone's frame (the bind pose stands upright), for 'tilt'
    let gb = null; const sgn = rfSagName(e.n);
    if (e.sag > 0 || e.sag_push > 0) { gb = b.children.find(o => o.isBone && o.name === sgn); if (!gb) { gb = new THREE.Bone(); gb.name = sgn; gb.userData.rtOwn = true; b.add(gb); }
      gb.position.set(0, 0, 0); gb.quaternion.set(0, 0, 0, 1); gb.scale.set(1, 1, 1); gb.updateMatrixWorld(true);
      const rinv = new THREE.Matrix4().makeTranslation(-lc.x, -lc.y, -lc.z).multiply(best.x.m.skeleton.boneInverses[best.j]); if (swg) rinv.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(F.clone().invert()));
      const rd = new THREE.Vector3(0, -1, 0).transformDirection(rinv), rf = new THREE.Vector3(0, 0, 1).transformDirection(rinv);
      gb.userData.rfSag = {n: e.n, sag: e.sag, b: e.sag_b.slice(), mode: e.sag_mode, rd: rd.toArray(), rf: rf.toArray(), sa: sA};
      if ((e.sag_lift > 0 || e.sag_push > 0) && A.parent) { const sk = best.x.m.skeleton, bw = o => { const k = sk.bones.indexOf(o); return k < 0 ? null : new THREE.Matrix4().copy(sk.boneInverses[k]).invert(); };
        const pa0 = new THREE.Vector3().setFromMatrixPosition(RA); let lb = null, ld = 1e9;
        A.parent.children.forEach(o => { if (!o.isBone || o === A || /^Swing_/.test(o.name) || !o.children.some(c => c.isBone && !/^Swing_/.test(c.name))) return; const M = bw(o); if (!M) return; const dd = new THREE.Vector3().setFromMatrixPosition(M).distanceTo(pa0); if (dd < ld) { ld = dd; lb = o; } });
        const lc2 = lb && lb.children.filter(c => c.isBone && !/^Swing_/.test(c.name)).sort((a, b) => b.position.lengthSq() - a.position.lengthSq())[0], MP = bw(A.parent), ML = lb && bw(lb);
        // the limb's line (its joint -> its child, the child's own offset carried by the limb's bind) in the parent's frame
        if (lb && lc2 && MP && ML) { const ip = MP.clone().invert(), rel = ip.clone().multiply(ML), dir = lc2.position.clone().applyMatrix4(rel).sub(new THREE.Vector3().setFromMatrixPosition(rel)).normalize(), front = new THREE.Vector3(0, 0, 1).transformDirection(ip);
          Object.assign(gb.userData.rfSag, {lift: e.sag_lift, push: e.sag_push, lb: lb.name, lc: lc2.name, ld: dir.toArray(), lf: front.toArray()}); } } }
    else { const old = b.children.find(o => o.isBone && o.name === sgn); if (old) { old.position.set(0, 0, 0); old.userData.rfSag = null; } }
    // every mesh skinned to A: the bone in its skeleton (bound as A), the share moved over
    M.forEach(x => { const sk = x.m.skeleton, I = x.W.si, Wt = x.W.sw; let j = sk.bones.indexOf(A);
      // with coverage a mesh not skinned to A (a top over the chest) can take a share too: A's bind from the body
      if (j < 0 && !cov) return;
      const want = i => { let w = 0; if (j >= 0) for (let k = 0; k < 4; k++) if (I[i * 4 + k] === j && Wt[i * 4 + k] > 0) w = Wt[i * 4 + k];
        return cov ? Math.min(.999, share(x, i, w)) : w > 0 ? Math.min(w, share(x, i, w)) : 0; };
      if (j < 0) { let any = false; for (let i = 0; i < x.n && !any; i++) any = want(i) >= 1e-4; if (!any) return; }
      const binv = j >= 0 ? sk.boneInverses[j] : best.x.m.skeleton.boneInverses[best.j];
      let jb = sk.bones.indexOf(b); const inv = new THREE.Matrix4().makeTranslation(-lc.x, -lc.y, -lc.z).multiply(binv);
      if (swg) inv.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(F.clone().invert()));   // the bone's rest turn F
      if (jb < 0) { const nsk = new THREE.Skeleton(sk.bones.concat([b]), sk.boneInverses.concat([inv])); x.m.bind(nsk, x.m.bindMatrix); jb = nsk.bones.length - 1; }
      else x.m.skeleton.boneInverses[jb].copy(inv);
      let gj = -1; if (gb) { gj = x.m.skeleton.bones.indexOf(gb);
        if (gj < 0) { const s2 = x.m.skeleton, nsk = new THREE.Skeleton(s2.bones.concat([gb]), s2.boneInverses.concat([inv.clone()])); x.m.bind(nsk, x.m.bindMatrix); gj = nsk.bones.length - 1; }
        else x.m.skeleton.boneInverses[gj].copy(inv); }
      for (let i = 0; i < x.n; i++) { let slot = -1, free = -1; for (let k = 0; k < 4; k++) { if (j >= 0 && I[i * 4 + k] === j && Wt[i * 4 + k] > 0) slot = k; else if (!(Wt[i * 4 + k] > 0)) free = k; }
        if (slot < 0 && !cov) continue;
        const s = want(i); if (s < 1e-4) continue;   // its share, from the weights as painted (before any room is made)
        if (free < 0) { // all 4 influences taken: the smallest other than A makes room
          let lo = -1; for (let k = 0; k < 4; k++) if (k !== slot && (lo < 0 || Wt[i * 4 + k] < Wt[i * 4 + lo])) lo = k;
          const wl = Wt[i * 4 + lo]; if (lo < 0) continue;
          if (wl < RF_JIG_FREE) { for (let k = 0; k < 4; k++) if (k !== lo) Wt[i * 4 + k] /= 1 - wl; }   // tiny: shared out (as before)
          // bigger (Daniel 2026-12-18, "the applied weights are completely fucked": these points were SKIPPED, so up to
          // half a painted glute never jiggled while its neighbours did = dents and spikes): it goes to A (whose
          // skin it is), else to the point's biggest other bone. Rest shape unchanged; a clip moves it like A there
          else { let to = slot; if (to < 0) for (let k = 0; k < 4; k++) if (k !== lo && (to < 0 || Wt[i * 4 + k] > Wt[i * 4 + to])) to = k; Wt[i * 4 + to] += wl; }
          Wt[i * 4 + lo] = 0; free = lo; }
        // first from A's weight (as before); coverage past it comes out of the point's other bones, evenly
        const w = slot >= 0 ? Wt[i * 4 + slot] : 0, fa = Math.min(w, s); let rest = s - fa;
        if (slot >= 0) Wt[i * 4 + slot] = w - fa;
        if (rest > 1e-6) { let o = 0; for (let k = 0; k < 4; k++) if (k !== slot && k !== free) o += Wt[i * 4 + k];
          rest = Math.min(rest, o); if (o > 1e-6) for (let k = 0; k < 4; k++) if (k !== slot && k !== free) Wt[i * 4 + k] *= (o - rest) / o; }
        const t = fa + Math.max(0, rest); if (t < 1e-4) { if (slot >= 0) Wt[i * 4 + slot] = w; continue; }
        I[i * 4 + free] = jb; Wt[i * 4 + free] = t; moved++;
        if (gj >= 0) rfSagSplit(I, Wt, i, free, slot, gj, t * rfSagPct(gb.userData.rfSag.b, t)); }
      x.m.geometry.attributes.skinIndex.needsUpdate = x.m.geometry.attributes.skinWeight.needsUpdate = true; }); });
  return moved; }
/* a plain scene with a rig (Rig Studio's Test, Rig Forge 3D): after rfApply, its jiggle joints. Returns the point count */
function rfJiggleScene(scene, rig) { const list = rfJigList(rig); if (!list.length) return 0; const B = rfBoneMap(scene), meshes = [];
  scene.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  return rfJiggleBake(meshes, list, n => B[n] || scene.getObjectByName(n)); }
/* ---- runtime: st = rfJiggleSetup(model) after each build / bake; rfJiggleTick(st, dt, on, follow, kick) every frame
   after the clip (and the rig layers) posed the body. on === false = every jiggle bone back at rest. The spring works
   on the flesh's OFFSET from where its joint carries it, damped against the joint's own motion: a body moving at a
   steady speed (running, a dash) carries its flesh along with no drag; speeding up, stopping, bobbing, turning and
   hits (any acceleration of the joint) push it, and it wobbles back. (follow is not needed for that: kept for the
   callers' signature.) kick = a push (world units per second, Shake tests). ---- */
function rfJiggleSetup(root) { const out = {list: [], root, acc: 0, pairs: [], wb: [], wn: 0}, by = {};
  rfMorphMark(root);   // how many shape keys each mesh had before (the renderer may already have drawn it so)
  root.traverse(o => { if (o.isBone && !by[o.name]) by[o.name] = o; if (o.isBone && /^Weapon_[RL]$/.test(o.name)) out.wb.push({b: o, caps: []});
    const d = o.isBone && o.userData.rfJig; if (d && o.parent) out.list.push({b: o, d, lc: new THREE.Vector3().fromArray(d.lc), off: new THREE.Vector3().fromArray(d.lc), o: null, op: null, t1: null, t2: null, tt: new THREE.Vector3(),
      F: d.F ? new THREE.Quaternion().fromArray(d.F) : null, q: d.F ? new THREE.Quaternion().fromArray(d.F) : null, sc: new THREE.Vector3(1, 1, 1), pos: new THREE.Vector3().fromArray(d.lc)}); });
  out.list.forEach(j => { const g = j.b.children.find(o => o.isBone && o.userData.rfSag); if (!g) return; const d = g.userData.rfSag;
    j.sag = {b: g, d, rd: new THREE.Vector3().fromArray(d.rd), rf: d.rf ? new THREE.Vector3().fromArray(d.rf) : null, p: new THREE.Vector3(), v: new THREE.Vector3(), on: false};
    if ((d.lift > 0 || d.push > 0) && by[d.lb] && by[d.lc]) Object.assign(j.sag, {lb: by[d.lb], lc: by[d.lc], ld: new THREE.Vector3().fromArray(d.ld), lf: new THREE.Vector3().fromArray(d.lf)}); });
  out.list.forEach(j => { const c = j.d.col > 0 && j.d.coll; if (!c) return; j.cb = new THREE.Vector3().fromArray(c.cb);
    j.cols = c.cols.map(k => ({b: by[k.b], tl: k.tl ? new THREE.Vector3().fromArray(k.tl) : null, r: k.r, base: k.base})).filter(k => k.b); });
  const C = out.list.filter(j => j.cols);
  C.forEach((a, i) => C.slice(i + 1).forEach(b => out.pairs.push({a, b, base: Math.max(0, a.d.coll.rad + b.d.coll.rad - a.cb.distanceTo(b.cb))})));
  out.col = C.length > 0; const FL = rfFleshSplit(out); rfHangSetup(out);
  // smooth surface last: the bake, the hang shapes' sim and so how the flesh moves are exactly as without it; the new points
  // take the mean of their edge's baked skin and hang shapes
  const SM = new Map(); root.traverse(o => { if (o.isSkinnedMesh && o.geometry.userData.rfSurfOn && !o.geometry.userData.rfSub) SM.set(o, o.geometry.userData.rfSurfOn); });
  if (SM.size) { const ms = []; root.traverse(o => { if (o.isSkinnedMesh) ms.push(o); }); rfJigSurface(ms, SM); }
  rfFleshSetup(out, FL);   // last: the flesh moves the final skin (the smooth surface's points too)
  rfMorphFresh(out); return out; }
/* three's renderer keeps each geometry's shape-key list at the length it was FIRST drawn with (WebGLMorphtargets, by
   geometry id): a mesh drawn before its hang / flesh shape keys were added threw every frame after ("Cannot set
   properties of undefined") and the studio drew nothing past it (Character Studio showed only Lucia's legs, Daniel
   2026-12-24). So a mesh that ends up with MORE shape keys than it ever had gets a fresh geometry object sharing the
   very same buffers (nothing is copied or uploaded again); a re-setup that only puts the same keys back changes nothing */
/* the mesh's triangles for the flesh: ALL of them, also those Character Studio hides under clothes (its skin masking
   swaps the index; the full one is kept in userData.rfAllIndex), so a top over the breast never turns the flesh off */
function rfIx(g) { return g.userData.rfAllIndex || g.index; }
function rfMorphN(g) { const p = g.morphAttributes.position; return p ? p.length : 0; }
const RF_MORPH_MAX = new WeakMap();   // per geometry OBJECT (never userData: a copied geometry copies its userData too, and a rebuilt character's copy was then never swapped)
function rfMorphMark(root) { root.traverse(o => { if (o.isMesh && o.geometry && !RF_MORPH_MAX.has(o.geometry)) RF_MORPH_MAX.set(o.geometry, rfMorphN(o.geometry)); }); }
function rfMorphFresh(st) { const swap = new Map();
  st.root.traverse(o => { if (!o.isMesh || !o.geometry) return; const g = o.geometry; let n = swap.get(g);
    if (n === undefined) { n = null; const k = rfMorphN(g);
      if (!RF_MORPH_MAX.has(g)) RF_MORPH_MAX.set(g, k);   // made during this setup (rfFleshOwn): never drawn yet
      else if (k > RF_MORPH_MAX.get(g)) { n = new THREE.BufferGeometry(); n.name = g.name; n.index = g.index; n.attributes = g.attributes; n.morphAttributes = g.morphAttributes;
        n.morphTargetsRelative = g.morphTargetsRelative; n.groups = g.groups; n.drawRange = g.drawRange; n.boundingBox = g.boundingBox; n.boundingSphere = g.boundingSphere;
        n.userData = g.userData; RF_MORPH_MAX.set(n, k); }
      swap.set(g, n); }
    if (n) o.geometry = n; });
  (st.flesh || []).forEach(fl => fl.meshes.forEach(e => { const n = swap.get(e.g); if (n) e.g = n; })); }
/* the weapons in the hands as capsules (each mesh's box in the Weapon_ bone's frame: its long axis, as thick as its
   second side), read again every 30 steps (weapons change) */
function rfJigWeapons(st) { if (st.wn-- > 0) return; st.wn = 30; const T = RF_JC;
  st.wb.forEach(w => { w.caps = []; w.b.updateWorldMatrix(true, true); const inv = T.m.copy(w.b.matrixWorld).invert().clone();
    w.b.traverse(o => { if (!o.isMesh || o.isSkinnedMesh || !o.visible || !o.geometry) return; const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox; if (bb.isEmpty()) return;
      const M = inv.clone().multiply(o.matrixWorld), box = new THREE.Box3();
      for (let k = 0; k < 8; k++) box.expandByPoint(T.v.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).applyMatrix4(M));
      const sz = box.getSize(new THREE.Vector3()), ct = box.getCenter(new THREE.Vector3()), ax = ['x', 'y', 'z'].sort((a, b) => sz[b] - sz[a]);
      const h = new THREE.Vector3(); h[ax[0]] = Math.max(0, sz[ax[0]] - sz[ax[1]]) / 2;
      w.caps.push({a: ct.clone().sub(h), b: ct.clone().add(h), r: sz[ax[1]] / 2}); }); }); }
/* every collider of a jiggle joint in world space now ({a, b, r}: body limbs, weapons, other flesh), for a debug view */
function rfJigColliders(st, n) { const j = st && st.list.find(x => x.d.n === n); if (!j || !j.cols) return [];
  const wpu = rfJigScale(j.b.parent.matrixWorld) / (j.d.sa || 1), out = [];
  j.cols.forEach(k => { const a = new THREE.Vector3().setFromMatrixPosition(k.b.matrixWorld); out.push({a, b: k.tl ? k.tl.clone().applyMatrix4(k.b.matrixWorld) : a.clone(), r: k.r * wpu}); });
  st.wb.forEach(w => { const s = rfJigScale(w.b.matrixWorld); w.caps.forEach(c => out.push({a: c.a.clone().applyMatrix4(w.b.matrixWorld), b: c.b.clone().applyMatrix4(w.b.matrixWorld), r: c.r * s, weapon: true})); });
  st.pairs.forEach(p => { const o = p.a === j ? p.b : p.b === j ? p.a : null; if (o) { const c = o.tt.clone().add(o.o || new THREE.Vector3()); out.push({a: c, b: c.clone(), r: o.d.coll.rad * wpu, flesh: true}); } });
  out.self = {c: j.tt.clone().add(j.o || new THREE.Vector3()), r: j.d.coll.rad * wpu}; return out; }
/* one collision pass (after the spring step): push each colliding flesh ball out of what it sinks into */
function rfJigCollide(st) { const T = RF_JC;
  const hit = (j, n, pen, e) => { T.v.subVectors(j.o, j.op); j.o.addScaledVector(n, pen); const vn = T.v.dot(n); if (vn < 0) T.v.addScaledVector(n, -(1 + e) * vn); j.op.subVectors(j.o, T.v); };
  st.list.forEach(j => { if (!j.cols || !j.o) return; const d = j.d, wpu = rfJigScale(j.b.parent.matrixWorld) / (d.sa || 1), R = d.coll.rad * wpu, e = .2 + .4 * d.stiff, thr = d.thr / 100 * wpu;
    const one = (a, b, r, base) => { const p = T.p.copy(j.tt).add(j.o), dist = rfSegDist(p, a, b, T.c), pen = R + r - dist - base - thr;
      if (pen > 0 && dist > 1e-9) hit(j, T.d.subVectors(p, T.c).divideScalar(dist), pen * d.col, e); };
    j.cols.forEach(k => { T.a.setFromMatrixPosition(k.b.matrixWorld); if (k.tl) T.b.copy(k.tl).applyMatrix4(k.b.matrixWorld); else T.b.copy(T.a); one(T.a, T.b, k.r * wpu, k.base * wpu); });
    st.wb.forEach(w => { const s = rfJigScale(w.b.matrixWorld); w.caps.forEach(c => { T.a.copy(c.a).applyMatrix4(w.b.matrixWorld); T.b.copy(c.b).applyMatrix4(w.b.matrixWorld); one(T.a, T.b, c.r * s, 0); }); }); });
  st.pairs.forEach(P => { const a = P.a, b = P.b; if (!a.o || !b.o) return; const wpu = rfJigScale(a.b.parent.matrixWorld) / (a.d.sa || 1);
    const pa = T.p.copy(a.tt).add(a.o), pb = T.q.copy(b.tt).add(b.o), dist = pa.distanceTo(pb), pen = (a.d.coll.rad + b.d.coll.rad - P.base - Math.max(a.d.thr, b.d.thr) / 100) * wpu - dist;
    if (!(pen > 0) || dist < 1e-9) return; const n = T.d.subVectors(pa, pb).divideScalar(dist), ma = .25 + a.d.weight + .5 * a.d.amt, mb = .25 + b.d.weight + .5 * b.d.amt, k = pen * Math.min(a.d.col, b.d.col) / (ma + mb);
    hit(a, n, k * mb, .2 + .4 * a.d.stiff); hit(b, n.negate(), k * ma, .2 + .4 * b.d.stiff); });
  st.list.forEach(j => { if (!j.cols || !j.o) return; const reach = j.d.reach * rfJigScale(j.b.parent.matrixWorld); if (j.o.length() > reach) j.o.setLength(reach); }); }
const RF_JT = {t: new THREE.Vector3(), a: new THREE.Vector3(), v: new THREE.Vector3(), n: new THREE.Vector3(), i: new THREE.Matrix4(), ol: new THREE.Vector3(), g: new THREE.Vector3(), x: new THREE.Vector3(), q: new THREE.Quaternion()};
/* the bone's pose from the spring (A's frame): slide (as before) or, with rot / stretch, a turn about A's origin (the
   pivot) toward the moved flesh, soft-limited to lim degrees, plus squash and stretch along the pivot -> flesh line */
function rfJigPose(j) { const d = j.d, T = RF_JT;
  if (!j.F) { j.pos.copy(j.off); return; }
  const ol = T.ol.subVectors(j.off, j.lc), L = j.lc.length(), g = T.g.copy(j.lc).addScaledVector(ol, d.rot);
  const ax = T.x.crossVectors(j.lc, g), sn = ax.length(), th = Math.atan2(sn, j.lc.dot(g)), lim = d.lim * Math.PI / 180;
  if (sn > 1e-12 && th > 1e-6) j.q.setFromAxisAngle(ax.divideScalar(sn), lim * Math.tanh(th / lim)); else j.q.set(0, 0, 0, 1);
  const s = Math.max(.75, Math.min(1.33, 1 + d.stretch * (g.length() / L - 1)));   // along the line; the other two keep the volume
  j.sc.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
  j.pos.copy(j.lc).multiplyScalar(s).applyQuaternion(j.q).addScaledVector(ol, 1 - d.rot);   // P + R (s arm) + the slid part (P = A's origin)
  j.q.multiply(j.F); }
/* the body's down and back at rest (bind space -y, -z) in the joint's own frame, for the inward limit */
function rfJigInDirs(binv) { const m = new THREE.Matrix4().extractRotation(binv); return [[0, -1, 0], [0, 0, -1]].map(a => new THREE.Vector3().fromArray(a).applyMatrix4(m).normalize().toArray()); }
/* gravity turn's frame (A's own): rest down, rest back, and the part's OUTER side (away from the body's middle) */
function rfJigGravDirs(binv) { const D = rfJigInDirs(binv), x = new THREE.Matrix4().copy(binv).invert().elements[12];
  return D.concat([new THREE.Vector3(x < 0 ? -1 : 1, 0, 0).applyMatrix4(new THREE.Matrix4().extractRotation(binv)).normalize().toArray()]); }
/* down as the part feels it (A's frame): lying on its back a full breast doesn't sink into the ribs, it rolls off to
   the outer side. The share of down that points into the body (rest back) is turned toward the outer side */
function rfJigFeltDown(d, v) { const b = RF_JT.y = (RF_JT.y || new THREE.Vector3()).fromArray(d.gdir[1]), c = v.dot(b); if (c <= 0) return v;
  return v.addScaledVector(b, -c).addScaledVector(RF_JT.ys = (RF_JT.ys || new THREE.Vector3()).fromArray(d.gdir[2]), c); }
/* inward limit: the offset n (world) may reach at most `lim` (world units) along each inward direction of A (soft) */
function rfJigInward(j, n, A, lim) { const T = RF_JT; T.m3 = T.m3 || new THREE.Matrix4(); T.m3.extractRotation(A.matrixWorld); const kn = .6 * lim;
  j.d.idir.forEach(a => { const w = T.x.fromArray(a).applyMatrix4(T.m3).normalize(), c = n.dot(w); if (!(c > kn)) return;
    n.addScaledVector(w, kn + (lim - kn) * Math.tanh((c - kn) / (lim - kn)) - c); }); }
function rfJiggleTick(st, dt, on, follow, kick) { if (!st || !(st.list.length || (st.flesh && st.flesh.length))) return; const T = RF_JT;
  if (on === false) { rfFleshTick(st, 0, true); if (st.hang) { st.hang.on = false; st.list.forEach(j => { j.hs = 0; }); st.hang.ms.forEach(m => { m.arr[m.idx] = 0; }); } st.list.forEach(j => { j.b.position.copy(j.lc); j.off.copy(j.lc); j.o = null; if (j.F) { j.b.quaternion.copy(j.F); j.b.scale.set(1, 1, 1); } if (j.sag) { j.sag.b.position.set(0, 0, 0); j.sag.on = false; } j.gon = false; j.gq = null; j.hk = 0; j.b.quaternion.copy(j.F || new THREE.Quaternion()); }); return; }
  st.list = st.list.filter(j => j.b.parent);
  if (kick && kick !== st.lastKick) { st.kick = kick; st.lastKick = kick; }   // the same push object is passed again until the swing uses it: once here
  st.root.updateWorldMatrix(true, true);   // parents too: the fighter's group may have moved since the last render
  st.acc = Math.min(st.acc + Math.max(0, dt), RF_JIG_DT * 6); const steps = Math.floor(st.acc / RF_JIG_DT + 1e-9); st.acc -= steps * RF_JIG_DT;
  // a slow frame runs several steps: the joint's path over the frame is shared out between them (no fake jolt)
  st.list.forEach(j => { j.tn = (j.tn || new THREE.Vector3()).copy(j.lc).applyMatrix4(j.b.parent.matrixWorld); j.t0 = j.t1 ? (j.t0 || new THREE.Vector3()).copy(j.t1) : null; });
  if (st.flesh && st.flesh.length) { rfFleshTick(st, steps); if (steps > 0 && !st.list.length) st.kick = null; }   // physics-based flesh parts (their jiggle bones stay at rest)
  for (let s = 1; s <= steps; s++) {
    st.list.forEach(j => { const A = j.b.parent, d = j.d, sw = rfJigScale(A.matrixWorld), reach = d.reach * sw, wpu = sw / (d.sa || 1);
      if (j.t0) T.t.lerpVectors(j.t0, j.tn, s / steps); else T.t.copy(j.tn);   // where A carries the flesh at this step
      if (!j.o || T.t.distanceTo(j.t1) > reach * 12) { j.o = new THREE.Vector3(); j.op = new THREE.Vector3(); j.t1 = T.t.clone(); j.t2 = T.t.clone(); }   // first tick / teleport: at rest
      T.a.copy(T.t).sub(j.t1).sub(j.t1).add(j.t2);   // the joint's acceleration this step (world units / step^2)
      // per axis (world): up-down (y) and front-back / side to side (x, z) can have their own stiffness and damping; equal = as before
      const kv = d.kv != null ? d.kv : d.k, kh = d.kh != null ? d.kh : d.k, dv = d.dv != null ? d.dv : d.drag, dh = d.dh != null ? d.dh : d.drag;
      T.v.subVectors(j.o, j.op); T.v.x *= 1 - dh; T.v.y *= 1 - dv; T.v.z *= 1 - dh; if (T.v.length() > reach) T.v.setLength(reach);
      T.n.copy(j.o).add(T.v); T.n.x -= kh * j.o.x; T.n.y -= kv * j.o.y; T.n.z -= kh * j.o.z; T.n.sub(T.a);   // inertia: the flesh resists the joint's acceleration
      if (st.kick) T.n.addScaledVector(st.kick, wpu * RF_JIG_DT);
      if (d.weight > 0) { const gm = d.weight * 9.81 * RF_JIG_DT * RF_JIG_DT * wpu;   // gravity (world down, 9.81 m/s^2 x weight): heavy flesh sags and bounces on landings
        if (d.gdir) { T.m3 = T.m3 || new THREE.Matrix4(); T.m3.extractRotation(A.matrixWorld); T.gi = (T.gi || new THREE.Matrix4()).copy(T.m3).invert();   // weight shift on: felt down (rolls off the ribs, not into them)
          const fd = rfJigFeltDown(d, T.g.set(0, -1, 0).applyMatrix4(T.gi));
          if (j.hk > 0) { const fw = T.hf = (T.hf || new THREE.Vector3()).fromArray(d.gdir[1]).negate(), c = fd.dot(fw); if (c > 0) fd.addScaledVector(fw, -c * RF_HANG_BONES * j.hk); }
          if (j.hs > 0) fd.multiplyScalar(1 - RF_HANG_SIDEB * j.hs);   // hanging out of the chest: the hang shape carries it
          T.n.addScaledVector(fd.applyMatrix4(T.m3), gm); }
        else if (j.hk > 0 && d.hdir) { T.m3 = T.m3 || new THREE.Matrix4(); T.m3.extractRotation(A.matrixWorld); const fw = T.hf = (T.hf || new THREE.Vector3()).fromArray(d.hdir[1]).applyMatrix4(T.m3).normalize().negate();   // out of the chest
          T.g.set(0, -1, 0); const c = T.g.dot(fw); if (c > 0) T.g.addScaledVector(fw, -c * RF_HANG_BONES * j.hk); T.n.addScaledVector(T.g, gm); }
        else T.n.y -= gm; }
      const dl = T.n.length(), kn = .6 * reach;   // soft limit: eases into the reach instead of hitting a wall
      if (dl > kn) T.n.multiplyScalar((kn + (reach - kn) * Math.tanh((dl - kn) / (reach - kn))) / dl);
      if (d.inward > 0 && d.idir) rfJigInward(j, T.n, A, d.inward / 100 * wpu);   // filled with fat: it never sinks further into itself than this
      j.op.copy(j.o); j.o.copy(T.n); j.t2.copy(j.t1); j.t1.copy(T.t); j.tt.copy(T.t); });
    if (st.col) { if (st.wb.length) rfJigWeapons(st); rfJigCollide(st); }   // collision (off unless a joint has it)
    if (s === steps) st.list.forEach(j => { if (j.o) j.off.copy(j.tt).add(j.o).applyMatrix4(T.i.copy(j.b.parent.matrixWorld).invert()); });
    st.kick = null; }
  st.list.forEach(j => { rfJigPose(j); if (j.d.gturn > 0 && j.d.gdir) rfJigGrav(j, steps); j.b.position.copy(j.pos); if (j.F) { j.b.quaternion.copy(j.q); j.b.scale.copy(j.sc); } else if (j.gq) j.b.quaternion.copy(j.gq); j.b.updateMatrixWorld(true); if (j.sag) rfSagStep(j, steps); }); if (st.hang) rfHangTick(st, steps); }
/* gravity turn: a pendulum about its joint A. The part (A -> its flesh, lc) feels gravity's turning pull m x down; standing
   upright (down = gdir[0], the body's rest down in A's frame) that pull is what the modelled shape already holds, so
   only the CHANGE m x (down now - down upright) turns it: upside down it swings over toward the collarbone, on its back
   it rolls up, leaning forward it barely turns (it hangs straight out: the spring + sag do that). The turn vector eases
   on the part's spring; applied on top of the spring's own pose */
function rfJigGrav(j, steps) { const d = j.d, T = RF_JT, A = j.b.parent; T.i.copy(A.matrixWorld).invert();
  const dn = rfJigFeltDown(d, T.g.set(0, -1, 0).transformDirection(T.i)).sub(T.a.fromArray(d.gdir[0])), m = T.x.copy(j.lc).normalize();
  const c = T.n.crossVectors(m, dn), cl = c.length(), lim = d.glim * Math.PI / 180, ph = cl > 1e-6 ? lim * Math.tanh(d.gturn * cl * Math.PI / 2 / lim) : 0;
  const tgt = cl > 1e-6 ? c.multiplyScalar(ph / cl) : c.set(0, 0, 0);
  { const ax = T.a.fromArray(d.gdir[1]), sp = tgt.dot(ax); tgt.addScaledVector(ax, (RF_GRAV_SPIN - 1) * sp); }   // a turn about the chest's own normal would spin the mound in the plane of the chest (its base is held all round, it shears the skin there and slides as a block when she lies on her side): mostly kept out
  j.gv = j.gv || new THREE.Vector3(); j.gw = j.gw || new THREE.Vector3();
  if (!j.gon) { j.gv.copy(tgt); j.gw.set(0, 0, 0); j.gon = true; }
  else { const k = Math.max(.02, d.k || .05), dm = Math.min(.95, 2 * Math.sqrt(k)); for (let s = 0; s < steps; s++) { j.gw.addScaledVector(T.v.subVectors(tgt, j.gv), k).multiplyScalar(1 - dm); j.gv.add(j.gw); } }
  const a = j.gv.length(); if (a < 1e-6) { j.gq = null; return; }
  const pv = j.sock ? T.ol.copy(j.sock) : T.ol.copy(j.lc).multiplyScalar(RF_GRAV_PIVOT);
  // about the top of the socket the flesh is further from the pivot: the same angle would carry it much further, so the angle shrinks to keep the travel
  const ar = (1 - RF_HANG_SIDEB * (j.hs || 0)) * (j.sock ? a * Math.min(1, j.lc.length() * (1 - RF_GRAV_PIVOT) / Math.max(1e-6, j.lc.distanceTo(j.sock))) : a), q = T.q.setFromAxisAngle(T.v.copy(j.gv).divideScalar(a), ar);   // about the top of the socket (hang shape on), else the part's base
  j.pos.sub(pv).applyQuaternion(q).add(pv);
  if (j.F) j.q.premultiply(q); else j.gq = (j.gq || new THREE.Quaternion()).copy(q); }
/* the sag bone (in the jiggle bone's frame): world down read in that frame now (the compass), x the hang; 'tilt' = only
   the change from upright. It follows that target on the part's own spring (critically damped), so a turn or a whip
   swings it over instead of snapping */
function rfSagStep(j, steps) { const S = j.sag, d = S.d, T = RF_JT, b = j.b;
  T.m3 = T.m3 || new THREE.Matrix4(); T.i.copy(b.matrixWorld).invert();
  const sw = rfJigScale(b.matrixWorld), len = d.sag / 100 * RF_SAG_MAX_CM / 100 / (d.sa || 1);   // bind units (the bone's frame carries the body's scale)
  const dn = T.g.set(0, -1, 0).transformDirection(T.i); if (d.mode === 'tilt') dn.sub(S.rd);
  if (j.hk > 0 && S.rf) { const c = dn.dot(S.rf); if (c > 0) dn.addScaledVector(S.rf, -c * RF_HANG_BONES * j.hk); }
  if (j.hs > 0) dn.multiplyScalar(1 - RF_HANG_SIDEB * j.hs);   // hanging out of the chest: the hang shape carries it
  let k = 1, push = null; if (S.lb) { const P = j.b.parent.parent; T.m3.copy(P.matrixWorld).invert();   // the limb beside it swinging forward lifts it
    const a = T.a.setFromMatrixPosition(S.lc.matrixWorld).sub(T.v.setFromMatrixPosition(S.lb.matrixWorld)).transformDirection(T.m3), ang = Math.acos(Math.max(-1, Math.min(1, a.dot(S.ld))));
    const fw = T.v.subVectors(a, S.ld).dot(S.lf) > 0, lift = fw ? Math.min(1, ang / (70 * Math.PI / 180)) : .5 * Math.min(1, ang / (40 * Math.PI / 180));
    k = Math.max(-.4, 1 - 1.4 * lift * (d.lift || 0) / 100);
    if (!fw && d.push > 0) {   // swung back: up and out of the limb's way (its backward swing + the part's up), in the parent's frame -> the bone's
      const bk = T.v.subVectors(a, S.ld), bl = bk.length(); if (bl > 1e-6) { const m = d.push / 100 * RF_SAG_PUSH_CM / 100 / (d.sa || 1) * Math.min(1, ang / (45 * Math.PI / 180));
        bk.divideScalar(bl).addScaledVector(S.ld, -.7).normalize().transformDirection(P.matrixWorld).transformDirection(T.i); push = bk.multiplyScalar(m); } } }
  T.x.copy(dn).multiplyScalar(len * k); if (push) T.x.add(push);
  if (!S.on) { S.p.copy(T.x); S.v.set(0, 0, 0); S.on = true; }
  else { const k = Math.max(.02, j.d.k || .05), dmp = 2 * Math.sqrt(k); for (let s = 0; s < steps; s++) { S.v.addScaledVector(T.n.subVectors(T.x, S.p), k).multiplyScalar(1 - Math.min(.95, dmp)); S.p.add(S.v); } }
  S.b.position.copy(S.p); S.b.updateMatrixWorld(true); }

/* ---- hang shape (tear drop), Daniel 2026-12-23: "a breast is a sack of skin with the fat inside it moving about";
   "the more it sags x the more weight it has, the tear drop; leaning over 90 more pronounced". Bones alone move each
   skin point by its weight (peaking at the nipple), so a breast hanging out of the chest came out as a cone. Instead a
   shape is built from the body itself at load (a morph target, applied before the bones): the footprint on the chest
   stays, the part near it stretches into a narrower neck, the far half moves out together as one round bulb (it keeps
   its curve, no point at the nipple), a little fuller. Its strength = how much down points out of the chest (0
   standing, 1 leaning over 90) x tear x (sag + weight). While it shows, the bones' own pull out of the chest is cut
   (RF_HANG_BONES), so the hang is not counted twice; the spring still bounces on top. ---- */
// one shape per way gravity can point in the body (bind: +x her left, +y up, +z out of the chest), blended by where it points now
const RF_HANG_MORPHS = [{n: 'PB_hang', g: [0, 0, 1], kind: 'hang'}, {n: 'PB_hang_down', g: [0, -1, 0], kind: 'stand'}, {n: 'PB_hang45', g: [0, -Math.SQRT1_2, Math.SQRT1_2], kind: 'hang'},
  {n: 'PB_hang_up', g: [0, 1, 0], kind: 'side'}, {n: 'PB_hang_px', g: [1, 0, 0], kind: 'side'}, {n: 'PB_hang_nx', g: [-1, 0, 0], kind: 'side'}, {n: 'PB_hang_back', g: [0, 0, -1], kind: 'back'}];
/* the hang shapes come off (each setup adds them again; Character Studio rebuilds the body after every change and its
   mesh bake keeps only the model's own morphs) */
function rfHangUndo(root) { const G = new Map(); root.traverse(o => { if (o.isMesh && o.geometry && o.geometry.morphAttributes.position) (G.get(o.geometry) || G.set(o.geometry, []).get(o.geometry)).push(o); });
  G.forEach((users, g) => { const P = g.morphAttributes.position, N = g.morphAttributes.normal, keep = P.map(a => !RF_HANG_MORPHS.some(h => h.n === a.name)); if (keep.every(Boolean)) return;
    g.morphAttributes.position = P.filter((a, i) => keep[i]); if (N && N.length === P.length) g.morphAttributes.normal = N.filter((a, i) => keep[i]); else if (N) g.morphAttributes.normal = N.slice(0, g.morphAttributes.position.length);
    if (!g.morphAttributes.position.length) { delete g.morphAttributes.position; delete g.morphAttributes.normal; }
    users.forEach(u => { const old = u.morphTargetInfluences, dict = u.morphTargetDictionary || {}; u.morphTargetInfluences = undefined; u.morphTargetDictionary = undefined; u.updateMorphTargets();
      if (old && u.morphTargetDictionary) for (const nm in u.morphTargetDictionary) if (dict[nm] != null) u.morphTargetInfluences[u.morphTargetDictionary[nm]] = old[dict[nm]] || 0; }); }); }
function rfHangSetup(st) { rfHangUndo(st.root); const H = st.list.filter(j => j.d.tear > 0 && j.d.hdir); if (!H.length) return;
  const meshes = []; st.root.traverse(o => { if (o.isSkinnedMesh && o.skeleton) meshes.push(o); });
  const geo = new Map(); let any = false;
  H.forEach(j => { const names = [j.b.name].concat(j.sag ? [j.sag.b.name] : []);
    const per = meshes.map(m => { const ix = names.map(nm => m.skeleton.bones.findIndex(b => b.name === nm)).filter(k => k >= 0); if (!ix.length) return null;
      const g = m.geometry, Pa = g.attributes.position, n = Pa.count, I = g.attributes.skinIndex, W = g.attributes.skinWeight, P = new Float32Array(n * 3), sh = new Float32Array(n), v = new THREE.Vector3();
      let has = false; for (let i = 0; i < n; i++) { let s = 0; for (let q = 0; q < 4; q++) if (ix.includes(I.getX ? [I.getX(i), I.getY(i), I.getZ(i), I.getW(i)][q] : I.array[i * 4 + q])) s += [W.getX(i), W.getY(i), W.getZ(i), W.getW(i)][q];
        sh[i] = s; if (s > 0) has = true; v.fromBufferAttribute(Pa, i).applyMatrix4(m.bindMatrix); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
      return has ? {m, P, sh, n, body: !RF_NOT_SKIN.test(m.name)} : null; }).filter(Boolean);
    // one shape from all the body skin on it (welded submeshes together), clothes take the nearest skin point's move
    const B = per.filter(x => x.body); if (!B.length) return; const HS = rfHangHS(j.d); j.hsp = HS; const N = B.reduce((a, x) => a + x.n, 0), P = new Float32Array(N * 3), sh = new Float32Array(N), bd = new Uint8Array(N).fill(1), DS = RF_HANG_MORPHS.map(() => new Float32Array(N * 3));
    let o = 0; const TR = []; B.forEach(x => { P.set(x.P, o * 3); sh.set(x.sh, o); x.o = o; const ix = x.m.geometry.index; if (ix) for (let t = 0; t < ix.count; t++) TR.push(ix.getX(t) + o); o += x.n; });
    if (!TR.length || !RF_HANG_MORPHS.every((hm, k) => rfHangSim(P, N, sh, TR, DS[k], hm.g, hm.kind, HS))) return; j.hang = true; any = true;
    // hand sculpting (Weight Studio 3D Hang shapes): bind-space moves per shape, per mesh point, added on top
    const sc = j.d.shape && j.d.shape.s; if (sc && typeof sc === 'object') RF_HANG_MORPHS.forEach((hm, k) => { const per_ = sc[hm.n]; if (!per_ || typeof per_ !== 'object') return;
      B.forEach(x => { const L = per_[x.m.name]; if (!Array.isArray(L)) return; for (let q = 0; q + 3 < L.length; q += 4) { const i = L[q] | 0; if (i < 0 || i >= x.n) continue; const o_ = (x.o + i) * 3; DS[k][o_] += +L[q + 1] || 0; DS[k][o_ + 1] += +L[q + 2] || 0; DS[k][o_ + 2] += +L[q + 3] || 0; } }); });
    // the skin socket stems from the top of the pec: the fat swings about the top of the footprint (the highest skin it
    // holds, in line with the mound), not about its middle. Kept in the joint's parent frame for the gravity turn
    { let tx = 0, ty = -1e9, tz = -1e9, hx = 0, hy = -1e9, hz = 0; for (let i = 0; i < N; i++) if (sh[i] > .3 && P[i * 3 + 2] > tz) { tz = P[i * 3 + 2]; tx = P[i * 3]; ty = P[i * 3 + 1]; }
      const R = Math.abs(tz) > 1e8 ? 0 : .04; for (let i = 0; i < N; i++) if (sh[i] > .02 && sh[i] < .15 && Math.abs(P[i * 3] - tx) < R && P[i * 3 + 1] > hy) { hx = P[i * 3]; hy = P[i * 3 + 1]; hz = P[i * 3 + 2]; }
      const sk = B[0].m.skeleton, ai = sk.bones.indexOf(j.b.parent); if (hy > -1e8 && ai >= 0) j.sock = new THREE.Vector3(hx, hy, hz).applyMatrix4(sk.boneInverses[ai]); }
    const G = new Map(), cs = .02, key = (x, y, z) => Math.floor(x / cs) + ',' + Math.floor(y / cs) + ',' + Math.floor(z / cs);
    for (let i = 0; i < N; i++) if (sh[i] > 0) { const k = key(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); (G.get(k) || G.set(k, []).get(k)).push(i); }
    per.forEach(x => { let e = geo.get(x.m.geometry); if (!e) { e = {d: RF_HANG_MORPHS.map(() => new Float32Array(x.n * 3)), ms: []}; geo.set(x.m.geometry, e); } if (!e.ms.includes(x.m)) e.ms.push(x.m);
      for (let i = 0; i < x.n; i++) { if (!x.body && !(x.sh[i] > 0)) continue; let src = -1;
        if (x.body) src = x.o + i; else { let bd2 = 1e9; const fx = Math.floor(x.P[i * 3] / cs), fy = Math.floor(x.P[i * 3 + 1] / cs), fz = Math.floor(x.P[i * 3 + 2] / cs);
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = G.get((fx + a) + ',' + (fy + b) + ',' + (fz + c)); if (l) for (const k of l) { const q = (P[k * 3] - x.P[i * 3]) ** 2 + (P[k * 3 + 1] - x.P[i * 3 + 1]) ** 2 + (P[k * 3 + 2] - x.P[i * 3 + 2]) ** 2; if (q < bd2) { bd2 = q; src = k; } } } }
        if (src < 0) continue; DS.forEach((D, k) => { e.d[k][i * 3] += D[src * 3]; e.d[k][i * 3 + 1] += D[src * 3 + 1]; e.d[k][i * 3 + 2] += D[src * 3 + 2]; }); } }); });
  if (!any) return; st.hang = {ms: [], a: RF_HANG_MORPHS.map(() => 0), v: RF_HANG_MORPHS.map(() => 0)};
  geo.forEach((e, g) => RF_HANG_MORPHS.forEach((hm, mk) => { const ma = g.morphAttributes.position; if (ma && ma.length && !g.morphTargetsRelative) return;   // absolute morphs: leave that mesh alone
    // bind-space deltas -> the mesh's own space (the inverse bind matrix's linear part)
    const m0 = e.ms[0], Mi = new THREE.Matrix3().setFromMatrix4(m0.bindMatrixInverse), v = new THREE.Vector3(), ed = e.d[mk], out = new Float32Array(ed.length);
    for (let i = 0; i < ed.length; i += 3) { v.set(ed[i], ed[i + 1], ed[i + 2]).applyMatrix3(Mi); out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z; }
    const at = new THREE.Float32BufferAttribute(out, 3); at.name = hm.n; if (!ma) { g.morphAttributes.position = []; g.morphTargetsRelative = true; } g.morphAttributes.position.push(at);
    // its normals too (else the shading keeps the old shape: a ring where it starts): the change of the computed normals
    let mn = null; if (g.attributes.normal && (!ma || (g.morphAttributes.normal && g.morphAttributes.normal.length === ma.length))) {
      const a = new THREE.BufferGeometry(), b = new THREE.BufferGeometry(), pa = g.attributes.position, pb = new Float32Array(pa.count * 3);
      for (let i = 0; i < pa.count; i++) { pb[i * 3] = pa.getX(i) + out[i * 3]; pb[i * 3 + 1] = pa.getY(i) + out[i * 3 + 1]; pb[i * 3 + 2] = pa.getZ(i) + out[i * 3 + 2]; }
      a.setAttribute('position', pa.clone()); b.setAttribute('position', new THREE.Float32BufferAttribute(pb, 3)); if (g.index) { a.setIndex(g.index); b.setIndex(g.index); }
      a.computeVertexNormals(); b.computeVertexNormals(); const na = a.attributes.normal.array, nb = b.attributes.normal.array; mn = new Float32Array(na.length);
      for (let i = 0; i < na.length; i++) mn[i] = Math.abs(out[i - i % 3] ) + Math.abs(out[i - i % 3 + 1]) + Math.abs(out[i - i % 3 + 2]) > 0 ? nb[i] - na[i] : 0;
      if (!g.morphAttributes.normal) g.morphAttributes.normal = []; g.morphAttributes.normal.push(new THREE.Float32BufferAttribute(mn, 3)); }
    const idx = g.morphAttributes.position.length - 1, users = []; st.root.traverse(o => { if (o.isMesh && o.geometry === g) users.push(o); });
    let arr = users.map(u => u.morphTargetInfluences).find(a => a) || null; if (!arr) arr = [];
    while (arr.length <= idx) arr.push(0);
    users.forEach(u => { u.morphTargetInfluences = arr; u.morphTargetDictionary = Object.assign(u.morphTargetDictionary || {}, {[hm.n]: idx});
      (Array.isArray(u.material) ? u.material : [u.material]).forEach(mt => { if (!mt || !('morphTargets' in mt)) return; let ch = false; if (!mt.morphTargets) { mt.morphTargets = true; ch = true; } if (mn && 'morphNormals' in mt && !mt.morphNormals) { mt.morphNormals = true; ch = true; } if (ch) mt.needsUpdate = true; }); });
    st.hang.ms.push({arr, idx, mk}); })); }
/* per frame: how much down points out of the chest (leaning over) and along the body's own down (standing), each
   part's rest frame now; eased on the spring */
function rfHangTick(st, steps) { const T = RF_JT, H = st.hang, a = RF_HANG_MORPHS.map(() => 0); let k = 0, n = 0;
  st.list.forEach(j => { if (!j.hang) { j.hk = 0; return; } const d = j.d; T.m3 = T.m3 || new THREE.Matrix4(); T.m3.extractRotation(j.b.parent.matrixWorld);
    const fw = T.hf = (T.hf || new THREE.Vector3()).fromArray(d.hdir[1]).applyMatrix4(T.m3).normalize().negate(), cf = Math.max(0, -fw.y);   // world down . out of the chest
    const dw = T.hd = (T.hd || new THREE.Vector3()).fromArray(d.hdir[0]).applyMatrix4(T.m3).normalize(), cd = Math.max(0, -dw.y);   // world down . the body's down
    const heavy = Math.min(1.6, .35 + 1.3 * d.sagk + .7 * d.weight), soft = d.sagk + d.weight;
    // gravity in the body's own frame (bind: +x her left, +y up, +z out of the chest); each shape weighs in by how close gravity is to its own
    const xw = T.hx = (T.hx || new THREE.Vector3()).crossVectors(fw, dw), gb = [-xw.y, dw.y, -fw.y];   // x = down x back = out x down
    let ws = RF_HANG_MORPHS.map(hm => Math.pow(Math.max(0, gb[0] * hm.g[0] + gb[1] * hm.g[1] + gb[2] * hm.g[2]), 6)); const sw = ws.reduce((p, v) => p + v, 0) || 1; ws = ws.map(v => v / sw);
    const HS = j.hsp || RF_HS, amp = {hang: heavy, stand: HS.stand * soft, side: HS.side * heavy, back: soft}, up = HS.up;   // upside down the fat bunches against the top of the socket: a short fall, no cone
    RF_HANG_MORPHS.forEach((hm, m) => { a[m] += d.tear * ws[m] * amp[hm.kind] * (hm.n === 'PB_hang45' ? HS.k45 : hm.n === 'PB_hang_up' ? up : 1); });
    // on her side / upside down the shapes carry the fall too: the bones' share of it eases off by as much (no doubled sag, no box-shaped end)
    j.hs = RF_HANG_MORPHS.reduce((p, hm, m) => p + (hm.kind === 'side' ? ws[m] : 0), 0);
    k = Math.max(k, d.k || .05); n++; j.hk = Math.min(1, cf); });
  if (!n) return; const kk = Math.max(.02, k * .5), dm = Math.min(.95, 2 * Math.sqrt(kk));
  a.forEach((v, m) => { v /= n; if (!H.on) { H.a[m] = v; H.v[m] = 0; } else for (let s = 0; s < steps; s++) { H.v[m] = (H.v[m] + (v - H.a[m]) * kk) * (1 - dm); H.a[m] += H.v[m]; } }); H.on = true;
  // three.js draws at most 4 morph targets with normals, picked among the non-zero ones BY INDEX: a tiny leftover on a low index
  // pushes a strong one out. Only the 4 strongest count, the rest are exactly 0
  const top = H.a.map((v, m) => [v, m]).sort((p, q) => q[0] - p[0]).slice(0, 4).filter(e => e[0] > 1e-3).map(e => e[1]);
  H.ms.forEach(m => { m.arr[m.idx] = top.includes(m.mk) ? H.a[m.mk] : 0; }); }

/* the hang shape by simulation (a sack of skin with soft fat inside, under gravity out of the chest), run once at load:
   position-based dynamics on the breast's own skin. Footprint (no share) pinned; skin edges keep their length softly
   (skin stretches a little), each point keeps its rest curvature (Laplacian: no wrinkles, no points), the enclosed
   volume is kept (the fat inside does not compress: it pools at the bottom and widens it while the top pulls taut).
   The settled shift = the shape, scaled so the far end moves len (the joint's hang settings, RF_HS) x the breast's depth. Bind space, +z out */
const RF_HS = {skin: .1, lap: .8, pr: 60, it: 800, er: 8, h0: .45, wf: .65, edge: .6, swing: .08, tip: .01,
  len: .35, neck: .06, pool: .35, taper: .3, arm: .05, lower: .8, lpk: .65, deflate: .08, tail: .04, round: .12, flat: .42, spread: .12, drift: .3, rin: .06, rout: .1,
  stand: .6, side: .9, k45: .6, up: .35};
/* the hang settings Weight Studio 3D shows (rig.jiggle.<joint>.shape.p): key -> [label, min, max, step, what it does] */
const RF_HS_UI = {len: ['Hang length', 0, 1, .01, 'how far the breast falls out of the chest leaning over, x its depth'], neck: ['Upper slope thin', 0, .3, .01, 'the part near the chest narrows (leaning over)'],
  pool: ['Bulb fullness', 0, 1, .01, 'the fat pooling wide in the low end (leaning over)'], taper: ['Taper', 0, 1, .01, 'the hanging breast narrows toward the tip across the body'],
  arm: ['Toward armpit', 0, .3, .01, 'the outer half falls toward the arm'], lower: ['Standing fill', 0, 2, .01, 'standing: the lower pole fills out, down and forward'],
  lpk: ['Fill height', .2, 1.2, .01, 'standing: where that fill peaks, from the nipple (0) down toward the fold'], deflate: ['Upper pole thins', 0, .3, .01, 'standing: the top slope flattens'],
  tail: ['Outer fill', 0, .3, .01, 'standing: the outer upper part fills toward the armpit'], round: ['Outer round', 0, .4, .01, 'standing: the lower outer quarter rounds forward'],
  flat: ['Lying flatten', 0, 1, .01, 'lying on her back: how much it settles onto the ribs'], spread: ['Lying spread', 0, 1, .01, 'lying on her back: how much it widens to the sides'],
  drift: ['Lying drift', 0, 1, .01, 'lying on her back: the crest slides toward the armpit'], rin: ['Rim blend in', 0, .2, .005, 'metres of skin inside the edge over which the shape eases in'],
  rout: ['Rim blend out', 0, .2, .005, 'metres of skin past the edge the shape fades over (no hard ring)'], stand: ['Standing amount', 0, 2, .01, 'strength of the standing shape'],
  side: ['On-side amount', 0, 2, .01, 'strength of the shapes on her side'], k45: ['Lean 45 amount', 0, 2, .01, 'strength of the half-way lean shape'], up: ['Upside-down amount', 0, 2, .01, 'strength of the upside-down shape']};
const rfHangHS = d => { const p = d && d.shape && d.shape.p, o = Object.assign({}, RF_HS); if (p && typeof p === 'object') for (const k in RF_HS_UI) { const v = +p[k]; if (isFinite(v)) o[k] = v; } return o; };
function rfHangSim(P, N, sh, TR, D, G0, kind, HS) { const back = kind === 'back', shape = kind === 'hang' || kind === 'side', side = kind === 'side', stand = kind === 'stand', G = back ? [0, 0, 1] : G0, gx = G[0], gy = G[1], gz = G[2];   // lying back: measured out of the chest, not simulated (the ribs hold it)
  const key = i => Math.round(P[i * 3] * 1e4) + ',' + Math.round(P[i * 3 + 1] * 1e4) + ',' + Math.round(P[i * 3 + 2] * 1e4);
  const id = new Int32Array(N), W = new Map(), X = [], S = []; for (let i = 0; i < N; i++) { const k = key(i); let q = W.get(k); if (q == null) { q = X.length / 3; W.set(k, q); X.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); S.push(0); } id[i] = q; S[q] = Math.max(S[q], sh[i]); }
  const n = S.length, free = S.map(v => v > .03), x0 = Float64Array.from(X);
  const T = []; for (let t = 0; t < TR.length; t += 3) { const a = id[TR[t]], b = id[TR[t + 1]], c = id[TR[t + 2]]; if (a === b || b === c || a === c) continue; if (free[a] || free[b] || free[c]) T.push(a, b, c); }
  if (T.length < 30) return false;
  const nb = new Map(), E = new Map(); const add = (a, b) => { (nb.get(a) || nb.set(a, new Set()).get(a)).add(b); const k = a < b ? a + ',' + b : b + ',' + a; if (!E.has(k)) E.set(k, [a, b]); };
  for (let t = 0; t < T.length; t += 3) { add(T[t], T[t + 1]); add(T[t + 1], T[t]); add(T[t + 1], T[t + 2]); add(T[t + 2], T[t + 1]); add(T[t + 2], T[t]); add(T[t], T[t + 2]); }
  const ed = [...E.values()], L0 = ed.map(([a, b]) => Math.hypot(x0[a * 3] - x0[b * 3], x0[a * 3 + 1] - x0[b * 3 + 1], x0[a * 3 + 2] - x0[b * 3 + 2]));
  const act = [...nb.keys()].filter(i => free[i]); if (act.length < 10) return false;
  const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const wf = new Float64Array(n); act.forEach(i => { wf[i] = sm(.03, HS.wf, S[i]); });   // the open edge of the sack (low share) barely feels the inside: no ruck at the footprint
  const lap0 = new Map(); act.forEach(i => { const ns = [...nb.get(i)]; let ax = 0, ay = 0, az = 0; ns.forEach(j => { ax += x0[j * 3]; ay += x0[j * 3 + 1]; az += x0[j * 3 + 2]; }); lap0.set(i, [x0[i * 3] - ax / ns.length, x0[i * 3 + 1] - ay / ns.length, x0[i * 3 + 2] - az / ns.length, ns]); });
  let ox = 0, oy = 0, oz = 0, on = 0; nb.forEach((_, i) => { if (!free[i]) { ox += x0[i * 3]; oy += x0[i * 3 + 1]; oz += x0[i * 3 + 2]; on++; } }); ox /= on; oy /= on; oz /= on;
  const hof = (a, i) => (a[i * 3] - ox) * gx + (a[i * 3 + 1] - oy) * gy + (a[i * 3 + 2] - oz) * gz;   // how far along the hang (from the footprint's middle)
  let Dm = 0, tip = -1; act.forEach(i => { const h = hof(x0, i); if (h > Dm) { Dm = h; tip = i; } }); if (Dm < 1e-3) return false;
  const x = Float64Array.from(x0), xp = Float64Array.from(x0), gv = new Float64Array(n), g = 4e-5;
  for (let it = 0, ni = back ? 0 : HS.it; it < ni; it++) {
    act.forEach(i => { for (let c = 0; c < 3; c++) { const k = i * 3 + c, v = (x[k] - xp[k]) * .9; xp[k] = x[k]; x[k] += v; } const f = g * HS.skin * wf[i]; x[i * 3] += f * gx; x[i * 3 + 1] += f * gy; x[i * 3 + 2] += f * gz; });
    for (let r = 0; r < HS.er; r++) ed.forEach(([a, b], e) => { const dx = x[b * 3] - x[a * 3], dy = x[b * 3 + 1] - x[a * 3 + 1], dz = x[b * 3 + 2] - x[a * 3 + 2], l = Math.hypot(dx, dy, dz) || 1e-9, d = (l - L0[e]) / l * .22;
      const fa = free[a], fb = free[b], wa = fa ? (fb ? .5 : 1) : 0, wb = fb ? (fa ? .5 : 1) : 0;
      x[a * 3] += dx * d * wa; x[a * 3 + 1] += dy * d * wa; x[a * 3 + 2] += dz * d * wa; x[b * 3] -= dx * d * wb; x[b * 3 + 1] -= dy * d * wb; x[b * 3 + 2] -= dz * d * wb; });
    act.forEach(i => { const [lx, ly, lz, ns] = lap0.get(i); let ax = 0, ay = 0, az = 0; ns.forEach(j => { ax += x[j * 3]; ay += x[j * 3 + 1]; az += x[j * 3 + 2]; }); const m = ns.length, bl = HS.lap;
      x[i * 3] += bl * (ax / m + lx - x[i * 3]); x[i * 3 + 1] += bl * (ay / m + ly - x[i * 3 + 1]); x[i * 3 + 2] += bl * (az / m + lz - x[i * 3 + 2]); });
    // the fat presses on the skin harder the lower it sits along the hang (hydrostatic), only below a level: the bottom swells round, the top stays taut
    gv.fill(0); for (let t = 0; t < T.length; t += 3) { const p = [T[t], T[t + 1], T[t + 2]];
      for (let q = 0; q < 3; q++) { const a = p[q], b = p[(q + 1) % 3] * 3, c = p[(q + 2) % 3] * 3; const bx = x[b] - ox, by = x[b + 1] - oy, bz = x[b + 2] - oz, cx = x[c] - ox, cy = x[c + 1] - oy, cz = x[c + 2] - oz;
        gv[a * 3] += (by * cz - bz * cy) / 6; gv[a * 3 + 1] += (bz * cx - bx * cz) / 6; gv[a * 3 + 2] += (bx * cy - by * cx) / 6; } }
    act.forEach(i => { let h = Math.max(0, hof(x, i) - HS.h0 * Dm) * HS.pr * wf[i]; const gl = Math.hypot(gv[i * 3], gv[i * 3 + 1], gv[i * 3 + 2]); if (!(gl > 0)) return; h = Math.min(h, 1e-4 / gl);   // a capped push per step: never blows up
      x[i * 3] += gv[i * 3] * h; x[i * 3 + 1] += gv[i * 3 + 1] * h; x[i * 3 + 2] += gv[i * 3 + 2] * h; }); }
  const mags = act.map(i => Math.hypot(x[i * 3] - x0[i * 3], x[i * 3 + 1] - x0[i * 3 + 1], x[i * 3 + 2] - x0[i * 3 + 2])).sort((a, b) => a - b), tipd = mags[Math.floor(mags.length * .97)];   // the far part's move (not one point's)
  const sc = back ? 0 : tipd > 1e-6 ? HS.len * Dm / tipd : 0; if (!sc && !back) return false;
  const U = new Float64Array(n * 3); act.forEach(i => { for (let c = 0; c < 3; c++) U[i * 3 + c] = (x[i * 3 + c] - x0[i * 3 + c]) * sc; });
  // shaping on top: a slimmer, slightly concave upper part (toward the hang's axis through the tip), and the very tip
  // pulled back a little so the bottom is one round arc, not a point at the nipple
  const tx = x0[tip * 3], ty = x0[tip * 3 + 1], tz = x0[tip * 3 + 2], R = .15 * Dm * 2;
  const lat = Math.sign(tx) || 1;
  if (!shape && !back) for (let r = 0; r < 12; r++) { const V = Float64Array.from(U); act.forEach(i => { const ns = lap0.get(i)[3]; for (let c = 0; c < 3; c++) { let a = 0; ns.forEach(j => { a += V[j * 3 + c]; }); U[i * 3 + c] = .5 * V[i * 3 + c] + .5 * a / ns.length; } }); }   // the standing sim's own move is small and noisy: smooth it before the (already smooth) shaping
  // standing (gravity along the body): the lower pole fills out, down and forward, between the nipple and the crease (no flat shelf)
  const nr = new Float64Array(n * 3); for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, ux = x0[b] - x0[a], uy = x0[b + 1] - x0[a + 1], uz = x0[b + 2] - x0[a + 2], vx = x0[c] - x0[a], vy = x0[c + 1] - x0[a + 1], vz = x0[c + 2] - x0[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx; [a, b, c].forEach(k => { nr[k] += cx; nr[k + 1] += cy; nr[k + 2] += cz; }); }
  act.forEach(i => { const l = Math.hypot(nr[i * 3], nr[i * 3 + 1], nr[i * 3 + 2]) || 1; let x_ = nr[i * 3] / l, y_ = nr[i * 3 + 1] / l, z_ = nr[i * 3 + 2] / l; if (x_ * (x0[i * 3] - ox) + y_ * (x0[i * 3 + 1] - oy) + z_ * (x0[i * 3 + 2] - oz + .04) < 0) { x_ = -x_; y_ = -y_; z_ = -z_; } nr[i * 3] = x_; nr[i * 3 + 1] = y_; nr[i * 3 + 2] = z_; });   // outward: away from a point inside the chest behind the footprint
  let nip = -1, nz = -1e9; if (stand) act.forEach(i => { if (x0[i * 3 + 2] > nz) { nz = x0[i * 3 + 2]; nip = i; } });
  if (stand) act.forEach(i => { const u = (x0[nip * 3 + 1] - x0[i * 3 + 1]) / (.6 * Dm); if (u <= 0) return; const ddx = x0[i * 3] - x0[nip * 3], dx = ddx / ((ddx * lat > 0 ? .6 : .75) * Dm), b = HS.lower * Dm * Math.exp(-Math.pow((u - HS.lpk) / .45, 2) - dx * dx) * sm(.005, .25, S[i]);   // Daniel: most of the fat sits at the bottom. Strongest low under the nipple (reaching down to the fold, so it overhangs it), tapering to the inner / outer ends (a U)
    U[i * 3] += nr[i * 3] * b * .6; U[i * 3 + 1] += nr[i * 3 + 1] * b * .6 - b * .4; U[i * 3 + 2] += nr[i * 3 + 2] * b * .6; });   // mostly out along the skin's normal (a fuller silhouette, not skin sliding along itself), some down
  // ...and it comes from the top: the upper pole thins (a straight / slightly hollow slope from the chest to the nipple)
  if (stand) act.forEach(i => { const up = (x0[i * 3 + 1] - x0[nip * 3 + 1]) / Dm; if (up <= 0) return; const b = HS.deflate * Dm * sm(0, .5, up) * wf[i];
    U[i * 3] -= nr[i * 3] * b; U[i * 3 + 1] -= nr[i * 3 + 1] * b + .5 * b; U[i * 3 + 2] -= nr[i * 3 + 2] * b; });
  if (stand) act.forEach(i => { const rx = (x0[i * 3] - tx) * lat, up = (x0[i * 3 + 1] - ty) / Dm; if (rx <= 0) return;   // standing: the outer upper part (toward the armpit) fills out, the outer half falls a little toward the arm
    U[i * 3] += lat * Dm * Math.min(1, rx / (.3 * Dm)) * (HS.arm * .5 + HS.tail * sm(0, .5, up)) * wf[i];
    if (up < 0) U[i * 3 + 2] += HS.round * Dm * Math.min(1, rx / (.3 * Dm)) * sm(0, .3, -up) * wf[i]; });   // the lower-outer quarter rounds forward (no flat disc seen from the side)
  // lying back: the fat settles toward the ribs and spreads out round its base, crests toward the armpit
  if (back) act.forEach(i => { const hf = Math.max(0, hof(x0, i)), w = wf[i], rx = x0[i * 3] - tx, ry = x0[i * 3 + 1] - ty, rl = Math.hypot(rx, ry) || 1, sp = HS.spread * hf * w * Math.min(1, rl / (.3 * Dm));
    U[i * 3 + 2] -= HS.flat * hf * w; U[i * 3] += (rx * lat > 0 ? rx / rl * sp : 0) + lat * HS.drift * hf * w; U[i * 3 + 1] += ry / rl * sp - .25 * HS.drift * hf * w; });   // never toward the sternum (the cleavage opens); the crest settles a little toward the feet, at the nipple
  // on her side the upper breast falls across toward the middle (nothing under it), the lower one is held by the ribs and arm
  if (kind === 'side' && gx) { const f = gx * lat > 0 ? .8 : 1.7; for (let q = 0; q < U.length; q++) U[q] *= f; }
  // Daniel: the fat sits in whatever part of the breast faces the ground. On her side / upside down too: the low end fills out round, the high side pulls taut
  if (side) act.forEach(i => { const t = hof(x0, i) / Dm; if (t <= 0) return; const b = .6 * HS.lower * Dm * Math.exp(-Math.pow((t - .8) / .3, 2)) * sm(.005, .25, S[i]) - HS.deflate * Dm * sm(.5, .1, t) * wf[i];
    U[i * 3] += nr[i * 3] * b; U[i * 3 + 1] += nr[i * 3 + 1] * b; U[i * 3 + 2] += nr[i * 3 + 2] * b; });
  if (kind === 'side') act.forEach(i => { const dt = Math.hypot(x0[i * 3] - tx, x0[i * 3 + 1] - ty, x0[i * 3 + 2] - tz), tp = .06 * Dm * sm(.3 * Dm * 2, 0, dt) * wf[i];   // a round end, not a cone
    U[i * 3] -= gx * tp; U[i * 3 + 1] -= gy * tp; U[i * 3 + 2] -= gz * tp; });
  if (shape) act.forEach(i => { const t = hof(x0, i) / Dm; let rx = x0[i * 3] - tx, ry = x0[i * 3 + 1] - ty, rz = x0[i * 3 + 2] - tz; const along = rx * gx + ry * gy + rz * gz; rx -= along * gx; ry -= along * gy; rz -= along * gz;
    const rl = Math.hypot(rx, ry, rz), nk = (HS.neck * Math.exp(-Math.pow((t - .3) / .22, 2)) - HS.pool * (Math.abs(ry * gz - rz * gy) / (rl || 1)) * Math.max(0, Math.min(1, (t - .5) / .47)) * Math.exp(-Math.pow(Math.max(0, t - .97) / .2, 2)) * Math.min(1, rl / (.3 * Dm))) * Dm * wf[i];   // slimmer upper part; the fat pools wide down to the nipple, growing from half way
    if (rl > 1e-6) { U[i * 3] -= rx / rl * nk; U[i * 3 + 1] -= ry / rl * nk; U[i * 3 + 2] -= rz / rl * nk; }
    const dt = Math.hypot(x0[i * 3] - tx, x0[i * 3 + 1] - ty, x0[i * 3 + 2] - tz), tp = HS.tip * Dm * Math.pow(Math.max(0, 1 - dt / R), 2) * (3 - 2 * Math.max(0, 1 - dt / R)) * 0 + HS.tip * Dm * sm(R, 0, dt);
    // seen along the hang the sack is no circle: it narrows toward the tip across the body and its outer half falls toward the armpit
    const ox_ = rx * lat > 0 ? 1 : 0; if (!side || gy > 0) U[i * 3] += (-rx * HS.taper * (side ? 1.5 : 1) * t * t + (side ? 0 : 1) * lat * HS.arm * Dm * t * ox_ * Math.min(1, rx * lat / (.3 * Dm))) * wf[i];
    const sw = HS.swing * Dm * t * t * wf[i] - tp;   // the far part swings further down than the base (the nipple turns to point down)
    U[i * 3] += gx * sw; U[i * 3 + 1] += gy * sw; U[i * 3 + 2] += gz * sw; });
  // smooth the shaped field a little (the extra terms must not leave edges)
  for (let r = 0, nr = 4; r < nr; r++) { const V = Float64Array.from(U); act.forEach(i => { const ns = lap0.get(i)[3]; for (let c = 0; c < 3; c++) { let a = 0; ns.forEach(j => { a += V[j * 3 + c]; }); U[i * 3 + c] = .5 * V[i * 3 + c] + .5 * a / ns.length; } }); }
  // soft rim (Daniel 2026-12-23 chose a soft fold): the move eases in along the skin from ROUT past the footprint's edge to RIN
  // inside it (one smoothstep over the signed geodesic distance), so the breast never meets the chest at a hard ring or shelf
  { const adj = new Map(); const ad = (a, b) => { const l = Math.hypot(x0[a * 3] - x0[b * 3], x0[a * 3 + 1] - x0[b * 3 + 1], x0[a * 3 + 2] - x0[b * 3 + 2]); (adj.get(a) || adj.set(a, new Map()).get(a)).set(b, l); };
    for (let t = 0; t < TR.length; t += 3) { const a = id[TR[t]], b = id[TR[t + 1]], c = id[TR[t + 2]]; if (a === b || b === c || a === c) continue; ad(a, b); ad(b, a); ad(b, c); ad(c, b); ad(c, a); ad(a, c); }
    const isA = new Uint8Array(n); act.forEach(i => { isA[i] = 1; });
    const geo = (src, lim, ok) => { const d = new Float64Array(n).fill(1e9), from = new Int32Array(n).fill(-1), Q = []; src.forEach(i => { d[i] = 0; from[i] = i; Q.push(i); });
      for (let qi = 0; qi < Q.length; qi++) { const i = Q[qi]; (adj.get(i) || new Map()).forEach((l, j) => { if (!ok(j)) return; const v = d[i] + l; if (v < d[j] - 1e-9 && v < lim) { d[j] = v; from[j] = from[i]; Q.push(j); } }); } return [d, from]; };
    const rin = HS.rin, rout = HS.rout;
    const edgeIn = act.filter(i => [...(adj.get(i) || new Map()).keys()].some(j => !isA[j]));
    const [din] = geo(edgeIn, rin * 1.01, j => isA[j]);
    const U0 = Float64Array.from(U); act.forEach(i => { const f = sm(-rout, rin, din[i]); U[i * 3] *= f; U[i * 3 + 1] *= f; U[i * 3 + 2] *= f; });
    const [dout, src] = geo(act, rout, j => !isA[j]);
    for (let j = 0; j < n; j++) { if (isA[j] || !(dout[j] < rout) || src[j] < 0) continue; const k = sm(-rout, rin, -dout[j]), s0 = src[j]; U[j * 3] = k * U0[s0 * 3]; U[j * 3 + 1] = k * U0[s0 * 3 + 1]; U[j * 3 + 2] = k * U0[s0 * 3 + 2]; } }
  for (let i = 0; i < N; i++) { const q = id[i]; D[i * 3] = U[q * 3]; D[i * 3 + 1] = U[q * 3 + 1]; D[i * 3 + 2] = U[q * 3 + 2]; }
  return true; }

/* ==== Physics-based flesh (Daniel 2026-12-23; the why and the numbers: v3/BREAST_PHYSICS.md) ====
   rig.jiggle.<joint>.flesh = {on: 1, ...RF_FLESH_DEF}: the part is simulated as the real thing is built, instead of a
   bone spring + stored hang shapes. A coarse cage of tetrahedra fills the part between the body's own skin and the chest
   (a lattice in the footprint's frame): a very soft filling that keeps its volume, a skin shell that is soft until it is
   stretched past its slack and then stiff, a floor that slides a little over the ribs (held at the bottom layer), a ring
   that holds the base by side (strong medially and at the fold, loose at the side and the top) and the ribs as a wall.
   The cage's rest shape is the UNLOADED one (solved at setup so that standing upright under gravity it settles exactly
   into the model as made: standing still in the setup pose nothing moves). Every frame the cage runs (XPBD, substeps)
   in world space under real gravity and the body's motion, and moves the body's own skin (and the clothes on it)
   through one live shape key: each point follows the tetrahedron it sits in. The jiggle bone of the part stays at rest */
const RF_FLESH_DEF = {cell: 1.7, soft: .5, skin: .5, slack: .2, slide: .5, med: .9, inf: .85, lat: .3, sup: .35, damp: .35, mass: 1, sub: 8, drop: 0};
const RF_FLESH_RANGE = {cell: [.6, 3], soft: [0, 1], skin: [0, 1], slack: [0, .5], slide: [0, 1], med: [0, 1], inf: [0, 1], lat: [0, 1], sup: [0, 1], damp: [0, 1], mass: [.2, 3], sub: [2, 16], drop: [0, 8]};
/* the flesh settings Weight Studio 3D shows: key -> [label, step, what it does (in anatomy terms)] */
const RF_FLESH_UI = {soft: ['Tissue softness', .01, 'how soft the fat filling is (real breast tissue is about 16x softer than skin)'],
  skin: ['Skin firmness', .01, 'how strongly the skin holds the shape once it is stretched (young, firm skin = high)'],
  slack: ['Skin slack', .01, 'how far the skin stretches easily before it goes taut (more = looser, lower hang)'],
  slide: ['Slide on the chest', .01, 'how freely the base slides over the ribs (the loose layer behind the breast)'],
  med: ['Hold: inner side', .01, 'anchor at the sternum (the strongest in real anatomy)'], inf: ['Hold: fold', .01, 'anchor along the fold underneath (strong)'],
  lat: ['Hold: outer side', .01, 'anchor toward the armpit (loose: lying back it spreads that way)'], sup: ['Hold: top', .01, 'anchor at the top slope (thin)'],
  damp: ['Damping', .01, 'how fast a bounce dies away (real tissue: light)'], mass: ['Weight', .01, 'x the real weight of the volume (980 kg per cubic metre)'],
  cell: ['Cage cell (cm)', .1, 'size of the simulation cells (smaller = finer, slower)']};
function rfFleshCfg(r, o) { const a = r && typeof r === 'object' ? r : null, b = o && typeof o === 'object' ? o : null; if (!a && !b) return null;
  const on = b && b.on != null ? b.on : a && a.on; if (!(+on > 0)) return null; const out = {on: 1};
  for (const k in RF_FLESH_DEF) { const v = +(b && b[k] != null ? b[k] : a && a[k] != null ? a[k] : RF_FLESH_DEF[k]), R = RF_FLESH_RANGE[k];
    out[k] = isFinite(v) ? Math.max(R[0], Math.min(R[1], v)) : RF_FLESH_DEF[k]; } out.sub = Math.round(out.sub); return out; }
const RF_FLESH = {KICK: .25, FADE: 4, SMOOTH: 4, SKIN_SM: 3, NRM_SM: 4, AV: 1e-12, SKIN_BEND: .3, SETTLE: 0, DROP_AT: [.5, -.02, .06, 0, 1], SH0: .15, KSC: 4, KSF: 1, LSC: 10, E_FILL: 250, E_SKIN: 4000, T_SKIN: .0015, TIGHT: 150, RHO: 980, G: 9.81, HOLD_DEC: 4, RIB_MIN: .08, RIB_MAX: .4, RIB: 1, STR_MAX: 1.6, STR_MIN: .5, STR_MIN_SKIN: .85, STR_IT: 2, REACH: .09, EDGE: .07, FORM: .1, CHEST: /spine|chest|shoulder|clavicle/i, RW0: .2, RW1: .6, RW_TURN: .98, FELT: 60, FELT_ACC: 50, FELT_SPIN: 15, FELT_LAG: .1, FELT_TURN: .35,
  WRINKLE: .1, SETTLE_F: 600, SETTLE_DMP: .02, SETTLE_V: .002, MEM_BEND: .2, MEM_IT: 2, MEM_PRE: .1, MEM_PRE_UP: .2, MEM_KS: 25, MEM_PROF: .6, MEM_HOLD: .3, MEM_PUSH: 5, MEM_GAP: .003, MEM_BODY: .45, MEM_SECT: 8, MEM_SECT_P: 2, MEM_LRA: .8, MEM_VREL: .8, MEM_FOLD: 4};   // WRINKLE..: the base set's sack (rfMemBuild)
const rfFleshSm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/* Kuhn split of a cube into 6 tetrahedra along the 0 -> 7 diagonal (corners by bits x=1 y=2 z=4): conforming across cubes */
const RF_KUHN = (() => { const out = [], P = [[1, 2, 4], [1, 4, 2], [2, 1, 4], [2, 4, 1], [4, 1, 2], [4, 2, 1]]; P.forEach(p => out.push([0, p[0], p[0] | p[1], 7])); return out; })();
/* the flesh parts leave the bone-spring list (and its collisions / hang shapes) before those are set up */
function rfFleshSplit(st) { const F = st.list.filter(j => j.d.flesh); if (F.length) { st.list = st.list.filter(j => !j.d.flesh); st.pairs = st.pairs.filter(p => !p.a.d.flesh && !p.b.d.flesh); st.col = st.list.some(j => j.cols); } return F; }
function rfFleshSetup(st, F) { rfFleshUndo(st.root); st.flesh = []; st.fsm = null; st.fnr = null; st.fop = null; st.ftn = null; if (!F || !F.length) return;
  const meshes = []; st.root.traverse(o => { if (o.isSkinnedMesh && o.skeleton) meshes.push(o); });
  F.forEach(j => { try { const fl = rfFleshBuild(j, meshes, st.root); if (fl) st.flesh.push(fl); } catch (e) { j.fleshWhy = e.message; console.warn('flesh: could not build', j.d.n, e); } });
  st.fleshWhy = F.filter(j => j.fleshWhy).map(j => j.d.n + ': ' + j.fleshWhy).join('; ') || null; }
/* takes the live flesh shape keys off (a rebuild sets them up again) */
function rfFleshUndo(root) { root.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.morphAttributes.position) return; const g = o.geometry, P = g.morphAttributes.position, k = P.findIndex(a => a.name === 'PB_flesh'); if (k < 0) return;
  P.splice(k, 1); const N = g.morphAttributes.normal; if (N && N.length > k) N.splice(k, 1); if (!P.length) { delete g.morphAttributes.position; delete g.morphAttributes.normal; }
  const old = o.morphTargetInfluences, dict = o.morphTargetDictionary || {}; o.morphTargetInfluences = undefined; o.morphTargetDictionary = undefined; o.updateMorphTargets();
  if (old && o.morphTargetDictionary) for (const nm in o.morphTargetDictionary) if (dict[nm] != null && dict[nm] !== k) o.morphTargetInfluences[o.morphTargetDictionary[nm]] = old[dict[nm]] || 0; }); }
const rfFleshGc = (A, i, q) => q === 0 ? A.getX(i) : q === 1 ? A.getY(i) : q === 2 ? A.getZ(i) : A.getW(i);
const rfFleshNo = (j, why) => { j.fleshWhy = why; console.warn('flesh: ' + j.d.n + ': ' + why); return null; };
function rfFleshBuild(j, meshes, root) { const cfg = j.d.flesh, A = j.b.parent, names = [j.b.name]; j.b.children.forEach(c => { if (c.isBone && c.userData.rfSag) names.push(c.name); });
  // the bones the part rides (its joint, up the chain, the jiggle / sag bones): only points that mostly follow them can be moved
  const ride = new Set(names); for (let b = A, k = 0; b && b.isBone && k < 4; b = b.parent, k++) ride.add(b.name);
  // the rest of the chest too (Daniel 2026-12-24, a crease under the collarbone leaning over): the upper chest skin is
  // shared with the spine bone above the joint's own (Lucia: pectorals on Spine1, upper chest on Spine2) and the
  // collarbones, which turn only a little against it. Leaving them out stopped the moved skin ~1.5 cm above the breast,
  // so the breast's slide toward the head bunched the skin there into a crease. The arms (the armpit side) stay out
  for (let k = 0; k < 2; k++) for (const r of [...ride]) { const b = root.getObjectByName(r); if (b) b.children.forEach(c => { if (c.isBone && RF_FLESH.CHEST.test(c.name)) ride.add(c.name); }); }
  // clothes carried onto the body from another one (Character Studio's wardrobe) have a skeleton of their own without the
  // breast bones, but ride the same chest bones: they are moved with the skin under them, so the breast never pokes through
  const M = []; meshes.forEach(m => { const bones = m.skeleton.bones, ai = bones.indexOf(A), own = bones.map(b => ride.has(b.name) && (ai >= 0 || root.getObjectByName(b.name) === b)); const bj = m.userData.rfBaseMesh && m.geometry.userData.rfBase && m.geometry.userData.rfBase.joint; if (bj ? !names.some(n => n.endsWith(bj)) : ai < 0 && (m.userData.rfBaseMesh || !own.some(Boolean))) return;   /* the other breast's base never rides this one (a body with both joints has both in every skeleton) */ const ix = names.map(n => bones.findIndex(b => b.name === n)).filter(k => k >= 0);
    const g = m.geometry, Pa = g.attributes.position, n = Pa.count, I = g.attributes.skinIndex, W = g.attributes.skinWeight; if (!I || !W) return;
    const P = new Float32Array(n * 3), sh = new Float32Array(n), rw = new Float32Array(n), v = new THREE.Vector3(), rb = own;
    for (let i = 0; i < n; i++) { for (let q = 0; q < 4; q++) { const bi = rfFleshGc(I, i, q), w = rfFleshGc(W, i, q); if (ix.includes(bi)) sh[i] += w; if (rb[bi]) rw[i] += w; }
      v.fromBufferAttribute(Pa, i).applyMatrix4(m.bindMatrix); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
    M.push({m, P, sh, rw, n, ai, body: ai >= 0 && !RF_NOT_SKIN.test(m.name)}); });
  { const Bm = M.filter(x => x.m.userData.rfBaseMesh); if (Bm.length) return rfMemBuild(j, cfg, A, Bm, root, M); }   // a base set: a skin sack filled with fluid fat
  const B = M.filter(x => x.body && x.sh.some(v => v > .02)); if (!B.length) return rfFleshNo(j, 'no body skin on the part');
  // the footprint's frame (bind space): n = out of the chest (share-weighted skin normal), v = the body's up across it, u = v x n
  const C = new THREE.Vector3(), nO = new THREE.Vector3(), t = new THREE.Vector3(); let sw = 0;
  B.forEach(x => { const Na = x.m.geometry.attributes.normal, bm = new THREE.Matrix3().setFromMatrix4(x.m.bindMatrix); for (let i = 0; i < x.n; i++) { const s = x.sh[i]; if (!(s > .02)) continue;
    C.x += s * x.P[i * 3]; C.y += s * x.P[i * 3 + 1]; C.z += s * x.P[i * 3 + 2]; sw += s; if (Na) nO.addScaledVector(t.fromBufferAttribute(Na, i).applyMatrix3(bm).normalize(), s); } });
  C.divideScalar(sw); if (nO.lengthSq() < 1e-12) nO.set(0, 0, 1); nO.normalize(); const vU = new THREE.Vector3(0, 1, 0).addScaledVector(nO, -nO.y).normalize(), uL = new THREE.Vector3().crossVectors(vU, nO).normalize();
  // the plane: through the edge of the footprint (faint share, the skin where the part meets the chest)
  const p0 = new THREE.Vector3(); let rn = 0; B.forEach(x => { for (let i = 0; i < x.n; i++) if (x.sh[i] > RF_FLESH.SH0 * .5 && x.sh[i] < RF_FLESH.SH0 * 1.5) { p0.x += x.P[i * 3]; p0.y += x.P[i * 3 + 1]; p0.z += x.P[i * 3 + 2]; rn++; } });
  if (rn < 8) return rfFleshNo(j, 'footprint edge not found'); p0.divideScalar(rn);
  { // the chest wall's normal = the plane through that edge (its covariance's smallest axis), facing out like the skin
    const cv = [0, 0, 0, 0, 0, 0]; B.forEach(x => { for (let i = 0; i < x.n; i++) if (x.sh[i] > RF_FLESH.SH0 * .5 && x.sh[i] < RF_FLESH.SH0 * 1.5) { const a = x.P[i * 3] - p0.x, b = x.P[i * 3 + 1] - p0.y, c = x.P[i * 3 + 2] - p0.z; cv[0] += a * a; cv[1] += a * b; cv[2] += a * c; cv[3] += b * b; cv[4] += b * c; cv[5] += c * c; } });
    const mul = v => new THREE.Vector3(cv[0] * v.x + cv[1] * v.y + cv[2] * v.z, cv[1] * v.x + cv[3] * v.y + cv[4] * v.z, cv[2] * v.x + cv[4] * v.y + cv[5] * v.z);
    const e1 = new THREE.Vector3(1, .3, .2); for (let k = 0; k < 60; k++) e1.copy(mul(e1)).normalize();
    const e2 = new THREE.Vector3(.2, 1, .3); for (let k = 0; k < 60; k++) { e2.copy(mul(e2)); e2.addScaledVector(e1, -e2.dot(e1)).normalize(); }
    const nw = new THREE.Vector3().crossVectors(e1, e2).normalize(); if (nw.dot(nO) < 0) nw.negate(); if (nw.lengthSq() > .5 && nw.dot(nO) > .3) nO.copy(nw);
    vU.set(0, 1, 0).addScaledVector(nO, -nO.y).normalize(); uL.crossVectors(vU, nO).normalize(); }
  if (cfg.drop > 0) rfFleshDrop(j, cfg.drop / 100, M, B, p0, nO, uL, vU);
  const toF = (x, y, z) => { const dx = x - p0.x, dy = y - p0.y, dz = z - p0.z; return [dx * uL.x + dy * uL.y + dz * uL.z, dx * vU.x + dy * vU.y + dz * vU.z, dx * nO.x + dy * nO.y + dz * nO.z]; };
  const h = cfg.cell / 100;
  // skin triangles of the part (any corner with share), in the frame
  const TRI = []; let lo = [1e9, 1e9], hi = [-1e9, -1e9], top = 0;
  B.forEach(x => { const ix = rfIx(x.m.geometry); if (!ix) return; for (let q = 0; q < ix.count; q += 3) { const a = ix.getX(q), b = ix.getX(q + 1), c = ix.getX(q + 2); if (!(x.sh[a] > RF_FLESH.SH0 && x.sh[b] > RF_FLESH.SH0 && x.sh[c] > RF_FLESH.SH0)) continue;
    const T3 = [a, b, c].map(i => toF(x.P[i * 3], x.P[i * 3 + 1], x.P[i * 3 + 2])); TRI.push(T3); T3.forEach(p => { lo[0] = Math.min(lo[0], p[0]); lo[1] = Math.min(lo[1], p[1]); hi[0] = Math.max(hi[0], p[0]); hi[1] = Math.max(hi[1], p[1]); top = Math.max(top, p[2]); }); } });
  if (TRI.length < 20 || top < 2 * h) return rfFleshNo(j, 'too few skin triangles / too flat');
  const ox = lo[0] - h, oy = lo[1] - h, NX = Math.ceil((hi[0] - lo[0]) / h) + 3, NY = Math.ceil((hi[1] - lo[1]) / h) + 3, NZ = Math.ceil(top / h) + 2;
  if (NX * NY * NZ > 4e5) return rfFleshNo(j, 'cage too big');
  // per column (cube centre x, y): every height where the skin crosses it; inside = an odd number of crossings above
  const cross = new Array(NX * NY); TRI.forEach(T3 => { const [A0, B0, C0] = T3, mnx = Math.min(A0[0], B0[0], C0[0]), mxx = Math.max(A0[0], B0[0], C0[0]), mny = Math.min(A0[1], B0[1], C0[1]), mxy = Math.max(A0[1], B0[1], C0[1]);
    const d = (B0[0] - A0[0]) * (C0[1] - A0[1]) - (C0[0] - A0[0]) * (B0[1] - A0[1]); if (Math.abs(d) < 1e-14) return;
    for (let ix = Math.max(0, Math.floor((mnx - ox) / h - .5)); ix <= Math.min(NX - 1, Math.ceil((mxx - ox) / h - .5)); ix++) for (let iy = Math.max(0, Math.floor((mny - oy) / h - .5)); iy <= Math.min(NY - 1, Math.ceil((mxy - oy) / h - .5)); iy++) {
      const px = ox + (ix + .5) * h, py = oy + (iy + .5) * h, l1 = ((B0[0] - px) * (C0[1] - py) - (C0[0] - px) * (B0[1] - py)) / d, l2 = ((C0[0] - px) * (A0[1] - py) - (A0[0] - px) * (C0[1] - py)) / d, l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue; (cross[ix * NY + iy] = cross[ix * NY + iy] || []).push(l1 * A0[2] + l2 * B0[2] + l3 * C0[2]); } });
  // cubes: layer kz = -1 is the floor (inside the chest, just behind the plane), then up to the skin; plus every cube a point of the part sits in
  const cid = (ix, iy, kz) => (ix * NY + iy) * (NZ + 1) + kz + 1, inC = new Uint8Array(NX * NY * (NZ + 1));
  for (let ix = 0; ix < NX; ix++) for (let iy = 0; iy < NY; iy++) { const L = cross[ix * NY + iy]; if (!L) continue; L.sort((p, q) => p - q);
    for (let kz = -1; kz < NZ; kz++) { const cz = (kz + .5) * h; let above = 0; for (const z of L) if (z > cz) above++; if (above & 1) inC[cid(ix, iy, kz)] = 1; } }
  B.forEach(x => { for (let i = 0; i < x.n; i++) if (x.sh[i] > RF_FLESH.SH0) { const f = toF(x.P[i * 3], x.P[i * 3 + 1], x.P[i * 3 + 2]), ix = Math.floor((f[0] - ox) / h), iy = Math.floor((f[1] - oy) / h), kz = Math.max(-1, Math.floor(f[2] / h));
    if (ix >= 0 && ix < NX && iy >= 0 && iy < NY && kz < NZ) inC[cid(ix, iy, kz)] = 1; } });
  // a column that is in must reach down to the floor (no cube floating over the ribs without a base under it... except an overhang, which has air under it: kept)
  // particles = the corners of the cubes that are in
  const pid = new Map(), X = [], kzOf = [], cubes = []; const corner = (ix, iy, kz) => { const k = (ix * (NY + 1) + iy) * (NZ + 2) + kz + 1; let p = pid.get(k); if (p == null) { p = X.length / 3; pid.set(k, p);
      const fx = ox + ix * h, fy = oy + iy * h, fz = kz * h; X.push(p0.x + fx * uL.x + fy * vU.x + fz * nO.x, p0.y + fx * uL.y + fy * vU.y + fz * nO.y, p0.z + fx * uL.z + fy * vU.z + fz * nO.z); kzOf.push(kz); } return p; };
  for (let ix = 0; ix < NX; ix++) for (let iy = 0; iy < NY; iy++) for (let kz = -1; kz < NZ; kz++) if (inC[cid(ix, iy, kz)]) { const c8 = []; for (let b = 0; b < 8; b++) c8.push(corner(ix + (b & 1), iy + (b >> 1 & 1), kz + (b >> 2 & 1))); cubes.push({ix, iy, kz, c8}); }
  const np = X.length / 3; if (np < 20) return rfFleshNo(j, 'too few cage points');
  const cubeAt = new Map(); cubes.forEach((c, i) => cubeAt.set(cid(c.ix, c.iy, c.kz), i));
  const tets = []; cubes.forEach(c => RF_KUHN.forEach(k => tets.push(c.c8[k[0]], c.c8[k[1]], c.c8[k[2]], c.c8[k[3]])));
  const nt = tets.length / 4, pin = new Uint8Array(np), base = new Uint8Array(np); for (let p = 0; p < np; p++) { if (kzOf[p] <= -1) pin[p] = 1; else if (kzOf[p] === 0) base[p] = 1; }
  // skin = corners on the outside of the cage (a cube round them is out), from the base up
  const surf = new Uint8Array(np); cubes.forEach(c => { for (let b = 0; b < 8; b++) { const ix = c.ix + (b & 1), iy = c.iy + (b >> 1 & 1), kz = c.kz + (b >> 2 & 1), p = c.c8[b]; if (surf[p] || kz < 0) continue;   // the base's own edge too: the skin goes on onto the chest there
    for (let q = 0; q < 8 && !surf[p]; q++) { const jx = ix - (q & 1), jy = iy - (q >> 1 & 1), jz = kz - (q >> 2 & 1); if (jx < 0 || jy < 0 || jz < -1 || jx >= NX || jy >= NY || jz >= NZ || !inC[cid(jx, jy, jz)]) surf[p] = 1; } } });
  // edges (unique) and their kind: 0 filling, 1 skin, 2 the floor's loose layer (to a held point)
  const EK = new Map(); for (let q = 0; q < tets.length; q += 4) for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) { const i = tets[q + a], k = tets[q + b], key = i < k ? i * np + k : k * np + i; if (EK.has(key)) continue;
    EK.set(key, [Math.min(i, k), Math.max(i, k), pin[i] || pin[k] ? 2 : surf[i] && surf[k] ? 1 : 0]); }
  const E = [...EK.values()], ne = E.length, Ei = new Int32Array(ne * 2), Et = new Uint8Array(ne); E.forEach((e, q) => { Ei[q * 2] = e[0]; Ei[q * 2 + 1] = e[1]; Et[q] = e[2]; });
  const Ti = Int32Array.from(tets);
  // mass: the volume of each tetrahedron (980 kg / m^3, bind units are metres) shared by its 4 corners
  const Xr = Float64Array.from(X), mass = new Float64Array(np), tv = (P, q) => { const a = Ti[q] * 3, b = Ti[q + 1] * 3, c = Ti[q + 2] * 3, d = Ti[q + 3] * 3;
    const x1 = P[b] - P[a], y1 = P[b + 1] - P[a + 1], z1 = P[b + 2] - P[a + 2], x2 = P[c] - P[a], y2 = P[c + 1] - P[a + 1], z2 = P[c + 2] - P[a + 2], x3 = P[d] - P[a], y3 = P[d + 1] - P[a + 1], z3 = P[d + 2] - P[a + 2];
    return (x1 * (y2 * z3 - z2 * y3) - y1 * (x2 * z3 - z2 * x3) + z1 * (x2 * y3 - y2 * x3)) / 6; };
  for (let q = 0; q < Ti.length; q += 4) { const m4 = Math.abs(tv(Xr, q)) * RF_FLESH.RHO * cfg.mass / 4; for (let a = 0; a < 4; a++) mass[Ti[q + a]] += m4; }
  // the cage is a little bigger than the breast (whole cells): its moving mass is set to the real volume, the skin's own (above the chest plane)
  let vol = 0; cross.forEach(L => { if (!L) return; for (let k = L.length - 1; k >= 0; k -= 2) { const t = L[k], b = k > 0 ? Math.max(0, L[k - 1]) : 0; if (t > b) vol += t - b; } }); vol *= h * h;
  { let mf = 0; for (let p = 0; p < np; p++) if (!pin[p]) mf += mass[p]; const k = mf > 0 && vol > 0 ? vol * RF_FLESH.RHO * cfg.mass / mf : 1; for (let p = 0; p < np; p++) mass[p] *= k; }
  const winv = new Float64Array(np); for (let p = 0; p < np; p++) winv[p] = pin[p] ? 0 : 1 / Math.max(1e-6, mass[p]);
  // ring hold per base point: by side (inner / fold / outer / top) and more toward the edge of the footprint
  const fc = [0, 0]; let fn = 0; for (let p = 0; p < np; p++) if (base[p]) { const f = toF(Xr[p * 3], Xr[p * 3 + 1], Xr[p * 3 + 2]); fc[0] += f[0]; fc[1] += f[1]; fn++; } fc[0] /= fn || 1; fc[1] /= fn || 1;
  const medS = p0.x > 0 ? -1 : 1, medU = medS * uL.x, medV = medS * vU.x, ml = Math.hypot(medU, medV) || 1, mu = medU / ml, mv = medV / ml;   // toward the body's middle, in the frame
  let rmax = 0; const rr = new Float64Array(np); for (let p = 0; p < np; p++) if (base[p]) { const f = toF(Xr[p * 3], Xr[p * 3 + 1], Xr[p * 3 + 2]); rr[p] = Math.hypot(f[0] - fc[0], f[1] - fc[1]); rmax = Math.max(rmax, rr[p]); }
  const hold = new Float64Array(np); for (let p = 0; p < np; p++) if (base[p]) { const f = toF(Xr[p * 3], Xr[p * 3 + 1], Xr[p * 3 + 2]), dx = f[0] - fc[0], dy = f[1] - fc[1], l = Math.hypot(dx, dy) || 1, ex = dx / l, ey = dy / l;
    const S = [[mu, mv, cfg.med], [-mu, -mv, cfg.lat], [0, -1, cfg.inf], [0, 1, cfg.sup]]; let a = 0, w = 0; S.forEach(s => { const c = Math.max(0, ex * s[0] + ey * s[1]); a += c * c * s[2]; w += c * c; });
    hold[p] = (w > 0 ? a / w : .5) * rfFleshSm(.35, 1, rr[p] / (rmax || 1)); }
  // the hold as a stiffness: a decade per RF_FLESH.HOLD_DEC-th of the setting, so a loose side (outer 0.3) lets the base slide
  // centimetres over the ribs (lying back the breast falls toward the armpit) while a firm one (inner 0.9) barely moves
  const hk = new Float64Array(np); for (let p = 0; p < np; p++) if (hold[p] > 0) hk[p] = Math.pow(10, RF_FLESH.HOLD_DEC * (hold[p] - 1));
  // material: edge stiffness from the tissues' moduli (N/m ~ E x size), the skin as a membrane (E x thickness), stiff past its slack
  const kF = RF_FLESH.KSF * RF_FLESH.E_FILL * h * Math.pow(10, 1.5 * (.5 - cfg.soft)), kS = RF_FLESH.KSC * RF_FLESH.E_SKIN * RF_FLESH.T_SKIN * Math.pow(10, 1.2 * (cfg.skin - .5)), kL = RF_FLESH.LSC * kF * Math.pow(10, 2 * (.5 - cfg.slide)) * .3;
  const fl = {j, A, cfg, vol, np, nt, ne, Xr, X0: Float64Array.from(Xr), mass, winv, pin, base, surf, hold, Ei, Et, Ti, L0: new Float64Array(ne), V0: new Float64Array(nt),
    aF: 1 / kF, aS: 1 / kS, aT: 1 / (kS * RF_FLESH.TIGHT), aL: 1 / kL, aV: RF_FLESH.AV, aH: 1 / (kS * RF_FLESH.TIGHT), p0b: p0.clone(), nb: nO.clone(), hk, ...rfFleshRibs(p0, nO, uL, Xr, np, pin), x: new Float64Array(np * 3), v: new Float64Array(np * 3), xp: new Float64Array(np * 3),
    on: false, K0: new THREE.Matrix4(), K1: new THREE.Matrix4(), meshes: [], ms: 0, n: 0, h, frame: {p0, uL, vU, nO, ox, oy, NX, NY, NZ}};
  fl.bi = new THREE.Matrix4().copy(B[0].m.skeleton.boneInverses[B[0].ai]);   // bind -> the joint's own frame
  rfFleshRest(fl); rfFleshEmbed(fl, M, toF, cubeAt, cid, cubes, Ti); rfFleshEdge(fl, M); rfFleshMorph(fl, root); return fl; }
/* the base set as a SACK OF SKIN FILLED WITH FLUID FAT (Daniel 2026-12-23: "a sack of skin with the fat moving inside").
   The sack's own skin points are the simulation: skin = a membrane (each mesh edge: soft when it gathers, a little give,
   then tight past `slack`; a bending pair across each edge so it never crumples), the fat = an incompressible fluid
   (one volume for the whole sack: it flows to wherever it is pushed) whose weight presses on the skin as a pressure that
   grows with depth (rho g d, the hydrostatic law), so the part facing the ground fills round and the part above
   empties into a neck: the bulb and the teardrop come out of the physics. The fat's mass rides the skin points (its
   inertia: sway, bounce). The chest carries what lies on it (the pressure on the chest wall is not on the skin) and is
   a wall. The rim and the skirt past it are held on the body. Built unloaded (a round dome), settled under gravity */
function rfMemBuild(j, cfg, A, Bm, root, M) { const x0 = Bm[0], m = x0.m, g = m.geometry, ix0 = rfIx(g), tw = g.userData.rfBase && g.userData.rfBase.twin, n = tw ? tw.at : x0.n; if (!ix0) return rfFleshNo(j, 'base mesh has no index');
  const ix = {count: ix0.count, getX: q => { const i = ix0.getX(q); return i >= n ? tw.of[i - n] : i; }};   // a twin (texture only) is one point with its first
  // the sack (sr <= 1, its rim on the chest, held there softly by side) and the skin past it (the skirt, sr > 1): the
  // skirt lies on the body and rides the body's own skinning (rfBaseScene), so it is fixed here
  /* a body copy whose sack has settled already (the game's fighters share one geometry): its points hold the standing
     shape, so the rest shape is taken back off them and the settle is reused, never hung a second time */
  const H = g.userData.rfBase && g.userData.rfBase.hang, done = H && H.post && rfSameArr(g.attributes.position.array, H.post) ? H.d : null;
  const BD = rfBaseData(m, root), P = done ? x0.P.map((v, i) => i < n * 3 ? v - done[i] - (H.f ? H.f[i] : 0) : v) : x0.P, sh = x0.sh, np = n, SR = BD.SR, pin = new Uint8Array(np); if (!SR || SR.length !== x0.n) return rfFleshNo(j, 'base mesh rings missing');
  let srM = 0, srL = 0; for (let i = 0; i < np; i++) srM = Math.max(srM, SR[i]); for (let i = 0; i < np; i++) srL = SR[i] < srM - 1e-4 ? Math.max(srL, SR[i]) : srL; for (let i = 0; i < np; i++) if (SR[i] > srL - 1e-4) pin[i] = 1;   // only the edge joined to the body and the ring beside it (free, that one slid over the edge): the skirt is free skin, so the pull runs out over all of it
  const tris = [], sack = []; for (let q = 0; q < ix.count; q += 3) { const a = ix.getX(q), b = ix.getX(q + 1), c = ix.getX(q + 2); if (pin[a] && pin[b] && pin[c]) continue; tris.push(a, b, c); if (SR[a] <= 1 + 1e-4 && SR[b] <= 1 + 1e-4 && SR[c] <= 1 + 1e-4) sack.push(a, b, c); }
  if (tris.length < 60) return rfFleshNo(j, 'base sack too small');
  // edges + the bending pair across each (the two corners facing it)
  const EM = new Map(); for (let q = 0; q < tris.length; q += 3) for (let e = 0; e < 3; e++) { const a = tris[q + e], b = tris[q + (e + 1) % 3], o = tris[q + (e + 2) % 3], k = a < b ? a * np + b : b * np + a; const r = EM.get(k); if (r) r.push(o); else EM.set(k, [Math.min(a, b), Math.max(a, b), o]); }
  const E = [], BP = []; EM.forEach(r => { if (pin[r[0]] && pin[r[1]]) return; E.push(r[0], r[1]); if (r.length > 3 && !(pin[r[2]] && pin[r[3]])) BP.push(r[2], r[3]); });
  const Ei = Int32Array.from(E), Bi = Int32Array.from(BP), ne = Ei.length / 2, nbp = Bi.length / 2, Xr = Float64Array.from(P.subarray(0, np * 3));
  const len = (I, q) => { const a = I[q * 2] * 3, b = I[q * 2 + 1] * 3; return Math.hypot(Xr[a] - Xr[b], Xr[a + 1] - Xr[b + 1], Xr[a + 2] - Xr[b + 2]); };
  const L0 = new Float64Array(ne), LB = new Float64Array(nbp); for (let q = 0; q < ne; q++) L0[q] = len(Ei, q); for (let q = 0; q < nbp; q++) LB[q] = len(Bi, q);
  // a membrane's edge stiffness goes with the skin area it spans over its length squared (a short edge between long
  // ones, round the nipple, is stiff): per edge, the area of its two triangles / L^2, 1 for an even mesh
  const ek = new Float64Array(ne), EI = new Map(); for (let q = 0; q < ne; q++) EI.set(Ei[q * 2] * np + Ei[q * 2 + 1], q);
  for (let q = 0; q < tris.length; q += 3) { const a = tris[q] * 3, b = tris[q + 1] * 3, c = tris[q + 2] * 3, ux = Xr[b] - Xr[a], uy = Xr[b + 1] - Xr[a + 1], uz = Xr[b + 2] - Xr[a + 2], vx = Xr[c] - Xr[a], vy = Xr[c + 1] - Xr[a + 1], vz = Xr[c + 2] - Xr[a + 2];
    const A3 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; for (let e = 0; e < 3; e++) { const i = tris[q + e], k = tris[q + (e + 1) % 3], r = EI.get(Math.min(i, k) * np + Math.max(i, k)); if (r != null) ek[r] += A3; } }
  for (let q = 0; q < ne; q++) ek[q] = Math.max(.05, ek[q] / (L0[q] * L0[q]) / .866);
  // the upper slope's skin is the tautest (thin, stretched over the top: it flows straight from the chest, never bunches),
  // so its pre-stretch grows toward the top (MEM_PRE_UP more at the top of the footprint)
  { let ylo = 1e9, yhi = -1e9; for (let i = 0; i < np; i++) if (!pin[i]) { ylo = Math.min(ylo, Xr[i * 3 + 1]); yhi = Math.max(yhi, Xr[i * 3 + 1]); } const ym = .5 * (ylo + yhi), yr = Math.max(1e-6, yhi - ym);
    const pre = (a, b) => RF_FLESH.MEM_PRE + (RF_FLESH.MEM_PRE_UP || 0) * Math.max(0, Math.min(1, (.5 * (Xr[a * 3 + 1] + Xr[b * 3 + 1]) - ym) / yr));
    for (let q = 0; q < ne; q++) L0[q] *= 1 - pre(Ei[q * 2], Ei[q * 2 + 1]); for (let q = 0; q < nbp; q++) LB[q] *= 1 - pre(Bi[q * 2], Bi[q * 2 + 1]); }   // living skin is pre-stretched (it springs back when cut): the sack is taut all round, the fat under a little pressure
  // the chest: the plane through the held rim, facing out like the sack
  const p0 = new THREE.Vector3(), nO = new THREE.Vector3(); let rn = 0; for (let i = 0; i < np; i++) if (Math.abs(SR[i] - 1) < 1e-4) { p0.x += P[i * 3]; p0.y += P[i * 3 + 1]; p0.z += P[i * 3 + 2]; rn++; } if (rn < 8) return rfFleshNo(j, 'base rim not found'); p0.divideScalar(rn);
  { const Na = g.attributes.normal, bm = new THREE.Matrix3().setFromMatrix4(m.bindMatrix), t = new THREE.Vector3(); for (let i = 0; i < np; i++) if (SR[i] < 1) nO.addScaledVector(t.fromBufferAttribute(Na, i).applyMatrix3(bm).normalize(), 1 - SR[i]); nO.normalize(); }
  // mass: the fat's real volume over the skin points by their area
  const T3 = Int32Array.from(sack), nt = T3.length / 3, ar = new Float64Array(np); let vol = 0;
  for (let q = 0; q < nt; q++) { const a = T3[q * 3] * 3, b = T3[q * 3 + 1] * 3, c = T3[q * 3 + 2] * 3, ux = Xr[b] - Xr[a], uy = Xr[b + 1] - Xr[a + 1], uz = Xr[b + 2] - Xr[a + 2], vx = Xr[c] - Xr[a], vy = Xr[c + 1] - Xr[a + 1], vz = Xr[c + 2] - Xr[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, A2 = Math.hypot(cx, cy, cz) / 6; for (let k = 0; k < 3; k++) ar[T3[q * 3 + k]] += A2;
    vol += ((Xr[a] - p0.x) * cx + (Xr[a + 1] - p0.y) * cy + (Xr[a + 2] - p0.z) * cz) / 6; }
  vol = Math.abs(vol); let at = 0; for (let i = 0; i < np; i++) if (!pin[i]) at += ar[i];
  // the skirt's own mass: skin + the thin fat on the chest (about 1 cm of it)
  const ak = new Float64Array(np); for (let q = 0; q < tris.length; q += 3) { const a = tris[q] * 3, b = tris[q + 1] * 3, c = tris[q + 2] * 3, A2 = Math.hypot((Xr[b + 1] - Xr[a + 1]) * (Xr[c + 2] - Xr[a + 2]) - (Xr[b + 2] - Xr[a + 2]) * (Xr[c + 1] - Xr[a + 1]), (Xr[b + 2] - Xr[a + 2]) * (Xr[c] - Xr[a]) - (Xr[b] - Xr[a]) * (Xr[c + 2] - Xr[a + 2]), (Xr[b] - Xr[a]) * (Xr[c + 1] - Xr[a + 1]) - (Xr[b + 1] - Xr[a + 1]) * (Xr[c] - Xr[a])) / 6; for (let k = 0; k < 3; k++) ak[tris[q + k]] += A2; }
  const mass = new Float64Array(np), winv = new Float64Array(np); for (let i = 0; i < np; i++) { mass[i] = pin[i] ? 0 : vol * RF_FLESH.RHO * cfg.mass * ar[i] / at + ak[i] * .01 * RF_FLESH.RHO; }
  { let mm = 0, mc = 0; for (let i = 0; i < np; i++) if (!pin[i]) { mm += mass[i]; mc++; } mm /= mc || 1; for (let i = 0; i < np; i++) { if (!pin[i]) mass[i] = Math.max(mass[i], .5 * mm); winv[i] = pin[i] ? 0 : 1 / Math.max(1e-7, mass[i]); } }   // no point lighter than half the average (the tiny triangles round the nipple would whip)
  // hold on the chest: none inside the sack; on the rim by side (the fold and the middle firm, the outer side loose,
  // BREAST_PHYSICS 2.3) and firmer outward over the skirt
  const hk = new Float64Array(np); { let cu = 0, cv = 0, cn = 0; for (let i = 0; i < np; i++) if (SR[i] < .5) { cu += Xr[i * 3]; cv += Xr[i * 3 + 1]; cn++; } cu /= cn || 1; cv /= cn || 1;
    const med = p0.x > 0 ? -1 : 1; for (let i = 0; i < np; i++) { if (SR[i] < 1 - 1e-4 || pin[i]) continue; const dx = Xr[i * 3] - cu, dy = Xr[i * 3 + 1] - cv, l = Math.hypot(dx, dy) || 1, ex = dx / l * med, ey = dy / l;
      const S = [[1, 0, cfg.med], [-1, 0, cfg.lat], [0, -1, cfg.inf], [0, 1, cfg.sup]]; let a = 0, w = 0; S.forEach(q => { const c = Math.max(0, ex * q[0] + ey * q[1]); a += c * c * q[2]; w += c * c; });
      const t = Math.min(1, (SR[i] - 1) / Math.max(1e-4, srM - 1) * (1.4 + RF_FLESH.MEM_FOLD * rfFleshSm(.3, .9, -dy / l))); hk[i] = Math.pow(10, RF_FLESH.HOLD_DEC * ((w > 0 ? a / w : .5) - 1) * (1 - t)) * (.15 + .85 * t * t); } }
  const kS = RF_FLESH.MEM_KS * Math.pow(10, 1.2 * (cfg.skin - .5));
  const Ti = new Int32Array(np * 4); for (let i = 0; i < np; i++) Ti.fill(i, i * 4, i * 4 + 4);
  const fl = {j, A, cfg, vol, np, nt, ne, Xr, X0: Float64Array.from(Xr), mass, winv, pin, base: new Uint8Array(np), surf: new Uint8Array(np).fill(1), hk, aH: 1 / (kS * RF_FLESH.MEM_HOLD), Ei, Et: new Uint8Array(ne), Ti, L0, ek, LB, Bi, nbp, T3, V0: vol,
    aS: 1 / kS, aT: 1 / (kS * RF_FLESH.TIGHT), aC: RF_FLESH.MEM_PUSH / kS, aB: 1 / (kS * RF_FLESH.MEM_BEND), p0b: p0.clone(), nb: nO.clone(), rR: 0, mem: 1,
    x: new Float64Array(np * 3), v: new Float64Array(np * 3), xp: new Float64Array(np * 3), gV: new Float64Array(np * 3), on: false, K0: new THREE.Matrix4(), K1: new THREE.Matrix4(), meshes: [], ms: 0, n: 0, pre: 1};
  if (RF_FLESH.MEM_BODY > 0) { const n = RF_FLESH.MEM_SECT, o = fl.p0b, N = fl.nb, U = new THREE.Vector3(0, 1, 0).addScaledVector(N, -N.y).normalize(), W = new THREE.Vector3().crossVectors(N, U), Tq = fl.T3;
    fl.secN = n; fl.sec = new Float32Array(nt * n); fl.secV0 = new Float64Array(n); for (let q = 0; q < nt; q++) { let mx = 0, my = 0, mz = 0; for (let k = 0; k < 3; k++) { const i = Tq[q * 3 + k] * 3; mx += Xr[i] / 3; my += Xr[i + 1] / 3; mz += Xr[i + 2] / 3; }
      const du = (mx - o.x) * U.x + (my - o.y) * U.y + (mz - o.z) * U.z, dw = (mx - o.x) * W.x + (my - o.y) * W.y + (mz - o.z) * W.z; const th = Math.atan2(dw, du), rq = Math.min(1, (SR[Tq[q * 3]] + SR[Tq[q * 3 + 1]] + SR[Tq[q * 3 + 2]]) / 3); for (let k = 0; k < n; k++) fl.sec[q * n + k] = rq * rq * Math.pow(Math.max(0, Math.cos(th - 2 * Math.PI * k / n)), RF_FLESH.MEM_SECT_P);   // the middle (where every sector meets) is the whole sack's
      const a = Tq[q * 3] * 3, b = Tq[q * 3 + 1] * 3, c = Tq[q * 3 + 2] * 3, ax = Xr[a] - o.x, ay = Xr[a + 1] - o.y, az = Xr[a + 2] - o.z, bx = Xr[b] - o.x, by = Xr[b + 1] - o.y, bz = Xr[b + 2] - o.z, qx = Xr[c] - o.x, qy = Xr[c + 1] - o.y, qz = Xr[c + 2] - o.z;
      const vq = (ax * (by * qz - bz * qy) + ay * (bz * qx - bx * qz) + az * (bx * qy - by * qx)) / 6; for (let k = 0; k < n; k++) fl.secV0[k] += fl.sec[q * n + k] * vq; } }   // the sectors round the base (MEM_BODY)
  fl.fz = new Float64Array(np); { const Bd = BD.body; if (Bd) for (let i = 0; i < np; i++) { const fx = Math.max(0, Math.min(Bd.NX - 1.001, (Xr[i * 3] - Bd.x0) / Bd.c - .5)), fy = Math.max(0, Math.min(Bd.NX - 1.001, (Xr[i * 3 + 1] - Bd.yb) / Bd.c - .5)), ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, k0 = ix * Bd.NX + iy, Zb = Bd.Z;
      const zb = (1 - tx) * (1 - ty) * Zb[k0] + tx * (1 - ty) * Zb[k0 + Bd.NX] + (1 - tx) * ty * Zb[k0 + 1] + tx * ty * Zb[k0 + Bd.NX + 1] + RF_FLESH.MEM_GAP; fl.fz[i] = Math.min(0, Xr[i * 3 + 2] - zb); } }   // a point laid closer than that (the rim) may stay where it was laid
  fl.fw = new Float64Array(np); for (let i = 0; i < np; i++) fl.fw[i] = Math.min(0, (Xr[i * 3] - p0.x) * nO.x + (Xr[i * 3 + 1] - p0.y) * nO.y + (Xr[i * 3 + 2] - p0.z) * nO.z);   // the chest is curved: near the rim the skin sits behind the plane, never further back than it was
  // long-range tethers (Kim 2012): each sack point may not get further from the held rim than its distance over the
  // skin (as laid) x (1 + slack x MEM_LRA). A chain of 20 skin edges cannot pass a fast jolt (a landing, a sprint) on in
  // a few passes; the tether caps the stretch in one, so the sack never balloons out in motion
  { const adj = Array.from({length: np}, () => []); for (let q = 0; q < ne; q++) { const a = Ei[q * 2], b = Ei[q * 2 + 1], l = L0[q] / (1 - RF_FLESH.MEM_PRE); adj[a].push(b, l); adj[b].push(a, l); }
    const dist = new Float64Array(np).fill(Infinity), src = new Int32Array(np).fill(-1), H = [];   // multi-source Dijkstra from the rim (binary heap of [d, p])
    const push = (d, p) => { H.push([d, p]); let i = H.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (H[j][0] <= H[i][0]) break; [H[i], H[j]] = [H[j], H[i]]; i = j; } };
    const pop = () => { const t = H[0], e = H.pop(); if (H.length) { H[0] = e; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let k = i; if (l < H.length && H[l][0] < H[k][0]) k = l; if (r < H.length && H[r][0] < H[k][0]) k = r; if (k === i) break; [H[i], H[k]] = [H[k], H[i]]; i = k; } } return t; };
    for (let i = 0; i < np; i++) if (pin[i]) { dist[i] = 0; src[i] = i; push(0, i); }
    while (H.length) { const [d, p] = pop(); if (d > dist[p]) continue; const A2 = adj[p]; for (let k = 0; k < A2.length; k += 2) { const q = A2[k], nd = d + A2[k + 1]; if (nd < dist[q]) { dist[q] = nd; src[q] = src[p]; push(nd, q); } } }
    fl.lra = src; fl.lrd = Float64Array.from(dist, d => isFinite(d) ? d : 0); }
  fl.body = BD.body || null; fl.Ki = new THREE.Matrix4();   // the body's own front skin (a depth map, bind = rest space): the wall the sack lies on
  fl.bi = new THREE.Matrix4().copy(m.skeleton.boneInverses[x0.ai]);
  const idx = [], tq = []; for (let i = 0; i < x0.n; i++) { const q = i < np ? i : tw.of[i - np]; if (!pin[q]) { idx.push(i); tq.push(q); } }
  fl.meshes.push({m, g, idx: Int32Array.from(idx), tq: Int32Array.from(tq), bw: Float32Array.from(idx.flatMap(() => [1, 0, 0, 0])), fade: new Float32Array(idx.length).fill(1), Q: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(m.bindMatrix).invert())}); fl.n = idx.length;
  fl.done = done; if (done) rfMemSettle(fl); rfMemCloth(fl, M || [], BD.under && BD.under.host); if (!done) rfMemSettle(fl);   /* clothes bound to the sack as laid, then hung with it */ rfFleshMorph(fl, root); return fl; }
/* clothes over a base set (Daniel 2026-12-24, Character Studio tops on a body with the base set): a top is laid over
   the breast as it is laid on the chest (char3d.js c3dOverBase), but the sack then hangs into its standing shape and
   moves on its own, so the breast came out under the top. Every cloth point lying on the sack now moves with the sack
   points nearest it (up to RF_MEM_CLOTH.K within R, eased out from R0 to nothing at R): with the hang (rfMemSettle) and
   live, through the same shape key as the skin */
const RF_MEM_CLOTH = {K: 4, R: .08, R0: .05, CELL: .03};   // m: a low-poly top lies up to ~8 cm off the breast between its points
function rfMemCloth(fl, M, host) { const Xr = fl.Xr, np = fl.np, C = RF_MEM_CLOTH, G = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, f = v => Math.floor(v / C.CELL);
  for (let p = 0; p < np; p++) { if (fl.pin[p]) continue; const k = key(f(Xr[p * 3]), f(Xr[p * 3 + 1]), f(Xr[p * 3 + 2])); let l = G.get(k); if (!l) G.set(k, l = []); l.push(p); }
  const reach = Math.ceil(C.R / C.CELL);
  const seen = new Set([fl.meshes[0].g]);   // one entry per geometry (a mesh's ink outline shares it); never a breast or the body under it
  M.forEach(x => { const g = x.m.geometry; if (x.body || x.m.userData.rfBaseMesh || g.userData.rfBase || seen.has(g) || host && (x.m === host || g === host.geometry || x.m.name === host.name)) return; seen.add(g); const idx = [], tq = [], bw = [], fade = [], rws = [];
    for (let i = 0; i < x.n; i++) { if (x.rw[i] < RF_FLESH.RW0) continue; const px = x.P[i * 3], py = x.P[i * 3 + 1], pz = x.P[i * 3 + 2], cx = f(px), cy = f(py), cz = f(pz), best = [];
      for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (let c = -reach; c <= reach; c++) { const l = G.get(key(cx + a, cy + b, cz + c)); if (!l) continue;
        for (const p of l) { const d = Math.hypot(Xr[p * 3] - px, Xr[p * 3 + 1] - py, Xr[p * 3 + 2] - pz); if (d >= C.R) continue; if (best.length < C.K || d < best[best.length - 1][0]) { best.push([d, p]); best.sort((u, v) => u[0] - v[0]); if (best.length > C.K) best.pop(); } } }
      if (!best.length) continue; const fd = (1 - rfFleshSm(C.R0, C.R, best[0][0])) * rfFleshSm(RF_FLESH.RW0, RF_FLESH.RW1, x.rw[i]); if (fd <= 0) continue;
      let ws = 0; const w = best.map(([d]) => { const q = 1 / Math.max(1e-4, d); ws += q; return q; });
      best.forEach(([, p], k) => { idx.push(i); tq.push(p); bw.push(w[k] / ws, 0, 0, 0); fade.push(fd); rws.push(x.rw[i]); }); }
    if (!idx.length) return; fl.meshes.push({m: x.m, g: x.m.geometry, cloth: 1, idx: Int32Array.from(idx), tq: Int32Array.from(tq), bw: Float32Array.from(bw), fade: Float32Array.from(fade), rw: Float32Array.from(rws),
      Q: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(x.m.bindMatrix).invert())}); fl.n += idx.length; }); }
/* one substep of the sack (world space; T0 / T1 / f / dmp / sc / wall as rfFleshStep) */
function rfMemStep(fl, dt, g, T0, T1, f, dmp, sc, wall) { const np = fl.np, x = fl.x, v = fl.v, xp = fl.xp, w = fl.winv, s = sc || 1, s3 = s * s * s, h2 = dt * dt, T = fl.T3, nt = fl.nt, gV = fl.gV, rho = RF_FLESH.RHO * fl.cfg.mass;
  const tg = (p, c) => T1 ? T0[p * 3 + c] + (T1[p * 3 + c] - T0[p * 3 + c]) * f : fl.Xr[p * 3 + c];
  // the fat's pressure on the skin: rho g . (x - c) per triangle (c = the sack's middle; the even part is the volume's job)
  let cx = 0, cy = 0, cz = 0, cn = 0; for (let p = 0; p < np; p++) if (!fl.pin[p]) { cx += x[p * 3]; cy += x[p * 3 + 1]; cz += x[p * 3 + 2]; cn++; } cx /= cn; cy /= cn; cz /= cn;
  gV.fill(0); for (let q = 0; q < nt; q++) { const a = T[q * 3] * 3, b = T[q * 3 + 1] * 3, c = T[q * 3 + 2] * 3, ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;   // = 2 x area x outward normal
    const mx = (x[a] + x[b] + x[c]) / 3 - cx, my = (x[a + 1] + x[b + 1] + x[c + 1]) / 3 - cy, mz = (x[a + 2] + x[b + 2] + x[c + 2]) / 3 - cz, pr = rho * (g[0] * mx + g[1] * my + g[2] * mz) / 6;
    for (let k = 0; k < 3; k++) { const i = T[q * 3 + k] * 3; gV[i] += pr * nx; gV[i + 1] += pr * ny; gV[i + 2] += pr * nz; } }
  for (let p = 0; p < np; p++) { const i = p * 3; xp[i] = x[i]; xp[i + 1] = x[i + 1]; xp[i + 2] = x[i + 2]; if (fl.pin[p]) { x[i] = tg(p, 0); x[i + 1] = tg(p, 1); x[i + 2] = tg(p, 2); continue; }
    v[i] += gV[i] * w[p] * dt; v[i + 1] += gV[i + 1] * w[p] * dt; v[i + 2] += gV[i + 2] * w[p] * dt; x[i] += v[i] * dt; x[i + 1] += v[i + 1] * dt; x[i + 2] += v[i + 2] * dt; }
  const E = fl.Ei, L0 = fl.L0, sl = (1 + fl.cfg.slack) / (1 - RF_FLESH.MEM_PRE) - 1, WR = RF_FLESH.WRINKLE;   // tight once stretched `slack` past its laid length
  for (let it = 0; it < RF_FLESH.MEM_IT; it++) {
  // the skin: gathers easily (wrinkles) down to WRINKLE, gives up to its slack, then tight
  for (let q = 0; q < fl.ne; q++) { const a = E[q * 2], b = E[q * 2 + 1], wa = w[a], wb = w[b], ws = wa + wb; if (ws <= 0) continue; const ia = a * 3, ib = b * 3;
    const dx = x[ia] - x[ib], dy = x[ia + 1] - x[ib + 1], dz = x[ia + 2] - x[ib + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-12) continue; const L = L0[q] * s; let C, al;
    if (l > L * (1 + sl)) { C = l - L * (1 + sl); al = fl.aT; } else if (l > L) { C = l - L; al = fl.aS; } else if (l > L * (1 - WR)) { C = l - L; al = fl.aC; } else { C = l - L * (1 - WR); al = fl.aS; }
    const dl = -C / (ws + al / fl.ek[q] / s / h2), nx = dx / l, ny = dy / l, nz = dz / l; x[ia] += wa * dl * nx; x[ia + 1] += wa * dl * ny; x[ia + 2] += wa * dl * nz; x[ib] -= wb * dl * nx; x[ib + 1] -= wb * dl * ny; x[ib + 2] -= wb * dl * nz; }
  // bending (a pair across each edge keeps its distance, softly)
  const Bi = fl.Bi, LB = fl.LB; for (let q = 0; q < fl.nbp; q++) { const a = Bi[q * 2], b = Bi[q * 2 + 1], wa = w[a], wb = w[b], ws = wa + wb; if (ws <= 0) continue; const ia = a * 3, ib = b * 3;
    const dx = x[ia] - x[ib], dy = x[ia + 1] - x[ib + 1], dz = x[ia + 2] - x[ib + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-12) continue; const C = l - LB[q] * s;
    const dl = -C / (ws + fl.aB / s / h2), nx = dx / l, ny = dy / l, nz = dz / l; x[ia] += wa * dl * nx; x[ia + 1] += wa * dl * ny; x[ia + 2] += wa * dl * nz; x[ib] -= wb * dl * nx; x[ib + 1] -= wb * dl * ny; x[ib + 2] -= wb * dl * nz; }
  // the fat does not compress: the sack's volume (over the chest wall's point) stays
  { const o = wall ? wall.p : fl.p0b; gV.fill(0); let V = 0; for (let q = 0; q < nt; q++) { const a = T[q * 3] * 3, b = T[q * 3 + 1] * 3, c = T[q * 3 + 2] * 3;
      const ax = x[a] - o.x, ay = x[a + 1] - o.y, az = x[a + 2] - o.z, bx = x[b] - o.x, by = x[b + 1] - o.y, bz = x[b + 2] - o.z, qx = x[c] - o.x, qy = x[c + 1] - o.y, qz = x[c + 2] - o.z;
      const bcx = by * qz - bz * qy, bcy = bz * qx - bx * qz, bcz = bx * qy - by * qx; V += (ax * bcx + ay * bcy + az * bcz) / 6;
      gV[a] += bcx / 6; gV[a + 1] += bcy / 6; gV[a + 2] += bcz / 6; gV[b] += (qy * az - qz * ay) / 6; gV[b + 1] += (qz * ax - qx * az) / 6; gV[b + 2] += (qx * ay - qy * ax) / 6; gV[c] += (ay * bz - az * by) / 6; gV[c + 1] += (az * bx - ax * bz) / 6; gV[c + 2] += (ax * by - ay * bx) / 6; }
    let den = 0; for (let p = 0; p < np; p++) { const i = p * 3; den += w[p] * (gV[i] * gV[i] + gV[i + 1] * gV[i + 1] + gV[i + 2] * gV[i + 2]); }
    if (den > 1e-30) { const V0 = fl.V0 * s3 * Math.sign(V || 1), dl = -(V - V0) / (den + RF_FLESH.AV / s3 / h2); for (let p = 0; p < np; p++) { const i = p * 3, k = w[p] * dl; x[i] += k * gV[i]; x[i + 1] += k * gV[i + 1]; x[i + 2] += k * gV[i + 2]; } } }
  // the fat has a little body (bound in its fibrous web, ~.25 kPa): it flows to whatever faces the ground but never drains
  // a part of the sack, so each sector round the base keeps at least MEM_BODY of the fat it was laid with. Pure fluid laid
  // the whole upper slope flat on the chest and its lift-off line showed (an arc standing, a wrinkle when it moved)
  if (fl.sec) { const o = wall ? wall.p : fl.p0b, S = fl.sec, n = fl.secN, Vs = fl.secV || (fl.secV = new Float64Array(n)); Vs.fill(0);
    const vol = (q) => { const a = T[q * 3] * 3, b = T[q * 3 + 1] * 3, c = T[q * 3 + 2] * 3, ax = x[a] - o.x, ay = x[a + 1] - o.y, az = x[a + 2] - o.z, bx = x[b] - o.x, by = x[b + 1] - o.y, bz = x[b + 2] - o.z, qx = x[c] - o.x, qy = x[c + 1] - o.y, qz = x[c + 2] - o.z;
      return (ax * (by * qz - bz * qy) + ay * (bz * qx - bx * qz) + az * (bx * qy - by * qx)) / 6; };
    for (let q = 0; q < nt; q++) { const vq = vol(q); for (let k = 0; k < n; k++) Vs[k] += S[q * n + k] * vq; }
    for (let k = 0; k < n; k++) { const V0 = fl.secV0[k] * RF_FLESH.MEM_BODY * s3; if (!(Math.abs(Vs[k]) < Math.abs(V0))) continue; gV.fill(0);
      for (let q = 0; q < nt; q++) { const wk = S[q * n + k] / 6; if (!(wk > 0)) continue; const a = T[q * 3] * 3, b = T[q * 3 + 1] * 3, c = T[q * 3 + 2] * 3, ax = x[a] - o.x, ay = x[a + 1] - o.y, az = x[a + 2] - o.z, bx = x[b] - o.x, by = x[b + 1] - o.y, bz = x[b + 2] - o.z, qx = x[c] - o.x, qy = x[c + 1] - o.y, qz = x[c + 2] - o.z;
        gV[a] += (by * qz - bz * qy) * wk; gV[a + 1] += (bz * qx - bx * qz) * wk; gV[a + 2] += (bx * qy - by * qx) * wk; gV[b] += (qy * az - qz * ay) * wk; gV[b + 1] += (qz * ax - qx * az) * wk; gV[b + 2] += (qx * ay - qy * ax) * wk; gV[c] += (ay * bz - az * by) * wk; gV[c + 1] += (az * bx - ax * bz) * wk; gV[c + 2] += (ax * by - ay * bx) * wk; }
      let den = 0; for (let p = 0; p < np; p++) { const i = p * 3; den += w[p] * (gV[i] * gV[i] + gV[i + 1] * gV[i + 1] + gV[i + 2] * gV[i + 2]); }
      if (den > 1e-30) { const dl = -(Vs[k] - V0) / (den + RF_FLESH.AV / s3 / h2); for (let p = 0; p < np; p++) { const i = p * 3, kk = w[p] * dl; x[i] += kk * gV[i]; x[i + 1] += kk * gV[i + 1]; x[i + 2] += kk * gV[i + 2]; } } } }
  }
  // the skirt and rim are held on the chest (a soft pull home), the chest is a wall
  const Bd = fl.body, K = T1 ? fl.K1.elements : null, KI = T1 ? fl.Ki.elements : null;
  const wp = wall ? wall.p : fl.p0b, wn = wall ? wall.n : fl.nb; for (let p = 0; p < np; p++) { if (fl.pin[p]) continue;
    if (fl.hk[p] > 0) { const i = p * 3, k = w[p] / (w[p] + fl.aH / fl.hk[p] / s / h2); x[i] += (tg(p, 0) - x[i]) * k; x[i + 1] += (tg(p, 1) - x[i + 1]) * k; x[i + 2] += (tg(p, 2) - x[i + 2]) * k; }   // the rim's soft hold first: the wall has the last word
    if (Bd) { const i = p * 3; let bx = x[i], by = x[i + 1], bz = x[i + 2]; if (KI) { const X = bx, Y = by, Z = bz; bx = KI[0] * X + KI[4] * Y + KI[8] * Z + KI[12]; by = KI[1] * X + KI[5] * Y + KI[9] * Z + KI[13]; bz = KI[2] * X + KI[6] * Y + KI[10] * Z + KI[14]; }
      const fx = Math.max(0, Math.min(Bd.NX - 1.001, (bx - Bd.x0) / Bd.c - .5)), fy = Math.max(0, Math.min(Bd.NX - 1.001, (by - Bd.yb) / Bd.c - .5)), ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, k0 = ix * Bd.NX + iy, Zb = Bd.Z;
      const zb = (1 - tx) * (1 - ty) * Zb[k0] + tx * (1 - ty) * Zb[k0 + Bd.NX] + (1 - tx) * ty * Zb[k0 + 1] + tx * ty * Zb[k0 + Bd.NX + 1] + RF_FLESH.MEM_GAP + fl.fz[p];
      if (bz < zb) { const d = zb - bz; if (K) { x[i] += K[8] * d; x[i + 1] += K[9] * d; x[i + 2] += K[10] * d; } else x[i + 2] += d; } }   // never into the body (its own skin, not a plane)
    if (Bd) continue; const i = p * 3, c = (x[i] - wp.x) * wn.x + (x[i + 1] - wp.y) * wn.y + (x[i + 2] - wp.z) * wn.z - fl.fw[p] * s; if (c < 0) { x[i] -= c * wn.x; x[i + 1] -= c * wn.y; x[i + 2] -= c * wn.z; } }
  // the long-range tethers (to where the body carries the rim point now)
  { const S = fl.lra, Dd = fl.lrd, f2 = (1 + fl.cfg.slack * RF_FLESH.MEM_LRA) * s; for (let p = 0; p < np; p++) { if (fl.pin[p] || !(Dd[p] > 0)) continue; const r = S[p], i = p * 3, tx = tg(r, 0), ty = tg(r, 1), tz = tg(r, 2), dx = x[i] - tx, dy = x[i + 1] - ty, dz = x[i + 2] - tz, l = Math.sqrt(dx * dx + dy * dy + dz * dz), L = Dd[p] * f2;
      if (l > L) { const k = L / l; x[i] = tx + dx * k; x[i + 1] = ty + dy * k; x[i + 2] = tz + dz * k; } } }
  const kd = Math.exp(-(.5 + 30 * fl.cfg.damp * fl.cfg.damp) * dt) * (1 - (dmp || 0));
  const vr = RF_FLESH.MEM_VREL * s; for (let p = 0; p < np; p++) { if (fl.pin[p]) continue; const i = p * 3; let r2 = 0; const vc = [0, 0, 0];
    for (let c = 0; c < 3; c++) { const vn = (x[i + c] - xp[i + c]) / dt; if (T1) vc[c] = (T1[i + c] - T0[i + c]) / (dt * (fl.sub || 1)); v[i + c] = vc[c] + (vn - vc[c]) * kd; r2 += (v[i + c] - vc[c]) * (v[i + c] - vc[c]); }
    if (r2 > vr * vr) { const k = vr / Math.sqrt(r2); for (let c = 0; c < 3; c++) v[i + c] = vc[c] + (v[i + c] - vc[c]) * k; } } }   // a clip's snap (keyed motion can jolt the chest 10 g and more) never flings the flesh faster than MEM_VREL past the body
/* the sack hangs under gravity in the bind pose until it stops; that is its standing shape (written into the mesh) */
const rfSameArr = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
/* the angle where the sack leaves the chest, rounded off (drawn shape only, the simulation keeps its own): real skin runs
   over from chest to breast in a curve, a corner there reads as a seam. Points near the rim ease toward the middle of
   their neighbours, whole at the rim, none at the cut edge and none on the breast itself; the fold under it keeps most of
   its crease (a breast rests on it). Returns the move per point (bind space) or null */
const RF_MEM_FILLET = {IT: 14, IN: .7, FOLD: .35};   // passes, how far in it starts (share of the footprint), how much of it the fold gets
function rfMemFillet(fl, SR) { const C = RF_MEM_FILLET, np = fl.np; if (!SR || !(C.IT > 0)) return null; const w = new Float32Array(np), X = Float64Array.from(fl.x), nb = Array.from({length: np}, () => []); let cx = 0, cy = 0, n = 0;
  for (let q = 0; q < fl.ne; q++) { const a = fl.Ei[q * 2], b = fl.Ei[q * 2 + 1]; nb[a].push(b); nb[b].push(a); } for (let i = 0; i < np; i++) if (Math.abs(SR[i] - 1) < 1e-4) { cx += fl.x[i * 3]; cy += fl.x[i * 3 + 1]; n++; } if (!n) return null; cx /= n; cy /= n;
  for (let i = 0; i < np; i++) { if (fl.pin[i]) continue; const dx = fl.x[i * 3] - cx, dy = fl.x[i * 3 + 1] - cy, dn = Math.max(0, -dy / (Math.hypot(dx, dy) || 1)); w[i] = rfFleshSm(C.IN, .95, SR[i]) * (1 - .8 * rfFleshSm(1.05, 1.25, SR[i])) * (1 - (1 - C.FOLD) * rfFleshSm(.5, .9, dn)); }
  for (let it = 0; it < C.IT; it++) { const Y = X.slice(); for (let i = 0; i < np; i++) { const N = nb[i]; if (!(w[i] > 0) || !N.length) continue; for (let k = 0; k < 3; k++) { let s = 0; for (const j of N) s += Y[j * 3 + k]; X[i * 3 + k] += .6 * w[i] * (s / N.length - Y[i * 3 + k]); } } }
  const o = new Float32Array(np * 3); for (let i = 0; i < np * 3; i++) o[i] = X[i] - fl.x[i]; return o; }
function rfMemSettle(fl) { if (fl.done) { const d = fl.done; for (let i = 0; i < fl.np * 3; i++) fl.x[i] = fl.Xr[i] + d[i]; fl.Xr.set(fl.x); fl.v.fill(0); fl.settle = {cm: 0, frames: 0, v: 0, reused: 1}; return; }   // settled on another copy of this body
  const np = fl.np, sub = fl.cfg.sub, dt = 1 / 60 / sub, g = [0, -RF_FLESH.G, 0]; fl.x.set(fl.Xr); fl.v.fill(0); let f = 0, vm = 0, last = null;
  for (; f < RF_FLESH.SETTLE_F; f++) { for (let s = 0; s < sub; s++) rfMemStep(fl, dt, g, null, null, 1, RF_FLESH.SETTLE_DMP, 1, null);
    if (f > 30 && f % 10 === 0) { const q = []; for (let i = 0; i < np; i++) if (!fl.pin[i]) q.push(Math.max(Math.abs(fl.v[i * 3]), Math.abs(fl.v[i * 3 + 1]), Math.abs(fl.v[i * 3 + 2]))); q.sort((a, b) => a - b); vm = q[Math.floor(.96 * (q.length - 1))]; if (vm < RF_FLESH.SETTLE_V) break; }
    if (f % 30 === 0) { if (last) { const q = []; for (let i = 0; i < np * 3; i++) q.push(Math.abs(fl.x[i] - last[i])); q.sort((a, b) => a - b); if (q[Math.floor(.98 * (q.length - 1))] < .0004) break; } last = fl.x.slice(); } }   // (a few points of the skirt may tremble on the chest by a fraction of a millimetre: they never hold the load up)
  let dm = 0; const e = fl.meshes[0], Pa = e.g.attributes.position, Q = e.Q.elements, pre = Float32Array.from(Pa.array), hang = new Float32Array(np * 3);
  for (let p = 0; p < np; p++) { if (fl.pin[p]) continue; const i = p * 3, x = fl.x[i] - fl.Xr[i], y = fl.x[i + 1] - fl.Xr[i + 1], z = fl.x[i + 2] - fl.Xr[i + 2]; dm = Math.max(dm, Math.hypot(x, y, z)); hang[i] = x; hang[i + 1] = y; hang[i + 2] = z;
    Pa.setXYZ(p, Pa.getX(p) + Q[0] * x + Q[3] * y + Q[6] * z, Pa.getY(p) + Q[1] * x + Q[4] * y + Q[7] * z, Pa.getZ(p) + Q[2] * x + Q[5] * y + Q[8] * z); }
  const Na = e.g.attributes.normal, N0 = Na ? Float32Array.from(Na.array) : null, SR = rfBaseData(e.m).SR, fil = rfMemFillet(fl, SR);
  if (fil) for (let p = 0; p < np; p++) { const i = p * 3, x = fil[i], y = fil[i + 1], z = fil[i + 2]; if (x || y || z) Pa.setXYZ(p, Pa.getX(p) + Q[0] * x + Q[3] * y + Q[6] * z, Pa.getY(p) + Q[1] * x + Q[4] * y + Q[7] * z, Pa.getZ(p) + Q[2] * x + Q[5] * y + Q[8] * z); }
  const tw = e.g.userData.rfBase && e.g.userData.rfBase.twin; rfBaseTwin(Pa, tw); Pa.needsUpdate = true; rfBaseNormals(e.g, tw); e.g.computeBoundingSphere();
  fl.meshes.forEach(c => { if (!c.cloth) return; const A = c.g.attributes.position, q = c.Q.elements;   // clothes on the sack hang with it (rfMemCloth)
    for (let k = 0; k < c.idx.length; k++) { const p = c.tq[k], i = p * 3, w = c.bw[k * 4] * c.fade[k], x = (fl.x[i] - fl.Xr[i]) * w, y = (fl.x[i + 1] - fl.Xr[i + 1]) * w, z = (fl.x[i + 2] - fl.Xr[i + 2]) * w, v = c.idx[k];
      A.setXYZ(v, A.getX(v) + q[0] * x + q[3] * y + q[6] * z, A.getY(v) + q[1] * x + q[4] * y + q[7] * z, A.getZ(v) + q[2] * x + q[5] * y + q[8] * z); }
    A.needsUpdate = true; c.g.computeBoundingSphere(); });
  if (N0 && SR) { const N = e.g.attributes.normal, t = new THREE.Vector3(), o = new THREE.Vector3(); for (let i = 0; i < np; i++) { const k = rfFleshSm(1.1, 1.25, SR[i]); if (!(k > 0)) continue; t.fromBufferAttribute(N, i).lerp(o.fromArray(N0, i * 3), k).normalize(); N.setXYZ(i, t.x, t.y, t.z); } rfBaseTwin(N, tw); N.needsUpdate = true; }   // the edge keeps the body's own normals, the skirt eases into the breast's (no line where they meet)
  fl.Xr.set(fl.x); fl.v.fill(0); fl.settle = {cm: dm * 100, frames: f, v: vm};
  { const RB = e.g.userData.rfBase; if (RB) RB.hang = {pre, d: hang, f: fil, post: Float32Array.from(Pa.array)}; } }   // the standing shape (bind space) for the shape the body was laid in (pre, mesh space): a body copy sharing these points reuses it (rfMemBuild)
/* rest lengths / volumes from the (unloaded) rest shape X0 */
function rfFleshRestLen(fl) { const X = fl.X0, E = fl.Ei, T = fl.Ti;
  for (let q = 0; q < fl.ne; q++) { const a = E[q * 2] * 3, b = E[q * 2 + 1] * 3; fl.L0[q] = Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]); }
  for (let q = 0; q < fl.nt; q++) { const i = q * 4, a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3, d = T[i + 3] * 3;
    const x1 = X[b] - X[a], y1 = X[b + 1] - X[a + 1], z1 = X[b + 2] - X[a + 2], x2 = X[c] - X[a], y2 = X[c + 1] - X[a + 1], z2 = X[c + 2] - X[a + 2], x3 = X[d] - X[a], y3 = X[d + 1] - X[a + 1], z3 = X[d + 2] - X[a + 2];
    fl.V0[q] = (x1 * (y2 * z3 - z2 * y3) - y1 * (x2 * z3 - z2 * x3) + z1 * (x2 * y3 - y2 * x3)) / 6; } }
/* the standing load (BREAST_PHYSICS 5.4): the model is made standing under gravity, already in its loaded shape. Its
   shape is taken as the rest shape and the gravity it was made under (bind down, carried by the body) is taken off at
   run time (rfFleshTick): standing still upright = exactly the model; any change of posture or motion acts on top.
   (Solving an unloaded rest shape by fixed point was tried first: it does not converge for tissue this soft.) The skin
   sits at the knee of its curve in that shape: taut past `slack`, so it is stiff hanging down, soft lifted / pushed in */
/* the breast settles under part of its own weight (Daniel 2026-12-24, standing: "the breast skin pull should be pulling her
   breasts down, the upper skin pulled downwards, so it should have become thinner"): only (1 - RF_FLESH.SETTLE) of the
   standing load is taken off, so standing the model's breast hangs SETTLE of its weight lower (upper slope thinner, fullness
   lower), and every posture and clip acts on that same settled breast. Off (0) for Lucia: at .6 it left a faint ridge on
   the ribs under the fold standing; the upper slope is thinned by rfFleshDrop. The skin also resists bending a
   little (RF_FLESH.SKIN_BEND), which on its own cuts the creases in every posture and clip */
function rfFleshRest(fl) { fl.X0.set(fl.Xr); fl.pre = RF_FLESH.SETTLE; fl.restErr = 0; rfFleshRestLen(fl); }
/* one XPBD substep (world space). T0 / T1 = where the body carries each point (start / end of the substep, null = Xr: the
   bind pose); f = the substep's share of the way from T0 to T1; dmp = extra damping per substep (setup only). Constraints:
   tet edges (filling / skin / the floor's loose layer), tet volume, ring hold on the base, the ribs as a wall, held floor */
/* the ribs under the breast (Daniel 2026-12-23, lying back must spread outward). The cage stands on a flat floor; the
   rib cage under it is round (axis on the body's middle, radius from how far the chest faces outward at the breast).
   The floor is taken as the ribs rolled flat, so each cage point feels the load turned by the angle the ribs have
   turned at its spot: lying back, the outer part is pressed round the curve toward the armpit, the way the loose outer
   ring lets real tissue go. th = per point, radians (0 = straight on). Flat (no turn) when the radius cannot be read */
function rfFleshRibs(p0, nO, uL, Xr, np, pin) { const R = Math.abs(nO.x) > .05 && p0.x * nO.x > 0 ? p0.x / nO.x : 0, th = new Float32Array(np);
  if (!(R >= RF_FLESH.RIB_MIN && R <= RF_FLESH.RIB_MAX)) return {rR: 0, th}; const out = Math.sign(p0.x * uL.x) || 1;   // uL toward the armpit
  for (let p = 0; p < np; p++) { if (pin[p]) continue; const s = ((Xr[p * 3] - p0.x) * uL.x + (Xr[p * 3 + 1] - p0.y) * uL.y + (Xr[p * 3 + 2] - p0.z) * uL.z) * out; th[p] = Math.max(-1, Math.min(1, s / R)); }
  return {rR: R, th, ru: uL.clone().multiplyScalar(out)}; }
function rfFleshStep(fl, dt, g, T0, T1, f, dmp, sc, wall) { const np = fl.np, x = fl.x, v = fl.v, xp = fl.xp, w = fl.winv, E = fl.Ei, Et = fl.Et, T = fl.Ti, L0 = fl.L0, V0 = fl.V0, s = sc || 1, s3 = s * s * s, h2 = dt * dt;
  const G = wall && wall.G; const tg = (p, c) => T1 ? T0[p * 3 + c] + (T1[p * 3 + c] - T0[p * 3 + c]) * f : fl.Xr[p * 3 + c];
  for (let p = 0; p < np; p++) { const i = p * 3; if (fl.pin[p]) { xp[i] = x[i]; xp[i + 1] = x[i + 1]; xp[i + 2] = x[i + 2]; x[i] = tg(p, 0); x[i + 1] = tg(p, 1); x[i + 2] = tg(p, 2); continue; }
    if (G) { const t = fl.th[p] * RF_FLESH.RIB, c = Math.cos(t) - 1, sn = Math.sin(t), du = G[3] * c - G[4] * sn, dn = G[4] * c + G[3] * sn;   // the load turned with the ribs at this point
      v[i] += (g[0] + du * G[5] + dn * G[8]) * dt; v[i + 1] += (g[1] + du * G[6] + dn * G[9]) * dt; v[i + 2] += (g[2] + du * G[7] + dn * G[10]) * dt; }
    else { v[i] += g[0] * dt; v[i + 1] += g[1] * dt; v[i + 2] += g[2] * dt; } xp[i] = x[i]; xp[i + 1] = x[i + 1]; xp[i + 2] = x[i + 2]; x[i] += v[i] * dt; x[i + 1] += v[i + 1] * dt; x[i + 2] += v[i + 2] * dt; }
  // edges
  for (let q = 0; q < fl.ne; q++) { const a = E[q * 2], b = E[q * 2 + 1], wa = w[a], wb = w[b], ws = wa + wb; if (ws <= 0) continue; const ia = a * 3, ib = b * 3;
    const dx = x[ia] - x[ib], dy = x[ia + 1] - x[ib + 1], dz = x[ia + 2] - x[ib + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-12) continue; const L = L0[q] * s; let C, al;
    if (Et[q] === 1) { const Ls = L * (1 + fl.cfg.slack); if (l > Ls) { C = l - Ls; al = fl.aT; } else { C = l - L; al = fl.aS; } } else if (Et[q] === 2) { C = l - L; al = fl.aL; } else { C = l - L; al = fl.aF; }
    const dl = -C / (ws + al / s / h2), nx = dx / l, ny = dy / l, nz = dz / l; x[ia] += wa * dl * nx; x[ia + 1] += wa * dl * ny; x[ia + 2] += wa * dl * nz; x[ib] -= wb * dl * nx; x[ib + 1] -= wb * dl * ny; x[ib + 2] -= wb * dl * nz; }
  // the skin bends smoothly: across each surface point a spring between two neighbours on opposite sides (its rest span),
  // so a flowing fat cannot crumple the skin into creases (cloth without bending wrinkles the same way)
  if (RF_FLESH.SKIN_BEND > 0) { const B = fl.Bp || rfFleshBendPairs(fl), al = fl.aS / RF_FLESH.SKIN_BEND;
    for (let q = 0; q < B.n; q++) { const a = B.i[q * 2], b = B.i[q * 2 + 1], wa = w[a], wb = w[b], ws = wa + wb; if (ws <= 0) continue; const ia = a * 3, ib = b * 3;
      const dx = x[ia] - x[ib], dy = x[ia + 1] - x[ib + 1], dz = x[ia + 2] - x[ib + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-12) continue;
      const dl = -(l - B.L[q] * s) / (ws + al / s / h2), nx = dx / l, ny = dy / l, nz = dz / l; x[ia] += wa * dl * nx; x[ia + 1] += wa * dl * ny; x[ia + 2] += wa * dl * nz; x[ib] -= wb * dl * nx; x[ib + 1] -= wb * dl * ny; x[ib + 2] -= wb * dl * nz; } }
  // volume (the tissue does not compress)
  for (let q = 0; q < fl.nt; q++) { const i = q * 4, a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3, d = T[i + 3] * 3;
    const x1 = x[b] - x[a], y1 = x[b + 1] - x[a + 1], z1 = x[b + 2] - x[a + 2], x2 = x[c] - x[a], y2 = x[c + 1] - x[a + 1], z2 = x[c + 2] - x[a + 2], x3 = x[d] - x[a], y3 = x[d + 1] - x[a + 1], z3 = x[d + 2] - x[a + 2];
    const gbx = (y2 * z3 - z2 * y3) / 6, gby = (z2 * x3 - x2 * z3) / 6, gbz = (x2 * y3 - y2 * x3) / 6, gcx = (y3 * z1 - z3 * y1) / 6, gcy = (z3 * x1 - x3 * z1) / 6, gcz = (x3 * y1 - y3 * x1) / 6, gdx = (y1 * z2 - z1 * y2) / 6, gdy = (z1 * x2 - x1 * z2) / 6, gdz = (x1 * y2 - y1 * x2) / 6;
    const gax = -gbx - gcx - gdx, gay = -gby - gcy - gdy, gaz = -gbz - gcz - gdz, V = x1 * gbx * 6 / 6 + y1 * gby + z1 * gbz, C = V - V0[q] * s3;
    const wa = w[T[i]], wb = w[T[i + 1]], wc = w[T[i + 2]], wd = w[T[i + 3]], den = wa * (gax * gax + gay * gay + gaz * gaz) + wb * (gbx * gbx + gby * gby + gbz * gbz) + wc * (gcx * gcx + gcy * gcy + gcz * gcz) + wd * (gdx * gdx + gdy * gdy + gdz * gdz);
    if (den < 1e-30) continue; const dl = -C / (den + fl.aV / s3 / h2);
    x[a] += wa * dl * gax; x[a + 1] += wa * dl * gay; x[a + 2] += wa * dl * gaz; x[b] += wb * dl * gbx; x[b + 1] += wb * dl * gby; x[b + 2] += wb * dl * gbz;
    x[c] += wc * dl * gcx; x[c + 1] += wc * dl * gcy; x[c + 2] += wc * dl * gcz; x[d] += wd * dl * gdx; x[d + 1] += wd * dl * gdy; x[d + 2] += wd * dl * gdz; }
  // the ring holds the base (a soft pull home, by side), the ribs are a wall (nothing goes behind the plane)
  const wp = wall ? wall.p : fl.p0b, wn = wall ? wall.n : fl.nb;
  for (let p = 0; p < np; p++) { if (fl.pin[p]) continue; const i = p * 3;
    if (fl.base[p] && fl.hold[p] > 0) { const al = fl.aH / fl.hk[p] / s / h2, k = w[p] / (w[p] + al); x[i] += (tg(p, 0) - x[i]) * k; x[i + 1] += (tg(p, 1) - x[i + 1]) * k; x[i + 2] += (tg(p, 2) - x[i + 2]) * k; }
    const c = (x[i] - wp.x) * wn.x + (x[i + 1] - wp.y) * wn.y + (x[i + 2] - wp.z) * wn.z; if (c < 0) { x[i] -= c * wn.x; x[i + 1] -= c * wn.y; x[i + 2] -= c * wn.z; } }
  // the limits real tissue has (BREAST_PHYSICS 4.2, 5.2): skin and fat stretch at most STR_MAX x and squeeze to STR_MIN x
  // their length, and the ligaments let no point travel further than REACH from where the chest carries it (soft: eases
  // in from 60 %). A fast clip (a spin, a hard stop) otherwise stretched the cage into long lobes and folded it inside out
  rfFleshLimit(fl, x, w, s, tg);
  // velocities; damping against the body's own motion (a body moving steadily carries its flesh with it)
  const kd = Math.exp(-(.5 + 30 * fl.cfg.damp * fl.cfg.damp) * dt) * (1 - (dmp || 0));
  for (let p = 0; p < np; p++) { if (fl.pin[p]) continue; const i = p * 3; for (let c = 0; c < 3; c++) { const vn = (x[i + c] - xp[i + c]) / dt; let vc = 0;
      if (T1) vc = (T1[i + c] - T0[i + c]) / (dt * (fl.sub || 1)); v[i + c] = vc + (vn - vc) * kd; } }
  if (RF_FLESH.FORM > 0) rfFleshForm(fl, x, v); }
/* how the breast feels the chest move (Daniel 2026-12-24, "physics go crazy in normal animations"): a clip's chest path
   is keyed and made for show, not by a body: its speed jumps at keys (a hard stop in attack_normal changes 4-7 m/s
   within one frame, 200-400 m/s^2), the 0.5 s idle jumps at its loop seam (100 m/s^2), the ultimate spins the chest
   at 600-1000 m/s^2 for a third of a second. A chest moved by muscle cannot do that (the run, the most violent real
   motion in the set, peaks near 46 m/s^2). The flesh took each jump as a blow and shot out into a point, and was flung
   into a flap in the spin. The breast is not bolted to the bone: it lies on the chest through the fascia and the soft
   layer behind it, which pass the chest's motion on smoothly. So the cage is simulated in the chest frame as the
   tissue FEELS it: a critically damped follower of the real frame (RF_FLESH.FELT rad/s, about 6 Hz, position and
   turn), whose acceleration is at most FELT_ACC m/s^2 and turn speed at most FELT_SPIN rad/s; whatever is beyond
   (it never falls more than FELT_LAG m / FELT_TURN rad behind) carries the flesh along rigidly, as the 0-step frames do.
   Game engines' cloth does the same (inherited movement / rotation speed limits). The shape is then laid back on the
   REAL chest, so steady or smooth motion, the run's bounce and every posture are as before */
function rfFleshFelt(fl, M, steps, sc) { const T = RF_FT, F = fl.felt || (fl.felt = {p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), on: false, P: new THREE.Vector3(), Q: new THREE.Quaternion(), S: new THREE.Vector3(), e: new THREE.Quaternion(), d: new THREE.Quaternion(), a: new THREE.Vector3(), t: new THREE.Vector3(), R: new THREE.Vector3()});
  M.decompose(F.P, F.Q, F.S); const jump = F.on && F.R.distanceTo(F.P) > sc * .5; F.R.copy(F.P);
  if (!fl.on || !F.on || jump) { F.p.copy(F.P); F.v.set(0, 0, 0); F.q.copy(F.Q); F.w.set(0, 0, 0); F.on = true; fl.jump = jump; return; }   // start / a teleport (the real chest jumped): at the chest, the flesh at rest
  const W = RF_FLESH.FELT, n = Math.max(0, steps) * 4, h = 1 / 240, AM = RF_FLESH.FELT_ACC * sc, SP = RF_FLESH.FELT_SPIN;
  const turnLeft = () => { F.e.copy(F.q).invert().premultiply(F.Q); if (F.e.w < 0) { F.e.x = -F.e.x; F.e.y = -F.e.y; F.e.z = -F.e.z; F.e.w = -F.e.w; }   // turn still to go, as axis x angle
    const sn = Math.hypot(F.e.x, F.e.y, F.e.z), th = 2 * Math.atan2(sn, F.e.w), r = sn > 1e-9 ? th / sn : 2; F.t.set(F.e.x * r, F.e.y * r, F.e.z * r); return th; };
  for (let k = 0; k < n; k++) {
    F.a.subVectors(F.P, F.p).multiplyScalar(W * W).addScaledVector(F.v, -2 * W); const al = F.a.length(); if (al > AM) F.a.multiplyScalar(AM / al);
    F.v.addScaledVector(F.a, h); F.p.addScaledVector(F.v, h);
    turnLeft(); F.a.copy(F.t).multiplyScalar(W * W).addScaledVector(F.w, -2 * W); F.w.addScaledVector(F.a, h); const wl = F.w.length(); if (wl > SP) F.w.multiplyScalar(SP / wl);
    const ang = F.w.length() * h; if (ang > 1e-12) { F.d.setFromAxisAngle(T.v.copy(F.w).divideScalar(F.w.length()), ang); F.q.premultiply(F.d).normalize(); } }
  // beyond what the tissue can feel: carried along rigidly
  // (the flesh and where the chest held it last frame, so the carry is not felt as a speed either)
  const x = fl.x, v = fl.v, np = fl.np, P1 = fl.T1, LG = RF_FLESH.FELT_LAG * sc; F.a.subVectors(F.P, F.p); const lg = F.a.length();
  if (lg > LG) { F.a.multiplyScalar(1 - LG / lg); F.p.add(F.a); for (const X of P1 ? [x, P1] : [x]) for (let i = 0; i < np * 3; i += 3) { X[i] += F.a.x; X[i + 1] += F.a.y; X[i + 2] += F.a.z; } }
  const th = turnLeft(), TL = RF_FLESH.FELT_TURN;
  if (th > TL) { F.d.setFromAxisAngle(F.t.divideScalar(th), th - TL); F.q.premultiply(F.d).normalize(); const R = new THREE.Matrix4().makeRotationFromQuaternion(F.d).elements;
    for (const X of P1 ? [x, P1] : [x]) for (let i = 0; i < np * 3; i += 3) { const a = X[i] - F.p.x, b = X[i + 1] - F.p.y, c = X[i + 2] - F.p.z; X[i] = F.p.x + R[0] * a + R[4] * b + R[8] * c; X[i + 1] = F.p.y + R[1] * a + R[5] * b + R[9] * c; X[i + 2] = F.p.z + R[2] * a + R[6] * b + R[10] * c; }
    for (let i = 0; i < np * 3; i += 3) { const va = v[i], vb = v[i + 1], vc = v[i + 2]; v[i] = R[0] * va + R[4] * vb + R[8] * vc; v[i + 1] = R[1] * va + R[5] * vb + R[9] * vc; v[i + 2] = R[2] * va + R[6] * vb + R[10] * vc; } }
  M.compose(F.p, F.q, F.S); }
function rfFleshBendPairs(fl) { const np = fl.np, X = fl.Xr, nb = Array.from({length: np}, () => []);
  for (let q = 0; q < fl.ne; q++) if (fl.Et[q] === 1) { const a = fl.Ei[q * 2], b = fl.Ei[q * 2 + 1]; nb[a].push(b); nb[b].push(a); }
  const I = [], L = [];
  for (let b = 0; b < np; b++) { const N = nb[b]; for (let u = 0; u < N.length; u++) for (let v = u + 1; v < N.length; v++) { const a = N[u], c = N[v];
      const ax = X[a * 3] - X[b * 3], ay = X[a * 3 + 1] - X[b * 3 + 1], az = X[a * 3 + 2] - X[b * 3 + 2], cx = X[c * 3] - X[b * 3], cy = X[c * 3 + 1] - X[b * 3 + 1], cz = X[c * 3 + 2] - X[b * 3 + 2];
      const co = (ax * cx + ay * cy + az * cz) / (Math.hypot(ax, ay, az) * Math.hypot(cx, cy, cz) || 1); if (co > -.85) continue;   // about opposite each other
      I.push(a, c); L.push(Math.hypot(X[a * 3] - X[c * 3], X[a * 3 + 1] - X[c * 3 + 1], X[a * 3 + 2] - X[c * 3 + 2])); } }
  return (fl.Bp = {i: Int32Array.from(I), L: Float64Array.from(L), n: L.length}); }
/* the upper breast pulled down (Daniel 2026-12-24, standing: "the breast skin pull should be pulling her breasts down,
   meaning the upper skin should be pulled downwards, so it should have become thinner"; he marked the outer upper sides
   by the arms; "you can edit the model, only on the condition it doesn't make anything worse"). Read BRIEF in
   v3/BREAST_PHYSICS.md: the tissue is MOVED, never removed (PR 654 pushed it into the chest and was rejected).
   ONE correction of the shape the physics starts from, never per pose: the upper slope's skin (and the clothes riding
   it) moves straight down by up to flesh.drop cm (0 at the top of the footprint growing to the nipple, more on the
   outer side; the front of the lower part rides down with it, the skin at the chest wall stays: RF_FLESH.DROP_AT =
   outer share, outer ramp start / end m, wall fade start / end x the nipple's height), which thins the upper slope;
   the volume that leaves it goes back into the front and the round underneath (out along the skin normal), so the
   breast keeps its volume. Done
   on the loaded geometry before the cage is built, once per mesh and side; the model file is untouched (drop 0 =
   as modelled) */
function rfFleshDrop(j, amt, M, B, p0, nO, uL, vU) { const T = RF_FLESH.DROP_AT, key = 'rfDrop_' + j.b.name; let best = -1e9, nx = 0, ny = 0, vt = -1e9, vb = 1e9;
  const fr = (x, i) => { const dx = x.P[i * 3] - p0.x, dy = x.P[i * 3 + 1] - p0.y, dz = x.P[i * 3 + 2] - p0.z; return [dx * uL.x + dy * uL.y + dz * uL.z, dx * vU.x + dy * vU.y + dz * vU.z, dx * nO.x + dy * nO.y + dz * nO.z]; };
  B.forEach(x => { for (let i = 0; i < x.n; i++) { if (!(x.sh[i] > RF_FLESH.SH0)) continue; const f = fr(x, i); if (f[1] > vt) vt = f[1]; if (f[1] < vb) vb = f[1]; if (x.sh[i] > .3 && f[2] > best) { best = f[2]; nx = f[0]; ny = f[1]; } } });
  if (!(best > 0) || !(vt > ny + .01) || !(vb < ny - .01)) return;
  const out = Math.sign(uL.x * p0.x) || 1, dn = vU.clone().negate(), nm = new THREE.Matrix3(), t = new THREE.Vector3(), mi = new THREE.Matrix4(), v = new THREE.Vector3();
  // per mesh: the move down of each point, its outward normal and its share of the skin's area (bind space)
  const L = M.filter(x => !x.m.geometry.userData[key]).map(x => { const g = x.m.geometry, Na = g.attributes.normal, n = x.n, d = new Float32Array(n), lo = new Float32Array(n), N = new Float32Array(n * 3), A = new Float32Array(n);
    nm.setFromMatrix4(x.m.bindMatrix); const ix = rfIx(g);
    if (ix) for (let q = 0; q < ix.count; q += 3) { const a = ix.getX(q), b = ix.getX(q + 1), c = ix.getX(q + 2), P = x.P;
      const e1x = P[b * 3] - P[a * 3], e1y = P[b * 3 + 1] - P[a * 3 + 1], e1z = P[b * 3 + 2] - P[a * 3 + 2], e2x = P[c * 3] - P[a * 3], e2y = P[c * 3 + 1] - P[a * 3 + 1], e2z = P[c * 3 + 2] - P[a * 3 + 2];
      const ar = Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x) / 6; A[a] += ar; A[b] += ar; A[c] += ar; }
    for (let i = 0; i < n; i++) { const s = rfFleshSm(0, .25, x.sh[i]); if (!(s > 0)) continue; const f = fr(x, i), u = (f[0] - nx) * out, w = f[1] - ny;
      if (Na) { t.fromBufferAttribute(Na, i).applyMatrix3(nm).normalize(); N[i * 3] = t.x; N[i * 3 + 1] = t.y; N[i * 3 + 2] = t.z; }
      const side = 1 - T[0] + T[0] * rfFleshSm(T[1], T[2], u);   // more on the outer side, toward the arm
      // the move down: 0 at the top of the footprint, growing smoothly to the nipple (the upper skin stretches, never
      // folds: slope < 1), then the front of the lower part rides down with it while the skin at the chest wall (the
      // fold, the attachment) stays: the lower part turns down over the fold
      const fw = rfFleshSm(T[3] * best, T[4] * best, f[2]);
      if (w > 0) d[i] = amt * s * side * (1 - rfFleshSm(0, 1, w / (vt - ny))) * Math.max(fw, rfFleshSm(.15, .6, w / (vt - ny)));
      else { d[i] = amt * s * side * fw * (1 - rfFleshSm(.1, 1, -w / (ny - vb)));
        const nu = Math.abs(N[i * 3] * uL.x + N[i * 3 + 1] * uL.y + N[i * 3 + 2] * uL.z);   // the volume goes back to the front and the round underneath, not the sides
        lo[i] = s * fw * (1 - nu) * Math.max(0, N[i * 3] * nO.x + N[i * 3 + 1] * nO.y + N[i * 3 + 2] * nO.z) * rfFleshSm(0, .3, -w / (ny - vb)) * (1 - rfFleshSm(.4, .9, -w / (ny - vb))); } }
    return {x, d, lo, N, A, body: B.includes(x)}; });
  // the volume the upper slope gives up = the volume the lower part takes (body skin only; the clothes copy the skin's move)
  let dV = 0, lw = 0; L.forEach(o => { if (!o.body) return; for (let i = 0; i < o.x.n; i++) { dV += o.A[i] * o.d[i] * (o.N[i * 3] * dn.x + o.N[i * 3 + 1] * dn.y + o.N[i * 3 + 2] * dn.z); lw += o.A[i] * o.lo[i]; } });
  const c = lw > 1e-12 ? Math.max(0, -dV) / lw : 0;
  L.forEach(o => { const x = o.x, g = x.m.geometry, Pa = g.attributes.position; g.userData[key] = 1; mi.copy(x.m.bindMatrix).invert(); let ch = 0;
    for (let i = 0; i < x.n; i++) { const a = o.d[i], b = c * o.lo[i]; if (!(a > 0) && !(b > 0)) continue; const k = i * 3;
      x.P[k] += a * dn.x + b * o.N[k]; x.P[k + 1] += a * dn.y + b * o.N[k + 1]; x.P[k + 2] += a * dn.z + b * o.N[k + 2];
      v.set(x.P[k], x.P[k + 1], x.P[k + 2]).applyMatrix4(mi); Pa.setXYZ(i, v.x, v.y, v.z); ch++; }
    if (ch) { Pa.needsUpdate = true; g.computeBoundingSphere(); } }); }
/* the breast keeps its form as it moves (Daniel 2026-12-24, "goes crazy in normal animations"): the fibrous network
   through the tissue (Cooper's ligaments, the fascia) and the fat's own thickness make the whole breast swing, lag and
   turn as one filled body instead of crumpling into lumps and creases under a hard jolt. Each substep RF_FLESH.FORM of
   the part's velocity that is NOT a motion of the whole (its centre's velocity + one turn about it) is taken off
   (rigid-body damping, as in position based dynamics). Only velocity: the way it hangs in any posture is untouched */
function rfFleshForm(fl, x, v) { const np = fl.np, m = fl.mass; let M = 0, cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0;
  for (let p = 0; p < np; p++) { if (fl.pin[p]) continue; const i = p * 3, w = m[p]; M += w; cx += w * x[i]; cy += w * x[i + 1]; cz += w * x[i + 2]; vx += w * v[i]; vy += w * v[i + 1]; vz += w * v[i + 2]; }
  if (!(M > 0)) return; cx /= M; cy /= M; cz /= M; vx /= M; vy /= M; vz /= M; let Lx = 0, Ly = 0, Lz = 0, a = 0, b = 0, c = 0, d = 0, e = 0, f = 0;   // angular momentum, inertia (symmetric: a b c / b d e / c e f)
  for (let p = 0; p < np; p++) { if (fl.pin[p]) continue; const i = p * 3, w = m[p], rx = x[i] - cx, ry = x[i + 1] - cy, rz = x[i + 2] - cz, ux = v[i] - vx, uy = v[i + 1] - vy, uz = v[i + 2] - vz;
    Lx += w * (ry * uz - rz * uy); Ly += w * (rz * ux - rx * uz); Lz += w * (rx * uy - ry * ux); const r2 = rx * rx + ry * ry + rz * rz;
    a += w * (r2 - rx * rx); b -= w * rx * ry; c -= w * rx * rz; d += w * (r2 - ry * ry); e -= w * ry * rz; f += w * (r2 - rz * rz); }
  const A = d * f - e * e, B = c * e - b * f, C = b * e - c * d, det = a * A + b * B + c * C; if (!(Math.abs(det) > 1e-30)) return;
  const wx = (A * Lx + B * Ly + C * Lz) / det, wy = (B * Lx + (a * f - c * c) * Ly + (b * c - a * e) * Lz) / det, wz = (C * Lx + (b * c - a * e) * Ly + (a * d - b * b) * Lz) / det, k = RF_FLESH.FORM;
  for (let p = 0; p < np; p++) { if (fl.pin[p]) continue; const i = p * 3, rx = x[i] - cx, ry = x[i + 1] - cy, rz = x[i + 2] - cz;
    v[i] += (vx + wy * rz - wz * ry - v[i]) * k; v[i + 1] += (vy + wz * rx - wx * rz - v[i + 1]) * k; v[i + 2] += (vz + wx * ry - wy * rx - v[i + 2]) * k; } }
function rfFleshLimit(fl, x, w, s, tg) { const E = fl.Ei, Et = fl.Et, L0 = fl.L0, hi = RF_FLESH.STR_MAX, lo = RF_FLESH.STR_MIN, loS = RF_FLESH.STR_MIN_SKIN;
  for (let it = 0; it < RF_FLESH.STR_IT; it++) for (let q = 0; q < fl.ne; q++) { const a = E[q * 2], b = E[q * 2 + 1], ws = w[a] + w[b]; if (ws <= 0) continue; const ia = a * 3, ib = b * 3;
    const dx = x[ia] - x[ib], dy = x[ia + 1] - x[ib + 1], dz = x[ia + 2] - x[ib + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz), L = L0[q] * s; if (l < 1e-12) continue;
    const m = Et[q] === 1 ? loS : lo, t = l > L * hi ? L * hi : l < L * m ? L * m : l; if (t === l) continue; const k = (l - t) / l / ws;
    x[ia] -= w[a] * k * dx; x[ia + 1] -= w[a] * k * dy; x[ia + 2] -= w[a] * k * dz; x[ib] += w[b] * k * dx; x[ib + 1] += w[b] * k * dy; x[ib + 2] += w[b] * k * dz; }
  const R = RF_FLESH.REACH * s, kn = .6 * R; if (!(R > 0)) return;
  for (let p = 0; p < fl.np; p++) { if (fl.pin[p]) continue; const i = p * 3, ux = tg(p, 0), uy = tg(p, 1), uz = tg(p, 2), dx = x[i] - ux, dy = x[i + 1] - uy, dz = x[i + 2] - uz, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l <= kn) continue; const k = (kn + (R - kn) * Math.tanh((l - kn) / (R - kn))) / l; x[i] = ux + dx * k; x[i + 1] = uy + dy * k; x[i + 2] = uz + dz * k; } }
/* each point of the meshes on the part: the tetrahedron it sits in and its 4 weights (outside the cage: the nearest one,
   extended, fading out over 1.5 cells). Only points that mostly ride the part's bones */
function rfFleshEmbed(fl, M, toF, cubeAt, cid, cubes, Ti) { const h = fl.h, Fr = fl.frame, X = fl.Xr;
  const bary = (q, px, py, pz, out) => { const a = Ti[q * 4] * 3, b = Ti[q * 4 + 1] * 3, c = Ti[q * 4 + 2] * 3, d = Ti[q * 4 + 3] * 3;
    const m = new THREE.Matrix3().set(X[a] - X[d], X[b] - X[d], X[c] - X[d], X[a + 1] - X[d + 1], X[b + 1] - X[d + 1], X[c + 1] - X[d + 1], X[a + 2] - X[d + 2], X[b + 2] - X[d + 2], X[c + 2] - X[d + 2]);
    if (Math.abs(m.determinant()) < 1e-18) return false; m.invert(); const r = new THREE.Vector3(px - X[d], py - X[d + 1], pz - X[d + 2]).applyMatrix3(m); out[0] = r.x; out[1] = r.y; out[2] = r.z; out[3] = 1 - r.x - r.y - r.z; return true; };
  const tmp = [0, 0, 0, 0];
  M.forEach(x => { const idx = [], tq = [], bw = [], fade = [], rws = [];
    for (let i = 0; i < x.n; i++) { if (x.rw[i] < RF_FLESH.RW0 && !(x.sh[i] > 0)) continue; const px = x.P[i * 3], py = x.P[i * 3 + 1], pz = x.P[i * 3 + 2], f = toF(px, py, pz);
      const ix = Math.floor((f[0] - Fr.ox) / h), iy = Math.floor((f[1] - Fr.oy) / h), kz = Math.floor(f[2] / h); let best = -1, bf = 0, bb = null;
      const ci = cubeAt.get(cid(ix, iy, kz)); if (ci != null && ix >= 0 && iy >= 0 && ix < Fr.NX && iy < Fr.NY) { for (let k = 0; k < 6; k++) { const q = ci * 6 + k; if (bary(q, px, py, pz, tmp) && tmp.every(t => t > -1e-6)) { best = q; bb = tmp.slice(); bf = 1; break; } } }
      if (best < 0) {   // outside: the nearest cube that is in, within 1.5 cells
        let bd = 1e9, bc = -1; for (let a = -RF_FLESH.FADE; a <= RF_FLESH.FADE; a++) for (let b = -RF_FLESH.FADE; b <= RF_FLESH.FADE; b++) for (let c = -RF_FLESH.FADE; c <= RF_FLESH.FADE; c++) { const cj = cubeAt.get(cid(ix + a, iy + b, kz + c)); if (cj == null || ix + a < 0 || iy + b < 0 || ix + a >= Fr.NX || iy + b >= Fr.NY) continue;
          const cu = cubes[cj], dx = (cu.ix + .5) * h + Fr.ox - f[0], dy = (cu.iy + .5) * h + Fr.oy - f[1], dz = (cu.kz + .5) * h - f[2], dd = dx * dx + dy * dy + dz * dz; if (dd < bd) { bd = dd; bc = cj; } }
        if (bc < 0) continue; const dist = Math.max(0, Math.sqrt(bd) - .5 * h); bf = 1 - rfFleshSm(0, (RF_FLESH.FADE - .5) * h, dist); if (bf <= 0) continue;
        let bm = -1e9; for (let k = 0; k < 6; k++) { const q = bc * 6 + k; if (!bary(q, px, py, pz, tmp)) continue; const mn = Math.min(...tmp); if (mn > bm) { bm = mn; best = q; bb = tmp.slice(); } } if (best < 0) continue;
        { let sm = 0; for (let k = 0; k < 4; k++) { bb[k] = Math.max(0, bb[k]); sm += bb[k]; } for (let k = 0; k < 4; k++) bb[k] = sm > 0 ? bb[k] / sm : .25; } }   // the nearest point of that tetrahedron (no extending past it: no spikes)
      bf *= rfFleshSm(RF_FLESH.RW0, RF_FLESH.RW1, x.rw[i]); if (x.m.userData.rfBaseMesh) bf *= rfFleshSm(.15, .75, x.sh[i]); if (bf <= 0) continue;   // a base set's rim stays where it is laid on the chest   // only skin the chest carries (an armpit point the arm turns would fold)
      idx.push(i); tq.push(best); bw.push(bb[0], bb[1], bb[2], bb[3]); fade.push(bf); rws.push(x.rw[i]); }
    if (!idx.length) return; fl.meshes.push({m: x.m, g: x.m.geometry, idx: Int32Array.from(idx), tq: Int32Array.from(tq), bw: Float32Array.from(bw), fade: Float32Array.from(fade), rw: Float32Array.from(rws),
      Q: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(x.m.bindMatrix).invert())}); fl.n += idx.length; }); }
/* the edge of the moved skin (Daniel 2026-12-24, "strange edges on the side of the breast"): where the arm starts to
   carry the skin (the side, toward the armpit) a point's share dropped from all to nothing within one vertex, so a
   moving breast showed a hard ridge there, and leaning over a crease under the collarbone (the shoulder taking over
   within ~1.5 cm). The share is now slope-limited along the skin (welded across UV seams): it never falls faster than
   from all to nothing over RF_FLESH.EDGE, eased (smoothstep). Only ever lowered, so no point the arm carries starts
   to move. Clothes take the share of the body skin under them, so they keep lying on it */
function rfFleshEdge(fl, M) { const R = RF_FLESH.EDGE, body = [];
  fl.meshes.forEach(e => { const x = M.find(o => o.m === e.m); if (!x || !x.body || !rfIx(e.g)) return;
    const n = x.n, P = x.P, wk = new Int32Array(n), key = new Map(); for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] * 2e4) + ',' + Math.round(P[i * 3 + 1] * 2e4) + ',' + Math.round(P[i * 3 + 2] * 2e4); let g = key.get(k); if (g == null) key.set(k, g = key.size); wk[i] = g; }
    const ng = key.size, f = new Float32Array(ng), nb = Array.from({length: ng}, () => []), ix = rfIx(e.g);
    for (let q = 0; q < e.idx.length; q++) f[wk[e.idx[q]]] = Math.max(f[wk[e.idx[q]]], e.fade[q]);
    const gp = new Float32Array(ng * 3); for (let i = 0; i < n; i++) { const g = wk[i] * 3; gp[g] = P[i * 3]; gp[g + 1] = P[i * 3 + 1]; gp[g + 2] = P[i * 3 + 2]; }
    for (let q = 0; q < ix.count; q += 3) for (let u = 0; u < 3; u++) { const a = wk[ix.getX(q + u)], b = wk[ix.getX(q + (u + 1) % 3)]; if (a !== b) { nb[a].push(b); nb[b].push(a); } }
    // slope limit along the skin: no point's share may sit more than (distance / EDGE) above a neighbour's, so every drop
    // (the arm or the collarbone taking over, the end of the cage) is spread over at least EDGE. Dijkstra by value, 1/1000 buckets
    const g = Float32Array.from(f), Bk = [], put = (i, v) => { const k = Math.floor(v * 1000); (Bk[k] = Bk[k] || []).push(i); };
    for (let i = 0; i < ng; i++) put(i, g[i]);
    for (let k = 0; k < Bk.length; k++) { const L = Bk[k]; if (!L) continue; for (let t = 0; t < L.length; t++) { const a = L[t], va = g[a]; if (Math.floor(va * 1000) !== k) continue;
      for (const b of nb[a]) { const v = va + Math.hypot(gp[a * 3] - gp[b * 3], gp[a * 3 + 1] - gp[b * 3 + 1], gp[a * 3 + 2] - gp[b * 3 + 2]) / R; if (v < g[b]) { g[b] = v; put(b, v); } } } }
    const sk = Float32Array.from(g, v => Math.min(1, v * v * (3 - 2 * Math.min(1, v))));
    for (let q = 0; q < e.idx.length; q++) e.fade[q] = Math.min(e.fade[q], sk[wk[e.idx[q]]]);
    body.push({P: gp, k: sk, ng}); });
  if (!body.length) return;
  const BP = new Float32Array(body.reduce((a, b) => a + b.ng, 0) * 3), BK = new Float32Array(BP.length / 3); let o = 0; body.forEach(b => { BP.set(b.P, o * 3); BK.set(b.k, o); o += b.ng; });
  const near = rfJigNear(BP, BK.length, .03);
  fl.meshes.forEach(e => { const x = M.find(o => o.m === e.m); if (!x || x.body) return; for (let q = 0; q < e.idx.length; q++) { const j = near(x.P, e.idx[q]); if (j >= 0) e.fade[q] = Math.min(e.fade[q], BK[j]); } }); }
/* one live shape key per mesh ('PB_flesh', influence 1, relative): its points are rewritten every frame. Normals too
   (the change of the computed normals round the moved points), so the shading follows the new shape */
/* the live flesh shape key goes on a geometry of THIS body's own (Daniel 2026-12-24): the game's fighters are clones
   sharing one geometry, so two of the same character (a mirror match) put their flesh on one shared key: the second
   one's setup took the first one's key away and both drew the second one's breasts. The copy shares every buffer;
   only the list of shape keys is its own */
const RF_FLESH_OWN = new WeakMap();   // root -> Map(shared geometry -> this root's copy)
function rfFleshOwn(g, root) { let M = RF_FLESH_OWN.get(root); if (!M) RF_FLESH_OWN.set(root, M = new Map());
  if (M.has(g)) return M.get(g); for (const c of M.values()) if (c === g) return g;
  const n = new THREE.BufferGeometry(); n.name = g.name; n.index = g.index; n.attributes = g.attributes; n.morphAttributes = {}; for (const k in g.morphAttributes) n.morphAttributes[k] = g.morphAttributes[k].slice();
  n.morphTargetsRelative = g.morphTargetsRelative; n.groups = g.groups; n.drawRange = g.drawRange; n.boundingBox = g.boundingBox; n.boundingSphere = g.boundingSphere; n.userData = g.userData;
  M.set(g, n); root.traverse(o => { if (o.isMesh && o.geometry === g) o.geometry = n; }); return n; }
function rfFleshMorph(fl, root) { fl.meshes.forEach(e => { const g = e.g = rfFleshOwn(e.g, root), n = g.attributes.position.count, ma = g.morphAttributes.position;
  if (ma && ma.length && !g.morphTargetsRelative) { e.dead = true; return; }
  let at = ma && ma.find(a => a.name === 'PB_flesh'); if (!at) { at = new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3); at.name = 'PB_flesh'; at.usage = THREE.DynamicDrawUsage;
    if (!ma) { g.morphAttributes.position = []; g.morphTargetsRelative = true; } g.morphAttributes.position.push(at);
    const nrm = !!g.attributes.normal && (!ma || !ma.length || (g.morphAttributes.normal && g.morphAttributes.normal.length === g.morphAttributes.position.length - 1));
    if (nrm) { if (!g.morphAttributes.normal) g.morphAttributes.normal = []; const an = new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3); an.usage = THREE.DynamicDrawUsage; g.morphAttributes.normal.push(an); } }
  e.at = at; e.k = g.morphAttributes.position.indexOf(at); e.an = g.morphAttributes.normal && g.morphAttributes.normal.length === g.morphAttributes.position.length ? g.morphAttributes.normal[e.k] : null;
  // the triangles round the moved points (for their normals), and the rest normals computed the same way
  const ix = rfIx(g); if (e.an && ix) { const mv = new Uint8Array(n); e.idx.forEach(i => { mv[i] = 1; }); const tr = []; for (let q = 0; q < ix.count; q += 3) { const a = ix.getX(q), b = ix.getX(q + 1), c = ix.getX(q + 2); if (mv[a] || mv[b] || mv[c]) tr.push(a, b, c); }
    e.tr = Int32Array.from(tr); e.nr = new Float32Array(n * 3); rfFleshNormals(g.attributes.position.array, null, e.tr, e.nr); }
  const users = []; root.traverse(o => { if (o.isMesh && o.geometry === g) users.push(o); });
  users.forEach(u => { u.updateMorphTargets(); if (u.morphTargetInfluences) u.morphTargetInfluences[e.k] = 1;
    (Array.isArray(u.material) ? u.material : [u.material]).forEach(mt => { if (!mt || !('morphTargets' in mt)) return; let ch = false; if (!mt.morphTargets) { mt.morphTargets = true; ch = true; } if (e.an && 'morphNormals' in mt && !mt.morphNormals) { mt.morphNormals = true; ch = true; } if (ch) mt.needsUpdate = true; }); });
  e.users = users; }); }
function rfFleshNormals(P, D, tr, out) { const n = tr.length; for (let q = 0; q < n; q++) { const i = tr[q] * 3; out[i] = out[i + 1] = out[i + 2] = 0; }
  for (let q = 0; q < n; q += 3) { const a = tr[q] * 3, b = tr[q + 1] * 3, c = tr[q + 2] * 3;
    let ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
    if (D) { ax += D[a]; ay += D[a + 1]; az += D[a + 2]; bx += D[b]; by += D[b + 1]; bz += D[b + 2]; cx += D[c]; cy += D[c + 1]; cz += D[c + 2]; }
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    out[a] += nx; out[a + 1] += ny; out[a + 2] += nz; out[b] += nx; out[b + 1] += ny; out[b + 2] += nz; out[c] += nx; out[c + 1] += ny; out[c + 2] += nz; }
  for (let q = 0; q < n; q++) { const i = tr[q] * 3, x = out[i], y = out[i + 1], z = out[i + 2], l = Math.sqrt(x * x + y * y + z * z); if (l > 0 && l !== 1) { out[i] = x / l; out[i + 1] = y / l; out[i + 2] = z / l; } } }
/* the skin has a little bending stiffness (it never crumples into small lumps): the cage's moves are smoothed over its
   own edges before they move the skin (RF_FLESH.SMOOTH passes; the held floor stays put) */
function rfFleshSmooth(fl, D) { const np = fl.np, E = fl.Ei, n = RF_FLESH.SMOOTH; if (!(n > 0)) return; const A = fl.sA || (fl.sA = new Float32Array(np * 3)), C = fl.sC || (fl.sC = new Float32Array(np));
  if (!fl.sCnt) { fl.sCnt = 1; C.fill(0); for (let q = 0; q < fl.ne; q++) { C[E[q * 2]]++; C[E[q * 2 + 1]]++; } }
  for (let it = 0; it < n; it++) { A.fill(0); for (let q = 0; q < fl.ne; q++) { const a = E[q * 2] * 3, b = E[q * 2 + 1] * 3; A[a] += D[b]; A[a + 1] += D[b + 1]; A[a + 2] += D[b + 2]; A[b] += D[a]; A[b + 1] += D[a + 1]; A[b + 2] += D[a + 2]; }
    for (let p = 0; p < np; p++) { if (fl.pin[p] || !C[p]) continue; const i = p * 3, c = C[p]; D[i] += .6 * (A[i] / c - D[i]); D[i + 1] += .6 * (A[i + 1] / c - D[i + 1]); D[i + 2] += .6 * (A[i + 2] / c - D[i + 2]); } } }
const RF_FT = {m: new THREE.Matrix4(), mi: new THREE.Matrix4(), v: new THREE.Vector3(), w: new THREE.Vector3(), q: new THREE.Matrix3()};
/* per frame, after the jiggle (steps = 60 Hz steps this frame): carry, simulate, write the live shape keys */
function rfFleshTick(st, steps, off) { if (!st.flesh || !st.flesh.length) return; const T = RF_FT;
  if (off) { st.flesh.forEach(fl => { if (fl.on) fl.meshes.forEach(e => { if (e.dead) return; e.at.array.fill(0); e.at.needsUpdate = true; if (e.an) { e.an.array.fill(0); e.an.needsUpdate = true; } }); fl.on = false; }); return; }
  st.flesh.forEach(fl => {
    const A = fl.A, np = fl.np, Xr = fl.Xr; T.m.multiplyMatrices(A.matrixWorld, fl.bi);   // bind -> world now (as the joint carries it)
    fl.K1.copy(T.m); const sc = new THREE.Vector3().setFromMatrixColumn(T.m, 0).length() || 1;
    if (!fl.mem && RF_FLESH.FELT > 0) rfFleshFelt(fl, T.m, steps, sc);   // the cage lives in the chest as the tissue feels it (below)
    if (!fl.T1) { fl.T0 = new Float64Array(np * 3); fl.T1 = new Float64Array(np * 3); fl.Ta = new Float64Array(np * 3); fl.Tb = new Float64Array(np * 3); }
    const e = T.m.elements, put = (O) => { for (let p = 0; p < np; p++) { const i = p * 3, x = Xr[i], y = Xr[i + 1], z = Xr[i + 2]; O[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; O[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; O[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } };
    if (!fl.on) { put(fl.T1); fl.x.set(fl.T1); fl.v.fill(0); fl.T0.set(fl.T1); fl.on = true; fl.wall = {p: new THREE.Vector3(), n: new THREE.Vector3()}; }
    else { fl.T0.set(fl.T1); put(fl.T1);
      // a frame with no 60 Hz step (a 120 / 144 Hz screen): the flesh rides along with the chest unchanged, so the next step
      // starts from where the chest is now (without this the chest's move over that frame reached the flesh as a jolt)
      if (!(steps > 0) && fl.Kp) { const d = T.w2 || (T.w2 = new THREE.Matrix4()); d.copy(fl.Kp).invert().premultiply(T.m); const de = d.elements, x = fl.x;
        for (let p = 0; p < np; p++) { const i = p * 3, a = x[i], b = x[i + 1], c = x[i + 2]; x[i] = de[0] * a + de[4] * b + de[8] * c + de[12]; x[i + 1] = de[1] * a + de[5] * b + de[9] * c + de[13]; x[i + 2] = de[2] * a + de[6] * b + de[10] * c + de[14]; } } }
    (fl.Kp || (fl.Kp = new THREE.Matrix4())).copy(T.m);
    // a teleport (a new round, a blink): start again at rest
    { let far = 0; for (let p = 0; p < np; p += 7) far = Math.max(far, Math.abs(fl.T1[p * 3] - fl.T0[p * 3]) + Math.abs(fl.T1[p * 3 + 1] - fl.T0[p * 3 + 1]) + Math.abs(fl.T1[p * 3 + 2] - fl.T0[p * 3 + 2])); if (far > sc * .5 || fl.jump) { fl.jump = false; fl.x.set(fl.T1); fl.v.fill(0); fl.T0.set(fl.T1); } }
    if (st.kick && steps > 0) { const k = st.kick, f = RF_FLESH.KICK * sc, v = fl.v; for (let p = 0; p < np; p++) if (!fl.pin[p]) { v[p * 3] += k.x * f; v[p * 3 + 1] += k.y * f; v[p * 3 + 2] += k.z * f; } }   // Shake (studios): a jolt
    const sub = fl.cfg.sub, dt = 1 / 60 / sub, g = [0, -RF_FLESH.G * sc, 0]; fl.sub = 1;
    if (fl.pre < 1) { const k = (1 - fl.pre) * RF_FLESH.G * sc, gr = T.v.set(0, -1, 0).transformDirection(T.m); g[0] -= k * gr.x; g[1] -= k * gr.y; g[2] -= k * gr.z; }   // the standing load the rest shape does not hold
    fl.wall.p.copy(fl.p0b).applyMatrix4(T.m); fl.wall.n.copy(fl.nb).transformDirection(T.m);
    if (fl.rR) { const u = T.v.copy(fl.ru).transformDirection(T.m), n = fl.wall.n, G = fl.wall.G || (fl.wall.G = new Float64Array(11));   // load across (out, normal) + both axes, world
      G[3] = g[0] * u.x + g[1] * u.y + g[2] * u.z; G[4] = g[0] * n.x + g[1] * n.y + g[2] * n.z; G[5] = u.x; G[6] = u.y; G[7] = u.z; G[8] = n.x; G[9] = n.y; G[10] = n.z; }
    if (fl.mem) fl.Ki.copy(T.m).invert();
    const t0 = performance.now(), N = Math.max(1, steps) * sub;
    if (steps > 0) for (let s = 0; s < N; s++) { const f0 = s / N, f1 = (s + 1) / N;
      for (let i = 0; i < np * 3; i++) { fl.Ta[i] = fl.T0[i] + (fl.T1[i] - fl.T0[i]) * f0; fl.Tb[i] = fl.T0[i] + (fl.T1[i] - fl.T0[i]) * f1; }
      (fl.mem ? rfMemStep : rfFleshStep)(fl, dt, g, fl.Ta, fl.Tb, 1, 0, sc, fl.wall); }
    fl.ms = .9 * fl.ms + .1 * (performance.now() - t0);
    // displacement of each cage point from where the body carries its loaded rest point, back in bind space
    T.mi.copy(T.m).invert(); const ie = T.mi.elements, D = fl.D || (fl.D = new Float32Array(np * 3));
    for (let p = 0; p < np; p++) { const i = p * 3, x = fl.x[i], y = fl.x[i + 1], z = fl.x[i + 2]; D[i] = ie[0] * x + ie[4] * y + ie[8] * z + ie[12] - Xr[i]; D[i + 1] = ie[1] * x + ie[5] * y + ie[9] * z + ie[13] - Xr[i + 1]; D[i + 2] = ie[2] * x + ie[6] * y + ie[10] * z + ie[14] - Xr[i + 2]; }
    rfFleshSmooth(fl, D); });
  // the skin: every part adds its move (a point near the middle of the chest can feel both breasts), then the normals
  const ALL = []; st.flesh.forEach(fl => fl.meshes.forEach(m => { if (!m.dead) ALL.push([fl, m]); }));
  rfFleshSkinOp(st, ALL);
  if (!st.fnr) { st.fnr = new Map(); ALL.forEach(([fl, m]) => { if (!m.an || !m.g.index) return; let e = st.fnr.get(m.an); if (!e) st.fnr.set(m.an, e = {g: m.g, m: m.m, at: m.at, mv: new Uint8Array(m.g.attributes.position.count)}); m.idx.forEach(i => { e.mv[i] = 1; }); });
    st.fnr.forEach(e => { const ix = e.g.index, tr = []; for (let q = 0; q < ix.count; q += 3) { const a = ix.getX(q), b = ix.getX(q + 1), c = ix.getX(q + 2); if (e.mv[a] || e.mv[b] || e.mv[c]) tr.push(a, b, c); }
      e.tr = Int32Array.from(tr); const u = new Set(tr); e.vi = Int32Array.from(u, i => i * 3); e.nr = new Float32Array(e.mv.length * 3); e.nn = new Float32Array(e.mv.length * 3); delete e.mv; rfFleshNormals(e.g.attributes.position.array, null, e.tr, e.nr); }); }
  st.fnr.forEach((e, an) => { if (!e.m.visible) return; rfFleshNormals(e.g.attributes.position.array, e.at.array, e.tr, e.nn); const NA = an.array, nn = e.nn, nr = e.nr, V = e.vi;   // the change of the normals round the moved points (one pass per mesh, both parts' moves in)
    for (let k = 0; k < V.length; k++) { const i = V[k]; NA[i] = nn[i] - nr[i]; NA[i + 1] = nn[i + 1] - nr[i + 1]; NA[i + 2] = nn[i + 2] - nr[i + 2]; } an.needsUpdate = true; });
  ALL.forEach(([fl, m]) => { m.users.forEach(u => { if (u.morphTargetInfluences && u.morphTargetInfluences[m.k] !== 1) u.morphTargetInfluences[m.k] = 1; }); });
  rfFleshSkinSmooth(st, ALL, true); rfFleshTurn(st, ALL); }
/* skin the chest only partly carries (Daniel 2026-12-24, "strange edges on the side of the breast"): toward the
   armpit the arm carries part of each point, so the move (worked out in the chest's frame) was turned with the arm when
   the body skinned it, which made fins; those points were left out, and the moved skin ended in a hard edge on the
   side. Now every such point's move is turned back: the shape key is set so that, after the body's own skinning of that
   point (its 4 bones as they stand now), it moves exactly as the chest carries the breast. So the move can ease out
   gently into the armpit (RF_FLESH.RW0..RW1 of the point riding the chest) whatever the arm is doing */
function rfFleshTurn(st, ALL) { const T = RF_FT; if (!st.ftn) { st.ftn = []; const by = new Map();
    ALL.forEach(([fl, m]) => { if (!m.rw) return; let e = by.get(m.at); if (!e) by.set(m.at, e = {fl, m: m.m, at: m.at, an: m.an, Q: m.Q, set: new Set()}); for (let q = 0; q < m.idx.length; q++) if (m.rw[q] < RF_FLESH.RW_TURN) e.set.add(m.idx[q]); });
    by.forEach(e => { if (!e.set.size) return; const g = e.m.geometry, I = g.attributes.skinIndex, W = g.attributes.skinWeight, ids = Int32Array.from(e.set), si = new Uint16Array(ids.length * 4), sw = new Float32Array(ids.length * 4);
      ids.forEach((i, q) => { for (let k = 0; k < 4; k++) { si[q * 4 + k] = rfFleshGc(I, i, k); sw[q * 4 + k] = rfFleshGc(W, i, k); } }); st.ftn.push({fl: e.fl, m: e.m, at: e.at, ids, si, sw, Qi: new THREE.Matrix3().copy(e.Q).invert()}); }); }
  const S = T.S || (T.S = new THREE.Matrix4()), B = T.B || (T.B = new THREE.Matrix4()), L = T.L || (T.L = new THREE.Matrix3()), C = T.C || (T.C = new THREE.Matrix3()), K = T.K || (T.K = new THREE.Matrix3()), v = T.v;
  st.ftn.forEach(e => { if (!e.m.visible) return; const sk = e.m.skeleton, bones = sk.bones, inv = sk.boneInverses, A = e.at.array, se = S.elements, bm = e.m.bindMatrix;
    C.setFromMatrix4(e.fl.K1); const BW = e.bw || (e.bw = bones.map(() => new THREE.Matrix4()));
    bones.forEach((b, k) => BW[k].multiplyMatrices(b.matrixWorld, inv[k]));
    for (let q = 0; q < e.ids.length; q++) { const o = e.ids[q] * 3; if (!(A[o] || A[o + 1] || A[o + 2])) continue; for (let k = 0; k < 16; k++) se[k] = 0;
      for (let k = 0; k < 4; k++) { const w = e.sw[q * 4 + k]; if (!w) continue; const be = BW[e.si[q * 4 + k]].elements; for (let c = 0; c < 16; c++) se[c] += w * be[c]; }
      B.multiplyMatrices(S, bm); L.setFromMatrix4(B);   // (three r128 keeps bindMatrixInverse = the live inverse world: skinned world = S x bindMatrix)
      if (Math.abs(L.determinant()) < 1e-12) continue;
      K.copy(L).invert().multiply(C).multiply(e.Qi); v.set(A[o], A[o + 1], A[o + 2]).applyMatrix3(K); A[o] = v.x; A[o + 1] = v.y; A[o + 2] = v.z; }
    e.at.needsUpdate = true; }); }
/* the moves smoothed along the skin itself (RF_FLESH.SKIN_SM passes): the cage moves each point by a flat piece per
   tetrahedron, which shows as faint ridges in the shading. Points at one spot (seams, the parts of a split body) are one
   point here, so no seam opens; a moved point's unmoved neighbours count as 0, so the move still fades out */
function rfFleshGroups(st, ALL) { const key = new Map(), at = new Map(), held = new Set(); let ng = 0;   // held: a base set's edge joined to the body never moves off it, nor does its shading
    ALL.forEach(([fl, m]) => { if (!at.has(m.at)) at.set(m.at, {m, pts: new Set()}); const e = at.get(m.at); m.idx.forEach(i => e.pts.add(i)); if (m.tr) m.tr.forEach(i => e.pts.add(i)); });
    const parts = []; at.forEach((e, a) => { const P = e.m.g.attributes.position, gm = new Map(), I = [], G = [], RB = e.m.g.userData.rfBase, e0 = RB && RB.edge ? RB.edge.at : Infinity, tw = RB && RB.twin;
      e.pts.forEach(i => { const k = Math.round(P.getX(i) * 1e4) + ',' + Math.round(P.getY(i) * 1e4) + ',' + Math.round(P.getZ(i) * 1e4); let g = key.get(k); if (g == null) key.set(k, g = ng++);
        if ((tw && i >= tw.at ? tw.of[i - tw.at] : i) >= e0) held.add(g); gm.set(i, g); I.push(i * 3); G.push(g * 3); });
      parts.push({at: a, an: e.m.an, m: e.m.m, Q: e.m.Q.elements, ix: e.m.g.index, gm, I: Int32Array.from(I), G: Int32Array.from(G)}); });
    const nb = Array.from({length: ng}, () => new Set()), out = new Uint8Array(ng);
    parts.forEach(pt => { const ix = pt.ix, gm = pt.gm; if (!ix) return; for (let q = 0; q < ix.count; q += 3) { const v = [ix.getX(q), ix.getX(q + 1), ix.getX(q + 2)];
      for (let u = 0; u < 3; u++) { const ga = gm.get(v[u]); if (ga == null) continue; for (let w = 1; w < 3; w++) { const gb = gm.get(v[(u + w) % 3]); if (gb == null) out[ga] = Math.min(2, out[ga] + 1); else if (gb !== ga) nb[ga].add(gb); } } } });
    parts.forEach(pt => { delete pt.gm; delete pt.ix; });
    const off = new Int32Array(ng + 1); nb.forEach((s, g) => { off[g + 1] = off[g] + s.size; }); const L = new Int32Array(off[ng]); nb.forEach((s, g) => { let k = off[g]; s.forEach(b => { L[k++] = b * 3; }); });
    const iv = new Float32Array(ng); for (let g = 0; g < ng; g++) { const n = off[g + 1] - off[g] + out[g]; iv[g] = n > 0 ? .5 / n : 0; }
    return st.fsm = {ng, parts, held, off, L, iv, V: new Float32Array(ng * 3), W: new Float32Array(ng * 3), C: new Uint8Array(ng)}; }
function rfFleshSkinSmooth(st, ALL, nrm) { const N = nrm ? RF_FLESH.NRM_SM : RF_FLESH.SKIN_SM; if (!N) return; let S = st.fsm || rfFleshGroups(st, ALL);
  const {ng, parts, off, L, iv, C} = S; let V = S.V, W = S.W; V.fill(0); C.fill(0);
  parts.forEach(pt => { const at = nrm ? pt.an : pt.at; if (!at || !pt.m.visible) return; const O = at.array, I = pt.I, G = pt.G; for (let k = 0; k < I.length; k++) { const o = I[k], g = G[k]; V[g] += O[o]; V[g + 1] += O[o + 1]; V[g + 2] += O[o + 2]; C[(g / 3) | 0]++; } });
  for (let g = 0; g < ng; g++) if (C[g] > 1) { const o = g * 3, c = C[g]; V[o] /= c; V[o + 1] /= c; V[o + 2] /= c; }
  S.held.forEach(g => { V[g * 3] = V[g * 3 + 1] = V[g * 3 + 2] = 0; C[g] = 1; });
  for (let p = 0; p < N; p++) { for (let g = 0; g < ng; g++) { if (!C[g]) continue; const o = g * 3, s = iv[g]; if (!s) { W[o] = V[o]; W[o + 1] = V[o + 1]; W[o + 2] = V[o + 2]; continue; }
      let x = 0, y = 0, z = 0; for (let k = off[g], e = off[g + 1]; k < e; k++) { const b = L[k]; x += V[b]; y += V[b + 1]; z += V[b + 2]; }
      W[o] = .5 * V[o] + s * x; W[o + 1] = .5 * V[o + 1] + s * y; W[o + 2] = .5 * V[o + 2] + s * z; }
    S.held.forEach(g => { W[g * 3] = W[g * 3 + 1] = W[g * 3 + 2] = 0; });
    const t = V; V = W; W = t; }
  parts.forEach(pt => { const at = nrm ? pt.an : pt.at; if (!at || !pt.m.visible) return; const O = at.array, I = pt.I, G = pt.G; for (let k = 0; k < I.length; k++) { const o = I[k], g = G[k]; O[o] = V[g]; O[o + 1] = V[g + 1]; O[o + 2] = V[g + 2]; } at.needsUpdate = true; }); }

/* ---- breast base set (Daniel 2026-12-23: "a base set as well that could be placed on another model if needed"):
   rig.breast_base = {on: 1, ...RF_BASE_DEF, flesh: {...RF_FLESH_DEF}} on any body's <Base>.rig.json builds a pair of
   breasts of its own at load (rfApply, last step): a skin sack shaped from the anatomy in v3/BREAST_PHYSICS.md (a
   footprint wider toward the armpit, a straighter upper slope, a fuller lower pole over the fold, the nipple a little
   low and outward), laid onto the chest it sits on, tucked a few mm under its skin at the edge, with the body's own
   skin texture (each point takes the texture spot of the skin under it) and the body's own material. Each breast is
   its own skinned mesh on a joint (pectoralL / R: the body's own if it has one, else made under the chest) and that
   joint gets Physical flesh, so it moves with the same simulation as a body's own breasts. Off = the body as before */
const RF_BASE_DEF = {width: 14, height: 13, proj: 10, droop: .35, spacing: 55, lift: 0, out_deg: 12, nipple: .5};
const RF_BASE_RANGE = {width: [6, 24], height: [6, 22], proj: [1, 16], droop: [0, 1], spacing: [30, 80], lift: [-10, 10], out_deg: [0, 35], nipple: [0, 1]};
const RF_BASE_UI = {width: ['Footprint width (cm)', .5, 'across the chest, sternum edge to the armpit side (real: about 12 to 17 cm)'],
  height: ['Footprint height (cm)', .5, 'top slope to the fold underneath (real: from the 2nd to the 6th rib)'],
  proj: ['Projection (cm)', .5, 'how far it stands off the chest (the size; the volume shows below)'],
  droop: ['Fill low', .01, 'where the sack holds its fat before gravity hangs it (0 = centred, 1 = low over the fold); its standing shape still comes from the physics'],
  spacing: ['From the middle (%)', 1, 'centre of each breast from the midline, % of the way to the side of the chest (real: the nipple about 9 to 11 cm from the middle)'], lift: ['Up / down (cm)', .5, 'moves both up or down on the chest'],
  out_deg: ['Points outward (°)', 1, 'real breasts point a little outward, not straight ahead'], nipple: ['Nipple', .01, 'nipple size (0 = none)']};
const RF_BASE_JOINTS = ['pectoralL', 'pectoralR'];
const RF_BASE_OWN = /breast|bust(?!er)|boob|pectoral/i;   // a body's own breast bones
/* the base set's own flesh defaults (over RF_FLESH_DEF): a finer cage (a small breast needs cells through its depth to round out) */
const RF_BASE_FLESH = {slack: .5, skin: .3, mass: 1.2};
/* the flesh settings the base set's sack uses (rfMemBuild; Weight Studio shows only these: it has no cage, so no cell / softness / slide) */
const RF_MEM_UI = {}; ['skin', 'slack', 'med', 'inf', 'lat', 'sup', 'damp', 'mass'].forEach(k => { RF_MEM_UI[k] = RF_FLESH_UI[k]; });
const rfNoBase = r => { if (!r || !r.breast_base) return r; const o = Object.assign({}, r); delete o.breast_base; return o; };   // a rig without its base set (Weight Studio paints the body as modelled)
function rfBaseCfg(b) { if (!b || typeof b !== 'object' || !(+b.on > 0)) return null; const out = {on: 1};
  for (const k in RF_BASE_DEF) { const v = +(b[k] != null ? b[k] : RF_BASE_DEF[k]), R = RF_BASE_RANGE[k]; out[k] = isFinite(v) ? Math.max(R[0], Math.min(R[1], v)) : RF_BASE_DEF[k]; }
  out.flesh = rfFleshCfg(Object.assign({on: 1}, RF_BASE_FLESH, b.flesh || {})); return out; }
/* the base set's own data rides on its GEOMETRY (shared by every copy of the body: Character Studio wraps the meshes,
   the game clones them, and a mesh's userData is copied through JSON, which lost the typed arrays and the body mesh it
   lies on: "base mesh rings missing", Daniel 2026-12-24). The body mesh under it is found again by name in this body */
function rfBaseData(m, root) { const G = m.geometry && m.geometry.userData.rfBase; if (!G) return {SR: m.userData.rfSR, body: m.userData.rfBody, under: m.userData.rfUnder};
  let under = G.under; if (under && root) { let h = null; root.traverse(o => { if (!h && o.isSkinnedMesh && o.name === under.hostName && !o.userData.rfBaseMesh) h = o; }); under = h ? Object.assign({}, under, {host: h}) : null; }
  else if (under) under = null; return {SR: G.SR, body: G.body, under}; }
/* ---- the set REPLACES the body's own chest (Daniel 2026-12-26: "it should not simply be added over the existing model,
   it should replace the mesh that's currently there, then ensure it's seamed in perfectly"). Per side, at load:
   1. a breast (or a full pectoral) the body has already is taken off (rfBaseOff): its skin is laid flat onto a smooth
      sheet drawn through the skin round it, sternum included, so one chest is left and never two pairs;
   2. the body's skin is cut along the footprint + skirt (rfBaseCut): triangles inside go, triangles it crosses are split,
      so the edge is the outline itself, whatever the size of the body's triangles. New points are only ever ADDED at the
      end of the body's lists: every point it had keeps its number and weights (rfBaseUndo puts the old mesh back);
   3. the breast's last ring IS the cut edge: the same points, normals, texture spots and bone weights, so the two meshes
      stay closed in every pose and shade as one skin. From there normals and weights ease into the breast's own; between
      the edge and the footprint the skirt lies on a sheet drawn through the body's skin round the hole (rfBaseFloor) */
const RF_BASE_CUT = {TILT: 15, CELL: .4, REACH: 22, SKIRT: 1.45, KEEP: .78, OWN: 2.5, OWN_THR: .7, OWN_MARGIN: 1.2, OWN_R: 14, OWN_TENSE: .05, MID: .4, RING: .8, EASE: 5, TENSE: .02, IT: 700, NRM: 4, ANG: 96, ARM: .35, FACE: .35};
/* degrees; cm on a 1.68 m body: TILT the outline's frame turned outward, CELL / REACH the depth maps, SKIRT x the footprint, KEEP the footprint's largest share of the hole,
   OWN a bulge this high is a breast, OWN_THR / OWN_MARGIN its edge and how far past it, OWN_R the chest unrolled at this
   radius, MID gap kept to the midline, RING spacing on the skirt, EASE the body's weights hand over to the joint over this far in from the edge, TENSE / IT the sheet's tension + solver steps, NRM normals
   ease over, ANG angle steps, ARM arm share that ends the chest, FACE how far the skin may turn away */
const RF_BASE_OLD = new WeakMap();   // body mesh -> its geometry before the cut
const RF_BASE_FAILED = new WeakSet();   // rigs whose set could not be built: the body keeps its own breasts and their jiggle (rfJigList)
function rfBaseFail(scene, rig) { rfBaseUndo(scene); const b = []; scene.traverse(o => { if (o.isBone && o.userData.rfBaseBone) b.push(o); }); b.forEach(o => o.parent && o.parent.remove(o)); if (rig) RF_BASE_FAILED.add(rig); }
function rfBaseUndo(scene) { const rm = []; scene.traverse(o => { if (o.userData && o.userData.rfBaseMesh) rm.push(o); const g = RF_BASE_OLD.get(o); if (g) { if (o.geometry !== g) o.geometry.dispose(); o.geometry = g; RF_BASE_OLD.delete(o); } });
  rm.forEach(o => { o.parent && o.parent.remove(o); o.geometry && o.geometry.dispose(); }); }
/* the body's own front skin under a base set at (x, y), bind space (the depth map rfBaseScene keeps: rfBaseData(m).body) */
function rfBaseBodyZ(Bd, x, y) { return rfBaseAt(Bd.Z, Bd.NX, (x - Bd.x0) / Bd.c, (y - Bd.yb) / Bd.c); }
/* a value of a square map (column by column) at (fx, fy) cells, between its cell middles */
function rfBaseAt(Z, NX, fx, fy) { fx = Math.max(0, Math.min(NX - 1.001, fx - .5)); fy = Math.max(0, Math.min(NX - 1.001, fy - .5)); const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, k = ix * NX + iy;
  return (1 - tx) * (1 - ty) * Z[k] + tx * (1 - ty) * Z[k + NX] + (1 - tx) * ty * Z[k + 1] + tx * ty * Z[k + NX + 1]; }
/* triangles (corner numbers T, 3 each) drawn into a depth map as a camera along d sees them: the highest d per cell.
   Q = points as (u, v, d); the map covers u, v = -R..R round (u0, v0). A = which triangle (index into T / 3), or -1 */
function rfBaseDraw(T, Q, M, tag) { const {NX, c, u0, v0, D, A} = M, lo = u0 - NX * c / 2, lv = v0 - NX * c / 2;
  for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, e = T[t + 2] * 3, ax = Q[a], ay = Q[a + 1], bx = Q[b], by = Q[b + 1], ex = Q[e], ey = Q[e + 1], d = (bx - ax) * (ey - ay) - (ex - ax) * (by - ay); if (Math.abs(d) < 1e-14) continue;
    const x1 = Math.max(0, Math.floor((Math.min(ax, bx, ex) - lo) / c)), x2 = Math.min(NX - 1, Math.floor((Math.max(ax, bx, ex) - lo) / c)), y1 = Math.max(0, Math.floor((Math.min(ay, by, ey) - lv) / c)), y2 = Math.min(NX - 1, Math.floor((Math.max(ay, by, ey) - lv) / c));
    for (let gx = x1; gx <= x2; gx++) for (let gy = y1; gy <= y2; gy++) { const px = lo + (gx + .5) * c, py = lv + (gy + .5) * c, l1 = ((bx - px) * (ey - py) - (ex - px) * (by - py)) / d, l2 = ((ex - px) * (ay - py) - (ax - px) * (ey - py)) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue; const z = l1 * Q[a + 2] + l2 * Q[b + 2] + l3 * Q[e + 2], k = gx * NX + gy; if (z > D[k]) { D[k] = z; A[k] = tag != null ? tag : t / 3; } } } return M; }
const rfBaseMap = (NX, c, u0, v0) => ({NX, c, u0, v0, D: new Float32Array(NX * NX).fill(-1e9), A: new Int32Array(NX * NX).fill(-1)});
/* a column of heights h[i] (-1e9 = none) -> how far each stands over the lowest curve that bends only inward (a string
   pulled tight behind the column): a breast stands well over it, the collarbone and the fold under it touch it */
function rfBaseBulge(h) { const n = h.length, H = [], out = new Float32Array(n); for (let i = 0; i < n; i++) { if (h[i] < -1e8) continue; while (H.length > 1) { const a = H[H.length - 2], b = H[H.length - 1]; if ((h[b] - h[a]) * (i - b) >= (h[i] - h[b]) * (b - a)) H.pop(); else break; } H.push(i); }
  for (let q = 0; q + 1 < H.length; q++) { const a = H[q], b = H[q + 1]; for (let i = a; i <= b; i++) if (h[i] > -1e8) out[i] = h[i] - (h[a] + (h[b] - h[a]) * (i - a) / (b - a)); } return out; }
/* a closed curve round a middle as radius per angle (RF_BASE_CUT.ANG steps), read between the steps */
const rfBaseRad = (H, x, y) => { const n = H.length, a = (Math.atan2(y, x) / (2 * Math.PI) + 1) * n, i = Math.floor(a), t = a - i; return H[i % n] * (1 - t) + H[(i + 1) % n] * t; };
/* the smooth sheet through the known cells (K = 1): least bending with a little tension, over the cells in use (On),
   by conjugate gradients. Z in / out */
function rfBaseFloor(Z, On, K, NX, tense) { const n = Z.length, id = [], nb = new Int32Array(n * 4).fill(-1), D = [NX, -NX, 1, -1]; let m = 0, s = 0;
  for (let k = 0; k < n; k++) { if (!On[k]) continue; const gx = Math.floor(k / NX), gy = k % NX; id.push(k); [gx < NX - 1, gx > 0, gy < NX - 1, gy > 0].forEach((ok, e) => { if (ok && On[k + D[e]]) nb[k * 4 + e] = k + D[e]; }); if (K[k]) { m++; s += Z[k]; } }
  if (!m) return; id.forEach(k => { if (!K[k]) Z[k] = s / m; }); const I = Int32Array.from(id), L = new Float64Array(n), L2 = new Float64Array(n);
  // a first guess: each unknown cell the mean of its neighbours, a few rounds
  for (let it = 0; it < 200; it++) for (const k of I) { if (K[k]) continue; let a = 0, c = 0; for (let e = 0; e < 4; e++) { const q = nb[k * 4 + e]; if (q >= 0) { a += Z[q]; c++; } } if (c) Z[k] = a / c; }
  const lap = (X, O) => { for (const k of I) { let a = 0; for (let e = 0; e < 4; e++) { const q = nb[k * 4 + e]; if (q >= 0) a += X[k] - X[q]; } O[k] = a; } };
  const op = (X, O) => { lap(X, L); lap(L, L2); for (const k of I) O[k] = K[k] ? 0 : L2[k] + tense * L[k]; };
  const X = Float64Array.from(Z), r = new Float64Array(n), p = new Float64Array(n), Ap = new Float64Array(n); op(X, r); let rr = 0; for (const k of I) { r[k] = -r[k]; p[k] = r[k]; rr += r[k] * r[k]; } const r0 = rr;
  for (let it = 0; it < RF_BASE_CUT.IT && rr > 1e-10 * r0 && rr > 1e-18; it++) { op(p, Ap); let pa = 0; for (const k of I) pa += p[k] * Ap[k]; if (!(pa > 0)) break; const a = rr / pa; let r2 = 0; for (const k of I) { X[k] += a * p[k]; r[k] -= a * Ap[k]; r2 += r[k] * r[k]; } const b = r2 / rr; rr = r2; for (const k of I) p[k] = r[k] + b * p[k]; }
  for (const k of I) Z[k] = X[k]; }
/* the body's mesh cut along f = 0 (f(i) < 0 = inside, per point; from triangle seed outward, so only the skin joined to
   it is cut). at(i, j) = how far along the edge i -> j the outline crosses it. Points added at the end of every list.
   Returns {g: the new geometry, loop: [{at: [new points at this spot]}] in order round the hole, gone: [corner numbers of
   the skin taken out], inside: [points inside]} or {why} */
function rfBaseCut(g0, weld, f, at, seed) { const ix = g0.index ? g0.index.array : Uint32Array.from({length: g0.attributes.position.count}, (_, i) => i), n0 = g0.attributes.position.count, nt = ix.length / 3, VT = new Map();
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const w = weld[ix[t * 3 + k]]; let l = VT.get(w); if (!l) VT.set(w, l = []); l.push(t); }
  const hit = new Uint8Array(nt), Q = [seed], inside = new Set(); hit[seed] = 1;
  while (Q.length) { const t = Q.pop(); for (let k = 0; k < 3; k++) { const i = ix[t * 3 + k]; if (!(f(i) < 0)) continue; inside.add(i); VT.get(weld[i]).forEach(q => { if (!hit[q]) { hit[q] = 1; Q.push(q); } }); } }
  if (!inside.size) return {why: 'no skin point inside the outline'};
  const add = [], mid = new Map(), node = new Map(), gone = [], M = (i, o) => { const k = i + ',' + o; let r = mid.get(k); if (r == null) { r = n0 + add.length; add.push([i, o, at(i, o)]); mid.set(k, r); const wk = weld[i] + ',' + weld[o]; let q = node.get(wk); if (!q) node.set(wk, q = {at: [], to: []}); q.at.push(r); } return r; };
  const nd = (i, o) => node.get(weld[i] + ',' + weld[o]), join = (a, b) => { if (a === b) return; if (!a.to.includes(b)) a.to.push(b); if (!b.to.includes(a)) b.to.push(a); };
  const groups = g0.groups.length ? g0.groups : [{start: 0, count: ix.length, materialIndex: 0}], out = [], ng = [];
  groups.forEach(gr => { const s0 = out.length; for (let t = gr.start / 3; t < Math.min(nt, (gr.start + gr.count) / 3); t++) { const c = [ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2]], h = hit[t] ? c.map(i => f(i) < 0) : [], k = h.filter(Boolean).length;
      if (!k) { out.push(...c); continue; } if (k === 3) { gone.push(...c); continue; }
      const r = k === 1 ? h.indexOf(true) : h.indexOf(false), a = c[r], b = c[(r + 1) % 3], d = c[(r + 2) % 3];   // a = the corner on its own
      if (k === 1) { const p = M(a, b), q = M(a, d); gone.push(a, p, q); out.push(p, b, d, p, d, q); join(nd(a, b), nd(a, d)); }
      else { const p = M(b, a), q = M(d, a); out.push(a, p, q); gone.push(p, b, d, p, d, q); join(nd(b, a), nd(d, a)); } }
    ng.push({start: s0, count: out.length - s0, materialIndex: gr.materialIndex}); });
  // the cut edge as one closed ring
  const N = [...node.values()]; if (N.length < 3) return {why: 'the outline crosses no skin'}; if (N.some(q => q.to.length !== 2)) return {why: 'the skin ends inside the outline'};
  const loop = [N[0]]; for (let p = null, q = N[0]; ;) { const x = q.to[0] === p ? q.to[1] : q.to[0]; p = q; q = x; if (q === N[0]) break; loop.push(q); if (loop.length > N.length) return {why: 'open edge'}; }
  if (loop.length !== N.length) return {why: 'more than one edge'};
  const g = new THREE.BufferGeometry(), F = ['getX', 'getY', 'getZ', 'getW'], n = n0 + add.length; g.name = g0.name; g.userData = Object.assign({}, g0.userData); g.morphTargetsRelative = g0.morphTargetsRelative;
  const grow = (A, unit) => { const k = A.itemSize, o = new Float32Array(n * k), S = A.array, sc = A.normalized && !(S instanceof Float32Array) ? Math.pow(2, 8 * S.BYTES_PER_ELEMENT - (S instanceof Int8Array || S instanceof Int16Array ? 1 : 0)) - 1 : 1;
    for (let i = 0; i < n0; i++) for (let c = 0; c < k; c++) o[i * k + c] = A[F[c]](i) / sc;
    add.forEach(([a, b, t], q) => { let l = 0; for (let c = 0; c < k; c++) { const v = o[a * k + c] * (1 - t) + o[b * k + c] * t; o[(n0 + q) * k + c] = v; if (c < 3) l += v * v; } if (unit && l > 0) { l = Math.sqrt(l); for (let c = 0; c < 3; c++) o[(n0 + q) * k + c] /= l; } });
    const r = new THREE.BufferAttribute(o, k); r.name = A.name; return r; };
  for (const nm in g0.attributes) if (nm !== 'skinIndex' && nm !== 'skinWeight') g.setAttribute(nm, grow(g0.attributes[nm], nm === 'normal'));
  for (const nm in g0.morphAttributes) g.morphAttributes[nm] = g0.morphAttributes[nm].map(A => grow(A));
  const sw = grow(g0.attributes.skinWeight).array, SI = g0.attributes.skinIndex, si = new Uint16Array(n * 4); for (let i = 0; i < n0; i++) for (let k = 0; k < 4; k++) si[i * 4 + k] = SI[F[k]](i);
  add.forEach(([a, b, t], q) => { const W = new Map(); [[a, 1 - t], [b, t]].forEach(([i, s]) => { for (let k = 0; k < 4; k++) { const w = sw[i * 4 + k] * s; if (w > 0) W.set(si[i * 4 + k], (W.get(si[i * 4 + k]) || 0) + w); } }); rfBaseTop4(W, si, sw, n0 + q); });
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(out), 1)); if (g0.groups.length) ng.forEach(gr => g.addGroup(gr.start, gr.count, gr.materialIndex));
  return {g, loop, gone, inside}; }
/* the four strongest of a point's bone weights (bone number -> weight), written at point i */
function rfBaseTop4(W, si, sw, i) { const top = [...W].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4), t = top.reduce((a, e) => a + e[1], 0) || 1; for (let k = 0; k < 4; k++) { si[i * 4 + k] = top[k] ? top[k][0] : 0; sw[i * 4 + k] = top[k] ? top[k][1] / t : 0; } }
/* the skin taken out, laid flat (u, v per welded point): a breast hides skin from the front (under the fold), so its
   texture is read from the skin itself: the edge stays where it is, every point inside is the mean of its neighbours */
function rfBaseFlat(T, Q, weld, edge) { const E = new Set(edge.map(i => weld[i])), U = new Map(), NB = new Map(); T.forEach(i => { const w = weld[i]; if (!U.has(w)) { U.set(w, [Q[i * 3], Q[i * 3 + 1]]); NB.set(w, new Map()); } });
  const ln = (a, b) => 1 / Math.max(1e-5, Math.hypot(Q[a * 3] - Q[b * 3], Q[a * 3 + 1] - Q[b * 3 + 1], Q[a * 3 + 2] - Q[b * 3 + 2]));
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3], w = ln(a, b); if (weld[a] === weld[b]) continue; NB.get(weld[a]).set(weld[b], w); NB.get(weld[b]).set(weld[a], w); }
  const F = [...U.keys()].filter(w => !E.has(w)).map(w => [U.get(w), [...NB.get(w)].map(([q, l]) => [U.get(q), l])]);
  for (let it = 0; it < 900; it++) { let mv = 0; for (const [p, L] of F) { let x = 0, y = 0, s = 0; for (const [q, l] of L) { x += q[0] * l; y += q[1] * l; s += l; } if (!s) continue; const nx = p[0] + 1.7 * (x / s - p[0]), ny = p[1] + 1.7 * (y / s - p[1]); mv = Math.max(mv, Math.abs(nx - p[0]), Math.abs(ny - p[1])); p[0] = nx; p[1] = ny; } if (mv < 1e-6) break; }
  return i => U.get(weld[i]); }
/* the body's own breasts taken off its mesh g (its positions + normals change, nothing else). The chest is unrolled round
   its upright axis (mx, zc): u = round it, v = height, d = distance from the axis, both sides in one map. Each column's
   bulge over its own chest line says where a breast is; that skin, a margin round it and the sternum between the two are
   laid on a smooth sheet through the skin round them. A fold hides skin, so the points are first spread flat (rfBaseFlat).
   hp = the points in bind space (updated), arm = the arms' share per point. Returns the height of the bulge (cm), 0 = none */
function rfBaseOff(g, hp, weld, arm, ix, o) { const {mx, hy, cm, bind} = o, C = RF_BASE_CUT, n = hp.length / 3, c = C.CELL * cm, NX = Math.ceil(2 * C.REACH * 1.15 / C.CELL), R0 = C.OWN_R * cm; let zl = 1e9, zh = -1e9;
  for (let i = 0; i < n; i++) if (Math.abs(hp[i * 3] - mx) < 3 * cm && Math.abs(hp[i * 3 + 1] - hy) < 5 * cm) { zl = Math.min(zl, hp[i * 3 + 2]); zh = Math.max(zh, hp[i * 3 + 2]); } if (!(zh - zl > 6 * cm)) return 0;
  const zc = (zl + zh) / 2, Q = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const x = hp[i * 3] - mx, z = hp[i * 3 + 2] - zc; Q[i * 3] = Math.atan2(x, z) * R0; Q[i * 3 + 1] = hp[i * 3 + 1] - hy; Q[i * 3 + 2] = Math.hypot(x, z); }
  const T = []; for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t + 1], e = ix[t + 2]; if (arm[a] + arm[b] + arm[e] > 3 * C.ARM || Math.max(Q[a * 3], Q[b * 3], Q[e * 3]) - Math.min(Q[a * 3], Q[b * 3], Q[e * 3]) > R0) continue; T.push(a, b, e); }
  const M = rfBaseDraw(T, Q, rfBaseMap(NX, c, 0, 0)), mid = k => (k + .5 - NX / 2) * C.CELL, on = new Uint8Array(NX * NX); let top = 0;
  for (let gx = 0; gx < NX; gx++) { const u = Math.abs(mid(gx)); if (u > 19) continue; const b = rfBaseBulge(Array.from({length: NX}, (_, k) => { const y = mid(k); return y > 14 || y < -20 ? -1e9 : M.D[gx * NX + k]; }));
    for (let k = 0; k < NX; k++) { if (mid(k) > 10 || mid(k) < -16) continue; if (b[k] > C.OWN_THR * cm) on[gx * NX + k] = 1; if (u < 14 && Math.abs(mid(k)) < 9) top = Math.max(top, b[k]); } }
  if (top < C.OWN * cm) return 0;
  // the sternum between the two, then the margin round them
  for (let k = 0; k < NX; k++) { let a = -1, b = -1; for (let gx = 0; gx < NX; gx++) if (on[gx * NX + k]) { if (mid(gx) < 0) a = gx; else if (b < 0) b = gx; } if (a >= 0 && b >= 0 && b - a < 14 / C.CELL) for (let gx = a; gx <= b; gx++) on[gx * NX + k] = 1; }
  const grow = (A, r) => { const O = A.slice(), q = Math.ceil(r / C.CELL); for (let gx = 0; gx < NX; gx++) for (let gy = 0; gy < NX; gy++) { if (!A[gx * NX + gy]) continue; for (let a = -q; a <= q; a++) for (let b = -q; b <= q; b++) if (a * a + b * b <= q * q && gx + a >= 0 && gy + b >= 0 && gx + a < NX && gy + b < NX) O[(gx + a) * NX + gy + b] = 1; } return O; };
  const In = grow(on, C.OWN_MARGIN), On = grow(In, 2.5), Kn = new Uint8Array(NX * NX), Z = new Float64Array(NX * NX); for (let k = 0; k < Z.length; k++) if (On[k] && !In[k]) { if (M.A[k] >= 0) { Kn[k] = 1; Z[k] = M.D[k]; } else On[k] = 0; }
  rfBaseFloor(Z, On, Kn, NX, C.OWN_TENSE);
  // other skin of the body lying under this mesh there (a dressed body: the skin under its top) keeps its distance to it
  o.under = p => { const x = p.x - mx, z = p.z - zc, u = Math.atan2(x, z) * R0, w = p.y - hy, r = Math.hypot(x, z), gx = Math.floor(u / c + NX / 2), gy = Math.floor(w / c + NX / 2), k = gx * NX + gy; if (gx < 0 || gy < 0 || gx >= NX || gy >= NX || !In[k] || M.A[k] < 0 || r > M.D[k] + .1 * cm || r < .35 * M.D[k]) return false; const q = r - M.D[k] + rfBaseAt(Z, NX, u / c + NX / 2, w / c + NX / 2), t = u / R0; p.x = mx + Math.sin(t) * q; p.z = zc + Math.cos(t) * q; return true; };
  const cell = i => { const gx = Math.floor(Q[i * 3] / c + NX / 2), gy = Math.floor(Q[i * 3 + 1] / c + NX / 2); return gx < 0 || gy < 0 || gx >= NX || gy >= NX ? -1 : gx * NX + gy; };
  // the skin on it: every triangle of the trunk with a point in there; points it shares with skin outside stay put
  const inn = new Uint8Array(n); for (let i = 0; i < n; i++) { const k = cell(i); if (k >= 0 && In[k] && Q[i * 3 + 2] > .35 * M.D[k] && arm[i] <= C.ARM) inn[i] = 1; } { const W = new Map(); for (let i = 0; i < n; i++) if (inn[i]) W.set(weld[i], 1); for (let i = 0; i < n; i++) if (W.has(weld[i])) inn[i] = 1; }
  const S = [], edge = []; for (let t = 0; t < ix.length; t += 3) { const q = [ix[t], ix[t + 1], ix[t + 2]]; if (!q.some(i => inn[i])) continue; S.push(...q); q.forEach(i => { if (!inn[i]) edge.push(i); }); } if (!S.length) return 0;
  const flat = rfBaseFlat(S, Q, weld, edge), gn = () => { const N = new Float64Array(n * 3); for (let t = 0; t < S.length; t += 3) { const [a, b, e] = [S[t] * 3, S[t + 1] * 3, S[t + 2] * 3], ux = hp[b] - hp[a], uy = hp[b + 1] - hp[a + 1], uz = hp[b + 2] - hp[a + 2], vx = hp[e] - hp[a], vy = hp[e + 1] - hp[a + 1], vz = hp[e + 2] - hp[a + 2]; for (let k = 0; k < 3; k++) { const w = weld[S[t + k]] * 3; N[w] += uy * vz - uz * vy; N[w + 1] += uz * vx - ux * vz; N[w + 2] += ux * vy - uy * vx; } } return N; };
  const G0 = gn(), P = g.attributes.position, Nn = g.attributes.normal, v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), bi = new THREE.Matrix4().copy(bind).invert(), bn = new THREE.Matrix3().getNormalMatrix(bind), bni = new THREE.Matrix3().getNormalMatrix(bi);
  for (let i = 0; i < n; i++) { if (!inn[i]) continue; const f = flat(i); if (!f) continue; const r = rfBaseAt(Z, NX, f[0] / c + NX / 2, f[1] / c + NX / 2), t = f[0] / R0; hp[i * 3] = mx + Math.sin(t) * r; hp[i * 3 + 1] = hy + f[1]; hp[i * 3 + 2] = zc + Math.cos(t) * r; v.fromArray(hp, i * 3).applyMatrix4(bi); P.setXYZ(i, v.x, v.y, v.z); }
  // normals: each changes as much as its triangles turned (the skin outside keeps its own, so no line shows)
  if (Nn) { const G1 = gn(), seen = new Set(S); seen.forEach(i => { if (!inn[i]) return; const w = weld[i] * 3; a.fromArray(G0, w).normalize(); b.fromArray(G1, w).normalize(); if (!(b.lengthSq() > .5)) return; v.fromBufferAttribute(Nn, i).applyMatrix3(bn).normalize().sub(a); if (v.length() > .5) v.set(0, 0, 0); v.add(b).normalize().applyMatrix3(bni).normalize(); Nn.setXYZ(i, v.x, v.y, v.z); }); }
  return top / cm; }
/* the texture islands of the triangles T (3 corner numbers each): isl per triangle, of = corner number -> island. Corners at
   one spot with one texture spot are joined, so only a real cut in the picture parts two islands */
function rfBaseIslands(T, P, uv) { const par = [], id = new Map(), nd = new Map(), root = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }, r = v => Math.round(v * 1e5);
  const node = i => { let n = nd.get(i); if (n == null) { const k = r(P.getX(i)) + ',' + r(P.getY(i)) + ',' + r(P.getZ(i)) + (uv ? ',' + r(uv.getX(i)) + ',' + r(uv.getY(i)) : ''); n = id.get(k); if (n == null) { n = par.length; par.push(n); id.set(k, n); } nd.set(i, n); } return n; };
  for (let t = 0; t < T.length; t += 3) { const a = root(node(T[t])); if (!uv) { par[a] = root(0); } par[root(node(T[t + 1]))] = root(a); par[root(node(T[t + 2]))] = root(a); }
  const of = new Map(); nd.forEach((n, i) => of.set(i, root(n))); return {isl: Int32Array.from({length: T.length / 3}, (_, t) => of.get(T[t * 3])), of}; }
/* twins: points of a base set that stand twice at one spot for their texture (tw = {at: the first, of: whose twin each is}):
   they carry their first one's value, and the shading is worked out as if they were one */
function rfBaseTwin(A, tw) { if (tw) tw.of.forEach((i, q) => A.setXYZ(tw.at + q, A.getX(i), A.getY(i), A.getZ(i))); }
function rfBaseNormals(g, tw) { if (!tw) { g.computeVertexNormals(); return; } const P = g.attributes.position, ix = g.index, n = P.count, N = new Float32Array(n * 3), w = i => i >= tw.at ? tw.of[i - tw.at] : i, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < ix.count; t += 3) { const q = [w(ix.getX(t)), w(ix.getX(t + 1)), w(ix.getX(t + 2))]; a.fromBufferAttribute(P, q[0]); b.fromBufferAttribute(P, q[1]).sub(a); c.fromBufferAttribute(P, q[2]).sub(a); b.cross(c); q.forEach(i => { N[i * 3] += b.x; N[i * 3 + 1] += b.y; N[i * 3 + 2] += b.z; }); }
  for (let i = 0; i < n; i++) a.fromArray(N, i * 3).normalize().toArray(N, i * 3); const A = new THREE.BufferAttribute(N, 3); rfBaseTwin(A, tw); g.setAttribute('normal', A); }
/* welded number per point (points at one spot share the first one's) */
function rfBaseWeld(hp, q) { const n = hp.length / 3, K = new Map(), W = new Int32Array(n); for (let i = 0; i < n; i++) { const k = Math.round(hp[i * 3] / q) + ',' + Math.round(hp[i * 3 + 1] / q) + ',' + Math.round(hp[i * 3 + 2] / q); let r = K.get(k); if (r == null) K.set(k, r = i); W[i] = r; } return W; }
function rfBaseScene(scene, rig) { rfBaseUndo(scene); if (rig) RF_BASE_FAILED.delete(rig); const cfg = rfBaseCfg(rig && rig.breast_base); if (!cfg) return 0; scene.updateMatrixWorld(true);
  const B = rfBoneMap(scene), chest = B.Spine2 || B.Spine1 || B.Spine; if (!chest) { console.warn('breast base: no chest bone'); return 0; }
  // the body's skin, world space at rest (bind = rest at load)
  const skins = rfMeshes(scene).filter(m => m.isSkinnedMesh && m.visible && !RF_NOT_SKIN.test(m.name) && !m.userData.rfBaseMesh), v = new THREE.Vector3(); if (!skins.length) return 0;
  const world = m => { const P = m.geometry.attributes.position, a = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix).toArray(a, i * 3); return a; };
  let y0 = 1e9, y1 = -1e9, xs = 0, xn = 0; const WP = skins.map(world); WP.forEach(a => { for (let i = 0; i < a.length; i += 3) { y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); xs += a[i]; xn++; } });
  const H = y1 - y0, mx = xs / xn, cm = H / 168;   // 1 cm on a 1.68 m body (sizes follow the body's height)
  const RC = RF_BASE_CUT, py = B.pectoralL ? B.pectoralL.getWorldPosition(new THREE.Vector3()).y : y0 + .72 * H, hy = py + cfg.lift * cm, tri = g => g.index ? g.index.array : Uint32Array.from({length: g.attributes.position.count}, (_, i) => i);
  // the chest's half width at nipple height (the skin within 2 cm of that height, front half of the body)
  let zf = -1e9; WP.forEach(a => { for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i + 1] - hy) < 2 * cm && Math.abs(a[i] - mx) < 6 * cm) zf = Math.max(zf, a[i + 2]); });
  // walking out from the middle along that height, 1 cm columns: the chest ends where its front has turned 8 cm back or there is a gap (an arm beside it is not the chest)
  const colZ = new Map(); WP.forEach(a => { for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i + 1] - hy) < 1 * cm) { const k = Math.round((a[i] - mx) / cm); if (!(colZ.get(k) > a[i + 2])) colZ.set(k, a[i + 2]); } });
  const side = sg => { let e = 0; for (let k = 0; k < 40; k++) { const z = colZ.get(sg * k); if (z == null || z < zf - 8 * cm) break; e = k; } return e * cm; };
  let half = .5 * (side(1) + side(-1));
  // the body mesh the chest is on: the one most of the chest's front belongs to
  const NF = Math.ceil(56 / RC.CELL), front = () => rfBaseMap(NF, RC.CELL * cm, mx, hy), F0 = front(); skins.forEach((m, k) => rfBaseDraw(tri(m.geometry), WP[k], F0, k));
  if (!(half > 6 * cm)) { const row = NF >> 1, walk = sg => { let e = 0; for (let q = 1; q < NF / 2 - 1; q++) { const z = F0.D[(row + sg * q) * NF + row]; if (z < zf - 8 * cm) break; e = q; } return e * F0.c; }; half = .5 * (walk(1) + walk(-1)); if (!(half > 4 * cm)) half = 15 * cm; }   // a coarse body has too few points at that height: read off its triangles
  const cnt = skins.map(() => 0); for (let gx = 0; gx < NF; gx++) for (let gy = 0; gy < NF; gy++) { const k = F0.A[gx * NF + gy]; if (k >= 0 && Math.hypot(gx + .5 - NF / 2, gy + .5 - NF / 2) * RC.CELL < 14) cnt[k]++; }
  const hi0 = cnt.indexOf(Math.max(...cnt)); if (hi0 < 0 || !cnt[hi0]) return 0; const host = skins[hi0], g00 = host.geometry; if (!g00.attributes.skinIndex || !g00.attributes.skinWeight) return 0;
  const hb = host.skeleton.bones, limbOf = B => B.map(b => /^(Left|Right)(Arm|ForeArm|Hand)/.test(rtCanon(rtRole(b).name))), bindI = new THREE.Matrix4().copy(host.bindMatrix).invert(), bindN = new THREE.Matrix3().getNormalMatrix(host.bindMatrix), bindNI = new THREE.Matrix3().getNormalMatrix(bindI);
  const armOf = (g, m) => { const limb = limbOf((m || host).skeleton.bones), n = g.attributes.position.count, A = new Float32Array(n), I = g.attributes.skinIndex, S = g.attributes.skinWeight, q = S.normalized && !(S.array instanceof Float32Array) ? 1 / (S.array instanceof Uint8Array ? 255 : 65535) : 1; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (limb[rfComp(I, i, k)]) A[i] += q * rfComp(S, i, k); return A; };
  // a breast of its own comes off first (on a copy of the mesh: the same lists, its own positions and normals)
  { const g = new THREE.BufferGeometry(); g.name = g00.name; g.index = g00.index; g.userData = Object.assign({}, g00.userData); g.morphTargetsRelative = g00.morphTargetsRelative; Object.assign(g.attributes, g00.attributes); Object.assign(g.morphAttributes, g00.morphAttributes); g00.groups.forEach(q => g.addGroup(q.start, q.count, q.materialIndex));
    ['position', 'normal'].forEach(nm => { const A = g00.attributes[nm]; if (!A) return; const o = new Float32Array(A.count * 3); for (let i = 0; i < A.count; i++) v.fromBufferAttribute(A, i).toArray(o, i * 3); g.setAttribute(nm, new THREE.BufferAttribute(o, 3)); });
    const OO = {mx, hy, cm, bind: host.bindMatrix}, hp = world(host), off = rfBaseOff(g, hp, rfBaseWeld(hp, .002 * cm), armOf(g00), tri(g00), OO); host.geometry = g; RF_BASE_OLD.set(host, g00);
    if (off && OO.under) skins.forEach((m, k) => { if (m === host || !m.geometry.attributes.skinIndex) return; const og = m.geometry, W0 = WP[k], arm = armOf(og, m), o = new Float32Array(W0.length), bi = new THREE.Matrix4().copy(m.bindMatrix).invert(); let mv = 0;
      for (let i = 0; i < W0.length / 3; i++) { v.fromArray(W0, i * 3); if (arm[i] <= RC.ARM && OO.under(v)) { mv++; v.applyMatrix4(bi); } else v.fromBufferAttribute(og.attributes.position, i); v.toArray(o, i * 3); }
      if (!mv) return; const q = og.clone(); q.userData = og.userData; q.setAttribute('position', new THREE.BufferAttribute(o, 3)); m.geometry = q; RF_BASE_OLD.set(m, og); });
    if (rfBaseScene.dbg) rfBaseScene.dbg.push({off}); }
  // skin left on a breast bone of the body's own (its swing would pull the cut edge off the set) goes to the chest that bone hangs on
  { const g = host.geometry, to = hb.map((b, i) => { if (!RF_BASE_OWN.test(b.name)) return i; let q = b.parent; while (q && (RF_BASE_OWN.test(q.name) || hb.indexOf(q) < 0)) q = q.parent; const k = q ? hb.indexOf(q) : hb.indexOf(chest); return k >= 0 ? k : i; });
    if (to.some((k, i) => k !== i)) { const I = g.attributes.skinIndex, S = g.attributes.skinWeight, n = I.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), W = new Map(), one = S.normalized && !(S.array instanceof Float32Array) ? 1 / (S.array instanceof Uint8Array ? 255 : 65535) : 1;
      for (let i = 0; i < n; i++) { W.clear(); let mv = false; for (let k = 0; k < 4; k++) { const w = rfComp(S, i, k) * one, b = rfComp(I, i, k); si[i * 4 + k] = b; sw[i * 4 + k] = w; if (w > 0) { if (to[b] !== b) mv = true; W.set(to[b], (W.get(to[b]) || 0) + w); } } if (mv) rfBaseTop4(W, si, sw, i); }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); } }
  let made = 0; const sheets = [];
  [['pectoralL', 1], ['pectoralR', -1]].forEach(([jn, s]) => { const g0 = host.geometry, hp = world(host), hn = hp.length / 3, ix = tri(g0), own = B[jn], cx = mx + s * cfg.spacing / 100 * half, cy = (own ? own.getWorldPosition(new THREE.Vector3()).y : y0 + .72 * H) + cfg.lift * cm;
    const no = why => { console.warn('breast base ' + jn + ': ' + why); };
    const W = cfg.width * cm, Hh = cfg.height * cm, P = cfg.proj * cm, am = .44 * W, bu = .55 * Hh, bd = .45 * Hh, ax = .05 * W, ay = cfg.droop * Hh * .3, al = .56 * W;   // droop: how high the sack's middle sits before gravity (the physics brings it down)
    const F1 = rfBaseDraw(ix, hp, front()), at = x => Math.max(0, Math.min(NF - 1, Math.floor(x / F1.c + NF / 2))), z0 = F1.D[at(cx - mx) * NF + at(cy - hy)]; if (z0 < -1e8) return no('no skin at its middle');
    // the frame the outline is drawn in: u toward the armpit along the chest wall, v up, d out of the chest. Turned
    // outward from straight ahead, so the skin round the side of the ribs is seen too
    const tl = RC.TILT * Math.PI / 180, eu = new THREE.Vector3(Math.cos(tl) * s, 0, -Math.sin(tl)), en = new THREE.Vector3(Math.sin(tl) * s, 0, Math.cos(tl)), O = new THREE.Vector3(cx, cy, z0);
    const FQ = new Float32Array(hp.length); for (let i = 0; i < hn; i++) { const x = hp[i * 3] - O.x, y = hp[i * 3 + 1] - O.y, z = hp[i * 3 + 2] - O.z; FQ[i * 3] = x * eu.x + z * eu.z; FQ[i * 3 + 1] = y; FQ[i * 3 + 2] = x * en.x + z * en.z; }
    const toW = (u, w, d, o) => o.set(O.x + eu.x * u + en.x * d, O.y + w, O.z + eu.z * u + en.z * d);
    const weld = rfBaseWeld(hp, .002 * cm), arm = armOf(g0);
    // the trunk's skin round it (no arm, nothing behind) as a depth map in that frame
    const R = RC.REACH * cm, c = RC.CELL * cm, NX = Math.ceil(2 * R / c), T0 = [], TI = []; for (let t = 0; t < ix.length; t += 3) { let ok = true; for (let k = 0; k < 3; k++) { const i = ix[t + k]; if (arm[i] > .6 || FQ[i * 3 + 2] < -14 * cm || Math.abs(FQ[i * 3]) > 1.5 * R || Math.abs(FQ[i * 3 + 1]) > 1.5 * R) { ok = false; break; } } if (ok) { T0.push(ix[t], ix[t + 1], ix[t + 2]); TI.push(t / 3); } }
    const M = rfBaseDraw(T0, FQ, rfBaseMap(NX, c, 0, 0)), cell = (u, w) => { const gx = Math.floor((u + NX * c / 2) / c), gy = Math.floor((w + NX * c / 2) / c); return gx < 0 || gy < 0 || gx >= NX || gy >= NX ? -1 : gx * NX + gy; };
    const k0 = cell(0, 0), seed0 = M.A[k0]; if (seed0 < 0) return no('no skin at its middle');
    const soft = new Uint8Array(T0.length / 3), face = new Float32Array(T0.length / 3); { const a = new THREE.Vector3(), b = new THREE.Vector3(), q = (i, o) => o.fromArray(FQ, i * 3);
      for (let t = 0; t < face.length; t++) { const i = T0[t * 3], j = T0[t * 3 + 1], k = T0[t * 3 + 2]; q(j, a).sub(q(i, v)); q(k, b).sub(v); a.cross(b).normalize(); face[t] = Math.abs(a.z); soft[t] = arm[i] + arm[j] + arm[k] > 3 * RC.ARM ? 1 : 0; } }   // how far each triangle faces the outline's view; skin the arm carries
    // the outline round the middle (ax, ay), per angle: footprint + skirt; never over the
    // midline, off the trunk's skin or onto the arm. The footprint itself gives way where there is no room for it
    const NA = RC.ANG, rim = new Float32Array(NA), lim = new Float32Array(NA), hr = new Float32Array(NA);
    { const E = []; for (let q = 0; q < 720; q++) { const th = q / 360 * Math.PI, co = Math.cos(th), sn = Math.sin(th), x = co * (co > 0 ? al : am) - ax, y = sn * (sn > 0 ? bu : bd) - ay; E.push([((Math.atan2(y, x) / (2 * Math.PI) + 1) * NA) % NA, Math.hypot(x, y)]); }
      for (let a = 0; a < NA; a++) { let b = null, d0 = 1e9; for (const e of E) { const d = Math.abs(((e[0] - a + NA * 1.5) % NA) - NA / 2); if (d < d0) { d0 = d; b = e; } } rim[a] = b[1]; } }
    for (let a = 0; a < NA; a++) { const co = Math.cos(a / NA * 2 * Math.PI), sn = Math.sin(a / NA * 2 * Math.PI); let r = 0; for (; r < R - 2 * cm; r += .5 * c) { const u = ax + co * r, w = ay + sn * r, k = cell(u, w); if (k < 0 || M.A[k] < 0 || soft[M.A[k]] || face[M.A[k]] < RC.FACE || (toW(u, w, M.D[k], v).x - mx) * s < RC.MID * cm) break; }
      lim[a] = Math.max(1.5 * cm, r - .5 * cm); hr[a] = rim[a] * RC.SKIRT; }
    const ease = (A, n) => { for (let it = 0; it < n; it++) { const Bq = A.slice(); for (let a = 0; a < NA; a++) A[a] = .5 * Bq[a] + .25 * (Bq[(a + 1) % NA] + Bq[(a + NA - 1) % NA]); } };
    { const q = hr.slice(); for (let a = 0; a < NA; a++) for (let d = -2; d <= 2; d++) hr[a] = Math.max(hr[a], q[(a + d + NA) % NA]); const l = lim.slice(); for (let a = 0; a < NA; a++) for (let d = -2; d <= 2; d++) lim[a] = Math.min(lim[a], l[(a + d + NA) % NA]); }
    for (let a = 0; a < NA; a++) hr[a] = Math.min(hr[a], lim[a]); ease(hr, 6);
    for (let a = 0; a < NA; a++) rim[a] = Math.min(rim[a], RC.KEEP * hr[a]); ease(rim, 2);
    const fr = (x, y) => { const d = Math.hypot(x - ax, y - ay) - rfBaseRad(hr, x - ax, y - ay); return Math.abs(d) < .02 * cm ? .02 * cm : d; }, fi = i => fr(FQ[i * 3], FQ[i * 3 + 1]);
    const X = rfBaseCut(g0, weld, i => fi(i), (i, o) => { let a = 0, b = 1; for (let it = 0; it < 14; it++) { const t = (a + b) / 2, x = FQ[i * 3] * (1 - t) + FQ[o * 3] * t, y = FQ[i * 3 + 1] * (1 - t) + FQ[o * 3 + 1] * t; if (Math.hypot(x - ax, y - ay) < rfBaseRad(hr, x - ax, y - ay)) a = t; else b = t; } return Math.max(.01, Math.min(.99, (a + b) / 2)); }, TI[seed0]);
    if (X.why) return no(X.why);
    const G = X.g, gp = G.attributes.position, gn = G.attributes.normal, GQ = new Float32Array(gp.count * 3); GQ.set(FQ); for (let i = hn; i < gp.count; i++) { v.fromBufferAttribute(gp, i).applyMatrix4(host.bindMatrix).sub(O); GQ[i * 3] = v.dot(eu); GQ[i * 3 + 1] = v.y; GQ[i * 3 + 2] = v.dot(en); }
    // the chest sheet: the skin round the hole is known (a band of 2.5 cm), inside is drawn through it
    const Z = new Float64Array(NX * NX), On = new Uint8Array(NX * NX), Kn = new Uint8Array(NX * NX); for (let gx = 0; gx < NX; gx++) for (let gy = 0; gy < NX; gy++) { const k = gx * NX + gy, u = (gx + .5 - NX / 2) * c, w = (gy + .5 - NX / 2) * c, d = Math.hypot(u - ax, w - ay) - rfBaseRad(hr, u - ax, w - ay); if (d > 2.5 * cm) continue; On[k] = 1; if (d > 0 && M.A[k] >= 0) { Kn[k] = 1; Z[k] = M.D[k]; } }
    X.loop.forEach(q => { const i = q.at[0], k = cell(GQ[i * 3], GQ[i * 3 + 1]); if (k >= 0) { On[k] = Kn[k] = 1; Z[k] = GQ[i * 3 + 2]; } }); rfBaseFloor(Z, On, Kn, NX, RC.TENSE); if (rfBaseScene.dbg) rfBaseScene.dbg.push({jn, own: !!own, hr: Array.from(hr, x => +(x / cm).toFixed(1)), lim: Array.from(lim, x => +(x / cm).toFixed(1)), rim: Array.from(rim, x => +(x / cm).toFixed(1)), loop: X.loop.length});
    const flo = (u, w) => rfBaseAt(Z, NX, u / c + NX / 2, w / c + NX / 2), floN = (u, w, o) => { const e = .8 * cm, a = (flo(u + e, w) - flo(u - e, w)) / (2 * e), b = (flo(u, w + e) - flo(u, w - e)) / (2 * e); return o.copy(en).addScaledVector(eu, -a).setY(o.y - b).normalize(); };
    // the body's own points inside the hole lie on that sheet from now on (nothing draws them; clothes read them)
    X.inside.forEach(i => { toW(FQ[i * 3], FQ[i * 3 + 1], flo(FQ[i * 3], FQ[i * 3 + 1]), v).applyMatrix4(bindI); gp.setXYZ(i, v.x, v.y, v.z); if (gn) { floN(FQ[i * 3], FQ[i * 3 + 1], v).applyMatrix3(bindNI).normalize(); gn.setXYZ(i, v.x, v.y, v.z); } });
    // ---- the breast: rings from the nipple to the footprint's rim, a skirt on the sheet, then the cut edge itself
    const n = new THREE.Vector3(Math.sin(s * cfg.out_deg * Math.PI / 180), 0, Math.cos(cfg.out_deg * Math.PI / 180)).normalize(), NR = 20, NS = 110; let gap = 0; for (let a = 0; a < NA; a++) gap = Math.max(gap, hr[a] - rim[a]);
    const NK = Math.max(4, Math.min(16, Math.ceil(gap / (RC.RING * cm)))), pos = [], nor = [], UV = [], idx = [], shr = [], SR = [], base = [];
    // the unloaded sack (no gravity yet): a full round dome (MEM_PROF .6: near a half ball, so the far part has the skin
    // to round out into a bulb; a pointed bell made a cone leaning and a peak lying back), the same all round. Its
    // standing shape is not drawn: the physics hangs it (rfMemSettle)
    const prof = (sr) => P * Math.pow(Math.max(0, 1 - sr * sr), RF_FLESH.MEM_PROF), nip = (d) => cfg.nipple * (.55 * cm * Math.exp(-Math.pow(d / (.55 * cm), 2)) + .12 * cm * Math.exp(-Math.pow(d / (1.9 * cm), 2)));
    const nl = X.loop.length, LP = X.loop.map(q => { const i = q.at[0]; return {i, at: q.at, u: GQ[i * 3], w: GQ[i * 3 + 1], p: v.fromBufferAttribute(gp, i).applyMatrix4(host.bindMatrix).clone(), n: q.at.reduce((a, j) => a.add(new THREE.Vector3().fromBufferAttribute(gn, j)), new THREE.Vector3()).applyMatrix3(bindN).normalize()}; });
    LP.forEach(q => { q.a = (Math.atan2(q.w - ay, q.u - ax) / (2 * Math.PI) + 1) % 1; }); { let tw = 0; for (let i = 0; i < nl; i++) { let d = LP[(i + 1) % nl].a - LP[i].a; tw += d - Math.round(d); } if (tw < 0) LP.reverse(); let b = 0; LP.forEach((q, i) => { if (q.a < LP[b].a) b = i; }); LP.push(...LP.splice(0, b)); }
    // how the body's own normal at the edge differs from the sheet's: carried into the skirt, easing out over NRM cm
    const dN = Array.from({length: NA}, () => new THREE.Vector3()), t3 = new THREE.Vector3(); LP.forEach(q => { q.d = q.n.clone().sub(floN(q.u, q.w, t3)); });
    for (let a = 0; a < NA; a++) { let i = LP.findIndex(q => q.a * NA >= a); const q1 = LP[(i < 0 ? 0 : i)], q0 = LP[(i < 0 ? nl : i) - 1 < 0 ? nl - 1 : (i < 0 ? nl : i) - 1], w = ((q1.a - q0.a) + 1) % 1 || 1, t = (((a / NA - q0.a) + 1) % 1) / w; dN[a].copy(q0.d).lerp(q1.d, Math.max(0, Math.min(1, t))); }
    const put = (u, w, z, sh, sr) => { toW(u, w, flo(u, w), v); base.push(v.x, v.y, v.z); v.addScaledVector(n, z); pos.push(v.x, v.y, v.z); UV.push(u, w); shr.push(sh); SR.push(sr);
      floN(u, w, v); const e = rfBaseRad(hr, u - ax, w - ay) - Math.hypot(u - ax, w - ay), k = 1 - rfFleshSm(0, RC.NRM * cm, e); if (k > 0) { const a = (Math.atan2(w - ay, u - ax) / (2 * Math.PI) + 1) * NA, i = Math.floor(a); v.addScaledVector(dN[i % NA], k * (1 - a + i)).addScaledVector(dN[(i + 1) % NA], k * (a - i)).normalize(); } nor.push(v.x, v.y, v.z); };
    put(ax, ay, prof(0) + nip(0), 1, 0);
    // rings with points about as far apart round as between rings (6 at the first, more outward): even triangles, so
    // the skin is as stiff every way (a fixed count would make thin slivers round the nipple: stiff hoops, a cone)
    const nsR = (r) => Math.max(6, Math.round(NS * Math.min(r, NR) / NR)), r0 = [0, 1]; for (let r = 1; r <= NR + NK; r++) r0.push(r0[r] + nsR(r));
    for (let r = 1; r <= NR + NK; r++) for (let q = 0, NQ = nsR(r); q < NQ; q++) { const th = q / NQ * Math.PI * 2, co = Math.cos(th), sn = Math.sin(th), rr = rfBaseRad(rim, co, sn), sk = (r - NR) / (NK + 1), d = r <= NR ? rr * r / NR : rr + (rfBaseRad(hr, co, sn) - rr) * sk;
      // the share of the joint: none at the cut edge, whole EASE cm in. The arm or shoulder moves the edge by centimetres
      // against the chest: the breast's outer part has to take that up, a narrow skirt alone would crumple
      put(ax + co * d, ay + sn * d, r < NR ? prof(r / NR) + nip(d) : 0, rfFleshSm(0, RC.EASE * cm, rfBaseRad(hr, co, sn) - d), r <= NR ? r / NR : 1 + .25 * sk); }
    const e0 = pos.length / 3; LP.forEach(q => { pos.push(q.p.x, q.p.y, q.p.z); base.push(q.p.x, q.p.y, q.p.z); nor.push(q.n.x, q.n.y, q.n.z); UV.push(q.u, q.w); shr.push(0); SR.push(1.25); });
    const ring = (r, q) => r0[r] + (q % nsR(r)); for (let q = 0; q < nsR(1); q++) idx.push(0, ring(1, q), ring(1, q + 1));
    const zip = (n1, n2, A1, A2, a1, a2) => { let a = 0, b = 0; while (a < n1 || b < n2) { if (b >= n2 || (a < n1 && a1(a + 1) < a2(b + 1))) { idx.push(A1(a), A2(b), A1(a + 1)); a++; } else { idx.push(A1(a), A2(b), A2(b + 1)); b++; } } };   // two rings stitched by angle
    for (let r = 1; r < NR + NK; r++) { const n1 = nsR(r), n2 = nsR(r + 1); zip(n1, n2, a => ring(r, a), b => ring(r + 1, b), a => a / n1, b => b / n2); }
    { const n1 = nsR(NR + NK), A = []; let last = -1; LP.forEach(q => { let a = q.a; while (a < last - .5) a += 1; A.push(last = Math.max(a, last)); }); A.push(A[0] + 1); zip(n1, nl, a => ring(NR + NK, a), b => e0 + b % nl, a => a / n1, b => A[b]); }   // the last ring to the cut edge
    { const a = new THREE.Vector3().fromArray(pos, 0), b = new THREE.Vector3().fromArray(pos, idx[1] * 3), c2 = new THREE.Vector3().fromArray(pos, idx[2] * 3); if (b.sub(a).cross(c2.sub(a)).dot(n) < 0) for (let t = 0; t < idx.length; t += 3) { const x = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = x; } }   // face out
    const nv = pos.length / 3, g = new THREE.BufferGeometry(), dup = [];
    // texture spot, vertex colour ...: read off the skin that was there
    { const T = X.gone, cl = 1 * cm, Gd = new Map(), key = (a, b) => a + ',' + b, from = new Int32Array(nv), bc = new Float32Array(nv * 3), {isl, of: ofI} = rfBaseIslands(T, gp, G.attributes.uv), TU = new Float32Array(T.length * 2); T.forEach((i, k) => { TU[k * 2] = GQ[i * 3]; TU[k * 2 + 1] = GQ[i * 3 + 1]; });
      for (let t = 0; t < T.length; t += 3) { const q = t * 2; for (let a = Math.floor(Math.min(TU[q], TU[q + 2], TU[q + 4]) / cl); a <= Math.floor(Math.max(TU[q], TU[q + 2], TU[q + 4]) / cl); a++) for (let b = Math.floor(Math.min(TU[q + 1], TU[q + 3], TU[q + 5]) / cl); b <= Math.floor(Math.max(TU[q + 1], TU[q + 3], TU[q + 5]) / cl); b++) { const k = key(a, b); let l = Gd.get(k); if (!l) Gd.set(k, l = []); l.push(t); } }
      const find = (x, y, I) => { const fx = Math.floor(x / cl), fy = Math.floor(y / cl); let bw = -1e9, r0 = null;   // the taken-out triangle at (x, y), of island I (-1 = any), else the nearest one's border
        for (let r = 0; r <= 6 && bw < -1e-3; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const l = Gd.get(key(fx + a, fy + b)); if (!l) continue; for (const t of l) { if (I >= 0 && isl[t / 3] !== I) continue; const q = t * 2, d = (TU[q + 2] - TU[q]) * (TU[q + 5] - TU[q + 1]) - (TU[q + 4] - TU[q]) * (TU[q + 3] - TU[q + 1]); if (Math.abs(d) < 1e-14) continue;
            const l1 = ((TU[q + 2] - x) * (TU[q + 5] - y) - (TU[q + 4] - x) * (TU[q + 3] - y)) / d, l2 = ((TU[q + 4] - x) * (TU[q + 1] - y) - (TU[q] - x) * (TU[q + 5] - y)) / d, l3 = 1 - l1 - l2;
            let c1 = Math.max(0, l1), c2 = Math.max(0, l2), c3 = Math.max(0, l3); const z = c1 + c2 + c3; c1 /= z; c2 /= z; c3 /= z; const m = -Math.hypot(c1 * TU[q] + c2 * TU[q + 2] + c3 * TU[q + 4] - x, c1 * TU[q + 1] + c2 * TU[q + 3] + c3 * TU[q + 5] - y) / cl; if (m > bw) { bw = m; r0 = [t, c1, c2, c3]; } } }
        return r0; };
      const own = new Int32Array(nv), set = (i, r) => { from[i] = r[0]; bc[i * 3] = r[1]; bc[i * 3 + 1] = r[2]; bc[i * 3 + 2] = r[3]; };
      for (let i = 0; i < nv; i++) { if (i >= e0) { own[i] = ofI.get(LP[i - e0].i) ?? -1; continue; } const r = find(UV[i * 2], UV[i * 2 + 1], -1); if (r) { set(i, r); own[i] = isl[r[0] / 3]; } }
      // a triangle over a cut in the body's texture (its corners in two islands of the picture) would draw everything between
      // them: it is given to one island, a corner of the other gets a twin there (the same point, its own texture spot)
      const tw = new Map(); for (let q = 0; q < idx.length; q += 3) { const c = [idx[q], idx[q + 1], idx[q + 2]], o = c.map(i => own[i]); if (o[0] === o[1] && o[1] === o[2]) continue;
        const r = find((UV[c[0] * 2] + UV[c[1] * 2] + UV[c[2] * 2]) / 3, (UV[c[0] * 2 + 1] + UV[c[1] * 2 + 1] + UV[c[2] * 2 + 1]) / 3, -1); if (!r) continue; const I = isl[r[0] / 3];
        for (let e = 0; e < 3; e++) { if (o[e] === I) continue; const i = c[e], ky = i + ',' + I; let d = tw.get(ky); if (d == null) { const j = i >= e0 ? LP[i - e0].at.find(a => ofI.get(a) === I) : null, f = j == null ? find(UV[i * 2], UV[i * 2 + 1], I) : null; if (j == null && !f) continue; d = nv + dup.length; dup.push({i, j, f}); tw.set(ky, d); } idx[q + e] = d; } }
      for (const nm in G.attributes) { if (/^(position|normal|tangent|skinIndex|skinWeight)$/.test(nm)) continue; const A = G.attributes[nm], k = A.itemSize, o = new Float32Array((nv + dup.length) * k), mix = (t, a, b, c, e) => a * A.array[T[t] * k + e] + b * A.array[T[t + 1] * k + e] + c * A.array[T[t + 2] * k + e];
        for (let e = 0; e < k; e++) { for (let i = 0; i < nv; i++) o[i * k + e] = i >= e0 ? A.array[LP[i - e0].i * k + e] : mix(from[i], bc[i * 3], bc[i * 3 + 1], bc[i * 3 + 2], e); dup.forEach((d, q) => { o[(nv + q) * k + e] = d.j != null ? A.array[d.j * k + e] : mix(d.f[0], d.f[1], d.f[2], d.f[3], e); }); }
        g.setAttribute(nm, new THREE.BufferAttribute(o, k)); } }
    // the joint it rides: the body's own pectoral joint, else one made under the chest (behind the breast's middle)
    let jb = own; if (!jb) { jb = new THREE.Bone(); jb.name = jn; jb.userData.rfAdded = true; jb.userData.rtOwn = true; jb.userData.rfBaseBone = true; chest.add(jb); chest.updateMatrixWorld(true);
      jb.position.copy(chest.worldToLocal(toW(0, 0, flo(0, 0), new THREE.Vector3()).addScaledVector(n, -2 * cm))); jb.updateMatrixWorld(true); B[jn] = jb; }
    // the skinning: at the edge the body's own, to the last digit; over the skirt the edge's weights run on inward (each
    // by nearness) and hand over to the joint, so the shoulder and arm move it as they move the chest round it
    const HB = hb.includes(jb) ? hb.slice() : [...hb, jb], ji = HB.indexOf(jb), si = new Uint16Array((nv + dup.length) * 4), sw = new Float32Array((nv + dup.length) * 4), gi = G.attributes.skinIndex.array, gw = G.attributes.skinWeight.array;
    for (let i = 0; i < nv; i++) { if (i >= e0) { const q = LP[i - e0].i; for (let k = 0; k < 4; k++) { si[i * 4 + k] = gi[q * 4 + k]; sw[i * 4 + k] = gw[q * 4 + k]; } continue; }
      const Wm = new Map(shr[i] > 0 ? [[ji, shr[i]]] : []); if (shr[i] < 1) { let t = 0; const L = LP.map(q => { const w = 1 / Math.pow((q.p.x - pos[i * 3]) ** 2 + (q.p.y - pos[i * 3 + 1]) ** 2 + (q.p.z - pos[i * 3 + 2]) ** 2 + .01 * cm * cm, 1.5); t += w; return w; });
        LP.forEach((q, e) => { for (let k = 0; k < 4; k++) { const w = gw[q.i * 4 + k] * L[e] / t * (1 - shr[i]); if (w > 0) Wm.set(gi[q.i * 4 + k], (Wm.get(gi[q.i * 4 + k]) || 0) + w); } }); }
      rfBaseTop4(Wm, si, sw, i); }
    // into the body mesh's own space, on the body's own binds: the same point with the same weights lands on the same spot
    for (let i = 0; i < nv; i++) { if (i >= e0) { const q = LP[i - e0].i; for (let k = 0; k < 3; k++) pos[i * 3 + k] = gp.array[q * 3 + k]; } else v.fromArray(pos, i * 3).applyMatrix4(bindI).toArray(pos, i * 3); v.fromArray(nor, i * 3).applyMatrix3(bindNI).normalize().toArray(nor, i * 3); }
    dup.forEach((d, q) => { const i = d.i, o = nv + q; for (let k = 0; k < 3; k++) { pos.push(pos[i * 3 + k]); base.push(base[i * 3 + k]); } for (let k = 0; k < 4; k++) { si[o * 4 + k] = si[i * 4 + k]; sw[o * 4 + k] = sw[i * 4 + k]; } SR.push(SR[i]); });
    const twin = dup.length ? {at: nv, of: Uint32Array.from(dup, d => d.i)} : null;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); rfBaseNormals(g, twin); { const N = g.attributes.normal, t = new THREE.Vector3(); for (let i = 0; i < nv; i++) { const k = rfFleshSm(.8, 1, SR[i]); if (k > 0) { t.fromBufferAttribute(N, i).lerp(v.fromArray(nor, i * 3), k).normalize(); N.setXYZ(i, t.x, t.y, t.z); } } for (let i = e0; i < nv; i++) N.setXYZ(i, nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); rfBaseTwin(N, twin); }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    host.geometry = G; G.userData.rfCut0 = g00.attributes.position.count;   // the points as modelled: saved dents name those (skindent.js)
    const hg = g0.groups, mat = (Array.isArray(host.material) ? host.material[(hg.find(q => q.count > 0) || {materialIndex: 0}).materialIndex || 0] : host.material).clone(); mat.skinning = true; mat.morphTargets = false;
    const sm = new THREE.SkinnedMesh(g, mat); sm.name = 'PB_BreastBase_' + (s > 0 ? 'L' : 'R'); sm.userData.rfBaseMesh = true; sm.frustumCulled = false; sm.position.copy(host.position); sm.quaternion.copy(host.quaternion); sm.scale.copy(host.scale);
    g.userData.rfBase = {joint: jn, SR: Float32Array.from(SR), under: {hostName: host.name}, twin, edge: {at: e0, to: Uint32Array.from(LP, q => q.i)}}; sheets.push({g, base, idx});
    host.parent.add(sm); sm.updateMatrixWorld(true); sm.bind(new THREE.Skeleton(HB, HB.map(b => { const k = hb.indexOf(b); return k >= 0 ? host.skeleton.boneInverses[k].clone() : new THREE.Matrix4().copy(b.matrixWorld).invert(); })), host.bindMatrix.clone()); made++; });
  if (made < 2) { rfBaseFail(scene, rig); console.warn('breast base: could not join both sides, the body is left as modelled'); return 0; }
  // the chest as it is now (the cut body and the sheets) seen from the front: the wall the sacks and the clothes lie on
  if (made) { const M = front(); rfBaseDraw(tri(host.geometry), world(host), M); sheets.forEach(q => rfBaseDraw(q.idx, q.base, M)); const nx = M.NX, Z = M.D;
    for (let pass = 0; pass < nx && Z.some(z => z < -1e8); pass++) { const Y = Z.slice(); let any = 0; for (let k = 0; k < Z.length; k++) { if (Y[k] > -1e8) continue; let a = 0, q = 0; [k >= nx ? k - nx : -1, k + nx < Z.length ? k + nx : -1, k % nx ? k - 1 : -1, k % nx < nx - 1 ? k + 1 : -1].forEach(j => { if (j >= 0 && Y[j] > -1e8) { a += Y[j]; q++; } }); if (q) { Z[k] = a / q; any = 1; } } if (!any) break; }
    const body = {x0: M.u0 - nx * M.c / 2, yb: M.v0 - nx * M.c / 2, c: M.c, NX: nx, Z}; sheets.forEach(q => { q.g.userData.rfBase.body = body; }); }
  return made; }

/* the skin's move as ONE precomputed linear map from the cage (Daniel 2026-12-23, frame cost): embedding (each point
   by its tetrahedron's corners x its fade) and the RF_FLESH.SKIN_SM smoothing passes along the skin are both linear,
   so at setup each skin spot gets its final weights over the cage points; a frame is then one weighted sum per spot */
function rfFleshSkinOp(st, ALL) { const S = st.fsm || rfFleshGroups(st, ALL), FL = st.flesh; let O = st.fop;
  if (!O) { const t0 = performance.now(), base = []; let tot = 0; FL.forEach(fl => { base.push(tot); tot += fl.np; });
    const ent = new Map(); ALL.forEach(([fl, m]) => { const fi = FL.indexOf(fl); let e = ent.get(m.at); if (!e) ent.set(m.at, e = new Map());
      for (let k = 0; k < m.idx.length; k++) { const q = m.tq[k] * 4, f = m.fade[k], v = m.idx[k]; let l = e.get(v); if (!l) e.set(v, l = []); for (let c = 0; c < 4; c++) { const w = m.bw[k * 4 + c] * f; if (w) l.push(base[fi] + fl.Ti[q + c], w); } } });
    const ng = S.ng, cnt = new Uint16Array(ng); let W = Array.from({length: ng}, () => new Map());
    S.parts.forEach(pt => { const e = ent.get(pt.at); for (let k = 0; k < pt.I.length; k++) { const g = pt.G[k] / 3; cnt[g]++; const l = e && e.get(pt.I[k] / 3); if (l) for (let a = 0; a < l.length; a += 2) W[g].set(l[a], (W[g].get(l[a]) || 0) + l[a + 1]); } });
    W.forEach((M, g) => { if (cnt[g] > 1) M.forEach((w, k) => M.set(k, w / cnt[g])); });
    for (let p = 0; p < RF_FLESH.SKIN_SM; p++) { const W2 = W.map((M, g) => { const s = S.iv[g], R = new Map(); if (!s) { M.forEach((w, k) => R.set(k, w)); return R; } M.forEach((w, k) => R.set(k, .5 * w));
        for (let q = S.off[g]; q < S.off[g + 1]; q++) W[S.L[q] / 3].forEach((w, k) => R.set(k, (R.get(k) || 0) + s * w)); return R; }); W = W2; S.held.forEach(g => W[g].clear()); }
    const off = new Int32Array(ng + 1), I = [], Wt = []; W.forEach((M, g) => { M.forEach((w, k) => { if (w > 2e-4) { I.push(k * 3); Wt.push(w); } }); off[g + 1] = I.length; });
    O = st.fop = {off, I: Int32Array.from(I), W: Float32Array.from(Wt), D: new Float32Array(tot * 3), base, V: new Float32Array(ng * 3), ms: performance.now() - t0}; }
  const D = O.D; FL.forEach((fl, fi) => D.set(fl.D, O.base[fi] * 3));
  const V = O.V, off = O.off, I = O.I, Wt = O.W; for (let g = 0, ng = S.ng; g < ng; g++) { let x = 0, y = 0, z = 0; for (let q = off[g], e = off[g + 1]; q < e; q++) { const i = I[q], w = Wt[q]; x += w * D[i]; y += w * D[i + 1]; z += w * D[i + 2]; } V[g * 3] = x; V[g * 3 + 1] = y; V[g * 3 + 2] = z; }
  S.parts.forEach(pt => { const A = pt.at.array, Q = pt.Q, PI = pt.I, G = pt.G; for (let k = 0; k < PI.length; k++) { const o = PI[k], g = G[k], dx = V[g], dy = V[g + 1], dz = V[g + 2];
      A[o] = Q[0] * dx + Q[3] * dy + Q[6] * dz; A[o + 1] = Q[1] * dx + Q[4] * dy + Q[7] * dz; A[o + 2] = Q[2] * dx + Q[5] * dy + Q[8] * dz; } pt.at.needsUpdate = true; }); }

/* face3d.js - facial animation on the REAL face bones (Daniel 2026-12-25: "create a base face animation templates which
   use the actual rigs of a face's model. I do not want the model warping approach").

   No vertex is moved and no shape key is used (only the light on the skin is worked out again, see f3Folds): every frame the layer sets the local position / rotation / scale of
   the model's own face bones (lips, lids, brows, cheeks, nostrils, jaw, teeth, tongue, eyeballs), after the body clip.

   Four parts:
   1. CONTROLS (F3_PAIR / F3_MID): one shared vocabulary of face muscles in units every head shares: moves are
      [out from the midline, up, forward] in eye distances (u), lids are closure (0 rest, 1 shut, < 0 wider), the jaw is in
      degrees. A pose = {control: value}; {L, R} instead of one value = the sides differ.
   2. RIGS (F3_RIGS): per skeleton family, which control(s) move which bone and how far that spot follows the jaw.
      lucia = DAZ Genesis 8 names, rigify = Freya's DEF- bones (chains: a bone runs from its own point to the next one's).
   3. PRESETS (F3_EYES, F3_MOUTHS): each only holds its own area's controls, so any eyes go with any mouth. A preset has a
      run time: keys (ms), a living hold, an ease out. F3_EMOTIONS = named eyes + mouth mixes.
   4. PLAYER (f3Player / f3Play / f3Tick): two channels on their own clocks. A new preset starts from what the face shows at
      that moment, position AND speed (the leftover speed is braked on a quintic), so any face can cut
      into any other half way without a jump. Blinks and the living hold are layers on top. */

/* ================================================================== 1. controls ================================ */
const F3_PAIR = ['browI', 'browM', 'browO', 'lidU', 'lidL', 'cheek', 'noseS', 'nostril', 'crease', 'lipUI', 'lipUO', 'lipLI', 'lipLO', 'corner', 'jowl'];
const F3_MID = ['browC', 'bridge', 'gaze', 'lipUM', 'lipLM', 'chin', 'jaw', 'jawSh', 'tongue', 'fang', 'iris', 'pupil'];
/* what each one is: v3 = [out / side, up, fwd]; lid = closure; gaze = [side deg, up deg, deg each eye drifts outward]; jaw = degrees open; jawSh = [side, up, fwd];
   tongue = [side, up, fwd]; fang = canine length added (0 = the model's own teeth, 1 = as long again);
   iris / pupil = size added (0 = the model's own, -.3 = 30 % smaller; the pupil rides on the iris) */
const F3_SCALAR = {lidU: 1, lidL: 1, jaw: 1, fang: 1, iris: 1, pupil: 1};
const F3_IDX = {}; let F3_N = 0;   // control -> offset(s) in the flat vector the player blends
F3_PAIR.forEach(c => { const k = F3_SCALAR[c] ? 1 : 3; F3_IDX[c] = [F3_N, F3_N + k]; F3_N += 2 * k; });
F3_MID.forEach(c => { F3_IDX[c] = [F3_N]; F3_N += F3_SCALAR[c] ? 1 : 3; });
/* controls -> the flat vector it adds into. side scale: asym > 0 = the left side of the face does more */
function f3Vec(pose, k, asym, out) { out = out || new Float32Array(F3_N); const a = asym || 0;
  for (const c in pose) { if (c === 'J') { f3JVec(pose.J, k, out); continue; } const ix = F3_IDX[c]; if (!ix) continue; const v = pose[c];
    ix.forEach((o, s) => { const val = v && v.L !== undefined ? (s ? v.R : v.L) : v, g = ix.length === 2 ? k * (1 + (s ? -a : a) / 2) : k;
      if (typeof val === 'number') out[o] += val * g; else for (let i = 0; i < val.length; i++) out[o + i] += val[i] * g; }); }
  return out; }
/* the same pose seen in a mirror (which side sneers) */
function f3Mirror(pose) { const o = {}; for (const c in pose) { const v = pose[c]; if (c === 'J') { o.J = f3JMirror(v); continue; } o[c] = v && v.L !== undefined ? {L: v.R, R: v.L} : F3_IDX[c] && F3_IDX[c].length === 1 && Array.isArray(v) ? [-v[0]].concat(v.slice(1)) : v; } return o; }

/* ================================================================== 2. rigs ==================================== */
/* A spot: {b: bone, c: {control: share}, j: how far it follows the jaw 0..1, to: the next spot of a chain (rigify),
   bulge: how far it is pushed up off the face when the mouth corner is pulled out (minus = into the fold),
   lid: ['U' | 'L', share] = turns round the eyeball instead of sliding, eye: the eyeball itself}. $ = L / R. */
const F3_RIGS = {
  base: {
    follow: {Jaw: ['lipLowerMiddle', 'lipBelow', 'chin', 'belowJaw', 'lowerTeeth', 'lipCorner$', 'lipLowerInner$', 'lipLowerOuter$', 'nasolabialMouthCorner$', 'nasolabialLower$', 'cheekLower$', 'jawClench$'], lowerTeeth: ['tongue01'], tongue01: ['tongue02'], tongue02: ['tongue03'], tongue03: ['tongue04']},   // Lucia's own bone tree: a hand-set joint carries these, also on a fitted face whose bones all hang from Head
    test: b => b.lipUpperMiddle && b.eyelidUpperL && b.Jaw, eyes: ['LeftEye', 'RightEye'], jaw: 'Jaw', lidDeg: [14, 14.5], drop: .1,   // drop: her upper teeth are modelled ~1 cm above the lip's edge; they come down this much (u) as the lips part
   
    taut: {from: 'nasolabialUpper$', to: 'nasolabialLower$', corner: 'lipCorner$', clear: .05, on: {nasolabialMiddle$: [.9, .05, 0], lipNasolabialCrease$: [.5, -.05, .02], nasolabialMouthCorner$: [.8, .04, 0]}},   // [how much, out, fwd]
    thin: {open: [5, 24], back: [.45, 12, 24], scale: {Jaw: .13, belowJaw: .16}, on: {jawClench$: [.19, -.04, .4, .05], cheekLower$: [.1, -.1, .1, .04], nasolabialLower$: [.12, -.06, .15], cheekUpper$: [.07, -.06], nasolabialMouthCorner$: [.07, -.12]}, hollow: [0, -.7, .2, .4, 11], slide: {from: 11, dx: [.45, 1.0, 1.55], dy: [-2.1, -1.3, -.45], depth: 1.6, back: .2, up: .12}, mid: {belowJaw: [.22, -.04], lipBelow: [.06, -.14], chin: [.1, -.08]}},   // jaw degrees from .. to; scale = narrower across; on = [in toward the middle, fwd (u), more of the jaw's move, up (u)]: the skin lies tight on the bone, no jowl; mid = [up, fwd]: the skin under the jaw drawn tight
    pair: {
      browInner$: {c: {browI: 1}}, browMid$: {c: {browM: 1}}, browOuter$: {c: {browO: 1}},
      eyelidUpper$: {lid: ['U', 1]}, eyelidUpperInner$: {lid: ['U', 1], slant: 1}, eyelidUpperOuter$: {lid: ['U', 1], droop: 1}, eyelidInner$: {lid: ['U', 0]}, eyelidOuter$: {lid: ['U', 0]},
      eyelidLower$: {lid: ['L', 1]}, eyelidLowerInner$: {lid: ['L', 1]}, eyelidLowerOuter$: {lid: ['L', 1]},
      cheekUpper$: {c: {cheek: 1, noseS: .15, corner: .12}}, nasolabialUpper$: {c: {noseS: 1, cheek: .1}}, nasolabialMiddle$: {c: {crease: .75, noseS: .35, cheek: .2, corner: .2}},
      lipNasolabialCrease$: {c: {crease: 1, corner: .4, lipUO: .3}}, nostril$: {c: {nostril: 1, noseS: .1}}, lipBelowNose$: {c: {lipUI: .4, nostril: .2}, j: .03},
      lipUpperInner$: {c: {lipUI: 1, corner: .1}, j: .03}, lipUpperOuter$: {c: {lipUO: 1, corner: .5}, j: .12}, lipCorner$: {c: {corner: 1}, j: .45},
      lipLowerInner$: {c: {lipLI: 1, corner: .08}, j: 1, turn: .45}, lipLowerOuter$: {c: {lipLO: 1, corner: .55}, j: .82, turn: .45},
      nasolabialMouthCorner$: {c: {corner: 1, jowl: .3}, j: .45}, nasolabialLower$: {c: {corner: .5, jowl: .3, lipLO: .3}, j: .85},
      cheekLower$: {c: {corner: .5, jowl: 1, cheek: .2}, j: .6}, jawClench$: {c: {jowl: .8, corner: .12}, j: .7}},
    mid: {Jaw: {j: 1}, centerBrow: {c: {browC: 1}, mean: {browI: .45}}, midNoseBridge: {c: {bridge: 1}, mean: {noseS: .3}}, nose: {mean: {nostril: .3, noseS: .1}},
      lipUpperMiddle: {c: {lipUM: 1}, j: .02}, lipLowerMiddle: {c: {lipLM: 1}, j: 1, turn: .45}, lipBelow: {c: {lipLM: .5, chin: .5}, j: 1}, chin: {c: {chin: 1}, j: 1}, belowJaw: {c: {chin: .3}, j: 1},
      upperTeeth: {drop: 1}, lowerTeeth: {j: 1, sink: .95}, tongue01: {j: 1, tongue: .15}, tongue02: {j: 1, tongue: .5}, tongue03: {j: 1, tongue: .85}, tongue04: {j: 1, tongue: 1}}},
  rigify: {
    test: b => b['DEF-jaw_master'] && b['DEF-lidTL'], eyes: ['DEF-eyeL', 'DEF-eyeR'], jaw: 'DEF-jaw_master', lidDeg: [16, 15],
    pair: {
      'DEF-browT$': {c: {browO: .35}, to: 'DEF-browT$001'}, 'DEF-browT$001': {c: {browO: 1}, to: 'DEF-browT$002'}, 'DEF-browT$002': {c: {browM: 1}, to: 'DEF-browT$003'}, 'DEF-browT$003': {c: {browI: 1}, to: 'DEF-nose'},
      'DEF-browB$': {c: {browO: .3}, to: 'DEF-browB$001'}, 'DEF-browB$001': {c: {browO: .7, browM: .1}, to: 'DEF-browB$002'}, 'DEF-browB$002': {c: {browM: .8}, to: 'DEF-browB$003'},
      'DEF-browB$003': {c: {browI: .75, browM: .1}, to: 'DEF-browB$004'}, 'DEF-browB$004': {c: {browI: .6, noseS: .2}, to: 'DEF-nose$'},
      'DEF-forehead$': {c: {browI: .12}, to: 'DEF-browT$003'}, 'DEF-forehead$001': {c: {browM: .12}, to: 'DEF-browT$002'}, 'DEF-forehead$002': {c: {browO: .12}, to: 'DEF-browT$001'}, 'DEF-temple$': {to: 'DEF-browT$'},
      'DEF-lidT$': {lid: ['U', .06], to: 'DEF-lidT$001'}, 'DEF-lidT$001': {lid: ['U', .9], to: 'DEF-lidT$002'}, 'DEF-lidT$002': {lid: ['U', 1], to: 'DEF-lidT$003'}, 'DEF-lidT$003': {lid: ['U', .72], to: 'DEF-lidB$'},
      'DEF-lidB$': {lid: ['U', .04], to: 'DEF-lidB$001'}, 'DEF-lidB$001': {lid: ['L', .8], to: 'DEF-lidB$002'}, 'DEF-lidB$002': {lid: ['L', 1], to: 'DEF-lidB$003'}, 'DEF-lidB$003': {lid: ['L', .85], to: 'DEF-lidT$'},
      'DEF-cheekT$': {c: {browO: .2}, to: 'DEF-cheekT$001'}, 'DEF-cheekT$001': {c: {cheek: 1, noseS: .3}, to: 'DEF-nose$001'},
      'DEF-cheekB$': {c: {corner: 1}, j: .45, to: 'DEF-cheekB$001'}, 'DEF-cheekB$001': {c: {cheek: .7, jowl: .6, corner: .12}, j: .15, to: 'DEF-browT$'},
      'DEF-jaw$': {to: 'DEF-jaw$001'}, 'DEF-jaw$001': {c: {jowl: .8}, j: .75, to: 'DEF-chin$'}, 'DEF-chin$': {c: {chin: .5, lipLO: .3}, j: 1, to: 'DEF-cheekB$'},
      'DEF-nose$': {c: {noseS: .6}, to: 'DEF-nose$001'}, 'DEF-nose$001': {c: {nostril: 1, noseS: .3}, to: 'DEF-nose002'},
      'DEF-lipT$': {mid: 'lipUM', j: .02, to: 'DEF-lipT$001'}, 'DEF-lipT$001': {c: {lipUI: .55, lipUO: .55, corner: .1}, j: .05, to: 'DEF-cheekB$'},
      'DEF-lipB$': {mid: 'lipLM', j: 1, to: 'DEF-lipB$001'}, 'DEF-lipB$001': {c: {lipLI: .55, lipLO: .55, corner: .1}, j: .95, to: 'DEF-cheekB$'}},
    mid: {'DEF-nose': {c: {browC: 1, bridge: .5}, mean: {browI: .4, noseS: .15}, to: 'DEF-nose001'}, 'DEF-nose001': {c: {bridge: .4}, to: 'DEF-nose002'}, 'DEF-nose002': {mean: {nostril: .25}, to: 'DEF-nose003'},
      'DEF-nose003': {mean: {nostril: .3}, to: 'DEF-nose004'}, 'DEF-nose004': {c: {lipUM: .2}, mean: {nostril: .3}, to: 'DEF-lipTL'}, 'DEF-jaw_master': {j: 1},
      'DEF-jaw': {j: 1, to: 'DEF-chin'}, 'DEF-chin': {c: {chin: 1}, j: 1, to: 'DEF-chin001'}, 'DEF-chin001': {c: {chin: .5, lipLM: .5}, j: 1, to: 'DEF-lipBL'},
      'DEF-teethT': {}, 'DEF-teethB': {j: 1}, 'DEF-tongue': {j: 1, tongue: 1}, 'DEF-tongue001': {j: .95, tongue: .5}, 'DEF-tongue002': {j: .7, tongue: .1}}}};

/* JOINTS (Daniel 2026-12-28: "add the face joints to the face studio so that I can make any adjustments I want to any of the
   faces"): every face bone of both rigs also has 6 numbers of its own in the vector: a move [side, up, fwd] in eye distances (u)
   along the model's own axes (x = side) and a turn [x, y, z] in degrees about the joint (Euler XYZ). A preset's hand changes are
   p.J = {bone: [6]} (Face Studio 3D, saved in faces3d.json `joints`, put on the presets by f3SetJoints): they ride the preset's
   keys, strength and Swap sides like its controls, and are laid on the bone LAST, on top of the controls, the taut cheek and the
   thin shout, so nothing automatic overwrites them. A preset nobody changed has no J: the face is exactly what it was. */
const F3_JOINTS = [], F3_JIDX = {}, F3_TWIN = {};
for (const id of ['base', 'rigify']) { const R = F3_RIGS[id], put = n => { if (F3_JIDX[n] == null) { F3_JIDX[n] = F3_N; F3_N += 6; F3_JOINTS.push(n); } };
  for (const n in R.mid) put(n);
  for (const n in R.pair) { const l = n.replace('$', 'L'), r = n.replace('$', 'R'); put(l); put(r); F3_TWIN[l] = r; F3_TWIN[r] = l; }
  R.eyes.forEach(put); F3_TWIN[R.eyes[0]] = R.eyes[1]; F3_TWIN[R.eyes[1]] = R.eyes[0]; }
['DEF-eye_irisL', 'DEF-eye_irisR'].forEach(n => { F3_JIDX[n] = F3_N; F3_N += 6; F3_JOINTS.push(n); }); F3_TWIN['DEF-eye_irisL'] = 'DEF-eye_irisR'; F3_TWIN['DEF-eye_irisR'] = 'DEF-eye_irisL';
function f3JVec(J, k, out) { for (const n in J) { const o = F3_JIDX[n], v = J[n]; if (o == null || !v) continue; for (let i = 0; i < 6; i++) out[o + i] += (+v[i] || 0) * k; } }
/* the same change seen in a mirror: the twin bone, the move across and the turns about up and forward flipped */
const f3JFlip = v => [-v[0], v[1], v[2], v[3], -v[4], -v[5]];
function f3JMirror(J) { const o = {}; for (const n in J) o[F3_TWIN[n] || n] = f3JFlip(J[n]); return o; }
/* faces3d.json `joints` = {eyes: {preset: {bone: [6]}}, mouth: {...}} onto the presets (what is not in it has none) */
function f3SetJoints(T) { [['eyes', F3_EYES], ['mouth', F3_MOUTHS]].forEach(([ch, L]) => { for (const id in L) { const t = T && T[ch] && T[ch][id]; let J = null;
  if (t) for (const n in t) { const v = t[n]; if (F3_JIDX[n] == null || !Array.isArray(v)) continue; const a = [0, 1, 2, 3, 4, 5].map(i => Number.isFinite(+v[i]) ? +v[i] : 0); if (a.some(x => x)) (J = J || {})[n] = a; }
  if (J) L[id].J = J; else delete L[id].J; } }); F3_RESTJ.fill(0); [F3_EYES.neutral, F3_MOUTHS.neutral].forEach(p => { if (p.J) f3JVec(p.J, 1, F3_RESTJ); }); }
/* the neutral presets' hand changes = the resting face itself: always under every face (f3Step), never blended in or out */
const F3_RESTJ = new Float32Array(F3_N);
const _f3e = new THREE.Euler(), _f3jm = new THREE.Matrix4();
/* the hand change of spot s in this frame's vector, on its matrix s.D (before the hand-over to the bone). Like any rig, the joints
   below it come along: s.jd = everything the joints above it and its own change did (parents run first), null = nothing */
function f3Joint(F, s, x) { const o = s.jo, pd = s.jpar && s.jpar.jd; if (pd) s.D.premultiply(pd); s.jd = pd || null; if (o == null) return;
  const a = x[o], b = x[o + 1], c = x[o + 2], r0 = x[o + 3], r1 = x[o + 4], r2 = x[o + 5]; if (!a && !b && !c && !r0 && !r1 && !r2) return;
  const e = s.D.elements, px = e[12], py = e[13], pz = e[14], J = s.jdm || (s.jdm = new THREE.Matrix4());
  J.makeRotationFromEuler(_f3e.set(r0 * F3_RAD, r1 * F3_RAD, r2 * F3_RAD)).multiply(_f3jm.makeTranslation(-px, -py, -pz)).premultiply(_f3jm.makeTranslation(px + a * F.u, py + b * F.u, pz + c * F.u));   // about the joint, then moved
  s.D.premultiply(J); if (pd) J.multiply(pd); s.jd = J; }

const _f3v = new THREE.Vector3(), _f3w = new THREE.Vector3(), _f3q = new THREE.Quaternion(), _f3q2 = new THREE.Quaternion(), _f3m = new THREE.Matrix4(), _f3m2 = new THREE.Matrix4(), _f3s = new THREE.Vector3();
const F3_RAD = Math.PI / 180, F3_X = new THREE.Vector3(1, 0, 0), F3_Y = new THREE.Vector3(0, 1, 0), F3_ONE = new THREE.Vector3(1, 1, 1);
/* The face rig of a built model, or null when it has none (the caller keeps its old face). root = the object the bones
   and skinned meshes hang under; call it while the bones are at rest, before a mixer touches them. */
function f3Setup(root, o) {
  const B = {}, scan = () => root.traverse(o => { if (o.isBone) B[o.name] = o; }); scan();
  // every face wears the base rig (Lucia's): she has it, any other face gets it fitted (facefit.js). No face = null
  let id = f3Native(root, B) ? 'base' : null, fit = null; if (!id && typeof ffFit === 'function') { fit = ffFit(root, o); if (fit) { id = 'base'; scan(); } }
  if (!id && F3_RIGS.rigify.test(B)) id = 'rigify'; if (!id) return null;
  const R = F3_RIGS[id], head = B.Head; if (!head) return null;
  root.updateMatrixWorld(true);
  // everything is measured in the model's own upright space: H = head at rest there, W(b) = a bone at rest there
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), A = b => new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld),
    /* where the bone was when the artist weighted the skin: Rig Studio may have moved the joints since (Freya's face bones sit
       5 cm above her face), and the skin must turn about the real spot */
    W = b => { const m = A(b); return b.userData.rfBind && !b.userData.ffBone ? m.multiply(_f3m2.fromArray(b.userData.rfBind)) : m; }, P = b => new THREE.Vector3().setFromMatrixPosition(W(b));
  const eL = P(B[R.eyes[0]]), eR = P(B[R.eyes[1]]), F = {id, R, B, root, head, spots: [], u: eL.distanceTo(eR), cx: (eL.x + eR.x) / 2, eye: [eL, eR], piv: P(B[R.jaw]), fit, sc: fit ? fit.K : null, jk: fit ? fit.jaw : 1, km: fit ? fit.mh : 1, kx: fit ? fit.mw : 1, drop: fit ? fit.drop : R.drop || 0, sk: fit ? fit.sink : 1, tb: fit ? fit.back : 0,   // tb: a drawn row of lower teeth is as tall as the chin: it moves back as the jaw drops
    gz: fit ? fit.gaze : 1, cr: fit && fit.flat ? .45 : 1,   // drawn creases: a flat, drawn face carries only a hint of them
    slide: fit && fit.flat ? FF_SLIDE : 0,   // a flat eye has no ball to turn round: its lids slide, just in front of it
    csE: fit ? [fit.ew, fit.eh] : F3_K1, csM: fit ? [fit.mw, fit.mh] : F3_K1, J: new THREE.Matrix4(), Jq: new THREE.Quaternion(), live: false};
  F.piv.y -= .4 * F.u * F.km;   // a jaw drops along an arc in front of the ear: the hinge it seems to turn about sits below the joint, else the chin digs into the neck
  const by = {}, add = (name, spec, side) => { const b = B[name]; if (!b) return; const s = {b, name, side, spec, W: W(b), K: W(b).invert().multiply(A(b)), p: P(b), D: new THREE.Matrix4(), q: new THREE.Vector3(), jq: new THREE.Quaternion(), rest: {p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone()}, to: null, k: F.sc && F.sc[name] || F3_K1, lk: fit && fit.lid[name] || 1, Ai: A(b).invert(), M: new THREE.Matrix4(), jo: F3_JIDX[name]}; by[name] = s; F.spots.push(s); };
  if (!fit) { f3CheekBones(F, A, B); f3SkinSlide(F); }
  for (const n in R.mid) add(n, R.mid[n], -1);
  ['L', 'R'].forEach((sd, i) => { for (const n in R.pair) add(n.replace('$', sd), R.pair[n], i); });
  R.eyes.forEach((n, i) => add(n, {eye: 1}, i));
  (F.hollow || []).forEach((b, i) => add(b.name, {j: 1}, i));   // ride the jaw exactly: only f3Thin moves them off it
  if (id === 'rigify') ['L', 'R'].forEach((sd, i) => add('DEF-eye_iris' + sd, {eye: 1}, i));
  F.spots.forEach(s => { if (s.spec.to) s.to = by[s.spec.to.replace('$', 'LR'[s.side] || '')] || null; });
  // parents before children: a child's local transform needs its parent's new place
  const depth = b => { let d = 0; for (let p = b.parent; p; p = p.parent) d++; return d; }; F.spots.sort((a, b) => depth(a.b) - depth(b.b));
  F.spots.forEach(s => { s.par = by[s.b.parent.name] || null; s.parInv = s.par ? null : A(s.b.parent).invert(); });
  const fol = {}; for (const n in R.follow || {}) R.follow[n].forEach(c => ['L', 'R'].forEach(sd => { fol[c.replace('$', sd)] = n; }));
  F.spots.forEach(s => { s.jpar = s.par || by[fol[s.name]] || null; }); const jd = s => { let d = 0; for (let p = s.jpar; p; p = p.jpar) d++; return d; }; F.jorder = F.spots.slice().sort((a, b) => jd(a) - jd(b));   // the hand changes run along that tree
  F.by = by; if (!fit) { f3CleanSkin(F); f3UpperLip(F); } f3Fangs(F, A); if (fit) F.irises = fit.irises; else { f3Irises(F, A); f3MouthInk(F); } f3FoldSetup(F); F.vec = new Float32Array(F3_N); return F; }

const _f3tilt = new THREE.Quaternion(), F3_K1 = [1, 1, 1];
/* does the model's own skin hang on the base rig's lips (Lucia)? Bones alone are not enough: a rig file can add them to any body */
function f3Native(root, B) { if (!F3_RIGS.base.test(B)) return false; let hit = false; root.traverse(o => { if (hit || !o.isSkinnedMesh || !/teeth/i.test(([].concat(o.material)[0] || {}).name || '')) return; hit = o.skeleton.bones.some(b => b.name === 'upperTeeth'); }); return hit; }
/* one spot's place for this frame -> s.q (point) and s.jq (its share of the jaw's turn) */
function f3Point(F, s, x) { const c = s.spec, K = s.k, u = F.u, sg = s.side < 0 ? 1 : s.p.x >= F.cx ? 1 : -1, q = s.q.copy(s.p); s.jq.identity();
  const j = c.j || 0; if (j) { _f3v.copy(s.p).applyMatrix4(F.J); q.lerp(_f3v, j); s.jq.slerp(F.Jq, c.turn == null ? j : c.turn); }
  if (c.c) for (const k in c.c) { const ix = F3_IDX[k], o = ix.length === 2 ? ix[s.side] : ix[0], w = c.c[k] * u; q.x += (ix.length === 2 ? sg : 1) * x[o] * w * K[0]; q.y += x[o + 1] * w * K[1]; q.z += x[o + 2] * w * K[2]; }
  if (c.mean) for (const k in c.mean) { const [a, b] = F3_IDX[k], w = c.mean[k] * u / 2; q.x += (x[a] - x[b]) * w * K[0]; q.y += (x[a + 1] + x[b + 1]) * w * K[1]; q.z += (x[a + 2] + x[b + 2]) * w * K[2]; }
  if (c.bulge) { const o = F3_IDX.corner[s.side], d = Math.max(0, x[o]) * c.bulge * u; q.x += sg * d * .45; q.z += d; }   // skin a stretched corner pushes together piles up in front of it: that is the fold, and the cheek
  if (c.mid) { const o = F3_IDX[c.mid][0]; q.x += x[o] * u; q.y += x[o + 1] * u; q.z += x[o + 2] * u; }
  if (c.sink) { const k = Math.min(.14, Math.max(0, x[F3_IDX.lipLM[0] + 1])), a = -Math.min(1, k / .09) * 23 * F.sk * F3_RAD; q.y -= c.sink * F.sk * u * F.km * (k + Math.min(.06, k * .7)); q.y += .2 * u * F.km * Math.sin(a); q.z += .4 * u * F.km * Math.sin(a); s.jq.multiply(_f3tilt.setFromAxisAngle(F3_X, a)); if (F.tb) q.z -= F.tb * u * f3Clamp(x[F3_IDX.jaw[0]] / 8); }   // and lie flatter: her back teeth stand ~.15 u higher than the front ones and would stick up as tusks beside a small opening
  // a raised lower lip covers the lower teeth: hers are modelled so high that they also have to give way
  if (c.drop) { const t = Math.max(x[F3_IDX.jaw[0]] / 4.5, x[F3_IDX.lipUM[0] + 1] / .1), k = Math.max(0, Math.min(1, t)); q.y -= F.drop * u * k * k * (3 - 2 * k); }
  if (c.tongue) { const o = F3_IDX.tongue[0], w = c.tongue * u * F.km; q.x += x[o] * w; q.y += x[o + 1] * w; q.z += x[o + 2] * w; }
  return s; }
/* how far (degrees, + = down) a lid spot turns round its eyeball */
function f3LidDeg(F, side, which, x) { const [up, lo] = F.R.lidDeg, A = up + lo; let U = x[F3_IDX.lidU[side]], L = x[F3_IDX.lidL[side]];
  const pit = x[F3_IDX.gaze[0] + 1];   // the lids ride with the eyeball: most of it above, a little below
  U = Math.max(-.55, Math.min(1, U)); L = Math.max(-.35, Math.min(1, L)); if (U + L > 1) { const k = 1 / (U + L); if (U > 0 && L > 0) { U *= k; L *= k; } }
  { const e = Math.max(0, L - .3) * f3Clamp((U + L - .7) / .25); L -= e; U += e; }   // a hard squeeze still meets on the lower lash line, where the lids fit the eyeball: no strip of white
  if (U + L > .9) U += (1 - U - L) * Math.min(1, (U + L - .9) / .05);   // nearly shut = shut, also on the weaker side
  const shut = Math.max(0, Math.min(1, U + L)); return which === 'U' ? U * A * 1.04 - pit * .62 * (1 - shut) : -(L * A) - pit * .3 * (1 - shut); }
/* An open mouth pulls the cheek TAUT (Daniel 2026-12-25: curving out it looks "like a burst of air got shot into her mouth"):
   the spots between the nose wing and the jaw beside the mouth are drawn onto the straight line between those two, front and
   side view alike. How tight: how far the jaw drops and how far the corner is pulled. */
function f3TautK(x, s) { return f3Clamp(Math.max(0, x[F3_IDX.jaw[0]] - 4) / 16 + Math.max(0, x[F3_IDX.corner[s]] - .06) * 4) * (1 - f3Clamp((x[F3_IDX.corner[s] + 1] - .12) / .12)); }   // a smile lifts the corner into the cheek: not taut
/* A wide-open mouth makes the face THINNER by the cheeks (Daniel 2026-12-28: it "appears to become rounder which is not correct.
   it should become thinner by the cheeks the wider the shout"): the dropped jaw stretches the skin from the cheekbone to the
   chin, so the sides of the lower face draw in toward the chin, a V. Jaw-skin is narrowed across (scale on the bone's own X,
   which is the face's: every face bone turns about X only, so its children keep their place), the jaw-angle and lower-cheek
   spots slide in and a little back. How much: how far the jaw drops past table.open[0], full at open[1]. */
function f3Thin(F, x) { const T = F.R.thin; F.spots.forEach(s => { s.sx = 1; }); if (F.skinSlide) F.skinSlide.value = 0; if (!T) return; const k0 = f3Clamp((x[F3_IDX.jaw[0]] * F.jk - T.open[0]) / (T.open[1] - T.open[0])), k = k0 * k0 * (3 - 2 * k0); if (!k) return;
  for (const n in T.scale) { const s = F.by[n]; if (s) s.sx = 1 - T.scale[n] * k; }
  if (F.skinSlide) { const S = T.slide, h = f3Clamp((x[F3_IDX.jaw[0]] * F.jk - S.from) / (T.open[1] - S.from)); F.skinSlide.value = h * h * (3 - 2 * h); }
  const jw = F.by[F.R.jaw], HV = T.hollow; if (F.hollow && jw) F.hollow.forEach(b => { const s = F.by[b.name]; if (!s) return; const h0 = HV ? f3Clamp((x[F3_IDX.jaw[0]] * F.jk - HV[4]) / (T.open[1] - HV[4])) : 0, r = b.userData.f3r * h0 * h0 * (3 - 2 * h0), sg = b.userData.f3sd ? -1 : 1;
    if (HV && HV[3]) { const dg = x[F3_IDX.jaw[0]] * F.jk, keep = 1 - HV[3] * r * Math.min(1, T.open[1] / Math.max(1, dg)); _f3v.copy(s.p).applyMatrix4(F.J); s.q.copy(s.p).lerp(_f3v, keep); s.jq.identity().slerp(F.Jq, keep); }   // the cheek skin stretches over the open jaw instead of swinging down with it
    s.sx = jw.sx; s.q.x = jw.q.x + (s.p.x - jw.p.x) * jw.sx;   // narrows with the jaw as one piece
    if (HV) { s.q.x -= sg * HV[0] * r * F.u * F.kx; s.q.z += HV[1] * r * F.u * F.kx; s.q.y += HV[2] * r * F.u * F.km; } });   // hollow = [in, fwd, up (u), share of the jaw's swing it drops, from jaw degrees] at the deepest bone; talking never reaches it
  for (const n in T.mid || {}) { const s = F.by[n]; if (s) { s.q.y += T.mid[n][0] * k * F.u * F.km; s.q.z += T.mid[n][1] * k * F.u * F.km; } }
  for (const n in T.on) [0, 1].forEach(sd => { const s = F.by[n.replace('$', 'LR'[sd])]; if (!s) return; const [inw, fwd, dj, up] = T.on[n], sg = s.p.x >= F.cx ? 1 : -1; if (dj) { _f3v.copy(s.p).applyMatrix4(F.J).sub(s.p).multiplyScalar(dj * k); s.q.add(_f3v); } s.q.x -= sg * inw * k * F.u * F.kx; s.q.z += fwd * k * F.u * F.kx; if (up) s.q.y += up * k * F.u * F.km; }); }
function f3Taut(F, x) { const T = F.R.taut; F.end = [null, null]; if (!T) return; [0, 1].forEach(sd => { const g = n => F.by[n.replace('$', 'LR'[sd])], a = g(T.from), b = g(T.to), k = f3TautK(x, sd); if (!a || !b || !k) return;
  let bx = b.q.x;   // the line has to pass outside the lip corner: its lower end goes out as far as that takes
  const c = g(T.corner), side = b.p.x >= F.cx ? 1 : -1; if (c) { const t = f3Clamp((a.q.y - c.q.y) / ((a.q.y - b.q.y) || 1), .3, 1), need = side * (a.q.x + (side * T.clear * F.u * F.kx + c.q.x - a.q.x) / t - b.q.x); if (need > 0) { bx += side * need; b.q.x += side * need * k * .2; } }
  F.end[sd] = bx;
  for (const n in T.on) { const s = g(n); if (!s) continue; const [w, out, fwd] = T.on[n], t = f3Clamp((a.q.y - s.q.y) / ((a.q.y - b.q.y) || 1)), sg = s.p.x >= F.cx ? 1 : -1;
    // out / fwd: where the spot sits beside that line on the taut face
    s.q.x += (a.q.x + (bx - a.q.x) * t + sg * out * F.u * F.kx - s.q.x) * w * k; s.q.z += (a.q.z + (b.q.z - a.q.z) * t + fwd * F.u * F.kx - s.q.z) * w * k; } }); }
/* bones <- the control vector x */
function f3Apply(F, x) { const u = F.u, X = F3_IDX;
  const deg = Math.max(-2, Math.min(32, x[X.jaw[0]])) * F.jk, sh = X.jawSh[0], sl = Math.max(0, deg - 5) / 10;   // past ~5 degrees the jaw also slides forward and down
  const T = F.R.thin, t0 = T && T.back ? f3Clamp((deg - T.back[1]) / (T.back[2] - T.back[1])) : 0, back = t0 ? T.back[0] * t0 * t0 * (3 - 2 * t0) : 0;   // a wide shout: the chin swings down and BACK, never out past the upper lip (Daniel: "she looks like she has an underbite")
  F.Jq.setFromAxisAngle(F3_X, deg * F3_RAD); _f3v.set(x[sh] * u, (x[sh + 1] - .012 * sl) * u, (x[sh + 2] + .05 * sl - back) * u);
  F.J.compose(_f3v.add(F.piv), F.Jq, F3_ONE).multiply(_f3m.makeTranslation(-F.piv.x, -F.piv.y, -F.piv.z));
  F.spots.forEach(s => { const c = s.spec; if (c.eye) return;
    // slant: a brow pressed down lays the inner end of the lid at a slant; droop: a sad brow lets its outer end hang
    if (c.lid) { const E = F.eye[s.side]; s.a = f3LidDeg(F, s.side, c.lid[0], x) * c.lid[1] * s.lk * F3_RAD; if (c.slant) { const w = 1 - f3Clamp(x[X.lidU[s.side]] + x[X.lidL[s.side]]); s.a += f3Clamp((-x[X.browI[s.side] + 1] - .05) / .1) * w * (F.slide ? 4 : 9) * F3_RAD; } if (c.droop) { const w = 1 - f3Clamp(x[X.lidU[s.side]] + x[X.lidL[s.side]]); s.a += f3Clamp((-x[X.browO[s.side] + 1] - .02) / .08) * f3Clamp((x[X.browI[s.side] + 1] + .02) / .08) * w * (F.slide ? 4 : 8) * F3_RAD; } if (F.slide) { s.jq.identity(); s.q.copy(s.p); const d = s.a / F3_RAD / F.slide; s.q.y -= d * u; s.q.z += .05 * u * Math.min(1, Math.abs(d) * 5); } else { s.jq.setFromAxisAngle(F3_X, s.a); s.q.copy(s.p).sub(E).applyQuaternion(s.jq).add(E); } }
    else f3Point(F, s, x); });
  f3Taut(F, x); f3Thin(F, x);
  F.spots.forEach(s => { const c = s.spec;
    if (c.eye) { const g = X.gaze[0], E = F.eye[s.side]; _f3q.setFromAxisAngle(F3_Y, (x[g] + (E.x >= F.cx ? 1 : -1) * x[g + 2]) * F.gz * F3_RAD); _f3q2.setFromAxisAngle(F3_X, -x[g + 1] * F.gz * F3_RAD); _f3q.multiply(_f3q2);
      s.D.makeTranslation(E.x, E.y, E.z).multiply(_f3m.makeRotationFromQuaternion(_f3q)).multiply(_f3m.makeTranslation(-E.x, -E.y, -E.z)).multiply(s.W); }
    else if (s.to) {   // a chain: from its point to the next one, turned and stretched along itself
      _f3v.copy(s.to.p).sub(s.p); _f3w.copy(s.to.q).sub(s.q); const l0 = _f3v.length(), l1 = _f3w.length(); _f3q.setFromUnitVectors(_f3v.divideScalar(l0), _f3w.divideScalar(l1 || 1));
      const st = Math.max(.35, Math.min(2.2, l1 / l0));
      // the bone's own Y runs along it (Blender), so the stretch is a scale on Y after the turn
      s.D.makeRotationFromQuaternion(_f3q).multiply(_f3m.extractRotation(s.W)); s.W.decompose(_f3m2f.p, _f3m2f.q, _f3s); _f3s.y *= st; s.D.scale(_f3s); s.D.setPosition(s.q); }
    else { s.D.makeRotationFromQuaternion(s.jq); s.D.multiply(_f3m.copy(s.W).setPosition(0, 0, 0)); if (s.sx !== 1) s.D.scale(_f3s.set(s.sx, 1, 1)); s.D.setPosition(s.q); }
    });
  F.jorder.forEach(s => f3Joint(F, s, x)); F.spots.forEach(s => s.D.multiply(s.K));   // the hand changes last (parents first), then the real spot's move, handed to the bone where it is now
  F.spots.forEach(s => { if (s.par) _f3m2.copy(s.par.D).invert().multiply(s.D); else _f3m2.multiplyMatrices(s.parInv, s.D); _f3m2.decompose(s.b.position, s.b.quaternion, s.b.scale); });
  if (F.fangs) { const f = Math.max(0, x[X.fang[0]]); F.fangs.forEach(b => b.scale.set(1 - .12 * Math.min(1, f), 1 + f * b.userData.f3k, 1 - .12 * Math.min(1, f))); }
  if (F.irises) { const a = Math.max(.3, 1 + x[X.iris[0]]), b = Math.max(.25, Math.min(2.1, 1 + x[X.pupil[0]])); F.irises.forEach(e => { if (!e.pupil) { const c = a * (1 + .35 * (b - 1)); e.iris.scale.set(c, c, 1); return; } e.iris.scale.set(a, a, 1); e.pupil.scale.set(b, b, 1); }); }
  f3Folds(F, x); F.live = true; }
const _f3m2f = {p: new THREE.Vector3(), q: new THREE.Quaternion()};
/* every face bone back exactly where the model has it */
function f3Rest(F) { F.spots.forEach(s => { s.b.position.copy(s.rest.p); s.b.quaternion.copy(s.rest.q); s.b.scale.copy(s.rest.s); }); if (F.fangs) F.fangs.forEach(b => b.scale.set(1, 1, 1)); if (F.irises) F.irises.forEach(e => { e.iris.scale.set(1, 1, 1); if (e.pupil) e.pupil.scale.set(1, 1, 1); }); f3FoldRest(F); F.live = false; }

/* Eyeballs and teeth are hard: each one belongs to ONE bone. Weights painted over the whole head can leave a share of
   the lids on the white of the eye (Lucia: a third of it), so a blink would drag the eyeball. Only these pieces of
   this model's own copy change; lids, lips and skin keep their weights. */
function f3Pieces(g) { const pa = g.attributes.position, n = pa.count, id = new Int32Array(n), seen = new Map(), up = new Int32Array(n), ix = g.index ? g.index.array : null;
  for (let i = 0; i < n; i++) { const k = Math.round(pa.getX(i) * 2e4) + ',' + Math.round(pa.getY(i) * 2e4) + ',' + Math.round(pa.getZ(i) * 2e4); if (!seen.has(k)) seen.set(k, i); id[i] = seen.get(k); up[i] = i; }
  const f = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, m = ix ? ix.length : n;
  for (let t = 0; t < m; t += 3) { const a = f(id[ix ? ix[t] : t]); up[f(id[ix ? ix[t + 1] : t + 1])] = a; up[f(id[ix ? ix[t + 2] : t + 2])] = a; }
  const out = new Map(); for (let i = 0; i < n; i++) { const r = f(id[i]); if (!out.has(r)) out.set(r, []); out.get(r).push(i); } return [...out.values()]; }
/* Lucia's teeth, gums, tongue and inner lips share one material whose picture is grey: once the mouth opens it reads as a
   slab of stone. Teeth get a warm white, everything soft a wet pink (vertex colours on this model's own copy). */
function f3MouthInk(F) { if (F.id !== 'base') return; F.root.traverse(o => { if (!o.isSkinnedMesh || /_ink$/.test(o.name) || !/teeth/i.test((o.material && o.material.name) || '')) return;
  const g = o.geometry, n = g.attributes.position.count, c = new Float32Array(n * 3); let z0 = 1e9, z1 = -1e9; const pz = g.attributes.position; for (let i = 0; i < n; i++) { z0 = Math.min(z0, pz.getZ(i)); z1 = Math.max(z1, pz.getZ(i)); }
  f3Pieces(g).forEach(L => { const tooth = L.length <= 200, k = tooth ? [1.12, 1.1, 1.02] : [1.2, .5, .5]; L.forEach(i => { const d = (pz.getZ(i) - z0) / (z1 - z0), m = (tooth ? .4 : .05) + (tooth ? .6 : .95) * Math.pow(f3Clamp((d - .3) / .65), tooth ? 1.4 : 2.4); c.set(k.map(v => v * m), i * 3); }); });   // darker the deeper it lies: no light reaches the throat
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); o.material = o.material.clone(); if (typeof c3dShadeHook === 'function') c3dShadeHook(o.material); o.material.vertexColors = true; o.material.needsUpdate = true; }); }
/* Folds and cheeks in the light. Bones that slide leave the skin's normals as they were, so a cheek pushed out or a fold pulled
   in is lit as if nothing moved. Here the skin's normals are worked out again from where the bones have put it, and the skin
   darkens where it closes into a fold (nose to mouth corner, round a stretched corner, between the brows). Light and tint only:
   no point of the mesh is moved by this. */
const F3_FOLD = {dark: .7, max: .3, tint: [.84, 1, 1],
  /* the nose-to-jaw fold, drawn per pixel (the mesh is too coarse to carry a thin line) and measured on the POSED face, so it
     stays a straight line whatever the skin under it does. from / to: spot + [out, up] in u; bow = how far its middle leaves
     the straight line; how: control vector, side -> 0..1 */
  line: {from: ['nasolabialUpper$', -.01, -.17], to: ['nasolabialLower$', 0, .05], bow: .02, deep: .46,
    how: (x, s) => 2.6 * Math.max(0, x[F3_IDX.corner[s]]) + 2 * x[F3_IDX.noseS[s] + 1] + 1.2 * x[F3_IDX.cheek[s] + 1] + x[F3_IDX.jaw[0]] * .008 - .03 * Math.max(0, x[F3_IDX.jaw[0]] - 14) - 7 * Math.max(0, x[F3_IDX.corner[s] + 1] - .1) * (1 - .8 * f3Clamp((x[F3_IDX.jaw[0]] - 20) / 4)) - .14}};
/* Creases round the eyes, drawn the same way. at = points [spot, out, up, how wide, how much it follows the spot (1)] in u;
   'eye' = the eyeball's middle (stays). how = what makes the crease */
const F3_EYE_LINES = [
  {id: 'frown', at: [['browInner$', -.2, -.13, .1], ['browInner$', -.205, .02, .9], ['browInner$', -.17, .17, .05]], deep: .5, how: (x, s) => -5 * x[F3_IDX.browI[s]] - 4 * x[F3_IDX.browI[s] + 1] * (x[F3_IDX.browI[s] + 1] < 0 ? 1 : 0) - .12},
  {id: 'root', at: [['midNoseBridge', 0, .09, .9], ['midNoseBridge', .08, .085, .7], ['midNoseBridge', .17, .04, .05]], deep: .16, how: x => 9 * x[F3_IDX.bridge[0] + 1] - 6 * x[F3_IDX.browC[0] + 1] - .15},
  {id: 'nose', at: [['midNoseBridge', .1, -.06, .05], ['midNoseBridge', .165, -.14, .7], ['midNoseBridge', .19, -.25, .05]], deep: .4, how: (x, s) => 13 * x[F3_IDX.noseS[s] + 1] - .35},
  {id: 'fore1', mid: 1, at: [['centerBrow', 0, .2, .8, .5], ['browInner$', 0, .22, 1, .5], ['browMid$', 0, .27, .8, .5], ['browOuter$', .02, .31, .05, .5]], deep: .22, how: (x, s) => 6 * x[F3_IDX.browM[s] + 1] + 2 * x[F3_IDX.browI[s] + 1] - .35},
  {id: 'fore2', mid: 1, at: [['centerBrow', 0, .37, .7, .4], ['browInner$', 0, .4, .9, .4], ['browMid$', -.03, .44, .7, .4], ['browOuter$', -.07, .47, .05, .4]], deep: .17, how: (x, s) => 6 * x[F3_IDX.browM[s] + 1] + 2 * x[F3_IDX.browI[s] + 1] - .6},
  {id: 'worry', mid: 1, at: [['centerBrow', 0, .2, 1, .6], ['browInner$', -.08, .2, .8, .6], ['browInner$', .14, .13, .05, .6]], deep: .15, how: (x, s) => 9 * (x[F3_IDX.browI[s] + 1] - Math.max(0, x[F3_IDX.browM[s] + 1])) - .3},
  {id: 'under', at: [['eye', -.28, -.17, .05], ['eye', -.12, -.3, .7], ['eye', .1, -.32, .8], ['eye', .32, -.2, .05]], deep: .27, lift: .45, how: (x, s) => 4 * x[F3_IDX.cheek[s] + 1] + 1.1 * x[F3_IDX.lidL[s]] - .3},
  {id: 'crow1', at: [['eye', .4, .03, .5], ['eye', .53, .1, .05]], deep: .36, lift: .3, how: (x, s) => 5 * x[F3_IDX.cheek[s] + 1] + 1.3 * x[F3_IDX.lidL[s]] - .75},
  {id: 'crow2', at: [['eye', .41, -.03, .6], ['eye', .56, -.04, .05]], deep: .4, lift: .3, how: (x, s) => 5 * x[F3_IDX.cheek[s] + 1] + 1.3 * x[F3_IDX.lidL[s]] - .7},
  {id: 'crow3', at: [['eye', .39, -.1, .5], ['eye', .52, -.17, .05]], deep: .34, lift: .3, how: (x, s) => 5 * x[F3_IDX.cheek[s] + 1] + 1.3 * x[F3_IDX.lidL[s]] - .75}];
/* Creases round the mouth, drawn the same way (the straight nose-to-jaw fold of a shout is F3_FOLD.line) */
const F3_MOUTH_LINES = [
  {id: 'smile', at: [['nostril$', .03, 0, .3], ['lipCorner$', -.12, .055, 1], ['lipCorner$', -.045, -.045, 1.4], ['lipCorner$', -.035, -.19, .05]], cut: 3, deep: .23, how: (x, s) => 6 * Math.min(.22, x[F3_IDX.corner[s] + 1]) - 6 * Math.max(0, x[F3_IDX.corner[s] + 1] - .38) + 1.5 * x[F3_IDX.corner[s]] - .55 - Math.max(0, x[F3_IDX.jaw[0]] - 20) * .4},
  {id: 'sneer', at: [['nostril$', .03, .1, .1], ['nostril$', .085, .02, 1], ['nostril$', .15, -.12, .05]], deep: .36, how: (x, s) => 11 * x[F3_IDX.noseS[s] + 1] - 4 * f3TautK(x, s) - 4 * Math.max(0, x[F3_IDX.corner[s] + 1]) - .6},
  {id: 'dimple', at: [['lipCorner$', .01, .03, .3], ['lipCorner$', .03, 0, .7], ['lipCorner$', .02, -.05, .05]], deep: .4, how: (x, s) => 7 * Math.max(0, x[F3_IDX.corner[s] + 1]) + 3 * x[F3_IDX.corner[s]] - 4 * f3TautK(x, s) - .5},
  {id: 'frown', at: [['lipCorner$', .02, -.02, .7], ['lipCorner$', .07, -.12, .9], ['lipCorner$', .08, -.26, .05]], deep: .28, how: (x, s) => -9 * x[F3_IDX.corner[s] + 1] - 4 * f3TautK(x, s) - .25},
  {id: 'chin', mid: 1, at: [['lipBelow', 0, -.02, .9], ['lipBelow', .13, -.035, .7], ['lipBelow', .25, -.1, .05]], deep: .34, how: x => 9 * x[F3_IDX.chin[0] + 1] + 2 * x[F3_IDX.lipLM[0] + 1] - .06 * x[F3_IDX.jaw[0]] - .3}];
const F3_EYE_CUT = l => l.cut ? l.cut : l.at.length > 2 ? 2 : 1;   // pieces between two points
const [F3_EYE_SEG, F3_MOUTH_SEG] = [F3_EYE_LINES, F3_MOUTH_LINES].map(L => L.reduce((n, l) => n + (l.at.length - 1) * F3_EYE_CUT(l), 0));   // straight pieces, one side
function f3Creases(F, x, L, seg, g, w, on) { const f = F.fold, U = f.lineU, G = U[g].value, K = U[w].value, cs = L === F3_EYE_LINES ? F.csE : F.csM; let any = 0;
  [0, 1].forEach(sd => { const right = sd === f.right, sg = right ? 1 : -1; let q = right ? seg : 0;
    const pt = (a, lift) => { if (a[0] === 'eye') return [sg * (.5 + a[1] * cs[0]), a[2] * cs[1] + lift * x[F3_IDX.cheek[sd] + 1]]; const b = F.by[a[0].replace('$', 'LR'[sd])]; if (!b) return null; const k = a[4] == null ? 1 : a[4]; return [(b.p.x + (b.q.x - b.p.x) * k - F.cx) / F.u + sg * a[1] * cs[0], (b.p.y + (b.q.y - b.p.y) * k - f.ey) / F.u + a[2] * cs[1]]; };
    L.forEach(l => { const own = f3Clamp(l.how(x, sd)) * l.deep * F.cr, both = l.mid ? (own + f3Clamp(l.how(x, 1 - sd)) * l.deep * F.cr) / 2 : own, h = Math.max(own, both); any += h;   // mid: starts on the middle of the forehead, as strong on both sides there
      const P = l.at.map(a => pt(a, l.lift || 0)), n = P.length - 1, m = F3_EYE_CUT(l), ok = h > 0 && P.every(p => p);
      const on = t => { const k = Math.min(n - 1, Math.floor(t)), e = t - k, a = P[Math.max(0, k - 1)], b = P[k], c = P[k + 1], d = P[Math.min(n, k + 2)], g = j => .5 * (2 * b[j] + (c[j] - a[j]) * e + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * e * e + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * e * e * e); return [g(0), g(1), l.at[k][3] + (l.at[k + 1][3] - l.at[k][3]) * e]; };   // a smooth curve through the points
      let a = ok && on(0); for (let i = 1; i <= n * m; i++, q++) { if (!ok) { K[q].set(0, 0, 0); continue; } const b = on(i / m); G[q].set(a[0], a[1], b[0], b[1]); K[q].set(a[2], b[2], both + (own - both) * Math.min(1, (i - 1) / m / 1.5)); a = b; } }); }); U[on].value = any; }
const F3_LINE_SEG = 4;   // straight pieces per line
/* adds the line to a skin material: f3Ll / f3Lr = the points of the line at x < 0 / x > 0, f3Lk = their strength */
function f3LineHook(mat, u) { const was = mat.onBeforeCompile, key = mat.customProgramCacheKey, n = F3_LINE_SEG + 1;
  mat.onBeforeCompile = function (sh, R) { if (was) was.call(this, sh, R); Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 f3p;\nvarying vec3 vF3p;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF3p = f3p;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', ['#include <common>', 'varying vec3 vF3p; uniform vec3 f3Ll[' + n + ']; uniform vec3 f3Lr[' + n + ']; uniform vec2 f3Lk; uniform vec4 f3Eg[' + 2 * F3_EYE_SEG + ']; uniform vec3 f3Ew[' + 2 * F3_EYE_SEG + ']; uniform float f3Eon; uniform vec4 f3Mg[' + 2 * F3_MOUTH_SEG + ']; uniform vec3 f3Mw[' + 2 * F3_MOUTH_SEG + ']; uniform float f3Mon; uniform float f3In;',
      'float f3Ln( vec2 p, vec3 a, vec3 b ) { vec2 d = b.xy - a.xy; float t = clamp( dot( p - a.xy, d ) / dot( d, d ), 0.0, 1.0 ), w = max( mix( a.z, b.z, t ), 0.02 ), r = length( p - a.xy - d * t );',
      '  return ( 0.6 * exp( - r * r / ( 0.0005 * w * w ) ) + 0.4 * w * exp( - r * r / 0.0045 ) ) * min( 1.0, w * 1.5 ); }'].join('\n'))   // a thin crease with a soft edge
      // skin tucked under at the lip corner shows its back: light it like its front, not as a dark wedge
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nif ( vF3p.z > -0.35 ) normal *= faceDirection;\n#endif')
      .replace('#include <color_fragment>', ['#include <color_fragment>',
      // a fitted mouth can lack lining at its sides: the back of the cheek seen through it is the inside of the mouth
      '#ifdef DOUBLE_SIDED\nif ( f3In > 0.0 && ! gl_FrontFacing && vF3p.z > -1.6 && vF3p.y < -0.45 ) diffuseColor.rgb = vec3( 0.17, 0.05, 0.06 );\n#endif', 'if ( vF3p.z > -0.45 && vF3p.y < -0.35 && f3Lk.x + f3Lk.y > 0.0 ) { float a = 0.0;',
      '  for ( int i = 0; i < ' + (n - 1) + '; i ++ ) a = max( a, vF3p.x < 0.0 ? f3Ln( vF3p.xy, f3Ll[ i ], f3Ll[ i + 1 ] ) : f3Ln( vF3p.xy, f3Lr[ i ], f3Lr[ i + 1 ] ) );',
      '  a *= smoothstep( -0.4, -0.1, vF3p.z ); diffuseColor.rgb *= 1.0 - min( 0.75, a * ( vF3p.x < 0.0 ? f3Lk.x : f3Lk.y ) ) * vec3( 0.78, 0.96, 0.96 ); }',
      'if ( f3Eon > 0.0 && vF3p.z > -0.45 && vF3p.y > -0.6 ) { float a = 0.0;',
      '  for ( int i = 0; i < ' + F3_EYE_SEG + '; i ++ ) { vec4 g = vF3p.x < 0.0 ? f3Eg[ i ] : f3Eg[ i + ' + F3_EYE_SEG + ' ]; vec3 w = vF3p.x < 0.0 ? f3Ew[ i ] : f3Ew[ i + ' + F3_EYE_SEG + ' ];',
      '    if ( w.z > 0.0 ) a = max( a, w.z * f3Ln( vF3p.xy, vec3( g.xy, w.x ), vec3( g.zw, w.y ) ) ); }',
      '  diffuseColor.rgb *= 1.0 - min( 0.75, a ) * vec3( 0.78, 0.96, 0.96 ); }',
      'if ( f3Mon > 0.0 && vF3p.z > -0.45 && vF3p.y < -0.45 ) { float a = 0.0;',
      '  for ( int i = 0; i < ' + F3_MOUTH_SEG + '; i ++ ) { vec4 g = vF3p.x < 0.0 ? f3Mg[ i ] : f3Mg[ i + ' + F3_MOUTH_SEG + ' ]; vec3 w = vF3p.x < 0.0 ? f3Mw[ i ] : f3Mw[ i + ' + F3_MOUTH_SEG + ' ];',
      '    if ( w.z > 0.0 ) a = max( a, w.z * f3Ln( vF3p.xy, vec3( g.xy, w.x ), vec3( g.zw, w.y ) ) ); }',
      '  diffuseColor.rgb *= 1.0 - min( 0.75, a ) * vec3( 0.78, 0.96, 0.96 ); }'].join('\n')); };
  mat.customProgramCacheKey = function () { return (key ? key.call(this) : '') + '|f3line'; }; mat.needsUpdate = true; }
/* the line's points for this pose */
function f3Line(F, x) { const f = F.fold, l = F3_FOLD.line, U = f.lineU; [0, 1].forEach(sd => { const a = F.by[l.from[0].replace('$', 'LR'[sd])], b = F.by[l.to[0].replace('$', 'LR'[sd])], right = sd === f.right, sg = right ? 1 : -1, out = (right ? U.f3Lr : U.f3Ll).value;
  U.f3Lk.value.setComponent(right ? 1 : 0, a && b ? f3Clamp(l.how(x, sd)) * l.deep : 0); if (!a || !b) return;
  const ex = F.end && F.end[sd] != null ? b.q.x + (F.end[sd] - b.q.x) * .55 : b.q.x, ax = (a.q.x - F.cx) / F.u + sg * l.from[1], ay = (a.q.y - f.ey) / F.u + l.from[2], bx = (ex - F.cx) / F.u + sg * l.to[1], by = (b.q.y - f.ey) / F.u + l.to[2];
  for (let i = 0; i <= F3_LINE_SEG; i++) { const t = i / F3_LINE_SEG, h = 4 * t * (1 - t); out[i].set(ax + (bx - ax) * t + sg * h * l.bow, ay + (by - ay) * t, .05 + .95 * Math.pow(Math.sin(Math.PI * Math.pow(t, .65)), 1.1)); } }); }
function f3FoldSetup(F) { F.fold = null; if (F.id !== 'base') return; const idx = new Map(F.spots.map(s => [s.b, s])), ms = [], pts = [], at = new Map(), tris = [], v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(F.root.matrixWorld).invert();
  F.root.traverse(o => { if (F.fit ? !o.userData.ffSkin : !o.isSkinnedMesh || /_ink$/.test(o.name) || !/^(face|lips|torso|ears?)/i.test(((o.material && o.material.name) || '').replace(/^.*?(?=face|lips|torso|ears?)/i, ''))) return;
    const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = si.count, id = new Int32Array(n).fill(-1); let hit = 0;
    const gets = i => { const w = []; for (let k = 0; k < 4; k++) { const x = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)][k], s = idx.get(o.skeleton.bones[[si.getX(i), si.getY(i), si.getZ(i), si.getW(i)][k]]); if (x > .001 && s) w.push(s, x); } if (w.length) hit++; return w; };
    const W = []; for (let i = 0; i < n; i++) W.push(gets(i)); if (!hit) return; ms.push({o, g, n, id, W}); });
  if (!ms.length) return;
  // the moving skin and the ring of still skin round it, points on material borders joined
  ms.forEach(m => { const ix = m.g.index ? m.g.index.array : Uint32Array.from({length: m.n}, (_, i) => i), pa = m.g.attributes.position;
    const pt = i => { if (m.id[i] >= 0) return m.id[i]; m.o.boneTransform(i, v.fromBufferAttribute(pa, i)); v.applyMatrix4(m.o.matrixWorld).applyMatrix4(inv); const k = Math.round(v.x * 5e4) + ',' + Math.round(v.y * 5e4) + ',' + Math.round(v.z * 5e4); let a = at.get(k); if (a === undefined) { a = pts.length; at.set(k, a); pts.push({p: [v.x, v.y, v.z], w: m.W[i]}); } return m.id[i] = a; };
    for (let t = 0; t < ix.length; t += 3) if (m.W[ix[t]].length || m.W[ix[t + 1]].length || m.W[ix[t + 2]].length) tris.push(pt(ix[t]), pt(ix[t + 1]), pt(ix[t + 2])); });
  const N = pts.length, f = F.fold = {N, T: Uint32Array.from(tris), P0: new Float32Array(N * 3), P: new Float32Array(N * 3), n0: new Float32Array(N * 3), n: new Float32Array(N * 3), c0: new Float32Array(N), c: new Float32Array(N), w: pts.map(p => p.w), nb: [], ms: []};
  pts.forEach((p, i) => f.P0.set(p.p, i * 3)); const nb = pts.map(() => new Set()); for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) { nb[tris[t + k]].add(tris[t + (k + 1) % 3]); nb[tris[t + k]].add(tris[t + (k + 2) % 3]); } f.nb = nb.map(s => Uint32Array.from(s));
  f3FoldGeo(f, f.P0, f.n0, f.c0);
  const pts0 = () => Array.from({length: F3_LINE_SEG + 1}, () => new THREE.Vector3()), U = f.lineU = {f3Ll: {value: pts0()}, f3Lr: {value: pts0()}, f3Lk: {value: new THREE.Vector2()}, f3Eg: {value: Array.from({length: 2 * F3_EYE_SEG}, () => new THREE.Vector4(0, 0, 1, 1))}, f3Ew: {value: Array.from({length: 2 * F3_EYE_SEG}, () => new THREE.Vector3())}, f3Eon: {value: 0}, f3Mg: {value: Array.from({length: 2 * F3_MOUTH_SEG}, () => new THREE.Vector4(0, 0, 1, 1))}, f3Mw: {value: Array.from({length: 2 * F3_MOUTH_SEG}, () => new THREE.Vector3())}, f3Mon: {value: 0}, f3In: {value: F.fit ? 1 : 0}}; f.right = F.eye[0].x > F.eye[1].x ? 0 : 1;   // right: which side of the face lies at x > 0
  f.ey = (F.eye[0].y + F.eye[1].y) / 2; f.ez = (F.eye[0].z + F.eye[1].z) / 2;
  ms.forEach(m => { const g = m.g.clone(), shells = f3Shells(m.o); shells.forEach(q => { q.geometry = g; }); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(m.n * 3).fill(1), 3));
    const fp = new THREE.BufferAttribute(new Float32Array(m.n * 3).fill(-9), 3); g.setAttribute('f3p', fp);
    m.o.material = m.o.material.clone(); if (typeof c3dShadeHook === 'function') c3dShadeHook(m.o.material); f3LineHook(m.o.material, U); m.o.material.vertexColors = true; if (!(m.o.morphTargetInfluences || []).some(Boolean)) m.o.material.morphTargets = false;   // shape keys take 8 of the 16 values a graphics card allows per point; none is in use here
    m.o.material.needsUpdate = true;
    const list = []; for (let i = 0; i < m.n; i++) if (m.id[i] >= 0) list.push(i); f.ms.push({wet: F.fit && F.fit.wet && F.fit.wet.get(m.o) || null, pos: fp, nor: g.attributes.normal, col: g.attributes.color, list: Uint32Array.from(list), id: m.id, n0: Float32Array.from(g.attributes.normal.array)}); }); }
/* normals and how hollow each point is, from the points P */
function f3FoldGeo(f, P, n, c) { const T = f.T; n.fill(0);
  for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z; n[b] += x; n[b + 1] += y; n[b + 2] += z; n[d] += x; n[d + 1] += y; n[d + 2] += z; }
  for (let i = 0; i < f.N; i++) { const o = i * 3, l = Math.hypot(n[o], n[o + 1], n[o + 2]) || 1; n[o] /= l; n[o + 1] /= l; n[o + 2] /= l; const B = f.nb[i]; let x = 0, y = 0, z = 0, e = 0;
    for (let k = 0; k < B.length; k++) { const q = B[k] * 3, dx = P[q] - P[o], dy = P[q + 1] - P[o + 1], dz = P[q + 2] - P[o + 2]; x += dx; y += dy; z += dz; e += Math.sqrt(dx * dx + dy * dy + dz * dz); } c[i] = e ? (x * n[o] + y * n[o + 1] + z * n[o + 2]) / e : 0; } }
function f3Folds(F, x) { const f = F.fold; if (!f) return; F.spots.forEach(s => s.M.multiplyMatrices(s.D, s.Ai)); const P = f.P, P0 = f.P0, dk = f.dk || (f.dk = new Float32Array(f.N));
  for (let i = 0; i < f.N; i++) { const o = i * 3, w = f.w[i], x = P0[o], y = P0[o + 1], z = P0[o + 2]; let X = x, Y = y, Z = z; for (let k = 0; k < w.length; k += 2) { const e = w[k].M.elements, a = w[k + 1]; X += (e[0] * x + e[4] * y + e[8] * z + e[12] - x) * a; Y += (e[1] * x + e[5] * y + e[9] * z + e[13] - y) * a; Z += (e[2] * x + e[6] * y + e[10] * z + e[14] - z) * a; } P[o] = X; P[o + 1] = Y; P[o + 2] = Z; }
  f3FoldGeo(f, P, f.n, f.c);
  // how far each normal turned, evened out over its neighbours twice: a triangle pinched at the lip corner must not flash dark
  let A = f.a || (f.a = new Float32Array(f.N * 3)), B2 = f.b || (f.b = new Float32Array(f.N * 3)); for (let i = 0; i < A.length; i++) A[i] = f.n[i] - f.n0[i];
  for (let r = 0; r < 2; r++) { for (let i = 0; i < f.N; i++) { const B = f.nb[i], o = i * 3, e = .7 / (B.length || 1); let x = 0, y = 0, z = 0; for (let k = 0; k < B.length; k++) { const q = B[k] * 3; x += A[q]; y += A[q + 1]; z += A[q + 2]; } B2[o] = A[o] * .3 + x * e; B2[o + 1] = A[o + 1] * .3 + y * e; B2[o + 2] = A[o + 2] * .3 + z * e; } const t = A; A = B2; B2 = t; }
  for (let i = 0; i < f.N; i++) { const B = f.nb[i]; let a = 0; for (let k = 0; k < B.length; k++) a += f.c[B[k]] - f.c0[B[k]]; dk[i] = Math.max(0, .5 * (f.c[i] - f.c0[i]) + .5 * a / (B.length || 1) - .025) * F3_FOLD.dark; }   // evened out over the neighbours: a fold, not a dot
  f3Line(F, x); f3Creases(F, x, F3_EYE_LINES, F3_EYE_SEG, 'f3Eg', 'f3Ew', 'f3Eon'); f3Creases(F, x, F3_MOUTH_LINES, F3_MOUTH_SEG, 'f3Mg', 'f3Mw', 'f3Mon');
  f.ms.forEach(m => { const na = m.nor.array, ca = m.col.array, pa = m.pos.array, L = m.list; for (let q = 0; q < L.length; q++) { const i = L[q], o = i * 3, p = m.id[i], a = p * 3, w = f.w[p]; let x = m.n0[o] + A[a], y = m.n0[o + 1] + A[a + 1], z = m.n0[o + 2] + A[a + 2];
      // the graphics card turns normals with the bones again: hand it the normal turned back
      let X = x, Y = y, Z = z; for (let k = 0; k < w.length; k += 2) { const e = w[k].M.elements, b = w[k + 1]; X += (e[0] * x + e[1] * y + e[2] * z - x) * b; Y += (e[4] * x + e[5] * y + e[6] * z - y) * b; Z += (e[8] * x + e[9] * y + e[10] * z - z) * b; }
      const l = Math.hypot(X, Y, Z) || 1; na[o] = X / l; na[o + 1] = Y / l; na[o + 2] = Z / l;
      pa[o] = (P[a] - F.cx) / F.u; pa[o + 1] = (P[a + 1] - f.ey) / F.u; pa[o + 2] = (P[a + 2] - f.ez) / F.u;
      const d = Math.min(F3_FOLD.max, dk[p]); ca[o] = 1 - d * F3_FOLD.tint[0]; ca[o + 1] = 1 - d * F3_FOLD.tint[1]; ca[o + 2] = 1 - d * F3_FOLD.tint[2]; if (m.wet && m.wet[i]) { const e = m.wet[i]; ca[o] *= 1 - .5 * e; ca[o + 1] *= 1 - .8 * e; ca[o + 2] *= 1 - .75 * e; } }
    m.nor.needsUpdate = m.col.needsUpdate = m.pos.needsUpdate = true; }); }
function f3FoldRest(F) { if (F.fold) F.fold.lineU.f3Lk.value.set(0, 0), F.fold.lineU.f3Eon.value = F.fold.lineU.f3Mon.value = 0; if (F.fold) F.fold.ms.forEach(m => { m.nor.array.set(m.n0); m.col.array.fill(1); m.nor.needsUpdate = m.col.needsUpdate = true; }); }
/* a mesh and its ink outline (same geometry) */
function f3Shells(o) { return [o].concat(o.parent.children.filter(c => c !== o && c.isSkinnedMesh && c.name === o.name + '_ink')); }
function f3CleanSkin(F) { const done = new Set(), all = []; F.root.traverse(o => { if (o.isSkinnedMesh && !/_ink$/.test(o.name)) all.push(o); });
  all.forEach(o => { if (done.has(o.geometry)) return; const mt = (Array.isArray(o.material) ? o.material[0] : o.material) || {}, nm = (o.name + ' ' + (mt.name || '')).toLowerCase();
    const eye = /iris|sclera|pupil|cornea|(^|[^a-z])eyes?([^a-z]|$)/.test(nm) && !/brow|lash|lid/.test(nm), teeth = /teeth/.test(nm); if (!eye && !teeth) return; done.add(o.geometry);
    const g = o.geometry.clone(); f3Shells(o).forEach(c => { c.geometry = g; });   // fighters share geometry: this model gets its own
    const sk = o.skeleton.bones, si = g.attributes.skinIndex, sw = g.attributes.skinWeight; if (!si || !sw || sw.normalized) return;
    const want = eye ? F.R.eyes : F.id === 'base' ? ['upperTeeth', 'lowerTeeth'] : []; const wi = want.map(n => sk.findIndex(b => b.name === n)); if (!wi.length || wi.some(i => i < 0)) return;
    f3Pieces(g).forEach(L => { if (teeth && L.length > 200) return;   // the gums / mouth bag bend with the lips
      const t = wi.map(() => 0); L.forEach(i => { for (let k = 0; k < 4; k++) { const w = wi.indexOf(si.array[i * 4 + k]); if (w >= 0) t[w] += sw.array[i * 4 + k]; } });
      const best = t[0] >= t[1] ? 0 : 1; if (t[best] <= 0) return;
      L.forEach(i => { for (let k = 0; k < 4; k++) { si.array[i * 4 + k] = k ? 0 : wi[best]; sw.array[i * 4 + k] = k ? 0 : 1; } }); });
    si.needsUpdate = sw.needsUpdate = true; }); }
/* Lucia's upper lip: some points on its edge and lining follow the jaw by a tenth to a fifth, so an open mouth drags them down into a
   dark flap beside the corner. That share goes back to the upper lip (this model's own copy only). */
function f3UpperLip(F) { if (F.id !== 'base') return; const done = new Set(), all = []; F.root.traverse(o => { if (o.isSkinnedMesh && !/_ink$/.test(o.name)) all.push(o); });
  all.forEach(o => { if (done.has(o.geometry)) return; const sk = o.skeleton.bones, s0 = o.geometry.attributes.skinIndex, w0 = o.geometry.attributes.skinWeight; if (!s0 || !w0 || w0.normalized) return;
    const up = new Set(), low = new Set(); let jaw = -1; sk.forEach((b, i) => { if (/^lipUpper/.test(b.name)) up.add(i); else if (/^lipLower/.test(b.name)) low.add(i); else if (b.name === F.R.jaw) jaw = i; });
    const fix = []; for (let i = 0; i < s0.count; i++) { let u = 0, l = 0, j = -1, m = -1; for (let k = 0; k < 4; k++) { const b = s0.array[i * 4 + k], w = w0.array[i * 4 + k]; if (w <= 0) continue; if (up.has(b)) { u += w; if (m < 0 || w > w0.array[i * 4 + m]) m = k; } else if (low.has(b)) l += w; else if (b === jaw) j = k; } if (j >= 0 && u > .35 && l < .1 && w0.array[i * 4 + j] < .35) fix.push([i * 4 + j, i * 4 + m]); }
    if (!fix.length) return; const g = o.geometry.clone(); done.add(g); f3Shells(o).forEach(c => { c.geometry = g; }); const sw = g.attributes.skinWeight; fix.forEach(([j, m]) => { sw.array[m] += sw.array[j]; sw.array[j] = 0; }); sw.needsUpdate = true; }); }
/* Cheek bones (Daniel 2026-12-28: in a shout "the cheeks look too puffy like she's got food in her mouth"). Lucia's skin
   between the mouth corner and the jaw is weighted almost all to the Jaw bone, so it moves as one block and no face bone can
   hollow it. On this loaded copy only, a share of that Jaw weight goes to one new bone a side (cheekHollowL / R, under the
   Jaw), which rides the jaw EXACTLY (same turn, same place, same narrowing): every face looks as before until f3Thin pulls
   them in, back and up as the mouth opens wide. The .glb, the rig file and their weights are never touched. */
const F3_HOLLOW = {at: [.75, -1.2, -.05], dx: [.42, .8, 1.15], dy: [-1.6, -1.15, -.65], levels: 10};   // centre and spread [from, peak, to] in u from the middle between the eyes; levels = bones per side
/* The cheek beside and below the mouth corner (Daniel 2026-12-28: "it looks like a chipmunk"): on Lucia that skin is mostly
   Jaw-weighted, so it swings down with the jaw as one round block. Each such point hands its WHOLE Jaw weight (same slot,
   same weight) to one of a few bones that sit exactly where the Jaw is: at rest and in every pose that does not open wide
   the skin moves exactly as before. Which bone = how deep in the cheek the point lies (1/levels .. 1); f3Thin moves them
   off the jaw by that share. Loaded copy only, the saved model and its weights stay as they are. */
function f3CheekBones(F, A, B) { const jawB = B[F.R.jaw]; if (!jawB) return; const H = F3_HOLLOW, u = F.u, ey = F.eye[0].y, ez = F.eye[0].z, v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(F.root.matrixWorld).invert();
  const bump = (t, [a, m, b]) => t <= a || t >= b ? 0 : t < m ? Math.sin((t - a) / (m - a) * Math.PI / 2) ** 2 : Math.cos((t - m) / (b - m) * Math.PI / 2) ** 2;
  let made = null; const done = new Set();
  F.root.traverse(o => { if (!o.isSkinnedMesh || /_ink$/.test(o.name) || done.has(o.geometry) || !/face|torso|skin|body|head/i.test(((o.material && o.material.name) || '') + ' ' + o.name) || /teeth|lip|ear|hair|brow|lash|eye/i.test((o.material && o.material.name) || '')) return; const sk = o.skeleton, J = sk.bones.indexOf(jawB), g0 = o.geometry, s0 = g0.attributes.skinIndex, w0 = g0.attributes.skinWeight; if (J < 0 || !s0 || !w0) return;
    const moves = []; for (let i = 0; i < s0.count; i++) { let k = -1; for (let q = 0; q < 4; q++) if (s0.array[i * 4 + q] === J && w0.array[i * 4 + q] > 0) k = q; if (k < 0) continue;
      v.fromBufferAttribute(g0.attributes.position, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); const dx = (v.x - F.cx) / u, r = bump(Math.abs(dx), H.dx) * bump((v.y - ey) / u, H.dy) * bump((v.z - ez) / u, [-1.25, 0, 9]), lv = Math.round(r * H.levels); if (lv < 1) continue;
      moves.push([i, k, (dx >= 0 ? 0 : 1) * H.levels + lv - 1]); }
    if (!moves.length) return;
    if (!made) { const M = A(jawB); made = []; for (let n = 0; n < 2 * H.levels; n++) { const b = new THREE.Bone(), sd = n >= H.levels ? 1 : 0; b.name = 'cheekHollow' + 'LR'[sd] + (n % H.levels + 1); b.userData.f3r = (n % H.levels + 1) / H.levels; b.userData.f3sd = sd;
        jawB.add(b); B[b.name] = b; made.push(b); } }   // identity under the Jaw: exactly the Jaw's place
    const base = sk.bones.length, S = new THREE.Skeleton(sk.bones.concat(made), sk.boneInverses.concat(made.map(() => sk.boneInverses[J].clone())));
    const g = g0.clone(); done.add(g); const si = g.attributes.skinIndex; moves.forEach(([i, k, n]) => { si.array[i * 4 + k] = base + n; }); si.needsUpdate = true;
    f3Shells(o).forEach(c => { c.geometry = g; c.bind(S, c.bindMatrix.clone()); }); });
  // earrings Lucia's model hangs partly on the Jaw and the jaw-clench bones: in a wide shout their swing bent the hoop into a D. A hoop hangs from the
  // ear lobe, which is the head's: on the loaded copy its Jaw share goes to the Jaw's parent bone
  F.root.traverse(o => { if (!o.isSkinnedMesh || !/earring/i.test(((o.material && o.material.name) || '') + ' ' + o.name)) return; const sk = o.skeleton, H = sk.bones.indexOf(jawB.parent), off = new Set(sk.bones.map((b, i) => b === jawB || /^jawClench/.test(b.name) ? i : -1).filter(i => i >= 0)), si = o.geometry.attributes.skinIndex; if (H < 0 || !si || !off.size) return;
    for (let i = 0; i < si.array.length; i++) if (off.has(si.array[i])) si.array[i] = H; si.needsUpdate = true; });
  F.root.updateMatrixWorld(true); if (made) F.hollow = made; }
/* Skin slide (Daniel 2026-12-28, the chipmunk cheek): bones alone cannot flatten the round cheek between the mouth corner and
   the ear, because Lucia's model ties that skin to the Jaw as one block. On the loaded copy only, each point of that cheek
   gets a small rest-space offset (into the face along its normal, a little back and up, strongest mid-cheek, fading to
   nothing at the edges) that the vertex shader adds before skinning, times one number f3Thin drives from how wide the
   jaw opens (thin.slide.from .. open[1] degrees). Talking, blinking and closed faces: 0, so exactly as modelled. */
function f3SkinSlide(F) { const T = F.R.thin, S = T && T.slide; if (!S) return; const u = F.u, ey = F.eye[0].y, ez = F.eye[0].z, v = new THREE.Vector3(), n = new THREE.Vector3(), inv = new THREE.Matrix4().copy(F.root.matrixWorld).invert();
  const bump = (t, [a, m, b]) => t <= a || t >= b ? 0 : t < m ? Math.sin((t - a) / (m - a) * Math.PI / 2) ** 2 : Math.cos((t - m) / (b - m) * Math.PI / 2) ** 2;
  const U = {value: 0}; let any = false;
  F.root.traverse(o => { if (!o.isSkinnedMesh || /_ink$/.test(o.name) || !/face|torso/i.test(((o.material && o.material.name) || '') + ' ' + o.name) || /lip|teeth|eye|lash|brow/i.test((o.material && o.material.name) || '')) return;   // the Torso surface carries the skin behind the jaw angle: it slides with the face so the seam stays shut
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal; if (!P || !N || g.attributes.f3slide) return;
    const toRoot = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), back = new THREE.Matrix4().copy(toRoot).invert(), nm = new THREE.Matrix3().getNormalMatrix(toRoot), d = new Float32Array(P.count * 3); let hit = 0;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(toRoot); const dx = (v.x - F.cx) / u, r = bump(Math.abs(dx), S.dx) * bump((v.y - ey) / u, S.dy) * bump((v.z - ez) / u, [-1.4, 0, 9]); if (r < .002) continue;
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); const w = v.clone().addScaledVector(n, -S.depth * u * r); w.z -= S.back * u * r; w.y += S.up * u * r; w.applyMatrix4(back).sub(v.fromBufferAttribute(P, i));
      d[i * 3] = w.x; d[i * 3 + 1] = w.y; d[i * 3 + 2] = w.z; hit++; }
    if (!hit) return; g.setAttribute('f3slide', new THREE.BufferAttribute(d, 3)); any = true;
    // the shading must follow the new shape too, else a flattened cheek still lights up round: normal change = normals of the
    // slid copy minus normals of the plain copy, both computed the same way, so the model's own normals and seams stay
    const nrm = q => { const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.BufferAttribute(q, 3)); if (g.index) t.setIndex(g.index); t.computeVertexNormals(); return t.attributes.normal.array; };
    const p0 = Float32Array.from(P.array), p1 = Float32Array.from(P.array); for (let i = 0; i < d.length; i++) p1[i] += d[i]; const n0 = nrm(p0), n1 = nrm(p1), dn = new Float32Array(d.length); for (let i = 0; i < dn.length; i++) dn[i] = n1[i] - n0[i];
    g.setAttribute('f3slideN', new THREE.BufferAttribute(dn, 3));
    f3Shells(o).forEach(c => { const m0 = c.material; if (Array.isArray(m0)) return; const m = m0.clone(), prev = m0.onBeforeCompile, key = m0.customProgramCacheKey;
      m.onBeforeCompile = function (sh, r) { if (prev) prev.call(this, sh, r); sh.uniforms.f3Slide = U; sh.vertexShader = 'attribute vec3 f3slide;\nattribute vec3 f3slideN;\nuniform float f3Slide;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n\tobjectNormal = normalize(objectNormal + f3slideN * f3Slide);').replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed += f3slide * f3Slide;'); };
      m.customProgramCacheKey = function () { return (key ? key.call(this) : '') + '|f3slide'; }; c.material = m; }); });
  if (any) F.skinSlide = U; }
/* Fangs: each canine gets a bone of its own at its gum line (under the teeth bone it sits on), so "baring fangs" is a
   bone's length too. 0 = the tooth as modelled. Only for teeth modelled one by one. */
function f3Fangs(F, W) { if (F.id !== 'base') return; let T = null; F.root.traverse(o => { if (o.isSkinnedMesh && !/_ink$/.test(o.name) && /teeth/i.test((o.material && o.material.name) || '')) T = o; }); if (!T) return;
  const g = T.geometry, v = new THREE.Vector3(), sk = T.skeleton, up = sk.bones.findIndex(b => b.name === 'upperTeeth'), lo = sk.bones.findIndex(b => b.name === 'lowerTeeth'), si = g.attributes.skinIndex; if (up < 0 || lo < 0) return;
  const inv = new THREE.Matrix4().copy(F.root.matrixWorld).invert(), at = i => { v.fromBufferAttribute(g.attributes.position, i); T.boneTransform(i, v); return v.applyMatrix4(T.matrixWorld).applyMatrix4(inv); };
  const teeth = f3Pieces(g).filter(L => L.length <= 200).map(L => { const lo3 = [9, 9, 9], hi = [-9, -9, -9]; L.forEach(i => at(i).toArray().forEach((a, k) => { lo3[k] = Math.min(lo3[k], a); hi[k] = Math.max(hi[k], a); })); return {L, a: lo3, b: hi, x: (lo3[0] + hi[0]) / 2 - F.cx, z: hi[2], j: si.array[L[0] * 4] === up ? up : si.array[L[0] * 4] === lo ? lo : -1}; });
  F.fangs = []; const ibs = [];
  [up, lo].forEach(j => [1, -1].forEach(sd => { const row = teeth.filter(t => t.j === j && t.x * sd > (F.fit ? .1 * F.kx : .03) * F.u).sort((p, q) => q.z - p.z), t = row[1]; if (!t) return;   // front to back: lateral incisor, canine
    const par = sk.bones[j], y = j === up ? t.b[1] : t.a[1], hold = new THREE.Bone(), b = new THREE.Bone(); b.name = 'Swing_Fang_' + (j === up ? 'U' : 'D') + (sd > 0 ? 'L' : 'R'); hold.name = b.name + '_0'; b.userData.f3k = j === up ? 1 : .6;
    const loc = W(par).invert().multiply(new THREE.Matrix4().makeTranslation((t.a[0] + t.b[0]) / 2, y, (t.a[2] + t.b[2]) / 2)); loc.decompose(hold.position, hold.quaternion, hold.scale); par.add(hold); hold.add(b);   // hold = the socket, b only ever scales
    t.L.forEach(i => { si.array[i * 4] = sk.bones.length + F.fangs.length; }); F.fangs.push(b); ibs.push(loc.invert().multiply(sk.boneInverses[j])); }));
  const S = new THREE.Skeleton(sk.bones.concat(F.fangs), sk.boneInverses.concat(ibs)); f3Shells(T).forEach(o => o.bind(S, o.bindMatrix.clone())); F.root.updateMatrixWorld(true);
  si.needsUpdate = true; }

/* Irises: a bone at the middle of each iris disc and one for the pupil on it (both under the eyeball's bone, only ever
   scaled), so eyes can stare with small irises or widen their pupils. The iris disc is a ring: its inner edge belongs to the
   pupil, its outer edge to the iris. The white of the eye has a hole as big as the iris: the hole's edge goes with the iris too. */
function f3Irises(F, W) { if (F.id !== 'base') return; const ms = []; F.root.traverse(o => { const n = (o.material && o.material.name) || ''; if (o.isSkinnedMesh && !/_ink$/.test(o.name) && /iris|pupil|sclera/i.test(n)) ms.push({o, pupil: /pupil/i.test(n), white: /sclera/i.test(n)}); });
  if (!ms.some(m => m.pupil) || !ms.some(m => !m.pupil && !m.white)) return; const v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(F.root.matrixWorld).invert(), E = [null, null];
  const at = (o, i) => { v.fromBufferAttribute(o.geometry.attributes.position, i); o.boneTransform(i, v); return v.applyMatrix4(o.matrixWorld).applyMatrix4(inv).clone(); };
  ms.forEach(m => { m.P = f3Pieces(m.o.geometry).map(L => { const q = L.map(i => at(m.o, i)), c = new THREE.Box3().setFromPoints(q); return {L, q, c: c.getCenter(new THREE.Vector3()), r: (c.max.x - c.min.x) / 2}; }); });
  [0, 1].forEach(sd => { const near = m => m.P.filter(p => Math.abs(p.c.x - F.eye[sd].x) < .2 * F.u)[0], I = near(ms.find(m => !m.pupil && !m.white)), U = near(ms.find(m => m.pupil)); if (I && U) E[sd] = {c: I.c, r: I.r, cut: (I.r + U.r) / 2}; }); if (!E[0] || !E[1]) return;
  F.irises = E.map((e, sd) => { const par = F.root.getObjectByName(F.R.eyes[sd]) || F.spots.find(s => s.spec.eye && s.side === sd).b, hold = new THREE.Bone(), a = new THREE.Bone(), b = new THREE.Bone(); a.name = 'Swing_Iris_' + 'LR'[sd]; b.name = 'Swing_Pupil_' + 'LR'[sd]; hold.name = a.name + '_0';
    const wm = new THREE.Matrix4().makeTranslation(e.c.x, e.c.y, e.c.z); W(par).clone().invert().multiply(wm).decompose(hold.position, hold.quaternion, hold.scale); par.add(hold); hold.add(a); a.add(b); return {par, iris: a, pupil: b, wm}; });
  ms.forEach(m => { const sk = m.o.skeleton, n = sk.bones.length, si = m.o.geometry.attributes.skinIndex, ib = []; F.irises.forEach((e, sd) => { const k = sk.bones.indexOf(e.par), I = W(e.par).clone().invert().multiply(e.wm).invert().multiply(sk.boneInverses[k]); ib.push(I, I.clone()); });
    m.P.forEach(p => { const sd = Math.abs(p.c.x - F.eye[0].x) < Math.abs(p.c.x - F.eye[1].x) ? 0 : 1, e = E[sd]; p.L.forEach((i, q) => { if (m.white && (p.q[q].z < F.eye[sd].z || Math.hypot(p.q[q].x - e.c.x, p.q[q].y - e.c.y) > e.r * 1.03)) return; const inner = m.pupil || !m.white && Math.hypot(p.q[q].x - e.c.x, p.q[q].y - e.c.y) < e.cut; si.array[i * 4] = n + sd * 2 + (inner ? 1 : 0); }); }); si.needsUpdate = true;
    const S = new THREE.Skeleton(sk.bones.concat(...F.irises.map(e => [e.iris, e.pupil])), sk.boneInverses.concat(ib)); f3Shells(m.o).forEach(o => o.bind(S, o.bindMatrix.clone())); }); F.root.updateMatrixWorld(true); }

/* ================================================================== 3. presets ================================= */
/* run: on (ms in), hold (ms; loop = until told otherwise), off (ms out). over = overshoot, asym = left / right difference,
   lead = control -> ms later than the rest, live = {amp: slow drift, trem: tension shake, breath: [ms per breath, pose],
   hush: ms of stillness first}, blink = how often blinks may come (0 = never, 1 = normal), keys = [{t, d, p, e}] = arrives at
   t ms having travelled for d ms (a preset with a story, e.g. winded); without keys it is one pose p. */
const F3_LEAD = {lidU: 0, lidL: 5, gaze: 0, browI: 15, browC: 15, browM: 25, browO: 35, bridge: 40, noseS: 45, nostril: 50, cheek: 45, crease: 50, lipUM: 40, lipUI: 45, lipUO: 50, corner: 55, lipLM: 50, lipLI: 50, lipLO: 55, jowl: 60, chin: 55, jaw: 65, jawSh: 65, tongue: 75, fang: 0, iris: 0, pupil: 20};
const F3_EYES = {
  neutral: {label: 'Neutral', on: 300, hold: 2000, off: 300, loop: true, blink: 1, live: {amp: .012}, p: {}},
  stoic: {label: 'Stoic', on: 380, hold: 3000, off: 420, loop: true, soft: true, blink: .45, live: {amp: .004}, p: {browI: [0, -.015, 0], browM: [0, -.015, 0], browO: [0, -.01, 0], lidU: .16, lidL: .02}},
  glare: {label: 'Glare', on: 130, hold: 2400, off: 320, loop: true, over: .06, asym: .1, blink: .25, live: {amp: .03}, p: {
    browI: [-.07, -.155, .04], browM: [-.03, -.1, .02], browO: {L: [.01, .075, 0], R: [.01, .04, 0]}, browC: [0, -.05, .03], bridge: [0, .015, .01], pupil: -.2, lidU: .12, lidL: .3, cheek: {L: [0, .055, .015], R: [0, .025, .01]}, noseS: [0, .02, .005]}},
  fury: {label: 'Fury', on: 75, hold: 700, off: 380, over: .1, asym: .14, blink: 0, live: {amp: .04, trem: .009}, p: {
    browI: [-.07, -.15, .04], browM: {L: [-.02, -.04, .02], R: [-.03, -.12, .02]}, browO: {L: [.01, .11, 0], R: [.01, .02, 0]}, browC: [0, -.065, .03], bridge: [0, .045, .02], noseS: [0, .06, .015], iris: -.1, pupil: -.25,
    lidU: {L: -.24, R: .04}, lidL: {L: .16, R: .34}, cheek: {L: [0, .03, .01], R: [0, .06, .02]}}},
  resolve: {label: 'Resolve', on: 190, hold: 2600, off: 360, loop: true, over: .03, asym: .08, blink: .5, live: {amp: .02, breath: [2600, {browM: [0, .012, 0], browO: [0, .015, 0], lidU: -.03}]}, p: {
    browI: [-.03, -.05, .02], browM: [0, -.005, .012], browO: [.005, .075, 0], browC: [0, 0, .008], lidU: .02, lidL: .23, gaze: [0, 4], cheek: [0, .03, .01]}},
  shocked: {label: 'Shocked', on: 80, hold: 800, off: 520, over: .08, asym: .04, blink: 0, live: {amp: .01, trem: .004, hush: 200}, p: {
    browI: [-.045, .16, .01], browM: [-.01, .1, 0], browO: [0, .045, 0], browC: [0, .06, .01], lidU: -.4, lidL: -.16, gaze: [0, 0], iris: -.26, pupil: -.35}},
  surprised: {label: 'Surprised', on: 110, hold: 620, off: 420, over: .12, asym: .08, blink: .6, live: {amp: .02}, keys: [
    {t: 85, d: 85, p: {lidU: .7, lidL: .2, browI: [-.02, -.05, .01], browM: [0, -.05, 0], browO: [0, -.03, 0], cheek: [0, .03, .01]}, e: 'out'},
    {t: 210, d: 125, p: {browI: [.005, .19, 0], browM: [0, .22, 0], browO: [0, .17, 0], browC: [0, .11, 0], lidU: -.36, lidL: -.06, iris: -.1, pupil: .15}, e: 'over'},
    {t: 900, d: 600, p: {browI: [.005, .165, 0], browM: [0, .19, 0], browO: [0, .145, 0], browC: [0, .09, 0], lidU: -.27, lidL: -.03, iris: -.05, pupil: .15}, e: 'io'}]},
  smile: {label: 'Smiling eyes', on: 260, hold: 2400, off: 420, loop: true, over: .02, asym: .1, blink: .8, live: {amp: .025}, p: {
    browI: [0, .08, 0], browM: [0, .09, 0], browO: [0, .03, 0], lidU: .06, lidL: .54, pupil: .15, cheek: [.01, .25, .07], noseS: [0, .015, 0]}},
  snarl: {label: 'Snarling eyes', on: 115, hold: 2200, off: 320, loop: true, over: .07, asym: .16, blink: .2, live: {amp: .035, twitch: {noseS: [0, .025, .006], bridge: [0, .012, .004]}}, p: {
    browI: [-.075, -.15, .045], browM: {L: [-.03, -.12, .02], R: [-.03, -.085, .02]}, browO: [0, -.02, 0], browC: [0, -.07, .035], bridge: [0, .07, .03], noseS: {L: [0, .12, .024], R: [0, .09, .02]}, lidU: .17, lidL: {L: .5, R: .4}, pupil: -.15, cheek: {L: [0, .11, .035], R: [0, .08, .025]}}},
  wince: {label: 'Wince', on: 90, hold: 320, off: 360, asym: .12, blink: 0, live: {amp: .03, trem: .004}, p: {
    browI: [-.08, -.14, .045], browM: [-.035, -.15, .025], browO: [-.01, -.09, 0], browC: [0, -.075, .035], bridge: [0, .06, .025], noseS: [0, .1, .02], lidU: .95, lidL: .5, cheek: [0, .17, .05]}},
  winded: {label: 'Winded eyes', on: 90, hold: 700, off: 560, asym: .12, blink: .3, live: {amp: .025}, keys: [
    {t: 65, d: 65, p: {lidU: -.28, lidL: -.05, browI: [0, .1, 0], browM: [0, .1, 0], browO: [0, .06, 0]}, e: 'out'},
    {t: 210, d: 130, p: {lidU: .78, lidL: .3, browI: [-.06, .02, .02], browM: [-.02, -.05, .01], browO: [0, -.06, 0], browC: [0, .01, .02], cheek: [0, .07, .02], gaze: [0, -6]}, e: 'io'},
    {t: 620, d: 300, p: {lidU: .22, lidL: .5, browI: [-.085, .12, .03], browM: [-.02, -.03, .012], browO: [0, -.1, 0], browC: [0, .06, .02], cheek: [0, .15, .04], gaze: [2, -11]}, e: 'io'},
    {t: 1050, d: 160, p: {lidU: .3, lidL: .56, browI: [-.095, .09, .035], browM: [-.02, -.07, .014], browO: [0, -.12, 0], browC: [0, .05, .025], cheek: [0, .17, .05], gaze: [1, -12]}, e: 'io'},
    {t: 1500, d: 320, p: {lidU: .1, lidL: .12, browI: [-.05, .15, .01], browM: [-.01, .06, 0], browO: [0, -.04, 0], browC: [0, .07, .01], cheek: [0, .02, 0], gaze: [0, -4]}, e: 'io'}]},
  sad: {label: 'Sad', on: 420, hold: 2800, off: 520, loop: true, soft: true, asym: .07, blink: .7, live: {amp: .02, breath: [3200, {browI: [0, .012, 0], lidU: .03}]}, p: {
    browI: [-.08, .18, .025], browM: [-.03, .02, .012], browO: [0, -.1, 0], browC: [0, .055, .02], lidU: .22, lidL: .18, pupil: .25, gaze: [0, -4], cheek: [0, .02, 0]}},
  scared: {label: 'Scared', on: 95, hold: 1800, off: 460, loop: true, over: .06, asym: .06, blink: .35, live: {amp: .015, trem: .008}, p: {
    browI: [-.085, .21, .025], browM: [-.03, .1, .01], browO: [0, -.035, 0], browC: [0, .07, .02], lidU: -.33, lidL: .1, iris: -.16, pupil: .3, gaze: [0, 0]}},
  suspicious: {label: 'Suspicious', on: 240, hold: 2400, off: 360, loop: true, blink: .4, live: {amp: .02}, p: {
    browI: {L: [-.02, .02, .01], R: [-.06, -.12, .03]}, browM: {L: [0, .15, .01], R: [-.02, -.1, .015]}, browO: {L: [.01, .13, 0], R: [0, -.02, 0]}, browC: [0, -.02, .015], lidU: {L: .1, R: .24}, lidL: {L: .24, R: .42}, gaze: [9, 0], cheek: {L: [0, .02, 0], R: [0, .06, .02]}}},
  smug: {label: 'Smug', on: 300, hold: 2600, off: 400, loop: true, soft: true, blink: .4, live: {amp: .02}, p: {
    browI: {L: [0, .03, 0], R: [-.01, -.03, .01]}, browM: {L: [0, .16, 0], R: [0, -.025, 0]}, browO: {L: [.01, .12, 0], R: [.01, .02, 0]}, lidU: {L: .34, R: .4}, lidL: .3, gaze: [5, -5], cheek: [0, .08, .025]}},
  tired: {label: 'Tired', on: 520, hold: 3000, off: 520, loop: true, soft: true, asym: .1, blink: .9, live: {amp: .015, breath: [2600, {lidU: .13, browM: [0, -.012, 0]}]}, p: {browC: [0, .025, .01], 
    browI: [-.04, .1, .012], browM: [-.01, .03, .005], browO: [0, -.05, 0], lidU: .44, lidL: .08, gaze: [0, -9]}},
  closed: {label: 'Closed, calm', on: 320, hold: 2600, off: 380, loop: true, soft: true, blink: 0, live: {amp: .006}, p: {browI: [0, .005, 0], browM: [0, -.01, 0], lidU: .97, lidL: .05}},
  cold: {label: 'Cold stare', on: 340, hold: 2800, off: 360, loop: true, soft: true, blink: .12, live: {amp: .004}, p: {
    browI: [-.02, -.065, .02], browM: [-.01, -.085, .015], browO: [0, -.045, 0], browC: [0, -.02, .015], lidU: .28, lidL: .14, iris: -.12, pupil: -.45, gaze: [0, 2]}},
  wink: {label: 'Wink', on: 95, hold: 260, off: 240, over: .04, blink: 0, live: {amp: .01}, p: {
    browI: {L: [-.02, -.03, .015], R: [0, .04, 0]}, browM: {L: [0, -.05, .01], R: [0, .09, 0]}, browO: {L: [0, -.035, 0], R: [0, .06, 0]}, lidU: {L: .9, R: .06}, lidL: {L: .46, R: .2}, cheek: {L: [.01, .17, .05], R: [0, .05, .015]}}},
  dazed: {label: 'Dazed', on: 200, hold: 500, off: 620, asym: .3, blink: .5, live: {amp: .03}, keys: [
    {t: 200, d: 200, p: {browI: [0, .08, 0], browM: {L: [0, .15, 0], R: [0, .04, 0]}, browO: {L: [0, .08, 0], R: [0, -.02, 0]}, lidU: {L: 0, R: .26}, lidL: 0, pupil: .85, gaze: [-10, 5, 5]}, e: 'io'},
    {t: 760, d: 520, p: {browI: [0, .1, 0], browM: {L: [0, .12, 0], R: [0, .05, 0]}, browO: {L: [0, .06, 0], R: [0, -.02, 0]}, lidU: {L: .16, R: .1}, lidL: 0, pupil: .9, gaze: [7, 9, 7]}, e: 'io'},
    {t: 1400, d: 600, p: {browI: [-.01, .09, 0], browM: {L: [0, .13, 0], R: [0, .03, 0]}, browO: {L: [0, .06, 0], R: [0, -.04, 0]}, lidU: {L: .08, R: .38}, lidL: .02, pupil: .8, gaze: [5, -6, 6]}, e: 'io'}]},
  bored: {label: 'Bored, half lids', on: 420, hold: 3000, off: 460, loop: true, soft: true, asym: .06, blink: .8, live: {amp: .012, breath: [3600, {lidU: .05}]}, p: {
    browI: [-.02, -.06, .015], browM: [0, -.06, .01], browO: [0, .01, 0], lidU: .4, lidL: .1, gaze: [0, -2]}},
  weary: {label: 'Fed up', on: 460, hold: 3000, off: 500, loop: true, soft: true, blink: .7, live: {amp: .015, breath: [3400, {lidU: .05, browI: [0, .012, 0]}]}, p: {
    browI: {L: [-.05, .13, .02], R: [-.05, .09, .02]}, browM: {L: [-.01, .05, .01], R: [-.01, -.01, .01]}, browO: [0, -.045, 0], browC: [0, .03, .015], lidU: {L: .34, R: .42}, lidL: {L: .12, R: .2}, gaze: [0, -3]}},
  side_eye: {label: 'Side glance, wary', on: 260, hold: 2600, off: 380, loop: true, blink: .35, live: {amp: .015}, p: {
    browI: [-.07, -.12, .035], browM: {L: [-.02, -.05, .02], R: [-.02, -.09, .02]}, browO: {L: [0, .05, 0], R: [0, .01, 0]}, browC: [0, -.035, .025], lidU: .2, lidL: {L: .28, R: .34}, pupil: -.1, gaze: [-15, 0], cheek: [0, .03, .01]}},
  contempt: {label: 'Contempt, narrowed', on: 240, hold: 2600, off: 380, loop: true, asym: .1, blink: .2, live: {amp: .02, twitch: {noseS: [0, .02, .004]}}, p: {
    browI: [-.07, -.16, .045], browM: [-.03, -.11, .025], browO: [0, .035, 0], browC: [0, -.055, .03], bridge: [0, .025, .012], lidU: .38, lidL: .42, pupil: -.2, noseS: [0, .05, .01], cheek: [0, .06, .02]}},
  judging: {label: 'Judging, one brow up', on: 260, hold: 2600, off: 380, loop: true, soft: true, blink: .35, live: {amp: .015}, p: {
    browI: {L: [0, .1, 0], R: [-.03, -.05, .02]}, browM: {L: [0, .21, 0], R: [0, -.05, .01]}, browO: {L: [.01, .13, 0], R: [0, -.01, 0]}, lidU: {L: .36, R: .44}, lidL: .16, gaze: [-3, -3], cheek: [0, .02, 0]}},
  incredulous: {label: 'Incredulous', on: 130, hold: 1800, off: 380, loop: true, over: .06, asym: .1, blink: .3, live: {amp: .02}, p: {
    browI: [-.05, -.02, .02], browM: [-.01, .05, .012], browO: [.005, .09, 0], browC: [0, .01, .015], lidU: -.07, lidL: .06, iris: 0, pupil: -.15}},
  eye_roll: {label: 'Eye roll', on: 260, hold: 800, off: 460, asym: .1, blink: .1, live: {amp: .015}, keys: [
    {t: 240, d: 240, p: {browI: [-.01, .05, 0], browM: [0, .06, 0], browO: [0, .02, 0], lidU: .24, lidL: .1, gaze: [-15, 5]}, e: 'io'},
    {t: 620, d: 420, p: {browI: [-.05, .15, .02], browM: [-.01, .1, 0], browO: [0, .01, 0], browC: [0, .05, .015], lidU: .02, lidL: .04, gaze: [-5, 19]}, e: 'io'},
    {t: 1050, d: 460, p: {browI: [-.05, .13, .02], browM: [-.01, .08, 0], browO: [0, 0, 0], browC: [0, .045, .015], lidU: .08, lidL: .06, gaze: [10, 15]}, e: 'io'}]},
  hurt_shut: {label: 'Hurting, eyes shut', on: 130, hold: 900, off: 480, loop: true, asym: .1, blink: 0, live: {amp: .025, trem: .005}, p: {
    browI: [-.09, .08, .035], browM: [-.035, -.05, .02], browO: [-.005, -.1, 0], browC: [0, .02, .03], bridge: [0, .02, .012], noseS: [0, .05, .01], lidU: .97, lidL: .34, cheek: [0, .11, .035]}},
  hurt: {label: 'Hurting', on: 160, hold: 1600, off: 480, loop: true, blink: .4, live: {amp: .02, trem: .004}, p: {
    browI: [-.085, .04, .035], browM: [-.03, -.05, .02], browO: [0, -.07, 0], browC: [0, .01, .03], lidU: {L: .34, R: .42}, lidL: {L: .28, R: .36}, noseS: [0, .03, .005], cheek: [0, .07, .02]}},
  soft: {label: 'Soft, warm', on: 320, hold: 2800, off: 440, loop: true, soft: true, asym: .06, blink: .9, live: {amp: .018}, p: {
    browI: [0, .08, 0], browM: [0, .07, 0], browO: [0, .01, 0], lidU: .14, lidL: .26, pupil: .25, cheek: [0, .09, .025]}},
  coy: {label: 'Coy, looking away', on: 300, hold: 2400, off: 420, loop: true, soft: true, asym: .08, blink: .8, live: {amp: .02}, p: {
    browI: [-.005, .11, 0], browM: [0, .1, 0], browO: [0, .03, 0], browC: [0, .03, 0], lidU: .16, lidL: .26, pupil: .25, gaze: [-14, 5], cheek: [0, .09, .028]}},
  bright: {label: 'Bright, playful', on: 170, hold: 2200, off: 400, loop: true, over: .06, asym: .08, blink: .7, live: {amp: .025}, p: {
    browI: [0, .15, 0], browM: [0, .18, 0], browO: [0, .11, 0], browC: [0, .05, 0], lidU: -.1, lidL: .26, pupil: .25, cheek: [0, .11, .03]}},
  cheeky: {label: 'Cheeky squint', on: 190, hold: 1700, off: 400, loop: true, over: .04, blink: .3, live: {amp: .025}, p: {
    browI: {L: [-.02, .09, 0], R: [-.04, .03, .02]}, browM: {L: [0, .08, 0], R: [0, -.04, .01]}, browO: {L: [0, .02, 0], R: [0, -.04, 0]}, lidU: {L: .2, R: .34}, lidL: {L: .34, R: .44}, pupil: .15, cheek: {L: [0, .12, .035], R: [0, .19, .055]}}},
  dreamy: {label: 'Dreamy, half lids', on: 420, hold: 3000, off: 520, loop: true, soft: true, asym: .05, blink: .8, live: {amp: .015, breath: [3400, {lidU: .05}]}, p: {
    browI: [-.02, .11, .005], browM: [0, .06, 0], browO: [0, -.03, 0], lidU: .36, lidL: .22, pupil: .5, gaze: [0, -2], cheek: [0, .05, .015]}},
  longing: {label: 'Longing', on: 420, hold: 3000, off: 520, loop: true, soft: true, asym: .06, blink: .8, live: {amp: .015, breath: [3200, {browI: [0, .012, 0]}]}, p: {
    browI: [-.06, .19, .01], browM: [-.01, .1, 0], browO: [0, -.05, 0], browC: [0, .05, .01], lidU: .22, lidL: .2, pupil: .5, cheek: [0, .04, .01]}},
  kiss_closed: {label: 'Closed, tender', on: 380, hold: 2200, off: 460, loop: true, soft: true, blink: 0, live: {amp: .008}, p: {
    browI: [0, .11, 0], browM: [0, .1, 0], browO: [0, .01, 0], lidU: 1, lidL: .12, cheek: [0, .03, .01]}},
  grieving: {label: 'Grieving, eyes shut', on: 420, hold: 2400, off: 560, loop: true, soft: true, asym: .06, blink: 0, live: {amp: .015, trem: .003, breath: [1700, {browI: [0, .015, 0]}]}, p: {
    browI: [-.085, .17, .03], browM: [-.03, .01, .012], browO: [0, -.11, 0], browC: [0, .05, .025], lidU: 1, lidL: .24, cheek: [0, .05, .015]}},
  tearful: {label: 'Holding back tears', on: 360, hold: 2800, off: 520, loop: true, soft: true, asym: .05, blink: .35, live: {amp: .012, trem: .003}, p: {
    browI: [-.085, .2, .025], browM: [-.03, .06, .01], browO: [0, -.08, 0], browC: [0, .06, .02], lidU: .02, lidL: .26, pupil: .4, cheek: [0, .03, .01]}},
  seethe: {label: 'Seething, hooded', on: 200, hold: 2600, off: 360, loop: true, over: .03, asym: .1, blink: .2, live: {amp: .025}, p: {
    browI: [-.08, -.16, .045], browM: [-.03, -.07, .025], browO: {L: [.01, .08, 0], R: [.01, .055, 0]}, browC: [0, -.05, .03], bridge: [0, .02, .01], lidU: .28, lidL: .26, pupil: -.2, cheek: [0, .035, .01], noseS: [0, .03, .006]}},
  glare_wide: {label: 'Glare, eyes wide', on: 120, hold: 2000, off: 340, loop: true, over: .07, asym: .08, blink: .15, live: {amp: .03, trem: .004}, p: {
    browI: [-.08, -.135, .045], browM: [-.03, -.05, .022], browO: [.01, .09, 0], browC: [0, -.045, .03], bridge: [0, .03, .014], lidU: -.1, lidL: .2, iris: -.05, pupil: -.25, cheek: [0, .04, .012], noseS: [0, .05, .01]}},
  weighing: {label: 'Weighing up', on: 260, hold: 2600, off: 380, loop: true, asym: .1, blink: .35, live: {amp: .015}, p: {
    browI: [-.075, -.07, .035], browM: [-.02, -.05, .02], browO: [0, .02, 0], browC: [0, -.01, .025], lidU: .08, lidL: .2, pupil: -.1, cheek: [0, .015, .005]}},
  bright_side: {label: 'Bright, up to something', on: 180, hold: 2200, off: 400, loop: true, over: .05, asym: .08, blink: .7, live: {amp: .025}, p: {
    browI: [0, .15, 0], browM: [0, .17, 0], browO: [0, .1, 0], browC: [0, .05, 0], lidU: -.08, lidL: .24, pupil: .25, gaze: [-13, 6], cheek: [0, .1, .03]}},
  disinterest: {label: 'Not interested', on: 340, hold: 3000, off: 440, loop: true, soft: true, asym: .1, blink: .7, live: {amp: .012, breath: [3600, {lidU: .04}]}, p: {
    browI: [-.045, -.09, .03], browM: [-.01, -.07, .02], browO: [0, .02, 0], browC: [0, -.02, .02], lidU: .3, lidL: .16, pupil: -.05, gaze: [-5, -1]}},
  squeeze: {label: 'Squeezed shut', on: 100, hold: 800, off: 440, loop: true, asym: .1, blink: 0, live: {amp: .025, trem: .005}, p: {
    browI: [-.09, -.07, .045], browM: [-.035, -.12, .025], browO: [-.008, -.09, 0], browC: [0, -.035, .035], bridge: [0, .05, .02], noseS: [0, .09, .018], lidU: .98, lidL: .46, cheek: [0, .16, .05]}}};
const F3_MOUTHS = {
  neutral: {label: 'Neutral', on: 300, hold: 2000, off: 300, loop: true, live: {amp: .008, breath: [3400, {nostril: [.008, .003, 0]}]}, p: {}},
  stoic: {label: 'Stoic (set)', on: 380, hold: 3000, off: 420, loop: true, soft: true, live: {amp: .003, breath: [4200, {nostril: [.008, .003, 0]}]}, p: {lipUM: [0, -.008, 0], lipLM: [0, .01, 0], lipLI: [0, .008, 0], corner: [0, -.012, 0], chin: [0, .012, .005]}},
  smile_closed: {label: 'Smile, mouth closed', on: 270, hold: 2400, off: 460, loop: true, over: .02, asym: .16, live: {amp: .03}, p: {
    corner: [.14, .19, -.05], lipUO: [.04, .035, -.01], lipLO: [.04, .05, -.012], lipUI: [.012, -.004, -.004], lipLI: [.01, .008, -.004], lipUM: [0, -.012, 0], lipLM: [0, .004, 0], cheek: [.02, .1, .035], crease: [.045, .04, .012], noseS: [0, .01, 0], nostril: [.014, 0, 0], jowl: [.03, .035, .005]}},
  smile_teeth: {label: 'Smile, showing teeth', on: 250, hold: 2400, off: 460, loop: true, over: .03, asym: .12, live: {amp: .03}, p: {
    jaw: 3, corner: [.2, .24, -.07], lipUO: [.045, .1, -.015], lipUI: [.018, .115, -.004], lipUM: [0, .1, 0], lipLO: [.05, 0.065, -.015], lipLI: [.015, 0.045, 0], lipLM: [0, 0.040, 0], cheek: [.025, .1, .035], crease: [.06, .06, .012], noseS: [0, .02, 0], nostril: [.03, .008, 0], jowl: [.035, .045, 0]}},
  smile_open: {label: 'Smile, mouth open', on: 220, hold: 2000, off: 420, loop: true, over: .05, asym: .1, live: {amp: .03, breath: [900, {jaw: 1.4}]}, p: {
    jaw: 14, corner: [.21, .37, -.085], lipUO: [.03, .005, -.02], lipUI: [.018, .1, 0], lipUM: [0, .08, 0], lipLO: [.045, 0.088, -.012], lipLI: [.012, 0.090, 0], lipLM: [0, 0.080, 0], cheek: [.025, .115, .04], crease: [.06, .06, .012], noseS: [0, .025, 0], nostril: [.03, .01, 0], jowl: [.02, .04, 0], tongue: [0, .02, 0]}},
  growl_closed: {label: 'Growl, mouth closed', on: 165, hold: 2400, off: 320, loop: true, asym: .16, live: {amp: .03, trem: .002, breath: [1500, {nostril: [.02, .012, 0], jowl: [.012, 0, 0]}]}, p: {
    corner: [.07, -.06, -.02], lipUM: [0, .004, .012], lipUI: {L: [0, .045, .014], R: [0, .02, .014]}, lipUO: {L: [.01, .06, .005], R: [.005, .028, .006]}, lipLM: [0, .05, .016], lipLI: [0, .05, .014], lipLO: [0, .008, .004], chin: [0, .085, .035], nostril: [.065, .062, 0], noseS: {L: [0, .17, .025], R: [0, .13, .02]}, crease: [.015, .055, .015], jowl: [.07, .01, .01], cheek: [0, .04, .015]}},
  growl_teeth: {label: 'Growl, showing teeth', on: 135, hold: 2200, off: 320, loop: true, over: .06, asym: .12, live: {amp: .03, trem: .004, breath: [1100, {nostril: [.015, .01, 0], jowl: [.012, 0, 0]}]}, p: {
    jaw: 6.5, corner: [.17, .05, -.17], lipUM: [0, 0.185, .008], lipUI: [.025, 0.19, .004], lipUO: {L: [.08, .12, -.06], R: [.08, .11, -.06]}, lipLM: [0, -.03, .004], lipLI: [.03, -.04, .002], lipLO: [.06, -.05, -.05], nostril: [.035, .045, 0], noseS: [0, .06, .012], crease: [.05, .06, -.01], cheek: {L: [.015, .08, .035], R: [.015, .075, .03]}, chin: [0, .02, .01], jowl: [.025, .005, 0]}},
  growl_fangs: {label: 'Growl, baring fangs', on: 105, hold: 1800, off: 360, loop: true, over: .08, asym: .1, live: {amp: .035, trem: .003, twitch: {noseS: [0, .025, .005], lipUO: [0, .025, 0], nostril: [0, .012, 0]}}, p: {
    jaw: 9, fang: .55, corner: {L: [.19, .12, -.07], R: [.16, .03, -.06]}, lipUM: [0, 0.160, .012], lipUI: {L: [.01, 0.220, .01], R: [.01, 0.180, .01]}, lipUO: {L: [.025, .13, 0], R: [.02, .12, 0]}, lipLM: [0, -.045, 0], lipLI: [.01, -.06, 0], lipLO: [.03, -.075, 0],
    nostril: {L: [.05, .075, 0], R: [.045, .05, 0]}, noseS: {L: [0, .1, .02], R: [0, .07, .015]}, crease: {L: [.045, .1, .02], R: [.035, .06, .016]}, bridge: [0, .03, .015], cheek: {L: [0, .08, .025], R: [0, .05, .015]}, chin: [0, 0, 0], jowl: [.035, 0, 0]}},
  shout_growl: {label: 'Shout, growling', on: 100, hold: 700, off: 340, over: .08, asym: .14, lead: {jaw: 0, jawSh: 0, corner: 0, lipUM: 0, lipUI: 0, lipUO: 0, noseS: 40, fang: 60}, live: {amp: .03, trem: .007, jawTrem: 1.3}, keys: [
    {t: 90, d: 90, p: {jaw: 6, lipLM: [0, .02, .01], lipLI: [0, .02, .01], corner: [.06, -.02, -.03], nostril: [.03, .03, 0], noseS: [0, .05, .01], chin: [0, .03, .01]}, e: 'io'},
    {t: 185, d: 95, p: {jaw: 25, fang: .4, corner: [-.01, .1, -.05], lipUM: [0, .21, .025], lipUI: [.01, .23, .025], lipUO: [0, .21, .012], lipLM: [0, .065, -.015], lipLI: [.035, .065, -.02], lipLO: [.06, .05, -.04],
      nostril: [.05, .06, 0], noseS: [0, .1, .02], crease: [.05, .08, -.01], bridge: [0, .03, .015], cheek: [.015, .08, .035], jowl: [.02, -.01, 0], jawSh: [0, -.03, 0], tongue: [0, -.07, -.09]}, e: 'over'}]},
  shout_smile: {label: 'Shout, smiling', on: 110, hold: 800, off: 380, over: .08, asym: .1, lead: {jaw: 0, jawSh: 0, corner: 20}, live: {amp: .03, trem: .003, jawTrem: .9}, keys: [
    {t: 90, d: 90, p: {jaw: 0, corner: [.05, .05, -.015], cheek: [.01, .04, .01], lipLM: [0, .01, 0]}, e: 'io'},
    {t: 195, d: 105, p: {jaw: 23, corner: [.07, .28, -.06], lipUM: [0, .2, .035], lipUI: [.015, .22, .035], lipUO: [.02, .2, .01], lipLM: [0, .07, -.015], lipLI: [.06, .07, -.02], lipLO: [.14, .04, -.04], cheek: [.015, .11, .035], crease: [.05, .06, -.01], noseS: [0, .035, 0], nostril: [.035, .015, 0], jowl: [.02, .03, 0], tongue: [0, .02, 0]}, e: 'over'}]},
  shock_slack: {label: 'Slack (shock)', on: 105, hold: 800, off: 420, asym: .05, live: {amp: .01, trem: .003, hush: 200}, p: {
    jaw: 17, corner: [-.04, .02, .01], lipUM: [0, .015, 0], lipUI: [0, .012, 0], lipLM: [0, .14, .018], lipLI: [0, .145, .016], lipLO: [-.02, .25, .012], lipUO: [-.02, -.07, .005], cheek: [0, -.02, -.005], jowl: [-.015, -.015, 0], nostril: [.02, .005, 0]}},
  surprise_drop: {label: 'Jaw drop (surprise)', on: 115, hold: 600, off: 420, over: .02, asym: .06, live: {amp: .02}, keys: [
    {t: 85, d: 85, p: {jaw: 1, corner: [.03, -.01, 0], lipLM: [0, .012, 0]}, e: 'out'},
    {t: 215, d: 130, p: {jaw: 23, corner: [-.12, .02, .03], lipUO: [-.05, .02, .02], lipUM: [0, .04, .015], lipUI: [-.01, .035, .015], lipLI: [0, .11, .016], lipLO: [-.025, .065, .025], lipLM: [0, .115, .018], cheek: [-.01, -.03, 0], jowl: [-.045, -.02, 0], nostril: [.02, 0, 0], tongue: [0, -.07, -.08]}, e: 'over'},
    {t: 900, d: 620, p: {jaw: 21, corner: [-.11, .015, .028], lipUO: [-.045, .018, .018], lipUM: [0, .03, .012], lipUI: [-.008, .028, .012], lipLI: [0, .115, .016], lipLO: [-.03, .065, .018], lipLM: [0, .12, .018], cheek: [-.008, -.025, 0], jowl: [-.04, -.018, 0], nostril: [.018, 0, 0], tongue: [0, -.07, -.08]}, e: 'io'}]},
  winded_gasp: {label: 'Winded gasp', on: 90, hold: 700, off: 560, asym: .1, live: {amp: .025, trem: .002}, keys: [
    {t: 65, d: 65, p: {jaw: 13, corner: [-.03, 0, .015], cheek: [.02, 0, .01], jowl: [.04, 0, .01], lipLM: [0, 0.065, .02]}, e: 'out'},
    {t: 230, d: 150, p: {jaw: 12, corner: [-.13, .01, .05], lipUO: [-.05, -.005, .035], lipUI: [-.015, -0.02, .035], lipUM: [0, -0.02, .035], lipLO: [-.055, 0.114, .035], lipLI: [-.015, 0.154, .035], lipLM: [0, 0.152, .035], jowl: [-.034, 0, -.009], noseS: [0, .02, 0], tongue: [0, -.03, .01]}, e: 'io'},
    {t: 480, d: 130, p: {jaw: 16.5, corner: [-.12, .005, .045], lipUO: [-.045, 0, .03], lipUI: [-.012, -0.015, .03], lipUM: [0, -0.015, .03], lipLO: [-.05, 0.109, .03], lipLI: [-.012, 0.15, .03], lipLM: [0, 0.148, .03], jowl: [-.040, 0, -.011], tongue: [0, -.03, .02], nostril: [.03, .01, 0]}, e: 'out'},
    {t: 660, d: 150, p: {jaw: 12, corner: [-.13, .01, .05], lipUO: [-.05, -.005, .035], lipUI: [-.015, -0.02, .035], lipUM: [0, -0.02, .035], lipLO: [-.055, 0.114, .035], lipLI: [-.015, 0.154, .035], lipLM: [0, 0.152, .035], jowl: [-.032, 0, -.009], tongue: [0, -.03, .01]}, e: 'io'},
    {t: 860, d: 120, p: {jaw: 17, corner: [-.12, .005, .045], lipUO: [-.045, 0, .03], lipUI: [-.012, -0.015, .03], lipUM: [0, -0.015, .03], lipLO: [-.05, 0.109, .03], lipLI: [-.012, 0.15, .03], lipLM: [0, 0.148, .03], jowl: [-.040, 0, -.011], tongue: [0, -.03, .02], nostril: [.035, .012, 0]}, e: 'out'},
    {t: 1090, d: 170, p: {jaw: 11, corner: [-.12, 0, .04], lipLO: [-.05, .11, .03], lipUO: [-.045, -.005, .03], lipUM: [0, -0.02, .03], lipLM: [0, 0.152, .03], lipUI: [-.01, -0.02, .03], lipLI: [-.01, 0.152, .03], jowl: [-.022, 0, -.007], tongue: [0, .01, .04]}, e: 'io'},
    {t: 1500, d: 330, p: {jaw: 17, corner: [-.095, .01, .03], lipLI: [-.005, .13, .01], lipLO: [-.04, .1, .015], lipUO: [-.035, .005, .015], lipUM: [0, 0.01, .012], lipUI: [-.005, 0.01, .012], lipLM: [0, 0.132, .01], jowl: [-.022, 0, -.004], nostril: [.05, .02, 0], tongue: [0, -.01, .02]}, e: 'io'}]},
  rally: {label: 'Battle call', on: 120, hold: 800, off: 380, over: .06, asym: .08, lead: {jaw: 10, jawSh: 10, corner: 0, lipLO: 0, lipLI: 0, lipLM: 0}, live: {amp: .025, breath: [620, {jaw: 2.4, corner: [-.012, 0, .004]}]}, p: {
    jaw: 26, corner: [-.02, .1, -.04], lipUM: [0, .2, .025], lipUI: [.01, .22, .025], lipUO: [0, .2, .015], lipLM: [0, .07, -.015], lipLI: [.035, .07, -.02], lipLO: [.06, .055, -.04], cheek: [.02, .09, .035], crease: [.02, .06, -.01], nostril: [.045, .03, 0], noseS: [0, .06, .012], jowl: [-.045, -.025, -.012], jawSh: [0, -.05, 0], chin: [0, -.05, .015], tongue: [0, -.04, -.04]}},
  smirk: {label: 'Smirk', on: 240, hold: 2400, off: 420, loop: true, over: .03, live: {amp: .025}, p: {jowl: {L: [.03, .03, 0], R: [0, 0, 0]}, crease: {L: [.045, .045, .01], R: [0, 0, 0]}, 
    corner: {L: [.15, .21, -.06], R: [.015, -.01, 0]}, lipUO: {L: [.02, .02, -.005], R: [0, 0, 0]}, lipLO: {L: [.04, .06, -.012], R: [0, 0, 0]}, lipUI: {L: [.01, .006, 0], R: [0, -.004, 0]}, lipUM: [.01, -.006, 0], lipLM: [.01, .008, 0], cheek: {L: [.018, .1, .035], R: [0, 0, 0]}, noseS: {L: [0, .02, 0], R: [0, 0, 0]}, nostril: {L: [.012, .006, 0], R: [0, 0, 0]}}},
  grin: {label: 'Cocky grin', on: 200, hold: 2200, off: 420, loop: true, over: .05, live: {amp: .03}, p: {
    jaw: 2.5, corner: {L: [.2, .27, -.075], R: [.07, .05, -.02]}, lipUO: {L: [.03, -.06, -.02], R: [.02, .03, 0]}, lipUI: {L: [.018, .13, 0], R: [.004, .055, 0]}, lipUM: [.01, .09, 0], lipLO: {L: [.045, .05, -.014], R: [.02, .02, 0]}, lipLI: {L: [.012, .025, 0], R: [.004, .03, 0]}, lipLM: [.01, .03, 0], cheek: {L: [.02, .11, .035], R: [0, .03, .01]}, noseS: {L: [0, .04, .008], R: [0, 0, 0]}, nostril: {L: [.03, .016, 0], R: [.01, 0, 0]}}},
  laugh: {label: 'Laugh', on: 180, hold: 1100, off: 460, asym: .1, live: {amp: .02}, keys: [
    {t: 180, d: 180, p: {jaw: 17, corner: [.2, .325, -.075], lipUO: [.025, -.045, -.016], lipUI: [.018, .095, 0], lipUM: [0, .08, 0], lipLO: [.045, .07, -.014], lipLI: [.012, .06, 0], lipLM: [0, .05, 0], cheek: [.025, .125, .04], noseS: [0, .03, 0], nostril: [.03, .01, 0]}, e: 'over'},
    {t: 330, d: 130, p: {jaw: 10, corner: [.2, .305, -.075], lipUO: [.025, -.045, -.016], lipUI: [.018, .09, 0], lipUM: [0, .078, 0], lipLO: [.045, .07, -.014], lipLI: [.012, .06, 0], lipLM: [0, .05, 0], cheek: [.025, .11, .04], noseS: [0, .025, 0], nostril: [.02, .008, 0]}, e: 'io'},
    {t: 470, d: 130, p: {jaw: 20, corner: [.21, .345, -.08], lipUO: [.025, -.045, -.016], lipUI: [.018, .1, 0], lipUM: [0, .082, 0], lipLO: [.045, .07, -.014], lipLI: [.012, .06, 0], lipLM: [0, .05, 0], cheek: [.025, .135, .045], noseS: [0, .035, 0], nostril: [.034, .012, 0]}, e: 'io'},
    {t: 620, d: 140, p: {jaw: 11, corner: [.2, .315, -.075], lipUO: [.025, -.045, -.016], lipUI: [.018, .09, 0], lipUM: [0, .078, 0], lipLO: [.045, .07, -.014], lipLI: [.012, .06, 0], lipLM: [0, .05, 0], cheek: [.025, .11, .04], noseS: [0, .025, 0], nostril: [.02, .008, 0]}, e: 'io'},
    {t: 775, d: 145, p: {jaw: 18, corner: [.2, .335, -.075], lipUO: [.025, -.045, -.016], lipUI: [.018, .095, 0], lipUM: [0, .08, 0], lipLO: [.045, .07, -.014], lipLI: [.012, .06, 0], lipLM: [0, .05, 0], cheek: [.025, .125, .04], noseS: [0, .03, 0], nostril: [.03, .01, 0]}, e: 'io'},
    {t: 960, d: 170, p: {jaw: 10, corner: [.19, .295, -.07], lipUO: [.025, -.045, -.016], lipUI: [.018, .09, 0], lipUM: [0, .078, 0], lipLO: [.045, .07, -.014], lipLI: [.012, .06, 0], lipLM: [0, .05, 0], cheek: [.022, .1, .035], noseS: [0, .02, 0], nostril: [.02, .008, 0]}, e: 'io'}]},
  frown: {label: 'Frown, sad', on: 380, hold: 2800, off: 520, loop: true, soft: true, asym: .08, live: {amp: .02, trem: .0015, breath: [3200, {nostril: [.01, .004, 0]}]}, p: {crease: [.012, .02, .005], 
    corner: [.03, -.14, -.005], lipUO: [.01, -.035, 0], lipLO: [.02, -.03, .004], lipUM: [0, .022, .012], lipUI: [0, .016, .01], lipLM: [0, .058, .022], lipLI: [0, .05, .018], chin: [0, .09, .034], jowl: [.012, -.015, 0]}},
  scared: {label: 'Scared', on: 150, hold: 2000, off: 480, loop: true, asym: .06, live: {amp: .02, trem: .004, jawTrem: .5}, p: {
    jaw: 8, corner: [.23, -.12, -.15], lipUM: [0, .085, 0], lipUI: [.02, .09, 0], lipUO: [.06, .02, -.045], lipLM: [0, .035, 0], lipLI: [.03, .015, 0], lipLO: [.08, -.05, -.05], nostril: [.03, .008, 0], jowl: [.02, -.03, 0], chin: [0, -.01, 0]}},
  grit: {label: 'Gritted teeth', on: 120, hold: 2000, off: 340, loop: true, asym: .1, live: {amp: .03, trem: .005, breath: [900, {nostril: [.014, .008, 0], jowl: [.014, 0, 0]}]}, p: {
    jaw: 2.2, corner: [.2, .02, -.15], lipUM: [0, .115, .004], lipUI: [.025, .125, 0], lipUO: [.085, .09, -.055], lipLM: [0, -.055, .004], lipLI: [.03, -.065, 0], lipLO: [.075, -.06, -.05], nostril: [.03, .02, 0], noseS: [0, .04, .008], cheek: [.01, .07, .025], jowl: [.05, .01, .005], chin: [0, .015, .008]}},
  pain: {label: 'In pain', on: 95, hold: 700, off: 480, live: {amp: .03, trem: .005}, p: {
    jaw: 5, corner: {L: [.22, .08, -.13], R: [.09, -.1, -.06]}, lipUM: [0, .11, .004], lipUI: {L: [.026, .135, 0], R: [.01, .04, 0]}, lipUO: {L: [.06, .08, -.045], R: [.05, .025, -.03]}, lipLM: [0, -.02, .002], lipLI: [.025, -.03, 0], lipLO: {L: [.07, -.03, -.045], R: [.05, -.05, -.03]}, nostril: [.03, .035, 0], noseS: {L: [0, .09, .018], R: [0, .05, .01]}, cheek: {L: [.01, .14, .04], R: [0, .06, .02]}, jowl: [.03, 0, 0]}},
  disgust: {label: 'Disgust', on: 220, hold: 1800, off: 420, loop: true, live: {amp: .025, twitch: {noseS: [0, .02, .004]}}, p: {
    jaw: 1.5, corner: {L: [.03, -.1, -.01], R: [.02, -.13, 0]}, lipUM: [0, .09, .02], lipUI: {L: [.01, .13, .02], R: [.005, .08, .018]}, lipUO: {L: [.02, .15, .004], R: [.01, .055, .004]}, lipLM: [0, .05, .045], lipLI: [0, .045, .04], lipLO: [.01, .0, .006], nostril: {L: [.045, .09, 0], R: [.035, .07, 0]}, noseS: {L: [0, .2, .03], R: [0, .15, .022]}, crease: {L: [.02, .16, .015], R: [.012, .1, .01]}, chin: [0, .08, .03], cheek: {L: [0, .08, .025], R: [0, .05, .015]}}},
  pout: {label: 'Pout', on: 260, hold: 2200, off: 400, loop: true, over: .03, live: {amp: .02}, p: {
    corner: [-.07, -.06, .03], lipUO: [-.03, -.005, .05], lipUI: [-.008, .012, .078], lipUM: [0, .012, .08], lipLO: [-.01, .03, .08], lipLI: [0, .045, .125], lipLM: [0, .045, .14], chin: [0, .1, .038], jowl: [-.02, 0, 0]}},
  pressed: {label: 'Lips pressed', on: 200, hold: 2400, off: 360, loop: true, asym: .08, live: {amp: .015, breath: [2200, {nostril: [.018, .008, 0]}]}, p: {
    corner: [.12, -.055, -.05], lipUM: [0, -.05, -.05], lipUI: [.012, -.045, -.05], lipUO: [.03, -.025, -.03], lipLM: [0, .055, -.055], lipLI: [.012, .05, -.055], lipLO: [.03, .03, -.035], chin: [0, .075, .03], jowl: [.05, .015, .005], nostril: [.02, .008, 0]}},
  pant: {label: 'Panting', on: 200, hold: 1500, off: 460, asym: .06, loop: true, live: {amp: .02, breath: [620, {jaw: 4.5, nostril: [.018, .006, 0], lipLM: [0, .01, 0]}]}, p: {
    jaw: 13, corner: [.03, -.015, -.01], lipUM: [0, .035, .004], lipUI: [.004, .035, .004], lipUO: [.01, -.01, 0], lipLM: [0, .035, .008], lipLI: [.004, .03, .006], lipLO: [.01, .03, 0], tongue: [0, .0, .02], nostril: [.02, .005, 0]}},
  bored: {label: 'Bored, flat', on: 380, hold: 3000, off: 440, loop: true, soft: true, asym: .1, live: {amp: .01, breath: [3600, {nostril: [.012, .004, 0]}]}, p: {
    corner: [.015, -.055, 0], lipUO: [.005, -.015, 0], lipLO: [.01, -.01, .003], lipLM: [0, .02, .012], lipLI: [0, .018, .01], chin: [0, .03, .012], jowl: [.012, -.008, 0]}},
  mouth_aside: {label: 'Mouth to one side', on: 280, hold: 2400, off: 400, loop: true, live: {amp: .015}, p: {
    corner: {L: [.09, .03, -.02], R: [-.1, .0, .025]}, lipUM: [.06, .008, .012], lipUI: {L: [.05, .008, .01], R: [-.06, .008, .014]}, lipUO: {L: [.06, .012, -.004], R: [-.08, .004, .018]}, lipLM: [.06, .025, .014], lipLI: {L: [.05, .025, .01], R: [-.06, .025, .016]}, lipLO: {L: [.06, .02, -.004], R: [-.08, .015, .018]}, chin: [.02, .05, .02], cheek: {L: [.01, .04, .015], R: [0, 0, 0]}, crease: {L: [.02, .02, .005], R: [0, 0, 0]}}},
  tucked: {label: 'Corner tucked, doubtful', on: 260, hold: 2600, off: 380, loop: true, live: {amp: .015}, p: {
    corner: {L: [.13, .06, -.06], R: [.05, -.035, -.015]}, lipUO: {L: [.04, .004, -.02], R: [.015, -.01, 0]}, lipLO: {L: [.045, .03, -.02], R: [.02, 0, 0]}, lipUM: [.01, -.012, -.004], lipUI: [.006, -.01, -.004], lipLM: [.01, .028, .004], lipLI: [.006, .026, .002], chin: [0, .05, .02], cheek: {L: [.01, .05, .02], R: [0, 0, 0]}, crease: {L: [.03, .025, .006], R: [0, 0, 0]}, jowl: {L: [.03, .01, 0], R: [.01, 0, 0]}}},
  purse: {label: 'Pursed, disapproving', on: 240, hold: 2400, off: 380, loop: true, asym: .14, live: {amp: .012}, p: {
    corner: [-.045, -.015, .012], lipUM: [0, .01, .035], lipUI: [-.004, .008, .032], lipUO: [-.02, -.008, .02], lipLM: [0, .05, .045], lipLI: [-.002, .048, .04], lipLO: [-.012, .03, .025], chin: [0, .085, .032], nostril: [.02, .015, 0], noseS: [0, .03, .005], jowl: [.02, 0, .004]}},
  smile_soft: {label: 'Soft smile, lips parted', on: 300, hold: 2600, off: 460, loop: true, soft: true, asym: .1, live: {amp: .02}, p: {
    jaw: 3.6, corner: [.11, .165, -.045], lipUO: [.03, .0, -.01], lipUI: [.01, .055, .002], lipUM: [0, .055, .002], lipLO: [.03, .1, -.01], lipLI: [.008, .09, .002], lipLM: [0, .09, .002], cheek: [.015, .08, .03], crease: [.03, .03, .008], jowl: [.02, .02, 0]}},
  smile_dimple: {label: 'Dimpled smile', on: 280, hold: 2600, off: 460, loop: true, over: .02, asym: .06, live: {amp: .02}, p: {
    corner: [.17, .23, -.085], lipUO: [.05, .03, -.025], lipLO: [.05, .055, -.025], lipUI: [.014, -.012, -.006], lipLI: [.012, .012, -.006], lipUM: [0, -.022, -.004], lipLM: [0, .008, -.002], cheek: [.025, .13, .045], crease: [.055, .05, .01], noseS: [0, .015, 0], jowl: [.045, .05, .0], chin: [0, .02, .008]}},
  parted: {label: 'Lips softly parted', on: 340, hold: 2600, off: 440, loop: true, soft: true, asym: .05, live: {amp: .012, breath: [3000, {jaw: .7}]}, p: {
    jaw: 6, corner: [-.045, .07, .012], lipUM: [0, .078, .026], lipUI: [0, .07, .024], lipUO: [-.006, .012, .008], lipLM: [0, .1, .032], lipLI: [0, .115, .028], lipLO: [-.02, .165, .014]}},
  playful_open: {label: 'Playful, open', on: 200, hold: 2000, off: 420, loop: true, over: .04, asym: .1, live: {amp: .025, breath: [1100, {jaw: 1}]}, p: {
    jaw: 7.8, corner: [.12, .215, -.045], lipUO: [.03, .0, -.015], lipUI: [.012, .105, 0], lipUM: [0, .1, 0], lipLO: [.03, .175, -.01], lipLI: [.008, .125, .006], lipLM: [0, .1, .006], cheek: [.02, .1, .035], crease: [.045, .04, .01], noseS: [0, .015, 0], nostril: [.02, .006, 0], jowl: [.02, .03, 0]}},
  laugh_side: {label: 'Lopsided laugh', on: 200, hold: 1900, off: 420, loop: true, over: .05, live: {amp: .03, breath: [760, {jaw: 1.6}]}, p: {
    jaw: 12.5, corner: {L: [.12, .17, -.04], R: [.19, .36, -.075]}, lipUO: {L: [.025, -.02, -.01], R: [.03, .02, -.02]}, lipUI: {L: [.01, .06, 0], R: [.018, .11, 0]}, lipUM: [-.01, .1, 0], lipLO: {L: [.025, .15, -.006], R: [.04, .185, -.012]}, lipLI: {L: [.008, .12, 0], R: [.012, .145, 0]}, lipLM: [-.01, .11, 0], cheek: {L: [.015, .07, .025], R: [.025, .14, .045]}, crease: {L: [.03, .03, .006], R: [.06, .07, .012]}, noseS: {L: [0, .01, 0], R: [0, .04, .006]}, nostril: [.025, .01, 0]}},
  kiss: {label: 'Kiss', on: 320, hold: 1100, off: 420, loop: true, soft: true, over: .02, live: {amp: .01}, p: {
    corner: [-.115, .07, .045], lipUO: [-.055, .045, .08], lipUI: [-.02, .076, .16], lipUM: [0, .055, .175], lipLO: [-.03, .085, .075], lipLI: [-.004, .06, .13], lipLM: [0, .03, .16], chin: [0, .04, .02], jowl: [-.035, 0, -.004], cheek: [-.005, 0, 0]}},
  snarl_talk: {label: 'Snarl through parted lips', on: 160, hold: 2200, off: 360, loop: true, over: .04, asym: .14, live: {amp: .025, trem: .002, breath: [1300, {nostril: [.015, .01, 0]}]}, p: {
    jaw: 6.3, corner: [-.03, .01, 0], lipUM: [0, .125, .026], lipUI: [0, .13, .024], lipUO: [-.01, .04, .006], lipLM: [0, .1, .022], lipLI: [0, .1, .018], lipLO: [-.008, .15, .01], nostril: [.045, .045, 0], noseS: [0, .08, .015], crease: [.02, .05, .008], cheek: [0, .05, .015], chin: [0, .02, .01], jowl: [.02, 0, 0]}},
  sneer: {label: 'Sneer, one side', on: 190, hold: 2200, off: 380, loop: true, over: .04, live: {amp: .025, twitch: {noseS: [0, .025, .005], lipUO: [0, .015, 0]}}, p: {
    jaw: 7, corner: {L: [.07, .08, -.03], R: [.0, -.07, 0]}, lipUM: [.012, .12, .01], lipUI: {L: [.02, .17, .008], R: [0, .06, .008]}, lipUO: {L: [.04, .15, -.01], R: [.005, -.005, 0]}, lipLM: [.008, .13, .008], lipLI: {L: [.012, .145, .004], R: [0, .14, .008]}, lipLO: {L: [.03, .165, -.008], R: [.005, .145, .002]}, nostril: {L: [.05, .075, 0], R: [.025, .02, 0]}, noseS: {L: [0, .15, .025], R: [0, .05, .01]}, crease: {L: [.04, .11, .015], R: [.005, .02, .004]}, cheek: {L: [.005, .09, .03], R: [0, .02, .005]}, chin: [0, .03, .012]}},
  scowl: {label: 'Scowl, chin up', on: 240, hold: 2600, off: 400, loop: true, asym: .1, live: {amp: .02, trem: .0015}, p: {
    corner: [.06, -.16, -.02], lipUO: [.02, -.045, -.004], lipUI: [.004, .03, .01], lipUM: [0, .045, .014], lipLO: [.03, -.04, -.004], lipLI: [.004, .065, .02], lipLM: [0, .085, .024], chin: [0, .13, .045], nostril: [.04, .035, 0], noseS: [0, .07, .012], crease: [.025, .03, .006], jowl: [.04, -.02, .004]}},
  loathing: {label: 'Lip raised in loathing', on: 240, hold: 2400, off: 400, loop: true, asym: .14, live: {amp: .02, twitch: {noseS: [0, .02, .004]}}, p: {
    jaw: 3.6, corner: [.03, -.035, -.01], lipUO: [.012, -.02, 0], lipUI: [.004, .085, .018], lipUM: [0, .075, .02], lipLO: [.016, .125, .004], lipLI: [.002, .115, .02], lipLM: [0, .115, .022], chin: [0, .07, .028], nostril: [.045, .06, 0], noseS: [0, .12, .02], crease: [.025, .08, .012], cheek: [0, .05, .015], jowl: [.025, -.01, 0]}},
  shout_narrow: {label: 'Shout, narrow', on: 105, hold: 800, off: 360, over: .06, asym: .06, lead: {jaw: 0, jawSh: 0, corner: 0, lipUM: 0, lipUI: 0, lipUO: 0}, live: {amp: .025, trem: .005, jawTrem: 1}, keys: [
    {t: 85, d: 85, p: {jaw: 4, lipLM: [0, .02, .01], corner: [.02, -.01, 0], nostril: [.02, .02, 0]}, e: 'io'},
    {t: 185, d: 100, p: {jaw: 25, corner: [-.08, .05, -.005], lipUM: [0, .1, .02], lipUI: [-.008, .1, .018], lipUO: [-.02, .06, .008], lipLM: [0, .125, .018], lipLI: [-.008, .12, .016], lipLO: [-.03, .1, .01], nostril: [.05, .035, 0], noseS: [0, .07, .014], crease: [.01, .06, 0], cheek: [0, .03, .01], jowl: [-.045, -.01, -.006], tongue: [0, -.05, -.05]}, e: 'over'}]},
  lip_curl: {label: 'Lip curl, "really?"', on: 220, hold: 2000, off: 380, loop: true, live: {amp: .02}, p: {
    jaw: 6.8, corner: {L: [-.05, .03, .016], R: [-.04, -.02, .01]}, lipUM: [.01, .115, .03], lipUI: {L: [.004, .145, .028], R: [0, .08, .024]}, lipUO: {L: [-.016, .085, .014], R: [-.018, .01, .012]}, lipLM: [0, .1, .04], lipLI: [-.002, .105, .034], lipLO: {L: [-.018, .13, .018], R: [-.018, .15, .018]}, nostril: {L: [.03, .04, 0], R: [.02, .02, 0]}, noseS: {L: [0, .08, .014], R: [0, .03, .006]}, crease: {L: [.015, .06, .01], R: [.005, .02, .004]}, chin: [0, .03, .012]}},
  appalled: {label: 'Appalled, "ugh"', on: 170, hold: 1700, off: 420, loop: true, asym: .14, live: {amp: .02, breath: [1500, {jaw: 1.2}]}, p: {
    jaw: 17.5, corner: [-.05, .01, .002], lipUM: [0, .125, .02], lipUI: [0, .13, .018], lipUO: [-.022, .07, .008], lipLM: [0, .14, .016], lipLI: [0, .135, .014], lipLO: [-.022, .14, .01], nostril: [.035, .035, 0], noseS: [0, .08, .015], crease: [.012, .07, .008], cheek: [0, .04, .012], tongue: [0, -.02, -.02]}},
  moan: {label: 'Moan of pain', on: 180, hold: 1300, off: 480, loop: true, live: {amp: .02, trem: .004, breath: [1300, {jaw: 1.6}]}, p: {
    jaw: 13, corner: {L: [-.03, -.05, -.004], R: [-.04, -.02, .002]}, lipUM: [0, .065, .016], lipUI: [-.002, .068, .014], lipUO: {L: [-.018, .015, .006], R: [-.02, .03, .006]}, lipLM: [0, .135, .018], lipLI: [-.002, .14, .016], lipLO: [-.018, .165, .01], nostril: [.03, .02, 0], noseS: [0, .05, .01], crease: [.012, .04, .006], cheek: [0, .05, .015], chin: [0, .02, .01], jowl: [.0, -.012, 0]}},
  cry_out: {label: 'Cry out, crooked', on: 130, hold: 900, off: 460, over: .04, live: {amp: .025, trem: .005, jawTrem: .8}, p: {
    jaw: 20, corner: {L: [-.07, .06, .005], R: [.07, -.02, -.04]}, lipUM: [-.035, .11, .01], lipUI: {L: [-.03, .13, .014], R: [.03, .1, .004]}, lipUO: {L: [-.04, .1, .008], R: [.06, .04, -.025]}, lipLM: [-.04, .12, .012], lipLI: {L: [-.03, .125, .012], R: [.035, .08, .002]}, lipLO: {L: [-.035, .11, .008], R: [.04, .08, -.02]}, nostril: [.04, .03, 0], noseS: {L: [0, .05, .01], R: [0, .09, .016]}, crease: {L: [.01, .04, .004], R: [.03, .07, .0]}, cheek: {L: [0, .05, .015], R: [.005, .08, .025]}, tongue: [0, 0, 0]}},
  grimace_thin: {label: 'Grimace, lips just open', on: 150, hold: 1300, off: 460, loop: true, asym: .08, live: {amp: .02, trem: .004, breath: [1100, {nostril: [.014, .008, 0]}]}, p: {
    jaw: 4, corner: [.15, .045, -.085], lipUM: [0, .095, .002], lipUI: [.014, .1, 0], lipUO: [.055, .01, -.025], lipLM: [0, .085, .002], lipLI: [.014, .085, 0], lipLO: [.055, .135, -.022], nostril: [.03, .04, 0], noseS: [0, .1, .018], crease: [.04, .06, .004], cheek: [.005, .09, .03], jowl: [.035, .005, 0], chin: [0, .02, .008]}},
  sad_pout: {label: 'Sad pout', on: 380, hold: 2800, off: 520, loop: true, soft: true, asym: .08, live: {amp: .015, trem: .0015}, p: {
    corner: [-.02, -.13, .005], lipUO: [-.006, -.03, .012], lipUI: [0, .02, .024], lipUM: [0, .028, .026], lipLO: [.0, -.02, .014], lipLI: [0, .05, .045], lipLM: [0, .062, .05], chin: [0, .11, .04], jowl: [.005, -.02, 0], crease: [.01, .015, .004]}},
  quiver: {label: 'Quivering lips', on: 340, hold: 2400, off: 520, loop: true, asym: .08, live: {amp: .015, trem: .006, breath: [1700, {jaw: .8, nostril: [.014, .005, 0]}]}, p: {
    jaw: 4.9, corner: [-.01, -.06, .004], lipUO: [-.004, -.035, .014], lipUI: [0, .046, .03], lipUM: [0, .052, .034], lipLO: [0, .15, .02], lipLI: [0, .118, .042], lipLM: [0, .115, .05], chin: [0, .06, .025], jowl: [0, -.014, 0], nostril: [.016, .008, 0]}},
  tight_sad: {label: 'Tight, holding it in', on: 320, hold: 2800, off: 460, loop: true, soft: true, asym: .06, live: {amp: .01, trem: .002}, p: {
    corner: [.06, -.045, -.02], lipUM: [0, -.03, -.022], lipUI: [.004, -.028, -.022], lipUO: [.014, -.02, -.014], lipLM: [0, .045, -.022], lipLI: [.004, .042, -.022], lipLO: [.015, .02, -.014], chin: [0, .09, .035], jowl: [.02, -.005, 0], nostril: [.014, .005, 0]}},
  smile_faint: {label: 'Gentle smile', on: 320, hold: 2800, off: 460, loop: true, soft: true, asym: .1, live: {amp: .015}, p: {
    corner: [.085, .115, -.03], lipUO: [.022, .012, -.006], lipLO: [.025, .028, -.006], lipUI: [.006, 0, .004], lipLI: [.006, .004, .006], lipUM: [0, -.004, .005], lipLM: [0, .004, .008], cheek: [.012, .065, .022], crease: [.025, .025, .006], jowl: [.018, .018, 0]}},
  clench: {label: 'Clenched, teeth bared', on: 130, hold: 2000, off: 360, loop: true, over: .04, asym: .1, live: {amp: .025, trem: .005, breath: [1000, {nostril: [.014, .008, 0], jowl: [.012, 0, 0]}]}, p: {
    jaw: 5, corner: [.08, .0, -.07], lipUM: [0, .15, .01], lipUI: [.012, .16, .006], lipUO: [.045, .105, -.025], lipLM: [0, -.005, .01], lipLI: [.012, -.01, .006], lipLO: [.045, -.015, -.02], nostril: [.035, .04, 0], noseS: [0, .08, .015], crease: [.03, .06, .004], cheek: [.005, .08, .028], jowl: [.04, .005, .004], chin: [0, .02, .01]}}};
/* the emotions Daniel named, each only a pick of eyes + mouth (delay = the mouth starts this much later) */
const F3_EMOTIONS = {
  anger: {label: 'Anger', group: 'Battle', note: 'a warrior charging into battle', eyes: 'glare', mouth: 'growl_teeth', delay: 0},
  shock: {label: 'Shock', group: 'Battle', note: 'hit when they believed they would dodge it', eyes: 'shocked', mouth: 'shock_slack', delay: 40},
  surprised: {label: 'Surprised', group: 'Battle', note: 'blasted by an attack far stronger than expected', eyes: 'surprised', mouth: 'surprise_drop', delay: 0},
  courage: {label: 'Courage', group: 'Battle', note: 'a leader charging their army forward', eyes: 'resolve', mouth: 'rally', delay: 60},
  rage: {label: 'Rage', group: 'Battle', note: 'swinging as hard as they can after three misses', eyes: 'fury', mouth: 'shout_growl', delay: 0},
  stoic: {label: 'Stoic', group: 'Battle', note: 'a monk without emotion', eyes: 'stoic', mouth: 'stoic', delay: 0},
  winded: {label: 'Winded', group: 'Battle', note: 'punched in the gut, breathless', eyes: 'winded', mouth: 'winded_gasp', delay: 0},
  angry_1: {label: 'Seething', group: 'Angry', note: 'glaring and snarling the words out', eyes: 'seethe', mouth: 'snarl_talk', delay: 0},
  angry_2: {label: 'Cold fury', group: 'Angry', note: 'furious but holding their tongue', eyes: 'glare', mouth: 'growl_closed', delay: 0},
  angry_3: {label: 'Yelling', group: 'Angry', note: 'yelling at someone right in front of them', eyes: 'glare_wide', mouth: 'shout_narrow', delay: 0},
  angry_4: {label: 'Baring teeth', group: 'Angry', note: 'teeth clenched, about to snap', eyes: 'glare_wide', mouth: 'clench', delay: 0},
  angry_5: {label: 'Roaring', group: 'Angry', note: 'roaring with everything they have', eyes: 'fury', mouth: 'shout_growl', delay: 0},
  bored_1: {label: 'Deadpan', group: 'Bored', note: 'waiting for a weak opponent to finish talking', eyes: 'bored', mouth: 'bored', delay: 0},
  bored_2: {label: 'Unimpressed', group: 'Bored', note: 'is that all you have?', eyes: 'bored', mouth: 'mouth_aside', delay: 0},
  bored_3: {label: 'Not listening', group: 'Bored', note: 'looking anywhere but at you', eyes: 'disinterest', mouth: 'pressed', delay: 0},
  bored_4: {label: 'Weary', group: 'Bored', note: 'having done this a hundred times', eyes: 'tired', mouth: 'bored', delay: 0},
  bored_5: {label: 'Over it', group: 'Bored', note: 'ready to go home', eyes: 'weary', mouth: 'mouth_aside', delay: 0},
  cute_1: {label: 'Sweet', group: 'Cute', note: 'a gentle, friendly smile', eyes: 'soft', mouth: 'smile_faint', delay: 0},
  cute_2: {label: 'Charmed', group: 'Cute', note: 'pleasantly surprised by a kind word', eyes: 'soft', mouth: 'smile_soft', delay: 0},
  cute_3: {label: 'Beaming', group: 'Cute', note: 'happy and trying to hide it', eyes: 'soft', mouth: 'smile_dimple', delay: 0},
  cute_4: {label: 'Teasing', group: 'Cute', note: 'teasing a friend', eyes: 'soft', mouth: 'playful_open', delay: 0},
  cute_5: {label: 'Shy', group: 'Cute', note: 'shy and looking away', eyes: 'coy', mouth: 'parted', delay: 0},
  despise_1: {label: 'Loathing', group: 'Despise', note: 'looking at something they cannot stand', eyes: 'contempt', mouth: 'loathing', delay: 0},
  despise_2: {label: 'Scowl', group: 'Despise', note: 'deep contempt, chin up', eyes: 'contempt', mouth: 'scowl', delay: 0},
  despise_3: {label: 'Sneer', group: 'Despise', note: 'sneering at a beaten opponent', eyes: 'seethe', mouth: 'sneer', delay: 0},
  despise_4: {label: 'Hiss', group: 'Despise', note: 'hissing an insult', eyes: 'weighing', mouth: 'clench', delay: 0},
  despise_5: {label: 'Grudge', group: 'Despise', note: 'quietly planning revenge', eyes: 'glare', mouth: 'purse', delay: 0},
  distrust_1: {label: 'Doubtful', group: 'Distrust', note: 'not believing a single word', eyes: 'side_eye', mouth: 'tucked', delay: 0},
  judge_1: {label: 'Excuse me?', group: 'Judgemental', note: 'cannot believe what they just heard', eyes: 'incredulous', mouth: 'appalled', delay: 0},
  judge_2: {label: 'Disapproving', group: 'Judgemental', note: 'weighing someone up', eyes: 'weighing', mouth: 'purse', delay: 0},
  judge_3: {label: 'Side-eye', group: 'Judgemental', note: 'silently judging from the side', eyes: 'side_eye', mouth: 'purse', delay: 0},
  judge_4: {label: 'Really?', group: 'Judgemental', note: 'one brow up at a silly excuse', eyes: 'judging', mouth: 'lip_curl', delay: 0},
  judge_5: {label: 'Ugh', group: 'Judgemental', note: 'rolling their eyes at a foolish move', eyes: 'eye_roll', mouth: 'appalled', delay: 0},
  pain_1: {label: 'Moaning', group: 'Pain', note: 'hurting after a heavy hit', eyes: 'hurt_shut', mouth: 'moan', delay: 0},
  pain_2: {label: 'Clenched', group: 'Pain', note: 'biting through the pain', eyes: 'hurt_shut', mouth: 'clench', delay: 0},
  pain_3: {label: 'Pleading', group: 'Pain', note: 'hurt and close to begging', eyes: 'sad', mouth: 'moan', delay: 0},
  pain_4: {label: 'Crying out', group: 'Pain', note: 'crying out as the wound is hit again', eyes: 'hurt', mouth: 'cry_out', delay: 0},
  pain_5: {label: 'Grimace', group: 'Pain', note: 'a sharp sting', eyes: 'squeeze', mouth: 'grimace_thin', delay: 0},
  playful_1: {label: 'Wink', group: 'Playful', note: 'letting you in on the joke', eyes: 'wink', mouth: 'smirk', delay: 0},
  playful_2: {label: 'Cheeky', group: 'Playful', note: 'about to do something naughty', eyes: 'longing', mouth: 'smile_dimple', delay: 0},
  playful_3: {label: 'Delighted', group: 'Playful', note: 'having the time of their life', eyes: 'bright', mouth: 'smile_teeth', delay: 0},
  playful_4: {label: 'Mocking laugh', group: 'Playful', note: 'laughing at a missed attack', eyes: 'cheeky', mouth: 'laugh_side', delay: 0},
  playful_5: {label: 'Mischief', group: 'Playful', note: 'looking away with a plan', eyes: 'bright_side', mouth: 'playful_open', delay: 0},
  romantic_1: {label: 'Kiss', group: 'Romantic', note: 'a kiss with closed eyes', eyes: 'kiss_closed', mouth: 'kiss', delay: 0},
  romantic_2: {label: 'Breathless', group: 'Romantic', note: "lost in someone's eyes", eyes: 'dreamy', mouth: 'parted', delay: 0},
  romantic_3: {label: 'Flirting', group: 'Romantic', note: 'a glance over the shoulder', eyes: 'coy', mouth: 'smile_soft', delay: 0},
  romantic_4: {label: 'Tender', group: 'Romantic', note: 'looking at someone they love', eyes: 'longing', mouth: 'smile_faint', delay: 0},
  romantic_5: {label: 'Longing', group: 'Romantic', note: 'asking them to stay', eyes: 'longing', mouth: 'smile_soft', delay: 0},
  sad_1: {label: 'Down', group: 'Sad', note: 'bad news sinking in', eyes: 'sad', mouth: 'sad_pout', delay: 0},
  sad_2: {label: 'Hurt feelings', group: 'Sad', note: 'trying not to cry', eyes: 'hurt', mouth: 'frown', delay: 0},
  sad_3: {label: 'Weeping', group: 'Sad', note: 'crying quietly', eyes: 'grieving', mouth: 'quiver', delay: 0},
  sad_4: {label: 'Holding it in', group: 'Sad', note: 'eyes wet, keeping it together', eyes: 'tearful', mouth: 'tight_sad', delay: 0}};

/* ================================================================== 4. player ================================== */
const f3Clamp = t => t < 0 ? 0 : t > 1 ? 1 : t;
const F3_EASE = {io: t => t * t * t * (t * (6 * t - 15) + 10), out: t => F3_EASE.io(Math.pow(t, .7)),   // fast start, long settle, still leaves from standstill
  in: t => t * t * t};
/* over: arrives fast, goes past by k, settles (one bump, no ring) */
function f3Ease(e, t, k) { t = f3Clamp(t); if (e !== 'over' || !k) return (F3_EASE[e === 'over' ? 'out' : e] || F3_EASE.io)(t); const a = f3Clamp(t / .62), b = f3Clamp((t - .62) / .38); return F3_EASE.io(Math.pow(a, .75)) * (1 + k) - k * F3_EASE.io(b); }
/* ms a face needs per unit of travel at its fastest: lids per full closure, jaw per degree, skin per eye distance */
const F3_TRAVEL = new Float32Array(F3_N); for (const c in F3_IDX) F3_IDX[c].forEach(a => { for (let i = 0; i < (F3_SCALAR[c] ? 1 : 3); i++) F3_TRAVEL[a + i] = {lidU: 125, lidL: 125, jaw: 4.5, gaze: 2.5, fang: 60, iris: 90, pupil: 60}[c] || 480; });
/* a preset ready to run: its poses as vectors, its length. opt = {k: strength, mirror, speed, from: the face it starts on
   (default neutral), blend: ms for the way into its first pose (default its own)} */
function f3Compile(p, opt) { const o = opt || {}, k = o.k == null ? 1 : o.k, mk = q => f3Vec(o.mirror ? f3Mirror(q) : q, k, (p.asym || 0) * (o.mirror ? -1 : 1));
  const keys = (p.keys || [{t: p.on, d: p.on, p: p.p, e: p.soft ? 'io' : 'over'}]).map(q => ({t: q.t, d: Math.max(1, q.d), v: mk(p.J && p !== F3_EYES.neutral && p !== F3_MOUTHS.neutral ? Object.assign({}, q.p, {J: p.J}) : q.p), e: q.e || 'io'}));   // the hand changes are part of every key
  // the way in: as long as asked, else the preset's own, longer when the face it starts on is far away (wide open -> shut)
  let into = o.blend > 0 ? o.blend : keys[0].d; if (o.from && !(o.blend > 0)) keys[0].v.forEach((v, i) => { into = Math.max(into, Math.abs(v - o.from[i]) * F3_TRAVEL[i]); });
  const late = into - keys[0].d; keys[0].d = into; keys.forEach(q => { q.t += late; });
  const lead = new Float32Array(F3_N), over = new Float32Array(F3_N).fill(p.over || 0), slow = p.soft ? 1.6 : 1;
  for (const c in F3_IDX) F3_IDX[c].forEach((a, s) => { const w = F3_SCALAR[c] ? 1 : 3, m = ((p.lead && p.lead[c] != null ? p.lead[c] : F3_LEAD[c] || 0) + (F3_IDX[c].length === 2 && s === (o.mirror ? 0 : 1) ? 18 : 0)) * slow; for (let i = 0; i < w; i++) lead[a + i] = m; });
  ['lidU', 'lidL', 'gaze', 'fang'].forEach(c => F3_IDX[c].forEach(a => { over[a] = 0; if (c === 'gaze') over[a + 1] = 0; }));
  const L = p.live || {}, C = {p, keys, from: o.from ? Float32Array.from(o.from) : null, lead, over, in: keys[keys.length - 1].t, k, live: L, breath: L.breath ? mk(L.breath[1]) : null, twitch: L.twitch ? mk(L.twitch) : null};
  C.hold = o.hold != null ? o.hold : p.hold; C.off = o.off != null ? o.off : p.off; C.loop = o.loop != null ? o.loop : !!p.loop; C.speed = o.speed || 1; C.len = C.in + 80 + C.hold + C.off + 80; return C; }
/* the preset's own value at t ms (from the face it started on, into the pose, through the hold, out again) */
function f3Eval(C, t, out) { const K = C.keys, end = C.in + 80 + C.hold;
  for (let i = 0; i < F3_N; i++) { const tt = t - C.lead[i]; let v = C.from ? C.from[i] : 0; for (let q = 0; q < K.length; q++) { const k = K[q], a = (tt - (k.t - k.d)) / k.d; if (a <= 0) break; v += (k.v[i] - v) * f3Ease(k.e, a, C.over[i]); }
    if (!C.loop && t > end) v *= 1 - F3_EASE.io(f3Clamp((t - end - C.lead[i] * .6) / C.off)); out[i] = v; }
  return out; }
/* never the same twice, never a beat: three sines whose periods share no common multiple */
function f3Noise(s, t) { return (Math.sin(t * .00698 / 1.3 + s * 12.9) + .7 * Math.sin(t * .00231 + s * 78.2) + .5 * Math.sin(t * .0123 / 1.7 + s * 37.7)) / 2.2; }
/* what lives on top of the pose: drift, breath, tension shake, twitches. env = how much of the pose is there */
function f3Live(C, t, seed, out) { const L = C.live, h = L.hush || 0, end = C.in + 80 + C.hold; let env = f3Clamp((t - C.in * .8 - h) / 260); if (!C.loop) env *= 1 - f3Clamp((t - end) / (C.off * .7)); if (env <= 0) return;
  const last = C.keys[C.keys.length - 1].v, burst = .35 + .65 * Math.pow(f3Clamp(.5 + f3Noise(seed + 5, t * 2.4) * .8), 2);
  for (let i = 0; i < F3_N; i++) { let d = 0; if (L.amp) d += L.amp * f3Noise(seed + i * .37, t) * (last[i] + (last[i] ? Math.sign(last[i]) * .02 : 0)) * 1.6;
    if (C.breath && C.breath[i]) d += C.breath[i] * Math.sin(t / C.live.breath[0] * Math.PI * 2 + .5 * f3Noise(seed + 9, t));
    if (L.trem && last[i] && !F3_FLAT[i]) d += L.trem * burst * Math.sin(t * .0628 * (1 + .12 * f3Noise(seed + i, t)) + i * 1.7);
    if (C.twitch && C.twitch[i]) { const w = f3Noise(seed + 21 + (i & 1), t * 3.1); d += C.twitch[i] * F3_EASE.io(f3Clamp((w - .35) / .25)); }
    out[i] += d * env; }
  if (L.jawTrem) out[F3_IDX.jaw[0]] += L.jawTrem * env * burst * Math.sin(t * .055); }
const F3_FLAT = new Uint8Array(F3_N); ['lidU', 'lidL', 'gaze', 'jaw', 'fang', 'jawSh', 'tongue', 'iris', 'pupil'].forEach(c => F3_IDX[c].forEach(a => { F3_FLAT[a] = 1; if (!F3_SCALAR[c]) F3_FLAT[a + 1] = F3_FLAT[a + 2] = 1; }));

/* one channel: C = the running preset, x / v = what it shows and how fast that moves, ov = the speed left from the face before */
const F3_FANG = .55;   // the fang length the fang presets are written with
function f3Chan(k) { return {k, rest: 0, C: null, id: '', t: 0, x: new Float32Array(F3_N), v: new Float32Array(F3_N), ov: new Float32Array(F3_N), bt: 1e9, seed: 0, wait: null, tmp: new Float32Array(F3_N)}; }
/* seed (optional): the same seed plays back exactly the same drift, blinks and glances (Face Studio 3D's timeline needs that).
   P.aim = [side deg, up deg] where the eyes point on top of the preset; P.fangs = {len, always}: canine length instead of the preset's own */
function f3Player(F, seed) { let s = seed || 1 + Math.floor(Math.random() * 2147483600); const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; rnd();
  const P = {F, eyes: f3Chan(0), mouth: f3Chan(1), t: 0, rnd, blinkAt: 900 + rnd() * 2200, blinkT: -1, look: [0, 0], lookTo: [0, 0], lookAt: 0, aim: [0, 0], fangs: null, x: new Float32Array(F3_N)};
  P.eyes.seed = rnd() * 100; P.mouth.seed = rnd() * 100; return P; }
/* a cut in the middle of a move: the speed v0 (per ms) it still had, braked to a stand over F3_BRAKE (place, speed and
   acceleration all end at 0), on top of the new preset, which itself starts on the face shown at the cut */
const F3_BRAKE = 50;
function f3Brake(v0, t) { if (!v0 || t >= F3_BRAKE) return 0; const u = t / F3_BRAKE; return v0 * t * (1 + u * u * (-6 + u * (8 - 3 * u))); }
/* start a preset on a channel ('eyes' | 'mouth'). p = a preset object or its name; opt = {k, mirror, hold, off, loop, speed, blend (ms), delay (ms)} */
function f3Play(P, ch, p, opt) { const c = P[ch], lib = ch === 'eyes' ? F3_EYES : F3_MOUTHS, o = opt || {}, pr = typeof p === 'string' ? lib[p] : p; if (!pr) return false;
  if (o.delay > 0) { c.wait = {t: o.delay, p, opt: Object.assign({}, o, {delay: 0})}; return true; }
  c.wait = null; c.id = typeof p === 'string' ? p : pr.id || ''; c.C = f3Compile(pr, Object.assign({}, o, {from: c.x})); c.t = 0; c.ov.set(c.v); c.bt = 0; return true; }
/* an emotion = its eyes + its mouth */
function f3Emote(P, e, opt) { const m = typeof e === 'string' ? F3_EMOTIONS[e] : e; if (!m) return false; const o = opt || {};
  f3Play(P, 'eyes', m.eyes, Object.assign({}, o, m.eyesOpt)); f3Play(P, 'mouth', m.mouth, Object.assign({}, o, m.mouthOpt, {delay: m.delay || 0})); return true; }
const F3_REST = [null, null];   // nothing playing: she still breathes
function f3ChanTick(c, dt) { if (c.wait) { c.wait.t -= dt; if (c.wait.t <= 0) { const w = c.wait; c.wait = null; return w; } } const n = c.tmp; if (c.C) { c.t += dt * c.C.speed; f3Eval(c.C, c.t, n); f3Live(c.C, c.t, c.seed, n); c.rest = 0; } else { n.fill(0); c.rest += dt; f3Live(F3_REST[c.k] || (F3_REST[c.k] = f3Compile((c.k ? F3_MOUTHS : F3_EYES).neutral, {loop: true})), c.rest, c.seed, n); }
  c.bt += dt; for (let i = 0; i < F3_N; i++) { const y = n[i] + f3Brake(c.ov[i], c.bt); c.v[i] = dt > 0 ? (y - c.x[i]) / dt : c.v[i]; c.x[i] = y; }
  if (c.C && !c.C.loop && c.t > c.C.len) { c.C = null; c.id = ''; } return null; }
/* one frame, dt in ms, onto the bones. opt: {blink: false = no blinks and no glances} */
function f3Tick(P, dt, opt) { const x = f3Step(P, dt, opt); f3Apply(P.F, x); return x; }
/* shared skin (cheek, side of the nose): eyes and mouth both push it, softly limited so it never doubles into a ridge */
function f3Share(x) { ['cheek', 'noseS', 'bridge', 'nostril'].forEach(c => F3_IDX[c].forEach(o => { const m = c === 'cheek' ? .155 : c === 'nostril' ? .09 : .12; x[o + 1] = m * Math.tanh(x[o + 1] / m); if (c === 'cheek') x[o + 2] = .055 * Math.tanh(x[o + 2] / .055); })); }
/* the same without touching the bones: returns the control vector */
function f3Step(P, dt, opt) { const steps = Math.max(1, Math.ceil(dt / 17)); P.t += dt;
  for (let s = 0; s < steps; s++) ['eyes', 'mouth'].forEach(k => { const w = f3ChanTick(P[k], dt / steps); if (w) { f3Play(P, k, w.p, w.opt); f3ChanTick(P[k], .001); } });
  const x = P.x, a = P.eyes.x, b = P.mouth.x; for (let i = 0; i < F3_N; i++) x[i] = a[i] + b[i] + F3_RESTJ[i];
  f3Share(x);
  /* blinks: 76 ms shut, a moment closed, a long soft opening; never at a beat, held off while the preset forbids it */
  const pb = P.eyes.C ? (P.eyes.C.p.blink == null ? 1 : P.eyes.C.p.blink) : 1; let bl = 0;
  if (!(opt && opt.blink === false)) { if (P.blinkT < 0) { P.blinkAt -= dt * pb; if (P.blinkAt <= 0 && pb > 0 && !(P.eyes.C && P.eyes.t < 350)) { P.blinkT = 0; P.blinkAt = (P.rnd() < .14 ? 240 : 1900) + P.rnd() * 3400; } }
    if (P.blinkT >= 0) { P.blinkT += dt; const t = P.blinkT; bl = t < 76 ? F3_EASE.io(t / 76) : t < 120 ? 1 : Math.pow(1 - f3Clamp((t - 120) / 330), 2.2); if (t > 450) P.blinkT = -1; } }
  if (bl > 0) [0, 1].forEach(s => { const u = F3_IDX.lidU[s], l = F3_IDX.lidL[s]; x[u] += (.86 - x[u]) * bl * (x[u] + x[l] < 1 ? 1 : 0); x[l] += (.16 - x[l]) * bl * (x[l] < .16 ? 1 : 0); x[F3_IDX.browM[s] + 1] -= .008 * bl; });
  /* small gaze darts: the eyes are never nailed to one spot (stiller under a frozen or fixed stare) */
  P.lookAt -= dt; if (P.lookAt <= 0) { P.lookAt = 500 + P.rnd() * 1500; const g = P.eyes.id === 'stoic' || P.eyes.id === 'shocked' ? .15 : 1.3; P.lookTo = [(P.rnd() - .5) * 2 * g, (P.rnd() - .5) * g]; }
  const q = 1 - Math.exp(-dt / 14); P.look[0] += (P.lookTo[0] - P.look[0]) * q; P.look[1] += (P.lookTo[1] - P.look[1]) * q; const g = F3_IDX.gaze[0]; if (!(opt && opt.blink === false)) { x[g] += P.look[0]; x[g + 1] += P.look[1]; }
  x[g] += P.aim[0]; x[g + 1] += P.aim[1]; const fg = F3_IDX.fang[0]; if (P.fangs) x[fg] = P.fangs.always ? P.fangs.len : x[fg] * P.fangs.len / F3_FANG;
  return x; }

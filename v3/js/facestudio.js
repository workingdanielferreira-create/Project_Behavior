'use strict';
/* Face Studio 3D's page (v3/tools/facestudio3d.html): the view, the timeline, the preset cards, settings, chains and
   characters/faces3d.json. The faces themselves are js/face3d.js. The presets are base templates: they are not tied to a
   character. Every body with a face wears Lucia's face rig (fitted to its own face by js/facefit.js), so the "On" list
   opens any base body or saved character, and one faces3d.json serves them all (Daniel 2026-12-25). */
const $ = id => document.getElementById(id);
const HOME = 'bases/supplied_bases/Lucia_Female.glb', FILE = 'faces3d.json', FORMAT = 'pb_faces3d';
const STEP = 1000 / 60, SEED = 20261225, LIB = {eyes: F3_EYES, mouth: F3_MOUTHS};
/* per channel, null = the preset's own value */
const fresh = () => ({k: 1, on: null, hold: null, off: null, speed: 1, mirror: false});
const S = {dir: null, on: null, list: [], chars: [], extra: [], ch: null, F: null, P: null, face: {eyes: 'neutral', mouth: 'neutral', emotion: '', delay: 0, set: {eyes: fresh(), mouth: fresh()}, fangs: {len: F3_FANG, always: false}, aim: [0, 0]},
  chain: [], chainName: '', chainSaved: '[]', faces: [], chains: [], take: null, t: 0, q: 0, acc: 0, playing: false, end: localStorage.getItem('pbFaceEnd') || 'once', rate: 1, blink: true, side: 'both', bones: false, ink: false,
  joints: {eyes: {}, mouth: {}}, jEdit: false, jSel: '', jFor: 'mouth', jUndo: []};   // joints = the hand changes per preset (faces3d.json `joints`)
function status(t, warn) { const s = $('status'); s.textContent = t; s.className = warn ? 'warn' : ''; }
const esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const copy = o => JSON.parse(JSON.stringify(o)), num = (v, d) => Number.isFinite(+v) && v !== null && v !== '' ? +v : d;

/* ---------------------------------------------------------------- files (the same characters folder as every V3 studio) */
async function dirFile(path) { let h = S.dir; const p = path.split('/'); for (let i = 0; i < p.length - 1; i++) h = await h.getDirectoryHandle(p[i]); return (await h.getFileHandle(p[p.length - 1])).getFile(); }
async function load(path) { if (S.dir) { try { return await (await dirFile(path)).arrayBuffer(); } catch (e) {} }
  for (const u of ['../../characters/', '../characters/']) { try { const r = await fetch(u + path, {cache: 'no-store'}); if (r.ok) return await r.arrayBuffer(); } catch (e) {} } return null; }
async function writeFile(name, text) { try { await PBSafe.backupFile(S.dir, name); } catch (e) {}
  const w = await (await S.dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close(); }
function db(mode, fn) { return new Promise((res, rej) => { const r = indexedDB.open('pb_facestudio3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => rej(r.error);
  r.onsuccess = () => { const d = r.result, tx = d.transaction('kv', mode), q = fn(tx.objectStore('kv')); tx.oncomplete = () => { d.close(); res(q && q.result); }; tx.onerror = () => { d.close(); rej(tx.error); }; }; }); }

/* a face as saved -> a whole one (missing or broken values = defaults); null when its presets do not exist */
function cleanFace(f) { if (!f || !F3_EYES[f.eyes] || !F3_MOUTHS[f.mouth]) return null; const st = f.set || {}, one = s => { s = s || {}; const o = fresh(); for (const k of ['k', 'on', 'hold', 'off', 'speed']) o[k] = num(s[k], o[k]); if (!(o.speed > 0)) o.speed = 1; o.mirror = !!s.mirror; return o; };
  const fg = f.fangs || {}, a = Array.isArray(f.aim) ? f.aim : [0, 0];
  return {eyes: f.eyes, mouth: f.mouth, emotion: F3_EMOTIONS[f.emotion] ? f.emotion : '', delay: num(f.delay, 0), set: {eyes: one(st.eyes), mouth: one(st.mouth)}, fangs: {len: num(fg.len, F3_FANG), always: !!fg.always}, aim: [num(a[0], 0), num(a[1], 0)]}; }
function cleanChain(c) { return (Array.isArray(c) ? c : []).map(s => { const f = cleanFace(s.face); return f ? {name: String(s.name || ''), ms: Math.max(1, num(s.ms, 900)), face: f} : null; }).filter(Boolean); }
async function readFaces() { const keep = S.jUnsaved ? S.joints : null; S.faces = []; S.chains = []; S.bad = false; S.raw = null; S.joints = {eyes: {}, mouth: {}}; const b = await load(FILE); if (b) { try { const j = JSON.parse(new TextDecoder().decode(b)); S.raw = j; S.joints = cleanJoints(j.joints);
      (j.faces || []).forEach(f => { const c = cleanFace(f.face); if (c && f.name) S.faces.push({name: String(f.name), face: c}); }); (j.chains || []).forEach(c => { if (c.name) S.chains.push({name: String(c.name), steps: cleanChain(c.steps)}); }); }
    catch (e) { S.bad = true; status('characters/' + FILE + ' cannot be read, so nothing will be saved over it: ' + e.message, true); } } if (keep) for (const ch in keep) Object.assign(S.joints[ch], keep[ch]);   // joint changes made before the folder was picked win
  f3SetJoints(S.joints); drawMine(); jAfterLoad(!!keep && !S.bad); }
async function writeFaces(said) { if (!S.dir) { status('Pick the characters folder first: your faces are saved there.', true); return false; }
  if (S.bad) { status('characters/' + FILE + ' is damaged. Repair or remove it, then save again.', true); return false; }
  const j = Object.assign({}, S.raw || {}, {format: FORMAT, version: 1, faces: S.faces, chains: S.chains, joints: S.joints});
  PBSync.hold(); try { await writeFile(FILE, JSON.stringify(j, null, 1)); S.raw = j; S.jUnsaved = false; status(said); return true; } catch (e) { status('Could not save: ' + e.message, true); return false; } finally { PBSync.release(); } }

/* ---------------------------------------------------------------- view */
const cvs = $('view'), renderer = new THREE.WebGLRenderer({canvas: cvs, antialias: true}); renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b2238); const cam = new THREE.PerspectiveCamera(24, 1, .01, 50), ctl = new THREE.OrbitControls(cam, cvs); ctl.enableDamping = true;
scene.add(cam, new THREE.HemisphereLight(0xffffff, 0x666677, .75)); const key = new THREE.DirectionalLight(0xffffff, .7); key.position.set(-.5, .6, 1); cam.add(key, key.target); key.target.position.set(0, 0, -1);
const grad = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.LuminanceFormat); grad.needsUpdate = true;
const F3_LUCIA_U = .063;   // Lucia's eye distance in metres at 1.8 m: every framing here was set on her
let face = new THREE.Vector3(0, 1.6, 0), size = 1, dots = null;
function resize() { const r = cvs.getBoundingClientRect(); if (!r.width) return; renderer.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); drawLanes(); }
function look(yaw, d) { const a = yaw * Math.PI / 180, r = (d || .78) * size; ctl.target.copy(face); cam.position.set(face.x + Math.sin(a) * r, face.y, face.z + Math.cos(a) * r); ctl.update(); }
/* who can wear the faces: every base body (Character Studio's list + any .glb put in a characters/bases/<..>bases folder)
   and every saved character. key = 'base:<.glb>' or 'char:<name>' */
const NOFACE = new Set(['mannequin_female', 'mannequin_male', 'ual', ...C3D_BASES.filter(b => b.noface).map(b => b.id)]);   // smooth heads, masks and helmets: no eyes or mouth to move
async function scanBodies() { const C = [], X = []; if (S.dir) {
    try { for await (const [n, e] of S.dir.entries()) { if (e.kind !== 'directory' || n === 'bases' || n[0] === '_') continue; try { await e.getFileHandle(n + '.char3d.json'); C.push(n); } catch (x) {} } } catch (e) {}
    try { const h = await S.dir.getDirectoryHandle('bases'); for await (const [n, e] of h.entries()) { if (e.kind !== 'directory' || !/bases$/i.test(n)) continue; for await (const [f, g] of e.entries()) { const p = 'bases/' + n + '/' + f; if (g.kind === 'file' && /\.glb$/i.test(f) && !C3D_BASES.some(b => b.file === p)) X.push({file: p, name: f.replace(/\.glb$/i, '').replace(/_/g, ' ')}); } } } catch (e) {} }
  S.chars = C.sort(); S.extra = X; fillBodies(); }
function fillBodies() { const opt = (v, n, off) => '<option value="' + esc(v) + '"' + (off ? ' disabled' : '') + '>' + esc(n) + '</option>', grp = (n, h) => h ? '<optgroup label="' + n + '">' + h + '</optgroup>' : '';
  $('bodySel').innerHTML = grp('Saved characters', S.chars.map(n => opt('char:' + n, n.replace(/_/g, ' '))).join('')) + grp('Base bodies', C3D_BASES.filter(b => !NOFACE.has(b.id)).concat(S.extra).map(b => opt('base:' + b.file, b.name)).join(''))
    + grp('No face to move', C3D_BASES.filter(b => NOFACE.has(b.id)).map(b => opt('base:' + b.file, b.name, true)).join('')); if (S.on) $('bodySel').value = S.on.key; }
async function bodyOf(key) { const i = key.indexOf(':'), id = key.slice(i + 1);
  if (key.slice(0, i) === 'char') { const b = await load(id + '/' + id + '.char3d.json'); if (!b) throw new Error('no saved character ' + id); const d = c3dMerge(JSON.parse(new TextDecoder().decode(b)));
    return {key, name: id.replace(/_/g, ' '), char: id, base: d.base, file: d.base_file, d}; }
  const B = C3D_BASES.find(b => b.file === id), base = B ? B.id : id; return {key, name: B ? B.name : id.split('/').pop().replace(/\.glb$/i, '').replace(/_/g, ' '), char: '', base, file: id, d: {name: 'face', base, base_file: id, skin: B && B.skins && B.skins[0] ? B.skins[0].id : '', parts: {}}}; }
/* opens a body; the picked face, the settings and the chain stay as they are. false = it failed and the one on stage stays, null = another body was asked for meanwhile */
let opening = 0;
async function openBody(key, keep) { const my = ++opening, was = S.on, back = t => { $('bodySel').value = was ? was.key : ''; $('loading').hidden = !!S.F; $('loading').textContent = t; status(t, true); return false; };
  $('loading').hidden = false; $('loading').textContent = 'Loading\u2026'; status('Loading\u2026'); await new Promise(r => setTimeout(r, 30));
  let on = null, ch = null, F = null; try { on = await bodyOf(key); ch = await c3dBuild(on.d, load, grad); await c3dApply(ch); ch.root.updateMatrixWorld(true); if (my !== opening) return null; F = f3Setup(ch.model, {id: on.base}); }
  catch (e) { if (my !== opening) return null; console.warn(e); return back((on ? on.name + ' could not be loaded' : 'Could not be loaded') + ' (' + e.message + ').' + (S.F ? '' : ' Pick the game\u2019s characters folder, the one with bases inside.')); }
  if (!F) return back(on.name + ' has no face to move: no eyes and mouth were found on its head.');
  if (S.ch) { scene.remove(S.ch.root); S.ch.root.traverse(o => { if (o.isSkinnedMesh) o.geometry.dispose(); }); } S.on = on; S.ch = ch; S.F = F; scene.add(ch.root); applyInk(); $('bodySel').value = key;
  size = F.u / F3_LUCIA_U; face = F.eye[0].clone().add(F.eye[1]).multiplyScalar(.5).applyMatrix4(ch.model.matrixWorld); face.y -= .034 * size; if (!keep) look(0);
  makeDots(); thumbs(); $('loading').hidden = true; restart(false); S.t = S.take.len; S.q = S.take.ev.length; S.idle = true; drawLanes(); status(readyText()); if (S.jEdit) jPeak(); return true; }
/* what this face can and cannot do, in plain words */
function readyText() { const F = S.F, f = F.fit, n = S.on.name + ' is ready: ' + F.spots.length + ' face bones, '; if (!f) return n + 'the base face rig itself.';
  const L = []; if (f.cut) L.push('its mouth was modelled shut: base teeth and tongue inside'); if (F.slide) L.push('flat eyes: the lids slide'); if (!F.fangs || !F.fangs.length) L.push('no fangs on its own teeth');
  return n + 'fitted to its own face' + (L.length ? ' (' + L.join('; ') + ')' : '') + '.'; }
function applyInk() { if (S.ch) S.ch.model.traverse(o => { if (/_ink$/.test(o.name)) o.visible = S.ink; }); $('inkBtn').setAttribute('aria-pressed', S.ink); }
/* the bones the presets move, drawn over the skin */
function areaOf(s) { const c = s.spec; if (c.lid || c.eye) return 0; const w = Object.assign({}, c.c, c.mean); for (const k in w) if (F3_EYEAREA.has(k)) return 0; return 1; }
const F3_EYEAREA = new Set(['browI', 'browM', 'browO', 'browC', 'bridge', 'cheek']);
function makeDots() { if (dots) scene.remove(dots); const n = S.F.spots.length, g = new THREE.BufferGeometry(), col = new Float32Array(n * 3); S.F.spots.forEach((s, i) => col.set(areaOf(s) ? [1, .62, .3] : [.45, .72, 1], i * 3));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  dots = new THREE.Points(g, new THREE.PointsMaterial({size: 6, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true})); dots.renderOrder = 99; dots.frustumCulled = false; dots.visible = S.bones || S.jEdit; scene.add(dots); fillJoints(); }
const _v = new THREE.Vector3();
function dotTick() { if (!dots || !dotsShown()) return; const a = dots.geometry.attributes.position, mw = S.ch.model.matrixWorld; S.F.spots.forEach((s, i) => { _v.setFromMatrixPosition(s.D).applyMatrix4(mw); a.setXYZ(i, _v.x, _v.y, _v.z); }); a.needsUpdate = true; }
function dotsShown() { return S.bones || S.jEdit; }

/* ---------------------------------------------------------------- the cards: each shows its own face, drawn once from the model */
function poseOf(eyes, mouth) { const x = Float32Array.from(F3_RESTJ), o = new Float32Array(F3_N); [[F3_EYES, eyes], [F3_MOUTHS, mouth]].forEach(([L, id]) => { const C = f3Compile(L[id]); f3Eval(C, id === 'winded' || id === 'winded_gasp' ? 640 : C.in + 120, o); for (let i = 0; i < F3_N; i++) x[i] += o[i]; }); return x; }
function card(host, id, label, title, tall, go) { const b = document.createElement('button'); b.type = 'button'; b.className = 'card' + (tall ? ' tall' : ''); b.dataset.id = id; b.title = title; const c = document.createElement('canvas'); c.width = 180; c.height = tall ? 180 : 108; const s = document.createElement('span'); s.textContent = label; b.append(c, s); b.onclick = go; host.appendChild(b); }
/* the cards under their mood: a small heading each time the group changes; what no list names comes last, under "More" */
const MOODS = {
  eyes: {Calm: ['neutral', 'stoic', 'cold', 'closed', 'tired', 'bored', 'disinterest', 'weary', 'dazed'], Angry: ['glare', 'glare_wide', 'seethe', 'fury', 'snarl', 'resolve'], 'Scornful, doubting': ['contempt', 'weighing', 'side_eye', 'suspicious', 'judging', 'smug', 'incredulous', 'eye_roll'],
    'Happy, playful': ['smile', 'soft', 'bright', 'cheeky', 'wink', 'coy', 'bright_side'], Romantic: ['dreamy', 'longing', 'kiss_closed'], 'Sad, hurt': ['sad', 'tearful', 'grieving', 'hurt', 'hurt_shut', 'squeeze', 'wince', 'winded'], 'Surprised, scared': ['surprised', 'shocked', 'scared']},
  mouth: {Calm: ['neutral', 'stoic', 'pressed', 'bored', 'mouth_aside', 'parted', 'pant'], Angry: ['growl_closed', 'growl_teeth', 'growl_fangs', 'clench', 'grit', 'snarl_talk', 'shout_growl', 'shout_narrow', 'rally'], 'Scornful, doubting': ['disgust', 'loathing', 'sneer', 'scowl', 'purse', 'tucked', 'lip_curl', 'appalled'],
    'Happy, playful': ['smile_faint', 'smile_soft', 'smile_closed', 'smile_dimple', 'smile_teeth', 'smile_open', 'playful_open', 'laugh', 'laugh_side', 'shout_smile', 'smirk', 'grin', 'kiss'], 'Sad, hurt': ['frown', 'sad_pout', 'tight_sad', 'quiver', 'pout', 'pain', 'grimace_thin', 'moan', 'cry_out', 'winded_gasp'], 'Surprised, scared': ['surprise_drop', 'shock_slack', 'scared']}};
function heading(host, t) { const h = document.createElement('h3'); h.className = 'mood'; h.textContent = t; host.appendChild(h); }
function moods(lib, M) { const used = new Set(Object.values(M).flat()), rest = Object.keys(lib).filter(k => !used.has(k)); return Object.entries(M).concat(rest.length ? [['More', rest]] : []).map(([g, L]) => [g, L.filter(k => lib[k])]); }
function cards() { let g = ''; Object.keys(F3_EMOTIONS).forEach((e, i) => { const m = F3_EMOTIONS[e]; if (m.group && m.group !== g) heading($('gEmo'), g = m.group); card($('gEmo'), e, m.label, 'Like ' + m.note + (i < 9 ? ' (' + (i + 1) + ')' : ''), true, () => pickEmotion(e)); });
  moods(F3_EYES, MOODS.eyes).forEach(([t, L]) => { heading($('gEyes'), t); L.forEach(e => card($('gEyes'), e, F3_EYES[e].label, 'Brows, forehead, lids, eyes, under-eyes', false, () => pick('eyes', e))); });
  moods(F3_MOUTHS, MOODS.mouth).forEach(([t, L]) => { heading($('gMouth'), t); L.forEach(e => card($('gMouth'), e, F3_MOUTHS[e].label, 'Lips, jaw, cheeks, nostrils, chin', false, () => pick('mouth', e))); }); }
function thumbs(only) { const sz = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio(), tc = new THREE.PerspectiveCamera(20, 1, .01, 20), dv = dots.visible, tv = tcl.visible, sv = selDot.visible; dots.visible = tcl.visible = selDot.visible = false; renderer.setPixelRatio(1); renderer.setSize(180, 180, false);
  tc.add(key, key.target); scene.add(tc);
  const E = only ? only.eyes : null, M = only ? only.mouth : null, all = only && (E.has('neutral') || M.has('neutral')), shoot = (host, yaw, y, r, h, pose, ok) => host.querySelectorAll('.card').forEach(b => { if (only && !all && !ok(b.dataset.id)) return; f3Apply(S.F, pose(b.dataset.id)); S.ch.root.updateMatrixWorld(true); tc.aspect = 180 / h; tc.updateProjectionMatrix(); renderer.setSize(180, h, false); const a = yaw * Math.PI / 180, dy = y * size, d = r * size; tc.position.set(face.x + Math.sin(a) * d, face.y + dy, face.z + Math.cos(a) * d); tc.lookAt(face.x, face.y + dy, face.z); renderer.render(scene, tc); b.firstChild.getContext('2d').drawImage(renderer.domElement, 0, 0); });
  if (!only) S.jShown = JSON.stringify(S.joints);   // what the cards show (face joints)
  shoot($('gEmo'), 22, 0, .72, 180, id => poseOf(F3_EMOTIONS[id].eyes, F3_EMOTIONS[id].mouth), id => E.has(F3_EMOTIONS[id].eyes) || M.has(F3_EMOTIONS[id].mouth));
  shoot($('gEyes'), 0, .034, .36, 108, id => poseOf(id, 'neutral'), id => E.has(id) || M.has('neutral')); shoot($('gMouth'), 0, -.04, .36, 108, id => poseOf('neutral', id), id => E.has('neutral') || M.has(id));
  cam.add(key, key.target); scene.remove(tc); renderer.setPixelRatio(pr); renderer.setSize(sz.x, sz.y, false); dots.visible = dv; tcl.visible = tv; selDot.visible = sv; if (only && S.x) f3Apply(S.F, S.x); else f3Rest(S.F); }

/* ---------------------------------------------------------------- takes: what plays, when */
/* one channel of a face -> what the player takes */
function optsOf(f, ch, loop) { const s = f.set[ch], o = {k: s.k, speed: s.speed, mirror: s.mirror, loop}; if (s.on != null) o.blend = Math.max(1, s.on); if (s.hold != null) o.hold = Math.max(0, s.hold); if (s.off != null) o.off = Math.max(1, s.off); return o; }
function lenOf(f, ch) { const C = f3Compile(LIB[ch][f[ch]], optsOf(f, ch, false)); return {in: C.in / C.speed, hold: (C.hold + 80) / C.speed, off: (C.off + 80) / C.speed, len: C.len / C.speed}; }
/* {ev: [{t, ch, id, o, f, z: {in, hold, off}}], len, steps} from a list of [face, ms]; the last one runs its own time */
function makeTake(steps) { const ev = []; let t = 0, len = 0; steps.forEach((s, i) => { const f = s.face, last = i === steps.length - 1; for (const ch of ['eyes', 'mouth']) { const at = t + (ch === 'mouth' ? Math.max(0, f.delay) : Math.max(0, -f.delay)), z = lenOf(f, ch); ev.push({t: at, ch, id: f[ch], o: optsOf(f, ch, !last || S.end === 'hold'), f, z, step: i}); if (last) len = Math.max(len, at + z.len); } t += s.ms; });
  ev.sort((a, b) => a.t - b.t); return {ev, len, steps}; }
function fire(e) { f3Play(S.P, e.ch, e.id, e.o); S.P.fangs = e.f.fangs; S.aimTo = e.f.aim; }
/* one 60th of a second of the take, without drawing it */
function step1() { while (S.q < S.take.ev.length && S.take.ev[S.q].t <= S.t) fire(S.take.ev[S.q++]); const a = S.aimTo || [0, 0], q = 1 - Math.exp(-STEP / 45); S.P.aim[0] += (a[0] - S.P.aim[0]) * q; S.P.aim[1] += (a[1] - S.P.aim[1]) * q; S.x = f3Step(S.P, STEP, {blink: S.blink && !S.jEdit}); S.t += STEP; }
function restart(play) { if (!S.F) return; if (!S.take) S.take = makeTake([{face: S.face, ms: 0}]); S.P = f3Player(S.F, SEED); S.aimTo = null; S.t = 0; S.q = 0; S.acc = 0; step1(); f3Apply(S.F, S.x); setPlaying(play); drawLanes(); }
/* the exact face at a moment: played again from the start (a few ms even for a long chain) */
function seek(t) { if (!S.F) return; t = Math.max(0, Math.min(S.take.len, t)); S.P = f3Player(S.F, SEED); S.aimTo = null; S.t = 0; S.q = 0; S.acc = 0; do step1(); while (S.t <= t); f3Apply(S.F, S.x); drawLanes(); }
/* new events on the face as it is right now: nothing jumps */
function run(take) { S.take = take; if (!S.F) return; if (!S.P) S.P = f3Player(S.F, SEED); S.t = 0; S.q = 0; S.acc = 0; setPlaying(true); }
function setPlaying(on) { S.playing = on; S.idle = false; $('playBtn').textContent = on ? 'Pause' : 'Play'; }
function atEnd() { return S.t >= S.take.len; }
function playPause() { if (!S.F) return; if (S.playing) setPlaying(false); else if (atEnd() || S.idle) run(S.take); else setPlaying(true); }
/* the picked face from now on. only = the one area that changed: the other keeps running where it is while it still shows */
function playFace(only) { playFace1(only); if (S.jEdit) jPeak(); }
function playFace1(only) { S.onChain = false; const t = makeTake([{face: S.face, ms: 0}]); if (only && S.P && S.playing) { const o = only === 'eyes' ? 'mouth' : 'eyes', c = S.P[o]; if (c.C && c.id === S.face[o] && (c.C.loop || c.t < c.C.in + 80 + c.C.hold)) { S.take = t; S.t = 0; S.q = 0; S.acc = 0; t.ev.forEach(e => { if (e.ch === only) fire(e); }); S.P.fangs = S.face.fangs; S.q = t.ev.length; ui(); return; } } run(t); ui(); }
function pick(ch, id) { S.face[ch] = id; const s = S.face.set[ch]; s.on = s.hold = s.off = null; const m = F3_EMOTIONS[S.face.emotion]; if (m && m[ch] !== id) { S.face.emotion = ''; S.face.delay = 0; } playFace(ch); }
function pickEmotion(e) { const m = F3_EMOTIONS[e], f = S.face; f.emotion = e; f.eyes = m.eyes; f.mouth = m.mouth; f.delay = m.delay || 0; ['eyes', 'mouth'].forEach(c => { f.set[c].on = f.set[c].hold = f.set[c].off = null; }); playFace(); }
function playChain() { if (!S.chain.length) return; S.onChain = true; run(makeTake(S.chain)); ui(); }

/* ---------------------------------------------------------------- timeline */
const lc = $('lanes'), LX = 58;
function drawLanes() { const r = lc.getBoundingClientRect(); if (!r.width) return; const d = Math.min(2, window.devicePixelRatio || 1); if (lc.width !== Math.round(r.width * d)) lc.width = Math.round(r.width * d); if (lc.height !== Math.round(r.height * d)) lc.height = Math.round(r.height * d);
  const g = lc.getContext('2d'), W = r.width, w = W - LX - 10; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, r.height); if (!S.take) return; const L = S.take.len, X = t => LX + t / L * w; g.font = '11px "IBM Plex Mono", Consolas, monospace'; g.textBaseline = 'middle';
  const gap = [100, 250, 500, 1000, 2000, 5000, 10000, 30000].find(q => q / L * w > 58) || 60000; g.fillStyle = '#98a1b8'; for (let t = 0; t <= L; t += gap) { g.globalAlpha = .25; g.fillRect(X(t), 14, 1, 60); g.globalAlpha = 1; g.fillText((t / 1000).toFixed(gap < 1000 ? 2 : 0) + 's', X(t) + 3, 8); }
  [['eyes', 'Eyes', '#74b7ff', 17], ['mouth', 'Mouth', '#ffa057', 45]].forEach(([ch, lab, col, y]) => { g.fillStyle = '#98a1b8'; g.fillText(lab, 8, y + 12); const E = S.take.ev.filter(e => e.ch === ch);
    E.forEach((e, i) => { const n = E[i + 1], end = n ? n.t : S.end === 'hold' ? L : e.t + e.z.len, a = X(e.t), b = X(Math.min(L, end)), i1 = Math.min(b, X(e.t + e.z.in)), o1 = n || S.end === 'hold' ? b : X(e.t + e.z.in + e.z.hold); if (b <= a) return;
      g.fillStyle = col; g.globalAlpha = .3; g.beginPath(); g.moveTo(a, y + 24); g.lineTo(i1, y); g.lineTo(o1, y); g.lineTo(b, n || S.end === 'hold' ? y : y + 24); g.lineTo(b, y + 24); g.fill(); g.globalAlpha = 1; g.fillRect(a, y, 2, 24);
      g.save(); g.beginPath(); g.rect(a, y, b - a - 3, 24); g.clip(); g.fillStyle = '#e6e9f2'; g.fillText(LIB[ch][e.id].label, a + 7, y + 13); g.restore(); }); });
  const t = Math.min(S.t, L); g.fillStyle = '#fff'; g.fillRect(X(t) - 1, 12, 2, 62); $('time').textContent = (t / 1000).toFixed(2) + ' / ' + (L / 1000).toFixed(2) + ' s'; }
{ let drag = false; const at = e => { const r = lc.getBoundingClientRect(); seek((e.clientX - r.left - LX) / (r.width - LX - 10) * S.take.len); };
  lc.onpointerdown = e => { if (!S.F) return; drag = true; lc.setPointerCapture(e.pointerId); setPlaying(false); at(e); }; lc.onpointermove = e => { if (drag) at(e); }; lc.onpointerup = lc.onpointercancel = () => { drag = false; }; }

/* ---------------------------------------------------------------- settings */
/* [key, label, min, max, step, help, unit]; the times are typed freely, the slider is only the usual range */
const SL = [['k', 'Strength', 0, 1.8, .05, 'Subtle to extreme. 1 = as designed', '\u00d7'], ['speed', 'Speed', .25, 3, .05, 'Of the whole preset: way in, hold, way out', '\u00d7'], ['on', 'Way in', 30, 1500, 10, 'How long it takes to change into this face from the one before', 'ms'], ['hold', 'Hold', 0, 6000, 50, 'How long the face stays', 'ms'], ['off', 'Way out', 40, 2000, 10, 'How long it takes back to rest', 'ms'],
  ['delay', 'Mouth after', -300, 600, 10, 'The mouth starts this much after the eyes (minus = before)', 'ms'], ['fang', 'Fang length', 0, 1.5, .05, '0 = the teeth as modelled', '\u00d7'], ['aimX', 'Look side', -30, 30, 1, 'Where the eyes point', '\u00b0'], ['aimY', 'Look up', -25, 25, 1, 'Where the eyes point', '\u00b0']];
const chs = () => S.side === 'both' ? ['eyes', 'mouth'] : [S.side];
function own(ch, k) { const p = LIB[ch][S.face[ch]]; return k === 'on' ? (p.keys ? p.keys[0].d : p.on) : p[k]; }
function getV(k) { const f = S.face; if (k === 'delay') return f.delay; if (k === 'fang') return f.fangs.len; if (k === 'aimX') return f.aim[0]; if (k === 'aimY') return f.aim[1]; const c = chs()[0], v = f.set[c][k]; return v == null ? own(c, k) : v; }
function setV(k, v) { const f = S.face; if (k === 'delay') f.delay = v; else if (k === 'fang') f.fangs.len = Math.max(0, v); else if (k === 'aimX') f.aim[0] = v; else if (k === 'aimY') f.aim[1] = v; else chs().forEach(c => { f.set[c][k] = k === 'speed' ? Math.max(.05, v) : k === 'k' ? v : Math.max(0, v); }); }
function sliders() { const h = $('sliders'); SL.forEach(([k, lab, a, b, st, tip, unit]) => { const r = document.createElement('div'); r.className = 'row'; r.title = tip; r.innerHTML = '<span class="lab"></span><input type="range" id="s_' + k + '" min="' + a + '" max="' + b + '" step="' + st + '"><input class="num" type="number" id="n_' + k + '" step="' + st + '"><span class="val" style="min-width:20px;text-align:left">' + unit + '</span>'; r.firstChild.textContent = lab; h.appendChild(r);
    const sl = r.children[1], nu = r.children[2]; sl.setAttribute('aria-label', lab); nu.setAttribute('aria-label', lab); sl.oninput = () => { setV(k, +sl.value); nu.value = +(+sl.value).toFixed(2); changed(); }; nu.onchange = () => { if (Number.isFinite(parseFloat(nu.value))) { setV(k, parseFloat(nu.value)); changed(); } showSet(); }; }); }
function showSet() { SL.forEach(([k]) => { const v = getV(k); $('s_' + k).value = v; if (document.activeElement !== $('n_' + k)) $('n_' + k).value = +(+v).toFixed(2); }); $('mirror').checked = S.face.set[chs()[0]].mirror; $('fangAll').checked = S.face.fangs.always; }
/* a setting moved: shown at once on the face as it stands (same moment of the take), or on the running take */
let chT = 0; function changed() { if (S.onChain) S.onChain = false; const was = S.t, play = S.playing; S.take = makeTake([{face: S.face, ms: 0}]); if (!play) { const L = lenOf(S.face, 'eyes'); seek(was > S.take.len || was < 60 ? L.in + 150 : was); drawLanes(); } else { clearTimeout(chT); chT = setTimeout(() => run(makeTake([{face: S.face, ms: 0}])), 120); } }

function emoName(e) { const m = F3_EMOTIONS[e]; return m.group && m.group !== 'Battle' ? m.group + ': ' + m.label : m.label; }
function faceName(f) { return f.emotion ? emoName(f.emotion) : F3_EYES[f.eyes].label + ' + ' + F3_MOUTHS[f.mouth].label; }
function drawSteps() { const h = $('steps'); h.textContent = ''; S.chain.forEach((s, i) => { const r = document.createElement('div'); r.className = 'step'; const n = document.createElement('span'); n.textContent = (i + 1) + '. ' + (s.name || faceName(s.face)); n.title = n.textContent; const ms = document.createElement('input'); ms.type = 'number'; ms.step = 50; ms.value = s.ms; ms.title = 'ms until the next face takes over'; ms.setAttribute('aria-label', 'Milliseconds until the next face'); ms.disabled = i === S.chain.length - 1; if (ms.disabled) ms.title = 'The last face runs its own time'; ms.onchange = () => { s.ms = Math.max(1, num(ms.value, s.ms)); ms.value = s.ms; if (S.onChain) playChain(); };
    const bt = (t, lab, f, off) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = lab; b.setAttribute('aria-label', lab); b.disabled = !!off; b.onclick = f; return b; };
    r.append(n, ms, bt('\u2191', 'Earlier', () => { S.chain.splice(i - 1, 0, S.chain.splice(i, 1)[0]); drawSteps(); }, !i), bt('Edit', 'Put this face on the controls', () => { S.face = copy(s.face); playFace(); }), bt('\u00d7', 'Remove', () => { S.chain.splice(i, 1); if (S.onChain && !S.chain.length) playFace(); drawSteps(); })); h.appendChild(r); });
  $('playChain').disabled = $('clearChain').disabled = $('saveChain').disabled = !S.chain.length; }
function drawMine() { const h = $('mine'); h.textContent = ''; const put = (list, kind, open) => list.forEach((m, i) => { const r = document.createElement('div'); r.className = 'mine'; const n = document.createElement('span'); n.textContent = m.name + (kind === 'chain' ? ' (chain of ' + m.steps.length + ')' : ''); const a = document.createElement('button'), x = document.createElement('button'); a.type = x.type = 'button'; a.textContent = 'Play'; x.textContent = '\u00d7'; x.title = 'Delete'; x.setAttribute('aria-label', 'Delete ' + m.name); a.onclick = () => { $('name').value = m.name; open(m); };
    x.onclick = async () => { if (await PBSync.ask('Delete \u201c' + m.name + '\u201d?', ['Delete', 'Cancel']) !== 0) return; const k = list.indexOf(m); if (k < 0) return; list.splice(k, 1); if (!await writeFaces('Deleted ' + m.name + '.')) list.splice(k, 0, m); drawMine(); }; r.append(n, a, x); h.appendChild(r); });
  put(S.faces, 'face', m => { S.face = copy(m.face); playFace(); }); put(S.chains, 'chain', m => { S.chain = copy(m.steps); S.chainSaved = JSON.stringify(S.chain); drawSteps(); playChain(); });
  if (!h.children.length) { const e = document.createElement('div'); e.className = 'note'; e.textContent = 'Faces and chains you save show up here.'; h.appendChild(e); } }
async function save(list, kind, body) { const name = $('name').value.trim(); if (!name) { status('Give it a name first.', true); $('name').focus(); return false; } const i = list.findIndex(m => m.name.toLowerCase() === name.toLowerCase());
  if (i >= 0 && await PBSync.ask('\u201c' + list[i].name + '\u201d exists. Replace it?', ['Replace', 'Cancel']) !== 0) return false; const old = list.slice(); if (i >= 0) list[i] = body(name); else list.push(body(name)); const ok = await writeFaces('Saved ' + kind + ' \u201c' + name + '\u201d in characters/' + FILE + '.'); if (!ok) { list.length = 0; list.push(...old); } drawMine(); return ok; }
$('saveFace').onclick = () => save(S.faces, 'face', name => ({name, face: copy(S.face)}));
$('saveChain').onclick = async () => { if (await save(S.chains, 'chain', name => ({name, steps: copy(S.chain)}))) S.chainSaved = JSON.stringify(S.chain); };
$('addStep').onclick = () => { S.chain.push({name: '', ms: 900, face: copy(S.face)}); drawSteps(); };
$('playChain').onclick = playChain; $('clearChain').onclick = () => { S.chain = []; S.chainSaved = '[]'; if (S.onChain) playFace(); drawSteps(); };

function ui() { jUi(); const f = S.face, on = (h, id) => h.querySelectorAll('.card').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id)); on($('gEmo'), f.emotion); on($('gEyes'), f.eyes); on($('gMouth'), f.mouth); $('pEyes').textContent = F3_EYES[f.eyes].label; $('pMouth').textContent = F3_MOUTHS[f.mouth].label;
  $('emoNote').textContent = f.emotion ? emoName(f.emotion) + ', like ' + F3_EMOTIONS[f.emotion].note + '.' : 'Pick an emotion, then change its eyes or its mouth below.';
  document.querySelectorAll('#endSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.end === S.end)); document.querySelectorAll('#forSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.for === S.side)); showSet(); drawLanes(); }
$('mirror').onchange = () => { chs().forEach(c => { S.face.set[c].mirror = $('mirror').checked; }); changed(); }; $('fangAll').onchange = () => { S.face.fangs.always = $('fangAll').checked; changed(); }; $('blink').onchange = () => { S.blink = $('blink').checked; };
$('resetBtn').onclick = () => { chs().forEach(c => { S.face.set[c] = fresh(); }); if (S.side === 'both') { const m = F3_EMOTIONS[S.face.emotion]; S.face.delay = m ? m.delay || 0 : 0; S.face.fangs = {len: F3_FANG, always: false}; S.face.aim = [0, 0]; } showSet(); changed(); };
document.querySelectorAll('#forSeg button').forEach(b => { b.onclick = () => { S.side = b.dataset.for; ui(); }; });
document.querySelectorAll('#endSeg button').forEach(b => { b.onclick = () => { S.end = b.dataset.end; localStorage.setItem('pbFaceEnd', S.end); if (S.onChain) playChain(); else playFace(); }; });
document.querySelectorAll('.vbar [data-v]').forEach(b => { b.onclick = () => look(+b.dataset.v); });
$('bonesBtn').onclick = () => { S.bones = !S.bones; if (dots) dots.visible = dotsShown(); $('bonesBtn').setAttribute('aria-pressed', S.bones); }; $('inkBtn').onclick = () => { S.ink = !S.ink; applyInk(); };
$('playBtn').onclick = playPause; const nudge = d => { setPlaying(false); seek(S.t - STEP + d * STEP); }; $('backBtn').onclick = () => nudge(-1); $('fwdBtn').onclick = () => nudge(1); $('rate').onchange = () => { S.rate = +$('rate').value; };
addEventListener('keydown', e => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'range' || e.ctrlKey || e.metaKey || e.altKey) return; const E = Object.keys(F3_EMOTIONS);
  if (e.code === 'Space') { if (e.target.tagName === 'BUTTON' || e.target.tagName === 'SUMMARY') e.target.blur(); playPause(); } else if (e.key === 'ArrowLeft' && e.target.type !== 'range') nudge(-1); else if (e.key === 'ArrowRight' && e.target.type !== 'range') nudge(1); else if (e.key === 'b' || e.key === 'B') $('bonesBtn').click(); else if (E[+e.key - 1]) pickEmotion(E[+e.key - 1]); else return; e.preventDefault(); });
addEventListener('keyup', e => { if (e.code === 'Space' && e.target.tagName === 'BUTTON') e.preventDefault(); });

/* ---------------------------------------------------------------- face joints (Daniel 2026-12-28: "add the face joints to the face studio so that I
   can make any adjustments I want to to any of the faces"). Edit joints holds the face at its peak and shows every face joint; pick one (click its dot or
   the list) and move / turn it with the gizmo or the numbers. The change belongs to a preset (the eye one or the mouth one: the joint's area picks, the
   Change buttons swap), so every face that uses that preset gets it, from the first key to the way out, on top of everything the preset and the automatic
   shout moves do (face3d.js f3Joint). Saved in characters/faces3d.json `joints` straight away. */
const D2R = Math.PI / 180;
function cleanJoints(T) { const o = {eyes: {}, mouth: {}}; for (const ch of ['eyes', 'mouth']) { const t = (T && T[ch]) || {}; for (const id in t) { if (!LIB[ch][id] || !t[id] || typeof t[id] !== 'object') continue;
  for (const n in t[id]) { const v = t[id][n]; if (F3_JIDX[n] == null || !Array.isArray(v)) continue; const a = [0, 1, 2, 3, 4, 5].map(i => num(v[i], 0)); if (a.some(x => x)) (o[ch][id] = o[ch][id] || {})[n] = a; } } } return o; }
const jSpot = () => S.F && S.jSel ? S.F.by[S.jSel] || null : null;
/* what is stored for joint n of a preset, as it shows on the face: with Swap sides the preset plays mirrored, so the left joint
   on the face is the stored right one, flipped; the drag is divided by Strength so the joint lands where it is dragged.
   The neutral presets are the resting face: never mirrored or scaled */
function jMap(n, ch) { ch = ch || S.jFor; const id = S.face[ch], st = S.face.set[ch], rest = id === 'neutral', fl = !rest && st.mirror; return {id, key: fl ? F3_TWIN[n] || n : n, fl, k: rest || Math.abs(st.k) < .05 ? 1 : st.k}; }
function jGet(n, ch) { const m = jMap(n, ch), t = S.joints[ch || S.jFor][m.id], v = t && t[m.key] ? t[m.key].slice() : [0, 0, 0, 0, 0, 0]; return m.fl ? f3JFlip(v) : v; }
/* joint n of the preset being changed = v as it shows (and its twin, mirrored, with Both sides) */
function jSet(n, v) { const ch = S.jFor, T = S.joints[ch], put = (m, a) => { const id = m.id, t = T[id] = T[id] || {}; if (m.fl) a = f3JFlip(a); if (a.some(x => Math.abs(x) > 1e-6)) t[m.key] = a.map(x => +x.toFixed(5)); else delete t[m.key]; if (!Object.keys(t).length) delete T[id]; };
  put(jMap(n), v); const tw = F3_TWIN[n]; if ($('jMirror').checked && tw && S.F.by[tw]) put(jMap(tw), f3JFlip(v)); f3SetJoints(S.joints); }
function jUndoPush() { S.jUndo.push(JSON.stringify(S.joints)); if (S.jUndo.length > 60) S.jUndo.shift(); $('jUndo').disabled = false; }
function jUndo() { if (!S.jUndo.length) return; S.joints = JSON.parse(S.jUndo.pop()); f3SetJoints(S.joints); changed(); jDone(); }
/* the presets whose joint changes differ from what the cards show */
function jChanged() { const a = JSON.parse(S.jShown || '{"eyes":{},"mouth":{}}'), o = {eyes: new Set(), mouth: new Set()}; for (const ch of ['eyes', 'mouth']) new Set(Object.keys(a[ch] || {}).concat(Object.keys(S.joints[ch]))).forEach(id => { if (JSON.stringify((a[ch] || {})[id] || null) !== JSON.stringify(S.joints[ch][id] || null)) o[ch].add(id); }); return o; }
function jCards() { if (!S.F) return; const o = jChanged(); if (!o.eyes.size && !o.mouth.size) return; S.jShown = JSON.stringify(S.joints); thumbs(o); }
/* the face held where the preset has fully arrived (eyes and mouth), still, no blinks */
function jPeak() { if (!S.F) return; S.onChain = false; S.take = makeTake([{face: S.face, ms: 0}]); const d = S.face.delay; setPlaying(false); S.idle = false;
  seek(Math.max(lenOf(S.face, 'eyes').in + Math.max(0, -d), lenOf(S.face, 'mouth').in + Math.max(0, d)) + 150); }
/* a change is in: the cards of that preset again, saved soon */
let jSaveT = 0, jThumbT = 0;
function jDone() { jUi(); clearTimeout(jThumbT); jThumbT = setTimeout(jCards, 250);
  clearTimeout(jSaveT); jSaveT = setTimeout(async () => { if (!S.dir) { S.jUnsaved = true; status('Joint change shown, not saved yet: pick the characters folder and it is saved there.', true); return; } await writeFaces('Saved the face joint changes.'); }, 700); }
/* joint names a person reads: lipCornerL -> Lip corner L */
const jLabel = n => n.replace(/^DEF-/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/\./g, ' ').toLowerCase().replace(/ (l|r)( |$)/g, (m, a, b) => ' ' + a.toUpperCase() + b).replace(/^./, c => c.toUpperCase()).replace(/ (l|r)$/, m => m.toUpperCase());
function fillJoints() { const h = $('jSel'), grp = (t, L) => L.length ? '<optgroup label="' + t + '">' + L.map(s => '<option value="' + esc(s.name) + '">' + esc(jLabel(s.name)) + '</option>').join('') + '</optgroup>' : '';
  const L = S.F ? S.F.spots.filter(s => s.jo != null) : []; h.innerHTML = '<option value="">Pick a joint\u2026</option>' + grp('Eye area', L.filter(s => !areaOf(s))) + grp('Mouth area', L.filter(s => areaOf(s)));
  if (!jSpot()) S.jSel = ''; h.value = S.jSel; jAttach(); jUi(); }
function jPick(n) { S.jSel = n; const s = jSpot(); if (s) S.jFor = areaOf(s) ? 'mouth' : 'eyes'; $('jSel').value = n; jAttach(); jUi(); }
function jToggle(on) { S.jEdit = on == null ? !S.jEdit : on; if (dots) dots.visible = dotsShown(); if (S.jEdit) { jPeak(); status('Editing face joints: click a dot on the face, or pick a joint in the list.'); } else if (S.F) { status(readyText()); } jAttach(); jUi(); }
/* the gizmo: on a stand-in at the joint, turned like the model, so its arrows are the model's side / up / forward */
const gz = new THREE.Object3D(); scene.add(gz);
const tcl = new THREE.TransformControls(cam, cvs); tcl.setSize(.5); tcl.setSpace('local'); scene.add(tcl);
const selDot = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)), new THREE.PointsMaterial({size: 11, sizeAttenuation: false, color: 0xffffff, depthTest: false, transparent: true}));
selDot.renderOrder = 100; selDot.frustumCulled = false; selDot.visible = false; scene.add(selDot);
let jDrag = null; const _jq = new THREE.Quaternion(), _js = new THREE.Vector3(), _jp = new THREE.Vector3(), _jm = new THREE.Matrix4();
function jAttach() { const s = jSpot(); if (S.jEdit && s) { if (tcl.object !== gz) tcl.attach(gz); } else tcl.detach(); selDot.visible = !!(S.jEdit && s); }
/* where the joint turns about (the spot, before the hand-over to the bone) and the model's turn, in the world */
function jWorld(s, p) { s.Ki = s.Ki || s.K.clone().invert(); p.setFromMatrixPosition(_jm.copy(s.D).multiply(s.Ki)).applyMatrix4(S.ch.model.matrixWorld); S.ch.model.matrixWorld.decompose(_jp, _jq, _js); return p; }
function jTick() { const s = jSpot(); if (!S.jEdit || !s) return; const p = jWorld(s, new THREE.Vector3()); selDot.geometry.attributes.position.setXYZ(0, p.x, p.y, p.z); selDot.geometry.attributes.position.needsUpdate = true; if (!jDrag) { gz.position.copy(p); gz.quaternion.copy(_jq); } }
tcl.addEventListener('dragging-changed', e => { ctl.enabled = !e.value; const s = jSpot(); if (e.value && s) { jUndoPush(); jDrag = {v: jGet(S.jSel), p: gz.position.clone(), q: gz.quaternion.clone(), was: JSON.stringify(S.joints)}; } else if (!e.value && jDrag) { const same = jDrag.was === JSON.stringify(S.joints); jDrag = null; if (same) { S.jUndo.pop(); jUi(); } else jDone(); } });
tcl.addEventListener('objectChange', () => { if (!jDrag || !jSpot()) return; const v = jDrag.v.slice(), k = jMap(S.jSel).k; S.ch.model.matrixWorld.decompose(_jp, _jq, _js);
  if (tcl.getMode() === 'translate') { const d = gz.position.clone().sub(jDrag.p).applyQuaternion(_jq.clone().invert()).divide(_js).divideScalar(S.F.u * k); v[0] += d.x; v[1] += d.y; v[2] += d.z; }
  else { const dl = jDrag.q.clone().invert().multiply(gz.quaternion); if (k !== 1) { const w = Math.max(-1, Math.min(1, dl.w)), ang = 2 * Math.acos(w), sn = Math.sqrt(Math.max(1e-12, 1 - w * w)); if (ang > 1e-6) dl.setFromAxisAngle(_jp.set(dl.x / sn, dl.y / sn, dl.z / sn), ang / k); } const r = dl.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(v[3] * D2R, v[4] * D2R, v[5] * D2R))), e = new THREE.Euler().setFromQuaternion(r); v[3] = e.x / D2R; v[4] = e.y / D2R; v[5] = e.z / D2R; }
  jSet(S.jSel, v); changed(); jUi(); });
/* click a dot to pick its joint (a click, not a drag that turns the view) */
{ let down = null; cvs.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }, true);
  cvs.addEventListener('pointerup', e => { if (!down || !S.jEdit || !S.F) { down = null; return; } const dx = e.clientX - down[0], dy = e.clientY - down[1]; down = null; if (dx * dx + dy * dy > 25) return;
    const r = cvs.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, a = dots.geometry.attributes.position; let best = null, bd = 16 * 16;
    S.F.spots.forEach((s, i) => { if (s.jo == null) return; _jp.set(a.getX(i), a.getY(i), a.getZ(i)).project(cam); if (_jp.z > 1) return; const x = (_jp.x + 1) / 2 * r.width - mx, y = (1 - _jp.y) / 2 * r.height - my, d = x * x + y * y; if (d < bd) { bd = d; best = s.name; } });
    if (best) jPick(best); }); }
/* the numbers: move in mm on this face (stored in eye distances, so the change fits every face), turn in degrees */
const JROWS = [['Move', 'mm', ['side', 'up', 'forward'], 0], ['Turn', '\u00b0', ['about side (nod)', 'about up (shake)', 'about forward (tilt)'], 3]];
JROWS.forEach(([lab, unit, ax, o]) => { const r = document.createElement('div'); r.className = 'row'; r.innerHTML = '<span class="lab"></span>' + ax.map((a, i) => '<input type="number" step="' + (o ? 1 : .5) + '" id="jn' + (o + i) + '">').join('') + '<span class="u">' + unit + '</span>'; r.firstChild.textContent = lab; $('jNums').appendChild(r);
  ax.forEach((a, i) => { const inp = $('jn' + (o + i)); inp.title = inp.ariaLabel = lab + ' ' + a; inp.setAttribute('aria-label', lab + ' ' + a); inp.onchange = () => { const s = jSpot(), val = parseFloat(inp.value); if (!s || !Number.isFinite(val)) { jUi(); return; } jUndoPush(); const v = jGet(S.jSel); v[o + i] = o ? val : val / (S.F.u * 1000); jSet(S.jSel, v); changed(); jDone(); }; }); });
function jUi() { const s = jSpot(), f = S.face, on = !!s; $('jEdit').setAttribute('aria-pressed', S.jEdit); $('jEdit').textContent = S.jEdit ? 'Done editing' : 'Edit joints';
  document.querySelectorAll('#jMode button').forEach(b => b.setAttribute('aria-pressed', tcl.getMode() === b.dataset.m)); document.querySelectorAll('#jFor button').forEach(b => b.setAttribute('aria-pressed', S.jFor === b.dataset.for));
  $('jEyesN').textContent = F3_EYES[f.eyes].label; $('jMouthN').textContent = F3_MOUTHS[f.mouth].label; $('jUndo').disabled = !S.jUndo.length;
  const v = on ? jGet(S.jSel) : null; for (let i = 0; i < 6; i++) { const inp = $('jn' + i); inp.disabled = !on; if (document.activeElement !== inp) inp.value = on ? +(i < 3 ? v[i] * S.F.u * 1000 : v[i]).toFixed(i < 3 ? 2 : 1) : ''; }
  $('jReset').disabled = !on; const n = Object.keys(S.joints[S.jFor][f[S.jFor]] || {}).length; $('jResetAll').disabled = !n;
  const ce = Object.keys(S.joints.eyes[f.eyes] || {}).length, cm = Object.keys(S.joints.mouth[f.mouth] || {}).length;
  $('pJoint').textContent = ce + cm ? (ce + cm) + ' joint' + (ce + cm > 1 ? 's' : '') + ' changed' : ''; $('hud').innerHTML = S.jEdit ? (s ? '<b>' + esc(jLabel(s.name)) + '</b> \u2192 ' + esc(LIB[S.jFor][f[S.jFor]].label) + (n ? ' (' + n + ' changed)' : '') : 'Click a joint') + '<br>G move \u00b7 R turn \u00b7 Ctrl+Z undo' : ''; }
function jAfterLoad(unsaved) { S.jUndo = []; if (S.F) { if (S.jEdit) jPeak(); else if (S.x) f3Apply(S.F, S.x); } jCards(); jUi(); if (unsaved) jDone(); }
$('jEdit').onclick = () => jToggle(); $('jSel').onchange = e => { jPick(e.target.value); e.target.blur(); if (!S.jEdit && e.target.value) jToggle(true); };
document.querySelectorAll('#jMode button').forEach(b => { b.onclick = () => { tcl.setMode(b.dataset.m); jUi(); }; });
document.querySelectorAll('#jFor button').forEach(b => { b.onclick = () => { S.jFor = b.dataset.for; jUi(); }; });
$('jUndo').onclick = jUndo;
$('jReset').onclick = () => { if (!jSpot()) return; jUndoPush(); jSet(S.jSel, [0, 0, 0, 0, 0, 0]); changed(); jDone(); };
$('jResetAll').onclick = async () => { const id = S.face[S.jFor], L = LIB[S.jFor][id]; if (!S.joints[S.jFor][id]) return; if (await PBSync.ask('Remove every joint change of \u201c' + L.label + '\u201d?', ['Remove', 'Cancel']) !== 0) return; jUndoPush(); delete S.joints[S.jFor][id]; f3SetJoints(S.joints); changed(); jDone(); };
addEventListener('keydown', e => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'range' || e.altKey) return;
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && S.jEdit) { jUndo(); e.preventDefault(); return; } if (e.ctrlKey || e.metaKey) return;
  if (e.key === 'j' || e.key === 'J') jToggle(); else if (S.jEdit && (e.key === 'g' || e.key === 'G')) { tcl.setMode('translate'); jUi(); } else if (S.jEdit && (e.key === 'r' || e.key === 'R')) { tcl.setMode('rotate'); jUi(); } else if (S.jEdit && e.key === 'Escape') jPick(''); else return; e.preventDefault(); });

/* ---------------------------------------------------------------- frame */
let was = performance.now();
/* idle = the take is over, but the face keeps breathing and blinking */
function frame(now) { requestAnimationFrame(frame); const dt = Math.min(100, Math.max(0, now - was)); was = now; if (S.F && (S.playing || S.idle)) { S.acc += dt * S.rate; let n = 0; while (S.acc >= STEP) { S.acc -= STEP; step1(); n++; }
    if (n) { f3Apply(S.F, S.x); if (S.playing && atEnd()) { if (S.end === 'repeat') { S.t = 0; S.q = 0; } else if (S.end === 'once') { if (!S.P.eyes.C && !S.P.mouth.C && S.P.blinkT < 0) { setPlaying(false); S.idle = true; } } } drawLanes(); } }
  ctl.update(); if (S.ch) { S.ch.root.updateMatrixWorld(); dotTick(); jTick(); } renderer.render(scene, cam); }

/* ---------------------------------------------------------------- start */
const inFrame = () => { try { return window.self !== window.top; } catch (e) { return true; } };
async function useDir(h) { S.dir = h; $('reconnect').hidden = true; await scanBodies(); if (await firstBody()) await readFaces(); }
/* the body to start on: the one another studio sent here, else the last one, else Lucia */
const SENT = {ch: PBEditIn.take('char'), file: PBEditIn.take('base') || PBEditIn.take('file'), last: localStorage.getItem('pbFaceBody')};
async function firstBody() { const {ch, file, last} = SENT, L = [S.on && S.on.picked && S.on.key, ch && S.chars.includes(ch) && 'char:' + ch, /^(bases|ual_swordsman)\//.test(file) && 'base:' + file, last, 'base:' + HOME].filter((k, i, a) => k && a.indexOf(k) === i);
  if (S.dir) SENT.ch = SENT.file = ''; let said = ''; for (const k of L) { const ok = await openBody(k); if (ok === null) return true; if (ok) { if (said) status(said + ' Showing ' + S.on.name + ' instead.', true); return true; } if (k !== last || k === L[0]) said = said || $('status').textContent; } return false; }
$('bodySel').onchange = async e => { const v = e.target.value; e.target.blur(); if (await openBody(v)) { S.on.picked = true; try { localStorage.setItem('pbFaceBody', v); } catch (x) {} } };
$('dirBtn').onclick = () => { if (window.showDirectoryPicker && !inFrame()) window.showDirectoryPicker({id: 'pbchars', mode: 'readwrite'}).then(h => { db('readwrite', st => st.put(h, 'dir')).catch(() => {}); return useDir(h); }).catch(e => { if (e && e.name !== 'AbortError') status('Could not open the folder: ' + e.message, true); });
  else status('This browser cannot open a folder: use Edge or Chrome.', true); };
const chainDirty = () => S.chain.length > 0 && JSON.stringify(S.chain) !== S.chainSaved;
PBEditIn.mount({self: 'facestudio', at: document.querySelector('.bar h1'), status, context: () => ({char: S.on ? S.on.char : '', base: S.on ? S.on.file : HOME, file: '', action: ''}), dirty: chainDirty, save: async () => { $('saveChain').click(); return new Promise(r => setTimeout(() => r(!chainDirty()), 400)); }});
addEventListener('beforeunload', e => { if (chainDirty()) { e.preventDefault(); e.returnValue = ''; } });
const bodyFiles = () => S.on ? [S.on.file, S.on.file.replace(/\.glb$/i, '.rig.json')].concat(S.on.char ? [S.on.char + '/' + S.on.char + '.char3d.json'] : []) : [];
PBSync.watch({dir: () => S.dir, files: () => S.F ? bodyFiles().concat(FILE) : [], onChange: async ch => { if (bodyFiles().some(f => ch.includes(f))) { if (await openBody(S.on.key, true)) status('Reloaded ' + S.on.name + ': saved in another studio.'); } if (ch.includes(FILE)) await readFaces(); }});
new ResizeObserver(resize).observe(cvs); cards(); sliders(); drawSteps(); drawMine(); S.take = makeTake([{face: S.face, ms: 0}]); ui(); resize(); look(0); requestAnimationFrame(frame);
(async function start() { fillBodies(); let h = null; if (window.showDirectoryPicker && window.indexedDB && !inFrame()) { try { h = await db('readonly', st => st.get('dir')); } catch (e) {} }
  if (h && h.queryPermission && await h.queryPermission({mode: 'readwrite'}) === 'granted') await useDir(h);
  else { if (h) { const b = $('reconnect'); b.textContent = 'Reconnect \u201c' + h.name + '\u201d'; b.hidden = false; b.onclick = () => h.requestPermission({mode: 'readwrite'}).then(p => { if (p === 'granted') useDir(h); }); }
    if (location.protocol !== 'file:' && await firstBody()) await readFaces(); } })();

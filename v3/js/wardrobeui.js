'use strict';
/* Character Studio 3D: the wardrobe panel (V3, Daniel 2026-12-24 "smooth, easy, seamless ... any clothing on any
   character"). Pictures to click, one card per worn piece with its fit / place / movement settings, a move handle on the
   character, ready outfits and "My outfits". The fitting itself = garment3d.js. Uses the studio's own S, draw, commit ... */

const WU_CATS = [['torso', 'Tops'], ['dress', 'Dresses'], ['suit', 'Suits'], ['outer', 'Jackets, robes'], ['legs', 'Trousers'], ['skirt', 'Skirts'], ['feet', 'Shoes'], ['hair', 'Hair'], ['head', 'Hats, hoods'], ['face', 'Glasses, masks'], ['beard', 'Beards'], ['neck', 'Scarves, ties, necklaces'], ['hands', 'Gloves, wrists'], ['socks', 'Socks'], ['belt', 'Belts']];
/* whole outfits (slot: item). Worn on any character, every piece can be changed after */
const WU_SETS = {
  'Casual': {torso: 'Fitted_T-Shirt', legs: 'Straight_Jeans', belt: 'Belt', feet: 'White_Trainers'},
  'Street': {outer: 'Field_Jacket_and_Shirt', legs: 'Cargo_Trousers', feet: 'Combat_Boots', hands: 'Fingerless_Gloves'},
  'Biker': {torso: 'Tank_Top', legs: 'Leather_Trousers', feet: 'Black_Ankle_Boots', face: 'Round_Tinted_Glasses'},
  'Sport': {torso: 'Sport_Crop_Top', legs: 'Sport_Trousers', feet: 'Trail_Sneakers', hair: 'Ponytail'},
  'Office': {outer: 'Suit_Jacket_and_Shirt', legs: 'Suit_Trousers', feet: 'Black_Dress_Shoes'},
  'Summer dress': {torso: 'Full_Skirt_Dress', feet: 'Mary_Jane_Shoes', hair: 'Long_Straight'},
  'Evening': {torso: 'Fluted_Evening_Dress', feet: 'Mary_Jane_Shoes', hair: 'Long_Straight', hands: 'Long_Gloves'},
  'Ronin': {outer: 'Kimono', feet: 'Leather_Shoes', hair: 'Ponytail'},
  'Monk': {outer: 'Monk_Robe', head: 'Monk_Hood', feet: 'Leather_Shoes'},
  'Wizard': {outer: 'Wizard_Robe', head: 'Wizard_Hood', feet: 'Leather_Shoes'},
  'Cyber': {torso: 'Neon_Bodysuit', face: 'Visor', hair: 'Short_Swept'},
  'Space': {torso: 'Space_Suit'}};
const wuFile = (slot, id) => 'bases/wardrobe/' + slot + '/' + id + '.glb';
const wuIs = f => /^bases\/wardrobe\//.test(f || '');
const WU = {items: null, by: {}, cat: 'torso', find: '', thumb: {}, move: null};
/* the list of items: bases/wardrobe/wardrobe.json */
async function wuLoad() { try { const b = await load('bases/wardrobe/wardrobe.json'); WU.items = b ? JSON.parse(new TextDecoder().decode(b)).items : []; } catch (e) { WU.items = []; } WU.by = {}; WU.items.forEach(i => { WU.by[i.file] = i; }); return WU.items; }
function wuCat(i) { return i.slot === 'bracers' ? 'hands' : i.slot !== 'torso' ? i.slot : /Suit|Uniform|Dungarees|and_Jeans/i.test(i.file) ? 'suit' : /Dress/i.test(i.file) ? 'dress' : 'torso'; }
const wuGar = slot => { const m = S.ch && S.ch.meshes.find(x => x.kind === 'part' && x.slot === slot && x.mesh.userData.c3d.gar); return m ? m.mesh.userData.c3d.gar : null; };

/* ---------------------------------------------------------------- the panel (top of the Parts tab) */
function wuThumb(f) { const m = f.match(/(\w+)\/([^\/]+)\.glb$/); return 'bases/wardrobe/thumbs/' + m[1] + '__' + m[2] + '.webp'; }
function wuDraw(d) { const L = WU.items || [], q = WU.find.trim().toLowerCase(), worn = f => Object.values(d.parts).some(p => p.file === f);
  let h = '<h3>Wardrobe</h3>'; if (!L.length) return h + '<p class="note">The wardrobe was not found (characters/bases/wardrobe). Run Update V3, then pick the characters folder.</p>' + wuWorn(d);
  h += '<p class="help">Click a picture to wear it, click again to take it off. Every piece fits every character: it is shaped to this body and bends with it. The body underneath is never cut or changed.</p>' +
    '<input type="text" id="wuFind" placeholder="Search all clothes, hair, hats…" aria-label="Search the wardrobe" value="' + esc(WU.find) + '">' +
    '<div class="chips" id="wuCats">' + WU_CATS.map(([k, n]) => '<button type="button" data-wucat="' + k + '" aria-pressed="' + (!q && WU.cat === k) + '">' + esc(n) + '</button>').join('') + '</div><div class="wugrid" id="wuGrid">' + wuGrid(d) + '</div>' +
    '<h3>Outfits</h3><div class="chips">' + Object.keys(WU_SETS).map(k => '<button type="button" data-wuset="' + esc(k) + '">' + esc(k) + '</button>').join('') + '<button type="button" data-wuset="" title="Takes off every piece (hair and beard stay)">Take everything off</button></div>' +
    myRow('outfit', 'outfit', 'My outfits', 'What this character wears now, with its colours and fit settings. Use it on any other character.');
  return h + wuWorn(d); }
function wuGrid(d) { const q = WU.find.trim().toLowerCase(), worn = new Set(Object.values(d.parts).map(p => p.file)); const L = (WU.items || []).filter(i => q ? (i.name + ' ' + i.slot).toLowerCase().includes(q) : wuCat(i) === WU.cat);
  const fav = f => S.my.fav.includes(f); L.sort((a, b) => fav(b.file) - fav(a.file));
  return L.map(i => '<button type="button" class="wuitem" data-wuwear="' + esc(i.file) + '" aria-pressed="' + worn.has(i.file) + '" title="' + esc(i.name) + '"><img alt="" data-wuth="' + esc(i.file) + '"' + (WU.thumb[i.file] ? ' src="' + WU.thumb[i.file] + '"' : '') + '><span>' + (fav(i.file) ? '★ ' : '') + esc(i.name) + '</span></button>').join('') || '<p class="help">Nothing found.</p>'; }
function wuThumbs() { document.querySelectorAll('img[data-wuth]:not([src])').forEach(async im => { const f = im.dataset.wuth; if (!WU.thumb[f]) { const b = await load(wuThumb(f)); if (!b) return; WU.thumb[f] = URL.createObjectURL(new Blob([b], {type: 'image/webp'})); } im.src = WU.thumb[f]; }); }
/* one card per worn piece */
function wuWorn(d) { const on = C3D_SLOTS.filter(([s]) => d.parts[s]); let h = '<h3>Wearing now</h3>'; if (!on.length) return h + '<p class="help">Nothing yet.</p>';
  h += '<p class="help">Click a piece on the character to jump to its card.</p>'; on.forEach(([s, label]) => { h += wuCard(d, s, label); }); return h; }
function wuCard(d, slot, label) { const c = d.parts[slot], id = 'p.' + slot + '.', G = wuGar(slot), num = k => gfNum(c, k), st = c.stretch || GF_DEF.stretch, onHead = /^(hair|beard|eyebrows|head|face)$/.test(slot), rigid = G && G.info.rigid, mv = WU.move && WU.move.slot === slot, open = k => S.open && S.open[k] ? ' open' : '';
  const sl = (k, name, step, tip) => slider(id + k, name, num(k), GF_RANGE[k][0], GF_RANGE[k][1], step, GF_DEF[k], tip);
  let h = '<div class="slot wucard" data-slot="' + slot + '"><div class="top"><b style="width:auto;flex:1">' + esc(c3dPartInfo(c.file).name) + '</b><span class="help">' + esc(label) + '</span>' +
    '<button type="button" data-lock="' + slot + '" aria-pressed="' + S.locks.has(slot) + '" title="Lock: Randomise leaves this as it is" aria-label="Lock ' + esc(label) + '">' + (S.locks.has(slot) ? '🔒' : '🔓') + '</button>' +
    '<button type="button" data-fav="' + esc(c.file) + '" aria-pressed="' + S.my.fav.includes(c.file) + '" title="Favourite: listed first">' + (S.my.fav.includes(c.file) ? '★' : '☆') + '</button>' +
    '<button type="button" data-wuoff="' + slot + '" title="Take it off" aria-label="Take off ' + esc(label) + '">✕</button></div>' +
    '<div class="row"><label>Colour <input type="color" data-ptint="' + slot + '" value="' + c.tint + '"></label>' + palBtns('p', slot, c.pal) + '<label title="On: the piece takes this colour, its folds and pattern stay as shading. Off: the colour is laid over the piece\'s own colours"><input type="checkbox" data-dye="' + slot + '"' + (c.dye ? ' checked' : '') + '> Dye</label></div>';
  if (G) h += '<div class="row"><button type="button" data-wumove="' + slot + '" aria-pressed="' + !!mv + '" title="Shows a handle on the character: drag it to move, turn or size this piece (the character stands still while you do)">✥ ' + (mv ? 'Done moving' : 'Move on the character') + '</button><button type="button" data-wurefit="' + slot + '" title="Puts every fit, place and size setting of this piece back to the automatic fit">Automatic fit</button></div>';
  if (G && !rigid) h += '<details' + open('wf:' + slot) + ' data-adj="wf:' + slot + '"><summary>Fit</summary>' +
      sl('tight', 'Tighter / looser', .01, 'Left = hugs the body more, right = hangs looser') + sl('gap', 'Space to the skin (mm)', .5, 'The least distance kept from the skin (and from the clothes under it). Raise it if skin ever shows through') +
      sl('conform', 'Push out of the body', .01, '1 = never inside the body, 0 = left exactly where you put it') + sl('smooth', 'Smooth out folds', .01, 'Higher = calmer, simpler cloth surface') +
      (onHead ? '' : sl('layer', 'Layer (0 = automatic)', 1, 'Which piece goes over which: a higher number lies on top')) +
      (/^(torso|legs)$/.test(slot) ? '<div class="row"><label>' + (slot === 'torso' ? 'Tuck into trousers / skirt' : 'Tuck into boots') + ' <select data-wutuck="' + slot + '">' + [[-1, 'Automatic'], [1, 'Tucked in'], [0, 'Worn over']].map(([v, n]) => '<option value="' + v + '"' + (num('tuck') === v ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label></div>' : '') + '</details>';
  h += '<details' + open('wp:' + slot) + ' data-adj="wp:' + slot + '"><summary>Position, turn, size</summary>' +
    slider(id + 'scale', 'Size', c.scale, .5, 2, .01, 1) + (G ? slider(id + 'stretch.0', 'Width', st[0], .5, 2, .01, 1) + slider(id + 'stretch.1', 'Length', st[1], .5, 2, .01, 1, 'Longer / shorter: hem, sleeves, hair') + slider(id + 'stretch.2', 'Depth', st[2], .5, 2, .01, 1) : '') +
    slider(id + 'pos.1', 'Up / down (m)', c.pos[1], -.3, .3, .001, 0) + slider(id + 'pos.2', 'Back / front (m)', c.pos[2], -.3, .3, .001, 0) + slider(id + 'pos.0', 'Left / right (m)', c.pos[0], -.3, .3, .001, 0) +
    slider(id + 'rot.0', 'Tip (deg)', c.rot[0], -45, 45, .5, 0) + slider(id + 'rot.1', 'Turn (deg)', c.rot[1], -45, 45, .5, 0) + slider(id + 'rot.2', 'Lean (deg)', c.rot[2], -45, 45, .5, 0) + '</details>';
  if (hasFit(slot)) h += slider(id + 'fit', 'Fit (looser)', c.fit, 0, 1, .01, 0, 'The part\'s own "Size" shape');
  if (!rigid) { const own = G ? c3dNum(slot === 'hair' ? G.info.swing : G.info.cloth, 0, 0, 1) : C3D_SW_SLOTS[slot] || 0, sw = c.swing != null ? c.swing : own;
    h += '<details' + open('wm:' + slot) + ' data-adj="wm:' + slot + '"><summary>Movement' + (sw > 0 ? '' : ' (still)') + '</summary>' + slider(id + 'swing', 'Amount', sw, 0, 1, .01, own, '0 = moves only with the body, 1 = hangs and swings freely');
    if (sw > 0) { h += slider(id + 'stiff', 'Stiffness', c.stiff, 0, 1, .01, .5, 'Low = silk, high = leather');
      if (G && !onHead) h += sl('weight', 'Weight', .05, 'How hard it hangs down') + sl('damp', 'Calm down', .01, 'How fast it comes to rest') + sl('reach', 'How far it may fly', .05, 'How far it may leave the body') + sl('wind', 'Wind', .01, 'A light breeze that never stops'); }
    h += '</details>'; }
  return h + '</div>'; }

/* ---------------------------------------------------------------- changes */
/* a worn piece's own settings: only the clothes are fitted again, at most once a frame */
let wuT = 0; function wuQuick() { if (wuT) return; wuT = requestAnimationFrame(() => { wuT = 0; if (!S.ch) return; S.ch.design = S.d; S.ch.gfFast = true; if (!gfReplace(S.ch)) apply(true); S.ch.gfFast = false; S.wuFast = true; }); }
/* let go: the exact fit */
function wuExact(slot) { if (!S.ch) return; if (wuT) { cancelAnimationFrame(wuT); wuT = 0; } S.wuFast = false; S.ch.design = S.d; if (wuFull(slot) || !gfReplace(S.ch)) apply(); }
/* after a slider is let go: hair (its swing bones) and flesh that wobbles under a top need the whole character baked again */
const wuFull = slot => !wuGar(slot) || slot === 'hair' || !!(S.ch.jig && S.ch.jig.length && /^(torso|outer|legs|skirt|belt)$/.test(slot));
async function wuWear(file) { const i = c3dPartInfo(file), it = WU.by[file] || {}, d = S.d, was = d.parts[i.slot]; if (was && was.file === file) { await pickPart(i.slot, ''); return; }
  const old = JSON.parse(JSON.stringify(d)), off = []; const drop = s => { if (d.parts[s] && !S.locks.has(s)) { off.push(c3dPartInfo(d.parts[s].file).name); delete d.parts[s]; } }, cat = wuCat(Object.assign({file, slot: i.slot}, it));
  if (cat === 'dress' || cat === 'suit') { drop('skirt'); drop('legs'); drop('outer'); } if (i.slot === 'legs') drop('skirt'); if (i.slot === 'skirt') drop('legs');
  if (/^(legs|skirt)$/.test(i.slot) && d.parts.torso && /^(dress|suit)$/.test(wuCat({file: d.parts.torso.file, slot: 'torso'})) && wuIs(d.parts.torso.file)) drop('torso');
  d.parts[i.slot] = Object.assign(c3dPartDef(file), was && was.pal ? {pal: was.pal, tint: was.tint, dye: was.dye} : {}); S.open = S.open || {};
  await wuSync(old, 'wear ' + i.name); if (off.length) status(i.name + ' on, ' + off.join(' and ') + ' off.'); else status(i.name + ' on.'); }
async function wuSync(old, why) { wuStop(); await busy(syncFiles(old)); await busy(new Promise(r => setTimeout(r, 20))); apply(); draw(); commit(why); }
async function wuSet(k) { const d = S.d, old = JSON.parse(JSON.stringify(d)), O = WU_SETS[k]; C3D_SLOTS.forEach(([s]) => { if (!/^(hair|eyebrows|beard)$/.test(s) && !S.locks.has(s)) delete d.parts[s]; });
  for (const s in O || {}) if (!S.locks.has(s)) d.parts[s] = c3dPartDef(wuFile(s, O[s])); await wuSync(old, O ? 'outfit ' + k : 'take everything off'); status(O ? 'Outfit ' + k + ' on.' : 'Everything off.'); }
function wuRandom(d) { const pickOf = c => { const L = WU.items.filter(i => wuCat(i) === c); return L.length ? pick(L) : null; }, sex = (c3dBase(d.base) || {}).sex, put = (c, p) => { const i = Math.random() < p ? pickOf(c) : null; if (i) d.parts[i.slot] = c3dPartDef(i.file); };
  const r = Math.random(); if (r < .25) { const O = WU_SETS[pick(Object.keys(WU_SETS))]; for (const s in O) d.parts[s] = c3dPartDef(wuFile(s, O[s])); }
  else if (r < .4 && sex !== 'male') { put('dress', 1); put('feet', 1); } else if (r < .5) { put('suit', 1); if (!/Space|Cyborg/.test((d.parts.torso || {}).file)) put('feet', .8); } else { put(Math.random() < .25 ? 'outer' : 'torso', 1); put(sex !== 'male' && Math.random() < .35 ? 'skirt' : 'legs', 1); put('feet', 1); }
  if (!d.parts.head) put('head', .12); if (!d.parts.hair) put('hair', .95); put('face', .15); if (sex !== 'female') put('beard', .25); }

/* ---------------------------------------------------------------- the handle on the character */
let wuTC = null, wuGiz = null;
function wuTools() { if (wuTC) return; wuTC = new THREE.TransformControls(cam, cvs); wuTC.setSize(.9); wuTC.setSpace('local'); scene.add(wuTC); wuGiz = new THREE.Object3D();
  wuTC.addEventListener('dragging-changed', e => { ctl.enabled = !e.value; const M = WU.move, c = M && S.d.parts[M.slot]; if (!c) return;
    if (e.value) M.at = {scale: c.scale || 1, stretch: (c.stretch || [1, 1, 1]).slice(), axis: wuTC.axis}; else { M.at = null; wuGiz.scale.set(1, 1, 1); wuExact(M.slot); draw(); commit('move ' + M.slot); wuPlace(); } });
  wuTC.addEventListener('objectChange', () => { const M = WU.move, c = M && S.d.parts[M.slot], G = c && wuGar(M.slot); if (!G || !G.c) return; const r = (v, k) => Math.round(v * k) / k, lim = (v, a, b) => Math.max(a, Math.min(b, v));
    if (M.mode === 'translate') c.pos = wuGiz.position.toArray().map((v, k) => lim(r(v - G.c[k], 1000), -1, 1)); else if (M.mode === 'rotate') c.rot = [wuGiz.rotation.x, wuGiz.rotation.y, wuGiz.rotation.z].map(v => r(v * 180 / Math.PI, 10));
    else if (M.at) { const s = wuGiz.scale.toArray(); if (/XYZ/.test(M.at.axis || '')) c.scale = lim(r(M.at.scale * s[0], 1000), .2, 3); else c.stretch = M.at.stretch.map((v, k) => lim(r(v * s[k], 1000), .3, 3)); }
    wuQuick(); }); }
/* the piece's resting point: the handle sits there */
function wuPlace() { const M = WU.move, c = M && S.d.parts[M.slot], G = c && wuGar(M.slot); if (!G || !G.c) { wuStop(); return; } if (wuGiz.parent !== S.ch.model) S.ch.model.add(wuGiz);
  wuGiz.position.set(G.c[0] + c.pos[0], G.c[1] + c.pos[1], G.c[2] + c.pos[2]); wuGiz.rotation.set(...c.rot.map(v => v * Math.PI / 180)); wuGiz.scale.set(1, 1, 1); wuGiz.updateMatrixWorld(true); }
async function wuMove(slot, mode) { if (WU.move && WU.move.slot === slot && !mode) { wuStop(); draw(); return; } wuTools(); const was = WU.move ? WU.move.pose : S.pose; if (!WU.move && S.pose) await setPose(''); WU.move = {slot, mode: mode || (WU.move ? WU.move.mode : 'translate'), pose: was, at: null}; wuPlace(); if (!WU.move) return;
  wuTC.setMode(WU.move.mode); wuTC.attach(wuGiz); wuBar(); draw(); status('Drag the handle on the character. G move, T turn, S size, Esc done.'); }
function wuStop() { const M = WU.move; WU.move = null; if (wuTC) { wuTC.detach(); ctl.enabled = true; } if (wuGiz && wuGiz.parent) wuGiz.parent.remove(wuGiz); wuBar(); if (M && M.pose && !S.pose) setPose(M.pose); }
function wuBar() { const b = $('wuBar'); if (!b) return; b.hidden = !WU.move; b.querySelectorAll('[data-wumode]').forEach(x => x.setAttribute('aria-pressed', !!WU.move && WU.move.mode === x.dataset.wumode)); }

/* ---------------------------------------------------------------- events (the studio's own handlers run too) */
function wuInit() { const P = $('pane');
  P.addEventListener('input', e => { if (e.target.id === 'wuFind') { WU.find = e.target.value; $('wuGrid').innerHTML = wuGrid(S.d); $('wuCats').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', !WU.find.trim() && b.dataset.wucat === WU.cat)); wuThumbs(); } });
  P.addEventListener('change', e => { const t = e.target; if (t.dataset.wutuck) { S.d.parts[t.dataset.wutuck].tuck = +t.value; wuExact(t.dataset.wutuck); commit('tuck ' + t.dataset.wutuck); }
    if (t.dataset.autoown != null) { S.d.auto_own = t.checked; apply(); draw(); commit(t.checked ? 'own clothes give way' : 'own clothes stay'); }
    if (t.dataset.oldw != null) { S.oldW = t.checked; try { localStorage.setItem('pbChar3dOldW', t.checked ? '1' : '0'); } catch (x) {} draw(); } });
  P.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const D = b.dataset;
    if (D.wucat) { WU.cat = D.wucat; WU.find = ''; draw(); } else if (D.wuwear) wuWear(D.wuwear); else if (D.wuset != null) wuSet(D.wuset); else if (D.wuoff) { if (WU.move && WU.move.slot === D.wuoff) wuStop(); pickPart(D.wuoff, ''); }
    else if (D.wumove) wuMove(D.wumove); else if (D.wurefit) { const c = S.d.parts[D.wurefit]; Object.keys(GF_DEF).forEach(k => { delete c[k]; }); c.pos = [0, 0, 0]; c.rot = [0, 0, 0]; c.scale = 1; apply(); draw(); if (WU.move) wuPlace(); commit('automatic fit ' + D.wurefit); } });
  $('wuBar').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !WU.move) return; if (b.dataset.wumode) wuMove(WU.move.slot, b.dataset.wumode); else { wuStop(); draw(); } });
  window.addEventListener('keydown', e => { if (!WU.move || e.ctrlKey || e.metaKey || /input|textarea|select/i.test(e.target.tagName) && e.target.type !== 'range') return; const m = {g: 'translate', t: 'rotate', s: 'scale'}[e.key.toLowerCase()]; if (m) { e.preventDefault(); wuMove(WU.move.slot, m); } else if (e.key === 'Escape') { wuStop(); draw(); } }); }

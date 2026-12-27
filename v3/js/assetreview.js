'use strict';
/* Asset Review 3D, page code (Daniel 2026-12-27: "since this project is becoming so big, I do still want to be actually giving
   consideration to everything going in. So create a fun game that takes all the assets needed to be updated or reviewed for a
   specific category of something associated to them quickly").
   - A DECK = one category (creatures, fighters, weapons ...) x one thing to judge (its look, or one move: "walk", "death" ...).
     A card = one model shown in 3D on that thing. Verdicts: Needs work (what is wrong + a note), Skip, Good, Love it.
   - What is dealt: by default only what NEEDS you: never judged, or changed since you judged it (fingerprints per look and per
     clip from v3/data/review.gen.js, made by v3/tools/review_manifest.py), so a re-baked walk comes back with your old note.
   - Considered, not rushed: the verdict buttons fill while you look (one play of the move, or a short turn) and wait till then.
     Points, combo, ranks and a round summary make it a game; speed earns nothing, a note on Needs work earns more.
   - Saved: characters/review/review3d.json (all verdicts) + characters/review/review_todo.md (Needs work, for Claude), and the
     browser keeps a copy, so nothing is lost before the folder is linked. */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MAN = window.PB3_REVIEW || null, ITEMS = MAN ? MAN.items : [];
const KEEP = 'pbReview3d', SET = 'pbReview3dSet', FILE = 'review/review3d.json', TODO = 'review/review_todo.md';

/* ---------------------------------------------------------------- categories, things to judge, reasons */
const CATS = [
  {id: 'creatures', name: 'Creatures', ico: '🐾', note: 'Wild world models and their moves', man: true},
  {id: 'fighters', name: 'Fighter moves', ico: '⚔️', note: 'every fighter\'s clips, on the test body', man: false},
  {id: 'weapons', name: 'Weapons', ico: '🗡️', note: 'the 3D weapons fighters hold', man: true},
  {id: 'bodies', name: 'Base bodies', ico: '🧍', note: 'Character Studio\'s base bodies', man: true},
  {id: 'parts', name: 'Body parts & hair', ico: '💇', note: 'parts, hair and cut-outs for the bodies', man: false},
  {id: 'wardrobe', name: 'Wardrobe', ico: '👕', note: 'fitted clothes, hair and hats', man: true},
  {id: 'environment', name: 'Environment kits', ico: '🏯', note: 'World Studio\'s building, prop and nature kits', man: false}];
const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));
const LOOK_WHY = ['Looks wrong', 'Wrong size', 'Faces the wrong way', 'Colours / too dark', 'Holes or broken mesh', 'Low quality', 'Not our style', 'Drop it from the game'];
const MOVE_WHY = ['Stiff / robotic', 'Floaty, no weight', 'Too fast / too slow', 'Pops or snaps', 'Feet slide', 'Limbs clip through', 'Wrong move for it', 'Drop this move'];
const ORDER = ['idle', 'idle2', 'walk', 'run', 'attack', 'attack2', 'attack3', 'special', 'hurt', 'death', 'dead'];   // creature moves first, in play order
const RANKS = [[0, 'Intern'], [150, 'Scout'], [500, 'Inspector'], [1200, 'Curator'], [2500, 'Art director'], [5000, 'Guardian of quality'], [9000, 'Grand curator'], [15000, 'Legend of the vault']];

/* creature facts (creaturecast.js / creaturelib.gen.js), keyed by the .glb name */
const KIND = {}; if (typeof CREATURES !== 'undefined') for (const id in CREATURES) KIND[(CREATURES[id].file || id).toLowerCase()] = Object.assign({id}, CREATURES[id]);
const stem = p => p.split('/').pop().replace(/\.glb$/i, '');
const kindOf = it => it.cat === 'creatures' ? KIND[stem(it.path).toLowerCase()] || null : null;
const weaponOf = it => it.cat === 'weapons' && typeof PBW_MODELS !== 'undefined' ? PBW_MODELS[stem(it.path)] || null : null;
const nameOf = it => { const k = kindOf(it) || weaponOf(it); return k && k.name ? k.name : it.name; };
const aspName = a => a === 'look' ? 'Look' : a.slice(5).replace(/_/g, ' ');
const fpOf = (it, a) => a === 'look' ? it.look : it.clips[a.slice(5)];
const idOf = it => it.id || it.path;   // a kit's prop: <path>@<node>
const keyOf = (it, a) => idOf(it) + '#' + a;
const madeByClaude = (it, a) => { const k = kindOf(it); return !!(k && a !== 'look' && (k.made || []).includes(a.slice(5))); };

/* ---------------------------------------------------------------- verdicts + player (saved) */
let DATA = {format: 'pb_review3d', version: 1, verdicts: {}, player: {xp: 0, best: 0, rounds: 0}};
try { const v = JSON.parse(localStorage.getItem(KEEP) || 'null'); if (v && v.verdicts) DATA = Object.assign(DATA, v); } catch (e) {}
const SETS = Object.assign({mute: false, gate: true, size: 15, filter: 'todo', cat: 'creatures', asp: 'look', group: ''}, (() => { try { return JSON.parse(localStorage.getItem(SET) || '{}'); } catch (e) { return {}; } })());
const keepSets = () => { try { localStorage.setItem(SET, JSON.stringify(SETS)); } catch (e) {} };
/* v 'none' = an undone verdict, kept (newer) so merging a saved copy cannot bring the undone one back */
function stateOf(it, a) { const r = DATA.verdicts[keyOf(it, a)]; if (!r || r.v === 'none') return 'new'; if (r.fp !== fpOf(it, a)) return 'changed'; return r.v; }
const needs = (it, a) => { const s = stateOf(it, a); return s === 'new' || s === 'changed'; };
/* two copies (this page, the file another device / an older session wrote): the newer verdict of each card wins */
function merge(a, b) { const V = Object.assign({}, a.verdicts); for (const k in b.verdicts || {}) if (!V[k] || (b.verdicts[k].at || 0) > (V[k].at || 0)) V[k] = b.verdicts[k];
  const pa = a.player || {}, pb = b.player || {}; return {format: 'pb_review3d', version: 1, verdicts: V, player: {xp: Math.max(pa.xp || 0, pb.xp || 0), best: Math.max(pa.best || 0, pb.best || 0), rounds: Math.max(pa.rounds || 0, pb.rounds || 0)}}; }

/* ---------------------------------------------------------------- folder (like the other studios) */
const S = {dir: null, deck: [], at: 0, round: null, look0: 0, lookNeed: 1200, work: null, undo: [], combo: 0, slow: false, pause: false, spin: true, man: true, busy: 0, cur: null};
const status = (t, warn) => { $('status').textContent = t; $('status').className = warn ? 'warn' : ''; };
const inFrame = () => { try { return window.top !== window; } catch (e) { return true; } };
const db = (mode, fn) => new Promise((res, rej) => { const r = indexedDB.open('pb_assetreview3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => rej(r.error); r.onsuccess = () => { const d = r.result, tx = d.transaction('kv', mode), q = fn(tx.objectStore('kv')); tx.oncomplete = () => { d.close(); res(q && q.result); }; tx.onerror = () => { d.close(); rej(tx.error); }; }; });
async function readText(path) { const p = path.split('/'); let h = S.dir; for (let i = 0; i < p.length - 1; i++) h = await h.getDirectoryHandle(p[i]); return (await (await h.getFileHandle(p[p.length - 1])).getFile()).text(); }
async function writeText(path, txt) { const p = path.split('/'); let h = S.dir; for (let i = 0; i < p.length - 1; i++) h = await h.getDirectoryHandle(p[i], {create: true}); const w = await (await h.getFileHandle(p[p.length - 1], {create: true})).createWritable(); await w.write(txt); await w.close(); }
async function useFolder(h) { let ch = null; try { ch = await h.getDirectoryHandle('characters'); } catch (e) {}
  if (!ch) { let ok = false; for (const n of ['world3d.json', 'weapons3d', 'bases']) { try { await h.getFileHandle(n); ok = true; } catch (e) { try { await h.getDirectoryHandle(n); ok = true; } catch (e2) {} } if (ok) break; }
    if (!ok) { status('“' + h.name + '” is not the characters folder. Pick the folder named characters, inside your game folder.', true); return false; } ch = h; }
  S.dir = ch; $('reconnect').hidden = true; $('dirBtn').textContent = 'Folder: ' + ch.name; await loadFile(); status('Linked. Verdicts are saved in characters/review/.'); return true; }
async function loadFile() { if (!S.dir) return; try { const o = JSON.parse(await readText(FILE)); if (o && o.verdicts) { DATA = merge(DATA, o); keepLocal(); } } catch (e) { if (e.name !== 'NotFoundError' && !(e instanceof SyntaxError)) console.warn('review file', e); } drawRank(); if (!$('pick').hidden) drawPick(); }
$('dirBtn').onclick = async () => { if (!window.showDirectoryPicker || inFrame()) { status('This browser cannot link a folder. Open it with "Asset Review 3D.bat".', true); return; }
  try { const h = await window.showDirectoryPicker({id: 'pbchars', mode: 'readwrite'}); if (await useFolder(h)) db('readwrite', st => st.put(h, 'dir')).catch(() => {}); } catch (e) { if (e.name !== 'AbortError') status('Could not open the folder: ' + e.message, true); } };
const keepLocal = () => { try { localStorage.setItem(KEEP, JSON.stringify(DATA)); } catch (e) {} };
let saveT = 0;
function saved() { keepLocal(); clearTimeout(saveT); if (S.dir) saveT = setTimeout(save, 600); }
async function save() { if (!S.dir) return false; PBSync.hold(); try { try { const o = JSON.parse(await readText(FILE)); if (o && o.verdicts) DATA = Object.assign(merge(DATA, o), {player: DATA.player}); } catch (e) {}   // this page's points stand (an undo takes them back)
  await writeText(FILE, JSON.stringify(DATA, null, 1)); await writeText(TODO, todoText()); keepLocal(); return true; } catch (e) { status('Could not save: ' + e.message, true); return false; } finally { await PBSync.release(); } }
PBSync.watch({dir: () => S.dir, files: () => [FILE], onChange: async () => { await loadFile(); }});

/* the to-do list: every Needs work verdict that still stands, grouped, with what was said */
function todoText() { const W = [], byPath = Object.fromEntries(ITEMS.map(i => [idOf(i), i]));
  for (const k in DATA.verdicts) { const r = DATA.verdicts[k]; if (r.v !== 'work') continue; const it = byPath[r.id || r.path]; W.push(Object.assign({}, r, {gone: !it, changed: it ? fpOf(it, r.asp) !== r.fp : false})); }
  W.sort((a, b) => (a.cat + a.name + a.asp).localeCompare(b.cat + b.name + b.asp));
  let t = '# Asset Review 3D: to do\n\nWritten by Asset Review 3D (v3/tools/assetreview3d.html) from characters/review/review3d.json: every model Daniel marked **Needs work**, what he picked and what he wrote. A model that changed since is marked "changed, waiting for his look". Fix these, then he judges them again in the game (they come back by themselves once the file changes).\n';
  if (!W.length) return t + '\nNothing marked Needs work.\n';
  for (const c of CATS) { const L = W.filter(w => w.cat === c.id); if (!L.length) continue; t += '\n## ' + c.name + ' (' + L.length + ')\n\n';
    for (const w of L) t += '- **' + w.name + '**, ' + aspName(w.asp) + ' (`' + w.path + '`' + (w.id && w.id !== w.path ? ', part `' + w.id.split('@').pop() + '`' : '') + (w.asp !== 'look' ? ', clip `' + w.asp.slice(5) + '`' : '') + ')' + (w.reasons && w.reasons.length ? ': ' + w.reasons.join(', ') : '') + (w.note ? '. "' + w.note.replace(/\s+/g, ' ').trim() + '"' : '') + (w.changed ? ' (changed, waiting for his look)' : '') + (w.gone ? ' (file no longer there)' : '') + ' ' + new Date(w.at).toISOString().slice(0, 10) + '\n'; }
  return t; }

/* ---------------------------------------------------------------- the deck picker */
function aspectsOf(cat) { const L = ITEMS.filter(i => i.cat === cat), n = {}; const nl = L.filter(lookable).length; if (nl) n.look = nl; for (const i of L) for (const c in i.clips) n['clip:' + c] = (n['clip:' + c] || 0) + 1;
  return Object.keys(n).sort((a, b) => (a === 'look' ? -1 : b === 'look' ? 1 : 0) || ((ORDER.indexOf(a.slice(5)) + 1 || 99) - (ORDER.indexOf(b.slice(5)) + 1 || 99)) || n[b] - n[a] || a.localeCompare(b)).map(a => [a, n[a]]); }
const lookable = i => !(i.cat === 'fighters' && !i.tris);   // a clips-only fighter file has no look of its own (the test body wears it)
const inDeck = (cat, a, group) => ITEMS.filter(i => i.cat === cat && (!group || i.group === group || i.group.startsWith(group + '/')) && (a === 'look' ? lookable(i) : a.slice(5) in i.clips));
function counts(cat, a, group) { const L = inDeck(cat, a, group); let n = 0, w = 0; for (const i of L) { const s = stateOf(i, a); if (s === 'new' || s === 'changed') n++; else if (s === 'work') w++; } return {all: L.length, todo: n, work: w}; }
function catTodo(cat) { let n = 0; for (const i of ITEMS) if (i.cat === cat) { if (lookable(i) && needs(i, 'look')) n++; for (const c in i.clips) if (needs(i, 'clip:' + c)) n++; } return n; }
const HOW = '<p>Close this window and double-click <b>Asset Review 3D.bat</b> in your game folder (beside Update V3.bat). It lists the models first, then opens this page with the right to read them from disk.</p><p>No <b>Asset Review 3D.bat</b> there? Run <b>Update V3.bat</b> once more: the first update after this tool came out could not fetch it yet.</p>';
let canRead = true;   // false = opened without the .bat: the browser may not read the models from disk
function drawPick() { const P = $('pick'); if (!MAN) { P.innerHTML = '<h2>Open it with Asset Review 3D.bat</h2>' + HOW; return; }
  if (!canRead) { P.innerHTML = '<h2>Open it with Asset Review 3D.bat</h2><p>This window was opened another way, so it cannot read the 3D models (the browser blocks it).</p>' + HOW; return; }
  if (!CAT[SETS.cat]) SETS.cat = CATS[0].id; const A = aspectsOf(SETS.cat); if (!A.some(a => a[0] === SETS.asp)) SETS.asp = A.length ? A[0][0] : 'look';
  const groups = [...new Set(ITEMS.filter(i => i.cat === SETS.cat).map(i => i.group.split('/')[0]).filter(Boolean))].sort(); if (SETS.group && !groups.includes(SETS.group)) SETS.group = '';
  const c = counts(SETS.cat, SETS.asp, SETS.group), deckN = SETS.filter === 'todo' ? c.todo : SETS.filter === 'work' ? c.work : c.all;
  let h = '<h2>Pick a deck</h2><p>One kind of model, one thing to judge. You get what is new or changed since you last judged it.</p><div class="cats">';
  for (const k of CATS) { const n = catTodo(k.id), all = ITEMS.filter(i => i.cat === k.id).length; if (!all) continue; h += '<button type="button" class="cat" data-cat="' + k.id + '" aria-pressed="' + (k.id === SETS.cat) + '"><span class="ico">' + k.ico + '</span><b>' + k.name + '</b><small>' + all + ' models, ' + k.note + '</small><span class="n' + (n ? '' : ' done') + '">' + (n ? n + ' to judge' : 'All judged ✓') + '</span></button>'; }
  h += '</div><div class="step"><h3>What to judge</h3><div class="asps">';
  const show = A.slice(0, 40); for (const [a, n] of show) { const t = counts(SETS.cat, a, SETS.group).todo; h += '<button type="button" data-asp="' + esc(a) + '" aria-pressed="' + (a === SETS.asp) + '" title="' + n + ' models have it">' + esc(aspName(a)) + '<i class="' + (t ? '' : 'done') + '">' + (t || '✓') + '</i></button>'; }
  if (A.length > show.length) h += '<select id="moreAsp" aria-label="More moves"><option value="">' + (A.length - show.length) + ' more moves…</option>' + A.slice(show.length).map(([a, n]) => '<option value="' + esc(a) + '"' + (a === SETS.asp ? ' selected' : '') + '>' + esc(aspName(a)) + ' (' + n + ')</option>').join('') + '</select>';
  h += '</div></div><div class="opts">' + (groups.length > 1 ? '<label>Only <select id="grp"><option value="">every folder</option>' + groups.map(g => '<option' + (g === SETS.group ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select></label>' : '') +
    '<label>Deal <select id="flt"><option value="todo"' + (SETS.filter === 'todo' ? ' selected' : '') + '>new + changed (' + c.todo + ')</option><option value="work"' + (SETS.filter === 'work' ? ' selected' : '') + '>still Needs work (' + c.work + ')</option><option value="all"' + (SETS.filter === 'all' ? ' selected' : '') + '>everything (' + c.all + ')</option></select></label>' +
    '<label>Round of <select id="size">' + [10, 15, 25, 50, 0].map(n => '<option value="' + n + '"' + (n === SETS.size ? ' selected' : '') + '>' + (n || 'all') + '</option>').join('') + '</select></label>' +
    '<label title="The verdict buttons wait until you have watched the move once (or the model turned a little)"><input type="checkbox" id="gate"' + (SETS.gate ? ' checked' : '') + '> Look before judging</label></div>' +
    (deckN ? '<button type="button" class="primary deal" id="deal">Deal ' + Math.min(deckN, SETS.size || deckN) + ' cards</button>' : '<p class="empty">Nothing to deal here: ' + (SETS.filter === 'todo' ? 'everything is judged and nothing changed since. Pick “everything” to look again.' : 'no card matches.') + '</p>') +
    '<p class="note">Keys in the game: → / D Good, ← / A Needs work (1-8 pick what is wrong, Enter done), ↑ / W Love it, ↓ / S Skip, Z undo, Q slow-mo, Space pause, Esc back here. Drag the model to turn it, wheel to zoom.</p>';
  P.innerHTML = h; }
$('pick').addEventListener('click', e => { const c = e.target.closest('[data-cat]'), a = e.target.closest('[data-asp]');
  if (c) { SETS.cat = c.dataset.cat; SETS.asp = ''; SETS.group = ''; keepSets(); drawPick(); } else if (a) { SETS.asp = a.dataset.asp; keepSets(); drawPick(); } else if (e.target.id === 'deal') deal(); });
$('pick').addEventListener('change', e => { const t = e.target; if (t.id === 'moreAsp' && t.value) SETS.asp = t.value; else if (t.id === 'grp') SETS.group = t.value; else if (t.id === 'flt') SETS.filter = t.value; else if (t.id === 'size') SETS.size = +t.value; else if (t.id === 'gate') SETS.gate = t.checked; else return; keepSets(); drawPick(); });
function openPick() { $('end').hidden = true; $('pick').hidden = false; S.cur = null; drawPick(); drawSide(); }
$('decks').onclick = openPick;

function deal(firstPath) { const a = SETS.asp, L = inDeck(SETS.cat, a, SETS.group).filter(i => idOf(i) === firstPath || (SETS.filter === 'all' ? true : SETS.filter === 'work' ? stateOf(i, a) === 'work' : needs(i, a)));
  // changed ones first (things you asked to be fixed), then new ones, the rest by name
  const rank = i => idOf(i) === firstPath ? -1 : stateOf(i, a) === 'changed' ? 0 : stateOf(i, a) === 'new' ? 1 : 2;
  L.sort((x, y) => rank(x) - rank(y) || x.group.localeCompare(y.group) || nameOf(x).localeCompare(nameOf(y)));
  S.deck = (SETS.size ? L.slice(0, SETS.size) : L).map(it => ({it, a, res: null})); S.at = 0; S.undo = []; S.combo = 0;
  S.round = {pts: 0, t0: Date.now(), best: 0};
  if (!S.deck.length) { status('Nothing to deal.', true); return; }
  status(''); $('pick').hidden = true; $('end').hidden = true; $('deckName').innerHTML = esc(CAT[SETS.cat].name) + ' · ' + esc(aspName(a)) + '<small>' + S.deck.length + ' cards' + (SETS.group ? ' from ' + esc(SETS.group) : '') + '</small>'; drawScore(); show(); }

/* ---------------------------------------------------------------- 3D */
const cvs = $('view'), renderer = new THREE.WebGLRenderer({canvas: cvs, antialias: true, alpha: true}); renderer.setClearColor(0, 0); renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.outputEncoding = THREE.sRGBEncoding;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, .02, 5000);
scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x4a4252, 1.0)); const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(-4, 9, 6); scene.add(sun); const rim = new THREE.DirectionalLight(0x9fb8ff, .45); rim.position.set(5, 4, -7); scene.add(rim);
const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({color: 0x1b2440})); floor.rotation.x = -Math.PI / 2; floor.position.y = -.002; scene.add(floor);
const grid = new THREE.GridHelper(2, 20, 0x3d4b72, 0x2a3558); scene.add(grid);
const man = new THREE.Group(); { const m = new THREE.MeshLambertMaterial({color: 0x6a8cff, transparent: true, opacity: .55}), add = (g, x, y) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, 0); man.add(o); };
  add(new THREE.SphereGeometry(.13, 16, 12), 0, 1.67); add(new THREE.CylinderGeometry(.21, .15, .62, 12), 0, 1.19); add(new THREE.CylinderGeometry(.16, .16, .16, 12), 0, .85);
  for (const x of [-.1, .1]) add(new THREE.CylinderGeometry(.085, .055, .82, 10), x, .41); for (const x of [-.27, .27]) add(new THREE.CylinderGeometry(.05, .04, .66, 8), x, 1.14); scene.add(man); }
const holder = new THREE.Group(); scene.add(holder);
function resize() { const r = cvs.getBoundingClientRect(); if (!r.width) return; renderer.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); } new ResizeObserver(resize).observe(cvs);
const V = {yaw: .5, pitch: .18, d: 4, t: new THREE.Vector3(), size: 1}; let drag = null;
cvs.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY}; cvs.setPointerCapture(e.pointerId); cvs.style.cursor = 'grabbing'; });
cvs.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; V.yaw -= dx * .008; V.pitch = clamp(V.pitch + dy * .008, -.3, 1.45); if (Math.abs(dx) > 2) setSpin(false); });
const up = () => { drag = null; cvs.style.cursor = ''; }; cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
cvs.addEventListener('wheel', e => { e.preventDefault(); V.d = clamp(V.d * Math.exp(clamp(e.deltaY, -200, 200) * .0012), V.size * .3, V.size * 12); }, {passive: false});

/* files: the page reads them from disk (the .bat allows it); the linked folder is the fallback for characters/ */
function xhr(url) { return new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = () => x.response && x.response.byteLength ? ok(x.response) : no(new Error('not readable')); x.onerror = () => no(new Error('not readable')); x.send(); }); }
async function bytes(path) { try { return await xhr('../../' + path); } catch (e) {
  if (S.dir && path.startsWith('characters/')) { const p = path.slice(11).split('/'); let h = S.dir; for (let i = 0; i < p.length - 1; i++) h = await h.getDirectoryHandle(p[i]); return (await (await h.getFileHandle(p[p.length - 1])).getFile()).arrayBuffer(); }
  throw new Error('cannot read ' + path + (location.protocol === 'file:' ? ' (open it with Asset Review 3D.bat, or link the characters folder)' : '')); } }
const loader = new THREE.GLTFLoader(), BUF = new Map();
function buf(path) { if (!BUF.has(path)) { BUF.set(path, bytes(path)); if (BUF.size > 6) BUF.delete(BUF.keys().next().value); } return BUF.get(path); }
const parse = ab => new Promise((ok, no) => loader.parse(ab, '', ok, no));
const BODY = 'characters/ual_swordsman/ual_swordsman.glb';   // the test body every fighter's clips were made on (RIG_SPEC section 8)
function hasMesh(root) { let m = false; root.traverse(o => { if (o.isMesh) m = true; }); return m; }
function free(root) { root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) for (const m of [].concat(o.material)) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); } }); }

/* the box of what is drawn, skinning included (three's own box ignores the bones) */
function boxOf(root) { root.updateMatrixWorld(true); const b = new THREE.Box3(), v = new THREE.Vector3();
  root.traverse(o => { if (!o.isMesh || !o.visible || !o.geometry.attributes.position) return; const P = o.geometry.attributes.position, st = Math.max(1, Math.floor(P.count / 2500));
    for (let i = 0; i < P.count; i += st) { v.fromBufferAttribute(P, i); if (o.isSkinnedMesh) o.boneTransform(i, v); v.applyMatrix4(o.matrixWorld); b.expandByPoint(v); } });
  if (b.isEmpty()) root.traverse(o => { if (o.isBone) b.expandByPoint(o.getWorldPosition(v)); });
  return b; }

let SHOW = null;   // {root, mixer, action, clip, hips, base}
async function build(card) { const it = card.it, a = card.a, clipName = a === 'look' ? null : a.slice(5);
  const g = await parse((await buf(it.path)).slice(0)); let root = g.scene, clips = g.animations, skel = false, worn = false;
  if (it.node != null) {   // one prop of a kit: only that root node (the loader keeps the scene's node order)
    const kids = g.scene.children.slice(), one = kids.find((o, i) => i === it.node && (!it.node_name || o.name === it.node_name)) || kids.find(o => o.name === it.node_name) || kids[it.node];
    for (const o of kids) if (o !== one) { g.scene.remove(o); free(o); } }
  if (it.cat === 'wardrobe' && it.body) {   // clothes are shown worn: they are fitted to their wardrobe body, in its own space
    try { const b = await parse((await buf('characters/bases/wardrobe/_body/' + it.body + '.glb')).slice(0)); const two = new THREE.Group(); two.add(b.scene, g.scene); root = two; worn = true; } catch (e) { console.warn('wardrobe body', e); } }
  if (!hasMesh(root) && typeof rtClips === 'function') {   // a fighter's clips file: skeleton + clips only -> the test body wears them
    const b = await parse((await buf(BODY)).slice(0)); const C = rtClips(g.animations, g.scene, b.scene); clips = Object.values(C); root = b.scene; skel = true; free(g.scene); }
  const k = kindOf(it), wrap = new THREE.Group(), inner = new THREE.Group(); inner.add(root); wrap.add(inner);
  const mixer = new THREE.AnimationMixer(root); let action = null, clip = null;
  const pick = clipName ? clips.find(c => c.name === clipName) : clips.find(c => /^idle$/i.test(c.name)) || null;
  if (pick) { clip = pick; action = mixer.clipAction(pick); action.setLoop(clipName === 'dead' || /death|die/i.test(clipName || '') ? THREE.LoopOnce : THREE.LoopRepeat); action.clampWhenFinished = true; action.play(); mixer.update(0); }
  root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (o.material) for (const m of [].concat(o.material)) { if (m.map) m.map.encoding = THREE.sRGBEncoding; m.needsUpdate = true; } } });
  let bx;
  if (k && k.base && !it.path.startsWith('characters/')) {   // creatures stand exactly as the game stands them (creatures3d.js buildBody): its own height, middle, facing
    // (a copy edited in Rig Forge, characters/monsters/, is already in metres with its feet on the floor: placed like the rest)
    const sc = k.size / k.base; root.position.set(-k.cx, -k.y0, -k.cz); inner.scale.setScalar(sc); inner.rotation.y = (k.yaw || 0) * Math.PI / 180;
    const w = Math.max(.2, k.size * (k.r || .5)); bx = new THREE.Box3(new THREE.Vector3(-w, (k.hover || 0), -w), new THREE.Vector3(w, k.size + (k.hover || 0), w)); wrap.position.y = k.hover || 0;
  } else {   // the rest keep their own units (metres): stood on the floor, in the middle
    let b = boxOf(wrap); const b3 = new THREE.Box3().setFromObject(wrap), hb = b.max.y - b.min.y, h3 = b3.max.y - b3.min.y;
    if (!b3.isEmpty() && (!(hb > 0) || hb > h3 * 20 || hb < h3 / 20)) b = b3;   // a skin whose bones say nonsense: the mesh's own box
    const ib = worn ? boxOf(g.scene) : null;   // worn clothes: the camera looks at the piece, the body around it
    const c = b.getCenter(new THREE.Vector3()), off = new THREE.Vector3(-c.x, -b.min.y, -c.z); root.position.copy(off); bx = (ib && !ib.isEmpty() ? ib : b).clone().translate(off); }
  let hips = null; root.traverse(o => { if (!hips && o.isBone && /hips|pelvis/i.test(o.name)) hips = o; });
  return {root: wrap, mixer, action, clip, hips, box: bx, skel, worn, clips: clips.map(c => c.name)}; }
function frame(b) { const s = b.getSize(new THREE.Vector3()), size = Math.max(s.x, s.y, s.z, .05); V.size = size; b.getCenter(V.t); V.t.y = b.min.y + s.y * .48; V.d = Math.max(size * 2.1 + .2, SHOW && SHOW.worn ? .5 : 0); V.yaw = SHOW && SHOW.worn ? 0 : .5; V.pitch = .16;
  const fr = Math.max(size * 1.6, 2.4); floor.scale.setScalar(fr); grid.scale.setScalar(fr); cam.near = Math.max(.01, size / 200); cam.far = size * 60 + 50; cam.updateProjectionMatrix();
  man.position.set(-(Math.max(s.x, s.z) / 2 + .55), 0, 0); manShow(); }
const manShow = () => { man.visible = S.man && CAT[SETS.cat].man && !!SHOW && !SHOW.worn && SHOW.box.max.y > .6; };   // a person beside it, for size (not for small parts or worn clothes)

let token = 0;
async function show() { const card = S.deck[S.at]; if (!card) return; S.cur = card; const my = ++token; drawSide(); drawPips(); drawBadges();
  $('loading').hidden = false; $('loading').textContent = 'Loading ' + nameOf(card.it) + '…'; S.look0 = 0;
  let B = null; try { B = await build(card); } catch (e) { if (my !== token) return; $('loading').textContent = 'Could not open ' + card.it.path + ': ' + e.message; status(e.message, true); S.look0 = performance.now(); S.lookNeed = 0; return; }
  if (my !== token) { free(B.root); return; }
  if (SHOW) { holder.remove(SHOW.root); free(SHOW.root); } SHOW = B; holder.add(B.root); flyT = 0; holder.position.set(0, 0, 0); holder.rotation.set(0, 0, 0); frame(B.box); $('loading').hidden = true;   // flyT = 0: the last card's fly-off ends here
  setSpin(card.a === 'look' && !B.worn); S.look0 = performance.now(); S.lookNeed = !SETS.gate ? 0 : B.clip ? clamp(B.clip.duration * 1000, 700, 3200) : 1300; drawSide();
  // the next card is read in the meantime
  const n = S.deck[S.at + 1]; if (n) buf(n.it.path).catch(() => {}); }
const clock = new THREE.Clock(); let flyT = 0, flyDir = 0;
function loop() { requestAnimationFrame(loop); const dt = Math.min(.05, clock.getDelta());
  if (SHOW) { if (!S.pause) SHOW.mixer.update(dt * (S.slow ? .25 : 1));
    // a move that travels: the camera keeps up with the hips
    if (SHOW.hips && SHOW.clip && S.cur && S.cur.a !== 'look') { const p = SHOW.hips.getWorldPosition(new THREE.Vector3()); V.t.x += (p.x - V.t.x) * Math.min(1, dt * 4); V.t.z += (p.z - V.t.z) * Math.min(1, dt * 4); } }
  if (S.spin && !drag) holder.rotation.y += dt * .5;
  if (flyT > 0) { flyT = Math.max(0, flyT - dt * 4); holder.position.x = flyDir * (1 - flyT) * V.size * 3; holder.rotation.z = -flyDir * (1 - flyT) * .5; }
  const cp = Math.cos(V.pitch); cam.position.set(V.t.x + Math.sin(V.yaw) * cp * V.d, V.t.y + Math.sin(V.pitch) * V.d, V.t.z + Math.cos(V.yaw) * cp * V.d); cam.lookAt(V.t);
  // the look meter on the verdict buttons
  const k = !S.cur || !S.look0 ? 0 : S.lookNeed ? clamp((performance.now() - S.look0) / S.lookNeed, 0, 1) : 1;
  for (const id of ['vWork', 'vGood', 'vLove']) { const b = $(id); b.querySelector('.fill').style.width = (k * 100) + '%'; b.classList.toggle('wait', k < 1); }
  renderer.render(scene, cam); confettiStep(dt); }

/* ---------------------------------------------------------------- the side panel */
function drawSide() { const card = S.cur, P = $('side');
  if (!card) { const W = Object.values(DATA.verdicts).filter(r => r.v === 'work').length, n = Object.values(DATA.verdicts).filter(r => r.v !== 'none').length;
    P.innerHTML = '<div class="sec"><h3>How it works</h3><p class="note">Pick a category and one thing to judge, then go through the cards. Each verdict is kept with the model\'s fingerprint, so a model only comes back when it changes. Your Needs work cards become a to-do list for Claude.</p></div>' +
      '<div class="sec"><h3>So far</h3><div class="kv"><span>Judged</span><span>' + n + '</span><span>Needs work</span><span>' + W + '</span><span>Rounds</span><span>' + (DATA.player.rounds || 0) + '</span><span>Best round</span><span>' + (DATA.player.best || 0) + ' points</span></div>' +
      '<div class="chips"><button type="button" id="copyTodo">Copy the to-do list</button></div><p class="note">' + (S.dir ? 'Saved in characters/review/review3d.json; the to-do list is characters/review/review_todo.md.' : 'Link the characters folder to save the verdicts and the to-do list there (this browser keeps them meanwhile).') + '</p></div>' +
      (MAN ? '<div class="sec"><h3>Model list</h3><p class="note">' + ITEMS.length + ' models, listed ' + new Date(MAN.made * 1000).toLocaleString() + '. Asset Review 3D.bat lists them again every time it opens.</p></div>' : '');
    return; }
  const it = card.it, a = card.a, k = kindOf(it), r0 = DATA.verdicts[keyOf(it, a)], r = r0 && r0.v !== 'none' ? r0 : null, st = stateOf(it, a), why = a === 'look' ? LOOK_WHY : MOVE_WHY;
  let h = '<div class="sec"><h3>' + esc(CAT[it.cat].name) + ' · ' + esc(aspName(a)) + ' · card ' + (S.at + 1) + ' of ' + S.deck.length + '</h3><h2>' + esc(nameOf(it)) + '</h2>' + (it.thumb ? '<img class="thumb" alt="" src="../../' + esc(it.thumb) + '">' : '') +
    '<div class="kv"><span>File</span><span><code>' + esc(it.path) + '</code></span>' + (it.group ? '<span>Folder</span><span>' + esc(it.group) + '</span>' : '') + '<span>Triangles</span><span>' + (it.tris ? it.tris.toLocaleString('en') : SHOW && SHOW.skel ? 'moves only (worn by the test body)' : '0') + '</span><span>Size</span><span>' + (it.bytes / 1048576).toFixed(it.bytes > 1048576 ? 1 : 2) + ' MB</span>' +
    (k ? '<span>In game</span><span>' + (k.size || '?') + ' m tall' + (k.role ? ', ' + esc(k.role) : '') + (k.themes ? ', ' + esc(k.themes.join(' ')) : '') + '</span>' : '') +
    (weaponOf(it) ? '<span>Weapon</span><span>' + esc(weaponOf(it).kind + ', ' + weaponOf(it).hands + '-handed') + '</span><span>Grip</span><span>' + esc(weaponOf(it).note || '') + '</span>' : '') +
    (it.body ? '<span>Made for</span><span>' + esc(it.body) + ' body</span>' : '') + ((k && k.credit) || it.credit ? '<span>Credit</span><span>' + esc(k && k.credit ? k.credit.author + ', ' + k.credit.licence : it.credit) + '</span>' : '') + '</div>' +
    (SHOW && SHOW.clips.length && S.cur === card && it.node == null ? '<div class="clips" title="Its moves: click one to watch it (the verdict stays on ' + esc(aspName(a)) + ')">' + SHOW.clips.map(c => '<button type="button" data-clip="' + esc(c) + '"' + (SHOW.clip && SHOW.clip.name === c ? ' aria-pressed="true"' : '') + '>' + esc(c) + '</button>').join('') + '</div>' : '') + '</div>';
  if (r && st === 'changed') h += '<div class="sec"><h3>Changed since you judged it</h3><p class="note">You said <b>' + verdictName(r.v) + '</b> on ' + new Date(r.at).toLocaleDateString() + (r.reasons && r.reasons.length ? ': ' + esc(r.reasons.join(', ')) : '') + (r.note ? '. “' + esc(r.note) + '”' : '') + '. Is it right now?</p></div>';
  else if (r) h += '<div class="sec"><h3>Your verdict</h3><p class="note"><b>' + verdictName(r.v) + '</b> on ' + new Date(r.at).toLocaleDateString() + (r.reasons && r.reasons.length ? ': ' + esc(r.reasons.join(', ')) : '') + (r.note ? '. “' + esc(r.note) + '”' : '') + '</p></div>';
  if (S.work) h += '<div class="sec"><div class="work"><h3>What needs work?</h3><div class="chips" id="why">' + why.map((w, i) => '<button type="button" data-why="' + i + '" aria-pressed="' + S.work.reasons.includes(w) + '"><kbd>' + (i + 1) + '</kbd>' + esc(w) + '</button>').join('') + '</div>' +
    '<textarea id="note" placeholder="What should change? (optional, +5 points: Claude reads it)">' + esc(S.work.note) + '</textarea><div class="row"><button type="button" id="workNo">Cancel (Esc)</button><button type="button" class="primary" id="workOk">Needs work (Enter)</button></div></div></div>';
  h += '<div class="sec"><h3>Keys</h3><div class="keys"><b>→ D</b><span>Good</span><b>← A</b><span>Needs work, then 1-8 + Enter</span><b>↑ W</b><span>Love it</span><b>↓ S</b><span>Skip (back of the deck)</span><b>Z</b><span>Undo the last card</span><b>Q / Space</b><span>Slow-mo / pause</span><b>Esc</b><span>Decks</span></div></div>';
  P.innerHTML = h; if (S.work) { const n = $('note'); n.oninput = () => { S.work.note = n.value; }; } }
const verdictName = v => ({good: 'Good', love: 'Love it', work: 'Needs work'}[v] || v);
$('side').addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'copyTodo') { navigator.clipboard.writeText(todoText()).then(() => toast('To-do list copied: paste it to Claude.'), () => toast('Could not copy.')); }
  else if (t.dataset.why != null) toggleWhy(+t.dataset.why); else if (t.id === 'workOk') commitWork(); else if (t.id === 'workNo') { S.work = null; drawSide(); }
  else if (t.dataset.clip && SHOW) playClip(t.dataset.clip); });
function playClip(name) { if (!SHOW) return; const card = S.cur; build({it: card.it, a: 'clip:' + name}).then(B => { if (S.cur !== card) { free(B.root); return; } holder.remove(SHOW.root); free(SHOW.root); SHOW = B; holder.add(B.root); drawSide(); }).catch(e => status(e.message, true)); }
function drawBadges() { const card = S.cur; if (!card) { $('badges').innerHTML = ''; return; } const st = stateOf(card.it, card.a), r = DATA.verdicts[keyOf(card.it, card.a)], k = kindOf(card.it); let h = '';
  if (st === 'new') h += '<span class="badge new">New: never judged</span>'; else if (st === 'changed') h += '<span class="badge changed">Changed since your ' + verdictName(r.v) + '</span>';
  if (st === 'changed' && r && (r.note || (r.reasons || []).length)) h += '<span class="badge was">You said: ' + esc([(r.reasons || []).join(', '), r.note].filter(Boolean).join('. ')) + '</span>';
  if (madeByClaude(card.it, card.a)) h += '<span class="badge claude">Move made by Claude (the model\'s own pack had none)</span>';
  if (k && card.a === 'look' && (k.lacks || []).length) h += '<span class="badge miss">Has no ' + esc(k.lacks.join(', ')) + ' move</span>';
  if (k && k.held) h += '<span class="badge miss">Its own moves may not be shared: still pose only</span>';
  $('badges').innerHTML = h; }
function drawPips() { $('pips').innerHTML = S.deck.map((c, i) => '<i class="' + (c.res || '') + (i === S.at ? ' cur' : '') + '"></i>').join(''); }

/* ---------------------------------------------------------------- verdicts */
function ready() { if (!S.cur || !S.look0) return false; if (performance.now() - S.look0 >= S.lookNeed) return true; $('verdicts').classList.remove('shake'); void $('verdicts').offsetWidth; $('verdicts').classList.add('shake'); toast('Give it a proper look first'); beep('no'); return false; }
function verdict(v) { if (!S.cur || !ready()) return; if (v === 'work') { S.work = {reasons: [], note: ''}; drawSide(); setTimeout(() => { const n = $('note'); if (n) n.blur(); }, 0); return; } judge(v, [], ''); }
function toggleWhy(i) { if (!S.work) return; const w = (S.cur.a === 'look' ? LOOK_WHY : MOVE_WHY)[i]; if (!w) return; const L = S.work.reasons, j = L.indexOf(w); if (j < 0) L.push(w); else L.splice(j, 1); beep('tick'); drawSide(); }
function commitWork() { if (!S.work) return; const n = $('note'); if (n) S.work.note = n.value; const w = S.work; S.work = null; judge('work', w.reasons, w.note.trim()); }
function judge(v, reasons, note) { const card = S.cur, it = card.it, a = card.a, key = keyOf(it, a), p0 = DATA.verdicts[key], prev = p0 && p0.v !== 'none' ? p0 : null;
  const pts = 10 + (v === 'work' && note ? 5 : 0) + (prev && prev.fp !== fpOf(it, a) ? 4 : 0);   // every verdict pays the same: points never lean the answer
  DATA.verdicts[key] = {v, fp: fpOf(it, a), reasons, note, at: Date.now(), path: it.path, id: idOf(it), cat: it.cat, asp: a, name: nameOf(it)}; if (prev) DATA.verdicts[key].was = {v: prev.v, note: prev.note || '', at: prev.at};
  S.combo++; S.round.pts += pts; S.round.best = Math.max(S.round.best, S.combo); DATA.player.xp = (DATA.player.xp || 0) + pts; S.undo.push({at: S.at, key, prev, pts, combo: S.combo - 1}); card.res = v; saved();
  stamp(v); beep(v); fly(v === 'work' ? -1 : 1); drawScore(true); drawRank(); next(); }
function skip() { if (!S.cur) return; const c = S.deck.splice(S.at, 1)[0]; c.res = null; const left = S.deck.slice(S.at).some(x => !x.res); S.deck.push(c); if (!left) { c.res = 'skip'; S.undo.push({at: S.deck.length - 1, key: null}); } stamp('skip'); beep('skip'); fly(0); if (!left) { S.at = S.deck.length; finish(); } else { drawPips(); show(); } }
function next() { S.at++; while (S.at < S.deck.length && S.deck[S.at].res) S.at++; if (S.at >= S.deck.length) { setTimeout(finish, 350); return; } setTimeout(show, 160); }
function undo() { const u = S.undo.pop(); if (!u) { toast('Nothing to undo'); return; } S.work = null; if (u.key) { DATA.verdicts[u.key] = u.prev ? Object.assign({}, u.prev, {at: Date.now()}) : {v: 'none', at: Date.now(), path: DATA.verdicts[u.key].path, asp: DATA.verdicts[u.key].asp}; S.round.pts -= u.pts; DATA.player.xp = Math.max(0, DATA.player.xp - u.pts); S.combo = u.combo; saved(); }
  const c = S.deck[u.at]; if (c) c.res = null; S.at = u.at; $('end').hidden = true; drawScore(); drawRank(); beep('tick'); show(); }
function drawScore(popIt) { $('pts').textContent = S.round ? S.round.pts : 0; $('multi').textContent = S.combo > 1 ? S.combo + ' in a row' : ''; if (popIt) { const s = $('score'); s.classList.remove('pop'); void s.offsetWidth; s.classList.add('pop'); }
  const c = $('combo'); if (popIt && S.combo % 10 === 0) { c.textContent = S.combo + ' in a row!'; c.classList.add('on'); setTimeout(() => c.classList.remove('on'), 1100); } }
function drawRank() { const xp = DATA.player.xp || 0; let i = 0; while (i + 1 < RANKS.length && xp >= RANKS[i + 1][0]) i++; const a = RANKS[i][0], b = RANKS[i + 1] ? RANKS[i + 1][0] : a + 1;
  if (drawRank.last != null && i > drawRank.last) { toast('Rank up: ' + RANKS[i][1] + '!'); beep('rank'); confetti(80); } drawRank.last = i;
  $('rankName').textContent = RANKS[i][1]; $('xpFill').style.width = (RANKS[i + 1] ? (xp - a) / (b - a) * 100 : 100) + '%'; $('xpText').textContent = xp.toLocaleString('en') + ' XP'; }
function stamp(v) { const e = $('stampEl'), T = {good: ['Good', 'var(--ok)'], love: ['Love it', 'var(--love)'], work: ['Needs work', 'var(--warn)'], skip: ['Later', 'var(--skip)']}[v]; e.textContent = T[0]; e.style.color = T[1]; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function fly(dir) { flyDir = dir; flyT = dir ? 1 : 0; }
let toastT = 0; function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 1600); }

function finish() { const R = S.round, L = S.deck.filter(c => c.res && c.res !== 'skip'), n = v => S.deck.filter(c => c.res === v).length, secs = Math.round((Date.now() - R.t0) / 1000);
  DATA.player.rounds = (DATA.player.rounds || 0) + 1; const best = R.pts > (DATA.player.best || 0); if (best) DATA.player.best = R.pts; saved();
  const W = S.deck.filter(c => c.res === 'work'), left = counts(SETS.cat, SETS.asp, SETS.group).todo;
  $('end').innerHTML = '<div class="box"><h2>' + (L.length ? 'Round clear!' : 'Round over') + '</h2><p class="note">' + L.length + ' judged in ' + Math.floor(secs / 60) + ' min ' + (secs % 60) + ' s · ' + R.pts + ' points' + (best ? ' · <b style="color:var(--love)">new best round</b>' : '') + ' · longest run ' + R.best + '</p>' +
    '<div class="tally"><div><b style="color:var(--ok)">' + n('good') + '</b>Good</div><div><b style="color:var(--love)">' + n('love') + '</b>Love it</div><div><b style="color:var(--warn)">' + n('work') + '</b>Needs work</div><div><b style="color:var(--skip)">' + n('skip') + '</b>Skipped</div></div>' +
    (W.length ? '<div><h3 style="margin:0 0 6px;font:600 13px var(--body);color:var(--muted)">Needs work</h3><ul>' + W.map(c => { const r = DATA.verdicts[keyOf(c.it, c.a)] || {}; return '<li><b>' + esc(nameOf(c.it)) + '</b>' + (r.reasons && r.reasons.length ? ': ' + esc(r.reasons.join(', ')) : '') + (r.note ? '. “' + esc(r.note) + '”' : '') + '</li>'; }).join('') + '</ul></div>' : '') +
    '<p class="note">' + (left ? left + ' more to judge in ' + esc(CAT[SETS.cat].name) + ' · ' + esc(aspName(SETS.asp)) + '.' : 'Every ' + esc(aspName(SETS.asp)) + ' in ' + esc(CAT[SETS.cat].name) + ' is judged.') + '</p>' +
    '<div class="row">' + (left ? '<button type="button" class="primary" id="again">Next round (' + Math.min(left, SETS.size || left) + ')</button>' : '') + '<button type="button" id="toDecks">Other decks</button>' + (W.length ? '<button type="button" id="copyTodo2">Copy the to-do list</button>' : '') + '<button type="button" id="undoEnd">Undo the last card (Z)</button></div></div>';
  $('end').hidden = false; S.cur = null; drawSide(); confetti(L.length ? 160 : 0); beep('end'); }
$('end').addEventListener('click', e => { const id = e.target.id; if (id === 'again') { SETS.filter = 'todo'; deal(); } else if (id === 'toDecks') openPick(); else if (id === 'undoEnd') undo(); else if (id === 'copyTodo2') navigator.clipboard.writeText(todoText()).then(() => toast('To-do list copied: paste it to Claude.'), () => toast('Could not copy.')); });

/* ---------------------------------------------------------------- buttons, keys */
$('vWork').onclick = () => verdict('work'); $('vGood').onclick = () => verdict('good'); $('vLove').onclick = () => verdict('love'); $('vSkip').onclick = skip;
function setSpin(v) { S.spin = v; $('tSpin').setAttribute('aria-pressed', v); }
$('tSlow').onclick = () => { S.slow = !S.slow; $('tSlow').setAttribute('aria-pressed', S.slow); }; $('tPause').onclick = () => { S.pause = !S.pause; $('tPause').setAttribute('aria-pressed', S.pause); };
$('tSpin').onclick = () => setSpin(!S.spin); $('tMan').onclick = () => { S.man = !S.man; $('tMan').setAttribute('aria-pressed', S.man); manShow(); }; $('tFrame').onclick = () => { if (SHOW) frame(SHOW.box); };
$('mute').onclick = () => { SETS.mute = !SETS.mute; keepSets(); drawMute(); }; const drawMute = () => { $('mute').textContent = SETS.mute ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', SETS.mute); };
addEventListener('keydown', e => { const t = e.target, typing = t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'checkbox'));
  if (S.work) { if (e.key === 'Escape') { e.preventDefault(); S.work = null; drawSide(); return; } if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitWork(); return; } if (typing) return; if (/^[1-8]$/.test(e.key)) { e.preventDefault(); toggleWhy(+e.key - 1); return; } if (e.key === 'n' || e.key === 'N') { e.preventDefault(); const n = $('note'); if (n) n.focus(); return; } return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { if ($('pick').hidden) { e.preventDefault(); openPick(); } return; }
  if (!$('pick').hidden) { if (e.key === 'Enter' && $('deal')) { e.preventDefault(); deal(); } return; }
  if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace') { e.preventDefault(); undo(); return; }
  if (!$('end').hidden) { if (e.key === 'Enter' && $('again')) { e.preventDefault(); $('again').click(); } return; }
  const k = e.key.toLowerCase(), A = {arrowright: 'good', d: 'good', arrowleft: 'work', a: 'work', arrowup: 'love', w: 'love'};
  if (A[k]) { e.preventDefault(); verdict(A[k]); } else if (k === 'arrowdown' || k === 's') { e.preventDefault(); skip(); }
  else if (k === 'q') $('tSlow').click(); else if (k === ' ') { e.preventDefault(); $('tPause').click(); } else if (k === 'r') $('tSpin').click(); else if (k === 'h') $('tMan').click(); else if (k === 'f') $('tFrame').click(); });

/* ---------------------------------------------------------------- sound (made here, no files) */
let AC = null;
function beep(kind) { if (SETS.mute) return; try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; } const T = {good: [[660, .07], [880, .09]], love: [[660, .06], [880, .06], [1175, .12]], work: [[330, .08], [262, .12]], skip: [[440, .06]], tick: [[1200, .03]], no: [[180, .12]], end: [[523, .1], [659, .1], [784, .1], [1047, .22]], rank: [[784, .08], [988, .08], [1175, .08], [1568, .25]]}[kind]; if (!T) return;
  let t = AC.currentTime; for (const [f, d] of T) { const o = AC.createOscillator(), g = AC.createGain(); o.type = kind === 'no' ? 'sawtooth' : 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.12, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + .02); t += d * .85; } }

/* ---------------------------------------------------------------- confetti */
const CF = $('confetti'), cx = CF.getContext('2d'), BITS = [];
function confetti(n) { const r = CF.getBoundingClientRect(); CF.width = r.width; CF.height = r.height; const C = ['#5fd39a', '#ffc857', '#8aa6ff', '#ff9a6b', '#d9bfff'];
  for (let i = 0; i < n; i++) BITS.push({x: r.width * (.3 + Math.random() * .4), y: r.height * .45, vx: (Math.random() - .5) * 700, vy: -300 - Math.random() * 600, r: Math.random() * 6, s: 4 + Math.random() * 5, c: C[i % C.length], t: 0}); }
function confettiStep(dt) { if (!BITS.length) return; cx.clearRect(0, 0, CF.width, CF.height); for (let i = BITS.length - 1; i >= 0; i--) { const b = BITS[i]; b.t += dt; b.vy += 900 * dt; b.vx *= .99; b.x += b.vx * dt; b.y += b.vy * dt; b.r += dt * 8; if (b.y > CF.height + 20 || b.t > 4) { BITS.splice(i, 1); continue; } cx.save(); cx.translate(b.x, b.y); cx.rotate(b.r); cx.fillStyle = b.c; cx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); cx.restore(); } if (!BITS.length) cx.clearRect(0, 0, CF.width, CF.height); }

/* ---------------------------------------------------------------- start */
PBEditIn.mount({self: 'assetreview', at: document.querySelector('.bar h1'), status, dirty: () => false, save: async () => true,
  context: () => { const c = S.cur; if (!c) return {}; const p = c.it.path, a = c.a === 'look' ? '' : c.a.slice(5);
    if (c.it.cat === 'fighters') return {char: p.split('/')[1], file: p.slice(11), action: a}; if (p.startsWith('characters/bases/')) return {base: p.slice(11), file: p.slice(11)}; return p.startsWith('characters/') ? {file: p.slice(11), action: a} : {}; }});
drawMute(); drawRank(); resize(); loop();
// opened from disk without the .bat (another studio's Edit in, a double-click on the page): the models cannot be read
if (location.protocol === 'file:') xhr('../js/editin.js').catch(() => { canRead = false; status('Open it with Asset Review 3D.bat (see the middle).', true); openPick(); });
(() => { const want = PBEditIn.take('file') || PBEditIn.take('base'), act = PBEditIn.take('action'), it = want && ITEMS.find(i => i.path === 'characters/' + want);
  if (it) { SETS.cat = it.cat; SETS.asp = act && act in it.clips ? 'clip:' + act : 'look'; SETS.group = ''; deal(idOf(it)); } else openPick();
  if (!MAN) status('Open it with Asset Review 3D.bat (see the middle).', true); else if (!S.cur) status(ITEMS.length + ' models listed. Pick a deck.');
  if (window.showDirectoryPicker && window.indexedDB && !inFrame()) db('readonly', st => st.get('dir')).then(async h => { if (!h || !h.queryPermission) return; if (await h.queryPermission({mode: 'readwrite'}) === 'granted') return useFolder(h); const b = $('reconnect'); b.textContent = 'Reconnect “' + h.name + '”'; b.hidden = false; b.onclick = async () => { if (await h.requestPermission({mode: 'readwrite'}) === 'granted') useFolder(h); }; }).catch(() => {}); })();

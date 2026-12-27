'use strict';
/* Asset Studio 3D page (v3/tools/assetstudio3d.html, Daniel 2026-12-27). The engine is js/cutout3d.js; this file is the
   view, the drawing, the files and the panels. Two tabs:
   1. Cut a part: pick any model, draw a loop on it (drag along the skin or click point after point: the line follows the
      surface between them, ctPath), close it, the smaller side is the part (Pick part toggles any side or loose piece),
      Save asset -> characters/bases/cutouts/<Name>.glb + <Name>.png.
   2. Put it on a model: a saved asset on any model (fit, size, thickness, seam blend, tint, mirror), shown at once;
      Play shows the new body exactly as the game builds it (its .rig.json applied) in a game move; Save new body ->
      characters/bases/cutout_bases/<Name>.glb + the model's .rig.json + <Name>.json (what it was made of). */
const $ = id => document.getElementById(id);
const A = {dir: null, models: [], assets: [], tab: 'cut', H: 1.7, src: null, put: null, tool: 'draw'};
function status(t, warn) { const s = $('status'); s.textContent = t; s.className = warn ? 'warn' : ''; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const stem = p => String(p).split('/').pop().replace(/\.glb$/i, '');
const cleanName = s => String(s || '').replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '_').slice(0, 60);

/* ---------------------------------------------------------------- files (the same characters folder as every V3 studio) */
async function dirHandle(path, create) { let h = A.dir; for (const p of path.split('/').filter(Boolean)) h = await h.getDirectoryHandle(p, create ? {create: true} : undefined); return h; }
async function dirFile(path) { const p = path.split('/'); const h = await dirHandle(p.slice(0, -1).join('/')); return (await h.getFileHandle(p[p.length - 1])).getFile(); }
async function load(path) { if (A.dir) { try { return await (await dirFile(path)).arrayBuffer(); } catch (e) {} }
  for (const u of ['../../characters/', '../characters/']) { try { const r = await fetch(u + path, {cache: 'no-store'}); if (r.ok) return await r.arrayBuffer(); } catch (e) {} } return null; }
async function exists(path) { if (!A.dir) return false; try { await dirFile(path); return true; } catch (e) { return false; } }
async function writeFile(path, data) { const p = path.split('/'), h = await dirHandle(p.slice(0, -1).join('/'), true);
  try { await PBSafe.backupFile(h, p[p.length - 1]); } catch (e) {}
  const w = await (await h.getFileHandle(p[p.length - 1], {create: true})).createWritable(); await w.write(data); await w.close(); }
const rigPath = p => p.replace(/\.glb$/i, '.rig.json');
async function readRig(path) { try { const b = await load(rigPath(path)); if (!b) return null; const t = new TextDecoder().decode(b); return {txt: t, rig: JSON.parse(t)}; } catch (e) { return null; } }
async function listDir(path) { const out = []; if (!A.dir) return out; try { const h = await dirHandle(path); for await (const [n, e] of h.entries()) out.push([n, e.kind]); } catch (e) {} return out; }
function db(mode, fn) { return new Promise((res, rej) => { const r = indexedDB.open('pb_assetstudio3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => rej(r.error);
  r.onsuccess = () => { const d = r.result, tx = d.transaction('kv', mode), q = fn(tx.objectStore('kv')); tx.oncomplete = () => { d.close(); res(q && q.result); }; tx.onerror = () => { d.close(); rej(tx.error); }; }; }); }

/* every model: the base bodies, other bodies in bases/<x>bases/ (the ones made here too), the fighters' own models */
async function scanModels() { const L = C3D_BASES.map(b => ({file: b.file, name: b.name, grp: 'Base bodies', sex: b.sex || ''}));
  for (const [n, k] of await listDir('bases')) { if (k !== 'directory' || !/bases$/i.test(n)) continue;
    for (const [f, k2] of await listDir('bases/' + n)) { const p = 'bases/' + n + '/' + f; if (k2 === 'file' && /\.glb$/i.test(f) && !L.some(b => b.file === p)) L.push({file: p, name: f.replace(/\.glb$/i, '').replace(/_/g, ' '), grp: n === 'cutout_bases' ? 'Made in Asset Studio' : 'Other bodies', sex: ''}); } }
  for (const [n, k] of await listDir('')) { if (k !== 'directory' || /^(bases|weapons3d|scenes|planets|_backups|charstudio3d|sync|ual_swordsman)$/.test(n)) continue;
    if ((await listDir(n)).some(([f, k2]) => k2 === 'file' && f === n + '.glb')) L.push({file: n + '/' + n + '.glb', name: n, grp: 'Fighters', sex: ''}); }
  A.models = L; fillModelSel($('srcSel'), A.src && A.src.path); fillModelSel($('tgtSel'), A.put && A.put.tgt && A.put.tgt.path); fillModelSel($('traceSel'), (A.trace && A.trace.path) || localStorage.getItem('pbAssetTrace') || localStorage.getItem('pbAssetTgt')); }
function fillModelSel(sel, keep) { const groups = {}; A.models.forEach(m => (groups[m.grp] = groups[m.grp] || []).push(m)); sel.innerHTML = '';
  ['Base bodies', 'Made in Asset Studio', 'Other bodies', 'Fighters'].forEach(g => { if (!groups[g]) return; const og = document.createElement('optgroup'); og.label = g;
    groups[g].forEach(m => { const o = document.createElement('option'); o.value = m.file; o.textContent = m.name; og.appendChild(o); }); sel.appendChild(og); });
  if (keep && A.models.some(m => m.file === keep)) sel.value = keep; }
async function scanAssets() { const L = [];
  for (const [f, k] of await listDir(CT_DIR)) if (k === 'file' && /\.glb$/i.test(f)) L.push({file: CT_DIR + '/' + f, name: f.replace(/\.glb$/i, ''), png: CT_DIR + '/' + f.replace(/\.glb$/i, '.png')});
  L.sort((a, b) => a.name.localeCompare(b.name)); A.assets = L; await fillAssets(); }

/* ---------------------------------------------------------------- 3D view */
const cvs = $('view'), renderer = new THREE.WebGLRenderer({canvas: cvs, antialias: true, preserveDrawingBuffer: true});
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.outputEncoding = THREE.sRGBEncoding;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0f1c);
const cam = new THREE.PerspectiveCamera(26, 1, .01, 200), ctl = new THREE.OrbitControls(cam, cvs); ctl.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xdde4ff, 0x30242a, .5)); const key = new THREE.DirectionalLight(0xffffff, .75); cam.add(key); key.position.set(-.5, .6, 1); scene.add(cam);
const grid = new THREE.GridHelper(4, 20, 0x2b3557, 0x1e2540); scene.add(grid);
const showGroup = new THREE.Group(), lineGroup = new THREE.Group(); scene.add(showGroup, lineGroup);
function resize() { const r = cvs.getBoundingClientRect(); if (!r.width) return; renderer.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(cvs);
function frameBox(box, dir) { if (box.isEmpty()) return; const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), r = Math.max(s.x, s.y, s.z) * .5 + .02, d = r / Math.sin(cam.fov * Math.PI / 360) * 1.1;
  const D = (dir || cam.position.clone().sub(ctl.target)).clone().normalize(); ctl.target.copy(c); cam.position.copy(c).addScaledVector(D, d); cam.near = d / 200; cam.far = d * 20; cam.updateProjectionMatrix(); ctl.update(); }
function view(k) { const box = shownBox(); if (box.isEmpty()) return; const D = {front: new THREE.Vector3(0, .05, 1), side: new THREE.Vector3(1, .05, 0), back: new THREE.Vector3(0, .05, -1)}[k];
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), d = s.y * .62 / Math.tan(cam.fov * Math.PI / 360);
  ctl.target.copy(c); cam.position.copy(c).addScaledVector(D.normalize(), d); cam.near = d / 300; cam.far = d * 20; cam.updateProjectionMatrix(); ctl.update(); }
function shownBox() { const b = new THREE.Box3(); showGroup.traverse(o => { if (o.isMesh && o.visible) { if (o.isSkinnedMesh) { const p = new THREE.Vector3(), P = o.geometry.attributes.position, step = Math.max(1, P.count / 3000 | 0); for (let i = 0; i < P.count; i += step) { p.fromBufferAttribute(P, i); o.boneTransform(i, p); b.expandByPoint(p.applyMatrix4(o.matrixWorld)); } } else b.expandByObject(o); } }); return b; }
function framePart() { if (A.tab === 'cut' && A.src && A.src.part) { const S = A.src.S, b = new THREE.Box3(), v = new THREE.Vector3(); for (let t = 0; t < S.nt; t += 3) if (A.src.part[t]) b.expandByPoint(v.fromArray(S.np, S.tn[t * 3] * 3)); frameBox(b); return; }
  if (A.tab === 'put' && A.put.added && A.put.added.length) { const b = new THREE.Box3(); A.put.added.forEach(m => { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox); }); frameBox(b); return; } view('front'); }

/* ---------------------------------------------------------------- 1. cut a part */
const restMat = new THREE.MeshBasicMaterial({color: 0x5a6378, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide});
const lineMat = new THREE.MeshBasicMaterial({color: 0xff3b30}), dotMat = new THREE.MeshBasicMaterial({color: 0xffd23b});
async function openSrc(path) { if (!path) return; status('Loading ' + path + '…'); $('loading').hidden = false; $('loading').textContent = 'Loading…';
  const buf = await load(path); if (!buf) { status('Could not read ' + path + ': pick the characters folder.', true); $('loading').textContent = 'Pick the characters folder (top left).'; return; }
  const rr = await readRig(path), gl = await c3dParse(buf.slice(0)), root = gl.scene; let info = null;
  if (rr && rr.rig) { try { info = rfApply(root, rr.rig); } catch (e) { console.warn(e); } } root.updateMatrixWorld(true);
  const meshes = rfMeshes(root).filter(m => m.visible !== false && !m.userData.rfOff && !/_ink$/.test(m.name));
  const S = ctSurface(meshes); if (!S.K) { status(path + ' has no mesh to cut.', true); return; }
  showGroup.clear(); lineGroup.clear();
  const disp = S.meshes.map((M, mi) => { const g = new THREE.BufferGeometry(), og = M.o.geometry; g.setAttribute('position', new THREE.BufferAttribute(M.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(M.N, 3));
    if (og.attributes.uv) g.setAttribute('uv', og.attributes.uv); if (og.attributes.color) g.setAttribute('color', og.attributes.color);
    const m0 = Array.isArray(M.o.material) ? M.o.material[0] : M.o.material, pm = ctMat(m0); pm.skinning = false; pm.side = THREE.DoubleSide; pm.vertexColors = !!og.attributes.color && !!(m0 && m0.vertexColors);
    const mesh = new THREE.Mesh(g, [pm, restMat]); mesh.userData.mi = mi; mesh.frustumCulled = false; showGroup.add(mesh); return {mesh, g, pm, order: null}; });
  const box = new THREE.Box3(); disp.forEach(d => { d.g.computeBoundingBox(); box.union(d.g.boundingBox); }); A.H = Math.max(.2, box.max.y - box.min.y);
  const B = A.models.find(m => m.file === path);
  A.src = {path, gl, root, rig: rr && rr.rig, S, disp, loops: [], open: null, strokes: [], picks: [], edit: new Int8Array(S.nt), hist: [], R: null, part: null, sex: B ? B.sex : '', info};
  localStorage.setItem('pbAssetSrc', path); $('srcSel').value = path; $('assetName').value = '';
  redrawCut(); setTool('draw'); view('front'); $('loading').hidden = true; tracePlace();
  $('srcNote').innerHTML = 'Drawing on <b>' + esc(path) + '</b>' + (rr ? ' with its rig file (painted weights go with the part)' : '') + '. ' + S.meshes.length + ' mesh' + (S.meshes.length > 1 ? 'es' : '') + ', ' + S.K.toLocaleString() + ' points.';
  status('Loaded ' + path + '. Drag along the model to draw the cut line (drag off the model to turn the view).'); }
/* the line: a thin tube a little off the skin */
function tubeOf(nodes, closed) { const S = A.src.S, r = A.H * .0016, pts = nodes.map(n => new THREE.Vector3().fromArray(S.np, n * 3).addScaledVector(new THREE.Vector3().fromArray(S.nn, n * 3), r * 1.2));
  if (pts.length < 2) return null; const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal', 0); return new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(6000, pts.length * 3), r, 6, closed), lineMat); }
function drawLines() { lineGroup.children.forEach(o => o.geometry && o.geometry.dispose()); lineGroup.clear(); if (!A.src) return;
  A.src.loops.forEach(L => { const t = tubeOf(L, true); if (t) lineGroup.add(t); });
  const O = A.src.open; if (O && O.nodes.length) { const t = tubeOf(O.nodes, false); if (t) lineGroup.add(t);
    const S = A.src.S, d = new THREE.Mesh(new THREE.SphereGeometry(A.H * .006, 12, 8), dotMat); d.position.fromArray(S.np, O.nodes[0] * 3); lineGroup.add(d); } }
function snapshot() { const s = A.src, er = [], ad = []; if (s.edit) s.edit.forEach((v, t) => { if (v < 0) er.push(t); else if (v > 0) ad.push(t); }); return JSON.stringify({loops: s.loops, open: s.open, picks: s.picks, er, ad}); }
function pushHist() { const s = A.src; s.hist.push(snapshot()); if (s.hist.length > 100) s.hist.shift(); }
function undo() { const s = A.src; if (!s || !s.hist.length) return; const j = JSON.parse(s.hist.pop()); s.loops = j.loops; s.open = j.open; s.picks = j.picks; s.edit = new Int8Array(s.S.nt); (j.er || []).forEach(t => { s.edit[t] = -1; }); (j.ad || []).forEach(t => { s.edit[t] = 1; }); redrawCut(); status('Undone.'); }
function clearCut() { const s = A.src; if (!s || (!s.loops.length && !(s.open && s.open.nodes.length))) return; pushHist(); s.loops = []; s.open = null; s.picks = []; s.edit = new Int8Array(s.S.nt); redrawCut(); setTool('draw'); status('Cleared. Draw a new loop.'); }
/* the regions and which of them make the part (default: the smaller side of the first loop; picks toggle) */
function partOf() { const s = A.src, S = s.S, key = JSON.stringify([s.loops, s.picks]); if (s.baseKey !== key) { s.baseKey = key; partBase(); }
  if (!s.base) { s.part = null; return; } const part = s.base.slice(); for (let t = 0; t < S.nt; t++) if (s.edit[t]) part[t] = s.edit[t] > 0 ? 1 : 0; s.part = part; }   // eraser strokes on top
function partBase() { const s = A.src, S = s.S; s.R = null; s.base = null; if (!s.loops.length) return;
  const R = ctRegions(S, s.loops), follow = ctIslandVote(S, R), on = new Int8Array(R.n).fill(-1), side = [];
  for (let r = 0; r < R.n; r++) if (R.touch[r]) side.push(r);
  if (side.length < 2) { s.R = R; s.bad = true; return; } s.bad = false;
  let small = side[0]; side.forEach(r => { if (R.area[r] < R.area[small]) small = r; }); side.forEach(r => { on[r] = r === small ? 1 : 0; });
  const over = new Int8Array(R.n).fill(-1);
  s.picks.forEach(t => { if (t >= S.nt) return; const r = R.reg[t]; if (R.touch[r]) on[r] = on[r] ? 0 : 1; else over[r] = (over[r] >= 0 ? over[r] : (follow[r] >= 0 ? on[follow[r]] : 0)) ? 0 : 1; });
  const mem = r => R.touch[r] ? on[r] === 1 : over[r] >= 0 ? over[r] === 1 : follow[r] >= 0 && on[follow[r]] === 1;
  const regIn = new Uint8Array(R.n); for (let r = 0; r < R.n; r++) regIn[r] = mem(r) ? 1 : 0;
  const part = new Uint8Array(S.nt); for (let t = 0; t < S.nt; t++) part[t] = regIn[R.reg[t]]; s.R = R; s.base = part; }
function redrawCut() { const s = A.src; if (!s) return; partOf(); const S = s.S, part = s.part, showRest = $('showRest').checked;
  s.disp.forEach((d, mi) => { const M = S.meshes[mi], T = M.I.length / 3 | 0, a = [], b = [], ord = [], ordB = [];
    for (let t = 0; t < T; t++) { const inP = !part || part[M.t0 + t]; (inP ? a : b).push(M.I[t * 3], M.I[t * 3 + 1], M.I[t * 3 + 2]); (inP ? ord : ordB).push(t); }
    d.g.setIndex(new THREE.BufferAttribute(Uint32Array.from(a.concat(b)), 1)); d.g.clearGroups(); d.g.addGroup(0, a.length, 0); if (b.length) d.g.addGroup(a.length, b.length, 1);
    d.order = Int32Array.from(ord.concat(ordB)); d.pm.emissive && d.pm.emissive.set(part ? 0x1a2550 : 0x000000); });
  restMat.visible = showRest; drawLines(); drawCutNote(); drawHud(); }
function partInfo() { const s = A.src; if (!s || !s.part) return null; if (s.pinfo && s.pinfo.key === s.part) return s.pinfo; const pb = ctPartBones(s.S, s.part); s.pinfo = Object.assign({key: s.part}, pb); return s.pinfo; }
const jointWord = n => (typeof c3dJointName === 'function' && c3dJointName(rtCanon(n))) || n;
function drawCutNote() { const s = A.src, el = $('cutNote'); if (!s) { el.textContent = ''; return; }
  if (s.open && s.open.nodes.length) { el.innerHTML = 'Line open: keep drawing, then click its yellow start point or press <b>Enter</b> to close it.'; return; }
  if (!s.loops.length) { el.innerHTML = 'Drag along the model to draw a loop round the part you want (an arm: round the shoulder, like a sleeve seam). Click point after point works too: the line follows the skin.'; return; }
  if (s.bad) { el.innerHTML = '<b>This loop does not cut the model in two.</b> It must go all the way round (draw over the back too: turn the view by dragging off the model). Undo, or draw another loop.'; return; }
  let tri = 0; for (let t = 0; t < s.S.nt; t++) tri += s.part[t]; const pi = partInfo(), names = pi.bones.map(b => jointWord(b.name)).filter((x, i, a) => x && a.indexOf(x) === i);
  el.innerHTML = '<b>Part:</b> ' + tri.toLocaleString() + ' triangles' + (pi.root ? ', hangs from <b>' + esc(jointWord(pi.root.name)) + '</b>' : '') + '.<br>' + (names.length ? 'Covers ' + esc(names.slice(0, 8).join(', ')) + (names.length > 8 ? ' + ' + (names.length - 8) + ' more' : '') + '.<br>' : '') +
    'Wrong side? <b>Pick part</b> (P) and click the side you want. Loose pieces (sleeves, nails) go with the side they lie on: click one to add / take it out. More loops cut it smaller. <b>Eraser</b> (E) rubs skin out of it (Shift puts it back): the new edge becomes the seam.';
  if (!$('assetName').value && pi.root) $('assetName').placeholder = cleanName(stem(s.path)) + '_' + rtCanon(pi.root.name).replace(/[^\w]/g, ''); }
/* pointer: drag on the model = draw (or pick), off the model = orbit */
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
/* partOnly: only the part is hit (the eraser reaches it through the rest of the model in front of it) */
function hitAt(ev, partOnly) { const s = A.src; if (!s) return null; const r = cvs.getBoundingClientRect(); mouse.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mouse, cam);
  const list = s.disp.map(d => d.mesh), hits = ray.intersectObjects(list, false); const h = hits.find(x => x.face && ((restMat.visible && !partOnly) || !s.part || x.face.materialIndex === 0)); if (!h) return null;
  const d = s.disp[h.object.userData.mi], M = s.S.meshes[h.object.userData.mi], t = d.order[h.faceIndex], g = M.t0 + t, S = s.S; let best = -1, bd = Infinity;
  for (let c = 0; c < 3; c++) { const n = S.tn[g * 3 + c], dd = (S.np[n * 3] - h.point.x) ** 2 + (S.np[n * 3 + 1] - h.point.y) ** 2 + (S.np[n * 3 + 2] - h.point.z) ** 2; if (dd < bd) { bd = dd; best = n; } }
  return {node: best, tri: g, p: h.point.clone(), sx: ev.clientX, sy: ev.clientY}; }
function addTo(node) { const s = A.src, O = s.open; if (!O) return false; const last = O.nodes[O.nodes.length - 1]; if (node === last) return true;
  if (s.S.isl[node] !== O.isl) return false; const p = ctPath(s.S, last, node); if (!p) return false; for (let i = 1; i < p.length; i++) O.nodes.push(p[i]); return true; }
function closeLoop() { const s = A.src, O = s && s.open; if (!O || O.nodes.length < 3) { if (O) status('Draw a longer line first.', true); return; }
  pushHist(); const first = O.nodes[0]; const p = ctPath(s.S, O.nodes[O.nodes.length - 1], first); if (p) for (let i = 1; i < p.length - 1; i++) O.nodes.push(p[i]);
  const L = ctSimplify(O.nodes); if (L.length < 3) { status('That line is too short to make a loop.', true); return; } s.loops.push(L); s.open = null; redrawCut();
  if (s.bad) status('That loop does not go all the way round, so nothing is cut off yet. Undo (Ctrl+Z) or draw on.', true);
  else { setTool('pick'); status('Loop closed. The highlighted side is the part (Pick part: click a side to swap). Save asset keeps it.'); } }
const drag = {on: false, moved: false, ev: null, start: null};
$('viewWrap').addEventListener('pointerdown', ev => { if (ev.button !== 0 || ev.altKey || A.tab !== 'cut' || !A.src) return;   // Alt + drag turns the view, even over the model
  const h = hitAt(ev, A.tool === 'erase' && !ev.shiftKey); if (!h) return;
  ctl.enabled = false; drag.on = true; drag.moved = false; drag.start = h; drag.id = ev.pointerId;
  if (A.tool === 'erase') { if (!A.src.part) { drag.on = false; ctl.enabled = true; status('Close a loop first: the eraser trims the part it makes.', true); return; } pushHist(); drag.add = ev.shiftKey; rub(h, drag.add); return; }
  if (A.tool === 'draw') { const s = A.src; pushHist(); if (!s.open) s.open = {nodes: [h.node], isl: s.S.isl[h.node]};
    else { const O = s.open, st = O.nodes[0], r = cvs.getBoundingClientRect(), sp = new THREE.Vector3().fromArray(s.S.np, st * 3).project(cam), px = (sp.x + 1) / 2 * r.width + r.left, py = (1 - sp.y) / 2 * r.height + r.top;
      if (O.nodes.length > 4 && Math.hypot(px - ev.clientX, py - ev.clientY) < 14) { drag.on = false; ctl.enabled = true; s.hist.pop(); closeLoop(); return; }
      if (!addTo(h.node)) status('That spot is on another piece of the model: the line stays on the piece it started on.', true); }
    drawLines(); drawCutNote(); } }, true);
window.addEventListener('pointermove', ev => { if (drag.on && ev.pointerId === drag.id) { drag.ev = ev; if (Math.hypot(ev.clientX - drag.start.sx, ev.clientY - drag.start.sy) > 3) drag.moved = true; } });
window.addEventListener('pointerup', ev => { if (!drag.on || ev.pointerId !== drag.id) return; dragTick(); drag.on = false; ctl.enabled = true;
  if (A.tool === 'pick' && !drag.moved && A.src && A.src.loops.length) { const s = A.src; pushHist(); s.picks.push(drag.start.tri); redrawCut(); status('Picked. Click again to undo that pick, or Save asset.'); }
  else if (A.tool === 'draw') drawCutNote(); });
function dragTick() { const ev = drag.ev; drag.ev = null; if (!ev || !drag.on) return; if (A.tool === 'erase') { const h = hitAt(ev, !drag.add); if (h) rub(h, drag.add); return; } if (A.tool !== 'draw') return; const h = hitAt(ev); if (!h) return; if (addTo(h.node)) drawLines(); }
function setTool(t) { A.tool = t; $('toolDraw').setAttribute('aria-pressed', t === 'draw'); $('toolPick').setAttribute('aria-pressed', t === 'pick'); $('toolErase').setAttribute('aria-pressed', t === 'erase'); $('eraseRow').hidden = t !== 'erase'; brush.visible = false; $('viewWrap').className = A.tab === 'cut' ? t : ''; }
$('toolDraw').onclick = () => setTool('draw'); $('toolPick').onclick = () => setTool('pick'); $('toolErase').onclick = () => eraserOn();
$('closeBtn').onclick = closeLoop; $('undoBtn').onclick = undo; $('clearBtn').onclick = clearCut; $('showRest').onchange = () => { restMat.visible = $('showRest').checked; };
$('srcSel').onchange = async () => { const s = A.src; if (s && (s.loops.length || (s.open && s.open.nodes.length)) && await PBSync.ask('Open another model? The lines drawn here are lost.', ['Open it', 'Cancel']) !== 0) { $('srcSel').value = s.path; return; } openSrc($('srcSel').value); };

/* the eraser (Daniel 2026-12-27): rub skin out of the part (Shift: put it back). Reach = the skin within the radius of the
   spot, walked along the surface (never through a thin limb to its far side), so a stroke trims only what it is over */
const brush = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({color: 0xffd23b, transparent: true, opacity: .22, depthWrite: false})); brush.visible = false; scene.add(brush);
function eraserOn() { if (A.tab !== 'cut') return; setTool('erase'); status(A.src && A.src.part ? 'Eraser: rub over the part to take skin out; Shift + rub puts it back. [ ] = size.' : 'Close a loop first: the eraser trims the part it makes.'); }
function nodeTris(S) { if (S.ntS) return; const c = new Int32Array(S.K + 1); for (let i = 0; i < S.nt * 3; i++) c[S.tn[i] + 1]++; for (let i = 0; i < S.K; i++) c[i + 1] += c[i];
  const f = c.slice(0, S.K), L = new Int32Array(S.nt * 3); for (let t = 0; t < S.nt; t++) for (let k = 0; k < 3; k++) L[f[S.tn[t * 3 + k]]++] = t; S.ntS = c; S.ntL = L; }
function rub(h, add) { const s = A.src, S = s.S, r = +$('eraseR').value / 100, P = S.np, x = h.p.x, y = h.p.y, z = h.p.z; nodeTris(S);
  const seen = new Set([h.node]), st = [h.node], tris = new Set(); let changed = 0;
  while (st.length) { const a = st.pop(); for (let q = S.ntS[a]; q < S.ntS[a + 1]; q++) tris.add(S.ntL[q]);
    for (let q = S.nbS[a]; q < S.nbS[a + 1]; q++) { const b = S.nbL[q]; if (seen.has(b)) continue; seen.add(b); if (Math.hypot(P[b * 3] - x, P[b * 3 + 1] - y, P[b * 3 + 2] - z) <= r) st.push(b); } }
  tris.forEach(t => { let n = 0; for (let k = 0; k < 3; k++) if (seen.has(S.tn[t * 3 + k]) && Math.hypot(P[S.tn[t * 3 + k] * 3] - x, P[S.tn[t * 3 + k] * 3 + 1] - y, P[S.tn[t * 3 + k] * 3 + 2] - z) <= r) n++;
    if (n < 2 && !(n && tris.size < 8)) return; const v = add ? (s.base[t] ? 0 : 1) : (s.base[t] ? -1 : 0); if (s.edit[t] !== v) { s.edit[t] = v; changed++; } });
  brush.position.copy(h.p); brush.scale.setScalar(r); brush.visible = true; if (changed) redrawCut(); }
$('eraseR').oninput = () => { $('eraseRN').value = $('eraseR').value; }; $('eraseRN').onchange = () => { $('eraseR').value = $('eraseRN').value; };
$('eraseClear').onclick = () => { const s = A.src; if (!s || !s.edit.some(v => v)) return; pushHist(); s.edit = new Int8Array(s.S.nt); redrawCut(); status('Eraser strokes taken back.'); };
$('viewWrap').addEventListener('pointermove', ev => { if (A.tool !== 'erase' || A.tab !== 'cut' || drag.on) return; const h = hitAt(ev, !ev.shiftKey); brush.visible = !!h; if (h) { brush.position.copy(h.p); brush.scale.setScalar(+$('eraseR').value / 100); } });
/* save the part as an asset (+ a picture of it) */
const thumbR = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const r = new THREE.WebGLRenderer({canvas: c, antialias: true, preserveDrawingBuffer: true, alpha: true}); r.outputEncoding = THREE.sRGBEncoding; return r; })();
async function thumbOf(sc) { const ts = new THREE.Scene(), c = new THREE.PerspectiveCamera(26, 1, .001, 100); ts.add(new THREE.HemisphereLight(0xdde4ff, 0x30242a, .9)); const k = new THREE.DirectionalLight(0xffffff, .9); k.position.set(-.5, .8, 1); ts.add(k);
  const kids = sc.children.slice(); kids.forEach(o => ts.add(o)); ts.updateMatrixWorld(true); const b = new THREE.Box3(); ts.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox); } });
  const ctr = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() * .5 || .1, d = r / Math.sin(13 * Math.PI / 180); c.position.set(ctr.x, ctr.y, ctr.z + d); c.near = d / 50; c.far = d * 4; c.updateProjectionMatrix(); c.lookAt(ctr);
  thumbR.setClearColor(0x0a0e1a, 1); thumbR.render(ts, c); kids.forEach(o => sc.add(o));
  return await new Promise(res => thumbR.domElement.toBlob(b2 => b2 ? b2.arrayBuffer().then(res) : res(null), 'image/png')); }
async function saveAsset() { const s = A.src; if (!s || !s.part || s.bad) { status('Close a loop round the part first.', true); return; } if (!A.dir) { status('Pick the characters folder first (top left): the asset is saved into it.', true); return; }
  const pi = partInfo(), name = cleanName($('assetName').value || $('assetName').placeholder || 'Part'); if (!name) { status('Give the asset a name.', true); return; }
  const path = CT_DIR + '/' + name + '.glb'; if (await exists(path) && await PBSync.ask(path + ' exists. Replace it? (The old one goes to _backups.)', ['Replace', 'Cancel']) !== 0) return;
  status('Saving ' + path + '…'); try {
    const meta = {name, src: s.path, sex: s.sex || '', made: new Date().toISOString().slice(0, 10), bones: pi.bones.map(b => b.name), root: pi.root ? pi.root.name : '', side: pi.root ? (/^Left/.test(rtCanon(pi.root.name)) ? 'Left' : /^Right/.test(rtCanon(pi.root.name)) ? 'Right' : '') : ''};
    const {scene: sc} = ctExtract(s.S, s.part, s.loops, meta), buf = await ctExport(sc), png = await thumbOf(sc);
    PBSync.hold(); try { await writeFile(path, buf); if (png) await writeFile(CT_DIR + '/' + name + '.png', png); } finally { PBSync.release(); }
    $('assetName').value = name; await scanAssets(); status('Saved ' + path + ' (' + Math.round(buf.byteLength / 1024) + ' KB). Tab 2 puts it on any model.'); }
  catch (e) { console.error(e); status('Save failed: ' + e.message, true); } }
$('saveAsset').onclick = saveAsset;

/* ---------------------------------------------------------------- 2. put it on a model */
A.put = {strokes: [], asset: null, assetPath: '', tgt: null, recipe: null, undo: null, added: [], keep: new Set(), job: 0, play: null};
async function fillAssets() { const el = $('assetList'); el.innerHTML = ''; if (!A.assets.length) { el.innerHTML = '<div class="note" style="grid-column:1/-1">No assets yet: cut one in tab 1.</div>'; return; }
  for (const a of A.assets) { const b = document.createElement('button'); b.type = 'button'; b.title = a.file; b.setAttribute('aria-pressed', A.put.assetPath === a.file);
    const img = document.createElement('img'), buf = await load(a.png); img.alt = ''; if (buf) img.src = URL.createObjectURL(new Blob([buf], {type: 'image/png'}));
    const sp = document.createElement('span'); sp.textContent = a.name.replace(/_/g, ' '); b.append(img, sp); b.onclick = () => pickAsset(a.file); el.appendChild(b); } }
async function pickAsset(path) { const buf = await load(path); if (!buf) { status('Could not read ' + path + '.', true); return; } let gl; try { gl = await c3dParse(buf); } catch (e) { status(path + ' could not be read: ' + e.message, true); return; }
  const asset = ctAsset(gl); if (!asset) { status(path + ' is not an Asset Studio asset.', true); return; }
  if (A.put.assetPath !== path) A.put.strokes = []; A.put.asset = asset; A.put.assetPath = path; localStorage.setItem('pbAssetPut', path); [...$('assetList').children].forEach(b => b.setAttribute && b.setAttribute('aria-pressed', b.title === path));
  const m = asset.meta; $('assetNote').innerHTML = '<b>' + esc(m.name || stem(path)) + '</b> from ' + esc(m.src || '?') + (m.root ? ', hangs from ' + esc(jointWord(m.root)) : '') + (m.made ? ' · ' + esc(m.made) : '') + '.';
  if (!$('bodyName').value || $('bodyName').dataset.auto === '1') autoBodyName(); await regraft(); }
function autoBodyName() { const t = A.put.tgt, a = A.put.asset; if (!t || !a) return; $('bodyName').value = cleanName(stem(t.path) + '_with_' + (a.meta.name || 'part')) + ($('mirror').checked ? '_mirrored' : ''); $('bodyName').dataset.auto = '1'; }
$('bodyName').oninput = () => { $('bodyName').dataset.auto = '0'; };
async function openTgt(path) { if (!path) return; stopPlay(); status('Loading ' + path + '…'); const buf = await load(path); if (!buf) { status('Could not read ' + path + '.', true); return; }
  const rr = await readRig(path), gl = await c3dParse(buf.slice(0)); ctTag(gl.scene); gl.scene.updateMatrixWorld(true); let J = ctJoints(gl.scene);
  let wScene = null; if (rr && rr.rig) { try { const g2 = await c3dParse(buf.slice(0)); ctTag(g2.scene); rfApply(g2.scene, rr.rig); J = ctJoints(g2.scene); wScene = g2.scene; } catch (e) { console.warn(e); } }   // where its skin really bends + the weights it really uses (painted skin)
  if (A.put.undo) A.put.undo(); A.put.undo = null; A.put.added = [];
  A.put.strokes = []; A.put.tgt = {path, buf, gl, scene: gl.scene, view: wScene || gl.scene, J, wScene, rig: rr && rr.rig, rigTxt: rr ? rr.txt : '', TS: null}; A.put.keep = new Set(); localStorage.setItem('pbAssetTgt', path);
  if (A.tab === 'put') { showGroup.clear(); lineGroup.clear(); showGroup.add(A.put.tgt.view); view('front'); }
  fillBones(); if (!$('bodyName').value || $('bodyName').dataset.auto === '1') autoBodyName(); drawHud(); tracePlace(); await regraft(); }
/* the bone selector: "its own place" (cut + stitch) or any bone of the model as its rig file builds it (bones added in
   Rig Studio included), RIG_SPEC bones first by their plain names, the model's other bones after */
function fillBones() { const t = A.put.tgt, sel = $('boneSel'), keep = sel.value; if (!t) return; const sc = t.wScene || t.scene, spec = [], other = [], seen = new Set();
  sc.traverse(b => { if (!b.isBone || seen.has(b.name)) return; seen.add(b.name); const c = rtCanon(b.name), w = c3dJointName && c3dJointName(c); (w ? spec : other).push([b.name, w ? w + (w !== b.name ? '  (' + b.name + ')' : '') : b.name]); });
  const opt = ([v, l]) => '<option value="' + esc(v) + '">' + esc(l) + '</option>';
  sel.innerHTML = '<option value="">Its own place (replaces the model\'s part)</option><optgroup label="Body bones">' + spec.map(opt).join('') + '</optgroup>' + (other.length ? '<optgroup label="Other bones">' + other.map(opt).join('') + '</optgroup>' : '');
  sel.value = seen.has(keep) ? keep : ''; boneMode(); }
function boneMode() { const on = !!$('boneSel').value; $('boneRows').hidden = !on; ['fit', 'thick', 'blend'].forEach(k => { $(k).closest('.row').hidden = on; }); }   // fit / thickness / seam blend only shape a stitched part
$('boneSel').onchange = () => { boneMode(); regraftSoon(); };
['offX', 'offY', 'offZ', 'rotX', 'rotY', 'rotZ'].forEach(k => { $(k).oninput = regraftSoon; });
const opts = () => ({bone: $('boneSel').value || '', off: ['offX', 'offY', 'offZ'].map(k => +$(k).value || 0), turn: ['rotX', 'rotY', 'rotZ'].map(k => +$(k).value || 0), fit: $('fit').checked, size: +$('size').value, thick: +$('thick').value, blend: +$('blend').value / 100, mirror: $('mirror').checked, match: $('match').checked, tint: $('tint').value, keep: A.put.keep, paint: [].concat(...A.put.strokes)});
let regraftT = 0; function regraftSoon() { clearTimeout(regraftT); regraftT = setTimeout(regraft, 160); }
async function regraft() { const P = A.put, t = P.tgt, a = P.asset; if (A.saving) { regraftSoon(); return; } stopPlay(); if (!t || !a) { drawPut(); return; } const job = ++P.job; status('Fitting ' + (a.meta.name || 'the part') + ' onto ' + stem(t.path) + '…'); await new Promise(r => setTimeout(r, 20)); if (job !== P.job) return;
  if (P.undo) { P.undo(); P.undo = null; } P.added = [];
  if (!t.TS) t.TS = ctSurface(ctTargetMeshes(t.scene, t.rig));   // its own surface, before any cut
  let rec; try { rec = ctGraft(a, t, opts()); } catch (e) { console.error(e); rec = {error: e.message}; }
  P.recipe = rec.error ? null : rec; if (rec.error) { status('Could not put it on: ' + rec.error + '.', true); drawPut(rec.error); return; }
  P.undo = ctGraftApply(t.view, rec); P.added = []; t.view.traverse(o => { if (o.isSkinnedMesh && /^Cutout_/.test(o.name)) P.added.push(o); });
  lightPart(); drawPut(); status('Fitted: ' + rec.parts.length + ' piece' + (rec.parts.length > 1 ? 's' : '') + ' on ' + stem(t.path) + (rec.warn.length ? ' (' + rec.warn.join('; ') + ')' : '') + '. Play tests it in motion; Save new body keeps it.', !!rec.warn.length); }
/* the new part glows a little while fitting (view only: Save writes it as it is) */
function lightPart(on) { const v = on === undefined ? $('hiPart').checked : on; A.put.added.forEach(m => { if (m.material.emissive) m.material.emissive.set(v ? 0x24345e : 0x000000); }); }
function drawPut(err) { const P = A.put, el = $('putNote'), rl = $('removedList'); { const tn = !err && P.recipe && P.recipe.seam && P.recipe.seam.tone, sw = c => '<span style="display:inline-block;width:11px;height:11px;border-radius:2px;vertical-align:-1px;background:' + c + '"></span>'; $('toneNote').innerHTML = !$('match').checked ? '' : tn ? sw(tn.part) + ' → ' + sw(tn.skin) : (P.recipe && P.recipe.bone ? 'stitched parts only' : ''); $('toneNote').title = tn ? 'Part at its seam ' + tn.part + ', the model\'s skin there ' + tn.skin : ''; } if (!P.asset) { el.innerHTML = 'Pick an asset above (cut one in tab 1 first).'; rl.hidden = true; return; } if (!P.tgt) { el.innerHTML = 'Pick the model to put it on.'; rl.hidden = true; return; }
  if (err) { el.innerHTML = '<b>' + esc(err) + '.</b>'; rl.hidden = true; return; } const r = P.recipe; if (!r) return;
  if (r.bone) { el.innerHTML = 'It rides <b>' + esc(jointWord(r.bone.name)) + '</b> whole; the model is kept whole (nothing cut). Offset and Turn move it about that joint.'; rl.hidden = true; return; }
  el.innerHTML = 'The model\'s own ' + esc(P.asset.meta.root ? jointWord(P.asset.meta.root).toLowerCase() : 'part') + ' is cut away along the same line and the asset is joined there; points within the seam blend follow the model\'s skin weights, so the join bends with it. The model\'s rig is not changed. Cut away from the model (untick to keep a piece):';
  rl.innerHTML = ''; r.removed.forEach(x => { const l = document.createElement('label'); l.className = x.kept ? 'dim' : ''; l.title = x.tris + ' of its ' + x.all + ' triangles are on the cut side';
    l.innerHTML = '<input type="checkbox"' + (x.kept ? '' : ' checked') + '> ' + esc(x.name) + ' <span class="dim">(' + (x.tris === x.all ? 'all' : Math.round(x.tris / x.all * 100) + ' %') + ')</span>';
    l.querySelector('input').onchange = e => { if (e.target.checked) P.keep.delete(x.key); else P.keep.add(x.key); regraftSoon(); }; rl.appendChild(l); }); rl.hidden = !r.removed.length; }
['size', 'thick', 'blend'].forEach(k => { $(k).oninput = () => { $(k + 'N').value = $(k).value; regraftSoon(); }; $(k + 'N').onchange = () => { $(k).value = $(k + 'N').value; $(k + 'N').value = $(k).value; regraftSoon(); }; });
$('fit').onchange = regraftSoon; $('hiPart').onchange = () => lightPart(); $('mirror').onchange = () => { if ($('bodyName').dataset.auto === '1') autoBodyName(); regraftSoon(); }; $('tint').oninput = regraftSoon; $('tintReset').onclick = () => { $('tint').value = '#ffffff'; regraftSoon(); };
$('tgtSel').onchange = () => openTgt($('tgtSel').value);
$('match').onchange = regraftSoon;
/* Blend brush (Daniel 2026-12-27 "blend painter ... support the stitching by merging it with the model"): strokes of dabs
   {p, r, k, shape, tone} in the model's rest space, kept per model + asset, refitted on mouse up (ctGraft o.paint), saved in
   the body's .json. Hits the model as shown in Put (the part included); Alt + drag turns the view */
function blendOn(on) { A.put.blendOn = !!on; $('toolBlend').setAttribute('aria-pressed', !!on); $('blendRows').hidden = !on; if (!on) brush.visible = false; if (on) stopPlay(); }
function blendHit(ev) { const P = A.put; if (!P.tgt) return null; const r = cvs.getBoundingClientRect(); mouse.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mouse, cam);
  const list = []; P.tgt.view.traverse(o => { if (o.isMesh && o.visible) list.push(o); }); const h = ray.intersectObjects(list, false)[0]; return h ? h.point.clone() : null; }
function blendUndo() { if (!A.put.strokes.length) return; A.put.strokes.pop(); regraftSoon(); status('Took the last blend stroke back (' + A.put.strokes.length + ' left).'); }
const bstroke = {on: false, id: 0, dabs: []};
$('viewWrap').addEventListener('pointerdown', ev => { if (ev.button !== 0 || ev.altKey || A.tab !== 'put' || !A.put.blendOn || !A.put.recipe) return; const p = blendHit(ev); if (!p) return;
  ev.preventDefault(); ev.stopPropagation(); ctl.enabled = false; bstroke.on = true; bstroke.id = ev.pointerId; bstroke.dabs = []; bdab(p); }, true);
function bdab(p) { const r = +$('bR').value / 100, last = bstroke.dabs[bstroke.dabs.length - 1]; if (last && Math.hypot(p.x - last.p[0], p.y - last.p[1], p.z - last.p[2]) < r * .35) return;
  bstroke.dabs.push({p: [+p.x.toFixed(5), +p.y.toFixed(5), +p.z.toFixed(5)], r, k: +$('bK').value, shape: $('blendShape').checked, tone: $('blendTone').checked}); }
$('viewWrap').addEventListener('pointermove', ev => { if (A.tab !== 'put' || !A.put.blendOn) return; const p = blendHit(ev); brush.visible = !!p; if (p) { brush.position.copy(p); brush.scale.setScalar(+$('bR').value / 100); if (bstroke.on && ev.pointerId === bstroke.id) bdab(p); } });
window.addEventListener('pointerup', ev => { if (!bstroke.on || ev.pointerId !== bstroke.id) return; bstroke.on = false; ctl.enabled = true; if (bstroke.dabs.length) { A.put.strokes.push(bstroke.dabs); bstroke.dabs = []; regraftSoon(); status('Blending… (' + A.put.strokes.length + ' stroke' + (A.put.strokes.length > 1 ? 's' : '') + '; Ctrl+Z takes one back)'); } });
$('toolBlend').onclick = () => blendOn(!A.put.blendOn); $('blendUndo').onclick = blendUndo; $('blendClear').onclick = () => { if (!A.put.strokes.length) return; A.put.strokes = []; regraftSoon(); status('Blend paint cleared.'); };
$('bR').oninput = () => { $('bRN').value = $('bR').value; }; $('bRN').onchange = () => { $('bR').value = $('bRN').value; };
$('bK').oninput = () => { $('bKN').value = $('bK').value; }; $('bKN').onchange = () => { $('bK').value = $('bKN').value; };
/* Trace (Daniel 2026-12-27): another model drawn see-through over the one being fitted, standing on its hips (and scaled
   to its body size when Same size is on), to check the part lines up. View only: never cut, saved or played */
const traceGroup = new THREE.Group(); scene.add(traceGroup); A.trace = {path: '', root: null, inner: null, mats: [], job: 0};
function traceShow() { traceGroup.visible = $('traceOn').checked && !(A.tab === 'put' && A.put && A.put.play) && !!(A.trace && A.trace.root); $('traceRows').hidden = !$('traceOn').checked; }
function traceLook() { const op = +$('traceOp').value, ghost = $('traceTint').checked; A.trace.mats.forEach(([m, c, map]) => { m.opacity = op; m.color.copy(ghost ? new THREE.Color(0x4fc3ff) : c); m.map = ghost ? null : map; m.needsUpdate = true; }); }
function tracePlace() { const T = A.trace; if (!T || !T.root) return; const t = A.tab === 'put' ? A.put && A.put.tgt && {J: A.put.tgt.J} : A.src && {J: A.src.J || (A.src.J = ctJoints(A.src.root))}; if (!t || !t.J) return;   /* stands on the model shown: the one being cut (Cut) or the one it goes onto (Put) */ T.root.position.set(0, 0, 0); T.root.scale.setScalar(1); T.root.updateMatrixWorld(true);
  const J = ctJoints(T.inner), k = $('traceFit').checked ? (ctSize(t.J) / (ctSize(J) || 1) || 1) : 1, h = J.Hips || new THREE.Vector3(), th = t.J.Hips || new THREE.Vector3();
  T.root.scale.setScalar(k); T.root.position.copy(th).addScaledVector(h, -k); T.root.updateMatrixWorld(true); if ($('tracePose').checked) { tracePose(T, t.J); T.root.position.set(0, 0, 0); T.root.updateMatrixWorld(true); const h2 = ctJoints(T.inner).Hips || h; T.root.position.copy(th).addScaledVector(h2, -k); T.root.updateMatrixWorld(true); } }
/* Match pose: every limb of the traced model is turned to point the way the same limb of the model shown points (parent
   first, one joint to its one child joint: arms, legs, spine, neck, fingers), so the limbs overlap whatever rest pose
   each body was made in. Its bones go back to their own rest first, so switching it off / another model starts clean */
function tracePose(T, J) { const B = rfBoneMap(T.inner); if (!T.rest) { T.rest = new Map(); T.inner.traverse(o => { if (o.isBone) T.rest.set(o, o.quaternion.clone()); }); }
  T.rest.forEach((q, b) => b.quaternion.copy(q)); T.inner.updateMatrixWorld(true); if (!$('tracePose').checked) return;
  const canon = new Map(); for (const c in B) canon.set(B[c], c);
  const kidsOf = b => { const out = []; const walk = x => x.children.forEach(y => { if (!y.isBone) return; const c = canon.get(y); if (c && J[c]) out.push(c); else walk(y); }); walk(b); return out; };
  const order = []; T.inner.traverse(o => { if (o.isBone && canon.has(o)) order.push(o); });
  const wq = new THREE.Quaternion(), pq = new THREE.Quaternion(), v = new THREE.Vector3(), u = new THREE.Vector3(), a = new THREE.Vector3(), c2 = new THREE.Vector3();
  const goesOn = c => B[c].children.some(y => y.isBone);   /* a twist / helper bone is a leaf: the chain goes on through the joint that has children */
  order.forEach(b => { const c = canon.get(b); let kids = kidsOf(b); if (kids.length > 1) kids = kids.filter(goesOn); if (kids.length !== 1 || !J[c]) return; const kid = B[kids[0]];
    b.getWorldPosition(a); kid.getWorldPosition(c2); v.subVectors(c2, a); u.subVectors(J[kids[0]], J[c]); if (v.lengthSq() < 1e-10 || u.lengthSq() < 1e-10) return;
    const d = new THREE.Quaternion().setFromUnitVectors(v.normalize(), u.normalize()); b.getWorldQuaternion(wq); if (b.parent) b.parent.getWorldQuaternion(pq); else pq.identity();
    b.quaternion.copy(pq.invert().multiply(d.multiply(wq))); b.updateMatrixWorld(true); }); }
async function openTrace() { const path = $('traceSel').value, T = A.trace, job = ++T.job; T.rest = null; if (T.root) T.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); T.mats.forEach(([m]) => m.dispose()); traceGroup.clear(); T.root = null; T.mats = []; T.path = ''; if (!path || !$('traceOn').checked) { traceShow(); return; }
  status('Loading ' + path + ' to trace…'); const buf = await load(path); if (job !== T.job) return; if (!buf) { status('Could not read ' + path + '.', true); return; }
  let gl; try { gl = await c3dParse(buf); } catch (e) { status(path + ' could not be read: ' + e.message, true); return; }
  const rr = await readRig(path); if (job !== T.job) return; if (rr && rr.rig) { try { rfApply(gl.scene, rr.rig); } catch (e) { console.warn(e); } }   // as Character Studio shows it by default
  gl.scene.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; o.renderOrder = 10;
    const one = m0 => { const m = new THREE.MeshBasicMaterial({map: (m0 && m0.map) || null, transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide, skinning: !!o.isSkinnedMesh}); T.mats.push([m, m0 && m0.color ? m0.color.clone() : new THREE.Color(1, 1, 1), (m0 && m0.map) || null]); return m; };   /* drawn over the model (an overlay), its own front faces only */
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material); });
  T.inner = gl.scene; T.root = new THREE.Group(); T.root.add(gl.scene); traceGroup.add(T.root); T.path = path; localStorage.setItem('pbAssetTrace', path);
  tracePlace(); traceLook(); traceShow(); status('Tracing ' + stem(path) + ' over the model.'); }
$('traceOn').onchange = () => { traceDefault(); if ($('traceOn').checked && $('traceSel').value !== A.trace.path) openTrace(); traceShow(); };
$('traceSel').onchange = openTrace; $('traceFit').onchange = tracePlace; $('tracePose').onchange = tracePlace; $('traceTint').onchange = traceLook;
$('traceOp').oninput = () => { $('traceOpN').value = $('traceOp').value; traceLook(); }; $('traceOpN').onchange = () => { $('traceOp').value = $('traceOpN').value; traceLook(); };
/* the traced model starts as the model the part is going onto (Put's model) */
function traceDefault() { if ($('traceSel').value) return; fillModelSel($('traceSel'), localStorage.getItem('pbAssetTrace') || (A.put && A.put.tgt && A.put.tgt.path) || localStorage.getItem('pbAssetTgt') || ''); }
$('delAsset').onclick = async () => { const p = A.put.assetPath; if (!p || !A.dir) return; if (await PBSync.ask('Delete ' + p + '? A copy goes to _backups.', ['Delete', 'Cancel']) !== 0) return;
  const h = await dirHandle(CT_DIR); for (const f of [stem(p) + '.glb', stem(p) + '.png']) { try { await PBSafe.backupFile(h, f); await h.removeEntry(f); } catch (e) {} }
  A.put.asset = null; A.put.assetPath = ''; if (A.put.undo) { A.put.undo(); A.put.undo = null; } await scanAssets(); drawPut(); status('Deleted ' + p + ' (copy in _backups).'); };
/* test in motion: a fresh copy built as the game builds it (graft, then its rig file), playing a game move */
const GAME_SRC = 'ual_swordsman/ual_swordsman.glb', CLIPS = {gl: null};
async function fillClips() { const sel = $('clipSel'); sel.innerHTML = ''; const b = await load(GAME_SRC); if (!b) { sel.innerHTML = '<option value="">(no game clips found)</option>'; return; }
  CLIPS.gl = await c3dParse(b); if (typeof ktExpandAll === 'function') ktExpandAll(CLIPS.gl); const want = ['idle', 'run', 'attack_normal', 'attack_special', 'ultimate', 'defend', 'dodge', 'hit_light', 'knockdown'];
  const list = CLIPS.gl.animations.map(c => c.name).sort((x, y) => (want.indexOf(x) < 0 ? 99 : want.indexOf(x)) - (want.indexOf(y) < 0 ? 99 : want.indexOf(y)) || x.localeCompare(y));
  list.forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); }); sel.value = localStorage.getItem('pbAssetClip') || list.find(n => /^run/.test(n)) || list[0] || ''; }
const clock = new THREE.Clock();
function stopPlay() { const P = A.put; if (!P.play) return; P.play.mixer.stopAllAction(); showGroup.remove(P.play.scene); if (P.tgt && A.tab === 'put') showGroup.add(P.tgt.view); P.play = null; $('playBtn').setAttribute('aria-pressed', false); $('playBtn').textContent = 'Play'; traceShow(); }
async function play() { const P = A.put; if (P.play) { stopPlay(); return; } if (!P.tgt || !P.recipe) { status('Put an asset on a model first.', true); return; } if (!CLIPS.gl) await fillClips(); const name = $('clipSel').value, clip = CLIPS.gl && CLIPS.gl.animations.find(c => c.name === name); if (!clip) { status('No game move to play.', true); return; }
  status('Building the new body as the game does…'); const gl = await c3dParse(P.tgt.buf.slice(0)); ctTag(gl.scene); ctGraftApply(gl.scene, P.recipe); if (P.tgt.rig) { try { rfApply(gl.scene, P.tgt.rig); } catch (e) { console.warn(e); } }
  let c = null; try { c = rtClips([clip], CLIPS.gl.scene, gl.scene)[name]; } catch (e) { status('Could not fit ' + name + ' to this body: ' + e.message, true); return; }
  gl.scene.traverse(o => { if (o.isMesh) o.frustumCulled = false; });   // a clip that carries the body off its rest box must not cull it
  const mixer = new THREE.AnimationMixer(gl.scene); mixer.clipAction(c).play(); showGroup.remove(P.tgt.view); showGroup.add(gl.scene); P.play = {scene: gl.scene, mixer}; traceShow();
  localStorage.setItem('pbAssetClip', name); $('playBtn').setAttribute('aria-pressed', true); $('playBtn').textContent = 'Stop'; status('Playing ' + name + ' on the new body (as the game builds it). Stop goes back to the fitting view.'); }
$('playBtn').onclick = play; $('clipSel').onchange = () => { if (A.put.play) { stopPlay(); play(); } };
async function saveBody() { const P = A.put, t = P.tgt; if (!t || !P.recipe) { status('Put an asset on a model first.', true); return; } if (!A.dir) { status('Pick the characters folder first (top left).', true); return; }
  const name = cleanName($('bodyName').value); if (!name) { status('Give the new body a name.', true); return; } const path = CT_BODY_DIR + '/' + name + '.glb';
  if (path === t.path) { status('That is the model it is made from: give the new body another name.', true); return; }
  if (await exists(path) && await PBSync.ask(path + ' exists. Replace it? (The old one goes to _backups.)', ['Replace', 'Cancel']) !== 0) return;
  stopPlay(); status('Saving ' + path + '…'); A.saving = true;   // (a refit while the model is out in the export would see it empty)
  try { const un = t.view !== t.scene ? ctGraftApply(t.scene, P.recipe) : null, X = ctExportScene(t.gl); let buf; lightPart(false); try { buf = await ctExport(X.ex, X.clips(t.gl.animations)); } finally { X.done(); lightPart(); if (un) un(); }   // the file = the plain model + the part (the view shows it as the rig file builds it)
    const B = A.models.find(m => m.file === t.path), from = {format: CT_BODY_FORMAT, version: CT_VERSION, name, from: t.path, sex: (B && B.sex) || P.asset.meta.sex || '', made: new Date().toISOString().slice(0, 10),
      parts: [Object.assign({asset: P.assetPath}, (({bone, off, turn, fit, size, thick, blend, mirror, match, tint, paint}) => ({bone, off, turn, fit, size, thick, blend, mirror, match, tint, paint}))(opts()), {kept: [...P.keep]})]};
    { const prev = t.path.startsWith(CT_BODY_DIR + '/') ? await load(t.path.replace(/\.glb$/i, '.json')) : null; if (prev) { try { const j = JSON.parse(new TextDecoder().decode(prev)); from.from = j.from || from.from; from.sex = j.sex || from.sex; from.parts = (j.parts || []).concat(from.parts); } catch (e) {} } }
    // (a body saved over one that had a rig file, from a model without one: the old rig file goes to _backups)
    PBSync.hold(); try { await writeFile(path, buf); if (t.rigTxt) await writeFile(rigPath(path), t.rigTxt); else { const h = await dirHandle(CT_BODY_DIR), f = name + '.rig.json'; try { await h.getFileHandle(f); await PBSafe.backupFile(h, f); await h.removeEntry(f); } catch (e) {} } await writeFile(CT_BODY_DIR + '/' + name + '.json', JSON.stringify(from, null, 1)); } finally { PBSync.release(); }
    await scanModels(); status('Saved ' + path + ' (' + (buf.byteLength / 1048576).toFixed(1) + ' MB)' + (t.rigTxt ? ' + its rig file' : '') + '. Character Studio (Base tab), Rig Studio, Weight Studio, Face Studio and Rig Forge list it; pick it here as a model to add more parts.'); }
  catch (e) { console.error(e); status('Save failed: ' + e.message, true); } finally { A.saving = false; } }
$('saveBody').onclick = saveBody;

/* ---------------------------------------------------------------- tabs, HUD, keys, start */
function setTab(t) { A.tab = t; $('tabCut').setAttribute('aria-selected', t === 'cut'); $('tabPut').setAttribute('aria-selected', t === 'put'); $('cutPane').hidden = t !== 'cut'; $('putPane').hidden = t !== 'put';
  stopPlay(); showGroup.clear(); lineGroup.clear(); if (t !== 'put' && A.put.blendOn) blendOn(false); setTool(A.tool);
  if (t === 'cut') { if (A.src) { A.src.disp.forEach(d => showGroup.add(d.mesh)); drawLines(); } }
  else { if (A.put.tgt) showGroup.add(A.put.tgt.view); drawPut(); if (!CLIPS.gl) fillClips(); }
  view('front'); drawHud(); tracePlace(); traceShow(); localStorage.setItem('pbAssetTab', t); }
$('tabCut').onclick = () => setTab('cut'); $('tabPut').onclick = () => setTab('put');
function drawHud() { const h = $('hud'); if (A.tab === 'cut') { const s = A.src; h.innerHTML = s ? '<b>' + esc(stem(s.path)) + '</b> · ' + (A.tool === 'draw' ? 'Draw: drag along the skin' : 'Pick: click a side') + '<br>' + s.loops.length + ' loop' + (s.loops.length === 1 ? '' : 's') + (s.open ? ' + 1 open line' : '') : ''; }
  else { const P = A.put; h.innerHTML = P.tgt ? '<b>' + esc(stem(P.tgt.path)) + '</b>' + (P.asset ? ' + ' + esc(P.asset.meta.name || 'part') : '') + (P.play ? '<br>Playing (as the game builds it)' : '') : ''; } }
$('vFront').onclick = () => view('front'); $('vSide').onclick = () => view('side'); $('vBack').onclick = () => view('back'); $('vPart').onclick = framePart;
window.addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName) && !e.ctrlKey) return; const k = e.key.toLowerCase();
  if (e.ctrlKey && k === 's') { e.preventDefault(); (A.tab === 'cut' ? saveAsset : saveBody)(); return; }
  if (e.ctrlKey && k === 'z' && /INPUT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName) && /text|search|^$/.test(document.activeElement.type || '')) return;   // undo the typing, not the loop
  if (e.ctrlKey && k === 'z') { e.preventDefault(); if (A.tab === 'cut') undo(); else blendUndo(); return; }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (k === '1') view('front'); else if (k === '2') view('side'); else if (k === '3') view('back'); else if (k === 'f') framePart();
  else if (A.tab === 'cut') { if (k === 'd') setTool('draw'); else if (k === 'p') setTool('pick'); else if (k === 'e') eraserOn(); else if ((k === '[' || k === ']') && A.tool === 'erase') { const v = Math.max(.3, Math.min(15, +$('eraseR').value * (k === ']' ? 1.25 : .8))); $('eraseR').value = $('eraseRN').value = v.toFixed(1); } else if (k === 'enter') closeLoop(); else if (k === 'escape') clearCut(); else if (k === 'r') { $('showRest').checked = !$('showRest').checked; restMat.visible = $('showRest').checked; } else if (k === 'backspace') { e.preventDefault(); undo(); } else return; drawHud(); }
  else if (A.tab === 'put' && k === 'b') blendOn(!A.put.blendOn); else if (A.tab === 'put' && A.put.blendOn && (k === '[' || k === ']')) { const v = Math.max(.5, Math.min(15, +$('bR').value * (k === ']' ? 1.25 : .8))); $('bR').value = v.toFixed(1); $('bRN').value = v.toFixed(1); }
  else if (k === ' ') { e.preventDefault(); play(); } });
function frame() { requestAnimationFrame(frame); const dt = Math.min(.05, clock.getDelta()); if (drag.on) dragTick(); if (A.put.play) A.put.play.mixer.update(dt); ctl.update(); renderer.render(scene, cam); }
const inFrame = () => { try { return window.self !== window.top; } catch (e) { return true; } };
async function useDir(h) { A.dir = h; $('reconnect').hidden = true; await startUp(); }
async function startUp() { await scanModels(); await scanAssets(); const pr = PBEditIn.params(), want = PBEditIn.take('base') || (/\.glb$/i.test(pr.file) ? PBEditIn.take('file') : '');
  const src = want || localStorage.getItem('pbAssetSrc') || 'bases/supplied_bases/Mannequin_Female.glb'; fillModelSel($('srcSel'), src); fillModelSel($('tgtSel'), localStorage.getItem('pbAssetTgt') || 'bases/supplied_bases/Mannequin_Male.glb');
  await openSrc($('srcSel').value); const ap = localStorage.getItem('pbAssetPut'); if (ap && A.assets.some(a => a.file === ap)) await pickAsset(ap); else if (A.assets[0]) await pickAsset(A.assets[0].file);
  await openTgt($('tgtSel').value); setTab(want ? 'cut' : localStorage.getItem('pbAssetTab') === 'put' ? 'put' : 'cut'); }
$('dirBtn').onclick = () => { if (window.showDirectoryPicker && !inFrame()) window.showDirectoryPicker({id: 'pbchars', mode: 'readwrite'}).then(h => { db('readwrite', st => st.put(h, 'dir')).catch(() => {}); useDir(h); })
    .catch(e => { if (e && e.name !== 'AbortError') status('Could not open the folder: ' + e.message, true); });
  else status('This browser cannot open a folder: use Edge or Chrome.', true); };
(async function start() { resize(); requestAnimationFrame(frame);
  let h = null; if (window.showDirectoryPicker && window.indexedDB && !inFrame()) { try { h = await db('readonly', st => st.get('dir')); } catch (e) {} }
  if (h && h.queryPermission && await h.queryPermission({mode: 'readwrite'}) === 'granted') { await useDir(h); return; }
  if (h) { const b = $('reconnect'); b.textContent = 'Reconnect “' + h.name + '”'; b.hidden = false; b.onclick = () => h.requestPermission({mode: 'readwrite'}).then(p => { if (p === 'granted') useDir(h); }); }
  await startUp(); })();

/* live sync (js/livesync.js): the model being cut, the model a part is on, its rig file and the asset are watched; saved in
   another studio -> reloaded here (asks first when lines are drawn) */
PBSync.watch({dir: () => A.dir, files: () => { const L = []; if (A.src) L.push(A.src.path, rigPath(A.src.path)); if (A.put.tgt) L.push(A.put.tgt.path, rigPath(A.put.tgt.path)); if (A.put.assetPath) L.push(A.put.assetPath); return L; },
  onChange: async ch => { const s = A.src;
    if (s && (ch.includes(s.path) || ch.includes(rigPath(s.path)))) { const drawn = s.loops.length || (s.open && s.open.nodes.length);
      if (!drawn || await PBSync.ask(PBSync.name(s.path) + ' was saved in another studio. Reload it here? The lines drawn on it are lost.', ['Reload', 'Keep mine']) === 0) { await openSrc(s.path); if (A.tab !== 'cut') setTab(A.tab); } }
    const t = A.put.tgt; if (t && (ch.includes(t.path) || ch.includes(rigPath(t.path)))) { await openTgt(t.path); status('Reloaded ' + PBSync.name(t.path) + ': saved in another studio.'); }
    if (A.put.assetPath && ch.includes(A.put.assetPath)) await pickAsset(A.put.assetPath); }});
PBEditIn.mount({self: 'assetstudio', at: document.querySelector('.bar h1'), status,
  context: () => { const p = A.tab === 'put' && A.put.tgt ? A.put.tgt.path : A.src ? A.src.path : ''; return {base: /^bases\//.test(p) ? p : '', file: p, action: ''}; },
  dirty: () => false, save: async () => true});
window.AS = A;   // for checks from the console

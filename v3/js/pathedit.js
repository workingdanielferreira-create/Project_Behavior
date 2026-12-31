'use strict';
/* FX Studio 3D "Drawn path" (Mr D 2026-12-31): the editor over the shared maths of drawpath.js. Draw a line in the 3D
   view for the selected effect or for the body: paint it with the left button or click points, drag a point to move it (Shift = level), 10 ms strokes show
   the speed, checkpoints slide along the line (retime) and can start an effect or another action.
   PATHEDIT.init(api) from fxstudio3d.html; build() with its panels; frame() each drawn frame. */
window.PATHEDIT = (function () {
const P = window.PATH3D, THREE = window.THREE;
let A = null, $, target = 'fx', drawing = false, autoBody = false, sel = null, drag = null, down = null, shown = false, key = '';
const EASE_NAMES = {linear: 'steady', in: 'speed up (ease in)', out: 'slow down (ease out)', inout: 'ease in and out'};
const ANCH_NAMES = {me: 'follows me', target: 'follows the target', spot: 'stays where put'};
const grp = new THREE.Group(), handles = new THREE.Group(), v3 = () => new THREE.Vector3();
const lineMat = col => new THREE.LineBasicMaterial({color: col, transparent: true, depthTest: false});
const ticksObj = new THREE.LineSegments(new THREE.BufferGeometry(), lineMat(0x2fc4ff)); ticksObj.renderOrder = 12; ticksObj.frustumCulled = false;
const orange = new THREE.MeshBasicMaterial({color: 0xff7a30, depthTest: false, transparent: true});
let tube = null, head = null, playDot = null;
const geo = {pt: new THREE.SphereGeometry(1, 14, 10), corner: new THREE.OctahedronGeometry(1.35), ring: new THREE.SphereGeometry(1.5, 14, 10), cone: new THREE.ConeGeometry(0.9, 2.6, 12)};
const mats = {};
const mat = (c, order) => mats[c + '|' + order] || (mats[c + '|' + order] = new THREE.MeshBasicMaterial({color: c, depthTest: false, transparent: true}));

/* ---- the data ---- */
const fxNow = () => A.curFx();
const bodyMove = () => A.S.F && A.S.act && (A.aset(A.S.act) || {}).move3d;
function raw() { if (!A.S.F) return null; if (target === 'body') { const m = bodyMove(); return m && m.draw || null; } const e = fxNow(); return e && e.fx3d && e.fx3d.path || null; }
const cur = () => { const r = drag && drag.c || raw(); return r ? (drag && drag.c ? r : P.cfg(r)) : null; };
function store(c) {
  if (target === 'body') putBody(c);
  else { const e = fxNow(); if (e) e.fx3d = Object.assign({}, e.fx3d || {}, {path: c}); }
}
// the body follows its line only once it is one (2+ points); what it did before is kept for "Delete path"
function putBody(c) {
  const m = A.bodyMove(); m.draw = c;
  if (c && c.pts.length >= 2) { if (m.path !== 'drawn') m.draw_prev = {path: m.path, enabled: m.enabled, frame: m.frame}; m.path = 'drawn'; m.enabled = true; m.frame = 'target'; }
  else if (m.path === 'drawn') { Object.assign(m, m.draw_prev || {path: 'line', enabled: false}); delete m.draw_prev; }
}
// "both": the same line for the other one. An effect runs 0.9 m over the feet line, where the body's centre is.
function copyAcross() {
  const c = P.cfg(raw() || {}), toBody = target === 'fx'; if (c.pts.length < 2 || (!toBody && !fxNow())) return;
  A.pushUndo();
  const old = toBody ? (bodyMove() || {}).draw : (fxNow().fx3d || {}).path; c.cks = old ? P.cfg(old).cks : [];   // the other one keeps its own checkpoints
  // the body stays out of the ground; 'me' becomes 'spot' so the two trace one line instead of adding up
  c.pts.forEach(q => { q.p[1] = Math.round((toBody ? Math.max(0, q.p[1] - 0.9) : q.p[1] + 0.9) * 1000) / 1000; if (q.a === 'me') q.a = 'spot'; });
  if (toBody) putBody(c); else { const e = fxNow(); e.fx3d = Object.assign({}, e.fx3d || {}, {path: c}); }
  target = toBody ? 'body' : 'fx'; sel = null; setDrawing(false); A.changed(false); A.buildForms();
}
// change the path as one undo step; fn(c) edits a filled copy
function edit(fn) {
  if (!A.S.F || (target === 'fx' && !fxNow())) return;
  const c = P.cfg(raw() || {}); if (fn(c) === false) return;
  A.pushUndo(); store(P.cfg(c)); A.changed(false); build();
}
// a new path starts where the thing is: the body's feet, or the effect's start point
const slashNow = () => { if (target !== 'fx') return null; const e = fxNow(), k = e && window.FX3D && FX3D.cfg3d(e); return k && window.SLASHPROP3D && SLASHPROP3D.isSlash(FXK.normalize(JSON.parse(JSON.stringify(e))), k) ? k : null; };
function seed(c) {
  if (c.pts.length) return;
  if (slashNow()) { c.ms = Math.max(120, Math.round(slashNow().sl_sweep_ms)); return; }   // a slash is exactly what is painted
  c.ms = target === 'body' ? A.actDur(A.S.act) : 500;   // a new body path fits its action
  if (target === 'body') c.pts.push({p: [0, 0, 0], a: 'me', c: false});
  else { const e = fxNow(), fr = frame(), b = e && A.fxBase(e); c.pts.push({p: b ? P.local([b.x, b.y, b.z], 'me', fr) : [0, 0.9, 0], a: 'me', c: false}); }
}
/* the line's frame as the preview starts it: where the fighter stands when the effect begins (the body moves first) */
function frame() {
  const t = A.timing(A.S.act), e = target === 'fx' && fxNow(), ms = e ? Math.max(0, +e.start_frame || 0) * t.fms : 0;
  const pl = A.plan(), S = e && pl ? pl.at(Math.min(ms, pl.total)) : A.figFeet(), T = A.dummyFeet();
  return P.frame(S, T, null);
}
const startMs = c => { const t = A.timing(A.S.act), e = target === 'fx' && fxNow(), m = bodyMove();
  return (e ? Math.max(0, +e.start_frame || 0) * t.fms : Math.max(0, +(m && m.from_frame) || 0) * t.fms) + c.delay_ms; };

/* ---- panel ---- */
function el(tag, attrs, kids) { const d = document.createElement(tag); for (const k in attrs || {}) if (k.startsWith('on')) d[k] = attrs[k]; else if (k === 'text') d.textContent = attrs[k]; else d.setAttribute(k, attrs[k]);
  (kids || []).forEach(x => x && d.appendChild(typeof x === 'string' ? document.createTextNode(x) : x)); return d; }
const row = (label, ...kids) => el('div', {class: 'row'}, [el('label', {text: label}), el('div', {class: 'pair'}, kids)]);
const select = (opts, val, on, title) => { const s = el('select', {title: title || '', onchange: () => on(s.value)}); opts.forEach(o => s.appendChild(el('option', {value: o[0], text: o[1]}))); s.value = val; return s; };
const number = (val, on, step, title) => { const i = el('input', {type: 'number', step: step || 1, title: title || '', onchange: () => on(+i.value || 0)}); i.value = val; return i; };
const button = (text, on, title, pressed) => el('button', Object.assign({type: 'button', text, onclick: on, title: title || ''}, pressed == null ? {} : {'aria-pressed': String(pressed)}));
const check = (val, on, title) => { const i = el('input', {type: 'checkbox', title: title || '', onchange: () => on(i.checked)}); i.checked = !!val; return i; };
const easeSel = (val, on) => select(P.EASES.map(k => [k, EASE_NAMES[k]]), val, on, 'Pace of this section');
// a body target chosen only because there was no effect gives way once there is one
function backToFx() { if (autoBody && fxNow()) { target = 'fx'; autoBody = false; if (drawing) A.status('Draw: now drawing for this effect.'); } }
function setDrawing(on) {
  if (on && !A.S.F) A.status('Draw path: load your game folder and pick a character first.');
  backToFx();
  if (on && target === 'fx' && !fxNow()) { target = 'body'; autoBody = true; }   // no effect here: draw for the body rather than doing nothing
  // while drawing, the left button paints; the right button turns the view
  A.orbit.mouseButtons.RIGHT = on && A.S.F ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
  drawing = on && !!A.S.F && (target === 'body' || !!fxNow()); down = drag = null;
  const b = $('vDraw'); if (b) b.setAttribute('aria-pressed', String(drawing));
  if (drawing) { $('gizmo').value = ''; A.tc.detach(); $('secPath').classList.remove('folded');
    if (!raw()) edit(c => { seed(c); }); A.status((autoBody ? 'No effect selected: drawing for your BODY. ' : '') + 'Draw: hold the left button and paint the line (Shift = flat, for circling) · click = one point · drag from the end to carry on, drag another point to move it · click the line = checkpoint · right button turns the view · Esc = stop.'); }
  build();
}
function build() {
  if (!A) return; const box = $('pathForm'); if (!box) return; box.textContent = '';
  const c = cur(), e = fxNow(), can = !!A.S.F && (target === 'body' || !!e);
  const dot = c && c.pts.length > 1 ? dots(c) : null, len = c ? Math.round(P.total(c, dot)) : 0;
  $('pathOut').textContent = c && c.pts.length > 1 ? (c.on ? len + ' ms · ' + c.pts.length + ' points' : 'off') : '';
  box.appendChild(row('Path for', select([['fx', 'this effect' + (e ? ' (' + (e.name || e.prim) + ')' : '')], ['body', 'my body (this action)']], target, v => { target = v; autoBody = false; sel = null; setDrawing(false); }, 'What travels the line')));
  if (!can) { box.appendChild(el('p', {class: 'note', text: 'Pick an effect of this action first, or choose "my body".'})); return; }
  box.appendChild(el('div', {class: 'btns'}, [button(drawing ? 'Stop drawing' : 'Draw in the view', () => setDrawing(!drawing), 'Add and move points in the 3D view', drawing),
    c ? button('Delete path', () => { sel = null; setDrawing(false); A.pushUndo(); if (target === 'body') putBody(null); else { const x = fxNow(); if (x.fx3d) delete x.fx3d.path; } A.changed(false); A.buildForms(); }) : null]));
  if (slashNow()) box.appendChild(el('p', {class: 'note', text: 'Your line is the slash: it is the blade\'s edge and it cuts the way you painted it. Style, colour and width stay under Slash FX.'}));
  if (!c) return;
  if (slashNow()) box.appendChild(row('Turn the blade (°)', number(c.roll_deg, v => edit(q => { q.roll_deg = v; }), 15, 'Rolls the blade round your line: flat, upright, facing in or out')));
  if (c.pts.length > 1 && (target === 'body' ? e : true)) box.appendChild(el('div', {class: 'btns'}, [button(target === 'fx' ? 'Use this line for my body too' : 'Use this line for the effect too' + (e ? ' (' + (e.name || e.prim) + ')' : ''), copyAcross, 'Copies the points and timing (the other keeps its own checkpoints); the effect runs where the body\'s centre is')]));
  if (target === 'fx' && e && window.FX3D) { const k = FX3D.cfg3d(e), fx = FXK.normalize(JSON.parse(JSON.stringify(e)));
    const bad = (window.EBLADE3D && EBLADE3D.isSwarm(fx, k)) || (window.CLEAVE3D && CLEAVE3D.isCleave(fx, k)) || (window.FLAME3D && FLAME3D.isFlame(fx, k));
    if (bad) box.appendChild(el('p', {class: 'note', text: 'This effect (blade swarm, ground cleave or black flame) places itself and does not follow a drawn path.'})); }
  const m = bodyMove();
  if (target === 'body' && c.pts.length > 1 && m && m.enabled && m.path === 'drawn') { const need = startMs(c) + len, dur = A.actDur(A.S.act);
    if (need > dur) box.appendChild(el('p', {class: 'note', text: 'The action ends at ' + dur + ' ms, before the path does (' + Math.round(need) + ' ms). The body stops following there: shorten the travel time.'})); }
  if (c.pts.length < 2) box.appendChild(el('p', {class: 'note', text: 'Add at least one more point: the line starts moving things once it has two.'}));
  box.appendChild(row('Start to end (ms)', number(len, v => edit(q => { P.setTotal(q, v, dots(q)); }), 100, 'How long it takes from the first point to the last: large = stretched out. Each blue stroke is 10 ms')));
  box.appendChild(row('Start delay (ms)', number(c.delay_ms, v => edit(q => { q.delay_ms = v; }), 10)));
  box.appendChild(row('Pace (last section)', easeSel(c.ease, v => edit(q => { q.ease = v; })), number(c.str, v => edit(q => { q.str = v; }), 5, 'Ease strength, 0 to 100')));
  if (target === 'fx') {
    if (!slashNow()) box.appendChild(row('Face along line', check(c.face, v => edit(q => { q.face = v; }), 'Turn the effect to point the way it is going')));
    box.appendChild(row('Wait at the end (ms)', number(c.hold_ms, v => edit(q => { q.hold_ms = v; }), 100, 'How long it lasts on the last point after arriving')));
    if (!slashNow()) box.appendChild(row('At the end', select([['vanish', 'vanishes'], ['stay', 'stays its own life']], c.end, v => edit(q => { q.end = v; }))));
    box.appendChild(row('Copies', number(c.copies, v => edit(q => { q.copies = v; }), 1, 'The effect replicates itself: this many ride the line (1 = just itself, up to 24)'),
      el('span', {class: 'note', text: 'every (ms)'}), number(c.gap_ms, v => edit(q => { q.gap_ms = v; }), 20, 'Time between one copy and the next')));
    box.appendChild(row('Copy spread (m)', number(c.spread_m, v => edit(q => { q.spread_m = v; }), 0.05, 'Several copies of one effect: each rides its own seeded offset from the line')));
  }
  box.appendChild(el('p', {class: 'note', text: 'Checkpoints: drag along the line to retime, or type the time. Each one can start something.'}));
  const effects = A.fxOf(A.S.act).map(p => p[0]).filter(x => x.id && x !== (target === 'fx' ? e : null)), acts = A.actions().filter(n => n !== A.S.act);
  c.cks.forEach((k, i) => {
    const then = k.renew ? 'renew' : k.leave ? 'leave' : k.fx ? 'fx:' + k.fx : k.act ? 'act:' + k.act : '';
    const self = target !== 'fx' ? [] : [['renew', 'renew: this effect starts again here']].concat(slashNow() ? [] : [['leave', 'replicate: leave a copy here']]);
    box.appendChild(row('◎ ' + (i + 1) + ' at (ms)', number(Math.round(P.toReal(c, k.t, dot)), v => edit(q => { P.timeCk(q, i, P.toLine(q, v, dots(q))); }), 10), button('×', () => { sel = null; edit(q => { q.cks.splice(i, 1); }); }, 'Remove this checkpoint')));
    box.appendChild(row('Pace before it', easeSel(k.ease, v => edit(q => { q.cks[i].ease = v; })), number(k.str, v => edit(q => { q.cks[i].str = v; }), 5, 'Ease strength, 0 to 100')));
    box.appendChild(row('Then', select([['', 'nothing']].concat(self, effects.map(x => ['fx:' + x.id, 'start effect: ' + (x.name || x.prim)]), acts.map(n => ['act:' + n, 'begin action: ' + n])), then,
      v => edit(q => { q.cks[i].fx = v.startsWith('fx:') ? v.slice(3) : ''; q.cks[i].act = v.startsWith('act:') ? v.slice(4) : ''; q.cks[i].renew = v === 'renew'; q.cks[i].leave = v === 'leave'; }), 'An effect started here no longer plays on its own start frame. A new action is shown in the game only')));
  });
  box.appendChild(el('div', {class: 'btns'}, [button('+ Checkpoint at playhead', () => edit(q => { const s = P.atT(q, A.S.k * 16 - startMs(q), dots(q)); if (P.addCk(q, s > 0.01 && s < 0.99 ? s : 0.5) < 0) return false; }))]));
  if (c.pts.length) {
    box.appendChild(el('p', {class: 'note', text: 'Points (metres: forward to the target, up from the feet, right).'}));
    c.pts.forEach((q, i) => {
      const xyz = [0, 1, 2].map(j => number(q.p[j], v => edit(z => { z.pts[i].p[j] = v; }), 0.1, ['forward', 'up', 'side'][j]));
      box.appendChild(row((sel && sel.kind === 'pt' && sel.i === i ? '▶ ' : '') + '● ' + (i + 1), ...xyz));
      box.appendChild(row('', select(P.ANCH.map(a => [a, ANCH_NAMES[a]]), q.a, v => edit(z => { const fr = frame(), w = P.world(z.pts[i], fr); z.pts[i].a = v; z.pts[i].p = P.local(w, v, fr); })),
        check(q.c, v => edit(z => { z.pts[i].c = v; }), 'Sharp corner'), el('span', {class: 'note', text: 'corner'}),
        button('×', () => { sel = null; edit(z => { z.pts.splice(i, 1); }); }, 'Remove this point')));
      box.appendChild(row('', ...(i ? [check(q.snap, v => edit(z => { z.pts[i].snap = v; }), 'Jump here instantly from the point before'), el('span', {class: 'note', text: 'snap here'})] : []),
        el('span', {class: 'note', text: 'wait (ms)'}), number(q.wait_ms, v => edit(z => { z.pts[i].wait_ms = v; }), 100, 'Stop at this point this long')));
    });
  }
}

/* ---- freehand ---- */
// keep only the points that shape the stroke (screen pixels), so it stays easy to edit
function thin(s, eps) {
  if (s.length < 3) return s;
  const a = s[0], b = s[s.length - 1], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
  let far = 0, at = 0;
  for (let i = 1; i < s.length - 1; i++) { const d = l > 1 ? Math.abs((s[i].x - a.x) * dy - (s[i].y - a.y) * dx) / l : Math.hypot(s[i].x - a.x, s[i].y - a.y); if (d > far) { far = d; at = i; } }
  return far > eps ? thin(s.slice(0, at + 1), eps).slice(0, -1).concat(thin(s.slice(at), eps)) : [a, b];
}
// the stroke so far, added to the path's end
function paint(ev, x, y) {
  if (!drag) {
    const c = P.cfg(raw() || {}), fr = frame(); seed(c);
    const last0 = c.pts[c.pts.length - 1], end = last0 ? vec(P.world(last0, fr)) : vec([fr.S[0], fr.S[1] + 1, fr.S[2]]);
    drag = {kind: 'paint', base: c, fr, at: end, c: null, s: []};
    const p0 = onPlane({clientX: ev.clientX - (x - down.x), clientY: ev.clientY - (y - down.y)}, end, down.level);
    if (p0) drag.s.push({x: down.x, y: down.y, w: p0});
  }
  const last = drag.s[drag.s.length - 1];
  if (last && Math.hypot(x - last.x, y - last.y) < 3) return;
  const w = onPlane(ev, drag.at, down.level); if (!w) return;
  drag.s.push({x, y, w});
  const c = P.cfg(drag.base), a = c.pts.length ? c.pts[c.pts.length - 1].a : 'me', end = screen(drag.at);
  let add = thin(drag.s, 5);
  if (c.pts.length && Math.hypot(add[0].x - end[0], add[0].y - end[1]) < 14) add = add.slice(1);
  add.forEach(q => c.pts.push({p: P.local([q.w.x, q.w.y, q.w.z], a, drag.fr), a, c: false}));
  drag.c = c;
}

/* ---- the view ---- */
function screen(w) { const p = w.clone().project(A.cam), r = A.cvs.getBoundingClientRect(); return [(p.x + 1) / 2 * r.width, (1 - p.y) / 2 * r.height, p.z < 1]; }
const vec = a => new THREE.Vector3(a[0], a[1], a[2]);
const dots = c => P.build(c, frame()).dotFrac;
function world() { const c = cur() || (drawing ? P.cfg({}) : null); if (!c) return null; const fr = frame(), pts = c.pts.map(q => vec(P.world(q, fr))); return {c, fr, pts, cv: P.build(c, fr)}; }
function hit(x, y) {
  const w = world(); if (!w) return null;
  const near = (p, r) => { const s = screen(p); return s[2] && Math.hypot(s[0] - x, s[1] - y) < r; };
  for (let i = 0; i < w.c.cks.length; i++) if (near(vec(w.cv.at(w.c.cks[i].s)), 13)) return {kind: 'ck', i, w};
  for (let i = w.pts.length - 1; i >= 0; i--) if (near(w.pts[i], 13)) return {kind: 'pt', i, w};
  if (w.pts.length > 1) { const n = lineNearest(w.cv, x, y); if (n.d < 10) return {kind: 'line', s: n.s, w}; }
  return {kind: 'none', w};
}
const lineNearest = (cv, x, y) => P.nearest(cv, a => { const s = screen(vec(a)); return s[2] ? Math.hypot(s[0] - x, s[1] - y) : 1e9; });
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
// where the mouse is on a plane through `at`: facing the camera (any height), or level (Shift)
function onPlane(ev, at, level) {
  const r = A.cvs.getBoundingClientRect(); ndc.set((ev.clientX - r.left) / r.width * 2 - 1, 1 - (ev.clientY - r.top) / r.height * 2);
  ray.setFromCamera(ndc, A.cam);
  const n = level ? new THREE.Vector3(0, 1, 0) : A.cam.getWorldDirection(v3()).negate(), pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, at), out = v3();
  return ray.ray.intersectPlane(pl, out) ? out : null;
}
const xy = ev => { const r = A.cvs.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
function pointerDown(ev) {
  if (!drawing || ev.button !== 0) return;
  const [x, y] = xy(ev), h = hit(x, y);
  down = {x, y, h, ctrl: ev.ctrlKey || ev.metaKey || ev.altKey};
  if (!h) return;
  down.level = ev.shiftKey;
  ev.stopImmediatePropagation(); ev.preventDefault();
  A.cvs.setPointerCapture(ev.pointerId);
  if (h.w.pts.length < 2 && h.kind !== 'ck') return;   // only the start point so far: dragging from it paints too
  if (h.kind === 'pt' || h.kind === 'ck') { sel = {kind: h.kind, i: h.i}; drag = {kind: h.kind, i: h.i, c: null, fr: h.w.fr, at: h.kind === 'pt' ? h.w.pts[h.i] : null}; }
}
function pointerMove(ev) {
  if (!drawing || !down) return;
  const [x, y] = xy(ev);
  // a drag from the line's end carries the line on (Ctrl moves the end point instead)
  if (drag && drag.kind === 'pt' && !drag.c && !down.ctrl && drag.i === down.h.w.pts.length - 1 && Math.hypot(x - down.x, y - down.y) >= 5) drag = null;
  if ((!drag && Math.hypot(x - down.x, y - down.y) >= 5) || (drag && drag.kind === 'paint')) { paint(ev, x, y); return; }
  if (!drag || (!drag.c && Math.hypot(x - down.x, y - down.y) < 4)) return;
  if (!drag.c) { drag.c = P.cfg(raw()); A.pushUndo(); }
  if (drag.kind === 'ck') {   // only the stretch round where it is: on a spiral the loop behind is just as close on screen
    const cv = P.build(drag.c, drag.fr), at = drag.c.cks[drag.i].s; let best = at, bd = Infinity;
    for (let i = 0; i < cv.pts.length; i++) { const f = cv.cum[i] / (cv.len || 1); if (Math.abs(f - at) > 0.06) continue;
      const sc = screen(vec(cv.pts[i])), d = Math.hypot(sc[0] - x, sc[1] - y); if (d < bd) { bd = d; best = f; } }
    P.moveCk(drag.c, drag.i, best); }
  else { const w = onPlane(ev, drag.at, ev.shiftKey); if (!w) return; drag.at = w; const q = drag.c.pts[drag.i]; q.p = P.local([w.x, w.y, w.z], q.a, drag.fr); }
}
function pointerUp(ev) {
  if (!drawing || !down) { down = drag = null; return; }
  const [x, y] = xy(ev), d = down, moved = Math.hypot(x - d.x, y - d.y) >= 5; down = null;
  if (drag && drag.kind === 'paint') { const c = drag.c; drag = null; if (c) { A.pushUndo(); sel = null; store(P.cfg(c)); A.changed(false); } build(); return; }
  if (drag && drag.c) { const c = drag.c; drag = null; store(P.cfg(c)); A.changed(false); build(); return; }
  drag = null;
  if (moved) return;
  if (!d.h) return;
  if (d.h.kind === 'line') {
    const w = d.h.w, s = d.h.s;
    if (d.ctrl) { let i = 0; while (i < w.cv.dotFrac.length - 1 && w.cv.dotFrac[i + 1] < s) i++;
      const at = w.cv.at(s), a = w.c.pts[i].a; edit(c => { c.pts.splice(i + 1, 0, {p: P.local(at, a, w.fr), a, c: false}); }); sel = {kind: 'pt', i: i + 1}; }
    else edit(c => { const i = P.addCk(c, s); if (i < 0) return false; sel = {kind: 'ck', i}; });
  } else if (d.h.kind === 'none') {
    const w = d.h.w, last = w.pts.length ? w.pts[w.pts.length - 1] : vec([w.fr.S[0], w.fr.S[1] + 0.9, w.fr.S[2]]);
    const at = onPlane(ev, last, ev.shiftKey); if (!at) return;
    edit(c => { seed(c); const a = c.pts.length ? c.pts[c.pts.length - 1].a : 'me'; c.pts.push({p: P.local([at.x, at.y, at.z], a, w.fr), a, c: false}); sel = {kind: 'pt', i: c.pts.length - 1}; });
  } else build();
}
function keyDown(ev) {
  if (!drawing) return;
  const tag = (ev.target && ev.target.tagName) || ''; if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  if (ev.key === 'Escape') { setDrawing(false); return; }
  if (!sel) return;
  if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); const s = sel; sel = null; edit(c => { (s.kind === 'pt' ? c.pts : c.cks).splice(s.i, 1); }); }
  else if (ev.key.toLowerCase() === 'c' && !ev.ctrlKey && !ev.metaKey && sel.kind === 'pt') edit(c => { if (c.pts[sel.i]) c.pts[sel.i].c = !c.pts[sel.i].c; });
}
function ball(kind, color, pos, r, order) { const m = new THREE.Mesh(geo[kind], mat(color, order)); m.position.copy(pos); m.scale.setScalar(r); m.renderOrder = order; handles.add(m); return m; }
function frameDraw() {
  if (!A) return;
  const w = A.S.F && A.S.act && (drawing || A.view.path) ? world() : null;
  grp.visible = !!(w && w.pts.length); if (!grp.visible) return;
  const {c, cv, pts} = w, px = p => A.cam.position.distanceTo(p) * 0.006;   // handle size that stays readable at any zoom
  const k = JSON.stringify([c.pts, c.cks, c.ms, c.delay_ms, c.ease, c.str, w.fr, sel, drawing]) + '|' + A.cam.position.toArray().map(x => x.toFixed(1));
  if (k !== key) {
    key = k; handles.clear(); if (tube) { grp.remove(tube); tube.geometry.dispose(); tube = null; }
    if (pts.length > 1 && cv.len > 0.01) {
      const curve = new THREE.CatmullRomCurve3(cv.pts.map(vec), false, 'catmullrom', 0);   // the sampled line itself
      curve.getPointAt = u => vec(cv.at(u)); curve.getPoint = curve.getPointAt; curve.getTangentAt = u => vec(cv.tan(u));
      tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(600, 40 * pts.length), 0.022, 6, false), orange); tube.renderOrder = 11; tube.frustumCulled = false; grp.add(tube);
      const pos = [], cam = A.cam.position, len = P.total(c, cv.dotFrac);
      if (len <= 20000) for (const t of P.ticks(Object.assign({}, c, {ms: len}), 10)) { const f = P.atT(c, t, cv.dotFrac), p = vec(cv.at(f)), side = vec(cv.tan(f)).cross(v3().subVectors(cam, p)).normalize().multiplyScalar(px(p) * 2.6);
        pos.push(...p.clone().add(side).toArray(), ...p.clone().sub(side).toArray()); }
      ticksObj.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const end = vec(cv.at(1)), cone = ball('cone', 0xff7a30, end, px(end) * 2, 13); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec(cv.tan(1)));
    } else ticksObj.geometry.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    pts.forEach((p, i) => ball(c.pts[i].c ? 'corner' : 'pt', sel && sel.kind === 'pt' && sel.i === i ? 0xffffff : i === 0 ? 0xff7a30 : c.pts[i].a === 'target' ? 0xff5a6a : c.pts[i].a === 'spot' ? 0x9aa4bd : 0xffb066, p, px(p) * (i === 0 ? 1.6 : drawing ? 1.2 : 0.8), 14));
    if (cv.len > 0.01) c.cks.forEach((q, i) => { const p = vec(cv.at(q.s)); ball('ring', 0xe0243a, p, px(p) * 1.1, 15); ball('pt', sel && sel.kind === 'ck' && sel.i === i ? 0xffffff : 0x6fd3ff, p, px(p) * 1.15, 16); });
    playDot = ball('pt', 0xffffff, v3(), 0.04, 17);
  }
  const ms = A.S.k * 16 - startMs(c);
  if (playDot) { playDot.visible = ms > 0 && ms <= P.total(c, cv.dotFrac) && cv.len > 0; if (playDot.visible) playDot.position.copy(vec(cv.at(P.atT(c, ms, cv.dotFrac)))); }
}

function init(api) {
  A = api; $ = api.$;
  grp.add(ticksObj, handles); api.scene.add(grp);
  api.cvs.addEventListener('pointerdown', pointerDown, true);
  api.cvs.addEventListener('pointermove', pointerMove);
  api.cvs.addEventListener('pointerup', pointerUp);
  document.addEventListener('keydown', keyDown);
  $('vDraw').onclick = () => setDrawing(!drawing);
}
// the studio switched action / effect / file
function reset() { sel = null; drag = down = null; backToFx(); if (drawing && target === 'fx' && !A.curFx()) setDrawing(false); }
const spanMs = () => { const m = bodyMove(); if (!m || !m.enabled || m.path !== 'drawn' || !P.active(m.draw)) return null; const c = P.cfg(m.draw), t = A.timing(A.S.act), a = Math.max(0, +m.from_frame || 0) * t.fms + c.delay_ms; return [a, a + P.total(c, dots(c))]; };
return {bodySpan: spanMs, init, build: () => build(), frame: () => frameDraw(), reset, get drawing() { return drawing; }, get target() { return target; }, set target(v) { target = v; autoBody = false; build(); }, screen: w => screen(w)};
})();

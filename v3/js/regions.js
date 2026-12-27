'use strict';
/* Regions (Daniel 2026-12-14): whole areas of the planet laid out as ONE place, so their pieces work together.
     urban  - ground flattened, a street grid (asphalt with lane marks + sidewalks, or dirt lanes in a village); buildings
              fill the blocks and face the streets, tall in the middle and low at the edge; an open plaza with a statue
              in the centre block (room to fight); street lamps, hydrants, bus shelters, street trees; cars parked along
              the kerbs and a few stopped in the lanes (solid, smashable).
     rural  - ground flattened, a patchwork of fields between dirt tracks: wheat (instanced tufts that sway in the
              wind), crop rows, ploughed soil; every field fenced with a gate towards the farmyard; the yard holds a barn,
              a silo, a farmhouse, hay bales and a tractor; hedgerow trees round the edge.
     swamp  - a wide shallow basin under murky water (always filled) dotted with islets; trees standing in the water,
              reeds along the edges, lily pads, fallen logs, mushrooms on the islets.
     desert - open sand: rows of soft dunes (no terrace layers), cacti, joshua trees and agave, dry grass, boulders.
     cave   - a tunnel cut into a mountain side, sloping down into a cavern under it. The mountain over it becomes a rock
              roof (built from the ground's own faces, so it matches the mountain) that turns see-through while the
              fight is inside; stalagmites, stalactites, glowing crystals.
   Synergy: each region keeps the loose scenery out of its ground (allow(): no rocks on the roads, no trees in the desert,
   reeds not rocks in the swamp) and paints the ground under it (tint(): sand, mud, paving, dark cave rock).
   Planned in world3d.js _buildTerrain (plan: ground shaping, lakes) and built after the ground (build). Art comes from
   the env kits (vehicles = Kenney Car Kit, CC0; metro, village, props, dunes, rocks, nature, jungle) with hand-made
   stand-ins while a kit is missing; kitsFor() lists what a world needs. */
const Regions = (function () {
const UP = new THREE.Vector3(0, 1, 0), V = () => new THREE.Vector3();
const ss = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

// ---------------------------------------------------------------- frames on the sphere
function frameAt(c, a0) { const t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(), t2 = V().crossVectors(c, t1);
  const e1 = t1.clone().multiplyScalar(Math.cos(a0 || 0)).addScaledVector(t2, Math.sin(a0 || 0)).normalize(); return {c: c.clone(), e1, e2: V().crossVectors(c, e1).normalize()}; }
// local metres (x along e1, z along e2) -> unit vector (azimuthal: arc metres)
function loc(F, x, z, R) { const d = Math.hypot(x, z); if (d < 1e-6) return F.c.clone(); const dir = F.e1.clone().multiplyScalar(x / d).addScaledVector(F.e2, z / d);
  return F.c.clone().multiplyScalar(Math.cos(d / R)).addScaledVector(dir, Math.sin(d / R)).normalize(); }
// spin for world.orient so the object's local +z (or +x) points along dir at u
function yawTo(u, dir, axis) { const q = new THREE.Quaternion().setFromUnitVectors(UP, u), f = (axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)).applyQuaternion(q);
  const d = dir.clone().addScaledVector(u, -dir.dot(u)); if (d.lengthSq() < 1e-12) return 0; d.normalize(); return Math.atan2(V().crossVectors(f, d).dot(u), f.dot(d)); }
const DIR = (F, ax) => ax === 'x' ? F.e1 : F.e2;

// ---------------------------------------------------------------- plan (inside world3d _buildTerrain)
const KITS = {city: ['vehicles', 'city', 'metro', 'rocks'], village: ['village', 'props', 'rocks'], rural: ['vehicles', 'props', 'village'], swamp: ['nature', 'jungle'], desert: ['dunes', 'rocks'], cave: ['rocks']};
const CITYISH = ['city', 'metropolis', 'scifi'];
function styleOf(G, theme) { return G.urban_style === 'city' || G.urban_style === 'village' ? G.urban_style : CITYISH.includes(theme) ? 'city' : 'village'; }
function kitsFor(cfg, theme) { const G = cfg && cfg.regions; if (!G || !G.enabled) return []; const s = new Set(), add = L => L.forEach(k => s.add(k));
  if (G.urban > 0) add(KITS[styleOf(G, theme)]); if (G.rural > 0) add(KITS.rural); if (G.swamp > 0) add(KITS.swamp); if (G.desert > 0) add(KITS.desert); if (G.caves > 0) add(KITS.cave);
  return [...s]; }

// one region of each type, laid out round c (shared by plan() and the Asset painter's planAt(); the random numbers are
// drawn in the same order as before, so generated worlds come out the same)
function caveInto(K, m, a, D, r, out) { const R = K.R, F = frameAt(m.c, 0);   // out = the regions so far (null = no checks: a painted cave)
  const cr = Math.max(7, Math.min(15, m.rad * .4)), mouth = loc(F, Math.cos(a) * (m.rad * .95 + 4), Math.sin(a) * (m.rad * .95 + 4), R), cc = loc(F, Math.cos(a) * m.rad * .1, Math.sin(a) * m.rad * .1, R);
  if (out && (Math.acos(Math.min(1, cc.y)) * R < K.flat + cr + 4 || out.some(o => o.c.angleTo(cc) * R < o.rad + cr + 6))) return null;
  const path = [], fl = [], N = 7, side = V().crossVectors(mouth, cc).normalize(), wob = r(-3, 3);
  for (let k = 0; k <= N; k++) { const t = k / N; let p = mouth.clone().lerp(cc, t).normalize(); if (k && k < N && side.lengthSq() > .5) p = p.addScaledVector(side, Math.sin(t * Math.PI) * wob / R).normalize();
    path.push(p); fl.push(-D * ss(t / .65)); }
  for (let k = 1; k <= N; k++) K.strip(path[k - 1], path[k], 6, fl[k - 1], fl[k], 3);
  K.strip(cc, cc, cr * 1.4, -D, -D, 3); K.smooth(cc, cr * 1.7); for (let k = 1; k < N; k += 2) K.smooth(path[k], 9);
  return {type: 'cave', c: cc, rad: cr, mr: m.rad, D, mouth, path, fl, w: 6, reach: mouth.angleTo(cc) * R + cr * 1.5}; }
function desertAt(K, c, rad, start, r, rnd, aIn) { const R = K.R, G = K.G;
  if (K.terrain) { const a0 = r(0, Math.PI), a = aIn == null ? a0 : aIn, F = frameAt(c, a), sp = r(9, 12), hD = Math.max(0, G.dune_height_m == null ? 2.2 : G.dune_height_m);   // rows of dunes across the wind
    if (hD > 0) for (let o = -rad + sp / 2; o < rad; o += sp) { const L = Math.sqrt(Math.max(0, rad * rad - o * o)) * .95; if (L < 6) continue; const ph = r(0, 6.28), amp = r(.75, 1.15); let prev = null, h0 = 0;
      for (let x = -L; x <= L + .01; x += 6) { const p = loc(F, x, o + Math.sin(x * .09 + ph) * sp * .3, R), tp = Math.max(0, 1 - (Math.hypot(x, o) / rad) ** 2), h = hD * amp * tp * (.7 + .3 * Math.sin(x * .2 + ph));
        if (prev) K.strip(prev, p, sp * .6, h0, h, 0); prev = p; h0 = h; } }
    K.smooth(c, rad * 1.12); }
  return {type: 'desert', c, rad, start}; }
function swampAt(K, c, rad, r, rnd) { const R = K.R;
  const F = frameAt(c, 0); K.add(c, rad * 1.3, -3, .6);   // a wide shallow basin: the water spreads out to about the region's edge
  for (let k = 0, m = Math.round(rad * rad / 75); k < m; k++) { const a = r(0, 6.28), d = rad * Math.sqrt(rnd()) * .85; K.add(loc(F, Math.cos(a) * d, Math.sin(a) * d, R), r(2.5, 5), r(3, 3.8), 1); }   // islets
  K.smooth(c, rad * 1.12); K.lake(c, rad * 1.05, {always: true, level: -.55, color: 0x5a6b3c, region: 'swamp'});
  return {type: 'swamp', c, rad, level: -.55}; }

function plan(K) {
  const G = K.G, R = K.R, rnd = K.rng, r = (a, b) => a + rnd() * (b - a), out = [], N0 = new THREE.Vector3(0, 1, 0);
  const randU = () => { const z = r(-1, 1), a = r(0, Math.PI * 2), q = Math.sqrt(1 - z * z); return new THREE.Vector3(Math.cos(a) * q, z, Math.sin(a) * q); };
  const clash = (c, rad) => out.some(o => o.c.angleTo(c) * R < ((o.mr || o.rad) + rad) * .92 + 4 || (o.mouth && o.mouth.angleTo(c) * R < rad + 16));   // a cave keeps its mountain and the ground before its mouth
  const mtn = (c, rad) => K.mC.reduce((s, m) => s + Math.max(0, m.rad * .9 + rad * .8 - m.c.angleTo(c) * R), 0);
  const spot = (rad, start) => { if (start && !clash(N0, rad * .5)) return N0.clone(); let best = null, bs = Infinity;
    for (let k = 0; k < 60; k++) { const c = randU(), ds = Math.acos(Math.min(1, c.y)) * R; if (ds < K.flat + rad + 6 || clash(c, rad)) continue;
      const s = mtn(c, rad) * 3 + rnd() * 4; if (s < bs) { bs = s; best = c; } }
    return best; };
  const n = k => Math.max(0, Math.min(4, Math.round(G[k] || 0)));
  // caves first: they need the mountains (the biggest ones, at least 8 m tall)
  if (K.terrain) { const mts = K.mC.filter(m => m.H >= 8 && m.rad >= 8).sort((a, b) => b.rad - a.rad);
    for (let i = 0, made = 0; i < mts.length && made < n('caves'); i++) { const m = mts[i], D = Math.max(2, G.cave_depth_m || 7), F = frameAt(m.c, 0);
      const toS = N0.clone().addScaledVector(m.c, -N0.dot(m.c)), a = (toS.lengthSq() > 1e-6 ? Math.atan2(toS.dot(F.e2), toS.dot(F.e1)) : 0) + r(-1.1, 1.1);   // mouth turned roughly towards the start
      const g = caveInto(K, m, a, D, r, out); if (!g) continue; out.push(g); made++; } }
  const theme = K.theme;
  for (let i = 0; i < n('urban'); i++) { const rad = G.urban_size_m * r(.92, 1.08), start = G.start_in === 'urban' && i === 0, c = spot(rad, start); if (!c) continue;
    K.strip(c, c, rad * 1.25, 0, 0, 2); out.push({type: 'urban', c, rad, style: styleOf(G, theme), a0: r(0, Math.PI / 2), start}); }
  for (let i = 0; i < n('rural'); i++) { const rad = G.rural_size_m * r(.92, 1.08), start = G.start_in === 'rural' && i === 0, c = spot(rad, start); if (!c) continue;
    K.strip(c, c, rad * 1.25, 0, 0, 2); out.push({type: 'rural', c, rad, a0: r(0, Math.PI / 2), start}); }
  for (let i = 0; i < n('desert'); i++) { const rad = G.desert_size_m * r(.92, 1.08), start = G.start_in === 'desert' && i === 0, c = spot(rad, start); if (!c) continue;
    out.push(desertAt(K, c, rad, start, r, rnd)); }
  if (K.terrain) for (let i = 0; i < n('swamp'); i++) { const rad = G.swamp_size_m * r(.92, 1.08), c = spot(rad, false); if (!c) continue;
    out.push(swampAt(K, c, rad, r, rnd)); }
  return out; }
/* Asset painter (js/worldpaint.js, Daniel 2026-12-25): one region of a type at a painted spot c, radius rad (m). No
   clash / start checks (the painter puts it where it was painted); K.rng = the dab's own random numbers. o: {style
   (urban: 'village' / 'city'), a (cave mouth heading, rad), D (cave depth m), H (cave mountain height m)}. A cave raises
   its own mountain there first. Returns the region (world3d.js adds it to w.regions) or null. */
function planAt(K, type, c, rad, o) { o = o || {}; const rnd = K.rng, r = (a, b) => a + rnd() * (b - a);
  if (type === 'urban' || type === 'rural') { K.strip(c, c, rad * 1.25, 0, 0, 2); const a0 = r(0, Math.PI / 2), g = {type, c, rad, a0: o.a == null ? a0 : o.a, start: false}; if (type === 'urban') g.style = o.style === 'city' ? 'city' : 'village'; return g; }
  if (!K.terrain) return null;   // the rest shape the ground
  if (type === 'desert') return desertAt(K, c, rad, false, r, rnd, o.a);
  if (type === 'swamp') return swampAt(K, c, rad, r, rnd);
  if (type === 'cave') { const H = Math.max(8, o.H || 16), mr = Math.max(8, rad);   // its mountain: skirt + body + summit, like a massif
    K.add(c, mr, H * .42, 1); K.add(c, mr * .62, H * .33, 1.1); K.add(c, mr * .3, H * .25, 1.25);
    return caveInto(K, {c, rad: mr, H}, o.a == null ? r(0, 6.28) : o.a, Math.max(2, o.D || K.G.cave_depth_m || 7), r, null); }
  return null; }
// the kits a list of regions needs (painted ones included)
function kitsOf(list) { const s = new Set(); (list || []).forEach(g => (KITS[g.type === 'urban' ? g.style : g.type] || []).forEach(k => s.add(k))); return [...s]; }

// ---------------------------------------------------------------- synergy: what loose scenery may stand in a region
const ALLOW = {
  desert: {tree: 0, grove: 0, grass: .12, stones: .55, crystal: .25, building: 0, pillar: .45, prop: .15, column: .3, thing: .08},
  swamp: {tree: .9, grove: .6, grass: .35, stones: .25, crystal: 0, building: 0, pillar: .1, prop: .1, column: .1, thing: .1}};
function inside(W, g, u, pad) { const R = W.R;
  if (g.type === 'cave') { if (u.angleTo(g.c) * R < g.rad * 1.4 + (pad || 0)) return true; return distPath(g, u, R) < g.w * 1.2 + (pad || 0); }
  return u.angleTo(g.c) * R < g.rad * (g.type === 'desert' || g.type === 'swamp' ? 1.02 : 1.06) + (pad || 0); }
function allow(W, kind, u) { let a = 1; for (const g of W.regions) if (inside(W, g, u)) { const T = ALLOW[g.type]; a = Math.min(a, T ? (kind in T ? T[kind] : T.thing) : 0); } return a; }
function distPath(g, u, R) { let best = Infinity; for (let k = 1; k < g.path.length; k++) best = Math.min(best, segD(g.path[k - 1], g.path[k], u).d * R); return best; }
function segD(a, b, u) { const ab = V().subVectors(b, a), ll = ab.lengthSq(), q = ll > 0 ? Math.max(0, Math.min(1, V().subVectors(u, a).dot(ab) / ll)) : 0; return {d: a.clone().addScaledVector(ab, q).distanceTo(u), q}; }
// the floor a cave was cut to under u (the path / cavern part nearest to u, measured in its own width)
function caveFloor(g, u, R) { let best = g.c.angleTo(u) * R / (g.rad * 1.4), f = -g.D;
  for (let k = 1; k < g.path.length; k++) { const s = segD(g.path[k - 1], g.path[k], u), nd = s.d * R / g.w; if (nd < best) { best = nd; f = g.fl[k - 1] + (g.fl[k] - g.fl[k - 1]) * s.q; } }
  return f; }

// ---------------------------------------------------------------- ground colour under the regions
const C = (h) => new THREE.Color(h);
const SAND = C(0xdcbd7c), SAND2 = C(0xc9a463), MUD = C(0x4b5631), PAVE = C(0x9b9a95), PACK = C(0xa38c69), FARM = C(0x94a05c), CAVE = C(0x3a3440);
function tint(W, v, col, h) { const R = W.R;
  for (const g of W.regions) { const d = v.angleTo(g.c) * R;
    if (g.type === 'desert') { const k = ss((g.rad * 1.06 - d) / (g.rad * .3)); if (k > 0) col.lerp(SAND2.clone().lerp(SAND, ss(.5 + h * .25)), k * .93); }
    else if (g.type === 'swamp') { const k = ss((g.rad * 1.05 - d) / (g.rad * .25)); if (k > 0) col.lerp(MUD, k * .8); }
    else if (g.type === 'urban') { const k = ss((g.rad * 1.02 - d) / (g.rad * .1)); if (k > 0) col.lerp(g.style === 'city' ? PAVE : PACK, k * .72); }
    else if (g.type === 'rural') { const k = ss((g.rad * 1.04 - d) / (g.rad * .15)); if (k > 0) col.lerp(FARM, k * .4); }
    else if (g.type === 'cave' && d < g.reach + 4) { const dep = W.hNoCave(v) - h; if (dep > 1.2) col.lerp(CAVE, Math.min(1, (dep - 1.2) / 2)); } } }

// ---------------------------------------------------------------- textures (canvas, made once per page)
const TEX = {};
function tex(key) { if (TEX[key] !== undefined) return TEX[key]; if (typeof document === 'undefined') return (TEX[key] = null);
  const D = DRAW[key], cv = document.createElement('canvas'); cv.width = D[0]; cv.height = D[1]; const x = cv.getContext('2d'); D[2](x, D[0], D[1]);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return (TEX[key] = t); }
const noise = (x, w, h, n, cols, s) => { for (let i = 0; i < n; i++) { x.fillStyle = cols[(Math.random() * cols.length) | 0]; x.fillRect(Math.random() * w, Math.random() * h, s || 1, s || 1); } };
const DRAW = {
  asphalt: [64, 256, (x, w, h) => { x.fillStyle = '#3c3f45'; x.fillRect(0, 0, w, h); noise(x, w, h, 900, ['#34373c', '#464a50', '#2f3236']);
    x.fillStyle = 'rgba(235,235,230,.8)'; x.fillRect(3, 0, 2, h); x.fillRect(w - 5, 0, 2, h); x.fillStyle = '#e2bf4c'; for (let y = 0; y < h; y += 64) x.fillRect(w / 2 - 1, y, 2, 34); }],
  asphalt0: [64, 64, (x, w, h) => { x.fillStyle = '#3c3f45'; x.fillRect(0, 0, w, h); noise(x, w, h, 250, ['#34373c', '#464a50']); }],
  dirt: [64, 128, (x, w, h) => { x.fillStyle = '#8c6d48'; x.fillRect(0, 0, w, h); noise(x, w, h, 700, ['#7a5d3c', '#9b7b55', '#6d5233'], 2);
    x.fillStyle = 'rgba(60,40,22,.28)'; x.fillRect(13, 0, 9, h); x.fillRect(w - 22, 0, 9, h); }],
  walk: [64, 64, (x, w, h) => { x.fillStyle = '#b5b1a7'; x.fillRect(0, 0, w, h); noise(x, w, h, 300, ['#a9a59b', '#c0bcb2']); x.fillStyle = '#8e8a81';
    x.fillRect(0, 0, w, 1); x.fillRect(0, h / 2, w, 1); x.fillRect(0, 0, 1, h); x.fillRect(w / 2, 0, 1, h); }],
  stubble: [64, 64, (x, w, h) => { x.fillStyle = '#b39a58'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(110,85,40,.35)'; for (let y = 0; y < h; y += 8) x.fillRect(0, y, w, 3); noise(x, w, h, 300, ['#c4ab68', '#9d844a']); }],
  crops: [64, 64, (x, w, h) => { x.fillStyle = '#4d3a28'; x.fillRect(0, 0, w, h); noise(x, w, h, 300, ['#5a4532', '#3f2f20'], 2); x.fillStyle = '#4f8a35'; for (let y = 4; y < h; y += 16) x.fillRect(0, y, w, 5); }],
  plough: [64, 64, (x, w, h) => { x.fillStyle = '#6d4c30'; x.fillRect(0, 0, w, h); x.fillStyle = '#4c331f'; for (let y = 0; y < h; y += 8) x.fillRect(0, y, w, 3); noise(x, w, h, 250, ['#7d5a3b', '#5b3f27'], 2); }],
  wheat: [64, 128, (x, w, h) => { x.clearRect(0, 0, w, h); for (let i = 0; i < 10; i++) { const x0 = 5 + Math.random() * (w - 10), x1 = x0 + (Math.random() - .5) * 10, top = 6 + Math.random() * 24;
      x.strokeStyle = i % 2 ? '#b8952f' : '#a8862a'; x.lineWidth = 2; x.beginPath(); x.moveTo(x0, h); x.quadraticCurveTo((x0 + x1) / 2, h * .6, x1, top + 22); x.stroke();
      for (let k = 0; k < 6; k++) { x.fillStyle = k % 2 ? '#e8c35b' : '#d7ac44'; x.beginPath(); x.ellipse(x1 + (k % 2 ? 2 : -2), top + k * 4, 2.6, 3.4, k % 2 ? .5 : -.5, 0, 7); x.fill(); } } }],
  reed: [64, 128, (x, w, h) => { x.clearRect(0, 0, w, h); for (let i = 0; i < 9; i++) { const x0 = 4 + Math.random() * (w - 8), x1 = x0 + (Math.random() - .5) * 14, top = 4 + Math.random() * 40;
      x.strokeStyle = ['#4e6d2f', '#5d7c36', '#3f5a26'][i % 3]; x.lineWidth = 2.2; x.beginPath(); x.moveTo(x0, h); x.quadraticCurveTo(x0, h * .5, x1, top); x.stroke();
      if (i % 3 === 0) { x.fillStyle = '#5a3a20'; x.beginPath(); x.ellipse(x1, top + 12, 3, 9, 0, 0, 7); x.fill(); } } }]};
function texMat(W, key, o) { const k = 'rg_' + key; if (W.mats[k]) return W.mats[k]; o = o || {};
  const m = W.nbMat(new THREE.MeshToonMaterial({color: 0xffffff, map: tex(key), gradientMap: W.grad, side: o.side || THREE.FrontSide, alphaTest: o.alpha ? .5 : 0,
    polygonOffset: !!o.layer, polygonOffsetFactor: -(o.layer || 0), polygonOffsetUnits: -(o.layer || 0) * 2}));
  if (o.wind && typeof EnvKits !== 'undefined' && EnvKits.addWind && W.cfg.kits.wind_pct !== 0) EnvKits.addWind(m, (W.cfg.kits.wind_pct == null ? 100 : W.cfg.kits.wind_pct) / 100 * .8);
  return (W.mats[k] = m); }

// ---------------------------------------------------------------- geometry helpers
// a strip laid on the ground along pts (unit vectors), w wide, lift over it; uv v in metres / vLen
function ribbon(W, pts, w, lift, mat, vLen) { if (pts.length < 2) return null; const R = W.R, pos = [], nrm = [], uv = [], idx = []; let s = 0;
  for (let i = 0; i < pts.length; i++) { const u = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dir = V().subVectors(b, a), side = V().crossVectors(u, dir).normalize();
    if (i) s += pts[i - 1].angleTo(u) * R;
    for (const k of [-1, 1]) { const q = u.clone().addScaledVector(side, k * w / 2 / R).normalize(), h = W.hU(q) + lift; pos.push(q.x * (R + h), q.y * (R + h), q.z * (R + h)); nrm.push(q.x, q.y, q.z); uv.push(k < 0 ? 0 : 1, s / vLen); }
    if (i) { const o = (i - 1) * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } }
  return addMesh(W, pos, nrm, uv, idx, mat); }
// a patch of ground in frame F (x0..x1, z0..z1 metres), uv in metres / tile
function patch(W, F, x0, x1, z0, z1, lift, mat, tile, step) { const R = W.R, st = step || 2, nx = Math.max(1, Math.ceil((x1 - x0) / st)), nz = Math.max(1, Math.ceil((z1 - z0) / st)), pos = [], nrm = [], uv = [], idx = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz, u = loc(F, x, z, R), h = W.hU(u) + lift;
    pos.push(u.x * (R + h), u.y * (R + h), u.z * (R + h)); nrm.push(u.x, u.y, u.z); uv.push(x / tile, z / tile); }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = i * (nz + 1) + j, b = a + nz + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  return addMesh(W, pos, nrm, uv, idx, mat); }
function addMesh(W, pos, nrm, uv, idx, mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere(); W.geos.push(g); const m = new THREE.Mesh(g, mat); m.userData.rgDecor = true; W.root.add(m); return m; }
// crossed quads standing on y = 0 (a tuft of wheat / reeds)
function tuftGeo(w, h, n) { const pos = [], uv = [], idx = [];
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI, cx = Math.cos(a) * w / 2, cz = Math.sin(a) * w / 2, o = pos.length / 3;
    pos.push(-cx, 0, -cz, cx, 0, cz, cx, h, cz, -cx, h, -cz); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nr = g.attributes.normal; for (let i = 0; i < nr.count; i++) nr.setXYZ(i, 0, 1, 0); return g; }
// instanced copies of geo: list of {u, lift, spin, s: [x, y, z] | number, col}
function inst(W, geo, mat, list, own) { if (!list.length) return null; if (own) W.geos.push(geo); const im = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(), col = new THREE.Color();
  list.forEach((p, i) => { W.orient(o, p.u, p.lift || 0, p.spin == null ? W.r(0, 6.28) : p.spin); const s = p.s == null ? 1 : p.s; if (typeof s === 'number') o.scale.setScalar(s); else o.scale.set(s[0], s[1], s[2]);
    if (p.rx) o.rotateX(p.rx); o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (p.col != null) im.setColorAt(i, col.set(p.col)); });
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.userData.rgDecor = true; W.root.add(im); return im; }
// instanced copies of an env-kit piece (null if the kit is not loaded): list of {u, lift, spin, s (multiplies the fit)}
function kitInst(W, kit, name, list, fitH) { if (typeof EnvKits === 'undefined' || !list.length) return null; const p = EnvKits.part(kit, name); if (!p) return null;
  const b = p.box, ph = Math.max(.02, b.max.y - b.min.y), base = fitH ? fitH / ph : 1, T = new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  const o = new THREE.Object3D(), S = new THREE.Matrix4(), M = new THREE.Matrix4(), tint = W.cfg.kits ? W.cfg.kits.tint_pct / 100 : .35;
  const ims = p.meshes.map(mm => new THREE.InstancedMesh(mm.geo, EnvKits.matFor(W, mm.mat, tint), list.length));
  // every piece its own (white) colour: ground cover made of the same art is coloured, and one material drawn both ways stops the renderer
  const one = new THREE.Color(1, 1, 1); for (const im of ims) for (let i = 0; i < list.length; i++) im.setColorAt(i, one);
  list.forEach((q, i) => { W.orient(o, q.u, q.lift || 0, q.spin == null ? W.r(0, 6.28) : q.spin); o.updateMatrix(); const k = base * (q.s || 1); S.makeScale(k, k, k); M.copy(o.matrix).multiply(S).multiply(T); ims.forEach(im => im.setMatrixAt(i, M)); });
  ims.forEach(im => { im.instanceMatrix.needsUpdate = true; im.userData.rgDecor = true; W.root.add(im); }); return ims; }
// one copy of a kit piece sized by o.h (height), o.len (longest side) and capped by o.fit (longest side)
function piece(W, kit, name, o) { if (typeof EnvKits === 'undefined') return null; const p = EnvKits.part(kit, name); if (!p) return null;
  const pw = p.box.max.x - p.box.min.x, pd = p.box.max.z - p.box.min.z, ph = p.box.max.y - p.box.min.y; let s = o.s || 1;
  if (o.h) s = o.h / Math.max(.05, ph); if (o.len) s = o.len / Math.max(.05, pw, pd); if (o.fit) s = Math.min(s, o.fit / Math.max(.05, pw, pd));
  const b = EnvKits.build(W, p, s, {tint: o.tint == null ? 0 : o.tint}); b.long = pw > pd ? 'x' : 'z'; return b; }
// stand an object at u facing dir (its local +z, or +x) and register it as a solid item; cols = local [x, z, r, h]
function solid(W, kind, group, u, g, cols, opts, dir, axis, lift) { W.orient(g, u, lift == null ? -.08 : lift, dir ? yawTo(u, dir, axis) : undefined);
  const cu = cols.map(c => ({u: new THREE.Vector3(c[0], 0, c[1]).applyQuaternion(g.quaternion).add(g.position).normalize(), r: c[2], h: c[3]}));
  return W._addItem(kind, group, u, g, cu, opts); }
function gridCols(w, d, h) { const st = Math.max(1.4, Math.min(w, d) / 2), nx = Math.max(1, Math.round(w / st)), nz = Math.max(1, Math.round(d / st)), out = [];
  for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) out.push([-w / 2 + (a + .5) * w / nx, -d / 2 + (c + .5) * d / nz, Math.max(w / nx, d / nz) * .62, h]); return out; }
const LAND = (W, h) => ({solid: true, color: W.pal.rock[0], height: h});   // structures (js/destruct3d.js): drafting placeholders, breakable
const PROP = (W, h, col, hpK) => { const S = W.cfg.scenery; return {hp: S.hp * (hpK || 1), maxHp: S.hp * (hpK || 1), solid: true, color: col || 0x888888, height: h}; };
function box(W, w, h, d, col, y, x, z) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x || 0, (y || 0) + h / 2, z || 0); return W.inked(g, W.toon(col), 1.02); }

// ---------------------------------------------------------------- hand-made stand-ins (a kit is missing)
function standInBuilding(W, w, d, h, col) { const g = new THREE.Group(); g.add(box(W, w, h, d, col)); g.add(box(W, w * 1.04, .35, d * 1.04, 0x55575c, h));
  for (let y = 2; y < h - 1; y += 3) g.add(box(W, w * 1.01, .5, d * 1.01, 0x2d3440, y)); return {g, h, w, d}; }
function standInHouse(W, w, d, h, wall, roof) { const g = new THREE.Group(); g.add(box(W, w, h, d, wall)); const rg = new THREE.ConeGeometry(Math.hypot(w, d) / 2 * 1.08, h * .6, 4);
  rg.rotateY(Math.PI / 4); rg.translate(0, h + h * .3, 0); g.add(W.inked(rg, W.toon(roof), 1.03)); return {g, h: h * 1.6, w, d}; }
function standInCar(W, col) { const g = new THREE.Group(); g.add(box(W, 1.8, .75, 4.2, col, .3)); g.add(box(W, 1.6, .65, 2.2, 0x2a3440, 1.05, 0, -.2)); return {g, h: 1.7, w: 1.8, d: 4.2, long: 'z'}; }
function roofPrism(W, w, h, len, col, y) { const r = 1, g = new THREE.CylinderGeometry(r, r, 1, 3); g.rotateX(-Math.PI / 2); g.scale(w / 1.732, h / 1.5, len); g.translate(0, y + h / 3, 0); return W.inked(g, W.toon(col), 1.02); }

// ---------------------------------------------------------------- urban: street grid, blocks, plaza, cars
const CARS = [['sedan', 5], ['suv', 4], ['hatchback-sports', 3], ['taxi', 2], ['van', 2], ['sedan-sports', 2], ['suv-luxury', 2], ['delivery', 1], ['police', 1], ['truck', 1], ['ambulance', .4], ['garbage-truck', .4], ['firetruck', .3]];
const CAR_LEN = {truck: 6.5, 'garbage-truck': 7, firetruck: 7.5, delivery: 5.6, van: 5, ambulance: 5.6};
const CAR_COL = [0xb8382e, 0x2f5fa8, 0xe0e0dc, 0x2b2d31, 0x7d8a92, 0xd8a531, 0x3f7a4a];
function wpick(W, L) { let t = L.reduce((a, b) => a + b[1], 0) * W.rnd(); for (const e of L) { t -= e[1]; if (t <= 0) return e[0]; } return L[0][0]; }
function car(W, u, dir) { const name = wpick(W, CARS), len = CAR_LEN[name] || 4.4; let b = piece(W, 'vehicles', name, {len}); if (!b) b = standInCar(W, W.pick(CAR_COL));
  const axis = b.long === 'x' ? 'x' : 'z', L = Math.max(b.w, b.d), half = L * .3;
  const cols = axis === 'z' ? [[0, -half, Math.min(b.w, b.d) * .55, b.h], [0, half, Math.min(b.w, b.d) * .55, b.h]] : [[-half, 0, Math.min(b.w, b.d) * .55, b.h], [half, 0, Math.min(b.w, b.d) * .55, b.h]];
  return solid(W, 'prop', 'scenery', u, b.g, cols, PROP(W, b.h, 0xb03a2e, 2.5), dir, axis, -.02); }
const BLD = {tower: [['Tower_A', 30, 42], ['Tower_B', 28, 38], ['Tower_C', 26, 34]], mid: [['Office_A', 15, 22], ['Office_B', 12, 18], ['Apartments_A', 12, 17], ['Apartments_B', 10, 15]],
  low: [['Store_A', 6, 8], ['Store_B', 6, 8], ['Rowhouses_A', 8, 11], ['House_A', 6, 8], ['Garage_A', 4, 5.5], ['Warehouse_A', 7, 9]]};
function buildUrban(W, g) {
  const R = W.R, city = g.style === 'city', F = frameAt(g.c, g.a0), lim = g.rad * .95, B = city ? 24 : 19, rw = city ? 7 : 4.4, sw = city ? 2.2 : 0;
  const GP = W.cfg.regions, carK = Math.max(0, Math.min(100, GP.cars_pct == null ? 55 : GP.cars_pct)) / 100;
  const lines = []; for (let k = -6; k <= 5; k++) { const x = (k + .5) * B; if (Math.abs(x) < lim - 3) lines.push(x); }
  const roadM = texMat(W, city ? 'asphalt' : 'dirt', {layer: 1}), crossM = texMat(W, city ? 'asphalt0' : 'dirt', {layer: 3}), walkM = texMat(W, 'walk', {layer: 2});
  const nearCross = (s, m) => lines.some(z => Math.abs(s - z) < m);
  // roads (each line both ways), a plain patch over every crossing, sidewalks broken at the crossings
  for (const ax of ['x', 'z']) for (const x of lines) { const L = Math.sqrt(lim * lim - x * x), pts = []; for (let s = -L; s <= L + .01; s += 2) pts.push(ax === 'x' ? loc(F, x, s, R) : loc(F, s, x, R)); ribbon(W, pts, rw, .05, roadM, city ? 12 : 8);
    if (city) for (const side of [-1, 1]) { const off = x + side * (rw / 2 + sw / 2), cuts = [-L, ...lines.filter(z => Math.abs(z) < L), L]; for (let k = 1; k < cuts.length; k++) {
      const a = cuts[k - 1] + (k > 1 ? rw / 2 + sw : 0), b = cuts[k] - (k < cuts.length - 1 ? rw / 2 + sw : 0); if (b - a < 2) continue; const p = []; for (let s = a; s <= b + .01; s += 2) p.push(ax === 'x' ? loc(F, off, s, R) : loc(F, s, off, R)); ribbon(W, p, sw, .13, walkM, 4); } } }
  for (const x of lines) for (const z of lines) if (Math.hypot(x, z) < lim - rw) patch(W, F, x - rw / 2, x + rw / 2, z - rw / 2, z + rw / 2, .08, crossM, 8, rw / 2);
  // blocks: cells between the lines; the centre cell is the plaza; lots fill the rest, taller towards the middle
  const cells = []; for (let i = -6; i <= 6; i++) cells.push(i * B); const hs = (B - rw) / 2 - sw - .6;
  for (const cx of cells) for (const cz of cells) { if (Math.hypot(cx, cz) - hs > lim) continue;
    if (Math.abs(cx) < 1 && Math.abs(cz) < 1) { plaza(W, F, hs, city); continue; }
    const dd = Math.hypot(cx, cz) / lim, tower = city && dd < .55 && W.rnd() < .5, lots = tower ? [[0, 0, hs * 2]] : [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [a * hs / 2, b * hs / 2, hs]);
    if (!city && W.rnd() < .2) { park(W, F, cx, cz, hs); continue; }   // a village green
    for (const [lx, lz, size] of lots) { const x = cx + lx, z = cz + lz; if (Math.hypot(x, z) + size * .45 > lim) continue;
      const u = loc(F, x, z, R), face = Math.abs(lx) >= Math.abs(lz) ? DIR(F, 'x').clone().multiplyScalar(Math.sign(lx) || 1) : DIR(F, 'z').clone().multiplyScalar(Math.sign(lz) || 1);
      if (city) { const L = tower ? BLD.tower : dd < .6 ? BLD.mid : dd < .8 ? (W.rnd() < .5 ? BLD.mid : BLD.low) : BLD.low, e = W.pick(L), want = W.r(e[1], e[2]);
        // modular city buildings first (breakable wall by wall, 2026-12-25); the solid metro pieces only if the city kit is missing
        let m = typeof EnvKits !== 'undefined' && EnvKits.part('city', 'Trim_Column_Bottom') ? W._kitBuild(L === BLD.tower ? 'city_tower' : 'city_block', 1, {fit: size * .9}) : null;
        if (m) { solid(W, 'building', 'buildings', u, m.g, m.cols, Object.assign(LAND(W, m.h), {mat: m.mat, placeholder: false}), face); continue; }
        let b = piece(W, 'metro', e[0], {h: want, fit: size * .95}); if (!b) b = standInBuilding(W, size * .8, size * .8, want * .8, W.pick([0x9c8f80, 0x7b8794, 0xb5a58f, 0x6f7f8c]));
        solid(W, 'building', 'buildings', u, b.g, gridCols(b.w * .9, b.d * .9, b.h), Object.assign(LAND(W, b.h), {mat: 'concrete', placeholder: true}), face); }
      else { const k = W.pick(['house', 'house', 'house', 'tower_house']); let b = typeof EnvKits !== 'undefined' && EnvKits.part('village', 'Wall_Plaster_Straight') ? W._kitBuild(k, .9) : null;
        if (b && b.rad > size * .8) b = null;
        if (b) { solid(W, 'building', 'buildings', u, b.g, b.cols, Object.assign(LAND(W, b.h), {mat: b.mat, placeholder: !b.modular}), face); }
        else { const s = standInHouse(W, size * .6, size * .7, W.r(3.2, 4.5), W.pick([0xe8dcc2, 0xd9c9a8, 0xcfbfa0]), W.pick([0x8a3b2a, 0x6b4a33, 0x5b5f66])); solid(W, 'building', 'buildings', u, s.g, gridCols(s.w, s.d, s.h), LAND(W, s.h), face); }
        // a yard: crates / barrels / a fence along the lot's back
        if (W.rnd() < .6) { const pn = W.pick(['Barrel', 'Crate_Wooden', 'FarmCrate_Apple', 'Bucket_Wooden_1']), q = loc(F, x - Math.sign(lx || 1) * size * .45, z - Math.sign(lz || 1) * size * .1, R), pb = piece(W, 'props', pn, {h: .9});
          if (pb) solid(W, 'prop', 'scenery', q, pb.g, [[0, 0, .45, .9]], PROP(W, .9, 0x8a6a45)); } } } }
  // street furniture along the kerbs, and the cars
  const step = 6.5, cars = [], lamps = [], extras = [];
  for (const ax of ['x', 'z']) for (const x of lines) { const L = Math.sqrt(lim * lim - x * x) - 4, P = (o, s) => ax === 'x' ? loc(F, x + o, s, R) : loc(F, s, x + o, R);
    for (let s = -L; s <= L; s += step) { if (nearCross(s, rw / 2 + 3.5)) continue; const at = o => P(o, s), dir = V().subVectors(P(0, s + 1), P(0, s - 1)).normalize();   // the road's own direction here (the grid bends over the globe)
      for (const side of [-1, 1]) { const fwd = dir.clone().multiplyScalar(ax === 'x' ? side : -side);
        if (W.rnd() < (city ? carK : carK * .25)) cars.push([at(side * (rw / 2 - 1.15)), fwd]);
        else if (city && W.rnd() < carK * .08) cars.push([at(side * rw / 4), fwd]);   // stopped in the lane
        const kerb = side * (rw / 2 + (city ? sw * .72 : .9)); if (Math.round(s / step) % 3 === 0) lamps.push(at(kerb)); else if (W.rnd() < .12) extras.push([at(kerb), fwd]); } } }
  cars.forEach(([u, d]) => { if (!city) { const b = piece(W, 'props', 'Stall_Cart_Empty', {len: 2.6}); if (b) solid(W, 'prop', 'scenery', u, b.g, [[0, 0, 1.1, 1.6]], PROP(W, 1.6, 0x8a6a45), d); return; } car(W, u, d); });
  lamps.forEach(u => { const b = city ? piece(W, 'metro', 'Lamp', {h: 5.5}) : piece(W, 'rocks', 'wooden_lantern_01_1k', {h: 1.6});
    if (b) solid(W, 'prop', 'scenery', u, b.g, [[0, 0, .25, b.h]], PROP(W, b.h, 0x555a60)); else { const p = new THREE.Group(); p.add(box(W, .18, city ? 5 : 2.2, .18, 0x3a3d42)); p.add(box(W, .5, .3, .5, 0xfff1b8, city ? 5 : 2.2)); solid(W, 'prop', 'scenery', u, p, [[0, 0, .25, 5]], PROP(W, 5)); } });
  extras.forEach(([u, d]) => { if (city) { const pick = W.pick([['Hydrant', 1], ['Mailbox', 1.3], ['Dumpster', 1.6], ['Shelter', 2.8], ['tree']]);
      if (pick[0] === 'tree') { const m = W._treeMesh('round', .8); m.g.userData.kitTree = m.g.userData.kitTree; solid(W, 'tree', 'scenery', u, m.g, [[0, 0, m.r, m.h]], PROP(W, m.h, W.pal.leaf[0]), null, null, -.05); return; }
      const b = piece(W, 'metro', pick[0], {h: pick[1]}); if (b) solid(W, 'prop', 'scenery', u, b.g, [[0, 0, Math.max(.3, Math.min(b.w, b.d) * .45), b.h]], PROP(W, b.h, 0x4a6a8a), d); }
    else { const b = piece(W, 'props', W.pick(['Barrel', 'Crate_Wooden', 'Bench']), {h: .9}); if (b) solid(W, 'prop', 'scenery', u, b.g, [[0, 0, .45, .9]], PROP(W, .9, 0x8a6a45), d); } });
  // road works at one crossing (city): cones round a box
  if (city && lines.length) { const x = W.pick(lines), z = W.pick(lines); if (Math.hypot(x, z) < lim - rw) for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28, u = loc(F, x + Math.cos(a) * 2.2, z + Math.sin(a) * 2.2, R), b = piece(W, 'vehicles', 'cone', {h: .7});
    if (b) solid(W, 'prop', 'scenery', u, b.g, [[0, 0, .25, .7]], PROP(W, .7, 0xe07020, .3)); } } }
function plaza(W, F, hs, city) { const R = W.R; patch(W, F, -hs - .6, hs + .6, -hs - .6, hs + .6, .1, texMat(W, city ? 'walk' : 'dirt', {layer: 2}), city ? 4 : 8, 2);
  const u = F.c.clone(), st = piece(W, 'rocks', 'horse_statue_01_1k', {h: 3.2});
  const g = new THREE.Group(); g.add(box(W, 2.6, 1.1, 2.6, 0x9a958a)); if (st) { st.g.position.y = 1.1; g.add(st.g); }
  else if (!city) { const w = new THREE.CylinderGeometry(1.2, 1.3, .9, 14); w.translate(0, .45, 0); g.children.length = 0; g.add(W.inked(w, W.toon(0x8d877b), 1.03)); g.add(box(W, .2, 2.2, .2, 0x6b4a33, 0, -1, 0)); g.add(box(W, .2, 2.2, .2, 0x6b4a33, 0, 1, 0)); g.add(roofPrism(W, 2.8, .9, 1.4, 0x7a3b2a, 2.2)); }
  solid(W, 'building', 'buildings', u, g, [[0, 0, 1.4, st ? 4.3 : 3]], LAND(W, 4), null, null, 0);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const q = loc(F, a * hs * .7, b * hs * .7, R), m = W._treeMesh('round', .9); solid(W, 'tree', 'scenery', q, m.g, [[0, 0, m.r, m.h]], PROP(W, m.h, W.pal.leaf[0]), null, null, -.05);
    const bn = piece(W, 'props', 'Bench', {len: 1.8}); if (bn) solid(W, 'prop', 'scenery', loc(F, a * hs * .45, b * hs * .7, R), bn.g, [[0, 0, .6, .9]], PROP(W, .9, 0x8a6a45), F.c.clone().sub(q)); } }
function park(W, F, cx, cz, hs) { const R = W.R; for (let k = 0; k < 4; k++) { const q = loc(F, cx + W.r(-hs, hs) * .7, cz + W.r(-hs, hs) * .7, R), m = W._treeMesh(W.pick(['round', 'round', 'pine']), W.r(.8, 1.1));
  solid(W, 'tree', 'scenery', q, m.g, [[0, 0, m.r, m.h]], PROP(W, m.h, W.pal.leaf[0]), null, null, -.05); } }

// ---------------------------------------------------------------- rural: fenced fields, tracks, farmyard
function spans(W, lim, a, b, gap) { const out = []; let x = -lim; while (x < lim - 6) { const w = Math.min(W.r(a, b), lim - x); if (w > 6) out.push([x, x + w]); x += w + gap; } return out; }
function buildRural(W, g) {
  const R = W.R, F = frameAt(g.c, g.a0), lim = g.rad * .94, gap = 3.2, GP = W.cfg.regions, wheatK = Math.max(0, Math.min(100, GP.wheat_pct == null ? 60 : GP.wheat_pct)) / 100;
  const cols = spans(W, lim, 11, 16, gap), rows = spans(W, lim, 12, 18, gap), inC = (x, z) => Math.hypot(x, z) < lim;
  const wheat = [], cabb = [], posts = [], rails = [], bales = [];
  const yard = cols.reduce((b, c) => Math.abs((c[0] + c[1]) / 2) < Math.abs((b[0] + b[1]) / 2) ? c : b), yrow = rows.reduce((b, c) => Math.abs((c[0] + c[1]) / 2) < Math.abs((b[0] + b[1]) / 2) ? c : b);
  // tracks between the fields
  const dirt = texMat(W, 'dirt', {layer: 1});
  for (const ax of ['x', 'z']) for (const sp of (ax === 'x' ? cols : rows).slice(0, -1)) { const x = sp[1] + gap / 2, L = Math.sqrt(Math.max(0, lim * lim - x * x)); if (L < 4) continue;
    const pts = []; for (let s = -L; s <= L + .01; s += 2) pts.push(ax === 'x' ? loc(F, x, s, R) : loc(F, s, x, R)); ribbon(W, pts, gap, .04, dirt, 8); }
  for (const c of cols) for (const r0 of rows) { const [x0, x1] = c, [z0, z1] = r0; if (![[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) => inC(x, z))) continue;
    if (c === yard && r0 === yrow) { farmyard(W, F, x0, x1, z0, z1, bales); continue; }
    const kind = W.rnd() < wheatK ? 'wheat' : W.rnd() < .55 ? 'crops' : 'plough';
    patch(W, F, x0, x1, z0, z1, .05, texMat(W, kind === 'wheat' ? 'stubble' : kind, {layer: 1}), 4, 2);
    if (kind === 'wheat') for (let x = x0 + .5; x < x1 - .3; x += .55) for (let z = z0 + .5; z < z1 - .3; z += .55) { if (wheat.length > 9000) break;
      wheat.push({u: loc(F, x + W.r(-.2, .2), z + W.r(-.2, .2), R), lift: 0, s: [W.r(.9, 1.15), W.r(.85, 1.15), W.r(.9, 1.15)], col: new THREE.Color(1, 1, 1).offsetHSL(W.r(-.02, .02), 0, W.r(-.08, .04)).getHex()}); }
    else if (kind === 'crops') for (let z = z0 + .8; z < z1 - .5; z += 1.0) for (let x = x0 + .6; x < x1 - .4; x += .7) cabb.push({u: loc(F, x, z, R), lift: .12, s: W.r(.7, 1.1)});
    else if (W.rnd() < .5) for (let k = 0; k < 5; k++) bales.push(loc(F, W.r(x0 + 1.5, x1 - 1.5), W.r(z0 + 1.5, z1 - 1.5), R));
    // the fence, with a gate on the side facing the farmyard
    const yc = [(yard[0] + yard[1]) / 2, (yrow[0] + yrow[1]) / 2], gx = Math.abs(yc[0] - (x0 + x1) / 2) > Math.abs(yc[1] - (z0 + z1) / 2), gs = gx ? (yc[0] < x0 ? 'x0' : 'x1') : (yc[1] < z0 ? 'z0' : 'z1');
    const sides = {x0: [[x0, z0], [x0, z1]], x1: [[x1, z0], [x1, z1]], z0: [[x0, z0], [x1, z0]], z1: [[x0, z1], [x1, z1]]};
    for (const k in sides) { const [[ax, az], [bx, bz]] = sides[k], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.5));
      for (let i = 0; i <= n; i++) { const t = i / n, mid = Math.abs(t - .5) < .5 / n + .02; if (k === gs && mid && n > 2) continue;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t; posts.push({u: loc(F, x, z, R), lift: 0, spin: 0});
        if (i < n && !(k === gs && Math.abs((i + .5) / n - .5) < .5 / n + .02)) { const xm = ax + (bx - ax) * (t + .5 / n), zm = az + (bz - az) * (t + .5 / n), u = loc(F, xm, zm, R), d = V().subVectors(loc(F, bx, bz, R), loc(F, ax, az, R));
          for (const y of [.45, .9]) rails.push({u, lift: y, spin: yawTo(u, d, 'x'), s: [L / n, 1, 1]}); } } } }
  // instanced: wheat tufts (sway), cabbages, fence posts and rails, hay bales
  inst(W, tuftGeo(.6, 1.0, 3), texMat(W, 'wheat', {alpha: true, side: THREE.DoubleSide, wind: true}), wheat, true);
  const cg = new THREE.IcosahedronGeometry(.28, 1); inst(W, cg, W.toon(0x5d9a3c), cabb, true);
  const pg = new THREE.BoxGeometry(.12, 1.15, .12); pg.translate(0, .575, 0); inst(W, pg, W.toon(0x7d5f3e), posts, true);
  const rg = new THREE.BoxGeometry(1, .08, .05); inst(W, rg, W.toon(0x8f6e48), rails, true);
  const bg = new THREE.CylinderGeometry(.72, .72, 1.3, 14); bg.rotateZ(Math.PI / 2); bg.translate(0, .72, 0); inst(W, bg, W.toon(0xd8b25a), bales.map(u => ({u, lift: -.05})), true);
  // hedgerow trees round the edge
  const n = Math.round(g.rad * 2 * Math.PI / 9); for (let k = 0; k < n; k++) { if (W.rnd() < .35) continue; const a = k / n * 6.28 + W.r(-.1, .1), u = loc(F, Math.cos(a) * (lim + 2.5), Math.sin(a) * (lim + 2.5), R);
    if (W.steepU(u, .8) || W.wetU(u)) continue; const m = W._treeMesh(W.pick(['round', 'round', 'pine']), W.r(.8, 1.1)); solid(W, 'tree', 'scenery', u, m.g, [[0, 0, m.r, m.h]], PROP(W, m.h, W.pal.leaf[0]), null, null, -.05); } }
function farmyard(W, F, x0, x1, z0, z1, bales) { const R = W.R, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  patch(W, F, x0, x1, z0, z1, .05, texMat(W, 'dirt', {layer: 1}), 6, 2);
  // the barn (red, gable roof, white doors) facing into the yard
  const bw = Math.min(8, w * .5), bd = Math.min(10, d * .55), bh = 4.6, barn = new THREE.Group(); barn.add(box(W, bw, bh, bd, 0x9e3324)); barn.add(roofPrism(W, bw * 1.1, 2.6, bd * 1.04, 0x4b3a33, bh));
  barn.add(box(W, bw * .45, bh * .7, .1, 0xf1ece2, 0, 0, bd / 2 + .02)); barn.add(box(W, bw * .36, bh * .6, .12, 0x7a2619, 0, 0, bd / 2 + .05));
  const ub = loc(F, x1 - bw / 2 - .8, z0 + bd / 2 + .8, R); solid(W, 'building', 'buildings', ub, barn, gridCols(bw, bd, bh + 2.6), LAND(W, bh + 2.6), V().subVectors(loc(F, cx, cz, R), ub));
  // the silo next to it
  const silo = new THREE.Group(), sg = new THREE.CylinderGeometry(1.7, 1.7, 9, 16); sg.translate(0, 4.5, 0); silo.add(W.inked(sg, W.toon(0xc9c6bd), 1.03));
  const dg = new THREE.SphereGeometry(1.75, 16, 8, 0, 6.29, 0, Math.PI / 2); dg.translate(0, 9, 0); silo.add(W.inked(dg, W.toon(0x7d8389), 1.03));
  solid(W, 'building', 'buildings', loc(F, x1 - 2.2, z1 - 2.4, R), silo, [[0, 0, 1.8, 10.5]], LAND(W, 10.5));
  // the farmhouse (village kit house, else hand-made)
  const uh = loc(F, x0 + 4.2, z1 - 4.2, R); let hb = typeof EnvKits !== 'undefined' && EnvKits.part('village', 'Wall_Plaster_Straight') ? W._kitBuild('house', .9) : null;
  if (hb && hb.rad > Math.min(w, d) * .45) hb = null; if (hb) solid(W, 'building', 'buildings', uh, hb.g, hb.cols, Object.assign(LAND(W, hb.h), {mat: hb.mat, placeholder: !hb.modular}), V().subVectors(loc(F, cx, cz, R), uh));
  else { const s = standInHouse(W, 5.5, 6.5, 3.6, 0xeee6d4, 0x5b4335); solid(W, 'building', 'buildings', uh, s.g, gridCols(s.w, s.d, s.h), LAND(W, s.h), V().subVectors(loc(F, cx, cz, R), uh)); }
  // hay bales, crates, the tractor
  for (let k = 0; k < 4; k++) bales.push(loc(F, x0 + 1.5 + (k % 2) * 1.6, z0 + 1.6 + (k >> 1) * 1.5, R));
  for (const [n, h] of [['FarmCrate_Apple', .6], ['FarmCrate_Carrot', .6], ['Barrel', .95], ['Barrel_Apples', .95]]) { const b = piece(W, 'props', n, {h}); if (b) solid(W, 'prop', 'scenery', loc(F, x1 - bw - 1.2 + W.r(-1, 1), z0 + W.r(1, bd), R), b.g, [[0, 0, .45, h]], PROP(W, h, 0x8a6a45)); }
  const t = piece(W, 'vehicles', 'tractor', {len: 3.8}); if (t) { const u = loc(F, cx - w * .1, cz + d * .1, R); solid(W, 'prop', 'scenery', u, t.g, [[0, 0, 1.4, t.h]], PROP(W, t.h, 0x3c8a3c, 3), F.e1.clone().applyAxisAngle(F.c, W.r(0, 6.28)), t.long, -.02); } }

// ---------------------------------------------------------------- swamp: trees in the water, reeds, lilies, logs
function buildSwamp(W, g) {
  const R = W.R, F = frameAt(g.c, 0), lake = (W.waters || []).find(b => b.region === 'swamp' && b.c.angleTo(g.c) * R < 3), level = lake ? lake.full : g.level;
  const at = () => { const a = W.r(0, 6.28), d = g.rad * Math.sqrt(W.rnd()) * .95; return loc(F, Math.cos(a) * d, Math.sin(a) * d, R); };
  const kinds = (W.cfg.scenery.tree_kinds || []).filter(k => k !== 'pine'); const tk = kinds.length ? kinds : ['round'];
  for (let k = 0, n = Math.min(45, Math.round(g.rad * g.rad / 36)), tries = 0; k < n && tries < n * 6; tries++) { const u = at(), dep = level - W.hU(u); if (dep > .9) continue;
    if (W.solids.some(s => s.u.angleTo(u) * R < s.r + 1.6)) continue; const m = W._treeMesh(W.rnd() < .3 ? 'dead' : W.pick(tk), W.r(.85, 1.25)); k++;
    solid(W, 'tree', 'scenery', u, m.g, [[0, 0, m.r, m.h]], PROP(W, m.h, W.pal.leaf[0]), null, null, -.15 - Math.max(0, dep) * .3); }
  const reeds = [], lilies = [];
  for (let k = 0, n = Math.round(g.rad * g.rad * 1.1); k < n && reeds.length < 1300; k++) { const u = at(), dep = level - W.hU(u); if (dep > -.35 && dep < .55) reeds.push({u, lift: 0, s: W.r(.8, 1.3)}); }
  if (lake) for (let k = 0, n = Math.round(g.rad * g.rad * .45); k < n && lilies.length < 450; k++) { const u = at(), dep = level - W.hU(u); if (dep > .3) lilies.push({u, lift: dep + .03, s: W.r(.6, 1.3), col: W.pick([0x4f8a3a, 0x5e9a42, 0x467c34])}); }
  if (!kitInst(W, 'jungle', 'Cover_reeds_1', reeds.filter((_, i) => i % 2 === 0), 1.3) || !kitInst(W, 'jungle', 'Cover_reeds_2', reeds.filter((_, i) => i % 2 === 1), 1.5))
    inst(W, tuftGeo(.7, 1.5, 3), texMat(W, 'reed', {alpha: true, side: THREE.DoubleSide, wind: true}), reeds, true);
  const lg = new THREE.CircleGeometry(.45, 10, .35, 5.8); lg.rotateX(-Math.PI / 2); const lm = W.toon(0xffffff, {side: THREE.DoubleSide}); inst(W, lg, lm, lilies, true);
  // fallen logs half under the water, mushrooms on the islets
  for (let k = 0; k < 6; k++) { const u = at(), dep = level - W.hU(u); if (dep < -.2 || dep > 1) continue; const L = W.r(3, 5), lgm = new THREE.CylinderGeometry(.28, .34, L, 8); lgm.rotateZ(Math.PI / 2);
    const m = W.inked(lgm, W.toon(0x5b4430), 1.04), o = new THREE.Group(); o.add(m); solid(W, 'prop', 'scenery', u, o, [[-L * .3, 0, .4, .6], [L * .3, 0, .4, .6]], PROP(W, .6, 0x5b4430), null, null, Math.max(0, dep) - .05); }
  const mush = []; for (let k = 0; k < 40 && mush.length < 14; k++) { const u = at(); if (level - W.hU(u) < -.25) mush.push({u, lift: 0, s: W.r(.8, 1.3)}); }
  kitInst(W, 'nature', 'Mushroom_Common', mush.slice(0, 8), .45); kitInst(W, 'nature', 'Mushroom_Laetiporus', mush.slice(8), .5); }

// ---------------------------------------------------------------- desert: cacti, joshua trees, agave, dry grass, boulders
const DESERT = [['Saguaro_1', 3.5, 6, .3], ['Saguaro_2', 3.5, 6, .3], ['Saguaro_3', 3, 5, .3], ['Joshua_1', 4, 6.5, .45], ['Joshua_2', 4, 6, .45], ['Shrub_agave', .8, 1.3, .5], ['Acacia_1', 4.5, 6.5, .6]];
function buildDesert(W, g) {
  const R = W.R, F = frameAt(g.c, 0), flat = g.start ? Math.max(8, W.cfg.terrain.flat_start_m) : 0;
  const at = k => { const a = W.r(0, 6.28), d = g.rad * Math.sqrt(W.rnd()) * (k || .92); return loc(F, Math.cos(a) * d, Math.sin(a) * d, R); };
  const ok = (u, r) => !(flat && u.angleTo(g.c) * R < flat) && !W.steepU(u, r) && !W.wetU(u) && !W.solids.some(s => s.u.angleTo(u) * R < s.r + r + .8);
  for (let k = 0, n = Math.min(45, Math.round(g.rad * g.rad / 70)), tries = 0; k < n && tries < n * 5; tries++) { const u = at(); if (!ok(u, .8)) continue; const e = W.pick(DESERT), h = W.r(e[1], e[2]);
    let b = piece(W, 'dunes', e[0], {h, tint: .1}); if (!b) { const s = new THREE.Group(), tg = new THREE.CylinderGeometry(.32, .38, h, 8); tg.translate(0, h / 2, 0); s.add(W.inked(tg, W.toon(0x4f7f3a), 1.06));
      for (const sd of [-1, 1]) { const ag = new THREE.CylinderGeometry(.22, .24, h * .35, 7); ag.translate(sd * .55, h * .55, 0); s.add(W.inked(ag, W.toon(0x4f7f3a), 1.06)); } b = {g: s, h, w: 1.2, d: .8}; }
    k++; solid(W, 'prop', 'scenery', u, b.g, [[0, 0, Math.max(.3, e[3] * (e[0] === 'Shrub_agave' ? 1 : 1)), b.h]], PROP(W, b.h, 0x4f7f3a)); }
  const rocks = ['moon_rock_01_1k', 'moon_rock_03_1k', 'moon_rock_05_1k', 'rock_07_1k', 'rock_09_1k'];
  for (let k = 0, n = Math.round(g.rad * g.rad / 260), tries = 0; k < n && tries < n * 5; tries++) { const u = at(); if (!ok(u, 1.2)) continue; const h = W.r(.8, 2.4), b = piece(W, 'rocks', W.pick(rocks), {h, tint: .2}); if (!b) break; k++;
    solid(W, 'prop', 'scenery', u, b.g, [[0, 0, Math.max(.5, Math.min(b.w, b.d) * .45), b.h]], PROP(W, b.h, 0xa08a6a, 2), null, null, -.15); }
  const grass = []; for (let k = 0, n = Math.round(g.rad * g.rad / 9); k < n && grass.length < 600; k++) { const u = at(.98); if (!W.steepU(u, .3) && !W.wetU(u)) grass.push({u, lift: -.02, s: W.r(.7, 1.3)}); }
  kitInst(W, 'dunes', 'Cover_drygrass_1', grass.filter((_, i) => i % 3 === 0), .5); kitInst(W, 'dunes', 'Cover_drygrass_2', grass.filter((_, i) => i % 3 === 1), .45); kitInst(W, 'dunes', 'Cover_bunchgrass_1', grass.filter((_, i) => i % 3 === 2), .5); }

// ---------------------------------------------------------------- caves: rock roof from the ground's own faces, stalagmites, crystals
function buildCave(W, g) {
  const R = W.R, gp = W.ground && W.ground.geometry; if (!gp) return; const pos = gp.attributes.position, out = [], cols = [], cache = new Map(), v = V(), w = [V(), V(), V()];
  const hNo = u => { const k = Math.round(u.x * 4e4) + ',' + Math.round(u.y * 4e4) + ',' + Math.round(u.z * 4e4); let h = cache.get(k); if (h === undefined) { h = W.hNoCave(u); cache.set(k, h); } return h; };
  const rk0 = new THREE.Color(W.pal.rock[0]), rk1 = new THREE.Color(W.pal.rock[1]), peak = new THREE.Color(W.pal.peak || W.pal.rock[0]), tc = new THREE.Color(), cosR = Math.cos(Math.min(Math.PI, (g.reach + 6) / R));
  for (let i = 0; i < pos.count; i += 3) { v.set((pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3).normalize();
    if (v.dot(g.c) < cosR) continue; let dmax = 0; const ho = [];
    for (let q = 0; q < 3; q++) { w[q].set(pos.getX(i + q), pos.getY(i + q), pos.getZ(i + q)); const L = w[q].length(), u = w[q].clone().divideScalar(L), h = hNo(u); ho.push([u, h]); dmax = Math.max(dmax, h - (L - R)); }
    if (dmax < .05) continue; if (hNo(v) - caveFloor(g, v, R) < 4.2) continue;   // the mouth (too low to roof) stays open
    for (const [u, h] of ho) out.push(u.x * (R + h), u.y * (R + h), u.z * (R + h));
    const hf = (ho[0][1] + ho[1][1] + ho[2][1]) / 3, j = (Math.sin(i * 12.9898) * 43758.5453) % 1; tc.copy(j > 0 ? rk0 : rk1).multiplyScalar(.9 + Math.abs(j) * .15); if (hf > W.tMax * .7) tc.lerp(peak, .6);
    for (let q = 0; q < 3; q++) cols.push(tc.r, tc.g, tc.b); }
  if (out.length) { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); geo.computeVertexNormals(); W.geos.push(geo);
    const U = g.lidU = {value: 1}, m = W.nbMat(new THREE.MeshToonMaterial({vertexColors: true, gradientMap: W.grad, side: THREE.DoubleSide}));
    m.onBeforeCompile = sh => { sh.uniforms.pbFade = U; sh.fragmentShader = 'uniform float pbFade;\n' + sh.fragmentShader.replace('#include <dithering_fragment>',
      '#include <dithering_fragment>\n{ vec2 pbA = floor(gl_FragCoord.xy), pbH = floor(pbA * .5);\n  float pbB = fract(dot(pbH, vec2(.5, pbH.y * .75))) * .25 + fract(dot(pbA, vec2(.5, pbA.y * .75)));\n  if (pbB >= pbFade) discard; }'); };
    m.customProgramCacheKey = () => 'pbCaveLid'; W.mats['rg_lid' + W.regions.indexOf(g)] = m; const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = -7; W.root.add(mesh); g.lid = mesh; }
  // inside: stalagmites (smashable), stalactites hanging from the roof, glowing crystals; boulders at the mouth
  const F = frameAt(g.c, 0), rock = W.toon(new THREE.Color(W.pal.rock[1]).multiplyScalar(.8).getHex()), atC = k => { const a = W.r(0, 6.28), d = g.rad * W.r(k[0], k[1]); return loc(F, Math.cos(a) * d, Math.sin(a) * d, R); };
  for (let k = 0; k < 8; k++) { const u = atC([.35, .85]), h = W.r(1.2, 3.2), cg = new THREE.ConeGeometry(W.r(.35, .75), h, 7); cg.translate(0, h / 2, 0); const o = new THREE.Group(); o.add(W.inked(cg, rock, 1.05));
    solid(W, 'prop', 'scenery', u, o, [[0, 0, .5, h]], PROP(W, h, W.pal.rock[1]), null, null, -.1); }
  for (let k = 0; k < 12; k++) { const u = atC([0, .8]), top = W.hNoCave(u), fl = W.hU(u); if (top - fl < 6) continue; const L = W.r(1.4, Math.min(4, (top - fl) * .35)), cg = new THREE.ConeGeometry(W.r(.3, .6), L, 6); cg.rotateX(Math.PI); cg.translate(0, -L / 2, 0);
    const o = W.inked(cg, rock, 1.05); W.orient(o, u, top - fl - .1, W.r(0, 6.28)); W.root.add(o); (g.hang || (g.hang = [])).push(o); }   // dropped by a cave-in (js/destruct3d.js)
  const cry = W.pal.crystal || [0x7de3ff, 0xb48cff];
  for (let k = 0; k < 9; k++) { const u = k < 7 ? atC([.55, .95]) : distOnPath(g, k === 7 ? .12 : .2, k === 7 ? 3.2 : -3.2, R), c = W.pick(cry), o = new THREE.Group(), mat = W.basic(c); let h = 0;
    for (let q = 0; q < 4; q++) { const og = new THREE.OctahedronGeometry(1, 0), hh = W.r(.8, 2.2); og.scale(.32, hh, .32); const m = W.inked(og, mat, 1.1); m.position.set(Math.cos(q * 1.7) * .4, hh * .6, Math.sin(q * 1.7) * .4); m.rotation.z = W.r(-.4, .4); o.add(m); h = Math.max(h, hh * 1.6); }
    solid(W, 'crystal', 'scenery', u, o, [[0, 0, .7, h]], PROP(W, h, c), null, null, -.1); }
  for (const sd of [-1, 1]) { const u = distOnPath(g, .02, sd * 5.5, R), b = piece(W, 'rocks', W.pick(['moon_rock_02_1k', 'moon_rock_04_1k', 'rock_09_1k']), {h: W.r(1.8, 3), tint: .3});
    if (b) solid(W, 'prop', 'scenery', u, b.g, [[0, 0, Math.max(.8, Math.min(b.w, b.d) * .45), b.h]], PROP(W, b.h, null, 2), null, null, -.3); } }
function distOnPath(g, t, side, R) { const N = g.path.length - 1, f = t * N, k = Math.min(N - 1, Math.floor(f)), a = g.path[k], b = g.path[k + 1], u = a.clone().lerp(b, f - k).normalize(), s = V().crossVectors(u, V().subVectors(b, a)).normalize();
  return u.addScaledVector(s, side / R).normalize(); }

const BUILD = {urban: buildUrban, rural: buildRural, swamp: buildSwamp, desert: buildDesert, cave: buildCave};
function build(W, list) { for (const g of list || W.regions) { try { BUILD[g.type](W, g); } catch (e) { console.error('PB3 region', g.type, e); } } }
// per frame: a cave roof dithers away while the fight (the planet's anchor) is inside the cave
function step(W, dt) { let u = null;
  for (const g of W.regions) { if (!g.lidU) continue; if (!u) u = W.surfaceU(W.A.x, W.A.z); const tgt = inside(W, g, u, 2) ? .18 : 1; g.lidU.value += (tgt - g.lidU.value) * Math.min(1, dt * 5); } }

return {plan, planAt, kitsOf, KITS, build, step, tint, allow, kitsFor, styleOf, inside, frameAt, loc, yawTo};
})();
if (typeof window !== 'undefined') window.Regions = Regions;

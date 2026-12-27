'use strict';
/* Cave 3D (Mr D 2026-12-26): "add a 'cave' painter to the world studio. This should allow me to dig holes into
   mountains, and tunnels into the ground."

   Runtime of the Asset painter's group "Caves & tunnels" (page half: js/assetpaint.js), shared by World Studio 3D and the
   game. Load it right after js/world3d.js: it patches World3D.World (and js/worldpaint.js's list through PAINT_EXTRA).

   Data: ordinary paint dabs (world3d.json `paint`), one per brush step:
     {a: 'cave:hole' | 'cave:tunnel' | 'cave:cavern' | 'cave:shaft', u, r (half width, m), h (FLOOR height there, m over the
      planet radius; worked out while painting), c (clear height, m), k (stroke), z (seed), g (1 = crystals and rocks)}
   The floor height is stored, so whatever is painted over a tunnel later never moves it.

   One spot, two grounds. The ground stays one height per spot; a tunnel adds a second one under it:
     surface - hU / hFlat as everything reads them: the rock over a roofed tunnel is ordinary ground (you walk over it,
               trees, houses, lakes and craters stand on it). Where nothing is left to roof (the mouth, a shaft) they give
               the dug floor.
     floor   - hFloorU / hFloorFlat: the dug floor everywhere.
   The ground mesh is built from the floor; the roof (_buildCaves) is the ground's own faces at their old height plus a
   vault under them, sewn together at every opening, so a tunnel is closed rock from inside and outside.
   Who is in a tunnel: planet.js keeps it per fighter (f.cvU). route() leads the AI through the mouths. */
const Cave3D = (function () {
const W3 = typeof World3D !== 'undefined' ? World3D : null, WP = () => typeof WorldPaint !== 'undefined' ? WorldPaint : null;
const P = W3 && W3.World.prototype, V3 = () => new THREE.Vector3();
const ROOF = .5;         // thinnest roof (m) that still holds: less rock over the vault = open to the sky
const WALL = .3;         // share of the half width the wall takes
const N = 15;            // floats per dug piece: a xyz, b xyz, half width, floor a, floor b, clear height, shaft?, middle xyz, reach
const smooth = k => k * k * (3 - 2 * k);
const isCave = d => /^cave:/.test(d.a);

/* ---------------------------------------------------------------- the assets (js/worldpaint.js catalog) */
const ASSETS = [
  {id: 'cave:hole', label: 'Cave (into a mountain)', group: 'Caves & tunnels', kind: 'cave', r: 3, dp: 0, ceil: 4.5, len: 16, note: 'Digs into a mountain side, level with where you start. Drag into the mountain (drag right through it for a way out on the other side); a click digs Length m straight in.'},
  {id: 'cave:tunnel', label: 'Tunnel (into the ground)', group: 'Caves & tunnels', kind: 'cave', r: 3, dp: 8, ceil: 4.5, len: 26, note: 'Ramps down from where you start to Depth, then runs on under the ground along your drag. The ground over it stays: you can walk across the top. Start in another tunnel to branch off it.'},
  {id: 'cave:cavern', label: 'Cavern (underground hall)', group: 'Caves & tunnels', kind: 'cave', r: 10, dp: 8, ceil: 8, room: true, note: 'A wide hall under the ground. Paint it over the end of a tunnel and it opens into it, at the same floor.'},
  {id: 'cave:shaft', label: 'Shaft (hole straight down)', group: 'Caves & tunnels', kind: 'cave', r: 2.5, dp: 8, ceil: 0, shaft: true, note: 'A steep hole straight down. Over a tunnel or cavern it opens the roof: light gets in, and you can drop through it.'}];
if (typeof window !== 'undefined') (window.PAINT_EXTRA = window.PAINT_EXTRA || []).push(...ASSETS);
if (WP() && !WP().GROUPS.includes('Caves & tunnels')) WP().GROUPS.splice(WP().GROUPS.indexOf('Land') + 1, 0, 'Caves & tunnels');

/* ---------------------------------------------------------------- the dug pieces */
// L0 = the dab list, when it is newer than the world's own (the page, before a rebuild)
function plan(w, L0) { w.cvN = w.cvTn = 0; w.cv = w.cvs = null; w.cvPts = []; w.dkN = 0; if (!w.tp) return; const all = L0 || (WP() ? WP().dabsOf(w.cfg, w.planetNo) : []), L = all.filter(isCave), C3 = typeof Cover3D !== 'undefined' ? Cover3D : null, decks = !!(C3 && C3.table(w, all)); if (!L.length && !decks) return;
  const R = w.R, out = [], last = {}, piece = (a, b, r, fa, fb, c, sh) => { const m = a.clone().add(b).normalize(); out.push(a.x, a.y, a.z, b.x, b.y, b.z, r, fa, fb, c, sh, m.x, m.y, m.z, a.distanceTo(b) / 2 + r * 1.6 / R); };
  for (const d of L) { const u = V3().fromArray(d.u).normalize(), r = Math.max(.8, d.r || 3), f = Math.max(-R * .75, d.h || 0), c = Math.max(2.2, d.c || 4.5), sh = d.a === 'cave:shaft' ? 1 : 0, key = d.a + d.k, pv = last[key];
    const n = w.cvPts.length;
    if (pv && !sh) { const steps = Math.max(1, Math.ceil(pv.u.angleTo(u) / .25));
      for (let i = 0; i < steps; i++) piece(pv.u.clone().lerp(u, i / steps).normalize(), pv.u.clone().lerp(u, (i + 1) / steps).normalize(), Math.max(r, pv.r), pv.f + (f - pv.f) * i / steps, pv.f + (f - pv.f) * (i + 1) / steps, c, sh); }
    else piece(u, u, r, f, f, c, sh);
    if (!sh) w.cvPts.push({u, r, f, d, pv: pv ? pv.n : -1}); last[key] = {u, r, f, n}; }
  w.cvTn = out.length / N; w.cvN = w.cvTn + (w.dkN || 0); w.cv = new Float32Array(out); w.cvs = new Float32Array(out); w.terrOn = true; w._cvMode = 0;
  const c = V3(); for (let j = 0; j < out.length; j += N) c.add(V3().set(out[j + 11], out[j + 12], out[j + 13])); if (w.dkN) for (const G of w.dkG) for (const p of G.pts) c.add(p.u); if (c.lengthSq() < 1e-9) c.set(0, 1, 0); c.normalize();
  let reach = 0; for (let j = 0; j < out.length; j += N) reach = Math.max(reach, Math.hypot(out[j + 11] - c.x, out[j + 12] - c.y, out[j + 13] - c.z) + out[j + 14]); if (w.dkN) for (const G of w.dkG) for (const p of G.pts) reach = Math.max(reach, p.u.distanceTo(c) + p.r / R * 1.1);
  w.cvC = c; w.cvCs = c.clone(); w.cvR2 = reach * reach; w._ci = {hit: false}; }
/* the tunnels at unit vector n whose ground (undug) is `top` high, table T (cv = planet space, cvs = scene frame):
   {hit, top, floor (dug), vault (underside of the roof), roofed, deck (a cover lies there: js/cover3d.js)}; the same object every time.
   w._noDeck = the covers left out */
function info(w, nx, ny, nz, top, T) { const I = w._ci, C = T === w.cv ? w.cvC : w.cvCs; I.hit = false; I.roofed = false; I.deck = false; I.top = top; I.floor = top; I.vault = -Infinity;
  if ((nx - C.x) ** 2 + (ny - C.y) ** 2 + (nz - C.z) ** 2 > w.cvR2) return I;
  const R = w.R; let h = top, open = false, vault = -Infinity, rv = -Infinity, rq = 9;
  for (let j = 0, n = w.cvTn * N; j < n; j += N) { const mx = nx - T[j + 11], my = ny - T[j + 12], mz = nz - T[j + 13], rr = T[j + 14]; if (mx * mx + my * my + mz * mz > rr * rr) continue;
    const bx = T[j + 3] - T[j], by = T[j + 4] - T[j + 1], bz = T[j + 5] - T[j + 2], px = nx - T[j], py = ny - T[j + 1], pz = nz - T[j + 2], ll = bx * bx + by * by + bz * bz;
    const t = ll > 1e-12 ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / ll)) : 0, q = Math.hypot(px - bx * t, py - by * t, pz - bz * t) * R / T[j + 6]; if (q >= 1.6) continue;
    const f = T[j + 7] + (T[j + 8] - T[j + 7]) * t;
    if (!T[j + 10]) { const va = f + T[j + 9] * (.45 + .55 * Math.sqrt(1 - Math.min(1, q) ** 2)); if (q < 1) vault = Math.max(vault, va); else if (q < rq) { rq = q; rv = va; } }
    if (q >= 1) continue; if (h > f) h += (f - h) * smooth(Math.min(1, (1 - q) / WALL)); if (T[j + 10] && q < .97) open = true; }
  I.floor = h; I.vault = vault > -Infinity ? vault : rv; I.hit = h < top - .02; I.roofed = I.hit && !open && vault > -Infinity && top - vault >= ROOF;
  return w.dkN && !w._noDeck ? Cover3D.at(w, I, nx, ny, nz, T === w.cv ? w.dk : w.dks) : I; }

if (P) {
const _bt = P._buildTerrain; P._buildTerrain = function () { this.cvN = 0; _bt.call(this); plan(this); };
/* _cvMode: 0 = the surface (default), 1 = the dug floor, 2 = the ground before any tunnel */
const _th0 = P._th; P._th = function (nx, ny, nz, t, s) { const h = _th0.call(this, nx, ny, nz, t, s); if (!this.cvN || this._noPaint || this._cvMode === 2) return h;
  const I = info(this, nx, ny, nz, h, t === this.tp ? this.cv : this.cvs); return I.hit ? this._cvMode === 1 || !I.roofed ? I.floor : I.top : h; };
const mode = (w, m, f) => { const k = w._cvMode; w._cvMode = m; try { return f(); } finally { w._cvMode = k; } };
// a POSITION (not a unit vector) under a roof reads the floor under it: rocks and dust thrown up in a tunnel stay in it
const _hu = P.hU; P.hU = function (u) { if (this.cvN && this._cvMode === 0) { const l = u.x * u.x + u.y * u.y + u.z * u.z; if (l > 4) { const L = Math.sqrt(l) - this.R, I = this.caveU(u); if (I && I.roofed && L < I.top - ROOF * .5) return I.floor; } }
  return _hu.call(this, u); };
P.hFloorU = function (u) { return this.cvN ? mode(this, 1, () => _hu.call(this, u)) : _hu.call(this, u); };
P.hFloorFlat = function (x, z) { return this.cvN ? mode(this, 1, () => this.hFlat(x, z)) : this.hFlat(x, z); };
P.hTopU = function (u) { return this.cvN ? mode(this, 2, () => _hu.call(this, u)) : _hu.call(this, u); };
// the tunnel at planet spot u / at a flat scene spot, or null
P.caveU = function (u) { if (!this.cvN) return null; const l = Math.hypot(u.x, u.y, u.z) || 1, x = u.x / l, y = u.y / l, z = u.z / l, C = this.cvC;
  if ((x - C.x) ** 2 + (y - C.y) ** 2 + (z - C.z) ** 2 > this.cvR2) return null; const I = info(this, x, y, z, this.hTopU(u), this.cv); return I.hit ? I : null; };
P.caveFlat = function (x, z) { if (!this.cvN) return null; const dx = x - this.A.x, dz = z - this.A.z, d = Math.hypot(dx, dz), th = d / this.R, s = d < 1e-6 ? 0 : Math.sin(th) / d, nx = dx * s, ny = d < 1e-6 ? 1 : Math.cos(th), nz = dz * s, C = this.cvCs;
  if ((nx - C.x) ** 2 + (ny - C.y) ** 2 + (nz - C.z) ** 2 > this.cvR2) return null; const I = info(this, nx, ny, nz, mode(this, 2, () => this.hFlat(x, z)), this.cvs); return I.hit ? I : null; };
const _ts = P._tScene; P._tScene = function () { _ts.call(this); if (!this.cvN) return; const v = V3(), a = this.cv, b = this.cvs, q = this.Q;
  for (let j = 0; j < a.length; j += N) for (const o of [0, 3, 11]) { v.set(a[j + o], a[j + o + 1], a[j + o + 2]).applyQuaternion(q); b[j + o] = v.x; b[j + o + 1] = v.y; b[j + o + 2] = v.z; }
  this.cvCs.copy(this.cvC).applyQuaternion(q); if (this.dkN) Cover3D.turn(this); };
// water lies on the ground under a cover, not on the cover
for (const k of ['_planWater', '_buildWater']) { const f = P[k]; P[k] = function () { const nd = this._noDeck; this._noDeck = true; try { return f.apply(this, arguments); } finally { this._noDeck = nd; } }; }
// the ground mesh is the dug one; then the roofs
const _bg = P._buildGround; P._buildGround = function () { const nd = this._noDeck; this._noDeck = true; try { this._groundDug(); } finally { this._noDeck = nd; } };   // (covers are drawn by js/cover3d.js)
P._groundDug = function () { if (!this.cvTn) return _bg.call(this);
  // twice: once undug, only for its colours (a roof looks exactly like the ground that was there), then the dug one. The same random numbers for both
  const rnd = this.rnd, rec = []; let i = 0, cols = null; this.rnd = () => { const v = rnd(); rec.push(v); return v; };
  try { mode(this, 2, () => _bg.call(this)); const g = this.ground; cols = g.geometry.attributes.color; this.root.remove(g); g.geometry.dispose(); this.geos.splice(this.geos.indexOf(g.geometry), 1); g.material.dispose(); this.rnd = () => i < rec.length ? rec[i++] : rnd(); mode(this, 1, () => _bg.call(this)); } finally { this.rnd = rnd; }
  try { buildRoof(this, cols); } catch (e) { console.error('PB3 caves', e); } };
// a crater, trench, scorch mark or kicked dust lands on the floor when the fight there is in the tunnel (planet.js sets underAt)
for (const k of ['crater', 'trench', 'scorch', 'kick', '_puff', 'cleaveOp']) { const f = P[k]; if (!f) continue; P[k] = function (u) { if (!this.cvN || this._cvMode || !this.underAt || !u || !u.isVector3 || !this.underAt(u)) return f.apply(this, arguments);
  return mode(this, 1, () => f.apply(this, arguments)); }; }
}

/* ---------------------------------------------------------------- the roof: the ground's own faces + a vault under them */
const keyOf = (x, y, z) => Math.round(x * 4e4) + ',' + Math.round(y * 4e4) + ',' + Math.round(z * 4e4);
function buildRoof(w, cols) { const geo = w.ground.geometry, pos = geo.attributes.position, col = geo.attributes.color, R = w.R, pal = w.pal, C = w.cvC;
  const cache = new Map(), at = i => { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), l = Math.hypot(x, y, z), nx = x / l, ny = y / l, nz = z / l; if ((nx - C.x) ** 2 + (ny - C.y) ** 2 + (nz - C.z) ** 2 > w.cvR2 * 1.1 + .01) return null;
    const k = keyOf(nx, ny, nz); let o = cache.get(k); if (!o) { const u = new THREE.Vector3(nx, ny, nz), top = w.hTopU(u), I = info(w, nx, ny, nz, top, w.cv); o = {k, u, top, h: l - R, rf: I.roofed, hit: I.hit, vault: Math.min(top - .25, I.vault > -1e8 ? I.vault : top - .25)}; cache.set(k, o); } return o; };
  const rk1 = new THREE.Color(pal.rock[1]), dark = rk1.clone().multiplyScalar(.72).lerp(new THREE.Color(0x4a4258), .4), tc = new THREE.Color(), g0 = new THREE.Color();
  const outP = [], outC = [], inP = [], inC = [], edges = new Map(), c = V3();
  const inkP = new Float32Array(pos.array);   // the ground's outline without the faces under a roof (they would draw black slits along its edge)
  const vtx = (A, u, h) => A.push(u.x * (R + h), u.y * (R + h), u.z * (R + h));
  for (let i = 0; i < pos.count; i += 3) { const a = at(i), b = a && at(i + 1), d = b && at(i + 2); if (!d) continue; const dug = Math.max(a.top - a.h, b.top - b.h, d.top - d.h); if (dug < .05) continue;
    const j = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1); c.copy(a.u).add(b.u).add(d.u).normalize();
    g0.setRGB(col.getX(i), col.getY(i), col.getZ(i));
    const lvl = Math.min(1, Math.max(0, ((a.top - a.h) + (b.top - b.h) + (d.top - d.h)) / 3 - .3) / 1.6); tc.copy(dark).multiplyScalar(.85 + j * .4);   // dug rock: dark, a little uneven
    for (let q = 0; q < 3; q++) col.setXYZ(i + q, g0.r + (tc.r - g0.r) * lvl, g0.g + (tc.g - g0.g) * lvl, g0.b + (tc.b - g0.b) * lvl);
    const I = info(w, c.x, c.y, c.z, w.hTopU(c), w.cv); if (!I.roofed && (I.hit || [a, b, d].some(o => o.hit && !o.rf))) continue;   // (its middle not dug, only a corner: the roof covers it too, else the edge shows notches)
    for (let q = 0; q < 9; q++) inkP[i * 3 + q] = 0;
    for (const o of [a, b, d]) vtx(outP, o.u, o.top); for (const o of [a, d, b]) vtx(inP, o.u, o.vault);
    g0.setRGB(cols.getX(i), cols.getY(i), cols.getZ(i));   // its colour as if undug
    for (let q = 0; q < 3; q++) { outC.push(g0.r, g0.g, g0.b); inC.push(tc.r * .85, tc.g * .85, tc.b * .85); }
    for (const [p, q] of [[a, b], [b, d], [d, a]]) { const k = p.k < q.k ? p.k + '|' + q.k : q.k + '|' + p.k, e = edges.get(k); if (e) e.n++; else edges.set(k, {n: 1, p, q}); } }
  // the open edges: rock from the surface down to the vault (the rim of a mouth or a shaft)
  for (const e of edges.values()) { if (e.n > 1) continue; const {p, q} = e; if (p.top - p.h < .05 && q.top - q.h < .05) continue;   // (against whole ground: nothing open there)
    const j = Math.abs((p.u.x + q.u.z) * 9341.7 % 1); vtx(inP, p.u, p.top); vtx(inP, p.u, p.vault); vtx(inP, q.u, q.vault); vtx(inP, p.u, p.top); vtx(inP, q.u, q.vault); vtx(inP, q.u, q.top); tc.copy(rk1).multiplyScalar(.7 + j * .2); for (let i = 0; i < 6; i++) inC.push(tc.r, tc.g, tc.b); }
  { const hull = w.ground.children[0], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(inkP, 3)); if (geo.attributes.normal) g.setAttribute('normal', geo.attributes.normal); g.boundingSphere = geo.boundingSphere; w.geos.push(g); hull.geometry = g; }
  col.needsUpdate = true; w.cvMeshes = []; w.cvFade = {value: 1};
  const mesh = (p, cl, key, side) => { if (!p.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); w.geos.push(g);
    const m = w.nbMat(new THREE.MeshToonMaterial({vertexColors: true, gradientMap: w.grad, side}));
    m.onBeforeCompile = sh => { sh.uniforms.pbFade = w.cvFade; sh.fragmentShader = 'uniform float pbFade;\n' + sh.fragmentShader.replace('#include <dithering_fragment>',
      '#include <dithering_fragment>\n{ vec2 pbA = floor(gl_FragCoord.xy), pbH = floor(pbA * .5);\n  float pbB = fract(dot(pbH, vec2(.5, pbH.y * .75))) * .25 + fract(dot(pbA, vec2(.5, pbA.y * .75)));\n  if (pbB >= pbFade) discard; }'); };
    m.customProgramCacheKey = () => 'pbCaveRoof'; w.mats[key] = m; const o = new THREE.Mesh(g, m); o.renderOrder = -8; w.root.add(o); w.cvMeshes.push(o); return o; };
  w.cvTop = mesh(outP, outC, 'cvTop', THREE.FrontSide) || null; mesh(inP, inC, 'cvIn', THREE.DoubleSide); }

/* ---------------------------------------------------------------- inside: glowing crystals, stalagmites, stalactites */
function merge(w, parts, mat, ink) { if (!parts.length) return; const pos = [], col = [], c = new THREE.Color();
  for (const {geo, M, color} of parts) { const g = geo.index ? geo.toNonIndexed() : geo; g.applyMatrix4(M); const p = g.attributes.position; c.set(color); for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); const f = .82 + .18 * ((i / 3 | 0) % 3) / 2; col.push(c.r * f, c.g * f, c.b * f); } g.dispose(); if (g !== geo) geo.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); w.geos.push(g); const m = new THREE.Mesh(g, mat); w.root.add(m); (w.cvMeshes || []).push(m); return m; }
function decor(w) { const R = w.R, stone = [], ink = [], cry = [], B = new THREE.Object3D(), pal = w.pal, rock = new THREE.Color(pal.rock[1]).multiplyScalar(.62).getHex(), glow = pal.crystal || [0x7de3ff, 0xb48cff];
  const put = (list, geo, u, h, color, q, s) => { B.position.copy(u).multiplyScalar(R + h); B.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), u); if (q) B.quaternion.multiply(q); B.scale.setScalar(1); B.updateMatrix(); if (s !== 0) { const g2 = geo.clone(); g2.scale(1.1, 1.04, 1.1); ink.push({geo: g2, M: B.matrix.clone(), color: 0}); } list.push({geo, M: B.matrix.clone(), color}); };
  const side = (p, a, d) => { const t1 = new THREE.Vector3(Math.abs(p.u.y) < .9 ? 0 : 1, Math.abs(p.u.y) < .9 ? 1 : 0, 0).cross(p.u).normalize(), t2 = V3().crossVectors(p.u, t1); return p.u.clone().addScaledVector(t1, Math.cos(a) * d / R).addScaledVector(t2, Math.sin(a) * d / R).normalize(); };
  const lit = []; let budget = 260;
  for (const p of w.cvPts) { if (!p.d.g) continue; const rnd = WP().rng((p.d.z || 1) * 13 + 5), n = p.d.a === 'cave:cavern' ? Math.round(p.r * 1.6) : 1.2;
    for (let k = 0; k < n && budget > 0; k++) { if (n < 2 && rnd() > .75) continue; const a = rnd() * 6.283, d = p.r * (n < 2 ? .74 : .3 + rnd() * .5), u = side(p, a, d), I = w.caveU(u); if (!I || !I.roofed || I.floor > p.f + 1.2) continue; const fl = I.floor, vt = I.vault, H = vt - fl, x = rnd(); if (H < 1.5) continue; budget--;
      if (x < .45) lit.push({u, h: fl + .8, c: new THREE.Color(glow[0])}); if (x < .45) for (let q = 0; q < 3; q++) { const h = .35 + rnd() * .75, g = new THREE.OctahedronGeometry(1, 0); g.scale(.16 + h * .1, h, .16 + h * .1); put(cry, g, side({u}, q * 2.1 + a, .26), fl + h * .55, glow[(rnd() * glow.length) | 0], new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - .5) * .8, 0, (rnd() - .5) * .8))); }
      else if (x < .7) { const h = Math.min(H * .4, .6 + rnd() * 1.4), g = new THREE.ConeGeometry(.18 + h * .16, h, 7); put(stone, g, u, fl + h / 2 - .08, rock); }
      else { const h = Math.min(H * .35, .6 + rnd() * 1.6), g = new THREE.ConeGeometry(.14 + h * .14, h, 6); g.rotateX(Math.PI); put(stone, g, u, vt - h / 2 + .15, rock); } } }
  // the crystals light the rock round them (painted into its colours: no real lights)
  if (lit.length) for (const o of [w.ground, ...(w.cvMeshes || [])]) { if (o === w.cvTop) continue; const g = o.geometry, a = g.attributes.position, c = g.attributes.color, L = lit.map(l => ({p: l.u.clone().multiplyScalar(R + l.h), c: l.c})); let any = false;
    for (let i = 0; i < a.count; i++) { let x = a.getX(i), y = a.getY(i), z = a.getZ(i); const l = Math.hypot(x, y, z); if ((x / l - w.cvC.x) ** 2 + (y / l - w.cvC.y) ** 2 + (z / l - w.cvC.z) ** 2 > w.cvR2) continue; if (o === w.ground && w.hTopU(B.position.set(x / l, y / l, z / l)) - (l - R) < 1) continue;
      let r = c.getX(i), gr = c.getY(i), b = c.getZ(i), hit = false, tot = 0; for (const q of L) { const d = (x - q.p.x) ** 2 + (y - q.p.y) ** 2 + (z - q.p.z) ** 2; if (d > 20) continue; const k = .24 * (1 - d / 20) ** 2 * (1 - Math.min(.9, tot)); tot += k * 2; r += q.c.r * k; gr += q.c.g * k; b += q.c.b * k; hit = true; } if (hit) { c.setXYZ(i, Math.min(1, r), Math.min(1, gr), Math.min(1, b)); any = true; } }
    if (any) c.needsUpdate = true; }
  const flat = (k, o) => w.mats[k] = w.nbMat(o); if (!cry.length && !stone.length) return;
  merge(w, ink, w.inkMat); if (stone.length) merge(w, stone, flat('cvStone', new THREE.MeshToonMaterial({vertexColors: true, gradientMap: w.grad}))); if (cry.length) merge(w, cry, flat('cvCry', new THREE.MeshBasicMaterial({vertexColors: true}))); }

/* ---------------------------------------------------------------- after the world is laid out (world3d.js constructor) */
// nothing the generator made stands or grows in a mouth or a shaft
function finish(w) { if (typeof Cover3D !== 'undefined') Cover3D.finish(w); if (!w.cvTn) return; if (w._caveRebake) { const f = w._caveRebake; w._caveRebake = function (g) { const m = this._cvMode; this._cvMode = 1; try { return f.call(this, g); } finally { this._cvMode = m; } }; }   // a region's cave coming down (js/destruct3d.js) bakes the ground anew: the dug one
   const open = u => { const I = w.caveU(u); return !!(I && !I.roofed && I.top - I.floor > .5); };
  const mouth = u => w.cvPts.some(p => p.d && u.angleTo(p.u) * w.R < p.r + .8 && w.hTopU(p.u) - p.f < p.d.c + 1);
  for (const it of w.items.slice()) if (!it.painted && (open(it.u) || mouth(it.u))) { if (it.mesh.parent) it.mesh.parent.remove(it.mesh); it.dead = it.erased = true; it.regrowAt = 0; w.items.splice(w.items.indexOf(it), 1); for (let j = w.solids.length - 1; j >= 0; j--) if (w.solids[j].item === it) w.solids.splice(j, 1); }
  const Z = new THREE.Matrix4().makeScale(0, 0, 0), u = V3();
  for (const c of w.cover) { let n = 0; for (let i = 0; i < c.hid.length; i++) { u.set(c.us[i * 3], c.us[i * 3 + 1], c.us[i * 3 + 2]); if (c.hid[i] >= 30000 || !open(u)) continue; c.hid[i] = 30000; c.im.setMatrixAt(i, Z); n++; } if (n) c.im.instanceMatrix.needsUpdate = true; }
  decor(w); }

/* ---------------------------------------------------------------- painting (js/assetpaint.js) */
// the floor where a stroke starts: the floor of the tunnel it starts in, else the ground there
const startAt = (w, u) => w.terrOn ? w.hFloorU(u) : 0;
// the floor after one more step of `gap` m from floor f toward the stroke's depth
const next = (f, target, gap, slope) => { const s = gap * Math.tan(Math.max(3, Math.min(60, slope || 28)) * Math.PI / 180); return f > target ? Math.max(target, f - s) : Math.min(target, f + s); };
// "Far end: comes back up": the last dabs of the stroke climb to the ground at its end
function surfaceEnd(w, L, slope) { if (L.length < 2) return; const t = Math.tan(Math.max(3, Math.min(60, slope || 28)) * Math.PI / 180), U = L.map(d => V3().fromArray(d.u).normalize()), e = w.hTopU(U[U.length - 1]); let s = 0;
  for (let i = L.length - 1; i >= 0; i--) { if (i < L.length - 1) s += U[i].angleTo(U[i + 1]) * w.R; const h = e - s * t; if (h <= L[i].h) break; L[i].h = +h.toFixed(2); } }
// a click: the way into the hill (uphill), or null on level ground
function uphill(w, u, r) { let best = null, bh = w.hTopU(u) + 1; for (const k of [1.5, 3, 5]) { for (const q of w._ring(u, r * k, 24)) { const h = w.hTopU(q); if (h > bh) { bh = h; best = q; } } if (best) break; } return best ? best.clone().sub(u) : null; }

/* ---------------------------------------------------------------- the way through (AI, planet.js) */
/* The next spot to walk to from uf (in a tunnel = fu) to ue (eu), or null when the straight line will do. A small
   shortest-path search over the painted steps: along a stroke, between strokes that meet, and over the ground between
   mouths. */
function route(w, uf, fu, ue, eu) { const Q = w.cvPts, n = Q.length, R = w.R; if (!n || (!fu && !eu)) return null;
  if (!w.cvNet) { w.cvNet = Q.map((p, i) => { const e = []; if (p.pv >= 0) e.push(p.pv); Q.forEach((q, j) => { if (q.pv === i) e.push(j); else if (j !== i && q.d.k !== p.d.k && Math.abs(q.f - p.f) < 2 && q.u.angleTo(p.u) * R < Math.max(p.r, q.r)) e.push(j); }); return e; });
    Q.forEach((p, i) => { p.mouth = w.hTopU(p.u) - p.f < 1; }); }
  const near = u => { let b = 0, bd = Infinity; Q.forEach((p, i) => { const d = p.u.angleTo(u); if (d < bd) { bd = d; b = i; } }); return b; };
  const D = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), done = new Uint8Array(n), goal = eu ? near(ue) : -1;
  if (fu) D[near(uf)] = 0; else Q.forEach((p, i) => { if (p.mouth) D[i] = p.u.angleTo(uf) * R; });
  let end = -1, endD = Infinity;
  for (;;) { let i = -1, d = Infinity; for (let k = 0; k < n; k++) if (!done[k] && D[k] < d) { d = D[k]; i = k; } if (i < 0 || d >= endD) break; done[i] = 1;
    if (i === goal) { end = i; endD = d; break; } if (!eu && Q[i].mouth) { const t = d + Q[i].u.angleTo(ue) * R; if (t < endD) { endD = t; end = i; } }
    for (const j of w.cvNet[i]) { const t = d + Q[i].u.angleTo(Q[j].u) * R; if (t < D[j]) { D[j] = t; from[j] = i; } }
    if (Q[i].mouth) for (let j = 0; j < n; j++) if (Q[j].mouth && j !== i) { const t = d + Q[i].u.angleTo(Q[j].u) * R; if (t < D[j]) { D[j] = t; from[j] = i; } } }
  if (end < 0) return null; const path = []; for (let i = end; i >= 0; i = from[i]) path.unshift(i);
  if (fu && eu && path.length < 3) return null;   // same stretch: straight at them
  let k = 0; while (k < path.length - 1 && Q[path[k]].u.angleTo(uf) * R < Math.max(1.4, Q[path[k]].r * .7)) k++;
  if (k === path.length - 1 && Q[path[k]].u.angleTo(uf) * R < 1.4) return null; return Q[path[k]].u; }

// everything a pointer can land on that is ground: the dug ground, the roofs, the covers
if (P) P.tops = function () { return [this.ground, ...(this.cvTop ? [this.cvTop] : []), ...(this.cvDecks || [])]; };
return {ASSETS, info, plan, finish, startAt, next, surfaceEnd, uphill, route, isCave};
})();
if (typeof window !== 'undefined') window.Cave3D = Cave3D;
